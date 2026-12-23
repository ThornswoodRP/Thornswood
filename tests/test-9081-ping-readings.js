// test-9081-ping-readings.js
//
//     node tests/test-9081-ping-readings.js
//
// Ping and page speed readings (#9081, taken from upstream SkyMP's pull
// request 2814 on Patrick's answer A, 13 Dec 2026): each person sees their
// ping on the Settings panel, and the session log carries their ping and the
// page's speed, so a lag report has numbers in it.
//
// Each half is run as it stands:
//
//   A. THE SERVER (gamemode.js, the ping block): over a stand-in mp, the
//      property is its owner's only; every 5 s each person on is handed the
//      transport's reading of their own connection, and again only when it
//      changed; somebody not measured yet is handed nothing; the owner script
//      hands each reading to the front once, and only once the hook is there.
//   B. THE FRONT (thornswood-front.js, PING AND PAGE SPEED): the hook keeps
//      the reading and gives it to an open Settings panel, the page's report
//      is kept, and the thirty-second line in the log says both.
//   C. THE PAGE (thornswood-bridge.js, page speed): long tasks the browser
//      reports are counted, and every 30 s the counts, the load time and the
//      script memory go to the front on its own channel and are kept for
//      the Settings panel; a browser that cannot see long tasks says so.
//   D. THE SETTINGS PANEL (thornswood-settings.js): a Connection tab, which
//      draws the ping and the page speed it is handed and redraws on a new
//      ping.
//
// The engine half (fork PR #387: the server keeps pinging every connection,
// so the reading follows the link) is held by the fork's own unit test,
// NetworkingPingTest.cpp. Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');

const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
function read(...bits) { return fs.readFileSync(path.join(ROOT, ...bits), 'utf8').split(CR).join(''); }
const gm = process.env.GM ? fs.readFileSync(process.env.GM, 'utf8').split(CR).join('') : read('game', 'gamemode.js');
const front = read('game', 'plugins', 'thornswood-front.js');
const bridge = read('game', 'ui', 'thornswood-bridge.js');
const settings = read('game', 'ui', 'thornswood-settings.js');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function attempt(name, fn) {
  try { fn(); } catch (e) { yes(name + ' ran without throwing (' + (e && e.stack ? e.stack : e) + ')', false); }
}
function between(src, from, to) {
  const a = src.indexOf(from);
  if (a < 0) { return null; }
  const b = src.indexOf(to, a + from.length);
  return b < 0 ? null : src.slice(a, b + to.length);
}

