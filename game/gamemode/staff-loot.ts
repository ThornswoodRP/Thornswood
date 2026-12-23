// ==== thornswood staff loot page ====
/*
  THEMES AND LOOT, UNDER STAFF, WORLD: what a dungeon's urns, chests and end
  chest hold at each tier, which goods a kind of place gives, and which kind
  each place is. An admin sets them and the next chest that is opened pays by
  them. dungeon-loot.ts keeps the numbers, checks them and writes them;
  staff-people.ts carries this page like the others and puts each change in
  the staff log.

  What an end chest holds for certain (its piece of gear, and a tome or a
  burial piece) is a rule and not a number, so the page says it and does not
  change it. The themes and loot tiers of the dungeons staff build themselves
  are on World, Dungeons.
*/
(function () {
  'use strict';
  var g = globalThis, ROWS_MOST = 250;
  var PILES = [['urn', 'an urn'], ['chest', 'a chest'], ['end', 'the end chest']];
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function no(why) { return { ok: false, said: why }; }
  function loot() { return g.__thornswoodDungeonLoot; }
  function placeName(cell) {
    var f = g.__thornswoodPlaceName;
    return (typeof f === 'function' && String(f(cell) || '')) || 'a place with no name';
  }

  /* What the page shows. pick: {view, theme, find}. Places are sent for the theme that is open, or for what is searched. */
  function data(pick) {
    var l = loot(), now = l && l.tuning ? l.tuning() : null;
    if (!now) { return { error: 'The dungeon loot is not running on this server.' }; }
    var wrong = now.wrong ? { error: 'What was set before could not be read, so nothing here can be changed. The server log says why.' } : {};
    if (pick.view !== 'themes') { return Object.assign({ tiers: now.tiers }, wrong); }
    var count = {}, theme = String(pick.theme || ''), find = String(pick.find || '').toLowerCase().trim();
    now.rooms.forEach(function (r) { count[r.theme] = (count[r.theme] || 0) + 1; });
    var rooms = !theme && !find ? [] : now.rooms.filter(function (r) { return !theme || r.theme === theme; })
      .map(function (r) { return { cell: r.cell, tier: r.tier, theme: r.theme, name: placeName(r.cell) }; })
      .filter(function (r) { return !find || r.name.toLowerCase().indexOf(find) >= 0; })
      .sort(function (a, b) { return a.name.localeCompare(b.name) || (a.cell < b.cell ? -1 : 1); });
    return Object.assign({ themes: now.themes.map(function (t) { return Object.assign({ places: count[t.key] || 0 }, t); }),
      goods: now.goods, common: now.common, rooms: rooms.slice(0, ROWS_MOST), more: Math.max(0, rooms.length - ROWS_MOST) }, wrong);
  }

  function themeIn(key) { return loot().tuning().themes.filter(function (t) { return t.key === key; })[0] || null; }
  /* A theme as it is kept, begun from what it is now. */
  function kept(doc, t) { return own(doc.themes, t.key) ? doc.themes[t.key] : (doc.themes[t.key] = { name: t.name, goods: t.goods.slice() }); }
  function tune(change, said, note) {
    var why = loot().tune(change);
    return why ? no(why) : { ok: true, said: said, note: typeof note === 'function' ? note() : note };
  }
  function span(v) { return v[0] === v[1] ? String(v[0]) : v.join(' to '); }
  function tierSaid(row) {
    return PILES.map(function (p) { return p[1] + ' ' + span(row[p[0]].gold) + ' gold and ' + span(row[p[0]].items) + ' things'; }).join(', ') + ', tome ' + Math.round(row.tome * 1000) / 10 + '%, rare ' + Math.round(row.rare * 1000) / 10 + '%';
  }

  var ACTS = {
    // {tier, urn: {gold: [low, high], items: [low, high]}, chest, end, tome, rare}, the chances in percent
    tier: function (a) {
      var t = String(a.tier), row = { tome: Number(a.tome) / 100, rare: Number(a.rare) / 100 };
      if (!own(loot().tuning().tiers, t)) { return no('There is no such tier.'); }
      PILES.forEach(function (p) { row[p[0]] = { gold: (a[p[0]] || {}).gold, items: (a[p[0]] || {}).items }; });
      return tune(function (doc) { doc.tiers[t] = row; }, 'Tier ' + t + ' is saved. The next chest that is opened pays it.', function () { return 'dungeon loot tier ' + t + ': ' + tierSaid(row); });
    },
    tierstart: function (a) {
      var t = String(a.tier);
      if (!own(loot().tuning().tiers, t)) { return no('There is no such tier.'); }
      return tune(function (doc) { delete doc.tiers[t]; }, 'Tier ' + t + ' is back to its first numbers.', 'dungeon loot tier ' + t + ' back to its first numbers');
    },
    good: function (a) {
      var t = themeIn(String(a.theme)), row = loot().tuning().goods.filter(function (r) { return r.desc === a.desc; })[0];
      if (!t || !row) { return no('There is no such theme or thing.'); }
      return tune(function (doc) {
        var k = kept(doc, t);
        k.goods = k.goods.filter(function (d) { return d !== row.desc; }).concat(a.on ? [row.desc] : []);
      }, t.name + (a.on ? ' gives ' : ' no longer gives ') + row.name + '.', 'loot theme ' + t.name + (a.on ? ' gives ' : ' no longer gives ') + row.name);
    },
    themenew: function (a) {
      var name = String(a.name || '').replace(/\s+/g, ' ').trim(), key = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40), now = loot().tuning().themes;
      if (!key || name.length > 40) { return no('A theme\'s name is 1 to 40 characters, with a letter or a number in it.'); }
      if (now.some(function (t) { return t.key === key || t.name.toLowerCase() === name.toLowerCase(); })) { return no('There is a theme called that.'); }
      return tune(function (doc) { doc.themes[key] = { name: name, goods: [] }; }, name + ' is added. Pick what it gives, then put places in it.', 'new loot theme ' + name);
    },
    themegone: function (a) {
      var t = themeIn(String(a.theme));
      if (!t) { return no('There is no such theme.'); }
      if (!t.added && !t.changed) { return no(t.name + ' is as it began.'); }
      if (t.added && loot().tuning().rooms.some(function (r) { return r.theme === t.key; })) { return no('Put its places in another theme first.'); }
      return tune(function (doc) { delete doc.themes[t.key]; }, t.added ? t.name + ' is gone.' : t.name + ' gives what it gave at first.', 'loot theme ' + t.name + (t.added ? ' removed' : ' back to its first goods'));
    },
    place: function (a) {
      var t = themeIn(String(a.theme)), cell = String(a.cell || '').toLowerCase();
      if (!t || !loot().tuning().rooms.some(function (r) { return r.cell === cell; })) { return no('There is no such theme or place.'); }
      return tune(function (doc) { doc.places[cell] = t.key; }, placeName(cell) + ' is ' + t.name + ' now.', placeName(cell) + ' (' + cell + ') has the loot theme ' + t.name);
    }
  };
  function act(what, a) { return loot() && loot().tune && own(ACTS, what) ? ACTS[what](a) : no('The dungeon loot is not running on this server.'); }

  g.__thornswoodStaffLoot = { data: data, act: act };
})();
// ==== end thornswood staff loot page ====
