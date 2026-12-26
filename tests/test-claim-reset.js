'use strict';
// Local JSON fixtures only. No server, world, gate or private register is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { plan, apply, restore } = require('../scripts/ops/ClaimReset');
const DAY = 86400000, at = 30 * DAY;
const context = { id: 'fixture-reset', server: 'dev', source: '1'.repeat(40), at, lapseDays: 14 };
const copy = x => JSON.parse(JSON.stringify(x));
function fixture() {
  return {
    property: {
      claims: { house: { by: 12, name: 'Fixture', at: DAY, touched: 20 * DAY, locked: true,
        ground: { cell: 'field:Fixture.esp', pos: [1,2,3] },
        rent: { amount: 5, everyDays: 7, owed: 3, since: 15 * DAY }, master: { for: 12, no: 7 } } },
      storage: { '234:Fixture.esp': { by: 12, at: DAY, touched: DAY } },
      arrears: { house: [{ by: 12, name: 'Old name', owed: 4, at: DAY, future: 'keep' }] },
      masters: 7, futureDeedCounters: { house: 104 }, funds: { hold: 900 },
      dropbox: { items: [{ by: 12, amount: 2 }] }, debits: { pending: [1] },
      boards: { posts: [{ words: 'fixture' }] }, notices: [1], steps: { jailRule: 1 },
      word: { list: [{ holder: 12, kind: 'pick' }] }, unknown: { nested: ['preserve', null, true] }
    },
    farm: { at: DAY, claims: { '12': { by: 12, at: DAY, cell: 'field:Fixture.esp', x: 1, y: 2 } },
      seeded: { '12': DAY }, futureCounter: 52 }
  };
}
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}
const refuses = fn => assert.throws(fn, /claim reset/i);

