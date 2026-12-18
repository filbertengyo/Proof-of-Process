import { createFileRoute } from "@tanstack/react-router";
import type { VerifySearch } from "#/verify/query.ts";
import { VerifyPage } from "#/verify/VerifyPage.tsx";

/** A search param as text: the router parses ?session=12 as a number, and the page wants the text either way. */
function text(value: unknown): string | undefined {
	return typeof value === "string" || typeof value === "number"
		? String(value)
		: undefined;
}

export const Route = createFileRoute("/verify")({
	validateSearch: (search: Record<string, unknown>): VerifySearch => {
		const out: VerifySearch = {};
		const sessionText = text(search.session);
		const session =
			sessionText !== undefined && /^\d+$/.test(sessionText)
				? Number(sessionText)
				: undefined;
		const artist = text(search.artist);
		const phash = text(search.phash);
		if (session !== undefined) out.session = session;
		if (artist !== undefined) out.artist = artist;
		if (phash !== undefined) out.phash = phash;
		return out;
	},
	component: VerifyPage,
});
