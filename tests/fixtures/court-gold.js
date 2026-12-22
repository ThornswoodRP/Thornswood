'use strict';
/*
  The property block's own way of putting gold to a court ("A COURT'S GOLD" in
  game/gamemode/property.ts), for a harness that runs pieces of that block:

    pieces(prop)   the source of courtBook, courtOf and courtCredit, out of the
                   gamemode's text or the property block's. courtBook starts
                   from reg.courtBook, for a harness that restarts
    held(book)     what each court was given, { whiterun: 10 }, a hold given
                   nothing left out
*/
function cut(prop, start, end) {
  const a = prop.indexOf(start);
  if (a < 0) { throw new Error('the property block has no "' + start.trim() + '"'); }
  return prop.slice(a, prop.indexOf(end, a + start.length) + end.length);
}
function pieces(prop) {
  return ['var courtBook = typeof reg === "object" && reg && reg.courtBook ? JSON.parse(JSON.stringify(reg.courtBook)) : { holds: {}, clocks: {}, receipts: {} };',
    cut(prop, '  var COURT_ROWS = ', '\n'), cut(prop, '  var DAY_MS = ', '\n'),
    cut(prop, '  function courtOf(hold) {', '\n  }\n'), cut(prop, '  function courtCredit(hold, amount, kind, what) {', '\n  }\n')].join('\n');
}
function held(book) {
  const out = {};
  Object.keys((book && book.holds) || {}).forEach(function (h) { if (book.holds[h].total) { out[h] = book.holds[h].total; } });
  return out;
}
module.exports = { pieces: pieces, held: held };
