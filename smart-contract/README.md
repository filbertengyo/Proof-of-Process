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
