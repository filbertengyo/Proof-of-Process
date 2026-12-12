// The dialog that asks the artist for their private key. useKeyPrompt gives the KeyPrompt that rawKeyArtistSigner
// needs, and the dialog element to render.
//
// The key is read from the field only when submitted and the field is cleared straight away, so the key isn't held
// in React state or left in the page.

import {
	type FormEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { Address } from "viem";
import { artistAccount, type KeyPrompt } from "./artist.ts";

interface Request {
	expected?: Address;
	resolve: (key: string | null) => void;
}

export function useKeyPrompt(): { prompt: KeyPrompt; dialog: ReactNode } {
	const [request, setRequest] = useState<Request | null>(null);
	const requestRef = useRef<Request | null>(null);

	const prompt = useCallback<KeyPrompt>(
		(expected) =>
			new Promise((resolve) => {
				// Only one prompt at a time: an earlier one still open counts as cancelled.
				requestRef.current?.resolve(null);
				const next = { expected, resolve };
				requestRef.current = next;
				setRequest(next);
			}),
		[],
	);

	const close = useCallback((key: string | null) => {
		requestRef.current?.resolve(key);
		requestRef.current = null;
		setRequest(null);
	}, []);

	return { prompt, dialog: <KeyDialog request={request} onClose={close} /> };
}

function KeyDialog({
	request,
	onClose,
}: {
	request: Request | null;
	onClose: (key: string | null) => void;
}) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (request && !dialog.open) {
			setError(null);
			dialog.showModal();
		} else if (!request && dialog.open) {
			dialog.close();
		}
	}, [request]);

	const finish = (key: string | null) => {
		if (inputRef.current) inputRef.current.value = "";
		setError(null);
		onClose(key);
	};

	const submit = (e: FormEvent) => {
		e.preventDefault();
		const key = inputRef.current?.value ?? "";
		try {
			artistAccount(key, request?.expected);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			return;
		}
		finish(key);
	};

	return (
		<dialog
			ref={dialogRef}
			className="m-auto w-full max-w-md rounded-lg border border-gray-300 p-0 shadow-xl backdrop:bg-black/40"
			onCancel={(e) => {
				// Escape: close through finish so the request is answered.
				e.preventDefault();
				finish(null);
			}}
		>
			<form
				onSubmit={submit}
				className="flex flex-col gap-4 p-5"
				autoComplete="off"
			>
				<h2 className="text-base font-semibold">Enter your artist key</h2>
				<p className="text-sm text-gray-600">
					Your private key is used for this one step and dropped right after. It
					is never saved.
				</p>
				{request?.expected && (
					<p className="text-sm text-gray-600">
						This needs the key of{" "}
						<span className="font-mono text-xs">{request.expected}</span>.
					</p>
				)}
				<label className="flex flex-col gap-1 text-sm">
					Private key
					<input
						ref={inputRef}
						type="password"
						name="artist-key"
						autoComplete="off"
						autoCapitalize="off"
						autoCorrect="off"
						spellCheck={false}
						placeholder="0x…"
						aria-invalid={error !== null}
						aria-describedby={error ? "artist-key-error" : undefined}
						className="rounded border border-gray-300 px-2 py-1 font-mono text-sm"
					/>
				</label>
				{error && (
					<p
						id="artist-key-error"
						role="alert"
						className="text-sm text-red-700"
					>
						{error}
					</p>
				)}
				<p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
					Anything that can run code on this page could read a key typed here.
					Only use a key you are prepared to risk, on a device you trust. A
					wallet such as MetaMask will replace this step.
				</p>
				<div className="flex justify-end gap-2">
					<button
						type="button"
						className="rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-100"
						onClick={() => finish(null)}
					>
						Cancel
					</button>
					<button
						type="submit"
						className="rounded border border-gray-900 bg-gray-900 px-3 py-1 text-sm text-white"
					>
						Use key
					</button>
				</div>
			</form>
		</dialog>
	);
}
