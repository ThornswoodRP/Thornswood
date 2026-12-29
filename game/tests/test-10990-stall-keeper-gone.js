// test-10990-stall-keeper-gone.js
//
// #10990. A stall sale goes on while its keeper is away, and its price is
// owed to the keeper only once the buyer's pack is saved. When the keeper's
// character was released (deleted, reset or wiped) in between, the release
// dropped what was already owed to them but the sale, landing afterwards,
// owed its price to the gone character anyway: a row nothing could pay or
// take off. Now a sale or a take back on its way when its keeper goes says
// so, and lands owing nothing to them, with goods put back to the box under
// no name when the person was deleted.
//
// The real property and market stalls blocks of game/gamemode.js run over a
// pretend engine whose pack saves can be held back; the content tables are
// put in by hand, so this needs no content build. The book is driven
// directly for the rest.
//
// Read only (a folder of its own under the temp folder, removed at the end).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const standInEngine = require(path.join(ROOT, 'tests/stand-in-engine'));
const stackMark = require(path.join(ROOT, 'tests/fixtures/stack-mark'));
const gm = fs.readFileSync(path.join(ROOT, 'game/gamemode.js'), 'utf8').split('\r').join('');
function slice(a, b) { const i = gm.indexOf(a); const j = gm.indexOf(b, i); return gm.slice(i, j + b.length); }
const propBlock = slice('// ==== thornswood property ====', '// ==== end thornswood property ====').replace(/\btable\('[A-Z_0-9]+'\)/g, '{}');
const TABLE = [{ id: 'whiterun-1', hold: 'whiterun', place: 'Whiterun market', world: '3c:Skyrim.esm', pos: [0, 0, 0], reach: 200 }];
const stallBlock = slice('// ==== thornswood market stalls ====', '// ==== end thornswood market stalls ====')
  .replace("table('MARKET_STALL_TABLE')", JSON.stringify(TABLE));
