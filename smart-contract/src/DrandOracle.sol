// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {BLS} from "bls-solidity/libraries/BLS.sol";
import {Upgradeable} from "./Upgradeable.sol";

interface IRandomnessConsumer {
    function receiveRandomness(uint256 requestId, bytes32 randomness) external;
}

/// Verifiable randomness from drand's evmnet network; see smart-contract/README.md.
contract DrandOracle is Upgradeable {
    // drand evmnet: https://api.drand.sh/04f1e9062b8a81f848fded9c12306733282b2727ecced50032187751166ec8c3/info

    bytes32 public constant CHAIN_HASH = 0x04f1e9062b8a81f848fded9c12306733282b2727ecced50032187751166ec8c3;
    uint256 public constant GENESIS_TIME = 1727521075;
    uint256 public constant PERIOD = 3;
    string public constant DST = "BLS_SIG_BN254G1_XMD:KECCAK-256_SVDW_RO_NUL_";

    function publicKey() public pure returns (BLS.PointG2 memory) {
        return BLS.PointG2(
            [
                0x0557ec32c2ad488e4d4f6008f89a346f18492092ccc0d594610de2732c8b808f,
                0x07e1d1d335df83fa98462005690372c643340060d205306a9aa8106b6bd0b382
            ],
            [
                0x297d3a4f9749b33eb2d904c9d9ebf17224150ddd7abd7567a9bec6c74480ee0b,
                0x0095685ae3a85ba243747b1b2f426049010f6b73a0cf1d389351d5aaaa1047f6
            ]
        );
    }

    /// How many rounds after the latest published one a request is assigned: the round is published 1 to 2 periods
    /// after it is requested, which leaves room for drift between block timestamps and drand's clock.
    uint64 public constant ROUND_DELAY = 2;

    /// Gas kept back for the call itself when checking that a callback can get its full gas limit.
    uint256 internal constant CALLBACK_OVERHEAD = 10_000;

    struct Request {
        address consumer;
        uint64 round;
        uint24 callbackGasLimit;
        bool delivered;
    }

    /// Number of requests made; request ids run from 1 to requestCount.
    uint256 public requestCount;
    mapping(uint256 => Request) public requests;
    /// sha256 of each verified round's signature; zero for rounds not verified yet.
    mapping(uint64 => bytes32) public roundRandomness;

    event RandomnessRequested(
        uint256 indexed requestId, uint64 indexed round, address indexed consumer, uint24 callbackGasLimit
    );
    event RoundVerified(uint64 indexed round, bytes32 randomness, bytes signature);
    /// `success` is false if the consumer's callback reverted or ran out of gas. The randomness is still stored and
    /// can be read with randomnessOf().
    event RandomnessDelivered(uint256 indexed requestId, uint64 indexed round, bytes32 randomness, bool success);

    error InvalidSignature(uint64 round);
    error UnknownRequest(uint256 requestId);
    error AlreadyDelivered(uint256 requestId);
    error RoundNotVerified(uint64 round);
    error WrongRound(uint256 requestId, uint64 round);
    error InsufficientGas(uint256 requestId);

    /// Requests the randomness of a future round. If `callbackGasLimit` is non-zero, the caller is a contract that
    /// gets receiveRandomness() with that much gas once the round is fulfilled. With zero there is no callback;
    /// read the result with randomnessOf() once RandomnessDelivered is emitted.
    function requestRandomness(uint24 callbackGasLimit) external returns (uint256 requestId, uint64 round) {
        round = currentRound() + ROUND_DELAY;
        requestId = ++requestCount;
        requests[requestId] = Request(msg.sender, round, callbackGasLimit, false);
        emit RandomnessRequested(requestId, round, msg.sender, callbackGasLimit);
    }

    /// Verifies `signature` for `round` and delivers the randomness to `requestIds`, which must all be for `round`.
    /// Requests already delivered are skipped. If the round was verified before, `signature` is ignored.
    function fulfill(uint64 round, bytes calldata signature, uint256[] calldata requestIds) external {
        bytes32 randomness = roundRandomness[round];
        if (randomness == 0) randomness = verifyRound(round, signature);

        // A batch with an unknown or wrong request fails as a whole.
        for (uint256 i = 0; i < requestIds.length; i++) {
            Request storage request = _request(requestIds[i]);
            // forge-lint: disable-next-line(require-revert-in-loop)
            if (request.round != round) revert WrongRound(requestIds[i], round);
            if (!request.delivered) _deliver(requestIds[i], request, randomness);
        }
    }

    /// Delivers a request whose round has already been verified, e.g. one left out of fulfill().
    function deliver(uint256 requestId) external {
        Request storage request = _request(requestId);
        if (request.delivered) revert AlreadyDelivered(requestId);
        bytes32 randomness = roundRandomness[request.round];
        if (randomness == 0) revert RoundNotVerified(request.round);
        _deliver(requestId, request, randomness);
    }

    /// Verifies and stores a round without delivering anything. Anyone can call it.
    function verifyRound(uint64 round, bytes calldata signature) public returns (bytes32 randomness) {
        randomness = roundRandomness[round];
        if (randomness != 0) return randomness;

        BLS.PointG1 memory sig = BLS.g1Unmarshal(signature);
        // The pairing check burns all the gas it's given on a point that isn't on the curve; fail cheaply instead.
        if (!BLS.isValidPointG1(sig)) revert InvalidSignature(round);
        (bool pairingSuccess, bool callSuccess) = BLS.verifySingle(
            sig, publicKey(), BLS.hashToPoint(bytes(DST), abi.encodePacked(keccak256(abi.encodePacked(round))))
        );
        if (!pairingSuccess || !callSuccess) revert InvalidSignature(round);

        randomness = sha256(signature);
        roundRandomness[round] = randomness;
        emit RoundVerified(round, randomness, signature);
    }

    /// The randomness of a request, or zero if its round hasn't been verified yet.
    function randomnessOf(uint256 requestId) external view returns (bytes32) {
        return roundRandomness[_request(requestId).round];
    }

    /// The latest round drand has published by the current block's timestamp (0 before genesis).
    function currentRound() public view returns (uint64) {
        // Rounds are picked by time by design; ROUND_DELAY absorbs validators' leeway on timestamps.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp < GENESIS_TIME) return 0;
        // A uint64 holds rounds for longer than the chain will exist.
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint64((block.timestamp - GENESIS_TIME) / PERIOD + 1);
    }

    function roundTime(uint64 round) public pure returns (uint256) {
        return round == 0 ? GENESIS_TIME : GENESIS_TIME + (round - 1) * PERIOD;
    }

    function _request(uint256 requestId) internal view returns (Request storage request) {
        request = requests[requestId];
        // forge-lint: disable-next-line(require-revert-in-loop)
        if (request.consumer == address(0)) revert UnknownRequest(requestId);
    }

    function _deliver(uint256 requestId, Request storage request, bytes32 randomness) internal {
        request.delivered = true;

        bool success = true;
        uint256 gasLimit = request.callbackGasLimit;
        if (gasLimit > 0) {
            // A call gets at most 63/64 of the remaining gas (EIP-150). Without this check, whoever submits the
            // transaction could make the callback fail by sending just too little gas.
            // forge-lint: disable-next-line(require-revert-in-loop)
            if (gasleft() < gasLimit * 64 / 63 + CALLBACK_OVERHEAD) revert InsufficientGas(requestId);

            bytes memory data = abi.encodeCall(IRandomnessConsumer.receiveRandomness, (requestId, randomness));
            address consumer = request.consumer;
            // Assembly so the consumer's return data is never copied: a huge one can't run this call out of gas.
            assembly {
                success := call(gasLimit, consumer, 0, add(data, 0x20), mload(data), 0, 0)
            }
        }

        // The request is marked delivered before the call, so a re-entering consumer can't deliver it twice or
        // fabricate a delivery; it can only emit other requests' events first.
        // forge-lint: disable-next-line(reentrancy-events)
        emit RandomnessDelivered(requestId, request.round, randomness, success);
    }
}
