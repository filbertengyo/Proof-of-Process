package main

import (
	"context"
	"errors"
	"log/slog"
	"math/big"
	"time"

	"proof-of-process/oracle/bindings"
)

// Blocks per eth_getLogs call: public nodes cap the range.
const maxLogRange = 5_000

// Verdict values, as in ProofOfProcess.Verdict.
const (
	verdictPass         uint8 = 1
	verdictFail         uint8 = 2
	verdictInconclusive uint8 = 3
)

var errNotImplemented = errors.New("judging is not implemented yet")

type chainAPI interface {
	blockNumber(ctx context.Context) (uint64, error)
	finalized(ctx context.Context, from, to uint64) ([]*big.Int, error)
	session(ctx context.Context, id *big.Int) (bindings.ProofOfProcessSession, error)
}

// judgeFunc decides a verdict and a short reason for a finalized session.
type judgeFunc func(ctx context.Context, id *big.Int, s bindings.ProofOfProcessSession) (verdict uint8, reason string, err error)

// judge is where the real verifier goes: fetch the session's files, check them
// against the on-chain hashes, analyse the process, and return Pass, Fail or
// Inconclusive with a short reason.
func judge(context.Context, *big.Int, bindings.ProofOfProcessSession) (uint8, string, error) {
	return 0, "", errNotImplemented
}

// verifier watches ProofOfProcess for SessionFinalized events and judges each
// session. It doesn't submit verdicts yet.
type verifier struct {
	chain chainAPI
	judge judgeFunc
	log   *slog.Logger
	next  uint64 // next block to scan
}

func newVerifier(c chainAPI, j judgeFunc, startBlock uint64, log *slog.Logger) *verifier {
	return &verifier{chain: c, judge: j, log: log, next: startBlock}
}

func (v *verifier) run(ctx context.Context, interval time.Duration) error {
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		if err := v.step(ctx); err != nil && ctx.Err() == nil {
			v.log.Warn("scan failed, retrying", "from_block", v.next, "err", err)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-t.C:
		}
	}
}

// step scans the blocks since the last step and judges the sessions finalized
// in them. A chain error stops it before the failing range, which the next
// step scans again.
func (v *verifier) step(ctx context.Context) error {
	head, err := v.chain.blockNumber(ctx)
	if err != nil {
		return err
	}
	for v.next <= head {
		to := min(v.next+maxLogRange-1, head)
		ids, err := v.chain.finalized(ctx, v.next, to)
		if err != nil {
			return err
		}
		for _, id := range ids {
			v.handle(ctx, id)
		}
		v.next = to + 1
	}
	return nil
}

func (v *verifier) handle(ctx context.Context, id *big.Int) {
	s, err := v.chain.session(ctx, id)
	if err != nil {
		v.log.Error("read session", "session", id, "err", err)
		return
	}
	verdict, reason, err := v.judge(ctx, id, s)
	if err != nil {
		v.log.Warn("session not judged", "session", id, "err", err)
		return
	}
	// TODO: submitVerdict(id, verdict, reason) with the verifier's own key.
	v.log.Info("judged session", "session", id, "verdict", verdict, "reason", reason)
}
