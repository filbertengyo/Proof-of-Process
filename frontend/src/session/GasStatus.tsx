// Shows how much gas money the session key holds and lets the artist top it up. A top-up is a plain ETH transfer
// from the artist to the session key, signed with the artist's key; the contract isn't involved.

import { useCallback, useEffect, useState } from "react";
import { type Address, UserRejectedRequestError } from "viem";
import { publicClient, walletClient } from "#/chain/client.ts";
import { errorMessage } from "#/chain/errors.ts";
import type { ArtistSigner } from "#/keys/artist.ts";
import { checkpointsLeft, formatEth, isLow, topUpAmount } from "./gas.ts";
import type { PendingTransaction } from "./TransactionOverlay.tsx";

/** How often the balance and gas price are read again. */
const POLL_MS = 15_000;

interface Reading {
	balance: bigint;
	gasPrice: bigint;
}

type TopUpState =
	| { kind: "idle" }
	| { kind: "signing"; amount: string }
	| { kind: "confirming"; amount: string }
	| { kind: "failed"; message: string };

export function GasStatus({
	sessionKey,
	signer,
	onPending,
	onFunded,
}: {
	sessionKey: Address;
	signer: ArtistSigner;
	/** Told when a top-up starts, moves on a step, and ends (with null), so the page can be covered meanwhile. */
	onPending: (pending: PendingTransaction | null) => void;
	/** Told after a top-up is confirmed, e.g. so checkpoints waiting for gas go on at once. */
	onFunded?: () => void;
}) {
	const [reading, setReading] = useState<Reading | null>(null);
	const [unreachable, setUnreachable] = useState(false);
	const [topUp, setTopUp] = useState<TopUpState>({ kind: "idle" });

	const refresh = useCallback(async () => {
		try {
			const client = publicClient();
			const [balance, gasPrice] = await Promise.all([
				client.getBalance({ address: sessionKey }),
				client.getGasPrice(),
			]);
			setReading({ balance, gasPrice });
			setUnreachable(false);
		} catch (err) {
			console.error("Could not read the session key's balance", err);
			setUnreachable(true);
		}
	}, [sessionKey]);

	useEffect(() => {
		void refresh();
		const timer = setInterval(refresh, POLL_MS);
		return () => clearInterval(timer);
	}, [refresh]);

	const busy = topUp.kind === "signing" || topUp.kind === "confirming";

	useEffect(() => {
		if (topUp.kind === "signing" || topUp.kind === "confirming") {
			onPending({
				title: `Topping up ${topUp.amount} ETH`,
				detail:
					topUp.kind === "signing"
						? "Waiting for your artist key…"
						: "Waiting for the transfer to confirm…",
			});
		} else {
			onPending(null);
		}
	}, [topUp, onPending]);

	const startTopUp = async () => {
		if (!reading || busy) return;
		const value = topUpAmount(reading.gasPrice);
		const amount = formatEth(value);
		setTopUp({ kind: "signing", amount });
		try {
			// Only the signing happens with the key; waiting for the transfer to be mined happens after it is dropped.
			const hash = await signer.withAccount((account) =>
				walletClient(account).sendTransaction({
					account,
					chain: null,
					to: sessionKey,
					value,
				}),
			);
			setTopUp({ kind: "confirming", amount });
			const receipt = await publicClient().waitForTransactionReceipt({ hash });
			if (receipt.status !== "success")
				throw new Error("The transfer reverted");
			setTopUp({ kind: "idle" });
			onFunded?.();
		} catch (err) {
			if (err instanceof UserRejectedRequestError) {
				setTopUp({ kind: "idle" });
			} else {
				console.error("Top-up failed", err);
				setTopUp({ kind: "failed", message: errorMessage(err) });
			}
		}
		void refresh();
	};

	if (unreachable && !reading) {
		return <span className="text-xs text-red-700">Gas: chain unreachable</span>;
	}
	if (!reading) {
		return <span className="text-xs text-gray-500">Gas: …</span>;
	}

	const left = checkpointsLeft(reading.balance, reading.gasPrice);
	const low = isLow(reading.balance, reading.gasPrice);
	const amount = formatEth(topUpAmount(reading.gasPrice));

	return (
		<span className="flex items-center gap-2 text-xs">
			<span
				className={low ? "font-medium text-amber-700" : "text-gray-500"}
				title={`Session key ${sessionKey} pays for checkpoints.${unreachable ? " The chain could not be reached just now; this is the last reading." : ""}`}
			>
				Gas: {formatEth(reading.balance)} ETH
				{left !== undefined && ` (~${left} checkpoints)`}
				{low && " · running low"}
			</span>
			{topUp.kind === "failed" && (
				<span className="text-red-700" role="alert" title={topUp.message}>
					Top-up failed
				</span>
			)}
			<button
				type="button"
				className={`rounded border px-3 py-1 text-sm ${
					low
						? "border-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100"
						: "border-gray-300 bg-white hover:bg-gray-100"
				} disabled:opacity-50`}
				disabled={busy}
				title={`Send ${amount} ETH from your artist key to the session key`}
				onClick={startTopUp}
			>
				{topUp.kind === "signing"
					? "Waiting for key…"
					: topUp.kind === "confirming"
						? "Topping up…"
						: `Top up ${amount} ETH`}
			</button>
		</span>
	);
}
