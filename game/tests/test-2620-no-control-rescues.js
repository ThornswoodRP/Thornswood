// test-2620-no-control-rescues.js
//
// Issue #2620. The front plugin had two pieces that switched every control
// back on, without knowing who had switched them off: the controls watchdog
// (five seconds off with no menu open) and the stuck rescue (forty keys in
// five seconds without moving). The tester logs from 24 September to
// 16 October showed the watchdog fighting the mining furniture, fixed at the
// root by #843, and the rescue never catching a real lock; nothing in this
// tree switches a control off or turns AI driven on. Both are gone.
//
// This checks:
//   - neither piece, nor its state, counters or log lines, is in the plugin
//   - nothing in game\plugins switches a control on or off, and AI driven is
//     only touched by ownTheCharacter (which #2606 takes out for #2387)
//   - #2618's skip lines and enableAllBut went with the two pieces
//
// Run it against the plugin before the change with FRONT=<that file>: the
// removal cases fail there.
//
//   node game/tests/test-2620-no-control-rescues.js
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const FRONT = process.env.FRONT || path.join(ROOT, 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// Code only: block and line comments out, strings kept.
function code(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
}
const body = code(front);

// ---------------------------------------------------------------- the watchdog
yes('no controlsTick', !/\bcontrolsTick\b/.test(body));
yes("no update handler named 'controls'", body.indexOf("guard('controls'") < 0);
yes('no controlsOffNow, controlsSince or controlsTickAt',
    !/\b(controlsOffNow|controlsSince|controlsTickAt)\b/.test(body));
yes('no cached controls read for a tick (readControls, controlsCached)',
    !/\breadControls\s*\(/.test(body) && !/\bcontrolsCached(At)?\b/.test(body));
yes('no "turned them back on" line', front.indexOf('turned them back on') < 0);
yes('no "tried to turn controls back on" line', front.indexOf('tried to turn controls back on') < 0);

// ------------------------------------------------------------ the stuck rescue
yes("no update handler named 'stuck'", body.indexOf("guard('stuck'") < 0);
yes('no stuckKeys, stuckMoveKeys, stuckAt, stuckPos or lastRescue',
    !/\b(stuckKeys|stuckMoveKeys|stuckAt|stuckPos|lastRescue)\b/.test(body));
yes('no lastActivateAt (only the rescue read it)', !/\blastActivateAt\b/.test(body));
yes('no "stuck: N keys" or "not calling it stuck" line',
    front.indexOf("say('stuck: '") < 0 && front.indexOf('not calling it stuck') < 0);

// ------------------------------------------- nothing switches controls itself
const PLUGINS = path.join(ROOT, 'game', 'plugins');
const files = process.env.FRONT ? [FRONT] :
  fs.readdirSync(PLUGINS).filter(function (n) { return /\.js$/.test(n); })
    .map(function (n) { return path.join(PLUGINS, n); });
const switches = [];
const aiDriven = [];
files.forEach(function (f) {
  const c = code(fs.readFileSync(f, 'utf8').split(CR).join(''));
  if (/\b(enablePlayerControls|disablePlayerControls)\s*\(/.test(c)) { switches.push(path.basename(f)); }
  const m = c.match(/\bsetPlayerAIDriven\s*\(/g);
  if (m) { aiDriven.push(path.basename(f) + ' x' + m.length); }
});
yes('no plugin in game\\plugins calls enablePlayerControls or disablePlayerControls' +
    (switches.length ? ' (' + switches.join(', ') + ')' : ''), switches.length === 0);

// ownTheCharacter's own heartbeat is #2387's to take out (#2606). Until that
// lands it is the only place left that touches AI driven.
const own = (function () {
  const a = body.indexOf('function ownTheCharacter(');
  if (a < 0) { return ''; }
  const b = body.indexOf('\n  }\n', a);
  return b < 0 ? '' : body.slice(a, b);
})();
const aiOutsideOwn = (body.match(/\bsetPlayerAIDriven\s*\(/g) || []).length -
                     (own.match(/\bsetPlayerAIDriven\s*\(/g) || []).length;
yes('setPlayerAIDriven is called nowhere in the front plugin but ownTheCharacter (got ' +
    aiOutsideOwn + ' outside it; files: ' + (aiDriven.join(', ') || 'none') + ')', aiOutsideOwn === 0);

yes('enableAllBut is gone with the two pieces that called it', !/\benableAllBut\b/.test(body));
yes('no held-control filter is left over from the watchdog',
    !/readControls\(\)\.filter/.test(body) && !/enableAllBut\(held/.test(body));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail === 0 ? 0 : 1;
