'use strict';
/*
  stand-in-engine.js

  #9753. The one list of what the engine can be asked, and the stand-in
  engine every harness starts from.

      const standInEngine = require('../../tests/stand-in-engine');
      const mp = standInEngine({
        get: function (id, key) { ... },
        set: function (id, key, value) { ... }
      });

  A harness writes only the calls it has something to say about. Every other
  call the engine has is there too, with the quiet answer ENGINE gives below:
  what the engine says of a world with nothing in it. So a part of the
  gamemode that starts to use another engine call finds it in every harness,
  and the ones that are not about that call go on as they were.

  WHEN THE GAMEMODE USES A NEW ENGINE CALL, add its name and its quiet answer
  to ENGINE, in the pull request that adds the call or that moves the engine
  pin. game/tests/test-9753-stand-in-engine.js goes red on a pull request
  that leaves it out, and names the call.

  standInEngine(own, options) fills in the object it is given and gives the
  same object back, so a harness can keep changing it. options:
    without  names this engine does not have, for a harness about a server
             older than the call. Each must be a name in ENGINE.
    quiet    called with the name each time a quiet answer is given
             (stand-in-server.js counts them).
  A name in own that the engine does not have is refused with a throw: no
  part of the gamemode can call it on a server, so a harness that has one is
  testing nothing, or the name is misspelt. Handlers the engine calls (onX,
  and onPapyrusEvent:X) are the gamemode's own and may be set.

  answers(mp, name) says whether an engine answers a call itself or only
  quietly, for a fixture that gives a harness's engine more to do and keeps
  what the harness already wrote (fixtures/pack-first.js).

  A quiet answer is only an answer. It keeps nothing and checks nothing, so a
  harness about a call models that call itself, or runs the whole gamemode
  over stand-in-server.js, whose methods do what the engine does.
*/

function nothing() { return undefined; }
function no() { return false; }
function yes() { return true; }
function none() { return 0; }
function noText() { return ''; }
function empty() { return []; }
function noObject() { return null; }
function asGiven(value) { return value; }
// What goes out of the engine comes back as it went: this world has no load order to write ids by (#6245).
function samePack(inventory) { return JSON.parse(JSON.stringify(inventory)); }

