#!/usr/bin/env python3
"""Deploy the contracts in smart-contract/script/Deploy.s.sol and write a
{"ContractName": "0xaddress"} mapping to .cache/config/smart-contracts.json.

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
DEFAULT_OUT = ROOT / ".cache" / "config" / "smart-contracts.json"


def run(*args: str, capture: bool = True) -> str:
    result = subprocess.run(
        args, cwd=CONTRACT_DIR, check=True, text=True,
        stdout=subprocess.PIPE if capture else None,
    )
    return result.stdout.strip() if capture else ""


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT
    rpc_url = os.environ.get("RPC_URL", "http://127.0.0.1:8545")

    try:
        chain_id = run("cast", "chain-id", "--rpc-url", rpc_url)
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

    run("forge", "script", DEPLOY_SCRIPT, "--rpc-url", rpc_url, "--broadcast", *signer,
        capture=False)

    broadcast = CONTRACT_DIR / "broadcast" / Path(DEPLOY_SCRIPT).name / chain_id / "run-latest.json"
    transactions = json.loads(broadcast.read_text())["transactions"]
    contracts = {
        tx["contractName"]: tx["contractAddress"]
        for tx in transactions
        if tx.get("transactionType") in ("CREATE", "CREATE2")
    }

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(contracts, indent=2) + "\n")
    print(f"wrote {len(contracts)} contract(s) to {out}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as e:
        sys.exit(e.returncode)
