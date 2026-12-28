'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Body: the needs, with what each is doing to you and what fills it, and
  Health, the wounds, illness and effects on you. All of it is what the server
  counts, sent again every few seconds while either page is open.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var NEEDS = [['food', 'Hunger', ''], ['drink', 'Thirst', 'magicka'], ['rest', 'Rest', 'stamina'], ['temp', 'Warmth', 'health']];
  var open = '';
  function list(v) { return Array.isArray(v) ? v : []; }
  /* What is on you, as [what, what it does, time left]. */
  function onYou(ended) {
    return list((S.character.body || {}).on).map(function (e) {
      return [e.name, [K.valueWords(e.gives, true), e.does].filter(Boolean).join(', '), e.until ? K.left(e.until, ended) : ''];
    });
  }
  function needs() {
    var b = S.character.body || {}, rows = [];
    NEEDS.forEach(function (n) {
      var need = (b.needs || {})[n[0]];
      if (!need) return;
      var toggle = function () { open = open === n[0] ? '' : n[0]; K.draw(true); };
      var bar = K.meter(need.value, need.band === 'fine' ? n[2] : need.band === 'weary' ? 'low' : 'warn');
      var button = K.press('Fills it', toggle, open === n[0] ? 'primary' : '');
      button.setAttribute('aria-expanded', open === n[0] ? 'true' : 'false');
      button.setAttribute('aria-label', 'What fills ' + n[1]);
      rows.push([n[1], [bar, need.word + ' \u00b7 ' + Math.floor(need.value)], el('span', 'bad', K.valueWords(need.costs, true)), button]);
      if (open === n[0]) rows.push({on: true, cells: ['', K.box('chips', list(need.fills).map(function (f) { return K.stat([f[0], el('span', 'ok', f[1])]); })), null, null]});
    });
    var table = K.table(['Need', '', 'Doing to you', {end: true}], rows);
    // The row of what fills a need runs across the table.
    var wide = table.querySelector('tr.picked');
    if (wide) { wide.children[1].colSpan = 3; wide.children[3].remove(); wide.children[2].remove(); }
    var on = onYou('ends now');
    K.show(K.beside({wide: 1.3, parts: [K.heading('Needs'), b.survivalPaused ? el('div', 'dim', 'Paused') : null, table]},
      [K.heading('On you'), on.length ? K.table(['Effect', 'Does', 'Time left'], on) : K.none('Nothing')]));
  }
  function health() {
    var b = S.character.body || {}, h = b.hurt || {}, wounds = list(h.wounds), ills = list(h.ills), on = onYou('now'), size = S.build || {};
    var treat = wounds.length || ills.length ? K.press('Tend to wounds', function () { K.close(''); K.net('/treat me'); }, 'primary') : null;
    K.show(K.beside([
      K.heading('Wounds'), wounds.length ? K.table(['Where', 'What', 'Treated', 'Fever risk'], wounds.map(function (w) {
        return [w.where, w.what, w.treated ? el('span', 'ok', K.cap(w.treated)) : el('span', 'bad', 'No'), w.risk ? w.risk + '%' : ''];
      })) : K.none('None'),
      treat ? K.line(treat) : null,
      K.heading('Illness'), ills.length ? K.table(['What', 'Doing to you', 'Clears'], ills.map(function (i) {
        return [i.name + (i.bad ? ', bad' : ''), el('span', 'bad', K.valueWords(i.gives, true)), i.until ? K.left(i.until, 'Now') : 'When cured'];
      })) : K.none('None'),
      K.heading('Effects'), on.length ? K.table(['Effect', 'Does', 'Ends'], on) : K.none('None')
    ], [K.heading('Body'), K.pairs([
      size.height ? ['Height', size.height.toFixed(2)] : null,
      Number.isFinite(size.weight) ? ['Weight', Math.round(size.weight)] : null,
      Number.isFinite(size.carrying) ? ['Carrying', Math.round(size.carrying) + (size.most ? ' of ' + Math.round(size.most) : '')] : null
    ])]));
  }
  /* How big somebody is and what they carry, from the game (thornswood-front.js). */
  function build(size) {
    if (JSON.stringify(size) === JSON.stringify(S.build)) return;
    S.build = size;
    K.draw();
  }
  K.page({
    name: 'body', api: {build: build}, views: {'from:needs': needs, 'from:health': health},
    drawnFrom: function (t) { return t.source === 'needs' || t.source === 'health' ? {data: [S.character.body, S.build]} : null; }
  });
})();
