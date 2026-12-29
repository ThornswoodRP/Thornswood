'use strict';
/*
  test-5908-stalls-pack-first.js

      node tests/test-5908-stalls-pack-first.js

  #5908: a market stall's lay-out and a sale paid at a stall took out of a
  pack with a plain inventory write and wrote the stall book at once. The
  book is written straight away and the pack is saved with the character
  later, so a server that stopped between the two came back with the goods
  in the pack as it was saved and on the stall too, or with a sale's price
  in the buyer's saved pack and in the keeper's.

  The real property and market stalls blocks of game/gamemode.js run here
  over a pretend engine that keeps each character's pack twice, as the
  engine does: the live pack and the pack as it was last saved, each with
  its receipt (the shape of tests/test-4901-pack-first.js). A save copies
  the live pack to the saved one; a restart throws the live packs away for
  the saved ones and starts the blocks again over the registers on disk.

  For a lay-out and for a sale, with the pack's save held back:
    1 a restart before the pack is saved finds the goods and the price in
      exactly one place each, where they were;
    2 a restart after it is saved finds them in exactly one place each,
      where the move put them, once;
    3 with no restart, the move lands once the pack is saved, and only once,
      and every pack write carries a receipt.

  Read only, apart from its own temp folders, which it removes.
*/
const stackMark = require('./fixtures/stack-mark');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const REPO_DIR = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const { joined } = require('./gamemode-tables.js');
const gm = joined(fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join(''));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const temps = [];
function done() {
  temps.forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { console.log('      could not remove ' + d + ': ' + e.message); } });
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(text, start, end) {
  const a = text.indexOf(start);
  if (a < 0) { return null; }
  const b = text.indexOf(end, a + start.length);
  return b < 0 ? null : text.slice(a, b + end.length);
}
const copy = function (v) { return JSON.parse(JSON.stringify(v)); };

const P = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
let S = slice(gm, '// ==== thornswood market stalls ====', '// ==== end thornswood market stalls ====');
yes('0 the property and market stalls blocks are in the gamemode', !!P && !!S);
if (!P || !S) { done(); return; }
const TABLE = [{ id: 'whiterun-1', hold: 'whiterun', place: 'Whiterun market', world: '3c:Skyrim.esm', pos: [0, 0, 0], reach: 200 }];
S = S.replace(/^var MARKET_STALL_TABLE = .*;$/m, function () { return 'var MARKET_STALL_TABLE = ' + JSON.stringify(TABLE) + ';'; });

const GOLD = 0xF;
const SWORD = 0x12eb7;
const ALICE = { a: 0xff000303, pid: 303, name: 'Alice' };   // keeps the stall
const BOB = { a: 0xff000404, pid: 404, name: 'Bob' };       // buys
const STEWARD = { a: 0xff000505, pid: 505, name: 'Steward' };
const PEOPLE = [ALICE, BOB, STEWARD];

