export type Env = Readonly<Record<string, string>>;

let loaded: Env | undefined;

/** Fetches /env.json. Called once before the app renders. */
export async function loadEnv(): Promise<Env> {
	const res = await fetch("/env.json", { cache: "no-store" });
	if (!res.ok) {
		throw new Error(
			`failed to load /env.json: ${res.status} ${res.statusText}`,
		);
	}
	loaded = (await res.json()) as Env;
	return loaded;
}

/** The value of `name`, e.g. env("CHAIN_URL") or env("CONTRACT_COUNTER"). */
export function env(name: string): string {
	if (!loaded) throw new Error("env() called before loadEnv() finished");
	const value = loaded[name];
	if (value === undefined) throw new Error(`${name} is not set in /env.json`);
	return value;
}
