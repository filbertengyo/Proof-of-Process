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

The contract's ABI for viem is `src/chain/abi.ts`, generated from the ABI in `smart-contract/out`. After changing the
contract, regenerate and commit it (needs Foundry):

```sh
npm run abi   # runs forge build, then writes and formats src/chain/abi.ts
```

It's committed so the Docker build, whose context is only this directory, doesn't need Foundry, and it's a TypeScript
`as const` literal rather than the JSON so viem can type-check every call and event against it. CI doesn't check that it
matches the contract.

## Checkpoints

The format is specified in the [root README](../README.md#checkpoints). `src/paint/checkpoint.ts` implements it. The
Canvas already cuts checkpoints while the artist draws (see [Checkpoint frequency](#checkpoint-frequency)) and stores
them with the session, but doesn't hash, upload or submit them yet: the hash needs the on-chain session id.

- A stroke is in the log from pointerdown, so `finishedActions(log, stroking)` leaves out the last action while one
  is being drawn.
- The renderer version is `RENDERER_VERSION` in `src/paint/log.ts`. Bump it whenever the same log would give
  different pixels; the pinned replay test in `src/paint/document.test.ts` fails when that happens.
- `src/paint/checkpoint.test.ts` checks the code against the shared test cases in
  [`test/data/checkpoint-vectors.json`](../test/data/checkpoint-vectors.json).

## Perceptual hash

When a session is finished, after its last checkpoint, `src/paint/phash.ts` computes `finalWorkPHash`: the PDQ hash
of the composite image (all layers over white, at the log's size), so it covers exactly the committed actions. It is
stored with the session as `finalWorkPHash`, with PDQ's quality score, until `finalizeSession` sends it.

- PDQ is Meta's C++ compiled to WebAssembly, from `pdq-wasm`. Its own loader fetches the WASM from a CDN, so
  `loadPdq()` loads the package's two files itself; Vite serves them from `node_modules` and copies them into the
  build. The version is pinned exactly in `package.json`: another build could hash the same image slightly
  differently.
- The hash is written in Meta's usual hex form (the sixteen 16-bit words from last to first), the one PDQ tools and
  databases exchange, so a copy of the work can be looked up with any of them. `pdq-wasm` returns the words the other
  way round.
- Finishing is refused if the image is a single colour (quality 0): its hash is rounding noise that matches every
  plain image. A low but non-zero quality (below about 50, e.g. a few strokes on white) is allowed and kept.
- `src/paint/phash.test.ts` checks the hashes against an independent Go port of PDQ on the same pixels, and that a
  half-size copy of a drawing is within PDQ's usual match distance (31 bits).

## Checkpoint frequency

When to make a checkpoint isn't decided yet, so the rule is a setting, chosen per session when it starts:

| Rule                 | Short form      | A checkpoint is made…                                                   |
|----------------------|-----------------|-------------------------------------------------------------------------|
| Every N actions      | `actions:20`    | as soon as N actions are finished and not yet in a checkpoint           |
| Every fixed time     | `interval:30s`  | that long after the previous checkpoint, once something new is finished |
| After a pause        | `idle:2s`       | after that long with no input, never in the middle of a stroke          |
| Pause, or at most    | `hybrid:2s/30s` | after the pause or the maximum time, whichever comes first (default)    |

Times take `ms`, `s` or `m`. Whatever the rule, a checkpoint with nothing new is never made, and finishing a session
makes a last one with everything left. The rule is in `src/paint/checkpointPolicy.ts`; `src/session/checkpoints.ts`
applies it while drawing. The header shows how many checkpoints have been made and how many actions are waiting.
Sessions stored before the setting existed use the default.

**Comparing rules offline.** The rule only needs the log's timing, so recorded sessions can be replayed against any
rule. Export the log ("Export log", or the download when finishing), then:

```sh
npm run checkpoint-sim -- process-log.json other-log.json
npm run checkpoint-sim -- --rule idle:3s --rule hybrid:3s/1m --per-log logs/*.json
```

It prints what the sessions look like (length, strokes, pauses between actions) and, for each rule, the number of
checkpoints, estimated gas (about 155k for the first and 57k for each one after, measured on the geth dev chain),
slice sizes, how long finished actions wait before they are in a checkpoint, how many checkpoints were made during a
stroke, and how many came sooner after the previous one than an assumed confirmation time of 2 s or 12 s. `--json`
prints the same as JSON. The simulator (`src/paint/checkpointSim.ts`) uses the same rule code as the Canvas, and a
test checks that both make the same checkpoints.

What the simulation assumes:
- The page stays open, except across a `resume`: a checkpoint due while the page was closed is made when it is
  reopened. Actions finished before the page was closed wait until then, which usually dominates the maximum wait.
- The session is finished right after its last action.
- Times run to when a checkpoint is made, not to when it is confirmed on-chain. Latency, failed transactions and
  hashing or upload time need live runs.

## Sessions and keys

The Canvas isn't connected to the chain yet, so nothing below sends a transaction so far. On the contract side,
sessions and session keys are described in [smart-contract/README.md](../smart-contract/README.md#proof-of-process-proofofprocess).
The Canvas uses two keys:

- **Artist key.** For now the artist pastes a private key (MetaMask later). The Canvas keeps it in memory only while
  sending an artist transaction (`openSession`, `finalizeSession`, `withdrawSession`, a top-up) and drops it right
  after, so the artist enters it again for each one. It is never stored. `src/keys/artist.ts` provides this as an
  `ArtistSigner`, and `src/keys/KeyDialog.tsx` is the dialog that asks for the key. Until there are transactions,
  `/draw` shows the new session's settings (`src/session/NewSessionForm.tsx`), then asks for the key before it starts
  the session; if the artist cancels they are back at the settings, and "Back" there returns to `/`. Resuming a
  session in progress doesn't ask. For now the key is only checked: the page shows which address it belongs to.
- **Session key.** Generated by the Canvas for each session and named in `openSession`, which also funds it. It signs
  every `submitCheckpoint` without asking the artist. It is stored in the browser (IndexedDB), with the session's log,
  so a reload resumes the session (`src/session/`). A `resume` action in the log marks where, and its time includes
  how long the page was closed. Earlier sessions stay stored.
- **Ending a session.** "Finish session" and "Cancel session" ask for the artist key first: that is where
  `finalizeSession` and `withdrawSession` will be sent. The canvas is locked from then on, so nothing drawn while the
  transaction is pending is left out of what it commits to. Only once that succeeds is the session marked ended in
  the browser and the artist sent back to the start page; if they cancel or it fails, the canvas unlocks, nothing
  else changes, and they stay on the page. Finishing first computes the [perceptual hash](#perceptual-hash), also
  downloads the final image and the process log, and isn't possible while the canvas is empty or a single colour. Ended sessions stay stored but are never resumed, so opening `/draw` again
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
