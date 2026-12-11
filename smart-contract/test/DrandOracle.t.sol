// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Test} from "forge-std/Test.sol";
import {DrandOracle, IRandomnessConsumer} from "../src/DrandOracle.sol";
import {Proxy} from "../src/Proxy.sol";

contract Consumer is IRandomnessConsumer {
    DrandOracle internal oracle;
    uint256 public calls;
    uint256 public lastRequestId;
    bytes32 public lastRandomness;

    constructor(DrandOracle oracle_) {
        oracle = oracle_;
    }

    function request(uint24 gasLimit) external returns (uint256 requestId, uint64 round) {
        return oracle.requestRandomness(gasLimit);
    }

    function receiveRandomness(uint256 requestId, bytes32 randomness) external virtual {
        require(msg.sender == address(oracle), "not the oracle");
        calls++;
        lastRequestId = requestId;
        lastRandomness = randomness;
    }
}

contract RevertingConsumer is Consumer {
    constructor(DrandOracle oracle_) Consumer(oracle_) {}

    function receiveRandomness(uint256, bytes32) external pure override {
        revert("nope");
    }
}

contract DrandOracleTest is Test {
    // Real evmnet rounds, from https://api.drand.sh/<CHAIN_HASH>/public/<round>
    uint64 constant ROUND_A = 1000;
    bytes constant SIG_A =
        hex"06fd5996329504d3a56b482d9222bf7205857d0a9559ddd216ca31a286f6a8cc0a120f021aac2f13553fb164f62bc3a5ca32c76dea88a777b39bcf3cac5fdbd6";
    bytes32 constant RANDOMNESS_A = 0x0e6745667465a6f9dce5d5f994656955080be14c469ff17fc4fc588c925a8504;

    uint64 constant ROUND_B = 1001;
    bytes constant SIG_B =
        hex"037ca0c482675da24ec2efed381ac9ac103ebfe834c798b0b8234828b309dc7704cafa24b93010156482236fed83576883f9fb15e7175216ed8d206e3e323d4c";
    bytes32 constant RANDOMNESS_B = 0x07a9dc5fd8254ee9f748abe16235c0daad1159a3fcaff52c3fca262989a6724a;

    uint64 constant ROUND_LATE = 23149603;
    bytes constant SIG_LATE =
        hex"01a6b3a61a8d9729d9496f085c7ff90d5263921db37eafc76cdadb003c94481a18f50f0f326c9d9559a17fc4861c1df79f4d808d7efac4829bd62d0e88ef825d";
    bytes32 constant RANDOMNESS_LATE = 0xd130d7c5fa812870ae26eebb8af85c82f4cf3829493c97f5ac4a4b880dbf710b;

    DrandOracle oracle;
    Consumer consumer;

    function setUp() public {
        oracle = DrandOracle(address(new Proxy(address(new DrandOracle()), address(this), "")));
        consumer = new Consumer(oracle);
    }

    /// Warps to when `round` is ROUND_DELAY rounds away, so a request now is assigned `round`.
    function warpToRequest(uint64 round) internal {
        vm.warp(oracle.roundTime(round - oracle.ROUND_DELAY()));
    }

    function ids(uint256 a) internal pure returns (uint256[] memory r) {
        r = new uint256[](1);
        r[0] = a;
    }

    function test_VerifyRound_MatchesDrand() public {
        assertEq(oracle.verifyRound(ROUND_A, SIG_A), RANDOMNESS_A);
        assertEq(oracle.verifyRound(ROUND_B, SIG_B), RANDOMNESS_B);
        assertEq(oracle.verifyRound(ROUND_LATE, SIG_LATE), RANDOMNESS_LATE);
        assertEq(oracle.roundRandomness(ROUND_A), RANDOMNESS_A);
    }

    function test_VerifyRound_EmitsEvent() public {
        vm.expectEmit(address(oracle));
        emit DrandOracle.RoundVerified(ROUND_A, RANDOMNESS_A, SIG_A);
        oracle.verifyRound(ROUND_A, SIG_A);
    }

    function test_VerifyRound_RejectsAnotherRoundsSignature() public {
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InvalidSignature.selector, ROUND_A));
        oracle.verifyRound(ROUND_A, SIG_B);
    }

    function test_VerifyRound_RejectsTamperedSignature() public {
        bytes memory sig = SIG_A;
        sig[63] ^= 0x01;
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InvalidSignature.selector, ROUND_A));
        oracle.verifyRound{gas: 1_000_000}(ROUND_A, sig);
    }

    function test_VerifyRound_RejectsWrongLength() public {
        vm.expectRevert();
        oracle.verifyRound(ROUND_A, hex"1234");
    }

    function test_VerifyRound_SecondCallReturnsStoredValue() public {
        oracle.verifyRound(ROUND_A, SIG_A);
        // Already verified, so the signature isn't checked again.
        assertEq(oracle.verifyRound(ROUND_A, ""), RANDOMNESS_A);
    }

    function test_CurrentRound() public {
        vm.warp(oracle.GENESIS_TIME() - 1);
        assertEq(oracle.currentRound(), 0);
        vm.warp(oracle.GENESIS_TIME());
        assertEq(oracle.currentRound(), 1);
        vm.warp(oracle.GENESIS_TIME() + oracle.PERIOD() - 1);
        assertEq(oracle.currentRound(), 1);
        vm.warp(oracle.GENESIS_TIME() + oracle.PERIOD());
        assertEq(oracle.currentRound(), 2);
        vm.warp(oracle.roundTime(ROUND_LATE));
        assertEq(oracle.currentRound(), ROUND_LATE);
    }

    function test_Request_IsForAFutureRound() public {
        vm.warp(oracle.roundTime(ROUND_A) + 1);
        (uint256 id, uint64 round) = consumer.request(100_000);
        assertEq(id, 1);
        assertEq(round, ROUND_A + oracle.ROUND_DELAY());
        assertGt(oracle.roundTime(round), block.timestamp);
    }

    function test_Request_EmitsEventAndRecords() public {
        warpToRequest(ROUND_A);
        vm.expectEmit(address(oracle));
        emit DrandOracle.RandomnessRequested(1, ROUND_A, address(consumer), 123);
        consumer.request(123);

        (address who, uint64 round, uint24 gasLimit, bool delivered) = oracle.requests(1);
        assertEq(who, address(consumer));
        assertEq(round, ROUND_A);
        assertEq(gasLimit, 123);
        assertFalse(delivered);
        assertEq(oracle.requestCount(), 1);
        assertEq(oracle.randomnessOf(1), bytes32(0));
    }

    function test_Fulfill_CallsBackConsumer() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);

        vm.expectEmit(address(oracle));
        emit DrandOracle.RandomnessDelivered(id, ROUND_A, RANDOMNESS_A, true);
        oracle.fulfill(ROUND_A, SIG_A, ids(id));

        assertEq(consumer.calls(), 1);
        assertEq(consumer.lastRequestId(), id);
        assertEq(consumer.lastRandomness(), RANDOMNESS_A);
        assertEq(oracle.randomnessOf(id), RANDOMNESS_A);
        (,,, bool delivered) = oracle.requests(id);
        assertTrue(delivered);
    }

    function test_Fulfill_AnyoneCanSubmit() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        vm.prank(makeAddr("stranger"));
        oracle.fulfill(ROUND_A, SIG_A, ids(id));
        assertEq(consumer.lastRandomness(), RANDOMNESS_A);
    }

    function test_Fulfill_RejectsInvalidSignature() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InvalidSignature.selector, ROUND_A));
        oracle.fulfill(ROUND_A, SIG_B, ids(id));
    }

    function test_Fulfill_BatchesRequestsOfOneRound() public {
        warpToRequest(ROUND_A);
        Consumer other = new Consumer(oracle);
        (uint256 id1,) = consumer.request(100_000);
        (uint256 id2,) = other.request(100_000);

        uint256[] memory both = new uint256[](2);
        both[0] = id1;
        both[1] = id2;
        oracle.fulfill(ROUND_A, SIG_A, both);

        assertEq(consumer.lastRandomness(), RANDOMNESS_A);
        assertEq(other.lastRandomness(), RANDOMNESS_A);
    }

    function test_Fulfill_RejectsRequestOfAnotherRound() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.WrongRound.selector, id, ROUND_B));
        oracle.fulfill(ROUND_B, SIG_B, ids(id));
    }

    function test_Fulfill_RejectsUnknownRequest() public {
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.UnknownRequest.selector, 42));
        oracle.fulfill(ROUND_A, SIG_A, ids(42));
    }

    function test_Fulfill_SkipsDeliveredRequests() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        oracle.fulfill(ROUND_A, SIG_A, ids(id));
        oracle.fulfill(ROUND_A, SIG_A, ids(id));
        assertEq(consumer.calls(), 1);
    }

    function test_Fulfill_RevertingCallbackStillDelivers() public {
        RevertingConsumer bad = new RevertingConsumer(oracle);
        warpToRequest(ROUND_A);
        (uint256 id,) = bad.request(100_000);

        vm.expectEmit(address(oracle));
        emit DrandOracle.RandomnessDelivered(id, ROUND_A, RANDOMNESS_A, false);
        oracle.fulfill(ROUND_A, SIG_A, ids(id));

        assertEq(oracle.randomnessOf(id), RANDOMNESS_A);
        (,,, bool delivered) = oracle.requests(id);
        assertTrue(delivered);
    }

    function test_Fulfill_RevertsIfCallbackWouldBeShortOfGas() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(1_000_000);
        oracle.verifyRound(ROUND_A, SIG_A);

        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InsufficientGas.selector, id));
        oracle.fulfill{gas: 500_000}(ROUND_A, SIG_A, ids(id));

        (,,, bool delivered) = oracle.requests(id);
        assertFalse(delivered);
    }

    function test_Request_WithoutCallback() public {
        address user = makeAddr("user");
        warpToRequest(ROUND_A);
        vm.prank(user);
        (uint256 id,) = oracle.requestRandomness(0);

        oracle.fulfill(ROUND_A, SIG_A, ids(id));
        assertEq(oracle.randomnessOf(id), RANDOMNESS_A);
    }

    function test_Deliver_AfterRoundVerified() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        oracle.verifyRound(ROUND_A, SIG_A);
        oracle.deliver(id);
        assertEq(consumer.lastRandomness(), RANDOMNESS_A);
    }

    function test_Deliver_RejectsUnverifiedRound() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.RoundNotVerified.selector, ROUND_A));
        oracle.deliver(id);
    }

    function test_Deliver_RejectsTwice() public {
        warpToRequest(ROUND_A);
        (uint256 id,) = consumer.request(100_000);
        oracle.fulfill(ROUND_A, SIG_A, ids(id));
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.AlreadyDelivered.selector, id));
        oracle.deliver(id);
    }
}
