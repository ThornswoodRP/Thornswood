'use strict';
/*
  THE LOOK A PERSON PICKED: the colours, fonts, corners and sizes of the Esc
  menu, and of each panel they left on under "Uses this look" (Settings, Look).

  Every colour in the menu is one of the names below, set on the menu's root,
  so a theme is a list of values and nothing else. The other panels read the
  same names for their own colours (thornswood-kit.js), and sheet() writes the
  picked values over them.

    window.thornswoodTheme = {
      set(look)        the look as thornswood-front.js reads it from Thornswood.ini
      css(root)        the shared controls' rules under one root's selector
      THEMES, FONTS, PANELS, values(look)
      GREEN            the colours of the character select menu
      title(words)     a title, a page's name or a heading, written as a book's title is (Patrick, 27 Dec 2026);
                       what ends as a sentence or a question does stays as it is
    }

  look  { theme, text, opacity, corners, width, font, head, off,
          accent, background, ink, good, warning }
    theme is a theme's id (4 Thornswood, 0 Hearth, 1 Steel, 2 Parchment) or 3 for
    the person's own colours, which are whole numbers, 0xRRGGBB. off has a bit for each panel that keeps its
    own look, in PANELS' order.
*/
(function () {
  if (window.thornswoodTheme) { return; }

  /*
    The green of D'ren's character select menu, measured off that picture
    (#10377), for every page that wears it. A page takes its colours from
    here, so there is one place to change one. The Thornswood theme below is
    this green for the menus, its words in beige and gold.
  */
  var GREEN = {
    // the window: solid at the top and the foot, and the glass over a painting
    bg1: '#223f3c', bg2: '#14281f', glass1: 'rgba(34,68,68,.52)', glass2: 'rgba(20,44,34,.55)',
    // a box in it, and the lit one, each from its top to its foot
    panel: 'rgba(14,48,38,.46)', panel2: 'rgba(22,62,32,.46)', lit1: 'rgba(38,96,48,.58)', lit2: 'rgba(36,108,42,.62)',
    field: '#0c1c14', sheet: '#0f2a20',
    // the lines: round a box and a button, along the vine, and between parts
    line: '#f8ecc6', edge: '#e9e4c4', line2: '#ebdfbc',
    // the words: names and facts, plain ones, and the small capitals
    bright: '#fffdf6', text: '#fdf9ee', dim: '#f6efdc', acc: '#fbe7b0',
    // the gold button from its top to its foot, the dark one, and the bin
    main1: '#fdf2c4', main: '#f8dfa2', main2: '#e3bc66', mainline: '#eccb80', 'main-ink': '#16120a',
    btn: 'rgba(26,21,14,.95)', btnline: '#f8ecc6', 'btn-ink': '#fff8e6', bin: 'rgba(27,36,24,.8)', binline: '#918d6e',
    tag: '#66512f', tagline: '#7d6440', 'tag-ink': '#fbeed0',
    // the corners in pixels: a box, a button
    round: 7, round2: 9,
    head: 'Georgia,"Palatino Linotype",serif', font: '"Segoe UI",Tahoma,sans-serif'
  };
  /*
    The first is the one everybody starts with: the green of the character
    choice, with words in beige and gold (Patrick, 27 Dec 2026). id is what is
    written in Thornswood.ini, so it never changes.

    Beside the colours a theme may give its buttons and boxes their own: btn and
    btnline a button, main1 to main2 the main one with mainline round it and
    main-ink on it, btnbad one that cannot be taken back, tile and tileline a
    small box of facts, rowline the line under a row of tabs. A theme that does
    not say has them from its other colours.
  */
  // The line round its boxes, as strong as a menu full of lines can have it.
  function cream(a) { return rgba(ofHex(GREEN.line), a); }
  var THEMES = [
    { name: 'Thornswood', id: 4, values: {
      bg1: GREEN.bg2, bg2: GREEN.field, panel: GREEN.panel2, panel2: 'rgba(36,108,42,.3)', field: '#07120c',
      line: cream(.42), line2: cream(.2), edge: cream(.75),
      text: '#e4d8bd', dim: '#c0b496', faint: '#b8ad90', bright: '#fbf0d4',
      acc: '#d9b25f', acc2: '#a37a2c', 'acc-ink': '#1b1408', accsoft: 'rgba(217,178,95,.14)',
      ok: '#a3d59a', bad: '#f0a58c', blue: '#a3c2ea', violet: '#d3b5e8',
      btn: GREEN.btn, btnline: cream(.6), btnbad: 'rgba(40,12,8,.7)',
      main1: GREEN.main1, main2: GREEN.main2, mainline: GREEN.mainline, 'main-ink': GREEN['main-ink'],
      tile: GREEN.panel2, lit: GREEN.lit2, tileline: cream(.6), rowline: cream(.5) } },
    { name: 'Hearth', id: 0, values: {
      bg1: '#1b1712', bg2: '#100e0b', panel: 'rgba(255,236,200,.035)', panel2: 'rgba(255,236,200,.06)', field: '#0c0a08',
      line: 'rgba(214,178,108,.20)', line2: 'rgba(214,178,108,.11)', edge: 'rgba(214,178,108,.42)',
      text: '#e4d8bd', dim: '#a99c80', faint: '#a09480', bright: '#fbf0d4',
      acc: '#d9b25f', acc2: '#a37a2c', 'acc-ink': '#1b1408', accsoft: 'rgba(217,178,95,.13)',
      ok: '#94c98a', bad: '#e59a77', blue: '#8fb2de', violet: '#c9a6e0' } },
    { name: 'Steel', id: 1, values: {
      bg1: '#1a1e23', bg2: '#0f1215', panel: 'rgba(200,220,255,.035)', panel2: 'rgba(200,220,255,.06)', field: '#0b0d10',
      line: 'rgba(160,185,215,.20)', line2: 'rgba(160,185,215,.10)', edge: 'rgba(160,185,215,.40)',
      text: '#d8e0ea', dim: '#93a1b2', faint: '#8f9cad', bright: '#f2f6fb',
      acc: '#9cc3ea', acc2: '#5a87b5', 'acc-ink': '#0d1722', accsoft: 'rgba(156,195,234,.13)',
      ok: '#94c98a', bad: '#e59a77', blue: '#8fb2de', violet: '#c9a6e0' } },
    { name: 'Parchment', id: 2, values: {
      bg1: '#ece0c4', bg2: '#e4d6b6', panel: 'rgba(90,60,20,.05)', panel2: 'rgba(90,60,20,.09)', field: '#f6eedb',
      line: 'rgba(110,80,35,.28)', line2: 'rgba(110,80,35,.15)', edge: 'rgba(110,80,35,.55)',
      text: '#3b2d1a', dim: '#5a4a2e', faint: '#5e4f2a', bright: '#24190b',
      acc: '#6f460b', acc2: '#643e09', 'acc-ink': '#fff6df', accsoft: 'rgba(138,90,18,.12)',
      ok: '#2c5a25', bad: '#8a3516', blue: '#2f5a8c', violet: '#6d3f8a' } }
  ];
  var OWN = 3;
  function themeOf(id) { return THEMES.filter(function (t) { return t.id === id; })[0]; }
  var FONTS = ['Segoe UI', 'Tahoma', 'Verdana', 'Calibri', 'Trebuchet MS', 'Georgia', 'Palatino Linotype', 'Cambria', 'Constantia'];

  /* The panels a look can go on, in the order the bits of "off" have them, and what each is on the page. */
  var PANELS = [
    { name: 'The menu', roots: ['#ts-menu', '#ts-creation', '#ts-settings', '#ts-help', '#ts-repair', '#ts-preserve', '#ts-treat', '#ts-dungeons',
                                '#ts-party', '#ts-journal', '#ts-ask', '#ts-pet', '#ts-dungeon', '#ts-carcass', '#ts-fishing', '#ts-afk', '#ts-destination',
                                '#ts-maneuvers', '#thornswood-wheel', '#ts-furniture', '#ts-ride-voyage', '#ts-cart-road'] },
    { name: 'Look prompt', roots: ['#ts-look', '#ts-mold', '#ts-lock', '#ts-repair-line', '#ts-treat-line', '#ts-preserve-line',
                                   '#ts-furniture-line', '#ts-furniture-piece'] },
    { name: 'Trade', roots: ['#ts-trade'] },
    { name: 'Notice board and drop box', roots: ['#ts-board', '#ts-box', '#ts-hallboard'] },
    { name: 'Merchant', roots: ['#ts-merchant'] },
    { name: 'Stall', roots: ['#ts-stall'] },
    { name: 'Ship and ride', roots: ['#ts-ship', '#ts-ride'] },
    { name: 'Chat', roots: ['#chat', '#tw-chat-tabs'] }
  ];
  var DEFAULTS = { theme: 4, text: 15, opacity: 70, corners: GREEN.round, width: 1180, height: 0, font: 0, head: 5, off: 0,
                   accent: 0xd9b25f, background: 0x14291d, ink: 0xe4d8bd, good: 0xa3d59a, warning: 0xf0a58c };
  /*
    How tall a menu is (Settings, Look): the screen's whole height, three
    quarters of it, or as tall as what is on it and never past the middle. The
    two shorter ones stand at the top of the screen, so somebody in danger still
    sees what is in front of them, and the tabs stay where they are from page to
    page. A question or a prompt is as tall as its words.
  */
  var HEIGHTS = [1, 0.75, 0];
  var SHORT = ['#ts-ask', '#ts-pet', '#ts-dungeon', '#ts-carcass', '#ts-fishing', '#ts-afk', '#ts-destination', '#ts-maneuvers', '#thornswood-wheel', '#ts-furniture',
               '#ts-ride-voyage', '#ts-cart-road', '#chat', '#tw-chat-tabs'];

  // -- colours, as [r, g, b]
  function rgb(n) { n = Number(n) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function ofHex(s) { return rgb(parseInt(String(s).slice(1), 16)); }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join(''); }
  function rgba(c, a) { return 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')'; }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  function light(c) {
    var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  /* How far apart two colours read, 1 to 21: 4.5 is what small text needs. */
  function contrast(a, b) { var x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  /* Words faded toward the background, by t or by as much of it as still reads on a card inside a card. */
  function faded(text, bg, night, t) {
    var away = night ? [255, 255, 255] : [0, 0, 0];
    var card = mix(mix(night ? bg : mix(bg, away, 0.08), away, 0.035), away, 0.06);
    while (t > 0 && contrast(mix(text, bg, t), card) < 4.6) t -= 0.02;
    return hex(mix(text, bg, Math.max(0, t)));
  }

  /* A person's own five colours, and everything the menu needs worked out from them. */
  function ownValues(look) {
    var acc = rgb(look.accent), bg = rgb(look.background), text = rgb(look.ink);
    var dark = [0, 0, 0], pale = [255, 255, 255];
    var night = light(bg) < 0.2, away = night ? pale : dark;
    var acc2 = mix(acc, dark, 0.28), mid = mix(acc, acc2, 0.5);
    return {
      bg1: hex(bg), bg2: hex(mix(bg, dark, night ? 0.4 : 0.08)), panel: rgba(away, 0.035), panel2: rgba(away, 0.06),
      field: hex(night ? mix(bg, dark, 0.55) : mix(bg, pale, 0.45)),
      line: rgba(acc, 0.2), line2: rgba(acc, 0.11), edge: rgba(acc, 0.42),
      text: hex(text), dim: faded(text, bg, night, 0.28), faint: faded(text, bg, night, 0.42), bright: hex(mix(text, away, 0.5)),
      acc: hex(acc), acc2: hex(acc2), 'acc-ink': contrast(mid, dark) >= contrast(mid, pale) ? '#120d06' : '#ffffff', accsoft: rgba(acc, 0.13),
      ok: hex(rgb(look.good)), bad: hex(rgb(look.warning)),
      blue: night ? '#8fb2de' : '#2f5a8c', violet: night ? '#c9a6e0' : '#6d3f8a'
    };
  }
  /* What a button, a box and a line under a row are drawn with where the theme does not say. */
  var PARTS = { btn: 'panel2', btnline: 'line', btnbad: 'panel', main1: 'acc', main2: 'acc2', mainline: 'acc2', 'main-ink': 'acc-ink', tile: 'panel', lit: 'accsoft', tileline: 'line2', rowline: 'line' };
  /*
    THE WORDS READ WHATEVER IS BEHIND. A window lets the world through by as
    much as Transparency says, and snow at noon behind a dark window lights all
    it is drawn on. So each colour of words is taken toward white, or toward
    black in a light theme, as far as it needs to read on the window, a box, a
    box in a box and a marked row with the worst world behind them, and no
    further: with no transparency it stays the theme's own. A person's own five
    colours stay what they picked, and only what the menu worked out moves.
  */
  var VEIL = 0.45, READS = 4.5;
  var WORDS = ['text', 'bright', 'dim', 'faint', 'acc', 'ok', 'bad', 'blue', 'violet'], WORKED_OUT = ['bright', 'dim', 'faint', 'blue', 'violet'];
  function lay(over, under) {
    if (over.charAt(0) === '#') return ofHex(over);
    var c = over.match(/[\d.]+/g).map(Number);
    return mix(under, c, c[3]);
  }
  function readable(from, see, own) {
    var night = light(ofHex(from.bg1)) < 0.2, away = night ? [255, 255, 255] : [0, 0, 0], out = {}, on = [];
    var world = mix(night ? [255, 255, 255] : [0, 0, 0], [0, 0, 0], VEIL);
    ['bg1', 'bg2'].forEach(function (b) {
      var win = mix(world, ofHex(from[b]), see), card = lay(from.panel, win);
      on.push(win, card, lay(from.panel2, card), lay(from.accsoft, win), lay(from.tile || from.panel, win), lay(from.lit || from.accsoft, win));
    });
    Object.keys(from).forEach(function (k) { out[k] = from[k]; });
    (own ? WORKED_OUT : WORDS).forEach(function (k) {
      var c = ofHex(from[k]), t = 0;
      while (t < 1 && on.some(function (g) { return contrast(mix(c, away, t), g) < READS + 0.1; })) t += 0.02;
      if (t) out[k] = hex(mix(c, away, Math.min(t, 1)));
    });
    return out;
  }
  function whole(v, low, high, def) { v = Math.round(Number(v)); return v >= low && v <= high ? v : def; }
  function clean(v) {
    v = v && typeof v === 'object' ? v : {};
    var out = {}, top = { theme: 4, height: HEIGHTS.length - 1, font: FONTS.length - 1, head: FONTS.length - 1, off: (1 << PANELS.length) - 1,
      text: 20, opacity: 100, corners: 16, width: 1840 }, low = { text: 12, opacity: 50, width: 900 };
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = whole(v[k], low[k] || 0, top[k] === undefined ? 0xffffff : top[k], DEFAULTS[k]); });
    return out;
  }
  function family(i) { return '"' + FONTS[i] + '",' + (i >= 5 ? 'Georgia,serif' : 'Tahoma,Arial,sans-serif'); }

  /* Every name and its value, for one look. */
  function values(raw) {
    var look = clean(raw), own = look.theme === OWN, a = look.opacity / 100, out = {};
    var from = readable(own ? ownValues(look) : themeOf(look.theme).values, a, own);
    Object.keys(PARTS).forEach(function (k) { out['--' + k] = 'var(--' + PARTS[k] + ')'; });
    Object.keys(from).forEach(function (k) { out['--' + k] = from[k]; });
    out['--win1'] = rgba(ofHex(from.bg1), a);
    out['--win2'] = rgba(ofHex(from.bg2), a);
    out['--size'] = look.text + 'px';
    out['--round'] = look.corners + 'px';
    out['--width'] = look.width + 'px';
    out['--font'] = family(look.font);
    out['--head'] = family(look.head);
    // The names the panels in the world read (thornswood-kit.js).
    out['--win'] = 'linear-gradient(180deg,' + out['--win1'] + ',' + out['--win2'] + ') ' + out['--win1'];
    out['--ground'] = from.bg2;
    // The world behind a menu is only a little darker; a question over a menu darkens the menu more.
    out['--veil'] = 'rgba(0,0,0,' + VEIL + ')';
    out['--over'] = 'rgba(0,0,0,.55)';
    out['--sheet'] = out['--list'] = from.bg1;
    out['--btnover'] = from.accsoft;
    out['--badline'] = rgba(ofHex(from.bad), 0.6);
    out['--badsoft'] = rgba(ofHex(from.bad), 0.12);
    out['--card'] = from.panel;
    out['--muted'] = from.dim;
    out['--accline'] = from.edge;
    // What the page draws itself, a tick box above all, is made for one kind of ground or the other.
    out['color-scheme'] = light(ofHex(from.bg1)) < 0.2 ? 'dark' : 'light';
    return out;
  }
  function rule(selector, vars) {
    return selector + '{' + Object.keys(vars).map(function (k) { return k + ':' + vars[k]; }).join(';') + '}';
  }

  /*
    The sheet with the values in it. "html" in front makes each rule beat the
    panel's own default for the same names. The menu always has values: off, it
    has Hearth's.
  */
  function sheet(raw) {
    var look = clean(raw), picked = values(look), plain = values({});
    // Every menu takes the size, also one that keeps its own colours: 1 is the standard, and a
    // panel's width and height go by it (thornswood-scale.js, HOW WIDE).
    var out = [rule(':root', { '--big': (look.width / DEFAULTS.width).toFixed(3), '--tall': HEIGHTS[look.height] || 'auto' })];
    if (look.height) {
      var tall = [].concat.apply([], PANELS.filter(function (p) { return p.name !== 'Look prompt'; }).map(function (p) { return p.roots; })).filter(function (r) { return SHORT.indexOf(r) < 0; });
      out.push(tall.map(function (r) { return 'html ' + r + '.on:not(.esc-embedded)'; }).join(',') + '{place-items:start center;place-content:start center;padding-top:calc(36px*var(--one,1))}');
      out.push(tall.map(function (r) { return 'html ' + r + '>.panel'; }).join(',') + '{transform-origin:50% 0;min-height:min(calc(var(--sh,100vh) - 72px),' + (HEIGHTS[look.height] ? 480 : 0) + 'px)' + (HEIGHTS[look.height] ? '' : ';max-height:min(calc(var(--sh,100vh) - 72px),max(420px,calc(var(--sh,100vh)*.5 - 36px)))') + '}');
    }
    PANELS.forEach(function (p, i) {
      var off = look.off & (1 << i);
      if (off && i !== 0) return;
      out.push(rule(p.roots.map(function (r) { return 'html ' + r; }).join(','), off ? plain : picked));
    });
    return out.join('\n');
  }

  /*
    WHAT THE ARROW IS ON, AND WHAT IS PRESSED (#10431). One rule for every
    button of every menu: brighter under the arrow, darker while the mouse is
    down, so a press is seen the moment it is made and nobody presses twice to
    be sure. A panel's own rule for the same thing is by its id and wins.
    Nothing moves and nothing fades, so it costs one small redraw.
  */
  var BUTTONS = ':is([id^="ts-"],#thornswood-wheel) :is(button,[role="button"],.btn2,.bin):not(:disabled,[aria-disabled="true"])';
  // A gold button is light already.
  var TOUCH = [':hover{filter:brightness(1.35)}', ':is(.main,.primary):hover{filter:brightness(1.08)}', ':hover:hover:active{filter:brightness(.8)}']
    .map(function (r) { return BUTTONS + r; }).join('\n');

  var style = null, now = clean({});
  function set(raw) {
    now = clean(raw);
    if (!style) {
      style = document.createElement('style');
      style.id = 'ts-theme';
      document.head.appendChild(style);
    }
    style.textContent = sheet(now) + '\n' + TOUCH;
    if (window.thornswoodScale) window.thornswoodScale.fitAll();
  }

  /*
    THE SHARED CONTROLS, under one root: buttons, fields, tables, cards, tags,
    the list at the side of a page. The words on a button that is on are the
    theme's --acc-ink, on its accent. No size under 12 pixels. The look
    of a button under the arrow is TOUCH, above, for every menu at once, and
    there are no transitions.
  */
  function size(more) { return 'max(12px,calc(var(--size) + ' + more + 'px))'; }
  function css(root) {
    return [
      '{font:var(--size) var(--font);color:var(--text)}',
      // The game's browser draws a bright white scrollbar unless one is drawn
      // here, so every scrolled part of a themed page gets the theme's own.
      ' ::-webkit-scrollbar{width:10px;height:10px}', ' ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner{background:transparent}',
      ' ::-webkit-scrollbar-thumb{border:2px solid transparent;border-radius:6px;background:var(--edge);background-clip:padding-box}',
      ' .tsbtn, .stop{display:inline-flex;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;min-height:30px;margin:0;padding:0 13px;border:1px solid var(--btnline);border-radius:var(--round);background:var(--btn);color:var(--bright);font:' + size(-0.5) + ' var(--font);letter-spacing:normal;text-transform:none;white-space:nowrap;vertical-align:middle;cursor:pointer}',
      ' .stop, .tsbtn.small{min-height:25px;padding:0 9px;font-size:' + size(-1) + '}',
      ' .tsbtn.primary, .tsbtn.on, .stop.primary, .stop.on{background:linear-gradient(180deg,var(--main1),var(--main2));border-color:var(--mainline);color:var(--main-ink);font-weight:600}',
      ' .tsbtn.bad, .stop.bad{border-color:var(--badline);background:var(--btnbad);color:var(--bad)}',
      ' .tsbtn[hidden]{display:none}',
      ' .tsbtn:disabled, .stop:disabled{opacity:.5;cursor:default}',
      // The window itself takes the keyboard when it opens; the ring is for what somebody picked in it.
      ' .panel:focus{outline:none}',
      ' button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, [tabindex="0"]:focus-visible{outline:2px solid var(--acc);outline-offset:1px}',
      ' input, select, textarea{box-sizing:border-box;min-height:28px;padding:0 8px;border:1px solid var(--line);border-radius:max(2px,calc(var(--round) - 3px));background:var(--field);color:var(--bright);font:' + size(-0.5) + ' var(--font)}',
      ' select{min-height:30px;padding:0 30px 0 11px;border-radius:max(2px,calc(var(--round) - 2px));appearance:none;background:linear-gradient(45deg,transparent 50%,var(--dim) 50%) right 15px top 13px/4px 4px no-repeat,linear-gradient(135deg,var(--dim) 50%,transparent 50%) right 11px top 13px/4px 4px no-repeat,var(--field)}',
      ' select option{background:var(--field);color:var(--bright)}',
      ' textarea{width:100%;min-height:90px;padding:8px;resize:none}',
      ' input[type=range], input[type=checkbox], input[type=color]{min-height:0;padding:0;border:0;background:none;accent-color:var(--acc)}',
      // Its own box and tick, as on the character choice: the browser's is grey and stays its size.
      ' input[type=checkbox]{appearance:none;flex:none;box-sizing:border-box;width:18px;height:18px;margin:0;border:1px solid var(--edge);border-radius:4px;background:var(--field);vertical-align:middle;cursor:pointer}',
      ' input[type=checkbox]:checked::before{content:"";display:block;width:100%;height:100%;background:var(--acc);clip-path:polygon(14% 50%,26% 38%,42% 55%,74% 18%,87% 30%,43% 80%)}',
      ' input[type=checkbox]:disabled{opacity:.5;cursor:default}',
      // --at is how full a slider is, set beside its value.
      ' input[type=range]{appearance:none;height:6px;border-radius:999px;background:linear-gradient(90deg,var(--acc2),var(--acc)) 0 0/var(--at,0%) 100% no-repeat,rgba(127,127,127,.28);cursor:pointer}',
      ' input[type=range]::-webkit-slider-thumb{appearance:none;width:12px;height:12px;border-radius:50%;background:var(--acc)}',
      ' ::placeholder{color:var(--faint)}',
      ' h3, h4{margin:0;padding:2px 0 7px;border-bottom:1px solid var(--line2);color:var(--acc);font:400 ' + size(1) + ' var(--head);letter-spacing:.03em;text-transform:none}',
      ' table{width:100%;margin:0;border-collapse:separate;border-spacing:0}',
      ' th{padding:0 10px 7px;border-bottom:1px solid var(--line);color:var(--faint);font:600 ' + size(-1) + ' var(--font);letter-spacing:.08em;text-transform:uppercase;text-align:left}',
      ' td{height:34px;padding:0 10px;border-bottom:1px solid var(--line2);font-size:' + size(-0.5) + ';vertical-align:middle}',
      ' td.end{text-align:right}',
      ' .card{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;padding:14px 16px;border:1px solid var(--line2);border-radius:var(--round);background:var(--panel)}',
      // A question over a menu: a small box in the middle of the screen, as large as the menus are drawn.
      ' .menu-leave{position:absolute;inset:0;z-index:20;display:grid;place-items:center;background:var(--over)}',
      ' .menu-leave>.card{position:relative;width:420px;max-width:calc(var(--sw,100vw) - 72px);gap:12px;padding:24px 26px;border-color:transparent;background:var(--bg1);box-shadow:0 18px 50px rgba(0,0,0,.6);transform:scale(var(--one,1))}',
      ' .menu-leave>.card>.name{color:var(--bright);font:' + size(4) + ' var(--head)}',
      ' .menu-leave .row{justify-content:flex-end;margin:0}',
      ' .dim{color:var(--dim)}', ' .faint{color:var(--faint)}', ' .ok{color:var(--ok)}', ' .bad{color:var(--bad)}',
      ' .lbl{color:var(--faint);font:600 ' + size(-1) + ' var(--font);letter-spacing:.08em;text-transform:uppercase}',
      ' .cols{display:flex;gap:20px;align-items:flex-start}',
      ' .col{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}',
      ' .bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:32px}',
      ' .spacer{flex:1}',
      ' .side{flex:none;width:200px;display:flex;flex-direction:column;gap:2px}',
      ' .side button{margin:0;padding:7px 11px;border:1px solid transparent;border-radius:max(2px,calc(var(--round) - 2px));background:none;color:var(--dim);font:' + size(-0.5) + ' var(--font);text-align:left;cursor:pointer}',
      // A page's picture before its name (thornswood-icons.js); the words, and any small line under them, keep one edge.
      ' .side button.pictured{position:relative;padding-left:39px}',
      ' .side .menu-icon{position:absolute;left:11px;top:7px;display:flex;align-items:center;height:1.4em}',
      ' .menu-icon svg{display:block;width:19px;height:19px;fill:var(--acc)}',
      ' .side button.on{border-color:var(--edge);background:var(--accsoft);color:var(--bright)}',
      ' .chips{display:flex;gap:6px;flex-wrap:wrap}',
      ' .chip{box-sizing:border-box;height:26px;margin:0;padding:0 11px;border:1px solid var(--line);border-radius:999px;background:none;color:var(--dim);font:' + size(-1) + ' var(--font);cursor:pointer}',
      ' .chip.on{border-color:var(--edge);background:var(--accsoft);color:var(--bright)}',
      ' .switch{position:relative;box-sizing:border-box;width:34px;height:19px;margin:0;padding:0;border:0;border-radius:999px;background:rgba(127,127,127,.3);vertical-align:middle;cursor:pointer}',
      ' .switch::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:var(--bright)}',
      ' .switch.on{background:var(--acc2)}', ' .switch.on::after{left:17px;background:#fff5e0}',
      ' .pagebox{box-sizing:border-box;flex:1;padding:16px 18px;border:1px solid var(--line2);border-radius:var(--round);background:var(--panel);line-height:1.65}',
      ' .pagebox b{color:var(--bright);font-weight:600}'
    ].map(function (line) {
      var at = line.indexOf('{');
      return line.slice(0, at).split(',').map(function (s) { return root + s; }).join(',') + line.slice(at);
    }).join('\n');
  }

  var LITTLE = /^(a|an|the|and|or|nor|but|of|to|in|on|at|by|for|from|with|as|per)$/;
  function title(words) {
    if (typeof words !== 'string' || /[.?!]$/.test(words)) return words;
    var parts = words.split(' '), spoken = parts.map(function (w, i) { return /[A-Za-z0-9]/.test(w) ? i : -1; }).filter(function (i) { return i >= 0; });
    return parts.map(function (w, i) {
      var inside = i !== spoken[0] && i !== spoken[spoken.length - 1];
      return /\d|^&/.test(w) || inside && LITTLE.test(w) ? w : w.replace(/^([^A-Za-z]*)([a-z])/, function (all, before, letter) { return before + letter.toUpperCase(); });
    }).join(' ');
  }
  window.thornswoodTheme = { title: title, GREEN: GREEN, set: set, css: css, values: values, clean: clean, sheet: sheet, contrast: function (a, b) { return contrast(ofHex(a), ofHex(b)); },
    look: function () { return now; }, THEMES: THEMES, themeOf: themeOf, OWN: OWN, FONTS: FONTS, PANELS: PANELS, DEFAULTS: DEFAULTS, hex: function (n) { return hex(rgb(n)); } };
  set({});
})();
