'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Claims: every property, farm, storage chest and market stall
  somebody holds, and what staff change about one; and, under Lost, what people
  had in a city that fell and what a character dead for good left, for staff to
  give back (#10494). The rent is on Doors and
  rent. A stall is a Steward's to give, and its claim ends here.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, DAY = 86400000, SOON = 2 * DAY;
  var KINDS = [['property', 'Property'], ['farms', 'Farms'], ['storage', 'Storage'], ['stalls', 'Stalls'], ['lost', 'Lost']];

  function nobody(name) { return name || el('span', 'faint', 'nobody'); }
  function soon(r) { return r.lapses && r.lapses - Date.now() < SOON; }
  function lapses(r, word) { return r.lapses ? el('span', soon(r) ? 'bad' : '', word + K.lasts(r.lapses - Date.now())) : el('span', 'faint', 'never'); }
  function minutes(n) { return n ? 'in ' + K.lasts(n * 60000) : el('span', 'ok', 'ripe'); }

  function go(me, kind, id, name, map) {
    return K.under('Go', [K.press('TP to it', function () { me.send('go', {kind: kind, id: id, name: name}); }),
      map && K.press('Show on map', function () { me.send('map', {kind: kind, id: id, name: name}); })]);
  }
  /* A button that opens a small line under the buttons: a new name, somebody to give it to, days to add. */
  function asks(me, d, kind, id, was) {
    var key = me.at.ask;
    if (!key) return null;
    var done = function (what, fields) { me.at.ask = ''; me.send(what, fields); }, cancel = K.press('Back', function () { me.set({ask: ''}); });
    if (key === 'rename') {
      if (me.typed.to === undefined) me.typed.to = was;
      return K.line(me.field('to', 'New name', 190), K.press('Rename', function () { done('rename', {kind: kind, id: id, to: me.typed.to}); }, 'primary'), cancel);
    }
    if (key === 'days') {
      if (me.typed.n === undefined) me.typed.n = '14';
      return K.line(me.field('n', 'Days', 60), el('span', 'dim', 'days'), K.press('Add', function () {
        var n = Number(me.typed.n);
        if (!Number.isInteger(n) || n < 1 || n > 365) { me.no('Days are a whole number from 1 to 365.'); return; }
        done('days', {id: id, n: n});
      }, 'primary'), cancel);
    }
    return d.people.length ? K.line(me.choice('person', 'Assign to', d.people.map(function (p) { return [String(p.pid), p.name + ' (' + p.pid + ')']; })), K.press('Assign', function () {
      done('assign', {kind: kind, id: id, to: Number(me.at.person || d.people[0].pid)});
    }, 'primary'), cancel) : K.line(K.none('Nobody is in the world to give it to'), cancel);
  }
  function opens(me, key, words) { return K.press(words, function () { me.typed = {}; me.set({ask: me.at.ask === key ? '' : key}); }, me.at.ask === key ? 'on' : ''); }
  function unclaim(me, kind, id, name, holder) {
    return K.under('Remove', [K.press('Unclaim', function () { me.why('End ' + holder + '\u2019s claim on ' + name, 'unclaim', {kind: kind, id: id}); }, 'bad')]);
  }
  function inside(list) {
    return list.length ? K.table(['Item', {end: true, words: 'How many'}], list.map(function (x) { return [x.name, K.number(x.count)]; })) : K.none('Empty');
  }

  function property(r, d, me) {
    var more = d.more && d.more.id === r.id ? d.more : null, f = more && more.furniture;
    if (f && me.typed.cap === undefined) me.typed.cap = String(f.cap);
    return K.sheet(r.name, r.where, [
      K.pairs([
        ['Holder', nobody(r.by)], ['Claimed', K.day(r.at) + (r.seen - r.at > DAY ? ', renewed ' + K.day(r.seen) : '')], ['Lapses', lapses(r, 'in ')],
        r.granted ? ['Given by', r.granted] : null, ['Locks', r.locked ? 'locked' : 'open'],
        ['Keys', more ? more.keys.length ? more.keys.join(', ') : el('span', 'faint', 'nobody in the world') : ''],
        more && more.plots ? ['Farm', more.plots + (more.plots === 1 ? ' plot' : ' plots')] : null,
        f ? ['Furniture', [f.here + ' of ', me.field('cap', 'Most furniture', 56), ' pieces ', K.press('Save', function () {
          var n = Number(me.typed.cap);
          if (!Number.isSafeInteger(n) || n < 0) { me.no('Furniture is a whole number of pieces.'); return; }
          K.officeSay('/furniture cap ' + n + ' ' + r.id);
        })]] : null
      ]),
      go(me, 'property', r.id, r.name, true),
      K.under('Change', [opens(me, 'rename', 'Rename'), opens(me, 'assign', 'Assign to\u2026'), r.lapses ? opens(me, 'days', 'Add days') : null,
        K.twice('Change the locks', 'Press again: no key fits after', function () { me.send('locks', {id: r.id}); }),
        K.press('Open its chests', function () { me.look({look: true}); })]),
      asks(me, d, 'property', r.id, r.name),
      unclaim(me, 'property', r.id, r.name, r.by),
      more && more.looked ? more.chests === null ? K.none('Its chests cannot be read: no door stands inside it.')
        : more.chests.length ? more.chests.map(function (c) { return [K.heading(c.name), inside(c.items)]; }) : K.none('No chests in it') : null
    ]);
  }
  function plot(x, d, me) {
    var f = x.farm, s = x.sown, name = f.label || f.name + '\u2019s farm';
    return K.sheet(s ? 'Plot ' + x.n : name, s ? name : '', [
      K.pairs([['Holder', f.name], ['Lapses', lapses(f, 'in ')], ['Plots', String(f.plots)], s ? ['Sown', [s.crop, s.by && s.by !== f.name ? ' by ' + s.by : '', ', ' + K.day(s.at)]] : null, s ? ['Ripe', minutes(s.left)] : null]),
      go(me, 'farms', f.pid, name),
      K.under('Change', [opens(me, 'rename', 'Rename'), opens(me, 'assign', 'Assign to\u2026'),
        s && s.left ? K.press('Ripen now', function () { me.send('ripen', {id: f.pid, plot: s.id}); }) : null,
        s ? K.twice('Clear it', 'Press again: what is sown is lost', function () { me.send('clear', {id: f.pid, plot: s.id}); }) : null]),
      asks(me, d, 'farms', f.pid, f.label || ''),
      unclaim(me, 'farms', f.pid, name, f.name)
    ]);
  }
  function chest(r, d, me) {
    var more = d.more && d.more.id === r.id ? d.more : null;
    return K.sheet(r.name, r.where, [
      K.pairs([['Holder', r.by], ['Items', r.items < 0 ? el('span', 'faint', 'not read') : K.number(r.items)], ['Last opened', K.day(r.seen)]]),
      go(me, 'storage', r.id, r.name),
      K.under('Look', [K.press('Look inside', function () { me.look({look: true}); })]),
      K.under('Change', [opens(me, 'rename', 'Rename'), opens(me, 'assign', 'Assign to\u2026')]),
      asks(me, d, 'storage', r.id, r.name),
      unclaim(me, 'storage', r.id, r.name, r.by),
      more && more.looked ? inside(more.items) : null
    ]);
  }
  function stall(r, d, me) {
    return K.sheet(r.place, K.holdName(r.hold), [
      K.pairs([['Keeper', [r.name, el('span', 'dim', ' ' + r.profile)]], ['Given by', r.givenBy || el('span', 'faint', 'nobody')],
        ['Rent', r.rent ? r.rent + ' gold every 7 days, set by the Steward' : el('span', 'faint', 'none')]]),
      go(me, 'stalls', r.id, r.place),
      K.under('Remove', [K.press('End the claim', function () {
        K.reasonAction('End ' + r.name + '\u2019s claim on ' + r.place, function (why) { K.officeSay('/stall endby ' + r.id + ' ' + why); });
      }, 'bad')])
    ]);
  }

  /* What a fallen city took from somebody: a home, its storage or a farm. */
  function lost(r, d, me) {
    var more = d.more && d.more.id === r.id ? d.more : null;
    function back(b) { return b ? K.day(b.at) + ' by ' + b.name : el('span', 'faint', 'not yet'); }
    return K.sheet(r.name, r.died ? 'Left by the dead' : 'Lost when ' + r.from + ' fell', [
      K.pairs([['Whose', [r.by, el('span', 'dim', ' ' + r.pid)]], ['Lost', K.day(r.at)], ['Things', K.number(r.things)],
        r.unread ? ['Not read', el('span', 'bad', 'a chest there could not be read, and is as it was')] : null,
        r.things && !r.died ? ['Things given back', back(r.given)] : null, r.kind === 'pack' ? null : ['Place given back', back(r.returned)]]),
      r.died ? K.none(r.kind === 'pack' ? 'It lies where they fell' : 'An admin\u2019s /unpk gives it back while nobody else holds it') : null,
      K.under('Give back', [r.things && !r.given && !r.died ? K.twice('The things', 'Press again: all of it goes to their pack', function () { me.send('givelost', {id: r.id}); }, 'primary') : null,
        r.kind !== 'pack' && !r.returned && !r.died ? K.twice('The place', 'Press again: it is theirs again', function () { me.send('returnlost', {id: r.id}); }) : null]),
      more ? more.chests.length ? more.chests.map(function (c) { return [K.heading(c.name), inside(c.items)]; }) : K.none('Nothing was in it') : null
    ]);
  }

  /* What each kind's table says, the words its search reads, and its card. */
  var SHOW = {
    property: {find: 'Find a place or holder', heads: ['Place', 'Hold', 'Holder', 'Claimed', 'Lapses in'], none: 'Nothing is claimed', card: property,
      words: function (r) { return [r.name, r.where, r.by, '#' + r.pid]; },
      cells: function (r) { return [r.name, K.holdName(r.hold), r.by, K.day(r.at), lapses(r, '')]; }},
    farms: {find: 'Find a farm or holder', heads: ['Plot', 'Farm', 'Holder', 'Sown', 'Ripe'], none: 'No farm is claimed', card: plot,
      words: function (x) { return [x.farm.label, x.farm.name, '#' + x.farm.pid, x.sown ? x.sown.crop : '']; },
      cells: function (x) { return [x.sown ? 'Plot ' + x.n : '', x.farm.label || x.farm.name + '\u2019s farm', x.farm.name, x.sown ? x.sown.crop : '', x.sown ? minutes(x.sown.left) : '']; }},
    storage: {find: 'Find a chest or holder', heads: ['Chest', 'Where', 'Holder', 'Items', 'Last opened'], none: 'No storage is claimed', card: chest,
      words: function (r) { return [r.name, r.where, r.by, '#' + r.pid]; },
      cells: function (r) { return [r.name, r.where, r.by, r.items < 0 ? '' : K.number(r.items), K.day(r.seen)]; }},
    stalls: {find: 'Find a stall or keeper', heads: ['Stall', 'Hold', 'Keeper', 'Given by', 'Rent', 'Due in'], none: 'No stall is kept', card: stall,
      words: function (r) { return [r.place, r.hold, r.name, '#' + r.profile, r.givenBy]; },
      cells: function (r) { return [r.place, K.holdName(r.hold), r.name, r.givenBy || '', r.rent ? r.rent + ' gold' : el('span', 'faint', 'none'), r.rent && r.due ? K.left(r.due, 'due now') : '']; }},
    lost: {find: 'Find a person or place', heads: ['Place', 'Lost with', 'Whose', 'Things', 'Lost', 'Given back'], none: 'Nobody has lost anything', card: lost,
      words: function (r) { return [r.name, r.from, r.by, '#' + r.pid]; },
      cells: function (r) { return [r.name, r.died ? 'their death' : r.from, r.by, K.number(r.things), K.day(r.at),
        [r.given ? 'things' : '', r.returned ? 'place' : ''].filter(Boolean).join(', ') || el('span', 'faint', 'no')]; }}
  };
  /* A farm is one row for each plot sown on it, and one when nothing is. */
  function plots(farms) {
    return farms.reduce(function (out, f) {
      return out.concat(f.sown.length ? f.sown.map(function (s, i) { return {id: f.pid + '/' + s.id, farm: f, sown: s, n: i + 1, hold: f.hold, lapses: f.lapses}; })
        : [{id: String(f.pid), farm: f, sown: null, hold: f.hold, lapses: f.lapses}]);
    }, []);
  }

  K.staffPage('claims', function (d, me) {
    var kind = me.pick.kind || 'property', show = SHOW[kind], all = d.kind === kind ? kind === 'farms' ? plots(d.rows) : d.rows : null;
    var door = S.office && S.office.door;
    var rows = (all || []).filter(function (r) {
      return (!me.at.hold || r.hold === me.at.hold) && (!me.at.soon || soon(r)) && K.fits(me.at.find, show.words(r));
    });
    var pick = rows.filter(function (r) { return String(r.id) === String(me.pick.id); })[0] || rows[0];
    // The one on the card is the one the server is asked about.
    if (pick && (kind === 'property' || kind === 'lost') && String(me.pick.id) !== String(pick.id)) { me.look({id: pick.id, look: false}); return; }
    K.show(
      K.line(KINDS.map(function (row) {
        var b = K.button(row[1], function () { me.at.ask = ''; me.typed = {}; me.look({kind: row[0], id: '', look: false}); }, row[0] === kind ? 'primary' : '');
        b.setAttribute('aria-pressed', row[0] === kind ? 'true' : 'false');
        return b;
      }), null,
        me.choice('hold', 'Hold', K.holdsOf(all || [])),
        kind === 'stalls' || kind === 'lost' ? null : K.chips([['soon', 'Lapsing soon']], me.at.soon ? 'soon' : '', function () { me.set({soon: !me.at.soon}); }),
        K.search(show.find, me.at.find, function (words) { me.set({find: words}); })),
      K.beside({wide: 1.4, parts: [!all ? K.none('Reading\u2026') : rows.length ? K.table(show.heads, rows.map(function (r) {
        return {on: r === pick, cells: show.cells(r), pick: function () { me.at.ask = ''; me.typed = {}; me.look({id: r.id, look: false}); }};
      })) : K.none(all.length ? 'Nothing by that' : show.none)]},
      [pick ? show.card(pick, d, me) : null, kind === 'property' && door && door.staff && !door.by ? K.giveDoor(door) : null]));
  });
})();
