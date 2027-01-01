// ==== thornswood dungeon loot ====
/*
  A CHEST IN A DUNGEON PAYS FROM THE PLACE'S TIER.

  Every other container holds nothing the world put there (the spoils
  block, #3078). This is the one door: the server creates a small pile when somebody opens a
  chest, an urn, a coffin or a safe in a dungeon, a cave or a sewer. The
  same container pays once each time its place opens: it fills again when
  the place has rested and opens again (opened below), and by no clock of
  its own (Patrick, 27 December 2026: "the chests and enimes all refuill
  upon a dungeon reopening").

  Spell tomes are in the end chest's pile on purpose. Anybody who is not
  a mage learns from a tome, and only a novice spell, and only after a master has
  apprenticed them. A tome they cannot read stays in the pack. The three
  gates are not changed here. Odin's tomes are in the pile with the base
  game's, each by its tome's level (Patrick's page, 20 December 2026,
  #9612), the same ones game/data/mod-tomes.json has written at the
  writing desk.

  A short list is dungeon exclusive. Like the tomes, a chest pays it only
  at the end of a place (#8613), where its one piece of ordinary gear is too
  (PILES). Camps are not on the chest table. They have no tier. A camp
  enemy carries a little on the body. Any other dead body can be searched, and anything good on it is
  rare.

  The containers Skyrim stands outdoors pay nothing, save the ones listed for
  people who are starting (onRoadside).

  A mine is on the chest table only when the population catalogue gives
  that place enemies. A wilderness mine with no dungeon tier stays off.

  The cell table below is the interiors whose names match a dungeon, a
  cave or a sewer in the population catalogue. Built 2 October 2026.
*/
(function () {
  'use strict';
  var g = globalThis;

  /*
    FIVE TIERS (#8102). Patrick settled the dungeon tier design on 6 Dec
    2026 with five tiers, tier 5 (Legend) the hardest. Tier 5 is the next
    step of every row: more gold, richer odds. TOP_TIER is
    the one bound everything below reads; the engine's own is
    MpActor::kMaxNpcDifficultyTier (fork #260).
  */
  var TOP_TIER = 5;
  var TOME_CHANCE = { 1: 0, 2: 0, 3: 0.08, 4: 0.13, 5: 0.20 };
  var EXCL_CHANCE = { 1: 0.05, 2: 0.09, 3: 0.14, 4: 0.22, 5: 0.30 };
  var RANK_WEIGHT = {
    1: [],
    2: [],
    3: [['novice', 92], ['master', 8]],
    4: [['novice', 70], ['master', 30]],
    5: [['novice', 50], ['master', 50]]
  };
  /*
    THE DESIGNER'S PILES (#8854). The designer's Bleak Falls Barrow tables
    (10 Dec 2026) are the template for every dungeon: Patrick, "I actually
    really like this, and I can use this as a baseline for the others", and
    on 13 Dec, "It's meant to be a template for all the dungeons". Each of
    tiers 1 to 4 has three piles: an urn, a chest and the chest at the end.
    Ordinary containers give modest rewards, an urn holds alchemy
    ingredients and mostly bone meal, a chest small items from its place's
    theme (#8104), and the equipment is kept for the end chest: one low
    quality iron weapon or light armour, medium quality at tier 4. The end
    chest pays its own tier's end pile; it no longer pays the tier above
    (#510): the end pile is that.
    Tier 5 has no table from the designer, and Patrick's answer on 13 Dec
    was "Use a similar scaling": each number steps up from tier 4 about as
    tier 4 stepped up from tier 3, the end chest's 100 to 250 gold is the
    tier 5 span it had before, and its gear is high quality (orcish to
    glass and ebony).
    A tome and a burial piece come from the end chest alone (#8613): the
    tables keep the equipment for the final chest and name spell tomes and
    faction weapons as its rare piece. The end chest rolls both at its tier's
    chances and holds one of them for certain (#510), which already gives
    tier 4 more than the designer's 1 in 5 rare piece, so that is not rolled
    again; a tier 5 end chest rolls the burial piece a second time, as it did.
  */
  var PILES = {
    1: { urn: { gold: [1, 2], items: [1, 2] }, chest: { gold: [2, 5], items: [1, 3] },
      end: { gold: [5, 10], items: [1, 2], gear: 'low' } },
    2: { urn: { gold: [2, 3], items: [1, 2] }, chest: { gold: [3, 6], items: [2, 3] },
      end: { gold: [10, 20], items: [1, 2], gear: 'low' } },
    3: { urn: { gold: [4, 6], items: [1, 2] }, chest: { gold: [5, 10], items: [3, 5] },
      end: { gold: [20, 40], items: [2, 3], gear: 'low' } },
    4: { urn: { gold: [4, 10], items: [1, 3] }, chest: { gold: [10, 20], items: [4, 6] },
      end: { gold: [50, 100], items: [2, 3], gear: 'medium' } },
    5: { urn: { gold: [6, 15], items: [2, 3] }, chest: { gold: [20, 40], items: [5, 7] },
      end: { gold: [100, 250], items: [3, 4], gear: 'high' } }
  };
  /*
    WHAT STAFF SET (staff-loot.ts, Staff, World, Themes and loot). The
    numbers and themes in this file are the ones a server starts with. What
    an admin changed is kept in dungeon-loot-set.json beside the ledgers and
    is put into the same tables, so everything that reads them, the door
    panel too, reads what is set.
      tiers    a tier's three piles and its two chances, whole
      themes   a theme's name and the themed goods in it, by its key
      places   a room's theme, where it is not the catalogue's
      most     the most gold a chest and a body were ever set to hold. The
               ledger checks what it kept against these, so a pile that was
               reserved before a tier was cut is still a pile that was right.
    A file that cannot be read stops the rewards, as a ledger that cannot be
    read does: the ledger may hold piles only the file can vouch for.
  */
  var KINDS = ['urn', 'chest', 'end'], GOLD_LIMIT = 10000, THINGS_LIMIT = 20;
  function copyOf(o) { return JSON.parse(JSON.stringify(o)); }
  function tierNow(t) {
    var out = { tome: TOME_CHANCE[t], rare: EXCL_CHANCE[t] };
    KINDS.forEach(function (k) { out[k] = { gold: PILES[t][k].gold.slice(), items: PILES[t][k].items.slice() }; });
    return out;
  }
  /*
    A PLACE WITH PILES OF ITS OWN (#9578). The designer's hold lists give each
    place its own numbers. A place of dungeon-tiers.json with loot says, by
    tier, the gold its urns, chests and end chest hold (urn, chest, end), the
    lists its end chest gives one piece from each of (gear), and what a person
    who stood there carries (body: how many things, gold first and one of
    them, and the list the rest come from, each once). Names are those of
    GOODS, EXCLUSIVE and PLACE_GOODS. What it does not say is the tier's own
    pile. Such an end chest holds what its list says and no tome or burial
    piece beside it, unless its chances say so: each a chance and the things
    one of which it gives then, 'spell tome' among them. common is what half of
    the things in its chests are, and bodies what each kind of body there
    carries, one of its list (#9579). things says how many things beside the
    gold, by kind (urn, chest, end). A world event's chests have the same table
    in its own row (world-events.json, loot.piles, #9581), with the theme of
    the rest, and loot.chests has one for a chest by its reference.
  */
  function dataDocs() {
    var fs = require('fs'), path = require('path');
    return {
      tiers: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json']
        ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-tiers.json']))
        : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, '')),
      people: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-people.json']
        ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-people.json']))
        : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-people.json'), 'utf8').replace(/^\uFEFF/, '')),
      events: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['world-events.json']
        ? JSON.parse(JSON.stringify(STAFF_DATA['world-events.json']))
        : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'world-events.json'), 'utf8').replace(/^\uFEFF/, ''))
    };
  }
  var DOCS = dataDocs(), TIER_DOC = DOCS.tiers, PEOPLE_DOC = DOCS.people;
  // The piles of the world events that have chests: event id -> its table, and
  // that event's chest with a table of its own (loot.chests) -> that one. A
  // chest that is one of the event's things goes by its name (world-events.ts, thingOf).
  var EVENT_LOOT = {}, EVENT_CHESTS = {};
  DOCS.events.events.forEach(function (e) {
    if (!e.loot) return;
    EVENT_LOOT[e.id] = e.loot.piles;
    Object.keys(e.loot.chests || {}).forEach(function (ref) { EVENT_CHESTS[e.id + ' ' + (ref.indexOf(':') > 0 ? ref.toLowerCase() : 'event:' + e.id + '/' + ref)] = e.loot.chests[ref]; });
  });
  function topGold() {
    var chest = 0, body = 6;   // a body anywhere holds up to 6 (rollBody), a bandit in a dungeon its tier's urn gold (rollDrop)
    Object.keys(PILES).forEach(function (t) {
      KINDS.forEach(function (k) { chest = Math.max(chest, PILES[t][k].gold[1]); });
      body = Math.max(body, PILES[t].urn.gold[1]);
    });
    (TIER_DOC.places || []).forEach(function (place) {
      Object.keys(place.loot || {}).forEach(function (t) {
        var own = place.loot[t];
        KINDS.forEach(function (k) { if (own[k]) chest = Math.max(chest, own[k][1]); });
        if (own.body) body = Math.max(body, own.body.gold[1]);
      });
    });
    // An event's enemies and chests are kept in the same book (#10494, #9581).
    DOCS.events.events.forEach(function (e) {
      if (e.gold) body = Math.max(body, e.gold[1]);
    });
    [EVENT_LOOT, EVENT_CHESTS].forEach(function (list) { Object.keys(list).forEach(function (id) {
      KINDS.forEach(function (k) { if (list[id][k]) chest = Math.max(chest, list[id][k][1]); });
    }); });
    return { chest: chest, body: body };
  }
  function span(v, most) { return Array.isArray(v) && v.length === 2 && v.every(function (n) { return Number.isInteger(n) && n >= 0 && n <= most; }) && v[0] <= v[1]; }
  function odds(n) { return typeof n === 'number' && n >= 0 && n <= 1; }
  // Why a tier's numbers cannot stand, or ''.
  function tierWrong(t, row) {
    if (!row || !KINDS.every(function (k) { return row[k] && span(row[k].gold, GOLD_LIMIT); })) return 'Gold is a whole number from 0 to ' + GOLD_LIMIT + ', the low one first.';
    if (!KINDS.every(function (k) { return span(row[k].items, THINGS_LIMIT); })) return 'Things are a whole number from 0 to ' + THINGS_LIMIT + ', the low one first.';
    if (!odds(row.tome) || !odds(row.rare)) return 'A chance is from 0 to 100 percent.';
    if (row.tome > 0 && !RANK_WEIGHT[t].length) return 'Tier ' + t + ' has no spell tomes to give.';
    return '';
  }
  function useTier(t, row) {
    KINDS.forEach(function (k) { PILES[t][k].gold = row[k].gold.slice(); PILES[t][k].items = row[k].items.slice(); });
    TOME_CHANCE[t] = row.tome; EXCL_CHANCE[t] = row.rare;
  }
  var START_TIERS = {};
  Object.keys(PILES).forEach(function (t) { START_TIERS[t] = tierNow(t); });
  // The most gold one pile can hold, which the ledger checks a saved pile against.
  var MOST_GOLD = topGold().chest;
  var BODY_MOST_GOLD = topGold().body;
  var tuned = { version: 1, tiers: {}, themes: {}, places: {}, most: topGold() }, tunedWrong = '', tunedFile = '';
  try {
    tunedFile = require('path').join(String((mp.getServerSettings() || {}).privDir || 'private'), 'dungeon-loot-set.json');
    var keptSet = null;
    try { keptSet = require('fs').readFileSync(tunedFile, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (keptSet !== null) {
      keptSet = JSON.parse(keptSet);
      var plain = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
      if (!plain(keptSet) || keptSet.version !== 1 || !plain(keptSet.tiers) || !plain(keptSet.themes) || !plain(keptSet.places) || !plain(keptSet.most) ||
          !Number.isInteger(keptSet.most.chest) || !Number.isInteger(keptSet.most.body)) throw new Error('it has the wrong shape');
      Object.keys(keptSet.tiers).forEach(function (t) {
        var wrong = START_TIERS[t] ? tierWrong(t, keptSet.tiers[t]) : 'there is no tier ' + t;
        if (wrong) throw new Error(wrong);
      });
      Object.keys(keptSet.tiers).forEach(function (t) { useTier(t, keptSet.tiers[t]); });
      MOST_GOLD = Math.max(keptSet.most.chest, topGold().chest);
      BODY_MOST_GOLD = Math.max(keptSet.most.body, topGold().body);
      tuned = keptSet;
    }
  } catch (e) { tunedWrong = String(e && e.message || e); }
  /*
    TIER 1 IS FOR GETTING STARTED (#8103). Patrick settled on 6 Dec 2026
    that a character gets a few tier 1 runs and then moves on, and on 10 Dec
    made it three. It counts per character, because a second character
    needs the same start the first one did.

    A run is a visit to one tier 1 place that pays: the first chest there
    that pays the character starts it, and every chest and body in the same
    place keeps it going until a tier 1 rest (30 minutes) passes with
    nothing paid there. Inside a run each chest pays the character once, so
    opening two chests in turn as they fill cannot make one run last for
    ever (the rule #8462 had). A chest in another tier 1 place starts
    another run.
    Once three runs are used, a tier 1 chest or body pays that character
    nothing and says why, and stays as it was for whoever comes next. The
    door panel says how many runs are left (dungeon-entry.ts, view).

    The runs are kept in the reward ledger beside the chests, one record per
    character keyed runs:<form id>, saved with the chest that started or
    kept the run, so a restart cannot hand a run back.
  */
  var TIER1_RUNS = 3;
  var RUNS_KEY = /^runs:[0-9a-f]{1,8}$/;
  var ROADS_KEY = /^roads:[0-9a-f]{1,8}$/;
  var ROAD_KEY = /^road:[0-9a-f]{1,8}:[0-9a-f]{1,8}:[^:]+\.es[mpl]$/;
  var OMEN_BODY = 'omen:';
  var UNIQUE_KEY = /^unique:[0-9a-f]{1,8}:[^:]+\.es[mpl]$/;
  var GOLD_DESC = 'f:Skyrim.esm';
  var PINEWATCH_CABIN = '1522f:skyrim.esm';
  var PINEWATCH_CUPBOARD = '7861a:skyrim.esm';
  var PINEWATCH_BANDIT = '10de80:Skyrim.esm';
  if(g.__thornswoodDungeonLoot && g.__thornswoodDungeonLoot.shutdown) g.__thornswoodDungeonLoot.shutdown();
  /* What is left of a roll (#8989): none at all, or gold no more than it could roll and a list of items with counts. */
  function soundLeft(saved, most) {
    var l = saved.left;
    if (l === undefined) return true;
    return !!l && Number.isInteger(l.gold) && l.gold >= 0 && l.gold <= most && Array.isArray(l.items) &&
      l.items.every(function (it) { return it && typeof it.desc === 'string' && Number.isInteger(it.count) && it.count >= 0; });
  }
  /*
    27 Dec 2026, deleted once Main has run it. The file from when a
    chest filled again after some minutes: a chest that paid before the record
    said its room would never be found again as its place opens, so it goes,
    its minutes long past. A tier 1 run ended half an hour after it last paid,
    so one that old is over now, and nothing needs to know any more who took
    from a chest or which chests a run had. Who holds a one-of-a-kind item
    was kept without when they were last here, so that count starts now.
  */
  // ONE-TIME #10723: Main has not run it yet.
  function dropOldClocks(doc, now) {
    var changed = false;
    Object.keys(doc.entries).forEach(function (key) {
      var e = doc.entries[key];
      if (!e || typeof e !== 'object' || key === 'runes') return;
      if (e.kind === 'unique') {
        if (e.actor > 0 && e.seen === undefined) { e.seen = now; changed = true; }
      } else if (Array.isArray(e.runs)) {
        e.runs.forEach(function (run) {
          if (!run || run.over !== undefined) return;
          run.over = !run.managed && now - run.last >= 30 * 60000;
          delete run.chests; delete run.last;
          changed = true;
        });
      } else if (e.kind === undefined) {
        if (typeof e.cell !== 'string') { delete doc.entries[key]; changed = true; }
        else if (e.takers !== undefined) { delete e.takers; changed = true; }
      }
    });
    return changed;
  }
  // END ONE-TIME #10723
  // What world-events.ts names a member's body (bodyOf).
  var EVENT_CHEST = /^event:[a-z0-9-]{1,32}\/[a-z0-9-]{1,32}$/;
  var CAMP_BODY = /^camp:[a-z0-9-]{1,80}$/;
  var EVENT_BODY = /^event:[a-z0-9-]{1,32}\/[a-z0-9-]{1,32}#[0-7]$/;
  var active=true,storage=null,ledger=null;
  try {
    var cfgDungeon=mp.getServerSettings();
    if(/^(main|dev)$/i.test(String(cfgDungeon.thornswoodServer || 'main'))) {
      if(tunedWrong) throw new Error('what staff set for the piles could not be read ('+tunedFile+'): '+tunedWrong);
      storage=createPrivateEconomyLedger(require('fs'),require('path'),cfgDungeon,'dungeon-rewards',[]);
      ledger=storage.load();
      if(!ledger || ledger.version!==1 || !ledger.entries || typeof ledger.entries!=='object' || Array.isArray(ledger.entries))
        throw new Error('Invalid dungeon reward ledger');
      if (dropOldClocks(ledger, Date.now())) storage.save(ledger);
      if (ledger.entries.runes !== undefined && (!ledger.entries.runes || typeof ledger.entries.runes !== 'object' || Array.isArray(ledger.entries.runes) ||
          !Object.keys(ledger.entries.runes).every(function (room) {
            return /^[0-9a-f]{1,8}:thornswood-content\.esp$/.test(room) &&
              Number.isSafeInteger(ledger.entries.runes[room]) && ledger.entries.runes[room] > 0;
          }))) throw new Error('Invalid dungeon rune time');
      for(var key of Object.keys(ledger.entries)) {
        if (key === 'runes') continue;
        // The body of an omen's second one, gone with the last run of the server, or still there after a reload.
        if (key.indexOf(OMEN_BODY) === 0) {
          if (!(g.__thornswoodOmenExtras && g.__thornswoodOmenExtras.made[parseInt(key.slice(OMEN_BODY.length), 16)])) delete ledger.entries[key];
          continue;
        }
        var saved=ledger.entries[key];
        if(RUNS_KEY.test(key)) {
          if(!saved || saved.kind!=='runs' || !Number.isInteger(saved.actor) || saved.actor<0 ||
            !Array.isArray(saved.runs) || saved.runs.length>TIER1_RUNS ||
            !saved.runs.every(function (r) {
              return r && typeof r.place==='string' && r.place.length>0 && r.place.length<=80 &&
                (r.managed===undefined||typeof r.managed==='string'&&r.managed.length>0&&r.managed.length<=80) && Number.isSafeInteger(r.at) && r.at>0 && typeof r.over==='boolean';
            })) throw new Error('Invalid tier 1 run record');
          continue;
        }
        // What one character found by the roads (onRoadside below).
        if(ROADS_KEY.test(key)) {
          if(!saved || saved.kind!=='roads' || !Number.isInteger(saved.actor) || saved.actor<=0 || !Array.isArray(saved.had) ||
            !saved.had.every(function (ref) { return typeof ref==='string' && ref.length>0 && ref.length<=80; })) throw new Error('Invalid roadside record');
          continue;
        }
        if(ROAD_KEY.test(key)) {
          if(!saved || saved.kind!=='road' || !Number.isInteger(saved.actor) || saved.actor<=0 || !Number.isSafeInteger(saved.at) || saved.at<=0 ||
            !Number.isInteger(saved.gold) || saved.gold<0 || saved.gold>MOST_GOLD || !Array.isArray(saved.items) ||
            !soundLeft(saved, MOST_GOLD)) throw new Error('Invalid roadside reservation');
          continue;
        }
        // Who took a one-of-a-kind item (#8114); actor 0 went with a deleted character.
        if(UNIQUE_KEY.test(key)) {
          if(!saved || saved.kind!=='unique' || !Number.isInteger(saved.actor) || saved.actor<0 ||
            !Number.isSafeInteger(saved.at) || saved.at<=0 || typeof saved.place!=='string' ||
            saved.seen!==undefined && !(Number.isSafeInteger(saved.seen) && saved.seen>0) ||
            saved.was!==undefined && !(Number.isInteger(saved.was) && saved.was>0) ||
            ['carried','home','news','returned'].some(function (k) { return saved[k]!==undefined && typeof saved[k]!=='boolean'; })) throw new Error('Invalid one-of-a-kind holder');
          continue;
        }
        // A body is kept by its place in a plugin, or a world event's member by its slot (bodyKey). A chest
        // that is one of an event's things is kept by its name there (world-events.ts, thingOf). A camp's body is
        // kept by its spot (#9587).
        if(!/^[0-9a-f]{1,8}:[^:]+\.es[mpl]$/i.test(key) && !(EVENT_BODY.test(key) && saved && saved.kind==='body') &&
          !(CAMP_BODY.test(key) && saved && saved.kind==='body') &&
          !(EVENT_CHEST.test(key) && !(saved && saved.kind))) throw new Error('Invalid dungeon reward identity');
        if(saved && saved.kind==='body') {
          if(!Number.isSafeInteger(saved.at) || saved.at<=0 || typeof saved.taken!=='boolean' ||
            !Number.isInteger(saved.gold) || saved.gold<0 || saved.gold>BODY_MOST_GOLD ||
            !Array.isArray(saved.items) || !soundLeft(saved, BODY_MOST_GOLD)) throw new Error('Invalid body reward reservation');
          continue;
        }
        // actor 0 is a reservation whose character was deleted (#2351, release below).
        if(!saved ||
          !Number.isSafeInteger(saved.at) || saved.at<=0 || !Number.isInteger(saved.actor) || saved.actor<0 ||
          !Number.isInteger(saved.tier) || saved.tier<1 || saved.tier>TOP_TIER ||
          !Number.isInteger(saved.gold) || saved.gold<0 || saved.gold>MOST_GOLD ||
          !Array.isArray(saved.items) || !soundLeft(saved, MOST_GOLD) || typeof saved.cell!=='string') throw new Error('Invalid dungeon reward reservation');
      }
    }
  } catch(error) { active=false;console.log('[dungeon] rewards unavailable: '+error); }
  var LOOT_WORD = new RegExp('chest|urn|coffin|sarcophag|strongbox|coffer|safe|knapsack', 'i');
  var SKIP_WORD = new RegExp('barrel|sack|cupboard|dresser|endtable|wardrobe|shelf|crate|basket|drawer|nightstand', 'i');
  /*
    The two lists match inside a name, so a word that holds another word
    has to come out before the test (#510). Measured over the 895 containers
    the load order's winning records name: "sack" refused every knapsack,
    TreasKnapsack among them, though a knapsack is on the list; and "urn"
    paid a chest pile out of TreasBurntCorpse01 to 05, MQ104BurntCorpse03
    and 04 and POIYisraBurnt, which are burnt people, not urns, and out of
    EE_JournalsStorage. A person is never searched (docs\systems\dungeon-loot.md).
  */
  var NOT_SKIP = new RegExp('knapsack', 'ig');
  var NOT_LOOT = new RegExp('burnt|journal', 'ig');
  /*
    THE CHEST AT THE END (#510). Skyrim marks the chest at the end of a
    place in its name, and only those: measured over the 895 containers the
    dev load order's winning records name, 33 have "boss" in the editor id
    (TreasDraugrChestBoss, TreasBanditChestBossEMPTY,
    DLC2TreasRieklingChestBoss, DLC2RR02BossChest, MorvunskarBossChest and
    the rest), every one of them a chest, and no other container does. It
    pays its tier's end pile (#8854) and waits for its room's boss (#8105).
    Until the designer's tables it paid the tier above (Patrick, 12 Oct
    2026); the end pile took that over.
  */
  var BOSS_WORD = new RegExp('boss', 'i');
  var CELLS = {
    '10a8b:dawnguard.esm': 2,
    '1382e:skyrim.esm': 1,
    '140a:dawnguard.esm': 2,
    '142e2:dragonborn.esm': 1,
    '142ed:dragonborn.esm': 4,
    '142ee:dragonborn.esm': 4,
    '142ef:dragonborn.esm': 4,
    '142f0:dragonborn.esm': 4,
    '142f3:dragonborn.esm': 3,
    '142f4:dragonborn.esm': 3,
    '142f6:dragonborn.esm': 4,
    '142f7:dragonborn.esm': 1,
    '142f8:dragonborn.esm': 3,
    '142f9:dragonborn.esm': 3,
    '142fa:dragonborn.esm': 3,
    '142fb:dragonborn.esm': 1,
    '142fc:dragonborn.esm': 4,
    '151f2:skyrim.esm': 1,
    '151f3:skyrim.esm': 1,
    '151f4:skyrim.esm': 1,
    '151f5:skyrim.esm': 1,
    '151f6:skyrim.esm': 1,
    '151fa:skyrim.esm': 1,
    '151fb:skyrim.esm': 2,
    '151fc:skyrim.esm': 3,
    '15201:skyrim.esm': 2,
    '15206:skyrim.esm': 2,
    '15208:skyrim.esm': 1,
    '15210:skyrim.esm': 1,
    '15215:skyrim.esm': 1,
    '1521c:skyrim.esm': 2,
    '15223:skyrim.esm': 2,
    '15226:skyrim.esm': 1,
    '15227:skyrim.esm': 1,
    '1522a:skyrim.esm': 3,
    '1522f:skyrim.esm': 1,
    '15230:skyrim.esm': 2,
    '15231:skyrim.esm': 1,
    '15235:skyrim.esm': 2,
    '15239:skyrim.esm': 1,
    '1523d:skyrim.esm': 2,
    '1523f:skyrim.esm': 2,
    '15253:skyrim.esm': 1,
    '15254:skyrim.esm': 1,
    '15255:skyrim.esm': 3,
    '15257:skyrim.esm': 2,
    '15258:skyrim.esm': 1,
    '1525f:skyrim.esm': 1,
    '15261:skyrim.esm': 1,
    '15262:skyrim.esm': 3,
    '15265:skyrim.esm': 1,
    '15268:skyrim.esm': 1, // Haemar's Cavern leads into Haemar's Shame.
    '1526b:skyrim.esm': 1,
    '1526c:skyrim.esm': 1,
    '1526e:skyrim.esm': 2,
    '1526f:skyrim.esm': 1,
    '15274:skyrim.esm': 2,
    '15275:skyrim.esm': 1,
    '1527e:skyrim.esm': 1,
    '15280:skyrim.esm': 1,
    '15281:skyrim.esm': 1,
    '1528c:skyrim.esm': 1,
    '15290:skyrim.esm': 2,
    '15294:skyrim.esm': 2,
    '15295:skyrim.esm': 1,
    '1529c:skyrim.esm': 1,
    '1529d:skyrim.esm': 1,
    '1529f:skyrim.esm': 1,
    '152a0:skyrim.esm': 1,
    '152a1:skyrim.esm': 2,
    '152a8:skyrim.esm': 1,
    '152ad:skyrim.esm': 1,
    '152ae:skyrim.esm': 1,
    '152af:skyrim.esm': 2,
    '152b1:skyrim.esm': 1,
    '152b7:skyrim.esm': 1,
    '152ba:skyrim.esm': 1,
    '152be:skyrim.esm': 2,
    '152c1:skyrim.esm': 1,
    '161f6:skyrim.esm': 1,
    '16ea1:skyrim.esm': 1,
    '184f0:dragonborn.esm': 3,
    '19cd7:dragonborn.esm': 4,
    '1ab5f:skyrim.esm': 1,
    '1ab60:skyrim.esm': 1,
    '1aec3:skyrim.esm': 1,
    '1bbfb:dragonborn.esm': 1,
    '1be37:dragonborn.esm': 3,
    '1c080:dragonborn.esm': 2,
    '1db9:dawnguard.esm': 1,
    '1ede2:dragonborn.esm': 3,
    '21594:skyrim.esm': 1,
    '216bb:skyrim.esm': 1,
    '22f53:skyrim.esm': 3,
    '25e24:skyrim.esm': 1,
    '26e93:dragonborn.esm': 1,
    '27d1c:skyrim.esm': 3,
    '27f1a:skyrim.esm': 1,
    '285a:dawnguard.esm': 2,
    '285b:dawnguard.esm': 2,
    '285d:dawnguard.esm': 1,
    '2954c:skyrim.esm': 2,
    '2bcd7:skyrim.esm': 1,
    '2d524:skyrim.esm': 1,
    '2d525:skyrim.esm': 1,
    '2f83e:skyrim.esm': 3,
    '3109d:dragonborn.esm': 3,
    '336fb:skyrim.esm': 3,
    '3377b:dragonborn.esm': 1,
    '33d68:skyrim.esm': 3,
    '34864:skyrim.esm': 1,
    '3486e:skyrim.esm': 1,
    '35299:skyrim.esm': 2,
    '3538d:skyrim.esm': 1,
    '35604:skyrim.esm': 1,
    '362d8:skyrim.esm': 1,
    '371dd:skyrim.esm': 1,
    '371de:skyrim.esm': 1,
    '37d7:dawnguard.esm': 1,
    '3b065:dragonborn.esm': 3,
    '3b696:skyrim.esm': 1,
    '3b698:skyrim.esm': 1,
    '3bf0:dawnguard.esm': 2,
    '3c7f5:dragonborn.esm': 4,
    '3e908:skyrim.esm': 2,
    '3ff10:skyrim.esm': 1,
    '41777:skyrim.esm': 1,
    '4346:dawnguard.esm': 2,
    '4401b:skyrim.esm': 2,
    '4624f:skyrim.esm': 3,
    '4b8fb:skyrim.esm': 1,
    '52feb:skyrim.esm': 2,
    '54226:skyrim.esm': 1,
    '55215:skyrim.esm': 2,
    '58b4d:skyrim.esm': 2,
    '59398:skyrim.esm': 2,
    '597d4:skyrim.esm': 2,
    '5a01a:skyrim.esm': 1,
    '5b88b:skyrim.esm': 1,
    '5eab:dawnguard.esm': 1,
    '5f536:skyrim.esm': 1,
    '6429:dawnguard.esm': 2,
    '67f2a:skyrim.esm': 2,
    '681dd:skyrim.esm': 1,
    '68b99:skyrim.esm': 1,
    '6ccbb:skyrim.esm': 1,
    '6daa0:skyrim.esm': 1,
    '7284e:skyrim.esm': 2,
    '75669:skyrim.esm': 1,
    '81dec:skyrim.esm': 1,
    '83559:skyrim.esm': 3,
    '8995:dawnguard.esm': 2,
    '8b84d:skyrim.esm': 1,
    '8e52:dawnguard.esm': 2,
    '94bab:skyrim.esm': 1,
    '9aa4a:skyrim.esm': 2,
    'a013b:skyrim.esm': 1,
    'a0877:skyrim.esm': 1,
    'a1a61:skyrim.esm': 1,
    'a1bfd:skyrim.esm': 1,
    'a5a71:skyrim.esm': 1,
    'a73f4:skyrim.esm': 1,
    'a87c5:skyrim.esm': 2,
    'aa20c:skyrim.esm': 2,
    'ab531:skyrim.esm': 1,
    'abd31:skyrim.esm': 1,
    'ae783:skyrim.esm': 1,
    'bbb2f:skyrim.esm': 1,
    'be46a:skyrim.esm': 2,
    'd9dc7:skyrim.esm': 1,
    'dd216:skyrim.esm': 1,
    'eb8:dawnguard.esm': 1,
  };

  /*
    THE PLACES WITH A PICK OF TIERS (#8100, #8101). Patrick, 6 Dec 2026: a
    dungeon offers a pick of tiers at its door, one copy of each tier per
    dungeon. game/data/dungeon-tiers.json names those places, their rooms and
    the copy of every room for each tier past the lowest
    (scripts/mods/dungeon_copies.py writes the copies into
    Thornswood-Content.esp). Their rooms pay by that table, not by CELLS: the
    place as Skyrim has it is its lowest tier, and each copy is its own tier.
    A copy's shared names a worldspace that tier has to itself, uncopied:
    Morokei's chamber is Labyrinthian's tier 5 (#9540).
    The population catalogue gives their enemies the same tiers
    (Build-NpcPopulation.py, dungeon_tier_rooms), and the door panel reads the
    places from here (dungeon-entry.ts), so the three cannot say different
    things. On a server the file is not beside the gamemode; STAFF_DATA
    carries it (#2873).
  */
  var TIER_PLACES = TIER_DOC.places || [];
  // The containers by the roads and the cities (onRoadside below).
  var ROADSIDE = TIER_DOC.roadside && TIER_DOC.roadside.containers || {};
  /*
    A CHEST OUTSIDE ITS ROOMS (#8628). A chest pays by the room it belongs
    to, which is the room of the person who opens it, save where Skyrim
    stands a place's end chest out in a worldspace: Kilkreath's (f8b48, a
    TreasDraugrChestBoss) is in Tamriel, 1,374 units from the Ruins door
    (465a1) the Catacombs are reached through, so it took Tamriel's tier,
    which is none, and paid nothing (Dev, 9 Dec). The tier table names each
    such chest and its room (endChest), and it pays that room's tier and its
    rest like any chest inside it; another chest of the same base out in the
    world still pays nothing. Kilkreath's room is the Catacombs, where its
    boss stands (#8635). Each tier copy holds an end chest of its own.
  */
  var CHEST_ROOMS = {};
  TIER_PLACES.forEach(function (place) {
    if (place.endChest) CHEST_ROOMS[String(place.endChest.ref).toLowerCase()] = String(place.endChest.room).toLowerCase();
  });
  // Who stands in each tier, its boss and its end chest's lock (#8854): the
  // door panel says them (dungeon-entry.ts), as the content build placed them.
  var TIER_ENEMIES = TIER_DOC.enemies || null;
  var TIER_ROOMS = {}, ROOM_LOOT = {};
  TIER_PLACES.forEach(function (place) {
    var loot = place.loot || {};
    place.cells.forEach(function (c) {
      TIER_ROOMS[String(c).toLowerCase()] = Number(place.tiers[0]);
      ROOM_LOOT[String(c).toLowerCase()] = loot[place.tiers[0]];
    });
    Object.keys(place.copies || {}).forEach(function (t) {
      var cells = place.copies[t].cells;
      Object.keys(cells).forEach(function (c) {
        TIER_ROOMS[String(cells[c]).toLowerCase()] = Number(t);
        ROOM_LOOT[String(cells[c]).toLowerCase()] = loot[t];
      });
      Object.keys(place.copies[t].shared || {}).forEach(function (w) {
        TIER_ROOMS[w.toLowerCase()] = Number(t);
        ROOM_LOOT[w.toLowerCase()] = loot[t];
      });
    });
  });

  /*
    NO POTION IN THE PILE (#3470). Patrick, 26 Oct 2026, A on the report
    page: a bottle the alchemy lab brews is a new form, never one of
    Skyrim's potion records, so a potion here was one nobody could make.
    Each of the ten is an ingredient now, one that carries the same effect
    and that a Gatherer or a Hunter gathers (scripts\dev\Check-Makers.js
    holds every row to a maker), at the same tier and weight.
  */
  /*
    THEMED BY PLACE (#8104). Patrick, 6 Dec 2026: loot is themed by the
    place, burial goods in a barrow, hunter gear in a den, never a random
    steel sword beside fur boots in a draugr tomb. A row with no themes is in
    every pile: the common supplies, the soul gems, and the food and
    ingredients, which tier 1 keeps plenty of because only Gatherers pick
    plants and only Hunters loot animals. A row with themes is only in those
    piles. 'general' is the mixed pile every chest drew from before, for a
    place Skyrim gives no type and no enemies tell; a person's body draws from
    it too, and any other body from its own kind's list (#8604).
    Each room's theme comes from the population catalogue
    (Build-NpcPopulation.py, dungeon_themes), read from its location's type
    in the masters, and a tier copy takes its original's.
  */
  var THEMES = ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn', 'den', 'sewer'];
  var GOODS = [
    { desc: 'a:Skyrim.esm', name: 'lockpick', plural: 'lockpicks', count: 2, weight: 16, tier: 1 },
    { desc: '34cdf:Skyrim.esm', name: 'salt pile', plural: 'salt piles', count: 2, weight: 12, tier: 1 },
    { desc: '34cdd:Skyrim.esm', name: 'bone meal', plural: 'bone meal', count: 2, weight: 12, tier: 1 },
    { desc: '5ace4:Skyrim.esm', name: 'iron ingot', plural: 'iron ingots', count: 1, weight: 10, tier: 1, themes: ['general', 'bandit', 'mine', 'dwemer'] },
    { desc: '800e4:Skyrim.esm', name: 'leather strip', plural: 'leather strips', count: 3, weight: 8, tier: 1 },
    { desc: '2e4e2:Skyrim.esm', name: 'petty soul gem', plural: 'petty soul gems', count: 1, weight: 8, tier: 1 },
    { desc: '4da23:Skyrim.esm', name: 'imp stool', plural: 'imp stools', count: 2, weight: 10, tier: 1 },
    { desc: '516c8:Skyrim.esm', name: 'deathbell', plural: 'deathbells', count: 2, weight: 6, tier: 1 },
    { desc: '2f44c:Skyrim.esm', name: 'nightshade', plural: 'nightshade', count: 2, weight: 6, tier: 2 },
    { desc: '5ace5:Skyrim.esm', name: 'steel ingot', plural: 'steel ingots', count: 1, weight: 8, tier: 2, themes: ['general', 'bandit', 'mine', 'dwemer'] },
    { desc: '63b45:Skyrim.esm', name: 'garnet', plural: 'garnets', count: 1, weight: 5, tier: 2, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '2e4e4:Skyrim.esm', name: 'lesser soul gem', plural: 'lesser soul gems', count: 1, weight: 6, tier: 2 },
    { desc: '7e8b7:Skyrim.esm', name: 'swamp fungal pod', plural: 'swamp fungal pods', count: 2, weight: 6, tier: 2 },
    { desc: '5ace3:Skyrim.esm', name: 'silver ingot', plural: 'silver ingots', count: 1, weight: 4, tier: 2, themes: ['general', 'bandit', 'mine', 'dwemer', 'barrow', 'vampire'] },
    { desc: '5ad93:Skyrim.esm', name: 'corundum ingot', plural: 'corundum ingots', count: 1, weight: 5, tier: 3, themes: ['general', 'bandit', 'mine', 'dwemer'] },
    { desc: '63b46:Skyrim.esm', name: 'amethyst', plural: 'amethysts', count: 1, weight: 4, tier: 3, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '2e4e6:Skyrim.esm', name: 'common soul gem', plural: 'common soul gems', count: 1, weight: 4, tier: 3 },
    { desc: '5ad9e:Skyrim.esm', name: 'gold ingot', plural: 'gold ingots', count: 1, weight: 3, tier: 3, themes: ['general', 'bandit', 'mine', 'dwemer', 'barrow', 'vampire'] },
    { desc: '5ad99:Skyrim.esm', name: 'orichalcum ingot', plural: 'orichalcum ingots', count: 1, weight: 4, tier: 4, themes: ['general', 'bandit', 'mine', 'dwemer'] },
    { desc: '5ad9d:Skyrim.esm', name: 'ebony ingot', plural: 'ebony ingots', count: 1, weight: 3, tier: 4, themes: ['general', 'bandit', 'mine', 'dwemer'] },
    { desc: '2e4f4:Skyrim.esm', name: 'greater soul gem', plural: 'greater soul gems', count: 1, weight: 3, tier: 4 },
    { desc: '68521:Skyrim.esm', name: 'flawless garnet', plural: 'flawless garnets', count: 1, weight: 2, tier: 4, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '2e4fc:Skyrim.esm', name: 'grand soul gem', plural: 'grand soul gems', count: 1, weight: 2, tier: 4 },
    { desc: '77e1d:Skyrim.esm', name: 'red mountain flower', plural: 'red mountain flowers', count: 3, weight: 6, tier: 2 },
    { desc: '77e1d:Skyrim.esm', name: 'red mountain flower', plural: 'red mountain flowers', count: 2, weight: 8, tier: 1 },
    { desc: '77e1e:Skyrim.esm', name: 'purple mountain flower', plural: 'purple mountain flowers', count: 3, weight: 6, tier: 2 },
    { desc: '77e1e:Skyrim.esm', name: 'purple mountain flower', plural: 'purple mountain flowers', count: 2, weight: 8, tier: 1 },
    { desc: '1b3bd:Skyrim.esm', name: 'snowberries', plural: 'snowberries', count: 2, weight: 4, tier: 2 },
    { desc: '7ee01:Skyrim.esm', name: 'glowing mushroom', plural: 'glowing mushrooms', count: 2, weight: 4, tier: 2 },
    { desc: '6bc07:Skyrim.esm', name: 'eye of sabre cat', plural: 'eyes of sabre cat', count: 1, weight: 4, tier: 3 },
    { desc: '6bc07:Skyrim.esm', name: 'eye of sabre cat', plural: 'eyes of sabre cat', count: 2, weight: 3, tier: 4 },
    { desc: '34c5e:Skyrim.esm', name: 'ale', plural: 'ales', count: 1, weight: 8, tier: 1 },
    { desc: '65c98:Skyrim.esm', name: 'bread', plural: 'loaves of bread', count: 1, weight: 8, tier: 1 },
    { desc: '64b31:Skyrim.esm', name: 'goat cheese wedge', plural: 'goat cheese wedges', count: 1, weight: 6, tier: 1 },
    { desc: '64b3f:Skyrim.esm', name: 'cabbage', plural: 'cabbages', count: 1, weight: 6, tier: 1 },
    { desc: '64b41:Skyrim.esm', name: 'potato', plural: 'potatoes', count: 2, weight: 6, tier: 1 },
    { desc: '669a2:Skyrim.esm', name: 'venison', plural: 'venison', count: 1, weight: 5, tier: 2 },
    { desc: '64b38:Skyrim.esm', name: 'honey nut treat', plural: 'honey nut treats', count: 1, weight: 5, tier: 1 },
    { desc: '64b3d:Skyrim.esm', name: 'sweet roll', plural: 'sweet rolls', count: 1, weight: 5, tier: 1 },
    { desc: '64b32:Skyrim.esm', name: 'eidar cheese wedge', plural: 'eidar cheese wedges', count: 1, weight: 5, tier: 1 },
    { desc: '64b3e:Skyrim.esm', name: 'grilled leeks', plural: 'grilled leeks', count: 1, weight: 4, tier: 2 },
    { desc: '64b3a:Skyrim.esm', name: 'baked potatoes', plural: 'baked potatoes', count: 1, weight: 4, tier: 2 },
    { desc: '64b30:Skyrim.esm', name: 'boiled creme treat', plural: 'boiled creme treats', count: 1, weight: 4, tier: 2 },
    { desc: '71cf3:Skyrim.esm', name: 'iron ore', plural: 'iron ore', count: 2, weight: 8, tier: 1, themes: ['general', 'bandit', 'mine', 'dwemer', 'falmer'] },
    { desc: '5acdf:Skyrim.esm', name: 'silver ore', plural: 'silver ore', count: 1, weight: 4, tier: 2, themes: ['general', 'bandit', 'mine', 'dwemer', 'falmer'] },
    { desc: '5acde:Skyrim.esm', name: 'gold ore', plural: 'gold ore', count: 1, weight: 3, tier: 3, themes: ['general', 'bandit', 'mine', 'dwemer', 'falmer'] },
    { desc: '5acdb:Skyrim.esm', name: 'corundum ore', plural: 'corundum ore', count: 1, weight: 4, tier: 2, themes: ['general', 'bandit', 'mine', 'dwemer', 'falmer'] },
    { desc: '5acdc:Skyrim.esm', name: 'ebony ore', plural: 'ebony ore', count: 1, weight: 2, tier: 4, themes: ['general', 'bandit', 'mine', 'dwemer', 'falmer'] },
    { desc: '63b42:Skyrim.esm', name: 'ruby', plural: 'rubies', count: 1, weight: 3, tier: 3, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '63b44:Skyrim.esm', name: 'sapphire', plural: 'sapphires', count: 1, weight: 3, tier: 3, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '63b43:Skyrim.esm', name: 'emerald', plural: 'emeralds', count: 1, weight: 3, tier: 3, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '63b47:Skyrim.esm', name: 'diamond', plural: 'diamonds', count: 1, weight: 2, tier: 4, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '6851f:Skyrim.esm', name: 'flawless diamond', plural: 'flawless diamonds', count: 1, weight: 1, tier: 4, themes: ['general', 'bandit', 'mine', 'barrow', 'falmer', 'dwemer', 'vampire', 'warlock', 'forsworn'] },
    { desc: '3ad5e:Skyrim.esm', name: 'fire salts', plural: 'fire salts', count: 1, weight: 4, tier: 2, themes: ['general', 'warlock', 'vampire', 'dwemer', 'barrow', 'falmer'] },
    { desc: '3ad5f:Skyrim.esm', name: 'frost salts', plural: 'frost salts', count: 1, weight: 4, tier: 2, themes: ['general', 'warlock', 'vampire', 'dwemer', 'barrow', 'falmer'] },
    { desc: '3ad60:Skyrim.esm', name: 'void salts', plural: 'void salts', count: 1, weight: 3, tier: 3, themes: ['general', 'warlock', 'vampire', 'dwemer', 'barrow', 'falmer'] },
    { desc: '34d22:Skyrim.esm', name: 'garlic', plural: 'garlic', count: 2, weight: 6, tier: 1 },
    { desc: '45c28:Skyrim.esm', name: 'lavender', plural: 'lavender', count: 2, weight: 6, tier: 1 },
    { desc: '77e1c:Skyrim.esm', name: 'blue mountain flower', plural: 'blue mountain flowers', count: 2, weight: 5, tier: 1 },
    { desc: '4b0ba:Skyrim.esm', name: 'wheat', plural: 'wheat', count: 2, weight: 6, tier: 1 },
    { desc: '669a5:Skyrim.esm', name: 'leek', plural: 'leeks', count: 2, weight: 6, tier: 1 },
    { desc: '12eb7:Skyrim.esm', name: 'iron sword', plural: 'iron swords', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '13790:Skyrim.esm', name: 'iron war axe', plural: 'iron war axes', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '1397e:Skyrim.esm', name: 'iron dagger', plural: 'iron daggers', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine', 'sewer'] },
    { desc: '1359d:Skyrim.esm', name: 'iron greatsword', plural: 'iron greatswords', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '13982:Skyrim.esm', name: 'iron mace', plural: 'iron maces', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '12e4d:Skyrim.esm', name: 'iron helmet', plural: 'iron helmets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '12e49:Skyrim.esm', name: 'iron armor', plural: 'iron armor', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '12e4b:Skyrim.esm', name: 'iron boots', plural: 'iron boots', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '12e46:Skyrim.esm', name: 'iron gauntlets', plural: 'iron gauntlets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '12eb6:Skyrim.esm', name: 'iron shield', plural: 'iron shields', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'mine'] },
    { desc: '13985:Skyrim.esm', name: 'hunting bow', plural: 'hunting bows', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'den', 'forsworn'] },
    { desc: '3b562:Skyrim.esm', name: 'long bow', plural: 'long bows', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'den', 'forsworn'] },
    { desc: '1397d:Skyrim.esm', name: 'iron arrow', plural: 'iron arrows', count: 8, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'den', 'forsworn'] },
    { desc: '13911:Skyrim.esm', name: 'hide armor', plural: 'hide armor', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'den', 'forsworn'] },
    { desc: '13913:Skyrim.esm', name: 'hide helmet', plural: 'hide helmets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['general', 'bandit', 'den', 'forsworn'] },
    { desc: '13989:Skyrim.esm', name: 'steel sword', plural: 'steel swords', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13983:Skyrim.esm', name: 'steel war axe', plural: 'steel war axes', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13986:Skyrim.esm', name: 'steel dagger', plural: 'steel daggers', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13954:Skyrim.esm', name: 'steel helmet', plural: 'steel helmets', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13952:Skyrim.esm', name: 'steel armor', plural: 'steel armor', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13955:Skyrim.esm', name: 'steel shield', plural: 'steel shields', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '1397f:Skyrim.esm', name: 'steel arrow', plural: 'steel arrows', count: 8, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '3619e:Skyrim.esm', name: 'leather armor', plural: 'leather armor', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit', 'den', 'sewer'] },
    { desc: '13922:Skyrim.esm', name: 'leather helmet', plural: 'leather helmets', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['general', 'bandit', 'den', 'sewer'] },
    { desc: '13991:Skyrim.esm', name: 'orcish sword', plural: 'orcish swords', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13999:Skyrim.esm', name: 'dwarven sword', plural: 'dwarven swords', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['general', 'bandit', 'dwemer'] },
    { desc: '139a1:Skyrim.esm', name: 'elven sword', plural: 'elven swords', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '139b1:Skyrim.esm', name: 'ebony sword', plural: 'ebony swords', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '139a9:Skyrim.esm', name: 'glass sword', plural: 'glass swords', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13961:Skyrim.esm', name: 'ebony armor', plural: 'ebony armor', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['general', 'bandit'] },
    { desc: '13939:Skyrim.esm', name: 'glass armor', plural: 'glass armor', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['general', 'bandit'] },
    // Every theme has goods and gear of its own (#8104), only in the piles its rows name.
    { desc: '3b97c:Skyrim.esm', name: 'silver ring', plural: 'silver rings', count: 1, weight: 3, tier: 1, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '9171b:Skyrim.esm', name: 'silver necklace', plural: 'silver necklaces', count: 1, weight: 3, tier: 1, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '1cf2b:Skyrim.esm', name: 'gold ring', plural: 'gold rings', count: 1, weight: 3, tier: 2, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '877d5:Skyrim.esm', name: 'gold necklace', plural: 'gold necklaces', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '877ab:Skyrim.esm', name: 'silver garnet ring', plural: 'silver garnet rings', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '877a7:Skyrim.esm', name: 'silver amethyst ring', plural: 'silver amethyst rings', count: 1, weight: 2, tier: 3, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '87833:Skyrim.esm', name: 'silver emerald necklace', plural: 'silver emerald necklaces', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '877dc:Skyrim.esm', name: 'gold ruby necklace', plural: 'gold ruby necklaces', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '877c9:Skyrim.esm', name: 'gold diamond ring', plural: 'gold diamond rings', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['barrow', 'vampire'] },
    { desc: '1cdb1:Dragonborn.esm', name: 'nordic sword', plural: 'nordic swords', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['barrow'] },
    { desc: '1cdb2:Dragonborn.esm', name: 'nordic war axe', plural: 'nordic war axes', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['barrow'] },
    { desc: '26232:Dragonborn.esm', name: 'nordic bow', plural: 'nordic bows', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['barrow'] },
    { desc: '1cd99:Dragonborn.esm', name: 'nordic carved helmet', plural: 'nordic carved helmets', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['barrow'] },
    { desc: '1cd97:Dragonborn.esm', name: 'nordic carved armor', plural: 'nordic carved armor', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['barrow'] },
    { desc: '3ad57:Skyrim.esm', name: 'chaurus chitin', plural: 'chaurus chitin', count: 1, weight: 4, tier: 1, themes: ['falmer'] },
    { desc: '2e6d1:Skyrim.esm', name: 'falmer sword', plural: 'falmer swords', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['falmer'] },
    { desc: '38340:Skyrim.esm', name: 'falmer bow', plural: 'falmer bows', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['falmer'] },
    { desc: '38341:Skyrim.esm', name: 'falmer arrow', plural: 'falmer arrows', count: 8, weight: 2, tier: 1, kind: 'gear', themes: ['falmer'] },
    { desc: 'b83cd:Skyrim.esm', name: 'falmer boots', plural: 'falmer boots', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['falmer'] },
    { desc: 'b83cf:Skyrim.esm', name: 'falmer gauntlets', plural: 'falmer gauntlets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['falmer'] },
    { desc: '302cd:Skyrim.esm', name: 'falmer war axe', plural: 'falmer war axes', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['falmer'] },
    { desc: '4c3cb:Skyrim.esm', name: 'falmer helmet', plural: 'falmer helmets', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['falmer'] },
    { desc: 'b83cb:Skyrim.esm', name: 'falmer armor', plural: 'falmer armor', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['falmer'] },
    { desc: '5c06c:Skyrim.esm', name: 'falmer shield', plural: 'falmer shields', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['falmer'] },
    { desc: 'db8a2:Skyrim.esm', name: 'dwarven metal ingot', plural: 'dwarven metal ingots', count: 1, weight: 6, tier: 1, themes: ['dwemer', 'falmer'] },
    { desc: '13996:Skyrim.esm', name: 'dwarven dagger', plural: 'dwarven daggers', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['dwemer'] },
    { desc: '13993:Skyrim.esm', name: 'dwarven war axe', plural: 'dwarven war axes', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['dwemer'] },
    { desc: '13995:Skyrim.esm', name: 'dwarven bow', plural: 'dwarven bows', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['dwemer'] },
    { desc: '139bc:Skyrim.esm', name: 'dwarven arrow', plural: 'dwarven arrows', count: 8, weight: 2, tier: 2, kind: 'gear', themes: ['dwemer'] },
    { desc: '13998:Skyrim.esm', name: 'dwarven mace', plural: 'dwarven maces', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '1394f:Skyrim.esm', name: 'dwarven helmet', plural: 'dwarven helmets', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '1394c:Skyrim.esm', name: 'dwarven boots', plural: 'dwarven boots', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '1394e:Skyrim.esm', name: 'dwarven gauntlets', plural: 'dwarven gauntlets', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '13950:Skyrim.esm', name: 'dwarven shield', plural: 'dwarven shields', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '1394d:Skyrim.esm', name: 'dwarven armor', plural: 'dwarven armor', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['dwemer'] },
    { desc: '106661:Skyrim.esm', name: 'black robes', plural: 'black robes', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['vampire', 'warlock'] },
    { desc: '107108:Skyrim.esm', name: 'hooded black robes', plural: 'hooded black robes', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['vampire', 'warlock'] },
    { desc: '19adf:Dawnguard.esm', name: 'vampire robes', plural: 'vampire robes', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['vampire'] },
    { desc: '10d2b4:Skyrim.esm', name: 'novice robes', plural: 'novice robes', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['warlock'] },
    { desc: '10cee3:Skyrim.esm', name: 'adept robes', plural: 'adept robes', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['warlock'] },
    { desc: '10d662:Skyrim.esm', name: 'expert robes', plural: 'expert robes', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['warlock'] },
    { desc: '10d664:Skyrim.esm', name: 'master robes', plural: 'master robes', count: 1, weight: 1, tier: 4, kind: 'gear', themes: ['warlock'] },
    { desc: 'cade9:Skyrim.esm', name: 'forsworn sword', plural: 'forsworn swords', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['forsworn'] },
    { desc: 'cc829:Skyrim.esm', name: 'forsworn axe', plural: 'forsworn axes', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['forsworn'] },
    { desc: 'd8d4e:Skyrim.esm', name: 'forsworn boots', plural: 'forsworn boots', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['forsworn'] },
    { desc: 'd8d55:Skyrim.esm', name: 'forsworn gauntlets', plural: 'forsworn gauntlets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['forsworn'] },
    { desc: 'd8d52:Skyrim.esm', name: 'forsworn headdress', plural: 'forsworn headdresses', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['forsworn'] },
    { desc: 'd8d50:Skyrim.esm', name: 'forsworn armor', plural: 'forsworn armor', count: 1, weight: 2, tier: 2, kind: 'gear', themes: ['forsworn'] },
    { desc: '13910:Skyrim.esm', name: 'hide boots', plural: 'hide boots', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '13912:Skyrim.esm', name: 'hide bracers', plural: 'hide bracers', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '13914:Skyrim.esm', name: 'hide shield', plural: 'hide shields', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '6f393:Skyrim.esm', name: 'fur armor', plural: 'fur armor', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: 'a6d7f:Skyrim.esm', name: 'fur boots', plural: 'fur boots', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '6f39b:Skyrim.esm', name: 'fur bracers', plural: 'fur bracers', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '6f39e:Skyrim.esm', name: 'fur helmet', plural: 'fur helmets', count: 1, weight: 2, tier: 1, kind: 'gear', themes: ['den'] },
    { desc: '1399d:Skyrim.esm', name: 'elven bow', plural: 'elven bows', count: 1, weight: 1, tier: 3, kind: 'gear', themes: ['den'] }
  ];

  var TOMES = {
    novice: [
      { desc: '9cd51:Skyrim.esm', name: 'Spell Tome: Flames' },
      { desc: '9cd52:Skyrim.esm', name: 'Spell Tome: Frostbite' },
      { desc: '9cd53:Skyrim.esm', name: 'Spell Tome: Sparks' },
      { desc: '9e2af:Skyrim.esm', name: 'Spell Tome: Healing' },
      { desc: '9e2ae:Skyrim.esm', name: 'Spell Tome: Lesser Ward' },
      { desc: '9e2a8:Skyrim.esm', name: 'Spell Tome: Oakflesh' },
      { desc: '9e2ab:Skyrim.esm', name: 'Spell Tome: Conjure Familiar' },
      { desc: '9e2ad:Skyrim.esm', name: 'Spell Tome: Courage' },
      { desc: '9e2ac:Skyrim.esm', name: 'Spell Tome: Fury' },
      { desc: '9e2a7:Skyrim.esm', name: 'Spell Tome: Candlelight' },
      { desc: 'ff7d1:Skyrim.esm', name: 'Spell Tome: Clairvoyance' },
      { desc: '3c518:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Feet of Notorgo' },
      { desc: '199c43:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Bound Mace' },
      { desc: '199c44:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Bound War Axe' },
      { desc: '22e73b:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Crying Eye' }
    ],
    apprentice: [
      { desc: 'a26fd:Skyrim.esm', name: 'Spell Tome: Firebolt' },
      { desc: 'a26fe:Skyrim.esm', name: 'Spell Tome: Ice Spike' },
      { desc: 'a26ff:Skyrim.esm', name: 'Spell Tome: Lightning Bolt' },
      { desc: 'a271e:Skyrim.esm', name: 'Spell Tome: Healing Hands' },
      { desc: 'a271d:Skyrim.esm', name: 'Spell Tome: Fast Healing' },
      { desc: 'a270f:Skyrim.esm', name: 'Spell Tome: Muffle' },
      { desc: 'a26e3:Skyrim.esm', name: 'Spell Tome: Stoneflesh' },
      { desc: 'a26e2:Skyrim.esm', name: 'Spell Tome: Magelight' },
      { desc: '9e2a9:Skyrim.esm', name: 'Spell Tome: Bound Sword' },
      { desc: 'a26ec:Skyrim.esm', name: 'Spell Tome: Conjure Flame Atronach' },
      { desc: 'a26eb:Skyrim.esm', name: 'Spell Tome: Reanimate Corpse' },
      { desc: 'a2711:Skyrim.esm', name: 'Spell Tome: Calm' },
      { desc: 'a2712:Skyrim.esm', name: 'Spell Tome: Fear' },
      { desc: '9cd54:Skyrim.esm', name: 'Spell Tome: Soul Trap' },
      { desc: 'a271f:Skyrim.esm', name: 'Spell Tome: Turn Lesser Undead' },
      { desc: '26b446:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Arctic Blast' },
      { desc: '3db25:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Lightning Grasp' },
      { desc: '26b445:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Taldam\'s Scorcher' },
      { desc: '2611ff:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Shield of Daybreak' },
      { desc: '27568b:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Alter Body' },
      { desc: '298e2b:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ease Burden' },
      { desc: 'dd9e9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Gonar\'s Greed' },
      { desc: '298e2d:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Haste Mount' },
      { desc: '2849d9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Latch Crack' },
      { desc: '1cc6fa:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ondusi\'s Opening' },
      { desc: '27568c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Slowfall' },
      { desc: '199c45:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Bound Greatsword' },
      { desc: '199c46:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Bound Warhammer' },
      { desc: '1afd16:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Entropic Life' },
      { desc: '2c16a3:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Hush' },
      { desc: '21a2f7:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Simulacrum' },
      { desc: '2cb8c4:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Tevral\'s Sensor' }
    ],
    adept: [
      { desc: 'a2706:Skyrim.esm', name: 'Spell Tome: Fireball' },
      { desc: 'a2707:Skyrim.esm', name: 'Spell Tome: Ice Storm' },
      { desc: 'a2708:Skyrim.esm', name: 'Spell Tome: Chain Lightning' },
      { desc: 'a2700:Skyrim.esm', name: 'Spell Tome: Fire Rune' },
      { desc: 'a2701:Skyrim.esm', name: 'Spell Tome: Frost Rune' },
      { desc: 'a2702:Skyrim.esm', name: 'Spell Tome: Lightning Rune' },
      { desc: 'a2727:Skyrim.esm', name: 'Spell Tome: Heal Other' },
      { desc: 'a2720:Skyrim.esm', name: 'Spell Tome: Steadfast Ward' },
      { desc: 'a2721:Skyrim.esm', name: 'Spell Tome: Turn Undead' },
      { desc: 'a26e4:Skyrim.esm', name: 'Spell Tome: Ironflesh' },
      { desc: 'a26e6:Skyrim.esm', name: 'Spell Tome: Waterbreathing' },
      { desc: 'a26e5:Skyrim.esm', name: 'Spell Tome: Telekinesis' },
      { desc: 'a26e7:Skyrim.esm', name: 'Spell Tome: Detect Life' },
      { desc: 'a2713:Skyrim.esm', name: 'Spell Tome: Rally' },
      { desc: 'a2714:Skyrim.esm', name: 'Spell Tome: Frenzy' },
      { desc: 'a2717:Skyrim.esm', name: 'Spell Tome: Pacify' },
      { desc: 'a26ef:Skyrim.esm', name: 'Spell Tome: Conjure Frost Atronach' },
      { desc: 'a26ed:Skyrim.esm', name: 'Spell Tome: Bound Battleaxe' },
      { desc: 'a2703:Skyrim.esm', name: 'Spell Tome: Flame Cloak' },
      { desc: 'a2704:Skyrim.esm', name: 'Spell Tome: Frost Cloak' },
      { desc: 'a2705:Skyrim.esm', name: 'Spell Tome: Lightning Cloak' },
      { desc: '26b447:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Blazing Strikes' },
      { desc: '26b44e:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Charged Storm' },
      { desc: '2a3053:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Firehand' },
      { desc: '26b44d:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Flame Darts' },
      { desc: '26b448:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Freezing Strikes' },
      { desc: '2a3054:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Frosthand' },
      { desc: '3e090:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ice Shards' },
      { desc: '26b449:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Shocking Strikes' },
      { desc: '2a3055:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Stormhand' },
      { desc: '261203:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Hallowed Strikes' },
      { desc: '261206:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Rilm\'s Cure' },
      { desc: '1cc707:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Solar Rune' },
      { desc: '1cc6ef:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Sunhand' },
      { desc: '2d5adb:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Viperblast' },
      { desc: '27f8b9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Barricade' },
      { desc: '293d18:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Corrosion' },
      { desc: '3c517:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Early Warning' },
      { desc: '27a7ab:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Enfeeble' },
      { desc: '293d2a:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Force Bolt' },
      { desc: '1b82b9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Haste' },
      { desc: '1b82cb:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Lighten Load' },
      { desc: '1cc6fb:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ondusi\'s Unhinging' },
      { desc: '298e2c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Orc Strength' },
      { desc: '27f8ce:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Resist Elements' },
      { desc: '275692:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Vulnerability' },
      { desc: '1afd1d:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Conjure Feline Familiar' },
      { desc: '1afd21:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Conjure Sanctified Wraith' },
      { desc: '1afd17:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Entropic Armor' },
      { desc: '233856:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Calming Rune' },
      { desc: '23897e:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Discordant Wail' },
      { desc: '2c67b9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Expose Weakness' },
      { desc: '233857:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Fear Rune' },
      { desc: '23386c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Greater Simulacrum' },
      { desc: '21f417:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Mute' },
      { desc: '17b5db:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Panic' },
      { desc: '17b5d8:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Soothe' }
    ],
    expert: [
      { desc: 'a2709:Skyrim.esm', name: 'Spell Tome: Wall of Flames' },
      { desc: 'a270a:Skyrim.esm', name: 'Spell Tome: Wall of Frost' },
      { desc: 'a270b:Skyrim.esm', name: 'Spell Tome: Wall of Storms' },
      { desc: 'a26e9:Skyrim.esm', name: 'Spell Tome: Ebonyflesh' },
      { desc: 'a26e8:Skyrim.esm', name: 'Spell Tome: Paralyze' },
      { desc: 'a2715:Skyrim.esm', name: 'Spell Tome: Invisibility' },
      { desc: 'a2718:Skyrim.esm', name: 'Spell Tome: Rout' },
      { desc: 'dd643:Skyrim.esm', name: 'Spell Tome: Grand Healing' },
      { desc: 'a2729:Skyrim.esm', name: 'Spell Tome: Turn Greater Undead' },
      { desc: 'a26f8:Skyrim.esm', name: 'Spell Tome: Expel Daedra' },
      { desc: 'a26f7:Skyrim.esm', name: 'Spell Tome: Dread Zombie' },
      { desc: 'a26f1:Skyrim.esm', name: 'Spell Tome: Bound Bow' },
      { desc: 'a26f0:Skyrim.esm', name: 'Spell Tome: Conjure Storm Atronach' },
      { desc: 'a26ea:Skyrim.esm', name: 'Spell Tome: Detect Undead' },
      { desc: '26b450:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Arctic Frost' },
      { desc: '26b44a:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Firebloom' },
      { desc: '26b44b:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Frostbloom' },
      { desc: '26b44c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Shockbloom' },
      { desc: '3db2c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Thundering Grasp' },
      { desc: '26b44f:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Wildfire' },
      { desc: '26120e:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Accelerated Decay' },
      { desc: '3eb90:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Circle of Ash' },
      { desc: '1cc6eb:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Radiant Beam' },
      { desc: '261215:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Radiate Energies' },
      { desc: '261207:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Shield of Sanctuary' },
      { desc: '261216:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Sun Storm' },
      { desc: '1b82c3:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Daynar\'s Relief' },
      { desc: '275696:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Dazzling Flash' },
      { desc: '293d19:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Dire Corrosion' },
      { desc: '293d12:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Dire Vulnerability' },
      { desc: '2849df:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ekash\'s Locksplitter' },
      { desc: '1b82bf:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Greater Haste' },
      { desc: '3c51c:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Ocato\'s Spell Trigger' },
      { desc: '3c51d:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Selyn\'s Mist Slippers' },
      { desc: '1afd18:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Entropic Power' },
      { desc: '17b5d9:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Bravery' },
      { desc: '22452f:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Cloak Other' },
      { desc: '23897f:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Dirge' },
      { desc: '2cb8ca:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Expose Spirit' },
      { desc: '27569e:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Purge Magic' },
      { desc: '17b5d7:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Rage' },
      { desc: '21f416:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Wizard Rend' }
    ],
    master: [
      { desc: 'a270c:Skyrim.esm', name: 'Spell Tome: Fire Storm' },
      { desc: 'a270d:Skyrim.esm', name: 'Spell Tome: Blizzard' },
      { desc: 'a270e:Skyrim.esm', name: 'Spell Tome: Lightning Storm' },
      { desc: 'd2b4e:Skyrim.esm', name: 'Spell Tome: Dragonhide' },
      { desc: 'dd646:Skyrim.esm', name: 'Spell Tome: Mass Paralysis' },
      { desc: 'a2719:Skyrim.esm', name: 'Spell Tome: Mayhem' },
      { desc: 'a271c:Skyrim.esm', name: 'Spell Tome: Hysteria' },
      { desc: 'a271b:Skyrim.esm', name: 'Spell Tome: Call To Arms' },
      { desc: 'dd647:Skyrim.esm', name: 'Spell Tome: Bane of the Undead' },
      { desc: 'fde7b:Skyrim.esm', name: 'Spell Tome: Guardian Circle' },
      { desc: 'a26f9:Skyrim.esm', name: 'Spell Tome: Dead Thrall' },
      { desc: 'a26fa:Skyrim.esm', name: 'Spell Tome: Flame Thrall' },
      { desc: 'a26fb:Skyrim.esm', name: 'Spell Tome: Frost Thrall' },
      { desc: 'a26fc:Skyrim.esm', name: 'Spell Tome: Storm Thrall' },
      { desc: 'a271a:Skyrim.esm', name: 'Spell Tome: Harmony' },
      { desc: '26b452:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Black Winter' },
      { desc: '26b451:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Flame Tempest' },
      { desc: '26b453:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Lightning Fury' },
      { desc: '261217:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Purifying Dawn' },
      { desc: '261214:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Splendor' },
      { desc: '89704:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Mass Haste' },
      { desc: '238980:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Death Howl' },
      { desc: '3e610:Odin - Skyrim Magic Overhaul.esp', name: 'Spell Tome: Elevram\'s Sty' }
    ]
  };

  /*
    Found in a dungeon and nowhere else on this table. Not the ordinary
    weapon pile above, and not a company ware. The world puts nothing
    in a container (#3078). What this list creates is the burial set.
  */
  var EXCLUSIVE = [
    { desc: 'cc842:Skyrim.esm', name: 'Ancient Nord Amulet', tier: 1, weight: 8 },
    { desc: '2c66f:Skyrim.esm', name: 'Ancient Nord Sword', tier: 2, weight: 5 },
    { desc: '2c672:Skyrim.esm', name: 'Ancient Nord War Axe', tier: 2, weight: 5 },
    { desc: '34182:Skyrim.esm', name: 'Ancient Nord Arrow', tier: 2, weight: 4, count: 8 },
    { desc: '302ca:Skyrim.esm', name: 'Ancient Nord Bow', tier: 3, weight: 4 },
    { desc: '56a9e:Skyrim.esm', name: 'Ancient Nord Helmet', tier: 3, weight: 4 },
    { desc: '56a9d:Skyrim.esm', name: 'Ancient Nord Boots', tier: 3, weight: 3 },
    { desc: '56b17:Skyrim.esm', name: 'Ancient Nord Gauntlets', tier: 3, weight: 3 },
    { desc: '18388:Skyrim.esm', name: 'Ancient Nord Armor', tier: 3, weight: 3 },
    { desc: '236a5:Skyrim.esm', name: 'Ancient Nord Greatsword', tier: 4, weight: 3 },
    { desc: '1cb64:Skyrim.esm', name: 'Ancient Nord Battleaxe', tier: 4, weight: 3 },
    { desc: '2e500:Skyrim.esm', name: 'Black Soul Gem', tier: 4, weight: 2 }
  ];

  /*
    ONE OF A KIND (#8114). Patrick, 6 Dec 2026: tier 4 and tier 5 give rare
    and one-of-a-kind items, once, never duplicated by another run. Each row
    is made once in the world: the end chest (BOSS_WORD) of its place at its
    tier puts it in the pile of whoever opens that chest first, and the
    ledger keeps who that was, when and in which room. A later clear of the
    same tier gets the ordinary pile only. The item is then like anything
    else in a pack: it can be traded, sold or kept.
    IT GOES HOME (Patrick's answer A on q-dun-relic-owner-gone, 27 Dec 2026).
    The ledger follows who carries it (uniquesTick, traded, wentOut). When
    they have stayed away for HOME_AFTER_MS with it in their pack, or are
    deleted with it, it leaves the pack and lies in its place's end chest
    again, and the lore timeline says it is lost again. One that was put away
    somewhere stays where it is.
    A LEGEND GIVES IT ONCE IT IS BEATEN. Where no enemy of the end chest's
    room is marked as its boss, nothing would keep somebody from running to
    the chest, so the thing lies in it from the moment the Legend is cleared
    (uniqueReady). A chest that has paid already gets it too (onChest).
    A FACTION'S RELIC (faction, by the name of its member role). Patrick, 6
    Dec 2026: brought back to its faction it is worth more than keeping it.
    Whoever trades it to somebody of that faction gets RELIC_RENOWN, once
    each time it is found, and the timeline says it is back (traded).
    Wuuthrad is the item Skyrim itself put at its place, measured on 7 Dec
    in the masters: the only other holders are a test cell's chests and
    Ysgramor himself in Sovngarde, neither of which anybody reaches, and it
    is not cut or made. Morokei is the mask of the dragon priest whose
    chamber is the end of Labyrinthian's tier 5 (Patrick's answer A on 13 Dec
    2026, #9540); Skyrim gives it to him alone, and the priest who stands
    there now carries none, so the chest behind him has it.
    Harkon's Sword, the Jagged Crown and Chillrend are Patrick's answer A on
    q-dun-one-of-a-kind, 27 Dec 2026: each belongs to its place in Skyrim's
    own story. Read in the masters on 28 Dec 2026: the sword does 8 damage and
    Chillrend 12, and the best a smith makes here does 13. The crown protects
    as 23 and a smith's best helmet as 22, so the last plugin makes it 22 too
    (last-plugin-policy.json, ratings). The Golden Claw is not
    here either: Patrick, 10 Dec 2026, made it a Merchant's Guild warrior
    quest, one claw per character, that others can buy so they can do Bleak
    Falls Barrow too, so it is a key many characters hold, not a reward
    made once.
  */
  var UNIQUES = [
    { desc: '956b5:Skyrim.esm', name: 'Wuuthrad', say: 'Wuuthrad', place: 'Ysgramor\'s Tomb', tier: 5, faction: 'Companions' },
    { desc: '61c8b:Skyrim.esm', name: 'Morokei', say: 'Morokei, the dragon priest\'s mask', place: 'Labyrinthian', tier: 5, faction: 'College of Winterhold' },
    { desc: '67cf:Dawnguard.esm', name: 'Harkon\'s Sword', say: 'Harkon\'s Sword', place: 'Volkihar Ruins', tier: 5, faction: 'Volkihar Clan' },
    { desc: 'da750:Skyrim.esm', name: 'The Jagged Crown', say: 'the Jagged Crown', place: 'Korvanjund', tier: 5 },
    { desc: 'f8315:Skyrim.esm', name: 'Chillrend', say: 'Chillrend', place: 'Snow Veil Sanctum', tier: 5, faction: 'Thieves Guild' }
  ];
  var HOME_AFTER_MS = 60 * 24 * 60 * 60 * 1000;
  var RELIC_RENOWN = 2;

  function clampTier(tier) {
    tier = Number(tier) || 1;
    if (tier < 1) return 1;
    if (tier > TOP_TIER) return TOP_TIER;
    return tier;
  }

  /* The outdoor camps (#9587, dungeon-camps.ts): each is one room, at the tier it runs at now. */
  function campsHere() { return g.__thornswoodDungeonCamps || null; }
  function tierOf(desc) {
    var key = String(desc || '').toLowerCase(), camps = campsHere();
    if (camps && camps.has(key)) return camps.tier(key);
    if (Object.prototype.hasOwnProperty.call(TIER_ROOMS, key)) return TIER_ROOMS[key];
    return CELLS[key] || 0;
  }

  function ranksFor(tier) {
    var rows = RANK_WEIGHT[clampTier(tier)] || [];
    var out = [];
    for (var i = 0; i < rows.length; i++) out.push(rows[i][0]);
    return out;
  }

  function pickWeighted(list, rng) {
    var total = 0;
    var i;
    for (i = 0; i < list.length; i++) total += list[i].weight;
    if (!total) return null;
    var n = rng() * total;
    for (i = 0; i < list.length; i++) {
      n -= list[i].weight;
      if (n < 0) return list[i];
    }
    return list[list.length - 1];
  }

  function inTheme(row, theme) {
    return !row.themes || row.themes.indexOf(theme || 'general') >= 0;
  }

  function goodsFor(tier, theme) {
    var out = [];
    for (var i = 0; i < GOODS.length; i++) {
      if (GOODS[i].tier <= tier && inTheme(GOODS[i], theme)) out.push(GOODS[i]);
    }
    return out;
  }

  /* A room's loot theme: the catalogue's, a copy's original's, or 'general'. */
  var COPY_OF = {};
  TIER_PLACES.forEach(function (place) {
    Object.keys(place.copies || {}).forEach(function (t) {
      var cells = place.copies[t].cells;
      Object.keys(cells).forEach(function (c) { COPY_OF[String(cells[c]).toLowerCase()] = String(c).toLowerCase(); });
    });
  });
  function themeOf(cell) {
    var camps = campsHere();
    if (camps && camps.has(cell)) return camps.themeOf(cell);
    var data = populationData();
    var themes = (data && data.themes) || {};
    var key = String(cell || '').toLowerCase(), first = COPY_OF[key] || key;
    var theme = tuned.places[first] || themes[key] || themes[first] || 'general';
    return THEMES.indexOf(theme) >= 0 ? theme : 'general';
  }

  /*
    The themes staff set. A good with no themes is in every pile, so only the
    others can be put in a theme or taken out. An added theme starts with the
    common goods, and the ten of the catalogue and 'general' always stay.
  */
  var START_THEMES = THEMES.slice(), START_GOODS = GOODS.map(function (row) { return row.themes ? row.themes.slice() : null; });
  // Whether a good began in a theme. A body goes by this, not by what staff
  // set: it carries what fits its kind, wherever it stands (#8604), and a
  // theme emptied for its places leaves no body empty (#6715).
  GOODS.forEach(function (row, i) { row.began = START_GOODS[i]; });
  function startsIn(row, theme) { return !!row.began && row.began.indexOf(theme) >= 0; }
  var THEME_NAMES = { general: 'Mixed', bandit: 'Bandit hold', mine: 'Mine', barrow: 'Draugr barrow', falmer: 'Falmer warren', dwemer: 'Dwemer ruin',
    vampire: 'Vampire lair', warlock: 'Warlock lair', forsworn: 'Forsworn camp', den: 'Animal den', sewer: 'Sewer' };
  function themesWrong(doc) {
    var keys = Object.keys(doc.themes), rooms = Object.keys(doc.places);
    var known = START_THEMES.concat(keys);
    if (!keys.every(function (k) {
      var t = doc.themes[k];
      return /^[a-z0-9]{1,40}$/.test(k) && t && typeof t.name === 'string' && t.name && t.name.length <= 40 && Array.isArray(t.goods) &&
        t.goods.every(function (d) { return GOODS.some(function (row, i) { return START_GOODS[i] && row.desc === d; }); });
    })) return 'a theme is wrong';
    return rooms.every(function (c) { return known.indexOf(doc.places[c]) >= 0; }) ? '' : 'a place has a theme there is not';
  }
  function useThemes(doc) {
    THEMES.length = 0;
    START_THEMES.concat(Object.keys(doc.themes).filter(function (k) { return START_THEMES.indexOf(k) < 0; })).forEach(function (k) { THEMES.push(k); });
    GOODS.forEach(function (row, i) {
      if (!START_GOODS[i]) return;
      row.themes = THEMES.filter(function (k) { return doc.themes[k] ? doc.themes[k].goods.indexOf(row.desc) >= 0 : START_GOODS[i].indexOf(k) >= 0; });
    });
  }
  if (!tunedWrong) {
    tunedWrong = themesWrong(tuned);
    if (tunedWrong) { active = false; console.log('[dungeon] rewards unavailable: what staff set for the themes could not be used (' + tunedFile + '): ' + tunedWrong); }
    else useThemes(tuned);
  }
  /* Every room with a tier, once: a tier's copy goes with the room it copies. */
  function lootRooms() {
    var seen = {};
    Object.keys(CELLS).concat(Object.keys(TIER_ROOMS)).forEach(function (c) { if (!COPY_OF[c] && tierOf(c)) seen[c] = true; });
    return Object.keys(seen).map(function (c) { return { cell: c, tier: tierOf(c), theme: themeOf(c) }; });
  }
  /* What is set now, for the page. */
  function tuning() {
    var tiers = {};
    Object.keys(PILES).forEach(function (t) {
      tiers[t] = Object.assign(tierNow(t), { gear: PILES[t].end.gear, tomes: RANK_WEIGHT[t].length > 0, changed: !!tuned.tiers[t] });
    });
    return { tiers: tiers, wrong: tunedWrong, rooms: lootRooms(),
      goods: GOODS.filter(function (row, i) { return !!START_GOODS[i]; }).map(function (row) { return { desc: row.desc, name: row.name, tier: row.tier, gear: row.kind === 'gear' }; }),
      common: GOODS.filter(function (row, i) { return !START_GOODS[i]; }).map(function (row) { return row.name; }),
      themes: THEMES.map(function (k) {
        return { key: k, name: (tuned.themes[k] && tuned.themes[k].name) || THEME_NAMES[k], added: START_THEMES.indexOf(k) < 0, changed: !!tuned.themes[k],
          goods: GOODS.filter(function (row, i) { return START_GOODS[i] && row.themes.indexOf(k) >= 0; }).map(function (row) { return row.desc; }) };
      }) };
  }
  /* change(doc) alters a copy, or answers why not. It is written first and used after, so what is used is always what is kept. */
  function tune(change) {
    if (tunedWrong) return 'What was set before could not be read. The server log says why.';
    var next = copyOf(tuned), why = change(next) || '';
    Object.keys(next.tiers).forEach(function (t) { why = why || (START_TIERS[t] ? tierWrong(t, next.tiers[t]) : 'There is no such tier.'); });
    why = why || themesWrong(next);
    if (why) return why;
    Object.keys(next.tiers).forEach(function (t) {
      KINDS.forEach(function (k) { next.most.chest = Math.max(next.most.chest, next.tiers[t][k].gold[1]); });
      next.most.body = Math.max(next.most.body, next.tiers[t].urn.gold[1]);
    });
    try { mp.writeFileWhole(tunedFile, JSON.stringify(next)); } catch (e) {
      console.log('[dungeon] what staff set could not be written: ' + e);
      return 'It could not be written, so nothing changed.';
    }
    tuned = next;
    Object.keys(START_TIERS).forEach(function (t) { useTier(t, tuned.tiers[t] || START_TIERS[t]); });
    useThemes(tuned);
    return '';
  }

  function exclusiveFor(tier) {
    var out = [];
    for (var i = 0; i < EXCLUSIVE.length; i++) {
      if (EXCLUSIVE[i].tier <= tier) out.push(EXCLUSIVE[i]);
    }
    return out;
  }

  function tomesFor(tier) {
    var ranks = ranksFor(tier);
    var out = [];
    for (var i = 0; i < ranks.length; i++) {
      var list = TOMES[ranks[i]] || [];
      for (var j = 0; j < list.length; j++) {
        out.push({ desc: list[j].desc, name: list[j].name, rank: ranks[i] });
      }
    }
    return out;
  }

  function mergeItems(items) {
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var hit = null;
      for (var j = 0; j < out.length; j++) {
        if (out[j].desc === it.desc) { hit = out[j]; break; }
      }
      if (hit) { hit.count += it.count; }
      else {
        out.push({
          desc: it.desc, name: it.name, plural: it.plural || it.name,
          count: it.count, exclusive: !!it.exclusive, rank: it.rank || ''
        });
      }
    }
    return out;
  }

  /*
    The end chest's special loot (rollPile): the place has to be at least
    tier 3 for a tome, and a burial piece comes when its rolls give neither.
    A tier 5 end chest rolls the burial piece a second time.
  */
  function addTome(items, tier, rng) {
    var rank = pickWeighted(RANK_WEIGHT[tier].map(function (row) {
      return { weight: row[1], rank: row[0] };
    }), rng);
    if (!rank) return false;
    var books = TOMES[rank.rank] || [];
    if (!books.length) return false;
    var book = books[Math.floor(rng() * books.length)];
    items.push({
      desc: book.desc, name: book.name, plural: book.name,
      count: 1, exclusive: false, rank: rank.rank
    });
    return true;
  }

  /*
    THE OLD PLANS. Patrick, 27 Dec 2026, A on his report page: one tier 4 end
    chest in five and every tier 5 one holds a plan for a piece nobody can make
    without it, so a group wants a crafter along, or somebody to sell it to.
    game/data/dungeon-plans.json holds the pieces and the chances. The plan is
    an input of its piece's recipe (scripts/mods/content_records/
    dungeon_plans.py), so the craft that makes the piece uses it up, and the
    bench asks for the trade and the rank as it does for every recipe. A plan
    of the place's own kind comes twice as often as one of every kind.
  */
  var PLAN_DOC = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-plans.json']
    ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-plans.json']))
    : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-plans.json'), 'utf8').replace(/^\uFEFF/, ''));
  function plansFor(theme) {
    return PLAN_DOC.pieces.filter(function (p) { return inTheme(p, theme); }).map(function (p) {
      return { desc: p.plan, name: 'old plan for ' + (/ (Armor|Clothes)$/.test(p.name) ? p.name : article(p.name)), weight: p.themes ? 2 : 1 };
    });
  }
  function addPlan(items, tier, rng, theme) {
    if (!(rng() < (PLAN_DOC.chances[tier] || 0))) return false;
    var plan = pickWeighted(plansFor(theme), rng);
    if (!plan) return false;
    items.push({ desc: plan.desc, name: plan.name, plural: plan.name.replace('plan', 'plans'), count: 1, exclusive: false });
    return true;
  }

  function addExclusive(items, tier, rng) {
    var excl = pickWeighted(exclusiveFor(tier), rng);
    if (!excl) return false;
    items.push({
      desc: excl.desc, name: excl.name, plural: excl.name,
      count: excl.count || 1, exclusive: true
    });
    return true;
  }

  // What an urn holds: alchemy ingredients, mostly bone meal (the weights).
  var URN_WEIGHT = {
    'bone meal': 20, 'salt pile': 2, 'imp stool': 1, 'deathbell': 1, 'nightshade': 1, 'garlic': 1,
    'lavender': 1, 'blue mountain flower': 1, 'red mountain flower': 1, 'purple mountain flower': 1,
    'swamp fungal pod': 1, 'glowing mushroom': 1
  };
  // The end chest's gear, by quality: low is an iron weapon or light armour,
  // medium adds steel and leather.
  var LOW_GEAR = ['iron sword', 'iron war axe', 'iron dagger', 'iron greatsword', 'iron mace', 'hunting bow',
    'hide armor', 'hide helmet', 'hide boots', 'hide bracers', 'fur armor', 'fur boots', 'fur bracers', 'fur helmet'];
  var MEDIUM_GEAR = LOW_GEAR.concat(['steel sword', 'steel war axe', 'steel dagger', 'steel helmet', 'steel armor',
    'steel shield', 'leather armor', 'leather helmet']);
  // High, at tier 5: the better metals, from orcish to glass and ebony.
  var HIGH_GEAR = ['steel sword', 'steel war axe', 'steel armor', 'orcish sword', 'dwarven sword', 'elven sword',
    'glass sword', 'ebony sword', 'glass armor', 'ebony armor'];
  function gearNamed(names) {
    return names.map(function (name) {
      for (var i = 0; i < GOODS.length; i++) {
        if (GOODS[i].kind === 'gear' && GOODS[i].name === name) return GOODS[i];
      }
      throw new Error('the end chest gear ' + name + ' is not a dungeon good');
    });
  }
  var END_GEAR = { low: gearNamed(LOW_GEAR), medium: gearNamed(MEDIUM_GEAR), high: gearNamed(HIGH_GEAR) };
  // #9580: the two marked end chests share a plain chest base. Match
  // their references, never every small Dwarven chest in the room.
  var BRONZE_REWARDS = {
    'c76c9:skyrim.esm': { gold: [4, 8], weapons: gearNamed(['iron sword', 'iron war axe', 'iron dagger', 'iron greatsword', 'iron mace']) },
    '2a4126:thornswood-content.esp': { gold: [10, 20], weapons: gearNamed(['iron sword', 'iron war axe', 'iron dagger', 'iron greatsword', 'iron mace', 'steel sword', 'steel war axe', 'steel dagger']) }
  };
  function rollBronzeReward(tier, reward, rng) {
    var weapon = reward.weapons[Math.floor(rng() * reward.weapons.length)];
    return { tier: tier, gold: between(reward.gold, rng),
      items: [{ desc: weapon.desc, name: weapon.name, plural: weapon.plural, count: 1, exclusive: false }] };
  }
  // What only a place's own list gives (A PLACE WITH PILES OF ITS OWN).
  var PLACE_GOODS = [
    { desc: 'af5fd:Skyrim.esm', name: 'skull', plural: 'skulls' },
    { desc: '1b3a2:Skyrim.esm', name: 'studded armor', plural: 'studded armor' },
    { desc: '1b3a3:Skyrim.esm', name: 'scaled armor', plural: 'scaled armor' },
    { desc: '1b39f:Skyrim.esm', name: 'scaled boots', plural: 'scaled boots' },
    { desc: '1b3a0:Skyrim.esm', name: 'scaled bracers', plural: 'scaled bracers' },
    { desc: '1b3a1:Skyrim.esm', name: 'scaled helmet', plural: 'scaled helmets' },
    { desc: '1cd97:Dragonborn.esm', name: 'nordic carved armor', plural: 'nordic carved armor' },
    { desc: '1cd96:Dragonborn.esm', name: 'nordic carved boots', plural: 'nordic carved boots' },
    { desc: '1cd98:Dragonborn.esm', name: 'nordic carved gauntlets', plural: 'nordic carved gauntlets' },
    { desc: 'c1aacf:Thornswood-Content.esp', name: 'deserters\' ledger', plural: 'deserters\' ledgers' },
    { desc: '10aa19:Skyrim.esm', name: 'silver sword', plural: 'silver swords' },
    { desc: '10c6fb:Skyrim.esm', name: 'silver greatsword', plural: 'silver greatswords' },
    { desc: '3ad74:Skyrim.esm', name: 'wolf pelt', plural: 'wolf pelts' },
    { desc: 'db5d2:Skyrim.esm', name: 'leather', plural: 'leather' },
    // off names the body a part comes from, which is who gathers it (Build-ItemSources.js).
    { desc: 'fe6a9:Skyrim.esm', name: 'werewolf pelt', plural: 'werewolf pelts', off: 'a werewolf' },
    { desc: '63b5f:Skyrim.esm', name: 'spriggan sap', plural: 'spriggan sap', off: 'a spriggan' },
    // The Forsworn's own, which only a world event gives back (#9581).
    { desc: 'cee9b:Skyrim.esm', name: 'Forsworn bow', plural: 'Forsworn bows' },
    { desc: 'fa2c1:Skyrim.esm', name: 'Forsworn staff', plural: 'Forsworn staffs' },
    { desc: 'ae087:Skyrim.esm', name: 'Briarheart Geis', plural: 'Briarheart Geises' },
    { desc: 'a4dce:Skyrim.esm', name: 'Bloodthorn', plural: 'Bloodthorns' },
    { desc: 'b3dfa:Skyrim.esm', name: 'Eye of Melka', plural: 'Eyes of Melka' },
    { desc: 'eafd0:Skyrim.esm', name: 'armor of the Old Gods', plural: 'armor of the Old Gods' },
    { desc: 'eafd1:Skyrim.esm', name: 'helmet of the Old Gods', plural: 'helmets of the Old Gods' },
    { desc: 'eafd2:Skyrim.esm', name: 'gauntlets of the Old Gods', plural: 'gauntlets of the Old Gods' },
    { desc: 'eafd3:Skyrim.esm', name: 'boots of the Old Gods', plural: 'boots of the Old Gods' },
    // What the dead, the vampires and the Dawnguard left in Falkreath, which only a world event gives (#10494).
    { desc: 'cc848:Skyrim.esm', name: 'Amulet of Arkay', plural: 'Amulets of Arkay' },
    { desc: 'cf839:Skyrim.esm', name: 'Ebony Armor of Extreme Health', plural: 'suits of Ebony Armor of Extreme Health' },
    { desc: 'fe2eb:Skyrim.esm', name: 'Ebony Armor of Regeneration', plural: 'suits of Ebony Armor of Regeneration' },
    { desc: '1d9fa:Skyrim.esm', name: 'Ebony War Axe of Winter', plural: 'Ebony War Axes of Winter' },
    { desc: '1d728:Skyrim.esm', name: 'Ebony Sword of Winter', plural: 'Ebony Swords of Winter' },
    { desc: '1d8c0:Skyrim.esm', name: 'Ebony War Axe of the Vampire', plural: 'Ebony War Axes of the Vampire' },
    { desc: '28dc6:Skyrim.esm', name: 'Daedric Mace of Devouring', plural: 'Daedric Maces of Devouring' },
    { desc: '1d8aa:Skyrim.esm', name: 'Holy Ebony Sword', plural: 'Holy Ebony Swords' },
    { desc: '1db71:Skyrim.esm', name: 'Holy Ebony War Axe', plural: 'Holy Ebony War Axes' },
    { desc: '101742:Skyrim.esm', name: 'Robes of Peerless Conjuration', plural: 'sets of Robes of Peerless Conjuration' },
    { desc: '82a:MoreCraftableEquipment.esp', name: 'Hooded Necromancer Robes', plural: 'sets of Hooded Necromancer Robes' },
    { desc: 'c891d:Skyrim.esm', name: 'Necromancer\'s Amulet', plural: 'Necromancer\'s Amulets' },
    { desc: '29b7c:Skyrim.esm', name: 'Staff of Dread Zombies', plural: 'Staves of Dread Zombies' },
    { desc: '29b7a:Skyrim.esm', name: 'Staff of Greater Reanimation', plural: 'Staves of Greater Reanimation' },
    { desc: '1668c:Dawnguard.esm', name: 'Dawnguard Rune Axe', plural: 'Dawnguard Rune Axes' },
    { desc: '11bad:Dawnguard.esm', name: 'Dawnguard Rune Hammer', plural: 'Dawnguard Rune Hammers' },
    { desc: '98ceb9:Thornswood-Content.esp', name: 'Dawnguard Heavy Armor of Peerless Health', plural: 'suits of Dawnguard Heavy Armor of Peerless Health' },
    { desc: '9ad7f1:Thornswood-Content.esp', name: 'Dawnguard Armor of Peerless Stamina', plural: 'suits of Dawnguard Armor of Peerless Stamina' }
  ];
  function goodNamed(name) {
    var lists = [GOODS, PLACE_GOODS, EXCLUSIVE].concat(Object.keys(TOMES).map(function (rank) { return TOMES[rank]; }));
    for (var l = 0; l < lists.length; l++) {
      for (var i = 0; i < lists[l].length; i++) {
        var row = lists[l][i];
        if (row.name === name) return { desc: row.desc, name: row.name, plural: row.plural || row.name, count: row.count || 1, exclusive: lists[l] === EXCLUSIVE };
      }
    }
    throw new Error('the dungeon loot table names ' + name + ', which is no dungeon good');
  }
  function namePiles(own) {
      if (own.gear) own.gear = own.gear.map(function (list) { return list.map(goodNamed); });
      if (own.body) own.body.of = own.body.of.map(goodNamed);
      if (own.common) own.common = own.common.map(goodNamed);
      if (own.chances) own.chances = own.chances.map(function (row) {
        return { chance: row[0], of: row[1].map(function (name) { return name === 'spell tome' ? { tome: true } : goodNamed(name); }) };
      });
      Object.keys(own.bodies || {}).forEach(function (kind) { own.bodies[kind] = own.bodies[kind].map(goodNamed); });
  }
  TIER_PLACES.forEach(function (place) {
    Object.keys(place.loot || {}).forEach(function (t) { namePiles(place.loot[t]); });
  });
  Object.keys(EVENT_LOOT).forEach(function (id) { namePiles(EVENT_LOOT[id]); });
  Object.keys(EVENT_CHESTS).forEach(function (key) { namePiles(EVENT_CHESTS[key]); });
  function urnPile(tier) {
    return GOODS.filter(function (row) {
      return row.kind !== 'gear' && row.tier <= tier && Object.prototype.hasOwnProperty.call(URN_WEIGHT, row.name);
    }).map(function (row) {
      return { desc: row.desc, name: row.name, plural: row.plural, count: row.count, weight: URN_WEIGHT[row.name] };
    });
  }
  function smallPile(tier, theme) {
    return goodsFor(tier, theme).filter(function (row) { return row.kind !== 'gear'; });
  }
  /* Which pile a container pays: the end chest, an urn, or a chest. */
  function pileKind(name, boss) {
    if (boss) return 'end';
    return /urn/i.test(String(name || '').replace(NOT_LOOT, '')) ? 'urn' : 'chest';
  }
  function between(span, rng) { return span[0] + Math.floor(rng() * (span[1] - span[0] + 1)); }
  function oneOf(list, rng) { return copyOf(list[Math.floor(rng() * list.length)]); }
  function rollPile(tier, kind, rng, theme, own) {
    tier = clampTier(tier);
    if (typeof rng !== 'function') rng = Math.random;
    var table = PILES[tier] && PILES[tier][kind];
    if (!table) return null;
    var gold = between(own && own[kind] || table.gold, rng);
    var items = [];
    var pool = kind === 'urn' ? urnPile(tier) : smallPile(tier, theme);
    var n = between(own && own.things && own.things[kind] || table.items, rng);
    for (var k = 0; k < n; k++) {
      var good = kind !== 'urn' && own && own.common && rng() < 0.5 ? oneOf(own.common, rng) : pickWeighted(pool, rng);
      if (good) items.push({ desc: good.desc, name: good.name, plural: good.plural, count: good.count, exclusive: false });
    }
    if (kind === 'end' && own && own.gear) {
      own.gear.forEach(function (list) { items.push(oneOf(list, rng)); });
      (own.chances || []).forEach(function (row) {
        if (rng() >= row.chance) return;
        var rare = oneOf(row.of, rng);
        if (rare.tome) addTome(items, tier, rng); else items.push(rare);
      });
    } else if (table.gear) {
      var gear = END_GEAR[table.gear];
      var piece = gear[Math.floor(rng() * gear.length)];
      items.push({ desc: piece.desc, name: piece.name, plural: piece.plural, count: 1, exclusive: false });
    }
    // The end chest alone rolls for a tome and a burial piece (#8613), and
    // holds one of them for certain (#510), and at tiers 4 and 5 an old plan
    // (addPlan). An urn and an ordinary chest hold
    // only what their pile above gives.
    if (kind === 'end' && !(own && own.gear)) {
      var tome = rng() < TOME_CHANCE[tier] ? addTome(items, tier, rng) : false;
      var burial = rng() < EXCL_CHANCE[tier] ? addExclusive(items, tier, rng) : false;
      if (tier === TOP_TIER && rng() < EXCL_CHANCE[tier]) burial = addExclusive(items, tier, rng) || burial;
      if (!tome && !burial) addExclusive(items, tier, rng);
      addPlan(items, tier, rng, theme);
    }
    return { tier: tier, gold: gold, items: mergeItems(items) };
  }

  /* What an omen adds to an end chest: more gold, never past the most a chest may hold, and more things of its tier. */
  function sweeten(rolled, by, rng, theme) {
    rolled.gold = Math.min(MOST_GOLD, Math.round(rolled.gold * by.chestGold));
    var pool = smallPile(rolled.tier, theme);
    for (var n = 0; n < by.chestThings; n++) {
      var good = pickWeighted(pool, rng);
      if (good) rolled.items.push({ desc: good.desc, name: good.name, plural: good.plural, count: good.count, exclusive: false });
    }
    rolled.items = mergeItems(rolled.items);
  }

  // A good that is its own plural (bone meal, iron ore, black robes) is
  // "some", not "a": "You take some bone meal off the body." A tome or a
  // burial piece is one named thing, so it is never "some".
  function article(label, plural) {
    if (/^[0-9]/.test(label)) return label;
    if (plural && plural === label) return 'some ' + label;
    return (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label;
  }

  function heldLine(rolled, container = 'chest') {
    var bits = [];
    if (rolled.gold) bits.push(rolled.gold + ' gold');
    var items = rolled.items || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.count > 1) bits.push(it.count + ' ' + (it.plural || it.name));
      else if (it.say) bits.push(it.say);
      else bits.push(article(it.name, it.exclusive || it.rank ? '' : it.plural));
    }
    if (!bits.length) return '';
    var body = bits.length === 1
      ? bits[0]
      : bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1];
    return 'The ' + container + ' held ' + body + '.';
  }

  function edidOf(baseId) {
    var found = null;
    try { found = mp.lookupEspmRecordById(baseId); } catch (e) { return ''; }
    var fields = (found && found.record && found.record.fields) || [];
    for (var i = 0; i < fields.length; i++) {
      if (String(fields[i].type) !== 'EDID') continue;
      var bytes = fields[i].data || [];
      var text = '';
      for (var b = 0; b < bytes.length; b++) {
        if (!bytes[b]) break;
        text += String.fromCharCode(bytes[b]);
      }
      return text;
    }
    return '';
  }

  function isLootContainer(name) {
    if (!name) return false;
    if (SKIP_WORD.test(name.replace(NOT_SKIP, ''))) return false;
    return LOOT_WORD.test(name.replace(NOT_LOOT, ''));
  }

  /*
    FOUND GEAR IS WORN IN THE EASY PLACES. Patrick's answer C on
    q-dun-found-gear-worn, 27 Dec 2026: worn at tiers 1 to 3, as new at 4 and
    5, so the hard dungeons feel like treasure and the easy ones like
    scavenging, and a trip to an easy one brings a smith work. A weapon, a
    piece of armour or of clothing from a chest, a body or a roadside
    container there gets one condition between these two, kept with the roll
    (cond) and written on its name as durability.ts writes every condition.
    Whether a thing carries one is that block's word (pieceKind): arrows,
    jewellery and gems do not. A one-of-a-kind thing is always whole.
  */
  var WORN_TIERS = 3, WORN_GEAR = [30, 60];
  function aged(rolled, tier, rng) {
    var wear = g.__thornswoodDurability;
    if (!rolled || !wear || !(tier <= WORN_TIERS)) return rolled;
    rolled.items.forEach(function (it) {
      if (!it.unique && wear.pieceKind(idOf(it.desc))) it.cond = between(WORN_GEAR, rng);
    });
    return rolled;
  }
  function condWord(it) { return it.cond ? ' (' + it.cond + '%)' : ''; }

  function give(actorId, rolled) {
    var goods=[];
    if(rolled.gold>0) goods.push({item:GOLD_DESC,count:rolled.gold});
    for(var item of rolled.items) {
      if(item && item.count>0) goods.push({item:item.desc,count:item.count,cond:item.cond});
    }
    if(!goods.length) return true;
    try {return addItemsAtomic(actorId,goods);} catch(error) {
      console.log('[dungeon] reserved reward inventory write failed: '+error);return false;
    }
  }

  /* The tier 1 runs (#8103, TIER1_RUNS above). */
  function runsKey(actorId) { return 'runs:' + (Number(actorId) >>> 0).toString(16); }
  function runsOf(actorId) {
    var rec = ledger && ledger.entries[runsKey(actorId)];
    return rec && rec.kind === 'runs' && Array.isArray(rec.runs) ? rec.runs : [];
  }
  /* One name for a place of joined rooms: the first of its cells. */
  function placeKey(cell) {
    var c = String(cell || '').toLowerCase();
    var entry = g.__thornswoodDungeonEntry;
    try {
      if (entry && typeof entry.placeOf === 'function') {
        var cells = Object.keys(entry.placeOf(c) || {}).sort();
        if (cells.length) return cells[0];
      }
    } catch (e) { /* the room on its own is its place */ }
    return c;
  }
  /*
    'same' while a run in this place is still going, 'new' when one may
    start, 'spent' when the character has used them all. A run lasts until
    its place rests (opened below).
  */
  function runFor(actorId, place, managedId) {
    var runs = runsOf(actorId);
    for (var i = 0; i < runs.length; i++) {
      if (managedId ? runs[i].managed === managedId : runs[i].place === place && !runs[i].managed && !runs[i].over) {
        return { kind: 'same', at: i, runs: runs };
      }
    }
    return { kind: runs.length >= TIER1_RUNS ? 'spent' : 'new', at: -1, runs: runs };
  }
  /* A run that starts, put into next.entries with the take that starts it. */
  function startRun(next, actorId, place, run, now) {
    next.entries[runsKey(actorId)] = { kind: 'runs', actor: Number(actorId) >>> 0,
      runs: run.runs.concat([{ place: place, at: now, over: false }]) };
  }
  function canEnterManaged(actor,cell,runId) {
    if(!active||!ledger||!actor)return false;
    var runs=runsOf(actor);
    return runs.some(r=>runId&&r.managed===runId)||runs.length<TIER1_RUNS;
  }
  function reserveManaged(actors,cell,runId){
    if(!active||!ledger||typeof runId!=='string'||!runId||runId.length>80||!actors.length||!actors.every(actor=>canEnterManaged(actor,cell,runId)))return false;
    var next=JSON.parse(JSON.stringify(ledger)),now=Date.now(),place=placeKey(cell), changed=false;
    Array.from(new Set(actors)).forEach(function(actor){
      var runs=runsOf(actor);
      if(runs.some(r=>r.managed===runId))return;
      next.entries[runsKey(actor)]={kind:'runs',actor:Number(actor)>>>0,runs:runs.concat([{place:place,at:now,over:false,managed:runId}])};
      changed=true;
    });
    if(!changed)return true;
    try{storage.save(next);ledger=next;return true;}catch(error){console.log('[dungeon] managed reservation failed: '+error);return false;}
  }
  var SPENT_LINE = 'You have used your three tier 1 runs, so tier 1 pays you nothing now. Tier 2 places are next.';
  /* What the door panel says about runs, for a tier 1 place. */
  function runsLine(actorId, cell) {
    if (!active || !ledger || !actorId) return '';
    var run = runFor(actorId, placeKey(cell));
    if (run.kind === 'spent') return 'You have used your three tier 1 runs. Its chests and bodies pay you nothing now.';
    if (run.kind === 'same') {
      return 'Your run here goes on until this dungeon rests. ' + (TIER1_RUNS - run.runs.length) + ' of ' + TIER1_RUNS + ' tier 1 runs left after it.';
    }
    var left = TIER1_RUNS - run.runs.length;
    return 'You have ' + left + ' of ' + TIER1_RUNS + ' tier 1 runs left. A run starts at the first chest that pays you here.';
  }

  /*
    THE END CHEST WAITS FOR THE BOSS (#8105). Patrick, 6 Dec 2026, tier 2:
    "chest will not open without defeating the medium-level boss", so nobody
    runs past everything for the loot; how they beat the place is theirs.
    The end chest is the boss chest (BOSS_WORD), and its boss is any actor
    the catalogue marks as the boss of the chest's own room (flag 4 of a
    keep row, from Skyrim's Boss location ref type): in every place with a
    pick of tiers the boss and its chest share a room (measured over the
    masters on 7 Dec), and a tier copy carries its original's marks. A boss
    the world does not hold now (switched off) is no guard. One the server
    cannot read is taken as standing, so a fault keeps the chest shut rather
    than open. The boss and its chest both come back when the place opens
    again, so each opening beats it again.
  */
  var END_CHEST_SHUT = 'This is the end chest, and it stays shut until the boss of this room is beaten.';
  var bossRooms = null;
  function bossesIn(cell) {
    var camps = campsHere();
    if (camps && camps.has(cell)) return camps.bossesOf(cell);
    if (!bossRooms) {
      bossRooms = {};
      var keep = populationKeep();
      for (var i = 0; i < keep.length; i++) {
        var row = keep[i];
        if (!row || !row[0] || !((Number(row[11]) || 0) & 4)) continue;
        var room = String(row[2] || '').toLowerCase();
        (bossRooms[room] = bossRooms[room] || []).push(String(row[0]));
      }
    }
    return bossRooms[String(cell || '').toLowerCase()] || [];
  }
  function bossStanding(cell) {
    var bosses = bossesIn(cell);
    for (var i = 0; i < bosses.length; i++) {
      var id = 0, state = null;
      try { id = idOf(bosses[i]); } catch (e) { id = 0; }
      if (!id) continue;
      try { state = mp.getNpcAIState(id); } catch (e2) { state = null; }
      if (!state) return true;
      if (state.isDisabled) continue;
      if (!state.isDead) return true;
    }
    // The second boss of an omen (dungeon-omens.ts) guards it too.
    var omens = g.__thornswoodDungeonOmens;
    return !!(omens && omens.bossStanding(cell));
  }

  /*
  /* The place a tiered room belongs to (dungeon-tiers.json), by name, or ''. */
  function placeNameOf(cell) {
    var key = String(cell || '').toLowerCase();
    for (var i = 0; i < TIER_PLACES.length; i++) {
      var place = TIER_PLACES[i];
      var rooms = place.cells.slice();
      Object.keys(place.copies || {}).forEach(function (t) {
        var cells = place.copies[t].cells;
        Object.keys(cells).forEach(function (c) { rooms.push(cells[c]); });
        rooms = rooms.concat(Object.keys(place.copies[t].shared || {}));
      });
      for (var j = 0; j < rooms.length; j++) {
        if (String(rooms[j]).toLowerCase() === key) return place.name;
      }
    }
    return '';
  }
  /* Who took a one-of-a-kind item, or null while it has not been made (#8114). */
  function uniqueKey(desc) { return 'unique:' + String(desc).toLowerCase(); }
  function uniqueHolder(desc) {
    var rec = ledger && ledger.entries[uniqueKey(desc)];
    return rec && rec.kind === 'unique' && !rec.home ? rec : null;
  }
  /* The one-of-a-kind item this end chest holds now: its place and tier match, and it is nowhere in the world. */
  function uniqueFor(cell, tier) {
    var name = placeNameOf(cell);
    if (!name) return null;
    for (var i = 0; i < UNIQUES.length; i++) {
      var row = UNIQUES[i];
      if (row.place === name && row.tier === tier && !uniqueHolder(row.desc)) return row;
    }
    return null;
  }

  /* Whether the thing lies in the end chest yet: a Legend's does once its boss is down, or without a marked boss once it is cleared. */
  function uniqueReady(cell) {
    var legends = g.__thornswoodLegends;
    if (!legends || !legends.placeOfRoom || !legends.placeOfRoom(cell)) return true;
    return bossesIn(cell).length > 0 || legends.clearedAt(cell) > 0;
  }
  var NOT_YET = 'Something else is wedged in the bottom of this chest. It will not come free while anything here still fights.';
  function uniqueItem(row) {
    return { desc: row.desc, name: row.name, plural: row.name, count: 1, exclusive: false, rank: '', unique: true, say: row.say };
  }
  /* The record of one that lies in its chest. Somebody it was taken home from still has to be told. */
  function madeRecord(entries, desc, now, cell) {
    var before = entries[uniqueKey(desc)], rec = { kind: 'unique', actor: 0, at: now, place: String(cell).toLowerCase() };
    if (before && before.was) rec.was = before.was;
    return rec;
  }

  /*
    WHO CARRIES ONE, AND WHEN IT GOES HOME (UNIQUES above). Once an hour the
    packs of the people here are looked through for the few things that are
    out in the world, and again as somebody leaves (wentOut); a trade says it
    itself (traded). So the ledger knows who had it last and when they were
    last here with it. Nothing is read while none is out.
  */
  var CARRY_LOOK_MS = 60 * 60 * 1000;
  var nextCarryLook = 0;
  function packOf(actorId) {
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return null; }
    return inv && Array.isArray(inv.entries) ? inv.entries : null;
  }
  function packHas(actorId, desc) {
    var id = idOf(desc), pack = packOf(actorId);
    return !!pack && !!id && pack.some(function (e) { return e && e.baseId === id && e.count > 0; });
  }
  function outNow() { return UNIQUES.filter(function (row) { var h = uniqueHolder(row.desc); return h && h.actor > 0; }); }
  /* Writes down who of these carries what. True when next changed. */
  function noteCarried(next, ids, now) {
    var changed = false;
    outNow().forEach(function (row) {
      var rec = next.entries[uniqueKey(row.desc)];
      ids.forEach(function (id) {
        id = Number(id) >>> 0;
        if (packHas(id, row.desc)) { rec.actor = id; rec.seen = now; rec.carried = true; changed = true; }
        else if (rec.actor === id && rec.carried !== false) { rec.carried = false; changed = true; }
      });
    });
    return changed;
  }
  function saveUniques(next, what) {
    try { storage.save(next); } catch (error) { console.log('[dungeon] ' + what + ' could not be kept: ' + error); return false; }
    ledger = next;
    return true;
  }
  function wentOut(actorId) {
    if (!active || !ledger || !outNow().length) return;
    var next = JSON.parse(JSON.stringify(ledger));
    if (noteCarried(next, [actorId], Date.now())) saveUniques(next, 'who left with a one-of-a-kind item');
  }
  /* Out of the pack of somebody who stayed away, and into its place's end chest. */
  function goHome(row, now) {
    var rec = ledger.entries[uniqueKey(row.desc)], who = rec.actor, before = packOf(who), id = idOf(row.desc);
    if (!packHas(who, row.desc)) return;
    var next = JSON.parse(JSON.stringify(ledger));
    next.entries[uniqueKey(row.desc)] = { kind: 'unique', actor: 0, at: now, place: rec.place, home: true, news: true, was: who };
    // The pack first: written the other way round, a refused pack would leave two in the world.
    try { mp.set(who, 'inventory', { entries: before.filter(function (e) { return e.baseId !== id; }) }); }
    catch (e) { console.log('[dungeon] ' + row.name + ' would not leave the pack of ' + who.toString(16) + ': ' + e); return; }
    if (!saveUniques(next, row.name + ' going home')) {
      try { mp.set(who, 'inventory', { entries: before }); }
      catch (e2) { console.log('[dungeon] and ' + row.name + ' could not be put back in the pack of ' + who.toString(16) + ': ' + e2); }
      return;
    }
    console.log('[dungeon] ' + row.name + ' went home to ' + row.place + ': ' + who.toString(16) + ' has been away for ' + Math.floor((now - rec.seen) / 86400000) + ' days');
  }
  /* Called with the people here each second (dungeons.ts). */
  function uniquesTick(here, now) {
    if (!active || !ledger) return;
    UNIQUES.forEach(function (row) {
      var key = uniqueKey(row.desc), rec = ledger.entries[key];
      if (!rec) return;
      var back = rec.was && here.indexOf(rec.was) >= 0;
      if (!rec.news && !back) return;
      var next = JSON.parse(JSON.stringify(ledger));
      delete next.entries[key].news;
      if (back) delete next.entries[key].was;
      if (!saveUniques(next, 'word of ' + row.name)) return;
      if (back) say(rec.was, 'You were away for a long time. ' + row.name + ' is no longer in your pack: it is lost again, and lies where it was first found.');
      var legends = g.__thornswoodLegends;
      if (rec.news && legends && legends.note) legends.note({ what: 'lost', item: row.name, place: row.place });
    });
    if (now < nextCarryLook) return;
    nextCarryLook = now + CARRY_LOOK_MS;
    if (!outNow().length) return;
    var next = JSON.parse(JSON.stringify(ledger));
    if (noteCarried(next, here, now)) saveUniques(next, 'who carries a one-of-a-kind item');
    outNow().forEach(function (row) {
      var rec = uniqueHolder(row.desc);
      if (here.indexOf(rec.actor) < 0 && now - rec.seen >= HOME_AFTER_MS) goHome(row, now);
    });
  }
  /* A trade went through (trade.ts, swap): from handed these forms to to. */
  function traded(from, to, forms) {
    if (!active || !ledger) return;
    outNow().forEach(function (row) {
      var id = idOf(row.desc);
      if (!forms.some(function (f) { return Number(f) === id; })) return;
      var next = JSON.parse(JSON.stringify(ledger)), rec = next.entries[uniqueKey(row.desc)];
      var legends = g.__thornswoodLegends, pid = 0;
      try { pid = Number(mp.get(to, 'profileId')) || 0; } catch (e) { pid = 0; }
      var home = !!(row.faction && !rec.returned && legends && legends.factionsOf(pid).indexOf(row.faction) >= 0);
      rec.actor = Number(to) >>> 0; rec.seen = Date.now(); rec.carried = true;
      if (home) rec.returned = true;
      if (!saveUniques(next, 'who was handed ' + row.name) || !home) return;
      var renown = legends.addRenown(from, RELIC_RENOWN);
      say(from, 'You brought ' + row.name + ' back to ' + legends.theFaction(row.faction) + '.' + (renown ? ' Your renown is ' + renown + '.' : ''));
      legends.note({ what: 'returned', item: row.name, place: row.place, faction: row.faction });
    });
  }

  /*
    WHAT IS IN IT IS A LIST TO TAKE FROM (#8989). Patrick, 13 Dec 2026, on a
    tester's ask from that day's playtest: a dungeon container or body shows
    the server's roll as a list to pick from, and what is left stays for the
    next person until the place rests. A press used to hand the whole pile
    into the pack. Now a chest rolls its pile the first time somebody opens
    it after its place opened, and keeps it in its reservation as what is
    left (left); a body's drop is rolled at death, as before, and kept the
    same way. The press sends the list on the owner-only property
    thornswoodLootView, drawn by game/ui/thornswood-loot.js, and the chest's
    press is refused, so Skyrim's own window does not open empty under it.

    Take and Take all come back as /loot take <row> <form> and /loot all.
    Each take is reserved in the ledger before the pack is written, as the
    whole pile was, and everybody with that list open is sent what is left.
    A chest with nothing left says so. A body keeps what is left until it
    stands back up (onStand).

    The tier 1 runs (#8103) are counted at the take, since a take is what
    pays: the first take from a chest starts a run and holds the clue
    (#8113).
  */
  var LOOT_PROPERTY = 'thornswoodLootView';
  var looking = g.__thornswoodLootLooking || {};
  g.__thornswoodLootLooking = looking;
  var lootShownAt = 0;
  try {
    mp.makeProperty(LOOT_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st) { return; }',
        '    if (st.thornswoodLootAt === v.at) { return; }',
        '    st.thornswoodLootAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    var src = "(function(){try{" +',
        '      "var d=" + body + ";" +',
        '      "if(window.thornswoodLoot&&window.thornswoodLoot.setData){window.thornswoodLoot.setData(d);}" +',
        '      "}catch(e){/* no panel on the page yet: the next send draws it */}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (eProp) { /* made by an earlier load. harmless. */ }

  /* What is left of a roll: gold and the items still there. An entry kept before the list has nothing left. */
  function leftOf(entry) {
    var l = entry && entry.left;
    var items = l && Array.isArray(l.items) ? l.items.filter(function (it) { return it && it.count > 0; }) : [];
    return { gold: l && l.gold > 0 ? l.gold : 0, items: items };
  }
  function isEmpty(left) { return !(left.gold > 0) && !left.items.length; }
  function upper(text) { text = String(text || ''); return text.charAt(0).toUpperCase() + text.slice(1); }
  /* The rows of the list: gold first, then each item, by where it is in left. */
  function rowsOf(left) {
    var rows = [];
    if (left.gold > 0) rows.push({ id: 'g', desc: GOLD_DESC, name: 'Gold', count: left.gold });
    for (var i = 0; i < left.items.length; i++) {
      var it = left.items[i];
      rows.push({ id: 'i' + i, desc: it.desc, name: upper(it.count > 1 ? (it.plural || it.name) : it.name) + condWord(it), count: it.count });
    }
    return rows;
  }
  function sendList(actorId, v) {
    var sentAt = Date.now();
    lootShownAt = sentAt > lootShownAt ? sentAt : lootShownAt + 1;
    v.at = lootShownAt;
    try { mp.set(actorId, LOOT_PROPERTY, v); } catch (e) {
      console.log('[dungeon] could not send the list to ' + Number(actorId).toString(16) + ': ' + String(e));
    }
  }
  function showList(actorId, look, left, note) {
    looking[actorId] = look;
    sendList(actorId, { open: true, title: look.title, rows: rowsOf(left), note: note || '' });
  }
  function closeList(actorId) {
    if (!looking[actorId]) return;
    delete looking[actorId];
    sendList(actorId, { open: false });
  }
  /* Everybody else looking at this roll is sent what is left of it. */
  function sendLeft(look, except) {
    var entry = ledger && ledger.entries[look.key];
    var left = leftOf(entry);
    Object.keys(looking).forEach(function (who) {
      var other = looking[who];
      if (Number(who) === except || !other || other.key !== look.key) return;
      if (!entry || entry.at !== other.at) { closeList(Number(who)); return; }
      showList(Number(who), other, left, isEmpty(left) ? 'Nothing is left in it.' : '');
    });
  }
  function tookLine(gold, items) {
    var bits = [];
    if (gold) bits.push(gold + ' gold');
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.count > 1) bits.push(it.count + ' ' + (it.plural || it.name) + condWord(it));
      else if (it.say) bits.push(it.say);
      else bits.push(article(it.name, it.exclusive || it.rank ? '' : it.plural) + condWord(it));
    }
    if (!bits.length) return '';
    return bits.length === 1 ? bits[0] : bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1];
  }

  /*
    A take from the list open for this person: 'all', 'g' (the gold) or
    'i<n>' (an item, with its form, so a row that changed under them is not
    taken in its place). Answers the line to say and whether the list closes.
  */
  function take(actorId, which, desc) {
    var look = looking[actorId];
    if (!look) return { line: 'Open it again to take from it.', close: true };
    if (!active || !ledger) { delete looking[actorId]; return { line: 'That is not running on this server.', close: true }; }
    try {
      if (!withinResourceReach(actorId, look.refrId)) { delete looking[actorId]; return { line: 'You are no longer beside it.', close: true }; }
    } catch (eReach) { delete looking[actorId]; return { line: 'You are no longer beside it.', close: true }; }
    var done = takeOut(actorId, look, which, desc);
    if (done.left) showList(actorId, look, done.left, done.note);
    else if (done.close) delete looking[actorId];
    return { line: done.line, close: done.close };
  }

  /*
    The take itself, from the list somebody has open or from a body a spell
    reaches (greed, below). It shows nobody's own list: it answers what is
    left to show in it (left, with a note), or that it closes.
  */
  function takeOut(actorId, look, which, desc) {
    var entry = ledger.entries[look.key];
    if (!entry || entry.at !== look.at) {
      return { line: 'What was in this ' + look.word + ' has changed. Open it again.', close: true };
    }
    var left = leftOf(entry);
    var gold = 0, items = [], gone = [];
    if (which === 'all') {
      gold = left.gold;
      items = left.items;
    } else if (which === 'g') {
      if (desc === GOLD_DESC && left.gold > 0) gold = left.gold;
    } else {
      var n = /^i([0-9]{1,3})$/.exec(String(which || ''));
      var it = n ? left.items[Number(n[1])] : null;
      if (it && String(it.desc) === String(desc)) items = [it];
    }
    if (!gold && !items.length) {
      return { line: '', close: false, left: left, note: isEmpty(left) ? 'Nothing is left in it.' : 'That is gone now.' };
    }
    var place = look.tier === 1 ? placeKey(look.cell) : '';
    var run = place ? runFor(actorId, place, look.managed) : null;
    // A built dungeon's run is made at its door (reserveManaged): one this
    // character has none of pays them nothing.
    if (run && (run.kind === 'spent' || look.managed && run.kind === 'new')) return { line: SPENT_LINE, close: true };
    var next = JSON.parse(JSON.stringify(ledger));
    var kept = next.entries[look.key];
    var keptLeft = leftOf(kept);
    // Whoever takes first from an end chest gets the clue that lies in it.
    var firstTake = look.title === 'End chest' && keptLeft.gold === kept.gold && keptLeft.items.length === kept.items.length;
    keptLeft.gold -= gold;
    items.forEach(function (it) {
      for (var i = 0; i < keptLeft.items.length; i++) {
        if (keptLeft.items[i].desc === it.desc && keptLeft.items[i].count === it.count) { gone.push(keptLeft.items.splice(i, 1)[0]); return; }
      }
    });
    kept.left = keptLeft;
    if (look.kind === 'body') {
      // A tier 1 body pays inside a run and does not start one (#8103).
      kept.taken = isEmpty(keptLeft);
    } else if (run && run.kind === 'new') startRun(next, actorId, place, run, Date.now());
    if (look.road && isEmpty(keptLeft)) {
      var roads = next.entries[roadsKey(actorId)] || (next.entries[roadsKey(actorId)] = { kind: 'roads', actor: Number(actorId) >>> 0, had: [] });
      roads.had.push(look.road);
      delete next.entries[look.key];
    }
    var unique = null;
    gone.forEach(function (it) {
      if (!it.unique) return;
      unique = it;
      var held = next.entries[uniqueKey(it.desc)];
      if (held && held.kind === 'unique') { held.actor = Number(actorId) >>> 0; held.seen = Date.now(); held.carried = true; }
    });
    // Reserve durably before touching inventory: an uncertain write is never replayed.
    try { storage.save(next); } catch (error) {
      console.log('[dungeon] take reservation failed: ' + error);
      return { line: 'That did not work. Tell staff with /helpme.', close: true };
    }
    ledger = next;
    var paid = give(actorId, { gold: gold, items: gone });
    sendLeft(look, actorId);
    if (!paid) return { line: 'That did not reach your pack. Tell staff with /helpme.', close: true };
    var line = 'You take ' + tookLine(gold, gone) + (look.kind === 'body' ? ' off the body.' : ' from the ' + look.from + '.');
    if (look.kind === 'chest' && run && run.kind === 'new') {
      // The chest that starts a tier 1 run holds a clue to a deeper place (#8113).
      var page = '';
      try { page = g.__thornswoodDungeonRumours ? g.__thornswoodDungeonRumours.clue(look.cell, run.runs.length + 1) : ''; } catch (e8) { page = ''; }
      if (page) line += ' ' + page;
    }
    if (firstTake) {
      // The end of a tier 3 or a tier 4 leads on to a deeper place.
      var onward = '';
      try { onward = g.__thornswoodDungeonRumours ? g.__thornswoodDungeonRumours.endClue(look.cell, look.tier, actorId) : ''; }
      catch (e10) { console.log('[dungeon] the end chest had no clue: ' + e10); }
      if (onward) line += ' ' + onward;
    }
    if (unique) {
      var row = UNIQUES.find(function (u) { return u.desc === unique.desc; }), legendsHere = g.__thornswoodLegends;
      line += ' There is only one ' + unique.name.replace(/^The /, '') + ' in the world.';
      if (row && row.faction && legendsHere && legendsHere.theFaction) {
        line += ' ' + upper(legendsHere.theFaction(row.faction)) + ' would honour whoever brings it to one of them.';
      }
    }
    try {
      console.log('[dungeon] ' + Number(actorId).toString(16) + ' took ' + gold + ' gold and ' + gone.length + ' item(s) from ' + look.key +
        (unique ? ', ' + unique.name + ' (' + unique.desc + ') among them' : ''));
    } catch (e9) { /* logging is not the pay */ }
    var after = leftOf(ledger.entries[look.key]);
    if (isEmpty(after)) return { line: line, close: true, gold: gold, items: gone };
    return { line: line, close: false, left: after, gold: gold, items: gone };
  }

  /* /loot take <row> <form>, /loot all and /loot close, sent by the list's buttons; nobody types them. */
  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    if (what === 'close') { delete looking[actorId]; return true; }
    if (what !== 'take' && what !== 'all') return true;
    var done = what === 'all' ? take(actorId, 'all', '') : take(actorId, String((parts && parts[2]) || ''), String((parts && parts[3]) || ''));
    if (done.line) toProfile(profileId, done.line);
    if (done.close) sendList(actorId, { open: false });
    return true;
  }

  /*
    BY THE ROADS AND THE CITIES. Patrick, 6 Dec 2026: people who are starting
    find something in somewhat hidden containers there too, as long as they
    open them, "Even if it's 3 gold, fur boots, or a blue flower". The
    containers are ones Skyrim stands outdoors (dungeon-tiers.json, roadside),
    picked with nobody hostile near them. Each holds a tier 1 chest's pile for
    every character, once: nobody takes it from under a beginner, nobody farms
    it, and it uses none of their tier 1 runs. What a character has not taken
    yet is a road: entry of its own; once it is all taken only the container's
    name stays, in the character's one roads: entry.
  */
  function roadsKey(actorId) { return 'roads:' + (Number(actorId) >>> 0).toString(16); }
  function onRoadside(actorId, refrId, reference) {
    var had = ledger.entries[roadsKey(actorId)];
    if (had && had.had.indexOf(reference) >= 0) {
      try { say(actorId, 'You have already taken what was in this.'); } catch (eHad) { /* it stays empty either way */ }
      return null;
    }
    var key = 'road:' + (Number(actorId) >>> 0).toString(16) + ':' + reference;
    var entry = ledger.entries[key];
    if (!entry) {
      var rolled = aged(rollPile(1, 'chest', Math.random, 'general'), 1, Math.random);
      var next = JSON.parse(JSON.stringify(ledger));
      entry = next.entries[key] = { kind: 'road', at: Date.now(), actor: Number(actorId) >>> 0, gold: rolled.gold, items: rolled.items,
        left: { gold: rolled.gold, items: JSON.parse(JSON.stringify(rolled.items)) } };
      try { storage.save(next); } catch (error) { console.log('[dungeon] roadside reservation failed: ' + error); return null; }
      ledger = next;
    }
    var left = leftOf(entry);
    showList(actorId, { kind: 'chest', key: key, refrId: refrId, tier: 0, cell: '', managed: '', road: reference, at: entry.at,
      title: 'Forgotten things', word: 'container', from: 'container' }, left);
    return { tier: 1, gold: left.gold, items: left.items };
  }

  /*
    WHAT A CONTAINER IS TO THIS PERSON NOW, read and nothing changed: null when
    it is no dungeon chest that pays here, else its tier, its word and a state.
    A press (onChest) and the glow (showGlow, #10368) both ask this, so a chest
    glows exactly when a press would show its list.
      spent    their tier 1 runs are used
      empty    what it rolled was taken (refills: when it fills again)
      left     what is left of its roll is theirs to take, or its place's one-of-a-kind item is
      shut     an end chest whose boss stands
      roll     it would roll now: once each time its place opens (opened below)
      taken    a world event's, empty until the event is on again
  */
  /*
    A WORLD EVENT'S CHEST (#9581, world-events.ts, lootOf). It rolls once a run,
    from the event's own piles, and its end chest waits for the event's word. A
    roll from an earlier run is no roll. The end chest is answered after the
    event too, since opening it is what ends one, for what is left in it.
  */
  function eventChest(reference, baseName, cell) {
    var events = g.__thornswoodWorldEvents, ev = events && events.lootOf ? events.lootOf(reference, cell) : null;
    if (!ev || !ev.end && !isLootContainer(baseName)) return null;
    var prior = ledger.entries[reference], ours = !!prior && prior.event === ev.event, state = '';
    if (!ev.on) state = ours && !isEmpty(leftOf(prior)) ? 'left' : '';
    else if (ours && prior.at >= ev.since) state = isEmpty(leftOf(prior)) ? 'taken' : 'left';
    else state = ev.end && !ev.open ? 'shut' : 'roll';
    return { cell: cell, tier: ev.tier, managed: '', cabin: false, bronze: null, boss: ev.end, standing: state === 'shut', prior: prior,
      refills: '', state: state, event: ev };
  }

  /*
    The dungeon a chest out in the world is of, or '': an outdoor camp's
    (#9587), or an end chest that stands outside its rooms and pays as one of
    them (#8628). Whoever asks whether a chest is a dungeon's asks this too,
    since the ground it stands on doesn't say.
  */
  function roomOfChestOutdoors(reference) {
    var key = String(reference || '').toLowerCase(), camps = campsHere();
    return camps && camps.roomOfChest(key) || (Object.prototype.hasOwnProperty.call(CHEST_ROOMS, key) ? CHEST_ROOMS[key] : '');
  }

  function chestFor(actorId, reference, baseName, cell) {
    var own = eventChest(reference, baseName, cell);
    if (own) return own.state ? own : null;
    var camps = campsHere(), camp = camps ? camps.roomOfChest(reference) : '';
    // Somebody's claimed storage pays nothing: what is in it is theirs (#9586).
    var owned = g.__thornswoodProperty;
    if (camp && owned && owned.storageHolder && owned.storageHolder(reference)) return null;
    cell = roomOfChestOutdoors(reference) || cell;
    var director=g.__thornswoodDungeons, managed=director&&director.entryState&&director.entryState(cell);
    if(managed && managed.status==='cooldown')return null;
    var tier=managed&&managed.runId?managed.tier:tierOf(cell);
    if (!tier) return null;
    // A resting dungeon is a plain cave: its chests pay nothing (#9570, dungeon-rest.ts), but to those who cleared it and are inside still.
    var resting=g.__thornswoodDungeonRest;
    if (!managed && resting && resting.pays && !resting.pays(cell, actorId)) return null;
    var cabinReward = reference.toLowerCase() === PINEWATCH_CUPBOARD;
    if (cabinReward) {
      if (cell.toLowerCase() !== PINEWATCH_CABIN) return null;
      var banditId = idOf(PINEWATCH_BANDIT);
      if (!banditId) return null;
      var bandit = mp.getNpcAIState(banditId);
      if (!bandit || bandit.isDead !== true) return null;
    } else if (!camp && !isLootContainer(baseName)) return null;
    var bronze = BRONZE_REWARDS[reference.toLowerCase()];
    var boss = !!bronze || (camp ? camps.isEndChest(reference) : BOSS_WORD.test(baseName));
    var prior = ledger.entries[reference];
    // A cleared Legend's chests do not fill again (#8112, legends.ts).
    var legends = g.__thornswoodLegends;
    var clearedAt = legends && legends.clearedAt ? legends.clearedAt(cell) : 0;
    var runPlace = tier === 1 ? placeKey(cell) : '';
    var run = runPlace ? runFor(actorId, runPlace, managed && managed.runId) : null;
    if (managed && managed.runId && tier === 1 && run && run.kind === 'new') return null;
    // The end chest holds its place's one-of-a-kind item while that is nowhere in the world (#8114).
    var unique = boss && !cabinReward && !bronze ? uniqueFor(cell, tier) : null;
    var notYet = !!unique && !uniqueReady(cell);
    if (notYet) unique = null;
    var out = { cell: cell, tier: tier, managed: managed && managed.runId || '', cabin: cabinReward, bronze: bronze, boss: boss,
      standing: boss && tier >= 2 && bossStanding(cell), prior: prior, unique: unique, notYet: notYet,
      // Between two clears of a Legend its chests fill with the place (#9577).
      refills: !clearedAt ? 'opens' : legends.resting && legends.resting(legends.placeOfRoom(cell)) ? 'legend' : '', state: '' };
    if (run && run.kind === 'spent') out.state = 'spent';
    else if (prior) out.state = !unique && isEmpty(leftOf(prior)) ? 'empty' : 'left';
    // From tier 2 up the end chest waits for its room's boss (#8105).
    else out.state = out.standing ? 'shut' : 'roll';
    return out;
  }

  /*
    Called when a container is opened. The container itself holds nothing
    the world put there (#3078). What it holds is its roll in the ledger,
    shown as a list to take from (#8989, the block below onChest). Answers
    what the list shows, or null when no list went up.
  */
  function onChest(actorId, refrId) {
    if(!active || !ledger) return null;
    if (!actorId || !refrId) return null;
    var events = g.__thornswoodWorldEvents, thing = refrId >= 0xff000000 && events && events.thingOf ? events.thingOf(refrId) : '';
    if (refrId >= 0xff000000 && !thing) return null;
    try {
      var actorState=mp.getNpcAIState(actorId);
      if(!actorState || (!actorState.isHuman && !(actorState.profileId>0)) || actorState.isDead ||
        actorState.isDisabled || !withinResourceReach(actorId,refrId)) return null;
    } catch(error) {return null;}
    var reference='';
    try {reference=thing || mp.getDescFromId(refrId);} catch(error) {return null;}
    if(!thing && (typeof reference!=='string' || !/^[0-9a-f]{1,8}:[^:]+\.es[mpl]$/i.test(reference))) return null;
    if (!thing && Object.prototype.hasOwnProperty.call(ROADSIDE, reference.toLowerCase())) return onRoadside(actorId, refrId, reference.toLowerCase());
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { return null; }
    var baseDesc = '';
    try { baseDesc = String(mp.get(refrId, 'baseDesc') || ''); } catch (e2) { return null; }
    var baseId = 0;
    try { baseId = idOf(baseDesc); } catch (e3) { return null; }
    if (!baseId) return null;
    var baseName = edidOf(baseId), now = Date.now();
    var chest = chestFor(actorId, reference, baseName, cell);
    if (!chest) return null;
    cell = chest.cell;
    var tier = chest.tier, cabinReward = chest.cabin, bronze = chest.bronze, boss = chest.boss, prior = chest.prior;
    /*
      Dungeon work from the guild (#8108, dungeon-quests.ts): an end chest
      whose boss is down is what that work asks for, whether or not the chest
      pays this press.
    */
    if (boss && !chest.standing && !chest.event) {
      try {
        var questsHere = g.__thornswoodDungeonQuests;
        if (questsHere && questsHere.endChest) questsHere.endChest(actorId, cell);
      } catch (eQuest) { console.log('[dungeon] the work at this end chest could not be marked: ' + eQuest); }
    }
    var word = cabinReward ? 'cupboard' : 'chest';
    var urn = !cabinReward && !boss && pileKind(baseName, boss) === 'urn';
    // The end chest says so, apart from every other chest there (#8606).
    var look = { kind: 'chest', key: reference, refrId: refrId, tier: tier, cell: cell, managed: chest.managed,
      title: cabinReward ? 'Cupboard' : boss ? 'End chest' : urn ? 'Urn' : 'Chest', word: word,
      from: cabinReward ? 'cupboard' : boss ? chest.event ? 'end chest' : 'end chest of this dungeon' : urn ? 'urn' : 'chest' };
    var unique = chest.unique, notYet = chest.notYet;
    if (chest.state === 'left') {
      if (unique) {
        var laid = JSON.parse(JSON.stringify(ledger)), into = laid.entries[reference];
        var had = leftOf(into);
        into.items.push(uniqueItem(unique));
        into.left = { gold: had.gold, items: had.items.concat([uniqueItem(unique)]) };
        laid.entries[uniqueKey(unique.desc)] = madeRecord(laid.entries, unique.desc, now, cell);
        if (!saveUniques(laid, unique.name + ' in its chest')) return null;
        prior = ledger.entries[reference];
      }
      var left = leftOf(prior);
      if (notYet) say(actorId, NOT_YET);
      look.at = prior.at;
      showList(actorId, look, left);
      return { tier: prior.tier, gold: left.gold, items: left.items };
    }
    if (chest.state !== 'roll') {
      // An empty chest says so, so that it is never taken for one that
      // pays nothing (#8606): what it held was taken.
      var line = chest.state === 'spent' ? SPENT_LINE : chest.state === 'shut' ? chest.event && chest.event.shut || END_CHEST_SHUT
        : notYet ? NOT_YET : chest.state === 'taken' ? 'This ' + word + ' is empty.'
        : 'This ' + word + ' is empty' + (chest.refills === 'opens' ? '. It fills again the next time this dungeon opens.'
          : chest.refills === 'legend' ? ' until this Legend fills again.'
            : ', and it will not fill again: this Legend was cleared.');
      try { say(actorId, line); } catch (eSay) { /* nothing was shown either way */ }
      return null;
    }
    var eventPiles = chest.event ? EVENT_CHESTS[chest.event.event + ' ' + reference.toLowerCase()] || EVENT_LOOT[chest.event.event] : null;
    var rolled = cabinReward
      ? { tier: 1, gold: 5, items: [{ desc: '65c98:Skyrim.esm', name: 'Bread', count: 1 }] }
      : bronze ? rollBronzeReward(tier, bronze, Math.random)
      : rollPile(tier, pileKind(baseName, boss), Math.random, eventPiles && eventPiles.theme || themeOf(cell), eventPiles || ROOM_LOOT[cell.toLowerCase()]);
    // The end chest of a place with an omen pays a little more (dungeon-omens.ts).
    var omens = boss && !bronze && !chest.event ? g.__thornswoodDungeonOmens : null;
    if (omens && omens.over(cell)) sweeten(rolled, omens.SETTINGS, Math.random, themeOf(cell));
    aged(rolled, tier, Math.random);
    // A world event's chest names its own (#10494), made once however often the event is told: again
    // only where nobody took it out of what this chest last held.
    var onlyOne = eventPiles && eventPiles.unique;
    if (onlyOne && (!uniqueHolder(onlyOne.desc) || leftOf(prior).items.some(function (it) {
      return it.unique && String(it.desc).toLowerCase() === onlyOne.desc.toLowerCase();
    }))) unique = onlyOne;
    if (unique) rolled.items.push(uniqueItem(unique));
    var next=JSON.parse(JSON.stringify(ledger));
    next.entries[reference]={at:now,actor:actorId,tier:rolled.tier,gold:rolled.gold,items:rolled.items,
      left:{gold:rolled.gold,items:JSON.parse(JSON.stringify(rolled.items))},cell:cell.toLowerCase()};
    if (chest.event) next.entries[reference].event = chest.event.event;
    // Made, and nobody holds it until somebody takes it (actor 0).
    if (unique) next.entries[uniqueKey(unique.desc)] = madeRecord(next.entries, unique.desc, now, cell);
    // Reserve durably before anybody can take from it. The ledger is the
    // only record that a chest rolled, so a fault cannot roll it twice.
    try {storage.save(next);} catch(error) {console.log('[dungeon] reservation failed: '+error);return null;}
    ledger=next;
    // The end chest rolled: a dungeon with no enemy standing now rests (#9570).
    var resting = g.__thornswoodDungeonRest;
    if (boss && !chest.managed && !chest.event && resting && resting.notePaid) { try { resting.notePaid(cell, true); } catch (eRest) { console.log('[dungeon] rest threw: ' + eRest); } }
    look.at = now;
    showList(actorId, look, leftOf(next.entries[reference]));
    if (notYet) say(actorId, NOT_YET);
    if (chest.event && chest.event.last) g.__thornswoodWorldEvents.chestOpened(chest.event.event, actorId);
    try {
      console.log('[dungeon] tier ' + tier + ' rolled ' + rolled.gold + ' gold in ' + cell + (unique ? ' and made ' + unique.name + ' (' + unique.desc + ')' : ''));
    } catch (e7) { /* logging is not the roll */ }
    return rolled;
  }


  /*
    A body is not a chest. The pile is rolled when the actor dies and kept
    on that life until somebody searches it or the actor stands back up.
    A camp enemy carries a little. Anything good on any other body is rare.
    A person is not searched. A hunter carcass stays on the hunter path.

    NO BODY IS EVER EMPTY (#6715). Patrick, 26 Nov 2026, after a tester
    searched two bandits in Embershard Mine and was told both times that
    there was nothing on the body: "nothing should ever drop nothing atleast
    something small or common or whatever". The wild odds left about seven
    bodies in ten with nothing at all, so a roll that comes up with no coin
    and no item takes one common supply (the tier 1 list: a lockpick, salt,
    bone meal, a strip of leather, bread and the like). The odds of anything
    better are as they were.

    WHAT IT CARRIES FITS WHAT IT WAS (#8604). A draugr on the Dev test of
    9 Dec gave a cheese wedge, because every body drew from the one mixed
    pile, food included. Now a kind of body that is not a person draws each
    of its rolls from its own list (BODY_GOODS below), at the same odds. A
    person, a giant and a riekling keep the mixed pile, food and all: they
    eat, and they keep what they find.
  */
  var BODY_CAMP = { gold: 0.80, goldN: 6, minor: 0.65, decent: 0.08, good: 0.015, rare: 0.002 };
  var BODY_WILD = { gold: 0.20, goldN: 4, minor: 0.12, decent: 0.02, good: 0.005, rare: 0.0005 };
  var places = null;

  function populationData() {
    var data = null;
    try {
      if (typeof NPC_POPULATION_DATA !== 'undefined' && NPC_POPULATION_DATA && NPC_POPULATION_DATA.keep) {
        data = NPC_POPULATION_DATA;
      }
    } catch (e) { data = null; }
    if (!data && typeof globalThis !== 'undefined' && globalThis.NPC_POPULATION_DATA) {
      data = globalThis.NPC_POPULATION_DATA;
    }
    return data;
  }
  function populationKeep() {
    var data = populationData();
    return (data && data.keep) || [];
  }

  function placeMap() {
    if (places) return places;
    places = {};
    var keep = populationKeep();
    for (var i = 0; i < keep.length; i++) {
      var row = keep[i];
      if (!row || !row[0]) continue;
      places[String(row[0]).toLowerCase()] = { role: row[6], habitat: row[7], tier: row[8], boss: !!((Number(row[11]) || 0) & 4) };
    }
    return places;
  }

  function placeOf(actorId) {
    var source = '';
    try {
      var home = mp.get(actorId, 'thornswoodNpcHome');
      if (home && home.source) source = String(home.source);
    } catch (e) { source = ''; }
    if (!source) {
      try { source = String(mp.getDescFromId(actorId) || ''); } catch (e2) { source = ''; }
    }
    return placeMap()[source.toLowerCase()] || null;
  }

  /* The boss of its room (the catalogue's flag 4, bossesIn above). */
  function isBoss(actorId) {
    var row = placeOf(actorId);
    return !!row && row.boss;
  }

  function isCampEnemy(row) {
    return !!(row && row.role === 'enemy' &&
      (row.habitat === 'bandit-camp' || row.habitat === 'giant-camp'));
  }

  /*
    What each kind of body can carry (enemyKind says which kind it is).
    theme is the place theme whose goods and gear belong to it, also names
    supplies every pile holds that suit it, books says it can hold a tome
    and burial a piece of the burial set. No row is food, and a test holds
    that. A kind that is not here draws from the mixed pile.
  */
  var BONE_MEAL = '34cdd:Skyrim.esm';
  var SOUL_GEMS = ['2e4e2:Skyrim.esm', '2e4e4:Skyrim.esm', '2e4e6:Skyrim.esm', '2e4f4:Skyrim.esm', '2e4fc:Skyrim.esm'];
  var SALTS = ['3ad5e:Skyrim.esm', '3ad5f:Skyrim.esm', '3ad60:Skyrim.esm'];
  // Imp stool, deathbell, nightshade.
  var WITCH_HERBS = ['4da23:Skyrim.esm', '516c8:Skyrim.esm', '2f44c:Skyrim.esm'];
  var BODY_GOODS = {
    skeleton: { theme: 'barrow', also: [BONE_MEAL], books: true, burial: true },
    draugr: { theme: 'barrow', also: [BONE_MEAL], books: true, burial: true },
    falmer: { theme: 'falmer', also: [] },
    machine: { theme: 'dwemer', also: SOUL_GEMS },
    vampire: { theme: 'vampire', also: ['2e4e2:Skyrim.esm', '516c8:Skyrim.esm', '2f44c:Skyrim.esm'], books: true },
    hagraven: { theme: '', also: [BONE_MEAL].concat(WITCH_HERBS, SOUL_GEMS, SALTS), books: true },
    // Imp stool, swamp fungal pod, glowing mushroom, snowberries and the three mountain flowers.
    spriggan: { theme: '', also: ['4da23:Skyrim.esm', '7e8b7:Skyrim.esm', '7ee01:Skyrim.esm', '1b3bd:Skyrim.esm',
      '77e1d:Skyrim.esm', '77e1e:Skyrim.esm', '77e1c:Skyrim.esm'] },
    spirit: { theme: '', also: SOUL_GEMS.concat(SALTS) },
    // Bone meal and leather strips.
    beast: { theme: '', also: [BONE_MEAL, '800e4:Skyrim.esm'] }
  };
  function bodyGoods(kind) {
    return Object.prototype.hasOwnProperty.call(BODY_GOODS, kind || '') ? BODY_GOODS[kind] : null;
  }
  function fitsBody(row, fit) {
    return fit.also.indexOf(row.desc) >= 0 ||
      !!fit.theme && startsIn(row, fit.theme);
  }

  function supplyExact(tier, kind) {
    var fit = bodyGoods(kind);
    var out = [];
    for (var i = 0; i < GOODS.length; i++) {
      if (GOODS[i].kind === 'gear' || !(fit ? fitsBody(GOODS[i], fit) : inTheme(GOODS[i], 'general'))) continue;
      if (GOODS[i].tier === tier) out.push(GOODS[i]);
    }
    return out;
  }

  function gearOrNovice(includeTomes, kind) {
    var fit = bodyGoods(kind);
    var out = [];
    var i;
    for (i = 0; i < GOODS.length; i++) {
      if (GOODS[i].kind === 'gear' && GOODS[i].tier <= 2 &&
        (fit ? fitsBody(GOODS[i], fit) : inTheme(GOODS[i], 'general'))) out.push(GOODS[i]);
    }
    var books = includeTomes && (!fit || fit.books) ? TOMES.novice || [] : [];
    for (i = 0; i < books.length; i++) {
      out.push({
        desc: books[i].desc, name: books[i].name, plural: books[i].name,
        count: 1, weight: 1, rank: 'novice'
      });
    }
    return out;
  }

  function rarePile(includeTomes, kind) {
    var fit = bodyGoods(kind);
    var out = [];
    var books = includeTomes && (!fit || fit.books) ? TOMES.master || [] : [];
    var i;
    for (i = 0; i < books.length; i++) {
      out.push({
        desc: books[i].desc, name: books[i].name, plural: books[i].name,
        count: 1, weight: 1, rank: 'master'
      });
    }
    if (fit && !fit.burial) return out;
    for (i = 0; i < EXCLUSIVE.length; i++) {
      out.push({
        desc: EXCLUSIVE[i].desc, name: EXCLUSIVE[i].name, plural: EXCLUSIVE[i].name,
        count: EXCLUSIVE[i].count || 1, weight: EXCLUSIVE[i].weight, exclusive: true
      });
    }
    return out;
  }

  function pushPick(items, row) {
    if (!row) return;
    items.push({
      desc: row.desc, name: row.name, plural: row.plural || row.name,
      count: row.count || 1, exclusive: !!row.exclusive, rank: row.rank || ''
    });
  }

  function rollBody(camp, rng, tier, kind) {
    if (typeof rng !== 'function') rng = Math.random;
    var odds = camp ? BODY_CAMP : BODY_WILD;
    var gold = 0;
    var items = [];
    if (rng() < odds.gold) gold = 1 + Math.floor(rng() * odds.goldN);
    if (gold > 6) gold = 6;
    if (rng() < odds.minor) pushPick(items, pickWeighted(supplyExact(1, kind), rng));
    if (rng() < odds.decent) pushPick(items, pickWeighted(supplyExact(2, kind), rng));
    var includeTomes = !tier || tier >= 3;
    if (rng() < odds.good) pushPick(items, pickWeighted(gearOrNovice(includeTomes, kind), rng));
    if (rng() < odds.rare) pushPick(items, pickWeighted(rarePile(includeTomes, kind), rng));
    if (!gold && !items.length) pushPick(items, pickWeighted(supplyExact(1, kind), rng));
    return { gold: gold, items: mergeItems(items), camp: !!camp };
  }

  /*
    WHAT A DUNGEON ENEMY CARRIES (#8854). The designer's tables give each
    enemy in a dungeon "1 thematic, racial or faction item": bone meal from
    a skeleton, draugr things from a draugr, bandit gold and gear from a
    bandit (Patrick's answer A on 13 Dec). A skeleton or a draugr is known
    by its race, a bandit by its base record's editor id, which Skyrim names
    for bandits (LvlBanditMelee1H, EncBandit01Boss and the rest). Draugr
    things are what a barrow's piles hold besides gear: bone meal most
    often, then the burial gems, silver and salts the tier reaches. A
    bandit carries its tier's urn gold and one thing from a bandit hideout's
    pile, gear among it. The other kinds in BODY_GOODS each carry one thing
    of their own list that the tier reaches (#8604): the designer's tables
    are the template for every place, and Patrick's answer on bodies was
    "one item that fits the enemy". Any other body, and every body outside a
    room with a tier, keeps rollBody, so no body is ever empty (#6715).
  */
  // The kinds known by race, first match first: a falmer vampire is a falmer.
  var KIND_BY_RACE = [
    [/skele|boneman/i, 'skeleton'],
    [/draugr|dragonpriest/i, 'draugr'],
    [/falmer/i, 'falmer'],
    [/dwarven|forgemaster/i, 'machine'],
    [/vampire/i, 'vampire'],
    [/spriggan/i, 'spriggan'],
    [/hagraven/i, 'hagraven'],
    [/atronach|wisp|witchlight|wraith|ashspawn|ashguardian|gargoyle|lurker|seeker|dremora|daedra|magicanomaly|soulcairn/i, 'spirit']
  ];
  // Who keeps the mixed pile: the peoples of Tamriel, giants and rieklings.
  var PEOPLE = /^(dlc1)?(nord|imperial|breton|redguard|highelf|woodelf|darkelf|snowelf|orc|khajiit|argonian|elder)race|^da13afflicted|^default|riekling|giant(race|outside)/i;
  function enemyKind(raceEdid, baseName) {
    var race = String(raceEdid || '');
    for (var i = 0; i < KIND_BY_RACE.length; i++) {
      if (KIND_BY_RACE[i][0].test(race)) return KIND_BY_RACE[i][1];
    }
    if (/bandit/i.test(String(baseName || ''))) return 'bandit';
    // A race nobody listed is a creature, never somebody with bread in a pocket.
    return race && !PEOPLE.test(race) ? 'beast' : '';
  }
  // Bone meal weighs as much as all the rest together, so it is half of what draugr carry.
  function draugrPile(tier) {
    var rows = GOODS.filter(function (row) {
      return row.kind !== 'gear' && row.tier <= tier && row.desc !== BONE_MEAL &&
        startsIn(row, 'barrow');
    });
    var rest = 0;
    var out = rows.map(function (row) {
      rest += row.weight;
      return { desc: row.desc, name: row.name, plural: row.plural, count: 1, weight: row.weight };
    });
    out.unshift({ desc: BONE_MEAL, name: 'bone meal', plural: 'bone meal', count: 1, weight: rest || 1 });
    return out;
  }
  function rollDrop(kind, tier, rng, own) {
    tier = clampTier(tier);
    if (typeof rng !== 'function') rng = Math.random;
    var gold = 0;
    var items = [];
    if (own && own.body && (!kind || kind === 'bandit')) {
      gold = between(own.body.gold, rng);
      var of = own.body.of.slice();
      while (items.length < own.body.things - 1 && of.length) items.push(copyOf(of.splice(Math.floor(rng() * of.length), 1)[0]));
      return { gold: gold, items: items, camp: false };
    }
    if (own && own.bodies && own.bodies[kind]) {
      pushPick(items, oneOf(own.bodies[kind], rng));
    } else if (kind === 'skeleton') {
      pushPick(items, draugrPile(1)[0]);
    } else if (kind === 'draugr') {
      pushPick(items, pickWeighted(draugrPile(tier), rng));
    } else if (kind === 'bandit') {
      gold = between(PILES[tier].urn.gold, rng);
      pushPick(items, pickWeighted(goodsFor(tier, 'bandit'), rng));
    } else {
      var fit = bodyGoods(kind);
      if (!fit) return null;
      pushPick(items, pickWeighted(GOODS.filter(function (row) {
        return row.kind !== 'gear' && row.tier <= tier && fitsBody(row, fit);
      }).map(function (row) {
        return { desc: row.desc, name: row.name, plural: row.plural, count: 1, weight: row.weight };
      }), rng));
    }
    return { gold: gold, items: mergeItems(items), camp: false };
  }
  // What one of the server's own people always has on them (dungeon-people.json).
  var PEOPLE_LOOT = {};
  Object.keys(PEOPLE_DOC.people).forEach(function (edid) {
    if (PEOPLE_DOC.people[edid].loot) PEOPLE_LOOT[edid] = PEOPLE_DOC.people[edid].loot.map(goodNamed);
  });
  function carriedBy(baseDesc) {
    var edid = '';
    try { edid = edidOf(idOf(baseDesc)); } catch (e) { edid = ''; }
    return copyOf(PEOPLE_LOOT[edid] || []);
  }
  function kindOf(actorId, baseDesc) {
    var race = '';
    try { race = raceEdidOf(actorId); } catch (e) { race = ''; }
    var baseName = '';
    try { baseName = edidOf(idOf(baseDesc)); } catch (e2) { baseName = ''; }
    return enemyKind(race, baseName);
  }

  function bodyLine(rolled) {
    var bits = [];
    if (rolled.gold) bits.push(rolled.gold + ' gold');
    var items = rolled.items || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.count > 1) bits.push(it.count + ' ' + (it.plural || it.name));
      else bits.push(article(it.name, it.exclusive || it.rank ? '' : it.plural));
    }
    if (!bits.length) return '';
    var body = bits.length === 1
      ? bits[0]
      : bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1];
    return 'You take ' + body + ' off the body.';
  }

  /*
    The second ones of an omen (dungeon-omens.ts) are no placement of the
    world: their bodies are kept by their id. No restart keeps such an actor,
    so its body is not written to the file as it falls, and one that another
    save took along is dropped at the next start.
  */
  function omenBody(reference) { return reference.indexOf(OMEN_BODY) === 0; }
  // What a world event says of its member's body, or null: its key, its tier,
  // what it pays in gold and the kind it is, where its race does not say.
  function eventMember(actorId) {
    var events = g.__thornswoodWorldEvents;
    return events && events.bodyOf ? events.bodyOf(actorId) : null;
  }

  function bodyKey(actorId, member) {
    var omens = g.__thornswoodDungeonOmens;
    if (omens && omens.isExtra(actorId)) return OMEN_BODY + (Number(actorId) >>> 0).toString(16);
    var reference = '', camps = campsHere();
    if (member === undefined) member = eventMember(actorId);
    // A world event's member has no place in a plugin: its slot names it (#10494).
    if (member) return member.key;
    // A camp's enemy has none either: its spot names it (#9587).
    if (camps && camps.roomOfActor(actorId)) return camps.bodyKey(actorId);
    try { reference = mp.getDescFromId(actorId); } catch (e) { return ''; }
    if (typeof reference !== 'string' || !/^[0-9a-f]{1,8}:[^:]+\.es[mpl]$/i.test(reference)) return '';
    return reference;
  }

  function onDeath(actorId, killerId) {
    if (!active || !ledger || !actorId) return;
    var baseDesc = '';
    try { baseDesc = String(mp.get(actorId, 'baseDesc') || ''); } catch (e) { return; }
    if (typeof isCarcass === 'function' && isCarcass(baseDesc)) return;
    try {
      if (Number(mp.get(actorId, 'profileId')) > 0) return;
    } catch (e2) { return; }
    var member = eventMember(actorId);
    var reference = bodyKey(actorId, member);
    if (!reference || ledger.entries[reference]) return;
    var placement = placeOf(actorId);
    var camp = isCampEnemy(placement);
    var deathCell = '';
    try { deathCell = campsHere() && campsHere().roomOfActor(actorId) || String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e3) { deathCell = ''; }
    var dungeonTier = member ? member.tier : tierOf(deathCell);
    var kind = member && member.kind || kindOf(actorId, baseDesc);
    var rolled = (dungeonTier && rollDrop(kind, dungeonTier, Math.random, member ? EVENT_LOOT[member.event] : ROOM_LOOT[deathCell.toLowerCase()])) || rollBody(camp, Math.random, placement && placement.tier, kind);
    if (member && member.gold) {
      rolled.gold = between(member.gold, Math.random);
      // The mixed pile may come to gold alone, and an event's enemy always has a thing beside it.
      if (!rolled.items.length) pushPick(rolled.items, pickWeighted(supplyExact(1, kind), Math.random));
    }
    rolled.items = rolled.items.concat(carriedBy(baseDesc));
    if (dungeonTier) aged(rolled, dungeonTier, Math.random);
    var body = {
      kind: 'body', at: Date.now(), taken: false,
      gold: rolled.gold, items: rolled.items, camp: !!camp,
      left: { gold: rolled.gold, items: JSON.parse(JSON.stringify(rolled.items)) }
    };
    if (!omenBody(reference)) try { storage.saveBody(reference,body); } catch (error) {
      console.log('[dungeon] body reservation failed: ' + error);
      return;
    }
    ledger.entries[reference] = body;
    var killer = killerId ? killerProfile(killerId) : 0;
    if (killer) killedBy.set(reference, { by: killer, body: actorId });
  }

  function onStand(actorId) {
    if (!active || !ledger || !actorId) return;
    var reference = bodyKey(actorId);
    if (!reference) return;
    killedBy.delete(reference);
    var prior = ledger.entries[reference];
    if (!prior || prior.kind !== 'body') return;
    if (!omenBody(reference)) try { storage.saveBody(reference,null); } catch (error) {
      console.log('[dungeon] body clear failed: ' + error);
      return;
    }
    delete ledger.entries[reference];
  }

  function onBody(actorId, refrId) {
    if (!active || !ledger) return null;
    if (!actorId || !refrId) return null;
    try {
      var actorState = mp.getNpcAIState(actorId);
      if (!actorState || (!actorState.isHuman && !(actorState.profileId > 0)) || actorState.isDead ||
        actorState.isDisabled || !withinResourceReach(actorId, refrId)) return null;
    } catch (error) { return null; }
    var bodyState = null;
    try { bodyState = mp.getNpcAIState(refrId); } catch (e) { return null; }
    if (!bodyState || !bodyState.isDead || bodyState.isDisabled) return null;
    if (bodyState.profileId > 0) return null;
    var baseDesc = '';
    try { baseDesc = String(mp.get(refrId, 'baseDesc') || ''); } catch (e2) { return null; }
    if (typeof isCarcass === 'function' && isCarcass(baseDesc)) return null;
    var reference = bodyKey(refrId);
    if (!reference) return null;
    var prior = ledger.entries[reference];
    if (!prior) {
      onDeath(refrId);
      prior = ledger.entries[reference];
    }
    if (!prior || prior.kind !== 'body') return null;
    var left = leftOf(prior);
    // A second search of an emptied body is silence, and so is a body others won.
    if (isEmpty(left) || othersWon(actorId, refrId)) return null;
    // A tier 1 body pays inside a run like a chest, and nothing once the
    // runs are used (#8103). It does not start a run: a chest does.
    var look = bodyLook(actorId, refrId, reference, prior);
    if (!look) return SPENT_LINE;
    showList(actorId, look, left);
    // The list is the answer: nothing is said, and the press goes on to the
    // engine, which opens nothing on a body.
    return '';
  }

  /* The room a body pays as: its outdoor camp's, else the one the person at it is in. */
  function bodyRoom(actorId, refrId) {
    try { return campsHere() && campsHere().roomOfActor(refrId) || String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { return ''; }
  }
  /* The dead of a cleared dungeon are for those who cleared it (dungeon-rest.ts, pays). */
  function othersWon(actorId, refrId) {
    var cell = bodyRoom(actorId, refrId), director = g.__thornswoodDungeons, resting = g.__thornswoodDungeonRest;
    if (director && director.entryState && director.entryState(cell)) return false;
    return !!(resting && resting.pays) && !resting.pays(cell, actorId);
  }
  /* What a take from this body is held to, or null when the place has no runs left for them. */
  function bodyLook(actorId, refrId, reference, prior) {
    var bodyCell = bodyRoom(actorId, refrId);
    var director = g.__thornswoodDungeons, managed = director && director.entryState && director.entryState(bodyCell);
    var bodyTier = managed && managed.runId ? managed.tier : tierOf(bodyCell);
    var bodyPlace = bodyTier === 1 ? placeKey(bodyCell) : '';
    var bodyRun = bodyPlace ? runFor(actorId, bodyPlace, managed && managed.runId) : null;
    if (bodyRun && (bodyRun.kind === 'spent' || managed && managed.runId && bodyRun.kind === 'new')) return null;
    return { kind: 'body', key: reference, refrId: refrId, tier: bodyTier, cell: bodyCell, managed: managed && managed.runId || '', title: 'Body', word: 'body', at: prior.at };
  }

  /*
    GONAR'S GREED (#10549). Odin's spell empties every body near its caster
    into their pack, from a script nobody's game runs here. Patrick, 27 Dec
    2026, page answer A: it takes only from enemies you or your party killed.

    So the server does it, on the cast (greedCast): each body within the
    spell's 60 feet that the caster, or somebody in their party now, brought
    down gives what is left of its roll, under the rules a hand's take from
    a body is held to (bodyLook, takeOut). Whose kill a body is is known from
    its death until it stands, in this process's memory: one killed before a
    restart is searched by hand. A summoned creature's kill is its caster's.
  */
  var GREED = 'dd9e7:Odin - Skyrim Magic Overhaul.esp';
  var GREED_REACH = 60 * 64 / 3; // 60 feet: 64 units are 3 feet.
  var killedBy = g.__thornswoodBodyKillers || new Map();
  g.__thornswoodBodyKillers = killedBy;

  function killerProfile(killerId) {
    var summons = g.__thornswoodSummons;
    var who = (summons && summons.casterOf(killerId)) || killerId;
    if (!who) return 0;
    try { return Number(mp.get(who, 'profileId')) || 0; } catch (e) { return 0; }
  }

  function greed(casterId) {
    if (!active || !ledger) return 'That is not running on this server.';
    var mine = Number(mp.get(casterId, 'profileId')) || 0;
    if (!mine) return '';
    var social = g.__thornswoodSocial, party = social && social.partyOf(mine);
    var ours = party ? party.members : [mine];
    var from = mp.get(casterId, 'locationalData');
    var gold = 0, items = [], bodies = 0, spent = false, wrong = '';
    Array.from(killedBy.entries()).forEach(function (row) {
      var reference = row[0], prior = ledger.entries[reference];
      if (ours.indexOf(row[1].by) < 0 || !prior || prior.kind !== 'body' || isEmpty(leftOf(prior))) return;
      // The body itself, since not every key is a place in a plugin: an omen's and an event's are not.
      var refrId = row[1].body, state = null, at = null;
      try {
        if (bodyKey(refrId) !== reference) return;
        state = mp.getNpcAIState(refrId);
        at = mp.get(refrId, 'locationalData');
      } catch (e) { return; } // a body the world no longer has
      if (!state || !state.isDead || state.isDisabled || !at || at.cellOrWorldDesc !== from.cellOrWorldDesc) return;
      if (Math.hypot(at.pos[0] - from.pos[0], at.pos[1] - from.pos[1], at.pos[2] - from.pos[2]) > GREED_REACH) return;
      if (othersWon(casterId, refrId)) return;
      var look = bodyLook(casterId, refrId, reference, prior);
      if (!look) { spent = true; return; }
      var done = takeOut(casterId, look, 'all', '');
      if (done.items === undefined) { wrong = done.line; return; }
      gold += done.gold;
      items = items.concat(done.items);
      bodies++;
      // Their own list of this body, when it is the one they have open.
      if (looking[casterId] && looking[casterId].key === reference) closeList(casterId);
    });
    if (bodies) return 'Greed draws ' + tookLine(gold, stacked(items)) + ' out of ' + (bodies === 1 ? 'one body.' : bodies + ' bodies.') + (wrong ? ' ' + wrong : '');
    if (wrong) return wrong;
    return spent ? SPENT_LINE : 'Nothing you or your party killed lies near with anything left on it.';
  }

  /* Every accepted cast, from mp.onSpellCast (skill-perks.ts). */
  function greedCast(casterId, spellId) {
    if (Number(spellId) !== Number(idOf(GREED))) return;
    var line = greed(casterId), pid = Number(mp.get(casterId, 'profileId')) || 0;
    if (line && pid && g.__thornswoodToProfile) g.__thornswoodToProfile(pid, line);
  }

  /* The same item off several bodies, said once with how many. */
  function stacked(items) {
    var by = {}, out = [];
    items.forEach(function (it) {
      if (by[it.desc]) { by[it.desc].count += it.count; return; }
      by[it.desc] = Object.assign({}, it);
      out.push(by[it.desc]);
    });
    return out;
  }

  /*
    A CHEST THAT WOULD PAY YOU GLOWS (#10368). Patrick, 24 Dec 2026, on
    Redbelly Mine: "the chest wasn't highlighted". Most of a dungeon's
    containers are scenery (#3078), and nothing told the ones that pay apart.
    Each person inside a tiered room is sent the containers around them that a
    press would open for them now (chestFor: left or roll), on an owner-only
    property, and their own game plays a gold effect of Skyrim's own on each:
    the shader its College quest lights a wall of Saarthal with. It goes out
    when the chest has nothing for them: emptied, their tier 1 runs used, or
    an end chest whose boss still stands, which lights when the boss falls.

    What stands in a room does not move, so its containers are read once for
    each square of the engine's grid somebody stands in, and only what they
    would pay is asked again. The list is sent when it changes.
  */
  var GLOW_PROPERTY = 'thornswoodChestGlow';
  var GLOW_SHADER = 0x10272e; // Skyrim.esm MG02WallShader
  var GLOW_SQUARE = 4096;
  try {
    mp.makeProperty(GLOW_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  var st = ctx.state, now = Date.now();',
        '  if (!st || now < (st.thornswoodGlowNext || 0)) { return; }',
        '  st.thornswoodGlowNext = now + 500;',
        '  try {',
        '    var want = ctx.value && Array.isArray(ctx.value.refs) ? ctx.value.refs : [];',
        '    var lit = st.thornswoodGlowLit || (st.thornswoodGlowLit = {});',
        '    var ids = Object.keys(lit);',
        '    if (!want.length && !ids.length) { return; }',
        '    var shader = ctx.sp.EffectShader.from(ctx.sp.Game.getFormEx(' + GLOW_SHADER + '));',
        '    if (!shader) { return; }',
        '    var formOf = ' + clientFormOfDesc() + ';',
        '    for (var i = 0; i < ids.length; i++) {',
        '      if (want.indexOf(ids[i]) >= 0) { continue; }',
        '      var dark = ctx.sp.ObjectReference.from(formOf(ctx.sp, ids[i]));',
        '      if (dark && lit[ids[i]]) { shader.stop(dark); }',
        '      delete lit[ids[i]];',
        '    }',
        '    for (var j = 0; j < want.length; j++) {',
        '      var chest = ctx.sp.ObjectReference.from(formOf(ctx.sp, want[j]));',
        // The game drops the effect with the model, so a chest that comes back into sight is lit again.
        '      var there = !!chest && chest.is3DLoaded();',
        '      if (there && !lit[want[j]]) { shader.play(chest, -1); }',
        '      lit[want[j]] = there;',
        '    }',
        '  } catch (e) {',
        '    if (!st.thornswoodGlowError) {',
        '      st.thornswoodGlowError = true;',
        '      ctx.sp.printConsole("[Thornswood] the chest glow failed: " + String(e));',
        '    }',
        '  }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (eGlow) { /* made by the load before this one */ }

  /* The containers around a spot that may pay: [{reference, name}], read once a grid square. */
  var chestsAround = {};
  function chestsNear(cell, pos) {
    var key = cell + ' ' + Math.floor(pos[0] / GLOW_SQUARE) + ' ' + Math.floor(pos[1] / GLOW_SQUARE);
    if (chestsAround[key]) return chestsAround[key];
    var out = [], near = mp.getNeighborsByPosition(cell, pos) || [];
    near.forEach(function (id) {
      if (id >= 0xff000000) return;
      try {
        var name = edidOf(idOf(String(mp.get(id, 'baseDesc') || ''))), reference = mp.getDescFromId(id);
        if (isLootContainer(name) || String(reference).toLowerCase() === PINEWATCH_CUPBOARD) out.push({ reference: reference, name: name });
      } catch (e) { /* not a placed thing with a base: no container */ }
    });
    chestsAround[key] = out;
    return out;
  }
  function chestsPaying(person) {
    return chestsNear(person.cell, person.pos).filter(function (c) {
      var chest = chestFor(person.id, c.reference, c.name, person.cell);
      return !!chest && (chest.state === 'left' || chest.state === 'roll');
    }).map(function (c) { return c.reference; });
  }
  /* Whether this chest has loot in it that a press would give this person now. */
  function holdsLoot(actorId, refrId) {
    var desc = mp.getDescFromId(refrId), chest = chestFor(actorId, desc, edidOf(idOf(String(mp.get(refrId, 'baseDesc') || ''))), String(mp.get(actorId, 'worldOrCellDesc') || ''));
    return !!chest && (chest.state === 'left' || chest.state === 'roll');
  }
  var glowShown = new Map();
  function showGlow(people) {
    if (!active || !ledger) return;
    var here = new Set();
    people.forEach(function (p) {
      here.add(p.id);
      var events = g.__thornswoodWorldEvents;
      var refs = (tierOf(p.cell) || campsHere() && campsHere().roomAt(p.id) || events && events.chestsIn && events.chestsIn(p.cell)) && Array.isArray(p.pos) ? chestsPaying(p) : [];
      var said = refs.join(' ');
      // The first look at somebody after a start: what they were last sent may still be on them.
      if (!glowShown.has(p.id) ? !said && !((mp.get(p.id, GLOW_PROPERTY) || {}).refs || []).length : glowShown.get(p.id) === said) {
        glowShown.set(p.id, said);
        return;
      }
      mp.set(p.id, GLOW_PROPERTY, { refs: refs });
      glowShown.set(p.id, said);
    });
    glowShown.forEach(function (_, id) { if (!here.has(id)) glowShown.delete(id); });
  }

  /*
    A USED TRAP COMES BACK (#8918). An oil pool a lamp set alight burns down
    and is put out, and a hanging lamp an arrow dropped is gone: destruction
    keeps them that way on the server and in every save (#8582), so without
    this the first group through Bleak Falls Barrow would use its traps up
    for everybody after, for good.

    In a dungeon the engine makes them whole as the place opens again, with
    its puzzles (dungeon-rest.ts, mp.putRoomsBack): a chest, an enemy and a
    trap all come back then and not before (Patrick, 27 Dec 2026). Any other
    room never opens again, so there the engine is given a reloot time: the
    thing is mended when BROKEN_MIN have passed since it was first set off,
    and the time is saved with it, so a restart keeps it.
  */
  var BROKEN_MIN = 30;
  // #10158. These are the two runes omitted by dungeon_copies.py (#10157).
  // 8227f and 85776 are in Skyrim.esm. Their models are scenery only in
  // the copies. Their original explosions are 44089 and 73326. Both PROJ
  // records give a trigger radius of 150. Labyrinthian uses a world, not a cell.
  var runeSites = {
    '81dec:skyrim.esm': { model: 0x9f623e, blast: '44089:Skyrim.esm', xyz: [-8377.669, 7332.182, 475.680],
      angles: [0, 0, 4.758189], scale: 1 },
    '1cdd9:skyrim.esm': { model: 0x8b897b, blast: '73326:Skyrim.esm', xyz: [-27119.213, 37156.336, -195.895],
      angles: [1.570796, 1.320791, 3.141590], scale: 0.73 }
  };
  var copyRunes = {};
  TIER_PLACES.forEach(function (place) {
    Object.keys(place.copies || {}).forEach(function (t) {
      var rooms = place.copies[t].cells;
      Object.keys(rooms).forEach(function (source) {
        var rune = runeSites[source.toLowerCase()];
        if (rune) copyRunes[rooms[source].toLowerCase()] = rune;
      });
    });
  });

  // Only the server tests feet, marks it spent and asks the engine for
  // one explosion. The client has no message that can fire a trap.
  var RUNE_PROPERTY = 'thornswoodDungeonRune';
  try {
    mp.makeProperty(RUNE_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: 'ctx.sp.storage.thornswoodDungeonRune = { value: ctx.value, seen: Date.now() };',
      updateNeighbor: ''
    });
  } catch (e) { /* made by the load before this one */ }

  function fireRune(actor, room, rune, now) {
    var next = JSON.parse(JSON.stringify(ledger));
    if (!next.entries.runes) next.entries.runes = {};
    next.entries.runes[room] = now;
    try { storage.save(next); }
    catch (e) { console.log('[dungeon] rune could not be spent in ' + room + ': ' + e); return; }
    ledger = next;
    // PlaceAtMe on an EXPL calls Explosions::Detonate (#8582). The game
    // deals each person's damage and the server deals damage to NPCs.
    try {
      mp.callPapyrusFunction('method', 'ObjectReference', 'PlaceAtMe',
        { type: 'form', desc: mp.getDescFromId(actor) },
        [{ type: 'espm', desc: rune.blast }, 1, false, false]);
    } catch (e) {
      console.log('[dungeon] rune in ' + room + ' spent but its blast failed: ' + e);
    }
  }

  function armedRune(room) { return room && !(ledger.entries.runes && ledger.entries.runes[room]); }
  var runeShown = new Map();
  function checkRunes(players, now) {
    if (!active || !ledger || !storage) return [];
    var here = new Map();
    players.forEach(function (p) {
      var room = String(p.cell || '').toLowerCase(), rune = copyRunes[room];
      if (!rune) return;
      here.set(p.id, room);
      if (!armedRune(room) || !Array.isArray(p.pos) || p.pos.length < 3) return;
      var dx = p.pos[0] - rune.xyz[0], dy = p.pos[1] - rune.xyz[1], dz = p.pos[2] - rune.xyz[2];
      if (!(dx * dx + dy * dy + dz * dz <= 150 * 150)) return;
      var state;
      try { state = mp.getNpcAIState(p.id); }
      catch (e) { console.log('[dungeon] rune could not check who was there: ' + e); return; }
      if (state && !state.isDead && !state.isDisabled) fireRune(p.id, room, rune, now);
    });
    players.forEach(function (p) {
      var room = here.get(p.id);
      var armed = room && armedRune(room) ? room : '';
      // A disconnected character can still carry the old mark after someone
      // else spent it. Check their saved view on the first visit back.
      if (!armed && !runeShown.has(p.id)) {
        if (!room) return;
        var saved = mp.get(p.id, RUNE_PROPERTY);
        if (!saved || !saved.room) { runeShown.set(p.id, ''); return; }
      } else if (runeShown.get(p.id) === armed) return;
      var rune = copyRunes[armed];
      mp.set(p.id, RUNE_PROPERTY, rune ? {
        room: parseInt(room, 16), model: rune.model, xyz: rune.xyz, angles: rune.angles, scale: rune.scale
      } : {});
      if (room) runeShown.set(p.id, armed);
      else runeShown.delete(p.id);
    });
    runeShown.forEach(function (_, id) { if (!here.has(id)) runeShown.delete(id); });
    return Array.from(here.keys());
  }

  function onDestructionStage(refrId, oldStage) {
    if (!refrId || Number(oldStage) !== 0) return false;
    var cell = '';
    try { cell = String(mp.get(refrId, 'worldOrCellDesc') || ''); } catch (e) { return false; }
    var rest = g.__thornswoodDungeonRest, seconds = rest && rest.putsBack && rest.putsBack(cell) ? 0 : BROKEN_MIN * 60;
    // A worked-out ore seam changes stage too (#9001). Its own clock
    // governs the new rock, in a dungeon too.
    var base = '';
    try { base = String(mp.get(refrId, 'baseDesc') || ''); }
    catch (e) { console.log('[dungeon] could not read the base of ' + refrId + ': ' + e); }
    if (typeof isVein === 'function' && isVein(base)) {
      seconds = depositBackMs(ORES_BY_BASE[base].name) / 1000;
    }
    if (!seconds) return true;
    try {
      mp.set(refrId, 'relootTime', seconds);
    } catch (e2) {
      console.log('[dungeon] ' + (Number(refrId) >>> 0).toString(16) + ' set off, but its rest could not be set: ' + e2);
      return false;
    }
    return true;
  }

  /*
    A DELETED CHARACTER OFF THE CHEST RECORD (#2351). Asked once, as this
    block loads, through __thornswoodRelease, with the list Delete-Person.ps1
    wrote. A
    chest's reservation keeps the character it paid by form id (actor); that
    becomes 0. The reservation itself stays, with its time, tier, gold and
    goods: it is what keeps the chest from paying twice while its place is
    open, and every pile it records was paid. So the
    record still adds up and only the name is off it. Saved like a
    reservation, durably before it is used. A server where the rewards are not
    kept (not main or dev) has nothing to release; one whose ledger could not
    be read says so, and the list waits.
  */
  function release(who) {
    var c = { chests: 0 };
    if (!active) { return { counts: c, saved: false }; }
    if (!storage || !ledger) { return { counts: c, saved: true }; }
    var next = JSON.parse(JSON.stringify(ledger));
    Object.keys(next.entries).forEach(function (key) {
      var e = next.entries[key];
      // A deleted character's tier 1 runs go with them (#8103).
      if (e && e.kind === 'runs') {
        if (e.actor > 0 && who.actor(e.actor)) { delete next.entries[key]; c.runs = (c.runs || 0) + 1; }
        return;
      }
      // So does what they found by the roads.
      if (e && (e.kind === 'roads' || e.kind === 'road')) {
        if (who.actor(e.actor)) { delete next.entries[key]; c.roads = (c.roads || 0) + 1; }
        return;
      }
      // A one-of-a-kind item goes home from a deleted character's pack; one they had put away stays where it is, with no name on it.
      if (e && e.kind === 'unique') {
        if (e.was && who.actor(e.was)) { delete e.was; c.uniques = (c.uniques || 0) + 1; }
        if (e.actor > 0 && who.actor(e.actor)) {
          if (e.carried) next.entries[key] = { kind: 'unique', actor: 0, at: Date.now(), place: e.place, home: true, news: true };
          else e.actor = 0;
          c.uniques = (c.uniques || 0) + 1;
        }
        return;
      }
      if (!e || key === 'runes' || e.kind === 'body') return;
      if (e.actor > 0 && who.actor(e.actor)) { e.actor = 0; c.chests++; }
    });
    if (!c.chests && !c.runs && !c.uniques && !c.roads) { return { counts: c, saved: true }; }
    try { storage.save(next); } catch (error) {
      console.log('[dungeon] release failed: ' + error);
      return { counts: c, saved: false };
    }
    ledger = next;
    return { counts: c, saved: true };
  }
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('dungeon', release); }

  /*
    A PLACE OPENS AGAIN (dungeon-rest.ts as its turn comes, dungeons.ts as a
    built dungeon's cooldown ends): everything its rooms paid is behind them.
    Each chest rolls afresh, a rune that went off is set again, and a tier 1
    run there is over. A one-of-a-kind item nobody took goes with its chest's
    roll, so it may be made again (#8114).
  */
  function opened(rooms) {
    if (!active || !ledger || !rooms) return false;
    var next = JSON.parse(JSON.stringify(ledger)), changed = false;
    Object.keys(next.entries.runes || {}).forEach(function (room) {
      if (rooms[room]) { delete next.entries.runes[room]; changed = true; }
    });
    Object.keys(next.entries).forEach(function (key) {
      var e = next.entries[key];
      if (!e || key === 'runes') return;
      if (e.kind === 'runs') {
        e.runs.forEach(function (run) { if (rooms[run.place] && !run.over) { run.over = true; changed = true; } });
      } else if (e.kind === undefined && rooms[e.cell]) {
        leftOf(e).items.forEach(function (it) {
          var held = it.unique && next.entries[uniqueKey(it.desc)];
          if (!held || held.actor > 0) return;
          if (held.was) held.home = true;
          else delete next.entries[uniqueKey(it.desc)];
        });
        delete next.entries[key]; changed = true;
      }
    });
    if (!changed) return true;
    try { storage.save(next); } catch (error) { console.log('[dungeon] what was paid could not be put behind it: ' + error); return false; }
    ledger = next;
    return true;
  }
  /* How many chests the ledger says were opened in these rooms since the place opened. */
  function chestsOpened(rooms) {
    if (!ledger || !rooms) return 0;
    return Object.keys(ledger.entries).filter(function (key) {
      var e = ledger.entries[key];
      return e && e.kind === undefined && typeof e.cell === 'string' && rooms[e.cell];
    }).length;
  }
  /* Every room with a tier, lower case: the cell table and the tier copies. */
  function tieredCells() { return Object.keys(CELLS).concat(Object.keys(TIER_ROOMS)); }

  g.__thornswoodDungeonLoot = {
    release: release,
    shutdown:function(){active=false;},
    rollBody: rollBody,
    onChest: onChest,
    take: take,
    command: command,
    LOOT_PROPERTY: LOOT_PROPERTY,
    bossesIn: bossesIn,
    isBoss: isBoss,
    UNIQUES: UNIQUES,
    uniqueHolder: uniqueHolder,
    uniquesTick: uniquesTick,
    traded: traded,
    wentOut: wentOut,
    HOME_AFTER_MS: HOME_AFTER_MS,
    RELIC_RENOWN: RELIC_RENOWN,
    onDeath: onDeath,
    onBody: onBody,
    greed: greed, greedCast: greedCast,
    onStand: onStand,
    opened: opened,
    tieredCells: tieredCells,
    chestsOpened: chestsOpened,
    onDestructionStage: onDestructionStage,
    checkRunes: checkRunes,
    showGlow: showGlow,
    chestsPaying: chestsPaying, holdsLoot: holdsLoot,
    roomLoot: function (cell) { return ROOM_LOOT[String(cell).toLowerCase()]; },
    GLOW_PROPERTY: GLOW_PROPERTY,
    tierOf: tierOf,
    roomOfChestOutdoors: roomOfChestOutdoors,
    TIER_PLACES: TIER_PLACES,
    TIER_ENEMIES: TIER_ENEMIES,
    runsLine: runsLine,canEnterManaged:canEnterManaged,reserveManaged:reserveManaged,
    runsRemaining: function (actorId) { return active && ledger ? Math.max(0, TIER1_RUNS - runsOf(actorId).length) : null; },
    TIER1_RUNS: TIER1_RUNS,
    ranksFor: ranksFor,
    goodsFor: goodsFor,
    themeOf: themeOf,
    THEMES: THEMES,
    tuning: tuning,
    tune: tune,
    exclusiveFor: exclusiveFor,
    tomesFor: tomesFor,
    heldLine: heldLine,
    PILES: PILES,
    CHEST_ROOMS: CHEST_ROOMS,
    ROADSIDE: ROADSIDE,
    rollPile: rollPile,
    aged: aged,
    pileKind: pileKind,
    rollDrop: rollDrop,
    enemyKind: enemyKind,
    BODY_GOODS: BODY_GOODS,
    GOLD_DESC: GOLD_DESC,
    TOME_CHANCE: TOME_CHANCE,
    EXCL_CHANCE: EXCL_CHANCE,
    PLANS: PLAN_DOC,
    plansFor: plansFor,
    TOP_TIER: TOP_TIER
  };
})();
// ==== end thornswood dungeon loot ====

/* A trap set off comes back when its room has rested (#8918). The handler
   answers and never refuses: Papyrus OnDestructionStageChanged goes on to the
   reference's own script either way. */
mp['onPapyrusEvent:OnDestructionStageChanged'] = guard('onPapyrusEvent:OnDestructionStageChanged', function (refrId, oldStage) {
  var loot = globalThis.__thornswoodDungeonLoot;
  if (loot && typeof loot.onDestructionStage === 'function') loot.onDestructionStage(refrId, oldStage);
  return true;
});