// ================================================================ A. server
attempt('A', function () {
  const block = between(gm, '// ==== thornswood ping ====', '// ==== end thornswood ping ====');
  yes('A1 the ping block is in the gamemode', !!block);
  if (!block) { return; }

  const made = {};
  const sets = [];
  const logs = [];
  const timers = [];
  let online = [];
  const stats = {};
  const users = {};
  const mp = standInEngine({
    makeProperty(name, opts) { made[name] = opts; },
    get(id, key) { return id === 0 && key === 'onlinePlayers' ? online.slice() : undefined; },
    set(id, key, value) { sets.push({ id: id, key: key, value: JSON.parse(JSON.stringify(value)) }); },
    getUserByActor(actor) { return Object.prototype.hasOwnProperty.call(users, actor) ? users[actor] : -1; },
    getConnectionStats(user) { if (!stats[user]) { throw new Error('no user ' + user); } return stats[user]; }
  });
  const g = {};
  const ctx = vm.createContext({
    mp: mp, globalThis: g, log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
    counted: function (name, fn) { return fn; },
    setInterval: function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; },
    clearInterval: function () { }
  });
  vm.runInContext(block, ctx);
  const P = g.__thornswoodPing;
  yes('A2 it starts without a word in the log (' + logs.join(' | ') + ')', logs.length === 0 && !!P);
  const prop = made.thornswoodPing;
  yes('A3 thornswoodPing is its owner\'s only',
      !!prop && prop.isVisibleByOwner === true && prop.isVisibleByNeighbors === false && prop.updateNeighbor === '');
  yes('A4 the pass runs every 5 s', timers.length === 1 && timers[0].ms === 5000);

  const A = 0xff000029, B = 0xff00002a, C = 0xff00002b;
  online = [A, B, C];
  users[A] = 3; users[B] = 4; users[C] = 5;
  stats[3] = { lastPingMs: 42, averagePingMs: 40.4, lowestPingMs: 31, packetLoss: 0.0123 };
  stats[4] = { lastPingMs: 150, averagePingMs: 130, lowestPingMs: 120, packetLoss: 0 };
  stats[5] = { lastPingMs: -1, averagePingMs: -1, lowestPingMs: -1, packetLoss: 0 };
  timers[0].fn();
  const a1 = sets.filter((s) => s.id === A);
  yes('A5 a person on is handed their reading: last, average, lowest, loss in % (' + JSON.stringify(a1) + ')',
      a1.length === 1 && a1[0].key === 'thornswoodPing' && a1[0].value.last === 42 && a1[0].value.average === 40 &&
      a1[0].value.lowest === 31 && a1[0].value.loss === 1.2 && a1[0].value.n > 0);
  yes('A6 each person is handed their own connection\'s reading',
      sets.filter((s) => s.id === B).length === 1 && sets.filter((s) => s.id === B)[0].value.last === 150);
  yes('A7 somebody not measured yet is handed nothing', sets.filter((s) => s.id === C).length === 0);

  sets.length = 0;
  timers[0].fn();
  yes('A8 a reading that did not change is not handed again', sets.length === 0);

  stats[3] = { lastPingMs: 97, averagePingMs: 60, lowestPingMs: 31, packetLoss: 0.0123 };
  timers[0].fn();
  yes('A9 a new reading is handed with a new count',
      sets.length === 1 && sets[0].id === A && sets[0].value.last === 97 && sets[0].value.n > a1[0].value.n);

  online = [B];
  timers[0].fn();
  yes('A10 somebody who left is forgotten', !Object.prototype.hasOwnProperty.call(P.told, A));

  // The engine's own answers: no user is 65535 (~0 in an unsigned short), and
  // getConnectionStats throws for a user that left between the two calls.
  const D = 0xff00002c, E = 0xff00002d;
  users[D] = 0xFFFF; users[E] = 9;
  stats[4] = { lastPingMs: 151, averagePingMs: 130, lowestPingMs: 120, packetLoss: 0 };
  online = [D, E, B];
  sets.length = 0; logs.length = 0;
  let threw = null;
  try { timers[0].fn(); } catch (e) { threw = e; }
  yes('A15 an actor the engine has no user for is handed nothing and asks for no stats',
      !threw && sets.filter((s) => s.id === D).length === 0 && !logs.some((l) => l.indexOf('user 65535') >= 0));
  yes('A16 a user gone between the calls is said in the log with whose it was (' + logs.join(' | ') + ')',
      logs.length === 1 && logs[0].indexOf('ping: no reading for ff00002d (user 9)') === 0 && logs[0].indexOf('no user 9') > 0);
  yes('A17 and the others on are still handed theirs',
      sets.length === 1 && sets[0].id === B && sets[0].value.last === 151);

  // The owner script, as the engine runs it: every frame, with ctx.value and ctx.state.
  const script = prop.updateOwner;
  const heard = [];
  const state = {};
  const value = { last: 97, average: 60, lowest: 31, loss: 1.2, n: 7 };
  const frame = function (hook) {
    const gl = {};
    if (hook) { gl.thornswoodPing = function (v) { heard.push(v); }; }
    vm.runInNewContext(script, { ctx: { value: value, state: state }, globalThis: gl });
  };
  frame(false);
  yes('A11 with no front hook yet the reading waits', heard.length === 0 && state.thornswoodPing === undefined);
  frame(true); frame(true); frame(true);
  yes('A12 the hook is handed the reading once, however many frames run',
      heard.length === 1 && heard[0].last === 97 && heard[0].average === 60 && heard[0].lowest === 31 && heard[0].loss === 1.2);
  value.n = 8; value.last = 55;
  frame(true);
  yes('A13 the next reading is handed too', heard.length === 2 && heard[1].last === 55);

  // A hook that throws: the throw reaches the client's update service, which
  // logs it, once for that reading, not again on every frame.
  value.n = 9;
  let thrown = 0;
  const throwing = function () {
    try {
      vm.runInNewContext(script, { ctx: { value: value, state: state },
        globalThis: { thornswoodPing: function () { throw new Error('hook broke'); } } });
    } catch (e) { thrown++; }
  };
  throwing(); throwing(); throwing();
  yes('A18 a hook that throws lets the throw out once for that reading (' + thrown + ')', thrown === 1);

  yes('A14 the property is listed in docs/SAVED-FORM-IDS.md',
      /\| `thornswoodPing` \| small-helpers\.ts \| no form id \| view \|/.test(read('docs', 'SAVED-FORM-IDS.md')));
});

