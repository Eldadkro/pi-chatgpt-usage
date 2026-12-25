import { defineFacet } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Snapshot, Usage } from "./contract.ts";
import s from "./usage.module.css";
export default defineFacet((_, self) =>
	composerPart(self, { slot: "footer", part: "eldad.chatgpt-usage", component: Entry }),
);
function Entry(props: ComposerButtonProps) {
	const me = useMe();
	return me?.kind === "person" && me.owner ? <Meter key={props.where.workspace} {...props} /> : null;
}
const empty = [] as const;
function Meter({ where: { workspace } }: ComposerButtonProps) {
	const hold = useHeld(Usage, {}, empty),
		held = hold.kind === "ready" ? hold.held : undefined,
		remote = held?.plain;
	const { overlap, pending } = useAction(held);
	const [data, set] = useState<Snapshot>();
	const [now, tick] = useState(Date.now);
	const button = useRef<HTMLButtonElement>(null),
		panel = useRef<HTMLDivElement>(null),
		timer = useRef<number>(0),
		pinned = useRef(false),
		busy = useRef(false);
	const refresh = useCallback(async () => {
		if (!remote || busy.current) return;
		busy.current = true;
		try {
			const answer = await overlap((ctx) => remote.read({ workspace }, ctx));
			const value = answer.kind === "done" ? answer.value : { at: Date.now(), error: "Usage unavailable." };
			set(value);
			tick(Date.now());
		} finally {
			busy.current = false;
		}
	}, [remote, overlap, workspace]);
	useEffect(() => {
		void refresh();
		const run = () => {
			if (!document.hidden) void refresh();
		};
		const id = setInterval(run, 300000);
		const clock = setInterval(() => tick(Date.now()), 30000);
		document.addEventListener("visibilitychange", run);
		return () => {
			clearInterval(id);
			clearInterval(clock);
			clearTimeout(timer.current);
			document.removeEventListener("visibilitychange", run);
		};
	}, [refresh]);
	const next = Math.min(
		...[data?.short?.reset, data?.week?.reset].filter((x): x is number => !!x && x > (data?.at ?? 0)),
	);
	useEffect(() => {
		if (!Number.isFinite(next)) return;
		const id = setTimeout(
			() => {
				if (!document.hidden) void refresh();
			},
			Math.max(0, next - Date.now() + 1500),
		);
		return () => clearTimeout(id);
	}, [next, refresh]);
	if (!remote) return null;
	const show = () => {
		clearTimeout(timer.current);
		const el = panel.current,
			rect = button.current?.getBoundingClientRect();
		if (!el || !rect) return;
		el.style.left = `${Math.max(8, Math.min(innerWidth - 308, rect.right - 300))}px`;
		el.style.bottom = `${innerHeight - rect.top + 6}px`;
		el.style.maxHeight = `${Math.max(60, rect.top - 16)}px`;
		if (!el.matches(":popover-open")) el.showPopover();
		if (!data || Date.now() - data.at > 60000) void refresh();
	};
	const leave = () => {
		clearTimeout(timer.current);
		timer.current = window.setTimeout(() => {
			if (!pinned.current) panel.current?.hidePopover();
		}, 240);
	};
	const rows = [
		["5-hour limit", data?.short],
		["Weekly limit", data?.week],
	] as const;
	return (
		<>
			<button
				type="button"
				ref={button}
				className={s.trigger}
				aria-label={`ChatGPT usage. ${rows.map(([name, w]) => `${name}: ${label(w)}`).join(". ")}`}
				onMouseEnter={show}
				onMouseLeave={leave}
				onClick={() => {
					if (pinned.current) {
						panel.current?.hidePopover();
						pinned.current = false;
					} else {
						pinned.current = true;
						show();
					}
				}}
			>
				<svg
					aria-hidden="true"
					width="24"
					height="24"
					viewBox="0 0 24 24"
					fill="none"
					strokeWidth="1.9"
					strokeLinecap="round"
				>
					{rows.map(([name, w], i) => {
						const d = i ? "M2.3 14 A10 10 0 0 0 21.7 14" : "M2.3 10 A10 10 0 0 1 21.7 10";
						return (
							<g key={name} stroke={color(w?.left)}>
								<path d={d} opacity={w?.left === 0 ? 0.65 : 0.22} strokeDasharray={w ? "none" : "2 3"} />
								{!!w?.left && <path d={d} pathLength="100" strokeDasharray={`${w.left} 100`} />}
							</g>
						);
					})}
					<path fill="currentColor" opacity=".65" d="M12 7.5 16.5 12 12 16.5 7.5 12Z" />
				</svg>
			</button>
			<div
				popover="auto"
				ref={panel}
				className={s.panel}
				onToggle={(e) => {
					if (e.newState === "closed") pinned.current = false;
				}}
				onPointerEnter={() => clearTimeout(timer.current)}
				onPointerLeave={leave}
			>
				<header>
					Usage source: {data?.cli ? "Codex CLI" : "ChatGPT"}
					{data?.plan ? ` · ${data.plan} plan` : ""}
				</header>
				{data?.error ? (
					<p>{data.error}</p>
				) : !data ? (
					<p>Checking usage…</p>
				) : (
					<>
						{rows.map(([name, w]) => (
							<section key={name}>
								<div>
									{name}
									<span style={{ color: color(w?.left) }}>{label(w)}</span>
								</div>
								{w?.reset && <small>{countdown(w.reset - now)}</small>}
							</section>
						))}
						{data.credits !== undefined && (
							<section>
								<div>
									Credits<span>{data.credits} credits</span>
								</div>
							</section>
						)}
					</>
				)}
				<footer>
					<a href={"https://chatgpt.com/codex/settings/usage"} target="_blank" rel="noreferrer">
						Manage usage ↗
					</a>
					<button
						type="button"
						disabled={pending}
						onClick={() => void refresh()}
						title="Refresh ChatGPT usage"
						aria-label="Refresh usage"
					>
						{pending ? "…" : "↻"}
					</button>
				</footer>
			</div>
		</>
	);
}
function label(w: Snapshot["short"]) {
	return w ? `${w.left}% left` : "Unavailable";
}
function color(n?: number) {
	return n === undefined || n >= 50 ? "currentColor" : n < 5 ? "#e45250" : n < 20 ? "#ed873c" : "#cba026";
}
function countdown(ms: number) {
	const m = Math.ceil(ms / 60000);
	if (m <= 0) return "Awaiting reset";
	return (
		"Resets in " +
		(m >= 1440
			? `${Math.floor(m / 1440)}d ${Math.floor(m / 60) % 24}h`
			: m >= 60
				? `${Math.floor(m / 60)}h ${m % 60}m`
				: `${m}m`)
	);
}
