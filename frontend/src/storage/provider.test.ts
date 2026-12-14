import { describe, expect, it } from "vitest";
import {
	checkProvider,
	loadStorageProvider,
	type ModuleImporter,
	STORAGE_API_VERSION,
	StorageProviderError,
} from "./provider.ts";

const upload = async () => {};
const valid = { default: { apiVersion: STORAGE_API_VERSION, upload } };

/** Each test uses its own URL, since a loaded provider is cached by URL. */
let n = 0;
const url = () => `http://frontend.test/plugins/p${++n}.js`;

describe("checkProvider", () => {
	it("returns the default export when it matches the interface", () => {
		expect(checkProvider(valid, "x.js")).toBe(valid.default);
	});

	it.each([
		["not a module object", null, "has no default export object"],
		["no default export", { upload }, "has no default export object"],
		["a function as default", { default: upload }, "no default export object"],
		[
			"no apiVersion",
			{ default: { upload } },
			"is for interface version undefined, but this app needs version 1",
		],
		[
			"another apiVersion",
			{ default: { apiVersion: 2, upload } },
			"is for interface version 2",
		],
		[
			"no upload",
			{ default: { apiVersion: STORAGE_API_VERSION } },
			"has no upload function",
		],
	])("rejects %s", (_, mod, problem) => {
		expect(() => checkProvider(mod, "x.js")).toThrow(StorageProviderError);
		expect(() => checkProvider(mod, "x.js")).toThrow(problem);
	});
});

describe("loadStorageProvider", () => {
	it("refuses when no plugin is configured", async () => {
		// /env.json isn't loaded in tests, which counts as STORAGE_PROVIDER_URL not being set.
		await expect(loadStorageProvider()).rejects.toThrow(
			/STORAGE_PROVIDER_URL is not set/,
		);
	});

	it("imports the plugin once and reuses it", async () => {
		const target = url();
		const seen: string[] = [];
		const importer: ModuleImporter = async (u) => {
			seen.push(u);
			return valid;
		};
		const first = await loadStorageProvider(target, importer);
		const second = await loadStorageProvider(target, importer);
		expect(first).toBe(valid.default);
		expect(second).toBe(first);
		expect(seen).toEqual([target]);
	});

	it("reports a plugin that can't be imported, and tries again next time", async () => {
		const target = url();
		let attempts = 0;
		const importer: ModuleImporter = async () => {
			attempts++;
			if (attempts === 1) throw new TypeError("Failed to fetch");
			return valid;
		};
		await expect(loadStorageProvider(target, importer)).rejects.toThrow(
			`Could not load the storage provider plugin from ${target}: Failed to fetch`,
		);
		await expect(loadStorageProvider(target, importer)).resolves.toBe(
			valid.default,
		);
	});

	it("reports a plugin that doesn't match the interface", async () => {
		await expect(
			loadStorageProvider(url(), async () => ({ default: {} })),
		).rejects.toBeInstanceOf(StorageProviderError);
	});
});
