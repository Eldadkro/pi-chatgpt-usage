import type { Snapshot } from "./contract.ts";

function record(x: unknown): Record<string, unknown> {
	return typeof x === "object" && x !== null ? (x as Record<string, unknown>) : {};
}
export function parse(raw: unknown, at = Date.now()): Snapshot {
	const data = record(raw),
		limits = record(data.rate_limit),
		result: Snapshot = { at };
	for (const input of [limits.primary_window, limits.secondary_window]) {
		const { used_percent: used, limit_window_seconds: duration, reset_at: reset } = record(input);
		if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100) continue;
		const key = duration === 18000 ? "short" : duration === 604800 ? "week" : undefined;
		if (key)
			result[key] = {
				left: Math.round(100 - used),
				...(typeof reset === "number" && Number.isSafeInteger(reset * 1000) && reset > 0
					? { reset: reset * 1000 }
					: {}),
			};
	}
	if (!result.short && !result.week) return { at, error: "No five-hour or weekly limit was reported." };
	const plan = data.plan_type;
	if (typeof plan === "string" && /^[a-z_ -]{1,32}$/i.test(plan)) result.plan = plan[0].toUpperCase() + plan.slice(1);
	const balance = record(data.credits).balance;
	if ((typeof balance === "number" || typeof balance === "string") && /^\d{1,12}(\.\d+)?$/.test(String(balance)))
		result.credits = String(balance);
	return result;
}
export async function fetchUsage(token: string): Promise<Snapshot> {
	let account: unknown;
	try {
		account = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())["https://api.openai.com/auth"]
			.chatgpt_account_id;
	} catch {}
	if (typeof account !== "string" || !account)
		return { at: Date.now(), error: "ChatGPT account unavailable. Check your OAuth login." };
	try {
		const res = await fetch("https://chatgpt.com/backend-api/wham/usage", {
			headers: { Authorization: `Bearer ${token}`, "ChatGPT-Account-Id": account, Accept: "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(12000),
		});
		if (!res.ok)
			return {
				at: Date.now(),
				error: res.status === 401 ? "Sign in to ChatGPT again." : `Usage unavailable (HTTP ${res.status}).`,
			};
		return parse(await res.json());
	} catch {
		return { at: Date.now(), error: "Could not reach ChatGPT usage." };
	}
}
