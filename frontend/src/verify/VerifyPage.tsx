// /verify: look a work up on-chain and see what verifiers said about it. One search box takes a session id, an
// artist's address or a perceptual hash; an image can be dropped or picked instead, and is looked up by its
// perceptual hash. The query lives in the URL (?session=, ?artist=, ?phash=), so a result can be shared.
//
// Searches by artist and by image both use the node's log index: the artist is an indexed event field, and finished
// works are indexed by chunks of their perceptual hash (see frontend/README.md, "How searches scale").

import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
	type DragEvent,
	type FormEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import type { Hex } from "viem";
import { errorMessage } from "#/chain/errors.ts";
import {
	readPHashLayout,
	sessionsOfArtist,
	worksByPHashKeys,
} from "#/chain/proofOfProcess.ts";
import type { PerceptualHash } from "#/paint/phash.ts";
import { hashImageFile } from "./imageHash.ts";
import {
	matchWorks,
	PHASH_MATCH_BITS,
	parseQuery,
	phashLookupKeys,
	type Query,
	querySearch,
	searchQuery,
} from "./query.ts";
import { SessionList } from "./SessionList.tsx";
import { SessionView } from "./SessionView.tsx";
import { useAsync } from "./useAsync.ts";

/** Below this PDQ quality an image is too plain to tell apart from other plain images. */
const LOW_QUALITY = 50;

interface CheckedImage extends PerceptualHash {
	name: string;
	url: string;
}

export function VerifyPage() {
	const search = useSearch({ from: "/verify" });
	const navigate = useNavigate({ from: "/verify" });
	const query = searchQuery(search);

	const [text, setText] = useState(() => (query ? queryText(query) : ""));
	const [inputError, setInputError] = useState<string | null>(null);
	const [hashing, setHashing] = useState(false);
	const [image, setImage] = useState<CheckedImage | null>(null);
	const [dragging, setDragging] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	// Follow the URL, e.g. after a link inside a result or the back button.
	const queryKey = query ? queryText(query) : "";
	useEffect(() => {
		setText(queryKey);
		setInputError(null);
	}, [queryKey]);

	// The preview's object URL is released when it is replaced or the page closes.
	useEffect(
		() => () => {
			if (image) URL.revokeObjectURL(image.url);
		},
		[image],
	);

	const go = (q: Query) => navigate({ search: querySearch(q) });

	const submit = (e: FormEvent) => {
		e.preventDefault();
		const q = parseQuery(text);
		if (!q) {
			setInputError(
				"Enter a session number, an artist's address (0x… 40 hex digits) or a perceptual hash (64 hex digits).",
			);
			return;
		}
		setInputError(null);
		go(q);
	};

	const checkImage = async (file: File) => {
		setInputError(null);
		setHashing(true);
		try {
			const hash = await hashImageFile(file);
			setImage({ ...hash, name: file.name, url: URL.createObjectURL(file) });
			go({ kind: "phash", hash: hash.hash });
		} catch (err) {
			console.error("Could not hash the image", err);
			setInputError(errorMessage(err));
		} finally {
			setHashing(false);
		}
	};

	const onDrop = (e: DragEvent) => {
		e.preventDefault();
		setDragging(false);
		const file = e.dataTransfer.files[0];
		if (file) void checkImage(file);
	};

	const shownImage =
		image && query?.kind === "phash" && query.hash === image.hash
			? image
			: null;

	return (
		<main className="min-h-screen bg-gray-100 text-gray-900">
			<div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
				<header className="flex items-baseline justify-between gap-4">
					<h1 className="text-2xl font-semibold">Verify a work</h1>
					<Link to="/" className="text-sm text-gray-600 underline">
						Home
					</Link>
				</header>

				<form
					onSubmit={submit}
					onDragOver={(e) => {
						e.preventDefault();
						setDragging(true);
					}}
					onDragLeave={() => setDragging(false)}
					onDrop={onDrop}
					className={`flex flex-col gap-3 rounded-lg border-2 border-dashed p-4 ${dragging ? "border-gray-900 bg-white" : "border-gray-300 bg-gray-50"}`}
				>
					<p className="text-sm text-gray-600">
						Search by session number, by the artist's address, or by perceptual
						hash. Or drop an image here to find the sessions it came from.
					</p>
					<div className="flex flex-wrap gap-2">
						<input
							type="search"
							value={text}
							onChange={(e) => setText(e.target.value)}
							placeholder="12, 0x… or a perceptual hash"
							spellCheck={false}
							aria-label="Session number, artist address or perceptual hash"
							aria-invalid={inputError !== null}
							className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1.5 font-mono text-sm"
						/>
						<button
							type="submit"
							className="rounded border border-gray-900 bg-gray-900 px-3 py-1.5 text-sm text-white hover:bg-gray-700"
						>
							Search
						</button>
						<button
							type="button"
							disabled={hashing}
							onClick={() => fileRef.current?.click()}
							className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-100 disabled:opacity-60"
						>
							{hashing ? "Hashing image…" : "Check an image…"}
						</button>
						<input
							ref={fileRef}
							type="file"
							accept="image/*"
							hidden
							onChange={(e) => {
								const file = e.target.files?.[0];
								e.target.value = "";
								if (file) void checkImage(file);
							}}
						/>
					</div>
					{inputError && (
						<p role="alert" className="text-sm text-red-700">
							{inputError}
						</p>
					)}
				</form>

				{query?.kind === "session" && (
					<SessionView sessionId={query.sessionId} />
				)}
				{query?.kind === "artist" && <ArtistResults artist={query.artist} />}
				{query?.kind === "phash" && (
					<ImageResults hash={query.hash} image={shownImage} />
				)}
			</div>
		</main>
	);
}

