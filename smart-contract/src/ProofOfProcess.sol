// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Upgradeable} from "./Upgradeable.sol";

/// Records the process behind a digital artwork as a chain of checkpoint hashes, and the verdicts that off-chain
/// verifiers give on finished sessions; see smart-contract/README.md.
///
/// The contract has no admin: anyone can open sessions or submit verdicts. A session's artist names a session key when
/// opening it; only that key can submit checkpoints, and only the artist can finalize or withdraw the session. It
/// guarantees the integrity and order of what was recorded, and the block each checkpoint was committed in, not that a
/// human made the work. Verdicts are stored and counted but never acted on.
contract ProofOfProcess is Upgradeable {
    enum SessionStatus {
        None,
        Open,
        Finalized,
        Withdrawn
    }

    enum Verdict {
        None,
        Pass,
        Fail,
        Inconclusive
    }

    /// Fields are ordered so that submitCheckpoint touches only the second slot and chainHead.
    struct Session {
        address artist;
        uint64 startedAt;
        /// The only address that can submit checkpoints.
        address sessionKey;
        SessionStatus status;
        uint64 checkpointCount;
        uint64 finalizedAt;
        /// keccak256(abi.encode(prevHead, checkpointHash)) over all checkpoints, starting from zero.
        bytes32 chainHead;
        bytes32 finalWorkPHash;
        /// sha2-256 digest of the CID of the session's folder on IPFS (CIDv1, dag-pb, sha2-256), where its files are.
        bytes32 filesCid;
    }

    /// A verifier's latest verdict on a session.
    struct VerdictRecord {
        address verifier;
        Verdict verdict;
        uint64 timestamp;
        string reason;
    }

    /// Longest `reason` submitVerdict accepts, in bytes. Longer reports belong off-chain, linked from the reason.
    uint256 public constant MAX_REASON_LENGTH = 1024;

    /// The perceptual-hash index: finalizeSession splits finalWorkPHash into PHASH_CHUNKS chunks of PHASH_CHUNK_BITS
    /// bits and emits a PHashChunk event for each, keyed by phashChunkKey. Two hashes that differ in fewer than
    /// PHASH_CHUNKS bits share at least one chunk, so a client finds similar works by asking the node for the keys of
    /// its own hash's chunks (and, to reach further, of their near variants) instead of reading every finished work.
    /// The version is part of every key, so a later layout can be indexed next to this one without mixing them.
    uint256 public constant PHASH_INDEX_VERSION = 1;
    uint256 public constant PHASH_CHUNKS = 16;
    uint256 public constant PHASH_CHUNK_BITS = 16;

    /// Number of sessions opened; session ids run from 1 to sessionCount.
    uint256 public sessionCount;
    mapping(uint256 sessionId => Session) internal _sessions;
    /// Each verifier's latest verdict, in the order verifiers first submitted one.
    mapping(uint256 sessionId => VerdictRecord[]) internal _verdicts;
    /// 1 + a verifier's position in _verdicts[sessionId], or 0 if it has given no verdict.
    mapping(uint256 sessionId => mapping(address verifier => uint256)) internal _verdictSlot;
    /// Current verdicts per kind, indexed by Verdict.
    mapping(uint256 sessionId => uint256[4]) internal _verdictCounts;

    event SessionOpened(uint256 indexed sessionId, address indexed artist, address indexed sessionKey);
    event CheckpointSubmitted(uint256 indexed sessionId, uint64 index, bytes32 checkpointHash, bytes32 chainHead);
    event SessionFinalized(uint256 indexed sessionId, bytes32 finalWorkPHash, bytes32 filesCid);
    event PHashChunk(uint256 indexed key, uint256 indexed sessionId, bytes32 finalWorkPHash);
    event SessionWithdrawn(uint256 indexed sessionId);
    event VerdictSubmitted(uint256 indexed sessionId, address indexed verifier, Verdict verdict, string reason);

    error ZeroAddress();
    error UnknownSession(uint256 sessionId);
    error NotSessionArtist(uint256 sessionId);
    error NotSessionKey(uint256 sessionId);
    error WrongStatus(uint256 sessionId, SessionStatus status);
    error EmptyHash();
    error ChainHeadMismatch(bytes32 expected, bytes32 given);
    error NoCheckpoints(uint256 sessionId);
    error EmptyVerdict();
    error ReasonTooLong(uint256 length, uint256 max);

    /// Opens a session with the caller as its artist. `sessionKey` is the address that will submit its checkpoints,
    /// typically a key the client generates for this session so the artist's own key isn't needed while drawing. It
    /// may be the artist. Any ETH sent is forwarded to `sessionKey` to pay for the checkpoints' gas.
    function openSession(address sessionKey) external payable returns (uint256 sessionId) {
        if (sessionKey == address(0)) revert ZeroAddress();
        sessionId = ++sessionCount;
        Session storage s = _sessions[sessionId];
        s.artist = msg.sender;
        s.startedAt = _now();
        s.sessionKey = sessionKey;
        s.status = SessionStatus.Open;
        emit SessionOpened(sessionId, msg.sender, sessionKey);
        // Only the caller's own ETH, to the address the caller chose.
        // forge-lint: disable-next-line(arbitrary-send-eth)
        if (msg.value > 0) Address.sendValue(payable(sessionKey), msg.value);
    }

    /// Appends a checkpoint to an open session; only the session's key can call it. `prevHead` must be the session's
    /// current chainHead, so checkpoints can't be reordered or dropped. The block it lands in shows the checkpoint
    /// existed by then.
    function submitCheckpoint(uint256 sessionId, bytes32 checkpointHash, bytes32 prevHead)
        external
        returns (bytes32 newHead)
    {
        Session storage s = _session(sessionId);
        if (s.sessionKey != msg.sender) revert NotSessionKey(sessionId);
        if (s.status != SessionStatus.Open) revert WrongStatus(sessionId, s.status);
        if (checkpointHash == 0) revert EmptyHash();
        if (prevHead != s.chainHead) revert ChainHeadMismatch(s.chainHead, prevHead);

        newHead = keccak256(abi.encode(prevHead, checkpointHash));
        uint64 index = s.checkpointCount;
        s.chainHead = newHead;
        s.checkpointCount = index + 1;
        emit CheckpointSubmitted(sessionId, index, checkpointHash, newHead);
    }

    /// Closes a session with at least one checkpoint, recording the final work's perceptual hash and where the session's
    /// files are: filesCid is the sha2-256 digest of its IPFS folder's CID. SessionFinalized is also the request for
    /// verifiers to judge it. The hash is indexed by its chunks (PHashChunk), computed here from the hash itself, so
    /// the index always matches what is stored.
    function finalizeSession(uint256 sessionId, bytes32 finalWorkPHash, bytes32 filesCid) external {
        Session storage s = _artistSession(sessionId, SessionStatus.Open);
        if (s.checkpointCount == 0) revert NoCheckpoints(sessionId);
        if (finalWorkPHash == 0 || filesCid == 0) revert EmptyHash();

        s.status = SessionStatus.Finalized;
        s.finalizedAt = _now();
        s.finalWorkPHash = finalWorkPHash;
        s.filesCid = filesCid;
        emit SessionFinalized(sessionId, finalWorkPHash, filesCid);
        for (uint256 i = 0; i < PHASH_CHUNKS; i++) {
            emit PHashChunk(phashChunkKey(i, phashChunk(finalWorkPHash, i)), sessionId, finalWorkPHash);
        }
    }

    /// Chunk `index` of a perceptual hash, counting from its most significant bits: chunk 0 is the hash's first two
    /// bytes as written in hex.
    function phashChunk(bytes32 pHash, uint256 index) public pure returns (uint256) {
        return (uint256(pHash) >> (256 - PHASH_CHUNK_BITS * (index + 1))) & ((1 << PHASH_CHUNK_BITS) - 1);
    }

    /// The PHashChunk key for `value` at chunk `index`: version << 32 | index << 16 | value. Clients build the same
    /// keys to look a hash up.
    function phashChunkKey(uint256 index, uint256 value) public pure returns (uint256) {
        return (PHASH_INDEX_VERSION << 32) | (index << PHASH_CHUNK_BITS) | value;
    }

    /// Marks an open or finalized session as withdrawn by its artist. Its record and verdicts stay readable.
    function withdrawSession(uint256 sessionId) external {
        Session storage s = _session(sessionId);
        if (s.artist != msg.sender) revert NotSessionArtist(sessionId);
        if (s.status == SessionStatus.Withdrawn) revert WrongStatus(sessionId, s.status);
        s.status = SessionStatus.Withdrawn;
        emit SessionWithdrawn(sessionId);
    }

    /// Records the caller's verdict on a finalized session, replacing any verdict it gave before. Anyone can be a
    /// verifier; how they reach the verdict is up to them, and `reason` should say why in at most MAX_REASON_LENGTH
    /// bytes. The contract only
    /// stores and counts verdicts: they don't change the session or anything else it checks.
    function submitVerdict(uint256 sessionId, Verdict verdict, string calldata reason) external {
        Session storage s = _session(sessionId);
        if (s.status != SessionStatus.Finalized) revert WrongStatus(sessionId, s.status);
        if (verdict == Verdict.None) revert EmptyVerdict();
        if (bytes(reason).length > MAX_REASON_LENGTH) revert ReasonTooLong(bytes(reason).length, MAX_REASON_LENGTH);

        uint256[4] storage counts = _verdictCounts[sessionId];
        uint256 slot = _verdictSlot[sessionId][msg.sender];
        VerdictRecord storage v;
        if (slot == 0) {
            v = _verdicts[sessionId].push();
            v.verifier = msg.sender;
            _verdictSlot[sessionId][msg.sender] = _verdicts[sessionId].length;
        } else {
            v = _verdicts[sessionId][slot - 1];
            counts[uint8(v.verdict)]--;
        }
        counts[uint8(verdict)]++;
        v.verdict = verdict;
        v.timestamp = _now();
        v.reason = reason;
        emit VerdictSubmitted(sessionId, msg.sender, verdict, reason);
    }

    /// The full record of a session; reverts for unknown ids.
    function verifyWork(uint256 sessionId) external view returns (Session memory) {
        return _session(sessionId);
    }

    /// How many verifiers have given a verdict on a session; reverts for unknown ids. Page through them with
    /// verdictsOf.
    function verdictCountOf(uint256 sessionId) external view returns (uint256) {
        _session(sessionId);
        return _verdicts[sessionId].length;
    }

    /// Up to `limit` verifiers' latest verdicts on a session, starting at position `offset` in the order verifiers
    /// first gave one; reverts for unknown ids. Returns fewer, or none, past the end. Anyone can add verdicts from many
    /// addresses, so read them in pages, or only from chosen verifiers with verdictsFrom. Earlier verdicts a verifier
    /// replaced are in its VerdictSubmitted events.
    function verdictsOf(uint256 sessionId, uint256 offset, uint256 limit)
        external
        view
        returns (VerdictRecord[] memory page)
    {
        _session(sessionId);
        VerdictRecord[] storage all = _verdicts[sessionId];
        uint256 left = offset < all.length ? all.length - offset : 0;
        page = new VerdictRecord[](limit < left ? limit : left);
        for (uint256 i = 0; i < page.length; i++) {
            page[i] = all[offset + i];
        }
    }

    /// The latest verdict of each of `verifiers` on a session, in the same order; reverts for unknown ids. A verifier
    /// with no verdict on it gets a record with its address, verdict None, timestamp 0 and an empty reason.
    function verdictsFrom(uint256 sessionId, address[] calldata verifiers)
        external
        view
        returns (VerdictRecord[] memory records)
    {
        _session(sessionId);
        records = new VerdictRecord[](verifiers.length);
        for (uint256 i = 0; i < verifiers.length; i++) {
            uint256 slot = _verdictSlot[sessionId][verifiers[i]];
            if (slot == 0) records[i].verifier = verifiers[i];
            else records[i] = _verdicts[sessionId][slot - 1];
        }
    }

    /// How many verifiers currently give each verdict on a session; reverts for unknown ids. Anyone can submit from
    /// many addresses, so this is only a summary: what a verdict is worth depends on who gave it.
    function verdictCounts(uint256 sessionId) external view returns (uint256 pass, uint256 fail, uint256 inconclusive) {
        _session(sessionId);
        uint256[4] storage counts = _verdictCounts[sessionId];
        return (counts[uint8(Verdict.Pass)], counts[uint8(Verdict.Fail)], counts[uint8(Verdict.Inconclusive)]);
    }

    function _session(uint256 sessionId) internal view returns (Session storage s) {
        s = _sessions[sessionId];
        if (s.status == SessionStatus.None) revert UnknownSession(sessionId);
    }

    function _artistSession(uint256 sessionId, SessionStatus status) internal view returns (Session storage s) {
        s = _session(sessionId);
        if (s.artist != msg.sender) revert NotSessionArtist(sessionId);
        if (s.status != status) revert WrongStatus(sessionId, s.status);
    }

    function _now() internal view returns (uint64) {
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint64(block.timestamp);
    }
}
