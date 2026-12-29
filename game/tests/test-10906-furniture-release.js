// test-10906-furniture-release.js
//
// #10906. A deleted character stayed in the furniture register: their name
// and profile on every room's list of who may arrange it, the rooms they held
// with their lists and saved layouts, and their name on a bedroll they laid
// on the road. The furniture block was not one of the parts the release of
// deleted characters lets go (#2351, #9567).
//
// Checked: the release block knows a 'furniture' part; the furniture block
// asks for it once, after its register is read and before a piece is stood;
// and the furniture core's release, run over a register that names a deleted
// profile, takes them off another holder's list, drops the room they held,
// leaves a bedroll standing with no name on it, keeps everybody else, writes
// the register once, and writes nothing when the register will not take it.
//
// The real furniture core (g.__thornswoodFurnitureCreate), lifted out of
// game/gamemode.js and run with no engine, over a pretend api. Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = (process.env.GM ? fs.readFileSync(process.env.GM, 'utf8')
                           : fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const block = slice(gm, '// ==== thornswood furniture ====', '// ==== end thornswood furniture ====');
const releaseBlock = slice(gm, '// ==== thornswood release of deleted characters ====', '// ==== end thornswood release of deleted characters ====');
yes('the furniture and release blocks are in the gamemode', !!block && !!releaseBlock);

const parts = ((/var PARTS = \[([^\]]*)\];/.exec(releaseBlock || '') || [])[1] || '').match(/'[^']*'/g) || [];
yes('the release of deleted characters knows a furniture part', parts.indexOf("'furniture'") !== -1);

const asks = block ? block.split("g.__thornswoodRelease('furniture', g.__thornswoodFurniture.release)").length - 1 : 0;
const made = block ? block.indexOf('g.__thornswoodFurniture = create(') : -1;
const asked = block ? block.indexOf("g.__thornswoodRelease('furniture'") : -1;
const stood = block ? block.indexOf('g.__thornswoodFurniture.standAll(') : -1;
yes('the furniture block asks for its part once, after its register is read and before a piece is stood',
    asks === 1 && made >= 0 && asked > made && stood > asked);

/* The furniture core, with no engine: the block hands out create and stops. */
function core() {
  const box = { console: { log: function () { } }, JSON: JSON, Object: Object, Array: Array, Math: Math, Date: Date };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(block, box, { filename: 'gamemode.js furniture' });
  return box.__thornswoodFurnitureCreate;
}

const HOME = '1234:Skyrim.esm', SHACK = '5678:Skyrim.esm';
const ALICE = 101, GONE = 707, BOB = 303;
function register() {
  return {
    pieces: {
      'a1': { key: 'bedroll', ref: 0xa1, road: '3c:Skyrim.esm', owner: GONE, ownerName: 'Eve', expires: 9e15 },
      'a2': { key: 'bedroll', ref: 0xa2, road: '3c:Skyrim.esm', owner: BOB, ownerName: 'Bob', expires: 9e15 },
      'a3': { key: 'chair', ref: 0xa3, building: HOME }
    },
    debits: [],
    rooms: {
      // Alice holds Honeyside, and let Eve (now deleted) and Bob arrange it.
      [HOME]: { generation: ALICE + ':1000', grants: { [GONE]: 'Eve', [BOB]: 'Bob' }, layouts: {}, undo: [], redo: [] },
      // Eve held the shack, and saved a layout there.
      [SHACK]: { generation: GONE + ':2000', grants: { [BOB]: 'Bob' }, layouts: { k: { name: 'Eve\'s layout', pieces: [] } }, undo: [], redo: [] }
    }
  };
}
function api(book, writes, refuse) {
  const base = {
    catalog: { pieces: [] },
    readRegister: function () { return JSON.parse(JSON.stringify(book)); },
    writePackRegister: function (b) { if (refuse) { return false; } writes.push(JSON.parse(JSON.stringify(b))); return true; },
    packFirst: function () { return { begin: function () { }, settle: function () { }, ready: function () { return true; } }; },
    now: function () { return 1000; },
    log: function () { }
  };
  return new Proxy(base, { get: function (t, k) { return k in t ? t[k] : function () { return undefined; }; } });
}
const who = { profile: function (pid) { return Number(pid) === GONE; }, actor: function () { return false; } };

if (!block || !releaseBlock) { done(); } else {
  const create = core();
  yes('the furniture core is handed out', typeof create === 'function');
  if (typeof create !== 'function') { done(); } else {
    const writes = [];
    const F = create(api(register(), writes, false));
    yes('the furniture core has a release', !!F && typeof F.release === 'function');
    if (!F || typeof F.release !== 'function') { done(); } else {
      const r = F.release(who);
      const w = writes[writes.length - 1] || {};
      yes('R1 it says the register took it, with what went (got ' + JSON.stringify(r) + ')',
          !!r && r.saved === true && r.counts.grants === 1 && r.counts.rooms === 1 && r.counts.bedrolls === 1 &&
          writes.length === 1);
      const home = (w.rooms || {})[HOME];
      yes('R2 the deleted character is off the list of who may arrange Honeyside, and Bob stays',
          !!home && JSON.stringify(home.grants) === JSON.stringify({ [BOB]: 'Bob' }) && home.generation === ALICE + ':1000');
      yes('R3 the room the deleted character held goes, with its list and saved layout',
          !!w.rooms && !Object.prototype.hasOwnProperty.call(w.rooms, SHACK));
      const roll = (w.pieces || {}).a1;
      yes('R4 their road bedroll stands until its time ends, with no name and no owner',
          !!roll && roll.owner === 0 && roll.ownerName === 'somebody' && roll.expires === 9e15);
      yes('R5 Bob\'s bedroll and the chair are as they were',
          !!w.pieces && w.pieces.a2.owner === BOB && w.pieces.a2.ownerName === 'Bob' && w.pieces.a3.building === HOME);
      yes('R6 the deleted character\'s name is nowhere in the register', JSON.stringify(w).indexOf('Eve') === -1);
      const again = F.release(who);
      yes('R7 run again, there is nothing of theirs left and nothing is written',
          !!again && again.saved === true && writes.length === 1);

      const refused = [];
      const G = create(api(register(), refused, true));
      const no = G.release(who);
      yes('R8 a register that will not take the write says so, so the part runs again',
          !!no && no.saved === false && refused.length === 0);
    }
    done();
  }
}