/** What the search box shows for `query`. */
function queryText(query: Query): string {
	switch (query.kind) {
		case "session":
			return query.sessionId.toString();
		case "artist":
			return query.artist;
		case "phash":
			return query.hash;
	}
}

function ArtistResults({ artist }: { artist: `0x${string}` }) {
	const state = useAsync(() => sessionsOfArtist(artist), artist);
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-lg font-semibold">
				Sessions by{" "}
				<span className="font-mono text-sm break-all">{artist}</span>
			</h2>
			{state.kind === "loading" && (
				<p className="text-sm text-gray-500">Searching the chain…</p>
			)}
			{state.kind === "failed" && <SearchFailed error={state.error} />}
			{state.kind === "done" && (
				<SessionList
					items={[...state.value].reverse().map((sessionId) => ({ sessionId }))}
					empty="This address hasn't opened any session."
				/>
			)}
		</section>
	);
}

function ImageResults({
	hash,
	image,
}: {
	hash: Hex;
	/** The image the hash came from, if it was checked on this page. */
	image: CheckedImage | null;
}) {
	const state = useAsync(() => similarWorks(hash), hash);
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-lg font-semibold">Works that look like this</h2>
			<div className="flex gap-3">
				{image && (
					<img
						src={image.url}
						alt={image.name}
						className="size-24 shrink-0 rounded border border-gray-300 bg-white object-contain"
					/>
				)}
				<div className="flex min-w-0 flex-col gap-1 text-sm text-gray-600">
					{image && <p className="truncate">{image.name}</p>}
					<p>
						Perceptual hash{" "}
						<span className="font-mono text-xs break-all">{hash}</span>
					</p>
					<p className="text-xs">
						Finished works whose hash differs in at most {PHASH_MATCH_BITS} of
						its 256 bits, which usually means the same image, resized or
						re-encoded. A match says the image looks like that work, not who
						made the copy you have.
					</p>
					{image && image.quality < LOW_QUALITY && (
						<p className="text-xs text-amber-800">
							This image is very plain (quality {image.quality} of 100), so it
							may match unrelated plain works.
						</p>
					)}
				</div>
			</div>
			{state.kind === "loading" && (
				<p className="text-sm text-gray-500">Comparing with finished works…</p>
			)}
			{state.kind === "failed" && <SearchFailed error={state.error} />}
			{state.kind === "done" && (
				<SessionList
					items={state.value.matches}
					empty={`No finished work looks like this (${state.value.candidates} ${state.value.candidates === 1 ? "candidate" : "candidates"} checked).`}
				/>
			)}
		</section>
	);
}

/**
 * Finished works within PHASH_MATCH_BITS of `hash`: the contract's chunk index gives the candidates (works sharing a
 * chunk, or nearly), and each candidate's real distance decides.
 */
async function similarWorks(hash: Hex) {
	const layout = await readPHashLayout();
	const candidates = await worksByPHashKeys(phashLookupKeys(hash, layout));
	return {
		candidates: candidates.length,
		matches: matchWorks(hash, candidates),
	};
}

function SearchFailed({ error }: { error: unknown }) {
	console.error("Search failed", error);
	return (
		<p role="alert" className="text-sm text-red-700">
			Could not search the chain: {errorMessage(error)}
		</p>
	);
}
