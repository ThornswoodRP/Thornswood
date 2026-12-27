'use strict';
/*
  test-2298-dropbox.js

      node game/tests/test-2298-dropbox.js

  #2298, the hold's drop box on the notice board. Patrick, 12 October:
    - Anybody may take back what they put in, rent included (then the rent is
      owed again); that hold's officers (its Court, its Jarl and its
      Steward, 15 October, #2551) see more of it; anybody else is refused, an
      officer of another hold included. A guard is anybody (21 December, #9817).
    - A person sees only what they put in, gold too, never the box's total;
      only officers see everything, and only they get Records.
    - Carriage and ferry fares go in as real gold, by themselves.
    - Notice and job fees credit the court share to the box and remove the rest.
    - Every deposit and take is recorded with the character's name.
    - A Trading Company drop off left for somebody away is handed out by a
      steward.
    - Trade ship cargo nobody collected goes in under the recipient's name,
      put in by the ship, and a steward hands it out (#511, 22 Oct).

  The real property block runs over a pretend engine, with Whiterun's and
  Riften's boards placed, a guard of each, Whiterun's Steward and Court,
  Riften's Steward, both Jarls (every office by its Discord role, which the
  door hands the block as __thornswoodOffices), and people with gold, a claim
  with rent owed, and a sword. Patrick, 24 December (#10249): the box opens in
  Skyrim's own menu like any storage. So each rule is driven as a person does
  it: E on the box, stacks taken out of its window and put into it, the window
  shut, and the sheet that asks who a thing is for, drawn by its real page.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const gm = require('../../tests/gamemode-tables.js').joined(read(path.join(REPO_DIR, 'game', 'gamemode.js')));
const page = read(path.join(REPO_DIR, 'game', 'ui', 'thornswood-box.js'));
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
const packWindow = require('../../tests/fixtures/pack-window.js');
const propBlock = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); return; }

const clock = { t: Date.UTC(2026, 9, 12, 20, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }
const GOLD = 0x0000000F;
const SWORD = 0x00012EB7;

const ALICE = { a: 0xff000303, pid: 303, name: 'Alice' };        // pays, owes rent
const BOB = { a: 0xff000404, pid: 404, name: 'Bob' };            // anybody
const CAROL = { a: 0xff000505, pid: 505, name: 'Carol' };        // a courier, leaves a sword for Dagny
const GUARD_W = { a: 0xff000101, pid: 101, name: 'Hrongar' };    // a guard of Whiterun
const GUARD_R = { a: 0xff000202, pid: 202, name: 'Maul' };       // a guard of Riften
const STEWARD = { a: 0xff000606, pid: 606, name: 'Proventus' };  // Steward of Whiterun
const JARL_W = { a: 0xff000707, pid: 707, name: 'Balgruuf' };    // Jarl of Whiterun
const JARL_R = { a: 0xff000808, pid: 808, name: 'Laila' };       // Jarl of Riften
const COURT_W = { a: 0xff000909, pid: 909, name: 'Irileth' };    // on Whiterun's Court (#2551)
const STEWARD_R = { a: 0xff000919, pid: 919, name: 'Anuriel' };  // Steward of Riften (#2551)
const RIDER = { a: 0xff000929, pid: 929, name: 'Ralof' };        // rides a carriage out of Whiterun (#5908)
const PEOPLE = [ALICE, BOB, CAROL, GUARD_W, GUARD_R, STEWARD, JARL_W, JARL_R, COURT_W, STEWARD_R, RIDER];
// Every office is a Discord role (#2551), read through the door.
const ROLES = {
  101: { guard: ['whiterun'] }, 202: { guard: ['riften'] }, 606: { steward: ['whiterun'] },
  707: { jarl: ['whiterun'] }, 808: { jarl: ['riften'] }, 909: { court: ['whiterun'] }, 919: { steward: ['riften'] }
};
function officesOf(pid) {
  const o = ROLES[pid] || {};
  return { jarl: o.jarl || [], court: o.court || [], steward: o.steward || [], guard: o.guard || [] };
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-2298-box-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
// An office is one character's (#2551, Patrick, 16 Oct): the law register
// names the character that holds each office for its account. A profile the
// door ties to no account is an account of its own, 'p:<profile>'.
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: { 'guard:whiterun': { 'p:101': { pid: 101, name: 'Hrongar' } }, 'guard:riften': { 'p:202': { pid: 202, name: 'Maul' } }, 'steward:whiterun': { 'p:606': { pid: 606, name: 'Proventus' } }, 'jarl:whiterun': { 'p:707': { pid: 707, name: 'Balgruuf' } }, 'jarl:riften': { 'p:808': { pid: 808, name: 'Laila' } }, 'court:whiterun': { 'p:909': { pid: 909, name: 'Irileth' } }, 'steward:riften': { 'p:919': { pid: 919, name: 'Anuriel' } } } }));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({
  claims: {
    '1234:Skyrim.esm': { by: ALICE.pid, name: 'Alice', at: clock.t - 86400000,
                         rent: { amount: 15, everyDays: 7, since: clock.t - 3600000, owed: 15 } }
  },
  boxes: {},
  boards: {
    whiterun: { cell: '3c:Skyrim.esm', pos: [0, 0, 0], where: 'Whiterun', placed: true, boxRef: 0xff00b001 },
    riften: { cell: '3c:Skyrim.esm', pos: [100000, 0, 0], where: 'Riften', placed: true, boxRef: 0xff00b002 }
  },
  funds: {}, notices: {}
}));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const BOX = { whiterun: 0xff00b001, riften: 0xff00b002 };
const refs = {};
Object.keys(BOX).forEach(function (hold) { refs[BOX[hold]] = { baseDesc: '154d0:Thornswood-Content.esp', inventory: { entries: [] } }; });
PEOPLE.forEach(function (p) {
  refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: '3c:Skyrim.esm',
                pos: [50, 0, 0], inventory: { entries: [{ baseId: GOLD, count: 100 }] } };
});
refs[CAROL.a].inventory.entries.push({ baseId: SWORD, count: 2 });
refs[ALICE.a].inventory.entries.push({ baseId: SWORD, count: 1, worn: true });
const shown = {};
let heard = [];
const engine = packWindow.engine(refs, function () { return 0; }, String);
function makeMp() {
  return standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return PEOPLE.map(function (p) { return p.a; }); }
      if (!refs[id]) { throw new Error('no reference ' + id); }
      const v = refs[id][key];
      return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    },
    set: function (id, key, v) {
      if (key === 'thornswoodBoxAsk') { shown[id] = JSON.parse(JSON.stringify(v)); return; }
      if (!refs[id]) { refs[id] = {}; }
      refs[id][key] = JSON.parse(JSON.stringify(v));
    },
    getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; }
  });
}
const logged = [];
let failBoxSave=false;
function makeBlock() {
  const box = {
    console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
    // Gold and goods leave the pack through packFirst, with receipts (#4901).
    require: require, mp: require('../../tests/fixtures/pack-first').receipts(makeMp()), Date: FakeDate,
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, WAY_OUT: {}, BENCH_BY_BASE: {},
    // The two name tables the gamemode's top level has; one name is enough here.
    ITEM_NAMES: { 'iron sword': ['Iron Sword', '12eb7:Skyrim.esm'] },
    idOf: function (d) { const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(String(d || '')); return m ? parseInt(m[1], 16) : 0; },
    notify: function () { }, say: function (id, line) { heard.push({ to: id, line: String(line) }); },
    guard: function (n, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { },
    __thornswoodOffices: officesOf,
    __thornswoodCharacter: {
      stateOf: function () { return { prof: 'cook' }; },
      writeState: function () { }
    }
  };
  const write=box.mp.writeFileWhole;
  box.mp.writeFileWhole=function(file,body){if(failBoxSave&&file.endsWith('property.json'))throw Error('planted box save failure');return write(file,body);};
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(require('../../tests/fixtures/form-desc-helpers') + packWindow.block(gm) + '\n' + propBlock, box, { filename: 'gamemode.js property' }); });
  windows = box.__thornswoodPackWindow;
  return box.__thornswoodProperty;
}
let windows = null;
let W = makeBlock();
yes('the property block runs, with the drop box in it', !!W && typeof W.dropboxCmd === 'function' &&
    typeof W.payFare === 'function');
if (!W) { done(); return; }

function at(p, hold) {
  refs[p.a].pos = hold === 'riften' ? [100050, 0, 0] : [50, 0, 0];
}
/* What was said to them since the last look, in one string. */
function said(p) {
  const lines = heard.filter(function (h) { return h.to === p.a; }).map(function (h) { return h.line; }).join(' ');
  heard = heard.filter(function (h) { return h.to !== p.a; });
  return lines;
}
/* E on a hold's box, and the server's next tick. Answers { opened, said, rows }: rows are the stacks in its window. */
function open(p, hold) {
  const id = BOX[hold || 'whiterun'];
  let answer = '';
  said(p);
  inDir(function () { answer = W.boardActivated(id, p.a); });
  if (answer === 'box') { refs[id].occupant = p.a; }
  return { opened: answer === 'box', said: said(p), rows: JSON.parse(JSON.stringify(refs[id].inventory.entries)) };
}
/* One stack out of the open window, by the name on it; gold has none. */
function take(p, name, count, hold) {
  const id = BOX[hold || 'whiterun'];
  const row = refs[id].inventory.entries.find(function (e) { return name === 'gold' ? e.baseId === GOLD : e.name === name; });
  if (!row) { return { moved: false, there: false, said: '' }; }
  let moved = false;
  inDir(function () { moved = engine.take(windows, id, p.a, row.baseId, count || row.count, row.name); W.settlePacks(); });
  return { moved: moved, there: true, said: said(p) };
}
function put(p, baseId, count) {
  let moved = false;
  inDir(function () { moved = engine.put(windows, BOX.whiterun, p.a, baseId, count); });
  return { moved: moved, said: said(p) };
}
/* The window shut, and the server's next tick. */
function shut(p, hold) {
  const id = BOX[hold || 'whiterun'];
  inDir(function () { windows.closed(id, p.a); W.settlePacks(); });
  refs[id].occupant = 0;
  return { said: said(p), sheet: shown[p.a] };
}
/* What the sheet's buttons send. */
function answer(p, text) {
  const lines = [];
  inDir(function () {
    W.command('/dropbox', ('/dropbox ' + text).split(' '), p.a, p.pid, function (pid, m) { lines.push(m); });
    W.settlePacks();
  });
  return { said: lines.concat(said(p)).join(' ').trim(), sheet: shown[p.a] };
}
/* What an officer's Office page is sent (officeView). */
function office(p, records) { return W.boxView(p.a, p.pid, 'whiterun', !!records); }
function names(rows) { return rows.map(function (e) { return e.baseId === GOLD ? e.count + ' gold' : (e.count > 1 ? e.count + ' ' : '') + e.name; }).join('; '); }
function gold(p) {
  return refs[p.a].inventory.entries.reduce(function (s, e) { return s + (e.baseId === GOLD ? e.count : 0); }, 0);
}
function swords(p) {
  return refs[p.a].inventory.entries.reduce(function (s, e) { return s + (e.baseId === SWORD ? e.count : 0); }, 0);
}
function rentOwed() { return W.claims()['1234:Skyrim.esm'].rent.owed; }
function inBox(pred) { return W.dropbox().whiterun.items.filter(pred)[0]; }

