// The ProofOfProcess contract at CONTRACT_PROOF_OF_PROCESS: the calls the Canvas makes, and reading a session back.
// Artist calls take the wallet client an ArtistSigner hands out, which is only valid while the artist key is held (see
// keys/artist.ts), so each one only signs and sends here; waiting for the receipt is separate, after the key is
// dropped. Session-key calls take the session key's local account.
//
// Artist sends pass the client's chain when it has one (a wallet's client does), so viem checks right before sending
// that the wallet is still on it. A local key's client has none and passes null: it signs for whatever chain CHAIN_URL
// reports and sends there.

import {
	type Address,
	BaseError,
	ContractFunctionRevertedError,
	getAddress,
	type Hex,
	InsufficientFundsError,
	isAddress,
	type LocalAccount,
	parseEventLogs,
} from "viem";
import { env } from "#/env.ts";
import { proofOfProcessAbi } from "./abi.ts";
import {
	type AccountWalletClient,
	publicClient,
	walletClient,
} from "./client.ts";

export const VERDICTS = ["None", "Pass", "Fail", "Inconclusive"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const SESSION_STATUS = [
	"None",
	"Open",
	"Finalized",
	"Withdrawn",
] as const;
export type OnChainStatus = (typeof SESSION_STATUS)[number];

/** The ProofOfProcess proxy's address. */
export function contractAddress(): Address {
	const value = env("CONTRACT_PROOF_OF_PROCESS");
	if (!isAddress(value)) {
		throw new Error(`CONTRACT_PROOF_OF_PROCESS is not an address: ${value}`);
	}
	return getAddress(value);
}

/** The chain and contract a session lives on. */
export interface ContractRef {
	chainId: bigint;
	contract: Address;
}

export async function contractRef(): Promise<ContractRef> {
	const contract = contractAddress();
	const chainId = BigInt(await publicClient().getChainId());
	return { chainId, contract };
}

/** Sends openSession(sessionKey) with `value` wei for the session key's gas. Returns the transaction hash. */
export function sendOpenSession(
	artist: AccountWalletClient,
	sessionKey: Address,
	value: bigint,
): Promise<Hex> {
	return artist.writeContract({
		chain: artist.chain ?? null,
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "openSession",
		args: [sessionKey],
		value,
	});
}

/** Waits for an openSession transaction; returns the new session's id and the block it was opened in. */
export async function waitOpened(
	hash: Hex,
): Promise<{ sessionId: bigint; block: bigint }> {
	const receipt = await successfulReceipt(hash, "openSession");
	const [opened] = parseEventLogs({
		abi: proofOfProcessAbi,
		eventName: "SessionOpened",
		logs: receipt.logs,
	});
	if (!opened) throw new Error("openSession emitted no SessionOpened event");
	return { sessionId: opened.args.sessionId, block: receipt.blockNumber };
}

/** What became of an openSession transaction sent earlier, possibly by a tab that has since closed. */
export type OpenOutcome =
	| { kind: "opened"; sessionId: bigint; artist: Address; block: bigint }
	/** Not mined yet. */
	| { kind: "pending" }
	/** Reverted, or never reached the chain (dropped, or sent to another chain). */
	| { kind: "failed" };

/**
 * Looks up the openSession transaction `hash` for `sessionKey`, waiting up to `waitMs` for one that is still pending.
 * Only a SessionOpened event from this contract naming `sessionKey` counts as opened.
 */
export async function lookupOpened(
	hash: Hex,
	sessionKey: Address,
	waitMs = 30_000,
): Promise<OpenOutcome> {
	const client = publicClient();
	const receipt = await client
		.getTransactionReceipt({ hash })
		.catch(() => undefined);
	let mined = receipt;
	if (!mined) {
		const tx = await client.getTransaction({ hash }).catch(() => undefined);
		if (!tx) return { kind: "failed" };
		mined = await client
			.waitForTransactionReceipt({ hash, timeout: waitMs })
			.catch(() => undefined);
		if (!mined) return { kind: "pending" };
	}
	if (mined.status !== "success") return { kind: "failed" };
	const contract = contractAddress().toLowerCase();
	const logs = mined.logs.filter((l) => l.address.toLowerCase() === contract);
	const opened = parseEventLogs({
		abi: proofOfProcessAbi,
		eventName: "SessionOpened",
		logs,
	}).find((e) => e.args.sessionKey.toLowerCase() === sessionKey.toLowerCase());
	if (!opened) return { kind: "failed" };
	return {
		kind: "opened",
		sessionId: opened.args.sessionId,
		artist: opened.args.artist,
		block: mined.blockNumber,
	};
}

export function sendSubmitCheckpoint(
	sessionKey: LocalAccount,
	sessionId: bigint,
	checkpointHash: Hex,
	prevHead: Hex,
): Promise<Hex> {
	return walletClient(sessionKey).writeContract({
		account: sessionKey,
		chain: null,
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "submitCheckpoint",
		args: [sessionId, checkpointHash, prevHead],
	});
}

export function sendFinalizeSession(
	artist: AccountWalletClient,
	sessionId: bigint,
	finalWorkPHash: Hex,
	filesCid: Hex,
): Promise<Hex> {
	return artist.writeContract({
		chain: artist.chain ?? null,
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "finalizeSession",
		args: [sessionId, finalWorkPHash, filesCid],
	});
}

export function sendWithdrawSession(
	artist: AccountWalletClient,
	sessionId: bigint,
): Promise<Hex> {
	return artist.writeContract({
		chain: artist.chain ?? null,
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "withdrawSession",
		args: [sessionId],
	});
}

/** What the chain holds for a session. */
export interface OnChainSession {
	artist: Address;
	sessionKey: Address;
	status: OnChainStatus;
	checkpointCount: bigint;
	chainHead: Hex;
	/** Unix seconds. */
	startedAt: bigint;
	/** Unix seconds; 0 unless finalized. */
	finalizedAt: bigint;
	/** Zero unless finalized. */
	finalWorkPHash: Hex;
	/** The digest of the session's IPFS folder CID; zero unless finalized. */
	filesCid: Hex;
}

/** Reads a session. Throws (revertName "UnknownSession") if there is no such session. */
export async function readSession(sessionId: bigint): Promise<OnChainSession> {
	const s = await publicClient().readContract({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "verifyWork",
		args: [sessionId],
	});
	return {
		artist: s.artist,
		sessionKey: s.sessionKey,
		status: SESSION_STATUS[s.status] ?? "None",
		checkpointCount: s.checkpointCount,
		chainHead: s.chainHead,
		startedAt: s.startedAt,
		finalizedAt: s.finalizedAt,
		finalWorkPHash: s.finalWorkPHash,
		filesCid: s.filesCid,
	};
}

/** A verifier's current verdict on a session. */
export interface VerdictRecord {
	verifier: Address;
	verdict: Verdict;
	/** Unix seconds. */
	timestamp: bigint;
	/** Free text written by the verifier: untrusted. */
	reason: string;
}

/** How many verifiers have given a verdict on a session. */
export function readVerdictCount(sessionId: bigint): Promise<bigint> {
	return publicClient().readContract({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "verdictCountOf",
		args: [sessionId],
	});
}

/**
 * Up to `limit` verifiers' current verdicts on a session, from position `offset` in the order they first gave one.
 * Anyone can add verdicts from many addresses, so read them a page at a time.
 */
export async function readVerdictPage(
	sessionId: bigint,
	offset: bigint,
	limit: bigint,
): Promise<VerdictRecord[]> {
	const page = await publicClient().readContract({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "verdictsOf",
		args: [sessionId, offset, limit],
	});
	return page.map(toRecord);
}

/** The current verdict of each of `verifiers`, in the same order; verdict "None" for one that gave none. */
export async function readVerdictsFrom(
	sessionId: bigint,
	verifiers: Address[],
): Promise<VerdictRecord[]> {
	const records = await publicClient().readContract({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "verdictsFrom",
		args: [sessionId, verifiers],
	});
	return records.map(toRecord);
}

function toRecord(v: RawVerdict): VerdictRecord {
	return {
		verifier: v.verifier,
		verdict: VERDICTS[v.verdict] ?? "None",
		timestamp: v.timestamp,
		reason: v.reason,
	};
}

interface RawVerdict {
	verifier: Address;
	verdict: number;
	timestamp: bigint;
	reason: string;
}

/** How many current verdicts of each kind a session has: a raw count of addresses, not a score. */
export async function readVerdictCounts(
	sessionId: bigint,
): Promise<{ pass: bigint; fail: bigint; inconclusive: bigint }> {
	const [pass, fail, inconclusive] = await publicClient().readContract({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		functionName: "verdictCounts",
		args: [sessionId],
	});
	return { pass, fail, inconclusive };
}

/** One VerdictSubmitted event: a verdict as given at the time, including ones the verifier later replaced. */
export interface VerdictEvent {
	verifier: Address;
	verdict: Verdict;
	reason: string;
	blockNumber: bigint;
	/** Unix seconds, from the block. */
	timestamp: bigint;
}

/**
 * Every verdict `verifier` ever gave on a session, oldest first: the last is its current one. Both are indexed in the
 * event, so the node's log index finds them without reading other verifiers' verdicts.
 */
export async function readVerdictHistory(
	sessionId: bigint,
	verifier: Address,
): Promise<VerdictEvent[]> {
	const client = publicClient();
	const logs = await client.getContractEvents({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		eventName: "VerdictSubmitted",
		args: { sessionId, verifier },
		fromBlock: "earliest",
	});
	const times = await blockTimes(logs.map((l) => l.blockNumber));
	return logs.map((l) => ({
		verifier: l.args.verifier as Address,
		verdict: VERDICTS[l.args.verdict ?? 0] ?? "None",
		reason: l.args.reason ?? "",
		blockNumber: l.blockNumber,
		timestamp: times.get(l.blockNumber) ?? 0n,
	}));
}

async function blockTimes(numbers: bigint[]): Promise<Map<bigint, bigint>> {
	const client = publicClient();
	const unique = [...new Set(numbers)];
	const blocks = await Promise.all(
		unique.map((blockNumber) => client.getBlock({ blockNumber })),
	);
	return new Map(blocks.map((b) => [b.number, b.timestamp]));
}

/** The ids of the sessions `artist` opened, oldest first. */
export async function sessionsOfArtist(artist: Address): Promise<bigint[]> {
	const logs = await publicClient().getContractEvents({
		address: contractAddress(),
		abi: proofOfProcessAbi,
		eventName: "SessionOpened",
		args: { artist },
		fromBlock: "earliest",
	});
	return logs.flatMap((l) =>
		l.args.sessionId === undefined ? [] : [l.args.sessionId],
	);
}

/** The contract's perceptual-hash index layout. */
export async function readPHashLayout(): Promise<{
	version: bigint;
	chunks: number;
	chunkBits: number;
}> {
	const client = publicClient();
	const address = contractAddress();
	const [version, chunks, chunkBits] = await Promise.all([
		client.readContract({
			address,
			abi: proofOfProcessAbi,
			functionName: "PHASH_INDEX_VERSION",
		}),
		client.readContract({
			address,
			abi: proofOfProcessAbi,
			functionName: "PHASH_CHUNKS",
		}),
		client.readContract({
			address,
			abi: proofOfProcessAbi,
			functionName: "PHASH_CHUNK_BITS",
		}),
	]);
	return { version, chunks: Number(chunks), chunkBits: Number(chunkBits) };
}

/**
 * Keys per log query. geth allows 1000 per filter position by default; hosted providers don't document theirs, so a
 * batch the node refuses is split and retried.
 */
const KEY_BATCH = 500;

/**
 * The finished works indexed under any of `keys` (PHashChunk events), each once, with its perceptual hash. The node's
 * log index does the filtering, so only candidates come back, not every finished work.
 */
export async function worksByPHashKeys(
	keys: bigint[],
): Promise<{ sessionId: bigint; finalWorkPHash: Hex }[]> {
	const batches: bigint[][] = [];
	for (let i = 0; i < keys.length; i += KEY_BATCH) {
		batches.push(keys.slice(i, i + KEY_BATCH));
	}
	const found = new Map<bigint, Hex>();
	for (const logs of await Promise.all(batches.map(chunkLogs))) {
		for (const l of logs) found.set(l.sessionId, l.finalWorkPHash);
	}
	return [...found].map(([sessionId, finalWorkPHash]) => ({
		sessionId,
		finalWorkPHash,
	}));
}

async function chunkLogs(
	keys: bigint[],
): Promise<{ sessionId: bigint; finalWorkPHash: Hex }[]> {
	try {
		const logs = await publicClient().getContractEvents({
			address: contractAddress(),
			abi: proofOfProcessAbi,
			eventName: "PHashChunk",
			args: { key: keys },
			fromBlock: "earliest",
		});
		return logs.flatMap((l) =>
			l.args.sessionId === undefined || !l.args.finalWorkPHash
				? []
				: [
						{
							sessionId: l.args.sessionId,
							finalWorkPHash: l.args.finalWorkPHash,
						},
					],
		);
	} catch (err) {
		if (keys.length < 2 || !isFilterTooLarge(err)) throw err;
		const half = Math.ceil(keys.length / 2);
		const [a, b] = await Promise.all([
			chunkLogs(keys.slice(0, half)),
			chunkLogs(keys.slice(half)),
		]);
		return [...a, ...b];
	}
}

/** Whether the node refused a log filter for having too many values ("exceed max topics" on geth). */
export function isFilterTooLarge(err: unknown): boolean {
	const text =
		err instanceof BaseError ? `${err.message} ${err.details}` : String(err);
	// Not "rate limit exceeded": splitting would only send more requests. geth says "exceed max topics" or "exceed
	// max addresses or topics per search position".
	return /exceeds? (the )?max(imum)? (number of )?(addresses|topics)|too many (topics|addresses)/i.test(
		text,
	);
}

/** Waits for `hash` to be mined; throws if it reverted. */
export async function successfulReceipt(hash: Hex, what: string) {
	const receipt = await publicClient().waitForTransactionReceipt({ hash });
	if (receipt.status !== "success") throw new Error(`${what} reverted`);
	return receipt;
}

/**
 * Sends everything `from` holds to `to`, less the transfer's own fee. Returns the transaction hash, or null if what it
 * holds doesn't cover the fee. Used to return a session key's leftover gas money to the artist.
 */
export async function sweep(
	from: LocalAccount,
	to: Address,
): Promise<Hex | null> {
	const client = publicClient();
	const [balance, gasPrice] = await Promise.all([
		client.getBalance({ address: from.address }),
		client.getGasPrice(),
	]);
	const gas = 21_000n;
	const fee = gas * gasPrice;
	if (balance <= fee) return null;
	return walletClient(from).sendTransaction({
		account: from,
		chain: null,
		to,
		value: balance - fee,
		gas,
		gasPrice,
	});
}

/** The name of the contract error `err` reverted with, e.g. "ChainHeadMismatch", if it did. */
export function revertName(err: unknown): string | undefined {
	if (!(err instanceof BaseError)) return undefined;
	const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
	return revert instanceof ContractFunctionRevertedError
		? revert.data?.errorName
		: undefined;
}

/** Whether `err` says the sender can't pay for the transaction. */
export function isOutOfFunds(err: unknown): boolean {
	return (
		err instanceof BaseError &&
		err.walk((e) => e instanceof InsufficientFundsError) !== null
	);
}
