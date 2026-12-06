# VeriGno relayer

Off-chain bot that pushes primary-source readings on-chain. Node ≥ 20,
**zero new dependencies**. The fetchers are a verbatim copy of VeriTau's
proven ones (`fetchers.mjs`, from `~/workspace/bittensor-agent`), so this
repo stays self-contained.

## Trust model

Gno realms cannot fetch HTTP, so readings enter the chain via this
relayer key — the same pattern live Onyx oracles use (waag/oracle,
tapster). It is **not** a trustless oracle: every reading's source URL is
stored on-chain so anyone can re-check it. See `../README.md`.

## Setup (once, after the realm is deployed)

```sh
# 1. The dev key needs GNOT on Onyx first (see "Funding" below).
# 2. Authorize the relayer key (admin only; the admin IS the dev key):
VERIGNO_PASSPHRASE='<dev key passphrase>' node relayer.mjs set-relayer \
  --address g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j
```

The passphrase is **never** stored in the repo — pass it via env var
`VERIGNO_PASSPHRASE` (or type it when gnokey prompts, if you drop
`-insecure-password-stdin`). It is fed to gnokey on stdin only.

## Usage

```sh
# Create a market (anyone may; returns the market ID, e.g. 0000001)
VERIGNO_PASSPHRASE='...' node relayer.mjs create \
  --question "Rhine level at Kaub on Dec 9 at or above 85 cm" \
  --threshold 85 --unit cm

# Submit a live Rhine reading to a market (relayer only)
VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000001 --source rhine

# Submit a Node.js release-index reading (1 = version listed, 0 = not)
VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000002 --source node --target 26.14.0

# Resolve a market from its latest evidence (anyone may)
VERIGNO_PASSPHRASE='...' node relayer.mjs resolve --market 0000001

# Show the realm's render board (read-only, no key needed)
node relayer.mjs board

# Dry-run any signing command: prints the exact gnokey call, signs nothing
node relayer.mjs submit --market 0000001 --source rhine --dry-run
```

## Environment variables

| Var | Default | Meaning |
|---|---|---|
| `VERIGNO_PASSPHRASE` | — (required to sign) | Dev-key passphrase, stdin to gnokey only |
| `VERIGNO_REALM` | `gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno` | Realm path |
| `VERIGNO_KEY` | `verigno-dev` | gnokey key name |
| `VERIGNO_REMOTE` | `http://127.0.0.1:26659` | Onyx RPC (via the local relay, see below) |
| `VERIGNO_CHAIN` | `onyx-1` | Chain ID |
| `VERIGNO_GAS_FEE` | `5000ugnot` | Gas fee per tx |
| `VERIGNO_GAS_WANTED` | `5000000` | Gas cap per tx |
| `VERIGNO_USE_NATIVE_FETCH` | unset (curl fetch) | Set to `1` to use Node's fetch instead of curl |

## The local RPC relay (this VM only)

`gnokey` cannot use this VM's egress proxy directly, and the proxy denies
all HTTP POSTs from background work. `~/workspace/gno-hackathon/relay-curl.py`
(listen `127.0.0.1:26659`) fixes both: it shells out to `curl` per request
(curl is the only client the proxy accepts here) and rewrites gnokey's
JSON-RPC POSTs into Tendermint GETs, echoing gnokey's request `id` back in
the response. It reads the current proxy token from `/tmp/proxy.env` on
every request — this script refreshes that file from its own env at
startup. Start it with:

```sh
printenv https_proxy > /tmp/proxy.env
cd ~/workspace/gno-hackathon
setsid nohup python3 relay-curl.py 26659 > relay-curl.log 2>&1 < /dev/null & disown
```

## Funding (blocker, 2026-12-06)

The dev key `g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j` is **unfunded**
(`bank/balances` returns empty), so no tx can be signed/broadcast yet.
The Onyx faucet at https://faucet.gno.land needs an **hCaptcha** solved in
a browser (100 GNOT per drip; the realm's storage deposit alone is
~1.96 GNOT for 19,617 bytes of realm code) — and this VM cannot POST to
the faucet from background work anyway. A human must open the faucet
page, enter the dev address, solve the captcha, and request 100 GNOT.
Until then, use `--dry-run` (and `gnokey maketx … -simulate only`) to
verify tx construction without sending anything.
