// test-9519-sawmill.js
//
// #9519 ("Sawmills don't work"). Patrick, 20 Dec 2026, page answer A:
// design it, logs into firewood. A press on a lumber mill's log pile
// (ResourceObjectSawmill, Skyrim.esm 071c47) saws one log into firewood for
// a Woodwright, with a Charburner at novice; the mill is the tool, so no axe
// is asked for; one mill saws one log at a time.
//
// This lifts the sawmill block out of game/gamemode.js and runs it against
// stand-ins for the reach, the half gate, the pack and the work count:
//   W1  a Woodwright in reach gets SAW.perLog firewood and one piece of work;
//   W2  out of reach, or not a Woodwright, gets nothing and is told why;
//   W3  a second press on the same mill while it saws gets nothing and the
//       seconds left, and another mill saws at once; after SAW.logMs it saws
//       again;
//   W4  the activate handler sends a sawmill press here, and the base is one
//       the client leaves to the server (serverFirstBases).
//
// Read only.
const fs = require('fs');
const path = require('path');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = src.indexOf('const SAWMILLS = [');
const b = a < 0 ? -1 : src.indexOf('\n}\n', src.indexOf('function sawLog(', a));
yes('the sawmill block is in the gamemode', a >= 0 && b > a);
if (a >= 0 && b > a) {
  const state = { now: 1000, reach: true, gate: null, pack: [], work: [], gathered: [] };
  const api = new Function('Date', 'withinResourceReach', 'halfGate', 'addItem', 'economyGathered', 'creditWork', 'ITEMS',
    src.slice(a, b + 3) + '\nreturn { SAW: SAW, SAWMILLS: SAWMILLS, isSawmill: isSawmill, sawLog: sawLog };')(
    { now: () => state.now },
    () => state.reach,
    (actor, half, rank) => (half === 'woodwright' && rank === 'novice' ? state.gate : 'wrong gate'),
    (actor, item, n) => { state.pack.push([actor, item, n]); return true; },
    (actor, item, n) => { state.gathered.push([actor, item, n]); },
    (actor, key) => { state.work.push([actor, key]); return ''; },
    { firewood: 'firewood' });

  yes('W0 the one sawmill base is the log pile', api.isSawmill('71c47:Skyrim.esm') && !api.isSawmill('7022e:Skyrim.esm'));
  const line = api.sawLog(7, 100);
  yes('W1 a Woodwright in reach gets a log of firewood',
    JSON.stringify(state.pack) === JSON.stringify([[7, 'firewood', api.SAW.perLog]]) &&
    line === 'The saw cuts a log into ' + api.SAW.perLog + ' firewood.');
  yes('W1 and one piece of Woodwright work, gathered once',
    JSON.stringify(state.work) === '[[7,"woodwright"]]' && state.gathered.length === 1);

  state.now += 1000;
  const busy = api.sawLog(8, 100);
  yes('W3 a second press on the same mill while it saws gets nothing and the seconds left',
    state.pack.length === 1 && busy === 'The saw is still cutting the last log. Try again in 7 seconds.');
  api.sawLog(8, 101);
  yes('W3 another mill saws at once', state.pack.length === 2);
  state.now += api.SAW.logMs;
  api.sawLog(8, 100);
  yes('W3 and the first saws again once its log is done', state.pack.length === 3);

  state.reach = false;
  yes('W2 out of reach gets nothing', api.sawLog(9, 102) === 'Come closer to the sawmill.' && state.pack.length === 3);
  state.reach = true; state.gate = 'Only a Woodwright.';
  yes('W2 nor does somebody the half gate refuses', api.sawLog(9, 103) === 'Only a Woodwright.' && state.pack.length === 3);
}

yes('W4 the activate handler sends a sawmill press to sawLog',
  /else if \(isSawmill\(baseDesc\)\) message = sawLog\(casterRefrId, refrId\);/.test(src));
yes('W4 the client leaves the sawmill to the server before it acts',
  /for \(let i = 0; i < SAWMILLS\.length; i\+\+\) \{ add\(SAWMILLS\[i\]\); \}/.test(src));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
