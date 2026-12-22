// ==== thornswood staff gifts ====
/*
  A GIFT OVER THE LIMIT NEEDS A COUNCIL YES. Patrick, 21 Dec 2026: an item
  staff give that is worth more than 1,000 gold waits until somebody on the
  Council says yes. Worth is Skyrim's own gold value of the item, times how
  many. It is a measure for this and nothing else: nobody is shown it as a
  price, and no trader reads it.

  Every way staff give somebody an item asks here first (hold): Give back on
  the Esc menu, /give at a person, and Give on the site's Live page. A gift
  under the limit, or from somebody on the Council, goes through at once. The
  rest are written down here with who asked and why, and wait on Staff,
  People, Give back. A yes hands the item over and puts both names in the
  staff log; a no lets it go. The limit is changed on that page too.

  An item whose worth cannot be read waits as well: nothing says it is under.

  private/staff-gifts.json keeps the limit and what is waiting, so a restart
  loses neither.
*/
(function () {
  'use strict';
  var g = globalThis, LIMIT = 1000, LIMIT_MOST = 10000000, WHY_MOST = 200;
  // Where each kind of item keeps its gold value: the field, and how far into it.
  var VALUE_AT = { ALCH: ['ENIT', 0], AMMO: ['DATA', 12], ARMO: ['DATA', 0], BOOK: ['DATA', 8], INGR: ['DATA', 0], KEYM: ['DATA', 0],
                   LIGH: ['DATA', 40], MISC: ['DATA', 0], SCRL: ['DATA', 0], SLGM: ['DATA', 0], WEAP: ['DATA', 0] };
  var doc = { version: 1, limit: LIMIT, next: 1, asks: [] }, error = '';

  function glog() { log.apply(null, ['staff gifts:'].concat(Array.prototype.slice.call(arguments))); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function tell(pid, line) { if (g.__thornswoodToProfile && pid) { g.__thornswoodToProfile(pid, line); } }
  function file() { return require('path').join((mp.getServerSettings() || {}).privDir || 'private', 'staff-gifts.json'); }
  function whole(n, least, most) { return Number.isSafeInteger(n) && n >= least && n <= most; }
  function validAsk(a) {
    return !!a && typeof a === 'object' && whole(a.id, 1, Number.MAX_SAFE_INTEGER) && whole(a.at, 1, Number.MAX_SAFE_INTEGER) &&
      whole(a.by, 0, Number.MAX_SAFE_INTEGER) && whole(a.pid, 1, Number.MAX_SAFE_INTEGER) && whole(a.count, 1, 100000) &&
      ['byName', 'account', 'name', 'item', 'desc', 'why'].every(function (k) { return typeof a[k] === 'string'; }) &&
      (a.value === null || whole(a.value, 0, Number.MAX_SAFE_INTEGER)) && typeof a.back === 'boolean';
  }
  function valid(d) {
    return !!d && d.version === 1 && whole(d.limit, 0, LIMIT_MOST) && whole(d.next, 1, Number.MAX_SAFE_INTEGER) &&
      Array.isArray(d.asks) && d.asks.every(validAsk);
  }
  try {
    var saved = JSON.parse(require('fs').readFileSync(file(), 'utf8'));
    if (!valid(saved)) { throw new Error('the file has the wrong shape'); }
    doc = saved;
  } catch (e) {
    if (e.code !== 'ENOENT') { error = 'The gifts waiting on the Council could not be read. The server log says why.'; glog(error, e); }
  }
  function save(next) {
    if (error) { return false; }
    try { mp.writeFileWhole(file(), JSON.stringify(next)); } catch (e) { glog('could not write', file() + ':', e); return false; }
    doc = next;
    return true;
  }
  function copy() { return JSON.parse(JSON.stringify(doc)); }

  function council(pid) { var p = g.__thornswoodStaffPermissions; return !!(p && p.council(pid)); }
  function councilAccount(account) { var p = g.__thornswoodStaffPermissions; return !!(account && p && p.accountCouncil && p.accountCouncil(account)); }
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  function actorOf(pid) {
    return online().filter(function (a) { return Number(mp.get(a, 'profileId')) === pid; })[0] || 0;
  }

  /* Skyrim's gold value of one, or null when the record does not say. */
  function worth(desc) {
    var id = idOf(desc), found = id ? mp.lookupEspmRecordById(id) : null, rec = found && found.record;
    var at = rec && own(VALUE_AT, String(rec.type)) ? VALUE_AT[String(rec.type)] : null;
    var field = at && (rec.fields || []).filter(function (f) { return f && String(f.type) === at[0]; })[0];
    var bytes = field && field.data;
    if (!bytes || bytes.length < at[1] + 4) { return null; }
    return (Number(bytes[at[1]]) | Number(bytes[at[1] + 1]) << 8 | Number(bytes[at[1] + 2]) << 16 | Number(bytes[at[1] + 3]) << 24) >>> 0;
  }

  /*
    Asked before staff hand anything over. '' when it goes through now, or the
    sentence for whoever asked: it waits, or it could not be written down.
  */
  function hold(ask) {
    var one = worth(ask.desc), value = one === null ? null : one * ask.count;
    if (value !== null && value <= doc.limit) { return ''; }
    if (council(ask.by) || councilAccount(ask.account)) { return ''; }
    var next = copy(), row = { id: next.next, at: Date.now(), by: Number(ask.by) || 0, byName: String(ask.byName || 'staff'), account: String(ask.account || ''),
                               pid: ask.pid, name: String(ask.name), item: String(ask.item), desc: String(ask.desc), count: ask.count,
                               why: String(ask.why || '').slice(0, WHY_MOST), value: value, back: !!ask.back };
    next.next++;
    next.asks.push(row);
    if (!save(next)) { return (error || 'The gift could not be written down for the Council.') + ' Nothing was given.'; }
    online().forEach(function (a) {
      var pid = Number(mp.get(a, 'profileId')) || 0;
      if (council(pid)) { tell(pid, row.byName + ' asks for a Council yes: ' + row.count + ' ' + row.item + ' for ' + row.name + '. Staff, People, Give back.'); }
    });
    glog(row.byName, 'asked for', row.count, row.item, 'for profile', row.pid + ', worth', String(value));
    return row.count + ' ' + row.item + (value === null ? ' has no worth the server can read' : ' is over the limit of ' + doc.limit + ' gold') +
      ', so it waits for a yes from the Council. Nothing was given yet.';
  }

  /* The Council's yes or no. */
  function answer(pid, me, id, yes) {
    var st = g.__thornswoodStaff, row = doc.asks.filter(function (a) { return a.id === id; })[0];
    if (!council(pid)) { return { ok: false, said: 'Only the Council answers this.' }; }
    if (!st || !st.record) { return { ok: false, said: 'The staff log is not running, so nothing changed.' }; }
    if (!row) { return { ok: false, said: 'That one is answered already.' }; }
    if (yes && (row.pid === pid || st.samePerson(pid, row.pid))) { return { ok: false, said: 'It is for you, so somebody else on the Council says yes.' }; }
    var them = yes ? actorOf(row.pid) : 0;
    if (yes && !them) { return { ok: false, said: row.name + ' is not in the world. Say yes when they are.' }; }
    var before = doc, next = copy();
    next.asks = next.asks.filter(function (a) { return a.id !== id; });
    if (!save(next)) { return { ok: false, said: 'The answer could not be written, so nothing changed.' }; }
    var what = row.count + ' ' + row.item;
    if (!yes) {
      st.record('refuse gift', pid, me, row.pid, row.name, what + ', asked by ' + row.byName, 0, { item: row.desc, count: row.count });
      tell(row.by, 'The Council said no to ' + what + ' for ' + row.name + '.');
      return { ok: true, said: 'Nothing was given.' };
    }
    if (!addItem(them, row.desc, row.count)) {
      if (!save(before)) { glog('gift', id, 'was not handed over and could not be put back on the list'); }
      return { ok: false, said: row.item + ' could not be put in their pack, so nothing was given.' };
    }
    st.record(row.back ? 'craftgive' : 'give', pid, me, row.pid, row.name, what + (row.why ? ': ' + row.why : '') + ' (asked by ' + row.byName + ')', 0,
              { item: row.desc, count: row.count, askedBy: row.by });
    tell(row.pid, (row.back ? 'Staff gave you back ' : 'Staff gave you ') + what + '.' + (row.why ? ' Reason: ' + row.why : ''));
    if (row.by !== pid) { tell(row.by, 'The Council said yes: ' + row.name + ' has ' + what + '.'); }
    return { ok: true, said: row.name + ' has ' + what + '.' };
  }
  function setLimit(pid, me, n) {
    var st = g.__thornswoodStaff, was = doc.limit, next = copy();
    if (!whole(n, 0, LIMIT_MOST)) { return { ok: false, said: 'The limit is a whole number of gold.' }; }
    if (!council(pid) || !st || !st.record) { return { ok: false, said: 'Only the Council changes the limit.' }; }
    next.limit = n;
    if (!save(next)) { return { ok: false, said: 'The limit could not be written, so nothing changed.' }; }
    st.record('settings', pid, me, 0, '', 'a gift needs a Council yes over ' + n + ' gold, was ' + was, 0);
    return { ok: true, said: 'A gift over ' + n + ' gold needs a Council yes.' };
  }
  if (typeof g.__thornswoodRelease === 'function') {
    g.__thornswoodRelease('staff gifts', function (who) {
      if (error) { return { saved: false, counts: {} }; }
      var next = copy(), had = next.asks.length;
      next.asks = next.asks.filter(function (a) { return !who.profile(a.pid); });
      next.asks.forEach(function (a) { if (who.profile(a.by)) { a.by = 0; } });
      return { saved: JSON.stringify(next) === JSON.stringify(doc) || save(next), counts: { gifts: had - next.asks.length } };
    });
  }
  g.__thornswoodStaffGifts = { hold: hold, answer: answer, setLimit: setLimit, worth: worth,
    view: function () {
      return { limit: doc.limit, error: error, asks: doc.asks.map(function (a) { return { id: a.id, at: a.at, by: a.byName, pid: a.pid, name: a.name, item: a.item, count: a.count, why: a.why, here: !!actorOf(a.pid) }; }) };
    } };
})();
// ==== end thornswood staff gifts ====

