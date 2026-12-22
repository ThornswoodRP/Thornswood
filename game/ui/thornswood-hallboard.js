'use strict';
/*
  The board in a group's hall (#9838). E on it opens this panel for anybody:
  the notes its group marked for the hall. It says whose hall the notes are
  about only where a note does, since nobody outside a group is told of it.

  THE CONTRACT with thornswood-front.js and the server:

    window.thornswoodHallBoard = { open, close, isOpen, setData }
    page -> plugin  'hallboard:ready' | 'hallboard:opened' | 'hallboard:closed'

  The view (in game/gamemode/office.ts, readBoard): { at, notes: [{ title,
  text, name, at }], live }. live is notes that changed while it is read, and
  never opens the panel.
*/
(function () {
  if (window.thornswoodHallBoard) { return; }

  var ID = 'ts-hallboard';
  var notes = [];
  var shown = false;
  var root = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'hallboard:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }

  /* The notes look as they do on the group's Board page (thornswood-menu-group.js). */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Segoe UI",Tahoma,sans-serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:760px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;background:rgba(11,10,8,.94);',
    '  border:1px solid rgba(198,170,109,.42);border-radius:10px;box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-family:Georgia,serif;font-size:20px;font-weight:normal;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-content:start}',
    '#' + ID + ' .pin{padding:12px 14px;border:1px solid rgba(198,170,109,.30);border-radius:8px;background:rgba(255,236,200,.05);font-size:14px;line-height:1.5;overflow-wrap:anywhere}',
    '#' + ID + ' .pin b{display:block;font:16px Georgia,serif;color:#f6e9c8;margin-bottom:4px}',
    '#' + ID + ' .pin small{display:block;font-size:12.5px;color:rgba(217,207,180,.75);margin-top:6px}',
    '#' + ID + ' .none{color:rgba(217,207,180,.75);font-size:14px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);display:flex;justify-content:flex-end}',
    '#' + ID + ' button{font-family:inherit;cursor:pointer;border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);',
    '  color:#e9d19b;padding:6px 12px;font-size:15px;line-height:20px;border-radius:5px}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = el('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = el('div');
    root.id = ID;
    var panel = el('div', 'panel'), foot = el('div', 'foot'), shut = el('button', '', 'Close');
    shut.onclick = close;
    foot.appendChild(shut);
    panel.appendChild(el('h2', '', 'Notice board'));
    panel.appendChild(el('div', 'body'));
    panel.appendChild(foot);
    root.appendChild(panel);
    root.addEventListener('click', function (e) { if (e.target === root) { close(); } });
    document.body.appendChild(root);
  }
  function draw() {
    var body = root.querySelector('.body');
    body.textContent = '';
    if (!notes.length) { body.appendChild(el('div', 'none', 'Nothing is pinned.')); }
    notes.forEach(function (n) {
      var pin = el('div', 'pin');
      pin.appendChild(el('b', '', n.title));
      pin.appendChild(el('div', '', n.text));
      pin.appendChild(el('small', '', n.name + ', ' + new Date(n.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })));
      body.appendChild(pin);
    });
  }
  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2')); }
    tell('opened');
  }
  function close() {
    if (!shown) { return; }
    shown = false;
    root.className = '';
    tell('closed');
  }
  document.addEventListener('keydown', function (ev) { if (shown && ev.key === 'Escape') { close(); } });

  window.thornswoodHallBoard = {
    open: open, close: close, isOpen: function () { return shown; },
    setData: function (d) {
      if (!d || !Array.isArray(d.notes) || (d.live && !shown)) { return; }
      notes = d.notes;
      open();
    }
  };
  tell('ready');
})();
