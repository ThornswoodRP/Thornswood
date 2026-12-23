// test-3156-map-calendar.js
//
// #3156. The in-game date, the season and the server clock show on the map
// menu (Patrick, 22 Oct 2026, on his page: C).
//
// Two halves, each run as it stands:
//
//   gamemode.js, the season block and THE DATE, THE SEASON AND THE SERVER
//   CLOCK ON THE MAP: over a stand-in mp, the calendar property is made for
//   its owner only, the pass sets it once on each person online and again only
//   when a season turns, and its client script hands the value to the front
//   once, and only once the front's hook is there.
//
//   thornswood-front.js, THE MAP'S CALENDAR: over a stand-in game, the strip
//   is drawn when MapMenu opens, says the game's day of the week and date
//   (#8450), the season, the server clock and the game hour with the clock it
//   is on (#9741), is written again only when a line changes, and is taken off
//   when the map closes. The page script it writes is run in a stand-in page.
//
// Read only, apart from its own temp folder.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { realmClock } = require('../../tests/stand-in-server.js');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const FRONT = process.env.FRONT || path.join(ROOT, 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(GM, 'utf8').split(CR).join('');
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function between(src, from, to) {
  const a = src.indexOf(from);
  if (a < 0) { return null; }
  const b = src.indexOf(to, a + from.length);
  return b < 0 ? null : src.slice(a, b);
}

const H = 3600000;
const WEEK = 7 * 24 * H;

// ------------------------------------------------------------- the server --

const seasonSrc = between(gm, '// ==== thornswood season ====', '// ==== end thornswood season ====');
const calSrc = between(gm, '// ==== thornswood map calendar ====', '// ==== end thornswood map calendar ====');
yes('the season block is in the gamemode', !!seasonSrc);
yes('the map calendar block is in the gamemode, after the season block',
  !!calSrc && gm.indexOf('// ==== thornswood map calendar ====') > gm.indexOf('// ==== end thornswood season ===='));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-3156-'));
const prevCwd = process.cwd();
process.chdir(tmp);

const made = {};
const sets = [];
let online = [];
// The realm's game clock, plain (on UTC) until staff set it (#9741), answering
// as the engine does: with the time now, never the anchor staff set.
let realmNow = 0;
let realm = realmClock(function () { return realmNow; });
global.mp = standInEngine({
  getRealmClock: function () { return realm.get(); },
  makeProperty: function (name, opts) { made[name] = opts; },
  get: function (id, key) { return (id === 0 && key === 'onlinePlayers') ? online.slice() : ''; },
  set: function (id, key, value) { sets.push({ id: id, key: key, value: value }); }
});
global.idOf = function () { return 0; };
global.WEATHER = { items: {} };
global.holdOfCell = function () { return null; };
global.nearestCapital = function () { return null; };
global.WORLDSPACES = { has: function () { return false; } };
// The season block reads the CLIMATE_CELLS table as it loads (#8984).
global.table = function () { return {}; };

const realLog = console.log;
const realSetInterval = global.setInterval;
const timers = [];
let C = null, S = null;
try {
  global.setInterval = function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; };
  global.require = require;
  console.log = function () { };
  if (seasonSrc && calSrc) {
    (0, eval)(seasonSrc);
    (0, eval)(calSrc);
  }
  S = global.__thornswoodSeason;
  C = global.__thornswoodCalendar;
} catch (e) {
  console.log = realLog;
  console.log('the blocks threw: ' + (e && e.stack || e));
} finally {
  console.log = realLog;
  global.setInterval = realSetInterval;
  delete global.require;
}
yes('both blocks load', !!S && !!C && typeof C.pass === 'function');

const prop = made.thornswoodCalendar;
yes('the calendar property is made, seen by its owner only, with a client script',
  !!prop && prop.isVisibleByOwner === true && prop.isVisibleByNeighbors === false &&
  typeof prop.updateOwner === 'string' && prop.updateOwner.length > 0 && prop.updateNeighbor === '');
yes('the pass runs on its own timer every 5 seconds', timers.length === 1 && timers[0].ms === 5000);

const EPOCH = Date.UTC(2026, 9, 20, 6, 0, 0);
if (S) { global.require = require; try { S.setEpoch(EPOCH); } finally { delete global.require; } }

yes('turnsAt is a week after the count for the first season, and each later one turns a week on',
  !!S && S.turnsAt(EPOCH) === EPOCH + WEEK && S.turnsAt(EPOCH + WEEK - 1) === EPOCH + WEEK &&
  S.turnsAt(EPOCH + WEEK) === EPOCH + 2 * WEEK && S.turnsAt(EPOCH + 3 * WEEK + 5) === EPOCH + 4 * WEEK &&
  S.turnsAt(EPOCH - 1000) === EPOCH + WEEK);

