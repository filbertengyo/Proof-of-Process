#!/bin/sh
# Fund an account on the dev chain from geth's unlocked --dev account, so it can
# be used as an artist key in the Canvas. Dev chain only: it relies on the node
# holding an unlocked, funded account.
#
#   scripts/dev_account.sh            create a new key, fund it, print it
#   scripts/dev_account.sh 0xADDRESS  fund an existing address
#
# Settings are read from the environment first, then from .env:
#   RPC_URL  chain RPC endpoint (default: http://127.0.0.1:8545)
#   ETH      amount to send, in ether (default: 10)
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)

# The value of $1 in .env, if it is set there.
from_env_file() {
	[ -f "$ROOT/.env" ] || return 0
	sed -n "s/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}$1[[:space:]]*=[[:space:]]*//p" "$ROOT/.env" | tail -n 1
}

RPC_URL=${RPC_URL:-$(from_env_file RPC_URL)}
RPC_URL=${RPC_URL:-http://127.0.0.1:8545}
ETH=${ETH:-10}

if ! cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; then
	echo "no chain answers at $RPC_URL; start it with 'make chain' or 'make up'" >&2
	exit 1
fi

FUNDER=$(cast rpc eth_accounts --rpc-url "$RPC_URL" | tr -d '[]" ' | cut -d, -f1)
if [ -z "$FUNDER" ]; then
	echo "the node at $RPC_URL has no unlocked account to fund from (is it geth --dev?)" >&2
	exit 1
fi

KEY=
if [ $# -gt 0 ]; then
	ADDRESS=$1
	if ! cast to-check-sum-address "$ADDRESS" >/dev/null 2>&1; then
		echo "not an address: $ADDRESS" >&2
		exit 1
	fi
else
	KEY=0x$(openssl rand -hex 32)
	ADDRESS=$(cast wallet address --private-key "$KEY")
fi

TX=$(cast send --async --unlocked --from "$FUNDER" "$ADDRESS" --value "${ETH}ether" \
	--rpc-url "$RPC_URL")
# A geth that has just started answers "transaction indexing is in progress" for
# a while, so keep asking for the receipt.
tries=0
until STATUS=$(cast receipt "$TX" status --rpc-url "$RPC_URL" 2>/dev/null); do
	tries=$((tries + 1))
	if [ "$tries" -ge 30 ]; then
		echo "sent $TX, but no receipt after 30 s" >&2
		exit 1
	fi
	sleep 1
done
case $STATUS in
1* | true*) ;;
*)
	echo "the transfer $TX failed" >&2
	exit 1
	;;
esac

echo "Address:     $ADDRESS"
[ -z "$KEY" ] || echo "Private key: $KEY"
echo "Balance:     $(cast balance "$ADDRESS" --ether --rpc-url "$RPC_URL") ETH"
