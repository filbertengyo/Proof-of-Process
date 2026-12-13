// Command oracle is the example verifier oracle: it watches ProofOfProcess for
// finalized sessions, judges each one with an integrity check of its files on
// IPFS and a rule-based analysis, and submits the verdict; see README.md.
//
//	oracle                        run the verifier (configured by environment)
//	oracle analyse LOG.json...    run only the analysis on exported process logs
package main

import (
	"context"
	"crypto/ecdsa"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/ethereum/go-ethereum/common"
)

const pollInterval = time.Second

const defaultRetryInterval = 5 * time.Minute

type config struct {
	rpcURL      string
	contract    common.Address
	startBlock  uint64
	ipfsGateway string
	key         *ecdsa.PrivateKey // nil: verdicts are only logged
	retryEvery  time.Duration
}

func loadConfig(getenv func(string) string) (config, error) {
	var c config
	var errs []error
	require := func(name string) string {
		v := getenv(name)
		if v == "" {
			errs = append(errs, fmt.Errorf("%s is not set", name))
		}
		return v
	}

	c.rpcURL = require("ORACLE_RPC_URL")

	if v := require("CONTRACT_PROOF_OF_PROCESS"); v != "" {
		if !common.IsHexAddress(v) {
			errs = append(errs, fmt.Errorf("CONTRACT_PROOF_OF_PROCESS: %q is not an address", v))
		}
		c.contract = common.HexToAddress(v)
	}

	if v := getenv("ORACLE_START_BLOCK"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil {
			errs = append(errs, fmt.Errorf("ORACLE_START_BLOCK: %w", err))
		}
		c.startBlock = n
	}

	c.ipfsGateway = getenv("ORACLE_IPFS_GATEWAY_URL")

	if v := getenv("VERIFIER_PRIVATE_KEY"); v != "" {
		key, err := parseKey(v)
		if err != nil {
			errs = append(errs, fmt.Errorf("VERIFIER_PRIVATE_KEY: %w", err))
		}
		c.key = key
	}

	c.retryEvery = defaultRetryInterval
	if v := getenv("ORACLE_RETRY_INTERVAL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil || d <= 0 {
			errs = append(errs, fmt.Errorf("ORACLE_RETRY_INTERVAL: %q is not a positive duration such as 5m", v))
		}
		c.retryEvery = d
	}

	return c, errors.Join(errs...)
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "analyse" {
		os.Exit(analyseFiles(os.Args[2:]))
	}
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	if err := run(log); err != nil && !errors.Is(err, context.Canceled) {
		log.Error("exiting", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := loadConfig(os.Getenv)
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	c, err := dialChain(ctx, cfg.rpcURL, cfg.contract, cfg.startBlock)
	if err != nil {
		return fmt.Errorf("chain: %w", err)
	}
	chainID, err := c.chainID(ctx)
	if err != nil {
		return fmt.Errorf("chain id: %w", err)
	}

	var files fileSource = noFiles{}
	if cfg.ipfsGateway != "" {
		files = newIPFSFiles(cfg.ipfsGateway)
	} else {
		log.Warn("ORACLE_IPFS_GATEWAY_URL is not set: every session will be Inconclusive")
	}
	j := &judger{chain: c, files: files, chainID: chainID, contract: cfg.contract}

	var verdicts verdictStore
	verifierAddr := "none"
	if cfg.key != nil {
		w := newVerdictWriter(c, cfg.key, chainID)
		verdicts, verifierAddr = w, w.from.Hex()
	} else {
		log.Warn("VERIFIER_PRIVATE_KEY is not set: verdicts are logged, not submitted")
	}

	log.Info("verifier oracle started", "contract", cfg.contract, "chain_id", chainID,
		"from_block", cfg.startBlock, "verifier", verifierAddr, "ipfs", cfg.ipfsGateway)
	return newVerifier(c, j.judge, verdicts, cfg.startBlock, cfg.retryEvery, log).run(ctx, pollInterval)
}

// analyseFiles runs the log checks and the analysis on whole process logs, as
// the Canvas exports them, and prints the verdict of each. There is no
// integrity check: an exported log isn't tied to any on-chain record.
func analyseFiles(paths []string) int {
	if len(paths) == 0 {
		fmt.Fprintln(os.Stderr, "usage: oracle analyse process-log.json...")
		return 2
	}
	status := 0
	for _, path := range paths {
		verdict, reason, err := analyseFile(path)
		if err != nil {
			fmt.Fprintf(os.Stderr, "%s: %v\n", path, err)
			status = 1
			continue
		}
		fmt.Printf("%s: %s: %s\n", path, verdictNames[verdict], reason)
	}
	return status
}

func analyseFile(path string) (uint8, string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, "", err
	}
	var log struct {
		Header  logHeader `json:"header"`
		Actions []action  `json:"actions"`
	}
	if err := json.Unmarshal(data, &log); err != nil {
		return 0, "", fmt.Errorf("not a process log: %w", err)
	}
	if log.Header.Version == 1 { // before the renderer was recorded: renderer 1
		log.Header.Version, log.Header.Renderer = logVersion, rendererVersion
	}
	if log.Header.Version != logVersion || log.Header.Renderer != rendererVersion {
		return 0, "", fmt.Errorf("log version %d, renderer %d not supported", log.Header.Version, log.Header.Renderer)
	}
	if problem := validateLog(log.Header, log.Actions); problem != "" {
		return verdictFail, "invalid log: " + problem, nil
	}
	v, reason := analyse(log.Actions)
	return v, reason, nil
}
