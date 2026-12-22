'use strict';
/*
  A stray in its den, or your own pet (#8109). E on a stray in a dungeon
  that has a den opens this panel: what it is, what it wants, and whether you
  meet each condition, with Tame and Leave. E on your own pet opens it too:
  Stay here or Follow me, and Let it go (asked twice). The server sends every
  word and every button; this page draws them.

  THE CONTRACT with thornswood-front.js and the server, the shape the
  dungeon door's panel uses:

    window.thornswoodPet = { open, close, isOpen, setData }
    page -> plugin  'pet:ready' | 'pet:opened' | 'pet:closed'
    page -> server  '/pet <button>' through window.thornswoodNet.say, one of
                    tame, stay, follow, free, freeyes, close; nobody is told
                    to type them (Patrick, 4 Oct: no chat commands for what
                    people do).

  The view (in game/gamemode/pets.ts): { open, title, lines, meets: [{ ok,
  text }], note, buttons: [{ do, label, go, off }] }. open false closes it.
*/
(function () {
  if (window.thornswoodPet) { return; }

  var ID = 'ts-pet';
  var DOES = { tame: 1, stay: 1, follow: 1, free: 1, freeyes: 1, close: 1 };
  var data = null;
  var shown = false;
  var root = null;
  var sent = false;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'pet:' + what); }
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
    colour below is one those panels already use. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:520px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;font-size:16px;line-height:1.45}',
    '#' + ID + ' p{margin:0 0 10px}',
    '#' + ID + ' ul{list-style:none;margin:6px 0 0;padding:0}',
    '#' + ID + ' li{padding:6px 12px;margin-bottom:6px;border:1px solid rgba(198,170,109,.30);background:rgba(0,0,0,.30)}',
    '#' + ID + ' li b{font-weight:normal;color:#e9d19b;margin-right:8px}',
    '#' + ID + ' li.no{color:rgba(217,207,180,.7)}',
    '#' + ID + ' li.no b{color:rgba(217,207,180,.7)}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;',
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
    root.innerHTML = '<div class="panel"><h2>Pet</h2><div class="body"></div><div class="foot"></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { leave(); return; }
      var b = e.target && e.target.closest ? e.target.closest('button[data-do]') : null;
      if (b && !b.disabled) { press(b.getAttribute('data-do')); }
    });
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    root.querySelector('h2').textContent = d.title || 'Pet';
    var out = '';
    if (d.note) { out += '<div class="said">' + esc(d.note) + '</div>'; }
    (d.lines || []).forEach(function (l) { out += '<p>' + esc(l) + '</p>'; });
    if (d.meets && d.meets.length) {
      out += '<ul>';
      d.meets.forEach(function (m) {
        out += '<li class="' + (m.ok ? 'ok' : 'no') + '"><b>' + (m.ok ? 'Yes' : 'Not yet') + '</b>' + esc(m.text) + '</li>';
      });
      out += '</ul>';
    }
    put(root.querySelector('.body'), out, (d.title || '') + ':' + (d.at || ''));
    var foot = '';
    (d.buttons || []).forEach(function (b) {
      if (!b || !DOES[b.do]) { return; }
      foot += '<button data-do="' + esc(b.do) + '"' + (b.go ? ' class="go"' : '') + (b.off ? ' disabled' : '') + '>' +
        esc(b.label || b.do) + '</button>';
    });
    put(root.querySelector('.foot'), foot, 'foot:' + (d.at || ''));
  }

  // One press, one answer: the server's next view redraws or closes the panel.
  function press(what) {
    if (!shown || sent || !DOES[what]) { return; }
    if (what === 'close') { leave(); return; }
    sent = true;
    var buttons = root.querySelectorAll('.foot button');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = true; }
    net('/pet ' + what);
  }

  function leave() {
    if (!shown) { return; }
    if (!sent) { sent = true; net('/pet close'); }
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
    if (ev.key === 'Escape') { leave(); }
  });

  window.thornswoodPet = {
    open: function () { if (data && data.open) { open(); } },
    close: leave,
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
