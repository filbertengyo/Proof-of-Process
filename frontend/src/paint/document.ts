// Deterministic renderer for the process log.
//
// All drawing is integer arithmetic on our own RGBA buffers, never the browser's canvas API, so the
// same log gives the same bytes in every browser and in Node. Pixels are either fully transparent
// (0, 0, 0, 0) or fully opaque, which keeps compositing exact.
//
// Strokes are drawn incrementally (beginStroke, strokeTo, endStroke) both live and on replay, so the
// live canvas and a replay run exactly the same code.

import {
	type Action,
	LOG_VERSION,
	type LogHeader,
	type Point,
	type ProcessLog,
	RENDERER_VERSION,
	type StrokeAction,
} from "./log.ts";

export const MAX_DIMENSION = 4096;
export const MAX_BRUSH_SIZE = 128;

export interface Layer {
	id: number;
	/** RGBA, row-major, width * height * 4 bytes. */
	pixels: Uint8ClampedArray;
}

interface ActiveStroke {
	layer: Layer;
	size: number;
	rgba: readonly [number, number, number, number];
	lastX: number;
	lastY: number;
	started: boolean;
}

const TRANSPARENT = [0, 0, 0, 0] as const;

export class PaintDocument {
	readonly width: number;
	readonly height: number;
	/** Bottom to top. */
	readonly layers: Layer[] = [];
	/** Id of the layer last selected, or 0 when none is. */
	activeLayer = 0;
	private stroke: ActiveStroke | null = null;

	constructor(header: LogHeader) {
		if (header.version !== LOG_VERSION) {
			throw new Error(`unsupported log version ${header.version}`);
		}
		if (header.renderer !== RENDERER_VERSION) {
			throw new Error(`unsupported renderer version ${header.renderer}`);
		}
		checkInt("width", header.width, 1, MAX_DIMENSION);
		checkInt("height", header.height, 1, MAX_DIMENSION);
		this.width = header.width;
		this.height = header.height;
	}

	static replay(log: ProcessLog): PaintDocument {
		const doc = new PaintDocument(log.header);
		for (const action of log.actions) doc.apply(action);
		return doc;
	}

	layer(id: number): Layer {
		const layer = this.layers.find((l) => l.id === id);
		if (!layer) throw new Error(`no layer ${id}`);
		return layer;
	}

	apply(action: Action): void {
		checkInt("t", action.t);
		switch (action.type) {
			case "stroke":
				this.beginStroke(action);
				for (const p of action.points) this.strokeTo(p);
				this.endStroke();
				return;
			case "fill":
				this.fill(action.layer, action.x, action.y, action.color);
				return;
			case "addLayer":
				this.addLayer(action.layer, action.index);
				return;
			case "selectLayer":
				this.layer(action.layer);
				this.activeLayer = action.layer;
				return;
			case "moveLayer":
				this.moveLayer(action.layer, action.index);
				return;
			case "deleteLayer":
				this.deleteLayer(action.layer);
				return;
			case "resume":
				return;
			default:
				throw new Error(
					`unknown action type ${(action as { type: unknown }).type}`,
				);
		}
	}

	/** Whether a stroke has been begun and not yet ended. */
	get stroking(): boolean {
		return this.stroke !== null;
	}

	/** Starts a stroke. Its points are passed to strokeTo, not read from `stroke.points`. */
	beginStroke(stroke: StrokeAction): void {
		if (this.stroke) throw new Error("a stroke is already in progress");
		checkInt("t", stroke.t);
		checkInt("size", stroke.size, 1, MAX_BRUSH_SIZE);
		if (typeof stroke.pointerType !== "string") {
			throw new Error("pointerType must be a string");
		}
		let rgba: readonly [number, number, number, number];
		if (stroke.tool === "brush") {
			rgba = opaque(stroke.color);
		} else if (stroke.tool === "eraser") {
			rgba = TRANSPARENT;
		} else {
			throw new Error(
				`unknown tool ${(stroke as { tool: unknown }).tool as string}`,
			);
		}
		this.stroke = {
			layer: this.layer(stroke.layer),
			size: stroke.size,
			rgba,
			lastX: 0,
			lastY: 0,
			started: false,
		};
	}

