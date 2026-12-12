import { BaseError } from "viem";

/** A short message for the artist: viem's summary of a chain error, or the error's own message. */
export function errorMessage(err: unknown): string {
	if (err instanceof BaseError) return err.shortMessage;
	return err instanceof Error ? err.message : String(err);
}
