#!/usr/bin/env python3
"""Deploy the contracts in smart-contract/script/Deploy.s.sol and record their
proxies in the root .env as CONTRACT_*=0xproxy lines.

The proxies already recorded in .env are upgraded in place; see
smart-contract/README.md.

Settings are read from the environment first, then from .env:
  RPC_URL      chain RPC endpoint (default: http://127.0.0.1:8545)
  PRIVATE_KEY  deployer key; if unset, the node's first unlocked account
               (the geth --dev account) is used instead.
  CHAIN_WAIT   seconds to wait for the chain to answer (default: 30)
"""

import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACT_DIR = ROOT / "smart-contract"
DEPLOY_SCRIPT = "script/Deploy.s.sol"
DEPLOY_OUTPUT = CONTRACT_DIR / "cache" / "deployments.json"
DEFAULT_ENV = ROOT / ".env"

PREFIX = "CONTRACT_"
LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$")


def run(*args: str, capture: bool = True, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(
        args, cwd=CONTRACT_DIR, check=True, text=True, env=env,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.DEVNULL if capture else None,
    )
    return result.stdout.strip() if capture else ""


def read_env(path: Path) -> dict[str, str]:
    values = {}
    try:
        lines = path.read_text().splitlines()
    except FileNotFoundError:
        return values
    for line in lines:
        m = LINE.match(line)
        if not m or line.lstrip().startswith("#"):
            continue
        value = m.group(2)
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        values[m.group(1)] = value
    return values


def write_contracts(path: Path, contracts: dict[str, str]) -> None:
    try:
        lines = path.read_text().splitlines()
    except FileNotFoundError:
        lines = []

    pending = dict(contracts)
    out = []
    for line in lines:
        m = LINE.match(line)
        if m and not line.lstrip().startswith("#") and m.group(1).startswith(PREFIX):
            key = m.group(1)
            if key in pending:
                out.append(f"{key}={pending.pop(key)}")
            continue
        out.append(line)
    out.extend(f"{key}={addr}" for key, addr in sorted(pending.items()))

    path.write_text("\n".join(out) + "\n")


def wait_for_chain(rpc_url: str, timeout: float) -> bool:
    deadline = time.monotonic() + timeout
    while True:
        try:
            run("cast", "chain-id", "--rpc-url", rpc_url)
            return True
        except subprocess.CalledProcessError:
            if time.monotonic() >= deadline:
                return False
            time.sleep(1)


def main() -> int:
    env_file = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_ENV
    dotenv = read_env(env_file)

    def setting(name: str, default: str | None = None) -> str | None:
        return os.environ.get(name) or dotenv.get(name) or default

    rpc_url = setting("RPC_URL", "http://127.0.0.1:8545")
    if not wait_for_chain(rpc_url, float(setting("CHAIN_WAIT", "30"))):
        print(f"cannot reach chain at {rpc_url} (is it running? try: make chain)", file=sys.stderr)
        return 1

    private_key = setting("PRIVATE_KEY")
    if private_key:
        signer = ["--private-key", private_key]
    else:
        accounts = json.loads(run("cast", "rpc", "eth_accounts", "--rpc-url", rpc_url))
        if not accounts:
            print("node has no unlocked accounts; set PRIVATE_KEY", file=sys.stderr)
            return 1
        signer = ["--unlocked", "--sender", accounts[0]]

    env = {k: v for k, v in os.environ.items() if not k.startswith(PREFIX)}
    env.update({k: v for k, v in dotenv.items() if k.startswith(PREFIX)})
    env["DEPLOY_OUTPUT"] = str(DEPLOY_OUTPUT)
    DEPLOY_OUTPUT.unlink(missing_ok=True)

    run("forge", "script", DEPLOY_SCRIPT, "--rpc-url", rpc_url, "--broadcast", "--skip-simulation", *signer,
        capture=False, env=env)

    contracts = json.loads(DEPLOY_OUTPUT.read_text())
    write_contracts(env_file, contracts)
    print(f"wrote {len(contracts)} contract(s) to {env_file}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as e:
        sys.exit(e.returncode)
