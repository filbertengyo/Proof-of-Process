import { describe, expect, test } from "vitest";
import {
	type CheckpointPolicy,
	type CheckpointState,
	describePolicy,
	dueAt,
	formatPolicy,
	parsePolicy,
} from "./checkpointPolicy.ts";

const base: CheckpointState = {
	now: 10_000,
	pending: 1,
	stroking: false,
	lastCut: 0,
	lastActivity: 9_000,
};

describe("dueAt", () => {
	test("is never due with nothing pending", () => {
		for (const spec of [
			"actions:1",
			"interval:1s",
			"idle:1s",
			"hybrid:1s/2s",
		]) {
			expect(dueAt(parsePolicy(spec), { ...base, pending: 0 })).toBeNull();
		}
	});

	test("actions: due once enough are pending", () => {
		const p: CheckpointPolicy = { kind: "actions", count: 3 };
		expect(dueAt(p, { ...base, pending: 2 })).toBeNull();
		expect(dueAt(p, { ...base, pending: 3 })).toBe(10_000);
	});

	test("interval: counts from the previous checkpoint, not before now", () => {
		const p: CheckpointPolicy = { kind: "interval", ms: 5_000 };
		expect(dueAt(p, { ...base, lastCut: 8_000 })).toBe(13_000);
		expect(dueAt(p, { ...base, lastCut: 1_000 })).toBe(10_000);
		// While stroking too: the stroke just isn't in the checkpoint.
		expect(dueAt(p, { ...base, lastCut: 8_000, stroking: true })).toBe(13_000);
	});

	test("idle: counts from the last activity, never mid-stroke", () => {
		const p: CheckpointPolicy = { kind: "idle", ms: 2_000 };
		expect(dueAt(p, base)).toBe(11_000);
		expect(dueAt(p, { ...base, lastActivity: 5_000 })).toBe(10_000);
		expect(dueAt(p, { ...base, stroking: true })).toBeNull();
	});

	test("hybrid: whichever comes first", () => {
		const p: CheckpointPolicy = {
			kind: "hybrid",
			idleMs: 2_000,
			maxMs: 30_000,
		};
		expect(dueAt(p, base)).toBe(11_000);
		expect(dueAt(p, { ...base, lastCut: -19_500 })).toBe(10_500);
		expect(dueAt(p, { ...base, stroking: true })).toBe(30_000);
	});
});

describe("parsePolicy / formatPolicy", () => {
	test.each([
		["actions:20", { kind: "actions", count: 20 }],
		["interval:30s", { kind: "interval", ms: 30_000 }],
		["idle:1500ms", { kind: "idle", ms: 1_500 }],
		["idle:0.5s", { kind: "idle", ms: 500 }],
		["hybrid:2s/1m", { kind: "hybrid", idleMs: 2_000, maxMs: 60_000 }],
	])("%s", (spec, policy) => {
		expect(parsePolicy(spec)).toEqual(policy);
		expect(parsePolicy(formatPolicy(policy as CheckpointPolicy))).toEqual(
			policy,
		);
	});

	test.each([
		"",
		"actions",
		"actions:0",
		"actions:2.5",
		"interval:30",
		"idle:-1s",
		"hybrid:2s",
		"hybrid:2s/0s",
		"often:1s",
	])("rejects %j", (spec) => {
		expect(() => parsePolicy(spec)).toThrow();
	});
});

test("describePolicy", () => {
	expect(describePolicy(parsePolicy("hybrid:2s/30s"))).toBe(
		"After a 2 s pause, or at most every 30 s",
	);
	expect(describePolicy(parsePolicy("actions:1"))).toBe("Every 1 action");
});
