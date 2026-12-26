'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Party: who is in it, where they are and their health, and whether
  they show on the map and under the compass.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, net = K.net;

  function setting(name, on) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'settings:set ' + name + ' ' + (on ? 1 : 0)); }
    catch (e) { /* no plugin outside the game: there is no setting to change */ }
  }
  function shown(name) { return !(window.THORNSWOOD && window.THORNSWOOD[name] === false); }

  function view() {
    var v = window.thornswoodParty.view(), at = window.thornswoodParty.members();
    var party = (v && v.party) || [], intent = v && v.partyIntent, moves = window.thornswoodManeuvers;
    var lead = party.some(function (m) { return m.me && m.leader; }), cover = moves && moves.canCover && moves.canCover();
    var rows = party.slice().sort(function (a, b) { return Number(b.me) - Number(a.me); }).map(function (m) {
      var here = at[m.p] || {}, name = [m.me ? 'You' : m.name], can = [];
      if (m.leader) name.push(K.dot('gold', 'leader'));
      if (!m.me && m.on && cover) can.push(K.press('Cover', function () { K.whenLeave(function () { K.close(''); moves.cover(m.p); }); }));
      if (!m.me && lead) {
        can.push(K.press('Make leader', function () { net('/party lead ' + m.p); }));
        if (intent) can.push(K.twice('Remove', 'Press again to remove', function () { net('/party-action-v1 kick ' + intent.id + ' ' + intent.version + ' ' + m.p); }));
      }
      return [name, m.on ? here.w || '' : K.none('away'), m.on && typeof here.h === 'number' ? [K.meter(here.h, 'health'), here.h] : '', can];
    });
    var last = [K.twice('Leave', 'Press again to leave', function () { net('/party leave'); })];
    if (lead && intent) last.push(K.twice('Disband', 'Press again to disband', function () { net('/party-action-v1 disband ' + intent.id + ' ' + intent.version); }));
    last.forEach(function (b) { b.classList.remove('small'); });
    K.show(K.beside(
      {wide: 1.4, parts: party.length ? [
        K.heading(['Party \u00b7 ' + party.length + ' of ' + v.partyMost + ' \u00b7 ', el('span', v.together ? 'ok' : 'faint', '+' + v.bonus + '% experience')]),
        K.table(['Name', 'Where', 'Health', {end: true}], rows), K.line(last)] : [K.heading('Party'), K.none('Not in a party')]},
      [K.heading('Map and compass'), K.pairs([
        ['Map markers', K.toggle('Map markers', shown('partyMarkers'), function (on) { setting('PartyMarkers', on); })],
        ['Compass markers', K.toggle('Compass markers', shown('partyStrip'), function (on) { setting('PartyStrip', on); })]])]));
  }
  K.page({
    name: 'party', views: {'from:party-page': view},
    drawnFrom: function (t) {
      if (t.source !== 'party-page') return null;
      var v = window.thornswoodParty.view(), moves = window.thornswoodManeuvers;
      return {data: v && [v.party, v.partyIntent, v.together, v.bonus, window.thornswoodParty.members(), !!(moves && moves.canCover && moves.canCover()), shown('partyMarkers'), shown('partyStrip')]};
    },
    chosen: function (t) { if (t.source === 'party-page') net('/party refresh'); return false; }
  });
})();
