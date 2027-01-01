'use strict';
// #9569: the read that counts what a server's saved world holds from the
// plugins the collection record takes out, before the servers stop loading
// them. Local fixtures only; no server, gate or database is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { count, readForms, print, pluginOf } = require('../scripts/ops/CountWorldByPlugin');

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}

const gone = ['Gone.esp', "JK's Town.esp"];
const forms = [
  { name: 'a', doc: { formDesc: '10:Skyrim.esm', baseDesc: '10:Skyrim.esm', worldOrCellDesc: '3c:Skyrim.esm', inv: { entries: [] } } },
  // a chest of a gone plugin with things in it
  { name: 'b', doc: { formDesc: 'a1:Gone.esp', baseDesc: 'b1:Gone.esp', worldOrCellDesc: 'c1:Gone.esp', owner: '13:Skyrim.esm',
                      dynamicFields: { thornswoodStall: 1 }, inv: { entries: [{ baseId: 'f:Skyrim.esm', count: 120 }, { baseId: 'd1:Gone.esp', count: 2 }] } } },
  // an empty door of a gone plugin, opened once
  { name: 'c', doc: { formDesc: 'a2:Gone.esp', baseDesc: 'b2:Gone.esp', worldOrCellDesc: '3c:Skyrim.esm', isOpen: true } },
  // a character in a gone cell, respawning in Skyrim
  { name: 'd', doc: { formDesc: '801', baseDesc: '7:Skyrim.esm', profileId: 42, worldOrCellDesc: "c2:JK's Town.esp", spawnPoint_cellOrWorldDesc: '3c:Skyrim.esm',
                      inv: { entries: [{ baseId: "d2:JK's Town.esp", count: 3 }] } } },
  // a character in Skyrim whose respawn is in a gone cell
  { name: 'e', doc: { formDesc: '802', baseDesc: '7:Skyrim.esm', profileId: 43, worldOrCellDesc: '3c:Skyrim.esm', spawnPoint_cellOrWorldDesc: 'c1:Gone.esp' } },
  // an item the server made from a gone plugin's base, dropped on a Skyrim road
  { name: 'f', doc: { formDesc: '900', baseDesc: 'd1:Gone.esp', worldOrCellDesc: '3c:Skyrim.esm' } },
  // a Skyrim reference standing in a gone cell
  { name: 'g', doc: { formDesc: '20:Skyrim.esm', baseDesc: '20:Skyrim.esm', worldOrCellDesc: 'c1:Gone.esp' } },
  // a deleted form is outside this survey
  { name: 'h', doc: { formDesc: 'a3:Gone.esp', baseDesc: 'b3:Gone.esp', isDeleted: true } },
  // an NPC whose template chain names a gone plugin
  { name: 'i', doc: { formDesc: '30:Skyrim.esm', baseDesc: '30:Skyrim.esm', worldOrCellDesc: '3c:Skyrim.esm', templateChain: ['e1:Gone.esp'] } },
];

test('a descriptor gives its plugin, a raw id none', () => {
  assert.equal(pluginOf("c2:JK's Town.esp"), "JK's Town.esp");
  assert.equal(pluginOf('ff000801'), null);
});

const r = count(forms, gone);
const t = p => r.byPlugin.get(p);

test('a form of a gone plugin is counted, a deleted one is not', () => {
  assert.equal(t('Gone.esp').FORM, 2);
  assert.equal(r.deleted, 1);
});

test('a made form on a gone base, and a template chain through one, count as BASE', () => {
  assert.equal(t('Gone.esp').BASE, 2);
});

test('a Skyrim reference standing in a gone cell counts as PLACED', () => {
  assert.equal(t('Gone.esp').PLACED, 1);
});

test('characters in a gone cell, or respawning to one, are named by profile id', () => {
  assert.deepEqual(r.people.map(x => x.profileId).sort(), [42, 43]);
  assert.equal(t("JK's Town.esp").PERSON, 1);
  assert.equal(t('Gone.esp').PERSON, 1);
});

test('a gone container that holds things says what, how much and its owner', () => {
  assert.equal(r.held.length, 1);
  const h = r.held[0];
  assert.equal(h.form, 'a1:Gone.esp');
  assert.equal(h.items, 122);
  assert.equal(h.owner, '13:Skyrim.esm');
  assert.deepEqual(h.fields, ['thornswoodStall']);
});

test('items of a gone plugin in a form that stays count as CARRIED, with the profile', () => {
  assert.equal(r.carried.length, 1);
  assert.equal(r.carried[0].profileId, 42);
  assert.equal(r.carried[0].items, 3);
});

test('a worn item is counted once, and a carried line says what and how much', () => {
  const worn = [{ name: 'w', doc: { formDesc: '803', baseDesc: '7:Skyrim.esm', profileId: 44, worldOrCellDesc: '3c:Skyrim.esm',
    inv: { entries: [{ baseId: 'd1:Gone.esp', count: 1 }, { baseId: 'd3:Gone.esp', count: 5 }, { baseId: 'f:Skyrim.esm', count: 9 }] },
    equipmentDump: { inv: { entries: [{ baseId: 'd1:Gone.esp', count: 1 }, { baseId: 'd4:Gone.esp', count: 1 }] } } } }];
  const w = count(worn, gone);
  assert.equal(w.carried.length, 1);
  assert.equal(w.carried[0].kinds, 3);
  assert.equal(w.carried[0].items, 7);
  const lines = [];
  print(w, gone, s => lines.push(s));
  assert.ok(lines.includes('CARRIED 803 (profile 44): 3 kinds, 7 items from Gone.esp: 1 x d1:Gone.esp, 5 x d3:Gone.esp, 1 x d4:Gone.esp'), lines.join('\n'));
});

