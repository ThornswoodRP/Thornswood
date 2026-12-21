'use strict';
/*
  The carcass panel (#9215). A Hunter's E on an animal body does not hand
  everything over at once: the server sends this panel, with Hunterborn's
  four steps (Patrick's answers on the page, 20 Dec 2026): Field dress
  first, then Skin, Harvest and Butcher, each taking its own part of the
  body and a few seconds of work. A step under way shows a bar that fills
  for as long as the server says it takes; the server's next view says how
  it ended.

  THE CONTRACT with thornswood-front.js and the server, the shape the
  dungeon door's panel uses:

    window.thornswoodCarcass = { open, close, isOpen, setData }
    page -> plugin  'carcass:ready' | 'carcass:opened' | 'carcass:closed'
    page -> server  '/carcass dress|skin|harvest|butcher', '/carcass carry'
                    (Carry, or Pick up on a dropped carcass) and '/carcass close',
                    through window.thornswoodNet.say; nobody is told to type
                    them (Patrick, 4 Oct: no chat commands for what people do).

  The server owns which steps can be done and what comes off; this page
  draws the view the carcass block sends (view, in game/gamemode/carcass.ts)
  and sends one line back for each press. setData with open draws it; open
  false closes it.
*/
(function () {
  if (window.thornswoodCarcass) { return; }

  var ID = 'ts-carcass';
  var data = null;
  var shown = false;
  var root = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'carcass:' + what); }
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
    colour below is one those panels already use. No :hover.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:640px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:#17140f;border-radius:9px;border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;font-size:16px;line-height:1.45}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;',
    '  border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .step{display:grid;grid-template-columns:1fr auto;gap:4px 14px;align-items:center;',
    '  padding:10px 0;border-bottom:1px solid rgba(198,170,109,.14)}',
    '#' + ID + ' .step b{font-weight:normal;font-size:18px;color:#e9d19b}',
    '#' + ID + ' .step .what{grid-column:1;font-size:15px;color:rgba(217,207,180,.75)}',
    '#' + ID + ' .step .done{color:#c6aa6d;font-style:italic}',
    '#' + ID + ' .bar{grid-column:1 / span 2;height:8px;border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25)}',
    '#' + ID + ' .bar i{display:block;height:100%;background:#c6aa6d;width:100%;',
    '  animation-name:ts-carcass-fill;animation-timing-function:linear;animation-fill-mode:both}',
    '@keyframes ts-carcass-fill{from{width:var(--from)}to{width:100%}}',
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
      '<div class="panel"><h2>Carcass</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { shut(); }
    });
    root.querySelector('[data-do="close"]').onclick = shut;
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function stateLine(s) {
    if (s.done) { return '<span class="done">Done</span>'; }
    if (s.empty) { return 'Nothing to take on this body'; }
    return s.parts && s.parts.length ? esc(s.parts.join(', ')) : 'Opens the body for the other steps';
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    root.querySelector('h2').textContent = d.name || 'Carcass';
    var out = '';
    if (d.note) { out += '<div class="said">' + esc(d.note) + '</div>'; }
    (Array.isArray(d.steps) ? d.steps : []).forEach(function (s) {
      out += '<div class="step"><b>' + esc(s.label) + '</b>' +
        '<button' + (s.busy ? '' : ' class="go"') + ' data-step="' + esc(s.step) + '"' + (s.can ? '' : ' disabled') + '>' +
        esc(s.busy ? 'Working' : s.label) + '</button>' +
        '<span class="what">' + stateLine(s) + '</span>';
      if (s.busy && Number(s.of) > 0) {
        var from = Math.max(0, Math.min(100, 100 * (1 - Number(s.ms) / Number(s.of))));
        out += '<span class="bar"><i style="--from:' + from.toFixed(1) + '%;animation-duration:' +
          Math.max(0, Number(s.ms) || 0) + 'ms"></i></span>';
      }
      out += '</div>';
    });
    // Carry, or Pick up on a dropped carcass: a row like a step, its button
    // sending /carcass carry the same way (carrying, 21 Dec 2026).
    if (d.carry && typeof d.carry === 'object') {
      out += '<div class="step"><b>' + esc(d.carry.label) + '</b>' +
        '<button class="go" data-step="carry"' + (d.carry.can ? '' : ' disabled') + '>' + esc(d.carry.label) + '</button>' +
        '<span class="what">' + esc(d.carry.what) + '</span></div>';
    }
    put(root.querySelector('.body'), out, (d.name || '') + ':' + (d.at || ''));
    Array.prototype.forEach.call(root.querySelectorAll('[data-step]'), function (button) {
      button.onclick = function () {
        if (button.disabled) { return; }
        button.disabled = true;
        net('/carcass ' + button.getAttribute('data-step'));
      };
    });
  }

  function shut() {
    if (!shown) { return; }
    net('/carcass close');
    close();
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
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

  window.thornswoodCarcass = {
    open: function () { if (data && data.open) { open(); } },
    close: shut,
    isOpen: function () { return shown; },
    setData: function (d) {
      data = d || null;
      if (!data || !data.open) { close(); return; }
      if (shown) { draw(); return; }
      open();
    }
  };

  tell('ready');
})();
