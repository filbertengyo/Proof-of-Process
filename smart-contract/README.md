# Smart Contract

## Deploying
`script/Deploy.s.sol` deploys every contract behind an OpenZeppelin `TransparentUpgradeableProxy`. Each run deploys
new implementations. For each contract:
- `CONTRACT_<NAME>` set to a proxy: the proxy is upgraded, keeping its address and state. This needs the deployer
  key that created it.
- `CONTRACT_<NAME>` unset, or not a proxy: a new proxy is created.

The proxy addresses are written to the JSON file at `DEPLOY_OUTPUT` (required), keyed the same way, e.g.
`{"CONTRACT_COUNTER": "0x..."}`. Feed them back in on the next run to upgrade the same proxies. `foundry.toml` only
lets the script write under `cache/`, so `DEPLOY_OUTPUT` must be in there.

`<NAME>` is the contract's name in upper snake case (`ProofRegistry` → `CONTRACT_PROOF_REGISTRY`, `ERC20Token` →
`CONTRACT_ERC20_TOKEN`). Choose contract names that stay distinct after this conversion.

```sh
DEPLOY_OUTPUT=$PWD/cache/deployments.json CONTRACT_COUNTER=0x... \
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --skip-simulation \
  --private-key <key>     # or: --unlocked --sender <address>
```

