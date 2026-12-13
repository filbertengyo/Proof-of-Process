package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

// Shared with the Canvas tests; see the root README, "Checkpoints".
const vectorsPath = "../test/data/checkpoint-vectors.json"

func TestCheckpointHashMatchesSharedTestCases(t *testing.T) {
	data, err := os.ReadFile(vectorsPath)
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		Tag   string `json:"tag"`
		Cases []struct {
			ChainID        string `json:"chainId"`
			Contract       string `json:"contract"`
			SessionID      string `json:"sessionId"`
			Artist         string `json:"artist"`
			Index          uint64 `json:"index"`
			FirstAction    uint64 `json:"firstAction"`
			ActionCount    uint64 `json:"actionCount"`
			Header         string `json:"header"`
			Slice          string `json:"slice"`
			CheckpointHash string `json:"checkpointHash"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if vectors.Tag != checkpointTag || len(vectors.Cases) == 0 {
		t.Fatalf("tag %q, %d cases", vectors.Tag, len(vectors.Cases))
	}
	for _, c := range vectors.Cases {
		chainID, _ := new(big.Int).SetString(c.ChainID, 10)
		sessionID, _ := new(big.Int).SetString(c.SessionID, 10)
		d := domain{chainID, common.HexToAddress(c.Contract), sessionID, common.HexToAddress(c.Artist)}
		got := checkpointHash(d, c.Index, c.FirstAction, c.ActionCount, []byte(c.Header), []byte(c.Slice))
		if got != common.HexToHash(c.CheckpointHash) {
			t.Errorf("case %d: got %s, want %s", c.Index, got, c.CheckpointHash)
		}
	}
}

// A session as the Canvas and the contract would record it.

// memFiles mocks IPFS: files by "<folder hex>/<index>".
type memFiles map[string][2][]byte

// testFolder is the filesCid of the test session: the digest of its folder.
var testFolder = [32]byte{0xf0, 0x1d}

func fileKey(i int) string { return fmt.Sprintf("%x/%d", testFolder, i) }

func (m memFiles) checkpointFiles(_ context.Context, folder [32]byte, index uint64) ([]byte, []byte, error) {
	f, ok := m[fmt.Sprintf("%x/%d", folder, index)]
	if !ok {
		return nil, nil, fmt.Errorf("%w: checkpoint %d", errUnavailable, index)
	}
	return f[0], f[1], nil
}

type fakeEvents []checkpointEvent

func (f fakeEvents) checkpoints(context.Context, *big.Int) ([]checkpointEvent, error) { return f, nil }

var testDomain = domain{
	chainID:   big.NewInt(1337),
	contract:  common.HexToAddress("0x5FbDB2315678afecb367f032d93F642f64180aa3"),
	sessionID: big.NewInt(7),
	artist:    common.HexToAddress("0x70997970C51812dc3A010C7d01b50e0d17dc79C8"),
}

const testHeader = `{"version":2,"renderer":1,"width":640,"height":480}`

// record commits `slices` (JSON arrays of actions) as consecutive checkpoints
// of d's session and returns the session, its events and its files.
func record(t *testing.T, d domain, header string, slices ...[]action) (bindings.ProofOfProcessSession, fakeEvents, memFiles) {
	t.Helper()
	files := memFiles{}
	var events fakeEvents
	var head common.Hash
	first := uint64(0)
	for i, part := range slices {
		slice, err := json.Marshal(part)
		if err != nil {
			t.Fatal(err)
		}
		h := checkpointHash(d, uint64(i), first, uint64(len(part)), []byte(header), slice)
		head = nextHead(head, h)
		events = append(events, checkpointEvent{index: uint64(i), hash: h, head: head})
		files[fileKey(i)] = [2][]byte{[]byte(header), slice}
		first += uint64(len(part))
	}
	s := bindings.ProofOfProcessSession{
		Artist:          d.artist,
		Status:          statusFinalized,
		CheckpointCount: uint64(len(events)),
		ChainHead:       head,
		FilesCid:        testFolder,
	}
	return s, events, files
}

func judgeWith(t *testing.T, s bindings.ProofOfProcessSession, events fakeEvents, files fileSource, id *big.Int) (uint8, string) {
	t.Helper()
	j := &judger{chain: events, files: files, chainID: testDomain.chainID, contract: testDomain.contract}
	v, reason, err := j.judge(context.Background(), id, s)
	if err != nil {
		t.Fatal(err)
	}
	return v, reason
}

func TestJudgePassesAnIntactHandDrawnSession(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	s, events, files := record(t, testDomain, testHeader, actions[:15], actions[15:30], actions[30:])
	v, reason := judgeWith(t, s, events, files, testDomain.sessionID)
	if v != verdictPass || !strings.HasPrefix(reason, "integrity ok (3 checkpoints, 40 actions)") {
		t.Fatalf("got %d %q", v, reason)
	}
}

func TestJudgeFailsTamperedFiles(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	key := fileKey

	tests := []struct {
		name   string
		tamper func(memFiles)
		want   string
	}{
		{"one byte of a slice", func(f memFiles) {
			slice := []byte(strings.Replace(string(f[key(1)][1]), `"t":`, `"t": `, 1))
			f[key(1)] = [2][]byte{f[key(1)][0], slice}
		}, "checkpoint 1 doesn't match its on-chain hash"},
		{"slices swapped", func(f memFiles) {
			f[key(0)], f[key(1)] = f[key(1)], f[key(0)]
		}, "checkpoint 0 doesn't match its on-chain hash"},
		{"an action dropped", func(f memFiles) {
			var part []action
			_ = json.Unmarshal(f[key(2)][1], &part)
			slice, _ := json.Marshal(part[1:])
			f[key(2)] = [2][]byte{f[key(2)][0], slice}
		}, "checkpoint 2 doesn't match its on-chain hash"},
		{"not JSON", func(f memFiles) {
			f[key(0)] = [2][]byte{f[key(0)][0], []byte("nope")}
		}, "checkpoint 0: slice isn't a list of actions"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, events, files := record(t, testDomain, testHeader, actions[:15], actions[15:30], actions[30:])
			tt.tamper(files)
			v, reason := judgeWith(t, s, events, files, testDomain.sessionID)
			if v != verdictFail || !strings.HasPrefix(reason, tt.want) {
				t.Fatalf("got %d %q, want Fail %q", v, reason, tt.want)
			}
		})
	}
}

func TestJudgeFailsCheckpointsCopiedFromAnotherSession(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	s, events, files := record(t, testDomain, testHeader, actions)
	// Another session submits the same hashes and finalizes with the same folder.
	v, reason := judgeWith(t, s, events, files, big.NewInt(8))
	if v != verdictFail || !strings.HasPrefix(reason, "checkpoint 0 doesn't match") {
		t.Fatalf("got %d %q", v, reason)
	}
}

func TestJudgeFailsDifferentHeaders(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	_, _, filesA := record(t, testDomain, testHeader, actions[:20], actions[20:])
	// Commit checkpoint 1 with another header, consistently on-chain.
	other := `{"version":2,"renderer":1,"width":64,"height":48}`
	slice0, slice1 := filesA[fileKey(0)][1], filesA[fileKey(1)][1]
	h0 := checkpointHash(testDomain, 0, 0, 20, []byte(testHeader), slice0)
	h1 := checkpointHash(testDomain, 1, 20, 20, []byte(other), slice1)
	events := fakeEvents{{0, h0, nextHead(common.Hash{}, h0)}, {1, h1, nextHead(nextHead(common.Hash{}, h0), h1)}}
	files := memFiles{fileKey(0): {[]byte(testHeader), slice0}, fileKey(1): {[]byte(other), slice1}}
	s := bindings.ProofOfProcessSession{Artist: testDomain.artist, Status: statusFinalized, CheckpointCount: 2, ChainHead: events[1].head, FilesCid: testFolder}
	v, reason := judgeWith(t, s, events, files, testDomain.sessionID)
	if v != verdictFail || reason != "checkpoint 1 has a different log header" {
		t.Fatalf("got %d %q", v, reason)
	}
}

func TestJudgeInconclusiveWithoutFiles(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	s, events, files := record(t, testDomain, testHeader, actions[:20], actions[20:])
	delete(files, fileKey(1))
	v, reason := judgeWith(t, s, events, files, testDomain.sessionID)
	if v != verdictInconclusive || !strings.Contains(reason, "unavailable") {
		t.Fatalf("got %d %q", v, reason)
	}
	v, _ = judgeWith(t, s, events, noFiles{}, testDomain.sessionID)
	if v != verdictInconclusive {
		t.Fatalf("no source: got %d", v)
	}
}

func TestJudgeFailsAnInvalidLog(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	actions[5].T = actions[4].T // starts before stroke 4 ended
	s, events, files := record(t, testDomain, testHeader, actions)
	v, reason := judgeWith(t, s, events, files, testDomain.sessionID)
	if v != verdictFail || reason != "invalid log: action 5 starts before the previous one ended" {
		t.Fatalf("got %d %q", v, reason)
	}
}

func TestJudgeRejectsAnInconsistentRecord(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(1, 2)), 40)
	s, events, files := record(t, testDomain, testHeader, actions[:20], actions[20:])
	j := &judger{chain: events[:1], files: files, chainID: testDomain.chainID, contract: testDomain.contract}
	if _, _, err := j.judge(context.Background(), testDomain.sessionID, s); err == nil {
		t.Fatal("want an error for a missing event")
	}
	s.Status = 3 // withdrawn
	j.chain = events
	if _, _, err := j.judge(context.Background(), testDomain.sessionID, s); !errors.Is(err, errNotFinalized) {
		t.Fatalf("withdrawn session: err = %v", err)
	}
}

// Logs for the analysis.

// handLog draws n pen strokes with the irregularity of a hand: varying point
// timing, pressure, stroke length and pauses.
func handLog(r *rand.Rand, n int) []action {
	var actions []action
	t := int64(500)
	for range n {
		var pts []point
		pt, pressure := int64(0), int64(400+r.IntN(300))
		for range 8 + r.IntN(30) {
			pressure = max(0, min(1023, pressure+int64(r.IntN(41))-20))
			pts = append(pts, point{X: int64(r.IntN(640)), Y: int64(r.IntN(480)), T: pt, Pressure: pressure})
			pt += int64(3 + r.IntN(10))
		}
		a := action{Type: "stroke", T: t, PointerType: "pen", Points: pts}
		actions = append(actions, a)
		t = a.end() + int64(80+r.IntN(2500))
	}
	return actions
}

// botLog draws n strokes as a script might: every point 8 ms apart, the same
// number of points, the same pause and a constant pressure.
func botLog(n int) []action {
	var actions []action
	t := int64(500)
	for i := range n {
		var pts []point
		for j := range 20 {
			pts = append(pts, point{X: int64(i), Y: int64(j), T: int64(j * 8), Pressure: 512})
		}
		a := action{Type: "stroke", T: t, PointerType: "pen", Points: pts}
		actions = append(actions, a)
		t = a.end() + 300
	}
	return actions
}

func TestAnalyse(t *testing.T) {
	regular := handLog(rand.New(rand.NewPCG(3, 4)), 40)
	for i := range regular {
		for j := range regular[i].Points {
			regular[i].Points[j].T = int64(j * 8)
		}
	}
	tests := []struct {
		name    string
		actions []action
		want    uint8
		reason  string
	}{
		{"hand", handLog(rand.New(rand.NewPCG(5, 6)), 40), verdictPass, "timing, pauses and pressure vary like hand input"},
		{"bot", botLog(40), verdictFail, "4 signs of generated input"},
		{"one sign", regular, verdictInconclusive, "one sign of generated input: 100% of points are exactly 8 ms apart"},
		{"too little", handLog(rand.New(rand.NewPCG(5, 6)), 5), verdictInconclusive, "too little drawing to judge"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if p := validateLog(logHeader{2, 1, 640, 480}, tt.actions); p != "" {
				t.Fatalf("invalid test log: %s", p)
			}
			v, reason := analyse(tt.actions)
			if v != tt.want || !strings.Contains(reason, tt.reason) {
				t.Fatalf("got %d %q, want %d containing %q", v, reason, tt.want, tt.reason)
			}
		})
	}
}

func TestMouseAndOneKilohertzInputIsNotFlagged(t *testing.T) {
	actions := handLog(rand.New(rand.NewPCG(7, 8)), 40)
	for i := range actions {
		actions[i].PointerType = "mouse"
		for j := range actions[i].Points {
			actions[i].Points[j].T = int64(j) // 1 ms apart
			actions[i].Points[j].Pressure = 512
		}
	}
	if v, reason := analyse(actions); v != verdictPass {
		t.Fatalf("got %d %q", v, reason)
	}
}

func TestValidateLog(t *testing.T) {
	ok := []action{{Type: "addLayer"}, {Type: "stroke", T: 10, Points: []point{{T: 0}, {T: 5}}}, {Type: "resume", T: 15}}
	if p := validateLog(logHeader{2, 1, 8, 8}, ok); p != "" {
		t.Fatal(p)
	}
	bad := []struct {
		name string
		edit func([]action)
	}{
		{"unknown type", func(a []action) { a[0].Type = "teleport" }},
		{"point back in time", func(a []action) { a[1].Points[1].T = -1 }},
		{"pressure out of range", func(a []action) { a[1].Points[0].Pressure = 1024 }},
		{"no points", func(a []action) { a[1].Points = nil }},
		{"overlapping actions", func(a []action) { a[2].T = 14 }},
	}
	for _, b := range bad {
		a := make([]action, len(ok))
		copy(a, ok)
		a[1].Points = append([]point(nil), ok[1].Points...)
		b.edit(a)
		if validateLog(logHeader{2, 1, 8, 8}, a) == "" {
			t.Errorf("%s: not detected", b.name)
		}
	}
}

func TestTruncate(t *testing.T) {
	if got := truncate("short", 10); got != "short" {
		t.Fatal(got)
	}
	got := truncate(strings.Repeat("é", 600), maxReasonLength)
	if len(got) > maxReasonLength || !strings.HasSuffix(got, "…") || !strings.HasPrefix(got, "é") {
		t.Fatalf("len %d, %q…", len(got), got[:10])
	}
}

func TestFolderCID(t *testing.T) {
	// The empty UnixFS folder, whose CIDv0 and CIDv1 are well known. A CIDv0 is
	// the bare multihash (0x12 0x20 + digest) in base58.
	v0 := base58Decode(t, "QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn")
	if len(v0) != 34 || v0[0] != 0x12 || v0[1] != 0x20 {
		t.Fatalf("not a sha2-256 multihash: %x", v0)
	}
	got := folderCID([32]byte(v0[2:]))
	if want := "bafybeiczsscdsbs7ffqz55asqdf3smv6klcw3gofszvwlyarci47bgf354"; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func base58Decode(t *testing.T, s string) []byte {
	t.Helper()
	const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
	n := new(big.Int)
	for _, c := range s {
		i := strings.IndexRune(alphabet, c)
		if i < 0 {
			t.Fatalf("bad base58 %q", c)
		}
		n.Mul(n, big.NewInt(58)).Add(n, big.NewInt(int64(i)))
	}
	return n.Bytes()
}

func TestIPFSFiles(t *testing.T) {
	cid := folderCID(testFolder)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ipfs/" + cid + "/0/header.json":
			_, _ = w.Write([]byte("h"))
		case "/ipfs/" + cid + "/0/slice.json":
			_, _ = w.Write([]byte("s"))
		case "/ipfs/" + cid + "/2/header.json":
			w.WriteHeader(http.StatusGatewayTimeout)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	files := newIPFSFiles(srv.URL + "/")
	ctx := context.Background()

	h, s, err := files.checkpointFiles(ctx, testFolder, 0)
	if err != nil || string(h) != "h" || string(s) != "s" {
		t.Fatalf("got %q %q %v", h, s, err)
	}
	for _, index := range []uint64{1, 2} { // not found; gateway timeout
		if _, _, err := files.checkpointFiles(ctx, testFolder, index); !errors.Is(err, errUnavailable) {
			t.Errorf("checkpoint %d: err = %v, want unavailable", index, err)
		}
	}
	srv.Close()
	if _, _, err := files.checkpointFiles(ctx, testFolder, 0); !errors.Is(err, errUnavailable) {
		t.Errorf("gateway down: err = %v, want unavailable", err)
	}
}
