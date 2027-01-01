'use strict';
// #9757: the read that counts claims by the plugin each comes from, and names
// those on plugins the collection record takes out. Local fixtures only; no
// server, gate or private register is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pluginOf, count, run } = require('../scripts/ops/CountClaimsByPlugin');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS ' + name); passed++; }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}

const byDoor = {
  '10:Skyrim.esm': '10:Skyrim.esm',
  '11:Skyrim.esm': '10:Skyrim.esm',
  'a1:Gone.esp': 'a1:Gone.esp',
  'a2:Gone.esp': 'a1:Gone.esp',
  'b1:Gone.esp': '20:Skyrim.esm',
  '21:Skyrim.esm': '20:Skyrim.esm',
  'c1:Stays.esp': 'c1:Stays.esp'
};
const names = { '10:Skyrim.esm': 'Breezehome', 'a1:Gone.esp': 'Gone Manor', '20:Skyrim.esm': 'Old Hall' };

test('a key with a form gives its plugin; a key without one gives none', () => {
  assert.equal(pluginOf('1522f:Skyrim.esm'), 'Skyrim.esm');
  assert.equal(pluginOf("b1:JK's Riften Outskirts.esp"), "JK's Riften Outskirts.esp");
  assert.equal(pluginOf('gate:whiterun-main'), null);
  assert.equal(pluginOf(undefined), null);
});

test('claims are counted by plugin and those on a plugin that goes are named', () => {
  const r = count({
    byDoor, names, dropped: ['gone.ESP'],
    property: {
      claims: { '10:Skyrim.esm': { by: 1 }, 'a1:Gone.esp': { by: 2 }, '20:Skyrim.esm': { by: 3 }, 'c1:Stays.esp': { by: 4 } },
      storage: { 'f0:Gone.esp': { by: 2 }, 'f1:Skyrim.esm': { by: 1 } }
    },
    farm: { claims: { '2': { by: 2, cell: 'd0:Gone.esp' }, '1': { by: 1, cell: 'd1:Skyrim.esm' } } }
  });
  assert.deepEqual(r.buildings, [['Skyrim.esm', 2], ['Gone.esp', 1], ['Stays.esp', 1]]);
  assert.equal(r.claimCount, 4);
  assert.deepEqual(r.onGoing.map(b => [b.building, b.losesEveryDoor]),
    [['a1:Gone.esp', true], ['20:Skyrim.esm', false]]);
  assert.equal(r.onGoing[0].name, 'Gone Manor');
  assert.deepEqual(r.farmGoing, ['d0:Gone.esp']);
  assert.deepEqual(r.storageGoing, ['f0:Gone.esp']);
});

test('the report names no holder, and an empty register reads as no claims', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-9757-'));
  try {
    fs.mkdirSync(path.join(root, 'private'));
    fs.mkdirSync(path.join(root, 'gamemode-tables'));
    fs.writeFileSync(path.join(root, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));
    fs.writeFileSync(path.join(root, 'gamemode-tables', 'BUILDING_BY_DOOR.json'), JSON.stringify(byDoor));
    fs.writeFileSync(path.join(root, 'gamemode-tables', 'BUILDING_NAME.json'), JSON.stringify(names));
    const record = path.join(root, 'collection.json');
    fs.writeFileSync(record, JSON.stringify({ dropped: [{ name: 'Gone.esp' }] }));
    assert.match(run(root, record, 'dev'), /none\n\nTotal on plugins the record takes out: 0 building/);
    fs.writeFileSync(path.join(root, 'private', 'property.json'), '\uFEFF' + JSON.stringify({
      claims: { 'a1:Gone.esp': { by: 7, name: 'Secret Holder' } } }));
    const text = run(root, record, 'main');
    assert.match(text, /building a1:Gone\.esp \(Gone Manor\), loses every door/);
    assert.match(text, /1 building\(s\) \(1 lose every door\)/);
    assert.doesNotMatch(text, /Secret Holder/);
    fs.writeFileSync(path.join(root, 'private', 'property.json'), '{ not json');
    assert.throws(() => run(root, record, 'main'), /property\.json could not be read/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the gate runs it as a read with only a server name', () => {
  const verbs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'gate', 'verbs.json'), 'utf8')).verbs;
  const v = verbs['Count-ClaimsByPlugin'];
  assert.equal(v.script, 'scripts/ops/Count-ClaimsByPlugin.ps1');
  assert.deepEqual(v.params, { Server: '^(dev|main)$' });
  assert.ok(!v.build && !v.fixed && !v.out);
  assert.ok(v.reads.includes('records/collection.json') && v.reads.includes('scripts/ops/CountClaimsByPlugin.js'));
});

if (failed) { console.error(failed + ' check(s) failed'); process.exitCode = 1; }
console.log(passed + ' passed, ' + failed + ' failed');
