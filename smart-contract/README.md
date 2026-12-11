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

## Randomness (`DrandOracle`)
`src/DrandOracle.sol` provides verifiable randomness from [drand](https://drand.love)'s `evmnet` network. The
[drand oracle](../oracle/drand/README.md) answers its requests.

**Requesting.** `requestRandomness(callbackGasLimit)` returns a request id and the drand round assigned to it,
`ROUND_DELAY` (2) rounds after the latest published one, so it is published 3–6 seconds later and nobody can know its
value at request time.
- **From a contract:** implement `IRandomnessConsumer.receiveRandomness(requestId, randomness)`, check that
  `msg.sender` is the oracle contract, and pass a non-zero `callbackGasLimit`.
- **Without a callback** (`callbackGasLimit` 0): wait for `RandomnessDelivered`, then read `randomnessOf(requestId)`.

```solidity
contract Lottery is IRandomnessConsumer {
    DrandOracle immutable oracle;
    uint256 pending;

    function draw() external {
        (pending,) = oracle.requestRandomness(500_000);
    }

    function receiveRandomness(uint256 requestId, bytes32 randomness) external {
        require(msg.sender == address(oracle) && requestId == pending);
        // use randomness
    }
}
```

**Fulfilling.** Anyone can call `fulfill(round, signature, requestIds)` or `verifyRound(round, signature)`. The
contract checks the BLS signature against evmnet's public key with
[randa-mu/bls-solidity](https://github.com/randa-mu/bls-solidity) (pinned in `lib/`; experimental and unaudited by
its authors), so a submitter can't fake randomness. A round's randomness is `sha256(signature)`, the same value
drand's API reports. Verifying a round costs about 200k gas.

**Callbacks** run with exactly the gas their request asked for. One that reverts or runs out of gas doesn't block the
round: `RandomnessDelivered` reports `success = false`, the value stays readable with `randomnessOf()`, and the request
can't be retried, so size the limit generously (see [Gas on the dev chain](#gas-on-the-dev-chain)).

## Proof of process (`ProofOfProcess`)
`src/ProofOfProcess.sol` records how a digital artwork was made as a chain of checkpoint hashes. Only hashes go
on-chain; the snapshots and stroke logs stay off-chain, and the hashes show whether they were changed. The contract
proves the integrity, order and timing of what was recorded. It doesn't prove a human made the work: that judgment is
made off-chain.

It has no admin. Anyone can open a session. Each session has two keys:
- the **artist** (`msg.sender` at `openSession`), who finalizes or withdraws it;
- the **session key**, named by the artist at `openSession`, which alone submits its checkpoints. It's meant to be a
  key the client generates for the session, so checkpoints can be sent while the artist draws without the artist's own
  key (or a wallet confirmation for each one). It may be the artist's address.

The only privileged key is the one that owns the proxy and can upgrade it.

**Flow.** Session ids run from 1 to `sessionCount`.
1. `openSession(sessionKey)` returns a new session id. It is `payable`: any ETH sent goes straight to `sessionKey`
   to pay for the checkpoints' gas, so one artist transaction both opens and funds the session.
2. `submitCheckpoint(sessionId, checkpointHash, prevHead, round, signature)`, sent by the session key, appends a
   checkpoint and returns the new head, `keccak256(abi.encode(prevHead, checkpointHash, round))`. The first
   `prevHead` is zero.
3. `finalizeSession(sessionId, finalWorkPHash, merkleRoot)` closes a session that has at least one checkpoint. It
   stores the final work's perceptual hash and the Merkle root of the session's off-chain data.
4. `withdrawSession(sessionId)` lets the artist mark an open or finalized session as withdrawn. The record stays.

`verifyWork(sessionId)` returns the whole record, and the events (`SessionOpened`, `CheckpointSubmitted`,
`SessionFinalized`, `SessionWithdrawn`) carry everything needed to rebuild a session's chain.

**Checkpoint rules.**
- `prevHead` must equal the session's `chainHead`, so checkpoints can't be reordered, swapped or dropped.
- `round` must be later than the session's previous checkpoint and at most `MAX_ROUND_AGE` (20 rounds, 60 s) behind
  the latest round drand has published (`DrandOracle.currentRound()`). The checkpoint therefore landed on-chain soon
  after that round.
- `signature` is drand's signature for `round`, fetched from drand's API (`/public/<round>`, any evmnet relay). The
  contract passes it to `DrandOracle.verifyRound`, which checks it on-chain and stores the round. That costs about
  200k gas the first time a round is used; later uses of the round skip the check, and `signature` can be empty.
  Anyone can re-check the signatures from DrandOracle's `RoundVerified` events.
- The contract can't see what was hashed. For the checkpoint to provably not exist before `round`, the client must
  include the round's randomness (`sha256(signature)`) in the data it hashes into `checkpointHash`.
