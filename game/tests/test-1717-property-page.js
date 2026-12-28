// test-1717-property-page.js
//
// #1717. The property page (Claims on the Esc menu) once never appeared, for
// anybody: the page read its rows from a place the server never put them. So
// this holds what you hold, the rent on it, your farm (#1637) and tonight's
// guests with their Stop (#1603) to what the server really sends.
//
// This runs the whole road a row travels, with the real pieces at each end:
//
//   the server  the real progression, character and property blocks in one
//               world: writeState builds the stored value with propertyView
//               over the property block's claims, keys and guests
//   the wire    the real updateOwner script the character block registers,
//               run on that value the way the client runs it each frame;
//               what it hands executeJavaScript is what the browser gets
//   the page    the real Esc menu in a stand-in document, fed exactly that
//
// and then the one thing the page sends, Stop, goes back to the property
// block's own command, which redraws through writeState again.
//
// Read only.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(process.env.GM || path.join(REPO, 'game', 'gamemode.js'), 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(text, a, b) {
  const i = text.indexOf(a);
  const j = i < 0 ? -1 : text.indexOf(b, i);
  return (i >= 0 && j >= 0) ? text.slice(i, j) : null;
}

const RULES = between(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const PROPERTY = between(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
const CHARACTER = between(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
yes('the progression, property and character blocks are in the gamemode', !!(RULES && PROPERTY && CHARACTER));
if (!(RULES && PROPERTY && CHARACTER)) { done(); } else {

// ------------------------------------------------------------- the world --
const clock = { t: Date.UTC(2026, 9, 4, 20, 0, 0) };
class FakeDate extends Date { static now() { return clock.t; } }
const DAY = 86400000;

const TUNDRA = '3c:Skyrim.esm';
const HOME = '16778:Skyrim.esm';   // Honeyside: Carol's, with rent on it
const SHOP = '1a2b3:Skyrim.esm';   // Bob's shop, and Carol carries a key to it
const BUILDING_NAME = {};
BUILDING_NAME[HOME] = 'Honeyside';
BUILDING_NAME[SHOP] = 'The Shop';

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
const KEY_DESC = (/var KEY = '([^']+:Thornswood-Content\.esp)';/.exec(PROPERTY) || [])[1];
yes('the key record is read out of the property block', !!KEY_DESC);

const ALICE = { a: 0xff000202, pid: 202, name: 'Alice' };   // holds nothing, carries no key
const BOB = { a: 0xff000303, pid: 303, name: 'Bob' };       // holds the shop
const CAROL = { a: 0xff000404, pid: 404, name: 'Carol' };   // holds Honeyside and a farm, a key to the shop
const PEOPLE = [ALICE, BOB, CAROL];

const refs = {};
PEOPLE.forEach(function (p) {
  refs[p.a] = { profileId: p.pid, appearance: { name: p.name }, worldOrCellDesc: TUNDRA,
                pos: [1000, 1000, 0], inventory: { entries: [] } };
});
const online = PEOPLE.map(function (p) { return p.a; });
const made = {};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-1717-property-page-'));
fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private' }));
fs.mkdirSync(path.join(dir, 'private'));
fs.writeFileSync(path.join(dir, 'private', 'property.json'), JSON.stringify({ claims: {
  [HOME]: { by: CAROL.pid, name: 'Carol', at: clock.t - 8 * DAY, touched: clock.t,
            rent: { amount: 50, everyDays: 7, owed: 0, since: clock.t - 8 * DAY } },
  [SHOP]: { by: BOB.pid, name: 'Bob', at: clock.t, touched: clock.t }
} }));
function inDir(f) {
  const was = process.cwd();
  process.chdir(dir);
  try { return f(); } finally { process.chdir(was); }
}

const mp = standInEngine({
  makeProperty: function (name, opts) { made[name] = opts; },
  get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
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
const ctx = {
  console: { log: function () { }, error: function () { } }, require: require, mp: mp, Date: FakeDate,
  BUILDING_BY_DOOR: {}, BUILDING_CODE: {}, BUILDING_NAME: BUILDING_NAME, WAY_OUT: {}, BENCH_BY_BASE: {}, idOf: idOf,
  guard: function (n, f) { return f; },
  setInterval: function () { return 1; }, clearInterval: function () { },
  notify: function () { }, say: function () { }, log: function () { },
  spellOn: function () { return true; }, giveTool: function () { return null; }, raceOf: function () { return ''; },
  __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
  // The farm is the farming block's own claim; its answer is all propertyView asks of it.
  __thornswoodFarming: { farmOf: function (pid) { return pid === CAROL.pid ? { days: 9, reach: 1200, lapses: clock.t + 9 * DAY, cell: null, pos: [0, 0, 0], sown: 2 } : null; } }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
let booted = true;
inDir(function () {
  try {
    vm.runInContext(RULES, ctx, { filename: 'gamemode.js progression' });
    vm.runInContext(PROPERTY, ctx, { filename: 'gamemode.js property' });
    vm.runInContext(CHARACTER, ctx, { filename: 'gamemode.js character' });
  } catch (e) { booted = false; console.log(e); }
});
const W = ctx.__thornswoodProperty, C = ctx.__thornswoodCharacter;
yes('the three blocks run together, and the character block registers its property with an updateOwner script',
    booted && !!W && !!C && !!made[C.PROPERTY] && typeof made[C.PROPERTY].updateOwner === 'string');
if (!(booted && W && C && made[C.PROPERTY])) { done(); } else {
refs[CAROL.a].inventory.entries.push({ baseId: idOf(KEY_DESC), count: 1, name: W.keyLabel(SHOP) });

// --------------------------------------------------------------- the page --
/* One Esc menu, the real page in a stand-in document: one per person, as in the game. */
const escPages = require('../../tests/fixtures/esc-pages');
const pages = {};
pages[CAROL.a] = escPages();
pages[ALICE.a] = escPages();
pages[CAROL.a].at(clock.t); pages[ALICE.a].at(clock.t);
{
const carol = pages[CAROL.a], alice = pages[ALICE.a];

/*
  The wire. One client per person, as in the game: its own ctx.state across
  frames, the registered updateOwner script run on whatever value is on the
  character, and what it hands executeJavaScript run in the page.
*/
const clientState = {};
function frame(p) {
  const handed = [];
  const value = refs[p.a][C.PROPERTY];
  const cctx = { value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)),
                 state: clientState[p.a] || (clientState[p.a] = {}),
                 sp: { browser: { executeJavaScript: function (src) { handed.push(src); } } } };
  new Function('ctx', made[C.PROPERTY].updateOwner)(cctx);
  handed.forEach(function (src) { vm.runInContext(src, pages[p.a].win, { filename: 'executeJavaScript' }); });
  return handed.length;
}
/* The server writes the character the way any answer does, and the client draws. */
function write(p, redraw) {
  inDir(function () { C.writeState(p.a, C.stateOf(p.a), !!redraw); });
  return frame(p);
}
/* A line as the page's button sends it, to the property block's own command. */
function send(p, text) {
  const out = [];
  const parts = text.trim().split(/\s+/);
  inDir(function () { W.command(parts[0], parts, p.a, p.pid, function (pid, m) { out.push(m); }); });
  frame(p);
  return out.join('\n');
}

// --------------------------------------------- A. the server's half of it --
{
  write(CAROL, true);
  const stored = refs[CAROL.a][C.PROPERTY];
  const rows = stored && stored.panel && stored.panel.property;
  yes('A1 the server puts the rows on the panel view, under panel.property (' +
      JSON.stringify((rows || []).map(function (r) { return r.name; })) + ')',
      Array.isArray(rows) && rows.length === 3);
  yes('A1 and not at the top of the stored value, nor anywhere the page calls DATA',
      stored && stored.property === undefined && stored.DATA === undefined);
  const home = (rows || []).filter(function (r) { return r.name === W.nameOf(HOME); })[0];
  yes('A2 Honeyside is Carol\'s, with the building id and the rent owed up to now',
      !!home && home.mine === true && home.b === HOME && !!home.rent && home.rent.owed === 50);
}

// ---------------------------------------------------- B. the page draws it --
{
  yes('B1 what the client handed the browser reaches the menu, and Claims is one of its tabs',
      carol.tabs().indexOf('skill-property') !== -1);
  carol.open('skill-property');
  const text = carol.text();
  yes('B4 it lists Honeyside, with the rent owed on it', /YoursPlaceWhatWhereLapsesHoneysidehome/.test(text) &&
      /Rent50 gold every 7 days/.test(text) && /Owed now50 gold/.test(text));
  yes('B5 and the farm with its days (' + text + ')', /Your farmfarm.*?9 days/.test(text));
  yes('B6 and the key Carol carries to the shop, from Bob', /The Shop keyThe ShopBob/.test(text));
  yes('B7 with nobody let in tonight it says so, and offers no Stop', /May sleep herenobody else/.test(text) && !carol.button('Stop'));
}

// ------------------------------------------- C. tonight's guests, and Stop --
{
  refs[CAROL.a].worldOrCellDesc = HOME; refs[CAROL.a].pos = [100, 100, 0];
  refs[BOB.a].worldOrCellDesc = HOME; refs[BOB.a].pos = [200, 100, 0];
  const said = send(CAROL, '/sleephere ' + BOB.a.toString(16));
  yes('C1 the look prompt\'s key lets Bob sleep at Honeyside: "' + said + '"', /Bob may sleep at Honeyside/.test(said));
  yes('C2 the property block\'s own redraw reaches the open page: Bob is under Honeyside with a Stop',
      /May sleep hereBobStop/.test(carol.text()));
  carol.lines.length = 0;
  carol.press('Stop');
  yes('C3 Stop sends /sleephere stop with Bob\'s profile and the building (' + carol.lines.join(' | ') + ')',
      carol.lines.join('|') === '/sleephere stop ' + BOB.pid + ' ' + HOME);
  const answer = carol.lines.length ? send(CAROL, carol.lines[0]) : '';
  yes('C4 the server ends the night: "' + answer + '"', /Bob/.test(answer) && /Honeyside/.test(answer));
  yes('C5 and the page is drawn again without him',
      /May sleep herenobody else/.test(carol.text()) && !carol.button('Stop'));
}

// ------------------------------------------------ D. nobody, and nothing --
{
  write(ALICE, true);
  const stored = refs[ALICE.a][C.PROPERTY];
  yes('D1 somebody who holds nothing and carries no key gets no rows from the server',
      !!stored && !!stored.panel && stored.panel.property === undefined);
  yes('D2 and no Claims tab', alice.tabs().length > 0 && alice.tabs().indexOf('skill-property') === -1);
  const handed = write(CAROL, false);
  yes('D3 a write that changes nothing on the page hands the browser nothing', handed === 0);
}

// ------------------------- F. rent still owed on a place you no longer hold --
{
  // #3893: the deed went to somebody else and the debt stayed Alice's.
  W.arrears()[HOME] = [{ by: ALICE.pid, name: 'Alice', owed: 40, at: clock.t }];
  write(ALICE, true);
  const rows = (refs[ALICE.a][C.PROPERTY].panel || {}).property || [];
  yes('F1 somebody who holds nothing but owes on a place they held gets a row for it (' + JSON.stringify(rows) + ')',
      rows.length === 1 && rows[0].name === W.nameOf(HOME) && rows[0].mine === false && rows[0].owes === 40 &&
      rows[0].by === 'Carol' && !rows[0].keyed);
  yes('F2 Claims is one of their tabs', alice.tabs().indexOf('skill-property') !== -1);
  alice.open('skill-property');
  yes('F3 and the page says what they owe and who holds it now (' + alice.text() + ')', /Rent you still owePlaceOwedHeld byHoneyside40 goldCarol/.test(alice.text()));
  delete W.arrears()[HOME];
}

// The Claims page is the first thing to read an unused house after two weeks (#5058).
{
  clock.t += 15 * DAY;
  write(CAROL, true);
  const rows = (refs[CAROL.a][C.PROPERTY].panel || {}).property || [];
  const home = rows.find(r => r.b === HOME);
  yes('F4 the first look after a lapse shows all three weeks of rent as past rent',
      home && !home.mine && !home.by && home.owes === 150 && !W.claims()[HOME]);
  yes('F5 the page shows the old balance without having to open it twice',
      /Rent you still owePlaceOwedHeld byHoneyside150 gold/.test(carol.text()));
  W.claims()[HOME] = { by: CAROL.pid, name: 'Carol', at: clock.t, touched: clock.t };
  write(CAROL, true);
  const reclaimed = (refs[CAROL.a][C.PROPERTY].panel || {}).property || [];
  const homes = reclaimed.filter(r => r.b === HOME);
  yes('F6 claiming the house again keeps the earlier rent on the one home row',
      homes.length === 1 && homes[0].mine && homes[0].before === 150 && !homes[0].owes);
}

// A visit only moves the deadline when it gives the holder more time than staff did.
{
  const claim = W.claims()[HOME];
  const added = inDir(() => W.staff.addDays(HOME, 2));
  write(CAROL, true);
  const deadline = () => refs[CAROL.a][C.PROPERTY].panel.property.find(r => r.b === HOME).lapses;
  yes('F7 Claims shows the extra two days staff gave Carol', added.ok && deadline() === clock.t + 16 * DAY);
  claim.touched = clock.t + 3 * DAY;
  clock.t = claim.touched;
  write(CAROL, true);
  yes('F8 a later visit can move the deadline beyond the extension', deadline() === clock.t + 14 * DAY);
}

// --------------------------------------------------------- E. the source --
{
  const writer = between(gm, '  function writeState(', '\n  }\n') || '';
  yes('E3 writeState is where the server puts them, on the view', /view\.property = held;/.test(writer));
}

done();
}}}
