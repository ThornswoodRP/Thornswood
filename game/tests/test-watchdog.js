// test-watchdog.js
//
//     node .\game\tests\test-watchdog.js
//
// The check that tells somebody the server is gone acts on the game
// connection's own events, and nothing else can set it off.
//
// WHAT WAS WRONG (#8956). thornswood-front.js asked the server for
// online.json every ten seconds and quit to the main menu after twelve asks
// in a row went unanswered. That read is its own TCP connection to another
// port, with its own name lookup, while the game talks to the server over its
// one UDP connection. On 13 Dec 2026, on main, one tester's PC could not open
// those reads for minutes at a time (its launcher's reads of 3000 and 7788
// timed out in the same minutes), while the server measured its game
// connection at a 29 ms ping with no loss. The watchdog put testers back at
// the main menu from a server that was up, one of them a few seconds into a
// restart countdown (#8999).
//
// So the outage is the engine's own word: the fork's networkingService.ts
// leaves each connection event in storage.thornswoodConnection ({ state,
// error, at, seq }), and a "failed" new connection while in a world is the
// server not being there. No read of online.json and no clock decides it.
//
// This cuts the real watchdog out of the plugin and runs it against
// connection events you send, on a clock the test controls.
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

// From the probe through the end of checkServer.
const START = '  let probe = null;';
const END = '\n  }\n';
const a = src.indexOf(START);
const s = a < 0 ? -1 : src.indexOf('  function checkServer(now) {', a);
const b = s < 0 ? -1 : src.indexOf(END, s);
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the plugin still has its server watchdog', block !== null);

/**
 * The real block, with a clock, a storage the engine writes its connection
 * events to, and an HttpClient that records what is asked.
 *
 * before is what storage already holds when the block starts (a hot reload).
 */
function harness(before) {
  const clock = { t: 0 };
  const sent = [];
  const logs = [];
  const said = [];
  const world = { __thornswoodInWorld: true };
  const storage = {};
  let seq = 0;
  if (before) {
    storage.thornswoodConnection = before;
    seq = Number(before.seq) || 0;
  }
  const probe = { get: function (p) { sent.push(p); } };
  const sp = { HttpClient: function () { return probe; }, storage: storage };
  const log = function () { logs.push(Array.prototype.join.call(arguments, ' ')); };
  const say = function (t) { said.push(t); };
  const guard = function (name, fn) { return fn; };
  const FakeDate = { now: function () { return clock.t; } };
  const fn = new Function('sp', 'RESOURCE_URL', 'guard', 'log', 'say', 'Date', 'globalThis',
    'let serverBasesAsked = 0; const serverBases = {};\n' + block +
    '\nreturn {' +
    '  check: checkServer,' +
    '  leaving: function () { return leaving; }' +
    '};');
  const api = fn(sp, 'http://test.invalid:3000', guard, log, say, FakeDate, world);
  api.clock = clock; api.sent = sent; api.logs = logs; api.said = said;
  api.world = world; api.storage = storage;
  api.text = function () { return logs.join('\n'); };
  api.count = function (words) {
    return logs.filter(function (l) { return l.indexOf(words) !== -1; }).length;
  };
  // What networkingService.ts does on an event: the next number, the state.
  api.engine = function (state, error) {
    seq++;
    storage.thornswoodConnection = { state: state, error: error || '', at: clock.t, seq: seq };
  };
  // One call of the plugin's update handler at time t.
  api.at = function (t) { clock.t = t; api.check(t); };
  // Every frame from now until t, a quarter second apart.
  api.run = function (from, to) {
    for (let t = from; t <= to; t += 250) { api.at(t); }
  };
  return api;
}

