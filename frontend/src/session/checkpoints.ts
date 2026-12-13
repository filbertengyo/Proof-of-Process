// Makes a session's checkpoints while it is drawn, following its rule (src/paint/checkpointPolicy.ts). For now a
// checkpoint is only cut and stored with the session; hashing, uploading and submitting come with the chain.

import { finishedActions } from "#/paint/checkpoint.ts";
import { dueAt } from "#/paint/checkpointPolicy.ts";
import type { PaintDocument } from "#/paint/document.ts";
import {
	checkpointPolicy,
	type LocalCheckpoint,
	type StoredSession,
} from "./session.ts";

/** Doesn't keep time itself: every method takes the current log time, in ms since the session started. */
export class CheckpointScheduler {
	private lastActivity: number;

	/** `now` counts as activity, as when a session is resumed. */
	constructor(
		private readonly session: StoredSession,
		private readonly doc: PaintDocument,
		now: number,
	) {
		session.checkpoints ??= [];
		this.lastActivity = now;
	}

	get checkpoints(): readonly LocalCheckpoint[] {
		return this.session.checkpoints ?? [];
	}

	/** Number of log actions the checkpoints cover. */
	get committed(): number {
		const last = this.checkpoints.at(-1);
		return last ? last.firstAction + last.actionCount : 0;
	}

	/** Actions finished and not yet in a checkpoint. */
	get pending(): number {
		return (
			finishedActions(this.session.log, this.doc.stroking) - this.committed
		);
	}

	/** Records that the artist did something at `now`: call on every change to the log. */
	activity(now: number): void {
		this.lastActivity = Math.max(this.lastActivity, now);
	}

	/** When the next checkpoint is due if nothing else happens, or null if not until something changes. */
	dueAt(now: number): number | null {
		return dueAt(checkpointPolicy(this.session), {
			now,
			pending: this.pending,
			stroking: this.doc.stroking,
			lastCut: this.checkpoints.at(-1)?.at ?? 0,
			lastActivity: this.lastActivity,
		});
	}

	/** Makes a checkpoint if one is due at `now`. Returns it, or null if none is due. */
	tick(now: number): LocalCheckpoint | null {
		const due = this.dueAt(now);
		return due !== null && due <= now ? this.cut(now) : null;
	}

	/**
	 * Makes a checkpoint of everything finished, whatever the rule, as when the session is finished. Returns null if
	 * nothing is pending.
	 */
	cutAll(now: number): LocalCheckpoint | null {
		return this.pending > 0 ? this.cut(now) : null;
	}

	private cut(now: number): LocalCheckpoint {
		const checkpoint: LocalCheckpoint = {
			at: now,
			firstAction: this.committed,
			actionCount: this.pending,
		};
		this.session.checkpoints?.push(checkpoint);
		return checkpoint;
	}
}
