# Smart Contract

## Deploying
`script/Deploy.s.sol` deploys every contract behind an OpenZeppelin `TransparentUpgradeableProxy`. It
reads the addresses of existing proxies from environment variables and writes the resulting proxy addresses
to a JSON file. It doesn't read or write any other config.

### Inputs
| Environment variable | Required | Meaning                                                                  |
|----------------------|----------|--------------------------------------------------------------------------|
| `CONTRACT_<NAME>`    | no       | Existing proxy of the contract `<NAME>`; upgraded instead of replaced    |
| `DEPLOY_OUTPUT`      | yes      | Path of the JSON file to write                                           |

`foundry.toml` only allows the script to write under `cache/` (`fs_permissions`), so `DEPLOY_OUTPUT` must be
in there.

`<NAME>` is the contract's name in upper snake case, prefixed with `CONTRACT_`: `Counter` becomes
`CONTRACT_COUNTER`, `ProofRegistry` becomes `CONTRACT_PROOF_REGISTRY`, `ERC20Token` becomes
`CONTRACT_ERC20_TOKEN` (see `envKey()`). Choose contract names that stay distinct after this conversion.

### Output
`DEPLOY_OUTPUT` gets one entry per deployed contract, keyed the same way, holding its proxy address:

```json
{
  "CONTRACT_COUNTER": "0xdB7d6AB1f17c6b31909aE466702703dAEf9269Cf"
}
```

Feed these back in as environment variables on the next run to upgrade the same proxies.

### Behaviour
Each run deploys new implementations. For each contract:
- `CONTRACT_<NAME>` set to a proxy: the proxy is upgraded to the new implementation, so its address and
  stored state are kept. This needs the same deployer key that created the proxy.
- `CONTRACT_<NAME>` unset, or not a proxy: a new proxy is created.

### Running it directly
```sh
DEPLOY_OUTPUT=$PWD/cache/deployments.json CONTRACT_COUNTER=0x... \
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --skip-simulation \
  --private-key <key>     # or: --unlocked --sender <address>
```

For `--skip-simulation`, see [Gas on the dev chain](#gas-on-the-dev-chain).

### In this repo
You normally don't run it directly. `make up` and `make contracts` call `scripts/apply_contract.py`
in the repo root, which handles everything outside the deploy script:
- Waits for the chain, then picks the signer: `PRIVATE_KEY` if set, otherwise the dev chain's unlocked account.
  It reads `RPC_URL` (default `http://127.0.0.1:8545`), `PRIVATE_KEY` and `CHAIN_WAIT` from the environment
  or the root `.env`.
- Passes the `CONTRACT_*` lines from the root `.env` to the script.
- Writes the output back into `.env`. It replaces the `CONTRACT_*` lines and removes ones for contracts no longer
  deployed. Other lines are left as they are.

See the [root README](../README.md#running-the-stack) for how the services get these values.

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

Proxies never run constructors, so state is set up by numbered **steps** instead: step `n` is a
function guarded by `reinitializer(n)`. Each deploy runs only the steps the proxy hasn't had yet:
a new proxy runs all of them, a proxy at step 1 runs step 2 onwards, and an up-to-date proxy runs none.
The pending steps always run in the same transaction as the proxy's creation or upgrade (through
`multicall` when there are several), so steps can safely take arguments. If any step reverts, the
deploy fails before anything is sent.

Because the proxy keeps its storage across upgrades:
- don't reorder, remove or retype existing state variables; only add new ones at the end
- set state in steps, not the constructor (`immutable` and `constant` values are fine)
- never remove or reorder steps once deployed; the deploy refuses to run if a proxy is past the
  last step defined

### Adding a contract
Add it to `script/Deploy.s.sol`. A contract with no steps is just a `deploy()`:

```solidity
deploy("Counter", type(Counter).creationCode);
```

A contract with steps queues them with `step()`, oldest first, before its `deploy()`:

```solidity
step(abi.encodeCall(Foo.initialize, (owner)));  // 1
step(abi.encodeCall(Foo.migrateV2, (100)));     // 2
address foo = deploy("Foo", type(Foo).creationCode);
```

Use steps only when some state must start non-zero (an owner, a trusted address, a fee); otherwise
deploy with none. Steps can be added later, starting at 1, and must come before their `deploy()`.

`deploy()` returns the proxy address, so it can be passed to later contracts. To start over with a
fresh proxy, leave its `CONTRACT_<NAME>` unset (in this repo, remove its line from the root `.env`).

### Gas on the dev chain
The geth dev chain charges more gas for storage writes and contract creation than forge's local
simulation expects, so run `forge script` with `--skip-simulation` to use the node's own gas
estimates (`make up` does). The script itself still runs locally first, so failing steps are caught
before any transaction is sent.