In this repo you normally don't run it directly: `make up` and `make contracts` run `scripts/apply_contract.py`,
which passes the `CONTRACT_*` lines from the root `.env` to the script and writes the result back. See the
[root README](../README.md#running-the-stack).

### Gas on the dev chain
The geth dev chain charges far more for storage writes and contract creation than forge's local simulation expects
(three new storage slots: ~333k gas on the chain vs ~70k in `forge test`). Run `forge script` with
`--skip-simulation` to use the node's own estimates (`make up` does). The script still runs locally first, so failing
steps are caught before any transaction is sent.

### Writing contracts
Every contract inherits `src/Upgradeable.sol`:

```solidity
import {Upgradeable} from "./Upgradeable.sol";

contract Foo is Upgradeable {
    address public owner;
    uint256 public limit;

    function initialize(address owner_) external reinitializer(1) {
        owner = owner_;
    }

    function migrateV2(uint256 limit_) external reinitializer(2) {
        limit = limit_;
    }
}
```

Proxies never run constructors, so state is set up by numbered **steps**: step `n` is a function guarded by
`reinitializer(n)`. Each deploy runs only the steps the proxy hasn't had yet, in the same transaction as the proxy's
creation or upgrade, so steps can safely take arguments. If any step reverts, the deploy fails before anything is
sent.

Because the proxy keeps its storage across upgrades:
- don't reorder, remove or retype existing state variables; only add new ones at the end
- set state in steps, not the constructor (`immutable` and `constant` values are fine)
- never remove or reorder steps once deployed; the deploy refuses to run if a proxy is past the last step defined

### Adding a contract
Add it to `script/Deploy.s.sol`. A contract with no steps is just a `deploy()`; one with steps queues them with
`step()`, oldest first, before its `deploy()`:

```solidity
deploy("Counter", type(Counter).creationCode);

step(abi.encodeCall(Foo.initialize, (owner)));  // 1
step(abi.encodeCall(Foo.migrateV2, (100)));     // 2
address foo = deploy("Foo", type(Foo).creationCode);
```

Use steps only when some state must start non-zero (an owner, a trusted address, a fee). `deploy()` returns the proxy
address, so it can be passed to later contracts. To start over with a fresh proxy, remove its `CONTRACT_<NAME>` line
from the root `.env`.

## Proof of process (`ProofOfProcess`)
`src/ProofOfProcess.sol` records how a digital artwork was made as a chain of checkpoint hashes, and the verdicts
off-chain verifiers give on it. Only hashes go on-chain; the snapshots and stroke logs stay off-chain, and the hashes
show whether they were changed. The contract proves the integrity and order of what was recorded, and when each
checkpoint was committed: the timestamp of the block it landed in. It doesn't prove a checkpoint wasn't made earlier,
or that a human made the work: those judgments are made off-chain.

It has no admin. Anyone can open a session or submit a verdict. Each session has two keys:
- the **artist** (`msg.sender` at `openSession`), who finalizes or withdraws it;
- the **session key**, named by the artist at `openSession`, which alone submits its checkpoints. It's meant to be a
  key the client generates for the session, so checkpoints can be sent while the artist draws without the artist's own
  key (or a wallet confirmation for each one). It may be the artist's address.

The only privileged key is the one that owns the proxy and can upgrade it. The contract has no setup steps.

**Flow.** Session ids run from 1 to `sessionCount`.
1. `openSession(sessionKey)` returns a new session id. It is `payable`: any ETH sent goes straight to `sessionKey`
   to pay for the checkpoints' gas, so one artist transaction both opens and funds the session.
2. `submitCheckpoint(sessionId, checkpointHash, prevHead)`, sent by the session key, appends a checkpoint and returns
   the new head, `keccak256(abi.encode(prevHead, checkpointHash))`. The first `prevHead` is zero.
3. `finalizeSession(sessionId, finalWorkPHash, filesCid)` closes a session that has at least one checkpoint. It
   stores the final work's perceptual hash and `filesCid`, which says where the session's files are: the sha2-256
   digest of the CID of its folder on IPFS (CIDv1, dag-pb, sha2-256), from which a verifier rebuilds the CID.
4. Verifiers see `SessionFinalized`, judge the session, and call `submitVerdict(sessionId, verdict, reason)`.
5. `withdrawSession(sessionId)` lets the artist mark an open or finalized session as withdrawn. The record and its
   verdicts stay.

`verifyWork(sessionId)` returns the whole record, and the events (`SessionOpened`, `CheckpointSubmitted`,
`SessionFinalized`, `SessionWithdrawn`) carry everything needed to rebuild a session's chain.

**Finding works by image.** `finalizeSession` also indexes the perceptual hash, so a client can find finished works
that look like an image without reading every finished session. The contract has no lookup of its own: it emits
events that the node's log index can filter.
- The hash is split into `PHASH_CHUNKS` (16) chunks of `PHASH_CHUNK_BITS` (16) bits, chunk 0 being its most
  significant bits (`phashChunk(pHash, index)`). For each chunk the contract emits
  `PHashChunk(key, sessionId, finalWorkPHash)`, with `key` and `sessionId` indexed and
  `key = PHASH_INDEX_VERSION << 32 | index << 16 | value` (`phashChunkKey(index, value)`). The chunks are computed
  from the stored hash, so the index can't disagree with it.
- Two hashes that differ in fewer than 16 bits share at least one chunk. A client looks its hash up by asking for
  logs whose `key` is one of its 16 chunk keys. To reach further it also asks for the keys of each chunk with one bit
  flipped (16 × 17 = 272 keys): two hashes up to 31 bits apart, PDQ's usual match threshold, always have a chunk that
  differs in at most one bit. Each candidate's event carries its whole hash, so the client checks the real distance
  without reading the session.
- The layout is fixed for a deployment: sessions are indexed under the keys of the layout in force when they were
  finalized. `PHASH_INDEX_VERSION` is part of every key, so a later layout can be indexed next to this one without the
  two mixing; a client would then look up both.
- The index matches works by how they look, not who made them; see the root README's limitations on the perceptual
  hash.

**Checkpoint rules.**
- Only the session key can submit, and only while the session is open. `checkpointHash` can't be zero.
- `prevHead` must equal the session's `chainHead`, so checkpoints can't be reordered, swapped or dropped.
- The contract can't see what was hashed; a verifier checks the off-chain files against `checkpointHash`.

**Verdicts.** A verifier is any address that judges finalized sessions, typically an oracle service that fetches the
session's files, checks them against the on-chain hashes and analyses the process. How it judges is up to it; the
contract only records the result.
- `submitVerdict(sessionId, verdict, reason)`: `verdict` is `Pass`, `Fail` or `Inconclusive` (`None` is rejected), and
  `reason` a short explanation, e.g. "checkpoint 4 does not match its hash" or "raw files unavailable". It may be at
  most `MAX_REASON_LENGTH` (1024) bytes, or the call reverts with `ReasonTooLong`. It is stored, so gas grows with its
  length: keep it short and put full reports off-chain, linked from the reason.
- Only `Finalized` sessions accept verdicts. Once a session is `Withdrawn` no new verdicts are accepted, but the
  existing ones stay readable.
- Each verifier has one verdict per session. Submitting again replaces it (e.g. `Inconclusive` while the files were
  missing, then `Pass` once they appear); every version stays in the `VerdictSubmitted` events.
- Reading them. Each verifier's latest verdict is a `VerdictRecord` (`verifier`, `verdict`, `timestamp`, `reason`).
  Anyone can add verdicts from many addresses, so nothing returns them all in one unbounded call:
  - `verdictsFrom(sessionId, verifiers)` returns the verdicts of the verifiers you choose, in the order given. A
    verifier with no verdict on the session gets a record with its address, `None`, timestamp 0 and an empty reason.
    This is the usual read for a client with a list of trusted verifiers.
  - `verdictCountOf(sessionId)` and `verdictsOf(sessionId, offset, limit)` page through every verifier, in the order
    they first gave a verdict (replacing one keeps its position). A page past the end is shorter or empty.
  - `verdictCounts(sessionId)` returns how many verifiers currently give each verdict.
- Verdicts never change anything: not the session's status, nor what its artist or session key can do.
- Anyone can submit verdicts from many addresses, so the counts are only a summary. Clients should show who gave each
  verdict and let the user choose which verifiers to trust.

**Gas** (`forge test --gas-report`, execution only, without the 21k base cost or the proxy): `openSession` ~70k,
`submitCheckpoint` ~32k for the first checkpoint and ~15k after, `finalizeSession` ~125k (of which ~47k is the
perceptual-hash index), `submitVerdict` ~100k–150k
for a new verdict depending on `reason`. The dev chain charges more for storage (see
[Gas on the dev chain](#gas-on-the-dev-chain)); measured there, whole transactions use: `openSession` ~557k,
the first `submitCheckpoint` of a session ~155k and each later one ~57k, `finalizeSession` ~423k.
