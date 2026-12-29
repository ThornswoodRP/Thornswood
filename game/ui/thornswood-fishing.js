'use strict';
/*
  Fishing (the Server Mechanics package's catch game, 21 Dec 2026). E on a
  set of fishing supplies casts a line: a small bar while the line waits,
  then the catch game, then what came of it with Cast again.

  THE CONTRACT with thornswood-front.js and the server, the shape the
  carcass panel uses:

    window.thornswoodFishing = { open, close, isOpen, setData }
    page -> plugin  'fishing:ready' | 'fishing:opened' | 'fishing:closed'
    page -> server  '/fishing finish <token> <holds>', '/fishing again' and
                    '/fishing cancel', through window.thornswoodNet.say;
                    nobody types them (Patrick, 4 Oct).

  THE SERVER DECIDES THE CATCH. This page plays the game and sends what was
  held at each of its steps (pack); the server plays the same steps again
  (fishingReplay, game/gamemode/fishing.ts). So step below is the server's
  fishingStep and must stay it: game/tests/test-package-fishing.js runs both
  on the same holds.

  Hold the left mouse button or Space to raise the zone, let go to lower it.
*/
(function () {
  if (window.thornswoodFishing) { return; }

  var ID = 'ts-fishing', STEP_MS = 50, MAX_STEPS = 900;
  var data = null, shown = false, root = null;
  var held = false, play = null, frameAsked = 0;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'fishing:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { window.thornswoodNet.say(line); return true; }
    } catch (e) { /* the line is not sent; false says so and the server ends the cast itself */ }
    return false;
  }

  // ------------------------------------------------------------ the game --
  function firstFrame() {
    return { tick: 0, bar: 0.5, velocity: 0, fish: 0.5, progress: 0.2, perfect: true, caught: false,
      escaped: false, treasureProgress: 0, treasureCaught: false };
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function step(frame, up, game) {
    var tick = frame.tick + 1, elapsed = tick * STEP_MS;
    var swim = elapsed / 1000 * 1.2, phase = (game.seed % 1000) / 159;
    var drift = Math.sin(swim * game.speed + phase) * 0.28 + Math.sin(swim * 2.37 + phase) * (game.rare ? 0.14 : 0.08);
    var fish = clamp(0.5 + drift * Math.min(1, elapsed / 500), 0.06, 0.94);
    var velocity = frame.velocity + ((up ? -0.035 : 0.04) - frame.velocity) * (up ? 0.35 : 0.5);
    var half = game.barSize / 2, moved = frame.bar + velocity;
    var bar = clamp(moved, half, 1 - half);
    if (bar !== moved) { velocity = 0; }
    var inside = Math.abs(fish - bar) <= half;
    var progress = clamp(frame.progress + (inside ? 0.008 : elapsed <= 2000 ? 0 : -0.006), 0, 1);
    var treasureProgress = frame.treasureProgress, treasureCaught = frame.treasureCaught;
    if (game.treasure && !treasureCaught && tick >= game.treasure.appearTick) {
      var on = Math.abs(game.treasure.position - bar) <= half;
      treasureProgress = clamp(treasureProgress + (on ? 1 / 24 : -1 / 80), 0, 1);
      treasureCaught = treasureProgress >= 1;
    }
    var caught = progress >= 1;
    return { tick: tick, bar: bar, velocity: velocity, fish: fish, progress: progress, perfect: frame.perfect && inside,
      caught: caught, escaped: !caught && (progress <= 0 || tick >= MAX_STEPS),
      treasureProgress: treasureProgress, treasureCaught: treasureCaught };
  }
  /* '<steps>-<hex>', four steps a digit, the first step the highest bit. */
  function pack(inputs) {
    var hex = '';
    for (var i = 0; i < inputs.length; i += 4) { hex += parseInt((inputs.slice(i, i + 4) + '000').slice(0, 4), 2).toString(16); }
    return inputs.length + '-' + hex;
  }

  // ------------------------------------------------------------- the look --
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  font-family:var(--font);color:var(--text)}',
    '#' + ID + '.on{display:grid;place-items:center;place-content:center}',
    '#' + ID + '.waiting{place-items:end center;place-content:end center;padding-bottom:9vh;box-sizing:border-box}',
    '#' + ID + '.game,#' + ID + '.result{background:var(--veil)}',
    '#' + ID + ' .panel{position:relative;width:420px;max-width:calc(var(--sw,100vw) - 48px);max-height:calc(var(--sh,100vh) - 48px);',
    '  background:var(--win);border-radius:calc(var(--round) + 4px);',
    'box-shadow:0 24px 80px rgba(0,0,0,.7)}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:calc(var(--size,15px) + 12px);font-family:var(--head);font-weight:normal;line-height:1.1;',
    '  color:var(--bright);border-bottom:1px solid var(--line)}',
    '#' + ID + '.waiting h2{border-bottom:0;padding:14px 24px;font-size:calc(var(--size,15px) + 6px)}',
    '#' + ID + '.waiting .panel{display:flex;font-family:var(--head);align-items:center;justify-content:space-between}',
    '#' + ID + '.waiting .foot{border-top:0}',
    '#' + ID + '.waiting .play,#' + ID + '.waiting .said,#' + ID + '.result .play,#' + ID + '.game .said{display:none}',
    '#' + ID + ' .play{display:flex;justify-content:center;gap:20px;padding:20px 24px;user-select:none;cursor:pointer}',
    '#' + ID + ' .water{position:relative;width:84px;height:min(420px,calc(var(--sh,100vh)*.50));overflow:hidden;border:1px solid var(--edge);border-radius:6px;',
    '  background:linear-gradient(#417f91,#133b56 55%,#081d33)}',
    '#' + ID + ' .line{position:absolute;top:0;left:50%;width:1px;height:100%;background:rgba(210,222,203,.27)}',
    '#' + ID + ' .move{position:absolute;inset:0;pointer-events:none;will-change:transform}',
    '#' + ID + ' .zone{position:absolute;top:0;left:3px;right:3px;box-sizing:border-box;border:2px solid var(--acc);border-radius:4px;background:var(--edge)}',
    '#' + ID + ' .fish{position:absolute;left:18px;top:0;width:48px;height:30px;transform:translateY(-50%);fill:var(--bright)}',
    '#' + ID + ' .fish circle{fill:#17140f}',
    '#' + ID + ' .rare .fish{fill:#e9b54a}',
    '#' + ID + ' .chest{position:absolute;left:25px;width:34px;transform:translateY(-50%);display:none}',
    '#' + ID + ' .chest.up{display:block}',
    '#' + ID + ' .chest svg{display:block;width:34px;height:28px;fill:#7a4a22;stroke:var(--acc);stroke-width:2}',
    '#' + ID + ' .chest.got svg{fill:var(--acc)}',
    '#' + ID + ' .chest i{display:block;height:4px;margin-top:2px;background:var(--acc);transform-origin:left}',
    '#' + ID + ' .meter{width:14px;border:1px solid var(--edge);border-radius:7px;overflow:hidden;background:var(--tile)}',
    '#' + ID + ' .meter i{display:block;width:100%;height:100%;background:var(--acc);transform-origin:bottom;will-change:transform}',
    '#' + ID + ' .side{width:96px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}',
    '#' + ID + ' .share{font-size:calc(var(--size,15px) + 18px);color:var(--bright)}',
    '#' + ID + ' .key{font-size:calc(var(--size,15px) + 1px);color:var(--acc);border:1px solid var(--edge);border-radius:4px;padding:8px 14px}',
    '#' + ID + ' .key.down{background:var(--acc);color:var(--main-ink)}',
    '#' + ID + ' .said{padding:20px 24px;font-size:calc(var(--size,15px) + 3px);line-height:1.45;color:var(--bright)}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid var(--line);display:flex;gap:10px;justify-content:flex-end}',
    '#' + ID + ' button{font:max(12px,calc(var(--size) - .5px))/1.45 var(--font);cursor:pointer;min-height:30px;padding:0 13px;',
    '  border:1px solid var(--btnline);border-radius:var(--round);background:var(--btn);color:var(--bright);white-space:nowrap}',
    '#' + ID + ' button:focus-visible{outline:2px solid var(--acc);outline-offset:1px}',
    '#' + ID + ' button.go{background:linear-gradient(180deg,var(--main1),var(--main2));border-color:var(--mainline);color:var(--main-ink);font-weight:600}',
    '#' + ID + ' [data-do="again"]{display:none}',
    '#' + ID + '.result [data-do="again"]{display:block}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2></h2>' +
      '<div class="play"><div class="water"><div class="line"></div>' +
      '<div class="move" data-at="bar"><div class="zone"></div></div>' +
      '<div class="chest"><svg viewBox="0 0 36 30" aria-hidden="true"><path d="M4 13V9a5 5 0 0 1 5-5h18a5 5 0 0 1 5 5v4M3 13h30v14H3z"></path><path d="M15 11h6v7h-6z"></path></svg><i></i></div>' +
      '<div class="move" data-at="fish"><svg class="fish" viewBox="0 0 64 40" aria-hidden="true"><path d="M3 20 17 8v10C30-3 52 4 61 20 49 38 29 41 17 23v10z"></path><circle cx="48" cy="17" r="2"></circle></svg></div></div>' +
      '<div class="meter"><i></i></div>' +
      '<div class="side"><span class="share"></span><span class="key">Space</span></div></div>' +
      '<div class="said" role="status"></div>' +
      '<div class="foot"><button data-do="close">Close</button><button class="go" data-do="again">Cast Again</button></div></div>';
    document.body.appendChild(root);
    at('.play').addEventListener('pointerdown', function (e) {
      if (e.button === 0 && play) { e.preventDefault(); hold(true); }
    });
    at('[data-do="close"]').onclick = shut;
    at('[data-do="again"]').onclick = function () {
      if (data && data.stage === 'result') { data.stage = 'asked'; net('/fishing again'); }
    };
  }
  function at(q) { return root.querySelector(q); }
  function hold(on) {
    held = !!on;
    if (root) { at('.key').className = 'key' + (held ? ' down' : ''); }
  }

  /* One picture of the game, between the step before and this one. */
  function paint(a, b, part) {
    function mid(key) { return a[key] + (b[key] - a[key]) * part; }
    var game = play.game, progress = mid('progress');
    at('[data-at="bar"]').style.transform = 'translateY(' + ((mid('bar') - game.barSize / 2) * 100).toFixed(2) + '%)';
    at('[data-at="fish"]').style.transform = 'translateY(' + (mid('fish') * 100).toFixed(2) + '%)';
    at('.meter i').style.transform = 'scaleY(' + progress.toFixed(3) + ')';
    at('.share').textContent = Math.round(progress * 100) + '%';
    if (game.treasure) {
      at('.chest').className = 'chest' + (b.tick >= game.treasure.appearTick ? ' up' : '') + (b.treasureCaught ? ' got' : '');
      at('.chest i').style.transform = 'scaleX(' + mid('treasureProgress').toFixed(3) + ')';
    }
  }

  function begin() {
    play = { token: data.token, game: data.game, now: firstFrame(), before: firstFrame(), inputs: '', from: performance.now() };
    hold(false);
    at('.zone').style.height = (data.game.barSize * 100) + '%';
    at('.water').className = 'water' + (data.game.rare ? ' rare' : '');
    at('.chest').className = 'chest';
    if (data.game.treasure) { at('.chest').style.top = (data.game.treasure.position * 100) + '%'; }
    paint(play.before, play.now, 1);
    frameAsked = window.requestAnimationFrame(run);
  }
  function run(now) {
    if (!play) { return; }
    var elapsed = Math.max(0, now - play.from), want = Math.floor(elapsed / STEP_MS);
    while (play.now.tick < want) {
      play.before = play.now;
      play.inputs += held ? '1' : '0';
      play.now = step(play.now, held, play.game);
      if (play.now.caught || play.now.escaped) {
        paint(play.before, play.now, 1);
        net('/fishing finish ' + play.token + ' ' + pack(play.inputs));
        play = null;
        hold(false);
        return;
      }
    }
    paint(play.before, play.now, (elapsed - play.now.tick * STEP_MS) / STEP_MS);
    frameAsked = window.requestAnimationFrame(run);
  }
  function end() {
    if (frameAsked) { window.cancelAnimationFrame(frameAsked); frameAsked = 0; }
    play = null;
    hold(false);
  }

  function draw() {
    end();
    var stage = data.stage === 'playing' ? 'game' : data.stage === 'result' ? 'result' : 'waiting';
    root.className = 'on ' + stage;
    at('h2').textContent = stage === 'waiting' ? 'Line Cast' : stage === 'result' ? (data.caught ? 'Caught' : 'Fishing') :
      data.game.rare ? 'A rare fish' : 'A fish';
    at('.said').textContent = stage === 'result' ? String(data.text || '') : '';
    if (stage === 'game') { begin(); }
    if (stage === 'result') { at('[data-do="again"]').focus(); }
  }

  function open() {
    build();
    if (shown) { draw(); return; }
    shown = true;
    draw();
    if (window.thornswoodDialog) { window.thornswoodDialog.open(at('.panel'), at('h2')); }
    tell('opened');
  }
  function close() {
    if (!shown) { return; }
    shown = false;
    end();
    root.className = '';
    tell('closed');
  }
  function shut() {
    if (!shown) { return; }
    net('/fishing cancel');
    close();
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { shut(); return; }
    // Space is the line's while a fish is on it. Held past the end, it presses no button either.
    if (ev.code === 'Space' && (play || ev.repeat)) {
      ev.preventDefault();
      if (play) { hold(true); }
    }
  }, true);
  document.addEventListener('keyup', function (ev) {
    if (shown && ev.code === 'Space') { hold(false); }
  }, true);
  window.addEventListener('pointerup', function () { if (held) { hold(false); } });
  window.addEventListener('blur', function () { if (held) { hold(false); } });

  window.thornswoodFishing = {
    open: function () { if (data && data.open) { open(); } },
    close: shut,
    isOpen: function () { return shown; },
    step: step, firstFrame: firstFrame, pack: pack,
    setData: function (d) {
      data = d || null;
      if (!data || !data.open) { close(); return; }
      open();
    }
  };

  tell('ready');
})();