// ------------------------------------------------------------ the engine
function engine() {
  const e = { people: {}, writes: {}, plain: 0 };
  PEOPLE.forEach(function (p) {
    const entries = [{ baseId: GOLD, count: 100 }];
    if (p === ALICE) { entries.push({ baseId: SWORD, count: 3 }); }
    e.people[p.a] = { who: p, live: { inv: { entries: entries }, receipt: 'null', properties: {} }, saved: null };
    e.people[p.a].saved = copy(e.people[p.a].live);
    e.writes[p.a] = 0;
  });
  e.savePack = function (a) { e.people[a].saved = copy(e.people[a].live); };
  e.restart = function () { Object.keys(e.people).forEach(function (a) { e.people[a].live = copy(e.people[a].saved); }); };
  e.count = function (p, base, which) {
    return (e.people[p.a][which || 'live'].inv.entries || []).reduce(function (s, x) { return s + (x.baseId === base ? x.count : 0); }, 0);
  };
  return e;
}
function mpOf(e) {
  const where = { worldOrCellDesc: '3c:Skyrim.esm', pos: [50, 0, 0] };
  return standInEngine({
    // The engine's pack entry converter (#6245): this fake keeps no load order.
    ...require('./fixtures/pack-ids-engine'),
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return PEOPLE.map(function (p) { return p.a; }); }
      const p = e.people[id];
      if (!p) { throw new Error('no reference ' + id); }
      if (key === 'inventory') { return copy(p.live.inv); }
      if (key === 'profileId') { return p.who.pid; }
      if (key === 'appearance') { return { name: p.who.name }; }
      if (key in p.live.properties) { return copy(p.live.properties[key]); }
      const v = where[key];
      return (v && typeof v === 'object') ? copy(v) : v;
    },
    set: function (id, key, v) {
      if (key === 'inventory' && e.people[id]) { e.people[id].live.inv = copy(v); e.plain++; }
    },
    // People are made by the server; the things in a pack are Skyrim.esm's (#6245).
    getDescFromId: function (id) { return (id >>> 0).toString(16) + (e.people[id >>> 0] ? '' : ':Skyrim.esm'); },
    getIdFromDesc: function (desc) {
      const d = String(desc), n = parseInt(d.split(':')[0], 16) >>> 0;
      return d.indexOf(':') >= 0 ? n : (e.people[n] ? n : 0);
    },
    getNpcAIState: function (id) { return e.people[id] ? { isHuman: true, profileId: e.people[id].who.pid, lifeGeneration: 0, isDead: false } : null; },
    getActorRuntimeIdentity: function () { return '123'; },
    getInventoryReceipt: function (id) { return e.people[id].live.receipt; },
    getSavedInventoryReceipt: function (id) { return e.people[id].saved.receipt; },
    compareAndSetInventory: function (id, expected, receipt, next, sequence, profile) {
      const p = e.people[id];
      if (!p || p.live.receipt !== receipt || JSON.stringify(p.live.inv) !== JSON.stringify(expected)) { return false; }
      const was = receipt === 'null' ? 0 : JSON.parse(receipt).sequence;
      if (!(sequence > was)) { throw new Error('Inventory receipt sequence must advance'); }
      p.live.inv = copy(next);
      p.live.receipt = JSON.stringify({ actor: (id >>> 0).toString(16), profile: profile, sequence: sequence });
      e.writes[id]++;
      return true;
    },
    compareAndSetInventoryAndProperty: function (id, expected, receipt, next, sequence, profile, property) {
      const live = e.people[id].live;
      if ((live.properties[property.name] ?? null) !== property.expected) { return false; }
      const changed = this.compareAndSetInventory(id, expected, receipt, next, sequence, profile);
      if (changed) { live.properties[property.name] = property.replacement; }
      return changed;
    },
    writeFileWhole: function (file, text) {
      if(e.refuseBook && path.basename(file)==='market-stalls.json'){e.refuseBook=false;throw Error('stall register save refused');}
      fs.writeFileSync(file + '.tmp', text);
      fs.renameSync(file + '.tmp', file);
    },
    getNeighborsByPosition: function () { return []; },
    lookupEspmRecordById: function () { return null; }
  });
}

const clock = { t: Date.UTC(2026, 10, 29, 18, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }
function folder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5908-'));
  temps.push(dir);
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
  fs.mkdirSync(path.join(dir, 'private'));
  fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: { 'steward:whiterun': { ['p:' + STEWARD.pid]: { pid: STEWARD.pid, name: STEWARD.name, at: clock.t } } } }));
  fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({ claims: {}, boards: {}, funds: {}, notices: {} }));
  return dir;
}
function inDir(dir, f) { const was = process.cwd(); process.chdir(dir); try { return f(); } finally { process.chdir(was); } }

