// test-8978-hall-door-walk.js
//
// #8978 and #8979, the 13 Dec Main playtest. "Location hold select menu pops
// up a few more times after i click Choose at Door", and "went to Choose
// Whiterun door and it put me back in the menu". The first hold doors (#8016)
// ended the walk at every door press and pushed the panel open on Review, so
// the move waited on a Confirm; the tester was by the Whiterun door at 12:41:21
// PM and the panel they were put back in sent Dawnstar six seconds later.
//
// This lifts the real chargen tick and its steps, the chargen block's handle,
// the rules and the character block, as test-1730-forced-panel.js does, and
// runs them over one store at the real tick, with the nine hold doors in the
// load order. The client's half is the property's own script every frame and
// the page's real applyHallDoorView (thornswood-skills.js), whose begin sends
// what Review's Confirm sends.
//
// Done when Choose at a door puts the panel down and it stays down while
// walking, and a hold door sends the character to that hold's start with the
// panel never opened again. GM and UI point it at other copies of gamemode.js
// and thornswood-skills.js, which is how it was shown to fail before the fix.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = process.env.GM || path.join(__dirname, '..', '..', 'game', 'gamemode.js');
// A table the cloud's newest content build does not hold yet is read as empty:
// none of them is on the creation path.
const gm = fs.readFileSync(SRC, 'utf8').replace(/\btable\('([A-Z][A-Z0-9_]*)'\)/g, function (a, n) { try { return fs.readFileSync(require('../../tests/gamemode-tables.js').file(n), 'utf8').split('\n').join(''); } catch (e) { return '{}'; } }).replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(src, a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return (i >= 0 && j >= 0) ? src.slice(i, j + b.length) : null;
}
function fnOf(head) {
  const a = gm.indexOf(head);
  const b = a < 0 ? -1 : gm.indexOf('\n}\n', a);
  return (a >= 0 && b >= 0) ? gm.slice(a, b + 2) : null;
}
function num(name) {
  const m = new RegExp('\nconst ' + name + ' = (\\d+);').exec(gm);
  return m ? Number(m[1]) : null;
}

