// The dialog that asks the artist how to sign an artist transaction: with a browser wallet such as MetaMask, or by
// pasting their private key. useKeyPrompt gives the KeyPrompt that artistSigner needs, and the dialog element to
// render.
//
// Choosing a wallet connects it here, so a refused connection or the wrong account is shown in the dialog and the
// artist can try again or paste a key instead. A pasted key is read from the field only when submitted and the field
// is cleared straight away, so the key isn't held in React state or left in the page.

import {
	type FormEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { type Address, UserRejectedRequestError } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import { type ArtistChoice, artistAccount, type KeyPrompt } from "./artist.ts";
import { connectWallet, useWallets, type Wallet } from "./wallet.ts";

interface Request {
	expected?: Address;
	resolve: (choice: ArtistChoice | null) => void;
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

	const close = useCallback((choice: ArtistChoice | null) => {
		requestRef.current?.resolve(choice);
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
	onClose: (choice: ArtistChoice | null) => void;
}) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const [error, setError] = useState<string | null>(null);
	const [walletError, setWalletError] = useState<string | null>(null);
	const [connecting, setConnecting] = useState<string | null>(null);
	const wallets = useWallets();

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (request && !dialog.open) {
			setError(null);
			setWalletError(null);
			setConnecting(null);
			dialog.showModal();
		} else if (!request && dialog.open) {
			dialog.close();
		}
	}, [request]);

	const finish = (choice: ArtistChoice | null) => {
		if (inputRef.current) inputRef.current.value = "";
		setError(null);
		setWalletError(null);
		setConnecting(null);
		onClose(choice);
	};

	const chooseWallet = async (wallet: Wallet) => {
		if (connecting) return;
		setWalletError(null);
		setConnecting(wallet.id);
		try {
			const address = await connectWallet(wallet, request?.expected);
			finish({ kind: "wallet", wallet, address });
		} catch (err) {
			setConnecting(null);
			if (err instanceof UserRejectedRequestError) return;
			console.error(`Could not connect ${wallet.name}`, err);
			setWalletError(errorMessage(err));
		}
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
		finish({ kind: "key", key });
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
				<h2 className="text-base font-semibold">Sign as the artist</h2>
				{request?.expected && (
					<p className="text-sm text-gray-600">
						This needs the account{" "}
						<span className="font-mono text-xs">{request.expected}</span>.
					</p>
				)}
				{wallets.length > 0 && (
					<div className="flex flex-col gap-2">
						{wallets.map((wallet) => (
							<button
								key={wallet.id}
								type="button"
								disabled={connecting !== null}
								onClick={() => void chooseWallet(wallet)}
								className="flex items-center justify-center gap-2 rounded border border-gray-900 bg-gray-900 px-3 py-2 text-sm text-white disabled:opacity-60"
							>
								{wallet.icon && (
									<img src={wallet.icon} alt="" className="size-5" />
								)}
								{connecting === wallet.id
									? `Waiting for ${wallet.name}…`
									: `Use ${wallet.name}`}
							</button>
						))}
						{walletError && (
							<p role="alert" className="text-sm text-red-700">
								{walletError}
							</p>
						)}
						<p className="text-center text-xs text-gray-500">
							or paste a private key
						</p>
					</div>
				)}
				<p className="text-sm text-gray-600">
					A pasted key is used for this one step and dropped right after. It is
					never saved.
				</p>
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
					wallet such as MetaMask keeps the key out of the page.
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
						disabled={connecting !== null}
						className={`rounded border px-3 py-1 text-sm disabled:opacity-60 ${wallets.length > 0 ? "border-gray-300 bg-white hover:bg-gray-100" : "border-gray-900 bg-gray-900 text-white"}`}
					>
						Use key
					</button>
				</div>
			</form>
		</dialog>
	);
}
