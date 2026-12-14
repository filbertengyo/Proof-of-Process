// Loads the storage provider plugin named by STORAGE_PROVIDER_URL. There is no built-in provider: if the plugin isn't
// configured, can't be loaded or doesn't match the interface, loading throws a StorageProviderError and no session
// can be opened.

import { env } from "#/env.ts";
import type { StorageApiVersion, StorageProvider } from "./types.ts";

export type { StorageProvider, UploadMeta } from "./types.ts";

export const STORAGE_API_VERSION: StorageApiVersion = 1;

/** Why the storage provider plugin can't be used. The message is meant for the artist. */
export class StorageProviderError extends Error {
	override name = "StorageProviderError";
}

/** Imports a module by URL; replaced in tests. */
export type ModuleImporter = (url: string) => Promise<unknown>;

const importModule: ModuleImporter = (url) => import(/* @vite-ignore */ url);

let cached: { url: string; provider: Promise<StorageProvider> } | undefined;

/**
 * The storage provider plugin at `url` (by default STORAGE_PROVIDER_URL from /env.json, relative to the page),
 * imported once and checked against the interface. A failure isn't cached, so a later call tries again.
 */
export function loadStorageProvider(
	url?: string,
	importer: ModuleImporter = importModule,
): Promise<StorageProvider> {
	let target: string;
	try {
		target = new URL(url ?? configuredUrl(), globalThis.document?.baseURI).href;
	} catch (err) {
		return Promise.reject(err);
	}
	if (cached?.url === target) return cached.provider;
	const provider = importPlugin(target, importer);
	cached = { url: target, provider };
	provider.catch(() => {
		if (cached?.provider === provider) cached = undefined;
	});
	return provider;
}

function configuredUrl(): string {
	let url: string;
	try {
		url = env("STORAGE_PROVIDER_URL");
	} catch {
		url = "";
	}
	if (!url) {
		throw new StorageProviderError(
			"No storage provider plugin is configured (STORAGE_PROVIDER_URL is not set), so a session's files can't be stored.",
		);
	}
	return url;
}

async function importPlugin(
	url: string,
	importer: ModuleImporter,
): Promise<StorageProvider> {
	let mod: unknown;
	try {
		mod = await importer(url);
	} catch (err) {
		throw new StorageProviderError(
			`Could not load the storage provider plugin from ${url}: ${err instanceof Error ? err.message : String(err)}`,
			{ cause: err },
		);
	}
	return checkProvider(mod, url);
}

/** `mod`'s default export if it implements the interface; throws a StorageProviderError saying what's wrong if not. */
export function checkProvider(mod: unknown, url: string): StorageProvider {
	const fail = (problem: string) =>
		new StorageProviderError(
			`The storage provider plugin at ${url} ${problem}.`,
		);
	const provider =
		typeof mod === "object" && mod !== null && "default" in mod
			? mod.default
			: undefined;
	if (typeof provider !== "object" || provider === null) {
		throw fail("has no default export object");
	}
	const { apiVersion, upload } = provider as Partial<
		Record<keyof StorageProvider, unknown>
	>;
	if (apiVersion !== STORAGE_API_VERSION) {
		throw fail(
			`is for interface version ${String(apiVersion)}, but this app needs version ${STORAGE_API_VERSION}`,
		);
	}
	if (typeof upload !== "function") {
		throw fail("has no upload function");
	}
	return provider as StorageProvider;
}
