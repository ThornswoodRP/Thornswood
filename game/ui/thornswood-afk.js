'use strict';
/*
  Are you still here? The window, page side (#1142).

  Patrick, 29 Sep: "we also need an AFK kick in game after 15 mins idle with
  the opportunity for a menu to pop after that 15 minutes with the option to
  click I am still here, if they do click I'm still here it resets, if not it
  kicks them to the main menu where they can rechoose their character and
  they automatically rejoin the queue". The window counts down 60 seconds
  (agreed the same day).

  The clock is thornswood-front.js's, not this page's: the front puts this up
  after 15 minutes with nothing from the keyboard, the mouse or the character,
  holds the keyboard for it (the 'afk' claim, so the button can be clicked),
  and takes the game back to the character choice when its own minute is up.
  This only draws the question and the seconds, and says when the button is
  pressed. Enter or Space press it too.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodAfk = { ask(secs), close(), isOpen(), left(), idle(since) }
    window.THORNSWOOD_AFK_ASK = secs  asks as soon as this file is in
    idle(since)  the clock in the corner, counting from since; 0 hides it.
                 The front sends a time only once somebody is idle (#10160).
    window.THORNSWOOD_AFK_IDLE = since  the same, for before this file is in
    page -> plugin  'afk:shown' | 'afk:here'
*/
(function () {
  if (window.thornswoodAfk) { return; }

  var ID = 'ts-afk';
  var root = null, elLeft = null, elStatus = null, elHere = null;
  var until = 0, timer = 0, duration = 60;
  var badge = null, idleAt = null, clock = 0;
  var elRing = null, elSeconds = null, elBell = null;
  var previousFocus = null, announced = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'afk:' + what); } catch (e) { }
  }

  var css = [
    '#ts-afk{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;',
    'background:var(--over);font-family:var(--font);color:var(--text);',
    'user-select:none;pointer-events:auto}',
    '#ts-afk.gone{display:none}',
    '#ts-afk .box{position:relative;box-sizing:border-box;width:560px;max-width:92vw;padding:30px 36px 28px;text-align:center;border-radius:12px;background:var(--win);',
    'box-shadow:0 30px 90px rgba(0,0,0,.8)}',
    '#ts-afk .eyebrow{font-size:13px;letter-spacing:.42em;text-transform:uppercase;color:var(--acc);margin-bottom:10px}',
    '#ts-afk .title{font-family:var(--head);font-size:36px;color:var(--bright);line-height:1.1}',
    '#ts-afk .left{font-size:18px;color:var(--acc);margin:16px 0 0}',
    '#ts-afk .ring{display:block;width:96px;height:96px;margin:18px auto 0}',
    '#ts-afk .ring-track{fill:none;stroke:var(--line);stroke-width:3}',
    '#ts-afk .ring-value{fill:none;stroke:var(--acc);stroke-width:3;stroke-linecap:round;transition:stroke-dashoffset .2s linear}',
    '#ts-afk .ring-number{fill:var(--bright);font-size:12px}',
    '#ts-afk .bell{display:inline-block;margin-left:8px;font-size:18px;letter-spacing:0}',
    '#ts-afk .bell.ringing{animation:ts-afk-bell .5s ease-in-out 4}',
    '@keyframes ts-afk-bell{25%{transform:rotate(18deg)}75%{transform:rotate(-18deg)}}',
    '#ts-afk-idle{position:fixed;right:20px;top:18px;z-index:2147482900;padding:4px 9px;border-radius:4px;',
    'font:16px Georgia,serif;color:#f4b38e;background:rgba(12,10,8,.76);text-shadow:0 1px 3px #000;pointer-events:none}',
    '#ts-afk-idle.gone{display:none}',
    '#ts-afk .spoken{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;',
    'clip:rect(0,0,0,0);white-space:nowrap;border:0}',
    '#ts-afk .here{margin-top:22px;border:1px solid var(--btnline);border-radius:6px;padding:9px 26px;font-size:18px;',
    'color:var(--bright);background:var(--btn);font-family:inherit;cursor:pointer}',
    '#ts-afk .here:hover,#ts-afk .here:focus-visible{background:var(--btnover);outline:2px solid var(--acc);outline-offset:2px}',
    '@media(prefers-reduced-motion:reduce){#ts-afk .bell.ringing{animation:none}#ts-afk .ring-value{transition:none}}'
  /*
    The box is no .panel, so nothing scales it: its pixels are the menus' own,
    --one, and those of the line in the corner are --hud, as for all that lies
    on the world (thornswood-scale.js).
  */
  ].join('').replace(/[^{}]+\{[^{}]*\}/g, function (rule) {
    return rule.replace(/([\d.]+)px/g, rule.indexOf('#ts-afk-idle') < 0 ? 'calc($1px*var(--one,1))' : 'calc($1*var(--hud))');
  });

  function mount() {
    if (root) { return; }
    var style = document.createElement('style');
    style.id = 'ts-afk-css';
    style.textContent = css;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.className = 'gone';
    root.innerHTML =
      '<div class="box" role="alertdialog" aria-modal="true" aria-labelledby="ts-afk-title" aria-describedby="ts-afk-why">' +
      '<div class="eyebrow">Thornswood<span class="bell" aria-hidden="true">&#128276;</span></div>' +
      '<div class="title" id="ts-afk-title">Are you still here?</div>' +
      '<div class="spoken" id="ts-afk-why">Idle for 15 minutes. Answer to stay in the world or return to the character choice.</div>' +
      '<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="ring-track" cx="20" cy="20" r="17"/>' +
      '<circle class="ring-value" cx="20" cy="20" r="17" transform="rotate(-90 20 20)" stroke-dasharray="106.8" stroke-dashoffset="0"/>' +
      '<text class="ring-number" x="20" y="21" text-anchor="middle" dominant-baseline="middle"></text></svg>' +
      '<div class="left"></div>' +
      '<div class="spoken" id="ts-afk-status" role="status" aria-live="polite" aria-atomic="true"></div>' +
      '<button class="here" type="button">I Am Still Here</button></div>';
    document.body.appendChild(root);
    badge = document.createElement('div');
    badge.id = 'ts-afk-idle';
    badge.className = 'gone';
    document.body.appendChild(badge);
    elLeft = root.querySelector('.left');
    elStatus = root.querySelector('#ts-afk-status');
    elHere = root.querySelector('.here');
    elRing = root.querySelector('.ring-value');
    elSeconds = root.querySelector('.ring-number');
    elBell = root.querySelector('.bell');
    elHere.addEventListener('click', here);
  }

  function drawIdle() {
    if (idleAt === null) { badge.className = 'gone'; return; }
    var seconds = Math.max(0, Math.floor((Date.now() - idleAt) / 1000));
    var label = 'Idle ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' · AFK';
    if (badge.textContent !== label) { badge.textContent = label; }
    if (badge.className) { badge.className = ''; }
  }

  function idle(since) {
    mount();
    idleAt = typeof since === 'number' && Number.isFinite(since) && since > 0 ? since : null;
    drawIdle();
    if (idleAt !== null && !clock) { clock = setInterval(drawIdle, 250); }
    if (idleAt === null && clock) { clearInterval(clock); clock = 0; }
  }

  // The game browser permits audio without a click. Each question owns one
  // brief synthesized chime, so no asset or background sound keeps playing.
  function chime() {
    var Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) { return; }
    var context;
    try {
      context = new Audio();
      var oscillator = context.createOscillator(), envelope = context.createGain();
      var start = context.currentTime;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(784, start);
      oscillator.frequency.setValueAtTime(1046.5, start + 0.15);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(0.13, start + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      oscillator.connect(envelope);
      envelope.connect(context.destination);
      function audioError(err) { console.warn('[thornswood AFK] Could not close audio context', err); }
      oscillator.onended = function () { context.close().catch(audioError); };
      oscillator.start(start);
      oscillator.stop(start + 0.46);
      if (context.state === 'suspended') { context.resume().catch(function (err) { console.warn('[thornswood AFK] Could not resume the chime', err); return context.close(); }).catch(audioError); }
    } catch (e) { console.warn('[thornswood AFK] Could not sound the away chime', e); if (context) { context.close().catch(function (err) { console.warn('[thornswood AFK] Could not close audio context', err); }); } }
  }

  function secondsLeft() { return Math.max(0, Math.ceil((until - Date.now()) / 1000)); }

  function tick() {
    if (!elLeft) { return; }
    var left = secondsLeft();
    elSeconds.textContent = String(left);
    elRing.setAttribute('stroke-dashoffset', String(106.8 * (1 - Math.min(1, left / duration))));
    elLeft.textContent = left > 0
      ? 'Back to the character choice in ' + left + (left === 1 ? ' second.' : ' seconds.')
      : 'Taking you back to the character choice.';
    // Keep the visible clock precise without speaking every second. If a
    // delayed tick crosses a milestone, announce the actual remaining time.
    var point = left > 30 ? 60 : left > 10 ? 30 : left > 0 ? 10 : 0;
    if (point !== announced) {
      elStatus.textContent = elLeft.textContent;
      announced = point;
    }
  }

  function isOpen() { return !!root && root.className !== 'gone'; }

  function ask(secs) {
    mount();
    if (isOpen()) { return; }
    previousFocus = document.activeElement;
    duration = Math.max(1, Number(secs) || 60);
    until = Date.now() + duration * 1000;
    announced = null;
    root.className = '';
    if (window.thornswoodThorns) {
      var hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud')) || 1;
      window.thornswoodThorns.put(root.querySelector('.box'), { size: 0.45 * hud });
    }
    elHere.focus();
    elBell.className = 'bell ringing';
    chime();
    tick();
    if (!timer) { timer = setInterval(tick, 250); }
    tell('shown');
  }

  function close() {
    if (timer) { clearInterval(timer); timer = 0; }
    if (root) {
      var ownedFocus = root.contains(document.activeElement);
      root.className = 'gone';
      elBell.className = 'bell';
      elStatus.textContent = '';
      if (ownedFocus && previousFocus && typeof previousFocus.focus === 'function' && document.body.contains(previousFocus)) {
        previousFocus.focus();
      }
      previousFocus = null;
    }
  }

  function here() {
    if (!isOpen()) { return; }
    close();
    tell('here');
  }

  window.addEventListener('keydown', function (ev) {
    if (!isOpen()) { return; }
    var k = ev.key || '';
    if (k === 'Tab') {
      ev.preventDefault();
      elHere.focus();
      return;
    }
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      if (ev.preventDefault) { ev.preventDefault(); }
      if (ev.repeat) { return; }
      here();
    }
  });

  window.thornswoodAfk = { ask: ask, close: close, isOpen: isOpen, left: secondsLeft, idle: idle };
  if (typeof window.THORNSWOOD_AFK_IDLE === 'number') { idle(window.THORNSWOOD_AFK_IDLE); }

  var asked = Number(window.THORNSWOOD_AFK_ASK) || 0;
  if (asked > 0) {
    window.THORNSWOOD_AFK_ASK = 0;
    ask(asked);
  }
})();
