// Clients for the chain at CHAIN_URL (see frontend/README.md, "Runtime configuration"). No chain object is built in:
// viem reads the chain ID from the endpoint when it signs.

import {
	type Account,
	createPublicClient,
	createWalletClient,
	http,
	type PublicClient,
	type WalletClient,
} from "viem";
import { env } from "#/env.ts";

let client: PublicClient | undefined;

export function publicClient(): PublicClient {
	client ??= createPublicClient({ transport: http(env("CHAIN_URL")) });
	return client;
}

export function walletClient(account: Account): WalletClient {
	return createWalletClient({ account, transport: http(env("CHAIN_URL")) });
}
