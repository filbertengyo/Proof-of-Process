package main

import (
	"context"
	"errors"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

// statusFinalized is ProofOfProcess.SessionStatus.Finalized.
const statusFinalized = 2

// maxReasonLength is the contract's MAX_REASON_LENGTH, in bytes.
const maxReasonLength = 1024

// judger is the example verifier: an integrity check of the session's files
// against the chain, then a rule-based look at the recorded process.
type judger struct {
	chain    checkpointReader
	files    fileSource
	chainID  *big.Int
	contract common.Address
}

type checkpointReader interface {
	checkpoints(ctx context.Context, id *big.Int) ([]checkpointEvent, error)
}

func (j *judger) judge(ctx context.Context, id *big.Int, s bindings.ProofOfProcessSession) (uint8, string, error) {
	if s.Status != statusFinalized {
		return 0, "", fmt.Errorf("%w (status %d)", errNotFinalized, s.Status)
	}
	events, err := j.chain.checkpoints(ctx, id)
	if err != nil {
		return 0, "", err
	}
	if err := checkRecord(s, events); err != nil {
		return 0, "", err
	}
	d := domain{chainID: j.chainID, contract: j.contract, sessionID: id, artist: s.Artist}
	verdict, reason := judgeFiles(ctx, d, s.FilesCid, events, j.files)
	return verdict, truncate(reason, maxReasonLength), nil
}

// judgeFiles gives the verdict for a session whose on-chain record is
// consistent: Inconclusive if its files are missing, Fail if they don't match
// the record or aren't a log the Canvas could have written, and otherwise what
// the analysis finds. The final image's pHash isn't checked yet: its algorithm
// isn't decided.
func judgeFiles(ctx context.Context, d domain, folder [32]byte, events []checkpointEvent, files fileSource) (uint8, string) {
	h, actions, problem, err := checkFiles(ctx, d, folder, events, files)
	switch {
	case errors.Is(err, errUnavailable):
		return verdictInconclusive, err.Error()
	case err != nil:
		return verdictInconclusive, "raw files couldn't be read: " + err.Error()
	case problem != "":
		return verdictFail, problem
	}
	if h.Version != logVersion || h.Renderer != rendererVersion {
		return verdictInconclusive, fmt.Sprintf("log version %d, renderer %d not supported by this verifier", h.Version, h.Renderer)
	}
	if problem := validateLog(h, actions); problem != "" {
		return verdictFail, "invalid log: " + problem
	}
	verdict, reason := analyse(actions)
	return verdict, fmt.Sprintf("integrity ok (%d checkpoints, %d actions); %s", len(events), len(actions), reason)
}

// truncate shortens s to at most n bytes without splitting a UTF-8 character.
func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	cut := n - len("…")
	for cut > 0 && s[cut]&0xC0 == 0x80 {
		cut--
	}
	return s[:cut] + "…"
}
