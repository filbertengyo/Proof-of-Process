import type { Address } from "viem";
import type { OnChainStatus, Verdict } from "#/chain/proofOfProcess.ts";

/** A contract timestamp (Unix seconds) in the viewer's locale. */
export function formatTime(seconds: bigint): string {
	return new Date(Number(seconds) * 1000).toLocaleString();
}

export function shortAddress(address: Address): string {
	return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export const STATUS_LABEL: Record<OnChainStatus, string> = {
	None: "Unknown",
	Open: "Being drawn",
	Finalized: "Finished",
	Withdrawn: "Cancelled",
};

export const STATUS_CLASS: Record<OnChainStatus, string> = {
	None: "border-gray-300 bg-gray-50 text-gray-700",
	Open: "border-sky-300 bg-sky-50 text-sky-900",
	Finalized: "border-gray-900 bg-gray-900 text-white",
	Withdrawn: "border-gray-300 bg-gray-100 text-gray-600",
};

export const VERDICT_CLASS: Record<Verdict, string> = {
	None: "border-gray-300 bg-gray-50 text-gray-700",
	Pass: "border-emerald-300 bg-emerald-50 text-emerald-900",
	Fail: "border-red-300 bg-red-50 text-red-900",
	Inconclusive: "border-amber-300 bg-amber-50 text-amber-900",
};

export function Badge({
	className,
	children,
}: {
	className: string;
	children: string;
}) {
	return (
		<span
			className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${className}`}
		>
			{children}
		</span>
	);
}
