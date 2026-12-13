// The process log: everything the artist did, in order. A document is a pure function of its log
// (see document.ts), so replaying a log reproduces the canvas byte for byte.
//
// Every number in the log is an integer. Values that come from the browser as floats (positions,
// pressure, times) are rounded once, when they are recorded, and rendering reads only the rounded
// values.

/** Format of the log itself. Version 2 added `renderer` to the header. */
export const LOG_VERSION = 2;

/**
 * Version of the renderer (document.ts) a log is meant to be replayed with. Bump it whenever the same log would give
 * different pixels, and keep the old behaviour reachable for logs that name the old version.
 */
export const RENDERER_VERSION = 1;

export interface LogHeader {
	version: typeof LOG_VERSION;
	renderer: typeof RENDERER_VERSION;
	/** Canvas size in pixels. */
	width: number;
	height: number;
}

/** One pointer sample. */
export interface Point {
	/** Canvas pixel; may lie outside the canvas while the pointer is captured. */
	x: number;
	y: number;
	/** Milliseconds since the stroke's `t`. */
	t: number;
	/** `PointerEvent.pressure` scaled to 0..1023. Recorded only: it does not change the output. */
	pressure: number;
	/** `PointerEvent.tiltX` / `tiltY`, degrees in -90..90. */
	tiltX: number;
	tiltY: number;
	/** `PointerEvent.twist`, degrees in 0..359. */
	twist: number;
}

interface ActionBase {
	/** Milliseconds since the session started. */
	t: number;
}

interface StrokeBase extends ActionBase {
	type: "stroke";
	/** Id of the layer drawn on. */
	layer: number;
	/** Brush diameter in pixels. */
	size: number;
	/** `PointerEvent.pointerType`: "mouse", "pen", "touch", or another value the browser reports. */
	pointerType: string;
	points: Point[];
}

export interface BrushStroke extends StrokeBase {
	tool: "brush";
	/** Opaque colour, 0xRRGGBB. */
	color: number;
}

export interface EraserStroke extends StrokeBase {
	tool: "eraser";
}

export type StrokeAction = BrushStroke | EraserStroke;

/** Flood fill of the region of exactly matching pixels around (x, y) on one layer. */
export interface FillAction extends ActionBase {
	type: "fill";
	layer: number;
	x: number;
	y: number;
	/** Opaque colour, 0xRRGGBB. */
	color: number;
}

/** Inserts a new, empty layer at `index` in the stack (0 is the bottom). */
export interface AddLayerAction extends ActionBase {
	type: "addLayer";
	layer: number;
	index: number;
}

/** Records which layer the artist made active. Does not change any pixel. */
export interface SelectLayerAction extends ActionBase {
	type: "selectLayer";
	layer: number;
}

/** Moves a layer to `index` in the stack. */
export interface MoveLayerAction extends ActionBase {
	type: "moveLayer";
	layer: number;
	index: number;
}

export interface DeleteLayerAction extends ActionBase {
	type: "deleteLayer";
	layer: number;
}

/**
 * Marks where the session was picked up again after the page was reloaded or reopened. Does not change any pixel.
 * Its `t` counts the time the page was closed, so the gap stays visible in the log.
 */
export interface ResumeAction extends ActionBase {
	type: "resume";
}

export type Action =
	| StrokeAction
	| FillAction
	| AddLayerAction
	| SelectLayerAction
	| MoveLayerAction
	| DeleteLayerAction
	| ResumeAction;

export interface ProcessLog {
	header: LogHeader;
	actions: Action[];
}

/** A header of log version 1, before `renderer` was added. */
interface LogHeaderV1 {
	version: 1;
	width: number;
	height: number;
}

/**
 * Brings a stored log up to the current version, in place, and returns it. A version 1 log was drawn with renderer 1.
 * Any other version is left as it is, for the renderer to reject.
 */
export function upgradeLog(log: ProcessLog): ProcessLog {
	// Typed as the current version, but a stored log may be older.
	const header = log.header as LogHeader | LogHeaderV1;
	if (header.version === 1) {
		log.header = {
			version: LOG_VERSION,
			renderer: 1,
			width: header.width,
			height: header.height,
		};
	}
	return log;
}
