# Proof of Process

## Prerequisites
- Docker and Docker Compose
- Node and NPM
- Go toolchain
- Foundry (`forge`, `cast`)
- Python 3

## Development

### Helper shell
Source the helpers from the repo root:

```sh
. ./source
```

This exports `UID`/`GID` for Docker Compose and adds:
- `on <dir> <command...>`: run a command inside a repo subdirectory, e.g. `on smart-contract forge test`
- `apply contracts`: deploy the smart contracts (see below)
- `deactivate`: remove the helpers again

### Running the stack
```sh
docker compose up -d
```

| Service  | Address                 |
|----------|-------------------------|
| Frontend | http://localhost:8080   |
| Backend  | http://localhost:5761   |
| Chain    | http://127.0.0.1:8545   |

The frontend loads service endpoints at runtime from `frontend/endpoints.json` (mounted at `/config/endpoints.json`),
so routing isn't baked into the image.

### Deploying contracts
1. Start the dev chain: `docker compose up -d chain`
2. Deploy: `apply contracts`

This runs `smart-contract/script/Deploy.s.sol` and writes the deployed addresses to
`.cache/config/smart-contracts.json` as `{"ContractName": "0xaddress"}`. The frontend,
backend and oracle read that file through their mounted `/config` directory.

By default the deployment is signed with the dev chain's unlocked account. To deploy elsewhere, set:
- `RPC_URL`: chain RPC endpoint (default `http://127.0.0.1:8545`)
- `PRIVATE_KEY`: deployer key

Each run deploys fresh contracts and overwrites the file. To deploy a new contract, add it to `Deploy.s.sol`.

## References
- [Oracle implementation tutorial](https://medium.com/@pedrodc/implementing-a-blockchain-oracle-on-ethereum-cedc7e26b49e)
