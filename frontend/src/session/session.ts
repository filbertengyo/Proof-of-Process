// A drawing session as kept in the browser: its log and its session key (see frontend/README.md, "Sessions and keys").

import type { Address, Hex } from "viem";
import { generateSessionKey, type SessionKey } from "#/keys/session.ts";
import {
	type CheckpointPolicy,
	DEFAULT_POLICY,
} from "#/paint/checkpointPolicy.ts";
import {
	type Action,
	LOG_VERSION,
	type ProcessLog,
	RENDERER_VERSION,
} from "#/paint/log.ts";
import type { PerceptualHash } from "#/paint/phash.ts";

/**
 * Where the session is in its life. Finished and cancelled are local only for now: later they are when
 * finalizeSession and withdrawSession are sent.
 */
export type SessionStatus = "open" | "finished" | "cancelled";

export interface StoredSession {
	/** Local id, not the on-chain session id. */
	id: string;
	/** Wall-clock time the session started, in ms since the epoch. */
	createdAt: number;
	sessionKey: SessionKey;
	log: ProcessLog;
	/** Missing in sessions saved before it was added, which were all open. */
	status?: SessionStatus;
	/** Wall-clock time the session was finished or cancelled, in ms since the epoch. */
	endedAt?: number;
	/** When to make checkpoints. Missing in sessions saved before it was added, which use DEFAULT_POLICY. */
	checkpointPolicy?: CheckpointPolicy;
	/** Checkpoints made so far, in order. Missing in sessions saved before it was added, which have none. */
	checkpoints?: LocalCheckpoint[];
	/** The final work's perceptual hash, set when the session is finished (finalizeSession's finalWorkPHash). */
	finalWorkPHash?: PerceptualHash;
	/** The session's folder on IPFS, set when the session is finished (finalizeSession's filesCid is `filesCid`). */
	files?: { rootCid: string; filesCid: Hex };
	/**
	 * Where the session was opened on-chain. Set once openSession is confirmed; a session without it was never opened
	 * (or was stored before the Canvas used the chain) and isn't resumed.
	 */
	chain?: OnChain;
	/**
	 * The address whose key was asked to fund the session key in openSession, saved before that is sent. It says
	 * where to return the funds if the tab closed before the session was recorded as open (see refundAddress).
	 */
	fundedBy?: Address;
	/**
	 * The openSession transaction, saved as soon as it is sent. If the tab closes before the session is recorded as
	 * open, the next load looks it up and picks the session up again (see adoptPendingOpen).
	 */
	openTx?: Hex;
}

/** Where this session key's leftover ETH goes: the session's artist, or whoever was to fund it if it never opened. */
export function refundAddress(session: StoredSession): Address | undefined {
	return session.chain?.artist ?? session.fundedBy;
}

/** A session's on-chain identity: what its checkpoint hashes are tied to. */
export interface OnChain {
	chainId: bigint;
	/** The ProofOfProcess proxy. */
	contract: Address;
	sessionId: bigint;
	/** The address that opened the session. */
	artist: Address;
	/** Block openSession was mined in, as a lower bound for reading the session's events. */
	openedAtBlock: bigint;
}

/**
 * A checkpoint as cut from the log. Its hash is computed from the log when it is submitted (see checkpointHashes),
 * and its files are uploaded when the session is finished.
 */
export interface LocalCheckpoint {
	/** Log time it was made at. */
	at: number;
	firstAction: number;
	actionCount: number;
}

export function checkpointPolicy(session: StoredSession): CheckpointPolicy {
	return session.checkpointPolicy ?? DEFAULT_POLICY;
}

export function sessionStatus(session: StoredSession): SessionStatus {
	return session.status ?? "open";
}

/** Marks `session` finished or cancelled at `now`. Only an open session can end. */
export function endSession(
	session: StoredSession,
	status: Exclude<SessionStatus, "open">,
	now = Date.now(),
): void {
	if (sessionStatus(session) !== "open") {
		throw new Error(`The session is already ${sessionStatus(session)}`);
	}
	session.status = status;
	session.endedAt = now;
}

export function newSession(
	width: number,
	height: number,
	now = Date.now(),
	policy: CheckpointPolicy = DEFAULT_POLICY,
): StoredSession {
	return {
		id: crypto.randomUUID(),
		createdAt: now,
		status: "open",
		checkpointPolicy: policy,
		checkpoints: [],
		sessionKey: generateSessionKey(),
		log: {
			header: {
				version: LOG_VERSION,
				renderer: RENDERER_VERSION,
				width,
				height,
			},
			actions: [
				{ type: "addLayer", t: 0, layer: 1, index: 0 },
				{ type: "selectLayer", t: 0, layer: 1 },
			],
		},
	};
}

/** The latest time recorded in the log, including the points of strokes. */
export function lastTime(log: ProcessLog): number {
	let last = 0;
	for (const a of log.actions) {
		last = Math.max(last, a.t);
		if (a.type === "stroke" && a.points.length > 0) {
			last = Math.max(last, a.t + (a.points.at(-1)?.t ?? 0));
		}
	}
	return last;
}

/**
 * Appends a resume action for a session picked up again at `now` and returns it. Its time is the wall-clock time
 * since the session started, so the time the page was closed is counted; it never goes back before the last recorded
 * time, even if the clock was changed.
 */
export function resumeSession(
	session: StoredSession,
	now = Date.now(),
): Action {
	const t = Math.max(
		lastTime(session.log),
		Math.round(now - session.createdAt),
	);
	const action: Action = { type: "resume", t };
	session.log.actions.push(action);
	return action;
}
