/* The books block starts in founding.ts, and ends at the marker below. */
/*
  A LINE SAID TO A GROUP, to each of the readers in the world, on the group's
  own channel in the chat box. Somebody who turned off the writer's words does
  not get it, and it carries the name each reader knows the writer by; staff
  (isStaff) read the writer's own.
*/
function groupLine(name, kind, actorId, pid, text, readers, isStaff) {
  var g = globalThis, soc = g.__thornswoodSocial;
  if (typeof g.__thornswoodToProfile !== 'function' || !soc) { return; }
  readers.forEach(function (reader) {
    var readerActor = soc.actorForProfile(reader);
    if (!readerActor) { return; }
    var record = soc.read(readerActor);
    if (!record || (record.textOff && record.textOff[pid])) { return; }
    var named = isStaff(reader) ? soc.nameOfPerson(actorId) || 'somebody' : soc.nameSeenBy(readerActor, actorId);
    g.__thornswoodToProfile(reader, '[' + name + '] ' + named + ': ' + text, kind);
  });
}

/*
  A faction or a business book, kept here for the group. Not a page in a
  personal journal, and not stored on one character. docs/systems/factions.md.
*/
function thornswoodBooks(env) {
  env = env || {};
  var fs = env.fs;
  var path = env.path;
  if (!fs) { fs = require('fs'); }
  if (!path) { path = require('path'); }
  var privDir = env.privDir || 'private';
  var OFFER_MS = 45000;
  var MAX_MEMBERS = 40;
  var MAX_PRICES = 100;
  var MAX_CHAT = 50;
  var MAX_LINE = 300;
  var MAX_NAME = 60;
  var PERMS = ['Read', 'Speak', 'Prices', 'Invite', 'Roles', 'Coffer', 'Gold', 'Storage', 'Board', 'Events', 'Look', 'Officer'];
  var MAX_SHORT = 16, MAX_MOTTO = 80;
  var TAKING = ['invite', 'ask', 'closed'];
  var LOOK = { short: '', motto: '', letter: '', sigil: '', colours: ['#d9b25f', '#8a6a34', '#1b1408'] };
  var store = [];
  var ledgers = {};
  var told = {};
  // What staff set one trader to charge: { its reference: { hold, prices } }.
  var staffPrices = {};
  var leftAt = {};
  var seen = {};
  var seeded = false;
  var pending = {};
  var seq = 1;
  var active = true;
  var founding = thornswoodFounding(foundingHost());

  function now() { return env.now ? env.now() : Date.now(); }

  function rolesOf(pid) {
    var row;
    if (env.roles) { row = env.roles(pid); }
    else {
      var f = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBookRoles;
      row = (typeof f === 'function') ? f(pid) : null;
    }
    row = row || {};
    return {
      staff: !!row.staff,
      dev: !!row.dev,
      business: !!row.business,
      leads: Array.isArray(row.leads) ? row.leads.map(String) : [],
      account: row.account ? String(row.account) : ('p:' + Number(pid))
    };
  }

  /*
    A FACTION'S BOOK FOLLOWS ITS LEADER ROLE (#3317, Patrick, 22 Oct, page
    card q-3317-faction-books, A): one book per faction, owned by whoever
    holds that faction's Leader role in Discord, and it moves with the role.
    book.leader names the role. Whoever holds it is the owner, whatever
    account founded the book; book.owner and book.account follow the account
    that holds it the first time one of its characters opens the book, and
    that character is put in it. Another character on the same account is
    the owner as it is, so the book does not move between them. A faction
    book founded before #3317 has no leader and keeps the account rule it had.
  */
  function leads(book, pid) {
    return !!(book && book.leader) && rolesOf(pid).leads.indexOf(book.leader) !== -1;
  }

  function bookOfLeader(role) {
    for (var i = 0; i < store.length; i++) {
      if (store[i].kind === 'faction' && store[i].leader === role) { return store[i]; }
    }
    return null;
  }

  function followLeader(book, pid, name) {
    if (!leads(book, pid) || book.account === rolesOf(pid).account) { return false; }
    if (!memberOf(book, pid)) {
      if (book.members.length >= MAX_MEMBERS) { return false; }
      book.members.push({ pid: Number(pid), name: name || 'somebody', role: 'Member' });
    }
    book.owner = Number(pid);
    book.account = rolesOf(pid).account;
    return true;
  }

  function silenced(pid) {
    if (env.silenced && env.silenced(pid)) { return true; }
    var st = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodStaff;
    if (st && typeof st.silencedFor === 'function' && st.silencedFor(pid)) { return true; }
    return false;
  }

  function myName(actorId, pid) {
    if (env.nameOf) { return env.nameOf(actorId, pid) || 'somebody'; }
    var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
    if (soc && actorId && soc.nameOfPerson) { return soc.nameOfPerson(actorId) || 'somebody'; }
    return 'somebody';
  }

  function findWho(actorId, who) {
    if (env.find) { return env.find(actorId, who); }
    var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
    if (!soc || !soc.findPerson) {
      return { actorId: 0, pid: 0, name: '', why: 'Nobody here by that name.' };
    }
    var hit = soc.findPerson(who);
    if (!hit || !hit.actorId) {
      return { actorId: 0, pid: 0, name: '', why: (hit && hit.why) || 'Nobody here by that name.' };
    }
    return {
      actorId: hit.actorId,
      pid: soc.profileOf(hit.actorId),
      name: soc.nameOfPerson(hit.actorId),
      why: ''
    };
  }

  /*
    The name somebody who was asked in is shown by (#7476, #10882): their
    name when the one reading knows them, Stranger when not. The look prompt
    and the Invite buttons already say Stranger; the answer and the Asked
    list say the same.
  */
  function nameKnownBy(viewerActor, pid, name) {
    if (env.knows) { return env.knows(viewerActor, pid) ? name : 'Stranger'; }
    var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
    return soc && soc.knowsProfile && soc.knowsProfile(viewerActor, pid) ? name : 'Stranger';
  }

  function onlineMap() {
    if (env.online) { return env.online() || {}; }
    var out = {};
    var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
    var mp = (typeof globalThis !== 'undefined' ? globalThis : this).mp;
    try {
      var ids = (mp && mp.get) ? (mp.get(0, 'onlinePlayers') || []) : [];
      for (var i = 0; i < ids.length; i++) {
        var pid = soc ? soc.profileOf(ids[i]) : 0;
        if (!pid && mp && mp.get) { pid = Number(mp.get(ids[i], 'profileId')) || 0; }
        if (!pid) { continue; }
        var name = (soc && soc.nameOfPerson) ? soc.nameOfPerson(ids[i]) : '';
        out[pid] = name || 'somebody';
      }
    } catch (e) { }
    return out;
  }

  function office() { return globalThis.__thornswoodOffice || null; }

  /* Whoever answers a request for a faction: a Gamemaster, a Loremaster or the Council, as an event (events-register.ts). */
  function approves(pid) { return rolesOf(pid).staff && !!env.approves && !!env.approves(pid); }

  /* What founding.ts asks of the books and of the world. */
  function foundingHost() {
    return {
      now: now, rolesOf: rolesOf, nameOf: myName, clipName: clipName, byId: byId, save: save, refresh: refresh, online: onlineMap,
      approves: approves,
      books: function () { return store; },
      already: function (pid) { return already(pid, 'faction'); },
      owns: function (account) { return ownsKind(account, 'faction'); },
      mayLook: function (book, pid) { return hasPerm(book, pid, 'Look'); },
      id: newId,
      make: function (f) {
        store.push({ id: newId(), kind: 'faction', name: f.name, account: f.account, owner: f.owner, founded: f.founded, seen: now(),
          roles: [{ name: 'Member', perms: ['Read', 'Speak'] }],
          members: f.members.map(function (m) { return { pid: m.pid, name: m.name, role: 'Member' }; }), prices: [], chat: [] });
      },
      end: end, ended: letGo,
      tell: function (pid, text) { if (env.tell) { env.tell(pid, text); } },
      party: function (pid) { return env.party ? env.party(pid) : null; },
      actorOf: function (pid) { return env.actorOf ? env.actorOf(pid) : 0; },
      together: function (a, b) { return !!env.together && env.together(a, b); },
      nameSeen: function (viewer, pid) { return env.nameSeen ? env.nameSeen(viewer, pid) : 'somebody'; },
      discord: function (pid) { return env.discord ? env.discord(pid) : ''; },
      offer: function (kind, from, to, about) { return env.request ? env.request(kind, from, to, about) : 'Requests are unavailable right now.'; },
      sent: function (pid, name, what) { if (env.sent) { env.sent(pid, name, what); } },
      // The places the claim rules let a faction hold (dungeon-claims.ts), as the property block keeps them.
      placeHolder: function (key) { return env.placeHolder ? env.placeHolder(key) : null; },
      holds: function (key, pid) { return !!env.holds && env.holds(key, pid); },
      grantPlace: function (key, faction, pid) { return !!env.grantPlace && env.grantPlace(key, faction, pid); },
      answered: function (pid, name, who, whoName, what) { if (env.answered) { env.answered(pid, name, who, whoName, what); } }
    };
  }
  function newId() { seq += 1; return 'b' + seq.toString(36) + now().toString(36); }

  function refresh() {
    if (env.refresh) { env.refresh(); return; }
    if (office()) { office().refresh(''); }
    var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
    var mp = (typeof globalThis !== 'undefined' ? globalThis : this).mp;
    if (!soc || !soc.push || !mp || !mp.get) { return; }
    try {
      var ids = mp.get(0, 'onlinePlayers') || [];
      for (var i = 0; i < ids.length; i++) { soc.push(ids[i]); }
    } catch (e) { }
  }

  function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { return fallback; }
  }

  function writeJson(file, obj) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch (e) { }
    env.saveWhole(file, JSON.stringify(obj));
  }

  /*
    Both in the private folder, never data (#2582, 16 Oct). The resources
    port hands anything under data to anybody who asks, and both name
    people: every member of a book by profile id, and the moment each
    profile last left the world. Measured that morning: last-left.json
    answered 200 on 3000 (3 profile ids) and on 7788 (43). #541 moved the
    property register, the farm claims and the door list out of data for
    the same reason on 25 Sep. tests\test-2582-nothing-personal-served.js.
  */
  function booksFile() { return path.join(privDir, 'books.json'); }
  function leftFile() { return path.join(privDir, 'last-left.json'); }

  function loadStore() {
    var doc = null;
    if (fs.existsSync(booksFile())) {
      try {
        doc = JSON.parse(fs.readFileSync(booksFile(), 'utf8').replace(/^\uFEFF/, ''));
        if (!doc || !Array.isArray(doc.books)) { throw new Error('invalid saved books'); }
      } catch (e) { throw new Error('Saved books cannot be verified: ' + e.message); }
    }
    store = (doc && Array.isArray(doc.books)) ? doc.books : [];
    var bookIds = Object.create(null);
    for (var bi = 0; bi < store.length; bi++) {
      var book = store[bi];
      if (!book || typeof book !== 'object' || typeof book.id !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(book.id) || book.id === '__proto__' || bookIds[book.id] ||
          (book.kind !== 'business' && book.kind !== 'faction') ||
          typeof book.name !== 'string' || !book.name.trim() || book.name.length > MAX_NAME ||
          typeof book.account !== 'string' || !Number.isInteger(book.owner) ||
          // A faction book is vacant (owner 0, no account) while the
          // character that led it has been deleted and nobody holding its
          // Leader role has opened it since (#3317). Any other book has both.
          !(book.owner > 0 && book.account) && !(book.leader && book.owner === 0 && book.account === '') ||
          (book.leader !== undefined && (book.kind !== 'faction' || typeof book.leader !== 'string' ||
                                         !/^[^\n]{1,96} Leader$/.test(book.leader))) ||
          !Array.isArray(book.members) || book.members.length > MAX_MEMBERS ||
          !Array.isArray(book.roles) || !Array.isArray(book.chat) || book.chat.length > MAX_CHAT ||
          !validPrices(book.prices)) { throw new Error('Saved book entries cannot be verified'); }
      // One a party founded (#10471): its kind, and when somebody of it was last in the world.
      if (book.founded !== undefined && (book.kind !== 'faction' || book.leader !== undefined || !founding.kindOf(book.founded) ||
          !Number.isFinite(book.seen) || book.seen < 0)) { throw new Error('Saved founded factions cannot be verified'); }
      if ((book.look !== undefined && !validLook(book.look)) || (book.hall !== undefined && typeof book.hall !== 'string') ||
          (book.taking !== undefined && TAKING.indexOf(book.taking) < 0)) { throw new Error('Saved book looks cannot be verified'); }
      bookIds[book.id] = book;
      var members = Object.create(null);
      for (var mi = 0; mi < book.members.length; mi++) {
        var member = book.members[mi];
        if (!member || !Number.isInteger(member.pid) || member.pid <= 0 || members[member.pid] ||
            typeof member.name !== 'string' || typeof member.role !== 'string') {
          throw new Error('Saved book members cannot be verified');
        }
        members[member.pid] = true;
      }
      var roleNames = Object.create(null);
      for (var ri = 0; ri < book.roles.length; ri++) {
        var role = book.roles[ri];
        if (!role || typeof role.name !== 'string' || !role.name.trim() || role.name.length > MAX_NAME ||
            roleNames[role.name.toLowerCase()] || !Array.isArray(role.perms) ||
            !role.perms.every(function (p) { return PERMS.indexOf(p) >= 0; })) {
          throw new Error('Saved book roles cannot be verified');
        }
        roleNames[role.name.toLowerCase()] = true;
      }
      if (!roleNames.member || (book.owner > 0 && !members[book.owner]) || book.members.some(function (m) {
        return !roleNames[m.role.toLowerCase()];
      })) {
        throw new Error('Saved book role references cannot be verified');
      }
      for (var ci = 0; ci < book.chat.length; ci++) {
        var line = book.chat[ci];
        if (!line || !Number.isInteger(line.pid) || line.pid <= 0 || typeof line.name !== 'string' ||
            typeof line.text !== 'string' || line.text.length > MAX_LINE || !Number.isFinite(line.at) || line.at < 0) {
          throw new Error('Saved book chat cannot be verified');
        }
      }
    }
    ledgers = (doc && doc.ledgers && typeof doc.ledgers === 'object' && !Array.isArray(doc.ledgers)) ? doc.ledgers : {};
    if (doc && doc.ledgers !== undefined && doc.ledgers !== ledgers) { throw new Error('Saved book ledgers cannot be verified'); }
    for (var hold in ledgers) {
      if (!Object.prototype.hasOwnProperty.call(ledgers, hold)) { continue; }
      if (!validHold(hold) || !ledgers[hold] || typeof ledgers[hold] !== 'object' || Array.isArray(ledgers[hold])) {
        throw new Error('Saved book ledger hold cannot be verified');
      }
      for (var id in ledgers[hold]) {
        if (!Object.prototype.hasOwnProperty.call(ledgers[hold], id)) { continue; }
        if (id === '__proto__' || !ledgers[hold][id] || !validPrices(ledgers[hold][id].prices)) {
          throw new Error('Saved book ledger prices cannot be verified');
        }
        var entry = ledgers[hold][id];
        if (!bookIds[id] || entry.book !== id || entry.kind !== bookIds[id].kind ||
            typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > MAX_NAME ||
            !Number.isFinite(entry.at) || entry.at < 0) {
          throw new Error('Saved book ledger references cannot be verified');
        }
      }
    }
    told = (doc && doc.told) || {};
    if (!validTold(told)) { throw new Error('Saved book Discord roles cannot be verified'); }
    staffPrices = (doc && doc.staffPrices !== undefined) ? doc.staffPrices : {};
    if (!staffPrices || typeof staffPrices !== 'object' || Array.isArray(staffPrices) ||
        Object.keys(staffPrices).some(function (ref) {
          var row = staffPrices[ref];
          return !isTraderRef(ref) || !row || !validHold(row.hold) || !validPrices(row.prices) ||
            !row.prices.length || !row.prices.every(pricesBoth);
        })) { throw new Error('Saved staff prices cannot be verified'); }
    founding.load(doc || {}, bookIds);
    var left = readJson(leftFile(), null);
    leftAt = (left && typeof left === 'object' && !Array.isArray(left)) ? left : {};
  }

  function save() {
    try { writeJson(booksFile(), Object.assign({ books: store, ledgers: ledgers, told: told, staffPrices: staffPrices }, founding.kept())); }
    catch (e) {
      var failure = new Error('The server could not save the book. Nothing changed.');
      failure.bookSaveFailed = true;
      throw failure;
    }
    // Who is in a faction decides what its members cast in (#10547).
    if (env.saved) { env.saved(); }
    tellDiscord();
  }
  function saveLeft() { writeJson(leftFile(), leftAt); }

  /*
    A FACTION'S PEOPLE HOLD ITS ROLE IN DISCORD. Patrick, 21 Dec 2026: the
    Leader adds and removes people in the game only, and the bot sets the
    role. So the book says who is in the faction and Discord follows it: a
    member holds the faction's role ("Companions"), and one whose role in the
    book holds Officer its Officer role too ("Companions Officer").

    told is what Discord was last told, { "<Leader role>": { "<profile>":
    "member" or "officer" } }, kept in books.json. Whatever differs from the
    book is asked of the site (/api/faction), which sets the roles with the
    bot's token, one account at a time, and told is written once the site
    says it is so. Asked after every change of the books, and after every
    list the door reads from the site, so what the site could not be told
    while it was down it hears the next time it answers. That list also
    carries the roles each account holds, so told is put right from it first:
    somebody who left the Discord and came back is told of again. A role
    somebody was given before this, who is in no book, is not touched.

    The role is an account's and the book a character's, so two characters of
    one account in one faction hold it together, and it is taken when the
    last of them has left.
  */
  var RANK = { member: 1, officer: 2 };
  // The one faction that carries hauls and sails the trade ships: its people have both on its pages (U27, 16 Dec 2026).
  var COMPANY = 'Free Skyrim Trading Company Leader';
  var asking = false, refused = {};
  function validTold(all) {
    return !!all && typeof all === 'object' && !Array.isArray(all) && Object.keys(all).every(function (role) {
      var row = all[role];
      return /^[^\n]{1,96} Leader$/.test(role) && !!row && typeof row === 'object' && !Array.isArray(row) &&
        Object.keys(row).every(function (pid) { return /^[1-9]\d*$/.test(pid) && RANK[row[pid]] > 0; });
    });
  }
  /* Every account whose Discord role is not what the book says. */
  function untold() {
    var want = {}, out = [];
    store.forEach(function (b) {
      if (b.kind !== 'faction' || !b.leader) { return; }
      var row = want[b.leader] = {};
      b.members.forEach(function (m) { row[m.pid] = roleByName(b, m.role).perms.indexOf('Officer') >= 0 ? 'officer' : 'member'; });
    });
    Object.keys(Object.assign({}, told, want)).forEach(function (leader) {
      var is = told[leader] || {}, should = want[leader] || {}, accounts = {};
      Object.keys(Object.assign({}, is, should)).forEach(function (pid) {
        var id = rolesOf(Number(pid)).account, a = accounts[id] || (accounts[id] = { pids: [], is: '', should: '' });
        a.pids.push(pid);
        if ((RANK[is[pid]] || 0) > (RANK[a.is] || 0)) { a.is = is[pid]; }
        if ((RANK[should[pid]] || 0) > (RANK[a.should] || 0)) { a.should = should[pid]; }
      });
      Object.keys(accounts).forEach(function (id) {
        var a = accounts[id];
        if (a.is !== a.should) { out.push({ leader: leader, pids: a.pids, rank: a.should, should: should }); }
      });
    });
    return out;
  }
  function nameOfMember(leader, pid) {
    var book = bookOfLeader(leader), m = book && memberOf(book, pid);
    return m ? m.name : '';
  }
  function tellDiscord() {
    if (asking || !active || !env.ask) { return; }
    var next = untold().filter(function (d) { return !refused[d.leader + '/' + d.pids[0]]; })[0];
    if (!next) { return; }
    asking = true;
    env.ask('/api/faction', { leader: next.leader, who: Number(next.pids[0]), whoName: nameOfMember(next.leader, next.pids[0]), rank: next.rank },
      function (why, doc) {
        asking = false;
        if (why || !active) { return; }
        if (!doc || doc.ok !== true) {
          // The site said no to this one: the others go on, and it is asked again with the door's next list.
          refused[next.leader + '/' + next.pids[0]] = true;
          log('books: the site did not set', next.leader, 'faction role for profile', next.pids[0] + ':', (doc && doc.said) || 'no answer');
          tellDiscord();
          return;
        }
        var row = told[next.leader] || (told[next.leader] = {});
        next.pids.forEach(function (pid) { if (next.should[pid]) { row[pid] = next.should[pid]; } else { delete row[pid]; } });
        if (!Object.keys(row).length) { delete told[next.leader]; }
        save();
      });
  }

  loadStore();

  /*
    THE GUILD'S REWARD PRICES (#6180). Patrick, 15 Nov 2026, on the page
    (q-6180-guild-prices): "Guild work should be set by staff, give them all
    starting reward prices. The NPCs still wont buy or sell until ledgers are
    submitted". A guild commission pays each good it asks for at the good's
    reward price, never at a hold's ledger price; the ledgers above still set
    what a trader buys and sells. Every good a commission asks for has a
    starting price in the gamemode table COMMISSION_REWARD_PRICES
    (Build-MerchantTables.js says how it is worked out). Staff change one in
    the game with /book reward, and what they set is kept here, in the
    private folder beside the books, by the good's record; a good staff
    never changed pays its starting price.
  */
  // The gamemode hands the table in when it starts the books; a harness that
  // runs the books block alone gives none, and no good has a reward price.
  var REWARD_START = env.rewardPrices || { version: 1, items: [] };
  var rewardStart = {};
  var rewardOrder = [];
  (function () {
    var items = (REWARD_START && Array.isArray(REWARD_START.items)) ? REWARD_START.items : null;
    if (!items) { throw new Error('The guild\'s starting reward prices cannot be verified.'); }
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      if (!row || typeof row.item !== 'string' || !/^[0-9a-f]{1,8}:[^:]+$/i.test(row.item) ||
          typeof row.name !== 'string' || !row.name.trim() || !validGold(row.gold) || row.gold === null ||
          Object.prototype.hasOwnProperty.call(rewardStart, row.item.toLowerCase())) {
        throw new Error('The guild\'s starting reward prices cannot be verified.');
      }
      rewardStart[row.item.toLowerCase()] = { item: row.item, name: row.name, gold: row.gold };
      rewardOrder.push(row.item.toLowerCase());
    }
  })();
  var rewardSet = {};
  function rewardsFile() { return path.join(privDir, 'commission-rewards.json'); }
  (function loadRewards() {
    if (!fs.existsSync(rewardsFile())) { return; }
    var doc;
    try { doc = JSON.parse(fs.readFileSync(rewardsFile(), 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { throw new Error('Saved guild reward prices cannot be verified: ' + e.message); }
    if (!doc || doc.version !== 1 || !doc.items || typeof doc.items !== 'object' || Array.isArray(doc.items)) {
      throw new Error('Saved guild reward prices cannot be verified.');
    }
    for (var key in doc.items) {
      if (!Object.prototype.hasOwnProperty.call(doc.items, key)) { continue; }
      // A good no commission asks for any more is kept, so a price staff set
      // is never lost, and asked for by nothing.
      if (!/^[0-9a-f]{1,8}:[^:]+$/i.test(key) || key !== key.toLowerCase() ||
          !validGold(doc.items[key]) || doc.items[key] === null) {
        throw new Error('Saved guild reward prices cannot be verified.');
      }
      rewardSet[key] = doc.items[key];
    }
  })();

  function rewardPrice(desc) {
    var key = String(desc || '').toLowerCase();
    if (!active || !Object.prototype.hasOwnProperty.call(rewardStart, key)) { return null; }
    var start = rewardStart[key];
    var gold = Object.prototype.hasOwnProperty.call(rewardSet, key) ? rewardSet[key] : start.gold;
    return { item: start.item, name: start.name, gold: gold, start: start.gold };
  }

  // The good a staff member named: by its name or its record, whole, any case.
  function rewardGood(words) {
    var said = words.join(' ').trim().toLowerCase();
    if (!said) { return null; }
    if (Object.prototype.hasOwnProperty.call(rewardStart, said)) { return rewardStart[said]; }
    var hit = null;
    for (var i = 0; i < rewardOrder.length; i++) {
      var row = rewardStart[rewardOrder[i]];
      if (row.name.toLowerCase() === said) {
        if (hit) { return 'two'; }
        hit = row;
      }
    }
    return hit;
  }

  // A good's reward price, or null for its starting one. Answers '' or why not.
  function setReward(desc, gold) {
    var key = String(desc || '').toLowerCase();
    if (!active || !Object.prototype.hasOwnProperty.call(rewardStart, key)) { return 'Guild work does not ask for that.'; }
    if (!validGold(gold)) { return 'That is not a price in gold.'; }
    var next = JSON.parse(JSON.stringify(rewardSet));
    if (gold === null || gold === rewardStart[key].gold) { delete next[key]; } else { next[key] = gold; }
    try { writeJson(rewardsFile(), { version: 1, items: next }); }
    catch (e) { return 'The server could not save the reward price. Nothing changed.'; }
    rewardSet = next;
    return '';
  }

  function reward(pid, words) {
    var r = rolesOf(pid);
    if (!r.staff && !r.dev) { return 'Only staff set what guild work pays.'; }
    var last = String(words[words.length - 1] || '').toLowerCase();
    var setting = words.length >= 2 && (/^(0|[1-9][0-9]{0,9})$/.test(last) || last === 'start');
    var good = rewardGood(setting ? words.slice(0, -1) : words);
    if (!good) {
      return 'Name a good guild work asks for to read its price; add a price in gold to set it, ' +
             'or start to put it back on its starting price.';
    }
    if (good === 'two') { return 'Two goods have that name. Name it by its record instead.'; }
    var key = good.item.toLowerCase();
    if (!setting) {
      var now = rewardPrice(key);
      return good.name + ' pays ' + now.gold + ' gold each in guild work (it started at ' + now.start + ').';
    }
    var why = setReward(key, last === 'start' ? null : Number(last));
    if (why) { return why; }
    return good.name + ' now pays ' + rewardPrice(key).gold + ' gold each in guild work. ' +
           'Work already taken keeps the pay it was taken at.';
  }

  function byId(id) {
    var want = String(id || '');
    for (var i = 0; i < store.length; i++) {
      if (store[i].id === want) { return store[i]; }
    }
    return null;
  }

  function memberOf(book, pid) {
    var n = Number(pid);
    var rows = (book && book.members) || [];
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i].pid) === n) { return rows[i]; }
    }
    return null;
  }

  function roleByName(book, name) {
    var low = String(name || '').toLowerCase();
    var rows = (book && book.roles) || [];
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].name || '').toLowerCase() === low) { return rows[i]; }
    }
    return null;
  }

  function ownsKind(account, kind) {
    for (var i = 0; i < store.length; i++) {
      if (store[i].account === account && store[i].kind === kind) { return store[i]; }
    }
    return null;
  }

  /* plain leaves the staff roles out: what this character is to the group, whoever runs them. */
  function isOwner(book, pid, plain) {
    var r = rolesOf(pid);
    if (r.staff && !plain) { return true; }
    if (book.leader) { return leads(book, pid); }
    if (!book.founded && r.account && book.account === r.account) { return true; }
    return Number(book.owner) === Number(pid);
  }

  /*
    A FROZEN BUSINESS (#4305). Patrick, 6 Dec 2026
    (dec_lSLk_WE82TPJfLmaZjbetg, A): while the owner's account no longer
    holds Business Owner (or the Dev role a Dev founded it with), the book,
    its members and its chat stay, nobody sets or submits its prices, and
    the lists it left in the holds' boxes stop counting in traders' prices
    but stay stored. When the role is back, all of it works again. Nothing
    is stored for it: each read asks the door's role list, so the freeze
    follows the role and has no flag of its own to fall out of step. A list
    that is not there (null) freezes nothing. Staff can still hand the book
    to a member whose account holds the role.
  */
  function frozen(book) {
    if (!book || book.kind !== 'business') { return false; }
    var f = typeof env.businessHeld === 'function' ? env.businessHeld :
      (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBusinessHeld;
    if (typeof f !== 'function') { return false; }
    return f(book.owner) === false;
  }

  function frozenWhy(book) {
    return book.name + ' is frozen: its owner\'s Discord account no longer holds Business Owner. ' +
           'Its prices come back when the role does.';
  }

  function hasPerm(book, pid, perm, plain) {
    if (perm === 'Prices' && frozen(book)) { return false; }
    return permOf(book, pid, perm, plain);
  }

  // The permission a role gives, frozen or not: the price commands find a
  // frozen book by it, so they can say it is frozen rather than that the
  // person is in no book.
  function frozenFor(book, pid) {
    return frozen(book) && permOf(book, pid, 'Prices');
  }

  function permOf(book, pid, perm, plain) {
    if (isOwner(book, pid, plain)) { return true; }
    var m = memberOf(book, pid);
    if (!m) { return false; }
    var role = roleByName(book, m.role);
    return !!(role && role.perms && role.perms.indexOf(perm) !== -1);
  }

  /* What this person may hand out in the book (#4304). The owner, and staff,
     every permission; anybody else only what their own role holds. Roles is
     the right to arrange the roles that sit within your own, so it never
     gives a permission its holder does not hold, the holder's own role
     included. */
  function permsOf(book, pid, plain) {
    // Officer is the faction's Officer role in Discord, which a business and a founded faction have none of.
    if (isOwner(book, pid, plain)) { return PERMS.filter(function (p) { return p !== 'Officer' || (book.kind === 'faction' && !book.founded); }); }
    var m = memberOf(book, pid);
    var role = m ? roleByName(book, m.role) : null;
    return role && role.perms ? role.perms.slice() : [];
  }

  // The permissions in a list that this person does not hold.
  function beyond(book, pid, perms, plain) {
    var held = permsOf(book, pid, plain);
    var out = [];
    for (var i = 0; i < (perms || []).length; i++) {
      if (held.indexOf(perms[i]) === -1) { out.push(perms[i]); }
    }
    return out;
  }

  /* A role that holds a permission this person lacks is out of their reach:
     they cannot change it, rename it, or move anyone onto it or off it. */
  function outOfReach(book, pid, role, plain) {
    var past = beyond(book, pid, role.perms, plain);
    if (!past.length) { return ''; }
    return role.name + ' holds ' + past.join(', ') + ', which you do not hold, ' +
           'so the owner changes it.';
  }

  /* In the group: a member, or a character of whoever owns it. */
  function belongs(book, pid) {
    if (memberOf(book, pid)) { return true; }
    if (book.leader) { return leads(book, pid); }
    // The five who founded one are characters, and so is its owner: no other character of theirs is in it.
    if (book.founded) { return false; }
    var r = rolesOf(pid);
    return !!(r.account && book.account === r.account);
  }

  function canSee(book, pid) { return rolesOf(pid).staff || belongs(book, pid); }

  /*
    ONE BUSINESS AND ONE FACTION TO A CHARACTER (Patrick, 21 Dec 2026): the
    one of this kind they are in already, or null. It is asked when somebody
    founds or joins one, so a character in two from before keeps both.
  */
  function already(pid, kind, but) {
    for (var i = 0; i < store.length; i++) {
      if (store[i] !== but && store[i].kind === kind && belongs(store[i], pid)) { return store[i]; }
    }
    return null;
  }

  function clipName(name) {
    var n = String(name || '').replace(/\s+/g, ' ').trim();
    if (!n) { return { name: '', why: 'A name is needed.' }; }
    if (n.length > MAX_NAME) { return { name: '', why: 'A name is at most 60 characters.' }; }
    return { name: n, why: '' };
  }

  function found(actorId, pid, kind, name) {
    if (kind !== 'business' && kind !== 'faction') {
      return 'That kind is business or faction.';
    }
    var named = clipName(name);
    if (!named.name) { return named.why; }
    var r = rolesOf(pid);
    // A Dev may found one business. Any other account needs Business Owner.
    if (kind === 'business' && !r.business && !r.dev) {
      return 'Your Discord account does not hold Business Owner.';
    }
    if (kind === 'business' && ownsKind(r.account, kind)) {
      return 'This account already has a business.';
    }
    if (kind === 'business' && already(pid, kind)) { return 'You are in a business already. Leave it first.'; }
    // A faction's book is its Leader's (#3317), one per faction.
    var leader = '';
    if (kind === 'faction') {
      if (!r.leads.length) {
        return 'A faction\'s book belongs to whoever holds its Leader role in Discord, ' +
               'and your Discord account holds none.';
      }
      for (var li = 0; li < r.leads.length && !leader; li++) {
        if (!bookOfLeader(r.leads[li])) { leader = r.leads[li]; }
      }
      if (!leader) { return 'Your faction already has its book.'; }
      if (already(pid, kind)) { return 'You are in a faction already. Leave it first.'; }
    }
    var book = {
      id: newId(),
      kind: kind,
      name: named.name,
      account: r.account,
      owner: Number(pid),
      roles: [{ name: 'Member', perms: ['Read', 'Speak'] }],
      members: [{ pid: Number(pid), name: myName(actorId, pid), role: 'Member' }],
      prices: [],
      chat: []
    };
    if (leader) { book.leader = leader; }
    store.push(book);
    save();
    refresh();
    return 'Founded ' + book.name + '.';
  }

  function ownsAccount(book, pid) {
    var r = rolesOf(pid);
    if (book.leader) { return leads(book, pid) || Number(book.owner) === Number(pid); }
    return Number(book.owner) === Number(pid) || (!book.founded && !!r.account && book.account === r.account);
  }

  function leave(book, pid) {
    if (!memberOf(book, pid)) { return 'You are not in that book.'; }
    if (ownsAccount(book, pid)) { return 'The owner disbands a book. A member can leave.'; }
    book.members = book.members.filter(function (m) { return Number(m.pid) !== Number(pid); });
    save();
    refresh();
    return 'You left ' + book.name + '.';
  }

  /* Who may bring somebody in: roles with Invite, and every member while anybody may ask to join. */
  function mayInvite(book, pid, plain) {
    return book.taking !== 'closed' && (hasPerm(book, pid, 'Invite', plain) || (book.taking === 'ask' && !!memberOf(book, pid)));
  }

  /* who is somebody near them, by the form id the look prompt names them by. */
  function invite(actorId, pid, book, who) {
    if (book.taking === 'closed') { return book.name + ' is not taking people.'; }
    if (!mayInvite(book, pid)) { return 'You cannot invite someone to that book.'; }
    if (!who) { return 'Invite whom?'; }
    if (book.members.length >= MAX_MEMBERS) { return book.name + ' is full.'; }
    var hit = findWho(actorId, who);
    if (!hit.pid) { return hit.why || 'Nobody here by that name.'; }
    if (Number(hit.pid) === Number(pid)) { return 'That is you.'; }
    if (memberOf(book, hit.pid)) { return 'They are already in it.'; }
    // The P prompt says which book it is, "the business The Bee" (#1591).
    var about = 'the ' + book.kind + ' ' + book.name;
    var asked = '';
    if (env.offer) { asked = env.offer(actorId, hit.actorId, about) || ''; }
    else {
      var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
      if (soc && soc.offer && hit.actorId) { asked = soc.offer('book', actorId, hit.actorId, about) || ''; }
    }
    if (asked) { return asked; }
    pending[hit.pid] = { bookId: book.id, from: Number(pid), at: now(), name: hit.name || 'somebody' };
    refresh();
    return 'You asked ' + nameKnownBy(actorId, hit.pid, hit.name || 'them') + '. They have 45 seconds.';
  }

  function accept(pid, name) {
    var p = pending[Number(pid)] || pending[pid];
    if (!p || now() - p.at > OFFER_MS) {
      delete pending[pid];
      return { ok: false, text: 'That offer has gone.' };
    }
    var book = byId(p.bookId);
    delete pending[pid];
    if (!book) { return { ok: false, text: 'That book is gone.' }; }
    if (memberOf(book, pid)) { return { ok: false, text: 'You are already in ' + book.name + '.' }; }
    // Said to them and not to whoever asked: which group somebody is in is theirs to tell.
    if (already(pid, book.kind, book)) {
      return { ok: false, text: 'You are in a ' + book.kind + ' already. Leave it first.' };
    }
    if (book.members.length >= MAX_MEMBERS) {
      return { ok: false, text: book.name + ' is full.' };
    }
    book.members.push({ pid: Number(pid), name: name || 'somebody', role: 'Member' });
    save();
    refresh();
    return { ok: true, text: 'You joined ' + book.name + '.' };
  }

  function decline(pid) { delete pending[pid]; }

  function sayLine(pid, actorId, book, line) {
    if (!hasPerm(book, pid, 'Speak')) { return 'You cannot write in that book.'; }
    if (silenced(pid)) { return 'You are silenced, so this book takes no line.'; }
    var text = String(line == null ? '' : line).replace(/\s+/g, ' ').trim();
    if (!text) { return 'Say what?'; }
    if (text.length > MAX_LINE) { text = text.slice(0, MAX_LINE); }
    book.chat = book.chat || [];
    book.chat.push({
      at: now(), pid: Number(pid), name: myName(actorId, pid), text: text
    });
    if (book.chat.length > MAX_CHAT) {
      book.chat = book.chat.slice(book.chat.length - MAX_CHAT);
    }
    save();
    refresh();
    // The same Read-authorized recipients as the journal, with personal
    // boundaries honored and a server-controlled channel for the chat box.
    groupLine(book.name, book.kind, actorId, pid, text, Object.keys(onlineMap()).map(Number).filter(function (reader) {
      return canSee(book, reader) && hasPerm(book, reader, 'Read');
    }), function (reader) { return rolesOf(reader).staff; });
    return '';
  }

  function parseGold(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s || s === '-') { return { ok: true, n: null }; }
    if (!/^\d+$/.test(s)) { return { ok: false }; }
    var n = Number(s);
    return validGold(n) ? { ok: true, n: n } : { ok: false };
  }

  function setPrice(book, item, buyRaw, sellRaw) {
    var named = clipName(item);
    if (!named.name) { return named.why; }
    var buy = parseGold(buyRaw);
    var sell = parseGold(sellRaw);
    if (!buy.ok || !sell.ok) { return 'A price is a whole number of gold, or a blank.'; }
    // A line that pays more for a thing than it asks for it would have a
    // guild trader buy above its own sell (#4530).
    if (buy.n !== null && sell.n !== null && buy.n > sell.n) {
      return 'The buy price on a line cannot be above its sell price.';
    }
    book.prices = book.prices || [];
    var low = named.name.toLowerCase();
    for (var i = 0; i < book.prices.length; i++) {
      if (String(book.prices[i].name || '').toLowerCase() === low) {
        book.prices[i] = { name: named.name, buy: buy.n, sell: sell.n };
        save();
        refresh();
        return 'Set ' + named.name + ' in ' + book.name + '.';
      }
    }
    if (book.prices.length >= MAX_PRICES) { return 'The list is full. 100 lines.'; }
    book.prices.push({ name: named.name, buy: buy.n, sell: sell.n });
    save();
    refresh();
    return 'Set ' + named.name + ' in ' + book.name + '.';
  }

  function dropPrice(book, item) {
    var low = String(item || '').trim().toLowerCase();
    if (!low) { return 'Which line?'; }
    var keep = [];
    var gone = false;
    var rows = book.prices || [];
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].name || '').toLowerCase() === low) { gone = true; }
      else { keep.push(rows[i]); }
    }
    if (!gone) { return 'No line by that name.'; }
    book.prices = keep;
    save();
    refresh();
    return 'Removed ' + String(item).trim() + '.';
  }

  function newRole(book, name) {
    var title = clipName(name);
    if (!title.name) { return title.why; }
    if (roleByName(book, title.name)) { return 'That role is already there.'; }
    book.roles.push({ name: title.name, perms: [] });
    save();
    refresh();
    return 'Made the role ' + title.name + '.';
  }

  function renameRole(book, pid, was, name) {
    var role = roleByName(book, was);
    if (!role) { return 'No role by that name.'; }
    if (role.name === 'Member') { return 'Member stays, so a new person has a role to land on.'; }
    var no = outOfReach(book, pid, role);
    if (no) { return no; }
    var next = clipName(name);
    if (!next.name) { return next.why; }
    if (roleByName(book, next.name) && roleByName(book, next.name) !== role) { return 'That role is already there.'; }
    var old = role.name;
    role.name = next.name;
    book.members.forEach(function (m) { if (m.role === old) { m.role = next.name; } });
    save();
    refresh();
    return 'Renamed ' + old + ' to ' + next.name + '.';
  }

  function setPerms(book, pid, name, perms) {
    var role = roleByName(book, name);
    if (!role) { return 'No role by that name.'; }
    var no = outOfReach(book, pid, role);
    if (no) { return no; }
    var wanted = PERMS.filter(function (p) { return Array.isArray(perms) && perms.indexOf(p) >= 0; });
    var notHeld = beyond(book, pid, wanted);
    if (notHeld.length) {
      return 'You can give only a permission you hold yourself, and you do not hold ' + notHeld.join(', ') + '.';
    }
    role.perms = wanted;
    save();
    refresh();
    return 'Set ' + role.name + '.';
  }

  function handTo(book, pid, member) {
    if (!rolesOf(pid).staff) { return 'Staff hand a book on.'; }
    if (book.leader) {
      return 'This book moves with the ' + book.leader + ' role in Discord, not by hand.';
    }
    if (Number(member.pid) === Number(book.owner)) { return 'They already own it.'; }
    // One business to a Discord account, as founding holds it (#4889): a
    // hand-on to an account that already owns another business is refused.
    // Another character on the owner's own account still owns just this one.
    var toAccount = rolesOf(member.pid).account;
    if (book.founded) {
      var no = founding.keeperWhy(book, member);
      if (no) { return no; }
    }
    var other = book.kind === 'business' ? ownsKind(toAccount, 'business') : null;
    if (other && other !== book) {
      return member.name + '\'s Discord account already has a business, ' + other.name +
             ', and an account has one. It stays with its owner.';
    }
    book.owner = Number(member.pid);
    book.account = toAccount;
    save();
    refresh();
    return member.name + ' owns ' + book.name + ' now.';
  }

  function disband(book, pid) {
    if (!isOwner(book, pid)) { return 'The owner disbands a book.'; }
    var name = book.name;
    end(book);
    save();
    letGo(book);
    refresh();
    return 'Disbanded ' + name + '.';
  }

  /* A group is over: out of the books, with its price lists and what it asked staff for. Once that is saved, letGo. */
  function end(book) {
    store = store.filter(function (b) { return b !== book; });
    forgetLedger(book.id);
    founding.forget(book);
  }

  /* The coffer and the notes of a group that is over (the office block), and the places held for it. */
  function letGo(book) {
    if (book.founded && env.freePlaces) { env.freePlaces(); }
    var no = office() ? office().forget('book:' + book.id, ownerOf(book)) : '';
    if (no) { log('books: the coffer of', book.name, 'was not let go:', no); }
  }
  function ownerOf(book) {
    var m = memberOf(book, book.owner);
    return { pid: Number(book.owner) || 0, name: (m && m.name) || 'somebody' };
  }

  function standingHold(actorId) {
    if (env.atBox) { return String(env.atBox(actorId) || ''); }
    var prop = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodProperty;
    if (prop && typeof prop.holdStanding === 'function') {
      return String(prop.holdStanding(actorId) || '');
    }
    return '';
  }

  function validHold(hold) {
    return ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath',
      'morthal', 'dawnstar', 'winterhold', 'ravenrock'].indexOf(hold) >= 0;
  }

  function validGold(n) {
    return n === null || (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2147483647);
  }

  function validPrices(rows) {
    if (!Array.isArray(rows) || rows.length > MAX_PRICES) { return false; }
    var names = Object.create(null);
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || typeof row.name !== 'string' || !row.name.trim() || row.name.length > MAX_NAME ||
          !validGold(row.buy) || !validGold(row.sell)) { return false; }
      var key = row.name.trim().toLowerCase();
      if (names[key]) { return false; }
      names[key] = true;
    }
    return true;
  }

  function copyPrices(book) {
    var out = [];
    var rows = (book && book.prices) || [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      out.push({
        name: row.name,
        buy: (row.buy == null || row.buy === '') ? null : Number(row.buy),
        sell: (row.sell == null || row.sell === '') ? null : Number(row.sell)
      });
    }
    return out;
  }

  function forgetLedger(id) {
    var want = String(id || '');
    for (var hold in ledgers) {
      if (!Object.prototype.hasOwnProperty.call(ledgers, hold)) { continue; }
      if (ledgers[hold] && ledgers[hold][want]) { delete ledgers[hold][want]; }
    }
  }

  function submittedHolds(id) {
    var want = String(id || '');
    var out = [];
    for (var hold in ledgers) {
      if (!Object.prototype.hasOwnProperty.call(ledgers, hold)) { continue; }
      if (ledgers[hold] && ledgers[hold][want]) { out.push(hold); }
    }
    out.sort();
    return out;
  }

  function roundGold(n) {
    return Math.floor(Number(n) + 0.5);
  }

  /*
    WHAT A GUILD TRADER IS QUOTED (#4530). One buy and one sell for an
    item, taken from the same lines, so a trader never offers more for an
    item than it sells it for. Before, each side was averaged on its own
    and skipped its own blanks, a hold with no price for one side borrowed
    that side alone from the other holds, and a price was kept under the
    label a book used, not the item; any of the three could put the buy
    above the sell, and someone could sell to the trader and buy it back
    until its purse was empty.

    So (Patrick, 12 Nov 2026, docs/DECIDED.md): only a line with both a
    buy and a sell prices a trader. Every label that names the same item
    (as __thornswoodResolveItem reads it) is one item. A hold's price is
    the average buy and the average sell of its submitted lines for that
    item that carry both, with the buy not above the sell. setPrice
    refuses a line whose buy is above its own sell, and one saved before
    that rule prices nothing. A line with one side blank stays in the book
    and shows in J, but no trader uses it. A hold with no such line
    borrows the other holds' pairs whole, the average of each hold's buy
    and of each hold's sell, never one side alone. Each pair has its buy
    at or under its sell, so their averages do too, and rounding keeps the
    order.
  */
  function itemKey(label) {
    var text = String(label || '').trim();
    var resolveFn = typeof env.resolve === 'function' ? env.resolve :
      (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodResolveItem;
    if (typeof resolveFn === 'function') {
      // It answers { error } for a name it cannot place, and never throws.
      var found = resolveFn(text);
      if (found && !found.error && found.baseId) { return 'item:' + (Number(found.baseId) >>> 0); }
    }
    return 'label:' + text.toLowerCase();
  }

  function pricesBoth(row) {
    return row && row.buy != null && row.buy !== '' && row.sell != null && row.sell !== '' &&
      Number(row.buy) <= Number(row.sell);
  }

  // A copy in a hold's box counts unless its book is a frozen business
  // (#4305). The copy stays stored, and counts again when the role is back.
  function counts(id) {
    return !frozen(byId(id));
  }

  function holdPair(hold, key) {
    var bag = ledgers[hold];
    if (!bag) { return null; }
    var buys = [];
    var sells = [];
    for (var id in bag) {
      if (!Object.prototype.hasOwnProperty.call(bag, id) || !counts(id)) { continue; }
      var rows = (bag[id] && bag[id].prices) || [];
      for (var i = 0; i < rows.length; i++) {
        if (!pricesBoth(rows[i]) || itemKey(rows[i].name) !== key) { continue; }
        buys.push(Number(rows[i].buy));
        sells.push(Number(rows[i].sell));
      }
    }
    if (!buys.length) { return null; }
    return { buy: meanGold(buys), sell: meanGold(sells) };
  }

  function meanGold(nums) {
    if (!nums.length) { return null; }
    var sum = 0;
    for (var i = 0; i < nums.length; i++) { sum += nums[i]; }
    return roundGold(sum / nums.length);
  }

  function itemPrice(hold, key) {
    var own = holdPair(hold, key);
    if (own) { return own; }
    var buys = [];
    var sells = [];
    for (var name in ledgers) {
      if (!Object.prototype.hasOwnProperty.call(ledgers, name) || name === hold) { continue; }
      var pair = holdPair(name, key);
      if (pair) { buys.push(pair.buy); sells.push(pair.sell); }
    }
    if (!buys.length) { return { buy: null, sell: null }; }
    return { buy: meanGold(buys), sell: meanGold(sells) };
  }

  /*
    A PRICE STAFF SET ON ONE TRADER (Patrick, round four, U19: it "holds until
    the next price list"). It is kept beside the lists, by the trader's
    reference, and stands in front of the lists for that trader alone. The next
    list put in its hold's box clears it, in the same save (submit). It has both
    sides, the buy not above the sell, as every price a trader uses does.
  */
  function isTraderRef(ref) {
    return typeof ref === 'string' && /^[0-9a-f]{1,8}:[^:]{1,100}$/i.test(ref);
  }

  function staffPair(hold, key, trader) {
    var set = isTraderRef(trader) && Object.prototype.hasOwnProperty.call(staffPrices, trader) ? staffPrices[trader] : null;
    if (!set || set.hold !== hold) { return null; }
    for (var i = 0; i < set.prices.length; i++) {
      if (itemKey(set.prices[i].name) === key) { return { buy: set.prices[i].buy, sell: set.prices[i].sell }; }
    }
    return null;
  }

  // changes: [{ name, buy, sell }]; both null puts the item back on the lists.
  // Every change is saved, or none is. Answers '' or why not.
  function setTraderPrices(trader, hold, changes) {
    var name = String(hold || '').toLowerCase();
    if (!active) { return 'The books are unavailable while their saved state is checked.'; }
    if (!isTraderRef(trader) || !validHold(name) || !Array.isArray(changes)) { return 'That trader cannot be priced.'; }
    var had = Object.prototype.hasOwnProperty.call(staffPrices, trader) && staffPrices[trader].hold === name ? staffPrices[trader].prices : [];
    var rows = had.map(function (row) { return { name: row.name, buy: row.buy, sell: row.sell }; });
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i] || {}, label = String(c.name || '').trim(), key = itemKey(label);
      if (!label || label.length > MAX_NAME) { return 'That item cannot be priced.'; }
      rows = rows.filter(function (row) { return itemKey(row.name) !== key; });
      if (c.buy === null && c.sell === null) { continue; }
      if (c.buy === null || c.sell === null || !validGold(c.buy) || !validGold(c.sell)) {
        return label + ' needs both prices, each a whole number of gold.';
      }
      if (c.buy > c.sell) { return label + ': it cannot buy for more than it sells for.'; }
      rows.push({ name: label, buy: c.buy, sell: c.sell });
    }
    if (rows.length > MAX_PRICES) { return 'A trader holds at most ' + MAX_PRICES + ' staff prices.'; }
    var before = staffPrices, next = JSON.parse(JSON.stringify(staffPrices));
    if (rows.length) { next[trader] = { hold: name, prices: rows }; } else { delete next[trader]; }
    staffPrices = next;
    try { save(); }
    catch (e) { staffPrices = before; return 'The server could not save the prices. Nothing changed.'; }
    return '';
  }

  // The price of an item at one trader, and where it comes from: 'staff',
  // 'hold' (its own hold's lists), 'others' (the other holds'), or ''.
  function priceAt(hold, item, trader) {
    var name = String(hold || '').toLowerCase(), key = itemKey(item);
    if (!active || !validHold(name)) { return { buy: null, sell: null, from: '' }; }
    var set = staffPair(name, key, trader);
    if (set) { return { buy: set.buy, sell: set.sell, from: 'staff' }; }
    var price = itemPrice(name, key);
    return { buy: price.buy, sell: price.sell, from: price.buy === null ? '' : holdPair(name, key) ? 'hold' : 'others' };
  }

  function listsIn(hold) {
    var name = String(hold || '').toLowerCase(), n = 0;
    for (var id in (active && ledgers[name]) || {}) {
      if (Object.prototype.hasOwnProperty.call(ledgers[name], id) && counts(id)) { n++; }
    }
    return n;
  }

  function catalog(hold, trader) {
    var name = String(hold || '').toLowerCase();
    if (!active || !validHold(name)) { return []; }
    var seen = Object.create(null);
    var order = [];
    function take(rows) {
      for (var i = 0; i < rows.length; i++) {
        var label = String((rows[i] && rows[i].name) || '').trim();
        if (!label) { continue; }
        var key = itemKey(label);
        if (seen[key]) { continue; }
        seen[key] = label;
        order.push(key);
      }
    }
    if (isTraderRef(trader) && Object.prototype.hasOwnProperty.call(staffPrices, trader) && staffPrices[trader].hold === name) {
      take(staffPrices[trader].prices);
    }
    var bag = ledgers[name];
    if (bag) {
      for (var id in bag) {
        if (Object.prototype.hasOwnProperty.call(bag, id) && counts(id)) { take((bag[id] && bag[id].prices) || []); }
      }
    }
    for (var other in ledgers) {
      if (!Object.prototype.hasOwnProperty.call(ledgers, other) || other === name) { continue; }
      var otherBag = ledgers[other];
      for (var id2 in otherBag) {
        if (Object.prototype.hasOwnProperty.call(otherBag, id2) && counts(id2)) { take((otherBag[id2] && otherBag[id2].prices) || []); }
      }
    }
    var out = [];
    for (var k = 0; k < order.length; k++) {
      var price = staffPair(name, order[k], trader) || itemPrice(name, order[k]);
      if (price.buy === null) { continue; }
      out.push({ name: seen[order[k]], buy: price.buy, sell: price.sell });
    }
    return out;
  }

  function guildPrice(hold, item, trader) {
    var price = priceAt(hold, item, trader);
    return { buy: price.buy, sell: price.sell };
  }

  function submit(actorId, pid, book) {
    if (frozenFor(book, pid)) { return frozenWhy(book); }
    if (!hasPerm(book, pid, 'Prices')) { return 'You cannot set prices in that book.'; }
    var hold = standingHold(actorId).toLowerCase();
    if (!validHold(hold)) { return 'Stand at the hold\'s notice board, then submit the list.'; }
    if (!validPrices(book.prices)) { return 'That price list cannot be verified.'; }
    var previous = ledgers;
    var next = JSON.parse(JSON.stringify(ledgers));
    if (!Object.prototype.hasOwnProperty.call(next, hold)) { next[hold] = {}; }
    next[hold][book.id] = {
      book: book.id,
      name: book.name,
      kind: book.kind,
      at: now(),
      prices: copyPrices(book)
    };
    ledgers = next;
    // A new list ends every price staff set on this hold's traders (U19).
    var previousStaff = staffPrices;
    staffPrices = JSON.parse(JSON.stringify(staffPrices));
    Object.keys(staffPrices).forEach(function (ref) { if (staffPrices[ref].hold === hold) { delete staffPrices[ref]; } });
    try { save(); }
    catch (e) {
      ledgers = previous;
      staffPrices = previousStaff;
      return 'The server could not save the list. Nothing was submitted.';
    }
    refresh();
    return 'Submitted ' + book.name + ' to ' + hold + '\'s box. The list stays in the book.';
  }

  /*
    PIN THE PRICE LIST, off the notice board: every changed price and the list
    onto the hold's board in one press, or none of it. The list is JSON, each
    line [item, buy, sell]; an item it does not name keeps its price.
  */
  function pinPrices(actorId, pid, words) {
    var book = byId(words[0]), lines;
    try { lines = JSON.parse(words.slice(1).join(' ')); } catch (e) { lines = null; }
    if (!book || !canSee(book, pid) || !Array.isArray(lines) || lines.length > MAX_PRICES) { return 'That price list cannot be read. Nothing was pinned.'; }
    if (frozenFor(book, pid)) { return frozenWhy(book); }
    if (!hasPerm(book, pid, 'Prices')) { return 'You cannot set prices in that book.'; }
    var next = copyPrices(book), why = '';
    lines.forEach(function (line) {
      var row = Array.isArray(line) && next.filter(function (p) { return p.name === line[0]; })[0];
      var buy = parseGold(line && line[1]), sell = parseGold(line && line[2]);
      if (!row) { why = why || 'The price list changed. Look at it again.'; return; }
      if (!buy.ok || !sell.ok) { why = why || 'A price is a whole number of gold, or a blank.'; return; }
      if (buy.n !== null && sell.n !== null && buy.n > sell.n) { why = why || row.name + ': the buy price cannot be above the sell price.'; return; }
      row.buy = buy.n; row.sell = sell.n;
    });
    if (why) { return why; }
    var had = book.prices;
    book.prices = next;
    var said = submit(actorId, pid, book);
    if (String(said).indexOf('Submitted ') !== 0) { book.prices = had; }
    return said;
  }

  /* /book pin <id> <list>, from the notice board's panel, /book submit <id>, which leaves the list as it is, and /book reward, staff's. */
  function command(ctx) {
    var parts = (ctx && ctx.parts) || [];
    var sub = String(parts[1] || '').toLowerCase();
    var pid = Number(ctx && ctx.profileId) || 0;
    if (!pid) { return 'You are not in the world yet.'; }
    if (sub === 'reward') { return reward(pid, parts.slice(2)); }
    if (sub === 'submit') {
      var book = byId(parts[2]);
      if (!book || parts.length !== 3 || !canSee(book, pid)) { return 'You are not in that book.'; }
      return submit(ctx.actorId, pid, book);
    }
    if (sub === 'pin') { return pinPrices(ctx.actorId, pid, parts.slice(2)); }
    return 'Your groups are on the Office pages of the Esc menu.';
  }

  /* The Leader role changed hands in Discord since the book last saw its holder: it goes to them now (#3317). */
  function follow(pid) {
    var here = null, moved = false;
    for (var s = 0; s < store.length; s++) {
      if (!store[s].leader) { continue; }
      here = here || onlineMap();
      if (followLeader(store[s], pid, here[pid] || here[String(pid)])) { moved = true; }
    }
    // The role decides who owns it, so a save that fails here loses nothing:
    // the next save of the book writes the same owner.
    if (moved) { try { save(); } catch (e) { log('books: a new Leader was not saved:', e); } }
  }

  /* One book as this person sees it. plain leaves their staff roles out. */
  function bookView(b, pid, plain, off) {
    var here = onlineMap();
    var read = hasPerm(b, pid, 'Read', plain);
    var people = [], chat = [], prices = [];
    var mine = memberOf(b, pid);
    if (read) {
      (b.members || []).forEach(function (row) {
        var on = !!here[row.pid];
        people.push({
          pid: Number(row.pid),
          name: row.name,
          role: Number(row.pid) === Number(b.owner) ? 'Owner' : row.role,
          owner: Number(row.pid) === Number(b.owner),
          on: on,
          left: on ? 0 : Number(leftAt[row.pid] || 0)
        });
      });
      (b.chat || []).forEach(function (line) {
        if (!off[line.pid]) { chat.push({ name: line.name, text: line.text, at: line.at }); }
      });
      prices = copyPrices(b);
    }
    var grant = [], roles = [];
    if (hasPerm(b, pid, 'Roles', plain)) {
      grant = permsOf(b, pid, plain);
      // What each role may do. A role holding a permission this person lacks
      // is locked to them (#4304).
      roles = (b.roles || []).map(function (role) {
        return { name: role.name, perms: (role.perms || []).slice(), locked: !!outOfReach(b, pid, role, plain) };
      });
    }
    return {
      id: b.id,
      kind: b.kind,
      name: b.name,
      look: lookOf(b),
      taking: b.taking || 'invite',
      read: read,
      speak: hasPerm(b, pid, 'Speak', plain),
      canPrices: hasPerm(b, pid, 'Prices', plain),
      frozen: frozen(b),
      invite: mayInvite(b, pid, plain),
      canRemove: hasPerm(b, pid, 'Invite', plain),
      canRoles: hasPerm(b, pid, 'Roles', plain),
      canLook: hasPerm(b, pid, 'Look', plain),
      canEvents: hasPerm(b, pid, 'Events', plain),
      owner: isOwner(b, pid, plain),
      ownerName: ownerOf(b).name,
      role: Number(b.owner) === Number(pid) ? 'Owner' : mine ? mine.role : '',
      leave: !!(mine && !ownsAccount(b, pid)),
      follows: !!b.leader,
      // The faction of the Discord it is, which what is part of it stands with in the Esc menu (thornswood-menu-group.js).
      faction: b.leader ? b.leader.replace(/ Leader$/, '') : '',
      founded: b.founded ? founding.kindOf(b.founded).name : '',
      canHand: !!b.founded && isOwner(b, pid, true),
      places: b.founded && hasPerm(b, pid, 'Look', plain) ? founding.placeAsks(b) : [],
      newName: b.founded && hasPerm(b, pid, 'Look', plain) ? founding.nameAsk(b) : null,
      people: people,
      chat: chat,
      priceList: prices,
      submitted: read ? submittedHolds(b.id) : [],
      roles: roles,
      grant: grant
    };
  }

  function mayFound(pid) {
    var r = rolesOf(pid);
    return {
      business: !!((r.business || r.dev) && !ownsKind(r.account, 'business') && !already(pid, 'business')),
      faction: r.leads.some(function (role) { return !bookOfLeader(role); }) && !already(pid, 'faction')
    };
  }

  // ----------------------------------------------------- the name and look --
  function validLook(look) {
    return !!look && typeof look === 'object' &&
      typeof look.short === 'string' && look.short.length <= MAX_SHORT &&
      typeof look.motto === 'string' && look.motto.length <= MAX_MOTTO &&
      typeof look.letter === 'string' && look.letter.length <= 2 &&
      typeof look.sigil === 'string' && /^[a-z]{0,20}$/.test(look.sigil) &&
      Array.isArray(look.colours) && look.colours.length === 3 && look.colours.every(function (c) { return /^#[0-9a-f]{6}$/.test(c); });
  }
  function lookOf(book) {
    var look = Object.assign({}, LOOK, book.look || {});
    if (!look.letter) { look.letter = book.name.charAt(0).toUpperCase(); }
    return look;
  }
  function setLook(book, pid, actorId, next) {
    if (!hasPerm(book, pid, 'Look')) { return 'Your role may not change the name and look.'; }
    var named = clipName(next && next.name);
    if (!named.name) { return named.why; }
    var look = { colours: next.colours, sigil: next.sigil };
    [['short', MAX_SHORT], ['motto', MAX_MOTTO], ['letter', 1]].forEach(function (f) {
      look[f[0]] = Array.from(String(next[f[0]] || '').replace(/\s+/g, ' ').trim()).slice(0, f[1]).join('');
    });
    if (!validLook(look) || TAKING.indexOf(next.taking) < 0) { return 'That look is not one.'; }
    if (next.hall !== '' && next.hall !== book.hall && hallsOf(book).every(function (h) { return h.cell !== next.hall; })) {
      return 'The hall is a building somebody in the group holds.';
    }
    // A founded faction's new name waits for staff; the rest of the look is theirs at once.
    var waits = !!book.founded && named.name !== book.name && !approves(pid);
    if (waits) {
      var no = founding.rename(book, pid, actorId, named.name);
      if (no) { return no; }
    } else { book.name = named.name; }
    book.look = look;
    book.hall = next.hall;
    book.taking = next.taking;
    save();
    refresh();
    return waits ? 'Saved. The name is with staff.' : 'Saved.';
  }

  /* The buildings the owner holds, which the hall is picked from: [{ cell, name, town }]. */
  function hallsOf(book) {
    return env.halls ? env.halls(Number(book.owner)) : [];
  }
  function hallOf(book) {
    return (book.hall && env.hall && env.hall(book.hall, book.members.map(function (m) { return Number(m.pid); }))) || null;
  }

  /*
    THE GROUPS AS THE OFFICE BLOCK SEES THEM (office.ts, "provide"). A group's
    key is 'book:' and its id. A person's own groups are drawn as what their
    character is to them; staff look after every group from the Staff pages,
    where they count as its owner. The coffer's gold and lock never go by a
    staff role: they are moved in the world, by a character.
  */
  function bookAt(key) { return String(key).indexOf('book:') === 0 ? byId(String(key).slice(5)) : null; }
  function removeMember(book, pid, member) {
    if (!hasPerm(book, pid, 'Invite')) { return 'You cannot remove someone from that book.'; }
    if (Number(member.pid) === Number(book.owner)) { return 'The owner stays until the book is disbanded or handed on.'; }
    book.members = book.members.filter(function (m) { return m !== member; });
    save();
    refresh();
    return 'Removed ' + member.name + '.';
  }
  function setMemberRole(book, pid, member, name) {
    if (!hasPerm(book, pid, 'Roles')) { return 'You cannot set roles in that book.'; }
    if (Number(member.pid) === Number(book.owner)) { return 'The owner is not put on a role.'; }
    var role = roleByName(book, name);
    if (!role) { return 'No role by that name.'; }
    var current = roleByName(book, member.role);
    var no = (current && outOfReach(book, pid, current)) || outOfReach(book, pid, role);
    if (no) { return no; }
    member.role = role.name;
    save();
    refresh();
    return member.name + ' is ' + role.name + '.';
  }
  function groupCommand(verb, book, args, who) {
    var pid = who.pid;
    if (verb === 'remove' || verb === 'role' || verb === 'hand' || verb === 'handover') {
      var member = memberOf(book, args[0]);
      if (!member) { return 'They are not in that book.'; }
      return verb === 'remove' ? removeMember(book, pid, member) : verb === 'handover' ? founding.handOver(book, pid, member)
        : verb === 'role' ? setMemberRole(book, pid, member, args[1]) : handTo(book, pid, member);
    }
    if (verb === 'invite') { return invite(who.actorId, pid, book, args[0]); }
    if (verb === 'unask') {
      var asked = pending[args[0]];
      if (asked && asked.bookId === book.id && mayInvite(book, pid)) { delete pending[args[0]]; }
      return '';
    }
    if (verb === 'say') { return sayLine(pid, who.actorId, book, args[0]); }
    if (verb === 'leave') { return leave(book, pid); }
    if (verb === 'disband') { return disband(book, pid); }
    if (verb === 'submit') { return submit(who.actorId, pid, book); }
    if (verb === 'look') { return setLook(book, pid, who.actorId, args[0] || {}); }
    if (verb === 'price' || verb === 'unprice') {
      if (frozenFor(book, pid)) { return frozenWhy(book); }
      if (!hasPerm(book, pid, 'Prices')) { return 'You cannot set prices in that book.'; }
      return verb === 'price' ? setPrice(book, args[0], args[1], args[2]) : dropPrice(book, args[0]);
    }
    if (verb === 'newrole' || verb === 'renamerole' || verb === 'perms') {
      if (!hasPerm(book, pid, 'Roles')) { return 'You cannot set roles in that book.'; }
      return verb === 'newrole' ? newRole(book, args[0])
        : verb === 'perms' ? setPerms(book, pid, args[0], args[1]) : renameRole(book, pid, args[0], args[1]);
    }
    return undefined;
  }

  var provider = {
    exists: function (key) { return active && !!bookAt(key); },
    name: function (key) { return bookAt(key).name; },
    kind: function (key) { return bookAt(key).kind; },
    members: function (key) { return bookAt(key).members.map(function (m) { return Number(m.pid); }); },
    belongs: function (key, pid) { return belongs(bookAt(key), pid); },
    owner: function (key) { return ownerOf(bookAt(key)); },
    hall: function (key) { return hallOf(bookAt(key)) ? bookAt(key).hall : ''; },
    picks: function (key, pid) { return isOwner(bookAt(key), pid, true); },
    can: function (key, pid, perm, plain) {
      return hasPerm(bookAt(key), pid, perm, plain || perm === 'Gold' || perm === 'Storage');
    },
    keys: function (pid) {
      if (!active) { return []; }
      follow(pid);
      return store.filter(function (b) { return belongs(b, pid); }).map(function (b) { return 'book:' + b.id; });
    },
    staffKeys: function (pid) {
      return active && rolesOf(pid).staff ? store.map(function (b) { return 'book:' + b.id; }) : [];
    },
    /* found(who, kind, name) starts a group: ["found", "business" or "faction", its name]. */
    found: function (who, kind, name) { return mutate(function () { return found(who.actorId, who.pid, kind, name); }, false); },
    may: function (pid) { return active ? mayFound(pid) : {}; },
    /* The lines about a faction that is not there yet (founding.ts): [verb, ...]. */
    asks: {
      gather: function (who, a) { return founding.gather(who.pid, a[0], a[1], a[2]); },
      sendask: function (who) { return founding.send(who.pid, who.actorId); },
      askagain: function (who, a) { return founding.again(who.pid, a[0], a[1], a[2]); },
      takeback: function (who, a) { return founding.takeBack(who.pid, a[0]); },
      approve: function (who, a) { return founding.answer(who.pid, who.actorId, a[0], true, ''); },
      refuse: function (who, a) { return founding.answer(who.pid, who.actorId, a[0], false, a[1]); }
    },
    ask: function (verb, args, who) {
      return Object.prototype.hasOwnProperty.call(provider.asks, verb) ? mutate(function () { return provider.asks[verb](who, args); }, false) : undefined;
    },
    /* What the view has beside the groups: the party's founding, and for staff what waits for them. */
    beside: function (pid, actorId) {
      if (!active) { return {}; }
      var out = {}, mine = founding.view(pid, actorId);
      if (mine) { out.founding = mine; }
      if (rolesOf(pid).staff) { out.asks = founding.staffView(pid); }
      return out;
    },
    say: true,
    row: function (key, pid, actorId, plain, off) {
      var b = bookAt(key), v = bookView(b, pid, plain, off || {}), hall = hallOf(b);
      v.town = hall ? hall.town : '';
      v.hall = hall ? hall.name : '';
      if (v.canLook) { v.hallCell = hall ? b.hall : ''; v.halls = hallsOf(b); }
      if (v.invite) {
        v.near = (env.near ? env.near(actorId) : []).filter(function (o) { return !memberOf(b, o.pid); }).map(function (o) { return { id: o.id, name: o.name }; });
        v.asked = Object.keys(pending).filter(function (p) { return pending[p].bookId === b.id && now() - pending[p].at <= OFFER_MS; }).map(function (p) {
          return { pid: Number(p), name: nameKnownBy(actorId, Number(p), pending[p].name), at: pending[p].at };
        });
      }
      if (v.canPrices) { v.atBoard = validHold(standingHold(actorId).toLowerCase()); }
      if (b.leader === COMPANY && v.read && env.company) {
        v.company = env.company(pid, function (who) { var m = memberOf(b, who); return m ? m.name : ''; });
      }
      return v;
    },
    command: function (verb, key, args, who) {
      var said = mutate(function () { return { said: groupCommand(verb, bookAt(key), args, who) }; }, false);
      return typeof said === 'string' ? said : said.said;
    }
  };

  function noteTick() {
    if (!active) { return; }
    var here = onlineMap();
    if (!seeded) {
      for (var id in here) {
        if (Object.prototype.hasOwnProperty.call(here, id)) { seen[id] = true; }
      }
      seeded = true;
      return;
    }
    var changed = false;
    for (var was in seen) {
      if (!Object.prototype.hasOwnProperty.call(seen, was)) { continue; }
      if (!here[was]) {
        leftAt[was] = now();
        delete seen[was];
        changed = true;
      }
    }
    for (var on in here) {
      if (Object.prototype.hasOwnProperty.call(here, on)) { seen[on] = true; }
    }
    if (changed) { saveLeft(); }
    var no = mutate(function () { founding.tick(here); return ''; }, false);
    if (no) { log('books: ' + no); }
  }

  /*
    The door has a new list, so the site answers: what it has not been told
    goes now. holds(pid) is the names of the Discord roles that character's
    account holds on that list, or null for one the list leaves out.
  */
  function siteRead(holds) {
    refused = {};
    Object.keys(told).forEach(function (leader) {
      var name = leader.slice(0, -' Leader'.length);
      Object.keys(told[leader]).forEach(function (pid) {
        var roles = holds && holds(Number(pid));
        if (!roles) { return; }
        var is = roles.indexOf(name + ' Officer') >= 0 ? 'officer' : roles.indexOf(name) >= 0 ? 'member' : '';
        if (is) { told[leader][pid] = is; } else { delete told[leader][pid]; }
      });
      if (!Object.keys(told[leader]).length) { delete told[leader]; }
    });
    tellDiscord();
  }

  function mutate(action, structured) {
    var unavailable = 'The books are unavailable while their saved state is checked.';
    if (!active) { return structured ? { ok: false, text: unavailable } : unavailable; }
    var before = JSON.parse(JSON.stringify({ store: store, ledgers: ledgers, staffPrices: staffPrices, pending: pending, seq: seq, founding: founding.kept() }));
    try { return action(); }
    catch (e) {
      if (!e || !e.bookSaveFailed) { throw e; }
      store = before.store;
      ledgers = before.ledgers;
      staffPrices = before.staffPrices;
      pending = before.pending;
      seq = before.seq;
      founding.restore(before.founding);
      return structured ? { ok: false, text: e.message } : e.message;
    }
  }

  /*
    A DELETED CHARACTER OUT OF THE BOOKS (#2351). Asked once, as the books
    start, through __thornswoodRelease, with the list Delete-Person.ps1
    wrote. Their place
    in every book goes, as a member's leave does, and so do the lines they
    wrote in a book's chat, which are their words. A book they own is
    disbanded, as its owner's disband does, with its ledger entries: a book
    has to have its owner among its members (loadStore), and handing it on is
    staff's (hand), so the procedure for a deletion request says to hand it on
    in the game before the real run when the group wants to keep it. A
    faction's book is its Leader role's and is never handed on (#3317), so it
    stays, vacant, until whoever holds the role next opens it. When
    they last left goes too. A save that fails puts everything back, as
    mutate does, and the list waits. Answers the counts and whether it took.
  */
  function release(who) {
    var c = { books: 0, members: 0, lines: 0, left: 0, asks: 0 };
    if (!active) { return { counts: c, saved: false }; }
    var before = JSON.parse(JSON.stringify({ store: store, ledgers: ledgers, told: told, leftAt: leftAt, founding: founding.kept() }));
    var keep = [], over = [];
    for (var i = 0; i < store.length; i++) {
      var book = store[i];
      if (who.profile(book.owner) && !book.leader) { forgetLedger(book.id); founding.forget(book); over.push(book); c.books++; continue; }
      var m = book.members.length, l = book.chat.length;
      if (book.leader && who.profile(book.owner)) { book.owner = 0; book.account = ''; }
      book.members = book.members.filter(function (x) { return !who.profile(x.pid); });
      book.chat = book.chat.filter(function (x) { return !who.profile(x.pid); });
      c.members += m - book.members.length;
      c.lines += l - book.chat.length;
      keep.push(book);
    }
    store = keep;
    // Their Discord account goes with them, so there is nobody to take a role from.
    for (var role in told) {
      Object.keys(told[role]).forEach(function (pid) { if (who.profile(Number(pid))) { delete told[role][pid]; } });
    }
    for (var k in leftAt) {
      if (Object.prototype.hasOwnProperty.call(leftAt, k) && who.profile(Number(k))) { delete leftAt[k]; c.left++; }
    }
    for (var p in pending) {
      if (Object.prototype.hasOwnProperty.call(pending, p) && who.profile(Number(p))) { delete pending[p]; }
    }
    c.asks = founding.release(who.profile);
    if (!c.books && !c.members && !c.lines && !c.left && !c.asks) { return { counts: c, saved: true }; }
    try {
      if (c.books || c.members || c.lines || c.asks) { save(); }
      if (c.left) { saveLeft(); }
    } catch (e) {
      store = before.store;
      ledgers = before.ledgers;
      told = before.told;
      leftAt = before.leftAt;
      founding.restore(before.founding);
      return { counts: c, saved: false };
    }
    // Nobody is left to be given the chest: the owner is the one who is gone.
    over.forEach(function (gone) { gone.owner = 0; letGo(gone); });
    refresh();
    return { counts: c, saved: true };
  }

  /*
    A STAFF RENAME IN THE BOOKS (#10894). Their place in every book carries
    their new name, the one its pages, its owner line and the Discord ask
    for a faction rank read, as a door does (property.ts, A STAFF RENAME).
    A save that fails puts the books back, as release does.
  */
  function renamed(pid, name) {
    var c = { members: 0 }, p = Number(pid) || 0, n = String(name || '');
    if (!active) { return { counts: c, saved: false }; }
    if (!(p > 0) || !n) { return { counts: c, saved: true }; }
    var before = JSON.parse(JSON.stringify(store));
    store.forEach(function (book) {
      book.members.forEach(function (m) { if (m.pid === p && m.name !== n) { m.name = n; c.members++; } });
    });
    if (!c.members) { return { counts: c, saved: true }; }
    try { save(); }
    catch (e) { store = before; return { counts: c, saved: false }; }
    refresh();
    return { counts: c, saved: true };
  }

  return {
    provider: provider,
    release: release,
    renamed: renamed,
    command: function (ctx) { return mutate(function () { return command(ctx); }, false); },
    accept: function (pid, name) { return mutate(function () { return accept(pid, name); }, true); },
    decline: function (pid) { if (active) { decline(pid); } },
    // The answer to a founding or a handing over, from the P prompt: { ok, text }.
    agree: function (pid, from, yes, name) { return mutate(function () { return founding.agree(pid, from, yes, name); }, true); },
    takeOver: function (pid, yes) { return mutate(function () { return founding.takeOver(pid, yes); }, true); },
    journalOffices: function(pid) {
      return active?store.filter(function(b){return !!memberOf(b,pid)&&hasPerm(b,pid,'Read');}).map(function(b){return {id:b.id,name:b.name||b.title||b.id,kind:b.kind};}):[];
    },
    noteTick: noteTick,
    siteRead: siteRead,
    shutdown: function () { active = false; pending = {}; },
    membershipFacts: function (pid) {
      return active ? store.filter(function (b) {return !!memberOf(b,pid);}).map(function(b){
        var member=memberOf(b,pid);
        return {name:b.name,kind:b.kind,rank:Number(b.owner)===Number(pid)?'Owner':member.role};
      }) : [];
    },
    // The groups whose price list this character keeps, for the notice board: [{ id, name, prices }].
    priceLists: function (pid) {
      return active ? store.filter(function (b) { return belongs(b, pid) && hasPerm(b, pid, 'Prices', true); }).map(function (b) {
        return { id: b.id, name: b.name, prices: copyPrices(b) };
      }) : [];
    },
    books: function () { return active ? JSON.parse(JSON.stringify(store)) : []; },
    // The Leader roles of the faction books this profile is a member of
    // (#8583), read without copying the store: magic outside the College
    // asks it whenever K is drawn. A cult a party founded has the Daedric Cults' (#10471).
    factionsOf: function (pid) {
      var out = [];
      if (!active) { return out; }
      for (var i = 0; i < store.length; i++) {
        var role = store[i].leader || (store[i].founded && founding.kindOf(store[i].founded).leader);
        if (store[i].kind === 'faction' && role && memberOf(store[i], pid)) { out.push(String(role)); }
      }
      return out;
    },
    // The faction a party founded that this character is in: { key, name, as, of }, or null.
    foundedOf: function (pid) {
      var b = active ? store.filter(function (x) { return x.founded && memberOf(x, pid); })[0] : null;
      return b ? { key: 'book:' + b.id, name: b.name, as: founding.kindOf(b.founded).as, of: founding.kindOf(b.founded).of } : null;
    },
    // One by its key: { name, of, owner, people }. null when there is none, undefined when the books do not answer.
    founded: function (key) {
      if (!active) { return undefined; }
      var b = byId(String(key).slice(5));
      return b && b.founded ? { name: b.name, of: founding.kindOf(b.founded).of, owner: Number(b.owner), people: b.members.map(function (m) { return Number(m.pid); }) } : null;
    },
    askPlace: function (key, pid, place, held, about) { return mutate(function () { return founding.askPlace(byId(key.slice(5)), pid, place, held, about); }, false); },
    placeAsked: function (key, place) { var b = active && byId(key.slice(5)); return !!b && founding.placeAsked(b, place); },
    guildPrice: guildPrice,
    priceAt: priceAt,
    setTraderPrices: setTraderPrices,
    // The prices staff set on one trader, for the Merchant's Guild page.
    staffPrices: function (trader) {
      var set = active && isTraderRef(trader) && Object.prototype.hasOwnProperty.call(staffPrices, trader) ? staffPrices[trader] : null;
      return set ? JSON.parse(JSON.stringify(set.prices)) : [];
    },
    setReward: setReward,
    listsIn: listsIn,
    catalog: catalog,
    rewardPrice: rewardPrice,
    // Every good guild work asks for, with its reward price and the one it started at.
    rewards: function () { return active ? rewardOrder.map(rewardPrice) : []; },
    ledgers: function () { return active ? JSON.parse(JSON.stringify(ledgers)) : {}; }
  };
}
/* BOOKS-END */

(function () {
  var g = (typeof globalThis !== 'undefined' ? globalThis : this);
  if (g.__thornswoodBooks && typeof g.__thornswoodBooks.shutdown === 'function') {
    g.__thornswoodBooks.shutdown();
  }
  g.__thornswoodBooks = null;
  if (g.__thornswoodBooksTimer) {
    try { clearInterval(g.__thornswoodBooksTimer); } catch (eClear) { }
  }
  g.__thornswoodBooksTimer = null;
  try {
    var fs = require('fs');
    var path = require('path');
    var privDir = 'private';
    try {
      var cfg = JSON.parse(fs.readFileSync('server-settings.json', 'utf8'));
      if (cfg && cfg.privDir) { privDir = String(cfg.privDir); }
    } catch (e) { }
    var building = function (cell) {
      var P = g.__thornswoodProperty;
      return { cell: cell, name: P.nameOf(cell), town: P.HOLD_TOWN[P.holdOfBuilding(cell)] || '' };
    };
    /*
      What the Trading Company has to carry: every haul on a board that is not
      down, and every trade ship with where it is. A haul's pay is what its
      hauler gets. nameIn(pid) names somebody in the company; a hauler who is
      not in it is not named, as the board does not name them.
    */
    function companyWork(pid, nameIn) {
      var P = g.__thornswoodProperty, boards = P.boards(), all = P.notices(), ships = g.__thornswoodTradeShips;
      function town(hold) { return (boards[hold] && boards[hold].where) || hold; }
      var hauls = [];
      Object.keys(all).forEach(function (hold) {
        all[hold].forEach(function (n) {
          if (!n || !n.haul || n.down) { return; }
          var pay = Math.floor(Number(n.pay)) || 0;
          hauls.push({ from: town(hold), to: town(n.dest), what: String(n.text || ''), pay: pay - (P.haulTenth(pay, n) || 0), at: Number(n.at) || 0,
                       taken: !!n.taken, by: n.taken ? nameIn(Number(n.taken)) : '', mine: Number(n.taken) === Number(pid) });
        });
      });
      hauls.sort(function (a, b) { return b.at - a.at; });
      return Object.assign({ hauls: hauls }, ships ? ships.fleet() : { ships: [], routes: [] });
    }
    var api = thornswoodBooks({
      fs: fs, path: path, privDir: privDir, saveWhole: function (file, text) { mp.writeFileWhole(file, text); }, rewardPrices: table('COMMISSION_REWARD_PRICES'),
      ask: function (route, body, done) { g.__thornswoodAskSite(route, body, done); },
      halls: function (pid) { return g.__thornswoodProperty.ownedBy(pid).map(building); },
      // The hall stands while anybody in the group holds the building.
      hall: function (cell, members) {
        var held = g.__thornswoodProperty.holderOf(cell);
        return held && members.indexOf(Number(held.by)) >= 0 ? building(cell) : null;
      },
      company: companyWork,
      saved: function () { if (g.__thornswoodFactionRobes) { g.__thornswoodFactionRobes.tellAll(); } },
      // Founding a faction from a party (founding.ts).
      party: function (pid) { return g.__thornswoodSocial.partyOf(pid); },
      actorOf: function (pid) { return g.__thornswoodSocial.actorForProfile(pid); },
      together: function (a, b) { var soc = g.__thornswoodSocial; return soc.together(soc.actorForProfile(a), soc.actorForProfile(b)); },
      nameSeen: function (viewer, pid) {
        var soc = g.__thornswoodSocial, there = soc.actorForProfile(pid);
        return there ? soc.nameSeenBy(soc.actorForProfile(viewer), there) : 'somebody';
      },
      request: function (kind, from, to, about) {
        var soc = g.__thornswoodSocial, there = soc.actorForProfile(to), no = soc.offer(kind, soc.actorForProfile(from), there, about);
        if (!no) { soc.push(there); }
        return no;
      },
      tell: function (pid, text) { g.__thornswoodToProfile(pid, text); },
      approves: function (pid) {
        var facts = g.__thornswoodOwnRoleFacts(pid);
        return g.__thornswoodIsCouncil(pid) || (!!facts && facts.roles.some(function (name) { return /^(?:Gamemaster|Loremaster)$/i.test(name); }));
      },
      discord: function (pid) { return g.__thornswoodDiscordNameOf(pid); },
      placeHolder: function (key) { return g.__thornswoodProperty.placeHolder(key); },
      holds: function (key, pid) { return g.__thornswoodProperty.holdsPlace(key, pid); },
      grantPlace: function (key, faction, pid) { return g.__thornswoodProperty.grantPlace(key, faction, pid); },
      freePlaces: function () { if (g.__thornswoodProperty) { g.__thornswoodProperty.freePlaces(); } },
      // Into the staff record, which the bot posts for staff in Discord.
      sent: function (pid, name, what) { g.__thornswoodStaff.record('factionask', pid, name, 0, '', what, 0, { from: 'game' }); },
      answered: function (pid, name, who, whoName, what) { g.__thornswoodStaff.record('factionanswer', pid, name, who, whoName, what, 0, { from: 'game' }); },
      // Who the look prompt could name, by the same list and the same names.
      near: function (actorId) {
        var list = mp.get(actorId, 'thornswoodNear'), who = (list && list.w) || {};
        return Object.keys(who).map(function (hex) { return { id: hex, pid: Number(who[hex].p) || 0, name: String(who[hex].n || 'somebody') }; });
      }
    });
    g.__thornswoodBooks = api;
    if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('books', api.release); }
    (g.__thornswoodRenamed = g.__thornswoodRenamed || {}).books = api.renamed;
    g.__thornswoodBooksTimer = setInterval(function () {
      try { api.noteTick(); } catch (e3) { }
    }, 5000);
  } catch (e) {
    try { log('books: ' + ((e && e.message) || e)); } catch (e4) { }
  }
})();


