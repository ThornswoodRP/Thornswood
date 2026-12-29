// ==== thornswood dungeon claims ====
/*
  WHICH CLEARED DUNGEONS AND CAMPS MAY BE CLAIMED, AND BY WHOM (#9586).

  The designer's hold lists, 17 December 2026, say of each dungeon, fort and
  camp whether it may be claimed, and Patrick, 23 December, that "the dungeons
  that are perment dungeons and not claimable afterwards people should not be
  able to claim the property or any sotrage inside". game/data/dungeon-claims.json
  holds the ones that may be, one row each with its rule, and this block keeps
  the rule. A dungeon with no row is claimed by nobody (property.ts, WHAT
  NOBODY MAY HOLD).

  A RULE is what the row says: how many times the place has to be cleared, at
  which tier or higher, and the hours to wait after that; how many of a party
  stand there; whose faction they are; whether a Leader has to claim it; and
  whether one of them is an Expert of a trade. Whoever is refused is told
  which of these is missing, and the panel at a dungeon's door says the rule
  and how far it is.

  CLEARED is every enemy and animal of the place at one tier killed since the
  last clear, and none of them up again. The lowest tier has the place's own
  rooms and its ground outdoors, every other tier its copy's rooms
  (dungeon-tiers.json). One bandit who comes back and falls again is not a
  second clear. A clear counts for a rule at that tier or a lower one. Once
  the place has been claimed the count starts again, so a claim that ends
  leaves a place to be cleared anew.

  WHO CLAIMS. A rule with a number of people is a party's: its leader claims,
  with that many of the party close by. A faction's place is held for the
  faction, as a faction's base is (property.ts, A FACTION'S BASE). Any other
  is the one property its holder claims of their own.

  A PLACE IS ONE CLAIM, whatever number of rooms it has: the register keys it
  by the first of its rooms, and property.ts reads every other room and every
  door of it as that one (wholeOf). A camp outdoors has no door, so it is
  claimed at a chest standing there and keyed "camp:" and its name. At
  Blizzard Rest only the chest is claimed, as storage, and the giants stay.

  A HOME OUTDOORS (#10801) is a building with no room of its own: a house
  that stands whole in the world, whose doors swing. Its rooms are its doors,
  the first the one its claim is kept under, and its beds, benches and chests
  are those on its ground. Staff give it, at one of its doors, so nobody
  claims it and it is never the one property its holder claims of their own.

  WHILE IT IS HELD nothing fights there: what the population keeps outdoors
  there, or in a room with no tier, is switched off here with a private mark,
  and comes back when the claim ends. The rooms with a tier are the dungeon
  rest's (dungeon-rest.ts), which asks heldRoom.

  The clears are private/dungeon-claims.json, written whole at each change.
  The claims themselves are the property register's.
*/
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const g = globalThis;
  const FILE = 'dungeon-claims.json';
  const MARK = 'private.thornswoodDungeonHeld';
  // How close a party stands to whoever claims: the reach of the door's own party rule (dungeon-entry.ts).
  const PARTY_REACH = 800;
  // Each trade a rule may ask an Expert of, and where its ranks are kept.
  const TRADES = { miner: 'Expert Miner', blacksmith: 'Expert Blacksmith', mage: 'Expert Mage' };

  const lower = function (s) { return String(s || '').toLowerCase(); };
  function clog() { console.log.apply(console, ['[dungeon claims]'].concat([].slice.call(arguments))); }
  function property() { return g.__thornswoodProperty; }
  function loot() { return g.__thornswoodDungeonLoot; }

  // ----------------------------------------------------------- the rules --
  const PLACES = (function () {
    const doc = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-claims.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-claims.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-claims.json'), 'utf8'));
    return doc.places.map(function (row) {
      const slug = lower(row.name).replace(/[^a-z0-9]+/g, '-');
      const rooms = row.rooms || [];
      return { rule: row, name: row.name, slug: slug, rooms: rooms, key: rooms[0] || 'camp:' + slug };
    });
  })();
  const BY_ROOM = Object.create(null);
  PLACES.forEach(function (p) { p.rooms.concat(p.key).forEach(function (r) { BY_ROOM[lower(r)] = p; }); });

  /* The place this room, or this claim, is of, or null. */
  function placeOf(room) { return BY_ROOM[lower(room)] || null; }
  /* The one building a claim on this room is kept under: the place's, or the room itself. */
  function wholeOf(building) { const p = placeOf(building); return p ? p.key : building; }
  function isCamp(building) { const p = placeOf(building); return !!p && !p.rooms.length; }
  /* A home that stands outdoors, by its key or one of its doors. */
  function isHome(building) { const p = placeOf(building); return !!p && !!p.rule.home; }
  function onGround(place, world, pos) {
    const a = place.rule.area;
    return !!a && !!pos && a.world === world && Math.hypot(pos[0] - a.at[0], pos[1] - a.at[1]) <= a.reach;
  }
  /* The place whose ground outdoors this spot is on, or null. */
  function groundAt(world, pos) { return PLACES.find(function (p) { return onGround(p, world, pos); }) || null; }

  /* The home whose ground this spot is on, or null. */
  function homeAt(world, pos) { const p = groundAt(world, pos); return p && p.rule.home ? p : null; }

  // ----------------------------------------------------------- the clears --
  /* { slug: { times, open, down: { tier: [refs killed since the last clear] } } } */
  let state = {}, ok = true;
  function privFile() {
    const dir = (mp.getServerSettings() || {}).privDir || 'private';
    return dir.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  (function load() {
    let raw = '';
    try { raw = fs.readFileSync(privFile(), 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { return; }
      ok = false;
      clog('could not read', privFile() + ', so no clear is counted until it is fixed:', String(e));
      return;
    }
    try {
      const doc = JSON.parse(raw);
      if (doc.version !== 1 || !doc.places || Array.isArray(doc.places)) { throw new Error('it is not version 1'); }
      state = doc.places;
    } catch (e) { ok = false; clog(privFile(), 'does not read, so no clear is counted until it is fixed:', String(e)); }
  })();
  function save() {
    if (!ok) { return; }
    const file = privFile();
    fs.mkdirSync(file.slice(0, file.lastIndexOf('/')), { recursive: true });
    mp.writeFileWhole(file, JSON.stringify({ version: 1, places: state }));
  }
  function timesOf(place) { return (state[place.slug] || {}).times || 0; }

  /*
    What has to fall for a clear, by tier: [{ place, tier, rows }], a row
    being one the population keeps. The lowest is the place itself.
  */
  let groups = null, byRef = null;
  function buildGroups() {
    const keep = NPC_POPULATION_DATA.keep.filter(function (r) { return r[6] === 'enemy' || r[6] === 'animal'; });
    const tables = loot().TIER_PLACES || [];
    groups = [];
    byRef = Object.create(null);
    PLACES.forEach(function (place) {
      const rooms = place.rooms.map(lower);
      const mine = keep.filter(function (r) { return rooms.indexOf(lower(r[2])) >= 0 || onGround(place, r[2], r[3]); });
      groups.push({ place: place, tier: Math.max.apply(null, [0].concat(rooms.map(loot().tierOf))), rows: mine, own: true });
      const table = tables.find(function (t) { return t.cells.some(function (c) { return rooms.indexOf(lower(c)) >= 0; }); });
      Object.keys((table && table.copies) || {}).forEach(function (tier) {
        const cells = Object.values(table.copies[tier].cells).map(lower);
        groups.push({ place: place, tier: Number(tier), rows: keep.filter(function (r) { return cells.indexOf(lower(r[2])) >= 0; }) });
      });
    });
    groups.forEach(function (group) { group.rows.forEach(function (r) { byRef[lower(r[0])] = group; }); });
  }
  /* Something of a room nobody has gone into yet: the server has not stood it up, so it has not fallen. */
  function read(id, key) { try { return mp.get(id, key); } catch (e) { return false; } }
  /* A death. The last of a place's to fall is a clear. */
  function onDeath(actorId) {
    if (!ok) { return; }
    if (!groups) { buildGroups(); }
    const ref = lower(mp.getDescFromId(actorId)), group = byRef[ref];
    if (!group || !group.place.rule.clear || held(group.place)) { return; }
    const mine = state[group.place.slug] || (state[group.place.slug] = { times: 0, open: 0, down: {} });
    const down = mine.down[group.tier] || (mine.down[group.tier] = []);
    if (down.indexOf(ref) < 0) { down.push(ref); }
    const up = group.rows.some(function (r) {
      const id = mp.getIdFromDesc(r[0]);
      if (!id || id === actorId || read(id, 'isDisabled') === true) { return false; }
      return read(id, 'isDead') !== true || down.indexOf(lower(r[0])) < 0;
    });
    if (!up) {
      delete mine.down[group.tier];
      const rule = group.place.rule.clear;
      if (group.tier >= (rule.tier || 0) && mine.times < rule.times) {
        mine.times += 1;
        if (mine.times === rule.times) { mine.open = Date.now() + (rule.hours || 0) * 3600000; }
        clog(group.place.name, 'was cleared', group.tier ? 'at tier ' + group.tier : '', '(' + mine.times + ' of ' + rule.times + ')');
      }
    }
    save();
  }

  // ----------------------------------------------------- the rule in words --
  function theFaction(name) { return /^the /i.test(name) ? name : 'the ' + name; }
  function who(place) {
    const rule = place.rule, expert = rule.expert ? 'an ' + TRADES[rule.expert] : '';
    const whose = rule.factions === 'any' ? ' of one faction' : rule.factions ? ' of ' + rule.factions.map(theFaction).join(' or ') : '';
    if (rule.leader) { return 'a Leader' + whose; }
    if (rule.people) { return 'the leader of a party of ' + rule.people + ' or more' + whose + (expert ? ', one of them ' + expert + ',' : ''); }
    return expert || 'anybody';
  }
  function times(n) { return n === 1 ? 'once' : n + ' times'; }
  function wait(ms) {
    const hours = Math.ceil(ms / 3600000), mins = Math.ceil(ms / 60000);
    return mins < 60 ? mins + (mins === 1 ? ' minute' : ' minutes') : hours + (hours === 1 ? ' hour' : ' hours');
  }
  /* Why nobody may claim this place yet, or ever, or '' once it is open to a claim. */
  function whyNot(place) {
    const rule = place.rule, clear = rule.clear, what = rule.chest ? 'A chest at ' + place.name : place.name;
    if (rule.nobody) { return rule.nobody; }
    if (rule.home) { return 'Staff give ' + place.name + ' to somebody, so nobody claims it.'; }
    if (!clear) { return ''; }
    const done = timesOf(place), left = done < clear.times ? 0 : state[place.slug].open - Date.now();
    if (done < clear.times) {
      return what + ' is claimed by ' + who(place) + ' once it has been cleared' + (clear.tier ? ' at tier ' + clear.tier : '') +
        (clear.times > 1 ? ' ' + times(clear.times) : '') + (clear.hours ? ' and ' + clear.hours + ' hours have passed' : '') + '. ' +
        (done ? 'It has been cleared ' + times(done) + ' so far.' : 'It has not been cleared yet.');
    }
    return left > 0 ? what + ' is cleared. In ' + wait(left) + ' ' + who(place) + ' may claim it.' : '';
  }
  /* The line of the panel at a dungeon's door: whether the place may be claimed, and how. '' for one with no rule. */
  function doorLine(room) {
    const place = placeOf(room);
    if (!place) { return ''; }
    return whyNot(place) || place.name + ' may be claimed now by ' + who(place).replace(/,$/, '') + ', with the lock key at its door.';
  }

  // ------------------------------------------------------------ the claim --
  /* Whoever claims, and everybody of their party who stands by them: [{ id, pid }], the claimant first. */
  function standingBy(actorId, profileId) {
    const out = [{ id: actorId, pid: profileId }], social = g.__thornswoodSocial, party = social.partyOf(profileId);
    const cell = mp.get(actorId, 'worldOrCellDesc'), at = mp.get(actorId, 'pos');
    ((party && party.members) || []).forEach(function (pid) {
      const id = Number(pid) === profileId ? 0 : social.actorForProfile(pid);
      if (!id || mp.get(id, 'worldOrCellDesc') !== cell) { return; }
      const pos = mp.get(id, 'pos');
      if (Math.hypot(pos[0] - at[0], pos[1] - at[1], pos[2] - at[2]) <= PARTY_REACH) { out.push({ id: id, pid: Number(pid) }); }
    });
    return out;
  }
  function isExpert(actorId, trade) {
    const P = g.__thornswoodProgression;
    const keys = trade === 'miner' ? ['miner'] : P.halvesOf(trade === 'mage' ? 'mage' : 'smith');
    return keys.some(function (key) { return ['expert', 'master'].indexOf(g.__thornswoodCharacter.rankOf(actorId, key)) >= 0; });
  }
  /*
    Whether this person may claim the place now: { why, faction }. why is ''
    when they may, and faction the one it is held for, if any.
  */
  function mayClaim(place, actorId, profileId) {
    const rule = place.rule, need = rule.people || 1, P = property();
    const refuse = function (why) { return { why: why, faction: '' }; };
    const shut = whyNot(place);
    if (shut) { return refuse(shut); }
    let here = standingBy(actorId, profileId), faction = '';
    if (need > 1) {
      const party = g.__thornswoodSocial.partyOf(profileId);
      if (!party || Number(party.leader) !== profileId) {
        return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + ', and you lead no party.');
      }
    }
    if (rule.factions) {
      const names = rule.factions === 'any' ? g.__thornswoodFactionsOf(profileId) : rule.factions;
      const theirs = names.filter(function (f) { return P.factionMember(profileId, f) && (!rule.leader || P.leadsFaction(profileId, f)); });
      if (!theirs.length) {
        return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + ', and you are ' +
          (rule.leader ? 'no Leader of theirs.' : rule.factions === 'any' ? 'of no faction.' : 'not one of them.'));
      }
      const withThem = function (f) { return here.filter(function (p) { return P.factionMember(p.pid, f); }); };
      faction = theirs.sort(function (a, b) { return withThem(b).length - withThem(a).length; })[0];
      here = withThem(faction);
    }
    if (here.length < need) {
      return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + '. ' +
        (here.length === 1 ? 'Only you are' : here.length + ' of you are') + ' here' + (faction ? ' from ' + theFaction(faction) : '') + '.');
    }
    if (rule.expert && !here.some(function (p) { return isExpert(p.id, rule.expert); })) {
      return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + '. ' +
        (need > 1 ? 'None of you here is one.' : 'You are not one.'));
    }
    return { why: '', faction: faction };
  }

  // ------------------------------------------------------- while it is held --
  function held(place) { return !place.rule.chest && !!property().holderOf(place.key); }
  /* Whether this is a room of a place somebody holds. */
  function heldRoom(room) { const p = placeOf(room); return !!p && held(p); }

  /* What fights there and is this block's to switch off: outdoors, and in the rooms with no tier. */
  function eachHere(place, fn) {
    if (!groups) { buildGroups(); }
    groups.filter(function (x) { return x.own && x.place === place; })[0].rows.forEach(function (row) {
      const id = loot().tierOf(row[2]) ? 0 : mp.getIdFromDesc(row[0]);
      if (id) { fn(id, row); }
    });
  }
  function quiet(place) {
    eachHere(place, function (id) {
      if (mp.get(id, MARK)) { return; }
      mp.set(id, MARK, { off: mp.get(id, 'isDisabled') === true });
      mp.set(id, 'isDisabled', true);
    });
  }
  function wake(place) {
    eachHere(place, function (id, row) {
      const mark = mp.get(id, MARK);
      if (!mark) { return; }
      if (mp.get(id, 'isDead') === true) {
        mp.set(id, 'isDead', false);
        mp.set(id, 'locationalData', { cellOrWorldDesc: row[2], pos: row[3].slice(), rot: [0, 0, 0] });
      }
      mp.set(id, 'isDisabled', mark.off === true);
      mp.set(id, MARK, null);
    });
  }
  /* The place was claimed, or a chest of a place where only a chest is: it is cleared anew before the next claim. */
  function claimed(place) {
    delete state[place.slug];
    save();
    if (place.rule.chest) { return; }
    quiet(place);
    g.__thornswoodDungeonRest.held(place.key);
  }
  /* The claim on this building ended (the property block's claimEnded). */
  function ended(building) {
    const place = placeOf(building);
    if (place) { wake(place); }
  }
  /* At a server start: what a claim switched off is off, and what no claim holds is not. */
  function settle() {
    PLACES.forEach(function (p) { if (held(p)) { quiet(p); } else if (!p.rule.chest) { wake(p); } });
  }

  g.__thornswoodDungeonClaims = {
    PLACES: PLACES, placeOf: placeOf, wholeOf: wholeOf, isCamp: isCamp, isHome: isHome, groundAt: groundAt, homeAt: homeAt,
    whyNot: whyNot, doorLine: doorLine, mayClaim: mayClaim, claimed: claimed, ended: ended, settle: settle,
    heldRoom: heldRoom, onDeath: onDeath, state: function () { return state; }
  };
})();
// ==== end thornswood dungeon claims ====
