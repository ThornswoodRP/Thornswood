'use strict';
/*
  test-4564-upkeep.js

      node tests/test-4564-upkeep.js

  The weekly upkeep of a held building (#4564).

  Patrick, 22 Oct: upkeep is weekly, and missing it never takes the claim
  away but brings a penalty, the way an unkept home falls into disrepair.
  His answers of 13 Nov: the same for every building, 2 Firewood out of
  the pack or one minute of mending inside, and while a week is missed its
  beds rest everybody at 50 (the guest's rate), the holder too, until it
  is met. Locks, chests, the claim and the rent are untouched.

  The real property block runs over a pretend engine: Breezehome held by
  Alice since day 0, a bed inside it, and Bob, who is handed its deed. It
  checks the weekly clock on the claim, the Keep it up press with the wood
  taken out of the pack through the saved receipt (#4901), a mending that is
  interrupted and one that is finished, the beds' rate in and out of
  disrepair, the line at the door, the property page and its buttons, and
  that every part of it is read back after a restart.
*/
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const gm = require('./gamemode-tables.js').joined(read(process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js')));
const skills = read(path.join(REPO_DIR, 'game', 'ui', 'thornswood-skills.js'));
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
function liftFrom(src, first, indent) {
  const from = '\n' + indent + first;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) { return null; }
  const end = '\n' + indent + '}\n';
  const b = src.indexOf(end, a + 1);
  return b < 0 ? null : src.slice(a + 1, b + end.length);
}
const propBlock = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block is in the gamemode', !!propBlock);
if (!propBlock) { done(); return; }

const DAY = 86400000;
const HOUR = 3600000;
const T0 = Date.UTC(2026, 10, 1, 18, 0, 0);
const clock = { t: T0 };
class FakeDate extends Date {
  constructor() { if (arguments.length) { super(...arguments); } else { super(clock.t); } }
  static now() { return clock.t; }
}
const GOLD = 0x0000000F;
const WOOD = 0x6f993;                  // Firewood, 6f993:Skyrim.esm
const HOUSE = '133c6:Skyrim.esm';      // a Whiterun building, by the block's own BUILDING_HOLD
const DOOR = 'a1b2:Skyrim.esm';
const STREET = '3c:Skyrim.esm';
const BED = 0x0a0b0c0d;
const DEED_DESC = (/  var DEED = '([^']+)';/.exec(propBlock) || [])[1];
yes('the deed record is read out of the property block', !!DEED_DESC);

