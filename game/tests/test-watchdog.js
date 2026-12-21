// test-watchdog.js
//
// The check that tells somebody the server is gone must not be able to switch
// itself off.
//
// WHAT WAS WRONG. thornswood-front.js asks the server for online.json every ten
// seconds and quits to the main menu after twelve unanswered asks in a row. A
// flag says an ask is out, and checkServer does nothing while it is set. That
// flag was cleared only by the ask's own answer, so one request that never came
// back left the watchdog off for the rest of the session.
//
// MEASURED IN THE FORK. skyrim-platform/src/platform_lib/HttpClient.cpp builds
// an httplib::Client with no timeouts, on one pool of three threads shared by
// every plugin, and the vendored cpp-httplib 0.40.0 defaults the connect and
// read timeouts to 300 seconds. So a server that accepts the connection and
// never answers held each ask for five minutes: twelve strikes in about an hour
// instead of two minutes. And a request that throws on its worker thread never
// calls back at all, because BS_thread_pool keeps the error in a future that
// HttpClient.cpp drops, so the flag stayed set for good.
//
// The watchdog then kept its own fifteen-second deadline beside every probe.
// Since the fork's #9073 change the engine's HttpClient takes options.timeout
// and always calls back once, with status 0 and the reason when no answer came
// (#9096). So the deadline is the request's timeout, and the watchdog keeps no
// clock of its own for an ask that is out.
//
// This cuts the real watchdog out of the plugin and runs it against an
// HttpClient that behaves as the engine's does now, on a clock the test
// controls: a server that never answers, one that answers late, and one that
// refuses at once.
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

// From the first probe constant through the end of onStrike: the constants,
// the HttpClient, the state, checkServer and onStrike.
const START = '  const PROBE_MS = ';
const END = '\n  }\n';
const a = src.indexOf(START);
const s = a < 0 ? -1 : src.indexOf('  function onStrike() {', a);
const b = s < 0 ? -1 : src.indexOf(END, s);
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the plugin still has its server watchdog', block !== null);

/**
 * The real block, with a clock and a server you control.
 *
 * Only what touches the game is replaced: the HttpClient, log, say and the
 * clock. guard is the same shape as the plugin's, a try around the callback.
 */
