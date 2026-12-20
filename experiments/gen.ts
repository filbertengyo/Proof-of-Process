// Generates SYNTHETIC drawing sessions and commits them exactly as the Canvas would: the log is cut into checkpoints
// with the Canvas's own code (simulate + encodeHeader/encodeSlice + checkpointHash), and the chain head is computed
// as the contract does. Nothing here is human drawing: strokes are random curves with human-like timing.
//
//   node experiments/gen.ts OUT_DIR [SESSIONS] [LOGS_DIR]
//
// With LOGS_DIR, the sessions are the process logs (*.json) downloaded from the Canvas instead of generated ones.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { concat, type Hex, keccak256 } from "viem";
import {
	checkpointHash,
	encodeHeader,
	encodeSlice,
} from "../frontend/src/paint/checkpoint.ts";
import { simulate } from "../frontend/src/paint/checkpointSim.ts";
import type { Action, ProcessLog } from "../frontend/src/paint/log.ts";
import { LOG_VERSION, RENDERER_VERSION } from "../frontend/src/paint/log.ts";

const CHAIN_ID = 1337n;
const CONTRACT = "0x5FbDB2315678afecb367f032d93F642f64180aa3" as const;
const ARTISTS = [
	"0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
	"0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
	"0x90F79bf6EB2c4f870365E785982E1f101E93b906",
] as const;

function rng(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function gaussian(r: () => number): number {
	return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** One synthetic session: strokes with human-like sampling jitter, pressure noise and lognormal pauses. */
function makeLog(seed: number): ProcessLog {
	const r = rng(seed);
	const width = 640;
	const height = 480;
	const pen = r() < 0.7;
	const strokeCount = 40 + Math.floor(r() * 80);
	const actions: Action[] = [
		{ type: "addLayer", t: 0, layer: 1, index: 0 },
		{ type: "selectLayer", t: 0, layer: 1 },
	];
	let clock = 1000;
	let layers = 1;
	const resumeAt = r() < 0.3 ? Math.floor(strokeCount / 2) : -1;
	for (let s = 0; s < strokeCount; s++) {
		// Pause before the stroke: lognormal, median 2.5 s, now and then a long think.
		let pause = Math.exp(Math.log(2500) + 0.9 * gaussian(r));
		if (r() < 0.04) pause += 30_000 + r() * 60_000;
		pause = Math.min(Math.max(pause, 300), 120_000);
		clock += Math.round(pause);
		if (s === resumeAt) {
			clock += 60_000 + Math.round(r() * 120_000);
			actions.push({ type: "resume", t: clock });
			clock += 500;
		}
		if (s > 0 && s % 30 === 0 && layers < 4) {
			layers++;
			actions.push({ type: "addLayer", t: clock, layer: layers, index: layers - 1 });
			actions.push({ type: "selectLayer", t: clock, layer: layers });
			clock += 400;
		}
		if (s > 0 && s % 25 === 0) {
			actions.push({
				type: "fill",
				t: clock,
				layer: layers,
				x: Math.floor(r() * width),
				y: Math.floor(r() * height),
				color: Math.floor(r() * 0xffffff),
			});
			clock += 600;
		}
		const n = 20 + Math.floor(r() * 60);
		let x = r() * width;
		let y = r() * height;
		let vx = (r() - 0.5) * 6;
		let vy = (r() - 0.5) * 6;
		let t = 0;
		let pressure = 300 + r() * 400;
		const points = [];
		for (let i = 0; i < n; i++) {
			vx += (r() - 0.5) * 1.6;
			vy += (r() - 0.5) * 1.6;
			x = Math.min(width - 1, Math.max(0, x + vx));
			y = Math.min(height - 1, Math.max(0, y + vy));
			pressure = Math.min(1023, Math.max(20, pressure + gaussian(r) * 40));
			points.push({
				x: Math.round(x),
				y: Math.round(y),
				t: Math.round(t),
				pressure: pen ? Math.round(pressure) : 512,
				tiltX: pen ? Math.round(gaussian(r) * 8) : 0,
				tiltY: pen ? Math.round(gaussian(r) * 8) : 0,
				twist: 0,
			});
			t += Math.max(1, 8.3 + gaussian(r) * 2.2);
		}
		actions.push({
			type: "stroke",
			t: clock,
			layer: layers,
			tool: "brush",
			color: Math.floor(r() * 0xffffff),
			size: 2 + Math.floor(r() * 10),
			pointerType: pen ? "pen" : "mouse",
			points,
		});
		clock += Math.round(t);
	}
	return {
		header: { version: LOG_VERSION, renderer: RENDERER_VERSION, width, height },
		actions,
	};
}

const out = process.argv[2];
const logsDir = process.argv[4];
const realLogs = logsDir
	? readdirSync(logsDir)
			.filter((f) => f.endsWith(".json"))
			.sort()
			.map((f) => JSON.parse(readFileSync(join(logsDir, f), "utf8")) as ProcessLog)
	: [];
const count = logsDir ? realLogs.length : Number(process.argv[3] ?? 10);
if (!out) throw new Error("usage: node gen.ts OUT_DIR [SESSIONS]");
mkdirSync(out, { recursive: true });

const summary = [];
for (let i = 0; i < count; i++) {
	const log = logsDir ? realLogs[i] : makeLog(1000 + i);
	const target = 5 + (i % 6); // 5..10 checkpoints
	const perCheckpoint = Math.ceil(log.actions.length / target);
	const sim = simulate(log, { kind: "actions", count: perCheckpoint });
	const dir = join(out, `s${String(i).padStart(2, "0")}`);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "log.json"), JSON.stringify(log));

	const domain = {
		chainId: CHAIN_ID,
		contract: CONTRACT,
		sessionId: BigInt(i + 1),
		artist: ARTISTS[i % ARTISTS.length],
	};
	const hashes: Hex[] = [];
	const heads: Hex[] = [];
	let head: Hex = `0x${"00".repeat(32)}`;
	sim.checkpoints.forEach((cp, index) => {
		const headerBytes = encodeHeader(log.header);
		const sliceBytes = encodeSlice(
			log.actions.slice(cp.firstAction, cp.firstAction + cp.actionCount),
		);
		const h = checkpointHash(
			domain,
			index,
			cp.firstAction,
			cp.actionCount,
			headerBytes,
			sliceBytes,
		);
		hashes.push(h);
		head = keccak256(concat([head, h]));
		heads.push(head);
		mkdirSync(join(dir, String(index)), { recursive: true });
		writeFileSync(join(dir, String(index), "header.json"), headerBytes);
		writeFileSync(join(dir, String(index), "slice.json"), sliceBytes);
	});
	writeFileSync(
		join(dir, "commit.json"),
		JSON.stringify({
			chainId: Number(CHAIN_ID),
			contract: CONTRACT,
			sessionId: i + 1,
			artist: domain.artist,
			count: hashes.length,
			hashes,
			heads,
			chainHead: head,
			filesCid: keccak256(`0x${(i + 1).toString(16).padStart(2, "0")}`),
		}),
	);
	summary.push({
		session: i,
		actions: log.actions.length,
		checkpoints: hashes.length,
		strokes: log.actions.filter((a) => a.type === "stroke").length,
		durationMs: sim.end,
	});
}
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
