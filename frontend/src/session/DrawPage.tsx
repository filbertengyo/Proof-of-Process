// Loads the current session from the browser, resumes it or starts one, and keeps it saved while drawing.

import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Address, UserRejectedRequestError } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import { env } from "#/env.ts";
import { artistSigner } from "#/keys/artist.ts";
import { useKeyPrompt } from "#/keys/KeyDialog.tsx";
import {
	type CheckpointPolicy,
	describePolicy,
	formatPolicy,
} from "#/paint/checkpointPolicy.ts";
import { PaintDocument } from "#/paint/document.ts";
import { downloadImage, downloadLog } from "#/paint/export.ts";
import { upgradeLog } from "#/paint/log.ts";
import {
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	PaintCanvas,
} from "#/paint/PaintCanvas.tsx";
import { finalWorkPHash, loadPdq, type PerceptualHash } from "#/paint/phash.ts";
import { loadStorageProvider } from "#/storage/provider.ts";
import { uploadSession } from "#/storage/upload.ts";
import { CheckpointScheduler } from "./checkpoints.ts";
import { GasStatus } from "./GasStatus.tsx";
import { NewSessionForm } from "./NewSessionForm.tsx";
import {
	adoptPendingOpen,
	contractCheckpointChain,
	finalizeOnChain,
	openOnChain,
	resumeCheck,
	returnLeftover,
	withdrawOnChain,
} from "./onChain.ts";
import {
	checkpointPolicy,
	endSession,
	newSession,
	resumeSession,
	type StoredSession,
	sessionStatus,
} from "./session.ts";
import { SessionStore } from "./store.ts";
import { CheckpointSubmitter, type SubmitterState } from "./submitter.ts";
import {
	type PendingTransaction,
	TransactionOverlay,
} from "./TransactionOverlay.tsx";

/** How long to wait after a change before saving, so a stroke isn't saved on every point. */
const SAVE_DELAY_MS = 500;

interface Loaded {
	session: StoredSession;
	doc: PaintDocument;
	origin: number;
}

type SaveState = "saved" | "pending" | "failed" | "unavailable";

function start(policy: CheckpointPolicy): Loaded {
	const session = newSession(CANVAS_WIDTH, CANVAS_HEIGHT, Date.now(), policy);
	return {
		session,
		doc: PaintDocument.replay(session.log),
		origin: performance.now(),
	};
}

/**
 * Resumes `session`, or returns undefined if it has ended, was never opened on-chain or its log can't be replayed.
 */
function resume(session: StoredSession): Loaded | undefined {
	if (sessionStatus(session) !== "open" || !session.chain) return undefined;
	let doc: PaintDocument;
	try {
		doc = PaintDocument.replay(upgradeLog(session.log));
	} catch (err) {
		console.error(
			"Could not replay the saved session; starting a new one",
			err,
		);
		return undefined;
	}
	const { t } = resumeSession(session);
	return { session, doc, origin: performance.now() - t };
}

/** Resolves once `doc` has no stroke in progress, as after locking the canvas ends one. */
async function strokeEnded(doc: PaintDocument): Promise<void> {
	while (doc.stroking) {
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}
}

