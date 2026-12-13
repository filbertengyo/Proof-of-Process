package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"slices"
	"strings"
	"testing"
	"time"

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
	v := newVerifier(c, j, nil, 0, time.Minute, quietLog())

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
	v := newVerifier(c, j, nil, 0, time.Minute, quietLog())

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

func TestLoadConfig(t *testing.T) {
	env := map[string]string{
		"ORACLE_RPC_URL":            "http://chain:8545",
		"CONTRACT_PROOF_OF_PROCESS": "0x00000000000000000000000000000000000000aa",
		"ORACLE_START_BLOCK":        "42",
		"ORACLE_IPFS_GATEWAY_URL":   "http://ipfs:8080",
		"VERIFIER_PRIVATE_KEY":      "0x" + strings.Repeat("11", 32),
		"ORACLE_RETRY_INTERVAL":     "30s",
	}
	c, err := loadConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if c.rpcURL != "http://chain:8545" || c.contract != common.HexToAddress("0xaa") || c.startBlock != 42 ||
		c.ipfsGateway != "http://ipfs:8080" || c.key == nil || c.retryEvery != 30*time.Second {
		t.Fatalf("config = %+v", c)
	}

	_, err = loadConfig(func(string) string { return "" })
	if err == nil {
		t.Fatal("want error for missing variables")
	}

	env["CONTRACT_PROOF_OF_PROCESS"] = "nope"
	env["ORACLE_START_BLOCK"] = "x"
	env["VERIFIER_PRIVATE_KEY"] = "0x1234"
	env["ORACLE_RETRY_INTERVAL"] = "soon"
	if _, err := loadConfig(func(k string) string { return env[k] }); err == nil {
		t.Fatal("want error for bad values")
	}
}

func TestLoadConfigDefaults(t *testing.T) {
	env := map[string]string{
		"ORACLE_RPC_URL":            "http://chain:8545",
		"CONTRACT_PROOF_OF_PROCESS": "0x00000000000000000000000000000000000000aa",
	}
	c, err := loadConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if c.key != nil || c.ipfsGateway != "" || c.retryEvery != defaultRetryInterval {
		t.Fatalf("config = %+v", c)
	}
}

// fakeVerdicts mocks the contract's verdict storage for this verifier.
type fakeVerdicts struct {
	stored    map[string][2]string // id -> verdict name, reason
	submitted []string
	failNext  bool
}

func (f *fakeVerdicts) own(_ context.Context, id *big.Int) (uint8, string, error) {
	v := f.stored[id.String()]
	for k, name := range verdictNames {
		if name == v[0] {
			return k, v[1], nil
		}
	}
	return verdictNone, "", nil
}

func (f *fakeVerdicts) submit(_ context.Context, id *big.Int, verdict uint8, reason string) (common.Hash, error) {
	if f.failNext {
		f.failNext = false
		return common.Hash{}, errors.New("nonce too low")
	}
	f.stored[id.String()] = [2]string{verdictNames[verdict], reason}
	f.submitted = append(f.submitted, fmt.Sprintf("%s:%s", id, verdictNames[verdict]))
	return common.Hash{1}, nil
}

// scripted judges each session with the next of its verdicts.
type scripted map[string][]uint8

func (s scripted) judge(_ context.Context, id *big.Int, _ bindings.ProofOfProcessSession) (uint8, string, error) {
	next := s[id.String()]
	if len(next) == 0 {
		return 0, "", errNotFinalized
	}
	s[id.String()] = next[1:]
	return next[0], "because", nil
}

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time { return c.t }

func newTestVerifier(c chainAPI, j judgeFunc, vs verdictStore) (*verifier, *fakeClock) {
	v := newVerifier(c, j, vs, 0, time.Minute, quietLog())
	clock := &fakeClock{t: time.Unix(1_000_000, 0)}
	v.now = clock.now
	return v, clock
}

func TestSubmitsVerdicts(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}, 4: {big.NewInt(2)}}}
	vs := &fakeVerdicts{stored: map[string][2]string{}}
	v, _ := newTestVerifier(c, scripted{"1": {verdictPass}, "2": {verdictFail}}.judge, vs)
	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if want := []string{"1:Pass", "2:Fail"}; !slices.Equal(vs.submitted, want) {
		t.Fatalf("submitted %v, want %v", vs.submitted, want)
	}
	if len(v.retries) != 0 {
		t.Fatalf("retries %v", v.retries)
	}
}