/* Both blocks, started over the registers in dir: { stalls, tick } */
function boot(dir, e) {
  const ticks = [];
  const box = {
    console: { log: function () { } }, require: require, mp: mpOf(e), Date: FakeDate,
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, WAY_OUT: {}, BENCH_BY_BASE: {},
    ITEM_NAMES: { 'iron sword': ['Iron Sword', '12eb7:Skyrim.esm'] },
    ADMIN_ITEMS: { 'gold': ['Gold', 'f:Skyrim.esm'] },
    idOf: function (d) { const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(String(d || '')); return m ? parseInt(m[1], 16) : 0; },
    questItemBlocked: function () { return false; },
    notify: function () { }, say: function () { },
    guard: function (n, f) { return f; },
    setInterval: function (f) { ticks.push(f); return ticks.length; }, clearInterval: function () { },
    log: function () { },
    __thornswoodOffices: function (pid) { return { jarl: [], court: [], steward: Number(pid) === STEWARD.pid ? ['whiterun'] : [], guard: [] }; },
    // Everybody here stands at the one stall.
    __thornswoodSocial: { nameSeenBy: function () { return 'Stranger'; }, together: function () { return true; } },
    __thornswoodStaff: { find: function (name) { const person = PEOPLE.find(p => p.name.toLowerCase() === String(name).toLowerCase()); return person && { actorId: person.a, pid: person.pid }; } },
    __thornswoodCharacter: { stateOf: function () { return { v: 1 }; }, writeState: function () { } },
    __thornswoodIsStaff: function () { return false; },
    __thornswoodToProfile: function () { }
  };
  box.__thornswoodMerchantTrade = {
    withQuestInventoryMutation: function (actor, change) {
      const ai = box.mp.getNpcAIState(actor);
      return change({ desc: box.mp.getDescFromId(actor), profileId: ai.profileId }, function () { return true; });
    }
  };
  box.globalThis = box;
  inDir(dir, function () {
    vm.runInNewContext(require('./fixtures/form-desc-helpers') + P, box, { filename: 'gamemode.js property' });
    vm.runInNewContext(S, box, { filename: 'gamemode.js market stalls' });
  });
  if (!box.__thornswoodStalls) { throw new Error('the market stalls block did not start'); }
  return {
    stall: function (p, args) {
      inDir(dir, function () { box.__thornswoodStalls.command(['/stall'].concat(args), p.a, p.pid, '/stall ' + args.join(' ')); });
    },
    sales:function(p) { return box.__thornswoodStalls.salesOf(p.a); },
    tick: function () { inDir(dir, function () { ticks.forEach(function (f) { f(); }); }); }
  };
}
function book(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'market-stalls.json'), 'utf8')).state; }
  catch (e) { return { stalls: {}, debits: [], owed: [] }; }
}
function onStall(dir) {
  const r = book(dir).stalls['whiterun-1'];
  return r ? r.lines.reduce(function (s, l) { return s + (l.entry.baseId === SWORD ? l.count : 0); }, 0) : 0;
}
function owedTo(dir, p) {
  return (book(dir).owed || []).filter(function (o) { return o.to.profile === p.pid; })
    .reduce(function (s, o) { return s + o.entries.reduce(function (t, x) { return t + (x.baseId === GOLD ? x.count : 0); }, 0); }, 0);
}
function claimed(dir, e) {
  const W = boot(dir, e);
  W.stall(STEWARD, ['open', 'whiterun-1']);
  W.stall(STEWARD, ['give', ALICE.name]);
  W.stall(ALICE, ['open', 'whiterun-1']);
  return W;
}
// The item a page sends back is its word by plugin (#6245).
const LAY = ['lay', encodeURIComponent(SWORD.toString(16) + ':Skyrim.esm'), stackMark({ baseId: SWORD }), '2', 'gold', '30'];

