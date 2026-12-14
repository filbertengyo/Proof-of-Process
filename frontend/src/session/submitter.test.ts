import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import type { OnChainStatus } from "#/chain/proofOfProcess.ts";
import type { Action } from "#/paint/log.ts";
import type { OnChain, StoredSession } from "./session.ts";
import {
	type CheckpointChain,
	CheckpointSubmitter,
	localCheckpointHash,
	nextHead,
	ZERO_HEAD,
} from "./submitter.ts";

const onChain: OnChain = {
	chainId: 1337n,
	contract: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
	sessionId: 3n,
	artist: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
	openedAtBlock: 1n,
};

function session(checkpoints: number): StoredSession {
	return {
		id: "local",
		createdAt: 0,
		sessionKey: {
			privateKey: `0x${"11".repeat(32)}`,
			address: "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A",
		},
		log: {
			header: { version: 2, renderer: 1, width: 4, height: 3 },
			actions: Array.from({ length: 10 }, (_, i) => ({
				type: "resume",
				t: i,
			})) as Action[],
		},
		checkpoints: Array.from({ length: checkpoints }, (_, i) => ({
			at: i,
			firstAction: i,
			actionCount: 1,
		})),
	};
}

/** A chain that follows the contract: in order, prevHead must be the head, only while open. */
class FakeChain implements CheckpointChain {
	status: OnChainStatus = "Open";
	hashes: Hex[] = [];
	head: Hex = ZERO_HEAD;
	/** Failures to throw from the next submits, in order. */
	failures: unknown[] = [];
	/** Submissions mined later than sent, so a re-send can race them. */
	delayed: (() => void)[] = [];
	holdNext = false;

	async read() {
		return {
			status: this.status,
			checkpointCount: BigInt(this.hashes.length),
			chainHead: this.head,
		};
	}

	async submit(hash: Hex, prevHead: Hex): Promise<Hex> {
		const failure = this.failures.shift();
		if (failure) throw failure;
		if (prevHead !== this.head) throw new Error("ChainHeadMismatch");
		// Like the contract, a transaction checks prevHead when it is mined: a late one reverts if the head moved.
		const apply = () => {
			if (prevHead !== this.head) return;
			this.hashes.push(hash);
			this.head = nextHead(this.head, hash);
		};
		if (this.holdNext) {
			this.holdNext = false;
			this.delayed.push(apply);
			return "0xheld";
		}
		apply();
		return "0xok";
	}

	async confirmed(tx: Hex) {
		return tx === "0xok";
	}

	classify(err: unknown) {
		const message = err instanceof Error ? err.message : "";
		if (message === "ChainHeadMismatch") return "resync" as const;
		if (message === "insufficient funds") return "outOfFunds" as const;
		return "retry" as const;
	}
}

describe("CheckpointSubmitter", () => {
	it("submits every checkpoint in order, with the right hashes", async () => {
		const s = session(3);
		const chain = new FakeChain();
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		sub.start();
		await sub.settled();
		expect(chain.hashes).toEqual(
			[0, 1, 2].map((i) => localCheckpointHash(s, onChain, i)),
		);
		expect(sub.confirmed).toBe(3);
		sub.stop();
	});

	it("submits checkpoints made later when kicked", async () => {
		const s = session(1);
		const chain = new FakeChain();
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		sub.start();
		await sub.settled();
		s.checkpoints?.push({ at: 9, firstAction: 1, actionCount: 2 });
		await sub.settled();
		expect(chain.hashes).toHaveLength(2);
		sub.stop();
	});

	it("picks up where the chain is, as after a reload", async () => {
		const s = session(3);
		const chain = new FakeChain();
		for (const i of [0, 1]) {
			const h = localCheckpointHash(s, onChain, i);
			chain.hashes.push(h);
			chain.head = nextHead(chain.head, h);
		}
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		sub.start();
		await sub.settled();
		expect(chain.hashes).toEqual(
			[0, 1, 2].map((i) => localCheckpointHash(s, onChain, i)),
		);
		sub.stop();
	});

	it("recovers when an earlier submission lands after a re-send was prepared", async () => {
		const s = session(2);
		const chain = new FakeChain();
		chain.holdNext = true; // checkpoint 0 is sent but not mined yet; it reports as reverted
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		sub.start();
		await new Promise((r) => setTimeout(r, 1));
		chain.delayed.shift()?.(); // ...then it lands after all
		await sub.settled();
		expect(chain.hashes).toEqual(
			[0, 1].map((i) => localCheckpointHash(s, onChain, i)),
		);
		sub.stop();
	});

	it("reports running out of gas, then carries on", async () => {
		const s = session(1);
		const chain = new FakeChain();
		chain.failures.push(new Error("insufficient funds"));
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		const states: string[] = [];
		sub.subscribe(() => states.push(sub.state.kind));
		sub.start();
		await expect(sub.settled()).rejects.toThrow(/out of gas/);
		expect(sub.state).toMatchObject({ kind: "stalled", outOfFunds: true });
		await sub.settled(); // retried after the delay
		expect(chain.hashes).toHaveLength(1);
		sub.stop();
	});

	it("fails for good if the chain holds other checkpoints", async () => {
		const s = session(2);
		const chain = new FakeChain();
		chain.hashes.push(`0x${"ab".repeat(32)}`);
		chain.head = nextHead(ZERO_HEAD, `0x${"ab".repeat(32)}`);
		const sub = new CheckpointSubmitter(s, onChain, chain, 5);
		sub.start();
		await expect(sub.settled()).rejects.toThrow(/don't match/);
		expect(sub.state.kind).toBe("failed");
	});

	it("fails for good if the session isn't open on-chain", async () => {
		const chain = new FakeChain();
		chain.status = "Withdrawn";
		const sub = new CheckpointSubmitter(session(1), onChain, chain, 5);
		sub.start();
		await expect(sub.settled()).rejects.toThrow(/withdrawn on-chain/);
	});
});
