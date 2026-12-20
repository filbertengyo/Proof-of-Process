package main

// Experiments for the paper. Copied into oracle/ as zz_experiment_test.go while it runs, then removed.
//
//	EXP_DIR=<generated sessions> EXP_OUT=<results.json> go test -run TestExperiment -v -count=1 .
//
// It runs the real verifier (judger.judge: record check, file check against on-chain hashes, log validation,
// analysis) on sessions committed by the Canvas's TypeScript code, on valid copies and on mutated copies.

import (
	"context"
	"encoding/json"
	"fmt"
	"math/big"
	"math/rand"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

type commit struct {
	ChainID   int64    `json:"chainId"`
	Contract  string   `json:"contract"`
	SessionID int64    `json:"sessionId"`
	Artist    string   `json:"artist"`
	Count     int      `json:"count"`
	Hashes    []string `json:"hashes"`
	Heads     []string `json:"heads"`
	ChainHead string   `json:"chainHead"`
	FilesCid  string   `json:"filesCid"`
}

type expSession struct {
	name   string
	commit commit
	files  map[uint64][2][]byte // checkpoint index -> header, slice
	bytes  int
}

type memSrc map[uint64][2][]byte

func (m memSrc) checkpointFiles(_ context.Context, _ [32]byte, index uint64) ([]byte, []byte, error) {
	f, ok := m[index]
	if !ok {
		return nil, nil, fmt.Errorf("%w: checkpoint %d", errUnavailable, index)
	}
	return f[0], f[1], nil
}

func loadSessions(t *testing.T, dir string) []expSession {
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var out []expSession
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, e.Name(), "commit.json"))
		if err != nil {
			t.Fatal(err)
		}
		var c commit
		if err := json.Unmarshal(raw, &c); err != nil {
			t.Fatal(err)
		}
		s := expSession{name: e.Name(), commit: c, files: map[uint64][2][]byte{}}
		for i := 0; i < c.Count; i++ {
			h, err := os.ReadFile(filepath.Join(dir, e.Name(), fmt.Sprint(i), "header.json"))
			if err != nil {
				t.Fatal(err)
			}
			sl, err := os.ReadFile(filepath.Join(dir, e.Name(), fmt.Sprint(i), "slice.json"))
			if err != nil {
				t.Fatal(err)
			}
			s.files[uint64(i)] = [2][]byte{h, sl}
			s.bytes += len(h) + len(sl)
		}
		out = append(out, s)
	}
	return out
}

func (s expSession) events() fakeEvents {
	var ev fakeEvents
	for i := 0; i < s.commit.Count; i++ {
		ev = append(ev, checkpointEvent{
			index: uint64(i),
			hash:  common.HexToHash(s.commit.Hashes[i]),
			head:  common.HexToHash(s.commit.Heads[i]),
		})
	}
	return ev
}

func (s expSession) record() bindings.ProofOfProcessSession {
	return bindings.ProofOfProcessSession{
		Artist:          common.HexToAddress(s.commit.Artist),
		Status:          statusFinalized,
		CheckpointCount: uint64(s.commit.Count),
		ChainHead:       common.HexToHash(s.commit.ChainHead),
		FilesCid:        common.HexToHash(s.commit.FilesCid),
	}
}

func (s expSession) judge(files memSrc) (uint8, string, error) {
	j := &judger{
		chain:    s.events(),
		files:    files,
		chainID:  big.NewInt(s.commit.ChainID),
		contract: common.HexToAddress(s.commit.Contract),
	}
	return j.judge(context.Background(), big.NewInt(s.commit.SessionID), s.record())
}

func copyFiles(m map[uint64][2][]byte) memSrc {
	out := memSrc{}
	for k, v := range m {
		out[k] = [2][]byte{append([]byte(nil), v[0]...), append([]byte(nil), v[1]...)}
	}
	return out
}

// outcome classes
const (
	outFail         = "Fail"
	outInconclusive = "Inconclusive"
	outUndetected   = "Undetected"
)

func classify(verdict uint8, reason string, err error) string {
	if err != nil {
		return "Error: " + err.Error()
	}
	if strings.HasPrefix(reason, "integrity ok") {
		return outUndetected
	}
	switch verdict {
	case verdictFail:
		return outFail
	case verdictInconclusive:
		return outInconclusive
	}
	return outUndetected
}

