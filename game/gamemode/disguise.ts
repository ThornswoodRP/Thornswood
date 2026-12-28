// ==== thornswood disguise ====
/*
  ALTER BODY IS A DISGUISE FOR 30 MINUTES (#10549).

  Odin's Alter Body opens the game's own menu for changing a face
  (ODN_AlterAppearance_Script, Game.ShowLimitedRaceMenu; the server runs a
  spell's script since #9672). The engine takes whatever face that menu
  closes on for the character's own, for good, and friends went on reading
  the name over it. So the spell was a free new face, and no disguise.

  Patrick, 27 Dec 2026, page answer A: Alter Body is a disguise for 30
  minutes and friends see a stranger. Staff can still see who it is.

  THE CAST (cast below, from mp.onSpellCast, before the menu opens) notes that
  the next face this character's menu closes on is a disguise. THE FACE
  (chosen, from mp.onUpdateAppearanceAttempt) then goes on them, and the one
  they had is kept on the character, with the time it comes back. The menu the
  spell opens changes no race, sex or name, so those three are held to their
  own whatever a client sends. A face closed on unchanged is no disguise.

  CAST AGAIN while one is worn, and the next face starts another 30 minutes;
  the face kept is still their own.

  IT ENDS when the 30 minutes are up, on the real clock: a relog or a server
  restart inside them keeps it, and one after them gives the own face back at
  arrival. Only the look is put back: a name staff changed meanwhile stays.

  FRIENDS SEE A STRANGER: social.ts asks worn() wherever a friend's name would
  be told, and the engine's set of known names leaves them out, so the name
  over the head, the look prompt, the party and the chat all say Stranger.
  The friends list still says they are on. STAFF read the saved name, which a
  disguise never changes, and the staff list marks them Disguised.

  The kept face names its race, head parts and head texture by plugin, as the
  engine keeps an appearance (StableIds.cpp in the fork): their numbers move
  when the load order does, and a restart may bring a new one.
*/
(function () {
  'use strict';
  var g = globalThis;
  var SPELL = '163d41:Odin - Skyrim Magic Overhaul.esp';
  var LASTS_MS = 30 * 60 * 1000;
  var PROPERTY = 'thornswoodDisguise';

  try {
    mp.makeProperty(PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  // Who cast it and has not closed the menu yet: actor id -> true.
  var choosing = g.__thornswoodDisguiseChoosing || new Map();
  g.__thornswoodDisguiseChoosing = choosing;
  // Who wears one here now: actor id -> { pid, until }. Read off the character
  // the first time it is seen online, and who has been read is in read.
  var wearing = new Map(), read = new Set();

  function dlog() {
    console.log('[disguise] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function hex(n) { return (Number(n) >>> 0).toString(16); }
  function say(pid, line) { if (g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, line); } }
  function profileOf(actorId) { return Number(mp.get(actorId, 'profileId')) || 0; }

  function byPlugin(id) { return id ? String(mp.getDescFromId(id)) : ''; }
  function byNumber(desc) { return desc ? Number(mp.getIdFromDesc(desc)) || 0 : 0; }

  /** A look as it is kept, and back. The name is not part of it. */
  function kept(look) {
    var out = Object.assign({}, look, {
      raceId: byPlugin(look.raceId), headTextureSetId: byPlugin(look.headTextureSetId),
      headpartIds: (look.headpartIds || []).map(byPlugin)
    });
    delete out.name;
    return out;
  }
  function given(look) {
    return Object.assign({}, look, {
      raceId: byNumber(look.raceId), headTextureSetId: byNumber(look.headTextureSetId),
      // A head part whose plugin left the load order is gone from every face.
      headpartIds: look.headpartIds.map(function (d) {
        try { return byNumber(d); } catch (e) { dlog('the head part', d, 'is in no loaded plugin:', e && e.message); return 0; }
      }).filter(Boolean)
    });
  }

  function sameLook(a, b) {
    return JSON.stringify(Object.assign({}, a, { name: '' })) === JSON.stringify(Object.assign({}, b, { name: '' }));
  }

  /** Every accepted cast, from mp.onSpellCast, before the spell's script runs. */
  function cast(casterId, spellId) {
    if (Number(spellId) !== Number(idOf(SPELL))) { return; }
    var look = mp.get(casterId, 'appearance');
    if (!look) { return; }
    choosing.set(casterId, look);
  }

  /** A menu closed on this face and the engine stored it: a disguise, when the spell opened it. */
  function chosen(actorId, face) {
    var before = choosing.get(actorId);
    if (!before) { return; }
    choosing.delete(actorId);
    if (sameLook(before, face)) { return; }
    var pid = profileOf(actorId);
    var held = mp.get(actorId, PROPERTY);
    var until = Date.now() + LASTS_MS;
    // Kept before the disguise is all there is to read.
    mp.set(actorId, PROPERTY, { own: held ? held.own : kept(before), until: until });
    mp.set(actorId, 'appearance', Object.assign({}, face, {
      raceId: before.raceId, isFemale: before.isFemale, name: before.name
    }));
    wearing.set(actorId, { pid: pid, until: until });
    tellNames();
    dlog(auditPerson(actorId), 'put on a disguise until', new Date(until).toISOString());
    say(pid, 'You wear another face for 30 minutes. Your friends see a stranger.');
  }

  function end(actorId, held) {
    var now = mp.get(actorId, 'appearance') || {};
    var own = Object.assign(given(held.own), { name: now.name });
    mp.set(actorId, 'appearance', own);
    mp.set(actorId, PROPERTY, null);
    // Cast again and still in the menu: the next face goes over their own.
    if (choosing.has(actorId)) { choosing.set(actorId, own); }
    wearing.delete(actorId);
    tellNames();
    dlog(auditPerson(actorId), 'has their own face back');
    say(profileOf(actorId), 'The disguise fades and your own face is back.');
  }

  function tellNames() {
    var social = g.__thornswoodSocial;
    if (social && social.knownPass) { social.knownPass(); }
  }

  /** Reads one character's disguise as it comes online, and ends one that ran out. */
  function look(actorId) {
    read.add(actorId);
    var held = mp.get(actorId, PROPERTY);
    if (!held) { return; }
    if (Date.now() >= held.until) { end(actorId, held); return; }
    wearing.set(actorId, { pid: profileOf(actorId), until: held.until });
  }

  /** Whether the character this profile plays now wears a disguise. */
  function worn(pid) {
    var found = false;
    wearing.forEach(function (w) { if (w.pid === Number(pid)) { found = true; } });
    return found;
  }

  /** Once a second: who came online is read, whose time is up gets their face back. */
  function sweep() {
    var online = mp.get(0, 'onlinePlayers') || [];
    Array.from(read).forEach(function (id) {
      if (online.indexOf(id) < 0) { read.delete(id); wearing.delete(id); choosing.delete(id); }
    });
    online.forEach(function (id) {
      var w = wearing.get(id);
      if (read.has(id) && !(w && Date.now() >= w.until)) { return; }
      try { look(id); }
      catch (e) {
        // Said once: it is read again when they next come online.
        wearing.delete(id);
        dlog('the disguise of', hex(id), 'could not be read or ended:', e && e.message ? e.message : e);
      }
    });
  }

  if (g.__thornswoodDisguiseSweep) { clearInterval(g.__thornswoodDisguiseSweep); }
  g.__thornswoodDisguiseSweep = setInterval(guard('disguise sweep', sweep), 1000);

  g.__thornswoodDisguise = { SPELL: SPELL, LASTS_MS: LASTS_MS, PROPERTY: PROPERTY,
    cast: cast, chosen: chosen, look: look, worn: worn, sweep: sweep };
})();
// ==== end thornswood disguise ====
