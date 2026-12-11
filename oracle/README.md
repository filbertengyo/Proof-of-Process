# Oracle

## Runtime configuration

The oracle reads the deployed contract addresses from environment variables, one per contract:

```sh
CONTRACT_COUNTER=0xdB7d6AB1f17c6b31909aE466702703dAEf9269Cf
```

The name is `CONTRACT_` followed by the contract's name in upper snake case (`ProofRegistry` becomes
`CONTRACT_PROOF_REGISTRY`).
