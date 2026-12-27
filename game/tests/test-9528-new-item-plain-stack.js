// test-9528-new-item-plain-stack.js
//
//     node game/tests/test-9528-new-item-plain-stack.js
//
// #9528. A weapon a staff member gave was at once at the condition of the
// one the person already carried. addItem, which /give, the staff gives and
// every gathering reward use, put the new item onto the first entry of its
// record that nobody minted, and a piece's condition is on its name, so a
// plain Iron War Axe joined "Iron War Axe (86%)". Main, 17 December: the
// axe given at 5:56 PM and the old one were one "(86%)" stack in the game a
// minute later. A gathered ore could join a stolen stack the same way.
//
// What it checks, on the real addItem and mintedEntry out of game/gamemode.js:
//   G1 a given axe beside a worn-down one is a plain axe of its own;
//   G2 a second give joins that plain axe;
//   G3 nothing joins a stolen stack, an enchanted one or one with a health;
//   G4 a plain stack still takes what is added, as before;
//   G5 a minted entry is still left alone (#2675).
// Run it against the code before the change with GAMEMODE=<that file>: G1
// and G3 fail there.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const REPO_DIR = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(process.env.GAMEMODE || path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split('\r').join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

function liftFrom(src, first) {
  const from = '\n' + first;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) { return null; }
  const b = src.indexOf('\n}\n', a + 1);
  return b < 0 ? null : src.slice(a + 1, b + 3);
}

const addItemSrc = liftFrom(gm, 'function addItem(actorId, itemDesc, count) {');
const mintedSrc = liftFrom(gm, 'function mintedEntry(entry) {');
yes('addItem and mintedEntry are in the gamemode', !!addItemSrc && !!mintedSrc);

const AXE = 0x13790, ORE = 0x5acde, BOWL = 0x310d;
const IDS = { 'axe': AXE, 'ore': ORE, 'bowl': BOWL };
function rig(entries) {
  const store = { inventory: { entries: entries } };
  const g = {
    mp: standInEngine({ get: function (id, k) { return JSON.parse(JSON.stringify(store[k])); }, set: function (id, k, v) { store[k] = v; } }),
    idOf: function (d) { return IDS[d] || 0; },
    log: function () { },
    lootNotice: function () { },
    globalThis: { __thornswoodMinted: { dye: function (e) { return e.name === 'Blue Dye'; } } },
  };
  const make = new Function('mp', 'idOf', 'log', 'lootNotice', 'globalThis',
    mintedSrc + '\n' + addItemSrc + '\nreturn addItem;');
  const addItem = make(g.mp, g.idOf, g.log, g.lootNotice, g.globalThis);
  return { add: function (d, n) { return addItem(0xff00002c, d, n); }, pack: function () { return store.inventory.entries; } };
}

if (addItemSrc && mintedSrc) {
  {
    const r = rig([{ baseId: AXE, count: 1, name: 'Iron War Axe (86%)' }]);
    r.add('axe', 1);
    const p = r.pack();
    yes('G1 a given axe beside one at 86% is a plain axe of its own, and the old one stays at 86%',
      p.length === 2 && p[0].name === 'Iron War Axe (86%)' && p[0].count === 1 &&
      p[1].baseId === AXE && p[1].count === 1 && !('name' in p[1]));
    r.add('axe', 2);
    yes('G2 a second give joins that plain axe', r.pack().length === 2 && r.pack()[1].count === 3 && r.pack()[0].count === 1);
  }
  {
    const r = rig([{ baseId: ORE, count: 4, owner: 0x1a2b3 }, { baseId: AXE, count: 1, enchantmentId: 0xff800001 },
      { baseId: AXE, count: 1, health: 1.2 }]);
    r.add('ore', 2);
    r.add('axe', 1);
    const p = r.pack();
    yes('G3 nothing joins a stolen stack, an enchanted one or a tempered one',
      p.length === 5 && p[0].count === 4 && p[1].count === 1 && p[2].count === 1 &&
      p[3].baseId === ORE && p[3].count === 2 && !('owner' in p[3]) && p[4].baseId === AXE && p[4].count === 1);
  }
  {
    const r = rig([{ baseId: ORE, count: 4 }]);
    r.add('ore', 3);
    yes('G4 a plain stack still takes what is added', r.pack().length === 1 && r.pack()[0].count === 7);
  }
  {
    const r = rig([{ baseId: BOWL, count: 1, name: 'Blue Dye' }]);
    r.add('bowl', 1);
    yes('G5 a minted entry is still left alone', r.pack().length === 2 && r.pack()[0].count === 1 && r.pack()[1].count === 1);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
