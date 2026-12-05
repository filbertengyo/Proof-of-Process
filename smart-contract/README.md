# Smart Contract

## Deploying
1. Start the dev chain: `docker compose up -d chain`
2. Deploy: `apply contracts` (from the helper shell, see the [root README](../README.md#helper-shell))

This runs `script/Deploy.s.sol` (via `scripts/apply_contract.py` in the repo root) and writes the contract addresses to
`.cache/config/smart-contracts.json` as `{"ContractName": "0xaddress"}`. The frontend,
backend and oracle read that file through their mounted `/config` directory.

By default the deployment is signed with the dev chain's unlocked account. To deploy elsewhere, set:
- `RPC_URL`: chain RPC endpoint (default `http://127.0.0.1:8545`)
- `PRIVATE_KEY`: deployer key

Every contract sits behind an OpenZeppelin `TransparentUpgradeableProxy`, and the addresses in the
file are the proxies. Each run deploys new implementations and upgrades the proxies listed in the file
to them, so addresses and stored state are kept. A contract with no proxy yet (new, or its entry is missing
or not a proxy) gets a new one. Upgrading requires the same deployer key that created the proxy.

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
fresh proxy, remove the contract's entry from `smart-contracts.json`.

### Gas on the dev chain
The geth dev chain charges more gas for storage writes and contract creation than forge's local
simulation expects, so `apply_contract.py` runs `forge script` with `--skip-simulation` to use the
node's own gas estimates. The script itself still runs locally first, so failing steps are caught
before any transaction is sent.
