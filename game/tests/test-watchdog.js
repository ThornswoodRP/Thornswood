// test-watchdog.js
//
//     node .\game\tests\test-watchdog.js
//
// The check that tells somebody the server is gone reads the game connection,
// and the read of online.json cannot switch it off or set it off.
//
// WHAT WAS WRONG (#8956). thornswood-front.js asked the server for
// online.json every ten seconds and quit to the main menu after twelve asks
// in a row went unanswered. That read is its own TCP connection to another
// port, with its own name lookup, while the game talks to the server over its
// one UDP connection. On 13 Dec 2026, on main, one tester's PC could not open
// those reads for minutes at a time (its launcher's reads of 3000 and 7788
// timed out in the same minutes), while the server measured its game
// connection at a 29 ms ping with no loss. The watchdog put that tester back
// at the main menu twice, at 1:12 PM and 2:08 PM, from a server that was up.
// The other tester on the server had no unanswered read all afternoon.
//
// So the outage is read from sp.mpClientPlugin.isConnected(), and online.json
// is read only for the "restarting" the gamemode writes there during a
// countdown.
//
// AN EARLIER FAULT THIS KEEPS FIXED. The flag that says a read is out was once
// cleared only by that read's own answer, so one request that never came back
// stopped the reads for good. The fork's HttpClient.cpp builds an
// httplib::Client with no timeouts (cpp-httplib 0.40.0 defaults to 300 s), on
// one pool of three threads, and a request that throws on its worker thread
// never calls back. W6 holds the deadline that frees the flag.
//
// This cuts the real watchdog out of the plugin and runs it against a game
// connection and a server you control, on a clock the test controls.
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

// From the first probe constant through the end of checkServer.
const START = '  const PROBE_MS = ';
const END = '\n  }\n';
const a = src.indexOf(START);
const s = a < 0 ? -1 : src.indexOf('  function checkServer(now) {', a);
const b = s < 0 ? -1 : src.indexOf(END, s);
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the plugin still has its server watchdog', block !== null);

/**
 * The real block, with a clock, a game connection and a server you control.
 *
 * Only what touches the game is replaced: the HttpClient, isConnected, log,
 * say and the clock. guard is the same shape as the plugin's, a try around
 * the callback.
 */
function harness(server) {
  const clock = { t: 0 };
  const sent = [];
  const logs = [];
  const said = [];
  const world = { __thornswoodInWorld: true };
  const conn = { up: true, throws: false };
  const probe = {
    get: function (p, opts, cb) {
      const req = { path: p, cb: cb, at: clock.t };
      sent.push(req);
      if (server) { server(req); }
    }
  };
  const sp = {
    HttpClient: function () { return probe; },
    mpClientPlugin: {
      isConnected: function () {
        if (conn.throws) { throw new Error('mpClientPlugin is not loaded'); }
        return conn.up;
      }
    }
  };
  const log = function () { logs.push(Array.prototype.join.call(arguments, ' ')); };
  const say = function (t) { said.push(t); };
  const guard = function (name, fn) {
    return function () {
      try { return fn.apply(null, arguments); }
      catch (e) { logs.push(name + ' threw: ' + (e && e.stack ? e.stack : e)); return undefined; }
    };
  };
  const FakeDate = { now: function () { return clock.t; } };
  const fn = new Function('sp', 'RESOURCE_URL', 'guard', 'log', 'say', 'Date', 'globalThis',
    'let serverBasesAsked = 0; const serverBases = {};\n' + block +
    '\nreturn {' +
    '  check: checkServer,' +
    '  probing: function () { return probing; },' +
    '  leaving: function () { return leaving; },' +
    '  every: PROBE_MS, down: DOWN_MS, grace: RESTART_GRACE_MS, deadline: PROBE_DEADLINE_MS' +
    '};');
  const api = fn(sp, 'http://test.invalid:3000', guard, log, say, FakeDate, world);
  api.clock = clock; api.sent = sent; api.logs = logs; api.said = said;
  api.world = world; api.conn = conn;
  api.text = function () { return logs.join('\n'); };
  api.count = function (words) {
    return logs.filter(function (l) { return l.indexOf(words) !== -1; }).length;
  };
  // One call of the plugin's update handler at time t.
  api.at = function (t) { clock.t = t; api.check(t); };
  // Every frame from now until t, a quarter second apart.
  api.run = function (from, to, onEach) {
    for (let t = from; t <= to; t += 250) {
      api.at(t);
      if (onEach && onEach(t)) { return t; }
    }
    return 0;
  };
  return api;
}

