// The artist's key (see frontend/README.md, "Sessions and keys"). For each artist transaction the artist picks a
// browser wallet such as MetaMask (keys/wallet.ts), or pastes a raw private key. Everything else only sees an
// ArtistSigner, which hands out a wallet client ready to send as the artist: the client's transport goes with the
// source (the wallet, or CHAIN_URL for a pasted key), and only this module and keys/wallet.ts know which.
//
// A pasted key is asked for at the moment an artist transaction needs it and dropped as soon as that transaction is
// done: it is never stored or cached, so each artist transaction asks again. JavaScript can't wipe a string from
// memory, so "dropped" means no reference to it is kept and it is left to the garbage collector.

import {
	type Address,
	type Hex,
	isAddressEqual,
	UserRejectedRequestError,
} from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";
import { type AccountWalletClient, walletClient } from "#/chain/client.ts";
import { WrongArtistError } from "./errors.ts";
import { type Wallet, walletClientFor } from "./wallet.ts";

export { WrongArtistError };

export interface ArtistSigner {
	/**
	 * Runs `use` with a wallet client that sends as the artist (its `account`) and returns its result. The client is
	 * valid only during the call. Throws UserRejectedRequestError if the artist declines, as MetaMask does, and
	 * WrongArtistError if the account isn't `expected`.
	 */
	withClient<T>(
		use: (client: AccountWalletClient) => Promise<T>,
		expected?: Address,
	): Promise<T>;
}

/** How the artist chose to sign one transaction. */
export type ArtistChoice =
	/** A pasted private key, already checked to be `expected`'s. */
	| { kind: "key"; key: string }
	/** A wallet, connected and sending as `address`. */
	| { kind: "wallet"; wallet: Wallet; address: Address };

/** Asks the artist for their key or wallet; resolves to null if they cancel. */
export type KeyPrompt = (expected?: Address) => Promise<ArtistChoice | null>;

export class InvalidKeyError extends Error {
	constructor() {
		super("Not a private key: expected 64 hexadecimal characters");
		this.name = "InvalidKeyError";
	}
}

/** An ArtistSigner that asks the artist through `prompt` every time it is used. */
export function artistSigner(prompt: KeyPrompt): ArtistSigner {
	return {
		async withClient(use, expected) {
			const choice = await prompt(expected);
			if (choice === null) {
				throw new UserRejectedRequestError(
					new Error("The artist cancelled choosing their key"),
				);
			}
			if (choice.kind === "wallet") {
				return use(
					await walletClientFor(choice.wallet, choice.address, expected),
				);
			}
			return use(walletClient(artistAccount(choice.key, expected)));
		},
	};
}

/**
 * The account for a typed or pasted key. Throws InvalidKeyError if it isn't a key, and WrongArtistError if it isn't
 * `expected`'s key.
 */
export function artistAccount(
	input: string,
	expected?: Address,
): PrivateKeyAccount {
	const account = privateKeyToAccount(parsePrivateKey(input));
	if (expected && !isAddressEqual(account.address, expected)) {
		throw new WrongArtistError(expected, account.address);
	}
	return account;
}

/** Accepts a key with or without 0x and surrounding whitespace. */
export function parsePrivateKey(input: string): Hex {
	const hex = input.trim().replace(/^0x/i, "");
	if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new InvalidKeyError();
	return `0x${hex.toLowerCase()}`;
}
