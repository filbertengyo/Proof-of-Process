import "fake-indexeddb/auto";
import { describe, expect, test, vi } from "vitest";
import type { OpenOutcome } from "#/chain/proofOfProcess.ts";
import { adoptPendingOpen } from "./onChain.ts";
import { newSession, type StoredSession } from "./session.ts";
import { SessionStore } from "./store.ts";

let dbCount = 0;
const openStore = () => SessionStore.open(`adopt-${++dbCount}`);

const ARTIST = "0x00000000000000000000000000000000000000a1" as const;
const CONTRACT = "0x00000000000000000000000000000000000000c0" as const;
const TX = `0x${"11".repeat(32)}` as const;
const ref = async () => ({ chainId: 1337n, contract: CONTRACT });

function sent(createdAt: number): StoredSession {
	const s = newSession(64, 64, createdAt);
	s.fundedBy = ARTIST;
	s.openTx = TX;
	return s;
}

describe("adoptPendingOpen", () => {
	test("gives an opened session its chain identity and makes it current", async () => {
		const store = await openStore();
		const s = sent(1);
		await store.keep(s);
		const lookup = vi.fn(
			async (): Promise<OpenOutcome> => ({
				kind: "opened",
				sessionId: 7n,
				artist: ARTIST,
				block: 42n,
			}),
		);
		const adopted = await adoptPendingOpen(store, lookup, ref);
		expect(lookup).toHaveBeenCalledWith(TX, s.sessionKey.address);
		expect(adopted?.chain).toEqual({
			chainId: 1337n,
			contract: CONTRACT,
			sessionId: 7n,
			artist: ARTIST,
			openedAtBlock: 42n,
		});
		expect((await store.current())?.id).toBe(s.id);
	});

	test("leaves a failed or still pending open alone", async () => {
		for (const kind of ["failed", "pending"] as const) {
			const store = await openStore();
			await store.keep(sent(1));
			const adopted = await adoptPendingOpen(
				store,
				async () => ({ kind }),
				ref,
			);
			expect(adopted).toBeUndefined();
			expect(await store.current()).toBeUndefined();
		}
	});

	test("ignores sessions with no sent transaction or already open", async () => {
		const store = await openStore();
		const unsent = newSession(64, 64);
		const open = sent(2);
		open.chain = {
			chainId: 1337n,
			contract: CONTRACT,
			sessionId: 1n,
			artist: ARTIST,
			openedAtBlock: 1n,
		};
		await store.keep(unsent);
		await store.keep(open);
		const lookup = vi.fn();
		expect(await adoptPendingOpen(store, lookup, ref)).toBeUndefined();
		expect(lookup).not.toHaveBeenCalled();
	});

	test("takes the newest session that opened", async () => {
		const store = await openStore();
		const older = sent(1);
		const newer = sent(2);
		await store.keep(older);
		await store.keep(newer);
		const adopted = await adoptPendingOpen(
			store,
			async () => ({
				kind: "opened",
				sessionId: 3n,
				artist: ARTIST,
				block: 5n,
			}),
			ref,
		);
		expect(adopted?.id).toBe(newer.id);
	});
});
