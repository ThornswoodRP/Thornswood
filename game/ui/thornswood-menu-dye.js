'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Hair dye: the dyes carried, for your own hair and for the person in
  front of you, who says yes first.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var offered = '';
  function view() {
    var v = S.character.hairDye || {}, who = S.front, now = v.colours && v.colours.current;
    var made = v.colours && v.colours.made;
    var head = K.line(now ? K.stat([K.swatch(now.colour), 'Your hair: ' + now.name]) : null,
      v.steeping ? K.stat([v.steeping.name + ' steeping \u00b7', K.left(v.steeping.until, 'ready')]) : null,
      null, who ? K.stat('In front of you: ' + who.name) : null);
    var heads = ['Dye', 'Colour', 'Carried', 'Your hair'].concat(who ? who.name : []);
    var rows = (v.dyes || []).map(function (d) {
      var colour = d.washTo ? 'Back to ' + d.washTo : String(d.name).replace(/ hair dye$/i, '');
      var row = [d.name, [K.swatch(d.colour), colour], 'x' + d.count, K.press('Dye my hair', function () {
        K.ask(d.washTo ? 'Wash your hair back to ' + made.name + '?' : 'Dye your hair ' + colour + '?', 'One ' + d.name + ' is used up.', 'Dye my hair', function () { K.net('/hairdye self ' + d.id); });
      })];
      if (who) row.push(offered === who.id + ' ' + d.id ? el('span', 'dim', 'offered') : K.press('Offer to dye', function () {
        if (K.net('/hairdye offer ' + who.id + ' ' + d.id)) offered = who.id + ' ' + d.id;
        K.draw(true);
      }));
      return row;
    });
    K.show(head, rows.length ? K.table(heads, rows) : K.none('No dye carried'));
  }
  K.page({
    name: 'hair dye', views: {'from:dye': view},
    inFront: function () { offered = ''; },
    character: function (now, before) { if (JSON.stringify(now && now.hairDye) !== JSON.stringify(before && before.hairDye)) offered = ''; },
    drawnFrom: function (t) { return t.source === 'dye' ? {data: [S.character.hairDye, S.front]} : null; }
  });
})();