	strokeTo(p: Point): void {
		const s = this.stroke;
		if (!s) throw new Error("no stroke in progress");
		checkPoint(p);
		// Clamp so a far-off point cannot make the line walk below arbitrarily long.
		const x = clamp(p.x, -s.size, this.width + s.size);
		const y = clamp(p.y, -s.size, this.height + s.size);
		if (!s.started) {
			s.started = true;
			this.stamp(s, x, y);
		} else {
			this.line(s, s.lastX, s.lastY, x, y);
		}
		s.lastX = x;
		s.lastY = y;
	}

	endStroke(): void {
		if (!this.stroke) throw new Error("no stroke in progress");
		this.stroke = null;
	}

	/** True if no layer has a single visible pixel, so the composite is plain white. */
	isBlank(): boolean {
		return this.layers.every(({ pixels }) => {
			for (let i = 3; i < pixels.length; i += 4) {
				if (pixels[i] !== 0) return false;
			}
			return true;
		});
	}

	/** Writes the visible image, all layers over a white background, into `out` (RGBA, opaque). */
	composite(
		out = new Uint8ClampedArray(this.width * this.height * 4),
	): Uint8ClampedArray {
		out.fill(255);
		for (const { pixels } of this.layers) {
			for (let i = 0; i < pixels.length; i += 4) {
				if (pixels[i + 3] !== 0) {
					out[i] = pixels[i];
					out[i + 1] = pixels[i + 1];
					out[i + 2] = pixels[i + 2];
				}
			}
		}
		return out;
	}

	private addLayer(id: number, index: number): void {
		checkInt("layer", id, 1);
		checkInt("index", index, 0, this.layers.length);
		if (this.layers.some((l) => l.id === id)) {
			throw new Error(`layer ${id} already exists`);
		}
		this.layers.splice(index, 0, {
			id,
			pixels: new Uint8ClampedArray(this.width * this.height * 4),
		});
	}

	private moveLayer(id: number, index: number): void {
		checkInt("index", index, 0, this.layers.length - 1);
		const layer = this.layer(id);
		this.layers.splice(this.layers.indexOf(layer), 1);
		this.layers.splice(index, 0, layer);
	}

	private deleteLayer(id: number): void {
		if (this.stroke?.layer.id === id) {
			throw new Error("cannot delete the layer being drawn on");
		}
		const layer = this.layer(id);
		this.layers.splice(this.layers.indexOf(layer), 1);
		if (this.activeLayer === id) this.activeLayer = 0;
	}

	private stamp(s: ActiveStroke, cx: number, cy: number): void {
		const { width, height } = this;
		const px = s.layer.pixels;
		const [r, g, b, a] = s.rgba;
		for (const [dy, dx0, dx1] of disc(s.size)) {
			const y = cy + dy;
			if (y < 0 || y >= height) continue;
			const x0 = Math.max(0, cx + dx0);
			const x1 = Math.min(width - 1, cx + dx1);
			for (
				let i = (y * width + x0) * 4, end = (y * width + x1) * 4;
				i <= end;
				i += 4
			) {
				px[i] = r;
				px[i + 1] = g;
				px[i + 2] = b;
				px[i + 3] = a;
			}
		}
	}

	/** Bresenham from (x0, y0), already stamped, to (x1, y1), stamping every step. */
	private line(
		s: ActiveStroke,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
	): void {
		const dx = Math.abs(x1 - x0);
		const dy = -Math.abs(y1 - y0);
		const sx = x0 < x1 ? 1 : -1;
		const sy = y0 < y1 ? 1 : -1;
		let err = dx + dy;
		let x = x0;
		let y = y0;
		while (x !== x1 || y !== y1) {
			const e2 = 2 * err;
			if (e2 >= dy) {
				err += dy;
				x += sx;
			}
			if (e2 <= dx) {
				err += dx;
				y += sy;
			}
			this.stamp(s, x, y);
		}
	}

