// What the /verify page can be asked, and the small pure pieces it needs: reading the search box, comparing
// perceptual hashes, and turning a session's filesCid back into its IPFS folder's CID.

import { CID } from "multiformats/cid";
import * as Digest from "multiformats/hashes/digest";
import {
	type Address,
	getAddress,
	type Hex,
	hexToBytes,
	isAddress,
} from "viem";

export type Query =
	| { kind: "session"; sessionId: bigint }
	| { kind: "artist"; artist: Address }
	/** A work's perceptual hash: typed in, or computed from an uploaded image. */
	| { kind: "phash"; hash: Hex };

/**
 * PDQ's usual match threshold: two hashes this many bits apart or fewer are taken to be the same image (resized,
 * re-encoded, lightly edited). Meta suggests 31 of 256.
 */
export const PHASH_MATCH_BITS = 31;

/** Reads the search box: a session id, an artist's address, or a perceptual hash. Null if it is none of them. */
export function parseQuery(input: string): Query | null {
	const text = input.trim();
	if (/^#?\d+$/.test(text)) {
		const sessionId = BigInt(text.replace("#", ""));
		return sessionId > 0n ? { kind: "session", sessionId } : null;
	}
	const hex = `0x${text.replace(/^0x/i, "")}`;
	if (/^0x[0-9a-fA-F]{40}$/.test(hex) && isAddress(hex, { strict: false })) {
		return { kind: "artist", artist: getAddress(hex) };
	}
	if (/^0x[0-9a-fA-F]{64}$/.test(hex)) {
		return { kind: "phash", hash: hex.toLowerCase() as Hex };
	}
	return null;
}

/** The URL search params that stand for `query`, so a result can be shared. */
export function querySearch(query: Query): VerifySearch {
	switch (query.kind) {
		case "session":
			// A number, so the URL reads ?session=12: the router would write the string "12" as JSON, quotes and all.
			return { session: Number(query.sessionId) };
		case "artist":
			return { artist: query.artist };
		case "phash":
			return { phash: query.hash };
	}
}

export interface VerifySearch {
	session?: number;
	artist?: string;
	phash?: string;
}

/** The query in the URL's search params, if there is a valid one. */
export function searchQuery(search: VerifySearch): Query | null {
	const text =
		search.session !== undefined
			? String(search.session)
			: (search.artist ?? search.phash);
	if (text === undefined) return null;
	const query = parseQuery(text);
	// ?artist= must hold an address, and so on: a session id under ?phash= isn't taken.
	if (!query) return null;
	if (search.session !== undefined && query.kind !== "session") return null;
	if (search.artist !== undefined && query.kind !== "artist") return null;
	if (search.phash !== undefined && query.kind !== "phash") return null;
	return query;
}

/** How many of the 256 bits two perceptual hashes differ in. */
export function hammingDistance(a: Hex, b: Hex): number {
	const x = hexToBytes(a);
	const y = hexToBytes(b);
	if (x.length !== 32 || y.length !== 32) {
		throw new Error("perceptual hashes are 32 bytes");
	}
	let bits = 0;
	for (let i = 0; i < 32; i++) {
		let v = x[i] ^ y[i];
		while (v) {
			bits += v & 1;
			v >>= 1;
		}
	}
	return bits;
}

/**
 * The works whose hash is within PHASH_MATCH_BITS of `hash`, closest first. A zero hash (a session that never
 * finalized properly) is never a match.
 */
export function matchWorks<T extends { finalWorkPHash: Hex }>(
	hash: Hex,
	works: T[],
	maxBits = PHASH_MATCH_BITS,
): (T & { distance: number })[] {
	return works
		.filter((w) => !/^0x0*$/.test(w.finalWorkPHash))
		.map((w) => ({ ...w, distance: hammingDistance(hash, w.finalWorkPHash) }))
		.filter((w) => w.distance <= maxBits)
		.sort((a, b) => a.distance - b.distance);
}

/** The contract's perceptual-hash index layout (PHASH_INDEX_VERSION, PHASH_CHUNKS, PHASH_CHUNK_BITS). */
export interface PHashIndexLayout {
	version: bigint;
	chunks: number;
	chunkBits: number;
}

/** Chunk `index` of a perceptual hash, counting from its most significant bits, as the contract's phashChunk. */
export function phashChunk(
	hash: Hex,
	index: number,
	layout: PHashIndexLayout,
): number {
	const shift = BigInt(256 - layout.chunkBits * (index + 1));
	const mask = (1n << BigInt(layout.chunkBits)) - 1n;
	return Number((BigInt(hash) >> shift) & mask);
}

/** The PHashChunk key for `value` at chunk `index`, as the contract's phashChunkKey. */
export function phashChunkKey(
	layout: PHashIndexLayout,
	index: number,
	value: number,
): bigint {
	if (layout.version !== 1n) {
		throw new Error(
			`The contract's image index is version ${layout.version}; this page only knows version 1`,
		);
	}
	return (1n << 32n) | (BigInt(index) << 16n) | BigInt(value);
}

/**
 * The PHashChunk keys to ask for so that every work within `maxBits` of `hash` is among the results. Hashes that
 * differ in at most maxBits bits have a chunk that differs in at most floor(maxBits / chunks) bits, so for each chunk
 * this takes its value and every value within that many bits of it: 16 chunks x (1 + 16) = 272 keys for the default
 * layout and PHASH_MATCH_BITS. Candidates still need their real distance checked.
 */
export function phashLookupKeys(
	hash: Hex,
	layout: PHashIndexLayout,
	maxBits = PHASH_MATCH_BITS,
): bigint[] {
	const radius = Math.floor(maxBits / layout.chunks);
	const keys: bigint[] = [];
	for (let index = 0; index < layout.chunks; index++) {
		for (const value of nearValues(
			phashChunk(hash, index, layout),
			layout.chunkBits,
			radius,
		)) {
			keys.push(phashChunkKey(layout, index, value));
		}
	}
	return keys;
}

/** `value` and every value that differs from it in at most `radius` of its `bits` bits. */
function nearValues(value: number, bits: number, radius: number): number[] {
	const out: number[] = [];
	const flip = (v: number, from: number, left: number) => {
		out.push(v);
		if (left === 0) return;
		for (let b = from; b < bits; b++) flip(v ^ (1 << b), b + 1, left - 1);
	};
	flip(value, 0, radius);
	return out;
}

const DAG_PB = 0x70;
const SHA2_256 = 0x12;

/**
 * The CID of a session's IPFS folder from its filesCid: a UnixFS directory (dag-pb) hashed with sha2-256, written as
 * CIDv1, as the Canvas uploads it and the oracle reads it.
 */
export function folderCid(filesCid: Hex): string {
	return CID.createV1(
		DAG_PB,
		Digest.create(SHA2_256, hexToBytes(filesCid)),
	).toString();
}