export function DrawPage() {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [saveState, setSaveState] = useState<SaveState>("saved");
	const storeRef = useRef<SessionStore | null>(null);
	const sessionRef = useRef<StoredSession | null>(null);
	const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	const { prompt, dialog } = useKeyPrompt();
	const signer = useMemo(() => artistSigner(prompt), [prompt]);
	const [checkedKey, setCheckedKey] = useState<Address | null>(null);
	const navigate = useNavigate();

	const save = useCallback(async () => {
		clearTimeout(timerRef.current);
		timerRef.current = undefined;
		const store = storeRef.current;
		const session = sessionRef.current;
		if (!store || !session) return;
		try {
			await store.save(session);
			if (!timerRef.current) setSaveState("saved");
		} catch (err) {
			console.error("Could not save the session", err);
			setSaveState("failed");
		}
	}, []);

	const scheduleSave = useCallback(() => {
		if (!storeRef.current) return;
		setSaveState("pending");
		if (!timerRef.current) timerRef.current = setTimeout(save, SAVE_DELAY_MS);
	}, [save]);

	// Checkpoints: made by the scheduler when its rule says so, checked after every change and on a timer set for when
	// the next one falls due.
	const checkpointsRef = useRef<{
		scheduler: CheckpointScheduler;
		now: () => number;
	} | null>(null);
	const checkpointTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const [checkpointCount, setCheckpointCount] = useState(0);
	const [pendingActions, setPendingActions] = useState(0);

	const checkCheckpoints = useCallback(() => {
		clearTimeout(checkpointTimerRef.current);
		checkpointTimerRef.current = undefined;
		const cp = checkpointsRef.current;
		if (!cp) return;
		const now = cp.now();
		if (cp.scheduler.tick(now)) {
			scheduleSave();
			submitterRef.current?.kick();
		}
		setCheckpointCount(cp.scheduler.checkpoints.length);
		setPendingActions(cp.scheduler.pending);
		const due = cp.scheduler.dueAt(now);
		if (due !== null) {
			checkpointTimerRef.current = setTimeout(checkCheckpoints, due - now);
		}
	}, [scheduleSave]);

	const stopCheckpoints = useCallback(() => {
		clearTimeout(checkpointTimerRef.current);
		checkpointTimerRef.current = undefined;
		checkpointsRef.current = null;
	}, []);

	// Sends the checkpoints to the chain in the background, as they are made.
	const submitterRef = useRef<CheckpointSubmitter | null>(null);
	const [submitted, setSubmitted] = useState<{
		confirmed: number;
		state: SubmitterState;
	} | null>(null);

	const stopSubmitter = useCallback(() => {
		submitterRef.current?.stop();
		submitterRef.current = null;
	}, []);

	const startSubmitter = useCallback(
		(session: StoredSession) => {
			stopSubmitter();
			if (!session.chain) return;
			const submitter = new CheckpointSubmitter(
				session,
				session.chain,
				contractCheckpointChain(session, session.chain),
			);
			const update = () =>
				setSubmitted({
					confirmed: submitter.confirmed,
					state: submitter.state,
				});
			submitter.subscribe(update);
			submitterRef.current = submitter;
			update();
			submitter.start();
		},
		[stopSubmitter],
	);

	const onChange = useCallback(() => {
		scheduleSave();
		const cp = checkpointsRef.current;
		if (!cp) return;
		cp.scheduler.activity(cp.now());
		checkCheckpoints();
	}, [scheduleSave, checkCheckpoints]);

	const show = useCallback(
		(next: Loaded) => {
			sessionRef.current = next.session;
			const now = () => Math.round(performance.now() - next.origin);
			checkpointsRef.current = {
				scheduler: new CheckpointScheduler(next.session, next.doc, now()),
				now,
			};
			setLoaded(next);
			checkCheckpoints();
			startSubmitter(next.session);
			void save();
		},
		[save, checkCheckpoints, startSubmitter],
	);

	// Set when there is no session to resume: the artist chooses the new session's settings first.
	const [choosing, setChoosing] = useState(false);
	const [startError, setStartError] = useState<string | null>(null);
	// What opening a new session is waiting for, shown instead of the canvas until it is open.
	const [opening, setOpening] = useState<string | null>(null);

	/**
	 * Opens a new session with `policy` and shows it. If the artist cancels or opening fails, they go back to the
	 * settings. The storage provider plugin is checked first: without one the session's files couldn't be stored, so
	 * it isn't opened (and nothing is paid for).
	 */
	const startNew = async (policy: CheckpointPolicy) => {
		setChoosing(false);
		setStartError(null);
		try {
			await loadStorageProvider();
			// Needed to check the upload when finishing: refuse now rather than after the session is paid for.
			env("IPFS_GATEWAY_URL");
		} catch (err) {
			console.error("The session's files couldn't be stored", err);
			setStartError(errorMessage(err));
			setChoosing(true);
			return;
		}
		const next = start(policy);
		try {
			// Stored before openSession is sent, so the session key, which openSession funds, can't be lost to a
			// closed tab. Not current yet: an unopened session is never resumed.
			await storeRef.current?.keep(next.session);
			next.session.chain = await openOnChain(signer, next.session, setOpening, {
				// Saved before the funds are sent, so they can be returned to this address if the tab closes.
				onArtist: async (artist) => {
					next.session.fundedBy = artist;
					await storeRef.current?.keep(next.session);
				},
				// And the transaction as soon as it is sent, so a closed tab doesn't strand an opened session.
				onSent: async (hash) => {
					next.session.openTx = hash;
					await storeRef.current?.keep(next.session);
				},
			});
			setCheckedKey(next.session.chain.artist);
			setOpening(null);
			show(next);
		} catch (err) {
			setOpening(null);
			if (!(err instanceof UserRejectedRequestError)) {
				console.error("Could not open a session", err);
				setStartError(`Could not open the session: ${errorMessage(err)}`);
			}
			setChoosing(true);
		}
	};

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				storeRef.current = await SessionStore.open();
			} catch (err) {
				console.error("Session storage is unavailable", err);
				setSaveState("unavailable");
			}
			let stored = await storeRef.current?.current().catch((err) => {
				console.error("Could not load the saved session", err);
				return undefined;
			});
			// A tab closed while openSession was pending leaves no current session; pick up the one that opened.
			if (!stored && storeRef.current) {
				stored = await adoptPendingOpen(storeRef.current).catch((err) => {
					console.error(
						"Could not look up a session that was being opened",
						err,
					);
					return undefined;
				});
			}
			// The chain has the last word: a session that already ended there is recorded as ended here (so it can't
			// be withdrawn after being finalized), and one on another chain or contract can't go on.
			const check =
				stored?.chain && sessionStatus(stored) === "open"
					? await resumeCheck(stored.chain)
					: undefined;
			if (stored && (check === "finished" || check === "cancelled")) {
				endSession(stored, check);
				try {
					await storeRef.current?.save(stored);
					await storeRef.current?.clearCurrent();
				} catch (err) {
					console.error("Could not save the ended session", err);
				}
			}
			if (cancelled) return;
			const resumed = stored && check === "resume" ? resume(stored) : undefined;
			if (resumed) show(resumed);
			// A new session is let in only once it is open (startNew).
			else setChoosing(true);
		})();

		// Save straight away when the page is hidden or closed, rather than after the delay.
		const flush = () => {
			if (timerRef.current) void save();
		};
		const onVisibility = () => document.visibilityState === "hidden" && flush();
		window.addEventListener("pagehide", flush);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			cancelled = true;
			window.removeEventListener("pagehide", flush);
			document.removeEventListener("visibilitychange", onVisibility);
			flush();
			stopCheckpoints();
			stopSubmitter();
		};
	}, [save, show, stopCheckpoints, stopSubmitter]);

	const [ending, setEnding] = useState<"finished" | "cancelled" | null>(null);
	const [endError, setEndError] = useState<string | null>(null);
	// Set while an artist transaction is underway: the page is covered and inert until it succeeds or fails.
	const [pending, setPending] = useState<PendingTransaction | null>(null);

	/**
	 * Ends the session as `status` on-chain first. Only if that succeeds is it marked ended and saved here, and the
	 * artist sent back to the start page; the session stays stored but is no longer current, so opening /draw again
	 * starts a new one. If it fails or the artist cancels, nothing changes and they stay on the page.
	 */
	const end = async (status: "finished" | "cancelled") => {
		const session = sessionRef.current;
		const onChain = session?.chain;
		if (!session || !onChain || !loaded || ending) return;
		setEnding(status);
		setEndError(null);
		const title =
			status === "finished" ? "Finishing session" : "Cancelling session";
		const progress = (detail: string) => setPending({ title, detail });
		if (status === "finished") {
			// Everything drawn goes into a checkpoint, whatever the rule. Locking the canvas ends a stroke in progress.
			progress("Making the last checkpoint…");
			await strokeEnded(loaded.doc);
			const cp = checkpointsRef.current;
			if (cp?.scheduler.cutAll(cp.now())) scheduleSave();
		}
		let pHash: PerceptualHash | undefined;
		let files: StoredSession["files"];
		try {
			if (status === "finished") {
				// finalizeSession needs every checkpoint on-chain, including the last one just made.
				const submitter = submitterRef.current;
				if (!submitter) throw new Error("checkpoints aren't being sent");
				progress("Sending the last checkpoints…");
				await submitter.settled();
				// After the last checkpoint, so the image is exactly the committed actions.
				progress("Hashing the final image…");
				pHash = finalWorkPHash(await loadPdq(), loaded.doc);
				// The files must be stored and fetchable before the session is finalized with their folder.
				const stored = await uploadSession(session, {
					provider: await loadStorageProvider(),
					gatewayUrl: env("IPFS_GATEWAY_URL"),
					domain: {
						chainId: onChain.chainId,
						verifyingContract: onChain.contract,
					},
					sessionId: onChain.sessionId,
					progress,
				});
				files = { rootCid: stored.rootCid, filesCid: stored.filesCid };
				await finalizeOnChain(
					signer,
					onChain,
					pHash.hash,
					files.filesCid,
					progress,
				);
			} else await withdrawOnChain(signer, onChain, progress);
		} catch (err) {
			setEnding(null);
			setPending(null);
			checkCheckpoints();
			if (!(err instanceof UserRejectedRequestError)) {
				console.error(`Could not end the session as ${status}`, err);
				setEndError(
					`Could not ${status === "finished" ? "finish" : "cancel"} the session: ${errorMessage(err)}`,
				);
			}
			return;
		}

		progress("Saving…");
		stopCheckpoints();
		stopSubmitter();
		endSession(session, status);
		if (pHash) session.finalWorkPHash = pHash;
		if (files) session.files = files;
		// Save the ended session, then stop saving so nothing makes it current again.
		await save();
		sessionRef.current = null;
		try {
			await storeRef.current?.clearCurrent();
		} catch (err) {
			// Not fatal: a stored session that has ended is never resumed.
			console.error("Could not clear the current session", err);
		}
		await returnLeftover(session, onChain, progress);
		if (status === "finished") {
			progress("Downloading the image and the log…");
			await downloadImage(loaded.doc, session.log);
			downloadLog(session.log);
		}
		await navigate({ to: "/" });
	};

	const finish = () => {
		// Not a security check: it only stops the artist finishing a session with nothing to show.
		if (loaded?.doc.isBlank()) {
			window.alert(
				"There's nothing to finish: the canvas is empty. Draw something first, or cancel the session.",
			);
			return;
		}
		if (
			window.confirm(
				"Finish this session? The drawing can't be changed after this. The session's files will be uploaded to IPFS, you'll be asked for your artist key, then the final image and the process log will be downloaded.",
			)
		) {
			void end("finished");
		}
	};

	const cancel = () => {
		if (
			window.confirm(
				"Cancel this session? You'll be asked for your artist key. The drawing stays stored in this browser, but you won't be able to return to it.",
			)
		) {
			void end("cancelled");
		}
	};

	if (!loaded && choosing) {
		return (
			<NewSessionForm
				error={startError}
				onStart={(policy) => void startNew(policy)}
				onCancel={() => void navigate({ to: "/" })}
			/>
		);
	}

	if (!loaded) {
		// The key dialog opens over this while a new session is being opened.
		return (
			<>
				<div className="grid h-screen place-items-center text-sm text-gray-500">
					{opening ? `Opening the session: ${opening}` : "Loading session…"}
				</div>
				{dialog}
			</>
		);
	}

	return (
		<>
			<div inert={pending !== null}>
				<PaintCanvas
					key={loaded.session.id}
					stored={loaded.session}
					doc={loaded.doc}
					origin={loaded.origin}
					onChange={onChange}
					locked={pending !== null}
					status={SAVE_LABELS[saveState]}
					headerActions={
						<>
							<span
								className="text-xs text-gray-500 tabular-nums"
								title={`Checkpoint rule: ${describePolicy(checkpointPolicy(loaded.session))} (${formatPolicy(checkpointPolicy(loaded.session))}).${loaded.session.chain ? ` On-chain session ${loaded.session.chain.sessionId}.` : ""}`}
							>
								{checkpointCount}{" "}
								{checkpointCount === 1 ? "checkpoint" : "checkpoints"} (
								{submitted?.confirmed ?? 0} on-chain), {pendingActions}{" "}
								{pendingActions === 1 ? "action" : "actions"} waiting
							</span>
							{submitted &&
								(submitted.state.kind === "stalled" ||
									submitted.state.kind === "failed") && (
									<span
										className={`max-w-xs truncate text-xs ${submitted.state.kind === "failed" ? "text-red-700" : "text-amber-700"}`}
										title={submitted.state.reason}
									>
										{submitted.state.kind === "failed"
											? "Checkpoints stopped"
											: submitted.state.outOfFunds
												? "Checkpoints waiting for gas"
												: "Checkpoints retrying"}
									</span>
								)}
							<GasStatus
								sessionKey={loaded.session.sessionKey.address}
								signer={signer}
								onPending={setPending}
								onFunded={() => submitterRef.current?.kick()}
							/>
							{checkedKey && (
								<span
									className="text-xs text-gray-500"
									title={`The session's artist is ${checkedKey}. Finishing and cancelling need this account.`}
								>
									Artist{" "}
									<span className="font-mono">
										{checkedKey.slice(0, 6)}…{checkedKey.slice(-4)}
									</span>
								</span>
							)}
							{endError && (
								<span
									className="max-w-xs truncate text-xs text-red-700"
									role="alert"
									title={endError}
								>
									{endError}
								</span>
							)}
							<button
								type="button"
								className={buttonClass}
								disabled={ending !== null}
								onClick={cancel}
							>
								{ending === "cancelled" ? "Cancelling…" : "Cancel session"}
							</button>
							<button
								type="button"
								className="rounded border border-gray-900 bg-gray-900 px-3 py-1 text-sm text-white hover:bg-gray-700 disabled:opacity-40"
								disabled={ending !== null}
								onClick={finish}
							>
								{ending === "finished" ? "Finishing…" : "Finish session"}
							</button>
						</>
					}
				/>
			</div>
			<TransactionOverlay pending={pending} />
			{dialog}
		</>
	);
}

const buttonClass =
	"rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-100 disabled:opacity-40";

const SAVE_LABELS: Record<SaveState, string> = {
	saved: "Saved in this browser",
	pending: "Saving…",
	failed: "Not saved: storage error",
	unavailable: "Not saved: browser storage unavailable",
};