test('the survey distinguishes whole forms, people and start points', () => {
  const lines = [];
  print(r, gone, s => lines.push(s));
  assert.ok(lines.includes('SKIPPED WHOLE: 5 forms, 1 holding items'));
  assert.ok(lines.includes('PEOPLE: 2 affected, 1 moved, 1 needing a server start point'));
  assert.ok(!lines.some(l => /REFUSE|displayName/.test(l)));
});

test('each lost form and all its contents follow the first reason to skip it', () => {
  const first = 'a:Gone.esp', second = "b:JK's Town.esp";
  const inv = { entries: [{ baseId: second, count: 4 }, { baseId: 'f:Skyrim.esm', count: 5 }] };
  const rows = [
    { formDesc: first, baseDesc: second, templateChain: [second], inv },
    { formDesc: '20:Skyrim.esm', baseDesc: first, templateChain: [second], inv },
    { formDesc: '21:Skyrim.esm', templateChain: [first, first, second], worldOrCellDesc: second, inv },
    { formDesc: '22', worldOrCellDesc: first, spawnPoint_cellOrWorldDesc: second, inv },
  ];
  const c = count(rows.map(doc => ({ doc })), gone);
  assert.equal(c.skipped, 4);
  assert.equal(c.byPlugin.get('Gone.esp').BASE, 2);
  assert.equal(c.byPlugin.get('Gone.esp').HELD, 4);
  assert.equal(c.byPlugin.has(gone[1]), false);
  assert.deepEqual(c.held.map(x => x.items), [9, 9, 9, 9]);
  assert.deepEqual(c.carried, []);
});

test('a moved person can also need a start point, an NPC resets in place', () => {
  const place = { worldOrCellDesc: 'a:Gone.esp', spawnPoint_cellOrWorldDesc: "b:JK's Town.esp" };
  const c = count([
    { doc: { formDesc: '1', profileId: 0, ...place } },
    { doc: { formDesc: '2', profileId: -1, ...place, worldOrCellDesc: '3c:Skyrim.esm' } },
    { doc: { formDesc: '3', profileId: 3, ...place, baseDesc: '11:Gone.esp' } },
  ], gone);
  assert.equal(c.skipped, 1);
  assert.equal(c.resets, 1);
  assert.equal(c.people.length, 1);
  const lines = [];
  print(c, gone, s => lines.push(s));
  assert.ok(lines.includes('PEOPLE: 1 affected, 1 moved, 1 needing a server start point'));
  assert.ok(lines.includes('NONPLAYER RESPAWNS RESET IN PLACE: 1'));
});

test('worn stacks count once per base and carried lines separate plugins', () => {
  const one = { baseId: 'd1:Gone.esp', count: 1 };
  const c = count([{ doc: { formDesc: '1',
    inv: { entries: [one, { baseId: "d2:JK's Town.esp", count: 4 }] },
    equipmentDump: { inv: { entries: [one, one, one] } } } }], gone);
  assert.deepEqual(c.carried.map(x => [x.plugin, x.items, x.kinds]), [[gone[0], 3, 1], [gone[1], 4, 1]]);
  assert.equal(c.byPlugin.get(gone[0]).CARRIED, 1);
});

test('the command line reads a folder and the record, and writes nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-9569-world-'));
  try {
    const cf = path.join(dir, 'changeForms');
    fs.mkdirSync(cf);
    forms.forEach((f, i) => fs.writeFileSync(path.join(cf, i + '.json'), JSON.stringify(f.doc)));
    const rec = path.join(dir, 'collection.json');
    fs.writeFileSync(rec, JSON.stringify({ dropped: gone.map(n => ({ name: n, why: 'x' })) }));
    const before = fs.readdirSync(cf).sort();
    const run = () => execFileSync(process.execPath,
      [path.join(__dirname, '..', 'scripts', 'ops', 'CountWorldByPlugin.js'), cf, rec],
      { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
    assert.match(run(), /SKIPPED WHOLE: 5 forms, 1 holding items/);
    assert.deepEqual(fs.readdirSync(cf).sort(), before);
    assert.equal(readForms(cf).length, forms.length);
    const refused = e => e.status === 1 && /^STOP /.test(e.stdout) && !/private-marker/.test(e.stdout + e.stderr);
    for (const invalid of [{}, { dropped: [null] }, { dropped: [{}] }, { dropped: [{ name: '' }] }]) {
      fs.writeFileSync(rec, JSON.stringify(invalid));
      assert.throws(run, refused);
    }
    fs.writeFileSync(rec, JSON.stringify({ dropped: [] }));
    assert.match(run(), /SKIPPED WHOLE: 0 forms/);
    fs.writeFileSync(path.join(cf, 'private.json'), 'private-marker');
    assert.throws(run, refused);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the box step reads a copy into the checkout scratch folder, never the system temp folder, and deletes it, and is a verb', () => {
  const ps = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ops', 'Count-WorldByPlugin.ps1'), 'utf8');
  assert.match(ps, /Get-ScratchDir\.ps1/);
  assert.doesNotMatch(ps, /GetTempPath\(\)/);
  assert.match(ps, /live = \$true/);
  assert.match(ps, /finally \{[\s\S]*Remove-Item -LiteralPath \$dir -Recurse -Force/);
  const verbs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'gate', 'verbs.json'), 'utf8'));
  const v = (verbs.verbs || verbs)['Count-WorldByPlugin'];
  assert.equal(v.script, 'scripts/ops/Count-WorldByPlugin.ps1');
  assert.ok(!v.build);
  for (const f of ['records/collection.json', 'scripts/deploy/World.ps1', 'scripts/ops/CountWorldByPlugin.js', 'scripts/vps/world.js']) assert.ok(v.reads.includes(f), f);
});

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
