package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"

	"github.com/ethereum/go-ethereum/common"

	"proof-of-process/oracle/bindings"
)

// checkpointEvent is one CheckpointSubmitted event of a session.
type checkpointEvent struct {
	index uint64
	hash  common.Hash
	head  common.Hash
}

// checkRecord checks the session's events against its on-chain state: one
// event per checkpoint, in order, chaining up to the stored chain head. A
// mismatch means the chain was read wrongly, not that the artist cheated, so
// it is an error rather than a verdict.
func checkRecord(s bindings.ProofOfProcessSession, events []checkpointEvent) error {
	if uint64(len(events)) != s.CheckpointCount {
		return fmt.Errorf("found %d CheckpointSubmitted events, session has %d checkpoints", len(events), s.CheckpointCount)
	}
	var head common.Hash
	for i, ev := range events {
		head = nextHead(head, ev.hash)
		if ev.index != uint64(i) || ev.head != head {
			return fmt.Errorf("CheckpointSubmitted %d doesn't chain (index %d)", i, ev.index)
		}
	}
	if head != common.Hash(s.ChainHead) {
		return fmt.Errorf("events chain to %s, session's head is %s", head, common.Hash(s.ChainHead))
	}
	return nil
}

// checkFiles fetches every checkpoint's files from the session's folder (its
// filesCid) and checks them against the on-chain hashes, then returns the
// whole log they make up. A non-empty problem means the files don't match what
// was committed (Fail); an error wrapping errUnavailable means they couldn't be
// fetched (Inconclusive).
func checkFiles(ctx context.Context, d domain, folder [32]byte, events []checkpointEvent, files fileSource) (h logHeader, actions []action, problem string, err error) {
	var firstHeader []byte
	for i, ev := range events {
		header, slice, err := files.checkpointFiles(ctx, folder, ev.index)
		if err != nil {
			return h, nil, "", fmt.Errorf("checkpoint %d: %w", i, err)
		}
		var part []action
		if err := json.Unmarshal(slice, &part); err != nil {
			return h, nil, fmt.Sprintf("checkpoint %d: slice isn't a list of actions (%v)", i, err), nil
		}
		if len(part) == 0 {
			return h, nil, fmt.Sprintf("checkpoint %d is empty", i), nil
		}
		// The slice's position follows from the slices before it, so a missing,
		// extra or reordered slice changes the hash.
		want := checkpointHash(d, ev.index, uint64(len(actions)), uint64(len(part)), header, slice)
		if want != ev.hash {
			return h, nil, fmt.Sprintf("checkpoint %d doesn't match its on-chain hash", i), nil
		}
		if i == 0 {
			firstHeader = header
		} else if !bytes.Equal(header, firstHeader) {
			return h, nil, fmt.Sprintf("checkpoint %d has a different log header", i), nil
		}
		actions = append(actions, part...)
	}
	if err := json.Unmarshal(firstHeader, &h); err != nil {
		return h, nil, fmt.Sprintf("log header isn't valid (%v)", err), nil
	}
	return h, actions, "", nil
}