// ------------------------------------------------------------- a lay-out
{
  const dir = folder(), e = engine();
  const W = claimed(dir, e);
  W.stall(ALICE, LAY);
  const moved = e.count(ALICE, SWORD) === 1 && onStall(dir) === 0;
  e.restart();
  const W2 = boot(dir, e);
  W2.tick();
  yes('1 a lay-out: it leaves the live pack and is not on the stall before the pack is saved', moved);
  yes('1 a lay-out: a restart before the pack is saved finds the swords in the pack and none on the stall (pack ' +
      e.count(ALICE, SWORD) + ' of 3, stall ' + onStall(dir) + ')', e.count(ALICE, SWORD) === 3 && onStall(dir) === 0 && book(dir).debits.length === 0);
}
{
  const dir = folder(), e = engine();
  const W = claimed(dir, e);
  W.stall(ALICE, LAY);
  e.savePack(ALICE.a);
  e.restart();
  const W2 = boot(dir, e);
  W2.tick();
  W2.tick();
  const W3 = boot(dir, e);
  W3.tick();
  yes('2 a lay-out: a restart after the pack is saved finds the swords on the stall, once, and out of the pack (pack ' +
      e.count(ALICE, SWORD) + ' of 3, stall ' + onStall(dir) + ')', e.count(ALICE, SWORD) === 1 && onStall(dir) === 2 && book(dir).debits.length === 0);
}
{
  const dir = folder(), e = engine();
  const W = claimed(dir, e);
  W.stall(ALICE, LAY);
  W.tick();
  const before = onStall(dir);
  e.savePack(ALICE.a);
  W.tick();
  W.tick();
  yes('3 a lay-out: it is on the stall only once the pack is saved, and then once (' + before + ' before, ' + onStall(dir) + ' after)',
      before === 0 && onStall(dir) === 2 && e.count(ALICE, SWORD) === 1);
  yes('3 a lay-out: the pack was written once, with a receipt, never a plain write', e.writes[ALICE.a] === 1 && e.plain === 0);
}

// ------------------------------------------------------------------ a sale
/* A stall with two swords on it at 30 gold, landed and saved, and the line's number. */
function stocked(dir, e) {
  const W = claimed(dir, e);
  W.stall(ALICE, LAY);
  e.savePack(ALICE.a);
  W.tick();
  W.stall(BOB, ['open', 'whiterun-1']);
  return { W: W, line: String(book(dir).stalls['whiterun-1'].lines[0].n) };
}
function gold(e, p) { return e.count(p, GOLD); }
{
  const dir = folder(), e = engine();
  const s = stocked(dir, e);
  s.W.stall(BOB, ['buy', s.line, '1', 'g30']);
  const reserved = onStall(dir) === 1 && gold(e, BOB) === 70 && e.count(BOB, SWORD) === 1 && gold(e, ALICE) === 100 && owedTo(dir, ALICE) === 0;
  yes('4 an unsaved sale has no character sale record',s.W.sales(ALICE).sold===0);
  e.restart();
  const W2 = boot(dir, e);
  W2.tick();
  W2.tick();
  yes('4 a sale: before the buyer\'s pack is saved the sword is off the stall, and the price is nobody\'s yet', reserved);
  yes('4 a sale: a restart before the buyer\'s pack is saved finds the gold with him and the sword back on the stall (Bob ' +
      gold(e, BOB) + ' gold ' + e.count(BOB, SWORD) + ' sword, Alice ' + gold(e, ALICE) + ' and ' + owedTo(dir, ALICE) + ' owed, stall ' + onStall(dir) + ')',
      gold(e, BOB) === 100 && e.count(BOB, SWORD) === 0 && gold(e, ALICE) === 100 && owedTo(dir, ALICE) === 0 && onStall(dir) === 2 &&
      book(dir).debits.length === 0);
  yes('4 a refused purchase never appears in either character record',W2.sales(ALICE).sold===0&&W2.sales(BOB).sold===0);
}
{
  const dir = folder(), e = engine();
  const s = stocked(dir, e);
  s.W.stall(BOB, ['buy', s.line, '1', 'g30']);
  e.savePack(BOB.a);
  e.restart();
  const W2 = boot(dir, e);
  W2.tick();
  const owedThen = owedTo(dir, ALICE);
  yes('5 a saved buyer records the absent keeper sale once and never assigns it to the buyer',W2.sales(ALICE).sold===1&&W2.sales(ALICE).gold===30&&W2.sales(BOB).sold===0);
  // Her pack is paid on a tick and that write is not saved: a second restart keeps it owed, never paid twice.
  e.restart();
  const W3 = boot(dir, e);
  W3.tick();
  e.savePack(ALICE.a);
  W3.tick();
  W3.tick();
  const W4 = boot(dir, e);
  W4.tick();
  yes('5 a sale: a restart after the buyer\'s pack is saved finds the sword with him and the price owed to her (' + owedThen + ' owed)',
      owedThen === 30 && e.count(BOB, SWORD) === 1 && gold(e, BOB) === 70);
  yes('5 a sale: across a second restart before her pack is saved, the price reaches her once (Alice ' + gold(e, ALICE) + ', owed ' +
      owedTo(dir, ALICE) + ', stall ' + onStall(dir) + ')', gold(e, ALICE) === 130 && owedTo(dir, ALICE) === 0 && onStall(dir) === 1 &&
      book(dir).debits.length === 0);
  yes('5 another restart and payment retry preserve a single durable sale record',W4.sales(ALICE).sold===1&&W4.sales(ALICE).gold===30);
}
{
  const dir = folder(), e = engine();
  const s = stocked(dir, e);
  const aliceWrites = e.writes[ALICE.a];
  s.W.stall(BOB, ['buy', s.line, '1', 'g30']);
  s.W.tick();
  const before = gold(e, ALICE) + owedTo(dir, ALICE);
  e.savePack(BOB.a);
  s.W.tick();
  const owedNow = owedTo(dir, ALICE), paidLive = gold(e, ALICE);
  e.savePack(ALICE.a);
  s.W.tick();
  s.W.tick();
  yes('6 a sale: the keeper is owed and paid only once the buyer\'s pack is saved (' + before + ' before; then ' + owedNow +
      ' owed and ' + paidLive + ' in her pack)', before === 100 && owedNow === 30 && paidLive === 130);
  yes('6 a sale: once her pack is saved the price is in it, once, and owed to nobody (Alice ' + gold(e, ALICE) + ', Bob ' + gold(e, BOB) + ')',
      gold(e, ALICE) === 130 && owedTo(dir, ALICE) === 0 && gold(e, BOB) === 70 && e.count(BOB, SWORD) === 1 && onStall(dir) === 1);
  yes('6 a sale: each pack was written once, with a receipt, never a plain write',
      e.writes[BOB.a] === 1 && e.writes[ALICE.a] === aliceWrites + 1 && e.plain === 0);
}

