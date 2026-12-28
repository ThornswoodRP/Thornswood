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

  /*
    The colours are the look's (thornswood-theme.js), under "Notice board and
    drop box" on Settings; the first rule is the plain look, for whoever left
    that panel off. The notes look as they do on the group's Board page
    (thornswood-menu-group.js).
  */
  function css() {
    var plain = window.thornswoodTheme.values({});
    return ['{' + Object.keys(plain).map(function (k) { return k + ':' + plain[k]; }).join(';') + '}',
      '{position:fixed;inset:0;z-index:2147483000;display:none;background:var(--veil);font:var(--size)/1.5 var(--font);color:var(--text)}',
      '.on{display:grid;place-items:center;place-content:center}',
      ' .panel{position:relative;box-sizing:border-box;width:calc(760px*var(--wide,1)*var(--big,1));max-width:calc(var(--sw,100vw) - 72px);height:calc((var(--sh,100vh) - 72px)*var(--tall,1));max-height:calc(var(--sh,100vh) - 72px);display:grid;grid-template-rows:auto 1fr auto;background:var(--win);border-radius:var(--round);box-shadow:0 24px 80px rgba(0,0,0,.7)}',
      ' h2{margin:0;padding:18px 24px 14px;font:max(12px,calc(var(--size) + 7px)) var(--head);color:var(--bright);border-bottom:1px solid var(--line)}',
      ' .body{overflow:auto;padding:16px 24px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-content:start}',
      ' .pin{padding:12px 14px;border:1px solid var(--line);border-radius:var(--round);background:var(--card);overflow-wrap:anywhere}',
      ' .pin b{display:block;font:max(12px,calc(var(--size) + 3px)) var(--head);color:var(--bright);margin-bottom:4px}',
      ' .pin small{display:block;font-size:max(12px,calc(var(--size) - 1px));color:var(--dim);margin-top:6px}',
      ' .none{color:var(--dim)}',
      ' .foot{padding:12px 24px;border-top:1px solid var(--line);display:flex;justify-content:flex-end}'
    ].map(function (rule) { return '#' + ID + rule; }).join('\n') + '\n' + window.thornswoodTheme.css('#' + ID);
  }

  function build() {
    if (root) { return; }
    var style = el('style');
    style.textContent = css();
    document.head.appendChild(style);
    root = el('div');
    root.id = ID;
    var panel = el('div', 'panel'), foot = el('div', 'foot'), shut = el('button', 'tsbtn', 'Close');
    shut.onclick = close;
    foot.appendChild(shut);
    panel.appendChild(el('h2', '', 'Notice Board'));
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
