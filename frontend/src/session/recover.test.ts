import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { findRecoverable, type RecoverReads } from "./recover.ts";
import { newSession, type StoredSession } from "./session.ts";
import { SessionStore } from "./store.ts";

let dbCount = 0;
const openStore = () => SessionStore.open(`recover-${++dbCount}`);

const ARTIST = "0x00000000000000000000000000000000000000a1" as const;
const GAS_PRICE = 10n;
const FEE = 21_000n * GAS_PRICE;

function reads(balances: Map<string, bigint>): RecoverReads {
	return {
		gasPrice: async () => GAS_PRICE,
		balanceOf: async (a) => balances.get(a.toLowerCase()) ?? 0n,
	};
}

function funded(session: StoredSession, balance: bigint) {
	return [session.sessionKey.address.toLowerCase(), balance] as const;
}

describe("findRecoverable", () => {
	test("finds an unopened session whose funder was saved", async () => {
		const store = await openStore();
		const s = newSession(64, 64);
		s.fundedBy = ARTIST;
		await store.keep(s);
		const found = await findRecoverable(
			store,
			reads(new Map([funded(s, FEE + 1n)])),
		);
		expect(found).toHaveLength(1);
		expect(found[0]?.to).toBe(ARTIST);
		expect(found[0]?.balance).toBe(FEE + 1n);
	});

	test("uses the artist of a session that did open", async () => {
		const store = await openStore();
		const s = newSession(64, 64);
		s.chain = {
			chainId: 1n,
			contract: "0x00000000000000000000000000000000000000c0",
			sessionId: 1n,
			artist: ARTIST,
			openedAtBlock: 1n,
		};
		await store.keep(s);
		const found = await findRecoverable(
			store,
			reads(new Map([funded(s, FEE * 5n)])),
		);
		expect(found[0]?.to).toBe(ARTIST);
	});

	test("skips a balance that doesn't cover the fee", async () => {
		const store = await openStore();
		const s = newSession(64, 64);
		s.fundedBy = ARTIST;
		await store.keep(s);
		expect(
			await findRecoverable(store, reads(new Map([funded(s, FEE)]))),
		).toEqual([]);
	});

	test("skips the current session, which is in use", async () => {
		const store = await openStore();
		const s = newSession(64, 64);
		s.fundedBy = ARTIST;
		await store.save(s);
		expect(
			await findRecoverable(store, reads(new Map([funded(s, FEE * 5n)]))),
		).toEqual([]);
	});

	test("skips a session with nowhere to send its funds", async () => {
		const store = await openStore();
		const s = newSession(64, 64);
		await store.keep(s);
		expect(
			await findRecoverable(store, reads(new Map([funded(s, FEE * 5n)]))),
		).toEqual([]);
	});
});
