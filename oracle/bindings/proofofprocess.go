// Code generated via abigen V2 - DO NOT EDIT.
// This file is a generated binding and any manual changes will be lost.

package bindings

import (
	"bytes"
	"errors"
	"math/big"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/accounts/abi/bind/v2"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
)

// Reference imports to suppress errors if they are not otherwise used.
var (
	_ = bytes.Equal
	_ = errors.New
	_ = big.NewInt
	_ = common.Big1
	_ = types.BloomLookup
	_ = abi.ConvertType
)

// ProofOfProcessSession is an auto generated low-level Go binding around an user-defined struct.
type ProofOfProcessSession struct {
	Artist          common.Address
	StartedAt       uint64
	SessionKey      common.Address
	Status          uint8
	CheckpointCount uint64
	FinalizedAt     uint64
	ChainHead       [32]byte
	FinalWorkPHash  [32]byte
	FilesCid        [32]byte
}

// ProofOfProcessVerdictRecord is an auto generated low-level Go binding around an user-defined struct.
type ProofOfProcessVerdictRecord struct {
	Verifier  common.Address
	Verdict   uint8
	Timestamp uint64
	Reason    string
}

// ProofOfProcessMetaData contains all meta data concerning the ProofOfProcess contract.
var ProofOfProcessMetaData = bind.MetaData{
	ABI: "[{\"type\":\"function\",\"name\":\"MAX_REASON_LENGTH\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"PHASH_CHUNKS\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"PHASH_CHUNK_BITS\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"PHASH_INDEX_VERSION\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"finalizeSession\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"finalWorkPHash\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"filesCid\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"outputs\":[],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"multicall\",\"inputs\":[{\"name\":\"data\",\"type\":\"bytes[]\",\"internalType\":\"bytes[]\"}],\"outputs\":[{\"name\":\"results\",\"type\":\"bytes[]\",\"internalType\":\"bytes[]\"}],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"openSession\",\"inputs\":[{\"name\":\"sessionKey\",\"type\":\"address\",\"internalType\":\"address\"}],\"outputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"payable\"},{\"type\":\"function\",\"name\":\"phashChunk\",\"inputs\":[{\"name\":\"pHash\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"index\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"pure\"},{\"type\":\"function\",\"name\":\"phashChunkKey\",\"inputs\":[{\"name\":\"index\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"value\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"pure\"},{\"type\":\"function\",\"name\":\"sessionCount\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"submitCheckpoint\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"checkpointHash\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"prevHead\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"outputs\":[{\"name\":\"newHead\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"submitVerdict\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"verdict\",\"type\":\"uint8\",\"internalType\":\"enumProofOfProcess.Verdict\"},{\"name\":\"reason\",\"type\":\"string\",\"internalType\":\"string\"}],\"outputs\":[],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"verdictCountOf\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"verdictCounts\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"pass\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"fail\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"inconclusive\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"verdictsFrom\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"verifiers\",\"type\":\"address[]\",\"internalType\":\"address[]\"}],\"outputs\":[{\"name\":\"records\",\"type\":\"tuple[]\",\"internalType\":\"structProofOfProcess.VerdictRecord[]\",\"components\":[{\"name\":\"verifier\",\"type\":\"address\",\"internalType\":\"address\"},{\"name\":\"verdict\",\"type\":\"uint8\",\"internalType\":\"enumProofOfProcess.Verdict\"},{\"name\":\"timestamp\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"reason\",\"type\":\"string\",\"internalType\":\"string\"}]}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"verdictsOf\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"offset\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"limit\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"page\",\"type\":\"tuple[]\",\"internalType\":\"structProofOfProcess.VerdictRecord[]\",\"components\":[{\"name\":\"verifier\",\"type\":\"address\",\"internalType\":\"address\"},{\"name\":\"verdict\",\"type\":\"uint8\",\"internalType\":\"enumProofOfProcess.Verdict\"},{\"name\":\"timestamp\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"reason\",\"type\":\"string\",\"internalType\":\"string\"}]}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"verifyWork\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"\",\"type\":\"tuple\",\"internalType\":\"structProofOfProcess.Session\",\"components\":[{\"name\":\"artist\",\"type\":\"address\",\"internalType\":\"address\"},{\"name\":\"startedAt\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"sessionKey\",\"type\":\"address\",\"internalType\":\"address\"},{\"name\":\"status\",\"type\":\"uint8\",\"internalType\":\"enumProofOfProcess.SessionStatus\"},{\"name\":\"checkpointCount\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"finalizedAt\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"chainHead\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"finalWorkPHash\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"filesCid\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}]}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"withdrawSession\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[],\"stateMutability\":\"nonpayable\"},{\"type\":\"event\",\"name\":\"CheckpointSubmitted\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"index\",\"type\":\"uint64\",\"indexed\":false,\"internalType\":\"uint64\"},{\"name\":\"checkpointHash\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"},{\"name\":\"chainHead\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"Initialized\",\"inputs\":[{\"name\":\"version\",\"type\":\"uint64\",\"indexed\":false,\"internalType\":\"uint64\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"PHashChunk\",\"inputs\":[{\"name\":\"key\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"finalWorkPHash\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"SessionFinalized\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"finalWorkPHash\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"},{\"name\":\"filesCid\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"SessionOpened\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"artist\",\"type\":\"address\",\"indexed\":true,\"internalType\":\"address\"},{\"name\":\"sessionKey\",\"type\":\"address\",\"indexed\":true,\"internalType\":\"address\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"SessionWithdrawn\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"VerdictSubmitted\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"verifier\",\"type\":\"address\",\"indexed\":true,\"internalType\":\"address\"},{\"name\":\"verdict\",\"type\":\"uint8\",\"indexed\":false,\"internalType\":\"enumProofOfProcess.Verdict\"},{\"name\":\"reason\",\"type\":\"string\",\"indexed\":false,\"internalType\":\"string\"}],\"anonymous\":false},{\"type\":\"error\",\"name\":\"AddressEmptyCode\",\"inputs\":[{\"name\":\"target\",\"type\":\"address\",\"internalType\":\"address\"}]},{\"type\":\"error\",\"name\":\"ChainHeadMismatch\",\"inputs\":[{\"name\":\"expected\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"},{\"name\":\"given\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}]},{\"type\":\"error\",\"name\":\"EmptyHash\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"EmptyVerdict\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"FailedCall\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"InsufficientBalance\",\"inputs\":[{\"name\":\"balance\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"needed\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"InvalidInitialization\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"NoCheckpoints\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"NotInitializing\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"NotSessionArtist\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"NotSessionKey\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"ReasonTooLong\",\"inputs\":[{\"name\":\"length\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"max\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"UnknownSession\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"WrongStatus\",\"inputs\":[{\"name\":\"sessionId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"status\",\"type\":\"uint8\",\"internalType\":\"enumProofOfProcess.SessionStatus\"}]},{\"type\":\"error\",\"name\":\"ZeroAddress\",\"inputs\":[]}]",
	ID:  "ProofOfProcess",
}

