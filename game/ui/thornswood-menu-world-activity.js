'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Economy, Activity: what changed hands in each hold in seven days.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var find = '';

  K.worldPage('economy', function (d, me) {
    var words = find.toLowerCase().trim(), holds = [];
    (d.economy || []).forEach(function (row) {
      var name = K.cap(K.holdName(row.hold)), rows = [], hit = name.toLowerCase().indexOf(words) >= 0;
      row.activity.forEach(function (a) {
        a.items.forEach(function (item) {
          if (hit || item.name.toLowerCase().indexOf(words) >= 0) rows.push([item.name, K.el('span', 'dim', K.cap(a.kind)), K.number(item.count)]);
        });
      });
      if (rows.length) holds.push([K.heading(name), K.table(['Item', 'What', {end: true, words: 'How many'}], rows)]);
    });
    var half = Math.ceil(holds.length / 2);
    K.show(
      K.line(K.el('span', 'dim', 'The last seven days'), null, K.search('Find a hold or item', find, function (t) { find = t; me.draw(); }), K.button('Refresh', function () { me.send('view'); })),
      holds.length ? K.beside(holds.slice(0, half), holds.slice(half)) : K.none(find ? 'Nothing by that name' : 'Nothing yet'));
  });
})();