/*
  Every method of the server object (ScampServer.cpp's InstanceMethod list at
  the pin, less the _sp3 ones the engine's own library asks), with the answer
  it gives when there is nothing to answer about. One a line, so that two
  pull requests that each add one merge.
*/
const ENGINE = {
  // the server itself
  _setSelf: nothing,
  attachSaveStorage: nothing,
  clear: nothing,
  completeSavesForShutdown: function () { return { phase: 'writes-completed', supportsDurableUpsert: true }; },
  getLoadedFormCount: none,
  getLocalizedString: asGiven,
  getPrometheusMetrics: noText,
  // one reading of the clock for both, as the engine takes it
  getRealmClock: function () { const now = Date.now(); return { realMs: now, gameMs: now, rate: 1 }; },
  getServerSettings: function () { return {}; },
  getUnreadableChangeForms: empty,
  on: nothing,
  setRealmClock: nothing,
  tick: nothing,
  writeFileWhole: nothing,
  writePrivateEconomyLedger: yes,

  // saves that wait for one another
  beginPersistenceFence: none,
  cancelPersistenceFence: nothing,
  getPersistenceCapabilities: function () { return {}; },
  pollPersistenceFence: yes,

  // connections
  createBot: nothing,
  getConnectionStats: noObject,
  getUserActor: none,
  getUserByActor: function () { return -1; },
  getUserGuid: noText,
  getUserIp: noText,
  isConnected: no,
  kick: nothing,
  sendCustomPacket: nothing,
  setKnownNames: nothing,
  setMemberRobes: nothing,
  setNamesKnownOnly: nothing,
  setOwnRobes: nothing,

  // what is sent, kept to be read
  clearPacketHistory: nothing,
  getPacketHistory: empty,
  requestPacketHistoryPlayback: nothing,
  setPacketHistoryRecording: nothing,

  // properties, events and scripts
  callPapyrusFunction: nothing,
  findFormsByPropertyValue: empty,
  get: nothing,
  makeEventSource: nothing,
  makeProperty: nothing,
  registerPapyrusFunction: nothing,
  set: nothing,

  // forms and records
  getAllForms: empty,
  getDescFromId: noText,
  getEspmLoadOrder: empty,
  getIdFromDesc: none,
  getNeighborsByPosition: empty,
  hasForm: no,
  lookupEspmRecordById: function () { return {}; },
  place: none,
  placeDisabledFurniture: none,
  putRoomsBack: none,

  // characters
  createActor: none,
  destroyActor: nothing,
  getActorCellOrWorld: none,
  getActorLearnedSpells: empty,
  getActorName: noText,
  getActorPos: function () { return [0, 0, 0]; },
  getActorRuntimeIdentity: noText,
  getActorsByProfileId: empty,
  setEnabled: nothing,
  setRaceMenuOpen: nothing,
  setUserActor: nothing,

  // packs, changed whole or not at all
  compareAndSetActorInventoryAndEquipment: no,
  compareAndSetActorProperty: no,
  compareAndSetActorPropertyAndSpells: no,
  compareAndSetInventory: no,
  compareAndSetInventoryAndProperty: no,
  decodeInventory: samePack,
  encodeInventory: samePack,
  getInventoryReceipt: function () { return 'null'; },
  getSavedInventoryReceipt: function () { return 'null'; },
  setInventoriesTogether: no,
  validateInventoryAdmission: yes,
  validateInventoryTransaction: yes,

  // the server's NPCs
  getFactionReactions: empty,
  getLoadedNpcIds: empty,
  getNavmeshObstacles: empty,
  getNavmeshRecords: empty,
  getNpcAIState: noObject,
  // ThornswoodRP/skymp (Thornswood #10552): the blows an NPC has besides its swing.
  getServerNpcMoves: function () { return { power: false, bash: false, shield: false }; },
  loadNpcBatch: function () { return { nextCursor: 0, total: 0, actorIds: [] }; },
  playNpcIdle: nothing,
  prepareNpcLoad: none,
  serverNpcAttack: no,
  // An enemy's spells, and a mage's short freeze (#10536).
  getServerNpcSpells: empty,
  serverNpcCast: none,
  freezeActor: no,
  // ThornswoodRP/skymp (Thornswood #10550): somebody a spell or a potion hides.
  isActorInvisible: no,
  endSpellHold: nothing,
  // ThornswoodRP/skymp (Thornswood #10192): 0, no shot.
  serverNpcShoot: function () { return 0; },
  serverNpcSwapWeapon: no,
  // ThornswoodRP/skymp#443 (Thornswood #8986): the attack timing table.
  setAttackTimings: nothing,
  // ThornswoodRP/skymp (Thornswood #10552): no shield to raise.
  setNpcBlocking: no,
  setNpcCombatStats: nothing,
  setRisen: nothing,
  setNpcDifficultyTier: nothing,
  setNpcPlacementExclusions: nothing,
  setNpcServerControlled: nothing,
  setServerMadeNpcPlacements: nothing,
  sheatheNpcWeapon: nothing,
  staggerNpc: no,
  damageActor: no,
  standStill: nothing,
  stopNpcMovement: nothing,
  updateNpcMovement: nothing,

  // the ferry's decks and mounts
  canPlaceFerryDeck: no,
  carryFerryPassengers: empty,
  cleanupFerryDecks: nothing,
  moveFerryDeck: nothing,
  placeFerryDeck: none,
  projectFerryPassenger: noObject,
  retireFerryDeck: nothing,
  supportsMountAuthority: yes,

  // staff watching somebody
  beginObservation: no,
  endObservation: no,
  isObservationActive: no,
  renewObservation: no,
  supportsDetachedObservation: yes,

  // the numbers staff set in the Esc menu, and the dungeons' rewards
  configureDungeonReward: nothing,
  getCombatRuleOverrides: function () { return { playerToPlayer: 100, playerToNpc: 100, npcToPlayer: 100, sneakAttack: 100 }; },
  getCraftingEditorCatalog: function () { return JSON.stringify({ rows: [], choices: [] }); },
  getEquipmentBaseCatalog: empty,
  getPlayerBaseCatalog: function () { return { global: {}, races: [] }; },
  getPlayerBaseValues: noObject,
  getSpellDamageCatalog: empty,
  setCombatRuleOverrides: nothing,
  setCraftingEditorOverrides: nothing,
  setEquipmentBaseOverrides: nothing,
  setPlayerBaseOverrides: nothing,
  setSpellDamageOverrides: nothing,
  supportsHeavyArmourSwimming: yes,
  supportsPlayerBaseMovement: yes
};
const METHODS = Object.keys(ENGINE);
const HANDLER = /^on[A-Z]/;
const QUIET = new WeakSet();   // the quiet answers given out, so answers() can tell them from a harness's own

function has(name) { return Object.prototype.hasOwnProperty.call(ENGINE, name); }

function standInEngine(own, options) {
  own = own || {};
  const without = (options && options.without) || [];
  const quiet = options && options.quiet;
  const strange = Object.keys(own).concat(without).filter(function (name) { return !has(name) && !HANDLER.test(name); });
  if (strange.length) {
    throw new Error('the engine has no ' + strange.join(', ') + ' (tests/stand-in-engine.js lists what it has)');
  }
  METHODS.forEach(function (name) {
    if (name in own || without.indexOf(name) >= 0) { return; }
    own[name] = function (...args) { if (quiet) { quiet(name); } return ENGINE[name](...args); };
    QUIET.add(own[name]);
  });
  return own;
}

/* Whether a harness's engine answers this call itself, and not only quietly. */
function answers(mp, name) { return typeof mp[name] === 'function' && !QUIET.has(mp[name]); }

module.exports = standInEngine;
module.exports.METHODS = METHODS;
module.exports.answers = answers;
