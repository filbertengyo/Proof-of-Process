import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { PaintDocument } from "./document.ts";
import {
	type Action,
	type Point,
	type ProcessLog,
	type StrokeAction,
	upgradeLog,
} from "./log.ts";

const header = { version: 2, renderer: 1, width: 64, height: 48 } as const;

function pt(x: number, y: number, t = 0): Point {
	return { x, y, t, pressure: 512, tiltX: 0, tiltY: 0, twist: 0 };
}

function brush(
	layer: number,
	size: number,
	color: number,
	points: Point[],
): StrokeAction {
	return {
		type: "stroke",
		t: 0,
		layer,
		tool: "brush",
		color,
		size,
		pointerType: "pen",
		points,
	};
}

function eraser(layer: number, size: number, points: Point[]): StrokeAction {
	return {
		type: "stroke",
		t: 0,
		layer,
		tool: "eraser",
		size,
		pointerType: "mouse",
		points,
	};
}

function docWith(...actions: Action[]): PaintDocument {
	return PaintDocument.replay({
		header,
		actions: [{ type: "addLayer", t: 0, layer: 1, index: 0 }, ...actions],
	});
}

/** Coordinates of the opaque pixels of a layer. */
function painted(doc: PaintDocument, layer: number): string[] {
	const px = doc.layer(layer).pixels;
	const out: string[] = [];
	for (let i = 0; i < px.length; i += 4) {
		if (px[i + 3] === 255) {
			const p = i / 4;
			out.push(`${p % doc.width},${Math.floor(p / doc.width)}`);
		}
	}
	return out;
}

function rgbAt(img: Uint8ClampedArray, width: number, x: number, y: number) {
	const i = (y * width + x) * 4;
	return [img[i], img[i + 1], img[i + 2], img[i + 3]];
}

function sha256(bytes: Uint8ClampedArray): string {
	return createHash("sha256").update(bytes).digest("hex");
}

describe("brush", () => {
	test("size 1 paints one pixel", () => {
		const doc = docWith(brush(1, 1, 0xff0000, [pt(5, 5)]));
		expect(painted(doc, 1)).toEqual(["5,5"]);
	});

	test("size 2 paints a 2x2 block up and left of the point", () => {
		const doc = docWith(brush(1, 2, 0xff0000, [pt(5, 5)]));
		expect(painted(doc, 1)).toEqual(["4,4", "5,4", "4,5", "5,5"]);
	});

	test("size 5 paints a symmetric disc", () => {
		const doc = docWith(brush(1, 5, 0xff0000, [pt(10, 10)]));
		const px = painted(doc, 1);
		expect(px).toHaveLength(21);
		expect(px).toContain("12,11");
		expect(px).toContain("8,9");
		expect(px).not.toContain("12,12");
	});

	test("consecutive points are joined without gaps", () => {
		const doc = docWith(brush(1, 1, 0x00ff00, [pt(0, 0), pt(9, 3)]));
		const px = painted(doc, 1);
		expect(px).toHaveLength(10);
		expect(px).toContain("0,0");
		expect(px).toContain("9,3");
	});

	test("paints the colour opaquely", () => {
		const doc = docWith(brush(1, 1, 0x123456, [pt(1, 1)]));
		expect(rgbAt(doc.layer(1).pixels, 64, 1, 1)).toEqual([
			0x12, 0x34, 0x56, 255,
		]);
	});

	test("clips at the canvas edge and clamps far-off points", () => {
		const doc = docWith(brush(1, 4, 0, [pt(-1e9, 0), pt(0, 1e9)]));
		expect(painted(doc, 1)).toContain("0,47");
	});
});

describe("isBlank", () => {
	test("is blank until something is painted, on any layer", () => {
		expect(docWith().isBlank()).toBe(true);
		expect(
			docWith({ type: "addLayer", t: 0, layer: 2, index: 1 }).isBlank(),
		).toBe(true);
		expect(
			docWith(
				{ type: "addLayer", t: 0, layer: 2, index: 1 },
				brush(2, 1, 0, [pt(5, 5)]),
			).isBlank(),
		).toBe(false);
	});

	test("is blank again once everything painted is erased", () => {
		const doc = docWith(brush(1, 1, 0, [pt(5, 5)]), eraser(1, 1, [pt(5, 5)]));
		expect(doc.isBlank()).toBe(true);
	});

	test("counts white paint, which is invisible on the background", () => {
		expect(docWith(brush(1, 1, 0xffffff, [pt(5, 5)])).isBlank()).toBe(false);
	});
});

