# Verifier oracle

Judges finalized `ProofOfProcess` sessions and records a verdict (`Pass`, `Fail` or `Inconclusive`) and a short
reason on-chain. See [Verdicts](../README.md#verdicts) for what a verifier oracle does, and
[the contract's docs](../smart-contract/README.md#proof-of-process-proofofprocess) for `submitVerdict`.

> [!NOTE]
> This is an example verifier with a simple, rule-based analysis. Besides its tests with mocks of the chain and of
> IPFS, it has been run against sessions recorded by the Canvas, checking their files against the on-chain hashes,
> but without submitting verdicts and without enough drawings to exercise the analysis rules.

## What it does

The oracle polls the chain every second for `SessionFinalized` events, which act as the requests for verification.
For each one it:

1. reads its own verdict on the session (`verdictsFrom`) and skips the session if that is already `Pass` or `Fail`;
2. reads the session with `verifyWork` and judges it (`judge.go`, below);
3. submits the verdict with `submitVerdict`, signed with `VERIFIER_PRIVATE_KEY` (`submit.go`), and waits for it to be
   included. A verdict and reason identical to the one already on-chain aren't sent again.

A session judged `Inconclusive`, or that couldn't be read, judged or submitted, is tried again after
`ORACLE_RETRY_INTERVAL`, so missing files are picked up once they appear. A later `Pass` or `Fail` replaces the
`Inconclusive` on-chain. A session that was withdrawn meanwhile is dropped.

It keeps no state: on start it rescans from `ORACLE_START_BLOCK`, and the check of its own verdicts keeps it from
judging a session twice. If a chain call fails while scanning, it logs the error and scans the same blocks again on
the next poll. Without `VERIFIER_PRIVATE_KEY` it only logs its verdicts.

Judging has three steps; the first that decides gives the verdict.

1. **Record** (`integrity.go`). The session's `CheckpointSubmitted` events must match its on-chain state: one per
   checkpoint, in order, chaining to its `chainHead`. A mismatch means the chain was misread, so the session is logged
   and not judged.
2. **Files** (`integrity.go`, `files.go`). Each checkpoint's header and slice are fetched from IPFS (see
   [Files](#files)) and hashed as specified in the
   [root README](../README.md#checkpoints), with the slice's position taken from the slices before it, and compared
   with the on-chain `checkpointHash`. Every checkpoint must have the same header, and the log they make up must be
   one the Canvas could have written (known actions, time never going back, values in range).
   - Files missing or the gateway unreachable: **Inconclusive**, retried later.
   - A hash that doesn't match, or an invalid log: **Fail**. This catches a changed byte, a missing, extra or
     reordered slice, and checkpoints copied from another session (the hash binds chain, contract, session and
     artist).
   - A log or renderer version it doesn't know: **Inconclusive**.
3. **Analysis** (`analysis.go`), described below.

Not checked: the final work's perceptual hash. That's out of scope for now (see the root README's
[Limitations](../README.md#limitations)); checking it needs the log replayed with the Canvas's renderer.

## Analysis

A few rules, each looking for input more regular than a hand on real hardware produces. The thresholds are constants
at the top of the rules in `analysis.go`.

| Sign of generated input  | Fires when                                                                                   |
|--------------------------|----------------------------------------------------------------------------------------------|
| Regular point timing     | 99% or more of the intervals between points are the same, and that interval is at least 4 ms |
| Uniform pauses           | the pauses between strokes vary by less than 5% (coefficient of variation)                   |
| Uniform stroke durations | the durations of strokes with two or more points vary by less than 5%                        |
| Constant pen pressure    | at least 5 pen strokes of 5 or more points, and 90% of them never change pressure            |

- Fewer than 10 strokes or 100 points: **Inconclusive**, too little to judge.
- No sign: **Pass**. One sign: **Inconclusive**. Two or more: **Fail**.

The 4 ms floor is there because a 1000 Hz mouse reports steadily every 1 ms; mouse pressure is constant anyway, so
the pressure rule looks only at pens. These rules catch naive scripts, not a careful forger who adds noise, and say
nothing about tracing.

The reason is a short sentence, e.g. "integrity ok (12 checkpoints, 340 actions); 212 strokes, 5160 points over
14.2 min; timing, pauses and pressure vary like hand input", cut to the contract's 1024 bytes.

To try the analysis on logs exported from the Canvas (no integrity check, since an exported log isn't tied to a
record):

```sh
go run . analyse process-log.json...
```

## Files

A session's files are one IPFS folder whose CID the artist records at finalize as `filesCid` (see the
[root README](../README.md#checkpoints)): the sha2-256 digest of the folder's CID. The oracle rebuilds the CID (CIDv1,
dag-pb, sha2-256) from it and reads `<index>/header.json` and `<index>/slice.json` through the gateway at
`ORACLE_IPFS_GATEWAY_URL`.
A file that isn't found, a gateway error or a timeout (30 s) counts as unavailable. Without a gateway every session is
`Inconclusive`.

## Keys

`VERIFIER_PRIVATE_KEY` signs `submitVerdict` and pays its gas; it is the verifier's identity on-chain. Any key works:
whoever runs the oracle supplies it and keeps it funded. Under compose it comes from the root `.env`. Without it the
oracle only logs its verdicts.

## Still to do

- **End-to-end test with verdicts:** run with `VERIFIER_PRIVATE_KEY` set, on enough Canvas drawings to exercise the
  analysis rules.

## Configuration

| Variable                    | Required | Default | Meaning                                                        |
|-----------------------------|----------|---------|----------------------------------------------------------------|
| `ORACLE_RPC_URL`            | yes      |         | Chain JSON-RPC endpoint (compose sets `http://chain:8545`)     |
| `CONTRACT_PROOF_OF_PROCESS` | yes      |         | `ProofOfProcess` proxy address, written to `.env` by `make up` |
| `ORACLE_START_BLOCK`        | no       | `0`     | First block to scan; set to the deploy block on long chains    |
| `ORACLE_IPFS_GATEWAY_URL`   | no       |         | IPFS HTTP gateway (compose sets `http://ipfs:8080`)            |
| `VERIFIER_PRIVATE_KEY`      | no       |         | Key that signs verdicts (see [Keys](#keys)); unset: log only   |
| `ORACLE_RETRY_INTERVAL`     | no       | `5m`    | When to judge an `Inconclusive` or failed session again        |

## Development

```sh
make lint-oracle test-oracle build-oracle
docker compose logs -f oracle
```

The checkpoint hash is tested against the test cases shared with the Canvas,
[`test/data/checkpoint-vectors.json`](../test/data/checkpoint-vectors.json).

The Go bindings in `bindings/` are generated by
[abigen](https://geth.ethereum.org/docs/developers/dapp-developer/native-bindings) from the ABI in
`smart-contract/out`. After changing the contract, regenerate and commit them:

```sh
go generate ./...   # runs forge build, then abigen
```

They're committed so the Docker build, whose context is only this directory, doesn't need Foundry. abigen is pinned in
`tools.mod` so its dependencies stay out of the oracle's `go.mod`.