const GOLD = 0xF;
const clock = { t: Date.UTC(2026, 11, 20, 18, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }
const ALICE = { a: 0xff000303, pid: 303, name: 'Alice' }, BOB = { a: 0xff000404, pid: 404, name: 'Bob' }, STEWARD = { a: 0xff000606, pid: 606, name: 'Proventus' };
const PEOPLE = [ALICE, BOB, STEWARD];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10990-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: { 'steward:whiterun': { 'p:606': { pid: 606, name: 'Proventus' } } } }));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({ claims: {}, boards: {}, funds: {}, notices: {} }));
function inDir(f) { const w = process.cwd(); process.chdir(dir); try { return f(); } finally { process.chdir(w); } }
const refs = {};
PEOPLE.forEach(function (p) { refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: '3c:Skyrim.esm', pos: [50, 0, 0], inventory: { entries: [{ baseId: GOLD, count: 100 }] } }; });
refs[ALICE.a].inventory.entries.push({ baseId: 0x20000, count: 3 });
const shown = {}, logs = [];
// Engine state the pretend engine keeps: live and saved receipts and markers.
const live = new Map(), saved = new Map(), markers = new Map(), savedMarkers = new Map(), savedInv = new Map();
const held = new Set();
function save(id) { live.has(id) && saved.set(id, live.get(id)); savedMarkers.set(id, markers.get(id) ?? null); savedInv.set(id, JSON.parse(JSON.stringify(refs[id].inventory))); }
function engine() {
  const mp = standInEngine({
    ...require(path.join(ROOT, 'tests/fixtures/pack-ids-engine')),
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return PEOPLE.map(p => p.a); }
      if (/^thornswood[A-Za-z]+Debit$/.test(key)) { return markers.get(id + ':' + key) ?? null; }
      if (!refs[id]) { throw new Error('no reference ' + id); }
      const v = refs[id][key]; return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set: function (id, key, v) { if (key === 'thornswoodStallView' || key === 'thornswoodBoxView') { shown[id] = JSON.parse(JSON.stringify(v)); return; } refs[id][key] = JSON.parse(JSON.stringify(v)); },
    getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
    getIdFromDesc: function (d) { return parseInt(String(d).split(':')[0], 16); },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; },
    getNpcAIState: function (id) { const pid = refs[id] && refs[id].profileId; return pid > 0 ? { isHuman: true, profileId: pid, lifeGeneration: 0 } : null; },
    getActorRuntimeIdentity: function () { return '123'; },
    getInventoryReceipt: function (id) { return live.get(id >>> 0) || 'null'; },
    getSavedInventoryReceipt: function (id) { return saved.get(id >>> 0) || 'null'; },
    writeFileWhole: function (p, c) { fs.writeFileSync(p + '.tmp', c); fs.renameSync(p + '.tmp', p); },
    compareAndSetInventoryAndProperty: function (id, expected, receipt, next, sequence, profile, property) {
      id = id >>> 0;
      if ((markers.get(id + ':' + property.name) ?? null) !== property.expected) { return false; }
      const now = refs[id].inventory;
      if ((live.get(id) || 'null') !== receipt || JSON.stringify(now.entries || []) !== JSON.stringify(expected.entries)) { return false; }
      refs[id].inventory = { entries: JSON.parse(JSON.stringify(next.entries)) };
      live.set(id, JSON.stringify({ actor: id.toString(16) + ':Skyrim.esm', profile: profile, sequence: sequence }));
      markers.set(id + ':' + property.name, property.replacement);
      if (!held.has(id)) { save(id); }
      return true;
    }
  });
  mp.admitPackDebit = function (actor, change) { return change({ desc: mp.getDescFromId(actor), profileId: refs[actor].profileId }, function () { return true; }); };
  return mp;
}
PEOPLE.forEach(p => save(p.a));
let ticks = [];
let releaseStalls = null;
function world() {
  const mp = engine();
  const box = {
    console: { log: function () { } }, require: require, mp: mp, Date: FakeDate,
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, WAY_OUT: {}, BENCH_BY_BASE: {}, ITEM_NAMES: {}, ADMIN_ITEMS: {},
    idOf: function (d) { const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(String(d || '')); return m ? parseInt(m[1], 16) : 0; },
    questItemBlocked: function () { return false; }, notify: function () { }, say: function () { },
    guard: function (n, f) { return f; }, setInterval: function (f) { ticks.push(f); return ticks.length; }, clearInterval: function () { },
    log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
    __thornswoodOffices: function (pid) { return { jarl: [], court: [], steward: pid === 606 ? ['whiterun'] : [], guard: [] }; },
    __thornswoodCharacter: { stateOf: function () { return {}; }, writeState: function () { } },
    __thornswoodIsStaff: function () { return false; },
    __thornswoodStaff: { find: function (name) { const p = PEOPLE.find(x => x.name === name); return p ? { actorId: p.a, pid: p.pid } : null; }, unproven: function () { return ''; }, record: function () { } },
    __thornswoodToProfile: function () { }, __thornswoodSayLine: function () { }
  };
  box.__thornswoodRelease = function (part, f) { if (part === 'stalls') { releaseStalls = f; } };
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: mp.admitPackDebit };
  box.globalThis = box;
  ticks = [];
  inDir(function () {
    vm.runInNewContext(require(path.join(ROOT, 'tests/fixtures/form-desc-helpers')) + propBlock, box, { filename: 'property' });
    vm.runInNewContext(stallBlock, box, { filename: 'stalls' });
  });
  return box;
}
fs.writeFileSync(path.join(dir, 'private', 'market-stalls.json'), JSON.stringify({ version: 1, state: { next: 1, out: [], stalls: { 'whiterun-1': { keeper: { actor: ALICE.a, profile: ALICE.pid }, hold: 'whiterun', since: clock.t, last: clock.t, lines: [], due: clock.t + 7 * 86400000, givenBy: 'Proventus', activity: [] } } } }));

