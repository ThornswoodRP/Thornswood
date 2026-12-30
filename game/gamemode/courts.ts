/* COURTS-START */
/*
  A HOLD'S COURT ON THE OFFICE PAGES (docs/systems/offices.md). A court is a
  group like a business or a faction, with the same coffer, board, events and
  talk (office.ts), and three pages of its own: seats, guards and taxes.

  WHO IS IN IT is not kept here. The Jarl, the Steward, the Court and the
  Guards are Discord roles the property block reads, and naming one goes
  through it (officeCmd). Kept here, in private/courts.json, is what a role
  does not say:

    { version, limits, holds: { <hold>: { titles, thanes, ranks, taxes } },
      shifts: { '<hold>:<profile>': { on, last, days } } }

    titles   which of the Court is the Housecarl and which the Court wizard
    thanes   an honour the Jarl gives, to as many as they like: no role, no
             place in the group
    ranks    a guard's rank
    taxes    the four rates, by the Jarl, inside what staff allow (limits)
    shifts   on is when a guard pressed Start shift, 0 when off; last is the
             moment the time was counted up to; days is the time on shift by
             day. A shift ends with End shift, on leaving, with the role, and
             with the server.

  A court's gold is in the property block, "A COURT'S GOLD".
*/
function thornswoodCourts(env) {
  var fs = env.fs, path = env.path;
  var file = path.join(env.privDir, 'courts.json');
  var DAY = 86400000, MAX_THANES = 20, MAX_GOLD = 1000000;
  var TITLES = { housecarl: 'Housecarl', wizard: 'Court wizard' };
  var RANKS = ['Captain', 'Guard', 'Recruit'];
  // Each tax, and whose limits it goes by: a farm plot's are a building's.
  var TAXES = { stalls: 'stalls', guild: 'guild', building: 'building', farm: 'building' };
  var PERCENT = { stalls: true, guild: true };
  var LIMITS = { stalls: [0, 20], guild: [0, 10], building: [0, 50] };
  var DAYS_UP = [0, 7, 30];
  var error = '';
  var book = { limits: LIMITS, holds: {}, shifts: {} };

  function now() { return env.now ? env.now() : Date.now(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function whole(n, max) { return Number.isSafeInteger(n) && n >= 0 && n <= max; }
  function W() { return env.property(); }
  function holdOf(key) { return String(key).split(':')[1]; }
  function town(hold) { return W().HOLD_TOWN[hold]; }
  function lord(hold) { return W().seatTitle(hold); }

  // ------------------------------------------------------------ the store --
  function person(p) { return !!p && whole(p.pid, 2147483647) && p.pid > 0 && typeof p.name === 'string' && whole(p.at, 8.64e15); }
  function validLimits(l) {
    return !!l && Object.keys(LIMITS).every(function (k) {
      return Array.isArray(l[k]) && l[k].length === 2 && whole(l[k][0], l[k][1]) && whole(l[k][1], PERCENT[k] ? 100 : MAX_GOLD);
    });
  }
  function validHold(h) {
    return !!h && Object.keys(h.titles).every(function (t) { return own(TITLES, t) && person(h.titles[t]); }) &&
      Array.isArray(h.thanes) && h.thanes.length <= MAX_THANES && h.thanes.every(person) &&
      Object.keys(h.ranks).every(function (p) { return /^[1-9]\d*$/.test(p) && RANKS.indexOf(h.ranks[p]) >= 0; }) &&
      Object.keys(h.taxes).every(function (t) { return own(TAXES, t) && whole(h.taxes[t], MAX_GOLD); });
  }
  function validShift(s) {
    return !!s && whole(s.on, 8.64e15) && whole(s.last, 8.64e15) &&
      Object.keys(s.days).every(function (d) { return /^\d+$/.test(d) && whole(s.days[d], 2 * DAY); });
  }
  (function load() {
    var raw;
    try { raw = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') { return; } error = 'The register of the courts cannot be read. Tell staff with /helpme.'; env.log('courts: ' + e); return; }
    try {
      var doc = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !validLimits(doc.limits)) { throw new Error('not a register of courts'); }
      Object.keys(doc.holds).forEach(function (h) { if (!validHold(doc.holds[h])) { throw new Error('the row of ' + h + ' is not one'); } });
      Object.keys(doc.shifts).forEach(function (k) {
        if (!/^[a-z]+:[1-9]\d*$/.test(k) || !validShift(doc.shifts[k])) { throw new Error('the shift ' + k + ' is not one'); }
        // Nobody is on shift on a server that was down: it ended when it was last counted.
        doc.shifts[k].on = 0;
      });
      book = { limits: doc.limits, holds: doc.holds, shifts: doc.shifts };
    } catch (e2) { error = 'The register of the courts cannot be read. Tell staff with /helpme.'; env.log('courts: ' + e2); }
  })();
  /* One change, saved before it counts. Answers what went wrong, or ''. */
  function edit(change) {
    if (error) { return error; }
    var next = copy(book);
    change(next);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      env.write(file, JSON.stringify({ version: 1, limits: next.limits, holds: next.holds, shifts: next.shifts }));
    } catch (e) {
      env.log('courts: could not save: ' + e);
      return 'The server could not save that. Nothing changed.';
    }
    book = next;
    return '';
  }
  function blank() { return { titles: {}, thanes: [], ranks: {}, taxes: {} }; }
  function rowOf(hold, from) {
    var holds = (from || book).holds;
    if (own(holds, hold)) { return holds[hold]; }
    return from ? (holds[hold] = blank()) : blank();
  }

  // ------------------------------------------------------------ who may --
  function isOfficer(hold, pid) { var w = W(); return w.isStewardOf(pid, hold) || w.isCourtOf(pid, hold); }
  function belongs(hold, pid) { return isOfficer(hold, pid) || W().isGuard(pid, hold); }
  /* Naming is the Jarl's, and staff's (Patrick, R239). */
  function names(hold, pid) { return W().isJarlOf(pid, hold) || env.staff(pid); }
  function can(hold, pid, perm, plain) {
    // The gold and the chest are the Jarl's and the Steward's, and no staff role reaches them.
    if (perm === 'Gold' || perm === 'Storage') { return W().isStewardOf(pid, hold); }
    if (perm === 'Look') { return false; }
    if (!plain && env.staff(pid)) { return true; }
    return perm === 'Read' || perm === 'Speak' ? belongs(hold, pid) : isOfficer(hold, pid);
  }

  // -------------------------------------------------------------- seats --
  function here() {
    var out = {};
    env.online().forEach(function (o) { out[o.pid] = env.nameOf(o.actor); });
    return out;
  }
  /* Who holds an office of this hold, by the roles: { pid, name, on }. */
  function holders(office, hold, online) {
    return W().officeHolders(office, hold, online).map(function (h) {
      return { pid: h.pid, name: h.name || h.was || 'Somebody', on: own(online, h.pid), chosen: h.chosen };
    });
  }
  function ids(list) { return list.map(function (h) { return h.pid; }); }
  function titled(hold, court) {
    var row = rowOf(hold), out = {};
    Object.keys(TITLES).forEach(function (t) {
      var who = row.titles[t];
      if (who && ids(court).indexOf(who.pid) >= 0) { out[t] = who.pid; }
    });
    return out;
  }
  function seatsOf(hold, online) {
    var court = holders('court', hold, online), titles = titled(hold, court);
    var out = [{ seat: 'jarl', label: lord(hold), held: holders('jarl', hold, online) },
               { seat: 'steward', label: 'Steward', held: holders('steward', hold, online), give: true }];
    Object.keys(TITLES).forEach(function (t) {
      out.push({ seat: t, label: TITLES[t], held: court.filter(function (c) { return titles[t] === c.pid; }), give: true });
    });
    var rest = court.filter(function (c) { return !Object.keys(titles).some(function (t) { return titles[t] === c.pid; }); });
    if (rest.length) { out.push({ seat: 'court', label: 'Court', held: rest }); }
    out.push({ seat: 'thane', label: 'Thane', many: true, give: true, held: rowOf(hold).thanes.map(function (t) {
      return { pid: t.pid, name: online[t.pid] || t.name, on: own(online, t.pid) };
    }) });
    return out;
  }

  /*
    One office through the property block, which asks Discord. done runs when
    it is given or taken. What is said at once is answered here; what Discord
    answers later goes to the page and the chat box when it comes.
  */
  function office(verb, hold, pid, take, who, done) {
    var said = '', now_ = true;
    W().officeCmd(['/office', verb, hold, (take ? '-' : '') + pid], who.actorId, who.pid, function (to, line) {
      if (to !== who.pid) { env.tell(to, line); return; }
      if (now_) { said = line; return; }
      env.answer(who.actorId, to, line);
    }, null, function (ok) {
      if (ok && done) { done(); }
      env.refresh('court:' + hold);
    });
    now_ = false;
    return said || 'Discord is being asked.';
  }
  function noted(line) { if (line) { env.log('courts: ' + line); } }

  function seat(hold, what, pid, who) {
    if (!names(hold, who.pid)) { return 'Only the ' + lord(hold) + ' or staff name the court.'; }
    var online = here();
    if (!own(online, pid)) { return 'They are not in the world.'; }
    var name = online[pid];
    if (what === 'thane') {
      if (rowOf(hold).thanes.some(function (t) { return t.pid === pid; })) { return name + ' is a Thane already.'; }
      if (rowOf(hold).thanes.length >= MAX_THANES) { return 'There are ' + MAX_THANES + ' Thanes already.'; }
      var no = edit(function (next) { rowOf(hold, next).thanes.push({ pid: pid, name: name, at: now() }); });
      if (no) { return no; }
      env.tell(pid, 'You are named Thane of ' + town(hold) + '.');
      return name + ' is Thane of ' + town(hold) + '.';
    }
    if (what === 'steward') {
      var before = holders('steward', hold, online);
      return office('steward', hold, pid, false, who, function () {
        before.forEach(function (old) { if (old.pid !== pid) { office('steward', hold, old.pid, true, who); } });
      });
    }
    if (!own(TITLES, what)) { return 'That is not a seat of the court.'; }
    var titles = titled(hold, holders('court', hold, online)), had = titles[what] || 0;
    if (had === pid) { return name + ' is ' + TITLES[what] + ' already.'; }
    return office('court', hold, pid, false, who, function () {
      noted(edit(function (next) {
        var row = rowOf(hold, next).titles;
        // One title a person: the other is free when they take this one.
        Object.keys(row).forEach(function (t) { if (row[t].pid === pid) { delete row[t]; } });
        row[what] = { pid: pid, name: name, at: now() };
      }));
      env.tell(pid, 'You are the ' + TITLES[what] + ' of ' + town(hold) + '.');
      if (had) { office('court', hold, had, true, who); }
    });
  }
  function unseat(hold, what, pid, who) {
    if (!names(hold, who.pid)) { return 'Only the ' + lord(hold) + ' or staff name the court.'; }
    if (what === 'thane') {
      var held = rowOf(hold).thanes.filter(function (t) { return t.pid === pid; })[0];
      if (!held) { return 'They are not a Thane.'; }
      return edit(function (next) {
        var row = rowOf(hold, next);
        row.thanes = row.thanes.filter(function (t) { return t.pid !== pid; });
      }) || held.name + ' is no longer Thane of ' + town(hold) + '.';
    }
    if (what !== 'steward' && what !== 'court' && !own(TITLES, what)) { return 'That is not a seat of the court.'; }
    return office(what === 'steward' ? 'steward' : 'court', hold, pid, true, who, what === 'steward' ? null : function () {
      noted(edit(function (next) {
        var row = rowOf(hold, next).titles;
        Object.keys(row).forEach(function (t) { if (row[t].pid === pid) { delete row[t]; } });
      }));
    });
  }

  // -------------------------------------------------------------- guards --
  function guard(hold, pid, who) {
    if (!names(hold, who.pid)) { return 'Only the ' + lord(hold) + ' or staff name the guards.'; }
    if (!own(here(), pid)) { return 'They are not in the world.'; }
    return office('guard', hold, pid, false, who, function () {
      noted(edit(function (next) { var ranks = rowOf(hold, next).ranks; if (!ranks[pid]) { ranks[pid] = 'Recruit'; } }));
    });
  }
  function unguard(hold, pid, who) {
    if (!names(hold, who.pid)) { return 'Only the ' + lord(hold) + ' or staff name the guards.'; }
    return office('guard', hold, pid, true, who, function () {
      noted(edit(function (next) {
        delete rowOf(hold, next).ranks[pid];
        endShift(next, hold + ':' + pid);
      }));
    });
  }
  function rank(hold, pid, what, who) {
    if (!names(hold, who.pid)) { return 'Only the ' + lord(hold) + ' or staff set a guard\'s rank.'; }
    if (RANKS.indexOf(what) < 0 || ids(holders('guard', hold, here())).indexOf(pid) < 0) { return 'That is not a guard of this hold.'; }
    return edit(function (next) { rowOf(hold, next).ranks[pid] = what; });
  }

  /* The time on shift up to now, into its days, and nothing older than a week. */
  function count(s) {
    var at = now();
    while (s.on && s.last < at) {
      var day = Math.floor(s.last / DAY), to = Math.min(at, (day + 1) * DAY);
      s.days[day] = (s.days[day] || 0) + to - s.last;
      s.last = to;
    }
    Object.keys(s.days).forEach(function (d) { if (Number(d) < Math.floor(at / DAY) - 6) { delete s.days[d]; } });
  }
  function endShift(from, id) {
    var s = from.shifts[id];
    if (!s) { return; }
    count(s);
    s.on = 0;
  }
  function shift(hold, start, pid) {
    var id = hold + ':' + pid, was = book.shifts[id];
    if (!W().isGuard(pid, hold)) { return 'Only a guard of this hold goes on shift.'; }
    if (!!(was && was.on) === start) { return start ? 'You are on shift already.' : 'You are not on shift.'; }
    return edit(function (next) {
      if (!start) { endShift(next, id); return; }
      // One hold at a time: a guard of two ends the other's shift with this.
      Object.keys(next.shifts).forEach(function (k) { if (k.split(':')[1] === String(pid)) { endShift(next, k); } });
      var s = next.shifts[id] || (next.shifts[id] = { on: 0, last: 0, days: {} });
      s.on = s.last = now();
    });
  }
  /* Everybody on shift who left the world or the guard is off it, and once a minute the time is counted and kept. */
  var countedAt = now();
  function tick() {
    var on = Object.keys(book.shifts).filter(function (k) { return book.shifts[k].on; });
    if (!on.length) { return; }
    var online = here();
    var over = on.filter(function (k) { var at = k.split(':'); return !own(online, at[1]) || !W().isGuard(Number(at[1]), at[0]); });
    if (!over.length && now() - countedAt < 60000) { return; }
    countedAt = now();
    noted(edit(function (next) {
      on.forEach(function (k) { if (over.indexOf(k) >= 0) { endShift(next, k); } else { count(next.shifts[k]); } });
    }));
    over.forEach(function (k) { env.refresh('court:' + k.split(':')[0]); });
  }
  /* The hold somebody is on guard for now, or ''. */
  function onShift(pid) {
    var hit = Object.keys(book.shifts).filter(function (k) { return book.shifts[k].on && k.split(':')[1] === String(pid); })[0];
    return hit ? hit.split(':')[0] : '';
  }
  function guardsOf(hold, online) {
    var ranks = rowOf(hold).ranks;
    return holders('guard', hold, online).map(function (g) {
      var s = book.shifts[hold + ':' + g.pid], time = 0;
      if (s) {
        var c = copy(s);
        count(c);
        Object.keys(c.days).forEach(function (d) { time += c.days[d]; });
      }
      return { pid: g.pid, name: g.name, on: g.on, rank: ranks[g.pid] || 'Guard', since: s ? s.on : 0, hours: Math.floor(time / 3600000) };
    }).sort(function (a, b) { return RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank) || a.name.localeCompare(b.name); });
  }

  // --------------------------------------------------------------- taxes --
  /* What this hold takes now: a percent of a sale, or gold a week. Nothing until a Jarl sets it. */
  function rate(hold, kind) { return (own(TAXES, kind) && rowOf(hold).taxes[kind]) || 0; }
  function limitsOf(kind) { return book.limits[TAXES[kind]]; }
  /* The new rates of some holds, saved together. Weeks gone by are counted at the old ones first. */
  function setRates(change) {
    var before = copy(book.holds);
    W().countTaxes();
    var no = edit(change);
    if (no) { return no; }
    Object.keys(book.holds).forEach(function (hold) {
      ['building', 'farm'].forEach(function (kind) {
        if (rate(hold, kind) && !(before[hold] && before[hold].taxes[kind])) { W().taxStarts(hold, kind); }
      });
    });
    return '';
  }
  function setTaxes(hold, want, pid) {
    if (!W().isJarlOf(pid, hold)) { return 'Only the ' + lord(hold) + ' sets the taxes.'; }
    var kinds = Object.keys(TAXES);
    if (!want || typeof want !== 'object' || !kinds.every(function (k) {
      return Number.isSafeInteger(want[k]) && want[k] >= limitsOf(k)[0] && want[k] <= limitsOf(k)[1];
    })) { return 'A tax is a whole number inside the limits staff set.'; }
    var no = setRates(function (next) { kinds.forEach(function (k) { rowOf(hold, next).taxes[k] = want[k]; }); });
    if (no) { return no; }
    env.log('courts: the ' + lord(hold) + ' of ' + town(hold) + ' (profile ' + pid + ') sets the taxes: ' + JSON.stringify(rowOf(hold).taxes));
    return 'The taxes are set.';
  }
  function setFares(hold, want, pid) {
    if (!W().isStewardOf(pid, hold)) { return 'Only the ' + lord(hold) + ' and the Steward set the fares.'; }
    if (!Array.isArray(want) || want.length !== 3 || !want.every(function (n) { return whole(n, MAX_GOLD) && n > 0; })) { return 'A fare is a whole number of gold, 1 or more.'; }
    if (!env.carriages().setHoldFares(hold, want)) { return 'The fares could not be saved.'; }
    return 'The fares are set.';
  }
  /* What staff allow, for their page, and a change to it: every hold's rates are brought inside. */
  function limits() { return copy(book.limits); }
  function setLimits(expected, want) {
    if (JSON.stringify(expected) !== JSON.stringify(book.limits) || !validLimits(want)) { return false; }
    return !setRates(function (next) {
      next.limits = { stalls: want.stalls.slice(), guild: want.guild.slice(), building: want.building.slice() };
      Object.keys(next.holds).forEach(function (hold) {
        var taxes = next.holds[hold].taxes;
        Object.keys(taxes).forEach(function (k) {
          var l = next.limits[TAXES[k]];
          taxes[k] = Math.max(l[0], Math.min(l[1], taxes[k]));
        });
      });
    });
  }

  // ------------------------------------------------------- proclamations --
  /* The court's own posts on the hold's board, newest first, each with its place in the board's list. */
  function proclamations(hold) {
    var at = now();
    return (W().notices()[hold] || []).map(function (n, i) { return { n: n, i: i }; }).filter(function (x) {
      return x.n.office && x.n.name === courtName(hold) && !x.n.down && !(x.n.expiresAt && x.n.expiresAt <= at);
    }).reverse();
  }
  function courtName(hold) { return town(hold) + ' Court'; }
  function post(hold, args, who) {
    var pid = who.pid;
    if (!isOfficer(hold, pid)) { return 'Only the court sets proclamations.'; }
    if (env.silenced(pid)) { return 'You are silenced.'; }
    if (DAYS_UP.indexOf(args[2]) < 0) { return 'A proclamation stays up until it is taken down, 7 days or 30 days.'; }
    var made = W().officePost(hold, courtName(hold), args[0], args[1], args[2], { pid: pid, name: here()[pid] || 'somebody' });
    return made.ok ? 'The proclamation is on the board.' : made.why;
  }
  function takeDown(hold, at, pid) {
    if (!isOfficer(hold, pid)) { return 'Only the court takes a proclamation down.'; }
    var hit = proclamations(hold).filter(function (x) { return x.n.at === at; })[0];
    if (!hit) { return 'That is down already.'; }
    W().takedown(hold, hit.i, pid);
    return 'The proclamation is down.';
  }

  // -------------------------------------------------- the group, for office --
  var CARDINAL = ['jarlOf', 'stewardOf', 'courtOf', 'guardOf'];
  function rolesIn(hold, pid) {
    var w = W(), out = [];
    if (w.isJarlOf(pid, hold)) { out.push(lord(hold)); } else if (w.isStewardOf(pid, hold)) { out.push('Steward'); }
    if (w.isCourtOf(pid, hold)) {
      var t = Object.keys(TITLES).filter(function (k) { var who = rowOf(hold).titles[k]; return who && who.pid === pid; })[0];
      out.push(t ? TITLES[t] : 'Court member');
    }
    if (w.isGuard(pid, hold)) { out.push('Guard'); }
    return out.join(' and ');
  }
  function membersOf(hold, online) {
    var out = [];
    ['jarl', 'steward', 'court', 'guard'].forEach(function (o) {
      holders(o, hold, online).forEach(function (h) { if (h.chosen && out.indexOf(h.pid) < 0) { out.push(h.pid); } });
    });
    return out;
  }
  var provider = {
    exists: function (key) { return !!town(holdOf(key)); },
    name: function (key) { return courtName(holdOf(key)); },
    // The chat box has no tab for courts: their talk is with the factions'.
    kind: function () { return 'faction'; },
    members: function (key) { return membersOf(holdOf(key), here()); },
    belongs: function (key, pid) { return belongs(holdOf(key), pid); },
    can: function (key, pid, perm, plain) { return can(holdOf(key), pid, perm, plain); },
    picks: function (key, pid) { return W().isStewardOf(pid, holdOf(key)); },
    /* The coffer is the hold's, so a chest it leaves is nobody's; only Raven Rock, with no hall, uses its Jarl's own. */
    owner: function (key) {
      var hold = holdOf(key), jarl = W().hallOf(hold) ? null : holders('jarl', hold, here())[0];
      return jarl ? { pid: jarl.pid, name: jarl.name } : { pid: 0, name: '' };
    },
    hall: function (key) { return W().hallCellOf(holdOf(key)); },
    chest: function (key, actorId) { return W().courtChestFor(actorId, holdOf(key)); },
    income: function (key) {
      var m = W().courtMoney(holdOf(key));
      return { rows: m.rows, waiting: m.waiting, opens: lord(holdOf(key)) + ', Steward',
        tiles: [['Fares, 7 days', m.week.fare], ['Board fees, 7 days', m.week.fee], ['Taxes, 7 days', m.week.tax]] };
    },
    keys: function (pid) {
      var o = W().officeOf(pid), out = [];
      CARDINAL.forEach(function (k) { o[k].forEach(function (h) { if (out.indexOf('court:' + h) < 0) { out.push('court:' + h); } }); });
      return out;
    },
    staffKeys: function (pid) { return env.staff(pid) ? Object.keys(W().HOLD_TOWN).map(function (h) { return 'court:' + h; }) : []; },
    row: function (key, pid, actorId, plain) {
      var hold = holdOf(key), w = W(), online = here(), hall = w.hallOf(hold);
      var v = { kind: 'hold', town: hall || town(hold), hall: hall, hold: hold, where: town(hold), error: error,
        look: { letter: town(hold).charAt(0), sigil: '', colours: ['#c9a35a', '#7a5a22', '#1b1408'] },
        role: rolesIn(hold, pid), read: can(hold, pid, 'Read', plain), speak: can(hold, pid, 'Speak', plain),
        canEvents: can(hold, pid, 'Events', plain) };
      if (!v.read) { return v; }
      var jarl = w.isJarlOf(pid, hold);
      v.seats = seatsOf(hold, online);
      v.guards = guardsOf(hold, online);
      v.people = membersOf(hold, online).map(function (p) { return { pid: p }; });
      v.names = plain ? jarl : true;
      if (v.names) {
        v.offer = Object.keys(online).map(function (p) { return { pid: Number(p), name: online[p] }; })
          .sort(function (a, b) { return a.name.localeCompare(b.name) || a.pid - b.pid; });
        v.ranks = RANKS;
      }
      v.onGuard = w.isGuard(pid, hold);
      if (isOfficer(hold, pid) || !plain) {
        var fares = env.carriages().holdFares(hold);
        v.taxes = { set: jarl, rates: {}, limits: {}, owed: w.courtMoney(hold).owed,
          fares: fares && { now: fares.fares, usual: fares.defaults, set: w.isStewardOf(pid, hold) } };
        Object.keys(TAXES).forEach(function (k) { v.taxes.rates[k] = rate(hold, k); v.taxes.limits[k] = limitsOf(k); });
      }
      v.board = !!w.boards()[hold];
      v.proclaims = v.board && isOfficer(hold, pid);
      v.posts = proclamations(hold).map(function (x) { return { at: x.n.at, title: x.n.title, text: x.n.text, by: x.n.signed ? x.n.signed.name : '', until: x.n.expiresAt || 0 }; });
      return v;
    },
    command: function (verb, key, args, who) {
      var hold = holdOf(key), pid = Number(args[verb === 'seat' || verb === 'unseat' ? 1 : 0]) || 0;
      if (error) { return error; }
      if (verb === 'seat') { return seat(hold, args[0], pid, who); }
      if (verb === 'unseat') { return unseat(hold, args[0], pid, who); }
      if (verb === 'guard') { return guard(hold, pid, who); }
      if (verb === 'unguard') { return unguard(hold, pid, who); }
      if (verb === 'rank') { return rank(hold, pid, args[1], who); }
      if (verb === 'shift') { return shift(hold, args[0] === true, who.pid); }
      if (verb === 'taxes') { return setTaxes(hold, args[0], who.pid); }
      if (verb === 'fares') { return setFares(hold, args[0], who.pid); }
      if (verb === 'proclaim') { return post(hold, args, who); }
      if (verb === 'takedown') { return takeDown(hold, args[0], who.pid); }
      return undefined;
    }
  };

  /* A deleted character's title, rank and time on shift (#2351). */
  function release(who) {
    var counts = { seats: 0, guards: 0 };
    if (error) { return { saved: false, counts: counts }; }
    var gone = function (pid) { return who.profile(Number(pid)); };
    var change = function (next) {
      counts = { seats: 0, guards: 0 };
      Object.keys(next.holds).forEach(function (h) {
        var row = next.holds[h], n = row.thanes.length;
        Object.keys(row.titles).forEach(function (t) { if (gone(row.titles[t].pid)) { delete row.titles[t]; counts.seats++; } });
        row.thanes = row.thanes.filter(function (t) { return !gone(t.pid); });
        counts.seats += n - row.thanes.length;
        Object.keys(row.ranks).forEach(function (p) { if (gone(p)) { delete row.ranks[p]; counts.guards++; } });
      });
      Object.keys(next.shifts).forEach(function (k) { if (gone(k.split(':')[1])) { delete next.shifts[k]; counts.guards++; } });
    };
    change(copy(book));
    if (!counts.seats && !counts.guards) { return { saved: true, counts: counts }; }
    return { saved: !edit(change), counts: counts };
  }

  /* A staff rename (#10894): a seat or a Thaneship they hold carries their new name (property.ts, A STAFF RENAME). */
  function renamed(pid, name) {
    var counts = { seats: 0 }, p = Number(pid) || 0, n = String(name || '');
    if (error) { return { saved: false, counts: counts }; }
    var change = function (next) {
      counts = { seats: 0 };
      Object.keys(next.holds).forEach(function (h) {
        var row = next.holds[h];
        Object.keys(row.titles).forEach(function (t) { if (row.titles[t].pid === p && row.titles[t].name !== n) { row.titles[t].name = n; counts.seats++; } });
        row.thanes.forEach(function (t) { if (t.pid === p && t.name !== n) { t.name = n; counts.seats++; } });
      });
    };
    change(copy(book));
    if (!(p > 0) || !n || !counts.seats) { return { saved: true, counts: counts }; }
    return { saved: !edit(change), counts: counts };
  }

  return { provider: provider, rate: rate, onShift: onShift, limits: limits, setLimits: setLimits, tick: tick, release: release, renamed: renamed };
}
/* COURTS-END */

