// Compares checkpoint rules on recorded sessions. See frontend/README.md, "Checkpoint frequency".
//
//   npm run checkpoint-sim -- [--rule SPEC]... [--per-log] [--json] process-log.json...

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import {
	type CheckpointPolicy,
	formatPolicy,
	parsePolicy,
} from "../src/paint/checkpointPolicy.ts";
import {
	CONFIRMATION_DELAYS_MS,
	type PolicyMetrics,
	policyMetrics,
	type SessionStats,
	type Stats,
	sessionStats,
	simulate,
} from "../src/paint/checkpointSim.ts";
import { type ProcessLog, upgradeLog } from "../src/paint/log.ts";

const DEFAULT_RULES = [
	"actions:10",
	"actions:50",
	"interval:10s",
	"interval:30s",
	"idle:2s",
	"idle:5s",
	"hybrid:2s/30s",
	"hybrid:5s/60s",
];

const USAGE = `usage: npm run checkpoint-sim -- [--rule SPEC]... [--per-log] [--json] process-log.json...

  --rule SPEC   a rule to compare, repeatable: actions:N, interval:T, idle:T or hybrid:IDLE/MAX,
                with T in ms, s or m (e.g. hybrid:2s/30s). Default: ${DEFAULT_RULES.join(" ")}
  --per-log     also report each log on its own
  --json        print JSON instead of tables`;

function main(): void {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			rule: { type: "string", multiple: true },
			"per-log": { type: "boolean" },
			json: { type: "boolean" },
			help: { type: "boolean", short: "h" },
		},
	});
	if (values.help || positionals.length === 0) {
		console.error(USAGE);
		process.exit(values.help ? 0 : 2);
	}
	const policies = (values.rule ?? DEFAULT_RULES).map(parsePolicy);
	const logs = positionals.map((path) => ({
		name: basename(path),
		log: readLog(path),
	}));

	const groups = [{ name: "all logs", logs: logs.map((l) => l.log) }];
	if (values["per-log"]) {
		for (const l of logs) groups.push({ name: l.name, logs: [l.log] });
	}
	const report = groups.map((g) => ({
		name: g.name,
		sessions: sessionStats(g.logs),
		rules: policies.map((policy) => ({
			rule: formatPolicy(policy),
			metrics: run(g.logs, policy),
		})),
	}));

	if (values.json) {
		console.log(JSON.stringify(report, null, 2));
		return;
	}
	for (const g of report) {
		console.log(`== ${g.name}\n`);
		console.log(formatSessions(g.sessions));
		console.log();
		console.log(formatRules(g.rules));
		console.log();
	}
	console.log(
		"Gas is estimated from the measured cost per checkpoint. Uncommitted times run to when a checkpoint is made, not\n" +
			"to when it is confirmed. The session is taken to end right after its last action.",
	);
}

function readLog(path: string): ProcessLog {
	const log = JSON.parse(readFileSync(path, "utf8")) as ProcessLog;
	if (!log?.header || !Array.isArray(log.actions)) {
		throw new Error(`${path} is not a process log`);
	}
	return upgradeLog(log);
}

function run(logs: ProcessLog[], policy: CheckpointPolicy): PolicyMetrics {
	return policyMetrics(logs.map((log) => ({ log, sim: simulate(log, policy) })));
}

const sec = (ms: number) => (ms / 1000).toFixed(1);
const spread = (s: Stats, f: (v: number) => string) =>
	`${f(s.p50)} / ${f(s.p95)} / ${f(s.max)}`;

function formatSessions(s: SessionStats): string {
	const types = Object.entries(s.byType)
		.map(([t, n]) => `${t} ${n}`)
		.join(", ");
	return [
		`sessions ${s.sessions}, actions ${s.actions} (${types}), resumes ${s.resumes}`,
		`duration s (p50 / p95 / max):       ${spread(s.durationMs, sec)}`,
		`stroke length s:                    ${spread(s.strokeMs, sec)}`,
		`points per stroke:                  ${spread(s.pointsPerStroke, String)}`,
		`pause between actions s:            ${spread(s.pauseMs, sec)}`,
	].join("\n");
}

function formatRules(
	rules: { rule: string; metrics: PolicyMetrics }[],
): string {
	const head = [
		"rule",
		"ckpts",
		"gas",
		"gas/min",
		"slice B p50/max",
		"total KB",
		"actions/ckpt",
		"uncommitted s p50/p95/max",
		"in stroke",
		...CONFIRMATION_DELAYS_MS.map((d) => `gap<${d / 1000}s`),
	];
	const rows = rules.map(({ rule, metrics: m }) => [
		rule,
		String(m.checkpoints),
		m.gas.toLocaleString("en-US"),
		Math.round(m.gasPerMinute).toLocaleString("en-US"),
		`${m.sliceBytes.p50} / ${m.sliceBytes.max}`,
		(m.totalBytes / 1024).toFixed(1),
		m.actionsPerCheckpoint.mean.toFixed(1),
		spread(m.uncommittedMs, sec),
		String(m.duringStroke),
		...m.sooner.map(String),
	]);
	const widths = head.map((h, i) =>
		Math.max(h.length, ...rows.map((r) => r[i].length)),
	);
	const line = (cells: string[]) =>
		cells
			.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i])))
			.join("  ");
	return [line(head), ...rows.map(line)].join("\n");
}

main();
