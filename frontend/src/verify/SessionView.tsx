// One session on /verify: its on-chain record and every verifier's current verdict with the reason, which the viewer
// can filter by verdict and by verifier. Verdicts a verifier later replaced are listed under its current one.

import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useState } from "react";
import type { Hex } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import {
	type OnChainStatus,
	readSession,
	readVerdictHistory,
	readVerdicts,
	revertName,
	type VerdictEvent,
	type VerdictRecord,
} from "#/chain/proofOfProcess.ts";
import { env } from "#/env.ts";
import {
	Badge,
	formatTime,
	STATUS_CLASS,
	STATUS_LABEL,
	VERDICT_CLASS,
} from "./format.tsx";
import { folderCid } from "./query.ts";
import { useAsync } from "./useAsync.ts";
import {
	countVerdicts,
	earlierVerdicts,
	filterVerdicts,
	SHOWN_VERDICTS,
	type ShownVerdict,
} from "./verdicts.ts";

const ZERO = /^0x0*$/;

async function loadSession(sessionId: bigint) {
	const [session, verdicts, history] = await Promise.all([
		readSession(sessionId),
		readVerdicts(sessionId),
		readVerdictHistory(sessionId),
	]);
	return { session, verdicts, history };
}

export function SessionView({ sessionId }: { sessionId: bigint }) {
	const state = useAsync(() => loadSession(sessionId), sessionId.toString());

	if (state.kind === "loading") {
		return (
			<p className="text-sm text-gray-500">
				Reading session #{sessionId.toString()}…
			</p>
		);
	}
	if (state.kind === "failed") {
		if (revertName(state.error) === "UnknownSession") {
			return (
				<p className="text-sm text-gray-700">
					There is no session #{sessionId.toString()}.
				</p>
			);
		}
		console.error("Could not read the session", state.error);
		return (
			<p role="alert" className="text-sm text-red-700">
				Could not read session #{sessionId.toString()}:{" "}
				{errorMessage(state.error)}
			</p>
		);
	}

	const { session, verdicts, history } = state.value;
	const finalized = !ZERO.test(session.finalWorkPHash);
	return (
		<div className="flex flex-col gap-6">
			<section className="flex flex-col gap-3">
				<div className="flex items-center gap-2">
					<h2 className="text-lg font-semibold">
						Session #{sessionId.toString()}
					</h2>
					<Badge className={STATUS_CLASS[session.status]}>
						{STATUS_LABEL[session.status]}
					</Badge>
				</div>
				<p className="text-sm text-gray-600">
					{statusNote(session.status, finalized)}
				</p>
				<dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
					<Field label="Artist">
						<Link
							to="/verify"
							search={{ artist: session.artist }}
							className="font-mono text-xs underline hover:text-gray-600"
						>
							{session.artist}
						</Link>
					</Field>
					<Field label="Started">{formatTime(session.startedAt)}</Field>
					{session.finalizedAt > 0n && (
						<Field label="Finished">{formatTime(session.finalizedAt)}</Field>
					)}
					<Field label="Checkpoints">
						{session.checkpointCount.toString()}
					</Field>
					<Field label="Chain head">
						<span className="font-mono text-xs break-all">
							{session.chainHead}
						</span>
					</Field>
					{finalized && (
						<Field label="Perceptual hash">
							<Link
								to="/verify"
								search={{ phash: session.finalWorkPHash }}
								title="Find works that look like this one"
								className="font-mono text-xs break-all underline hover:text-gray-600"
							>
								{session.finalWorkPHash}
							</Link>
						</Field>
					)}
					{!ZERO.test(session.filesCid) && (
						<Field label="Process files">
							<FilesLink filesCid={session.filesCid} />
						</Field>
					)}
				</dl>
			</section>
			<Verdicts verdicts={verdicts} history={history} />
		</div>
	);
}

function statusNote(status: OnChainStatus, finalized: boolean): string {
	switch (status) {
		case "Open":
			return "The artist is still drawing. Verifiers can only judge a session once it is finished.";
		case "Finalized":
			return "The artist finished this session and committed to its final image and process files. Verifiers judge it independently; their verdicts are below.";
		case "Withdrawn":
			return finalized
				? "The artist withdrew this session after finishing it. Verdicts given before then still stand, but no new ones can be added."
				: "The artist cancelled this session before finishing it, so there is nothing to judge.";
		default:
			return "";
	}
}

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<>
			<dt className="text-gray-500">{label}</dt>
			<dd className="min-w-0">{children}</dd>
		</>
	);
}

function FilesLink({ filesCid }: { filesCid: Hex }) {
	const cid = folderCid(filesCid);
	let gateway: string | undefined;
	try {
		gateway = env("IPFS_GATEWAY_URL").replace(/\/+$/, "");
	} catch {
		gateway = undefined;
	}
	return gateway ? (
		<a
			href={`${gateway}/ipfs/${cid}/`}
			target="_blank"
			rel="noreferrer"
			className="font-mono text-xs break-all underline hover:text-gray-600"
		>
			{cid}
		</a>
	) : (
		<span className="font-mono text-xs break-all">{cid}</span>
	);
}

