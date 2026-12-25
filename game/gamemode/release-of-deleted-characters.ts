// ==== thornswood release of deleted characters ====
/*
  WHAT A DELETED CHARACTER HELD IS LET GO, IN THE RUNNING WORLD (#2351, #9567).

  Patrick, 16 October, option A on #2351: "Delete-Person.ps1 writes a list,
  and the gamemode releases those entries at its next start." When somebody
  asks to be deleted, scripts\vps\Delete-Person.ps1 writes their profile ids,
  and the form ids of the characters it found, into
  private\deleted-characters.json, and stops nothing (#2758, Patrick, 18 Oct:
  "it should not restart everytime we want to delete a person"):

      { "profiles": [ 5001 ], "actors": [ 4278192641 ] }

  An actor is the character's runtime form id, 0xff000000 | the local hex its
  change form's formDesc holds (formDesc "a01" is 0xff000a01), the one number
  every register keeps (#2870, formIdOf below, game\form-id.js). A list with
  an actor outside that range is not a list: nothing is let go and it is left
  as it is.

  THE LIST IS TAKEN WHILE THE SERVER RUNS, NOT ONLY AT ITS START (#9567).
  Patrick, 20 Dec 2026: a delete changes everything at once, not after a
  restart. So the list is looked for on every turn of the staff live block
  (every few seconds) as well as at the start, and a list Delete-Person.ps1
  writes while the server runs is let go within seconds. While one of the
  list's characters is in the world the list waits, said once, and goes on
  the first turn after they leave.

  The part "saves" goes last, here: the roster's row and the take counts
  (the books part takes when they last left), the starting purse mark
  (deleted-purse-marks.json), then each character's record is deleted
  (ObjectReference.Delete, which leaves the record holding only its form id
  and the deletion mark, the engine's #9567) and the character taken out of
  the world (destroyActor), after every other part has read the world with
  the character still in it. Until #9567 server-log.js deleted the record
  files before the engine started, which is why a delete waited for a
  restart. A list whose 'saves' is already done (a wipe's, or a reset's,
  which name no profile) has no character left to delete.

  Every block that keeps a register naming a character lets go of what the
  list names through its own release(), so a register's rule stays in the
  one place that knows it, and each does it once, as it loads, in the same
  pass as the rest of its start: no timer. Each calls
  g.__thornswoodRelease(part, release) when its register is read and before
  anything else at start acts on it:

    farms     farm claims and the seed handed out (the farming block)
    property  claims, offices (law.held), the boards' posts, the drop box and
              its record, and the beds (the property block, before rolesRead,
              which would otherwise end the office and name the character in
              the log)
    embassy   the embassy and remnant rolls (the embassy block)
    dungeon   the character on each dungeon chest's reservation (dungeon loot)
    cargo     the character on every line and hand out of the trade ships'
              manifest, every piece kept where it was (the trade ships
              block, #511)
    stalls    every market stall the character kept ends, and what was on
              it goes to the hold's drop box with no name on it (the market
              stalls block, #3160)
    carts     the character on every line, hand out and journey of the
              trade carts' manifest, every piece kept where it was (the
              trade carts block, #3158)
    books     members, their book chat, books they own, when they last left
              (the books)
    courts    a title, a rank and the time on shift in a hold's court (the
              courts block)
    social    their profile on every other character's friends, muted,
              textOff and namesOff, and every journal share with them (the
              social block, #7835)
    restraints target profile's active freeze/silence; actor-only resets keep
              them. Explicit wipe IDs clear only freeze/pending anchors, once,
              leaving timed silences. The same private book keeps receipts.
    merchants the guild traders' supply waits, commission promises and a
              trade still waiting on the character, in the ledger and in
              each trader's own saved copy, retired traders' too (the purse
              service, at NPC startup, #2652)

  A part that answers that it took is marked done in the taken list
  (deleted-characters.taken.json, thornswoodTakeReleaseList below), the time
  it ran, so it never runs again; when every part is done that file is
  deleted, and nothing about who was released stays on the server. A part
  whose write did not take is said in the log and runs again on the next
  turn, and so does one whose block was not up yet; only those run then
  (__thornswoodReleaseWaiting, after the NPC startup, the last block that
  asks, says which at a start).
  Delete-Person.ps1 merges a new request into deleted-characters.json, which
  the server never writes: one merged in while a list is being let go is
  taken once that list is done (#4920), and taking it in clears done for the
  new ids, so every part runs for them too; running again for an id already
  let go finds nothing.

  The log says counts and nothing else: never a name, a profile id or a form
  id. A list that cannot be read, or does not have the shape above, releases
  nothing, is left as it is, and the log says so.
*/
// -- the release list, taken (#4920), begin --
/*
  THE LIST IS TAKEN, NEVER WRITTEN OVER (#4920). private\deleted-characters.json
  is the requests: Delete-Person.ps1 and Release-List.ps1 merge a new one in
  whenever they run, while the game server runs too. A server that wrote back
  the copy it had read, or deleted the file once that copy was done, put
  back or threw away a request merged in since, and nobody was told.

  So the server never writes that file. It takes it, with a rename, the one
  step no other write can come between: deleted-characters.json becomes
  deleted-characters.taking.json, which goes into deleted-characters.taken.json,
  the server's own, and is deleted. Only the server writes .taken (server-log.js
  before the engine starts, then the gamemode as it loads, never at once), and
  its marks and its deleting are there. A request merged in after the take
  lands in a new deleted-characters.json and is taken at the next start; one
  merged in before it is in what was taken.

  Taking it in: every id of both, and a part done only where it is done on
  both, so a part that ran for the ids already taken runs again for the new
  ones (running again for an id already let go finds nothing). A .taking left
  by a stop between the rename and the merge goes in first, and a new list is
  never renamed onto it.

  Answers { list, file, left }: list is what is taken (null for none) and
  file is .taken; left, when set, is a request file that could not be taken
  and is left where it is, for a person: { bad, file } for one that is not a
  list (bad is what it held, null when it would not parse), or { error, file }.
  A .taken that is not a list answers { bad, file } or { error, file } and no
  list, so nothing is let go. Server-Log.js carries this same text, and
  tests\test-4920-taken-list.js holds the two the same.
*/
function thornswoodTakeReleaseList(fs, path, priv, valid) {
  var LIST = path.join(priv, 'deleted-characters.json');
  var TAKING = path.join(priv, 'deleted-characters.taking.json');
  var TAKEN = path.join(priv, 'deleted-characters.taken.json');
  function why(e) { return (e && (e.code || e.message)) || String(e); }
  function load(p) {
    var text;
    try { text = fs.readFileSync(p, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') { return { none: true }; }
      return { error: why(e), file: p };
    }
    var v = null;
    try { v = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { v = null; }
    var wipes = v && v.freezeWipeIds;
    var wipesOk = v && (v.clearFreezes === undefined || typeof v.clearFreezes === 'boolean') &&
      (wipes === undefined || (Array.isArray(wipes) && wipes.every(function (id) { return typeof id === 'string' && /^[0-9a-f]{32}$/.test(id); }) && new Set(wipes).size === wipes.length)) &&
      (v.clearFreezes === true ? Array.isArray(wipes) && wipes.length > 0 : !wipes || wipes.length === 0);
    return valid(v) && wipesOk ? { list: v } : { bad: v, file: p };
  }
  function ids(a, b) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (n) { if (!seen[n]) { seen[n] = true; out.push(n); } });
    return out.sort(function (x, y) { return x - y; });
  }
  var left = null;
  var taking = load(TAKING);
  if (taking.none) {
    var asked = load(LIST);
    if (asked.list) {
      try { fs.renameSync(LIST, TAKING); taking = load(TAKING); }
      catch (e) { if (!(e && e.code === 'ENOENT')) { left = { error: why(e), file: LIST }; } }
    } else if (!asked.none) { left = asked; }
  }
  if (!taking.none && !taking.list) { left = taking; taking = { none: true }; }
  var taken = load(TAKEN);
  if (!taken.none && !taken.list) { return taken; }
  if (!taking.list) { return { list: taken.list || null, file: TAKEN, left: left }; }
  var was = taken.list || { profiles: [], actors: [], done: taking.list.done || {} };
  var a = was.done || {}, b = taking.list.done || {}, done = {};
  Object.keys(a).forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(b, k)) { done[k] = Math.max(a[k], b[k]); }
  });
  var list = { profiles: ids(was.profiles, taking.list.profiles), actors: ids(was.actors, taking.list.actors), done: done };
  function pendingWipes(v) { return v.clearFreezes === true && !(v.done && v.done.restraints) ? v.freezeWipeIds : []; }
  var wipes = ids(pendingWipes(was), pendingWipes(taking.list)).sort();
  if (wipes.length) { list.clearFreezes = true; list.freezeWipeIds = wipes; }
  try {
    fs.writeFileSync(TAKEN + '.tmp', JSON.stringify(list));
    fs.renameSync(TAKEN + '.tmp', TAKEN);
  } catch (e) {
    return { error: why(e), file: TAKEN };
  }
  try { fs.unlinkSync(TAKING); }
  catch (e) { left = { error: why(e), file: TAKING }; }
  return { list: list, file: TAKEN, left: left };
}
// -- the release list, taken (#4920), end --
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined' ? globalThis : this);
  var PARTS = ['saves', 'farms', 'property', 'embassy', 'dungeon', 'cargo', 'stalls', 'carts', 'books', 'office', 'courts', 'social', 'restraints', 'merchants', 'events'];
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  // Into thornswood.log with the rest of the gamemode's own lines (log, at the top of the file).
  function rlog(line) {
    if (typeof log === 'function') { log('release: ' + line); } else { console.log('[thornswood] release: ' + line); }
  }
  var st;          // undefined until read: the list, or null for none
  var fs = null, path = null;
  try { fs = require('fs'); path = require('path'); } catch (e) { st = null; }

  // The privDir server-settings.json names, or private when it names none.
  // A settings file that will not read or parse names no folder (#2871): the
  // list is not looked for in one guessed for it, which would let nothing go
  // and say nothing. It is said, and nothing is let go.
  // Said once while it stays so: the list is looked for on every turn.
  var whereSaid = '';
  function where() {
    var cfg = null;
    try { cfg = JSON.parse(String(fs.readFileSync('server-settings.json', 'utf8')).replace(/^\uFEFF/, '')); }
    catch (e) {
      var line = 'server-settings.json could not be read (' + ((e && (e.code || e.message)) || e) +
           '), so where the list is is not known and nothing was let go';
      if (whereSaid !== line) { whereSaid = line; rlog(line); }
      return null;
    }
    whereSaid = '';
    return (cfg && cfg.privDir) ? String(cfg.privDir) : 'private';
  }

  // One shape for a character's form id (#2870); game\form-id.js is the
  // original and tests\test-2870-form-id-shape.js keeps this copy the same.
  function formIdOf(desc) {
    if (typeof desc !== 'string' || !/^[0-9a-f]{1,6}$/i.test(desc)) return 0;
    var local = parseInt(desc, 16);
    return local > 0 ? 0xff000000 + local : 0;
  }
  function isFormId(n) {
    return Number.isSafeInteger(n) && n > 0xff000000 && n <= 0xffffffff;
  }
  /*
    Whether the world holds a form at this id now, from the engine's own
    answer (#5036). mp.get reaches WorldState::GetFormAt, which throws
    exactly "Form with id 0x<id> doesn't exist" for an id it does not hold,
    and "Form with id 0x<id> is not <type> (actually it is <type>)" for one
    it holds as another kind of form; ScampServer::Get passes either on
    word for word. Those two are answers. Any other throw is not one: it is
    thrown on, so the list is not read this start rather than an id being
    taken for nobody's.
  */
  function formHeld(n) {
    var gone = "Form with id 0x" + n.toString(16) + " doesn't exist";
    var other = 'Form with id 0x' + n.toString(16) + ' is not ';
    try { mp.get(n, 'profileId'); return true; }
    catch (e) {
      var said = String((e && e.message) || e);
      if (said === gone) { return false; }
      if (said.indexOf(other) === 0) { return true; }
      throw e;
    }
  }

  // The list's shape, field by field. A profile that is not a whole number
  // above 0, an actor that is not a runtime form id (isFormId), or a done mark
  // that is not a time, makes the whole list unreadable rather than half read.
  function isList(list) {
    var idsOk = function (a, top) {
      return Array.isArray(a) && a.every(function (n) { return Number.isSafeInteger(n) && n > 0 && n <= top; });
    };
    return !!list && typeof list === 'object' && !Array.isArray(list) &&
      idsOk(list.profiles, Number.MAX_SAFE_INTEGER) &&
      (list.actors === undefined || (Array.isArray(list.actors) && list.actors.every(isFormId))) &&
      (list.done === undefined || (!!list.done && typeof list.done === 'object' && !Array.isArray(list.done) &&
        Object.keys(list.done).every(function (k) { return Number.isSafeInteger(list.done[k]) && list.done[k] > 0; })));
  }
  // What a file that is not a list is said as, and left as it is.
  function notList(file, tail) {
    rlog(file + ' is not a list of deleted characters, so ' + tail + ' and it is left as it is');
  }

  // The list, taken once a load (thornswoodTakeReleaseList, above).
  function read() {
    if (st !== undefined) { return st; }
    st = null;
    if (!fs || !path) { return st; }
    var priv = where();
    if (!priv) { return st; }
    var got = thornswoodTakeReleaseList(fs, path, priv, isList);
    if (got.left && got.left.error) {
      rlog(got.left.file + ' could not be taken (' + got.left.error + '), so the requests in it wait for the next start');
    } else if (got.left) {
      notList(got.left.file, got.list ? 'the requests in it were not taken,' : 'nothing was let go');
    }
    if (got.error) { rlog(got.file + ' could not be read or written (' + got.error + '), so nothing was let go'); return st; }
    if (!got.list && got.bad !== undefined) { notList(got.file, 'nothing was let go'); return st; }
    if (!got.list) { return st; }
    var file = got.file, list = got.list;
    var P = {}, A = {};
    list.profiles.forEach(function (n) { P[n] = true; });
    (list.actors || []).forEach(function (n) { A[n] = true; });
    st = {
      file: file,
      profiles: list.profiles.slice(),
      actors: (list.actors || []).slice(),
      freezeWipeIds: list.clearFreezes === true && !(list.done && list.done.restraints) ? list.freezeWipeIds.slice() : [],
      done: list.done ? Object.assign({}, list.done) : {},
      who: {
        profile: function (n) { n = Number(n) || 0; return n > 0 && has(P, n); },
        actor: function (n) { n = Number(n) || 0; return isFormId(n) && has(A, n); },
        freezeWipeIds: function () { return st.freezeWipeIds.slice(); }
      }
    };
    /*
      A REUSED ID IS SOMEBODY NEW (#5036). The engine hands a new form the
      lowest runtime id no loaded form holds (WorldState::GenerateFormId), so
      once a character's change form is gone its id goes to the next new
      character made. Once 'saves' is done, the characters this list names
      have no change form, and the engine started without them; a form that
      holds one of their ids now is somebody made since, not them. Without
      this a part still waiting at a later start (one whose write did not
      take, or whose block never asked) would let go of that new character's
      holdings by the id alone. The list stops naming that id, in the file
      too, so no later start can match it either.
    */
    if (has(st.done, 'saves')) {
      var taken;
      try { taken = st.actors.filter(formHeld); }
      catch (e) {
        // Said without the error's words, which carry the id.
        rlog('the world could not say whether an id on the list is held now, so nothing was let go and the list is left as it is');
        st = null;
        return st;
      }
      if (taken.length) {
        taken.forEach(function (n) { delete A[n]; });
        st.actors = st.actors.filter(function (n) { return has(A, n); });
        rlog(taken.length + ' character id(s) on the list belong to somebody made since, so the list no longer names them');
        mark();
      }
    }
    rlog('a list of ' + st.profiles.length + ' profile(s) and ' + st.actors.length +
         ' character(s) to let go');
    return st;
  }

  // The marks back into the file, or the file gone once every part is done.
  function mark() {
    try {
      if (PARTS.every(function (p) { return has(st.done, p); })) {
        fs.unlinkSync(st.file);
        rlog('every part is done, and the list is gone');
        return;
      }
      var list = { profiles: st.profiles, actors: st.actors, done: st.done };
      if (st.freezeWipeIds.length) { list.clearFreezes = true; list.freezeWipeIds = st.freezeWipeIds; }
      fs.writeFileSync(st.file + '.tmp', JSON.stringify(list));
      fs.renameSync(st.file + '.tmp', st.file);
    } catch (e) {
      rlog('the list could not be marked (' + ((e && e.code) || e) + '), so the parts that ran run again at the next start');
    }
  }

  // What was said about the list now being let go, so each is said once;
  // forgotten once the list is done.
  var listSaid = {};
  function sayList(line) { if (!has(listSaid, line)) { listSaid[line] = true; rlog(line); } }

  // Every block's release, by part, as it asked: what the list's later
  // turns and a delete from the character choice run (below).
  var releasers = {};
  // One part of the list, through its block's own release; true once done.
  function applyPart(part) {
    var release = releasers[part];
    if (!release) { return false; }
    var r = null;
    try { r = release(st.who); }
    catch (e) { sayList(part + ' stopped: ' + ((e && e.message) || e) + '; its part runs again on the next turn'); return false; }
    if (!r || !r.saved) {
      sayList(part + ' could not write what it let go, so its part runs again on the next turn');
      return false;
    }
    st.done[part] = Date.now();
    if (part === 'restraints') { st.freezeWipeIds = []; }
    var out = [];
    for (var k in r.counts) { if (has(r.counts, k) && r.counts[k]) { out.push(k + ' ' + r.counts[k]); } }
    rlog(part + ': ' + (out.length ? out.join(', ') : 'nothing of theirs'));
    mark();
    return true;
  }
  g.__thornswoodRelease = function (part, release) {
    if (PARTS.indexOf(part) < 0 || part === 'saves' || typeof release !== 'function') { return; }
    releasers[part] = release;
    if (!read() || has(st.done, part)) { return; }
    applyPart(part);
  };

  /*
    A DELETE FROM THE CHARACTER CHOICE TAKES EFFECT AT ONCE (#9567).

    Patrick, 20 Dec 2026: "Chacrther dletion should change all the stuff does
    immedtly after the delte and not after a restart". The delete box at the
    character choice (#9348) put the character on the site's queue for its
    server, and the server took the queue only as it started: server-log.js
    deleted the change forms before the engine ran, and each block let go of
    its register as it loaded. So a deleted character's claims, offices,
    stalls, friends and the rest stayed until somebody restarted the server.

    Now the site hands the queue to this server on its live turn (the staff
    live block, every few seconds), and this lets go of them in the running
    world: every part's release, the same function each block runs at a
    start, then the roster's row and the take counts, then the character
    itself, its saved record marked deleted (ObjectReference.Delete, which
    the engine skips when it loads the world) and taken out of the world
    (destroyActor). A profile whose every part is done comes back in the
    answer, and the live turn tells the site, which takes it off the queue.

    A character somebody is in the world as is not let go while they are in
    it: it is let go on the first turn after they leave. A part whose block
    is not running, or whose write did not take, leaves the profile on the
    queue, said once, and only the parts not yet done run on a later turn.
    Starting purses: a character that had one is marked in
    deleted-purse-marks.json before it goes, as server-log.js did, so its
    account is not paid again (the spoils block).

    The log says counts and nothing else: never a name, a profile or a form
    id.
  */
  /*
    The part 'saves' for some profiles, last: the roster's row, the take
    counts, the starting purse mark, then each character's record deleted
    and the character out of the world. Answers null when all of it is done,
    or what it waits on. Each step that took is kept in done, so a later turn
    runs only the rest.
  */
  function charactersGo(pids, done) {
    var spoils = g.__thornswoodSpoils;
    var purseProperty = spoils && spoils.PURSE_PROPERTY;
    var waiting = [];
    var actorsOf = {};
    for (var i = 0; i < pids.length; i++) {
      var got;
      try { got = mp.getActorsByProfileId(pids[i]) || []; }
      catch (e) { return 'a lookup of its characters'; }
      actorsOf[pids[i]] = got.map(function (a) { return Number(a) >>> 0; });
    }
    pids.forEach(function (pid) {
      var key = String(pid);
      if (!has(done, 'roster:' + key)) {
        var roster = g.__thornswoodRosterForget;
        if (typeof roster === 'function' && roster(pid)) { done['roster:' + key] = true; }
        else { waiting.push('the roster'); }
      }
      if (!has(done, 'takes:' + key)) {
        var takes = g.__thornswoodTakeLimit;
        if (takes && typeof takes.forget === 'function' && takes.forget(pid)) { done['takes:' + key] = true; }
        else { waiting.push('the take counts'); }
      }
    });
    if (waiting.length) { return waiting.join(', '); }
    // Its purse mark, then the characters themselves, last: every part
    // before this reads the world as it is, the characters still in it.
    var paid = [];
    if (purseProperty) {
      pids.forEach(function (pid) {
        actorsOf[pid].forEach(function (a) { try { if (mp.get(a, purseProperty) && paid.indexOf(pid) < 0) { paid.push(pid); } } catch (e) { /* no mark */ } });
      });
    }
    if (paid.length) {
      if (!spoils || typeof spoils.purseGone !== 'function' || !spoils.purseGone(paid)) { return 'the starting purse mark'; }
    }
    var gone = 0;
    for (var j = 0; j < pids.length; j++) {
      var actors = actorsOf[pids[j]];
      for (var k = 0; k < actors.length; k++) {
        try {
          mp.callPapyrusFunction('method', 'ObjectReference', 'Delete', { type: 'form', desc: mp.getDescFromId(actors[k]) }, []);
          mp.destroyActor(actors[k]);
          gone++;
        } catch (e) {
          return 'taking a character out of the world';
        }
      }
    }
    rlog('saves: ' + gone + ' character form(s) deleted and taken out of the world');
    return null;
  }
  // Whether any of these profiles has a character in the world now; null
  // when that cannot be read.
  function inWorld(pids, on) {
    for (var i = 0; i < pids.length; i++) {
      var got;
      try { got = mp.getActorsByProfileId(pids[i]) || []; } catch (e) { return null; }
      for (var j = 0; j < got.length; j++) { if (on[Number(got[j]) >>> 0]) { return true; } }
    }
    return false;
  }

  /*
    The list, on a turn: at the end of a start (__thornswoodReleaseWaiting)
    and on every turn of the staff live block (__thornswoodReleaseList).
    Each part not yet done runs through its block's release, then 'saves'.
    A list whose every part is done is gone (mark), and the next turn takes
    whatever was merged in since.
  */
  function runList() {
    if (st && PARTS.every(function (p) { return has(st.done, p); })) { st = undefined; listSaid = {}; }
    if (st === null) { st = undefined; }
    if (!read()) { return; }
    if (typeof mp === 'undefined' || !mp || typeof mp.getActorsByProfileId !== 'function') { return; }
    var on = onlineNow();
    if (!on) { sayList('who is in the world could not be read, so the list waits'); return; }
    var here = inWorld(st.profiles, on);
    if (here === null) { sayList('the list\'s characters could not be looked up, so the list waits'); return; }
    if (here) { sayList('a character on the list is in the world, so the list is let go once they leave'); return; }
    var left = [];
    PARTS.forEach(function (part) {
      if (part === 'saves' || has(st.done, part)) { return; }
      if (!releasers[part]) { left.push(part + ' (not up)'); return; }
      if (!applyPart(part)) { left.push(part); }
    });
    if (left.length) { sayList('the list waits on ' + left.join(', ')); return; }
    if (has(st.done, 'saves')) { return; }
    st.savesDone = st.savesDone || {};
    var why = charactersGo(st.profiles, st.savesDone);
    if (why) { sayList('the list waits on ' + why); return; }
    st.done.saves = Date.now();
    listSaid = {};
    mark();
  }
  g.__thornswoodReleaseList = function () {
    try { runList(); }
    catch (e) { sayList('the list stopped: ' + String((e && e.message) || e).replace(/\d{3,}/g, '#')); }
  };

  var liveDone = {};   // profile -> { part: true } done by releaseNow so far
  var liveSaid = {};   // profile -> what was said last about it, so it is said once
  function sayOnce(pid, line) {
    if (liveSaid[pid] === line) { return; }
    liveSaid[pid] = line;
    rlog(line);
  }
  function onlineNow() {
    var on = {};
    try { (mp.get(0, 'onlinePlayers') || []).forEach(function (a) { on[Number(a) >>> 0] = true; }); }
    catch (e) { return null; }
    return on;
  }
  g.__thornswoodReleaseNow = function (profiles) {
    var finished = [];
    if (!fs || !path || !Array.isArray(profiles) || typeof mp === 'undefined' || !mp ||
        typeof mp.getActorsByProfileId !== 'function') { return finished; }
    var on = onlineNow();
    if (!on) { rlog('who is in the world could not be read, so no delete was let go this turn'); return finished; }
    var seen = {};
    profiles.forEach(function (raw) {
      var pid = Number(raw);
      if (!Number.isSafeInteger(pid) || pid <= 0 || seen[pid]) { return; }
      seen[pid] = true;
      var actors;
      try { actors = mp.getActorsByProfileId(pid) || []; }
      catch (e) { sayOnce(pid, 'a deleted character could not be looked up, so it waits'); return; }
      actors = actors.map(function (a) { return Number(a) >>> 0; });
      if (actors.some(function (a) { return on[a]; })) {
        sayOnce(pid, 'a deleted character is in the world, so it is let go once they leave');
        return;
      }
      var A = {};
      actors.forEach(function (a) { A[a] = true; });
      var who = {
        profile: function (n) { return Number(n) === pid; },
        actor: function (n) { return has(A, Number(n) >>> 0); },
        freezeWipeIds: function () { return []; }
      };
      var done = liveDone[pid] || (liveDone[pid] = {});
      var waiting = [];
      PARTS.forEach(function (part) {
        if (part === 'saves' || done[part]) { return; }
        var release = releasers[part];
        if (!release) { waiting.push(part + ' (not running)'); return; }
        var r = null;
        try { r = release(who); }
        catch (e) { waiting.push(part + ' (' + String((e && e.message) || e).replace(/\d{3,}/g, '#') + ')'); return; }
        if (!r || !r.saved) { waiting.push(part + ' (its write did not take)'); return; }
        done[part] = true;
        var out = [];
        for (var k in r.counts) { if (has(r.counts, k) && r.counts[k]) { out.push(k + ' ' + r.counts[k]); } }
        if (out.length) { rlog('a deleted character, ' + part + ': ' + out.join(', ')); }
      });
      if (waiting.length) { sayOnce(pid, 'a deleted character waits on ' + waiting.join(', ')); return; }
      var why = charactersGo([pid], done);
      if (why) { sayOnce(pid, 'a deleted character waits on ' + why); return; }
      rlog('a deleted character is let go');
      delete liveDone[pid];
      delete liveSaid[pid];
      finished.push(pid);
    });
    return finished;
  };

  // Which parts are still waiting once every block has loaded: a block that
  // never got as far as asking is said here, not passed over.
  g.__thornswoodReleaseWaiting = function () {
    g.__thornswoodReleaseList();
    if (!read()) { return []; }
    var left = PARTS.filter(function (p) { return !has(st.done, p); });
    if (left.length) { rlog(left.join(', ') + ' did not let go at this start, so the list runs again on the next turn'); }
    return left;
  };
})();
// ==== end thornswood release of deleted characters ====

