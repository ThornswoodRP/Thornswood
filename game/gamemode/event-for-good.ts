// ==== thornswood event for good ====
/*
  A YES BEFORE A DEATH FOR GOOD, IN A WORLD EVENT (#10494, #9581).

  Patrick, 27 Dec 2026: dying inside one of the designer's two great Legends
  ends the character for good. docs/systems/death.md has the rule above it:
  a character ends only with its owner's yes, asked before, never after. So
  an event of game/data/world-events.json that can end a character says so
  (forGood), and this block asks, remembers the answer and carries it out.
  Code names no event.

  WHERE. forGood.cells are the worldspaces and rooms where a death ends a
  character: a walled city's inside. Without it, it is all of the event's
  ground (its town and its locked buildings).

  THE QUESTION is the dungeon door's panel (game/ui/thornswood-dungeon.js,
  ask), with forGood.words. A press on one of forGood.doors by somebody with
  no yes opens nothing and brings it up; Yes presses the door again for them.
  Whoever gets there another way (they logged in there, the event was
  switched on round them, staff brought them, there are no walls) is asked
  once they stand there. No, and closing the panel, is the same: they stay out,
  or go back to the last place outside that this server saw them, or to
  forGood.outside when it saw none. AN EVENT WITH A QUEST (quest in its row)
  asks only somebody whose party may take it, and its doors open for nobody
  else: whoever else comes near gave no yes, so nothing there can end them.

  A YES IS FOR ONE RUN of the event. It is private/event-yes.json, written
  before anybody is let in, so a restart asks nobody twice, and the next run
  asks everybody again. WHOEVER GAVE NO YES CANNOT END: a death there is an
  ordinary death.

  A DEATH there, by somebody with a yes for this run, is told by mp.onDeath
  (died). forGood.ends says when it ends them:
    "death"   at once;
    "over"    not before the event's own story settles it (settle): until then
              they are fallen, and with forGood.rise they rise where they fell
              or beside whoever raised them (risen.ts says what they are). A
              second death ends them there and then, wherever it is. An event
              switched off with nothing settled ends nobody.

  THE ENDING is staff's /pk, by the event instead of by a person: the site
  keeps it, the character goes to the Soul Cairn, what it carried stays where
  it fell, its home is free, and an admin's /unpk undoes it. This block's book
  (ending) counts as dead for good from the moment it is written (staff.ts,
  pkNow), and holds until the site has it: the site is outside this server
  and can be away. It is told at once, and what it did not take is told again
  each time the door's list arrives from it, which is the site answering.

  WHO ENDED is on the run's row too, with when, and with when they dropped out
  of the game for one who was down and did (droppedAt, from whoever lets that
  death through). endedIn answers it until the next run has its first yes.
*/
(function thornswoodEventForGood() {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path');
  var FILE = 'event-yes.json', TICK_MS = 1000, REACH = 400;
  var NO = 'No, Stay Out', YES = 'Yes, I Accept';

  function elog() { log.apply(null, ['event for good:'].concat([].slice.call(arguments))); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function file() {
    var cfg = mp.getServerSettings();
    return path.join(cfg && cfg.privDir ? String(cfg.privDir) : 'private', FILE);
  }

  // runs: { event: { run, yes: { profile: when }, fallen: { profile: when },
  //                  ended: { profile: { at, droppedAt, who } } } }.
  // ending: { profile: { event, name, who, at } }, until the site has it.
  function readBook() {
    var raw;
    try { raw = fs.readFileSync(file(), 'utf8'); }
    catch (e) { if (e && e.code === 'ENOENT') return { version: 1, runs: {}, ending: {} }; throw e; }
    var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
    var times = function (o) { return !!o && typeof o === 'object' && Object.keys(o).every(function (p) { return Number(p) > 0 && o[p] > 0; }); };
    if (!doc || doc.version !== 1 || !doc.runs || !doc.ending ||
        !Object.keys(doc.runs).every(function (e) { var r = doc.runs[e]; return r && typeof r.run === 'string' && times(r.yes) && times(r.fallen) &&
          !!r.ended && Object.keys(r.ended).every(function (p) { var d = r.ended[p]; return Number(p) > 0 && d && d.at > 0 && d.droppedAt >= 0; }); }) ||
        !Object.keys(doc.ending).every(function (p) { var e = doc.ending[p]; return Number(p) > 0 && e && typeof e.name === 'string' && e.at > 0; })) throw new Error('it is not this book');
    return doc;
  }
  var book = null;
  try { book = readBook(); }
  catch (e) { elog('private/' + FILE, 'would not read, so nobody is asked and nobody ends:', String(e && e.message || e)); }
  function save(next) {
    try {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      mp.writeFileWhole(file(), JSON.stringify(next));
    } catch (e) { elog('the book could not be written:', String(e && e.message || e)); return false; }
    book = next;
    return true;
  }
  function draft() { return JSON.parse(JSON.stringify(book)); }

  // --------------------------------------------------------- the events --
  function events() { var w = g.__thornswoodWorldEvents; return book && w && w.forGoodNow ? w.forGoodNow() : []; }
  function eventAt(cell, pos) { return events().find(function (ev) { return ev.inside(cell, pos); }) || null; }
  function rowOf(ev) { var r = book.runs[ev.id]; return r && r.run === ev.run ? r : null; }
  function saidYes(ev, pid) { var r = rowOf(ev); return !!r && own(r.yes, pid); }
  /* The run's row in a draft: a new run starts with nobody's yes. */
  function rowIn(next, ev) {
    if (!next.runs[ev.id] || next.runs[ev.id].run !== ev.run) next.runs[ev.id] = { run: ev.run, yes: {}, fallen: {}, ended: {} };
    return next.runs[ev.id];
  }

  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }
  function placeOf(actorId) {
    try {
      var desc = String(mp.get(actorId, 'worldOrCellDesc') || ''), pos = mp.get(actorId, 'pos'), rot = mp.get(actorId, 'angle');
      return desc && Array.isArray(pos) && Array.isArray(rot) ? { desc: desc, pos: pos.slice(), rot: rot.slice() } : null;
    } catch (e) { return null; }
  }
  function tell(pid, line) { var t = g.__thornswoodToProfile; if (t) t(pid, line); }

  // ------------------------------------------------------- the question --
  // Person to { event, run, door, desc } while the panel is up, the last
  // place outside each was seen, and the run each was told they have risen in.
  // Kept over a load of the gamemode.
  var kept = g.__thornswoodEventForGoodState || (g.__thornswoodEventForGoodState = { asked: {}, outside: {}, risen: {} });

  function show(actorId, payload) { var d = g.__thornswoodDungeonEntry; if (d && d.show) d.show(actorId, payload); }
  function ask(actorId, ev, door, desc) {
    kept.asked[actorId] = { event: ev.id, run: ev.run, door: door || 0, desc: desc || '' };
    show(actorId, { open: true, name: ev.name, status: 'Death here is for good',
      ask: { words: ev.forGood.words, yes: YES, no: NO, send: '/foreverdeath' } });
    elog(Number(actorId).toString(16), 'is asked about', ev.id, door ? 'at ' + desc : 'where they stand');
  }
  function notYours(ev) {
    return 'Only a party of ' + ev.quest.least + ' or more goes in here, with somebody of the ' + ev.quest.factions.map(function (f) { return f.replace(/^The /, ''); }).join(' or the ') + ' in it.';
  }
  function shut(actorId) { delete kept.asked[actorId]; show(actorId, { open: false }); }

  /*
    From onActivate, for every door press by a person. True refuses the press:
    the door leads into an event that ends characters, and they have not said
    yes to it.
  */
  var opening = 0;
  function pressed(actorId, refrId) {
    if (opening === actorId || !book) return false;
    var on = events();
    if (!on.length) return false;
    var stay = g.__thornswoodRisen ? g.__thornswoodRisen.refuse(actorId, refrId) : '';
    if (stay) { tell(profileOf(actorId), stay); return true; }
    var pid = profileOf(actorId), desc = mp.getDescFromId(refrId);
    if (!(pid > 0)) return false;
    var ev = on.find(function (e) { return (e.forGood.doors || []).some(function (d) { return lower(d) === lower(desc); }); });
    var here = ev && placeOf(actorId);
    if (!ev || saidYes(ev, pid) || here && !ev.quest && ev.inside(here.desc, here.pos)) return false;
    if (!ev.mayTake(pid)) { tell(pid, notYours(ev)); return true; }
    ask(actorId, ev, refrId, desc);
    return true;
  }

  function near(actorId, refrId) {
    var a = placeOf(actorId), b = placeOf(refrId);
    return !!a && !!b && lower(a.desc) === lower(b.desc) && Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]) <= REACH;
  }
  function moveOut(actorId, ev) {
    var to = kept.outside[actorId];
    if (!to) { var o = ev.forGood.outside; to = { desc: o.world, pos: o.pos, rot: [0, 0, o.turn] }; }
    mp.set(actorId, 'locationalData', { cellOrWorldDesc: to.desc, pos: to.pos.slice(), rot: to.rot.slice() });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) stuck.resetTrail(actorId);
  }

  /* /foreverdeath yes and no, the panel's two buttons (Escape is no). Nobody is told to type them. */
  function command(parts, actorId, pid) {
    var what = lower(parts && parts[1]), up = actorId && kept.asked[actorId];
    if (!up || what !== 'yes' && what !== 'no') return;
    var ev = events().find(function (e) { return e.id === up.event && e.run === up.run; });
    shut(actorId);
    if (!ev) return;
    var here = placeOf(actorId), within = !!here && ev.inside(here.desc, here.pos);
    if (what === 'no') {
      if (within && !saidYes(ev, pid)) moveOut(actorId, ev);
      return;
    }
    if (!saidYes(ev, pid)) {
      if (!ev.mayTake(pid)) { tell(pid, notYours(ev)); return; }
      var next = draft();
      rowIn(next, ev).yes[pid] = Date.now();
      if (!save(next)) {
        tell(pid, 'Your answer could not be kept, so you stay out. Tell staff with /helpme.');
        if (within) moveOut(actorId, ev);
        return;
      }
      elog('profile', pid, 'said yes to', ev.id);
    }
    if (within || !up.door) return;
    if (!near(actorId, up.door)) { tell(pid, 'You are no longer at the door. Press it again to go in.'); return; }
    opening = actorId;
    try {
      mp.callPapyrusFunction('method', 'ObjectReference', 'Activate',
        { type: 'form', desc: up.desc }, [{ type: 'form', desc: mp.getDescFromId(actorId) }, false]);
    } finally { opening = 0; }
  }

  // Once a second: who has come onto the ground without an answer. Costs one
  // look at the list of events while none that ends anybody is on.
  var readBack = false;
  function tick() {
    if (!book) return;
    var world = g.__thornswoodWorldEvents;
    if (world && world.watch) world.watch();
    // The server may have stopped between the book and the engine's own mark.
    if (!readBack) { readBack = true; Object.keys(book.runs).forEach(over); }
    sendWaiting();
    var on = events(), online = mp.get(0, 'onlinePlayers') || [], here = {};
    online.forEach(function (id) { here[id] = true; });
    ['asked', 'outside', 'risen'].forEach(function (k) { Object.keys(kept[k]).forEach(function (id) { if (!here[id] || !on.length) { if (here[id] && k === 'asked') shut(Number(id)); delete kept[k][id]; } }); });
    if (!on.length) return;
    var cc = g.__thornswoodChargen, bound = g.__thornswoodBoundTo;
    online.forEach(function (id) {
      var pid = profileOf(id), at = placeOf(id);
      if (!(pid > 0) || !at || cc && cc.inCreation && cc.inCreation(id)) return;
      // Told here and not as they fall: they may have been away, and come back to it.
      var up = risenIn(pid);
      if (up && kept.risen[id] !== up.id) { kept.risen[id] = up.id; up.rise.words.forEach(function (line) { tell(pid, line); }); }
      else if (!up) delete kept.risen[id];
      if (bound && bound(pid)) return;
      var ev = eventAt(at.desc, at.pos), open = kept.asked[id];
      if (!ev) {
        if (mp.get(id, 'isDead') !== true) kept.outside[id] = at;
        // They walked away from the door with the panel up.
        if (open && !(open.door && near(id, open.door))) shut(id);
        return;
      }
      if (!saidYes(ev, pid) && ev.mayTake(pid) && !(open && open.event === ev.id && open.run === ev.run)) ask(id, ev);
    });
  }

  // --------------------------------------------------------- the ending --
  /* Whether a death now, where they are, ends this person: the injury block's words for being down. */
  function atRisk(actorId) {
    if (!book) return false;
    var at = events().length ? placeOf(actorId) : null, ev = at && eventAt(at.desc, at.pos);
    return !!ev && ev.forGood.ends === 'death' && saidYes(ev, profileOf(actorId));
  }
  /* The event this profile's character has risen in, for risen.ts, or null. */
  function risenIn(pid) {
    var ev = book ? events().find(function (e) { var r = rowOf(e); return e.forGood.rise && !!r && own(r.fallen, pid); }) : null;
    return ev ? { id: ev.id, name: ev.name, rise: ev.forGood.rise, leaderUp: ev.leaderUp } : null;
  }
  /* What a death now, where they are, would be: "ends", "rises", or "" for an ordinary one. */
  function fate(actorId) {
    if (!book || !events().length) return '';
    if (risenIn(profileOf(actorId)) || atRisk(actorId)) return 'ends';
    var at = placeOf(actorId), ev = at && eventAt(at.desc, at.pos);
    return ev && ev.forGood.rise && saidYes(ev, profileOf(actorId)) ? 'rises' : '';
  }
  function markRisen(pids) { var r = g.__thornswoodRisen; if (r) pids.forEach(function (p) { r.mark(Number(p)); }); }
  function nameOf(actorId) {
    try { var look = mp.get(actorId, 'appearance'); return String(look && look.name || '').slice(0, 60); } catch (e) { return ''; }
  }
  /*
    mp.onDeath, for a person, before where they wake is settled. droppedAt is
    when they left the game, for a death let through while they were out of it.
    Answers where they rise, in the shape resolveArrival does, or null.
  */
  function died(actorId, droppedAt) {
    if (!book) return null;
    var pid = profileOf(actorId), at = placeOf(actorId), up = risenIn(pid);
    var ev = up ? events().find(function (e) { return e.id === up.id; }) : at && eventAt(at.desc, at.pos);
    if (!ev || !up && !saidYes(ev, pid)) return null;
    if (up || ev.forGood.ends === 'death') { end(ev, [{ pid: pid, who: nameOf(actorId), droppedAt: droppedAt }]); return null; }
    var next = draft();
    rowIn(next, ev).fallen[pid] = Date.now();
    if (!save(next)) return null;
    elog('profile', pid, 'fell in', ev.id + ', which settles it when it is over');
    var risen = g.__thornswoodRisen;
    if (!ev.forGood.rise || !risen) return null;
    markRisen([pid]);
    return risen.wakeAt(risenIn(pid), at);
  }
  /* The people of these rows are dead for good: on the book first, then the site. */
  function end(ev, rows) {
    var next = draft(), now = Date.now();
    rows.forEach(function (r) {
      next.ending[r.pid] = { event: ev.id, name: ev.name, who: r.who, at: now };
      delete rowIn(next, ev).yes[r.pid];
      delete rowIn(next, ev).fallen[r.pid];
      rowIn(next, ev).ended[r.pid] = { at: now, droppedAt: r.droppedAt > 0 ? r.droppedAt : 0, who: r.who };
    });
    if (!save(next)) return false;
    markRisen(rows.map(function (r) { return r.pid; }));
    rows.forEach(function (r) { elog('profile', r.pid, 'is dead for good in', ev.id); send(r.pid); });
    return true;
  }
  /*
    The event's own story settles the fallen: who ends (ends, a list of
    profiles) and who is alive again (spares). Somebody who has not fallen is
    in neither.
  */
  function settle(id, ends, spares) {
    var ev = events().find(function (e) { return e.id === id; }), row = ev && rowOf(ev);
    if (!row) return false;
    var fell = function (p) { return own(row.fallen, p); };
    if ((spares || []).some(fell)) {
      var next = draft();
      spares.forEach(function (p) { delete next.runs[id].fallen[p]; });
      if (!save(next)) return false;
      markRisen(spares);
    }
    var gone = (ends || []).filter(fell).map(function (p) { return { pid: Number(p), who: nameOf((mp.getActorsByProfileId(Number(p)) || [])[0]) }; });
    return gone.length ? end(ev, gone) : true;
  }
  function fallen(id) {
    var ev = events().find(function (e) { return e.id === id; }), row = ev && rowOf(ev);
    return row ? Object.keys(row.fallen).map(Number) : [];
  }

  /* Everybody of the event's last run marked as the book has them. From world-events.ts for one switched off: nobody of it is risen any more. */
  function over(id) {
    var row = book && book.runs[id];
    if (row) markRisen(Object.keys(row.fallen).concat(Object.keys(row.ended)));
  }
  /* Who ended in this event's last run, until the next one has its first yes. */
  function endedIn(id, run) {
    var row = book && own(book.runs, id) && (!run || book.runs[id].run === run) ? book.runs[id] : null;
    return row ? Object.keys(row.ended).map(function (p) { var d = row.ended[p]; return { pid: Number(p), at: d.at, droppedAt: d.droppedAt, who: d.who }; }) : [];
  }

  /* Who ended in the run that is on and has not been given back since, by profile. */
  function stillDead(ev) {
    var dead = g.__thornswoodStaff.pkNow(Date.now());
    return endedIn(ev.id, ev.run).map(function (r) { return r.pid; }).filter(function (p) { return dead[p]; });
  }
  /* How many died in the run that is on, for the Events tab. */
  function diedIn(id) {
    var ev = events().find(function (e) { return e.id === id; });
    return ev ? { count: fallen(id).length + stillDead(ev).length, back: typeof g.__thornswoodEventGiveBack === 'function' } : null;
  }
  /*
    From world-events.ts, as staff start an event over: this try is over. Those
    who rose in it are dead for good, or alive again when staff give its dead
    back. Answers who that was, and who had ended before, or null.
  */
  function tryOver(id, giveBack) {
    var ev = events().find(function (e) { return e.id === id; });
    if (!ev || giveBack && typeof g.__thornswoodEventGiveBack !== 'function') return null;
    var ended = stillDead(ev), risen = fallen(id);
    if (risen.length && !settle(id, giveBack ? [] : risen, giveBack ? risen : [])) return null;
    return { ended: ended, risen: risen };
  }

  var sending = {}, heard = 0;
  function send(pid) {
    var row = book.ending[pid], staff = g.__thornswoodStaff;
    if (!row || sending[pid] || !staff || !staff.endForGood) return;
    sending[pid] = true;
    staff.endForGood(pid, row.who, row.name, function (ok, why) {
      delete sending[pid];
      if (!ok) { elog('the site has not taken the death of profile', pid + ', which holds here until it does:', why); return; }
      var next = draft();
      delete next.ending[pid];
      save(next);
    });
  }
  /* The door's list has come from the site since the last look: it answers, so what it has not taken goes now. */
  function sendWaiting() {
    var staff = g.__thornswoodStaff, read = staff && staff.pkRead ? staff.pkRead() : 0;
    if (!read || read === heard) return;
    heard = read;
    Object.keys(book.ending).map(Number).forEach(function (pid) { send(pid); });
  }

  /* A deleted character leaves the book (release-of-deleted-characters.ts). */
  function release(who) {
    var c = { rows: 0 };
    if (!book) return { counts: c, saved: false };
    var next = draft(), lists = [next.ending];
    Object.keys(next.runs).forEach(function (e) { lists.push(next.runs[e].yes, next.runs[e].fallen, next.runs[e].ended); });
    lists.forEach(function (l) { Object.keys(l).forEach(function (p) { if (who.profile(Number(p))) { delete l[p]; c.rows++; } }); });
    return { counts: c, saved: !c.rows || save(next) };
  }

  if (g.__thornswoodEventForGoodTimer) clearInterval(g.__thornswoodEventForGoodTimer);
  g.__thornswoodEventForGoodTimer = setInterval(guard('eventForGoodTick', tick), TICK_MS);

  g.__thornswoodEventForGood = {
    pressed: pressed, command: command, died: died, atRisk: atRisk, settle: settle, fallen: fallen, tick: tick, release: release,
    risenIn: risenIn, fate: fate, over: over, endedIn: endedIn, diedIn: diedIn, tryOver: tryOver,
    /* Everybody on the book, as staff's list of the dead for good reads it. */
    endingNow: function () { return book ? Object.keys(book.ending).map(Number) : []; },
    /* Everybody who said yes to this run and has not ended in it, by profile. */
    accepted: function (id) { var ev = events().find(function (e) { return e.id === id; }), row = ev && rowOf(ev); return row ? Object.keys(row.yes).map(Number) : []; },
    /* Those of them who have not fallen either. */
    living: function (id) { var down = fallen(id); return this.accepted(id).filter(function (p) { return down.indexOf(p) < 0; }); },
    saidYes: function (id, pid) { var ev = events().find(function (e) { return e.id === id; }); return !!ev && saidYes(ev, pid); }
  };
  if (typeof g.__thornswoodRelease === 'function') g.__thornswoodRelease('event yes', release);
})();
// ==== end thornswood event for good ====
