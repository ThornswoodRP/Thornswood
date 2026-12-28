'use strict';
// test-10663-group-name.js
//
//     node game/tests/test-10663-group-name.js
//
// #10663. /b and /f let somebody in several businesses or factions pick one
// by starting the line with its name, and cut the name off (chat.md). The
// same was done for somebody in only one, where there is nothing to pick, so
// "/b The Bannered Mare is open tonight" reached the business as "is open
// tonight", and a line that was only the name was refused.
//
//   O  in one business the whole line goes, its name and all
//   T  in two, the name still picks one and is cut off, and a line without
//      a name still asks which
//
// Runs the office block (OFFICE-START to OFFICE-END) out of the built
// game/gamemode.js in a vm, with stand-in groups; writes nothing.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = src.indexOf('/* OFFICE-START */'), b = src.indexOf('/* OFFICE-END */');
yes('the office block is in the built gamemode', a >= 0 && b > a);

function office(names) {
  const ctx = { console: console };
  vm.runInNewContext(src.slice(a, b) + '\nthis.thornswoodOffice = thornswoodOffice;', ctx);
  const spread = [];
  const none = { readFileSync: function () { const e = new Error('no'); e.code = 'ENOENT'; throw e; }, mkdirSync: function () {} };
  const o = ctx.thornswoodOffice({
    fs: none, path: path, privDir: path.join(ROOT, 'no-such-folder-10663'), mp: { writeFileWhole: function () {} },
    log: function () {}, now: Date.now, silenced: function () { return false; }, nameOf: function () { return 'Ysolda'; },
    online: function () { return []; }, watching: function () { return false; }, show: function () {},
    pinned: function () {}, property: function () { return {}; },
    spread: function (key, p, actorId, pid, line) { spread.push({ key: key, line: line }); }
  });
  const keys = Object.keys(names);
  o.provide('book', {
    exists: function (k) { return keys.indexOf(k) >= 0; }, name: function (k) { return names[k]; },
    kind: function () { return 'business'; }, members: function () { return [1000]; },
    belongs: function (k, pid) { return pid === 1000; }, can: function () { return true; },
    keys: function (pid) { return pid === 1000 ? keys : []; }
  });
  return { say: function (words) { return { why: o.sayTo(0xff001600, 1000, 'business', words), spread: spread.splice(0) }; } };
}

if (a >= 0 && b > a) {
  const one = office({ 'book:mare': 'The Bannered Mare' });
  let r = one.say('The Bannered Mare is open tonight, come by');
  yes('O1 in one business, a line that starts with its name goes whole (' + JSON.stringify(r.spread[0] && r.spread[0].line) + ')',
    !r.why && r.spread.length === 1 && r.spread[0].line === 'The Bannered Mare is open tonight, come by');
  r = one.say('The Bannered Mare');
  yes('O2 a line that is only its name is said, not refused (' + JSON.stringify(r.why) + ')',
    !r.why && r.spread.length === 1 && r.spread[0].line === 'The Bannered Mare');
  r = one.say('Open tonight');
  yes('O3 a line without the name still goes', !r.why && r.spread[0].line === 'Open tonight');

  const two = office({ 'book:mare': 'The Bannered Mare', 'book:bee': 'The Bee and Barb' });
  r = two.say('The Bee and Barb is open tonight');
  yes('T1 in two, the name picks one and is cut off (' + JSON.stringify(r.spread[0]) + ')',
    !r.why && r.spread.length === 1 && r.spread[0].key === 'book:bee' && r.spread[0].line === 'is open tonight');
  r = two.say('Open tonight');
  yes('T2 in two, a line without a name asks which (' + r.why + ')',
    /^Which business\? /.test(r.why) && r.spread.length === 0);
  r = two.say('The Bannered Mare');
  yes('T3 in two, the name alone asks for what to say (' + r.why + ')', r.why === '/b and what to say.');
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
