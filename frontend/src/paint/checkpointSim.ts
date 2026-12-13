// Offline checkpoint simulation: replays a recorded log's timing against a checkpoint rule and measures the result.
// Used by scripts/checkpoint-sim.ts. See frontend/README.md, "Checkpoint frequency".

import { encodeHeader, encodeSlice } from "./checkpoint.ts";
import { type CheckpointPolicy, dueAt } from "./checkpointPolicy.ts";
import type { Action, ProcessLog } from "./log.ts";

/** Gas of one submitCheckpoint, full transaction, measured on the geth dev chain. */
export const CHECKPOINT_GAS = { first: 155_000, next: 57_000 } as const;

/** Confirmation delays to compare the time between checkpoints with, in ms. Assumptions, not measurements. */
export const CONFIRMATION_DELAYS_MS = [2_000, 12_000] as const;

/** When an action happened, in log time. A stroke lasts from pointerdown to its last point; other actions are instant. */
export interface TimedAction {
	type: Action["type"];
	start: number;
	end: number;
	/** Points of a stroke, 0 for other actions. */
	points: number;
}

export interface SimulatedCheckpoint {
	at: number;
	firstAction: number;
	actionCount: number;
	/** The checkpoint made when the session is finished. */
	final: boolean;
	/** Made while a stroke was being drawn (that stroke isn't in it). */
	duringStroke: boolean;
}

export interface Simulation {
	actions: TimedAction[];
	checkpoints: SimulatedCheckpoint[];
	/** Time of the last thing in the log, taken as when the session was finished. */
	end: number;
}

/**
 * When each action of `log` started and finished. Times never go backwards: an action that claims to start before the
 * previous one finished is moved to when it finished.
 */
export function timeline(log: ProcessLog): TimedAction[] {
	let clock = 0;
	return log.actions.map((a) => {
		const start = Math.max(a.t, clock);
		clock = start;
		let points = 0;
		if (a.type === "stroke") {
			points = a.points.length;
			for (const p of a.points) clock = Math.max(clock, a.t + p.t);
		}
		return { type: a.type, start, end: clock, points };
	});
}

// A stroke's points in between don't matter: no rule cuts on a pause while a stroke is being drawn, and the stroke's
// end is its last point.
type Event =
	| { t: number; kind: "start" }
	| { t: number; kind: "finish"; resume: boolean };

function events(actions: TimedAction[]): Event[] {
	const out: Event[] = [];
	for (const a of actions) {
		if (a.type === "stroke") out.push({ t: a.start, kind: "start" });
		out.push({ t: a.end, kind: "finish", resume: a.type === "resume" });
	}
	return out;
}

/**
 * The checkpoints `policy` would make for `log`, as the canvas would make them. The page is taken to be open
 * throughout, except across a resume: a checkpoint that would fall due while the page was closed is made when it is
 * reopened. The session is taken to be finished right after its last action, with a last checkpoint for anything
 * left.
 */
export function simulate(
	log: ProcessLog,
	policy: CheckpointPolicy,
): Simulation {
	const actions = timeline(log);
	const checkpoints: SimulatedCheckpoint[] = [];
	let now = 0;
	let finished = 0;
	let committed = 0;
	let stroking = false;
	let lastCut = 0;
	let lastActivity = 0;

	const state = () => ({
		now,
		pending: finished - committed,
		stroking,
		lastCut,
		lastActivity,
	});
	const cut = (at: number, final = false) => {
		checkpoints.push({
			at,
			firstAction: committed,
			actionCount: finished - committed,
			final,
			duringStroke: stroking,
		});
		committed = finished;
		lastCut = at;
	};

	for (const ev of events(actions)) {
		const closed = ev.kind === "finish" && ev.resume;
		if (!closed) {
			// A checkpoint due at the very time of the event is made first, as the canvas's timer would.
			const due = dueAt(policy, state());
			if (due !== null && due <= ev.t) cut(due);
		}
		now = ev.t;
		lastActivity = ev.t;
		if (ev.kind === "start") stroking = true;
		if (ev.kind === "finish") {
			stroking = false;
			finished++;
		}
		const due = dueAt(policy, state());
		if (due !== null && due <= now) cut(now);
	}
	if (finished > committed) cut(now, true);
	return { actions, checkpoints, end: now };
}

export interface Stats {
	count: number;
	mean: number;
	p50: number;
	p95: number;
	max: number;
}

