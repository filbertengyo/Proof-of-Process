// Lists session keys that still hold ETH and lets the artist send it back. Shown on the start page only when there is
// something to recover. Needs no artist key: the ETH goes to the address that funded the session.

import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import { findRecoverable, type Recoverable, recover } from "./recover.ts";
import { SessionStore } from "./store.ts";

export function RecoverFunds() {
	const [items, setItems] = useState<Recoverable[]>([]);
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = async () => {
		const store = await SessionStore.open();
		try {
			setItems(await findRecoverable(store));
		} finally {
			store.close();
		}
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: `load` only reads state through setters; run once on mount.
	useEffect(() => {
		load().catch((err) =>
			console.error("Could not look for funds to recover", err),
		);
	}, []);

	if (items.length === 0 && !error) return null;

	const run = async (item: Recoverable) => {
		setBusy(item.session.id);
		setError(null);
		try {
			await recover(item);
			await load();
		} catch (err) {
			console.error("Could not recover funds", err);
			setError(errorMessage(err));
		} finally {
			setBusy(null);
		}
	};

	return (
		<section className="w-full max-w-xl rounded border border-amber-300 bg-amber-50 p-3 text-sm">
			<h2 className="font-medium">Funds left in session keys</h2>
			<p className="mt-1 text-xs text-gray-600">
				These sessions were never closed out, so their gas money is still in the
				browser's session key. Sending it back does not touch your artist key. A
				session that did open stays open on-chain but can no longer take
				checkpoints.
			</p>
			<ul className="mt-2 flex flex-col gap-2">
				{items.map((item) => (
					<li key={item.session.id} className="flex items-center gap-2">
						<span className="font-mono text-xs break-all">
							{formatEther(item.balance)} ETH to {item.to}
						</span>
						<button
							type="button"
							disabled={busy !== null}
							onClick={() => run(item)}
							className="ml-auto rounded border border-gray-900 bg-gray-900 px-2 py-1 text-xs text-white disabled:opacity-50"
						>
							{busy === item.session.id ? "Sending…" : "Send back"}
						</button>
					</li>
				))}
			</ul>
			{error && <p className="mt-2 text-xs text-red-700">{error}</p>}
		</section>
	);
}