// ------------------------------------------------------------- open, and where
let r = open(ALICE);
yes('E on the box opens the box itself, with nothing of hers in it yet', r.opened && r.rows.length === 0);
yes('  and she is told what she owes, which gold put in pays', /You owe 15 gold of rent\. Gold you put in the box pays it\./.test(r.said));
yes('  Bob, pressing it meanwhile, is told somebody is at it, and nothing opens', (function () {
  const b = open(BOB);
  return !b.opened && b.said === 'Somebody else is at the drop box.' && refs[BOX.whiterun].occupant === ALICE.a;
})());

// ----------------------------------------------------------------- gold in, with rent
r = put(ALICE, GOLD, 25);
yes('D1 Alice puts in 25 gold: the engine moves nothing, and she is told it goes when she closes the box',
    !r.moved && gold(ALICE) === 100 && r.said === '25 gold leaves your pack when you close the box.');
put(ALICE, GOLD, 25);
r = take(ALICE, 'gold', 10);
yes('  what she put in by mistake comes back out, and she is not told of a take', !r.moved && r.said === '' &&
    names(refs[BOX.whiterun].inventory.entries) === '40 gold');
r = put(ALICE, GOLD, 90);
yes('  and more than she carries is refused', !r.moved && r.said === 'You do not have 130 gold in one purse.' &&
    names(refs[BOX.whiterun].inventory.entries) === '40 gold');
