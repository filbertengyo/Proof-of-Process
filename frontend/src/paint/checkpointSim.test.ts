import { describe, expect, test } from "vitest";
import { encodeHeader, encodeSlice } from "./checkpoint.ts";
import { parsePolicy } from "./checkpointPolicy.ts";
import {
	CHECKPOINT_GAS,
	policyMetrics,
	sessionStats,
	simulate,
	stats,
	timeline,
} from "./checkpointSim.ts";
import type { Action, ProcessLog } from "./log.ts";

/** A stroke from `t` lasting `ms`. */
function stroke(t: number, ms: number): Action {
	return {
		type: "stroke",
		t,
		layer: 1,
		size: 2,
		pointerType: "pen",
		tool: "brush",
		color: 0,
		points: [
			{ x: 0, y: 0, t: 0, pressure: 0, tiltX: 0, tiltY: 0, twist: 0 },
			{ x: 1, y: 1, t: ms, pressure: 0, tiltX: 0, tiltY: 0, twist: 0 },
		],
	};
}

function logOf(actions: Action[]): ProcessLog {
	return {
		header: { version: 2, renderer: 1, width: 8, height: 8 },
		actions,
	};
}

// Actions 0-1 at 0; strokes ending at 1.5 s, 3.5 s and 10.5 s; a fill at 11 s.
const sample = logOf([
	{ type: "addLayer", t: 0, layer: 1, index: 0 },
	{ type: "selectLayer", t: 0, layer: 1 },
	stroke(1_000, 500),
	stroke(3_000, 500),
	stroke(10_000, 500),
	{ type: "fill", t: 11_000, layer: 1, x: 0, y: 0, color: 0 },
]);

const cuts = (log: ProcessLog, spec: string) =>
	simulate(log, parsePolicy(spec)).checkpoints.map((c) => [
		c.at,
		c.firstAction,
		c.actionCount,
	]);

describe("timeline", () => {
	test("a stroke ends at its last point", () => {
		expect(timeline(sample)[2]).toEqual({
			type: "stroke",
			start: 1_000,
			end: 1_500,
			points: 2,
		});
	});

	test("never goes backwards", () => {
		const t = timeline(
			logOf([stroke(1_000, 500), { type: "resume", t: 1_200 }]),
		);
		expect(t[1].start).toBe(1_500);
	});
});

describe("simulate", () => {
	test("every N actions, plus a last checkpoint for the rest", () => {
		expect(cuts(sample, "actions:2")).toEqual([
			[0, 0, 2],
			[3_500, 2, 2],
			[11_000, 4, 2],
		]);
		expect(cuts(sample, "actions:4")).toEqual([
			[3_500, 0, 4],
			[11_000, 4, 2],
		]);
	});

	test("interval: at the interval, or when something next finishes", () => {
		expect(cuts(sample, "interval:2s")).toEqual([
			[2_000, 0, 3],
			[4_000, 3, 1],
			[10_500, 4, 1],
			[11_000, 5, 1],
		]);
	});

	test("interval: leaves out a stroke being drawn", () => {
		const sim = simulate(
			logOf([
				{ type: "addLayer", t: 0, layer: 1, index: 0 },
				stroke(500, 3_000),
			]),
			parsePolicy("interval:1s"),
		);
		expect(sim.checkpoints[0]).toMatchObject({
			at: 1_000,
			actionCount: 1,
			duringStroke: true,
		});
	});

	test("idle: after a pause, not during strokes", () => {
		expect(cuts(sample, "idle:2s")).toEqual([
			[5_500, 0, 4],
			[11_000, 4, 2],
		]);
	});

	test("hybrid: the pause or the maximum, whichever comes first", () => {
		// 3 s after the start; 3 s after that (the pause would be 8.5 s); then on finishing after 3 s more.
		expect(cuts(sample, "hybrid:5s/3s")).toEqual([
			[3_000, 0, 3],
			[6_000, 3, 1],
			[10_500, 4, 1],
			[11_000, 5, 1],
		]);
	});

	test("a checkpoint due while the page was closed is made on reopening", () => {
		const log = logOf([
			{ type: "addLayer", t: 0, layer: 1, index: 0 },
			{ type: "resume", t: 60_000 },
			{ type: "fill", t: 60_100, layer: 1, x: 0, y: 0, color: 0 },
			stroke(70_000, 500),
		]);
		// Not at 2 s, while the page was closed: 2 s after the first thing done on reopening.
		expect(cuts(log, "idle:2s")).toEqual([
			[62_100, 0, 3],
			[70_500, 3, 1],
		]);
		expect(cuts(log, "interval:10s")).toEqual([
			[60_000, 0, 2],
			[70_000, 2, 1],
			[70_500, 3, 1],
		]);
	});

	test("covers every action exactly once", () => {
		for (const spec of [
			"actions:3",
			"interval:1s",
			"idle:500ms",
			"hybrid:1s/2s",
		]) {
			const { checkpoints } = simulate(sample, parsePolicy(spec));
			let next = 0;
			for (const c of checkpoints) {
				expect(c.firstAction).toBe(next);
				expect(c.actionCount).toBeGreaterThan(0);
				next += c.actionCount;
			}
			expect(next).toBe(sample.actions.length);
		}
	});
});

describe("policyMetrics", () => {
	test("counts cost, size and uncommitted time", () => {
		const sim = simulate(sample, parsePolicy("actions:4"));
		const m = policyMetrics([{ log: sample, sim }]);
		expect(m.checkpoints).toBe(2);
		expect(m.gas).toBe(CHECKPOINT_GAS.first + CHECKPOINT_GAS.next);
		const header = encodeHeader(sample.header).length;
		const slices = [
			encodeSlice(sample.actions.slice(0, 4)).length,
			encodeSlice(sample.actions.slice(4)).length,
		];
		expect(m.totalBytes).toBe(slices[0] + slices[1] + 2 * header);
		// Waits: 3.5, 3.5, 2, 0 in the first checkpoint; 0.5, 0 in the last.
		expect(m.uncommittedMs.max).toBe(3_500);
		expect(m.uncommittedMs.count).toBe(6);
		expect(m.sooner).toEqual([0, 1]);
	});
});

describe("sessionStats", () => {
	test("describes the session", () => {
		const s = sessionStats([sample]);
		expect(s.actions).toBe(6);
		expect(s.byType.stroke).toBe(3);
		expect(s.strokeMs.max).toBe(500);
		expect(s.pauseMs.max).toBe(6_500);
		expect(s.durationMs.max).toBe(11_000);
	});
});

test("stats", () => {
	expect(stats([5, 1, 3, 2, 4])).toEqual({
		count: 5,
		mean: 3,
		p50: 3,
		p95: 5,
		max: 5,
	});
	expect(stats([]).count).toBe(0);
});
