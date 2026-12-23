'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The letters in the inbox: every one this character was handed, to read again
  until they delete it. The server keeps them and sends the words of the open
  one only (`letters` in the social view: { list, open }).
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, net = K.net;

  K.css([
    '& .letters{padding:8px 16px;border-top:1px solid var(--line2)}',
    '& .letter{padding:8px 0;border-bottom:1px solid var(--line2)}',
    '& .letter:last-child{border-bottom:0}',
    '& .letter>div:first-child{display:flex;align-items:center;gap:8px}',
    '& .letter .who{flex:1;min-width:0}',
    '& .letter b{color:var(--bright);font-weight:600}',
    '& .letter .words{margin-top:8px;padding:10px 12px;border-radius:var(--round);background:var(--bg2);color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}'
  ].join('\n'));

  function letters() {
    var v = window.thornswoodParty && window.thornswoodParty.view();
    return (v && v.letters) || null;
  }
  function row(l, open) {
    var d = el('div', 'letter'), top = el('div'), who = el('div', 'who');
    who.appendChild(el('b', '', l.from));
    who.appendChild(el('div', 'faint', [K.day(l.at), l.by ? 'brought by ' + l.by : '', l.parcel ? 'with ' + l.parcel : ''].filter(Boolean).join(' \u00b7 ')));
    top.appendChild(who);
    top.appendChild(K.press(open ? 'Close' : 'Read', function () { net('/board letter' + (open ? '' : ' ' + l.id)); }));
    top.appendChild(K.twice('Delete', 'Press again to delete', function () { net('/board forget ' + l.id); }));
    d.appendChild(top);
    if (open) d.appendChild(el('div', 'words', open.text));
    return d;
  }
  /* For thornswood-menu.js: what the list was drawn from, and the list. */
  K.share({
    lettersDrawnFrom: function () { return JSON.stringify(letters()); },
    drawLetters: function () {
      var have = letters();
      if (!have || !have.list.length) return null;
      var box = el('div', 'letters');
      box.appendChild(el('div', 'lbl', 'Letters'));
      have.list.forEach(function (l) { box.appendChild(row(l, have.open && have.open.id === l.id ? have.open : null)); });
      return box;
    }
  });
})();
