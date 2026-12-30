// ==== thornswood staff people pages ====
/*
  THE PEOPLE PAGES UNDER STAFF ON THE ESC MENU: Online, Who is down, Claims,
  Doors and rent, Progression, Give back, Contracts, Reports, Record and Trade
  log, and Notice boards and Themes and loot under World. This block sends a page what it shows
  while somebody has it open, and makes the changes its buttons ask for.

  A page asks with /staffpage and one word of JSON, encoded (never typed):
    {do:'open', page:'claims', pick:{...}}   the page is up, and what is picked on it
    {do:'close'}                             it is not
    {do:'<a change>', ...}                   one of ACTS below

  While a page is open its rows are read again every two seconds and sent only
  when they changed, so what it says is what is true. A clock is sent as the
  moment it ends, and the page counts to it. Nothing is read for a page nobody
  has open.

  WHO MAY. The staff block has checked the proven chat and the join pass before
  a line reaches here. Each page and each change then asks for its own staff
  permission, every time, so one taken away ends an open page at its next read.

  THE STAFF LOG is read whole the first time a page needs it and from then on
  only what was added to it, so Record can look as far back as the file goes.
*/
(function () {
  'use strict';
  var g = globalThis, PROPERTY = 'thornswoodStaffPeople', EVERY_MS = 2000, REPORTS_MS = 10000, ROWS_MOST = 250, TEXT_MOST = 300;
  var PAGES = { online: 'online', down: 'progression', claims: 'claims', rents: 'claims', progression: 'progression', give: 'items',
                contracts: 'record', reports: 'reports', record: 'record', trades: 'trade', boards: 'world', loot: 'world' };
  // The site hands the trade log to admins alone, and what dungeons pay is an admin's to set.
  var TIER = { trades: 'admin', loot: 'admin' };
  // On globalThis, so a hot reload keeps the pages people have open.
  var state = g.__thornswoodStaffPeopleState || (g.__thornswoodStaffPeopleState = { open: {}, at: 0 });

  function plog() { log.apply(null, ['staff pages:'].concat(Array.prototype.slice.call(arguments))); }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  function profileOf(actor) { return Number(mp.get(actor, 'profileId')) || 0; }
  function nameOf(actor) { var a = mp.get(actor, 'appearance'); return String((a && a.name) || 'somebody'); }
  function actorOf(pid) { return online().filter(function (a) { return profileOf(a) === pid; })[0] || 0; }
  function allows(pid, key, tier) { var p = g.__thornswoodStaffPermissions; return !!(p && p.allows(pid, key, tier || 'staff')); }
  function council(pid) { var p = g.__thornswoodStaffPermissions; return !!(p && p.council(pid)); }
  function pagesFor(pid) { return Object.keys(PAGES).filter(function (page) { return mayOpen(pid, page); }); }
  function mayOpen(pid, page) { return allows(pid, PAGES[page], TIER[page]); }
  function text(v, most) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most || TEXT_MOST); }
  function placeName(actor) {
    var f = g.__thornswoodPlaceName;
    return (typeof f === 'function' && String(f(mp.get(actor, 'worldOrCellDesc'), mp.get(actor, 'pos')) || '')) || 'somewhere unknown';
  }
  function here() {
    return online().map(function (a) { return { pid: profileOf(a), name: nameOf(a) }; }).filter(function (p) { return p.pid > 0; })
      .sort(function (a, b) { return a.name.localeCompare(b.name) || a.pid - b.pid; });
  }

  // ----------------------------------------------------------- the staff log --
  var book = { at: 0, tail: '', rows: [], bad: 0, reading: false, waiting: [], error: '' };
  function readBook(done) {
    var fs = require('fs'), st = g.__thornswoodStaff, file = st && st.recordFile ? st.recordFile() : '';
    if (!file) { book.error = 'The staff log is not running on this server.'; done(); return; }
    // Asked while a read is going: that one may have started before the line being asked for was written.
    if (book.reading) { book.waiting.push(done); return; }
    book.reading = true;
    function end(why) {
      var next = book.waiting; book.waiting = []; book.reading = false; book.error = why || '';
      done();
      if (next.length) { readBook(function () { next.forEach(function (f) { f(); }); }); }
    }
    fs.stat(file, function (e, info) {
      if (e && e.code === 'ENOENT') { book.rows = []; book.at = 0; book.tail = ''; end(); return; }
      if (e) { plog('could not read the staff log:', e); end('The staff log could not be read.'); return; }
      if (info.size < book.at) { book.rows = []; book.at = 0; book.tail = ''; book.bad = 0; }   // begun again
      if (info.size === book.at) { end(); return; }
      var parts = [], from = book.at;
      fs.createReadStream(file, { start: from, end: info.size - 1 }).on('data', function (d) { parts.push(d); })
        .on('error', function (err) { plog('could not read the staff log:', err); end('The staff log could not be read.'); })
        .on('end', function () {
          var bytes = Buffer.concat(parts), last = bytes.lastIndexOf(10);
          // A line still being written is left for the next read.
          book.at = from + last + 1;
          bytes.subarray(0, last + 1).toString('utf8').split('\n').forEach(function (line) {
            if (!line.trim()) { return; }
            var row = null, at = 0;
            try { row = JSON.parse(line); at = Date.parse(row.at); } catch (bad) { row = null; }
            if (!row || !row.did || !isFinite(at)) { book.bad++; return; }
            book.rows.push({ at: at, by: String(row.byName || '').slice(0, 80), byPid: Number(row.by) || 0, did: String(row.did).slice(0, 60),
              who: String(row.whoName || '').slice(0, 80), pid: Number(row.who) || 0, why: String(row.why || '').slice(0, TEXT_MOST),
              minutes: Math.max(0, Number(row.minutes) || 0), item: String(row.item || ''), count: Number(row.count) || 0 });
          });
          end();
        });
    });
  }

  // ----------------------------------------------------------- the reports --
  // Asked of the site for one staff member at a time: it answers what that member may see.
  function askReports(sub, act, row, done) {
    var st = g.__thornswoodStaff;
    if (!st || !st.reportCall) { sub.reports = { rows: [], error: 'Reports are not running on this server.' }; if (done) { done(false); } return; }
    if (act === 'view') { if (sub.asking) { return; } sub.asking = true; }
    st.reportCall(Object.assign({ byProfileId: sub.pid, act: act }, row || {}), function (ok, result) {
      if (act === 'view') { sub.asking = false; }
      if (ok && result.reply && Number(result.reply.profile) > 0) { st.tell(result.reply.profile, 'Staff replied to your report: ' + text(result.reply.text)); }
      sub.asked = Date.now();
      if (ok) {
        (result.rows || []).forEach(function (r) {
          // The list carries no conversation: only the one that was opened does.
          if (r.id === (row && row.id)) { sub.detail = { id: r.id, revision: r.revision, chat: r.nearbyChat || [], replies: r.replies || [] }; }
        });
        sub.reports = { rows: result.rows || [] };
      } else if (act === 'view') { sub.reports = { rows: sub.reports ? sub.reports.rows : [], error: 'Reports could not be read: ' + text(result, 160) }; }
      if (done) { done(ok, result); }
      push(sub);
    });
  }

  // --------------------------------------------------------- the trade log --
  // The site keeps it, and answers one search a second. The kinds are the
  // site's LEDGER_KINDS, which tests\test-10901-ledger-kinds.js holds them to.
  var TRADE_KINDS = ['', 'trade', 'sale', 'take', 'drop', 'put', 'takeback', 'staff', 'theft'], TRADE_DAYS = [1, 7, 30, 90], TRADES_MS = 5000, SITE_EACH_MS = 1000;
  function askTrades(sub) {
    var st = g.__thornswoodStaff, p = sub.pick, key = JSON.stringify(p);
    if (sub.asking || Date.now() - (sub.asked || 0) < (sub.askedFor === key ? TRADES_MS : SITE_EACH_MS)) { return; }
    if (!st || !st.tradeLogCall) {
      sub.tradesFor = key;
      sub.trades = { rows: [], error: 'The trade log is not running on this server.' };
      return;
    }
    sub.asking = true; sub.askedFor = key; sub.asked = Date.now();
    st.tradeLogCall({ byProfileId: sub.pid, q: text(p.q, 64), flagged: p.flagged === true, days: TRADE_DAYS.indexOf(p.days) >= 0 ? p.days : 1,
      kind: TRADE_KINDS.indexOf(p.kind) >= 0 ? p.kind : '', limit: 100 }, function (ok, result) {
      sub.asking = false;
      if (state.open[sub.actor] !== sub || JSON.stringify(sub.pick) !== key) { return; }
      sub.tradesFor = key;
      sub.trades = ok && result && Array.isArray(result.rows) ? { rows: result.rows, more: !!result.more } : { rows: [], error: 'The trade log could not be read: ' + text(result, 160) };
      push(sub);
    });
  }

  // -------------------------------------------------------------- the pages --
  function claimsData(sub) {
    var w = (g.__thornswoodProperty || {}).staff, farms = (g.__thornswoodFarming || {}).staff, stalls = g.__thornswoodStalls, pick = sub.pick;
    var kind = ['farms', 'storage', 'stalls', 'lost'].indexOf(pick.kind) >= 0 ? pick.kind : 'property', id = text(pick.id, 100), out = { kind: kind, rows: [], people: here() };
    if (!w) { return { kind: kind, rows: [], people: [], error: 'Claims are not running on this server.' }; }
    if (kind === 'property') {
      out.rows = w.claims();
      if (id && out.rows.some(function (r) { return r.id === id; })) {
        out.more = w.more(id);
        if (pick.look) { out.more.chests = w.chests(id); out.more.looked = true; }
      }
    } else if (kind === 'storage') {
      out.rows = w.storage();
      if (id && pick.look && out.rows.some(function (r) { return r.id === id; })) { out.more = { id: id, looked: true, items: w.storageItems(id) }; }
    } else if (kind === 'lost') {
      out.rows = w.lost();
      if (id && out.rows.some(function (r) { return r.id === id; })) { out.more = { id: id, chests: w.lostItems(id) }; }
    } else if (kind === 'farms') {
      out.rows = farms ? farms.farms().map(function (f) { f.hold = holdAt({ desc: f.cell, pos: [f.pos[0], f.pos[1], 0] }) || ''; return f; }) : [];
    } else { out.rows = stalls ? stalls.claimsView(sub.pid) : []; }
    return out;
  }
  /* Something staff gave, out of its line in the staff log: "12 Iron Ingot: fell through the floor". */
  var thingNames = {};
  function given(r) {
    var look = g.__thornswoodLookups, name = thingNames[r.item] || '';
    if (thingNames[r.item] === undefined && r.item && look && look.searchThings) {
      name = (look.searchThings(r.item).filter(function (x) { return x.desc === r.item; })[0] || {}).name || '';
      thingNames[r.item] = name;
    }
    var head = r.count + ' ' + name, split = !!name && r.why.indexOf(head) === 0;
    return { at: r.at, by: r.by, who: r.who, pid: r.pid, name: split ? name : '', count: split ? r.count : 0,
             why: split ? r.why.slice(head.length).replace(/^[:,;.]?\s*/, '') : r.why };
  }
  function give(sub) {
    var look = g.__thornswoodLookups, gifts = g.__thornswoodStaffGifts, want = text(sub.pick.find, 80), person = Number(sub.pick.pid) || 0;
    return { people: here(), council: council(sub.pid), waits: gifts ? gifts.view() : null,
      find: want, items: want && look && look.searchThings ? look.searchThings(want) : [], pid: person,
      history: book.rows.filter(function (r) { return r.did === 'craftgive' || r.did === 'give'; }).slice(-ROWS_MOST).reverse().map(given), error: book.error };
  }
  function record(sub) {
    var p = sub.pick, days = [7, 30, 365].indexOf(Number(p.days)) >= 0 ? Number(p.days) : 7, since = Date.now() - days * 86400000;
    var did = text(p.did, 60), staff = text(p.staff, 80), find = text(p.find, 80).toLowerCase(), inTime = book.rows.filter(function (r) { return r.at >= since; });
    var hits = inTime.filter(function (r) {
      return (!did || r.did === did) && (!staff || r.by === staff) &&
        (!find || (r.by + ' #' + r.byPid + ' ' + r.who + ' #' + r.pid + ' ' + r.why).toLowerCase().indexOf(find) >= 0);
    });
    function kinds(key) { return Array.from(new Set(inTime.map(function (r) { return r[key]; }).filter(Boolean))).sort(); }
    var out = { days: days, rows: hits.slice(-ROWS_MOST).reverse(), found: hits.length, dids: kinds('did'), staff: kinds('by'), bad: book.bad, error: book.error };
    if (Number(p.pid) > 0) { out.person = character(Number(p.pid)); }
    return out;
  }
  /* What was written down about a character, in the world or not. */
  function character(pid) {
    var C = g.__thornswoodCharacter, actor = actorOf(pid), on = !!actor;
    if (!actor) { actor = (mp.getActorsByProfileId(pid) || [])[0] || 0; }
    if (!actor) { return { pid: pid, error: 'No character has the number ' + pid + '.' }; }
    return { pid: pid, name: nameOf(actor), on: on, data: C.recordsFor(actor) };
  }
  /* What a character carries, or how they are: read, never changed. */
  function look(actor, pid, what) {
    if (what === 'pack') {
      var items = g.__thornswoodProperty.staff.pack(actor);
      return { pid: pid, what: 'pack', items: items.filter(function (x) { return x.worn; }).concat(items.filter(function (x) { return !x.worn; })) };
    }
    var C = g.__thornswoodCharacter, P = g.__thornswoodProgression, s = C.stateOf(actor), pc = mp.get(actor, 'percentages') || {}, needs = mp.get(actor, 'thornswoodNeeds') || {};
    function of100(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v) : null; }
    return { pid: pid, what: 'inspect', health: of100(pc.health * 100), magicka: of100(pc.magicka * 100), stamina: of100(pc.stamina * 100),
      food: of100(needs.food), drink: of100(needs.drink), rest: of100(needs.rest), temp: of100(needs.temp),
      cls: s.cls ? C.nameOf(s.cls) : '', clsRank: P.rankOf(s, s.cls) || '', prof: s.prof ? P.TABLE.professions[s.prof].name : '',
      halves: (s.half ? [s.half] : s.schools || []).map(function (k) { return { name: C.nameOf(k), rank: P.rankOf(s, k) || '' }; }), god: mp.get(actor, 'isGodMode') === true };
  }
  function onlineData(sub) {
    var warns = {}, reports = {}, seen = allows(sub.pid, 'record'), more = {};
    if (seen) { book.rows.forEach(function (r) { if (r.did === 'warn') { warns[r.pid] = (warns[r.pid] || 0) + 1; } }); }
    ((sub.reports && sub.reports.rows) || []).forEach(function (r) {
      if (r.state !== 'closed' && r.state !== 'not doing this' && r.targetProfile) { reports[r.targetProfile] = (reports[r.targetProfile] || 0) + 1; }
    });
    online().forEach(function (a) {
      var pid = profileOf(a), stats = typeof mp.getConnectionStats === 'function' ? mp.getConnectionStats(mp.getUserByActor(a)) : null;
      more[pid] = { where: placeName(a), ping: stats && isFinite(stats.lastPingMs) ? Math.round(stats.lastPingMs) : -1, reports: reports[pid] || 0 };
      if (seen) { more[pid].warns = warns[pid] || 0; }
    });
    var them = Number(sub.pick.pid) || 0, looked = them && sub.pick.look ? actorOf(them) : 0;
    return { more: more, look: looked ? look(looked, them, String(sub.pick.look)) : null, server: String((mp.getServerSettings() || {}).thornswoodServer || 'main').toLowerCase() === 'dev' ? 'Dev' : 'Main' };
  }
  /* One character's progression, and a recipe looked up for them: why a bench will not show it. */
  function progression(sub) {
    var craft = g.__thornswoodStaffCraft, tools = g.__thornswoodStaffProgression, them = Number(sub.pick.pid) || 0, actor = them ? actorOf(them) : 0, want = text(sub.pick.recipe, 40);
    if (!craft || !tools || !tools.view) { return { people: [], error: 'The progression tools are not running on this server.' }; }
    var out = { people: here(), may: allows(sub.pid, 'progression', 'admin'), person: null };
    if (actor) {
      out.person = Object.assign({ pid: them, name: nameOf(actor), self: them === sub.pid }, tools.view(actor));
      craft.state.picked[sub.pid] = them;
      if (want) { craft.state.checks[sub.pid] = { pid: them, want: want }; } else { delete craft.state.checks[sub.pid]; }
      var seen = craft.staffView(sub.pid);
      out.person.check = seen && seen.them ? seen.them.check : null;
    }
    return out;
  }
  function boards(sub) {
    var w = (g.__thornswoodProperty || {}).staff, hold = text(sub.pick.hold, 20);
    if (!w) { return { rows: [], error: 'The boards are not running on this server.' }; }
    var rows = w.boards();
    return { rows: rows, stand: placeName(sub.actor), hold: hold, wall: rows.some(function (r) { return r.hold === hold; }) ? w.wall(hold) : [] };
  }
  var READ = {
    online: onlineData, claims: claimsData, give: give, record: record, boards: boards,
    loot: function (sub) { return g.__thornswoodStaffLoot.data(sub.pick); },
    down: function (sub) {
      var d = g.__thornswoodStaffDown && g.__thornswoodStaffDown.staffView(sub.pid);
      if (!d) { return { people: [], error: 'The down tools are not running on this server.' }; }
      // A clock that runs is sent as the moment it ends.
      d.people.forEach(function (p) { if (!p.held) { delete p.left; } });
      return d;
    },
    rents: function (sub) {
      var w = (g.__thornswoodProperty || {}).staff, stalls = g.__thornswoodStalls;
      return w ? { rows: w.rents(sub.pid), stalls: stalls ? stalls.claimsView(sub.pid) : [] } : { rows: [], stalls: [], error: 'Claims are not running on this server.' };
    },
    progression: progression,
    contracts: function () {
      var c = g.__thornswoodContracts;
      return c ? { rows: c.staffRows() } : { rows: [], error: 'Contracts are not running on this server.' };
    },
    trades: function (sub) {
      // askedFor dates the last request. Only the completed search owns rows or an error (#10786).
      var ledger = g.__thornswoodLedger, rows = sub.tradesFor === JSON.stringify(sub.pick) ? sub.trades : null;
      return Object.assign({ flag: ledger ? ledger.flagFrom() : 0 }, rows || { rows: null });
    },
    reports: function (sub) { return Object.assign({ detail: sub.detail || null }, sub.reports || { rows: null }); }
  };
  var LOGGED = { online: true, give: true, record: true };

  // ------------------------------------------------------------- the sending --
  function send(actor, value) {
    state.at = Math.max(Date.now(), state.at + 1);
    mp.set(actor, PROPERTY, Object.assign({ at: state.at }, value));
  }
  /* Asked at every send, since the site's answer or the log's read can come after a right has ended or somebody else is on the actor. */
  function still(sub) {
    if (state.open[sub.actor] !== sub) { return false; }
    if (online().indexOf(sub.actor) < 0 || profileOf(sub.actor) !== sub.pid) { delete state.open[sub.actor]; return false; }
    if (mayOpen(sub.pid, sub.page)) { return true; }
    delete state.open[sub.actor];
    send(sub.actor, { page: sub.page, pick: sub.page === 'trades' ? sub.pick : {}, data: { error: 'You may not open this page now.' }, said: null });
    return false;
  }
  function push(sub, said) {
    var data;
    if (!still(sub)) { return; }
    try { data = READ[sub.page](sub); } catch (e) {
      plog('could not read', sub.page, 'for profile', sub.pid + ':', e);
      data = { error: 'The server could not read this page. The server log says why.' };
    }
    var now = JSON.stringify(data);
    if (now === sub.sent && !said) { return; }
    sub.sent = now;
    send(sub.actor, { page: sub.page, pick: sub.pick, data: data, said: said || null });
  }
  function refresh(sub, said) {
    if (LOGGED[sub.page]) { readBook(function () { push(sub, said); }); } else { push(sub, said); }
  }
  function tick() {
    Object.keys(state.open).forEach(function (key) {
      var sub = state.open[key];
      if (!still(sub)) { return; }
      if ((sub.page === 'reports' || (sub.page === 'online' && allows(sub.pid, 'reports'))) && Date.now() - (sub.asked || 0) >= REPORTS_MS) { askReports(sub, 'view'); }
      if (sub.page === 'trades') { askTrades(sub); }
      refresh(sub);
    });
  }

  // ------------------------------------------------------------ the changes --
  function W() { return g.__thornswoodProperty.staff; }
  function F() { return g.__thornswoodFarming.staff; }
  function name(words) { words = text(words, 60); return words.length > 40 ? '' : words; }
  var NAME = { ok: false, said: 'A name is 1 to 40 characters.' }, WHY = { ok: false, said: 'Say why. It goes in the staff log.' };
  function tellPid(pid, line) { var st = g.__thornswoodStaff; if (pid && st) { st.tell(pid, line); } }
  function farm(result, pid) { return Object.assign({ who: pid, whoName: result.name || '' }, result); }
  /* Where a claim is, for going to it and for the map. */
  function placeOf(kind, id) {
    if (kind === 'property') { return W().place(id); }
    if (kind === 'storage') { return W().storagePlace(id); }
    if (kind === 'stalls') {
      var stall = g.__thornswoodStalls.table()[id];
      return stall ? { desc: stall.world, pos: stall.pos.slice(), rot: [0, 0, 0] } : null;
    }
    if (kind === 'farms') {
      var row = F().farms().filter(function (f) { return f.pid === Number(id); })[0], plot = row && g.__thornswoodFarming.plotsAround(row.cell, [row.pos[0], row.pos[1], 0])[0];
      return plot ? { desc: row.cell, pos: mp.get(plot.id, 'pos'), rot: [0, 0, 0] } : null;
    }
    if (kind === 'board') { return W().boardPlace(id); }
    return null;
  }
  /*
    What each button does: the permission it needs, the word the staff log
    has for it, and the change. A change answers { ok, said, who, whoName, note }.
  */
  var ACTS = {
    go: { needs: 'movement', did: 'goto', run: function (a, me) {
      var st = g.__thornswoodStaff, to = placeOf(text(a.kind, 20), text(a.id, 100));
      if (st.state.frozen[me.pid]) { return { ok: false, said: 'Staff have you frozen in place.' }; }
      if (!to || !to.desc || !to.pos) { return { ok: false, said: 'The server has no spot to put you there.' }; }
      return st.movePerson(me.actor, me.pid, to, me.pid) ? { ok: true, said: 'You are there.', note: 'to ' + text(a.name, 80) } : { ok: false, said: 'You were not moved. The chat says why.' };
    } },
    map: { needs: 'claims', run: function (a) {
      var to = placeOf(text(a.kind, 20), text(a.id, 100)), at = to && g.__thornswoodMapLocation ? g.__thornswoodMapLocation(to.desc, to.pos) : null;
      return at ? { ok: true, said: '', marker: { title: text(a.name, 80), cell: to.desc, pos: to.pos, map: at } } : { ok: false, said: 'The map has no spot for that.' };
    } },
    rename: { needs: 'claims', did: 'rename claim', run: function (a) {
      var to = name(a.to), pid = Number(a.id) || 0;
      if (!to) { return NAME; }
      if (a.kind === 'property') { return W().rename(text(a.id, 100), to); }
      if (a.kind === 'storage') { return W().storageRename(text(a.id, 100), to); }
      var r = farm(F().rename(pid, to), pid);
      if (r.ok) { r.note = 'the farm, to ' + to; tellPid(pid, 'Staff named your farm ' + to + '.'); }
      return r;
    } },
    assign: { needs: 'claims', did: 'assign claim', run: function (a, me) {
      var to = Number(a.to) || 0, them = actorOf(to), was = Number(a.id) || 0, r;
      if (a.kind === 'property') { return W().assign(text(a.id, 100), to, me.pid, me.name); }
      if (a.kind === 'storage') { return W().storageAssign(text(a.id, 100), to); }
      if (!them) { return { ok: false, said: 'Pick somebody in the world.' }; }
      r = F().assign(was, to, nameOf(them));
      // Each is named to the other only if they know each other (#7476, #10846).
      if (r.ok) {
        var soc = g.__thornswoodSocial, from = actorOf(was), known = !!(from && soc && soc.knowsName && soc.knowsName(from, them));
        tellPid(was, 'Staff gave your farm to ' + (known ? nameOf(them) : 'a stranger') + '.');
        tellPid(to, 'Staff gave you ' + (from && soc && soc.knowsName && soc.knowsName(them, from) ? r.name + '\'s farm.' : 'a farm.'));
      }
      return { ok: r.ok, said: r.said, who: to, whoName: nameOf(them), note: 'the farm of ' + r.name };
    } },
    days: { needs: 'claims', did: 'extend claim', run: function (a) { return W().addDays(text(a.id, 100), Number(a.n)); } },
    locks: { needs: 'claims', did: 'change locks', run: function (a) { return W().locks(text(a.id, 100)); } },
    unclaim: { needs: 'claims', did: 'unclaim', why: true, run: function (a) {
      return W().unclaim(a.kind === 'farms' ? 'farm' : a.kind === 'storage' ? 'storage' : 'property', text(a.id, 100), a.why);
    } },
    // What somebody had in a city that fell (#10494): the things, and the place itself.
    givelost: { needs: 'claims', did: 'give lost things', run: function (a, me) { return W().giveLost(text(a.id, 100), me); } },
    returnlost: { needs: 'claims', did: 'give lost claim', run: function (a, me) { return W().returnLost(text(a.id, 100), me); } },
    evict: { needs: 'claims', did: 'evict', why: true, run: function (a) { return W().unclaim('property', text(a.id, 100), a.why); } },
    ripen: { needs: 'claims', did: 'ripen plot', run: function (a) { var r = F().ripen(Number(a.id), Number(a.plot)); return { ok: r.ok, said: r.said, who: Number(a.id), whoName: g.__thornswoodFarming.holderName(Number(a.id)), note: r.crop }; } },
    clear: { needs: 'claims', did: 'clear plot', run: function (a) { var r = F().clear(Number(a.id), Number(a.plot)); return { ok: r.ok, said: r.said, who: Number(a.id), whoName: g.__thornswoodFarming.holderName(Number(a.id)), note: r.crop }; } },
    forgive: { needs: 'claims', did: 'forgive rent', why: true, run: function (a, me) { return W().forgive(text(a.id, 100), Number(a.pid), me.pid); } },
    message: { needs: 'reports', did: 'message', run: function (a, me) {
      var to = Number(a.pid), them = actorOf(to), words = text(a.text);
      if (!them) { return { ok: false, said: 'They are not in the world now.' }; }
      if (!words) { return { ok: false, said: 'Type the message.' }; }
      tellPid(to, 'Message from staff, ' + me.name + ': ' + words);
      return { ok: true, said: 'Sent to ' + nameOf(them) + '.', who: to, whoName: nameOf(them), note: words };
    } },
    progress: { needs: 'progression', tier: 'admin', run: function (a, me) {
      var st = g.__thornswoodStaff, to = Number(a.pid), them = actorOf(to), list = Array.isArray(a.changes) ? a.changes.slice(0, 40) : [], done = [];
      if (!them) { return { ok: false, said: 'They are not in the world now.' }; }
      if (to === me.pid) { return { ok: false, said: 'Another staff member changes you, so the staff log names two people.' }; }
      for (var i = 0; i < list.length; i++) {
        var r = g.__thornswoodStaffProgression.edit(them, list[i] && typeof list[i] === 'object' ? list[i] : {});
        if (!r.ok) { return { ok: false, said: done.concat(r.said).join(' ') }; }
        done.push(r.said); tellPid(to, r.told);
        st.record('change progression', me.pid, me.name, to, nameOf(them), r.note, 0);
      }
      return done.length ? { ok: true, said: done.join(' ') } : { ok: false, said: 'Nothing was changed.' };
    } },
    yes: { needs: 'items', run: function (a, me) { return g.__thornswoodStaffGifts.answer(me.pid, me.name, Number(a.id), true); } },
    no: { needs: 'items', run: function (a, me) { return g.__thornswoodStaffGifts.answer(me.pid, me.name, Number(a.id), false); } },
    limit: { needs: 'items', run: function (a, me) { return g.__thornswoodStaffGifts.setLimit(me.pid, me.name, Number(a.n)); } },
    flag: { needs: 'trade', tier: 'admin', did: 'settings', run: function (a) { return g.__thornswoodLedger.setFlagFrom(Number(a.n)); } },
    loot: { needs: 'world', tier: 'admin', did: 'settings', run: function (a) { return g.__thornswoodStaffLoot.act(String(a.what), a); } },
    post: { needs: 'world', did: 'board post', run: function (a) {
      var r = g.__thornswoodProperty.officePost(text(a.hold, 20), a.from, a.title, a.text, 0);
      return r.ok ? { ok: true, said: 'It is up.', note: r.title + ', ' + r.holds.join(', ') + ', from ' + r.office } : { ok: false, said: r.why };
    } },
    takedown: { needs: 'world', did: 'board takedown', why: true, run: function (a, me) {
      return W().takedown(text(a.hold, 20), Number(a.n), Number(a.at), me.actor, me.pid, g.__thornswoodToProfile);
    } }
  };
  function change(what, a, me) {
    var act = ACTS[what], st = g.__thornswoodStaff, r;
    if (!allows(me.pid, act.needs, act.tier)) { return { ok: false, said: 'That one is not yours to run.' }; }
    a.why = text(a.why);
    if (act.why && !a.why) { return WHY; }
    try { r = act.run(a, me); } catch (e) { plog(what, 'by profile', me.pid, 'failed:', e); return { ok: false, said: 'That did not work. The server log says why.' }; }
    if (r.ok && act.did) { st.record(act.did, me.pid, me.name, r.who || 0, r.whoName || '', (r.note || '') + (a.why ? '; reason: ' + a.why : ''), 0); }
    return r;
  }

  /* From the staff block's command: words is the line after /staffpage. */
  function command(words, pid, actor, me) {
    var a = null, sub = state.open[actor];
    try { a = JSON.parse(decodeURIComponent(String(words[0] || ''))); } catch (e) { a = null; }
    if (!actor || words.length !== 1 || !a || typeof a !== 'object' || Array.isArray(a) || typeof a.do !== 'string') { plog('an unreadable line from profile', pid); return true; }
    if (a.do === 'close') { delete state.open[actor]; return true; }
    if (a.do === 'open') {
      var page = own(PAGES, String(a.page)) ? String(a.page) : '';
      var pick = a.pick && typeof a.pick === 'object' && !Array.isArray(a.pick) ? a.pick : {};
      if (!page || !mayOpen(pid, page)) { send(actor, { page: String(a.page).slice(0, 20), pick: page === 'trades' ? pick : {}, data: { error: 'You may not open this page now.' }, said: null }); return true; }
      if (!sub || sub.page !== page || sub.pid !== pid) { sub = state.open[actor] = { actor: actor, pid: pid, page: page, sent: '' }; }
      sub.pick = pick;
      sub.sent = '';
      if ((page === 'reports' || (page === 'online' && allows(pid, 'reports'))) && !sub.asked) { askReports(sub, 'view'); }
      if (page === 'trades') { askTrades(sub); }
      refresh(sub);
      return true;
    }
    if (a.do === 'report') {
      if (!sub || sub.page !== 'reports' || !allows(pid, 'reports') || ['detail', 'claim', 'close', 'reply'].indexOf(a.act) < 0 || !/^i[a-z0-9]{3,40}$/i.test(String(a.id))) { return true; }
      askReports(sub, a.act, { id: String(a.id), revision: Number(a.revision) || 0, text: text(a.text) }, function (ok, why) {
        if (!ok) { push(sub, { ok: false, text: 'That was not saved: ' + text(why, 160) }); }
        else if (a.act !== 'detail') { push(sub, { ok: true, text: a.act === 'claim' ? 'It is yours.' : a.act === 'reply' ? 'Sent.' : 'Closed.' }); }
      });
      return true;
    }
    if (!own(ACTS, a.do)) { plog('an unknown change from profile', pid + ':', text(a.do, 40)); return true; }
    var r = change(a.do, a, { pid: pid, actor: actor, name: me });
    if (sub) { refresh(sub, { ok: r.ok, text: r.said, marker: r.marker || null }); } else { tellPid(pid, r.said); }
    return true;
  }

  try {
    mp.makeProperty(PROPERTY, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '', updateOwner:
      '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodStaffPeopleAt===d.at)return;st.thornswoodStaffPeopleAt=d.at;' +
      'ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu&&window.thornswoodMenu.setStaffPeople)window.thornswoodMenu.setStaffPeople("+JSON.stringify(d)+")");}' +
      'catch(e){ctx.sp.printConsole("Staff page delivery failed: "+e);}})();' });
  } catch (e) { plog('the property is made already:', e); }
  if (g.__thornswoodStaffPeopleTimer) { clearInterval(g.__thornswoodStaffPeopleTimer); }
  g.__thornswoodStaffPeopleTimer = setInterval(guard('staff pages', tick), EVERY_MS);
  if (g.__thornswoodStaffPeopleTimer.unref) { g.__thornswoodStaffPeopleTimer.unref(); }
  g.__thornswoodStaffPeople = { command: command, pagesFor: pagesFor, tick: tick };
})();
// ==== end thornswood staff people pages ====

