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

// BLSPointG2 is an auto generated low-level Go binding around an user-defined struct.
type BLSPointG2 struct {
	X [2]*big.Int
	Y [2]*big.Int
}

// DrandOracleMetaData contains all meta data concerning the DrandOracle contract.
var DrandOracleMetaData = bind.MetaData{
	ABI: "[{\"type\":\"function\",\"name\":\"CHAIN_HASH\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"DST\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"string\",\"internalType\":\"string\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"GENESIS_TIME\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"PERIOD\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"ROUND_DELAY\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint64\",\"internalType\":\"uint64\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"currentRound\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint64\",\"internalType\":\"uint64\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"deliver\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"fulfill\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"signature\",\"type\":\"bytes\",\"internalType\":\"bytes\"},{\"name\":\"requestIds\",\"type\":\"uint256[]\",\"internalType\":\"uint256[]\"}],\"outputs\":[],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"multicall\",\"inputs\":[{\"name\":\"data\",\"type\":\"bytes[]\",\"internalType\":\"bytes[]\"}],\"outputs\":[{\"name\":\"results\",\"type\":\"bytes[]\",\"internalType\":\"bytes[]\"}],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"publicKey\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"tuple\",\"internalType\":\"structBLS.PointG2\",\"components\":[{\"name\":\"x\",\"type\":\"uint256[2]\",\"internalType\":\"uint256[2]\"},{\"name\":\"y\",\"type\":\"uint256[2]\",\"internalType\":\"uint256[2]\"}]}],\"stateMutability\":\"pure\"},{\"type\":\"function\",\"name\":\"randomnessOf\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"requestCount\",\"inputs\":[],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"requestRandomness\",\"inputs\":[{\"name\":\"callbackGasLimit\",\"type\":\"uint24\",\"internalType\":\"uint24\"}],\"outputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"}],\"stateMutability\":\"nonpayable\"},{\"type\":\"function\",\"name\":\"requests\",\"inputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"outputs\":[{\"name\":\"consumer\",\"type\":\"address\",\"internalType\":\"address\"},{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"callbackGasLimit\",\"type\":\"uint24\",\"internalType\":\"uint24\"},{\"name\":\"delivered\",\"type\":\"bool\",\"internalType\":\"bool\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"roundRandomness\",\"inputs\":[{\"name\":\"\",\"type\":\"uint64\",\"internalType\":\"uint64\"}],\"outputs\":[{\"name\":\"\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"stateMutability\":\"view\"},{\"type\":\"function\",\"name\":\"roundTime\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"}],\"outputs\":[{\"name\":\"\",\"type\":\"uint256\",\"internalType\":\"uint256\"}],\"stateMutability\":\"pure\"},{\"type\":\"function\",\"name\":\"verifyRound\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"},{\"name\":\"signature\",\"type\":\"bytes\",\"internalType\":\"bytes\"}],\"outputs\":[{\"name\":\"randomness\",\"type\":\"bytes32\",\"internalType\":\"bytes32\"}],\"stateMutability\":\"nonpayable\"},{\"type\":\"event\",\"name\":\"Initialized\",\"inputs\":[{\"name\":\"version\",\"type\":\"uint64\",\"indexed\":false,\"internalType\":\"uint64\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"RandomnessDelivered\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"round\",\"type\":\"uint64\",\"indexed\":true,\"internalType\":\"uint64\"},{\"name\":\"randomness\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"},{\"name\":\"success\",\"type\":\"bool\",\"indexed\":false,\"internalType\":\"bool\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"RandomnessRequested\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"indexed\":true,\"internalType\":\"uint256\"},{\"name\":\"round\",\"type\":\"uint64\",\"indexed\":true,\"internalType\":\"uint64\"},{\"name\":\"consumer\",\"type\":\"address\",\"indexed\":true,\"internalType\":\"address\"},{\"name\":\"callbackGasLimit\",\"type\":\"uint24\",\"indexed\":false,\"internalType\":\"uint24\"}],\"anonymous\":false},{\"type\":\"event\",\"name\":\"RoundVerified\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"indexed\":true,\"internalType\":\"uint64\"},{\"name\":\"randomness\",\"type\":\"bytes32\",\"indexed\":false,\"internalType\":\"bytes32\"},{\"name\":\"signature\",\"type\":\"bytes\",\"indexed\":false,\"internalType\":\"bytes\"}],\"anonymous\":false},{\"type\":\"error\",\"name\":\"AddressEmptyCode\",\"inputs\":[{\"name\":\"target\",\"type\":\"address\",\"internalType\":\"address\"}]},{\"type\":\"error\",\"name\":\"AlreadyDelivered\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"BNAddFailed\",\"inputs\":[{\"name\":\"input\",\"type\":\"uint256[4]\",\"internalType\":\"uint256[4]\"}]},{\"type\":\"error\",\"name\":\"FailedCall\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"InsufficientGas\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"InvalidDSTLength\",\"inputs\":[{\"name\":\"dst\",\"type\":\"bytes\",\"internalType\":\"bytes\"}]},{\"type\":\"error\",\"name\":\"InvalidFieldElement\",\"inputs\":[{\"name\":\"x\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"InvalidInitialization\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"InvalidSignature\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"}]},{\"type\":\"error\",\"name\":\"MapToPointFailed\",\"inputs\":[{\"name\":\"noSqrt\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"ModExpFailed\",\"inputs\":[{\"name\":\"base\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"exponent\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"modulus\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"NotInitializing\",\"inputs\":[]},{\"type\":\"error\",\"name\":\"RoundNotVerified\",\"inputs\":[{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"}]},{\"type\":\"error\",\"name\":\"UnknownRequest\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"}]},{\"type\":\"error\",\"name\":\"WrongRound\",\"inputs\":[{\"name\":\"requestId\",\"type\":\"uint256\",\"internalType\":\"uint256\"},{\"name\":\"round\",\"type\":\"uint64\",\"internalType\":\"uint64\"}]}]",
	ID:  "DrandOracle",
}

