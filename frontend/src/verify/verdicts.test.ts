import type { Address } from "viem";
import { describe, expect, test } from "vitest";
import type { VerdictEvent, VerdictRecord } from "#/chain/proofOfProcess.ts";
import {
	earlierVerdicts,
	exactVerifier,
	filterVerdicts,
	type ShownVerdict,
} from "./verdicts.ts";

const A: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const B: Address = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const C: Address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

const record = (verifier: Address, verdict: VerdictRecord["verdict"]) => ({
	verifier,
	verdict,
	timestamp: 1n,
	reason: "",
});

const RECORDS: VerdictRecord[] = [
	record(A, "Pass"),
	record(B, "Fail"),
	record(C, "Inconclusive"),
];

const all = (verifier = "") => ({
	verdicts: new Set<ShownVerdict>(),
	verifier,
});

describe("filterVerdicts", () => {
	test("shows everything with an empty filter", () => {
		expect(filterVerdicts(RECORDS, all())).toEqual(RECORDS);
	});

	test("filters by verdict", () => {
		const shown = filterVerdicts(RECORDS, {
			verdicts: new Set<ShownVerdict>(["Pass", "Fail"]),
			verifier: "",
		});
		expect(shown.map((r) => r.verifier)).toEqual([A, B]);
	});

	test("filters by part of the verifier address, ignoring case and 0x", () => {
		expect(
			filterVerdicts(RECORDS, all("0X7099")).map((r) => r.verifier),
		).toEqual([B]);
		expect(
			filterVerdicts(RECORDS, all("fffb92266")).map((r) => r.verifier),
		).toEqual([A]);
	});
});

describe("exactVerifier", () => {
	test("takes a whole address, in any case, with or without 0x", () => {
		expect(exactVerifier(A.toLowerCase())).toBe(A);
		expect(exactVerifier(` ${A.slice(2)} `)).toBe(A);
	});

	test("leaves part of an address to the client-side filter", () => {
		expect(exactVerifier("0x7099")).toBeNull();
		expect(exactVerifier("")).toBeNull();
	});
});

test("earlierVerdicts gives the replaced verdicts, newest first", () => {
	const event = (reason: string): VerdictEvent => ({
		verifier: A,
		verdict: "Inconclusive",
		reason,
		blockNumber: 1n,
		timestamp: 1n,
	});
	const history = [event("first"), event("second"), event("current")];
	expect(earlierVerdicts(history).map((e) => e.reason)).toEqual([
		"second",
		"first",
	]);
	expect(earlierVerdicts([event("current")])).toEqual([]);
	expect(earlierVerdicts([])).toEqual([]);
});
