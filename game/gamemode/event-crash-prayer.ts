// ==== thornswood event crash prayer ====
/*
  SOMEBODY WHO DROPPED OUT WHERE A DEATH IS FOR GOOD (#9581, #10494).

  Patrick, 27 Dec 2026, on the report page: somebody whose game stopped or
  whose line fell can be given back, and nobody else; and nobody dies because
  our own server stopped. docs/systems/world-events.md has the rule. The
  events are those with forGood (event-for-good.ts), the going down and its
  clock are the injury block's, and this block is what happens between them
  when the person is not there.

  STANDING, they are safe: they come back where they stood.

  DOWN, their clock runs on without them. When it runs out they have died, as
  it would have with them there (tick), and the event does with that death
  what it does with any (died, with the time they dropped out). Back before it
  runs out they are still down, and a death then carries that time too
  (droppedAt): the clock ran while they were away.

  OUR SERVER STOPPED while they were down: they stand up where they are when
  they come back (spared, asked by the injury block before it looks at the
  clock). Who dropped out is known to this run of the server alone (kept), so
  a stop forgets it and ends nobody.

  THE PRAYER. The dead are in the Soul Cairn and cannot pray, so somebody else
  does, at any shrine of Arkay (asking-staff.ts, submitPrayer). While somebody
  who dropped out is dead for good, a prayer there is kept with who it may be
  for: those it names, or everybody waiting when it names nobody. It is in
  private/event-prayers.json, on Staff, World, World events, and goes to the
  staff channel with the time beside it.

  GIVEN BACK (giveBack, __thornswoodEventGiveBack) is the site's undo of what
  the event did, by a member of staff who may end a character themselves. They
  wake in a temple, their home is theirs again if nobody has claimed it, and
  what they carried stays where it fell.
*/
(function thornswoodEventCrashPrayer() {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path');
  var FILE = 'event-prayers.json', TICK_MS = 1000, GOD = 'Arkay', KEPT_MOST = 200;

  function clog() { log.apply(null, ['event prayer:'].concat([].slice.call(arguments))); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function file() {
    var cfg = mp.getServerSettings();
    return path.join(cfg && cfg.privDir ? String(cfg.privDir) : 'private', FILE);
  }

  // since: when this run of the server first loaded the gamemode. online: who
  // was in the world at the last look. out: actor to { at, down }, somebody
  // who dropped out while down, and which down it was. Kept over a load of the
  // gamemode, and gone with the server.
  var kept = g.__thornswoodEventCrashState || (g.__thornswoodEventCrashState = { since: Date.now(), online: [], out: {} });

  function profileOf(actorId) { try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; } }

  // ------------------------------------------------------ dropping out --
  /* Whether a death where they are counts for good: on an event's ground, with a yes for its run. */
  function counts(actorId) {
    var events = g.__thornswoodWorldEvents, forGood = g.__thornswoodEventForGood;
    var on = events && events.forGoodNow ? events.forGoodNow() : [];
    if (!on.length || !forGood) return false;
    try {
      var cell = String(mp.get(actorId, 'worldOrCellDesc') || ''), pos = mp.get(actorId, 'pos');
      if (!cell || !Array.isArray(pos)) return false;
      var ev = on.find(function (e) { return e.inside(cell, pos); });
      return !!ev && forGood.saidYes(ev.id, profileOf(actorId));
    } catch (e) { return false; }
  }

  function tick() {
    var hurt = g.__thornswoodHurt, online = mp.get(0, 'onlinePlayers') || [], here = {}, now = Date.now();
    if (!hurt) return;
    online.forEach(function (id) { here[id] = true; });
    kept.online.forEach(function (id) {
      if (here[id] || kept.out[id]) return;
      var down = hurt.read(id).down;
      if (!down || !counts(id)) return;
      kept.out[id] = { at: now, down: down.at };
      clog('profile', profileOf(id), 'dropped out while down, with', Math.max(0, Math.round((down.until - now) / 1000)), 's left, which run on');
    });
    kept.online = online.slice();
    Object.keys(kept.out).map(Number).forEach(function (id) {
      var row = kept.out[id], down = hurt.read(id).down;
      if (!down || down.at !== row.down) {
        // Up again, or dead and awake somewhere: that down is over.
        if (mp.get(id, 'isDead') !== true) delete kept.out[id];
        return;
      }
      if (here[id] || down.held || now < down.until) return;
      clog('profile', profileOf(id), 'was not stood up, and dropped out', Math.round((now - row.at) / 1000), 's ago: the death goes through');
      delete kept.out[id];
      hurt.fellAway(id);
      g.__thornswoodEventForGood.died(id, row.at);
    });
  }
  /* When somebody dropped out in the down that has just ended in their death, or undefined. */
  function droppedAt(actorId) { return kept.out[actorId] ? kept.out[actorId].at : undefined; }
  /* Whether our server stopped under this down, where a death is for good. */
  function spared(actorId, down) { return !!down && down.at < kept.since && counts(actorId); }

  // -------------------------------------------------------- the prayers --
  // rows: [{ id, at, by, name, said, about: [profile] }], newest first.
  function readBook() {
    var raw;
    try { raw = fs.readFileSync(file(), 'utf8'); }
    catch (e) { if (e && e.code === 'ENOENT') return { version: 1, rows: [] }; throw e; }
    var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
    if (!doc || doc.version !== 1 || !Array.isArray(doc.rows) || !doc.rows.every(function (r) {
      return r && typeof r.id === 'string' && r.at > 0 && r.by > 0 && typeof r.name === 'string' && typeof r.said === 'string' &&
        Array.isArray(r.about) && r.about.every(function (p) { return Number.isSafeInteger(p) && p > 0; });
    })) throw new Error('it is not this book');
    return doc;
  }
  var book = null;
  try { book = readBook(); }
  catch (e) { clog('private/' + FILE, 'would not read, so no prayer is kept in it:', String(e && e.message || e)); }
  function save(rows) {
    var next = { version: 1, rows: rows };
    try {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      mp.writeFileWhole(file(), JSON.stringify(next));
    } catch (e) { clog('the book could not be written:', String(e && e.message || e)); return false; }
    book = next;
    return true;
  }

  /* Everybody dead for good who dropped out: [{ pid, who, event, at, droppedAt }]. */
  function waiting() {
    var events = g.__thornswoodWorldEvents, forGood = g.__thornswoodEventForGood, staff = g.__thornswoodStaff;
    if (!events || !events.forGoodAll || !forGood || !forGood.endedIn || !staff || !staff.pkNow) return [];
    var dead = staff.pkNow(Date.now()), out = [];
    events.forGoodAll().forEach(function (ev) {
      forGood.endedIn(ev.id).forEach(function (r) {
        if (r.droppedAt > 0 && dead[r.pid]) out.push({ pid: r.pid, who: r.who, event: ev.name, at: r.at, droppedAt: r.droppedAt });
      });
    });
    return out;
  }
  function named(said, who) {
    var words = lower(said).split(/[^\p{L}\p{N}'-]+/u);
    return lower(who).split(/\s+/).some(function (w) { return w.length > 2 && words.indexOf(w) >= 0; });
  }
  /* Who a prayer to this god may be for: those waiting it names, else all of them. */
  function about(deity, said) {
    if (deity !== GOD) return [];
    var all = waiting(), those = all.filter(function (r) { return named(said, r.who); });
    return those.length ? those : all;
  }
  /* A prayer the site has taken, with who it is about: kept for staff, and staff in the world are told. */
  function prayed(id, pid, name, said, those) {
    if (!book || !those.length || book.rows.some(function (r) { return r.id === id; })) return;
    var still = waiting().map(function (r) { return r.pid; });
    var rows = [{ id: id, at: Date.now(), by: pid, name: name, said: said, about: those.map(function (r) { return r.pid; }) }]
      .concat(book.rows.filter(function (r) { return r.about.some(function (p) { return still.indexOf(p) >= 0; }); })).slice(0, KEPT_MOST);
    if (!save(rows)) return;
    var line = '[Prayer] ' + name + ' prays to Arkay for ' + those.map(function (r) { return r.who; }).join(' or ') +
      ', who dropped out and died for good. Staff, World, World events in the Esc menu has it, and can give them back.';
    (mp.get(0, 'onlinePlayers') || []).map(profileOf).forEach(function (p) {
      if (p !== pid && mayGive(p) && g.__thornswoodToProfile) g.__thornswoodToProfile(p, line, 'staff');
    });
  }
  /* The staff page's list: each prayer with the people still waiting on it. */
  function prayers() {
    var by = {};
    if (!book || !book.rows.length) return [];
    waiting().forEach(function (r) { by[r.pid] = r; });
    return book.rows.map(function (r) {
      return { id: r.id, at: r.at, name: r.name, said: r.said, about: r.about.filter(function (p) { return own(by, p); }).map(function (p) { return by[p]; }) };
    }).filter(function (r) { return r.about.length; });
  }

  // -------------------------------------------------------- given back --
  /* Whoever may end a character for good may undo what an event ended. */
  function mayGive(pid) {
    var policy = g.__thornswoodStaffPermissions, roles = g.__thornswoodCommandRoles;
    try { return policy ? policy.allows(pid, 'ban', 'staff') : !!(roles && roles.staff(pid)); } catch (e) { return false; }
  }
  /* done(true, what to tell staff), or done(false, why not). */
  function giveBack(pid, byPid, why, done) {
    var staff = g.__thornswoodStaff, soul = g.__thornswoodSoulCairn, property = g.__thornswoodProperty;
    if (!mayGive(byPid)) { done(false, 'Only staff who may end a character may give one back.'); return; }
    staff.giveBack(pid, byPid, why, function (ok, said) {
      if (ok) {
        // In this turn, before the Soul Cairn's next look finds them living.
        property.deathPackStays(pid);
        soul.wakeInTemple(pid);
        clog('profile', pid, 'is given back by profile', byPid);
      }
      done(ok, said);
    });
  }
  /* The staff page's press: only somebody a prayer is waiting for. */
  function answer(pid, byPid, done) {
    var row = null;
    prayers().forEach(function (r) { if (!row && r.about.some(function (a) { return a.pid === pid; })) row = r; });
    if (!row) { done(false, 'Nobody has prayed for them, or they are back already. Refresh first.'); return; }
    giveBack(pid, byPid, 'Dropped out, and ' + row.name + ' prayed to Arkay for them', done);
  }

  /* A deleted character leaves the book (release-of-deleted-characters.ts). */
  function release(who) {
    var c = { rows: 0 };
    if (!book) return { counts: c, saved: false };
    var rows = [];
    book.rows.forEach(function (r) {
      var left = r.about.filter(function (p) { return !who.profile(p); });
      if (who.profile(r.by) || !left.length) { c.rows++; return; }
      if (left.length !== r.about.length) c.rows++;
      rows.push(Object.assign({}, r, { about: left }));
    });
    return { counts: c, saved: !c.rows || save(rows) };
  }

  if (g.__thornswoodEventCrashTimer) clearInterval(g.__thornswoodEventCrashTimer);
  g.__thornswoodEventCrashTimer = setInterval(guard('eventCrashTick', tick), TICK_MS);

  g.__thornswoodEventPrayer = { tick: tick, droppedAt: droppedAt, spared: spared, waiting: waiting, about: about, prayed: prayed, prayers: prayers, answer: answer, mayGive: mayGive, release: release };
  /* Anybody an event ended, given back by a member of staff: (profile, staff's profile, why, done). */
  g.__thornswoodEventGiveBack = giveBack;
  if (typeof g.__thornswoodRelease === 'function') g.__thornswoodRelease('event prayers', release);
})();
// ==== end thornswood event crash prayer ====