type mutation struct {
	kind  string
	apply func(r *rand.Rand, s expSession, all []expSession, variant int) (memSrc, bool)
}

func middle(r *rand.Rand, n int) uint64 {
	if n >= 3 {
		return uint64(1 + r.Intn(n-2))
	}
	return uint64(r.Intn(n))
}

var widthRe = regexp.MustCompile(`"width":\d+`)

var mutations = []mutation{
	{"M1 digit of a number in a middle slice changed", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		i := middle(r, s.commit.Count)
		b := m[i][1]
		var pos []int
		for k, c := range b {
			if c >= '0' && c <= '9' {
				pos = append(pos, k)
			}
		}
		k := pos[r.Intn(len(pos))]
		b[k] = '0' + (b[k]-'0'+1+byte(r.Intn(8)))%10
		return m, true
	}},
	{"M1b random bit of a middle slice flipped", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		i := middle(r, s.commit.Count)
		b := m[i][1]
		b[r.Intn(len(b))] ^= 1 << uint(r.Intn(8))
		return m, true
	}},
	{"M2 two checkpoints swapped", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		i := uint64(r.Intn(s.commit.Count))
		j := uint64(r.Intn(s.commit.Count))
		for j == i {
			j = uint64(r.Intn(s.commit.Count))
		}
		m[i], m[j] = m[j], m[i]
		return m, true
	}},
	{"M3a a middle checkpoint's files deleted (hole)", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		delete(m, middle(r, s.commit.Count))
		return m, true
	}},
	{"M3b a middle checkpoint removed, later ones renumbered", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		i := middle(r, s.commit.Count)
		for k := i; k+1 < uint64(s.commit.Count); k++ {
			m[k] = m[k+1]
		}
		delete(m, uint64(s.commit.Count-1))
		return m, true
	}},
	{"M4 files of another session presented as this one's", func(r *rand.Rand, s expSession, all []expSession, v int) (memSrc, bool) {
		var donors []expSession
		for _, o := range all {
			if o.name != s.name && o.commit.Count >= s.commit.Count {
				donors = append(donors, o)
			}
		}
		if len(donors) == 0 {
			return nil, false
		}
		d := donors[v%len(donors)]
		m := memSrc{}
		for i := 0; i < s.commit.Count; i++ {
			m[uint64(i)] = [2][]byte{append([]byte(nil), d.files[uint64(i)][0]...), append([]byte(nil), d.files[uint64(i)][1]...)}
		}
		return m, true
	}},
	{"M5a final slice replaced by another work's final slice", func(r *rand.Rand, s expSession, all []expSession, v int) (memSrc, bool) {
		var donors []expSession
		for _, o := range all {
			if o.name != s.name {
				donors = append(donors, o)
			}
		}
		d := donors[v%len(donors)]
		m := copyFiles(s.files)
		last := uint64(s.commit.Count - 1)
		m[last] = [2][]byte{m[last][0], append([]byte(nil), d.files[uint64(d.commit.Count-1)][1]...)}
		return m, true
	}},
	{"M5b extra stroke appended to the final slice", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		last := uint64(s.commit.Count - 1)
		b := m[last][1]
		extra := fmt.Sprintf(`,{"type":"fill","t":%d,"layer":1,"x":%d,"y":%d,"color":%d}]`, 99_000_000+r.Intn(1000), r.Intn(600), r.Intn(400), r.Intn(0xffffff))
		m[last] = [2][]byte{m[last][0], append(b[:len(b)-1], []byte(extra)...)}
		return m, true
	}},
	{"M6 canvas size in one header changed", func(r *rand.Rand, s expSession, _ []expSession, _ int) (memSrc, bool) {
		m := copyFiles(s.files)
		i := uint64(r.Intn(s.commit.Count))
		h := widthRe.ReplaceAllString(string(m[i][0]), fmt.Sprintf(`"width":%d`, 5000+r.Intn(500)))
		m[i] = [2][]byte{[]byte(h), m[i][1]}
		return m, true
	}},
}

