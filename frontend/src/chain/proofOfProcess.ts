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
}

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
	};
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
