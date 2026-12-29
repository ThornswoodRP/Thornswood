'use strict';
/*
  test-10675-split-stacks.js

      node tests/test-10675-split-stacks.js

  Issue #10675. takeItem and takeItemById (game/gamemode/gathering-stations.ts)
  took the whole count from the first stack of the item they found and said
  there were too few when that one stack was short. A stolen piece keeps a
  stack of its own, so a smith with one stolen iron ingot and five plain ones
  was refused a master key (two ingots) as carrying fewer.

  The real mintedEntry, takeFromStacks, takeItem and takeItemById are read
  out of game/gamemode.js (GM=<path> reads another build) and run over a
  stand-in pack. Checked: a take across two stacks; plain stacks first; a
  stack a block holds as its own is never counted or taken; too few is
  refused and leaves the pack as it was; and takeItemById the same.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');

const GM = process.env.GM || path.join(__dirname, '..', 'game', 'gamemode.js');
const src = fs.readFileSync(GM, 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '\n      got ' + JSON.stringify(got))); }
}

function fn(name) {
  const at = src.indexOf('\nfunction ' + name + '(');
  if (at < 0) return '';
  const end = src.indexOf('\n}\n', at + 1);
  return src.slice(at + 1, end + 3);
}

const INGOT = 0x5ace4;
let pack = null;
const ctx = {
  log() {},
  mp: standInEngine({ get: () => JSON.parse(JSON.stringify(pack)), set: (id, k, v) => { pack = JSON.parse(JSON.stringify(v)); } }),
  idOf: (d) => parseInt(String(d).split(':')[0], 16)
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fn('mintedEntry') + fn('takeFromStacks') + fn('takeItem') + fn('takeItemById'), ctx);

const count = () => pack.entries.filter((e) => e.baseId === INGOT).reduce((n, e) => n + e.count, 0);

pack = { entries: [{ baseId: INGOT, count: 1, owner: 0x1a2b3 }, { baseId: INGOT, count: 5 }] };
yes('two ingots are taken from one stolen and five plain (a master key cut)', ctx.takeItem(1, '5ace4:Skyrim.esm', 2) === true);
yes('and four are left', count() === 4, pack.entries);
yes('the plain stack is taken from first, so the stolen one is still there',
    pack.entries.some((e) => e.owner === 0x1a2b3 && e.count === 1) && pack.entries.some((e) => !e.owner && e.count === 3), pack.entries);

pack = { entries: [{ baseId: INGOT, count: 1, owner: 0x1a2b3 }, { baseId: INGOT, count: 1 }] };
yes('two ingots in two stacks of one each are both taken', ctx.takeItem(1, '5ace4:Skyrim.esm', 2) === true && count() === 0, pack.entries);
yes('and no empty stack is left behind', pack.entries.length === 0, pack.entries);

pack = { entries: [{ baseId: INGOT, count: 1 }, { baseId: 0xf, count: 30 }] };
const before = JSON.stringify(pack);
yes('one ingot is too few for two', ctx.takeItem(1, '5ace4:Skyrim.esm', 2) === false);
yes('and the pack is left as it was', JSON.stringify(pack) === before, pack);

pack = { entries: [{ baseId: INGOT, count: 3, npcEquipment: true }, { baseId: INGOT, count: 1 }] };
yes('a stack a block holds as its own is not counted', ctx.takeItem(1, '5ace4:Skyrim.esm', 2) === false);
yes('nor taken from', ctx.takeItem(1, '5ace4:Skyrim.esm', 1) === true &&
    pack.entries.length === 1 && pack.entries[0].npcEquipment === true && pack.entries[0].count === 3, pack.entries);

pack = { entries: [{ baseId: INGOT, count: 2, owner: 7 }, { baseId: INGOT, count: 2 }] };
yes('takeItemById takes across stacks the same way', ctx.takeItemById(1, INGOT, 3) === true && count() === 1 &&
    pack.entries[0].owner === 7, pack.entries);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
