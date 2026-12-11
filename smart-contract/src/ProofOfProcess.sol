// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {DrandOracle} from "./DrandOracle.sol";
import {Upgradeable} from "./Upgradeable.sol";

/// Records the process behind a digital artwork as a chain of checkpoint hashes, each time-bounded by a drand round
/// whose signature is verified on-chain; see smart-contract/README.md.
///
/// The contract has no admin: anyone can open sessions. A session's artist names a session key when opening it; only
/// that key can submit checkpoints, and only the artist can finalize or withdraw the session. It guarantees the
/// integrity, order and time bounds of what was recorded, not that a human made the work.
contract ProofOfProcess is Upgradeable {
    enum SessionStatus {
        None,
        Open,
        Finalized,
        Withdrawn
    }

    struct Session {
        address artist;
        SessionStatus status;
        uint64 startedAt;
        uint64 finalizedAt;
        uint64 checkpointCount;
        /// Round of the latest checkpoint; each checkpoint must use a later round.
        uint64 lastRound;
        /// keccak256(abi.encode(prevHead, checkpointHash, round)) over all checkpoints, starting from zero.
        bytes32 chainHead;
        bytes32 finalWorkPHash;
        bytes32 merkleRoot;
        /// The only address that can submit checkpoints. Last, so records stored before it was added keep their layout.
        address sessionKey;
    }

    /// How many rounds (3 s each) a checkpoint's round may lag behind the latest one drand has published.
    uint64 public constant MAX_ROUND_AGE = 20;

    DrandOracle public drand;
    /// Number of sessions opened; session ids run from 1 to sessionCount.
    uint256 public sessionCount;
    mapping(uint256 => Session) internal _sessions;

    event SessionOpened(uint256 indexed sessionId, address indexed artist, address indexed sessionKey);
    event CheckpointSubmitted(
        uint256 indexed sessionId, uint64 index, bytes32 checkpointHash, uint64 round, bytes32 chainHead
    );
    event SessionFinalized(uint256 indexed sessionId, bytes32 finalWorkPHash, bytes32 merkleRoot);
    event SessionWithdrawn(uint256 indexed sessionId);

    error ZeroAddress();
    error UnknownSession(uint256 sessionId);
    error NotSessionArtist(uint256 sessionId);
    error NotSessionKey(uint256 sessionId);
    error WrongStatus(uint256 sessionId, SessionStatus status);
    error EmptyHash();
    error ChainHeadMismatch(bytes32 expected, bytes32 given);
    error StaleRound(uint64 round, uint64 lastRound);
    error RoundTooOld(uint64 round, uint64 currentRound);
    error NoCheckpoints(uint256 sessionId);

    /// Step 1.
    function initialize(DrandOracle drand_) external reinitializer(1) {
        if (address(drand_) == address(0)) revert ZeroAddress();
        drand = drand_;
    }

    /// Opens a session with the caller as its artist. `sessionKey` is the address that will submit its checkpoints,
    /// typically a key the client generates for this session so the artist's own key isn't needed while drawing. It
    /// may be the artist. Any ETH sent is forwarded to `sessionKey` to pay for the checkpoints' gas.
    function openSession(address sessionKey) external payable returns (uint256 sessionId) {
        if (sessionKey == address(0)) revert ZeroAddress();
        sessionId = ++sessionCount;
        Session storage s = _sessions[sessionId];
        s.artist = msg.sender;
        s.sessionKey = sessionKey;
        s.status = SessionStatus.Open;
        s.startedAt = _now();
        emit SessionOpened(sessionId, msg.sender, sessionKey);
        // Only the caller's own ETH, to the address the caller chose.
        // forge-lint: disable-next-line(arbitrary-send-eth)
        if (msg.value > 0) Address.sendValue(payable(sessionKey), msg.value);
    }

    /// Appends a checkpoint to an open session; only the session's key can call it. `prevHead` must be the session's
    /// current chainHead, so checkpoints can't be reordered or dropped. `round` must be later than the session's last
    /// checkpoint and at most MAX_ROUND_AGE rounds old; `signature` is drand's signature of it, verified by the
    /// DrandOracle (ignored if the round was verified before). To show the checkpoint wasn't made before the round,
    /// put the round's randomness in the data hashed into `checkpointHash`.
    function submitCheckpoint(
        uint256 sessionId,
        bytes32 checkpointHash,
        bytes32 prevHead,
        uint64 round,
        bytes calldata signature
    ) external returns (bytes32 newHead) {
        Session storage s = _session(sessionId);
        if (s.sessionKey != msg.sender) revert NotSessionKey(sessionId);
        if (s.status != SessionStatus.Open) revert WrongStatus(sessionId, s.status);
        if (checkpointHash == 0) revert EmptyHash();
        if (prevHead != s.chainHead) revert ChainHeadMismatch(s.chainHead, prevHead);
        if (round <= s.lastRound) revert StaleRound(round, s.lastRound);
        uint64 current = drand.currentRound();
        if (round + MAX_ROUND_AGE < current) revert RoundTooOld(round, current);

        // Reverts unless the signature is drand's for this round. The oracle is a fixed, trusted contract.
        // forge-lint: disable-next-line(unused-return)
        drand.verifyRound(round, signature);

        newHead = keccak256(abi.encode(prevHead, checkpointHash, round));
        uint64 index = s.checkpointCount;
        s.chainHead = newHead;
        s.lastRound = round;
        s.checkpointCount = index + 1;
        // forge-lint: disable-next-line(reentrancy-events)
        emit CheckpointSubmitted(sessionId, index, checkpointHash, round, newHead);
    }

    /// Closes a session with at least one checkpoint, binding the final work's perceptual hash and the Merkle root of
    /// the session's off-chain data.
    function finalizeSession(uint256 sessionId, bytes32 finalWorkPHash, bytes32 merkleRoot) external {
        Session storage s = _artistSession(sessionId, SessionStatus.Open);
        if (s.checkpointCount == 0) revert NoCheckpoints(sessionId);
        if (finalWorkPHash == 0 || merkleRoot == 0) revert EmptyHash();

        s.status = SessionStatus.Finalized;
        s.finalizedAt = _now();
        s.finalWorkPHash = finalWorkPHash;
        s.merkleRoot = merkleRoot;
        emit SessionFinalized(sessionId, finalWorkPHash, merkleRoot);
    }

    /// Marks an open or finalized session as withdrawn by its artist. Its record stays readable.
    function withdrawSession(uint256 sessionId) external {
        Session storage s = _session(sessionId);
        if (s.artist != msg.sender) revert NotSessionArtist(sessionId);
        if (s.status == SessionStatus.Withdrawn) revert WrongStatus(sessionId, s.status);
        s.status = SessionStatus.Withdrawn;
        emit SessionWithdrawn(sessionId);
    }

    /// The full record of a session; reverts for unknown ids.
    function verifyWork(uint256 sessionId) external view returns (Session memory) {
        return _session(sessionId);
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