// ================================================================= B. front
attempt('B', function () {
  const block = between(front, '  let pingNow = null;', '    return \'readings: \' + ping + \'; \' + page;\n  }');
  yes('B1 the front\'s ping and page speed block is there', !!block);
  if (!block) { return; }
  const g = {};
  const logs = [];
  const js = [];
  const made = new Function('globalThis', 'log', 'T',
    block + '\nreturn { readingsLine: readingsLine, heardPageSpeed: heardPageSpeed, ' +
    'open: function (v) { settingsShown = v; } };')(
    g, function () { logs.push(Array.prototype.join.call(arguments, ' ')); }, { js: function (c) { js.push(c); } });

  const now = Date.now();
  yes('B2 before anything is measured the line says so',
      made.readingsLine(now) === 'readings: ping not measured yet; page speed not reported yet');

  g.thornswoodPing({ last: 42, average: 40, lowest: 31, loss: 1.2 });
  yes('B3 a reading with the Settings panel down is only kept', js.length === 0);
  made.open(true);
  g.thornswoodPing({ last: 97, average: 60, lowest: 31, loss: 1.2 });
  yes('B4 a reading with the Settings panel up goes to it',
      js.length === 1 && /thornswoodSettings\.setPing\(\{"last":97,"average":60,"lowest":31,"loss":1\.2,"at":\d+\}\)/.test(js[0]));
  g.thornswoodPing({ last: 'x' });
  yes('B5 a reading that is not a number is dropped', js.length === 1);

  made.heardPageSpeed(JSON.stringify({ longTasks: 2, longestMs: 180, blockedMs: 260, seconds: 30, loadMs: 1840, readyMs: 900, heapMb: 23 }));
  const line = made.readingsLine(Date.now());
  yes('B6 the thirty-second line carries the ping and the page speed (' + line + ')',
      /^readings: ping 97ms \(average 60, lowest 31, loss 1\.2%, \d+s old\); page: 2 long task\(s\) in 30s, longest 180ms, 260ms in all, loaded in 1840ms, script memory 23 MB$/.test(line));
  made.heardPageSpeed(JSON.stringify({ longTasks: null, longestMs: 0, blockedMs: 0, seconds: 30, loadMs: null, readyMs: null, heapMb: null }));
  yes('B7 a browser that cannot see long tasks is said so',
      /page: long tasks not measured by this browser, loaded in \?ms$/.test(made.readingsLine(Date.now())));
  made.heardPageSpeed('not json');
  yes('B8 a report that cannot be read is logged and the last one kept',
      logs.length === 1 && /page speed: the page sent what could not be read/.test(logs[0]) &&
      /long tasks not measured/.test(made.readingsLine(Date.now())));

  yes('B9 the line is written with the frame line, every thirty seconds',
      /menu asks a frame; the client draws ' \+ drawnByClient\(\)\);\n    log\(readingsLine\(now\)\);/.test(front));
  yes('B10 the page\'s report is heard on the front\'s channel',
      /if \(what\.indexOf\('page:speed '\) === 0\) \{ heardPageSpeed\(what\.slice\('page:speed '\.length\)\); return; \}/.test(front));
  yes('B11 the Settings state carries the ping, and opening and closing it are kept',
      /ping: pingNow\n    \};/.test(front) && /settingsShown = true; T\.claimFocus\('settings', true\)/.test(front) &&
      /settingsShown = false; T\.claimFocus\('settings', false\)/.test(front));
  yes('B12 the front log is one of the logs the launcher sends with the session',
      /"thornswood-front\.log"/.test(read('launcher', 'app', 'Discord.cs')));
});

