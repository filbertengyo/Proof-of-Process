// The artist's key (see frontend/README.md, "Sessions and keys"). For now the artist pastes a raw private key; later
// MetaMask provides the account instead. Everything else only sees an ArtistSigner, so swapping the source changes
// nothing else.
//
// The key is asked for at the moment an artist transaction needs it and dropped as soon as that transaction is done:
// it is never stored or cached, so each artist transaction asks again. JavaScript can't wipe a string from memory,
// so "dropped" means no reference to it is kept and it is left to the garbage collector.

import {
	type Account,
	type Address,
	type Hex,
	isAddressEqual,
	UserRejectedRequestError,
} from "viem";
import { type PrivateKeyAccount, privateKeyToAccount } from "viem/accounts";

export interface ArtistSigner {
	/**
	 * Runs `use` with the artist's account and returns its result. The account is valid only during the call. Throws
	 * UserRejectedRequestError if the artist declines, as MetaMask does, and WrongArtistError if the account isn't
	 * `expected`.
	 */
	withAccount<T>(
		use: (account: Account) => Promise<T>,
		expected?: Address,
	): Promise<T>;
}

/** Asks the artist for their private key; resolves to null if they cancel. */
export type KeyPrompt = (expected?: Address) => Promise<string | null>;

export class InvalidKeyError extends Error {
	constructor() {
		super("Not a private key: expected 64 hexadecimal characters");
		this.name = "InvalidKeyError";
	}
}

export class WrongArtistError extends Error {
	constructor(
		readonly expected: Address,
		readonly got: Address,
	) {
		super(
			`This key belongs to ${got}, not to the session's artist ${expected}`,
		);
		this.name = "WrongArtistError";
	}
}

/** An ArtistSigner that asks for a raw private key through `prompt` every time it is used. */
export function rawKeyArtistSigner(prompt: KeyPrompt): ArtistSigner {
	return {
		async withAccount(use, expected) {
			const input = await prompt(expected);
			if (input === null) {
				throw new UserRejectedRequestError(
					new Error("The artist cancelled entering their key"),
				);
			}
			return use(artistAccount(input, expected));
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