	/** Scanline flood fill of the 4-connected region whose pixels match (x, y) exactly. */
	private fill(layerId: number, x: number, y: number, color: number): void {
		const layer = this.layer(layerId);
		checkInt("x", x, 0, this.width - 1);
		checkInt("y", y, 0, this.height - 1);
		const [r, g, b, a] = opaque(color);
		const { width, height } = this;
		const px = layer.pixels;

		const start = (y * width + x) * 4;
		const tr = px[start];
		const tg = px[start + 1];
		const tb = px[start + 2];
		const ta = px[start + 3];
		if (tr === r && tg === g && tb === b && ta === a) return;
		const matches = (i: number) =>
			px[i] === tr && px[i + 1] === tg && px[i + 2] === tb && px[i + 3] === ta;

		const stack = [x, y];
		while (stack.length > 0) {
			const sy = stack.pop() as number;
			const sx = stack.pop() as number;
			const row = sy * width;
			if (!matches((row + sx) * 4)) continue;
			let lx = sx;
			while (lx > 0 && matches((row + lx - 1) * 4)) lx--;
			let rx = sx;
			while (rx < width - 1 && matches((row + rx + 1) * 4)) rx++;
			for (let i = (row + lx) * 4; i <= (row + rx) * 4; i += 4) {
				px[i] = r;
				px[i + 1] = g;
				px[i + 2] = b;
				px[i + 3] = a;
			}
			for (const ny of [sy - 1, sy + 1]) {
				if (ny < 0 || ny >= height) continue;
				let inRun = false;
				for (let nx = lx; nx <= rx; nx++) {
					const m = matches((ny * width + nx) * 4);
					if (m && !inRun) stack.push(nx, ny);
					inRun = m;
				}
			}
		}
	}
}

/** Allocates the next unused layer id. */
export function nextLayerId(doc: PaintDocument): number {
	return doc.layers.reduce((max, l) => Math.max(max, l.id), 0) + 1;
}

const discCache = new Map<number, [number, number, number][]>();

/**
 * Rows of a disc of diameter `size`, as [dy, dx0, dx1] offsets from the stamp point. A pixel is in
 * the disc when its centre lies within size / 2 of the disc's centre, which is the stamp pixel's
 * centre for odd sizes and its top-left corner for even ones. Doubled coordinates keep it integral.
 */
function disc(size: number): [number, number, number][] {
	let rows = discCache.get(size);
	if (rows) return rows;
	rows = [];
	const o = size % 2 === 0 ? 1 : 0;
	const limit = size * size;
	const reach = Math.ceil(size / 2);
	for (let dy = -reach; dy <= reach; dy++) {
		const vy = 2 * dy + o;
		let dx0 = Number.POSITIVE_INFINITY;
		let dx1 = Number.NEGATIVE_INFINITY;
		for (let dx = -reach; dx <= reach; dx++) {
			const vx = 2 * dx + o;
			if (vx * vx + vy * vy <= limit) {
				dx0 = Math.min(dx0, dx);
				dx1 = Math.max(dx1, dx);
			}
		}
		if (dx0 <= dx1) rows.push([dy, dx0, dx1]);
	}
	discCache.set(size, rows);
	return rows;
}

function opaque(color: number): readonly [number, number, number, number] {
	checkInt("color", color, 0, 0xffffff);
	return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff, 255];
}

function checkPoint(p: Point): void {
	checkInt("x", p.x);
	checkInt("y", p.y);
	checkInt("t", p.t);
	checkInt("pressure", p.pressure, 0, 1023);
	checkInt("tiltX", p.tiltX, -90, 90);
	checkInt("tiltY", p.tiltY, -90, 90);
	checkInt("twist", p.twist, 0, 359);
}

function checkInt(
	name: string,
	v: number,
	min = Number.MIN_SAFE_INTEGER,
	max = Number.MAX_SAFE_INTEGER,
): void {
	if (!Number.isInteger(v) || v < min || v > max) {
		throw new Error(`${name} must be an integer in ${min}..${max}, got ${v}`);
	}
}

function clamp(v: number, min: number, max: number): number {
	return v < min ? min : v > max ? max : v;
}
