import { describe, expect, test } from "vitest";
import { PaintDocument } from "./document.ts";
import type { Action, Point, ProcessLog, StrokeAction } from "./log.ts";
import { captureSnapshot } from "./snapshot.ts";

function pt(x: number, y: number): Point {
	return { x, y, t: 0, pressure: 512, tiltX: 0, tiltY: 0, twist: 0 };
}

function session() {
	const log: ProcessLog = {
		header: { version: 1, width: 32, height: 24 },
		actions: [],
	};
	const doc = new PaintDocument(log.header);
	const record = (a: Action) => {
		doc.apply(a);
		log.actions.push(a);
	};
	record({ type: "addLayer", t: 0, layer: 1, index: 0 });
	record({ type: "selectLayer", t: 0, layer: 1 });
	return { log, doc, record };
}

function sameLayers(
	a: { id: number; pixels: Uint8ClampedArray }[],
	b: typeof a,
) {
	expect(a.map((l) => l.id)).toEqual(b.map((l) => l.id));
	a.forEach((l, i) => {
		expect(Buffer.from(l.pixels).equals(Buffer.from(b[i].pixels))).toBe(true);
	});
}

describe("captureSnapshot", () => {
	test("replaying its log reproduces its pixels", () => {
		const { log, doc, record } = session();
		record({
			type: "stroke",
			t: 5,
			layer: 1,
			tool: "brush",
			color: 0xff0000,
			size: 3,
			pointerType: "pen",
			points: [pt(2, 2), pt(20, 10)],
		});
		record({ type: "fill", t: 9, layer: 1, x: 0, y: 23, color: 0x00ff00 });

		const snap = captureSnapshot(log, doc);
		const replayed = PaintDocument.replay(snap.log);
		sameLayers(snap.layers, replayed.layers);
		expect(
			Buffer.from(snap.composite).equals(Buffer.from(replayed.composite())),
		).toBe(true);
	});

	test("is not changed by later drawing", () => {
		const { log, doc, record } = session();
		const snap = captureSnapshot(log, doc);
		record({ type: "fill", t: 1, layer: 1, x: 0, y: 0, color: 0x0000ff });

		expect(snap.log.actions).toHaveLength(2);
		expect(snap.layers[0].pixels.every((v) => v === 0)).toBe(true);
	});

	test("captures a stroke in progress consistently", () => {
		const { log, doc } = session();
		const stroke: StrokeAction = {
			type: "stroke",
			t: 3,
			layer: 1,
			tool: "brush",
			color: 0x123456,
			size: 1,
			pointerType: "mouse",
			points: [],
		};
		doc.beginStroke(stroke);
		log.actions.push(stroke);
		for (const p of [pt(1, 1), pt(5, 1)]) {
			stroke.points.push(p);
			doc.strokeTo(p);
		}

		const snap = captureSnapshot(log, doc);
		// More of the stroke after the snapshot must not leak into it.
		stroke.points.push(pt(5, 9));
		doc.strokeTo(pt(5, 9));
		doc.endStroke();

		expect((snap.log.actions[2] as StrokeAction).points).toHaveLength(2);
		sameLayers(snap.layers, PaintDocument.replay(snap.log).layers);
	});

	test("a resume action changes nothing", () => {
		const { log, doc, record } = session();
		const before = captureSnapshot(log, doc);
		record({ type: "resume", t: 60_000 });
		sameLayers(before.layers, captureSnapshot(log, doc).layers);
	});
});
