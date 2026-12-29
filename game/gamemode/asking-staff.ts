// ==== thornswood asking staff ====
/*
  ASKING STAFF FOR HELP, AND REPORTING SOMEBODY, FROM INSIDE THE GAME (#414).

  Until this the only way to reach a moderator was to leave the game and open
  a ticket in the Discord, so a person stuck in a wall or being harassed at
  midnight had nothing to press. Two commands now:

    /helpme <what is wrong>          (/help-me as well)
    /report <name> <what they did>

  Each one goes three places at once:

    - to every member of staff who is in the world right now, as a private
      line in their chat, EXCEPT anybody the name in a report could mean
      (whoAbout's could, #4922), so a report about a moderator is never read
      first by that moderator, however the name was typed;
    - to the site, on a keyed route (/api/report/game, or /dev/api/report/game
      for the dev server, because the dev door.json names the site with /dev
      on the end), which writes it into the inbox the admins read;
    - and from that inbox the Discord bot says it in the staff channel, which
      is how the site's public report page already reaches staff.

  The person who asked is told which of those it reached, after the site has
  answered, so "sent" is never said about something that was not.

  NOT ANONYMOUS, AND NOT A WAY TO SPAM. A line only counts from a character
  that is in the world; the site only takes these from a caller holding the
  door key, which is the game server and nobody else; and the limits below
  hold one profile to a handful an hour and the whole server to a few dozen.
  The site keeps its own count per profile on top of this one.

  WHAT A REPORT IS WORTH, SAID PLAINLY. The profile id a chat line arrives
  under is a claim the client makes, not a fact (see /tp in handle()). The
  record says so, so nobody reads it as more authoritative than it is. The nearby context on an authenticated report comes only from recent text
  the voice relay delivered to the reporting connection.

  /stuck, the escape hatch the issue also names, is the stuck block right
  after this one, built to Patrick's rules of 28 September.

  REPORT A PROBLEM (#3155), the third kind. Patrick, 21 Oct: testers get a
  button that files a board issue with their log and where they are. The
  button is on the help panel and its line is /problem, which nobody types.
  It goes to the site the same way, kind 'problem', and is said to no staff
  in the world: it is for the developers, and the bot files it on the board
  from the inbox. The site ties it to the session the launcher has open for
  that account, so the issue points at that session's logs.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var fs = null, path = null;
  try { fs = require('fs'); path = require('path'); } catch (e) { return; }

  function slog() {
    var a = ['[thornswood staff]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var LIMIT = {
    // Main shares this allowance. Dev gives bug reports their own allowance.
    hour: 5,
    devProblems: 15,
    // /helpme again within this long is the same call, not a new one.
    helpEvery: 5 * 60 * 1000,
    // The same person reported by the same person within this long.
    sameEvery: 60 * 60 * 1000,
    // The whole server, because the profile id is a claim and a script could
    // send lines under a hundred made up ones.
    all: 30,
    // How long the site gets to answer before the person is told it did not.
    wait: 8000,
    // The longest a reason is kept, and a name.
    said: 300,
    name: 60,
    // The longest a problem report is kept: a bug wants more words than a
    // call for help (#3155). The site keeps the same.
    problem: 1000
  };

  // On globalThis, so a hot reload does not hand everybody a fresh allowance.
  if (!g.__thornswoodAskSeen) { g.__thornswoodAskSeen = { by: {}, all: [] }; }
  var seen = g.__thornswoodAskSeen;

  function prune(now) {
    var cut = now - 60 * 60 * 1000;
    seen.all = seen.all.filter(function (r) { return (typeof r === 'number' ? r : r.at) > cut; });
    for (var k in seen.by) {
      if (!Object.prototype.hasOwnProperty.call(seen.by, k)) { continue; }
      var kept = seen.by[k].filter(function (r) { return r.at > cut; });
      if (kept.length) { seen.by[k] = kept; } else { delete seen.by[k]; }
    }
  }

  function minutes(ms) {
    var m = Math.max(1, Math.ceil(ms / 60000));
    return m === 1 ? 'a minute' : m + ' minutes';
  }

  function isDevServer(cfg) {
    return String((cfg && cfg.thornswoodServer) || '').trim().toLowerCase() === 'dev';
  }

  function serverSettings() {
    try { return JSON.parse(fs.readFileSync('server-settings.json', 'utf8')); }
    catch (e) { return null; }
  }

  /** Why this one is refused, in a sentence, or '' when it may go. */
  function refusal(kind, profileId, aboutKey, now, dev = isDevServer(serverSettings())) {
    prune(now);
    var mine = seen.by[profileId] || [];
    var devProblem = dev && kind === 'problem';
    if (dev) { mine = mine.filter(function (r) { return (r.kind === 'problem') === devProblem; }); }
    if (devProblem && mine.length >= LIMIT.devProblems) {
      return 'That is ' + LIMIT.devProblems + ' problem reports from you in the last hour. Try again in ' +
             minutes(mine[0].at + 60 * 60 * 1000 - now) + ', or post it in #dev-test-findings in the Discord.';
    }
    if (!devProblem && mine.length >= LIMIT.hour && kind === 'problem') {
      return 'That is ' + LIMIT.hour + ' reports and calls to staff from you in the last hour, ' +
             'which is as many as the game takes. Try again in ' +
             minutes(mine[0].at + 60 * 60 * 1000 - now) + ', or post it in #test-findings in the Discord.';
    }
    if (!devProblem && mine.length >= LIMIT.hour) {
      return 'That is ' + LIMIT.hour + ' calls to staff from you in the last hour, which is ' +
             'as many as the game takes. Try again in ' +
             minutes(mine[0].at + 60 * 60 * 1000 - now) +
             ', or open a ticket in the Discord if it cannot wait.';
    }
    for (var i = mine.length - 1; i >= 0; i--) {
      var r = mine[i];
      if (kind === 'help' && r.kind === 'help' && now - r.at < LIMIT.helpEvery) {
        return 'Staff already have your call for help from ' + minutes(now - r.at) +
               ' ago. Somebody will come to you; try again in ' +
               minutes(r.at + LIMIT.helpEvery - now) + ' if nobody has.';
      }
      // The same problem sent twice: aboutKey is its words for this kind.
      if (kind === 'problem' && r.kind === 'problem' && aboutKey && r.about === aboutKey &&
          now - r.at < LIMIT.sameEvery) {
        return 'You sent that problem ' + minutes(now - r.at) + ' ago, and it is on its way ' +
               'to the board. Anything new about it can go in #test-findings in the Discord.';
      }
      if (kind === 'report' && r.kind === 'report' && aboutKey && r.about === aboutKey &&
          now - r.at < LIMIT.sameEvery) {
        return 'You reported them ' + minutes(now - r.at) + ' ago and staff have it. ' +
               'Anything new about the same thing can go in a ticket in the Discord.';
      }
    }
    if (seen.all.length >= LIMIT.all) {
      return 'Staff are taking a lot of calls from the game right now. Open a ticket ' +
             'in the Discord and it will reach them.';
    }
    return '';
  }

  function taken(kind, profileId, aboutKey, now) {
    if (!seen.by[profileId]) { seen.by[profileId] = []; }
    var row = { kind: kind, about: aboutKey || '', at: now };
    seen.by[profileId].push(row);
    // Global entries from before a reload can still be bare timestamps.
    seen.all.push(row);
    return row;
  }

  function release(profileId, row) {
    var all = seen.all.indexOf(row);
    if (all >= 0) { seen.all.splice(all, 1); }
    var mine = seen.by[profileId];
    var own = mine ? mine.indexOf(row) : -1;
    if (own >= 0) {
      mine.splice(own, 1);
      if (!mine.length) { delete seen.by[profileId]; }
    }
  }

  function nameOf(actorId) {
    try {
      var ap = mp.get(actorId, 'appearance');
      return String((ap && ap.name) || '').slice(0, LIMIT.name);
    } catch (e) { return ''; }
  }

  function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }

  /** Everybody in the world: [{ actorId, profileId, name }]. */
  function everyone() {
    var out = [], online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var pid = 0;
      try { pid = Number(mp.get(online[i], 'profileId')) || 0; } catch (e) { pid = 0; }
      if (pid) { out.push({ actorId: online[i], profileId: pid, name: nameOf(online[i]) }); }
    }
    return out;
  }

  /*
    Who a report is about, out of "/report Lydia Stormblade shoved me off the
    bridge". Names have spaces, so the longest name of somebody in the world
    that the line starts with wins; then a first name that only one person in
    the world has; and failing both, the first word, kept as typed, because a
    person who has already logged off can still be reported. A name shared
    by several people here is refused before any delivery or cooldown (#4749).

    could is everybody in the world the name could mean (#4922), whichever
    one is picked or none: anybody a word of whose name starts with the first
    word typed, its edges' punctuation left off. That is a full name, a first
    name two people share, a surname and a short form, so a report is never
    told to the person it is about because the name was shared or not typed
    whole. A name that could mean nobody here leaves nobody out.
  */
  function couldBe(words, people) {
    var first = String(words[0] || '').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!first) { return []; }
    return people.filter(function (p) {
      return String(p.name || '').toLowerCase().split(/[\s-]+/).some(function (w) {
        return w.replace(/^[^\p{L}\p{N}]+/u, '').indexOf(first) === 0;
      });
    });
  }
  function whoAbout(words, people) {
    var number = characterNumberFromToken(words[0]);
    if (number !== null) {
      if (!number) { return { badNumber: true }; }
      var exact = people.filter(function (p) { return p.profileId === number; });
      return { name: '#' + number, profileId: number, could: exact,
               rest: words.slice(1).join(' ').trim() };
    }
    var line = words.join(' ').toLowerCase();
    var could = couldBe(words, people);
    var first = String(words[0] || '').toLowerCase();
    var same = [];
    var best = null, bestName = '', bestCount = 0;
    for (var i = 0; i < people.length; i++) {
      var n = String(people[i].name || '').toLowerCase().trim();
      if (!n) { continue; }
      if (n.split(/\s+/, 1)[0] === first) { same.push(people[i]); }
      if ((line === n || line.indexOf(n + ' ') === 0) && n.length > bestName.length) {
        best = people[i];
        bestName = n;
        bestCount = 1;
      } else if (best && n === bestName) {
        bestCount++;
      }
    }
    if (best) {
      // A one-word full name can also be another person's first name.
      if (bestCount > 1 || (bestName === first && same.length > 1)) { return { ambiguous: true }; }
      var used = bestName.split(/\s+/).length;
      if (could.indexOf(best) < 0) { could.push(best); }
      return { name: best.name, person: best, could: could, rest: words.slice(used).join(' ').trim() };
    }
    if (same.length > 1 || could.length > 1) { return { ambiguous: true }; }
    if (first && same.length === 1) {
      return { name: same[0].name, person: same[0], could: could, rest: words.slice(1).join(' ').trim() };
    }
    return { name: String(words[0] || '').slice(0, LIMIT.name), person: null, could: could,
             rest: words.slice(1).join(' ').trim() };
  }

  /** Where the site is and the key to it, from the door's own file. */
  function door(cfg = serverSettings()) {
    var privDir = (cfg && cfg.privDir) ? String(cfg.privDir) : 'private';
    try {
      var conf = JSON.parse(fs.readFileSync(path.join(privDir, 'door.json'), 'utf8')
                              .replace(/^\uFEFF/, ''));
      if (conf && conf.site && conf.key) { return { site: String(conf.site), key: String(conf.key) }; }
    } catch (e) { }
    return null;
  }

  /*
    The post to the site. done(true) once the site has written it into the
    inbox, done(false, why) for anything else, and done is called once.
    The key goes in a header and never the address, like the door's fetch.
  */
  function toSite(row, done, route, cfg = serverSettings()) {
    var once = false;
    function end(ok, why) { if (!once) { once = true; done(ok, why || ''); } }
    var conf = door(cfg);
    if (!conf) { end(false, 'no door.json'); return; }
    var url;
    try { url = new URL(conf.site.replace(/\/+$/, '') + (route || '/api/report/game')); }
    catch (e) { end(false, 'the site address in door.json is not an address'); return; }
    var lib;
    try { lib = require(url.protocol === 'http:' ? 'http' : 'https'); }
    catch (e) { end(false, 'no ' + url.protocol); return; }
    var body = JSON.stringify(row);
    var req;
    try {
      req = lib.request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json',
                   'content-length': Buffer.byteLength(body),
                   'X-Thornswood-Key': conf.key }
      }, function (resp) {
        var buf = '';
        resp.on('data', function (d) { buf += d; });
        resp.on('end', function () {
          if (resp.statusCode === 200) { end(true); return; }
          var why = 'the site answered ' + resp.statusCode;
          try { var j = JSON.parse(buf); if (j && j.error) { why += ' (' + j.error + ')'; } } catch (e) { }
          end(false, why);
        });
      });
    } catch (e) { end(false, String((e && e.message) || e)); return; }
    req.on('error', function (e) { end(false, String((e && e.message) || e)); });
    try { req.setTimeout(LIMIT.wait, function () { req.destroy(); end(false, 'the site took too long'); }); } catch (e) { }
    req.end(body);
  }

  /*
    One call to staff. Called from handle() with the character already found,
    and with handle()'s own toProfile and staff test, so a reply goes out
    exactly the way every other command's does.
  */
  function ask(kind, parts, profileId, actorId, toProfile, isStaff, reportChat) {
    var now = Date.now();
    var words = parts.slice(1).filter(Boolean);
    var people = everyone();
    var mine = nameOf(actorId) || 'Somebody';
    var about = null, said = '';

    if (kind === 'report') {
      if (words.length < 2) {
        toProfile(profileId, 'Say /report, the character number or name, and what happened. ' +
                  'For example, /report #123456789 shoved me off the bridge. It goes to staff and nobody else.');
        return;
      }
      about = whoAbout(words, people);
      if (about.badNumber) {
        toProfile(profileId, 'Copy the whole character number below their name, including #. Nothing was sent.');
        return;
      }
      if (about.ambiguous) {
        toProfile(profileId, 'That name matches more than one person. Use their full name or the # number shown below it. Nothing was sent.');
        return;
      }
      said = about.rest;
      if (!said) {
        toProfile(profileId, 'Say what ' + about.name + ' did after the name, so staff know ' +
                  'what they are looking for.');
        return;
      }
      if (about.profileId === profileId || (about.person && about.person.profileId === profileId)) {
        toProfile(profileId, 'That is you. /helpme reaches staff if something is wrong.');
        return;
      }
    } else if (kind === 'problem') {
      said = words.join(' ');
      if (!said) {
        toProfile(profileId, 'Say what went wrong in the box on the help panel, then press Send.');
        return;
      }
    } else {
      said = words.join(' ');
    }
    said = said.slice(0, kind === 'problem' ? LIMIT.problem : LIMIT.said);

    var aboutPid = about ? (about.profileId || (about.person && about.person.profileId) || 0) : 0;
    var aboutKey = about ? (aboutPid ? 'p' + aboutPid : 'n' + about.name.toLowerCase())
                         : (kind === 'problem' ? 's' + said.toLowerCase() : '');
    var cfg = serverSettings();
    var dev = isDevServer(cfg);
    var no = refusal(kind, profileId, aboutKey, now, dev);
    if (no) { toProfile(profileId, no); return; }
    var reservation = taken(kind, profileId, aboutKey, now);

    var pos = [0, 0, 0], cell = '';
    try {
      pos = mp.get(actorId, 'pos') || [0, 0, 0];
      cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
    } catch (e) { }

    // Staff in the world, told now. Never anybody the report's name could
    // mean (about.could, #4922), and never the one asking, who is told
    // separately below. Never for a problem, which is for the developers and
    // the board, not for whoever is on shift.
    var told = 0, keptOut = 0;
    if (kind !== 'problem') {
      // The place in words, as the staff page names it; the cell's own
      // reference where no name is known.
      var named = '';
      try { named = g.__thornswoodPlaceName ? String(g.__thornswoodPlaceName(cell, pos) || '') : ''; } catch (e) { named = ''; }
      var line = (kind === 'help' ? '[Help] ' + mine + ': ' + (said ? said + ' ' : '')
                                  : '[Report] ' + mine + ': ' + about.name + ': ' + said + ' ') +
        '(' + (named || cell || 'somewhere unknown') + ')';
      for (var i = 0; i < people.length; i++) {
        var p = people[i];
        if (p.profileId === profileId) { continue; }
        var staff = false;
        try { staff = g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(p.profileId,'reports','staff'):!!isStaff(p.profileId); } catch (e) { staff = false; }
        if (!staff) { continue; }
        if (about && about.could.some(function (c) { return c.profileId === p.profileId; })) { keptOut++; continue; }
        toProfile(p.profileId, line, 'staff');
        told++;
      }
    }

    var row = {
      kind: kind,
      profileId: profileId,
      name: mine,
      about: about ? about.name : '',
      aboutProfileId: aboutPid,
      said: said,
      cell: cell,
      pos: [round1(pos[0]), round1(pos[1]), round1(pos[2])],
      at: now,
      staffTold: told
    };
    if(kind==='report') {
      row.aboutCandidates=about.could.map(function(person){return person.profileId;}).slice(0,100);
      row.reportChat=(Array.isArray(reportChat)?reportChat:[]).filter(function(entry){return entry&&Number.isSafeInteger(entry.profile)&&entry.profile>0&&Number.isFinite(entry.at)&&entry.at>=now-125000&&entry.at<=now;}).slice(-20).map(function(entry){return {at:entry.at,profile:entry.profile,name:String(entry.name||'').slice(0,60),kind:String(entry.kind||'say').slice(0,20),text:String(entry.text||'').slice(0,400)};});
      var peer=people.filter(function(person){return person.profileId===aboutPid;})[0];
      if(peer){try{var where=mp.get(peer.actorId,'pos');if(Array.isArray(where)&&where.length>=3)row.targetPlace={cell:String(mp.get(peer.actorId,'worldOrCellDesc')||'').slice(0,120),pos:where.slice(0,3).map(round1)};}catch(e){/* target left */}}
    }
    slog(kind === 'help' ? '/helpme' : '/' + kind, 'from profile', profileId,
         about ? 'about ' + (row.aboutProfileId || JSON.stringify(row.about)) : '',
         'at', cell, 'staff in the world told:', told);

    toSite(row, function (ok, why) {
      if (!ok) { slog('the site did not take it:', why); }
      if (kind === 'problem') {
        if (!ok && dev) { release(profileId, reservation); }
        toProfile(profileId, ok
          ? 'Your problem report reached the site and goes on the board for the developers, ' +
            'with where you are and the logs of this game once you close it. Thank you.'
          : 'Your problem report could not reach the site, so nothing was filed. Post it in ' +
            '#test-findings in the Discord and it will reach the developers.');
        return;
      }
      // Staff kept out because the name could be theirs are still in the world,
      // so the reply never says nobody from staff is (#4922).
      var inWorld = told
        ? (told === 1 ? 'A member of staff in the world has it now'
                      : told + ' members of staff in the world have it now')
        : (keptOut ? 'No member of staff in the world was told' : 'Nobody from staff is in the world right now');
      var what = kind === 'help' ? 'Your call for help' : 'Your report';
      if (ok) {
        toProfile(profileId, what + ' reached staff. ' + inWorld +
                  ', and it is in the staff channel in the Discord, where somebody will pick it up.' +
                  (kind === 'report' ? ' Nobody else was told.' : ''));
      } else if (told) {
        toProfile(profileId, what + ' reached staff in the world: ' + inWorld.toLowerCase() +
                  '. It could not reach the staff channel in the Discord, so if nobody comes to ' +
                  'you, open a ticket there.');
      } else {
        toProfile(profileId, what + ' did not reach anybody: ' +
                  (keptOut ? 'no member of staff in the world was told' : 'nobody from staff is in the world') +
                  ' and the site could not be reached. Open a ticket in the Discord (' +
                  (kind === 'help' ? 'I need help' : 'Report somebody') + ') and it will.');
      }
    }, undefined, cfg);
  }

  const prayerProperty = 'thornswoodShrinePrayer';
  const prayerLifetime = 3 * 60 * 1000;
  const prayers = new Map();
  const crypto = require('crypto');
  /*
    The shrine's panel is drawn once a write, not once a frame (#4785). The
    owner script runs every frame for as long as the value is there, and it
    used to turn the value into text and hand it to the page every frame for
    the prayer's three minutes, which also opened the help panel again on the
    next frame after it was closed. Each write carries at, later than any
    before it, and the script draws each at once.
  */
  let prayerAt = 0;
  try {
    mp.makeProperty(prayerProperty, {
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: [
        'var v = ctx.value;',
        'if (!v || !v.id || v.until <= Date.now()) { return; }',
        'var st = ctx.state;',
        'if (st) {',
        '  if ("thornswoodPrayerAt" in st && st.thornswoodPrayerAt === v.at) { return; }',
        '  st.thornswoodPrayerAt = v.at;',
        '}',
        'var body = JSON.stringify(v).replace(/</g, "\\u003c");',
        'ctx.sp.browser.executeJavaScript("if (window.thornswoodHelp) { window.thornswoodHelp.prayer(" + body + "); }");'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (error) { slog('could not register the shrine prayer panel:', error); }

  function showPrayer(actorId, draft, result) {
    prayerAt = Math.max(Date.now(), prayerAt + 1);
    mp.set(actorId, prayerProperty, {
      id: draft.id, deity: draft.deity, until: draft.until,
      choice: draft.choice || '', result: result || '', at: prayerAt,
      study: draft.study || '', studyLine: draft.studyLine || '', studied: !!draft.studied,
      altar: !!draft.altar
    });
  }

  function leaveShrineVisits() {
    for (const [actorId, visits] of prayers) {
      for (const shrine of visits.keys()) {
        if (!withinResourceReach(actorId, shrine)) visits.delete(shrine);
      }
      if (!visits.size) prayers.delete(actorId);
    }
    if (!prayers.size) {
      clearInterval(g.__thornswoodShrineVisitTimer);
      g.__thornswoodShrineVisitTimer = null;
    }
  }
  if (g.__thornswoodShrineVisitTimer) clearInterval(g.__thornswoodShrineVisitTimer);
  g.__thornswoodShrineVisitTimer = null;

  /*
    The faction semester a shrine's window offers (#8583): the faction's name
    when this shrine is that faction's place and the visitor is one of its
    members, '' otherwise. Asked at each press, so a member taken in or put
    out since the last visit sees it the next time.
  */
  function studyOffered(actorId, tradition) {
    const CO = g.__thornswoodCollege;
    const P = g.__thornswoodProgression;
    if (!tradition || !CO || !CO.traditionsOf || !P || !P.TRADITIONS || !P.TRADITIONS[tradition]) return '';
    let member = [];
    try { member = CO.traditionsOf(actorId); } catch (e) { member = []; }
    return member.indexOf(tradition) !== -1 ? P.TRADITIONS[tradition].name : '';
  }

  function offerPrayer(actorId, shrine, deity, baseDesc, tradition, altar) {
    if (!withinResourceReach(actorId, shrine)) return;
    if (!g.__thornswoodShrineVisitTimer) {
      g.__thornswoodShrineVisitTimer = setInterval(leaveShrineVisits, 500);
    }
    let visits = prayers.get(actorId);
    if (!visits) {
      visits = new Map();
      prayers.set(actorId, visits);
    }
    const now = Date.now();
    let draft = visits.get(shrine);
    if (!draft || (!draft.choice && !draft.pending && draft.until <= now)) {
      draft = { id: crypto.randomBytes(16).toString('hex'), shrine, deity, baseDesc, until: now + prayerLifetime };
      visits.set(shrine, draft);
    } else {
      draft.until = now + prayerLifetime;
    }
    draft.tradition = tradition || '';
    draft.altar = !!altar;
    draft.study = studyOffered(actorId, draft.tradition);
    visits.open = draft;
    if (!draft.pending) showPrayer(actorId, draft, draft.result);
  }

  /*
    A faction's altar (#8583, scripted-activators.ts FACTION_ALTARS): the
    same window as a shrine's, holding only Study, and only for a member.
    Anybody else gets the line that says who studies here, and no window.
    title is what the window is headed, the altar's name.
  */
  function offerAltar(actorId, altar, title, baseDesc, tradition) {
    if (!withinResourceReach(actorId, altar)) return '';
    if (!studyOffered(actorId, tradition)) {
      const P = g.__thornswoodProgression;
      const t = P && P.TRADITIONS ? P.TRADITIONS[tradition] : null;
      return t ? 'No: only members of ' + t.name + ' study here.' : '';
    }
    offerPrayer(actorId, altar, title, baseDesc, tradition, true);
    return '';
  }

  function openShrineVisit(actorId, profileId, id, toProfile) {
    const visits = prayers.get(actorId);
    const draft = visits && visits.open;
    if (!draft || visits.get(draft.shrine) !== draft || draft.id !== id ||
        draft.until <= Date.now() || !withinResourceReach(actorId, draft.shrine)) {
      toProfile(profileId, 'Come back to the shrine to make your choice.');
      return null;
    }
    return draft;
  }

  function takeShrineBlessing(actorId, profileId, id, toProfile) {
    const draft = openShrineVisit(actorId, profileId, id, toProfile);
    if (!draft || draft.pending || draft.choice || draft.altar) return;
    draft.choice = 'blessing';
    draft.result = bless(actorId, draft.shrine, draft.baseDesc);
    if (draft.result) toProfile(profileId, draft.result);
    showPrayer(actorId, draft, draft.result);
  }

  /*
    The faction's semester at its shrine (#8583). Beside the blessing and the
    prayer, not instead of one: a semester keeps its own 24-hour clock, the
    one the College's desks share. Once a visit.
  */
  function studyAtShrine(actorId, profileId, id, toProfile) {
    const draft = openShrineVisit(actorId, profileId, id, toProfile);
    if (!draft || draft.studied) return;
    draft.study = studyOffered(actorId, draft.tradition);
    const CO = g.__thornswoodCollege;
    if (!draft.study || !CO || !CO.traditionStudy) {
      toProfile(profileId, draft.altar ? 'Nobody studies here.' : 'Nobody studies at this shrine.');
      return;
    }
    const where = draft.altar ? 'at ' + draft.deity.charAt(0).toLowerCase() + draft.deity.slice(1)
      : 'at the shrine of ' + draft.deity;
    const line = CO.traditionStudy(actorId, draft.tradition, where);
    if (!line) return;
    toProfile(profileId, line);
    draft.studyLine = line;
    draft.studied = line.indexOf('No: ') !== 0;
    showPrayer(actorId, draft, draft.result);
  }

  /*
    Is this character, a member of this faction, standing at a place of the
    faction's with its window open (#8583)? The place teaches the faction's spells: a master spell of
    the faction's list is learned there without its tome (character.ts, the
    spell pick).
  */
  function atFactionPlace(actorId, tradition) {
    const visits = prayers.get(actorId);
    const draft = visits && visits.open;
    return !!(tradition && draft && visits.get(draft.shrine) === draft && draft.tradition === tradition &&
              draft.until > Date.now() && withinResourceReach(actorId, draft.shrine) &&
              studyOffered(actorId, tradition));
  }

  function submitPrayer(actorId, profileId, id, text, toProfile) {
    const draft = openShrineVisit(actorId, profileId, id, toProfile);
    if (!draft || draft.altar || draft.pending || draft.choice === 'blessing' || draft.result === 'sent') return;
    const said = String(text || '').trim().slice(0, 600);
    if (!said) { showPrayer(actorId, draft, 'Write your prayer first.'); return; }
    const no = refusal('prayer', profileId, '', Date.now());
    if (no) { showPrayer(actorId, draft, no); return; }
    draft.choice = 'prayer';
    draft.pending = true;
    // Somebody who dropped out and died for good may be who it is for (event-crash-prayer.ts).
    const lost = g.__thornswoodEventPrayer, about = lost ? lost.about(draft.deity, said) : [], name = nameOf(actorId);
    const row = { id: draft.id, profileId, name, deity: draft.deity, said };
    if (about.length) row.dropped = about.map(function (r) { return { name: r.who, event: r.event, at: r.droppedAt }; }).slice(0, 20);
    toSite(row, function (ok) {
      draft.pending = false;
      if (ok) {
        taken('prayer', profileId, '', Date.now());
        if (lost) lost.prayed(draft.id, profileId, name, said, about);
      }
      draft.result = ok ? 'sent' : 'Your prayer could not be saved. Try again.';
      const visits = prayers.get(actorId);
      if (visits && visits.open === draft && visits.get(draft.shrine) === draft) {
        showPrayer(actorId, draft, draft.result);
      }
    }, '/api/prayer/game');
  }

  g.__thornswoodAskStaff = {
    ask: ask, whoAbout: whoAbout, couldBe: couldBe, refusal: refusal, taken: taken, seen: seen,
    LIMIT: LIMIT, toSite: toSite, door: door, offerPrayer, offerAltar, submitPrayer, takeShrineBlessing, studyAtShrine, atFactionPlace
  };
  slog('ready: /helpme and /report reach staff in the world and the staff channel');
})();
// ==== end thornswood asking staff ====

