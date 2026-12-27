// ==== thornswood spoils ====
/*
  NOTHING IS SPAWNED IN THE WORLD: NO WEAPONS, NO ARMOUR, NO TOOLS, NO GOLD.

  Patrick, 21 September: "all weapons, armour, tools, and gold are not spawned in
  the world at all. Not on the ground, not in containers, or display cases, not
  anywhere in the world unless made by someone or from the starter ones for
  Farmer, Miner, and Woodworker".

  This is the economy having a bottom. It is the reason anybody would buy a thing
  a person made, and it is the other end of what entry 26 asks for.

  WHAT MAKES IT AFFORDABLE, measured on 21 September: the server can ask the
  engine what any form is. mp.lookupEspmRecordById is bound in ScampServer.cpp
  and returns the record's id, editor id, type and fields, so a container's
  contents are classified at runtime and NOTHING has to be generated. That was
  the thing that would have made this too expensive: a table of every weapon and
  every piece of armour in 101 plugins, in a gamemode that is already 1.4MB. The
  answers are memoed, so a form is looked up once for the life of the process.

  A CONTAINER HOLDS NOTHING THE WORLD PUT THERE, and nothing in here takes it
  out (#3078). Patrick, 21 October 2026: "not fill them with anything vanilla
  only our special ones for the caves with our items and refill times, and dont
  fill any storages that shouldnt be filled". The engine copied a container's
  plugin contents in on the first press (MpObjectReference::
  EnsureBaseContainerAdded), after this block's hook had run, so this block
  used to take part of it back out with a timer. Now the server settings name
  CONT in forbiddenBaseContainer (scripts\deploy\Deploy-Gamemode.ps1, and
  Deploy-DevGamemode.ps1 for dev) and the engine never puts a record's contents
  in. Every chest, barrel, sack and cupboard starts empty and holds only what a
  person put in it, or the pile the dungeon loot block pays a dungeon chest.

  THE FLOOR IS NOT IN HERE AT ALL (#3077). Patrick, 21 October 2026: "don't
  spawn floor items anymore at all no matter what they are". Every item and
  coin purse a plugin placed is switched off in Thornswood-Last.esp
  (scripts/mods/Build-LastPlugin.py, step 5), so no machine draws it and the
  server never makes it, and there is nothing on the floor to refuse. What a
  person drops is made at runtime, in no plugin, and picks up as it always did.

  WHAT IS DELIBERATELY NOT HERE. A body cannot be opened by anybody at all,
  which gamemode.js has written out at length above, so nothing has to be done
  about death loot. And the starter tools are handed over by the server rather
  than found, so the exception Patrick named needs no code: there is nothing in
  the world for it to be an exception to.
*/
(function () {
  'use strict';
  var g = globalThis;
  function slog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[spoils]');
    console.log(a.join(' '));
  }

  /* Gold001. The one form id in this file that is not a descriptor, because it
     is the same number in every load order there has ever been. */
  var GOLD = 0x0000000F;

  function ready() {
    try {
      mp.makeProperty(PURSE_PROPERTY, {
        isVisibleByOwner: false, isVisibleByNeighbors: false,
        updateOwner: '', updateNeighbor: ''
      });
    } catch (e) { }
  }

  /*
    What kind of record a base is, asked once per form and then remembered.

    An answer of '' is 'the engine could not say', and every caller treats that
    as 'leave it alone'. Not knowing what a thing is has to mean not touching it:
    the other way round, one unreadable record would quietly refuse every one
    of it in the world.
  */
  var kinds = {};
  function kindOf(baseId) {
    if (!baseId) { return ''; }
    if (Object.prototype.hasOwnProperty.call(kinds, baseId)) { return kinds[baseId]; }
    var kind = '';
    try {
      var res = mp.lookupEspmRecordById(baseId);
      if (res && res.record && res.record.type) { kind = String(res.record.type); }
    } catch (e) {
      kind = '';
    }
    kinds[baseId] = kind;
    return kind;
  }

  /*
    The three tools, by every form the world hands them out as.

    TOOLS in the outer file already lists them, accept lists and all, because the
    tool gate had to know that Skyrim has two shovels and six pickaxes. This is
    the same six and the same two, read off that table rather than written down
    again, so a tool added there is known here without anybody remembering to
    do both.
  */
  var toolIds = null;
  function isTool(baseId) {
    if (!toolIds) {
      toolIds = {};
      for (var key in TOOLS) {
        if (!Object.prototype.hasOwnProperty.call(TOOLS, key)) { continue; }
        var accept = TOOLS[key].accept || [];
        for (var i = 0; i < accept.length; i++) {
          var id = idOf(accept[i]);
          if (id) { toolIds[id] = true; }
        }
      }
    }
    return Object.prototype.hasOwnProperty.call(toolIds, baseId);
  }

  /*
    A press. A container opens as it always did, empty of anything the
    world put there (the block comment), and a dungeon chest opens with what
    it holds in it (#10249, dungeon-loot.ts). onChest answers true to hold the
    press, for an end chest whose boss stands and for a chest somebody else
    has open. Every other press answers null and is left to the engine:
    nothing a plugin placed lies on the floor any more (#3077, the block
    comment), and a thing a person dropped is theirs to pick up.
  */
  function activate(actorId, refrId, baseDesc) {
    var baseId = idOf(baseDesc);
    if (!baseId) { return null; }
    if (kindOf(baseId) === 'CONT') {
      try {
        // A built dungeon's reward chest pays its run's grant, not the pile too.
        var built = g.__thornswoodDungeons;
        if (built && built.ownsChest && built.ownsChest(refrId)) { return null; }
        var dungeonLoot = g.__thornswoodDungeonLoot;
        if (dungeonLoot && dungeonLoot.onChest && dungeonLoot.onChest(actorId, refrId)) { return false; }
      } catch (eLoot) {
        slog('dungeon loot threw:', eLoot);
      }
    }
    return null;
  }

  // ------------------------------------------------- where gold comes from --
  /*
    FORTY GOLD, ONCE, TO EVERY CHARACTER.

    Patrick, 21 September: "everyone starts with 40 gold, and we can add a job
    for gold later but that's just to start."

    This is the other half of the rule above and it belongs beside it. Taking
    every coin out of the world closes the economy at the bottom, and a closed
    economy with no way in is not an economy: nobody could buy the first thing
    anybody made. So the world stops handing coin out and the server starts, and
    both of those facts live in one block so that neither can be changed without
    the other being read.

    IT IS A FLOOR AND NOT AN INCOME. Forty gold buys a meal and a bed and not
    much else, which is the point: it is enough to trade with on the first
    evening and not enough to live on, so the job Patrick means to add later is
    still the thing that pays.

    ONE PURSE PER CHARACTER SLOT ON EACH SERVER, and the mark is on the
    character rather than in a file. Somebody who logs in twice is not
    somebody who starts twice, and the purse would otherwise be an income of
    forty gold a session, which is exactly the tap this whole block exists to
    close.

    THE ACCOUNT'S SLOTS, NOT THE CHARACTER (#4670, #8982). Forget takes a
    character off the list and frees its slot, but the character still stands
    in the world with its forty gold, and the one made in the slot next is
    new. With the mark read on the one character, forgetting and remaking
    paid forty each time and the gold piled up for whoever kept it. #4670
    made it once per account, and on 13 Dec a tester's second character
    started with nothing. Patrick, 13 Dec (answer B on q-8982-starting-gold):
    every new character gets forty, but only while the account has had fewer
    paid characters than it has slots, so a forgotten slot's gold is not paid
    again. So before paying, this counts the marks on every character the
    account has on this server, the forgotten ones too, as the site's door
    list names them (__thornswoodAccountProfiles in the door block), against
    the account's slots as the site counts them from its roles
    (__thornswoodAccountSlots). A profile the list names no account or no
    slots for is not paid at all, since there is no telling who else is
    theirs. A character the site leaves off the list (deleted, or dead for
    good) is not read, so the one after it starts with forty.
  */
  var PURSE = 40;
  var PURSE_PROPERTY = 'thornswoodPurse';

  // Permanent deletion removes the character's saved purse mark. The
  // offline release worker keeps paid profile numbers, without names or
  // other character data, so retiring/remaking cannot mint the purse again.
  var removedPurses;
  function removedPurseMarks() {
    if (removedPurses !== undefined) return removedPurses;
    try {
      var fs = require('fs'), path = require('path');
      var cfg = JSON.parse(fs.readFileSync('server-settings.json', 'utf8').replace(/^\uFEFF/, ''));
      var file = path.join(cfg.privDir || 'private', 'deleted-purse-marks.json');
      var marks = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(marks) || !marks.every(function (n) { return Number.isSafeInteger(n) && n > 0; })) return null;
      removedPurses = new Set(marks);
    } catch (e) {
      if (e && e.code === 'ENOENT') removedPurses = new Set();
      else return null;
    }
    return removedPurses;
  }
  /*
    A character deleted from the character choice while this server runs
    (#9567, the release block's releaseNow) had a purse: its profile goes
    into the marks before the character goes, so the account is not paid
    again for that slot. True once the marks on disk hold every one.
  */
  function purseGone(pids) {
    try {
      var fs = require('fs'), path = require('path');
      var cfg = JSON.parse(fs.readFileSync('server-settings.json', 'utf8').replace(/^\uFEFF/, ''));
      var file = path.join(cfg.privDir || 'private', 'deleted-purse-marks.json');
      var marks = [];
      try { marks = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) { if (!(e && e.code === 'ENOENT')) { slog('the deleted purse marks could not be read:', e); return false; } }
      if (!Array.isArray(marks) || !marks.every(function (n) { return Number.isSafeInteger(n) && n > 0; })) {
        slog('the deleted purse marks are not a list of profiles, so no mark was added');
        return false;
      }
      var all = new Set(marks);
      pids.forEach(function (n) { all.add(n); });
      var text = JSON.stringify(Array.from(all));
      if (typeof mp !== 'undefined' && mp && typeof mp.writeFileWhole === 'function') { mp.writeFileWhole(file, text); }
      else { fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); }
      removedPurses = all;
      return true;
    } catch (e) {
      slog('a deleted purse mark could not be written:', e);
      return false;
    }
  }

  // Whether the account's purses are all paid: paid true with how many of
  // its characters had one against its slots, false while one is left, or
  // null when that cannot be told, which is treated as yes. why says which.
  function accountPaid(actorId) {
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return { paid: null, why: 'its profile could not be read' }; }
    var kinOf = g.__thornswoodAccountProfiles;
    var slotsOf = g.__thornswoodAccountSlots;
    if (pid <= 0) { return { paid: null, why: 'it has no profile' }; }
    if (typeof kinOf !== 'function' || typeof slotsOf !== 'function' || typeof mp.getActorsByProfileId !== 'function') {
      return { paid: null, why: 'the door list is not loaded' };
    }
    var kin = null;
    try { kin = kinOf(pid); } catch (e) { return { paid: null, why: 'the door list threw for profile ' + pid }; }
    if (!Array.isArray(kin)) { return { paid: null, why: 'the door list names no account for profile ' + pid }; }
    var slots = null;
    try { slots = slotsOf(pid); } catch (e) { return { paid: null, why: 'the door list threw for the slots of profile ' + pid }; }
    if (!(slots > 0)) { return { paid: null, why: 'the door list names no slots for the account of profile ' + pid }; }
    var had = [];
    var removed = removedPurseMarks();
    if (!removed) return { paid: null, why: 'the deleted purse marks could not be read' };
    for (var k = 0; k < kin.length; k++) {
      var actors = null;
      try { actors = mp.getActorsByProfileId(Number(kin[k]) || 0); } catch (e) { return { paid: null, why: 'the characters of profile ' + kin[k] + ' could not be read' }; }
      if (!Array.isArray(actors)) { return { paid: null, why: 'the characters of profile ' + kin[k] + ' could not be read' }; }
      if (!actors.length && removed.has(Number(kin[k]))) had.push(String(kin[k]));
      for (var a = 0; a < actors.length; a++) {
        if (actors[a] === actorId) { continue; }
        try {
          if (mp.get(actors[a], PURSE_PROPERTY)) { had.push((actors[a] >>> 0).toString(16)); }
        } catch (e) { return { paid: null, why: 'the mark on ' + (actors[a] >>> 0).toString(16) + ' could not be read' }; }
      }
    }
    if (had.length >= slots) {
      return { paid: true, why: 'the account has ' + slots + ' slot(s) and ' + had.length + ' of its characters had one (' + had.join(', ') + ')' };
    }
    return { paid: false, why: '' };
  }

  /*
    WHY A CHARACTER GOT NO PURSE IS SAID, ONCE (#8982). On 13 Dec three new
    characters on Main were never paid, and the log could not say whether
    the account's purses were spent or the account could not be told, which
    are a rule and a fault. Said once per character and server
    run, because purse() runs for everybody online every tick.
  */
  var purseRefusalSaid = Object.create(null);

  // A read-only account eligibility preview for character creation.
  function startingPurse(actorId) {
    try {
      if (mp.get(actorId, PURSE_PROPERTY)) return PURSE;
      return accountPaid(actorId).paid === false ? PURSE : 0;
    } catch (e) { return 0; }
  }

  function purse(actorId) {
    try {
      if (mp.get(actorId, PURSE_PROPERTY)) { return false; }
    } catch (e) {
      // Cannot tell whether they have had it, so do not hand it over. Saying no
      // costs somebody forty gold once; saying yes hands it out every tick.
      return false;
    }
    // The same reasoning for the account: every slot's purse paid, or no
    // telling, hands nothing.
    var account = accountPaid(actorId);
    if (account.paid !== false) {
      if (!purseRefusalSaid[actorId]) {
        purseRefusalSaid[actorId] = true;
        slog((actorId >>> 0).toString(16), 'was not handed a starting purse:', account.why);
      }
      return false;
    }
    var goldId = GOLD;
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return false; }
    var entries = (inv && inv.entries) || [];
    var found = false;
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].baseId === goldId) {
        entries[i].count += PURSE;
        found = true;
        break;
      }
    }
    if (!found) { entries.push({ baseId: goldId, count: PURSE }); }
    if (g.__thornswoodPurse) { g.__thornswoodPurse.about(actorId, 'Starting purse', ''); }
    try {
      mp.set(actorId, 'inventory', { entries: entries });
    } catch (e) {
      return false;
    }
    try {
      mp.set(actorId, PURSE_PROPERTY, Date.now());
    } catch (e) {
      // The coin is in the pack and the mark is not written, so this runs again
      // next tick and hands over another forty. That is the one direction that
      // is not harmless, so it is said out loud rather than swallowed.
      slog('handed', actorId.toString(16), 'their purse and could not mark it:', e);
    }
    slog(actorId.toString(16), 'was handed a starting purse of', PURSE);
    return true;
  }

  ready();
  g.__thornswoodSpoils = {
    purse: purse, startingPurse: startingPurse, PURSE: PURSE, PURSE_PROPERTY: PURSE_PROPERTY, purseGone: purseGone,
    activate: activate, kindOf: kindOf, isTool: isTool, GOLD: GOLD
  };
  slog('ready');
})();
// ==== end thornswood spoils ====
