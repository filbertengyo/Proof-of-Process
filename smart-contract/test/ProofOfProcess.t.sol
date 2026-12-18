// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Test, Vm} from "forge-std/Test.sol";
import {ProofOfProcess} from "../src/ProofOfProcess.sol";
import {Proxy} from "../src/Proxy.sol";

contract ProofOfProcessTest is Test {
    bytes32 constant CP1 = keccak256("checkpoint 1");
    bytes32 constant CP2 = keccak256("checkpoint 2");
    bytes32 constant PHASH = keccak256("phash");
    bytes32 constant CID = keccak256("cid");

    ProofOfProcess pop;
    address artist = makeAddr("artist");
    address sessionKey = makeAddr("sessionKey");
    address stranger = makeAddr("stranger");
    address verifier = makeAddr("verifier");
    address verifier2 = makeAddr("verifier2");

    function setUp() public {
        pop = ProofOfProcess(address(new Proxy(address(new ProofOfProcess()), address(this), "")));
    }

    function open() internal returns (uint256 id) {
        vm.prank(artist);
        id = pop.openSession(sessionKey);
    }

    function submit(uint256 id, bytes32 cp, bytes32 prev) internal returns (bytes32) {
        vm.prank(sessionKey);
        return pop.submitCheckpoint(id, cp, prev);
    }

    function head(bytes32 prev, bytes32 cp) internal pure returns (bytes32) {
        return keccak256(abi.encode(prev, cp));
    }

    /// An open session with two checkpoints.
    function twoCheckpoints() internal returns (uint256 id, bytes32 h2) {
        id = open();
        bytes32 h1 = submit(id, CP1, 0);
        h2 = submit(id, CP2, h1);
    }

    /// A finalized session with two checkpoints.
    function finalized() internal returns (uint256 id) {
        (id,) = twoCheckpoints();
        vm.prank(artist);
        pop.finalizeSession(id, PHASH, CID);
    }

    function judge(address who, uint256 id, ProofOfProcess.Verdict verdict, string memory reason) internal {
        vm.prank(who);
        pop.submitVerdict(id, verdict, reason);
    }

    /// Every verdict on a session, in one page.
    function allVerdicts(uint256 id) internal view returns (ProofOfProcess.VerdictRecord[] memory) {
        return pop.verdictsOf(id, 0, type(uint256).max);
    }

    function assertCounts(uint256 id, uint256 pass, uint256 fail, uint256 inconclusive) internal view {
        (uint256 p, uint256 f, uint256 i) = pop.verdictCounts(id);
        assertEq(p, pass, "pass");
        assertEq(f, fail, "fail");
        assertEq(i, inconclusive, "inconclusive");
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
        pop.submitCheckpoint(id, CP1, 0);
        assertEq(pop.verifyWork(id).checkpointCount, 1);
    }

    function test_Submit_ChainsHeads() public {
        uint256 id = open();

        vm.expectEmit(address(pop));
        emit ProofOfProcess.CheckpointSubmitted(id, 0, CP1, head(0, CP1));
        bytes32 h1 = submit(id, CP1, 0);
        assertEq(h1, head(0, CP1));

        bytes32 h2 = submit(id, CP2, h1);
        assertEq(h2, head(h1, CP2));

        ProofOfProcess.Session memory s = pop.verifyWork(id);
        assertEq(s.chainHead, h2);
        assertEq(s.checkpointCount, 2);
    }

    function test_Submit_RejectsWrongPrevHead() public {
        uint256 id = open();
        bytes32 h1 = submit(id, CP1, 0);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.ChainHeadMismatch.selector, h1, bytes32(0)));
        submit(id, CP2, 0);
    }

    function test_Submit_RejectsEmptyHash() public {
        uint256 id = open();
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        submit(id, 0, 0);
    }

    function test_Submit_RejectsOtherSender() public {
        uint256 id = open();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0);
    }

    function test_Submit_RejectsArtist() public {
        // The artist named another key, so only that key can submit.
        uint256 id = open();
        vm.prank(artist);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0);
    }

    function test_Submit_RejectsAnotherSessionsKey() public {
        uint256 id = open();
        address otherKey = makeAddr("otherKey");
        vm.prank(artist);
        pop.openSession(otherKey);
        vm.prank(otherKey);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionKey.selector, id));
        pop.submitCheckpoint(id, CP1, 0);
    }

    function test_Submit_RejectsUnknownSession() public {
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        submit(7, CP1, 0);
    }

    function test_Submit_RejectsFinalizedSession() public {
        (uint256 id, bytes32 h2) = twoCheckpoints();
        vm.prank(artist);
        pop.finalizeSession(id, PHASH, CID);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Finalized)
        );
        submit(id, CP1, h2);
    }

    function test_Finalize() public {
        (uint256 id, bytes32 h2) = twoCheckpoints();
        vm.warp(vm.getBlockTimestamp() + 10);

        vm.expectEmit(address(pop));
        emit ProofOfProcess.SessionFinalized(id, PHASH, CID);
        vm.prank(artist);
        pop.finalizeSession(id, PHASH, CID);

        ProofOfProcess.Session memory s = pop.verifyWork(id);
        assertEq(uint8(s.status), uint8(ProofOfProcess.SessionStatus.Finalized));
        assertEq(s.finalizedAt, vm.getBlockTimestamp());
        assertEq(s.finalWorkPHash, PHASH);
        assertEq(s.filesCid, CID);
        assertEq(s.chainHead, h2);
    }

    bytes32 constant KNOWN = 0x0123456789abcdeffedcba987654321000112233445566778899aabbccddeeff;
    bytes32 constant CHUNK_EVENT = keccak256("PHashChunk(uint256,uint256,bytes32)");

    function test_PHashChunk_SplitsFromTheTop() public view {
        assertEq(pop.phashChunk(KNOWN, 0), 0x0123);
        assertEq(pop.phashChunk(KNOWN, 1), 0x4567);
        assertEq(pop.phashChunk(KNOWN, 4), 0xfedc);
        assertEq(pop.phashChunk(KNOWN, 15), 0xeeff);
    }

    function test_PHashChunkKey_Layout() public view {
        assertEq(pop.phashChunkKey(0, 0x0123), (uint256(1) << 32) | 0x0123);
        assertEq(pop.phashChunkKey(15, 0xeeff), (uint256(1) << 32) | (uint256(15) << 16) | 0xeeff);
        assertEq(pop.PHASH_INDEX_VERSION(), 1);
        assertEq(pop.PHASH_CHUNKS() * pop.PHASH_CHUNK_BITS(), 256);
    }

    /// The PHashChunk events `logs` hold, as (key, sessionId, hash), in order.
    function chunkEvents(Vm.Log[] memory logs)
        internal
        pure
        returns (uint256[] memory keys, uint256[] memory ids, bytes32[] memory hashes)
    {
        uint256 n;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics[0] == CHUNK_EVENT) n++;
        }
        keys = new uint256[](n);
        ids = new uint256[](n);
        hashes = new bytes32[](n);
        n = 0;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics[0] != CHUNK_EVENT) continue;
            keys[n] = uint256(logs[i].topics[1]);
            ids[n] = uint256(logs[i].topics[2]);
            hashes[n] = abi.decode(logs[i].data, (bytes32));
            n++;
        }
    }

    function test_Finalize_IndexesPHashChunks() public {
        (uint256 id,) = twoCheckpoints();
        vm.recordLogs();
        vm.prank(artist);
        pop.finalizeSession(id, KNOWN, CID);

        (uint256[] memory keys, uint256[] memory ids, bytes32[] memory hashes) = chunkEvents(vm.getRecordedLogs());
        assertEq(keys.length, 16);
        for (uint256 i = 0; i < 16; i++) {
            // Chunk i of KNOWN is its hex digits 4i..4i+3.
            uint256 value = (uint256(KNOWN) >> (240 - 16 * i)) & 0xffff;
            assertEq(keys[i], (uint256(1) << 32) | (i << 16) | value, "key");
            assertEq(ids[i], id, "sessionId");
            assertEq(hashes[i], KNOWN, "hash");
        }
    }

    function test_Finalize_SameImageIndexedForEachSession() public {
        (uint256 a,) = twoCheckpoints();
        (uint256 b,) = twoCheckpoints();
        vm.recordLogs();
        vm.startPrank(artist);
        pop.finalizeSession(a, KNOWN, CID);
        pop.finalizeSession(b, KNOWN, CID);
        vm.stopPrank();

        (uint256[] memory keys, uint256[] memory ids,) = chunkEvents(vm.getRecordedLogs());
        assertEq(keys.length, 32);
        for (uint256 i = 0; i < 16; i++) {
            assertEq(keys[i], keys[16 + i]);
            assertEq(ids[i], a);
            assertEq(ids[16 + i], b);
        }
    }

    /// The guarantee clients rely on: flipping up to PHASH_CHUNKS - 1 bits leaves at least one chunk unchanged.
    function testFuzz_PHashChunks_ShareOneWithin15Bits(bytes32 h, uint256 seed, uint8 flips) public view {
        flips = uint8(bound(flips, 0, 15));
        uint256 mask;
        for (uint256 i = 0; i < flips; i++) {
            mask |= uint256(1) << (uint256(keccak256(abi.encode(seed, i))) % 256);
        }
        bytes32 other = h ^ bytes32(mask);
        bool shared;
        for (uint256 i = 0; i < 16; i++) {
            if (pop.phashChunk(h, i) == pop.phashChunk(other, i)) shared = true;
        }
        assertTrue(shared);
    }

    function test_Finalize_RejectsNoCheckpoints() public {
        uint256 id = open();
        vm.prank(artist);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NoCheckpoints.selector, id));
        pop.finalizeSession(id, PHASH, CID);
    }

    function test_Finalize_RejectsEmptyHashes() public {
        (uint256 id,) = twoCheckpoints();
        vm.startPrank(artist);
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        pop.finalizeSession(id, 0, CID);
        vm.expectRevert(ProofOfProcess.EmptyHash.selector);
        pop.finalizeSession(id, PHASH, 0);
    }

    function test_Finalize_RejectsTwice() public {
        (uint256 id,) = twoCheckpoints();
        vm.startPrank(artist);
        pop.finalizeSession(id, PHASH, CID);
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Finalized)
        );
        pop.finalizeSession(id, PHASH, CID);
    }

    function test_Finalize_RejectsOtherArtist() public {
        (uint256 id,) = twoCheckpoints();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.finalizeSession(id, PHASH, CID);
    }

    function test_Finalize_RejectsSessionKey() public {
        (uint256 id,) = twoCheckpoints();
        vm.prank(sessionKey);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.NotSessionArtist.selector, id));
        pop.finalizeSession(id, PHASH, CID);
    }

    function test_Withdraw_OpenAndFinalized() public {
        uint256 openId = open();
        (uint256 finalId,) = twoCheckpoints();
        vm.startPrank(artist);
        pop.finalizeSession(finalId, PHASH, CID);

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
        submit(id, CP1, 0);
    }

    function test_VerifyWork_RejectsUnknown() public {
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 0));
        pop.verifyWork(0);
    }

    function test_Submit_SameHashTwiceGivesNewHead() public {
        uint256 id = open();
        bytes32 h1 = submit(id, CP1, 0);
        bytes32 h2 = submit(id, CP1, h1);
        assertTrue(h1 != h2);
        assertEq(pop.verifyWork(id).checkpointCount, 2);
    }

    function test_Verdict() public {
        uint256 id = finalized();
        vm.warp(vm.getBlockTimestamp() + 10);

        vm.expectEmit(address(pop));
        emit ProofOfProcess.VerdictSubmitted(id, verifier, ProofOfProcess.Verdict.Pass, "looks hand-drawn");
        judge(verifier, id, ProofOfProcess.Verdict.Pass, "looks hand-drawn");
        judge(verifier2, id, ProofOfProcess.Verdict.Fail, "checkpoint 4 does not match its hash");

        ProofOfProcess.VerdictRecord[] memory v = allVerdicts(id);
        assertEq(v.length, 2);
        assertEq(v[0].verifier, verifier);
        assertEq(uint8(v[0].verdict), uint8(ProofOfProcess.Verdict.Pass));
        assertEq(v[0].reason, "looks hand-drawn");
        assertEq(v[0].timestamp, vm.getBlockTimestamp());
        assertEq(v[1].verifier, verifier2);
        assertEq(uint8(v[1].verdict), uint8(ProofOfProcess.Verdict.Fail));
        assertCounts(id, 1, 1, 0);
    }

    function test_Verdict_ReplaceUpdatesCounts() public {
        uint256 id = finalized();
        judge(verifier, id, ProofOfProcess.Verdict.Inconclusive, "raw files unavailable");
        judge(verifier2, id, ProofOfProcess.Verdict.Pass, "ok");
        assertCounts(id, 1, 0, 1);

        vm.warp(vm.getBlockTimestamp() + 60);
        vm.expectEmit(address(pop));
        emit ProofOfProcess.VerdictSubmitted(id, verifier, ProofOfProcess.Verdict.Fail, "replay detected");
        judge(verifier, id, ProofOfProcess.Verdict.Fail, "replay detected");
        assertCounts(id, 1, 1, 0);

        ProofOfProcess.VerdictRecord[] memory v = allVerdicts(id);
        assertEq(v.length, 2);
        assertEq(v[0].verifier, verifier);
        assertEq(uint8(v[0].verdict), uint8(ProofOfProcess.Verdict.Fail));
        assertEq(v[0].reason, "replay detected");
        assertEq(v[0].timestamp, vm.getBlockTimestamp());

        // Giving the same verdict again changes nothing in the counts.
        judge(verifier, id, ProofOfProcess.Verdict.Fail, "replay detected, again");
        assertCounts(id, 1, 1, 0);
        assertEq(allVerdicts(id)[0].reason, "replay detected, again");
    }

    function test_Verdict_OnlyOwnIsReplaced() public {
        uint256 id = finalized();
        judge(verifier, id, ProofOfProcess.Verdict.Pass, "ok");
        judge(verifier2, id, ProofOfProcess.Verdict.Fail, "bad");
        judge(verifier2, id, ProofOfProcess.Verdict.Inconclusive, "unsure");

        ProofOfProcess.VerdictRecord[] memory v = allVerdicts(id);
        assertEq(v[0].verifier, verifier);
        assertEq(uint8(v[0].verdict), uint8(ProofOfProcess.Verdict.Pass));
        assertEq(v[0].reason, "ok");
        assertCounts(id, 1, 0, 1);
    }

    function test_Verdict_PerSession() public {
        uint256 a = finalized();
        uint256 b = finalized();
        judge(verifier, a, ProofOfProcess.Verdict.Pass, "ok");
        judge(verifier, b, ProofOfProcess.Verdict.Fail, "bad");
        assertCounts(a, 1, 0, 0);
        assertCounts(b, 0, 1, 0);
        assertEq(allVerdicts(a).length, 1);
        assertEq(allVerdicts(b).length, 1);
    }

    function test_Verdict_AnyoneCanJudge() public {
        // No list of approved verifiers: even the session's own keys can submit one.
        uint256 id = finalized();
        judge(artist, id, ProofOfProcess.Verdict.Pass, "mine");
        judge(sessionKey, id, ProofOfProcess.Verdict.Pass, "also mine");
        assertCounts(id, 2, 0, 0);
    }

    function test_Verdict_RejectsNone() public {
        uint256 id = finalized();
        vm.expectRevert(ProofOfProcess.EmptyVerdict.selector);
        judge(verifier, id, ProofOfProcess.Verdict.None, "");
    }

    function test_Verdict_RejectsOpenSession() public {
        (uint256 id,) = twoCheckpoints();
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Open)
        );
        judge(verifier, id, ProofOfProcess.Verdict.Pass, "ok");
    }

    function test_Verdict_RejectsUnknownSession() public {
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        judge(verifier, 7, ProofOfProcess.Verdict.Pass, "ok");
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        pop.verdictsOf(7, 0, 10);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        pop.verdictsFrom(7, new address[](0));
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        pop.verdictCountOf(7);
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.UnknownSession.selector, 7));
        pop.verdictCounts(7);
    }

    function test_Verdict_WithdrawnKeepsOldButRejectsNew() public {
        uint256 id = finalized();
        judge(verifier, id, ProofOfProcess.Verdict.Pass, "ok");
        vm.prank(artist);
        pop.withdrawSession(id);

        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Withdrawn)
        );
        judge(verifier, id, ProofOfProcess.Verdict.Fail, "changed my mind");
        vm.expectRevert(
            abi.encodeWithSelector(ProofOfProcess.WrongStatus.selector, id, ProofOfProcess.SessionStatus.Withdrawn)
        );
        judge(verifier2, id, ProofOfProcess.Verdict.Fail, "late");

        ProofOfProcess.VerdictRecord[] memory v = allVerdicts(id);
        assertEq(v.length, 1);
        assertEq(uint8(v[0].verdict), uint8(ProofOfProcess.Verdict.Pass));
        assertCounts(id, 1, 0, 0);
    }

    function test_Verdict_DoesNotChangeSession() public {
        uint256 id = finalized();
        ProofOfProcess.Session memory before = pop.verifyWork(id);
        judge(verifier, id, ProofOfProcess.Verdict.Fail, "bad");
        assertEq(keccak256(abi.encode(pop.verifyWork(id))), keccak256(abi.encode(before)));

        // The artist can still withdraw a session with a Fail verdict.
        vm.prank(artist);
        pop.withdrawSession(id);
        assertEq(uint8(pop.verifyWork(id).status), uint8(ProofOfProcess.SessionStatus.Withdrawn));
    }

    function test_Verdict_EmptyForNewSession() public {
        uint256 id = finalized();
        assertEq(allVerdicts(id).length, 0);
        assertCounts(id, 0, 0, 0);
    }

    function test_Verdict_Pages() public {
        uint256 id = finalized();
        for (uint256 i = 0; i < 5; i++) {
            judge(address(uint160(0x1000 + i)), id, ProofOfProcess.Verdict.Pass, "ok");
        }
        assertEq(pop.verdictCountOf(id), 5);

        ProofOfProcess.VerdictRecord[] memory page = pop.verdictsOf(id, 0, 2);
        assertEq(page.length, 2);
        assertEq(page[0].verifier, address(0x1000));
        assertEq(page[1].verifier, address(0x1001));

        page = pop.verdictsOf(id, 2, 2);
        assertEq(page.length, 2);
        assertEq(page[0].verifier, address(0x1002));
        assertEq(page[1].verifier, address(0x1003));

        page = pop.verdictsOf(id, 4, 2); // only one left
        assertEq(page.length, 1);
        assertEq(page[0].verifier, address(0x1004));

        assertEq(pop.verdictsOf(id, 5, 2).length, 0); // past the end
        assertEq(pop.verdictsOf(id, type(uint256).max, type(uint256).max).length, 0);
        assertEq(pop.verdictsOf(id, 1, 0).length, 0);
        assertEq(pop.verdictsOf(id, 1, type(uint256).max).length, 4);
    }

    function test_Verdict_ReplacingKeepsPosition() public {
        uint256 id = finalized();
        judge(verifier, id, ProofOfProcess.Verdict.Inconclusive, "files missing");
        judge(verifier2, id, ProofOfProcess.Verdict.Pass, "ok");
        judge(verifier, id, ProofOfProcess.Verdict.Fail, "bad");

        assertEq(pop.verdictCountOf(id), 2);
        ProofOfProcess.VerdictRecord[] memory page = pop.verdictsOf(id, 0, 1);
        assertEq(page[0].verifier, verifier);
        assertEq(uint8(page[0].verdict), uint8(ProofOfProcess.Verdict.Fail));
    }

    function test_Verdict_FromChosenVerifiers() public {
        uint256 id = finalized();
        judge(verifier, id, ProofOfProcess.Verdict.Pass, "ok");
        judge(stranger, id, ProofOfProcess.Verdict.Fail, "spam");
        judge(verifier2, id, ProofOfProcess.Verdict.Inconclusive, "unsure");

        address[] memory trusted = new address[](3);
        trusted[0] = verifier2;
        trusted[1] = makeAddr("silent");
        trusted[2] = verifier;
        ProofOfProcess.VerdictRecord[] memory v = pop.verdictsFrom(id, trusted);

        assertEq(v.length, 3);
        assertEq(v[0].verifier, verifier2);
        assertEq(uint8(v[0].verdict), uint8(ProofOfProcess.Verdict.Inconclusive));
        assertEq(v[0].reason, "unsure");

        // No verdict from this one: its address, None, and nothing else.
        assertEq(v[1].verifier, trusted[1]);
        assertEq(uint8(v[1].verdict), uint8(ProofOfProcess.Verdict.None));
        assertEq(v[1].timestamp, 0);
        assertEq(v[1].reason, "");

        assertEq(v[2].verifier, verifier);
        assertEq(uint8(v[2].verdict), uint8(ProofOfProcess.Verdict.Pass));

        assertEq(pop.verdictsFrom(id, new address[](0)).length, 0);
    }

    function test_Verdict_ReasonLimit() public {
        uint256 id = finalized();
        uint256 max = pop.MAX_REASON_LENGTH();
        assertEq(max, 1024);

        string memory longest = string(new bytes(max));
        judge(verifier, id, ProofOfProcess.Verdict.Pass, longest);
        assertEq(bytes(allVerdicts(id)[0].reason).length, max);

        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.ReasonTooLong.selector, max + 1, max));
        judge(verifier2, id, ProofOfProcess.Verdict.Pass, string(new bytes(max + 1)));

        // The limit counts bytes, not characters: 342 three-byte characters are 1026 bytes.
        bytes memory multiByte;
        for (uint256 i = 0; i < 342; i++) {
            multiByte = bytes.concat(multiByte, bytes(unicode"€"));
        }
        vm.expectRevert(abi.encodeWithSelector(ProofOfProcess.ReasonTooLong.selector, 1026, max));
        judge(verifier2, id, ProofOfProcess.Verdict.Pass, string(multiByte));

        judge(verifier2, id, ProofOfProcess.Verdict.Pass, ""); // empty is allowed
        assertEq(pop.verdictCountOf(id), 2);
    }
}
