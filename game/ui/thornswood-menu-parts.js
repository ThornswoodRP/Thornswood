'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  THE PIECES A PAGE IS MADE OF, as the approved drawings have them. Each makes
  one element and hands it back; a word in one is always text, never HTML, since
  names and terms are what people typed. All of them are on the kit:

    K.tile(label, value)            a small box: the label in capitals, the value under it
    K.tiles(list, across)           tiles side by side, three across unless told
    K.dot(kind, words)              a round tag with a dot: 'gold', 'ok', 'bad', 'blue', 'violet' or ''
    K.meter(percent, colour)        a short bar; 'health', 'magicka', 'stamina', 'low', 'warn' or the accent
    K.split([[percent, colour], ...])  how a whole is shared out; colour as a word of the theme
    K.pairs([[name, value], ...])   names on the left, values on the right
    K.search(words, value, typed)   a page's own search box; typed(text) on each letter
    K.chips([[key, words], ...], on, pick)   the round choices over a page
    K.stat(value)                   a round chip that is only read
    K.heading(words)                the gold heading over a part of a page
    K.table(heads, rows)            a head { end: true, words } stands on the right. A row is a
                                    list of cells, or { cells, on, pick } for one that is picked
    K.sheet(title, more, parts, side)  the card beside a table: what is picked, its buttons, and one at the top right
    K.press(words, run, look)       a small button; look 'primary', 'bad' or 'on'
    K.button(words, run, look)      the same, as tall as a field, for the bar over a page
    K.unsaved(count)                'Saved', or how many changes are not
    K.twice(words, again, run)      a small red button that asks for a second press
    K.swatch(colour)                a colour, small
    K.line(...parts)                parts side by side; null is the gap that pushes the rest right
    K.beside(...columns)            columns; a column is a list of parts, or { wide, least, parts }, or
                                    { fixed, parts } for one of so many pixels, more on a wide screen
    K.show(...parts)                the page itself, last: where the reader was is kept
    K.ask(title, parts, words, run) a box over the page with Cancel and the button that does it;
                                    parts can be a function (ready), which draws them and says
                                    with ready(true) that the button may be pressed
    K.none(words)                   what stands where there is nothing
    K.left(until, ended)            the time left until then, by the server's clock, counting on its own
    K.fading(until, lasts, ended)   [a bar that runs out, the seconds left], by this machine's clock
    K.more(name, [[words, run], ...])  the button More and the list it opens; name tells it from the others
    K.toggle(words, on, set)        a switch; set(on) when it is pressed
    K.day(ms)                       'Today 21:20', 'Yesterday', '12 Dec'
    K.lasts(ms, exact)              '3 h 10 min', '2 days'; exact, '2 days 4 h'
    K.clock(ms)                     '2:05', '1:02:05', '1 d 2:05:00'
    K.number(n)                     1,214

  A value is a word, a number, an element, or a list of them.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  function put(host, value) {
    if (value === undefined || value === null || value === '') return host;
    if (Array.isArray(value)) value.forEach(function (v) { put(host, v); });
    else host.appendChild(value.nodeType ? value : document.createTextNode(String(value)));
    return host;
  }
  function box(cls, value, tag) { return put(el(tag || 'div', cls), value); }

  function tile(label, value) {
    var d = el('div', 'tile');
    d.appendChild(el('b', '', label));
    d.appendChild(box('', value));
    return d;
  }
  function tiles(list, across) {
    var d = box('tiles', list);
    if (across) d.style.gridTemplateColumns = 'repeat(' + across + ',minmax(0,1fr))';
    return d;
  }
  function dot(kind, words) { return el('span', 'tag dot ' + (kind || ''), K.cap(words)); }
  function meter(percent, colour) {
    var d = el('span', 'meter ' + (colour || '')), fill = el('i');
    fill.style.width = Math.max(0, Math.min(100, Math.round(Number(percent) || 0))) + '%';
    d.appendChild(fill);
    return d;
  }
  function split(list) {
    var d = el('span', 'split');
    list.forEach(function (part) {
      var i = el('i');
      i.style.width = Math.max(0, Math.min(100, Number(part[0]) || 0)) + '%'; i.style.background = 'var(--' + part[1] + ')';
      d.appendChild(i);
    });
    return d;
  }
  function pairs(list) {
    var d = el('div', 'pairs');
    list.forEach(function (row) {
      if (!row) return;
      d.appendChild(box('', typeof row[0] === 'string' ? window.thornswoodTheme.title(row[0]) : row[0], 'b'));
      d.appendChild(box('', row[1], 'span'));
    });
    return d;
  }
  function search(words, value, typed) {
    var b = el('input', 'find');
    b.type = 'search'; b.placeholder = words; b.value = value || '';
    b.setAttribute('aria-label', words);
    b.oninput = function () { typed(b.value); };
    return b;
  }
  function chips(list, on, pick) {
    var d = el('div', 'chips');
    list.forEach(function (row) {
      var b = el('button', 'chip' + (row[0] === on ? ' on' : ''), window.thornswoodTheme.title(row[1]));
      b.setAttribute('aria-pressed', row[0] === on ? 'true' : 'false');
      b.setAttribute('data-chip', row[0]);
      b.onclick = function () { pick(row[0]); };
      d.appendChild(b);
    });
    return d;
  }
  function stat(value) { return box('chip stat', typeof value === 'string' ? K.cap(value) : value, 'span'); }
  function heading(words) { return box('', Array.isArray(words) ? words.map(window.thornswoodTheme.title) : window.thornswoodTheme.title(words), 'h4'); }
  function table(heads, rows) {
    var t = el('table'), top = el('tr'), ends = [];
    heads.forEach(function (h, i) {
      ends[i] = !!(h && h.end);
      top.appendChild(el('th', ends[i] ? 'end' : '', h && h.end ? h.words || '' : h));
    });
    if (heads.some(function (h) { return h && (!h.end || h.words); })) t.appendChild(top);
    rows.forEach(function (row) {
      var cells = Array.isArray(row) ? row : row.cells, tr = el('tr', row.on ? 'picked' : '');
      cells.forEach(function (cell, i) { tr.appendChild(box(ends[i] ? 'end' : '', cell, 'td')); });
      if (row.pick) {
        tr.className += ' pickable';
        tr.tabIndex = 0;
        tr.setAttribute('aria-selected', row.on ? 'true' : 'false');
        tr.onclick = function (ev) { if (!ev.target.closest('button,input,select')) row.pick(); };
        tr.onkeydown = function (ev) { if (ev.key === 'Enter' && ev.target === tr) { ev.preventDefault(); row.pick(); } };
      }
      t.appendChild(tr);
    });
    return t;
  }
  function sheet(title, more, parts, side) {
    var d = el('div', 'card'), name = el('div', 'sheet-name', title);
    if (more) { name.appendChild(document.createTextNode(' ')); name.appendChild(box('dim', more, 'span')); }
    d.appendChild(side ? line(name, null, side) : name);
    return put(d, parts);
  }
  function press(words, run, look) {
    var b = el('button', 'tsbtn small' + (look ? ' ' + look : ''), window.thornswoodTheme.title(words));
    b.onclick = run;
    return b;
  }
  function button(words, run, look) {
    var b = press(words, run, look);
    b.classList.remove('small');
    return b;
  }
  function unsaved(count) { return el('span', 'chip stat' + (count ? ' unsaved' : ''), count ? count + ' unsaved' : 'Saved'); }
  var ARM_MS = 5000;
  function twice(words, again, run, look) {
    words = window.thornswoodTheme.title(words);
    var until = 0, b = press(words, function () {
      if (Date.now() < until) { until = 0; b.textContent = words; run(); return; }
      until = Date.now() + ARM_MS;
      b.textContent = window.thornswoodTheme.title(again);
      setTimeout(function () { if (Date.now() >= until) b.textContent = words; }, ARM_MS + 50);
    }, look === undefined ? 'bad' : look);
    return b;
  }
  function swatch(colour) {
    var d = el('span', 'swatch');
    if (/^#[0-9a-f]{6}$/i.test(colour || '')) d.style.background = colour;
    return d;
  }
  function line() {
    var d = el('div', 'bar');
    Array.prototype.forEach.call(arguments, function (part) { put(d, part === null ? el('span', 'spacer') : part); });
    return d;
  }
  function beside() {
    var d = el('div', 'cols beside');
    Array.prototype.forEach.call(arguments, function (column) {
      if (!column) return;
      var c = box('col', column.parts || column);
      if (column.wide) c.style.flexGrow = column.wide;
      // So many letters wide at least, or the columns stand under each other.
      if (column.least) { c.style.flexBasis = 'calc(var(--size)*' + column.least + ')'; }
      if (column.fixed) { c.style.flex = 'none'; c.style.width = 'calc(' + column.fixed + 'px*var(--wide,1))'; }
      d.appendChild(c);
    });
    return d;
  }
  function none(words) { return el('div', 'dim', K.cap(words)); }

  function ask(title, parts, words, run) {
    K.cancelLeave();
    var layer = S.leaveChoice = el('div', 'menu-leave'), card = el('div', 'card'), row = el('div', 'row');
    var back = el('button', 'tsbtn', 'Cancel'), go = el('button', 'tsbtn primary', words);
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', title);
    card.appendChild(el('div', 'name', title));
    put(card, typeof parts === 'function' ? parts(function (ready) { go.disabled = !ready; }) : box('desc', parts));
    back.onclick = K.cancelLeave;
    go.onclick = function () { K.cancelLeave(); run(); };
    row.appendChild(back); row.appendChild(go); card.appendChild(row); K.over(layer, card);
    back.focus();
  }

  /* The one list open, so a new drawing of the page has it open still. */
  var opened = '';
  function shut() { if (opened) { opened = ''; K.draw(true); } }
  function more(name, choices) {
    var d = el('span', 'more'), b = press('More \u25be', function () { opened = opened === name ? '' : name; K.draw(true); });
    b.setAttribute('aria-expanded', opened === name ? 'true' : 'false');
    d.appendChild(b);
    if (opened !== name) return d;
    var list = el('div', 'menu-pop');
    choices.forEach(function (c) {
      var one = el('button', '', window.thornswoodTheme.title(c[0]));
      one.onclick = function () { opened = ''; c[1](); K.draw(true); };
      list.appendChild(one);
    });
    d.appendChild(list);
    return d;
  }
  function toggle(words, on, set) {
    var b = el('button', 'toggle' + (on ? ' on' : ''));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.setAttribute('aria-label', words);
    b.onclick = function () { set(!on); };
    return b;
  }

  // -- time
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function two(n) { return ('0' + n).slice(-2); }
  function day(ms) {
    var d = new Date(Number(ms)), now = new Date();
    if (!ms || isNaN(d.getTime())) return '';
    var midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var hour = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.getTime() >= midnight && d.getTime() < midnight + 86400000) return 'Today ' + hour;
    if (d.getTime() < midnight && d.getTime() >= midnight - 86400000) return 'Yesterday';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() === now.getFullYear() ? '' : ' ' + d.getFullYear());
  }
  function lasts(ms, exact) {
    var minutes = Math.floor(Math.max(0, Number(ms) || 0) / 60000), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
    if (days >= 2) return days + ' days' + (exact && hours % 24 ? ' ' + hours % 24 + ' h' : '');
    if (hours >= 1) return hours + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
    return minutes + ' min';
  }
  function clock(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), d = Math.floor(h / 24);
    if (d) return d + ' d ' + h % 24 + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
    return (h ? h + ':' + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + two(s % 60);
  }
  /* One timer for every clock on the page. It stops when the page has none left. */
  var clocks = [], timer = 0;
  function tick() {
    clocks = clocks.filter(function (c) {
      if (!c.element.isConnected) return false;
      var ms = c.until - Date.now();
      if (c.bar) c.bar.style.width = Math.max(0, Math.min(100, 100 * ms / c.lasts)) + '%';
      c.element.textContent = ms <= 0 ? c.ended : c.bar ? Math.ceil(ms / 1000) + ' s' : clock(ms);
      return ms > 0;
    });
    if (!clocks.length) { clearInterval(timer); timer = 0; }
  }
  function left(until, ended) {
    until = Number(until) + (S.ahead || 0);
    var ms = until - Date.now(), e = el('span', 'clock', ms > 0 ? clock(ms) : ended || '');
    if (ms > 0) count({element: e, until: until, ended: ended || ''});
    return e;
  }
  function count(clock) {
    clocks.push(clock);
    if (!timer) timer = setInterval(tick, 1000);
  }
  function fading(until, lasts, ended) {
    var bar = el('span', 'timebar'), fill = el('i'), ms = until - Date.now(), e = el('span', 'left', ms > 0 ? Math.ceil(ms / 1000) + ' s' : ended);
    fill.style.width = Math.max(0, Math.min(100, 100 * ms / lasts)) + '%';
    bar.appendChild(fill);
    if (ms > 0) count({element: e, until: until, ended: ended, bar: fill, lasts: lasts});
    return [bar, e];
  }
  function number(n) {
    n = Number(n);
    return isFinite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',') : '';
  }

  /* The pieces' own rules, under a root: the menu's, and the creation panel's, which is made of the same ones. */
  var RULES = [
    '.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(max(200px,22%),1fr));gap:10px}',
    '.tile{display:flex;flex-direction:column;gap:6px;box-sizing:border-box;min-height:62px;padding:10px 12px;border:1px solid var(--tileline);border-radius:var(--round);background:var(--tile);overflow-wrap:anywhere}',
    '.card th,.card .lbl{color:var(--dim)}', '.tile>b{color:var(--dim);font:600 max(12px,calc(var(--size) - 1px)) var(--font);letter-spacing:.08em;text-transform:uppercase}',
    '.big{color:var(--bright);font:calc(var(--size) * 2) var(--head)}',
    '.tag.dot{gap:5px;margin:0 0 0 6px;vertical-align:middle}',
    '.tag.dot::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--dim)}',
    '.tag.dot.gold::before{background:var(--acc)}', '.tag.dot.ok::before{background:var(--ok)}',
    '.tag.dot.bad::before{background:var(--bad)}', '.tag.dot.blue::before{background:var(--blue)}',
    '.tag.dot.violet::before{background:var(--violet)}',
    '.tag.dot.ok,.tag.dot.bad{color:var(--text)}',
    '.tags{display:inline-flex;flex-wrap:wrap;gap:4px}', '.tags .tag.dot{margin-left:0}',
    '.meter{display:inline-block;width:72px;height:6px;margin-right:8px;border-radius:999px;background:rgba(127,127,127,.18);vertical-align:middle;overflow:hidden}',
    '.meter i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--acc2),var(--acc))}',
    '.meter.health i{background:#c76a57}', '.meter.magicka i{background:#6f93c9}',
    '.meter.stamina i{background:#86b979}', '.meter.warn i{background:var(--bad)}', '.meter.low i{background:#d9a24a}',
    '.split{display:flex;width:110px;height:8px;border-radius:999px;background:rgba(127,127,127,.2);overflow:hidden}', '.split i{display:block;height:100%}',
    '.pairs{display:grid;grid-template-columns:120px minmax(0,1fr);gap:7px 12px;align-items:center;font-size:max(12px,calc(var(--size) - .5px))}',
    '.pairs>b{color:var(--dim);font-weight:400}',
    '.pairs>span{overflow-wrap:anywhere}',
    '.find{width:220px;min-height:30px;padding:0 11px;border-radius:max(2px,calc(var(--round) - 2px))}',
    '.chip.stat{display:inline-flex;align-items:center;gap:6px;cursor:default}',
    '.chip.unsaved{border-color:var(--badline);color:var(--bad)}',
    'td .num{width:70px}', 'kbd{margin-left:4px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font:inherit;font-size:max(12px,calc(var(--size,15px) - 2px));opacity:.75}', 'td .num.short{width:56px}', 'td .num::-webkit-inner-spin-button{display:none}', '.counted,.whole{white-space:nowrap}', '.card>.bar{min-height:0}', '.sheet-name.head{font-family:var(--head);font-size:max(12px,calc(var(--size) + 3px))}', '.mk{display:inline-block;padding:1px 7px;border:1px solid var(--line);border-radius:999px;font-size:max(12px,calc(var(--size,15px) - 2px));white-space:nowrap}', '.mk.live{border-color:var(--ok);color:var(--ok)}',
    '.swatch{display:inline-block;box-sizing:border-box;width:16px;height:16px;margin-right:6px;border:1px solid rgba(0,0,0,.4);border-radius:5px;vertical-align:middle}',
    '.chip.stat .swatch{margin-right:0}',
    '.sheet-name{color:var(--bright);font-size:max(12px,calc(var(--size) + 2px))}',
    '.sheet-name .dim{font-size:max(12px,calc(var(--size) - .5px))}',
    // Columns stand under each other where what is in them has no room beside each other.
    '.cols.beside{flex-wrap:wrap}', '.cols.beside>.col{min-width:min-content}',
    'table{color:inherit}', 'th.end{text-align:right}', 'td.end,td:has(>input){white-space:nowrap}', 'td.end .tsbtn{margin-left:4px}',
    'tr.pickable{cursor:pointer}',
    'tr.picked td{background:var(--accsoft)}', 'tr.picked td:first-child{box-shadow:inset 2px 0 0 var(--acc)}',
    '.clock{font-variant-numeric:tabular-nums}',
    '.more{position:relative;display:inline-block}', '.more .menu-pop{top:30px;min-width:170px;text-align:left}',
    '.more .menu-pop button{display:block;width:100%;margin:0;padding:6px 14px;border:0;background:none;color:var(--bright);font:inherit;text-align:left;cursor:pointer}',
    '.toggle{position:relative;vertical-align:middle;width:34px;height:19px;margin:0;padding:0;border:0;border-radius:999px;background:rgba(127,127,127,.3);cursor:pointer}',
    '.toggle::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:var(--bright)}',
    '.toggle.on{background:var(--acc2)}', '.toggle.on::after{left:17px}'
  ];
  function css(root) {
    return RULES.map(function (rule) {
      var at = rule.indexOf('{');
      return rule.slice(0, at).split(',').map(function (s) { return root + ' ' + s; }).join(',') + rule.slice(at);
    }).join('\n');
  }
  K.css(css('#' + K.ID));

  /*
    A page is drawn anew when what it shows changes, while somebody may be
    typing in it or reading further down. So where they were goes with it: the
    field or button that had the keyboard, the caret in it, and the scroll.
  */
  var drawnTab = '', was = null;
  function controls() { return Array.from(S.elBody.querySelectorAll('button,input,select,textarea,[tabindex]')); }
  function nameOf(e) { return e.tagName + ' ' + (e.getAttribute('aria-label') || e.textContent); }
  function leaving() {
    was = null;
    if (!S.elBody || !drawnTab) return;
    var at = document.activeElement, held = at && S.elBody.contains(at) ? at : null;
    was = {tab: drawnTab, scroll: S.elBody.scrollTop};
    drawnTab = '';
    if (!held) return;
    var name = nameOf(held);
    was.name = name;
    was.nth = controls().filter(function (e) { return nameOf(e) === name; }).indexOf(held);
    try { was.caret = [held.selectionStart, held.selectionEnd]; } catch (e) { was.caret = null; }
  }
  /* What the page put together goes on the screen. */
  function show() {
    put(S.elBody, Array.prototype.slice.call(arguments));
    drawnTab = S.tab;
    if (!was || was.tab !== S.tab) { was = null; return; }
    S.elBody.scrollTop = was.scroll;
    var held = was.name && controls().filter(function (e) { return nameOf(e) === was.name; })[was.nth];
    if (held) {
      held.focus({preventScroll: true});
      if (was.caret && typeof was.caret[0] === 'number') held.setSelectionRange(was.caret[0], was.caret[1]);
    }
    was = null;
  }
  K.page({
    name: 'parts', unmount: leaving,
    left: function () { opened = ''; }, closed: function () { opened = ''; },
    keydown: function (ev) {
      if (ev.key !== 'Escape' || !opened) return false;
      ev.preventDefault(); shut(); return true;
    }
  });
  document.addEventListener('mousedown', function (ev) {
    if (opened && S.shown && !(ev.target.closest && ev.target.closest('.more'))) shut();
  });

  K.share({
    tile: tile, tiles: tiles, dot: dot, meter: meter, split: split, pairs: pairs, search: search, chips: chips, stat: stat,
    heading: heading, table: table, sheet: sheet, press: press, button: button, unsaved: unsaved, twice: twice, swatch: swatch, line: line,
    beside: beside, ask: ask, none: none, left: left, fading: fading, more: more, toggle: toggle, day: day, clock: clock, lasts: lasts, number: number, show: show, box: box,
    partCss: css
  });
})();
