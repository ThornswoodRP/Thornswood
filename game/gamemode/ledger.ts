// ==== thornswood ledger ====
/*
  ============================================================================
  THE GOLD AND TRADE LOG (#6270).

  Sura the Mad, an auditor, 15 Nov 2026: their server logged every time
  somebody moved a suspicious amount of gold, and Patrick the same evening:
  "With trade logs you can just delete ill gotten gold instead of having to
  wipe or let your economy get fucked". Before this, a trade and gold taken
  or dropped were lines in thornswood.log by character name only: no
  Discord account, no flag, nothing staff could search.

  WHAT IS LOGGED. Every finished trade and company sale, both sides, gold
  and things (the trading block calls trade()), and every move of gold
  through the engine's own events: taken out of a container or off a body,
  picked up off the ground, dropped, and put into a container (cuffs.ts's
  onTakeItem, onPickUpItem, onDropItem and onPutItem call gold()), and
  every theft of anything, from whom (theft(), #9080). Each row names who it came from and who it went
  to by profile, character name and Discord account (the door's list,
  __thornswoodAccountOf), and where.

  FLAGGED. A row that hands the flag's gold or more (1000, and Staff, People,
  Trade log changes it; private/ledger-flag.json keeps it) to somebody is
  flagged on the site and said in the staff channel through moderation.log,
  the way the staff log reaches the bot. Gold taken out of a container is
  flagged unless the last gold put into that container on this run was the
  same person's: a person's own stash coming back out is not a hand-off.
  Gold picked up off the ground is flagged at the pickup, unless the one
  who dropped it there picks it back up (#6272): the engine's onPickUpItem
  says what a pickup gave, to whom, and who dropped it. Before it, a pickup
  reached the gamemode only as an activation with no count, so ground gold
  was never logged. A drop is a row and never a flag: it hands nothing to
  anybody until somebody picks it up. (The engine refuses to drop gold at
  all, MpActor::DropItem, so gold on the ground is the world's own and the
  server's, and that is what a pickup logs.)

  WHAT IT COSTS THE SERVER. A row is a few property reads and an array push.
  Nothing is written on the game server's loop: the rows go to the site in
  one request every 15 seconds (EVERY_MS), and the site appends them to its
  day files. Only a flagged row and a new flag touch a file here, one line in
  moderation.log. Measured in the load test (#6270).

  WHEN THE SITE IS DOWN. The rows stay in memory and go with the next push
  the site takes, so a restart of the site loses nothing. At most HOLD_MOST
  are held; past that the oldest go, and how many is said once in
  thornswood.log, so a long outage costs memory it can count rather than
  memory it cannot.
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var fs = null, path = null, https = null;
  try { fs = require('fs'); path = require('path'); https = require('https'); } catch (e) { /* no fs or https here: push() and sayFlag() check for them and do nothing */ }

  var FLAG_GOLD = 1000;
  var EVERY_MS = 15000;
  var PUSH_MOST = 5000;
  var HOLD_MOST = 50000;
  var GOLD = 0x0000000F;

  function llog() {
    var a = ['[thornswood ledger]'];
    // Each part on one line: a name or a site's answer cannot start a
    // line of its own in the server log.
    for (var i = 0; i < arguments.length; i++) { a.push(String(arguments[i]).replace(/[\u0000-\u001f\u007f]/g, ' ')); }
    try { console.log(a.join(' ')); } catch (e) { /* nowhere to say it: the console itself failed */ }
  }

  // On globalThis, so a hot reload keeps the rows not yet sent and who
  // last put gold in each container.
  if (!g.__thornswoodLedgerState) { g.__thornswoodLedgerState = { rows: [], lost: 0, putBy: {}, sending: false }; }
  var state = g.__thornswoodLedgerState;

  function settings() {
    try { return mp.getServerSettings() || {}; } catch (e) { return {}; }
  }
  // The least gold in one hand-over that is flagged, and why it could not be read.
  var flagFrom = FLAG_GOLD, flagError = '';
  function flagFile() { return path.join(String(settings().privDir || 'private'), 'ledger-flag.json'); }
  function readFlag() {
    if (!fs || !path) { return; }
    try {
      var kept = JSON.parse(fs.readFileSync(flagFile(), 'utf8'));
      if (!kept || !Number.isSafeInteger(kept.from) || kept.from < 0) { throw new Error('the file has the wrong shape'); }
      flagFrom = kept.from;
    } catch (e) {
      if (e.code !== 'ENOENT') { flagError = 'The flag could not be read. The server log says why.'; llog('could not read the flag, so', FLAG_GOLD, 'stands:', String(e)); }
    }
  }
  function setFlagFrom(n) {
    if (!Number.isSafeInteger(n) || n < 0 || n > 10000000) { return { ok: false, said: 'The flag is a whole number of gold.' }; }
    if (flagError) { return { ok: false, said: flagError }; }
    var was = flagFrom;
    try { mp.writeFileWhole(flagFile(), JSON.stringify({ from: n })); } catch (e) {
      llog('could not write the flag:', String(e));
      return { ok: false, said: 'The flag could not be written, so nothing changed.' };
    }
    flagFrom = n;
    return { ok: true, said: 'A gift of ' + n + ' gold or more is flagged.', note: 'gold is flagged from ' + n + ', was ' + was };
  }
  function serverName() {
    return String(settings().thornswoodServer || '').trim().toLowerCase() === 'dev' ? 'dev' : 'main';
  }
  function profileOf(refrId) {
    try { return Number(mp.get(refrId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  function nameOf(actorId) {
    try {
      var ap = mp.get(actorId, 'appearance');
      var n = String((ap && ap.name) || '');
      if (n) { return n; }
    } catch (e) { /* no appearance yet: the name stays empty and the profile still says who */ }
    return '';
  }
  /*
    The name a person's own Purse page gives the other side of a trade or
    the body gold was taken from (#10657): theirs once they are friends, and
    Stranger until then (#7476), as the trade receipts on the same page say.
    The log's rows keep the real names, for staff. Something that is not a
    person keeps whatever the world names it.
  */
  function seenName(viewer, other) {
    if (!profileOf(other)) { return nameOf(other); }
    var soc = g.__thornswoodSocial;
    return (soc && soc.nameSeenBy) ? soc.nameSeenBy(viewer, other) : 'somebody';
  }
  function cellOf(actorId) {
    try { return String(mp.get(actorId, 'worldOrCellDesc') || ''); } catch (e) { return ''; }
  }
  function descOf(baseId) {
    try { return String(mp.getDescFromId(Number(baseId) || 0) || ''); } catch (e) { return ''; }
  }

  /* Who, as the site keeps them: profile, character name, Discord account. */
  function person(actorId) {
    var pid = profileOf(actorId);
    if (!pid) { return null; }
    var acct = '';
    var of = g.__thornswoodAccountOf;
    try { acct = typeof of === 'function' ? String(of(pid) || '') : ''; } catch (e) { acct = ''; }
    return { pid: pid, name: nameOf(actorId), account: acct };
  }
  function who(p) {
    if (!p) { return 'nobody'; }
    return (p.name || 'somebody') + ' (profile ' + p.pid + (p.account ? ', account ' + p.account : '') + ')';
  }

  /* The staff channel, through moderation.log, the staff log's own way. */
  function sayFlag(row, sentence) {
    if (!fs || !path) { return; }
    var s = settings();
    var to = row.to || row.from || { pid: 0, name: '' };
    var line = { at: new Date(row.at).toISOString(), server: row.server, did: 'gold',
                 by: to.pid, byName: to.name, who: to.pid, whoName: to.name, why: sentence.slice(0, 600) };
    var dir = String(s.forBotDir || path.join(path.dirname(String(s.privDir || 'private')), 'for-bot'));
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, 'moderation.log'), JSON.stringify(line) + '\n');
    } catch (e) {
      llog('could not write moderation.log, so the staff channel will not hear of this flag:', String(e));
    }
  }

  function add(row) {
    row.at = Date.now();
    row.server = serverName();
    state.rows.push(row);
    if (state.rows.length > HOLD_MOST) {
      var over = state.rows.length - HOLD_MOST;
      state.rows.splice(0, over);
      if (!state.lost) { llog('the site has not taken the log for a while: holding the newest', HOLD_MOST, 'rows, and the oldest go'); }
      state.lost += over;
    }
    return row;
  }

  function thingsOf(list) {
    var out = [];
    for (var i = 0; i < (list || []).length && i < 48; i++) {
      var t = list[i];
      if (!t || !(Number(t.c) > 0)) { continue; }
      out.push({ n: String(t.n || ''), desc: descOf(t.id), c: Number(t.c) });
    }
    return out;
  }
  function goldWords(n) { return n + ' gold'; }

  /*
    A finished trade between two people, or a sale to the company. kind is
    'trade' or 'sale' (a trade sets both packs or neither, #5814). a and b
    are the actor ids; aGave and bGave are { gold, items } with items the
    trading block's pieces ({ id, c, n }).
  */
  function trade(kind, a, b, aGave, bGave) {
    if (['trade', 'sale'].indexOf(kind) < 0) { return null; }
    var ga = Math.max(0, Number(aGave && aGave.gold) || 0), gb = Math.max(0, Number(bGave && bGave.gold) || 0);
    var purse = g.__thornswoodPurse;
    if (purse) {
      purse.done(a, kind === 'sale' ? 'Sale' : 'Trade', seenName(a, b), gb - ga);
      purse.done(b, kind === 'sale' ? 'Sale' : 'Trade', seenName(b, a), ga - gb);
    }
    var row = add({ kind: kind, from: person(a), to: person(b),
                    gold: ga, things: thingsOf(aGave && aGave.items),
                    backGold: gb, backThings: thingsOf(bGave && bGave.items),
                    source: '', where: cellOf(a), flagged: ga >= flagFrom || gb >= flagFrom });
    if (row.flagged) {
      var big = ga >= gb ? [row.from, row.to, ga] : [row.to, row.from, gb];
      sayFlag(row, who(big[0]) + ' handed ' + goldWords(big[2]) + ' to ' + who(big[1]) + ' in a ' +
          (kind === 'sale' ? 'sale to the company' : 'trade') + '. It is on the hub\'s Gold and trades page.');
    }
    return row;
  }

  /*
    Gold moved by the engine's own events. how is 'take' (out of sourceRefrId,
    a container or a body, into actorId), 'pickup' (off the ground into
    actorId: sourceRefrId is the reference picked up and droppedBy the
    character who dropped it there, or 0), 'drop' (actorId to the ground) or
    'put' (actorId into the container sourceRefrId). Only gold is logged
    here; anything else returns null.
  */
  function gold(how, actorId, baseId, count, sourceRefrId, droppedBy) {
    if ((Number(baseId) || 0) !== GOLD) { return null; }
    var n = Math.floor(Number(count) || 0);
    if (!(n > 0)) { return null; }
    var me = person(actorId);
    var src = Number(sourceRefrId) || 0;
    var owner = (src && how !== 'pickup') ? person(src) : null;   // a body is a person's
    var base = '';
    if (src && !owner && how !== 'pickup') { try { base = String(mp.get(src, 'baseDesc') || ''); } catch (e) { base = ''; } }
    var source = (how === 'drop' || how === 'pickup') ? 'the ground'
      : owner ? 'the body of ' + (owner.name || 'somebody')
      : '0x' + src.toString(16) + (base ? ' (' + base + ')' : '');
    var row;
    // The engine asks before it moves gold, and tells of a pickup after.
    var purse = g.__thornswoodPurse;
    if (purse && me) {
      if (how === 'pickup') { purse.done(actorId, 'Picked up', '', n); }
      else { purse.about(actorId, how === 'take' ? 'Taken' : how === 'put' ? 'Put away' : 'Dropped', owner ? seenName(actorId, src) : ''); }
    }
    if (how === 'take') {
      var stashed = !owner && me && state.putBy[src] === me.pid;
      row = add({ kind: 'take', from: owner, to: me, gold: n, things: [], source: source,
                  where: cellOf(actorId), flagged: n >= flagFrom && !stashed });
      if (row.flagged) {
        sayFlag(row, who(me) + ' took ' + goldWords(n) + ' from ' + (owner ? 'the body of ' + who(owner) : 'container ' + source) +
          ' in ' + row.where + '. It is on the hub\'s Gold and trades page.');
      }
    } else if (how === 'pickup') {
      // Written as a take from the ground (#6272): from the one who dropped
      // it there, when somebody did, else from nobody.
      var dropper = Number(droppedBy) ? person(Number(droppedBy)) : null;
      var ownBack = !!(dropper && me && dropper.pid === me.pid);
      row = add({ kind: 'take', from: dropper, to: me, gold: n, things: [], source: source,
                  where: cellOf(actorId), flagged: n >= flagFrom && !ownBack });
      if (row.flagged) {
        sayFlag(row, who(me) + ' picked up ' + goldWords(n) + ' off the ground in ' + row.where +
          (dropper ? ', dropped there by ' + who(dropper) : '') + '. It is on the hub\'s Gold and trades page.');
      }
    } else if (how === 'put') {
      if (me) { state.putBy[src] = me.pid; }
      row = add({ kind: 'put', from: me, to: null, gold: n, things: [], source: source,
                  where: cellOf(actorId), flagged: false });
    } else if (how === 'drop') {
      row = add({ kind: 'drop', from: me, to: null, gold: n, things: [], source: source,
                  where: cellOf(actorId), flagged: false });
    } else { return null; }
    return row;
  }

  /*
    A THEFT (#9080). The engine works out whose an item is when it is taken
    and keeps the stolen mark on it (fork MpObjectReference::OwnerOfTaken),
    and says who it was taken from: onTakeItem's 5th argument and
    onPickUpItem's 6th, 0 when it is no theft. Every theft is a row, of
    anything, so staff can see who took what from whom. how is 'take' (out
    of sourceRefrId, a container or a body) or 'pickup' (off the ground).
    owner is a character's id (a person, then named by profile, name and
    account) or an NPC or faction of the load order (named by its record).
    group is the name of the group whose coffer it came out of, which has no
    owner's id.
    Not flagged: a theft is a thing that happens in the world, and staff
    search for it; gold handed over is flagged by gold() as before.
  */
  function theft(how, actorId, baseId, count, sourceRefrId, owner, group) {
    var n = Math.floor(Number(count) || 0);
    var o = Number(owner) || 0;
    if (!(n > 0) || (!o && !group) || (how !== 'take' && how !== 'pickup')) { return null; }
    var from = o ? person(o) : { pid: 0, name: String(group), account: '' };
    if (!from) { from = { pid: 0, name: descOf(o) || ('0x' + o.toString(16)), account: '' }; }
    var src = Number(sourceRefrId) || 0;
    var body = how === 'take' ? person(src) : null;   // a body is a person's
    var base = '';
    if (how === 'take' && !body) { try { base = String(mp.get(src, 'baseDesc') || ''); } catch (e) { base = ''; } }
    var source = how === 'pickup' ? 'the ground'
      : body ? 'the body of ' + (body.name || 'somebody')
      : '0x' + src.toString(16) + (base ? ' (' + base + ')' : '');
    var isGold = (Number(baseId) || 0) === GOLD;
    return add({ kind: 'theft', from: from, to: person(actorId), gold: isGold ? n : 0,
                 things: isGold ? [] : [{ n: '', desc: descOf(baseId), c: n }],
                 source: source, where: cellOf(actorId), flagged: false });
  }

  /*
    Gold or a thing an admin took back out of a character (#6271, the take
    back block), so a search of the person shows it beside what it undid.
    Gold is told by the base id the take back resolved, as every other row
    here tells it (GOLD), so any spelling of gold's record counts as gold.
  */
  function takeBack(actorId, record, count, byName, baseId) {
    var n = Math.floor(Number(count) || 0);
    if (!(n > 0)) { return null; }
    var isGold = (Number(baseId) || 0) === GOLD;
    return add({ kind: 'takeback', from: person(actorId), to: null, gold: isGold ? n : 0,
                 things: isGold ? [] : [{ n: String(record || ''), desc: String(record || ''), c: n }],
                 source: 'staff' + (byName ? ': ' + byName : ''), where: cellOf(actorId), flagged: false });
  }

  /*
    What staff put in a guild trader or took out of it (Patrick, round four,
    U20: "Made new, in the trade log"). where says which trader. gold is how
    much went in, or, under zero, came out; moved is [{ baseId, name, count }]
    the same way. What went in and what came out are a row each.
  */
  function trader(actorId, where, gold, moved) {
    [1, -1].forEach(function (way) {
      var coins = Math.max(0, (Number(gold) || 0) * way);
      var things = thingsOf((moved || []).map(function (m) { return { id: m.baseId, n: m.name, c: m.count * way }; }));
      if (!coins && !things.length) { return; }
      var row = add({ kind: 'staff', from: person(actorId), to: null, gold: coins, things: things,
                      source: (way > 0 ? 'Put in the ' : 'Taken out of the ') + where, where: cellOf(actorId), flagged: coins >= flagFrom });
      if (row.flagged) {
        sayFlag(row, who(row.from) + (way > 0 ? ' put ' + goldWords(coins) + ' in the ' : ' took ' + goldWords(coins) + ' out of the ') + where +
          '\'s purse. It is on the hub\'s Gold and trades page.');
      }
    });
  }

  /* To the site: door.json names it and the key, the dev server's with /dev. */
  /*
    A server with no site to send to: the load test's copy of dev (#4623,
    New-LoadServer.js), which has no door to the site on purpose. It builds
    the push it would send, so the copy pays what dev pays for it, and says
    the size in its log, which the load run keeps: that line is how a crowd
    run measures the log (#6270). The rows then go, as a push that was taken
    would take them: a server with no site has nowhere they could ever be
    sent, and holding them would make the copy's memory unlike dev's.
  */
  function noSite() {
    var batch = state.rows.slice(0, PUSH_MOST);
    var t0 = Date.now();
    var bytes = Buffer.byteLength(JSON.stringify({ server: serverName(), rows: batch }));
    llog('no site in door.json to send to: a push would be', batch.length, 'rows,', bytes, 'bytes, built in',
         Date.now() - t0, 'ms; they are not kept');
    state.rows.splice(0, batch.length);
  }

  function push() {
    if (state.sending || !state.rows.length || !fs || !path || !https) { return; }
    var conf = null;
    var privDir = String(settings().privDir || 'private');
    try { conf = JSON.parse(fs.readFileSync(path.join(privDir, 'door.json'), 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { conf = null; /* no door.json: said below, as a server with no site */ }
    if (!conf || !conf.site || !conf.key) { noSite(); return; }
    var u = null;
    try { u = new URL(String(conf.site).replace(/\/+$/, '') + '/api/ledger'); } catch (e) { return; }
    var batch = state.rows.slice(0, PUSH_MOST);
    var body = JSON.stringify({ key: String(conf.key), server: serverName(), rows: batch });
    state.sending = true;
    function done(ok, why) {
      state.sending = false;
      if (ok) {
        // Only what was sent goes; rows added meanwhile stay for the next.
        state.rows.splice(0, batch.length);
        if (state.lost) { llog('the site takes the log again;', state.lost, 'rows were lost while it did not'); state.lost = 0; }
        if (state.said) { state.said = ''; }
      } else if (why !== state.said) {
        llog('the site did not take', batch.length, 'rows; they are kept for the next push:', why);
        state.said = why;
      }
    }
    try {
      var req = https.request({
        host: u.hostname, port: u.port || 443, path: u.pathname, method: 'POST', timeout: 10000,
        // The key in the header lets the site turn a request away before it
        // reads the body (#5498); the body's key is for a site from before.
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
                   'X-Thornswood-Key': String(conf.key) }
      }, function (resp) {
        resp.resume();
        if (resp.statusCode === 200) { done(true, ''); } else { done(false, 'it answered ' + resp.statusCode); }
      });
      req.on('error', function (e) { if (state.sending) { done(false, String((e && e.message) || e)); } });
      req.on('timeout', function () { req.destroy(new Error('no answer in 10 s')); });
      req.end(body);
    } catch (e) { done(false, String((e && e.message) || e)); }
  }

  if (g.__thornswoodLedgerPush) { try { clearInterval(g.__thornswoodLedgerPush); } catch (e) { /* nothing to stop: an earlier load's timer is already gone */ } }
  state.sending = false;
  g.__thornswoodLedgerPush = setInterval(push, EVERY_MS);

  readFlag();
  g.__thornswoodLedger = { trade: trade, gold: gold, theft: theft, takeBack: takeBack, trader: trader, push: push, flagFrom: function () { return flagFrom; }, setFlagFrom: setFlagFrom, EVERY_MS: EVERY_MS,
                           pending: function () { return state.rows.length; } };
  llog('ready: trades and gold moves go to the site every', EVERY_MS / 1000, 's, and', flagFrom, 'gold or more is flagged');
})();
// ==== end thornswood ledger ====
