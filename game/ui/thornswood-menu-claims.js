'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Claims: the homes, farm, storage and stalls held, the keys carried, and
  the picked one with its rent, its upkeep and who may sleep there.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var DAY = 86400000, picked = '';
  function list(v) { return Array.isArray(v) ? v : []; }
  function keyOf(r) { return [r.b, r.s, r.farm ? 'farm' : '', r.name].join('|'); }
  function gold(n) { return K.number(n) + ' gold'; }
  function what(r) { return r.stall ? 'Stall' : r.farm ? 'Farm' : r.storage ? 'Storage' : K.cap(r.what || 'home'); }
  function lapses(r, words) {
    if (!r.lapses) return '';
    var left = r.lapses - Date.now(), days = Math.floor(left / DAY);
    var text = days >= 1 ? days + (days === 1 ? ' day' : ' days') : K.lasts(left);
    return el('span', left < 2 * DAY ? 'bad' : '', (words || '') + text);
  }
  function upkeep(r) {
    var u = r.upkeep;
    if (!u) return '';
    if (u.mending) return 'Mending now';
    if (u.missed) return el('span', 'bad', 'Missed');
    return (u.asks ? 'Due in ' : 'Kept up for ') + K.lasts(u.hours * 3600000);
  }
  /* A week's upkeep, paid inside the place: firewood, or a minute's work. */
  function keepUp(r) {
    var u = r.upkeep;
    if (!u || !(u.asks || u.missed) || u.mending) return [];
    return [K.press('Keep up, ' + u.wood + ' firewood', function () { K.net('/upkeep wood ' + r.b); }, 'primary'), K.press('Mend', function () { K.net('/upkeep mend ' + r.b); })];
  }
  function giveUp(r) {
    var line = r.farm ? '/giveup farm' : r.storage ? '/giveup storage ' + r.s : r.b ? '/giveup property ' + r.b : '';
    return line ? K.press('Give it up', function () { K.ask('Give up ' + r.name + '?', 'Anybody can claim it after.', 'Give it up', function () { K.net(line); }); }, 'bad') : null;
  }
  function sheet(r) {
    var rent = r.rent, sleep = list(r.sleep).map(function (g) {
      return K.line(g.name, K.press('Stop', function () { K.net('/sleephere stop ' + Number(g.pid) + ' ' + r.b); }));
    });
    var owed = rent && typeof rent === 'object' ? rent.owed : 0;
    return K.sheet(r.name, r.where, [K.pairs([
      r.since ? ['Held since', K.day(r.since)] : null,
      r.lapses ? ['Lapses', lapses(r, 'In ')] : null,
      r.b ? ['Door', r.locked ? 'Locked' : 'Unlocked'] : null,
      r.stall ? ['Given by', r.givenBy || 'The Steward'] : null,
      rent ? ['Rent', typeof rent === 'object' ? gold(rent.amount) + ' every ' + rent.every + ' days' : gold(rent) + ' a week'] : null,
      owed ? ['Owed now', el('span', 'bad', gold(owed))] : null,
      r.before ? ['Owed from before', el('span', 'bad', gold(r.before))] : null,
      (r.due || rent && rent.due) ? ['Rent due', K.left(r.due || rent.due, 'Now')] : null,
      r.tax ? ['Tax', gold(r.tax) + ' a week to the hold'] : null,
      r.upkeep ? ['Upkeep', upkeep(r)] : null,
      r.crops ? ['Farm', r.crops] : null,
      r.b ? ['May sleep here', sleep.length ? sleep : 'Nobody else'] : null
    ]), K.line(keepUp(r), r.at ? K.press('Show on map', function () { K.showOnMap(r.at); }) : null, giveUp(r))]);
  }
  function view() {
    var all = list(S.character.property), mine = all.filter(function (r) { return r.mine; });
    var keys = all.filter(function (r) { return r.keyed || r.master; }), owed = all.filter(function (r) { return !r.mine && r.owes; });
    var taxed = all.filter(function (r) { return r.taxOwed; });
    var on = mine.filter(function (r) { return keyOf(r) === picked; })[0] || mine[0];
    K.show(K.beside({wide: 1.4, parts: [
      K.heading('Yours'), mine.length ? K.table(['Place', 'What', 'Where', 'Lapses'], mine.map(function (r) {
        return {on: r === on, pick: function () { picked = keyOf(r); K.draw(true); }, cells: [r.name, what(r), r.where, lapses(r)]};
      })) : K.none('None'),
      K.heading('Keys'), keys.length ? K.table(['Key', 'Opens', 'From'], keys.map(function (r) {
        return [r.master ? 'Master key' : r.name + ' key', r.name, r.mine ? 'Yours' : r.by || 'Nobody now'];
      })) : K.none('None'),
      owed.length ? [K.heading('Rent you still owe'), K.table(['Place', 'Owed', 'Held by'], owed.map(function (r) { return [r.name, el('span', 'bad', gold(r.owes)), r.by || 'Nobody']; }))] : null,
      taxed.length ? [K.heading('Tax you owe'), K.table(['Hold', 'Owed', 'Pay it at'], taxed.map(function (r) { return [r.where, el('span', 'bad', gold(r.taxOwed)), 'Its drop box']; }))] : null
    ]}, on ? sheet(on) : []));
  }
  K.page({
    name: 'claims', views: {'from:claims': view},
    drawnFrom: function (t) { return t.source === 'claims' ? {data: S.character.property} : null; }
  });
})();
