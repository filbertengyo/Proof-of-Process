// A drawing session as kept in the browser: its log and its session key (see frontend/README.md, "Sessions and keys").

import { generateSessionKey, type SessionKey } from "#/keys/session.ts";
import {
	type Action,
	LOG_VERSION,
	type ProcessLog,
	RENDERER_VERSION,
} from "#/paint/log.ts";

/**
 * Where the session is in its life. Finished and cancelled are local only for now: later they are when
 * finalizeSession and withdrawSession are sent.
 */
export type SessionStatus = "open" | "finished" | "cancelled";

export interface StoredSession {
	/** Local id, not the on-chain session id. */
	id: string;
	/** Wall-clock time the session started, in ms since the epoch. */
	createdAt: number;
	sessionKey: SessionKey;
	log: ProcessLog;
	/** Missing in sessions saved before it was added, which were all open. */
	status?: SessionStatus;
	/** Wall-clock time the session was finished or cancelled, in ms since the epoch. */
	endedAt?: number;
}

export function sessionStatus(session: StoredSession): SessionStatus {
	return session.status ?? "open";
}

/** Marks `session` finished or cancelled at `now`. Only an open session can end. */
export function endSession(
	session: StoredSession,
	status: Exclude<SessionStatus, "open">,
	now = Date.now(),
): void {
	if (sessionStatus(session) !== "open") {
		throw new Error(`The session is already ${sessionStatus(session)}`);
	}
	session.status = status;
	session.endedAt = now;
}

export function newSession(
	width: number,
	height: number,
	now = Date.now(),
): StoredSession {
	return {
		id: crypto.randomUUID(),
		createdAt: now,
		status: "open",
		sessionKey: generateSessionKey(),
		log: {
			header: {
				version: LOG_VERSION,
				renderer: RENDERER_VERSION,
				width,
				height,
			},
			actions: [
				{ type: "addLayer", t: 0, layer: 1, index: 0 },
				{ type: "selectLayer", t: 0, layer: 1 },
			],
		},
	};
}

/** The latest time recorded in the log, including the points of strokes. */
export function lastTime(log: ProcessLog): number {
	let last = 0;
	for (const a of log.actions) {
		last = Math.max(last, a.t);
		if (a.type === "stroke" && a.points.length > 0) {
			last = Math.max(last, a.t + (a.points.at(-1)?.t ?? 0));
		}
	}
	return last;
}

/**
 * Appends a resume action for a session picked up again at `now` and returns it. Its time is the wall-clock time
 * since the session started, so the time the page was closed is counted; it never goes back before the last recorded
 * time, even if the clock was changed.
 */
export function resumeSession(
	session: StoredSession,
	now = Date.now(),
): Action {
	const t = Math.max(
		lastTime(session.log),
		Math.round(now - session.createdAt),
	);
	const action: Action = { type: "resume", t };
	session.log.actions.push(action);
	return action;
}
