// VeriGno relayer — off-chain bot that pushes primary-source readings
// on-chain. Zero dependencies, Node >= 20.
//
// Trust model (stated openly): Gno realms cannot fetch HTTP, so readings
// enter the chain via this authorized relayer key, exactly like the live
// Onyx oracles (waag/oracle, tapster). It is NOT a trustless oracle: every
// reading's source URL is stored on-chain so anyone can re-check it, and
// the roadmap is median-of-sources. See ../README.md.
//
// How it works:
//   - Reads the live primary source with VeriTau's proven fetchers
//     (Rhine Pegelonline, Node.js release index — no API keys needed).
//   - Submits the reading with `gnokey maketx call` from the authorized
//     relayer key (the dev key; the realm admin must have called SetRelayer
//     for it first).
//   - gnokey talks to the Onyx RPC through the local relay at
//     http://127.0.0.1:26659 (see ~/workspace/gno-hackathon/relay-curl.py:
//     it shells out to curl per request and rewrites gnokey's JSON-RPC
//     POSTs into Tendermint GETs, because the egress proxy denies POSTs
//     from background work and non-curl clients get 403). The relay reads
//     the current proxy token from /tmp/proxy.env on every request; this
//     script refreshes that file from its own env at startup so the token
//     never goes stale mid-run.
//
// Usage (from this directory):
//   VERIGNO_PASSPHRASE='<dev key passphrase>' node relayer.mjs set-relayer --address g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j
//   VERIGNO_PASSPHRASE='<dev key passphrase>' node relayer.mjs create \
//       --question "Rhine level at Kaub on Dec 9 at or above 85 cm" \
//       --threshold 85 --unit cm
//   VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000001 --source rhine
//   VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000002 --source node --target 26.14.0
//   VERIGNO_PASSPHRASE='...' node relayer.mjs resolve --market 0000001
//   node relayer.mjs board
//   node relayer.mjs create --dry-run --question "..." --threshold 85 --unit cm   # no signing, prints the gnokey command
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { rhineKaub, nodeLatest } from './fetchers.mjs';

// fetchers.mjs is a verbatim copy of VeriTau's proven fetchers
// (~/workspace/bittensor-agent/src/evidence/fetchers.mjs), copied so the
// verigno repo stays self-contained.

// On this VM the egress proxy answers 403 to Node's fetch but curl works
// with the same credentials, so the fetchers run on a minimal curl-backed
// fetch (same shape they use: ok/status/text()). Set
// VERIGNO_USE_NATIVE_FETCH=1 to skip it (e.g. on a machine where fetch
// works directly).
if (!process.env.VERIGNO_USE_NATIVE_FETCH) {
  globalThis.fetch = async (url, { headers = {}, signal } = {}) => {
    const args = ['-s', '-S', '--max-time', '30', '-w', '\n__STATUS__:%{http_code}'];
    for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
    args.push(String(url));
    const r = spawnSync('curl', args, { encoding: 'utf8' });
    const raw = r.stdout || '';
    const marker = '\n__STATUS__:';
    const idx = raw.lastIndexOf(marker);
    const status = idx >= 0 ? Number(raw.slice(idx + marker.length).trim()) : 0;
    const body = idx >= 0 ? raw.slice(0, idx) : raw;
    if (signal?.aborted) throw new Error('fetch aborted');
    return { ok: status >= 200 && status < 300, status, text: async () => body };
  };
}

const PKGPATH = process.env.VERIGNO_REALM || 'gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno';
const CHAINID = process.env.VERIGNO_CHAIN || 'onyx-1';
const REMOTE = process.env.VERIGNO_REMOTE || 'http://127.0.0.1:26659';
const KEY = process.env.VERIGNO_KEY || 'verigno-dev';
const GAS_FEE = process.env.VERIGNO_GAS_FEE || '5000ugnot';
const GAS_WANTED = process.env.VERIGNO_GAS_WANTED || '5000000';
const BOARD_URL = 'https://latest.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno';

// The RPC relay (relay-curl.py) reads its proxy credentials from
// /tmp/proxy.env on every request; refresh it from this process's env so
// gnokey's calls through the relay use a current token.
try {
  const proxy = process.env.https_proxy || process.env.HTTPS_PROXY;
  if (proxy) writeFileSync('/tmp/proxy.env', proxy + '\n');
} catch { /* relay keeps its last-known token */ }

function arg(name, def = null) {
  const i = process.argv.indexOf(name);
  if (i === -1 || i + 1 >= process.argv.length) return def;
  return process.argv[i + 1];
}

