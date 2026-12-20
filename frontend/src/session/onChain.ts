// A session's transactions: opening it, its checkpoints (through CheckpointSubmitter), finalizing or withdrawing it,
// and returning the session key's leftover gas money. Artist transactions only sign while the artist key is held and
// wait for their receipt after it is dropped.

import type { Address, Hex } from "viem";
import { publicClient } from "#/chain/client.ts";
import {
	contractRef,
	isOutOfFunds,
	lookupOpened,
	readSession,
	revertName,
	sendFinalizeSession,
	sendOpenSession,
	sendSubmitCheckpoint,
	sendWithdrawSession,
	successfulReceipt,
	sweep,
	waitOpened,
} from "#/chain/proofOfProcess.ts";
import type { ArtistSigner } from "#/keys/artist.ts";
import { sessionKeyAccount } from "#/keys/session.ts";
import { topUpAmount } from "./gas.ts";
import { type OnChain, type StoredSession, sessionStatus } from "./session.ts";
import type { SessionStore } from "./store.ts";
import type { CheckpointChain } from "./submitter.ts";

type Progress = (detail: string) => void;

/**
 * Opens `session` on-chain from the artist's key, funding its session key for TOP_UP_CHECKPOINTS checkpoints, and
 * returns its on-chain identity. Throws if it can't, including UserRejectedRequestError if the artist cancels.
 */
export async function openOnChain(
	signer: ArtistSigner,
	session: StoredSession,
	progress: Progress,
	hooks: {
		/** Called with the artist's address before openSession is sent, so the funds can be traced if the tab closes. */
		onArtist?: (artist: Address) => Promise<void>;
		/** Called with the transaction hash as soon as it is sent, so the session can be picked up if the tab closes. */
		onSent?: (hash: Hex) => Promise<void>;
	} = {},
): Promise<OnChain> {
	const ref = await contractRef();
	const value = topUpAmount(await publicClient().getGasPrice());
	progress("Waiting for your artist key…");
	const { hash, artist } = await signer.withClient(async (client) => {
		await hooks.onArtist?.(client.account.address);
		return {
			hash: await sendOpenSession(client, session.sessionKey.address, value),
			artist: client.account.address,
		};
	});
	await hooks.onSent?.(hash);
	progress("Waiting for openSession to be confirmed…");
	const { sessionId, block } = await waitOpened(hash);
	return { ...ref, sessionId, artist, openedAtBlock: block };
}

/**
 * Picks up a session whose tab closed while its openSession was pending: the newest stored session that has a sent
 * openSession transaction but was never recorded as open. If the transaction opened it, the session gets its on-chain
 * identity and becomes current, so it is resumed like any other. Returns it, or undefined if there is none (a
 * transaction still pending after the wait is tried again on the next load; one that failed is left for the funds
 * recovery on the start page).
 */
export async function adoptPendingOpen(
	store: SessionStore,
	lookup: typeof lookupOpened = lookupOpened,
	ref: () => Promise<{ chainId: bigint; contract: Address }> = contractRef,
): Promise<StoredSession | undefined> {
	const candidates = (await store.all())
		.filter((s) => !s.chain && s.openTx && sessionStatus(s) === "open")
		.sort((a, b) => b.createdAt - a.createdAt);
	for (const session of candidates) {
		const { openTx } = session;
		if (!openTx) continue;
		const outcome = await lookup(openTx, session.sessionKey.address);
		if (outcome.kind !== "opened") continue;
		session.chain = {
			...(await ref()),
			sessionId: outcome.sessionId,
			artist: outcome.artist,
			openedAtBlock: outcome.block,
		};
		await store.save(session);
		return session;
	}
	return undefined;
}

/**
 * Whether a stored open session can be resumed: "resume" if it is open on-chain (or the chain can't be reached, in
 * which case checkpoints wait for it); "finished" or "cancelled" if it already ended on-chain, as when the tab closed
 * before that was saved; "elsewhere" if it isn't on the chain and contract this page is configured for, e.g. because
 * the dev chain was reset.
 */
export async function resumeCheck(
	onChain: OnChain,
): Promise<"resume" | "finished" | "cancelled" | "elsewhere"> {
	try {
		const ref = await contractRef();
		if (
			ref.chainId !== onChain.chainId ||
			ref.contract.toLowerCase() !== onChain.contract.toLowerCase()
		) {
			return "elsewhere";
		}
		const { status } = await readSession(onChain.sessionId);
		if (status === "Finalized") return "finished";
		if (status === "Withdrawn") return "cancelled";
		return status === "Open" ? "resume" : "elsewhere";
	} catch (err) {
		console.error("Could not check the session on-chain; resuming it", err);
		return "resume";
	}
}

/** The CheckpointSubmitter's view of the contract, sending as `session`'s key. */
export function contractCheckpointChain(
	session: StoredSession,
	onChain: OnChain,
): CheckpointChain {
	const key = sessionKeyAccount(session.sessionKey);
	return {
		read: () => readSession(onChain.sessionId),
		submit: (hash, prevHead) =>
			sendSubmitCheckpoint(key, onChain.sessionId, hash, prevHead),
		async confirmed(tx) {
			const receipt = await publicClient().waitForTransactionReceipt({
				hash: tx,
			});
			return receipt.status === "success";
		},
		classify(err) {
			if (revertName(err) === "ChainHeadMismatch") return "resync";
			return isOutOfFunds(err) ? "outOfFunds" : "retry";
		},
	};
}

/** Sends finalizeSession from the session's artist and waits for it. */
export async function finalizeOnChain(
	signer: ArtistSigner,
	onChain: OnChain,
	finalWorkPHash: Hex,
	filesCid: Hex,
	progress: Progress,
): Promise<void> {
	progress("Waiting for your artist key…");
	const hash = await signer.withClient(
		(client) =>
			sendFinalizeSession(client, onChain.sessionId, finalWorkPHash, filesCid),
		onChain.artist,
	);
	progress("Waiting for finalizeSession to be confirmed…");
	await successfulReceipt(hash, "finalizeSession");
}

/** Sends withdrawSession from the session's artist and waits for it. */
export async function withdrawOnChain(
	signer: ArtistSigner,
	onChain: OnChain,
	progress: Progress,
): Promise<void> {
	progress("Waiting for your artist key…");
	const hash = await signer.withClient(
		(client) => sendWithdrawSession(client, onChain.sessionId),
		onChain.artist,
	);
	progress("Waiting for withdrawSession to be confirmed…");
	await successfulReceipt(hash, "withdrawSession");
}

/**
 * Sends what the session key has left back to the artist. Best effort: the session has already ended, so a failure is
 * only logged; the key stays stored with the session, so the ETH isn't lost.
 */
export async function returnLeftover(
	session: StoredSession,
	onChain: OnChain,
	progress: Progress,
): Promise<void> {
	progress("Returning the session key's leftover ETH…");
	try {
		const hash = await sweep(
			sessionKeyAccount(session.sessionKey),
			onChain.artist,
		);
		if (hash) await successfulReceipt(hash, "the transfer");
	} catch (err) {
		console.error("Could not return the session key's leftover ETH", err);
	}
}
