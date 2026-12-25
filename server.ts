import { defineFacet, idOf, ThingsList, withTicks } from "@earendil-works/pi-roam/v1";
import { builtInKindOf, ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { admitOwner, ServerRuntime, thingAs } from "@earendil-works/pi-roam/v1/server";
import { cliAllowed, readCli } from "./cli.ts";
import { type Snapshot, Usage } from "./contract.ts";
import { fetchUsage } from "./usage.ts";
export default defineFacet((host) => {
	host.serve(
		Usage,
		(_, _caller, _access, self) => {
			const runtime = self.registry(ServerRuntime),
				provider = thingAs(self, ModelProvider);
			const cache = new Map<string, { at: number; request: Promise<Snapshot> }>();
			return {
				read: async ({ workspace }, ctx) => {
					const fail = (error: string) => ({ at: Date.now(), error });
					let step = "list providers";
					try {
						for (const type of ["openai-codex", "openai"]) {
							const kind = builtInKindOf(type);
							if (!kind) continue;
							step = "list providers";
							const list = await ctx.get(ThingsList, { workspace, kind: kind.name, from: "" });
							const listed = await list.list.watch(ctx);
							const rows = listed.value.rows;
							await listed.stop();
							for (const row of [...rows].reverse()) {
								if (row.hidden) continue;
								const thing = idOf(kind, row);
								if (!thing) continue;
								step = "read provider access";
								const ref = await provider({ workspace, thing }, ctx);
								if (!withTicks(ref, "manage")) continue;
								const login = await ref.info.watch(ctx);
								const info = login.value;
								await login.stop();
								if (info.method !== "oauth" || info.providerType !== type) continue;
								// The regular OpenAI login does not carry quota data. Use Codex's own ChatGPT session.
								if (type === "openai") {
									// This local CLI belongs to the person who enabled it, not every owner of the Pi.
									if (_caller.kind !== "person" || !(await cliAllowed(_caller.person)))
										return fail("CLI access is disabled for this account. See the plugin README for setup.");
									const last = cache.get("cli");
									if (last && Date.now() - last.at < 30000) return last.request;
									const request = readCli();
									cache.set("cli", { at: Date.now(), request });
									return request;
								}
								if (info.status !== "signedIn") return fail("Sign in to ChatGPT again.");
								step = "authorize the Codex provider";
								return await runtime.value.host.root(async (root) => {
									const own = await provider({ workspace, thing }, root);
									const credential = await own.authorize?.({}, root);
									const token = credential?.auth.apiKey;
									if (!token) return fail("ChatGPT authorization unavailable.");
									const key =
										thing +
										":" +
										Buffer.from(
											await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
										).toString("hex");
									const last = cache.get(key);
									if (last && Date.now() - last.at < 10000) return last.request;
									const request = fetchUsage(token);
									cache.set(key, { at: Date.now(), request });
									return request;
								}, ctx);
							}
						}
						return fail("Add an OpenAI Codex provider in Pi with ChatGPT sign-in for live limits.");
					} catch {
						return fail(`Pi could not ${step}. Try refreshing usage.`);
					}
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);
});
