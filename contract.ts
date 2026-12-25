import { bool, int, method, obj, opt, Server, type Static, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chatgptUsagePlugin } from "./plugin.ts";

const Window = obj({ left: int(), reset: opt(int()) });
const Snapshot = obj({
	cli: opt(bool()),
	plan: opt(str()),
	short: opt(Window),
	week: opt(Window),
	credits: opt(str()),
	error: opt(str()),
	at: int(),
});
export type Snapshot = Static<typeof Snapshot>;
export const Usage = chatgptUsagePlugin.remote("usage", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { read: method(obj({ workspace: WorkspaceId }), Snapshot) },
});
