import { useEffect, useState } from "react";

export type AsyncState<T> =
	| { kind: "loading" }
	| { kind: "done"; value: T }
	| { kind: "failed"; error: unknown };

/**
 * Runs `load` when the component mounts and whenever `key` changes, and gives its state. A result that arrives after
 * `key` has changed again is dropped.
 */
export function useAsync<T>(
	load: () => Promise<T>,
	key: string,
): AsyncState<T> {
	const [state, setState] = useState<AsyncState<T>>({ kind: "loading" });
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for everything `load` reads.
	useEffect(() => {
		let current = true;
		setState({ kind: "loading" });
		load().then(
			(value) => current && setState({ kind: "done", value }),
			(error) => current && setState({ kind: "failed", error }),
		);
		return () => {
			current = false;
		};
	}, [key]);
	return state;
}
