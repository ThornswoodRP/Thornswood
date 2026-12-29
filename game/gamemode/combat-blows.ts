// ==== thornswood combat blows ====
/*
  WHAT A BLOW DOES BESIDE ITS DAMAGE (#9823).

  Patrick's answers of 27 Dec 2026 on combat (docs\DECIDED.md, "Combat"):
  a shield bash staggers anything up to a bear and a power attack does it one
  time in three; giants and mammoths throw a person down, a bear and a troll's
  heavy swing stagger one; a perfect block staggers who struck; an axe leaves
  an enemy bleeding for a few seconds; and a swing without the stamina for it
  does half. mp.onBlow (warrior-maneuvers.ts) asks blow() last, once the perks and
  the maneuvers have said what they change, so what this halves is the whole
  blow and what this calls a killing blow is one.

  WHO IS TOO BIG. The warrior's own kill table (WARRIOR_KILL, event-handlers.ts)
  already ranks every race in the load order by how hard it is, and a bear is
  worth 4 pieces. Whatever is worth more (a giant, a mammoth, a dragon, a
  dragon priest, a centurion, a lurker, a werewolf) is staggered by Break and
  Wreck only, and so is the boss of a dungeon room, whatever its race.

  WHO STAGGERS WHOM. The same rule both ways: a person's bash and an enemy's
  are one rule, and between two people it is the same again. Plant refuses
  every one of them, and Unshakeable does while the person blocks (staggerOf
  in the maneuvers block). Break and Wreck do not come through here: they work
  on the big ones, every time, and wait for nothing.

  IN MEMORY ONLY, on globalThis, so a hot reload keeps it: nothing here lasts
  longer than a minute.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  function blog() {
    console.log('[thornswood blows] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function hex(id) { return Number(id).toString(16); }

  var RULES = {
    big: 5,               // kill pieces from which only Break and Wreck stagger (a bear is 4)
    powerOneIn: 3,        // a power attack staggers one time in this many
    restMs: 4000,         // before the same body can be staggered again
    // What a swing takes from the stamina of who makes it, by the weapon's
    // animation type: fists, sword, dagger, war axe, mace, greatsword,
    // battleaxe and warhammer. It is taken on the person's own machine, by
    // the same numbers (SWING_COST in game/plugins/thornswood-front.js).
    swingCost: [3, 4, 3, 5, 5, 6, 8],
    tirelessShare: 0.5,   // of it, while Tireless is held
    tiredShare: 0.5,      // what a swing keeps that began with less than it costs
    tiredLineMs: 30000,   // the line that says so, no more often than this
    axeShare: 0.03,       // of the blow, each second an axe's wound bleeds
    axeSeconds: 5,
    helpMs: 60000,        // how long a blow counts as part of a kill
    fistMs: 1000,         // the last blow, and the fall it caused
    fightMs: 30000,       // how long after a blow with a person leaving is leaving a fight
    stayMs: 60000         // how long a character stays whose owner left one
  };
  var FISTS = 0x1f4;

  var ST = g.__thornswoodBlowState || (g.__thornswoodBlowState = {});
  if (!ST.rest) { ST.rest = {}; }       // body -> when it can be staggered again
  if (!ST.bleeds) { ST.bleeds = {}; }   // enemy -> { by, each, left }
  if (!ST.helped) { ST.helped = {}; }   // enemy -> { person: when }
  if (!ST.last) { ST.last = {}; }       // person -> { by, fists, at }, the last blow on them
  if (!ST.fights) { ST.fights = {}; }   // person -> { with, at }, the last blow with a person
  if (!ST.stays) { ST.stays = {}; }     // person whose owner left a fight -> until when they stay
  if (!ST.told) { ST.told = {}; }       // person -> when they were told they are tired

  function now() { return Date.now(); }
  function read(id, what) {
    try { return mp.get(id, what); }
    catch (e) { blog('could not read', what, 'of', hex(id) + ':', e); return null; }
  }
  function personOf(id) { return Number(read(id, 'profileId')) > 0; }
  function outOfIt(id) {
    var down = read(id, 'thornswoodDown');
    return read(id, 'isDead') !== false || !!(down && down.down);
  }

  /* The kill table's line for a body's race: { kind, pieces }. */
  var lines = null;
  function lineOf(id) {
    if (!lines) {
      lines = {};
      WARRIOR_KILL.kinds.concat(WARRIOR_KILL.unnamed).forEach(function (row) {
        row[2].forEach(function (race) { lines[String(race).toLowerCase()] = { kind: row[0], pieces: row[1] }; });
      });
    }
    var race = String(raceEdidOf(id) || '').toLowerCase();
    return has(lines, race) ? lines[race] : { kind: '', pieces: WARRIOR_KILL.fallback };
  }
  function tooBig(id) {
    if (lineOf(id).pieces >= RULES.big) { return true; }
    var dungeons = g.__thornswoodDungeonLoot;
    return !!(dungeons && dungeons.isBoss && dungeons.isBoss(id));
  }

  /* Out of a fight, too big or staggered a moment ago: nothing moves it. */
  function steady(target) {
    return outOfIt(target) || (ST.rest[target] || 0) > now() || (!personOf(target) && tooBig(target));
  }

  /*
    STAGGERED, when the size and the rest allow it and nothing refuses it.
    Answers whether it happened. byId is only for the log and may be 0.
  */
  function stagger(targetId, byId, how) {
    var target = Number(targetId) || 0;
    var M = g.__thornswoodManeuvers;
    if (!target || !M || steady(target) || !M.staggerOf(target)) { return false; }
    ST.rest[target] = now() + RULES.restMs;
    blog(hex(target), 'staggered by', hex(byId || 0), how || '');
    return true;
  }

  /*
    THROWN DOWN. A person's own game drops their body to the ground and gets
    it up again, about two seconds, and everybody else's plays the fall and
    the getting up as the animations they are (the client's Ragdoll and
    GetUpBegin). Nothing pushes the body anywhere, so everybody sees it in the
    same place. An enemy is staggered instead: its body is drawn by every game
    near it, and each would lay it somewhere else.
  */
  function throwDown(targetId, byId) {
    var target = Number(targetId) || 0;
    if (!target) { return false; }
    if (!personOf(target)) { return stagger(target, byId, '(thrown)'); }
    var M = g.__thornswoodManeuvers;
    if (!M || steady(target) || M.steadfast(target)) { return false; }
    var self = { type: 'form', desc: mp.getDescFromId(target) };
    try { mp.callPapyrusFunction('method', 'ObjectReference', 'PushActorAway', self, [self, 0]); }
    catch (e) { blog('could not throw', hex(target), 'down:', e); return false; }
    ST.rest[target] = now() + RULES.restMs;
    blog(hex(target), 'thrown down by', hex(byId || 0));
    return true;
  }

  /* A blow with bare hands. A werewolf's claws and a vampire lord's are not. */
  function fist(by, source) { return source === FISTS && lineOf(by).pieces < RULES.big; }

  /* What the blow itself does to the balance of who took it, or of who
     struck it when the block was a perfect one. */
  function balance(target, by, source, kind, info, kills) {
    if (info.spell) {
      // Overload, the tree's (#9823).
      if (!kills && info.damage > 0 && g.__thornswoodPerks.overloads(by, source)) { stagger(target, by, '(Overload)'); }
      return;
    }
    if (info.perfect) {
      if (kind !== 'bow') { stagger(by, target, '(a perfect block)'); }
      return;
    }
    if (info.blocked || kills || !(info.damage > 0) || kind === 'bow') { return; }
    if (!personOf(by)) {
      var beast = lineOf(by).kind;
      if (beast === 'giant' || beast === 'mammoth') { throwDown(target, by); return; }
      if (beast === 'bear' || (beast === 'troll' && info.power)) { stagger(target, by, '(' + beast + ')'); return; }
    }
    var perks = g.__thornswoodPerks;
    // Charge and Iron Fist, the tree's (#9823).
    if (info.gallop && perks.holds(by, 'charge')) { throwDown(target, by); return; }
    if (info.bash) { stagger(target, by, '(a bash)'); }
    else if (info.power && fist(by, source) && perks.holds(by, 'ironfist')) { stagger(target, by, '(Iron Fist)'); }
    else if (info.power && Math.random() * RULES.powerOneIn < 1) { stagger(target, by, '(a power attack)'); }
  }

  /* A swing that began with less stamina than it takes. A bash is no swing
     and a bow has its own draw. */
  function costOf(by, source) {
    var perks = g.__thornswoodPerks;
    var cost = RULES.swingCost[perks.animOf(source)] || 0;
    return perks.holds(by, 'tireless') ? cost * RULES.tirelessShare : cost;
  }
  function tired(by, source, kind, info) {
    if (kind !== 'melee' || info.bash || !(info.stamina < costOf(by, source))) { return false; }
    if (now() - (ST.told[by] || 0) >= RULES.tiredLineMs) {
      ST.told[by] = now();
      var line = 'You are out of stamina, so your blows do half.';
      notify(by, line);
      say(by, line);
    }
    return true;
  }

  /*
    WHO HAD A PART IN IT. An enemy's kill is shared by every warrior who hit
    it, or whose block it hit, in the last minute (Patrick's A on
    bulwark-ranks). mp.onDeath asks helpersOf.
  */
  function noteHelp(enemy, person) {
    if (!has(ST.helped, enemy)) { ST.helped[enemy] = {}; }
    ST.helped[enemy][person] = now();
  }
  function helpersOf(enemy) {
    var all = ST.helped[enemy] || {};
    var since = now() - RULES.helpMs;
    return Object.keys(all).filter(function (id) { return all[id] >= since; }).map(Number);
  }

  /*
    ONE HIT, from mp.onBlow: the health points to add, after the perks and the
    maneuvers changed it by change. info is the engine's (fork BlowEvent.h).
  */
  function blow(targetId, aggressorId, source, info, change) {
    var target = Number(targetId) || 0;
    var by = Number(aggressorId) || 0;
    if (!target || !by || by === target || !info || !(info.health > 0)) { return 0; }
    if (!(info.damage > 0) && !(info.stopped > 0)) { return 0; }
    var onPerson = personOf(target), byPerson = personOf(by);
    if (!onPerson && !byPerson) { return 0; }
    var perks = g.__thornswoodPerks;
    var kind = info.spell ? 'spell' : (perks && perks.kindOf ? perks.kindOf(source) : '');
    var lands = Math.max(0, info.damage + change);
    var add = 0;
    if (byPerson && lands > 0 && tired(by, source, kind, info)) {
      add = -lands * (1 - RULES.tiredShare);
      lands += add;
    }
    var kills = lands >= info.health;

    if (onPerson && lands > 0) {
      ST.last[target] = { by: by, fists: byPerson && !info.bash && fist(by, source), at: now() };
    }
    if (onPerson && byPerson) {
      ST.fights[target] = { with: by, at: now() };
      ST.fights[by] = { with: target, at: now() };
    }
    if (byPerson && !onPerson && lands > 0) {
      noteHelp(target, by);
      if (kind === 'melee') { hold(target, by); }
      if (kind === 'melee' && !info.bash && !kills) { axe(target, by, source, lands); }
    }
    if (onPerson && !byPerson && info.blocked) { noteHelp(by, target); }

    balance(target, by, source, kind, info, kills);
    return add;
  }

  /* A Bulwark's blow draws the enemy to them: whom an enemy fights is the
     server NPCs' own business, so they are told (npc-server-runtime.ts). */
  function hold(enemy, person) {
    var npcs = g.__thornswoodNpcHold, ch = g.__thornswoodCharacter;
    if (!npcs || !npcs.hit || !ch || !ch.stateOf) { return; }
    var st = ch.stateOf(person);
    if (st && st.half === 'bulwark') { npcs.hit(enemy, person); }
  }

  /*
    AN AXE LEAVES AN ENEMY BLEEDING: 3% of the blow each second for five
    seconds, 15% of it in all. A new wound starts the five
    seconds again and keeps the deeper of the two. On a person an axe opens a
    cut instead (injury-and-disease.ts), which they have to see to.
  */
  function axe(target, by, source, lands) {
    var hurt = g.__thornswoodHurt;
    if (!hurt || !hurt.weaponKind || hurt.weaponKind(source) !== 'axe') { return; }
    var was = ST.bleeds[target];
    ST.bleeds[target] = { by: by, each: Math.max(was ? was.each : 0, lands * RULES.axeShare), left: RULES.axeSeconds };
  }
  function tick() {
    Object.keys(ST.bleeds).forEach(function (id) {
      var b = ST.bleeds[id];
      b.left--;
      var alive = false;
      // The aggressor's own doing, so a death by it is their kill.
      try { alive = mp.damageActor(Number(id), b.each, b.by); }
      catch (e) { blog('could not bleed', hex(id) + ':', e); }
      if (!alive || b.left <= 0) { delete ST.bleeds[id]; }
    });
    var t = now();
    forget(ST.rest, function (until) { return until <= t; });
    forget(ST.last, function (r) { return t - r.at > RULES.helpMs; });
    forget(ST.fights, function (r) { return t - r.at > RULES.helpMs; });
    forget(ST.told, function (at) { return t - at > RULES.tiredLineMs; });
    Object.keys(ST.stays).forEach(function (id) { goesOut(Number(id), t); });
    forget(ST.helped, function (all) {
      forget(all, function (at) { return t - at > RULES.helpMs; });
      return !Object.keys(all).length;
    });
  }
  function forget(map, old) {
    Object.keys(map).forEach(function (k) { if (old(map[k])) { delete map[k]; } });
  }

  /* Whether somebody's fall now is a person's fist's doing (goDown). */
  function byFists(target, killerId) {
    var last = ST.last[target];
    return !!last && last.fists && last.by === Number(killerId) && now() - last.at <= RULES.fistMs;
  }
  /* The person somebody last traded blows with, and when: { with, at } or null. */
  function fightOf(person) { return ST.fights[person] || null; }

  /*
    LEFT IN THE MIDDLE OF A FIGHT WITH A PERSON (Patrick's C on log-out): the
    character stays where it stands for a minute, and can be hurt, searched
    and cuffed like anybody. A game that was closed and a game that crashed
    look the same from here, so both are treated the same, and coming back in
    that minute is being back in it. Staff read in the staff log who left and
    from which fight. Fights with enemies don't count.

    The engine asks leaving() when a connection ends (spawn.ts in the fork)
    and leaves the character in the world when this answers true. From then
    on it is this block's to take out: goesOut, once its minute is up. A
    character that stayed into a restart is taken out by the engine's own
    load, which puts nobody in the world who has no owner there.
  */
  function nameOf(id) {
    var look = read(id, 'appearance');
    return (look && look.name) ? String(look.name) : 'somebody';
  }
  function leaving(actorId) {
    var fight = fightOf(actorId);
    var t = now();
    if (!fight || t - fight.at > RULES.fightMs || read(actorId, 'isDead') !== false) { return false; }
    // A session that never showed its join pass is nobody yet.
    if (g.__thornswoodPassHeld && g.__thornswoodPassHeld(Number(read(actorId, 'profileId')))) { return false; }
    ST.stays[actorId] = t + RULES.stayMs;
    mp.standStill(actorId);
    var staff = g.__thornswoodStaff;
    var where = g.__thornswoodPlaceName;
    if (staff && staff.record) {
      staff.record('leftfight', Number(read(actorId, 'profileId')) || 0, nameOf(actorId),
                   Number(read(fight.with, 'profileId')) || 0, nameOf(fight.with),
                   'at ' + (where ? where(read(actorId, 'worldOrCellDesc'), read(actorId, 'pos')) || 'somewhere unknown' : 'somewhere unknown') +
                   ', ' + Math.round((t - fight.at) / 1000) + ' seconds after the last blow', 0);
    }
    blog(hex(actorId), 'left in a fight with', hex(fight.with) + ', and stays for', RULES.stayMs / 1000, 'seconds');
    return true;
  }
  function goesOut(id, t) {
    if (read(id, 'isOnline')) {
      delete ST.stays[id];
      blog(hex(id), 'is back in their fight');
      return;
    }
    if (t < ST.stays[id]) { return; }
    delete ST.stays[id];
    mp.setEnabled(id, false);
    blog(hex(id), 'did not come back, and is out of the world');
  }
  /* Those who stay now, for whoever asks who is standing there (the cuffs). */
  function staying() {
    return Object.keys(ST.stays).map(Number).filter(function (id) { return !read(id, 'isOnline'); });
  }
  g.__thornswoodSpawn = g.__thornswoodSpawn || {};
  g.__thornswoodSpawn.leaving = guard('leaving', leaving);

  if (g.__thornswoodBlowTimer) { clearInterval(g.__thornswoodBlowTimer); }
  g.__thornswoodBlowTimer = setInterval(guard('blowTick', tick), 1000);

  g.__thornswoodBlows = {
    RULES: RULES, blow: blow, stagger: stagger, throwDown: throwDown, helpersOf: helpersOf,
    byFists: byFists, fightOf: fightOf, staying: staying, tooBig: tooBig, tick: tick, state: ST
  };
  blog('ready');
})();
// ==== end thornswood combat blows ====
