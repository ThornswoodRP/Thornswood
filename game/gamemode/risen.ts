// ==== thornswood risen ====
/*
  THOSE WHO ROSE (#10494).

  The Storyteller's Falkreath: whoever dies in it rises as one of the dead
  until the fight is over, and then they are dead for good. A world event says
  so with forGood.ends "over" and forGood.rise (game/data/world-events.json),
  and event-for-good.ts keeps who has fallen in its book. This block is what
  somebody who rose can and cannot do. It keeps nothing of its own: they have
  risen while they are on that book and the event is on.

  RISE is
    room    the room its leader is in, and where they rise
    stand   the spot and the turn there. Whoever falls in the room rises where
            they fell
    leader  the group whose first member is the leader
    exits   the doors that lead out of the room
    words   what they are told

  WHILE THE LEADER STANDS they stay in that room, which is about a bow's shot
  across: its doors do not open for them, and /stuck, a login and staff's
  teleports ask boundTo (banish.ts), which asks here. Once he is down they go
  where they like, and rise where they fall.

  WHAT THEY ARE. The engine's setRisen: undead to every blow and spell of the
  server, harmless to the undead, and hurt by what heals. The event's own side
  leaves them be until they strike one of it (npc-server-runtime.ts). They
  cannot run: no sprint, and SLOW off their speed (injury-and-disease.ts).

  WHAT IS HOLY BURNS. A healing potion takes the health it would have given
  (the engine). A healing spell takes SPELL of it. A shrine of the Divines, or
  a thing of HOLY in hand or worn, ends them there and then, as any second
  death does. A Lich (lich.ts) burns at the same things and does not end: SPELL
  of their health for each.
*/
(function thornswoodRisen() {
  'use strict';
  var g = globalThis;
  var SLOW = -45, SPELL = 0.3;
  // Dawnbreaker.
  var HOLY = ['4e4ee:Skyrim.esm'];

  function rlog() { log.apply(null, ['risen:'].concat([].slice.call(arguments))); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function tell(actorId, line) { var t = g.__thornswoodToProfile, pid = profileOf(actorId); if (t && pid > 0 && line) t(pid, line); }

  /* The event this profile's character has risen in, or null: { id, name, rise, leaderUp }. */
  function eventOf(pid) { var f = g.__thornswoodEventForGood; return f && f.risenIn && pid > 0 ? f.risenIn(pid) : null; }
  function risen(actorId) { return !!eventOf(profileOf(actorId)); }
  function undead(actorId) { return risen(actorId) || !!g.__thornswoodLich && g.__thornswoodLich.isLich(actorId); }

  function arrival(rise) { return { desc: rise.room, pos: rise.stand.pos.slice(), rot: [0, 0, rise.stand.turn] }; }
  /* Where somebody who falls now rises, in the shape resolveArrival answers in. */
  function wakeAt(ev, at) {
    var here = !ev.leaderUp() || at && lower(at.desc) === lower(ev.rise.room), to = here && at ? at : arrival(ev.rise);
    return { destination: ev.name, slot: 'risen', cell: to.desc, desc: to.desc, pos: to.pos.slice(), rot: to.rot.slice(),
             hold: null, crimeFaction: null, reason: 'risen', via: 'event' };
  }
  /* What binds them, in the shape boundTo answers in, or null. */
  function bound(pid) {
    var ev = eventOf(pid);
    if (!ev || !ev.leaderUp()) return null;
    return { name: 'the one who raised you', how: 'risen', arrival: arrival(ev.rise),
             inIt: function (desc) { return lower(desc) === lower(ev.rise.room); },
             refusal: 'That character has risen as one of the dead, and cannot leave the one who raised them.',
             wake: function () { return wakeAt(ev, null); } };
  }
  /* From event-for-good.ts, for every press: the line a door out answers with, or ''. */
  function refuse(actorId, refrId) {
    var ev = eventOf(profileOf(actorId));
    if (!ev || !ev.leaderUp()) return '';
    var desc = lower(mp.getDescFromId(refrId));
    return ev.rise.exits.some(function (d) { return lower(d) === desc; }) ? 'You cannot leave the one who raised you.' : '';
  }

  /*
    THE MARK, set and taken off as they rise, end or are alive again, and read
    back from the book as the gamemode loads: the engine keeps it with the
    character, and the server may have stopped between the two writes.
  */
  function mark(pid) {
    var on = !!eventOf(pid);
    (mp.getActorsByProfileId(pid) || []).forEach(function (id) {
      mp.setRisen(id, on);
      var hurt = g.__thornswoodHurt, needs = g.__thornswoodNeeds;
      if (hurt && hurt.careChanged) hurt.careChanged(id);
      if (needs && needs.refreshEffects) needs.refreshEffects(id);
    });
  }

  // -------------------------------------------------------- what is holy --
  function health(actorId, share) {
    var p = mp.get(actorId, 'percentages');
    if (!p || mp.get(actorId, 'isDead') === true) return;
    mp.set(actorId, 'percentages', { health: Math.max(0, p.health - share), magicka: p.magicka, stamina: p.stamina });
  }
  /* A healing spell of their own or of somebody else's. True when it burnt them. */
  function burnt(actorId) {
    if (!undead(actorId)) return false;
    tell(actorId, 'The spell burns you.');
    // The blow or the cast that brought it is finished first.
    setTimeout(function () { if (undead(actorId)) health(actorId, SPELL); }, 0);
    return true;
  }
  /* Something holy: they are ashes. The line for whoever pressed it, or ''. */
  function ashes(actorId, what) {
    if (!undead(actorId)) return '';
    if (!risen(actorId)) {
      setTimeout(function () { if (undead(actorId)) health(actorId, SPELL); }, 0);
      return what + ' burns you.';
    }
    rlog(Number(actorId).toString(16), 'touched', what);
    setTimeout(function () { if (risen(actorId)) health(actorId, 1); }, 0);
    return what + ' turns you to ashes.';
  }
  /* From mp.onUpdateEquipmentAttempt: what they hold and wear now. */
  function equipped(actorId, equipment) {
    if (!undead(actorId)) return;
    var entries = equipment && equipment.inv && equipment.inv.entries || [];
    var holy = entries.find(function (e) { return e && (e.worn || e.wornLeft) && HOLY.indexOf(mp.getDescFromId(e.baseId)) >= 0; });
    if (holy) tell(actorId, ashes(actorId, 'It is holy, and it'));
  }

  g.__thornswoodRisen = { risen: risen, undead: undead, eventOf: eventOf, wakeAt: wakeAt, bound: bound, refuse: refuse, mark: mark, burnt: burnt, ashes: ashes, equipped: equipped, SLOW: SLOW };
})();
// ==== end thornswood risen ====