if (block) {

// W1: THE BUG. An hour in a world with the connection whole and no event:
// nobody is taken out, and online.json is never asked for.
{
  const h = harness();
  h.engine('accepted');
  h.run(0, 3600000);
  yes('W1 an hour with the game connection whole takes nobody out', h.leaving() === 0 && h.said.length === 0);
  yes('W1 online.json is never asked for', h.sent.indexOf('/online.json') === -1);
}

// W2: lost, then the new connection finds no server: out on that frame.
{
  const h = harness();
  h.engine('accepted');
  h.run(0, 5000);
  h.engine('lost', 'the connection was lost: the server stopped answering');
  h.run(5250, 8000);
  yes('W2 a lost connection alone takes nobody out', h.leaving() === 0);
  yes('W2 and says why in the log', h.count('the game connection was lost (the connection was lost: the server stopped answering)') === 1);
  h.engine('failed');
  h.at(8250);
  yes('W2 the failed new connection starts the way out on the frame it is seen', h.leaving() === 8250);
  yes('W2 the person is told once', h.said.length === 1 && /gone down/.test(h.said[0]));
  yes('W2 the log says the server could not be reached and when it was lost',
      h.count('server unreachable: the game connection was lost 3 s ago') === 1);
}

// W3: lost, then taken again: carries on.
{
  const h = harness();
  h.engine('accepted');
  h.at(0);
  h.engine('lost', 'the server closed the connection');
  h.at(1000);
  h.engine('accepted');
  h.run(1250, 60000);
  yes('W3 a connection the server takes again carries on', h.leaving() === 0 && h.said.length === 0);
  yes('W3 and the log says it came back', h.count('the game connection is back after 0 s') === 1);
}

// W4: a failed connection in a world with no lost before it (a reconnect
// the client asked for itself) is still the server not being there.
{
  const h = harness();
  h.engine('failed');
  h.at(500);
  yes('W4 a failed connection in a world starts the way out', h.leaving() === 500);
  yes('W4 and the log does not claim a loss it did not see',
      h.count('server unreachable: nothing at the server') === 1);
}

// W5: out of a world, events are not an outage, and do not carry into the next world.
{
  const h = harness();
  h.world.__thornswoodInWorld = false;
  h.engine('lost');
  h.at(0);
  h.engine('failed');
  h.at(250);
  yes('W5 out of a world a failed connection takes nobody anywhere', h.leaving() === 0);
  h.world.__thornswoodInWorld = true;
  h.run(500, 60000);
  yes('W5 and back in a world, the old event is not acted on', h.leaving() === 0);
}

// W6: a hot reload does not act on the event storage already held.
{
  const h = harness({ state: 'failed', error: '', at: 0, seq: 5 });
  h.run(0, 10000);
  yes('W6 an old failed event in storage is not acted on after a reload', h.leaving() === 0);
  h.engine('failed');
  h.at(10250);
  yes('W6 a new one is', h.leaving() === 10250);
}

// W7: two events between frames: the newest is what happened.
{
  const h = harness();
  h.at(0);
  h.engine('lost');
  h.engine('failed');
  h.at(250);
  yes('W7 a loss and a failure in one gap are the server not being there', h.leaving() === 250);
  const g = harness();
  g.at(0);
  g.engine('lost');
  g.engine('accepted');
  g.run(250, 30000);
  yes('W7 a loss and a new connection in one gap carry on', g.leaving() === 0);
}

// W8: an unset key in storage is a function (#3333), and that is no event.
{
  const h = harness();
  h.storage.thornswoodConnection = function () { };
  h.run(0, 10000);
  yes('W8 a function in storage is no event and throws nothing', h.leaving() === 0 && h.count('threw') === 0);
}

// W9: once leaving, nothing more is said.
{
  const h = harness();
  h.engine('failed');
  h.at(1000);
  h.engine('lost');
  h.at(1250);
  h.engine('failed');
  h.at(1500);
  yes('W9 leaving is said once however many events follow', h.said.length === 1 && h.leaving() === 1000);
}
}

// ---------------------------------------------------------------- structure
{
  const code = block || '';
  const fn = code.slice(code.indexOf('function checkServer(now) {'));
  yes('checkServer reads the engine\'s connection events',
      fn.indexOf('connectionInStorage()') !== -1);
  yes('checkServer holds no clock: no time is compared with a limit',
      !/now\s*-\s*\w+\s*[<>]/.test(fn) && !/Date\.now\(\)\s*-\s*\w+\s*[<>]/.test(fn));
  yes('the watchdog no longer reads online.json', code.length > 0 && code.indexOf('/online.json') === -1);
  yes('nor asks isConnected for an outage', fn.indexOf('isConnected') === -1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
