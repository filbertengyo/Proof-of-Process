package main

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
)

// receiptPoll is how often a sent transaction is checked for inclusion, and
// receiptTimeout how long to wait for it.
const (
	receiptPoll    = time.Second
	receiptTimeout = 2 * time.Minute
)

// parseKey reads a hex private key, with or without 0x.
func parseKey(hex string) (*ecdsa.PrivateKey, error) {
	key, err := crypto.HexToECDSA(strings.TrimPrefix(strings.TrimSpace(hex), "0x"))
	if err != nil {
		return nil, errors.New("not a hex private key")
	}
	return key, nil
}

// verdictWriter reads and submits this verifier's verdicts, signing with its
// own key.
type verdictWriter struct {
	chain *chain
	key   *ecdsa.PrivateKey
	from  common.Address
	id    *big.Int // chain id
}

func newVerdictWriter(c *chain, key *ecdsa.PrivateKey, chainID *big.Int) *verdictWriter {
	return &verdictWriter{chain: c, key: key, from: crypto.PubkeyToAddress(key.PublicKey), id: chainID}
}

// own returns this verifier's current verdict on session id, or verdictNone.
func (w *verdictWriter) own(ctx context.Context, id *big.Int) (uint8, string, error) {
	c := w.chain
	out, err := c.eth.CallContract(ctx, ethereum.CallMsg{To: &c.contract, Data: proofOfProcess.PackVerdictsFrom(id, []common.Address{w.from})}, nil)
	if err != nil {
		return 0, "", fmt.Errorf("verdictsFrom(%s): %w", id, err)
	}
	records, err := proofOfProcess.UnpackVerdictsFrom(out)
	if err != nil || len(records) != 1 {
		return 0, "", fmt.Errorf("verdictsFrom(%s): unexpected result (%v)", id, err)
	}
	return records[0].Verdict, records[0].Reason, nil
}

// submit sends submitVerdict and waits until it is included.
func (w *verdictWriter) submit(ctx context.Context, id *big.Int, verdict uint8, reason string) (common.Hash, error) {
	c := w.chain
	data := proofOfProcess.PackSubmitVerdict(id, verdict, reason)
	nonce, err := c.eth.PendingNonceAt(ctx, w.from)
	if err != nil {
		return common.Hash{}, fmt.Errorf("nonce: %w", err)
	}
	tip, err := c.eth.SuggestGasTipCap(ctx)
	if err != nil {
		return common.Hash{}, fmt.Errorf("gas tip: %w", err)
	}
	head, err := c.eth.HeaderByNumber(ctx, nil)
	if err != nil {
		return common.Hash{}, fmt.Errorf("latest header: %w", err)
	}
	baseFee := head.BaseFee
	if baseFee == nil {
		baseFee = new(big.Int)
	}
	// Estimating also runs the call, so a verdict the contract would reject
	// (say the session was withdrawn meanwhile) fails here, before paying gas.
	gas, err := c.eth.EstimateGas(ctx, ethereum.CallMsg{From: w.from, To: &c.contract, Data: data})
	if err != nil {
		return common.Hash{}, fmt.Errorf("estimate gas: %w", err)
	}
	tx, err := types.SignNewTx(w.key, types.LatestSignerForChainID(w.id), &types.DynamicFeeTx{
		ChainID:   w.id,
		Nonce:     nonce,
		GasTipCap: tip,
		GasFeeCap: new(big.Int).Add(tip, new(big.Int).Mul(baseFee, big.NewInt(2))),
		Gas:       gas * 12 / 10,
		To:        &c.contract,
		Data:      data,
	})
	if err != nil {
		return common.Hash{}, err
	}
	if err := c.eth.SendTransaction(ctx, tx); err != nil {
		return common.Hash{}, fmt.Errorf("send: %w", err)
	}

	ctx, cancel := context.WithTimeout(ctx, receiptTimeout)
	defer cancel()
	for {
		receipt, err := c.eth.TransactionReceipt(ctx, tx.Hash())
		if err == nil {
			if receipt.Status != types.ReceiptStatusSuccessful {
				return tx.Hash(), fmt.Errorf("transaction %s reverted", tx.Hash())
			}
			return tx.Hash(), nil
		}
		if !errors.Is(err, ethereum.NotFound) {
			return tx.Hash(), fmt.Errorf("receipt: %w", err)
		}
		select {
		case <-ctx.Done():
			return tx.Hash(), fmt.Errorf("transaction %s not included: %w", tx.Hash(), ctx.Err())
		case <-time.After(receiptPoll):
		}
	}
}
