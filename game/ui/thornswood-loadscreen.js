'use strict';
/*
  The loading screen (#3130): Thornswood's animated backdrop and one of its
  own hints, over every load, in place of Skyrim's model and Skyrim's hint.

  Patrick's ask: "replace the vanilla in-game loading screens with our same
  animated backdrop, and replace the vanilla hints with real Thornswood
  hints", and on 22 Oct: "it doesn't need to load the still photo first".

  WHY IN THE PAGE, AND WHY IT WORKS NOW. Djinn's first try (22 Oct, pulled)
  put the backdrop up from the plugin when the plugin heard the Loading Menu
  open. The plugin hears menus from the game's update, and no update runs
  while the game loads, so on dev the open and the close came together after
  the load was over and the backdrop flashed once. The engine now tells the
  page itself, from the game's own menu event on the game's thread, as the
  Loading Menu opens and closes, and draws the page while it is open
  (ThornswoodRP/skymp, LoadingScreen.h):

      window event 'skyrimPlatform:loading'  detail.loading true or false
      window.skyrimPlatformLoading           the same answer, for a page
                                             that comes up mid load

  The page is drawn from the swap chain's Present and the browser runs on
  its own threads, so the loop keeps playing through the load.

  WHAT IT SHOWS. The loop the main menu plays, thornswood-menu.webm (the
  game's browser has no H.264, so there is no .mp4, #4732), loaded and paused when the page comes
  up so its first frame is ready before any load. No still under it: until
  the first frame is decoded the screen is the page's dark colour, never a
  picture that the loop then replaces. Over it, low down, one hint from
  window.THORNSWOOD_HINTS, which Go.ps1 writes into thornswood-hints.js from
  site/data/site/lines.md, the one copy of the hints (#3147). Never the same
  hint twice running. Over the hint, what staff last announced, when they did
  within the hour.

  A character pick starts the same screen immediately, even before the first
  game tick. The preview can finish its own load during that wait. Only the
  chosen character arriving (or returning to the choice) ends the join.
  Ordinary loads still follow the native menu, underneath any visible choice.

  THE RECORD. 'load:up' and 'load:down' to thornswood-front.js, with this
  page's own clock and how far the loop played, because they are sent during
  the load and reach the plugin's log only after it.

  Plain like the choice page: no transitions, no hover, nothing to click
  (pointer-events none), and nothing calls loadUrl.
*/
(function () {
  if (window.thornswoodLoadscreen) { return; }

  var ID = 'ts-load';
  var root = null, elHint = null, elStaff = null, vid = null;
  var up = false, waiting = false, upAt = 0, playedFrom = 0, lastHint = '', stoppedMenu = null;
  var staffLine = '', staffAt = 0;
  var joining = false, spawning = false, arrivalTimer = 0;
  var nativeLoad = window.skyrimPlatformLoading === true;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'load:' + what); } catch (e) { }
  }

  function hints() {
    var h = window.THORNSWOOD_HINTS;
    var list = Array.isArray(h) ? h.filter(function (s) { return typeof s === 'string' && s; }) : [];
    var lore = window.THORNSWOOD_LORE;
    if (Array.isArray(lore)) lore.forEach(function (s) { if (typeof s === 'string' && s) list.push('~' + s); });
    return list;
  }

  // A hint at random, never the one shown last.
  function pickHint() {
    var h = hints();
    if (!h.length) { return ''; }
    var i = Math.floor(Math.random() * h.length);
    if (h.length > 1 && h[i] === lastHint) { i = (i + 1) % h.length; }
    lastHint = h[i];
    return h[i];
  }

  // Only key names mentioned as keys become keycaps. The source remains
  // ordinary text for Discord and the website; no HTML from it enters here.
  function drawHint(line) {
    elHint.textContent = '';
    var lore = line.charAt(0) === '~';
    elHint.className = lore ? 'hint lore' : 'hint';
    if (lore) { elHint.textContent = line.slice(1); return; }
    var keys = /\b(?:F[1-9]|F1[0-2]|Enter|Escape|[KVGNOHBYPJU])\b|\/(?=\s|$)/g;
    var at = 0, m;
    while ((m = keys.exec(line))) {
      // A standalone slash is the key. Slash commands remain ordinary words.
      if (m[0] === '/' && m.index > 0 && !/\s/.test(line.charAt(m.index - 1))) continue;
      var words = document.createElement('span'); words.textContent = line.slice(at, m.index);
      var key = document.createElement('span'); key.className = 'kc'; key.textContent = m[0];
      elHint.appendChild(words); elHint.appendChild(key);
      at = m.index + m[0].length;
    }
    if (!at) { elHint.textContent = line; return; }
    var rest = document.createElement('span'); rest.textContent = line.slice(at); elHint.appendChild(rest);
  }

  /*
    What staff last announced, over the hint. The announcement's own box is
    drawn over the world for ten seconds, and a load covers it, so somebody
    who was loading never saw it. It stays on the loading screens for an hour.
  */
  var STAFF_FOR = 3600000;
  function drawStaff() {
    if (elStaff) { elStaff.textContent = staffLine && Date.now() - staffAt < STAFF_FOR ? staffLine : ''; }
  }

  function choiceUp() {
    var s = document.getElementById('ts-select');
    return !!(s && s.className !== 'gone');
  }

  function mount() {
    if (root) { return; }
    var css = document.createElement('style');
    css.textContent = [
      '#' + ID + '{position:fixed;inset:0;z-index:2147483647;display:none;background:#0b0907;',
      'pointer-events:none;user-select:none;overflow:hidden;',
      'font-family:"Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;color:#e4d9bf}',
      '#' + ID + '.up{display:block}',
      '#' + ID + ' video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}',
      '#' + ID + ' .shade{position:absolute;left:0;right:0;bottom:0;height:34%;',
      'background:linear-gradient(to bottom,rgba(0,0,0,0) 0%,rgba(0,0,0,.72) 100%)}',
      '#' + ID + ' .hint{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);width:min(102vh,84vw);',
      // By the screen's height, as every menu is: 30 pixels on 1080, 40 on 1440, ultrawide or not.
      'text-align:center;font-size:max(18px,2.78vh);line-height:1.4;',
      'text-shadow:0 2px 6px rgba(0,0,0,.9),0 0 18px rgba(0,0,0,.7)}',
      '#' + ID + ' .hint:empty{display:none}'
      , '#' + ID + ' .lore{font-style:italic;color:#d8cba8}'
      , '#' + ID + ' .kc{display:inline-block;min-width:1.5em;padding:0 .35em;margin:0 .1em;border:1px solid rgba(228,217,191,.55);border-bottom-width:3px;border-radius:5px;',
      'background:rgba(20,16,10,.7);font:600 .82em "Segoe UI",sans-serif;line-height:1.45;vertical-align:.08em;text-shadow:none}'
      , '#' + ID + ' .ann{position:absolute;left:50%;bottom:calc(7% + 3.4em);transform:translateX(-50%);max-width:84vw;overflow:hidden;text-overflow:ellipsis;',
      'font:600 calc(15*var(--hud)) "Segoe UI",sans-serif;letter-spacing:.06em;color:#e9d19b;background:rgba(0,0,0,.5);border:1px solid rgba(198,170,109,.45);padding:5px 14px;border-radius:4px;white-space:nowrap}',
      '#' + ID + ' .ann:empty{display:none}'
    ].join('');
    (document.head || document.documentElement).appendChild(css);

    root = document.createElement('div');
    root.id = ID;
    root.setAttribute('aria-hidden', 'true');

    vid = document.createElement('video');
    vid.muted = true; vid.loop = true; vid.autoplay = false;
    vid.setAttribute('muted', ''); vid.setAttribute('playsinline', '');
    vid.preload = 'auto';
    vid.onerror = function () {
      // No loop that plays: the screen stays the dark colour with the hint
      // on it.
      try { vid.remove(); } catch (e) { }
      vid = null;
      tell('no loop plays here, the hint stays on the dark');
    };
    vid.src = 'thornswood-menu.webm';
    root.appendChild(vid);

    var shade = document.createElement('div');
    shade.className = 'shade';
    root.appendChild(shade);

    elStaff = document.createElement('div');
    elStaff.className = 'ann';
    root.appendChild(elStaff);

    elHint = document.createElement('div');
    elHint.className = 'hint';
    root.appendChild(elHint);

    (document.body || document.documentElement).appendChild(root);
  }

  function show() {
    mount();
    if (up) { return; }
    if (!joining && choiceUp()) { waiting = true; return; }
    waiting = false;
    up = true;
    upAt = Date.now();
    drawHint(pickHint());
    drawStaff();
    // Last in the page, so it is over every overlay of the same z-index.
    try { root.parentNode.appendChild(root); } catch (e) { }
    root.className = 'up';
    playedFrom = vid ? vid.currentTime : 0;
    if (vid) {
      try {
        var p = vid.play();
        if (p && typeof p.catch === 'function') { p.catch(function () { }); }
      } catch (e) { }
    }
    tell('up at ' + upAt);
  }

  function stopMenuMusic() {
    // The menu theme carries through the first load into the world, then
    // belongs to the menu no longer. Later loading screens stay quiet.
    if (stoppedMenu !== window.thornswoodSelect && window.thornswoodSelect && window.thornswoodSelect.stopMusic) {
      window.thornswoodSelect.stopMusic();
      stoppedMenu = window.thornswoodSelect;
    }
  }

  function hide(keepMusic) {
    waiting = false;
    if (!up) { return; }
    up = false;
    if (root) { root.className = ''; }
    if (!keepMusic) stopMenuMusic();
    var played = 0;
    if (vid) {
      played = vid.currentTime - playedFrom;
      if (played < 0 && vid.duration) { played += vid.duration; }
      try { vid.pause(); } catch (e) { }
    }
    var now = Date.now();
    tell('down at ' + now + ', up ' + (now - upAt) + ' ms, the loop played ' + played.toFixed(2) + ' s');
  }

  function begin() {
    if (joining) return;
    joining = true;
    spawning = false;
    show();
  }

  function finish(cancelled) {
    if (!joining) return;
    if (arrivalTimer) clearTimeout(arrivalTimer);
    arrivalTimer = 0;
    joining = spawning = false;
    if (cancelled || !nativeLoad) hide(cancelled);
  }

  function failed() {
    if (!joining) return;
    finish(true);
    tell('failed');
  }

  function onLoading(loading) {
    nativeLoad = loading;
    if (loading) show();
    else if (!joining) hide();
  }

  window.addEventListener('skyrimPlatform:loading', function (e) {
    onLoading(!!(e && e.detail && e.detail.loading));
  });

  // The choice going while a load is still on brings this up then.
  function watchChoice() {
    var s = document.getElementById('ts-select');
    if (!s || typeof MutationObserver !== 'function') { return; }
    new MutationObserver(function () {
      if (choiceUp()) return;
      if (window.skyrimPlatformLoading === true) { if (waiting) show(); }
      else if (!up) stopMenuMusic();
    }).observe(s, { attributes: true, attributeFilter: ['class'] });
  }

  function start() {
    mount();
    watchChoice();
    var select = window.thornswoodSelect;
    if (select && select.isJoining && select.isJoining()) begin();
    if (window.skyrimPlatformLoading === true) { show(); }
  }

  window.thornswoodLoadscreen = {
    begin: begin,
    accepted: function () {
      // Give the server its full three minutes to explain a missing pass
      // (#11261) before recovering from a missing owner message.
      if (joining && !spawning && !arrivalTimer) arrivalTimer = setTimeout(failed, 210000);
    },
    spawning: function () {
      // A move or disconnect left over from the last character cannot
      // complete a pick that has not even been sent to the engine yet.
      if (!joining || !window.thornswoodSelect.hasSeat()) return;
      spawning = true;
      if (arrivalTimer) clearTimeout(arrivalTimer);
      arrivalTimer = 0;
    },
    arrived: function () { if (spawning) finish(false); },
    failed: function () { if (spawning) failed(); },
    cancel: function () { finish(true); },
    // Handed over by the announcement's owner script (staff-world.ts).
    staff: function (text) {
      staffLine = typeof text === 'string' ? text : '';
      staffAt = Date.now();
      drawStaff();
    },
    isUp: function () { return up; },
    hint: function () { return elHint ? lastHint.replace(/^~/, '') : ''; }
  };

  if (document.body) { start(); }
  else { document.addEventListener('DOMContentLoaded', start); }
})();
