package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"slices"
	"time"

	"github.com/ethereum/go-ethereum/core/types"
)

const (
	// Blocks per eth_getLogs call: public nodes cap the range.
	maxLogRange = 5_000
	// Requests per fulfill transaction, so one batch can't outgrow a block.
	maxBatch   = 50
	maxBackoff = time.Minute
)

type chainAPI interface {
	blockNumber(ctx context.Context) (uint64, error)
	requests(ctx context.Context, from, to uint64) ([]request, error)
	delivered(ctx context.Context, requestID *big.Int) (bool, error)
	fulfill(ctx context.Context, round uint64, signature []byte, ids []*big.Int) (*types.Receipt, error)
}

type beacon interface {
	signature(ctx context.Context, round uint64) ([]byte, error)
}

// oracle watches DrandOracle for randomness requests and, once drand has
// published each requested round, submits the round's signature to fulfill
// them.
type oracle struct {
	chain   chainAPI
	drand   beacon
	genesis uint64 // drand genesis time, unix seconds
	period  uint64 // seconds between rounds
	now     func() time.Time
	log     *slog.Logger

	next     uint64                         // next block to scan for requests
	pending  map[uint64]map[string]*big.Int // round -> request id -> request id
	retryAt  map[uint64]time.Time           // rounds that failed, and when to try again
	failures map[uint64]int
}

func newOracle(c chainAPI, d beacon, genesis, period, startBlock uint64, log *slog.Logger) *oracle {
	return &oracle{
		chain: c, drand: d, genesis: genesis, period: period, now: time.Now, log: log,
		next:     startBlock,
		pending:  map[uint64]map[string]*big.Int{},
		retryAt:  map[uint64]time.Time{},
		failures: map[uint64]int{},
	}
}

func (o *oracle) run(ctx context.Context, interval time.Duration) error {
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		o.step(ctx)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-t.C:
		}
	}
}

func (o *oracle) step(ctx context.Context) {
	if err := o.scan(ctx); err != nil && ctx.Err() == nil {
		o.log.Error("scanning for requests", "from", o.next, "err", err)
	}
	o.fulfillDue(ctx)
}

func (o *oracle) scan(ctx context.Context) error {
	latest, err := o.chain.blockNumber(ctx)
	if err != nil {
		return err
	}
	for o.next <= latest {
		to := min(o.next+maxLogRange-1, latest)
		reqs, err := o.chain.requests(ctx, o.next, to)
		if err != nil {
			return err
		}
		for _, r := range reqs {
			if o.pending[r.round] == nil {
				o.pending[r.round] = map[string]*big.Int{}
			}
			o.pending[r.round][r.id.String()] = r.id
			o.log.Info("randomness requested", "request", r.id, "round", r.round, "due", o.roundTime(r.round).Format(time.RFC3339))
		}
		o.next = to + 1
	}
	return nil
}

func (o *oracle) roundTime(round uint64) time.Time {
	if round == 0 {
		return time.Unix(int64(o.genesis), 0)
	}
	return time.Unix(int64(o.genesis+(round-1)*o.period), 0)
}

func (o *oracle) fulfillDue(ctx context.Context) {
	now := o.now()
	rounds := make([]uint64, 0, len(o.pending))
	for r := range o.pending {
		rounds = append(rounds, r)
	}
	slices.Sort(rounds)

	for _, round := range rounds {
		if ctx.Err() != nil {
			return
		}
		if o.roundTime(round).After(now) {
			break // later rounds aren't due either
		}
		if now.Before(o.retryAt[round]) {
			continue
		}

		err := o.fulfillRound(ctx, round)
		switch {
		case err == nil:
			delete(o.retryAt, round)
			delete(o.failures, round)
		case errors.Is(err, errNotPublished):
			// Due by the clock but not served yet; try again next step.
		case ctx.Err() != nil:
			return
		default:
			o.failures[round]++
			wait := min(time.Second<<o.failures[round], maxBackoff)
			o.retryAt[round] = now.Add(wait)
			o.log.Error("fulfilling round", "round", round, "attempt", o.failures[round], "retry_in", wait, "err", err)
		}
	}
}

// fulfillRound delivers the round to its pending requests that nobody else has
// delivered yet.
func (o *oracle) fulfillRound(ctx context.Context, round uint64) error {
	var ids []*big.Int
	for key, id := range o.pending[round] {
		done, err := o.chain.delivered(ctx, id)
		if err != nil {
			return err
		}
		if done {
			delete(o.pending[round], key)
		} else {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		delete(o.pending, round)
		return nil
	}
	slices.SortFunc(ids, func(a, b *big.Int) int { return a.Cmp(b) })

	sig, err := o.drand.signature(ctx, round)
	if err != nil {
		return err
	}

	for batch := range slices.Chunk(ids, maxBatch) {
		receipt, err := o.chain.fulfill(ctx, round, sig, batch)
		if err != nil {
			return err
		}
		if receipt.Status != types.ReceiptStatusSuccessful {
			return fmt.Errorf("fulfill transaction %s reverted", receipt.TxHash)
		}
		for _, id := range batch {
			delete(o.pending[round], id.String())
		}
		o.log.Info("round fulfilled", "round", round, "requests", len(batch), "tx", receipt.TxHash, "gas", receipt.GasUsed)
	}
	delete(o.pending, round)
	return nil
}
