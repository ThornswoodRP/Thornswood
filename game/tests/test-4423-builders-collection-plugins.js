'use strict';
/*
  test-4423-builders-collection-plugins.js

      node game/tests/test-4423-builders-collection-plugins.js

  #4423. The builders that measure the world out of the load order
  (Build-WoodworkingBenches.py, Build-BuildingHolds.py, Build-StationSites.py
  and Build-MarketStalls.py) take the order from game/data/last-plugin.json
  and hold it to records/collection-plugins.json. They asked one way only:
  each plugin they read has to be in the record with the record's bytes. A
  plugin the record lists and the order leaves out was never looked at, so a
  table could be built without a plugin the collection installs and nothing
  said so.

  Each builder runs here against a made-up Data folder: one small plugin for
  every name in the load order, and a stand-in collection record
  (THORNSWOOD_COLLECTION_PLUGINS) naming those plugins at those bytes.

    1. with one more plugin in the record than the load order has, the
       builder stops before it reads anything else and names that plugin;
    2. with the record naming exactly the load order, it does not stop on
       the collection.
    3. only a named drop at the same collection revision permits an omission.

  Everything it writes is in its own temp folder.
*/
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const DEV = path.join(ROOT, 'scripts', 'dev');
const BUILDERS = ['Build-WoodworkingBenches.py', 'Build-BuildingHolds.py', 'Build-StationSites.py', 'Build-MarketStalls.py'];
const EXTRA = 'Stand-in 4423 Extra.esp';

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

function python(args, env) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', env: env, maxBuffer: 1 << 26, windowsHide: true });
    if (!p.error) { return p; }
  }
  return null;
}

const lastDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'last-plugin.json'), 'utf8'));
const own = fs.readdirSync(path.join(ROOT, 'game', 'content')).map((n) => n.toLowerCase());
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4423-'));
try {
  // A plugin with a header and nothing else: the builders read it as one with no records.
  const stub = Buffer.alloc(24);
  stub.write('TES4', 0, 'latin1');
  const sha = crypto.createHash('sha256').update(stub).digest('hex');
  const data = path.join(T, 'Data');
  fs.mkdirSync(data);
  const inData = lastDoc.loadOrder.filter((n) => own.indexOf(n.toLowerCase()) < 0);
  for (const n of inData.concat(['Thornswood-Last.esp'])) { fs.writeFileSync(path.join(data, n), stub); }
  const rows = inData.map((n) => ({ name: n, size: stub.length, sha256: sha }));

  function record(file, plugins) {
    const p = path.join(T, file);
    fs.writeFileSync(p, JSON.stringify({ version: 1, collection: '7essxf', revision: 99, plugins: plugins }, null, 2));
    return p;
  }
  const withExtra = record('with-extra.json', rows.concat([{ name: EXTRA, size: stub.length, sha256: sha }]));
  const exact = record('exact.json', rows);

  // #10781. Build against the actual recorded order without loading any
  // game files. Give the reader the recorded digests, then change just one.
  const probe = [
    'import importlib.util,json,sys,types',
    "spec=importlib.util.spec_from_file_location('wb',sys.argv[1])",
    'wb=importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(wb)',
    "rows={p['name'].lower():p for p in json.load(open(sys.argv[2],encoding='utf-8-sig'))['plugins']}",
    "names=json.load(open(sys.argv[3],encoding='utf-8-sig'))['loadOrder']",
    'ours=wb.OURS + wb.AFTER',
    "loaded=[types.SimpleNamespace(**rows[n.lower()]) for n in names if n not in ours]",
    "print(wb.collection_stop(loaded,ours,'Data') or 'MATCH')",
    "loaded[0].sha256='0'*64",
    "print(wb.collection_stop(loaded,ours,'Data') or 'MATCH')",
  ].join('\n');
  const records = path.join(ROOT, 'records');
  const actual = path.join(records, 'collection-plugins.json');
  const proof = python(['-B', '-c', probe, path.join(DEV, BUILDERS[0]), actual,
    path.join(records, 'load-order.json')], Object.assign({}, process.env, { THORNSWOOD_COLLECTION_PLUGINS: actual }));
  const lines = proof && proof.stdout.trim().split(/\r?\n/);
  yes('the recorded server order uses the active plugins for this revision', proof && proof.status === 0 && lines[0] === 'MATCH');
  if (!lines || lines[0] !== 'MATCH') console.log(proof ? proof.stdout + proof.stderr : 'no Python');
  yes('changed bytes still stop the build', lines && /^STOP\..*collection's bytes/.test(lines[1]));

  const { collectionDifferences } = require('../../tests/last-plugin-made.js');
  const recorded = JSON.parse(fs.readFileSync(actual, 'utf8'));
  const order = JSON.parse(fs.readFileSync(path.join(records, 'load-order.json'), 'utf8')).loadOrder;
  yes('the last plugin check accepts the recorded order', !collectionDifferences(actual, recorded, order.map(name => ({ name }))).length);
  const dropPath = path.join(T, 'collection-dropped.json');
  function drops(name, revision = 99, collection = '7essxf') {
    fs.writeFileSync(dropPath, JSON.stringify({ version: 1, collection, revision, dropped: [{ name, why: 'retired' }] }));
  }
  for (const b of BUILDERS) {
    if (fs.existsSync(dropPath)) fs.unlinkSync(dropPath);
    const tool = path.join(DEV, b);
    const out = (env) => {
      const r = python([tool, '--data', data, '--check'], Object.assign({}, process.env, env));
      return r ? { code: r.status, said: (r.stdout || '') + (r.stderr || '') } : { code: null, said: 'no python' };
    };
    const a = out({ THORNSWOOD_COLLECTION_PLUGINS: withExtra, THORNSWOOD_DATA: data });
    const stop = a.said.split(/\r?\n/).find((l) => /^STOP\./.test(l)) || '';
    yes(b + ': a plugin the collection lists and the load order leaves out stops it, named', a.code !== 0 && stop.indexOf(EXTRA) >= 0);
    if (stop.indexOf(EXTRA) < 0) { console.log('      it said: ' + (stop || a.said.trim().split(/\r?\n/).slice(-3).join(' | '))); }
    const c = out({ THORNSWOOD_COLLECTION_PLUGINS: exact, THORNSWOOD_DATA: data });
    yes(b + ': the load order the record names exactly does not stop it on the collection',
        !/the collection's bytes|the collection installs/.test(c.said));
    const read = () => out({ THORNSWOOD_COLLECTION_PLUGINS: withExtra, THORNSWOOD_DATA: data });
    drops(EXTRA.toUpperCase());
    const allowed = read();
    yes(b + ': a named drop for this revision is the same build as the exact list',
      c.code === allowed.code && c.said === allowed.said && !/Traceback/.test(allowed.said));
    if (b !== BUILDERS[0]) continue;
    const compare = () => collectionDifferences(withExtra, JSON.parse(fs.readFileSync(withExtra, 'utf8')), rows);
    yes('both release checks accept the named drop', !compare().length);
    drops(EXTRA, 98);
    yes('a stale release drop cannot hide a missing plugin', compare().includes(EXTRA));
    yes('an earlier revision cannot excuse an omission', read().said.includes(EXTRA));
    drops(EXTRA, 99, 'another');
    yes('another collection cannot excuse an omission', read().said.includes(EXTRA));
    drops('Different.esp');
    yes('a different drop cannot excuse an omission', read().said.includes(EXTRA));
    drops(rows[0].name);
    yes('the release check catches a retained drop and an unrelated omission together',
      compare().includes('still loaded: ' + rows[0].name) && compare().includes(EXTRA));
    const retained = out({ THORNSWOOD_COLLECTION_PLUGINS: exact, THORNSWOOD_DATA: data });
    yes('a dropped plugin still in the build is named', retained.code !== 0 &&
      retained.said.split(/\r?\n/).some(l => /^STOP\..*dropped/.test(l) && l.includes(rows[0].name)));
    fs.writeFileSync(dropPath, '{');
    const malformed = read();
    yes('a malformed drop record stops by name', malformed.code !== 0 &&
      malformed.said.includes('collection-dropped.json') && !/Traceback/.test(malformed.said));
  }
} finally {
  fs.rmSync(T, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
