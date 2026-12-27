'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World, Themes and loot: what a dungeon's urns, chests and end chest
  hold at each tier, and what each kind of place gives. staff-loot.ts is the
  other end.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;
  var PILES = [['urn', 'Urn'], ['chest', 'Chest'], ['end', 'End chest']];
  function percent(n) { return Math.round(n * 1000) / 10; }
  function to(span) { return span[0] === span[1] ? String(span[0]) : K.number(span[0]) + ' to ' + K.number(span[1]); }

  /* A field that holds what the server has until somebody types in it. */
  function box(me, key, words, value) {
    var b = me.field(key, words, 64);
    if (me.typed[key] === undefined) b.value = String(value);
    return b;
  }
  /* What it says, a number, or NaN. */
  function said(me, key, value, part) {
    if (me.typed[key] === undefined) return value;
    var t = String(me.typed[key]).trim();
    return (part ? /^\d+(\.\d+)?$/ : /^\d+$/).test(t) ? Number(t) : NaN;
  }

  function tierCard(t, row, me) {
    function field(k, what, i, words) { return box(me, [t, k, what, i].join(' '), words, row[k][what][i]); }
    function save() {
      var out = {what: 'tier', tier: t, tome: said(me, t + ' tome', percent(row.tome), true), rare: said(me, t + ' rare', percent(row.rare), true)}, wrong = '';
      PILES.forEach(function (p) {
        out[p[0]] = {};
        [['gold', 10000, 'gold'], ['items', 20, 'things']].forEach(function (w) {
          var s = [0, 1].map(function (i) { return said(me, [t, p[0], w[0], i].join(' '), row[p[0]][w[0]][i]); });
          if (!(s[0] >= 0 && s[1] <= w[1] && s[0] <= s[1])) wrong = wrong || p[1] + ' ' + w[2] + ': whole numbers from 0 to ' + K.number(w[1]) + ', the low one first.';
          out[p[0]][w[0]] = s;
        });
      });
      if (!(out.tome >= 0 && out.tome <= 100 && out.rare >= 0 && out.rare <= 100)) wrong = wrong || 'A chance is from 0 to 100 percent.';
      if (wrong) { me.no(wrong); return; }
      me.send('loot', out);
    }
    return K.sheet('Tier ' + t, [row.changed ? 'Changed by staff' : 'As it began'], [
      K.table(['', 'Gold, low', 'Gold, high', 'Things, low', 'Things, high'], PILES.map(function (p) {
        return [p[1], field(p[0], 'gold', 0, p[1] + ', least gold'), field(p[0], 'gold', 1, p[1] + ', most gold'),
          field(p[0], 'items', 0, p[1] + ', fewest things'), field(p[0], 'items', 1, p[1] + ', most things')];
      })),
      K.line(el('span', 'dim', 'In the end chest: rare piece'), box(me, t + ' rare', 'Chance of a rare piece, percent', percent(row.rare)), el('span', 'dim', '%'),
        row.tomes ? [el('span', 'dim', 'spell tome'), box(me, t + ' tome', 'Chance of a spell tome, percent', percent(row.tome)), el('span', 'dim', '%')] : el('span', 'dim', 'No spell tomes at this tier')),
      el('p', 'dim', 'It always holds one of the two, and a piece of ' + row.gear + ' quality gear.'),
      K.line(K.press('Save', save, 'primary'), row.changed ? K.press('Back to the first numbers', function () {
        K.confirmChoice('Tier ' + t + ' back to its first numbers', 'What staff set for it goes.', function () { me.send('loot', {what: 'tierstart', tier: t}); });
      }) : null)
    ]);
  }
  function tiers(d, me) {
    var keys = Object.keys(d.tiers), on = keys.indexOf(me.at.tier) >= 0 ? me.at.tier : keys[0];
    return [K.table(['Tier', 'Urn gold', 'Chest gold', 'End chest gold', 'End chest tome', 'End chest rare piece'], keys.map(function (t) {
      var row = d.tiers[t];
      return {on: t === on, pick: function () { me.typed = {}; me.set({tier: t}); }, cells: [t].concat(PILES.map(function (p) { return to(row[p[0]].gold); }),
        [row.tomes ? percent(row.tome) + '%' : el('span', 'faint', 'none'), percent(row.rare) + '%'])};
    })), tierCard(on, d.tiers[on], me)];
  }

  function goods(d, t, me) {
    return [1, 2, 3, 4, 5].map(function (tier) {
      var rows = d.goods.filter(function (g) { return g.tier === tier; });
      if (!rows.length) return null;
      return [el('div', 'lbl', 'From tier ' + tier), el('div', 'chips')].map(function (part, i) {
        if (i) rows.forEach(function (g) {
          var has = t.goods.indexOf(g.desc) >= 0, b = el('button', 'chip' + (has ? ' on' : ''), K.cap(g.name));
          b.setAttribute('aria-pressed', String(has));
          b.onclick = function () { me.send('loot', {what: 'good', theme: t.key, desc: g.desc, on: !has}); };
          part.appendChild(b);
        });
        return part;
      });
    });
  }
  function places(d, t, me) {
    return [d.rooms.length ? K.table(['Place', 'Tier', 'Theme'], d.rooms.map(function (r) {
      me.at['theme ' + r.cell] = r.theme;
      return [r.name, String(r.tier), me.choice('theme ' + r.cell, 'Theme of ' + r.name, d.themes.map(function (x) { return [x.key, x.name]; }), function (key) {
        me.send('loot', {what: 'place', cell: r.cell, theme: key});
      })];
    })) : K.none(me.pick.find ? 'No place by that' : 'No places'), d.more ? K.none(d.more + ' more. Type a name.') : null];
  }
  function themes(d, me) {
    var t = d.themes.filter(function (x) { return x.key === me.pick.theme; })[0];
    if (!t && !me.pick.find) { me.look({theme: d.themes[0].key}); return null; }
    return K.beside({wide: 1, parts: [
      K.table(['Theme', {end: true, words: 'Places'}, {end: true, words: 'Goods'}], d.themes.map(function (x) {
        return {on: x === t, pick: function () { me.look({theme: x.key, find: ''}); }, cells: [x.name, K.number(x.places), String(x.goods.length)]};
      })),
      K.line(me.field('name', 'A new theme\'s name', 170), K.press('Add a theme', function () {
        if (!String(me.typed.name || '').trim()) { me.no('Give the theme a name.'); return; }
        me.send('loot', {what: 'themenew', name: me.typed.name});
      }))
    ]}, [
      t ? K.sheet(t.name, [t.changed && !t.added ? 'Changed by staff' : ''], [goods(d, t, me),
        el('p', 'dim', 'Every theme also gives the common goods: ' + d.common.join(', ') + '.'),
        t.added || t.changed ? K.line(K.press(t.added ? 'Remove the theme' : 'Back to its first goods', function () {
          K.confirmChoice(t.added ? 'Remove ' + t.name : t.name + ' back to its first goods', t.added ? 'It has to have no places.' : 'What staff picked for it goes.', function () { me.send('loot', {what: 'themegone', theme: t.key}); });
        }, t.added ? 'bad' : '')) : null]) : null,
      K.heading(t ? 'Its places' : 'Places'), places(d, t, me)
    ]);
  }

  K.staffPage('loot', function (d, me) {
    var view = me.pick.view === 'themes' ? 'themes' : 'tiers', find = view === 'themes' ? K.search('Find a place', me.typed.q === undefined ? me.pick.find : me.typed.q, function (words) { me.typed.q = words; }) : null;
    if (find) find.onchange = function () { var q = String(me.typed.q || '').trim(); me.look({find: q, theme: q ? '' : me.pick.theme}); };
    // What the server sent is for the view that was picked before.
    var body = view === 'themes' ? d.themes ? themes(d, me) : K.none('Reading\u2026') : d.tiers ? tiers(d, me) : K.none('Reading\u2026');
    K.show(K.line(K.chips([['tiers', 'Tiers'], ['themes', 'Themes']], view, function (v) { me.typed = {}; me.look({view: v, theme: '', find: ''}); }), null, find), body);
  });
})();
