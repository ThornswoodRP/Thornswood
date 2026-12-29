// ==== thornswood staff ====
/*
  WHAT A MODERATOR CAN DO IN THE WORLD. Issue #412, "A moderator has no powers
  in the game at all": a moderator watching somebody break a rule at midnight
  had nothing to press but a Discord role the game never read.

    /kick <person> [why]          ends their session, a few seconds after telling them
    /freeze <person> [why]        holds them where they stand, across a reconnect;
                                  their other characters cannot play meanwhile
    /unfreeze <person>            lets them go
    /bring <person>               moves them to you
    /goto <person>                moves you to them (/goto <place> is still the place teleport)
    /silence <person> [length] [why]   minutes or /ban's length forms; a day at most, 30 minutes unless said
    /unsilence <person>           lets them speak again
                                  (a silence covers all their characters on this server, #4640)
    /warn <person> <why>          tells them, in their chat, that staff have warned them
    /give <person> <item> [count]         puts it in their pack
    /spawn <creature> [count] on <person> and /spawnat <person> <creature> [count]
                                  puts it beside them
    /tp <person> <place or person>        sends them there

  The last three were asked for by Patrick on 28 September. They reuse the
  lookups /give, /spawn and /tp already have (every named item, every named
  actor, every town and named building, or a form id), handed in by handle().
  /give, /spawn and /tp that name no person are left to those branches, which
  is how a playtester's /give iron ore still works.

    /ban <person> <how long> <why>        this one character: 30m, 2h, 3d, 1w, or forever
    /unban <person>                       lifts the ban on this character
    /banaccount <person> <how long> <why> the whole Discord account: every character
                                          on it, and any new one
    /unbanaccount <person>                lifts the ban on the account
    /pk <person> <why>                    the character dies for good (#1010) and is
                                          played on only in the Soul Cairn (#7475)
    /unpk <person or character> <why>     an admin undoes a PK made by mistake
    /note <person> <text>                 kept against them, for staff to read
    /hurt <person> [what]                 a wound, a disease or an agreed loss on
                                          them, for a scene or a yes given out of
                                          character, or what they carry (#1383;
                                          the injury and disease block says what)

  /banish <person> <realm> <how long> <why> and /unbanish <person> hold one
  character in the Misty Grove or Pelagius' Mind for a set time (#9812). The
  banish block (banish.ts) says how; its rows are in this block's book.

  One character or the whole account, and PK, are Patrick's of 28 September
  (#1010). A PK is not a ban: the character is kept rather than deleted, the
  account can make a new character in the slot it freed, and it is quiet:
  only the staff member and the person whose character it was are told,
  nobody else. Since 30 Nov 2026 (#7475, Patrick: "We will use Soul Cairn as
  the place for PKs") the dead one is no longer shut out: its owner plays it
  in the Soul Cairn and nowhere else, which the Soul Cairn block (soul-cairn.ts)
  keeps, so this block no longer ends a dead character's session.

  /unpk is Patrick's of 29 September: the admin role only, never the other
  staff roles, with a reason. The dead character is not in the world, so the
  site finds it (a profile number, the start of its name, or its owner, by
  name or in the world). It comes back into a free slot on its account, and
  when every slot is taken the site says so and nothing changes. The PK
  stays on the site's record with the undo beside it.

  Bans and notes are kept on the site (Patrick, 28 September: "put the bans
  and notes on the site"), through its keyed /api/staff/game routes with the
  door's key, the way /report reaches it. The site leaves a banned person out
  of the door's list and sends the bans with why and until; the sweep below
  ends the session of anybody banned who is online, whenever the ban was
  made, and tells them both. A ban made here also ends their session at once.
  A person for these can be a profile number, so somebody who has left can
  still be banned or noted.

  A person is a name (the start of it is enough while it is unique), the form
  id the crosshair gives, or a profile number. Every one answers the moderator
  in their own chat, tells the person it was done to, writes one line to
  thornswood.log, and writes one line to for-bot/moderation.log, which the
  Discord bot reads and says in the staff channel (bot.py, watch_moderation),
  so there is a record outside the game that a hot reload cannot lose.

  WHO MAY. The staff roles: handle() passes isStaff, which is isDev, which is
  the site's access.dev roles (listed in site/config.example.json) by way of
  devProfiles in allowed.json, plus the admins and the written
  thornswoodDevs list. Anybody else is told "That one is not yours to run."

  WHO IS ASKING, which is the part that makes this safe to ship. The profile id
  a command arrives under is what the voice relay says, and on its own that is
  a claim. So a staff command also needs both of:
    - proven: the voice service checked this connection's join token, and says
      so on every queued command (voice-server.js, commands.push);
    - the join pass (#937, #943): a valid pass for this profile, from an up to
      date launcher, is on hand right now. The site signs one only for the
      account that owns the character.
  Either missing and the command is refused with a sentence that says which.
  No fallback for a launcher or plugin that sends no pass: that is the
  standing rule, and here it is also the security one.
*/
(function () {
  'use strict';
  var g = globalThis;
  var fs = null, path = null, http = null;
  try { fs = require('fs'); path = require('path'); http = require('http'); } catch (e) { }

  var WORDS_STAFF = ['/testroom', '/kick', '/freeze', '/unfreeze', '/bring', '/goto', '/to',
                     '/silence', '/unsilence', '/warn', '/spawnat',
                     '/ban', '/unban', '/note', '/banaccount', '/unbanaccount', '/pk', '/unpk', '/banish', '/unbanish',
                     '/hurt', '/despawn', '/craftstaff', '/downstaff', '/unclaim',
                     '/menustaff', '/watchtrade', '/staffpage'];
  var DESPAWN_REACH = 1500;         // units: about 21 m, the creature beside or near you
  var BAN_SWEEP_MS = 10000;        // how often online people are checked against bans
  var SITE_WAIT_MS = 8000;
  // Everybody's (or a playtester's) words that staff can also aim at a person.
  var AIMED = ['/give', '/spawn', '/tp'];
  var GIVE_MOST = 100000;           // the same caps as /give and /spawn
  var SPAWN_MOST = 40;
  var SPAWN_AWAY = 150;             // units from the person, so it is beside them
  var REFUSED = 'That one is not yours to run.';
  // What a silenced person cannot say through the game server. Plain lines,
  // /me, /do, /w, /s and /ooc are said by the voice service, which holds
  // them back itself, and never reach this server (#4238).
  var SILENCED_WORDS = ['/roll', '/r', '/p', '/f', '/b'];
  var KICK_AFTER_MS = 4000;         // long enough to read the line first
  var FREEZE_EVERY_MS = 1000;
  var FREEZE_SLACK = 64;            // units, a little under a metre
  var FREEZE_SAY_EVERY_MS = 30000;
  var SILENCE_DEFAULT_MIN = 30;
  var SILENCE_MAX_MIN = 24 * 60;
  var SILENCE_PUSH_MS = 30000;      // the voice service is told again this often

  // On globalThis, so a hot reload keeps who is frozen and who is silenced.
  if (!g.__thornswoodStaffState) { g.__thornswoodStaffState = { frozen: {}, silenced: {}, banished: {} }; }
  var state = g.__thornswoodStaffState;
  var restraintGeneration = (g.__thornswoodRestraintGeneration || 0) + 1;
  g.__thornswoodRestraintGeneration = restraintGeneration;
  var restraintFile = null;
  try {
    var restraintSettings = mp.getServerSettings();
    if (!object(restraintSettings) || (restraintSettings.privDir !== undefined &&
        (typeof restraintSettings.privDir !== 'string' || !restraintSettings.privDir))) { throw new Error('private folder settings are invalid'); }
    restraintFile = path.join(restraintSettings.privDir || 'private', 'staff-restraints.json');
  } catch (e) { log('staff restraints: could not establish the private folder: ' + e); }
  var restraintBytes = null, restraintRevision = 0, restraintWipes = [], restraintsReady = false;

  // One private authority. Runtime notice timestamps and ban overlays do not
  // belong in this book. A stale hot-reload closure cannot become its writer.
  function currentRestraints() { return g.__thornswoodRestraintGeneration === restraintGeneration; }
  function object(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function profileKey(k) { return /^[1-9][0-9]*$/.test(k) && Number.isSafeInteger(Number(k)); }
  function vector(v) { return Array.isArray(v) && v.length === 3 && v.every(function (n) { return typeof n === 'number' && Number.isFinite(n); }); }
  function anchor(v) {
    // By a staff member's profile in the game, or from the site's live page
    // by their Discord account, which has no profile: by 0 and byAccount.
    var bySite = object(v) && v.by === 0 && typeof v.byAccount === 'string' && /^\d{5,25}$/.test(v.byAccount);
    if (!object(v) || typeof v.desc !== 'string' || !v.desc || v.desc.length > 512 ||
        !vector(v.pos) || !vector(v.rot) || !(bySite || (Number.isSafeInteger(v.by) && v.by > 0))) {
      throw new Error('invalid freeze anchor');
    }
    var out = { desc: v.desc, pos: v.pos.slice(), rot: v.rot.slice(), by: v.by };
    if (bySite) { out.byAccount = v.byAccount; }
    if (v.pending !== undefined) {
      if (!object(v.pending) || typeof v.pending.desc !== 'string' || !v.pending.desc ||
          v.pending.desc.length > 512 || !vector(v.pending.pos) || !vector(v.pending.rot)) {
        throw new Error('invalid pending movement');
      }
      out.pending = { desc: v.pending.desc, pos: v.pending.pos.slice(), rot: v.pending.rot.slice() };
    }
    return out;
  }
  /* Somebody held in a realm (#9812, banish.ts): which one, until when (0 is
     for good), who by, why, and where they go back to, null until taken there. */
  function banishment(v) {
    if (!object(v) || typeof v.realm !== 'string' || !v.realm || v.realm.length > 100 ||
        !Number.isSafeInteger(v.until) || v.until < 0 || !Number.isSafeInteger(v.by) || !(v.by > 0) ||
        typeof v.why !== 'string' || !v.why || v.why.length > 300) { throw new Error('invalid banishment'); }
    var from = v.from;
    if (from !== null && (!object(from) || typeof from.desc !== 'string' || !from.desc || from.desc.length > 512 ||
        !vector(from.pos) || !vector(from.rot))) { throw new Error('invalid way back from a banishment'); }
    return { realm: v.realm, until: v.until, by: v.by, why: v.why,
             from: from ? { desc: from.desc, pos: from.pos.slice(), rot: from.rot.slice() } : null };
  }
  function restraintDocument(v) {
    if (!object(v) || v.version !== 1 || !Number.isSafeInteger(v.revision) || v.revision < 0 ||
        !object(v.frozen) || !object(v.silenced)) { throw new Error('invalid restraint book'); }
    var wipes = v.clearedWipes === undefined ? [] : v.clearedWipes;
    if (!Array.isArray(wipes) || wipes.some(function (id) { return typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id); }) ||
        new Set(wipes).size !== wipes.length) { throw new Error('invalid freeze-wipe receipts'); }
    // A book written before anybody could be banished names nobody.
    var banished = v.banished === undefined ? {} : v.banished;
    if (!object(banished)) { throw new Error('invalid banishments'); }
    var out = { version: 1, revision: v.revision, frozen: {}, silenced: {}, banished: {}, clearedWipes: wipes.slice() };
    Object.keys(banished).forEach(function (k) {
      if (!profileKey(k)) { throw new Error('invalid banished profile'); }
      out.banished[k] = banishment(banished[k]);
    });
    Object.keys(v.frozen).forEach(function (k) {
      if (!profileKey(k)) { throw new Error('invalid frozen profile'); }
      out.frozen[k] = anchor(v.frozen[k]);
    });
    Object.keys(v.silenced).forEach(function (k) {
      var s = v.silenced[k];
      // By a staff member's profile in the game, or from the site (#9079)
      // by their Discord account, which has no profile: by 0 and byAccount.
      var byProfile = Number.isSafeInteger(s.by) && s.by > 0;
      var bySite = s.by === 0 && typeof s.byAccount === 'string' && /^\d{5,25}$/.test(s.byAccount);
      if (!profileKey(k) || !object(s) || !Number.isSafeInteger(s.until) || s.until <= 0 || !(byProfile || bySite)) {
        throw new Error('invalid silence');
      }
      out.silenced[k] = bySite ? { until: s.until, by: 0, byAccount: s.byAccount } : { until: s.until, by: s.by };
    });
    return out;
  }
  function restraintUnavailable(why) {
    restraintsReady = false;
    log('staff restraints unavailable: ' + why + '. Repair the private book; new admissions and restraint changes are refused.');
  }
  function readRestraintBytes() {
    if (!restraintFile || !fs) { throw new Error('private restraint storage is unavailable'); }
    var bytes = fs.readFileSync(restraintFile);
    if (bytes.length > 4 * 1024 * 1024) { throw new Error('restraint book exceeds 4 MiB'); }
    var text = bytes.toString('utf8');
    if (!Buffer.from(text, 'utf8').equals(bytes)) { throw new Error('restraint book is not UTF-8'); }
    return text;
  }
  function encodeRestraints(doc) {
    var bytes = JSON.stringify(doc);
    if (Buffer.byteLength(bytes, 'utf8') > 4 * 1024 * 1024) { throw new Error('staged restraint book exceeds 4 MiB'); }
    return bytes;
  }
  function acceptRestraints(doc, bytes) {
    state.frozen = doc.frozen; state.silenced = doc.silenced; state.banished = doc.banished;
    restraintRevision = doc.revision; restraintBytes = bytes; restraintsReady = true;
    g.__thornswoodRestraintBookKnown = restraintFile;
    restraintWipes = doc.clearedWipes;
  }
  function loadRestraints() {
    if (!currentRestraints()) { return false; }
    try {
      var bytes;
      try { bytes = readRestraintBytes(); }
      catch (e) {
        if (!e || e.code !== 'ENOENT' || restraintBytes !== null || g.__thornswoodRestraintBookKnown === restraintFile) { throw e; }
        // First upgrade can carry real in-process restraints from the former
        // memory-only module. Validate them before their first durable save.
        var initial = restraintDocument({ version: 1, revision: 0, frozen: state.frozen, silenced: state.silenced });
        bytes = encodeRestraints(initial);
        fs.mkdirSync(path.dirname(restraintFile), { recursive: true });
        try { mp.writeFileWhole(restraintFile, bytes); }
        catch (writeError) { if (readRestraintBytes() !== bytes) { throw writeError; } }
        if (readRestraintBytes() !== bytes) { throw new Error('initial restraint book was not placed'); }
      }
      acceptRestraints(restraintDocument(JSON.parse(bytes)), bytes);
      return true;
    } catch (e) { restraintUnavailable(e); return false; }
  }
  function restraintReady() { return currentRestraints() && (restraintsReady || loadRestraints()); }
  function saveRestraints(change) {
    if (!restraintReady()) { return false; }
    try {
      if (readRestraintBytes() !== restraintBytes) { throw new Error('restraint book changed outside its current writer'); }
      var doc = restraintDocument({ version: 1, revision: restraintRevision + 1, frozen: state.frozen, silenced: state.silenced, banished: state.banished, clearedWipes: restraintWipes });
      change(doc);
      doc = restraintDocument(doc);
      var next = encodeRestraints(doc);
      var writeError = null;
      try { mp.writeFileWhole(restraintFile, next); } catch (e) { writeError = e; }
      var observed = readRestraintBytes();
      if (observed !== next) {
        if (observed !== restraintBytes) { restraintUnavailable('unrecognized write outcome'); }
        log('staff restraints: change was not committed: ' + (writeError || 'the requested bytes were not placed'));
        return false;
      }
      acceptRestraints(doc, next);
      return true;
    } catch (e) { restraintUnavailable(e); return false; }
  }
  /* '' when the change was saved, or the sentence for the staff member who
     asked: in their chat from the game, on the page from the site (#9079). */
  function restraintSaveWhy(change) {
    if (saveRestraints(change)) { return ''; }
    return currentRestraints() ? 'The restraint change could not be saved. No success was recorded; staff must check the private restraint book.'
                               : 'The staff module was reloaded. Use the current command again.';
  }
  function requireRestraintSave(pid, change) {
    var why = restraintSaveWhy(change);
    if (!why) { return true; }
    sayTo(pid, why);
    return false;
  }
  loadRestraints();
  if (typeof g.__thornswoodRelease === 'function') {
    g.__thornswoodRelease('restraints', function (who) {
      if (!restraintReady()) { return { saved: false }; }
      var wipes = who.freezeWipeIds ? who.freezeWipeIds() : [];
      var unseen = wipes.filter(function (id) { return restraintWipes.indexOf(id) === -1; });
      var freezes = Object.keys(state.frozen).filter(function (pid) { return unseen.length || who.profile(pid); });
      var silences = Object.keys(state.silenced).filter(function (pid) { return who.profile(pid); });
      // A way back is a place, so a banishment goes with the freezes at a wipe.
      var banished = Object.keys(state.banished).filter(function (pid) { return unseen.length || who.profile(pid); });
      var saved = true;
      if (freezes.length || silences.length || banished.length || unseen.length) {
        saved = saveRestraints(function (doc) {
          freezes.forEach(function (pid) { delete doc.frozen[pid]; });
          silences.forEach(function (pid) { delete doc.silenced[pid]; });
          banished.forEach(function (pid) { delete doc.banished[pid]; });
          doc.clearedWipes = doc.clearedWipes.concat(unseen);
        });
      }
      return { saved: saved, counts: { freezes: freezes.length, silences: silences.length, banished: banished.length, wipes: unseen.length } };
    });
  }
  // Bans made here, until the door's next list carries them; and who is
  // already on their way out, so the sweep tells them once.
  if (!state.banned) { state.banned = {}; }
  var bansLoadedAt = Date.now();  // old hot-reload overlays have no acknowledgement time
  if (!state.ending) { state.ending = {}; }
  // Characters killed for good here (#1010), until the door's list carries them.
  if (!state.pk) { state.pk = {}; }
  // PKs an admin undid here, so the door's older list does not end them again.
  if (!state.unpk) { state.unpk = {}; }
  // Bans lifted here, so the door's list, which can carry a lifted ban for up
  // to its five minute refresh, does not end their session again meanwhile.
  if (!state.lifted) { state.lifted = {}; }
  migrateScopes(state.banned);
  migrateScopes(state.lifted);

  // Existing hot reloads can carry a single receipt or lift per character.
  function migrateScopes(records) {
    Object.keys(records).forEach(function (pid) {
      var record = records[pid];
      if (!record.scope && record.at === undefined && record.until === undefined) { return; }
      var scopes = {};
      scopes[record.scope || 'account'] = record;
      records[pid] = scopes;
    });
  }
  function recordScope(records, pid, scope, record) {
    if (!records[pid]) { records[pid] = {}; }
    records[pid][scope] = record;
  }
  function forgetScope(records, pid, scope) {
    var scopes = records[pid];
    if (!scopes) { return; }
    delete scopes[scope];
    if (!scopes.account && !scopes.character) { delete records[pid]; }
  }
  function pruneScopes(records, expired) {
    Object.keys(records).forEach(function (pid) {
      var scopes = records[pid];
      Object.keys(scopes).forEach(function (scope) {
        if (expired(scopes[scope])) { forgetScope(records, pid, scope); }
      });
    });
  }

  function settings() {
    try { return mp.getServerSettings() || {}; } catch (e) { return {}; }
  }
  function serverName() {
    return String(settings().thornswoodServer || '').trim().toLowerCase() || 'main';
  }
  /* In for-bot beside private, which the bot reads by a rule on the folder;
     private is SYSTEM's and Administrators' alone (#2321). */
  function recordFile() {
    if (!path) { return ''; }
    var s = settings();
    return path.join(String(s.forBotDir || path.join(path.dirname(String(s.privDir || 'private')), 'for-bot')), 'moderation.log');
  }

  function tell(pid, text) {
    var t = g.__thornswoodToProfile;
    if (t && pid) {
      try { t(pid, text); }
      catch (e) { log('staff: notification could not reach profile ' + pid + ': ' + e); }
    }
  }

  /*
    The answer to whoever asked: a staff member's profile in the game, told
    in their chat, or, for an ask from the site's live page (#9079), a
    function that keeps the sentence for the page.
  */
  function sayTo(caller, text) {
    if (typeof caller === 'function') { caller(String(text)); return; }
    tell(caller, text);
  }
  function online() {
    try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
  }
  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  function nameOf(actorId) {
    try {
      var ap = mp.get(actorId, 'appearance');
      var n = String((ap && ap.name) || '');
      if (n) { return n; }
    } catch (e) { }
    return 'somebody';
  }
  function actorFor(pid) {
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if (profileOf(all[i]) === pid) { return all[i]; }
    }
    return 0;
  }

  function findCharacterNumber(pid) {
    if (!pid) { return { actorId: 0, pid: 0, why: 'Use a character number like #123456789.' }; }
    var actors = Array.from(new Set(online().filter(function (actor) { return profileOf(actor) === pid; })));
    if (actors.length === 1) { return { actorId: actors[0], pid: pid, name: nameOf(actors[0]), why: '' }; }
    if (actors.length > 1) { return { actorId: 0, pid: 0, why: 'The server cannot identify one character for #' + pid + '.' }; }
    var known = false;
    try { known = typeof g.__thornswoodAccountOf === 'function' && !!g.__thornswoodAccountOf(pid); }
    catch (e) { log('staff: offline character lookup failed: ' + e); }
    return known
      ? { actorId: 0, pid: pid, name: 'character #' + pid, why: 'Character #' + pid + ' is not in the world.' }
      : { actorId: 0, pid: 0, why: 'No character found for #' + pid + '.' };
  }

  /*
    Somebody, by what the moderator typed. A profile number first, because it
    is exact and works for somebody who has left (for /unsilence); then the
    social block's finder, the same one the friend and trade keys use (a form
    id, or a name or the start of one).
  */
  function find(want) {
    want = String(want || '').trim();
    if (!want) { return { actorId: 0, pid: 0, why: 'Who?' }; }
    var number = characterNumberFromToken(want);
    if (number !== null) { return findCharacterNumber(number); }
    if (/^\d{3,}$/.test(want)) {
      var n = Number(want);
      var a = actorFor(n);
      if (a) { return { actorId: a, pid: n, name: nameOf(a), why: '' }; }
    }
    var soc = g.__thornswoodSocial;
    var hit = (soc && soc.findPerson) ? soc.findPerson(want)
                                      : { actorId: 0, why: 'Nobody here by that name.' };
    if (hit && hit.actorId) {
      return { actorId: hit.actorId, pid: profileOf(hit.actorId), name: nameOf(hit.actorId), why: '' };
    }
    if (/^\d{3,}$/.test(want)) {
      return { actorId: 0, pid: Number(want), name: 'profile ' + want, why: 'Profile ' + want + ' is not in the world.' };
    }
    return { actorId: 0, pid: 0, ambiguous: !!(hit && hit.ambiguous),
             why: (hit && hit.why) || 'Nobody here by that name.' };
  }

  /* The longest run of words from the front that names exactly one person,
     so "Bjorn Iron-Hand spamming" finds Bjorn Iron-Hand and leaves "spamming". */
  function takePerson(words) {
    var number = characterNumberFromToken(words[0]);
    if (number !== null) {
      var exact = findCharacterNumber(number);
      exact.rest = words.slice(1);
      return exact;
    }
    var first = null;
    for (var n = words.length; n >= 1; n--) {
      var r = find(words.slice(0, n).join(' '));
      if (r.actorId) { r.rest = words.slice(n); return r; }
      if (n === 1) { first = r; }
    }
    first = first || { actorId: 0, pid: 0, why: 'Who?' };
    first.rest = words.slice(1);
    return first;
  }

  /*
    Whether the one asking has proved who they are, or the reason they have
    not. See WHO IS ASKING above.
  */
  function unproven(cmd, pid) {
    if (!cmd || cmd.proven !== true) {
      return 'Staff commands need the chat to have proved who you are, and this ' +
             'connection has not. Close the game, open the Thornswood launcher and ' +
             'press Play.';
    }
    var seen = g.__thornswoodPassSeen;
    var p = seen && seen.passes ? seen.passes[pid] : null;
    if (!p || !(Number(p.x) > Date.now())) {
      return 'Staff commands need your launcher\'s pass, and the server has none for ' +
             'you right now. Leave the Thornswood launcher open while you play; if it ' +
             'still says this in a minute, restart the game from the launcher.';
    }
    return '';
  }

  // Shared boundary for self-only playtest tools and admin utilities. These
  // roles are the command router's existing tiers, including explicit lists.
  // A profile in a message alone never authorizes an action on an actor.
  function authorizeTool(cmd, pid, actorId, tier) {
    if (['playtester','staff','admin'].indexOf(tier) === -1) { return REFUSED; }
    var proof = unproven(cmd,pid);
    if (proof) { return proof; }
    try {
      var roles = g.__thornswoodCommandRoles;
      var policy=g.__thornswoodStaffPermissions;
      var parts=String(cmd.text||'').trim().split(/\s+/), key=policy&&policy.forCommand(String(parts[0]).toLowerCase(),parts);
      if (key ? !policy.allows(pid,key,tier) : !roles || typeof roles[tier] !== 'function' || !roles[tier](pid)) { return REFUSED; }
      if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(actorId) || actorId <= 0 ||
          online().indexOf(actorId) === -1 || Number(mp.get(actorId,'profileId')) !== pid) {
        return 'The command needs your own current character in the world.';
      }
    } catch (e) { return 'The command could not verify your current character and role.'; }
    return '';
  }

  /*
    One line in thornswood.log and one in moderation.log for the bot. extra,
    when given, is more of the same row: the property block's staff presses
    name the building and its hold (#2551).
  */
  function record(did, by, byName, who, whoName, why, minutes, extra) {
    log('staff: ' + byName + ' (profile ' + by + ') ' + did + ' ' + whoName +
        ' (profile ' + who + ')' + (minutes ? ' for ' + minutes + ' minutes' : '') +
        (why ? ': ' + why : ''));
    if (!fs) { return; }
    var row = { at: new Date().toISOString(), server: serverName(), did: did,
                by: by, byName: byName, who: who, whoName: whoName,
                why: String(why || '').slice(0, 300) };
    if (minutes) { row.minutes = minutes; }
    for (var k in (extra || {})) {
      if (Object.prototype.hasOwnProperty.call(extra, k) && !Object.prototype.hasOwnProperty.call(row, k)) { row[k] = extra[k]; }
    }
    try {
      fs.mkdirSync(path.dirname(recordFile()), { recursive: true });
      fs.appendFileSync(recordFile(), JSON.stringify(row) + '\n');
    } catch (e) {
      log('staff: could not write ' + recordFile() + ', so the staff channel will not hear of it: ' + e);
    }
  }

  // Only the proven staff menu calls this reader; it never sends arbitrary log fields.
  // Bound the filesystem read and result size even if the retained file grows.
  function recentRecord(days) {
    var limit = 256 * 1024, most = 250, fd;
    days = Number(days);
    if ([7, 30, 365].indexOf(days) === -1) return { days: 7, rows: [], error: 'Unknown record period.' };
    if (!fs || !path) return { days: days, rows: [], error: 'Staff record unavailable.' };
    try {
      fd = fs.openSync(recordFile(), 'r');
      var size = fs.fstatSync(fd).size, start = Math.max(0, size - limit);
      var buffer = Buffer.alloc(size - start), count = fs.readSync(fd, buffer, 0, buffer.length, start);
      var lines = buffer.subarray(0, count).toString('utf8').split('\n');
      if (start) lines.shift(); // The first line may start partway through a JSON record.
      var cutoff = Date.now() - days * 86400000, rows = [], skipped = 0;
      for (var i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].trim()) continue;
        var row;
        try { row = JSON.parse(lines[i]); } catch (e) { skipped++; continue; }
        if (!row || !Number.isFinite(Date.parse(row.at)) || !row.did) { skipped++; continue; }
        if (Date.parse(row.at) < cutoff) continue;
        if (rows.length >= most) return { days: days, rows: rows, limited: true, skipped: skipped };
        rows.push({ at: row.at, by: String(row.byName || '').slice(0, 80), byProfile: Number(row.by) || 0,
          did: String(row.did).slice(0, 60), who: String(row.whoName || '').slice(0, 80), whoProfile: Number(row.who) || 0,
          why: String(row.why || '').slice(0, 300), minutes: Math.max(0, Number(row.minutes) || 0) });
        // How many pieces a repair for testing touched, on the rows that say it.
        if (Number.isSafeInteger(row.items) && row.items > 0) rows[rows.length - 1].items = row.items;
      }
      return { days: days, rows: rows, limited: start > 0, skipped: skipped };
    } catch (e) {
      if (e && e.code === 'ENOENT') return { days: days, rows: [] };
      return { days: days, rows: [], error: 'Staff record could not be read.' };
    } finally {
      if (fd !== undefined) try { fs.closeSync(fd); } catch (e) { /* no changes to the log */ }
    }
  }

  /*
    WHAT STAFF DO TO SOMEBODY, FROM THE GAME OR FROM THE SITE (#9079).

    The words below (/kick, /silence, /unsilence, /warn) and the site's live
    page (the staff live block, staff-live.ts) both come here, so a kick, a
    silence or a warning is the same act whoever pressed it: the same
    sentence to the person, the same restraint book, the same line in
    moderation.log for the staff channel. by is the staff member's profile
    in the game, or 0 from the site, where they are known by their Discord
    account instead (extra.byId); extra goes on the record as it is. Each
    answers { ok, said }: said is the sentence for the staff member, in
    their chat or on the page.
  */
  function warnPerson(them, reason, by, byName, extra) {
    tell(them.pid, 'A warning from staff: ' + reason + '. Read the rules on thornswood.net; ' +
                   'the next step is being removed from the world.');
    record('warn', by, byName, them.pid, them.name, reason, 0, extra);
    return { ok: true, said: 'Warned ' + them.name + '.' };
  }
  function kickPerson(them, reason, by, byName, extra) {
    var kicked = 'Staff have ended your session' + (reason ? ': ' + reason + '.' : '.') +
                 ' Read the rules on thornswood.net before you come back.';
    tell(them.pid, kicked);
    sessionEnds(them.pid, kicked);
    record('kick', by, byName, them.pid, them.name, reason, 0, extra);
    var gone = them.actorId;
    setTimeout(function () {
      var userId = -1;
      try { userId = mp.getUserByActor(gone); } catch (e) { userId = -1; }
      if (userId === undefined || userId === null || userId < 0) {
        log('staff: could not find the connection of ' + them.name + ' to kick; they had already left');
        return;
      }
      try { mp.kick(userId); } catch (e) { log('staff: could not kick ' + them.name + ': ' + e); }
    }, KICK_AFTER_MS);
    return { ok: true, said: 'Removing ' + them.name + ' from the world.' };
  }
  function silenceDuration(seconds) {
    var mins = Math.floor(seconds / 60), rest = seconds % 60;
    var words = mins ? mins + (mins === 1 ? ' minute' : ' minutes') : '';
    if (rest) words += (words ? ' ' : '') + rest + (rest === 1 ? ' second' : ' seconds');
    return words;
  }
  function silencePerson(them, mins, reason, by, byName, extra) {
    var seconds = Math.round(mins * 60);
    if (seconds < 1 || seconds > SILENCE_MAX_MIN * 60 || !Number.isFinite(seconds)) {
      return { ok: false, said: 'A silence is 1 second to 1 day. Nothing changed.' };
    }
    var until = Date.now() + seconds * 1000;
    var why = restraintSaveWhy(function (doc) {
      doc.silenced[them.pid] = by > 0 ? { until: until, name: them.name, by: by }
                                      : { until: until, by: 0, byAccount: String((extra && extra.byId) || '') };
    });
    if (why) { return { ok: false, said: why }; }
    pushSilenced();
    tell(them.pid, 'Silenced by staff: ' + (seconds % 60 ? silenceDuration(seconds) : seconds / 60 + ' min') + '.' +
                   (reason ? ' Reason: ' + reason + (/[.!?]$/.test(reason) ? '' : '.') : ''));
    record('silence', by, byName, them.pid, them.name, reason, mins, extra);
    return { ok: true, said: 'Silenced ' + them.name + ' for ' + silenceDuration(seconds) + ', on all their characters.' };
  }
  function unsilencePerson(them, by, byName, extra) {
    var hushed = coveringOf(state.silenced, them.pid);
    if (!hushed.length) { return { ok: false, said: them.name + ' is not silenced.' }; }
    var why = restraintSaveWhy(function (doc) { hushed.forEach(function (k) { delete doc.silenced[k]; }); });
    if (why) { return { ok: false, said: why }; }
    pushSilenced();
    tell(them.pid, 'You can speak again.');
    record('unsilence', by, byName, them.pid, them.name, '', 0, extra);
    return { ok: true, said: them.name + ' can speak again.' };
  }

  /*
    An ask from the site's live page (#9079), handed over by the staff live
    block: { act, pid, name, why, minutes, text, byName, byId }. The site
    checked the staff role, fresh from Discord, before it kept the ask, and
    the game server's turn that carried it proved itself with the door's
    key, which is the same trust the take-back asks have (#6271). act is
    kick, warn, silence, unsilence, message or announce. A profile names
    the person: silence and unsilence reach somebody who has left, the
    others need them in the world. Answers { ok, said } and never throws.

    GIVE, HEAL, TELEPORT, FREEZE AND UNFREEZE (Patrick, 16 Dec 2026). Each
    is checked again here before it is done (SITE_RANK, siteRankWhy): the
    rank the site read from Discord for the staff member (byRank) and the
    rank this server's own list gives their Discord account (the door's
    __thornswoodAccountRank) must both be the one the in-game word needs:
    staff for /give and /tp at a person, /freeze and /unfreeze; an admin
    for /heal for somebody. Never on a character of their own account, and
    the person must be in the world, except to unfreeze, which reaches
    somebody who has left as /unfreeze does. Each is then that word's own
    doer, with its refusals: the /give lookup and its count, teleport.ts's
    findPlace with its "Which one" and "No place called that", the frozen
    and Soul Cairn rules a staff move keeps.
  */
  var SITE_RANK = { give: 'staff', heal: 'admin', teleport: 'staff', freeze: 'staff', unfreeze: 'staff', board: 'staff' };
  function siteRankWhy(ask, need) {
    var account = oneLine(ask.byId, 25);
    if (!/^\d{5,25}$/.test(account)) { return 'The site did not say who asked, so nothing was done.'; }
    var listed = null;
    try { listed = typeof g.__thornswoodAccountRank === 'function' ? g.__thornswoodAccountRank(account) : null; }
    catch (e) { listed = null; }
    if (listed === null) {
      return 'This game server\'s list of roles does not name your Discord account, so it cannot check that you are staff here. Nothing was done.';
    }
    var holds = function (rank) { return need === 'admin' ? rank === 'admin' : (rank === 'staff' || rank === 'admin'); };
    if (!holds(String(ask.byRank || '')) || !holds(listed)) {
      return need === 'admin' ? 'Only an admin can heal somebody, the same as /heal for in the game. Nothing was done.' : REFUSED;
    }
    return '';
  }
  /* Keeps what a doer says, for the page. */
  function keeper() {
    var heard = [];
    var keep = function (text) { if (text) { heard.push(String(text)); } };
    keep.said = function () { return heard.join(' '); };
    return keep;
  }
  function fromSiteMore(act, ask, them, byName, extra, reason) {
    var own = '';
    try { own = typeof g.__thornswoodAccountOf === 'function' ? String(g.__thornswoodAccountOf(them.pid) || '') : ''; }
    catch (e) { own = ''; }
    if (own && own === extra.byId) { return { ok: false, said: 'That is a character on your own account. Nothing was done.' }; }
    var keep = keeper();
    if (act === 'unfreeze' || act === 'freeze') {
      if (!restraintReady()) {
        return { ok: false, said: 'Staff restraint authority is unavailable. The private restraint book must be repaired before changing it.' };
      }
      if (act === 'unfreeze') { return { ok: unfreezePerson(them, 0, byName, extra, keep), said: keep.said() }; }
    }
    if (!them.actorId) { return { ok: false, said: them.why || (them.name + ' is not in the world.') }; }
    if (act === 'freeze') { return { ok: freezePerson(them, reason, 0, byName, extra, keep), said: keep.said() }; }
    if (act === 'heal') {
      var heal = g.__thornswoodHeal;
      if (!heal || typeof heal.healPerson !== 'function') { return { ok: false, said: 'Healing is not running on this server.' }; }
      return { ok: heal.healPerson(them, 0, byName, extra, keep), said: keep.said() };
    }
    var look = g.__thornswoodLookups;
    if (act === 'give') {
      if (!look || typeof look.findThing !== 'function') { return { ok: false, said: 'The server has no item list right now. Nothing was given.' }; }
      var want = oneLine(ask.item, 100).toLowerCase();
      if (!want) { return { ok: false, said: 'Give what? Name an item or its form id.' }; }
      var count = Number(ask.count);
      if (!Number.isInteger(count) || count < 1 || count > GIVE_MOST) {
        return { ok: false, said: 'A give is 1 to ' + GIVE_MOST + '. Nothing was given.' };
      }
      return { ok: givePerson(them, want, count, 0, byName, look, extra, keep), said: keep.said() };
    }
    // teleport: to another person in the world, or to a place by /tp's names.
    var dest = null, destName = '';
    var toPid = Number(ask.toPid) || 0;
    if (toPid) {
      if (toPid === them.pid) { return { ok: false, said: 'That is the same person. Nothing was done.' }; }
      var other = findCharacterNumber(toPid);
      if (!other.actorId) { return { ok: false, said: other.why || ('Profile ' + toPid + ' is not in the world.') }; }
      dest = placeOf(other.actorId);
      destName = other.name;
    } else {
      var wanted = oneLine(ask.place, 120);
      if (!wanted) { return { ok: false, said: 'Send them where? Name a place, or pick a person.' }; }
      if (!look || typeof look.findPlace !== 'function') { return { ok: false, said: 'The server cannot look up places right now.' }; }
      var fp = look.findPlace(wanted.toLowerCase());
      if (!fp || !fp.where) { return { ok: false, said: (fp && fp.why) || 'No place called that.' }; }
      dest = { desc: fp.where.desc, pos: fp.where.pos, rot: fp.where.rot || [0, 0, 0] };
      destName = fp.where.town;
    }
    return { ok: sendStaffPerson(them, dest, destName, 0, byName, 'tp', extra, keep), said: keep.said() };
  }
  function oneLine(v, most) {
    return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, most);
  }
  function fromSite(ask) {
    ask = ask || {};
    var act = String(ask.act || '');
    var byName = oneLine(ask.byName, 60) || 'staff';
    var extra = { from: 'site', byId: oneLine(ask.byId, 25) };
    var reason = oneLine(ask.why, 300);
    var text = oneLine(ask.text, 500);
    var more = Object.prototype.hasOwnProperty.call(SITE_RANK, act);
    var policy=g.__thornswoodStaffPermissions, key={give:'items',heal:'progression',teleport:'movement',freeze:'movement',unfreeze:'movement',kick:'kick',warn:'reports',silence:'reports',unsilence:'reports',message:'reports',announce:'world',board:'claims'}[act];
    if(policy&&policy.siteActive()&&key&&!policy.siteAllows(extra.byId,key,SITE_RANK[act]||'staff'))return {ok:false,said:REFUSED};
    if (more && !(policy&&policy.siteActive())) {
      var rankWhy = siteRankWhy(ask, SITE_RANK[act]);
      if (rankWhy) { return { ok: false, said: rankWhy }; }
    }
    // A hold's notice board, to where it stands on Dev (boardFromDev in property.ts, #10727).
    if (act === 'board') {
      var property = g.__thornswoodProperty;
      if (!property || typeof property.boardFromDev !== 'function') { return { ok: false, said: 'The notice boards are not running on this server.' }; }
      return property.boardFromDev(ask.board, reason, byName, extra);
    }
    if (act === 'announce') {
      if (!text) { return { ok: false, said: 'An announcement needs something to say.' }; }
      var all = online(), told = 0;
      for (var i = 0; i < all.length; i++) {
        var p = profileOf(all[i]);
        if (p) { tell(p, 'Announcement from staff: ' + text); told++; }
      }
      record('announce', 0, byName, 0, '', text, 0, extra);
      return { ok: true, said: 'Said to the ' + told + (told === 1 ? ' person' : ' people') + ' in the world.' };
    }
    var them = findCharacterNumber(Number(ask.pid) || 0);
    if (!them.pid) { return { ok: false, said: them.why }; }
    if (!them.actorId && ask.name) { them.name = oneLine(ask.name, 80); }
    if (more) { return fromSiteMore(act, ask, them, byName, extra, reason); }
    if (act === 'unsilence') { return unsilencePerson(them, 0, byName, extra); }
    if (act === 'silence') {
      var mins = ask.seconds === undefined ? Math.floor(Number(ask.minutes) || SILENCE_DEFAULT_MIN) : Number(ask.seconds) / 60;
      if (!(mins >= 1/60 && mins <= SILENCE_MAX_MIN)) {
        return { ok: false, said: 'A silence is 1 second to 1 day. Nothing changed.' };
      }
      return silencePerson(them, mins, reason, 0, byName, extra);
    }
    if (['kick', 'warn', 'message'].indexOf(act) === -1) { return { ok: false, said: 'The game server does not know the ask ' + act + '.' }; }
    if (!them.actorId) { return { ok: false, said: them.why || (them.name + ' is not in the world.') }; }
    if (act === 'kick') { return kickPerson(them, reason, 0, byName, extra); }
    if (act === 'warn') {
      if (!reason) { return { ok: false, said: 'A warning says what they did.' }; }
      return warnPerson(them, reason, 0, byName, extra);
    }
    if (!text) { return { ok: false, said: 'A message needs something to say.' }; }
    tell(them.pid, 'A message from staff, ' + byName + ': ' + text);
    record('message', 0, byName, them.pid, them.name, text, 0, extra);
    return { ok: true, said: 'Sent to ' + them.name + '.' };
  }

  function placeOf(actorId) {
    try {
      var desc = mp.get(actorId, 'worldOrCellDesc'), pos = mp.get(actorId, 'pos'), rot = mp.get(actorId, 'angle');
      if (typeof desc !== 'string' || !desc || !vector(pos) || !vector(rot)) { return null; }
      return { desc: desc, pos: pos.slice(), rot: rot.slice() };
    } catch (e) { return null; }
  }
  function moveTo(actorId, where) {
    mp.set(actorId, 'locationalData', { cellOrWorldDesc: where.desc, pos: where.pos, rot: where.rot });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  }

  function movementIdentity(pid, actor) {
    var native = mp.getNpcAIState(actor), runtime = mp.getActorRuntimeIdentity(actor), user = mp.getUserByActor(actor);
    if (!native || native.profileId !== pid || native.isHuman !== true || native.isConnected !== true ||
        !Number.isSafeInteger(native.lifeGeneration) || native.lifeGeneration < 0 ||
        typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime) || !Number.isInteger(user) || user < 0 ||
        profileOf(actor) !== pid || online().indexOf(actor) < 0) { throw new Error('character identity changed'); }
    var guid = mp.getUserGuid(user);
    if (typeof guid !== 'string' || !guid) { throw new Error('connection identity unavailable'); }
    return { actor: actor, pid: pid, runtime: runtime, life: native.lifeGeneration, user: user, guid: guid };
  }
  function sameMovementIdentity(who) {
    try {
      var now = movementIdentity(who.pid, who.actor);
      return now.runtime === who.runtime && now.life === who.life && now.user === who.user && now.guid === who.guid;
    } catch (e) { return false; }
  }
  function holdPendingMovement(who, caller) {
    sayTo(caller, 'Movement may already have occurred, but its frozen position could not be confirmed and saved. The character is held out until staff check the problem and explicitly /unfreeze ' + who.pid + '.');
    log('staff restraints: profile ' + who.pid + ' has pending movement; no teleport retry or rollback was requested');
    var sentence = 'A staff move could not be confirmed and saved. Staff must resolve your frozen character before you return.';
    if (!sameMovementIdentity(who)) { return; }
    try { sessionEnds(who.pid, sentence); } catch (e) { log('staff restraints: pending-move session notice failed: ' + e); }
    // The notice can call transport code. Recheck the entire connection/life
    // immediately before ending it; never act on a replacement character.
    if (sameMovementIdentity(who)) {
      try { mp.kick(who.user); } catch (e) { log('staff restraints: could not end pending-move connection: ' + e); }
    }
  }
  function samePlace(a, b) {
    return a && b && a.desc === b.desc && a.pos.every(function (n, i) { return n === b.pos[i]; }) &&
      a.rot.every(function (n, i) { return n === b.rot[i]; });
  }
  function moveStaffPerson(mover, movedPid, dest, caller) {
    var frozen, who;
    if (!currentRestraints()) { sayTo(caller, 'The staff module was reloaded. Use the current command again.'); return false; }
    // The dead for good stay in the Soul Cairn (#7475) and the banished in
    // their realm (#9812); anybody else may be brought in.
    var banish = g.__thornswoodBanish;
    var bound = banish ? banish.refuseMove(movedPid, dest.desc) : '';
    if (bound) { sayTo(caller, bound + ' No movement was requested.'); return false; }
    if (!restraintReady()) { sayTo(caller, 'Staff restraint authority is unavailable. No movement was requested.'); return false; }
    frozen = state.frozen[movedPid];
    if (frozen) {
      if (frozen.pending) { sayTo(caller, 'That frozen character already has unresolved movement. Check the problem and explicitly /unfreeze ' + movedPid + '.'); return false; }
      try { who = movementIdentity(movedPid, mover); }
      catch (e) { sayTo(caller, 'The server could not verify that character. No movement was requested.'); return false; }
      if (!requireRestraintSave(caller, function (doc) {
        doc.frozen[movedPid].pending = { desc: dest.desc, pos: dest.pos.slice(), rot: dest.rot.slice() };
      })) { return false; }
      if (!sameMovementIdentity(who)) { holdPendingMovement(who, caller); return false; }
    }
    try { mp.set(mover, 'locationalData', { cellOrWorldDesc: dest.desc, pos: dest.pos, rot: dest.rot }); }
    catch (e) { log('staff: native movement returned an error; checking the actual location: ' + e); }
    var observed = placeOf(mover);
    if (frozen) {
      if (!observed || !sameMovementIdentity(who) || !saveRestraints(function (doc) {
        observed.by = frozen.by;
        if (frozen.byAccount) { observed.byAccount = frozen.byAccount; }
        doc.frozen[movedPid] = observed;
      })) { holdPendingMovement(who, caller); return false; }
    }
    if (!samePlace(observed, dest)) {
      sayTo(caller, 'The requested destination was not confirmed. No successful move was recorded.'); return false;
    }
    // A post-move trail publication failure cannot turn a confirmed move and
    // saved anchor into an apparent refusal that invites duplicate movement.
    try {
      var stuck = g.__thornswoodStuck;
      if (stuck && stuck.resetTrail) { stuck.resetTrail(mover); }
    } catch (e) { log('staff: confirmed movement could not reset the stuck trail: ' + e); }
    return true;
  }

  // ------------------------------------------------- the whole person --
  /*
    A FREEZE AND A SILENCE ARE ON THE PERSON (#4640). They are kept against
    the character staff named, and each character on an account has its own
    profile, so a frozen or silenced person used to come back on another
    character free. The door list's account map (__thornswoodAccountProfiles,
    door.ts) names every character of the account on this server, so a
    restraint on one of them reaches the rest when it is read. Nothing more is
    saved. An account the door list does not know yet stands alone.
  */
  function kinOf(pid) {
    var n = Number(pid) || 0, all = null;
    try { all = typeof g.__thornswoodAccountProfiles === 'function' ? g.__thornswoodAccountProfiles(n) : null; }
    catch (e) { all = null; }
    if (!Array.isArray(all)) { return []; }
    return all.map(Number).filter(function (p) { return p > 0 && p !== n; });
  }
  // The profiles whose entry in book covers pid: its own, then its account's.
  function coveringOf(book, pid) {
    var n = Number(pid) || 0;
    return [n].concat(kinOf(n)).filter(function (p) { return Object.prototype.hasOwnProperty.call(book, p); });
  }
  // The person named and the one asking are the same person on two characters.
  function samePerson(pid, other) {
    return Number(pid) === Number(other) || kinOf(pid).indexOf(Number(other)) !== -1;
  }

  // ------------------------------------------------------------ silence --
  function silencedFor(pid) {
    var now = Date.now(), until = 0;
    coveringOf(state.silenced, pid).forEach(function (k) { until = Math.max(until, state.silenced[k].until); });
    if (now >= until) { return 0; }
    return Math.max(1, Math.ceil((until - now) / 60000));
  }
  /* The same, as the chat box counts it: 4:07. '' when they are not silenced. */
  function silencedClock(pid) {
    var now = Date.now(), until = 0;
    coveringOf(state.silenced, pid).forEach(function (k) { until = Math.max(until, state.silenced[k].until); });
    var left = Math.ceil((until - now) / 1000);
    return left > 0 ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : '';
  }

  /* The whole list to the voice service, which holds back their lines. */
  function pushSilenced() {
    if (!http || !restraintReady()) { return; }
    var now = Date.now();
    var list = {};
    var expired = Object.keys(state.silenced).filter(function (k) { return state.silenced[k].until <= now; });
    if (expired.length) {
      saveRestraints(function (doc) { expired.forEach(function (k) { delete doc.silenced[k]; }); });
      // Pruning can discover a changed or unreadable book. Keep voice's last
      // confirmed list until the private authority can be read again.
      if (!restraintsReady) { return; }
    }
    // Each silence is said for every character of the person's account, so
    // the voice service holds back whichever one they play (#4640).
    var hold = function (p, until) { if (!list[p] || list[p] < until) { list[p] = until; } };
    for (var k in state.silenced) {
      if (!Object.prototype.hasOwnProperty.call(state.silenced, k)) { continue; }
      var until = state.silenced[k].until;
      if (until <= now) { continue; }
      hold(Number(k), until);
      kinOf(k).forEach(function (p) { hold(p, until); });
    }
    var body = JSON.stringify({ profiles: list });
    try {
      var req = http.request({
        host: '127.0.0.1', port: voicePort(), path: '/silenced', method: 'POST', timeout: 2000,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
      }, function (res) { try { res.resume(); } catch (e) { } });
      req.on('error', function () { });
      req.on('timeout', function () { req.destroy(); });
      req.end(body);
    } catch (e) { }
  }

  // ------------------------------------------------------------- freeze --
  /* Anybody frozen who has moved is put back. Kept by profile, so leaving and
     coming back does not undo it. */
  function freezeTick() {
    if (!currentRestraints()) { return; }
    var now = Date.now();
    for (var k in state.frozen) {
      if (!Object.prototype.hasOwnProperty.call(state.frozen, k)) { continue; }
      var f = state.frozen[k];
      if (f.pending) { continue; }
      var a = actorFor(Number(k));
      if (!a) { continue; }
      var here = placeOf(a);
      if (!here) { continue; }
      var dx = here.pos[0] - f.pos[0], dy = here.pos[1] - f.pos[1], dz = here.pos[2] - f.pos[2];
      if (here.desc === f.desc && dx * dx + dy * dy + dz * dz <= FREEZE_SLACK * FREEZE_SLACK) { continue; }
      try { moveTo(a, f); } catch (e) { continue; }
      if (!f.saidAt || now - f.saidAt >= FREEZE_SAY_EVERY_MS) {
        f.saidAt = now;
        tell(Number(k), 'Staff have you frozen in place. Wait here and somebody will talk to you.');
      }
    }
  }

  // ---------------------------------------- give, spawn and tp at a person --
  /* A count as the last word, only when it is a number with something before it. */
  function countOff(words) {
    if (words.length > 1 && /^\d+$/.test(words[words.length - 1])) {
      return { words: words.slice(0, words.length - 1), count: Number(words[words.length - 1]) };
    }
    return { words: words, count: 1 };
  }
  function lower(ws) { return ws.join(' ').trim().toLowerCase(); }
  /* keep as the last word: the spawn stays for good (#2623). */
  function keepOff(words) {
    if (words.length && String(words[words.length - 1]).toLowerCase() === 'keep') {
      return { words: words.slice(0, words.length - 1), keep: true };
    }
    return { words: words, keep: false };
  }

  /*
    What an aimed line asks for, or null when it names no person, which leaves
    it to handle(): "/give iron ore" is a playtester's own /give, "/tp whiterun"
    their own /tp.
  */
  function aimed(word, words) {
    if (word === '/give' || word === '/spawnat') {
      var p = takePerson(words);
      if (!p.actorId || !p.rest.length) {
        if (word === '/spawnat') { return { kind: 'spawn', them: p, want: '' }; }
        if (characterNumberFromToken(words[0]) !== null) {
          return { kind: 'give', them: p, why: p.why || 'Give what? /give #123456789 iron ore.' };
        }
        return null;
      }
      var k = word === '/spawnat' ? keepOff(p.rest) : { words: p.rest, keep: false };
      var c = countOff(k.words);
      return { kind: word === '/give' ? 'give' : 'spawn', them: p, want: lower(c.words), count: c.count, keep: k.keep };
    }
    if (word === '/spawn') {
      // keep may close the line ("/spawn wolf 3 on Bob keep") or the part
      // before on ("/spawn wolf 3 keep on Bob").
      var kEnd = keepOff(words);
      words = kEnd.words;
      var at = -1;
      for (var i = words.length - 2; i >= 1; i--) {
        if (String(words[i]).toLowerCase() !== 'on') { continue; }
        if (at < 0) { at = i; }
        if (characterNumberFromToken(words[i + 1]) !== null) { at = i; break; }
      }
      if (at < 0) { return null; }
      var who = takePerson(words.slice(at + 1));
      var explicit = characterNumberFromToken(words[at + 1]) !== null;
      if (!who.actorId) { return explicit ? { kind: 'spawn', them: who } : null; }
      var kLeft = keepOff(words.slice(0, at));
      var left = countOff(kLeft.words);
      var n = left.count;
      if (who.rest.length === 1 && /^\d+$/.test(who.rest[0])) { n = Number(who.rest[0]); }
      else if (who.rest.length) {
        return explicit ? { kind: 'spawn', them: who, why: 'Use /spawn troll 3 on #123456789.' } : null;
      }
      return { kind: 'spawn', them: who, want: lower(left.words), count: n, keep: kEnd.keep || kLeft.keep };
    }
    if (word === '/tp') {
      var numberAt = words.findIndex(function (token) { return characterNumberFromToken(token) !== null; });
      if (numberAt > 0) {
        var source = takePerson(words.slice(0, numberAt));
        if (!source.actorId || source.rest.length) {
          return { kind: 'tp', them: source, why: source.why || 'Give the character to move, followed by the destination.' };
        }
        return { kind: 'tp', them: source, to: words.slice(numberAt) };
      }
      var t = takePerson(words);
      if (!t.actorId || !t.rest.length) {
        if (numberAt === 0) {
          return { kind: 'tp', them: t, why: t.why || 'Use /tp #123456789 <place or character>, or /goto #123456789.' };
        }
        return null;
      }
      return { kind: 'tp', them: t, to: t.rest };
    }
    return null;
  }

  /* Places a creature beside where, spread round them. The new reference from
     mp.place(base) and then a locationalData move, because createActor's first
     argument is the id the NEW actor gets, not the record to make it from. */
  function spawnBeside(baseId, where, count, keep) {
    // The one placing /spawn uses too, so a fix to it reaches both (#959).
    return placeActors(baseId, where, count, SPAWN_AWAY, true, keep);
  }

  function doAimed(a, pid, actorId, me, look) {
    var them = a.them;
    if (a.why) { tell(pid, a.why); return true; }
    if (!them.actorId) { tell(pid, them.why); return true; }
    if (a.kind === 'tp' && them.pid === pid && state.frozen[pid]) {
      tell(pid, 'Staff have you frozen in place, so you cannot teleport yourself. Ask another staff member to move or release you.');
      return true;
    }

    if (a.kind === 'give') { givePerson(them, a.want, a.count, pid, me, look, undefined, pid); return true; }

    if (a.kind === 'spawn') {
      if (!a.want) {
        tell(pid, 'Spawn what? /spawnat ' + them.name + ' troll, or /spawn troll 3 on ' + them.name + '.');
        return true;
      }
      var beast = look.findBeast(a.want);
      if (!beast.desc && look.byFormId) { beast = look.byFormId(a.want, 'actor') || beast; }
      if (!beast.desc) { tell(pid, beast.why); return true; }
      var baseId = idOf(beast.desc);
      if (!baseId) { tell(pid, beast.name + '\'s plugin is not in this load order.'); return true; }
      var spot = placeOf(them.actorId);
      if (!spot || !spot.desc) { tell(pid, 'The server cannot tell where ' + them.name + ' is right now. Try again.'); return true; }
      var r = spawnBeside(baseId, spot, Math.min(a.count, SPAWN_MOST), a.keep === true);
      if (!r.made) {
        tell(pid, 'Nothing was spawned beside ' + them.name + ': ' + (r.why || 'the server would not place it') + '.');
        log('staff: spawning ' + beast.name + ' beside ' + them.name + ' failed: ' + r.why);
        return true;
      }
      tell(pid, 'Spawned ' + r.made + ' ' + beast.name + ' beside ' + them.name + '.' +
        (a.keep ? ' Kept: it stays, and comes back after it dies.'
                : ' Temporary: when it dies its body lies the usual time, then it is gone, and a restart takes it too. Add keep to make one stay.'));
      if (them.pid !== pid) { tell(them.pid, 'Staff put ' + r.made + ' ' + beast.name + ' beside you.'); }
      record('spawn', pid, me, them.pid, them.name, r.made + ' ' + beast.name, 0);
      return true;
    }

    // tp: another person first, then /tp's own places.
    var dp = takePerson(a.to);
    var dest = null, destName = '';
    if (dp.actorId && !dp.rest.length) {
      dest = placeOf(dp.actorId);
      destName = dp.name;
    } else if (characterNumberFromToken(a.to[0]) !== null) {
      tell(pid, dp.why || 'Use a single character number for the destination.');
      return true;
    } else {
      // Never inside a building the person moved may not pass into (#4935).
      var fp = look.findPlace(lower(a.to), them.actorId, them.pid);
      if (!fp.where) { tell(pid, fp.why); return true; }
      dest = { desc: fp.where.desc, pos: fp.where.pos, rot: fp.where.rot || [0, 0, 0] };
      destName = fp.where.town;
    }
    sendStaffPerson(them, dest, destName, pid, me, 'tp');
    return true;
  }

  /*
    THE DOERS /give, /tp, /freeze AND /unfreeze SHARE WITH THE SITE (#9079).
    Patrick, 16 Dec 2026: give, heal and teleport from the live page, and
    "probably more". pid is the staff member's profile in the game, or 0
    from the site; caller is who hears the answer (sayTo); extra goes on the
    moderation.log row as it is, from 'site' with their Discord account.
    Each answers whether it was done.
  */
  function givePerson(them, want, count, pid, me, look, extra, caller) {
    var hit = look.findThing(want);
    if (!hit.desc && look.byFormId) { hit = look.byFormId(want) || hit; }
    if (!hit.desc) { sayTo(caller, hit.why); return false; }
    var n = Math.min(count, GIVE_MOST), gifts = g.__thornswoodStaffGifts;
    if (!gifts) { sayTo(caller, 'Giving is not running on this server right now. Nothing was given.'); return false; }
    var waits = gifts.hold({ by: pid, byName: me, account: String((extra && extra.byId) || ''), pid: them.pid, name: them.name,
                             item: hit.name, desc: hit.desc, count: n, why: '', back: false });
    if (waits) { sayTo(caller, waits); return true; }
    if (!addItem(them.actorId, hit.desc, n)) {
      sayTo(caller, hit.name + ' is named in this server\'s tables but its plugin is not in the load order, so there is nothing to give.');
      return false;
    }
    sayTo(caller, 'Gave ' + them.name + ' ' + n + ' ' + hit.name + '.');
    if (them.pid !== pid) { tell(them.pid, 'Staff gave you ' + n + ' ' + hit.name + '.'); }
    record('give', pid, me, them.pid, them.name, n + ' ' + hit.name, 0, extra);
    return true;
  }

  function sendStaffPerson(them, dest, destName, pid, me, word, extra, caller) {
    if (caller === undefined) { caller = pid; }
    if (!dest || !dest.desc) { sayTo(caller, 'The server cannot tell where that is right now. Try again.'); return false; }
    if (!moveStaffPerson(them.actorId, them.pid, dest, caller)) { return false; }
    sayTo(caller, (word === 'to' && them.pid === pid ? 'Sent' : 'Sent ' + them.name) + ' to ' + destName + '.');
    if (them.pid !== pid) { tell(them.pid, 'Staff sent you to ' + destName + '.'); }
    record(word, pid, me, them.pid, them.name, 'to ' + destName, 0, extra);
    return true;
  }

  function freezePerson(them, reason, pid, me, extra, caller) {
    if (state.frozen[them.pid] && state.frozen[them.pid].pending) {
      sayTo(caller, 'That frozen character has unresolved movement. Check the problem and explicitly /unfreeze ' + them.pid + ' first.'); return false;
    }
    var spot = placeOf(them.actorId);
    if (!spot || !spot.desc) { sayTo(caller, 'The server cannot tell where ' + them.name + ' is right now. Try again.'); return false; }
    spot.by = pid;
    if (!pid) { spot.byAccount = String((extra && extra.byId) || ''); }
    if (!requireRestraintSave(caller, function (doc) { doc.frozen[them.pid] = spot; })) { return false; }
    tell(them.pid, 'Staff have frozen you in place' + (reason ? ': ' + reason + '.' : '.') +
                   ' Wait here and somebody will talk to you.');
    sayTo(caller, 'Froze ' + them.name + '. Their other characters cannot play until ' +
                  (pid ? '/unfreeze ' + them.name : 'Unfreeze on the Live page') + ' lets them go.');
    record('freeze', pid, me, them.pid, them.name, reason, 0, extra);
    return true;
  }

  function unfreezePerson(them, pid, me, extra, caller) {
    var held = coveringOf(state.frozen, them.pid);
    if (!held.length) { sayTo(caller, them.name + ' is not frozen.'); return false; }
    if (!requireRestraintSave(caller, function (doc) { held.forEach(function (k) { delete doc.frozen[k]; }); })) { return false; }
    tell(them.pid, 'Staff have let you go. You can move again.');
    sayTo(caller, them.name + ' can move again.');
    record('unfreeze', pid, me, them.pid, them.name, '', 0, extra);
    return true;
  }

  function toDestination(words, look, actorId, allowHere) {
    var label = words.join(' ');
    if (allowHere && label.toLowerCase() === 'here') {
      return { place: placeOf(actorId), name: nameOf(actorId) };
    }
    var who = find(label);
    if (who.ambiguous) { return { ambiguous: true }; }
    if (who.actorId) { return { place: placeOf(who.actorId), name: who.name }; }
    if (characterNumberFromToken(words[0]) !== null) { return { why: who.why }; }
    var place = look.findPlace(label.toLowerCase());
    return place.where ? { place: place.where, name: place.where.town } : { why: place.why };
  }

  function canMoveSelf(pid, actorId) {
    if (state.frozen[pid]) {
      tell(pid, 'Staff have you frozen in place. Ask another staff member to move or release you.');
      return false;
    }
    var cuffs = g.__thornswoodCuffs, property = g.__thornswoodProperty;
    if (!cuffs || !cuffs.cuffedBy || !property || !property.lockedJailHere) {
      tell(pid, 'Movement safeguards are unavailable.');
      return false;
    }
    if (cuffs.cuffedBy(actorId) || property.lockedJailHere(actorId, pid)) {
      tell(pid, 'You cannot teleport yourself while cuffed or in a locked jail.');
      return false;
    }
    return true;
  }

  function goToHabitat(cmd,pid,actorId,key) {
    var refusal=authorizeTool(cmd,pid,actorId,'staff'),policy=g.__thornswoodStaffPermissions;
    if(refusal||(policy&&!policy.allows(pid,'movement','staff'))){tell(pid,refusal||REFUSED);return false;}
    var population=g.__thornswoodNpcPopulation;
    var dest=population&&population.staffHabitatDestination&&population.staffHabitatDestination(key);
    var dungeons=g.__thornswoodDungeons;
    if(!dest&&key.startsWith('dungeon:')&&dungeons&&dungeons.staffPopulationDestination)dest=dungeons.staffPopulationDestination(key.slice(8));
    if(!dest){tell(pid,'This habitat has no recorded outdoor destination.');return false;}
    return goToSpot(cmd,pid,actorId,dest,key);
  }

  /* A spot a staff page names, like where an event is. The same rules as /to. */
  function goToSpot(cmd, pid, actorId, dest, label) {
    var refusal = authorizeTool(cmd, pid, actorId, 'staff'), policy = g.__thornswoodStaffPermissions;
    if (refusal || (policy && !policy.allows(pid, 'movement', 'staff'))) { tell(pid, refusal || REFUSED); return false; }
    if (!canMoveSelf(pid, actorId)) return false;
    var me = nameOf(actorId);
    return sendStaffPerson({ actorId: actorId, pid: pid, name: me }, dest, label, pid, me, 'to');
  }

  function toCommand(cmd, words, pid, actorId, look) {
    var refused = authorizeTool(cmd, pid, actorId, 'staff');
    if (refused) { tell(pid, refused); return true; }
    if (!look || !look.findPlace) { tell(pid, 'The server cannot look up places right now.'); return true; }
    if (!words.length) { tell(pid, 'Use /to <place or person> or /to <person> <place, person or here>.'); return true; }

    var me = { actorId: actorId, pid: pid, name: nameOf(actorId) };
    var target = toDestination(words, look, actorId, false);
    var matches = target.name ? [{ who: me, dest: target }] : [];
    var why = target.why, ambiguous = target.ambiguous;
    for (var i = 1; i < words.length; i++) {
      var who = find(words.slice(0, i).join(' '));
      if (!who.actorId && !who.ambiguous) {
        if (i === 1 && characterNumberFromToken(words[0]) !== null) { why = who.why; }
        continue;
      }
      var dest = toDestination(words.slice(i), look, actorId, true);
      if (dest.ambiguous || (who.ambiguous && dest.name)) { ambiguous = true; }
      if (who.actorId && dest.name) { matches.push({ who: who, dest: dest }); }
      else if (who.actorId && dest.why) { why = dest.why; }
    }
    if (matches.length > 1 || ambiguous) {
      tell(pid, 'More than one target matches. Use an exact place name or a character number like #123456789.');
      return true;
    }
    if (!matches.length) { tell(pid, why || 'No destination found.'); return true; }
    var chosen = matches[0];
    if (chosen.who.pid === pid && !canMoveSelf(pid, actorId)) { return true; }
    var destination = chosen.dest.place;
    if (destination && !destination.rot) { destination = { desc: destination.desc, pos: destination.pos, rot: [0, 0, 0] }; }
    sendStaffPerson(chosen.who, destination, chosen.dest.name, pid, me.name, 'to');
    return true;
  }

  // ------------------------------------------------------ bans and notes --
  /*
    One keyed call to the site's /api/staff/game/<what>. done(true, answer)
    on a 200, done(false, why, answer) for anything else, once; the answer
    is null when there was none, and its message, when there is one, is a
    sentence for the staff member (/unpk's). The key goes in a
    header and never the address, like the door's own fetch; door.json names
    the site with /dev on the end on the dev server.
  */
  function siteCall(what, row, done) {
    var once = false;
    function end(ok, v, j, status) { if (!once) { once = true; done(ok, v, j || null,status||0); } }
    var conf = null;
    try {
      conf = JSON.parse(fs.readFileSync(path.join(String(settings().privDir || 'private'), 'door.json'), 'utf8')
                          .replace(/^\uFEFF/, ''));
    } catch (e) { conf = null; }
    if (!conf || !conf.site || !conf.key) { end(false, 'this server has no door.json naming the site'); return; }
    var url;
    try { url = new URL(String(conf.site).replace(/\/+$/, '') + '/api/staff/game/' + what); }
    catch (e) { end(false, 'the site address in door.json is not an address'); return; }
    var lib;
    try { lib = require(url.protocol === 'http:' ? 'http' : 'https'); } catch (e) { end(false, 'no ' + url.protocol); return; }
    var body = JSON.stringify(row);
    var req;
    try {
      req = lib.request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
                   'X-Thornswood-Key': String(conf.key) }
      }, function (resp) {
        var buf = '';
        resp.on('data', function (d) {
          buf += d;
          if (what === 'trade-log' && Buffer.byteLength(buf) > 2 * 1024 * 1024) {
            req.destroy(); end(false, 'the trade log response was too large');
          }
        });
        resp.on('end', function () {
          var j = null;
          try { j = JSON.parse(buf); } catch (e) { j = null; }
          if (resp.statusCode === 200 && j && j.ok) { end(true, j); return; }
          end(false, 'the site answered ' + resp.statusCode + (j && j.error ? ' (' + j.error + ')' : ''), j,resp.statusCode);
        });
      });
    } catch (e) { end(false, String((e && e.message) || e)); return; }
    req.on('error', function (e) { end(false, String((e && e.message) || e)); });
    try { req.setTimeout(SITE_WAIT_MS, function () { req.destroy(); end(false, 'the site took too long'); }); } catch (e) { }
    req.end(body);
  }

  /* "30m", "2h", "3d", "1w", a bare number of minutes, or "forever": minutes,
     0 for good, or -1 when it is none of those. */
  function banLength(word) {
    var w = String(word || '').toLowerCase();
    if (w === 'forever' || w === 'perm' || w === 'permanent' || w === 'permanently') { return 0; }
    var m = /^(\d+)(m|min|mins|h|hr|hrs|d|day|days|w|wk|wks)?$/.exec(w);
    if (!m || !(Number(m[1]) > 0)) { return -1; }
    var u = (m[2] || 'm').charAt(0);
    return Number(m[1]) * (u === 'h' ? 60 : u === 'd' ? 1440 : u === 'w' ? 10080 : 1);
  }
  function untilText(until) {
    if (!(Number(until) > 0)) { return 'for good'; }
    return 'until ' + new Date(Number(until)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }

  /* Every active ban the door's last list carried, and the ones made here since. */
  // Once the site has taken over, a transient missing file during hot reload
  // cannot erase its last confirmed bans either.
  var confirmedBans = state.confirmedBans || (state.confirmedBans = { list: [], requestedAt: 0 });
  var bansRead = { at: 0, list: confirmedBans.list, pk: [], banAt: confirmedBans.requestedAt };
  function readDoor(now) {
    if (now - bansRead.at < BAN_SWEEP_MS) { return; }
    bansRead.at = now;
    var list = null, pk = [], written = 0, bansRequested = 0, hasBanStamp = false;
    try {
      var doc = JSON.parse(fs.readFileSync(path.join(String(settings().privDir || 'private'), 'allowed.json'), 'utf8')
                             .replace(/^\uFEFF/, ''));
      if (doc && Array.isArray(doc.bans) && doc.bans.every(function (ban) { return ban && Array.isArray(ban.profiles); })) {
        list = doc.bans;
      }
      if (doc && Array.isArray(doc.pk)) { pk = doc.pk; }
      written = Date.parse(String((doc && doc.at) || '')) || 0;
      if (list) {
        hasBanStamp = !!doc.bansRequestedAt;
        bansRequested = Date.parse(String(doc.bansRequestedAt || '')) || 0;
      }
    } catch (e) { list = null; pk = []; }
    bansRead.pk = pk;
    bansRead.written = written;
    // The site's confirmed newer request now owns these bans, including a
    // lift made on the site. A late older request or unreadable list does not.
    if (list && bansRequested > confirmedBans.requestedAt && bansRequested <= written && written <= now) {
      bansRead.list = confirmedBans.list = list;
      bansRead.banAt = confirmedBans.requestedAt = bansRequested;
      pruneScopes(state.banned, function (ban) {
        return bansRequested > (Number(ban.at) || bansLoadedAt);
      });
    } else if (list && !hasBanStamp && !confirmedBans.requestedAt) {
      // Read old door files until the first confirmed snapshot arrives. A
      // broken file cannot erase the last known list or its ban-specific time.
      bansRead.list = list;
      bansRead.banAt = written;
    }
    // A lift the door's ban list has caught up with needs remembering no longer.
    pruneScopes(state.lifted, function (lift) { return bansRead.banAt > lift.at; });
    // The same for a PK made or undone here: once the list is newer it says
    // which holds, so a PK an admin undid on the site stops counting here too.
    for (var p in state.pk) {
      if (Object.prototype.hasOwnProperty.call(state.pk, p) && written > (Number(state.pk[p].at) || 0)) { delete state.pk[p]; }
    }
    for (var u in state.unpk) {
      if (Object.prototype.hasOwnProperty.call(state.unpk, u) && written > state.unpk[u].at) { delete state.unpk[u]; }
    }
  }
  /* Every character killed for good (#1010): the door's list and this server's own. */
  function pkNow(now) {
    readDoor(now);
    var out = {};
    for (var i = 0; i < bansRead.pk.length; i++) {
      var d = Number(bansRead.pk[i]);
      if (d > 0 && !(state.unpk[d] && state.unpk[d].at >= (bansRead.written || 0))) { out[d] = true; }
    }
    for (var k in state.pk) {
      if (Object.prototype.hasOwnProperty.call(state.pk, k)) { out[Number(k)] = true; }
    }
    // Those a world event ended, from the moment they died (event-for-good.ts).
    var forGood = g.__thornswoodEventForGood;
    if (forGood) { forGood.endingNow().forEach(function (p) { out[p] = true; }); }
    return out;
  }
  // Account bans govern the whole account. Within one kind, keep the
  // longest active ban; a permanent ban outlasts every timed one.
  function preferredBan(have, next) {
    if (!have) { return next; }
    var account = (have.scope || 'account') === 'account';
    var nextAccount = (next.scope || 'account') === 'account';
    if (account !== nextAccount) { return nextAccount ? next : have; }
    var until = Number(have.until) || 0;
    var nextUntil = Number(next.until) || 0;
    if (until && (!nextUntil || nextUntil > until)) { return next; }
    return have;
  }
  function bansNow(now) {
    readDoor(now);
    var out = {};
    for (var i = 0; i < bansRead.list.length; i++) {
      var b = bansRead.list[i] || {};
      var until = Number(b.until) || 0;
      if (until && until <= now) { continue; }
      var ps = Array.isArray(b.profiles) ? b.profiles : [];
      var scope = String(b.scope || 'account');
      for (var j = 0; j < ps.length; j++) {
        var p = Number(ps[j]);
        if (!(p > 0)) { continue; }
        var lifts = state.lifted[p];
        var lift = lifts && lifts[scope];
        if (lift && lift.at >= bansRead.banAt) { continue; }
        out[p] = preferredBan(out[p], { why: String(b.why || ''), until: until, scope: scope });
      }
    }
    pruneScopes(state.banned, function (ban) { return ban.until && ban.until <= now; });
    Object.keys(state.banned).forEach(function (pid) {
      var scopes = state.banned[pid];
      Object.keys(scopes).forEach(function (scope) {
        out[pid] = preferredBan(out[pid], scopes[scope]);
      });
    });
    return out;
  }

  /* Tell them why and until when, then end the session a few seconds later. */
  function endBanned(pid, actorId, ban, now) {
    if (state.ending[pid] && now - state.ending[pid] < 60000) { return; }
    state.ending[pid] = now;
    var told;
    if (ban.scope === 'character') {
      told = 'Staff have banned this character ' + untilText(ban.until) +
             (ban.why ? ': ' + ban.why : '') + '. Your session is being ended. ' +
             'You can still play your other characters.';
    } else {
      told = 'You are banned from Thornswood ' + untilText(ban.until) +
             (ban.why ? ': ' + ban.why : '') + '. Your session is being ended.';
    }
    tell(pid, told);
    log('staff: ending the session of profile ' + pid + ', ' +
        (ban.scope === 'character' ? 'character ' : '') + 'banned ' + untilText(ban.until));
    endLater(pid, actorId, told);
  }
  /*
    Their game is told the session ends (#1157), on the line its character
    choice reads, so it closes its side and goes back to the choice with the
    sentence. skymp5-client connects again after every disconnect, so the kick
    alone brought the same session straight back. The kick is for a game that
    does not close.
  */
  function sessionEnds(pid, sentence) {
    var line = g.__thornswoodSayLine;
    if (typeof line === 'function' && pid) { line(pid, { end: sentence }); }
  }
  function endLater(pid, actorId, sentence) {
    sessionEnds(pid, sentence);
    setTimeout(function () {
      var userId = -1;
      try { userId = mp.getUserByActor(actorId); } catch (e) { userId = -1; }
      if (userId === undefined || userId === null || userId < 0) { return; }
      try { mp.kick(userId); } catch (e) { log('staff: could not end the session of profile ' + pid + ': ' + e); }
    }, KICK_AFTER_MS);
  }

  /* A character killed for good (#1010): only the one playing it is told,
     and the session ends. Nothing is said to anybody else. */
  /* Another character of somebody frozen (#4640): the freeze holds the
     person where staff froze them, so only that character can be played. */
  function endFrozenKin(pid, actorId, now) {
    if (state.ending[pid] && now - state.ending[pid] < 60000) { return; }
    state.ending[pid] = now;
    var told = 'Staff have frozen another of your characters in place. Your session is being ended. ' +
               'Come back on that character and wait there; somebody will talk to you.';
    tell(pid, told);
    log('staff: ending the session of profile ' + pid + ', whose account has a frozen character (' +
        coveringOf(state.frozen, pid).join(', ') + ')');
    endLater(pid, actorId, told);
  }

  /* Anybody banned, or on another character of somebody frozen, who is
     online, whoever did it and wherever. A character dead for good is not
     ended: the Soul Cairn block puts it in the Soul Cairn (#7475). */
  function banSweep() {
    var now = Date.now();
    var bans = bansNow(now);
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var pid = profileOf(all[i]);
      if (pid && bans[pid]) { endBanned(pid, all[i], bans[pid], now); }
      else if (pid && !state.frozen[pid] && coveringOf(state.frozen, pid).length) { endFrozenKin(pid, all[i], now); }
    }
  }

  function banOrNote(word, words, pid, me, them) {
    if (!them.pid) { tell(pid, them.why); return true; }
    var rest = them.rest || [];
    if (word === '/ban' || word === '/banaccount') {
      var whole = word === '/banaccount';
      if (them.pid === pid) { tell(pid, 'That is you.'); return true; }
      var minutes = banLength(rest[0]);
      var why = rest.slice(1).join(' ').trim();
      if (minutes < 0 || !why) {
        tell(pid, 'Say how long and why: ' + word + ' ' + them.name + ' 3d spamming the market. ' +
                  'How long is 30m, 2h, 3d, 1w or forever. ' +
                  (whole ? '/banaccount bans every character on their account; /ban bans only this one.'
                         : '/ban bans only this character; /banaccount bans every character on their account.'));
        return true;
      }
      siteCall(whole ? 'banaccount' : 'ban', { profileId: them.pid, name: them.name, byProfileId: pid, byName: me,
                                              why: why, minutes: minutes }, function (ok, v) {
        if (!ok) { tell(pid, 'The site did not take the ban, so nothing changed: ' + v + '.'); return; }
        var until = Number(v.until) || 0;
        var covers = whole && Array.isArray(v.profiles) && v.profiles.length ? v.profiles : [them.pid];
        var now = Date.now();
        var ban = { why: why, until: until, scope: whole ? 'account' : 'character', at: now };
        for (var i = 0; i < covers.length; i++) {
          var p = Number(covers[i]);
          if (!(p > 0)) { continue; }
          recordScope(state.banned, p, ban.scope, ban);
          forgetScope(state.lifted, p, ban.scope);
          var a = (p === them.pid && them.actorId) || actorFor(p);
          if (a) { endBanned(p, a, bansNow(now)[p], now); }
        }
        tell(pid, whole
          ? ('Banned ' + them.name + '\'s whole account, every character on it and any new one, ' + untilText(until) + '.')
          : ('Banned the character ' + them.name + ' ' + untilText(until) + '. Their other characters can still play.'));
        if (whole) { record('banaccount', pid, me, them.pid, them.name, untilText(until) + ': ' + why, 0); }
        else { record('ban', pid, me, them.pid, them.name, untilText(until) + ': ' + why, 0); }
      });
      return true;
    }
    if (word === '/unban' || word === '/unbanaccount') {
      var wholeU = word === '/unbanaccount';
      siteCall(wholeU ? 'unbanaccount' : 'unban', { profileId: them.pid, name: them.name, byProfileId: pid, byName: me },
        function (ok, v) {
          if (!ok) { tell(pid, 'The site did not take that, so nothing changed: ' + v + '.'); return; }
          var now = Date.now();
          var covers = wholeU && Array.isArray(v.profiles) && v.profiles.length ? v.profiles : [them.pid];
          for (var i = 0; i < covers.length; i++) {
            var p = Number(covers[i]);
            var scope = wholeU ? 'account' : 'character';
            forgetScope(state.banned, p, scope);
            delete state.ending[p];
            // The door's list can still carry it for a few minutes.
            if (v.was) { recordScope(state.lifted, p, scope, { at: now }); }
          }
          if (wholeU) {
            tell(pid, v.was ? ('The ban on ' + them.name + '\'s account is lifted.') : (them.name + '\'s account was not banned.'));
          } else {
            tell(pid, v.was ? ('The ban on the character ' + them.name + ' is lifted.') : ('The character ' + them.name + ' was not banned.'));
          }
          if (v.was && wholeU) { record('unbanaccount', pid, me, them.pid, them.name, '', 0); }
          else if (v.was) { record('unban', pid, me, them.pid, them.name, '', 0); }
        });
      return true;
    }
    if (word === '/pk') {
      if (them.pid === pid) { tell(pid, 'That is you.'); return true; }
      var whyPk = rest.join(' ').trim();
      if (!whyPk) {
        tell(pid, 'Say why: /pk ' + them.name + ' died in the siege of Whiterun. The character dies for good: ' +
                  'its owner can play it only in the Soul Cairn, and nobody else is told.');
        return true;
      }
      siteCall('pk', { profileId: them.pid, name: them.name, byProfileId: pid, byName: me, why: whyPk },
        function (ok, v) {
          if (!ok) { tell(pid, 'The site did not take the PK, so nothing changed: ' + v + '.'); return; }
          state.pk[them.pid] = { at: Number(v.at) || Date.now() };
          if (v.was) { tell(pid, them.name + ' was already dead for good.'); return; }
          tell(pid, them.name + ' is dead for good. The character can be played only in the Soul Cairn, ' +
                    'where it is taken now if it is in the world; their account can make a new one. ' +
                    'What it carried stays where it fell, and its home is free for anybody to claim. Nobody else was told.');
          record('pk', pid, me, them.pid, them.name, whyPk, 0);
          // The Soul Cairn block's next tick takes them there (#7475).
        });
      return true;
    }
    var text = rest.join(' ').trim();
    if (!text) { tell(pid, 'Note what? /note ' + them.name + ' <what staff should know>.'); return true; }
    siteCall('note', { profileId: them.pid, name: them.name, byProfileId: pid, byName: me, text: text },
      function (ok, v) {
        if (!ok) { tell(pid, 'The site did not keep the note: ' + v + '.'); return; }
        tell(pid, 'Noted against ' + them.name + '. Staff see it on the site.');
        record('note', pid, me, them.pid, them.name, text, 0);
      });
    return true;
  }

  /*
    A character a world event ended, by its owner's yes (event-for-good.ts):
    /pk with the event in the staff member's place, so the record on the site,
    the log and /unpk are the same. done(true), or done(false, why).
  */
  function endForGood(pid, who, eventName, done) {
    var why = 'Died in ' + eventName + ', after its owner said yes to that';
    siteCall('pk', { profileId: pid, name: who, event: eventName, why: why }, function (ok, v) {
      if (!ok) { done(false, v); return; }
      state.pk[pid] = { at: Number(v.at) || Date.now() };
      if (!v.was) { record('pk', 0, eventName, pid, who, why, 0); }
      done(true);
    });
  }

  /*
    A character an event ended, given back by the staff member who pressed for
    it (event-crash-prayer.ts, Patrick, 27 Dec 2026): the site's undo, which
    for this one row asks for whoever may /pk and not the admin role, and only
    of a death an event made. done(true or false, a sentence for them).
  */
  function giveBack(pid, byPid, why, done) {
    var by = nameOf(actorFor(byPid));
    siteCall('unpk', { byProfileId: byPid, byName: by, characterProfileId: pid, why: why, event: true }, function (ok, v, j) {
      if (!ok) { done(false, j && j.message ? String(j.message) : 'The site did not take it, so nothing changed: ' + v + '.'); return; }
      var name = String(v.name || '') || 'profile ' + pid;
      if (!v.was) { done(false, name + ' is not dead for good, so there was nothing to undo.'); return; }
      delete state.pk[pid];
      state.unpk[pid] = { at: Date.now() };
      record('unpk', byPid, by, pid, name, why, 0);
      done(true, name + ' is given back, and wakes in a temple.');
    });
  }

  /*
    /unpk <person or character> <why> (#1010, Patrick, 29 September): an
    admin undoes a PK made by mistake. The admin role only; the site asks
    Discord again and refuses anybody else with the same line. The dead
    character is not in the world, so a profile number or a person in the
    world is sent as that, and anything else as the words, for the site to
    find by the dead character's name or its owner's.
  */
  var ONLY_ADMIN = 'Only an admin can undo a PK.';
  function unpk(words, pid, me) {
    var adm = g.__thornswoodIsAdmin;
    var isAdm = true;
    try { if(g.__thornswoodStaffPermissions)isAdm=g.__thornswoodStaffPermissions.allows(pid,'ban','admin');else if (typeof adm === 'function') { isAdm = !!adm(pid); } } catch (e) { isAdm = false; }
    if (!isAdm) {
      tell(pid, ONLY_ADMIN);
      log('staff: /unpk refused profile ' + pid + ', who is staff but not an admin');
      return true;
    }
    var row = { byProfileId: pid, byName: me };
    var why = '';
    var exact = characterNumberFromToken(words[0]);
    if (exact !== null) {
      if (!exact) { tell(pid, 'Use a character number like #123456789.'); return true; }
      row.characterProfileId = exact;
      why = words.slice(1).join(' ').trim();
    } else if (/^\d{3,}$/.test(words[0])) {
      row.profileId = Number(words[0]);
      why = words.slice(1).join(' ').trim();
    } else {
      var them = takePerson(words);
      if (them.actorId && them.pid) {
        row.personProfileId = them.pid;
        row.personName = them.name;
        why = (them.rest || []).join(' ').trim();
      } else {
        row.words = words.slice(0, 40);
      }
    }
    if (!row.words && !why) {
      tell(pid, 'Say why: /unpk ' + words[0] + ' made by mistake. The character comes back from the dead, ' +
                'and the PK stays on the record with your reason beside it.');
      return true;
    }
    if (why) { row.why = why; }
    siteCall('unpk', row, function (ok, v, j) {
      if (!ok) {
        tell(pid, (j && j.message) ? String(j.message) : ('The site did not undo the PK, so nothing changed: ' + v + '.'));
        return;
      }
      var p = Number(v.profileId) || 0;
      var name = String(v.name || '') || ('profile ' + p);
      if (!v.was) { tell(pid, name + ' is not dead for good, so there was nothing to undo.'); return; }
      delete state.pk[p];
      delete state.ending[p];
      state.unpk[p] = { at: Date.now() };
      tell(pid, name + ' is no longer dead for good and can be played again from a free slot, ' +
                'back where it was before the Soul Cairn, with what is left of its pack and every claim nobody has made since. The PK stays on the record with your reason beside it.');
      record('unpk', pid, me, p, name, String(v.why || why), 0);
    });
    return true;
  }

  // ------------------------------------------------------------ command --
  /*
    Called from handle() with the queued command, its word and parts, the
    profile and actor it came from, isStaff, and /give's, /spawn's and /tp's
    lookups (findThing, findBeast, byFormId, findPlace). True when this
    answered the line, false to let handle() carry on.
  */
  // #4302. Skyrim's own test room has no return door. Keep the origin
  // on the character so a second visit or server restart cannot strand them.
  function testRoom(pid, actorId, words) {
    if (serverName() !== 'dev') { tell(pid, 'The test room is only on Dev.'); return; }
    if (!actorId || !canMoveSelf(pid, actorId)) { return; }
    var room = '32ae7:Skyrim.esm', key = 'private.thornswoodTestRoomReturn';
    var here = placeOf(actorId);
    if (!here) { tell(pid, 'Your current location could not be read.'); return; }
    var inside = here.desc.toLowerCase() === room.toLowerCase();
    var back = words.length === 1 && String(words[0]).toLowerCase() === 'back';
    if (words.length && !back) { tell(pid, 'Use /testroom or /testroom back.'); return; }
    if (inside !== back) {
      tell(pid, inside ? 'You are already here. Use /testroom back.' : 'You are outside the test room.');
      return;
    }
    // Skyrim.esm 32afb, the XMarkerHeading in QASmoke. Face the benches.
    var dest = { desc: room, pos: [2496, 2304, 6976], rot: [0, 0, 180] };
    try {
      if (back) {
        dest = mp.get(actorId, key);
        if (!dest || typeof dest.desc !== 'string' || !dest.desc || !vector(dest.pos) || !vector(dest.rot)) {
          tell(pid, 'There is no return spot. Use /tp to leave.');
          return;
        }
      } else {
        mp.set(actorId, key, here);
        if (!samePlace(mp.get(actorId, key), here)) { tell(pid, 'Could not save your return spot.'); return; }
      }
    } catch (error) { tell(pid, 'The return spot is unavailable.'); return; }
    if (!moveStaffPerson(actorId, pid, dest, pid)) { return; }
    tell(pid, back ? 'Back where you left.' : 'In the test room. Use /testroom back to return.');
    record('testroom', pid, nameOf(actorId), pid, nameOf(actorId), back ? 'back' : 'enter', 0);
  }

  function command(cmd, word, parts, pid, actorId, isStaff, look) {
    if (!currentRestraints()) { tell(pid, 'The staff module was reloaded. Use the current command again.'); return true; }
    if (word === '/to') { return toCommand(cmd, parts.slice(1), pid, actorId, look); }
    if (SILENCED_WORDS.indexOf(word) !== -1) {
      var left = silencedClock(pid);
      if (!left) { return false; }
      tell(pid, 'Silenced: ' + left + ' left. Not sent.');
      return true;
    }
    var isAimed = AIMED.indexOf(word) !== -1;
    if (!isAimed && WORDS_STAFF.indexOf(word) === -1) { return false; }

    var staff = false;
    var policy=g.__thornswoodStaffPermissions, permission=policy&&policy.forCommand(word,parts);
    try { staff = permission?policy.allows(pid,permission,'staff'):!!isStaff(pid); } catch (e) { staff = false; }
    var words = parts.slice(1);
    if(policy&&word==='/staffpage')staff=policy.canStaff(pid);
    if(policy&&word==='/craftstaff'&&String(words[0]).toLowerCase()==='pick')staff=policy.allows(pid,'progression','staff')||policy.allows(pid,'items','staff');

    // /give, /spawn and /tp at a person are staff's; anything else is left.
    if (isAimed) {
      if (!staff || !look) {
        var explicit = words.some(function (token, i) {
          return characterNumberFromToken(token) !== null &&
            (word === '/tp' || (word === '/give' && i === 0) ||
             (word === '/spawn' && i > 1 && String(words[i - 1]).toLowerCase() === 'on'));
        });
        if (!explicit) { return false; }
        tell(pid, staff ? 'The server cannot run this targeted command right now.' : REFUSED);
        return true;
      }
      var am = aimed(word, words);
      if (!am) { return false; }
      if(permission&&!policy.allows(pid,permission,'staff')){tell(pid,REFUSED);return true;}
      var whyA = unproven(cmd, pid);
      if (whyA) {
        tell(pid, whyA);
        log('staff: ' + word + ' refused profile ' + pid + ', ' +
            (cmd && cmd.proven === true ? 'no join pass on hand' : 'the voice service did not prove the connection'));
        return true;
      }
      return doAimed(am, pid, actorId, actorId ? nameOf(actorId) : ('profile ' + pid), look);
    }

    // /goto a place is the playtester teleport in handle(); only a person is ours.
    var gotoPerson;
    if (word === '/goto') {
      if (characterNumberFromToken(words[0]) !== null) {
        if (staff) { gotoPerson = takePerson(words); }
      } else {
        if (!staff || !words.length) { return false; }
        gotoPerson = takePerson(words);
        if (!gotoPerson.actorId || gotoPerson.rest.length) { return false; }
      }
    }

    if (!staff && word === '/menustaff') {
      var menu=g.__thornswoodServerMenu;
      if(menu&&!unproven(cmd,pid)&&(menu.isCouncil(pid)||(policy&&policy.canStaff(pid))))return menu.command(words,pid,actorId,actorId?nameOf(actorId):'Council',cmd);
    }
    if (!staff) {
      tell(pid, REFUSED);
      log('staff: ' + word + ' refused profile ' + pid + ', who is not staff');
      return true;
    }
    var why = unproven(cmd, pid);
    if (why) {
      tell(pid, why);
      log('staff: ' + word + ' refused profile ' + pid + ', ' +
          (cmd && cmd.proven === true ? 'no join pass on hand' : 'the voice service did not prove the connection'));
      return true;
    }

    if (word === '/testroom') { testRoom(pid, actorId, words); return true; }
    var me = actorId ? nameOf(actorId) : ('profile ' + pid);
    if (['/freeze', '/unfreeze', '/silence', '/unsilence', '/banish', '/unbanish'].indexOf(word) !== -1 && !restraintReady()) {
      tell(pid, 'Staff restraint authority is unavailable. The private restraint book must be repaired before changing it.');
      return true;
    }
    if (word === '/goto' && state.frozen[pid]) {
      tell(pid, 'Staff have you frozen in place, so you cannot teleport yourself. Ask another staff member to move or release you.');
      return true;
    }
    /*
      /DESPAWN: TAKE A SPAWNED CREATURE OUT FOR GOOD (#2623). Djinn, 17 Oct:
      a creature made with keep stays and comes back, and staff need a way
      to end that once it is no longer wanted. Takes no person: it is the
      spawned creature nearest you, within DESPAWN_REACH and in your own cell
      or worldspace, alive or dead, kept or not. Only something a spawn
      command made (the NPC population's commanded rule), never a creature
      or a person the world put there. removeSpawned does the removal, the
      same one a temporary spawn gets, so it does not come back at a restart.
    */
    if (word === '/despawn') {
      var here = actorId ? placeOf(actorId) : null;
      if (!here || !here.desc) { tell(pid, 'The server cannot tell where you are right now. Try again.'); return true; }
      var pop = g.__thornswoodNpcPopulation;
      var made = (pop && pop.spawned) ? pop.spawned() : [];
      var best = null, bestD = DESPAWN_REACH * DESPAWN_REACH;
      for (var di = 0; di < made.length; di++) {
        var at = placeOf(made[di].id);
        if (!at || at.desc !== here.desc) { continue; }
        var dx = at.pos[0] - here.pos[0], dy = at.pos[1] - here.pos[1], dz = at.pos[2] - here.pos[2];
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= bestD) { best = made[di]; bestD = d2; }
      }
      if (!best) { tell(pid, 'No spawned creature within about 20 metres of you. Stand next to it and try again.'); return true; }
      var what = 'creature';
      try { what = (look && look.beastName && look.beastName(String(mp.get(best.id, 'baseDesc') || ''))) || what; } catch (eName) { }
      if (!removeSpawned(best.id)) { tell(pid, 'The ' + what + ' could not be removed. The server log says why.'); return true; }
      tell(pid, 'Removed the ' + (best.keep ? 'kept ' : '') + what + ' nearest you, for good. It does not come back.');
      record('despawn', pid, me, 0, '', (best.keep ? 'kept ' : '') + what + ' ' + best.id.toString(16), 0);
      return true;
    }
    // The crafting card on the Office tab of the Esc menu (#3167): the staff crafting block answers it.
    if (word === '/craftstaff') {
      var craft = g.__thornswoodStaffCraft;
      if (!craft || !craft.command) {
        tell(pid, 'The staff crafting tools are not running on this server. Say so in the dev channel.');
        return true;
      }
      return craft.command(words, pid, actorId, me, look);
    }
    // Who is down, on the Office tab of the Esc menu (#6409): the staff down block answers it.
    if (word === '/downstaff') {
      var downs = g.__thornswoodStaffDown;
      if (!downs || !downs.command) {
        tell(pid, 'The staff down tools are not running on this server. Say so in the dev channel.');
        return true;
      }
      return downs.command(words, pid, actorId, me);
    }
    // The Esc menu's XP and Rest tabs (the Server Mechanics package, 14 Dec 2026): the server menu block answers it.
    if (word === '/menustaff') {
      var menu = g.__thornswoodServerMenu;
      if (!menu || !menu.command) {
        tell(pid, 'The Esc menu\'s settings are not running on this server. Say so in the dev channel.');
        return true;
      }
      return menu.command(words, pid, actorId, me, cmd);
    }
    // The people pages under Staff on the Esc menu: the staff pages block answers it.
    if (word === '/staffpage') {
      var pages = g.__thornswoodStaffPeople;
      if (!pages || !pages.command) {
        tell(pid, 'The staff pages are not running on this server.');
        return true;
      }
      return pages.command(words, pid, actorId, me);
    }
    if (!words.length) {
      tell(pid, word + ' who? ' + word + ' <name or #character number>.');
      return true;
    }
    if (word === '/spawnat') {
      if (!look) { tell(pid, 'The server has no creature list to spawn from right now.'); return true; }
      return doAimed(aimed(word, words), pid, actorId, me, look);
    }
    if (word === '/unpk') { return unpk(words, pid, me); }
    /*
      /UNCLAIM: END SOMEBODY'S CLAIM FROM ANYWHERE (#7471). Patrick, 28 Nov:
      "staff to be able to unclaim people's storages properties and farms".
      /unclaim <who> says what they hold; /unclaim <who> property, farm,
      storage or all ends that part, the way they would give it up on K: a
      building's doors unlock and what is inside stays, a farm's ground is
      free, storage opens for anybody with what is in it left in it. A
      profile number reaches somebody who is not in the world. One line in
      the staff log for each, which the bot says in the staff channel.
    */
    if (word === '/unclaim') {
      var propU = g.__thornswoodProperty;
      if (!propU || typeof propU.unclaimFor !== 'function') {
        tell(pid, 'Property is not running on this server right now. Say so in the dev channel.');
        return true;
      }
      var whoU = takePerson(words);
      if (!whoU.pid) { tell(pid, whoU.why); return true; }
      var kindU = String((whoU.rest && whoU.rest[0]) || '').toLowerCase();
      if (kindU && ['property', 'farm', 'storage', 'all'].indexOf(kindU) === -1) {
        tell(pid, '/unclaim ' + whoU.name + ' property, farm, storage or all.');
        return true;
      }
      var gotU = propU.unclaimFor(whoU.pid, kindU);
      if (!kindU) {
        tell(pid, gotU.held.length
          ? whoU.name + ' holds ' + gotU.held.join('; ') + '. /unclaim ' + whoU.name + ' property, farm, storage or all ends it.'
          : whoU.name + ' holds nothing.');
        return true;
      }
      for (var ui = 0; ui < gotU.ended.length; ui++) {
        record('unclaim', pid, me, whoU.pid, whoU.name, gotU.ended[ui], 0);
      }
      var saidU = gotU.ended.length ? 'Ended ' + whoU.name + '\'s claim on ' + gotU.ended.join('; ') + '. It is in the staff log.'
                                    : (gotU.failed.length ? '' : whoU.name + ' holds no ' + (kindU === 'all' ? 'claim' : kindU) + '.');
      if (gotU.failed.length) { saidU += (saidU ? ' ' : '') + gotU.failed.join(' '); }
      tell(pid, saidU);
      return true;
    }
    if (word === '/ban' || word === '/unban' || word === '/note' ||
        word === '/banaccount' || word === '/unbanaccount' || word === '/pk') {
      return banOrNote(word, words, pid, me, takePerson(words));
    }
    // Held in a realm for a set time (#9812): the banish block answers it.
    if (word === '/banish' || word === '/unbanish') {
      if (!g.__thornswoodBanish) { tell(pid, 'Banishing is not running on this server right now. Nothing was done.'); return true; }
      return g.__thornswoodBanish.command(word, pid, me, takePerson(words));
    }
    var them = gotoPerson || takePerson(words);
    if (gotoPerson && gotoPerson.actorId && gotoPerson.rest.length) {
      tell(pid, 'Use a single character number for the destination.');
      return true;
    }
    var reason = (them.rest || []).join(' ').trim();

    // Never lifted by the person it is on (#4932): a silenced person's slash
    // commands still reach here and a frozen one can still type, so naming
    // yourself is refused the way /silence and /freeze refuse it.
    if (word === '/unsilence') {
      if (!them.pid) { tell(pid, them.why); return true; }
      if (samePerson(pid, them.pid)) { tell(pid, 'That is you.'); return true; }
      tell(pid, unsilencePerson(them, pid, me).said);
      return true;
    }
    if (word === '/unfreeze') {
      if (!them.pid) { tell(pid, them.why); return true; }
      if (samePerson(pid, them.pid)) { tell(pid, 'That is you.'); return true; }
      unfreezePerson(them, pid, me, undefined, pid);
      return true;
    }
    if (word === '/silence') {
      if (!them.pid) { tell(pid, them.why); return true; }
      if (samePerson(pid, them.pid)) { tell(pid, 'That is you.'); return true; }
      var mins = SILENCE_DEFAULT_MIN;
      var rest = them.rest || [];
      if (rest.length) {
        var time = /^(?:(\d+)m)?(?:(\d+)s)$/.exec(rest[0]);
        var length = time ? (Number(time[1] || 0) * 60 + Number(time[2])) / 60 : banLength(rest[0]);
        if (length > 0 && Number.isFinite(length)) {
          mins = Math.min(SILENCE_MAX_MIN, length);
          reason = rest.slice(1).join(' ').trim();
        } else if (/^[+-]?(?:\d|\.)/.test(rest[0]) || length === 0) {
          tell(pid, 'That silence length is not valid. Use minutes, 30m, 1m30s, 45s, 2h or 1d; a day at most. Nothing changed.');
          return true;
        }
      }
      var hushedNow = silencePerson(them, mins, reason, pid, me);
      tell(pid, hushedNow.said + (hushedNow.ok ? ' /unsilence ' + them.name + ' ends it sooner.' : ''));
      return true;
    }

    // Everything below needs the person in the world.
    if (!them.actorId) { tell(pid, them.why); return true; }

    if (word === '/hurt') {
      var hurt = g.__thornswoodHurt;
      if (!hurt || !hurt.staff) { tell(pid, 'Wounds and disease are not running on this server.'); return true; }
      var hurtSaid = hurt.staff(them.actorId, them.rest || [], me);
      tell(pid, them.name + ': ' + hurtSaid.staff);
      if (hurtSaid.them) { tell(them.pid, hurtSaid.them); }
      if ((them.rest || []).length) { record('hurt', pid, me, them.pid, them.name, reason, 0); }
      return true;
    }

    if (word === '/warn') {
      if (!reason) { tell(pid, 'Warn them about what? /warn ' + them.name + ' <what they did>.'); return true; }
      tell(pid, warnPerson(them, reason, pid, me).said);
      return true;
    }
    if (word === '/kick') {
      if (them.pid === pid) { tell(pid, 'That is you.'); return true; }
      tell(pid, kickPerson(them, reason, pid, me).said);
      return true;
    }
    if (word === '/freeze') {
      if (samePerson(pid, them.pid)) { tell(pid, 'That is you.'); return true; }
      freezePerson(them, reason, pid, me, undefined, pid);
      return true;
    }
    /*
      /WATCHTRADE: the trade somebody is in, as it happens. It shows what the
      trade log shows, so it is held by the same permission. The two are not
      told, and every watch is on the staff record (Patrick, 21 Dec).
    */
    if (word === '/watchtrade') {
      if (!policy || !policy.allows(pid, 'trade', 'admin')) { tell(pid, REFUSED); return true; }
      if (them.pid === pid) { tell(pid, 'That is you.'); return true; }
      var trading = g.__thornswoodTrade;
      if (!actorId || !trading) { tell(pid, 'Trading is not running on this server.'); return true; }
      var seen = trading.watch(actorId, them.actorId);
      if (seen.why) { tell(pid, seen.why); return true; }
      record('watchtrade', pid, me, them.pid, them.name, 'with ' + nameOf(seen.a === them.actorId ? seen.b : seen.a), 0);
      return true;
    }
    if (word === '/bring' || word === '/goto') {
      if (them.pid === pid) { tell(pid, 'That is you.'); return true; }
      if (!actorId) {
        tell(pid, 'The server cannot find your character right now. Give it a moment and try again.');
        return true;
      }
      var mover = (word === '/bring') ? them.actorId : actorId;
      var dest = placeOf(word === '/bring' ? actorId : them.actorId);
      if (!dest || !dest.desc) { tell(pid, 'The server cannot tell where that is right now. Try again.'); return true; }
      // Somebody frozen and then brought stays frozen where they were brought.
      var movedPid = (word === '/bring') ? them.pid : pid;
      if (!moveStaffPerson(mover, movedPid, dest, pid)) { return true; }
      if (word === '/bring') {
        tell(them.pid, 'Staff brought you to them.');
        tell(pid, 'Brought ' + them.name + ' to you.');
        record('bring', pid, me, them.pid, them.name, '', 0);
      } else {
        tell(pid, 'Sent to ' + them.name + '.');
        record('goto', pid, me, them.pid, them.name, '', 0);
      }
      return true;
    }
    return false;
  }

  if (g.__thornswoodStaffTimer) { try { clearInterval(g.__thornswoodStaffTimer); } catch (e) { } }
  g.__thornswoodStaffTimer = setInterval(guard('staffFreezeTick', freezeTick), FREEZE_EVERY_MS);
  if (g.__thornswoodBanTimer) { try { clearInterval(g.__thornswoodBanTimer); } catch (e) { } }
  g.__thornswoodBanTimer = setInterval(guard('staffBanSweep', banSweep), BAN_SWEEP_MS);
  if (g.__thornswoodSilenceTimer) { try { clearInterval(g.__thornswoodSilenceTimer); } catch (e) { } }
  g.__thornswoodSilenceTimer = setInterval(guard('staffSilencePush', pushSilenced), SILENCE_PUSH_MS);
  // Once at load, so a voice service that restarted, or a reload, hears the list.
  pushSilenced();

  g.__thornswoodStaff = {
    command: command, find: find, takePerson: takePerson, unproven: unproven, record: record, fromSite: fromSite,
    authorizeTool: authorizeTool, goToHabitat: goToHabitat, goToSpot: goToSpot, tell: tell, nameOf: nameOf, actorFor: actorFor, recentRecord: recentRecord, reportCall:function(row,done){siteCall('reports',row,done);}, announcementCall:function(row,done){siteCall('announcements',row,done);},boardCall:function(row,done){siteCall('boards',row,done);},
    noteCall: function (row, done) { siteCall('note', row, done); }, restraintSaveWhy: restraintSaveWhy, samePerson: samePerson, untilText: untilText,
    tradeLogCall:function(row,done){siteCall('trade-log',row,done);},
    endForGood: endForGood, giveBack: giveBack,
    movePerson: moveStaffPerson, samePerson: samePerson, recordFile: recordFile,
    freezeTick: freezeTick, pushSilenced: pushSilenced, silencedFor: silencedFor,
    restraintAdmission: function (pid) { return restraintReady() && !(state.frozen[pid] && state.frozen[pid].pending); },
    banSweep: banSweep, banLength: banLength, bansNow: bansNow, pkNow: pkNow, pkRead: function () { return bansRead.written || 0; },
    state: state, REFUSED: REFUSED, WORDS: WORDS_STAFF
  };
  log('staff commands ready: ' + WORDS_STAFF.join(', ') + ', and ' + AIMED.join(', ') +
      ' at a person, for the staff roles with a join pass');
})();
// ==== end thornswood staff ====

