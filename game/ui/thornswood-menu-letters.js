'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The inbox under its requests, as drawn: one line a thing, each with the
  colour of its kind, how long ago it came and what can be done about it.

  RED, what is about to be lost: a claim that lapses within two days, an upkeep
  missed and rent owed, all read from the Claims page's own data.
  GOLD, what waits for an answer: a contract to sign, and the letters this
  character was handed, to read again until they delete them. The server keeps
  those and sends the words of the open one only (`letters` in the social view:
  { list, open }).
  BLUE, the notices the server left for this character (`notices` in the
  character view: { id, at, title, text }), each until it is marked read.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;

  K.css([
    '.news{display:flex;gap:12px;align-items:flex-start;padding:10px 16px;border-top:1px solid var(--line2)}',
    '.news>i{flex:none;width:8px;height:8px;margin-top:6px;border-radius:50%;background:var(--acc)}',
    '.news.lose>i{background:var(--bad)}',
    '.news.told>i{background:var(--blue)}',
    '.news>div{flex:1;min-width:0}',
    '.news b{display:block;color:var(--bright);font-weight:400}',
    '.news .faint{font-size:max(12px,calc(var(--size,15px) - 2px))}',
    '.news>.faint{white-space:nowrap}',
    '.news .row{margin-top:7px}',
    '.news .row:empty{display:none}',
    '.news .words{margin-top:8px;padding:10px 12px;border-radius:var(--round);background:var(--bg2);color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}'
  ].map(function (r) { return '#' + K.ID + ' ' + r; }).join('\n'));

  var DAY = 86400000;
  function many(v) { return Array.isArray(v) ? v : []; }
  /* A line: its kind, what it is, a smaller word under it, when it came, its buttons, and its words when open. */
  function news(kind, what, more, at, buttons, words) {
    var d = el('div', 'news ' + kind), mid = el('div');
    d.appendChild(el('i'));
    mid.appendChild(el('b', '', what));
    if (more) mid.appendChild(el('div', 'faint', more));
    if (words) mid.appendChild(el('div', 'words', words));
    var row = el('div', 'row');
    buttons.forEach(function (b) { row.appendChild(b); });
    mid.appendChild(row);
    d.appendChild(mid);
    if (at) d.appendChild(el('span', 'faint', K.day(at)));
    return d;
  }
  function opens(words, tab) { return K.press(words, function () { window.thornswoodMenu.openTab(tab); }); }

  /* What is about to be lost, and what waits for a name under it: [kind, words, the button, the page it opens]. */
  function waiting() {
    var c = S.character, out = [];
    if (!c || c.creating) return out;
    many(c.property).forEach(function (r) {
      var left = r.lapses - Date.now(), rent = r.rent && r.rent.owed;
      if (r.mine && r.lapses && left < 2 * DAY) out.push(['lose', r.name + (left > 0 ? ' lapses in ' + K.lasts(left) : ' has lapsed') + ' unless you go in', 'Claims', 'skill-property']);
      if (r.mine && r.upkeep && r.upkeep.missed && !r.upkeep.mending) out.push(['lose', 'Upkeep missed at ' + r.name, 'Claims', 'skill-property']);
      if (r.mine && rent) out.push(['lose', K.number(rent) + ' gold rent owed on ' + r.name, 'Claims', 'skill-property']);
    });
    many((c.contracts || {}).waiting).forEach(function (w) {
      out.push(['', 'Contract no. ' + w.number + ' from ' + w.from + ' waits for your name', 'Read', 'skill-contracts', w.at]);
    });
    return out;
  }
  function notices() {
    var c = S.character;
    return c && !c.creating && Array.isArray(c.notices) ? c.notices : [];
  }
  function letters() {
    var v = window.thornswoodParty && window.thornswoodParty.view();
    return (v && v.letters) || null;
  }
  function letter(l, open) {
    return news('', 'A letter from ' + l.from, [l.by ? 'Brought by ' + l.by : '', l.parcel ? (l.by ? 'with ' : 'With ') + l.parcel : ''].filter(Boolean).join(' \u00b7 '), l.at,
      [K.press(open ? 'Close' : 'Read', function () { net('/board letter' + (open ? '' : ' ' + l.id)); }),
        K.twice('Delete', 'Press again to delete', function () { net('/board forget ' + l.id); })], open && open.text);
  }
  /* For thornswood-menu.js: how many wait, how many can be marked read, what the lines were drawn from, and the lines. */
  K.share({
    newsCount: function () { return waiting().length + notices().length; },
    noticeCount: function () { return notices().length; },
    readAll: function () { net('/pick notice all'); },
    newsDrawnFrom: function () { return JSON.stringify([waiting(), notices(), letters()]); },
    drawNews: function () {
      var have = letters() || {list: []}, box = el('div');
      waiting().forEach(function (w) { box.appendChild(news(w[0], w[1], '', w[4], [opens(w[2], w[3])])); });
      notices().forEach(function (n) { box.appendChild(news('told', n.title, '', n.at, [K.press('Mark read', function () { net('/pick notice ' + n.id); })], n.text)); });
      have.list.forEach(function (l) { box.appendChild(letter(l, have.open && have.open.id === l.id ? have.open : null)); });
      return box;
    }
  });
})();
