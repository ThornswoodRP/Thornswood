/* OFFICE-START */
/*
  WHAT EVERY GROUP ON THE OFFICE PAGES SHARES (docs/systems/factions.md, "The
  coffer" and "The board"): a coffer, a board of notes and the view the Esc
  menu draws. A business, a faction and a hold's court are each a group.

  A group is known here by its key, '<kind of register>:<id>'. The register
  that holds it says who is in it and what each may do, through one provider:

    provide('book', {
      keys(pid)           the groups this character is in
      staffKeys(pid)      the ones they only look after as staff
      exists(key), name(key), members(key)
      belongs(key, pid)   whether they are in it
      kind(key)           its channel in the chat box
      can(key, pid, perm, plain)
                          'Read', 'Speak', 'Coffer', 'Gold', 'Storage', 'Board',
                          'Events', 'Look'.
                          Staff may do anything unless plain; 'Gold' and
                          'Storage' never go by a staff role
      picks(key, pid)     whether they choose the coffer's chest
      owner(key)          whose claimed chest it may be: { pid, name }
      chest(key, actorId) the chest this person is at, when a group of its kind
                          has a rule of its own for it: { desc, place } or
                          { why }; null, or no such line, for owner's
      income(key)         gold the server itself pays the coffer: { rows, tiles,
                          waiting, opens }: its lines of the history, tiles of
                          [label, gold], the gold still to go into a chest, and
                          who opens it
      hall(key)           the building its board may stand in, or ''
      row(key, pid, actorId, plain, off)
                          what the provider adds to the view; off is whose words
                          this person turned off
      command(verb, key, args, who)   its own lines; undefined when not its
      beside(pid, actorId)            more of the view that is no one group's
      ask(verb, args, who)            a line about no group yet; undefined when
                                      not its (founding.ts)
    })

  THE COFFER IS THE GOLD IN ONE CHEST. Nothing here counts it: the balance is
  read off the chest, so gold somebody robs is gone from it, and gold somebody
  puts in by hand is in it. What is kept is which chest it is, the history,
  and what went in and out each day.

  THE BOARD IN THE HALL is one the server stands in the group's hall, where a
  member who may pin notes puts it, and anybody who presses it reads the notes
  marked for the hall. It comes down when the hall is no longer theirs.

  THE LOGO PICTURE goes in through the bot in Discord, where staff approve or
  refuse it. The site keeps the press of Send a picture until the bot has the
  picture (site/lib/logos.js), and the door's list says what became of it.

  private/office.json: { version, groups: { <key>: { coffer, history, days,
  notes, chat, board, logo } } }. board is { ref, cell }, or null. logo is
  { picture, ask, state }: ask is the site's number for the press that is
  waiting, state 'asked', 'sent' (staff have it), 'refused' or ''.
*/
function thornswoodOffice(env) {
  var fs = env.fs, path = env.path, mp = env.mp;
  var file = path.join(env.privDir, 'office.json');
  var GOLD = 0xF;
  var DAY = 86400000;
  var MAX_HISTORY = 60, MAX_NOTES = 30, MAX_TITLE = 60, MAX_TEXT = 400, MAX_CHAT = 50, MAX_LINE = 300;
  var STACK = 4294967295;
  var PICTURE = /^data:image\/webp;base64,[A-Za-z0-9+/]{16,40000}={0,2}$/;
  var providers = Object.create(null);
  var groups = Object.create(null);
  var byChest = Object.create(null);   // the coffer's chest, by its plugin form: the key
  var byBoard = Object.create(null);   // the board in the hall, by its reference: the key
  var forced = Object.create(null);    // coffers whose lock was picked and not turned since
  var error = '';

  function now() { return env.now ? env.now() : Date.now(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function whole(n, max) { return Number.isSafeInteger(n) && n >= 0 && n <= max; }
  function text(v, max) { return typeof v === 'string' && v.length > 0 && v.length <= max; }

  // ------------------------------------------------------------ the store --
  function validKey(key) { return typeof key === 'string' && /^[a-z]{1,20}:[A-Za-z0-9_-]{1,100}$/.test(key); }
  function validGroup(row) {
    return !!row && typeof row === 'object' &&
      (row.coffer === null || (!!row.coffer && text(row.coffer.desc, 200) && /^[0-9a-f]{1,8}:.+$/i.test(row.coffer.desc) &&
        text(row.coffer.place, 200) && whole(row.coffer.at, 8.64e15))) &&
      Array.isArray(row.history) && row.history.length <= MAX_HISTORY && row.history.every(function (h) {
        return h && whole(h.at, 8.64e15) && text(h.what, 120) && typeof h.who === 'string' && whole(h.pid, 2147483647) && Number.isSafeInteger(h.gold);
      }) &&
      !!row.days && typeof row.days === 'object' && !Array.isArray(row.days) && Object.keys(row.days).every(function (d) {
        return /^\d{1,7}$/.test(d) && row.days[d] && Number.isSafeInteger(row.days[d].i) && Number.isSafeInteger(row.days[d].o);
      }) &&
      Array.isArray(row.notes) && row.notes.length <= MAX_NOTES && row.notes.every(function (n) {
        return n && text(n.id, 40) && whole(n.at, 8.64e15) && whole(n.pid, 2147483647) && typeof n.name === 'string' &&
          text(n.title, MAX_TITLE) && text(n.text, MAX_TEXT) && typeof n.hall === 'boolean';
      }) &&
      (row.board === null || (!!row.board && whole(row.board.ref, STACK) && row.board.ref > 0 && text(row.board.cell, 200))) &&
      !!row.logo && (row.logo.picture === '' || PICTURE.test(row.logo.picture)) && /^[0-9a-f]{0,40}$/.test(row.logo.ask) &&
        ['', 'asked', 'sent', 'refused'].indexOf(row.logo.state) >= 0 &&
      Array.isArray(row.chat) && row.chat.length <= MAX_CHAT && row.chat.every(function (c) {
        return c && whole(c.at, 8.64e15) && whole(c.pid, 2147483647) && typeof c.name === 'string' && text(c.text, MAX_LINE);
      });
  }
  (function load() {
    var raw;
    try { raw = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') { return; } error = 'The office register cannot be read. Tell staff with /helpme.'; env.log('office: ' + e); return; }
    try {
      var doc = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !doc.groups || typeof doc.groups !== 'object') { throw new Error('not an office register'); }
      for (var key in doc.groups) {
        if (!own(doc.groups, key)) { continue; }
        if (!validKey(key) || !validGroup(doc.groups[key])) { throw new Error('the row of ' + key + ' is not one'); }
        groups[key] = doc.groups[key];
        if (groups[key].coffer) {
          if (byChest[groups[key].coffer.desc]) { throw new Error('two groups have the coffer ' + groups[key].coffer.desc); }
          byChest[groups[key].coffer.desc] = key;
        }
        if (groups[key].board) { byBoard[groups[key].board.ref] = key; }
      }
    } catch (e2) {
      groups = Object.create(null); byChest = Object.create(null); byBoard = Object.create(null);
      error = 'The office register cannot be read. Tell staff with /helpme.';
      env.log('office: ' + e2);
    }
  })();
  function blank() { return { coffer: null, history: [], days: {}, notes: [], chat: [], board: null, logo: { picture: '', ask: '', state: '' } }; }
  function rowOf(key) { return groups[key] || blank(); }
  /* One change, saved before it counts: change gets a copy, and nothing moves when the write fails. */
  function edit(key, change) {
    if (error) { return error; }
    var next = JSON.parse(JSON.stringify(rowOf(key)));
    change(next);
    var doc = { version: 1, groups: Object.assign({}, groups) };
    doc.groups[key] = next;
    var no = write(doc);
    if (no) { return no; }
    groups[key] = next;
    return '';
  }
  function write(doc) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      mp.writeFileWhole(file, JSON.stringify(doc));
      return '';
    } catch (e) {
      env.log('office: could not save: ' + e);
      return 'The server could not save that. Nothing changed.';
    }
  }

  // -------------------------------------------------------- who and what --
  /* A register is in. A group it no longer has, disbanded as the server went down or let go before this block ran, is let go here. */
  function provide(kind, api) {
    providers[kind] = api;
    Object.keys(groups).forEach(function (key) {
      if (key.split(':')[0] !== kind) { return; }
      if (api.exists(key)) { keepBoard(key); } else { forget(key, { pid: 0, name: '' }); }
    });
  }
  function providerOf(key) {
    var kind = String(key || '').split(':')[0];
    var p = validKey(key) && providers[kind];
    return p && p.exists(key) ? p : null;
  }
  function can(key, pid, perm) { var p = providerOf(key); return !!(p && p.can(key, pid, perm)); }
  /* The groups whose role lets this character do that, staff's own powers left out: [{ key, name }]. */
  function groupsWith(pid, perm) {
    var out = [];
    for (var kind in providers) {
      providers[kind].keys(pid).forEach(function (key) {
        var p = providerOf(key);
        if (p && p.can(key, pid, perm, true)) { out.push({ key: key, name: p.name(key) }); }
      });
    }
    return out;
  }
  function inGroup(key, pid) { var p = providerOf(key); return !!(p && p.belongs(key, pid)); }

  // ---------------------------------------------------------- the coffer --
  function goldOf(entries) {
    var n = 0;
    (entries || []).forEach(function (e) { if (e && Number(e.baseId) === GOLD) { n += Number(e.count) || 0; } });
    return n;
  }
  function entriesOf(id) { var inv = mp.get(id, 'inventory'); return JSON.parse(JSON.stringify((inv && inv.entries) || [])); }
  function chestId(coffer) { return coffer ? Number(mp.getIdFromDesc(coffer.desc)) || 0 : 0; }
  function atChest(actorId, coffer) { return !!coffer && env.property().standsAt(actorId, coffer.desc); }

  /* The same gold off one and onto the other, in one engine call: both are set or neither is. */
  function moveGold(from, to, n) {
    var out = entriesOf(from), into = entriesOf(to);
    if (goldOf(out) < n) { return 'There is not that much gold.'; }
    if (goldOf(into) + n > STACK) { return 'That is more gold than fits.'; }
    var left = n;
    out = out.filter(function (e) {
      if (Number(e.baseId) !== GOLD || !left) { return true; }
      var take = Math.min(left, e.count);
      e.count -= take; left -= take;
      return e.count > 0;
    });
    var stack = into.filter(function (e) { return Number(e.baseId) === GOLD; })[0];
    if (stack) { stack.count += n; } else { into.push({ baseId: GOLD, count: n }); }
    try {
      if (mp.setInventoriesTogether(from, { entries: out }, to, { entries: into }) === true) { return ''; }
    } catch (e) { env.log('office: gold not moved: ' + e); }
    return 'The gold did not move. Try again.';
  }

  function note(key, what, who, pid, gold) {
    var at = now(), day = String(Math.floor(at / DAY));
    return edit(key, function (row) {
      row.history.push({ at: at, what: what, who: who, pid: Number(pid) || 0, gold: gold });
      row.history = row.history.slice(-MAX_HISTORY);
      var d = row.days[day] || { i: 0, o: 0 };
      if (gold > 0) { d.i += gold; } else { d.o -= gold; }
      row.days[day] = d;
      for (var k in row.days) { if (Number(k) < Number(day) - 6) { delete row.days[k]; } }
    });
  }
  function week(row) {
    var first = Math.floor(now() / DAY) - 6, sum = { i: 0, o: 0 };
    for (var d in row.days) { if (Number(d) >= first) { sum.i += row.days[d].i; sum.o += row.days[d].o; } }
    return sum;
  }

  /* The coffer this chest is, for the property block: { key, name }, or null. */
  function cofferAt(desc) {
    var key = byChest[String(desc || '')];
    var p = key && providerOf(key);
    return p ? { key: key, name: p.name(key) } : null;
  }
  function chestKey(refrId) {
    var desc = '';
    try { desc = String(mp.getDescFromId(Number(refrId) >>> 0) || ''); } catch (e) { return ''; }
    return cofferAt(desc) ? byChest[desc] : '';
  }

  /*
    GOLD MOVED BY HAND, with the chest open. A member's goes down under their
    name. Gold taken by anybody else, or by a member whose role may not take
    it once the lock is picked, goes down as missing with no name: the
    history says what the group could see, not what the server knows.
  */
  function refuseTake(refrId, actorId, baseId) {
    if (Number(baseId) !== GOLD) { return ''; }
    var key = chestKey(refrId);
    if (!key) { return ''; }
    var pid = env.pidOf(actorId);
    if (inGroup(key, pid) && !can(key, pid, 'Gold') && !forced[rowOf(key).coffer.desc]) {
      return 'Your role may not take gold from this coffer.';
    }
    return '';
  }
  function moved(how, refrId, actorId, baseId, count) {
    if (Number(baseId) !== GOLD || !(count > 0)) { return; }
    var key = chestKey(refrId);
    if (!key) { return; }
    var pid = env.pidOf(actorId), member = inGroup(key, pid);
    if (how === 'put') { note(key, 'Paid in', member ? env.nameOf(actorId) : '', member ? pid : 0, count); }
    else if (can(key, pid, 'Gold')) { note(key, 'Taken out', env.nameOf(actorId), pid, -count); }
    else { note(key, 'Gold missing', '', 0, -count); }
    refresh(key);
  }
  /*
    A member at an unlocked coffer may take goods. refuseTake has already
    refused gold if their role lacks Gold. After a break-in, check the right
    for the item taken: Storage never grants Gold or the other way round.
  */
  function robbed(refrId, actorId, baseId) {
    var key = chestKey(refrId);
    if (!key) { return ''; }
    var pid = env.pidOf(actorId);
    if (inGroup(key, pid) && !forced[rowOf(key).coffer.desc]) { return ''; }
    return can(key, pid, Number(baseId) === GOLD ? 'Gold' : 'Storage') ? '' : nameOf(key);
  }
  function lockOpened(refrId, how) {
    var key = chestKey(refrId);
    if (key && String(how) === 'lockpick') { forced[rowOf(key).coffer.desc] = true; }
  }
  function lockTurned(desc) { delete forced[String(desc)]; }

  /* The chest this person is at becomes the coffer. What is in the old one stays there. */
  function setChest(key, actorId, pid) {
    if (!providerOf(key).picks(key, pid)) { return 'You do not choose this coffer.'; }
    var p = providerOf(key), found = (p.chest && p.chest(key, actorId)) || env.property().chestFor(actorId, p.owner(key).pid);
    if (found.why) { return found.why; }
    if (byChest[found.desc]) { return byChest[found.desc] === key ? 'This is the coffer already.' : 'Another group has this chest.'; }
    var old = rowOf(key).coffer;
    var no = edit(key, function (row) { row.coffer = { desc: found.desc, place: found.place, at: now() }; });
    if (no) { return no; }
    if (old) { delete byChest[old.desc]; delete forced[old.desc]; }
    byChest[found.desc] = key;
    env.property().cofferTaken(found.desc);
    if (old) { env.property().cofferLeft(old.desc, providerOf(key).owner(key)); }
    return 'The coffer is ' + found.place + '.';
  }

  function cofferMove(verb, key, args, actorId, pid) {
    var coffer = rowOf(key).coffer, chest = chestId(coffer);
    if (!chest) { return 'There is no coffer yet.'; }
    if (!atChest(actorId, coffer)) { return 'Stand at the coffer.'; }
    var n = args[verb === 'payout' ? 1 : 0];
    if (!whole(n, STACK) || n < 1) { return 'Say how much gold.'; }
    if (verb === 'payin') {
      if (!inGroup(key, pid)) { return 'You are not in this group.'; }
      return moveGold(actorId, chest, n) || paid('put', actorId, n, chest, note(key, 'Paid in', env.nameOf(actorId), pid, n));
    }
    if (!can(key, pid, 'Gold')) { return 'Your role may not take gold from this coffer.'; }
    if (verb === 'takeout') {
      return moveGold(chest, actorId, n) || paid('take', actorId, n, chest, note(key, 'Taken out', env.nameOf(actorId), pid, -n));
    }
    var them = near(key, coffer).filter(function (p) { return p.pid === args[0]; })[0];
    if (!them) { return 'They are not at the coffer.'; }
    return moveGold(chest, them.actor, n) ||
      paid('take', them.actor, n, chest, note(key, 'Wages', them.name, them.pid, -n)) ||
      env.tell(them.pid, 'You are paid ' + n + ' gold from ' + providerOf(key).name(key) + '\'s coffer.') || '';
  }
  /* The server's gold and trade log hears of it like gold moved by hand. A history that would not save is said, for the gold did move. */
  function paid(how, actorId, n, chest, unsaved) {
    env.ledger(how, actorId, GOLD, n, chest);
    return unsaved ? 'The gold moved, but the history could not be saved.' : '';
  }
  /* The members standing at the coffer. */
  function near(key, coffer) {
    var p = providerOf(key), out = [];
    var members = p.members(key).map(Number);
    env.online().forEach(function (o) {
      if (members.indexOf(o.pid) >= 0 && atChest(o.actor, coffer)) { out.push({ pid: o.pid, actor: o.actor, name: env.nameOf(o.actor) }); }
    });
    return out;
  }

  // ----------------------------------------------------- the board, talk --
  function clip(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function pin(key, args, actorId, pid) {
    if (!can(key, pid, 'Board')) { return 'Your role may not pin notes.'; }
    if (env.silenced(pid)) { return 'You are silenced.'; }
    var title = clip(args[0], MAX_TITLE), body = clip(args[1], MAX_TEXT);
    if (!title || !body) { return 'A note needs a title and a text.'; }
    if (rowOf(key).notes.length >= MAX_NOTES) { return 'The board is full. Take a note down first.'; }
    return edit(key, function (row) {
      row.notes.push({ id: env.id(), at: now(), pid: pid, name: env.nameOf(actorId), title: title, text: body, hall: args[2] !== false });
    });
  }
  function unpin(key, args, pid) {
    var hit = rowOf(key).notes.filter(function (n) { return n.id === args[0]; })[0];
    if (!hit) { return 'That note is down already.'; }
    if (hit.pid !== pid && !can(key, pid, 'Board')) { return 'Your role may not take that down.'; }
    return edit(key, function (row) { row.notes = row.notes.filter(function (n) { return n.id !== args[0]; }); });
  }
  /* The board stands where this person stands, in the group's hall. */
  function hang(key, actorId, pid) {
    if (!can(key, pid, 'Board')) { return 'Your role may not pin notes.'; }
    var hall = providerOf(key).hall(key), old = rowOf(key).board;
    if (!hall) { return 'Pick the hall on Overview first.'; }
    if (String(mp.get(actorId, 'worldOrCellDesc') || '') !== hall) { return 'Stand in the hall, where the board should be.'; }
    var ref = env.property().hangBoard(old ? old.ref : 0, actorId);
    if (!ref) { return 'The board could not be put here.'; }
    var no = edit(key, function (row) { row.board = { ref: ref, cell: hall }; });
    if (no) {
      if (!old || old.ref !== ref) { env.property().dropBoard(ref); }
      return no;
    }
    if (old) { delete byBoard[old.ref]; }
    byBoard[ref] = key;
    return 'The board is here now.';
  }
  function unhang(key, pid) {
    if (!can(key, pid, 'Board')) { return 'Your role may not take that down.'; }
    return rowOf(key).board ? dropBoard(key) : 'There is no board in the hall.';
  }
  function dropBoard(key) {
    var ref = rowOf(key).board.ref, no = edit(key, function (row) { row.board = null; });
    if (no) { return no; }
    delete byBoard[ref];
    env.property().dropBoard(ref);
    return '';
  }
  /* The board stays up while its building is the group's hall. */
  function keepBoard(key) {
    var board = rowOf(key).board, p = board && providerOf(key);
    if (p && p.hall(key) !== board.cell) { dropBoard(key); }
  }
  /* A building's claim ended or changed hands. */
  function hallMoved(cell) {
    Object.keys(groups).forEach(function (key) { if (groups[key].board && groups[key].board.cell === cell) { keepBoard(key); } });
  }
  /* What anybody who presses this board reads, or null when it is no group's board. It does not say whose it is. */
  function boardAt(refrId) {
    var key = byBoard[Number(refrId) >>> 0];
    return key ? rowOf(key).notes.filter(function (n) { return n.hall; }).map(function (n) {
      return { title: n.title, text: n.text, name: n.name, at: n.at };
    }).reverse() : null;
  }
  function say(key, args, actorId, pid) {
    if (!can(key, pid, 'Speak')) { return 'Your role may not speak here.'; }
    if (env.silenced(pid)) { return 'You are silenced.'; }
    var line = clip(args[0], MAX_LINE);
    if (!line) { return 'Say what?'; }
    var no = edit(key, function (row) {
      row.chat.push({ at: now(), pid: pid, name: env.nameOf(actorId), text: line });
      row.chat = row.chat.slice(-MAX_CHAT);
    });
    if (!no) { env.spread(key, providerOf(key), actorId, pid, line); }
    return no;
  }

  // -------------------------------------------------- the logo's picture --
  function sendLogo(key, actorId, pid) {
    if (!can(key, pid, 'Look')) { return 'Your role may not change the name and look.'; }
    env.ask('/api/logo', { do: 'ask', key: key, name: nameOf(key), who: pid }, function (why, doc) {
      var said = why ? 'That did not go through: ' + why + '.' : String(doc.said || '');
      if (!why && doc.ok && providerOf(key)) {
        said = edit(key, function (row) { row.logo.ask = String(doc.id); row.logo.state = 'asked'; }) || said;
        refresh(key);
      }
      env.answer(actorId, pid, said);
    });
    return '';
  }
  function dropLogo(key, pid) {
    if (!can(key, pid, 'Look')) { return 'Your role may not change the name and look.'; }
    var ask = rowOf(key).logo.ask;
    var no = edit(key, function (row) { row.logo = blank().logo; });
    if (!no && ask) { env.ask('/api/logo', { do: 'done', id: ask }); }
    return no;
  }
  /* What the door's list says became of the pictures: [{ id, key, state }]. One nobody waits for any more is let go. */
  function logosRead(list) {
    (Array.isArray(list) ? list : []).forEach(function (l) {
      var key = String(l.key);
      if (!providerOf(key) || rowOf(key).logo.ask !== l.id) { env.ask('/api/logo', { do: 'done', id: l.id }); return; }
      if (l.state === 'yes') {
        env.ask('/api/logo', { do: 'take', id: l.id }, function (why, doc) {
          if (!why && doc.ok && PICTURE.test(doc.picture)) { decided(key, l.id, doc.picture); }
        });
      } else if (l.state === 'no') { decided(key, l.id, ''); }
      else if (rowOf(key).logo.state !== l.state) {
        if (!edit(key, function (row) { row.logo.state = l.state; })) { refresh(key); }
      }
    });
  }
  function decided(key, id, picture) {
    if (rowOf(key).logo.ask !== id) { return; }
    var no = edit(key, function (row) { row.logo = { picture: picture || row.logo.picture, ask: '', state: picture ? '' : 'refused' }; });
    if (no) { return; }
    env.ask('/api/logo', { do: 'done', id: id });
    refresh(key);
  }
  /* The pictures of the groups this character is in, by key. */
  function logosOf(actorId) {
    var out = {}, pid = env.pidOf(actorId);
    for (var kind in providers) {
      providers[kind].keys(pid, actorId).forEach(function (key) { var p = rowOf(key).logo.picture; if (p) { out[key] = p; } });
    }
    return out;
  }

  // ------------------------------------------------------------ the view --
  function viewOf(key, actorId, pid, asStaff) {
    var p = providerOf(key), row = rowOf(key), coffer = row.coffer;
    var plain = !asStaff, off = env.off(actorId);
    var v = Object.assign({ key: key, kind: p.kind(key), name: p.name(key) }, p.row(key, pid, actorId, plain, off));
    if (asStaff) { v.staff = true; }
    if (p.can(key, pid, 'Look', plain)) { v.logo = { state: row.logo.state, has: !!row.logo.picture }; }
    if (!p.can(key, pid, 'Read', plain)) { return v; }
    v.pinner = p.can(key, pid, 'Board', plain);
    v.notes = row.notes.map(function (n) {
      return { id: n.id, title: n.title, text: n.text, name: n.name, at: n.at, hall: n.hall, mine: n.pid === pid };
    }).reverse();
    if (!v.chat) {
      v.chat = row.chat.filter(function (c) { return !off[c.pid]; }).map(function (c) { return { at: c.at, name: c.name, text: c.text }; });
    }
    if (v.pinner) {
      var hall = p.hall(key);
      v.hallBoard = { up: !!row.board && env.property().boardUp(row.board.ref, row.board.cell), here: !!hall && String(mp.get(actorId, 'worldOrCellDesc') || '') === hall };
    }
    v.coffer = null;
    var sees = p.can(key, pid, 'Coffer', plain), here = atChest(actorId, coffer), takes = p.can(key, pid, 'Gold');
    v.picks = plain && !!p.picks(key, pid);
    var income = sees && p.income ? p.income(key) : null;
    if (income) {
      v.income = { tiles: income.tiles, waiting: income.waiting, opens: income.opens,
        rows: income.rows.map(function (r) { return { at: r.at, what: r.what, who: '', gold: r.gold }; }).reverse() };
    }
    if (coffer && (sees || here)) {
      var chest = chestId(coffer), entries = chest ? entriesOf(chest) : [], sums = week(row);
      v.coffer = { place: coffer.place, here: here, takes: takes, near: here && takes ? near(key, coffer).map(function (o) { return { pid: o.pid, name: o.name }; }) : [] };
      if (sees) {
        Object.assign(v.coffer, {
          sees: true, gold: goldOf(entries), into: sums.i, out: sums.o,
          items: entries.reduce(function (n, e) { return n + (Number(e.baseId) === GOLD ? 0 : Number(e.count) || 0); }, 0),
          locked: env.property().lockedNow(coffer.desc),
          history: row.history.slice().reverse().map(function (h) { return { at: h.at, what: h.what, who: h.who, gold: h.gold }; })
        });
        if (income) {
          v.coffer.history = v.coffer.history.concat(v.income.rows).sort(function (a, b) { return b.at - a.at; }).slice(0, MAX_HISTORY);
          delete v.income.rows;
        }
      }
    }
    v.sees = sees;
    return v;
  }
  function view(actorId) {
    var pid = env.pidOf(actorId), out = { profile: pid, error: error, rows: [], can: {} };
    if (!pid) { return out; }
    for (var kind in providers) {
      var p = providers[kind];
      p.keys(pid, actorId).forEach(function (key) { out.rows.push(viewOf(key, actorId, pid, false)); });
      if (p.staffKeys) { p.staffKeys(pid).forEach(function (key) { out.rows.push(viewOf(key, actorId, pid, true)); }); }
      if (p.may) { Object.assign(out.can, p.may(pid)); }
      if (p.beside) { Object.assign(out, p.beside(pid, actorId)); }
    }
    return out;
  }
  /* Everybody in the group who is in the world, and whoever is looking at it as staff. */
  function refresh(key) {
    (key ? [key] : Object.keys(groups)).forEach(keepBoard);
    env.online().forEach(function (o) {
      if (!key || inGroup(key, o.pid) || env.watching(o.actor)) { env.show(o.actor); }
    });
  }

  // --------------------------------------------------------- the one line --
  /* /group-v1 ["verb", key, ...], from the menu. Answers what to say, or ''. */
  function command(actorId, pid, line) {
    var args;
    try { args = JSON.parse(String(line).replace(/^\S+\s*/, '')); } catch (e) { return 'That line is not one.'; }
    if (!Array.isArray(args) || typeof args[0] !== 'string' || String(line).length > 4000) { return 'That line is not one.'; }
    var verb = args[0], key = args[1], rest = args.slice(2);
    if (verb === 'view') { env.show(actorId, true); return ''; }
    if (error) { return error; }
    var asked = providers.book && providers.book.ask ? providers.book.ask(verb, args.slice(1), { actorId: actorId, pid: pid }) : undefined;
    if (asked !== undefined) { env.show(actorId, true); return asked; }
    if (verb === 'found') {
      var made = providers.book ? providers.book.found({ actorId: actorId, pid: pid }, String(args[1]), args[2]) : 'Groups are not running on this server.';
      env.show(actorId, true);
      return made;
    }
    var p = providerOf(key);
    // The same words for a group that is not there and one they are not in.
    if (!p || !(inGroup(key, pid) || p.can(key, pid, 'Read'))) { return 'You are not in that group.'; }
    var said;
    if (verb === 'chest') { said = setChest(key, actorId, pid); }
    else if (verb === 'payin' || verb === 'takeout' || verb === 'payout') { said = cofferMove(verb, key, rest, actorId, pid); }
    else if (verb === 'pin') { said = pin(key, rest, actorId, pid); }
    else if (verb === 'unpin') { said = unpin(key, rest, pid); }
    else if (verb === 'hang') { said = hang(key, actorId, pid); }
    else if (verb === 'unhang') { said = unhang(key, pid); }
    else if (verb === 'logo') { said = sendLogo(key, actorId, pid); }
    else if (verb === 'logooff') { said = dropLogo(key, pid); }
    else if (verb === 'say' && !p.say) { said = say(key, rest, actorId, pid); }
    else { said = p.command ? p.command(verb, key, rest, { actorId: actorId, pid: pid }) : undefined; }
    if (said === undefined) { return 'That is not something a group does.'; }
    var board = rowOf(key).board;
    if ((verb === 'pin' || verb === 'unpin') && !said && board) { env.pinned(board.ref, board.cell, boardAt(board.ref)); }
    refresh(key);
    return said;
  }

  /*
    /f and /b, typed in the chat box (R68): the line goes to the faction (a
    court is one) or the business the writer is in. Only somebody in several
    has to start with its name. Answers why the line did not go, or ''.
  */
  function sayTo(actorId, pid, kind, words) {
    if (error) { return error; }
    var mine = [];
    for (var k in providers) {
      var p = providers[k];
      p.keys(pid, actorId).forEach(function (key) { if (p.kind(key) === kind) { mine.push({ key: key, name: p.name(key), speaks: p.can(key, pid, 'Speak') }); } });
    }
    if (!mine.length) { return 'You are not in a ' + kind + '.'; }
    var text = clip(words, 4000), low = text.toLowerCase();
    var named = mine.filter(function (m) { var n = m.name.toLowerCase(); return low === n || low.indexOf(n + ' ') === 0; })
      .sort(function (a, b) { return b.name.length - a.name.length; })[0];
    if (named) { text = text.slice(named.name.length).trim(); }
    var able = named ? [named] : mine.filter(function (m) { return m.speaks; });
    if (!able.length || !able[0].speaks) { return 'Your role cannot speak there.'; }
    if (!text) { return '/' + kind.charAt(0) + ' and what to say.'; }
    if (able.length > 1) { return 'Which ' + kind + '? ' + able.map(function (m) { return m.name; }).join(', ') + '.'; }
    return command(actorId, pid, '/group-v1 ' + JSON.stringify(['say', able[0].key, clip(text, MAX_LINE)]));
  }

  /* A group that is over: its notes, its board and its picture go, and its chest is let go with what is in it. */
  function forget(key, owner) {
    if (!groups[key]) { return ''; }
    if (error) { return error; }
    var doc = { version: 1, groups: Object.assign({}, groups) };
    delete doc.groups[key];
    var no = write(doc);
    if (no) { return no; }
    var coffer = groups[key].coffer, board = groups[key].board, ask = groups[key].logo.ask;
    delete groups[key];
    if (ask) { env.ask('/api/logo', { do: 'done', id: ask }); }
    if (board) { delete byBoard[board.ref]; env.property().dropBoard(board.ref); }
    if (coffer) { delete byChest[coffer.desc]; delete forced[coffer.desc]; env.property().cofferLeft(coffer.desc, owner); }
    return '';
  }

  /* A deleted character out of the notes, the talk and the names in a history (#2351). */
  function release(who) {
    var counts = { notes: 0, lines: 0, names: 0 };
    if (error) { return { saved: false, counts: counts }; }
    var next = {};
    for (var key in groups) {
      var row = JSON.parse(JSON.stringify(groups[key])), n = row.notes.length, c = row.chat.length;
      row.notes = row.notes.filter(function (x) { return !who.profile(x.pid); });
      row.chat = row.chat.filter(function (x) { return !who.profile(x.pid); });
      row.history.forEach(function (h) { if (h.pid && who.profile(h.pid)) { h.pid = 0; h.who = ''; counts.names++; } });
      counts.notes += n - row.notes.length; counts.lines += c - row.chat.length;
      next[key] = row;
    }
    if (!counts.notes && !counts.lines && !counts.names) { return { saved: true, counts: counts }; }
    if (write({ version: 1, groups: next })) { return { saved: false, counts: counts }; }
    for (var k in next) { groups[k] = next[k]; }
    return { saved: true, counts: counts };
  }

  /* The chest that is a group's coffer, by its plugin form, or ''. */
  function chestOf(key) { return groups[key] && groups[key].coffer ? groups[key].coffer.desc : ''; }

  /* A group's name, or '' when it is gone. */
  function nameOf(key) { var p = providerOf(key); return p ? p.name(key) : ''; }

  return {
    provide: provide, nameOf: nameOf, command: command, sayTo: sayTo, view: view, refresh: refresh, forget: forget, release: release,
    cofferAt: cofferAt, can: can, groupsWith: groupsWith, refuseTake: refuseTake, robbed: robbed, moved: moved, lockOpened: lockOpened, lockTurned: lockTurned,
    boardAt: boardAt, hallMoved: hallMoved, logosRead: logosRead, logosOf: logosOf, chestOf: chestOf
  };
}
/* OFFICE-END */

(function () {
  var g = globalThis;
  var VIEW = 'thornswoodOfficeView', LOGOS = 'thornswoodLogos';
  var fs = require('fs'), path = require('path');
  var stamp = Date.now(), sent = Object.create(null), watchers = Object.create(null), pictures = Object.create(null);
  var answers = Object.create(null);   // what this person's last press was told, for the foot of the menu
  function pidOf(actorId) { return Number(mp.get(actorId, 'profileId')) || 0; }
  function online() {
    return (mp.get(0, 'onlinePlayers') || []).map(function (actor) { return { actor: actor, pid: pidOf(actor) }; })
      .filter(function (o) { return o.pid > 0; });
  }
  function nameOf(actorId) { return String(g.__thornswoodSocial.nameOfPerson(actorId) || 'somebody'); }
  function show(actorId, asked) {
    if (asked) { watchers[actorId] = pidOf(actorId); }
    try {
      // By themselves, since a view goes out at every change and a picture hardly ever changes.
      var logos = api.logosOf(actorId), drawn = pidOf(actorId) + JSON.stringify(logos);
      if (pictures[actorId] !== drawn) { mp.set(actorId, LOGOS, { at: ++stamp, logos: logos }); pictures[actorId] = drawn; }
      var v = api.view(actorId);
      if (answers[actorId]) { v.said = answers[actorId]; }
      var sig = JSON.stringify(v);
      if (!asked && sent[actorId] === sig) { return; }
      v.at = ++stamp;
      mp.set(actorId, VIEW, v);
      sent[actorId] = sig;
    } catch (e) { log('office: no view for ' + Number(actorId).toString(16) + ': ' + e); }
  }
  var api = thornswoodOffice({
    fs: fs, path: path, mp: mp, log: log,
    privDir: (mp.getServerSettings() || {}).privDir || 'private',
    pidOf: pidOf, online: online, nameOf: nameOf, show: show,
    watching: function (actorId) { return watchers[actorId] === pidOf(actorId); },
    id: function () { return require('crypto').randomBytes(9).toString('hex'); },
    property: function () { return g.__thornswoodProperty; },
    tell: function (pid, line) { if (g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, line); } },
    ledger: function (how, actorId, baseId, n, chest) { if (g.__thornswoodLedger) { g.__thornswoodLedger.gold(how, actorId, baseId, n, chest); } },
    /* The notes in a hall changed: whoever is in there and read them has the new ones, if the board is still open. */
    pinned: function (ref, cell, notes) {
      for (var a in readers) {
        if (readers[a] !== ref) { continue; }
        if (String(mp.get(Number(a), 'worldOrCellDesc') || '') === cell) { mp.set(Number(a), READ, { at: ++readAt, notes: notes, live: true }); }
        else { delete readers[a]; }
      }
    },
    ask: function (route, body, done) { g.__thornswoodAskSite(route, body, done); },
    /* What a press is told once the site has answered. */
    answer: answer,
    silenced: function (pid) { var st = g.__thornswoodStaff; return !!(st && st.silencedFor && st.silencedFor(pid)); },
    off: function (actorId) { var record = g.__thornswoodSocial.read(actorId); return (record && record.textOff) || {}; },
    spread: function (key, p, actorId, pid, line) {
      groupLine(p.name(key), p.kind(key), actorId, pid, line, online().map(function (o) { return o.pid; }).filter(function (reader) {
        return p.can(key, reader, 'Read');
      }), function () { return false; });
    }
  });
  try {
    mp.makeProperty(VIEW, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '', updateOwner:
      '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodOfficeAt===d.at)return;st.thornswoodOfficeAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setGroups("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Office view delivery failed: "+e);}})();' });
  } catch (e) { log('office: view property: ' + e); }
  try {
    mp.makeProperty(LOGOS, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '', updateOwner:
      '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodLogosAt===d.at)return;st.thornswoodLogosAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.setLogos("+JSON.stringify(d.logos)+")");}catch(e){ctx.sp.printConsole("Logo delivery failed: "+e);}})();' });
  } catch (e) { log('office: logos property: ' + e); }
  var READ = 'thornswoodHallBoard', readAt = Date.now();
  var readers = Object.create(null);   // whoever pressed a hall's board and is still in the hall: its reference
  try {
    mp.makeProperty(READ, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '', updateOwner:
      '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.thornswoodHallBoardAt===d.at)return;st.thornswoodHallBoardAt=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodHallBoard)window.thornswoodHallBoard.setData("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("Hall board delivery failed: "+e);}})();' });
  } catch (e) { log('office: hall board property: ' + e); }
  if (g.__thornswoodOfficeTimer) { clearInterval(g.__thornswoodOfficeTimer); }
  /* Who came in, who left, whose role changed in Discord and what the chest holds have no event of their own here. */
  g.__thornswoodOfficeTimer = setInterval(function () {
    var here = Object.create(null);
    online().forEach(function (o) { here[o.actor] = o.pid; show(o.actor); });
    [sent, watchers, answers, readers, pictures].forEach(function (map) { for (var a in map) { if (!here[a]) { delete map[a]; } } });
  }, 5000);
  function answer(actorId, pid, said) {
    if (pidOf(actorId) !== pid) { return; }
    answers[actorId] = { n: ++stamp, text: said };
    show(actorId);
    if (said && g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, said); }
  }
  g.__thornswoodOffice = Object.assign({}, api, {
    /* What a press is told later, once Discord has answered: answer(actorId, pid, text). */
    answer: answer,
    /* E on a board in a hall: its notes to whoever pressed it. False when it is no group's board. */
    readBoard: function (refrId, actorId) {
      var notes = api.boardAt(refrId);
      if (!notes) { return false; }
      readers[actorId] = Number(refrId);
      mp.set(actorId, READ, { at: ++readAt, notes: notes });
      return true;
    },
    /* A press on the pages. Its answer goes to the pages as well as the chat box, which is behind the menu. */
    command: function (actorId, pid, line) {
      answers[actorId] = { n: ++stamp, text: '' };
      var said = api.command(actorId, pid, line);
      if (said) { answers[actorId] = { n: ++stamp, text: said }; }
      show(actorId);
      return said;
    }
  });
  if (g.__thornswoodBooks) { api.provide('book', g.__thornswoodBooks.provider); }
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('office', api.release); }
})();
