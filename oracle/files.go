package main

import (
	"context"
	"encoding/base32"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// errUnavailable means a session's raw files can't be fetched (yet): the
// verdict is Inconclusive and the session is judged again later.
var errUnavailable = errors.New("raw files unavailable")

// fileSource fetches the two files of one checkpoint, the log header and the
// slice of actions, byte for byte as the Canvas stored them. folder is the
// session's filesCid: the digest of its IPFS folder's CID.
type fileSource interface {
	checkpointFiles(ctx context.Context, folder [32]byte, index uint64) (header, slice []byte, err error)
}

// noFiles is used when no gateway is configured: every session is Inconclusive.
type noFiles struct{}

func (noFiles) checkpointFiles(context.Context, [32]byte, uint64) ([]byte, []byte, error) {
	return nil, nil, fmt.Errorf("%w: no IPFS gateway configured", errUnavailable)
}

// folderCID turns a session's filesCid into the CID of its IPFS folder. The
// folder is a UnixFS directory (dag-pb) hashed with sha2-256, the IPFS default,
// so the 32-byte digest is all that varies. The CID is written as CIDv1 in
// base32, which every gateway accepts.
func folderCID(digest [32]byte) string {
	const (
		cidV1    = 0x01
		dagPB    = 0x70
		sha2_256 = 0x12
	)
	raw := append([]byte{cidV1, dagPB, sha2_256, 32}, digest[:]...)
	return "b" + strings.ToLower(base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(raw))
}

// maxFileSize bounds what is read from the gateway for one file.
const maxFileSize = 64 << 20

// ipfsFiles reads checkpoint files through an IPFS HTTP gateway. A session's
// folder holds <index>/header.json and <index>/slice.json for each checkpoint.
type ipfsFiles struct {
	gateway string // e.g. http://ipfs:8080
	client  *http.Client
}

func newIPFSFiles(gateway string) *ipfsFiles {
	return &ipfsFiles{gateway: strings.TrimRight(gateway, "/"), client: &http.Client{Timeout: 30 * time.Second}}
}

func (f *ipfsFiles) checkpointFiles(ctx context.Context, folder [32]byte, index uint64) ([]byte, []byte, error) {
	base := fmt.Sprintf("%s/ipfs/%s/%d/", f.gateway, folderCID(folder), index)
	header, err := f.get(ctx, base+"header.json")
	if err != nil {
		return nil, nil, err
	}
	slice, err := f.get(ctx, base+"slice.json")
	if err != nil {
		return nil, nil, err
	}
	return header, slice, nil
}

// get fetches one file. Anything that may be temporary (the gateway
// unreachable, the content not found or not yet available, a timeout) counts
// as unavailable, so the session is retried later.
func (f *ipfsFiles) get(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := f.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", errUnavailable, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: GET %s: %s", errUnavailable, url, resp.Status)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxFileSize+1))
	if err != nil {
		return nil, fmt.Errorf("%w: GET %s: %v", errUnavailable, url, err)
	}
	if len(data) > maxFileSize {
		return nil, fmt.Errorf("GET %s: larger than %d bytes", url, maxFileSize)
	}
	return data, nil
}
