'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, World, Spawns: how many stand in each dungeon, wild place and town, how
  many are alive, and how long until they are back. Every number changed goes in
  one Save. The server sends a page of places at a time.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, GROUPS = [['dungeons', 'Dungeons'], ['wildlife', 'Wildlife'], ['towns', 'Towns']];
  var STATUS = {ready: 'ready', draft: 'not open', checking: 'being checked', active: 'started', suspended: 'started, its people are out', complete: 'cleared', reward_pending: 'cleared, its reward is out', cooldown: 'cleared', faulted: 'stopped by a fault', failed: 'failed', cancelled: 'cancelled'};
  var picked = '', find = '', waiting = 0;

  function whole(words, low, high) { var n = Number(words); return String(words).trim() !== '' && Number.isInteger(n) && n >= low && n <= high ? n : null; }
  function hours(seconds) { return String(Math.round(seconds / 36) / 100); }
  /* What a place has now: its cap, and the minutes until its own are back. */
  function capOf(r) { return r.setting && r.setting.value.cap !== null ? r.setting.value.cap : r.cap; }
  function backOf(r) { return r.setting && r.setting.value.returnMinutes !== null ? r.setting.value.returnMinutes : r.returnMinutes; }
  // A trader, a driver and a ferryman stand where they are written, whatever staff set.
  function editable(r, d) { return d.admin && (r.dungeon ? r.dungeon.canEdit : d.spawns.editable && !!r.setting && r.protected < r.placed); }
  /* Who stands there: what tells one place south of a town from the next. */
  function who(r, most) { return r.species.length ? r.species.slice(0, most).map(K.cap).join(', ') + (r.species.length > most ? ' and ' + (r.species.length - most) + ' more' : '') : K.cap(r.kind); }

  function ask(me, group, words, offset) { me.send('query ' + JSON.stringify([group, words, offset])); }

  function save(d, me) {
    var typed = me.typed(), out = {revision: d.spawns.revision, habitats: [], dungeons: []}, wrong = '';
    Object.keys(typed).forEach(function (at) {
      if (at.indexOf('row ') !== 0) return;
      var r = typed[at], key = r.key, cap = typed['cap ' + key], back = typed['back ' + key], to = typed['to ' + key];
      if (cap === undefined && back === undefined && to === undefined) return;
      if (r.dungeon) {
        var n = r.dungeon, most = cap === undefined ? n.cap : whole(cap, 1, 24);
        var from = back === undefined ? n.backMin : Math.round(Number(back) * 3600), until = to === undefined ? n.backMax : Math.round(Number(to) * 3600);
        if (most === null) wrong = n.name + ' takes 1 to 24.';
        else if (!(from >= 0 && until <= 86400 && from <= until)) wrong = n.name + ' is back after 0 to 24 hours, the shorter time first.';
        out.dungeons.push([n.id, n.revision, n.runId, n.runRevision, [most, from, until]]);
        return;
      }
      var now = r.setting.value, value = {cap: now.cap, returnMinutes: now.returnMinutes};
      if (cap !== undefined) value.cap = cap === '' ? null : whole(cap, r.setting.placed, 1000);
      if (back !== undefined) value.returnMinutes = back === '' ? null : whole(back, 1, 1440);
      if (cap && value.cap === null) wrong = r.place + ' takes ' + r.setting.placed + ' to 1,000: ' + r.setting.placed + ' stand there already.';
      if (back && value.returnMinutes === null) wrong = r.place + ' is back after 1 to 1,440 minutes.';
      out.habitats.push([key, value.cap === null && value.returnMinutes === null ? null : value]);
    });
    if (wrong) { me.no(wrong); return; }
    if (!out.habitats.length && !out.dungeons.length) { me.no('Nothing was changed.'); return; }
    me.send('save', out);
  }
  /* A number on a row. The row goes with it, so Save knows what it was even when another page of places is up. */
  function number(me, r, name, words, value, wide) {
    var b = me.field(name + ' ' + r.key, words + ' in ' + (r.dungeon ? r.dungeon.name : r.place), value, wide), typed = b.oninput;
    b.oninput = function () {
      typed();
      var left = ['cap', 'back', 'to'].some(function (n) { return me.typed()[n + ' ' + r.key] !== undefined; });
      me.type('row ' + r.key, left ? r : undefined);
    };
    return b;
  }
  function cells(r, d, me) {
    var n = r.dungeon, can = editable(r, d);
    var cap = n ? n.cap : capOf(r), alive = n ? n.alive : r.alive;
    return [r.place, n ? 'Dungeon' : who(r, 2),
      can ? number(me, r, 'cap', 'Cap', cap, 50) : cap === null ? el('span', 'faint', 'none') : String(cap),
      alive === null ? el('span', 'faint', 'nobody near') : String(alive),
      n ? can ? [number(me, r, 'back', 'Back after at least', hours(n.backMin), 44), ' to ', number(me, r, 'to', 'Back after at most', hours(n.backMax), 44), ' h'] : hours(n.backMin) + ' to ' + hours(n.backMax) + ' h'
        : can ? [number(me, r, 'back', 'Back after', backOf(r), 50), ' min'] : r.protected ? '' : backOf(r) + ' min'];
  }

  function card(r, d, me) {
    var n = r.dungeon;
    function run(what) { return function () { me.send('dungeon ' + JSON.stringify([n.id, n.revision, n.runId, n.runRevision, what])); }; }
    var go = d.canGo && (n ? n.canGo : r.setting && r.setting.canGo) ? K.press('Go to it', function () { me.send('goto ' + JSON.stringify(r.key)); }) : null;
    if (n) {
      return K.sheet(n.name, 'dungeon, tier ' + n.tier, [
        K.pairs([['Now', STATUS[n.status] || n.status], ['Cap', n.cap + ', shared across its rooms'], ['Alive now', String(n.alive)],
          ['Hunt targets', n.required ? n.defeated + ' of ' + n.required + ' killed' : 'none'],
          n.cooldownEndsAt ? ['Back in', K.left(n.cooldownEndsAt, 'now')] : null]),
        K.line(go, d.admin && n.fill ? n.filling ? el('span', 'dim', 'Filling\u2026') : K.press('Fill it now', run('fill')) : null,
          d.admin && n.clear ? K.twice('Clear it', 'Press again: everything in it goes', run('clear')) : null)
      ]);
    }
    var set = r.setting && (r.setting.value.cap !== null || r.setting.value.returnMinutes !== null);
    return K.sheet(r.place, r.hold && r.place.indexOf(r.hold) < 0 ? r.hold : '', [
      K.pairs([['Who', who(r, 12)], ['Ground', K.cap(r.habitat)], ['Placed', String(r.placed)],
        r.protected ? ['Traders and drivers', String(r.protected)] : null, set ? ['Set by staff', 'yes'] : null]),
      K.line(go, set && editable(r, d) ? K.twice('Back to as written', 'Press again', function () {
        me.send('save', {revision: d.spawns.revision, habitats: [[r.key, null]], dungeons: []});
      }) : null)
    ]);
  }

  K.worldPage('spawns', function (d, me) {
    var v = d.spawns;
    if (!v) { K.show(K.none('The NPCs are not running on this server')); return; }
    var pick = v.rows.filter(function (r) { return r.key === picked; })[0] || v.rows[0];
    var box = K.search('Find a place', find, function (words) {
      find = words; clearTimeout(waiting);
      waiting = setTimeout(function () { ask(me, v.group, find, 0); }, 300);
    });
    box.maxLength = 120;
    function turn(words, to) { var b = K.press(words, function () { ask(me, v.group, v.query, to); }); b.disabled = to < 0 || to >= v.total; return b; }
    K.show(
      K.top(K.chips(GROUPS, v.group, function (g) { picked = ''; ask(me, g, find, 0); }), null, box, d.admin ? K.press('Save', function () { save(d, me); }, 'primary') : null),
      K.beside({wide: 1.4, parts: [v.rows.length ? K.table(['Place', 'Kind', 'Cap', 'Alive now', 'Back after'], v.rows.map(function (r) {
        return {on: r === pick, cells: cells(r, d, me), pick: function () { picked = r.key; me.draw(); }};
      })) : K.none('Nothing by that'),
      v.total > v.size ? K.line(turn('Previous', v.offset - v.size), el('span', 'dim', (v.offset + 1) + ' to ' + (v.offset + v.rows.length) + ' of ' + K.number(v.total)), turn('More', v.offset + v.size)) : null]},
      [pick ? card(pick, d, me) : null]));
  }, function (d, me) {
    if (d.said === 'Saved.') Object.keys(me.typed()).forEach(function (key) { me.type(key, undefined); });
  });
})();
