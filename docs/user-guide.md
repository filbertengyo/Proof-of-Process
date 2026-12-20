# User guide

This guide is for people who use Proof of Process: artists who record a drawing, and anyone who wants to check a
recorded work. For how the system works, see the [root README](../README.md). For development, see the
README of each component.

Proof of Process records how a digital artwork is made. It does not prove that a human made it, and it is not an AI
detector. A record means "this address committed this process at these times". A verdict means "the recorded process
is intact and looks (or does not look) like drawing by hand".

## Contents
1. [Start the system](#1-start-the-system)
2. [Get an artist key](#2-get-an-artist-key)
3. [Record a drawing (artist)](#3-record-a-drawing-artist)
4. [Check a work (verifier or anyone)](#4-check-a-work-verifier-or-anyone)
5. [Read a verdict](#5-read-a-verdict)
6. [Get back funds left in a session](#6-get-back-funds-left-in-a-session)
7. [Problems and fixes](#7-problems-and-fixes)

## 1. Start the system

You need Docker with Docker Compose, Node and NPM, the Go toolchain, Foundry and Python 3 (see
[Prerequisites](../README.md#prerequisites)).

```sh
make up
```

This starts the development chain, deploys the contract, then starts IPFS, the verifier oracle and the frontend. The
first run also creates `.env` from `.env.example`.

| What           | Address                |
|----------------|------------------------|
| Canvas (app)   | http://localhost:8080  |
| Chain (RPC)    | http://127.0.0.1:8545  |
| IPFS API       | http://127.0.0.1:5001  |
| IPFS gateway   | http://127.0.0.1:8081  |

Open http://localhost:8080. The start page has two buttons: **Go to canvas** (record a drawing) and
**Verify a work** (look a work up). To stop everything, run `make down`.

The development chain is private and holds no real money.

## 2. Get an artist key

Your artist key is your identity on the chain. It pays for opening and finishing a session, so it needs a little ETH.

On the development chain:

```sh
make account
```

This creates a key with 10 ETH and prints its address and private key. To fund a key you already have, such as a
MetaMask account, run `make account ADDRESS=0x…` (add `ETH=…` to change the amount).

You can sign in the Canvas in two ways:
- **A browser wallet**, such as MetaMask. The Canvas asks the wallet to add or switch to the development chain
  (chain id 1337) the first time. The wallet keeps the key, and you confirm each transaction in it.
- **A pasted private key.** The Canvas uses it for one transaction and discards it. You paste it again for the next
  one. It is never stored. Use this only with development keys.

If MetaMask shows failed transactions after the development chain was reset, clear them with
Settings → Advanced → "Clear activity tab data".

## 3. Record a drawing (artist)

### 3.1 Start a session
1. On the start page click **Go to canvas**.
2. The **New session** page asks when checkpoints are made. The default, "After a pause, or at most every…", suits
   most drawing: a checkpoint is made when you pause, or after the longest time you set, and never in the middle of
   a stroke. The other choices are "After a pause", "Every fixed time" and "Every N actions". Change the numbers if
   you want. For a first try, keep the default.
3. Click **Start session**. Choose your wallet or paste your private key, and confirm.

Starting a session sends one transaction. It opens the session on the chain and sends some ETH to a **session key**,
which the Canvas makes and keeps in your browser. The session key pays for checkpoints, so you are not asked to sign
again while you draw.

### 3.2 Draw
Use the **Brush**, **Eraser** and **Fill** tools, the colour and size controls, and the layer buttons (add, move up,
move down, delete). Every stroke, fill and layer change is recorded with its timing, pressure and tilt. There is no
undo or redo, and nothing is hidden: the whole process is the record.

Checkpoints are made and sent to the chain in the background. The header shows how many are on-chain. If it says they
are waiting for gas or retrying, give it a moment: the Canvas retries by itself.

Keep the tab open on the same browser. If you reload, the session continues from where it was, and a `resume` entry
marks the gap in the record. Do not clear site data or use a private window during a session (see
[section 7](#7-problems-and-fixes)).

### 3.3 Finish
When the work is done, click **Finish session**. You cannot finish an empty or single-colour canvas. The Canvas:

1. locks the canvas, so nothing drawn from now on is left out,
2. makes the last checkpoint and waits until all are on the chain,
3. computes the image's perceptual hash and uploads the session's files to IPFS,
4. asks for your artist key and sends the finish transaction,
5. sends the session key's leftover ETH back to you,
6. downloads the **final image** (`artwork.png`) and the **process log** (`process-log.json`), and returns you to the
   start page.

Keep the log: it is the raw process, and the chain only holds its hashes. Before you finish, note the **session
number**: hover over the checkpoint rule in the header to see "On-chain session N". Others can look the work up by
that number, or by your artist address.

Click **Cancel session** instead to withdraw it. The record stays readable but is marked as withdrawn. If a step fails
or you cancel a dialog, the canvas unlocks and you stay on the page, and you can try again.

## 4. Check a work (verifier or anyone)

Click **Verify a work** on the start page, or open `/verify`. It only reads the chain, so it needs no wallet or key.
Type in the box, or drop an image on it:

| You enter                    | You get                                                                                                         |
|------------------------------|-----------------------------------------------------------------------------------------------------------------|
| A **session number**         | The record (artist, status, times, checkpoints, final hash, link to the process files) and the verdicts         |
| An **artist address** (0x…)  | That artist's sessions, newest first                                                                            |
| An **image**, or its hash    | Finished works whose image looks similar (closest first), even after resizing or re-saving                       |

The address bar keeps the query (for example `?session=12`), so you can share a result by its link.

A match by image is a lead, not proof: the final image hash is the artist's claim, and the system does not check it
against the process yet.

## 5. Read a verdict

A verifier oracle fetches the session's files, checks them against the hashes on the chain, looks at the process, and
submits a verdict with a short reason. The page shows each verdict with the address that gave it.

| Verdict          | Meaning                                                                                                                                            |
|------------------|----------------------------------------------------------------------------------------------------------------------------------------------------|
| **Pass**         | The files match the chain, and the process looks like hand drawing.                                                                                |
| **Fail**         | The files do not match the chain (for example "checkpoint 3 doesn't match its on-chain hash"), or the process looks unlike hand drawing.           |
| **Inconclusive** | The oracle could not decide: files missing or unreachable, or the drawing too small to judge (fewer than 10 strokes or 100 points).               |

Things to keep in mind:
- Anyone can run an oracle, from as many addresses as they like. The page does not rank or weigh verdicts. The
  counts are numbers of addresses, not a score. Decide which verifiers you trust, and look for their address.
- To see one verifier's verdict, enter its full address in the verdict filter, or click the address.
- Verdicts can be replaced by the verifier who gave them, for example when missing files appear. Open the earlier
  ones to see the history.
- Reasons are free text from the verifier. Read them as such.
- A verdict does not say who drew the work, and it cannot tell a traced drawing from an original one.

## 6. Get back funds left in a session

The session key can keep some ETH. This happens if you close the tab or the browser stops before a session is
finished or cancelled. On the start page a **Funds left in session keys** list then shows each such session. Click
**Send back** to return the ETH to the address that funded it. It needs no artist key.

If you close the tab while a session is still being opened, reopen the Canvas: it finds the opening transaction and
continues the session.

## 7. Problems and fixes

| Problem                                                                    | What to do                                                                                                                                                        |
|----------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| "Could not finish the session … IPFS node … can't be reached (Failed to fetch)" | The browser is blocked from the IPFS API. The API only accepts the frontend's own address (`http://localhost:8080` or `http://127.0.0.1:8080`). Open the app at one of those addresses, then Cancel and press **Finish session** again. |
| The storage provider is not found when you start a session                 | `STORAGE_PROVIDER_URL` in `.env` must point to the plugin (`ipfs/plugin/kubo.js` is the development one). Run `make restart` after editing `.env`.                |
| "Start session" fails for lack of funds                                    | The artist key has no ETH. Run `make account ADDRESS=0x…`.                                                                                                         |
| The session cannot take more checkpoints after a reload                    | The browser lost the session key (site data cleared, private window, another browser or device). The session cannot continue: cancel it and start a new one. The ETH left on that key is lost. |
| The verifier shows no verdict                                              | The oracle may still be working (it waits for the files). Check again, or run `docker compose logs oracle`. Without `VERIFIER_PRIVATE_KEY` in `.env` it only logs its verdict and does not send it to the chain. |
| Nothing works after the chain was restarted from scratch                   | Run `make contracts` to deploy again. Old sessions stored in the browser are ignored when they belong to another chain or contract.                              |
| A search by artist or image finds nothing                                  | The chain node must index its whole log history. The development node does by default.                                                                            |
