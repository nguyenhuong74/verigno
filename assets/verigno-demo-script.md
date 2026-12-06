# VeriGno demo video — narration script

**Video:** `verigno-demo.mp4` (~2:30, 1280x720, 30fps, English voiceover)
**Footage:** real screenshots of the running VeriGno UI (Node 24, zero deps),
captured 2026-12-06 from `http://127.0.0.1:3000` with stock Google Chrome 158
over CDP. The board shows the markets exactly as they sit on the Onyx testnet
realm — the UI's embedded state is the last verified on-chain snapshot
(2026-12-06 14:00 +07), labelled as such in the page, because Chrome on this
build VM cannot reach the Onyx RPC directly; the live board on gnoweb is
always authoritative and every market below was verified live there.
**Honesty note (also spoken in beat 5):** Gno realms cannot fetch HTTP, so
readings enter the chain through an off-chain relayer from one authorized key
— VeriGno is not a trustless oracle. Every reading stores its primary-source
URL on-chain, so anyone can re-check it, and the resolution rule is pure and
deterministic. Nothing in this video is mock: every market, reading and
verdict is live on Onyx.

## Beat 1 — Title / what VeriGno is (0:00–0:20)

Prediction markets run on evidence, not opinions. But a market is only as
good as the record that settles it — and on most chains, that record lives
off-chain, in someone's word. VeriGno is an on-chain evidence registry for
prediction markets, built on Gno.land. You ask a question with a number and a
threshold. A relayer fetches the live value from the official record, stores
it on-chain with its source, and the realm resolves the market with plain
arithmetic anyone can recompute. Let me show you, live on the Onyx testnet.

## Beat 2 — Market 1: Rhine at Kaub, 85 cm → YES (0:20–0:50)

First market: will the Rhine water level at Kaub be at or above 85
centimetres on December 9th? The relayer fetched the live reading from
Pegelonline, the official German waterway record: 90 centimetres. The realm
does the arithmetic on-chain: 90 is greater than or equal to 85, so the
verdict is YES. The reading, its source link, and the gap of plus five are
all stored on-chain, next to the market — anyone can open the source and
check the number themselves.

## Beat 3 — Market 2: Node.js v26.14.0 → YES (0:50–1:15)

Second market: was Node.js version 26.14.0 released by November 30th? The
relayer checked the official Node.js release index, and version 26.14.0 is
listed there, released on November 30th, 2026. One means released, the
threshold is one, so one is greater than or equal to one, and the verdict is
YES. Same pattern, different source: the official record decides, the realm
just does the maths.

## Beat 4 — Market 3: Rhine at Kaub, 100 cm → NO (1:15–1:40)

Third market: the same river, a harder threshold — at or above 100
centimetres on December 9th? The live Pegelonline reading is 89 centimetres,
eleven below the threshold. 89 is less than 100, so the verdict is NO. This
is the point: the realm does not care what anyone hopes. The reading says
what it says, and the verdict follows.

## Beat 5 — Market 4: no evidence → UNCLEAR (1:40–2:05)

Fourth market: the Rhine at or above 70 centimetres — but this time, no
evidence was ever submitted. No reading, no verdict to compute. The realm
resolves it UNCLEAR. A market with no evidence does not guess, and it does
not default to yes or no. It says, honestly, that it does not know yet.

## Beat 6 — The honest limitation (2:05–2:25)

One honest note. Gno realms cannot fetch the internet, so readings enter the
chain through an off-chain relayer, from one authorized key. VeriGno is not a
trustless oracle, and this video does not pretend otherwise. What keeps it
auditable is that every reading carries its primary source on-chain, and the
resolution rule is deterministic — given the stored reading, anyone can
recompute the verdict. The roadmap is a median of several sources, and a
relayer key held by a small multisig instead of one key.

## Beat 7 — Closing (2:25–2:40)

VeriGno. Evidence you can check, verdicts you can recompute — live on the
Onyx testnet. Find the code at github.com/nguyenhuong74/verigno, built for
the Gnome Tavern Hackathon, Default Track.

## Markets shown (all live on Onyx, verified 2026-12-06 ~14:00 +07)

| ID | Question | Threshold | Live reading | Verdict |
|----|----------|-----------|--------------|---------|
| 0000001 | Rhine level at Kaub on Dec 9 at or above 85 cm | 85 cm | 90 cm (Pegelonline) | YES |
| 0000002 | Node.js v26.14.0 released by 2026-11-30 | 1 released | 1 — v26.14.0 listed 2026-11-30 (nodejs.org/dist/index.json) | YES |
| 0000003 | Rhine level at Kaub on Dec 9 at or above 100 cm | 100 cm | 89 cm (Pegelonline) | NO |
| 0000004 | Rhine level at Kaub on Dec 9 at or above 70 cm | 70 cm | — no evidence submitted — | UNCLEAR |

Transactions (Onyx, chain onyx-1): market 0000002 create
`U995sYCw+F+bQ04+yiv2wIJeCZo4y4rVmzfV3pPVkjw=`, submit
`qPWSIAGJjCGyeg5IcmoYJD5SHeGBlXCFTrjQHZCrc6s=`, resolve
`esiVjQlkmu8EJ+910aN5a13GoS1yXfqmPeiT54kmnDA=`; market 0000003 create
`9y05m5QxsqJZIXN1urw/lrle2fvLTsBaGDRA+1+cS3w=`, submit
`xzPuEpjKknFpEsgbKaucsY78Wp0qPHGa8gaNWR9GZJI=`, resolve
`oYWjSrDHIX6WlwbnWQnnCSDyPWuQ9koxYIBYdN7oOmg=`; market 0000004 create
`+7Z44Kcq4hJ5pH/AieNeklIauQwzOJwGLLdtchYeXvY=`, resolve
`u4t5yVjJSdmOYTjgt7PIEuZgyoMRmFTKo58t5kfGbWc=`. Market 0000001 (from the
earlier session): create `MK7qj56F6lscP6MUhjATKth/qMNuoWKMdyPAjygoH78=`,
submit `XJhs/aM8qdB+Zsp4h7IeCLzpX4W94vqGOobC241BHOw=`, resolve
`UcyH/xfxdn1E+P2qC6Mv/kWrNuXRLhIZ6p+q3NfOUMA=`. Realm:
https://onyx.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno
