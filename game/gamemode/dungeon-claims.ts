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
  second clear. The second ones of an omen (dungeon-omens.ts) fall too. A
  clear counts for a rule at that tier or a lower one. Once
  the place has been claimed the count starts again, so a claim that ends
  leaves a place to be cleared anew. An outdoor camp with tiers (#9587,
  dungeon-camps.ts) is cleared by the enemies of the tier it runs at.

  WHO CLAIMS. A rule with a number of people is a party's: its leader claims,
  with that many of the party close by. One a party of a faction or its Leader
  claims is held for the faction, as a faction's base is (property.ts, A
  FACTION'S BASE). Any other is the one property its holder claims of their own.

  A FACTION A PARTY FOUNDED (founding.ts, #10471) counts by its kind: a bandit
  gang where the rule says Bandits, a Daedric cult where it says Daedric Cults,
  any of them where any faction may. Everybody counted is of the same one, and
  it is held under that one's key ("book:" and its id). Patrick, 27 December
  2026: a bandit camp nobody holds is theirs once it is cleared and claimed;
  any other place, and any place somebody holds, is theirs once staff approve
  the request their claim sends.

  TAKING A HELD PLACE (TAKING, below) is how such a request comes about: they
  stand in it with as many as its rule asks for and none of its holders, claim
  it, and keep it for thirty minutes. The holders are told at once.

  A PLACE IS ONE CLAIM, whatever number of rooms it has: the register keys it
  by the first of its rooms, and property.ts reads every other room and every
  door of it as that one (wholeOf). A camp outdoors has no door, so it is
  claimed at a chest standing there and keyed "camp:" and its name. At
  Blizzard Rest only the chest is claimed, as storage, and the giants stay.

  WHILE IT IS HELD nothing fights there: what the population keeps outdoors
  there, or in a room with no tier, is switched off here with a private mark,
  and comes back when the claim ends. The rooms with a tier, and the outdoor
  camps with tiers, are the dungeon rest's (dungeon-rest.ts), which asks
  heldRoom.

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
  function camps() { return g.__thornswoodDungeonCamps; }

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

  /* The place that is this outdoor camp with tiers, by the room the dungeon blocks know the camp by, or null. */
  function placeOfCamp(room) {
    const id = camps() ? camps().idOf(room) : '';
    return id && PLACES.find(function (p) { return p.rule.camp === id; }) || null;
  }
  /* The place this room, or this claim, is of, or null. */
  function placeOf(room) { return BY_ROOM[lower(room)] || placeOfCamp(room); }
  /* The one building a claim on this room is kept under: the place's, or the room itself. */
  function wholeOf(building) { const p = placeOf(building); return p ? p.key : building; }
  function isCamp(building) { const p = placeOf(building); return !!p && !p.rooms.length; }
  function onGround(place, world, pos) {
    const a = place.rule.area;
    return !!a && !!pos && a.world === world && Math.hypot(pos[0] - a.at[0], pos[1] - a.at[1]) <= a.reach;
  }
  /* The place whose ground outdoors this spot is on, or null. */
  function groundAt(world, pos) { return PLACES.find(function (p) { return onGround(p, world, pos); }) || null; }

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
    groups.forEach(function (group) {
      if (group.place.rule.camp) { return; }
      group.rows.forEach(function (r) { byRef[lower(r[0])] = group; });
    });
  }
  /* What this one falls with: its camp's enemies at the tier the camp runs at, or its group of the place. */
  function groupOf(actorId, ref) {
    const camp = camps().roomOfActor(actorId), place = camp ? placeOfCamp(camp) : null;
    if (!camp) { return byRef[ref]; }
    return place && { place: place, tier: camps().tier(camp), rows: camps().fighters(camp).map(function (f) { return [f.ref]; }) };
  }
  /* Something of a room nobody has gone into yet: the server has not stood it up, so it has not fallen. */
  function read(id, key) { try { return mp.get(id, key); } catch (e) { return false; } }
  /* A death, or one that ran from its fight for good. The last of a place's to fall is a clear. */
  function onDeath(actorId) {
    if (!ok) { return; }
    if (!groups) { buildGroups(); }
    // The second one an omen brought (dungeon-omens.ts) is of its room's tier.
    const omens = g.__thornswoodDungeonOmens, second = omens.roomOf(actorId);
    const ref = lower(mp.getDescFromId(actorId)), group = second ? groups.find(function (x) { return x.rows.some(function (r) { return lower(r[2]) === second; }); }) : groupOf(actorId, ref);
    if (!group || !group.place.rule.clear || held(group.place)) { return; }
    const mine = state[group.place.slug] || (state[group.place.slug] = { times: 0, open: 0, down: {} });
    const down = mine.down[group.tier] || (mine.down[group.tier] = []);
    if (!second && down.indexOf(ref) < 0) { down.push(ref); }
    const rooms = {};
    group.rows.forEach(function (r) { rooms[lower(r[2])] = true; });
    const up = group.rows.some(function (r) {
      const id = mp.getIdFromDesc(r[0]);
      if (!id || id === actorId || read(id, 'isDisabled') === true) { return false; }
      return read(id, 'isDead') !== true || down.indexOf(lower(r[0])) < 0;
    }) || omens.standing(rooms, actorId);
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
  // What a rule calls the factions that count by their kind.
  const BY_KIND = { 'Bandits': 'one bandit gang', 'Daedric Cults': 'one Daedric cult' };
  function theFaction(name) { return BY_KIND[name] || property().factionName(name); }
  function who(place) {
    const rule = place.rule, expert = rule.expert ? 'an ' + TRADES[rule.expert] : '';
    const whose = rule.factions === 'any' ? ' of one faction' : rule.factions ? ' of ' + rule.factions.map(theFaction).join(' or ') : '';
    if (rule.leader) { return 'a Leader' + whose; }
    if (rule.people) { return 'the leader of a party of ' + rule.people + ' or more' + whose + (expert ? ', one of them ' + expert + ',' : ''); }
    return expert || (rule.factions && BY_KIND[rule.factions[0]] ? 'anybody in ' + BY_KIND[rule.factions[0]].replace('one ', 'a ') : 'anybody' + whose);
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
    const chest = place.rule.chest ? 'A chest at ' + place.name : place.name;
    return whyNot(place) || chest + ' may be claimed now by ' + who(place).replace(/,$/, '') + ', with the lock key at ' +
      (place.rule.chest ? 'the chest.' : place.rooms.length ? 'its door.' : 'a chest there.');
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
  /* Whether the place is held for a faction, or is the one property of whoever claims it. */
  function forFaction(rule) { return !!rule.factions && ((rule.people || 1) > 1 || !!rule.leader); }
  /* The faction of this person's that a party founded, where the rule counts it: { key, as, name }, or null. */
  function foundedFor(rule, profileId) {
    const theirs = rule.factions && g.__thornswoodBooks ? g.__thornswoodBooks.foundedOf(profileId) : null;
    return theirs && (rule.factions === 'any' || rule.factions.indexOf(theirs.as) >= 0) ? theirs : null;
  }
  /*
    Whether this person may claim the place now: { why, faction, staff }. why
    is '' when they may, faction the one it is held for, if any, and staff
    whether staff approve it first.
  */
  function mayClaim(place, actorId, profileId) {
    const shut = whyNot(place);
    if (shut) { return { why: shut, faction: '', staff: false }; }
    const may = mayStand(place, actorId, profileId), founded = foundedFor(place.rule, profileId);
    may.staff = !may.why && !!founded && founded.key === may.faction && (place.rule.factions === 'any' || place.rule.factions.indexOf('Bandits') < 0);
    return may;
  }
  /* The part of the rule about who stands there: { why, faction }. */
  function mayStand(place, actorId, profileId) {
    const rule = place.rule, need = rule.people || 1, P = property();
    const refuse = function (why) { return { why: why, faction: '' }; };
    let here = standingBy(actorId, profileId), faction = '';
    if (need > 1) {
      const party = g.__thornswoodSocial.partyOf(profileId);
      if (!party || Number(party.leader) !== profileId) {
        return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + ', and you lead no party.');
      }
    }
    if (rule.factions) {
      const founded = foundedFor(rule, profileId);
      const names = (rule.factions === 'any' ? g.__thornswoodFactionsOf(profileId) : rule.factions).concat(founded ? founded.key : []);
      const theirs = names.filter(function (f) { return P.factionMember(profileId, f) && (!rule.leader || P.leadsFaction(profileId, f)); });
      if (!theirs.length) {
        return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + ', and you are ' +
          (rule.leader ? 'no Leader of theirs.' : rule.factions === 'any' ? 'of no faction.' : need > 1 ? 'not of one.' : 'in none.'));
      }
      const withThem = function (f) { return here.filter(function (p) { return P.factionMember(p.pid, f); }); };
      faction = theirs.sort(function (a, b) { return withThem(b).length - withThem(a).length; })[0];
      here = withThem(faction);
    }
    if (here.length < need) {
      return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + '. ' +
        (here.length === 1 ? 'Only you are' : here.length + ' of you are') + ' here' + (faction ? ' from ' + P.factionName(faction, profileId) : '') + '.');
    }
    if (rule.expert && !here.some(function (p) { return isExpert(p.id, rule.expert); })) {
      return refuse(place.name + ' is claimed by ' + who(place).replace(/,$/, '') + '. ' +
        (need > 1 ? 'None of you here is one.' : 'You are not one.'));
    }
    return { why: '', faction: forFaction(rule) ? faction : '' };
  }

  // ------------------------------------------------------------- taking it --
  /*
    TAKING A PLACE SOMEBODY HOLDS (page cards, 27 December 2026). One row a
    place, in memory only: a restart leaves nobody standing there. A place one
    person claims alone is that person's own property, and nobody takes it.

    It is over when fewer of them are in it, alive, than its rule asks for,
    or when whoever held it does no more. While one of its holders is in it
    alive the thirty minutes stand still. Once they are kept, the request goes
    to staff, and the place is its holders' until staff say yes.
  */
  const TAKE_MS = 30 * 60000, TAKE_TICK_MS = 5000;
  let taking = {};
  function minutes(ms) { const n = Math.ceil(ms / 60000); return n + (n === 1 ? ' minute' : ' minutes'); }
  /* In one of its rooms, or on its ground outdoors. */
  function standsIn(place, id) {
    const cell = mp.get(id, 'worldOrCellDesc');
    return place.rooms.some(function (r) { return lower(r) === lower(cell); }) || onGround(place, cell, mp.get(id, 'pos'));
  }
  function isHolder(claim, pid) { return claim.by === pid || (!!claim.faction && property().factionMember(pid, claim.faction)); }
  function inWorld() {
    return mp.get(0, 'onlinePlayers').map(function (id) { return { id: id, pid: Number(mp.get(id, 'profileId')) }; }).filter(function (p) { return p.pid > 0; });
  }
  function tellAll(people, text) { people.forEach(function (p) { g.__thornswoodToProfile(p.pid, text); }); }
  /* Whether a Claim here would begin to take the place from whoever holds it. */
  function takeable(place, actorId, profileId) {
    const claim = place && forFaction(place.rule) ? property().holderOf(place.key) : null, theirs = claim && foundedFor(place.rule, profileId);
    return !!theirs && !isHolder(claim, profileId) && standsIn(place, actorId);
  }
  /* A Claim at a place somebody holds. What whoever pressed it is told, or '' when it is not theirs to take. */
  function take(place, actorId, profileId) {
    const claim = property().holderOf(place.key), theirs = foundedFor(place.rule, profileId);
    if (!claim || !theirs || !forFaction(place.rule) || isHolder(claim, profileId)) { return ''; }
    const need = place.rule.people || 1;
    if (g.__thornswoodBooks.placeAsked(theirs.key, place.key)) { return 'Your request for ' + place.name + ' is with staff.'; }
    if (taking[place.slug]) {
      return taking[place.slug].faction === theirs.key ? 'You are taking ' + place.name + '. ' + minutes(TAKE_MS - taking[place.slug].kept) + ' left.'
        : 'Somebody else is taking ' + place.name + '.';
    }
    if (!standsIn(place, actorId)) { return place.name + ' is held by ' + property().factionHolder(claim, profileId) + '. Stand in it with ' + need + ' of you and none of them to take it.'; }
    const may = mayStand(place, actorId, profileId), all = inWorld();
    if (may.why) { return may.why; }
    const holders = all.filter(function (p) { return isHolder(claim, p.pid); });
    if (holders.some(function (p) { return !read(p.id, 'isDead') && standsIn(place, p.id); })) { return 'Its holders are in ' + place.name + '.'; }
    taking[place.slug] = { pid: profileId, faction: theirs.key, of: theirs.of, at: claim.at, kept: 0, last: Date.now(), shared: false, met: holders.length };
    tellAll(holders, 'Somebody is taking ' + place.name + ' from you. If they keep it for ' + minutes(TAKE_MS) + ', they ask staff for it.');
    tellAll(all.filter(function (p) { return p.pid !== profileId && property().factionMember(p.pid, theirs.key) && standsIn(place, p.id); }),
      'You are taking ' + place.name + '. Keep ' + need + ' of you in it, and its holders out, for ' + minutes(TAKE_MS) + '.');
    clog(theirs.name, 'began to take', place.name, 'from', claim.name, '(profile ' + claim.by + ')');
    return 'You are taking ' + place.name + '. Keep ' + need + ' of you in it, and its holders out, for ' + minutes(TAKE_MS) + '. Then it goes to staff.';
  }
  function tickTaking(now) {
    PLACES.forEach(function (place) {
      const row = taking[place.slug];
      if (!row) { return; }
      const claim = property().holderOf(place.key), all = inWorld(), need = place.rule.people || 1;
      const theirs = all.filter(function (p) { return property().factionMember(p.pid, row.faction); });
      const holders = claim ? all.filter(function (p) { return isHolder(claim, p.pid); }) : [];
      const here = function (p) { return !read(p.id, 'isDead') && standsIn(place, p.id); };
      const over = function (why, toHolders) {
        delete taking[place.slug];
        tellAll(theirs, why);
        tellAll(holders, toHolders);
        clog('taking', place.name, 'is over:', why);
      };
      if (!claim || claim.at !== row.at) { over('Whoever held ' + place.name + ' does not any more, so there is nobody to take it from.', ''); return; }
      if (theirs.filter(here).length < need) {
        over('Fewer than ' + need + ' of you are in ' + place.name + ', so you are not taking it any more.', 'Nobody is taking ' + place.name + ' from you any more.');
        return;
      }
      const shared = holders.some(here);
      if (!shared && !row.shared) { row.kept += now - row.last; }
      if (shared !== row.shared) {
        tellAll(theirs, shared ? 'One of its holders is in ' + place.name + '. ' + minutes(TAKE_MS - row.kept) + ' left once they are out.'
          : 'Its holders are out of ' + place.name + '. ' + minutes(TAKE_MS - row.kept) + ' left.');
      }
      row.shared = shared;
      row.last = now;
      row.met = Math.max(row.met, holders.length);
      if (row.kept < TAKE_MS) { return; }
      const said = g.__thornswoodBooks.askPlace(row.faction, row.pid, place, claim.at,
        'They kept it for 30 minutes. ' + (row.met ? row.met + ' of its holders ' + (row.met === 1 ? 'was' : 'were') + ' in the world.' : 'None of its holders was in the world.'));
      over('You kept ' + place.name + ' for 30 minutes. ' + said, place.name + ' was kept from you for 30 minutes, and staff are asked for it. It is yours until they answer.');
    });
  }
  if (g.__thornswoodTakingTimer) { clearInterval(g.__thornswoodTakingTimer); }
  g.__thornswoodTakingTimer = setInterval(function () { tickTaking(Date.now()); }, TAKE_TICK_MS);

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
    if (!place.rule.camp) { return; }
    const camp = camps().roomNamed(place.rule.camp);
    g.__thornswoodDungeonRest.held(camp);
    camps().unlock(camp);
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
    PLACES: PLACES, placeOf: placeOf, wholeOf: wholeOf, isCamp: isCamp, groundAt: groundAt,
    whyNot: whyNot, doorLine: doorLine, mayClaim: mayClaim, take: take, takeable: takeable, claimed: claimed, ended: ended, settle: settle,
    heldRoom: heldRoom, onDeath: onDeath, state: function () { return state; }
  };
})();
// ==== end thornswood dungeon claims ====
