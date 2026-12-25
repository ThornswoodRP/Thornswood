'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The letters in the inbox: every one this character was handed, to read again
  until they delete it. The server keeps them and sends the words of the open
  one only (`letters` in the social view: { list, open }).

  Above them, the notices the server left for this character (`notices` in the
  character view: { id, at, title, text }), such as the one that says their
  starting points were settled. Each stays until it is marked read.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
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

  function notices() {
    var c = S.character;
    return c && !c.creating && Array.isArray(c.notices) ? c.notices : [];
  }
  function notice(n) {
    var d = el('div', 'letter'), top = el('div'), who = el('div', 'who');
    who.appendChild(el('b', '', n.title));
    who.appendChild(el('div', 'faint', K.day(n.at)));
    top.appendChild(who);
    top.appendChild(K.press('Mark read', function () { net('/pick notice ' + n.id); }));
    d.appendChild(top);
    d.appendChild(el('div', 'words', n.text));
    return d;
  }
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
  /* For thornswood-menu.js: what the lists were drawn from, and the lists. */
  K.share({
    noticeCount: function () { return notices().length; },
    noticesDrawnFrom: function () { return JSON.stringify(notices()); },
    drawNotices: function () {
      var have = notices();
      if (!have.length) return null;
      var box = el('div', 'letters');
      box.appendChild(el('div', 'lbl', 'Notices'));
      have.forEach(function (n) { box.appendChild(notice(n)); });
      return box;
    },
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
