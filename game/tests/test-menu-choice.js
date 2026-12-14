// test-menu-choice.js
//
// Choosing a character at the main menu has to actually get you into the world.
//
// WHAT WAS REPORTED, twice, by a playtester and then by Djinn: "click make a
// new character and than are stuck on the main menu with selector menu gone".
// The selector vanishes and the game never loads.
//
// WHY. The pick travels from the page to skymp5-client as a browserMessage.
// skymp5-client's AuthService acted on it only while it waited for one, from
// authNeeded on, so a pick made before that was dropped. thornswood-front.js
// heard the same message, acked the page, the page went quiet, and the pick
// was gone. The front then said the pick again every two seconds until the
// world loaded, to cover that gap.
//
// #8178: the engine (fork commit c5ff1ae) holds a pick that comes before
// authNeeded and takes it when authNeeded comes, so the pick is said once.
// What stays in the front is the watch: it ends when the client took the
// choice, never says the pick again, and writes one line with the diagnosis
// when the world never loads.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const SRC = process.env.FRONT ||
            path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const START = '  const MENU_TAKEN_WITHIN = ';
const END = '\n  }\n';
const a = src.indexOf(START);
const b = a < 0 ? -1 : src.indexOf(END, src.indexOf('function watchChoiceTaken', a));
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the plugin watches that the client took the choice', block !== null);

/**
 * The real block, with a clock and a world you control.
 *
 * Nothing that decides anything is stubbed: log, the page bridge and the
 * in-world flag are the only things replaced, and those are the three things
 * that touch the game.
 */
function harness() {
  const said = [];
  const logs = [];
  const world = { here: false };
  const T = { js: function (s) { said.push(s); } };
  const log = function () { logs.push(Array.prototype.join.call(arguments, ' ')); };
  // loadedOutOfWorld is the loadGame handler's, beside the update tick (#7098).
  // menuAgain and relogAt are the choice's own, above the block: set,
  // the pick is one after a return, which relogAs connects (#7473).
  const fn = new Function('log', 'T', 'globalThis', 'sp', 'let loadedOutOfWorld = 0, menuAgain = null, relogAt = 0;\n' + block +
    '\nreturn {' +
    '  watch: watchChoiceTaken,' +
    '  chose: function (id, at) { menuChosenId = id; menuChosenAt = at; },' +
    '  still: function () { return menuChosenId; },' +
    '  again: function (at) { menuAgain = { id: 1 }; relogAt = at; },' +
    '  isAgain: function () { return menuAgain; },' +
    '  within: MENU_TAKEN_WITHIN' +
    '};');
  const net = { up: false };
  const api = fn(log, T, { get __thornswoodInWorld() { return world.here; } },
    { mpClientPlugin: { isConnected: function () { return net.up; } } });
  api.net = net;
  api.said = said; api.logs = logs; api.world = world;
  return api;
}

if (block !== null) {
  // S1: THE ISSUE. Nobody has joined yet, and the pick is not said again.
  {
    const h = harness();
    const t0 = 1000000;
    h.chose(933578397, t0);
    for (let t = 100; t < h.within; t += 2100) { h.watch(t0 + t); }
    yes('S1 a pick nobody has taken yet is never said again (' + h.said.length + ' said)', h.said.length === 0);
    yes('S1 and nothing goes to the log while it waits', h.logs.length === 0);
    yes('S1 and it is still waiting', h.still() === 933578397);
  }

  // S2: arriving in the world is what ends it, not a timer.
  {
    const h = harness();
    const t0 = 2000000;
    h.chose(42, t0);
    h.watch(t0 + 2100);
    h.world.here = true;
    h.watch(t0 + 4200);
    yes('S2 once in the world it stops waiting', h.still() === 0);
    yes('S2 and it says in the log that the choice is done',
        h.logs.join(' ').indexOf('in the world') !== -1);
    yes('S2 and it said nothing to the page', h.said.length === 0);
  }

  // S3: a client that never takes it is a fault worth one line in the log.
  {
    const h = harness();
    const t0 = 3000000;
    h.chose(7, t0);
    h.watch(t0 + h.within);
    yes('S3 up to the limit it waits quietly', h.still() === 7 && h.logs.length === 0);
    h.watch(t0 + h.within + 1);
    yes('S3 past the limit it stops waiting', h.still() === 0);
    yes('S3 and says so once, naming what went wrong',
        h.logs.join(' ').indexOf('never loaded') !== -1);
    // The two flags remoteServer decides on are the whole diagnosis, so they
    // have to be in the line somebody will be reading.
    yes('S3 and the line carries the in-world flag',
        h.logs.join(' ').indexOf('inWorld=') !== -1);
    yes('S3 and the uncaused load count that the guard actually reads',
        h.logs.join(' ').indexOf('uncausedLoads=') !== -1);
    yes('S3 and what is in the saves folder',
        h.logs.join(' ').indexOf('saves: ') !== -1);
    const n = h.logs.length;
    h.chose(8, t0 + h.within + 10);
    h.watch(t0 + h.within * 2 + 20);
    yes('S3 and does not say it again', h.logs.length === n);
    yes('S3 nor anything to the page', h.said.length === 0);
  }

  // S4: a world flag that throws is not a reason to stop. It would read as
  //     having arrived, which is the one wrong answer here.
  {
    const h = harness();
    const t0 = 4000000;
    h.chose(9, t0);
    Object.defineProperty(h.world, 'here',
      { get: function () { throw new Error('no globals yet'); } });
    h.watch(t0 + 2100);
    yes('S4 a flag that throws still leaves it waiting', h.still() === 9);
  }
}

