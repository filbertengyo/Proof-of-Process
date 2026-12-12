// Downloads of the drawing for people to keep: the flattened image and the process log.

import type { PaintDocument } from "./document.ts";
import type { ProcessLog } from "./log.ts";

export function downloadLog(log: ProcessLog): void {
	download(
		new Blob([JSON.stringify(log)], { type: "application/json" }),
		"process-log.json",
	);
}

/**
 * The PNG is for people, not for verification: browsers compress PNGs differently, so its bytes are not
 * reproducible. The log and the raw layer buffers are what get hashed. Resolves once the download has started.
 */
export function downloadImage(
	doc: PaintDocument,
	log: ProcessLog,
): Promise<void> {
	const { width, height } = log.header;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return Promise.resolve();
	const image = ctx.createImageData(width, height);
	doc.composite(image.data);
	ctx.putImageData(image, 0, 0);
	return new Promise((resolve) =>
		canvas.toBlob((blob) => {
			if (blob) download(blob, "artwork.png");
			resolve();
		}, "image/png"),
	);
}

function download(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	a.click();
	URL.revokeObjectURL(url);
}
