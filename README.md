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
- `apply contracts`: deploy the smart contracts (see [smart-contract/README.md](smart-contract/README.md#deploying))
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
See [smart-contract/README.md](smart-contract/README.md#deploying).

## References
- [Oracle implementation tutorial](https://medium.com/@pedrodc/implementing-a-blockchain-oracle-on-ethereum-cedc7e26b49e)
