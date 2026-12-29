'use strict';
// test-10647-purse-rows.js
//
//     node game/tests/test-10647-purse-rows.js
//
// The Purse page's rows (game/gamemode/purse.ts). A change the ledger is only
// told of after it moved gold, a pickup or a finished trade, was booked with
// every change since the page last looked, and a reason given before (a take
// off a body) was thrown away: 50 taken and then 5 picked up read "Picked up
// +55" (#10647). done now takes the amount that moved, writes down whatever
// moved before it under its own reason or as Other, then books its own.
//
// The purse block is run out of the built game/gamemode.js in a vm, over a
// small stand-in mp, and called the way ledger.gold and ledger.trade call it;
// those calls are read out of the same file.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GM || path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const a = gm.indexOf('// ==== thornswood purse ===='), b = gm.indexOf('// ==== end thornswood purse ====');
yes('the purse block is in the built gamemode', a >= 0 && b > a);
const props = {};
const mp = standInEngine({
  makeProperty: function () {},
  get: function (id, k) { return (props[id] || {})[k]; },
  set: function (id, k, v) { (props[id] = props[id] || {})[k] = JSON.parse(JSON.stringify(v)); }
});
const ctx = { mp: mp, console: { log: function () {} }, Date: Date, Map: Map, Number: Number, String: String, Array: Array, JSON: JSON, Math: Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(gm.slice(a, b), ctx);
const P = ctx.__thornswoodPurse;
function gold(id, n) { mp.set(id, 'inventory', { entries: [{ baseId: 0xf, count: n }] }); }
function rows(id) { return P.view(id).map(function (r) { return r.what + ' ' + (r.gold > 0 ? '+' : '') + r.gold + (r.with ? ' (' + r.with + ')' : '') + ' after ' + r.after; }); }
function same(got, want) { return JSON.stringify(got) === JSON.stringify(want); }
function sums(id) { const r = P.view(id); return r.length && r[0].after === r.reduce(function (n, x) { return n + x.gold; }, r[r.length - 1].after - r[r.length - 1].gold); }

// 1. A take off a body (asked first), then a pickup (told after).
const A = 0xff000001; mp.set(A, 'profileId', 7); gold(A, 100); P.check(A);
P.about(A, 'Taken', 'Bandit');
gold(A, 150);
gold(A, 155);
P.done(A, 'Picked up', '', 5);
const g1 = rows(A);
yes('a take and then a pickup are two rows, each with its own reason (' + g1.join(' / ') + ')',
  same(g1, ['Picked up +5 after 155', 'Taken +50 (Bandit) after 150']));
yes('the rows add up to the purse', sums(A));

// 2. Gold nothing named, then a trade that gives 10 away.
const B = 0xff000002; mp.set(B, 'profileId', 8); gold(B, 100); P.check(B);
gold(B, 150);
gold(B, 140);
P.done(B, 'Trade', 'Bob', -10);
const g2 = rows(B);
yes('unnamed gold before a trade is Other, and the trade is its own row (' + g2.join(' / ') + ')',
  same(g2, ['Trade -10 (Bob) after 140', 'Other +50 after 150']));

// 3. A pickup with nothing before it is one row, as it always was.
const C = 0xff000003; mp.set(C, 'profileId', 9); gold(C, 20); P.check(C);
gold(C, 32);
P.done(C, 'Picked up', '', 12);
yes('a pickup alone is one row', same(rows(C), ['Picked up +12 after 32']));

// The ledger tells the purse how much moved.
const ledger = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'ledger.ts'), 'utf8');
yes('a pickup tells the purse its count', /purse\.done\(actorId, 'Picked up', '', n\)/.test(ledger));
yes('a trade tells each side what it got less what it gave',
  /purse\.done\(a, [^;]*seenName\(a, b\), gb - ga\)/.test(ledger) && /purse\.done\(b, [^;]*seenName\(b, a\), ga - gb\)/.test(ledger));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
