// One session on /verify: its on-chain record and the verifiers' current verdicts with their reasons, read a page at a
// time, which the viewer can filter by verdict and by verifier. A verifier's earlier, replaced verdicts are read from
// its events only when the viewer opens them.

import { Link } from "@tanstack/react-router";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import type { Address, Hex } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import {
	type OnChainStatus,
	readSession,
	readVerdictCount,
	readVerdictCounts,
	readVerdictHistory,
	readVerdictPage,
	readVerdictsFrom,
	revertName,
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
	earlierVerdicts,
	exactVerifier,
	filterVerdicts,
	SHOWN_VERDICTS,
	type ShownVerdict,
	VERDICT_PAGE,
} from "./verdicts.ts";

const ZERO = /^0x0*$/;

async function loadSession(sessionId: bigint) {
	const [session, total, counts] = await Promise.all([
		readSession(sessionId),
		readVerdictCount(sessionId),
		readVerdictCounts(sessionId),
	]);
	return { session, total, counts };
}

type Counts = Awaited<ReturnType<typeof readVerdictCounts>>;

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

	const { session, total, counts } = state.value;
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
			<Verdicts sessionId={sessionId} total={total} counts={counts} />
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
	sessionId,
	total,
	counts,
}: {
	sessionId: bigint;
	/** How many verifiers have given a verdict, from the contract. */
	total: bigint;
	counts: Counts;
}) {
	const [shown, setShown] = useState<ReadonlySet<ShownVerdict>>(new Set());
	const [verifier, setVerifier] = useState("");
	const filterId = useId();
	const pages = usePages(sessionId, total);
	const exact = exactVerifier(verifier);
	const visible = filterVerdicts(pages.loaded, { verdicts: shown, verifier });
	const filtering = shown.size > 0 || verifier.trim() !== "";
	const perKind: Record<ShownVerdict, bigint> = {
		Pass: counts.pass,
		Fail: counts.fail,
		Inconclusive: counts.inconclusive,
	};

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
				<span className="font-normal text-gray-500">({total.toString()})</span>
			</h3>
			{total === 0n ? (
				<p className="text-sm text-gray-600">
					No verifier has judged this session yet.
				</p>
			) : (
				<>
					<p className="text-xs text-gray-500">
						Anyone can run a verifier, from as many addresses as they like, so
						these are counts of addresses, not a score. What matters is which
						verifiers you trust: enter a verifier's full address to see its
						verdict, however many others there are.
					</p>
					<div className="flex flex-wrap items-center gap-2">
						{SHOWN_VERDICTS.map((v) => (
							<button
								key={v}
								type="button"
								aria-pressed={shown.has(v)}
								disabled={exact !== null}
								onClick={() => toggle(v)}
								className={`rounded border px-2 py-1 text-xs disabled:opacity-40 ${shown.has(v) ? VERDICT_CLASS[v] : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"}`}
							>
								{v} {perKind[v].toString()}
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
						{filtering && (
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
					{exact ? (
						<ExactVerifier
							sessionId={sessionId}
							verifier={exact}
							onVerifier={setVerifier}
						/>
					) : (
						<>
							{filtering && pages.loaded.length < Number(total) && (
								<p className="text-xs text-gray-500">
									Filtering the {pages.loaded.length} verdicts loaded so far.
								</p>
							)}
							{visible.length === 0 && !pages.loading ? (
								<p className="text-sm text-gray-600">
									No verdict loaded so far matches the filter.
								</p>
							) : (
								<VerdictList
									sessionId={sessionId}
									records={visible}
									onVerifier={setVerifier}
								/>
							)}
							{pages.error && (
								<p role="alert" className="text-sm text-red-700">
									Could not read the verdicts: {errorMessage(pages.error)}
								</p>
							)}
							{pages.loading ? (
								<p className="text-sm text-gray-500">Reading verdicts…</p>
							) : (
								pages.loaded.length < Number(total) && (
									<button
										type="button"
										onClick={pages.more}
										className="self-start rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-100"
									>
										Load more verdicts ({pages.loaded.length} of{" "}
										{total.toString()} loaded)
									</button>
								)
							)}
						</>
					)}
				</>
			)}
		</section>
	);
}

/** The session's verdicts, read VERDICT_PAGE at a time: the first page at once, the rest on request. */
function usePages(sessionId: bigint, total: bigint) {
	const [loaded, setLoaded] = useState<VerdictRecord[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<unknown>(null);
	// Bumped whenever the session changes, so a page that arrives for an earlier one is dropped.
	const generation = useRef(0);

	const load = useCallback(
		async (offset: number) => {
			const mine = generation.current;
			const current = () => generation.current === mine;
			setLoading(true);
			setError(null);
			try {
				const page = await readVerdictPage(
					sessionId,
					BigInt(offset),
					BigInt(VERDICT_PAGE),
				);
				if (current()) setLoaded((prev) => [...prev.slice(0, offset), ...page]);
			} catch (err) {
				console.error("Could not read the verdicts", err);
				if (current()) setError(err);
			} finally {
				if (current()) setLoading(false);
			}
		},
		[sessionId],
	);

	useEffect(() => {
		generation.current++;
		setLoaded([]);
		setLoading(false);
		if (total > 0n) void load(0);
	}, [load, total]);

	return {
		loaded,
		loading,
		error,
		more: () => void load(loaded.length),
	};
}

/** A verifier's verdict, asked of the contract directly (verdictsFrom), whether or not it is among the pages loaded. */
function ExactVerifier({
	sessionId,
	verifier,
	onVerifier,
}: {
	sessionId: bigint;
	verifier: Address;
	onVerifier: (address: string) => void;
}) {
	const state = useAsync(
		() => readVerdictsFrom(sessionId, [verifier]),
		`${sessionId}:${verifier}`,
	);
	if (state.kind === "loading") {
		return (
			<p className="text-sm text-gray-500">Reading this verifier's verdict…</p>
		);
	}
	if (state.kind === "failed") {
		console.error("Could not read the verifier's verdict", state.error);
		return (
			<p role="alert" className="text-sm text-red-700">
				Could not read this verifier's verdict: {errorMessage(state.error)}
			</p>
		);
	}
	const [record] = state.value;
	if (!record || record.verdict === "None") {
		return (
			<p className="text-sm text-gray-600">
				<span className="font-mono text-xs">{verifier}</span> hasn't given a
				verdict on this session.
			</p>
		);
	}
	return (
		<VerdictList
			sessionId={sessionId}
			records={[record]}
			onVerifier={onVerifier}
		/>
	);
}

function VerdictList({
	sessionId,
	records,
	onVerifier,
}: {
	sessionId: bigint;
	records: VerdictRecord[];
	onVerifier: (address: string) => void;
}) {
	return (
		<ul className="flex flex-col gap-2">
			{records.map((r) => (
				<VerdictItem
					key={r.verifier}
					sessionId={sessionId}
					record={r}
					onVerifier={onVerifier}
				/>
			))}
		</ul>
	);
}

function VerdictItem({
	sessionId,
	record,
	onVerifier,
}: {
	sessionId: bigint;
	record: VerdictRecord;
	onVerifier: (address: string) => void;
}) {
	const [open, setOpen] = useState(false);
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
			<details
				className="text-xs text-gray-600"
				onToggle={(e) => setOpen(e.currentTarget.open)}
			>
				<summary className="cursor-pointer select-none">
					Earlier verdicts from this verifier
				</summary>
				{open && (
					<EarlierVerdicts sessionId={sessionId} verifier={record.verifier} />
				)}
			</details>
		</li>
	);
}

/** The verdicts a verifier replaced, read from its own events when first shown. */
function EarlierVerdicts({
	sessionId,
	verifier,
}: {
	sessionId: bigint;
	verifier: Address;
}) {
	const state = useAsync(
		() => readVerdictHistory(sessionId, verifier),
		`${sessionId}:${verifier}`,
	);
	if (state.kind === "loading") {
		return (
			<p className="mt-1.5 text-gray-500">Reading this verifier's history…</p>
		);
	}
	if (state.kind === "failed") {
		console.error("Could not read the verifier's history", state.error);
		return (
			<p role="alert" className="mt-1.5 text-red-700">
				Could not read this verifier's history: {errorMessage(state.error)}
			</p>
		);
	}
	const earlier = earlierVerdicts(state.value);
	if (earlier.length === 0) {
		return (
			<p className="mt-1.5 text-gray-500">None: this is its only verdict.</p>
		);
	}
	return (
		<ul className="mt-1.5 flex flex-col gap-1.5 border-l border-gray-200 pl-3">
			{earlier.map((e) => (
				<li
					key={`${e.blockNumber}-${e.reason}`}
					className="flex flex-col gap-0.5"
				>
					<div className="flex items-center gap-2">
						<Badge className={VERDICT_CLASS[e.verdict]}>{e.verdict}</Badge>
						<span className="text-gray-500">{formatTime(e.timestamp)}</span>
					</div>
					<Reason text={e.reason} />
				</li>
			))}
		</ul>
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
