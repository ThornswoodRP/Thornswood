'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Trade log: every trade and every move of gold (ledger.ts), as
  the site keeps it, and how much gold in one hand-over is flagged.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;
  var KINDS = [['', 'Everything'], ['trade', 'People'], ['sale', 'Company sales'], ['take', 'Taken'], ['drop', 'Dropped'], ['put', 'Stored'], ['takeback', 'Taken back'], ['staff', 'By staff'], ['theft', 'Stolen']];
  var DAYS = [['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']];

  function who(p, or) { return p ? K.numbered(p.name || 'Somebody', p.pid) : or || ''; }
  function things(list) { return (list || []).map(function (x) { return x.c + ' ' + (x.n || x.desc); }).join(', '); }

  K.staffPage('trades', function (d, me) {
    if (d.error && d.flag === undefined) { K.show(el('div', 'said no', d.error)); return; }
    var results = el('div'), rows = d.rows;
    // Clear the old search while typing without replacing the focused input. Only a committed edit asks the site.
    var find = K.search('Name, item or number', me.typed.q === undefined ? me.pick.q : me.typed.q, function (words) {
      me.typed.q = words;
      showResults();
    });
    function showResults() {
      results.textContent = '';
      if (find.value.trim() !== (me.pick.q || '')) { results.appendChild(K.none('Press Enter to search.')); return; }
      if (d.error) { results.appendChild(el('div', 'said no', d.error)); return; }
      results.appendChild(!rows ? K.none('Reading\u2026') : rows.length ? K.table(['When', 'From', 'To', 'What', {end: true, words: 'Gold'}, 'Where'], rows.map(function (r) {
        var back = [things(r.backThings), r.backGold ? K.number(r.backGold) + ' gold' : ''].filter(Boolean).join(', ');
        return [el('span', 'dim', K.day(r.at)), who(r.from, r.source), who(r.to, r.source),
          [things(r.things) || (r.gold ? '' : (KINDS.filter(function (k) { return k[0] === r.kind; })[0] || ['', ''])[1]), back ? el('span', 'dim', ' for ' + back) : null],
          r.gold ? [r.flagged ? K.dot('bad', 'flagged') : null, ' ', K.number(r.gold)] : '', el('span', 'dim', r.where)];
      })) : K.none('Nothing here'));
      if (d.more) results.appendChild(K.none('There is more. Type a name, or pick a shorter time.'));
    }
    showResults();
    find.onchange = function () { me.look({q: String(me.typed.q || '').trim()}); };
    if (me.typed.flag === undefined) me.typed.flag = String(d.flag);
    K.show(
      K.line(K.chips(KINDS, me.pick.kind || '', function (k) { me.look({kind: k}); }), K.chips([['flagged', 'Flagged']], me.pick.flagged ? 'flagged' : '', function () { me.look({flagged: !me.pick.flagged}); }), null,
        me.choice('days', 'How far back', DAYS, function (n) { me.look({days: Number(n)}); }), find),
      results,
      K.line(el('span', 'dim', 'Flag a gift of'), me.field('flag', 'Gold', 80), el('span', 'dim', 'gold or more'), K.press('Save', function () {
        var n = Number(me.typed.flag);
        if (!me.typed.flag || !Number.isSafeInteger(n) || n < 0) { me.no('The flag is a whole number of gold.'); return; }
        me.send('flag', {n: n});
      })));
  });
})();
