'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, a group: what a business, a faction and a hold's court share. Their
  look (logo, header, tables, tiles, notes) and the tabs every group has:
  Coffer, Board, Events and Chat. The server's half is game/gamemode/office.ts.

  THE VIEW comes from the server as { profile, error, rows, can, at, said }, a
  row for each group this character is in, and one marked staff for each they
  look after as staff. A row's key says which register it is from: 'book:<id>'
  is a business or a faction, 'court:<hold>' a hold's court.

  A TAB OF A GROUP is one K.groupTab({ name, label, kinds, shows, draw, data }):
    kinds   the registers it is for, by the word before the key's colon; left
            out, every group's
    shows   function (row): whether this person has it
    draw    function (row): draws it into S.elBody
    data    function (row): what it is drawn from, when that is more than the
            row without its chat
  ORDER below is the order the tabs stand in, with what an office lets somebody
  do in a hold's court (thornswood-menu-office.js) among the court's own.

  A ROW THAT IS PART OF A FACTION says so with within, the faction's name in
  Discord (bot/factions.json). Its tabs stand in that faction's section, which a
  book that is a Discord faction names with faction.

  WHAT IS TYPED is kept in forms, by group and form, so a view that arrives
  while somebody types neither empties the field nor takes the cursor out.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap;

  var ORDER = ['overview', 'people', 'yours', 'seats', 'guards', 'jails', 'roles', 'prices', 'hauls', 'ships', 'door', 'coffer', 'taxes', 'drop-box', 'board', 'notice-board', 'events', 'chat'];
  var tabs = [];
  var forms = {};
  var logos = {};   // the pictures of the groups this character is in, by key
  var drawn = '', focus = null, scrolled = null, saidAt = 0;

  // ------------------------------------------------------------- the data --
  function view() {
    var c = S.character, v = S.groups;
    return v && c && !c.creating && c.identity && Number(c.identity.profile) === Number(v.profile) ? v : null;
  }
  function rows(staff) { var v = view(); return v && Array.isArray(v.rows) ? v.rows.filter(function (r) { return !!r.staff === !!staff; }) : []; }
  function rowOf(key, staff) { return rows(staff).filter(function (r) { return r.key === key; })[0] || null; }
  function send(verb, row) {
    var line = [verb, typeof row === 'string' ? row : row.key].concat(Array.prototype.slice.call(arguments, 2));
    return net('/group-v1 ' + JSON.stringify(line));
  }
  function tabsOf(row) {
    var kind = String(row.key).split(':')[0];
    return tabs.filter(function (t) { return (!t.kinds || t.kinds.indexOf(kind) >= 0) && (!t.shows || t.shows(row)); })
      .sort(function (a, b) { return ORDER.indexOf(a.name) - ORDER.indexOf(b.name); });
  }
  function tabNamed(row, name) { return tabsOf(row).filter(function (t) { return t.name === name; })[0]; }
  /* Tabs, each with its name in sub, in ORDER. One that is not in ORDER comes last. */
  function inOrder(list) {
    function at(t) { var i = ORDER.indexOf(t.sub); return i < 0 ? ORDER.length : i; }
    return list.map(function (t, i) { return [at(t), i, t]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (r) { return r[2]; });
  }
  /* The group a row is part of, or the row itself. */
  function homeOf(row) {
    return row.within && rows(false).filter(function (r) { return r.faction === row.within; })[0] || row;
  }
  /* Two groups of one name are told apart by what they are. */
  function sectionOf(row) {
    var home = homeOf(row);
    if (home !== row) return sectionOf(home);
    if (row.within) return row.within;
    var twin = rows(false).some(function (r) { return r !== row && r.name === row.name; });
    return twin ? row.name + ' (' + row.kind + ')' : row.name;
  }

  // ----------------------------------------------------- what is typed --
  function form(row, name) {
    var key = row.key + '/' + name;
    return forms[key] || (forms[key] = { open: false, v: {} });
  }
  function shut(row, name) { delete forms[row.key + '/' + name]; }
  function redraw() { K.draw(true); }
  /* A line for the chat and an amount of gold stay where they are when another tab is opened, so neither is asked about. */
  function typed() {
    for (var key in forms) { if (!/\/(say|coffer)$/.test(key) && Object.keys(forms[key].v).length) return true; }
    return false;
  }
  /* A field kept in a form. was is the value it has until somebody types. */
  function input(f, name, was, label, opt) {
    opt = opt || {};
    var box = document.createElement(opt.lines ? 'textarea' : 'input');
    if (!opt.lines) box.type = opt.type || 'text';
    box.className = 'g-in' + (opt.lines ? ' g-lines' : '');
    if (opt.width) box.style.width = opt.width + 'px';
    if (opt.max) box.maxLength = opt.max;
    if (opt.type === 'number') { box.min = '0'; box.step = '1'; }
    box.value = K.own(f.v, name) ? f.v[name] : String(was == null ? '' : was);
    box.setAttribute('aria-label', label);
    if (opt.hint) box.placeholder = opt.hint;
    box.setAttribute('data-field', name);
    box.oninput = function () {
      if (box.value === String(was == null ? '' : was)) delete f.v[name]; else f.v[name] = box.value;
      if (opt.changed) opt.changed();
    };
    box.onkeydown = function (ev) {
      if (ev.key === 'Enter' && opt.enter && !(opt.lines && ev.shiftKey)) { ev.preventDefault(); opt.enter(); }
    };
    return box;
  }
  function value(f, name, was) { return K.own(f.v, name) ? f.v[name] : was; }

  // ------------------------------------------------------- the controls --
  // Every rule is inside the menu's own root.
  K.css([
    '.g-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}',
    '.g-head .t{font:max(12px,calc(var(--size) + 5px)) var(--head);color:var(--bright)}',
    '.g-head .s{font-size:max(12px,calc(var(--size) - 1px));color:var(--dim)}',
    '.g-sp{flex:1}',
    '.g-logo{width:64px;height:64px;flex:none;border-radius:var(--round);display:grid;place-items:center;font:calc(var(--size,15px) + 12px) var(--head);overflow:hidden}',
    '.g-logo svg{width:62%;height:62%}',
    '.g-logo img{width:100%;height:100%;object-fit:cover}',
    '.g-btn{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:0 13px;border-radius:max(2px,calc(var(--round) - 2px));border:1px solid var(--line);background:var(--panel2);color:var(--bright);font:max(12px,calc(var(--size) - .5px)) var(--font);white-space:nowrap;cursor:pointer}',
    '.g-btn.main{background:linear-gradient(180deg,var(--acc),var(--acc2));border-color:var(--acc2);color:var(--acc-ink);font-weight:600}',
    '.g-btn.bad{color:var(--bad);border-color:var(--badline);background:transparent}',
    '.g-btn.small{min-height:25px;padding:0 9px;font-size:max(12px,calc(var(--size) - 1px))}',
    '.g-btn:disabled{opacity:.45;cursor:default}',
    '.g-btn:focus-visible,.g-in:focus-visible,.g-chip:focus-visible,.g-toggle:focus-visible{outline:2px solid var(--acc);outline-offset:1px}',
    '.g-chip{display:inline-flex;align-items:center;gap:6px;min-height:26px;font:max(12px,calc(var(--size) - 1px)) var(--font);padding:0 11px;border-radius:99px;border:1px solid var(--line);color:var(--dim);background:none;cursor:pointer}',
    '.g-chip.on{border-color:var(--edge);color:var(--bright);background:var(--accsoft)}',
    '.g-toggle{display:inline-block;width:34px;height:19px;border-radius:99px;border:0;padding:0;background:rgba(127,127,127,.3);position:relative;vertical-align:middle;cursor:pointer}',
    '.g-toggle::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:var(--bright)}',
    '.g-toggle.on{background:var(--acc2)}',
    '.g-toggle.on::after{left:17px;background:#fff5e0}',
    '.g-toggle:disabled{opacity:.4;cursor:default}',
        // The picker's own mark is drawn for one colour of page.
    '.g-in::-webkit-calendar-picker-indicator{background:var(--dim);clip-path:polygon(20% 35%,80% 35%,50% 72%);cursor:pointer}',
    '.g-in.g-lines{height:90px;width:100%;padding:8px;resize:vertical}',
    '.g-cols{display:flex;gap:20px;align-items:flex-start}',
    '.g-cols>*{flex:1;min-width:0}',
    '.g-cols>*{display:flex;flex-direction:column;gap:12px}',
    '.g-cols>.wide{flex:1.6}',
    'h4.g-h{margin:0;padding:0 0 7px;font:max(12px,calc(var(--size) + 1px)) var(--head);color:var(--acc);border-bottom:1px solid var(--line2)}',
    '.g-t{color:var(--text);margin:0}',
    '.g-kv,.g-bar,.g-tile,.g-page,p.g-dim{font-size:var(--size);margin:0}',
    '.g-t td.c,.g-t th.c{text-align:center;padding-left:4px;padding-right:4px}',
    '.g-t td .g-btn+.g-btn{margin-left:6px}',
    '.g-ok{color:var(--ok)}',
    '.g-bad{color:var(--bad)}',
    '.g-dim{color:var(--dim)}',
    '.g-faint{color:var(--faint)}',
    '.g-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}',
    '.g-tile{border:1px solid var(--line2);background:var(--panel);border-radius:var(--round);padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-height:62px;box-sizing:border-box}',
    '.g-tile b{font:600 max(12px,calc(var(--size) - 1px)) var(--font);letter-spacing:.08em;text-transform:uppercase;color:var(--faint)}',
    '.g-tile .big{font:max(12px,calc(var(--size) + 9px)) var(--head);color:var(--bright)}',
    '.g-kv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:7px 12px;align-items:center}',
    '.g-kv>b{font-weight:400;color:var(--dim)}',
    '.g-pins{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:24px;padding:12px 6px}',
    '.g-pin{position:relative;align-self:start;padding:18px 16px 14px;color:#2b2010;background:linear-gradient(175deg,#efe3c3,#e2d2a8 70%,#d8c595);border-radius:2px;box-shadow:0 8px 18px rgba(0,0,0,.5),inset 0 0 30px rgba(110,80,35,.18);font:var(--size)/1.45 var(--head);overflow-wrap:anywhere;white-space:pre-line;clip-path:polygon(0 2%,6% 0,40% 1.5%,72% 0,100% 1%,99% 40%,100% 97%,70% 100%,30% 98.5%,0 100%,1% 60%)}',
    // The planks a hold's board is nailed together from, under what is pinned there.
    '.g-wood{gap:22px;padding:14px;border-radius:var(--round);background:linear-gradient(90deg,rgba(0,0,0,.12) 0 2px,transparent 2px 120px),linear-gradient(180deg,#4a3826,#3a2c1e);background-size:120px 100%,100% 100%;box-shadow:inset 0 0 40px rgba(0,0,0,.5)}',
    '.g-wood .g-pin b{font-size:max(12px,calc(var(--size) + 2px));font-weight:400;letter-spacing:.02em}',
    '.g-pin::before{content:"";position:absolute;top:7px;left:50%;width:9px;height:9px;margin-left:-4.5px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#8a8378,#3b3631 60%,#1d1a17);box-shadow:0 1px 2px rgba(0,0,0,.6)}',
    '.g-pin small{display:block;font:max(12px,calc(var(--size) - 1px)) var(--font);color:#6d5a3a;margin-top:8px}',
    '.g-pin .g-btn{margin-top:8px;color:#7a2a14;border-color:rgba(122,42,20,.55);background:rgba(255,255,255,.2)}',
    '.g-page{border:1px solid var(--line2);background:var(--panel);border-radius:var(--round);padding:16px 18px;line-height:1.9;overflow:auto;overflow-wrap:anywhere}',
    '.g-chat{display:flex;flex-direction:column;height:calc(100% - 60px);min-height:220px}',
    '.g-chat .g-page{flex:1;min-height:0}',
    '.g-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.g-form{border:1px solid var(--line);background:var(--panel);border-radius:var(--round);padding:12px 14px;display:flex;flex-direction:column;gap:10px}',
    '.g-swatch{box-sizing:border-box;width:22px;height:22px;padding:0;border:1px solid rgba(127,127,127,.5);border-radius:6px;cursor:pointer}',
    '.g-swatch.on{outline:2px solid var(--acc);outline-offset:1px}'
  ].map(function (rule) {
    var open = rule.indexOf('{');
    return rule.slice(0, open).split(',').map(function (one) { return '#' + K.ID + ' ' + one; }).join(',') + rule.slice(open);
  }).concat([
  ]).join('\n'));

  function button(text, cls, run, off) {
    var b = el('button', 'g-btn' + (cls ? ' ' + cls : ''), window.thornswoodTheme.title(text));
    b.disabled = !!off;
    b.onclick = run;
    return b;
  }
  function chip(text, on, run) {
    var b = el('button', 'g-chip' + (on ? ' on' : ''), window.thornswoodTheme.title(text));
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.onclick = run;
    return b;
  }
  function toggle(label, on, run, off) {
    var b = el('button', 'g-toggle' + (on ? ' on' : ''));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.setAttribute('aria-label', label);
    b.disabled = !!off;
    b.onclick = run;
    return b;
  }
  function add(host) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) host.appendChild(arguments[i]); } return host; }
  function bar() { return add.apply(null, [el('div', 'g-bar')].concat(Array.prototype.slice.call(arguments))); }
  /* heads: [text, 'c'], or a text. Each line: its cells, texts or elements. */
  function table(heads, lines) {
    var t = el('table', 'g-t'), tr = el('tr');
    heads = heads.map(function (h) { return Array.isArray(h) ? h : [h, '']; });
    heads.forEach(function (h) { tr.appendChild(el('th', h[1], h[0])); });
    if (heads.some(function (h) { return h[0]; })) t.appendChild(tr);
    lines.forEach(function (cells) {
      var line = el('tr');
      cells.forEach(function (cell, i) {
        var td = el('td', heads[i] ? heads[i][1] : '');
        (Array.isArray(cell) ? cell : [cell]).forEach(function (c) {
          if (c && c.nodeType) td.appendChild(c); else if (c !== '' && c != null) td.appendChild(document.createTextNode(String(c)));
        });
        line.appendChild(td);
      });
      t.appendChild(line);
    });
    return t;
  }
  function tile(label, what) {
    var d = el('div', 'g-tile');
    return add(d, el('b', '', window.thornswoodTheme.title(label)), what && what.nodeType ? what : el('span', '', what));
  }
  function kv(pairs) {
    var d = el('div', 'g-kv');
    pairs.forEach(function (p) {
      var v = el('span');
      (Array.isArray(p[1]) ? p[1] : [p[1]]).forEach(function (c) { v.appendChild(c && c.nodeType ? c : document.createTextNode(String(c))); });
      add(d, el('b', '', window.thornswoodTheme.title(p[0])), v);
    });
    return d;
  }
  function heading(text) { return el('h4', 'g-h', window.thornswoodTheme.title(text)); }
  function amount(n) {
    n = Number(n) || 0;
    return el('span', n > 0 ? 'g-ok' : n < 0 ? 'g-bad' : '', (n > 0 ? '+' : '') + n.toLocaleString('en-US'));
  }
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function two(n) { return (n < 10 ? '0' : '') + n; }
  /* Today by the clock, this week by the day, before that by the date. */
  function when(ms) {
    var d = new Date(ms), now = new Date(), hm = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return hm;
    if (Math.abs(now - d) < 6 * 86400000) return DAYS[d.getDay()] + ' ' + hm;
    return d.getDate() + ' ' + SHORT[d.getMonth()] + (ms > now ? ' ' + hm : '');
  }
  function ago(ms) {
    if (!ms) return '';
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago';
  }

  // ------------------------------------------------- the logo, the header --
  /* What a group may put on its logo: each a shape in a 24 by 24 square. */
  var SIGILS = {
    anvil: 'M3 7h13v2h5c0 3-3 4-6 4l1 3h2v3H7v-3h2l1-3C6 13 3 11 3 7z',
    axe: 'M13 3h2v18h-2zM12 4C8 4 5 7 5 11c2-1 5-1 7 0z',
    book: 'M4 4h7v15H4zM13 4h7v15h-7zM5.5 7h4v1h-4zM14.5 7h4v1h-4z',
    bottle: 'M10 2h4v5l4 6v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7l4-6z',
    bow: 'M6 2c9 1 14 8 14 20h-2C18 12 14 6 6 4zM5 4l14 17-1 1L4 5z',
    coin: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm-1 3h2v8h-2z',
    crown: 'M3 7l4 4 5-7 5 7 4-4-2 12H5z',
    eye: 'M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    fish: 'M2 12c3-5 9-7 14-3l5-4v14l-5-4c-5 4-11 2-14-3z',
    flame: 'M12 2c1 5 6 7 6 12a6 6 0 0 1-12 0c0-3 2-4 3-6 1 1 1 2 2 3 1-3 1-6 1-9z',
    hammer: 'M4 4h12l3 3v3H4zM9 11h4v11H9z',
    horn: 'M3 5c1 7 6 13 16 14l2-3c-8 0-13-5-14-12z',
    key: 'M8 3a5 5 0 1 0 1 9.9V21h3v-2h3v-3h-3v-4.5A5 5 0 0 0 8 3zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
    leaf: 'M20 3C9 3 4 9 5 17l-2 4h2l2-3c8 1 13-4 13-15zM8 16c2-4 5-7 9-9-3 3-6 6-8 10z',
    moon: 'M15 2a10 10 0 1 0 7 15A9 9 0 0 1 15 2z',
    mountain: 'M1 20L9 6l4 6 2-3 8 11z',
    shield: 'M12 2l9 3c0 8-3 14-9 17-6-3-9-9-9-17zm0 3L6 7c0 6 2 9 6 12z',
    ship: 'M11 2h2v3l6 8h-6v3h9l-3 5H5l-3-5h9v-3H6l5-7z',
    snow: 'M11 2h2v7l6-3 1 2-6 4 6 4-1 2-6-3v7h-2v-7l-6 3-1-2 6-4-6-4 1-2 6 3z',
    star: 'M12 2l3 7 7 .5-5.5 4.5L18 22l-6-4-6 4 1.5-8L2 9.5 9 9z',
    sword: 'M11 1h2l1 13h4v2h-5v6h-2v-6H6v-2h4z',
    tree: 'M12 1l6 8h-3l5 7h-7v6h-2v-6H4l5-7H6z',
    wheat: 'M11 22V9C8 9 7 7 7 4c3 0 5 2 5 4 0-2 2-4 5-4 0 3-1 5-4 5v3c1-2 3-3 5-3 0 3-2 5-5 5v8zM11 14c-3 0-5-2-5-5 2 0 4 1 5 3z'
  };
  function logo(row, size) {
    var look = row.look || {}, c = look.colours || ['#d9b25f', '#8a6a34', '#1b1408'], d = el('div', 'g-logo');
    if (size) { d.style.width = d.style.height = size + 'px'; d.style.fontSize = Math.round(size * .43) + 'px'; }
    d.style.background = 'linear-gradient(135deg,' + c[0] + ',' + c[1] + ')';
    d.style.color = c[2];
    if (logos[row.key]) {
      var img = document.createElement('img');
      img.alt = ''; img.src = logos[row.key];
      d.appendChild(img);
    } else if (K.own(SIGILS, look.sigil)) {
      var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', SIGILS[look.sigil]); p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-rule', 'evenodd');
      svg.appendChild(p); d.appendChild(svg);
    } else d.textContent = look.letter || String(row.name || '').charAt(0).toUpperCase();
    return d;
  }
  /* The group's logo, name and what it is, and this tab's buttons. */
  function head(row) {
    var d = el('div', 'g-head'), text = el('div');
    var what = [cap(row.kind), row.town];
    if (row.people && row.people.length) what.push(row.people.length + (row.people.length === 1 ? ' person' : ' people'));
    if (row.role && !row.owner && !row.staff) what.push('you are ' + (row.kind === 'hold' ? '' : /^(Archmage|Master Wizard)/.test(row.role) ? 'the ' : /^[aeiou]/i.test(row.role) ? 'an ' : 'a ') + row.role);
    if (row.frozen) what.push('frozen, the owner no longer holds Business Owner in Discord');
    add(text, el('div', 't', row.name), el('div', 's', what.filter(Boolean).join(' \u00b7 ')));
    add(d, logo(row, 44), text, el('span', 'g-sp'));
    for (var i = 1; i < arguments.length; i++) add(d, arguments[i]);
    S.elBody.appendChild(d);
    return d;
  }
  function none(text) { return el('p', 'g-dim', text); }

  // --------------------------------------------------------------- Coffer --
  function wholeGold(text) { var n = Number(text); return /^\d+$/.test(String(text).trim()) && n > 0 ? n : 0; }
  function drawCoffer(row) {
    var c = row.coffer, f = form(row, 'coffer');
    function ask(verb) { return function () { f.verb = f.verb === verb ? '' : verb; redraw(); }; }
    head(row,
      row.picks ? button(c ? 'Change the chest' : 'Make this chest the coffer', c ? '' : 'main', function () {
        if (!c) { send('chest', row); return; }
        K.confirmChoice('Change the coffer', 'The chest you stand at becomes the coffer. What is in the old one stays in it.', function () { send('chest', row); });
      }) : null,
      c && c.here ? button('Pay in', f.verb === 'payin' ? 'main' : '', ask('payin')) : null,
      c && c.here && c.takes ? button('Take out', f.verb === 'takeout' ? 'main' : '', ask('takeout')) : null,
      c && c.here && c.takes && c.near.length ? button('Pay out', f.verb === 'payout' ? 'main' : '', ask('payout')) : null);
    var paid = row.income;
    function moneyTiles(label, gold) {
      var balance = el('span'); add(balance, el('span', 'big', gold.toLocaleString('en-US')), document.createTextNode(' gold'));
      var tiles = add(el('div', 'g-tiles'), tile(label, balance));
      (paid ? paid.tiles : [['In, 7 days', c.into], ['Out, 7 days', -c.out]]).forEach(function (t) { tiles.appendChild(tile(t[0], amount(t[1]))); });
      if (!paid) tiles.appendChild(tile('Storage', cap(c.place)));
      S.elBody.appendChild(tiles);
    }
    function history(list) {
      return list.length ? table(['When', 'What', 'Who', 'Gold'], list.map(function (h) { return [when(h.at), h.what, h.who, amount(h.gold)]; }))
        : none('Nothing has gone in or out.');
    }
    if (!c) {
      S.elBody.appendChild(none(row.sees || row.picks ? 'No coffer yet.' : 'The coffer is used at its chest.'));
      // What the server owes a group with no chest waits, and goes in once there is one.
      if (paid) { moneyTiles('Waiting for a chest', paid.waiting); add(S.elBody, heading('History'), history(paid.rows)); }
      return;
    }
    if (c.here && f.verb && (f.verb === 'payin' || c.takes)) {
      var card = el('div', 'g-form'), who = null;
      if (f.verb === 'payout') {
        who = document.createElement('select'); who.className = 'g-in'; who.setAttribute('aria-label', 'Who is paid');
        c.near.forEach(function (p) { var o = el('option', '', p.name); o.value = String(p.pid); who.appendChild(o); });
        if (f.who) who.value = f.who;
        who.onchange = function () { f.who = who.value; };
      }
      var go = function () {
        var n = wholeGold(value(f, 'gold', ''));
        if (!n) { S.status = 'Say how much gold.'; S.statusKind = 'no'; K.drawFoot(); return; }
        if (f.verb === 'payout') send('payout', row, Number(who.value), n); else send(f.verb, row, n);
        shut(row, 'coffer'); redraw();
      };
      card.appendChild(bar(who, input(f, 'gold', '', 'How much gold', { width: 120, type: 'number', enter: go }), el('span', 'g-dim', 'gold'),
        button({ payin: 'Pay in', takeout: 'Take out', payout: 'Pay out' }[f.verb], 'main', go), button('Back', '', function () { shut(row, 'coffer'); redraw(); })));
      S.elBody.appendChild(card);
    }
    if (!c.sees) return;
    moneyTiles('In the coffer', c.gold);
    var cols = el('div', 'g-cols'), left = el('div', 'wide'), right = el('div');
    add(left, heading('History'), history(c.history));
    add(right, heading('Storage'), kv([
      ['Chest', cap(c.place)],
      ['Holds', c.items + (c.items === 1 ? ' item' : ' items') + ', and the coffer\'s gold'],
      ['Opens it', paid ? paid.opens : 'Roles with Storage'],
      ['Lock', c.locked ? 'Locked' : el('span', 'g-bad', 'Unlocked')]]));
    S.elBody.appendChild(add(cols, left, right));
  }

  // ---------------------------------------------------------------- Board --
  /* above draws what a kind of group has over its notes: a court's proclamations. says is under the name instead of what the group is. */
  function drawBoard(row, above, says) {
    var f = form(row, 'pin');
    var board = row.hallBoard || {};
    var top = head(row, board.up ? button('Take the hall board down', '', function () {
      K.confirmChoice('Take the hall board down', row.hall, function () { send('unhang', row); });
    }) : null,
    row.pinner && row.hall ? button(board.up ? 'Move the hall board here' : 'Put the hall board here', '', function () { send('hang', row); }, !board.here) : null,
    row.pinner ? button('Pin a note', f.open ? '' : 'main', function () { f.open = !f.open; redraw(); }) : null);
    if (says) top.querySelector('.s').textContent = says;
    if (row.pinner && f.open) {
      var card = el('div', 'g-form'), hall = f.hall !== false;
      var go = function () {
        var title = String(value(f, 'title', '')).trim(), text = String(value(f, 'text', '')).trim();
        if (!title || !text) { S.status = 'A note needs a title and a text.'; S.statusKind = 'no'; K.drawFoot(); return; }
        send('pin', row, title, text, hall); shut(row, 'pin'); redraw();
      };
      add(card, bar(input(f, 'title', '', 'Title', { width: 320, max: 60, hint: 'Title' })),
        input(f, 'text', '', 'What it says', { lines: true, max: 400, hint: 'What it says' }),
        bar(toggle('On the board in the hall too', hall, function () { f.hall = !hall; redraw(); }), el('span', '', 'On the board in the hall too'),
          el('span', 'g-sp'), button('Back', '', function () { shut(row, 'pin'); redraw(); }), button('Pin it', 'main', go)));
      S.elBody.appendChild(card);
    }
    if (above) above(row);
    if (!row.notes.length) { S.elBody.appendChild(none('Nothing is pinned.')); return; }
    var pins = el('div', 'g-pins');
    row.notes.forEach(function (n) {
      var pin = el('div', 'g-pin');
      add(pin, el('b', '', n.title), el('div', '', n.text), el('small', '', n.name + ', ' + when(n.at) + (n.hall ? '' : ' \u00b7 not in the hall')));
      if (n.mine || row.pinner) {
        pin.appendChild(button('Take down', 'small', function () {
          K.confirmChoice('Take this note down', n.title, function () { send('unpin', row, n.id); });
        }));
      }
      pins.appendChild(pin);
    });
    S.elBody.appendChild(pins);
  }

  // --------------------------------------------------------------- Events --
  var STATES = { paying: ['taking the gold', 'g-faint'], open: ['approved', 'g-ok'], pending: ['waiting', 'g-faint'], done: ['over', 'g-faint'], cancelled: ['cancelled', 'g-bad'] };
  function eventsOf(row) {
    return ((S.events && S.events.rows) || []).filter(function (e) { return e.group === row.key; }).sort(function (a, b) { return b.when - a.when; });
  }
  function eventLine(line) { net('/event-v1 ' + JSON.stringify(line)); }
  function drawEvents(row) {
    var f = form(row, 'event'), list = eventsOf(row);
    head(row, row.canEvents ? button('New event', f.open ? '' : 'main', function () { f.open = !f.open; redraw(); }) : null);
    if (row.canEvents && f.open) {
      var only = !!f.only, card = el('div', 'g-form');
      var go = function () {
        var at = new Date(value(f, 'when', '')).getTime(), title = String(value(f, 'title', '')).trim(), place = String(value(f, 'place', '')).trim();
        var details = String(value(f, 'details', '')).replace(/\s+/g, ' ').trim();
        if (!title || !place || !details) { S.status = 'An event needs a name, a place and what happens.'; S.statusKind = 'no'; K.drawFoot(); return; }
        if (!isFinite(at) || at <= Date.now()) { S.status = 'Choose a day and time to come.'; S.statusKind = 'no'; K.drawFoot(); return; }
        // The Events page has the end, the gold and the places as well; here it is two hours, open to all and with no reward.
        eventLine(['create', { group: row.key, only: only, title: title, place: place, details: details, when: at, until: at + 7200000, gold: 0, places: 80 }]);
        shut(row, 'event'); redraw();
      };
      add(card, bar(input(f, 'title', '', 'Event', { width: 260, max: 70, hint: 'Event' }), input(f, 'place', '', 'Where', { width: 220, max: 100, hint: 'Where' }),
        input(f, 'when', '', 'When', { width: 210, type: 'datetime-local' })),
        input(f, 'details', '', 'What happens', { lines: true, max: 340, hint: 'What happens' }),
        bar(el('span', 'g-dim', 'Shown to'), chip('Everybody', !only, function () { f.only = false; redraw(); }), chip('Only the group', only, function () { f.only = true; redraw(); }),
          el('span', 'g-sp'), button('Back', '', function () { shut(row, 'event'); redraw(); }), button('Send to staff', 'main', go)));
      S.elBody.appendChild(card);
    }
    if (!list.length) { S.elBody.appendChild(none('No events.')); return; }
    S.elBody.appendChild(table(['Event', 'When', 'Where', 'Staff', 'Going', ''], list.map(function (e) {
      var state = STATES[e.state] || STATES.pending, tools = [];
      function tool(text, cls, verb) { tools.push(button(text, 'small' + cls, function () { eventLine([verb, e.id, e.revision]); })); }
      if (e.state === 'open' && e.until > Date.now()) {
        if (e.joined) tool('Not going', '', 'withdraw'); else tool('Going', '', 'signup');
      }
      if (e.mine && (e.state === 'open' || e.state === 'pending')) {
        tools.push(button('Cancel', 'small bad', function () { K.confirmChoice('Cancel ' + e.title, when(e.when), function () { eventLine(['cancel', e.id, e.revision]); }); }));
      }
      return [[e.title, e.only ? el('span', 'g-dim', ' \u00b7 only the group') : ''], when(e.when), e.place, el('span', state[1], state[0]), String(e.count), tools];
    })));
  }

  // ----------------------------------------------------------------- Chat --
  function drawChat(row) {
    head(row);
    var f = form(row, 'say'), box = el('div', 'g-chat'), page = el('div', 'g-page');
    (row.chat || []).forEach(function (c) {
      var d = new Date(c.at), line = el('div');
      add(line, el('span', 'g-dim', '[' + two(d.getHours()) + ':' + two(d.getMinutes()) + '] ' + c.name + ': '), document.createTextNode('(( ' + c.text + ' ))'));
      page.appendChild(line);
    });
    if (!page.children.length) page.appendChild(none('Nothing has been said.'));
    box.appendChild(page);
    if (row.speak !== false) {
      var go = function () {
        var text = String(value(f, 'text', '')).trim();
        if (!text) return;
        send('say', row, text); shut(row, 'say'); redraw();
      };
      var field = input(f, 'text', '', 'Message', { max: 300, hint: 'Message', enter: go });
      field.style.flex = '1';
      box.appendChild(bar(field, button('Send', 'main', go)));
    }
    S.elBody.appendChild(box);
    page.scrollTop = page.scrollHeight;
  }

  // --------------------------------------------------- the tabs, the page --
  function groupTab(spec) { tabs.push(spec); }
  groupTab({ name: 'coffer', label: 'Coffer', shows: function (r) { return r.read !== false && !!(r.sees || r.picks || r.coffer); }, draw: drawCoffer });
  groupTab({ name: 'board', label: 'Board', kinds: ['book'], shows: function (r) { return Array.isArray(r.notes); }, draw: function (r) { drawBoard(r); } });
  groupTab({ name: 'events', label: 'Events', shows: function (r) { return r.canEvents !== undefined && r.read !== false; }, draw: drawEvents, data: function (r) { return [Object.assign({}, r, { chat: null }), eventsOf(r)]; } });
  groupTab({ name: 'chat', label: 'Chat', shows: function (r) { return Array.isArray(r.chat) && r.read !== false; }, draw: drawChat, data: function (r) { return [r.name, r.look, r.speak, r.chat]; } });

  function dataOf(row, name) {
    var tab = row && tabNamed(row, name);
    if (!tab) return null;
    return [logos[row.key], tab.data ? tab.data(row) : Object.assign({}, row, { chat: null })];
  }
  function drawRow(row, name) {
    var tab = row && tabNamed(row, name);
    if (tab) tab.draw(row);
  }
  /* The cursor and the scroll, taken before the body is emptied and put back after it is drawn. */
  function hold() {
    var a = document.activeElement;
    focus = a && S.elBody && S.elBody.contains(a) && a.getAttribute('data-field')
      ? { tab: drawn, field: a.getAttribute('data-field'), from: a.selectionStart, to: a.selectionEnd } : null;
    scrolled = S.elBody ? { tab: drawn, top: S.elBody.scrollTop } : null;
  }
  function giveBack() {
    drawn = S.tab;
    if (scrolled && scrolled.tab === S.tab) S.elBody.scrollTop = scrolled.top;
    if (!focus || focus.tab !== S.tab) return;
    var box = Array.prototype.filter.call(S.elBody.querySelectorAll('[data-field]'), function (b) { return b.getAttribute('data-field') === focus.field; })[0];
    if (!box) return;
    box.focus();
    // A number field has no selection to put back.
    if (typeof focus.from === 'number') box.setSelectionRange(focus.from, focus.to);
  }
  function ours(t) { return !!t && t.source === 'group'; }

  K.share({
    groups: { view: view, rows: rows, rowOf: rowOf, send: send, tabsOf: tabsOf, sectionOf: sectionOf, inOrder: inOrder, dataOf: dataOf, drawRow: drawRow,
      form: form, shut: shut, redraw: redraw, input: input, value: value, button: button, chip: chip, toggle: toggle, bar: bar, add: add,
      table: table, tile: tile, kv: kv, heading: heading, amount: amount, when: when, ago: ago, logo: logo, head: head, none: none,
      sigils: Object.keys(SIGILS), giveBack: giveBack, drawBoard: drawBoard },
    groupTab: groupTab
  });
  K.page({
    name: 'group',
    views: { 'from:group': function (t) { drawRow(rowOf(t.row), t.sub); giveBack(); } },
    drawnFrom: function (t) { return ours(t) ? { data: dataOf(rowOf(t.row), t.sub) } : null; },
    unmount: hold,
    chosen: function (t) { if (ours(t) && t.sub === 'events') eventLine(['view']); return false; },
    opened: function () { net('/group-v1 ["view"]'); return false; },
    dirty: typed,
    discard: function () { forms = {}; },
    character: function (next, before) {
      if (!next || next.creating || !before || !before.identity || !next.identity || before.identity.profile !== next.identity.profile) forms = {};
    },
    api: {
      setGroups: function (v) {
        S.groups = v && typeof v === 'object' && Array.isArray(v.rows) ? v : null;
        var said = S.groups && S.groups.said;
        if (said && said.n !== saidAt) {
          saidAt = said.n;
          if (S.shown) { S.status = String(said.text || ''); S.statusKind = ''; }
        }
        K.refresh(false);
      },
      setLogos: function (v) { logos = v || {}; K.refresh(false); }
    }
  });
})();