r = shut(ALICE);
yes('  shut, the 40 leaves her pack and pays her 15 of rent first', gold(ALICE) === 60 && rentOwed() === 0 &&
    /You put 40 gold in the box\. 15 of it pays your rent\./.test(r.said) && !r.sheet);
yes('  and the box is empty for whoever comes near it next', refs[BOX.whiterun].inventory.entries.length === 0);
r = open(ALICE);
yes('  opened again, her own 40 is there', names(r.rows) === '40 gold' && r.said === '');
shut(ALICE);

// --------------------------------------------------------------- court fee share
// A post has a title and a body (#2554): the title, ::, then the body.
inDir(function () { W.command('/notice', ['/notice', 'Lost', 'cat', '::', 'Grey,', 'answers', 'to', 'Tib.'], ALICE.a, ALICE.pid, function () { }); });
const court = function () { return W.courtMoney('whiterun'); };
yes('D2 a notice fee takes 20 and gives the court its 10, with nothing of it in the box', gold(ALICE) === 40 &&
    !W.funds().whiterun && W.dropbox().whiterun.items.length === 1 && court().week.fee === 10 && court().waiting === 10);

// ---------------------------------------------------------------- the fare
// The fare comes out of the rider's pack through packFirst and lands once the pack is saved (#5908).
const fared = inDir(function () { const f = W.payFare(RIDER.a, 'whiterun', 20, 'Whiterun to Riverwood', undefined, undefined, undefined,
  { key: 'carriage:whiterun', driver: 'Bjorlam', route: 'Whiterun to Riverwood' }); W.settlePacks(); return f; });
