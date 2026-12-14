import { describe, expect, it } from "vitest";
import { generateSessionKey } from "#/keys/session.ts";
import type { Action } from "#/paint/log.ts";
import type { StoredSession } from "#/session/session.ts";
import type { StorageProvider, UploadMeta } from "./provider.ts";
import { sessionFiles } from "./sessionFiles.ts";
import { UploadError, uploadSession } from "./upload.ts";

const session = {
	id: "local",
	createdAt: 0,
	sessionKey: generateSessionKey(),
	log: {
		header: { version: 2, renderer: 1, width: 4, height: 3 },
		actions: [{ a: 0 }, { a: 1 }] as unknown as Action[],
	},
	checkpoints: [
		{ at: 1, firstAction: 0, actionCount: 1 },
		{ at: 2, firstAction: 1, actionCount: 1 },
	],
} as StoredSession;

const domain = {
	chainId: 1337n,
	verifyingContract: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
} as const;

/** A provider that keeps what it was given, and a gateway that serves it. */
function fakeStorage() {
	const stored: { car: Uint8Array; meta: UploadMeta }[] = [];
	const provider: StorageProvider = {
		apiVersion: 1,
		async upload(car, meta) {
			stored.push({ car, meta });
		},
	};
	const files = new Map(
		sessionFiles(session.log, session.checkpoints ?? []).map((f) => [
			f.path,
			f.bytes,
		]),
	);
	const requested: string[] = [];
	let serve = (path: string): Response | undefined => {
		const bytes = files.get(path);
		return bytes && new Response(new Uint8Array(bytes));
	};
	const fetch = (async (url: string) => {
		requested.push(url);
		const path = url.split("/ipfs/")[1].split("/").slice(1).join("/");
		return serve(path) ?? new Response("not found", { status: 404 });
	}) as typeof globalThis.fetch;
	return {
		provider,
		stored,
		fetch,
		requested,
		setServe: (f: typeof serve) => {
			serve = f;
		},
	};
}

const options = (s: ReturnType<typeof fakeStorage>) => ({
	provider: s.provider,
	gatewayUrl: "http://gateway.test/",
	domain,
	sessionId: 7n,
	fetch: s.fetch,
	retryDelayMs: 0,
});

describe("uploadSession", () => {
	it("uploads the CAR with its root and signature, then checks every file on the gateway", async () => {
		const s = fakeStorage();
		const steps: string[] = [];
		const packed = await uploadSession(session, {
			...options(s),
			progress: (d) => steps.push(d),
		});
		expect(s.stored).toHaveLength(1);
		expect(s.stored[0].car).toBe(packed.car);
		expect(s.stored[0].meta.rootCid).toBe(packed.rootCid);
		expect(s.stored[0].meta.sessionId).toBe(7n);
		expect(s.stored[0].meta.signature).toMatch(/^0x[0-9a-f]{130}$/);
		expect([...s.requested].sort()).toEqual(
			["0/header.json", "0/slice.json", "1/header.json", "1/slice.json"].map(
				(p) => `http://gateway.test/ipfs/${packed.rootCid}/${p}`,
			),
		);
		expect(steps).toHaveLength(3);
	});

	it("reports a provider that fails, without checking the gateway", async () => {
		const s = fakeStorage();
		s.provider.upload = async () => {
			throw new Error("disk full");
		};
		const err = await uploadSession(session, options(s)).catch((e) => e);
		expect(err).toBeInstanceOf(UploadError);
		expect(err.message).toContain(
			"couldn't store the session's files: disk full",
		);
		expect(s.requested).toEqual([]);
	});

	it("asks the gateway again before giving up on a file", async () => {
		const s = fakeStorage();
		const misses = new Map<string, number>();
		const files = sessionFiles(session.log, session.checkpoints ?? []);
		const real = (p: string) => {
			const bytes = files.find((f) => f.path === p)?.bytes;
			return bytes && new Response(new Uint8Array(bytes));
		};
		s.setServe((p) => {
			const n = misses.get(p) ?? 0;
			misses.set(p, n + 1);
			return n < 2 ? undefined : real(p);
		});
		await expect(uploadSession(session, options(s))).resolves.toBeDefined();
	});

	it("fails if the gateway never serves a file", async () => {
		const s = fakeStorage();
		s.setServe(() => undefined);
		await expect(uploadSession(session, options(s))).rejects.toThrow(
			/can't be fetched from the IPFS gateway: the gateway answered 404/,
		);
	});

	it("fails at once if the gateway serves different content", async () => {
		const s = fakeStorage();
		s.setServe(() => new Response("something else"));
		await expect(uploadSession(session, options(s))).rejects.toThrow(
			/serves different content/,
		);
	});
});
