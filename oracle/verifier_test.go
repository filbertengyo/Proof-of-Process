package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"math/big"
	"slices"
	"testing"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

type fakeChain struct {
	head      uint64
	finals    map[uint64][]*big.Int // block -> finalized session ids
	ranges    [][2]uint64
	failRange bool
}

func (f *fakeChain) blockNumber(context.Context) (uint64, error) { return f.head, nil }

func (f *fakeChain) finalized(_ context.Context, from, to uint64) ([]*big.Int, error) {
	if f.failRange {
		return nil, errors.New("rpc down")
	}
	f.ranges = append(f.ranges, [2]uint64{from, to})
	var ids []*big.Int
	for b := from; b <= to; b++ {
		ids = append(ids, f.finals[b]...)
	}
	return ids, nil
}

func (f *fakeChain) session(context.Context, *big.Int) (bindings.ProofOfProcessSession, error) {
	return bindings.ProofOfProcessSession{Status: 2}, nil
}

func quietLog() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func TestStepJudgesFinalizedSessionsInOrder(t *testing.T) {
	c := &fakeChain{head: 12_000, finals: map[uint64][]*big.Int{
		3:     {big.NewInt(1)},
		7_000: {big.NewInt(2), big.NewInt(3)},
	}}
	var judged []int64
	j := func(_ context.Context, id *big.Int, _ bindings.ProofOfProcessSession) (uint8, string, error) {
		judged = append(judged, id.Int64())
		return verdictInconclusive, "stub", nil
	}
	v := newVerifier(c, j, 0, quietLog())

	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if want := []int64{1, 2, 3}; !slices.Equal(judged, want) {
		t.Fatalf("judged %v, want %v", judged, want)
	}
	if want := [][2]uint64{{0, 4_999}, {5_000, 9_999}, {10_000, 12_000}}; !slices.Equal(c.ranges, want) {
		t.Fatalf("scanned %v, want %v", c.ranges, want)
	}

	// Nothing new: the next step scans nothing and judges nothing again.
	c.ranges = nil
	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(c.ranges) != 0 || len(judged) != 3 {
		t.Fatalf("rescanned %v, judged %v", c.ranges, judged)
	}
}

func TestStepRetriesFailedRange(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{5: {big.NewInt(1)}}, failRange: true}
	n := 0
	j := func(context.Context, *big.Int, bindings.ProofOfProcessSession) (uint8, string, error) {
		n++
		return verdictPass, "ok", nil
	}
	v := newVerifier(c, j, 0, quietLog())

	if err := v.step(context.Background()); err == nil {
		t.Fatal("want error")
	}
	if v.next != 0 {
		t.Fatalf("next = %d after a failed scan, want 0", v.next)
	}
	c.failRange = false
	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if n != 1 || v.next != 11 {
		t.Fatalf("judged %d, next %d; want 1, 11", n, v.next)
	}
}

func TestStubJudgeIsNotImplemented(t *testing.T) {
	_, _, err := judge(context.Background(), big.NewInt(1), bindings.ProofOfProcessSession{})
	if !errors.Is(err, errNotImplemented) {
		t.Fatalf("err = %v", err)
	}
}

func TestLoadConfig(t *testing.T) {
	env := map[string]string{
		"ORACLE_RPC_URL":            "http://chain:8545",
		"CONTRACT_PROOF_OF_PROCESS": "0x00000000000000000000000000000000000000aa",
		"ORACLE_START_BLOCK":        "42",
	}
	c, err := loadConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if c.rpcURL != "http://chain:8545" || c.contract != common.HexToAddress("0xaa") || c.startBlock != 42 {
		t.Fatalf("config = %+v", c)
	}

	_, err = loadConfig(func(string) string { return "" })
	if err == nil {
		t.Fatal("want error for missing variables")
	}

	env["CONTRACT_PROOF_OF_PROCESS"] = "nope"
	env["ORACLE_START_BLOCK"] = "x"
	if _, err := loadConfig(func(k string) string { return env[k] }); err == nil {
		t.Fatal("want error for bad values")
	}
}
