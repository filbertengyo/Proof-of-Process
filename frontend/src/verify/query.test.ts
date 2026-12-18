import { CID } from "multiformats/cid";
import { sha256 } from "multiformats/hashes/sha2";
import { bytesToHex, type Hex } from "viem";
import { describe, expect, test } from "vitest";
import {
	folderCid,
	hammingDistance,
	matchWorks,
	type PHashIndexLayout,
	parseQuery,
	phashChunk,
	phashChunkKey,
	phashLookupKeys,
	querySearch,
	searchQuery,
} from "./query.ts";

const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const HASH: Hex = `0x${"ab".repeat(32)}`;

/** HASH with the first `n` bits flipped. */
function flipped(n: number): Hex {
	const bytes = new Uint8Array(32).fill(0xab);
	for (let i = 0; i < n; i++) bytes[i >> 3] ^= 0x80 >> (i & 7);
	return bytesToHex(bytes);
}

describe("parseQuery", () => {
	test("reads a session id, with or without #", () => {
		expect(parseQuery(" 12 ")).toEqual({ kind: "session", sessionId: 12n });
		expect(parseQuery("#7")).toEqual({ kind: "session", sessionId: 7n });
	});

	test("refuses session 0, which never exists", () => {
		expect(parseQuery("0")).toBeNull();
	});

	test("reads an address in any case and checksums it", () => {
		expect(parseQuery(ADDRESS.toLowerCase())).toEqual({
			kind: "artist",
			artist: ADDRESS,
		});
		expect(parseQuery(ADDRESS.slice(2))).toEqual({
			kind: "artist",
			artist: ADDRESS,
		});
	});

	test("reads a perceptual hash, lowercased", () => {
		expect(parseQuery(HASH.toUpperCase().replace("0X", "0x"))).toEqual({
			kind: "phash",
			hash: HASH,
		});
	});

	test.each(["", "abc", "0x1234", "1.5", `${HASH}00`])("refuses %j", (s) => {
		expect(parseQuery(s)).toBeNull();
	});
});

describe("search params", () => {
	test("round-trip every kind of query", () => {
		for (const text of ["3", ADDRESS, HASH]) {
			const query = parseQuery(text);
			if (!query) throw new Error(text);
			expect(searchQuery(querySearch(query))).toEqual(query);
		}
	});

	test("refuse a value under the wrong name", () => {
		expect(searchQuery({ artist: "3" })).toBeNull();
		expect(searchQuery({ phash: ADDRESS })).toBeNull();
		expect(searchQuery({ session: 0 })).toBeNull();
		expect(searchQuery({})).toBeNull();
	});
});

describe("hammingDistance", () => {
	test("counts differing bits", () => {
		expect(hammingDistance(HASH, HASH)).toBe(0);
		expect(hammingDistance(HASH, flipped(5))).toBe(5);
		expect(
			hammingDistance(`0x${"00".repeat(32)}`, `0x${"ff".repeat(32)}`),
		).toBe(256);
	});
});

describe("matchWorks", () => {
	test("keeps works within the threshold, closest first, and skips zero hashes", () => {
		const works = [
			{ sessionId: 1n, finalWorkPHash: flipped(31) },
			{ sessionId: 2n, finalWorkPHash: flipped(32) },
			{ sessionId: 3n, finalWorkPHash: HASH },
			{ sessionId: 4n, finalWorkPHash: `0x${"00".repeat(32)}` as Hex },
		];
		expect(
			matchWorks(HASH, works).map((w) => [w.sessionId, w.distance]),
		).toEqual([
			[3n, 0],
			[1n, 31],
		]);
	});
});

describe("folderCid", () => {
	test("rebuilds a dag-pb sha2-256 CIDv1 from its digest", async () => {
		const digest = await sha256.digest(new TextEncoder().encode("folder"));
		const cid = CID.createV1(0x70, digest);
		expect(folderCid(bytesToHex(digest.digest))).toBe(cid.toString());
	});
});

const LAYOUT: PHashIndexLayout = { version: 1n, chunks: 16, chunkBits: 16 };
// The same hash the contract's tests use.
const KNOWN: Hex =
	"0x0123456789abcdeffedcba987654321000112233445566778899aabbccddeeff";

describe("perceptual-hash index", () => {
	test("splits and keys chunks as the contract does", () => {
		expect(phashChunk(KNOWN, 0, LAYOUT)).toBe(0x0123);
		expect(phashChunk(KNOWN, 4, LAYOUT)).toBe(0xfedc);
		expect(phashChunk(KNOWN, 15, LAYOUT)).toBe(0xeeff);
		expect(phashChunkKey(LAYOUT, 15, 0xeeff)).toBe(
			(1n << 32n) | (15n << 16n) | 0xeeffn,
		);
	});

	test("refuses an index version it doesn't know", () => {
		expect(() => phashChunkKey({ ...LAYOUT, version: 2n }, 0, 0)).toThrow(
			/version 2/,
		);
	});

	test("asks for 272 distinct keys, including the hash's own chunks", () => {
		const keys = phashLookupKeys(KNOWN, LAYOUT);
		expect(keys).toHaveLength(272);
		expect(new Set(keys).size).toBe(272);
		for (let i = 0; i < 16; i++) {
			expect(keys).toContain(
				phashChunkKey(LAYOUT, i, phashChunk(KNOWN, i, LAYOUT)),
			);
		}
	});

	test("only exact chunks below 16 bits of reach", () => {
		expect(phashLookupKeys(KNOWN, LAYOUT, 15)).toHaveLength(16);
	});

	test("finds every hash up to 31 bits away", () => {
		// Random hashes and up to 31 flipped bits: the other hash's own keys always meet the lookup keys.
		let seed = 1;
		const rand = () => {
			seed = (seed * 1103515245 + 12345) % 2 ** 31;
			return seed;
		};
		for (let run = 0; run < 500; run++) {
			let h = 0n;
			for (let i = 0; i < 8; i++) h = (h << 32n) | BigInt(rand() >>> 0);
			let other = h;
			const flips = rand() % 32;
			for (let i = 0; i < flips; i++) other ^= 1n << BigInt(rand() % 256);
			const hex = (v: bigint) => `0x${v.toString(16).padStart(64, "0")}` as Hex;
			const lookup = new Set(phashLookupKeys(hex(h), LAYOUT));
			const own = phashLookupKeys(hex(other), LAYOUT, 0);
			expect(own.some((k) => lookup.has(k))).toBe(true);
		}
	});
});
