// test-menu-choice.js
//
// Choosing a character at the main menu has to actually get you into the world.
//
// WHAT WAS REPORTED, twice, by a playtester and then by Djinn: "click make a
// new character and than are stuck on the main menu with selector menu gone".
// The selector vanishes and the game never loads.
//
// WHY. The pick travels from the page to skymp5-client as a browserMessage.
// The page repeats it every two seconds until something says it heard, because
// SkyrimPlatform loads the page at start and runs plugins about fifteen seconds
// later, so a pick made in that gap would otherwise be lost. That repeat is the
// only thing covering the gap.
//
// thornswood-front.js is NOT skymp5-client. Its own handler saw the pick, wrote
// the choice file and acked the page, which hid the menu and stopped the
// repeat. skymp5-client's AuthService only acts on that message while it is
// waiting for it, and it starts waiting when authNeeded fires. Click before
// that and AuthService returned early, the front plugin acked anyway, the page
// went quiet, and the pick was gone. No authAttempt, no join, and the main menu
// is where you stay. The ack was coming from the wrong side of the room.
//
// So the plugin took the repeat over instead of ending it, and stopped when
// the world was really there. That was a retry over an ordering gap (#8178):
// AuthService in the fork now holds a pick that comes before authNeeded and
// takes it then, so the page's one pick is enough. What is left here is the
// watch (watchChoice): it says nothing to the client, ends the choice when
// the world is there, and writes down once a world that never comes.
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

const START = '  const MENU_WATCH_FOR = ';
const END = '\n  }\n';
const a = src.indexOf(START);
const b = a < 0 ? -1 : src.indexOf(END, src.indexOf('function watchChoice', a));
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the plugin watches the choice at all', block !== null);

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
    '  say: watchChoice,' +
    '  chose: function (id, at) { menuChosenId = id; menuChosenAt = at; menuGiveUpTold = false; },' +
    '  still: function () { return menuChosenId; },' +
    '  again: function (at) { menuAgain = { id: 1 }; relogAt = at; },' +
    '  isAgain: function () { return menuAgain; },' +
    '  every: 2000, forMs: MENU_WATCH_FOR' +
    '};');
  const net = { up: false };
  const api = fn(log, T, { get __thornswoodInWorld() { return world.here; } },
    { mpClientPlugin: { isConnected: function () { return net.up; } } });
  api.net = net;
  api.said = said; api.logs = logs; api.world = world;
  return api;
}

if (block !== null) {
  // S1: #8178. Nothing is said to the client again, for as long as it waits.
  {
    const h = harness();
    const t0 = 1000000;
    h.chose(933578397, t0);
    for (let at = t0; at < t0 + h.forMs - 1; at += 500) { h.say(at); }
    yes('S1 THE BUG: ninety seconds after a pick nothing has said it to the client again',
        h.said.length === 0);
    yes('S1 and it is still waiting for the world', h.still() === 933578397);
    yes('S1 and writes nothing while it waits', h.logs.length === 0);
  }

  // S2: arriving in the world is what ends it, not a timer.
  {
    const h = harness();
    const t0 = 2000000;
    h.chose(42, t0);
    h.say(t0 + h.every + 1);
    yes('S2 it waits before the world is there', h.still() === 42);
    h.world.here = true;
    h.say(t0 + h.every * 2 + 2);
    yes('S2 once in the world it stops waiting', h.still() === 0);
    yes('S2 and it says in the log that the choice is done',
        h.logs.join(' ').indexOf('in the world') !== -1);
    yes('S2 and said nothing to the client', h.said.length === 0);
  }

  // S3: a world that never comes is a fault worth one line in the log, with
  //     the two flags remoteServer decides on and what is in the saves folder.
  {
    const h = harness();
    const t0 = 3000000;
    h.chose(7, t0);
    h.say(t0 + h.forMs + 1);
    yes('S3 past the limit it stops waiting', h.still() === 0);
    yes('S3 and says so once, naming what went wrong',
        h.logs.length === 1 && h.logs[0].indexOf('never loaded') !== -1);
    yes('S3 and the line carries the in-world flag',
        h.logs.join(' ').indexOf('inWorld=') !== -1);
    yes('S3 and the uncaused load count that the guard actually reads',
        h.logs.join(' ').indexOf('uncausedLoads=') !== -1);
    const n = h.logs.length;
    h.say(t0 + h.forMs + h.every + 2);
    yes('S3 and does not say it again', h.logs.length === n && h.said.length === 0);
  }

  // S4: a world flag that throws is not a reason to stop. It would read as
  //     having arrived, which is the one wrong answer here.
  {
    const h = harness();
    const t0 = 4000000;
    h.chose(9, t0);
    Object.defineProperty(h.world, 'here',
      { get: function () { throw new Error('no globals yet'); } });
    h.say(t0 + h.every + 1);
    yes('S4 a flag that throws still leaves it waiting', h.still() === 9);
  }
}

// ------------------------------------------------------- the clock is real
//
// PROVED IN A TESTER'S LOG, 21 September: the resends ran from 17:35:55 to
// 17:38:01, which is 126 seconds, and the ninety second give up never fired.
// Every resend asks the page to send again, that arrives back as another
// menuChose, and menuChose was restarting the clock each time, so it was
// reset two seconds before it was ever due. The same shape as the chargen
// nudge that sat unreachable behind its own guard, written the same evening.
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
// move, with no load, and the choice was said for 90 s and logged that the
// world never loaded, with the character already in Solitude.
if (block !== null) {
  const h = harness();
  const t0 = 1000000;
  h.chose(678139103, t0);
  h.again(t0);
  h.say(t0 + 2100);
  yes('R1 after a return, before the connection is open, the choice is still waited on',
      h.still() === 678139103 && h.said.length === 0);
  h.net.up = true;
  h.say(t0 + 4200);
  yes('R1 THE BUG: once the pick\'s connection is open the choice is done, with no load and no world flag',
      h.still() === 0 && h.isAgain() === null &&
      h.logs.some(function (l) { return /connected again as profile 678139103 so the choice is done/.test(l); }));

  const f = harness();
  f.chose(42, t0);
  f.net.up = true;
  f.say(t0 + 2100);
  yes('R2 at the first login an open connection alone is not the choice taken: the world is',
      f.still() === 42 && f.said.length === 0);
}

// ---------------------------------------------------------------- structure
//
// The watch has to run after menuChose parks the phase at 9, so the tick
// cannot return before reaching it.
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const call = code.indexOf('watchChoice(now)');
  const parked = code.indexOf('if (menuPhase === 9) { return; }');
  yes('the tick calls it', call > 0);
  yes('the tick still gives up on phase 9 for everything else', parked > 0);
  yes('THE BUG: it is called BEFORE the phase 9 return, not after',
      call > 0 && parked > 0 && call < parked);
  yes('menuChose starts it',
      /menuChosenId = id;/.test(code));
  // The one pick the plugin sends itself is for an older launcher with no
  // character list on disk, once, as the profile in the settings.
  const sends = src.split('sendMessage("thornswood","select",').length - 1;
  const own = src.indexOf('sendMessage("thornswood","select",');
  yes('#8178: the plugin says a pick itself in one place only, once, where there is no character list',
      sends === 1 && src.lastIndexOf('no character list on disk', own + 400) > own - 400);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
