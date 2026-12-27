'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules, Player base: the health, magicka and the rest a character has
  before anything is added, for every race or for one.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, race = '*';

  function page() { return S.view && S.view.playerBase; }
  function idOf(key) { return JSON.stringify([race, key]); }
  var draft = K.settingsDraft('player-base', page, function (revision, edits) {
    var list = edits.map(function (e) { return JSON.parse(e[0]).concat([e[1]]); });
    var bad = list.filter(function (e) {
      var f = page().fields.filter(function (x) { return x.key === e[1]; })[0];
      return !f || e[2] !== null && (!Number.isFinite(e[2]) || e[2] < f.min || e[2] > f.max);
    })[0];
    if (bad) {
      var f = page().fields.filter(function (x) { return x.key === bad[1]; })[0];
      K.settingsTold(f ? f.label + ' is from ' + f.min + ' to ' + f.max + '.' : 'That value is not known here.', 'no');
      return '';
    }
    return '/menustaff playerbase ' + revision + ' ' + encodeURIComponent(JSON.stringify(list));
  });

  /* The skills that add to the values here, as this character's own tree has them. */
  var ADDS = ['vitality', 'fortitude', 'endurance', 'vigor', 'capacity', 'clarity', 'agility', 'burden', 'might'];
  function onTop() {
    var skills = {};
    ((S.character && S.character.treeBranches) || []).forEach(function (b) { b.groups.forEach(function (g) { g.skills.forEach(function (s) { skills[s.key] = s; }); }); });
    var rows = ADDS.filter(function (key) { return skills[key]; }).map(function (key) { return [skills[key].name + ', a point', skills[key].perPoint]; });
    return rows.length ? [K.heading('What comes on top (not base)'), K.table(['From', 'Adds'], rows)] : [];
  }

  function view() {
    var p = page();
    if (!p) return;
    draft.open();
    var one = p.races.filter(function (r) { return r.desc === race; })[0];
    if (!one) race = '*';
    var stored = one ? one.overrides : p.global;
    function kept(key) { return K.own(stored, key) ? stored[key] : null; }
    function set(key, value) { draft.set(idOf(key), value, kept(key)); }
    function today(key) {
      if (!one) return K.own(p.global, key) ? K.fmt(p.global[key]) : 'the race\'s own';
      return one.value[key] === null ? 'the game\'s own' : K.fmt(one.value[key]);
    }
    var missing = [['carryWeight', 'Carry weight'], ['speedMult', 'Move speed']].filter(function (r) { return !p.fields.some(function (f) { return f.key === r[0]; }); });
    K.show(
      draft.bar(null, function () { p.fields.forEach(function (f) { set(f.key, null); }); }),
      K.beside([
        K.heading('Base values'),
        K.line(el('span', 'dim', 'For'), K.pickList('Race', [['*', 'Every race']].concat(p.races.map(function (r) { return [r.desc, r.name]; })), race, function (r) { race = r; K.draw(true); })),
        K.table(['Value', 'Today', 'Set it to'], p.fields.map(function (f) {
          var box = el('input', 'num'), v = draft.value(idOf(f.key), kept(f.key));
          box.type = 'number'; box.step = 'any'; box.min = String(f.min); box.max = String(f.max);
          box.value = v === null ? '' : String(v); box.placeholder = 'default'; box.disabled = draft.locked();
          box.setAttribute('aria-label', f.label);
          box.oninput = function () { set(f.key, box.validity && box.validity.badInput ? NaN : box.value === '' ? null : Number(box.value)); };
          return [f.label, el('span', 'dim', today(f.key)), box];
        }).concat(missing.map(function (r) { return [r[1], el('span', 'dim', 'the game\'s own'), el('span', 'faint', 'needs a newer server')]; })))
      ], [one ? [
        K.heading(one.name + ', as the game has it'),
        K.table(['Value', {end: true, words: 'The race\'s own'}], p.fields.map(function (f) { return [f.label, one.original[f.key] === null ? el('span', 'dim', 'the game\'s own') : K.fmt(one.original[f.key])]; }))
      ] : [], onTop()]));
  }

  K.page({
    name: 'race-base', views: {'via:playerBase': view},
    discard: function (key) { if (key === 'player-base') draft.forget(); }
  });
})();
