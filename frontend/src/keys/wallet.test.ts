import { type Address, UserRejectedRequestError } from "viem";
import { describe, expect, test, vi } from "vitest";
import { WrongArtistError } from "./errors.ts";
import { connectWallet, type Wallet, walletClientFor } from "./wallet.ts";

vi.mock("#/env.ts", () => ({ env: () => "http://127.0.0.1:8545" }));
vi.mock("#/chain/client.ts", async (original) => ({
	...(await original<typeof import("#/chain/client.ts")>()),
	publicClient: () => ({ getChainId: async () => CHAIN_ID }),
}));

const CHAIN_ID = 1337;
const A: Address = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const B: Address = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

class RpcError extends Error {
	constructor(
		readonly code: number,
		message: string,
	) {
		super(message);
	}
}

/** A fake wallet: `accounts` it gives access to, on `chainId`, knowing `known` chains. */
function fakeWallet(opts: {
	accounts?: Address[];
	chainId?: number;
	known?: number[];
	reject?: boolean;
	ignoreSwitch?: boolean;
}) {
	const state = {
		accounts: opts.accounts ?? [A],
		chainId: opts.chainId ?? CHAIN_ID,
		known: new Set(opts.known ?? [1, opts.chainId ?? CHAIN_ID]),
	};
	const calls: string[] = [];
	const request = async ({
		method,
		params,
	}: {
		method: string;
		params?: unknown;
	}) => {
		calls.push(method);
		switch (method) {
			case "eth_requestAccounts":
				if (opts.reject) throw new RpcError(4001, "User rejected");
				return state.accounts;
			case "eth_accounts":
				return state.accounts;
			case "eth_chainId":
				return `0x${state.chainId.toString(16)}`;
			case "wallet_switchEthereumChain": {
				const id = Number.parseInt(
					(params as [{ chainId: string }])[0].chainId,
					16,
				);
				if (!state.known.has(id)) throw new RpcError(4902, "Unknown chain");
				if (!opts.ignoreSwitch) state.chainId = id;
				return null;
			}
			case "wallet_addEthereumChain": {
				const id = Number.parseInt(
					(params as [{ chainId: string }])[0].chainId,
					16,
				);
				state.known.add(id);
				return null;
			}
		}
		throw new RpcError(4200, `unsupported: ${method}`);
	};
	const wallet: Wallet = {
		id: "test",
		name: "Test Wallet",
		provider: { request, on() {}, removeListener() {} } as never,
	};
	return { wallet, state, calls };
}

describe("connectWallet", () => {
	test("gives the selected account when no artist is expected", async () => {
		const { wallet } = fakeWallet({ accounts: [B, A] });
		expect(await connectWallet(wallet)).toBe(B);
	});

	test("gives the expected artist if the wallet shares it, even if not selected", async () => {
		const { wallet } = fakeWallet({ accounts: [B, A] });
		expect(await connectWallet(wallet, A)).toBe(A);
	});

	test("refuses a wallet without the expected artist", async () => {
		const { wallet } = fakeWallet({ accounts: [B] });
		await expect(connectWallet(wallet, A)).rejects.toBeInstanceOf(
			WrongArtistError,
		);
	});

	test("passes on the artist declining", async () => {
		const { wallet } = fakeWallet({ reject: true });
		await expect(connectWallet(wallet)).rejects.toBeInstanceOf(
			UserRejectedRequestError,
		);
	});
});

describe("walletClientFor", () => {
	test("sends as the account, on CHAIN_URL's chain", async () => {
		const { wallet, calls } = fakeWallet({});
		const client = await walletClientFor(wallet, A);
		expect(client.account.address).toBe(A);
		expect(client.account.type).toBe("json-rpc");
		expect(client.chain?.id).toBe(CHAIN_ID);
		expect(calls).not.toContain("wallet_switchEthereumChain");
	});

	test("switches the wallet to the chain", async () => {
		const { wallet, state } = fakeWallet({ chainId: 1, known: [1, CHAIN_ID] });
		await walletClientFor(wallet, A);
		expect(state.chainId).toBe(CHAIN_ID);
	});

	test("adds the chain if the wallet doesn't know it", async () => {
		const { wallet, state, calls } = fakeWallet({ chainId: 1, known: [1] });
		await walletClientFor(wallet, A);
		expect(calls).toContain("wallet_addEthereumChain");
		expect(state.chainId).toBe(CHAIN_ID);
	});

	test("fails if the wallet stays on another chain", async () => {
		const { wallet } = fakeWallet({
			chainId: 1,
			known: [1, CHAIN_ID],
			ignoreSwitch: true,
		});
		await expect(walletClientFor(wallet, A)).rejects.toThrow(/chain 1337/);
	});

	test("fails if the account is no longer shared", async () => {
		const { wallet, state } = fakeWallet({ accounts: [A] });
		state.accounts = [B];
		await expect(walletClientFor(wallet, A, A)).rejects.toBeInstanceOf(
			WrongArtistError,
		);
	});
});
