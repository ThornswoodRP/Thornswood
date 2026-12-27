'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Contracts: every contract written, signed or waiting.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function state(c) {
    return [c.signedAt ? el('span', 'ok', 'signed') : el('span', 'faint', 'waiting'),
      [c.mark, c.otherMark].filter(function (m, i, all) { return m && all.indexOf(m) === i; }).map(function (m) { return K.dot(m === 'kept' ? 'ok' : 'bad', m); })];
  }
  K.staffPage('contracts', function (d, me) {
    var rows = d.rows.filter(function (c) { return K.fits(me.at.find, [c.from, c.to, '#' + c.fromPid, '#' + c.toPid, 'no. ' + c.n, c.terms]); });
    var pick = rows.filter(function (c) { return c.n === me.at.n; })[0] || rows[0];
    var terms = pick && el('div', 'terms', pick.terms);
    K.show(
      K.line(K.search('Find a name or word', me.at.find, function (words) { me.set({find: words}); }), null, K.stat(d.rows.length + (d.rows.length === 1 ? ' contract' : ' contracts'))),
      K.beside({wide: 1.3, parts: [rows.length ? K.table(['Between', 'No.', 'When', 'State'], rows.map(function (c) {
        return {on: c === pick, pick: function () { me.set({n: c.n}); }, cells: [c.from + ' and ' + c.to, String(c.n), K.day(c.signedAt || c.at), state(c)]};
      })) : K.none(d.rows.length ? 'Nothing by that' : 'No contracts yet')]}, pick ? [K.sheet(pick.from + ' and ' + pick.to, 'no. ' + pick.n, [
        terms, K.line(K.theirs(pick.from, pick.fromPid)), K.line(K.theirs(pick.to, pick.toPid))
      ])] : null));
  });
  K.css('#' + K.ID + ' .terms{margin:8px 0;padding:12px 14px;border:1px solid var(--line2);border-radius:var(--round);white-space:pre-wrap;overflow-wrap:anywhere}');
})();