func TestSkipsSessionsAlreadyJudged(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}}}
	vs := &fakeVerdicts{stored: map[string][2]string{"1": {"Fail", "earlier"}}}
	judged := false
	j := func(context.Context, *big.Int, bindings.ProofOfProcessSession) (uint8, string, error) {
		judged = true
		return verdictPass, "", nil
	}
	v, _ := newTestVerifier(c, j, vs)
	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if judged || len(vs.submitted) != 0 {
		t.Fatalf("judged %v, submitted %v", judged, vs.submitted)
	}
}

func TestRetriesInconclusiveSessions(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}}}
	vs := &fakeVerdicts{stored: map[string][2]string{}}
	j := scripted{"1": {verdictInconclusive, verdictInconclusive, verdictPass}}
	v, clock := newTestVerifier(c, j.judge, vs)
	ctx := context.Background()

	_ = v.step(ctx)
	if want := []string{"1:Inconclusive"}; !slices.Equal(vs.submitted, want) {
		t.Fatalf("submitted %v", vs.submitted)
	}
	_ = v.step(ctx) // not due yet
	if len(j["1"]) != 2 {
		t.Fatal("retried before the interval")
	}

	clock.t = clock.t.Add(time.Minute)
	_ = v.step(ctx) // Inconclusive again with the same reason: not submitted again
	if len(vs.submitted) != 1 || len(j["1"]) != 1 {
		t.Fatalf("submitted %v, left %v", vs.submitted, j["1"])
	}

	clock.t = clock.t.Add(time.Minute)
	_ = v.step(ctx) // now Pass: replaces the Inconclusive
	if want := []string{"1:Inconclusive", "1:Pass"}; !slices.Equal(vs.submitted, want) {
		t.Fatalf("submitted %v, want %v", vs.submitted, want)
	}
	if len(v.retries) != 0 {
		t.Fatalf("still retrying %v", v.retries)
	}
}

func TestRetriesFailedSubmissions(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}}}
	vs := &fakeVerdicts{stored: map[string][2]string{}, failNext: true}
	v, clock := newTestVerifier(c, scripted{"1": {verdictPass, verdictPass}}.judge, vs)
	ctx := context.Background()

	_ = v.step(ctx)
	if len(vs.submitted) != 0 || len(v.retries) != 1 {
		t.Fatalf("submitted %v, retries %v", vs.submitted, v.retries)
	}
	clock.t = clock.t.Add(time.Minute)
	_ = v.step(ctx)
	if want := []string{"1:Pass"}; !slices.Equal(vs.submitted, want) {
		t.Fatalf("submitted %v", vs.submitted)
	}
}

func TestDropsSessionsThatArentFinalized(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}}}
	vs := &fakeVerdicts{stored: map[string][2]string{}}
	v, _ := newTestVerifier(c, scripted{}.judge, vs) // judge says: not finalized
	_ = v.step(context.Background())
	if len(vs.submitted) != 0 || len(v.retries) != 0 {
		t.Fatalf("submitted %v, retries %v", vs.submitted, v.retries)
	}
}

func TestWithoutKeyOnlyLogs(t *testing.T) {
	c := &fakeChain{head: 10, finals: map[uint64][]*big.Int{3: {big.NewInt(1)}}}
	v, _ := newTestVerifier(c, scripted{"1": {verdictPass}}.judge, nil)
	if err := v.step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(v.retries) != 0 {
		t.Fatalf("retries %v", v.retries)
	}
}

func TestParseKey(t *testing.T) {
	for _, ok := range []string{strings.Repeat("ab", 32), "0x" + strings.Repeat("ab", 32), " 0x" + strings.Repeat("ab", 32) + "\n"} {
		if _, err := parseKey(ok); err != nil {
			t.Errorf("%q: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "0x12", strings.Repeat("zz", 32)} {
		if _, err := parseKey(bad); err == nil {
			t.Errorf("%q: want error", bad)
		}
	}
}
