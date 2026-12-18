// A browser wallet such as MetaMask as the source of the artist's account (see frontend/README.md, "Sessions and
// keys"). The page never sees the wallet's key: it asks the wallet for an address and the wallet signs each artist
// transaction itself, after the artist confirms it there.
//
// Wallets are found through EIP-6963, where each installed wallet announces itself, so several can coexist. A wallet
// that only sets window.ethereum is offered as a fallback when none announces itself.
//
// Nothing is kept between transactions: each one asks the wallet for its accounts and checks its chain again, so an
// account or network switched in the wallet mid-session is picked up at the next artist transaction.

import { useSyncExternalStore } from "react";
import {
	type Address,
	BaseError,
	type Chain,
	createWalletClient,
	custom,
	defineChain,
	type EIP1193Provider,
	isAddressEqual,
} from "viem";
import { type AccountWalletClient, publicClient } from "#/chain/client.ts";
import { env } from "#/env.ts";
import { WrongArtistError } from "./artist.ts";

/** An installed wallet. */
export interface Wallet {
	/** Unique per wallet for this page load; for a window.ethereum wallet, "window.ethereum". */
	id: string;
	/** What the wallet calls itself, e.g. "MetaMask". */
	name: string;
	/** The wallet's icon as a data: URI, if it gave one. */
	icon?: string;
	provider: EIP1193Provider;
}

interface AnnounceDetail {
	info: { uuid: string; name: string; icon: string; rdns: string };
	provider: EIP1193Provider;
}

const announced = new Map<string, Wallet>();
const listeners = new Set<() => void>();
let snapshot: readonly Wallet[] = [];
let listening = false;

function legacyWallet(): Wallet | undefined {
	const provider = (window as { ethereum?: EIP1193Provider }).ethereum;
	return provider
		? { id: "window.ethereum", name: "Browser wallet", provider }
		: undefined;
}

function updateSnapshot(): void {
	const legacy = announced.size === 0 ? legacyWallet() : undefined;
	snapshot = legacy ? [legacy] : [...announced.values()];
	for (const l of listeners) l();
}

function onAnnounce(e: Event): void {
	const { info, provider } = (e as CustomEvent<AnnounceDetail>).detail;
	if (!info?.uuid || !provider) return;
	announced.set(info.uuid, {
		id: info.uuid,
		name: info.name,
		icon: info.icon || undefined,
		provider,
	});
	updateSnapshot();
}

function startListening(): void {
	if (listening || typeof window === "undefined") return;
	listening = true;
	window.addEventListener("eip6963:announceProvider", onAnnounce);
	window.dispatchEvent(new Event("eip6963:requestProvider"));
	updateSnapshot();
}

/** The installed wallets, updated as they announce themselves. */
export function useWallets(): readonly Wallet[] {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			startListening();
			return () => listeners.delete(listener);
		},
		() => snapshot,
		() => snapshot,
	);
}

/**
 * Asks `wallet` for its accounts, opening its connect prompt if the page isn't connected yet, and returns the one to
 * send from: `expected` if the wallet gave access to it, otherwise its selected account. Throws
 * UserRejectedRequestError if the artist declines, and WrongArtistError if `expected` isn't among the accounts.
 */
export async function connectWallet(
	wallet: Wallet,
	expected?: Address,
): Promise<Address> {
	const client = createWalletClient({ transport: custom(wallet.provider) });
	const accounts = await client.requestAddresses();
	if (accounts.length === 0) {
		throw new Error(`${wallet.name} gave no account`);
	}
	if (!expected) return accounts[0];
	const match = accounts.find((a) => isAddressEqual(a, expected));
	if (!match) throw new WrongArtistError(expected, accounts[0], "wallet");
	return match;
}

/**
 * A client that sends as `address` through `wallet`, once the wallet is on CHAIN_URL's chain: if it isn't, the
 * wallet is asked to switch, or to add the chain if it doesn't know it. The client carries that chain, so viem
 * checks the wallet is still on it right before each send.
 */
export async function walletClientFor(
	wallet: Wallet,
	address: Address,
	expected?: Address,
): Promise<AccountWalletClient> {
	const chain = await targetChain();
	const client = createWalletClient({
		account: address,
		chain,
		transport: custom(wallet.provider),
	});
	// The account may have been disconnected or switched since connectWallet.
	const accounts = await client.getAddresses();
	if (!accounts.some((a) => isAddressEqual(a, address))) {
		throw new WrongArtistError(expected ?? address, accounts[0], "wallet");
	}
	await ensureChain(client, chain, wallet.name);
	return client;
}

/** The chain at CHAIN_URL, described well enough for a wallet to add it. */
async function targetChain(): Promise<Chain> {
	const id = await publicClient().getChainId();
	return defineChain({
		id,
		name: `Proof of Process (chain ${id})`,
		nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
		rpcUrls: { default: { http: [env("CHAIN_URL")] } },
	});
}

async function ensureChain(
	client: AccountWalletClient,
	chain: Chain,
	walletName: string,
): Promise<void> {
	if ((await client.getChainId()) === chain.id) return;
	try {
		await client.switchChain({ id: chain.id });
	} catch (err) {
		if (!isUnknownChain(err)) throw err;
		await client.addChain({ chain });
		// Some wallets add a chain without switching to it.
		if ((await client.getChainId()) !== chain.id) {
			await client.switchChain({ id: chain.id });
		}
	}
	const now = await client.getChainId();
	if (now !== chain.id) {
		throw new Error(
			`${walletName} is on chain ${now}, but the Canvas needs chain ${chain.id} (${env("CHAIN_URL")})`,
		);
	}
}

/** Whether `err` says the wallet doesn't know the chain (4902), which some wallets nest inside another error. */
function isUnknownChain(err: unknown): boolean {
	const has4902 = (e: unknown): boolean => {
		const x = e as { code?: unknown; data?: { originalError?: unknown } };
		if (x?.code === 4902) return true;
		const inner = x?.data?.originalError;
		return inner !== undefined && has4902(inner);
	};
	if (err instanceof BaseError) return err.walk(has4902) !== null;
	return has4902(err);
}
