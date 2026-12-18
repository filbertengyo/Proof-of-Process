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

| Variable               | Contents                                                                                |
|------------------------|-----------------------------------------------------------------------------------------|
| `CHAIN_URL`            | The chain's JSON-RPC endpoint. The chain ID is read from it with `eth_chainId`          |
| `CONTRACT_<NAME>`      | A contract's proxy address, written to the root `.env` by `make up`                     |
| `IPFS_API_URL`         | IPFS RPC API, read by the dev storage provider plugin, not the app itself               |
| `IPFS_GATEWAY_URL`     | IPFS gateway the Canvas checks a finished session's upload with                         |
| `STORAGE_PROVIDER_URL` | URL of the [storage provider plugin](#storage-provider-plugin), e.g. `/plugins/kubo.js` |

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
      - STORAGE_PROVIDER_URL=/plugins/my-provider.js
    volumes:
      - ./my-plugins:/plugins:ro
```

Or with `docker run`:

```sh
docker run -p 80:80 --env-file .env -v "$PWD/my-plugins:/plugins:ro" proof-of-process-frontend
```

`/plugins` is where the [storage provider plugin](#storage-provider-plugin) goes; without one, sessions can't be
started.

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
them with the session, and submits each one to the chain in the background (see
[Sessions and keys](#sessions-and-keys)). When the session is finished it uploads their files (see
[Storage provider plugin](#storage-provider-plugin)).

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

## Storage provider plugin

The Canvas has no built-in way to upload a session's files. It builds them itself (the files, the session's folder
and every CID, packed as a CAR) and hands the CAR to a **storage provider plugin**: an ES module supplied by whoever
runs the deployment and loaded at runtime from the URL in `STORAGE_PROVIDER_URL` (e.g. `/plugins/kubo.js`). There is
no fallback: if the variable isn't set, or the plugin can't be loaded, doesn't match the interface or fails, the
Canvas shows an error.

The folder's CID goes to `finalizeSession` and is also kept with the session in the browser (`files`). The code:
- `src/storage/provider.ts` loads and checks the plugin.
- `src/storage/sessionFiles.ts` builds the folder with `ipfs-unixfs-importer`'s `unixfs-v1-2025` profile (CIDv1, raw
  leaves, sha2-256; small files give the same CIDs as Kubo, which a test checks), packs it into a CAR with
  `@ipld/car`, and signs the upload.
- `src/storage/upload.ts` hands the CAR to the plugin, then fetches every file back from the gateway and compares
  it byte for byte. A file the gateway doesn't serve is asked for 3 times, 2 s apart.

- **Served from the frontend's own origin**, so the image stays generic and a deployment picks its provider without
  rebuilding. Plugins aren't loaded from other origins or chosen by the artist. The production image has a mount
  point, `/plugins`, linked to `/usr/share/nginx/html/plugins`: mount a directory holding the plugin there and set
  `STORAGE_PROVIDER_URL=/plugins/<file>.js`. Plugins are served with `Cache-Control: no-cache`, and one that isn't
  there is a 404, not the app's `index.html`.
  In development, `ipfs/plugin/` is mounted into `/app/public/plugins`, which Vite serves at `/plugins`, and
  `.env.example` sets `STORAGE_PROVIDER_URL` to the dev plugin.
- **A missing or broken plugin blocks the artist before the session is opened on-chain**, so no one pays for a
  session whose files can't be uploaded: "Start session" loads it first and, if that fails, the New session form
  says why. Pages that only read don't need it.
- **Runs as normal code in the page**, imported and called directly, with no sandbox. Isolating it wouldn't protect
  much, since it comes from whoever already serves the whole frontend, and a sandboxed iframe sends `Origin: null`,
  which many providers' CORS rejects.
- **It reads its own settings from `/env.json`**, which is always served at that path, so a deployment configures
  its plugin with the frontend container's environment like everything else. The dev plugin, for example, reads
  `IPFS_API_URL`; the Canvas itself doesn't use that variable. The plugin's settings are public like the rest of
  `env.json`.
- **One self-contained module.** A plugin can't import the Canvas's dependencies. A simple one is a single plain JS
  file with no build; one that needs an SDK bundles it into a single file (e.g. with esbuild).
- **Integrity doesn't depend on it.** Every CID is computed by the Canvas, and before `finalizeSession` it checks that
  the gateway (`IPFS_GATEWAY_URL`) serves the session's folder. A faulty or malicious plugin can lose files, not alter
  them unnoticed.
- **Every upload carries a session key signature.** The Canvas signs EIP-712 typed data and passes the signature
  with the CAR:
  - domain `{ name: "ProofOfProcess", version: "1", chainId, verifyingContract }`, where `verifyingContract` is the
    `ProofOfProcess` proxy;
  - type `Upload(uint256 sessionId, bytes32 filesCid)`, with `filesCid` as the folder CID's sha2-256 digest, the form
    the contract stores.

  A plugin talking to a server in front of the storage can forward it. The server recovers the signer, checks with
  `verifyWork` that it is the session key of an open session, and checks that the CAR's root has the fixed CID type
  and the signed digest. It must also enforce its own byte limit by counting what it receives, and reject CARs with
  blocks the root doesn't link to; otherwise a valid signature could carry unrelated data along. The size isn't
  signed: the CID already fixes the content. So only real sessions can store files, without accounts, and a leaked
  signature can only re-upload the same content. Plugins that don't need the signature ignore it.
- **The interface never hands it a key**, only the finished signature. This is an interface boundary, not a security
  one: without a sandbox the plugin can read anything the page can.
- **Files are uploaded once, when the session is finished, and finishing waits for it.** Until then they exist only
  in the browser, with the session. After the last checkpoint the Canvas packs every file and the session's folder
  into one CAR, hands it to the plugin and waits for the upload and the gateway check, under the finishing overlay.
  Only then does it send `finalizeSession`. If either fails, finishing stops with an error and the session stays
  open, so the artist can try again.
- **Pinning is the provider's job.** Whatever the plugin uploads to must keep the files available; the project
  doesn't pin them anywhere else.
- **Its credentials are public**, like everything in `env.json`: anyone who loads the site can read the plugin. A
  provider that needs secret credentials needs a server in front of it.
- **Trust.** The plugin runs in the page that holds the session key and, while pasted, the artist key. Whoever serves
  the frontend can already read those, so a plugin from the deployer adds no new trusted party; it does mean a
  deployer must read the plugins they install.

### Writing a plugin

A plugin's default export is an object with the interface version and an `upload` function. The types are in
[`src/storage/types.ts`](src/storage/types.ts):

```js
export default {
  apiVersion: 1,
  /**
   * @param {Uint8Array} car  the session's files and folder
   * @param {{ sessionId: bigint, rootCid: string, signature: `0x${string}` }} meta
   *   rootCid: the folder's CID, CIDv1 as a base32 string ("bafy…"); signature: see above
   */
  async upload(car, meta) {
    // Store the CAR so that rootCid and everything under it is served by the gateway. Resolve when stored; throw an
    // Error whose message the artist can read if not.
  },
};
```

- **Setup** that needs to wait, such as reading `/env.json`, goes at the module's top level with `await`: the Canvas's
  `import()` waits for it, and if it throws, the plugin counts as failing to load.
- **The Canvas accepts the plugin** only if the default export is an object whose `apiVersion` is the one it expects
  (currently 1) and whose `upload` is a function. Otherwise its error says which check failed. `apiVersion` goes up
  whenever the interface changes in a way that would break existing plugins.
- `sessionId` is a `bigint`; convert it before putting it in JSON.

The dev plugin, [`ipfs/plugin/kubo.js`](../ipfs/plugin/kubo.js), is an example: one plain JS file that imports the
CAR into the compose IPFS node with `POST /api/v0/dag/import?pin-roots=true` and checks that the node pinned the
expected root. It assumes the node's API is open, as the dev setup has it (no token; reachable on `127.0.0.1` only).
Its header comment shows how to type-check it against `src/storage/types.ts`.

## Verifying a work

`/verify` (the "Verify a work" button on `/`) looks a work up on-chain and shows what verifiers said about it
(`src/verify/`). It only reads the chain, so it needs no key or wallet. One search box takes:

- **a session number:** the session's record from `verifyWork` (artist, status, times, checkpoints, chain head,
  perceptual hash, and the process files' folder on `IPFS_GATEWAY_URL`), and the verifiers' current verdicts with
  their reasons.
- **an artist's address:** their sessions, newest first, from `SessionOpened` events.
- **a perceptual hash,** or an image dropped or picked on the page, which is hashed in the browser the way a finished
  drawing is (PDQ over white, see [Perceptual hash](#perceptual-hash)): the finished works whose hash is within 31 of
  256 bits, closest first. A resized or re-encoded copy of a work still matches. The candidates come from the
  contract's perceptual-hash index (see
  [smart-contract/README.md](../smart-contract/README.md#proof-of-process-proofofprocess), "Finding works by image"):
  the page reads the index layout from the contract, asks for the 272 chunk keys that can reach 31 bits, and checks
  each candidate's real distance.

The query is kept in the URL (`?session=12`, `?artist=0x…`, `?phash=0x…`), so a result can be shared.

**Verdicts.** Anyone can give verdicts, from as many addresses as they like, so the page doesn't rank or weigh them,
and one session may have far more than anyone wants to read. The page reads them a page at a time (`verdictsOf`, 50
per page, "Load more verdicts"); the counts per verdict come from the contract (`verdictCounts`) and are labelled as
counts of addresses, not a score. The viewer filters by verdict and by part of a verifier's address over the verdicts
loaded so far; entering a verifier's whole address (or clicking one) asks the contract for that verifier's verdict
directly (`verdictsFrom`), however many others there are. A verifier's earlier, replaced verdicts are read from its own
`VerdictSubmitted` events only when the viewer opens them. Reasons are untrusted text and are shown as plain text.
Result lists (by artist, by image) show 20 sessions at a time, since each takes two reads.

**How searches scale.** The contract keeps no lookup from an artist, or a perceptual hash, to sessions, so searches
use event logs:

- **By artist, and a verifier's history,** filter on fields the events index (`artist`; `sessionId` and `verifier`),
  so the node's log index finds them: geth 1.16+ answers in time that follows the matches rather than scanning every
  block. A node serving this page should index all of its log history (geth `--history.logs 0`; by default it keeps
  about a year), and some public RPC providers refuse log queries over long block ranges whatever their index.
- **By image** also goes through the node's log index, on the `PHashChunk` events: one query with 272 keys returns
  only works that share a chunk (or nearly) with the image, not every finished work. geth allows 1000 values per
  filter position (`--rpc.logquerylimit`); a node that refuses a filter as too large gets it split in halves until it
  accepts. Hosted providers don't document such a limit, but do cap block ranges and results, which apply here as to
  any log query.

- `src/verify/query.test.ts` and `src/verify/verdicts.test.ts` cover reading the search box, hash distances and
  matching, the folder CID, and the filters.

## Sessions and keys

The Canvas talks to the `ProofOfProcess` contract at `CONTRACT_PROOF_OF_PROCESS` (`src/chain/proofOfProcess.ts`,
`src/session/onChain.ts`). On the contract side, sessions and session keys are described in [smart-contract/README.md](../smart-contract/README.md#proof-of-process-proofofprocess).
The Canvas uses two keys:

- **Artist key.** Each artist transaction (`openSession`, `finalizeSession`, `withdrawSession`, a top-up) opens a
  dialog (`src/keys/KeyDialog.tsx`) where the artist either picks a browser wallet such as MetaMask or pastes a
  private key. `src/keys/artist.ts` turns the choice into an `ArtistSigner`, which hands the rest of the Canvas a
  wallet client ready to send as the artist; nothing else knows which source it was. Finishing and cancelling only
  accept the address that opened the session.
  - **A wallet** (`src/keys/wallet.ts`) is found through EIP-6963, so any wallet that announces itself is offered, by
    its own name; one that only sets `window.ethereum` is offered as "Browser wallet". Choosing it connects it
    (`eth_requestAccounts`) and checks it gives access to the session's artist; the wallet then signs the transaction
    after the artist confirms it there. The page never sees the wallet's key. Before each transaction the Canvas reads
    the chain id from `CHAIN_URL` and, if the wallet is on another chain, asks it to switch, or to add the chain
    (with `CHAIN_URL` as its RPC) if it doesn't know it. Nothing is kept between transactions, so an account or
    network switched in the wallet during a session is simply checked again at the next one, and viem checks the
    wallet's chain once more right before sending.
  - **A pasted key** is kept in memory only while signing and dropped before waiting for the transaction to be mined,
    so the artist enters it again for each one. It is never stored.
- **Session key.** Generated by the Canvas for each session and named in `openSession`, which also funds it. It signs
  every `submitCheckpoint` without asking the artist. It is stored in the browser (IndexedDB), with the session's log,
  so a reload resumes the session (`src/session/`). A `resume` action in the log marks where, and its time includes
  how long the page was closed. Earlier sessions stay stored.
- **Opening a session.** `/draw` shows the new session's settings (`src/session/NewSessionForm.tsx`). "Start session"
  checks the [storage provider plugin](#storage-provider-plugin), stores the new session in the browser (not yet as
  the current one), asks for the artist key and sends `openSession`, funding the session key for
  `TOP_UP_CHECKPOINTS` (100) checkpoints at the current gas price plus 20%. The session id comes from the
  `SessionOpened` event and is stored with the session (`chain`), along with the chain id, the contract, the artist and
  the block. Only then is the session shown. If anything fails or the artist cancels, they are back at the settings
  with the reason; "Back" there returns to `/`. Resuming a session in progress doesn't ask for the key. A stored
  session that was never opened, or was opened on another chain or contract (e.g. before the dev chain was reset),
  isn't resumed. Neither is one that already ended on-chain, as when the tab closed right after `finalizeSession` or
  `withdrawSession` was confirmed: it is recorded as finished or cancelled here too, so a finalized session can't
  then be withdrawn by mistake.
- **Checkpoints** are sent in order, in the background, by `src/session/submitter.ts`. Nothing about submissions is
  stored: each checkpoint's hash follows from the log and the session's `chain` fields, so on start, and after anything
  goes wrong, the Canvas reads the session with `verifyWork`, replays that many local hashes to check they give the
  on-chain `chainHead`, and carries on from there. A transaction still pending from before a reload is harmless: if it
  lands after its re-send, it reverts with `ChainHeadMismatch`, which only makes the Canvas read again. Other failures
  are retried every 10 s; a top-up retries at once. The header shows how many checkpoints are on-chain, and says so
  when they are waiting for gas or retrying. If the chain holds checkpoints that don't match the local ones, or the
  session isn't open on-chain any more, it stops for good and says why.
- **Ending a session.** "Finish session" and "Cancel session" lock the canvas first, so nothing drawn while they
  run is left out of what the session commits to. Finishing then makes the last checkpoint, waits until every
  checkpoint is on-chain, computes the [perceptual hash](#perceptual-hash) and uploads the session's files (see
  [Storage provider plugin](#storage-provider-plugin)). Both then ask for the artist key and send `finalizeSession`
  or `withdrawSession`. Only once every step succeeds is the session marked ended in the browser; the session key's
  leftover ETH is then sent back to the artist (best effort: if that fails, the key stays stored with the session) and
  the artist is sent back to the start page. If a step fails or the artist cancels, the canvas unlocks, nothing else
  changes, and they stay on the page. Finishing also downloads the final image and the process log, and isn't
  possible while the canvas is empty or a single colour. Ended sessions stay stored but are never resumed, so opening
  `/draw` again starts a new session.
- **In development** the artist key needs ETH on the dev chain: `make account` (in the repo root) creates a key with
  10 ETH and prints it, ready to paste; `make account ADDRESS=0x…` funds a key you already have, such as a MetaMask
  account. A key from `make account` can also be imported into MetaMask, so the same artist can use either. MetaMask
  doesn't need the dev chain set up by hand: the Canvas asks it to add the chain the first time (RPC `CHAIN_URL`;
  geth `--dev` uses chain id 1337). After the dev chain is reset, MetaMask still has the old chain's nonces and its
  transactions fail; clear them with Settings → Advanced → "Clear activity tab data".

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
- **A tab closed while `openSession` is pending** leaves the session stored but not current, so it isn't resumed,
  even if `openSession` went through. Its funded session key stays stored with it, but nothing in the app returns
  that ETH yet.
- **A pasted artist key is exposed to the page** while it is in memory, for the same reasons. A wallet such as
  MetaMask removes this, since the page never sees the key; pasting stays available for browsers without one.
- **The wallet asks every time.** The dialog opens for each artist transaction, before the wallet's own prompt, even
  when the artist used the wallet last time.
