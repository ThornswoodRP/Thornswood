'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World, Notice boards: every hold's board, read, written on and cleared
  from anywhere, gone to, and moved to where staff stand (turned with Z, X and
  C, as a steward's is on thornswood-menu-boards.js).
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el;

  function wall(d, me, board) {
    return d.wall.length ? d.wall.map(function (n) {
      return K.sheet(n.title || n.kind, [n.kind + ', ' + (n.pays ? K.number(n.pays) + ' gold, ' : '') + n.name + ', ' + K.day(n.at), n.taken ? ', taken by ' + n.taken : ''], [
        el('div', 'post', n.text), K.line(K.press('Take it down', function () {
          me.why('Take down \u201c' + (n.title || n.kind) + '\u201d in ' + board.where, 'takedown', {hold: board.hold, n: n.n, at: n.at});
        }, 'bad'), n.pid ? K.theirs(n.name, n.pid)[1] : null)]);
    }) : K.none('Nothing is up');
  }
  function write(me, board) {
    var words = el('textarea'); words.maxLength = 600; words.rows = 4; words.value = me.typed.text || '';
    words.placeholder = 'What the notice says'; words.setAttribute('aria-label', 'What the notice says');
    words.oninput = function () { me.typed.text = words.value; };
    if (me.typed.from === undefined) me.typed.from = 'The Court of ' + K.holdName(board.hold);
    return [K.heading('Write a notice'), K.line(me.field('from', 'From', 200), me.field('title', 'Title', 220)), words,
      K.line(me.choice('on', 'Where it goes up', [['here', 'On this board'], ['all', 'On every board']]), K.press('Put it up', function () {
        var t = me.typed, no = !String(t.from || '').trim() ? 'Say who it is from.' : !String(t.title || '').trim() ? 'Give the notice a title.' : !String(t.text || '').trim() ? 'Say what the notice says.' : '';
        if (no) { me.no(no); return; }
        me.send('post', {hold: me.at.on === 'all' ? 'all' : board.hold, from: t.from, title: t.title, text: t.text});
      }, 'primary'))];
  }

  K.staffPage('boards', function (d, me) {
    var rows = d.rows.filter(function (b) { return K.fits(me.at.find, [b.where, K.holdName(b.hold), b.near]); });
    var pick = rows.filter(function (b) { return b.hold === me.pick.hold; })[0] || rows[0];
    if (pick && pick.hold !== me.pick.hold) { me.typed = {}; me.look({hold: pick.hold}); return; }
    K.show(
      K.line(d.stand ? K.stat('You stand: ' + d.stand) : null, null, K.search('Find a town or hold', me.at.find, function (words) { me.set({find: words}); })),
      K.boardPlacer({near: d.stand, facing: d.facing}),
      rows.length ? K.table(['Board', 'Hold', 'Where now', 'Moved', {end: true, words: 'Posts up'}, {end: true, words: ''}], rows.map(function (b) {
        return {on: b === pick, pick: function () { me.typed = {}; me.look({hold: b.hold}); }, cells: [K.cap(b.where), K.holdName(b.hold), b.near || '', b.moved ? K.day(b.moved) : el('span', 'faint', 'Never'), String(b.posts), [
          K.press('TP to it', function () { me.send('go', {kind: 'board', id: b.hold, name: 'the board in ' + b.where}); }),
          K.press('Move here', function () { K.placeBoard(b.hold, K.cap(b.where), true); })
        ]]};
      })) : K.none('No board by that'),
      pick ? K.beside({wide: 1.4, parts: [K.heading('Up in ' + K.cap(pick.where)), d.hold === pick.hold ? wall(d, me, pick) : K.none('Reading\u2026')]}, [write(me, pick)]) : null);
  });
  K.css('#' + K.ID + ' .post{margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere}');
})();
