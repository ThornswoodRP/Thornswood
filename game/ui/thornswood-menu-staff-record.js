'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Record: what staff did, to whom and why, and what was written
  down about one character, in the world or not. You, Records is the same
  record, on thornswood-menu-records.js.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function link(me, name, pid) {
    if (!name || !pid) return name || '';
    var b = K.press('', function () { me.look({pid: pid}); });
    b.textContent = name;
    return [b, el('span', 'dim', ' ' + pid)];
  }
  function person(p, me) {
    var d = p.data;
    if (!d) return K.none(p.error);
    function n(v) { return Number.isFinite(v) ? K.number(v) : null; }
    var holds = Object.keys(d.holds || {}).filter(function (h) { return d.holds[h] > 0; }).sort(function (a, b) { return d.holds[b] - d.holds[a]; });
    return [K.pairs([
      ['Caught from the water', d.fish], ['Ore mined', d.ore], ['Crops harvested', d.crops], ['Carcasses dressed', d.carcasses], ['Potions and poisons made', d.potions],
      ['Sold by hand', d.sold, d.saleGold], ['Sold from stalls', d.stallSold, d.stallGold], ['Deaths', d.deaths]
    ].filter(function (r) { return n(r[1]) !== null; }).map(function (r) {
      return [r[0], [n(r[1]), r[2] ? el('span', 'dim', ', ' + K.number(r[2]) + ' gold') : null, r[0] === 'Deaths' && d.lastDeath ? el('span', 'dim', ', last in ' + K.holdName(d.lastDeath)) : null]];
    })), holds.length ? [K.heading('Time in each hold'), K.table(['Hold', 'Time'], holds.map(function (h) { return [h === 'elsewhere' ? 'Elsewhere' : K.holdName(h), K.lasts(d.holds[h])]; }))] : null];
  }

  K.staffPage('record', function (d, me) {
    function same(list) { return list.map(function (x) { return [x, K.cap(x)]; }); }
    function names(list) { return list.map(function (x) { return [x, x]; }); }
    ['did', 'staff', 'days'].forEach(function (k) { me.at[k] = me.pick[k] === undefined ? k === 'days' ? '7' : '' : String(me.pick[k]); });
    function read() {
      var n = Number(String(me.typed.pid || '').replace('#', ''));
      if (!Number.isSafeInteger(n) || n < 1) { me.no('Type a character\u2019s number.'); return; }
      me.look({pid: n});
    }
    var number = me.field('pid', 'Character number', 140), p = d.person;
    number.onkeydown = function (ev) { if (ev.key === 'Enter') read(); };
    K.show(
      K.line(me.choice('did', 'Action', [['', 'Every action']].concat(same(d.dids)), function (v) { me.look({did: v}); }),
        me.choice('staff', 'Staff member', [['', 'Every staff member']].concat(names(d.staff)), function (v) { me.look({staff: v}); }),
        me.choice('days', 'How far back', [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last year']], function (v) { me.look({days: Number(v)}); }), null,
        K.search('Find a person', me.pick.find, function (words) { me.look({find: words}); })),
      K.beside({wide: 2, parts: [d.rows.length ? K.table(['When', 'Staff', 'Did', 'To', 'Why'], d.rows.map(function (r) {
        return [el('span', 'dim', K.day(r.at)), r.by, K.cap(r.did) + (r.minutes ? ', ' + K.lasts(r.minutes * 60000) : ''), link(me, r.who, r.pid), el('span', 'dim', r.why)];
      })) : K.none('Nothing here'), d.found > d.rows.length ? K.none('The newest ' + d.rows.length + ' of ' + K.number(d.found) + '.') : null,
      d.bad ? K.none(d.bad + (d.bad === 1 ? ' line' : ' lines') + ' of the staff log could not be read.') : null]},
      [K.heading('A character\u2019s record'), K.line(number, K.press('Read', read)),
        p ? K.sheet(p.name || 'Number ' + p.pid, [p.name ? String(p.pid) : '', p.name ? el('span', p.on ? 'ok' : 'faint', p.on ? ' in the world' : ' not in the world') : ''], [person(p, me)]) : null]));
  });
})();
