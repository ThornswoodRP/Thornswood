/* BOOKS-START */
/*
  FOUNDING A FACTION FROM A PARTY (#10471, docs/systems/factions.md, "Founding
  one"). Patrick, 27 Dec 2026: five or more of a party who stand together ask
  for a faction of their own, staff approve it, and the kind they pick is how
  the game knows a bandit or a cultist.

  The books block (groups.ts) makes one of these and hands itself in as host:
  a founded faction is a book of its own with book.founded, its kind, and no
  Leader role. This part has what comes before the book, and what only such a
  book has:

    gathering   the leader's request while the party agrees to it, in memory
                only: whoever agreed did so standing there, just now
    asks        what waits for staff, or came back refused, kept in books.json
                with the books: 'found', a new faction, 'name', a new name for
                one there is, and 'place', a place it cleared or kept from
                its holders (dungeon-claims.ts)
    word        what staff decided for somebody who was away, told the next
                time they are in the world, kept there too
    handing     the owner's offer to hand the faction to one of its members

  Everything that is saved is changed inside the books' own mutate, so a save
  that fails puts all of it back.
*/
var FOUNDED = {
  // as: the name dungeon-claims.json has for its kind.
  bandits: { name: 'Bandit Gang', of: 'a bandit gang', leader: '', as: 'Bandits' },
  // Its people learn the Daedric Cults' spells, as that faction's own do (progression.ts, TRADITIONS).
  cult: { name: 'Daedric Cult', of: 'a Daedric cult', leader: 'Daedric Cults Leader', as: 'Daedric Cults' },
  other: { name: 'Other', of: 'a faction', leader: '', as: '' }
};
function thornswoodFounding(host) {
  var NEED = 5, MOST_ABOUT = 500, MOST_WHY = 300, OFFER_MS = 45000;
  var DAY = 86400000, IDLE_DAYS = 30, SEEN_EVERY = 3600000;
  var asks = [], word = [], gathering = {}, handing = {};

  function kindOf(key) { return Object.prototype.hasOwnProperty.call(FOUNDED, key) ? FOUNDED[key] : null; }
  function low(s) { return String(s || '').trim().toLowerCase(); }
  function askOf(id) { return asks.filter(function (a) { return a.id === id; })[0] || null; }
  function foundAskOf(pid) { return asks.filter(function (a) { return a.what === 'found' && a.pid === pid; })[0] || null; }
  function nameAskOf(book) { return asks.filter(function (a) { return a.what === 'name' && a.book === book.id; })[0] || null; }
  function placeAskOf(book, key) { return asks.filter(function (a) { return a.what === 'place' && a.book === book.id && a.place === key; })[0] || null; }
  function bookOf(ask) { return ask.what === 'found' ? null : host.byId(ask.book); }
  function drop(ask) { asks = asks.filter(function (a) { return a !== ask; }); }

  // ------------------------------------------------------------- what is kept --
  function validAsk(a, books) {
    return !!a && typeof a === 'object' && /^[a-z0-9]{1,40}$/.test(a.id) &&
      Number.isInteger(a.pid) && a.pid > 0 && typeof a.by === 'string' && typeof a.account === 'string' && !!a.account &&
      typeof a.name === 'string' && !!a.name.trim() && a.name.length <= 60 &&
      typeof a.about === 'string' && a.about.length <= MOST_ABOUT && Number.isFinite(a.at) && a.at >= 0 &&
      (a.state === 'staff' ? a.why === '' : a.state === 'refused' && typeof a.why === 'string' && !!a.why && a.why.length <= MOST_WHY) &&
      Array.isArray(a.people) && a.people.every(function (p) { return p && Number.isInteger(p.pid) && p.pid > 0 && typeof p.name === 'string'; }) &&
      (a.what === 'found' ? !!kindOf(a.kind) && a.people.some(function (p) { return p.pid === a.pid; })
        : !!books[a.book] && !!books[a.book].founded && (a.what === 'name' ||
          (a.what === 'place' && a.state === 'staff' && typeof a.place === 'string' && !!a.place && Number.isFinite(a.held) && a.held >= 0)));
  }
  function load(doc, books) {
    asks = doc.asks === undefined ? [] : doc.asks;
    word = doc.word === undefined ? [] : doc.word;
    var ids = Object.create(null);
    if (!Array.isArray(asks) || !asks.every(function (a) {
      var ok = validAsk(a, books) && !ids[a.id];
      if (ok) { ids[a.id] = true; }
      return ok;
    })) { throw new Error('Saved faction requests cannot be verified'); }
    if (!Array.isArray(word) || !word.every(function (w) {
      return w && Number.isInteger(w.pid) && w.pid > 0 && typeof w.text === 'string' && !!w.text && w.text.length <= 1000;
    })) { throw new Error('Saved faction answers cannot be verified'); }
  }
  function kept() { return { asks: asks, word: word }; }
  function restore(was) { asks = was.asks; word = was.word; }

  /* Told now, or the next time they are in the world. The caller saves. */
  function tell(pid, text) {
    if (host.online()[pid]) { host.tell(pid, text); } else { word.push({ pid: pid, text: text }); }
  }

  // --------------------------------------------------------------- who may --
  /* On a request that is with staff, their own or somebody else's. */
  function waiting(pid) {
    return asks.some(function (a) {
      return a.what === 'found' && a.state === 'staff' && a.people.some(function (p) { return p.pid === pid; });
    });
  }
  /* Free to be one of the people a new faction starts with. but is the request they are on already. */
  function free(pid, but) {
    return !host.already(pid) && !asks.some(function (a) {
      return a !== but && a.what === 'found' && a.state === 'staff' && a.people.some(function (p) { return p.pid === pid; });
    });
  }
  /* Why this character cannot lead a new faction, or ''. */
  function leaderWhy(pid) {
    var r = host.rolesOf(pid);
    if (host.already(pid)) { return 'You are in a faction already.'; }
    if (waiting(pid)) { return 'You are on a request that is with staff.'; }
    if (r.staff || r.dev) { return 'Nobody on staff leads a faction.'; }
    if (host.owns(r.account)) { return 'Another character of yours leads a faction.'; }
    if (asks.some(function (a) { return a.what === 'found' && a.state === 'staff' && a.account === r.account; })) {
      return 'Another character of yours has a request with staff.';
    }
    return '';
  }
  function taken(name, book, ask) {
    return host.books().some(function (b) { return b !== book && low(b.name) === low(name); }) ||
      asks.some(function (a) { return a !== ask && a.what !== 'place' && a.state === 'staff' && low(a.name) === low(name); });
  }
  function wordsOf(kind, name, about, own) {
    if (!kindOf(kind)) { return { why: 'Pick what kind of faction it is.' }; }
    var named = host.clipName(name), text = String(about || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
    if (!named.name) { return { why: named.why }; }
    if (!text) { return { why: 'Say what it is for.' }; }
    if (text.length > MOST_ABOUT) { return { why: 'What it is for is at most ' + MOST_ABOUT + ' characters.' }; }
    if (taken(named.name, null, own)) { return { why: 'Another faction or business has that name.' }; }
    return { why: '', kind: kind, name: named.name, about: text };
  }

  // --------------------------------------------------- the party agrees to it --
  /* The leader's own party, or null when this person leads none. */
  function partyOf(pid) {
    var p = host.party(pid);
    return p && p.leader === pid ? p : null;
  }
  /* How it stands with one of the party, now. */
  function stands(g, pid, member) {
    var row = g && g.people[member];
    if (!free(member, null)) { return 'taken'; }
    if (!host.actorOf(member)) { return 'away'; }
    if (!host.together(pid, member)) { return 'far'; }
    if (!row) { return ''; }
    return row.state === 'asked' && host.now() - row.at > OFFER_MS ? 'late' : row.state;
  }
  function agreed(g, pid) {
    var p = partyOf(pid);
    return !p ? [] : p.members.filter(function (m) { return m === pid || stands(g, pid, m) === 'yes'; });
  }
  function gather(pid, kind, name, about) {
    var p = partyOf(pid), own = foundAskOf(pid), why = leaderWhy(pid);
    if (why) { return why; }
    if (!p) { return 'The leader of a party founds a faction.'; }
    if (p.members.length < NEED) { return 'A faction needs ' + NEED + ' in the party.'; }
    var said = wordsOf(kind, name, about, own);
    if (said.why) { return said.why; }
    var g = gathering[pid];
    // Whoever agreed, agreed to these words.
    if (!g || g.kind !== said.kind || g.name !== said.name || g.about !== said.about) {
      g = gathering[pid] = { kind: said.kind, name: said.name, about: said.about, people: {} };
    }
    var asked = 0, no = '';
    p.members.forEach(function (m) {
      var is = m === pid ? 'yes' : stands(g, pid, m);
      if (is === 'yes' || is === 'asked' || is === 'taken' || is === 'away' || is === 'far') { return; }
      var refused = host.offer('found', pid, m, kindOf(g.kind).of + ' called ' + g.name);
      if (refused) { no = refused; delete g.people[m]; return; }
      g.people[m] = { state: 'asked', at: host.now(), name: '' };
      asked++;
    });
    host.refresh();
    return asked ? '' : no || (agreed(g, pid).length >= NEED ? '' : 'There is nobody with you left to ask.');
  }
  /* One of them answers the prompt. Answers { ok, text }: what they are told. */
  function agree(pid, from, yes, name) {
    var g = gathering[from], row = g && g.people[pid], p = partyOf(from);
    if (!row || row.state !== 'asked' || host.now() - row.at > OFFER_MS || !p || p.members.indexOf(pid) < 0) {
      return { ok: false, text: 'That request has gone.' };
    }
    if (!yes) { row.state = 'no'; host.refresh(); return { ok: true, text: '' }; }
    var why = host.already(pid) ? 'You are in a faction already. Leave it first.'
      : waiting(pid) ? 'You are on a request that is with staff.'
      : !host.together(from, pid) ? 'You have to stand together. Ask them to send it again.' : '';
    if (why) { delete g.people[pid]; host.refresh(); return { ok: false, text: why }; }
    row.state = 'yes'; row.name = name || 'somebody';
    host.refresh();
    return { ok: true, text: 'You agreed to found ' + g.name + '.' };
  }

  // ------------------------------------------------------------ to the staff --
  /* The staff record has it, and whoever is in the world and may answer it is told. */
  function toStaff(pid, name, what) {
    host.sent(pid, name, what);
    Object.keys(host.online()).map(Number).filter(function (p) { return p !== pid && host.approves(p); }).forEach(function (p) {
      host.tell(p, name + ' asks ' + what + '. It is on Businesses and Factions, under Staff.');
    });
  }
  function send(pid, actorId) {
    var g = gathering[pid], own = foundAskOf(pid), why = leaderWhy(pid);
    if (why) { return why; }
    var who = g ? agreed(g, pid) : [];
    if (who.length < NEED) { return NEED + ' of you have to agree, and stand together.'; }
    if (taken(g.name, null, own)) { return 'Another faction or business has that name.'; }
    if (own) { drop(own); }
    var mine = host.nameOf(actorId, pid);
    asks.push({ id: host.id(), what: 'found', state: 'staff', why: '', at: host.now(), pid: pid, by: mine, account: host.rolesOf(pid).account,
                kind: g.kind, name: g.name, about: g.about,
                people: who.map(function (m) { return { pid: m, name: m === pid ? mine : g.people[m].name }; }) });
    host.save();
    delete gathering[pid];
    toStaff(pid, mine, 'to found ' + g.name + ', ' + kindOf(g.kind).of);
    host.refresh();
    return g.name + ' is with staff.';
  }
  /* A refused request, changed and sent again. The same people stand by it while its kind is the same (page card, 27 Dec 2026, A). */
  function again(pid, kind, name, about) {
    var own = foundAskOf(pid), why = leaderWhy(pid);
    if (!own || own.state !== 'refused') { return 'That request has gone.'; }
    if (why) { return why; }
    var said = wordsOf(kind, name, about, own);
    if (said.why) { return said.why; }
    if (said.kind !== own.kind) { return 'Another kind of faction needs ' + NEED + ' of you to agree again.'; }
    if (stillFree(own).length < NEED) { return 'Fewer than ' + NEED + ' of those who agreed are still free to join.'; }
    own.name = said.name; own.about = said.about; own.state = 'staff'; own.why = ''; own.at = host.now();
    host.save();
    toStaff(pid, own.by, 'again to found ' + own.name + ', ' + kindOf(own.kind).of);
    host.refresh();
    return own.name + ' is with staff.';
  }
  function takeBack(pid, id) {
    var ask = askOf(id), book = ask && bookOf(ask);
    if (!ask || !(ask.what === 'found' ? ask.pid === pid : host.mayLook(book, pid))) { return 'That request has gone.'; }
    drop(ask);
    host.save();
    host.refresh();
    return '';
  }
  /* A new name for a founded faction goes to staff first; until they say yes the old one stays. */
  function rename(book, pid, actorId, name) {
    var had = nameAskOf(book);
    if (had && had.state === 'staff' && had.name === name) { return ''; }
    if (taken(name, book, had)) { return 'Another faction or business has that name.'; }
    if (had) { drop(had); }
    var mine = host.nameOf(actorId, pid);
    asks.push({ id: host.id(), what: 'name', state: 'staff', why: '', at: host.now(), pid: pid, by: mine, account: host.rolesOf(pid).account,
                book: book.id, name: name, about: '', people: [] });
    toStaff(pid, mine, 'to call ' + book.name + ' ' + name);
    return '';
  }

  /*
    A place for a founded faction, which staff approve: one it cleared (held
    0), or one it kept from its holders, held being when their claim was made.
    Answers what whoever asked is told.
  */
  function askPlace(book, pid, place, held, about) {
    if (placeAskOf(book, place.key)) { return 'Your request for ' + place.name + ' is with staff.'; }
    var holder = host.placeHolder(place.key), m = book.members.filter(function (x) { return Number(x.pid) === pid; })[0], mine = m ? m.name : 'somebody';
    asks.push({ id: host.id(), what: 'place', state: 'staff', why: '', at: host.now(), pid: pid, by: mine, account: host.rolesOf(pid).account,
                book: book.id, name: place.name, about: about, people: [], place: place.key, held: held });
    host.save();
    toStaff(pid, mine, 'for ' + place.name + ' for ' + book.name + (holder ? ', which ' + holder.name + ' holds' : ''));
    host.refresh();
    return 'Your request for ' + place.name + ' is with staff.';
  }

  // ----------------------------------------------------------- staff answer it --
  function stillFree(ask) { return ask.people.filter(function (p) { return free(p.pid, ask); }); }
  /* Somebody the request is about, by their account: nobody answers their own. */
  function partOf(ask, pid) {
    var mine = host.rolesOf(pid).account, book = bookOf(ask), holder = ask.what === 'place' ? host.placeHolder(ask.place) : null;
    if (holder && host.holds(ask.place, pid)) { return true; }
    var people = ask.people.concat([{ pid: ask.pid }], book ? book.members : [], holder ? holder.people : []);
    return ask.account === mine || people.some(function (p) { return Number(p.pid) === pid || host.rolesOf(p.pid).account === mine; });
  }
  /* Why staff cannot approve it now, or ''. */
  function stops(ask) {
    if (ask.what === 'place') {
      var holder = host.placeHolder(ask.place);
      return holder && holder.at !== ask.held && holder.key !== 'book:' + ask.book ? holder.name + ' holds it now.' : '';
    }
    if (ask.what === 'name') { return taken(ask.name, host.byId(ask.book), ask) ? 'Another faction or business has that name now.' : ''; }
    var left = stillFree(ask);
    if (!left.some(function (p) { return p.pid === ask.pid; })) { return ask.by + ', who leads it, is in another faction now.'; }
    if (host.owns(ask.account)) { return ask.by + ' leads another faction now.'; }
    if (left.length < NEED) { return 'Fewer than ' + NEED + ' of them are still free to join.'; }
    return taken(ask.name, null, ask) ? 'Another faction or business has that name now.' : '';
  }
  function answer(pid, actorId, id, yes, why) {
    var ask = askOf(id);
    if (!host.approves(pid)) { return 'A Gamemaster, a Loremaster or the Council answers it.'; }
    if (!ask || ask.state !== 'staff') { return 'That request has gone.'; }
    if (partOf(ask, pid)) { return 'You are part of that request, so somebody else answers it.'; }
    if (ask.what === 'place') { return answerPlace(pid, actorId, ask, yes, why); }
    var book = bookOf(ask), was = book ? book.name : '';
    var what = book ? 'calling ' + was + ' ' + ask.name : 'founding ' + ask.name;
    if (yes) {
      var no = stops(ask);
      if (no) { return no; }
      drop(ask);
      if (book) { book.name = ask.name; tell(ask.pid, 'Staff approved the name. ' + was + ' is ' + ask.name + ' now.'); }
      else {
        host.make({ founded: ask.kind, name: ask.name, account: ask.account, owner: ask.pid, members: stillFree(ask) });
        ask.people.forEach(function (p) {
          tell(p.pid, p.pid === ask.pid ? 'Staff approved ' + ask.name + '. It is under Office in the Esc menu.'
            : host.already(p.pid) ? 'Staff approved ' + ask.name + ', and you are in it.' : 'Staff approved ' + ask.name + '. You are in another faction, so you are not in it.');
        });
      }
    } else {
      why = String(why || '').replace(/\s+/g, ' ').trim();
      if (!why) { return 'Say why, so they can change it.'; }
      ask.why = why.slice(0, MOST_WHY); ask.state = 'refused';
      tell(ask.pid, 'Staff refused ' + (book ? 'the name ' + ask.name : ask.name) + ': ' + ask.why);
    }
    host.save();
    host.answered(pid, host.nameOf(actorId, pid), ask.pid, ask.by, (yes ? 'approved ' : 'refused ') + what + (yes ? '' : ': ' + ask.why));
    host.refresh();
    return '';
  }

  /* A place: approved it is the faction's at once, and whoever held it is told. Refused, the request is over. */
  function answerPlace(pid, actorId, ask, yes, why) {
    var book = bookOf(ask), key = 'book:' + book.id, holder = host.placeHolder(ask.place), no = yes ? stops(ask) : '';
    if (no) { return no; }
    why = String(why || '').replace(/\s+/g, ' ').trim().slice(0, MOST_WHY);
    if (!yes && !why) { return 'Say why, so they can change it.'; }
    if (yes && (!holder || holder.key !== key) && !host.grantPlace(ask.place, key, Number(book.owner))) {
      return 'The register could not save it. Ask a Dev to check it.';
    }
    drop(ask);
    if (yes) {
      book.members.forEach(function (m) { tell(Number(m.pid), 'Staff approved it: ' + ask.name + ' is held for ' + book.name + '.'); });
      if (holder && holder.key !== key) {
        holder.people.forEach(function (p) { tell(p.pid, 'You do not hold ' + ask.name + ' any more: staff approved it for whoever took it. What is inside stays inside.'); });
      }
      asks.filter(function (a) { return a.what === 'place' && a.place === ask.place; }).forEach(function (a) {
        drop(a);
        tell(a.pid, 'Somebody else holds ' + a.name + ' now, so your request for it is over.');
      });
    } else { tell(ask.pid, 'Staff refused ' + ask.name + ' for ' + book.name + ': ' + why); }
    host.save();
    host.answered(pid, host.nameOf(actorId, pid), ask.pid, ask.by, (yes ? 'approved ' : 'refused ') + ask.name + ' for ' + book.name + (yes ? '' : ': ' + why));
    host.refresh();
    return '';
  }

  // ------------------------------------------------------------- handing it on --
  /* The owner offers it to one of its members, who has to say yes (page card, 27 Dec 2026, A). */
  function handOver(book, pid, member) {
    if (!book.founded || Number(book.owner) !== pid) { return 'Its owner hands it over.'; }
    if (Number(member.pid) === pid) { return 'It is yours already.'; }
    var no = keeperWhy(book, member) || (host.actorOf(member.pid) ? '' : member.name + ' is not in the world.') ||
      host.offer('hand', pid, member.pid, book.name);
    if (no) { return no; }
    handing[member.pid] = { book: book.id, from: pid, at: host.now() };
    host.refresh();
    return 'You asked ' + member.name + '. They have 45 seconds.';
  }
  /* Why a member cannot own the faction, or ''. */
  function keeperWhy(book, member) {
    var r = host.rolesOf(member.pid), other = host.owns(r.account);
    return r.staff || r.dev ? 'Nobody on staff leads a faction.' : other && other !== book ? member.name + ' leads another faction.' : '';
  }
  function takeOver(pid, yes) {
    var h = handing[pid], book = h && host.byId(h.book);
    delete handing[pid];
    if (!yes) { return { ok: true, text: '' }; }
    var member = book && book.members.filter(function (m) { return Number(m.pid) === pid; })[0];
    if (!member || host.now() - h.at > OFFER_MS || Number(book.owner) !== h.from) { return { ok: false, text: 'That request has gone.' }; }
    var no = keeperWhy(book, member);
    if (no) { return { ok: false, text: no }; }
    book.owner = pid;
    book.account = host.rolesOf(pid).account;
    host.save();
    host.refresh();
    return { ok: true, text: book.name + ' is yours now.' };
  }

  // ------------------------------------------------------- as the world goes on --
  /*
    Every five seconds. What staff decided is told to whoever is back, and a
    founded faction none of whose people has been in the world for thirty days
    is over (page card, 27 Dec 2026, A). book.seen is when somebody of it last
    was, written once an hour while they are.
  */
  function tick(here) {
    var changed = false, over = [];
    var back = word.filter(function (w) { return !!here[w.pid]; });
    if (back.length) { word = word.filter(function (w) { return !here[w.pid]; }); changed = true; }
    host.books().forEach(function (b) {
      if (!b.founded) { return; }
      if (b.members.some(function (m) { return !!here[m.pid]; })) {
        if (host.now() - b.seen >= SEEN_EVERY) { b.seen = host.now(); changed = true; }
      } else if (host.now() - b.seen >= IDLE_DAYS * DAY) { over.push(b); }
    });
    over.forEach(function (b) {
      tell(Number(b.owner), b.name + ' is over: none of its people was in the world for ' + IDLE_DAYS + ' days.');
      host.end(b);
    });
    if (!changed && !over.length) { return; }
    host.save();
    back.forEach(function (w) { host.tell(w.pid, w.text); });
    over.forEach(function (b) { host.ended(b); });
    if (over.length) { host.refresh(); }
  }
  /* A book is over, or a character is deleted: what was asked for them goes. */
  function forget(book) { asks = asks.filter(function (a) { return a.what === 'found' || a.book !== book.id; }); }
  function release(gone) {
    var n = asks.length + word.length, people = 0;
    asks = asks.filter(function (a) { return !gone(a.pid); });
    word = word.filter(function (w) { return !gone(w.pid); });
    asks.forEach(function (a) {
      var had = a.people.length;
      a.people = a.people.filter(function (p) { return !gone(p.pid); });
      people += had - a.people.length;
    });
    return n - asks.length - word.length + people;
  }

  // ------------------------------------------------------------ what is drawn --
  function askRow(ask) {
    return { id: ask.id, what: ask.what, state: ask.state, why: ask.why, at: ask.at, kind: ask.kind || '', name: ask.name, about: ask.about };
  }
  /* The Party page's part: what the leader may do, the request they are gathering, and the one they sent. */
  function view(pid, actorId) {
    var p = partyOf(pid), own = foundAskOf(pid), g = p && gathering[pid], out = {};
    if (own) {
      out.ask = askRow(own);
      out.ask.stands = stillFree(own).length >= NEED;
    }
    if (!p && !own) { return null; }
    out.need = NEED; out.most = MOST_ABOUT;
    out.kinds = Object.keys(FOUNDED).map(function (k) { return [k, FOUNDED[k].name]; });
    out.leads = !!p;
    out.why = own && own.state === 'staff' ? '' : leaderWhy(pid);
    if (p) {
      out.count = p.members.length;
      out.people = p.members.map(function (m) {
        return { pid: m, name: m === pid ? '' : host.nameSeen(pid, m), state: m === pid ? 'leader' : stands(g, pid, m) };
      });
      out.ready = !!g && agreed(g, pid).length >= NEED;
      if (g) { out.words = { kind: g.kind, name: g.name, about: g.about }; }
    }
    return out;
  }
  /* What waits for staff, for the Businesses and Factions page. */
  function staffView(pid) {
    var may = host.approves(pid);
    return asks.filter(function (a) { return a.state === 'staff'; }).map(function (a) {
      var row = askRow(a), book = bookOf(a), holder = a.what === 'place' ? host.placeHolder(a.place) : null;
      row.by = a.by;
      row.was = book ? book.name : '';
      row.holder = holder ? holder.name : '';
      row.kindName = kindOf(book ? book.founded : a.kind).name;
      row.people = a.people.map(function (p) { return { name: p.name, discord: host.discord(p.pid), free: free(p.pid, a) }; });
      row.own = partOf(a, pid);
      row.may = may && !row.own;
      row.stops = stops(a);
      return row;
    });
  }

  return {
    NEED: NEED, kindOf: kindOf, load: load, kept: kept, restore: restore, view: view, staffView: staffView,
    gather: gather, agree: agree, send: send, again: again, takeBack: takeBack, rename: rename, answer: answer,
    askPlace: askPlace, placeAsked: function (book, key) { return !!placeAskOf(book, key); },
    placeAsks: function (book) { return asks.filter(function (a) { return a.what === 'place' && a.book === book.id; }).map(askRow); },
    nameAsk: function (book) { var a = nameAskOf(book); return a ? askRow(a) : null; },
    handOver: handOver, takeOver: takeOver, keeperWhy: keeperWhy, tick: tick, forget: forget, release: release
  };
}
