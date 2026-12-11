// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Test} from "forge-std/Test.sol";
import {DrandOracle} from "../src/DrandOracle.sol";
import {ProofOfProcess} from "../src/ProofOfProcess.sol";
import {Proxy} from "../src/Proxy.sol";

contract ProofOfProcessTest is Test {
    // Real evmnet rounds, from https://api.drand.sh/<CHAIN_HASH>/public/<round>
    uint64 constant ROUND_A = 1000;
    bytes constant SIG_A =
        hex"06fd5996329504d3a56b482d9222bf7205857d0a9559ddd216ca31a286f6a8cc0a120f021aac2f13553fb164f62bc3a5ca32c76dea88a777b39bcf3cac5fdbd6";
    uint64 constant ROUND_B = 1001;
    bytes constant SIG_B =
        hex"037ca0c482675da24ec2efed381ac9ac103ebfe834c798b0b8234828b309dc7704cafa24b93010156482236fed83576883f9fb15e7175216ed8d206e3e323d4c";

    bytes32 constant CP1 = keccak256("checkpoint 1");
    bytes32 constant CP2 = keccak256("checkpoint 2");
    bytes32 constant PHASH = keccak256("phash");
    bytes32 constant ROOT = keccak256("root");

    DrandOracle drand;
    ProofOfProcess pop;
    address artist = makeAddr("artist");
    address sessionKey = makeAddr("sessionKey");
    address stranger = makeAddr("stranger");

    function setUp() public {
        drand = DrandOracle(address(new Proxy(address(new DrandOracle()), address(this), "")));
        pop = ProofOfProcess(
            address(
                new Proxy(
                    address(new ProofOfProcess()), address(this), abi.encodeCall(ProofOfProcess.initialize, (drand))
                )
            )
        );
        vm.warp(drand.roundTime(ROUND_B));
    }

    function open() internal returns (uint256 id) {
        vm.prank(artist);
        id = pop.openSession(sessionKey);
    }

    function submit(uint256 id, bytes32 cp, bytes32 prev, uint64 round, bytes memory sig) internal returns (bytes32) {
        vm.prank(sessionKey);
        return pop.submitCheckpoint(id, cp, prev, round, sig);
    }

    function head(bytes32 prev, bytes32 cp, uint64 round) internal pure returns (bytes32) {
        return keccak256(abi.encode(prev, cp, round));
    }

    /// An open session with checkpoints at ROUND_A and ROUND_B.
    function twoCheckpoints() internal returns (uint256 id, bytes32 h2) {
        id = open();
        bytes32 h1 = submit(id, CP1, 0, ROUND_A, SIG_A);
        h2 = submit(id, CP2, h1, ROUND_B, SIG_B);
    }

    function test_Initialize() public view {
        assertEq(address(pop.drand()), address(drand));
    }

    function test_Initialize_OnlyOnce() public {
        vm.expectRevert();
        pop.initialize(drand);
    }

    function test_Initialize_RejectsZero() public {
        address impl = address(new ProofOfProcess());
        vm.expectRevert(ProofOfProcess.ZeroAddress.selector);
        new Proxy(impl, address(this), abi.encodeCall(ProofOfProcess.initialize, (DrandOracle(address(0)))));
    }

    function test_OpenSession() public {
        vm.expectEmit(address(pop));
        emit ProofOfProcess.SessionOpened(1, artist, sessionKey);
        uint256 id = open();

        assertEq(id, 1);
        assertEq(pop.sessionCount(), 1);
        ProofOfProcess.Session memory s = pop.verifyWork(id);
        assertEq(s.artist, artist);
        assertEq(s.sessionKey, sessionKey);
        assertEq(uint8(s.status), uint8(ProofOfProcess.SessionStatus.Open));
        assertEq(s.startedAt, block.timestamp);
        assertEq(s.chainHead, bytes32(0));

        vm.prank(stranger);
        assertEq(pop.openSession(stranger), 2);
    }

    function test_OpenSession_RejectsZeroKey() public {
        vm.prank(artist);
        vm.expectRevert(ProofOfProcess.ZeroAddress.selector);
        pop.openSession(address(0));
    }

    function test_OpenSession_ForwardsFundsToSessionKey() public {
        vm.deal(artist, 1 ether);
        vm.prank(artist);
        pop.openSession{value: 0.3 ether}(sessionKey);

        assertEq(sessionKey.balance, 0.3 ether);
        assertEq(artist.balance, 0.7 ether);
        assertEq(address(pop).balance, 0);
    }

    function test_OpenSession_RevertsIfKeyRefusesFunds() public {
        // This test contract has no receive function, so it refuses ETH.
        vm.deal(artist, 1 ether);
        vm.prank(artist);
        vm.expectRevert();
        pop.openSession{value: 0.3 ether}(address(this));

        assertEq(pop.sessionCount(), 0);
        assertEq(artist.balance, 1 ether);
    }

    function test_OpenSession_ArtistCanBeSessionKey() public {
        vm.prank(artist);
        uint256 id = pop.openSession(artist);
        vm.prank(artist);
        pop.submitCheckpoint(id, CP1, 0, ROUND_A, SIG_A);
        assertEq(pop.verifyWork(id).checkpointCount, 1);
    }

    function test_Submit_ChainsHeads() public {
        uint256 id = open();

        vm.expectEmit(address(pop));
        emit ProofOfProcess.CheckpointSubmitted(id, 0, CP1, ROUND_A, head(0, CP1, ROUND_A));
        bytes32 h1 = submit(id, CP1, 0, ROUND_A, SIG_A);
        assertEq(h1, head(0, CP1, ROUND_A));

        bytes32 h2 = submit(id, CP2, h1, ROUND_B, SIG_B);
        assertEq(h2, head(h1, CP2, ROUND_B));

        ProofOfProcess.Session memory s = pop.verifyWork(id);
        assertEq(s.chainHead, h2);
        assertEq(s.checkpointCount, 2);
        assertEq(s.lastRound, ROUND_B);
    }

    function test_Submit_VerifiesRoundInOracle() public {
        uint256 id = open();
        submit(id, CP1, 0, ROUND_A, SIG_A);
        assertEq(drand.roundRandomness(ROUND_A), sha256(SIG_A));
    }

    function test_Submit_AcceptsAlreadyVerifiedRoundWithoutSignature() public {
        drand.verifyRound(ROUND_A, SIG_A);
        uint256 id = open();
        submit(id, CP1, 0, ROUND_A, "");
        assertEq(pop.verifyWork(id).checkpointCount, 1);
    }

    function test_Submit_RejectsBadSignature() public {
        uint256 id = open();
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InvalidSignature.selector, ROUND_A));
        submit(id, CP1, 0, ROUND_A, SIG_B);
    }

    function test_Submit_RejectsFutureRound() public {
        // No valid signature exists for a round drand hasn't published.
        uint256 id = open();
        vm.expectRevert(abi.encodeWithSelector(DrandOracle.InvalidSignature.selector, ROUND_B + 1));
        submit(id, CP1, 0, ROUND_B + 1, SIG_B);
    }

    function test_Submit_RejectsStaleRound() public {
        uint256 id = open();
        bytes32 h1 = submit(id, CP1, 0, ROUND_B, SIG_B);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.StaleRound.selector, ROUND_A, ROUND_B));
        submit(id, CP2, h1, ROUND_A, SIG_A);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.StaleRound.selector, ROUND_B, ROUND_B));
        submit(id, CP2, h1, ROUND_B, SIG_B);
    }

    function test_Submit_RoundAgeLimit() public {
        uint64 maxAge = pop.MAX_ROUND_AGE();
        uint256 id = open();

        vm.warp(drand.roundTime(ROUND_A + maxAge));
        bytes32 h1 = submit(id, CP1, 0, ROUND_A, SIG_A);

        vm.warp(drand.roundTime(ROUND_B + maxAge + 1));
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.RoundTooOld.selector, ROUND_B, ROUND_B + maxAge + 1));
        submit(id, CP2, h1, ROUND_B, SIG_B);
    }

    function test_Submit_RejectsWrongPrevHead() public {
        uint256 id = open();
        bytes32 h1 = submit(id, CP1, 0, ROUND_A, SIG_A);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.ChainHeadMismatch.selector, h1, bytes32(0)));
        submit(id, CP2, 0, ROUND_B, SIG_B);
    }

    function test_Submit_RejectsEmptyHash() public {
        uint256 id = open();
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        submit(id, 0, 0, ROUND_A, SIG_A);
    }

    function test_Submit_RejectsOtherSender() public {
        uint256 id = open();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0, ROUND_A, SIG_A);
    }

    function test_Submit_RejectsArtist() public {
        // The artist named another key, so only that key can submit.
        uint256 id = open();
        vm.prank(artist);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0, ROUND_A, SIG_A);
    }

    function test_Submit_RejectsAnotherSessionsKey() public {
        uint256 id = open();
        address otherKey = makeAddr("otherKey");
        vm.prank(artist);
        pop.openSession(otherKey);
        vm.prank(otherKey);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0, ROUND_A, SIG_A);
    }

    function test_Submit_RejectsUnknownSession() public {
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        submit(7, CP1, 0, ROUND_A, SIG_A);
    }

    function test_Submit_RejectsFinalizedSession() public {
        (uint256 id, bytes32 h2) = twoCheckpoints();
        vm.prank(artist);
        pop.finalizeSession(id, PHASH, ROOT);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Finalized)
        );
        submit(id, CP1, h2, ROUND_B + 1, SIG_B);
    }

    function test_Finalize() public {
        (uint256 id, bytes32 h2) = twoCheckpoints();
        vm.warp(vm.getBlockTimestamp() + 10);

        vm.expectEmit(address(pop));
        emit ProofOfProcess.SessionFinalized(id, PHASH, ROOT);
        vm.prank(artist);
        pop.finalizeSession(id, PHASH, ROOT);

        ProofOfProcess.Session memory s = pop.verifyWork(id);
        assertEq(uint8(s.status), uint8(ProofOfProcess.SessionStatus.Finalized));
        assertEq(s.finalizedAt, vm.getBlockTimestamp());
        assertEq(s.finalWorkPHash, PHASH);
        assertEq(s.merkleRoot, ROOT);
        assertEq(s.chainHead, h2);
    }

    function test_Finalize_RejectsNoCheckpoints() public {
        uint256 id = open();
        vm.prank(artist);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NoCheckpoints.selector, id));
        pop.finalizeSession(id, PHASH, ROOT);
    }

    function test_Finalize_RejectsEmptyHashes() public {
        (uint256 id,) = twoCheckpoints();
        vm.startPrank(artist);
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        pop.finalizeSession(id, 0, ROOT);
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        pop.finalizeSession(id, PHASH, 0);
    }

    function test_Finalize_RejectsTwice() public {
        (uint256 id,) = twoCheckpoints();
        vm.startPrank(artist);
        pop.finalizeSession(id, PHASH, ROOT);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Finalized)
        );
        pop.finalizeSession(id, PHASH, ROOT);
    }

    function test_Finalize_RejectsOtherArtist() public {
        (uint256 id,) = twoCheckpoints();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.finalizeSession(id, PHASH, ROOT);
    }

    function test_Finalize_RejectsSessionKey() public {
        (uint256 id,) = twoCheckpoints();
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.finalizeSession(id, PHASH, ROOT);
    }

    function test_Withdraw_OpenAndFinalized() public {
        uint256 openId = open();
        (uint256 finalId,) = twoCheckpoints();
        vm.startPrank(artist);
        pop.finalizeSession(finalId, PHASH, ROOT);

        vm.expectEmit(address(pop));
        emit ProofOfProcess.SessionWithdrawn(openId);
        pop.withdrawSession(openId);
        pop.withdrawSession(finalId);

        assertEq(uint8(pop.verifyWork(openId).status), uint8(ProofOfProcess.SessionStatus.Withdrawn));
        ProofOfProcess.Session memory s = pop.verifyWork(finalId);
        assertEq(uint8(s.status), uint8(ProofOfProcess.SessionStatus.Withdrawn));
        assertEq(s.finalWorkPHash, PHASH); // the record stays
    }

    function test_Withdraw_RejectsTwice() public {
        uint256 id = open();
        vm.startPrank(artist);
        pop.withdrawSession(id);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Withdrawn)
        );
        pop.withdrawSession(id);
    }

    function test_Withdraw_RejectsOtherArtist() public {
        uint256 id = open();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.withdrawSession(id);
    }

    function test_Withdraw_RejectsSessionKey() public {
        uint256 id = open();
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.withdrawSession(id);
    }

    function test_Withdraw_BlocksFurtherCheckpoints() public {
        uint256 id = open();
        vm.prank(artist);
        pop.withdrawSession(id);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Withdrawn)
        );
        submit(id, CP1, 0, ROUND_A, SIG_A);
    }

    function test_VerifyWork_RejectsUnknown() public {
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 0));
        pop.verifyWork(0);
    }
}
