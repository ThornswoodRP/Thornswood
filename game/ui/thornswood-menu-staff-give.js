'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Give back: what somebody lost, given back with a reason they
  are told, and everything given back so far. A gift worth more than the limit
  waits here for the Council (staff-gifts.ts).
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function gift(d, me) {
    var t = me.typed, item = me.field('item', 'Item name or ID', 200), look = item.oninput;
    var people = d.people.map(function (p) { return [String(p.pid), p.name + ' (' + p.pid + ')']; });
    // The matches are asked for as the name is typed, and what was picked before is let go.
    item.oninput = function () { look(); t.desc = ''; me.look({find: t.item}); };
    var exact = d.find === (t.item || '') ? d.items : [];
    return [K.heading('Give back'),
      K.line(me.choice('pid', 'Who', [['', 'Pick somebody']].concat(people)), item, me.field('n', 'How many', 80)),
      t.item && !t.desc ? exact.length ? K.box('chips', exact.map(function (x) {
        var b = el('button', 'chip', x.name + ' '); b.appendChild(el('span', 'faint', x.desc));
        b.onclick = function () { t.item = x.name; t.desc = x.desc; K.draw(true); };
        return b;
      })) : d.find === t.item ? K.none('No item by that name or ID') : null : null,
      K.line(me.field('why', 'Reason: they are told it with the item', 420), K.press('Give back', function () {
        var n = Number(t.n), one = exact.length === 1 ? exact[0].desc : '', what = t.desc || one, why = String(t.why || '').replace(/\|/g, ' ').trim();
        var no = !me.at.pid ? 'Pick somebody in the world.' : !t.item ? 'Name the item, or type its ID.' : !what ? 'Pick which item it is.'
          : !Number.isInteger(n) || n < 1 || n > 100000 ? 'How many is a whole number above 0.' : !why ? 'Give the reason: they are told it.' : '';
        if (no) { me.no(no); return; }
        K.confirmChoice('Give ' + K.number(n) + ' ' + t.item + ' back to ' + people.filter(function (p) { return p[0] === me.at.pid; })[0][1], why, function () {
          K.officeSay('/craftstaff give ' + me.at.pid + ' ' + n + ' ' + what + ' | ' + why);
          me.typed = {}; me.look({find: ''});
        });
      }, 'primary'))];
  }
  function waiting(w, council, me) {
    if (!w) return null;
    if (me.typed.limit === undefined) me.typed.limit = String(w.limit);
    return [K.heading('Waiting for the Council'), w.error ? el('div', 'said no', w.error) : null,
      w.asks.length ? K.table(['When', 'To', 'Item', {end: true, words: 'How many'}, 'Reason', 'Asked by', {end: true, words: ''}], w.asks.map(function (a) {
        return [K.day(a.at), a.name, a.item, K.number(a.count), el('span', 'dim', a.why), a.by, !council ? '' : a.here
          ? [K.press('Yes', function () { me.send('yes', {id: a.id}); }, 'primary'), K.press('No', function () { me.send('no', {id: a.id}); }, 'bad')]
          : [el('span', 'faint', 'not in the world '), K.press('No', function () { me.send('no', {id: a.id}); }, 'bad')]];
      })) : K.none('Nothing waits'),
      K.line(el('span', 'dim', 'A gift needs a Council yes over'), council ? me.field('limit', 'Limit', 80) : K.number(w.limit), el('span', 'dim', 'gold'), council ? K.press('Save', function () {
        var n = Number(me.typed.limit);
        if (!me.typed.limit || !Number.isSafeInteger(n) || n < 0) { me.no('The limit is a whole number of gold.'); return; }
        me.send('limit', {n: n});
      }) : null)];
  }

  K.staffPage('give', function (d, me) {
    if (me.pick.pid) { me.at.pid = String(me.pick.pid); delete me.pick.pid; }
    var rows = d.history.filter(function (r) { return K.fits(me.at.find, [r.who, '#' + r.pid, r.name, r.why, r.by]); });
    K.show(gift(d, me), waiting(d.waits, d.council, me),
      K.heading('Given back'), K.line(K.search('Find a name or item', me.at.find, function (words) { me.set({find: words}); })),
      rows.length ? K.table(['When', 'To', 'Item', {end: true, words: 'How many'}, 'Reason, told to them', 'By', {end: true, words: ''}], rows.map(function (r) {
        return [K.day(r.at), r.who, r.name, r.count ? K.number(r.count) : '', el('span', 'dim', r.why), r.by, K.theirs(r.who, r.pid)[1]];
      })) : K.none(d.history.length ? 'Nothing by that' : 'Nothing was given back yet'));
  });
})();
