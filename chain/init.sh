#!/bin/sh

geth --datadir ./chaindata init /genesis.json
exec geth --datadir ./chaindata --networkid 1000 --http --http.api eth,net,web3 --nodiscover
