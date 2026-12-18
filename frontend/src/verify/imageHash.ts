// The perceptual hash of an image someone wants to check, computed the way the Canvas hashes a finished drawing (see
// paint/phash.ts): PDQ of the image over white. PDQ is made to survive resizing and re-encoding, so a downloaded,
// shared or screenshotted copy of a work still lands within PHASH_MATCH_BITS of the hash its session recorded.

import { loadPdq, type PerceptualHash, pdqHash } from "#/paint/phash.ts";

/** Larger images are scaled down first: PDQ works on a 64x64 reduction anyway, and this bounds the memory used. */
const MAX_SIDE = 2048;

/** PDQ of an image file (PNG, JPEG, WebP, ...). Transparent parts count as white, as on the Canvas. */
export async function hashImageFile(file: Blob): Promise<PerceptualHash> {
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file);
	} catch {
		throw new Error("That file isn't an image this browser can read");
	}
	try {
		const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw new Error("This browser can't read the image's pixels");
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, width, height);
		ctx.drawImage(bitmap, 0, 0, width, height);
		const { data } = ctx.getImageData(0, 0, width, height);
		return pdqHash(await loadPdq(), data, width, height);
	} finally {
		bitmap.close();
	}
}
