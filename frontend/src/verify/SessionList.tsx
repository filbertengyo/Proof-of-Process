// A list of sessions on /verify, for searches that can find several: by artist, or by image. Each row links to the
// session's own view.

import { Link } from "@tanstack/react-router";
import { errorMessage } from "#/chain/errors.ts";
import {
	type OnChainSession,
	readSession,
	readVerdictCounts,
} from "#/chain/proofOfProcess.ts";
import { Badge, formatTime, STATUS_CLASS, STATUS_LABEL } from "./format.tsx";
import { useAsync } from "./useAsync.ts";

export interface ListedSession {
	sessionId: bigint;
	/** For an image search: how many of the hash's 256 bits differ from the image's. */
	distance?: number;
}

interface Row extends ListedSession {
	session: OnChainSession;
	counts: { pass: bigint; fail: bigint; inconclusive: bigint };
}

async function loadRows(items: ListedSession[]): Promise<Row[]> {
	return Promise.all(
		items.map(async (item) => {
			const [session, counts] = await Promise.all([
				readSession(item.sessionId),
				readVerdictCounts(item.sessionId),
			]);
			return { ...item, session, counts };
		}),
	);
}

export function SessionList({
	items,
	empty,
}: {
	items: ListedSession[];
	/** What to say when there are no sessions. */
	empty: string;
}) {
	const key = items.map((i) => `${i.sessionId}:${i.distance ?? ""}`).join(",");
	const state = useAsync(() => loadRows(items), key);

	if (items.length === 0)
		return <p className="text-sm text-gray-600">{empty}</p>;
	if (state.kind === "loading") {
		return (
			<p className="text-sm text-gray-500">Reading {items.length} sessions…</p>
		);
	}
	if (state.kind === "failed") {
		console.error("Could not read the sessions", state.error);
		return (
			<p role="alert" className="text-sm text-red-700">
				Could not read the sessions: {errorMessage(state.error)}
			</p>
		);
	}

	return (
		<ul className="flex flex-col gap-2">
			{state.value.map((row) => (
				<li key={row.sessionId.toString()}>
					<Link
						to="/verify"
						search={{ session: Number(row.sessionId) }}
						className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-gray-200 bg-white p-3 text-sm hover:border-gray-400"
					>
						<span className="font-semibold">#{row.sessionId.toString()}</span>
						<Badge className={STATUS_CLASS[row.session.status]}>
							{STATUS_LABEL[row.session.status]}
						</Badge>
						<span className="text-gray-600">
							{formatTime(row.session.startedAt)}
						</span>
						<span className="text-gray-600">
							{row.session.checkpointCount.toString()} checkpoint
							{row.session.checkpointCount === 1n ? "" : "s"}
						</span>
						{row.distance !== undefined && (
							<span
								className="text-gray-600"
								title="How many of the 256 bits of the perceptual hash differ. 0 is the same image; up to 31 is usually the same image resized or re-encoded."
							>
								{row.distance === 0
									? "same image"
									: `${row.distance} of 256 bits differ`}
							</span>
						)}
						<span className="ml-auto text-xs text-gray-500">
							{verdictSummary(row.counts)}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

function verdictSummary(c: Row["counts"]): string {
	const total = c.pass + c.fail + c.inconclusive;
	if (total === 0n) return "no verdicts";
	return `${c.pass} pass · ${c.fail} fail · ${c.inconclusive} inconclusive`;
}
