'use strict';
/*
  THE LOOK OF EVERY PANEL OPENED IN THE WORLD: the notice board, the drop box,
  a stall, a trade, a trader, a ride, a ship or cart, repair, preserving,
  treating and the away check. Patrick approved one set of drawings for them
  all, drawn with one stylesheet, and each panel had its own copy of an older
  look instead: other fonts, other button shapes, other greys, eleven places
  to change one colour. This file is that one stylesheet. The Esc menu and its
  pages are not drawn with it.

  THE COLOURS ARE VARIABLES ON THE PANEL'S ROOT, the names below and nothing
  else in the rules, so a theme is a change of these names on the root.
  --dim and --faint are a shade lighter than the drawing's: its own were under
  the 4.5 to 1 that game/tests/test-4474-text-sizes.js holds small words to.

  index.html loads this right after thornswood-scale.js, before any panel. Each
  panel is a root on <body>, id ts- something, holding its box, .panel, which
  is what thornswood-scale.js scales.

  Each rule sets what it needs, because the front's stylesheet in this same
  document takes margin, padding, border and background off every element.
  A gradient names a plain colour behind it, which is what a word's contrast
  is measured on. There are no transitions: a panel is patched every second while it counts.

  THE CONTRACT
    window.thornswoodKit = {
      css(id, width)      the stylesheet for the panel whose root is #id, that wide
                          at 16:9 and wider on a wider screen (thornswood-scale.js)
      frame(id, title)    the box: head, body (.pb.body), foot and two closes.
                          The parts it fills are #id-title, -sub, -extra,
                          -body, -count, -acts, and both closes are [data-shut]
      mount(id, title, css, close)
                          puts the stylesheet and the frame on the page, once:
                          both closes and a click beside the box call close.
                          Gives back the root
      sheet(attrs, html, over)
                          a page laid over the panel, attrs its own (its class
                          has sheet in it) and over the layer's
      ringed(host)        the thorns round the one in host, once it is drawn
      esc(text)           for text and for double-quoted attributes
      meter(share, kind)  a bar, share 0 to 1; kind 'lo' red, 'hi' green
      until(ms, shape)    a time that counts down in place: 'dhms' for days,
                          'hms' for hours, 'ms' for minutes
      untilBar(ms, total) a bar that fills as that time passes
      time(ms, shape)     the words until shows
      live(root, due)     counts every until in root each second; due() is
                          called when one has run out, at most every 5 seconds.
                          Buttons with data-lapses in a run out time's row are
                          disabled
                          Gives back what stops it
    }
*/
(function () {
  if (window.thornswoodKit) { return; }

  var VARS = {
    veil: 'rgba(0,0,0,.3)', over: 'rgba(0,0,0,.55)', size: '15px', round: '5px', win: 'linear-gradient(180deg,rgba(24,21,16,.97),rgba(11,10,8,.97)) rgba(24,21,16,.97)',
    sheet: '#15120d', card: 'rgba(0,0,0,.22)', field: 'rgba(0,0,0,.35)', list: '#17140f',
    text: '#d9cfb4', bright: '#f6e9c8', muted: 'rgba(217,207,180,.8)', dim: 'rgba(217,207,180,.7)',
    faint: 'rgba(217,207,180,.64)', acc: '#e9d19b', acc2: '#b8944f', accline: 'rgba(198,170,109,.55)',
    accsoft: 'rgba(201,162,75,.14)', btn: 'rgba(198,170,109,.08)', btnline: 'var(--accline)', btnbad: 'transparent', btnover: 'rgba(198,170,109,.16)',
    main: 'linear-gradient(180deg,var(--main1),var(--main2)) var(--main2)', main1: 'var(--acc)', main2: 'var(--acc2)', mainline: 'var(--acc2)', 'main-ink': '#1b1408', 'acc-ink': '#1b1408',
    tile: 'var(--card)', tileline: 'var(--line2)', rowline: 'var(--line)',
    line: 'rgba(198,170,109,.22)', line2: 'rgba(198,170,109,.12)', track: 'rgba(127,127,127,.25)',
    fill: 'linear-gradient(90deg,var(--acc2),var(--acc))', fillgood: 'linear-gradient(90deg,#6f9a63,#9fcf92)',
    fillbad: 'linear-gradient(90deg,#a0462c,#e9a27a)', ok: '#9fcf92', bad: '#e9a27a', blue: '#8fb2de',
    badline: 'rgba(233,162,122,.5)', badsoft: 'rgba(233,162,122,.1)',
    head: 'Georgia,"Palatino Linotype",serif', font: '"Segoe UI",Tahoma,sans-serif'
  };

  /* The size of words somebody picked, and so much over or under it: never under 12. */
  function SIZE(more) { return 'max(12px,calc(var(--size) + ' + more + 'px))'; }

  /* Every rule, without its panel: css() puts #id before each selector. */
  var RULES = [
    ['*', 'box-sizing:border-box;min-width:0'],
    ['[hidden]', 'display:none!important'],
    ['.panel', 'position:relative;max-width:calc(var(--sw,100vw) - 72px);max-height:calc(var(--sh,100vh) - 72px);display:flex;flex-direction:column;' +
      'background:var(--win);border-radius:calc(var(--round) + 4px);box-shadow:0 30px 90px rgba(0,0,0,.65)'],
    // The box takes the keyboard when what held it is gone. It is not a control, so it has no ring.
    ['.panel:focus', 'outline:none'],
    ['.ph', 'display:flex;align-items:center;gap:12px;min-height:57px;padding:10px 62px 10px 18px;border-bottom:1px solid var(--line);flex:none'],
    ['h2', 'margin:0;font:400 calc(var(--size) + 6px)/1.3 var(--head);letter-spacing:.03em;color:var(--bright)'],
    ['h3', 'margin:0 0 6px;padding:2px 0 6px;font:400 calc(var(--size) + 1px)/1.4 var(--head);color:var(--acc);border-bottom:1px solid var(--line2)'],
    ['.sub', 'color:var(--dim);font-size:' + SIZE(-0.5)],
    ['.sp', 'flex:1'],
    ['.pb', 'padding:16px 18px;overflow:auto;display:flex;flex-direction:column;gap:12px;flex:1 1 auto;min-height:0'],
    ['.pb>*', 'flex:none'],
    ['.pf', 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px 18px;border-top:1px solid var(--line);flex:none'],
    ['button', 'font:' + SIZE(-0.5) + '/1.45 var(--font);letter-spacing:0;text-transform:none;cursor:pointer;color:var(--bright)'],
    ['.btn', 'display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:0 13px;' +
      'border:1px solid var(--btnline);border-radius:var(--round);background:var(--btn);white-space:nowrap'],
    ['.btn:hover', 'background:var(--btnover)'],
    ['.btn.main', 'background:var(--main);color:var(--main-ink);border-color:var(--mainline);font-weight:600'],
    ['.btn.bad', 'color:var(--bad);border-color:var(--badline);background:var(--btnbad)'],
    ['.btn.small', 'min-height:25px;padding:0 9px;font-size:' + SIZE(-1)],
    ['.btn.on', 'background:var(--accsoft);border-color:var(--acc);color:var(--acc)'],
    ['button:disabled', 'opacity:.55;cursor:default'],
    ['.x', 'width:30px;height:30px;padding:0;border-radius:50%;border:1px solid var(--line);background:transparent;color:var(--text);position:absolute;top:13px;right:18px'],
    ['.tabs', 'display:flex;gap:4px;flex-wrap:wrap'],
    ['.tabs button', 'padding:5px 14px;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--dim)'],
    ['.tabs button.on', 'background:var(--accsoft);border-color:var(--accline);color:var(--bright)'],
    ['table', 'width:100%;border-collapse:collapse;font:inherit;color:inherit'],
    ['th', 'font-size:max(12px,calc(var(--size,15px) - 2px));font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);text-align:left;' +
      'padding:0 8px 6px;border-bottom:1px solid var(--line)'],
    ['td', 'padding:7px 8px;border-bottom:1px solid var(--line2);vertical-align:middle;text-align:left;overflow-wrap:anywhere'],
    ['th.r', 'text-align:right'],
    ['td.r', 'text-align:right'],
    ['td.nw', 'white-space:nowrap'],
    ['tr.pick td', 'background:var(--accsoft)'],
    ['.in', 'height:30px;border:1px solid var(--line);border-radius:var(--round);background-color:var(--field);color:var(--bright);' +
      'padding:0 9px;font:' + SIZE(0) + ' var(--font)'],
    ['textarea.in', 'height:auto;min-height:80px;padding:8px;width:100%;resize:vertical;line-height:1.5'],
    ['select.in option', 'background:var(--list);color:var(--bright)'],
    ['.in.num', 'width:64px;text-align:right'],
    ['.in.wide', 'width:220px'],
    ['.in:focus', 'outline:2px solid var(--acc);outline-offset:1px'],
    ['button:focus-visible', 'outline:2px solid var(--acc);outline-offset:1px'],
    ['.row', 'display:flex;gap:10px;align-items:center;flex-wrap:wrap'],
    ['.cols', 'display:flex;gap:18px;align-items:flex-start'],
    ['.cols>*', 'flex:1'],
    ['.stack', 'display:flex;flex-direction:column;gap:12px'],
    ['.card', 'border:1px solid var(--line2);background:var(--card);border-radius:var(--round);padding:12px 14px;display:flex;flex-direction:column;gap:8px'],
    ['.kv', 'display:grid;grid-template-columns:120px 1fr;gap:6px 12px'],
    ['.kv b', 'font-weight:400;color:var(--dim)'],
    ['.dim', 'color:var(--dim)'], ['.faint', 'color:var(--faint)'], ['.ok', 'color:var(--ok)'],
    ['.bad', 'color:var(--bad)'], ['.acc', 'color:var(--acc)'], ['.bright', 'color:var(--bright)'],
    ['.nums', 'font-variant-numeric:tabular-nums'],
    ['.tag', 'display:inline-block;font-size:max(12px,calc(var(--size,15px) - 2px));line-height:18px;padding:1px 8px;border-radius:999px;background:var(--btn);color:var(--text);white-space:nowrap'],
    ['.tag.bad', 'background:var(--badsoft);color:var(--bad)'],
    ['.tag.ok', 'color:var(--ok)'],
    ['.lbl', 'font-size:max(12px,calc(var(--size,15px) - 2px));font-weight:600;color:var(--faint);letter-spacing:.08em;text-transform:uppercase'],
    ['.big', 'font:calc(var(--size,15px) + 6px)/1.3 var(--head);color:var(--bright)'],
    ['.big.ok', 'color:var(--ok)'], ['.big.bad', 'color:var(--bad)'],
    ['.err', 'border:1px solid var(--badline);background:var(--badsoft);color:var(--bad);border-radius:6px;padding:8px 12px'],
    ['.said', 'border:1px solid var(--line);background:var(--card);color:var(--bright);border-radius:6px;padding:8px 12px'],
    ['.meter', 'display:inline-block;width:80px;height:6px;border-radius:9px;background:var(--track);overflow:hidden;vertical-align:middle;margin-right:6px'],
    ['.meter i', 'display:block;height:100%;background:var(--fill)'],
    ['.meter i.lo', 'background:var(--fillbad)'], ['.meter i.hi', 'background:var(--fillgood)'],
    // A page laid over the panel, inside it: .over holds one .ring, and that one .sheet (sheet() below).
    // The sheet scrolls, so the thorns are on the ring round it and not on the sheet.
    ['.over', 'position:absolute;inset:0;z-index:3;display:grid;place-items:center;padding:28px;border-radius:inherit;background:var(--over)'],
    ['.ring', 'position:relative;display:flex;flex-direction:column;max-width:100%;max-height:100%;border-radius:calc(var(--round) + 4px);box-shadow:0 18px 50px rgba(0,0,0,.6)'],
    ['.sheet', 'display:flex;flex-direction:column;gap:12px;width:560px;max-width:100%;min-height:0;overflow:auto;padding:22px 24px;' +
      'background:var(--sheet);border-radius:inherit'],
    ['::-webkit-scrollbar', 'width:10px;height:10px'],
    ['::-webkit-scrollbar-track', 'background:rgba(0,0,0,.25)'],
    ['::-webkit-scrollbar-thumb', 'background:var(--accline);border:2px solid transparent;background-clip:padding-box;border-radius:6px'],
    ['::-webkit-scrollbar-corner', 'background:transparent']
  ];

  function css(id, width) {
    var at = '#' + id;
    var out = [at + '{' + Object.keys(VARS).map(function (k) { return '--' + k + ':' + VARS[k]; }).join(';') +
      ';position:fixed;inset:0;z-index:2147483000;display:none;color-scheme:dark;background:var(--veil);color:var(--text);font:var(--size)/1.5 var(--font);text-align:left}',
      at + '.on{display:grid;place-items:center;place-content:center}'];
    RULES.forEach(function (r) { out.push(at + ' ' + r[0] + '{' + r[1] + '}'); });
    if (width) { out.push(at + ' .panel{width:calc(' + width + 'px*var(--wide,1)*var(--big,1));height:calc((var(--sh,100vh) - 72px)*var(--tall,1))}'); }
    return out.join('\n');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function frame(id, title) {
    return '<div class="panel"><div class="ph"><h2 id="' + id + '-title">' + esc(window.thornswoodTheme.title(title)) + '</h2>' +
      '<span class="sub" id="' + id + '-sub"></span><span class="sp"></span><span class="row" id="' + id + '-extra"></span></div>' +
      '<div class="pb body" id="' + id + '-body"></div>' +
      '<div class="pf foot"><span class="dim" id="' + id + '-count"></span><span class="sp"></span><span class="row" id="' + id + '-acts"></span>' +
      '<button class="btn" type="button" data-shut="foot" id="' + id + '-close">Close</button></div>' +
      // Last in the page, so opening a panel puts the keyboard on its first real control and not on this.
      '<button class="x" type="button" data-shut="x" aria-label="Close">&#x2715;</button></div>';
  }

  function sheet(attrs, inside, over) {
    return '<div class="over"' + (over || '') + '><div class="ring"><div ' + attrs + '>' + inside + '</div></div></div>';
  }
  function ringed(host) {
    var ring = host && host.querySelector('.ring');
    if (ring && window.thornswoodThorns) { window.thornswoodThorns.put(ring, { size: 0.42, foot: false }); }
  }

  function mount(id, title, sheet, close) {
    var style = document.createElement('style');
    style.textContent = sheet;
    document.head.appendChild(style);
    var root = document.createElement('div');
    root.id = id;
    root.innerHTML = frame(id, title);
    document.body.appendChild(root);
    root.addEventListener('click', function (e) { if (e.target === root) { close(); } });
    var shut = root.querySelectorAll('[data-shut]');
    for (var i = 0; i < shut.length; i++) { shut[i].onclick = function () { close(); }; }
    return root;
  }

  function pc(share) { return Math.round(Math.min(1, Math.max(0, Number(share) || 0)) * 1000) / 10; }
  function meter(share, kind) {
    return '<span class="meter"><i' + (kind ? ' class="' + kind + '"' : '') + ' style="width:' + pc(share) + '%"></i></span>';
  }

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function time(ms, shape) {
    var s = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    var d = Math.floor(s / 86400), h = Math.floor(s / 3600), m = Math.floor(s / 60);
    if (shape === 'dhms' && d) { return d + ' d ' + h % 24 + ' h ' + two(m % 60) + ' min ' + two(s % 60) + ' s'; }
    if (shape !== 'ms' && h) { return h + ' h ' + two(m % 60) + ' min ' + two(s % 60) + ' s'; }
    return m + ':' + two(s % 60);
  }
  function until(ms, shape) {
    return '<span class="nums" data-until="' + Math.round(Date.now() + Math.max(0, Number(ms) || 0)) + '" data-shape="' + (shape || 'ms') + '">' +
      time(ms, shape) + '</span>';
  }
  function untilBar(ms, total) {
    return '<span class="meter"><i data-fills="' + Math.round(Date.now() + Math.max(0, Number(ms) || 0)) + '" data-total="' + (Number(total) || 1) +
      '" style="width:' + pc(1 - ms / total) + '%"></i></span>';
  }

  /* A row whose time is out: what could be done with it cannot any more. */
  function lapse(el) {
    var row = el.closest('[data-row-key]');
    var gone = row ? row.querySelectorAll('[data-lapses]') : [];
    for (var i = 0; i < gone.length; i++) { gone[i].disabled = true; }
  }

  function live(root, due) {
    if (typeof setInterval !== 'function') { return function () { }; }
    var next = 0;
    function tick() {
      var now = Date.now(), out = false, i, el, left;
      var words = root.querySelectorAll('[data-until]');
      for (i = 0; i < words.length; i++) {
        el = words[i];
        left = Number(el.getAttribute('data-until')) - now;
        var said = time(left, el.getAttribute('data-shape'));
        if (el.textContent !== said) { el.textContent = said; }
        if (left <= 0) { out = true; lapse(el); }
      }
      var bars = root.querySelectorAll('[data-fills]');
      for (i = 0; i < bars.length; i++) {
        el = bars[i];
        el.style.width = pc(1 - (Number(el.getAttribute('data-fills')) - now) / Number(el.getAttribute('data-total'))) + '%';
      }
      if (out && due && now >= next) { next = now + 5000; due(); }
    }
    var timer = setInterval(tick, 1000);
    return function () { clearInterval(timer); };
  }

  window.thornswoodKit = { css: css, frame: frame, mount: mount, sheet: sheet, ringed: ringed, esc: esc, meter: meter, until: until, untilBar: untilBar, time: time, live: live, VARS: VARS };
})();
