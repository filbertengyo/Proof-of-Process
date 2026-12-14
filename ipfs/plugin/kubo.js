// @ts-check
// Storage provider plugin for the compose `ipfs` service (Kubo), for development. The frontend loads it from
// STORAGE_PROVIDER_URL; see frontend/README.md, "Storage provider plugin".
//
// It imports the CAR with Kubo's RPC API (`POST /api/v0/dag/import`), which pins its root, and assumes the API is
// open, as the dev node is (no token; published on 127.0.0.1 only, CORS limited to the frontend's origins). Its only
// setting is IPFS_API_URL, read from the frontend's /env.json. The session key's signature isn't needed here.
//
// Plain JS with no dependencies and no build: this file is what the browser loads. To type-check it against the
// interface, from frontend/:
//
//   npx tsc --ignoreConfig --noEmit --allowJs --checkJs --strict --skipLibCheck --target ES2022 --module ESNext \
//     --moduleResolution bundler --lib ES2022,DOM --allowImportingTsExtensions ../ipfs/plugin/kubo.js

const res = await fetch("/env.json", { cache: "no-store" });
if (!res.ok) {
	throw new Error(`could not load /env.json: ${res.status} ${res.statusText}`);
}
/** @type {Record<string, string | undefined>} */
const env = await res.json();
const api = env.IPFS_API_URL?.replace(/\/+$/, "");
if (!api) throw new Error("IPFS_API_URL is not set in /env.json");

/** @type {import("../../frontend/src/storage/types.ts").StorageProvider} */
export default {
	apiVersion: 1,

	async upload(car, { rootCid }) {
		const body = new FormData();
		body.append(
			"file",
			new Blob([new Uint8Array(car)], { type: "application/vnd.ipld.car" }),
			"session.car",
		);
		let res;
		try {
			res = await fetch(`${api}/api/v0/dag/import?pin-roots=true`, {
				method: "POST",
				body,
			});
		} catch (err) {
			throw new Error(`the IPFS node at ${api} can't be reached (${err})`);
		}
		const text = await res.text();
		if (!res.ok) {
			throw new Error(`the IPFS node refused the upload: ${kuboMessage(text)}`);
		}

		// One JSON object per line; each root of the CAR gets {"Root": {"Cid": {"/": "<cid>"}, "PinErrorMsg": "…"}}.
		const roots = text
			.split("\n")
			.filter((line) => line.trim())
			.map((line) => JSON.parse(line).Root)
			.filter(Boolean);
		const root = roots.find((r) => r.Cid?.["/"] === rootCid);
		if (!root) {
			const got = roots.map((r) => r.Cid?.["/"]).join(", ") || "none";
			throw new Error(
				`the IPFS node imported roots ${got}, not the session's ${rootCid}`,
			);
		}
		if (root.PinErrorMsg) {
			throw new Error(
				`the IPFS node couldn't pin ${rootCid}: ${root.PinErrorMsg}`,
			);
		}
	},
};

/**
 * Kubo's error message from an error response body ({"Message": "…", …}), or the body itself.
 * @param {string} body
 */
function kuboMessage(body) {
	try {
		return JSON.parse(body).Message ?? body;
	} catch {
		return body;
	}
}
