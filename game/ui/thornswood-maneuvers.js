'use strict';
/*
  A warrior's maneuvers, page side (#1386).

  Patrick, 4 October: no chat commands for anything people do, so a maneuver
  is started from here and never typed. The maneuver key opens this panel
  (thornswood-front.js decides when it may), the rows are the ones the server
  says this character holds, and a number or a click starts one. Escape or the
  maneuver key closes it without starting anything.

  The server decides everything: whether the row is held, the wait, the
  stamina, who Cover is for. This sends the same internal line every pick
  sends, /maneuver <name>, through the chat's socket the way the trade and
  party panels send theirs, and the server's answer comes back in the chat.
  A row the view says is still waiting can be picked: the server answers how
  long is left.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodManeuvers = { setRows(rows, keyName), setStamina(n), toggle(), open(), close(), isOpen() }
    rows   [{ key, name, half, stamina, cooldown, ready }], the view's
           maneuvers; half is the sister half's name on a row that is not of
           this character's own half
    setStamina(n)   the stamina this character has now, while the panel is up
    page -> plugin  'maneuvers:ready' | 'maneuvers:opened' | 'maneuvers:closed'
                    'social:unavailable' when the chat's socket is not up
*/
(function () {
  if (window.thornswoodManeuvers) { return; }

  var ID = 'ts-maneuvers';
  var rows = [];
  var keyName = '';
  var shown = false;
  var root = null, panel = null;
  var picking = false;
  var stamina = null;     // null until the front has said
  var hud = null;
  var clock = 0;
  var lastHud = '';

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', what); } catch (e) { }
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /*
    The box is a menu's: its look from thornswood-theme.js, its size and its
    border from thornswood-scale.js. What runs now is drawn beside the game's
    stamina bar, which the game keeps in the middle 16 by 9 of any screen, so
    that is laid out from the middle too: --p is a pixel of a 1280 by 720
    screen. Nothing is ever drawn under 12 pixels.
  */
  var P = function (n) { return 'calc(' + n + ' * var(--p))'; };
  var TEXT = function (more) { return 'max(12px,calc(var(--size) + ' + more + 'px))'; };
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483300;display:none;align-items:flex-end;justify-content:center;padding-bottom:16vh;pointer-events:none}',
    '#' + ID + '.on{display:flex}',
    '#' + ID + ' .panel{position:relative;box-sizing:border-box;min-width:480px;max-width:calc(var(--sw,100vw) - 72px);padding:18px 22px 16px;transform-origin:50% 100%;',
    '  pointer-events:auto;border-radius:calc(var(--round) + 4px);background:var(--win);box-shadow:0 18px 60px rgba(0,0,0,.6);color:var(--text);font:var(--size)/1.4 var(--font);user-select:none}',
    '#' + ID + ' .title{margin:0 0 8px;color:var(--bright);font:' + TEXT(5) + '/1.3 var(--head);letter-spacing:.03em}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:14px;box-sizing:border-box;width:100%;margin:0;padding:7px 9px;border:1px solid transparent;border-radius:var(--round);',
    '  background:none;color:inherit;font:' + TEXT(1) + '/1.4 var(--font);text-align:left;cursor:pointer}',
    '#' + ID + ' .row:focus-visible{outline:2px solid var(--acc);outline-offset:1px}',
    '#' + ID + ' .row:hover{border-color:var(--edge);background:var(--accsoft)}',
    '#' + ID + ' .key{display:inline-block;box-sizing:border-box;min-width:30px;padding:1px 6px;border:1px solid var(--btnline);border-radius:var(--round);background:var(--btn);color:var(--bright);text-align:center}',
    '#' + ID + ' .name{flex:1;color:var(--bright)}',
    '#' + ID + ' .cost{color:var(--dim);font-size:' + TEXT(-1) + '}',
    '#' + ID + ' .ready,#' + ID + ' .wait{min-width:76px;font-size:' + TEXT(-1) + ';text-align:right}',
    '#' + ID + ' .ready{color:var(--ok)}', '#' + ID + ' .wait{color:var(--dim)}',
    '#' + ID + ' .half{color:var(--faint);font-size:' + TEXT(-3) + ';letter-spacing:.08em}',
    // Not enough stamina for it now (R82's rows): the name and the cost fade.
    '#' + ID + ' .row.poor .name,#' + ID + ' .row.poor .cost{opacity:.45}',
    '#' + ID + ' .cover{margin-top:10px;padding-top:10px;border-top:1px solid var(--rowline)}',
    '#' + ID + ' .cover-title{margin-bottom:4px;color:var(--acc);font:' + TEXT(1) + '/1.4 var(--head)}',
    // Beside the game's stamina bar (R81).
    '#ts-maneuver-hud{--p:min(calc(100vw / 1280),calc(100vh / 720));position:fixed;left:calc(50vw + ' + P(310) + ');top:calc(50vh + ' + P(280) + ');display:flex;gap:' + P(5) + ';z-index:2147482000;pointer-events:none}',
    '#ts-maneuver-hud span{font:max(12px,' + P(11) + ') Georgia,serif;color:#f6e9c8;background:rgba(12,10,8,.7);',
    '  border:1px solid rgba(198,170,109,.5);border-radius:3px;padding:0 ' + P(5) + ';white-space:nowrap}',
    '#ts-maneuver-hud i{display:block;background:#e9d19b;height:' + P(1.5) + ';margin-top:' + P(1) + '}'
  ].join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    panel = document.createElement('div');
    panel.className = 'panel';
    root.appendChild(panel);
    document.body.appendChild(root);
    hud = document.createElement('div');
    hud.id = 'ts-maneuver-hud';
    document.body.appendChild(hud);
    root.addEventListener('click', function (ev) {
      var el = ev.target;
      while (el && el !== root && !el.getAttribute('data-n') && !el.getAttribute('data-profile')) { el = el.parentNode; }
      if (!el || el === root) { return; }
      if (el.getAttribute('data-profile')) { send('cover ' + Number(el.getAttribute('data-profile'))); return; }
      pick(Number(el.getAttribute('data-n')));
    });
    document.addEventListener('keydown', function (ev) {
      if (!shown) { return; }
      var k = String(ev.key || '');
      if (k === 'Escape' || (keyName && k.toUpperCase() === keyName.toUpperCase())) {
        ev.preventDefault();
        if (picking && k === 'Escape') { picking = false; draw(); } else { close(); }
        return;
      }
      if (ev.target && ev.target.tagName === 'BUTTON' && (k === 'Enter' || k === ' ')) {
        if (ev.repeat) ev.preventDefault();
        return;
      }
      if (ev.repeat) { return; }
      if (picking && /^[a-z]$/i.test(k)) {
        var who = coverChoices()[k.toUpperCase().charCodeAt(0) - 65];
        if (who) { ev.preventDefault(); send('cover ' + Number(who.profile)); }
        return;
      }
      if (/^[1-9]$/.test(k)) {
        ev.preventDefault();
        pick(Number(k) - 1);
      }
    });
    return root;
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function seconds(until) { return Math.max(0, Math.ceil((Number(until) - Date.now()) / 1000)); }

  function updateClock() {
    if (!hud) return;
    if (shown && root) {
      Array.prototype.forEach.call(root.querySelectorAll('[data-countdown]'), function (el) {
        var r = rows[Number(el.getAttribute('data-countdown'))];
        var n = r ? seconds(r.waitUntil) : 0;
        el.textContent = n ? n + ' s' : 'Ready';
        el.className = n ? 'wait' : 'ready';
      });
    }
    var active = rows.filter(function (r) { return seconds(r.activeUntil) > 0; }).map(function (r) {
      var width = Math.max(0, Math.min(100, (r.activeUntil - Date.now()) / (Math.max(1, r.seconds) * 10)));
      return '<span>' + esc(r.name) + ' ' + seconds(r.activeUntil) + ' s<i style="width:' + width + '%"></i></span>';
    }).join('');
    if (active !== lastHud) { lastHud = active; hud.innerHTML = active; }
  }

  function coverChoices() {
    var cover = rows.filter(function (r) { return r.key === 'cover'; })[0];
    return cover && cover.choices || [];
  }

  function poor(r) { return stamina !== null && stamina < Number(r.stamina); }

  // The class alone, so a stamina bar that fills does not redraw the rows.
  function drawPoor() {
    if (!shown || !root) { return; }
    Array.prototype.forEach.call(root.querySelectorAll('[data-n]'), function (el) {
      var r = rows[Number(el.getAttribute('data-n'))];
      var cls = r && poor(r) ? 'row poor' : 'row';
      if (el.className !== cls) { el.className = cls; }
    });
  }

  function draw() {
    build();
    var html = '<div class="title" id="' + ID + '-title">Maneuvers</div>';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      html += '<button type="button" class="row' + (poor(r) ? ' poor' : '') + '" data-focus-key="' + esc(r.key) + '" data-n="' + i + '">' +
        '<span class="key">' + (i + 1) + '</span>' +
        '<span class="name">' + esc(r.name) + (r.half ? ' <span class="half">' + esc(r.half).toUpperCase() + '</span>' : '') + '</span>' +
        '<span class="cost">' + esc(r.stamina) + ' stamina · ' + esc(r.seconds || 0) + ' s</span>' +
        '<span data-countdown="' + i + '" class="' + (seconds(r.waitUntil) ? 'wait' : 'ready') + '">' + (seconds(r.waitUntil) ? seconds(r.waitUntil) + ' s' : 'Ready') + '</span>' +
        '</button>';
    }
    if (picking) {
      var choices = coverChoices();
      html += '<div class="cover"><div class="cover-title">Cover who?</div>' +
        choices.map(function (c, at) {
          return '<button type="button" class="row" data-focus-key="cover-' + Number(c.profile) + '" data-profile="' + Number(c.profile) + '">' +
            '<span class="key">' + String.fromCharCode(65 + at) + '</span>' +
            '<span class="name">' + esc(c.name) + '</span><span class="cost">' + esc(c.metres) + ' m</span></button>';
        }).join('') + (choices.length ? '' : '<div class="cost">Nobody within 3 m</div>') + '</div>';
    }
    put(panel, html);
    updateClock();
  }

  function pick(n) {
    var r = rows[n];
    if (!r) return;
    // Cover asks who first. One still waiting goes to the server, which
    // answers how long is left, like every other row.
    if (r.key === 'cover' && !seconds(r.waitUntil)) {
      picking = true;
      tell('maneuvers:refresh');
      draw();
      var first = root.querySelector && root.querySelector('[data-profile]');
      if (first) first.focus();
      return;
    }
    send(r.key);
  }

  function send(key) {
    var sent = false;
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say('/maneuver ' + key);
        sent = true;
      }
    } catch (e) { sent = false; }
    if (!sent) { tell('social:unavailable'); }
    close();
  }

  function open() {
    if (shown) return;
    picking = false;
    if (!rows.length) { close(); return; }
    draw();
    root.className = 'on';
    if (!shown) {
      shown = true;
      if (window.thornswoodDialog) window.thornswoodDialog.open(root, root.querySelector('.title'));
      tell('maneuvers:opened');
    }
  }
  function close() {
    picking = false;
    if (root) { root.className = ''; }
    if (shown) { shown = false; tell('maneuvers:closed'); }
  }
  function toggle() { if (shown) { close(); } else { open(); } }

  function setRows(next, name) {
    var now = Date.now();
    rows = Array.isArray(next) ? next.filter(function (r) { return r && r.key && r.name; }).map(function (r) {
      r.waitUntil = now + Math.max(0, Number(r.waitMs) || 0);
      r.activeUntil = now + Math.max(0, Number(r.activeMs) || 0);
      return r;
    }) : [];
    build();
    if (!clock) clock = setInterval(updateClock, 250);
    updateClock();
    if (typeof name === 'string') { keyName = name; }
    if (!shown) { return; }
    if (!rows.length) { close(); return; }
    draw();
  }

  window.thornswoodManeuvers = {
    setRows: setRows,
    setStamina: function (n) {
      stamina = typeof n === 'number' && isFinite(n) ? n : null;
      drawPoor();
    },
    toggle: toggle, open: open, close: close,
    canCover: function () { return rows.some(function (r) { return r.key === 'cover' && !seconds(r.waitUntil); }); },
    cover: function (profile) {
      if (Number.isSafeInteger(Number(profile)) && Number(profile) > 0) send('cover ' + Number(profile));
    },
    isOpen: function () { return shown; }
  };
  tell('maneuvers:ready');
})();
