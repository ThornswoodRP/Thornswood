/* COLLEGE-OFFICE-START */
/*
  THE ARCHMAGE'S COLLEGE (#10546, docs/systems/magic.md, "The Archmage").

  Patrick, 27 December 2026: whoever holds the College's doors is the
  Archmage, whoever they are. They have a page, under Office in the Esc menu,
  where they name up to five Master Wizards, one for each school, and say who
  is a member. A member goes through the College's doors and sees its lessons
  wherever they are. The page gives no spell and no point, and how anybody
  comes to hold the College or to join it stays roleplay.

  THE DOORS are the claim on the Hall of the Elements, the front hall every
  other one is reached through (property.ts, holderOf). A member passes and
  locks each of the four halls their Archmage holds (opens, which mayPass and
  mayLock ask). The Arch-Mage's Quarters and the Midden are not halls: their
  doors go by keys, like any building's.

  A MEMBER is asked by the Archmage standing beside them and says yes on the
  prompt, the way a group's book is joined. The list is the College's and not
  the Archmage's, so it stays when the doors change hands, and the new
  Archmage changes it as they like.

  private/college.json: { version, members: { <profile>: { name, at } },
  wizards: { <school>: <profile> } }. A Master Wizard is a member, and holds
  one school. Who the Archmage is is never kept here: it is read off the
  claim every time.
*/
function thornswoodCollegeOffice(env) {
  var KEY = 'college:winterhold', NAME = 'The College';
  var FRONT = '1380e:Skyrim.esm';
  var SCHOOLS = ['alteration', 'conjuration', 'destruction', 'illusion', 'restoration'];
  var MAX_MEMBERS = 200;
  var fs = env.fs, path = env.path;
  var file = path.join(env.privDir, 'college.json');
  var error = '';
  var book = { members: {}, wizards: {} };

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function word(k) { return k.charAt(0).toUpperCase() + k.slice(1); }

  // ------------------------------------------------------------ the store --
  function valid(doc) {
    return !!doc && doc.version === 1 && !!doc.members && !!doc.wizards &&
      Object.keys(doc.members).every(function (p) {
        var m = doc.members[p];
        return /^[1-9]\d*$/.test(p) && !!m && typeof m.name === 'string' && Number.isSafeInteger(m.at);
      }) &&
      Object.keys(doc.wizards).every(function (s) { return SCHOOLS.indexOf(s) >= 0 && own(doc.members, String(doc.wizards[s])); });
  }
  (function load() {
    var raw;
    try { raw = fs.readFileSync(file, 'utf8'); }
    catch (e) {
      if (e.code === 'ENOENT') { return; }
      error = 'The College\'s register cannot be read. Tell staff with /helpme.';
      env.log('college: ' + e);
      return;
    }
    try {
      var doc = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!valid(doc)) { throw new Error('not the College\'s register'); }
      book = { members: doc.members, wizards: doc.wizards };
    } catch (e2) { error = 'The College\'s register cannot be read. Tell staff with /helpme.'; env.log('college: ' + e2); }
  })();
  /* One change, saved before it counts. Answers what went wrong, or ''. */
  function edit(change) {
    if (error) { return error; }
    var next = copy(book);
    change(next);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      env.write(file, JSON.stringify({ version: 1, members: next.members, wizards: next.wizards }));
    } catch (e) {
      env.log('college: could not save: ' + e);
      return 'The server could not save that. Nothing changed.';
    }
    book = next;
    return '';
  }
  function drop(from, pid) {
    delete from.members[pid];
    SCHOOLS.forEach(function (s) { if (from.wizards[s] === pid) { delete from.wizards[s]; } });
  }

  // ------------------------------------------------------------- who is who --
  /* Whoever holds the front hall: { pid, name }, or null. */
  function archmage() {
    var held = env.property().holderOf(FRONT);
    return held ? { pid: Number(held.by), name: String(held.name || 'Somebody') } : null;
  }
  function isArchmage(pid) { var a = archmage(); return !!a && a.pid === pid; }
  function inBook(pid) { return own(book.members, String(pid)); }
  /* Whether a member may turn this building's lock because of it: one of the halls, held by the Archmage. */
  function opens(pid, building, heldBy) {
    return inBook(pid) && own(env.halls(), building) && isArchmage(Number(heldBy));
  }
  function schoolOf(pid) { return SCHOOLS.filter(function (s) { return book.wizards[s] === pid; })[0] || ''; }
  function roleOf(pid) {
    var school = schoolOf(pid);
    return isArchmage(pid) ? 'Archmage' : school ? 'Master Wizard of ' + word(school) : inBook(pid) ? 'member' : '';
  }

  // ------------------------------------------------------- the Archmage's --
  /* Why nobody more can join, or ''. */
  function full() {
    return Object.keys(book.members).length >= MAX_MEMBERS ? 'The College has ' + MAX_MEMBERS + ' members, the most it can.' : '';
  }
  function invite(pid, who) {
    var them = env.online().filter(function (o) { return o.pid === pid; })[0];
    if (!them || !env.beside(who.actorId, them.actor)) { return 'Stand beside them.'; }
    if (inBook(pid)) { return 'They are a member already.'; }
    if (full()) { return full(); }
    return env.offer(who.actorId, them.actor) || 'Asked.';
  }
  /* Yes on the prompt. from is who asked. Answers { ok, text }. */
  function accept(pid, from, name) {
    if (!isArchmage(from)) { return { ok: false, text: 'They do not hold the College now.' }; }
    if (inBook(pid)) { return { ok: false, text: 'You are a member already.' }; }
    // Asked again: several invites can stand while one place is left.
    if (full()) { return { ok: false, text: full() }; }
    var no = edit(function (next) { next.members[pid] = { name: name, at: env.now() }; });
    if (no) { return { ok: false, text: no }; }
    env.refresh(KEY);
    return { ok: true, text: 'You are a member of the College. Its halls open to you while the Archmage holds them.' };
  }
  /* A member off the list, who is told so. Answers what went wrong, or ''. */
  function takeOff(pid) {
    var no = edit(function (next) { drop(next, pid); });
    if (no) { return no; }
    env.tell(pid, 'You are no longer a member of the College.');
    env.show(pid);
    return '';
  }
  function remove(pid) {
    if (!inBook(pid)) { return 'They are not a member.'; }
    var name = book.members[pid].name;
    return takeOff(pid) || name + ' is no longer a member.';
  }
  function wizard(school, pid) {
    if (SCHOOLS.indexOf(school) < 0) { return 'That is not a school.'; }
    if (!inBook(pid)) { return 'A Master Wizard is a member first.'; }
    if (book.wizards[school] === pid) { return 'They are that already.'; }
    var no = edit(function (next) {
      // One school a person: the other is free when they take this one.
      SCHOOLS.forEach(function (s) { if (next.wizards[s] === pid) { delete next.wizards[s]; } });
      next.wizards[school] = pid;
    });
    if (no) { return no; }
    env.tell(pid, 'You are the College\'s Master Wizard of ' + word(school) + '.');
    return book.members[pid].name + ' is Master Wizard of ' + word(school) + '.';
  }
  function unwizard(school) {
    if (!own(book.wizards, school)) { return 'Nobody is.'; }
    var pid = book.wizards[school];
    var no = edit(function (next) { delete next.wizards[school]; });
    if (no) { return no; }
    env.tell(pid, 'You are no longer the College\'s Master Wizard of ' + word(school) + '.');
    return '';
  }

  // ---------------------------------------------------------- the provider --
  var provider = {
    exists: function (key) { return key === KEY; },
    name: function () { return NAME; },
    kind: function () { return 'college'; },
    members: function () { return Object.keys(book.members).map(Number); },
    belongs: function (key, pid) { return inBook(pid) || isArchmage(pid); },
    // It has no coffer, board, events or talk of its own: its row is all there is.
    can: function () { return false; },
    picks: function () { return false; },
    owner: function () { var a = archmage(); return a || { pid: 0, name: '' }; },
    hall: function () { return ''; },
    keys: function (pid) { return inBook(pid) || isArchmage(pid) ? [KEY] : []; },
    row: function (key, pid, actorId) {
      var a = archmage(), names = !!a && a.pid === pid, online = env.online(), halls = env.halls();
      var on = online.map(function (o) { return o.pid; });
      // within: a tab in that faction's own section of the menu, never a page of its own (Patrick, 28 December 2026).
      var v = { town: 'Winterhold', within: 'College of Winterhold', error: error, role: roleOf(pid), names: names, member: inBook(pid),
        look: { letter: 'C', sigil: 'book', colours: ['#7aa7d9', '#1f3a5c', '#0c1622'] },
        archmage: a ? a.name : '',
        people: Object.keys(book.members).map(function (p) {
          return { pid: Number(p), name: book.members[p].name, on: on.indexOf(Number(p)) >= 0, school: schoolOf(Number(p)) };
        }).sort(function (x, y) { return x.name.localeCompare(y.name) || x.pid - y.pid; }),
        schools: SCHOOLS.map(function (s) { return { school: s, pid: book.wizards[s] || 0, name: book.wizards[s] ? book.members[book.wizards[s]].name : '' }; }),
        halls: Object.keys(halls).map(function (cell) {
          var held = env.property().holderOf(cell);
          return { name: halls[cell], held: !!held, ours: !!held && !!a && Number(held.by) === a.pid };
        }),
        lessons: env.lessons(actorId) };
      if (names) {
        v.near = online.filter(function (o) { return o.pid !== pid && !inBook(o.pid) && env.beside(actorId, o.actor); })
          .map(function (o) { return { pid: o.pid, name: env.seenBy(actorId, o.actor) }; });
      }
      return v;
    },
    command: function (verb, key, args, who) {
      var known = ['invite', 'remove', 'wizard', 'unwizard', 'leave'];
      if (known.indexOf(verb) < 0) { return undefined; }
      if (error) { return error; }
      if (verb === 'leave') { return inBook(who.pid) ? takeOff(who.pid) : 'You are not a member.'; }
      if (!isArchmage(who.pid)) { return 'Only the Archmage does that.'; }
      if (verb === 'invite') { return invite(Number(args[0]) || 0, who); }
      if (verb === 'remove') { return remove(Number(args[0]) || 0); }
      if (verb === 'wizard') { return wizard(String(args[0]), Number(args[1]) || 0); }
      return unwizard(String(args[0]));
    }
  };

  /* A deleted character's place and title (#2351). */
  function release(who) {
    var gone = Object.keys(book.members).filter(function (p) { return who.profile(Number(p)); });
    if (error) { return { saved: false, counts: { members: 0 } }; }
    if (!gone.length) { return { saved: true, counts: { members: 0 } }; }
    return { saved: !edit(function (next) { gone.forEach(function (p) { drop(next, Number(p)); }); }), counts: { members: gone.length } };
  }

  /* A staff rename (#10894): their place in the College carries their new name (property.ts, A STAFF RENAME). */
  function renamed(pid, name) {
    var p = String(Number(pid) || ''), n = String(name || '');
    if (error) { return { saved: false, counts: { members: 0 } }; }
    if (!n || !Object.prototype.hasOwnProperty.call(book.members, p) || book.members[p].name === n) { return { saved: true, counts: { members: 0 } }; }
    var no = edit(function (next) { next.members[p].name = n; });
    if (!no) { env.refresh(KEY); }
    return { saved: !no, counts: { members: 1 } };
  }

  return { KEY: KEY, provider: provider, isMember: inBook, isArchmage: isArchmage, opens: opens, accept: accept, release: release, renamed: renamed };
}
/* COLLEGE-OFFICE-END */

