// Cuts the process log into checkpoints and computes each one's checkpointHash. The format is specified in
// frontend/README.md ("Checkpoints"); this module only computes, it doesn't upload or submit.

import {
	type Address,
	encodeAbiParameters,
	type Hex,
	keccak256,
	parseAbiParameters,
} from "viem";
import type { Action, LogHeader, ProcessLog } from "./log.ts";

export const CHECKPOINT_TAG = "PoP-checkpoint-v1";

/** What ties a checkpoint to one session. */
export interface CheckpointDomain {
	chainId: bigint;
	/** Address of the ProofOfProcess contract (the proxy). */
	contract: Address;
	/** On-chain session id, as returned by openSession. */
	sessionId: bigint;
	/** The address that opened the session. */
	artist: Address;
}

export interface Checkpoint {
	/** 0 for the first checkpoint of a session. */
	index: number;
	firstAction: number;
	actionCount: number;
	/** The log header as stored. */
	headerBytes: Uint8Array;
	/** The slice's actions as stored. */
	sliceBytes: Uint8Array;
	checkpointHash: Hex;
}

/** How far the session has been committed. */
export interface CheckpointProgress {
	/** Number of checkpoints made so far, which is the index of the next one. */
	count: number;
	/** Number of log actions those checkpoints cover, which is where the next one starts. */
	committed: number;
}

const CHECKPOINT_ABI = parseAbiParameters(
	"string, uint256, address, uint256, address, uint64, uint64, uint64, bytes32, bytes32",
);

const encoder = new TextEncoder();

export function encodeHeader(header: LogHeader): Uint8Array {
	return encoder.encode(JSON.stringify(header));
}

export function encodeSlice(actions: readonly Action[]): Uint8Array {
	return encoder.encode(JSON.stringify(actions));
}

export function checkpointHash(
	domain: CheckpointDomain,
	index: number,
	firstAction: number,
	actionCount: number,
	headerBytes: Uint8Array,
	sliceBytes: Uint8Array,
): Hex {
	checkUint64("index", index);
	checkUint64("firstAction", firstAction);
	checkUint64("actionCount", actionCount);
	if (actionCount < 1)
		throw new Error("a checkpoint needs at least one action");
	return keccak256(
		encodeAbiParameters(CHECKPOINT_ABI, [
			CHECKPOINT_TAG,
			domain.chainId,
			domain.contract,
			domain.sessionId,
			domain.artist,
			BigInt(index),
			BigInt(firstAction),
			BigInt(actionCount),
			keccak256(headerBytes),
			keccak256(sliceBytes),
		]),
	);
}

/**
 * Number of actions in `log` that are finished. A stroke is in the log from pointerdown, so while one is being drawn
 * (`stroking`) the last action isn't finished yet.
 */
export function finishedActions(log: ProcessLog, stroking: boolean): number {
	return stroking ? Math.max(0, log.actions.length - 1) : log.actions.length;
}

/**
 * The next checkpoint: the actions from `progress.committed` up to `finished` (see finishedActions), or null if there
 * are none, so no empty checkpoint is ever made. The bytes are taken now, so later changes to the log don't affect it.
 */
export function nextCheckpoint(
	log: ProcessLog,
	domain: CheckpointDomain,
	progress: CheckpointProgress,
	finished: number,
): Checkpoint | null {
	const { count, committed } = progress;
	if (finished > log.actions.length) {
		throw new Error(
			`${finished} finished actions but the log has ${log.actions.length}`,
		);
	}
	if (committed > finished) {
		throw new Error(
			`${committed} actions committed but only ${finished} finished`,
		);
	}
	if (committed === finished) return null;

	const headerBytes = encodeHeader(log.header);
	const sliceBytes = encodeSlice(log.actions.slice(committed, finished));
	const actionCount = finished - committed;
	return {
		index: count,
		firstAction: committed,
		actionCount,
		headerBytes,
		sliceBytes,
		checkpointHash: checkpointHash(
			domain,
			count,
			committed,
			actionCount,
			headerBytes,
			sliceBytes,
		),
	};
}

function checkUint64(name: string, v: number): void {
	if (!Number.isSafeInteger(v) || v < 0) {
		throw new Error(`${name} must be a non-negative integer, got ${v}`);
	}
}
