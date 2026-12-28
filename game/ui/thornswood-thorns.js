'use strict';
/*
  The thorn border, drawn round a box (#10377).

  D'ren gave it for the character choice: two vines with red thorns, a gem in
  the middle of the top and the bottom, and a small star half way down each
  side, which only a low box shows. thornswood-thorns.webp is that one picture, and this file puts it
  round a box of any size:

      window.thornswoodThorns.put(box)
      window.thornswoodThorns.put(box, { size: .42, foot: false })

  size is how large the drawing is, 0.5 unless told: smaller for a small
  question. foot false leaves the gem at the bottom out, where a small box
  has its buttons. shine(box, on) lights the gem at the top.

  The box needs a position of its own (relative, absolute or fixed) and must
  not cut off what hangs over its edge. The vine runs along the box's edge,
  with the thorns over both sides of it. Calling it again for the same box
  does nothing. Without the picture the box simply has no thorns.

  NOTHING IS STRETCHED. Each of the four corners is drawn at its own size
  with its two arms, and an arm runs to the middle of its side. Where a side
  is longer than its two arms, the arm turns back on itself in the middle of
  the vine and forward again, which has no seam: the vine is the same pixel
  on both sides of each turn. The gem lies over the place the arms meet at
  the top and the bottom. Down a long side they meet in plain vine, and down
  a short one the star lies over the place.

  It is a canvas and not a border-image because border-image can only stretch
  or repeat a side, and the gem is in the middle of it. The canvas takes no
  mouse, and is drawn again only when its box or the window changes size.
*/
(function () {
  if (window.thornswoodThorns) { return; }

  // The drawing, in its own pixels.
  var W = 1536, H = 1024;
  var CORNER = 130;                                      // a corner's square, and how deep a side is
  var VINE = { left: 45, top: 53, right: 46, bottom: 57 }; // from the picture's edge to the middle of the vine
  var SIZE = 0.8;                                        // a pixel of the drawing, in the page's, as in D'ren's menu
  // Where an arm may turn: plain vine, clear of the corner and of the middle's own curls.
  // Down a side the arms stop short of the star, which that menu has not got: 331 pixels from
  // the top and from the bottom the vine looks the same, so the two arms meet there unseen.
  var TURN = { across: [160, W / 2 - 130], down: [160, 320] };
  // plain is how far an arm along the top or the bottom goes where no gem lies over the middle.
  var WHOLE = { across: W / 2, plain: W / 2 - 130, down: 331 };
  // What lies over the middle of each side: its centre and its points, half as wide and half as high.
  var MIDDLES = [
    { x: 768, y: 54, w: 35, h: 46, side: 'top' }, { x: 768, y: 966, w: 35, h: 46, side: 'bottom' },
    { x: 45, y: 510, w: 28, h: 36, side: 'left' }, { x: 1490, y: 510, w: 28, h: 36, side: 'right' }
  ];

  /*
    An arm's run from its corner to the middle of its side: the stretches of
    the drawing it is made of, each [from, to] in pixels from the corner, one
    after the other. need is how long the arm has to be, whole how long it is
    drawn, turn the two ends of the part it may turn back in.
  */
  function run(need, whole, turn) {
    if (need <= whole) { return need > CORNER ? [[CORNER, need]] : []; }
    var more = need - whole, room = turn[1] - turn[0];
    var turns = Math.ceil(more / 2 / room), back = more / 2 / turns;
    var far = (turn[0] + turn[1] + back) / 2, near = far - back;
    var out = [[CORNER, far]];
    for (var i = 0; i < turns; i++) {
      out.push([far, near]);
      out.push([near, i === turns - 1 ? whole : far]);
    }
    return out;
  }

  /* One corner and its two arms. right and bottom say which; w and h are the canvas in the drawing's pixels; gem is whether its long side has one. */
  function corner(g, art, right, bottom, w, h, gem) {
    // One stretch along an arm, a pixel longer than it is so the next one covers its end.
    function piece(from, to, at, down) {
      var back = to < from, low = Math.min(from, to), long = Math.abs(to - from) + 1;
      if (back) { low -= 1; }
      var far = down ? bottom : right;                   // the arm runs up or left from its corner
      var size = down ? H : W, room = down ? h : w;
      var src = far ? size - low - long : low;
      var put = far ? room - at - long : at;
      g.save();
      if (down) {
        g.translate(right ? w - CORNER : 0, back ? put * 2 + long : 0);
        g.scale(1, back ? -1 : 1);
        g.drawImage(art, right ? W - CORNER : 0, src, CORNER, long, 0, put, CORNER, long);
      } else {
        g.translate(back ? put * 2 + long : 0, bottom ? h - CORNER : 0);
        g.scale(back ? -1 : 1, 1);
        g.drawImage(art, src, bottom ? H - CORNER : 0, long, CORNER, put, 0, long, CORNER);
      }
      g.restore();
    }
    g.save();
    // Its own quarter, so an arm never runs past the middle.
    g.beginPath(); g.rect(right ? w / 2 : 0, bottom ? h / 2 : 0, w / 2, h / 2); g.clip();
    g.drawImage(art, right ? W - CORNER : 0, bottom ? H - CORNER : 0, CORNER, CORNER,
      right ? w - CORNER : 0, bottom ? h - CORNER : 0, CORNER, CORNER);
    [false, true].forEach(function (down) {
      var at = CORNER;
      run(down ? h / 2 : w / 2, down ? WHOLE.down : gem ? WHOLE.across : WHOLE.plain, down ? TURN.down : TURN.across).forEach(function (p) {
        piece(p[0], p[1], at, down);
        at += Math.abs(p[1] - p[0]);
      });
    });
    g.restore();
  }

  function draw(canvas, art) {
    var wide = canvas.offsetWidth, high = canvas.offsetHeight;
    if (!wide || !high) { return; }
    // The page scales its boxes to the screen, so the canvas has the pixels the screen shows.
    var dots = canvas.getBoundingClientRect().width / wide * (window.devicePixelRatio || 1);
    var cw = Math.round(wide * dots), ch = Math.round(high * dots);
    if (canvas.width === cw && canvas.height === ch && canvas.drawn) { return; }
    canvas.width = cw; canvas.height = ch; canvas.drawn = true;
    var g = canvas.getContext('2d'), k = canvas.thorns.size * dots, w = cw / k, h = ch / k;
    g.imageSmoothingQuality = 'high';
    g.scale(k, k);
    corner(g, art, false, false, w, h, true); corner(g, art, true, false, w, h, true);
    corner(g, art, false, true, w, h, canvas.thorns.foot); corner(g, art, true, true, w, h, canvas.thorns.foot);
    MIDDLES.forEach(function (m) {
      if (m.side === 'bottom' && !canvas.thorns.foot) { return; }
      // Only a side too short for the arms to meet in plain vine has its star, over the place they meet.
      if ((m.side === 'left' || m.side === 'right') && h / 2 >= WHOLE.down) { return; }
      var x = m.side === 'left' ? m.x : m.side === 'right' ? w - (W - m.x) : w / 2;
      var y = m.side === 'top' ? m.y : m.side === 'bottom' ? h - (H - m.y) : h / 2;
      g.save();
      g.beginPath(); g.moveTo(x - m.w, y); g.lineTo(x, y - m.h); g.lineTo(x + m.w, y); g.lineTo(x, y + m.h); g.clip();
      g.drawImage(art, m.x - m.w, m.y - m.h, m.w * 2, m.h * 2, x - m.w, y - m.h, m.w * 2, m.h * 2);
      g.restore();
    });
  }

  var art = null, ready = false, boxes = [];
  function drawAll() {
    if (!ready) { return; }
    boxes = boxes.filter(function (c) { return c.isConnected; });
    boxes.forEach(function (c) { draw(c, art); });
  }
  // A box that changes size, or is shown, is drawn once it is laid out.
  var watch = window.ResizeObserver ? new window.ResizeObserver(drawAll) : null;
  // The window's size changes the scale of a box and not always its own size.
  window.addEventListener('resize', function () { window.requestAnimationFrame(drawAll); });

  function put(box, how) {
    if (!box || !watch) { return; }
    for (var i = 0; i < box.children.length; i++) { if (box.children[i].className === 'ts-thorns') { return; } }
    var canvas = document.createElement('canvas');
    var size = how && how.size || SIZE;
    canvas.thorns = { size: size, foot: !how || how.foot !== false };
    canvas.className = 'ts-thorns';
    // The page's own, in no panel's markup: a panel that draws itself again leaves it (thornswoodDialog.patch).
    canvas.thornswoodOwn = true;
    canvas.setAttribute('aria-hidden', 'true');
    // Measured from the box's own edge, its border included.
    var line = window.getComputedStyle(box);
    function out(side) { return VINE[side] * size + (parseFloat(line['border-' + side + '-width']) || 0) / 2; }
    canvas.style.cssText = 'position:absolute;z-index:2;pointer-events:none;' +
      'left:' + -out('left') + 'px;top:' + -out('top') + 'px;' +
      'width:calc(100% + ' + (out('left') + out('right')) + 'px);height:calc(100% + ' + (out('top') + out('bottom')) + 'px)';
    box.appendChild(canvas);
    boxes.push(canvas);
    watch.observe(canvas);
    if (art) { return; }
    art = new window.Image();
    art.onload = function () { ready = true; drawAll(); };
    art.onerror = function () { console.warn('The thorn border has no picture: thornswood-thorns.webp did not load.'); };
    art.src = 'thornswood-thorns.webp';
  }

  /* Light round the gem at the top of a box, while something waits for whoever it belongs to. */
  function shine(box, on) {
    var light = box.querySelector(':scope > .ts-shine');
    if (light) { light.style.display = on ? '' : 'none'; return; }
    if (!on) { return; }
    light = document.createElement('div');
    light.className = 'ts-shine';
    light.thornswoodOwn = true;
    light.setAttribute('aria-hidden', 'true');
    light.style.cssText = 'position:absolute;z-index:3;pointer-events:none;left:50%;top:0;width:150px;height:150px;margin:-75px 0 0 -75px;' +
      'background:radial-gradient(circle,rgba(214,232,255,.85) 0,rgba(134,180,255,.55) 12%,rgba(96,150,240,.28) 32%,transparent 68%);mix-blend-mode:screen';
    box.appendChild(light);
  }

  window.thornswoodThorns = { put: put, run: run, shine: shine };
})();
