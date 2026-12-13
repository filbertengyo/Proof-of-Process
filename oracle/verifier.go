package main

import (
	"context"
	"errors"
	"log/slog"
	"math/big"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

// Blocks per eth_getLogs call: public nodes cap the range.
const maxLogRange = 5_000

// Verdict values, as in ProofOfProcess.Verdict.
const (
	verdictNone         uint8 = 0
	verdictPass         uint8 = 1
	verdictFail         uint8 = 2
	verdictInconclusive uint8 = 3
)

var verdictNames = map[uint8]string{
	verdictNone: "None", verdictPass: "Pass", verdictFail: "Fail", verdictInconclusive: "Inconclusive",
}

// errNotFinalized means the session can't take a verdict (it was withdrawn):
// it is dropped rather than retried.
var errNotFinalized = errors.New("session isn't finalized")

type chainAPI interface {
	blockNumber(ctx context.Context) (uint64, error)
	finalized(ctx context.Context, from, to uint64) ([]*big.Int, error)
	session(ctx context.Context, id *big.Int) (bindings.ProofOfProcessSession, error)
}

// verdictStore reads and submits this verifier's own verdicts on-chain.
type verdictStore interface {
	own(ctx context.Context, id *big.Int) (verdict uint8, reason string, err error)
	submit(ctx context.Context, id *big.Int, verdict uint8, reason string) (common.Hash, error)
}

// judgeFunc decides a verdict and a short reason for a finalized session.
type judgeFunc func(ctx context.Context, id *big.Int, s bindings.ProofOfProcessSession) (verdict uint8, reason string, err error)

// verifier watches ProofOfProcess for SessionFinalized events, judges each
// session and submits its verdict. A session judged Inconclusive, or that
// couldn't be judged or submitted, is tried again after retryEvery.
type verifier struct {
	chain      chainAPI
	judge      judgeFunc
	verdicts   verdictStore // nil: verdicts are only logged
	log        *slog.Logger
	next       uint64 // next block to scan
	retryEvery time.Duration
	retries    map[string]retry
	now        func() time.Time
}

type retry struct {
	id *big.Int
	at time.Time
}

func newVerifier(c chainAPI, j judgeFunc, vs verdictStore, startBlock uint64, retryEvery time.Duration, log *slog.Logger) *verifier {
	return &verifier{
		chain: c, judge: j, verdicts: vs, log: log, next: startBlock,
		retryEvery: retryEvery, retries: map[string]retry{}, now: time.Now,
	}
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

// step judges the sessions whose retry is due, then scans the blocks since the
// last step and judges the sessions finalized in them. A chain error stops the
// scan before the failing range, which the next step scans again.
func (v *verifier) step(ctx context.Context) error {
	now := v.now()
	for key, r := range v.retries {
		if !now.Before(r.at) {
			delete(v.retries, key)
			v.handle(ctx, r.id)
		}
	}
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

func (v *verifier) retryLater(id *big.Int) {
	v.retries[id.String()] = retry{id: id, at: v.now().Add(v.retryEvery)}
}

// handle judges session id and submits the verdict, unless this verifier has
// already given it a Pass or Fail.
func (v *verifier) handle(ctx context.Context, id *big.Int) {
	log := v.log.With("session", id)
	previous, previousReason := verdictNone, ""
	if v.verdicts != nil {
		var err error
		previous, previousReason, err = v.verdicts.own(ctx, id)
		if err != nil {
			log.Warn("read own verdict, will retry", "err", err)
			v.retryLater(id)
			return
		}
		if previous == verdictPass || previous == verdictFail {
			log.Debug("already judged", "verdict", verdictNames[previous])
			return
		}
	}

	s, err := v.chain.session(ctx, id)
	if err != nil {
		log.Warn("read session, will retry", "err", err)
		v.retryLater(id)
		return
	}
	verdict, reason, err := v.judge(ctx, id, s)
	if errors.Is(err, errNotFinalized) {
		log.Info("not judged", "err", err)
		return
	}
	if err != nil {
		log.Warn("not judged, will retry", "err", err)
		v.retryLater(id)
		return
	}
	log = log.With("verdict", verdictNames[verdict], "reason", reason)
	if verdict == verdictInconclusive {
		v.retryLater(id)
	}

	switch {
	case v.verdicts == nil:
		log.Info("judged (not submitted: no verifier key)")
	case verdict == previous && reason == previousReason:
		log.Info("judged, unchanged since last submitted")
	default:
		tx, err := v.verdicts.submit(ctx, id, verdict, reason)
		if err != nil {
			log.Warn("submit verdict, will retry", "tx", tx, "err", err)
			v.retryLater(id)
			return
		}
		log.Info("verdict submitted", "tx", tx)
	}
}
