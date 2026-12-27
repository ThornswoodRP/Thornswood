'use strict';
/*
  What a dungeon container or body holds, as a list to take from (#8989).
  Patrick, 13 Dec 2026: a dungeon container or body shows the server's roll
  as a list to pick from, and what is left stays for the next person until
  the place rests. E on a chest, an urn or a body in a dungeon sends this
  panel instead of handing everything over: one row for the gold and one for
  each thing, each with its own Take, and Take all. Close, or Escape, leaves
  the rest where it is.

  THE CONTRACT with thornswood-front.js and the server, the shape the
  dungeon door panel uses:

    window.thornswoodLoot = { open, close, isOpen, setData }
    page -> plugin  'loot:ready' | 'loot:opened' | 'loot:closed'
    page -> server  '/loot take <row> <form>', '/loot all' and '/loot close',
                    through window.thornswoodNet.say; nobody is told to type
                    them (Patrick, 4 Oct: no chat commands for what people do).

  The server owns what is in it. This page draws the view the dungeon loot
  block sends (showList, in game/gamemode/dungeon-loot.ts) and sends one line
  back per press; the server's next view draws what is left, and open false
  closes it.
*/
(function () {
  if (window.thornswoodLoot) { return; }

  var ID = 'ts-loot';
  var data = null;
  var shown = false;
  var root = null;
  var sent = false;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'loot:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) { /* the line is not sent; false says so and the server's view never comes */ }
    return false;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /*
    THE LOOK IS THE DUNGEON DOOR PANEL'S, which is the ride panel's. Every
    colour below is one those panels already use. No :hover and no
    transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:460px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .body{overflow:auto;padding:12px 24px;display:block;font-size:16px;line-height:1.45}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .row:last-child{border-bottom:0}',
    '#' + ID + ' .row .name{flex:1;color:#f6e9c8}',
    '#' + ID + ' .row .count{color:#e9d19b;min-width:3em;text-align:right}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin:4px 0 8px;',
    '  border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center;justify-content:flex-end}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' button:disabled{opacity:.45}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2>Chest</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Close</button>' +
      '<button class="go" data-do="all">Take all</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { shut(); }
    });
    root.querySelector('[data-do="close"]').onclick = shut;
    root.querySelector('[data-do="all"]').onclick = function () { send('/loot all'); };
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    root.querySelector('h2').textContent = d.title || 'Chest';
    var rows = d.rows || [];
    var out = '';
    if (d.note) { out += '<div class="said">' + esc(d.note) + '</div>'; }
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      out += '<div class="row"><span class="name">' + esc(r.name) + '</span>' +
        '<span class="count">' + (Number(r.count) > 1 ? esc(r.count) : '') + '</span>' +
        '<button data-do="take" data-row="' + esc(r.id) + '" data-form="' + esc(r.desc) + '">Take</button></div>';
    }
    put(root.querySelector('.body'), out, d.title || '');
    var buttons = root.querySelectorAll('button');
    for (var b = 0; b < buttons.length; b++) {
      buttons[b].disabled = false;
      if (buttons[b].getAttribute('data-do') === 'take') { buttons[b].onclick = picked; }
    }
    root.querySelector('[data-do="all"]').disabled = !rows.length;
  }

  function picked(e) {
    var b = e && (e.currentTarget || e.target);
    if (!b) { return; }
    send('/loot take ' + b.getAttribute('data-row') + ' ' + b.getAttribute('data-form'));
  }

  // One press, one answer: the server's next view draws what is left.
  function send(line) {
    if (!shown || sent) { return; }
    sent = true;
    var buttons = root.querySelectorAll('button');
    for (var b = 0; b < buttons.length; b++) {
      if (buttons[b].getAttribute('data-do') !== 'close') { buttons[b].disabled = true; }
    }
    net(line);
  }

  function shut() {
    if (!shown) { return; }
    net('/loot close');
    close();
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    sent = false;
    root.className = 'on';
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { shut(); }
  });

  window.thornswoodLoot = {
    open: function () { if (data && data.open) { open(); } },
    close: shut,
    isOpen: function () { return shown; },
    setData: function (d) {
      data = d || null;
      if (!data || !data.open) { close(); return; }
      if (shown) { sent = false; draw(); return; }
      open();
    }
  };

  tell('ready');
})();
