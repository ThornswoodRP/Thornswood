'use strict';
/*
  The preserving panel (#3163). Opened from the inventory: when you are a
  cook and carry raw food that spoils, the inventory shows a key, and that
  key asks the server, which answers with what is on this page.

  THE CONTRACT with thornswood-front.js and the server, the repair panel's
  shape:

    window.thornswoodPreserve = { open, close, isOpen, setData }
    page -> plugin  'preserve:ready' | 'preserve:opened' | 'preserve:closed'
    page -> server  '/preserve salt <base in hex> <days left> <name>' or
                    '/preserve smoke ...', through window.thornswoodNet.say,
                    the one line a button sends

  The server owns the pack, the salt, the firewood and the fire. This page
  only draws the rows the spoilage block worked out (view() in
  game/gamemode.js) and sends one row back. Nobody is told to type that
  line: no chat commands for what people do (Patrick, 4 October). setData
  with open set opens the panel; every later one redraws it.
*/
(function () {
  if (window.thornswoodPreserve) { return; }

  var ID = 'ts-preserve';
  var data = null;
  var shown = false;
  var root = null;
  var tab = 'raw', stop = null, allArmed = false;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'preserve:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) { }
    return false;
  }

  var K = window.thornswoodKit, esc = K.esc;
  /* The day a stack counts as nearly spoiled, and its bar turns red. */
  var LOW_DAYS = 2;

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 780) + '\n' + [
    '#' + ID + '>.panel{min-width:min(calc(var(--size)*48),calc(var(--sw,100vw) - 72px))}',
    '#' + ID + ' .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}',
    '#' + ID + ' td .meter{width:60px}',
    '#' + ID + ' tr.spoiled td{color:var(--faint)}',
    '#' + ID + ' .cnt{width:62px}',
    '#' + ID + ' .smk{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line2)}',
    '#' + ID + ' .smk .meter{width:140px}'
  ].join('\n');

  function build() {
    if (!root) { root = K.mount(ID, 'Preserve food', CSS, close); }
  }

  function tile(name, big, kind, under) {
    return '<div class="card"><span class="lbl">' + name + '</span><span class="big' + (kind ? ' ' + kind : '') + '">' + esc(big) + '</span>' +
      (under ? '<span class="dim">' + under + '</span>' : '') + '</div>';
  }

  function draw() {
    if (!root) { return; }
    var body = root.querySelector('#' + ID + '-body');
    var d = data || {};
    var rows = d.rows || [];
    var per = Number(d.perWood) || 5;
    var salt = Number(d.salt) || 0, wood = Number(d.wood) || 0;
    var pieces = rows.reduce(function (n, row) { return n + (Number(row.count) || 0); }, 0);
    var saltCount = Math.min(salt, pieces);
    var out = '<div class="tiles">' + tile('Salt Piles', salt, '', 'Sold by Cook traders and general goods') +
      tile('Firewood', wood, '', 'Smokes ' + wood * per) +
      tile(d.pot ? 'Cooking pot' : 'Fire', d.fire ? (d.pot ? 'Hot' : 'Lit') : (d.pot ? 'Cold' : 'None'), d.fire ? 'ok' : 'bad') + '</div>';
    var wrong = d.note || (d.may ? '' : 'Only a Hearthcook or a Confectioner preserves food.');
    if (wrong) { out += '<div class="err" role="status">' + esc(wrong) + '</div>'; }
    out += '<div class="row"><div class="tabs">' + ['raw', 'smoking', 'kept'].map(function (name) {
      return '<button type="button" data-tab="' + name + '" aria-pressed="' + (tab === name) + '"' + (tab === name ? ' class="on"' : '') + '>' +
        { raw: 'Raw', smoking: 'Smoking', kept: 'Preserved' }[name] + '</button>';
    }).join('') + '</div><span class="sp"></span>' + (d.may && salt > 0 && rows.length
      ? '<button type="button" class="btn small" data-salt-all="true">' +
        (allArmed ? 'Press again: ' + saltCount + (saltCount === 1 ? ' piece, ' : ' pieces, ') + saltCount + (saltCount === 1 ? ' Salt Pile' : ' Salt Piles') : 'Salt All') + '</button>'
      : '') + '</div>';

    out += '<div data-row-key="raw-view"' + (tab === 'raw' ? '' : ' hidden') + '><table><thead><tr><th>Food</th><th class="r">Count</th><th>Left</th><th></th></tr></thead><tbody>';
    rows.forEach(function (row, i) {
      var key = JSON.stringify([row.base, row.left, row.name]);
      var ms = Number(row.leftMs == null ? row.left * 86400000 : row.leftMs);
      var acts = '';
      if (d.may) {
        if (salt > 0 || (d.fire && wood > 0)) {
          acts += '<input class="in num cnt" data-focus-key="count" data-count="' + i + '" type="number" min="1" max="' + Number(row.count) + '" value="' + Number(row.count) + '" aria-label="How many ' + esc(row.name) + '"> ';
        }
        acts += salt > 0 ? '<button type="button" class="btn small main" data-focus-key="salt" data-do="salt" data-lapses data-n="' + i + '">Salt</button> '
                         : '<span class="tag">No salt</span> ';
        acts += d.fire && wood > 0 ? '<button type="button" class="btn small main" data-focus-key="smoke" data-do="smoke" data-lapses data-n="' + i + '">Smoke</button>'
                                   : '<span class="tag">' + (d.fire ? 'No firewood' : 'No fire') + '</span>';
      }
      out += '<tr data-row-key="' + esc(key) + '"><td>' + esc(row.name) + '</td><td class="r">' + esc(row.count) + '</td><td class="nw">' +
        K.meter(ms / ((Number(row.keeps) || 7) * 86400000), ms <= LOW_DAYS * 86400000 ? 'lo' : '') + K.until(ms, 'dhms') + '</td><td class="r nw">' + acts + '</td></tr>';
    });
    (d.spoiled || []).forEach(function (row) {
      out += '<tr class="spoiled"><td>' + esc(row.name) + '</td><td class="r">' + esc(row.count) + '</td><td><span class="tag bad">Spoiled</span></td><td></td></tr>';
    });
    if (!rows.length && !(d.spoiled || []).length) { out += '<tr><td colspan="4" class="dim">No raw food that spoils.</td></tr>'; }
    out += '</tbody></table></div>';

    out += '<div data-row-key="smoking-view"' + (tab === 'smoking' ? '' : ' hidden') + '>';
    (d.smoking || []).forEach(function (row) {
      out += '<div class="smk"><span class="sp">' + esc(row.count) + ' ' + esc(row.name) + '</span>' + K.untilBar(row.left, row.total) + '<span>' + K.until(row.left, 'ms') + ' left</span></div>';
    });
    if (!(d.smoking || []).length) { out += '<div class="dim">Nothing smoking.</div>'; }
    out += '</div>';

    out += '<div data-row-key="kept-view"' + (tab === 'kept' ? '' : ' hidden') + '><table><thead><tr><th>Food</th><th class="r">Count</th><th>Keeps</th></tr></thead><tbody>';
    (d.kept || []).forEach(function (row) {
      out += '<tr><td>' + esc(row.name) + (row.how ? ' (' + esc(row.how) + ')' : '') + '</td><td class="r">' + esc(row.count) + '</td><td class="ok">Never spoils</td></tr>';
    });
    if (!(d.kept || []).length) { out += '<tr><td colspan="3" class="dim">No preserved food.</td></tr>'; }
    out += '</tbody></table></div>';

    if (window.thornswoodDialog) { window.thornswoodDialog.patch(body, out, 'preserving'); }
    else { body.innerHTML = out; }
    root.querySelector('#' + ID + '-count').textContent = pieces + (pieces === 1 ? ' raw piece' : ' raw pieces');
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onPreserve; }
    var tabs = body.querySelectorAll('[data-tab]');
    for (var t = 0; t < tabs.length; t++) { tabs[t].onclick = function () { tab = this.getAttribute('data-tab'); allArmed = false; draw(); }; }
    var all = body.querySelector('[data-salt-all]');
    if (all) { all.onclick = function () { if (!allArmed) { allArmed = true; draw(); return; } allArmed = false; net('/preserve salt-all'); }; }
  }

  function onPreserve() {
    var row = ((data && data.rows) || [])[Number(this.getAttribute('data-n'))];
    var how = this.getAttribute('data-do');
    if (!row || (how !== 'salt' && how !== 'smoke')) { return; }
    var input = root.querySelector('[data-count="'+this.getAttribute('data-n')+'"]');
    var count = Number(input && input.value);
    if(!Number.isSafeInteger(count)||count<1||count>row.count) return;
    this.disabled = true;
    if(how==='smoke')tab='smoking';
    net('/preserve ' + how + ' ' + row.base + ' ' + row.left + ' @' + count + ' ' + row.name);
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    // Food that spoils or comes off the smoke while the panel is up: ask what is so now.
    stop = K.live(root, function () { net('/preserve refresh'); });
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'),root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    allArmed = false; tab = 'raw';
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodPreserve = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      // A countdown reply in flight must not reopen a panel the user closed.
      if (d && d.refresh && !shown) return;
      data = d || null; allArmed = false;
      if (data && data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
