#!/usr/bin/env python3
"""Deploy the contracts in smart-contract/script/Deploy.s.sol and write a
{"ContractName": "0xproxy"} mapping to .cache/config/smart-contracts.json.

Environment:
  RPC_URL      chain RPC endpoint (default: http://127.0.0.1:8545)
  PRIVATE_KEY  deployer key; if unset, the node's first unlocked account
               (the geth --dev account) is used instead.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACT_DIR = ROOT / "smart-contract"
DEPLOY_SCRIPT = "script/Deploy.s.sol"
DEPLOY_OUTPUT = CONTRACT_DIR / "cache" / "deployments.json"
DEFAULT_OUT = ROOT / ".cache" / "config" / "smart-contracts.json"


def run(*args: str, capture: bool = True, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(
        args, cwd=CONTRACT_DIR, check=True, text=True, env=env,
        stdout=subprocess.PIPE if capture else None,
    )
    return result.stdout.strip() if capture else ""


def recorded_proxies(out: Path) -> dict[str, str]:
    try:
        return json.loads(out.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT
    rpc_url = os.environ.get("RPC_URL", "http://127.0.0.1:8545")

    try:
        run("cast", "chain-id", "--rpc-url", rpc_url)
    except subprocess.CalledProcessError:
        print(f"cannot reach chain at {rpc_url} (is it running? try: docker compose up -d chain)",
              file=sys.stderr)
        return 1

    private_key = os.environ.get("PRIVATE_KEY")
    if private_key:
        signer = ["--private-key", private_key]
    else:
        accounts = json.loads(run("cast", "rpc", "eth_accounts", "--rpc-url", rpc_url))
        if not accounts:
            print("node has no unlocked accounts; set PRIVATE_KEY", file=sys.stderr)
            return 1
        signer = ["--unlocked", "--sender", accounts[0]]

    env = {
        **os.environ,
        **{f"PROXY_{name}": addr for name, addr in recorded_proxies(out).items()},
        "DEPLOY_OUTPUT": str(DEPLOY_OUTPUT),
    }
    DEPLOY_OUTPUT.unlink(missing_ok=True)

    run("forge", "script", DEPLOY_SCRIPT, "--rpc-url", rpc_url, "--broadcast", "--skip-simulation", *signer,
        capture=False, env=env)

    contracts = json.loads(DEPLOY_OUTPUT.read_text())
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(contracts, indent=2) + "\n")
    print(f"wrote {len(contracts)} contract(s) to {out}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as e:
        sys.exit(e.returncode)