function harness(server) {
  const clock = { t: 0 };
  const sent = [];
  const logs = [];
  const said = [];
  // As the fork's HttpClient: each request calls back exactly once, with the
  // server's answer, or with status 0 and "Read" once its timeout has passed
  // with none. With no timeout it waits, as cpp-httplib's default did.
  const probe = {
    get: function (p, opts, cb) {
      const req = { path: p, opts: opts, cb: cb, at: clock.t, done: false };
      sent.push(req);
      if (server) { server(req); }
    }
  };
  const sp = { HttpClient: function () { return probe; } };
  const log = function () { logs.push(Array.prototype.join.call(arguments, ' ')); };
  const say = function (t) { said.push(t); };
  const guard = function (name, fn) {
    return function () {
      try { return fn.apply(null, arguments); }
      catch (e) { logs.push(name + ' threw: ' + (e && e.stack ? e.stack : e)); return undefined; }
    };
  };
  const FakeDate = { now: function () { return clock.t; } };
  // RESOURCE_URL is the address the plugin makes from its settings (#1264);
  // HOST is kept for a copy of the plugin from before that.
  const fn = new Function('sp', 'HOST', 'RESOURCE_URL', 'guard', 'log', 'say', 'Date',
    block +
    '\nreturn {' +
    '  check: checkServer,' +
    '  strikes: function () { return strikes; },' +
    '  probing: function () { return probing; },' +
    '  leaving: function () { return leaving; },' +
    '  every: PROBE_MS, max: PROBE_STRIKES, grace: RESTART_GRACE_MS,' +
    '  deadline: typeof PROBE_DEADLINE_MS === "number" ? PROBE_DEADLINE_MS : 0' +
    '};');
  const api = fn(sp, 'test.invalid', 'http://test.invalid:3000', guard, log, say, FakeDate);
  api.clock = clock; api.sent = sent; api.logs = logs; api.said = said;
  // One frame at time t: the engine's tick delivers what timed out, then the
  // plugin's update handler runs.
  api.at = function (t) {
    clock.t = t;
    for (const req of sent) {
      const timeout = req.opts && req.opts.timeout;
      if (!req.done && timeout > 0 && t - req.at >= timeout) {
        answer(req, 0, '', 'Read');
      }
    }
    api.check(t);
  };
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

// The engine's one answer to a request. A second answer to one request is a
// bug in the test, never something the engine does.
function answer(req, status, body, error) {
  if (!req) { return; }
  if (req.done) { throw new Error('a request answered twice'); }
  req.done = true;
  req.cb({ status: status, body: body || '{}', error: error || '' });
}

if (block !== null) {
  // The generosity is deliberate, see the comment on PROBE_STRIKES. The fix
  // must not buy speed by shortening it.
  {
    const h = harness(null);
    yes('the probe still goes every ten seconds', h.every === 10000);
    yes('twelve strikes, not fewer', h.max === 12);
    yes('the restart grace is still ten minutes', h.grace === 600000);
    yes('there is a deadline on an ask that is out', h.deadline > 0);
    yes('the deadline is not shorter than one probe interval', h.deadline >= h.every);
  }

  // S1: the ask carries the deadline as its timeout, and a server that never
  //     answers is a strike once it passes.
  {
    const h = harness(null);
    const t0 = 1000000;
    h.at(t0);
    yes('S1 the first ask goes out', h.sent.length === 1);
    yes('S1 and it is to online.json', h.sent[0].path === '/online.json');
    yes('S1 with the deadline as its timeout',
        !!h.sent[0].opts && h.sent[0].opts.timeout === h.deadline);
    h.at(t0 + 10001);
    yes('S1 one probe interval later nothing more goes out while it is out',
        h.sent.length === 1);
    h.at(t0 + h.deadline - 1);
    yes('S1 nor just before the timeout', h.sent.length === 1 && h.strikes() === 0);
    h.at(t0 + h.deadline);
    yes('S1 the ask the engine timed out counts as a strike', h.strikes() === 1);
    yes('S1 and the next ask goes out at once', h.sent.length === 2);
    yes('S1 the log says why the server did not answer',
        h.logs.join('\n').indexOf('did not answer: Read') !== -1);
    h.at(t0 + 2 * h.deadline);
    yes('S1 a third after the second one also goes quiet', h.sent.length === 3);
    yes('S1 two strikes by then', h.strikes() === 2);
  }

  // S2: a server that takes the connection and never answers is noticed in
  //     minutes, not an hour, and the person is told and sent to the menu.
  {
    const h = harness(null);
    const t0 = 2000000;
    const left = h.run(t0, t0 + 3600000, function () { return h.leaving() > 0; });
    yes('S2 a server that never answers is left in the end', left > 0);
    yes('S2 not before twelve probe intervals, so it is no quicker than a refusal',
        left - t0 >= h.max * h.every);
    // A frame of slack for each timeout: the engine's answer is seen on the
    // first frame after it.
    yes('S2 but within twelve timeouts and a frame each, not an hour',
        left > 0 && left - t0 <= h.max * (h.deadline + 250));
    yes('S2 after twelve strikes', h.strikes() === h.max);
    yes('S2 and the person is told the server has gone down',
        h.said.join('\n').indexOf('the server has gone down') !== -1);
    const n = h.sent.length;
    yes('S2 one ask per strike and no more', n === h.max);
    h.run(left + 250, left + 120000);
    yes('S2 nothing more goes out once it is leaving', h.sent.length === n);
  }

  // S3: an answer that comes slowly, inside the timeout, is an answer. A slow
  //     reply is not an outage, and nothing more is asked while it is out.
  {
    const h = harness(null);
    const t0 = 3000000;
    h.at(t0);
    h.at(t0 + h.deadline);
    h.at(t0 + 2 * h.deadline);
    yes('S3 two asks timed out', h.strikes() === 2);
    yes('S3 and a third is out', h.sent.length === 3 && h.probing());
    h.at(t0 + 2 * h.deadline + h.every + 1);
    yes('S3 no second ask is stacked on the one still out', h.sent.length === 3);
    answer(h.sent[2], 200);
    yes('S3 its answer resets the strikes', h.strikes() === 0);
    yes('S3 and the log says the server is answering again',
        h.logs.join('\n').indexOf('answering again') !== -1);
    yes('S3 and clears the flag', h.probing() === false);
  }

  // S4: every ask on the probe carries the same timeout, so none holds one
  //     of the engine's three shared threads for five minutes. The
  //     server-bases ask went with the second press (#9022).
  {
    const h = harness(null);
    const block2 = block.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
    const asks = block2.match(/probe\.get\([^)]*/g) || [];
    yes('S4 every probe ask has the timeout, and none asks for server-bases.json (' + asks.length + ')',
        asks.length >= 1 && asks.every(function (a) { return /\{ timeout: PROBE_DEADLINE_MS \}/.test(a); }) &&
        block2.indexOf('server-bases.json') < 0);
    yes('S4 nothing threw in a run with no answers',
        h.run(4000000, 4200000) >= 0 && h.logs.join('\n').indexOf('threw') === -1);
  }

  // S5: once leaving, no ask is out and nothing more is counted.
  {
    const h = harness(null);
    const t0 = 5000000;
    const left = h.run(t0, t0 + 3600000, function () { return h.leaving() > 0; });
    const k = h.strikes();
    yes('S5 nothing is out when it leaves', left > 0 && !h.probing() &&
        h.sent.every(function (r) { return r.done; }));
    h.run(left + 250, left + 600000);
    yes('S5 and no strike comes after it', h.strikes() === k);
    yes('S5 and nothing threw', h.logs.join('\n').indexOf('threw') === -1);
  }

  // S6: nothing changed for a server that answers, or for one that refuses.
  {
    const h = harness(function (req) { answer(req, 200); });
    const t0 = 6000000;
    h.run(t0, t0 + 600000);
    yes('S6 a server that answers is never left', h.leaving() === 0);
    yes('S6 and is asked once every ten seconds',
        h.sent.length >= 60 && h.sent.length <= 61);
    yes('S6 with no strikes', h.strikes() === 0);
  }
  {
    const h = harness(function (req) { answer(req, 0); });
    const t0 = 7000000;
    const left = h.run(t0, t0 + 3600000, function () { return h.leaving() > 0; });
    yes('S6 a server that refuses is left after twelve asks',
        left > 0 && h.sent.length === h.max);
    yes('S6 about two minutes after the first, as before',
        left - t0 >= (h.max - 1) * h.every && left - t0 <= h.max * h.every);
    yes('S6 and no timeout line, because every ask was answered',
        h.logs.join('\n').indexOf('did not answer: Read') === -1);
  }

  // S7: a server that said it was restarting and then goes quiet is waited
  //     for, timed out or not, for as long as the grace lasts.
  {
    let first = true;
    const h = harness(function (req) {
      if (first) { first = false; answer(req, 200, '{"restarting":true}'); }
    });
    const t0 = 8000000;
    h.run(t0, t0 + 300000);
    yes('S7 five minutes of silence after a restart notice is not left',
        h.leaving() === 0);
    yes('S7 though the silence is counted', h.strikes() > h.max);
    const left = h.run(t0 + 300250, t0 + 3600000, function () { return h.leaving() > 0; });
    yes('S7 and once the grace is over it is left', left > 0 && left - t0 >= h.grace);
  }
}

// ---------------------------------------------------------------- structure
//
// Everything in this file runs inside guard(), so a throw in a callback is a
// log line rather than a dead handler. The probe's callback has to stay so.
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('the probe callback is still wrapped in guard, and the ask has its timeout',
      /probe\.get\('\/online\.json', \{ timeout: PROBE_DEADLINE_MS \}, guard\('probe',/.test(code));
  // #9096: the request's timeout is the only deadline. No clock of the
  // watchdog's own for an ask that is out, and no way to set the flag but
  // one answer.
  const check = code.slice(code.indexOf('function checkServer('),
                           code.indexOf('function onStrike('));
  yes('checkServer keeps no deadline of its own',
      check.length > 0 && !/PROBE_DEADLINE_MS\s*[<>]|probeStartedAt|probeSeq/.test(check));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
