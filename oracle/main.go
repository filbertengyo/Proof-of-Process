// Command oracle is a stub of the verifier oracle: it watches ProofOfProcess
// for finalized sessions and hands each one to judge, which doesn't judge yet
// and submits nothing; see README.md.
package main

import (
	"context"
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

type config struct {
	rpcURL     string
	contract   common.Address
	startBlock uint64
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

	return c, errors.Join(errs...)
}

func main() {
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

	c, err := dialChain(ctx, cfg.rpcURL, cfg.contract)
	if err != nil {
		return fmt.Errorf("chain: %w", err)
	}

	log.Info("verifier oracle started", "contract", cfg.contract, "from_block", cfg.startBlock)
	return newVerifier(c, judge, cfg.startBlock, log).run(ctx, pollInterval)
}
