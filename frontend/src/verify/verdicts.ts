// Filtering a session's verdicts for display. Anyone can give a verdict from as many addresses as they like, so the
// page never ranks or weighs them, and it reads them a page at a time rather than all at once. The viewer narrows the
// list down with an ordinary filter that isn't saved anywhere: by verdict and by part of a verifier's address, over
// the verdicts loaded so far; or, given a whole address, by asking the contract for that verifier's verdict directly.

import { type Address, getAddress, isAddress } from "viem";
import type {
	Verdict,
	VerdictEvent,
	VerdictRecord,
} from "#/chain/proofOfProcess.ts";

export type ShownVerdict = Exclude<Verdict, "None">;
export const SHOWN_VERDICTS: readonly ShownVerdict[] = [
	"Pass",
	"Fail",
	"Inconclusive",
];

/** How many verdicts the session view reads at a time. */
export const VERDICT_PAGE = 50;

export interface VerdictFilter {
	/** Verdicts to show; all of them when empty. */
	verdicts: ReadonlySet<ShownVerdict>;
	/** Shows only verifiers whose address contains this, ignoring case; all when empty. */
	verifier: string;
}

export function filterVerdicts(
	records: readonly VerdictRecord[],
	filter: VerdictFilter,
): VerdictRecord[] {
	const needle = filter.verifier.trim().toLowerCase().replace(/^0x/, "");
	return records.filter(
		(r) =>
			r.verdict !== "None" &&
			(filter.verdicts.size === 0 ||
				filter.verdicts.has(r.verdict as ShownVerdict)) &&
			r.verifier.toLowerCase().includes(needle),
	);
}

/** The verifier address the filter names in full, if it does: then its verdict can be asked for directly. */
export function exactVerifier(text: string): Address | null {
	const hex = `0x${text.trim().replace(/^0x/i, "")}`;
	return /^0x[0-9a-fA-F]{40}$/.test(hex) && isAddress(hex, { strict: false })
		? getAddress(hex)
		: null;
}

/** The verdicts a verifier gave before its current one, newest first, from its own history (oldest first). */
export function earlierVerdicts(
	history: readonly VerdictEvent[],
): VerdictEvent[] {
	// The last event is the current verdict, which the contract also returns.
	return history.slice(0, -1).reverse();
}
