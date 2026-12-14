// Submits a session's checkpoints to the chain in order, in the background, signed by the session key.
//
// Nothing about submissions is stored: a checkpoint's hash follows from the log and the session's on-chain identity,
// so the chain itself says how far the session got. On start, and after anything goes wrong, the submitter reads the
// session (checkpointCount, chainHead), replays that many local hashes and checks they give the same head; then it
// carries on from there. A transaction still pending from before a reload is harmless: whichever of it and its
// re-send lands second reverts with ChainHeadMismatch, which only triggers another read.

import { encodeAbiParameters, type Hex, keccak256 } from "viem";
import type { OnChainStatus } from "#/chain/proofOfProcess.ts";
import {
	checkpointHash,
	encodeHeader,
	encodeSlice,
} from "#/paint/checkpoint.ts";
import type { OnChain, StoredSession } from "./session.ts";

export const ZERO_HEAD: Hex = `0x${"00".repeat(32)}`;

/** The chain head after `checkpointHash` is appended to `prevHead`, as the contract computes it. */
export function nextHead(prevHead: Hex, checkpointHash: Hex): Hex {
	return keccak256(
		encodeAbiParameters(
			[{ type: "bytes32" }, { type: "bytes32" }],
			[prevHead, checkpointHash],
		),
	);
}

/** The hash of `session`'s checkpoint `index`, tied to the session's on-chain identity. */
export function localCheckpointHash(
	session: StoredSession,
	chain: OnChain,
	index: number,
): Hex {
	const cp = session.checkpoints?.[index];
	if (!cp) throw new Error(`the session has no checkpoint ${index}`);
	const end = cp.firstAction + cp.actionCount;
	return checkpointHash(
		{
			chainId: chain.chainId,
			contract: chain.contract,
			sessionId: chain.sessionId,
			artist: chain.artist,
		},
		index,
		cp.firstAction,
		cp.actionCount,
		encodeHeader(session.log.header),
		encodeSlice(session.log.actions.slice(cp.firstAction, end)),
	);
}

/** What the submitter needs from the chain; replaced in tests. */
export interface CheckpointChain {
	read(): Promise<{
		status: OnChainStatus;
		checkpointCount: bigint;
		chainHead: Hex;
	}>;
	/** Sends submitCheckpoint; returns the transaction hash. */
	submit(checkpointHash: Hex, prevHead: Hex): Promise<Hex>;
	/** Waits for a submission to be mined: true if it succeeded, false if it reverted. */
	confirmed(tx: Hex): Promise<boolean>;
	/**
	 * What a failed send means: "resync" if the chain moved on (read it and go on at once), "outOfFunds" if the session
	 * key can't pay, "retry" for anything else (try again later).
	 */
	classify(err: unknown): "resync" | "outOfFunds" | "retry";
}

export type SubmitterState =
	| { kind: "syncing" }
	| { kind: "idle" }
	| { kind: "submitting"; index: number }
	/** Something went wrong; it tries again by itself after a while, or when kicked. */
	| { kind: "stalled"; reason: string; outOfFunds: boolean }
	/** The chain doesn't match this session (or it isn't open any more): it won't try again. */
	| { kind: "failed"; reason: string };

/** The chain disagrees with the local session in a way retrying can't fix. */
export class SessionDesyncError extends Error {
	override name = "SessionDesyncError";
}

export class CheckpointSubmitter {
	/** Checkpoints the chain has, which are the first `confirmed` local ones. */
	confirmed = 0;
	private head: Hex = ZERO_HEAD;
	private readonly hashes: Hex[] = [];
	private _state: SubmitterState = { kind: "syncing" };
	private stopped = false;
	private wakeUp: (() => void) | undefined;
	private readonly listeners = new Set<() => void>();

	constructor(
		private readonly session: StoredSession,
		private readonly onChain: OnChain,
		private readonly chain: CheckpointChain,
		private readonly retryMs = 10_000,
	) {}

	get state(): SubmitterState {
		return this._state;
	}