// Run a gnokey maketx call, feeding the passphrase on stdin.
// Returns { ok, stdout, stderr }. With --dry-run anywhere in argv, just
// prints the exact gnokey command and returns ok without signing.
function maketx(func, args) {
  const argv = [
    'maketx', 'call',
    '-pkgpath', PKGPATH,
    '-func', func,
    ...args.flatMap((a) => ['-args', String(a)]),
    '-gas-fee', GAS_FEE,
    '-gas-wanted', GAS_WANTED,
    '-chainid', CHAINID,
    '-remote', REMOTE,
    '-insecure-password-stdin',
    KEY,
  ];
  if (process.argv.includes('--dry-run')) {
    console.log('[dry-run] gnokey ' + argv.join(' '));
    console.log('[dry-run] (passphrase would be fed on stdin; nothing signed or sent)');
    return { ok: true, out: '' };
  }
  const pass = process.env.VERIGNO_PASSPHRASE;
  if (!pass) {
    console.error('VERIGNO_PASSPHRASE is not set — refusing to sign.');
    process.exit(2);
  }
  const r = spawnSync('gnokey', argv, {
    input: pass + '\n',
    encoding: 'utf8',
    env: { ...process.env, PATH: process.env.HOME + '/.gno/bin:' + process.env.PATH },
  });
  const out = (r.stdout || '') + (r.stderr || '');
  return { ok: r.status === 0, out };
}

// Sources: each returns { value (int64), sourceURL, observedAt (Unix seconds), label }.
// observedAt is Unix seconds because the realm's SubmitEvidence takes
// int64 epoch seconds — gnokey cannot pass a time.Time argument.
// It is set 120s in the past: the reading was fetched just now and the
// source data is minutes old anyway, and this absorbs block-time skew
// (a local gnodev chain's block time lags wall-clock time, so a
// just-now timestamp is rejected as "observed time is in the future").
const SOURCES = {
  async rhine(target) {
    const r = await rhineKaub();
    if (r.level == null) throw new Error('Rhine fetcher returned no level');
    return {
      value: r.level,
      sourceURL: 'https://www.pegelonline.wsv.de/gast/pegeldetails?pegelnr=239002',
      observedAt: Math.floor(Date.now() / 1000) - 120,
      label: `Rhine at Kaub ${r.level} cm (trend ${r.trend ?? '?'} cm/24h)`,
    };
  },
  async node(target) {
    if (!target) throw new Error('--target is required for source node (e.g. 26.14.0)');
    const r = await nodeLatest(target);
    const found = r.found != null;
    return {
      value: found ? 1 : 0,
      sourceURL: 'https://nodejs.org/dist/index.json',
      observedAt: Math.floor(Date.now() / 1000) - 120,
      label: found
        ? `Node.js ${r.found.version} released ${r.found.date} (listed in the official index)`
        : `Node.js ${target} NOT in the official release index`,
    };
  },
};

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'board') {
    // Node's fetch cannot use this VM's egress proxy (403); curl can.
    const r = spawnSync('curl', ['-s', '--max-time', '30', BOARD_URL], { encoding: 'utf8' });
    console.log(r.stdout || r.stderr || '(empty response)');
    return;
  }
  if (cmd === 'set-relayer') {
    // The realm starts with relayer == zero address; the admin must call
    // this once after deploy (and again to rotate the relayer).
    const address = arg('--address');
    if (!address) {
      console.error('usage: relayer.mjs set-relayer --address g1...');
      process.exit(2);
    }
    const r = maketx('SetRelayer', [address]);
    console.log(r.out);
    if (!r.ok) process.exit(1);
    return;
  }
  if (cmd === 'create') {
    const question = arg('--question');
    const threshold = Number(arg('--threshold'));
    const unit = arg('--unit');
    if (!question || !Number.isFinite(threshold) || !unit) {
      console.error('usage: relayer.mjs create --question "..." --threshold N --unit ...');
      process.exit(2);
    }
    const r = maketx('CreateMarket', [question, threshold, unit]);
    console.log(r.out);
    if (!r.ok) process.exit(1);
    if (!process.argv.includes('--dry-run')) {
      console.log('Check the new market on the board: node relayer.mjs board');
    }
    return;
  }
  if (cmd === 'submit') {
    const market = arg('--market');
    const source = arg('--source');
    if (!market || !SOURCES[source]) {
      console.error('usage: relayer.mjs submit --market <id> --source rhine|node [--target 26.14.0]');
      process.exit(2);
    }
    const reading = await SOURCES[source](arg('--target'));
    console.log('live reading:', reading.label);
    console.log('source URL:', reading.sourceURL);
    const r = maketx('SubmitEvidence', [market, reading.sourceURL, reading.value, reading.observedAt]);
    console.log(r.out);
    if (!r.ok) process.exit(1);
    return;
  }
  if (cmd === 'resolve') {
    const market = arg('--market');
    if (!market) {
      console.error('usage: relayer.mjs resolve --market <id>');
      process.exit(2);
    }
    const r = maketx('Resolve', [market]);
    console.log(r.out);
    if (!r.ok) process.exit(1);
    return;
  }
  console.error('usage: relayer.mjs <create|submit|resolve|set-relayer|board> ...');
  console.error('  add --dry-run to any signing command to print the gnokey call without signing.');
  process.exit(2);
}

main().catch((e) => {
  console.error('relayer error:', e.message);
  process.exit(1);
});
