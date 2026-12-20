# Experiments

Experiments for the paper: do mutated copies of a recorded session get caught by the verifier, how long does verification take, and what do different checkpoint rules cost.

- `logs/` – 11 process logs (`drawing-01…11.json`) exported from the Canvas by one author.
- `gen.ts` – cuts each log into checkpoints and hashes them with the Canvas's own code (`frontend/src`), then writes header/slice/commit files.
- `experiment_test.go` – Go test that runs the real oracle `judger.judge` on valid sessions and 9 kinds of mutation, and times verification.
- `run.sh` – runs everything (Git Bash on Windows; needs node 24+, `cd frontend && npm ci`, and Docker).
- `results/` – `results.json` (verdicts, timing) and `frequency.txt` (checkpoint rules) from the last run.

```
bash experiments/run.sh
```

Without `logs/*.json`, `gen.ts` generates synthetic sessions instead. `LOGS=<folder>` overrides the log folder. No chain or IPFS is used; the commitments are computed locally.
