import { parseEther, parseGwei } from "viem";
import { describe, expect, it } from "vitest";
import {
	CHECKPOINT_GAS,
	checkpointsLeft,
	formatEth,
	isLow,
	TOP_UP_CHECKPOINTS,
	topUpAmount,
} from "./gas.ts";

describe("gas", () => {
	const price = parseGwei("1");
	const one = CHECKPOINT_GAS * price;

	it("counts whole checkpoints", () => {
		expect(checkpointsLeft(one * 3n + one / 2n, price)).toBe(3n);
		expect(checkpointsLeft(0n, price)).toBe(0n);
	});

	it("treats free gas as unlimited and never low", () => {
		expect(checkpointsLeft(0n, 0n)).toBeUndefined();
		expect(isLow(0n, 0n)).toBe(false);
	});

	it("is low below five checkpoints", () => {
		expect(isLow(one * 4n, price)).toBe(true);
		expect(isLow(one * 5n, price)).toBe(false);
	});

	it("tops up enough for the checkpoints even if the price rises by the margin", () => {
		const amount = topUpAmount(price);
		expect(checkpointsLeft(amount, price)).toBe(
			(TOP_UP_CHECKPOINTS * 120n) / 100n,
		);
		expect(checkpointsLeft(amount, (price * 120n) / 100n)).toBe(
			TOP_UP_CHECKPOINTS,
		);
	});

	it("formats ETH rounded down", () => {
		expect(formatEth(parseEther("0.034799"))).toBe("0.0347");
		expect(formatEth(parseEther("2"))).toBe("2");
		expect(formatEth(parseEther("1.5"))).toBe("1.5");
		expect(formatEth(1n)).toBe("0");
	});
});