// The final work replaced: the presented final artefact differs from the registered one. Everything else leaves the
// presented final artefact untouched, since it only edits process files.
func baselineDetects(kind string) bool {
	return strings.HasPrefix(kind, "M5")
}

type kindResult struct {
	Kind            string `json:"kind"`
	Cases           int    `json:"cases"`
	Fail            int    `json:"fail"`
	Inconclusive    int    `json:"inconclusive"`
	Undetected      int    `json:"undetected"`
	Other           int    `json:"other"`
	BaselineCaught  int    `json:"baselineCaught"`
	FirstReasons    []string `json:"sampleReasons"`
}

type timing struct {
	Session    string  `json:"session"`
	Checkpoint int     `json:"checkpoints"`
	Bytes      int     `json:"bytes"`
	Runs       int     `json:"runs"`
	MeanMs     float64 `json:"meanMs"`
	MedianMs   float64 `json:"medianMs"`
	MinMs      float64 `json:"minMs"`
	MaxMs      float64 `json:"maxMs"`
	Verdict    string  `json:"verdict"`
	Reason     string  `json:"reason"`
}

func TestExperiment(t *testing.T) {
	dir := os.Getenv("EXP_DIR")
	if dir == "" {
		t.Skip("EXP_DIR not set")
	}
	sessions := loadSessions(t, dir)
	const variants = 10
	res := struct {
		Sessions []map[string]any `json:"sessions"`
		Valid    []map[string]any `json:"valid"`
		Kinds    []kindResult     `json:"kinds"`
		Timing   []timing         `json:"timing"`
	}{}

	// Valid copies: the controls.
	for _, s := range sessions {
		v, reason, err := s.judge(copyFiles(s.files))
		res.Valid = append(res.Valid, map[string]any{
			"session": s.name, "class": classify(v, reason, err), "verdict": verdictNames[v], "reason": reason,
		})
		res.Sessions = append(res.Sessions, map[string]any{"session": s.name, "checkpoints": s.commit.Count, "bytes": s.bytes})
	}

	r := rand.New(rand.NewSource(42))
	for _, m := range mutations {
		kr := kindResult{Kind: m.kind}
		for _, s := range sessions {
			n := variants
			if strings.HasPrefix(m.kind, "M4") || strings.HasPrefix(m.kind, "M5a") {
				n = len(sessions) - 1 // every other session once
			}
			for v := 0; v < n; v++ {
				files, ok := m.apply(r, s, sessions, v)
				if !ok {
					continue
				}
				verdict, reason, err := s.judge(files)
				kr.Cases++
				switch c := classify(verdict, reason, err); {
				case c == outFail:
					kr.Fail++
				case c == outInconclusive:
					kr.Inconclusive++
				case c == outUndetected:
					kr.Undetected++
				default:
					kr.Other++
				}
				if baselineDetects(m.kind) {
					kr.BaselineCaught++
				}
				if len(kr.FirstReasons) < 2 && err == nil {
					kr.FirstReasons = append(kr.FirstReasons, reason)
				}
			}
		}
		res.Kinds = append(res.Kinds, kr)
	}

	// Verification time: 1 warm-up run, then 20 timed runs per valid session, files already in memory.
	for _, s := range sessions {
		files := copyFiles(s.files)
		s.judge(files)
		var ms []float64
		var verdict uint8
		var reason string
		for i := 0; i < 20; i++ {
			start := time.Now()
			verdict, reason, _ = s.judge(files)
			ms = append(ms, float64(time.Since(start).Microseconds())/1000)
		}
		sorted := append([]float64(nil), ms...)
		sort.Float64s(sorted)
		var sum float64
		for _, x := range ms {
			sum += x
		}
		res.Timing = append(res.Timing, timing{
			Session: s.name, Checkpoint: s.commit.Count, Bytes: s.bytes, Runs: len(ms),
			MeanMs: sum / float64(len(ms)), MedianMs: (sorted[9] + sorted[10]) / 2,
			MinMs: sorted[0], MaxMs: sorted[len(sorted)-1], Verdict: verdictNames[verdict], Reason: reason,
		})
	}

	out, _ := json.MarshalIndent(res, "", " ")
	if p := os.Getenv("EXP_OUT"); p != "" {
		if err := os.WriteFile(p, out, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	t.Logf("%s", out)
}
