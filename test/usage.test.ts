import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cliAllowed, limits } from "../cli.ts";
import { fetchUsage, parse } from "../usage.ts";

test("uses durations even when windows are reversed", () => {
	assert.deepEqual(
		parse(
			{
				plan_type: "plus",
				credits: { balance: 0 },
				rate_limit: {
					secondary_window: { limit_window_seconds: 18000, used_percent: 1, reset_at: 1800000000 },
					primary_window: { limit_window_seconds: 604800, used_percent: 37 },
				},
			},
			123,
		),
		{ plan: "Plus", credits: "0", at: 123, short: { left: 99, reset: 1800000000000 }, week: { left: 63 } },
	);
});
test("absent is different from exhausted", () => {
	assert.deepEqual(parse({ rate_limit: { primary_window: { limit_window_seconds: 604800, used_percent: 100 } } }, 0), {
		at: 0,
		week: { left: 0 },
	});
});
test("unknown and malformed windows are not shown as full", () => {
	for (const input of [
		null,
		{ limit_window_seconds: 3600, used_percent: 0 },
		{ limit_window_seconds: 18000, used_percent: -1 },
		{ limit_window_seconds: 18000, used_percent: "0" },
	])
		assert.ok(parse({ rate_limit: { primary_window: input } }).error);
});
test("does not send non-account tokens", async (t) => {
	const call = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
	assert.ok((await fetchUsage("not-an-account")).error);
	assert.equal(call.mock.callCount(), 0);
});
test("passes only fixed endpoint, never returns private response fields", async (t) => {
	const token =
		"a." +
		Buffer.from(JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: "demo" } })).toString(
			"base64url",
		) +
		".b";
	const call = t.mock.method(globalThis, "fetch", async () =>
		Response.json({
			private: "secret",
			rate_limit: { primary_window: { limit_window_seconds: 18000, used_percent: 0 } },
		}),
	);
	const value = await fetchUsage(token);
	assert.equal(value.short?.left, 100);
	assert.equal(JSON.stringify(value).includes("secret"), false);
	assert.equal(call.mock.calls[0].arguments[0], "https://chatgpt.com/backend-api/wham/usage");
});

test("Codex CLI uses the Codex bucket, converting minutes and reset timestamps", () => {
	const value = limits({
		rateLimits: { primary: { usedPercent: 98, windowDurationMins: 300 } },
		rateLimitsByLimitId: {
			codex: {
				planType: "plus",
				primary: { usedPercent: 15, windowDurationMins: 300, resetsAt: 1800000000 },
				secondary: { usedPercent: 40, windowDurationMins: 10080 },
				credits: { balance: "0" },
			},
		},
	});
	assert.deepEqual(value.short, { left: 85, reset: 1800000000000 });
	assert.equal(value.week?.left, 60);
	assert.equal(value.plan, "Plus");
	assert.equal(value.credits, "0");
	assert.equal(value.cli, true);
});
test("CLI missing windows stay unavailable", () => {
	assert.ok(limits({ rateLimits: null }).error);
});

test("local CLI requires a single matching owner", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "pi-usage-test-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const path = join(dir, "owner");
	assert.equal(await cliAllowed("tester", path), false);
	await writeFile(path, "tester\n");
	assert.equal(await cliAllowed("tester", path), true);
	assert.equal(await cliAllowed("other", path), false);
});
