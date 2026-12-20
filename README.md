# Proof of Process

Proof of Process records how a digital artwork was made. While the artist draws, the Canvas app captures the process
(strokes, fills, timing, pressure, layers) and cuts it into checkpoints. Each checkpoint's hash is chained to the
previous one on-chain, so the recorded process can't later be reordered, edited or shortened without it showing.

- **User guide:** [docs/user-guide.md](docs/user-guide.md)
- **Demo video:** TODO: add video link
- **Experiments:** [experiments/](experiments/README.md) (mutation detection, verification time and checkpoint rules)

## Design

### What it does and doesn't claim
The system makes forging a creation process costly and leaves a record that is **tamper-evident and auditable**. The
chain guarantees the **integrity and order** of the checkpoints, and the block each one landed in shows when it was
committed. It does **not** prove that a human made the work, and it is not an AI detector: judging the recorded
process (does it look like real drawing, or like tracing?) is done off-chain by verifier oracles. Their verdicts are
recorded on-chain next to the session, but the contract never acts on them (see [Verdicts](#verdicts)).

A record means "this address committed this process at these times", not "this person made it". The system has no
notion of artist identity.

### Components

```mermaid
flowchart TB
    C["Canvas app<br/>(artist wallet + session key)"]
    V["Verify page<br/>(/verify, verifier client)"]
    O["Verifier oracles"]
    IPFS["IPFS<br/>(process log slices)"]
    P["ProofOfProcess<br/>(chain)"]

    C -->|"openSession / finalizeSession / withdrawSession (artist key)"| P
    C -->|"submitCheckpoint (session key)"| P
    C -->|"upload raw process data"| IPFS
    P -->|"SessionFinalized"| O
    O -->|"fetch files, check against hashes"| IPFS
    O -->|"submitVerdict (verdict, reason)"| P
    V -->|"verifyWork, verdictsOf / verdictsFrom, eth_getLogs"| P
    V -.->|"links to the session's files"| IPFS
```

| Component                                                                    | Role                                                                                                 |
|------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------|
| [Canvas app](frontend/README.md)                                             | Drawing app: captures the process, hashes checkpoints, sends the session's transactions              |
| [`ProofOfProcess`](smart-contract/README.md#proof-of-process-proofofprocess) | Stores each session's checkpoint chain, final perceptual hash, files' CID and verifiers' verdicts    |
| [IPFS](#ipfs) (dev node only)                                                | Holds the raw process log, one slice per checkpoint; their hashes are on-chain                       |
| [Storage provider plugin](frontend/README.md#storage-provider-plugin)        | Deployer-supplied module the Canvas loads at runtime to upload a session's files; none is built in   |
| [Verifier oracle](oracle/README.md) (example)                                | Off-chain service that judges a finalized session and submits a verdict and a reason to the contract |
| [Verify page](frontend/README.md#verifying-a-work) (`/verify`)               | Verifier client in the frontend: finds sessions and shows the record, the verdicts and their reasons |

Everything a verifier needs ("is this work recorded, by which address, what was the process?") comes from the chain
and from files checked against it, so no server has to be trusted.

The proof of concept runs on a private chain (a single geth `--dev` node). A real deployment would run directly on a
public chain.

### On-chain vs off-chain
Only commitments go on-chain: checkpoint hashes, the chain head, the final work's perceptual hash and the CID of the
session's folder on IPFS. The raw process log stays off-chain, one slice per checkpoint, and must be kept: if it is
lost, its hashes prove nothing. Pixels aren't committed: the log replays to the same pixels everywhere, so a verifier
replays it (see [Checkpoints](#checkpoints)).

Two kinds of hash are used side by side:
- **cryptographic hashes** (keccak/SHA-256) for exact integrity: one changed byte changes the hash;
- a **perceptual hash** of the final work, to find the same image after resizing or re-encoding. It is a PDQ hash
  (256 bits) of the replayed log's image: all layers over white, at the log's size. Nobody checks it yet (see
  [Limitations](#limitations)). The contract indexes it in events, so similar works can be found from the chain alone
  (see [Finding a work](#finding-a-work)).

### Checkpoints
The Canvas computes each checkpoint and a verifier recomputes it from the files on IPFS, so both must follow this
exactly.

- A checkpoint holds the log actions finished since the previous one, never part of an action: a stroke still being
  drawn waits for the next checkpoint. Checkpoint 0 starts at action 0 and each one starts where the previous one
  ended, so together they cover the whole log. A checkpoint with no new actions is never made.
- Pixels aren't part of it. The log header names the renderer version the log is meant for, and replaying the log
  with that renderer gives the same pixels everywhere.
- Each checkpoint is two JSON files: the log header and the slice (an array of its actions). The hash covers their
  exact bytes, so a verifier hashes the files it fetched as they are and never re-serializes anything:

  ```
  checkpointHash = keccak256(abi.encode(
      string "PoP-checkpoint-v1", uint256 chainId, address contract, uint256 sessionId, address artist,
      uint64 index, uint64 firstAction, uint64 actionCount,
      bytes32 keccak256(headerBytes), bytes32 keccak256(sliceBytes)))
  ```

  `contract` is the ProofOfProcess proxy and `index` counts from 0, as in `CheckpointSubmitted`. Chain id, contract,
  session and artist tie the hash to one session, so a checkpoint can't be copied into another.
- [`test/data/checkpoint-vectors.json`](test/data/checkpoint-vectors.json) holds
  test cases whose hashes were computed with Foundry's `cast`, independently of any implementation. Every
  implementation should check itself against it.
- **Where the files are.** A session's files are one IPFS folder holding `<index>/header.json` and
  `<index>/slice.json` for each checkpoint. When the session is finished, the Canvas builds the folder (as a
  standard UnixFS import), uploads it, and records its CID when it finalizes the session, as `filesCid`: the 32-byte
  sha2-256 digest of the CID, which is always CIDv1, dag-pb, sha2-256 (the IPFS defaults for a folder). A CID names
  fixed content, so the recorded folder can't change afterwards; the CID only says where to fetch the files, and
  their integrity still rests on the checkpoint hashes.

### A session
1. **Open.** The Canvas generates a fresh **session key** and keeps it in the browser (IndexedDB). The artist calls
   `openSession(sessionKey)` with their own key, sending ETH along; the contract forwards it to the session key to pay
   for checkpoint gas. One artist transaction opens and funds the session. The session key can be topped up later
   with a plain ETH transfer.
2. **Checkpoint.** While the artist draws, the Canvas signs with the session key (no wallet prompt) and calls
   `submitCheckpoint(sessionId, checkpointHash, prevHead)`. The contract requires `prevHead` to equal the session's
   current head, so checkpoints can't be reordered, swapped or dropped, and sets the new head to
   `keccak256(abi.encode(prevHead, checkpointHash))`.
3. **Finish.** The artist calls `finalizeSession(sessionId, finalWorkPHash, filesCid)` with the final work's
   perceptual hash and the CID of the session's folder. At least one checkpoint is required. The contract also
   indexes the perceptual hash (see [Finding a work](#finding-a-work)). The Canvas then returns the session key's
   remaining ETH to the artist.
4. **Verify.** Verifier oracles pick up `SessionFinalized`, check the session and each submit a verdict and a reason
   (see [Verdicts](#verdicts)).
5. **Withdraw.** At any time the artist can `withdrawSession`, marking an open or finalized session as withdrawn. The
   record and its verdicts stay readable.

### Verdicts
A verifier oracle is an off-chain service that judges a finalized session. How it judges is up to whoever implements
and runs it; the contract only defines how verdicts are submitted and read.

The example verifier oracle in this repo ([`oracle/`](oracle/README.md)) reads the record from the chain, fetches the
raw files, checks them against the on-chain commitments so that it analyses the data that was actually committed, and
then analyses the process. The check covers each `checkpointHash` and the chain head but not the final work's
perceptual hash (see [Limitations](#limitations)), and the analysis is a few simple rules that look for input more
regular than a hand produces.

A verifier then calls `submitVerdict(sessionId, verdict, reason)`, where `verdict` is `Pass`, `Fail` or `Inconclusive` and
`reason` is a short explanation (e.g. "checkpoint 4 doesn't match its hash", "raw files unavailable", "stroke dynamics
consistent with hand drawing").

The contract only **aggregates**:
- it keeps one verdict per verifier and session, with its reason, verifier address and time; a verifier may replace
  its own verdict (e.g. once missing files become available), and `VerdictSubmitted` events keep every earlier one;
- it counts the current verdicts per kind;
- it accepts verdicts only for finalized sessions.

It never decides anything from them: verdicts don't change a session's status, block any action or feed into any other
check. `verdictsFrom(sessionId, verifiers)` returns chosen verifiers' verdicts with their reasons, and
`verdictsOf(sessionId, offset, limit)` pages through all of them; the verify page shows them alongside the record.

Anyone can run a verifier oracle; the contract has no list of approved verifiers. The counts are therefore only a
summary, since one party can submit from many addresses. The verify page doesn't rank or weigh verdicts: it shows
which address gave each one, reads them a page at a time, and lets the viewer filter them by verdict and by verifier
address. Nothing about the filter is saved. A verifier's full address is looked up directly with `verdictsFrom`, so a
trusted verifier's verdict is found however many others there are.

### Finding a work
The verify page (`/verify`) finds sessions three ways, all from the chain:
- **by session number:** `verifyWork` and the verdicts;
- **by artist address:** `SessionOpened` events, whose `artist` is indexed;
- **by image:** the page computes the image's perceptual hash and looks it up in the contract's perceptual-hash index.
  `finalizeSession` splits the hash into 16 chunks of 16 bits and emits a `PHashChunk` event for each, keyed by its
  position and value. Two hashes up to 31 bits apart (PDQ's usual match threshold) always have a chunk that differs
  in at most one bit, so the page asks for its own chunks and their one-bit variants (272 keys), and checks each
  candidate's real distance. The node's log index does the filtering, so a lookup doesn't read every finished work.
  Details in [smart-contract/README.md](smart-contract/README.md#proof-of-process-proofofprocess).

There is no backend or indexer of our own: the node's log index answers these lookups. A node serving the page should
index its whole log history, and hosted RPC providers that cap the block range or results of log queries limit
searches by artist and by image.

### Timing
A checkpoint's block shows that it existed by that block's time. Nothing shows how long before that it was made: a
client could prepare a whole session in advance and submit it checkpoint by checkpoint. That a checkpoint was drawn
shortly before it was committed rests on the Canvas capturing honestly, like the rest of the process.

### Keys
- **Artist key**: the on-chain identity, used only to open, finish and withdraw a session, and to top up the session
  key. The artist signs with a browser wallet such as MetaMask (any wallet found through EIP-6963), which keeps the
  key out of the page; the Canvas asks the wallet to switch to, or add, the chain it is configured for. Where there is
  no wallet, the artist can paste a private key instead, which the Canvas uses for one transaction and discards; it
  is never stored.
- **Session key**: one per session, generated and stored by the Canvas. It can only submit checkpoints to its own
  session: it can't finalize or withdraw, and it can't touch other sessions.

The contract has no admin or other runtime role. Anyone can open a session; only its artist and session key can change
it.

### Trust model
| Party                         | Trusted for                                  | If it misbehaves                                                                                                                                                                 |
|-------------------------------|----------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Canvas / artist's device      | Honest capture of the process and its timing | Can record a fake or pre-made process; the chain only guarantees the record wasn't changed afterwards                                                                            |
| Session key                   | Its session's checkpoints                    | If leaked (XSS, malware), can corrupt that session's chain and lose its ETH; can't finalize or withdraw                                                                          |
| Artist key (wallet or pasted) | The artist's sessions                        | If pasted, anything running in the page can steal it; a wallet keeps it out of the page, though the page can still ask the wallet to sign (the artist confirms each transaction) |
| Chain                         | Ordering, timestamps and keeping history     | On the proof of concept's single node, the operator controls all three; a public chain removes this                                                                              |
| Proxy owner (deployer)        | Contract code                                | Can upgrade the contracts to any code; "no admin" means no runtime role, not no point of trust                                                                                   |
| IPFS pinning                  | Keeping files available                      | Can lose files but not alter them unnoticed                                                                                                                                      |
| Storage provider plugin       | Uploading the session's files                | Can lose files but not alter them unnoticed; runs in the page, so as trusted as whoever serves the frontend                                                                      |
| Verifier oracle               | Its own verdicts, only by those who trust it | Can give wrong or dishonest verdicts; can't change the record or other verifiers' verdicts                                                                                       |

### Limitations
- Someone can trace another artist's work in the Canvas and produce a fully valid record. The checkpoints show the
  process, and a verifier may judge that it looks like tracing, but the system doesn't decide.
- The chain bounds when checkpoints were committed, not when they were drawn (see [Timing](#timing)).
- The final work's perceptual hash is the artist's claim and isn't checked. An artist could record any session and
  finalize it with another image's hash, so a session found by perceptual hash is a lead, not proof that its process
  produced that image. A verdict says the recorded process is intact and looks genuine, not that it produced the
  image the hash points to. Checking it means replaying the log, hashing the result and comparing, in a verifier or
  in the client doing the lookup.
- If the browser loses the session key (site data cleared, private window, eviction, another device), that session
  can't take more checkpoints: the artist can only withdraw it and start a new one, and the key's remaining ETH is
  lost.

### Not settled yet
- When a checkpoint is made. The Canvas offers several rules to compare, live and on recorded sessions (see
  [frontend/README.md](frontend/README.md#checkpoint-frequency)).
- The example verifier's analysis method beyond its first simple rules (see [oracle/README.md](oracle/README.md#analysis)):
  speed and curvature, tracing, replay.
- The format of `reason` (free text, or a code plus a link to a full report on IPFS).
- Out of scope: artist identity, and paying verifier oracles.

## Prerequisites
- Docker and Docker Compose
- Node and NPM
- Go toolchain
- Foundry (`forge`, `cast`)
- Python 3

## Development

### Configuration
All configuration lives in one `.env` file in the repo root. `make up` creates it from
[`.env.example`](.env.example) on first run; edit `.env`, not the example. It is git-ignored.

| Variable(s)                        | Used by             | Notes                                                      |
|------------------------------------|---------------------|------------------------------------------------------------|
| `CHAIN_URL`                        | frontend            | Opened by the user's browser, so must be reachable from it |
| `IPFS_API_URL`, `IPFS_GATEWAY_URL` | frontend            | IPFS upload API and gateway, opened by the user's browser  |
| `STORAGE_PROVIDER_URL`             | frontend            | The storage provider plugin; the dev one is `ipfs/plugin/` |
| `RPC_URL`, `PRIVATE_KEY`           | contract deployment | Optional; default to the local dev chain and its account   |
| `CONTRACT_<NAME>`                  | frontend, oracle    | Proxy addresses, written by `make up`; don't edit          |
| `ORACLE_START_BLOCK`               | oracle              | Optional; see [oracle](oracle/README.md#configuration)     |
| `ORACLE_RETRY_INTERVAL`            | oracle              | Optional; see [oracle](oracle/README.md#configuration)     |
| `VERIFIER_PRIVATE_KEY`             | oracle              | Optional; key the oracle signs its verdicts with           |

In `compose.yaml`, each service that reads its own environment loads `.env` with `env_file`. That is how it gets the
`CONTRACT_*` variables, which change with every new contract. Every other variable a service uses is also listed under
its `environment`, so the file shows what each service depends on. A bare name such as `- CHAIN_URL` takes its value
from `.env`, unless the shell running compose sets it, in which case the shell value wins. When a service starts using
a new non-contract variable, add it there.

### Running the stack
```sh
make up        # start everything (deploys contracts, rebuilds images)
make contracts # redeploy contracts to the running chain and apply the new addresses, without rebuilding
make restart   # apply .env changes to the running stack, without deploying or rebuilding
make down      # stop everything
make account   # create a dev-chain key with 10 ETH, to paste into the Canvas or import into MetaMask
```

`make account ADDRESS=0x…` funds an existing address instead, such as a MetaMask account, and `ETH=…` changes the
amount. It sends from geth's unlocked `--dev` account, so it only works on the dev chain. MetaMask setup for the dev
chain is in [frontend/README.md](frontend/README.md#sessions-and-keys).

`make up` runs in order:
1. Starts the dev chain.
2. Deploys the contracts to it and writes their addresses to `.env`.
3. Starts the other services with that `.env`.

The contract addresses only exist once the chain is up, so start the stack with `make up` rather than
`docker compose up`. If you edit `.env`, `make restart` recreates the services whose config changed and leaves the rest running.

| Service           | Address                 |
|-------------------|-------------------------|
| Frontend          | http://localhost:8080   |
| Chain             | http://127.0.0.1:8545   |
| IPFS RPC API      | http://127.0.0.1:5001   |
| IPFS gateway      | http://127.0.0.1:8081   |

### IPFS
The `ipfs` service is a [Kubo](https://github.com/ipfs/kubo) node for development. It runs offline: it stores and
serves what is added to it, but never joins the public IPFS network, so nothing leaves your machine and its gateway
doesn't fetch content it doesn't have. Its data is kept in the `ipfsdata` volume.

- **RPC API** (`IPFS_API_URL`, port 5001): uploads, e.g. `POST /api/v0/add?cid-version=1`. It is an admin interface
  (it can also unpin, change config and stop the node), so it is published on `127.0.0.1` only, and only the
  frontend's origins (`http://localhost:8080`, `http://127.0.0.1:8080`) may call it from a browser. Other origins get
  403.
- **Gateway** (`IPFS_GATEWAY_URL`, port 8081 on the host, `http://ipfs:8080` inside compose): read-only,
  `GET /ipfs/<cid>`, open to any origin. Use `127.0.0.1` rather than `localhost`: Kubo redirects `localhost` to
  subdomain URLs (`<cid>.ipfs.localhost`).

These settings are made by [`ipfs/init.d/dev-config.sh`](ipfs/init.d/dev-config.sh), which runs on every start of the
service.

The Canvas doesn't upload to this node itself: it hands the session's files to a
[storage provider plugin](frontend/README.md#storage-provider-plugin). The one for this node,
[`ipfs/plugin/kubo.js`](ipfs/plugin/kubo.js), is kept outside the frontend's code; compose mounts `ipfs/plugin/` into
the frontend at `/plugins/`, and `.env.example` points `STORAGE_PROVIDER_URL` at it.

Outside development, keeping files pinned is the deployment's job: whoever runs it picks a provider that keeps them
available (a pinning service, their own node on the public network, …) and installs a plugin for it, the same way
they pick the chain's RPC node. Keeping files alive if that provider drops them is out of scope.

The frontend writes the browser-facing variables to `/env.json` when its container starts, so nothing
environment-specific is built into the image (see [frontend/README.md](frontend/README.md#runtime-configuration)).

### Deploying contracts
After changing a contract, run `make contracts`: it redeploys to the running chain and recreates the services
whose addresses changed. See [smart-contract/README.md](smart-contract/README.md#deploying).

## References
- [Oracle implementation tutorial](https://medium.com/@pedrodc/implementing-a-blockchain-oracle-on-ethereum-cedc7e26b49e)
