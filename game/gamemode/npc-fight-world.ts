// ==== thornswood npc fight world ====
/*
  WHAT AN ENEMY'S FIGHT ASKS THE REST OF THE SERVER (#10552, #10553).

  npc-server-runtime.ts decides what an enemy does; it knows the floor, the
  doors and who stands where, and nothing else of the world. This block has
  the rest, and npc-server-startup.ts hands it over as the runtime's options:

    stealth   whether somebody is crouched, what their points in Sneak leave
              of an enemy's sight and hearing then, and the light they are in
    gone      a bandit that ran and got away is taken out of the world
    raise     one of a boss's dead stands up again
    party     whether two people are in one party (social.ts)
    throwDown, bossToo, casting, heldBy, heldFrom, unseen, sight
              the combat, omen and magic blocks' answers, where they are
              loaded

  LIGHT (Patrick, 27 Dec 2026, "real sight and hearing": walls, light, which
  way it faces, crouching and points in Sneak). It is a share of the distance
  an enemy sees: 1 in daylight and in a lit room, NIGHT out of doors at night
  (the same hours the cold goes by, needs.ts) and down to DARK in a room
  with next to no light of its own. A room's light is its record's ambient
  colour (XCLL), or its lighting template's where the record says it takes
  that one. LIT_FROM and LIT_TO are where the light starts and stops counting:
  half of Skyrim's 590 rooms measure 47 or more, and a cave 23 to 36. The
  lamps standing in a room are not counted, but for one thing:
  a place whose lamps are all out (dungeon-omens.ts) is dark. Somebody who
  carries a torch is in full light wherever they are.

  ONE THAT GOT AWAY (Patrick, 27 Dec 2026: "One that got away counts as
  beaten for the dungeon") is switched off and then dies, with nobody as its
  killer: it goes through the same mp.onDeath as any other, so the dungeon and
  the Legend count it and it comes back by its own time. Nobody is paid for
  it and nobody can search it, because it is not there. GONE marks it, and
  stood() below switches it on again as it comes back (mp.onRespawn).

  ONE THAT A BOSS RAISES stands up where it fell, at half its health, through
  the same mp.onRespawn; that asks isRaising() first, because a dungeon keeps
  its dead down. What was found on its body is not rolled again: the loot
  record stays, emptied or not, for when it falls again.
*/
(function () {
  'use strict';
  var g = globalThis;
  var GONE = 'private.thornswoodNpcGone';
  var NIGHT = 0.6, DARK = 0.5, LIT_FROM = 10, LIT_TO = 45;
  // XCLL: where the inherit flags are, and the one for the ambient colour.
  var INHERITS_AT = 88, INHERITS_AMBIENT = 1;
  var roomLight = {}, torches = {}, raising = 0;

  function recordOf(id) {
    var found = id ? mp.lookupEspmRecordById(id) : null;
    return found && found.record ? found : null;
  }
  function fieldOf(found, type) {
    var field = (found.record.fields || []).filter(function (f) { return f.type === type; })[0];
    return field ? Buffer.from(field.data) : null;
  }
  // How bright a colour is to the eye, 0 to 255.
  function brightness(b) { return 0.3 * b[0] + 0.59 * b[1] + 0.11 * b[2]; }
  function lightOfRoom(cell) {
    if (Object.prototype.hasOwnProperty.call(roomLight, cell)) { return roomLight[cell]; }
    var found = recordOf(mp.getIdFromDesc(cell)), own = found && fieldOf(found, 'XCLL'), light = 1;
    if (found) {
      var from = own, template = fieldOf(found, 'LTMP');
      var inherits = !own || own.length >= INHERITS_AT + 4 && (own.readUInt32LE(INHERITS_AT) & INHERITS_AMBIENT);
      if (inherits && template && template.length >= 4 && template.readUInt32LE(0)) {
        var other = recordOf(found.toGlobalRecordId(template.readUInt32LE(0)));
        from = other && fieldOf(other, 'DATA') || own;
      }
      if (from && from.length >= 3) {
        light = Math.max(DARK, Math.min(1, DARK + (1 - DARK) * (brightness(from) - LIT_FROM) / (LIT_TO - LIT_FROM)));
      }
    }
    roomLight[cell] = light;
    return light;
  }
  function night(now) {
    var hour = (now % 86400000) / 3600000, weather = g.__thornswoodNeeds.NEEDS.weather;
    return hour < weather.nightUntil || hour >= weather.nightFrom;
  }
  function isTorch(baseId) {
    if (!Object.prototype.hasOwnProperty.call(torches, baseId)) {
      var found = recordOf(baseId);
      torches[baseId] = !!found && found.record.type === 'LIGH';
    }
    return torches[baseId];
  }
  function carriesTorch(id) {
    var worn = mp.get(id, 'equipment');
    return ((worn && worn.inv && worn.inv.entries) || []).some(function (e) {
      return (e.worn || e.wornLeft) && isTorch(e.baseId);
    });
  }
  function lightOn(id, now) {
    var cell = String(mp.get(id, 'worldOrCellDesc') || ''), omens = g.__thornswoodDungeonOmens;
    var light = WORLDSPACES.has(cell) ? night(now) ? NIGHT : 1 : omens && omens.isDark(cell) ? DARK : lightOfRoom(cell);
    return light < 1 && carriesTorch(id) ? 1 : light;
  }
  // Points in Sneak: 5 in 100 less a point (progression.ts). quiet: Light Step,
  // Sneak filled, whose steps nobody hears while they crouch (#9823).
  function stealthOf(id) {
    var crouched = mp.callPapyrusFunction('method', 'Actor', 'IsSneaking', { type: 'form', desc: mp.getDescFromId(id) }, []) === true;
    var adds = crouched && mp.get(id, 'valueAdds') || {}, perks = g.__thornswoodPerks;
    return { crouched: crouched, quiet: crouched && !!perks && perks.holds(id, 'lightstep') === true,
              ease: Math.max(0.25, 1 - (Number(adds.SneakMod) || 0) / 100), light: lightOn(id, Date.now()) };
  }

  function gone(id) {
    mp.set(id, GONE, true);
    mp.set(id, 'isDisabled', true);
    mp.set(id, 'isDead', true);
    // The last of a place with a claim rule may have run: it is cleared all the same (#9586).
    var claims = g.__thornswoodDungeonClaims;
    if (claims) { claims.onDeath(id); }
  }
  function isGone(id) { return mp.get(id, GONE) === true; }
  // Called as an NPC comes back to life, before anything else of it.
  function stood(id) {
    if (!isGone(id)) { return; }
    mp.set(id, GONE, null);
    mp.set(id, 'isDisabled', false);
  }
  function raise(id) {
    raising = id;
    try { mp.set(id, 'isDead', false); } finally { raising = 0; }
    if (mp.get(id, 'isDead') !== false) { return false; }
    var had = mp.get(id, 'percentages') || {};
    mp.set(id, 'percentages', { health: 0.5, magicka: had.magicka === undefined ? 1 : had.magicka, stamina: had.stamina === undefined ? 1 : had.stamina });
    return true;
  }

  function magic() { return g.__thornswoodNpcMagic || null; }
  g.__thornswoodNpcFight = {
    GONE: GONE, isGone: isGone, stood: stood, isRaising: function (id) { return raising === id; }, lightOfRoom: lightOfRoom,
    options: {
      stealth: stealthOf, gone: gone, raise: raise,
      party: function (one, other) {
        var social = g.__thornswoodSocial, theirs = social ? social.profileOf(other) : 0;
        var p = theirs ? social.partyOf(social.profileOf(one)) : null;
        return !!p && p.members.indexOf(theirs) !== -1;
      },
      throwDown: function (id, by) { var b = g.__thornswoodBlows; return !!b && b.throwDown(id, by) === true; },
      bossToo: function (id) { var o = g.__thornswoodDungeonOmens; return !!o && !!o.bossOf(id); },
      casting: {
        rangeOf: function (id) { var m = magic(); return m ? m.rangeOf(id) : 0; },
        act: function (id, target, info) { var m = magic(); return m ? m.act(id, target, info) : 0; }
      },
      heldBy: function (id) { var m = magic(); return m ? m.heldBy(id) : ''; },
      heldFrom: function (id) { var m = magic(); return m ? m.heldFrom(id) : 0; },
      unseen: function (id) { var m = magic(); return !!m && m.unseen(id) === true; },
      sight: function (id) { var m = magic(); return m ? m.sight(id) : 1; }
    }
  };
  // The combat blocks say here which blow of a person's was a Bulwark's.
  g.__thornswoodNpcHold = {
    hit: function (npcId, personId) { var r = g.__thornswoodNpcRuntime; return !!r && r.hold(npcId, personId); }
  };
})();
// ==== end thornswood npc fight world ====
