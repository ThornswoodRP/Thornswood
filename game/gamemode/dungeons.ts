/* The placed actors and chests of each dungeon tier copy (#8100, #8101): original (lower case) -> tier -> copy.
   Written by scripts\dev\Build-DungeonCopyRefs.py into its table file, out of Thornswood-Content.esp. */
const DUNGEON_COPY_REFS = table('DUNGEON_COPY_REFS');
// ==== thornswood dungeons ====
/*
  BUILT DUNGEONS: A PLACE ANYBODY MAY TURN INTO A DUNGEON, WITH ENEMIES THE
  SERVER SPAWNS, CHESTS THAT OPEN WHEN IT IS CLEARED, AND A COOLDOWN.

  The dungeon part of the bought Server Mechanics package (14 Dec 2026;
  Patrick's answer that day is that its licence covers this repository).
  Its server half is DungeonManager, DungeonEngine, the layout, validation
  and vanilla-actor modules, the shared dungeon types and the dungeon
  panels; its client half the zone title (DungeonZoneTitle and its
  reducer) and the walk-through validation service. Patrick's answers for
  Thornswood, 14 Dec 2026:
    - enemies are spawned by the server ("spawned"), not placed references;
    - anybody may build a dungeon ("any"), not staff only;
    - the dungeon panels are plain HTML in game/ui, not the package's React.
  So the package's owner-only plugin scan becomes building by hand: a
  builder stands where an enemy should wait and says so, presses E on the
  chests that pay, walks it once to check every point, and turns it on.

  WHAT EACH PART OF THE PACKAGE BECAME HERE:
    DungeonEngine (engine.ts)        ported whole: runs, slots, the spawn
        budget, suspension when nobody is near, defeat, grants rolled once
        per run from a seed, cooldown, faulted runs. Its saves are this
        block's file write, which is synchronous here, so the async fences
        collapse into one write and the order is kept.
    shared/dungeonRuntime            validateDefinition and resolveCombat,
        with tiers 1 to 5 (Thornswood's five, #8102) where the package had 3.
    shared/dungeonContent, Themes    the themes, the loot tiers and their
        checks, and the monster policy (no people, no Dragon Priest, Dwemer
        machines only in a Dwarven ruin), ported whole.
    layout.ts                        applyDungeonPool ported whole; the
        discovered-layout builder became the builder's own points (each
        point a section, joined to the one before it, so the spawn order
        and the "nearby sections" prefetch read the walk).
    validation.ts                    the session, its 15-minute limit, its
        progress and the layout proof hash, ported. Each point and chest
        near the builder is put to the game in a dungeonProbeChallenge, six
        at a time, and the game's dungeonValidationService (the fork's
        client) answers for it in ownerPanelDungeonProbeResult: an enemy
        point has room when Skyrim Platform's checkDungeonGeometry finds
        floor, support and headroom for the monster that waits there
        (MONSTERS' sizes), and a chest when somebody can stand at one of
        its sides. A point with no room is left out of the dungeon and the
        panel says why. These two packets are the only ones the block uses:
        the panel and the zone title go to the page as owner-only
        properties.
    vanilla.ts                       ported: placed enemies of the world
        near a point, found on the walk, are switched off while the dungeon
        runs and back on when it stops, each with a marker saying whose.
    catalogScan / dungeonCatalog     the scan reads plugin files in a child
        process. Here an admin's Draft the dungeon places makes a disabled
        draft for every interior the dungeon loot block gives a tier, which
        is the load order already read once (BUILDING_BY_DOOR and its
        tiers); nobody's points or settings are touched.
    the Postgres repository          private/dungeons.json, written whole
        (mp.writeFileWhole) with a revision, the way the Esc menu keeps
        private/gameplay-settings.json; a file that does not read turns the
        director and every change off until it is fixed.
    DungeonPanelSystem               /dungeons lines from game/ui/thornswood-dungeons.js
        through thornswoodNet.say; nothing custom.
    the zone title                   the owner-only property
        thornswoodDungeonZone, drawn by the same page.
    the reward containers            a chest's inventory set by the
        server with a private.thornswoodDungeonReward marker; the chest stays
        shut (onActivate) until its run's grant is opened.
    roles                            builders run their own dungeons;
        admins (the package's owner and admin tiers: Thornswood has no
        owner tier apart from admin) run anybody's, the themes and loot
        tiers, the bulk settings, the draft scan and the recovery of a
        failed run; staff may teleport to a dungeon.

  ENGINE WORK, stubbed behind a check (ENGINE below; each is used the day
  the fork has it, and is listed in the pull request):
    mp.configureDungeonReward  the package's native reward container
        (one changeform edit for inventory and marker, and the activation
        gate). Until then two writes and the onActivate gate here.
    mp.setNpcCombatStats       a spawn's exact health and damage. Until
        then the dungeon's tier goes on through setNpcDifficultyTier.
    mp.getPersistenceCapabilities and durable fences: not in the fork; the
        file and the changeforms are written apart, and every reward step
        is idempotent by its marker so a restart between them repeats it.

  The lines (sent by the panel, never typed, except /dungeons alone, which
  opens it):
    /dungeons                         the panel
    /dungeons view [id] [search]      the panel, on one dungeon
    /dungeons create <kind> <name>    a draft where you stand
    /dungeons point <id> <rev> [normal|elite|boss]   an enemy where you stand
    /dungeons unpoint <id> <rev> <slot>
    /dungeons chest <id> <rev>        the next chest you press is a reward chest
    /dungeons unchest <id> <rev> <chest>
    /dungeons theme <id> <rev> <themeId>
    /dungeons set <id> <rev> key=value ...
    /dungeons validate <id> <rev>  /dungeons stop
    /dungeons enable <id> <rev>  /dungeons disable <id> <rev>  /dungeons delete <id> <rev>
    /dungeons teleport <id>           staff
    /dungeons recover <id> <rev> yes  admins: back up and close a failed run
    /dungeons bulk <search> key=value ...    admins
    /dungeons scan                    admins
    /dungeons themesave <rev> <id> <dwarven 0|1> <monster,monster> <name...>   admins
    /dungeons themedelete <rev> <id>                                          admins
    /dungeons tiersave <rev> <tier> <chest|barrel> <fill> <fallback> <item:min:max:chance,...>   admins
*/
(function () {
  'use strict';
  var g = globalThis;

  var FILE = 'dungeons.json';
  var ZONE_PROPERTY = 'thornswoodDungeonZone';
  var PANEL_PROPERTY = 'thornswoodDungeons';
  var ACTOR_MARK = 'private.thornswoodDungeonActor';
  var REWARD_MARK = 'private.thornswoodDungeonReward';
  var SUPPRESSED_MARK = 'private.thornswoodDungeonSuppressed';
  var TICK_MS = 1000;
  var TOP_TIER = 5;
  var MAX_OWN = 5;              // drafts one builder may hold
  var MAX_ALL = 500;
  var MAX_POINTS = 64;          // a built dungeon's enemy points
  var MAX_CHESTS = 24;
  var POINT_RADIUS = 512;       // a point's section
  var PROBE_REACH = 3072;       // a point this near the builder is put to the game
  var MOVED = 256;              // how far they go before a point not loaded is asked again
  var PROBE_BATCH = 6;
  var VALIDATION_MS = 15 * 60 * 1000;
  var DEFAULT_MAX_ALIVE = 24;
  var POLICY_VERSION = 3;
  var MAX_LOOT_TIER = 999, MAX_LOOT_TIERS = 32;
  var FIREWOOD = 0x0006f993;
  var KINDS = ['mine', 'cave', 'nordic_ruin', 'dwarven_ruin', 'fort', 'crypt', 'dungeon', 'unknown'];
  var KIND_WORDS = { mine: 'Mine', cave: 'Cave', nordic_ruin: 'Nordic ruin', dwarven_ruin: 'Dwarven ruin', fort: 'Fort',
                     crypt: 'Crypt', dungeon: 'Dungeon', unknown: 'Unknown' };
  /*
    The package's monster-spawns.json, with Thornswood's own records: the
    placed NPC records of the load order (game/data/NPC-SPAWNS.csv, read 15
    Dec 2026). The package's draugr_melee, draugr_archer and
    skeleton_swordsman have no separate records there, so the undead pool
    takes Draugr, Restless Draugr and Skeleton; draugr_boss is the Draugr
    Overlord.

    radius and height are the room each one takes up, in game units: the BBX
    box of its skeleton.nif, which the game sizes a creature by, as
    scripts/dev/List-ModelNodes.py prints it (read 28 Dec 2026 from the game
    with the mod collection in it). radius is the longer of the box's two
    half sides, since a creature turns; both are times the race's height and
    rounded up. A record that is a list has the biggest of what it gives:
    the large frostbite spider (1.2 times), a draugr woman, a dragon priest
    for the Overlord's height.
  */
  var MONSTERS = {
    frostbite_spider: { name: 'Frostbite Spider', base: '41fb5:Skyrim.esm', family: 'beast', radius: 98, height: 129 },
    skeever: { name: 'Skeever', base: '23ab7:Skyrim.esm', family: 'beast', radius: 63, height: 57 },
    troll: { name: 'Troll', base: '23aba:Skyrim.esm', family: 'beast', radius: 40, height: 128 },
    draugr: { name: 'Draugr', base: '567c8:Skyrim.esm', family: 'undead', radius: 35, height: 146 },
    restless_draugr: { name: 'Restless Draugr', base: '1e7ac:Skyrim.esm', family: 'undead', radius: 35, height: 146 },
    skeleton: { name: 'Skeleton', base: 'bccc7:Skyrim.esm', family: 'undead', radius: 35, height: 146 },
    draugr_boss: { name: 'Draugr Overlord', base: 'b7988:Skyrim.esm', family: 'undead', radius: 35, height: 150 },
    dwarven_spider: { name: 'Dwarven Spider', base: '10ee4d:Skyrim.esm', family: 'dwemer', radius: 45, height: 60 },
    dwarven_sphere: { name: 'Dwarven Sphere', base: '10ee51:Skyrim.esm', family: 'dwemer', radius: 40, height: 128 },
    dwarven_centurion: { name: 'Dwarven Centurion', base: '10fce7:Skyrim.esm', family: 'dwemer', radius: 64, height: 224 }
  };
  var DEFAULT_POOLS = {
    dwemer: ['dwarven_spider', 'dwarven_sphere', 'dwarven_centurion'],
    undead: ['draugr', 'restless_draugr', 'skeleton', 'draugr_boss'],
    cave: ['frostbite_spider', 'skeever', 'troll']
  };
  var THEME_NAMES = { cave: 'Cave creatures', undead: 'Undead', dwemer: 'Dwemer machines' };
  var SETTINGS = {
    tier: { min: 1, max: TOP_TIER, integer: true, label: 'Tier' },
    maxAlive: { min: 1, max: 24, integer: true, label: 'Alive at once' },
    activationDistance: { min: 256, max: 8192, integer: true, label: 'Wakes within (units)' },
    suspendAfterSeconds: { min: 1, max: 86400, integer: true, label: 'Sleeps after (seconds)' },
    cooldownMinSeconds: { min: 0, max: 86400, integer: true, label: 'Shortest cooldown (seconds)' },
    cooldownMaxSeconds: { min: 0, max: 86400, integer: true, label: 'Longest cooldown (seconds)' },
    healthMultiplier: { min: 0.1, max: 20, integer: false, label: 'Health multiplier' },
    damageMultiplier: { min: 0.1, max: 20, integer: false, label: 'Damage multiplier' },
    chestLootTier: { min: 1, max: MAX_LOOT_TIER, integer: true, label: 'Chest loot tier' },
    barrelLootTier: { min: 1, max: MAX_LOOT_TIER, integer: true, label: 'Barrel loot tier' }
  };
  var BULK_KEYS = ['tier', 'healthMultiplier', 'damageMultiplier', 'chestLootTier', 'barrelLootTier', 'enabled'];

  /* The engine natives the package needs and the fork does not have yet.
     Asked with `in`, which does not read the method: the stand-in server
     (tests/stand-in-server.js) counts every read of a name the engine
     lacks as a call the gamemode would make on it. */
  function hasNative(name) { return (name in mp) && typeof mp[name] === 'function'; }
  var ENGINE = {
    reward: function () { return hasNative('configureDungeonReward'); },
    combat: function () { return hasNative('setNpcCombatStats'); },
    fences: function () { return hasNative('getPersistenceCapabilities'); }
    // sp.checkDungeonGeometry is a client native, so it is not in this list:
    // a game without it says so in its answer, which stops the walk.
  };

  if (g.__thornswoodDungeons && g.__thornswoodDungeons.shutdown) { try { g.__thornswoodDungeons.shutdown(); } catch (e) { try { log('[dungeons] the last load did not stop cleanly:', e); } catch (eLog) { /* no log to say it in */ } } }

  function dlog() {
    var a = ['[dungeons]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { log.apply(null, a); } catch (e) { try { console.log(a.join(' ')); } catch (e2) { /* neither log takes it: nowhere left to say it */ } }
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function dist2(a, b) { var s = 0; for (var i = 0; i < 3; i++) { s += (a[i] - b[i]) * (a[i] - b[i]); } return s; }
  function vector(v) { return Array.isArray(v) && v.length === 3 && v.every(function (n) { return typeof n === 'number' && isFinite(n); }); }
  function text(v, max) { return typeof v === 'string' && v.length > 0 && v.length <= (max || 240); }
  function bounded(n, a, b) { return typeof n === 'number' && isFinite(n) && n >= a && n <= b; }
  function int(n) { return typeof n === 'number' && Math.floor(n) === n && isFinite(n); }
  function uniq(list) { var s = {}; return list.filter(function (x) { if (own(s, x)) { return false; } s[x] = true; return true; }); }
  function cryptoOf() { try { return require('crypto'); } catch (e) { return null; } }
  function sha(value) {
    var c = cryptoOf();
    var s = typeof value === 'string' ? value : JSON.stringify(value);
    if (c) { return c.createHash('sha256').update(s).digest('hex'); }
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 16777619); }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function newId() {
    var c = cryptoOf();
    if (c && c.randomUUID) { return c.randomUUID(); }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  /* The package's seededRandom: one run's rolls are the same every time they are made. */
  function seededRandom(seed) {
    var state = 2166136261;
    for (var i = 0; i < seed.length; i++) { state = Math.imul(state ^ seed.charCodeAt(i), 16777619); }
    return function () { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  }
  function rollLootTable(items, random) {
    var rolls = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (random() >= it.chance) { continue; }
      var count = it.minCount + Math.floor(random() * (it.maxCount - it.minCount + 1));
      rolls.push({ baseId: it.baseId, count: Math.min(it.maxCount, Math.max(it.minCount, count)) });
    }
    return rolls;
  }
  function weightedPick(keys, weights, random) {
    if (!keys.length) { return ''; }
    var total = 0;
    var w = keys.map(function (k) { var n = Number(weights && weights[k]); n = isFinite(n) && n > 0 ? n : 0; total += n; return n; });
    if (!weights || total <= 0) { return keys[Math.floor(random() * keys.length)]; }
    var t = random() * total;
    for (var i = 0; i < keys.length; i++) { t -= w[i]; if (t < 0) { return keys[i]; } }
    return keys[keys.length - 1];
  }
  function idOfDesc(desc) { try { return Number(mp.getIdFromDesc(desc)) || 0; } catch (e) { return 0; } }
  function descOf(id) { try { return String(mp.getDescFromId(id)); } catch (e) { return ''; } }
  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function online() { try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; } }
  function cellOf(id) { try { return String(mp.get(id, 'worldOrCellDesc') || ''); } catch (e) { return ''; } }
  function posOf(id) { try { var p = mp.get(id, 'pos'); return vector(p) ? [p[0], p[1], p[2]] : null; } catch (e) { return null; } }
  function nameOf(actorId) {
    try { var ap = mp.get(actorId, 'appearance'); return String((ap && ap.name) || '').slice(0, 60); } catch (e) { return ''; }
  }
  function isExterior(cell) {
    try { return typeof WORLDSPACES !== 'undefined' && WORLDSPACES.has(cell); } catch (e) { return false; }
  }
  function tell(pid, line) {
    var t = g.__thornswoodToProfile;
    if (t && pid && line) { try { t(pid, line); } catch (e) { dlog('could not tell profile', pid + ':', e); } }
  }

  // ------------------------------------------------------------ who may --
  function commandRoles() { return g.__thornswoodCommandRoles || null; }
  function isDungeonAdmin(pid) { var r = commandRoles(); try { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'world','admin'):!!(pid && r && r.admin && r.admin(pid)); } catch (e) { return false; } }
  function isDungeonStaff(pid) { var r = commandRoles(); try { return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'world','staff'):!!(pid && r && r.staff && r.staff(pid)); } catch (e) { return false; } }
  /* A builder runs their own dungeon, an admin anybody's. */
  function mayManage(pid, d) { return !!d && !!pid && (isDungeonAdmin(pid) || (d.owner && d.owner.profile === pid)); }

  // ------------------------------------------------------------ the monster policy (dungeonThemes) --
  function dungeonTheme(kind) {
    if (kind === 'dwarven_ruin') { return 'dwemer'; }
    if (kind === 'nordic_ruin' || kind === 'crypt') { return 'undead'; }
    return 'cave';
  }
  function monsterAllowed(key, kind, m) {
    m = m || MONSTERS[key];
    var identity = lower(key + ' ' + ((m && m.editorId) || '')).replace(/[^a-z0-9]/g, '');
    if (identity.indexOf('dragonpriest') >= 0 || (m && m.eligible === false)) { return false; }
    if (/bandit|forsworn|necromancer|warlock|vampire|dremora|soldier|mercenary|thalmor/.test(identity) ||
        (m && (m.family === 'bandit' || m.family === 'humanoid'))) { return false; }
    var dwemer = /^(dwarven|dwemer)[_-]/i.test(key) || (m && m.family === 'dwemer');
    return !dwemer || kind === 'dwarven_ruin';
  }
  function assertMonsterPolicy(d) {
    var keys = uniq(d.monsters.concat(d.slots.map(function (s) { return s.monsterKey; })));
    for (var i = 0; i < keys.length; i++) {
      if (!own(MONSTERS, keys[i]) || !monsterAllowed(keys[i], d.kind)) {
        throw new Error('Dungeon monster is forbidden for this location: ' + keys[i] + '; update its pool and validate again');
      }
    }
  }

  // ------------------------------------------------------------ content (dungeonContent) --
  function validLootTier(t) { return int(t) && t >= 1 && t <= MAX_LOOT_TIER; }
  function newLootTier(tier) {
    if (!validLootTier(tier)) { throw new Error('Invalid loot tier'); }
    var profile = function () { return { fillChance: 0.9, items: [], fallback: { baseId: FIREWOOD, count: 1 } }; };
    return { tier: tier, chest: profile(), barrel: profile() };
  }
  function defaultContent() {
    return { version: 1, revision: 1,
      themes: Object.keys(DEFAULT_POOLS).map(function (id) {
        return { id: id, name: THEME_NAMES[id], monsters: DEFAULT_POOLS[id].slice(), dwarvenOnly: id === 'dwemer' };
      }),
      lootTiers: [1, 2, 3].map(newLootTier) };
  }
  function validateContent(c) {
    var entry = function (e) { return e && int(e.baseId) && e.baseId > 0 && e.baseId <= 0xffffffff && int(e.count) && e.count >= 1 && e.count <= 1000000; };
    if (!c || c.version !== 1 || !int(c.revision) || c.revision < 1 || !Array.isArray(c.themes) || c.themes.length > 512 ||
        !Array.isArray(c.lootTiers) || !c.lootTiers.length || c.lootTiers.length > MAX_LOOT_TIERS) { throw new Error('Invalid dungeon content'); }
    if (uniq(c.themes.map(function (t) { return t.id; })).length !== c.themes.length) { throw new Error('Duplicate dungeon theme'); }
    c.themes.forEach(function (t) {
      if (!text(t.id, 80) || !/^[-a-zA-Z0-9_:]+$/.test(t.id) || !text(t.name, 100) || !String(t.name).trim() || typeof t.dwarvenOnly !== 'boolean' ||
          !Array.isArray(t.monsters) || t.monsters.length > 128 || uniq(t.monsters).length !== t.monsters.length ||
          !t.monsters.every(function (k) { return text(k, 80); })) { throw new Error('Invalid dungeon theme'); }
    });
    if (uniq(c.lootTiers.map(function (t) { return t.tier; })).length !== c.lootTiers.length) { throw new Error('Duplicate loot tier'); }
    c.lootTiers.forEach(function (t) {
      if (!validLootTier(t.tier)) { throw new Error('Invalid loot tier'); }
      [t.chest, t.barrel].forEach(function (p) {
        if (!p || !bounded(p.fillChance, 0, 1) || !entry(p.fallback) || !Array.isArray(p.items) || p.items.length > 24) {
          throw new Error('Invalid container loot profile');
        }
        p.items.forEach(function (i) {
          if (!entry({ baseId: i.baseId, count: i.minCount }) || !int(i.maxCount) || i.maxCount < i.minCount || i.maxCount > 1000000 ||
              !bounded(i.chance, 0, 1) || (i.name !== undefined && !text(i.name, 100))) { throw new Error('Invalid container loot item'); }
        });
      });
    });
  }
  /* Impossible tier payouts are refused before combat, not at the clear. */
  function assertLootCapacity(d, profiles) {
    ['chest', 'barrel'].forEach(function (kind) {
      if (!d.chests.some(function (c) { return (c.kind || 'chest') === kind; })) { return; }
      var p = profiles[kind], possible = {};
      if (p.fillChance > 0) {
        p.items.forEach(function (i) { if (i.chance > 0) { possible[i.baseId] = (possible[i.baseId] || 0) + i.maxCount; } });
        if (p.items.every(function (i) { return i.chance < 1; })) {
          possible[p.fallback.baseId] = Math.max(possible[p.fallback.baseId] || 0, p.fallback.count);
        }
      }
      var keys = Object.keys(possible);
      if (keys.length > 64 || keys.some(function (k) { return possible[k] > 1000000; })) {
        throw new Error(d.name + ' exceeds the loot tier limit of 64 item types per container and 1,000,000 of each.');
      }
    });
  }

  // ------------------------------------------------------------ definitions (dungeonRuntime) --
  function validateDefinition(v) {
    if (!v || v.version !== 1 || !text(v.id) || !text(v.name) || typeof v.enabled !== 'boolean' || typeof v.verified !== 'boolean' ||
        !int(v.revision) || v.revision < 1 || !(int(v.tier) && v.tier >= 1 && v.tier <= TOP_TIER)) { throw new Error('Invalid dungeon identity'); }
    if(v.offeredTiers!==undefined && (!Array.isArray(v.offeredTiers)||!v.offeredTiers.length||
        v.offeredTiers.some(t=>!int(t)||t<1||t>TOP_TIER)||uniq(v.offeredTiers).length!==v.offeredTiers.length||
        v.offeredTiers.indexOf(v.tier)<0))throw new Error('Invalid offered dungeon tiers');
    if (!bounded(v.maxAlive, 1, 24) || !int(v.maxAlive) || !bounded(v.activationDistance, 256, 8192) ||
        !bounded(v.suspendAfterMs, 1000, 86400000) || !bounded(v.cooldownMinSeconds, 0, 86400) ||
        !bounded(v.cooldownMaxSeconds, v.cooldownMinSeconds, 86400) || !bounded(v.healthMultiplier, 0.1, 20) ||
        !bounded(v.damageMultiplier, 0.1, 20)) { throw new Error('Invalid dungeon limits'); }
    if (!Array.isArray(v.segments) || v.segments.length > 4096 || !Array.isArray(v.slots) || v.slots.length > 10000 ||
        !Array.isArray(v.chests) || v.chests.length > 1000 || !Array.isArray(v.monsters) || v.monsters.length > 128 ||
        !Array.isArray(v.warnings) || v.warnings.length > 64 || !v.warnings.every(function (w) { return text(w); }) ||
        !v.monsterOverrides || typeof v.monsterOverrides !== 'object' || Array.isArray(v.monsterOverrides) ||
        !v.monsterWeights || typeof v.monsterWeights !== 'object' || Array.isArray(v.monsterWeights) ||
        !v.monsters.every(function (k) { return text(k); }) || uniq(v.monsters).length !== v.monsters.length) {
      throw new Error('Invalid dungeon collections');
    }
    var segs = {};
    v.segments.forEach(function (s) { segs[s.id] = s; });
    if (Object.keys(segs).length !== v.segments.length || uniq(v.slots.map(function (s) { return s.id; })).length !== v.slots.length ||
        uniq(v.chests.map(function (c) { return c.id; })).length !== v.chests.length) { throw new Error('Duplicate dungeon identities'); }
    v.segments.forEach(function (s) {
      if (!text(s.id) || !text(s.cell) || !vector(s.center) || !bounded(s.radius, 64, 8192) ||
          (s.interior !== undefined && typeof s.interior !== 'boolean') || !Array.isArray(s.neighbors) ||
          s.neighbors.some(function (id) { return !own(segs, id); })) { throw new Error('Invalid dungeon segment'); }
    });
    v.slots.forEach(function (s) {
      if (!text(s.id) || !own(segs, s.segment) || !text(s.monsterKey) || !text(s.cell) || segs[s.segment].cell !== s.cell ||
          !vector(s.pos) || !vector(s.angle) || v.monsters.indexOf(s.monsterKey) < 0 || typeof s.required !== 'boolean' ||
          ['normal', 'elite', 'boss'].indexOf(s.role) < 0) { throw new Error('Invalid dungeon slot'); }
    });
    if ((v.themeId !== undefined && !text(v.themeId, 80)) ||
        [v.chestLootTier, v.barrelLootTier].some(function (t) { return t !== undefined && !validLootTier(t); })) {
      throw new Error('Invalid dungeon content selection');
    }
    v.chests.forEach(function (c) {
      if (!text(c.id) || !text(c.cell) || !vector(c.pos) || typeof c.main !== 'boolean' ||
          (c.kind !== undefined && ['chest', 'barrel'].indexOf(c.kind) < 0) || (c.kind === 'barrel' && c.main)) { throw new Error('Invalid dungeon chest'); }
    });
    [v.nativeActors, v.replacementActors].forEach(function (list) {
      if (list === undefined) { return; }
      if (!Array.isArray(list) || list.length > 4096 || uniq(list.map(function (a) { return a.id; })).length !== list.length ||
          list.some(function (a) { return !text(a.id) || !text(a.base) || !text(a.cell) || !vector(a.pos) || typeof a.protected !== 'boolean'; })) {
        throw new Error('Invalid dungeon native actor plan');
      }
    });
    Object.keys(v.monsterOverrides).forEach(function (k) {
      var s = v.monsterOverrides[k];
      if (v.monsters.indexOf(k) < 0 || !s || (s.healthMultiplier !== undefined && !bounded(s.healthMultiplier, 0.1, 100)) ||
          (s.damageMultiplier !== undefined && !bounded(s.damageMultiplier, 0.1, 100))) { throw new Error('Invalid dungeon monster override'); }
    });
    Object.keys(v.monsterWeights).forEach(function (k) {
      if (v.monsters.indexOf(k) < 0 || !bounded(v.monsterWeights[k], 0, 10000)) { throw new Error('Invalid dungeon monster weight'); }
    });
    if (v.owner !== undefined && (!v.owner || !int(v.owner.profile) || v.owner.profile < 0)) { throw new Error('Invalid dungeon builder'); }
    if (v.enabled && (!v.verified || !v.slots.some(function (s) { return s.required; }) || !v.chests.length)) {
      throw new Error('Dungeon layout must be verified before activation');
    }
  }
  /*
    The package's resolveDungeonCombat, as multipliers: the fork has no
    per-actor health or damage yet (ENGINE.combat), so the pinned stats are
    the multipliers a spawn gets, boss 1.5 and elite 1.2 times.
  */
  function resolveCombat(d, key, role) {
    var roleMul = role === 'boss' ? 1.5 : role === 'elite' ? 1.2 : 1;
    var exact = d.monsterOverrides[key] || {};
    var out = {
      healthMultiplier: exact.healthMultiplier !== undefined ? exact.healthMultiplier : Math.round(d.healthMultiplier * roleMul * 100) / 100,
      damageMultiplier: exact.damageMultiplier !== undefined ? exact.damageMultiplier : Math.round(d.damageMultiplier * roleMul * 100) / 100
    };
    if (!bounded(out.healthMultiplier, 0.1, 100) || !bounded(out.damageMultiplier, 0.1, 100)) { throw new Error('Invalid resolved combat: ' + key); }
    return out;
  }

  // ------------------------------------------------------------ layout (layout.ts) --
  function sortObjects(value) {
    if (Array.isArray(value)) { return value.map(sortObjects); }
    if (!value || typeof value !== 'object') { return value; }
    var out = {};
    Object.keys(value).sort().forEach(function (k) { out[k] = sortObjects(value[k]); });
    return out;
  }
  function layoutHash(d) {
    return sha(JSON.stringify(sortObjects({ source: d.sourceHash, manifest: d.manifestHash, segments: d.segments,
      slots: d.slots, chests: d.chests, actors: d.replacementActors || [] })));
  }
  function assertProof(d) {
    var p = d.validation;
    if (d.verified && p && p.version === 2 && p.sourceHash === d.sourceHash && p.layoutHash === layoutHash(d)) { return; }
    throw new Error('Dungeon layout needs a current in-game validation');
  }
  /* A changed layout is a new source, and its last walk no longer counts. */
  function relayout(d) {
    d.sourceHash = sha({ policy: POLICY_VERSION, segments: d.segments, slots: d.slots.map(function (s) { return [s.id, s.cell, s.pos, s.role]; }),
      chests: d.chests });
    d.verified = false; delete d.validation; d.replacementActors = [];
    d.warnings = uniq(d.warnings.filter(function (w) { return w !== 'navigation_layout_required' && w !== 'no_safe_reward_chest'; })
      .concat(['native_geometry_validation_required']));
    if (!d.slots.length) { d.warnings.push('navigation_layout_required'); }
    if (!d.chests.length) { d.warnings.push('no_safe_reward_chest'); }
    d.warnings = uniq(d.warnings);
  }
  function applyPool(d, keys) {
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 128 || uniq(keys).length !== keys.length ||
        keys.some(function (k) { return typeof k !== 'string' || !own(MONSTERS, k) || !monsterAllowed(k, d.kind); })) {
      throw new Error('That monster pool cannot be used here (no people and no Dragon Priest; Dwemer machines only in a Dwarven ruin).');
    }
    d.monsters = keys.slice(); d.poolCustomized = true;
    var keep = function (o) { var n = {}; Object.keys(o).forEach(function (k) { if (keys.indexOf(k) >= 0) { n[k] = o[k]; } }); return n; };
    d.monsterWeights = keep(d.monsterWeights); d.monsterOverrides = keep(d.monsterOverrides);
    d.slots = d.slots.map(function (s) {
      var bosses = keys.filter(function (k) { return /boss|centurion|lurker/.test(k); });
      var pool = s.role === 'boss' && bosses.length ? bosses : keys.filter(function (k) { return s.role === 'boss' || !/boss|centurion|lurker/.test(k); });
      if (!pool.length) { pool = keys; }
      var r = function () { return parseInt(sha(d.id + ':' + s.id).slice(0, 8), 16) / 0x100000000; };
      var out = clone(s); out.monsterKey = weightedPick(pool, d.monsterWeights, r); return out;
    });
    relayout(d);
  }

  // ------------------------------------------------------------ the store --
  var store = g.__thornswoodDungeonStore || null;
  function privFile(name) {
    var priv = 'private';
    try { var st = mp.getServerSettings(); if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; } } catch (e) { dlog('the server settings did not read, so the file is in private:', e); }
    return priv.replace(/[\\/]+$/, '') + '/' + name;
  }
  function fsOf() { try { return typeof require === 'function' ? require('fs') : null; } catch (e) { return null; } }
  function manifest() {
    try { return sha((mp.getEspmLoadOrder() || []).map(function (n) { return lower(String(n).replace(/\\/g, '/').split('/').pop()); })); }
    catch (e) { return ''; }
  }
  function load() {
    var s = { revision: 0, content: defaultContent(), definitions: [], runs: [], error: '' };
    var fs = fsOf(), file = privFile(FILE), raw = null;
    if (!fs) { return s; }
    try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { s.error = 'The dungeon file could not be read, so dungeons are off until it is fixed.'; dlog('could not read', file + ':', e); }
      return s;
    }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !int(doc.revision) || !Array.isArray(doc.definitions) || !Array.isArray(doc.runs)) { throw new Error('not version 1'); }
      validateContent(doc.content);
      doc.definitions.forEach(validateDefinition);
      doc.runs.forEach(function (r) { validateDefinition(r.definition); });
      s.revision = doc.revision; s.content = doc.content; s.definitions = doc.definitions; s.runs = doc.runs;
    } catch (e2) {
      s.error = 'The dungeon file is refused (' + String(e2 && e2.message || e2) + ') and kept as it was. Dungeons are off until it is fixed.';
      dlog(file, 'is refused:', String(e2 && e2.message || e2));
    }
    return s;
  }
  /* The whole file, every change. A throw is the package's failed save: the caller does not change its memory. */
  function persist() {
    if (store.error) { throw new Error(store.error); }
    var doc = { version: 1, revision: store.revision + 1, savedAt: new Date().toISOString(), content: store.content,
      definitions: Array.from(engine.definitions.values()), runs: Array.from(engine.runs.values()) };
    var file = privFile(FILE), fs = fsOf();
    if (fs) { var dir = file.slice(0, file.lastIndexOf('/')); if (dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { dlog('the private folder could not be made, so the write below says why:', e); } } }
    mp.writeFileWhole(file, JSON.stringify(doc));
    store.revision = doc.revision;
  }

  // ------------------------------------------------------------ the spawner --
  var spawnSeq = 0;
  function readMark(id) { try { return mp.get(id, ACTOR_MARK) || null; } catch (e) { return null; } }
  function matches(id, instance, expected) {
    try { if (mp.get(id, 'type') !== 'MpActor') { return false; } } catch (e) { return false; }
    var m = readMark(id);
    return !!m && m.instance === instance && (!expected || (m.runId === expected.runId && m.slotId === expected.slotId));
  }
  var spawner = {
    canSpawn: function () { return !store.error; },
    spawn: function (slot, state, runId) {
      var monster = MONSTERS[slot.monsterKey];
      var baseId = monster ? idOfDesc(monster.base) : 0;
      if (!baseId) { throw new Error('Dungeon monster cannot be resolved: ' + slot.monsterKey); }
      var rec = null;
      try { rec = (mp.lookupEspmRecordById(baseId) || {}).record || null; } catch (e) { rec = null; }
      if (rec && rec.type && rec.type !== 'NPC_') { throw new Error('Dungeon monster ' + slot.monsterKey + ' is a ' + rec.type + ', not a creature'); }
      var ref = mp.place(baseId);
      try {
        mp.set(ref, 'locationalData', { cellOrWorldDesc: slot.cell, pos: slot.pos.slice(), rot: slot.angle.slice() });
        var instance = runId + ':' + slot.id + ':' + (++spawnSeq) + ':' + Date.now().toString(36);
        mp.set(ref, ACTOR_MARK, { runId: runId, slotId: slot.id, instance: instance });
        var population = g.__thornswoodNpcPopulation;
        // A temporary spawn (#2623): gone at its death's end and at the next start.
        if (population) { mp.set(ref, 'thornswoodNpcCommanded', { run: typeof serverRunId === 'function' ? serverRunId() : 'dungeons' }); }
        if (population && !population.admit(ref, mp.getNpcAIState(ref))) { throw new Error('No population slot for this dungeon enemy'); }
        if (g.__thornswoodNpcRuntime) { g.__thornswoodNpcRuntime.enroll(ref); }
        try { if (typeof mp.setNpcDifficultyTier === 'function') { mp.setNpcDifficultyTier(ref, state.tier || 1); } } catch (eT) { dlog('tier not set on', ref.toString(16) + ':', eT); }
        if (ENGINE.combat()) { mp.setNpcCombatStats(ref, JSON.stringify(state.stats)); }
        if (state.healthRatio < 1) {
          try { mp.set(ref, 'percentages', { health: Math.max(0.05, state.healthRatio), magicka: 1, stamina: 1 }); } catch (eH) { dlog('the health kept for', ref.toString(16), 'was not set, so it comes back whole:', eH); }
        }
        return { id: ref, instance: instance };
      } catch (e) {
        try { mp.destroyActor(ref); } catch (e2) { dlog('a spawn that failed could not be taken away:', Number(ref).toString(16), e2); }
        throw e;
      }
    },
    inspect: function (id, instance, expected) {
      if (!id || !matches(id, instance, expected)) { return undefined; }
      var dead = false, ratio = 1;
      try { dead = mp.get(id, 'isDead') === true; var p = mp.get(id, 'percentages'); if (p && isFinite(p.health)) { ratio = Math.max(0, Math.min(1, p.health)); } }
      catch (e) { return undefined; }
      return { instance: instance, dead: dead, healthRatio: dead ? 0 : ratio };
    },
    destroy: function (id, instance, expected) {
      if (!id || !matches(id, instance, expected)) { return; }
      if (typeof removeSpawned === 'function') { return removeSpawned(id) !== false; }
      try { mp.destroyActor(id); return true; } catch (e) { dlog('could not take away the dungeon enemy', Number(id).toString(16) + ':', e); return false; }
    }
  };

  // ------------------------------------------------------------ the reward chests --
  function chestRef(chest) {
    var id = idOfDesc(chest.id);
    if (!id) { throw new Error('Dungeon chest cannot be resolved: ' + chest.id); }
    return id;
  }
  /* The package's ConfigureDungeonReward, as the gamemode writes it until the engine has it (ENGINE.reward). */
  function rewardCommand(chest, cmd) {
    var id = chestRef(chest);
    if (ENGINE.reward()) { mp.configureDungeonReward(id, JSON.stringify(cmd)); return; }
    var state = null;
    try { state = mp.get(id, REWARD_MARK) || null; } catch (e) { state = null; }
    var current = state && typeof state === 'object' ? state : {};
    if (cmd.operation === 'prepare') {
      if (current.runId === cmd.runId) { return; }  // a retry never clears an applied grant
      mp.set(id, 'inventory', { entries: [] });
      mp.set(id, REWARD_MARK, { runId: cmd.runId, grantId: '', ready: false });
      return;
    }
    if (current.runId !== cmd.runId) { throw new Error('Dungeon reward run mismatch'); }
    if (cmd.operation === 'apply') {
      if (current.grantId === cmd.grantId) { return; }
      if (current.grantId) { throw new Error('Dungeon chest already has a different grant'); }
      if (!Array.isArray(cmd.entries) || cmd.entries.length > 64) { throw new Error('Dungeon reward exceeds entry limit'); }
      mp.set(id, 'inventory', { entries: cmd.entries.map(function (e) { return { baseId: e.baseId, count: e.count }; }) });
      mp.set(id, REWARD_MARK, { runId: cmd.runId, grantId: cmd.grantId, ready: false });
      return;
    }
    if (cmd.operation === 'open') {
      if (current.grantId !== cmd.grantId) { throw new Error('Dungeon grant mismatch'); }
      if (current.ready) { return; }
      mp.set(id, REWARD_MARK, { runId: cmd.runId, grantId: cmd.grantId, ready: true });
      return;
    }
    throw new Error('Unknown dungeon reward operation');
  }
  function containerLootFor(d, content) {
    content = content || store.content;
    var find = function (t) { for (var i = 0; i < content.lootTiers.length; i++) { if (content.lootTiers[i].tier === t) { return content.lootTiers[i]; } } return null; };
    var chest = find(d.chestLootTier || 1), barrel = find(d.barrelLootTier || 1);
    if (!chest || !barrel) { throw new Error('The chosen chest or barrel loot tier is missing. Make it first.'); }
    return { chest: clone(chest.chest), barrel: clone(barrel.barrel) };
  }
  function definitionForTier(def,tier) {
    if(tier===def.tier)return def;
    var next=clone(def);
    next.tier=tier;next.chestLootTier=tier;next.barrelLootTier=tier;
    validateDefinition(next);assertLootCapacity(next,containerLootFor(next));
    return next;
  }
  function offeredTiers(def) {
    // Older builds saved only the starting tier. Honour explicit staff choices,
    // otherwise use the approved copies for this place (#9535).
    var place = !def.offeredTiers && tierPlaceOf(def);
    var choices = def.offeredTiers || (place ? place.tiers.map(Number) : [def.tier]);
    return choices.filter(function(tier){
      try { definitionForTier(def,tier);return true; } catch(e){return false;}
    });
  }
  /*
    THE TIER COPIES (#8100, #8101). Patrick, 6 Dec 2026: one copy of each
    tier per dungeon, live only while somebody is in it; 20 Dec 2026: rebuilt
    on this system, so groups at different tiers are in the same dungeon at
    once. A built dungeon whose every segment is a room of a place in
    game/data/dungeon-tiers.json (the dungeon loot block's TIER_PLACES) runs
    each tier in that tier's own rooms: the place as Skyrim has it is its
    lowest tier, and every other tier is its copy in Thornswood-Content.esp
    (scripts/mods/dungeon_copies.py). So each tier is a run of its own,
    keyed by the dungeon's id and the tier (the lowest keeps the dungeon's
    own id, which is the run the engine starts when somebody walks in), and
    its definition is moved into the copy: every room to the copy's room,
    every chest and placed actor to the copy's, by the table
    scripts/dev/Build-DungeonCopyRefs.py reads out of the plugin
    (DUNGEON_COPY_REFS). Positions stay as they are, since a copy is the same
    rooms with the same things at the same spots. A built dungeon anywhere
    else has one set of rooms, so it runs one tier at a time.
  */
  function tierPlaceOf(def) {
    var l = g.__thornswoodDungeonLoot, places = (l && l.TIER_PLACES) || [];
    if (!def.segments.length || def.segments.some(function (s) { return s.interior === false; })) { return null; }
    for (var i = 0; i < places.length; i++) {
      var place = places[i];
      if (!place.copies || place.tiers.length < 2) { continue; }
      var cells = place.cells.map(lower);
      if (def.segments.every(function (s) { return cells.indexOf(lower(s.cell)) >= 0; })) { return place; }
    }
    return null;
  }
  function baseTier(def) { var place = tierPlaceOf(def); return place ? Number(place.tiers[0]) : def.tier; }
  function runKey(def, tier) {
    var place = tierPlaceOf(def);
    return !place || tier === Number(place.tiers[0]) ? def.id : def.id + '@tier' + tier;
  }
  /* The tiers the door offers: the dungeon's own, and where it has copies, only those its place has rooms for. */
  function entryTiers(def) {
    var place = tierPlaceOf(def), have = place ? place.tiers.map(Number) : null;
    return offeredTiers(def).filter(function (t) { return !have || have.indexOf(t) >= 0; }).sort(function (a, b) { return a - b; });
  }
  /* Every run of a dungeon: its own and each tier copy's. */
  function runsOf(id) {
    return Array.from(engine.runs.values()).filter(function (r) { return r.dungeonId === id || r.definition.copyOf === id; });
  }
  /* A dungeon's rooms, by their lower-case cells. */
  function roomsOf(def) { return uniq(def.segments.filter(function (s) { return s.interior !== false; }).map(function (s) { return lower(s.cell); })); }
  /* Whether staff shut it down (dungeon-rest.ts): nothing but staff opens it. */
  function shutByStaff(def) {
    var resting = g.__thornswoodDungeonRest;
    return !!(resting && resting.builtShut && resting.builtShut(def.copyOf || def.id, roomsOf(def)));
  }
  /* The run staff fill and clear act on: a dungeon's one tier's, else its lowest. */
  function staffRunOf(d) { var t = entryTiers(d); return engine.runs.get(runKey(d, t.length === 1 ? t[0] : baseTier(d))); }
  function copyRefs() {
    if (typeof DUNGEON_COPY_REFS === 'undefined' || !DUNGEON_COPY_REFS) { throw new Error('The table of the dungeon copies is not loaded'); }
    return DUNGEON_COPY_REFS;
  }
  /* The dungeon at a tier in that tier's rooms: definitionForTier, moved into the copy for a higher tier of a place with copies. */
  function inRooms(def, tier) {
    var next = definitionForTier(def, tier), place = tierPlaceOf(def);
    if (!place) { return next; }
    if (place.tiers.map(Number).indexOf(tier) < 0) { throw new Error('This place has no rooms for tier ' + tier + '.'); }
    if (tier === Number(place.tiers[0])) { return next; }
    next = clone(next);
    var made = (place.copies[String(tier)] || {}).cells || {}, rooms = {}, refs = copyRefs();
    Object.keys(made).forEach(function (c) { rooms[lower(c)] = descOf(idOfDesc(made[c])); });
    var room = function (c) {
      var to = rooms[lower(c)];
      if (!to) { throw new Error('Room ' + c + ' has no tier ' + tier + ' copy'); }
      return to;
    };
    var ref = function (d) {
      var to = own(refs, lower(d)) ? refs[lower(d)][String(tier)] : '', id = to ? idOfDesc(to) : 0;
      if (!id) { throw new Error(d + ' has no tier ' + tier + ' copy'); }
      return descOf(id);
    };
    next.id = runKey(def, tier); next.copyOf = def.id;
    next.segments.forEach(function (s) { s.cell = room(s.cell); });
    next.slots.forEach(function (s) { s.cell = room(s.cell); });
    next.chests.forEach(function (c) { c.id = ref(c.id); c.cell = room(c.cell); });
    ['nativeActors', 'replacementActors'].forEach(function (k) {
      (next[k] || []).forEach(function (a) { a.id = ref(a.id); a.cell = room(a.cell); });
    });
    validateDefinition(next);
    return next;
  }
  function createGrants(run) {
    if (!run.containerLoot) { throw new Error('Dungeon container loot snapshot missing'); }
    return run.definition.chests.map(function (chest) {
      var grant = { id: run.id + ':' + chest.id, chest: clone(chest), entries: [], applied: false };
      var profile = run.containerLoot[chest.kind === 'barrel' ? 'barrel' : 'chest'];
      var roll = seededRandom(run.id + ':container:' + chest.id);
      if (roll() < profile.fillChance) {
        grant.entries = rollLootTable(profile.items, roll);
        if (!grant.entries.length) { grant.entries = [clone(profile.fallback)]; }
      }
      var merged = {};
      grant.entries.forEach(function (e) { merged[e.baseId] = (merged[e.baseId] || 0) + e.count; });
      grant.entries = Object.keys(merged).map(function (k) { return { baseId: Number(k), count: merged[k] }; });
      if (grant.entries.length > 64 || grant.entries.some(function (e) { return e.count > 1000000; })) { throw new Error('Dungeon container grant exceeds limits'); }
      return grant;
    });
  }

  // ------------------------------------------------------------ the world's own enemies (vanilla.ts) --
  function fieldsOf(res, type) {
    return ((res && res.record && res.record.fields) || []).filter(function (f) { return f && String(f.type) === type; }).map(function (f) { return f.data; });
  }
  function uint(bytes, at) {
    at = at || 0;
    if (!bytes || bytes.length < at + 4) { throw new Error('Missing actor safety metadata'); }
    return ((bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)) >>> 0) + bytes[at + 3] * 16777216;
  }
  /* A placed enemy the director may switch off: a plain ACHR, no script, no owner, no enable parent, no essential base.
     Placed initially disabled (0x800) is no reason against one: Thornswood-Last.esp places every enemy the server
     makes that way (#8886), and one the server did not make is passed by below as not in the world (#9850). */
  function inspectVanilla(actor) {
    if (actor.protected) { throw new Error('Protected dungeon actor cannot be suppressed'); }
    var id = idOfDesc(actor.id);
    if (!int(id) || id <= 0 || id >= 0xff000000) { throw new Error('Dungeon suppression only takes the world\'s own references'); }
    var r = mp.lookupEspmRecordById(id);
    if (!r || !r.record || r.record.type !== 'ACHR' || (r.record.flags & (0x20 | 0x200 | 0x400)) ||
        ['VMAD', 'XESP', 'XOWN'].some(function (t) { return fieldsOf(r, t).length; })) { throw new Error('Unsafe placed actor'); }
    try { if (mp.get(id, 'type') !== 'MpActor') { return undefined; } } catch (e) { return undefined; }
    return id;
  }
  function suppress(d) {
    var ids = (d.replacementActors || []).map(inspectVanilla).filter(function (x) { return !!x; });
    ids.forEach(function (id) {
      var cur = null;
      try { cur = mp.get(id, SUPPRESSED_MARK) || null; } catch (e) { cur = null; }
      if (cur && (cur.dungeonId !== d.id || cur.sourceHash !== d.sourceHash)) { throw new Error('A placed actor belongs to a different dungeon'); }
      if (!cur) { var was = false; try { was = !!mp.get(id, 'isDisabled'); } catch (e2) { dlog('could not read whether', Number(id).toString(16), 'was off; it comes back on:', e2); } mp.set(id, SUPPRESSED_MARK, { version: 1, dungeonId: d.id, sourceHash: d.sourceHash, disabled: was }); }
      mp.set(id, 'isDisabled', true);
    });
  }
  function restore(d) {
    (d.replacementActors || []).forEach(function (a) {
      var id = idOfDesc(a.id), cur = null;
      if (!id) { return; }
      try { cur = mp.get(id, SUPPRESSED_MARK) || null; } catch (e) { return; }
      if (!cur) { return; }
      if (cur.dungeonId !== d.id || cur.sourceHash !== d.sourceHash) { throw new Error('Cannot restore a placed actor another dungeon marked'); }
      mp.set(id, 'isDisabled', !!cur.disabled);
      mp.set(id, SUPPRESSED_MARK, null);
    });
  }

  // ------------------------------------------------------------ the engine (engine.ts) --
  function Engine(definitions, runs, report) {
    this.definitions = new Map(); this.runs = new Map(); this.enabledCount = 0;
    this.byCell = new Map(); this.interiorsByCell = new Map(); this.locations = new Map();
    this.deaths = new Map(); this.committedDeaths = new Map(); this.lastActive = new Map();
    this.lastCheckpoint = new Map(); this.dirtyHealth = new Set(); this.spawner = null;
    this.ticking = false; this.recovering = false; this.generation = 0; this.tickTime = 0;
    this.report = report || function () { };
    var self = this;
    runs.forEach(function (run) {
      if (self.runs.has(run.dungeonId) || run.version !== 1) { throw new Error('Duplicate or invalid dungeon run'); }
      validateDefinition(run.definition);
      run.definition.slots.forEach(function (slot) {
        var st = run.slots[slot.id];
        if (!st || ['alive', 'unspawned', 'suspended', 'defeated'].indexOf(st.status) < 0 || !bounded(st.healthRatio, 0, 1)) {
          throw new Error('Invalid saved dungeon slot');
        }
      });
      var restored = clone(run);
      if (!restored.containerLoot && !restored.grants.length && restored.status !== 'cooldown') {
        restored.containerLoot = containerLootFor(restored.definition);
        assertLootCapacity(restored.definition, restored.containerLoot);
      }
      self.runs.set(run.dungeonId, restored);
    });
    this.setDefinitions(definitions);
  }
  Engine.prototype.checkDefinitions = function (definitions) {
    var next = new Map();
    definitions.forEach(function (d) { validateDefinition(d); if (next.has(d.id)) { throw new Error('Duplicate dungeon definition'); } next.set(d.id, d); });
    this.runs.forEach(function (run) { next.set(run.dungeonId, run.definition); });
    var chests = {}, actors = {}, self = this;
    next.forEach(function (d) {
      if (!d.enabled && !self.runs.has(d.id)) { return; }
      d.chests.forEach(function (c) { if (own(chests, c.id)) { throw new Error('A reward chest belongs to two dungeons'); } chests[c.id] = d.id; });
      (d.replacementActors || []).forEach(function (a) { if (own(actors, a.id)) { throw new Error('A placed actor belongs to two dungeons'); } actors[a.id] = true; });
    });
  };
  Engine.prototype.setDefinitions = function (definitions) {
    this.checkDefinitions(definitions);
    this.definitions.clear(); this.enabledCount = 0;
    var self = this;
    definitions.forEach(function (d) { var v = clone(d); self.definitions.set(v.id, v); if (v.enabled) { self.enabledCount++; } });
    this.rebuildIndex();
  };
  Engine.prototype.rebuildIndex = function () {
    var self = this;
    if (chestIndex) { chestIndex.revision = -1; }
    this.byCell.clear(); this.interiorsByCell.clear(); this.locations.clear();
    var all = new Map(this.definitions);
    this.runs.forEach(function (run) { all.set(run.dungeonId, run.definition); });
    all.forEach(function (d, id) {
      d.segments.forEach(function (s) {
        var l = self.locations.get(s.cell) || []; l.push({ dungeonId: id, segment: s, reach: s.radius + d.activationDistance }); self.locations.set(s.cell, l);
      });
      if (!d.enabled && !self.runs.has(id)) { return; }
      d.segments.forEach(function (s) {
        if (!self.byCell.has(s.cell)) { self.byCell.set(s.cell, new Set()); }
        self.byCell.get(s.cell).add(id);
        if (s.interior !== false) {
          if (!self.interiorsByCell.has(s.cell)) { self.interiorsByCell.set(s.cell, new Set()); }
          self.interiorsByCell.get(s.cell).add(id);
        }
      });
    });
  };
  /* Taken before anything else touches the spawns a previous load left. */
  Engine.prototype.attach = function (sp) {
    this.generation++; this.spawner = sp; this.recovering = true;
    var self = this;
    this.runs.forEach(function (run) {
      Object.keys(run.slots).forEach(function (slotId) {
        var st = run.slots[slotId];
        if(st.status==='suspended'&&st.actorId&&st.instance)return;
        if (st.status !== 'alive') { return; }
        var actor = st.actorId && st.instance ? sp.inspect(st.actorId, st.instance, { runId: run.id, slotId: slotId }) : undefined;
        if (actor && actor.dead) { st.status = 'defeated'; }
        else {
          st.status = 'suspended';
          if (actor) { st.healthRatio = actor.healthRatio; sp.destroy(st.actorId, st.instance, { runId: run.id, slotId: slotId }); }
        }
        delete st.actorId; delete st.instance;
      });
    });
    this.committedDeaths.forEach(function (identity, key) {
      var parts = key.split('|');
      if (!sp.inspect(Number(parts[0]), parts.slice(1).join('|'), identity)) { self.committedDeaths.delete(key); }
    });
  };
  Engine.prototype.detach = function () { this.generation++; this.spawner = null; };
  Engine.prototype.candidateIds = function (cell) { return Array.from(this.byCell.get(cell) || []); };
  Engine.prototype.isDungeonLocation = function (cell, pos) {
    return vector(pos) && (this.locations.get(cell) || []).some(function (l) {
      return l.segment.interior !== false || dist2(l.segment.center, pos) <= l.reach * l.reach;
    });
  };
  Engine.prototype.nearby = function (p) {
    var self = this, out = [];
    (this.byCell.get(p.cell) || new Set()).forEach(function (id) {
      var d = self.runs.has(id) ? self.runs.get(id).definition : self.definitions.get(id);
      if (!d) { return; }
      d.segments.forEach(function (s) {
        var reach = s.radius + d.activationDistance;
        if (s.cell === p.cell && dist2(p.pos, s.center) <= reach * reach) { out.push({ dungeonId: id, segment: s, reach: reach }); }
      });
    });
    return out;
  };
  Engine.prototype.reportDeath = function (actorId, instance) { this.deaths.set(actorId + '|' + instance, true); };
  Engine.prototype.deathCommitted = function (actorId, instance, runId, slotId) {
    var p = this.committedDeaths.get(actorId + '|' + instance); return !!p && p.runId === runId && p.slotId === slotId;
  };
  Engine.prototype.playerView = function (p) {
    var near = this.nearby(p).sort(function (a, b) { return dist2(p.pos, a.segment.center) - dist2(p.pos, b.segment.center); })[0];
    var id = near ? near.dungeonId : (this.interiorsByCell.get(p.cell) ? this.interiorsByCell.get(p.cell).values().next().value : undefined);
    if (!id) { return undefined; }
    var run = this.runs.get(id), d = run ? run.definition : this.definitions.get(id);
    var req = d.slots.filter(function (s) { return s.required; });
    return { dungeonId: d.id, name: d.name, tier: d.tier,
      defeated: run ? req.filter(function (s) { return run.slots[s.id].status === 'defeated'; }).length : 0,
      total: req.length, cooldownEndsAt: run && !shutByStaff(d) ? run.cooldownEndsAt : 0, status: run ? run.status : 'ready' };
  };
  Engine.prototype.assertGeneration = function (gen) { if (gen !== this.generation) { throw new Error('Dungeon generation changed'); } };
  Engine.prototype.save = function (run) {
    var gen = this.generation, previous = run.revision;
    run.revision++;
    try { persist(); } catch (e) { run.revision = previous; throw e; }
    this.lastCheckpoint.set(run.id, this.tickTime); this.dirtyHealth.delete(run.id);
    var self = this;
    Object.keys(run.slots).forEach(function (slotId) {
      var st = run.slots[slotId];
      if (st.status === 'defeated' && st.actorId && st.instance) { self.committedDeaths.set(st.actorId + '|' + st.instance, { runId: run.id, slotId: slotId }); }
    });
    this.assertGeneration(gen);
  };
  /* When a run that closes now opens again: its own cooldown, the same one for the same run. */
  function cooldownEnd(run, now) {
    var rnd = seededRandom(run.id + ':cooldown');
    return now + 1000 * (run.definition.cooldownMinSeconds +
      Math.floor(rnd() * (run.definition.cooldownMaxSeconds - run.definition.cooldownMinSeconds + 1)));
  }
  /* Takes away what a closed or suspended run still has standing. True when there was any. */
  Engine.prototype.clearAway = function (run) {
    var self = this, any = false;
    Object.keys(run.slots).forEach(function (slotId) {
      var st = run.slots[slotId], who = { runId: run.id, slotId: slotId };
      if (st.status !== 'suspended' || !st.actorId || !st.instance) { return; }
      if (self.spawner.inspect(st.actorId, st.instance, who) && self.spawner.destroy(st.actorId, st.instance, who) === false) { throw Error('Dungeon suspension could not finish'); }
      delete st.actorId; delete st.instance; any = true;
    });
    return any;
  };
  /*
    Staff close a run, or a dungeon nobody is in (run made here, closed from
    the start): its enemies go, its chests are emptied and shut, and it is on
    its cooldown, whoever is inside.
  */
  Engine.prototype.close = function (run, now) {
    var before = clone(run), self = this;
    suppress(run.definition);
    Object.keys(run.slots).forEach(function (k) { if (run.slots[k].status === 'alive') { run.slots[k].status = 'suspended'; } });
    run.grants = []; delete run.staffFillUntil; delete run.openNow; delete run.resetPreparedChestCount;
    run.status = 'cooldown'; run.cooldownEndsAt = cooldownEnd(run, now);
    try { this.save(run); } catch (e) {
      Object.keys(run).forEach(function (k) { delete run[k]; });
      Object.assign(run, before);
      throw e;
    }
    for (var done = 0; done < run.definition.chests.length;) { done = prepareChests(run.definition, run.id + ':closed', done); }
    if (self.clearAway(run)) { this.save(run); }
  };
  Engine.prototype.create = function (d, now, closed) {
    var slots = {};
    d.slots.forEach(function (s) { slots[s.id] = { status: 'unspawned', healthRatio: 1, tier: d.tier, stats: resolveCombat(d, s.monsterKey, s.role) }; });
    var run = { version: 1, id: newId(), dungeonId: d.id, revision: 0, definition: clone(d), status: 'active', slots: slots,
      rewardItems: [], grants: [], startedAt: now, lastOccupiedAt: now, cooldownEndsAt: 0, chestsPrepared: false };
    run.containerLoot = containerLootFor(d);
    assertLootCapacity(d, run.containerLoot);
    this.runs.set(d.id, run); this.rebuildIndex();
    if (closed) {
      try { this.close(run, now); } catch (eC) { if (run.revision === 0) { this.runs.delete(d.id); this.rebuildIndex(); } throw eC; }
      return run;
    }
    try { this.save(run); } catch (e) { run.error = String(e && e.message || e); if (run.revision === 0) { run.status = 'faulted'; } throw e; }
    // The place opens: what its chests paid before is behind them (dungeon-loot.ts),
    // and its puzzles and traps are as Skyrim places them (dungeon-rest.ts).
    var loot = g.__thornswoodDungeonLoot, rest = g.__thornswoodDungeonRest, rooms = {};
    d.segments.forEach(function (s) { rooms[lower(s.cell)] = true; });
    if (loot && loot.opened) { loot.opened(rooms); }
    if (rest && rest.roomsBack) { rest.roomsBack(Object.keys(rooms)); }
    return run;
  };
  Engine.prototype.retireFaultedRun = function (id) {
    var run = this.runs.get(id), self = this;
    if (this.recovering || !this.spawner || !run || run.status !== 'faulted' || run.grants.length || run.cooldownEndsAt ||
        (this.definitions.get(id) && this.definitions.get(id).enabled)) { throw new Error('Only a disabled, failed run without rewards can be closed'); }
    Object.keys(run.slots).forEach(function (slotId) {
      var st = run.slots[slotId];
      if (st.actorId && st.instance) { self.spawner.destroy(st.actorId, st.instance, { runId: run.id, slotId: slotId }); }
    });
    this.runs.delete(id); this.rebuildIndex();
    try { persist(); } catch (e) { this.runs.set(id, run); this.rebuildIndex(); throw e; }
    this.committedDeaths.forEach(function (p, k) { if (p.runId === run.id) { self.committedDeaths.delete(k); } });
  };
  /* One pass of the director, the package's tick, with its spawn budget of two. */
  Engine.prototype.tick = function (players, now, budget) {
    if (this.ticking || !this.spawner) { return; }
    if (budget === undefined) { budget = 2; }
    this.ticking = true; this.tickTime = now;
    var gen = this.generation, self = this;
    try {
      if (this.recovering) { this.runs.forEach(function (run) { self.save(run); }); this.recovering = false; }
      var present = new Map(), activeBy = new Map();
      var add = function (id, p) { if (!present.has(id)) { present.set(id, []); } if (!present.get(id).some(function (q) { return q.id === p.id; })) { present.get(id).push(p); } };
      players.forEach(function (p) { (self.interiorsByCell.get(p.cell) || new Set()).forEach(function (id) { add(id, p); }); });
      players.forEach(function (p) {
        self.nearby(p).forEach(function (v) {
          add(v.dungeonId, p);
          if (!activeBy.has(v.dungeonId)) { activeBy.set(v.dungeonId, new Set()); }
          activeBy.get(v.dungeonId).add(v.segment.id);
        });
      });
      present.forEach(function (_, id) {
        self.assertGeneration(gen);
        var d = self.definitions.get(id);
        // Somebody walking in starts the run of the rooms they are in: the place's own rooms hold its lowest tier.
        if (!self.runs.has(id) && d && d.enabled && !shutByStaff(d) && entryTiers(d).indexOf(baseTier(d)) >= 0) {
          try { assertMonsterPolicy(d); self.create(inRooms(d, baseTier(d)), now); } catch (e) { self.report(e, id); }
        }
      });
      var deaths = new Set(this.deaths.keys());
      var ids = Array.from(this.runs.keys());
      for (var r = 0; r < ids.length; r++) {
        if (gen !== this.generation) { break; }
        var id = ids[r], run = this.runs.get(id);
        if (!run) { continue; }
        try {
          var occupants = present.get(id) || [];
          if (run.status === 'faulted') { continue; }
          assertSources(run.definition, true);
          assertMonsterPolicy(run.definition);
          if (run.status === 'cooldown') {
            if (this.clearAway(run)) { this.save(run); }
            // Opened by staff, it opens with people inside too, as any dungeon does.
            if (now >= run.cooldownEndsAt && (!occupants.length || run.openNow) && !shutByStaff(run.definition)) {
              var done = prepareChests(run.definition, run.id + ':expired', run.resetPreparedChestCount || 0);
              if (done < run.definition.chests.length) { run.resetPreparedChestCount = done; this.save(run); continue; }
              restore(run.definition);
              this.runs.delete(id); this.rebuildIndex();
              try { persist(); } catch (eP) { this.runs.set(id, run); this.rebuildIndex(); throw eP; }
              this.lastCheckpoint.delete(run.id);
              var resting = g.__thornswoodDungeonRest;
              if (resting && resting.builtOpened) { resting.builtOpened(roomsOf(run.definition)); }
            }
            continue;
          }
          if (!run.chestsPrepared) {
            if (!(run.preparedChestCount || 0)) { suppress(run.definition); }
            var prepared = prepareChests(run.definition, run.id, run.preparedChestCount || 0);
            if (prepared < run.definition.chests.length) { run.preparedChestCount = prepared; this.save(run); continue; }
            run.chestsPrepared = true; this.save(run);
          }
          var changed = this.clearAway(run), healthChanged = false;
          Object.keys(run.slots).forEach(function (slotId) {
            var st = run.slots[slotId];
            if (st.status !== 'alive') { return; }
            var a = self.spawner.inspect(st.actorId, st.instance, { runId: run.id, slotId: slotId });
            if ((a && a.dead) || deaths.has(st.actorId + '|' + st.instance)) { st.status = 'defeated'; st.healthRatio = 0; changed = true; }
            else if (!a) { st.status = 'suspended'; delete st.actorId; delete st.instance; changed = true; } // a vanished form is not a kill
            else if (a.healthRatio !== st.healthRatio) { st.healthRatio = a.healthRatio; healthChanged = true; }
          });
          if (healthChanged) { this.dirtyHealth.add(run.id); }
          if (changed || (this.dirtyHealth.has(run.id) && now - (this.lastCheckpoint.get(run.id) || 0) >= 5000)) { this.save(run); }
          var complete = run.definition.slots.filter(function (s) { return s.required; }).every(function (s) { return run.slots[s.id].status === 'defeated'; });
          if (complete && run.status !== 'reward_pending') {
            run.definition.slots.forEach(function (s) {
              var st = run.slots[s.id];
              if (st.status === 'alive') { self.spawner.destroy(st.actorId, st.instance, { runId: run.id, slotId: s.id }); st.status = 'suspended'; delete st.actorId; delete st.instance; }
            });
            run.grants = createGrants(run); run.status = 'reward_pending';
            run.cooldownEndsAt = 0;
            this.save(run);
            // What a mage cast in it is work, at its clear (#10541).
            var casts = g.__thornswoodMagicForOthers;
            if (casts) { casts.down('run ' + run.id, run.definition.name, occupants.map(function (p) { return p.id; })); }
          }
          if (run.status === 'reward_pending') {
            var applying = run.grants.filter(function (gr) { return !gr.applied; }).slice(0, 8);
            applying.forEach(function (gr) { rewardCommand(gr.chest, { operation: 'apply', runId: run.id, grantId: gr.id, entries: gr.entries }); gr.applied = true; });
            if (applying.length) { this.save(run); }
            if (run.grants.some(function (gr) { return !gr.applied; })) { continue; }
            var opening = run.grants.filter(function (gr) { return !gr.opened; }).slice(0, 8);
            if (opening.length) {
              opening.forEach(function (gr) { rewardCommand(gr.chest, { operation: 'open', runId: run.id, grantId: gr.id }); gr.opened = true; });
              this.save(run);
            }
            if (run.grants.some(function (gr) { return !gr.opened; })) { continue; }
            // Keep cleared rewards open until their actual inventories are empty.
            var empty = run.grants.every(grantEmpty);
            if (!empty) { continue; }
            run.cooldownEndsAt = cooldownEnd(run, now);
            run.status = 'cooldown'; this.save(run);
            dlog(run.definition.name, 'cleared; reopens', new Date(run.cooldownEndsAt).toISOString());
            continue;
          }
          if (occupants.length) {
            if(run.staffFillUntil){delete run.staffFillUntil;this.save(run);}
            run.lastOccupiedAt = now;
            if (run.status === 'suspended') { run.status = 'active'; this.save(run); }
          }
          var active = new Set(activeBy.get(id) || []);
          if(!occupants.length&&run.staffFillUntil>now)run.definition.segments.forEach(s=>active.add(s.id));
          var immediate = new Set(active);
          run.definition.segments.forEach(function (s) { if (immediate.has(s.id)) { s.neighbors.forEach(function (n) { active.add(n); }); } });
          active.forEach(function (sid) { self.lastActive.set(run.id + ':' + sid, now); });
          var alive = Object.keys(run.slots).filter(function (k) { return run.slots[k].status === 'alive'; }).length;
          var rank = {};
          var order = run.definition.slots.map(function (s) { var n = rank[s.segment] || 0; rank[s.segment] = n + 1; return { s: s, n: n }; })
            .sort(function (a, b) { return a.n - b.n; }).map(function (x) { return x.s; });
          for (var i = 0; i < order.length; i++) {
            var slot = order[i], st = run.slots[slot.id];
            if (st.status === 'defeated') { continue; }
            var last = this.lastActive.has(run.id + ':' + slot.segment) ? this.lastActive.get(run.id + ':' + slot.segment) : run.lastOccupiedAt;
            if (st.status === 'alive' && !active.has(slot.segment) && now - last >= run.definition.suspendAfterMs) {
              this.spawner.destroy(st.actorId, st.instance, { runId: run.id, slotId: slot.id });
              st.status = 'suspended'; delete st.actorId; delete st.instance; alive--; this.save(run);
            }
            if (!active.has(slot.segment) || st.status === 'alive' || !budget || alive >= run.definition.maxAlive ||
                (this.spawner.canSpawn && this.spawner.canSpawn() === false)) { continue; }
            st.tier = run.definition.tier;
            var made = this.spawner.spawn(slot, st, run.id, run.definition.kind);
            if (!made.id || !made.instance) { throw new Error('Dungeon spawn failed'); }
            st.actorId = made.id; st.instance = made.instance; st.status = 'alive';
            alive++; budget--; this.save(run);
          }
          if (!occupants.length && now - run.lastOccupiedAt >= run.definition.suspendAfterMs && run.status !== 'suspended') {
            run.status = 'suspended'; this.save(run);
          }
        } catch (e) {
          if (gen !== this.generation) { break; }
          // Never a clear or a fresh run out of a failure.
          run.error = String(e && e.message || e).slice(0, 1000);
          run.status = 'faulted';
          this.report(e, id);
          try { persist(); } catch (e2) { dlog('the failed run was not written; it is failed in memory until the next write:', e2); }
        }
      }
      deaths.forEach(function (k) { self.deaths.delete(k); });
    } finally { this.ticking = false; }
  };

  function prepareChests(d, runId, offset) {
    d.chests.slice(offset, offset + 8).forEach(function (c) { rewardCommand(c, { operation: 'prepare', runId: runId }); });
    return Math.min(d.chests.length, offset + 8);
  }
  /* The load order the dungeon was walked on; a change needs a new walk. */
  function sourcesChanged(d) { return !!d.manifestHash && d.manifestHash !== store.manifest; }
  function assertSources(d, quiet) {
    if (!quiet) { assertMonsterPolicy(d); }
    if (sourcesChanged(d)) { throw new Error('The load order changed since this dungeon was walked; walk it again'); }
    if (!quiet) { assertProof(d); }
  }
  function recoveryReason(run) {
    if (!run || run.status !== 'faulted' || run.grants.length || run.cooldownEndsAt) { return undefined; }
    try { assertMonsterPolicy(run.definition); } catch (e) { return 'pool'; }
    if (sourcesChanged(run.definition)) { return 'sources'; }
    try { assertProof(run.definition); } catch (e2) { return 'layout'; }
    return 'other';
  }

  // ------------------------------------------------------------ start --
  if (!store) { store = load(); }
  g.__thornswoodDungeonStore = store;
  store.manifest = manifest();
  var engine = null;
  try {
    engine = new Engine(store.error ? [] : store.definitions, store.error ? [] : store.runs, function (e, id) {
      dlog('dungeon', id, 'paused after a step failed:', String(e && e.message || e));
    });
  } catch (e) {
    store.error = 'The dungeon file does not hold together (' + String(e && e.message || e) + '). Dungeons are off until it is fixed.';
    dlog(store.error);
    engine = new Engine([], [], null);
  }
  engine.attach(spawner);

  // ------------------------------------------------------------ the walk (validation.ts) --
  var walks = g.__thornswoodDungeonWalks || new Map();
  g.__thornswoodDungeonWalks = walks;
  /* Why the game refused a point or a chest (checkDungeonGeometry and the
     client's dungeonValidationService), in the panel's words. */
  var NO_ROOM = {
    no_stable_ground: 'there is no level floor under it',
    insufficient_ground_support: 'the floor is not wide enough for it',
    insufficient_headroom: 'the ceiling is too low for it',
    blocked_body_space: 'a wall or a thing is in its way',
    owned_or_quest_chest: 'it belongs to somebody, or to a quest',
    no_clear_chest_approach: 'there is no room to stand beside it',
    chest_gone: 'it is not in the world any more'
  };
  var GROUND_REACH = 64;        // checkDungeonGeometry looks this far up and down for the floor
  function Walk(pid, actorId, d, now) {
    this.pid = pid; this.actorId = actorId; this.definition = clone(d); this.startedAt = now;
    this.tasks = []; this.results = {}; this.rejected = {}; this.status = 'checking';
    this.message = 'Walk through the dungeon. The game checks each enemy point and chest as you come near it.';
    if (d.enabled || !d.slots.length || !d.chests.length) { throw new Error('A walk needs a dungeon that is off, with enemy points and a chest'); }
    var self = this;
    // The monster of a point is settled when its pool is (applyPool), and a
    // new pool needs a new walk, so each point needs the room of its own.
    d.slots.forEach(function (s) {
      var m = MONSTERS[s.monsterKey];
      self.tasks.push({ id: 'slot:' + s.id, kind: 'slot', cell: s.cell, pos: s.pos, radius: m.radius, height: m.height, what: s.id + ' (' + m.name + ')' });
    });
    // A chest's own size is not asked about: the client checks for a person beside it.
    d.chests.forEach(function (c) {
      self.tasks.push({ id: 'chest:' + c.id, kind: 'chest', cell: c.cell, pos: c.pos, radius: 32, height: 128, ref: idOfDesc(c.id), what: 'Chest ' + c.id });
    });
    this.actors = {};
    // The challenge the game has not answered yet, and where the builder
    // stood when a point came back not loaded: it is asked again once they
    // have moved, not over and over from the same spot.
    this.asked = null; this.seq = 0; this.unloadedAt = {};
  }
  Walk.prototype.done = function (id) { return own(this.results, id) || own(this.rejected, id); };
  Walk.prototype.settle = function () {
    var self = this;
    if (this.tasks.some(function (t) { return !self.done(t.id); })) { return; }
    var left = Object.keys(this.rejected).length;
    this.status = 'complete';
    this.message = left ? 'The walk is done. ' + left + (left === 1 ? ' has no room and is' : ' have no room and are') + ' left out. Leave the dungeon, then turn it on.'
      : 'The walk is done. Leave the dungeon, then turn it on.';
  };
  /* The game's answer to the challenge in flight (ownerPanelDungeonProbeResult). */
  Walk.prototype.answer = function (token, results, error) {
    var asked = this.asked;
    if (this.status !== 'checking' || !asked || token !== asked.token) { return; }
    this.asked = null;
    if (error) { this.fail('The game could not check the points: ' + String(error).slice(0, 200)); return; }
    var self = this;
    results.forEach(function (r) {
      if (!r || typeof r.id !== 'string' || asked.ids.indexOf(r.id) < 0 || self.done(r.id)) { return; }
      var task = self.tasks.filter(function (t) { return t.id === r.id; })[0];
      var reason = text(r.reason, 80) ? r.reason : 'blocked';
      if (r.status === 'valid' && task.kind === 'chest') {
        self.results[r.id] = { status: 'valid', reason: reason };
      } else if (r.status === 'valid' && typeof r.groundZ === 'number' && Math.abs(r.groundZ - task.pos[2]) <= GROUND_REACH) {
        self.results[r.id] = { status: 'valid', reason: reason, groundZ: r.groundZ };
      } else if (r.status === 'valid') {
        // A floor the check could not have found is no floor.
        self.rejected[r.id] = 'no_stable_ground';
      } else if (r.status === 'blocked') {
        self.rejected[r.id] = reason;
      } else if (r.status === 'unloaded') {
        self.unloadedAt[r.id] = { cell: asked.cell, pos: asked.pos };
      }
    });
    this.settle();
  };
  Walk.prototype.cancel = function (msg) { this.status = 'cancelled'; this.message = msg || 'The walk stopped.'; };
  Walk.prototype.fail = function (msg) { this.status = 'failed'; this.message = msg; };
  /* One step: the points near where the builder stands now go to the game,
     one challenge at a time. */
  Walk.prototype.step = function (cell, pos, now) {
    if (this.status !== 'checking') { return; }
    if (now - this.startedAt > VALIDATION_MS) { this.fail('The walk took longer than 15 minutes. Start it again to check what is left.'); return; }
    var self = this;
    if (!this.asked) {
      var probes = [], ids = [];
      this.tasks.forEach(function (t) {
        if (self.done(t.id) || t.cell !== cell || probes.length >= PROBE_BATCH) { return; }
        var dx = t.pos[0] - pos[0], dy = t.pos[1] - pos[1];
        if (dx * dx + dy * dy > PROBE_REACH * PROBE_REACH) { return; }
        var was = self.unloadedAt[t.id];
        if (was && was.cell === cell && dist2(was.pos, pos) < MOVED * MOVED) { return; }
        if (t.kind === 'chest' && !t.ref) { self.rejected[t.id] = 'chest_gone'; return; }
        var p = { id: t.id, kind: t.kind, cell: t.cell, pos: t.pos.slice(), radius: t.radius, height: t.height };
        if (t.kind === 'chest') { p.referenceId = t.ref; }
        probes.push(p); ids.push(t.id);
      });
      var cellId = idOfDesc(cell);
      if (probes.length && cellId > 0) {
        this.asked = { token: 'walk-' + this.startedAt.toString(36) + '-' + (++this.seq), cell: cell, pos: pos.slice(), ids: ids };
        if (!askGame(this.actorId, { customPacketType: 'dungeonProbeChallenge', token: this.asked.token, cellId: cellId, probes: probes })) {
          this.fail('The game could not be asked to check the points. Start the walk again.');
          return;
        }
      }
    }
    // The world's own enemies near a point, found while walking (vanilla.ts).
    try {
      var near = mp.getNeighborsByPosition(cell, pos) || [];
      for (var i = 0; i < near.length; i++) {
        var id = near[i];
        if (!(id > 0 && id < 0xff000000) || own(self.actors, id)) { continue; }
        var p = posOf(id);
        if (!p || profileOf(id) > 0) { continue; }
        try { if (mp.get(id, 'type') !== 'MpActor' || mp.get(id, 'isDead') === true) { continue; } } catch (e) { continue; }
        var close = self.definition.slots.some(function (s) { return s.cell === cell && dist2(s.pos, p) < 512 * 512; });
        if (!close) { continue; }
        var base = ''; try { base = String(mp.get(id, 'baseDesc') || ''); } catch (e2) { base = ''; }
        var a = { id: descOf(id), base: base || 'unknown', cell: cell, pos: p, protected: false };
        try { inspectVanilla(a); } catch (e3) { a.protected = true; }
        if (a.id) { self.actors[id] = a; }
      }
    } catch (e4) { /* no neighbours to read: nothing of the world's is switched off */ }
    this.settle();
  };
  Walk.prototype.progress = function () {
    var self = this;
    var accepted = Object.keys(this.results).length, rejected = Object.keys(this.rejected).length;
    var left = this.tasks.filter(function (t) { return !self.done(t.id); });
    return { status: this.status, checked: accepted + rejected, total: this.tasks.length, accepted: accepted, rejected: rejected,
      remainingCells: uniq(left.map(function (t) { return t.cell; })).slice(0, 32),
      remaining: left.slice(0, 12).map(function (t) { return t.id; }),
      noRoom: this.tasks.filter(function (t) { return own(self.rejected, t.id); }).map(function (t) {
        return { what: t.what, why: own(NO_ROOM, self.rejected[t.id]) ? NO_ROOM[self.rejected[t.id]] : 'the game refused it: ' + self.rejected[t.id] };
      }),
      message: this.message };
  };
  Walk.prototype.finish = function (now) {
    if (this.status !== 'complete') { throw new Error('The walk is not finished'); }
    var next = clone(this.definition), self = this;
    next.slots = next.slots.filter(function (s) { return own(self.results, 'slot:' + s.id); })
      .map(function (s) { var r = self.results['slot:' + s.id]; var o = clone(s); o.pos = [s.pos[0], s.pos[1], r.groundZ]; return o; });
    next.chests = next.chests.filter(function (c) { return own(self.results, 'chest:' + c.id); });
    if (!next.slots.some(function (s) { return s.required; }) || !next.chests.length) { throw new Error('No enemy point or chest is left after the walk'); }
    next.nativeActors = Object.keys(this.actors).map(function (k) { return self.actors[k]; }).slice(0, 4096);
    next.replacementActors = next.nativeActors.filter(function (a) { return !a.protected; });
    next.manifestHash = store.manifest;
    next.verified = true; next.enabled = false; next.revision++;
    next.warnings = next.warnings.filter(function (w) { return w !== 'native_geometry_validation_required'; });
    next.validation = { version: 2, sourceHash: next.sourceHash, layoutHash: layoutHash(next), checkedAt: now, checkedBy: this.pid,
      acceptedSlots: next.slots.length, acceptedChests: next.chests.length, excluded: Object.keys(this.rejected).length, geometry: 'probe' };
    validateDefinition(next);
    return next;
  };

  // ------------------------------------------------------------ changes --
  var changing = false;
  function mutate(fn) {
    if (changing || engine.ticking) { throw new Error('Another dungeon change is running. Try again in a moment.'); }
    if (store.error) { throw new Error(store.error); }
    changing = true;
    try { return fn(); } finally { changing = false; }
  }
  /* Writes one definition (or several) and keeps memory as it was when the write fails. */
  function commit(changes) {
    var before = Array.from(engine.definitions.values());
    var byId = {};
    changes.forEach(function (d) { byId[d.id] = d; });
    var next = before.map(function (d) { return own(byId, d.id) ? byId[d.id] : d; });
    changes.forEach(function (d) { if (!engine.definitions.has(d.id)) { next.push(d); } });
    engine.checkDefinitions(next);
    engine.setDefinitions(next);
    try { persist(); } catch (e) { engine.setDefinitions(before); throw e; }
  }
  function definitionOf(id) { var d = engine.definitions.get(String(id || '')); if (!d) { throw new Error('There is no such dungeon.'); } return d; }
  function checkRevision(d, rev) { if (String(d.revision) !== String(rev)) { throw new Error('The dungeon changed since the panel was drawn. Look again, then save.'); } }
  function requireDraft(d) {
    if (d.enabled) { throw new Error('Turn the dungeon off before changing its layout.'); }
    if (runsOf(d.id).length) { throw new Error('Wait for its current run to end first.'); }
  }
  function requireEmpty(d) {
    online().forEach(function (id) {
      var cell = cellOf(id), pos = posOf(id);
      if (d.segments.some(function (s) {
        return s.cell === cell && pos && (s.interior !== false || dist2(s.center, pos) <= Math.pow(s.radius + d.activationDistance, 2));
      })) { throw new Error('The dungeon must be empty. Everybody leaves before it is turned on.'); }
    });
  }
  function emptyForStaff(d) {
    var actors=mp.get(0,'onlinePlayers');
    if(!Array.isArray(actors))throw Error('Cannot confirm the dungeon is empty');
    var occupied=actors.some(function(id){
      var cell=cellOf(id),pos=posOf(id);
      if(!cell||!pos)throw Error('Cannot confirm all character locations');
      return d.segments.some(s=>s.cell===cell&&(s.interior!==false||dist2(s.center,pos)<=Math.pow(s.radius+d.activationDistance,2)));
    });
    if(occupied)throw Error('Everybody must leave the dungeon first');
  }
  function staffPopulationDestination(id){
    var d=engine.definitions.get(id),s=d&&d.verified&&d.segments[0];
    return s?{desc:s.cell,pos:s.center.slice(),rot:[0,0,0]}:null;
  }
  function staffPopulationRows(){
    return Array.from(engine.definitions.values()).map(function(d){
      var run=staffRunOf(d),definition=run?run.definition:d;
      var ready=d.enabled&&d.verified&&!store.error,active=run&&['active','suspended'].includes(run.status);
      var alive=run?Object.values(run.slots).filter(s=>s.status==='alive').length:0;
      var required=definition.slots.filter(s=>s.required);
      return {id:d.id,name:d.name,kind:d.kind,revision:d.revision,runId:run?run.id:'',runRevision:run?run.revision:0,
        cap:definition.maxAlive,backMin:d.cooldownMinSeconds,backMax:d.cooldownMaxSeconds,alive:alive,tier:definition.tier,
        required:required.length,defeated:run?required.filter(s=>run.slots[s.id].status==='defeated').length:0,
        status:run?run.status:d.enabled?'ready':'draft',cooldownEndsAt:run?run.cooldownEndsAt:0,
        fill:ready&&(active||!run&&offeredTiers(d).length===1),clear:!!(ready&&active&&(alive||run.staffFillUntil>Date.now())),
        canEdit:ready,canGo:!!(d.verified&&d.segments.length),filling:!!(active&&run.staffFillUntil>Date.now())};
    });
  }
  function staffPopulationChange(pid,id,revision,runId,runRevision,action,values){
    if(!isDungeonAdmin(pid))throw Error('Only an authorized admin may change dungeon population');
    if(action==='save'){
      if(!values||values.length!==3||!values.every(Number.isInteger))throw Error('Invalid dungeon population settings');
      const d=saveSettings(pid,id,revision,['maxAlive='+values[0],'cooldownMinSeconds='+values[1],'cooldownMaxSeconds='+values[2]]);
      return 'Dungeon population settings saved for its next run.';
    }
    return mutate(function(){
      var d=definitionOf(id),run=staffRunOf(d);
      checkRevision(d,revision);
      if((run?run.id:'')!==runId||(run?run.revision:0)!==runRevision)throw Error('The dungeon run changed. Refresh first');
      if(!d.enabled||!d.verified||engine.recovering||!engine.spawner)throw Error('The dungeon director is not ready');
      if(shutByStaff(d))throw Error('The dungeon is shut down. Open it first');
      assertSources(run?run.definition:d);
      emptyForStaff(run?run.definition:d);
      if(run&&!['active','suspended'].includes(run.status))throw Error('Wait for the reward or cooldown to finish');
      if(action==='fill'){
        if(!run){if(entryTiers(d).length!==1)throw Error('Let somebody choose the tier of this dungeon first');assertSources(d);run=engine.create(inRooms(d,entryTiers(d)[0]),Date.now());}
        if(run.definition.slots.filter(s=>run.slots[s.id].status==='alive').length>=run.definition.maxAlive)throw Error('The dungeon is already at its live cap');
        var previous=run.staffFillUntil;run.staffFillUntil=Date.now()+30000;
        try{engine.save(run);}catch(e){run.staffFillUntil=previous;throw e;}
        return 'Population fill queued within the normal dungeon cap. It stops on player entry.';
      }
      if(action!=='clear'||!run)throw Error('No active dungeon population to suspend');
      if(run.staffFillUntil){var oldFill=run.staffFillUntil;delete run.staffFillUntil;try{engine.save(run);}catch(e){run.staffFillUntil=oldFill;throw e;}}
      var count=0;
      Object.keys(run.slots).forEach(function(slotId){
        var st=run.slots[slotId];if(st.status!=='alive'&&!(st.status==='suspended'&&st.actorId&&st.instance))return;
        var identity={runId:run.id,slotId:slotId};var found=engine.spawner.inspect(st.actorId,st.instance,identity);
        if(!found||found.dead){if(st.status==='suspended'){delete st.actorId;delete st.instance;engine.save(run);}return;} // leave actual deaths to the ordinary director
        var before=clone(st);
        st.status='suspended';st.healthRatio=found.healthRatio;
        // Persist the suspension intent before destruction. An instance that
        // survives an interrupted removal is reconciled by the next pass.
        try{engine.save(run);}catch(e){Object.assign(st,before);throw e;}
        if(engine.spawner.destroy(st.actorId,st.instance,identity)===false)throw Error('A suspended enemy could not be removed; refresh before retry');
        delete st.actorId;delete st.instance;engine.save(run);count++;
      });
      return 'Suspended '+count+' dungeon enemies. Their defeat progress and rewards were preserved.';
    });
  }
  /*
    CLOSED AND OPENED BY STAFF, from the page of every dungeon (Staff, Content,
    Dungeons, by dungeon-rest.ts, which keeps what is shut down). A dungeon is
    closed when each of its tiers is on its cooldown, and tiers with rooms of
    their own are closed and opened together.
  */
  function tierRuns(d) {
    var keys = uniq(entryTiers(d).map(function (t) { return runKey(d, t); }).concat(runsOf(d.id).map(function (r) { return r.dungeonId; })));
    return keys.map(function (k) { return engine.runs.get(k) || null; });
  }
  function staffBuilt() {
    if (store.error) { return []; }
    return Array.from(engine.definitions.values()).filter(function (d) { return d.enabled && entryTiers(d).length > 0; }).map(function (d) {
      var runs = tierRuns(d), off = shutByStaff(d);
      var closed = off || runs.length > 0 && runs.every(function (r) { return !!r && r.status === 'cooldown'; });
      return { id: d.id, name: d.name, rooms: roomsOf(d), tiers: entryTiers(d), closed: closed,
        until: closed && !off ? Math.min.apply(null, runs.map(function (r) { return r.cooldownEndsAt; })) : 0 };
    });
  }
  /* Closes every tier. Returns when the last of them opens again, or 0 when there was nothing to close: a failed run, or a dungeon that needs a new walk, lets nobody in as it is. */
  function staffClose(id, now) {
    return mutate(function () {
      var d = definitionOf(id), ends = 0;
      if (engine.recovering || !engine.spawner) { throw new Error('The dungeons are still starting. Try again in a moment.'); }
      runsOf(id).forEach(function (run) {
        if (run.status === 'faulted') { return; }
        if (run.status !== 'cooldown') { engine.close(run, now); }
        ends = Math.max(ends, run.cooldownEndsAt);
      });
      uniq(entryTiers(d).map(function (t) { return runKey(d, t); })).forEach(function (key) {
        if (engine.runs.has(key)) { return; }
        try { assertSources(d); } catch (e) { dlog(d.name, 'lets nobody in as it is:', String(e && e.message || e)); return; }
        var tier = entryTiers(d).filter(function (t) { return runKey(d, t) === key; });
        ends = Math.max(ends, engine.create(inRooms(d, tier.indexOf(d.tier) >= 0 ? d.tier : tier[0]), now, true).cooldownEndsAt);
      });
      return ends;
    });
  }
  /* Ends the cooldown of every tier, so the next pass opens it, with people inside too. */
  function staffOpen(id, now) {
    return mutate(function () {
      runsOf(definitionOf(id).id).forEach(function (run) {
        if (run.status !== 'cooldown') { return; }
        var ends = run.cooldownEndsAt;
        run.cooldownEndsAt = Math.min(ends, now); run.openNow = true;
        try { engine.save(run); } catch (e) { run.cooldownEndsAt = ends; delete run.openNow; throw e; }
      });
    });
  }
  function where(actorId) {
    var cell = cellOf(actorId), pos = posOf(actorId);
    if (!cell || !pos) { throw new Error('The server cannot read where you stand.'); }
    var rot = [0, 0, 0]; try { var r = mp.get(actorId, 'angle'); if (vector(r)) { rot = [0, 0, r[2]]; } } catch (e) { dlog('could not read which way', Number(actorId).toString(16), 'faces; the point faces north:', e); }
    return { cell: cell, pos: pos, rot: rot };
  }
  function themeOf(d) {
    var list = store.content.themes;
    for (var i = 0; i < list.length; i++) { if (list[i].id === (d.themeId || d.theme)) { return list[i]; } }
    return null;
  }

  function create(pid, actorId, kind, name) {
    return mutate(function () {
      if (KINDS.indexOf(kind) < 0) { throw new Error('Choose what kind of place it is.'); }
      name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!name) { throw new Error('Give the dungeon a name.'); }
      var all = Array.from(engine.definitions.values());
      if (all.filter(function (d) { return d.owner && d.owner.profile === pid; }).length >= MAX_OWN && !isDungeonAdmin(pid)) {
        throw new Error('You already have ' + MAX_OWN + ' dungeons. Delete one first.');
      }
      if (all.length >= MAX_ALL) { throw new Error('The server holds as many dungeons as it may.'); }
      var w = where(actorId);
      var theme = dungeonTheme(kind);
      var d = { version: 1, id: 'built:' + newId(), name: name, revision: 1, enabled: false, verified: false, kind: kind,
        tier: 1, theme: theme, themeId: theme, aliases: [], sourceHash: '', warnings: [], segments: [], slots: [], chests: [],
        nativeActors: [], replacementActors: [], monsters: [], monsterWeights: {}, maxAlive: DEFAULT_MAX_ALIVE,
        activationDistance: 1024, suspendAfterMs: 120000, cooldownMinSeconds: 300, cooldownMaxSeconds: 900,
        healthMultiplier: 1, damageMultiplier: 1, monsterOverrides: {}, chestLootTier: 1, barrelLootTier: 1,
        owner: { profile: pid, name: nameOf(actorId) }, createdAt: new Date().toISOString(), home: { cell: w.cell, pos: w.pos } };
      var t = themeOf(d);
      d.monsters = (t ? t.monsters : DEFAULT_POOLS[theme]).filter(function (k) { return own(MONSTERS, k) && monsterAllowed(k, kind); });
      if (!d.monsters.length) { d.monsters = DEFAULT_POOLS.cave.slice(); d.themeId = 'cave'; d.theme = 'cave'; }
      relayout(d);
      validateDefinition(d);
      commit([d]);
      dlog(nameOf(actorId), '(profile ' + pid + ') made the draft', d.name, d.id, 'in', w.cell);
      return d;
    });
  }
  function addPoint(pid, actorId, id, rev, role) {
    return mutate(function () {
      var d = clone(definitionOf(id));
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev); requireDraft(d);
      if (d.slots.length >= MAX_POINTS) { throw new Error('A dungeon holds ' + MAX_POINTS + ' enemy points at most.'); }
      role = ['normal', 'elite', 'boss'].indexOf(role) >= 0 ? role : 'normal';
      var w = where(actorId);
      var n = 1; while (d.segments.some(function (s) { return s.id === 'p' + n; })) { n++; }
      var seg = { id: 'p' + n, cell: w.cell, center: w.pos.slice(), radius: POINT_RADIUS, neighbors: [], interior: !isExterior(w.cell) };
      var prev = d.segments[d.segments.length - 1];
      if (prev) { seg.neighbors.push(prev.id); prev.neighbors.push(seg.id); }
      d.segments.push(seg);
      d.slots.push({ id: 'p' + n, segment: seg.id, monsterKey: d.monsters[0], cell: w.cell, pos: w.pos.slice(), angle: w.rot.slice(), required: true, role: role });
      applyPool(d, d.monsters);
      d.revision++;
      validateDefinition(d);
      commit([d]);
      return d;
    });
  }
  function removePoint(pid, id, rev, slotId) {
    return mutate(function () {
      var d = clone(definitionOf(id));
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev); requireDraft(d);
      var slot = d.slots.filter(function (s) { return s.id === slotId; })[0];
      if (!slot) { throw new Error('There is no such enemy point.'); }
      d.slots = d.slots.filter(function (s) { return s.id !== slotId; });
      var seg = slot.segment;
      var gone = d.segments.filter(function (s) { return s.id === seg; })[0];
      d.segments = d.segments.filter(function (s) { return s.id !== seg; });
      d.segments.forEach(function (s) {
        var was = s.neighbors.indexOf(seg) >= 0;
        s.neighbors = s.neighbors.filter(function (x) { return x !== seg; });
        // Joins the walk again around the point taken out.
        if (was && gone) { gone.neighbors.forEach(function (o) { if (o !== s.id && o !== seg && s.neighbors.indexOf(o) < 0) { s.neighbors.push(o); } }); }
      });
      relayout(d); d.revision++;
      validateDefinition(d); commit([d]);
      return d;
    });
  }
  /* A chest the builder pressed while Add a chest was armed (rewards.cpp's checks, as the gamemode reads them). */
  var picking = g.__thornswoodDungeonPicking || {};
  g.__thornswoodDungeonPicking = picking;
  function claimChest(pid, actorId, dungeonId, refrId) {
    return mutate(function () {
      var d = clone(definitionOf(dungeonId));
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      requireDraft(d);
      if (d.chests.length >= MAX_CHESTS) { throw new Error('A dungeon holds ' + MAX_CHESTS + ' reward chests at most.'); }
      if (!(refrId > 0 && refrId < 0xff000000)) { throw new Error('Only a chest the world placed can pay; one somebody built cannot.'); }
      var baseId = 0; try { baseId = idOfDesc(mp.get(refrId, 'baseDesc')); } catch (e) { baseId = 0; }
      var base = null; try { base = mp.lookupEspmRecordById(baseId); } catch (e2) { base = null; }
      if (!base || !base.record || base.record.type !== 'CONT') { throw new Error('That is not a chest.'); }
      var ref = null; try { ref = mp.lookupEspmRecordById(refrId); } catch (e3) { ref = null; }
      if (ref && ref.record && ['XOWN', 'XESP', 'VMAD'].some(function (t) { return fieldsOf(ref, t).length; })) {
        throw new Error('That chest belongs to somebody, or to a quest, so it cannot pay.');
      }
      var desc = descOf(refrId);
      var used = Array.from(engine.definitions.values()).some(function (o) { return o.chests.some(function (c) { return c.id === desc; }); });
      if (used) { throw new Error('That chest already pays for a dungeon.'); }
      var edid = '';
      fieldsOf(base, 'EDID').forEach(function (bytes) { for (var i = 0; i < bytes.length && bytes[i]; i++) { edid += String.fromCharCode(bytes[i]); } });
      var kind = /barrel/i.test(edid) ? 'barrel' : 'chest';
      var p = posOf(refrId), cell = cellOf(refrId);
      if (!p || !cell) { throw new Error('The server cannot read where that chest stands.'); }
      d.chests.push({ id: desc, cell: cell, pos: p, main: false, kind: kind });
      relayout(d); d.revision++;
      validateDefinition(d); commit([d]);
      return d;
    });
  }
  function removeChest(pid, id, rev, chestId) {
    return mutate(function () {
      var d = clone(definitionOf(id));
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev); requireDraft(d);
      if (!d.chests.some(function (c) { return c.id === chestId; })) { throw new Error('There is no such chest.'); }
      d.chests = d.chests.filter(function (c) { return c.id !== chestId; });
      relayout(d); d.revision++;
      validateDefinition(d); commit([d]);
      return d;
    });
  }
  function setTheme(pid, id, rev, themeId) {
    return mutate(function () {
      var d = clone(definitionOf(id));
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev);
      var t = null;
      store.content.themes.forEach(function (x) { if (x.id === themeId) { t = x; } });
      if (!t || !t.monsters.length || (t.dwarvenOnly && d.kind !== 'dwarven_ruin')) { throw new Error('Choose a theme that fits this kind of place.'); }
      d.themeId = t.id; d.theme = t.id;
      if (JSON.stringify(t.monsters.slice().sort()) !== JSON.stringify(d.monsters.slice().sort())) {
        requireDraft(d);
        if (d.replacementActors && d.replacementActors.length) { restore(definitionOf(id)); }
        applyPool(d, t.monsters);
      }
      d.revision++;
      validateDefinition(d); commit([d]);
      return d;
    });
  }
  function readSettings(words) {
    var patch = {};
    words.forEach(function (w) {
      var m = /^([A-Za-z]+)=(-?[0-9]+(?:\.[0-9]+)?)$/.exec(String(w));
      if (!m || !own(SETTINGS, m[1])) { throw new Error('The line from the panel did not read.'); }
      var f = SETTINGS[m[1]], v = Number(m[2]);
      if (!bounded(v, f.min, f.max) || (f.integer && !int(v))) { throw new Error(f.label + ' is from ' + f.min + ' to ' + f.max + (f.integer ? ', a whole number' : '') + '.'); }
      patch[m[1]] = v;
    });
    return patch;
  }
  function applySettings(d, patch) {
    Object.keys(patch).forEach(function (k) {
      if (k === 'suspendAfterSeconds') { d.suspendAfterMs = patch[k] * 1000; } else { d[k] = patch[k]; }
    });
  }
  function saveSettings(pid, id, rev, words) {
    return mutate(function () {
      var prev = definitionOf(id), d = clone(prev);
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev);
      var offered=words.find(w=>String(w).startsWith('offeredTiers='));
      var numeric=words.filter(w=>!String(w).startsWith('offeredTiers='));
      var changed=readSettings(numeric);
      applySettings(d, changed);
      if(offered!==undefined){
        if(!isDungeonAdmin(pid))throw Error('Only admins can change offered tiers.');
        var value=String(offered).slice('offeredTiers='.length);
        if(!/^[1-5](,[1-5])*$/.test(value))throw Error('Select at least one offered tier.');
        d.offeredTiers=uniq(value.split(',').map(Number)).sort((a,b)=>a-b);
      } else if(d.offeredTiers && d.offeredTiers.indexOf(d.tier)<0) d.offeredTiers=[d.tier];
      if (d.cooldownMaxSeconds < d.cooldownMinSeconds) { throw new Error('The longest cooldown is at least the shortest.'); }
      d.revision++;
      validateDefinition(d);
      assertLootCapacity(d, containerLootFor(d));
      (d.offeredTiers||[d.tier]).forEach(tier=>definitionForTier(d,tier));
      commit([d]);
      return d;
    });
  }
  function setEnabled(pid, id, rev, on) {
    return mutate(function () {
      var prev = definitionOf(id), d = clone(prev);
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to change.'); }
      checkRevision(d, rev);
      if (on === d.enabled) { throw new Error(on ? 'It is on already.' : 'It is off already.'); }
      d.enabled = on; d.revision++;
      if (on) {
        if (!d.verified) { throw new Error('Walk the dungeon first: Check the layout.'); }
        validateDefinition(d);
        assertSources(d);
        assertLootCapacity(d, containerLootFor(d));
        d.slots.forEach(function (s) { if (!own(MONSTERS, s.monsterKey)) { throw new Error('Unknown dungeon monster: ' + s.monsterKey); } resolveCombat(d, s.monsterKey, s.role); });
        requireEmpty(d);
        (d.replacementActors || []).forEach(inspectVanilla);
      } else {
        validateDefinition(d);
      }
      commit([d]);
      // A dungeon turned off with no run gives the world's enemies back now.
      if (!on && !engine.runs.has(d.id)) { try { restore(prev); } catch (e) { dlog('could not give back the placed enemies of', d.id + ':', e); } }
      dlog('profile', pid, on ? 'turned on' : 'turned off', d.name, d.id);
      return d;
    });
  }
  function remove(pid, id, rev) {
    return mutate(function () {
      var d = definitionOf(id);
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to delete.'); }
      checkRevision(d, rev); requireDraft(d);
      var before = Array.from(engine.definitions.values());
      engine.setDefinitions(before.filter(function (x) { return x.id !== d.id; }));
      try { persist(); } catch (e) { engine.setDefinitions(before); throw e; }
      dlog('profile', pid, 'deleted', d.name, d.id);
      return d;
    });
  }
  function startWalk(pid, actorId, id, rev) {
    return mutate(function () {
      var d = definitionOf(id);
      if (!mayManage(pid, d)) { throw new Error('That dungeon is not yours to check.'); }
      checkRevision(d, rev);
      var run = runsOf(id)[0];
      if (run) {
        throw new Error(recoveryReason(run) ? 'Its last run failed. An admin backs it up and closes it first; then walk it again.'
          : 'Wait for its current run to end before walking it again.');
      }
      if (d.enabled) { throw new Error('Turn the dungeon off before walking it.'); }
      assertMonsterPolicy(d);
      var w = new Walk(pid, actorId, d, Date.now());
      walks.set(pid, w);
      return w;
    });
  }
  /* A walk's challenge goes to the builder's own game, whose
     dungeonValidationService answers it with ownerPanelDungeonProbeResult. */
  function askGame(actorId, packet) {
    try {
      var userId = mp.getUserByActor(actorId);
      if (typeof userId !== 'number' || !mp.isConnected(userId)) { return false; }
      mp.sendCustomPacket(userId, JSON.stringify(packet));
      return true;
    } catch (e) {
      dlog('could not ask the game of', actorId, 'to check a walk:', String(e && e.message || e));
      return false;
    }
  }
  var packets = g.__thornswoodCustomPackets = g.__thornswoodCustomPackets || {};
  packets.ownerPanelDungeonProbeResult = function (userId, type, content) {
    var actorId = 0;
    try { actorId = mp.getUserActor(userId) || 0; } catch (e) { actorId = 0; }
    var w = actorId ? walks.get(profileOf(actorId)) : null;
    if (!w || w.actorId !== actorId || !content || typeof content.token !== 'string') { return; }
    w.answer(content.token, Array.isArray(content.results) ? content.results.slice(0, PROBE_BATCH) : [],
      typeof content.error === 'string' ? content.error : '');
  };
  function pumpWalks(now) {
    walks.forEach(function (w, pid) {
      var actorId = 0;
      online().forEach(function (id) { if (profileOf(id) === pid) { actorId = id; } });
      if (!actorId || actorId !== w.actorId) { walks.delete(pid); return; }
      var d = engine.definitions.get(w.definition.id);
      if (w.status === 'checking' && (!d || d.revision !== w.definition.revision)) { w.cancel('The dungeon changed. Start the walk again.'); }
      var cell = cellOf(actorId), pos = posOf(actorId);
      if (cell && pos) { w.step(cell, pos, now); }
      if (w.status === 'complete' && !w.saved) {
        w.saved = true;
        try {
          mutate(function () {
            var cur = engine.definitions.get(w.definition.id);
            if (!cur || cur.revision !== w.definition.revision || runsOf(cur.id).length) { throw new Error('The dungeon changed during the walk'); }
            commit([w.finish(now)]);
          });
          dlog('profile', pid, 'walked', w.definition.name, w.definition.id);
        } catch (e) { w.fail(String(e && e.message || e).slice(0, 240)); }
        showTo(actorId, pid, '', true);
      }
      var sig = JSON.stringify(w.progress());
      if (w.signature !== sig) { w.signature = sig; showTo(actorId, pid, '', true); }
    });
  }
  /* The package's unlockPool: a failed run, backed up whole, closed, with no reward. */
  function recover(pid, id, rev, yes) {
    return mutate(function () {
      if (!isDungeonAdmin(pid)) { throw new Error('Only an admin can close a failed run.'); }
      if (yes !== 'yes') { throw new Error('Closing a failed run resets its progress with no reward. Say yes to go on.'); }
      var prev = definitionOf(id), run = runsOf(id).filter(function (r) { return r.status === 'faulted'; })[0] || engine.runs.get(id);
      checkRevision(prev, rev);
      if (!run || run.status !== 'faulted' || run.grants.length || run.cooldownEndsAt) { throw new Error('Only a failed run with no rewards can be closed.'); }
      requireEmpty(prev); requireEmpty(run.definition);
      var name = 'dungeon-run-backup-' + sha(run.id).slice(0, 24) + '.json';
      mp.writeFileWhole(privFile(name), JSON.stringify({ version: 1, reason: 'admin_' + recoveryReason(run) + '_unlock',
        archivedAt: new Date().toISOString(), run: run }));
      restore(run.definition);
      var next = clone(prev); next.enabled = false; next.revision++;
      commit([next]);
      engine.retireFaultedRun(run.dungeonId);
      dlog('profile', pid, 'closed the failed run', run.id, 'of', prev.name, 'backed up as', name);
      return name;
    });
  }
  function bulk(pid, search, words) {
    return mutate(function () {
      if (!isDungeonAdmin(pid)) { throw new Error('Only an admin can change many dungeons at once.'); }
      var patch = {};
      words.forEach(function (w) {
        var m = /^([A-Za-z]+)=([0-9.]+)$/.exec(String(w));
        if (!m || BULK_KEYS.indexOf(m[1]) < 0) { throw new Error('That setting cannot be changed for many dungeons at once.'); }
        patch[m[1]] = m[1] === 'enabled' ? m[2] === '1' : Number(m[2]);
      });
      var needle = lower(search === '*' ? '' : search);
      var picked = Array.from(engine.definitions.values()).filter(function (d) { return !needle || lower(d.name + ' ' + d.id).indexOf(needle) >= 0; });
      var changes = picked.map(function (prev) {
        var d = clone(prev);
        Object.keys(patch).forEach(function (k) { d[k] = patch[k]; });
        if(d.offeredTiers && d.offeredTiers.indexOf(d.tier)<0)d.offeredTiers=[d.tier];
        d.revision++;
        validateDefinition(d);
        assertLootCapacity(d, containerLootFor(d));
        if (d.enabled) { assertSources(d); if (!prev.enabled) { requireEmpty(d); } }
        return d;
      });
      if (changes.length) { commit(changes); }
      return changes.length;
    });
  }
  /* The scan, as Thornswood has it: a draft for every interior the dungeon loot block gives a tier. */
  function scan(pid) {
    return mutate(function () {
      if (!isDungeonAdmin(pid)) { throw new Error('Only an admin can draft the dungeon places.'); }
      var loot = g.__thornswoodDungeonLoot;
      var table = typeof BUILDING_BY_DOOR !== 'undefined' ? BUILDING_BY_DOOR : {};
      var names = typeof BUILDING_NAME !== 'undefined' ? BUILDING_NAME : {};
      var seen = {}, made = [], kept = 0;
      Object.keys(table).forEach(function (door) {
        var cell = String(table[door] || '');
        var tier = loot && loot.tierOf ? Number(loot.tierOf(lower(cell))) || 0 : 0;
        if (!cell || !tier || own(seen, lower(cell))) { return; }
        seen[lower(cell)] = true;
        var id = 'place:' + lower(cell);
        if (engine.definitions.has(id)) { kept++; return; }
        var name = String(names[cell] || names[lower(cell)] || cell).slice(0, 80);
        var kind = /mine/i.test(name) ? 'mine' : /dwemer|dwarven|mzul|nchu|ark|raldbthar|alftand|mzinch|bthar/i.test(name) ? 'dwarven_ruin'
          : /barrow|tomb|crypt|catacomb|hall/i.test(name) ? 'nordic_ruin' : /fort/i.test(name) ? 'fort' : /cave|grotto|den|hollow|lair/i.test(name) ? 'cave' : 'dungeon';
        var theme = dungeonTheme(kind);
        var d = { version: 1, id: id, name: name, revision: 1, enabled: false, verified: false, kind: kind, tier: Math.min(TOP_TIER, tier),
          theme: theme, themeId: theme, aliases: [], sourceHash: '', warnings: [], segments: [], slots: [], chests: [], nativeActors: [],
          replacementActors: [], monsters: DEFAULT_POOLS[theme].filter(function (k) { return monsterAllowed(k, kind); }), monsterWeights: {},
          maxAlive: DEFAULT_MAX_ALIVE, activationDistance: 1024, suspendAfterMs: 120000, cooldownMinSeconds: 300, cooldownMaxSeconds: 900,
          healthMultiplier: 1, damageMultiplier: 1, monsterOverrides: {}, chestLootTier: 1, barrelLootTier: 1,
          owner: { profile: 0, name: 'the load order' }, createdAt: new Date().toISOString(), home: { cell: cell, pos: null } };
        relayout(d); validateDefinition(d);
        if (engine.definitions.size + made.length < MAX_ALL) { made.push(d); }
      });
      if (made.length) { commit(made); }
      return { created: made.length, retained: kept };
    });
  }
  function teleport(pid, actorId, id) {
    if (!isDungeonStaff(pid)) { throw new Error('Only staff can go straight to a dungeon.'); }
    var d = definitionOf(id);
    var to = d.segments[0] ? { cell: d.segments[0].cell, pos: d.segments[0].center } : d.home && d.home.pos ? d.home : null;
    if (!to) { throw new Error('That dungeon has no point to go to yet.'); }
    mp.set(actorId, 'locationalData', { cellOrWorldDesc: to.cell, pos: to.pos.slice(), rot: [0, 0, 0] });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  }

  // ------------------------------------------------------------ themes and loot tiers (admins) --
  function saveContent(pid, rev, op) {
    return mutate(function () {
      if (!isDungeonAdmin(pid)) { throw new Error('Only an admin can change the themes and loot tiers.'); }
      if (String(rev) !== String(store.content.revision)) { throw new Error('The themes and loot tiers changed since the panel was drawn. Look again, then save.'); }
      var next = clone(store.content); next.revision++;
      var changes = [];
      if (op.theme) {
        var t = op.theme;
        if (!t.monsters.length) { throw new Error('A theme needs at least one monster.'); }
        t.monsters.forEach(function (k) {
          if (!own(MONSTERS, k) || !monsterAllowed(k, t.dwarvenOnly ? 'dwarven_ruin' : 'cave')) {
            throw new Error(k + ' does not fit this theme. Dwemer machines need Dwarven ruins only.');
          }
        });
        var old = null; next.themes.forEach(function (x, i) { if (x.id === t.id) { old = i; } });
        var using = Array.from(engine.definitions.values()).filter(function (d) { var th = themeOf(d); return th && th.id === t.id; });
        if (t.dwarvenOnly && using.some(function (d) { return d.kind !== 'dwarven_ruin'; })) { throw new Error('This theme is used outside Dwarven ruins.'); }
        var poolChanged = old !== null && JSON.stringify(next.themes[old].monsters.slice().sort()) !== JSON.stringify(t.monsters.slice().sort());
        if (old !== null) { next.themes[old] = t; } else { next.themes.push(t); }
        if (poolChanged) {
          using.forEach(function (prev) {
            var d = clone(prev); d.enabled = false; d.themeId = t.id; d.theme = t.id;
            applyPool(d, t.monsters.filter(function (k) { return monsterAllowed(k, d.kind); }));
            d.revision++; validateDefinition(d); changes.push(d);
          });
        }
      }
      if (op.deleteTheme) {
        if (Array.from(engine.definitions.values()).some(function (d) { return (d.themeId || d.theme) === op.deleteTheme; }) ||
            Array.from(engine.runs.values()).some(function (r) { return r.definition.themeId === op.deleteTheme; })) {
          throw new Error('Give the dungeons using this theme another one first.');
        }
        if (!next.themes.some(function (x) { return x.id === op.deleteTheme; })) { throw new Error('There is no such theme.'); }
        next.themes = next.themes.filter(function (x) { return x.id !== op.deleteTheme; });
      }
      if (op.lootTier) {
        var lt = op.lootTier, idx = -1;
        next.lootTiers.forEach(function (x, i) { if (x.tier === lt.tier) { idx = i; } });
        var tier = idx >= 0 ? next.lootTiers[idx] : newLootTier(lt.tier);
        tier[lt.kind] = lt.profile;
        if (idx < 0) { next.lootTiers.push(tier); }
        next.lootTiers.sort(function (a, b) { return a.tier - b.tier; });
        [lt.profile.fallback.baseId].concat(lt.profile.items.map(function (i) { return i.baseId; })).forEach(function (bid) {
          var rec = null; try { rec = mp.lookupEspmRecordById(bid).record; } catch (e) { rec = null; }
          if (!rec || (rec.flags & 0x20) || ['MISC', 'INGR', 'ALCH', 'AMMO', 'ARMO', 'WEAP', 'BOOK', 'SLGM', 'KEYM', 'LIGH', 'SCRL'].indexOf(rec.type) < 0) {
            throw new Error('Loot item ' + Number(bid).toString(16) + ' is missing or cannot go in a chest.');
          }
        });
      }
      validateContent(next);
      if (op.lootTier) { engine.definitions.forEach(function (d) { assertLootCapacity(d, containerLootFor(d, next)); }); }
      var before = store.content;
      store.content = next;
      try { if (changes.length) { commit(changes); } else { persist(); } } catch (e) { store.content = before; throw e; }
      return next;
    });
  }

  // ------------------------------------------------------------ the chest press --
  /* Every press on anything asks this, so it is one lookup, rebuilt when the file is written. */
  var chestIndex = { revision: -1, map: {} };
  function chestOwner(desc) {
    if (chestIndex.revision !== store.revision) {
      var map = {};
      engine.definitions.forEach(function (d) { if (d.enabled) { d.chests.forEach(function (c) { map[c.id] = { d: d, run: null }; }); } });
      engine.runs.forEach(function (run) { run.definition.chests.forEach(function (c) { map[c.id] = { d: run.definition, run: run }; }); });
      chestIndex = { revision: store.revision, map: map };
    }
    return own(chestIndex.map, desc) ? chestIndex.map[desc] : null;
  }
  function isContainer(refrId) {
    try { var r = mp.lookupEspmRecordById(idOfDesc(mp.get(refrId, 'baseDesc'))); return !!(r && r.record && r.record.type === 'CONT'); }
    catch (e) { return false; }
  }
  /*
    From onActivate, for every press on a container by a person. '' lets it
    go on; 'held' refuses it (a chest picked for a draft, or a reward chest
    still shut). The spoils block asks ownsChest so a reward chest does not
    pay the dungeon loot pile as well.
  */
  function pressed(actorId, refrId) {
    var pid = profileOf(actorId);
    if (!pid) { return ''; }
    if (own(picking, pid) && isContainer(refrId)) {
      var pick = picking[pid];
      delete picking[pid];
      if(focus[pid]&&focus[pid].embedded&&!isDungeonStaff(pid))return '';
      try { claimChest(pid, actorId, pick, refrId); tell(pid, 'That chest pays when the dungeon is cleared. Walk the dungeon again before turning it on.'); }
      catch (e) { tell(pid, String(e && e.message || e)); }
      if(!focus[pid]||!focus[pid].embedded||focus[pid].open)showTo(actorId,pid,'',true);
      return 'held';
    }
    var desc = descOf(refrId);
    var owner = desc ? chestOwner(desc) : null;
    if (!owner) { return ''; }
    var mark = null; try { mark = mp.get(refrId, REWARD_MARK) || null; } catch (e2) { mark = null; }
    if (mark && mark.ready) {
      var run = owner.run, loot = g.__thornswoodDungeonLoot;
      if (run && run.status === 'reward_pending' && run.definition.tier === 1 && loot && loot.reserveManaged) {
        var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
        var pos = mp.get(actorId, 'pos');
        var isInside = vector(pos) && run.definition.segments.some(s => s.cell === cell &&
          (s.interior !== false || dist2(pos, s.center) <= Math.pow(s.radius + run.definition.activationDistance, 2)));
        if (!isInside ||
            !loot.reserveManaged([actorId], cell, run.id)) {
          tell(pid, 'Tier 1 reward is locked for this character.'); return 'held';
        }
      }
      return '';
    }
    if (!mark && !owner.run) { return ''; }
    tell(pid, 'This chest stays shut until every enemy in ' + owner.d.name + ' is down.');
    return 'held';
  }
  function grantEmpty(gr) {
    if(!gr.opened)return false;
    try {
      var ref=chestRef(gr.chest);
      var inv=mp.get(ref,'inventory');
      return !!(inv&&Array.isArray(inv.entries)&&!inv.entries.some(e=>Number(e.count)>0));
    }
    catch(error){return false;}
  }
  function noteLoot(actor,source,baseId,count) {
    if(!Number.isSafeInteger(count)||count<=0||!Number.isSafeInteger(baseId)||baseId<=0)return;
    var holder=chestOwner(descOf(source));
    if(!holder||!holder.run||holder.run.status!=='reward_pending')return;
    var run=holder.run, pid=profileOf(actor), social=g.__thornswoodSocial;
    if(!pid)return;
    var party=social&&social.partyOf&&social.partyOf(pid);
    var item=g.__thornswoodProperty&&g.__thornswoodProperty.itemName;
    var label=item?item({baseId:baseId}):'';
    if(!label)return;
    var previous=run.lootLog||[];
    run.lootLog=previous.concat([{profile:pid,name:nameOf(actor),item:String(label).slice(0,100),count:count,audience:party?party.members.slice():[pid]}]).slice(-40);
    try {engine.save(run);}catch(error){dlog('Dungeon loot receipt was not saved:',error);}
  }
  function ownsChest(refrId) { var desc = descOf(refrId); return !!desc && !!chestOwner(desc); }

  // ------------------------------------------------------------ the zone title --
  var zone = g.__thornswoodDungeonZone || { seq: 0, sig: {} };
  g.__thornswoodDungeonZone = zone;
  function pushZones(players, now) {
    var seen = {};
    players.forEach(function (p) {
      seen[p.id] = true;
      var v = engine.playerView(p);
      var run=v&&engine.runs.get(v.dungeonId), pid=profileOf(p.id), social=g.__thornswoodSocial;
      var party=pid&&social&&social.partyOf&&social.partyOf(pid), known=pid&&social&&social.knownOf?social.knownOf(pid):[];
      var receipts=run&&(run.lootLog||[]).filter(row=>row.audience.includes(pid)&&(!party?row.profile===pid:party.members.includes(row.profile))).map(row=>({item:row.item,count:row.count,who:row.profile===pid?'You':known.includes(row.profile)?row.name:'Stranger'}));
      var chests=run?run.definition.chests.length:0, looted=run?run.grants.filter(grantEmpty).length:0;
      var partyInside=party&&run?players.filter(other=>party.members.includes(profileOf(other.id))&&run.definition.segments.some(seg=>seg.interior!==false&&seg.cell===other.cell)).length:0;
      var payload = v ? { protocolVersion: 3, zoneName: v.name, isDungeon: true, tier: v.tier, defeated: v.defeated, total: v.total,
        status: v.status, chests:chests,looted:looted,partyInside:partyInside,receipts:receipts||[],cooldownRemainingSeconds: Math.max(0, Math.ceil((v.cooldownEndsAt - now) / 1000)) } : null;
      var sig = v ? JSON.stringify([v.dungeonId, v.tier, v.defeated, v.total, v.status, v.cooldownEndsAt,chests,looted,partyInside,receipts]) : '';
      if ((zone.sig[p.id] || '') === sig) { return; }
      zone.sig[p.id] = sig;
      try { mp.set(p.id, ZONE_PROPERTY, { sequence: ++zone.seq, payload: payload }); } catch (e) { zone.sig[p.id] = ''; dlog('the zone title was not sent to', Number(p.id).toString(16) + '; it is sent again next tick:', e); }
    });
    Object.keys(zone.sig).forEach(function (k) { if (!seen[k]) { delete zone.sig[k]; } });
  }

  // ------------------------------------------------------------ the panel's view --
  var shownAt = 0;
  var focus = g.__thornswoodDungeonFocus || {};
  g.__thornswoodDungeonFocus = focus;
  function row(d) {
    var run = engine.runs.get(d.id);
    var required=d.slots.filter(function(slot){return slot.required;});
    return { id: d.id, name: d.name, kind: d.kind, kindWord: KIND_WORDS[d.kind] || d.kind, tier: d.tier, enabled: d.enabled, verified: d.verified,
      owner: d.owner ? d.owner.name || '' : '', points: d.slots.length, chests: d.chests.length, status: run ? run.status : (d.enabled ? 'ready' : 'draft'), defeated:run?required.filter(function(slot){return run.slots[slot.id]&&run.slots[slot.id].status==='defeated';}).length:0, total:required.length,cooldownEndsAt:run?run.cooldownEndsAt:0 };
  }
  function detail(d, pid) {
    var run = engine.runs.get(d.id), w = walks.get(pid), t = themeOf(d);
    var req = d.slots.filter(function (s) { return s.required; });
    return { id: d.id, name: d.name, kind: d.kind, kindWord: KIND_WORDS[d.kind], revision: d.revision, tier: d.tier, enabled: d.enabled,
      verified: d.verified, mine: !!(d.owner && d.owner.profile === pid), owner: d.owner ? d.owner.name : '', may: mayManage(pid, d),
      themeId: t ? t.id : '', themeName: t ? t.name : '', monsters: d.monsters.map(function (k) { return { key: k, name: MONSTERS[k] ? MONSTERS[k].name : k }; }),
      offeredTiers:offeredTiers(d),warnings: d.warnings, sourceChanged: sourcesChanged(d),
      points: d.slots.map(function (s) { return { id: s.id, role: s.role, monster: MONSTERS[s.monsterKey] ? MONSTERS[s.monsterKey].name : s.monsterKey }; }),
      chests: d.chests.map(function (c) { return { id: c.id, kind: c.kind || 'chest' }; }),
      settings: { tier: d.tier, maxAlive: d.maxAlive, activationDistance: d.activationDistance, suspendAfterSeconds: Math.round(d.suspendAfterMs / 1000),
        cooldownMinSeconds: d.cooldownMinSeconds, cooldownMaxSeconds: d.cooldownMaxSeconds, healthMultiplier: d.healthMultiplier,
        damageMultiplier: d.damageMultiplier, chestLootTier: d.chestLootTier || 1, barrelLootTier: d.barrelLootTier || 1 },
      replaced: (d.replacementActors || []).length, protectedActors: (d.nativeActors || []).filter(function (a) { return a.protected; }).length,
      progress: run ? { status: run.status, defeated: req.filter(function (s) { return run.slots[s.id] && run.slots[s.id].status === 'defeated'; }).length,
        total: req.length, cooldownEndsAt: run.cooldownEndsAt, error: String(run.error || '').slice(0, 300), recoveryReason: recoveryReason(run) || '' } : null,
      walk: w && w.definition.id === d.id ? w.progress() : null,
      picking: picking[pid] === d.id };
  }
  function viewFor(pid, said, ok) {
    var f = focus[pid] || {};
    var admin = isDungeonAdmin(pid);
    var needle = lower(f.search || '');
    var staff = isDungeonStaff(pid), staffList=f.embedded===true&&staff;
    var all = Array.from(engine.definitions.values());
    var list = all.filter(function (d) { return admin || staffList || (d.owner && d.owner.profile === pid); })
      .filter(function (d) { return !needle || lower(d.name + ' ' + d.id + ' ' + (d.owner ? d.owner.name : '')).indexOf(needle) >= 0; });
    var sel = f.id && engine.definitions.has(f.id) ? engine.definitions.get(f.id) : null;
    if (sel && !admin && !staffList && !(sel.owner && sel.owner.profile === pid)) { sel = null; }
    shownAt = Math.max(Date.now(), shownAt + 1);
    return { at: shownAt, open: true, embedded: f.embedded===true, said: said || '', ok: ok !== false, error: store.error, admin: admin, staff: isDungeonStaff(pid),
      search: f.search || '', total: list.length, rows: list.slice(0, 50).map(row), detail: sel ? detail(sel, pid) : null,
      kinds: KINDS.filter(function (k) { return k !== 'unknown'; }).map(function (k) { return { key: k, name: KIND_WORDS[k] }; }),
      themes: store.content.themes.map(function (t) { return { id: t.id, name: t.name, dwarvenOnly: t.dwarvenOnly, monsters: t.monsters.slice() }; }),
      lootTiers: clone(store.content.lootTiers), contentRevision: store.content.revision,
      monsterChoices: Object.keys(MONSTERS).filter(function (k) { return monsterAllowed(k, 'dwarven_ruin'); })
        .map(function (k) { return { key: k, name: MONSTERS[k].name, dwarvenOnly: !monsterAllowed(k, 'cave') }; }),
      settings: Object.keys(SETTINGS).map(function (k) { var s = SETTINGS[k]; return { key: k, label: s.label, min: s.min, max: s.max, integer: s.integer }; }),
      engine: { reward: ENGINE.reward(), combat: ENGINE.combat() },
      max: { own: MAX_OWN, points: MAX_POINTS, chests: MAX_CHESTS } };
  }
  function showTo(actorId, pid, said, ok) {
    if (!actorId) { return; }
    var f=focus[pid];
    if(f&&said!==undefined){f.said=said;f.ok=ok;}
    try { mp.set(actorId, PANEL_PROPERTY, viewFor(pid, said===undefined&&f?f.said:said, ok===undefined&&f?f.ok:ok)); } catch (e) { dlog('could not send the panel to', Number(actorId).toString(16) + ':', e); }
  }
  /* Everybody looking at one dungeon sees its new revision. */
  function showWatchers(id, exceptActor) {
    online().forEach(function (a) {
      if (a === exceptActor) { return; }
      var pid = profileOf(a);
      if (pid && focus[pid] && focus[pid].open && focus[pid].id === id) { showTo(a, pid, '', true); }
    });
  }

  // ------------------------------------------------------------ the lines --
  function command(parts, actorId, profileId, toProfile) {
    var pid = Number(profileId) || 0;
    var verb = lower(parts[1] || 'open');
    var say = function (line, ok) { showTo(actorId, pid, line, ok); };
    if (!actorId) { toProfile(pid, 'You are not in the world yet.'); return true; }
    var f = focus[pid] = focus[pid] || {};
    try {
      if(verb==='esc'&&typeof mp.getActorRuntimeIdentity==='function')f.runtime=mp.getActorRuntimeIdentity(actorId);
      if (verb === 'open' || verb === 'view' || verb === 'esc') {
        if(verb==='esc'&&!isDungeonStaff(pid)){f.open=false;delete picking[pid];mp.set(actorId,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:true,revoked:true});return true;}
        if(verb==='open'){f.embedded=false;delete picking[pid];}
        if(verb==='esc'){f.embedded=true;delete picking[pid];}
        if(f.embedded&&!isDungeonStaff(pid)){f.open=false;delete picking[pid];mp.set(actorId,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:true,revoked:true});return true;}
        f.open = true;
        if (verb === 'view') { f.id = String(parts[2] || ''); f.search = parts.slice(3).join(' ').slice(0, 80); }
        say('', true); return true;
      }
      if (verb === 'close' || verb==='escclose') {
        if(verb==='escclose'&&!f.embedded)return true;
        f.open=false;delete picking[pid];mp.set(actorId,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:f.embedded===true});f.embedded=false;return true;
      }
      if (f.embedded&&!isDungeonStaff(pid)){f.open=false;mp.set(actorId,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:true,revoked:true});return true;}
      if (verb === 'create') {
        var d0 = create(pid, actorId, lower(parts[2]), parts.slice(3).join(' '));
        f.id = d0.id; say('Made ' + d0.name + '. Stand where an enemy should wait and add a point; press Add a chest, then E on a chest.', true); return true;
      }
      if (verb === 'point') { var d1 = addPoint(pid, actorId, parts[2], parts[3], lower(parts[4])); f.id = d1.id; say('Point added where you stand.', true); showWatchers(d1.id, actorId); return true; }
      if (verb === 'unpoint') { var d2 = removePoint(pid, parts[2], parts[3], String(parts[4] || '')); say('Point taken out.', true); showWatchers(d2.id, actorId); return true; }
      if (verb === 'chest') {
        var dc = definitionOf(parts[2]);
        if (!mayManage(pid, dc)) { throw new Error('That dungeon is not yours to change.'); }
        checkRevision(dc, parts[3]); requireDraft(dc);
        picking[pid] = dc.id; f.id = dc.id;
        if(f.embedded){f.open=false;mp.set(actorId,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:true,picking:true});toProfile(pid,'Press E on the chest or barrel that should pay.');return true;}
        say('Press E on the chest or barrel that should pay. Close the panel first.', true); return true;
      }
      if (verb === 'unchest') { var d3 = removeChest(pid, parts[2], parts[3], String(parts[4] || '')); say('Chest taken out.', true); showWatchers(d3.id, actorId); return true; }
      if (verb === 'theme') { var d4 = setTheme(pid, parts[2], parts[3], String(parts[4] || '')); say('Theme saved. Walk the dungeon again if its enemies changed.', true); showWatchers(d4.id, actorId); return true; }
      if (verb === 'set') { var d5 = saveSettings(pid, parts[2], parts[3], parts.slice(4)); say('Saved for its next run.', true); showWatchers(d5.id, actorId); return true; }
      if (verb === 'validate') { startWalk(pid, actorId, parts[2], parts[3]); f.id = String(parts[2]); say('The walk has started. Stand on each point and beside each chest.', true); return true; }
      if (verb === 'stop') { var w = walks.get(pid); if (w) { w.cancel(); } walks.delete(pid); say('The walk stopped.', true); return true; }
      if (verb === 'enable' || verb === 'disable') { var d6 = setEnabled(pid, parts[2], parts[3], verb === 'enable'); say(verb === 'enable' ? d6.name + ' is on. Its enemies wake when somebody comes in.' : d6.name + ' is off.', true); showWatchers(d6.id, actorId); return true; }
      if (verb === 'delete') { var d7 = remove(pid, parts[2], parts[3]); if (f.id === d7.id) { delete f.id; } say(d7.name + ' is deleted.', true); return true; }
      if (verb === 'teleport') { teleport(pid, actorId, parts[2]); say('Sent to the dungeon.', true); return true; }
      if (verb === 'recover') { var b = recover(pid, parts[2], parts[3], lower(parts[4])); say('The failed run is backed up (' + b + ') and closed. Walk the dungeon again, then turn it on.', true); return true; }
      if (verb === 'bulk') { var n = bulk(pid, String(parts[2] || '*'), parts.slice(3)); say('Saved for the next run of ' + n + (n === 1 ? ' dungeon.' : ' dungeons.'), true); return true; }
      if (verb === 'scan') { var s = scan(pid); say('Drafted ' + s.created + ' dungeon places and kept ' + s.retained + '. Each needs its points, chests and a walk.', true); return true; }
      if (verb === 'themesave') {
        var monsters = String(parts[5] || '').split(',').filter(function (x) { return !!x; });
        saveContent(pid, parts[2], { theme: { id: String(parts[3] || ''), dwarvenOnly: parts[4] === '1', monsters: monsters, name: parts.slice(6).join(' ').slice(0, 100) } });
        say('Theme saved. Dungeons whose enemies changed are off until they are walked again.', true); return true;
      }
      if (verb === 'themedelete') { saveContent(pid, parts[2], { deleteTheme: String(parts[3] || '') }); say('Theme deleted.', true); return true; }
      if (verb === 'tiersave') {
        var kind = lower(parts[4]);
        if (kind !== 'chest' && kind !== 'barrel') { throw new Error('A loot tier is for a chest or a barrel.'); }
        var fb = String(parts[6] || '').split(':');
        var items = String(parts[7] || '').split(',').filter(function (x) { return !!x; }).map(function (x) {
          var q = x.split(':');
          return { baseId: parseInt(q[0], 16), minCount: Number(q[1]), maxCount: Number(q[2]), chance: Number(q[3]) };
        });
        var profile = { fillChance: Number(parts[5]), items: items, fallback: { baseId: parseInt(fb[0], 16), count: Number(fb[1] || 1) } };
        saveContent(pid, parts[2], { lootTier: { tier: Number(parts[3]), kind: kind, profile: profile } });
        say('Loot tier ' + Number(parts[3]) + ' saved. It pays from the next run.', true); return true;
      }
      say('The dungeon panel does not know that one, so nothing changed.', false);
      dlog('refused an unknown line from profile', pid + ':', verb);
    } catch (e) {
      var why = String(e && e.message || e).slice(0, 300);
      say(why + (/[.!?]$/.test(why) ? '' : '.') + ' Nothing changed.', false);
    }
    return true;
  }

  // ------------------------------------------------------------ properties and the clock --
  function ownerScript(name, stamp) {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.' + stamp + ' === v.' + (name === 'zone' ? 'sequence' : 'at') + ') { return; }',
      '    st.' + stamp + ' = v.' + (name === 'zone' ? 'sequence' : 'at') + ';',
      '    var body = JSON.stringify(v);',
      '    var src = "(function(){try{" +',
      '      "var d=" + body + ";" +',
      '      "if(window.thornswoodDungeons&&window.thornswoodDungeons.' + (name === 'zone' ? 'setZone' : 'setData') + '){window.thornswoodDungeons.' + (name === 'zone' ? 'setZone' : 'setData') + '(d);}" +',
      '      "}catch(e){/* the page is not up: the next send draws it */}})();";',
      '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
      '  } catch (e) { /* an owner script has nowhere to say it */ }',
      '})();'
    ].join('\n');
  }
  try { mp.makeProperty(ZONE_PROPERTY, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: ownerScript('zone', 'thornswoodDungeonZoneSeq'), updateNeighbor: '' }); } catch (e) { /* made already by the load before this one: a property is made once a server run */ }
  try { mp.makeProperty(PANEL_PROPERTY, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: ownerScript('panel', 'thornswoodDungeonsAt'), updateNeighbor: '' }); } catch (e) { /* made already by the load before this one: a property is made once a server run */ }

  // The director takes one step a second. A running person can cross the
  // 300 unit rune in less than that. Between those steps, read only people
  // already in one of the six rooms. Never trust the last room or position.
  var runeWatch = [];
  function betweenSteps() {
    if (!alive || !runeWatch.length) return;
    var loot = g.__thornswoodDungeonLoot;
    if (!loot || !loot.checkRunes) return;
    var near = [];
    runeWatch.forEach(function (id) {
      var cell = cellOf(id), pos = cell && posOf(id);
      if (pos) near.push({ id: id, cell: cell, pos: pos });
    });
    loot.checkRunes(near, Date.now());
  }

  var alive = true, nextPanelRefresh=0;
  function tickOnce(now) {
    if (!alive) { return; }
    now = now || Date.now();
    pumpWalks(now);
    var players = [];
    online().forEach(function (id) {
      var cell = cellOf(id), pos = posOf(id);
      if (cell && pos) { players.push({ id: id, cell: cell, pos: pos }); }
    });
    if (!store.error && (engine.enabledCount || engine.runs.size)) {
      try { engine.tick(players.filter(function (p) { return engine.candidateIds(p.cell).length; }), now); }
      catch (e) { dlog('the director stopped this pass:', String(e && e.message || e)); }
    }
    pushZones(players, now);
    var loot = g.__thornswoodDungeonLoot;
    if (loot && loot.checkRunes) runeWatch = loot.checkRunes(players, now) || [];
    if (loot && loot.uniquesTick) {
      try { loot.uniquesTick(players.map(function (p) { return p.id; }), now); }
      catch (e) { dlog('could not look after the one-of-a-kind things:', String(e && e.message || e)); }
    }
    // Who is at an outdoor camp (dungeon-camps.ts), before what glows for them.
    var camps = g.__thornswoodDungeonCamps;
    if (camps) camps.look(players);
    if (loot && loot.showGlow) loot.showGlow(players);
    if(now>=nextPanelRefresh){
      nextPanelRefresh=now+2000;
      players.forEach(function(person){
        var pid=profileOf(person.id),f=focus[pid];
        if(!f||!f.open||!f.embedded)return;
        if(f.runtime&&typeof mp.getActorRuntimeIdentity==='function'&&mp.getActorRuntimeIdentity(person.id)!==f.runtime){f.open=false;delete picking[pid];return;}
        if(!isDungeonStaff(pid)){f.open=false;delete picking[pid];mp.set(person.id,PANEL_PROPERTY,{at:++shownAt,open:false,embedded:true,revoked:true});return;}
        showTo(person.id,pid);
      });
    }
  }
  if (g.__thornswoodDungeonsTimer) { try { clearInterval(g.__thornswoodDungeonsTimer); } catch (e) { dlog('the last load\'s clock did not stop:', e); } }
  g.__thornswoodDungeonsTimer = setInterval(function () {
    try { tickOnce(Date.now()); } catch (e) { dlog('tick threw:', e); }
  }, TICK_MS);
  var runeTimer = setInterval(function () {
    try { betweenSteps(); } catch (e) { dlog('could not check a rune:', String(e)); }
  }, 100);

  function entryDefinition(cell) {
    var key=String(cell||'').toLowerCase();
    return Array.from(engine.definitions.values()).find(function(d){return d.enabled && d.segments.some(function(s){return String(s.cell).toLowerCase()===key && s.interior!==false;});});
  }
  function selectEntryTier(cell,tier) {
    var def=entryDefinition(cell);
    if(!def||store.error||shutByStaff(def))return null;
    // Each tier of a place with copies is its own run; anywhere else the one run is the tier.
    var run=engine.runs.get(runKey(def,tier));
    if(run)return run.definition.tier===tier&&run.status!=='faulted'&&run.status!=='cooldown'?run:null;
    if(entryTiers(def).indexOf(tier)<0)return null;
    try { assertSources(def);return engine.create(inRooms(def,tier),Date.now()); }
    catch(error){dlog('Could not select dungeon tier:',error);return null;}
  }
  g.__thornswoodDungeons = {
    command: command, pressed: pressed, ownsChest: ownsChest,noteLoot:noteLoot, tick: tickOnce, engine: engine, store: store, walks: walks,
    entryState: function (cell) {
      var def=entryDefinition(cell);
      if (!def) return null;
      var run = engine.runs.get(def.id), off = shutByStaff(def);
      var stands = function (r) { return { runId: r && r.id, status: off ? 'cooldown' : r.status, cooldownEndsAt: off ? 0 : r.cooldownEndsAt }; };
      if (!tierPlaceOf(def)) {
        return { offered:run?[run.definition.tier]:offeredTiers(def), runId:run&&run.id, tier: run ? run.definition.tier : def.tier, shut: off, status: off ? 'cooldown' : run ? run.status : 'ready', cooldownEndsAt: run && !off ? run.cooldownEndsAt : 0 };
      }
      // A place with copies offers every tier at once; each tier's run, if it has one, says how that tier stands.
      var tiers = entryTiers(def), runs = {};
      tiers.forEach(function (t) {
        var r = engine.runs.get(runKey(def, t));
        if (r || off) { runs[t] = stands(r); }
      });
      return { offered: tiers, copies: true, runs: runs, runId: run && run.id, tier: tiers[0], shut: off, status: off ? 'cooldown' : run ? run.status : 'ready',
        cooldownEndsAt: run && !off ? run.cooldownEndsAt : 0 };
    },
    /* The run going on in a room, by name, or '' (#10541). */
    runIn: function (cell) {
      var at = '';
      (engine.interiorsByCell.get(cell) || new Set()).forEach(function (id) {
        var run = engine.runs.get(id);
        if (run && run.status === 'active') { at = 'run ' + run.id; }
      });
      return at;
    },
    staffBuilt:staffBuilt,staffClose:staffClose,staffOpen:staffOpen,selectEntryTier:selectEntryTier,staffPopulationRows:staffPopulationRows,staffPopulationChange:staffPopulationChange,staffPopulationDestination:staffPopulationDestination,viewFor: viewFor, isDungeonLocation: function (cell, pos) { return engine.isDungeonLocation(cell, pos); },
    reportDeath: function (id, instance) { engine.reportDeath(id, instance); },
    validateDefinition: validateDefinition, validateContent: validateContent, monsterAllowed: monsterAllowed, layoutHash: layoutHash,
    createGrants: createGrants, resolveCombat: resolveCombat, seededRandom: seededRandom, ENGINE: ENGINE, MONSTERS: MONSTERS,
    DEFAULT_POOLS: DEFAULT_POOLS, FILE: FILE, ZONE_PROPERTY: ZONE_PROPERTY, PANEL_PROPERTY: PANEL_PROPERTY, REWARD_MARK: REWARD_MARK,
    ACTOR_MARK: ACTOR_MARK, TOP_TIER: TOP_TIER, MAX_OWN: MAX_OWN,
    shutdown: function () {
      alive = false;
      clearInterval(runeTimer);
      if (g.__thornswoodDungeonsTimer) { try { clearInterval(g.__thornswoodDungeonsTimer); } catch (e) { dlog('the clock did not stop:', e); } g.__thornswoodDungeonsTimer = null; }
      engine.detach();
      g.__thornswoodDungeonStore = null;
    }
  };
  dlog('ready:', engine.definitions.size, 'dungeons,', engine.enabledCount, 'on,', engine.runs.size, 'runs' +
       (store.error ? '; off: ' + store.error : '') +
       '; engine natives: reward ' + ENGINE.reward() + ', combat ' + ENGINE.combat() + ', fences ' + ENGINE.fences());
})();
// ==== end thornswood dungeons ====
