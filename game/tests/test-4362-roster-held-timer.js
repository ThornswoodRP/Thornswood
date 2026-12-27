'use strict';
/*
  test-4362-roster-held-timer.js

      node game/tests/test-4362-roster-held-timer.js

  #4362. The roster block posted the book to the site on every change, and
  every post ran the held report: door.json and allowed.json read again and
  mp.getActorsByProfileId once for every allowed profile. The note beside it
  said once after a start and every five minutes. And while the file write
  failed, the same unchanged book was posted every four seconds.

    T  over five minutes of a name changing every four seconds, the held
       report is measured on its own timer (at most three times: before the
       first post, at the start's post and at five minutes), not once a post
    P  every post still carries the last measured checked and held lists, as
       the site's deletion marks need (#3677), and the whole book (#6904)
    F  while the write fails, a change is posted once, not every four seconds
    N  a character the world gains is in the held list after the next timer

  Runs the roster block out of the built game/gamemode.js with a stand-in
  server: a clock, files, mp and https of its own. Writes nothing.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const gm = fs.readFileSync(GM, 'utf8').split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = gm.indexOf('// ==== thornswood character roster ====');
const b = gm.indexOf('// ==== end thornswood character roster ====');
yes('the roster block is in gamemode.js', a >= 0 && b > a);
const block = gm.slice(a, b);

function world() {
  const w = { t: 1700000000000, timers: [], posts: [], allowedReads: 0, lookups: 0, writeFails: false,
              name: 'Asta', heldPids: { 3: true } };
  const PROFILES = [];
  for (let i = 1; i <= 50; i++) PROFILES.push(i);
  const files = {};
  files[path.join('private', 'door.json')] = JSON.stringify({ site: 'https://site.test', key: 'k' });
  files[path.join('private', 'allowed.json')] = JSON.stringify({ profiles: PROFILES });
  const fakeFs = {
    readFileSync: function (p) {
      if (p === path.join('private', 'allowed.json')) w.allowedReads++;
      if (!Object.prototype.hasOwnProperty.call(files, p)) { const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e; }
      return files[p];
    },
    writeFileSync: function () {}, existsSync: function () { return true; }, mkdirSync: function () {},
    statSync: function () { return { mtimeMs: 0, isDirectory: function () { return true; } }; },
    renameSync: function () {}, unlinkSync: function () {}, appendFileSync: function () {}
  };
  const https = {
    request: function (opts, cb) {
      let body = '';
      const req = {
        on: function () { return req; },
        end: function (s) { body = String(s || ''); w.posts.push({ at: w.t, msg: JSON.parse(body) }); cb({ statusCode: 200, resume: function () {} }); },
        destroy: function () {}
      };
      return req;
    }
  };
  class FakeDate extends Date { constructor(...x) { if (x.length) super(...x); else super(w.t); } static now() { return w.t; } }
  const mp = standInEngine({
    get: function (id, prop) {
      if (id === 0 && prop === 'onlinePlayers') return [100];
      if (prop === 'profileId') return 1;
      if (prop === 'appearance') return { name: w.name, raceId: 0, isFemale: false };
      return null;
    },
    getActorsByProfileId: function (pid) { w.lookups++; return w.heldPids[pid] ? [0x10000 + pid] : []; },
    writeFileWhole: function () { if (w.writeFails) throw new Error('disk full'); },
    lookupEspmRecordById: function () { return null; },
    getIdFromDesc: function () { return 0; }
  });
  const box = {
    console: { log: function () {}, error: function () {} },
    require: function (m) { if (m === 'fs') return fakeFs; if (m === 'path') return path; if (m === 'https') return https; return {}; },
    mp: mp, Date: FakeDate, Math: Math, JSON: JSON, Number: Number, String: String, Array: Array, Object: Object,
    Buffer: Buffer, URL: URL,
    setTimeout: function (fn, ms) { w.timers.push({ fn: fn, at: w.t + ms, every: 0 }); return w.timers.length; },
    setInterval: function (fn, ms) { w.timers.push({ fn: fn, at: w.t + ms, every: ms }); return w.timers.length; },
    clearInterval: function (id) { if (w.timers[id - 1]) w.timers[id - 1].gone = true; },
    clearTimeout: function (id) { if (w.timers[id - 1]) w.timers[id - 1].gone = true; }
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(block, box, { filename: 'gamemode.js (roster)' });
  // Runs the clock forward a second at a time, firing what falls due.
  w.advance = function (ms, each) {
    const end = w.t + ms;
    while (w.t < end) {
      w.t += 1000;
      if (each) each(w.t);
      for (const tm of w.timers) {
        while (!tm.gone && tm.at <= w.t) {
          tm.fn();
          if (tm.every) tm.at += tm.every; else tm.gone = true;
        }
      }
    }
  };
  return w;
}

// --------------------------------------------------------------- T, P --
{
  const w = world();
  let n = 0;
  // A new name every four seconds for five minutes and twenty seconds.
  w.advance(320000, function (t) { if (t % 4000 === 0) { n++; w.name = 'Asta ' + n; } });
  const measures = w.allowedReads;
  yes('T the book was posted on its changes (' + w.posts.length + ' posts)', w.posts.length >= 70);
  yes('T but the held report was measured on its own timer, at most three times in five minutes (' + measures +
      ' reads of allowed.json, ' + w.lookups + ' lookups for 50 profiles)', measures >= 2 && measures <= 3 && w.lookups <= 150);
  yes('P every post carries the checked and held lists the site\'s deletion marks read',
      w.posts.every(function (p) { return Array.isArray(p.msg.checked) && Array.isArray(p.msg.held) && p.msg.checked.length === 50; }));
  yes('P and the held list measured: profile 3 is held', w.posts.every(function (p) { return p.msg.held.join() === '3'; }));
  yes('P and the whole book, with the server\'s name', w.posts.every(function (p) { return p.msg.who && p.msg.who['1'] && p.msg.server === 'main'; }));
}

// ------------------------------------------------------------------- F --
{
  const w = world();
  w.advance(20000);
  const before = w.posts.length;
  w.writeFails = true;
  w.name = 'Brand';
  w.advance(60000);
  const sent = w.posts.slice(before);
  yes('F while the write fails, the change is posted once, not every four seconds (' + sent.length + ' posts in a minute)',
      sent.length === 1 && sent[0].msg.who['1'].name === 'Brand');
  w.writeFails = false;
  w.name = 'Cira';
  w.advance(8000);
  yes('F and the next change is posted again', w.posts.slice(before + 1).some(function (p) { return p.msg.who['1'].name === 'Cira'; }));
}

// ------------------------------------------------------------------- N --
{
  const w = world();
  w.advance(20000);
  w.heldPids[7] = true;
  w.advance(300000);
  const last = w.posts[w.posts.length - 1];
  yes('N a character the world gains is held in the post after the next five-minute timer (' + (last && last.msg.held.join()) + ')',
      !!last && last.msg.held.join() === '3,7');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
