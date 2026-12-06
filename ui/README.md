# VeriGno web UI

Market board for the VeriGno realm on Onyx testnet. Read-only: it shows markets,
evidence and verdicts. It never creates markets, submits evidence, or connects a
wallet — writes stay `gnokey`-only (see the repo README), and no keys ever touch
this page.

## Run it

```sh
node ui/server.mjs        # serves http://127.0.0.1:3000/
# or: node --watch ui/server.mjs   (reload on edit)
```

Zero dependencies, Node ≥ 20. The server serves only `index.html`.

## How live data works

The page fetches state **client-side, from the user's browser**, straight from the
public Onyx RPC — because a server on this VM cannot reach the RPC (only `curl`
reaches the internet here; Node/Python/Go HTTP clients get 403, and POSTs to the
RPC are denied). The RPC answers `vm/qeval` over plain GET, and it sends
`access-control-allow-origin: *`, so a browser fetch works.

Calls (one per market, polled every 60 s, plus a manual Refresh button):

- `GET https://rpc.onyx.testnets.gno.land:443/abci_query?path="vm/qeval"&data="<base64>"`
- `data` is base64 of `<pkgpath>.<expr>`, e.g.
  `gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno.GetMarket("0000001")`
- the answer's `ResponseBase.Data` is base64 of the printed value, e.g.
  `(&(struct{("0000001" string),("Rhine level at Kaub on Dec 9 at or above 85 cm" string),
  (85 int64),("cm" string),... ("YES" .../Verdict),...,(90 int64),
  ("https://www.pegelonline.wsv.de/gast/pegeldetails?pegelnr=239002" string),...,(1 int)} ...))`

Two encoding quirks, both verified live on 2026-12-06:

1. The `path` parameter must be `"vm/qeval"` **without** a leading slash, and `data`
   must be **base64** (not hex). With a leading slash the node panics with
   `should not happen`; with hex data it panics with
   `expected <pkgpath>.<expression> syntax`.
2. `vm/qeval_json` works the same way, but its `ListMarkets()` answer is a
   Gno-typed structure of pointers (object IDs, not values), so the text
   `vm/qeval` output is easier to parse. `time.Time` fields come back as opaque
   `ref(...)` handles, so the UI does not show observation timestamps — it shows
   value, source URL and relayer instead.

## Fallback

If the live fetch fails (offline, RPC down, CORS blocked), the page renders an
**embedded snapshot** of the last verified on-chain state, honestly labelled
with its timestamp (2026-12-06 13:27 +07: market 0000001, Rhine 90 cm vs 85 cm
threshold → YES), and points at the live board on gnoweb, which is always
authoritative:

https://onyx.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno

## Verified behaviour

- 2026-12-06: the live-fetch path is **verified at the protocol level** — the
  exact `vm/qeval` GET the page sends returns the market and evidence from Onyx
  (verified with curl), the RPC sends `access-control-allow-origin: *`, and the
  page's parsers were tested against those real responses (`parseMarket` /
  `parseEvidence` PASS: market 0000001, threshold 85 cm, latest 90 cm, verdict
  YES, source pegelonline).
- One environment caveat: **Chrome on this build VM cannot use the VM's egress
  proxy at all** (`net::ERR_NO_SUPPORTED_PROXIES`, even for example.com), so a
  screenshot taken here shows the honestly labelled snapshot fallback, not the
  live badge. On any real browser with direct internet (e.g. Hạnh's phone or
  laptop) the live fetch works — that is the path the page tries first, and the
  snapshot only appears if the RPC is unreachable.
  (Screenshot: `ui/screenshot.png` — snapshot fallback rendering.)
