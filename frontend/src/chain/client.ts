// Clients for the chain at CHAIN_URL (see frontend/README.md, "Runtime configuration"). No chain object is built in:
// viem reads the chain ID from the endpoint when it signs.

import {
	type Account,
	type Chain,
	createPublicClient,
	createWalletClient,
	http,
	type LocalAccount,
	type PublicClient,
	type Transport,
	type WalletClient,
} from "viem";
import { env } from "#/env.ts";

let client: PublicClient | undefined;

export function publicClient(): PublicClient {
	client ??= createPublicClient({ transport: http(env("CHAIN_URL")) });
	return client;
}

/**
 * A wallet client that sends as one account. Which transport it uses depends on where the account's key is: a local
 * key signs in the page and sends through CHAIN_URL, a wallet's account sends through the wallet.
 */
export type AccountWalletClient = WalletClient<
	Transport,
	Chain | undefined,
	Account
>;

/**
 * A client for an account whose key is in the page (the session key, or a pasted artist key). Only a local account
 * fits: a wallet's account has to send through the wallet, which keys/artist.ts arranges.
 */
export function walletClient(account: LocalAccount): AccountWalletClient {
	return createWalletClient({ account, transport: http(env("CHAIN_URL")) });
}