const now = EPOCH + 2 * WEEK + 4 * 24 * H;   // autumn, three days left
realmNow = now;
const v = C ? C.at(now) : null;
const zone = -new Date(now).getTimezoneOffset();
yes('the calendar is the season, the next one, when it turns, and the server zone',
  !!v && v.season === 'autumn' && v.next === 'winter' && v.turns === EPOCH + 3 * WEEK &&
  v.off === zone && typeof v.tz === 'string');
yes('the engine answers for a clock nobody set with the time now, not 0', realm.get().realMs === now && realm.get().gameMs === now);
yes('the plain realm clock says the game hour is on UTC (#9741)', !!v && v.clock === 'utc');
realm.set(now, now + 3 * H, 1);
yes('an hour staff set says so, at the normal rate too', !!C && C.at(now).clock === 'staff');
realm.set(now, now, 20);
yes('a rate staff set says so, from its first moment', !!C && C.at(now).clock === 'staff');
realmNow = now + 60000;
yes('and a minute later', !!C && C.at(realmNow).clock === 'staff');
realm.set(0, 0, 1);
yes('staff setting it back says UTC again', !!C && C.at(realmNow).clock === 'utc');
global.mp.getRealmClock = function () { return { realMs: now }; };
yes('an answer without the game time or the rate says neither', !!C && C.at(now).clock === '');
global.mp.getRealmClock = function () { return realm.get(); };
yes('the zone name is short or empty, never a sentence', !!v && /^([A-Za-z][A-Za-z0-9+:-]{1,8})?$/.test(v.tz));

online = [7, 9];
if (C) { C.pass(now); }
yes('the first pass sets it on everybody online',
  sets.length === 2 && sets[0].id === 7 && sets[1].id === 9 &&
  sets.every(function (s) { return s.key === 'thornswoodCalendar' && s.value.season === 'autumn'; }));
sets.length = 0;
if (C) { C.pass(now + 60000); }
yes('a pass with nothing changed sets nothing and asks the engine for nothing more', sets.length === 0);
online = [7, 9, 11];
if (C) { C.pass(now + 120000); }
yes('somebody who comes on gets it at the next pass, and only they do', sets.length === 1 && sets[0].id === 11);
sets.length = 0;
if (C) { C.pass(EPOCH + 3 * WEEK + 1000); }
yes('when the season turns, everybody online is told winter, then spring',
  sets.length === 3 && sets.every(function (s) { return s.value.season === 'winter' && s.value.next === 'spring'; }));
sets.length = 0;
online = [7];
if (C) { C.pass(EPOCH + 3 * WEEK + 2000); }
online = [7, 9];
if (C) { C.pass(EPOCH + 3 * WEEK + 3000); }
yes('somebody who went off and came back is set again once', sets.length === 1 && sets[0].id === 9);
sets.length = 0;
realm.set(realmNow, realmNow, 3);
if (C) { C.pass(EPOCH + 3 * WEEK + 4000); }
yes('when staff set the game clock, everybody online is told the hour is theirs',
  sets.length === 2 && sets.every(function (s) { return s.value.clock === 'staff'; }));
realm.set(0, 0, 1);

// The client script, the way the engine runs it: every update, ctx.value and
// ctx.state, sharing globalThis with the front.
function runScript(value, state) {
  new Function('ctx', prop.updateOwner)({ value: value, state: state, sp: {} });
}
const handed = [];
const state = {};
const val = v ? JSON.parse(JSON.stringify(v)) : {};
delete globalThis.thornswoodCalendar;
if (prop) { runScript(val, state); }
yes('with no front hook yet, nothing is marked as handed over', !state.thornswoodCalendar);
globalThis.thornswoodCalendar = function (x) { handed.push(x); };
if (prop) { runScript(val, state); runScript(val, state); runScript(val, state); }
yes('once the hook is there, the value is handed over once, not every update',
  handed.length === 1 && handed[0].season === 'autumn' && handed[0].next === 'winter' &&
  handed[0].turns === EPOCH + 3 * WEEK && handed[0].off === zone && handed[0].clock === 'utc');
const later = Object.assign({}, val, { season: 'winter', next: 'spring', turns: EPOCH + 4 * WEEK });
if (prop) { runScript(later, state); }
yes('a changed value is handed over again', handed.length === 2 && handed[1].season === 'winter');
delete globalThis.thornswoodCalendar;

process.chdir(prevCwd);
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { console.log('could not remove ' + tmp + ': ' + e); }

// -------------------------------------------------------------- the front --

const frontSrc = between(front, "  // ------------------------------------------------- the map's calendar --",
  "  // ------------------------------------------------ end the map's calendar --");
yes("the map's calendar is in the front plugin", !!frontSrc);