// DrandOracle is an auto generated Go binding around an Ethereum contract.
type DrandOracle struct {
	abi abi.ABI
}

// GetABI returns the ABI associated with this contract binding.
func (c *DrandOracle) GetABI() abi.ABI {
	return c.abi
}

// NewDrandOracle creates a new instance of DrandOracle.
func NewDrandOracle() *DrandOracle {
	parsed, err := DrandOracleMetaData.ParseABI()
	if err != nil {
		panic(errors.New("invalid ABI: " + err.Error()))
	}
	return &DrandOracle{abi: *parsed}
}

// Instance creates a wrapper for a deployed contract instance at the given address.
// Use this to create the instance object passed to abigen v2 library functions Call, Transact, etc.
func (c *DrandOracle) Instance(backend bind.ContractBackend, addr common.Address) *bind.BoundContract {
	return bind.NewBoundContract(addr, c.abi, backend, backend, backend)
}

// PackCHAINHASH is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x9acbc4ca.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function CHAIN_HASH() view returns(bytes32)
func (drandOracle *DrandOracle) PackCHAINHASH() []byte {
	enc, err := drandOracle.abi.Pack("CHAIN_HASH")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackCHAINHASH is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x9acbc4ca.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function CHAIN_HASH() view returns(bytes32)
func (drandOracle *DrandOracle) TryPackCHAINHASH() ([]byte, error) {
	return drandOracle.abi.Pack("CHAIN_HASH")
}

// UnpackCHAINHASH is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x9acbc4ca.
//
// Solidity: function CHAIN_HASH() view returns(bytes32)
func (drandOracle *DrandOracle) UnpackCHAINHASH(data []byte) ([32]byte, error) {
	out, err := drandOracle.abi.Unpack("CHAIN_HASH", data)
	if err != nil {
		return *new([32]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([32]byte)).(*[32]byte)
	return out0, nil
}

// PackDST is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5f7c7522.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function DST() view returns(string)
func (drandOracle *DrandOracle) PackDST() []byte {
	enc, err := drandOracle.abi.Pack("DST")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackDST is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5f7c7522.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function DST() view returns(string)
func (drandOracle *DrandOracle) TryPackDST() ([]byte, error) {
	return drandOracle.abi.Pack("DST")
}

// UnpackDST is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x5f7c7522.
//
// Solidity: function DST() view returns(string)
func (drandOracle *DrandOracle) UnpackDST(data []byte) (string, error) {
	out, err := drandOracle.abi.Unpack("DST", data)
	if err != nil {
		return *new(string), err
	}
	out0 := *abi.ConvertType(out[0], new(string)).(*string)
	return out0, nil
}

// PackGENESISTIME is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xf2882461.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function GENESIS_TIME() view returns(uint256)
func (drandOracle *DrandOracle) PackGENESISTIME() []byte {
	enc, err := drandOracle.abi.Pack("GENESIS_TIME")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackGENESISTIME is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xf2882461.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function GENESIS_TIME() view returns(uint256)
func (drandOracle *DrandOracle) TryPackGENESISTIME() ([]byte, error) {
	return drandOracle.abi.Pack("GENESIS_TIME")
}

// UnpackGENESISTIME is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xf2882461.
//
// Solidity: function GENESIS_TIME() view returns(uint256)
func (drandOracle *DrandOracle) UnpackGENESISTIME(data []byte) (*big.Int, error) {
	out, err := drandOracle.abi.Unpack("GENESIS_TIME", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackPERIOD is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb4d1d795.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function PERIOD() view returns(uint256)
func (drandOracle *DrandOracle) PackPERIOD() []byte {
	enc, err := drandOracle.abi.Pack("PERIOD")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPERIOD is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb4d1d795.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function PERIOD() view returns(uint256)
func (drandOracle *DrandOracle) TryPackPERIOD() ([]byte, error) {
	return drandOracle.abi.Pack("PERIOD")
}

// UnpackPERIOD is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xb4d1d795.
//
// Solidity: function PERIOD() view returns(uint256)
func (drandOracle *DrandOracle) UnpackPERIOD(data []byte) (*big.Int, error) {
	out, err := drandOracle.abi.Unpack("PERIOD", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackROUNDDELAY is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xad655ef6.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function ROUND_DELAY() view returns(uint64)
func (drandOracle *DrandOracle) PackROUNDDELAY() []byte {
	enc, err := drandOracle.abi.Pack("ROUND_DELAY")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackROUNDDELAY is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xad655ef6.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function ROUND_DELAY() view returns(uint64)
func (drandOracle *DrandOracle) TryPackROUNDDELAY() ([]byte, error) {
	return drandOracle.abi.Pack("ROUND_DELAY")
}

// UnpackROUNDDELAY is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xad655ef6.
//
// Solidity: function ROUND_DELAY() view returns(uint64)
func (drandOracle *DrandOracle) UnpackROUNDDELAY(data []byte) (uint64, error) {
	out, err := drandOracle.abi.Unpack("ROUND_DELAY", data)
	if err != nil {
		return *new(uint64), err
	}
	out0 := *abi.ConvertType(out[0], new(uint64)).(*uint64)
	return out0, nil
}

// PackCurrentRound is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x8a19c8bc.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function currentRound() view returns(uint64)
func (drandOracle *DrandOracle) PackCurrentRound() []byte {
	enc, err := drandOracle.abi.Pack("currentRound")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackCurrentRound is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x8a19c8bc.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function currentRound() view returns(uint64)
func (drandOracle *DrandOracle) TryPackCurrentRound() ([]byte, error) {
	return drandOracle.abi.Pack("currentRound")
}

// UnpackCurrentRound is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x8a19c8bc.
//
// Solidity: function currentRound() view returns(uint64)
func (drandOracle *DrandOracle) UnpackCurrentRound(data []byte) (uint64, error) {
	out, err := drandOracle.abi.Unpack("currentRound", data)
	if err != nil {
		return *new(uint64), err
	}
	out0 := *abi.ConvertType(out[0], new(uint64)).(*uint64)
	return out0, nil
}

// PackDeliver is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x3bd5d173.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function deliver(uint256 requestId) returns()
func (drandOracle *DrandOracle) PackDeliver(requestId *big.Int) []byte {
	enc, err := drandOracle.abi.Pack("deliver", requestId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackDeliver is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x3bd5d173.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function deliver(uint256 requestId) returns()
func (drandOracle *DrandOracle) TryPackDeliver(requestId *big.Int) ([]byte, error) {
	return drandOracle.abi.Pack("deliver", requestId)
}

// PackFulfill is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xfe6c196d.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function fulfill(uint64 round, bytes signature, uint256[] requestIds) returns()
func (drandOracle *DrandOracle) PackFulfill(round uint64, signature []byte, requestIds []*big.Int) []byte {
	enc, err := drandOracle.abi.Pack("fulfill", round, signature, requestIds)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackFulfill is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xfe6c196d.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function fulfill(uint64 round, bytes signature, uint256[] requestIds) returns()
func (drandOracle *DrandOracle) TryPackFulfill(round uint64, signature []byte, requestIds []*big.Int) ([]byte, error) {
	return drandOracle.abi.Pack("fulfill", round, signature, requestIds)
}

// PackMulticall is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xac9650d8.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function multicall(bytes[] data) returns(bytes[] results)
func (drandOracle *DrandOracle) PackMulticall(data [][]byte) []byte {
	enc, err := drandOracle.abi.Pack("multicall", data)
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
func (drandOracle *DrandOracle) TryPackMulticall(data [][]byte) ([]byte, error) {
	return drandOracle.abi.Pack("multicall", data)
}

// UnpackMulticall is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xac9650d8.
//
// Solidity: function multicall(bytes[] data) returns(bytes[] results)
func (drandOracle *DrandOracle) UnpackMulticall(data []byte) ([][]byte, error) {
	out, err := drandOracle.abi.Unpack("multicall", data)
	if err != nil {
		return *new([][]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([][]byte)).(*[][]byte)
	return out0, nil
}

// PackPublicKey is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x63ffab31.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function publicKey() pure returns((uint256[2],uint256[2]))
func (drandOracle *DrandOracle) PackPublicKey() []byte {
	enc, err := drandOracle.abi.Pack("publicKey")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackPublicKey is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x63ffab31.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function publicKey() pure returns((uint256[2],uint256[2]))
func (drandOracle *DrandOracle) TryPackPublicKey() ([]byte, error) {
	return drandOracle.abi.Pack("publicKey")
}

// UnpackPublicKey is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x63ffab31.
//
// Solidity: function publicKey() pure returns((uint256[2],uint256[2]))
func (drandOracle *DrandOracle) UnpackPublicKey(data []byte) (BLSPointG2, error) {
	out, err := drandOracle.abi.Unpack("publicKey", data)
	if err != nil {
		return *new(BLSPointG2), err
	}
	out0 := *abi.ConvertType(out[0], new(BLSPointG2)).(*BLSPointG2)
	return out0, nil
}

// PackRandomnessOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb1ab9bfe.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function randomnessOf(uint256 requestId) view returns(bytes32)
func (drandOracle *DrandOracle) PackRandomnessOf(requestId *big.Int) []byte {
	enc, err := drandOracle.abi.Pack("randomnessOf", requestId)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRandomnessOf is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xb1ab9bfe.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function randomnessOf(uint256 requestId) view returns(bytes32)
func (drandOracle *DrandOracle) TryPackRandomnessOf(requestId *big.Int) ([]byte, error) {
	return drandOracle.abi.Pack("randomnessOf", requestId)
}

// UnpackRandomnessOf is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xb1ab9bfe.
//
// Solidity: function randomnessOf(uint256 requestId) view returns(bytes32)
func (drandOracle *DrandOracle) UnpackRandomnessOf(data []byte) ([32]byte, error) {
	out, err := drandOracle.abi.Unpack("randomnessOf", data)
	if err != nil {
		return *new([32]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([32]byte)).(*[32]byte)
	return out0, nil
}

// PackRequestCount is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5badbe4c.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function requestCount() view returns(uint256)
func (drandOracle *DrandOracle) PackRequestCount() []byte {
	enc, err := drandOracle.abi.Pack("requestCount")
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRequestCount is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x5badbe4c.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function requestCount() view returns(uint256)
func (drandOracle *DrandOracle) TryPackRequestCount() ([]byte, error) {
	return drandOracle.abi.Pack("requestCount")
}

// UnpackRequestCount is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x5badbe4c.
//
// Solidity: function requestCount() view returns(uint256)
func (drandOracle *DrandOracle) UnpackRequestCount(data []byte) (*big.Int, error) {
	out, err := drandOracle.abi.Unpack("requestCount", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackRequestRandomness is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x2645186b.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function requestRandomness(uint24 callbackGasLimit) returns(uint256 requestId, uint64 round)
func (drandOracle *DrandOracle) PackRequestRandomness(callbackGasLimit *big.Int) []byte {
	enc, err := drandOracle.abi.Pack("requestRandomness", callbackGasLimit)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRequestRandomness is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x2645186b.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function requestRandomness(uint24 callbackGasLimit) returns(uint256 requestId, uint64 round)
func (drandOracle *DrandOracle) TryPackRequestRandomness(callbackGasLimit *big.Int) ([]byte, error) {
	return drandOracle.abi.Pack("requestRandomness", callbackGasLimit)
}

// RequestRandomnessOutput serves as a container for the return parameters of contract
// method RequestRandomness.
type RequestRandomnessOutput struct {
	RequestId *big.Int
	Round     uint64
}

// UnpackRequestRandomness is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x2645186b.
//
// Solidity: function requestRandomness(uint24 callbackGasLimit) returns(uint256 requestId, uint64 round)
func (drandOracle *DrandOracle) UnpackRequestRandomness(data []byte) (RequestRandomnessOutput, error) {
	out, err := drandOracle.abi.Unpack("requestRandomness", data)
	outstruct := new(RequestRandomnessOutput)
	if err != nil {
		return *outstruct, err
	}
	outstruct.RequestId = abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	outstruct.Round = *abi.ConvertType(out[1], new(uint64)).(*uint64)
	return *outstruct, nil
}

// PackRequests is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x81d12c58.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function requests(uint256 ) view returns(address consumer, uint64 round, uint24 callbackGasLimit, bool delivered)
func (drandOracle *DrandOracle) PackRequests(arg0 *big.Int) []byte {
	enc, err := drandOracle.abi.Pack("requests", arg0)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRequests is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x81d12c58.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function requests(uint256 ) view returns(address consumer, uint64 round, uint24 callbackGasLimit, bool delivered)
func (drandOracle *DrandOracle) TryPackRequests(arg0 *big.Int) ([]byte, error) {
	return drandOracle.abi.Pack("requests", arg0)
}

// RequestsOutput serves as a container for the return parameters of contract
// method Requests.
type RequestsOutput struct {
	Consumer         common.Address
	Round            uint64
	CallbackGasLimit *big.Int
	Delivered        bool
}

// UnpackRequests is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x81d12c58.
//
// Solidity: function requests(uint256 ) view returns(address consumer, uint64 round, uint24 callbackGasLimit, bool delivered)
func (drandOracle *DrandOracle) UnpackRequests(data []byte) (RequestsOutput, error) {
	out, err := drandOracle.abi.Unpack("requests", data)
	outstruct := new(RequestsOutput)
	if err != nil {
		return *outstruct, err
	}
	outstruct.Consumer = *abi.ConvertType(out[0], new(common.Address)).(*common.Address)
	outstruct.Round = *abi.ConvertType(out[1], new(uint64)).(*uint64)
	outstruct.CallbackGasLimit = abi.ConvertType(out[2], new(big.Int)).(*big.Int)
	outstruct.Delivered = *abi.ConvertType(out[3], new(bool)).(*bool)
	return *outstruct, nil
}

// PackRoundRandomness is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x16415f81.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function roundRandomness(uint64 ) view returns(bytes32)
func (drandOracle *DrandOracle) PackRoundRandomness(arg0 uint64) []byte {
	enc, err := drandOracle.abi.Pack("roundRandomness", arg0)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRoundRandomness is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x16415f81.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function roundRandomness(uint64 ) view returns(bytes32)
func (drandOracle *DrandOracle) TryPackRoundRandomness(arg0 uint64) ([]byte, error) {
	return drandOracle.abi.Pack("roundRandomness", arg0)
}

// UnpackRoundRandomness is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x16415f81.
//
// Solidity: function roundRandomness(uint64 ) view returns(bytes32)
func (drandOracle *DrandOracle) UnpackRoundRandomness(data []byte) ([32]byte, error) {
	out, err := drandOracle.abi.Unpack("roundRandomness", data)
	if err != nil {
		return *new([32]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([32]byte)).(*[32]byte)
	return out0, nil
}

// PackRoundTime is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x062af405.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function roundTime(uint64 round) pure returns(uint256)
func (drandOracle *DrandOracle) PackRoundTime(round uint64) []byte {
	enc, err := drandOracle.abi.Pack("roundTime", round)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackRoundTime is the Go binding used to pack the parameters required for calling
// the contract method with ID 0x062af405.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function roundTime(uint64 round) pure returns(uint256)
func (drandOracle *DrandOracle) TryPackRoundTime(round uint64) ([]byte, error) {
	return drandOracle.abi.Pack("roundTime", round)
}

// UnpackRoundTime is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0x062af405.
//
// Solidity: function roundTime(uint64 round) pure returns(uint256)
func (drandOracle *DrandOracle) UnpackRoundTime(data []byte) (*big.Int, error) {
	out, err := drandOracle.abi.Unpack("roundTime", data)
	if err != nil {
		return new(big.Int), err
	}
	out0 := abi.ConvertType(out[0], new(big.Int)).(*big.Int)
	return out0, nil
}

// PackVerifyRound is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xd286c71f.  This method will panic if any
// invalid/nil inputs are passed.
//
// Solidity: function verifyRound(uint64 round, bytes signature) returns(bytes32 randomness)
func (drandOracle *DrandOracle) PackVerifyRound(round uint64, signature []byte) []byte {
	enc, err := drandOracle.abi.Pack("verifyRound", round, signature)
	if err != nil {
		panic(err)
	}
	return enc
}

// TryPackVerifyRound is the Go binding used to pack the parameters required for calling
// the contract method with ID 0xd286c71f.  This method will return an error
// if any inputs are invalid/nil.
//
// Solidity: function verifyRound(uint64 round, bytes signature) returns(bytes32 randomness)
func (drandOracle *DrandOracle) TryPackVerifyRound(round uint64, signature []byte) ([]byte, error) {
	return drandOracle.abi.Pack("verifyRound", round, signature)
}

// UnpackVerifyRound is the Go binding that unpacks the parameters returned
// from invoking the contract method with ID 0xd286c71f.
//
// Solidity: function verifyRound(uint64 round, bytes signature) returns(bytes32 randomness)
func (drandOracle *DrandOracle) UnpackVerifyRound(data []byte) ([32]byte, error) {
	out, err := drandOracle.abi.Unpack("verifyRound", data)
	if err != nil {
		return *new([32]byte), err
	}
	out0 := *abi.ConvertType(out[0], new([32]byte)).(*[32]byte)
	return out0, nil
}

// DrandOracleInitialized represents a Initialized event raised by the DrandOracle contract.
type DrandOracleInitialized struct {
	Version uint64
	Raw     *types.Log // Blockchain specific contextual infos
}

const DrandOracleInitializedEventName = "Initialized"

// ContractEventName returns the user-defined event name.
func (DrandOracleInitialized) ContractEventName() string {
	return DrandOracleInitializedEventName
}

// UnpackInitializedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event Initialized(uint64 version)
func (drandOracle *DrandOracle) UnpackInitializedEvent(log *types.Log) (*DrandOracleInitialized, error) {
	event := "Initialized"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != drandOracle.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(DrandOracleInitialized)
	if len(log.Data) > 0 {
		if err := drandOracle.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range drandOracle.abi.Events[event].Inputs {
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

// DrandOracleRandomnessDelivered represents a RandomnessDelivered event raised by the DrandOracle contract.
type DrandOracleRandomnessDelivered struct {
	RequestId  *big.Int
	Round      uint64
	Randomness [32]byte
	Success    bool
	Raw        *types.Log // Blockchain specific contextual infos
}

const DrandOracleRandomnessDeliveredEventName = "RandomnessDelivered"

// ContractEventName returns the user-defined event name.
func (DrandOracleRandomnessDelivered) ContractEventName() string {
	return DrandOracleRandomnessDeliveredEventName
}

// UnpackRandomnessDeliveredEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event RandomnessDelivered(uint256 indexed requestId, uint64 indexed round, bytes32 randomness, bool success)
func (drandOracle *DrandOracle) UnpackRandomnessDeliveredEvent(log *types.Log) (*DrandOracleRandomnessDelivered, error) {
	event := "RandomnessDelivered"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != drandOracle.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(DrandOracleRandomnessDelivered)
	if len(log.Data) > 0 {
		if err := drandOracle.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range drandOracle.abi.Events[event].Inputs {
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

// DrandOracleRandomnessRequested represents a RandomnessRequested event raised by the DrandOracle contract.
type DrandOracleRandomnessRequested struct {
	RequestId        *big.Int
	Round            uint64
	Consumer         common.Address
	CallbackGasLimit *big.Int
	Raw              *types.Log // Blockchain specific contextual infos
}

const DrandOracleRandomnessRequestedEventName = "RandomnessRequested"

// ContractEventName returns the user-defined event name.
func (DrandOracleRandomnessRequested) ContractEventName() string {
	return DrandOracleRandomnessRequestedEventName
}

// UnpackRandomnessRequestedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event RandomnessRequested(uint256 indexed requestId, uint64 indexed round, address indexed consumer, uint24 callbackGasLimit)
func (drandOracle *DrandOracle) UnpackRandomnessRequestedEvent(log *types.Log) (*DrandOracleRandomnessRequested, error) {
	event := "RandomnessRequested"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != drandOracle.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(DrandOracleRandomnessRequested)
	if len(log.Data) > 0 {
		if err := drandOracle.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range drandOracle.abi.Events[event].Inputs {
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

// DrandOracleRoundVerified represents a RoundVerified event raised by the DrandOracle contract.
type DrandOracleRoundVerified struct {
	Round      uint64
	Randomness [32]byte
	Signature  []byte
	Raw        *types.Log // Blockchain specific contextual infos
}

const DrandOracleRoundVerifiedEventName = "RoundVerified"

// ContractEventName returns the user-defined event name.
func (DrandOracleRoundVerified) ContractEventName() string {
	return DrandOracleRoundVerifiedEventName
}

// UnpackRoundVerifiedEvent is the Go binding that unpacks the event data emitted
// by contract.
//
// Solidity: event RoundVerified(uint64 indexed round, bytes32 randomness, bytes signature)
func (drandOracle *DrandOracle) UnpackRoundVerifiedEvent(log *types.Log) (*DrandOracleRoundVerified, error) {
	event := "RoundVerified"
	if len(log.Topics) == 0 {
		return nil, bind.ErrNoEventSignature
	}
	if log.Topics[0] != drandOracle.abi.Events[event].ID {
		return nil, bind.ErrEventSignatureMismatch
	}
	out := new(DrandOracleRoundVerified)
	if len(log.Data) > 0 {
		if err := drandOracle.abi.UnpackIntoInterface(out, event, log.Data); err != nil {
			return nil, err
		}
	}
	var indexed abi.Arguments
	for _, arg := range drandOracle.abi.Events[event].Inputs {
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
func (drandOracle *DrandOracle) UnpackError(raw []byte) (any, error) {
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["AddressEmptyCode"].ID.Bytes()[:4]) {
		return drandOracle.UnpackAddressEmptyCodeError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["AlreadyDelivered"].ID.Bytes()[:4]) {
		return drandOracle.UnpackAlreadyDeliveredError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["BNAddFailed"].ID.Bytes()[:4]) {
		return drandOracle.UnpackBNAddFailedError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["FailedCall"].ID.Bytes()[:4]) {
		return drandOracle.UnpackFailedCallError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["InsufficientGas"].ID.Bytes()[:4]) {
		return drandOracle.UnpackInsufficientGasError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["InvalidDSTLength"].ID.Bytes()[:4]) {
		return drandOracle.UnpackInvalidDSTLengthError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["InvalidFieldElement"].ID.Bytes()[:4]) {
		return drandOracle.UnpackInvalidFieldElementError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["InvalidInitialization"].ID.Bytes()[:4]) {
		return drandOracle.UnpackInvalidInitializationError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["InvalidSignature"].ID.Bytes()[:4]) {
		return drandOracle.UnpackInvalidSignatureError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["MapToPointFailed"].ID.Bytes()[:4]) {
		return drandOracle.UnpackMapToPointFailedError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["ModExpFailed"].ID.Bytes()[:4]) {
		return drandOracle.UnpackModExpFailedError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["NotInitializing"].ID.Bytes()[:4]) {
		return drandOracle.UnpackNotInitializingError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["RoundNotVerified"].ID.Bytes()[:4]) {
		return drandOracle.UnpackRoundNotVerifiedError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["UnknownRequest"].ID.Bytes()[:4]) {
		return drandOracle.UnpackUnknownRequestError(raw[4:])
	}
	if bytes.Equal(raw[:4], drandOracle.abi.Errors["WrongRound"].ID.Bytes()[:4]) {
		return drandOracle.UnpackWrongRoundError(raw[4:])
	}
	return nil, errors.New("Unknown error")
}

// DrandOracleAddressEmptyCode represents a AddressEmptyCode error raised by the DrandOracle contract.
type DrandOracleAddressEmptyCode struct {
	Target common.Address
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error AddressEmptyCode(address target)
func DrandOracleAddressEmptyCodeErrorID() common.Hash {
	return common.HexToHash("0x9996b315c842ff135b8fc4a08ad5df1c344efbc03d2687aecc0678050d2aac89")
}

// UnpackAddressEmptyCodeError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error AddressEmptyCode(address target)
func (drandOracle *DrandOracle) UnpackAddressEmptyCodeError(raw []byte) (*DrandOracleAddressEmptyCode, error) {
	out := new(DrandOracleAddressEmptyCode)
	if err := drandOracle.abi.UnpackIntoInterface(out, "AddressEmptyCode", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleAlreadyDelivered represents a AlreadyDelivered error raised by the DrandOracle contract.
type DrandOracleAlreadyDelivered struct {
	RequestId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error AlreadyDelivered(uint256 requestId)
func DrandOracleAlreadyDeliveredErrorID() common.Hash {
	return common.HexToHash("0x5b7e830103e1087f82eb68e29b9e6af36523d13560c950832f16fd8cff2d75cd")
}

// UnpackAlreadyDeliveredError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error AlreadyDelivered(uint256 requestId)
func (drandOracle *DrandOracle) UnpackAlreadyDeliveredError(raw []byte) (*DrandOracleAlreadyDelivered, error) {
	out := new(DrandOracleAlreadyDelivered)
	if err := drandOracle.abi.UnpackIntoInterface(out, "AlreadyDelivered", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleBNAddFailed represents a BNAddFailed error raised by the DrandOracle contract.
type DrandOracleBNAddFailed struct {
	Input [4]*big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error BNAddFailed(uint256[4] input)
func DrandOracleBNAddFailedErrorID() common.Hash {
	return common.HexToHash("0x128e3f081264a27e299e756444e3f2d53d0eb86684ccc83c7f43386bd7eb85e6")
}

// UnpackBNAddFailedError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error BNAddFailed(uint256[4] input)
func (drandOracle *DrandOracle) UnpackBNAddFailedError(raw []byte) (*DrandOracleBNAddFailed, error) {
	out := new(DrandOracleBNAddFailed)
	if err := drandOracle.abi.UnpackIntoInterface(out, "BNAddFailed", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleFailedCall represents a FailedCall error raised by the DrandOracle contract.
type DrandOracleFailedCall struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error FailedCall()
func DrandOracleFailedCallErrorID() common.Hash {
	return common.HexToHash("0xd6bda27508c0fb6d8a39b4b122878dab26f731a7d4e4abe711dd3731899052a4")
}

// UnpackFailedCallError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error FailedCall()
func (drandOracle *DrandOracle) UnpackFailedCallError(raw []byte) (*DrandOracleFailedCall, error) {
	out := new(DrandOracleFailedCall)
	if err := drandOracle.abi.UnpackIntoInterface(out, "FailedCall", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleInsufficientGas represents a InsufficientGas error raised by the DrandOracle contract.
type DrandOracleInsufficientGas struct {
	RequestId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InsufficientGas(uint256 requestId)
func DrandOracleInsufficientGasErrorID() common.Hash {
	return common.HexToHash("0xb22db895256af10683fcd7550b474af0fbe8f3d51775f4bad8de5498d3bc3d63")
}

// UnpackInsufficientGasError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InsufficientGas(uint256 requestId)
func (drandOracle *DrandOracle) UnpackInsufficientGasError(raw []byte) (*DrandOracleInsufficientGas, error) {
	out := new(DrandOracleInsufficientGas)
	if err := drandOracle.abi.UnpackIntoInterface(out, "InsufficientGas", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleInvalidDSTLength represents a InvalidDSTLength error raised by the DrandOracle contract.
type DrandOracleInvalidDSTLength struct {
	Dst []byte
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InvalidDSTLength(bytes dst)
func DrandOracleInvalidDSTLengthErrorID() common.Hash {
	return common.HexToHash("0x26e4f9baeb90518c851224bee85cf8bb00dc37cd1d290eb78d3c29109fe12f18")
}

// UnpackInvalidDSTLengthError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InvalidDSTLength(bytes dst)
func (drandOracle *DrandOracle) UnpackInvalidDSTLengthError(raw []byte) (*DrandOracleInvalidDSTLength, error) {
	out := new(DrandOracleInvalidDSTLength)
	if err := drandOracle.abi.UnpackIntoInterface(out, "InvalidDSTLength", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleInvalidFieldElement represents a InvalidFieldElement error raised by the DrandOracle contract.
type DrandOracleInvalidFieldElement struct {
	X *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InvalidFieldElement(uint256 x)
func DrandOracleInvalidFieldElementErrorID() common.Hash {
	return common.HexToHash("0xd53e9415d9132c4a2535665bd6bf5337a74e46347860a2252863e80ebee1fa95")
}

// UnpackInvalidFieldElementError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InvalidFieldElement(uint256 x)
func (drandOracle *DrandOracle) UnpackInvalidFieldElementError(raw []byte) (*DrandOracleInvalidFieldElement, error) {
	out := new(DrandOracleInvalidFieldElement)
	if err := drandOracle.abi.UnpackIntoInterface(out, "InvalidFieldElement", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleInvalidInitialization represents a InvalidInitialization error raised by the DrandOracle contract.
type DrandOracleInvalidInitialization struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InvalidInitialization()
func DrandOracleInvalidInitializationErrorID() common.Hash {
	return common.HexToHash("0xf92ee8a957075833165f68c320933b1a1294aafc84ee6e0dd3fb178008f9aaf5")
}

// UnpackInvalidInitializationError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InvalidInitialization()
func (drandOracle *DrandOracle) UnpackInvalidInitializationError(raw []byte) (*DrandOracleInvalidInitialization, error) {
	out := new(DrandOracleInvalidInitialization)
	if err := drandOracle.abi.UnpackIntoInterface(out, "InvalidInitialization", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleInvalidSignature represents a InvalidSignature error raised by the DrandOracle contract.
type DrandOracleInvalidSignature struct {
	Round uint64
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error InvalidSignature(uint64 round)
func DrandOracleInvalidSignatureErrorID() common.Hash {
	return common.HexToHash("0xdc5fdae5034e3c0ba8cbdde73ba29d9b9550019f53024913526adacc6605676d")
}

// UnpackInvalidSignatureError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error InvalidSignature(uint64 round)
func (drandOracle *DrandOracle) UnpackInvalidSignatureError(raw []byte) (*DrandOracleInvalidSignature, error) {
	out := new(DrandOracleInvalidSignature)
	if err := drandOracle.abi.UnpackIntoInterface(out, "InvalidSignature", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleMapToPointFailed represents a MapToPointFailed error raised by the DrandOracle contract.
type DrandOracleMapToPointFailed struct {
	NoSqrt *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error MapToPointFailed(uint256 noSqrt)
func DrandOracleMapToPointFailedErrorID() common.Hash {
	return common.HexToHash("0x396ec7719f6f28c786833215448c444ed6cb2c3e5371ce32291410164ee9f831")
}

// UnpackMapToPointFailedError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error MapToPointFailed(uint256 noSqrt)
func (drandOracle *DrandOracle) UnpackMapToPointFailedError(raw []byte) (*DrandOracleMapToPointFailed, error) {
	out := new(DrandOracleMapToPointFailed)
	if err := drandOracle.abi.UnpackIntoInterface(out, "MapToPointFailed", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleModExpFailed represents a ModExpFailed error raised by the DrandOracle contract.
type DrandOracleModExpFailed struct {
	Base     *big.Int
	Exponent *big.Int
	Modulus  *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error ModExpFailed(uint256 base, uint256 exponent, uint256 modulus)
func DrandOracleModExpFailedErrorID() common.Hash {
	return common.HexToHash("0xc6daf7abde8e37ae3afa042300dc7612b6eff51c9364bc696f6fe1b1177ba50d")
}

// UnpackModExpFailedError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error ModExpFailed(uint256 base, uint256 exponent, uint256 modulus)
func (drandOracle *DrandOracle) UnpackModExpFailedError(raw []byte) (*DrandOracleModExpFailed, error) {
	out := new(DrandOracleModExpFailed)
	if err := drandOracle.abi.UnpackIntoInterface(out, "ModExpFailed", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleNotInitializing represents a NotInitializing error raised by the DrandOracle contract.
type DrandOracleNotInitializing struct {
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error NotInitializing()
func DrandOracleNotInitializingErrorID() common.Hash {
	return common.HexToHash("0xd7e6bcf8597daa127dc9f0048d2f08d5ef140a2cb659feabd700beff1f7a8302")
}

// UnpackNotInitializingError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error NotInitializing()
func (drandOracle *DrandOracle) UnpackNotInitializingError(raw []byte) (*DrandOracleNotInitializing, error) {
	out := new(DrandOracleNotInitializing)
	if err := drandOracle.abi.UnpackIntoInterface(out, "NotInitializing", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleRoundNotVerified represents a RoundNotVerified error raised by the DrandOracle contract.
type DrandOracleRoundNotVerified struct {
	Round uint64
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error RoundNotVerified(uint64 round)
func DrandOracleRoundNotVerifiedErrorID() common.Hash {
	return common.HexToHash("0x32eb29d4fc39749b62630d26ef4443b84edc81e3339cbebee87caeef9dc9e64d")
}

// UnpackRoundNotVerifiedError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error RoundNotVerified(uint64 round)
func (drandOracle *DrandOracle) UnpackRoundNotVerifiedError(raw []byte) (*DrandOracleRoundNotVerified, error) {
	out := new(DrandOracleRoundNotVerified)
	if err := drandOracle.abi.UnpackIntoInterface(out, "RoundNotVerified", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleUnknownRequest represents a UnknownRequest error raised by the DrandOracle contract.
type DrandOracleUnknownRequest struct {
	RequestId *big.Int
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error UnknownRequest(uint256 requestId)
func DrandOracleUnknownRequestErrorID() common.Hash {
	return common.HexToHash("0x1f79bbe7615659139997ff125b66c4ba38cac7dfa6b433c10ed50c7d053634ff")
}

// UnpackUnknownRequestError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error UnknownRequest(uint256 requestId)
func (drandOracle *DrandOracle) UnpackUnknownRequestError(raw []byte) (*DrandOracleUnknownRequest, error) {
	out := new(DrandOracleUnknownRequest)
	if err := drandOracle.abi.UnpackIntoInterface(out, "UnknownRequest", raw); err != nil {
		return nil, err
	}
	return out, nil
}

// DrandOracleWrongRound represents a WrongRound error raised by the DrandOracle contract.
type DrandOracleWrongRound struct {
	RequestId *big.Int
	Round     uint64
}

// ErrorID returns the hash of canonical representation of the error's signature.
//
// Solidity: error WrongRound(uint256 requestId, uint64 round)
func DrandOracleWrongRoundErrorID() common.Hash {
	return common.HexToHash("0x0960d19e58e6316eb423dd0fc62efc1d63999f0191a96ac1775ddafee92a3b0e")
}

// UnpackWrongRoundError is the Go binding used to decode the provided
// error data into the corresponding Go error struct.
//
// Solidity: error WrongRound(uint256 requestId, uint64 round)
func (drandOracle *DrandOracle) UnpackWrongRoundError(raw []byte) (*DrandOracleWrongRound, error) {
	out := new(DrandOracleWrongRound)
	if err := drandOracle.abi.UnpackIntoInterface(out, "WrongRound", raw); err != nil {
		return nil, err
	}
	return out, nil
}
