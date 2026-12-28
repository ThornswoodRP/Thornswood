'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Class and profession: the ranks and the work towards the next, the
  trades a Master taught, and changing either for skill points.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, cap = K.cap;

  function list(v) { return Array.isArray(v) ? v : []; }
  /* "142 of 400 to Expert", with its bar; empty where there is nothing further to climb. */
  function climb(key, where) {
    var p = (S.character.progress || {})[key];
    if (!p) return '';
    return [K.meter(100 * p.done / p.need), K.number(p.done) + ' of ' + K.number(p.need) + (where ? ' to ' + cap(p.next) : '')];
  }
  function classCard() {
    var c = S.character, row = K.named('class', c['class']);
    if (!row) return K.none('None yet');
    var rank = K.rankOf(row.key), to = climb(row.key, true);
    var taught = list((c.apprentice || {}).by).filter(function (r) { return r.kind === 'class'; });
    return K.sheet(row.name, rank, [K.pairs([['Rank', to || rank || 'Novice']].concat(taught.map(function (r) {
      return ['Second class', K.halfName(r.half) + ' \u00b7 ' + (K.rankOf(r.half) || 'Novice') + ', taught by ' + r.name];
    })))]);
  }
  function weave() {
    var c = S.character;
    return K.chips([['warmth', 'Warmth'], ['armour', 'Hidden armour']], c.weave, function (key) { if (key !== c.weave) K.pick('weave ' + key); });
  }
  function professionCard() {
    var c = S.character, row = K.named('profession', c.profession);
    if (!row) return K.none('None yet');
    var sister = c.apprentice && c.apprentice.sister;
    var halves = c.half ? [c.half] : list(c.schools);
    var other = c.half && (row.subs || []).map(function (h) { return h.key; }).filter(function (k) { return k !== c.half; })[0];
    function how(key) { var to = climb(key); return [K.halfName(key) + (key === c.half ? '' : ' \u00b7 ' + (K.rankOf(key) || 'Novice')), to ? [' \u00b7 '].concat(to) : '']; }
    return K.sheet(row.name, halves.map(function (h) { return [K.halfName(h), K.rankOf(h)].filter(Boolean).join(', '); }).join('; '), [K.pairs(
      (c.half ? [['Your half', how(c.half)]] : halves.map(function (h, i) { return [i ? '' : 'Your schools', how(h)]; })).concat([
        other ? ['Sister half', how(other).concat(sister && sister.half === other ? K.dot('gold', 'waiting for a Master') : '')] : null,
        row.master ? ['At Master', row.master] : null,
        c.weave ? ['Your garments', weave()] : null
      ]))]);
  }
  function secondaries() {
    var a = S.character.apprentice || {}, by = list(a.by).filter(function (r) { return r.kind === 'outside'; });
    return [K.heading('Secondary professions, ' + by.length + ' of ' + (Number(a.of) || 2)),
      by.length ? K.table(['Half', 'Rank', 'Taught by'], by.map(function (r) {
        var prof = K.tables().profession.rows.filter(function (p) { return (p.subs || []).some(function (h) { return h.key === r.half; }); })[0];
        return [K.halfName(r.half) + (prof ? ' (' + prof.name + ')' : ''), K.rankOf(r.half) || 'Novice', r.name];
      })) : K.none('None')];
  }

  /* The box a class or a profession is picked in, the first time and every change. */
  function choose(kind, cost) {
    var c = S.character, mine = c[kind], old = K.named(kind, mine), key = '', halves = [];
    var rows = K.tables()[kind].rows, word = kind === 'class' ? 'class' : 'profession';
    K.ask(mine ? 'Change ' + word : 'Choose your ' + word, function (ready) {
      var box = el('div', 'choices');
      function draw() {
        var row = rows.filter(function (r) { return r.key === key; })[0], want = row && row.pick || 1;
        box.textContent = '';
        box.appendChild(K.chips(rows.filter(function (r) { return kind === 'profession' || r.key !== mine; }).map(function (r) { return [r.key, r.name]; }), key, function (k) {
          key = k; halves = []; draw();
        }));
        if (row) box.appendChild(el('div', 'dim', row.desc));
        if (row && row.subs) {
          var subs = K.chips(row.subs.map(function (h) { return [h.key, h.name]; }), '', function (k) {
            var at = halves.indexOf(k);
            if (at >= 0) halves.splice(at, 1); else halves.push(k);
            if (halves.length > want) halves.shift();
            draw();
          });
          Array.from(subs.children).forEach(function (b) {
            var on = halves.indexOf(b.getAttribute('data-chip')) >= 0;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          box.appendChild(subs);
        }
        var chosen = row && (!row.subs || halves.length === want);
        var same = kind === 'profession' && key === mine && halves.slice().sort().join() === (c.half ? [c.half] : list(c.schools)).slice().sort().join();
        if (old && chosen && !same) {
          var gone = kind === 'profession' && key === mine && c.half ? K.halfName(c.half) : old.name;
          box.appendChild(el('div', 'bad', gone + ' is gone for good.'));
        }
        if (cost) box.appendChild(el('div', '', 'Costs ' + points(cost) + '.'));
        ready(!!chosen && !same);
      }
      draw();
      return box;
    }, mine ? 'Change' : 'Choose', function () {
      K.pick((mine ? 'change' + kind : kind) + ' ' + key + (halves.length ? ' ' + halves.join(',') : ''));
    });
  }
  function points(n) { return n + ' skill point' + (n === 1 ? '' : 's'); }
  function cost(n) { return n ? points(n) : el('span', 'ok', 'free'); }
  /* Both changes, with what each costs: here, and under the skill tree's unlocks. */
  function changes() {
    var c = S.character, info = c.changeChoices || {}, have = Number(c.points) || 0;
    var rows = [['class', 'Class'], ['profession', 'Profession']].map(function (r) {
      var kind = r[0], i = info[kind];
      if (!i) return null;
      var price = c[kind] ? i.cost : 0;
      var b = K.press(!c[kind] ? 'Choose' : price ? 'Change for ' + price + ' points' : 'Change ' + kind, function () { choose(kind, price); }, c[kind] ? '' : 'primary');
      b.disabled = have < price || K.picking();
      return [r[1], el('span', 'dim', i.used), cost(price), i.then === undefined ? '' : el('span', 'dim', points(i.then)), b];
    }).filter(Boolean);
    return rows.length ? [K.heading('Change'), K.table(['', 'Changes made', 'This change', 'The one after', {end: true}], rows)] : [];
  }
  function view() {
    var have = Number(S.character.points) || 0;
    K.show(K.beside(
      { least: 31, parts: [K.heading('Class'), classCard(), K.heading('Profession'), professionCard()] },
      { least: 31, parts: [secondaries(), changes(), have ? K.line(K.dot('gold', points(have) + ' to spend')) : null] }));
  }

  K.css('#ts-menu .choices{display:flex;flex-direction:column;gap:10px}#ts-menu .choices .chips{flex-wrap:wrap}');
  K.share({changes: changes, points: points});
  K.page({
    name: 'class and profession', views: {'from:class': view},
    drawnFrom: function (t) {
      var c = S.character;
      return t.source === 'class' ? {data: [c['class'], c.profession, c.half, c.schools, c.ranks, c.progress, c.apprentice, c.changeChoices, c.points, c.weave, c.note, K.picking()]} : null;
    }
  });
})();
