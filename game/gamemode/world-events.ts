// ==== thornswood world events ====
/*
  WORLD EVENTS: THE UNDEAD UPRISING AND THE HELD CITIES (#9721, #9722).

  Patrick, 21 Dec 2026: the overworld undead and the content people must
  clear ship to Main in full, but stay off "as an event in the staff panel
  for when we are ready for that, also to be able to switch it on and off in
  the Dev server", and "While On the mobs should be there and buildings and
  stuff be unclaimable as planned, but once switched off it should clear all
  of the related mobs and allow for the claiming of the buildings".

  WHAT AN EVENT IS. game/data/world-events.json, read through STAFF_DATA like
  the patrol file: each event has an id, a name, its groups and its locks.
  A group is up to eight points in one world, each with the record a member
  is made from. Its locks are buildings nobody can claim while it is on
  (locks.buildings, in the property block's building keys) and holds whose
  city is held while it is on (locks.holds, in the offices' town keys), which
  the creation cellar's doors ask through isHeld. Code names no event, no
  group and no building.

  ON AND OFF ARE STAFF'S. Every event starts off, on Main and on Dev. An
  admin switches it on and off on the Events tab of Staff World; each switch
  is in the staff log. The state is private/world-events.json, written whole,
  so a restart keeps it: { version, revision, events: { <id>: { on, run,
  since, peopleGone, shut } }, slots: { <slot key>: <form id in hex> }, dead: [<slot key>] }.
  It names nobody. While an event's people have been seen its row also has
  alarm: true, and quiet the time nobody was left in its try.

  A RUN PEOPLE CLEARED IS A STORY BEAT (#9737). When the last member of a
  run falls, so every slot of the event is on the dead list, the world
  stage block is asked to put the next war stage on the staff card
  (suggestAfter in world-stage.ts). That is a proposal only: staff confirm
  or drop it there, and nothing here moves the world. Switching an event
  off is staff's own act, not a beat, so it proposes nothing.

  A RUN. Switching an event on starts a run with an id of its own. Each slot
  of each group gets a member, marked {event, group, slot, run} before the
  NPC population admits it (eventRule in the policy gives it its point, the
  event's leash and tier, and its body time). A member killed lies its body
  time, and mp.onRespawn then refuses to stand it up and takes it out of the
  world (memberFallen, below): its slot is dead for the rest of the run, as
  the designer asked ("once they die, they're gone permanently").

  SWITCHING OFF takes every member of the event out of the world
  (removeSpawned) and forgets its slots and its dead, and its locks lift at
  once. A member the policy meets from a run that is over, or of an event
  that is off, is discarded the same way, so nothing of an old run stands
  after a restart.

  A HELD CITY'S HOUSES ARE LOCKED (Patrick, 28 Dec 2026). While an event
  holds a city, the doors of its buildings are shut, but for those the event
  stands somebody in, the dungeons under it and the city's own gates. The
  property block turns them and says which (THE HOUSES OF A CITY AN EVENT
  HOLDS ARE SHUT); shut in the state is its list, kept from before the first
  door is turned until the last is back as it was.

  A HELD CITY'S OWN PEOPLE DIED (Patrick, 21 Dec, on q-uprising-people:
  "They died dude, this is RP, players will than take over the city"). An
  event that holds a city names its ground (town: the worldspaces that are
  the city throughout, and the squares of a shared worldspace that are its,
  measured from the game's own town line). Its people are the kept placed
  actors of the NPC catalogue (NPC_POPULATION_DATA keep) that trade, drive a
  carriage or live in the city as town animals, on that ground or in one of
  its locked buildings. Switching the event on takes them out of the world
  (isDisabled, with a mark of what they were before), and switching it off
  does not bring them back: people take the city over. An admin can bring
  them back on the Events tab only while the event is off, for Dev to test
  again (peopleGone in the state).

  EVERYTHING AT ONCE (Patrick, "both actually please", on whether staff get
  one switch for each city or one for everything): setAll switches every
  event on or off in one press, beside each event's own switch. An event
  marked apart (#10494) is a story told once, so it only goes on by its own
  switch; the off press takes it down with the rest. A city is held by one
  event at a time (Patrick, 28 Dec 2026, on events that cannot be on
  together: "thats a problem and you will fix it"): a story takes its city
  over from the plain hold in the one press (apply), and while a story holds
  it the plain one waits (barred).

  THE ALARM (#10494, the designer: "If players are discovered: More skeleton
  patrols become active, Additional undead spawn at certain locations"). A
  group marked watch raises its event's alarm when one of its members starts a
  fight with a person, which the NPC runtime tells (fightBegan). A group whose
  when is "alarm" stands only from then on. The alarm lasts as long as the
  run, over a restart too.

  A BOSS WHO HIDES (hides). When the alarm is raised, the first member of such
  a group goes to its hiding place, once in a run and only while nobody is in
  its room: somebody who stands before it has found it.

  A BOSS WHO LEANS ON OTHERS (weaker). Its first member loses a part of its
  health and its blows for each of the groups named whose own first member is
  down, from the moment that one falls.

  WHAT HAS HAPPENED IN A RUN (#9581). An event can keep a list of words of its
  own (told in the state): somebody was talked to, a cache burned, a leader
  fell. A word is told by the event's story (event-story.ts), by the last
  member of a group that has tells, or by sums, which tell a word once enough
  of others are told. A group whose when is a word stands from then on, and one
  whose until is a word leaves then, all but its dead. The list lasts as long
  as the run, over a restart too.

  PEOPLE OF AN EVENT. A group marked people is not an enemy: its members stand
  where they were set, start no fight, are nobody's prey and cannot be killed,
  as somebody who gives work (npc-population-policy.ts, eventRule).

  DOORS THE GAME KEEPS SHUT. A lock no pick opens waits for a key that Skyrim
  gives in a quest nobody can do here. opens names those an event needs: they
  are unlocked as it is switched on, and those that were locked are again once
  it is off (opened in the state).

  CHESTS OF AN EVENT. With loot, the chests that stand in loot.rooms hold its
  piles while it is on, once a run, and the end chest opens once loot.when is
  told (dungeon-loot.ts). loot.more are more chests that wait, each for a word
  of its own (#10494): a treasury behind each of an event's bosses. Any of
  them may have a lock, set anew as a run starts and off again once it is over.

  THINGS OF AN EVENT (props, #10494): a camp somebody left, an altar, a chest.
  Each stands where its row says while the event is on, between its when and
  its until, beside a thing of the game's own in the same place, by the way
  the server stands a workshop's station (property.ts, standStation). One with
  a lock is locked anew as a run starts. A story and the chest lists name one
  by its key. A thing with reach is a pool of the plague (plague.ts).

  WHO FIGHTS BESIDE PEOPLE (helps). A group marked helps is on nobody's side
  but the people's: the event's own fight it, and it fights them.

  A TRY NOBODY IS LEFT IN (quest.back, #10494). Patrick, 27 December 2026: the
  two women who give the work are back 24 hours after a loss. Once back.after
  is told, and back.until is not, the place starts over by itself when nobody
  living with a yes has stood on its ground for back.hours: a try that died,
  gave up or never went in. Who died in it stays dead, as with staff's own
  Start Over (quiet in the state is when the last one was gone).

  WHO FIGHTS THE UNDEAD (quest.ticked, #10494). Patrick, 27 December 2026: the
  Vigilants and the Dawnguard always count, and staff can tick any other
  faction for it. The two are the event's own quest.factions; what staff ticked
  is fighters in the state, one list for every event with quest.ticked, and
  questFor is the one place that puts them together.

  A LICH. An event with lich belongs to somebody who took another event's offer
  (lich.ts): it only goes on once somebody has, by that event's ending or by
  staff's switch, and lich.tells is the word that they are beaten.

  A MEMBER'S BODY has a key of its own (bodyOf), its slot's, so what is on it
  is rolled and searched like any body in the world (dungeon-loot.ts): its
  group's tier, and its event's gold where the event names it.

  A DEATH FOR GOOD. An event marked forGood ends the characters of those who
  said yes to it and die on its ground. Its row says where, at which doors it
  asks, with what words and when (worldEventsTable, below); event-for-good.ts
  does it.

  A MEMBER'S BODY has a key of its own (bodyOf), its slot's, so what is on it
  is rolled at the event's tier and searched like any body in the world
  (dungeon-loot.ts, #10494).

  WHAT IT NEVER DOES. With the data or the state file unreadable it stands
  nobody up, takes nobody down, writes nothing and locks nothing, and the
  Events tab says why. It sets no timer of its own (event-for-good.ts's second
  calls watch). It tells nobody what to do.
*/
(function () {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path'), crypto = require('crypto');
  var STATE = 'world-events.json', MARK = 'thornswoodWorldEvent';
  var ID = /^[a-z0-9-]{1,32}$/, DESC = /^[0-9a-f]{1,8}:[^:\\/]+\.es[mpl]$/i, HEX = /^[0-9a-f]{1,8}$/;
  var HOLDS = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];

  function wlog() { var a = Array.prototype.slice.call(arguments); a.unshift('[world events]'); console.log(a.join(' ')); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function privateDir() {
    try { var cfg = mp.getServerSettings(); if (cfg && cfg.privDir) return String(cfg.privDir); } catch (e) { wlog('the server settings would not read, so the state is in private:', e && e.message); }
    return 'private';
  }

  // The staff's file, checked whole: a file with anything wrong is not used.
  function worldEventsTable(doc) {
    var whole = function (v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; };
    var text = function (v, max) { return typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max; };
    if (!doc || doc.version !== 1 || !Array.isArray(doc.events) || doc.events.length > 40) throw new Error('world-events.json needs version 1 and events');
    var ids = new Set();
    doc.events.forEach(function (e) {
      if (!e || !ID.test(e.id) || ids.has(e.id) || !text(e.name, 60) || !text(e.about, 400)) throw new Error('an event needs a new id, a name and about');
      ids.add(e.id);
      if (!whole(e.leash, 256, 8192) || !whole(e.tier, 0, 5) || !whole(e.bodyMinutes, 1, 60)) throw new Error(e.id + ': leash, tier or bodyMinutes out of range');
      if (!Array.isArray(e.groups) || e.groups.length > 100) throw new Error(e.id + ': groups');
      if (e.apart !== undefined && typeof e.apart !== 'boolean') throw new Error(e.id + ': apart is true or false');
      if (e.gold !== undefined && !(Array.isArray(e.gold) && e.gold.length === 2 && whole(e.gold[0], 0, 1000) && whole(e.gold[1], e.gold[0], 1000))) throw new Error(e.id + ': gold is the least and the most on a body');
      var groups = new Set();
      e.groups.forEach(function (gr) {
        if (!gr || !ID.test(gr.id) || groups.has(gr.id) || !text(gr.name, 80) || typeof gr.world !== 'string' || !DESC.test(gr.world)) throw new Error(e.id + ': a group needs a new id, a name and its world');
        groups.add(gr.id);
        if (!Array.isArray(gr.points) || gr.points.length < 1 || gr.points.length > 8 || !Array.isArray(gr.bases) || gr.bases.length !== gr.points.length) throw new Error(e.id + '/' + gr.id + ': 1 to 8 points, one record each');
        gr.points.forEach(function (p) { if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error(e.id + '/' + gr.id + ': a point is x, y, z'); });
        if (gr.tier !== undefined && !whole(gr.tier, 0, 5) || gr.leash !== undefined && !whole(gr.leash, 256, 8192)) throw new Error(e.id + '/' + gr.id + ': tier or leash out of range');
        if (gr.names !== undefined && !(Array.isArray(gr.names) && gr.names.length === gr.bases.length && gr.names.every(function (n) { return n === '' || text(n, 40); }))) throw new Error(e.id + '/' + gr.id + ': names is one name for each member, empty for its own');
        if (gr.watch !== undefined && typeof gr.watch !== 'boolean') throw new Error(e.id + '/' + gr.id + ': watch is true or false');
        if (gr.when !== undefined && gr.when !== 'alarm' && !ID.test(gr.when) || gr.until !== undefined && !ID.test(gr.until) || gr.tells !== undefined && !ID.test(gr.tells)) throw new Error(e.id + '/' + gr.id + ': when, until and tells are words of the event');
        if (gr.helps !== undefined && typeof gr.helps !== 'boolean' || gr.helps && (gr.people || gr.watch)) throw new Error(e.id + '/' + gr.id + ': helps is true or false, for a group that fights beside people');
        if (gr.people !== undefined && typeof gr.people !== 'boolean' || gr.people && (gr.watch || gr.tells)) throw new Error(e.id + '/' + gr.id + ': people is true or false, and people neither watch nor fall');
        if (gr.turns !== undefined && !(Array.isArray(gr.turns) && gr.turns.length === gr.points.length && gr.turns.every(Number.isFinite))) throw new Error(e.id + '/' + gr.id + ': turns is one turn for each member');
        if (gr.body !== undefined && !ID.test(gr.body)) throw new Error(e.id + '/' + gr.id + ': body is a kind of enemy');
        if (gr.hides !== undefined && !(Array.isArray(gr.hides) && gr.hides.length === 3 && gr.hides.every(Number.isFinite))) throw new Error(e.id + '/' + gr.id + ': hides is x, y, z');
        if (gr.weaker !== undefined && !(gr.weaker && Array.isArray(gr.weaker.of) && gr.weaker.of.length && gr.weaker.each > 0 && gr.weaker.of.length * gr.weaker.each <= 0.8 &&
            gr.weaker.of.every(function (id) { return id !== gr.id && e.groups.some(function (o) { return o && o.id === id; }); }))) throw new Error(e.id + '/' + gr.id + ': weaker names other groups, and the part each takes, 0.8 of it at most');
        if (gr.clean !== undefined && typeof gr.clean !== 'boolean') throw new Error(e.id + '/' + gr.id + ': clean is true or false');
        gr.bases.forEach(function (b) { if (typeof b !== 'string' || !DESC.test(b)) throw new Error(e.id + '/' + gr.id + ': a record is id:plugin'); });
      });
      var locks = e.locks;
      if (!locks || !Array.isArray(locks.buildings) || !Array.isArray(locks.holds) ||
          !locks.buildings.every(function (b) { return typeof b === 'string' && b.length > 0 && b.length <= 120; }) ||
          !locks.holds.every(function (h) { return HOLDS.indexOf(h) >= 0; })) throw new Error(e.id + ': locks needs buildings and holds');
      // A held city's ground, where its people are found. Required when the
      // event holds a city, and nowhere else.
      if (locks.holds.length || e.town !== undefined) {
        var t = e.town;
        if (!t || !Array.isArray(t.worlds) || !t.worlds.every(function (w) { return typeof w === 'string' && DESC.test(w); }) ||
            !t.squares || typeof t.squares !== 'object' || Array.isArray(t.squares) ||
            !Object.keys(t.squares).every(function (w) { return DESC.test(w) && Array.isArray(t.squares[w]) && t.squares[w].every(function (q) { return typeof q === 'string' && /^-?\d{1,3},-?\d{1,3}$/.test(q); }); }) ||
            !locks.holds.length) throw new Error(e.id + ': a held city needs its holds and its town ground');
      }
      if (e.groups.some(function (gr) { return gr.when === 'alarm'; }) && !e.groups.some(function (gr) { return gr.watch; })) throw new Error(e.id + ': a group waits for an alarm nobody raises');
      if (e.plague !== undefined && (typeof e.plague !== 'boolean' || !e.town)) throw new Error(e.id + ': plague is true or false, for a held city');
      if (e.quest !== undefined && !(e.quest && whole(e.quest.least, 1, 6) && Array.isArray(e.quest.factions) && e.quest.factions.length && e.quest.factions.every(function (f) { return text(f, 60); }) &&
          (e.quest.back === undefined || e.forGood && e.quest.back && ID.test(e.quest.back.after) && ID.test(e.quest.back.until) && whole(e.quest.back.hours, 1, 240)) &&
          (e.quest.ticked === undefined || e.quest.ticked === true))) throw new Error(e.id + ': quest is the least of a party, the factions one of them is in, and when a try nobody is left in starts over');
      if (e.forGood !== undefined) {
        var f = e.forGood, descs = function (l) { return Array.isArray(l) && l.length > 0 && l.length <= 60 && l.every(function (d) { return typeof d === 'string' && DESC.test(d); }); };
        if (!f || !e.town || f.ends !== 'death' && f.ends !== 'over') throw new Error(e.id + ': forGood is for a held city, and ends is death or over');
        if (!Array.isArray(f.words) || f.words.length < 1 || f.words.length > 6 || !f.words.every(function (w) { return text(w, 300); })) throw new Error(e.id + ': forGood needs 1 to 6 lines of words');
        if (f.cells !== undefined && !(descs(f.cells) && f.cells.every(function (c) { return e.town.worlds.indexOf(c) >= 0 || locks.buildings.indexOf(c) >= 0; }))) throw new Error(e.id + ': forGood.cells are worlds and buildings of its own');
        if (f.doors !== undefined && !descs(f.doors)) throw new Error(e.id + ': forGood.doors are doors');
        var up = f.rise;
        if (up !== undefined && !(up && f.ends === 'over' && e.town.worlds.concat(locks.buildings).indexOf(up.room) >= 0 && up.stand && Array.isArray(up.stand.pos) && up.stand.pos.length === 3 && up.stand.pos.every(Number.isFinite) && Number.isFinite(up.stand.turn) &&
            e.groups.some(function (r) { return r.id === up.leader && r.world === up.room; }) && descs(up.exits) && Array.isArray(up.words) && up.words.length > 0 && up.words.length <= 4 && up.words.every(function (w) { return text(w, 300); }))) throw new Error(e.id + ': forGood.rise is a room of its own, a stand, its leader\'s group there, its exits and 1 to 4 lines of words');
        var o = f.outside;
        if (!o || typeof o.world !== 'string' || !DESC.test(o.world) || !Array.isArray(o.pos) || o.pos.length !== 3 || !o.pos.every(Number.isFinite) || !Number.isFinite(o.turn)) throw new Error(e.id + ': forGood.outside is a world, a pos and a turn');
      }
      if (e.sums !== undefined && !(Array.isArray(e.sums) && e.sums.every(function (s) {
        return s && ID.test(s.tell) && Array.isArray(s.of) && s.of.length > 0 && s.of.every(function (w) { return ID.test(w); }) && whole(s.least, 1, s.of.length); }))) throw new Error(e.id + ': a sum has a word to tell, the words it counts and the least of them');
      if (e.lich !== undefined) {
        var li = e.lich;
        if (!li || !e.apart || !ID.test(li.tells) || !Array.isArray(li.words) || !li.words.length || li.words.length > 6 || !li.words.every(function (w) { return text(w, 300); }) ||
            !Array.isArray(li.spells) || !li.spells.every(function (n) { return text(n, 60); }) || !whole(li.skin, 0, 0xffffff) ||
            !li.adds || typeof li.adds !== 'object' || !Object.keys(li.adds).every(function (k) { return Number.isFinite(li.adds[k]); })) throw new Error(e.id + ': lich is for an event apart, and needs what it tells, its words, spells, adds and skin');
      }
      if (e.props !== undefined) {
        var keys = new Set();
        if (!Array.isArray(e.props) || e.props.length > 60) throw new Error(e.id + ': props');
        e.props.forEach(function (t) {
          if (!t || !ID.test(t.key) || keys.has(t.key) || ![t.base, t.world, t.beside].every(function (d) { return typeof d === 'string' && DESC.test(d); }) || !Array.isArray(t.pos) || t.pos.length !== 3 || !t.pos.every(Number.isFinite) || !Number.isFinite(t.turn) ||
              t.lock !== undefined && !whole(t.lock, 1, 100) || t.when !== undefined && !ID.test(t.when) || t.until !== undefined && !ID.test(t.until) || t.lock && t.when || t.reach !== undefined && !whole(t.reach, 50, 1000)) throw new Error(e.id + ': a thing needs a new key, its base, its world, what it stands beside, a pos and a turn');
          keys.add(t.key);
        });
      }
      if (e.loot !== undefined) {
        var l = e.loot, chest = function (c) { return typeof c === 'string' && (DESC.test(c) || (e.props || []).some(function (t) { return t.key === c; })); };
        if (!l || !Array.isArray(l.rooms) || !l.rooms.length || !l.rooms.every(function (c) { return typeof c === 'string' && DESC.test(c); }) ||
            !chest(l.endChest) || !ID.test(l.when) || !ID.test(l.tells) || !l.piles || typeof l.piles !== 'object' ||
            l.more !== undefined && !(l.more && typeof l.more === 'object' && Object.keys(l.more).every(function (c) { return chest(c) && c !== l.endChest && l.more[c] && ID.test(l.more[c].when) && text(l.more[c].shut, 200) && (l.more[c].lock === undefined || DESC.test(c) && whole(l.more[c].lock, 1, 100)); })) ||
            l.lock !== undefined && !(DESC.test(l.endChest) && whole(l.lock, 1, 100)) ||
            l.chests !== undefined && !(l.chests && typeof l.chests === 'object' && Object.keys(l.chests).every(function (c) { return chest(c) && l.chests[c] && typeof l.chests[c] === 'object'; }))) throw new Error(e.id + ': loot needs its rooms, its piles, its endChest, when it opens and what it tells, and more its own when and shut for each');
      }
      if (e.opens !== undefined && !(Array.isArray(e.opens) && e.opens.length <= 40 && e.opens.every(function (d) { return typeof d === 'string' && DESC.test(d); }))) throw new Error(e.id + ': opens is a list of doors');
      if (e.takes !== undefined && (typeof e.takes !== 'boolean' || !e.town)) throw new Error(e.id + ': takes is true or false, for a held city');
    });
    // One press puts every event on that is not apart, so two of those never hold one city.
    var held = {};
    doc.events.forEach(function (e) {
      if (!e.apart) e.locks.holds.forEach(function (h) { if (held[h]) throw new Error(e.id + ': ' + h + ' is held by ' + held[h] + ' already'); held[h] = e.id; });
    });
    return doc;
  }

  var data = null, dataError = '';
  try {
    // Carried inside gamemode.js (the server has no game/data beside it, #2873);
    // the copy beside the gamemode is what a harness or a checkout reads.
    data = worldEventsTable(typeof STAFF_DATA !== 'undefined' && STAFF_DATA['world-events.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['world-events.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'world-events.json'), 'utf8').replace(/^\uFEFF/, '')));
  } catch (e) { dataError = String((e && e.message) || e); data = null; wlog('the events file would not read, so no event is kept:', dataError); }

  function slotKey(ev, gr, slot) { return ev + '/' + gr + '#' + slot; }
  function parseKey(key) { var m = /^([a-z0-9-]{1,32})\/([a-z0-9-]{1,32})#([0-7])$/.exec(key); return m ? { event: m[1], group: m[2], slot: Number(m[3]) } : null; }

  function factionName(f) { return typeof f === 'string' && /^[^\n]{1,96}$/.test(f); }
  // No file yet is every event off. A file that is there and will not read is null.
  function readState() {
    var raw;
    try { raw = fs.readFileSync(path.join(privateDir(), STATE), 'utf8'); }
    catch (e) { if (e && e.code === 'ENOENT') return { version: 1, revision: 0, events: {}, slots: {}, dead: [] }; return null; }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !Number.isSafeInteger(doc.revision) || doc.revision < 0 || !doc.events || typeof doc.events !== 'object' || Array.isArray(doc.events) ||
          !doc.slots || typeof doc.slots !== 'object' || Array.isArray(doc.slots) || !Array.isArray(doc.dead) ||
          doc.fighters !== undefined && !(Array.isArray(doc.fighters) && doc.fighters.every(factionName))) return null;
      var okEvents = Object.keys(doc.events).every(function (k) { var e = doc.events[k]; return ID.test(k) && e && typeof e.on === 'boolean' && typeof e.peopleGone === 'boolean' && (e.run === null || /^[0-9a-f]{16}$/.test(e.run)) && Number.isSafeInteger(e.since) && e.since >= 0 && (e.alarm === undefined || e.alarm === true) &&
        (e.shut === undefined || Array.isArray(e.shut) && e.shut.every(function (r) { return r && DESC.test(r.door) && (r.far === '' || DESC.test(r.far)) && typeof r.locked === 'boolean' && typeof r.latched === 'boolean' && Number.isInteger(r.level); })) &&
        (e.quiet === undefined || Number.isSafeInteger(e.quiet) && e.quiet > 0) &&
        (e.hid === undefined || Array.isArray(e.hid) && e.hid.every(function (g) { return ID.test(g); })) &&
        (e.opened === undefined || Array.isArray(e.opened) && e.opened.every(function (d) { return typeof d === 'string' && DESC.test(d); })) &&
        (e.told === undefined || Array.isArray(e.told) && e.told.every(function (w) { return typeof w === 'string' && ID.test(w); })); });
      var okSlots = Object.keys(doc.slots).every(function (k) { return parseKey(k) && typeof doc.slots[k] === 'string' && HEX.test(doc.slots[k]); });
      if (!okEvents || !okSlots || !doc.dead.every(function (k) { return typeof k === 'string' && parseKey(k); })) return null;
      return doc;
    } catch (e) { return null; }
  }
  function writeState(next) {
    var dir = privateDir();
    fs.mkdirSync(dir, { recursive: true });
    mp.writeFileWhole(path.join(dir, STATE), JSON.stringify(next, null, 2) + '\n');
  }

  var state = readState(), stateError = state ? '' : 'private/' + STATE + ' would not read';
  if (!state) wlog(stateError + ', so no event is stood up, taken down or locked');

  function eventOf(id) { return data && data.events.find(function (e) { return e.id === id; }) || null; }
  function isOn(id) { return !!(state && data && eventOf(id) && state.events[id] && state.events[id].on === true); }

  // What an event asks of a party, with the factions staff ticked for it.
  function questFor(e) {
    if (!e || !e.quest) return null;
    var more = e.quest.ticked && state && state.fighters || [];
    return Object.assign({}, e.quest, { factions: e.quest.factions.concat(more.filter(function (f) { return e.quest.factions.indexOf(f) < 0; })) });
  }
  /* The factions that fight the undead and the plague: those that always do, and every other one with its tick. */
  function fightersView() {
    var always = [], ticked = state.fighters || [], names = g.__thornswoodFactionNames ? g.__thornswoodFactionNames() : [];
    data.events.forEach(function (e) { if (e.quest && e.quest.ticked) e.quest.factions.forEach(function (f) { if (always.indexOf(f) < 0) always.push(f); }); });
    return { always: always, asks: data.events.filter(function (e) { return e.quest && e.quest.ticked; }).map(function (e) { return e.name; }), others: names.concat(ticked.filter(function (f) { return names.indexOf(f) < 0; })).filter(function (f) { return always.indexOf(f) < 0; })
      .map(function (f) { return { name: f, on: ticked.indexOf(f) >= 0 }; }) };
  }
  /* Staff tick a faction, or take its tick away, on the revision the view showed. */
  function setFighter(revision, name, on) {
    if (!data || !state || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER ||
        !fightersView().others.some(function (f) { return f.name === name && f.on !== on; })) return false;
    var next = JSON.parse(JSON.stringify(state));
    next.fighters = (next.fighters || []).filter(function (f) { return f !== name; }).concat(on ? [name] : []);
    next.revision++;
    return commit(next);
  }

  // Whether a group's boss has gone to its hiding place in this run.
  function hidden(row, gr) { return !!(gr.hides && row && row.hid && row.hid.indexOf(gr.id) >= 0); }
  // The table the NPC population reads (eventRule): only events that are on.
  function publishTable() {
    g.__thornswoodWorldEventTable = state && data ? {
      events: data.events.filter(function (e) { return isOn(e.id); }).map(function (e) {
        return { id: e.id, run: state.events[e.id].run, leash: e.leash, tier: e.tier, bodyMinutes: e.bodyMinutes,
          groups: e.groups.map(function (gr) { return hidden(state.events[e.id], gr) ? Object.assign({}, gr, { points: [gr.hides].concat(gr.points.slice(1)) }) : gr; }) };
      })
    } : null;
  }
  publishTable();

  /*
    THE PEOPLE OF A HELD CITY: the catalogue's kept actors that trade, drive or
    live in the town (role trader or transport, or habitat city) on its ground
    or in one of its locked buildings. Read once per event.
  */
  var PEOPLE = 'thornswoodWorldEventGone', peopleCache = {};
  // Kept with the actor, seen by nobody: the event that took it and whether
  // it was out of the world before.
  try { mp.makeProperty('thornswoodWorldEventGone', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { wlog('the people mark could not be made:', e && e.message); }
  // Whether a place is the event's: one of its locked buildings, or a held city's ground.
  function inside(ev, cell, pos) {
    if (ev.locks.buildings.indexOf(cell) >= 0) return true;
    if (!ev.town) return false;
    return ev.town.worlds.indexOf(cell) >= 0 ||
      !!(pos && own(ev.town.squares, cell) && ev.town.squares[cell].indexOf(Math.floor(pos[0] / 4096) + ',' + Math.floor(pos[1] / 4096)) >= 0);
  }
  function peopleOf(ev) {
    if (!ev.town) return [];
    if (peopleCache[ev.id]) return peopleCache[ev.id];
    var keepRows = typeof NPC_POPULATION_DATA !== 'undefined' && NPC_POPULATION_DATA && Array.isArray(NPC_POPULATION_DATA.keep) ? NPC_POPULATION_DATA.keep : null;
    if (!keepRows) throw new Error('the NPC catalogue is not on this server, so the city\'s people are not known');
    var out = [];
    keepRows.forEach(function (row) {
      if (!(row[6] === 'trader' || row[6] === 'transport' || row[7] === 'city')) return;
      if (inside(ev, row[2], row[3])) out.push(row[0]);
    });
    peopleCache[ev.id] = out;
    return out;
  }
  // Out of the world while the event's people are gone, back as they were
  // once an admin brings them back. Answers how many it changed.
  function keepPeople(next) {
    var changed = 0;
    data.events.forEach(function (ev) {
      if (!ev.town) return;
      var gone = !!(next.events[ev.id] && next.events[ev.id].peopleGone), list;
      try { list = peopleOf(ev); } catch (e) { wlog(ev.id + ':', e && e.message); return; }
      list.forEach(function (desc) {
        var id = 0, mark = null;
        try { id = mp.getIdFromDesc(desc); mark = mp.get(id, PEOPLE) || null; } catch (e) { wlog(ev.id + ': ' + desc + ' could not be read:', e && e.message); return; }
        if (gone && !mark) {
          mp.set(id, PEOPLE, { event: ev.id, disabled: mp.get(id, 'isDisabled') === true });
          mp.set(id, 'isDisabled', true); changed++;
        } else if (!gone && mark && mark.event === ev.id) {
          mp.set(id, 'isDisabled', mark.disabled === true);
          mp.set(id, PEOPLE, null); changed++;
        }
      });
    });
    return changed;
  }

  // The form is still there and still this slot's member of this run.
  function holds(id, ev, key) {
    try {
      var mark = mp.get(id, MARK), k = parseKey(key);
      return !!(mark && k && mark.event === k.event && mark.group === k.group && mark.slot === k.slot && state.events[ev] && mark.run === state.events[ev].run);
    } catch (e) { return false; }
  }

  function place(ev, gr, slot, population, runtime) {
    var ref = 0;
    try {
      ref = mp.place(mp.getIdFromDesc(gr.bases[slot]));
      mp.set(ref, 'locationalData', { cellOrWorldDesc: gr.world, pos: (slot === 0 && hidden(state.events[ev.id], gr) ? gr.hides : gr.points[slot]).slice(), rot: [0, 0, gr.turns ? gr.turns[slot] : 0] });
      // Before admission, so the population reads it (eventRule).
      mp.set(ref, MARK, { event: ev.id, group: gr.id, slot: slot, run: state.events[ev.id].run });
      // A new member has nothing of the last one's body in its slot.
      if (g.__thornswoodDungeonLoot && g.__thornswoodDungeonLoot.onStand) g.__thornswoodDungeonLoot.onStand(ref);
      if (!population.admit(ref, mp.getNpcAIState(ref))) throw new Error('the NPC population did not admit it');
      if (runtime && typeof runtime.enroll === 'function') runtime.enroll(ref);
      if (slot === 0 && gr.weaker) weaken(ev, gr, ref);
      return ref;
    } catch (e) {
      wlog(slotKey(ev.id, gr.id, slot), 'could not be stood up:', e && e.message);
      if (ref) { try { mp.destroyActor(ref); } catch (e2) { wlog('and it could not be taken out again:', e2 && e2.message); } try { population.release(ref); } catch (e3) { wlog('and the population could not let it go:', e3 && e3.message); } }
      return 0;
    }
  }

  // Stands up every missing live slot of the events that are on, and takes
  // out every member of an event that is off. Answers the next state; the
  // caller writes it.
  function keep(next) {
    var population = g.__thornswoodNpcPopulation, runtime = g.__thornswoodNpcRuntime, made = 0, gone = 0;
    Object.keys(next.slots).forEach(function (key) {
      var k = parseKey(key), id = parseInt(next.slots[key], 16) >>> 0, ev = eventOf(k.event);
      var gr = ev && ev.groups.find(function (r) { return r.id === k.group; });
      if (ev && isOnIn(next, ev.id) && gr && k.slot < gr.points.length && holds(id, ev.id, key) && (due(gr, next.events[ev.id]) || lies(id))) return;
      if (holds(id, k.event, key) || (function () { try { return !!mp.get(id, MARK); } catch (e) { return false; } })()) { removeSpawned(id); gone++; }
      delete next.slots[key];
    });
    next.dead = next.dead.filter(function (key) { var k = parseKey(key); return isOnIn(next, k.event); });
    var people = keepPeople(next);
    if (!population || typeof population.admit !== 'function') { wlog('no NPC population on this server, so no member is stood up'); return { made: made, gone: gone, people: people }; }
    data.events.forEach(function (ev) {
      if (!isOnIn(next, ev.id)) return;
      ev.groups.forEach(function (gr) {
        if (!due(gr, next.events[ev.id])) return;
        for (var slot = 0; slot < gr.points.length; slot++) {
          var key = slotKey(ev.id, gr.id, slot);
          if (next.slots[key] || next.dead.indexOf(key) >= 0) continue;
          var ref = place(ev, gr, slot, population, runtime);
          if (ref) { next.slots[key] = (ref >>> 0).toString(16); made++; }
        }
      });
    });
    return { made: made, gone: gone, people: people };
  }
  // A thing of an event, by the name the property block keeps it under, and the event's name for a chest.
  function thingName(ev, key) { return 'event:' + ev.id + '/' + key; }
  function chestName(ev, ref) { return DESC.test(ref) ? ref.toLowerCase() : thingName(ev, ref); }
  // What the props of every event should be now: stood where they are due, out of the world where not.
  function setThings() {
    var property = g.__thornswoodProperty;
    data.events.forEach(function (ev) {
      if (!ev.props) return;
      if (!property || !property.standStation) { wlog('claims are not running on this server, so', ev.id, 'has none of its things'); return; }
      ev.props.forEach(function (t) {
        var name = thingName(ev, t.key);
        if (isOn(ev.id) && due(t, state.events[ev.id])) property.standStation(name, { kind: t.key, base: t.base, cell: t.world, pos: t.pos, angle: t.turn, beside: t.beside });
        else property.takeStation(name);
      });
    });
  }
  function lockAt(ref, level) {
    mp.callPapyrusFunction('method', 'ObjectReference', 'SetLockLevel', { type: 'form', desc: mp.getDescFromId(ref) }, [level]);
    mp.set(ref, 'isLocked', true);
  }
  // The game's own chests an event locks, as { ref, level }.
  function chestLocks(ev) {
    var l = ev.loot || {}, more = l.more || {};
    return [{ ref: l.endChest, level: l.lock }].concat(Object.keys(more).map(function (c) { return { ref: c, level: more[c].lock }; })).filter(function (c) { return c.level; });
  }
  // The locks of a run that starts now.
  function lockThings(ev) {
    var property = g.__thornswoodProperty, refs = property && property.benchRefs ? property.benchRefs() : {};
    chestLocks(ev).forEach(function (c) { lockAt(mp.getIdFromDesc(c.ref), c.level); });
    (ev.props || []).forEach(function (t) {
      var ref = t.lock && refs[thingName(ev, t.key)];
      if (ref) lockAt(ref, t.lock);
    });
  }
  // Which thing of an event this is, by its full name, or ''.
  function thingOf(ref) {
    var property = g.__thornswoodProperty, name = property && property.stationOf ? property.stationOf(ref) : '';
    return name.indexOf('event:') === 0 ? name : '';
  }
  // Whether a group stands now: one with a when only after it, one with an until only before it.
  function due(gr, row) { return (!gr.when || hasWord(row, gr.when)) && !(gr.until && hasWord(row, gr.until)); }
  function hasWord(row, word) { return !!row && (word === 'alarm' ? row.alarm === true : (row.told || []).indexOf(word) >= 0); }
  // A body lies out its time whatever happens to the rest of its group.
  function lies(id) { try { return mp.get(id, 'isDead') === true; } catch (e) { return false; } }
  function isOnIn(doc, id) { return !!(eventOf(id) && doc.events[id] && doc.events[id].on === true); }

  function commit(next) {
    try { writeState(next); } catch (e) { wlog('the state could not be written:', e && e.message); return false; }
    state = next; publishTable(); return true;
  }

  /*
    A FALLEN CITY TAKES WHAT PEOPLE HAD THERE (#10494, takes in the staff's
    file; the property block says how and keeps the list). Once for each run,
    which the property register remembers, so a stop between the switch and the
    taking takes at the next start, and never twice.
  */
  function cityOf(ev) { var hold = ev.locks.holds[0]; return hold.charAt(0).toUpperCase() + hold.slice(1); }
  function takeHomes() {
    var property = g.__thornswoodProperty;
    if (!property || !property.eventTakes) { wlog('claims are not running on this server, so nothing was taken'); return; }
    property.finishTaking();
    data.events.forEach(function (ev) {
      if (!ev.takes || !isOn(ev.id)) return;
      property.eventTakes({ event: ev.id, run: state.events[ev.id].run, name: cityOf(ev), inside: function (cell, pos) { return inside(ev, cell, pos); } });
    });
  }

  // The rooms an event uses, whose doors stay open: where its groups and its things stand, where its story can
  // end somebody, what is behind the doors it opens, and the rooms with a hatch of ours (own-rooms.ts).
  function hallsOf(ev) {
    var f = ev.forGood || {}, rooms = g.__thornswoodOwnRooms, property = g.__thornswoodProperty;
    return ev.groups.concat(ev.props || []).map(function (r) { return r.world; }).concat(f.cells || [],
      (f.doors || []).concat(ev.opens || []).map(property.buildingOf).filter(Boolean), rooms ? rooms.hallsOf(ev.id) : []);
  }

  /*
    The doors of held cities as they should be now: shut while the event is on,
    each as it was before once it is off. The list is on disk before a door is
    turned and until the last one is back, so a stop in between is made good at
    the next start, and an event that was on before its doors were shut gets
    them shut there too.
  */
  function setDoors() {
    var property = g.__thornswoodProperty;
    data.events.forEach(function (ev) {
      var row = state.events[ev.id], next;
      if (!row || !ev.locks.holds.length || !row.on && !row.shut) return;
      if (!property || !property.shutPlan) { wlog('claims are not running on this server, so no door of', ev.id, 'was turned'); return; }
      try {
        if (row.on && !row.shut) {
          next = JSON.parse(JSON.stringify(state));
          next.events[ev.id].shut = property.shutPlan({ buildings: ev.locks.buildings, open: hallsOf(ev), grounds: ev.town.worlds.concat(Object.keys(ev.town.squares)) });
          if (!commit(next)) return;
        }
        if (row.on) { property.turnShut(state.events[ev.id].shut); return; }
        var left = property.openShut(row.shut);
        next = JSON.parse(JSON.stringify(state));
        if (left.length) next.events[ev.id].shut = left; else delete next.events[ev.id].shut;
        commit(next);
      } catch (e) { wlog(ev.id + ': its doors could not be turned:', e && e.message); }
    });
  }

  // At start and on a gamemode reload, once, with no timer.
  function startUp() {
    if (!state || !data) return;
    var next = JSON.parse(JSON.stringify(state));
    var counts = keep(next);
    if (counts.made || counts.gone || JSON.stringify(next) !== JSON.stringify(state)) commit(next);
    setThings();
    wlog(data.events.filter(function (e) { return isOn(e.id); }).length + ' of ' + data.events.length + ' event(s) on;', counts.made, 'stood up,', counts.gone, 'taken down');
    takeHomes();
    setDoors();
  }

  /*
    SWITCH. An admin's press on the Events tab. revision is the state the
    press was made on, so two staff pressing at once cannot undo each other.
    On starts a new run; off ends it. The state is written before anything
    is stood up, with the new run, so the population's table already names
    it, then written again with the slots that were filled.
  */
  function setOn(revision, id, on) {
    if (!state || !data || !eventOf(id) || typeof on !== 'boolean' || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER) return false;
    if (isOn(id) === on || on && (barred(eventOf(id)) || lacksLich(eventOf(id)))) return false;
    return apply(revision, [id], on);
  }
  // Every event at once, on or off; false when there is nothing to switch.
  function setAll(revision, on) {
    if (!state || !data || typeof on !== 'boolean' || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER) return false;
    var ids = data.events.filter(function (e) { return isOn(e.id) !== on && !(on && (e.apart || barred(e))); }).map(function (e) { return e.id; });
    return ids.length ? apply(revision, ids, on) : false;
  }
  /*
    START OVER (Patrick, 27 December 2026), for an event that can end a
    character: the place is as on its first evening and people are not. It is a
    new run without a moment off in between: every member stands again, nothing
    has been told, the chests are full, and everybody is asked again. Who
    died in the try stays dead, those who rose in it with them, unless the admin
    chose to give them back (event-for-good.ts, tryOver). Answers how many died
    in it and whom the site has to give back, or false.
  */
  function startOver(revision, id, giveBack) {
    var ev = eventOf(id), forGood = g.__thornswoodEventForGood;
    if (!state || !ev || !ev.forGood || !isOn(id) || typeof giveBack !== 'boolean' || !forGood || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER) return false;
    var died = forGood.tryOver(id, giveBack);
    if (!died || !apply(revision, [id], true)) return false;
    return { died: died.ended.length + died.risen.length, back: giveBack ? died.ended : [] };
  }
  /* From an event's story: another event starts with a word or an ending of this one. */
  function begin(id) {
    var ev = eventOf(id);
    return !!ev && !isOn(id) && !barred(ev) && !lacksLich(ev) && state.revision < Number.MAX_SAFE_INTEGER && apply(state.revision, [id], true);
  }
  /* Once a second, from event-for-good.ts: a try nobody is left in (quest.back). */
  function watch() {
    if (!data || !state) return;
    data.events.forEach(function (ev) {
      var back = ev.quest && ev.quest.back, row = state.events[ev.id], forGood = g.__thornswoodEventForGood;
      if (!back || !isOn(ev.id) || !forGood || !hasWord(row, back.after) || hasWord(row, back.until)) return;
      var living = forGood.living(ev.id), there = (mp.get(0, 'onlinePlayers') || []).some(function (id) {
        return living.indexOf(Number(mp.get(id, 'profileId'))) >= 0 && inside(ev, mp.get(id, 'worldOrCellDesc'), mp.get(id, 'pos'));
      });
      if (there ? !row.quiet : row.quiet) {
        if (there || Date.now() - row.quiet < back.hours * 3600000) return;
        wlog(ev.id + ': nobody has been in it for', back.hours, 'hours, so it starts over');
        startOver(state.revision, ev.id, false);
        return;
      }
      var next = JSON.parse(JSON.stringify(state));
      if (there) delete next.events[ev.id].quiet; else next.events[ev.id].quiet = Date.now();
      commit(next);
    });
  }
  function lockedNow(desc) { try { return mp.get(mp.getIdFromDesc(desc), 'isLocked') === true; } catch (e) { wlog('the lock of', desc, 'could not be read:', e && e.message); return false; } }
  function turnLock(desc, shut) { try { mp.set(mp.getIdFromDesc(desc), 'isLocked', shut); } catch (e) { wlog('the lock of', desc, 'could not be turned:', e && e.message); } }
  // The other events that hold a city this one holds, on or off.
  function rivals(ev) {
    return data.events.filter(function (e) { return e.id !== ev.id && e.locks.holds.some(function (h) { return ev.locks.holds.indexOf(h) >= 0; }); });
  }
  // The one of them that is on, or null.
  function clash(ev) { return rivals(ev).find(function (e) { return isOn(e.id); }) || null; }
  // The one that keeps this event off, or null. A story takes its city over from the
  // plain hold, and nothing takes one from a story, since people are in the middle of it.
  function barred(ev) { var other = clash(ev); return other && (other.apart || !ev.apart) ? other : null; }
  // An event with a lich, and nobody who took the offer.
  function lacksLich(ev) { return !!ev.lich && !(g.__thornswoodLich && g.__thornswoodLich.waiting()); }
  function apply(revision, ids, on) {
    // A plain hold ends first, whole, so its doors are as they were when the story reads them.
    var before = on ? data.events.filter(function (e) { return !e.apart && isOn(e.id) && ids.some(function (id) { return rivals(eventOf(id)).indexOf(e) >= 0; }); }) : [];
    if (before.length && !apply(state.revision, before.map(function (e) { return e.id; }), false)) return false;
    var next = JSON.parse(JSON.stringify(state)), shutting = [];
    next.revision++;
    ids.forEach(function (id) {
      var was = next.events[id], ev = eventOf(id);
      // A held city's people die when it is taken, and stay dead when it is freed.
      next.events[id] = { on: on, run: on ? crypto.randomBytes(8).toString('hex') : null, since: Date.now(),
        peopleGone: !!ev.town && (on || !!(was && was.peopleGone)) };
      // Who holds the city now keeps that its people are gone, so one press brings them back.
      if (on) rivals(ev).forEach(function (e) { if (next.events[e.id]) next.events[e.id].peopleGone = false; });
      if (on && ev.opens) next.events[id].opened = (was && was.on && was.opened || []).concat(ev.opens.filter(lockedNow));
      if (!on && was && was.opened) shutting = shutting.concat(was.opened);
      if (was && was.shut) next.events[id].shut = was.shut;
      next.dead = next.dead.filter(function (key) { return parseKey(key).event !== id; });
    });
    if (!commit(next)) return false;
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    commit(filled);
    setThings();
    ids.forEach(function (id) { if (!on) { chestLocks(eventOf(id)).forEach(function (c) { turnLock(c.ref, false); }); return; } (state.events[id].opened || []).forEach(function (d) { turnLock(d, false); }); lockThings(eventOf(id)); });
    shutting.forEach(function (d) { turnLock(d, true); });
    var crown = g.__thornswoodLich;
    if (crown && ids.some(function (id) { return !!eventOf(id).lich; })) { if (on) crown.crowned(); else crown.over(); }
    if (on) takeHomes();
    else if (g.__thornswoodEventForGood && g.__thornswoodEventForGood.over) ids.forEach(g.__thornswoodEventForGood.over);
    setDoors();
    wlog(ids.join(', '), on ? 'switched on:' : 'switched off:', counts.made, 'stood up,', counts.gone, 'taken down,', counts.people, 'of their people changed');
    return true;
  }
  // An admin brings a freed city's people back (Dev, to test again). Only
  // while the event is off and its people are gone.
  function bringBack(revision, id) {
    var ev = eventOf(id);
    if (!state || !ev || !ev.town || isOn(id) || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER ||
        !state.events[id] || !state.events[id].peopleGone) return false;
    var next = JSON.parse(JSON.stringify(state));
    next.revision++;
    next.events[id].peopleGone = false;
    if (!commit(next)) return false;
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    commit(filled);
    wlog(id + ': its people brought back,', counts.people, 'changed');
    return true;
  }

  /*
    A MEMBER KILLED STAYS GONE FOR THE RUN. mp.onRespawn asks here when the
    engine would stand a dead actor up. A member of a run that is on is
    refused, its slot goes on the dead list and it is taken out of the world
    on the next turn of the event loop. Answers true when it was a member.
  */
  function memberFallen(actorId) {
    var mark = null;
    try { mark = mp.get(actorId, MARK); } catch (e) { return false; }
    if (!mark || typeof mark !== 'object' || typeof mark.event !== 'string') return false;
    var key = slotKey(mark.event, mark.group, mark.slot);
    if (state && parseKey(key) && isOn(mark.event) && state.events[mark.event].run === mark.run && state.slots[key] === (actorId >>> 0).toString(16)) {
      var next = JSON.parse(JSON.stringify(state));
      delete next.slots[key];
      var wasDead = next.dead.indexOf(key) >= 0;
      if (!wasDead) next.dead.push(key);
      if (commit(next) && !wasDead) cleared(mark.event);
    }
    setTimeout(function () { removeSpawned(actorId); }, 0);
    return true;
  }

  // Every slot of the event fell in this run: people cleared it (#9737).
  function cleared(id) {
    var ev = eventOf(id);
    if (!ev || !state) return;
    var slots = 0;
    ev.groups.forEach(function (gr) { slots += gr.points.length; });
    var fallen = state.dead.filter(function (k) { return parseKey(k).event === id; }).length;
    if (slots && fallen >= slots) wonOver(ev.id);
  }
  // People won the event, by its last member's fall or by its story's ending (event-story.ts).
  function wonOver(id) {
    var ev = eventOf(id);
    if (!ev) return;
    var S = g.__thornswoodWorldStage;
    if (!S || typeof S.suggestAfter !== 'function') { wlog(id + ': cleared, and the world stage is not loaded, so nothing is proposed'); return; }
    var r = S.suggestAfter(ev.name + ' cleared');
    wlog(id + ': cleared;', r && r.ok ? 'the server proposes the next war stage for staff to confirm' : 'nothing proposed: ' + (r && r.why));
  }

  // A member of the run that is on, as {ev, gr, key}, or null.
  function memberOf(actorId) {
    var mark = null;
    // Asked of every body in the world, so nothing is read while no event is on.
    if (!state || !Object.keys(state.events).some(isOn)) return null;
    try { mark = mp.get(actorId, MARK); } catch (e) { return null; }
    var ev = mark && typeof mark === 'object' && state && isOn(mark.event) && state.events[mark.event].run === mark.run ? eventOf(mark.event) : null;
    var gr = ev && ev.groups.find(function (r) { return r.id === mark.group; });
    return gr ? { ev: ev, gr: gr, key: slotKey(ev.id, gr.id, mark.slot) } : null;
  }
  // A group's first member is down: gone for the run, lying dead, or dying now.
  function bossDown(ev, id, dying) {
    var key = slotKey(ev.id, id, 0);
    if (id === dying || state.dead.indexOf(key) >= 0) return true;
    // As an event starts over, a slot still names the last run's member until the new one stands.
    var ref = state.slots[key] ? parseInt(state.slots[key], 16) >>> 0 : 0;
    return !!ref && holds(ref, ev.id, key) && mp.get(ref, 'isDead') === true;
  }
  function weaken(ev, gr, ref, dying) {
    var part = 1 - gr.weaker.each * gr.weaker.of.filter(function (id) { return bossDown(ev, id, dying); }).length;
    mp.setNpcCombatStats(ref, part === 1 ? null : JSON.stringify({ healthMultiplier: part, damageMultiplier: part }));
  }
  /*
    mp.onDeath, for every body that is nobody's character, before the body goes.
    Who leaned on a boss that fell is weaker now, and the last of a group that
    has tells says its word.
  */
  function memberDied(actorId, killerId) {
    var m = memberOf(actorId);
    if (!m) return;
    if (m.key === slotKey(m.ev.id, m.gr.id, 0)) m.ev.groups.forEach(function (gr) {
      var held = gr.weaker && gr.weaker.of.indexOf(m.gr.id) >= 0 && state.slots[slotKey(m.ev.id, gr.id, 0)];
      if (held && !bossDown(m.ev, gr.id)) weaken(m.ev, gr, parseInt(held, 16) >>> 0, m.gr.id);
    });
    if (!m.gr.tells) return;
    var last = m.gr.points.every(function (_, slot) {
      var key = slotKey(m.ev.id, m.gr.id, slot);
      return key === m.key || state.dead.indexOf(key) >= 0 || !!state.slots[key] && lies(parseInt(state.slots[key], 16) >>> 0);
    });
    if (last) tell(m.ev.id, [m.gr.tells], killerId);
  }
  // The bosses who hide: taken out where they stand, for keep to stand them up
  // where they hide. Not one who is down, nor one with somebody in the room.
  function hide(next, ev) {
    var row = next.events[ev.id];
    ev.groups.forEach(function (gr) {
      var key = slotKey(ev.id, gr.id, 0), id = parseInt(next.slots[key], 16) >>> 0;
      if (!gr.hides || !next.slots[key] || bossDown(ev, gr.id)) return;
      if ((mp.get(0, 'onlinePlayers') || []).some(function (p) { return mp.get(p, 'worldOrCellDesc') === gr.world; })) return;
      row.hid = (row.hid || []).concat(gr.id);
      removeSpawned(id); delete next.slots[key];
      wlog(ev.id + ': ' + gr.id + ' hides');
    });
  }
  function hideNow(ev) {
    var next = JSON.parse(JSON.stringify(state));
    hide(next, ev);
    if (JSON.stringify(next) !== JSON.stringify(state)) commit(next);
  }
  // What the loot block asks of a body: its key, its tier, its gold and its kind.
  function bodyOf(actorId) {
    var m = memberOf(actorId);
    return m ? { event: m.ev.id, key: 'event:' + m.key, tier: m.gr.tier === undefined ? m.ev.tier : m.gr.tier, gold: m.gr.helps ? null : m.ev.gold || null, kind: m.gr.body || '' } : null;
  }
  /*
    THE PLAGUE (plague.ts asks). The event that spreads one now, as its quest's
    rule and whether a place is on its ground; null when none does, and
    undefined when the events file or the state will not read, which nobody is
    cured by. carries: whether this body is one of its sick.
  */
  function plague() {
    if (!data || !state) return undefined;
    var ev = data.events.find(function (e) { return e.plague && isOn(e.id); });
    return ev ? { id: ev.id, name: ev.name, quest: questFor(ev), inside: function (cell, pos) { return inside(ev, cell, pos); },
      // A thing with reach that stands now, near enough to breathe.
      pool: function (cell, pos) { return (ev.props || []).some(function (t) { return t.reach && t.world.toLowerCase() === String(cell).toLowerCase() && due(t, state.events[ev.id]) && Math.hypot(t.pos[0] - pos[0], t.pos[1] - pos[1], t.pos[2] - pos[2]) <= t.reach; }); } } : null;
  }
  function carries(actorId) { var m = memberOf(actorId); return !!(m && m.ev.plague && !m.gr.clean && !m.gr.helps); }
  /*
    WORDS (what has happened in the run). told answers the list. tell adds to it,
    with what the event's sums make of it, in one write, and the groups that
    wait for a word or leave at one follow on the next turn of the event loop,
    since the caller may be inside a pass over the actors. Answers the words
    that are new, which the event's story says aloud (event-story.ts).
  */
  function told(id) { var row = state && isOn(id) && state.events[id]; return row ? (row.told || []).concat(row.alarm ? ['alarm'] : []) : []; }
  function tell(id, words, actorId) {
    var ev = isOn(id) && eventOf(id);
    if (!ev) return [];
    var next = JSON.parse(JSON.stringify(state)), row = next.events[id], fresh = [], more = words;
    while (more.length) {
      more.forEach(function (w) {
        if (hasWord(row, w)) return;
        if (w === 'alarm') row.alarm = true; else row.told = (row.told || []).concat(w);
        fresh.push(w);
      });
      more = (ev.sums || []).filter(function (s) { return !hasWord(row, s.tell) && s.of.filter(function (w) { return hasWord(row, w); }).length >= s.least; }).map(function (s) { return s.tell; });
    }
    if (!fresh.length || !commit(next)) return [];
    wlog(id + ': told', fresh.join(', '));
    setTimeout(function () { if (fresh.indexOf('alarm') >= 0) hideNow(ev); restand(); }, 0);
    var story = g.__thornswoodEventStory;
    if (story && story.heard) story.heard(id, fresh, actorId || 0);
    return fresh;
  }
  function restand() {
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    if (JSON.stringify(filled) !== JSON.stringify(state)) commit(filled);
    setThings();
    if (counts.made || counts.gone) wlog(counts.made, 'more stood up,', counts.gone, 'left');
  }
  // Somebody of an event who talks (a people group), as { event, group }, or null.
  function personOf(actorId) { var m = memberOf(actorId); return m && m.gr.people ? { event: m.ev.id, group: m.gr.id, name: m.gr.names && m.gr.names[parseKey(m.key).slot] || m.gr.name } : null; }
  /*
    The loot block's question about a chest: the event it is of, or null.
      on     the event is on and the chest stands in its rooms
      since  when the run began: a roll from before it is another run's
      piles, tier, end (it is a chest that waits), open (its word is told)
      last   it is the event's end chest, whose opening tells loot.tells
    With the event off, an end chest is still answered, with on false: what the
    winners have not taken out of it stays theirs to take. Two events may have
    chests in the same rooms: the one that is on is asked first.
  */
  function lootOf(reference, cell) {
    if (!data || !state) return null;
    var same = function (a) { return a.toLowerCase() === String(this).toLowerCase(); };
    // What this chest waits for, where it is one that waits: { when, shut, tells }.
    var waits = function (e) {
      if (!e.loot) return null;
      if (same.call(reference, chestName(e, e.loot.endChest))) return e.loot;
      var key = Object.keys(e.loot.more || {}).find(function (c) { return same.call(reference, chestName(e, c)); });
      return key ? e.loot.more[key] : null;
    };
    var ev = data.events.find(function (e) { return isOn(e.id) && (!!waits(e) || !!e.loot && e.loot.rooms.some(same, cell)); }) || data.events.find(waits);
    if (!ev) return null;
    var row = state.events[ev.id], end = waits(ev), on = isOn(ev.id);
    return { event: ev.id, on: on, since: row ? row.since : 0, tier: ev.tier, piles: ev.loot.piles, end: !!end, last: end === ev.loot, open: !!end && on && hasWord(row, end.when), shut: end && end.shut || '' };
  }
  // Whether an event that is on has chests in this place: the glow asks nothing more anywhere else.
  function chestsIn(cell) { return !!data && !!state && data.events.some(function (e) { return e.loot && isOn(e.id) && e.loot.rooms.some(function (r) { return r.toLowerCase() === String(cell).toLowerCase(); }); }); }
  function chestOpened(id, actorId) { var ev = eventOf(id); if (ev && ev.loot && isOn(id)) tell(id, [ev.loot.tells], actorId); }
  // The runtime's word that a member starts a fight with a person.
  function fightBegan(actorId) {
    var m = memberOf(actorId);
    if (!m || !m.gr.watch || state.events[m.ev.id].alarm) return false;
    wlog(m.ev.id + ': somebody was seen by', m.key);
    return tell(m.ev.id, ['alarm'], 0).length > 0;
  }

  // The event that keeps a building from being claimed, or null.
  function lockOf(building) {
    if (!data || !state) return null;
    return data.events.find(function (e) { return isOn(e.id) && e.locks.buildings.indexOf(building) >= 0; }) || null;
  }
  function claimRefusal(building) {
    var ev = lockOf(building);
    return ev ? ev.name + ': nobody can claim this until it is over.' : null;
  }
  // The line that refuses a claim on a chest or a farm on an event's ground, or null.
  function placeRefusal(cell, pos) {
    if (!data || !state) return null;
    var ev = data.events.find(function (e) { return isOn(e.id) && inside(e, cell, pos); });
    return ev ? ev.name + ': nobody can claim this until it is over.' : null;
  }
  // How many claims switching it on ends now, for the Events tab.
  function losing(ev) {
    var property = g.__thornswoodProperty;
    return ev.takes && !isOn(ev.id) && property && property.heldInside ? property.heldInside(function (cell, pos) { return inside(ev, cell, pos); }).length : 0;
  }
  // The event holding a hold's city, or null (the creation cellar's doors).
  function heldBy(hold) {
    if (!data || !state) return null;
    var ev = data.events.find(function (e) { return isOn(e.id) && e.locks.holds.indexOf(String(hold).toLowerCase()) >= 0; });
    return ev ? ev.name : null;
  }

  // The events on now that end characters, for event-for-good.ts: each with its run and its ground.
  function forGoodNow() {
    if (!data || !state) return [];
    return data.events.filter(function (e) { return e.forGood && isOn(e.id); }).map(function (e) {
      return { id: e.id, name: e.name, run: state.events[e.id].run, forGood: e.forGood, quest: questFor(e),
        mayTake: function (pid) { var P = g.__thornswoodPlague; return !e.quest || !!P && P.rightParty(pid, questFor(e)); },
        // Whether whoever raises the dead there still stands (risen.ts).
        leaderUp: function () { return !!e.forGood.rise && !bossDown(e, e.forGood.rise.leader); },
        inside: function (cell, pos) { return e.forGood.cells ? e.forGood.cells.indexOf(cell) >= 0 : inside(e, cell, pos); } };
    });
  }

  /* Every event that can end characters, on or off: event-crash-prayer.ts asks who died in each. */
  function forGoodAll() {
    return data ? data.events.filter(function (e) { return e.forGood; }).map(function (e) { return { id: e.id, name: e.name }; }) : [];
  }

  function view() {
    if (!data || !state) return { error: dataError || stateError, rows: [] };
    return {
      revision: state.revision, error: '', fighters: fightersView(), rows: data.events.map(function (e) {
        var slots = 0, standing = 0;
        e.groups.forEach(function (gr) { if (!isOn(e.id) || due(gr, state.events[e.id])) slots += gr.points.length; });
        Object.keys(state.slots).forEach(function (key) {
          if (parseKey(key).event !== e.id) return;
          try { var s = mp.getNpcAIState(parseInt(state.slots[key], 16) >>> 0); if (s && !s.isDead && !s.isDisabled) standing++; } catch (err) { /* a form that is gone is not standing: the count is all this reads */ }
        });
        var row = state.events[e.id];
        var people = null; try { people = peopleOf(e).length; } catch (err) { people = null; }
        return { id: e.id, people: people, peopleGone: !!(row && row.peopleGone), name: e.name, about: e.about, on: isOn(e.id), hands: isOn(e.id) && !!(g.__thornswoodEventStory && g.__thornswoodEventStory.hands(e.id)), since: row ? row.since : 0, things: (e.props || []).length, groups: e.groups.length, slots: slots, standing: standing,
          fallen: state.dead.filter(function (k) { return parseKey(k).event === e.id; }).length, buildings: e.locks.buildings.length, holds: e.locks.holds.slice(), takes: e.takes === true, losing: losing(e),
          died: isOn(e.id) && e.forGood && g.__thornswoodEventForGood ? g.__thornswoodEventForGood.diedIn(e.id) : null, apart: e.apart === true, seen: !!(isOn(e.id) && row && row.alarm), after: !isOn(e.id) && barred(e) ? barred(e).name : '', over: !isOn(e.id) && !barred(e) && clash(e) ? clash(e).name : '', lacks: !isOn(e.id) && lacksLich(e) };
      })
    };
  }

  g.__thornswoodWorldEvents = { view: view, setOn: setOn, setAll: setAll, setFighter: setFighter, startOver: startOver, bringBack: bringBack, memberFallen: memberFallen, memberDied: memberDied, told: told, tell: tell, personOf: personOf, lootOf: lootOf, chestsIn: chestsIn, chestOpened: chestOpened,
    begin: begin, watch: watch, lichNow: function () { return data && data.events.find(function (e) { return e.lich && isOn(e.id); }) || null; }, lichRow: function () { return data && data.events.find(function (e) { return e.lich; }) || null; }, thingOf: thingOf, questOf: function (id) { return questFor(eventOf(id)); },
    runOf: function (id) { return isOn(id) ? state.events[id].run : null; },
    end: function (id) { return isOn(id) && state.revision < Number.MAX_SAFE_INTEGER && apply(state.revision, [id], false); }, wonOver: wonOver, bodyOf: bodyOf, fightBegan: fightBegan, plague: plague, carries: carries, claimRefusal: claimRefusal, placeRefusal: placeRefusal, heldBy: heldBy, isOn: isOn, forGoodNow: forGoodNow, forGoodAll: forGoodAll, worldEventsTable: worldEventsTable };
  try { startUp(); } catch (e) { wlog('the events keeper failed:', e && e.message); }
})();
// ==== end thornswood world events ====
