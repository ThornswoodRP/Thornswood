// ==== thornswood written books ====
// A journal is the owner's editable original. A bound book is a snapshot:
// only the title and page text follow the named inventory entry (#4566).
(function () {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path'), crypto = require('crypto');
  var BOOK = '982008:Thornswood-Content.esp';
  var PAPER = '33761:Skyrim.esm', INK = '4c3c6:Skyrim.esm';
  var DESKS = ['ea33b:skyrim.esm', '24001:thornswood-content.esp'];
  var REQUEST = /^[A-Za-z0-9_-]{1,80}$/;
  var views = new Map();
  var WAIT = 'Your pack is still being saved. Try again in a moment.';
  var UNKNOWN = 'Check your pack before trying again. The last change could not be confirmed.';

  function validText(text) {
    return typeof text === 'string' && !!text.trim() &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text);
  }
  function titleOk(title) {
    return validText(title) && title.length <= 60 && !/[<>\r\n\t\uE000-\uF8FF]/.test(title);
  }
  function fits(text) {
    // The client quotes these characters for the Book Menu. Check the
    // encoded byte size before taking the paper, never cut a page short.
    return Buffer.byteLength(text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), 'utf8') <= 48000;
  }
  function label(row) { return row.title + ' (book ' + row.id + ')'; }
  function bookId(name) {
    var end = typeof name === 'string' && name.length <= 90 && / \(book ([1-9][0-9]{11})\)$/.exec(name);
    return end ? end[1] : '';
  }
  // Resolve links in the existing part even on the first use of a desk.
  function physical(input) {
    var tail = [];
    while (!fs.existsSync(input)) {
      var parent = path.dirname(input);
      if (parent === input) throw new Error('Missing book storage');
      tail.unshift(path.basename(input));
      input = parent;
    }
    return path.resolve(fs.realpathSync(input), ...tail);
  }
  function bookFolder() {
    var settings = mp.getServerSettings() || {};
    var dir = path.resolve(settings.privDir || 'private', 'written-books');
    var served = path.resolve(settings.dataDir || 'data');
    var stats = fs.lstatSync(dir, {throwIfNoEntry:false});
    if (stats && !stats.isDirectory()) throw new Error('Invalid book storage');
    var rel = path.relative(physical(served), physical(dir));
    if (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)) {
      throw new Error('Books require private storage');
    }
    return dir;
  }
  function load(id) {
    if (!/^[1-9][0-9]{11}$/.test(id)) return null;
    try {
      var file = path.join(bookFolder(), id + '.json');
      // The book number identifies an immutable record. Check the open
      // file and read that same handle even if its path changes.
      var fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) |
                           (fs.constants.O_NONBLOCK || 0));
      try {
        var info = fs.fstatSync(fd, {bigint:true});
        var entry = fs.lstatSync(file, {bigint:true});
        if (!info.isFile() || info.size > 100000 || !entry.isFile() ||
            info.dev !== entry.dev || info.ino !== entry.ino) return null;
        var row = JSON.parse(fs.readFileSync(fd, 'utf8'));
      } finally {
        fs.closeSync(fd);
      }
      return row && row.version === 1 && row.id === id && titleOk(row.title) &&
        validText(row.text) && row.text.startsWith(row.title + '\n\n') && fits(row.text) ? row : null;
    } catch (e) { return null; }
  }
  function prepare(journal) {
    if (!journal) return 'You can only bind a journal of your own.';
    if (!titleOk(journal.title)) return 'Use a short journal title without angle brackets or line breaks.';
    if (!journal.pages.length) return 'Save a page in that journal first.';
    var pages = journal.pages.map(function (page) {
      // The editor uses private glyphs for styles and map pins. They
      // aren't letters and the native reader cannot draw those controls.
      return ((page.title ? page.title + '\n' : '') + page.text).replace(/[\uE000-\uF8FF]/g, '');
    });
    var text = [journal.title].concat(pages).join('\n\n');
    if (!validText(text)) return 'Remove control characters before binding the journal.';
    if (!fits(text)) return 'These pages are too long for one book. Split them into shorter journals.';
    return { version: 1, id: String(crypto.randomInt(100000000000, 1000000000000)), title: journal.title, text: text };
  }
  function keep(row) {
    var folder = bookFolder(), file = path.join(folder, row.id + '.json');
    fs.mkdirSync(folder, { recursive: true });
    // The server is the only writer. A number is never reused, even after
    // an interrupted binding. An orphan has no inventory entry to read it.
    if (fs.lstatSync(file, {throwIfNoEntry:false})) throw new Error('Book number in use');
    mp.writeFileWhole(file, JSON.stringify(row));
  }

  function nearDesk(actor) {
    var cell = mp.get(actor, 'worldOrCellDesc'), pos = mp.get(actor, 'pos');
    if (!cell || !pos) return false;
    var near = mp.getNeighborsByPosition(cell, pos) || [];
    for (var i = 0; i < near.length; i++) {
      var id = near[i];
      if (id === actor || DESKS.indexOf(String(mp.get(id, 'baseDesc')).toLowerCase()) < 0) continue;
      if (mp.get(id, 'worldOrCellDesc') !== cell || mp.get(id, 'isDisabled') !== false) continue;
      var p = mp.get(id, 'pos');
      if (p && Math.hypot(p[0]-pos[0], p[1]-pos[1], p[2]-pos[2]) <= 240) return true;
    }
    return false;
  }
  function plain(row) {
    return Object.keys(row).every(function (k) {
      return k === 'baseId' || k === 'count' || ((k === 'worn' || k === 'wornLeft') && row[k] === false);
    });
  }
  function bookBase() {
    // A slot alone resolves the descriptor even on an older content build.
    // Check the winning record before reading words or spending materials.
    var id = mp.getIdFromDesc(BOOK);
    var found = id && mp.lookupEspmRecordById(id);
    var record = found && found.record;
    if (!record || record.type !== 'BOOK' || record.editorId !== 'ThornswoodWrittenBook' ||
        (record.flags & 0x820)) throw new Error('Written book is unavailable');
    return id;
  }
  function pack(actor) {
    var inventory = mp.get(actor, 'inventory');
    var book = bookBase(), paper = mp.getIdFromDesc(PAPER), ink = mp.getIdFromDesc(INK);
    if (!ink || !paper || mp.validateInventoryTransaction(inventory) !== true) throw new Error('Unknown pack');
    var books = new Map(), supplies = { paper: 0, ink: 0 };
    for (var entry of inventory.entries) {
      if (entry.baseId === book) {
        var id = bookId(entry.name);
        if (!id) continue;
        if (!books.has(id)) books.set(id, { row: load(id), count: 0 });
        var found = books.get(id);
        if (found.row && label(found.row) === entry.name) found.count += entry.count;
      } else if (entry.baseId === paper && plain(entry)) supplies.paper += entry.count;
      else if (entry.baseId === ink && plain(entry)) supplies.ink += entry.count;
    }
    var held = new Map();
    for (var pair of books) if (pair[1].count > 0) held.set(pair[0], pair[1]);
    return {inventory:inventory, paper:paper, ink:ink, book:book, held:held, supplies:supplies};
  }
  function printOne(before, row) {
    var entries = before.inventory.entries.map(function (e) { return Object.assign({}, e); });
    for (var base of [before.paper, before.ink]) {
      var item = entries.find(function (e) { return e.baseId === base && plain(e); });
      if (!item) return null;
      item.count--;
    }
    var name = label(row);
    var existing = entries.find(function (e) {
      return e.baseId === before.book && e.name === name &&
        Object.keys(e).every(function (key) { return ['baseId','count','name'].includes(key); });
    });
    if (existing) existing.count++;
    else entries.push({baseId:before.book, count:1, name:name});
    return {entries:entries.filter(function (e) { return e.count > 0; })};
  }

  function fail(message) { return {ok:false, message:message}; }
  function owner(actor) {
    if (!mp.get(actor, 'isOnline')) return '';
    var user = mp.getUserByActor(actor);
    var live = MERCHANT_TRADING.actorIdentity(mp, actor);
    var guid = user != null && user >= 0 && mp.getUserGuid(user);
    return live && guid ? live + ':' + guid : '';
  }
  function edition(journal) {
    return crypto.createHash('sha256').update(JSON.stringify([journal.title,
      journal.pages.map(function (p) { return [p.id, p.title, p.text]; })])).digest('hex');
  }
  function purchase(actor, verb, id, preview, human, alive) {
    if (!human || !alive() || preview.owner !== owner(actor) ||
        human.profileId !== mp.get(actor, 'profileId') || human.desc !== mp.getDescFromId(actor)) return fail(WAIT);
    if (!nearDesk(actor)) return fail('Stand beside a writing desk first.');
    var hurt = g.__thornswoodHurt, cuffs = g.__thornswoodCuffs;
    if (mp.get(actor, 'isDead') || (hurt && hurt.lookOf(actor).down) || (cuffs && cuffs.cuffedBy(actor))) {
      return fail('You cannot use the writing desk right now.');
    }
    var receipt = mp.getInventoryReceipt(actor);
    if (receipt !== mp.getSavedInventoryReceipt(actor)) return fail(WAIT);
    var old = JSON.parse(receipt);
    if (old !== null && (Object.keys(old).length !== 3 || old.actor !== human.desc || old.profile !== human.profileId ||
        !Number.isSafeInteger(old.sequence) || old.sequence < 1)) return fail(WAIT);
    var sequence = old ? old.sequence + 1 : 1;
    if (!Number.isSafeInteger(sequence)) return fail(WAIT);
    var before = pack(actor), row;
    if (verb === 'bind') {
      var soc = g.__thornswoodSocial, saved = soc.read(actor);
      var journal = saved && soc.findJournal(saved, id);
      if (soc.unconfirmedJournals(actor).includes(id)) {
        return fail('The journal save is unconfirmed. Review the page and save it again before binding.');
      }
      if (!journal || preview.editions.get(id) !== edition(journal)) {
        return fail('Check your own saved pages and refresh the desk before binding.');
      }
      row = prepare(journal);
      if (typeof row === 'string') return fail(row);
    } else {
      var source = before.held.get(id);
      if (!source || !preview.view.books.some(function (b) { return b.id === id; })) {
        return fail('You need to carry the book you want to copy.');
      }
      row = source.row;
    }
    var next = printOne(before, row);
    if (!next) return fail('You need one Roll of Paper and one Inkwell.');
    var valid = false;
    try { valid = mp.validateInventoryTransaction(next) === true; } catch (e) { /* native size limit */ }
    if (!valid) return fail('There is no room in your pack.');
    if (verb === 'bind') keep(row);
    if (!alive() || preview.owner !== owner(actor)) return fail(WAIT);
    // One receipt covers both materials and the named book. A publication
    // exception can follow the edit, so never retry or refund on a guess.
    var ok = false;
    try {
      ok = mp.compareAndSetInventory(actor, before.inventory, receipt, next, sequence, human.profileId);
    } catch (e) {
      try {
        var current = mp.getInventoryReceipt(actor);
        if (alive() && preview.owner === owner(actor)) {
          if (current === receipt) return fail(WAIT);
          // The lease reserves this exact receipt. Native inventory writes
          // can reorder referenced pieces during the same atomic commit.
          ok = current === JSON.stringify({actor:human.desc, profile:human.profileId, sequence:sequence});
        }
      } catch (readFailed) { ok = false; }
      if (!ok) return {ok:false, uncertain:true, message:UNKNOWN};
    }
    return ok ? {ok:true, message:verb === 'bind' ? 'Your book is in your pack.' : 'You made a copy.'} : fail(WAIT);
  }

  function command(actor, parts) {
    var verb = String(parts[1]).toLowerCase(), desk = verb === 'desk';
    if (!desk && verb !== 'copy' && verb !== 'bind') return 'Refresh the writing desk.';
    var id = parts[2], request = desk ? parts[2] : parts[3];
    if ((desk ? parts.length !== 3 : parts.length !== 5) || !REQUEST.test(request)) return 'Refresh the writing desk.';
    var previous = views.get(actor);
    if (previous && previous.view.result.request === request) return '';
    views.delete(actor);
    var view = {near:false, paper:0, ink:0, books:[], token:'', result:{request:request, ok:false, message:''}};
    var snapshot = {owner:'', editions:new Map(), view:view};
    try {
      snapshot.owner = owner(actor);
      var result = {ok:true, message:''};
      if (!snapshot.owner) throw new Error('Unavailable actor');
      if (!desk) {
        var merchant = g.__thornswoodMerchantTrade;
        if (!previous || previous.owner !== snapshot.owner || !previous.view.near || !previous.view.token ||
            previous.view.token !== parts[4] || !REQUEST.test(id)) {
          result = fail('Refresh the writing desk before trying again.');
        } else if (!merchant || !merchant.withQuestInventoryMutation) result = fail(WAIT);
        else result = merchant.withQuestInventoryMutation(actor, function (human, alive) {
          return purchase(actor, verb, id, previous, human, alive);
        });
      }
      view.result.ok = !!(result && result.ok);
      view.result.message = result && result.message || (view.result.ok ? '' : WAIT);
      // A rejection (including a lost receipt) is not a new authorisation.
      // Only an explicit desk check can replace an expired or stale preview.
      if (!view.result.ok) {
        views.set(actor, snapshot);
        return '';
      }
      view.near = nearDesk(actor);
      var items = pack(actor);
      view.ink = items.supplies.ink;
      view.paper = items.supplies.paper;
      for (var held of items.held.values()) {
        view.books.push({id:held.row.id, title:held.row.title, count:held.count});
      }
      if (desk) {
        var state = g.__thornswoodSocial.read(actor);
        if (!state) throw new Error('The journals could not be read');
        for (var journal of state.journals) {
          snapshot.editions.set(journal.id, edition(journal));
        }
      } else {
        // A completed copy refreshes the pack, not the pages the author
        // reviewed. A changed journal still needs a new desk check.
        snapshot.editions = previous.editions;
      }
      view.token = crypto.randomBytes(16).toString('hex');
    } catch (e) {
      if (!view.result.ok || desk) view.result = {request:request, ok:false,
        message:'The writing desk is unavailable. Check your pack before trying again.'};
    }
    views.set(actor, snapshot);
    return '';
  }
  mp._twReadWrittenBook = guard('_twReadWrittenBook', function (actor, requestId, name) {
    if (typeof requestId !== 'string' || !REQUEST.test(requestId) || !bookId(name)) return false;
    try {
      if (!owner(actor)) return false;
      var base = bookBase();
      var entry = mp.get(actor, 'inventory').entries.find(function (e) {
        return e.baseId === base && e.name === name && e.count > 0;
      });
      var row = entry && load(bookId(name));
      if (!row || label(row) !== name) {
        var reason = 'This copy cannot be read.';
        notify(actor, reason);
        say(actor, reason);
        return false;
      }
      mp.set(actor, 'thornswoodWrittenBookRead', {requestId:requestId, name:name, text:row.text});
      return true;
    } catch (e) { return false; }
  });
  g.__thornswoodWrittenBooks = {
    command: command,
    view: function (actor) {
      var s = views.get(actor);
      if (!s) return null;
      try { if (s.owner && s.owner === owner(actor)) return s.view; } catch (e) { /* disconnected */ }
      views.delete(actor);
      return null;
    },
    forget: function (actor) { views.delete(actor); }
  };
})();
// ==== end thornswood written books ====
