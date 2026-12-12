// The raw data of a checkpoint: the log up to a moment and the pixels it produced at that moment. How this is encoded
// and hashed into checkpointHash isn't specified yet; this only captures it.

import type { PaintDocument } from "./document.ts";
import type { Action, LogHeader, ProcessLog } from "./log.ts";

export interface LayerSnapshot {
	id: number;
	/** RGBA, row-major, a copy. */
	pixels: Uint8ClampedArray;
}

export interface Snapshot {
	/** The log so far, including the points recorded so far of a stroke still being drawn. A deep copy. */
	log: ProcessLog;
	/** Bottom to top. */
	layers: LayerSnapshot[];
	/** Pixels of all layers over the white background, as shown. */
	composite: Uint8ClampedArray;
}

/**
 * Copies the current state, so later drawing doesn't change the snapshot. `doc` must be the document `log` has been
 * applied to; replaying `snapshot.log` then reproduces `snapshot.layers` exactly.
 */
export function captureSnapshot(log: ProcessLog, doc: PaintDocument): Snapshot {
	const header: LogHeader = { ...log.header };
	const actions: Action[] = structuredClone(log.actions);
	return {
		log: { header, actions },
		layers: doc.layers.map((l) => ({ id: l.id, pixels: l.pixels.slice() })),
		composite: doc.composite(),
	};
}
