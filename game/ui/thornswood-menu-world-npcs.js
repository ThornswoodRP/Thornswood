'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules, World NPCs: how strong each kind that stands outside the
  dungeons is, and how soon it is back. An empty box is what the world was built
  with. The server keeps one kind at a time (npc-population-policy.ts), so Save
  sends the changed ones one after another, each once the last is kept.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, find = '', group = 'all', picked = '', queue = [];
  var GROUPS = [['all', 'All'], ['enemy', 'Enemies'], ['animal', 'Animals']];
  var TIERS = [['', 'None'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']];
  var TEMPERS = [['', 'The game\'s own'], ['0', 'Never attacks'], ['1', 'Attacks if provoked'], ['2', 'Attacks on sight'], ['3', 'Attacks anybody']];
  // key, words, what the server keeps for 1 in the box, least, most
  var BOXES = [['healthMultiplier', 'Health multiplier', 0.01, 10, 10000], ['damageMultiplier', 'Damage multiplier', 0.01, 10, 10000],
    ['returnMinutes', 'Respawn (minutes)', 1, 1, 1440], ['extraCap', 'Additional creature cap', 1, 0, 1000]];

  function shown(r, key) {
    var v = (r.value || {})[key], b = BOXES.filter(function (x) { return x[0] === key; })[0];
    return v === null || v === undefined ? '' : String(b ? Math.round(v / b[2] * 100) / 100 : v);
  }
  function now(me, r, key) { var t = me.typed()[r.kind + ' ' + key]; return t === undefined ? shown(r, key) : t; }
  function changed(me, r) { return Object.keys(me.typed()).some(function (k) { return k.indexOf(r.kind + ' ') === 0; }); }
  function forget(me, kind) { Object.keys(me.typed()).forEach(function (k) { if (k.indexOf(kind + ' ') === 0) me.type(k); }); }

  /* One kind as the server takes it, or null after saying what is wrong with it. */
  function ruleOf(me, r) {
    var out = {tier: null, aggression: null}, ok = true;
    ['tier', 'aggression'].forEach(function (key) { var v = now(me, r, key); if (v !== '') out[key] = Number(v); });
    BOXES.forEach(function (b) {
      var raw = String(now(me, r, b[0])).trim(), n = Number(raw);
      if (!ok) return;
      if (raw === '') { out[b[0]] = null; return; }
      if (!isFinite(n) || n < b[3] || n > b[4] || b[2] === 1 && !Number.isInteger(n)) {
        me.no(K.cap(r.species) + ': ' + b[1].toLowerCase() + ' is from ' + b[3] + ' to ' + b[4] + '.'); ok = false; return;
      }
      out[b[0]] = b[2] === 1 ? n : Math.round(n * b[2] * 10000) / 10000;
    });
    return ok ? out : null;
  }
  function next(revision) {
    if (queue.length) K.net('/staffworld npcs save ' + revision + ' ' + queue[0][0] + ' ' + JSON.stringify(queue[0][1]));
  }
  function save(npc, me) {
    var rows = npc.kinds.filter(function (r) { return changed(me, r); }).map(function (r) { return [r.kind, ruleOf(me, r)]; });
    if (rows.some(function (r) { return !r[1]; })) return;
    queue = rows;
    next(npc.revision);
  }

  K.worldPage('npcs', function (d, me) {
    var npc = d.npcs;
    if (!npc) { K.show(K.none('The world\'s NPCs are not running on this server')); return; }
    var may = !!(d.admin && npc.editable), kinds = npc.kinds || [], words = find.toLowerCase().trim();
    var rows = kinds.filter(function (r) { return (group === 'all' || r.role === group) && (!words || (r.species + ' ' + r.role).toLowerCase().indexOf(words) >= 0); });
    var one = rows.filter(function (r) { return r.kind === picked; })[0] || rows[0];
    function box(r, key, empty) {
      var b = BOXES.filter(function (x) { return x[0] === key; })[0], f = me.field(r.kind + ' ' + key, b[1] + ' for ' + r.species, shown(r, key), key === 'returnMinutes' ? 64 : 58);
      f.placeholder = empty; f.disabled = !may; f.inputMode = 'numeric';
      return b[2] === 1 ? f : [f, el('span', 'dim', ' %')];
    }
    function list(r, key, words, choices) {
      var v = now(me, r, key);
      if (!may) return (choices.filter(function (c) { return c[0] === v; })[0] || choices[0])[1];
      return K.pickList(words + ' for ' + r.species, choices, v, function (n) { me.type(r.kind + ' ' + key, n === shown(r, key) ? undefined : n); me.draw(); });
    }
    var kept = {};
    (npc.protected || []).forEach(function (r) { kept[r.role] = (kept[r.role] || 0) + 1; });
    K.show(
      K.line(K.chips(GROUPS, group, function (g) { group = g; me.draw(); }), K.search('Find a kind', find, function (t) { find = t; me.draw(); }), null,
        may ? [me.unsaved(function () { return kinds.filter(function (r) { return changed(me, r); }).length; }), K.button('Undo', function () { queue = []; Object.keys(me.typed()).forEach(function (k) { me.type(k); }); me.draw(); }), K.button('Save', function () { save(npc, me); }, 'primary')]
          : K.dot('', 'Read only')),
      K.beside({wide: 1, parts: [rows.length ? K.table(['Kind', 'Placed', 'Health', 'Damage', 'Tier', 'Aggression', 'Back after, min', 'Cap'], rows.map(function (r) {
        return {on: r === one, pick: function () { picked = r.kind; me.draw(); }, cells: [K.cap(r.species), el('span', 'dim', K.number(r.placed)), box(r, 'healthMultiplier', '100'), box(r, 'damageMultiplier', '100'),
          list(r, 'tier', 'Tier', TIERS), list(r, 'aggression', 'Aggression', TEMPERS), box(r, 'returnMinutes', r.returns.join(' or ')), box(r, 'extraCap', 'own')]};
      })) : K.none('Nothing by that name')]},
      {fixed: 270, parts: [
        one ? K.sheet(K.cap(one.species), K.number(one.placed) + ' placed', [K.pairs([
          ['Kind', K.cap(one.role)], ['Built at tier', one.tiers.length ? one.tiers.join(', ') : 'none'], ['Back after', one.returns.join(' or ') + ' real minutes'], ['Added now', K.number(one.extra)]
        ]), may && Object.keys(one.value || {}).some(function (k) { return one.value[k] !== null; }) ? K.line(K.twice('Reset to defaults', 'Press again to reset', function () {
          forget(me, one.kind); K.net('/staffworld npcs reset ' + npc.revision + ' ' + one.kind);
        })) : null]) : null,
        K.heading('Protected, not editable'),
        K.table(['Who', 'How many'], Object.keys(kept).sort().map(function (role) { return [K.cap(role), K.number(kept[role])]; }))
      ]}));
  }, function (d, me) {
    if (!d.said) return;
    if (d.ok === false) { queue = []; return; }
    var done = queue.shift();
    if (done) { forget(me, done[0]); if (d.npcs) next(d.npcs.revision); }
  });
})();
