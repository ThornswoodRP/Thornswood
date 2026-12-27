'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World, Patrols: the roads the Thalmor walk, and how many at once. The
  roads and their numbers are thalmor-patrols.ts's; it reads them when the
  gamemode loads, so a save counts from the next restart.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, picked = '', adding = null;
  var LIMITS = [
    ['most', 'Roads at once, at most', 'roads', 0, 10], ['returnMinutes', 'Back after dying', 'minutes', 1, 1440], ['leash', 'Strays from its point', 'units', 256, 8192]
  ];

  function send(p, change) { return K.net('/staffworld patrols save ' + p.revision + ' ' + JSON.stringify(change)); }
  function whole(me, words, raw, min, max) {
    var n = Number(raw);
    if (String(raw).trim() && Number.isInteger(n) && n >= min && n <= max) return n;
    me.no(words + ' is a whole number from ' + min + ' to ' + max + '.');
    return null;
  }
  function typedOr(me, key, now) { var t = me.typed()[key]; return t === undefined ? now : t; }
  function box(me, key, words, now, min, max, may) {
    var b = me.field(key, words, now, 70);
    b.type = 'number'; b.min = min; b.max = max; b.step = 1; b.disabled = !may;
    return b;
  }

  function save(p, me) {
    var next = {on: typedOr(me, 'on', p.on), stageMost: {}}, ok = true;
    LIMITS.forEach(function (l) { if (ok) { next[l[0]] = whole(me, l[1], typedOr(me, l[0], p[l[0]]), l[3], l[4]); ok = next[l[0]] !== null; } });
    if (!ok) return;
    var tier = typedOr(me, 'tier', p.tier === null ? '' : String(p.tier));
    next.tier = tier === '' ? null : Number(tier);
    p.stages.forEach(function (s) {
      var now = K.own(p.stageMost, s.id) ? p.stageMost[s.id] : '', most = typedOr(me, 'stage ' + s.id, now);
      if (!ok || String(most).trim() === '') return;
      next.stageMost[s.id] = whole(me, 'Roads at ' + s.name, most, 0, 10);
      ok = next.stageMost[s.id] !== null;
    });
    if (ok) send(p, ['global', next]);
  }
  function limits(p, me, may) {
    var tiers = [['', 'Their own'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], tier = typedOr(me, 'tier', p.tier === null ? '' : String(p.tier));
    return [
      K.heading('Limits'),
      K.table(['', '', ''], LIMITS.map(function (l) { return [l[1], box(me, l[0], l[1], p[l[0]], l[3], l[4], may), el('span', 'dim', l[2])]; }).concat([[
        'Fights at tier', may ? K.pickList('Fights at tier', tiers, tier, function (t) { me.type('tier', t === (p.tier === null ? '' : String(p.tier)) ? undefined : t); me.draw(); }) : tier || 'Their own', ''
      ]])),
      K.heading('By war stage'),
      K.table(['Stage', 'Roads at most'], p.stages.map(function (s) {
        var b = box(me, 'stage ' + s.id, s.name + ' road cap', K.own(p.stageMost, s.id) ? p.stageMost[s.id] : '', 0, 10, may);
        b.placeholder = 'any';
        return [[s.name, s.id === p.stage ? K.dot('gold', 'now') : null], b];
      }))
    ];
  }

  function road(p, r, me, may) {
    var on = 'road ' + r.id + ' on', back = 'road ' + r.id + ' back', reach = 'road ' + r.id + ' reach', at = may && typedOr(me, on, r.on);
    return K.sheet(r.name, r.id, [
      K.pairs([
        ['Walks', may ? K.toggle('Enable ' + r.name, at, function (now) { me.type(on, now === r.on ? undefined : now); me.draw(); }) : r.on ? 'yes' : 'no'],
        ['Back after', [box(me, back, r.name + ' return time', r.returnMinutes, 1, 1440, may), el('span', 'dim', ' minutes')]],
        ['Strays by', [box(me, reach, r.name + ' leash', r.leash, 256, 8192, may), el('span', 'dim', ' units')]]
      ]),
      may ? K.line(K.press('Save road', function () {
        var b = whole(me, 'Back after', typedOr(me, back, r.returnMinutes), 1, 1440), l = b === null ? null : whole(me, 'Strays by', typedOr(me, reach, r.leash), 256, 8192);
        if (l !== null) send(p, ['road', r.id, {on: at, returnMinutes: b, leash: l}]);
      }), r.points < 4 ? K.press('Add a point where I stand', function () { send(p, ['point', r.id]); }) : '') : null
    ]);
  }
  /* A new road is walked by staff: its first point, then up to three more, then it is saved. */
  function newRoad(p) {
    var d = p.draft;
    if (d) return K.sheet(d.name, 'new, ' + d.points + (d.points === 1 ? ' point' : ' points') + ' of 4', [K.line(
      d.points < 4 ? K.press('Add a point where I stand', function () { send(p, ['draftpoint']); }) : '',
      d.points >= 2 ? K.press('Save the road', function () { send(p, ['draftsave']); }) : '',
      K.press('Throw it away', function () { send(p, ['draftcancel']); }, 'bad'))]);
    if (!adding) return null;
    function field(key, words) {
      var b = el('input'); b.setAttribute('aria-label', words); b.placeholder = words; b.value = adding[key];
      b.oninput = function () { adding[key] = b.value; };
      return b;
    }
    return K.sheet('New road', '', [
      K.line(field('name', 'Name'), field('id', 'Short name, like pale-road')),
      K.line(K.press('Start it where I stand', function () {
        if (!adding.name.trim() || !/^[a-z0-9-]{1,32}$/.test(adding.id.trim())) { K.told('Give it a name, and a short name of small letters, numbers and dashes.', 'no'); return; }
        send(p, ['draft', adding.id.trim(), adding.name.trim()]); adding = null;
      }), K.press('Cancel', function () { adding = null; K.draw(true); }))
    ]);
  }

  K.worldPage('patrols', function (d, me) {
    var p = d.patrols;
    if (!p || p.error) { K.show(K.none(p && p.error || 'The patrols are not running on this server')); return; }
    var may = !!(p.editable && d.admin), roads = p.roads || [], on = typedOr(me, 'on', p.on);
    var one = roads.filter(function (r) { return r.id === picked; })[0] || roads[0];
    K.show(
      K.line(
        may ? K.toggle('Patrols out', on, function (now) { me.type('on', now === p.on ? undefined : now); me.draw(); }) : '', el('span', 'dim', may || on ? 'Patrols out' : 'Patrols are off'),
        p.revision === p.activeRevision ? '' : K.dot('gold', 'Saved, counts from the next restart'), null,
        may ? [me.unsaved(), K.button('Undo', function () { Object.keys(me.typed()).forEach(function (k) { me.type(k); }); me.draw(); }), K.button('Save', function () { save(p, me); })] : ''),
      K.beside({wide: 1.4, parts: [
        roads.length ? K.table(['Road', 'Points', 'Members', 'Back after', 'Out now'], roads.map(function (r) {
          return {on: r === one, pick: function () { picked = r.id; me.draw(); }, cells: [r.name, r.points, r.members === null ? el('span', 'faint', 'unknown') : r.members,
            r.returnMinutes + ' min', r.active ? el('span', 'ok', 'yes') : el('span', 'faint', 'no')]};
        })) : K.none('No roads yet'),
        one ? road(p, one, me, may) : null,
        may ? newRoad(p) : null,
        may && !p.draft && !adding ? K.line(K.button('Add a road', function () { adding = {id: '', name: ''}; me.draw(); })) : null
      ]}, limits(p, me, may)));
  }, function (d, me) {
    if (d.ok !== false && d.said) Object.keys(me.typed()).forEach(function (k) { me.type(k); });
  });
})();
