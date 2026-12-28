'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, Content, Dungeons: every dungeon people walk into, its hold and its
  tiers, whether it is open, on its cooldown or waiting its turn, who is inside and how many of
  its chests are opened, its omen, and who a door turned away and why. An
  admin starts a cooldown, opens one at once or puts an omen on it. The
  server sends a page of places at a time (dungeon-rest.ts, staff-world.ts).
  The dungeons staff build themselves are the next tab, Dungeon builder.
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
    if (r.built) return whole('dim', 'run by the builder');
    if (r.active) return whole('ok', 'open, until cleared');
    if (r.waiting) return whole('dim', r.inside ? 'opens once empty' : 'waits its turn');
    var b = whole('', 'cooldown ');
    b.appendChild(K.left(r.until, r.inside ? 'opens once empty' : 'opening'));
    return b;
  }
  function row(r, d, me) {
    function turn(what) { return function () { me.send(what, r.key); }; }
    var button = !d.admin || r.built || d.dungeons.off ? '' : r.active
      ? r.inside ? K.twice('Start the cooldown', 'Press again: ' + r.inside + ' inside', turn('cooldown')) : K.press('Start the cooldown', turn('cooldown'))
      : K.press('Open now', turn('open'));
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
    return [r.name, r.hold, tiers(r), stands, r.active || r.inside ? String(r.inside) : '', r.active && !r.built ? String(r.opened) : '', button];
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
    K.show(
      K.line(el('span', 'dim', K.number(v.places) + (v.places === 1 ? ' place' : ' places') + ' with a tier' + (v.finding ? ', still looking for more' : '')), null, box),
      v.off ? el('div', 'bad', 'What the server kept about its dungeons could not be read, so none of them cools down.') : null,
      K.beside({wide: 2.8, parts: [
        v.rows.length ? K.table(['Place', 'Hold', 'Tier', 'Now', 'Inside', 'Chests opened', ''], v.rows.map(function (r) { return row(r, d, me); })) : K.none(v.query ? 'Nothing by that' : 'None found yet'),
        v.total > v.size ? K.line(turn('Previous', v.offset - v.size), el('span', 'dim', (v.offset + 1) + ' to ' + (v.offset + v.rows.length) + ' of ' + K.number(v.total)), turn('More', v.offset + v.size)) : null].concat(away(v.refused) || [])},
      [K.heading('Tiers'),
        K.table(['Tier', {end: true, words: 'Places'}], Object.keys(v.tiers).map(function (t) { return [t === '5' ? '5 Legend' : t, K.number(v.tiers[t])]; })),
        K.pairs([['Active now', K.number(v.active) + ' of ' + K.number(v.of) + ', Legends aside'], ['Tier 1 runs', K.number(v.runs) + ' for each character'], ['Open until', 'cleared and its end chest looted'],
          ['With nobody inside', 'open for ' + minutes(v.activeMinutes)], ['Left uncleared', 'cools down after ' + minutes(v.leftMinutes)], ['Cooldown', minutes(v.restMinutes) + ', then its turn']])]));
  });
})();
