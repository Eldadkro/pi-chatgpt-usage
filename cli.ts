import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Snapshot } from "./contract.ts";
import { parse } from "./usage.ts";

function fields(x: unknown): Record<string, unknown> {
	return x !== null && typeof x === "object" ? (x as Record<string, unknown>) : {};
}
export function limits(result: unknown): Snapshot {
	const r = fields(result),
		bucket = fields(fields(r.rateLimitsByLimitId).codex ?? r.rateLimits);
	function windowOf(value: unknown) {
		const w = fields(value);
		return {
			used_percent: w.usedPercent,
			limit_window_seconds: typeof w.windowDurationMins === "number" ? w.windowDurationMins * 60 : undefined,
			reset_at: w.resetsAt,
		};
	}
	return {
		...parse({
			plan_type: bucket.planType,
			credits: bucket.credits,
			rate_limit: { primary_window: windowOf(bucket.primary), secondary_window: windowOf(bucket.secondary) },
		}),
		cli: true,
	};
}
// One stdio client per read. No listening socket, model requests, or access to credential files.
export async function readCli(): Promise<Snapshot> {
	const home = homedir();
	const exe =
		[
			join(home, ".bun/bin/codex"),
			join(home, ".local/bin/codex"),
			"/opt/homebrew/bin/codex",
			"/usr/local/bin/codex",
		].find((p) => existsSync(p)) ?? "codex";
	return new Promise<Snapshot>((resolve) => {
		const child = spawn(exe, ["app-server", "--listen", "stdio://"], {
			cwd: home,
			stdio: ["pipe", "pipe", "ignore"],
		});
		const lines = createInterface({ input: child.stdout });
		let done = false,
			ready = false;
		const timeout = setTimeout(() => fail("Codex CLI timed out. Try refreshing."), 20000);
		function finish(value: Snapshot) {
			if (done) return;
			done = true;
			clearTimeout(timeout);
			lines.close();
			child.stdin.end();
			if (child.pid && child.exitCode === null) {
				child.kill();
				const force = setTimeout(() => {
					if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
				}, 1500);
				force.unref();
				child.once("close", () => clearTimeout(force));
			}
			resolve(value);
		}
		function fail(error: string) {
			finish({ at: Date.now(), error, cli: true });
		}
		const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
		child.once("error", () => fail("Could not start Codex CLI. Check its installation."));
		child.stdin.on("error", () => fail("Codex CLI connection closed."));
		child.once("close", () => fail("Codex CLI closed before reporting usage."));
		lines.on("error", () => fail("Could not read Codex CLI output."));
		lines.on("line", (line) => {
			if (done) return;
			let reply: Record<string, unknown>;
			try {
				reply = fields(JSON.parse(line));
			} catch {
				return;
			}
			if (reply.method !== undefined) return;
			if (reply.id === 1 && !ready) {
				if (reply.error) return fail("Codex CLI initialization failed.");
				ready = true;
				send({ method: "initialized" });
				send({ id: 2, method: "account/rateLimits/read", params: null });
			} else if (reply.id === 2 && ready) {
				if (reply.error) return fail("Codex CLI cannot read usage. Check its ChatGPT login and connection.");
				finish(limits(reply.result));
			}
		});
		send({
			id: 1,
			method: "initialize",
			params: { clientInfo: { name: "pi_usage", title: "Pi Usage", version: "0.1.0" } },
		});
	}).catch(() => ({ at: Date.now(), cli: true, error: "Codex CLI unavailable." }));
}

// Fail closed on missing or unreadable configuration. The path never comes from the browser.
export async function cliAllowed(
	person: string,
	file = join(homedir(), ".config/pi-chatgpt-usage/owner"),
): Promise<boolean> {
	try {
		return person.length > 0 && (await readFile(file, "utf8")).trim() === person;
	} catch {
		return false;
	}
}
