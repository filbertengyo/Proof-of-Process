// The interface a storage provider plugin implements (see frontend/README.md, "Storage provider plugin"). Types only,
// so a plain-JS plugin can check itself against them with JSDoc:
//
//   /** @type {import("<path to>/frontend/src/storage/types.ts").StorageProvider} */
//   export default { apiVersion: 1, async upload(car, meta) { … } };

/** The interface version this Canvas accepts. Bumped whenever a change would break existing plugins. */
export type StorageApiVersion = 1;

/** What the Canvas passes with each upload. */
export interface UploadMeta {
	/** The on-chain session the files belong to. */
	sessionId: bigint;
	/** The CAR's root: the CID of the session's folder, CIDv1 (dag-pb, sha2-256) as a base32 string ("bafy…"). */
	rootCid: string;
	/**
	 * The session key's EIP-712 signature of Upload(uint256 sessionId, bytes32 filesCid), in the domain
	 * { name: "ProofOfProcess", version: "1", chainId, verifyingContract }. filesCid is rootCid's sha2-256 digest. For
	 * a server in front of the storage to check; plugins that don't need it ignore it.
	 */
	signature: `0x${string}`;
}

/** A plugin module's default export. */
export interface StorageProvider {
	apiVersion: StorageApiVersion;
	/**
	 * Stores the CAR so that its root and every block under it stay available from the IPFS gateway. Resolves once
	 * stored; throws an Error whose message is shown to the artist if not.
	 */
	upload(car: Uint8Array, meta: UploadMeta): Promise<void>;
}
