package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
)

const testHash = "04f1e9062b8a81f848fded9c12306733282b2727ecced50032187751166ec8c3"

func drandServer(t *testing.T) *drandClient {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /"+testHash+"/info", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, `{"period":3,"genesis_time":1727521075,"hash":"`+testHash+`","schemeID":"bls-bn254-unchained-on-g1"}`)
	})
	mux.HandleFunc("GET /"+testHash+"/public/1000", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, `{"round":1000,"signature":"06fd59"}`)
	})
	mux.HandleFunc("GET /"+testHash+"/public/1001", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, `{"round":999,"signature":"06fd59"}`)
	})
	mux.HandleFunc("GET /"+testHash+"/public/1002", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "too early", http.StatusTooEarly)
	})
	mux.HandleFunc("GET /"+testHash+"/public/1003", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return newDrandClient(srv.URL+"/", "0x"+testHash)
}

func TestDrandInfo(t *testing.T) {
	info, err := drandServer(t).info(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if info.Period != 3 || info.GenesisTime != 1727521075 {
		t.Fatalf("got %+v", info)
	}
}

func TestDrandSignature(t *testing.T) {
	d := drandServer(t)
	ctx := context.Background()

	sig, err := d.signature(ctx, 1000)
	if err != nil || common.Bytes2Hex(sig) != "06fd59" {
		t.Fatalf("round 1000: %x, %v", sig, err)
	}
	if _, err := d.signature(ctx, 1001); err == nil {
		t.Fatal("round 1001: want error for mismatched round")
	}
	if _, err := d.signature(ctx, 1002); !errors.Is(err, errNotPublished) {
		t.Fatalf("round 1002: want errNotPublished, got %v", err)
	}
	if _, err := d.signature(ctx, 1003); err == nil || errors.Is(err, errNotPublished) {
		t.Fatalf("round 1003: want a server error, got %v", err)
	}
}

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoadConfig(t *testing.T) {
	cfg, err := loadConfig(env(map[string]string{
		"ORACLE_RPC_URL":        "http://chain:8545",
		"CONTRACT_DRAND_ORACLE": "0xdB7d6AB1f17c6b31909aE466702703dAEf9269Cf",
		"ORACLE_PRIVATE_KEY":    "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
		"ORACLE_START_BLOCK":    "12",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.key == nil || cfg.startBlock != 12 || cfg.drandURL != "https://api.drand.sh" {
		t.Fatalf("got %+v", cfg)
	}
}

func TestLoadConfig_Errors(t *testing.T) {
	if _, err := loadConfig(env(nil)); err == nil {
		t.Fatal("want error for missing variables")
	}
	_, err := loadConfig(env(map[string]string{
		"ORACLE_RPC_URL":        "http://chain:8545",
		"CONTRACT_DRAND_ORACLE": "nope",
		"ORACLE_PRIVATE_KEY":    "nope",
		"ORACLE_START_BLOCK":    "-1",
	}))
	if err == nil {
		t.Fatal("want error for bad values")
	}
}

type fakeChain struct {
	block     uint64
	logs      map[uint64][]request // block -> requests
	done      map[string]bool
	fulfilled []fulfillCall
	fail      error
	reverted  bool
}

type fulfillCall struct {
	round uint64
	ids   []string
}

func (f *fakeChain) blockNumber(context.Context) (uint64, error) { return f.block, nil }

func (f *fakeChain) requests(_ context.Context, from, to uint64) ([]request, error) {
	var out []request
	for b := from; b <= to; b++ {
		out = append(out, f.logs[b]...)
	}
	return out, nil
}

func (f *fakeChain) delivered(_ context.Context, id *big.Int) (bool, error) {
	return f.done[id.String()], nil
}

func (f *fakeChain) fulfill(_ context.Context, round uint64, _ []byte, ids []*big.Int) (*types.Receipt, error) {
	if f.fail != nil {
		return nil, f.fail
	}
	call := fulfillCall{round: round}
	for _, id := range ids {
		call.ids = append(call.ids, id.String())
	}
	f.fulfilled = append(f.fulfilled, call)
	if f.reverted {
		return &types.Receipt{Status: types.ReceiptStatusFailed}, nil
	}
	for _, id := range ids {
		f.done[id.String()] = true
	}
	return &types.Receipt{Status: types.ReceiptStatusSuccessful}, nil
}

type fakeDrand struct{ published uint64 }

func (f *fakeDrand) signature(_ context.Context, round uint64) ([]byte, error) {
	if round > f.published {
		return nil, errNotPublished
	}
	return []byte{byte(round)}, nil
}

const genesis, period = 1_000, 3

func newTestOracle(c *fakeChain, d *fakeDrand, now *time.Time) *oracle {
	o := newOracle(c, d, genesis, period, 0, slog.New(slog.NewTextHandler(io.Discard, nil)))
	o.now = func() time.Time { return *now }
	return o
}

func req(id int64, round uint64) request { return request{id: big.NewInt(id), round: round} }

func at(round uint64) time.Time { return time.Unix(genesis+int64(round-1)*period, 0) }

func TestOracle_FulfilsDueRoundsInBatches(t *testing.T) {
	c := &fakeChain{block: 3, done: map[string]bool{}, logs: map[uint64][]request{
		1: {req(1, 10), req(2, 10)},
		3: {req(3, 11)},
	}}
	d := &fakeDrand{published: 100}
	now := at(10)
	o := newTestOracle(c, d, &now)

	o.step(context.Background())
	// Round 11 isn't due yet.
	want := []fulfillCall{{round: 10, ids: []string{"1", "2"}}}
	if !slices.EqualFunc(c.fulfilled, want, eqCall) {
		t.Fatalf("got %+v, want %+v", c.fulfilled, want)
	}

	now = at(11)
	o.step(context.Background())
	want = append(want, fulfillCall{round: 11, ids: []string{"3"}})
	if !slices.EqualFunc(c.fulfilled, want, eqCall) {
		t.Fatalf("got %+v, want %+v", c.fulfilled, want)
	}
	if len(o.pending) != 0 {
		t.Fatalf("pending left: %v", o.pending)
	}
}

func TestOracle_SkipsRequestsDeliveredByOthers(t *testing.T) {
	c := &fakeChain{block: 1, done: map[string]bool{"1": true}, logs: map[uint64][]request{
		1: {req(1, 10), req(2, 10)},
	}}
	now := at(10)
	o := newTestOracle(c, &fakeDrand{published: 100}, &now)
	o.step(context.Background())

	want := []fulfillCall{{round: 10, ids: []string{"2"}}}
	if !slices.EqualFunc(c.fulfilled, want, eqCall) {
		t.Fatalf("got %+v, want %+v", c.fulfilled, want)
	}
}

func TestOracle_WaitsForDrandToPublish(t *testing.T) {
	c := &fakeChain{block: 1, done: map[string]bool{}, logs: map[uint64][]request{1: {req(1, 10)}}}
	d := &fakeDrand{published: 9}
	now := at(10)
	o := newTestOracle(c, d, &now)

	o.step(context.Background())
	if len(c.fulfilled) != 0 || len(o.retryAt) != 0 {
		t.Fatalf("fulfilled %v before drand published; retryAt %v", c.fulfilled, o.retryAt)
	}
	d.published = 10
	o.step(context.Background())
	if len(c.fulfilled) != 1 {
		t.Fatalf("not fulfilled after drand published")
	}
}

func TestOracle_BacksOffAfterFailure(t *testing.T) {
	c := &fakeChain{block: 1, done: map[string]bool{}, logs: map[uint64][]request{1: {req(1, 10)}},
		fail: errors.New("rpc down")}
	now := at(10)
	o := newTestOracle(c, &fakeDrand{published: 100}, &now)

	o.step(context.Background())
	if o.failures[10] != 1 || !o.retryAt[10].After(now) {
		t.Fatalf("no backoff recorded: %v %v", o.failures, o.retryAt)
	}

	c.fail = nil
	o.step(context.Background()) // still backing off
	if len(c.fulfilled) != 0 {
		t.Fatal("retried before the backoff ended")
	}

	now = o.retryAt[10]
	o.step(context.Background())
	if len(c.fulfilled) != 1 || len(o.retryAt) != 0 || len(o.failures) != 0 {
		t.Fatalf("not retried or backoff not cleared: %v %v %v", c.fulfilled, o.retryAt, o.failures)
	}
}

func TestOracle_RetriesRevertedTransaction(t *testing.T) {
	c := &fakeChain{block: 1, done: map[string]bool{}, logs: map[uint64][]request{1: {req(1, 10)}}, reverted: true}
	now := at(10)
	o := newTestOracle(c, &fakeDrand{published: 100}, &now)

	o.step(context.Background())
	if len(o.pending[10]) != 1 || o.failures[10] != 1 {
		t.Fatalf("reverted round not kept for retry: %v %v", o.pending, o.failures)
	}
}

func TestOracle_SplitsLargeRounds(t *testing.T) {
	var reqs []request
	for i := range maxBatch + 1 {
		reqs = append(reqs, req(int64(i+1), 10))
	}
	c := &fakeChain{block: 1, done: map[string]bool{}, logs: map[uint64][]request{1: reqs}}
	now := at(10)
	o := newTestOracle(c, &fakeDrand{published: 100}, &now)
	o.step(context.Background())

	if len(c.fulfilled) != 2 || len(c.fulfilled[0].ids) != maxBatch || len(c.fulfilled[1].ids) != 1 {
		t.Fatalf("got %d batches", len(c.fulfilled))
	}
}

func TestOracle_ScansInRanges(t *testing.T) {
	c := &fakeChain{block: maxLogRange*2 + 5, done: map[string]bool{}, logs: map[uint64][]request{
		maxLogRange + 7: {req(1, 10)},
	}}
	now := at(1)
	o := newTestOracle(c, &fakeDrand{}, &now)
	if err := o.scan(context.Background()); err != nil {
		t.Fatal(err)
	}
	if o.next != c.block+1 || len(o.pending[10]) != 1 {
		t.Fatalf("next %d, pending %v", o.next, o.pending)
	}
}

func eqCall(a, b fulfillCall) bool { return a.round == b.round && slices.Equal(a.ids, b.ids) }

func TestDrandInfo_RejectsOtherNetwork(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, `{"period":30,"genesis_time":1,"hash":"8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce"}`)
	}))
	defer srv.Close()
	if _, err := newDrandClient(srv.URL, testHash).info(context.Background()); err == nil {
		t.Fatal("want error when drand serves another network")
	}
}
