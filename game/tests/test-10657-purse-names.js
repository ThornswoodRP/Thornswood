'use strict';
// test-10657-purse-names.js
//
//     node game/tests/test-10657-purse-names.js
//
// The With column of the Purse page under K (#10657). The gold and trade log
// handed the purse book the other side's real name, so after a trade between
// two strangers each one's page named the other, and a take off a body named
// whose body it was, while the trade receipts on the same page said Stranger
// (#7476). Now each page gets the name that person knows the other by, and
// the log's own rows, which staff read, keep the real names.
//
// The ledger and purse blocks are run out of the built game/gamemode.js in a
// vm, over a small stand-in mp and a stand-in social block that knows who is
// whose friend, and called the way the trade and gold events call them.
//
// Read only: the ledger's flag file is read from a folder that does not
// exist, and nothing is written.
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
function block(name) {
  const a = gm.indexOf('// ==== thornswood ' + name + ' ===='), b = gm.indexOf('// ==== end thornswood ' + name + ' ====');
  return a >= 0 && b > a ? gm.slice(a, b) : '';
}
const LEDGER = block('ledger'), PURSE = block('purse');
yes('the ledger and purse blocks are in the built gamemode', !!LEDGER && !!PURSE);

const GOLD = 0xf;
const AELA = 0xff000a01, BRYN = 0xff000b02, CARL = 0xff000c03, CHEST = 0x0001a2b3;
const props = {
  [AELA]: { profileId: 101, appearance: { name: 'Aela' }, worldOrCellDesc: 'c' },
  [BRYN]: { profileId: 202, appearance: { name: 'Brynjolf' }, worldOrCellDesc: 'c' },
  [CARL]: { profileId: 303, appearance: { name: 'Carlotta' }, worldOrCellDesc: 'c' },
  [CHEST]: { baseDesc: '1a2b3:Skyrim.esm' }
};
// Aela and Carlotta are friends; Brynjolf is a stranger to both.
const FRIENDS = { 101: [303], 303: [101] };
const mp = standInEngine({
  makeProperty: function () {},
  get: function (id, k) { return (props[id] || {})[k]; },
  set: function (id, k, v) { (props[id] = props[id] || {})[k] = JSON.parse(JSON.stringify(v)); },
  getServerSettings: function () { return { privDir: path.join(ROOT, 'no-such-folder-10657') }; }
});
const ctx = {
  mp: mp, console: { log: function () {} }, Date: Date, Map: Map, Number: Number, String: String, Array: Array,
  JSON: JSON, Math: Math, Object: Object, require: require, setInterval: function () { return 0; }, clearInterval: function () {}
};
ctx.globalThis = ctx;
ctx.__thornswoodSocial = {
  nameSeenBy: function (viewer, other) {
    const me = props[viewer].profileId, them = props[other].profileId;
    return me === them || (FRIENDS[me] || []).indexOf(them) >= 0 ? props[other].appearance.name : 'Stranger';
  }
};
vm.createContext(ctx);
vm.runInContext(LEDGER, ctx);
vm.runInContext(PURSE, ctx);
const L = ctx.__thornswoodLedger, P = ctx.__thornswoodPurse;
function gold(id, n) { mp.set(id, 'inventory', { entries: [{ baseId: GOLD, count: n }] }); }
function top(id) { return P.view(id)[0] || {}; }

[AELA, BRYN, CARL].forEach(function (id) { gold(id, 100); P.check(id); });

// A trade between strangers: Aela gives Brynjolf 50 gold.
gold(AELA, 50); gold(BRYN, 150);
const row = L.trade('trade', AELA, BRYN, { gold: 50, items: [] }, { gold: 0, items: [] });
yes('after a trade with a stranger, Aela\'s Purse page says Stranger (' + JSON.stringify(top(AELA)) + ')',
  top(AELA).what === 'Trade' && top(AELA).with === 'Stranger');
yes('  and so does Brynjolf\'s (' + top(BRYN).with + ')', top(BRYN).what === 'Trade' && top(BRYN).with === 'Stranger');
yes('  while the log\'s row, which staff read, keeps both real names',
  !!row && row.from && row.from.name === 'Aela' && row.to && row.to.name === 'Brynjolf');

// A trade between friends names them.
gold(AELA, 40); gold(CARL, 110);
L.trade('trade', AELA, CARL, { gold: 10, items: [] }, { gold: 0, items: [] });
yes('a trade between friends names each to the other (' + top(AELA).with + ', ' + top(CARL).with + ')',
  top(AELA).with === 'Carlotta' && top(CARL).with === 'Aela');

// A sale to the company: the worker is a person, a stranger to Brynjolf.
gold(BRYN, 180); gold(CARL, 110);
L.trade('sale', BRYN, CARL, { gold: 0, items: [] }, { gold: 30, items: [] });
yes('a sale to a worker he does not know says Stranger (' + top(BRYN).with + ')', top(BRYN).what === 'Sale' && top(BRYN).with === 'Stranger');

// Gold taken off a body: a stranger's, then a friend's.
L.gold('take', AELA, GOLD, 20, BRYN, 0);
gold(AELA, 60);
yes('gold taken off a stranger\'s body says Stranger (' + top(AELA).with + ')', top(AELA).what === 'Taken' && top(AELA).with === 'Stranger');
L.gold('take', AELA, GOLD, 5, CARL, 0);
gold(AELA, 65);
yes('  and off a friend\'s body names them (' + top(AELA).with + ')', top(AELA).with === 'Carlotta');
L.gold('take', AELA, GOLD, 5, CHEST, 0);
gold(AELA, 70);
yes('  and out of a chest names nobody', top(AELA).what === 'Taken' && !top(AELA).with);

const src = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'ledger.ts'), 'utf8');
yes('the ledger hands the purse no appearance name of the other side',
  !/purse\.(done|about)\([^;]*nameOf\(/.test(src) && !/purse\.about\([^;]*owner\.name/.test(src));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
