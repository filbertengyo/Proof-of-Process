import type { Address } from "viem";

/** The artist's key or wallet account isn't the one a transaction needs, e.g. the session's artist. */
export class WrongArtistError extends Error {
	constructor(
		readonly expected: Address,
		readonly got: Address | undefined,
		source: "key" | "wallet" = "key",
	) {
		super(
			source === "key"
				? `This key belongs to ${got}, not to the session's artist ${expected}`
				: got
					? `Your wallet is using ${got}, not the session's artist ${expected}. Switch to that account in your wallet and try again.`
					: `Your wallet hasn't given access to the session's artist ${expected}.`,
		);
		this.name = "WrongArtistError";
	}
}
