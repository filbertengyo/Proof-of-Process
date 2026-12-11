package main

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/ethereum/go-ethereum/rpc"

	"proof-of-process/oracle/drand/bindings"
)

var drandOracle = bindings.NewDrandOracle()

// chain talks to the DrandOracle contract and sends the oracle's
// transactions, signed with key, or through the node's unlocked account when
// key is nil (the geth dev chain).
type chain struct {
	eth      *ethclient.Client
	rpc      *rpc.Client
	contract common.Address
	key      *ecdsa.PrivateKey
	from     common.Address
	chainID  *big.Int
}

func dialChain(ctx context.Context, url string, contract common.Address, key *ecdsa.PrivateKey) (*chain, error) {
	rc, err := rpc.DialContext(ctx, url)
	if err != nil {
		return nil, err
	}
	c := &chain{eth: ethclient.NewClient(rc), rpc: rc, contract: contract, key: key}

	if c.chainID, err = c.eth.ChainID(ctx); err != nil {
		return nil, fmt.Errorf("chain id: %w", err)
	}
	code, err := c.eth.CodeAt(ctx, contract, nil)
	if err != nil {
		return nil, fmt.Errorf("code at %s: %w", contract, err)
	}
	if len(code) == 0 {
		return nil, fmt.Errorf("no contract at %s (deploy with make up)", contract)
	}

	if key != nil {
		c.from = crypto.PubkeyToAddress(key.PublicKey)
	} else {
		var accounts []common.Address
		if err := rc.CallContext(ctx, &accounts, "eth_accounts"); err != nil {
			return nil, fmt.Errorf("eth_accounts: %w", err)
		}
		if len(accounts) == 0 {
			return nil, errors.New("node has no unlocked accounts; set ORACLE_PRIVATE_KEY")
		}
		c.from = accounts[0]
	}
	return c, nil
}

func (c *chain) call(ctx context.Context, method string, data []byte) ([]byte, error) {
	out, err := c.eth.CallContract(ctx, ethereum.CallMsg{To: &c.contract, Data: data}, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", method, err)
	}
	return out, nil
}

func (c *chain) chainHash(ctx context.Context) (common.Hash, error) {
	out, err := c.call(ctx, "CHAIN_HASH", drandOracle.PackCHAINHASH())
	if err != nil {
		return common.Hash{}, err
	}
	return drandOracle.UnpackCHAINHASH(out)
}

func (c *chain) genesisTime(ctx context.Context) (uint64, error) {
	out, err := c.call(ctx, "GENESIS_TIME", drandOracle.PackGENESISTIME())
	if err != nil {
		return 0, err
	}
	v, err := drandOracle.UnpackGENESISTIME(out)
	if err != nil {
		return 0, err
	}
	return v.Uint64(), nil
}

func (c *chain) period(ctx context.Context) (uint64, error) {
	out, err := c.call(ctx, "PERIOD", drandOracle.PackPERIOD())
	if err != nil {
		return 0, err
	}
	v, err := drandOracle.UnpackPERIOD(out)
	if err != nil {
		return 0, err
	}
	return v.Uint64(), nil
}

func (c *chain) delivered(ctx context.Context, requestID *big.Int) (bool, error) {
	out, err := c.call(ctx, "requests", drandOracle.PackRequests(requestID))
	if err != nil {
		return false, err
	}
	r, err := drandOracle.UnpackRequests(out)
	if err != nil {
		return false, err
	}
	return r.Delivered, nil
}

type request struct {
	id    *big.Int
	round uint64
}

func (c *chain) requests(ctx context.Context, from, to uint64) ([]request, error) {
	logs, err := c.eth.FilterLogs(ctx, ethereum.FilterQuery{
		FromBlock: new(big.Int).SetUint64(from),
		ToBlock:   new(big.Int).SetUint64(to),
		Addresses: []common.Address{c.contract},
		Topics:    [][]common.Hash{{drandOracle.GetABI().Events[bindings.DrandOracleRandomnessRequestedEventName].ID}},
	})
	if err != nil {
		return nil, err
	}
	reqs := make([]request, 0, len(logs))
	for i := range logs {
		ev, err := drandOracle.UnpackRandomnessRequestedEvent(&logs[i])
		if err != nil {
			return nil, fmt.Errorf("decode RandomnessRequested in block %d: %w", logs[i].BlockNumber, err)
		}
		reqs = append(reqs, request{id: ev.RequestId, round: ev.Round})
	}
	return reqs, nil
}

func (c *chain) fulfill(ctx context.Context, round uint64, signature []byte, ids []*big.Int) (*types.Receipt, error) {
	data, err := drandOracle.TryPackFulfill(round, signature, ids)
	if err != nil {
		return nil, err
	}
	// Estimating also catches a bad signature or request before paying for it.
	gas, err := c.eth.EstimateGas(ctx, ethereum.CallMsg{From: c.from, To: &c.contract, Data: data})
	if err != nil {
		return nil, fmt.Errorf("estimate gas: %w", err)
	}
	// Headroom: the contract checks each callback can get its full gas limit.
	gas += gas / 4

	hash, err := c.send(ctx, data, gas)
	if err != nil {
		return nil, err
	}
	return c.wait(ctx, hash)
}

func (c *chain) send(ctx context.Context, data []byte, gas uint64) (common.Hash, error) {
	if c.key == nil {
		var hash common.Hash
		err := c.rpc.CallContext(ctx, &hash, "eth_sendTransaction", map[string]any{
			"from": c.from,
			"to":   c.contract,
			"data": hexutil.Bytes(data),
			"gas":  hexutil.Uint64(gas),
		})
		return hash, err
	}

	nonce, err := c.eth.PendingNonceAt(ctx, c.from)
	if err != nil {
		return common.Hash{}, fmt.Errorf("nonce: %w", err)
	}
	tip, err := c.eth.SuggestGasTipCap(ctx)
	if err != nil {
		return common.Hash{}, fmt.Errorf("gas tip: %w", err)
	}
	head, err := c.eth.HeaderByNumber(ctx, nil)
	if err != nil {
		return common.Hash{}, fmt.Errorf("head: %w", err)
	}
	feeCap := new(big.Int).Add(tip, new(big.Int).Mul(head.BaseFee, big.NewInt(2)))

	tx, err := types.SignNewTx(c.key, types.LatestSignerForChainID(c.chainID), &types.DynamicFeeTx{
		ChainID:   c.chainID,
		Nonce:     nonce,
		GasTipCap: tip,
		GasFeeCap: feeCap,
		Gas:       gas,
		To:        &c.contract,
		Data:      data,
	})
	if err != nil {
		return common.Hash{}, err
	}
	return tx.Hash(), c.eth.SendTransaction(ctx, tx)
}

func (c *chain) wait(ctx context.Context, hash common.Hash) (*types.Receipt, error) {
	t := time.NewTicker(500 * time.Millisecond)
	defer t.Stop()
	for {
		r, err := c.eth.TransactionReceipt(ctx, hash)
		if err == nil {
			return r, nil
		}
		if !errors.Is(err, ethereum.NotFound) {
			return nil, err
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-t.C:
		}
	}
}

func (c *chain) blockNumber(ctx context.Context) (uint64, error) {
	return c.eth.BlockNumber(ctx)
}
