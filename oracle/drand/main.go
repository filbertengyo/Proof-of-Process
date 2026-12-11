// Command drand fulfils DrandOracle randomness requests with drand evmnet
// signatures; see README.md.
package main

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

const pollInterval = time.Second

type config struct {
	rpcURL     string
	contract   common.Address
	key        *ecdsa.PrivateKey // nil: use the node's unlocked account
	drandURL   string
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

	if v := require("CONTRACT_DRAND_ORACLE"); v != "" {
		if !common.IsHexAddress(v) {
			errs = append(errs, fmt.Errorf("CONTRACT_DRAND_ORACLE: %q is not an address", v))
		}
		c.contract = common.HexToAddress(v)
	}

	if v := getenv("ORACLE_PRIVATE_KEY"); v != "" {
		key, err := crypto.HexToECDSA(strings.TrimPrefix(v, "0x"))
		if err != nil {
			errs = append(errs, fmt.Errorf("ORACLE_PRIVATE_KEY: %w", err))
		}
		c.key = key
	}

	c.drandURL = getenv("DRAND_URL")
	if c.drandURL == "" {
		c.drandURL = "https://api.drand.sh"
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

	c, err := dialChain(ctx, cfg.rpcURL, cfg.contract, cfg.key)
	if err != nil {
		return fmt.Errorf("chain: %w", err)
	}
	hash, err := c.chainHash(ctx)
	if err != nil {
		return err
	}
	genesis, err := c.genesisTime(ctx)
	if err != nil {
		return err
	}
	period, err := c.period(ctx)
	if err != nil {
		return err
	}

	d := newDrandClient(cfg.drandURL, hash.Hex())
	info, err := d.info(ctx)
	if err != nil {
		return fmt.Errorf("drand %s: %w", cfg.drandURL, err)
	}
	if info.GenesisTime != genesis || info.Period != period {
		return fmt.Errorf("drand network %s has genesis %d and period %ds, contract expects %d and %ds",
			info.ChainHash, info.GenesisTime, info.Period, genesis, period)
	}

	log.Info("drand oracle started",
		"contract", cfg.contract, "sender", c.from, "drand", cfg.drandURL, "network", info.ChainHash, "from_block", cfg.startBlock)
	return newOracle(c, d, genesis, period, cfg.startBlock, log).run(ctx, pollInterval)
}
