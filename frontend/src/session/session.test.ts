import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { PaintDocument } from "#/paint/document.ts";
import type { StrokeAction } from "#/paint/log.ts";
import {
	endSession,
	lastTime,
	newSession,
	resumeSession,
	sessionStatus,
} from "./session.ts";
import { SessionStore } from "./store.ts";

let dbCount = 0;
const openStore = () => SessionStore.open(`test-${++dbCount}`);

const stroke: StrokeAction = {
	type: "stroke",
	t: 1000,
	layer: 1,
	tool: "brush",
	color: 0,
	size: 2,
	pointerType: "pen",
	points: [
		{ x: 1, y: 1, t: 0, pressure: 100, tiltX: 10, tiltY: -5, twist: 30 },
		{ x: 9, y: 4, t: 250, pressure: 900, tiltX: 12, tiltY: -4, twist: 31 },
	],
};

describe("newSession", () => {
	test("starts with one selected layer and its own session key", () => {
		const a = newSession(640, 480, 1_000);
		const b = newSession(640, 480, 1_000);
		expect(a.id).not.toBe(b.id);
		expect(a.sessionKey.privateKey).not.toBe(b.sessionKey.privateKey);
		const doc = PaintDocument.replay(a.log);
		expect(doc.layers.map((l) => l.id)).toEqual([1]);
		expect(doc.activeLayer).toBe(1);
	});
});

describe("resumeSession", () => {
	test("counts the time the page was closed", () => {
		const s = newSession(640, 480, 10_000);
		s.log.actions.push(stroke);
		expect(lastTime(s.log)).toBe(1250);
		expect(resumeSession(s, 70_000)).toEqual({ type: "resume", t: 60_000 });
		expect(s.log.actions.at(-1)).toEqual({ type: "resume", t: 60_000 });
	});

	test("never goes back before the last recorded time", () => {
		const s = newSession(640, 480, 10_000);
		s.log.actions.push(stroke);
		// The clock was moved back since the session started.
		expect(resumeSession(s, 5_000).t).toBe(1250);
	});
});

describe("SessionStore", () => {
	test("has no current session at first", async () => {
		const store = await openStore();
		expect(await store.current()).toBeUndefined();
		store.close();
	});

	test("returns the last saved session, key and log intact", async () => {
		const store = await openStore();
		const s = newSession(640, 480);
		s.log.actions.push(stroke);
		await store.save(s);
		expect(await store.current()).toEqual(s);
		store.close();
	});

	test("survives reopening the database", async () => {
		const name = `test-${++dbCount}`;
		const s = newSession(640, 480);
		const first = await SessionStore.open(name);
		await first.save(s);
		first.close();
		const second = await SessionStore.open(name);
		expect((await second.current())?.sessionKey).toEqual(s.sessionKey);
		second.close();
	});

	test("keeps earlier sessions when a new one becomes current", async () => {
		const store = await openStore();
		const old = newSession(640, 480);
		const next = newSession(640, 480);
		await store.save(old);
		await store.save(next);
		expect((await store.current())?.id).toBe(next.id);
		expect((await store.get(old.id))?.sessionKey).toEqual(old.sessionKey);
		store.close();
	});

	test("saves a copy, so later changes need another save", async () => {
		const store = await openStore();
		const s = newSession(640, 480);
		const pending = store.save(s);
		s.log.actions.push(stroke);
		await pending;
		expect((await store.current())?.log.actions).toHaveLength(2);
		store.close();
	});
});

describe("endSession", () => {
	test("finishes or cancels an open session once", () => {
		const s = newSession(640, 480, 1_000);
		expect(sessionStatus(s)).toBe("open");
		endSession(s, "finished", 5_000);
		expect(sessionStatus(s)).toBe("finished");
		expect(s.endedAt).toBe(5_000);
		expect(() => endSession(s, "cancelled")).toThrow(/already finished/);
	});

	test("treats sessions saved without a status as open", () => {
		const { status: _, ...old } = newSession(640, 480);
		expect(sessionStatus(old)).toBe("open");
		endSession(old, "cancelled");
		expect(sessionStatus(old)).toBe("cancelled");
	});

	test("keeps the status through the store", async () => {
		const store = await openStore();
		const s = newSession(640, 480);
		endSession(s, "finished", 7_000);
		await store.save(s);
		const loaded = await store.current();
		expect(loaded?.status).toBe("finished");
		expect(loaded?.endedAt).toBe(7_000);
		store.close();
	});
});
