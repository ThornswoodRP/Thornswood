// MARKET STALLS BUNDLE BEGIN
// Built by scripts\dev\Build-MarketStallsGamemode.js out of game\market-stalls.js. Do not hand edit.
const MARKET_STALLS_BOOK = (function () {
const module = { exports: {} };
'use strict';
/*
  MARKET STALLS: THE STALL BOOK AND ITS PANEL (#3160).

  Round seven, 19 Dec: a hold Steward gives fixed market stalls, sets rent,
  and buyers may shop while the keeper is away. docs/systems/stalls.md describes the rules.

  This file is only the book: who keeps each stall, what is laid out on it
  and at what price, and the words the stall's panel sends. It never touches
  the world, a pack or a purse; the market stalls block in game/gamemode.js
  does that, around these calls, and bundles this file
  (scripts/dev/Build-MarketStallsGamemode.js). The stalls themselves are
  tables (scripts/dev/Build-MarketStallTables.js).

  A STALL is a row of game/data/market-stalls.json: { id, hold, place, world,
  pos, reach }. Which stalls there are is the table's, built out of the
  plugins; the book only ever names a stall by its id.

  A KEEPER is a character, { actor, profile }, the way the trade ships'
  manifest names people (game/trade-cargo.js): never a name.

  A LINE is goods laid out on the stall: { n, entry, count, price }. entry is
  the pack's own entry with no count, so a piece crosses as it is, the way a
  trade carries it (docs/systems/trade.md). price is per piece, either
  { gold: <n> } or { goods: { base, count, name } }: n gold, or count pieces
  of the record base. An item has no gold price of its own (docs/DECIDED.md):
  the price is the keeper's, and nothing here suggests one.

  WHAT LEAVES A STALL WHEN ITS KEEPING ENDS. A claim lapses, a steward or
  staff end it, its keeper lets it go, or its keeper's character is deleted:
  the stall is free at once and what was laid out on it is written on the
  book as gone to the hold's drop box, each piece with a receipt
  (state.out). The block puts each into that box and only then takes its
  receipt off the book, and the box keeps the receipt, so a piece is put in
  once whichever of the two writes a crash comes between.

  Coin is never laid out: gold is a price, not goods.
*/

var GOLD_BASE = 15;
var MAX_LINES = 24;
var LAPSE_DAYS = 14;
var MAX_GOLD = 1000000;
var MAX_GOODS = 1000;
var MAX_COUNT = 2147483647;
var NAME_CHARS = 60;
var ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
var HOLDS = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath',
             'morthal', 'dawnstar', 'winterhold', 'ravenrock'];
var DAY = 86400000;

function copy(v) { return JSON.parse(JSON.stringify(v)); }
function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function whole(n) { return Number.isInteger(n) && n > 0; }
function isCoin(base) { return (Number(base) >>> 0) === GOLD_BASE; }
function same(a, b) { return !!a && !!b && a.actor === b.actor && a.profile === b.profile; }
function party(v) {
  return isObj(v) && Number.isInteger(v.actor) && v.actor > 0 && v.actor <= 0xffffffff &&
    Number.isSafeInteger(v.profile) && v.profile > 0;
}

/* The stall table, checked whole. Answers the rows by id, or throws what is wrong. */
function checkTable(rows) {
  if (!Array.isArray(rows)) { throw new Error('The stall table is not a list.'); }
  var out = {};
  rows.forEach(function (r, i) {
    var at = 'stall ' + (i + 1);
    if (!isObj(r) || typeof r.id !== 'string' || !ID_RE.test(r.id)) { throw new Error(at + ' has no id.'); }
    if (has(out, r.id)) { throw new Error(at + ': ' + r.id + ' is in the table twice.'); }
    if (HOLDS.indexOf(r.hold) < 0) { throw new Error(r.id + ' is in no hold the ledgers know.'); }
    if (typeof r.place !== 'string' || !r.place) { throw new Error(r.id + ' has no place name.'); }
    if (typeof r.world !== 'string' || !/^[0-9a-f]{1,8}:[^:]+$/i.test(r.world)) { throw new Error(r.id + ' has no world or cell.'); }
    if (!Array.isArray(r.pos) || r.pos.length !== 3 || !r.pos.every(function (x) { return typeof x === 'number' && isFinite(x); })) {
      throw new Error(r.id + ' has no point.');
    }
    if (!(typeof r.reach === 'number' && r.reach > 0 && r.reach <= 2000)) { throw new Error(r.id + ' has no reach.'); }
    out[r.id] = { id: r.id, hold: r.hold, place: r.place, world: r.world, pos: r.pos.slice(), reach: r.reach };
  });
  return out;
}

/* A price as the panel and the book hold it, checked, or null. */
function priceOf(p) {
  if (!isObj(p)) { return null; }
  if (has(p, 'gold')) {
    return whole(p.gold) && p.gold <= MAX_GOLD && Object.keys(p).length === 1 ? { gold: p.gold } : null;
  }
  if (has(p, 'goods') && Object.keys(p).length === 1 && isObj(p.goods)) {
    var g = p.goods;
    if (!whole(g.base) || g.base > 0xffffffff || isCoin(g.base) || !whole(g.count) || g.count > MAX_GOODS) { return null; }
    if (typeof g.name !== 'string' || !g.name || g.name.length > NAME_CHARS) { return null; }
    return { goods: { base: g.base, count: g.count, name: g.name } };
  }
  return null;
}

/* What n pieces cost: { gold } or { goods: { base, count, name } }, or null past what can be paid. */
function costOf(price, n) {
  if (price.gold) {
    var t = price.gold * n;
    return t <= MAX_COUNT ? { gold: t } : null;
  }
  var c = price.goods.count * n;
  return c <= MAX_COUNT ? { goods: { base: price.goods.base, count: c, name: price.goods.name } } : null;
}

/*
  A price as a short key, the way a buy line carries the price the buyer was
  shown (#10652): g and the gold for a gold price, or the goods' form in hex,
  x and the count for a goods price. A sale is made only at that price, so a
  price changed between the look and the press is refused, never charged.
*/
function priceKey(price) {
  if (price.gold) { return 'g' + price.gold; }
  return (price.goods.base >>> 0).toString(16) + 'x' + price.goods.count;
}

function priceWords(price) {
  if (price.gold) { return price.gold + ' gold'; }
  return price.goods.count + ' ' + price.goods.name;
}

function entryOk(e) {
  return isObj(e) && Number.isInteger(e.baseId) && e.baseId > 0 && e.baseId <= 0xffffffff && !isCoin(e.baseId) &&
    !has(e, 'count') && !has(e, 'worn') && !has(e, 'wornLeft');
}
function shape(e) { return JSON.stringify(e); }

function emptyState() { return { stalls: {}, out: [], next: 1, debits: [], owed: [], rents: {}, rentOut: [], taxOut: [], sales: {} }; }

function saleKey(who) { return party(who) ? String(who.actor)+':'+String(who.profile) : ''; }
function saleValue(n) { return Number.isSafeInteger(n) && n>=0; }
function salesOf(state,who) {
  var key=saleKey(who);
  return key && state && state.sales && state.sales[key] ? copy(state.sales[key]) : {sold:0,gold:0};
}
function recordSale(state,who,count,gold) {
  var key=saleKey(who);
  if(!key || !saleValue(count) || count<1 || !saleValue(gold))throw new Error('Stall sale cannot be verified.');
  var row=salesOf(state,who);
  row.sold+=Math.min(count,Number.MAX_SAFE_INTEGER-row.sold);
  row.gold+=Math.min(gold,Number.MAX_SAFE_INTEGER-row.gold);
  state.sales[key]=row;
}

var DEBIT_KINDS = ['lay', 'buy', 'back', 'owed', 'rent'];
var UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function packEntry(e) {
  return isObj(e) && Number.isInteger(e.baseId) && e.baseId > 0 && e.baseId <= 0xffffffff && whole(e.count);
}

/*
  THE REGISTER, private/market-stalls.json: { version: 1, state }. Read row
  by row and refused whole when one does not verify: a book that is there
  and does not read is never opened empty, because the next write would
  throw away everything laid out on every stall. A stall the table no longer
  has keeps its row, and the block ends it (whatever was on it goes to the
  hold's box it was in).
*/
function openRegister(text) {
  if (text === null || text === undefined || text === '') { return emptyState(); }
  var o = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  if (!isObj(o) || o.version !== 1 || !isObj(o.state)) { throw new Error('It is not a stall book.'); }
  var s = o.state;
  if (!isObj(s.stalls) || !Array.isArray(s.out) || !whole(s.next)) { throw new Error('It is not a stall book.'); }
  var out = emptyState();
  out.next = s.next;
  if (has(s, 'rents')) {
    if (!isObj(s.rents)) { throw new Error('Stall rents do not read.'); }
    Object.keys(s.rents).forEach(function (id) {
      var rent = s.rents[id];
      if (!ID_RE.test(id) || !Number.isSafeInteger(rent) || rent < 0 || rent > MAX_COUNT) { throw new Error('Stall rent does not read.'); }
      out.rents[id] = rent;
    });
  }
  if (has(s, 'rentOut')) {
    if (!Array.isArray(s.rentOut) || s.rentOut.some(function (r) { return !isObj(r) || HOLDS.indexOf(r.hold) < 0 || !whole(r.amount) || !UUID_RE.test(r.receipt); })) { throw new Error('Stall rent payments do not read.'); }
    out.rentOut = copy(s.rentOut);
  }
  if (has(s, 'taxOut')) {
    if (!Array.isArray(s.taxOut) || s.taxOut.some(function (r) { return !isObj(r) || HOLDS.indexOf(r.hold) < 0 || !whole(r.amount) || !UUID_RE.test(r.receipt) || typeof r.what !== 'string'; })) { throw new Error('Stall taxes do not read.'); }
    out.taxOut = copy(s.taxOut);
  }
  if(has(s,'sales')) {
    if(!isObj(s.sales))throw new Error('Stall sales do not read.');
    Object.keys(s.sales).forEach(function(key){
      var match=/^([1-9][0-9]*):([1-9][0-9]*)$/.exec(key),row=s.sales[key];
      if(!match || !party({actor:Number(match[1]),profile:Number(match[2])}) ||
          !isObj(row) || Object.keys(row).length!==2 || !saleValue(row.sold) || !saleValue(row.gold))
        throw new Error('A stall sale total does not read.');
      out.sales[key]=copy(row);
    });
  }
  Object.keys(s.stalls).forEach(function (id) {
    var r = s.stalls[id];
    if (!ID_RE.test(id) || !isObj(r)) { throw new Error('Stall ' + id + ' does not read.'); }
    if (!(r.keeper === null || party(r.keeper))) { throw new Error('Stall ' + id + ' has a keeper who does not read.'); }
    if (HOLDS.indexOf(r.hold) < 0) { throw new Error('Stall ' + id + ' is in no hold.'); }
    if (!Number.isSafeInteger(r.since) || !Number.isSafeInteger(r.last) || !Array.isArray(r.lines)) {
      throw new Error('Stall ' + id + ' does not read.');
    }
    var lines = r.lines.map(function (l) {
      if (!isObj(l) || !whole(l.n) || l.n >= s.next || !entryOk(l.entry) || !whole(l.count) || !priceOf(l.price)) {
        throw new Error('A line on stall ' + id + ' does not read.');
      }
      return { n: l.n, entry: copy(l.entry), count: l.count, price: priceOf(l.price) };
    });
    if (lines.length > MAX_LINES) { throw new Error('Stall ' + id + ' holds more than ' + MAX_LINES + ' lines.'); }
    if (r.keeper === null && lines.length) { throw new Error('Stall ' + id + ' holds goods with no keeper.'); }
    out.stalls[id] = { keeper: r.keeper ? copy(r.keeper) : null, hold: r.hold, since: r.since, last: r.last, lines: lines,
      due: Number.isSafeInteger(r.due) ? r.due : r.since + 7 * DAY,
      givenBy:typeof r.givenBy==='string'?r.givenBy.slice(0,80):'',
      activity: Array.isArray(r.activity) ? r.activity.filter(function (a) { return isObj(a) && party(a.who) && Number.isSafeInteger(a.at) && typeof a.text === 'string'; }).slice(-80) : [] };
  });
  s.out.forEach(function (x) {
    if (!isObj(x) || typeof x.receipt !== 'string' || !/^stall:[0-9]+$/.test(x.receipt) || HOLDS.indexOf(x.hold) < 0 ||
        !entryOk(x.entry) || !whole(x.count) || !(x.of === null || party(x.of)) || typeof x.why !== 'string') {
      throw new Error('A piece on its way to a drop box does not read.');
    }
    out.out.push({ receipt: x.receipt, hold: x.hold, entry: copy(x.entry), count: x.count, of: x.of ? copy(x.of) : null, why: x.why });
  });
  /*
    THE TAKES OUT OF A PACK (#5908), state.debits: the rows packFirst keeps
    for a lay-out, a sale or a take back while its pack is not yet saved,
    and state.owed: a sale's price owed into its keeper's pack. A book from
    before either was kept has none of each.
  */
  if (has(s, 'debits')) {
    if (!Array.isArray(s.debits)) { throw new Error('The takes out of a pack do not read.'); }
    s.debits.forEach(function (d) {
      if (!isObj(d) || DEBIT_KINDS.indexOf(d.kind) < 0 || !isObj(d.human) || !isObj(d.data) || !Array.isArray(d.taken)) {
        throw new Error('A take out of a pack does not read.');
      }
      out.debits.push(copy(d));
    });
  }
  if (has(s, 'owed')) {
    if (!Array.isArray(s.owed)) { throw new Error('What is owed into a pack does not read.'); }
    s.owed.forEach(function (o) {
      if (!isObj(o) || typeof o.id !== 'string' || !UUID_RE.test(o.id) || !party(o.to) || !Array.isArray(o.entries) ||
          !o.entries.length || !o.entries.every(packEntry) || typeof o.line !== 'string') {
        throw new Error('A price owed into a pack does not read.');
      }
      out.owed.push({ id: o.id, to: copy(o.to), entries: copy(o.entries), line: o.line });
    });
  }
  return out;
}

function saveRegister(state) { return JSON.stringify({ version: 1, state: state }, null, 1); }

function rec(state, id) {
  var r = state.stalls[id];
  return r || null;
}
function keeperOf(state, id) { var r = rec(state, id); return r ? r.keeper : null; }
function keeps(state, id, who) { return same(keeperOf(state, id), who); }

function mine(state, id, who) {
  var r = rec(state, id);
  if (!r || !r.keeper) { throw new Error('Nobody keeps this stall.'); }
  if (!same(r.keeper, who)) { throw new Error('This stall is not yours.'); }
  return r;
}

/* Claiming costs nothing, and only a free stall can be claimed (property.md). */
function claim(state, stall, who, now, givenBy) {
  if (!party(who)) { throw new Error('Who is claiming cannot be read.'); }
  var r = rec(state, stall.id);
  if (r && r.keeper) {
    throw new Error(same(r.keeper, who) ? 'This stall is already yours.' : 'Somebody already keeps this stall.');
  }
  state.stalls[stall.id] = { keeper: copy(who), hold: stall.hold, since: now, last: now, lines: [], due: now + 7 * DAY, givenBy:typeof givenBy==='string'?givenBy.slice(0,80):'', activity: [] };
}

/* The keeper was here: the 14 day clock starts again, the way living in a house keeps it. */
function touch(state, id, who, now) {
  var r = rec(state, id);
  if (r && same(r.keeper, who)) { r.last = now; return true; }
  return false;
}

function lineOf(r, n) {
  for (var i = 0; i < r.lines.length; i++) { if (r.lines[i].n === n) { return i; } }
  return -1;
}

/*
  The lines bought or taken back whole whose pack is not saved yet (#10989).
  Each is off the stall but keeps its room: a pack that is not saved puts it
  back as its own line (returnToStall), so a line laid out in that room would
  leave the stall past MAX_LINES, and a book like that does not read.
*/
function onTheirWay(state, id, r) {
  var n = {};
  (state.debits || []).forEach(function (d) {
    if ((d.kind === 'buy' || d.kind === 'back') && isObj(d.data) && d.data.id === id && isObj(d.data.line) &&
        whole(d.data.line.n) && lineOf(r, d.data.line.n) < 0) { n[d.data.line.n] = true; }
  });
  return Object.keys(n).length;
}

/* A piece out of the keeper's pack, onto the stall at a price. Onto its own line, or the line of the same piece at the same price. */
function lay(state, id, who, piece, price) {
  var r = mine(state, id, who);
  var p = priceOf(price);
  if (!p) { throw new Error('That price cannot be read.'); }
  if (!isObj(piece) || !whole(piece.count)) { throw new Error('That cannot be laid out.'); }
  var entry = copy(piece);
  delete entry.count;
  if (isCoin(entry.baseId)) { throw new Error('Gold is a price, not goods.'); }
  if (!entryOk(entry)) { throw new Error('That cannot be laid out.'); }
  var key = shape(entry), pk = JSON.stringify(p);
  for (var i = 0; i < r.lines.length; i++) {
    var l = r.lines[i];
    if (shape(l.entry) === key && JSON.stringify(l.price) === pk) {
      if (l.count + piece.count > MAX_COUNT) { throw new Error('That line cannot hold that many.'); }
      l.count += piece.count;
      return l.n;
    }
  }
  if (r.lines.length + onTheirWay(state, id, r) >= MAX_LINES) { throw new Error('The stall holds ' + MAX_LINES + ' lines at most.'); }
  var n = state.next++;
  r.lines.push({ n: n, entry: entry, count: piece.count, price: p });
  return n;
}

function setPrice(state, id, who, n, price) {
  var r = mine(state, id, who);
  var p = priceOf(price);
  if (!p) { throw new Error('That price cannot be read.'); }
  var at = lineOf(r, n);
  if (at < 0) { throw new Error('That is not on the stall.'); }
  r.lines[at].price = p;
}

/* count pieces of line n off the stall: answers the piece, with its count. */
function takeOff(state, id, n, count) {
  var r = rec(state, id);
  var at = r ? lineOf(r, n) : -1;
  if (at < 0) { throw new Error('That is not on the stall.'); }
  var l = r.lines[at];
  if (!whole(count) || count > l.count) { throw new Error('There are not that many.'); }
  var before = copy(l);
  var piece = copy(l.entry);
  piece.count = count;
  l.count -= count;
  if (l.count <= 0) { r.lines.splice(at, 1); }
  return { piece: piece, price: copy(l.price), line: before };
}

/* The keeper takes goods back off their own stall: the piece, and the line as it was for restoreLine. */
function takeBack(state, id, who, n, count) {
  mine(state, id, who);
  var off = takeOff(state, id, n, count);
  return { piece: off.piece, line: off.line };
}

/*
  A sale off the stall: the piece and what it costs. The block checks the
  keeper is there before it asks. seen is the price key the buyer was shown
  (priceKey above); a line whose price is not that any more is not sold.
*/
function sell(state, id, n, count, seen) {
  var r = rec(state, id);
  if (!r || !r.keeper) { throw new Error('Nobody keeps this stall.'); }
  var at = lineOf(r, n);
  if (at < 0) { throw new Error('That is not on the stall any more.'); }
  if (priceKey(r.lines[at].price) !== String(seen)) {
    throw new Error('The price is ' + priceWords(r.lines[at].price) + ' now. Check it before you buy.');
  }
  var cost = costOf(r.lines[at].price, count);
  if (!cost) { throw new Error('That is more than can be paid at once.'); }
  var off = takeOff(state, id, n, count);
  return { piece: off.piece, cost: cost, keeper: copy(r.keeper), line: off.line };
}

/*
  count pieces of a line back onto its stall, when the pack they were going
  into was not saved with them (#5908). Onto the line when it is still
  there, as its own line when it is not, and to the hold's drop box for the
  keeper when the keeping ended meanwhile. hold is the stall's.
*/
function returnToStall(state, id, hold, keeper, line, count) {
  var r = rec(state, id);
  if (r && r.keeper && same(r.keeper, keeper)) {
    var at = lineOf(r, line.n);
    if (at >= 0) { r.lines[at].count += count; return 'stall'; }
    r.lines.push({ n: line.n, entry: copy(line.entry), count: count, price: copy(line.price) });
    r.lines.sort(function (a, b) { return a.n - b.n; });
    return 'stall';
  }
  var piece = copy(line.entry);
  piece.count = count;
  toBox(state, hold, piece, keeper, 'it was on a stall whose keeping ended');
  return 'box';
}

/* A price owed into the keeper's pack, once the buyer's pack is saved without it (#5908). */
function owePrice(state, id, to, entries, line) {
  if (!UUID_RE.test(String(id)) || !party(to) || !Array.isArray(entries) || !entries.length || !entries.every(packEntry)) {
    throw new Error('That price cannot be owed.');
  }
  state.owed.push({ id: id, to: copy(to), entries: copy(entries), line: String(line || '') });
}

/* A line put back as it was, when the rest of a sale or a take back could not be done. */
function restoreLine(state, id, line) {
  var r = rec(state, id);
  if (!r || !r.keeper) { throw new Error('Nobody keeps this stall now.'); }
  var at = lineOf(r, line.n);
  if (at >= 0) { r.lines[at].count = line.count; return; }
  r.lines.push(copy(line));
  r.lines.sort(function (a, b) { return a.n - b.n; });
}

/*
  The keeping ends: the stall is free, and every line goes on its way to the
  hold's drop box with a receipt, for its keeper by name, or with no name
  when their character was deleted. Answers how many lines went.
*/
function end(state, id, why, keepName) {
  var r = rec(state, id);
  if (!r || !r.keeper) { return 0; }
  var of = keepName === false ? null : copy(r.keeper);
  var n = r.lines.length;
  r.lines.forEach(function (l) {
    state.out.push({ receipt: 'stall:' + (state.next++), hold: r.hold, entry: copy(l.entry), count: l.count, of: of, why: String(why || '') });
  });
  delete state.stalls[id];
  return n;
}

/*
  A piece bought whose buyer's pack would not take it: on its way to the
  hold's drop box for them, with a receipt like a stall's goods.
*/
function toBox(state, hold, piece, of, why) {
  if (HOLDS.indexOf(hold) < 0) { throw new Error('That is in no hold.'); }
  var entry = copy(piece);
  delete entry.count;
  if (!entryOk(entry) || !whole(piece.count)) { throw new Error('That piece cannot go to a drop box.'); }
  state.out.push({ receipt: 'stall:' + (state.next++), hold: hold, entry: entry, count: piece.count, of: of ? copy(of) : null, why: String(why || '') });
}

/* The receipt is in the drop box: off the book. */
function delivered(state, receipt) {
  var before = state.out.length;
  state.out = state.out.filter(function (x) { return x.receipt !== receipt; });
  return state.out.length < before;
}

/* The stalls whose keeper has not been there for days. */
function lapsed(state, now, days) {
  var d = whole(days) ? days : LAPSE_DAYS;
  return Object.keys(state.stalls).filter(function (id) {
    var r = state.stalls[id];
    return r.keeper && now - r.last > d * DAY;
  });
}

/*
  A deleted person, or a character reset or wiped (#2351, #2668); who is the
  release's { actor(n), profile(n) }. A stall is kept by the character who
  claimed it, so it ends when either is listed. When the person is deleted
  (their profile is listed) its goods go to the hold's box with their name
  off, and a piece already on its way loses it too, the way the box keeps a
  deleted character's coin. When only the character goes and the person
  stays, its goods go to the box for them, and they take them back there.
*/
function release(state, who) {
  var counts = { stalls: 0, pieces: 0, owed: 0 };
  var person = function (p) { return !!p && who.profile(p.profile); };
  var character = function (p) { return !!p && (who.actor(p.actor) || who.profile(p.profile)); };
  Object.keys(state.stalls).forEach(function (id) {
    var k = state.stalls[id].keeper;
    if (character(k)) { counts.stalls++; end(state, id, 'its keeper is gone', !person(k)); }
  });
  state.out.forEach(function (x) { if (person(x.of)) { x.of = null; counts.pieces++; } });
  // A price owed into a character's pack goes with that character, the way the pack itself does.
  var owed = state.owed.length;
  state.owed = state.owed.filter(function (o) { return !character(o.to); });
  counts.owed = owed - state.owed.length;
  Object.keys(state.sales || {}).forEach(function(key){
    var ids=key.split(':').map(Number);
    if(character({actor:ids[0],profile:ids[1]})) { delete state.sales[key];counts.sales=(counts.sales||0)+1; }
  });
  // A buyer may still have a saved sale awaiting acknowledgement when its
  // keeper is reset. Never recreate that keeper's private sale record.
  state.debits.forEach(function(row){
    if(row.kind==='buy' && character(row.data.keeper) && row.data.recordRetired!==true) {
      row.data.recordRetired=true;counts.sales=(counts.sales||0)+1;
    }
    // A sale or a take back still on its way when its keeper goes lands
    // after this release: the price is owed to nobody, the way a price owed
    // before it goes with the character, and goods put back go to the box
    // with the name off when the person is deleted (#10990). keeperGone says
    // which, for landBuy and landBack.
    if((row.kind==='buy' || row.kind==='back') && character(row.data.keeper) && !row.data.keeperGone) {
      row.data.keeperGone = person(row.data.keeper) ? 'person' : 'character';
    }
  });
  return counts;
}

function countsOf(state) {
  var kept = 0, lines = 0;
  Object.keys(state.stalls).forEach(function (id) {
    if (state.stalls[id].keeper) { kept++; lines += state.stalls[id].lines.length; }
  });
  return { kept: kept, lines: lines, out: state.out.length, pending: state.debits.length, owed: state.owed.length };
}

/*
  THE WORDS THE PANEL SENDS (game/ui/thornswood-stall.js), never typed:

    /stall open <id>                            the lock key at a stall
    /stall claim                                Claim this stall
    /stall lay <base> <mark> <count> gold <n>    Lay it out, at n gold a piece
    /stall lay <base> <mark> <count> goods <base> <n>   at n of those a piece
    /stall price <line,line,...> gold <n> | goods <base> <n>
    /stall back <line> <count>                  Take back
    /stall buy <line> <count> <price key>       Buy, at the price shown
    /stall find <words ...>                     what a goods price can name
    /stall letgo                                Let the stall go
    /stall end                                  a steward or staff: End this claim
    /stall close

  A base is hex, every other number decimal.
*/
function parse(parts) {
  var p = Array.isArray(parts) ? parts.map(function (x) { return String(x); }) : [];
  var verb = String(p[1] || '').toLowerCase();
  var n = function (s) { return /^[0-9]{1,10}$/.test(String(s)) ? Number(s) : NaN; };
  var h = function (s) { return /^[0-9a-f]{1,8}$/i.test(String(s)) ? parseInt(s, 16) >>> 0 : NaN; };
  var price = function (at) {
    var k = String(p[at] || '').toLowerCase();
    if (k === 'gold') { return { gold: n(p[at + 1]) }; }
    if (k === 'goods') { return { goods: { base: h(p[at + 1]), count: n(p[at + 2]) } }; }
    return null;
  };
  var priced = function (pr) {
    if (!pr) { return false; }
    if (pr.gold !== undefined) { return whole(pr.gold) && pr.gold <= MAX_GOLD; }
    return whole(pr.goods.base) && !isCoin(pr.goods.base) && whole(pr.goods.count) && pr.goods.count <= MAX_GOODS;
  };
  if (verb === 'close' || verb === 'claim' || verb === 'letgo' || verb === 'end' || verb === 'refresh') { return { verb: verb }; }
  if (verb === 'give') { return { verb: verb, name: p.slice(2).join(' ').trim() }; }
  if (verb === 'rent') {
    var amount = n(p[2]);
    return Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_COUNT ? { verb: verb, amount: amount } : { why: 'Say a whole amount of gold.' };
  }
  if (verb === 'payrent') { return { verb: verb }; }
  if (verb === 'open') {
    return ID_RE.test(String(p[2] || '')) ? { verb: 'open', id: p[2] } : { why: 'Which stall?' };
  }
  if (verb === 'lay') {
    var l = { verb: 'lay', base: h(p[2]), mark: String(p[3]), count: n(p[4]), price: price(5) };
    if (!whole(l.base) || !/^[0-9a-f]{24}$/.test(l.mark) || !whole(l.count)) { return { why: 'That cannot be read.' }; }
    if (!priced(l.price)) { return { why: 'Say a price: a number of gold, or a number of something.' }; }
    return l;
  }
  if (verb === 'price') {
    var r = { verb: 'price', lines: String(p[2] || '').split(',').map(n), price: price(3) };
    if (r.lines.length > MAX_LINES || !r.lines.every(whole)) { return { why: 'That cannot be read.' }; }
    if (!priced(r.price)) { return { why: 'Say a price: a number of gold, or a number of something.' }; }
    return r;
  }
  if (verb === 'back' || verb === 'buy') {
    var b = { verb: verb, line: n(p[2]), count: n(p[3]) };
    if (!whole(b.line) || !whole(b.count)) { return { why: 'Say how many.' }; }
    if (verb === 'buy') {
      // The price the buyer was shown, as its key (#10652).
      b.seen = String(p[4] || '').toLowerCase();
      if (!/^(?:g[0-9]{1,10}|[0-9a-f]{1,8}x[0-9]{1,10})$/.test(b.seen)) { return { why: 'That cannot be read.' }; }
    }
    return b;
  }
  if (verb === 'find') {
    var words = p.slice(2).join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
    return words.length >= 2 && words.length <= NAME_CHARS ? { verb: 'find', words: words } : { why: 'Say at least two letters of its name.' };
  }
  return { why: 'The stall does not know that.' };
}

/*
  What the panel shows this person at this stall. Worked out here, never in
  the page: the keeper's own controls only to the keeper, End this claim
  only to an officer, and the wares to everybody. The keeper is named to an
  officer of the hold and nobody else: whoever stands at the stall is who
  sells there.

    input: { stall, state, viewer, keeperHere, officer, pack, packGold,
             itemName, found, said }
*/
function stallView(input) {
  var st = input.stall, r = rec(input.state, st.id);
  var keeper = r ? r.keeper : null;
  var mineToo = !!keeper && same(keeper, input.viewer);
  var v = {
    open: true, id: st.id, place: st.place, free: !keeper, mine: mineToo,
    keeperHere: !!keeper && !!input.keeperHere, officer: !!input.officer && !!keeper && !mineToo,
    steward: !!input.steward, rent: Number(input.state.rents && input.state.rents[st.id]) || 0, lines: [], max: MAX_LINES, said: input.said || ''
  };
  if (r && keeper) {
    v.lines = r.lines.map(function (l) {
      return { n: l.n, what: input.itemName(Object.assign({ count: l.count }, l.entry)), count: l.count,
               price: copy(l.price), key: priceKey(l.price), words: priceWords(l.price), carried: l.price.goods && input.countOf ? input.countOf(l.price.goods.base) : undefined };
    });
  }
  if (mineToo) {
    v.pack = (input.pack || []).map(function (x) { return { base: x.baseId.toString(16), mark: x.mark, count: x.count, what: x.name }; });
    v.found = (input.found || []).map(function (f) { return { base: f.base.toString(16), name: f.name }; });
    v.lapseDays = LAPSE_DAYS;
    v.tax = Number(input.tax) || 0;
    v.activity = (r.activity || []).map(function (a) {
      return { at: a.at, name: input.seenName ? input.seenName(a.who) : 'Stranger', text: a.text, sale: a.text !== 'Visited' };
    });
  }
  if (r && keeper && (mineToo || v.steward)) { v.due = r.due; v.now = input.now;v.givenBy=r.givenBy||''; }
  if (r && keeper && (mineToo || v.officer)) { v.last = r.last; v.until = r.last + LAPSE_DAYS * DAY; }
  if (v.officer && input.nameOf) { v.keeper = String(input.nameOf(keeper.actor) || ''); }
  if (keeper) { v.packGold = Number(input.packGold) || 0; }
  return v;
}

module.exports = {
  GOLD_BASE: GOLD_BASE, MAX_LINES: MAX_LINES, LAPSE_DAYS: LAPSE_DAYS, MAX_GOLD: MAX_GOLD, MAX_GOODS: MAX_GOODS,
  HOLDS: HOLDS, isCoin: isCoin, same: same,
  checkTable: checkTable, priceOf: priceOf, costOf: costOf, priceWords: priceWords, priceKey: priceKey,
  openRegister: openRegister, saveRegister: saveRegister, emptyState: emptyState,
  keeperOf: keeperOf, keeps: keeps, claim: claim, touch: touch, lay: lay, setPrice: setPrice,
  takeBack: takeBack, sell: sell, restoreLine: restoreLine, returnToStall: returnToStall, owePrice: owePrice, end: end, toBox: toBox, delivered: delivered, lapsed: lapsed,
  release: release, countsOf: countsOf, parse: parse, stallView: stallView, recordSale:recordSale, salesOf:salesOf
};
return module.exports;
})();
// MARKET STALLS BUNDLE END
// The stalls of game\data\market-stalls.json, as scripts\dev\Build-MarketStallTables.js writes them.
var MARKET_STALL_TABLE = table('MARKET_STALL_TABLE');
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined' ? globalThis : this);
  var fs = require('fs'), path = require('path');
  var BOOK = MARKET_STALLS_BOOK;
  function slog() {
    var a = Array.prototype.slice.call(arguments);
    if (typeof log === 'function') { log.apply(null, ['[stalls]'].concat(a)); } else { console.log('[thornswood] [stalls] ' + a.join(' ')); }
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }

  var stalls = null;
  try { stalls = BOOK.checkTable(MARKET_STALL_TABLE); }
  catch (eTable) { slog('the stall table does not read (' + ((eTable && eTable.message) || eTable) + '), so no stall is open at this start'); stalls = null; }

  // The privDir server-settings.json names, or private when it names none;
  // a settings file that will not read names no folder (#2871), as for the ships.
  var privDir = 'private';
  var settingsWhy = '';
  try {
    var cfg = JSON.parse(String(fs.readFileSync('server-settings.json', 'utf8')).replace(/^\uFEFF/, ''));
    if (cfg && cfg.privDir) { privDir = String(cfg.privDir); }
  } catch (e) { settingsWhy = String((e && (e.code || e.message)) || e); }
  var FILE = path.resolve(privDir, 'market-stalls.json');

  var unreadable = settingsWhy ? 'server-settings.json could not be read' : '';
  var state = null;
  (function read() {
    if (unreadable) { return; }
    var t = null;
    try { t = fs.readFileSync(FILE, 'utf8'); }
    catch (e) { if (!e || e.code !== 'ENOENT') { unreadable = String((e && e.code) || e); } }
    if (unreadable) { return; }
    try {
      state = BOOK.openRegister(packText(mp, t, 'in', FILE, ['base']));
      migratePackText(mp, t, FILE, writeRegister, ['base']);
    }
    catch (e2) { unreadable = String((e2 && e2.message) || e2); state = null; }
  })();
  if (settingsWhy) {
    slog('server-settings.json could not be read (' + settingsWhy + '), so where the stall book is is not known: no stall is open at this start and nothing is written');
  } else if (unreadable) {
    slog(FILE, 'could not be read (' + unreadable + '), so no stall is open at this start and nothing is written over it until it is put right');
  }

  function writeRegister(text) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    mp.writeFileWhole(FILE, text);
  }

  function serializeRegister(next) {
    return packText(mp, BOOK.saveRegister(next), 'out', FILE, ['base']);
  }

  function commit(next) {
    if (unreadable || !state) { return false; }
    try {
      writeRegister(serializeRegister(next));
    } catch (e) {
      slog('could not write', FILE + ':', (e && e.message) || e);
      return false;
    }
    state = next;
    return true;
  }
  /* One change to the book: f(next) on a copy, kept only when it is written. Answers what f answered. */
  function change(f) {
    var next = copy(state);
    var r = f(next);
    if (!commit(next)) { throw new Error('The stall book could not be written, so nothing changed.'); }
    return r;
  }

  function prop() { return g.__thornswoodProperty || null; }
  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  function partyOf(actorId) { return { actor: Number(actorId) >>> 0, profile: profileOf(actorId) }; }
  function nameOfActor(actorId) {
    try { var ap = mp.get(actorId, 'appearance'); return ap && ap.name ? String(ap.name) : ''; } catch (e) { return ''; }
  }
  function itemName(entry) {
    var p = prop();
    try { if (p && typeof p.itemName === 'function') { return String(p.itemName(entry)); } } catch (e) { }
    return entry && typeof entry.name === 'string' && entry.name ? entry.name : 'Goods';
  }
  function hook(name, pid) {
      if(name==='__thornswoodIsStaff'&&g.__thornswoodStaffPermissions)return g.__thornswoodStaffPermissions.allows(pid,'claims','staff');
      if(name==='__thornswoodIsAdmin'&&g.__thornswoodStaffPermissions)return g.__thornswoodStaffPermissions.allows(pid,'trade','admin');
    var f = g[name];
    try { return typeof f === 'function' && !!f(Number(pid) || 0); } catch (e) { return false; }
  }

  /* Standing at the stall: in its world or cell, within its reach of the point in front of its counter. */
  function at(actorId, stall) {
    try {
      if (String(mp.get(actorId, 'worldOrCellDesc') || '').toLowerCase() !== stall.world.toLowerCase()) { return false; }
      var a = mp.get(actorId, 'pos');
      var dx = a[0] - stall.pos[0], dy = a[1] - stall.pos[1], dz = a[2] - stall.pos[2];
      return dx * dx + dy * dy + dz * dz <= stall.reach * stall.reach;
    } catch (e) { return false; }
  }

  /* The keeper is there: in the world, the same character, and at the stall. */
  function keeperHere(id) {
    var k = BOOK.keeperOf(state, id);
    if (!k) { return false; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var inWorld = online.some(function (x) { return (Number(x) >>> 0) === k.actor; });
    return inWorld && profileOf(k.actor) === k.profile && at(k.actor, stalls[id]);
  }

  // ------------------------------------------------------------ the packs --

  function entriesOf(actorId) {
    var inv = mp.get(actorId, 'inventory');
    return copy((inv && inv.entries) || []);
  }

  /*
    What they carry to lay out, coin and worn pieces left out: [{ baseId, mark, count, name }]. mark names the stack (stackMark).
    Every stack, however many (#10884): the panel's list is the only way to pick one, so a stack left off it could not be laid out.
  */
  function packList(actorId) {
    var entries = [];
    try { entries = entriesOf(actorId); } catch (e) { return []; }
    var out = [];
    entries.forEach(function (e) {
      if (!e || !Number.isInteger(e.baseId) || !(e.count > 0)) { return; }
      if (BOOK.isCoin(e.baseId) || e.worn || e.wornLeft || questItemBlocked(e.baseId)) { return; }
      out.push({ baseId: e.baseId, mark: stackMark(e), count: e.count, name: itemName(e) });
    });
    return out;
  }

  function goldOf(actorId) {
    var n = 0;
    try { entriesOf(actorId).forEach(function (e) { if (e && BOOK.isCoin(e.baseId)) { n += Number(e.count) || 0; } }); } catch (e) { n = 0; }
    return n;
  }

  /*
    WHAT A PACK GIVES AND TAKES GOES THROUGH packFirst (#5908). A lay-out, a
    sale and a take back used to write the pack with a plain inventory write
    and the stall book at once. The book is written now and the pack is saved
    with the character later, so a server that stopped between the two came
    back with the goods in the pack as it was saved and on the stall too, or
    with a sale's price in the buyer's pack and in the keeper's.

    Now each is a debit row in the stall book, written durably before the
    pack, and the pack is written once with its receipt and marker; the book
    lands what it did (goods on the stall, the price owed to the keeper) only
    once the engine says the pack was saved with it, and puts a line back if
    it was not. These cuts are what that one pack write does: each answers
    { entries, taken } or the refusal.
  */
  function layCut(base, mark, n) {
    return function (entries) {
      if (BOOK.isCoin(base)) { return 'Gold is a price, not goods.'; }
      if (questItemBlocked(base)) { return 'Quest items stay with their assigned work.'; }
      var i = stackAt(entries, mark, n);
      if (i < 0) { return stackAt(entries, mark, 1) < 0 ? 'Your pack changed. Nothing was taken.' : 'You do not carry that many.'; }
      if (entries[i].baseId !== base) { return 'That cannot be read.'; }
      var piece = copy(entries[i]);
      piece.count = n;
      entries[i].count -= n;
      if (entries[i].count <= 0) { entries.splice(i, 1); }
      return { entries: entries, taken: [piece] };
    };
  }

  /* Pieces onto the entries, each onto the stack it matches or as its own. */
  function addPieces(entries, pieces) {
    var shape = function (e) { var c = copy(e); delete c.count; return JSON.stringify(c); };
    pieces.forEach(function (p) {
      var want = shape(p), done = false;
      for (var i = 0; i < entries.length && !done; i++) {
        if (entries[i] && shape(entries[i]) === want) { entries[i].count += p.count; done = true; }
      }
      if (!done) { entries.push(copy(p)); }
    });
    return entries;
  }

  /*
    A sale in one pack write: count pieces of the price's record out of the
    buyer's pack, worn ones left alone, from whichever stacks hold it (gold
    is the record 0xF, so a gold price comes out the same way), and the goods
    in. taken is the price as it was paid, each piece with its count.
  */
  function buyCut(base, count, goods, short) {
    return function (entries) {
      var have = 0;
      entries.forEach(function (e) { if (e && e.baseId === base && !e.worn && !e.wornLeft) { have += Number(e.count) || 0; } });
      if (have < count) { return short; }
      var left = count, out = [];
      for (var i = 0; i < entries.length && left > 0; i++) {
        var e = entries[i];
        if (!e || e.baseId !== base || e.worn || e.wornLeft) { continue; }
        var take = Math.min(left, Number(e.count) || 0);
        var piece = copy(e);
        piece.count = take;
        out.push(piece);
        e.count -= take;
        left -= take;
      }
      return { entries: addPieces(entries.filter(function (e) { return !(e && e.count <= 0); }), goods ? [goods] : []), taken: out };
    };
  }

  /* Pieces into a pack: a take back, or a price owed to a keeper. Nothing is taken. */
  function giveCut(pieces) {
    return function (entries) { return { entries: addPieces(entries, pieces), taken: [] }; };
  }

  function admitPackDebit(actor, change) {
    var merchants = g.__thornswoodMerchantTrade;
    return merchants ? merchants.withQuestInventoryMutation(actor, change) : null;
  }

  // -- pack first (#4901), begin --
  /*
    Write the intent before taking from a pack. The engine saves the
    inventory and an operation marker together. The receipt identifies the
    character and sequence, and the marker identifies the specific debit.
    This register keeps one pending debit and one fixed-size marker per
    character. Only a later admitted debit can replace the marker after the
    earlier intent has finished. Completion replaces the durable intent
    with the finished register state before making that state visible.
  */
  function packFirst(mp, book, keep, landers, tell, markerField, commit, nextMarker, admit) {
    var registered = false;
    try {
      mp.makeProperty(markerField, {
        isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
      });
      registered = true;
    } catch (err) { tell(0, '', err); }

    function sequenceOf(receipt, who) {
      var doc = JSON.parse(receipt);
      if (doc === null) { return 0; }
      if (!doc || doc.actor !== who.desc || doc.profile !== who.profileId ||
          !Number.isSafeInteger(doc.sequence) || doc.sequence < 1) {
        throw new Error('the pack receipt belongs to a different character or has an invalid sequence');
      }
      return doc.sequence;
    }
    function ready() {
      return registered && ['compareAndSetInventoryAndProperty', 'getInventoryReceipt',
        'getSavedInventoryReceipt', 'getActorRuntimeIdentity', 'getNpcAIState',
        'getDescFromId', 'getIdFromDesc', 'get'].every(function (k) { return typeof mp[k] === 'function'; });
    }
    function person(actorId) {
      var ai = mp.getNpcAIState(actorId);
      var desc = mp.getDescFromId(actorId);
      var runtime = mp.getActorRuntimeIdentity(actorId);
      if (!ai || ai.isHuman !== true || !Number.isInteger(ai.profileId) || ai.profileId < 1 ||
          !Number.isSafeInteger(ai.lifeGeneration) || ai.lifeGeneration < 0 ||
          typeof desc !== 'string' || !desc || typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) {
        return null;
      }
      return { desc: desc, profileId: ai.profileId, life: ai.lifeGeneration, runtime: runtime };
    }
    function validMarker(value) {
      return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
    }
    function readMarker(id) {
      var value = mp.get(id, markerField);
      if (value == null || validMarker(value)) { return value == null ? null : value; }
      throw new Error('the pack debit marker is invalid');
    }
    function sameOwner(row, who) {
      return row && row.human && row.human.desc === who.desc && row.human.profileId === who.profileId;
    }
    function wellFormed(row) {
      return !!row && Object.prototype.hasOwnProperty.call(landers, row.kind) &&
        !!row.human && typeof row.human.desc === 'string' && Number.isInteger(row.human.profileId) &&
        row.human.profileId > 0 && Number.isSafeInteger(row.human.life) && row.human.life >= 0 &&
        Number.isSafeInteger(row.sequence) && row.sequence > 0 && validMarker(row.marker) &&
        (row.previousMarker === null || validMarker(row.previousMarker)) && Array.isArray(row.taken);
    }
    function settleOne(row) {
      if (!wellFormed(row)) { return ''; }
      var id = mp.getIdFromDesc(row.human.desc) >>> 0;
      if (!id) { return ''; }
      var who = person(id);
      if (!who || !sameOwner(row, who)) { return ''; }
      var mark = readMarker(id);
      var saved = sequenceOf(mp.getSavedInventoryReceipt(id), who);
      var live = sequenceOf(mp.getInventoryReceipt(id), who);
      if (mark === row.marker && saved >= row.sequence && live >= saved) {
        return commit(landers[row.kind], row, true, id);
      }
      if (mark === row.previousMarker && who.life === row.human.life && live === saved && saved >= row.sequence - 1) {
        return commit(landers[row.kind], row, false, id);
      }
      return '';
    }
    function begin(actorId, cut, kind, data) {
      if (!ready()) { return { why: 'That is not running on this server. Nothing was taken.' }; }
      try {
        var admitted = admit(actorId, function (owner, stillActive) {
          return { debit: beginAdmitted(actorId, cut, kind, data, owner, stillActive) };
        });
        if (admitted && admitted.debit) { return admitted.debit; }
      } catch (e) {
        tell(0, '', e);
      }
      return { why: 'Your pack is busy or could not be checked. Nothing was taken.' };
    }
    function beginAdmitted(actorId, cut, kind, data, owner, stillActive) {
      var who, receipt, before, previousMarker, sequence, marker;
      try {
        who = person(actorId);
        if (!who || !owner || owner.desc !== who.desc || owner.profileId !== who.profileId || !stillActive()) {
          return { why: 'Your pack owner could not be verified. Nothing was taken.' };
        }
        if (book().some(function (row) { return sameOwner(row, who); })) {
          return { why: 'The server is still writing down your last take. Nothing was taken.' };
        }
        receipt = mp.getInventoryReceipt(actorId);
        if (mp.getSavedInventoryReceipt(actorId) !== receipt) {
          return { why: 'Your pack is still being saved after your last change. Try again in a moment. Nothing was taken.' };
        }
        sequence = sequenceOf(receipt, who) + 1;
        if (!Number.isSafeInteger(sequence)) { throw new Error('the pack receipt sequence is exhausted'); }
        previousMarker = readMarker(actorId);
        marker = nextMarker();
        var inv = mp.get(actorId, 'inventory');
        before = JSON.parse(JSON.stringify((inv && inv.entries) || []));
      } catch (e) {
        tell(0, '', e);
        return { why: 'Your pack could not be read. Nothing was taken.' };
      }
      var out = cut(JSON.parse(JSON.stringify(before)));
      if (typeof out === 'string') { return { why: out }; }
      var row = { kind: kind, data: data, human: { desc: who.desc, profileId: who.profileId, life: who.life },
                  sequence: sequence, marker: marker, previousMarker: previousMarker, taken: out.taken, at: Date.now() };
      if (!validMarker(marker) || marker === previousMarker) {
        return { why: 'The server could not identify that debit. Nothing was taken.' };
      }
      var rows = book();
      rows.push(row);
      if (!keep()) {
        rows.splice(rows.indexOf(row), 1);
        return { why: 'The server could not write that down. Nothing was taken.' };
      }
      if (!stillActive()) { return { line: '' }; }
      if (globalThis.__thornswoodPurse) { globalThis.__thornswoodPurse.about(actorId, kind, data && data.from); }
      try {
        mp.compareAndSetInventoryAndProperty(actorId, { entries: before }, receipt, { entries: out.entries },
          sequence, who.profileId, { name: markerField, expected: previousMarker, replacement: marker,
                                   expectedLifeGeneration: who.life, expectedRuntimeIdentity: who.runtime });
      } catch (e2) {
        tell(0, '', e2);
      }
      try { return { line: settleOne(row) }; }
      catch (e3) {
        tell(0, '', e3);
        return { line: '' };
      }
    }
    function settle() {
      if (!ready()) { return; }
      var rows = book().slice();
      for (var i = 0; i < rows.length; i++) {
        var line = '';
        try { line = settleOne(rows[i]); }
        catch (e) { tell(0, '', e); }
        if (line) { tell(rows[i].human.profileId, line); }
      }
    }
    return { begin: begin, settle: settle, settleRow: settleOne, ready: ready };
  }
  // -- pack first (#4901), end --

  // ------------------------------------------------- the hold's drop box --

  /*
    What was on a stall whose keeping ended goes into its hold's drop box,
    for its keeper by name, who takes it back there like anything they put
    in; with no name, for the hold's officers, when the keeper is gone. The
    box keeps the receipt, so a piece the book still lists after a crash is
    not put in twice.
  */
  function sendOut() {
    var p = prop();
    if (!state || !state.out.length) { return; }
    if (!p || typeof p.boxKeep !== 'function') {
      slog(state.out.length, 'piece(s) wait to go to a drop box, and the property block has no box to take them');
      return;
    }
    state.out.slice().forEach(function (x) {
      var who = x.of ? { profile: x.of.profile, name: nameOfActor(x.of.actor) || 'the stall\'s keeper' } : null;
      if (!p.boxKeep(x.hold, x.entry, x.count, x.receipt, who, x.why)) {
        slog('a piece from a stall could not go into', x.hold + '\'s drop box; it waits on the book for the next try');
        return;
      }
      try { change(function (next) { BOOK.delivered(next, x.receipt); }); }
      catch (e) { slog('a piece is in', x.hold + '\'s drop box, and the book could not mark it; the box\'s receipt keeps it from going in twice'); }
    });
  }

  function endStall(id, why) {
    var n = change(function (next) { return BOOK.end(next, id, why); });
    sendOut();
    return n;
  }

  /* Every stall past its 14 days ends, the way a claim lapses (property.md). */
  function lapse() {
    BOOK.lapsed(state, Date.now(), BOOK.LAPSE_DAYS).forEach(function (id) {
      try { var n = endStall(id, 'its keeper was away ' + BOOK.LAPSE_DAYS + ' days'); slog('a stall lapsed;', n, 'line(s) went to its hold\'s drop box'); }
      catch (e) { slog('a stall lapsed and could not be written:', (e && e.message) || e); }
    });
  }

  function release(who) {
    if (unreadable || !state) { return { counts: { stalls: 0, pieces: 0 }, saved: false }; }
    var next = copy(state);
    var c = BOOK.release(next, who);
    if (!c.stalls && !c.pieces && !c.owed && !c.sales) { return { counts: c, saved: true }; }
    return { counts: c, saved: commit(next) };
  }
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('stalls', release); }

  if (!stalls || !state) { return; }

  // A stall the table no longer has ends, and what was on it goes to its hold's box.
  Object.keys(state.stalls).forEach(function (id) {
    if (!stalls[id]) {
      try { endStall(id, 'the stall is no longer in the market'); } catch (e) { slog('a stall that left the table could not be ended:', (e && e.message) || e); }
    }
  });
  lapse();
  sendOut();
  var counts = BOOK.countsOf(state);
  slog('ready:', Object.keys(stalls).length, 'stall(s),', counts.kept, 'kept,', counts.lines, 'line(s) laid out,',
       counts.out, 'piece(s) waiting for a drop box');
  if (counts.pending || counts.owed) {
    slog(counts.pending, 'take(s) out of a pack wait on its save,', counts.owed, 'price(s) are owed into a keeper\'s pack');
  }

  // -------------------------------------------------- the book's pack takes --

  /*
    The write a take out of a pack stands on (#5908): whole, the way the
    property block's save(true) and the furniture register are, so the row
    is on disk before the pack is written. A book that did not read at this
    start is never written over.
  */
  function keepBook(next) {
    if (unreadable || !state) { return false; }
    try {
      var text = serializeRegister(next);
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      mp.writeFileWhole(FILE, text);
    } catch (e) {
      slog('could not write', FILE + ' for a take out of a pack:', (e && e.message) || e);
      return false;
    }
    state = next;
    return true;
  }

  function onlineActorOf(pid) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var a = Number(online[i]) >>> 0;
      if (profileOf(a) === pid) { return a; }
    }
    return 0;
  }

  /* A line to a person, from a take that landed or was let go without them asking. */
  function tellStall(pid, line, err) {
    if (err) { slog('a take out of a pack:', (err && err.message) || err); return; }
    if (!line) { return; }
    var tell = g.__thornswoodToProfile;
    if (typeof tell === 'function') { try { tell(Number(pid), line); } catch (eSay) { slog('could not tell profile', pid, 'a line:', (eSay && eSay.message) || eSay); } }
    var to = onlineActorOf(Number(pid));
    if (to && sessions[to]) { show(to, Number(pid), line, true); }
  }

  /*
    One take landed or let go: its row off the book, and what it did, in one
    whole write. A lander answers { line, after }: line is for whoever's pack
    it was, and after runs only once the write went through.
  */
  function commitPackDebit(land, row, paid) {
    var next = copy(state);
    next.debits = next.debits.filter(function (d) { return d.marker !== row.marker; });
    var out = land(copy(row), paid, next) || {};
    if (!keepBook(next)) { return ''; }
    if (typeof out.after === 'function') { out.after(); }
    return out.line || '';
  }

  /* A lay-out, once the pack is saved without the goods: onto the stall, or the hold's drop box when the stall will not take them. */
  function landLay(row, landed, next) {
    var d = row.data, piece = row.taken[0];
    if (!landed) { return { line: 'Your pack was not saved with it out, so it is still in your pack and not on the stall.' }; }
    try {
      BOOK.lay(next, d.id, d.me, piece, d.price);
      return { line: 'Laid out at ' + BOOK.priceWords(BOOK.priceOf(d.price)) + ' a piece.' };
    } catch (e) {
      BOOK.toBox(next, d.hold, piece, d.me, 'it could not go on the stall: ' + String((e && e.message) || e));
      return { line: 'It could not go on the stall (' + String((e && e.message) || e) + '), so it is in the hold\'s drop box for you.', after: sendOut };
    }
  }

  /*
    Who goods put back go to: the keeper, or nobody by name once the person
    was deleted while they were on their way (#10990), the way the release
    takes the name off goods already on their way to the box.
  */
  function keeperNow(d) { return d.keeperGone === 'person' ? null : d.keeper; }

  /* A sale, once the buyer's pack is saved with the price out and the goods in: the price owed to the keeper. Not saved: the goods back on the stall. */
  function landBuy(row, landed, next) {
    var d = row.data;
    if (!landed) {
      BOOK.returnToStall(next, d.id, d.hold, keeperNow(d), d.line, d.count);
      return { line: 'Your pack was not saved with the sale, so nothing was bought and nothing was taken.', after: sendOut };
    }
    var due = lessTax(row.taken, d.tax || 0);
    // A keeper released while the sale was on its way is owed nothing (#10990).
    if (due.length && !d.keeperGone) { BOOK.owePrice(next, newId(), d.keeper, due, ''); }
    if (d.tax) { next.taxOut.push({ hold: d.hold, amount: d.tax, receipt: row.marker, what: 'Stall tax, ' + stalls[d.id].place }); }
    if(d.recordRetired!==true) {
      // The landed buyer receipt owns this sale; compute its exact saved price
      // and goods from the durable intent, not the seller's current pack.
      var priceGold=due.reduce(function(total,item){return total+(item.baseId===BOOK.GOLD_BASE?item.count:0);},0);
      BOOK.recordSale(next,d.keeper,d.count,priceGold);
    }
    var r = next.stalls[d.id];
    if (r && BOOK.same(r.keeper, d.keeper) && d.buyer) {
      r.activity = (r.activity || []).concat([{ at: Date.now(), who: d.buyer, text: d.keeperNote }]).slice(-80);
    }
    return {
      line: 'Bought ' + d.what + '.',
      after: function () {
        tellStall(d.keeper.profile, d.keeperNote);
        payOwed();
        sendTax();
      }
    };
  }

  /* A price with the hold's tax out of its gold: what the keeper is owed. */
  function lessTax(taken, tax) {
    return copy(taken).filter(function (e) {
      if (e.baseId !== BOOK.GOLD_BASE) { return true; }
      var off = Math.min(tax, e.count);
      e.count -= off; tax -= off;
      return e.count > 0;
    });
  }

  /* A take back, once the keeper's pack is saved with the goods. Not saved: back on the stall. */
  function landBack(row, landed, next) {
    var d = row.data;
    if (landed) { return { line: 'Taken back.' }; }
    BOOK.returnToStall(next, d.id, d.hold, keeperNow(d), d.line, d.count);
    return { line: 'Your pack was not saved with it, so it is still on the stall.', after: sendOut };
  }

  /* A keeper's prices, once their pack is saved with them: off the book. Not saved: still owed. */
  function landOwed(row, landed, next) {
    if (!landed) { return { line: '' }; }
    var paid = {};
    row.data.ids.forEach(function (id) { paid[id] = true; });
    next.owed = next.owed.filter(function (o) { return !paid[o.id]; });
    return { line: row.data.lines.filter(Boolean).join(' ') };
  }

  function landRent(row, landed, next) {
    var d = row.data;
    if (!landed) { return { line: 'Your rent was not paid; the gold remains in your pack.' }; }
    var r = next.stalls[d.id];
    if (!r || !BOOK.same(r.keeper, d.me)) {
      BOOK.owePrice(next, newId(), d.me, row.taken, 'Your stall rent was returned.');
      return { line: 'The stall changed before your payment. The gold is owed back to you.', after: payOwed };
    }
    // Store the receipt with the stall transaction. A property write may be retried.
    r.due = (r.due || d.now) + 7 * 86400000;
    next.rentOut = (next.rentOut || []).concat([{ hold: d.hold, amount: d.amount, receipt: row.marker }]);
    return { line: 'Stall rent paid.', after: sendRent };
  }

  function sendRent() {
    var p = prop();
    if (!p || typeof p.boxStallRent !== 'function') { return; }
    (state.rentOut || []).slice().forEach(function (r) {
      if (p.boxStallRent(r.hold, r.amount, 'stall-rent:' + r.receipt)) {
        change(function (next) { next.rentOut = next.rentOut.filter(function (x) { return x.receipt !== r.receipt; }); });
      }
    });
  }

  /* The hold's cut of a sale, to its court. The row stays until the court has it, and its receipt goes once the row has. */
  function sendTax() {
    var p = prop();
    if (!p || typeof p.courtTax !== 'function') { return; }
    state.taxOut.slice().forEach(function (r) {
      if (p.courtTax(r.hold, r.amount, r.what, 'stall:' + r.receipt)) {
        change(function (next) { next.taxOut = next.taxOut.filter(function (x) { return x.receipt !== r.receipt; }); });
        p.courtTaxDone('stall:' + r.receipt);
      }
    });
  }

  var newId = require('crypto').randomUUID;
  var packs = packFirst(mp, function () { return state.debits; }, function () { return keepBook(state); }, {
    lay: landLay, buy: landBuy, back: landBack, owed: landOwed, rent: landRent
  }, tellStall, 'thornswoodStallDebit', commitPackDebit, newId, admitPackDebit);

  /* Every price owed to a keeper in the world, into their pack, one take for each keeper. */
  function payOwed() {
    if (!packs.ready()) { return; }
    var by = {};
    state.owed.forEach(function (o) {
      var k = String(o.to.profile);
      (by[k] = by[k] || []).push(o);
    });
    Object.keys(by).forEach(function (k) {
      var rows = by[k], to = rows[0].to;
      var online = [];
      try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
      var here = online.some(function (x) { return (Number(x) >>> 0) === to.actor; });
      if (!here || profileOf(to.actor) !== to.profile) { return; }
      var pieces = [];
      rows.forEach(function (o) { pieces = pieces.concat(copy(o.entries)); });
      var r = packs.begin(to.actor, giveCut(pieces), 'owed', {
        ids: rows.map(function (o) { return o.id; }),
        lines: rows.map(function (o) { return o.line; })
      });
      if (r.line) { tellStall(to.profile, r.line); }
    });
  }

  function packTick() {
    packs.settle();
    payOwed();
    sendRent();
    sendTax();
    // Refresh open views periodically without recording new visits.
    var now = Date.now();
    Object.keys(sessions || {}).forEach(function (actor) {
      var id = Number(actor), session = sessions[id];
      if (!session) { return; }
      if (profileOf(id) !== session.profile || !at(id, stalls[session.id]) || now - session.at > SESSION_MS) {
        delete sessions[id];
        push(id, { open: false });
        return;
      }
      if (now - (session.refreshAt || 0) < 3000) { return; }
      session.refreshAt = now;
      show(id, session.profile, session.said || '', true);
    });
  }
  if (g.__thornswoodStallPackTimer) { try { clearInterval(g.__thornswoodStallPackTimer); } catch (e) { slog('the old stall pack timer would not stop:', e); } }
  g.__thornswoodStallPackTimer = setInterval(guard('stallPackTick', packTick), 1000);

  // ------------------------------------------------------------ the panel --

  var VIEW = 'thornswoodStallView';
  try {
    mp.makeProperty(VIEW, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st || st.thornswoodStallAt === v.at) { return; }',
        '    st.thornswoodStallAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    ctx.sp.browser.executeJavaScript("(function(){try{var d=" + body + ";if(window.thornswoodStall&&window.thornswoodStall.setData){window.thornswoodStall.setData(d);}}catch(e){}})();");',
        '  } catch (e) { }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (eProp) { /* made by an earlier load. harmless. */ }

  var sessions = {}, viewAt = 0;
  var SESSION_MS = 10 * 60 * 1000;   // a panel left open this long asks for the stall again

  function push(actorId, view) {
    viewAt = Math.max(Date.now(), viewAt + 1);
    view.at = viewAt;
    // Every item by plugin in what the property keeps (#6245).
    if (Array.isArray(view.pack)) { view.pack = rowsByWord(view.pack); }
    if (Array.isArray(view.found)) { view.found = rowsByWord(view.found); }
    if (Array.isArray(view.lines)) {
      view.lines = view.lines.map(function (l) {
        if (!l || !l.price || !l.price.goods) { return l; }
        var o = JSON.parse(JSON.stringify(l));
        o.price.goods.base = descWord(l.price.goods.base);
        return o;
      });
    }
    try { mp.set(actorId, VIEW, view); } catch (e) { }
  }

  /* May this person end somebody's keeping here: a steward of the stall's hold, or staff, logged. */
  function officer(profileId, stall) {
    var p = prop();
    try { if (p && typeof p.isStewardOf === 'function' && p.isStewardOf(profileId, stall.hold)) { return 'steward'; } } catch (e) { }
    return hook('__thornswoodIsStaff', profileId) ? 'staff' : '';
  }

  function show(actorId, profileId, said, refresh) {
    var s = sessions[actorId];
    if (!s || s.profile !== profileId || profileOf(actorId) !== profileId || !at(actorId, stalls[s.id])) { return; }
    var st = stalls[s.id];
    s.said = said || '';
    var me = partyOf(actorId);
    var view = BOOK.stallView({
      stall: st, state: state, viewer: me, keeperHere: keeperHere(s.id), officer: !!officer(profileId, st), steward: officer(profileId, st) === 'steward',
      now: Date.now(), countOf: function (base) { return entriesOf(actorId).reduce(function (n, e) { return n + (e.baseId === base && !e.worn && !e.wornLeft ? Number(e.count) || 0 : 0); }, 0); },
      seenName: function (who) { var social = g.__thornswoodSocial; return social && profileOf(who.actor) === who.profile ? social.nameSeenBy(actorId, who.actor) : 'Stranger'; },
      pack: BOOK.keeps(state, s.id, me) ? packList(actorId) : [], packGold: goldOf(actorId),
      itemName: itemName, nameOf: nameOfActor, found: s.found || [], said: said || '',
      tax: g.__thornswoodCourts ? g.__thornswoodCourts.rate(st.hold, 'stalls') : 0
    });
    view.refresh = !!refresh;
    push(actorId, view);
  }

  /* Names a goods price can ask for, out of the two name tables /give reads: at most 12. */
  function find(words) {
    var out = [], seen = {};
    var tables = [];
    if (typeof ITEM_NAMES !== 'undefined') { tables.push(ITEM_NAMES); }
    if (typeof ADMIN_ITEMS !== 'undefined') { tables.push(ADMIN_ITEMS); }
    for (var t = 0; t < tables.length && out.length < 12; t++) {
      for (var k in tables[t]) {
        if (out.length >= 12) { break; }
        if (!Object.prototype.hasOwnProperty.call(tables[t], k) || k.indexOf(words) < 0 || seen[k]) { continue; }
        var base = typeof idOf === 'function' ? (Number(idOf(tables[t][k][1])) >>> 0) : 0;
        if (!base || BOOK.isCoin(base)) { continue; }
        seen[k] = true;
        out.push({ base: base, name: String(tables[t][k][0]) });
      }
    }
    return out;
  }

  function priceFor(p) {
    if (p.gold !== undefined) { return { gold: p.gold }; }
    var nm = itemName({ baseId: p.goods.base });
    return { goods: { base: p.goods.base, count: p.goods.count, name: nm.slice(0, 60) } };
  }

  function lay(w, actorId) {
    var id = sessions[actorId].id, me = partyOf(actorId);
    if (!BOOK.keeps(state, id, me)) { throw new Error('This stall is not yours.'); }
    var price = priceFor(w.price);
    // What the pack or the stall would refuse is refused before the pack is touched.
    var probe = layCut(w.base, w.mark, w.count)(entriesOf(actorId));
    if (typeof probe === 'string') { throw new Error(probe); }
    BOOK.lay(copy(state), id, me, probe.taken[0], price);
    // Onto the stall only once the pack is saved without it (#5908): landLay.
    var b = packs.begin(actorId, layCut(w.base, w.mark, w.count), 'lay', { id: id, hold: stalls[id].hold, me: me, price: price });
    if (b.why) { throw new Error(b.why); }
    return b.line || 'It goes on the stall once your pack is saved, in a moment.';
  }

  /*
    A line's count off the stall in the same write as the debit row that
    puts its pieces into a pack (#5908), so nobody else can buy or take what
    is on its way. Answers what begin answered.
  */
  function offTheStall(actorId, id, takeOff, cut, kind, data) {
    var held = state;
    state = copy(state);
    var off = takeOff(state);
    data.line = off.line;
    var b = packs.begin(actorId, cut(off), kind, data);
    if (b.why) { state = held; }
    return b;
  }

  function takeBack(w, actorId) {
    var id = sessions[actorId].id, me = partyOf(actorId);
    var b = offTheStall(actorId, id, function (next) { return BOOK.takeBack(next, id, me, w.line, w.count); },
                        function (off) { return giveCut([off.piece]); },
                        'back', { id: id, hold: stalls[id].hold, keeper: me, count: w.count });
    if (b.why) { throw new Error(b.why); }
    return b.line || 'It goes into your pack once your pack is saved, in a moment.';
  }

  /*
    A sale can complete while the keeper is away. The goods come off the line in the same
    write as the sale's debit row, and the buyer's pack is written once, the
    price out and the goods in (#5908). Once the engine says it was saved
    that way the price is owed to the keeper, in the book, and paid into
    their pack the same way; a pack that was not saved puts the goods back.
  */
  function buy(w, actorId) {
    var id = sessions[actorId].id, me = partyOf(actorId);
    if (BOOK.keeps(state, id, me)) { throw new Error('It is your own stall.'); }
    var probe = BOOK.sell(copy(state), id, w.line, w.count, w.seen);
    var base = probe.cost.gold ? BOOK.GOLD_BASE : probe.cost.goods.base;
    var owed = probe.cost.gold || probe.cost.goods.count;
    var short = probe.cost.gold ? 'You do not carry ' + owed + ' gold.' : 'You do not carry ' + owed + ' ' + probe.cost.goods.name + '.';
    var what = (w.count > 1 ? w.count + ' ' : '') + itemName(probe.piece);
    // The hold's tax comes out of a gold price; goods given for goods are not taxed (Patrick, U14).
    var courts = g.__thornswoodCourts, tax = courts && probe.cost.gold ? Math.floor(owed * courts.rate(stalls[id].hold, 'stalls') / 100) : 0;
    var keeperNote = what + ' sold for ' + (probe.cost.gold ? owed + ' gold.' : owed + ' ' + probe.cost.goods.name + '.') +
      (tax ? ' The hold takes ' + tax + ' gold of tax.' : '');
    var b = offTheStall(actorId, id, function (next) { return BOOK.sell(next, id, w.line, w.count, w.seen); },
                        function (off) { return buyCut(base, owed, off.piece, short); },
                        'buy', { id: id, hold: stalls[id].hold, keeper: probe.keeper, count: w.count, what: what, keeperNote: keeperNote, buyer: me, tax: tax });
    if (b.why) { throw new Error(b.why); }
    return b.line || 'You buy ' + what + '. It goes into your pack once your pack is saved, in a moment.';
  }

  function endBy(actorId, profileId, cmd, explicitId, why) {
    var id = explicitId || sessions[actorId].id, st = stalls[id];
    if(!st)throw new Error('No such stall.');
    var k = BOOK.keeperOf(state, id);
    if (!k) { throw new Error('Nobody keeps this stall.'); }
    // Staff's own pages always send why, so a Steward who is staff too is logged there as staff.
    var as = why && hook('__thornswoodIsStaff', profileId) ? 'staff' : officer(profileId, st);
    if (!as) { throw new Error('Only this hold\'s steward, or staff, can end somebody\'s keeping of a stall.'); }
    var staff = g['__thornswoodStaff'];
    if (as === 'staff') {
      if (!staff || typeof staff.unproven !== 'function' || typeof staff.record !== 'function') {
        throw new Error('The staff log is not loaded on this server, so no staff press is taken. Say so in the dev channel.');
      }
      var unproven = staff.unproven(cmd, profileId);
      if (unproven) { throw new Error(unproven); }
    }
    var whoName = nameOfActor(k.actor) || 'somebody';
    var n = endStall(id, as === 'staff' ? 'staff ended the keeping' : 'the steward ended the keeping');
    if (as === 'staff') {
      staff.record('evict', Number(profileId) || 0, nameOfActor(actorId), k.profile, whoName,
        'the market stall ' + st.place + (why ? '. ' + why : ''), 0, { stall: id, hold: st.hold, as: 'staff' });
    }
    slog('a stall\'s keeping was ended by the', as + ';', n, 'line(s) went to its hold\'s drop box');
    return 'The stall is free. What was on it went to the hold\'s drop box' + (n ? ', for its keeper.' : '.');
  }

  /* The panel's words. Answers a line for the chat, or ''. */
  function command(parts, actorId, profileId, cmd) {
    // From the hold's list on the Steward's Places page in the Esc menu, wherever they stand: its rent, and who has it.
    if (Array.isArray(parts) && (parts[1]==='rentby'||parts[1]==='giveby')) {
      var named=String(parts[2]||''), number=Number(parts[3]);
      if(parts.length!==4 || !Object.prototype.hasOwnProperty.call(stalls,named))return 'No such stall.';
      if(officer(profileId,stalls[named])!=='steward')return 'Only the Steward of its hold can do that.';
      try {
        if(parts[1]==='rentby'){
          if(!/^\d{1,7}$/.test(String(parts[3])))return 'Say a whole amount of gold.';
          change(function (next) { next.rents[named] = number; });
        } else {
          var them=(mp.get(0,'onlinePlayers')||[]).filter(function(a){return profileOf(a)===number;})[0];
          if(!them||!number)return 'Pick somebody near you.';
          // Whoever is given a stall is there with the Steward, as for any other place (#9586).
          if(!g.__thornswoodSocial.together(actorId,them))return nameOfActor(them)+' is not near you. Whoever you give a stall to has to be there with you.';
          change(function (next) { BOOK.claim(next, stalls[named], { actor: them, profile: number }, Date.now(), nameOfActor(actorId)); });
        }
        var redraw=g.__thornswoodCharacter;if(redraw&&redraw.stateOf&&redraw.writeState)redraw.writeState(actorId,redraw.stateOf(actorId),true);
        return parts[1]==='rentby'?stalls[named].place+(number?' pays '+number+' gold a week.':' pays no rent.'):stalls[named].place+' is '+nameOfActor(them)+'\'s now.';
      } catch(e) {return String(e&&e.message||e);}
    }
    // The items come back as the words the view gave them (#6245).
    if (Array.isArray(parts) && parts[1]==='endby') {
      var id=String(parts[2]||'');
      if(!Object.prototype.hasOwnProperty.call(stalls,id))return 'No such stall.';
      try {var result=endBy(actorId,profileId,cmd,id,parts.slice(3).join(' ').trim().slice(0,300));
        var c=g.__thornswoodCharacter;if(c&&c.stateOf&&c.writeState)c.writeState(actorId,c.stateOf(actorId),true);return result;
      } catch(e) {return String(e.message||e);}
    }
    if (Array.isArray(parts)) {
      var verb = String(parts[1] || '').toLowerCase();
      var goodsAt = verb === 'lay' ? 5 : verb === 'price' ? 3 : -1;
      if (goodsAt > 0) {
        parts = parts.slice();
        if (verb === 'lay') { parts[2] = hexOfWord(parts[2]); }
        if (String(parts[goodsAt] || '').toLowerCase() === 'goods') { parts[goodsAt + 1] = hexOfWord(parts[goodsAt + 1]); }
      }
    }
    var w = BOOK.parse(parts);
    if (w.why) { return w.why; }
    if (w.verb === 'close') { sessions[actorId] = null; push(actorId, { open: false }); return ''; }
    if (w.verb === 'open') {
      var st = stalls[w.id];
      if (!st || !at(actorId, st)) { return 'Stand at the stall.'; }
      lapse();
      sessions[actorId] = { id: w.id, profile: profileId, at: Date.now(), found: [] };
      var me = partyOf(actorId);
      if (BOOK.keeps(state, w.id, me)) {
        try { change(function (next) { BOOK.touch(next, w.id, me, Date.now()); }); } catch (eTouch) { }
      }
      if (!BOOK.keeps(state, w.id, me) && BOOK.keeperOf(state, w.id)) {
        var current = state.stalls[w.id];
        if (!(current.activity || []).some(function (a) { return BOOK.same(a.who, me) && Date.now() - a.at < 60000; })) change(function (next) {
          var r = next.stalls[w.id];
          if (r && !(r.activity || []).some(function (a) { return BOOK.same(a.who, me) && Date.now() - a.at < 60000; })) {
            r.activity = (r.activity || []).concat([{ at: Date.now(), who: me, text: 'Visited' }]).slice(-80);
          }
        });
      }
      show(actorId, profileId, '');
      return '';
    }
    var s = sessions[actorId];
    if (!s || s.profile !== profileId || profileOf(actorId) !== profileId || Date.now() - s.at > SESSION_MS || !at(actorId, stalls[s.id])) {
      sessions[actorId] = null;
      push(actorId, { open: false });
      return 'Stand at the stall.';
    }
    s.at = Date.now();
    var said = '';
    try {
      if (w.verb === 'claim') {
        throw new Error('This stall is given by its hold\'s Steward.');
      } else if (w.verb === 'give') {
        if (officer(profileId, stalls[s.id]) !== 'steward') { throw new Error('Only the Steward of this hold can give a stall.'); }
        var resolver = g.__thornswoodStaff;
        var person = resolver && resolver.find ? resolver.find(w.name) : null;
        if (!person || !person.actorId || !person.pid || profileOf(person.actorId) !== person.pid) { throw new Error('No unique character by that name is here.'); }
        if (!g.__thornswoodSocial.together(actorId, person.actorId)) { throw new Error(nameOfActor(person.actorId) + ' is not near you. Whoever you give a stall to has to be there with you.'); }
        change(function (next) { BOOK.claim(next, stalls[s.id], { actor: person.actorId, profile: person.pid }, Date.now(),nameOfActor(actorId)); });
        said = 'The stall was given to ' + nameOfActor(person.actorId) + '.';
      } else if (w.verb === 'rent') {
        if (officer(profileId, stalls[s.id]) !== 'steward') { throw new Error('Only the Steward of this hold can set rent.'); }
        change(function (next) { next.rents[s.id] = w.amount; });
        said = 'Stall rent set to ' + w.amount + ' gold per week.';
      } else if (w.verb === 'payrent') {
        var rec = state.stalls[s.id], meRent = partyOf(actorId), amount = Number(state.rents[s.id]) || 0;
        if (!rec || !BOOK.same(rec.keeper, meRent)) { throw new Error('This stall is not yours.'); }
        if (amount <= 0) { throw new Error('There is no rent on this stall.'); }
        if (rec.due > Date.now()) { throw new Error('Rent is not due yet.'); }
        var rent = packs.begin(actorId, buyCut(BOOK.GOLD_BASE, amount, null, 'You do not carry enough gold.'), 'rent',
          { id: s.id, hold: stalls[s.id].hold, amount: amount, me: meRent, now: Date.now() });
        said = rent.why || rent.line || 'Rent payment is being saved.';
      } else if (w.verb === 'refresh') {
        // Refresh while still present; no inventory mutation.

      } else if (w.verb === 'lay') {
        said = lay(w, actorId);
      } else if (w.verb === 'price') {
        var me2 = partyOf(actorId), price = priceFor(w.price);
        change(function (next) { w.lines.forEach(function (n) { BOOK.setPrice(next, s.id, me2, n, price); }); });
        said = (w.lines.length > 1 ? w.lines.length + ' prices set to ' : 'The price is ') + BOOK.priceWords(BOOK.priceOf(price)) + ' a piece.';
      } else if (w.verb === 'back') {
        said = takeBack(w, actorId);
      } else if (w.verb === 'buy') {
        said = buy(w, actorId);
      } else if (w.verb === 'find') {
        s.found = find(w.words);
        said = s.found.length ? '' : 'Nothing goes by that name.';
      } else if (w.verb === 'letgo') {
        if (!BOOK.keeps(state, s.id, partyOf(actorId))) { throw new Error('This stall is not yours.'); }
        var n = endStall(s.id, 'its keeper let it go');
        said = 'You let the stall go.' + (n ? ' What was on it is in the hold\'s drop box, for you.' : '');
      } else if (w.verb === 'end') {
        said = endBy(actorId, profileId, cmd);
      }
    } catch (e) { said = String((e && e.message) || e); }
    show(actorId, profileId, said);
    return '';
  }

  g.__thornswoodStalls = {
    command: command,
    counts: function () { return BOOK.countsOf(state); },
    table: function () { return copy(stalls); },
    keeperHere: keeperHere,
    salesOf:function(actorId){
      return BOOK.salesOf(state,partyOf(actorId));
    },
    ownerClaims:function(actorId,pid){
      return Object.keys(stalls).map(function(id){
        var k=BOOK.keeperOf(state,id), row=state.stalls[id],st=stalls[id];
        if(!k||k.actor!==actorId||k.profile!==pid)return null;
        var W=g.__thornswoodProperty;
        return {id:id,hold:st.hold,name:st.place,where:W&&W.HOLD_TOWN&&W.HOLD_TOWN[st.hold]||'',since:row.since,lapses:row.last+BOOK.LAPSE_DAYS*86400000,
          at:W&&W.spotOf?W.spotOf(st.world,st.pos,st.place):null,mine:true,stall:true,givenBy:row.givenBy||'',rent:Number(state.rents[id])||0,due:row.due};
      }).filter(Boolean);
    },
    /* Every stall of one hold, for its Steward's Places page. */
    ofHold: function(hold) {
      return Object.keys(stalls).filter(function(id){return stalls[id].hold===hold;}).map(function(id){
        var k=BOOK.keeperOf(state,id),row=state.stalls[id];
        return {id:id,place:stalls[id].place,by:k?nameOfActor(k.actor)||'Unknown':null,profile:k?k.profile:0,rent:Number(state.rents[id])||0,due:k&&row?Number(row.due)||0:0};
      });
    },
    claimsView: function(pid) {
      var check=g.__thornswoodIsStaff;
      if(!hook('__thornswoodIsStaff',pid))return [];
      return Object.keys(stalls).map(function(id){
        var k=BOOK.keeperOf(state,id),st=stalls[id],row=state.stalls[id];
        return k?{id:id,hold:st.hold,place:st.place,profile:k.profile,name:nameOfActor(k.actor)||'Unknown',
          givenBy:row.givenBy||'',rent:Number(state.rents[id])||0,due:Number(row.due)||0,at:{cell:st.world,pos:st.pos}}:null;
      }).filter(Boolean);
    }
  };
})();
// ==== end thornswood market stalls ====

