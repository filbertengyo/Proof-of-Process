import { useCallback, useEffect, useRef, useState } from "react";
import { nextLayerId, PaintDocument } from "./document.ts";
import {
	type Action,
	LOG_VERSION,
	type Point,
	type ProcessLog,
	type StrokeAction,
} from "./log.ts";

export const CANVAS_WIDTH = 640;
export const CANVAS_HEIGHT = 480;

type Tool = "brush" | "eraser" | "fill";

const TOOLS: { tool: Tool; label: string }[] = [
	{ tool: "brush", label: "Brush" },
	{ tool: "eraser", label: "Eraser" },
	{ tool: "fill", label: "Fill" },
];

interface Session {
	/** `performance.now()` when the session started; action times are relative to it. */
	origin: number;
	log: ProcessLog;
	doc: PaintDocument;
}

interface LiveStroke {
	pointerId: number;
	/** `timeStamp` of the pointerdown; point times are relative to it. */
	start: number;
	rect: DOMRect;
	action: StrokeAction;
}

function newSession(): Session {
	const origin = performance.now();
	const log: ProcessLog = {
		header: {
			version: LOG_VERSION,
			width: CANVAS_WIDTH,
			height: CANVAS_HEIGHT,
		},
		actions: [],
	};
	const doc = new PaintDocument(log.header);
	const session = { origin, log, doc };
	record(session, { type: "addLayer", t: 0, layer: 1, index: 0 });
	record(session, { type: "selectLayer", t: 0, layer: 1 });
	return session;
}

function record(session: Session, action: Action): void {
	session.doc.apply(action);
	session.log.actions.push(action);
}

function toPoint(ev: PointerEvent, rect: DOMRect, start: number): Point {
	return {
		x: Math.floor(((ev.clientX - rect.left) * CANVAS_WIDTH) / rect.width),
		y: Math.floor(((ev.clientY - rect.top) * CANVAS_HEIGHT) / rect.height),
		t: Math.round(ev.timeStamp - start),
		pressure: clampInt(ev.pressure * 1023, 0, 1023),
		tiltX: clampInt(ev.tiltX ?? 0, -90, 90),
		tiltY: clampInt(ev.tiltY ?? 0, -90, 90),
		twist: clampInt(ev.twist ?? 0, 0, 359),
	};
}

function clampInt(v: number, min: number, max: number): number {
	const r = Math.round(Number.isFinite(v) ? v : 0);
	return r < min ? min : r > max ? max : r;
}

function hexToColor(hex: string): number {
	return Number.parseInt(hex.slice(1), 16);
}

