'use strict';
// test-10645-night-game-clock.js
//
//     node game/tests/test-10645-night-game-clock.js
//
// The needs block's night is the hour of the sky. The sky is painted from the
// realm clock (the engine's GameClock::RealmClock, sent to every client as it
// connects), which is UTC until staff set the hour or the rate on Staff,
// World, Time and weather. The needs block took the night from the real UTC
// hour, so with the hour set to 23:00 at noon UTC the temperature meter
// counted a clear day's sun under a night sky and left out the night's cold
// (#10645). It now reads the realm clock's game time (gameNowMs).
//
// The built game/gamemode.js is read, its gameNowMs and nightNow are run in a
// vm against a stand-in mp.getRealmClock that answers the way the engine's
// GetRealmClock does (gameMs is the anchor's game time plus the real time
// since it, times the rate), with the clock set the way staff-world.ts
// setClock sets it.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function fnText(head) {
  const a = gm.indexOf(head);
  if (a < 0) { return null; }
  const b = gm.indexOf('\n  }\n', a);
  return b < 0 ? null : gm.slice(a, b + 4);
}
const gameNowText = fnText('  function gameNowMs() {');
const nightText = fnText('  function nightNow(now) {');
const from = Number((/nightFrom: (\d+)/.exec(gm) || [])[1]);
const until = Number((/nightUntil: (\d+)/.exec(gm) || [])[1]);
yes('the needs block has gameNowMs and nightNow', !!gameNowText && !!nightText);
yes('night runs from nightFrom to nightUntil (20 to 6)', from === 20 && until === 6);

// The engine's RealmClock::AtRealMs and ScampServer::GetRealmClock.
function realmClock(anchor, realNow) {
  return {
    getRealmClock: function () {
      const now = realNow();
      const game = anchor.realMs === 0 ? now : anchor.gameMs + Math.max(0, now - anchor.realMs) * anchor.rate;
      return { realMs: now, gameMs: game, rate: anchor.rate };
    },
  };
}
// staff-world.ts setClock 'hour': keep the game day, set the hour and minute.
function setHour(current, hh, mm) {
  return { realMs: current.realMs, rate: current.rate,
    gameMs: Math.floor(current.gameMs / 86400000) * 86400000 + (hh * 60 + mm) * 60000 };
}

function nightWith(mp, utcNow) {
  const ctx = { NEEDS: { weather: { nightFrom: from, nightUntil: until } }, DAY_MS: 86400000, HOUR_MS: 3600000,
    Number: Number, Date: { now: function () { return utcNow; } } };
  if (mp) { ctx.mp = mp; }
  vm.createContext(ctx);
  vm.runInContext(gameNowText + '\n' + nightText + '\nthis.night = nightNow(gameNowMs());', ctx);
  return ctx.night;
}

if (gameNowText && nightText) {
  const noon = Date.UTC(2026, 11, 28, 12, 0, 0);
  const plain = { realMs: 0, gameMs: 0, rate: 1 };
  yes('on the plain clock, noon UTC is day', nightWith(realmClock(plain, () => noon), noon) === false);
  yes('on the plain clock, 9 PM UTC is night', nightWith(realmClock(plain, () => noon + 9 * 3600000), noon + 9 * 3600000) === true);

  const late = setHour({ realMs: noon, gameMs: noon, rate: 1 }, 23, 0);
  [0, 30, 90].forEach(function (mins) {
    const now = noon + mins * 60000;
    yes('staff set 23:00 at noon UTC; ' + mins + ' minutes on, the night sky is night to the needs',
      nightWith(realmClock(late, () => now), now) === true);
  });

  const midnight = Date.UTC(2026, 11, 28, 2, 0, 0);
  const morning = setHour({ realMs: midnight, gameMs: midnight, rate: 1 }, 10, 0);
  yes('staff set 10:00 at 2 AM UTC; the day sky is day to the needs', nightWith(realmClock(morning, () => midnight), midnight) === false);

  const fast = { realMs: noon, gameMs: Date.UTC(2026, 11, 28, 18, 0, 0), rate: 4 };
  yes('at four times the rate from 18:00, an hour on is 22:00 and night', nightWith(realmClock(fast, () => noon + 3600000), noon + 3600000) === true);

  yes('an engine with no getRealmClock paints from UTC, so noon UTC is day', nightWith(null, noon) === false);
}

const calls = gm.match(/nightNow\((?:gameNowMs\(\)|[^)]*)\)/g) || [];
const uses = calls.filter(function (c) { return c !== 'nightNow(now)'; });
yes('every use of nightNow reads the realm clock (' + uses.join(', ') + ')',
  uses.length > 0 && uses.every(function (c) { return c === 'nightNow(gameNowMs())'; }));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