(function () {
  var g = globalThis;
  var office = g.__thornswoodOffice;
  function pidOf(actorId) { return Number(mp.get(actorId, 'profileId')) || 0; }
  function online() {
    return (mp.get(0, 'onlinePlayers') || []).map(function (actor) { return { actor: actor, pid: pidOf(actor) }; })
      .filter(function (o) { return o.pid > 0; });
  }
  var api = thornswoodCollegeOffice({
    fs: require('fs'), path: require('path'), log: log,
    privDir: (mp.getServerSettings() || {}).privDir || 'private',
    write: function (file, text) { mp.writeFileWhole(file, text); },
    now: function () { return Date.now(); },
    property: function () { return g.__thornswoodProperty; },
    halls: function () { return g.__thornswoodCollege.HALLS; },
    lessons: function (actorId) { return g.__thornswoodLessons.rows(actorId); },
    online: online,
    beside: function (a, b) { return g.__thornswoodMagicForOthers.beside(a, b); },
    seenBy: function (viewer, other) { return g.__thornswoodSocial.nameSeenBy(viewer, other); },
    tell: function (pid, line) { g.__thornswoodToProfile(pid, line); },
    refresh: office.refresh,
    /* What somebody who has just left the list sees: no page of the College's. */
    show: function (pid) { online().forEach(function (o) { if (o.pid === pid) { office.command(o.actor, pid, '/group-v1 ["view"]'); } }); },
    offer: function (from, to) {
      var soc = g.__thornswoodSocial, no = soc.offer('college', from, to);
      if (no) { return no; }
      say(to, soc.nameInLine(to, from, true) + ' invites you into the College of Winterhold. Accept or refuse on the prompt.');
      notify(to, 'You are invited into the College');
      soc.push(to);
      return '';
    }
  });
  g.__thornswoodCollegeOffice = {
    isMember: function (actorId) { return api.isMember(pidOf(actorId)); },
    isArchmage: api.isArchmage, opens: api.opens, accept: api.accept, provider: api.provider
  };
  office.provide('college', api.provider);
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('college', api.release); }
  (g.__thornswoodRenamed = g.__thornswoodRenamed || {}).college = api.renamed;
})();