describe("eraser", () => {
	test("makes pixels transparent and shows the layer below", () => {
		const doc = docWith(
			brush(1, 3, 0x0000ff, [pt(10, 10)]),
			{ type: "addLayer", t: 0, layer: 2, index: 1 },
			brush(2, 3, 0xff0000, [pt(10, 10)]),
			eraser(2, 1, [pt(10, 10)]),
		);
		expect(rgbAt(doc.layer(2).pixels, 64, 10, 10)).toEqual([0, 0, 0, 0]);
		expect(rgbAt(doc.composite(), 64, 10, 10)).toEqual([0, 0, 255, 255]);
		expect(rgbAt(doc.composite(), 64, 11, 10)).toEqual([255, 0, 0, 255]);
	});
});

describe("fill", () => {
	// A closed 1-pixel square outline from (10,10) to (20,20).
	const square = brush(1, 1, 0x000000, [
		pt(10, 10),
		pt(20, 10),
		pt(20, 20),
		pt(10, 20),
		pt(10, 10),
	]);

	test("fills inside an outline and stops at it", () => {
		const doc = docWith(square, {
			type: "fill",
			t: 0,
			layer: 1,
			x: 15,
			y: 15,
			color: 0x00ff00,
		});
		const img = doc.layer(1).pixels;
		expect(rgbAt(img, 64, 11, 11)).toEqual([0, 255, 0, 255]);
		expect(rgbAt(img, 64, 19, 19)).toEqual([0, 255, 0, 255]);
		expect(rgbAt(img, 64, 10, 15)).toEqual([0, 0, 0, 255]);
		expect(rgbAt(img, 64, 9, 15)).toEqual([0, 0, 0, 0]);
		expect(painted(doc, 1)).toHaveLength(40 + 81);
	});

	test("fills outside around the outline", () => {
		const doc = docWith(square, {
			type: "fill",
			t: 0,
			layer: 1,
			x: 0,
			y: 0,
			color: 0x00ff00,
		});
		expect(painted(doc, 1)).toHaveLength(64 * 48 - 81);
	});

	test("fills a concave region completely", () => {
		// A U shape whose inside needs the fill to go down one arm and up the other.
		const u = brush(1, 1, 0, [
			pt(5, 5),
			pt(5, 30),
			pt(30, 30),
			pt(30, 5),
			pt(25, 5),
			pt(25, 25),
			pt(10, 25),
			pt(10, 5),
			pt(5, 5),
		]);
		const doc = docWith(u, {
			type: "fill",
			t: 0,
			layer: 1,
			x: 7,
			y: 7,
			color: 0xff0000,
		});
		const img = doc.layer(1).pixels;
		expect(rgbAt(img, 64, 28, 7)).toEqual([255, 0, 0, 255]);
		expect(rgbAt(img, 64, 15, 15)).toEqual([0, 0, 0, 0]);
	});

	test("only looks at its own layer", () => {
		const doc = docWith(
			square,
			{ type: "addLayer", t: 0, layer: 2, index: 1 },
			{ type: "fill", t: 0, layer: 2, x: 15, y: 15, color: 0x00ff00 },
		);
		expect(painted(doc, 2)).toHaveLength(64 * 48);
	});
});

describe("layers", () => {
	test("moving a layer changes which one is on top", () => {
		const doc = docWith(
			brush(1, 1, 0x0000ff, [pt(3, 3)]),
			{ type: "addLayer", t: 0, layer: 2, index: 1 },
			brush(2, 1, 0xff0000, [pt(3, 3)]),
		);
		expect(rgbAt(doc.composite(), 64, 3, 3)).toEqual([255, 0, 0, 255]);
		doc.apply({ type: "moveLayer", t: 0, layer: 2, index: 0 });
		expect(rgbAt(doc.composite(), 64, 3, 3)).toEqual([0, 0, 255, 255]);
		doc.apply({ type: "deleteLayer", t: 0, layer: 1 });
		expect(rgbAt(doc.composite(), 64, 3, 3)).toEqual([255, 0, 0, 255]);
		expect(doc.layers.map((l) => l.id)).toEqual([2]);
	});

	test("selecting records the active layer", () => {
		const doc = docWith({ type: "selectLayer", t: 0, layer: 1 });
		expect(doc.activeLayer).toBe(1);
	});
});

