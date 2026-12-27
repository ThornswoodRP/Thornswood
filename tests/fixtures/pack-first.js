'use strict';
const { answers } = require('../stand-in-engine');
/*
  tests/fixtures/pack-first.js

  What the harnesses that post on a board or put in the drop box need since
  #4901, when those moves began to take out of a pack the way the merchant
  and quest moves do: through packFirst, with the engine's inventory
  receipts, landing only once the pack is saved.

  receipts(mp) gives a pretend engine the receipts packFirst reads, and a
  save that keeps up with every write, so a move lands as it is made. That
  is the world these harnesses test, where nobody restarts mid-move. What
  a held back save and a restart do is tests/test-4901-pack-first.js.
  It keeps what the harness's engine answers itself, takes the place of a
  quiet answer (stand-in-engine.js, #9753), and reads the person's
  profile from mp.get(id, 'profileId') unless it answers getNpcAIState.

  pieces(prop) is the source a harness that lifts single functions out of
  the property block puts beside them: packFirst, goldCut, the landings,
  what is owed into a pack and packTick, which pays it (#4258), and packs
  wired to that harness's own save(). A landing the harness did not lift
  what it needs for is never called. A harness that pays somebody calls
  packTick after the move, as the server's tick does.
*/

const COURT_GOLD = require('./court-gold');

function receipts(mp) {
  const live = new Map();
  const ids = new Map();
  const markers = new Map();
  const get = mp.get.bind(mp);
  mp.get = function (id, key) {
    // Every block's pack first marker: property, furniture, cargo loads, stalls (#4901, #5908).
    return /^thornswood[A-Za-z]+Debit$/.test(String(key))
      ? markers.get(id + ':' + key) ?? null : get(id, key);
  };
  if (!answers(mp, 'makeProperty')) { mp.makeProperty = function () {}; }
  const descOf = answers(mp, 'getDescFromId') ? mp.getDescFromId.bind(mp) : null;
  mp.getDescFromId = function (id) {
    const d = descOf ? descOf(id) : (Number(id) >>> 0).toString(16);
    ids.set(String(d), Number(id) >>> 0);
    return d;
  };
  if (!answers(mp, 'getIdFromDesc')) {
    mp.getIdFromDesc = function (desc) { return ids.get(String(desc)) || 0; };
  }
  if (!answers(mp, 'getNpcAIState')) {
    mp.getNpcAIState = function (id) {
      let pid = 0;
      try { pid = Number(mp.get(id, 'profileId')) || 0; } catch (e) { pid = 0; }
      return pid > 0 ? { isHuman: true, profileId: pid } : null;
    };
  }
  const owner = mp.getNpcAIState.bind(mp);
  mp.getNpcAIState = function (id) {
    const ai = owner(id);
    return ai ? { lifeGeneration: 0, ...ai } : null;
  };
  mp.getActorRuntimeIdentity = function () { return '123'; };
  mp.admitPackDebit = function (actor, change) {
    const ai = mp.getNpcAIState(actor);
    if (!ai) { return null; }
    return change({ desc: mp.getDescFromId(actor), profileId: ai.profileId }, function () { return true; });
  };
  mp.writeFileWhole = function (path, contents) {
    const fs = require('fs');
    fs.writeFileSync(path + '.tmp', contents);
    fs.renameSync(path + '.tmp', path);
  };
  mp.getInventoryReceipt = function (id) { return live.get(Number(id) >>> 0) || 'null'; };
  mp.getSavedInventoryReceipt = mp.getInventoryReceipt;
  mp.compareAndSetInventory = function (id, expected, receipt, next, sequence, profile) {
    const now = mp.get(id, 'inventory');
    if (mp.getInventoryReceipt(id) !== receipt ||
        JSON.stringify((now && now.entries) || []) !== JSON.stringify(expected.entries)) { return false; }
    const was = receipt === 'null' ? 0 : JSON.parse(receipt).sequence;
    if (!(sequence > was)) { throw new Error('Inventory receipt sequence must advance'); }
    mp.set(id, 'inventory', { entries: JSON.parse(JSON.stringify(next.entries)) });
    live.set(Number(id) >>> 0, JSON.stringify({ actor: mp.getDescFromId(id), profile: profile, sequence: sequence }));
    return true;
  };
  mp.compareAndSetInventoryAndProperty = function (id, expected, receipt, next, sequence, profile, property) {
    if (mp.get(id, property.name) !== property.expected ||
        mp.getActorRuntimeIdentity(id) !== property.expectedRuntimeIdentity ||
        mp.getNpcAIState(id).lifeGeneration !== property.expectedLifeGeneration) { return false; }
    const changed = mp.compareAndSetInventory(id, expected, receipt, next, sequence, profile);
    if (changed) { markers.set(id + ':' + property.name, property.replacement); }
    return changed;
  };
  return mp;
}

