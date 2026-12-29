// ==== thornswood lich ====
/*
  SOMEBODY WHO TOOK A DAEDRIC PRINCE'S OFFER AND RULES A FALLEN CITY (#10494).

  The Storyteller's second ending of the Cleansing of Falkreath: one person
  takes Peryite's offer, becomes a Lich, and holds the town. Patrick, 27
  December 2026: yes, until somebody beats them. Two world events of
  game/data/world-events.json are in it, and code names neither: the one whose
  story makes the offer (event-stories.json, the rules below), and the one its
  ending begins, which has a lich of its own:

    tells    the word that says the Lich is beaten, which ends that event
    words    what they are told as they become one
    spells   what they can cast while they are one, by spell
    adds     what it adds to them, by actor value
    skin     the colour their skin turns

  THE OFFER, asked twice, and staff say yes too:
    offer-ask    nobody has asked to take it yet: the press asks staff
    offer-wait   they have asked, and staff have not answered
    offer-take   staff said yes to them: the press takes it, and only then are
                 they the Lich
    offer-taken  somebody else has asked, or staff said no to this person
  Staff answer on Staff, World, World events, whoever may end a character for
  good (event-crash-prayer.ts, mayGive). An ask is for one run of the event.

  WHILE THE EVENT WITH THE LICH IS ON
    - they are undead (the engine's setRisen, as in risen.ts): the dead and
      their blows do not hurt each other, healing burns them, and what is holy
      burns them too, but does not end them;
    - the event's own leave them and their party be (npc-server-runtime.ts),
      and the ground there does not make either sick (plague.ts);
    - spells, adds and skin are theirs. What they looked like is kept in the
      book, and is theirs again after.

  BEATEN is killed by another person, wherever it is. They are alive again, as
  they were, and wake where anybody would; the event ends, and the town is free.
  Any other death is an ordinary one. Staff switching the event off is the end
  of it too.

  private/event-lich.json is the book: asked, answered and who the Lich is.
*/
(function thornswoodLich() {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path');
  var FILE = 'event-lich.json';
  var rules = g.__thornswoodEventRules || (g.__thornswoodEventRules = {});

  function llog() { log.apply(null, ['lich:'].concat([].slice.call(arguments))); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function file() { var cfg = mp.getServerSettings(); return path.join(cfg && cfg.privDir ? String(cfg.privDir) : 'private', FILE); }
  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function nameOf(actorId) { try { var a = mp.get(actorId, 'appearance'); return String(a && a.name || '').slice(0, 60); } catch (e) { return ''; } }
  function tell(pid, line) { var t = g.__thornswoodToProfile; if (t && pid > 0) t(pid, line); }
  function events() { return g.__thornswoodWorldEvents; }

  // { version: 1, asked: null or { event, run, pid, who, at, answer: '', 'yes' or 'no' },
  //   lich: null or { pid, who, at, skin } }
  function readBook() {
    var raw;
    try { raw = fs.readFileSync(file(), 'utf8'); }
    catch (e) { if (e && e.code === 'ENOENT') return { version: 1, asked: null, lich: null }; throw e; }
    var doc = JSON.parse(String(raw).replace(/^\uFEFF/, '')), a = doc && doc.asked, l = doc && doc.lich;
    if (!doc || doc.version !== 1 || a !== null && !(a && a.pid > 0 && a.at > 0 && typeof a.event === 'string' && typeof a.run === 'string' && typeof a.who === 'string' && ['', 'yes', 'no'].indexOf(a.answer) >= 0) ||
        l !== null && !(l && l.pid > 0 && l.at > 0 && typeof l.who === 'string' && (l.skin === null || Number.isInteger(l.skin)))) throw new Error('it is not this book');
    return doc;
  }
  var book = null;
  try { book = readBook(); } catch (e) { llog('private/' + FILE, 'would not read, so nobody can take an offer:', String(e && e.message || e)); }
  function save(next) {
    try { fs.mkdirSync(path.dirname(file()), { recursive: true }); mp.writeFileWhole(file(), JSON.stringify(next)); }
    catch (e) { llog('the book could not be written:', String(e && e.message || e)); return false; }
    book = next;
    return true;
  }

  // ---------------------------------------------------------- the offer --
  /* What was asked in this event's run that is on, or null. */
  function asked(event) { var a = book && book.asked, w = events(); return a && w && a.event === event && a.run === w.runOf(event) ? a : null; }
  function dead(actorId) { var r = g.__thornswoodRisen; return !!r && r.risen(actorId); }
  function mine(actorId, event, answer) { var a = asked(event); return !!a && a.pid === profileOf(actorId) && a.answer === answer; }
  rules['offer-ask'] = {
    shows: function (actorId, party, event) { return !!book && !asked(event) && !dead(actorId); },
    done: function (actorId, event) {
      var pid = profileOf(actorId), who = nameOf(actorId);
      if (!save(Object.assign({}, book, { asked: { event: event, run: events().runOf(event), pid: pid, who: who, at: Date.now(), answer: '' } }))) { tell(pid, 'Your ask could not be kept. Tell staff with /helpme.'); return; }
      llog('profile', pid, 'asks to take the offer in', event);
      var may = g.__thornswoodEventPrayer;
      (mp.get(0, 'onlinePlayers') || []).map(profileOf).forEach(function (p) {
        if (p !== pid && may && may.mayGive(p)) { var t = g.__thornswoodToProfile; if (t) t(p, '[Event] ' + who + ' wants to take the offer and become a Lich. Staff, World, World events in the Esc menu has it.', 'staff'); }
      });
    }
  };
  rules['offer-wait'] = { shows: function (actorId, party, event) { return mine(actorId, event, ''); } };
  rules['offer-take'] = {
    shows: function (actorId, party, event) { return mine(actorId, event, 'yes') && !dead(actorId); },
    done: function (actorId) {
      var look = mp.get(actorId, 'appearance');
      save(Object.assign({}, book, { asked: null, lich: { pid: profileOf(actorId), who: nameOf(actorId), at: Date.now(), skin: look && Number.isInteger(look.skinColor) ? look.skinColor : null } }));
    }
  };
  rules['offer-taken'] = { shows: function (actorId, party, event) { var a = asked(event); return !!a && (a.pid !== profileOf(actorId) || a.answer === 'no'); } };

  /* The staff page's row: who asks, or null. */
  function asking() {
    var a = book && book.asked;
    return a && !a.answer && asked(a.event) ? { pid: a.pid, who: a.who, at: a.at, event: a.event } : null;
  }
  /* Staff's answer. Answers a line for them, or null when there is nothing to answer. */
  function answer(pid, yes) {
    var a = asking();
    if (!a || a.pid !== pid || !save(Object.assign({}, book, { asked: Object.assign({}, book.asked, { answer: yes ? 'yes' : 'no' }) }))) return null;
    llog('staff said', yes ? 'yes' : 'no', 'to profile', pid);
    tell(pid, yes ? 'The voice at the shrine answers you. Go back to it, if you still want what it offers.' : 'The voice at the shrine is silent. It does not want you.');
    return a.who + (yes ? ' may take the offer now, at the shrine.' : ' is refused.');
  }

  // ----------------------------------------------------------- the Lich --
  /* The Lich there is now: { pid, who, skin, event, lich }, or null. */
  function now() {
    var w = events(), l = book && book.lich, ev = l && w && w.lichNow ? w.lichNow() : null;
    return ev ? { pid: l.pid, who: l.who, skin: l.skin, event: ev.id, lich: ev.lich } : null;
  }
  function isLich(actorId) { var l = now(); return !!l && profileOf(actorId) === l.pid; }
  /* The event whose dead are with this person: the Lich's own, and whoever is in their party. '' for none. */
  function sideOf(pid) {
    var l = now(), soc = g.__thornswoodSocial;
    if (!l || !(pid > 0)) return '';
    var p = l.pid === pid ? null : soc && soc.partyOf ? soc.partyOf(pid) : null;
    return l.pid === pid || p && p.members.indexOf(l.pid) >= 0 ? l.event : '';
  }
  function adds(actorId) { var l = now(); return l && profileOf(actorId) === l.pid ? l.lich.adds : null; }

  function lichRow() { var w = events(); return w && w.lichRow ? w.lichRow() : null; }
  function paint(actorId, colour) {
    var look = mp.get(actorId, 'appearance');
    if (look && Number.isInteger(colour) && look.skinColor !== colour) mp.set(actorId, 'appearance', Object.assign({}, look, { skinColor: colour }));
  }
  /* What a Lich is, put on this person or taken off them. */
  function mark(actorId, on, skin) {
    var row = lichRow(), P = g.__thornswoodProgression, C = g.__thornswoodCharacter;
    if (!row) return;
    mp.setRisen(actorId, on);
    paint(actorId, on ? row.lich.skin : skin);
    var known = C && C.stateOf ? C.stateOf(actorId) : null;
    row.lich.spells.forEach(function (name) {
      if (on || !(known && P.knowsSpell(known, name))) spellOn(actorId, P.SPELL_IDS[name], on);
    });
    var hurt = g.__thornswoodHurt, needs = g.__thornswoodNeeds;
    if (hurt && hurt.careChanged) hurt.careChanged(actorId);
    if (needs && needs.refreshEffects) needs.refreshEffects(actorId);
  }
  /* From world-events.ts, as the event with a lich is switched on. */
  function crowned() {
    var l = now();
    if (!l) return;
    llog('profile', l.pid, 'is the Lich of', l.event);
    (mp.getActorsByProfileId(l.pid) || []).forEach(function (id) { mark(id, true); });
    l.lich.words.forEach(function (line) { tell(l.pid, line); });
  }
  /* From world-events.ts, as it is switched off: whoever it was is alive again, as they were. */
  function over() {
    var l = book && book.lich;
    if (!l) return;
    (mp.getActorsByProfileId(l.pid) || []).forEach(function (id) { mark(id, false, l.skin); });
    if (save(Object.assign({}, book, { lich: null }))) llog('profile', l.pid, 'is alive again');
  }
  /* From mp.onDeath, for a person: the Lich killed by somebody is beaten. */
  function died(actorId, killerId) {
    var l = now();
    if (!l || profileOf(actorId) !== l.pid) return;
    var by = killerId && killerId !== actorId ? profileOf(killerId) : 0;
    if (!(by > 0)) return;
    llog('profile', l.pid, 'is beaten by profile', by);
    // Alive again before where they wake is settled, so what stands them up does not burn them.
    over();
    events().tell(l.event, [l.lich.tells], killerId);
  }

  /* A deleted character leaves the book, and a deleted Lich leaves the throne (release-of-deleted-characters.ts). */
  function release(who) {
    var c = { rows: 0 };
    if (!book) return { counts: c, saved: false };
    var next = Object.assign({}, book), l = now();
    ['asked', 'lich'].forEach(function (k) { if (next[k] && who.profile(next[k].pid)) { next[k] = null; c.rows++; } });
    var saved = !c.rows || save(next);
    if (saved && l && !next.lich) events().tell(l.event, [l.lich.tells], 0);
    return { counts: c, saved: saved };
  }

  g.__thornswoodLich = { asking: asking, answer: answer, now: now, isLich: isLich, sideOf: sideOf, adds: adds, crowned: crowned, over: over, died: died,
    /* Whether somebody has taken the offer, which is what the event with a lich waits for. */
    waiting: function () { return !!(book && book.lich); } };
  if (typeof g.__thornswoodRelease === 'function') g.__thornswoodRelease('event lich', release);
})();
// ==== end thornswood lich ====