test('plan ends building, standalone farm and storage claims while retaining unrelated fields', () => {
  const before = fixture(), frozen = copy(before), journal = plan(context, before);
  assert.deepEqual(before, frozen);
  assert.deepEqual(journal.after.property.claims, {});
  assert.deepEqual(journal.after.farm.claims, {});
  assert.deepEqual(journal.after.property.storage, {});
  assert.equal(journal.after.property.arrears.house[0].owed, 17);
  assert.equal(journal.after.property.arrears.house[0].name, 'Fixture');
  assert.equal(journal.after.property.arrears.house[0].future, 'keep');
  for (const key of Object.keys(before.property).filter(k => !['claims','arrears','storage'].includes(k)))
    assert.deepEqual(journal.after.property[key], before.property[key], key);
  for (const key of Object.keys(before.farm).filter(k => k !== 'claims'))
    assert.deepEqual(journal.after.farm[key], before.farm[key], key);
  assert.deepEqual(journal.counts, { properties: 1, farms: 1, storage: 1, rentClaims: 1 });
});
test('file reset previews without writes, backs up both registers, and cannot run twice', () => {
  const os = require('node:os');
  const { reset } = require('../scripts/ops/ResetClaimRegisters');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-claim-reset-'));
  try {
    const before = fixture();
    const property = path.join(root, 'property.json');
    const farm = path.join(root, 'farm-claims.json');
    const crops = path.join(root, 'world-crops.json');
    const originalProperty = JSON.stringify(before.property, null, 2) + '\r\n';
    const originalFarm = JSON.stringify(before.farm, null, 2) + '\r\n';
    fs.writeFileSync(property, originalProperty);
    fs.writeFileSync(farm, originalFarm);
    fs.writeFileSync(crops, 'fixture plants and container stock');
    assert.equal(reset(root, context, false).result, 'preview');
    assert.deepEqual(fs.readdirSync(root).sort(), ['farm-claims.json', 'property.json', 'world-crops.json']);
    const result = reset(root, context, true);
    const backup = path.join(root, result.recovery);
    assert.equal(result.result, 'applied');
    assert.equal(fs.readFileSync(path.join(backup, 'property.json'), 'utf8'), originalProperty);
    assert.equal(fs.readFileSync(path.join(backup, 'farm-claims.json'), 'utf8'), originalFarm);
    assert.deepEqual(JSON.parse(fs.readFileSync(property, 'utf8')), plan(context, before).after.property);
    assert.deepEqual(JSON.parse(fs.readFileSync(farm, 'utf8')), plan(context, before).after.farm);
    assert.equal(fs.readFileSync(crops, 'utf8'), 'fixture plants and container stock');
    assert.throws(() => reset(root, context, true), /EEXIST/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('absent registers count as unclaimed and stay absent during a reset', () => {
  const { reset } = require('../scripts/ops/ResetClaimRegisters');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'thornswood-claim-absent-'));
  try {
    const before = fixture();
    fs.writeFileSync(path.join(root, 'property.json'), JSON.stringify(before.property));
    const preview = reset(root, context, false);
    assert.equal(preview.properties, 1);
    assert.equal(preview.farms, 0);
    const result = reset(root, context, true);
    assert.equal(result.result, 'applied');
    assert.equal(fs.existsSync(path.join(root, 'farm-claims.json')), false);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'property.json'), 'utf8')).claims, {});
    const receipt = JSON.parse(fs.readFileSync(path.join(root, result.recovery, 'applied.json'), 'utf8'));
    assert.deepEqual(receipt.absent, ['farm-claims.json']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an interrupted second replacement restores the first register byte for byte', () => {
  const { reset } = require('../scripts/ops/ResetClaimRegisters');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'thornswood-claim-rollback-'));
  const replace = fs.renameSync;
  try {
    const property = path.join(root, 'property.json');
    const farm = path.join(root, 'farm-claims.json');
    const before = fixture();
    fs.writeFileSync(property, JSON.stringify(before.property, null, 2));
    fs.writeFileSync(farm, JSON.stringify(before.farm, null, 2));
    const propertyBytes = fs.readFileSync(property);
    const farmBytes = fs.readFileSync(farm);
    fs.renameSync = (from, to) => {
      if (from.endsWith('farm-claims.json.next')) throw new Error('fixture refused the second replace');
      return replace(from, to);
    };
    assert.throws(() => reset(root, context, true), /fixture refused/);
    assert.deepEqual(fs.readFileSync(property), propertyBytes);
    assert.deepEqual(fs.readFileSync(farm), farmBytes);
    assert.equal(fs.existsSync(path.join(root, 'claim-reset-' + context.id, 'applied.json')), false);
  } finally {
    fs.renameSync = replace;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('apply and restore validate their journals after JSON serialization and do not mutate callers', () => {
  const before = fixture(), journal = plan(context, before), saved = copy(journal);
  const applied = apply(copy(journal), context, before);
  assert.equal(applied.journal.phase, 'applied');
  assert.deepEqual(journal, saved);
  assert.deepEqual(before, fixture());
  const restored = restore(copy(applied.journal), context, copy(applied.state));
  assert.deepEqual(restored.state, before);
  assert.equal(restored.journal.phase, 'restored');
  refuses(() => apply(applied.journal, context, applied.state));
  refuses(() => restore(restored.journal, context, restored.state));
  refuses(() => restore(journal, context, journal.after));
});
test('apply refuses any input drift; restore refuses later claims or unrelated player writes', () => {
  const before = fixture(), journal = plan(context, before);
  const changed = copy(before); changed.property.funds.hold++;
  refuses(() => apply(journal, context, changed));
  const applied = apply(journal, context, before);
  for (const edit of [s => s.property.claims.new = { by: 99 }, s => s.farm.seeded['99'] = at,
    s => s.property.funds.hold++, s => s.property.futureDeedCounters.house++]) {
    const changedAfter = copy(applied.state); edit(changedAfter);
    refuses(() => restore(applied.journal, context, changedAfter));
  }
});
for (const key of ['id', 'server', 'source', 'at', 'lapseDays']) test('refuses wrong reset context: ' + key, () => {
  const changed = copy(context);
  changed[key] = key === 'server' ? 'main' : typeof context[key] === 'number' ? context[key]+1 : context[key]+'x';
  refuses(() => apply(plan(context, fixture()), changed, fixture()));
});
test('journal rejects damage, extra fields and a fabricated transformation', () => {
  const journal = plan(context, fixture());
  for (const edit of [j => j.after.property.funds.hold++, j => j.counts.farms++,
    j => j.before.property.masters++, j => j.extra = true, j => j.sha256 = '0'.repeat(64)]) {
    const damaged = copy(journal); edit(damaged);
    refuses(() => apply(damaged, context, fixture()));
  }
});
test('recomputing a damaged journal hash cannot authorize unrelated changes', () => {
  const journal = plan(context, fixture());
  journal.after.property.funds.hold = 0;
  delete journal.sha256;
  function canonical(x) {
    if (x === null || typeof x !== 'object') return JSON.stringify(x);
    if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
    return '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canonical(x[k])).join(',') + '}';
  }
  journal.sha256 = crypto.createHash('sha256').update(canonical(journal)).digest('hex');
  refuses(() => apply(journal, context, fixture()));
});
test('empty claim maps are a reversible no-op without manufacturing fields', () => {
  const before = { property: { claims: {}, future: 9 }, farm: { claims: {}, seeded: { 12: DAY } } };
  const journal = plan(context, before);
  assert.deepEqual(journal.after, before);
  assert.deepEqual(restore(apply(journal, context, before).journal, context, before).state, before);
});
test('new arrears retain other holders and use the fixed reset time; future schedules do not add periods', () => {
  const before = fixture();
  before.property.arrears.house[0].by = 99;
  before.property.claims.house.rent.since = at + DAY;
  const rows = plan(context, before).after.property.arrears.house;
  assert.equal(rows.length, 2); assert.equal(rows[0].by, 99);
  assert.deepEqual(rows[1], { by: 12, name: 'Fixture', owed: 3, at });
});
test('no-rent claims preserve missing arrears and do not create debt', () => {
  const before = fixture(); delete before.property.arrears; delete before.property.claims.house.rent;
  assert.equal(Object.hasOwn(plan(context, before).after.property, 'arrears'), false);
});
test('omitted legacy rent clocks match the real loader defaults without changing source documents', () => {
  const before = fixture(), c = before.property.claims.house;
  delete c.touched; delete c.name; delete c.rent.everyDays; delete c.rent.since; delete c.rent.owed;
  const after = plan(context, before).after;
  // at=day1; lapse at day15; two complete seven-day periods, plus four already owed.
  assert.equal(after.property.arrears.house[0].owed, 14);
  assert.equal(after.property.arrears.house[0].name, 'Old name');
});
test('invalid farm cells and legacy claim shape are refused instead of silently dropped', () => {
  for (const edit of [s => s.farm.claims['12'].cell = 4, s => delete s.farm.claims['12'].x,
    s => s.farm.claims['12'].by = 0, s => s.property.claims.house.by = 0,
    s => s.property.claims.house.rent.everyDays = -7, s => s.property.claims.house.rent.owed = -1,
    s => s.property.arrears.house.push(copy(s.property.arrears.house[0]))]) {
    const before = fixture(); edit(before); refuses(() => plan(context, before));
  }
});
test('unknown JSON keys including prototype-looking data are preserved without prototype mutation', () => {
  const before = fixture(); before.property.extra = JSON.parse('{"__proto__":{"polluted":true},"constructor":9}');
  const after = plan(context, before).after;
  assert.deepEqual(after.property.extra, before.property.extra);
  assert.equal({}.polluted, undefined);
});
test('rejects missing/ambiguous documents and non-JSON values before any result', () => {
  for (const edit of [s => delete s.property.claims, s => s.farm.claims = [],
    s => s.property.unknown.value = undefined, s => s.property.unknown.value = Infinity,
    s => s.property.unknown.value = 9007199254740992, s => s.property.self = s.property,
    s => s.property.unknown.value = Object.assign(new Array(1), { extra: 2 }),
    s => Object.defineProperty(s.property, 'secret', { enumerable: true, get() { throw Error('getter ran'); } })]) {
    const before = fixture(); edit(before); refuses(() => plan(context, before));
  }
});
test('metadata requires explicit channel, source, timestamp and lapse policy', () => {
  for (const edit of [c => c.server = 'live', c => c.source = 'main', c => c.at = 0,
    c => c.lapseDays = -1, c => delete c.id, c => c.id = 123, c => c.extra = 'not reviewed']) {
    const changed = copy(context); edit(changed); refuses(() => plan(changed, fixture()));
  }
});

