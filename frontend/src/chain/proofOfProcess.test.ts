import { describe, expect, test } from "vitest";
import { isFilterTooLarge } from "./proofOfProcess.ts";

describe("isFilterTooLarge", () => {
	test.each([
		"invalid argument 0: exceed max topics",
		"exceed max addresses or topics per search position",
	])("recognises geth's %j", (message) => {
		expect(isFilterTooLarge(new Error(message))).toBe(true);
	});

	test.each([
		"rate limit exceeded",
		"query returned more than 10000 results",
		"block range limit exceeded",
	])("leaves %j alone", (message) => {
		expect(isFilterTooLarge(new Error(message))).toBe(false);
	});
});
