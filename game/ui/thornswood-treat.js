'use strict';
/*
  The treatment panel (#1383). Opened two ways: from the inventory, where a
  key shows while you have a wound somebody could tend, and from the look
  prompt, where the same row shows on somebody else who has one. Either key
  asks the server, which answers with what is on this page.

  THE CONTRACT with thornswood-front.js and the server, the shape the repair
  panel uses:

    window.thornswoodTreat = { open, close, isOpen, setData }
    page -> plugin  'treat:ready' | 'treat:opened' | 'treat:closed'
    page -> server  '/treat <me or their form id> <up|giveup|cloth|bandage|
                    splint|poultice|remedy|set>', through
                    window.thornswoodNet.say, the one line a button sends

  SOMEBODY DOWN (#7705). The server opens your own panel when you go down,
  with Give up on it and down.left, the time until the wake, which this
  page counts down. Help them up is on somebody else's panel while they are
  down. A view with close set shuts the panel: the down it was opened for is
  over. While staff hold the clock to ask what happens (#6409), down.held is
  set, with heldBy, and the line says so instead of counting.

  The server owns the wounds, the pack and every rule (docs/systems/injury.md,
  plan() in the injury and disease block of game/gamemode.js). This page only
  draws the rows it worked out and sends one back. Nobody is told to type that
  line: no chat commands for what people do (Patrick, 4 October). setData with
  open set opens the panel; every later one redraws it.
*/
(function () {
  if (window.thornswoodTreat) { return; }

  var ID = 'ts-treat';
  var data = null;
  var shown = false;
  var root = null;
  // When the wake comes, by this page's clock, while the panel shows somebody down.
  var downUntil = 0;
  var downTimer = 0;
  // Staff hold the clock (#6409): who holds it, and the line does not count.
  var downHeld = null;
  var giveUpArmed = false, confirmAction = "";

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'treat:' + what); }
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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /*
    THE LOOK IS THE REPAIR PANEL'S, which is the notice board's. Every colour
    below is one those panels already use. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Segoe UI",Tahoma,sans-serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:820px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  border-radius:10px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-family:Georgia,serif;font-size:20px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22);display:flex;align-items:baseline;gap:14px}',
    '#' + ID + ' h2 .sub{font-size:14px;color:rgba(217,207,180,.7);font-style:italic}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;font-size:14px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center;justify-content:flex-end}',
    '#' + ID + ' .wounds{margin-bottom:12px;line-height:1.5;color:#e0a98f}',
    '#' + ID + ' .down{margin-bottom:12px;line-height:1.45;color:#f6e9c8;font-size:18px}',
    '#' + ID + ' .said{margin-bottom:12px;line-height:1.45;color:#f6e9c8}',
    '#' + ID + ' .row{display:flex;align-items:center;gap:10px;padding:10px 12px;flex-wrap:wrap;',
    '  border:1px solid rgba(198,170,109,.30);background:rgba(0,0,0,.20);margin-bottom:8px}',
    '#' + ID + ' .row .nm{flex:1;min-width:160px;font-size:14px;line-height:1.35}',
    '#' + ID + ' .row .why{color:rgba(217,207,180,.7);font-style:italic;font-size:14px}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;border-radius:5px;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .none{color:rgba(217,207,180,.7);font-style:italic;padding:6px 2px}',
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}',
    '#' + ID + ' table{border-collapse:collapse;width:100%;margin-bottom:16px}',
    '#' + ID + ' td,#' + ID + ' th{text-align:left;padding:8px;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' th{color:#c7b89a;font-size:12px}',
    '#' + ID + ' h3{margin:12px 0 8px;font:15px Georgia,serif;color:#e9d19b}',
    '#' + ID + ' .u3 td:first-child{box-shadow:inset 4px 0 #d0553a}',
    '#' + ID + ' .u2 td:first-child{box-shadow:inset 4px 0 #d9a441}',
    '#' + ID + ' .u1 td:first-child{box-shadow:inset 4px 0 #7fa86a}',
    '#' + ID + ' .go:focus-visible{outline:2px solid #f6e9c8;outline-offset:2px}',
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2>Wounds</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); }
    });
    var foot = root.querySelector('.foot button');
    if (foot) { foot.onclick = function () { close(); }; }
  }

  // What a row's button says: what doing it is called.
  var VERB = { up: 'Help up', giveup: 'Give up', cloth: 'Tear cloth', bandage: 'Bandage', splint: 'Splint',
               poultice: 'Apply', remedy: 'Give', set: 'Set' };

  function clockOf(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(secs / 60), r = secs % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* The down line, drawn again every second while it counts. */
  function drawDown() {
    if (!root) { return; }
    var el = root.querySelector('.down');
    if (!el) { return; }
    var who = data && data.who ? String(data.who) : '';
    if (downHeld) {
      var by = downHeld.by ? ' (' + downHeld.by + ')' : '';
      el.textContent = (who ? who + ' is down. ' : 'You are down. ') + 'Staff' + by + ' are holding the clock at ' +
        clockOf(downHeld.left) + ' while they ask what happens.';
      return;
    }
    var left = clockOf(downUntil - Date.now());
    el.textContent = who ? (who + ' is down. ' + left + ' until they wake at the temple.')
                         : ('You are down. ' + left + ' until you wake at the temple.');
  }

  function countDown(down) {
    if (downTimer) { clearInterval(downTimer); downTimer = 0; }
    downHeld = (down && down.held) ? { left: Number(down.left) || 0, by: String(down.heldBy || '') } : null;
    downUntil = (down && Number(down.left) >= 0) ? Date.now() + Number(down.left) : 0;
    if (downUntil && !downHeld) { downTimer = setInterval(drawDown, 1000); }
  }

  function draw() {
    if (!root) { return; }
    var title = root.querySelector('h2');
    var body = root.querySelector('.body');
    var rows = (data && data.rows) || [];
    var who = data && data.who ? String(data.who) : '';
    title.innerHTML = (who ? esc(who) + '\'s wounds' : 'Your wounds') +
      ' <span class="sub">' + esc(who ? 'Looking at · within reach' : 'from your pack') + '</span>';
    var out = '';
    if (downUntil) { out += '<div class="down"></div>'; }
    if (data && data.note) { out += '<div class="said">' + esc(data.note) + '</div>'; }
    var lines = (data && data.lines) || [];
    if (data && Array.isArray(data.wounds)) {
      out += '<h3>Wounds</h3><table><thead><tr><th>Wound</th><th>Where</th><th>State</th></tr></thead><tbody>';
      for(var j=0;j<data.wounds.length;j++){var w=data.wounds[j];out+='<tr class="u'+Number(w.urgency)+'"><td>'+esc(w.kind)+'</td><td>'+esc(w.where||'')+'</td><td>'+esc(w.state)+'</td></tr>';}
      if(!data.wounds.length)out+='<tr><td colspan="3">None visible</td></tr>';
      out+='</tbody></table><h3>Illness</h3><table><thead><tr><th>Disease</th><th>Stage</th></tr></thead><tbody>';
      (data.illnesses||[]).forEach(function(d){out+='<tr><td>'+esc(d.name)+'</td><td>'+esc(d.stage)+'</td></tr>';});
      if(!(data.illnesses||[]).length)out+='<tr><td colspan="2">None visible</td></tr>';
      out+='</tbody></table>';
      var other=lines.filter(function(line){return /Crooked|Missing/.test(line);});
      if(other.length)out+='<div class="wounds">'+other.map(esc).join('<br>')+'</div>';
    } else out += lines.length ? '<div class="wounds">' + lines.map(esc).join('<br>') + '</div>' : '<div class="none">Nothing that shows.</div>';
    if(rows.length)out+='<h3>Treat</h3>';
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var count = Number(row.count);
      var label = esc(row.name) + (count >= 0 ? ' <b>' + esc(count) + '</b>' : '');
      out += '<div class="row"><span class="nm">' + label +
        (row.can ? '' : '<br><span class="why">' + esc(row.why) + '</span>') + '</span>';
      if (row.can) {
        out += '<button class="go" data-n="' + i + '">' + esc(row.id==='giveup'&&giveUpArmed?'Confirm give up':row.id===confirmAction?'Confirm '+(VERB[row.id]||'treatment'):VERB[row.id]||'Do it') + '</button>';
      }
      out += '</div>';
    }
    body.innerHTML = out;
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onDo; }
    drawDown();
  }

  function onDo() {
    var row = ((data && data.rows) || [])[Number(this.getAttribute('data-n'))];
    if (!row || !data) { return; }
    if(row.id==='giveup'&&!giveUpArmed){giveUpArmed=true;draw();return;}
    if(row.id==='set'&&confirmAction!=='set'){confirmAction='set';draw();return;}
    giveUpArmed=false;confirmAction='';
    this.disabled = true;
    net('/treat ' + (data.target || 'me') + ' ' + row.id);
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
    countDown(null);
    giveUpArmed=false;confirmAction="";
    if (!shown) { return; }
    shown = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodTreat = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      if (d && d.close) { close(); return; }
      if(!data||!d||data.target!==d.target||!d.down)giveUpArmed=false;
      confirmAction="";data = d || null;
      if (data && data.open) { countDown(data.down); open(); return; }
      if (shown) { countDown(data && data.down); draw(); }
    }
  };

  tell('ready');
})();