// Independent oracle: execute the real rent/debt functions, rather than checking a second guessed formula.
const source = fs.readFileSync(path.join(__dirname, '../game/gamemode/property.ts'), 'utf8');
function realFunction(name) {
  const start = source.indexOf('  function ' + name + '(');
  assert.ok(start >= 0);
  const end = source.indexOf('\n  }', start);
  assert.ok(end > start);
  return source.slice(start, end + 4);
}
test('rent migration matches current real-source keepOwed at boundaries, lapse, defaults and disabled lapse', () => {
  let cases = 0;
  for (const lapseDays of [0,14]) for (const offset of [-1,0,1,7*DAY,14*DAY,40*DAY])
    for (const existing of [false,true]) for (const elapsedAfterLapse of [0,20*DAY]) {
      const request = { ...context, at: 100*DAY, lapseDays }, before = fixture();
      const c = before.property.claims.house;
      c.at = DAY; c.touched = request.at - 14*DAY - elapsedAfterLapse;
      c.rent.since = request.at - 7*DAY - offset;
      if (!existing) before.property.arrears = {};
      const sandbox = { arrears: copy(before.property.arrears), lapseDays: () => lapseDays, Date: { now: () => request.at } };
      vm.createContext(sandbox);
      vm.runInContext(['arrearsRow','arrearsAdd','countRent','lapsesAt','keepOwed'].map(realFunction).join('\n'), sandbox);
      sandbox.keepOwed('house', copy(c), request.at);
      assert.deepEqual(plan(request, before).after.property.arrears, copy(sandbox.arrears)); cases++;
    }
  assert.equal(cases, 48);
});
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
