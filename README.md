# VeriGno — on-chain evidence registry for prediction markets

VeriGno is built for the [Gnome Tavern Hackathon](https://dorahacks.io/hackathon/gnome-tavern)
(Gno.land, on DoraHacks, deadline **2026-12-18 08:00 +07**).

**One-line pitch:** paste a market question; VeriGno records the primary-source
reading on-chain and resolves the market — with every number checkable, not trusted.

## How it works

1. Anyone calls `CreateMarket` with a question, a numeric threshold and a unit.
   The question must be phrased so that **observed value >= threshold means YES**
   (e.g. "Rhine level at Kaub on Dec 9 is at or above 85 cm").
2. An off-chain relayer (a small Node.js service reusing
   [VeriTau](https://github.com/nguyenhuong74/veritau)'s primary-source fetchers)
   fetches the live value from the official record and calls `SubmitEvidence`
   with the value, the source URL and the observation time.
3. Anyone calls `Resolve`. The realm settles deterministically:
   - no evidence → **UNCLEAR**
   - latest reading dated in the future, or older than 7 days at resolve time → **UNCLEAR** (stale)
   - otherwise value >= threshold → **YES**, value < threshold → **NO**
4. `Render()` serves the whole market board as Markdown on gnoweb — no separate
   frontend is strictly needed. A read-only Node.js web UI (`ui/`) reads live
   state via `vm/qeval` with a labelled snapshot fallback.

## Demo video

`assets/verigno-demo.mp4` (~2:57, 1280×720, 30 fps, English narration) —
script in `assets/verigno-demo-script.md`. Real UI footage of the board below;
every market, reading and verdict is live on Onyx, nothing is mock.

| ID | Question | Threshold | Live reading | Verdict |
|----|----------|-----------|--------------|---------|
| 0000001 | Rhine level at Kaub on Dec 9 at or above 85 cm | 85 cm | 90 cm (Pegelonline) | YES |
| 0000002 | Node.js v26.14.0 released by 2026-11-30 | 1 released | 1 — v26.14.0 listed 2026-11-30 (nodejs.org/dist/index.json) | YES |
| 0000003 | Rhine level at Kaub on Dec 9 at or above 100 cm | 100 cm | 89 cm (Pegelonline) | NO |
| 0000004 | Rhine level at Kaub on Dec 9 at or above 70 cm | 70 cm | — no evidence submitted — | UNCLEAR |

Transactions (Onyx, chain onyx-1): 0000002 create
`U995sYCw+F+bQ04+yiv2wIJeCZo4y4rVmzfV3pPVkjw=`, submit
`qPWSIAGJjCGyeg5IcmoYJD5SHeGBlXCFTrjQHZCrc6s=`, resolve
`esiVjQlkmu8EJ+910aN5a13GoS1yXfqmPeiT54kmnDA=`; 0000003 create
`9y05m5QxsqJZIXN1urw/lrle2fvLTsBaGDRA+1+cS3w=`, submit
`xzPuEpjKknFpEsgbKaucsY78Wp0qPHGa8gaNWR9GZJI=`, resolve
`oYWjSrDHIX6WlwbnWQnnCSDyPWuQ9koxYIBYdN7oOmg=`; 0000004 create
`+7Z44Kcq4hJ5pH/AieNeklIauQwzOJwGLLdtchYeXvY=`, resolve
`u4t5yVjJSdmOYTjgt7PIEuZgyoMRmFTKo58t5kfGbWc=` (verified on the live board
2026-12-06 ~14:00 +07).

## Trust model — read this first

Gno has **no native oracle and realms cannot fetch HTTP** (deterministic VM).
External data only enters the chain when an off-chain process pushes it in a
transaction from an authorized key. That is exactly how the live Onyx oracles
work (`waag/oracle/v1`, `tapster/v0`), and it is how VeriGno works — but it is
**not a trustless oracle**. For this hackathon a single authorized relayer key
submits readings. Mitigations, all on-chain and auditable:

- every reading stores its **source URL**, so anyone can re-check the value
  against the original record;
- the resolution rule is pure and deterministic — given the stored reading,
  anyone can recompute the verdict;
- the roadmap is median-of-several-sources (like `waag/oracle`), with the
  relayer key held by a small multisig instead of one key.

## Realm API

| Function | Who | What |
|---|---|---|
| `CreateMarket(question, threshold, unit)` | anyone | creates an OPEN market, returns its ID |
| `SubmitEvidence(marketID, sourceURL, value, observedAtUnix)` | relayer only | records one primary-source reading; observedAt is Unix seconds (gnokey cannot pass time.Time) |
| `Resolve(marketID)` | anyone | settles the market, idempotent |
| `SetRelayer(address)` | admin only | sets/rotates the authorized relayer |
| `GetMarket(id)` / `ListMarkets()` / `MarketEvidence(id)` | anyone (read) | state queries |
| `Admin()` / `Relayer()` / `MarketCount()` / `EvidenceCount()` | anyone (read) | state queries |
| `Render([marketID])` | anyone (read) | Markdown board / market detail page |

Storage: AVL trees (`gno.land/p/nt/avl/v0`) keyed by sequential IDs
(`gno.land/p/nt/seqid/v0`). Admin checks follow the official
`security_patterns` example (`cur.IsCurrent()` + `cur.Previous()`); auth
failures `panic`, which reverts the transaction.

## Develop

Requires the gno toolchain (`gno`, `gnokey`, `gnodev` — install with the
official installer, see https://docs.gno.land/builders/install).

```sh
# verify logic with filetests (mocked GnoVM, no chain needed).
# _test.gno cannot run on the precompiled gno v1.8.1 binary (proven: the
# official avl tests fail identically), so the realm is verified with
# filetests instead. Run from inside the gno source tree so gno.land/p
# deps resolve locally:
#   cp -r . $GNOROOT/examples/gno.land/r/verigno-test/
#   GNOROOT=$HOME/gno-src gno test .
```

## Deploy (Onyx testnet)

On this VM the gno CLI cannot reach the Onyx RPC directly (direct TLS is
intercepted; the Go client ignores the egress proxy). Run the local relay
first — `NODE_USE_ENV_PROXY=1 node ~/workspace/gno-hackathon/relay-rpc.mjs`
(listens on `http://127.0.0.1:26657`) — and use `-remote http://127.0.0.1:26657`
in every `gnokey` command below. The Onyx faucet needs an hCaptcha token or
GitHub OAuth, so it must be claimed in a browser; it cannot be claimed from
the shell.

```sh
gnokey add verigno-dev            # throwaway dev key (testnet only)
# fund it at https://faucet.gno.land (100 GNOT covers the whole build)
gno.land/r/<your-g1-address>/verigno   # set this as the module path first

gnokey maketx addpkg \
  -pkgpath "gno.land/r/<g1-address>/verigno" -pkgdir . \
  -gas-fee 5000ugnot -gas-wanted 5000000 \
  -chainid onyx-1 -remote https://rpc.latest.testnets.gno.land:443 verigno-dev

# the admin (hardcoded in verigno.gno) must be the deployer's address;
# the admin then authorizes the relayer key:
gnokey maketx call \
  -pkgpath "gno.land/r/<g1-address>/verigno" \
  -func "SetRelayer" -args <relayer-g1-address> \
  -gas-fee 20000ugnot -gas-wanted 10000000 \
  -chainid onyx-1 -remote https://rpc.latest.testnets.gno.land:443 verigno-dev

# Gas notes (measured on gnodev): the block gas price is 1 ugnot/1000 gas,
# so gas-fee must be >= gas-wanted/1000. CreateMarket used ~5.1M gas,
# SetRelayer ~2.5M, SubmitEvidence ~1.7M — use 10,000,000 / 20,000ugnot
# for calls. The addpkg numbers above are a starting point; simulate
# first (`-simulate only`) and raise them if the deploy runs out of gas.
# Feed the passphrase with `-insecure-password-stdin` (gnokey otherwise
# needs a TTY for the password prompt).
```

Live at `https://onyx.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno`.

## Status

- Day 1 (Dec 5, night): toolchain installed (gno v1.8.1), realm scaffolded with
  tests, repo created. `gno test` / Onyx deploy pending — see
  `~/workspace/gno-hackathon/PLAN.md`.
- Day 1 (Dec 6): realm logic verified by filetest (`ok .` — creation,
  validation, no-evidence UNCLEAR, idempotency, Render) AND end-to-end
  on a local gnodev chain: live Rhine reading (90 cm) submitted
  on-chain and resolved — market YES at threshold 85, NO at 100,
  UNCLEAR for a stale 8-day-old reading. `gnokey` cannot pass a
  time.Time argument, so SubmitEvidence takes Unix seconds (see
  TOOLCHAIN_NOTE.md in `~/workspace/gno-hackathon/`). Relayer built
  (`relayer/relayer.mjs` + `gnosign.py` pty fallback).
- **LIVE on Onyx testnet (Dec 6, 13:24 +07):** funded with 100 GNOT from
  the faucet, realm deployed at
  `https://onyx.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno`
  (deploy tx `3HB+hNBH04mbqAZCyw49eSP2VQ0FI00MiR4TNhhv+CE=`, height
  1660113, gas used 10,924,385 — needs `-gas-wanted 12000000`). End-to-end
  on Onyx: market 0000001 "Rhine level at Kaub on Dec 9 at or above 85 cm",
  live Pegelonline reading 90 cm submitted, resolved **YES**
  (SetRelayer `M6Ndcvhbx6gtM3IuJBtCy/qPTknm/6P3TTReYxY0jFw=`, create
  `MK7qj56F6lscP6MUhjATKth/qMNuoWKMdyPAjygoH78=`, submit
  `XJhs/aM8qdB+Zsp4h7IeCLzpX4W94vqGOobC241BHOw=`, resolve
  `UcyH/xfxdn1E+P2qC6Mv/kWrNuXRLhIZ6p+q3NfOUMA=`). Balance after:
  96,836,400 ugnot. Note: the first SetRelayer call right after deploy
  failed with a node panic (`unexpected node with location ...:0:0`);
  retrying a few minutes later worked — treat a first-call panic after
  deploy as transient and retry.
- **Demo video (Dec 6, ~14:00 +07, PLAN Days 7–8 done early):** 3 more demo
  markets seeded on Onyx via the relayer — 0000002 Node.js v26.14.0 → **YES**,
  0000003 Rhine ≥ 100 cm (live 89 cm) → **NO**, 0000004 no evidence →
  **UNCLEAR** — so the board now shows all three verdict paths. Demo video
  `assets/verigno-demo.mp4` (~2:57, 1280×720) with script
  `assets/verigno-demo-script.md`; UI snapshot updated to all 4 markets and
  the math line now shows the real operator (`89 < 100 → NO`).
- Checkpoint Dec 10: if realm + relayer are not live on Onyx, pivot to the
  Tavern Board bounty-escrow realm (pure realm, no relayer).

## License

MIT — see LICENSE.