function answer(req, status, body) {
  if (!req) { return; }
  req.cb({ status: status, body: body || '{}', error: '' });
}
const UP = function (req) { answer(req, 200, '{"online":2}'); };
const REFUSED = function (req) { answer(req, 0); };

if (block !== null) {
  {
    const h = harness(null);
    yes('online.json is still read every ten seconds', h.every === 10000);
    yes('two minutes without the game connection is an outage', h.down === 120000);
    yes('the restart grace is still ten minutes', h.grace === 600000);
    yes('a read that is out has a deadline', h.deadline > 0);
    yes('the deadline is not shorter than one read interval', h.deadline >= h.every);
  }

  // W1 (#8956): THE BUG. Every read of online.json goes unanswered or is
  //     refused, and the game connection is whole. Nobody is put out.
  {
    const h = harness(null);
    const t0 = 1000000;
    h.run(t0, t0 + 3600000);
    yes('W1 THE BUG: an hour of unanswered reads with the game connected is not an outage',
        h.leaving() === 0 && h.said.length === 0);
    yes('W1 and the reads kept going, one after each deadline',
        h.sent.length >= Math.floor(3600000 / (h.deadline + 250)) - 1);
    yes('W1 the log says once that online.json could not be read',
        h.count('online.json could not be read') === 1);
  }
  {
    const h = harness(REFUSED);
    const t0 = 2000000;
    h.run(t0, t0 + 600000);
    yes('W1 ten minutes of refused reads with the game connected is not an outage',
        h.leaving() === 0);
    yes('W1 and they are read every ten seconds', h.sent.length >= 60 && h.sent.length <= 61);
    yes('W1 one line for the whole run of failures, not one a read',
        h.count('online.json could not be read') === 1);
  }

  // W2: the game connection goes and stays gone. Left after two minutes of
  //     it, not before, and said in the log on the way.
  {
    const h = harness(UP);
    const t0 = 3000000;
    h.run(t0, t0 + 30000);
    h.conn.up = false;
    const lost = t0 + 30250;
    const left = h.run(lost, lost + 3600000, function () { return h.leaving() > 0; });
    yes('W2 a game connection that stays down is left', left > 0);
    yes('W2 not before it was down for two minutes', left - lost >= h.down);
    yes('W2 and within a frame of them', left - lost <= h.down + 250);
    yes('W2 the person is told the server has gone down',
        h.said.join('\n').indexOf('the server has gone down') !== -1);
    yes('W2 the log says the game connection went down',
        h.count('the game connection to the server is down') === 1);
    yes('W2 and counts it every ten seconds, not every frame',
        h.count('has been down for') === h.down / 10000 - 1);
    yes('W2 and says what it quit for', h.text().indexOf('server unreachable: the game connection was down for 120') !== -1);
    const n = h.sent.length;
    h.run(left + 250, left + 120000);
    yes('W2 nothing more is read once it is leaving', h.sent.length === n);
  }

  // W3: a connection that drops and comes back inside two minutes is not an
  //     outage, and each drop starts its own count.
  {
    const h = harness(UP);
    const t0 = 4000000;
    h.at(t0);
    h.conn.up = false;
    h.run(t0 + 250, t0 + 100000);
    h.conn.up = true;
    h.run(t0 + 100250, t0 + 110000);
    h.conn.up = false;
    h.run(t0 + 110250, t0 + 210000);
    yes('W3 two drops of under two minutes each put nobody out', h.leaving() === 0);
    yes('W3 the log says it came back', h.count('the game connection is back after') === 1);
  }

  // W4: a server that said it was restarting, whose connection then goes, is
  //     waited for as long as the grace lasts, and left after it.
  {
    let restarting = true;
    const h = harness(function (req) {
      if (restarting) { answer(req, 200, '{"restarting":true}'); }
    });
    const t0 = 5000000;
    h.run(t0, t0 + 20000);
    restarting = false; // and silent from now on: the server is down
    h.conn.up = false;
    h.run(t0 + 20250, t0 + 300000);
    yes('W4 five minutes without the game after a restart notice is not left',
        h.leaving() === 0);
    yes('W4 and the wait is said once', h.count('said it was restarting, so waiting') === 1);
    const left = h.run(t0 + 300250, t0 + 3600000, function () { return h.leaving() > 0; });
    yes('W4 once the grace is over it is left', left > 0 && left - t0 >= h.grace);
    yes('W4 and soon after the grace ends', left > 0 && left - (t0 + 20000) <= h.grace + 250);
  }

  // W5: out of a world there is nothing to watch. The choice, the menus and
  //     every way the plugin closes the connection itself clear the flag.
  {
    const h = harness(UP);
    const t0 = 6000000;
    h.world.__thornswoodInWorld = false;
    h.conn.up = false;
    h.run(t0, t0 + 600000);
    yes('W5 no connection at the menu is not an outage', h.leaving() === 0);
    h.world.__thornswoodInWorld = true;
    const left = h.run(t0 + 600250, t0 + 900000, function () { return h.leaving() > 0; });
    yes('W5 and the count starts when the world does, not before',
        left > 0 && left - (t0 + 600250) >= h.down);
  }

  // W6: the read's deadline. A read that never calls back does not stop the
  //     reads; a late answer that says restarting still counts; a late
  //     failure is not counted twice.
  {
    const h = harness(null);
    const t0 = 7000000;
    h.at(t0);
    yes('W6 the first read goes out', h.sent.length === 1 && h.sent[0].path === '/online.json');
    h.at(t0 + 10001);
    yes('W6 nothing more goes out while it is out', h.sent.length === 1);
    h.at(t0 + h.deadline + 1);
    yes('W6 past the deadline the next read goes', h.sent.length === 2);
    answer(h.sent[0], 200, '{"restarting":true}');
    yes('W6 the late answer still counts', h.text().indexOf('says it is restarting') !== -1);
    yes('W6 and the log says the reads came back', h.count('online.json read again') === 1);
    yes('W6 but it does not clear the flag for the read that is out now', h.probing() === true);
    answer(h.sent[0], 0);
    yes('W6 a late failure of the same read adds no line', h.count('online.json could not be read') === 1);
    answer(h.sent[1], 200, '{}');
    yes('W6 the current read answering clears the flag', h.probing() === false);
  }

  // W7: the engine cannot be asked. Said once, and nobody is put out on a
  //     guess.
  {
    const h = harness(UP);
    const t0 = 8000000;
    h.conn.throws = true;
    h.run(t0, t0 + 600000);
    yes('W7 an engine that cannot be asked puts nobody out', h.leaving() === 0);
    yes('W7 and it is said once', h.count('could not ask the engine whether the game is connected') === 1);
  }
}

// ---------------------------------------------------------------- structure
//
// Everything in this file runs inside guard(), so a throw in a callback is a
// log line rather than a dead handler. The read's callback has to stay so.
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('the read callback is still wrapped in guard',
      /probe\.get\('\/online\.json', undefined, guard\('probe',/.test(code));
  const setAt = code.indexOf('probeStartedAt = now');
  const setFlag = code.indexOf('probing = true', setAt);
  yes('probeStartedAt is set where the flag is set',
      setAt > 0 && setFlag > setAt && setFlag - setAt < 60);
  const test = code.indexOf('now - probeStartedAt > PROBE_DEADLINE_MS');
  const ret = code.indexOf('if (probing) return;');
  yes('and tested before the check that returns while a read is out',
      test > 0 && ret > test);
  const fn = code.slice(code.indexOf('function checkServer(now) {'));
  yes('checkServer reads the game connection',
      fn.indexOf('sp.mpClientPlugin.isConnected()') !== -1);
  const read = code.slice(code.indexOf('function readNotice(now) {'), code.indexOf('function checkServer(now) {'));
  yes('the read of online.json never sets leaving', read.length > 0 && read.indexOf('leaving') === -1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
