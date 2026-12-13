package main

import (
	"context"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"

	"proof-of-process/oracle/bindings"
)

var proofOfProcess = bindings.NewProofOfProcess()

// chain reads the ProofOfProcess contract.
type chain struct {
	eth        *ethclient.Client
	contract   common.Address
	startBlock uint64 // no event of the contract is before this block
}

func dialChain(ctx context.Context, url string, contract common.Address, startBlock uint64) (*chain, error) {
	eth, err := ethclient.DialContext(ctx, url)
	if err != nil {
		return nil, err
	}
	code, err := eth.CodeAt(ctx, contract, nil)
	if err != nil {
		return nil, fmt.Errorf("code at %s: %w", contract, err)
	}
	if len(code) == 0 {
		return nil, fmt.Errorf("no contract at %s (deploy with make up)", contract)
	}
	return &chain{eth: eth, contract: contract, startBlock: startBlock}, nil
}

func (c *chain) chainID(ctx context.Context) (*big.Int, error) {
	return c.eth.ChainID(ctx)
}

// checkpoints returns the CheckpointSubmitted events of session id, in order.
func (c *chain) checkpoints(ctx context.Context, id *big.Int) ([]checkpointEvent, error) {
	head, err := c.eth.BlockNumber(ctx)
	if err != nil {
		return nil, err
	}
	topic := proofOfProcess.GetABI().Events[bindings.ProofOfProcessCheckpointSubmittedEventName].ID
	var events []checkpointEvent
	for from := c.startBlock; from <= head; from += maxLogRange {
		logs, err := c.eth.FilterLogs(ctx, ethereum.FilterQuery{
			FromBlock: new(big.Int).SetUint64(from),
			ToBlock:   new(big.Int).SetUint64(min(from+maxLogRange-1, head)),
			Addresses: []common.Address{c.contract},
			Topics:    [][]common.Hash{{topic}, {common.BigToHash(id)}},
		})
		if err != nil {
			return nil, err
		}
		for i := range logs {
			ev, err := proofOfProcess.UnpackCheckpointSubmittedEvent(&logs[i])
			if err != nil {
				return nil, fmt.Errorf("decode CheckpointSubmitted in block %d: %w", logs[i].BlockNumber, err)
			}
			events = append(events, checkpointEvent{index: ev.Index, hash: ev.CheckpointHash, head: ev.ChainHead})
		}
	}
	return events, nil
}

func (c *chain) blockNumber(ctx context.Context) (uint64, error) {
	return c.eth.BlockNumber(ctx)
}

// finalized returns the ids of the sessions finalized in blocks from to to,
// inclusive, in order.
func (c *chain) finalized(ctx context.Context, from, to uint64) ([]*big.Int, error) {
	logs, err := c.eth.FilterLogs(ctx, ethereum.FilterQuery{
		FromBlock: new(big.Int).SetUint64(from),
		ToBlock:   new(big.Int).SetUint64(to),
		Addresses: []common.Address{c.contract},
		Topics:    [][]common.Hash{{proofOfProcess.GetABI().Events[bindings.ProofOfProcessSessionFinalizedEventName].ID}},
	})
	if err != nil {
		return nil, err
	}
	ids := make([]*big.Int, 0, len(logs))
	for i := range logs {
		ev, err := proofOfProcess.UnpackSessionFinalizedEvent(&logs[i])
		if err != nil {
			return nil, fmt.Errorf("decode SessionFinalized in block %d: %w", logs[i].BlockNumber, err)
		}
		ids = append(ids, ev.SessionId)
	}
	return ids, nil
}

func (c *chain) session(ctx context.Context, id *big.Int) (bindings.ProofOfProcessSession, error) {
	out, err := c.eth.CallContract(ctx, ethereum.CallMsg{To: &c.contract, Data: proofOfProcess.PackVerifyWork(id)}, nil)
	if err != nil {
		return bindings.ProofOfProcessSession{}, fmt.Errorf("verifyWork(%s): %w", id, err)
	}
	return proofOfProcess.UnpackVerifyWork(out)
}
