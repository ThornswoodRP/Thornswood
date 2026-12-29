'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Doors and rent: every claim with its rent and what is owed on
  it. Staff evict, change a rent, and settle or forgive a debt, each with a
  reason that goes in the staff log. A stall is let go on Claims, Stalls.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function nobody(name) { return name || el('span', 'faint', 'Nobody'); }
  function owed(r) { return r.owing.reduce(function (sum, x) { return sum + x.owed; }, 0); }
  /* A stall as a row like a building's. */
  function stallRow(x) {
    return {id: 'stall ' + x.id, stall: true, name: x.place, hold: x.hold, where: K.holdName(x.hold), by: x.name, pid: x.profile, rent: x.rent || 0, due: x.due || 0, owing: []};
  }
  function card(r, me) {
    function rent(n, title) {
      K.reasonAction(title, function (why) { K.officeSay('/rent building ' + r.id + ' ' + (n || '-') + ' ' + why); });
    }
    return K.sheet(r.name, r.where, [
      K.pairs([['Held by', nobody(r.by)], ['Rent', r.rent ? K.number(r.rent) + ' gold every 7 days' : el('span', 'faint', 'None')], r.rent && r.due ? ['Next due in', K.left(r.due, 'Due now')] : null]),
      r.stall ? K.line(K.staffHas('claims') ? K.press('End it on Claims, Stalls', function () { K.staffOpen('claims', {kind: 'stalls', id: r.id.slice(6)}, {find: '', hold: ''}); }) : null) : null,
      r.mine ? el('span', 'dim', 'Another officer sets your rent.') : r.by && !r.stall ? K.line(me.field('rent', 'Gold', 80), el('span', 'dim', 'gold every 7 days'), K.press('Set rent', function () {
        var n = Number(me.typed.rent);
        if (!me.typed.rent || !Number.isSafeInteger(n) || n < 1) { me.no('Rent is a whole number of gold.'); return; }
        rent(n, 'Change the rent on ' + r.name + ' to ' + K.number(n) + ' gold');
      }, 'primary'), r.rent ? K.press('No rent', function () { rent(0, 'Take the rent off ' + r.name); }) : null) : null,
      r.stall ? null : [el('div', 'lbl', 'Owed here'), r.owing.length ? K.table(['Who', 'Owed', {end: true, words: ''}], r.owing.map(function (x) {
        return [x.name, K.number(x.owed) + ' gold', x.mine ? el('span', 'dim', 'Another officer handles your debt.') : [
          K.press('Rent paid', function () { K.officeSay('/rent building ' + r.id + ' paid ' + x.pid + ' ' + x.owed); }),
          K.press('Forgive the debt', function () { me.why('Forgive ' + x.name + ' ' + K.number(x.owed) + ' gold on ' + r.name, 'forgive', {id: r.id, pid: x.pid}); }, 'bad')
        ]];
      })) : K.none('Nobody owes')]
    ], r.by && !r.stall ? K.press('Evict', function () { me.why('Evict ' + r.by + ' from ' + r.name, 'evict', {id: r.id}, 'Rent owed stays owed.'); }, 'bad') : null);
  }

  K.staffPage('rents', function (d, me) {
    var all = (d.rows || []).concat((d.stalls || []).map(stallRow)), show = me.at.show || 'all';
    var rows = all.filter(function (r) {
      return (show === 'all' || (show === 'rent' ? r.rent > 0 : owed(r) > 0)) && (!me.at.hold || r.hold === me.at.hold) &&
        K.fits(me.at.find, [r.name, r.where, r.by, '#' + r.pid].concat(r.owing.map(function (x) { return x.name; })));
    });
    var pick = rows.filter(function (r) { return r.id === me.at.id; })[0] || rows[0];
    K.show(
      K.line(K.chips([['all', 'Every claim, ' + all.length], ['rent', 'Rent'], ['debt', 'Debt']], show, function (k) { me.set({show: k}); }),
        me.choice('hold', 'Hold', K.holdsOf(all)), null, K.search('Find a place or holder', me.at.find, function (words) { me.set({find: words}); })),
      K.beside({wide: 1.3, parts: [rows.length ? K.table(['Place', 'Hold', 'Holder', 'Rent, 7 days', 'Due in', 'Owed'], rows.map(function (r) {
        var sum = owed(r);
        return {on: r === pick, pick: function () { me.typed = {}; me.set({id: r.id}); }, cells: [r.name, K.holdName(r.hold), nobody(r.by), r.rent ? K.number(r.rent) + ' gold' : el('span', 'faint', 'None'),
          r.rent && r.due ? K.left(r.due, 'Due now') : '', sum ? el('span', 'bad', K.number(sum)) : '0']};
      })) : K.none(all.length ? 'Nothing here' : 'Nothing is claimed')]}, pick ? [card(pick, me)] : null));
  });
})();