// ------------------------------------------------------- lifted by text --
const RULES = between(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const CHARACTER = between(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
const SPELLON = between(gm, 'function spellOn(actorId, spellDesc, on) {', '\n}\n');
const HANDLE = between(gm, '\nglobalThis.__thornswoodChargen = {', '\n};\n');
const FNS = {
  faceMark: fnOf('function faceMark(a) {'),
  hasStoredAppearance: fnOf('function hasStoredAppearance(a) {'),
  publishedForOthers: fnOf('function publishedForOthers(actorId) {'),
  chargenOf: fnOf('function chargenOf(actorId) {'),
  setChargen: fnOf('function setChargen(actorId, state) {'),
  tellOnce: fnOf('function tellOnce(actorId, step, text) {'),
  heldTown: fnOf('function heldTown(townKey) {'),
  townsForPanel: fnOf('function townsForPanel() {'),
  hallDoorForms: fnOf('function hallDoorForms() {'),
  hallDoorView: fnOf('function hallDoorView(actorId) {'),
  setHallDoorWalk: fnOf('function setHallDoorWalk(actorId, walking) {'),
  activateHallDoor: fnOf('function activateHallDoor(refrId, actorId, baseDesc) {'),
  sendToHall: fnOf('function sendToHall(actorId) {'),
  beginAppearance: fnOf('function beginAppearance(actorId) {'),
  startingProvisions: fnOf('function startingProvisions() {'),
  startingBasics: fnOf('function startingBasics(actorId) {'),
  giveShift: fnOf('function giveShift(actorId) {'),
  beginChoosing: fnOf('function beginChoosing(actorId, state, why) {'),
  openCreation: fnOf('function openCreation(actorId) {'),
  arriveAt: fnOf('function arriveAt(actorId, townKey) {'),
  chargenTick: fnOf('function chargenTick() {')
};
const NUMS = ['CHARGEN_TICK_MS', 'SETTLE_MS', 'NUDGE_MS', 'MOVED_ENOUGH_MS', 'MOVED_UNITS',
  'MOVED_DEGREES', 'CHOOSE_REMIND_MS', 'CHOOSE_LATER_MS', 'GIVEUP_MS', 'FACE_SEEN_MS', 'FACE_CAP_MS'];
const K = {};
for (const n of NUMS) { K[n] = num(n); }
const PROP = (/\nconst CHARGEN_PROPERTY = '([^']+)';/.exec(gm) || [])[1] || null;
const HALL_SRC = (/\nconst HALL = (\{[\s\S]*?\n\});/.exec(gm) || [])[1] || null;
let CHARGEN = null;
{
  const m = /\nconst CHARGEN = (\{.*\});\n/.exec(gm);
  try { CHARGEN = m ? JSON.parse(m[1]) : null; } catch (e) { CHARGEN = null; }
}
const missing = Object.keys(FNS).filter(function (k) { return !FNS[k]; })
  .concat(NUMS.filter(function (n) { return K[n] === null; }))
  .concat(RULES ? [] : ['progression']).concat(CHARACTER ? [] : ['character'])
  .concat(SPELLON ? [] : ['spellOn']).concat(HANDLE ? [] : ['__thornswoodChargen'])
  .concat(PROP ? [] : ['CHARGEN_PROPERTY']).concat(HALL_SRC ? [] : ['HALL'])
  .concat(CHARGEN ? [] : ['CHARGEN']);
yes('the chargen tick, its steps, its handle, the rules and the character block are where this reads them' +
    (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), missing.length === 0);
if (missing.length) { done(); } else {

const HALL = new Function('return ' + HALL_SRC)();
const PASSAGES = CHARGEN.towns;
const SHIFT = CHARGEN.shift;
const TOWN_BY_KEY = {};
for (const desc in PASSAGES) { TOWN_BY_KEY[PASSAGES[desc].key] = desc; }
const TICK = K.CHARGEN_TICK_MS;

// ------------------------------------------------------------ the store --
/* Every actor's properties, as the engine keeps them across a restart. */
const store = {};
/* The game of each actor that has one. */
const clients = {};
let charProp = '';

/*
  One server process over the store: the chargen block, the rules and the
  character block in one context, the way gamemode.js puts them in one file.
  A second one over the same store is a restart.
*/
function server(t0) {
  const S = { clock: t0, online: [], said: [], lines: [] };
  const ids = {};
  function idOf(desc) {
    if (!desc) { return 0; }
    if (!ids[desc]) { ids[desc] = 0x1000 + Object.keys(ids).length; }
    return ids[desc];
  }
  const mp = {
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return S.online.slice(); }
      const p = store[id] || {};
      return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined;
    },
    // The engine sends every write to the owner, with no comparison
    // (CustomPropertyBinding::Set in the fork).
    set: function (id, key, value) {
      (store[id] = store[id] || {})[key] = JSON.stringify(value);
      if (key === charProp && clients[id]) { clients[id].receive(store[id][key]); }
    },
    setRaceMenuOpen: function () { },
    getIdFromDesc: idOf,
    getDescFromId: function (id) { return (id >>> 0).toString(16); },
    lookupEspmRecordById: function (id) { const d = Object.keys(ids).find(function (k) { return ids[k] === id; }) || ''; for (const t in CHARGEN.hallDoors) { if (CHARGEN.hallDoors[t].ref === d) return { record: { type: 'REFR' } }; if (CHARGEN.hallDoors[t].base === d) return { record: { type: 'ACTI' } }; } return null; },
    callPapyrusFunction: function () { return undefined; }
  };
  const FakeDate = function () { return new Date(S.clock); };
  FakeDate.now = function () { return S.clock; };
  const ctx = {
    mp: mp, Date: FakeDate, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number,
    Math: Math, Buffer: Buffer, isFinite: isFinite, parseInt: parseInt, Infinity: Infinity,
    console: { log: function () { }, error: function () { } },
    guard: function (name, fn) { return fn; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    setTimeout: function () { return 1; },
    HALL: HALL, SHIFT: SHIFT, RIEKLING_SHIFT: CHARGEN.rieklingShift, PASSAGES: PASSAGES, TOWN_BY_KEY: TOWN_BY_KEY, CHARGEN: CHARGEN,
    CHARGEN_PROPERTY: PROP, CHARGEN_ENABLED: true,
    idOf: idOf,
    closeRaceMenu: function () { }, resolveArrival: function () { return null; },
    say: function (id, text) { S.said.push({ id: id, text: String(text) }); },
    notify: function () { },
    log: function () { },
    giveTool: function () { return null; },
    INSTRUMENT_SPELL: '9456:PlayFluteLuteDrum.esp'
  };
  for (const n of NUMS) { ctx[n] = K[n]; }
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(require('../../tests/fixtures/form-desc-helpers') + 'const firstSeen = new Map();\nlet hallDoorRecords;\n' +
    Object.keys(FNS).map(function (k) { return FNS[k]; }).join('\n') + HANDLE, ctx, { filename: 'gamemode.js chargen' });
  vm.runInContext(SPELLON, ctx, { filename: 'gamemode.js spellOn' });
  vm.runInContext(RULES, ctx, { filename: 'gamemode.js rules' });
  vm.runInContext(CHARACTER, ctx, { filename: 'gamemode.js character' });
  const C = ctx.__thornswoodCharacter;
  charProp = C.PROPERTY;
  S.ctx = ctx;
  S.C = C;
  S.chargen = ctx.__thornswoodChargen;
  /* A line the page sent through the front reaches the server as chat. */
  S.chat = function (id, line) { S.lines.push({ id: id, line: line }); };
  /*
    One tick at the real interval: the lines that came in since the last one,
    the chargen tick, and three frames of every game.
  */
  S.step = function () {
    const lines = S.lines.splice(0);
    for (const l of lines) {
      const parts = l.line.split(/\s+/);
      C.command(parts[0], parts, l.id, Number(mp.get(l.id, 'profileId')) || 0, function () { });
    }
    S.clock += TICK;
    vm.runInContext('chargenTick()', ctx);
    for (const id in clients) { clients[id].frames(3); }
  };
  S.run = function (n) { for (let i = 0; i < n; i++) { S.step(); } };
  S.runFor = function (ms) { S.run(Math.ceil(ms / TICK)); };
  S.join = function (id, desc, pid) {
    mp.set(id, 'worldOrCellDesc', desc);
    mp.set(id, 'profileId', pid);
    mp.set(id, 'inventory', { entries: [] });
    mp.set(id, 'pos', [0, 0, 0]);
    mp.set(id, 'angle', [0, 0, 0]);
    if (S.online.indexOf(id) < 0) { S.online.push(id); }
  };
  S.face = function (id) { mp.set(id, 'appearance', { raceId: 7, name: 'made' }); };
  S.stage = function (id) { return (S.chargen.isChoosing(id) ? 'choosing' : ((mp.get(id, PROP) || {}).stage)); };
  S.mp = mp;
  return S;
}
function stored(id) { return JSON.parse(store[id][charProp]); }

// ------------------------------------------------------------ the client --
/*
  One person's game. skymp5-client parses each property write into a fresh
  value on the character's model (remoteServer.ts, onUpdatePropertyMessage),
  and calls the property's script with whatever value is there on every
  frame (gamemodeUpdateService.ts, onUpdate). ctx.state lives as long as the
  game does. The page is the K panel, in by the time the face is done.
*/
const SKILLS = fs.readFileSync(process.env.UI || path.join(__dirname, '..', 'ui', 'thornswood-skills.js'), 'utf8').replace(/\r/g, '');
const APPLY = (/^  function applyHallDoorView\([^\n]*\{[\s\S]*?^  }/m.exec(SKILLS) || [])[0] || null;

function client(srv, id) {
  const script = new Function('ctx', srv.C.updateOwnerScript());
  const c = { id: id, value: undefined, handed: 0, srv: srv };
  const page = { opened: 0, got: [], picked: {}, begun: [] };
  function tell(what, extra) {
    // thornswood-front.js: 'skills:refresh' and 'skills:pick X' go to the server as /pick lines.
    if (what === 'refresh') { c.srv.chat(id, '/pick refresh'); }
    if (what === 'pick') { c.srv.chat(id, '/pick ' + extra); }
  }
  /* The page's own words, where applyHallDoorView reads them. */
  const pg = {
    mine: null, root: { className: 'gone' },
    creating: function () { return !!(pg.mine && pg.mine.creating); },
    haveHome: function () { return !!(pg.mine && pg.mine.home); },
    choose: function (sec, row) { page.picked[sec] = row; },
    goTo: function (sec) { page.section = sec; },
    // Review's Begin: the marks, then the town, the last pick.
    begin: function () { page.begun.push(page.picked.home); tell('pick', 'town ' + page.picked.home); },
    tell: tell
  };
  vm.createContext(pg);
  vm.runInContext(APPLY || '', pg);
  Object.defineProperty(page, 'up', { get: function () { return pg.root.className !== 'gone'; } });
  const win = {};
  win.window = win;
  vm.createContext(win);
  win.thornswoodSkills = {
    open: function () {
      if (page.up) { return; }
      if (pg.creating() && pg.mine.hallDoors && pg.mine.hallDoors.walking) { return; }
      pg.root.className = '';
      page.opened++;
      tell('refresh');
    },
    setData: function (table, got) {
      const before = pg.mine;
      pg.mine = (got && got.panel && typeof got.panel === 'object') ? got.panel : got;
      page.mine = pg.mine;
      pg.applyHallDoorView(before);
      page.got.push(JSON.stringify(pg.mine));
    }
  };
  const ctx = { value: undefined, state: {},
    sp: { browser: { executeJavaScript: function (src) { c.handed++; vm.runInContext(src, win); } } } };
  c.receive = function (raw) { c.value = JSON.parse(raw); };
  c.frames = function (n) {
    for (let i = 0; i < n; i++) {
      if (c.value === undefined) { continue; }
      ctx.value = c.value;
      script(ctx);
    }
  };
  c.page = page;
  clients[id] = c;
  if (store[id] && store[id][charProp]) { c.receive(store[id][charProp]); }
  return c;
}

const T0 = 1800000000000;
const ME = 0xff000058, PID = 744947683;
const SETTLE_TICKS = Math.ceil(K.SETTLE_MS / TICK) + 4;


yes('the page\'s applyHallDoorView is where this reads it', !!APPLY);

const srv = server(T0);
srv.join(ME, HALL.desc, PID);
srv.mp.set(ME, 'pos', HALL.pos);
const me = client(srv, ME);
srv.run(SETTLE_TICKS);
srv.face(ME);
srv.run(4);
yes('A1 the face is made: choosing, the panel opened by itself, and Choose at a door is offered',
  srv.stage(ME) === 'choosing' && me.page.up && me.page.opened === 1 && !!(me.page.mine.hallDoors));

// Choose at a door ('/pick halldoor walk').
srv.chat(ME, '/pick halldoor walk');
srv.run(2);
yes('A2 Choose at a door puts the panel down', !me.page.up && me.page.mine.hallDoors.walking === true);
srv.runFor(3 * K.CHOOSE_REMIND_MS + 4 * TICK);
yes('A3 and it stays down while walking, through three reminders (#8978)', !me.page.up && me.page.opened === 1);

// Walk to the Whiterun door and press it.
const door = CHARGEN.hallDoors.whiterun;
const doorRef = srv.ctx.idOf(door.ref);
srv.mp.set(doorRef, 'worldOrCellDesc', HALL.desc);
srv.mp.set(doorRef, 'pos', door.pos);
srv.mp.set(ME, 'pos', [door.pos[0] + 30, door.pos[1] + 95, door.pos[2]]);
yes('A4 the Whiterun door is a hold door the server knows', srv.chargen.activateHallDoor(doorRef, ME, door.base) === true);
srv.run(4);
const start = PASSAGES[TOWN_BY_KEY.whiterun].start;
const spawn = srv.mp.get(ME, 'spawnPoint') || {};
yes('A5 the door sent Review\'s picks with its hold, once', me.page.begun.length === 1 && me.page.begun[0] === 'whiterun');
yes('A5 and the character is done and placed at Whiterun\'s start (#8979)',
  srv.stage(ME) === 'done' && spawn.cellOrWorldDesc === start.desc &&
  JSON.stringify(spawn.pos) === JSON.stringify(start.pos));
yes('A6 and the panel never opened again on the way (#8978)', me.page.opened === 1);

done();
}
