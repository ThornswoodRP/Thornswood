// test-4777-npc-start-closes.js
//
// #4777. When the NPC start failed, the server used to carry on with no NPC
// population: every NPC in the plugins stood, each came back after the
// engine's 25 seconds, and each new life paid a fresh body roll and warrior
// kill credit, so a bandit killed every half minute was gold with no limit.
// Now a load whose NPC start failed is closed: everybody online is told why
// and their session ends five seconds later, so nobody is in the world to
// kill a bandit twice. A load whose NPCs start opens it again.
//
// A. The real startup block, made to fail, records why; one that is not
//    main or dev, or that starts, records nothing.
// B. The closing block, over a failed start: each person online is told once,
//    on chat and on the line their character choice reads, and ended after
//    five seconds; somebody who joins later is too; nobody is in the world
//    for a bandit's second death.
// C. Over a start that did not fail it does nothing, and a reload stops the
//    last load's sweep.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function between(start, end) {
  const a = gm.indexOf(start);
  if (a < 0) { return null; }
  const b = gm.indexOf(end, a + start.length);
  return b < 0 ? null : gm.slice(a, b + end.length);
}
const startup = between('// NPC SERVER STARTUP BEGIN', '// NPC SERVER STARTUP END');
const closing = between('NOBODY PLAYS ON A SERVER WHOSE NPCS DID NOT START (#4777).', '\n})();');
yes('the startup and the closing blocks are in the built gamemode', !!startup && !!closing);

function sandbox(settings, failWith) {
  const logs = [];
  const box = {
    console: console, JSON: JSON, Object: Object, Number: Number, String: String, Error: Error,
    log: function (s) { logs.push(String(s)); },
    mp: standInEngine({
      getServerSettings: function () { return settings; },
      prepareNpcLoad: function () { if (failWith) { throw new Error(failWith); } }
    })
  };
  box.globalThis = box;
  vm.createContext(box);
  return { box: box, logs: logs };
}

// ===================================================================== A
if (startup) {
  const s = sandbox({ thornswoodServer: 'dev', loadOrder: [] }, 'Merchant catalogue does not match the installed load order');
  vm.runInContext(startup, s.box);
  yes('A1 a failed NPC start records why', s.box.__thornswoodNpcStartFailed === 'Merchant catalogue does not match the installed load order');
  yes('A2 and still logs it as before', s.logs.some(function (l) { return /NPC server runtime failed to start/.test(l); }));
  const t = sandbox({ thornswoodServer: 'test' }, '');
  t.box.__thornswoodNpcStartFailed = 'left from the last load';
  vm.runInContext(startup, t.box);
  yes('A3 a server that runs no NPCs (not main or dev) records nothing, and a new load clears the last one\'s',
      t.box.__thornswoodNpcStartFailed === '');
}

// ===================================================================== B
function closingWorld(failed) {
  const timers = [], intervals = [], said = [], lines = [], kicked = [], logs = [];
  const people = { 0x14: { pid: 100, user: 3 } };
  const box = {
    console: console, Number: Number, String: String,
    log: function (s) { logs.push(String(s)); },
    guard: function (name, fn) { return function () { try { return fn.apply(null, arguments); } catch (e) { logs.push(name + ' threw ' + e); } }; },
    setTimeout: function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; },
    setInterval: function (fn, ms) { const h = { fn: fn, ms: ms, on: true }; intervals.push(h); return h; },
    clearInterval: function (h) { if (h) { h.on = false; } },
    mp: standInEngine({
      get: function (id, what) {
        if (id === 0 && what === 'onlinePlayers') { return Object.keys(people).map(Number); }
        if (what === 'profileId' && people[id]) { return people[id].pid; }
        throw new Error('no ' + what);
      },
      getUserByActor: function (id) { return people[id] ? people[id].user : -1; },
      kick: function (u) { kicked.push(u); for (const k of Object.keys(people)) { if (people[k].user === u) { delete people[k]; } } }
    }),
    __thornswoodToProfile: function (pid, text) { said.push({ pid: pid, text: text }); },
    __thornswoodSayLine: function (pid, what) { lines.push({ pid: pid, what: what }); },
    __thornswoodNpcStartFailed: failed
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext('(function () {' + closing.slice(closing.indexOf('(function () {') + '(function () {'.length), box);
  return { box: box, timers: timers, intervals: intervals, said: said, lines: lines, kicked: kicked, logs: logs, people: people };
}

if (closing) {
  const W = closingWorld('Merchant catalogue does not match the installed load order');
  yes('B1 a failed start says in the log that the server is closed, and why',
      W.logs.some(function (l) { return /server is closed to everybody/.test(l) && /does not match the installed load order/.test(l); }));
  yes('B2 the person online is told at once, in chat', W.said.length === 1 && W.said[0].pid === 100 &&
      /did not start, so nobody can play on it until staff fix it\. Your character is safe\./.test(W.said[0].text));
  yes('B3 and on the line their character choice reads, so their game goes back to it with the sentence',
      W.lines.length === 1 && W.lines[0].pid === 100 && W.lines[0].what.end === W.said[0].text);
  yes('B4 their session ends five seconds later', W.timers.length === 1 && W.timers[0].ms === 5000 && W.kicked.length === 0);
  W.intervals[0].fn();
  yes('B5 a sweep before then does not tell them twice', W.said.length === 1 && W.timers.length === 1);
  W.timers[0].fn();
  yes('B6 then it ends', W.kicked.length === 1 && W.kicked[0] === 3);
  // The bandit: nobody is left in the world to kill it a second time.
  yes('B7 so nobody is in the world when a bandit stands up after 25 seconds to be killed again',
      Object.keys(W.people).length === 0);
  W.people[0x15] = { pid: 101, user: 4 };
  W.intervals[0].fn();
  yes('B8 somebody who joins while it is closed is told and ended the same way',
      W.said.length === 2 && W.said[1].pid === 101 && W.timers.length === 2);
  W.timers[1].fn();
  yes('B9 and their session ends too', W.kicked.length === 2 && W.kicked[1] === 4);
  yes('B10 it sweeps every two seconds', W.intervals.length === 1 && W.intervals[0].ms === 2000 && W.intervals[0].on);
  const EM = String.fromCharCode(0x2014);
  yes('B11 the words are clean', W.said[0].text.indexOf(EM) < 0 && !/pla(y)er/i.test(W.said[0].text));

  // ===================================================================== C
  const ok = closingWorld('');
  yes('C1 a start that did not fail closes nothing', ok.said.length === 0 && ok.timers.length === 0 && ok.intervals.length === 0);
  const again = closingWorld('still broken');
  const first = again.intervals[0];
  again.box.__thornswoodNpcStartFailed = '';
  vm.runInContext('(function () {' + closing.slice(closing.indexOf('(function () {') + '(function () {'.length), again.box);
  yes('C2 a reload whose NPCs start stops the last load\'s sweep', first.on === false && again.intervals.length === 1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