export function stats(values: readonly number[]): Stats {
	if (values.length === 0) return { count: 0, mean: 0, p50: 0, p95: 0, max: 0 };
	const sorted = [...values].sort((a, b) => a - b);
	const q = (p: number) =>
		sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
	return {
		count: sorted.length,
		mean: sorted.reduce((s, v) => s + v, 0) / sorted.length,
		p50: q(0.5),
		p95: q(0.95),
		max: sorted[sorted.length - 1],
	};
}

/** What a rule costs and how long it leaves actions uncommitted, over one or more sessions. */
export interface PolicyMetrics {
	sessions: number;
	checkpoints: number;
	/** Estimated from CHECKPOINT_GAS: it doesn't depend on what a checkpoint holds. */
	gas: number;
	/** Gas per minute of session. */
	gasPerMinute: number;
	/** Size of each slice file. */
	sliceBytes: Stats;
	/** Slice and header files of every checkpoint. */
	totalBytes: number;
	/** Actions per checkpoint. */
	actionsPerCheckpoint: Stats;
	/** Per action: from when it finished to when its checkpoint was made. */
	uncommittedMs: Stats;
	/** Checkpoints made while a stroke was being drawn. */
	duringStroke: number;
	/** Checkpoints made sooner after the previous one than each of CONFIRMATION_DELAYS_MS. */
	sooner: number[];
}

export function policyMetrics(
	sims: readonly { log: ProcessLog; sim: Simulation }[],
): PolicyMetrics {
	let checkpoints = 0;
	let gas = 0;
	let totalBytes = 0;
	let duration = 0;
	let duringStroke = 0;
	const sooner = CONFIRMATION_DELAYS_MS.map(() => 0);
	const sliceBytes: number[] = [];
	const perCheckpoint: number[] = [];
	const uncommitted: number[] = [];

	for (const { log, sim } of sims) {
		const header = encodeHeader(log.header).length;
		const n = sim.checkpoints.length;
		checkpoints += n;
		gas += n === 0 ? 0 : CHECKPOINT_GAS.first + (n - 1) * CHECKPOINT_GAS.next;
		duration += sim.end;
		sim.checkpoints.forEach((cp, i) => {
			const end = cp.firstAction + cp.actionCount;
			const bytes = encodeSlice(log.actions.slice(cp.firstAction, end)).length;
			sliceBytes.push(bytes);
			totalBytes += bytes + header;
			perCheckpoint.push(cp.actionCount);
			if (cp.duringStroke) duringStroke++;
			for (let a = cp.firstAction; a < end; a++) {
				uncommitted.push(cp.at - sim.actions[a].end);
			}
			if (i > 0) {
				const gap = cp.at - sim.checkpoints[i - 1].at;
				CONFIRMATION_DELAYS_MS.forEach((d, j) => {
					if (gap < d) sooner[j]++;
				});
			}
		});
	}
	return {
		sessions: sims.length,
		checkpoints,
		gas,
		gasPerMinute: duration > 0 ? gas / (duration / 60_000) : 0,
		sliceBytes: stats(sliceBytes),
		totalBytes,
		actionsPerCheckpoint: stats(perCheckpoint),
		uncommittedMs: stats(uncommitted),
		duringStroke,
		sooner,
	};
}

/** What the recorded sessions look like, independent of any rule: context for choosing a rule's parameters. */
export interface SessionStats {
	sessions: number;
	durationMs: Stats;
	actions: number;
	byType: Record<string, number>;
	strokeMs: Stats;
	pointsPerStroke: Stats;
	/** From the end of one action to the start of the next, leaving out the gaps a resume marks. */
	pauseMs: Stats;
	resumes: number;
}

export function sessionStats(logs: readonly ProcessLog[]): SessionStats {
	const durations: number[] = [];
	const strokeMs: number[] = [];
	const points: number[] = [];
	const pauses: number[] = [];
	const byType: Record<string, number> = {};
	let actions = 0;
	let resumes = 0;
	for (const log of logs) {
		const timed = timeline(log);
		durations.push(timed.at(-1)?.end ?? 0);
		timed.forEach((a, i) => {
			actions++;
			byType[a.type] = (byType[a.type] ?? 0) + 1;
			if (a.type === "stroke") {
				strokeMs.push(a.end - a.start);
				points.push(a.points);
			}
			if (a.type === "resume") resumes++;
			else if (i > 0) pauses.push(a.start - timed[i - 1].end);
		});
	}
	return {
		sessions: logs.length,
		durationMs: stats(durations),
		actions,
		byType,
		strokeMs: stats(strokeMs),
		pointsPerStroke: stats(points),
		pauseMs: stats(pauses),
		resumes,
	};
}
