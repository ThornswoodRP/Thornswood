'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Alchemy journal: every ingredient eaten with what is known of it, and
  the mixes brewed.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var typed = '';
  function has(words) { return typed && words.toLowerCase().indexOf(typed.toLowerCase()) >= 0; }
  function effect(name) {
    if (!name) return el('span', 'faint', '?');
    return has(name) ? el('b', '', name) : name;
  }
  function find() {
    var box = K.search('Find an ingredient or an effect', typed, function (v) { typed = v; K.draw(true); });
    box.style.width = '260px';
    return box;
  }
  function view() {
    var a = S.character.alchemy || {}, eaten = (a.eaten || []).filter(function (r) {
      return !typed || has([r.name].concat(r.slots || []).join(' '));
    });
    var mixes = (a.recipes || []).filter(function (r) { return !typed || has((r.makes || []).concat(r['with'] || []).join(' ')); });
    K.show(K.line(find()),
      eaten.length ? K.table(['Ingredient', 'First', 'Second', 'Third', 'Fourth'], eaten.map(function (r) {
        return [r.name].concat([0, 1, 2, 3].map(function (i) { return i < r.of ? effect((r.slots || [])[i]) : ''; }));
      })) : K.none(typed ? 'Nothing by that name' : 'None'),
      mixes.length ? [K.heading('Brewed'), K.table(['Makes', 'Of', {end: true, words: 'Times'}], mixes.map(function (r) {
        return [(r.makes || []).join(', ') || 'A mix', (r['with'] || []).join(', '), K.number(r.times)];
      }))] : null);
  }
  K.page({
    name: 'alchemy journal', views: {'from:alchemy': view},
    left: function (t) { if (t && t.source === 'alchemy') typed = ''; },
    drawnFrom: function (t) { return t.source === 'alchemy' ? {data: S.character.alchemy} : null; }
  });
})();
