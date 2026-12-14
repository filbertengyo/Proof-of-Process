// Settings for a new session, shown before it is opened. For now only the checkpoint rule, so different rules can be
// tried by hand (see frontend/README.md, "Checkpoint frequency"). The last rule chosen is remembered in this browser.

import { type FormEvent, useId, useState } from "react";
import {
	type CheckpointPolicy,
	type CheckpointPolicyKind,
	checkPolicy,
	DEFAULT_POLICY,
	describePolicy,
	formatPolicy,
	parsePolicy,
} from "#/paint/checkpointPolicy.ts";

const STORAGE_KEY = "proof-of-process.checkpointPolicy";

const KINDS: { kind: CheckpointPolicyKind; label: string }[] = [
	{ kind: "hybrid", label: "After a pause, or at most every…" },
	{ kind: "idle", label: "After a pause" },
	{ kind: "interval", label: "Every fixed time" },
	{ kind: "actions", label: "Every N actions" },
];

/** The form's fields, as typed. Times are in seconds. */
interface Fields {
	kind: CheckpointPolicyKind;
	count: string;
	intervalS: string;
	idleS: string;
	maxS: string;
}

function toFields(p: CheckpointPolicy): Fields {
	const s = (ms: number) => String(ms / 1000);
	return {
		kind: p.kind,
		count: p.kind === "actions" ? String(p.count) : "20",
		intervalS: p.kind === "interval" ? s(p.ms) : "30",
		idleS:
			p.kind === "idle" ? s(p.ms) : p.kind === "hybrid" ? s(p.idleMs) : "2",
		maxS: p.kind === "hybrid" ? s(p.maxMs) : "30",
	};
}

/** The rule the fields describe, or null if a field isn't a positive number. */
function toPolicy(f: Fields): CheckpointPolicy | null {
	const ms = (s: string) => Math.round(Number(s) * 1000);
	const policy: CheckpointPolicy =
		f.kind === "actions"
			? { kind: "actions", count: Number(f.count) }
			: f.kind === "interval"
				? { kind: "interval", ms: ms(f.intervalS) }
				: f.kind === "idle"
					? { kind: "idle", ms: ms(f.idleS) }
					: { kind: "hybrid", idleMs: ms(f.idleS), maxMs: ms(f.maxS) };
	try {
		return checkPolicy(policy);
	} catch {
		return null;
	}
}

function remembered(): CheckpointPolicy {
	try {
		const spec = localStorage.getItem(STORAGE_KEY);
		return spec ? parsePolicy(spec) : DEFAULT_POLICY;
	} catch {
		return DEFAULT_POLICY;
	}
}

export function NewSessionForm({
	error,
	onStart,
	onCancel,
}: {
	/** Why the last attempt to start a session failed, if it did. */
	error?: string | null;
	onStart: (policy: CheckpointPolicy) => void;
	onCancel: () => void;
}) {
	const [fields, setFields] = useState(() => toFields(remembered()));
	const policy = toPolicy(fields);
	const set = (patch: Partial<Fields>) =>
		setFields((f) => ({ ...f, ...patch }));
	const id = useId();

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (!policy) return;
		try {
			localStorage.setItem(STORAGE_KEY, formatPolicy(policy));
		} catch {
			// Only a convenience; the session still starts.
		}
		onStart(policy);
	};

	const number = (
		label: string,
		value: string,
		onChange: (v: string) => void,
		unit: string,
		step: string,
	) => (
		<label className="flex items-center justify-between gap-3 text-sm">
			{label}
			<span className="flex items-center gap-1">
				<input
					type="number"
					min={step}
					step={step}
					required
					className="w-20 rounded border border-gray-300 px-2 py-1 text-right tabular-nums"
					value={value}
					onChange={(e) => onChange(e.target.value)}
				/>
				<span className="w-14 text-xs text-gray-500">{unit}</span>
			</span>
		</label>
	);

	return (
		<main className="grid h-screen place-items-center bg-gray-100 text-gray-900">
			<form
				onSubmit={submit}
				className="flex w-96 flex-col gap-4 rounded border border-gray-300 bg-white p-6"
			>
				<h1 className="text-lg font-semibold">New session</h1>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-2 text-sm font-medium">
						When to make a checkpoint
					</legend>
					{KINDS.map(({ kind, label }) => (
						<label key={kind} className="flex items-center gap-2 text-sm">
							<input
								type="radio"
								name={`${id}-kind`}
								checked={fields.kind === kind}
								onChange={() => set({ kind })}
							/>
							{label}
						</label>
					))}
				</fieldset>
				<div className="flex flex-col gap-2 border-t border-gray-200 pt-4">
					{fields.kind === "actions" &&
						number(
							"Actions per checkpoint",
							fields.count,
							(count) => set({ count }),
							"actions",
							"1",
						)}
					{fields.kind === "interval" &&
						number(
							"Interval",
							fields.intervalS,
							(intervalS) => set({ intervalS }),
							"seconds",
							"0.1",
						)}
					{(fields.kind === "idle" || fields.kind === "hybrid") &&
						number(
							"Pause",
							fields.idleS,
							(idleS) => set({ idleS }),
							"seconds",
							"0.1",
						)}
					{fields.kind === "hybrid" &&
						number(
							"At most every",
							fields.maxS,
							(maxS) => set({ maxS }),
							"seconds",
							"0.1",
						)}
				</div>
				<p className="text-xs text-gray-500">
					{policy
						? `${describePolicy(policy)}. Finishing always makes a last checkpoint.`
						: "Enter a positive number."}
				</p>
				{error && (
					<p className="text-sm text-red-700" role="alert">
						{error}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<button
						type="button"
						className="rounded border border-gray-300 bg-white px-3 py-1 text-sm hover:bg-gray-100"
						onClick={onCancel}
					>
						Back
					</button>
					<button
						type="submit"
						disabled={!policy}
						className="rounded border border-gray-900 bg-gray-900 px-3 py-1 text-sm text-white hover:bg-gray-700 disabled:opacity-40"
					>
						Start session
					</button>
				</div>
			</form>
		</main>
	);
}
