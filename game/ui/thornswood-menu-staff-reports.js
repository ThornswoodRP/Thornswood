'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Reports: calls for help and reports, who has taken each, and
  what was said around it. The site keeps them (staff-people.ts asks it).
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function stateOf(r) { return !r.state || r.state === 'new' ? 'open' : r.state === 'taken' ? 'taken' : 'closed'; }
  function kind(r) { return r.kind === 'help' ? 'Call for help' : 'Report'; }
  function act(what, r, words) { K.net('/staffpage ' + encodeURIComponent(JSON.stringify({do: 'report', act: what, id: r.id, revision: r.revision, text: words || ''}))); }

  function card(r, d, me) {
    var seen = d.detail && d.detail.id === r.id ? d.detail : null, open = stateOf(r) !== 'closed', mine = r.owned || !r.claimedBy;
    return K.sheet(kind(r) + ' from ' + r.name, K.day(r.at), [
      K.pairs([
        r.target ? ['About', K.numbered(r.target, r.targetProfile)] : null, ['Said', r.title], r.cell ? ['Where', r.cell] : null,
        r.targetPlace && r.targetPlace.cell ? ['They were', r.targetPlace.cell] : null, r.claimedBy ? ['Taken by', r.claimedBy] : null
      ]),
      K.line([
        open && !r.claimedBy && K.press('Take it', function () { act('claim', r); }, 'primary'),
        open && mine && K.press('Reply', function () { K.reasonAction('Reply to ' + r.name, function (words) { act('reply', r, words); }); }),
        r.profile > 0 && K.press('Go to them', function () { K.net('/goto #' + r.profile); }),
        r.targetProfile > 0 ? K.theirs(r.target, r.targetProfile)[0] : null,
        open && mine && K.press('Close', function () { K.confirmChoice('Close this report', r.title, function () { act('close', r); }); })
      ].filter(Boolean)),
      seen && seen.replies.length ? [K.heading('Replies'), K.table(['By', 'Said'], seen.replies.map(function (x) { return [x.by, x.text]; }))] : null,
      seen && seen.chat.length ? [K.heading('Said near them'), K.table(['When', 'Who', 'Said'], seen.chat.map(function (x) { return [K.day(x.at), K.numbered(x.name, x.profile), x.text]; }))] : null
    ]);
  }

  K.staffPage('reports', function (d, me) {
    var all = d.rows, show = me.at.show || 'open';
    if (!all) { K.show(K.none('Reading\u2026')); return; }
    var rows = all.filter(function (r) { return stateOf(r) === show && K.fits(me.at.find, [r.name, r.title, r.target, '#' + r.profile, '#' + r.targetProfile]); });
    var pick = rows.filter(function (r) { return r.id === me.at.id; })[0] || rows[0];
    // The words around one come only with the one that is up, and again when it changes.
    var want = pick ? pick.id + ' ' + pick.revision : '';
    if (want && me.at.read !== want) { me.at.read = want; act('detail', pick); }
    function count(state) { return all.filter(function (r) { return stateOf(r) === state; }).length; }
    K.show(
      K.line(K.chips([['open', 'Open, ' + count('open')], ['taken', 'Taken, ' + count('taken')], ['closed', 'Closed, ' + count('closed')]], show, function (k) { me.set({show: k}); }), null,
        K.search('Find', me.at.find, function (words) { me.set({find: words}); })),
      K.beside({wide: 1.4, parts: [rows.length ? K.table(['When', 'From', 'Kind', 'About'], rows.map(function (r) {
        return {on: r === pick, pick: function () { me.set({id: r.id}); }, cells: [K.day(r.at), r.name, kind(r), (r.target ? r.target + ': ' : '') + r.title]};
      })) : K.none('Nothing here')]}, pick ? [card(pick, d, me)] : null));
  });
})();
