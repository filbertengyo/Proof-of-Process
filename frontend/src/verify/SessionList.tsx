// A list of sessions on /verify, for searches that can find several: by artist, or by image. Each row links to the
// session's own view. Showing a session takes two reads (its record and its verdict counts), so the list shows
// SESSION_PAGE at a time and reads the next page only when asked: an artist with hundreds of sessions costs no more
// to open than one with a few.

import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { errorMessage } from "#/chain/errors.ts";
import {
	type OnChainSession,
	readSession,
	readVerdictCounts,
} from "#/chain/proofOfProcess.ts";
import { Badge, formatTime, STATUS_CLASS, STATUS_LABEL } from "./format.tsx";
import { useAsync } from "./useAsync.ts";

export const SESSION_PAGE = 20;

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
	const [pages, setPages] = useState(1);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new list starts again from its first page.
	useEffect(() => setPages(1), [key]);

	if (items.length === 0) {
		return <p className="text-sm text-gray-600">{empty}</p>;
	}
	const shown = Math.min(items.length, pages * SESSION_PAGE);
	return (
		<div className="flex flex-col gap-2">
			<p className="text-xs text-gray-500">
				{items.length === 1 ? "1 session" : `${items.length} sessions`}
				{shown < items.length ? `, showing the first ${shown}` : ""}
			</p>
			{Array.from({ length: Math.ceil(shown / SESSION_PAGE) }, (_, page) => (
				<SessionPage
					// biome-ignore lint/suspicious/noArrayIndexKey: pages only ever grow at the end.
					key={page}
					items={items.slice(page * SESSION_PAGE, (page + 1) * SESSION_PAGE)}
				/>
			))}
			{shown < items.length && (
				<button
					type="button"
					onClick={() => setPages((n) => n + 1)}
					className="self-start rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-100"
				>
					Show {Math.min(SESSION_PAGE, items.length - shown)} more
				</button>
			)}
		</div>
	);
}

/** One page of the list, read when it is first shown. */
function SessionPage({ items }: { items: ListedSession[] }) {
	const key = items.map((i) => `${i.sessionId}:${i.distance ?? ""}`).join(",");
	const state = useAsync(() => loadRows(items), key);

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