// ProofOfProcess is an auto generated Go binding around an Ethereum contract.
type ProofOfProcess struct {
	abi abi.ABI
}

// GetABI returns the ABI associated with this contract binding.
func (c *ProofOfProcess) GetABI() abi.ABI {
	return c.abi
}

// NewProofOfProcess creates a new instance of ProofOfProcess.
func NewProofOfProcess() *ProofOfProcess {
	parsed, err := ProofOfProcessMetaData.ParseABI()
	if err != nil {
		panic(errors.New("invalid ABI: " + err.Error()))
	}
	return &ProofOfProcess{abi: *parsed}
}

// Instance creates a wrapper for a deployed contract instance at the given address.
// Use this to create the instance object passed to abigen v2 library functions Call, Transact, etc.
func (c *ProofOfProcess) Instance(backend bind.ContractBackend, addr common.Address) *bind.BoundContract {
	return bind.NewBoundContract(addr, c.abi, backend, backend, backend)
}

// PackMAXREASONLENGTH is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xa2f628e4.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function MAX_REASON_LENGTH() view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackMAXREASONLENGTH() []byte {
	enc, err := proofOfProcess.abi.Pack("MAX_REASON_LENGTH")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackMAXREASONLENGTH is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xa2f628e4.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function MAX_REASON_LENGTH() view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackMAXREASONLENGTH() ([]byte, error) {
	return proofOfProcess.abi.Pack("MAX_REASON_LENGTH")
}

// UnpackMAXREASONLENGTH is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xa2f628e4.
//
// Solidity: function MAX_REASON_LENGTH() view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackMAXREASONLENGTH(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("MAX_REASON_LENGTH", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPHASHCHUNKS is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xc2df9eb5.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function PHASH_CHUNKS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackPHASHCHUNKS() []byte {
	enc, err := proofOfProcess.abi.Pack("PHASH_CHUNKS")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPHASHCHUNKS is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xc2df9eb5.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function PHASH_CHUNKS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackPHASHCHUNKS() ([]byte, error) {
	return proofOfProcess.abi.Pack("PHASH_CHUNKS")
}

// UnpackPHASHCHUNKS is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xc2df9eb5.
//
// Solidity: function PHASH_CHUNKS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackPHASHCHUNKS(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("PHASH_CHUNKS", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPHASHCHUNKBITS is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x77a1ed1a.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function PHASH_CHUNK_BITS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackPHASHCHUNKBITS() []byte {
	enc, err := proofOfProcess.abi.Pack("PHASH_CHUNK_BITS")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPHASHCHUNKBITS is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x77a1ed1a.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function PHASH_CHUNK_BITS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackPHASHCHUNKBITS() ([]byte, error) {
	return proofOfProcess.abi.Pack("PHASH_CHUNK_BITS")
}

// UnpackPHASHCHUNKBITS is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x77a1ed1a.
//
// Solidity: function PHASH_CHUNK_BITS() view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackPHASHCHUNKBITS(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("PHASH_CHUNK_BITS", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPHASHINDEXVERSION is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x85a1d994.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function PHASH_INDEX_VERSION() view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackPHASHINDEXVERSION() []byte {
	enc, err := proofOfProcess.abi.Pack("PHASH_INDEX_VERSION")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPHASHINDEXVERSION is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x85a1d994.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function PHASH_INDEX_VERSION() view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackPHASHINDEXVERSION() ([]byte, error) {
	return proofOfProcess.abi.Pack("PHASH_INDEX_VERSION")
}