yes('D3 a carriage fare goes to the hold\'s court, out of the rider\'s pack',
    !!fared && !fared.why && gold(RIDER) === 80 && court().week.fare === 20 && court().waiting === 30);
yes('  Whiterun\'s Steward sees only what people put in the box (40)', office(STEWARD).rows.length === 1 && office(STEWARD).allGold === 40);
yes('  and the fare leaves the reserved reward ledger as it was', !W.funds().whiterun);
yes('  a fare of nothing is refused, and more than the rider carries is refused, with nothing taken',
    !!inDir(function () { return W.payFare(RIDER.a, 'whiterun', 0, 'x').why; }) &&
    !!inDir(function () { return W.payFare(RIDER.a, 'whiterun', 500, 'x').why; }) && gold(RIDER) === 80);

// ---------------------------------------------------------- who may take what
const aliceRow = inBox(function (x) { return x.by === ALICE.pid; }).n;
/* What this person finds in the box, and it is shut again. */
function finds(p) { const o = open(p); shut(p); return names(o.rows); }
yes('D4 Bob finds none of it', finds(BOB) === '' && !('allGold' in office(BOB)));
yes('  and gets no records and no driver totals', !('records' in office(BOB, true)) && !('fareGroups' in office(BOB, true)));
at(GUARD_R, 'whiterun');
yes('  nor Riften\'s guard, Jarl or Steward at Whiterun\'s box: an officer is one only at their own hold\'s (#2551)',
    [GUARD_R, JARL_R, STEWARD_R].every(function (p) { return finds(p) === ''; }));
