// Builds a session's files for IPFS (see the root README, "Checkpoints" > "Where the files are"): one folder holding
// <index>/header.json and <index>/slice.json for each checkpoint, packed as a CAR for the storage provider plugin,
// and the session key's signature over it (see frontend/README.md, "Storage provider plugin").

import { CarWriter } from "@ipld/car";
import { importer } from "ipfs-unixfs-importer";
import type { CID } from "multiformats/cid";
import { type Address, bytesToHex, type Hex, type LocalAccount } from "viem";
import { encodeHeader, encodeSlice } from "#/paint/checkpoint.ts";
import type { ProcessLog } from "#/paint/log.ts";
import type { LocalCheckpoint } from "#/session/session.ts";

/** One file in the session's folder. */
export interface SessionFile {
	/** Path inside the folder, e.g. "0/header.json". */
	path: string;
	bytes: Uint8Array;
}

/** The session's folder, packed. */
export interface SessionCar {
	car: Uint8Array;
	/** The folder's CID, CIDv1 base32 ("bafy…"). */
	rootCid: string;
	/** The CID's sha2-256 digest: finalizeSession's filesCid. */
	filesCid: Hex;
}

const DAG_PB = 0x70;
const SHA2_256 = 0x12;

/**
 * The files of each checkpoint, cut from `log` as the checkpoints say: the log header and the checkpoint's actions,
 * encoded exactly as their checkpoint hash covers them.
 */
export function sessionFiles(
	log: ProcessLog,
	checkpoints: readonly LocalCheckpoint[],
): SessionFile[] {
	if (checkpoints.length === 0)
		throw new Error("the session has no checkpoints");
	const header = encodeHeader(log.header);
	return checkpoints.flatMap((cp, index) => {
		const end = cp.firstAction + cp.actionCount;
		if (end > log.actions.length) {
			throw new Error(`checkpoint ${index} goes past the end of the log`);
		}
		return [
			{ path: `${index}/header.json`, bytes: header },
			{
				path: `${index}/slice.json`,
				bytes: encodeSlice(log.actions.slice(cp.firstAction, end)),
			},
		];
	});
}

/**
 * Imports `files` into one UnixFS folder and packs every block of it into a CAR whose root is the folder. Uses the
 * importer's "unixfs-v1-2025" profile (CIDv1, raw leaves, sha2-256), so the folder is dag-pb with sha2-256, as
 * filesCid requires.
 */
export async function packSessionFiles(
	files: readonly SessionFile[],
): Promise<SessionCar> {
	const blocks = new Map<string, { cid: CID; bytes: Uint8Array }>();
	const blockstore = {
		put(cid: CID, bytes: Uint8Array) {
			blocks.set(cid.toString(), { cid, bytes });
			return cid;
		},
	};

	let root: CID | undefined;
	for await (const entry of importer(
		files.map((f) => ({ path: f.path, content: f.bytes })),
		blockstore,
		{ profile: "unixfs-v1-2025", wrapWithDirectory: true },
	)) {
		// The folder that wraps everything comes last, with an empty path.
		if (entry.path === "") root = entry.cid;
	}
	if (!root) throw new Error("importing the session's files gave no folder");
	if (
		root.version !== 1 ||
		root.code !== DAG_PB ||
		root.multihash.code !== SHA2_256
	) {
		throw new Error(`the session's folder has an unexpected CID type: ${root}`);
	}

	const { writer, out } = CarWriter.create([root]);
	const chunks: Uint8Array[] = [];
	const collected = (async () => {
		for await (const chunk of out) chunks.push(chunk);
	})();
	// Root first, then the rest, so a reader can start from the root.
	const rootBlock = blocks.get(root.toString());
	if (!rootBlock) throw new Error("the session's folder block is missing");
	await writer.put(rootBlock);
	for (const block of blocks.values()) {
		if (block !== rootBlock) await writer.put(block);
	}
	await writer.close();
	await collected;

	return {
		car: concat(chunks),
		rootCid: root.toString(),
		filesCid: bytesToHex(root.multihash.digest),
	};
}

/** The contract a session belongs to, for the upload signature's EIP-712 domain. */
export interface UploadDomain {
	chainId: bigint;
	/** The ProofOfProcess proxy. */
	verifyingContract: Address;
}

export const UPLOAD_TYPES = {
	Upload: [
		{ name: "sessionId", type: "uint256" },
		{ name: "filesCid", type: "bytes32" },
	],
} as const;

/**
 * The session key's EIP-712 signature of Upload(sessionId, filesCid), passed to the plugin with the CAR so a server
 * in front of the storage can tell the upload comes from that session.
 */
export function signUpload(
	sessionKey: LocalAccount,
	domain: UploadDomain,
	sessionId: bigint,
	filesCid: Hex,
): Promise<Hex> {
	return sessionKey.signTypedData({
		domain: {
			name: "ProofOfProcess",
			version: "1",
			chainId: domain.chainId,
			verifyingContract: domain.verifyingContract,
		},
		types: UPLOAD_TYPES,
		primaryType: "Upload",
		message: { sessionId, filesCid },
	});
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
	const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}
