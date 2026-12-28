'use strict';
/*
  Every panel scales with the screen, and with one text size (#4474).

  The game's browser is the size of the screen, and every panel is a box laid
  out in CSS pixels for 1920 by 1080. On a bigger screen the box stayed that
  size, so at 2560 by 1440 the P panel, the notice board, a trade and the drop
  box filled a smaller share of it, and at 3840 by 2160 a quarter, while the
  skills panel and the journal had a fit() of their own that scaled them up
  (#958). There was no text size either: somebody who wanted the words bigger
  on any screen could not have them.

  So one rule for every panel, here: laid out for 1920 by 1080 and scaled by
  the smaller of the two ratios, up on a bigger screen and down on a smaller
  one, though never under the size it was laid out in (A SMALL SCREEN), then
  times the text size chosen in the game's Settings (Thornswood.ini
  TextSize, a percent, which thornswood-front.js hands over as
  window.THORNSWOOD.textSize). So a menu takes the same share of the screen's
  height on every screen from 1920 by 1080 up, and so do the words, the
  buttons, the pictures and the gaps in it.

  A SMALL SCREEN. The smallest words of a panel are 12 pixels at 1080, which is
  as small as they can be read. Scaled down with the screen they were 8 at 1280
  by 720. So under 1080 nothing gets smaller: the box takes more of the screen
  instead, and scrolls what does not fit. And the widest pages, the skill tree
  and the lists with prices, need 1040 by 585 of a box's own pixels at the
  largest words, so the scale chosen in Settings draws them as large as leaves
  that: 1.23 at most at 1280 by 720, and all of the 1.5 from 1560 by 878 up.

  A SCREEN WIDER THAN 16:9. There the height alone would leave a menu small
  print in the middle of a wide screen (Patrick, 27 Dec 2026). So what is over
  is shared: everything is drawn larger by the square root of how much wider
  than 16:9 the screen is, 1.16 at 3440 by 1440 and 1.25 at most, and the rest
  goes to the width (HOW WIDE).

  THE SCREEN IN A BOX'S OWN PIXELS. A box's css is laid out first and scaled
  after, so 100vw and 100vh in it are the wrong size by the scale. A box asked
  to be as tall as the window came out 1440 at 3440 by 1440 before it was
  scaled, was then not scaled at all, because it already filled the screen, and
  its words stayed the size they are at 1080. The page has --sw and --sh, the
  screen's width and height in a box's own pixels: 2580 and 1080 at 3440 by
  1440, 1280 and 720 at 1280 by 720. A box's own sizes are always written with
  them, var(--sw,100vw), and never with vw or vh, and then a bigger text size
  leaves less room and the box is laid out for it. One that is still bigger
  than the screen with 36 pixels of its own to spare on each side,
  which the thorns round it take, is drawn as big as fits.

  WHAT IT SCALES. Each panel is a root of ours on <body>, its id ts-
  something, holding its box, .panel. The box is scaled with a
  transform about its centre, so its layout and its own max sizes are what
  they were; the root's flex centring keeps it in the middle. A box that
  stands at one side of the screen says transform-origin in its own styles.

  HOW WIDE. The smaller ratio is the height's on an ultrawide screen, so a box
  laid out for 1920 across took 46 percent of a 3440 by 1440 screen and not the
  61 it takes at 16:9. --wide on the page says how
  many times 1920 the screen is across once scaled: 1 at 16:9 and narrower,
  1.16 at 3440 by 1440, and 1.7 at most, where a line of words would be too
  long to follow. A panel that shows lists or columns multiplies its width by
  it, and so has room for more of them at the same size of words. It multiplies
  it by --big too, the Menu size somebody chose in Settings against the
  standard one (thornswood-theme.js): calc(980px*var(--wide,1)*var(--big,1)).
  A question or a small prompt keeps its width.

  WHAT LIES ON THE WORLD. A line or a small box drawn over the world has no
  panel to scale: it is laid out in --hud, the pixel the panels have, 1px at
  1080 and 1.33 at 1440, calc(260*var(--hud)). In plain pixels it kept its size
  on every screen, and at 3440 by 1440 the bearing to a quest was drawn at
  three quarters of what it is at 1080. It never goes under 1px: a line over the
  world has nothing behind it, and smaller than that it cannot be read. A
  question over the world that is no panel takes the menus' scale from --one.

  A BOX WITH LESS ROOM. --room on a box is the share of the screen's width it
  may take, 1 when it does not say: .49 for the character choice beside the
  live character. --over is how far what hangs outside a box reaches past each
  edge, in the box's own pixels, 36 when it does not say.

  WHEN. When a root is added to <body>, when one is shown (its style, class
  or hidden changes), when the window changes size, and when the front hands
  over a new text size (thornswoodScale.settings, called from
  chatSettingsToPage). A hidden box has no size to measure, so it is fitted
  when it is shown.

  THE CONTRACT
    window.thornswoodScale = {
      ratio(w, h)           the smaller of w/1920 and h/1080
      screen(w, h)          that, never under 1, and what a screen wider than 16:9 adds
      text()                the text size as a ratio, 1 when none was chosen
      drawn(w, h)           screen times text, as far as the widest pages have room
      scaleFor(w, h, bw, bh, room, over) the scale for a box bw by bh: that, and
                             never more than fits on the screen
      wide(w, h)            how many times 1920 the screen is across, from 1 to 1.7
      fit(panel)            scales one box now
      fitAll()              scales every box of ours now
      settings()            the front changed the text size: fitAll
    }
  game/tests/test-4474-panel-scale.js holds it.
*/
(function () {
  if (window.thornswoodScale) { return; }

  var BASE_W = 1920, BASE_H = 1080, MAX_WIDE = 1.7, MOST_LARGER = 1.25, EDGE = 36, LEAST_W = 1040, LEAST_H = 585;
  // How large the thorns are drawn, where it is not the usual.
  var SMALL = { size: 0.4, foot: false };
  var USUAL = { size: 0.5 }, THORNS = { 'ts-menu': { size: 0.6 }, 'ts-pet': SMALL, 'ts-dungeon': SMALL, 'ts-carcass': SMALL, 'ts-fishing': SMALL, 'ts-maneuvers': SMALL };
  // The Settings panel's choices, in percent; anything else is 100.
  var TEXT_CHOICES = [85, 100, 115, 130, 150];

  function ratio(w, h) {
    var s = Math.min(w / BASE_W, h / BASE_H);
    // A window with no size yet (the page before it is shown) has no ratio.
    return isFinite(s) && s > 0 ? s : 1;
  }
  function screen(w, h) {
    var wider = w * BASE_H / (h * BASE_W);
    return Math.max(1, ratio(w, h) * (wider > 1 && isFinite(wider) ? Math.min(Math.sqrt(wider), MOST_LARGER) : 1));
  }

  function text() {
    var c = window.THORNSWOOD;
    var n = c ? Number(c.textSize) : 100;
    return (TEXT_CHOICES.indexOf(n) >= 0 ? n : 100) / 100;
  }

  function wide(w, h) {
    var n = w / drawn(w, h) / BASE_W;
    return n > 1 ? Math.min(n, MAX_WIDE) : 1;
  }

  function drawn(w, h) {
    var s = screen(w, h) * text(), most = Math.min(w / LEAST_W, h / LEAST_H);
    return most > 0 && isFinite(most) ? Math.min(s, Math.max(1, most)) : s;
  }

  function widen() {
    var page = document.documentElement.style, w = window.innerWidth, h = window.innerHeight, s = drawn(w, h);
    page.setProperty('--sw', (w / s).toFixed(1) + 'px');
    page.setProperty('--sh', (h / s).toFixed(1) + 'px');
    page.setProperty('--wide', wide(w, h).toFixed(3));
    page.setProperty('--one', s.toFixed(3));
    page.setProperty('--hud', Math.max(1, ratio(w, h)).toFixed(3) + 'px');
  }

  function scaleFor(w, h, bw, bh, room, over) {
    var most = Infinity, edge = 2 * (isFinite(over) ? over : EDGE);
    if (bw > 0) { most = Math.min(most, w * (room || 1) / (bw + edge)); }
    if (bh > 0) { most = Math.min(most, h / (bh + edge)); }
    // A box that does not fit at its own size is drawn by the screen, so it is one size whatever is in it.
    if (most < 1) { return Math.min(most, w / BASE_W, h / BASE_H); }
    return Math.min(drawn(w, h), most);
  }

  function fit(panel) {
    // How far the screen and the text size ask for: a box that fills the screen lays itself out by it.
    panel.style.setProperty('--scale', drawn(window.innerWidth, window.innerHeight).toFixed(3));
    var bw = panel.offsetWidth, bh = panel.offsetHeight;
    if (!bw || !bh) { return; }
    var own = getComputedStyle(panel);
    var s = scaleFor(window.innerWidth, window.innerHeight, bw, bh, parseFloat(own.getPropertyValue('--room')), parseFloat(own.getPropertyValue('--over')));
    panel.style.transform = s === 1 ? '' : 'scale(' + s.toFixed(3) + ')';
  }

  function ours(el) {
    return !!(el && el.nodeType === 1 && el.parentNode === document.body &&
              /^ts-/.test(el.id || ''));
  }

  function boxOf(root) {
    var kids = root.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (/(^|\s)panel(\s|$)/.test(kids[i].className || '')) { return kids[i]; }
    }
    return null;
  }

  function fitRoot(root) {
    if (!ours(root)) { return; }
    var box = boxOf(root);
    if (!box) { return; }
    // The border every menu has (thornswood-thorns.js). The character choice puts its own.
    if (root.id !== 'ts-select' && window.thornswoodThorns) { window.thornswoodThorns.put(box, THORNS[root.id] || USUAL); }
    fit(box);
  }

  function fitAll() {
    widen();
    if (!document.body) { return; }
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) { fitRoot(kids[i]); }
  }

  function watch() {
    if (!document.body || typeof MutationObserver === 'undefined') { return; }
    var shown = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) { fitRoot(list[i].target); }
    });
    var watched = [];
    function follow(el) {
      if (!ours(el) || watched.indexOf(el) >= 0) { return; }
      watched.push(el);
      shown.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
      fitRoot(el);
    }
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) { follow(kids[i]); }
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var added = list[i].addedNodes || [];
        for (var j = 0; j < added.length; j++) { follow(added[j]); }
      }
    }).observe(document.body, { childList: true });
  }

  window.thornswoodScale = {
    ratio: ratio, screen: screen, text: text, drawn: drawn, wide: wide, scaleFor: scaleFor, fit: fit, fitAll: fitAll,
    settings: fitAll, BASE_W: BASE_W, BASE_H: BASE_H, TEXT_CHOICES: TEXT_CHOICES
  };
  widen();
  window.addEventListener('resize', fitAll);
  if (document.body) { watch(); }
  else { document.addEventListener('DOMContentLoaded', watch); }
})();
