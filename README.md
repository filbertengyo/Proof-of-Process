# Proof of Process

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

| Variable(s)                                             | Used by                | Notes                                                              |
|---------------------------------------------------------|------------------------|--------------------------------------------------------------------|
| `CHAIN_URL`, `BACKEND_URL`                              | frontend               | Opened by the user's browser, so must be reachable from it         |
| `POSTGRES_*`                                            | backenddb              |                                                                    |
| `RPC_URL`, `PRIVATE_KEY`                                | contract deployment    | Optional; default to the local dev chain and its account           |
| `CONTRACT_<NAME>`                                       | frontend, oracle-drand | Proxy addresses, written by `make up`; don't edit                  |
| `ORACLE_PRIVATE_KEY`, `ORACLE_START_BLOCK`, `DRAND_URL` | oracle-drand           | Optional; see [oracle/drand](oracle/drand/README.md#configuration) |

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
```

`make up` runs in order:
1. Starts the dev chain.
2. Deploys the contracts to it and writes their addresses to `.env`.
3. Starts the other services with that `.env`.

The contract addresses only exist once the chain is up, so start the stack with `make up` rather than
`docker compose up`. If you edit `.env`, `make restart` recreates the services whose config changed and leaves the rest running.

| Service  | Address                 |
|----------|-------------------------|
| Frontend | http://localhost:8080   |
| Backend  | http://localhost:5761   |
| Chain    | http://127.0.0.1:8545   |

The frontend writes the browser-facing variables to `/env.json` when its container starts, so nothing
environment-specific is built into the image (see [frontend/README.md](frontend/README.md#runtime-configuration)).

### Deploying contracts
After changing a contract, run `make contracts`: it redeploys to the running chain and recreates the services
whose addresses changed. See [smart-contract/README.md](smart-contract/README.md#deploying).

## References
- [Oracle implementation tutorial](https://medium.com/@pedrodc/implementing-a-blockchain-oracle-on-ethereum-cedc7e26b49e)