yes('  the Court member finds the rent in it and no more (#9817)', finds(COURT_W) === '15 gold');

open(ALICE);
r = take(ALICE, 'gold', 25);
yes('D5 Alice takes 25 of her own back, paid into her pack by the server and not moved by the engine',
    !r.moved && gold(ALICE) === 65 && /^You took 25 gold out of the box\./.test(r.said));
yes('  and the 15 of rent it paid is owed again', rentOwed() === 15 && /15 gold of rent is owed again/.test(r.said));
yes('  and the window holds the 15 left', names(refs[BOX.whiterun].inventory.entries) === '15 gold');
shut(ALICE);
yes('D6 Whiterun\'s guard finds nothing of Alice\'s own', finds(GUARD_W) === '');
open(STEWARD);
r = take(STEWARD, 'gold');
yes('  and the Steward may take the rest', gold(STEWARD) === 115 && !inBox(function (x) { return x.n === aliceRow; }) && rentOwed() === 15);
shut(STEWARD);
yes('  after which Alice finds nothing of hers left', finds(ALICE) === '');

// ------------------------------------------- a drop off for somebody who was away
open(CAROL);
r = put(CAROL, SWORD, 1);
yes('D7 Carol puts one of her two swords in: it is in the window, and still in her pack until it has a name on it',
    !r.moved && swords(CAROL) === 2 && refs[BOX.whiterun].inventory.entries.length === 1 &&
    r.said === 'Iron Sword leaves your pack when you close the box and say who it is for.');
r = shut(CAROL);
yes('  shut, the sheet asks who it is for, and nothing has left her pack', r.sheet.open === true && r.sheet.fee === 20 && r.sheet.where === 'Whiterun' &&
    JSON.stringify(r.sheet.things) === '[{"what":"Iron Sword","count":1}]' && swords(CAROL) === 2 && gold(CAROL) === 100);
r = answer(CAROL, 'for');
yes('  without a name it is refused, and the sheet stays', r.said === 'Say who it is for.' && r.sheet.open === true);
r = answer(CAROL, 'for Dagny');
yes('  she leaves it for Dagny, who is not here, for 20 gold', swords(CAROL) === 1 && gold(CAROL) === 80 && r.sheet.open === false &&
    /You left Iron Sword in the box for Dagny\./.test(r.said));
yes('  the 20 goes to the hold, and the thing that went in is the sword', W.funds().whiterun === 20 &&
    inBox(function (x) { return x.forName === 'Dagny'; }).baseId === SWORD && W.dropbox().whiterun.items.length === 1);
r = answer(CAROL, 'for Dagny');
yes('  a name the server is not asking for leaves nothing, and says so', /What you put in is still in your pack/.test(r.said) && swords(CAROL) === 1 && gold(CAROL) === 80);
yes('  she finds it there, for Dagny', finds(CAROL) === 'Iron Sword, for Dagny');
yes('  Bob does not', finds(BOB) === '');
open(CAROL); put(CAROL, SWORD, 1); shut(CAROL);
r = answer(CAROL, 'keep');
yes('  Keep them leaves everything in the pack and closes the sheet', swords(CAROL) === 1 && gold(CAROL) === 80 && r.sheet.open === false && r.said === '');
open(CAROL); put(CAROL, SWORD, 1); shut(CAROL);
refs[CAROL.a].pos = [5000, 0, 0];
r = answer(CAROL, 'for Dagny');
yes('  a name sent from away from the box leaves nothing', swords(CAROL) === 1 && /You have left the drop box/.test(r.said));
at(CAROL, 'whiterun');
open(ALICE);
r = put(ALICE, SWORD, 1);
yes('  a sword somebody wears is refused', !r.moved && r.said === 'Take it off before you leave it for somebody.' &&
    refs[BOX.whiterun].inventory.entries.length === 0);
