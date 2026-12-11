package main

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var errNotPublished = errors.New("round not published yet")

// drandClient reads one drand network over drand's HTTP API, addressing it by
// chain hash so it can't silently read another network.
type drandClient struct {
	base      string // e.g. https://api.drand.sh
	chainHash string // hex, no 0x
	http      *http.Client
}

// drandInfo is the response of the chain-hash addressed /info endpoint (the
// /v2 endpoints name these fields differently).
type drandInfo struct {
	PublicKey   string `json:"public_key"`
	Period      uint64 `json:"period"`
	GenesisTime uint64 `json:"genesis_time"`
	ChainHash   string `json:"hash"`
	Scheme      string `json:"schemeID"`
}

type drandRound struct {
	Round     uint64 `json:"round"`
	Signature string `json:"signature"`
}

func newDrandClient(base, chainHash string) *drandClient {
	return &drandClient{
		base:      strings.TrimRight(base, "/"),
		chainHash: strings.TrimPrefix(strings.ToLower(chainHash), "0x"),
		http:      &http.Client{Timeout: 10 * time.Second},
	}
}

func (d *drandClient) info(ctx context.Context) (drandInfo, error) {
	var info drandInfo
	if err := d.get(ctx, "/"+d.chainHash+"/info", &info); err != nil {
		return info, err
	}
	if info.ChainHash != d.chainHash {
		return info, fmt.Errorf("drand served chain %s, asked for %s", info.ChainHash, d.chainHash)
	}
	return info, nil
}

func (d *drandClient) signature(ctx context.Context, round uint64) ([]byte, error) {
	var r drandRound
	if err := d.get(ctx, fmt.Sprintf("/%s/public/%d", d.chainHash, round), &r); err != nil {
		return nil, err
	}
	if r.Round != round {
		return nil, fmt.Errorf("drand returned round %d, asked for %d", r.Round, round)
	}
	sig, err := hex.DecodeString(r.Signature)
	if err != nil {
		return nil, fmt.Errorf("round %d: bad signature hex: %w", round, err)
	}
	return sig, nil
}

func (d *drandClient) get(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.base+path, nil)
	if err != nil {
		return err
	}
	resp, err := d.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	switch {
	// drand answers 425 Too Early for a future round; some relays use 404.
	case resp.StatusCode == http.StatusTooEarly || resp.StatusCode == http.StatusNotFound:
		return errNotPublished
	case resp.StatusCode != http.StatusOK:
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("GET %s: %s: %s", path, resp.Status, strings.TrimSpace(string(body)))
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
