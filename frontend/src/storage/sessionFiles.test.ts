import { CarReader } from "@ipld/car";
import { base32 } from "multiformats/bases/base32";
import { hexToBytes, recoverTypedDataAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { encodeHeader, encodeSlice } from "#/paint/checkpoint.ts";
import type { Action, ProcessLog } from "#/paint/log.ts";
import {
	packSessionFiles,
	type SessionFile,
	sessionFiles,
	signUpload,
	UPLOAD_TYPES,
} from "./sessionFiles.ts";

const text = new TextEncoder();
const file = (path: string, s: string): SessionFile => ({
	path,
	bytes: text.encode(s),
});

describe("sessionFiles", () => {
	const log = {
		header: { version: 2, renderer: 1, width: 4, height: 3 },
		actions: [{ a: 0 }, { a: 1 }, { a: 2 }] as unknown as Action[],
	} as ProcessLog;

	it("gives each checkpoint the header and its own actions", () => {
		const files = sessionFiles(log, [
			{ at: 10, firstAction: 0, actionCount: 2 },
			{ at: 20, firstAction: 2, actionCount: 1 },
		]);
		expect(files.map((f) => f.path)).toEqual([
			"0/header.json",
			"0/slice.json",
			"1/header.json",
			"1/slice.json",
		]);
		expect(files[0].bytes).toEqual(encodeHeader(log.header));
		expect(files[2].bytes).toEqual(encodeHeader(log.header));
		expect(files[1].bytes).toEqual(encodeSlice(log.actions.slice(0, 2)));
		expect(files[3].bytes).toEqual(encodeSlice(log.actions.slice(2, 3)));
	});

	it("refuses a session without checkpoints, or one past the log", () => {
		expect(() => sessionFiles(log, [])).toThrow("no checkpoints");
		expect(() =>
			sessionFiles(log, [{ at: 0, firstAction: 2, actionCount: 2 }]),
		).toThrow("past the end of the log");
	});
});

describe("packSessionFiles", () => {
	const files = [
		file("0/header.json", '{"a":1}'),
		file("0/slice.json", "[]"),
		file("1/header.json", '{"a":1}'),
		file("1/slice.json", "[1]"),
	];

	it("gives the folder the same CID as Kubo", async () => {
		// `ipfs add -r --cid-version=1 --only-hash` (Kubo 0.43.2) on a folder holding these four files.
		const { rootCid, filesCid } = await packSessionFiles(files);
		expect(rootCid).toBe(
			"bafybeiasraniwztxe6hgszoay3vjn5dkhrcvkdithwk5tqwyveflk323ba",
		);
		// filesCid is the digest alone; a verifier rebuilds the CID as the oracle does: CIDv1, dag-pb (0x70),
		// sha2-256 (0x12), 32 bytes, then the digest, in base32.
		const rebuilt = base32.encode(
			new Uint8Array([0x01, 0x70, 0x12, 32, ...hexToBytes(filesCid)]),
		);
		expect(rebuilt).toBe(rootCid);
	});

	it("packs every block of the folder in a CAR rooted at it", async () => {
		const { car, rootCid } = await packSessionFiles(files);
		const reader = await CarReader.fromBytes(car);
		expect((await reader.getRoots()).map(String)).toEqual([rootCid]);
		const blocks = [];
		for await (const block of reader.blocks()) blocks.push(block);
		// Root first. Three folders (root, 0, 1) and three distinct files: the two headers are the same block.
		expect(String(blocks[0].cid)).toBe(rootCid);
		expect(blocks).toHaveLength(6);
		const contents = blocks.map((b) => new TextDecoder().decode(b.bytes));
		for (const f of ['{"a":1}', "[]", "[1]"]) expect(contents).toContain(f);
	});

	it("gives the same folder for the same files", async () => {
		const a = await packSessionFiles(files);
		const b = await packSessionFiles([...files].reverse());
		expect(b.rootCid).toBe(a.rootCid);
	});
});

describe("signUpload", () => {
	it("is recoverable as the session key, over the EIP-712 Upload type", async () => {
		const key = privateKeyToAccount(
			"0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
		);
		const domain = {
			chainId: 1337n,
			verifyingContract: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
		} as const;
		const filesCid = `0x${"ab".repeat(32)}` as const;
		const signature = await signUpload(key, domain, 7n, filesCid);
		const signer = await recoverTypedDataAddress({
			domain: { name: "ProofOfProcess", version: "1", ...domain },
			types: UPLOAD_TYPES,
			primaryType: "Upload",
			message: { sessionId: 7n, filesCid },
			signature,
		});
		expect(signer).toBe(key.address);
	});
});
