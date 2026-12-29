'use strict';
/*
  The repair panel (#1384). Opened from the inventory: with a repair kit in
  the pack, the inventory shows a key, and that key asks the server, which
  answers with what is on this page.

  THE CONTRACT with thornswood-front.js and the server, the shape the board
  and the merchant panels use:

    window.thornswoodRepair = { open, close, isOpen, setData }
    page -> plugin  'repair:ready' | 'repair:opened' | 'repair:closed'
    page -> server  '/repair mend-name-v1 <base in hex> <condition> <encoded name>', through
                    window.thornswoodNet.say, the one line a button sends

  The server owns the pack, the kits and the numbers. This page only draws
  the rows the durability block worked out (view() in game/gamemode.js) and
  sends one row back. Nobody is told to type that line: no chat commands for
  what people do (Patrick, 4 October). setData with open set opens the
  panel; every later one redraws it.
*/
(function () {
  if (window.thornswoodRepair) { return; }

  var ID = 'ts-repair';
  var data = null;
  var shown = false;
  var root = null;
  var category = 'all';
  var search = '';
  var confirmAll = false;
  var stop = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'repair:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        return window.thornswoodNet.say(line) !== false;
      }
    } catch (e) { }
    return false;
  }

  var K = window.thornswoodKit, esc = K.esc;

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 860) + '\n' + [
    '#' + ID + '>.panel{min-width:min(calc(var(--size)*54),calc(var(--sw,100vw) - 72px))}',
    '#' + ID + ' td .meter{width:70px}',
    '#' + ID + ' .why{color:var(--bad);font-size:max(12px,calc(var(--size,15px) - 2px))}'
  ].join('\n');

  function build() {
    if (!root) { root = K.mount(ID, 'Repair', CSS, close); }
  }

  /** Why a row has no button, in the few words the row has room for. */
  function why(row, kitsByKind) {
    var kit = kitsByKind[row.kind] || {};
    if (row.cond >= row.to) { return 'Already at ' + row.cond + '%'; }
    // Not your trade, or not its bench (#4578): the server says where it is mended.
    if (row.where) { return row.where; }
    return kit.made ? 'You carry no ' + row.kit : 'No ' + row.kit + ' in the world yet';
  }

  /** What a piece does at its condition: 100% when sound, 75% at 0%, 105% at 120%. */
  function does(row) {
    if (row.kind === 'clothing') { return ''; }
    var cond = Number(row.cond);
    var effect = cond >= 120 ? 105 : cond >= 100 ? 100 : 75 + cond / 4;
    if (/\(Masterwork\)/.test(row.name)) { effect *= 1.1; }
    if (/\(Crude\)/.test(row.name)) { effect *= 0.9; }
    return (row.kind === 'weapon' ? 'Damage ' : 'Armour ') + Math.round(effect * 100) / 100 + '%';
  }

  function when(at) {
    var d = new Date(at), h = d.getHours();
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate() + ', ' +
      (h % 12 || 12) + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() + (h < 12 ? ' AM' : ' PM');
  }

  /** The staff side: whose gear, the button, and who was repaired lately. */
  function drawStaff() {
    var out = '<div class="row" data-row-key="staff">' + (data.staffOther ? '<input class="in wide" data-person placeholder="Person by name or #ID" aria-label="Person by name or ID">' : '') +
      '<button type="button" class="btn main" data-staff>' + (data.staffOther ? 'Repair Their Gear' : 'Repair My Gear') + '</button></div>' +
      '<table data-row-key="staff-log"><thead><tr><th>When</th><th>Who</th><th>By</th><th class="r">Pieces</th></tr></thead><tbody>';
    (data.staffLog || []).forEach(function (r) {
      out += '<tr><td class="dim nw">' + esc(when(r.at)) + '</td><td>' + esc(r.who) + '</td><td>' + esc(r.by) + '</td><td class="r">' + esc(r.items || '') + '</td></tr>';
    });
    if (!(data.staffLog || []).length) { out += '<tr><td colspan="4" class="dim">None in 30 days.</td></tr>'; }
    return out + '</tbody></table>';
  }

  function drawChests() {
    return (data && data.chests || []).map(function (c, i) {
      return '<div class="card" data-row-key="chest' + i + '"><div class="row"><b class="bright">' + esc(c.place) + ', chest</b><span class="tag">&minus;' + esc(c.lose) + '% a day</span>' +
        '<span class="sp"></span><span class="dim">Next drop in ' + K.until(c.nextMs, 'hms') + '</span></div><div class="dim">' +
        c.rows.map(function (r) { return esc(r.name) + (r.count > 1 ? ' \u00d7' + esc(r.count) : '') + ' ' + esc(r.cond) + '%'; }).join(' \u00b7 ') + '</div></div>';
    }).join('');
  }

  function draw() {
    if (!root) { return; }
    var body = root.querySelector('#' + ID + '-body');
    var kits = (data && data.kits) || [];
    var rows = (data && data.rows) || [];
    var benches = (data && data.benches) || [];
    var staff = !!(data && (data.staffSelf || data.staffOther));
    if (category === 'staff' && !staff) { category = 'all'; }
    var kitsByKind = {};
    kits.forEach(function (kit) { kitsByKind[kit.kind] = kit; });
    root.querySelector('#' + ID + '-sub').textContent = category === 'staff' ? 'Equipment for testing' : benches.length ? 'At ' + benches.join(', ') : 'At no bench';
    root.querySelector('#' + ID + '-extra').innerHTML = category === 'staff' ? '' :
      kits.map(function (kit) { return '<span class="tag">' + esc(kit.name) + ' ' + esc(kit.count) + '</span>'; }).join('');
    var choices = [['all', 'All'], ['weapon', 'Weapons'], ['armour', 'Armour'], ['clothing', 'Clothing']];
    if (staff) { choices.push(['staff', 'Staff']); }
    var out = '<div class="row" data-row-key="tools"><div class="tabs">' + choices.map(function (choice) {
      var on = category === choice[0];
      return '<button type="button" data-category="' + choice[0] + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : '') + '>' + choice[1] + '</button>';
    }).join('') + '</div><span class="sp"></span>';
    if (category !== 'staff') {
      out += '<input class="in wide" type="search" aria-label="Find a piece" placeholder="Find a piece" value="' + esc(search) + '">' +
        '<button type="button" class="btn main" data-all' + (rows.some(function (r) { return r.can; }) ? '' : ' disabled') + '>' + (confirmAll ? mendAllWords(rows, kitsByKind) : 'Mend All I Can') + '</button>';
    }
    out += '</div>';
    if (data && data.note) { out += '<div class="err" role="status">' + esc(data.note) + '</div>'; }
    var visible = 0;
    if (category === 'staff') { out += drawStaff(); }
    else {
      out += '<table data-row-key="pieces"><thead><tr><th>Piece</th><th>Condition</th><th class="r">Does</th><th>Kit</th><th class="r">After</th><th class="r">Mended by</th></tr></thead><tbody>';
      rows.forEach(function (row, i) {
        if (category !== 'all' && row.kind !== category) { return; }
        if (search && String(row.name).toLowerCase().indexOf(search.toLowerCase()) < 0) { return; }
        visible += Number(row.count) || 1;
        var cond = Number(row.cond);
        out += '<tr><td>' + esc(row.name) + (row.count > 1 ? ' \u00d7' + esc(row.count) : '') + (row.worn ? ' <span class="tag">Worn</span>' : '') +
          (cond === 0 ? ' <span class="tag bad">' + Math.round(((data && data.breakChance) || 0.1) * 100) + '% to break a hit</span>' : '') + '</td>' +
          '<td class="nw">' + K.meter(cond / 120, cond < 50 ? 'lo' : cond > 100 ? 'hi' : '') + esc(row.cond) + '%</td>' +
          '<td class="r dim nw">' + does(row) + '</td><td class="nw">' + esc(row.kit) + '</td><td class="r">' + (row.can ? esc(row.to) + '%' : '') + '</td><td class="r">' +
          (row.can ? '<button type="button" class="btn small main" data-n="' + i + '">Mend</button>' : '<span class="why">' + esc(why(row, kitsByKind)) + '</span>') + '</td></tr>';
      });
      if (!visible) { out += '<tr><td colspan="6" class="dim">' + (search || category !== 'all' ? 'No pieces to show.' : 'Everything you carry is at 100%.') + '</td></tr>'; }
      out += '</tbody></table>' + drawChests();
    }
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(body, out, 'repair:' + category); }
    else { body.innerHTML = out; }
    root.querySelector('#' + ID + '-count').textContent = category === 'staff' ? '' : visible + (visible === 1 ? ' piece' : ' pieces');
    wire(body);
  }

  /** What Mend all is about to use, on the button that asks for the second press. */
  function mendAllWords(rows, kitsByKind) {
    var need = {}, n = 0, used = [];
    rows.forEach(function (row) { if (row.can) { need[row.kind] = (need[row.kind] || 0) + (Number(row.count) || 1); } });
    Object.keys(need).forEach(function (kind) {
      var kit = kitsByKind[kind] || {}, uses = Math.min(need[kind], Number(kit.count) || 0);
      n += uses; used.push(uses + ' ' + esc(kit.name));
    });
    return 'Press again: ' + n + (n === 1 ? ' piece, ' : ' pieces, ') + used.join(', ');
  }

  function wire(body) {
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onMend; }
    Array.prototype.forEach.call(body.querySelectorAll('[data-category]'), function (button) {
      button.onclick = function () { category = button.getAttribute('data-category'); confirmAll = false; draw(); };
    });
    var input = body.querySelector('input[type="search"]');
    if (input) { input.oninput = function () { search = this.value; confirmAll = false; draw(); }; }
    var all = body.querySelector('[data-all]');
    if (all) {
      all.onclick = function () {
        if (!confirmAll) { confirmAll = true; draw(); return; }
        confirmAll = false;
        this.disabled = true;
        if (!net('/repair mend-all')) { draw(); }
      };
    }
    var staff = body.querySelector('[data-staff]');
    if (staff) {
      staff.onclick = function () {
        var person = body.querySelector('[data-person]');
        var target = person && person.value.trim();
        if (target && /[\r\n]/.test(target)) { return; }
        if (!this.hasAttribute('data-confirm')) { this.setAttribute('data-confirm', 'yes'); this.textContent = 'Press again to repair'; if (person) { person.readOnly = true; } return; }
        if (!net('/repairgear' + (target ? ' for ' + target : ''))) { return; }
        net('/repair');
      };
    }
  }

  function onMend() {
    var row = ((data && data.rows) || [])[Number(this.getAttribute('data-n'))];
    if (!row) { return; }
    var encoded;
    try { encoded = encodeURIComponent(row.name); } catch (e) { encoded = ''; }
    // Keep the entire ASCII request below the transport's command limit.
    if (!encoded || encoded.length > 8000) {
      this.textContent = 'Cannot send this name';
      return;
    }
    this.disabled = true;
    if (!net('/repair mend-name-v1 ' + row.base + ' ' + row.cond + ' ' + encoded)) { this.disabled = false; }
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    // A chest's day turned while the panel is up: ask what is in it now.
    stop = K.live(root, function () { net('/repair'); });
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    confirmAll = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodRepair = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      data = d || null;
      if (data && data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