shut(ALICE);
open(STEWARD);
r = take(STEWARD, 'Iron Sword, from Carol, for Dagny');
yes('  the steward finds whose it is on its name, and takes it out to hand to Dagny', r.there && !r.moved && swords(STEWARD) === 1 &&
    refs[STEWARD.a].inventory.entries.some(function (e) { return e.baseId === SWORD && e.name === undefined; }));
shut(STEWARD);

// Two stacks of one thing are told apart, and each is the row it stands for.
inDir(function () { W.boxShipped('whiterun', { baseId: SWORD, count: 1 }, 'Bob', 'A cargo ship', BOB.pid); });
inDir(function () { W.boxShipped('whiterun', { baseId: SWORD, count: 3 }, 'Bob', 'A cargo ship', BOB.pid); });
r = open(BOB);
yes('  two of a kind from one sender are two stacks', names(r.rows) === 'Iron Sword, from A cargo ship; 3 Iron Sword, from A cargo ship (2)');
take(BOB, 'Iron Sword, from A cargo ship (2)', 2);
yes('  and a take of the second is from the second', swords(BOB) === 2 &&
    W.dropbox().whiterun.items.map(function (x) { return x.count; }).join() === '1,1');
take(BOB, 'Iron Sword, from A cargo ship'); take(BOB, 'Iron Sword, from A cargo ship (2)');
shut(BOB);
yes('  until both are out', swords(BOB) === 4 && W.dropbox().whiterun.items.length === 0);
refs[BOB.a].inventory.entries = refs[BOB.a].inventory.entries.filter(function (e) { return e.baseId !== SWORD; });

// ------------------------------------------------------------------ the records
const recs = office(STEWARD, true).records || [];
const group = office(STEWARD, true).fareGroups.find(function (g) { return g.key === 'carriage:whiterun'; });
yes('the Steward sees the driver total and the actual fare route and time', group.driver === 'Bjorlam' && group.total === 20 &&
    group.rows.length === 1 && group.rows[0].route === 'Whiterun to Riverwood' && group.rows[0].at === clock.t);
function rec(re) { return recs.some(function (x) { return re.test(x.who + ' ' + x.act + ' ' + x.count + ' ' + x.what + ' ' + x.forName + ' ' + x.by + ' ' + x.note); }); }
yes('D8 Records lists every deposit by name: Alice\'s 40, the fare, Carol\'s sword for Dagny',
    rec(/^Alice in 40 Gold/) && rec(/^A fare in 20 Gold/) && rec(/^Carol in 1 Iron Sword Dagny/));
yes('  and every take by name, with whose it was',
    rec(/^Alice out 25 Gold .* Alice 15 of it rent, owed again/) && rec(/^Proventus out 1 Iron Sword Dagny Carol/));
yes('  each with its time', recs.every(function (x) { return x.at === clock.t; }));
yes('  newest first', recs.length >= 6 && recs[0].act === 'out' && recs[recs.length - 1].who === 'Alice');

// --------------------------------------------------------- kept across a restart
open(ALICE); put(ALICE, GOLD, 7); shut(ALICE);
const before = JSON.stringify(W.dropbox());
open(ALICE);
W = makeBlock();
yes('D9 after a restart the box holds what it held, and its records', JSON.stringify(W.dropbox()) === before);
r = take(ALICE, 'gold');
yes('  and its window, still open from before, gives nothing until it is opened again', !r.moved && r.there && gold(ALICE) === 58 &&
    /Open it again/.test(r.said));
refs[BOX.whiterun].occupant = 0;
yes('  which finds the 7', finds(ALICE) === '7 gold');