function cut(text, start, end) {
  const a = text.indexOf(start);
  if (a < 0) { throw new Error('the property block has no ' + start.trim()); }
  const b = text.indexOf(end, a + start.length);
  if (b < 0) { throw new Error('the property block does not end ' + start.trim()); }
  return text.slice(a, b + end.length);
}

const LANDINGS = ['landBoxGold', 'landBoxLeft', 'landPost', 'landLetter', 'landHaul', 'landOwed'];
// What is owed into a pack and the tick that pays it (#4258), which also sends what waits for a drop box (#10249).
const OWING = ['propertyBase', 'recoverPropertyItem', 'owe', 'giveCut', 'payOwed', 'packTick', 'boxGo'];

function pieces(prop) {
  return [
    cut(prop, '  // -- pack first (#4901), begin --', '  // -- pack first (#4901), end --'),
    cut(prop, '  function goldCut(', '\n  }\n'),
    // The court's share of a board fee, and what its history calls it (#9846).
    cut(prop, '  var HOLD_TOWN = {', '};'), cut(prop, '  function boardFeeWhat(', '\n  }\n'), COURT_GOLD.pieces(prop),
    LANDINGS.map(function (n) { return cut(prop, '  function ' + n + '(', '\n  }\n'); }).join('\n'),
    OWING.map(function (n) { return cut(prop, '  function ' + n + '(', '\n  }\n'); }).join('\n'),
    'var debits = [];',
    'var owing = {};',
    // What waits to go into a drop box, on the same tick (#10249): nothing here puts any in.
    'var boxGoing = [];',
    // The line a payout lands with, to whoever it was owed to, through the harness's own notify and say.
    'var tellPerson = function (pid, line) {',
    '  var to = line && typeof onlineActorOf === "function" ? onlineActorOf(Number(pid)) : 0;',
    '  if (to && typeof notify === "function") { notify(to, line); }',
    '  if (to && typeof say === "function") { say(to, line); }',
    '};',
    'var newId = globalThis.crypto.randomUUID.bind(globalThis.crypto);',
    'var packs = packFirst(mp, function () { return debits; }, function () { save(); return true; }, {',
    "  'box-gold': landBoxGold, 'box-left': landBoxLeft, post: landPost, letter: landLetter, haul: landHaul, owed: landOwed",
    "}, function () { }, 'thornswoodPropertyDebit', function (land, row, paid) {",
    '  debits.splice(debits.indexOf(row), 1);',
    '  const line = land(row, paid); save(); return line;',
    '}, newId, mp.admitPackDebit);'
  ].join('\n');
}

function attachScenarioReservation(world) {
  // A main or dev world starts its NPCs and with them the merchant trade,
  // whose reservation this is (#8124): that one is used as it is. Only a
  // world whose NPCs do not start (a local server) gets the real
  // reservation here, against an empty merchant ledger and the scenario's
  // native stand-in.
  const box = world.box();
  if (box.__thornswoodMerchantTrade) { return; }
  const { createSettlement } = require('../../game/merchant-settlement');
  const { createNativeMerchantTransfer } = require('../../game/merchant-trading');
  const settlement = createSettlement({
    world: 'board scenario',
    purses: {
      pendingRecords: function () { return []; },
      read: function () { return null; },
      compareAndCommit: function () { throw new Error('the scenario has no merchant ledgers'); }
    },
    transfer: createNativeMerchantTransfer(box.mp)
  });
  box.__thornswoodMerchantTrade = {
    withQuestInventoryMutation: settlement.withInventoryMutation,
    shutdown: settlement.shutdown
  };
}

module.exports = { receipts: receipts, pieces: pieces, LANDINGS: LANDINGS, OWING: OWING, attachScenarioReservation: attachScenarioReservation };