export function PaintCanvas() {
	const sessionRef = useRef<Session | null>(null);
	if (!sessionRef.current) sessionRef.current = newSession();
	const session = sessionRef.current;

	const canvasRef = useRef<HTMLCanvasElement>(null);
	const strokeRef = useRef<LiveStroke | null>(null);
	const frameRef = useRef(0);

	const [tool, setTool] = useState<Tool>("brush");
	const [color, setColor] = useState("#1f2937");
	const [size, setSize] = useState(6);
	// Bumped after every action, so the layer panel and counters re-render from the document.
	const [, setRevision] = useState(0);
	const changed = () => setRevision((r) => r + 1);

	const redraw = useCallback(() => {
		if (frameRef.current) return;
		frameRef.current = requestAnimationFrame(() => {
			frameRef.current = 0;
			const ctx = canvasRef.current?.getContext("2d");
			if (!ctx) return;
			const image = ctx.createImageData(CANVAS_WIDTH, CANVAS_HEIGHT);
			session.doc.composite(image.data);
			ctx.putImageData(image, 0, 0);
		});
	}, [session]);

	useEffect(() => {
		redraw();
		return () => cancelAnimationFrame(frameRef.current);
	}, [redraw]);

	const act = (action: Action) => {
		record(session, action);
		redraw();
		changed();
	};
	const now = () => Math.round(performance.now() - session.origin);

	const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (e.button !== 0 || strokeRef.current) return;
		const layer = session.doc.activeLayer;
		if (!layer) return;
		const ev = e.nativeEvent;
		const rect = e.currentTarget.getBoundingClientRect();
		const t = Math.round(ev.timeStamp - session.origin);

		if (tool === "fill") {
			const p = toPoint(ev, rect, ev.timeStamp);
			if (p.x < 0 || p.y < 0 || p.x >= CANVAS_WIDTH || p.y >= CANVAS_HEIGHT)
				return;
			act({ type: "fill", t, layer, x: p.x, y: p.y, color: hexToColor(color) });
			return;
		}

		e.currentTarget.setPointerCapture(e.pointerId);
		const base = {
			type: "stroke",
			t,
			layer,
			size,
			pointerType: ev.pointerType,
		} as const;
		const action: StrokeAction =
			tool === "brush"
				? { ...base, tool: "brush", color: hexToColor(color), points: [] }
				: { ...base, tool: "eraser", points: [] };
		strokeRef.current = {
			pointerId: e.pointerId,
			start: ev.timeStamp,
			rect,
			action,
		};
		session.doc.beginStroke(action);
		session.log.actions.push(action);
		addPoint(toPoint(ev, rect, ev.timeStamp));
		changed();
	};

	const addPoint = (p: Point) => {
		const s = strokeRef.current;
		if (!s) return;
		s.action.points.push(p);
		session.doc.strokeTo(p);
		redraw();
	};

	const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const s = strokeRef.current;
		if (!s || e.pointerId !== s.pointerId) return;
		// The browser merges the samples between frames into one event; take every one of them.
		const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
		for (const ev of coalesced.length > 0 ? coalesced : [e.nativeEvent]) {
			addPoint(toPoint(ev, s.rect, s.start));
		}
	};

	const onPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const s = strokeRef.current;
		if (!s || e.pointerId !== s.pointerId) return;
		strokeRef.current = null;
		session.doc.endStroke();
		changed();
	};

	const layers = [...session.doc.layers].reverse(); // top first, as paint programs list them
	const active = session.doc.activeLayer;
	const activeIndex = session.doc.layers.findIndex((l) => l.id === active);
	const busy = strokeRef.current !== null;

	const addLayer = () => {
		const id = nextLayerId(session.doc);
		const t = now();
		act({ type: "addLayer", t, layer: id, index: activeIndex + 1 });
		act({ type: "selectLayer", t, layer: id });
	};
	const moveLayer = (delta: number) =>
		act({
			type: "moveLayer",
			t: now(),
			layer: active,
			index: activeIndex + delta,
		});
	const deleteLayer = () => {
		const t = now();
		const stack = session.doc.layers;
		const next = stack[activeIndex + 1] ?? stack[activeIndex - 1];
		act({ type: "deleteLayer", t, layer: active });
		act({ type: "selectLayer", t, layer: next.id });
	};

	const exportLog = () =>
		download(
			new Blob([JSON.stringify(session.log)], { type: "application/json" }),
			"process-log.json",
		);

	// The PNG is for people, not for verification: browsers compress PNGs differently, so its bytes
	// are not reproducible. The log and the raw layer buffers are what get hashed.
	const exportImage = () => {
		const canvas = document.createElement("canvas");
		canvas.width = CANVAS_WIDTH;
		canvas.height = CANVAS_HEIGHT;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const image = ctx.createImageData(CANVAS_WIDTH, CANVAS_HEIGHT);
		session.doc.composite(image.data);
		ctx.putImageData(image, 0, 0);
		canvas.toBlob((blob) => blob && download(blob, "artwork.png"), "image/png");
	};

	const toolLabel = TOOLS.find((t) => t.tool === tool)?.label;

	return (
		<div className="flex h-screen flex-col bg-gray-100 text-gray-900">
			<header className="flex items-center gap-4 border-b border-gray-300 bg-white px-4 py-2">
				<h1 className="text-sm font-semibold">Canvas</h1>
				<span className="text-xs text-gray-500 tabular-nums">
					{CANVAS_WIDTH} × {CANVAS_HEIGHT}
				</span>
				<div className="ml-auto flex gap-2">
					<button
						type="button"
						className={`${button} ${unselected}`}
						disabled={busy}
						onClick={exportImage}
					>
						Export image
					</button>
					<button
						type="button"
						className={`${button} ${unselected}`}
						disabled={busy}
						onClick={exportLog}
					>
						Export log
					</button>
				</div>
			</header>

			<div className="flex min-h-0 flex-1">
				<aside className="flex w-52 shrink-0 flex-col border-r border-gray-300 bg-white">
					<Panel title="Tools">
						<div className="flex flex-col gap-1">
							{TOOLS.map(({ tool: t, label }) => (
								<button
									key={t}
									type="button"
									aria-pressed={tool === t}
									className={`${button} text-left ${tool === t ? selected : unselected}`}
									onClick={() => setTool(t)}
								>
									{label}
								</button>
							))}
						</div>
					</Panel>
					<Panel title="Colour">
						<label className="flex items-center gap-2 text-sm">
							<input
								type="color"
								className="h-8 w-10 cursor-pointer rounded border border-gray-300"
								value={color}
								onChange={(e) => setColor(e.target.value)}
							/>
							<span className="font-mono text-xs uppercase">{color}</span>
						</label>
					</Panel>
					<Panel title="Size">
						<label className="flex items-center gap-2 text-sm">
							<input
								type="range"
								className="min-w-0 flex-1"
								min={1}
								max={64}
								value={size}
								onChange={(e) => setSize(Number(e.target.value))}
							/>
							<span className="w-10 text-right text-xs tabular-nums">
								{size} px
							</span>
						</label>
					</Panel>
				</aside>

				<main className="min-w-0 flex-1 p-6">
					<div className="grid h-full w-full place-items-center [container-type:size]">
						<canvas
							ref={canvasRef}
							width={CANVAS_WIDTH}
							height={CANVAS_HEIGHT}
							// Largest size that fits the workspace at the canvas's aspect ratio.
							style={{
								width: `min(100cqw, calc(100cqh * ${CANVAS_WIDTH} / ${CANVAS_HEIGHT}))`,
							}}
							className="cursor-crosshair bg-white shadow-md ring-1 ring-gray-300 [image-rendering:pixelated] [touch-action:none]"
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerEnd}
							onPointerCancel={onPointerEnd}
						/>
					</div>
				</main>

				<aside className="flex w-56 shrink-0 flex-col border-l border-gray-300 bg-white">
					<Panel
						title="Layers"
						actions={
							<>
								<IconButton
									title="Add layer"
									disabled={busy}
									onClick={addLayer}
								>
									+
								</IconButton>
								<IconButton
									title="Move up"
									disabled={
										busy || activeIndex >= session.doc.layers.length - 1
									}
									onClick={() => moveLayer(1)}
								>
									↑
								</IconButton>
								<IconButton
									title="Move down"
									disabled={busy || activeIndex <= 0}
									onClick={() => moveLayer(-1)}
								>
									↓
								</IconButton>
								<IconButton
									title="Delete layer"
									disabled={busy || session.doc.layers.length <= 1}
									onClick={deleteLayer}
								>
									✕
								</IconButton>
							</>
						}
					>
						<ul className="flex flex-col gap-1">
							{layers.map((l) => (
								<li key={l.id}>
									<button
										type="button"
										aria-pressed={l.id === active}
										className={`${button} w-full text-left ${l.id === active ? selected : unselected}`}
										disabled={busy}
										onClick={() =>
											l.id !== active &&
											act({ type: "selectLayer", t: now(), layer: l.id })
										}
									>
										Layer {l.id}
									</button>
								</li>
							))}
						</ul>
					</Panel>
				</aside>
			</div>

			<footer className="flex gap-4 border-t border-gray-300 bg-white px-4 py-1 text-xs text-gray-500 tabular-nums">
				<span>{toolLabel}</span>
				{tool !== "fill" && <span>{size} px</span>}
				<span>Layer {active}</span>
				<span className="ml-auto">
					{session.log.actions.length} actions recorded
				</span>
			</footer>
		</div>
	);
}

const button = "rounded border px-3 py-1 text-sm disabled:opacity-40";
const selected = "border-gray-900 bg-gray-900 text-white";
const unselected = "border-gray-300 bg-white hover:bg-gray-100";

function Panel({
	title,
	actions,
	children,
}: {
	title: string;
	actions?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<section className="border-b border-gray-200 last:border-b-0">
			<div className="flex items-center justify-between px-3 pt-3 pb-2">
				<h2 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
					{title}
				</h2>
				{actions && <div className="flex gap-1">{actions}</div>}
			</div>
			<div className="px-3 pb-3">{children}</div>
		</section>
	);
}

function IconButton(props: {
	title: string;
	disabled: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			title={props.title}
			aria-label={props.title}
			disabled={props.disabled}
			onClick={props.onClick}
			className="grid size-6 place-items-center rounded border border-gray-300 bg-white text-xs hover:bg-gray-100 disabled:opacity-40"
		>
			{props.children}
		</button>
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
