// When to make a checkpoint. The same rule drives the live canvas (src/session/checkpoints.ts) and the offline
// simulator (checkpointSim.ts), so the simulator predicts what the canvas would do with the same log.
//
// A rule only decides when to cut; what a checkpoint holds is fixed (checkpoint.ts). A checkpoint with nothing new is
// never made, and finishing a session always makes a last one.

export type CheckpointPolicy =
	/** As soon as `count` actions are finished and not yet committed. */
	| { kind: "actions"; count: number }
	/** `ms` after the previous checkpoint (or the start), once something new is finished. */
	| { kind: "interval"; ms: number }
	/** After `ms` without any input, when not in the middle of a stroke. */
	| { kind: "idle"; ms: number }
	/** Whichever comes first: an idle pause of `idleMs`, or `maxMs` since the previous checkpoint. */
	| { kind: "hybrid"; idleMs: number; maxMs: number };

export type CheckpointPolicyKind = CheckpointPolicy["kind"];

export const DEFAULT_POLICY: CheckpointPolicy = {
	kind: "hybrid",
	idleMs: 2_000,
	maxMs: 30_000,
};

/** What a rule looks at. All times are log times: milliseconds since the session started. */
export interface CheckpointState {
	now: number;
	/** Actions finished and not yet in a checkpoint. */
	pending: number;
	/** Whether a stroke is being drawn. */
	stroking: boolean;
	/** When the previous checkpoint was made, or 0 if none has been. */
	lastCut: number;
	/** When the artist last did anything: an action, or a point of a stroke. */
	lastActivity: number;
}

/**
 * When the next checkpoint is due if nothing else happens: `state.now` if it is due already, a later time if it will
 * be, or null if it won't be until something changes.
 */
export function dueAt(
	policy: CheckpointPolicy,
	state: CheckpointState,
): number | null {
	if (state.pending === 0) return null;
	const at = (t: number) => Math.max(t, state.now);
	const idle = (ms: number) =>
		state.stroking ? null : at(state.lastActivity + ms);
	switch (policy.kind) {
		case "actions":
			return state.pending >= policy.count ? state.now : null;
		case "interval":
			return at(state.lastCut + policy.ms);
		case "idle":
			return idle(policy.ms);
		case "hybrid": {
			const max = at(state.lastCut + policy.maxMs);
			const pause = idle(policy.idleMs);
			return pause === null ? max : Math.min(pause, max);
		}
	}
}

/** Throws unless every parameter of `policy` is a positive integer. */
export function checkPolicy(policy: CheckpointPolicy): CheckpointPolicy {
	const values =
		policy.kind === "actions"
			? [policy.count]
			: policy.kind === "hybrid"
				? [policy.idleMs, policy.maxMs]
				: [policy.ms];
	for (const v of values) {
		if (!Number.isSafeInteger(v) || v < 1) {
			throw new Error(`invalid checkpoint rule ${formatPolicy(policy)}`);
		}
	}
	return policy;
}

/**
 * Parses the short form formatPolicy writes: "actions:20", "interval:30s", "idle:2s", "hybrid:2s/30s". Durations take
 * ms, s or m.
 */
export function parsePolicy(spec: string): CheckpointPolicy {
	const [kind, args = ""] = spec.trim().split(":", 2);
	const parts = args.split("/");
	const fail = (): never => {
		throw new Error(
			`invalid checkpoint rule "${spec}"; expected actions:N, interval:T, idle:T or hybrid:T/T, e.g. hybrid:2s/30s`,
		);
	};
	const one = (): string => (parts.length === 1 ? parts[0] : fail());
	switch (kind) {
		case "actions": {
			const count = /^\d+$/.test(one()) ? Number(parts[0]) : fail();
			return checkPolicy({ kind, count });
		}
		case "interval":
		case "idle":
			return checkPolicy({ kind, ms: parseDuration(one()) ?? fail() });
		case "hybrid":
			if (parts.length !== 2) fail();
			return checkPolicy({
				kind,
				idleMs: parseDuration(parts[0]) ?? fail(),
				maxMs: parseDuration(parts[1]) ?? fail(),
			});
		default:
			return fail();
	}
}

export function formatPolicy(policy: CheckpointPolicy): string {
	switch (policy.kind) {
		case "actions":
			return `actions:${policy.count}`;
		case "interval":
		case "idle":
			return `${policy.kind}:${formatDuration(policy.ms)}`;
		case "hybrid":
			return `hybrid:${formatDuration(policy.idleMs)}/${formatDuration(policy.maxMs)}`;
	}
}

/** A sentence for people, e.g. "After a 2 s pause, or at most every 30 s". */
export function describePolicy(policy: CheckpointPolicy): string {
	const d = (ms: number) => formatDuration(ms).replace(/(\d)([a-z])/, "$1 $2");
	switch (policy.kind) {
		case "actions":
			return `Every ${policy.count} ${policy.count === 1 ? "action" : "actions"}`;
		case "interval":
			return `Every ${d(policy.ms)}`;
		case "idle":
			return `After a ${d(policy.ms)} pause`;
		case "hybrid":
			return `After a ${d(policy.idleMs)} pause, or at most every ${d(policy.maxMs)}`;
	}
}

const UNITS = { ms: 1, s: 1_000, m: 60_000 } as const;

function parseDuration(s: string): number | undefined {
	const m = /^(\d+(?:\.\d+)?)(ms|s|m)$/.exec(s);
	if (!m) return undefined;
	return Math.round(Number(m[1]) * UNITS[m[2] as keyof typeof UNITS]);
}

function formatDuration(ms: number): string {
	if (ms % 60_000 === 0) return `${ms / 60_000}m`;
	if (ms % 1_000 === 0) return `${ms / 1_000}s`;
	return `${ms}ms`;
}
