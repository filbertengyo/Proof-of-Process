import { CID } from "multiformats/cid";
import { sha256 } from "multiformats/hashes/sha2";
import { bytesToHex, type Hex } from "viem";
import { describe, expect, test } from "vitest";
import {
	folderCid,
	hammingDistance,
	matchWorks,
	parseQuery,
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
