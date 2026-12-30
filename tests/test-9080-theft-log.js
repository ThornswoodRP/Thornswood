'use strict';
/*
  test-9080-theft-log.js

      node tests/test-9080-theft-log.js

  #9080. Patrick, 13 Dec 2026: "sometimes Items are listed wrongly as
  stolen or not listed as stolen". The engine now works out whose an item
  is when it is taken, keeps the stolen mark on it, and says who it was
  taken from (onTakeItem's 5th argument, onPickUpItem's 6th). This checks
  the gamemode's half, each the real code out of game\gamemode.js:
    - the ledger's theft(): every theft of anything is a row, from a person
      by profile, name and account or from an NPC by its record, to the
      taker, with where it came from; no owner is no row;
    - noteTheft in the take and pickup watchers: a theft line in
      thornswood.log and a ledger row, nothing for a take that is no theft;
    - the property block's ownerOfPlace: claimed storage and everything in
      a held building is its holder's character, and no claim is null;
    - onActivate writes that owner on a container or an item before the
      engine opens or gives it, and only when it changed;
    - the gamemode's own stack folding (durability, spoilage, trade) keeps a
      stolen stack apart, as the engine does, and its kept packs carry the
      owner through the plugin ids;
    - the site takes a theft row and the hub names it.
  Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');

const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');
const GM = read(path.join(ROOT, 'game', 'gamemode.js'));
const HUB = read(path.join(ROOT, 'site', 'public', 'hub.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return null;
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const HULDA = 0x1a67e;
// Actors 1 and 2 are people; 50 is a chest; 0xff000300 a person's character.
const ACTORS = {
  1: { pid: 101, name: 'Aela', cell: 'whiterun:Skyrim.esm' },
  2: { pid: 102, name: 'Bjorn', cell: 'whiterun:Skyrim.esm' },
  50: { pid: 0, base: '10d:Skyrim.esm' }
};
const ACCOUNTS = { 101: '111111111111111111' };
const DESC = { 0x12eb7: '12eb7:Skyrim.esm', 0xf: 'f:Skyrim.esm', [HULDA]: '1a67e:Skyrim.esm' };
function pretendMp() {
  return standInEngine({
    getServerSettings: () => ({ thornswoodServer: 'main' }),
    get: (id, prop) => {
      const a = ACTORS[id];
      if (!a) throw new Error('no form ' + id);
      if (prop === 'profileId') return a.pid;
      if (prop === 'appearance') return a.name ? { name: a.name } : null;
      if (prop === 'worldOrCellDesc') return a.cell || '';
      if (prop === 'baseDesc') return a.base || '';
      return null;
    },
    getDescFromId: (id) => DESC[id] || ''
  });
}

// ---- the ledger's theft() ----------------------------------------------------
const LEDGER = slice(GM, '// ==== thornswood ledger ====', '// ==== end thornswood ledger ====');
yes('the ledger block is in gamemode.js', !!LEDGER);
const lctx = {
  console: { log: () => { } }, JSON, Math, Number, String, Object, Array, Date,
  require: () => { throw new Error('no require here'); },
  setInterval: () => 1, clearInterval: () => { },
  __thornswoodAccountOf: (pid) => ACCOUNTS[pid] || '',
  mp: pretendMp()
};
lctx.globalThis = lctx;
vm.runInNewContext(LEDGER, lctx);
const L = lctx.__thornswoodLedger;
yes('the ledger has theft()', !!L && typeof L.theft === 'function');

let r = L.theft('take', 1, 0x12eb7, 1, 2, 2);
yes('a sword taken off a person\'s body is a theft row from them, by profile, name and account',
    r && r.kind === 'theft' && r.from.pid === 102 && r.from.name === 'Bjorn' && r.to.pid === 101 &&
    r.to.account === ACCOUNTS[101] && r.things.length === 1 && r.things[0].desc === '12eb7:Skyrim.esm' &&
    r.things[0].c === 1 && r.gold === 0 && r.source === 'the body of Bjorn' && r.where === 'whiterun:Skyrim.esm' &&
    r.flagged === false);
r = L.theft('take', 1, 0xf, 30, 50, HULDA);
yes('gold out of an NPC\'s chest is a theft row from the NPC by its record, naming the chest',
    r && r.from.pid === 0 && r.from.name === '1a67e:Skyrim.esm' && r.gold === 30 && r.things.length === 0 &&
    /^0x32 \(10d:Skyrim\.esm\)$/.test(r.source));
r = L.theft('pickup', 2, 0x12eb7, 1, 70, 1);
yes('a person\'s drop picked up by another is a theft from the ground', r && r.source === 'the ground' &&
    r.from.pid === 101 && r.to.pid === 102);
r = L.theft('take', 1, 0x12eb7, 1, 50, 0, 'The Red Hand');
yes('a thing out of a group\'s coffer is a theft row from the group by name', r && r.from.pid === 0 &&
    r.from.name === 'The Red Hand' && r.to.pid === 101 && r.things[0].c === 1);
yes('no owner is no theft and no row', L.theft('take', 1, 0x12eb7, 1, 50, 0) === null);
yes('nor a count of none, nor another kind of move', L.theft('take', 1, 0x12eb7, 0, 50, HULDA) === null &&
    L.theft('drop', 1, 0x12eb7, 1, 0, HULDA) === null);

// ---- noteTheft and the watchers ---------------------------------------------------
const NOTE = slice(GM, 'function auditOwner(owner) {', '\n}\n') + '\n' +
  slice(GM, 'function noteTheft(how, actorId, baseId, count, sourceRefrId, owner) {', '\n}\n');
const AUDIT = slice(GM, 'function auditProfile(refrId) {', '\n}\n') + '\n' +
  slice(GM, 'function auditPerson(actorId) {', '\n}\n') + '\n' +
  slice(GM, 'function auditItem(baseId) {', '\n}\n') + '\n' +
  slice(GM, 'function auditSource(refrId) {', '\n}\n') + '\n' +
  slice(GM, 'function auditCell(actorId) {', '\n}\n');
yes('noteTheft and its helpers are in gamemode.js', NOTE.indexOf('null') !== 0 && AUDIT.indexOf('null') < 0);
const lines = [], rows = [];
const nctx = {
  mp: pretendMp(), console: { log: () => { } }, String, Number,
  log: function () { lines.push(Array.prototype.slice.call(arguments).join(' ')); },
  // The coffer 80 is a group's, and Aela (1) may use its storage.
  __thornswoodOffice: { robbed: (id, who) => (id === 80 && who !== 1 ? 'The Red Hand' : '') },
  __thornswoodLedger: { theft: function () { rows.push(Array.prototype.slice.call(arguments)); } }
};
nctx.globalThis = nctx;
vm.runInNewContext(AUDIT + '\n' + NOTE, nctx);
nctx.noteTheft('take', 1, 0x12eb7, 2, 50, HULDA);
yes('a theft is a line in thornswood.log saying who stole what from whom, out of what, where',
    lines.length === 1 && /^theft: profile 101 \(Aela, 0x1\) stole 2 12eb7:Skyrim\.esm from 1a67e:Skyrim\.esm out of 0x32 \(10d:Skyrim\.esm\) in whiterun:Skyrim\.esm$/.test(lines[0]));
yes('and a ledger row with the same', rows.length === 1 &&
    JSON.stringify(rows[0]) === JSON.stringify(['take', 1, 0x12eb7, 2, 50, HULDA, '']));
nctx.noteTheft('pickup', 2, 0x12eb7, 1, 70, 1);
yes('a pickup from a person names them and the ground', lines.length === 2 && /stole 1 12eb7:Skyrim\.esm from profile 101 \(Aela, 0x1\) off the ground/.test(lines[1]));
nctx.noteTheft('take', 1, 0x12eb7, 1, 50, 0);
nctx.noteTheft('take', 1, 0x12eb7, 1, 50, undefined);
yes('a take that is no theft says nothing', lines.length === 2 && rows.length === 2);
nctx.noteTheft('take', 1, 0x12eb7, 1, 80, 0);
yes('nor does one of a group taking out of its own coffer', lines.length === 2 && rows.length === 2);
nctx.noteTheft('take', 2, 0x12eb7, 1, 80, 0);
yes('anybody else taking out of it robs the group', lines.length === 3 && rows.length === 3 &&
    / from The Red Hand out of /.test(lines[2]) && rows[2][6] === 'The Red Hand');
// A faction holds the place chest 90 stands in, and Aela is one of them (#9586).
nctx.__thornswoodProperty = { robbedFaction: (id, pid) => (id === 90 && pid !== 101 ? 'the Companions' : '') };
nctx.noteTheft('take', 1, 0x12eb7, 1, 90, 0);
yes('nor does one of a faction taking from a chest in the place it holds', lines.length === 3);
nctx.noteTheft('take', 2, 0x12eb7, 1, 90, 0);
yes('anybody else taking from it robs the faction', lines.length === 4 && / from the Companions out of /.test(lines[3]));
const TAKE = slice(GM, "mp.onTakeItem = guard('onTakeItem', function", '\n});');
const PICK = slice(GM, "mp.onPickUpItem = guard('onPickUpItem', function", '\n});');
yes('onTakeItem takes the owner as its 5th argument and hands it to noteTheft',
    !!TAKE && /function \(sourceRefrId, actorId, baseId, count, owner\)/.test(TAKE) &&
    /noteTheft\('take', actorId, baseId, count, sourceRefrId, owner\)/.test(TAKE));
yes('onPickUpItem takes it as its 6th',
    !!PICK && /function \(refrId, actorId, baseId, count, droppedBy, owner\)/.test(PICK) &&
    /noteTheft\('pickup', actorId, baseId, count, refrId, owner\)/.test(PICK));

// ---- whose a place's things are --------------------------------------------------
const OWNER = slice(GM, '  function characterOf(profileId) {', '\n  }\n') + '\n' +
  slice(GM, '  function ownerOfPlace(refrId) {', '\n  }\n') + '\n' +
  slice(GM, '  function claimAround(refrId) {', '\n  }\n');
yes('the property block has ownerOfPlace', OWNER.indexOf('null') !== 0);
const CELLS = { 60: 'breezehome:Skyrim.esm', 61: 'breezehome:Skyrim.esm', 62: 'banneredmare:Skyrim.esm', 63: 'farm:Skyrim.esm', 64: 'breezehome:Skyrim.esm',
  65: 'cellar:Skyrim.esm', 66: '3c:Skyrim.esm', 67: '3c:Skyrim.esm' };
const octx = {
  Number, String, Object,
  storage: { '3c:Chest.esp': { by: 102 } },
  storageHolder: (desc) => (desc === '3c:Chest.esp' ? { by: 102 } : null),
  holderOf: (cell) => (cell === 'breezehome:Skyrim.esm' ? { by: 101 } : null),
  // The cellar is entered from the house, and 66 is the chest on its porch (#10371): test-10371-claim-rules.js.
  heldAround: (cell) => (/^(breezehome|cellar):/.test(cell) ? 'breezehome:Skyrim.esm' : ''),
  storageAt: (id) => (id === 66 ? { house: 'breezehome:Skyrim.esm' } : id === 60 ? { house: '' } : null),
  cofferOf: (desc) => (desc === 'x64' ? { key: 'company:1', name: 'The Red Hand' } : null),
  containerDesc: (id) => (id === 63 ? '3c:Chest.esp' : 'x' + id),
  mp: standInEngine({
    get: (id, prop) => (prop === 'worldOrCellDesc' ? CELLS[id] || '' : null),
    getActorsByProfileId: (pid) => ({ 101: [0xff000300], 102: [0xff000301] })[pid] || []
  })
};
vm.runInNewContext(OWNER, octx);
yes('a chest in a held building is its holder\'s character', octx.ownerOfPlace(60) === 0xff000300);
yes('and so is an item lying there', octx.ownerOfPlace(61) === 0xff000300);
yes('what is in its cellar, and the chest on its porch, are the same holder\'s',
    octx.ownerOfPlace(65) === 0xff000300 && octx.ownerOfPlace(66) === 0xff000300);
yes('a thing on the ground outside it is not', octx.ownerOfPlace(67) === null);
yes('storage claimed at the chest is its holder\'s', octx.ownerOfPlace(63) === 0xff000301);
yes('a group\'s coffer in it is nobody\'s own, so its members rob nobody', octx.ownerOfPlace(64) === 0);
yes('no claim is null, and the plugins\' owner stands', octx.ownerOfPlace(62) === null);

const HOOK = slice(GM, '  if (prop && prop.ownerOfPlace && ownedKind(baseDesc)) {', '\n  }\n');
yes('onActivate writes the owner on a container or an item, only when it changed', !!HOOK &&
    /mp\.get\(refrId, 'owner'\) !== owner/.test(HOOK) && /mp\.set\(refrId, 'owner', owner\)/.test(HOOK));
const KINDS = slice(GM, 'var OWNED_KINDS = [', '];');
yes('containers and items are owned, people and doors are not', !!KINDS &&
    /'CONT'/.test(KINDS) && /'MISC'/.test(KINDS) && /'WEAP'/.test(KINDS) && !/'NPC_'/.test(KINDS) && !/'DOOR'/.test(KINDS));
const ACT = slice(GM, "mp.onActivate = guard('onActivate', function", '\n});');
yes('after the storage check, so a refused press writes nothing', !!ACT &&
    ACT.indexOf('prop.storageOpened(casterRefrId, refrId)') < ACT.indexOf('prop.ownerOfPlace(refrId)'));

// ---- stacks ------------------------------------------------------------------------
const extraLists = GM.match(/var EXTRA = \[[^\]]*\]/g) || [];
yes('every stack folding in the gamemode keeps whose a stolen stack is apart, as the engine does (' + extraLists.length + ')',
    extraLists.length >= 3 && extraLists.every((l) => /'owner'/.test(l)));
yes('kept packs carry the owner through the plugin ids', /var PACK_ID_KEYS = \[[^\]]*'owner'/.test(GM));
yes('and a mark from a forgotten plugin does not lose the item', /key === 'owner' \|\|/.test(GM) && /k !== 'owner' &&/.test(GM));

// ---- the site -------------------------------------------------------------------
const SITE_LEDGER = read(path.join(ROOT, 'site', 'lib', 'ledger.js'));
yes('the site keeps a theft row', /LEDGER_KINDS = \[[^\]]*'theft'/.test(SITE_LEDGER));
yes('and the hub names it', /theft: 'Stolen'/.test(HUB));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