// UnpackPHASHINDEXVERSION is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x85a1d994.
//
// Solidity: function PHASH_INDEX_VERSION() view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackPHASHINDEXVERSION(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("PHASH_INDEX_VERSION", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackFinalizeSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xcff98dcb.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function finalizeSession(uint256 sessionId, bytes32 finalWorkPHash, bytes32 filesCid) returns()
func (proofOfProcess *ProofOfProcess) PackFinalizeSession(sessionId *big.Int, finalWorkPHash [32]byte, filesCid [32]byte) []byte {
	enc, err := proofOfProcess.abi.Pack("finalizeSession", sessionId, finalWorkPHash, filesCid)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackFinalizeSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xcff98dcb.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function finalizeSession(uint256 sessionId, bytes32 finalWorkPHash, bytes32 filesCid) returns()
func (proofOfProcess *ProofOfProcess) TryPackFinalizeSession(sessionId *big.Int, finalWorkPHash [32]byte, filesCid [32]byte) ([]byte, error) {
	return proofOfProcess.abi.Pack("finalizeSession", sessionId, finalWorkPHash, filesCid)
}

// PackMulticall is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xac9650d8.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function multicall(bytes[] data) returns(bytes[] results)
func (proofOfProcess *ProofOfProcess) PackMulticall(data [][]byte) []byte {
	enc, err := proofOfProcess.abi.Pack("multicall", data)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackMulticall is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xac9650d8.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function multicall(bytes[] data) returns(bytes[] results)
func (proofOfProcess *ProofOfProcess) TryPackMulticall(data [][]byte) ([]byte, error) {
	return proofOfProcess.abi.Pack("multicall", data)
}

// UnpackMulticall is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xac9650d8.
//
// Solidity: function multicall(bytes[] data) returns(bytes[] results)
func (proofOfProcess *ProofOfProcess) UnpackMulticall(data []byte) ([][]byte, error) {
	out, err := proofOfProcess.abi.Unpack("multicall", data)
	if err != nil {
		return *new([][]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([][]byte)).(*[][]byte)
	return out0, nil
}

// PackOpenSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb92177f6.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function openSession(address sessionKey) payable returns(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) PackOpenSession(sessionKey common.Address) []byte {
	enc, err := proofOfProcess.abi.Pack("openSession", sessionKey)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackOpenSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb92177f6.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function openSession(address sessionKey) payable returns(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) TryPackOpenSession(sessionKey common.Address) ([]byte, error) {
	return proofOfProcess.abi.Pack("openSession", sessionKey)
}

// UnpackOpenSession is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xb92177f6.
//
// Solidity: function openSession(address sessionKey) payable returns(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) UnpackOpenSession(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("openSession", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPhashChunk is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xaad69a69.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function phashChunk(bytes32 pHash, uint256 index) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) PackPhashChunk(pHash [32]byte, index *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("phashChunk", pHash, index)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPhashChunk is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xaad69a69.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function phashChunk(bytes32 pHash, uint256 index) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackPhashChunk(pHash [32]byte, index *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("phashChunk", pHash, index)
}

// UnpackPhashChunk is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xaad69a69.
//
// Solidity: function phashChunk(bytes32 pHash, uint256 index) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackPhashChunk(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("phashChunk", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPhashChunkKey is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x65e38ef6.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function phashChunkKey(uint256 index, uint256 value) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) PackPhashChunkKey(index *big.Int, value *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("phashChunkKey", index, value)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPhashChunkKey is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x65e38ef6.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function phashChunkKey(uint256 index, uint256 value) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackPhashChunkKey(index *big.Int, value *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("phashChunkKey", index, value)
}

// UnpackPhashChunkKey is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x65e38ef6.
//
// Solidity: function phashChunkKey(uint256 index, uint256 value) pure returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackPhashChunkKey(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("phashChunkKey", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackSessionCount is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x73cd8336.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function sessionCount() view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackSessionCount() []byte {
	enc, err := proofOfProcess.abi.Pack("sessionCount")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackSessionCount is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x73cd8336.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function sessionCount() view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackSessionCount() ([]byte, error) {
	return proofOfProcess.abi.Pack("sessionCount")
}

// UnpackSessionCount is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x73cd8336.
//
// Solidity: function sessionCount() view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackSessionCount(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("sessionCount", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackSubmitCheckpoint is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5be164cc.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function submitCheckpoint(uint256 sessionId, bytes32 checkpointHash, bytes32 prevHead) returns(bytes32 newHead)
func (proofOfProcess *ProofOfProcess) PackSubmitCheckpoint(sessionId *big.Int, checkpointHash [32]byte, prevHead [32]byte) []byte {
	enc, err := proofOfProcess.abi.Pack("submitCheckpoint", sessionId, checkpointHash, prevHead)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackSubmitCheckpoint is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5be164cc.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function submitCheckpoint(uint256 sessionId, bytes32 checkpointHash, bytes32 prevHead) returns(bytes32 newHead)
func (proofOfProcess *ProofOfProcess) TryPackSubmitCheckpoint(sessionId *big.Int, checkpointHash [32]byte, prevHead [32]byte) ([]byte, error) {
	return proofOfProcess.abi.Pack("submitCheckpoint", sessionId, checkpointHash, prevHead)
}

// UnpackSubmitCheckpoint is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x5be164cc.
//
// Solidity: function submitCheckpoint(uint256 sessionId, bytes32 checkpointHash, bytes32 prevHead) returns(bytes32 newHead)
func (proofOfProcess *ProofOfProcess) UnpackSubmitCheckpoint(data []byte) ([32]byte, error) {
	out, err := proofOfProcess.abi.Unpack("submitCheckpoint", data)
	if err != nil {
		return *new([32]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([32]byte)).(*[32]byte)
	return out0, nil
}

// PackSubmitVerdict is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x8a589f84.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function submitVerdict(uint256 sessionId, uint8 verdict, string reason) returns()
func (proofOfProcess *ProofOfProcess) PackSubmitVerdict(sessionId *big.Int, verdict uint8, reason string) []byte {
	enc, err := proofOfProcess.abi.Pack("submitVerdict", sessionId, verdict, reason)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackSubmitVerdict is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x8a589f84.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function submitVerdict(uint256 sessionId, uint8 verdict, string reason) returns()
func (proofOfProcess *ProofOfProcess) TryPackSubmitVerdict(sessionId *big.Int, verdict uint8, reason string) ([]byte, error) {
	return proofOfProcess.abi.Pack("submitVerdict", sessionId, verdict, reason)
}

// PackVerdictCountOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xa7795f21.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verdictCountOf(uint256 sessionId) view returns(uint256)
func (proofOfProcess *ProofOfProcess) PackVerdictCountOf(sessionId *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("verdictCountOf", sessionId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerdictCountOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xa7795f21.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verdictCountOf(uint256 sessionId) view returns(uint256)
func (proofOfProcess *ProofOfProcess) TryPackVerdictCountOf(sessionId *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("verdictCountOf", sessionId)
}

// UnpackVerdictCountOf is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xa7795f21.
//
// Solidity: function verdictCountOf(uint256 sessionId) view returns(uint256)
func (proofOfProcess *ProofOfProcess) UnpackVerdictCountOf(data []byte) (*big.Int, error) {
	out, err := proofOfProcess.abi.Unpack("verdictCountOf", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackVerdictCounts is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x6d707e93.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verdictCounts(uint256 sessionId) view returns(uint256 pass, uint256 fail, uint256 inconclusive)
func (proofOfProcess *ProofOfProcess) PackVerdictCounts(sessionId *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("verdictCounts", sessionId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerdictCounts is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x6d707e93.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verdictCounts(uint256 sessionId) view returns(uint256 pass, uint256 fail, uint256 inconclusive)
func (proofOfProcess *ProofOfProcess) TryPackVerdictCounts(sessionId *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("verdictCounts", sessionId)
}

// VerdictCountsOutput serves as a container for the return parameters of contract
// method VerdictCounts.
type VerdictCountsOutput struct {
	Pass         *big.Int
	Fail         *big.Int
	Inconclusive *big.Int
}

// UnpackVerdictCounts is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x6d707e93.
//
// Solidity: function verdictCounts(uint256 sessionId) view returns(uint256 pass, uint256 fail, uint256 inconclusive)
func (proofOfProcess *ProofOfProcess) UnpackVerdictCounts(data []byte) (VerdictCountsOutput, error) {
	out, err := proofOfProcess.abi.Unpack("verdictCounts", data)
	outstruct := new(VerdictCountsOutput)
	if err != nil {
		return *outstruct, err
	}
	outstruct.Pass = abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	outstruct.Fail = abi.ConvertType(out[1], new(big.Int)).(*big.Int)
	outstruct.Inconclusive = abi.ConvertType(out[2], new(big.Int)).(*big.Int)
	return *outstruct, nil
}

// PackVerdictsFrom is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x940af2d5.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verdictsFrom(uint256 sessionId, address[] verifiers) view returns((address,uint8,uint64,string)[] records)
func (proofOfProcess *ProofOfProcess) PackVerdictsFrom(sessionId *big.Int, verifiers []common.Address) []byte {
	enc, err := proofOfProcess.abi.Pack("verdictsFrom", sessionId, verifiers)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerdictsFrom is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x940af2d5.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verdictsFrom(uint256 sessionId, address[] verifiers) view returns((address,uint8,uint64,string)[] records)
func (proofOfProcess *ProofOfProcess) TryPackVerdictsFrom(sessionId *big.Int, verifiers []common.Address) ([]byte, error) {
	return proofOfProcess.abi.Pack("verdictsFrom", sessionId, verifiers)
}

// UnpackVerdictsFrom is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x940af2d5.
//
// Solidity: function verdictsFrom(uint256 sessionId, address[] verifiers) view returns((address,uint8,uint64,string)[] records)
func (proofOfProcess *ProofOfProcess) UnpackVerdictsFrom(data []byte) ([]ProofOfProcessVerdictRecord, error) {
	out, err := proofOfProcess.abi.Unpack("verdictsFrom", data)
	if err != nil {
		return *new([]ProofOfProcessVerdictRecord), err
	}
	out0 := *abi.ConvertType(out[0], new([]ProofOfProcessVerdictRecord)).(*[]ProofOfProcessVerdictRecord)
	return out0, nil
}

// PackVerdictsOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xfa9f160d.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verdictsOf(uint256 sessionId, uint256 offset, uint256 limit) view returns((address,uint8,uint64,string)[] page)
func (proofOfProcess *ProofOfProcess) PackVerdictsOf(sessionId *big.Int, offset *big.Int, limit *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("verdictsOf", sessionId, offset, limit)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerdictsOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xfa9f160d.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verdictsOf(uint256 sessionId, uint256 offset, uint256 limit) view returns((address,uint8,uint64,string)[] page)
func (proofOfProcess *ProofOfProcess) TryPackVerdictsOf(sessionId *big.Int, offset *big.Int, limit *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("verdictsOf", sessionId, offset, limit)
}

// UnpackVerdictsOf is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xfa9f160d.
//
// Solidity: function verdictsOf(uint256 sessionId, uint256 offset, uint256 limit) view returns((address,uint8,uint64,string)[] page)
func (proofOfProcess *ProofOfProcess) UnpackVerdictsOf(data []byte) ([]ProofOfProcessVerdictRecord, error) {
	out, err := proofOfProcess.abi.Unpack("verdictsOf", data)
	if err != nil {
		return *new([]ProofOfProcessVerdictRecord), err
	}
	out0 := *abi.ConvertType(out[0], new([]ProofOfProcessVerdictRecord)).(*[]ProofOfProcessVerdictRecord)
	return out0, nil
}

// PackVerifyWork is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x1c1b53d9.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verifyWork(uint256 sessionId) view returns((address,uint64,address,uint8,uint64,uint64,bytes32,bytes32,bytes32))
func (proofOfProcess *ProofOfProcess) PackVerifyWork(sessionId *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("verifyWork", sessionId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerifyWork is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x1c1b53d9.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verifyWork(uint256 sessionId) view returns((address,uint64,address,uint8,uint64,uint64,bytes32,bytes32,bytes32))
func (proofOfProcess *ProofOfProcess) TryPackVerifyWork(sessionId *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("verifyWork", sessionId)
}

// UnpackVerifyWork is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x1c1b53d9.
//
// Solidity: function verifyWork(uint256 sessionId) view returns((address,uint64,address,uint8,uint64,uint64,bytes32,bytes32,bytes32))
func (proofOfProcess *ProofOfProcess) UnpackVerifyWork(data []byte) (ProofOfProcessSession, error) {
	out, err := proofOfProcess.abi.Unpack("verifyWork", data)
	if err != nil {
		return *new(ProofOfProcessSession), err
	}
	out0 := *abi.ConvertType(out[0], new(ProofOfProcessSession)).(*ProofOfProcessSession)
	return out0, nil
}

// PackWithdrawSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xca40a3a0.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function withdrawSession(uint256 sessionId) returns()
func (proofOfProcess *ProofOfProcess) PackWithdrawSession(sessionId *big.Int) []byte {
	enc, err := proofOfProcess.abi.Pack("withdrawSession", sessionId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackWithdrawSession is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xca40a3a0.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function withdrawSession(uint256 sessionId) returns()
func (proofOfProcess *ProofOfProcess) TryPackWithdrawSession(sessionId *big.Int) ([]byte, error) {
	return proofOfProcess.abi.Pack("withdrawSession", sessionId)
}

// ProofOfProcessCheckpointSubmitted represents a CheckpointSubmitted event raised by the ProofOfProcess contract.
type ProofOfProcessCheckpointSubmitted struct {
	SessionId      *big.Int
	Index          uint64
	CheckpointHash [32]byte
	ChainHead      [32]byte
	Raw            *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessCheckpointSubmittedEventName = "CheckpointSubmitted"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessCheckpointSubmitted) ContractEventName() string {
	return ProofOfProcessCheckpointSubmittedEventName
}

// UnpackCheckpointSubmittedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event CheckpointSubmitted(uint256 indexed sessionId, uint64 index, bytes32 checkpointHash, bytes32 chainHead)
func (proofOfProcess *ProofOfProcess) UnpackCheckpointSubmittedEvent(log *types.Log) (*ProofOfProcessCheckpointSubmitted, error) {
	event := "CheckpointSubmitted"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessCheckpointSubmitted)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessInitialized represents a Initialized event raised by the ProofOfProcess contract.
type ProofOfProcessInitialized struct {
	Version uint64
	Raw     *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessInitializedEventName = "Initialized"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessInitialized) ContractEventName() string {
	return ProofOfProcessInitializedEventName
}

// UnpackInitializedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event Initialized(uint64 version)
func (proofOfProcess *ProofOfProcess) UnpackInitializedEvent(log *types.Log) (*ProofOfProcessInitialized, error) {
	event := "Initialized"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessInitialized)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessPHashChunk represents a PHashChunk event raised by the ProofOfProcess contract.
type ProofOfProcessPHashChunk struct {
	Key            *big.Int
	SessionId      *big.Int
	FinalWorkPHash [32]byte
	Raw            *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessPHashChunkEventName = "PHashChunk"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessPHashChunk) ContractEventName() string {
	return ProofOfProcessPHashChunkEventName
}

// UnpackPHashChunkEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event PHashChunk(uint256 indexed key, uint256 indexed sessionId, bytes32 finalWorkPHash)
func (proofOfProcess *ProofOfProcess) UnpackPHashChunkEvent(log *types.Log) (*ProofOfProcessPHashChunk, error) {
	event := "PHashChunk"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessPHashChunk)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessSessionFinalized represents a SessionFinalized event raised by the ProofOfProcess contract.
type ProofOfProcessSessionFinalized struct {
	SessionId      *big.Int
	FinalWorkPHash [32]byte
	FilesCid       [32]byte
	Raw            *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessSessionFinalizedEventName = "SessionFinalized"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessSessionFinalized) ContractEventName() string {
	return ProofOfProcessSessionFinalizedEventName
}

// UnpackSessionFinalizedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event SessionFinalized(uint256 indexed sessionId, bytes32 finalWorkPHash, bytes32 filesCid)
func (proofOfProcess *ProofOfProcess) UnpackSessionFinalizedEvent(log *types.Log) (*ProofOfProcessSessionFinalized, error) {
	event := "SessionFinalized"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessSessionFinalized)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessSessionOpened represents a SessionOpened event raised by the ProofOfProcess contract.
type ProofOfProcessSessionOpened struct {
	SessionId  *big.Int
	Artist     common.Address
	SessionKey common.Address
	Raw        *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessSessionOpenedEventName = "SessionOpened"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessSessionOpened) ContractEventName() string {
	return ProofOfProcessSessionOpenedEventName
}

// UnpackSessionOpenedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event SessionOpened(uint256 indexed sessionId, address indexed artist, address indexed sessionKey)
func (proofOfProcess *ProofOfProcess) UnpackSessionOpenedEvent(log *types.Log) (*ProofOfProcessSessionOpened, error) {
	event := "SessionOpened"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessSessionOpened)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessSessionWithdrawn represents a SessionWithdrawn event raised by the ProofOfProcess contract.
type ProofOfProcessSessionWithdrawn struct {
	SessionId *big.Int
	Raw       *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessSessionWithdrawnEventName = "SessionWithdrawn"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessSessionWithdrawn) ContractEventName() string {
	return ProofOfProcessSessionWithdrawnEventName
}

// UnpackSessionWithdrawnEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event SessionWithdrawn(uint256 indexed sessionId)
func (proofOfProcess *ProofOfProcess) UnpackSessionWithdrawnEvent(log *types.Log) (*ProofOfProcessSessionWithdrawn, error) {
	event := "SessionWithdrawn"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessSessionWithdrawn)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// ProofOfProcessVerdictSubmitted represents a VerdictSubmitted event raised by the ProofOfProcess contract.
type ProofOfProcessVerdictSubmitted struct {
	SessionId *big.Int
	Verifier  common.Address
	Verdict   uint8
	Reason    string
	Raw       *types.Log // Blockchain specific contextual infos
}

const ProofOfProcessVerdictSubmittedEventName = "VerdictSubmitted"

// ContractEventName returns the user-defined event name.
func (ProofOfProcessVerdictSubmitted) ContractEventName() string {
	return ProofOfProcessVerdictSubmittedEventName
}

// UnpackVerdictSubmittedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event VerdictSubmitted(uint256 indexed sessionId, address indexed verifier, uint8 verdict, string reason)
func (proofOfProcess *ProofOfProcess) UnpackVerdictSubmittedEvent(log *types.Log) (*ProofOfProcessVerdictSubmitted, error) {
	event := "VerdictSubmitted"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != proofOfProcess.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(ProofOfProcessVerdictSubmitted)
	if len(log.Data) > 0 {
		if err := proofOfProcess.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range proofOfProcess.abi.Events[event].Inputs {
		if arg.Indexed {
			indexed = append(indexed, arg)
		}
	}
	if err := abi.ParseTopics(out, indexed, log.Topics[1:]); err != nil {
		return nil, err
	}
	out.Raw = log
	return out, nil
}

// UnpackError attempts to decode the provided error data using user-defined
// error definitions.
func (proofOfProcess *ProofOfProcess) UnpackError(raw []byte) (any, error) {
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["AddressEmptyCode"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackAddressEmptyCodeError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["ChainHeadMismatch"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackChainHeadMismatchError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["EmptyHash"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackEmptyHashError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["EmptyVerdict"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackEmptyVerdictError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["FailedCall"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackFailedCallError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["InsufficientBalance"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackInsufficientBalanceError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["InvalidInitialization"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackInvalidInitializationError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["NoCheckpoints"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackNoCheckpointsError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["NotInitializing"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackNotInitializingError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["NotSessionArtist"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackNotSessionArtistError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["NotSessionKey"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackNotSessionKeyError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["ReasonTooLong"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackReasonTooLongError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["UnknownSession"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackUnknownSessionError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["WrongStatus"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackWrongStatusError(raw[4:])
	}
	if bytes.Equal(raw[:4], proofOfProcess.abi.Errors["ZeroAddress"].ID.Bytes()[:4]) {
		return proofOfProcess.UnpackZeroAddressError(raw[4:])
	}
	return nil, errors.New("Unknown error")
}

// ProofOfProcessAddressEmptyCode represents a AddressEmptyCode error raised by the ProofOfProcess contract.
type ProofOfProcessAddressEmptyCode struct {
	Target common.Address
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error AddressEmptyCode(address target)
func ProofOfProcessAddressEmptyCodeErrorID() common.Hash {
	return common.HexToHash("0x9996b315c842ff135b8fc4a08ad5df1c344efbc03d2687aecc0678050d2aac89")
}

// UnpackAddressEmptyCodeError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error AddressEmptyCode(address target)
func (proofOfProcess *ProofOfProcess) UnpackAddressEmptyCodeError(raw []byte) (*ProofOfProcessAddressEmptyCode, error) {
	out := new(ProofOfProcessAddressEmptyCode)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "AddressEmptyCode", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessChainHeadMismatch represents a ChainHeadMismatch error raised by the ProofOfProcess contract.
type ProofOfProcessChainHeadMismatch struct {
	Expected [32]byte
	Given    [32]byte
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error ChainHeadMismatch(bytes32 expected, bytes32 given)
func ProofOfProcessChainHeadMismatchErrorID() common.Hash {
	return common.HexToHash("0x595b8f2d876a4482aefb5f5e5482c7ad71cb4e27b90ded6b8d49296f6b0640c7")
}

// UnpackChainHeadMismatchError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error ChainHeadMismatch(bytes32 expected, bytes32 given)
func (proofOfProcess *ProofOfProcess) UnpackChainHeadMismatchError(raw []byte) (*ProofOfProcessChainHeadMismatch, error) {
	out := new(ProofOfProcessChainHeadMismatch)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "ChainHeadMismatch", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessEmptyHash represents a EmptyHash error raised by the ProofOfProcess contract.
type ProofOfProcessEmptyHash struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error EmptyHash()
func ProofOfProcessEmptyHashErrorID() common.Hash {
	return common.HexToHash("0x70df377cb5e35d4fc3652be04d195d335c43a1b49cdc6a9ad38c5d59d13d587c")
}

// UnpackEmptyHashError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error EmptyHash()
func (proofOfProcess *ProofOfProcess) UnpackEmptyHashError(raw []byte) (*ProofOfProcessEmptyHash, error) {
	out := new(ProofOfProcessEmptyHash)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "EmptyHash", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessEmptyVerdict represents a EmptyVerdict error raised by the ProofOfProcess contract.
type ProofOfProcessEmptyVerdict struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error EmptyVerdict()
func ProofOfProcessEmptyVerdictErrorID() common.Hash {
	return common.HexToHash("0x9266bca4c3989f1eeea31b2b5fcf7bc45e41f98a3ffcff8311258de576820f35")
}

// UnpackEmptyVerdictError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error EmptyVerdict()
func (proofOfProcess *ProofOfProcess) UnpackEmptyVerdictError(raw []byte) (*ProofOfProcessEmptyVerdict, error) {
	out := new(ProofOfProcessEmptyVerdict)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "EmptyVerdict", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessFailedCall represents a FailedCall error raised by the ProofOfProcess contract.
type ProofOfProcessFailedCall struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error FailedCall()
func ProofOfProcessFailedCallErrorID() common.Hash {
	return common.HexToHash("0xd6bda27508c0fb6d8a39b4b122878dab26f731a7d4e4abe711dd3731899052a4")
}

// UnpackFailedCallError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error FailedCall()
func (proofOfProcess *ProofOfProcess) UnpackFailedCallError(raw []byte) (*ProofOfProcessFailedCall, error) {
	out := new(ProofOfProcessFailedCall)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "FailedCall", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessInsufficientBalance represents a InsufficientBalance error raised by the ProofOfProcess contract.
type ProofOfProcessInsufficientBalance struct {
	Balance *big.Int
	Needed  *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InsufficientBalance(uint256 balance, uint256 needed)
func ProofOfProcessInsufficientBalanceErrorID() common.Hash {
	return common.HexToHash("0xcf4791818fba6e019216eb4864093b4947f674afada5d305e57d598b641dad1d")
}

// UnpackInsufficientBalanceError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InsufficientBalance(uint256 balance, uint256 needed)
func (proofOfProcess *ProofOfProcess) UnpackInsufficientBalanceError(raw []byte) (*ProofOfProcessInsufficientBalance, error) {
	out := new(ProofOfProcessInsufficientBalance)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "InsufficientBalance", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessInvalidInitialization represents a InvalidInitialization error raised by the ProofOfProcess contract.
type ProofOfProcessInvalidInitialization struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InvalidInitialization()
func ProofOfProcessInvalidInitializationErrorID() common.Hash {
	return common.HexToHash("0xf92ee8a957075833165f68c320933b1a1294aafc84ee6e0dd3fb178008f9aaf5")
}

// UnpackInvalidInitializationError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InvalidInitialization()
func (proofOfProcess *ProofOfProcess) UnpackInvalidInitializationError(raw []byte) (*ProofOfProcessInvalidInitialization, error) {
	out := new(ProofOfProcessInvalidInitialization)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "InvalidInitialization", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessNoCheckpoints represents a NoCheckpoints error raised by the ProofOfProcess contract.
type ProofOfProcessNoCheckpoints struct {
	SessionId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error NoCheckpoints(uint256 sessionId)
func ProofOfProcessNoCheckpointsErrorID() common.Hash {
	return common.HexToHash("0x6c9aa6e16b2fe660409e9b2d9de2ec186d7068f66d70e8ce9a1e84fc859053ca")
}

// UnpackNoCheckpointsError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error NoCheckpoints(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) UnpackNoCheckpointsError(raw []byte) (*ProofOfProcessNoCheckpoints, error) {
	out := new(ProofOfProcessNoCheckpoints)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "NoCheckpoints", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessNotInitializing represents a NotInitializing error raised by the ProofOfProcess contract.
type ProofOfProcessNotInitializing struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error NotInitializing()
func ProofOfProcessNotInitializingErrorID() common.Hash {
	return common.HexToHash("0xd7e6bcf8597daa127dc9f0048d2f08d5ef140a2cb659feabd700beff1f7a8302")
}

// UnpackNotInitializingError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error NotInitializing()
func (proofOfProcess *ProofOfProcess) UnpackNotInitializingError(raw []byte) (*ProofOfProcessNotInitializing, error) {
	out := new(ProofOfProcessNotInitializing)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "NotInitializing", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessNotSessionArtist represents a NotSessionArtist error raised by the ProofOfProcess contract.
type ProofOfProcessNotSessionArtist struct {
	SessionId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error NotSessionArtist(uint256 sessionId)
func ProofOfProcessNotSessionArtistErrorID() common.Hash {
	return common.HexToHash("0xd89d913d2f6178d46630e9769b6b6d17b17c258788c464318125b4fad456f56b")
}

// UnpackNotSessionArtistError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error NotSessionArtist(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) UnpackNotSessionArtistError(raw []byte) (*ProofOfProcessNotSessionArtist, error) {
	out := new(ProofOfProcessNotSessionArtist)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "NotSessionArtist", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessNotSessionKey represents a NotSessionKey error raised by the ProofOfProcess contract.
type ProofOfProcessNotSessionKey struct {
	SessionId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error NotSessionKey(uint256 sessionId)
func ProofOfProcessNotSessionKeyErrorID() common.Hash {
	return common.HexToHash("0x05437f386515702378fb950182f87fcb71817c53c9165ac2d8732e5d705d990d")
}

// UnpackNotSessionKeyError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error NotSessionKey(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) UnpackNotSessionKeyError(raw []byte) (*ProofOfProcessNotSessionKey, error) {
	out := new(ProofOfProcessNotSessionKey)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "NotSessionKey", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessReasonTooLong represents a ReasonTooLong error raised by the ProofOfProcess contract.
type ProofOfProcessReasonTooLong struct {
	Length *big.Int
	Max    *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error ReasonTooLong(uint256 length, uint256 max)
func ProofOfProcessReasonTooLongErrorID() common.Hash {
	return common.HexToHash("0x1e421fbf3fe2d3a8773df873d32d54308707f66d7f169646492a645340c62cf0")
}

// UnpackReasonTooLongError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error ReasonTooLong(uint256 length, uint256 max)
func (proofOfProcess *ProofOfProcess) UnpackReasonTooLongError(raw []byte) (*ProofOfProcessReasonTooLong, error) {
	out := new(ProofOfProcessReasonTooLong)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "ReasonTooLong", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessUnknownSession represents a UnknownSession error raised by the ProofOfProcess contract.
type ProofOfProcessUnknownSession struct {
	SessionId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error UnknownSession(uint256 sessionId)
func ProofOfProcessUnknownSessionErrorID() common.Hash {
	return common.HexToHash("0xd35a5e37cdf3dce2d1292f07bbd36df16ed492f646c33d108db0341da19e619e")
}

// UnpackUnknownSessionError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error UnknownSession(uint256 sessionId)
func (proofOfProcess *ProofOfProcess) UnpackUnknownSessionError(raw []byte) (*ProofOfProcessUnknownSession, error) {
	out := new(ProofOfProcessUnknownSession)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "UnknownSession", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessWrongStatus represents a WrongStatus error raised by the ProofOfProcess contract.
type ProofOfProcessWrongStatus struct {
	SessionId *big.Int
	Status    uint8
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error WrongStatus(uint256 sessionId, uint8 status)
func ProofOfProcessWrongStatusErrorID() common.Hash {
	return common.HexToHash("0xa5d15e1f94e40302e3f7050760870a95f04eb9d943cd2cb333833178258083d6")
}

// UnpackWrongStatusError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error WrongStatus(uint256 sessionId, uint8 status)
func (proofOfProcess *ProofOfProcess) UnpackWrongStatusError(raw []byte) (*ProofOfProcessWrongStatus, error) {
	out := new(ProofOfProcessWrongStatus)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "WrongStatus", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// ProofOfProcessZeroAddress represents a ZeroAddress error raised by the ProofOfProcess contract.
type ProofOfProcessZeroAddress struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error ZeroAddress()
func ProofOfProcessZeroAddressErrorID() common.Hash {
	return common.HexToHash("0xd92e233df2717d4a40030e20904abd27b68fcbeede117eaaccbbdac9618c8c73")
}

// UnpackZeroAddressError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error ZeroAddress()
func (proofOfProcess *ProofOfProcess) UnpackZeroAddressError(raw []byte) (*ProofOfProcessZeroAddress, error) {
	out := new(ProofOfProcessZeroAddress)
	if err := proofOfProcess.abi.UnpackIntoInterface(out, "ZeroAddress", raw); err != nil {
		return nil, err
	}
	return out, nil
}