// ================================================================== C. page
attempt('C', function () {
  const block = between(bridge, '  var SPEED_EVERY_MS = 30000;', '  setInterval(speedReport, SPEED_EVERY_MS);');
  yes('C1 the page speed block is in the bridge', !!block);
  if (!block) { return; }
  function rig(longtask) {
    const r = { told: [], timers: [], observer: null };
    const win = {
      PerformanceObserver: function (cb) { r.observer = { cb: cb }; this.observe = function (o) { r.observer.opts = o; }; }
    };
    win.PerformanceObserver.supportedEntryTypes = longtask ? ['longtask', 'navigation'] : ['navigation'];
    const perf = {
      getEntriesByType: function (t) { return t === 'navigation' ? [{ loadEventEnd: 1840.4, domContentLoadedEventEnd: 900.2 }] : []; },
      memory: { usedJSHeapSize: 24 * 1048576 }
    };
    r.report = new Function('window', 'PerformanceObserver', 'performance', 'tell', 'setInterval',
      block + '\nreturn speedReport;')(
      win, win.PerformanceObserver, perf, function (w) { r.told.push(w); },
      function (fn, ms) { r.timers.push({ fn: fn, ms: ms }); });
    r.win = win;
    r.entries = function (list) { r.observer.cb({ getEntries: function () { return list; } }); };
    return r;
  }
  const r = rig(true);
  yes('C2 long tasks are observed, with any from before the page got this far',
      !!r.observer && r.observer.opts.type === 'longtask' && r.observer.opts.buffered === true);
  yes('C3 nothing is sent until the first 30 s are up', r.told.length === 0);
  r.entries([{ duration: 61.2 }, { duration: 180.4 }]);
  r.entries([{ duration: 52 }]);
  r.report();
  const sent = r.told.length === 1 && r.told[0].indexOf('page:speed ') === 0 ? JSON.parse(r.told[0].slice(11)) : null;
  yes('C4 the report counts the long tasks, the longest and their sum, the load and the memory (' + r.told.join(' | ') + ')',
      !!sent && sent.longTasks === 3 && sent.longestMs === 180 && sent.blockedMs === 293 &&
      sent.loadMs === 1840 && sent.readyMs === 900 && sent.heapMb === 24 && typeof sent.seconds === 'number');
  yes('C5 the Settings panel reads the same numbers off the page',
      r.win.thornswoodPageSpeed.longTasks === 3 && r.win.thornswoodPageSpeed.longestMs === 180 && r.win.thornswoodPageSpeed.at > 0);
  r.report();
  const next = JSON.parse(r.told[1].slice(11));
  yes('C6 each report counts only its own 30 s', next.longTasks === 0 && next.longestMs === 0 && next.blockedMs === 0);
  const blind = rig(false);
  blind.report();
  yes('C7 a browser that cannot see long tasks sends null for them, not 0',
      !blind.observer && JSON.parse(blind.told[0].slice(11)).longTasks === null);
  yes('C8 the report runs every 30 s on the bridge\'s own timer, on the front\'s channel',
      /setInterval\(speedReport, SPEED_EVERY_MS\);/.test(bridge) && /function tell\(what\) \{\n    try \{ sp\.sendMessage\('thornswood-front', what\);/.test(bridge));
});

// ============================================================== D. settings
attempt('D', function () {
  const p = require('./fixtures/panel-page.js')();
  p.run('thornswood-settings.js', require('./fixtures/esc-menu.js').themed('thornswood-settings.js'));
  const api = p.win.thornswoodSettings;
  api.open();
  const tab = p.doc.querySelector('[data-what="connection"]');
  yes('D1 Settings has a Connection page', !!tab && tab.textContent === 'Connection');
  if (!tab) { return; }
  p.fire(tab, 'click');
  const lift = between(settings, '  // -- Connection (#9081)', '  var PAGES = {') || '';
  // Each row as "what: value".
  const draw = function (ping, speed) {
    p.win.thornswoodPageSpeed = speed;
    api.setPing(ping);
    return p.doc.getElementById('ts-settings-page').querySelectorAll('tr').map(function (r) {
      return r.querySelectorAll('td').map(function (c) { return c.textContent; }).join(': ');
    }).join('; ');
  };
  const none = draw(null, null);
  yes('D2 before anything is measured it says so', none === 'Ping: Measuring; Pauses: Measuring');
  const good = draw({ last: 42, average: 40, lowest: 31, loss: 1.2 }, { at: 1, longTasks: 0, longestMs: 0, seconds: 30, loadMs: 1840, heapMb: 23 });
  yes('D3 the ping is drawn with its average, lowest and loss (' + good + ')',
      /^Ping: 42 ms Good; Average: 40 ms; Lowest since you joined: 31 ms; Packets lost: 1\.2%;/.test(good));
  yes('D4 the page speed is drawn', /Pauses in the last 30 seconds: 0; Loaded in: 1\.8 s; Memory: 23 MB$/.test(good));
  const slow = draw({ last: 240, average: 200, lowest: 90, loss: 0 }, { at: 1, longTasks: 1, longestMs: 180, seconds: 30, loadMs: null, heapMb: null });
  yes('D5 a slow ping is said to be slow, and a pause with its longest', /240 ms Slow/.test(slow) && /: 1, the longest 180 ms$/.test(slow));
  const blind = draw(null, { at: 1, longTasks: null });
  yes('D6 a browser that cannot see long tasks says no number of pauses', blind === 'Ping: Measuring');
  p.fire(p.doc.querySelector('[data-what="keys"]'), 'click');
  const before = p.doc.getElementById('ts-settings-page').innerHTML;
  api.setPing({ last: 5, average: 5, lowest: 5, loss: 0 });
  yes('D7 a new ping redraws the Connection page and no other', p.doc.getElementById('ts-settings-page').innerHTML === before && !/5 ms/.test(before));
  yes('D9 the words follow the writing rules: no em dash, never the word player',
      [lift, between(bridge, '  // ----------------------------------------------------------- page speed --', 'setInterval(speedReport, SPEED_EVERY_MS);') || '']
        .every(function (t) { return t.indexOf(String.fromCharCode(0x2014)) === -1 && !/\bplayers?\b/i.test(t); }));
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
