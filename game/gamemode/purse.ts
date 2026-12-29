// ==== thornswood purse ====
/*
  WHERE SOMEBODY'S GOLD CAME FROM AND WENT, for the Purse page on You: the last
  KEPT changes, each with what it was, who with and the gold after it.

  THE AMOUNT IS READ, NEVER TOLD. Gold moves in many places (a chest, a trade,
  a merchant, a stall, a fare, a job's pay), and some of them can still be
  refused after they ask. So none that asks first says how much. The one that
  is about to move gold says why (about), and the amount is the pack now less
  the pack as last seen here. One that is only told after gold has moved (a
  pickup, a finished trade) says why and how much it moved (done): whatever
  else moved since the last look is written down first, under the reason it
  was given or as Other, so an earlier change is never folded into it
  (#10647). A change nobody named is a row of its own that says Other. The
  rows always add up to the purse.

    about(actorId, what, with)          before gold moves: the next change is this
    done(actorId, what, with, amount)   after it moved: amount gold (less than
                                        0 when it went out) just moved, for this
    check(actorId)               everything so far written down
    view(actorId)                the rows, newest first
*/
(function () {
  'use strict';
  var g = globalThis;
  var PROPERTY = 'thornswoodPurseHistory', GOLD = 0xf, KEPT = 30;
  try { mp.makeProperty(PROPERTY, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { /* made by the last load */ }

  // Why the next change will be, by actor. On globalThis, so a hot reload in the middle of a trade keeps it.
  var why = g.__thornswoodPurseWhy || (g.__thornswoodPurseWhy = new Map());

  /* What each take and payment that goes through packFirst is called, by its kind. */
  var KINDS = {
    'box-gold': 'Drop box', 'box-left': 'Drop box', fare: 'Fare', post: 'Notice board', letter: 'Letter', haul: 'Haul',
    parcel: 'Parcel', 'parcel-hand': 'Parcel', owed: 'Paid to you', upkeep: 'Upkeep',
    buy: 'Stall', back: 'Stall', lay: 'Stall', rent: 'Stall rent', piece: 'Furniture', pickup: 'Furniture', layout: 'Furniture',
    'ship-load': 'Freight', 'ship-sail': 'Freight'
  };

  function goldOf(actorId) {
    var pack = mp.get(actorId, 'inventory');
    return ((pack && pack.entries) || []).reduce(function (n, row) { return row && row.baseId === GOLD ? n + (Number(row.count) || 0) : n; }, 0);
  }
  function bookOf(actorId) {
    var kept = mp.get(actorId, PROPERTY);
    return kept && Array.isArray(kept.rows) && Number.isSafeInteger(kept.gold) ? kept : null;
  }
  /* Writes down the change from the pack as last seen to gold (the pack now,
     unless given), under reason or as Other. */
  function settle(actorId, reason, at) {
    if (!(Number(mp.get(actorId, 'profileId')) > 0)) return null;
    var gold = at === undefined ? goldOf(actorId) : at, book = bookOf(actorId);
    if (book && book.gold === gold) return book;
    // The first look at a character: what they carry already came from before this was kept.
    var rows = book ? book.rows : [];
    if (book || reason) {
      var row = { at: Date.now(), what: reason ? reason.what : 'Other', gold: gold - (book ? book.gold : 0), after: gold };
      if (reason && reason['with']) row['with'] = reason['with'];
      if (row.gold) rows = [row].concat(rows).slice(0, KEPT);
    }
    book = { gold: gold, rows: rows };
    mp.set(actorId, PROPERTY, book);
    return book;
  }
  /* A purse page that cannot be written never stops the gold it is about. */
  function guarded(run) {
    return function (actorId, what, who, amount) {
      try { return run(actorId, String(what || ''), String(who || ''), Math.trunc(Number(amount) || 0)); }
      catch (e) { console.log('[thornswood purse] could not write down a change of gold for ' + Number(actorId).toString(16) + ': ' + String((e && e.message) || e)); return null; }
    };
  }
  function check(actorId) {
    var reason = why.get(actorId);
    why.delete(actorId);
    return settle(actorId, reason);
  }
  g.__thornswoodPurse = {
    about: guarded(function (actorId, what, who) { check(actorId); why.set(actorId, { what: KINDS[what] || what, 'with': who }); }),
    done: guarded(function (actorId, what, who, amount) {
      var reason = why.get(actorId);
      why.delete(actorId);
      settle(actorId, reason, goldOf(actorId) - amount);
      settle(actorId, { what: KINDS[what] || what, 'with': who });
    }),
    check: guarded(check),
    view: guarded(function (actorId) { var book = check(actorId); return book ? book.rows : []; })
  };
})();
// ==== end thornswood purse ====
