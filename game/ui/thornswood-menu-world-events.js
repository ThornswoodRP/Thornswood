'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, World, World events: the undead uprising and the occupied cities
  (#9721, #9722). Every event starts off. An admin switches each on or off,
  or all of them at once; while one is on, its enemies stand and what it holds
  cannot be claimed. One that takes homes ends every claim in its city as it
  is switched on, and Staff, People, Claims, Lost keeps what was there. A freed city's own people are brought back here, once its
  event is off. world-events.ts keeps them; staff-world.ts is the other end.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function since(ms) { return ms ? 'On since ' + new Date(ms).toLocaleString() : 'On'; }
  function enemies(r) {
    return r.on ? K.number(r.standing) + ' standing, ' + K.number(r.fallen) + ' fallen, of ' + K.number(r.slots)
      : K.number(r.slots) + ' in ' + K.number(r.groups) + (r.groups === 1 ? ' group' : ' groups');
  }
  function holds(r) {
    var words = K.number(r.buildings) + (r.buildings === 1 ? ' building' : ' buildings');
    return r.holds.length ? words + ', the cities of ' + r.holds.map(K.cap).join(', ') : words;
  }
  function people(r) {
    if (!r.holds.length) return '';
    if (r.people === null) return 'Unknown on this server';
    return K.number(r.people) + (r.peopleGone ? ' gone' : ' in the city');
  }
  function buttons(r, v, d, me) {
    if (!d.admin) return '';
    var warn = r.takes ? 'Press again: its enemies stand, and the ' + K.number(r.losing) + (r.losing === 1 ? ' claim' : ' claims') + ' there and what is stored in them are lost'
      : 'Press again: its enemies stand';
    var flip = r.on
      ? K.twice('Switch off', 'Press again: its enemies go', function () { me.send('switch', [v.revision, r.id, false]); })
      : K.twice('Switch on', warn, function () { me.send('switch', [v.revision, r.id, true]); }, 'primary');
    var back = !r.on && r.peopleGone
      ? K.twice('Bring its people back', 'Press again', function () { me.send('people', [v.revision, r.id]); }) : '';
    return K.line(flip, back);
  }

  K.worldPage('worldevents', function (d, me) {
    var v = d.worldevents;
    if (!v || v.error) { K.show(K.none(v && v.error || 'World events are not running on this server')); return; }
    var on = v.rows.filter(function (r) { return r.on; }).length;
    var losing = v.rows.reduce(function (n, r) { return n + (r.on ? 0 : r.losing || 0); }, 0);
    K.show(
      K.line(el('span', 'dim', K.number(on) + ' of ' + K.number(v.rows.length) + ' on'), null,
        d.admin && v.rows.length ? K.twice('Switch every event on', losing ? 'Press again: every one stands, and ' + K.number(losing) + (losing === 1 ? ' claim is lost' : ' claims are lost') : 'Press again: every one stands', function () { me.send('all', [v.revision, true]); }, 'primary') : '',
        d.admin && v.rows.length ? K.twice('Switch every event off', 'Press again: every one goes', function () { me.send('all', [v.revision, false]); }) : ''),
      el('div', 'dim', 'While an event is on, its enemies stand, what it holds cannot be claimed, and the houses of a city it holds are locked. Switching it off takes its enemies out of the world and opens what it held.'),
      v.rows.length ? K.table(['Event', 'Now', 'Enemies', 'Holds', 'Its people', ''], v.rows.map(function (r) {
        return [K.line(el('b', '', window.thornswoodTheme.title(r.name)), el('span', 'dim', r.about)), r.on ? el('span', 'ok', since(r.since)) : el('span', 'dim', 'Off'),
          enemies(r), holds(r), people(r), buttons(r, v, d, me)];
      })) : K.none('No world events are written'));
  });
})();
