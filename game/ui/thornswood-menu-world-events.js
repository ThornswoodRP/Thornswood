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

  function since(r) { return (r.since ? 'On since ' + new Date(r.since).toLocaleString() : 'On') + (r.seen ? ', and its enemies know somebody came' : ''); }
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
    if (r.over) warn += ', and ' + r.over + ' goes off';
    var flip = r.on
      ? K.twice('Switch off', 'Press again: its enemies go', function () { me.send('switch', [v.revision, r.id, false]); })
      : r.after ? el('span', 'dim', r.after + ' holds its city now')
      : r.lacks ? el('span', 'dim', 'Goes on when somebody takes the offer that makes them the Lich')
      : K.twice('Switch on', warn, function () { me.send('switch', [v.revision, r.id, true]); }, 'primary');
    var back = !r.on && r.peopleGone
      ? K.twice('Bring its people back', 'Press again', function () { me.send('people', [v.revision, r.id]); }) : '';
    // Start Over: the place only, or with everybody who died in this try (#10494).
    var died = r.died ? r.died.count : 0, who = K.number(died) + ' who died in this try';
    var again = r.died ? K.twice('Start over', 'Press again: every enemy is back' + (died ? ', and the ' + who + (died === 1 ? ' stays' : ' stay') + ' dead' : ''), function () { me.send('again', [v.revision, r.id, false]); }) : '';
    var give = died && r.died.back ? K.twice('Start over and give back its dead', 'Press again: every enemy is back, and so ' + (died === 1 ? 'is the ' : 'are the ') + who, function () { me.send('again', [v.revision, r.id, true]); }) : '';
    // The work, given out by whoever staff play (#10494).
    var hand = r.hands ? K.press('Give its work to the parties near me', function () { me.send('hand', [r.id]); }) : '';
    return K.line(flip, hand, again, give, back);
  }

  /* Somebody wants to take an event's offer and become a Lich: staff say yes or no. */
  function offer(v, me) {
    var a = v.asking;
    if (!a) return [];
    return [K.heading('Somebody asks to become a Lich'),
      el('div', 'dim', 'With a yes they can take the offer at the shrine. They become a Lich and hold the city until somebody beats them, and then they are alive again and the city is free.'),
      K.table(['Who', 'Asked', ''], [[el('b', '', a.who), el('span', '', new Date(a.at).toLocaleString()),
        v.mayGive ? K.line(K.press('Yes', function () { me.send('offer', [a.pid, true]); }, 'primary'), K.press('No', function () { me.send('offer', [a.pid, false]); })) : '']])];
  }

  /* Somebody dropped out, died for good, and a friend prayed at a shrine of Arkay: staff decide, with one press. */
  function prayers(v, me) {
    var rows = [];
    (v.prayers || []).forEach(function (p) {
      p.about.forEach(function (r) {
        rows.push([el('b', '', r.who), el('span', '', new Date(r.droppedAt).toLocaleString()), r.event,
          K.line(el('span', '', p.said), el('span', 'dim', p.name + ', ' + new Date(p.at).toLocaleString())),
          v.mayGive ? K.press('Give back', function () { me.send('giveback', [r.pid]); }, 'primary') : '']);
      });
    });
    if (!rows.length) return [];
    return [K.heading('Prayers to Arkay'),
      el('div', 'dim', 'These people dropped out and died for good. Given back, they wake in a temple, with their home if nobody has claimed it. What they carried stays where they fell.'),
      K.table(['Who', 'Dropped out', 'Died in', 'The prayer', ''], rows)];
  }

  /* Which factions fight the undead and the plague (#10494): one of them has to be in a party for some events. */
  function fighters(v, d, me) {
    var f = v.fighters;
    if (!f || !f.always.length) return [];
    return [K.heading('Who fights the undead and the plague'),
      el('div', 'dim', f.always.join(' and ') + ' always count. A party needs somebody of one that counts for: ' + f.asks.join(', ') + '.'),
      f.others.length ? K.table(['Faction', 'Counts'], f.others.map(function (r) {
        return [r.name, d.admin ? K.toggle(r.name, r.on, function (on) { me.send('fighter', [v.revision, r.name, on]); }) : el('span', 'dim', r.on ? 'Yes' : 'No')];
      })) : ''];
  }

  K.worldPage('worldevents', function (d, me) {
    var v = d.worldevents;
    if (!v || v.error) { K.show(K.none(v && v.error || 'World events are not running on this server')); return; }
    var on = v.rows.filter(function (r) { return r.on; }).length;
    var losing = v.rows.reduce(function (n, r) { return n + (r.on || r.apart || r.after ? 0 : r.losing || 0); }, 0);
    K.show(offer(v, me), prayers(v, me),
      K.line(el('span', 'dim', K.number(on) + ' of ' + K.number(v.rows.length) + ' on'), null,
        d.admin && v.rows.length ? K.twice('Switch every event on', losing ? 'Press again: every one stands, and ' + K.number(losing) + (losing === 1 ? ' claim is lost' : ' claims are lost') : 'Press again: every one stands', function () { me.send('all', [v.revision, true]); }, 'primary') : '',
        d.admin && v.rows.length ? K.twice('Switch every event off', 'Press again: every one goes', function () { me.send('all', [v.revision, false]); }) : ''),
      el('div', 'dim', 'While an event is on, its enemies stand, what it holds cannot be claimed, and the houses of a city it holds are locked. Switching it off takes its enemies out of the world and opens what it held.'
        + (v.rows.some(function (r) { return r.apart; }) ? ' ' + v.rows.filter(function (r) { return r.apart; }).map(function (r) { return r.name; }).join(', ') + ' only goes on by its own switch.' : '')),
      v.rows.length ? K.table(['Event', 'Now', 'Enemies', 'Holds', 'Its people', ''], v.rows.map(function (r) {
        return [K.line(el('b', '', window.thornswoodTheme.title(r.name)), el('span', 'dim', r.about)), r.on ? el('span', 'ok', since(r)) : el('span', 'dim', 'Off'),
          enemies(r), holds(r), people(r), buttons(r, v, d, me)];
      })) : K.none('No world events are written'),
      fighters(v, d, me));
  });
})();
