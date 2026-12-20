// Keeps sessions in IndexedDB so a reload can resume the current one. Earlier sessions stay stored: their session
// keys may still be needed, for example to return leftover funds.

import type { StoredSession } from "./session.ts";

const DB_NAME = "proof-of-process";
const SESSIONS = "sessions";
const META = "meta";
const CURRENT = "current";

export class SessionStore {
	private constructor(private readonly db: IDBDatabase) {}

	static open(name = DB_NAME): Promise<SessionStore> {
		return new Promise((resolve, reject) => {
			const req = indexedDB.open(name, 1);
			req.onupgradeneeded = () => {
				req.result.createObjectStore(SESSIONS, { keyPath: "id" });
				req.result.createObjectStore(META);
			};
			req.onsuccess = () => resolve(new SessionStore(req.result));
			req.onerror = () => reject(req.error);
			req.onblocked = () =>
				reject(new Error("the session database is blocked by another tab"));
		});
	}

	/** The session last saved, or undefined if there is none. */
	async current(): Promise<StoredSession | undefined> {
		const tx = this.db.transaction([SESSIONS, META], "readonly");
		const id = await request<string | undefined>(
			tx.objectStore(META).get(CURRENT),
		);
		if (id === undefined) return undefined;
		return request<StoredSession | undefined>(tx.objectStore(SESSIONS).get(id));
	}

	/** Every stored session, whatever its state. */
	async all(): Promise<StoredSession[]> {
		const tx = this.db.transaction(SESSIONS, "readonly");
		return request(tx.objectStore(SESSIONS).getAll());
	}

	async get(id: string): Promise<StoredSession | undefined> {
		const tx = this.db.transaction(SESSIONS, "readonly");
		return request(tx.objectStore(SESSIONS).get(id));
	}

	/**
	 * Saves `session` and makes it the current one. The session is copied when this is called, so it can keep
	 * changing while the write completes.
	 */
	save(session: StoredSession): Promise<void> {
		const tx = this.db.transaction([SESSIONS, META], "readwrite");
		tx.objectStore(SESSIONS).put(session);
		tx.objectStore(META).put(session.id, CURRENT);
		return done(tx);
	}

	/** Saves `session` without making it the current one, as for a session that isn't open on-chain yet. */
	keep(session: StoredSession): Promise<void> {
		const tx = this.db.transaction(SESSIONS, "readwrite");
		tx.objectStore(SESSIONS).put(session);
		return done(tx);
	}

	/** Forgets which session is current, so the next load starts a new one. The session itself stays stored. */
	clearCurrent(): Promise<void> {
		const tx = this.db.transaction(META, "readwrite");
		tx.objectStore(META).delete(CURRENT);
		return done(tx);
	}

	close(): void {
		this.db.close();
	}
}

function request<T>(req: IDBRequest): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result as T);
		req.onerror = () => reject(req.error);
	});
}

function done(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
	});
}
