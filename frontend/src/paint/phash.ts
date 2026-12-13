// Perceptual hash of the final work: PDQ (256 bits, so it fills the contract's bytes32) of the composite image, all
// layers over white at the log's size. It lets someone find the session from a resized or re-encoded copy of the
// image. Nobody checks it against the log yet (see the root README, "Limitations").
//
// PDQ runs as Meta's C++ compiled to WebAssembly, from the pdq-wasm package. That package's own loader fetches the
// WASM from a CDN unless told otherwise and needs require() in Node, so we load its two files ourselves. The version
// is pinned in package.json: another build could give a slightly different hash for the same image.

import { bytesToHex, type Hex } from "viem";
import type { PaintDocument } from "./document.ts";

/** The parts of pdq-wasm's Emscripten module we use. */
export interface PdqModule {
	_malloc(size: number): number;
	_free(ptr: number): void;
	HEAPU8: Uint8Array;
	HEAP32: Int32Array;
	_pdq_hash_from_rgb(
		rgb: number,
		width: number,
		height: number,
		hashOut: number,
		qualityOut: number,
	): number;
}

export interface PerceptualHash {
	/**
	 * The 256-bit PDQ hash, as sent to finalizeSession, in Meta's usual hex form (the one PDQ tools and databases
	 * exchange): its sixteen 16-bit words from the last to the first.
	 */
	hash: Hex;
	/**
	 * PDQ's quality score, 0 to 100. Below about 50 the image is too plain (e.g. a few strokes on white) for the hash
	 * to tell it apart from other plain images.
	 */
	quality: number;
}

/** PDQ of an opaque RGBA image, such as PaintDocument.composite() returns. Alpha is ignored. */
export function pdqHash(
	pdq: PdqModule,
	rgba: Uint8ClampedArray,
	width: number,
	height: number,
): PerceptualHash {
	const pixels = width * height;
	if (rgba.length !== pixels * 4) {
		throw new Error(
			`Expected ${pixels * 4} bytes for a ${width}×${height} image, got ${rgba.length}`,
		);
	}
	const rgb = new Uint8Array(pixels * 3);
	for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
		rgb[j] = rgba[i];
		rgb[j + 1] = rgba[i + 1];
		rgb[j + 2] = rgba[i + 2];
	}

	const rgbPtr = pdq._malloc(rgb.length);
	const hashPtr = pdq._malloc(32);
	const qualityPtr = pdq._malloc(4);
	try {
		pdq.HEAPU8.set(rgb, rgbPtr);
		const status = pdq._pdq_hash_from_rgb(
			rgbPtr,
			width,
			height,
			hashPtr,
			qualityPtr,
		);
		if (status !== 0) throw new Error(`PDQ failed with code ${status}`);
		// Read the heap only now: it may have grown, and been replaced, during the call. pdq-wasm writes the words
		// first to last, each with its high byte first.
		const words = pdq.HEAPU8.slice(hashPtr, hashPtr + 32);
		const hash = new Uint8Array(32);
		for (let w = 0; w < 16; w++) {
			hash[30 - 2 * w] = words[2 * w];
			hash[31 - 2 * w] = words[2 * w + 1];
		}
		return { hash: bytesToHex(hash), quality: pdq.HEAP32[qualityPtr >> 2] };
	} finally {
		pdq._free(rgbPtr);
		pdq._free(hashPtr);
		pdq._free(qualityPtr);
	}
}

/**
 * The final work's perceptual hash: PDQ of `doc`'s composite. Call it once the last checkpoint holds every action,
 * so the image is exactly the committed log replayed. Throws if the image is a single colour (quality 0: its hash is
 * rounding noise that matches every plain image) or the hash is zero, which the contract rejects.
 */
export function finalWorkPHash(
	pdq: PdqModule,
	doc: PaintDocument,
): PerceptualHash {
	const result = pdqHash(pdq, doc.composite(), doc.width, doc.height);
	if (result.quality === 0 || /^0x0*$/.test(result.hash)) {
		throw new Error(
			"The drawing is too plain for a perceptual hash. Draw a little more before finishing.",
		);
	}
	return result;
}

// The Emscripten glue is a classic script that defines a global createPDQModule. Vite serves both files from
// node_modules in development and copies them into the build.
const GLUE_URL = new URL(
	"../../node_modules/pdq-wasm/wasm/pdq.js",
	import.meta.url,
).href;
const WASM_URL = new URL(
	"../../node_modules/pdq-wasm/wasm/pdq.wasm",
	import.meta.url,
).href;

type PdqFactory = (options: {
	locateFile: (path: string) => string;
}) => Promise<PdqModule>;

let loading: Promise<PdqModule> | null = null;

/** Loads PDQ in the browser, once. */
export function loadPdq(): Promise<PdqModule> {
	loading ??= (async () => {
		const global = window as unknown as { createPDQModule?: PdqFactory };
		if (!global.createPDQModule) {
			await new Promise<void>((resolve, reject) => {
				const script = document.createElement("script");
				script.src = GLUE_URL;
				script.onload = () => resolve();
				script.onerror = () =>
					reject(new Error("Could not load the perceptual hash code"));
				document.head.appendChild(script);
			});
		}
		const create = global.createPDQModule;
		if (!create) throw new Error("The perceptual hash code didn't load");
		return create({
			locateFile: (path) => (path.endsWith(".wasm") ? WASM_URL : path),
		});
	})();
	// Let a failed load be tried again.
	loading.catch(() => {
		loading = null;
	});
	return loading;
}
