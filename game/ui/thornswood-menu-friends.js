'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Friends: who is on, when the others last were, and who asks to be one.
  A friend is kept by profile, so each button sends the profile and not the name.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, net = K.net;

  function ago(ms) {
    if (!ms) return '';
    var midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    if (ms >= midnight.getTime()) return 'today';
    var days = Math.ceil((midnight.getTime() - ms) / 86400000);
    return days === 1 ? 'yesterday' : days + ' days ago';
  }
  function asking() { return window.thornswoodParty.requests().filter(function (r) { return r.kind === 'friend'; }); }
  function view() {
    var v = window.thornswoodParty.view(), friends = (v && v.friends) || [], ask = asking();
    var on = friends.filter(function (f) { return f.on; }).length;
    K.show(K.beside(
      {wide: 1.4, parts: [K.heading('Friends \u00b7 ' + on + ' on'), friends.length ? K.table(['Name', '', {end: true}], friends.map(function (f) {
        var name = [f.name], can = [];
        if (f.party) name.push(K.dot('gold', 'party'));
        if (f.muted) name.push(K.dot('bad', 'muted'));
        if (f.on && !f.party) can.push(K.press('Invite', function () { net('/party ' + f.p); }));
        can.push(K.twice('Remove', 'Press again to remove', function () { net('/friend remove ' + f.p); }));
        return [name, f.on ? el('span', 'ok', 'on') : el('span', 'faint', ago(f.seen)), can];
      })) : K.none('No friends yet')]},
      [K.heading('Asking you'), ask.length ? K.table(['Who', {end: true}], ask.map(function (r) {
        return [r.name, [K.press('Accept', function () { window.thornswoodParty.answer('yes', r.id); K.draw(true); }, 'primary'),
          K.press('No', function () { window.thornswoodParty.answer('no', r.id); K.draw(true); })]];
      })) : K.none('Nobody')]));
  }
  K.page({
    name: 'friends', views: {'from:friends': view},
    drawnFrom: function (t) {
      if (t.source !== 'friends') return null;
      var v = window.thornswoodParty.view();
      return {data: v && [v.friends, asking().map(function (r) { return r.id; })]};
    },
    chosen: function (t) { if (t.source === 'friends') net('/party refresh'); return false; }
  });
})();
