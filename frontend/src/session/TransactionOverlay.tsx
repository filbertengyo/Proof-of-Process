// Covers the page while an artist transaction is underway (opening, finishing or cancelling a session, a top-up), so
// nothing can be changed until it succeeds or fails. Checkpoints are sent by the session key in the background and
// never use it.
//
// The page underneath should also be made inert, which this overlay can't do for keyboard focus on its own. The key
// dialog is a modal <dialog>, so it opens above the overlay.

export interface PendingTransaction {
	/** What is happening, e.g. "Finishing session". */
	title: string;
	/** The current step, e.g. "Waiting for your artist key…". */
	detail: string;
}

export function TransactionOverlay({
	pending,
}: {
	pending: PendingTransaction | null;
}) {
	if (!pending) return null;
	return (
		<div className="fixed inset-0 z-40 grid place-items-center bg-white/60 backdrop-blur-[1px]">
			<output
				aria-live="polite"
				className="flex items-center gap-3 rounded-lg border border-gray-300 bg-white px-5 py-4 shadow-lg"
			>
				<span
					aria-hidden
					className="size-5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900"
				/>
				<div>
					<p className="text-sm font-semibold">{pending.title}</p>
					<p className="text-sm text-gray-600">{pending.detail}</p>
				</div>
			</output>
		</div>
	);
}