// ------------------------------------------------ the sheet draws what was sent
function drawn(view) {
  const p = require('../../tests/fixtures/panel-page.js')();
  const kit = path.join(REPO_DIR, 'game', 'ui', 'thornswood-kit.js');
  if (!p.win.thornswoodKit) { p.run('thornswood-kit.js', read(kit)); }
  p.run('thornswood-box.js', page);
  const lines = [];
  p.win.thornswoodNet = { say: function (line) { lines.push(line); } };
  p.win.thornswoodBox.setData(view);
  return { p: p, lines: lines, html: function () { return p.doc.getElementById('ts-box').innerHTML; }, box: p.win.thornswoodBox };
}
const SHEET = { open: true, where: 'Whiterun', fee: 40, things: [{ what: 'Iron <b>Sword', count: 1 }, { what: 'Bread', count: 3 }] };
let d = drawn(SHEET);
yes('D10 the sheet names what was put in, how many, and what it costs, as text', /Iron &lt;b&gt;Sword/.test(d.html()) && /Bread/.test(d.html()) &&
    /costs 40 gold/.test(d.html()));
const leave = d.p.doc.querySelector('[data-do="leave"]'), field = d.p.doc.getElementById('ts-box-name');
yes('  Leave them waits for a name', leave.disabled === true);
field.value = '  Dagny   Sharp ';
d.p.fire(field, 'input');
leave.onclick();
yes('  and sends it once there is one', leave.disabled === false && d.lines.join() === '/dropbox for Dagny Sharp');
d.box.setData({ open: false });
yes('  the server closes it, and nothing more is sent', !d.box.isOpen() && d.lines.length === 1);
d = drawn(SHEET);
d.p.doc.getElementById('ts-box-close').onclick();
yes('  Keep them says so to the server', !d.box.isOpen() && d.lines.join() === '/dropbox keep');

// ------------------------------------------- cargo nobody collected off a ship
// #511, Patrick 22 Oct 2026 (B): after the days at the dock it goes into that
// port's hold box under the recipient's name, put in by the ship.
const shipN = inDir(function () { return W.boxShipped('whiterun', { baseId: SWORD, count: 2, worn: true }, 'Dagny', 'Whiterun docks, off ship-1'); });
const shipItem = inBox(function (x) { return x.n === shipN; });
yes('D13 cargo nobody collected goes in as a row of its own, for the recipient, put in by the ship',
    shipN > 0 && !!shipItem && shipItem.kind === 'shipped' && shipItem.by === 0 && shipItem.forName === 'Dagny' &&
    shipItem.count === 2 && shipItem.entry.count === undefined && shipItem.entry.worn === undefined && shipItem.what === 'Iron Sword');
const boxWas = JSON.stringify(W.dropbox());
yes('  a hold not of the ten, no name, a name too long, no count, or gold, is refused and changes nothing',
    inDir(function () {
      return W.boxShipped('skyrim', { baseId: SWORD, count: 1 }, 'Dagny', 'x') === 0 &&
        W.boxShipped('whiterun', { baseId: SWORD, count: 1 }, '  ', 'x') === 0 &&
        W.boxShipped('whiterun', { baseId: SWORD, count: 1 }, new Array(62).join('a'), 'x') === 0 &&
        W.boxShipped('whiterun', { baseId: SWORD, count: 0 }, 'Dagny', 'x') === 0 &&
        W.boxShipped('whiterun', { baseId: GOLD, count: 5 }, 'Dagny', 'x') === 0;
    }) && JSON.stringify(W.dropbox()) === boxWas);
yes('  Bob does not find it', finds(BOB) === '');
const stewardSwords = swords(STEWARD);
open(STEWARD);
r = take(STEWARD, 'Iron Sword, from Whiterun docks, off ship-1, for Dagny');
shut(STEWARD);
yes('  the steward finds it, from the ship, for Dagny, and takes it out to hand over', r.there && swords(STEWARD) === stewardSwords + 2 &&
    !inBox(function (x) { return x.n === shipN; }));
yes('  and the records say where it came from', office(STEWARD, true).records.some(function (x) { return x.who === 'Whiterun docks, off ship-1' && x.act === 'in' && x.forName === 'Dagny' && /Not collected/.test(x.note || ''); }));

