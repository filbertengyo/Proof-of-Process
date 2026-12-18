// Filtering and grouping a session's verdicts for display. Anyone can give a verdict from as many addresses as they
// like, so the page never ranks or weighs them: it shows each verifier's verdict, and the viewer narrows the list down
// with an ordinary filter (by verdict, by verifier address) that isn't saved anywhere.

import { type Address, isAddressEqual } from "viem";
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

/** How many current verdicts there are of each kind: a raw count, not a score. */
export function countVerdicts(
	records: readonly VerdictRecord[],
): Record<ShownVerdict, number> {
	const counts = { Pass: 0, Fail: 0, Inconclusive: 0 };
	for (const r of records) if (r.verdict !== "None") counts[r.verdict]++;
	return counts;
}

/** The verdicts `verifier` gave before its current one, newest first. */
export function earlierVerdicts(
	history: readonly VerdictEvent[],
	verifier: Address,
): VerdictEvent[] {
	const own = history.filter((e) => isAddressEqual(e.verifier, verifier));
	// The last event is the current verdict, which the contract also returns.
	return own.slice(0, -1).reverse();
}
