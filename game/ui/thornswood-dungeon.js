'use strict';
/*
  The door into a dungeon asks first (#8088). E on a door into a cave, a
  dungeon or a sewer that has a dungeon tier does not open it: the server
  sends this panel instead, naming the place, its tier, what that tier means
  for its enemies and chests, and how many people are inside now. Enter
  goes in; Turn back, or Escape, leaves the door shut. A door that offers a
  pick of tiers (#8101, and a built dungeon's own) shows a button for each,
  and the words are the picked tier's.

  THE CONTRACT with thornswood-front.js and the server, the shape the ride
  and drop box panels use:

    window.thornswoodDungeon = { open, close, isOpen, setData }
    page -> plugin  'dungeon:ready' | 'dungeon:opened' | 'dungeon:closed'
    page -> server  '/dungeon tier <n>', '/dungeon ready', '/dungeon refresh',
                    '/dungeon enter' and '/dungeon back', through
                    window.thornswoodNet.say; nobody is told to type them
                    (Patrick, 4 Oct: no chat commands for what people do).

  The server owns which doors ask and what is inside. This page draws the
  view the dungeon entry block sends (view, in game/gamemode/dungeon-entry.ts)
  and sends one of two lines back. setData with open draws it; open false
  closes it.
*/
(function () {
  if (window.thornswoodDungeon) { return; }

  var ID = 'ts-dungeon';
  var data = null;
  var shown = false;
  var root = null;
  var sent = false;
  var refreshTimer = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'dungeon:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) { /* the line is not sent; false says so and the server's view never comes */ }
    return false;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /*
    THE LOOK IS THE RIDE PANEL'S, which is the notice board's. Every colour
    below is one those panels already use. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:760px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:#17140f;border-radius:9px;border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22);display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}',
    '#' + ID + ' h2 .sub{font-size:14px;color:rgba(217,207,180,.7);font-style:italic}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;display:block;font-size:16px;line-height:1.45}',
    '#' + ID + ' .tier{display:flex;align-items:center;gap:12px;margin-bottom:14px}',
    '#' + ID + ' .tiers{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}',
    '#' + ID + ' .tiers button{display:grid;gap:6px;text-align:left;letter-spacing:0;text-transform:none;min-width:120px}',
    '#' + ID + ' .tiers button[aria-pressed=true]{border-color:#e9d19b;background:rgba(198,170,109,.22)}',
    '#' + ID + ' .tier b{font-weight:normal;font-size:20px;color:#e9d19b;letter-spacing:.08em;text-transform:uppercase}',
    '#' + ID + ' .pips{display:flex;gap:6px}',
    '#' + ID + ' .pip{width:14px;height:14px;border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25)}',
    '#' + ID + ' .pip.on{background:#c6aa6d;border-color:#e9d19b}',
    '#' + ID + ' p{margin:0 0 10px}',
    '#' + ID + ' .here{color:#f6e9c8;padding:8px 12px;margin-top:6px;',
    '  border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;',
    '  border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center;justify-content:flex-end}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' button:disabled{opacity:.45}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2>Dungeon</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="back">Turn back</button>' +
      '<button class="go" data-do="enter">Enter</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { back(); }
    });
    root.querySelector('[data-do="back"]').onclick = back;
    root.querySelector('[data-do="enter"]').onclick = enter;
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    var title = root.querySelector('h2');
    // A Legend says it is sealed, for its factions, or cleared (#8112, #8110).
    title.innerHTML = esc(d.name || 'Dungeon') + ' <span class="sub">' + esc(d.status || 'This place is active') + '</span>';
    var pips = '';
    for (var i = 1; i <= (Number(d.of) || 5); i++) {
      pips += '<span class="pip' + (i <= Number(d.tier) ? ' on' : '') + '"></span>';
    }
    var out = '';
    if (d.note) { out += '<div class="said">' + esc(d.note) + '</div>'; }
    if(Array.isArray(d.offered)&&d.offered.length>1){
      out+='<div class="tiers">'+d.offered.map(function(choice){
        var marks='';for(var k=1;k<=5;k++)marks+='<span class="pip'+(k<=choice.tier?' on':'')+'"></span>';
        return '<button data-tier="'+esc(choice.tier)+'" aria-pressed="'+(d.tier===choice.tier)+'"'+(choice.locked?' disabled':'')+'><b>Tier '+esc(choice.tier)+'</b><span class="pips">'+marks+'</span>'+(choice.locked?'<span>'+esc(choice.reason || 'Locked')+'</span>':'')+'</button>';
      }).join('')+'</div>';
    } else out += '<div class="tier"><b>' + esc(d.tierWord || ('Tier ' + d.tier)) + '</b>' +
      '<span class="pips" aria-label="' + esc((d.tierWord || ('Tier ' + d.tier)) + ' of ' + (d.of || 5)) + '">' + pips + '</span></div>';
    if (d.foes) { out += '<p>' + esc(d.foes) + '</p>'; }
    if (d.enemies) { out += '<p>' + esc(d.enemies) + '</p>'; }
    if (d.chests) { out += '<p>' + esc(d.chests) + '</p>'; }
    if (d.group) { out += '<p>' + esc(d.group) + '</p>'; }
    if (d.inside) { out += '<div class="here">' + esc(d.inside) + '</div>'; }
    if (Number.isInteger(d.runsLeft)) { out += '<p>Tier 1 runs: '+ Array.from({length:3},(_,i)=>'<span class="pip'+(i<d.runsLeft?' on':'')+'" style="display:inline-block;margin-right:4px"></span>').join('')+' '+esc(d.runsLeft)+' of 3 left</p>'; }
    // The party's leader picks the tier and takes the ready party in; the others press Ready (#8998).
    if (d.partyCount > 0) { out += '<div class="here">Party ready: '+esc(d.readyCount)+' of '+esc(d.partyCount)+'</div>'; }
    if (d.canReady) { out += '<button data-action="ready">'+(d.ready?'Not ready':'Ready')+'</button>'; }

    put(root.querySelector('.body'), out, (d.name || '') + ':' + (d.at || ''));
    var buttons = root.querySelectorAll('.foot button');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = false; }
    root.querySelector('[data-do="enter"]').disabled = d.canEnter === false;
    Array.prototype.forEach.call(root.querySelectorAll('[data-tier]'),function(button){button.onclick=function(){net('/dungeon tier '+button.getAttribute('data-tier'));};});
    Array.prototype.forEach.call(root.querySelectorAll('[data-action]'), function (button) {
      button.onclick = function () { net('/dungeon '+button.getAttribute('data-action')); };
    });
  }

  // One press, one answer: the server's view (open false) closes the panel.
  function enter() {
    if (!shown || sent) { return; }
    sent = true;
    var buttons = root.querySelectorAll('.foot button');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = true; }
    net('/dungeon enter');
  }

  function back() {
    if (!shown) { return; }
    if (!sent) { sent = true; net('/dungeon back'); }
    close();
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    sent = false;
    root.className = 'on';
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
    if (typeof setInterval === 'function') refreshTimer = setInterval(function () { if (shown && !sent && data && data.partyCount > 0) net('/dungeon refresh'); }, 1500);
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { back(); }
  });

  window.thornswoodDungeon = {
    open: function () { if (data && data.open) { open(); } },
    close: back,
    isOpen: function () { return shown; },
    setData: function (d) {
      data = d || null;
      if (!data || !data.open) { close(); return; }
      if (shown) { sent = false; draw(); return; }
      open();
    }
  };

  tell('ready');
})();
