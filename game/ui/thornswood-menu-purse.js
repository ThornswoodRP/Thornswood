'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Purse: the gold carried, the wages owed, where gold came from and went,
  and the trades made. The menu asks for it again every few seconds while it is
  on the screen.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  function change(n) { return el('span', n < 0 ? 'bad' : 'ok', (n < 0 ? '-' : '+') + K.number(Math.abs(n))); }
  function pile(items, gold) {
    var said = (items || []).map(function (i) { return K.number(i.c) + ' ' + i.n; });
    if (gold) said.push(K.number(gold) + ' gold');
    return said.join(', ') || K.none('Nothing');
  }
  function view() {
    var purse = S.character.purse, moves = purse.moves || [], trades = purse.trades || [];
    var held = el('div'), owed = purse.owed || [];
    held.appendChild(el('span', 'big', purse.gold === null ? '' : K.number(purse.gold)));
    held.appendChild(document.createTextNode(purse.gold === null ? 'Not known' : ' gold'));
    K.show(K.beside(
      {fixed: 260, parts: [
        K.tile('In your purse', held),
        K.tile('Wages owed to you', owed.length ? owed.map(function (w) { return el('div', '', K.number(w.gold) + ' gold, ' + w.from); }) : K.none('None'))]},
      [
        K.heading('Coming and going'),
        moves.length ? K.table(['When', 'What', 'With', 'Gold', 'After'], moves.map(function (m) {
          return [K.day(m.at), m.what, m['with'] || '', change(m.gold), K.number(m.after)];
        })) : K.none('Nothing yet'),
        K.heading('Trades'),
        trades.length ? K.table(['When', 'With', 'You gave', 'You got'], trades.map(function (t) {
          return [K.day(t.at), t.them, pile(t.gave, t.goldGave), pile(t.got, t.goldGot)];
        })) : K.none('No trades yet')
      ]));
  }

  K.page({
    name: 'purse', views: {'from:purse': view},
    drawnFrom: function (t) { return t.key === 'purse' ? {data: S.character.purse} : null; }
  });
})();
