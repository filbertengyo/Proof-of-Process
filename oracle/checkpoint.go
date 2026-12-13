package main

import (
	"math/big"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// checkpointTag starts every checkpoint hash; see the root README, "Checkpoints".
const checkpointTag = "PoP-checkpoint-v1"

// domain ties a checkpoint hash to one session.
type domain struct {
	chainID   *big.Int
	contract  common.Address
	sessionID *big.Int
	artist    common.Address
}

var checkpointArgs = func() abi.Arguments {
	var args abi.Arguments
	for _, t := range []string{"string", "uint256", "address", "uint256", "address", "uint64", "uint64", "uint64", "bytes32", "bytes32"} {
		ty, err := abi.NewType(t, "", nil)
		if err != nil {
			panic(err)
		}
		args = append(args, abi.Argument{Type: ty})
	}
	return args
}()

// checkpointHash is the hash the Canvas commits for one checkpoint: header and
// slice are the exact bytes of its two files.
func checkpointHash(d domain, index, firstAction, actionCount uint64, header, slice []byte) common.Hash {
	packed, err := checkpointArgs.Pack(
		checkpointTag, d.chainID, d.contract, d.sessionID, d.artist,
		index, firstAction, actionCount,
		[32]byte(crypto.Keccak256Hash(header)), [32]byte(crypto.Keccak256Hash(slice)),
	)
	if err != nil {
		panic(err) // only on a type mismatch above
	}
	return crypto.Keccak256Hash(packed)
}

// nextHead is the contract's chain head after a checkpoint:
// keccak256(abi.encode(prevHead, checkpointHash)).
func nextHead(prev, checkpoint common.Hash) common.Hash {
	return crypto.Keccak256Hash(prev[:], checkpoint[:])
}
