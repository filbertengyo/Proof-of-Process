import type { Address } from "viem";
import { describe, expect, test } from "vitest";
import vectors from "../../../test/data/checkpoint-vectors.json";
import {
	type CheckpointDomain,
	checkpointHash,
	encodeHeader,
	finishedActions,
	nextCheckpoint,
} from "./checkpoint.ts";
import type { Action, ProcessLog, StrokeAction } from "./log.ts";

const enc = new TextEncoder();

function domainOf(c: (typeof vectors.cases)[number]): CheckpointDomain {
	return {
		chainId: BigInt(c.chainId),
		contract: c.contract as Address,
		sessionId: BigInt(c.sessionId),
		artist: c.artist as Address,
	};
}

const domain = domainOf(vectors.cases[0]);

// The log of the test cases, built in the same order the canvas records it, so its JSON matches the stored bytes.
function sampleLog(): ProcessLog {
	const stroke: StrokeAction = {
		type: "stroke",
		t: 120,
		layer: 1,
		size: 4,
		pointerType: "pen",
		tool: "brush",
		color: 0xff0000,
		points: [
			{ x: 10, y: 20, t: 0, pressure: 512, tiltX: -5, tiltY: 12, twist: 0 },
			{ x: 14, y: 23, t: 8, pressure: 600, tiltX: -5, tiltY: 11, twist: 0 },
		],
	};
	const actions: Action[] = [
		{ type: "addLayer", t: 0, layer: 1, index: 0 },
		{ type: "selectLayer", t: 0, layer: 1 },
		stroke,
		{ type: "fill", t: 300, layer: 1, x: 0, y: 0, color: 0x0000ff },
		{ type: "resume", t: 90_000 },
	];
	return {
		header: { version: 2, renderer: 1, width: 640, height: 480 },
		actions,
	};
}

describe("checkpointHash", () => {
	test.each(vectors.cases)("matches test case $index", (c) => {
		expect(
			checkpointHash(
				domainOf(c),
				c.index,
				c.firstAction,
				c.actionCount,
				enc.encode(c.header),
				enc.encode(c.slice),
			),
		).toBe(c.checkpointHash);
	});

	test("changes with any byte of the slice", () => {
		const c = vectors.cases[0];
		const slice = enc.encode(c.slice);
		slice[slice.length - 3] ^= 1;
		expect(
			checkpointHash(domain, 0, 0, 3, enc.encode(c.header), slice),
		).not.toBe(c.checkpointHash);
	});

	test.each([
		["chainId", { chainId: 1n }],
		["contract", { contract: "0x0000000000000000000000000000000000000001" }],
		["sessionId", { sessionId: 8n }],
		["artist", { artist: "0x0000000000000000000000000000000000000002" }],
	] as const)("is tied to the %s", (_, change) => {
		const c = vectors.cases[0];
		const header = enc.encode(c.header);
		const slice = enc.encode(c.slice);
		expect(
			checkpointHash({ ...domain, ...change }, 0, 0, 3, header, slice),
		).not.toBe(c.checkpointHash);
	});

	test("rejects an empty checkpoint", () => {
		const b = enc.encode("[]");
		expect(() => checkpointHash(domain, 0, 0, 0, b, b)).toThrow();
	});
});

describe("nextCheckpoint", () => {
	test("reproduces the test cases from a log", () => {
		const log = sampleLog();
		const first = nextCheckpoint(log, domain, { count: 0, committed: 0 }, 3);
		const second = nextCheckpoint(log, domain, { count: 1, committed: 3 }, 5);

		for (const [cp, c] of [
			[first, vectors.cases[0]],
			[second, vectors.cases[1]],
		] as const) {
			expect(cp).not.toBeNull();
			expect(new TextDecoder().decode(cp?.headerBytes)).toBe(c.header);
			expect(new TextDecoder().decode(cp?.sliceBytes)).toBe(c.slice);
			expect(cp).toMatchObject({
				index: c.index,
				firstAction: c.firstAction,
				actionCount: c.actionCount,
				checkpointHash: c.checkpointHash,
			});
		}
	});

	test("returns null when nothing new is finished", () => {
		const log = sampleLog();
		expect(
			nextCheckpoint(log, domain, { count: 2, committed: 5 }, 5),
		).toBeNull();
	});

	test("leaves out a stroke still being drawn", () => {
		const log = sampleLog();
		log.actions.length = 3; // the stroke is the last action
		const finished = finishedActions(log, true);
		expect(finished).toBe(2);

		const cp = nextCheckpoint(
			log,
			domain,
			{ count: 0, committed: 0 },
			finished,
		);
		expect(cp?.actionCount).toBe(2);
		expect(new TextDecoder().decode(cp?.sliceBytes)).not.toContain("stroke");
	});

	test("is not changed by later changes to the log", () => {
		const log = sampleLog();
		const cp = nextCheckpoint(log, domain, { count: 0, committed: 0 }, 3);
		(log.actions[2] as StrokeAction).points.push({
			x: 1,
			y: 1,
			t: 9,
			pressure: 0,
			tiltX: 0,
			tiltY: 0,
			twist: 0,
		});
		expect(cp?.checkpointHash).toBe(vectors.cases[0].checkpointHash);
	});

	test("rejects inconsistent progress", () => {
		const log = sampleLog();
		expect(() =>
			nextCheckpoint(log, domain, { count: 0, committed: 4 }, 3),
		).toThrow();
		expect(() =>
			nextCheckpoint(log, domain, { count: 0, committed: 0 }, 6),
		).toThrow();
	});
});

describe("encodeHeader", () => {
	test("includes the renderer version", () => {
		expect(new TextDecoder().decode(encodeHeader(sampleLog().header))).toBe(
			vectors.cases[0].header,
		);
	});
});
