// Stores a finished session's files on IPFS: packs them, hands the CAR to the storage provider plugin, then checks
// that the gateway serves every file byte for byte, so a session is never finalized with files nobody can fetch.

import type { Hex } from "viem";
import { sessionKeyAccount } from "#/keys/session.ts";
import type { StoredSession } from "#/session/session.ts";
import type { StorageProvider } from "./provider.ts";
import {
	packSessionFiles,
	type SessionCar,
	type SessionFile,
	sessionFiles,
	signUpload,
	type UploadDomain,
} from "./sessionFiles.ts";

export interface UploadOptions {
	provider: StorageProvider;
	/** IPFS gateway to check the upload with, e.g. IPFS_GATEWAY_URL. */
	gatewayUrl: string;
	/** The contract the session belongs to, for the upload signature. */
	domain: UploadDomain;
	/** The on-chain session id. */
	sessionId: bigint;
	progress?: (detail: string) => void;
	/** Replaced in tests. */
	fetch?: typeof fetch;
	/** How long to wait before asking the gateway again for a file it doesn't serve yet. Replaced in tests. */
	retryDelayMs?: number;
}

/** Why a session's files couldn't be stored or checked. The message is meant for the artist. */
export class UploadError extends Error {
	override name = "UploadError";
}

/** How many times the gateway is asked for a file before the check fails. */
const GATEWAY_ATTEMPTS = 3;
/** Files fetched from the gateway at the same time. */
const GATEWAY_CONCURRENCY = 6;

/** Stores `session`'s files and checks them on the gateway; returns what was stored, including filesCid. */
export async function uploadSession(
	session: StoredSession,
	options: UploadOptions,
): Promise<SessionCar> {
	const progress = options.progress ?? (() => {});
	progress("Packing the session's files…");
	const files = sessionFiles(session.log, session.checkpoints ?? []);
	const packed = await packSessionFiles(files);
	const signature: Hex = await signUpload(
		sessionKeyAccount(session.sessionKey),
		options.domain,
		options.sessionId,
		packed.filesCid,
	);

	progress("Uploading the session's files…");
	try {
		await options.provider.upload(packed.car, {
			sessionId: options.sessionId,
			rootCid: packed.rootCid,
			signature,
		});
	} catch (err) {
		throw new UploadError(
			`The storage provider couldn't store the session's files: ${err instanceof Error ? err.message : String(err)}`,
			{ cause: err },
		);
	}

	progress("Checking that the files can be fetched…");
	await checkGateway(
		options.gatewayUrl,
		packed.rootCid,
		files,
		options.fetch ?? fetch,
		options.retryDelayMs ?? 2000,
	);
	return packed;
}

/** Throws an UploadError unless the gateway serves every one of `files` under `rootCid`, byte for byte. */
export async function checkGateway(
	gatewayUrl: string,
	rootCid: string,
	files: readonly SessionFile[],
	fetcher: typeof fetch,
	retryDelayMs: number,
): Promise<void> {
	const base = `${gatewayUrl.replace(/\/+$/, "")}/ipfs/${rootCid}/`;
	const queue = [...files];
	const worker = async () => {
		for (let file = queue.shift(); file; file = queue.shift()) {
			await checkFile(base, file, fetcher, retryDelayMs);
		}
	};
	await Promise.all(Array.from({ length: GATEWAY_CONCURRENCY }, worker));
}

async function checkFile(
	base: string,
	file: SessionFile,
	fetcher: typeof fetch,
	retryDelayMs: number,
): Promise<void> {
	const url = base + file.path;
	let problem = "";
	for (let attempt = 1; attempt <= GATEWAY_ATTEMPTS; attempt++) {
		if (attempt > 1) await new Promise((r) => setTimeout(r, retryDelayMs));
		let res: Response;
		try {
			res = await fetcher(url, { cache: "no-store" });
		} catch (err) {
			problem = `the gateway can't be reached (${err instanceof Error ? err.message : String(err)})`;
			continue;
		}
		if (!res.ok) {
			problem = `the gateway answered ${res.status} ${res.statusText}`.trim();
			continue;
		}
		const got = new Uint8Array(await res.arrayBuffer());
		// A different file is wrong, not slow: no point asking again.
		if (!sameBytes(got, file.bytes)) {
			throw new UploadError(
				`The IPFS gateway serves different content for ${file.path} than was uploaded.`,
			);
		}
		return;
	}
	throw new UploadError(
		`The session's files were uploaded, but ${file.path} can't be fetched from the IPFS gateway: ${problem}.`,
	);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
	return a.length === b.length && a.every((x, i) => x === b[i]);
}