let W = world();
function stall(p, args) { let line = ''; inDir(function () { line = W.__thornswoodStalls.command(['/stall'].concat(args), p.a, p.pid, '/stall ' + args.join(' ')); }); return { view: shown[p.a], line: line }; }
function tick() { inDir(function () { ticks.forEach(f => f()); }); }
function w(id) { return encodeURIComponent(id.toString(16) + ':Skyrim.esm'); }
function book() { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'market-stalls.json'), 'utf8')).state; }
stall(ALICE, ['open', 'whiterun-1']);
stall(ALICE, ['lay', w(0x20000), stackMark({ baseId: 0x20000 }), '3', 'gold', '5']);
const line = book().stalls['whiterun-1'].lines[0];
// Alice walks off (sales go on while the keeper is away, #3160 round seven).
refs[ALICE.a].pos = [9999, 0, 0];
// Bob buys one; his pack's save has not come in yet.
held.add(BOB.a);
stall(BOB, ['open', 'whiterun-1']); stall(BOB, ['buy', String(line.n), '1', 'g5']);
let pass = 0, fail = 0;
function yes(what, cond) { if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const pending = book().debits;
yes('K1 Bob\'s sale waits on his pack save', pending.length === 1 && pending[0].kind === 'buy' && book().owed.length === 0);
// Alice is deleted (Delete-Person.ps1; the list is taken while the server runs, #9567).
const PEOPLE_LEFT = PEOPLE.filter(p => p !== ALICE); PEOPLE.length = 0; PEOPLE_LEFT.forEach(p => PEOPLE.push(p));
let rel; inDir(function () { rel = releaseStalls({ actor: a => (a >>> 0) === ALICE.a, profile: p => p === ALICE.pid }); });
yes('K2 the release ends her stall and marks the sale on its way as hers gone (' + JSON.stringify(rel && rel.counts) + ')',
    !!rel && rel.saved === true && Object.keys(book().stalls).length === 0 && book().debits[0].data.keeperGone === 'person');
// Bob's save comes in and the sale lands.
save(BOB.a); held.delete(BOB.a); tick(); tick();
const last = book();
yes('K3 once Bob\'s pack is saved the sale is done and nothing is owed to the deleted character',
    last.debits.length === 0 && last.owed.filter(o => o.to.profile === ALICE.pid).length === 0 && last.owed.length === 0);
yes('K4 and Bob has what he bought, the 5 gold gone from his pack',
    refs[BOB.a].inventory.entries.some(e => e.baseId === 0x20000 && e.count === 1) &&
    refs[BOB.a].inventory.entries.some(e => e.baseId === GOLD && e.count === 95));
fs.rmSync(dir, { recursive: true, force: true });

// The book: which goes, and where goods put back go.
const BOOK = require(path.join(ROOT, 'game', 'market-stalls.js'));
const T = BOOK.checkTable(TABLE);
const KEEPER = { actor: ALICE.a, profile: ALICE.pid };
function withSale() {
  const s = BOOK.emptyState();
  BOOK.claim(s, T['whiterun-1'], KEEPER, 1000, '');
  BOOK.lay(s, 'whiterun-1', KEEPER, { baseId: 0x20000, count: 2 }, { gold: 5 });
  const off = BOOK.sell(s, 'whiterun-1', s.stalls['whiterun-1'].lines[0].n, 1, 'g5');
  s.debits.push({ kind: 'buy', marker: 'm1', human: { actor: BOB.a, profile: BOB.pid },
                  data: { id: 'whiterun-1', hold: 'whiterun', keeper: KEEPER, count: 1, line: off.line }, taken: [] });
  s.debits.push({ kind: 'back', marker: 'm2', human: { actor: ALICE.a, profile: ALICE.pid },
                  data: { id: 'whiterun-1', hold: 'whiterun', keeper: KEEPER, count: 1, line: off.line }, taken: [] });
  return s;
}
let s = withSale();
BOOK.release(s, { actor: a => a === ALICE.a, profile: function () { return false; } });
yes('B1 only the character gone: the sale and the take back on their way say the character went',
    s.debits.every(d => d.data.keeperGone === 'character'));
s = withSale();
BOOK.release(s, { actor: function () { return false; }, profile: p => p === ALICE.pid });
yes('B2 the person deleted: they say the person went', s.debits.every(d => d.data.keeperGone === 'person'));
BOOK.returnToStall(s, 'whiterun-1', 'whiterun', null, s.debits[0].data.line, 1);
const put = s.out[s.out.length - 1];
yes('B3 goods put back for nobody go to the hold\'s box under no name, as the release leaves the rest',
    !!put && put.of === null && put.hold === 'whiterun' && s.out.every(x => x.of === null));
s = withSale();
s.debits[0].data.keeper = { actor: 0xff000999, profile: 999 };
BOOK.release(s, { actor: a => a === ALICE.a, profile: p => p === ALICE.pid });
yes('B4 a sale on its way for somebody else\'s stall is left as it is', !s.debits[0].data.keeperGone);

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
