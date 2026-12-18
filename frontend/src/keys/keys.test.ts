import { UserRejectedRequestError } from "viem";
import { describe, expect, test, vi } from "vitest";
import {
	artistAccount,
	artistSigner,
	InvalidKeyError,
	parsePrivateKey,
	WrongArtistError,
} from "./artist.ts";
import { generateSessionKey, sessionKeyAccount } from "./session.ts";

// The signer's client is only built, never used to send, so CHAIN_URL needs a value but nothing behind it.
vi.mock("#/env.ts", () => ({ env: () => "http://127.0.0.1:8545" }));

// Foundry's first default test account: a well-known key, never to be used for real funds.
const KEY =
	"0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const OTHER = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

describe("parsePrivateKey", () => {
	test("accepts a key with or without 0x and whitespace", () => {
		expect(parsePrivateKey(KEY)).toBe(KEY);
		expect(parsePrivateKey(`  ${KEY.slice(2).toUpperCase()}\n`)).toBe(KEY);
	});

	test.each([
		"",
		"0x1234",
		`${KEY}00`,
		`0x${"g".repeat(64)}`,
	])("rejects %j", (input) => {
		expect(() => parsePrivateKey(input)).toThrow(InvalidKeyError);
	});
});

describe("artistAccount", () => {
	test("derives the address", () => {
		expect(artistAccount(KEY).address).toBe(ADDRESS);
	});

	test("accepts the expected artist's key, in any address case", () => {
		expect(
			artistAccount(KEY, ADDRESS.toLowerCase() as `0x${string}`).address,
		).toBe(ADDRESS);
	});

	test("rejects another artist's key", () => {
		expect(() => artistAccount(KEY, OTHER)).toThrow(WrongArtistError);
	});
});

describe("artistSigner", () => {
	test("gives the account for the entered key", async () => {
		const signer = artistSigner(async () => ({
			kind: "key" as const,
			key: KEY,
		}));
		const address = await signer.withClient(async (c) => c.account.address);
		expect(address).toBe(ADDRESS);
	});

	test("asks again every time instead of keeping the key", async () => {
		const prompt = vi.fn(async () => ({ kind: "key" as const, key: KEY }));
		const signer = artistSigner(prompt);
		await signer.withClient(async () => {});
		await signer.withClient(async () => {});
		expect(prompt).toHaveBeenCalledTimes(2);
	});

	test("passes the expected address to the prompt", async () => {
		const prompt = vi.fn(async () => ({ kind: "key" as const, key: KEY }));
		await artistSigner(prompt).withClient(async () => {}, ADDRESS);
		expect(prompt).toHaveBeenCalledWith(ADDRESS);
	});

	test("treats cancelling like a wallet rejection", async () => {
		const signer = artistSigner(async () => null);
		const use = vi.fn();
		await expect(signer.withClient(use)).rejects.toBeInstanceOf(
			UserRejectedRequestError,
		);
		expect(use).not.toHaveBeenCalled();
	});

	test("rejects a key that isn't the expected artist's", async () => {
		const signer = artistSigner(async () => ({
			kind: "key" as const,
			key: KEY,
		}));
		const use = vi.fn();
		await expect(signer.withClient(use, OTHER)).rejects.toBeInstanceOf(
			WrongArtistError,
		);
		expect(use).not.toHaveBeenCalled();
	});

	test("rejects malformed input", async () => {
		const signer = artistSigner(async () => ({
			kind: "key" as const,
			key: "nope",
		}));
		await expect(signer.withClient(async () => {})).rejects.toBeInstanceOf(
			InvalidKeyError,
		);
	});
});

describe("session key", () => {
	test("generates a fresh key whose address matches it", () => {
		const a = generateSessionKey();
		const b = generateSessionKey();
		expect(a.privateKey).not.toBe(b.privateKey);
		expect(sessionKeyAccount(a).address).toBe(a.address);
	});
});
