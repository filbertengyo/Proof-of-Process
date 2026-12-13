import { describe, expect, test } from "vitest";
import { parsePolicy } from "#/paint/checkpointPolicy.ts";
import { simulate } from "#/paint/checkpointSim.ts";
import { PaintDocument } from "#/paint/document.ts";
import type { Action, StrokeAction } from "#/paint/log.ts";
import { CheckpointScheduler } from "./checkpoints.ts";
import { newSession } from "./session.ts";

function stroke(t: number, ms: number): StrokeAction {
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

// After the two actions every new session starts with.
const LATER: Action[] = [
	stroke(1_000, 500),
	stroke(3_000, 500),
	{ type: "fill", t: 4_000, layer: 1, x: 0, y: 0, color: 0 },
	stroke(10_000, 2_500),
	{ type: "addLayer", t: 13_000, layer: 2, index: 1 },
	{ type: "selectLayer", t: 13_000, layer: 2 },
	stroke(20_000, 500),
];

/**
 * Draws LATER as the canvas would, checking for a due checkpoint every 10 ms of log time, and finishes the session
 * right after the last action.
 */
function draw(spec: string) {
	const session = newSession(16, 16, 0, parsePolicy(spec));
	const doc = PaintDocument.replay(session.log);
	const s = new CheckpointScheduler(session, doc, 0);
	const step = (until: number, now: { t: number }) => {
		for (; now.t <= until; now.t += 10) s.tick(now.t);
		now.t = until;
	};
	const now = { t: 0 };
	for (const a of LATER) {
		step(a.t, now);
		if (a.type !== "stroke") {
			doc.apply(a);
			session.log.actions.push(a);
			s.activity(a.t);
			s.tick(a.t);
			continue;
		}
		const live: StrokeAction = { ...a, points: [] };
		doc.beginStroke(live);
		session.log.actions.push(live);
		for (const p of a.points) {
			step(a.t + p.t, now);
			live.points.push(p);
			doc.strokeTo(p);
			s.activity(a.t + p.t);
		}
		doc.endStroke();
		s.tick(now.t);
	}
	s.cutAll(now.t);
	return session;
}

describe("CheckpointScheduler", () => {
	test.each([
		"actions:2",
		"interval:2s",
		"idle:1s",
		"idle:3s",
		"hybrid:1s/2s",
		"hybrid:3s/5s",
	])("makes the checkpoints the simulator predicts: %s", (spec) => {
		const session = draw(spec);
		const predicted = simulate(session.log, parsePolicy(spec)).checkpoints;
		expect(session.checkpoints).toEqual(
			predicted.map(({ at, firstAction, actionCount }) => ({
				at,
				firstAction,
				actionCount,
			})),
		);
	});

	test("leaves out a stroke being drawn", () => {
		const session = newSession(16, 16, 0, parsePolicy("interval:1s"));
		const doc = PaintDocument.replay(session.log);
		const s = new CheckpointScheduler(session, doc, 0);
		const live = stroke(500, 0);
		doc.beginStroke(live);
		session.log.actions.push(live);
		expect(s.pending).toBe(2);
		expect(s.tick(1_000)).toEqual({
			at: 1_000,
			firstAction: 0,
			actionCount: 2,
		});
		expect(s.pending).toBe(0);
		doc.endStroke();
		expect(s.pending).toBe(1);
	});

	test("cutAll makes nothing when nothing is pending", () => {
		const session = newSession(16, 16, 0, parsePolicy("actions:100"));
		const s = new CheckpointScheduler(
			session,
			PaintDocument.replay(session.log),
			0,
		);
		expect(s.cutAll(5)).toEqual({ at: 5, firstAction: 0, actionCount: 2 });
		expect(s.cutAll(6)).toBeNull();
	});
});
