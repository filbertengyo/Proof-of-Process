# Frontend

## Runtime configuration

Nothing environment-specific is built into the bundle. When the container starts,
[`scripts/generate-env-json.sh`](scripts/generate-env-json.sh) writes its whole environment to `env.json`,
and the app fetches `/env.json` from its own origin before it renders:

```json
{
  "CHAIN_URL": "http://127.0.0.1:8545",
  "CONTRACT_COUNTER": "0xdB7d6AB1f17c6b31909aE466702703dAEf9269Cf"
}
```

In code, read the values with `env()` from [`src/env.ts`](src/env.ts):

```ts
import { env } from "./env";

const counter = env("CONTRACT_COUNTER");
```

### Variables

The app uses these:

| Variable           | Contents                                                                       |
|--------------------|--------------------------------------------------------------------------------|
| `CHAIN_URL`        | The chain's JSON-RPC endpoint. The chain ID is read from it with `eth_chainId` |
| `CONTRACT_<NAME>`  | A contract's proxy address, written to the root `.env` by `make up`            |
| `IPFS_API_URL`     | IPFS RPC API for uploading a session's files (not used yet)                    |
| `IPFS_GATEWAY_URL` | IPFS gateway for reading files back (not used yet)                             |

> [!WARNING]
> **Every** environment variable of the container is written to `env.json`, unfiltered, and `/env.json` is public:
> anyone who can load the site can read it. That includes everything docker passes in and the image's own variables (`PATH`, `HOSTNAME`, `NODE_VERSION`, …).
> **Never give the frontend container secrets** such as `PRIVATE_KEY` or database passwords.

The values are read when the container starts, so after changing them, recreate the container. A plain restart is not enough.

## Production

The production image (`Dockerfile`) serves the build with nginx on port 80. The script runs from nginx's
`/docker-entrypoint.d` on every start, and `/env.json` is served with `Cache-Control: no-store`. Pass the
variables as environment variables:

```yaml
services:
  frontend:
    image: proof-of-process-frontend
    ports:
      - "80:80"
    environment:
      - CHAIN_URL
      - CONTRACT_*
```

Or with `docker run`:

```sh
docker run -p 80:80 --env-file .env proof-of-process-frontend
```

## Development

The dev setup (`Dev.Dockerfile`, run by the root `compose.yaml`) serves the app with Vite. The container writes
`public/env.json` before starting Vite, which serves `public/` at the site root, so the URL is the same as in
production. `public/env.json` is generated, so it is git-ignored.

To run Vite outside Docker, generate the file from the root `.env` first:

```sh
(set -a; . ../.env; sh scripts/generate-env-json.sh public/env.json) && npm run dev
```

## Checkpoints

`src/paint/checkpoint.ts` cuts the process log into checkpoints and computes each one's `checkpointHash`. It isn't
called by the app yet: uploading to IPFS, `submitCheckpoint` and when a checkpoint is made come later.

- A checkpoint holds the actions finished since the previous one, never part of an action: a stroke still being drawn
  waits for the next checkpoint. Checkpoint 0 starts at action 0 and each one starts where the previous one ended, so
  together they cover the whole log. A checkpoint with no new actions is never made.
- Pixels aren't part of it. The renderer is deterministic, so the log is what gets committed and a verifier replays
  it. The log header names the renderer version (`RENDERER_VERSION` in `src/paint/log.ts`) the log is meant for;
  bump it whenever the same log would give different pixels.
- Each checkpoint is two JSON files: the log header and the slice (an array of its actions). The hash covers their
  exact bytes, so a verifier hashes the files it fetched as they are:

  ```
  checkpointHash = keccak256(abi.encode(
      string "PoP-checkpoint-v1", uint256 chainId, address contract, uint256 sessionId, address artist,
      uint64 index, uint64 firstAction, uint64 actionCount,
      bytes32 keccak256(headerBytes), bytes32 keccak256(sliceBytes)))
  ```

  `contract` is the ProofOfProcess proxy and `index` counts from 0, as in `CheckpointSubmitted`. Chain id, contract,
  session and artist tie the hash to one session, so a checkpoint can't be copied into another.
- `src/paint/testdata/checkpoint-vectors.json` holds test cases whose hashes were computed with Foundry's `cast`,
  independently of this code. Another implementation (the verifier) can check itself against the same file.

## Sessions and keys

The Canvas isn't connected to the chain yet, so nothing below sends a transaction so far. On the contract side,
sessions and session keys are described in [smart-contract/README.md](../smart-contract/README.md#proof-of-process-proofofprocess).
The Canvas uses two keys:

- **Artist key.** For now the artist pastes a private key (MetaMask later). The Canvas keeps it in memory only while
  sending an artist transaction (`openSession`, `finalizeSession`, `withdrawSession`, a top-up) and drops it right
  after, so the artist enters it again for each one. It is never stored. `src/keys/artist.ts` provides this as an
  `ArtistSigner`, and `src/keys/KeyDialog.tsx` is the dialog that asks for the key. Until there are transactions,
  `/draw` asks for the key before it starts a new session and sends the artist back to `/` if they cancel; resuming a
  session in progress doesn't ask. For now the key is only checked: the page shows which address it belongs to.
- **Session key.** Generated by the Canvas for each session and named in `openSession`, which also funds it. It signs
  every `submitCheckpoint` without asking the artist. It is stored in the browser (IndexedDB), with the session's log,
  so a reload resumes the session (`src/session/`). A `resume` action in the log marks where, and its time includes
  how long the page was closed. Earlier sessions stay stored.
- **Ending a session.** "Finish session" and "Cancel session" ask for the artist key first: that is where
  `finalizeSession` and `withdrawSession` will be sent. The canvas is locked from then on, so nothing drawn while the
  transaction is pending is left out of what it commits to. Only once that succeeds is the session marked ended in
  the browser and the artist sent back to the start page; if they cancel or it fails, the canvas unlocks, nothing
  else changes, and they stay on the page. Finishing also downloads the final image and the process log, and isn't
  possible while the canvas is empty. Ended sessions stay stored but are never resumed, so opening `/draw` again
  starts a new session.

- **While an artist transaction is underway** (finishing, cancelling, a top-up) the page is covered by an overlay that
  says what is happening, and everything under it is inert, so nothing can be changed until it succeeds or fails
  (`src/session/TransactionOverlay.tsx`). Checkpoints, sent in the background by the session key, don't use it.

### Limitations

- **The stored session key can be lost at any time, and nothing recovers it yet (open problem).** Clearing site data,
  a private window, the browser evicting storage, or switching device or browser all remove it. The session then
  can't receive more checkpoints: the artist can only withdraw it and open a new one, and any ETH left on the key is
  lost.
- **The stored session key can be read** by anything with access to the browser profile or able to run script in the
  page (XSS, a compromised dependency, an extension). That lets an attacker submit junk checkpoints to that one
  session, but not finalize or withdraw it, or touch other sessions.
- **One tab per session.** Two tabs of `/draw` share the same session and overwrite each other's saves; the log
  then loses one tab's work.
- **The pasted artist key is exposed to the page** while it is in memory, for the same reasons. MetaMask removes this,
  since the page never sees the key.
