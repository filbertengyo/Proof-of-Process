# Frontend

## Runtime configuration

Nothing environment-specific is built into the bundle. When the container starts,
[`scripts/generate-env-json.sh`](scripts/generate-env-json.sh) writes its whole environment to `env.json`,
and the app fetches `/env.json` from its own origin before it renders:

```json
{
  "BACKEND_URL": "http://localhost:5761",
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

| Variable          | Contents                                                                     |
|-------------------|------------------------------------------------------------------------------|
| `CHAIN_URL`       | The chain's JSON-RPC endpoint. The chain ID is read from it with `eth_chainId` |
| `BACKEND_URL`     | The backend API                                                              |
| `CONTRACT_<NAME>` | A contract's proxy address, written to the root `.env` by `make up`         |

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
      - BACKEND_URL
      - CONTRACT_*
```

Or with `docker run`:

```sh
docker run -p 80:80 --env-file .env proof-of-process-frontend
```

## Development

The dev setup (`Dev.Dockerfile`, run by the root `compose.yaml`) serves the app with Vite. The container writes
`public/env.json` before starting Vite, which serves `public/` at the site root, so the URL is the same as in
production. `public/env.json` is generated, so it is git-ignored.

To run Vite outside Docker, generate the file from the root `.env` first:

```sh
(set -a; . ../.env; sh scripts/generate-env-json.sh public/env.json) && npm run dev
```
