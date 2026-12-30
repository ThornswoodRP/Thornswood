'use strict';
// test-10646-season-turn.js
//
//     node game/tests/test-10646-season-turn.js
//
// A season staff pick on Staff, World, Time and weather counts from the
// moment they pick it, and the time before keeps the season it had (#10646).
// The pick used to move the season's one start time (setEpoch), and every
// past moment was read again against it: a crop sown in winter grew the
// winter days when staff picked spring, and an expert crop sown in spring
// lost its spring days when they picked winter. Farming works growth out from
// the sowing time on every read, so the change reached back in time.
//
// The season block of the built game/gamemode.js is run over a stand-in mp
// in a temp folder, with Date.now held where each case needs it. Staff's
// pick is turnTo, as staff-world.ts calls it.
//
// Read only, apart from its own temp folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const writeWhole = require('../../tests/fixtures/write-whole');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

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

const DAY = 24 * 3600000, WEEK = 7 * DAY;
const seasonSrc = between(gm, '// ==== thornswood season ====', '// ==== end thornswood season ====');
yes('the season block is in the gamemode', !!seasonSrc);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-10646-'));
const prevCwd = process.cwd();
process.chdir(tmp);
global.mp = standInEngine({ writeFileWhole: writeWhole, makeProperty: function () {}, get: function () { return ''; }, set: function () {} });
global.idOf = function () { return 0; };
global.WEATHER = { items: {} };
global.holdOfCell = function () { return null; };
global.nearestCapital = function () { return null; };
global.WORLDSPACES = { has: function () { return false; } };
global.table = function () { return {}; };

const realNow = Date.now, realLog = console.log, realSetInterval = global.setInterval;
let clock = Date.UTC(2026, 10, 2, 6, 0, 0);
Date.now = function () { return clock; };
function load() {
  delete global.__thornswoodSeasonState;
  delete global.__thornswoodSeason;
  global.require = require;
  global.setInterval = function () { return 0; };
  console.log = function () {};
  try { (0, eval)(seasonSrc); }
  finally { console.log = realLog; global.setInterval = realSetInterval; }
  return global.__thornswoodSeason;
}
function days(ms) { return Math.round(ms / DAY * 100) / 100; }

let S = null;
try {
  S = seasonSrc ? load() : null;
  yes('the season block loads', !!S && typeof S.grownMs === 'function');
  yes('staff have a pick that counts from now (turnTo)', !!S && typeof S.turnTo === 'function');

  if (S && typeof S.turnTo === 'function') {
    // A. Winter, a crop sown at its start; three days on, staff pick spring.
    const E = clock;
    S.setEpoch(E);
    const sow = E + 3 * WEEK;
    clock = sow + 3 * DAY;
    yes('A  three days into winter the crop has not grown', S.seasonAt(clock) === 'winter' && S.grownMs(sow, clock, 'novice') === 0);
    yes('A  staff pick spring from now', S.turnTo(clock) === true && S.seasonAt(clock) === 'spring');
    yes('A  the winter days before the pick are still winter', S.seasonAt(clock - DAY) === 'winter');
    yes('A  and the crop has still not grown (' + days(S.grownMs(sow, clock, 'novice')) + ' days)', S.grownMs(sow, clock, 'novice') === 0);
    yes('A  a day into the new spring it has grown that day', days(S.grownMs(sow, clock + DAY, 'novice')) === 1);
    yes('A  the new spring turns a week after the pick', S.turnsAt(clock) === clock + WEEK);

    // B. Spring, an expert crop sown at its start; three days on, staff pick winter.
    const E2 = clock + 30 * DAY;
    S.setEpoch(E2);
    clock = E2 + 3 * DAY;
    yes('B  three days into spring the expert crop has grown three days', days(S.grownMs(E2, clock, 'expert')) === 3);
    yes('B  staff pick winter from now', S.turnTo(clock - 3 * WEEK) === true && S.seasonAt(clock) === 'winter');
    yes('B  the spring days before the pick are still spring', S.seasonAt(clock - DAY) === 'spring');
    yes('B  and the crop keeps its three days (' + days(S.grownMs(E2, clock, 'expert')) + ')', days(S.grownMs(E2, clock, 'expert')) === 3);
    yes('B  a day into the winter it has grown no more', days(S.grownMs(E2, clock + DAY, 'expert')) === 3);

    // C. A restart reads both counts back.
    const before = S.grownMs(E2, clock + DAY, 'expert'), seasonBefore = S.seasonAt(clock - DAY);
    S = load();
    yes('C  after a restart the time before the pick is still spring and the crop still has its days',
      S.seasonAt(clock - DAY) === seasonBefore && S.grownMs(E2, clock + DAY, 'expert') === before && S.seasonAt(clock) === 'winter');
  }
} catch (e) {
  yes('the season block runs: ' + String((e && e.stack) || e).split('\n')[0], false);
} finally {
  Date.now = realNow;
  delete global.require;
  process.chdir(prevCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
}

const staffWorld = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'staff-world.ts'), 'utf8');
yes('Time and weather picks a season with turnTo', /season\.turnTo\(Date\.now\(\)-index\*season\.WEEK\)/.test(staffWorld) && !/season\.setEpoch\(/.test(staffWorld));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