// 26 October 2026, a Monday: 302 whole days after Sundas 28 December 2025,
// the day the engine's TimeService counts GameDaysPassed from (#4661).
// GameHour (0x38) is 3:46 PM, the hour the engine sets from UTC (#9083).
const game = { 0x35: 205, 0x36: 9, 0x37: 26, 0x38: 15.77, 0x39: 302.65 };
const handlers = { menuOpen: [], menuClose: [], update: [] };
const written = [];
const logs = [];
const sp = {
  on: function (ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
  Game: { getFormEx: function (id) { return Object.prototype.hasOwnProperty.call(game, id) ? { id: id } : null; } },
  GlobalVariable: { from: function (f) { return f ? { getValue: function () { return game[f.id]; } } : null; } }
};
const T = { js: function (src) { written.push(src); return true; } };
function guard(name, fn) { return fn; }
function log() { logs.push(Array.prototype.join.call(arguments, ' ')); }

let F = null;
try {
  F = new Function('sp', 'T', 'guard', 'log',
    frontSrc + '\nreturn { ordinal: ordinal, clock12: clock12, lines: mapCalendarLines, untilWords: untilWords };')(sp, T, guard, log);
} catch (e) { console.log('the front section threw: ' + (e && e.stack || e)); }
yes("the map's calendar section loads", !!F);

yes('ordinals: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 31st',
  !!F && [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(F.ordinal).join(' ') ===
  '1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 31st');
yes('the clock is on twelve hours: 12:05 AM, 9:46 AM, 12:00 PM, 11:59 PM',
  !!F && F.clock12(0, 5) === '12:05 AM' && F.clock12(9, 46) === '9:46 AM' &&
  F.clock12(12, 0) === '12:00 PM' && F.clock12(23, 59) === '11:59 PM');
yes('how long until the season turns reads in days, then hours, then within the hour',
  !!F && F.untilWords(3 * 24 * H) === 'in 3 days' && F.untilWords(36 * H) === 'in 2 days' &&
  F.untilWords(5 * H) === 'in 5 hours' && F.untilWords(40 * 60000) === 'within the hour');

// The day of the week is GameDaysPassed's whole days, seven to a week from
// Sundas, as the game's own GetDayOfWeek takes it. Counted from Sundas 28
// December 2025, each day is the real day of the week.
{
  const names = ['Sundas', 'Morndas', 'Tirdas', 'Middas', 'Turdas', 'Fredas', 'Loredas'];
  let every = !!F;
  for (let i = 0; F && i < 14; i++) {
    const at = Date.UTC(2026, 9, 26 + i);
    game[0x39] = Math.round((at - Date.UTC(2025, 11, 28)) / (24 * H)) + 0.99;
    const line = F.lines(at)[0] || '';
    if (line.indexOf(names[new Date(at).getUTCDay()] + ', ') !== 0) { every = false; console.log('  ' + i + ': ' + line); }
  }
  yes('the date opens with the day of the week, the real one for two weeks of days, late in the day too', every);
  game[0x39] = 302;
  yes('midnight is already the new day', !!F && F.lines(0)[0] === 'Morndas, 26th of Frostfall, 4E 205');
  game[0x39] = 302.65;
  yes('nothing has been said to the log about the calendar yet',
    logs.filter(function (l) { return l.indexOf('map calendar') >= 0; }).length === 0);
}

function fire(ev, arg) { (handlers[ev] || []).forEach(function (fn) { fn(arg); }); }

// A stand-in page to run what the strip writes.
function page() {
  const nodes = {};
  const doc = {
    body: { appendChild: function (d) { nodes[d.id] = d; d.parentNode = { removeChild: function (x) { delete nodes[x.id]; } }; } },
    getElementById: function (id) { return nodes[id] || null; },
    createElement: function () { return { style: {}, innerHTML: '' }; }
  };
  return { doc: doc, nodes: nodes, run: function (src) { new Function('document', src)(doc); } };
}
const p = page();

// The real clock is what the front reads; the server says the box is 6 hours
// behind UTC, as Mountain summer time is.
const realNow = Date.now;
const t0 = Date.UTC(2026, 9, 26, 15, 46, 10);
let clockAt = t0;
Date.now = function () { return clockAt; };
try {
  fire('menuOpen', { name: 'InventoryMenu' });
  fire('update');
  yes('another menu draws nothing', written.length === 0);

  fire('menuOpen', { name: 'MapMenu' });
  fire('update');
  yes('the map opening draws the strip with the date alone before the server has said anything',
    written.length === 1 && written[0].indexOf('Morndas, 26th of Frostfall, 4E 205') >= 0 &&
    written[0].indexOf('Server clock') < 0);
  written.forEach(p.run);

  globalThis.thornswoodCalendar({ season: 'autumn', next: 'winter', turns: t0 + 3 * 24 * H, off: -360, tz: 'MDT', clock: 'utc' });
  clockAt = t0 + 1500;
  fire('update');
  const last = written[written.length - 1];
  const lines = F ? F.lines(clockAt) : [];
  const mine = -new Date(clockAt).getTimezoneOffset();
  yes('the strip says the date, the season and the server clock in Mountain time',
    written.length === 2 && lines[0] === 'Morndas, 26th of Frostfall, 4E 205' &&
    lines[1] === 'Autumn, winter in 3 days' &&
    lines[2].indexOf('Server clock 9:46 AM MDT') === 0);
  yes('the strip says the game hour and that it is on UTC, as the game shows it (#9741)',
    lines[3] === 'Game hour 3:46 PM, on UTC' && last.indexOf('Game hour 3:46 PM, on UTC') >= 0);
  yes('your own clock shows only when your zone is not the server\'s',
    mine === -360 ? lines[2] === 'Server clock 9:46 AM MDT' : / yours \d{1,2}:\d\d [AP]M$/.test(lines[2]));
  yes('the page script writes the strip by its own id with the season line in it', last.indexOf('Autumn, winter in 3 days') >= 0 &&
    last.indexOf('ts-map-calendar') >= 0);
  p.run(last);
  yes('run in a page, it leaves one strip with four lines',
    !!p.nodes['ts-map-calendar'] && (p.nodes['ts-map-calendar'].innerHTML.match(/<div>/g) || []).length === 4);
  const stripStyle = p.nodes['ts-map-calendar'] ? p.nodes['ts-map-calendar'].style.cssText : '';
  yes('the map strip leaves the centered local-map title clear',
    stripStyle.includes('right:calc(30 * var(--ts))') && !stripStyle.includes('left:50vw'));
  yes('a long calendar or clock line wraps before reaching the map title',
    stripStyle.includes('max-width:calc(280 * var(--ts))') && !stripStyle.includes('white-space:nowrap'));

  const before = written.length;
  clockAt = t0 + 3000; fire('update');
  clockAt = t0 + 4200; fire('update');
  yes('within the same minute nothing is written again', written.length === before);
  clockAt = t0 + 60000; fire('update');
  yes('the next minute is written', written.length === before + 1 &&
    written[written.length - 1].indexOf('Server clock 9:47 AM MDT') >= 0);

  game[0x37] = 'x';
  clockAt = t0 + 120000; fire('update');
  yes('a calendar that cannot be read leaves the date out and says so in the log once',
    written[written.length - 1].indexOf('Frostfall') < 0 &&
    logs.filter(function (l) { return l.indexOf('map calendar') >= 0; }).length === 1);
  game[0x37] = 26;

  // The game hour is read from the game, so midnight and late evening read
  // as the game has them, and a hour that cannot be read is left out.
  game[0x38] = 0.25;
  yes('a game hour just after midnight reads 12:15 AM', !!F && F.lines(clockAt)[3] === 'Game hour 12:15 AM, on UTC');
  game[0x38] = 23.999;
  yes('a game hour late in the day reads 11:59 PM', !!F && F.lines(clockAt)[3] === 'Game hour 11:59 PM, on UTC');
  game[0x38] = 15.77;
  globalThis.thornswoodCalendar({ season: 'autumn', next: 'winter', turns: t0 + 3 * 24 * H, off: -360, tz: 'MDT', clock: 'staff' });
  yes('a game hour staff set says so', !!F && F.lines(clockAt)[3] === 'Game hour 3:46 PM, set by staff');
  globalThis.thornswoodCalendar({ season: 'autumn', next: 'winter', turns: t0 + 3 * 24 * H, off: -360, tz: 'MDT', clock: '' });
  yes('before the server says which clock, the game hour shows alone', !!F && F.lines(clockAt)[3] === 'Game hour 3:46 PM');
  globalThis.thornswoodCalendar({ season: 'autumn', next: 'winter', turns: t0 + 3 * 24 * H, off: -360, tz: 'MDT', clock: 'utc' });
  game[0x38] = 30;
  yes('a game hour out of the day is left out', !!F && F.lines(clockAt).every(function (l) { return l.indexOf('Game hour') < 0; }));
  game[0x38] = 15.77;

  fire('menuClose', { name: 'MapMenu' });
  p.run(written[written.length - 1]);
  yes('the map closing takes the strip off', !p.nodes['ts-map-calendar']);
  const shut = written.length;
  clockAt = t0 + 180000; fire('update');
  yes('with the map shut nothing is drawn', written.length === shut);

  fire('menuOpen', { name: 'MapMenu' });
  clockAt = t0 + 181000; fire('update');
  yes('opening the map again draws it again at once', written.length === shut + 1);
} finally {
  Date.now = realNow;
  delete globalThis.thornswoodCalendar;
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