describe("validation", () => {
	const bad: [string, Action][] = [
		["non-integer x", brush(1, 1, 0, [pt(1.5, 1)])],
		["unknown layer", brush(9, 1, 0, [pt(1, 1)])],
		["size 0", brush(1, 0, 0, [pt(1, 1)])],
		["colour out of range", brush(1, 1, 0x1000000, [pt(1, 1)])],
		[
			"pressure out of range",
			brush(1, 1, 0, [{ ...pt(1, 1), pressure: 1024 }]),
		],
		[
			"fill outside the canvas",
			{ type: "fill", t: 0, layer: 1, x: 64, y: 0, color: 0 },
		],
		["duplicate layer", { type: "addLayer", t: 0, layer: 1, index: 0 }],
		["move out of range", { type: "moveLayer", t: 0, layer: 1, index: 1 }],
	];
	for (const [name, action] of bad) {
		test(`rejects ${name}`, () => {
			expect(() => docWith(action)).toThrow();
		});
	}

	test("rejects an unknown log version", () => {
		expect(
			() =>
				new PaintDocument({
					...header,
					version: 3,
				} as unknown as typeof header),
		).toThrow();
	});

	test("rejects an unknown renderer version", () => {
		expect(
			() =>
				new PaintDocument({
					...header,
					renderer: 2,
				} as unknown as typeof header),
		).toThrow();
	});
});

/** A fixed pseudo-random session covering every action type, from a seeded generator. */
function sampleLog(): ProcessLog {
	// mulberry32: 32-bit integer operations only, so it is exact in every engine.
	let seed = 1;
	const rand = (n: number) => {
		seed = (seed + 0x6d2b79f5) | 0;
		let z = Math.imul(seed ^ (seed >>> 15), seed | 1);
		z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
		return ((z ^ (z >>> 14)) >>> 0) % n;
	};
	const actions: Action[] = [
		{ type: "addLayer", t: 0, layer: 1, index: 0 },
		{ type: "selectLayer", t: 0, layer: 1 },
		{ type: "addLayer", t: 10, layer: 2, index: 1 },
		{ type: "selectLayer", t: 10, layer: 2 },
	];
	for (let i = 0; i < 40; i++) {
		const layer = 1 + rand(2);
		const points = Array.from({ length: 2 + rand(20) }, (_, k) => ({
			x: rand(700) - 30,
			y: rand(540) - 30,
			t: k * 8,
			pressure: rand(1024),
			tiltX: rand(181) - 90,
			tiltY: rand(181) - 90,
			twist: rand(360),
		}));
		const size = 1 + rand(40);
		actions.push(
			rand(4) === 0
				? eraser(layer, size, points)
				: brush(layer, size, rand(0x1000000), points),
		);
		if (i % 10 === 9) {
			actions.push({
				type: "fill",
				t: 100 + i,
				// Only on the bottom layer: a fill on an upper layer floods it and hides the rest.
				layer: 1,
				x: rand(640),
				y: rand(480),
				color: rand(0x1000000),
			});
		}
	}
	actions.push(
		{ type: "addLayer", t: 900, layer: 3, index: 0 },
		{ type: "fill", t: 901, layer: 3, x: 0, y: 0, color: 0xf0e0d0 },
		{ type: "moveLayer", t: 902, layer: 3, index: 1 },
	);
	return {
		header: { version: 2, renderer: 1, width: 640, height: 480 },
		actions,
	};
}

describe("replay", () => {
	test("is deterministic", () => {
		const a = PaintDocument.replay(sampleLog());
		const b = PaintDocument.replay(JSON.parse(JSON.stringify(sampleLog())));
		expect(sha256(a.composite())).toBe(sha256(b.composite()));
	});

	// Pinned output of sampleLog(). If this fails, the renderer's output changed and every recorded
	// log would replay differently: bump RENDERER_VERSION rather than updating the hashes.
	test("matches the pinned output", () => {
		const doc = PaintDocument.replay(sampleLog());
		expect({
			composite: sha256(doc.composite()),
			layers: doc.layers.map((l) => [l.id, sha256(l.pixels)]),
		}).toEqual({
			composite:
				"9ecea94538fb869e21cc7c5ca7e51926ee721eb967ef56aecd58a8a7830ca860",
			layers: [
				[1, "59994047948094b6dbdba7a4ae1ba8ca20c2deaa1d25ae60e6e8ca267b7a14ba"],
				[3, "38dcc22d03d7d1eb556ef5a5d71f5a2735af79e590f321c5f1b350979fc9a3f6"],
				[2, "3e36c128daf72a366678405938dfa342c7508209653822b172710abfe299823f"],
			],
		});
	});
});

describe("upgradeLog", () => {
	test("gives a version 1 log renderer 1, which replays it unchanged", () => {
		const log = sampleLog();
		const v1 = {
			header: { version: 1, width: 640, height: 480 },
			actions: log.actions,
		} as unknown as ProcessLog;
		upgradeLog(v1);
		expect(v1.header).toEqual(log.header);
		expect(sha256(PaintDocument.replay(v1).composite())).toBe(
			sha256(PaintDocument.replay(log).composite()),
		);
	});
});