// Direct delivery is bound to the recipient's profile, never merely a matching display name.
const bound = inDir(function () { return W.boxShipped('whiterun', { baseId: SWORD, count: 1 }, 'Bob', 'A cargo ship', BOB.pid); });
yes('another ordinary character does not find the bound shipment', finds(ALICE) === '7 gold');
yes('its recipient does', names(open(BOB).rows) === 'Iron Sword, from A cargo ship');
failBoxSave = true;
r = take(BOB, 'Iron Sword, from A cargo ship');
failBoxSave = false;
yes('a failed durable collection retains the parcel, in the window too, and does not grant it', /could not be saved/.test(r.said) && swords(BOB) === 0 &&
    !!inBox(function (x) { return x.n === bound; }) && refs[BOX.whiterun].inventory.entries.length === 1);
take(BOB, 'Iron Sword, from A cargo ship');
shut(BOB);
yes('recipient collects the registered parcel', swords(BOB) === 1 && !inBox(function (x) { return x.n === bound; }));

// The same driver's later fares increase the persisted running total. Old records
// without a driver remain available as earlier fares, without invented attribution.
inDir(function () {
  W.payFare(RIDER.a, 'whiterun', 5, 'Whiterun to Solitude', undefined, undefined, undefined,
    { key: 'carriage:whiterun', driver: 'Bjorlam', route: 'Whiterun to Solitude' });
  W.settlePacks();
  W.payFare(RIDER.a, 'whiterun', 4, 'Earlier fare');
  W.settlePacks();
});
W = makeBlock();
const grouped = office(STEWARD, true).fareGroups;
yes('driver totals persist and accumulate separately from earlier fares across restart',
    grouped.some(g => g.key === 'carriage:whiterun' && g.total === 25 && g.rows.length === 2) &&
    grouped.some(g => g.key === 'legacy' && g.total === 4 && g.rows.length === 1));

// ------------------------------------------------------------------ the wiring
const words = /^const WORDS = (\[[\s\S]*?\]);$/m.exec(gm);
const pwords = /^const PLAYER_WORDS = (\[[\s\S]*?\]);$/m.exec(gm);
const WL = words ? new Function('return ' + words[1])() : [];
const PL = pwords ? new Function('return ' + pwords[1])() : [];
yes('D11 the server answers /dropbox, and nobody is told to type it',
    WL.indexOf('/dropbox') >= 0 && PL.indexOf('/dropbox') < 0);
yes('  the server sends the sheet to nobody but the one it asks',
    /mp\.makeProperty\(BOX_VIEW_PROPERTY, \{\s*isVisibleByOwner: true, isVisibleByNeighbors: false/.test(gm));
const front = read(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'));
yes('  the front plugin loads the box\'s panel and lets its focus go', /'thornswood-box\.js'/.test(front) &&
    /what === 'box:opened'/.test(front) && /what === 'box:closed'/.test(front));
yes('  and E on the box is the server\'s to answer: the client presses nothing (#2516)',
    front.indexOf('function boxPress(') < 0 && gm.indexOf('propBoard.boardActivated(refrId, casterRefrId)') > 0);

// ------------------------------------------------------ the box beside the board
{
  // The server stands the box (#2516): boxOffset is BOX_AT turned with the board.
  const p0 = W.boxOffset(0);
  const p90 = W.boxOffset(90);
  yes('D12 the box stands at the right post of a board facing north, on the shelf',
      Math.abs(p0[0] - (-134.52)) < 0.01 && Math.abs(p0[1] - 4) < 0.01 && Math.abs(p0[2] - 80) < 0.01);
  // Turned a quarter east, the board's right (its -x, seen from the front at +y) is north.
  yes('  and turns with the board: facing east it is to the north of it, up the same',
      Math.abs(p90[0] - 4) < 0.01 && Math.abs(p90[1] - 134.52) < 0.01 && Math.abs(p90[2] - 80) < 0.01);
  const AT = /var BOX_AT = \[([^\]]+)\];/.exec(gm);
  const mesh = read(path.join(REPO_DIR, 'scripts', 'mods', 'Build-NoticeBoard.py'));
  yes('  where the mesh builder says the box stands', /box.{0,2}s origin stands at/.test(mesh) && !!AT &&
      AT[1].replace(/\s/g, '') === '-134.52,4.0,80.0');
}

done();