function Verdicts({
	verdicts,
	history,
}: {
	verdicts: VerdictRecord[];
	history: VerdictEvent[];
}) {
	const [shown, setShown] = useState<ReadonlySet<ShownVerdict>>(new Set());
	const [verifier, setVerifier] = useState("");
	const filterId = useId();
	const counts = countVerdicts(verdicts);
	const visible = filterVerdicts(verdicts, { verdicts: shown, verifier });

	const toggle = (v: ShownVerdict) =>
		setShown((prev) => {
			const next = new Set(prev);
			if (next.has(v)) next.delete(v);
			else next.add(v);
			return next;
		});

	return (
		<section className="flex flex-col gap-3">
			<h3 className="text-base font-semibold">
				Verdicts{" "}
				<span className="font-normal text-gray-500">({verdicts.length})</span>
			</h3>
			{verdicts.length === 0 ? (
				<p className="text-sm text-gray-600">
					No verifier has judged this session yet.
				</p>
			) : (
				<>
					<p className="text-xs text-gray-500">
						Anyone can run a verifier, from as many addresses as they like, so
						these are counts of addresses, not a score. What matters is which
						verifiers you trust.
					</p>
					<div className="flex flex-wrap items-center gap-2">
						{SHOWN_VERDICTS.map((v) => (
							<button
								key={v}
								type="button"
								aria-pressed={shown.has(v)}
								onClick={() => toggle(v)}
								className={`rounded border px-2 py-1 text-xs ${shown.has(v) ? VERDICT_CLASS[v] : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"}`}
							>
								{v} {counts[v]}
							</button>
						))}
						<label htmlFor={filterId} className="sr-only">
							Filter by verifier address
						</label>
						<input
							id={filterId}
							type="search"
							value={verifier}
							onChange={(e) => setVerifier(e.target.value)}
							placeholder="Filter by verifier address"
							spellCheck={false}
							className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1 font-mono text-xs"
						/>
						{(shown.size > 0 || verifier) && (
							<button
								type="button"
								onClick={() => {
									setShown(new Set());
									setVerifier("");
								}}
								className="text-xs text-gray-600 underline"
							>
								Clear filter
							</button>
						)}
					</div>
					{visible.length === 0 ? (
						<p className="text-sm text-gray-600">
							No verdict matches the filter.
						</p>
					) : (
						<ul className="flex flex-col gap-2">
							{visible.map((r) => (
								<VerdictItem
									key={r.verifier}
									record={r}
									earlier={earlierVerdicts(history, r.verifier)}
									onVerifier={setVerifier}
								/>
							))}
						</ul>
					)}
				</>
			)}
		</section>
	);
}

function VerdictItem({
	record,
	earlier,
	onVerifier,
}: {
	record: VerdictRecord;
	earlier: VerdictEvent[];
	onVerifier: (address: string) => void;
}) {
	return (
		<li className="flex flex-col gap-1.5 rounded border border-gray-200 bg-white p-3">
			<div className="flex flex-wrap items-center gap-2">
				<Badge className={VERDICT_CLASS[record.verdict]}>
					{record.verdict}
				</Badge>
				<button
					type="button"
					onClick={() => onVerifier(record.verifier)}
					title="Show only this verifier"
					className="font-mono text-xs break-all hover:underline"
				>
					{record.verifier}
				</button>
				<span className="ml-auto text-xs text-gray-500">
					{formatTime(record.timestamp)}
				</span>
			</div>
			<Reason text={record.reason} />
			{earlier.length > 0 && (
				<details className="text-xs text-gray-600">
					<summary className="cursor-pointer select-none">
						{earlier.length} earlier verdict{earlier.length === 1 ? "" : "s"}{" "}
						from this verifier
					</summary>
					<ul className="mt-1.5 flex flex-col gap-1.5 border-l border-gray-200 pl-3">
						{earlier.map((e) => (
							<li
								key={`${e.blockNumber}-${e.reason}`}
								className="flex flex-col gap-0.5"
							>
								<div className="flex items-center gap-2">
									<Badge className={VERDICT_CLASS[e.verdict]}>
										{e.verdict}
									</Badge>
									<span className="text-gray-500">
										{formatTime(e.timestamp)}
									</span>
								</div>
								<Reason text={e.reason} />
							</li>
						))}
					</ul>
				</details>
			)}
		</li>
	);
}

/** A verifier's reason: plain text from whoever runs the verifier, shown as is (never as HTML or links). */
function Reason({ text }: { text: string }) {
	if (!text)
		return <p className="text-sm text-gray-400 italic">No reason given.</p>;
	return (
		<p className="text-sm break-words whitespace-pre-wrap text-gray-800">
			{text}
		</p>
	);
}