// A refusal writing the joint receipt and recorded sale retains the pending
// buyer receipt and previous count, then can finish exactly once on retry.
{
  const dir=folder(),e=engine(),s=stocked(dir,e);
  s.W.stall(BOB,['buy',s.line,'1','g30']);e.savePack(BOB.a);e.refuseBook=true;
  s.W.tick();
  yes('sale book refusal preserves the pending receipt and published count',book(dir).debits.length===1&&s.W.sales(ALICE).sold===0);
  e.restart();const W2=boot(dir,e);W2.tick();W2.tick();
  yes('restarting after book refusal counts the successful receipt exactly once',W2.sales(ALICE).sold===1&&W2.sales(ALICE).gold===30);
}

// Verify durable owner-specific records and reset while a successful sale is
// awaiting the buyer receipt. A reset must remove counters even after the
// stall has been let go, and must not let a later recovery recreate them.
{
  const dir=folder(),e=engine(),bookApi=require('../game/market-stalls');
  const s=stocked(dir,e);s.W.stall(BOB,['buy',s.line,'1','g30']);e.savePack(BOB.a);
  const pending=book(dir);
  bookApi.recordSale(pending,{actor:BOB.a,profile:BOB.pid},2,17);
  bookApi.recordSale(pending,{actor:ALICE.a,profile:ALICE.pid},3,12);
  const released=bookApi.release(pending,{actor:id=>id===ALICE.a,profile:()=>false});
  yes('7 a character reset clears its own record and retires its pending sale record',released.sales===2);
  yes('7 another character record survives and a different actor with the same profile has no access',bookApi.salesOf(pending,{actor:BOB.a,profile:BOB.pid}).sold===2&&bookApi.salesOf(pending,{actor:ALICE.a+1,profile:ALICE.pid}).sold===0);
  fs.writeFileSync(path.join(dir,'private','market-stalls.json'),bookApi.saveRegister(pending));
  e.restart();const W2=boot(dir,e);W2.tick();
  yes('7 saved sale acknowledgement after reset does not recreate deleted private records',W2.sales(ALICE).sold===0&&W2.sales(BOB).sold===2);
}

done();
