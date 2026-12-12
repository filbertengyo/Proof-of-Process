// How much gas money the session key holds, counted in checkpoints. See frontend/README.md, "Sessions and keys".

import { formatEther } from "viem";

/** Upper estimate of one submitCheckpoint, most of it verifying the drand signature. */
export const CHECKPOINT_GAS = 290_000n;

/** Below this many checkpoints' worth the artist is asked to top up. */
export const LOW_CHECKPOINTS = 5n;

/** A top-up pays for this many checkpoints. */
export const TOP_UP_CHECKPOINTS = 100n;

/** A top-up assumes the gas price may rise by this many percent before it is spent. */
export const GAS_PRICE_MARGIN_PERCENT = 20n;

/** How many checkpoints `balance` pays for at `gasPrice`, or undefined if gas is free. */
export function checkpointsLeft(
	balance: bigint,
	gasPrice: bigint,
): bigint | undefined {
	if (gasPrice <= 0n) return undefined;
	return balance / (CHECKPOINT_GAS * gasPrice);
}

export function isLow(balance: bigint, gasPrice: bigint): boolean {
	const left = checkpointsLeft(balance, gasPrice);
	return left !== undefined && left < LOW_CHECKPOINTS;
}

/** The amount a top-up sends at `gasPrice`, in wei. */
export function topUpAmount(gasPrice: bigint): bigint {
	const price = (gasPrice * (100n + GAS_PRICE_MARGIN_PERCENT)) / 100n;
	return TOP_UP_CHECKPOINTS * CHECKPOINT_GAS * price;
}

/** `wei` in ETH with at most `decimals` decimals, rounded down, e.g. "0.0348". */
export function formatEth(wei: bigint, decimals = 4): string {
	const [whole, fraction = ""] = formatEther(wei).split(".");
	const kept = fraction.slice(0, decimals).replace(/0+$/, "");
	return kept ? `${whole}.${kept}` : whole;
}
