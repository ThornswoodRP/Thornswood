// ==== thornswood trade ====
/*
  ============================================================================
  TRADING, BECAUSE THE MOD THAT USED TO DO IT IS NOT HERE.

  Patrick, 22 September: "Currently the looking at people doesnt have the
  trade menu and when it did you had to use youyr cursor and a bunch of other
  bs I just want to press a key while looking at them."

  The menu he remembers was an add-on of the old multiplayer mod. The launcher
  carried six key bindings for it in Keys.cs, writing into that add-on's ini
  under Data\SKSE\Plugins, and neither that file nor the DLL is
  anywhere in this build; checked 23 September. So those rows have been
  setting keys in a file nobody reads, which is why looking at somebody does
  nothing, and the cursor he remembers was that mod's mouse menu.

  WHAT A TRADE IS HERE. Two people, each with a pile they are offering, each
  with a gold amount, and two confirmations. Nothing moves until both sides
  have said yes to the pile in front of them, and CHANGING YOUR OFFER TAKES
  BOTH CONFIRMATIONS BACK, which is the one rule that makes a trade safe: the
  thing you agreed to is the thing you get.

  THE SERVER OWNS THE PILES AND NEVER THE CLIENT. An offer is a list of
  pieces (a base id and everything its entry carries beside it, #1718) and
  counts held here, checked against the real inventory at the moment
  of the swap rather than at the moment of the offer, so somebody who drops
  the sword they offered simply fails the check. The client draws what the
  server says the piles are.

  WHY NOT A CONTAINER. Skyrim's own barter and container menus are the
  client's, and this server cannot drive them: the whole reason the chopping
  block needed a plugin is that the engine's menus do not report to the
  gamemode. A panel of our own is the same choice the K menu made.
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  function tlog() {
    var a = ['[thornswood trade]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var TRADE_PROPERTY = 'thornswoodTrade';
  var HISTORY_PROPERTY = 'thornswoodTradeReceipts';
  var HISTORY_MOST = 10;

  /* Into the gold and trade log (#6270), which keeps it by account for staff. */
  function ledger(kind, a, b, aGave, bGave) {
    var l = g.__thornswoodLedger;
    if (!l || typeof l.trade !== 'function') { tlog('the gold and trade log is not loaded, so this', kind, 'is only in this log'); return; }
    try { l.trade(kind, a, b, aGave, bGave); }
    catch (e) { tlog('the gold and trade log would not take this', kind + ':', String((e && e.message) || e)); }
  }

  var TRADE = {
    // How far apart two people can be and still be trading. A trade that
    // carries on across Skyrim is a post office.
    reach: 700,
    // How long a trade stands with nobody touching it.
    idleFor: 180000,
    // How often the open trades are checked over.
    every: 2000,
    // The most lines one side can offer, so a panel stays a panel.
    mostLines: 48
  };

  /*
    Every open trade, by the two actor ids in it. In memory: a trade is a
    conversation, and one that survived a restart would be two people holding
    piles neither of them remembers offering.
  */
  var open = {};      // actorId -> trade
  var trades = [];    // the same objects, for the tick
  var watching = {};  // a staff member's actorId -> { t, identity }, the trade they are watching

  function nameOf(actorId) {
    var soc = g.__thornswoodSocial;
    if (soc && soc.nameOfPerson) { return soc.nameOfPerson(actorId); }
    return 'somebody';
  }

  /*
    The name one of the two is told for the other (#7476): theirs once they
    are friends, Stranger until then. nameOf is the real name, for the
    server log alone.
  */
  function seenBy(viewer, actorId) {
    var soc = g.__thornswoodSocial;
    if (soc && soc.nameSeenBy) { return soc.nameSeenBy(viewer, actorId); }
    return 'somebody';
  }

  /* A line that names somebody, written for each person it is said to. */
  function lineFor(line, viewer) { return typeof line === 'function' ? line(viewer) : line; }

  function tradeOf(actorId) { return open[actorId] || null; }

  function other(t, actorId) { return t.a === actorId ? t.b : t.a; }
  function sideOf(t, actorId) { return t.a === actorId ? t.offerA : t.offerB; }
  function okOf(t, actorId) { return t.a === actorId ? t.okA : t.okB; }

  function setOk(t, actorId, v) {
    if (t.a === actorId) { t.okA = v; } else { t.okB = v; }
  }

  // A public offer identifier, not an ownership credential. Fresh random
  // versions scope every session and mutation across reloads/restarts without
  // a resettable counter or an overflow. Crypto failure never falls back.
  function freshOfferVersion() { return require('crypto').randomBytes(24).toString('hex'); }

  /*
    Any change to either pile takes BOTH confirmations back.

    This is the whole safety of the thing. Without it, one side confirms, the
    other quietly swaps a daedric sword for an iron one and confirms, and the
    swap goes through on an agreement that no longer describes what is in the
    piles.
  */
  function unconfirm(t, saleCuts) {
    // Invalidate first: if minting fails, the changed pile can never retain
    // an old valid approval or version. An unversioned offer cannot agree.
    t.offerVersion = '';
    t.okA = false; t.okB = false;
    t.saleCuts = arguments.length > 1 ? saleCuts : currentSaleCuts(t);
    t.offerVersion = freshOfferVersion();
  }

  function begin(aActor, bActor) {
    if (open[aActor]) { return 'You are already trading.'; }
    if (open[bActor]) { return 'They are already trading.'; }
    if (!within(aActor, bActor)) { return 'You are too far apart.'; }
    if (down(aActor) || down(bActor)) { return 'Both people must be on their feet to trade.'; }
    var why = unavailable({ a: aActor, b: bActor }); if (why) { return why; }
    var t = {
      a: aActor, b: bActor,
      identityA: identityOf(aActor), identityB: identityOf(bActor),
      offerA: [], offerB: [], goldA: 0, goldB: 0,
      okA: false, okB: false, at: Date.now(),
      offerVersion: freshOfferVersion(),
      // The company worker buying, when it is a sale out of Skyrim (#1393).
      sale: 0,
      saleCuts: null,
      // The number the panel names each piece by, for this trade (#1718).
      keys: {}, pieces: []
    };
    // Public continuity for local drafts, never an ownership credential.
    // The initial offer already minted a unique identity; later edits rotate
    // only offerVersion, while this identity lasts exactly this conversation.
    t.sessionId = t.offerVersion;
    open[aActor] = t; open[bActor] = t;
    // One window: a staff member who starts a trade of their own stops watching another.
    delete watching[aActor]; delete watching[bActor];
    trades.push(t);
    push(t);
    try {
      say(aActor, 'Trading with ' + seenBy(aActor, bActor) + '.');
      say(bActor, 'Trading with ' + seenBy(bActor, aActor) + '.');
    } catch (e) { }
    return '';
  }

  function within(aActor, bActor) {
    try {
      var ca = String(mp.get(aActor, 'worldOrCellDesc') || '');
      var cb = String(mp.get(bActor, 'worldOrCellDesc') || '');
      if (!ca || ca !== cb) { return false; }
      var pa = mp.get(aActor, 'pos'), pb = mp.get(bActor, 'pos');
      if (!pa || !pb) { return false; }
      var dx = pa[0] - pb[0], dy = pa[1] - pb[1], dz = pa[2] - pb[2];
      return (dx * dx + dy * dy + dz * dz) <= (TRADE.reach * TRADE.reach);
    } catch (e) { return false; }
  }

  function down(actorId) {
    var hurt = g.__thornswoodHurt;
    try { return !!(hurt && hurt.read && hurt.read(actorId).down); } catch (e) { return true; }
  }

  function identityOf(actorId) {
    try {
      return [Number(mp.get(actorId, 'profileId')) || 0,
        typeof mp.getActorRuntimeIdentity === 'function' ? mp.getActorRuntimeIdentity(actorId) : ''].join(':');
    } catch (e) { return ''; }
  }

  function characterNumber(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }

  function unavailable(t) {
    if (t.identityA !== undefined && (t.identityA !== identityOf(t.a) || t.identityB !== identityOf(t.b))) { return 'Someone left, so the trade is off.'; }
    if (!within(t.a, t.b)) { return 'You moved too far apart, so the trade is off.'; }
    if (down(t.a) || down(t.b)) { return 'Someone went down, so the trade is off.'; }
    try {
      var online = mp.get(0, 'onlinePlayers') || [];
      if (online.indexOf(t.a) < 0 || online.indexOf(t.b) < 0) { return 'Someone left, so the trade is off.'; }
    } catch (e) { return 'The trade is unavailable.'; }
    return '';
  }

  function checkOpen(t) {
    var why = unavailable(t);
    if (why) { close(t, why); return why; }
    return Date.now() - t.at > TRADE.idleFor ? 'The trade timed out.' : '';
  }

  function history(actorId) {
    try {
      var rows = mp.get(actorId, HISTORY_PROPERTY);
      return Array.isArray(rows) ? rows.slice(0, HISTORY_MOST) : [];
    } catch (e) { return []; }
  }

  function receiptLines(lines) {
    return (lines || []).map(function (row) {
      return { n: String(row.n).slice(0, 80), c: row.c };
    });
  }

  function recordReceipts(t, cuts) {
    [t.a, t.b].forEach(function (who) {
      try {
        var meA = who === t.a;
        var row = { id: t.sessionId, at: Date.now(), them: String(seenBy(who, other(t, who))).slice(0, 80),
          gave: receiptLines(meA ? t.offerA : t.offerB), got: receiptLines(meA ? t.offerB : t.offerA),
          goldGave: meA ? t.goldA : t.goldB, goldGot: meA ? t.goldB : t.goldA, company: !!cuts };
        if (cuts) {
          row.got = [];
          row.goldGave = who === t.sale ? cuts.price - cuts.worker : 0;
          row.goldGot = who === t.sale ? 0 : cuts.seller;
          row.companyPrice = cuts.price;
          row.companyFee = cuts.gone;
          row.workerCut = cuts.worker;
        }
        var rows = history(who).filter(function (old) { return old.id !== row.id; });
        rows.unshift(row);
        rows = rows.slice(0, HISTORY_MOST);
        while (rows.length > 1 && Buffer.byteLength(JSON.stringify(rows), 'utf8') > 12000) rows.pop();
        mp.set(who, HISTORY_PROPERTY, rows);
      } catch (e) { tlog('Could not keep the character receipt for', t.sessionId, String(e)); }
    });
  }

  function close(t, why, completed = false) {
    delete open[t.a]; delete open[t.b];
    var at = trades.indexOf(t);
    if (at !== -1) { trades.splice(at, 1); }
    watchersOf(t).forEach(function (who) { unwatch(who); });
    var view = completed ? { open: false, completedSessionId: t.sessionId } : { open: false };
    if (identityOf(t.a) === t.identityA) sendView(t.a, Object.assign({}, view));
    if (identityOf(t.b) === t.identityB) sendView(t.b, view);
    if (why) {
      if (identityOf(t.a) === t.identityA) { try { say(t.a, lineFor(why, t.a)); } catch (e) { tlog('Could not tell the first trader why the exchange closed', String(e)); } }
      if (identityOf(t.b) === t.identityB) { try { say(t.b, lineFor(why, t.b)); } catch (e) { tlog('Could not tell the second trader why the exchange closed', String(e)); } }
    }
  }

  /** How many of one base id somebody is actually holding. */
  function holding(actorId, baseId) {
    try {
      var inv = mp.get(actorId, 'inventory');
      var entries = (inv && inv.entries) || [];
      var n = 0;
      for (var i = 0; i < entries.length; i++) {
        if (entries[i] && entries[i].baseId === baseId) { n += (entries[i].count || 1); }
      }
      return n;
    } catch (e) { return 0; }
  }

  /** How many of one piece (pieceOf, below) somebody is actually holding (#1718). */
  function holdingPiece(actorId, piece) {
    try {
      var inv = mp.get(actorId, 'inventory');
      var entries = (inv && inv.entries) || [];
      var n = 0;
      for (var i = 0; i < entries.length; i++) {
        if (entries[i] && pieceOf(entries[i]) === piece) { n += (entries[i].count || 1); }
      }
      return n;
    } catch (e) { return 0; }
  }

  /*
    What somebody is carrying, as the panel needs it: one line per piece
    (below, #1718), under the piece's own name or the espm record's.

    NOT A CACHE. An inventory changes constantly and a stale list in a trade
    panel is how somebody offers a thing they no longer have.
  */
  /*
    A name somebody can read.

    Skyrim.esm and the DLCs are localized. A FULL field there is not a name:
    it is a four byte index into the strings file. Some indexes even look
    printable (Hammer's is [46,74,0,0], or '.J'). Use the shared
    decoded content names first, matched by the whole record descriptor.
    FULL is text only when the winning plugin is proven unlocalized.
    Unknown provenance and missing decoded names use the editor id.
  */
  function fieldText(data) {
    if (typeof data === 'string') {
      var s = data.replace(/\0/g, '').trim();
      if (!s || !/[A-Za-z]/.test(s) || /^[\d,.\s]+$/.test(s)) { return ''; }
      return s;
    }
    if (!data || typeof data.length !== 'number') { return ''; }
    var text = '';
    for (var b = 0; b < data.length; b++) {
      var n = Number(data[b]);
      if (!n) { break; }
      if (n < 32 || n > 126) { return ''; }
      text += String.fromCharCode(n);
    }
    if (!text || !/[A-Za-z]/.test(text) || /^[\d,.\s]+$/.test(text)) { return ''; }
    return text;
  }

  function prettyName(s) {
    s = String(s || '').replace(/[_\-]+/g, ' ').trim();
    if (!s) { return ''; }
    if (s.indexOf(' ') < 0) {
      s = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\d+$/g, '').trim();
    }
    return s.replace(/\s+/g, ' ');
  }

  var KIND_NAMES = {
    WEAP: 'Weapons', ARMO: 'Armor and clothes', AMMO: 'Ammunition',
    ALCH: 'Potions and food', INGR: 'Ingredients', BOOK: 'Books and notes',
    KEYM: 'Keys', MISC: 'Miscellaneous', SLGM: 'Soul gems', SCRL: 'Scrolls',
    LIGH: 'Lights'
  };

  var nameCache = {};
  function labelOf(baseId) {
    if (Object.prototype.hasOwnProperty.call(nameCache, baseId)) { return nameCache[baseId]; }
    var label = '';
    var edid = '';
    var names = g.__thornswoodProperty;
    if (names && typeof names.baseItemName === 'function') {
      try { label = names.baseItemName(baseId); }
      catch (eName) { tlog('could not read decoded item name for', baseId + ':', eName); }
    }
    try {
      var res = mp.lookupEspmRecordById(baseId);
      var rec = res && res.record;
      if (rec) {
        if (rec.editorId) { edid = fieldText(rec.editorId) || String(rec.editorId); }
        var fields = rec.fields || [];
        for (var i = 0; i < fields.length; i++) {
          if (!fields[i]) { continue; }
          var t = String(fields[i].type || '');
          if (t === 'FULL' && !label && res.isLocalized === false) { label = fieldText(fields[i].data); }
          else if (t === 'EDID' && !edid) { edid = fieldText(fields[i].data); }
        }
      }
    } catch (e) { }
    if (!label && edid) { label = prettyName(edid); }
    if (!label) { label = 'Unknown item'; }
    nameCache[baseId] = label;
    return label;
  }

  function categoryOf(baseId) {
    var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;
    if (Number(baseId) === GOLD) { return 'Gold'; }
    var type = '';
    try {
      var res = mp.lookupEspmRecordById(baseId);
      if (res && res.record && res.record.type) { type = String(res.record.type); }
    } catch (e) { type = ''; }
    return KIND_NAMES[type] || 'Other';
  }

  /*
    ONE LINE A PIECE (#1718). Two entries of one record that differ in any
    extra the engine keeps (EXTRA, further down) are two things: a key to
    Breezehome and a key to Honeyside, a sword at 85% and a plain one, an
    enchanted dagger and a plain one. This used to add every entry of a base
    into one line under the record's name, so nobody could choose which of
    them went, the person agreeing saw "Key" or "Iron Sword", and the swap
    took whichever came first in the pack. A line is a piece now: the record
    and every extra, under the entry's own name, and the piece rides on the
    offer to the swap, which moves exactly that piece. Being worn is not part
    of a piece; it belongs to whoever wears it (withCount).
  */
  function pieceOf(entry) {
    var key = [Number(entry.baseId)];
    for (var i = 0; i < EXTRA.length; i++) {
      var v = entry[EXTRA[i]];
      key.push(v === undefined ? null : v);
    }
    return JSON.stringify(key);
  }

  /*
    A piece's name: its own (the house on a key, the condition on a piece, a
    Master-Woven garment's), or the record's. An enchantment, a poison, a
    soul or a temper is not written on a name, so it is said after it in
    brackets, or an enchanted dagger and a plain one would read the same to
    the person agreeing to one of them.
  */
  var SOULS = ['', 'Petty', 'Lesser', 'Common', 'Greater', 'Grand'];
  function pieceName(entry) {
    var n = fieldText(typeof entry.name === 'string' ? entry.name : '') || labelOf(Number(entry.baseId));
    var also = [];
    if (entry.enchantmentId) { also.push('enchanted'); }
    if (entry.poisonId) { also.push('poisoned'); }
    if (SOULS[entry.soul]) { also.push(SOULS[entry.soul] + ' soul'); }
    if (entry.health > 1) { also.push('tempered'); }
    return also.length ? n + ' (' + also.join(', ') + ')' : n;
  }

  function carrying(actorId, includeUnavailable) {
    var out = [];
    try {
      var inv = mp.get(actorId, 'inventory');
      var entries = (inv && inv.entries) || [];
      var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;
      var byPiece = {};
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e || !e.baseId || Number(e.baseId) === GOLD) { continue; }
        var blocked = questItemBlocked(Number(e.baseId));
        if (blocked && !includeUnavailable) { continue; }
        var piece = pieceOf(e);
        if (Object.prototype.hasOwnProperty.call(byPiece, piece)) {
          byPiece[piece].c += (e.count || 1);
          continue;
        }
        byPiece[piece] = { id: Number(e.baseId), x: piece, n: pieceName(e), c: e.count || 1,
                           k: categoryOf(Number(e.baseId)), unavailable: blocked ? 'Quest item' : '' };
        out.push(byPiece[piece]);
      }
      out.sort(function (l, r) { return l.n.toLowerCase() < r.n.toLowerCase() ? -1 : 1; });
    } catch (e) { }
    return out;
  }

  /*
    The panel names a piece by the number this trade gives it (#1718), never
    by its name: two pieces can read the same, and a name is split on its
    spaces on the way through a line. A piece keeps its number for the whole
    trade and no other piece is ever given it, so a button pressed while a
    pack changes under it still means the piece it was drawn for.
  */
  function keyOf(t, piece) {
    if (!Object.prototype.hasOwnProperty.call(t.keys, piece)) {
      t.pieces.push(piece);
      t.keys[piece] = t.pieces.length;
    }
    return t.keys[piece];
  }

  /* The piece a panel button names, '#' and its number, or '' for none. */
  function pieceAt(t, want) {
    var m = /^#(\d+)$/.exec(String(want));
    var n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= t.pieces.length ? t.pieces[n - 1] : '';
  }

  /*
    Put something on your side: the piece a panel button names (pieceAt), or
    by name or by hex base id.
  */
  function add(actorId, what, count) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    var why = checkOpen(t); if (why) { return why; }
    var want = String(what || '').trim().toLowerCase();
    if (!want) { return 'Add what?'; }
    var have = carrying(actorId);
    var byKey = want.charAt(0) === '#';
    var piece = byKey ? pieceAt(t, want) : '';
    var asId = parseInt(want, 16);
    var hit = null;
    for (var i = 0; i < have.length; i++) {
      if (byKey ? have[i].x === piece
                : ((isFinite(asId) && have[i].id === asId) || have[i].n.toLowerCase() === want)) {
        hit = have[i]; break;
      }
    }
    if (!hit && !byKey) {
      for (var j = 0; j < have.length; j++) {
        if (have[j].n.toLowerCase().indexOf(want) !== -1) { hit = have[j]; break; }
      }
    }
    if (!hit) { return 'You are not carrying that.'; }

    var n = Math.floor(Number(count) || 1);
    if (!(n > 0)) { n = 1; }
    if (n > hit.c) { n = hit.c; }

    var side = sideOf(t, actorId);
    for (var k = 0; k < side.length; k++) {
      if (side[k].x === hit.x) {
        var room = hit.c - side[k].c;
        if (room <= 0) { return 'That is all of them already.'; }
        side[k].c += Math.min(n, room);
        t.at = Date.now(); unconfirm(t); push(t);
        return '';
      }
    }
    if (side.length >= TRADE.mostLines) { return 'That is as much as one side can offer.'; }
    side.push({ id: hit.id, x: hit.x, n: hit.n, c: n, k: hit.k });
    t.at = Date.now(); unconfirm(t); push(t);
    return '';
  }

  function remove(actorId, what, count) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    var why = checkOpen(t); if (why) { return why; }
    var want = String(what || '').trim().toLowerCase();
    var side = sideOf(t, actorId);
    var n = Math.floor(Number(count) || 0);
    for (var i = 0; i < side.length; i++) {
      if (want.charAt(0) === '#' ? side[i].x === pieceAt(t, want)
          : (side[i].n.toLowerCase().indexOf(want) !== -1 ||
             String(side[i].id) === want || side[i].id.toString(16) === want)) {
        if (n > 0 && side[i].c > n) { side[i].c -= n; }
        else { side.splice(i, 1); }
        t.at = Date.now(); unconfirm(t); push(t);
        return '';
      }
    }
    return 'That is not on your side.';
  }

  function gold(actorId, n) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    var why = checkOpen(t); if (why) { return why; }
    var want = n === undefined || n === '' ? 0 : Number(n);
    if (!Number.isSafeInteger(want) || want < 0) { return 'Enter a whole number of gold, zero or more.'; }
    var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;
    var have = holding(actorId, GOLD);
    if (want > have) { return 'You only have ' + have + '.'; }
    if (want === (t.a === actorId ? t.goldA : t.goldB)) { return ''; }
    if (t.a === actorId) { t.goldA = want; } else { t.goldB = want; }
    t.at = Date.now(); unconfirm(t); push(t);
    return '';
  }

  /*
    A SALE OUT OF SKYRIM, #1393, docs/systems/trading-company.md. At a company
    event somebody sells a thing out of Skyrim, and the company buys it
    through a worker. Patrick, 4 Oct: no chat commands for anything people
    do. So it is this panel: the two open an ordinary trade with the key, and
    the worker presses Buy for the company. Then what the other person puts
    up leaves the world instead of crossing, and the gold the worker puts up
    is the price the two of them agree, split by the property block's
    saleCuts (saleSwap). Pressing it again makes it an ordinary trade. Either
    way both agreements are taken back, the same as any change to a pile.

    Only a worker the company has taken on presses it: the property block's
    inCompany, the Discord role an application leads to, or an admin testing
    the chain.
  */
  function companyOf(actorId) {
    var pr = g.__thornswoodProperty;
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    return !!(pid && pr && pr.inCompany && pr.inCompany(pid));
  }

  function sale(actorId) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    var why = checkOpen(t); if (why) { return why; }
    if (t.sale === actorId) {
      t.sale = 0;
      t.at = Date.now(); unconfirm(t); push(t);
      try { say(other(t, actorId), seenBy(other(t, actorId), actorId) + ' is not buying for the company now. It is an ordinary trade.'); }
      catch (e) { }
      return '';
    }
    if (t.sale) { return seenBy(actorId, t.sale) + ' is already buying for the company.'; }
    if (!companyOf(actorId)) {
      return 'Only somebody the Free Skyrim Trading Company has taken on buys for it. It is an application, in Discord.';
    }
    t.sale = actorId;
    t.at = Date.now(); unconfirm(t); push(t);
    try {
      say(other(t, actorId), seenBy(other(t, actorId), actorId) + ' is buying for the Free Skyrim Trading Company. ' +
          'What you put up leaves Skyrim and does not come back.');
    } catch (e2) { }
    return '';
  }

  // Read the one canonical policy and snapshot only its actual payout. No
  // guessed/default split is safe to agree to when terms are unavailable.
  function currentSaleCuts(t) {
    if (!t.sale) { return null; }
    var pr = g.__thornswoodProperty;
    var price = t.sale === t.a ? t.goldA : t.goldB;
    if (!(price > 0) || !pr || typeof pr.saleCuts !== 'function') { return null; }
    var cuts = pr.saleCuts(price);
    if (!cuts || !['price', 'worker', 'gone', 'seller'].every(function (key) {
      return Number.isSafeInteger(cuts[key]) && cuts[key] >= 0;
    }) || cuts.price !== price || cuts.worker + cuts.gone + cuts.seller !== price) { return null; }
    return { price: cuts.price, worker: cuts.worker, gone: cuts.gone, seller: cuts.seller };
  }

  // Why there is no sale at this price: the seller's share cannot pay the
  // company's freight (#4627), or '' when that is not the reason.
  function saleShort(t) {
    var pr = g.__thornswoodProperty;
    var price = t.sale === t.a ? t.goldA : t.goldB;
    if (!(price > 0) || !pr || typeof pr.saleCuts !== 'function') { return ''; }
    var cuts = null;
    try { cuts = pr.saleCuts(price); } catch (e) { return ''; }
    return cuts && typeof cuts.why === 'string' ? cuts.why : '';
  }

  function sameSaleCuts(a, b) {
    return !!a && !!b && a.price === b.price && a.worker === b.worker && a.gone === b.gone && a.seller === b.seller;
  }

  /* The captured split this version shows, never a live unapproved split. */
  function saleView(t, actorId) {
    var cuts = t.saleCuts;
    return { mine: t.sale === actorId, worker: t.sale ? seenBy(actorId, t.sale) : nameOf(0), available: !!cuts,
             price: t.sale === t.a ? t.goldA : t.goldB,
             cut: cuts ? cuts.worker : null, gone: cuts ? cuts.gone : null, seller: cuts ? cuts.seller : null };
  }

  function confirm(actorId, offerVersion) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    // The normal cleanup tick may still be waiting. An approval cannot revive
    // a conversation whose full idle window has already elapsed.
    var why = checkOpen(t); if (why) { return why; }
    if (arguments.length !== 2 || typeof offerVersion !== 'string' || !/^[0-9a-f]{48}$/.test(offerVersion) ||
        offerVersion !== t.offerVersion) {
      refresh(actorId);
      return 'The trade offer changed or the window is out of date. Read both piles and press Agree again.';
    }
    if (t.sale) {
      var cuts = currentSaleCuts(t);
      if (!cuts || !sameSaleCuts(cuts, t.saleCuts)) {
        unconfirm(t, cuts); push(t);
        if (!((t.sale === t.a ? t.goldA : t.goldB) > 0)) { return seenBy(actorId, t.sale) + ' has put up no gold for it.'; }
        return cuts ? 'The company payout changed. Read the trade and press Agree again.'
          : (saleShort(t) || 'The company payout is unavailable. Put up a valid price and read the trade again before agreeing.');
      }
    }
    if (okOf(t, actorId)) { return 'You have already agreed.'; }
    setOk(t, actorId, true);
    // Only a newly accepted approval renews idle time. A refused final swap
    // may invalidate approvals, but it is not activity that keeps a trade open.
    if (!(t.okA && t.okB)) { t.at = Date.now(); }
    push(t);
    var them = other(t, actorId);
    if (!(t.okA && t.okB)) {
      try { say(them, seenBy(them, actorId) + ' has agreed. Agree on the trade when you are ready.'); } catch (e) { }
      return '';
    }
    return swap(t, actorId);
  }

  /*
    The swap, and everything that can refuse it is asked HERE rather than when
    the offer was made.

    Somebody can drop, sell or break a thing between offering it and agreeing
    to it, so the piles are checked against the real inventories at this
    moment and a trade that no longer works is refused whole. Never half: a
    half done trade is somebody's sword gone with nothing back for it.
  */
  // viewer: who pressed Agree last, and is told what swap answers.
  function swap(t, viewer) {
    if(t.offerA.concat(t.offerB).some(function(row){return questItemBlocked(row.id);})) {
      unconfirm(t);push(t);return 'Quest items stay with their assigned work.';
    }
    var why = checkOpen(t); if (why) { return why; }
    if (!within(t.a, t.b)) {
      unconfirm(t); push(t);
      return 'You have moved too far apart.';
    }
    if (t.sale) { return saleSwap(t, viewer); }
    var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;

    var sides = [
      { from: t.a, to: t.b, items: t.offerA, gold: t.goldA },
      { from: t.b, to: t.a, items: t.offerB, gold: t.goldB }
    ];
    var i, j;
    for (i = 0; i < sides.length; i++) {
      var s = sides[i];
      if (s.gold > holding(s.from, GOLD)) {
        unconfirm(t); push(t);
        return seenBy(viewer, s.from) + ' does not have that gold any more.';
      }
      for (j = 0; j < s.items.length; j++) {
        if (s.items[j].c > holdingPiece(s.from, s.items[j].x)) {
          unconfirm(t); push(t);
          return seenBy(viewer, s.from) + ' does not have the ' + s.items[j].n + ' any more.';
        }
      }
    }

    /*
      Both inventories are rewritten whole, in one write each, rather than
      item by item. A write per item is a chance to be interrupted halfway
      with one pile gone, and giveItems in the outer file already learned that
      lesson for the starting kit.
    */
    /*
      A TRADE IS TWO PACKS, NOT FOUR (#4520). Each side's pile used to move
      in its own moveById, one after the other, so a refusal or a throw on the
      second side came after the first side's pile had already moved, and the
      trade still said nothing was taken. Now moveById works out both new
      packs at once, each person's things out and the other's in, checks
      everything that can refuse on them (a quest item, what is held, a
      stack's limit), and only then writes them, both packs in one engine
      call that sets both or neither (#5814, bothPacks).
    */
    var pairsA = [], pairsB = [];
    for (j = 0; j < t.offerA.length; j++) { pairsA.push([t.offerA[j].id, t.offerA[j].c, t.offerA[j].x]); }
    for (j = 0; j < t.offerB.length; j++) { pairsB.push([t.offerB[j].id, t.offerB[j].c, t.offerB[j].x]); }
    if (t.goldA > 0) { pairsA.push([GOLD, t.goldA]); }
    if (t.goldB > 0) { pairsB.push([GOLD, t.goldB]); }
    if (!moveById(t.a, t.b, pairsA, pairsB)) {
      unconfirm(t); push(t);
      return refusal || 'Something went wrong moving it. Nothing was taken.';
    }

    var whatA = describe(t.offerA, t.goldA);
    var whatB = describe(t.offerB, t.goldB);
    tlog(nameOf(t.a), 'and', nameOf(t.b), 'traded:', whatA, 'for', whatB);
    ledger('trade', t.a, t.b, { gold: t.goldA, items: t.offerA }, { gold: t.goldB, items: t.offerB });
    // A one-of-a-kind thing changed hands: a faction's relic may be back with it (dungeon-loot.ts, traded).
    var loot = g.__thornswoodDungeonLoot;
    if (loot && loot.traded) {
      try {
        loot.traded(t.a, t.b, t.offerA.map(function (row) { return row.id; }));
        loot.traded(t.b, t.a, t.offerB.map(function (row) { return row.id; }));
      } catch (e) { tlog('the one-of-a-kind things in this trade could not be followed:', String((e && e.message) || e)); }
    }
    recordReceipts(t);
    close(t, '', true);
    return '';
  }

  /*
    The company's swap (#1393). Everything is asked again here, the same as
    swap: the worker still buys for the company, the worker's side is gold
    and nothing else, the seller's side is things and no gold, and each
    still holds what they put up. Then both packs in one write (saleById): the things
    out of the seller's pack and out of the world with the seller's share
    in, and the price less the worker's own cut out of the worker's pack.
    The 10% that leaves is in neither pack. Never half.
  */
  function saleSwap(t, viewer) {
    var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;
    var pr = g.__thornswoodProperty;
    var worker = t.sale;
    var seller = other(t, worker);
    var price = worker === t.a ? t.goldA : t.goldB;
    var asked = seller === t.a ? t.goldA : t.goldB;
    var things = sideOf(t, seller);
    function refuse(why) { unconfirm(t); push(t); return why; }
    if (!pr || !pr.saleCuts) { return refuse('That is not running on this server.'); }
    if (!companyOf(worker)) { return refuse(seenBy(viewer, worker) + ' cannot buy for the company now.'); }
    if (sideOf(t, worker).length) {
      return refuse('The company pays in gold. ' + seenBy(viewer, worker) + ' takes their things off the table.');
    }
    if (asked > 0) { return refuse('Only the company pays in a sale. ' + seenBy(viewer, seller) + ' takes their gold off the table.'); }
    if (!things.length) { return refuse(seenBy(viewer, seller) + ' has put up nothing to sell.'); }
    if (!(price > 0)) { return refuse(seenBy(viewer, worker) + ' has put up no gold for it.'); }
    if (price > holding(worker, GOLD)) { return refuse(seenBy(viewer, worker) + ' does not have that gold any more.'); }
    for (var i = 0; i < things.length; i++) {
      if (things[i].c > holdingPiece(seller, things[i].x)) {
        return refuse(seenBy(viewer, seller) + ' does not have the ' + things[i].n + ' any more.');
      }
    }
    var cuts = currentSaleCuts(t);
    if (!cuts || !sameSaleCuts(cuts, t.saleCuts)) {
      unconfirm(t, cuts); push(t);
      return saleShort(t) || 'The company payout changed or is unavailable. Read the trade and press Agree again.';
    }
    var cost = cuts.price - cuts.worker;
    if (!saleById(seller, worker, things, cuts.seller, cost)) {
      return refuse(refusal || 'Something went wrong moving it. Nothing was taken.');
    }
    var what = describe(things, 0);
    // Each told the other's name as they know it; the log has both real names.
    var me = seenBy(seller, worker), them = seenBy(worker, seller);
    try {
      say(seller, 'Sold to the Free Skyrim Trading Company for ' + cuts.price + ' gold. ' + what +
          ' left Skyrim. ' + (cuts.worker || cuts.gone
            ? 'You receive ' + cuts.seller + ': ' + cuts.worker + ' went to ' + me + ' for handling it, and ' +
              cuts.gone + ' left the world.'
            : (cuts.price < 10 ? 'Under 10 gold nothing is cut, and you receive the whole ' : 'Nothing is cut, and you receive the whole ') + cuts.price + '.'));
      say(worker, 'Bought for the company at ' + cuts.price + ' gold. ' + what + ' left Skyrim. ' + (cuts.worker || cuts.gone
            ? 'It cost you ' + cost + ': your ' + cuts.worker + ' for handling it stays with you, ' + cuts.gone +
              ' left the world, and ' + them + ' received ' + cuts.seller + '.'
            : (cuts.price < 10 ? 'Under 10 gold nothing is cut: ' : 'Nothing is cut: ') + them + ' received the whole ' + cuts.price + '.'));
    } catch (e) { }
    ledger('sale', seller, worker, { gold: 0, items: things }, { gold: cuts.seller, items: [] });
    recordReceipts(t, cuts);
    tlog(nameOf(worker), 'bought', nameOf(seller) + '\'s', what, 'for the company at', cuts.price, 'gold:', cuts.seller, 'to the seller,',
         cuts.worker, 'to the worker,', cuts.gone, 'destroyed, and the things left the world');
    close(t, '', true);
    return '';
  }

  /*
    A pack's entries less [baseId, count] pairs, or null when they are not
    all there. A pair with a piece, [baseId, count, piece], takes only that
    piece (#1718). An entry that is only partly taken keeps everything else
    it had.
  */
  function withoutPairs(entries, pairs) {
    var out = entries.slice();
    for (var i = 0; i < pairs.length; i++) {
      var baseId = pairs[i][0], left = pairs[i][1], piece = pairs[i][2];
      for (var k = 0; k < out.length && left > 0; k++) {
        if (!out[k] || out[k].baseId !== baseId) { continue; }
        if (piece && pieceOf(out[k]) !== piece) { continue; }
        var had = out[k].count || 1;
        var take = Math.min(left, had);
        var rest = {};
        for (var f in out[k]) { if (Object.prototype.hasOwnProperty.call(out[k], f)) { rest[f] = out[k][f]; } }
        rest.count = had - take;
        out[k] = rest;
        left -= take;
      }
      if (left > 0) { return null; }
    }
    var keep = [];
    for (var j = 0; j < out.length; j++) {
      if (out[j] && (out[j].count || 0) > 0) { keep.push(out[j]); }
    }
    return keep;
  }

  /*
    A company sale's two packs, in one write, or nothing at all (#1393, #5814).
    The seller's: the things out, and out of the world, and their share in.
    The worker's: the price less their own cut out. Gold in the seller's
    pack goes up by less than the worker's goes down; the difference is the
    10% that leaves the server.
  */
  function saleById(sellerActor, workerActor, things, share, cost) {
    refusal = '';
    if(things.some(function(row){return questItemBlocked(row.id);}))return false;
    var GOLD = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F;
    var sellerInv, workerInv;
    try {
      sellerInv = mp.get(sellerActor, 'inventory') || { entries: [] };
      workerInv = mp.get(workerActor, 'inventory') || { entries: [] };
    } catch (e) { return false; }
    var pairs = [];
    for (var i = 0; i < things.length; i++) { pairs.push([things[i].id, things[i].c, things[i].x]); }
    var gone = withoutPairs((sellerInv.entries || []).slice(), pairs);
    var paid = withoutPairs((workerInv.entries || []).slice(), [[GOLD, cost]]);
    if (!gone || !paid || !(share >= 0) || !(cost >= share)) { return false; }
    // Canonical terms may leave the seller zero. Credit no coins in that
    // case, preserving existing coin metadata and never creating count 0.
    var landed = share === 0;
    for (var k = 0; share > 0 && k < gone.length; k++) {
      if (gone[k] && gone[k].baseId === GOLD && !gone[k].worn) {
        gone[k] = { baseId: GOLD, count: (gone[k].count || 1) + share };
        landed = true;
        break;
      }
    }
    if (!landed) { gone.push({ baseId: GOLD, count: share }); }
    if (!whole(gone) || !whole(paid)) { refusal = FULL; return false; }
    return bothPacks(sellerActor, gone, workerActor, paid, 3);
  }

  /*
    BOTH PACKS IN ONE ENGINE CALL (#5814). Two mp.set calls could leave half
    a trade: the fork's SetInventory sets a pack, then queues its save and
    tells its owner, so a throw from the first call's save or send left the
    first pack written and the second never set. mp.setInventoriesTogether
    (MpObjectReference::SetInventoriesTogether in the fork) makes both
    packs' saves first and then sets both, or neither. True when both are
    set and saved. False, or a throw, means neither was: it refuses a form
    that cannot be saved now, a person replaced while the packs were read,
    and a count it cannot hold. whole() refuses that last one first, with
    words people can act on.
  */
  var FULL = 'One of you cannot carry that many of one thing: a stack holds at most 4294967295. Nothing was taken.';
  var refusal = '';
  function whole(entries) {
    for (var i = 0; i < entries.length; i++) {
      var c = entries[i].count;
      if (!(c === Math.floor(c) && c >= 1 && c <= 4294967295)) { return false; }
    }
    return true;
  }
  function bothPacks(firstActor, first, secondActor, second, saleKind) {
    try {
      return mp.setInventoriesTogether(firstActor, { entries: first }, secondActor, { entries: second }, saleKind || 0) === true;
    } catch (e) {
      // Nothing was set; the refusal is in the server log for staff.
      tlog('PACKS NOT SET:', nameOf(firstActor), 'and', nameOf(secondActor) + ':', String((e && e.message) || e));
      return false;
    }
  }

  function describe(items, goldN) {
    var bits = [];
    for (var i = 0; i < items.length; i++) {
      bits.push(items[i].c > 1 ? (items[i].c + ' ' + items[i].n) : items[i].n);
    }
    if (goldN > 0) { bits.push(goldN + ' gold'); }
    return bits.length ? bits.join(', ') : 'nothing';
  }

  /*
    WHAT A STACK CARRIES BESIDE ITS BASE AND COUNT (#1594). The engine keeps
    an extra on every inventory entry (Inventory::ExtraData in the fork) and
    reads and writes it as fields on the entry, beside baseId and count. A
    key's, a deed's and a mold's house is its name (the property block), a
    piece's condition is written on its name (the durability block), a
    Master-Woven garment is named, and an enchanted piece carries its
    enchantment and charge. The engine keeps all of it through mp.set; what
    used to drop it was moveById writing { baseId, count } back on both
    packs.

    So a piece moves with every field it carries, the rest of a stack it is
    taken from keeps every field it had, and it lands on a stack the
    receiver already holds only when that stack is the same in every field,
    which is how the engine stacks (Inventory::Entry::EqualExceptCount).
    Being worn belongs to whoever wears it, so a piece arrives not worn.
  */
  var EXTRA = ['health', 'enchantmentId', 'maxCharge', 'removeEnchantmentOnUnequip',
               'chargePercent', 'name', 'soul', 'poisonId', 'poisonCount',
               // whose a stolen item is, which the engine stacks apart (#9080)
               'owner'];

  /* One stack to the engine: the same base and extra, worn the same way. */
  function sameStack(a, b) {
    if (!a || !b || a.baseId !== b.baseId) { return false; }
    for (var i = 0; i < EXTRA.length; i++) {
      if (a[EXTRA[i]] !== b[EXTRA[i]]) { return false; }
    }
    return !!a.worn === !!b.worn && !!a.wornLeft === !!b.wornLeft;
  }

  /* An entry at another count, carrying all it carried. Handed over, it is not worn any more. */
  function withCount(entry, count, handedOver) {
    var out = {};
    for (var f in entry) {
      if (!Object.prototype.hasOwnProperty.call(entry, f)) { continue; }
      if (handedOver && (f === 'worn' || f === 'wornLeft')) { continue; }
      out[f] = entry[f];
    }
    out.count = count;
    return out;
  }

  /* Pieces into a pack: onto the stack they are the same as, or a stack of their own. */
  function land(into, piece) {
    for (var k = 0; k < into.length; k++) {
      if (sameStack(into[k], piece)) {
        into[k] = withCount(into[k], (into[k].count || 1) + piece.count, false);
        return;
      }
    }
    into.push(piece);
  }

  /*
    Move [baseId, count] pairs from one pack to another, and back pairs the
    other way, or nothing at all, each piece with everything it carries
    (above). A pair with a piece, [baseId, count, piece], moves only that
    piece: the one the trade put up (#1718). Gold is a pair without one.
    Both new packs are worked out and checked before either is written
    (#4520), and then set in one engine call (#5814, bothPacks above): true
    when both are, false when neither is.
  */
  function moveById(fromActor, toActor, pairs, back) {
    back = back || [];
    refusal = '';
    if(pairs.concat(back).some(function(pair){return questItemBlocked(pair[0]);}))return false;
    var fromInv, toInv;
    try {
      fromInv = mp.get(fromActor, 'inventory') || { entries: [] };
      toInv = mp.get(toActor, 'inventory') || { entries: [] };
    } catch (e) { return false; }
    var there = pileOut((fromInv.entries || []).slice(), pairs);
    var here = pileOut((toInv.entries || []).slice(), back);
    if (!there || !here) { return false; }
    var k;
    for (k = 0; k < there.moving.length; k++) { land(here.keep, there.moving[k]); }
    for (k = 0; k < here.moving.length; k++) { land(there.keep, here.moving[k]); }
    if (!whole(there.keep) || !whole(here.keep)) { refusal = FULL; return false; }
    // A sale has goods on one side and only gold on the other; barter,
    // gifts and gold going both ways do not count as sales.
    var gold = (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0xf;
    var goodsOnly = function (offer) {return offer.length && offer.every(function (row) {return row[0] !== gold;});};
    var goldOnly = function (offer) {return offer.length && offer.every(function (row) {return row[0] === gold;});};
    var saleKind = goodsOnly(pairs) && goldOnly(back) ? 1 : goodsOnly(back) && goldOnly(pairs) ? 2 : 0;
    return bothPacks(fromActor, there.keep, toActor, here.keep, saleKind);
  }

  /* A pack's entries less the pairs: what stays, and the pieces taken, or null when they are not all there. */
  function pileOut(out, pairs) {
    var i, k, moving = [];
    for (i = 0; i < pairs.length; i++) {
      var baseId = pairs[i][0], left = pairs[i][1], piece = pairs[i][2];
      for (k = 0; k < out.length && left > 0; k++) {
        if (!out[k] || out[k].baseId !== baseId) { continue; }
        if (piece && pieceOf(out[k]) !== piece) { continue; }
        var had = out[k].count || 1;
        var take = Math.min(left, had);
        moving.push(withCount(out[k], take, true));
        out[k] = withCount(out[k], had - take, false);
        left -= take;
      }
      if (left > 0) { return null; }
    }
    var keep = [];
    for (i = 0; i < out.length; i++) {
      if (out[i] && (out[i].count || 0) > 0) { keep.push(out[i]); }
    }
    return { keep: keep, moving: moving };
  }

  function cancel(actorId) {
    var t = tradeOf(actorId);
    if (!t) { return 'You are not trading.'; }
    close(t, function (to) { return seenBy(to, actorId) + ' called the trade off.'; });
    return '';
  }

  // ------------------------------------------------------------ the panel --

  /* Lines as the panel draws them: each piece by its number (keyOf), not the piece itself. */
  function details(line) {
    var out = [categoryOf(line.id)];
    try {
      var fields = JSON.parse(line.x);
      var value = function (name) { return fields[EXTRA.indexOf(name) + 1]; };
      var health = value('health'), enchantment = value('enchantmentId');
      if (typeof health === 'number' && Number.isFinite(health)) { out.push('Condition modifier: ' + Math.round(health * 100) + '%'); }
      // One somebody made at a bench is in no plugin, so it has no name to read.
      var ownMake = function (id) { return Number(id) >= 0xff000000; };
      if (enchantment) { out.push('Enchantment: ' + (ownMake(enchantment) ? 'made at an enchanter' : labelOf(enchantment))); }
      var charge = value('chargePercent');
      if (typeof charge === 'number' && Number.isFinite(charge)) { out.push('Charge left: ' + Math.round(charge)); }
      var poison = value('poisonId');
      if (poison) { out.push('Poison: ' + (ownMake(poison) ? 'brewed by hand' : labelOf(poison))); }
      if (SOULS[value('soul')]) { out.push('Soul: ' + SOULS[value('soul')]); }
    } catch (e) { tlog('Could not read item details', String(e)); }
    return out;
  }

  function shown(t, lines, includeDetails) {
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      // The item by its plugin in what the view keeps, never the raw id (#6245).
      var row = lines[i];
      var entry = { id: descOfForm(row.id), p: keyOf(t, row.x), n: row.n, c: row.c, k: row.k };
      if (includeDetails) entry.details = details(row);
      if (row.unavailable) entry.unavailable = row.unavailable;
      if (row.available !== undefined) entry.available = row.available;
      out.push(entry);
    }
    return out;
  }

  function view(t, actorId) {
    var meA = t.a === actorId;
    var mine = sideOf(t, actorId);
    var pack = carrying(actorId, true);
    pack.forEach(function (row) {
      var offered = mine.find(function (item) { return item.x === row.x; });
      row.available = Math.max(0, row.c - (offered ? offered.c : 0));
      if (!row.unavailable && !row.available) { row.unavailable = 'Already fully offered'; }
      if (!row.unavailable && !offered && mine.length >= TRADE.mostLines) { row.unavailable = 'Offer is full'; }
    });
    return {
      open: true,
      sessionId: t.sessionId,
      offerVersion: t.offerVersion,
      them: seenBy(actorId, other(t, actorId)),
      theirNumber: characterNumber(other(t, actorId)),
      mine: shown(t, meA ? t.offerA : t.offerB),
      theirs: shown(t, meA ? t.offerB : t.offerA, true),
      myGold: meA ? t.goldA : t.goldB,
      theirGold: meA ? t.goldB : t.goldA,
      iAgreed: meA ? t.okA : t.okB,
      theyAgreed: meA ? t.okB : t.okA,
      pack: shown(t, pack),
      history: history(actorId),
      mostLines: TRADE.mostLines,
      idleFor: TRADE.idleFor,
      idleRemaining: Math.max(0, t.at + TRADE.idleFor - Date.now()),
      heldGold: holding(actorId, (g.__thornswoodSpoils && g.__thornswoodSpoils.GOLD) || 0x0000000F),
      // A sale out of Skyrim (#1393): the split, and whether this side may
      // press Buy for the company.
      sale: t.sale ? saleView(t, actorId) : null,
      canBuy: (!t.sale || t.sale === actorId) && companyOf(actorId),
      at: Date.now()
    };
  }

  // A fresh browser has no previous view; its ready event asks again (#1275).
  var viewAt = {};
  function sendView(actorId, v) {
    v.at = Math.max(Date.now(), (viewAt[actorId] || 0) + 1);
    try {
      mp.set(actorId, TRADE_PROPERTY, v);
      viewAt[actorId] = v.at;
    } catch (e) { }
  }

  function refresh(actorId) {
    var t = tradeOf(actorId);
    var why = t && unavailable(t);
    if (why) { close(t, why); return; }
    var seen = watching[actorId];
    sendView(actorId, t ? view(t, actorId) : seen ? watchView(seen.t) : { open: false });
  }

  function push(t) {
    var why = unavailable(t);
    if (why) { close(t, why); return; }
    sendView(t.a, view(t, t.a));
    sendView(t.b, view(t, t.b));
    watchersOf(t).forEach(function (who) { sendView(who, watchView(t)); });
  }

  /*
    STAFF WATCHING A TRADE (Patrick, 21 Dec, on the page: the two are not
    told, and each watch is written down). The staff block asks who may and
    writes the record; here a watcher is sent what the first of the two sees,
    by both real names, each time it changes, and it closes with the trade.
    Nothing a watcher sends touches the trade: every verb goes by tradeOf,
    and a watcher is in none.
  */
  function watchView(t) {
    var v = view(t, t.a);
    v.watching = true;
    v.you = nameOf(t.a);
    v.them = nameOf(t.b);
    v.history = [];
    v.canBuy = false;
    if (v.sale) { v.sale.worker = nameOf(t.sale); }
    return v;
  }

  function watchersOf(t) {
    return Object.keys(watching).map(Number).filter(function (who) {
      if (watching[who].identity !== identityOf(who)) { delete watching[who]; return false; }
      return watching[who].t === t;
    });
  }

  /* Watches the trade somebody is in: { a, b } the two in it, or { why }. */
  function watch(staffActor, ofActor) {
    var t = tradeOf(ofActor);
    if (!t) { return { why: nameOf(ofActor) + ' is not trading.' }; }
    if (tradeOf(staffActor)) { return { why: 'You are in a trade yourself.' }; }
    watching[staffActor] = { t: t, identity: identityOf(staffActor) };
    sendView(staffActor, watchView(t));
    return { a: t.a, b: t.b };
  }

  function unwatch(staffActor) {
    var was = watching[staffActor];
    delete watching[staffActor];
    if (was && was.identity === identityOf(staffActor)) { sendView(staffActor, { open: false }); }
  }

  function panelScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodTradeAt === v.at) { return; }',
      '    st.thornswoodTradeAt = v.at;',
      '    var body = JSON.stringify(v);',
      '    var src = "(function(){try{" +',
      '      "var d=" + body + ";window.thornswoodTradeView=d;" +',
      '      "if(window.thornswoodTrade&&window.thornswoodTrade.setData){window.thornswoodTrade.setData(d);}" +',
      '      "}catch(e){}})();";',
      '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  function tick() {
    var now = Date.now();
    for (var i = trades.length - 1; i >= 0; i--) {
      var t = trades[i];
      if (now - t.at > TRADE.idleFor) { close(t, 'The trade timed out.'); continue; }
      var why = unavailable(t);
      if (why) { close(t, why); }
    }
  }

  // The native movement/disconnect updates are not gamemode events. While a
  // trade is live check their authoritative state promptly, even between
  // the ordinary two-second idle ticks.
  function safetyTick() {
    for (var i = trades.length - 1; i >= 0; i--) {
      var t = trades[i], why = unavailable(t);
      if (why) { close(t, why); }
    }
  }

  try {
    mp.makeProperty(HISTORY_PROPERTY, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) { /* already registered */ }
  try {
    mp.makeProperty(TRADE_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: panelScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  if (g.__thornswoodTradeTimer) { try { clearInterval(g.__thornswoodTradeTimer); } catch (e) { } }
  g.__thornswoodTradeTimer = setInterval(guard('tradeTick', tick), TRADE.every);
  if (g.__thornswoodTradeSafetyTimer) { try { clearInterval(g.__thornswoodTradeSafetyTimer); } catch (e) { tlog('Could not clear the previous trade safety timer', String(e)); } }
  g.__thornswoodTradeSafetyTimer = setInterval(guard('tradeSafetyTick', safetyTick), 250);

  g.__thornswoodTrade = {
    TRADE: TRADE,
    begin: begin, add: add, remove: remove, gold: gold, sale: sale, saleById: saleById,
    confirm: confirm, cancel: cancel, tradeOf: tradeOf, watch: watch, unwatch: unwatch,
    interrupted: function (actorId) {
      var t = tradeOf(actorId);
      if (t) { close(t, 'Someone went down, so the trade is off.'); }
    },
    carrying: carrying, labelOf: labelOf, within: within,
    view: view, history:history, push: push, refresh: refresh, tick: tick, swap: swap, moveById: moveById,
    open: open, trades: trades, describe: describe
  };

  tlog('ready: two piles, two confirmations, and any change takes both back');
})();
// ==== end thornswood trade ====

