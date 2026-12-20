// Finding session keys that still hold ETH and sending it back, for sessions that no longer return it themselves:
// the tab closed while openSession was pending, or the automatic return after finish/cancel failed.

import type { Address } from "viem";
import { publicClient } from "#/chain/client.ts";
import { successfulReceipt, sweep } from "#/chain/proofOfProcess.ts";
import { sessionKeyAccount } from "#/keys/session.ts";
import { refundAddress, type StoredSession } from "./session.ts";
import type { SessionStore } from "./store.ts";

const TRANSFER_GAS = 21_000n;

export interface Recoverable {
	session: StoredSession;
	/** Where it goes. */
	to: Address;
	/** What the session key holds. */
	balance: bigint;
}

export interface RecoverReads {
	balanceOf(address: Address): Promise<bigint>;
	gasPrice(): Promise<bigint>;
}

const chainReads: RecoverReads = {
	balanceOf: (address) => publicClient().getBalance({ address }),
	gasPrice: () => publicClient().getGasPrice(),
};

/**
 * The stored session keys holding more than the fee for sending it back, with where to send it. The current session is
 * left out: it is still in use. A session with no known destination (stored before `fundedBy` existed and never
 * opened) is left out too, since there is nowhere safe to send its funds.
 */
export async function findRecoverable(
	store: SessionStore,
	reads: RecoverReads = chainReads,
): Promise<Recoverable[]> {
	const [sessions, current, gasPrice] = await Promise.all([
		store.all(),
		store.current(),
		reads.gasPrice(),
	]);
	const fee = TRANSFER_GAS * gasPrice;
	const found: Recoverable[] = [];
	for (const session of sessions) {
		const to = refundAddress(session);
		if (!to || session.id === current?.id) continue;
		const balance = await reads.balanceOf(session.sessionKey.address);
		if (balance > fee) found.push({ session, to, balance });
	}
	return found;
}

/** Sends what `item`'s session key holds to its destination and waits for it. Throws if that fails. */
export async function recover(item: Recoverable): Promise<void> {
	const hash = await sweep(sessionKeyAccount(item.session.sessionKey), item.to);
	if (hash) await successfulReceipt(hash, "the transfer");
}