const ALICE = { a: 0xff000303, pid: 303, name: 'Alice' };   // holds Breezehome
const BOB = { a: 0xff000404, pid: 404, name: 'Bob' };       // is handed the deed
const PEOPLE = [ALICE, BOB];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4564-upkeep-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'law.json'), JSON.stringify({ cells: {}, held: {} }));
// A claim with no upkeep on it yet: its first week runs from when it was made.
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({
  claims: { [HOUSE]: { by: ALICE.pid, name: 'Alice', at: T0, touched: T0,
                       rent: { amount: 50, everyDays: 7, owed: 0, since: T0 } } },
  funds: {}, notices: {}, steps: { jailRule: T0 }
}));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const ids = {};
let nextId = 0x05000000;
function idOf(desc) {
  desc = String(desc || '');
  if (!desc) { return 0; }
  if (!ids[desc]) {
    const m = /^([0-9a-f]+):Skyrim\.esm$/i.exec(desc);
    ids[desc] = m ? parseInt(m[1], 16) : (nextId++);
  }
  return ids[desc];
}
const refs = {};
PEOPLE.forEach(function (p) {
  refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: STREET,
                pos: [50, 0, 0], inventory: { entries: [{ baseId: GOLD, count: 100 }] } };
});
refs[BED] = { worldOrCellDesc: HOUSE, pos: [50, 0, 0] };
const told = [];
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
      if (!refs[id]) { refs[id] = {}; }
      refs[id][key] = JSON.parse(JSON.stringify(v));
    },
    getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; }
  });
}
let box = null;
function makeBlock() {
  box = {
    console: { log: function () { } },
    require: require, mp: require('./fixtures/pack-first').receipts(makeMp()), Date: FakeDate,
    BUILDING_BY_DOOR: { [DOOR]: HOUSE }, BUILDING_CODE: {}, BUILDING_NAME: { [HOUSE]: 'Breezehome' }, WAY_OUT: {}, BENCH_BY_BASE: {},
    ITEM_NAMES: {}, idOf: idOf,
    notify: function (id, line) { told.push({ id: id, line: line }); }, say: function () { },
    guard: function (n, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    log: function () { },
    __thornswoodOffices: function () { return { jarl: [], court: [], steward: [], guard: [] }; },
    __thornswoodIsStaff: function () { return false; },
    __thornswoodCharacter: { stateOf: function () { return {}; }, writeState: function () { } }
  };
  box.__thornswoodMerchantTrade = { withQuestInventoryMutation: box.mp.admitPackDebit };
  box.globalThis = box;
  inDir(function () { vm.runInNewContext(propBlock, box, { filename: 'gamemode.js property' }); });
  return box.__thornswoodProperty;
}
let W = makeBlock();
yes('the property block runs, with the upkeep in it', !!W && typeof W.upkeepOf === 'function' &&
    typeof W.upkeepTick === 'function' && typeof W.upkeepCmd === 'function');
if (!W || typeof W.upkeepOf !== 'function') { done(); return; }

function say(p, text) {
  const said = [];
  const parts = text.trim().split(/\s+/);
  inDir(function () {
    W.command(parts[0], parts, p.a, p.pid, function (pid, m) { if (pid === p.pid) { said.push(m); } },
              { proven: true, profileId: p.pid, text: text });
  });
  return said.join(' ');
}
function door(p) { inDir(function () { W.touched(p.a, DOOR); }); }
function inside(p) { refs[p.a].worldOrCellDesc = HOUSE; }
function outside(p) { refs[p.a].worldOrCellDesc = STREET; }
function claim() { return W.claims()[HOUSE]; }
function until() { return claim() && claim().upkeep ? claim().upkeep.until : 0; }
function wood(p) {
  return refs[p.a].inventory.entries.filter(function (e) { return e.baseId === WOOD; })
    .reduce(function (n, e) { return n + e.count; }, 0);
}
function giveWood(p, n) { refs[p.a].inventory.entries.push({ baseId: WOOD, count: n }); }
function onDisk() {
  return JSON.parse(fs.readFileSync(path.join(dir, 'private', 'property.json'), 'utf8')).claims[HOUSE];
}
function tick() { inDir(function () { W.upkeepTick(); }); }
function bedKind(p) {
  let v = null;
  inDir(function () { v = box.__thornswoodBeds.verdict(p.a, p.pid, BED); });
  return v;
}
const lines = [];
function heard(s) { lines.push(s); return s; }

// ------------------------------------------------- A. the first week
clock.t = T0 + 1 * DAY;
let u = W.upkeepOf(HOUSE);
yes('A1 a claim with no upkeep written yet is kept up for the week from when it was made (' + JSON.stringify(u) + ')',
    !!u && !u.missed && !u.asks && u.hours === 6 * 24 && u.wood === 2 && u.mendSeconds === 60 && !u.mending);
inside(ALICE);
giveWood(ALICE, 3);
let said = heard(say(ALICE, '/upkeep wood ' + HOUSE));
yes('A2 early in the week there is nothing to meet, and no wood is taken (' + said + ')',
    /nothing to meet yet/.test(said) && wood(ALICE) === 3);
yes('A3 the bed is the holder\'s own, at the holder\'s rate', bedKind(ALICE).kind === 'bed' && !bedKind(ALICE).disrepair);

// ------------------------------------------------- B. it asks, and the wood meets it
clock.t = T0 + 4.5 * DAY;
outside(ALICE);
told.length = 0;
door(ALICE);
yes('B1 at their own door, the holder is told it falls due (' + (told[0] && told[0].line) + ')',
    told.length === 1 && /upkeep for the week falls due in 3 days/.test(told[0].line));
door(ALICE);
yes('B2 and only once an hour, however many doors they open', told.length === 1);
u = W.upkeepOf(HOUSE);
yes('B3 the property page says it asks', !!u && u.asks && !u.missed && u.hours === 60);
said = heard(say(ALICE, '/upkeep wood ' + HOUSE));
yes('B4 from the street it is refused, and nothing is taken (' + said + ')',
    /Go inside Breezehome/.test(said) && wood(ALICE) === 3);
said = heard(say(BOB, '/upkeep mend ' + HOUSE));
yes('B5 somebody who does not hold it cannot keep it up (' + said + ')', /Only whoever holds Breezehome/.test(said));
inside(ALICE);
refs[ALICE.a].inventory.entries = refs[ALICE.a].inventory.entries.filter(function (e) { return e.baseId !== WOOD; });
giveWood(ALICE, 1);
said = heard(say(ALICE, '/upkeep wood ' + HOUSE));
yes('B6 one Firewood is not enough, and it stays in the pack (' + said + ')',
    /takes 2 Firewood, and you have 1/.test(said) && wood(ALICE) === 1 && until() === 0);
giveWood(ALICE, 2);
said = heard(say(ALICE, '/upkeep wood ' + HOUSE));
yes('B7 with three, two leave the pack and the week is met (' + said + ')',
    wood(ALICE) === 1 && until() === T0 + 14 * DAY && /keep Breezehome up for the next 10 days/.test(said));
yes('B8 met early, the next week keeps the same day: day 14, not a week from the press', until() === T0 + 14 * DAY);
yes('B9 it is in the register on disk', onDisk().upkeep && onDisk().upkeep.until === T0 + 14 * DAY);
yes('B10 and nothing more is asked for now', !W.upkeepOf(HOUSE).asks &&
    /nothing to meet yet/.test(heard(say(ALICE, '/upkeep wood ' + HOUSE))) && wood(ALICE) === 1);
W = makeBlock();
// The lock is the server's, on the doors (#9062), and no upkeep step turns it.
yes('B11 after a restart the time is read back, with the rent beside it',
    until() === T0 + 14 * DAY && claim().rent && claim().rent.amount === 50);

// ------------------------------------------------- C. missed: disrepair, and the claim stays
clock.t = T0 + 14.5 * DAY;
told.length = 0;
outside(ALICE);
door(ALICE);
yes('C0 the door says it has fallen into disrepair (' + (told[0] && told[0].line) + ')',
    told.length === 1 && /fallen into disrepair/.test(told[0].line) && /at 50 instead of 80/.test(told[0].line));
lines.push.apply(lines, told.map(function (t) { return t.line; }));
u = W.upkeepOf(HOUSE);
yes('C1 a week not met leaves it in disrepair', !!u && u.missed && u.asks);
yes('C2 and the claim and its rent stay', claim().by === ALICE.pid && claim().rent.amount === 50);
let v = bedKind(ALICE);
yes('C3 the holder\'s own bed rests them at the guest\'s rate while it is in disrepair', v.kind === 'inn' && v.disrepair === true);

// ------------------------------------------------- D. a mending interrupted, and one finished
inside(ALICE);
said = heard(say(ALICE, '/upkeep mend ' + HOUSE));
yes('D1 Mend starts a minute of mending inside (' + said + ')', /Stay inside for a minute/.test(said) &&
    W.upkeepOf(HOUSE).mending === true);
clock.t += 30000;
tick();
yes('D2 half a minute in, it is still mending and nothing is counted', W.upkeepOf(HOUSE).mending && W.upkeepOf(HOUSE).missed);
told.length = 0;
outside(ALICE);
clock.t += 35000;
tick();
yes('D3 leaving before the minute is up ends it, with nothing counted (' + (told[0] && told[0].line) + ')',
    !W.upkeepOf(HOUSE).mending && W.upkeepOf(HOUSE).missed && until() === T0 + 14 * DAY &&
    told.some(function (t) { return /did not count/.test(t.line); }));
inside(ALICE);
heard(say(ALICE, '/upkeep mend ' + HOUSE));
const began = clock.t;
clock.t += 59000;
tick();
yes('D4 starting again starts the minute over', W.upkeepOf(HOUSE).mending && W.upkeepOf(HOUSE).missed);
told.length = 0;
clock.t = began + 61000;
tick();
yes('D5 a whole minute inside meets it, a week from now since the week was missed (' + (told[0] && told[0].line) + ')',
    !W.upkeepOf(HOUSE).mending && !W.upkeepOf(HOUSE).missed && until() === clock.t + 7 * DAY &&
    told.some(function (t) { return /You mended Breezehome/.test(t.line); }));
yes('D6 and the holder\'s own bed is back to the holder\'s rate', bedKind(ALICE).kind === 'bed' && !bedKind(ALICE).disrepair);
yes('D7 it is in the register on disk', onDisk().upkeep.until === until());
const mended = until();

// ------------------------------------------------- E. the deed moves, the upkeep stays with the building
clock.t = mended + 1 * HOUR;
const deed = { baseId: idOf(DEED_DESC), count: 1, name: W.deedLabel(HOUSE) };
refs[BOB.a].inventory.entries.push(deed);
outside(BOB);
door(BOB);
yes('E1 Bob presents the deed and holds Breezehome, in disrepair as it was', claim().by === BOB.pid && until() === mended &&
    W.upkeepOf(HOUSE).missed === true);
yes('E2 a new holder in a place in disrepair rests at the guest\'s rate too', (function () {
  inside(BOB); const k = bedKind(BOB); return k.kind === 'inn' && k.disrepair === true;
})());
W = makeBlock();
yes('E3 read back after a restart', claim().by === BOB.pid && until() === mended);

// ------------------------------------------------- F. the property page and its buttons
const parts = ['function upkeepHours(h) {', 'function drawUpkeep(card, r) {'].map(function (f) { return liftFrom(skills, f, '  '); });
yes('F1 the property page draws the upkeep', parts.every(Boolean) && /if \(r\.mine\) drawUpkeep\(card, r\);/.test(skills));
if (parts.every(Boolean)) {
  function node(tag, cls, text) {
    return { tag: tag, className: cls || '', textContent: text || '', kids: [], title: '', onclick: null,
             appendChild: function (k) { this.kids.push(k); return k; } };
  }
  function text(n) { return [n.textContent].concat(n.kids.map(text)).join(' '); }
  function buttons(n) { return (n.onclick ? [n] : []).concat.apply(n.onclick ? [n] : [], n.kids.map(buttons)); }
  const sent = [];
  const draw = new Function('el', 'window', parts.join('\n') + '\nreturn drawUpkeep;')(
    node, { thornswoodNet: { say: function (s) { sent.push(s); } } });
  const kept = node('div', 'card');
  draw(kept, { name: 'Breezehome', mine: true, b: HOUSE, upkeep: { missed: false, asks: false, hours: 100, wood: 2, mendSeconds: 60 } });
  yes('F2 kept up, it says for how long and offers nothing to press', /Kept up for 4 days more\./.test(text(kept)) &&
      buttons(kept).length === 0);
  const asks = node('div', 'card');
  draw(asks, { name: 'Breezehome', mine: true, b: HOUSE, upkeep: { missed: false, asks: true, hours: 30, wood: 2, mendSeconds: 60 } });
  const bs = buttons(asks);
  yes('F3 when it asks, Keep it up and Mend are there', /falls due in 1 day/.test(text(asks)) && bs.length === 2 &&
      bs[0].textContent === 'Keep it up' && bs[1].textContent === 'Mend');
  bs.forEach(function (b) { b.onclick({ stopPropagation: function () { } }); });
  yes('F4 and they send the upkeep lines for that building', sent[0] === '/upkeep wood ' + HOUSE && sent[1] === '/upkeep mend ' + HOUSE);
  const broke = node('div', 'card');
  draw(broke, { name: 'Breezehome', mine: true, b: HOUSE, upkeep: { missed: true, asks: true, hours: 0, wood: 2, mendSeconds: 60 } });
  yes('F5 in disrepair it says so, that the claim stays, and offers both', /In disrepair/.test(text(broke)) &&
      /claim stays yours/.test(text(broke)) && buttons(broke).length === 2);
  const busy = node('div', 'card');
  draw(busy, { name: 'Breezehome', mine: true, b: HOUSE, upkeep: { missed: true, asks: true, hours: 0, wood: 2, mendSeconds: 60, mending: true } });
  yes('F6 while mending it says to stay inside, and offers nothing to press twice', /stay inside/.test(text(busy)) &&
      buttons(busy).length === 0);
  lines.push(text(kept), text(asks), text(broke), text(busy));
}

// ------------------------------------------------- G. the writing
lines.push.apply(lines, told.map(function (t) { return t.line; }));
const bad = lines.filter(function (s) { return s.indexOf(String.fromCharCode(0x2014)) !== -1 || /\bplayers?\b/i.test(s); });
yes('G1 nothing said uses an em dash or the word for a person at the keyboard', bad.length === 0);

done();
