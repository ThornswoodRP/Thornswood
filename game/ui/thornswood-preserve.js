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
  var tab = "raw", refreshTimer = null, viewedAt = 0, allArmed = false;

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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /*
    THE LOOK IS THE REPAIR PANEL'S, which is the notice board's. Every colour
    below is one that panel already uses. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Segoe UI",Tahoma,sans-serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:780px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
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
    '#' + ID + ' .row{display:flex;align-items:center;gap:10px;padding:10px 12px;flex-wrap:wrap;',
    '  border:1px solid rgba(198,170,109,.30);background:rgba(0,0,0,.20);margin-bottom:8px}',
    '#' + ID + ' .row .nm{flex:1;min-width:160px;font-size:14px;line-height:1.35}',
    '#' + ID + ' .row .why{color:rgba(217,207,180,.7);font-style:italic;font-size:14px}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;border-radius:5px;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .none{color:rgba(217,207,180,.7);font-style:italic;padding:6px 2px}',
    '#' + ID + ' .note{color:rgba(217,207,180,.7);font-size:12.5px;line-height:1.5;margin-top:8px}',
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}',
    '#' + ID + ' .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}',
    '#' + ID + ' .tile{background:rgba(0,0,0,.22);border:1px solid rgba(198,170,109,.22);border-radius:8px;padding:10px 12px;display:grid;gap:4px}',
    '#' + ID + ' .tile b{font-size:20px;color:#f6e9c8}',
    '#' + ID + ' .tile small{font-size:12.5px}',
    '#' + ID + ' .tabs{display:flex;gap:6px;margin-bottom:12px;align-items:center}',
    '#' + ID + ' .tabs button[aria-pressed=true]{background:#c6aa6d;color:#1b1205}',
    '#' + ID + ' input{width:58px;background:#17140f;color:#f6e9c8;border:1px solid #8c7951;padding:6px;border-radius:4px}',
    '#' + ID + ' .spoiled{color:#e0a98f}',
    '#' + ID + ' .progress{height:8px;flex:1;min-width:80px;background:#43372a;border-radius:6px;overflow:hidden}',
    '#' + ID + ' .progress i{display:block;height:100%;background:#c6aa6d}',
    '#' + ID + ' [hidden]{display:none!important}',
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><h2>Preserve food</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Close</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); }
    });
    var foot = root.querySelector('.foot button');
    if (foot) { foot.onclick = function () { close(); }; }
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function draw() {
    if (!root) { return; }
    var title = root.querySelector('h2');
    var body = root.querySelector('.body');
    var d = data || {};
    var rows = d.rows || [];
    var per = Number(d.perWood) || 5;
    title.textContent = 'Preserve food';
    var saltCount = Math.min(Number(d.salt) || 0, rows.reduce(function(n,row){return n+Number(row.count);},0));
    var out = '<div class="tiles"><div class="tile">Salt Piles<b>'+esc(d.salt||0)+'</b><small>Cook traders and general goods</small></div>' +
        '<div class="tile">Firewood<b>'+esc(d.wood||0)+'</b><small>Smokes '+esc((d.wood||0)*per)+' pieces</small></div>' +
        '<div class="tile">'+(d.pot?'Cooking pot':'Fire')+'<b>'+esc(d.fire?(d.pot?'Hot':'Lit'):(d.pot?'Cold':'None'))+'</b></div></div>';
    out += '<div class="tabs">'+['raw','smoking','kept'].map(function (name) { return '<button data-tab="'+name+'" aria-pressed="'+(tab===name)+'">'+({raw:'Raw',smoking:'Smoking',kept:'Preserved'}[name])+'</button>'; }).join('')+'<span style="flex:1"></span>'+(d.may&&d.salt>0&&rows.length?'<button data-salt-all="true">'+(allArmed?'Confirm '+saltCount+' pieces · '+saltCount+' Salt Piles':'Salt all')+'</button>':'')+'</div>';
    out += '<div data-row-key="raw-view"'+(tab==='raw'?'':' hidden')+'>';
    if (d.note) { out += '<div class="none">' + esc(d.note) + '</div>'; }
    if (!d.may && !d.note) {
      out += '<div class="none">Salting and smoking food is a cook\'s work. A Hearthcook or a ' +
        'Confectioner can preserve it for you.</div>';
    }
    if (d.may && !rows.length && !d.note) {
      out += '<div class="none">You carry no raw food that spoils.</div>';
    }
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var key = esc(JSON.stringify([row.base,row.left,row.name]));
      var label = esc(row.name) + (row.count > 1 ? ' (' + esc(row.count) + ')' : '') +
        ' <b data-food-left="'+Number(row.leftMs == null ? row.left*86400000 : row.leftMs)+'">' + esc(plural(Number(row.left) || 0, 'day', 'days')) + ' left</b>';
      var whys = [];
      if (!(d.salt > 0)) { whys.push('Salting takes a Salt Pile a piece.'); }
      if (!d.fire) { whys.push('Smoking takes a lit fire.'); }
      else if (!(d.wood > 0)) { whys.push('Smoking takes one Firewood for every ' + per + ' pieces.'); }
      out += '<div class="row" data-row-key="'+key+'"><span class="nm">' + label +
        (whys.length ? '<br><span class="why">' + esc(whys.join(' ')) + '</span>' : '') + '</span>';
      if (d.may && (d.salt>0 || d.fire&&d.wood>0)) out += '<input data-focus-key="count" data-count="'+i+'" type="number" min="1" max="'+Number(row.count)+'" value="'+Number(row.count)+'" aria-label="How many '+esc(row.name)+'">';
      if (d.may && d.salt > 0) {
        out += '<button class="go" data-focus-key="salt" data-do="salt" data-n="' + i + '">Salt</button>';
      }
      if (d.may && d.fire && d.wood > 0) {
        out += '<button class="go" data-focus-key="smoke" data-do="smoke" data-n="' + i + '">Smoke</button>';
      }
      out += '</div>';
    }
    (d.spoiled || []).forEach(function (row) { out += '<div class="row spoiled"><span class="nm">'+esc(row.name)+'</span>'+esc(row.count)+' · Spoiled</div>'; });
    out += '</div><div data-row-key="smoking-view"'+(tab==='smoking'?'':' hidden')+'>';
    (d.smoking || []).forEach(function (row) { out+='<div class="row"><span class="nm">'+esc(row.count)+' '+esc(row.name)+'</span><span class="progress"><i></i></span><span data-left="'+Number(row.left)+'" data-total="'+Number(row.total)+'"></span></div>'; });
    if (!(d.smoking||[]).length) out+='<div class="none">Nothing smoking.</div>';
    out+='</div><div data-row-key="kept-view"'+(tab==='kept'?'':' hidden')+'>';
    (d.kept || []).forEach(function (row) { out+='<div class="row"><span class="nm">'+esc(row.name)+'</span>'+esc(row.count)+' · '+esc(row.how)+'</div>'; });
    if (!(d.kept||[]).length) out+='<div class="none">No preserved food.</div>';
    out+='</div>';
    if (window.thornswoodDialog) window.thornswoodDialog.patch(body,out,'preserving');
    else body.innerHTML = out;
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) buttons[b].onclick = onPreserve;
    var tabs = body.querySelectorAll('[data-tab]');
    for (var t=0;t<tabs.length;t++) tabs[t].onclick=function () { tab=this.getAttribute('data-tab');allArmed=false;draw(); };
    var all=body.querySelector('[data-salt-all]');
    if(all) all.onclick=function () { if(!allArmed){allArmed=true;draw();return;}allArmed=false;net('/preserve salt-all'); };
    tick();
  }

  function tick() {
    if (!root) return;
    var expired=false;
    var food=root.querySelectorAll('[data-food-left]');
    for(var f=0;f<food.length;f++) {
      var ms=Math.max(0,Number(food[f].getAttribute('data-food-left'))-(Date.now()-viewedAt));
      var seconds=Math.ceil(ms/1000);
      food[f].textContent=Math.floor(seconds/86400)+'d '+Math.floor(seconds%86400/3600)+'h '+Math.floor(seconds%3600/60)+'m '+String(seconds%60).padStart(2,'0')+'s left';
      if(ms<=0) {
        expired=true;
        var row=food[f].closest('.row');
        if(row) Array.prototype.forEach.call(row.querySelectorAll('button'),function(button){button.disabled=true;});
      }
    }
    var rows=root.querySelectorAll('[data-left]');
    for (var i=0;i<rows.length;i++) {
      var left=Math.max(0,Number(rows[i].getAttribute('data-left'))-(Date.now()-viewedAt));
      var total=Number(rows[i].getAttribute('data-total'))||1;
      var secs=Math.ceil(left/1000);rows[i].textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
      if(rows[i].previousElementSibling){var bar=rows[i].previousElementSibling.firstElementChild;if(bar)bar.style.width=Math.min(100,Math.max(0,100*(1-left/total)))+'%';}
      if(left<=0)expired=true;
    }
    if(expired&&shown&&refreshTimer&&Date.now()>=refreshTimer.next) {
      // A lost or refused response can be retried, but never every frame.
      refreshTimer.next=Date.now()+5000;
      net('/preserve refresh');
    }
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
    if(typeof setInterval==='function')refreshTimer={id:setInterval(tick,1000),next:0};
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'),root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if(refreshTimer){clearInterval(refreshTimer.id);refreshTimer=null;}allArmed=false;tab='raw';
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
      data = d || null; viewedAt=Date.now(); allArmed=false;
      if (data && data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
