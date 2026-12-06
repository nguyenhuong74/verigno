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
//     http://127.0.0.1:26657 (see ../gno-hackathon/relay-rpc.mjs) because
//     the gno CLI cannot use this VM's egress proxy directly.
//
// Usage (from this directory):
//   VERIGNO_PASSPHRASE='<dev key passphrase>' node relayer.mjs create \
//       --question "Rhine level at Kaub on Dec 9 at or above 85 cm" \
//       --threshold 85 --unit cm
//   VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000001 --source rhine
//   VERIGNO_PASSPHRASE='...' node relayer.mjs submit --market 0000002 --source node --target 26.14.0
//   VERIGNO_PASSPHRASE='...' node relayer.mjs resolve --market 0000001
//   node relayer.mjs board
import { spawnSync } from 'node:child_process';
import { rhineKaub, nodeLatest } from '../../bittensor-agent/src/evidence/fetchers.mjs';

const PKGPATH = 'gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno';
const CHAINID = 'onyx-1';
const REMOTE = process.env.GNO_REMOTE || 'http://127.0.0.1:26657';
const KEY = process.env.GNO_KEY || 'verigno-dev';
const BOARD_URL = 'https://latest.testnets.gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno';

function arg(name, def = null) {
  const i = process.argv.indexOf(name);
  if (i === -1 || i + 1 >= process.argv.length) return def;
  return process.argv[i + 1];
}

// Run a gnokey maketx call, feeding the passphrase on stdin.
// Returns { ok, stdout, stderr }.
function maketx(func, args) {
  const pass = process.env.VERIGNO_PASSPHRASE;
  if (!pass) {
    console.error('VERIGNO_PASSPHRASE is not set — refusing to sign.');
    process.exit(2);
  }
  const argv = [
    'maketx', 'call',
    '-pkgpath', PKGPATH,
    '-func', func,
    ...args.flatMap((a) => ['-args', String(a)]),
    '-gas-fee', '2000ugnot',
    '-gas-wanted', '2000000',
    '-chainid', CHAINID,
    '-remote', REMOTE,
    KEY,
  ];
  const r = spawnSync('gnokey', argv, {
    input: pass + '\n',
    encoding: 'utf8',
    env: { ...process.env, PATH: process.env.HOME + '/.gno/bin:' + process.env.PATH },
  });
  const out = (r.stdout || '') + (r.stderr || '');
  return { ok: r.status === 0, out };
}

// Sources: each returns { value (int64), sourceURL, observedAt (ISO), label }.
const SOURCES = {
  async rhine(target) {
    const r = await rhineKaub();
    if (r.level == null) throw new Error('Rhine fetcher returned no level');
    return {
      value: r.level,
      sourceURL: 'https://www.pegelonline.wsv.de/gast/pegeldetails?pegelnr=239002',
      observedAt: new Date().toISOString(),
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
      observedAt: new Date().toISOString(),
      label: found
        ? `Node.js ${r.found.version} released ${r.found.date} (listed in the official index)`
        : `Node.js ${target} NOT in the official release index`,
    };
  },
};

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'board') {
    const res = await fetch(BOARD_URL);
    console.log(await res.text());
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
    console.log('Check the new market on the board: node relayer.mjs board');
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
  console.error('usage: relayer.mjs <create|submit|resolve|board> ...');
  process.exit(2);
}

main().catch((e) => {
  console.error('relayer error:', e.message);
  process.exit(1);
});