(function () {
  var g = globalThis;
  var office = g.__thornswoodOffice;
  function pidOf(actorId) { return Number(mp.get(actorId, 'profileId')) || 0; }
  var api = thornswoodCourts({
    fs: require('fs'), path: require('path'), log: log,
    privDir: (mp.getServerSettings() || {}).privDir || 'private',
    write: function (file, text) { mp.writeFileWhole(file, text); },
    property: function () { return g.__thornswoodProperty; },
    carriages: function () { return g.__thornswoodCarriages; },
    staff: function (pid) { return g.__thornswoodProperty.isStaffHere(pid); },
    online: function () {
      return (mp.get(0, 'onlinePlayers') || []).map(function (actor) { return { actor: actor, pid: pidOf(actor) }; })
        .filter(function (o) { return o.pid > 0; });
    },
    nameOf: function (actorId) { return String(g.__thornswoodSocial.nameOfPerson(actorId) || 'somebody'); },
    tell: function (pid, line) { if (g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, line); } },
    silenced: function (pid) { var st = g.__thornswoodStaff; return !!(st && st.silencedFor && st.silencedFor(pid)); },
    answer: office.answer, refresh: office.refresh
  });
  g.__thornswoodCourts = { rate: api.rate, onShift: api.onShift, limits: api.limits, setLimits: api.setLimits, provider: api.provider };
  office.provide('court', api.provider);
  /*
    What has no event of its own: a guard who left or lost the role, a week
    gone by for the taxes, and gold a court was given, which goes into its
    chest. The pouring is every five seconds, the counting every minute.
  */
  var said = Object.create(null), minute = 0;
  function guarded(what, run) {
    try { run(); delete said[what]; }
    catch (e) { if (said[what] !== String(e)) { said[what] = String(e); log('courts: ' + what + ': ' + (e && e.stack || e)); } }
  }
  if (g.__thornswoodCourtsTimer) { clearInterval(g.__thornswoodCourtsTimer); }
  g.__thornswoodCourtsTimer = setInterval(function () {
    var W = g.__thornswoodProperty;
    guarded('shifts', api.tick);
    if (minute++ % 12 === 0) { guarded('taxes', W.countTaxes); }
    Object.keys(W.HOLD_TOWN).forEach(function (hold) {
      var desc = office.chestOf('court:' + hold);
      if (desc) { guarded('the coffer of ' + hold, function () { W.courtPour(hold, desc); }); }
    });
  }, 5000);
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('courts', api.release); }
  (g.__thornswoodRenamed = g.__thornswoodRenamed || {}).courts = api.renamed;
})();