	/** Local checkpoints made so far. */
	get total(): number {
		return this.session.checkpoints?.length ?? 0;
	}

	/** Calls `listener` whenever the state or the confirmed count changes; returns a function that stops it. */
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	start(): void {
		void this.loop();
	}

	/** Wakes the submitter now: after a checkpoint is made, or a top-up, rather than when its retry timer runs out. */
	kick(): void {
		this.wakeUp?.();
	}

	stop(): void {
		this.stopped = true;
		this.kick();
	}

	/**
	 * Resolves once every checkpoint made so far is on-chain. Rejects if submitting stalls or fails from now on, so the
	 * caller can tell the artist; the submitter itself keeps trying unless it failed.
	 */
	settled(): Promise<void> {
		return new Promise((resolve, reject) => {
			const check = (first: boolean) => {
				const s = this._state;
				if (s.kind === "failed") return done(() => reject(new Error(s.reason)));
				if (s.kind === "stalled" && !first) {
					return done(() => reject(new Error(s.reason)));
				}
				if (s.kind === "idle" && this.confirmed >= this.total) {
					return done(resolve);
				}
			};
			const unsubscribe = this.subscribe(() => check(false));
			const done = (finish: () => void) => {
				unsubscribe();
				finish();
			};
			check(true);
			this.kick();
		});
	}

	private set(state: SubmitterState): void {
		this._state = state;
		for (const l of this.listeners) l();
	}

	private hashAt(index: number): Hex {
		while (this.hashes.length <= index) {
			this.hashes.push(
				localCheckpointHash(this.session, this.onChain, this.hashes.length),
			);
		}
		return this.hashes[index];
	}

	/** Reads where the chain is and checks it matches the local checkpoints. */
	private async sync(): Promise<void> {
		this.set({ kind: "syncing" });
		const s = await this.chain.read();
		if (s.status !== "Open") {
			throw new SessionDesyncError(
				`The session is ${s.status.toLowerCase()} on-chain, so no more checkpoints can be sent.`,
			);
		}
		const count = Number(s.checkpointCount);
		if (count > this.total) {
			throw new SessionDesyncError(
				`The chain has ${count} checkpoints for this session, but this browser only made ${this.total}.`,
			);
		}
		let head = ZERO_HEAD;
		for (let i = 0; i < count; i++) head = nextHead(head, this.hashAt(i));
		if (head !== s.chainHead) {
			throw new SessionDesyncError(
				"The checkpoints on-chain don't match the ones this browser made.",
			);
		}
		this.confirmed = count;
		this.head = head;
	}

	private async loop(): Promise<void> {
		let needSync = true;
		while (!this.stopped) {
			try {
				if (needSync) {
					await this.sync();
					needSync = false;
				}
				if (this.confirmed >= this.total) {
					this.set({ kind: "idle" });
					await this.sleep();
					continue;
				}
				const index = this.confirmed;
				const hash = this.hashAt(index);
				this.set({ kind: "submitting", index });
				const tx = await this.chain.submit(hash, this.head);
				if (await this.chain.confirmed(tx)) {
					this.head = nextHead(this.head, hash);
					this.confirmed = index + 1;
				} else {
					needSync = true;
				}
			} catch (err) {
				if (err instanceof SessionDesyncError) {
					this.set({ kind: "failed", reason: err.message });
					return;
				}
				needSync = true;
				const kind = this.chain.classify(err);
				if (kind === "resync") continue;
				this.set({
					kind: "stalled",
					outOfFunds: kind === "outOfFunds",
					reason:
						kind === "outOfFunds"
							? "The session key is out of gas money: top it up and checkpoints will continue."
							: `Checkpoints can't be sent right now: ${err instanceof Error ? err.message : String(err)}`,
				});
				await this.sleep(this.retryMs);
			}
		}
	}

	/** Waits until kicked, or `ms` if given. */
	private sleep(ms?: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = ms === undefined ? undefined : setTimeout(wake, ms);
			function wake() {
				clearTimeout(timer);
				resolve();
			}
			this.wakeUp = wake;
		});
	}
}
