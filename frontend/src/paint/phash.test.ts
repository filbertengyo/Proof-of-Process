import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { hexToBytes } from "viem";
import { beforeAll, describe, expect, test } from "vitest";
import { PaintDocument } from "./document.ts";
import type { Action, Point } from "./log.ts";
import { finalWorkPHash, type PdqModule, pdqHash } from "./phash.ts";

// loadPdq() is for the browser; in Node the Emscripten glue is a CommonJS module and the WASM is read from disk.
const wasmDir = fileURLToPath(
	new URL("../../node_modules/pdq-wasm/wasm/", import.meta.url),
);
let pdq: PdqModule;
beforeAll(async () => {
	const create = createRequire(import.meta.url)(`${wasmDir}pdq.js`);
	pdq = await create({ wasmBinary: readFileSync(`${wasmDir}pdq.wasm`) });
});

function line(x0: number, y0: number, x1: number, y1: number): Point[] {
	const steps = 12;
	return Array.from({ length: steps + 1 }, (_, k) => ({
		x: Math.round(x0 + ((x1 - x0) * k) / steps),
		y: Math.round(y0 + ((y1 - y0) * k) / steps),
		t: k * 8,
		pressure: 700,
		tiltX: 0,
		tiltY: 0,
		twist: 0,
	}));
}

function stroke(color: number, size: number, points: Point[]): Action {
	return {
		type: "stroke",
		t: 0,
		layer: 1,
		tool: "brush",
		color,
		size,
		pointerType: "mouse",
		points,
	};
}

function docWith(...actions: Action[]): PaintDocument {
	return PaintDocument.replay({
		header: { version: 2, renderer: 1, width: 320, height: 240 },
		actions: [{ type: "addLayer", t: 0, layer: 1, index: 0 }, ...actions],
	});
}

const drawing = () =>
	docWith(
		{ type: "fill", t: 0, layer: 1, x: 0, y: 0, color: 0x3060a0 },
		stroke(0xf0c040, 40, line(20, 200, 300, 40)),
		stroke(0x202020, 12, line(40, 30, 160, 220)),
		stroke(0xe04040, 24, line(180, 120, 310, 230)),
	);
const sketch = () => docWith(stroke(0x000000, 3, line(100, 120, 220, 120)));

function distance(a: `0x${string}`, b: `0x${string}`): number {
	const x = hexToBytes(a);
	const y = hexToBytes(b);
	let bits = 0;
	for (let i = 0; i < x.length; i++) {
		for (let v = x[i] ^ y[i]; v; v &= v - 1) bits++;
	}
	return bits;
}

/** Halves an RGBA image by averaging 2×2 blocks, as a smaller copy of the work found elsewhere would be. */
function halve(rgba: Uint8ClampedArray, width: number, height: number) {
	const out = new Uint8ClampedArray((width / 2) * (height / 2) * 4);
	for (let y = 0; y < height / 2; y++) {
		for (let x = 0; x < width / 2; x++) {
			for (let c = 0; c < 4; c++) {
				const at = (dx: number, dy: number) =>
					rgba[((2 * y + dy) * width + 2 * x + dx) * 4 + c];
				out[(y * (width / 2) + x) * 4 + c] =
					(at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
			}
		}
	}
	return out;
}

describe("pdqHash", () => {
	// Expected values from an independent Go port of PDQ (github.com/haileyok/gopdq) on the same pixels.
	test("matches another PDQ implementation, in Meta's hex form", () => {
		expect(finalWorkPHash(pdq, drawing())).toEqual({
			hash: "0x25bbade8e96c0be2be33822862ce34e2ca93e33738e58e27c3a931c3047add78",
			quality: 100,
		});
		expect(finalWorkPHash(pdq, sketch())).toEqual({
			hash: "0xb0d34f2c4f2cb0d3b0d34f2c4f2cb0d3b0d34f2c4f2cb0d3b0d34f2c4f2cb0d3",
			quality: 42,
		});
	});

	test("finds a resized copy of the work", () => {
		const doc = drawing();
		const full = finalWorkPHash(pdq, doc).hash;
		const half = pdqHash(pdq, halve(doc.composite(), 320, 240), 160, 120);
		expect(distance(full, half.hash)).toBeLessThanOrEqual(31);
		expect(distance(full, finalWorkPHash(pdq, sketch()).hash)).toBeGreaterThan(
			64,
		);
	});

	test("rejects pixels that don't match the size", () => {
		expect(() => pdqHash(pdq, new Uint8ClampedArray(12), 2, 2)).toThrow(
			"Expected 16 bytes",
		);
	});
});

describe("finalWorkPHash", () => {
	test("rejects a single-colour image", () => {
		expect(() => finalWorkPHash(pdq, docWith())).toThrow("too plain");
		expect(() =>
			finalWorkPHash(
				pdq,
				docWith({ type: "fill", t: 0, layer: 1, x: 0, y: 0, color: 0 }),
			),
		).toThrow("too plain");
	});
});
