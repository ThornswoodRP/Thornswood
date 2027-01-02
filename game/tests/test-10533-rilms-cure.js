'use strict';
// A disposable BOOK and SPEL, two character records, and the real cast handler.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let passed = 0, failed = 0;
function test(name, run) {
  try {
    run();
    passed++;
    console.log('PASS  ' + name);
  } catch (err) {
    failed++;
    console.error('FAIL  ' + name, err);
  }
}
const standInEngine = require('../../tests/stand-in-engine');
const gm = fs.readFileSync(path.join(__dirname, '../gamemode.js'), 'utf8');
const ODIN = 'Odin - Skyrim Magic Overhaul.esp';
const TOME = `261206:${ODIN}`;
const SPELL = `123456:${ODIN}`; // Fixture ID, read through the tome, not a release ID.
const OTHER = `123457:${ODIN}`;
const CASTER = 0xff000100, NEARBY = 0xff000101;
const MIN = 60000;

function rig() {
  let now = 1700000000000;
  let writes = 0;
  const notices = [], redraws = [];
  const props = new Map();
  const ids = new Map([[TOME, 0x21261206]]);
  const book = { record: { type: 'BOOK', fields: [{ type: 'DATA', data: [4, 0, 0, 0, 0x56, 0x34, 0x12, 0] }] },
    toGlobalRecordId: local => local + 0x21000000 };
  const mp = standInEngine({
    makeProperty() {},
    getIdFromDesc: desc => ids.get(desc) || 0,
    getDescFromId: id => id === 0x21123456 ? SPELL : '',
    lookupEspmRecordById: id => id === ids.get(TOME) ? book : id === 0x21123456 ? { record: { type: 'SPEL' } } : null,
    get(id, key) {
      if (key === 'profileId') { return id === CASTER ? 100 : id === NEARBY ? 101 : 0; }
      return props.get(id)?.[key];
    },
    set(id, key, value) {
      const row = props.get(id) || {};
      row[key] = structuredClone(value);
      props.set(id, row);
      writes++;
    }
  });
  const box = vm.createContext({ mp, Date: { now: () => now }, console: { log() {} },
    guard: (_name, fn) => fn, notify: (id, line) => notices.push([id, line]), say() {},
    idOf: mp.getIdFromDesc, setInterval: () => 0, clearInterval() {}, BENCH_BY_BASE: {},
    __thornswoodCharacter: { stateOf: () => ({}), writeState: id => redraws.push(id) }
  });
  for (const block of ['spell tomes', 'injury and disease']) {
    const begin = gm.indexOf(`// ==== thornswood ${block} ====`);
    const end = gm.indexOf(`// ==== end thornswood ${block} ====`, begin);
    assert.ok(begin >= 0 && end > begin, block);
    vm.runInContext(gm.slice(begin, end), box);
  }
  const H = box.__thornswoodHurt;
  function seed(id, diseases) {
    const rec = H.read(id);
    rec.ills = diseases.map(([k, age]) => ({ k, at: now - age * MIN }));
    H.write(id, rec);
  }
  return { H, seed, notices, redraws, writes: () => writes, advance: mins => { now += mins * MIN; },
    step(id) { const rec = H.read(id); H.step(id, rec, now); H.write(id, rec); },
    cast(desc) { mp['onPapyrusEvent:OnSpellCast'](CASTER, { desc }); },
    ills: id => Array.from(H.read(id).ills, ill => ill.k) };
}

test('Rilm cures active and incubating disease only on the caster', () => {
  const w = rig();
  w.seed(CASTER, [['fever', 35], ['fouled', 2]]);
  w.seed(NEARBY, [['food', 12]]);
  const otherBefore = JSON.stringify(w.H.read(NEARBY));
  const before = w.writes();
  w.cast(OTHER);
  w.cast(TOME);
  assert.equal(w.writes(), before, 'not a spell taught by that tome');
  w.cast(SPELL);
  assert.deepEqual(w.ills(CASTER), []);
  assert.equal(JSON.stringify(w.H.read(NEARBY)), otherBefore);
  assert.deepEqual(w.redraws, [CASTER]);
  assert.equal(w.notices.length, 1);
  const after = w.writes();
  w.cast(SPELL);
  assert.equal(w.writes(), after, 'no further effect when already well');
  w.advance(40);
  assert.deepEqual(w.ills(CASTER), [], 'the cured disease does not return');
  w.step(NEARBY);
  assert.deepEqual(w.ills(NEARBY), [], 'the nearby disease ran out on its own');
  w.seed(CASTER, [['fouled', 0]]);
  assert.deepEqual(w.ills(CASTER), ['fouled'], 'no lingering immunity');
});

test('an already expired disease does not count as a cure', () => {
  const w = rig();
  w.seed(CASTER, [['food', 12]]);
  w.advance(40);
  const before = w.writes();
  w.cast(SPELL);
  assert.equal(w.writes(), before);
  assert.deepEqual(w.notices, []);
  w.step(CASTER);
  assert.deepEqual(w.ills(CASTER), []);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) { process.exitCode = 1; }