// ------------------------------------------------------- the clock is real
//
// PROVED IN A TESTER'S LOG, 21 September: the copies of the pick ran from
// 17:35:55 to 17:38:01, which is 126 seconds, and the ninety second give up
// never fired. Each copy arrived back as another menuChose, and menuChose was
// restarting the clock each time. The page still sends copies until it is
// acked, so the clock is started only by a new choice.
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('the clock is only started when the choice is new',
      /if \(menuChosenId !== id\)/.test(code));
  const guard = code.indexOf('if (menuChosenId !== id)');
  const at = code.indexOf('menuChosenAt = Date.now()');
  yes('THE BUG: nothing restarts the clock outside that guard',
      guard > 0 && at > guard);
  yes('and the clock is set in exactly one place',
      (code.match(/menuChosenAt = Date\.now\(\)/g) || []).length === 1);
}

// ---------------------------------------------------------- after a return
//
// #7473: a pick after a return is taken by relogAs, which opens the
// connection as that profile. On 27 Nov on main the world then came by a
// move, with no load, and the choice waited 90 s and logged that the world
// never loaded, with the character already in Solitude.
if (block !== null) {
  const h = harness();
  const t0 = 1000000;
  h.chose(678139103, t0);
  h.again(t0);
  h.watch(t0 + 2100);
  yes('R1 after a return, before the connection is open, it still waits',
      h.still() === 678139103 && h.said.length === 0);
  h.net.up = true;
  h.watch(t0 + 4200);
  yes('R1 THE BUG: once the pick\'s connection is open the choice is done, with no load and no world flag',
      h.still() === 0 && h.isAgain() === null &&
      h.logs.some(function (l) { return /connected again as profile 678139103 so the choice is done/.test(l); }));

  const f = harness();
  f.chose(42, t0);
  f.net.up = true;
  f.watch(t0 + 2100);
  yes('R2 at the first login an open connection alone is not the choice taken: the client takes a pick when it logs in',
      f.still() === 42);
}

// ---------------------------------------------------------------- structure
//
// The watch has to run after menuChose parks the phase at 9, so the tick
// cannot return before reaching it. And the pick is said to the client by the
// page alone (#8178): nothing in the front says it again on a clock.
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const call = code.indexOf('watchChoiceTaken(now)');
  const parked = code.indexOf('if (menuPhase === 9) { return; }');
  yes('the tick calls it', call > 0);
  yes('the tick still gives up on phase 9 for everything else', parked > 0);
  yes('it is called BEFORE the phase 9 return, not after',
      call > 0 && parked > 0 && call < parked);
  yes('menuChose starts it',
      /menuChosenId = id;/.test(code));
  yes('#8178: the resend is gone (no keepSayingChoice, no MENU_SAY_EVERY)',
      code.indexOf('keepSayingChoice') < 0 && code.indexOf('MENU_SAY_EVERY') < 0);
  const sends = code.match(/sendMessage\("thornswood","select",/g) || [];
  yes('the front sends the pick itself only where no list is on disk, once (' + sends.length + ')',
      sends.length === 1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
