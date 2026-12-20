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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /*
    THE LOOK IS THE NOTICE BOARD'S, which is the party panel's. Every colour
    below is one that panel already uses. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:900px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(18,15,12,.98);border-radius:10px;border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22);display:flex;align-items:baseline;gap:14px}',
    '#' + ID + ' h2 .sub{font-size:14px;color:rgba(217,207,180,.7);font-style:italic}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;font-size:16px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center;justify-content:flex-end}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:10px;padding:10px 12px;flex-wrap:wrap;',
    '  border:1px solid rgba(198,170,109,.30);background:rgba(0,0,0,.20);margin-bottom:8px}',
    '#' + ID + ' .row .nm{flex:1;min-width:160px;font-size:16px;line-height:1.35}',
    '#' + ID + ' .row .why{color:rgba(217,207,180,.7);font-style:italic;font-size:14px}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px}',
    '#' + ID + ' .toolbar input{flex:1;min-width:110px;padding:8px;background:#201b16;color:#eee0c3;border:1px solid #63533a;font:inherit}',
    '#' + ID + ' button.selected{background:#473622;color:#f5d795;border-color:#d1a85e}',
    '#' + ID + ' table{width:100%;border-collapse:collapse;line-height:1.35}',
    '#' + ID + ' th{text-align:left;color:#baa47f;font-weight:normal;font-size:13px;white-space:nowrap}',
    '#' + ID + ' td,' + '#' + ID + ' th{padding:10px 7px;border-bottom:1px solid rgba(198,170,109,.20);vertical-align:middle}',
    '#' + ID + ' .meter{display:inline-block;width:68px;height:7px;border-radius:6px;background:#40362b;margin-right:6px;vertical-align:middle;overflow:hidden}',
    '#' + ID + ' .meter i{display:block;height:100%;background:#d7ad6b;border-radius:6px}',
    '#' + ID + ' .meter i.low{background:#c67f62}',
    '#' + ID + ' .meter i.high{background:#98b582}',
    '#' + ID + ' .tag{display:inline-block;background:#443524;color:#e1c69b;border-radius:4px;padding:1px 5px;font-size:12px}',
    '#' + ID + ' .danger{color:#e9a27a;background:#512f25}',
    '#' + ID + ' .utility{margin-top:16px;padding:13px;border:1px solid #55462f;border-radius:7px}',
    '#' + ID + ' .utility input{padding:8px;background:#201b16;color:#eee0c3;border:1px solid #63533a;font:inherit;margin:0 6px}',
    '#' + ID + ' .none{color:rgba(217,207,180,.7);font-style:italic;padding:6px 2px}',
    '#' + ID + ' .note{color:rgba(217,207,180,.7);font-size:12.5px;line-height:1.5;margin-top:8px}',
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2>Repair</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); }
    });
    var foot = root.querySelector('.foot button');
    if (foot) { foot.onclick = function () { close(); }; }
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  /** Why a row has no button, in the words a person reads. */
  function why(row, kitsByKind) {
    var kit = kitsByKind[row.kind] || {};
    if (row.cond >= row.to) { return 'A repair by you would not raise it.'; }
    // Not your trade, or not its bench (#4578): the server says where it is mended.
    if (row.where) { return row.where; }
    if (!kit.made) { return 'No ' + row.kit + ' has been made in the world yet.'; }
    return 'You carry no ' + row.kit + '. ' + (/^[aeiou]/i.test(row.maker) ? 'An ' : 'A ') +
      row.maker + ' makes them.';
  }

  function draw() {
    if (!root) { return; }
    var title = root.querySelector('h2');
    var body = root.querySelector('.body');
    var kits = (data && data.kits) || [];
    var rows = (data && data.rows) || [];
    var kitsByKind = {};
    var carried = [];
    for (var k = 0; k < kits.length; k++) {
      kitsByKind[kits[k].kind] = kits[k];
      if (kits[k].count > 0) { carried.push(plural(kits[k].count, kits[k].name)); }
    }
    title.innerHTML = 'Repair <span class="sub">' +
      esc(carried.length ? carried.join(', ') : 'no repair kit carried') + '</span>';
    var out = '<div class="toolbar">';
    var choices = [['all','All'], ['weapon','Weapons'], ['armour','Armour'], ['clothing','Clothing']];
    choices.forEach(function (choice) {
      out += '<button data-category="' + choice[0] + '" class="' + (category === choice[0] ? 'selected' : '') + '">' + choice[1] + '</button>';
    });
    out += '<input type="search" aria-label="Find a piece" placeholder="Find a piece" value="' + esc(search) + '">' +
      '<button class="go" data-all ' + (rows.some(function (r) { return r.can; }) ? '' : 'disabled') + '>' +
      (confirmAll ? 'Confirm mend all' : 'Mend all I can') + '</button></div>';
    if (data && data.note) { out += '<div class="none">' + esc(data.note) + '</div>'; }
    out += '<table><thead><tr><th>Piece</th><th>Condition</th><th>Does</th><th>Kit</th><th>After</th><th>Mended by</th></tr></thead><tbody>';
    var visible = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (category !== 'all' && row.kind !== category) { continue; }
      if (search && String(row.name).toLowerCase().indexOf(search.toLowerCase()) < 0) { continue; }
      visible++;
      var condition = Number(row.cond);
      var label = esc(row.name) + (row.count > 1 ? ' × ' + esc(row.count) : '') + (row.worn ? ' <span class="tag">Worn</span>' : '');
      if (condition === 0) { label += ' <span class="tag danger">' + Math.round(((data && data.breakChance) || .10) * 100) + '% to break a hit</span>'; }
      var effect = condition >= 120 ? 105 : condition >= 100 ? 100 : 75 + condition / 4;
      if (/\(Masterwork\)/.test(row.name)) { effect *= 1.1; }
      if (/\(Crude\)/.test(row.name)) { effect *= .9; }
      effect = Math.round(effect * 100) / 100;
      out += '<tr><td>' + label + '</td><td><span class="meter"><i class="' + (condition < 50 ? 'low' : condition > 100 ? 'high' : '') + '" style="width:' + Math.min(100, Math.max(0, condition / 1.2)) + '%"></i></span>' + esc(row.cond) + '%</td>' +
        '<td>' + (row.kind === 'clothing' ? '—' : (row.kind === 'weapon' ? 'Damage ' : 'Armour ') + effect + '%') + '</td><td>' + esc(row.kit) + '</td><td>' + (row.can ? esc(row.to) + '%' : '—') + '</td><td>' +
        (row.can ? '<button class="go" data-n="' + i + '">Mend</button>' : '<span class="why">' + esc(why(row, kitsByKind)) + '</span>') + '</td></tr>';
    }
    if (!visible) { out += '<tr><td colspan="6" class="none">No pieces to show.</td></tr>'; }
    out += '</tbody></table><div class="note">One kit mends one piece. ' + esc((data && data.benches || []).join(', ')) + '</div>';
    if (data && (data.staffSelf || data.staffOther)) {
      out += '<div class="utility"><b>Staff repair</b> ' + (data.staffOther ? '<input data-person placeholder="Person by name or #ID" aria-label="Person by name or ID">' : '') +
        '<button data-staff>Repair gear for testing</button></div>';
    }
    if (window.thornswoodDialog) window.thornswoodDialog.patch(body, out, 'repair:'+category);
    else body.innerHTML = out;
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onMend; }
    Array.prototype.forEach.call(body.querySelectorAll('[data-category]'), function (button) {
      button.onclick = function () { category = button.getAttribute('data-category'); confirmAll = false; draw(); };
    });
    var input = body.querySelector('input[type="search"]');
    if (input) input.oninput = function () { search = this.value; draw(); var next = body.querySelector('input[type="search"]'); if (next) next.focus(); };
    var all = body.querySelector('[data-all]');
    if (all) all.onclick = function () {
      if (!confirmAll) { confirmAll = true; draw(); return; }
      confirmAll = false;
      this.disabled = true;
      if (!net('/repair mend-all')) { draw(); }
    };
    var staff = body.querySelector('[data-staff]');
    if (staff) {
      staff.onclick = function () {
        var person = body.querySelector('[data-person]');
        var target = person && person.value.trim();
        if (target && /[\r\n]/.test(target)) { return; }
        if (!this.hasAttribute('data-confirm')) { this.setAttribute('data-confirm', 'yes'); this.textContent = 'Confirm repair'; if (person) person.readOnly = true; return; }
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
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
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
