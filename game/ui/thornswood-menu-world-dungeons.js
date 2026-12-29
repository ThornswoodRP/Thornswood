'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, Content, Dungeons: every dungeon people walk into, its hold and its
  tiers, whether it is open, on its cooldown, waiting its turn or claimed,
  who is inside, how many of its chests are opened, its omen, and who a door
  turned away and why. Staff go to the door of one.
  An admin closes or opens one or all of them at once, or shuts one or all of
  them down until staff open them; Reopen All lifts what Shut Down All shut and
  leaves one that was shut down by itself. An admin also puts an omen on one.
  The server sends a page of places at a time (dungeon-rest.ts, staff-world.ts).
  A dungeon staff built themselves says Custom Dungeon; the next tab, Dungeon
  builder, makes and changes them.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, find = '', waiting = 0;

  function ask(me, words, offset) { me.send('query', [words, offset]); }
  function minutes(n) { return K.number(n) + (n === 1 ? ' minute' : ' minutes'); }
  function whole(cls, words) { var s = el('span', cls, words); s.style.whiteSpace = 'nowrap'; return s; }
  function tiers(r) {
    var t = r.tiers, last = t[t.length - 1];
    if (t.length < 2) return String(t[0] || '');
    return whole('', last - t[0] === t.length - 1 ? t[0] + ' to ' + last : t.join(', '));
  }
  function now(r) {
    if (r.shut) return whole('bad', 'Shut Down');
    if (r.fault) return whole('bad', 'Stopped by a fault');
    if (r.active) return whole('ok', 'Open');
    if (r.held) return whole('dim', 'Claimed');
    if (r.waiting) return whole('dim', r.inside ? 'Opens once empty' : 'Waits its turn');
    var b = whole('', 'Cooldown ');
    b.appendChild(K.left(r.until, r.inside ? 'over, opens once empty' : 'over'));
    return b;
  }
  function row(r, d, me) {
    function turn(what) { return function () { me.send(what, r.key); }; }
    var buttons = whole('', '');
    buttons.style.cssText += 'display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end';
    if (r.go) buttons.appendChild(K.press('Teleport', turn('goto')));
    if (d.admin && !d.dungeons.off) {
      // Nobody opens one that somebody claimed, and it may be shut down like any other.
      if ((!r.fault || r.shut) && (r.active || r.shut || !r.held)) buttons.appendChild(!r.active || r.shut ? K.press('Open Now', turn('open'))
        : r.inside ? K.twice('Close Now', 'Press again: ' + r.inside + ' inside', turn('cooldown'), '') : K.press('Close Now', turn('cooldown')));
      if (!r.shut) buttons.appendChild(K.twice('Shut Down', r.inside ? 'Press again: ' + r.inside + ' inside' : 'Press again', turn('shut')));
    }
    // An omen (dungeon-omens.ts): what is over the place, and for an admin the ones that fit it. It changes with nobody inside.
    var names = {}, omen = r.omen ? r.omen.what : '';
    (d.dungeons.omens || []).forEach(function (o) { names[o[0]] = o[1]; });
    var over = d.admin && !d.dungeons.off && !r.inside && (r.omens || []).length
      ? K.pickList('Omen over ' + r.name, [['', 'None']].concat(r.omens.map(function (k) { return [k, names[k] + (omen === k && r.omen.week ? ', this week' : '')]; })), omen,
        function (k) { if (k !== omen) me.send('omen', [r.key, k]); })
      : names[omen] || '';
    // It stands under how the place is: a column of its own leaves the buttons no room.
    var stands = now(r);
    if (over) {
      var omens = el('div', '');
      omens.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:4px';
      omens.append(el('span', 'dim', 'Omen'), over);
      stands = [stands, omens];
    }
    var name = r.built ? el('div', '', r.name) : r.name;
    if (r.built) { name.appendChild(el('div', 'dim', 'Custom Dungeon')); name.lastChild.style.whiteSpace = 'nowrap'; }
    return [name, r.hold, tiers(r), stands, r.active || r.inside ? String(r.inside) : '', r.active && !r.built ? String(r.opened) : '', buttons];
  }

  /* Who a dungeon's door turned away since the server came up, the newest first, and what they were told. */
  function away(list) {
    if (!list || !list.length) return null;
    return [K.heading('Turned away at the door'), K.table(['When', 'Who', 'Place', 'Tier', 'Why'], list.map(function (r) {
      return [whole('dim', K.day(r.at)), [r.who || 'No name', el('span', 'dim', ' ' + r.pid)], r.place, String(r.tier),
        [el('span', 'dim', r.why), r.times > 1 ? whole('faint', ' ' + r.times + ' times') : null]];
    }))];
  }

  K.worldPage('dungeons', function (d, me) {
    var v = d.dungeons;
    if (!v) { K.show(K.none('The dungeons are not running on this server')); return; }
    var box = K.search('Find a place', find, function (words) {
      find = words; clearTimeout(waiting);
      waiting = setTimeout(function () { ask(me, find, 0); }, 300);
    });
    box.maxLength = 120;
    function turn(words, to) { var b = K.press(words, function () { ask(me, v.query, to); }); b.disabled = to < 0 || to >= v.total; return b; }
    function every(words, again, what, look) { return d.admin && !v.off ? K.twice(words, again, function () { me.send(what, ''); }, look || '') : ''; }
    function emptying(words) { return v.people ? 'Press again: ' + K.number(v.people) + ' inside' : 'Press again to ' + words; }
    K.show(
      K.line(el('span', 'dim', K.number(v.places) + (v.places === 1 ? ' place' : ' places') + ' with a tier' + (v.finding ? ', still looking for more' : '')), null,
        every('Open All', 'Press again to open all', 'openall'),
        every('Close All', emptying('close all'), 'closeall'),
        v.allShut ? every('Reopen All', 'Press again to reopen all', 'reopenall') : every('Shut Down All', emptying('shut down all'), 'shutall', 'bad'), box),
      v.off ? el('div', 'bad', 'What the server kept about its dungeons could not be read, so none of them cools down.') : null,
      v.rows.length ? K.table(['Place', 'Hold', 'Tier', 'Now', 'Inside', 'Chests', ''], v.rows.map(function (r) { return row(r, d, me); })) : K.none(v.query ? 'Nothing by that' : 'None found yet'),
      v.total > v.size ? K.line(turn('Previous', v.offset - v.size), el('span', 'dim', (v.offset + 1) + ' to ' + (v.offset + v.rows.length) + ' of ' + K.number(v.total)), turn('More', v.offset + v.size)) : null,
      away(v.refused),
      K.heading('Tiers'),
      K.beside(K.table(['Tier', {end: true, words: 'Places'}], Object.keys(v.tiers).map(function (t) { return [t === '5' ? '5 Legend' : t, K.number(v.tiers[t])]; })),
        K.pairs([['Active now', K.number(v.active) + ' of ' + K.number(v.of) + ', Legends aside'], ['Tier 1 runs, each character', K.number(v.runs)], ['Open until', 'Cleared and its end chest looted'],
          ['With nobody inside', 'Open for ' + minutes(v.activeMinutes)], ['Left uncleared', 'Cools down after ' + minutes(v.leftMinutes)], ['Cooldown', minutes(v.restMinutes) + ', then its turn']])));
  });
})();
