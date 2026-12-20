'use strict';
/*
  A carriage or ferry driver's stops and fares (#1635). Opened by pressing E
  on the driver: the front plugin tells the server which driver it was, and
  the server answers with what is on this page.

  THE CONTRACT with thornswood-front.js and the server, the shape the board,
  the merchant and the repair panels use:

    window.thornswoodRide = { open, close, isOpen, setData }
    page -> plugin  'ride:ready' | 'ride:wants' | 'ride:opened' | 'ride:closed'
    page -> server  '/ride <stop>', through window.thornswoodNet.say, the one
                    line a Ride button sends

  The server owns the route list, the fares, the pack and the ledger. This
  page only draws the stops the carriages block worked out (panelView in
  game/gamemode.js) and sends one back. Nobody is told to type that line:
  no chat commands for what people do (Patrick, 4 October).

  setData with open set asks the plugin for the panel ('ride:wants') rather
  than opening it. A server-confirmed driver ID lets the plugin resolve the
  correct local reference and close the obsolete conversation. The plugin opens it, and
  closes it when you walk away from the driver. A later setData redraws what
  is open: a refusal comes back as the same view with the server's line in
  it, and the panel stays. open false closes it.
*/
(function () {
  if (window.thornswoodRide) { return; }

  var ID = 'ts-ride';
  var data = null;
  var shown = false;
  var root = null, voyageHud = null, voyageClock = 0, departClock = 0;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'ride:' + what); }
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
    THE LOOK IS THE NOTICE BOARD'S, which is the party panel's. Every colour
    below is one that panel already uses. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#ts-ride-voyage{position:fixed;right:35px;bottom:130px;width:260px;padding:10px;color:#f6e9c8;background:#17120d;border:1px solid #c6aa6d;z-index:2147482000;font:16px Georgia,serif;pointer-events:none}',
    '#ts-ride-voyage i{display:block;height:4px;background:#e9d19b;margin-top:7px}',
    '#' + ID + ' .panel{width:560px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);',
    '  display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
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
    '#' + ID + ' h3{font-size:14px;color:#c6aa6d;letter-spacing:.08em;margin:14px 0 7px}',
    '#' + ID + ' input[type=number]{max-width:68px;padding:6px;color:#f6e9c8;background:#18130e;border:1px solid #b29a65;font:15px Georgia,serif}',
    '#' + ID + ' .row .fare{color:#e9d19b;white-space:nowrap}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:6px 12px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' button:disabled{opacity:.45}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;',
    '  border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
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
      '<div class="panel"><h2>Driver</h2><div class="body"></div>' +
      '<div class="foot"><button data-do="close">Step back</button></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      if (e.target === root) { close(); }
    });
    var foot = root.querySelector('.foot button');
    if (foot) { foot.onclick = function () { close(); }; }
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    var title = root.querySelector('h2');
    var body = root.querySelector('.body');
    var d = data || {};
    if (d.mode === 'staff' || d.mode === 'steward') { drawControl(title,body,d); return; }
    title.innerHTML = esc(d.driver || 'Driver') +
      ' <span class="sub">' + esc((d.what || '') + (d.from ? ' from ' + d.from : '')) + '</span>';
    var out = '';
    if (d.note) { out += '<div class="said">' + esc(d.note) + '</div>'; }
    if (d.leavesMs) out+='<div class="said" id="ts-ride-leaves">Leaves soon</div>';
    var stops = (d.stops || []).slice().sort(function(a,b) {
      return Number(b.key===d.last)-Number(a.key===d.last) || String(a.hold||'').localeCompare(String(b.hold||'')) || (a.hold ? a.name.localeCompare(b.name) : 0);
    });
    if (!stops.length) { out += '<div class="none">This driver goes nowhere from here.</div>'; }
    var group = '';
    for (var i = 0; i < stops.length; i++) {
      var stop = stops[i], label = stop.key && stop.key===d.last?'Your last stop':stop.hold || '';
      if (label !== group) { group=label; out += '<h3>'+esc(label)+'</h3>'; }
      out += '<div class="row" data-row-key="' + esc(stop.name) + '"><span class="nm">' + esc(stop.name) +
        (stop.driver ? '<br><small>'+esc(stop.driver)+'</small>' : '') + '</span>' +
        (stop.minutes ? '<span>'+esc(stop.minutes)+' min</span>' : '') +
        '<span class="fare">' + esc(stop.fare) + ' gold</span>' +
        '<button class="go" data-focus-key="' + esc(stop.name) + '" data-n="' + (d.stops || []).indexOf(stop) + '">' + (d.ferry?'Pay and sail':'Ride') + '</button></div>';
    }
    out += '<div class="note">The fare is shared by the departing and receiving courts; the remaining share is removed. ' +
      'If the gold is not in your pack, you do not move and nothing is taken.</div>';
    put(body, out, d.driver || '');
    if (departClock) { clearInterval(departClock); departClock=0; }
    if (d.leavesMs && typeof setInterval==='function') {
      var due=Date.now()+d.leavesMs, label=body.querySelector && body.querySelector('#ts-ride-leaves');
      function tick(){
        var seconds=Math.ceil(Math.max(0,due-Date.now())/1000);
        if(label) label.textContent='Leaves in '+Math.floor(seconds/60)+'m '+seconds%60+'s';
        if (!seconds) due+=120000;
      }
      departClock=setInterval(tick,1000);tick();
    }
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onRide; }
  }

  function drawControl(title,body,d) {
    title.textContent=d.title || 'Ride controls';
    var out=d.note?'<div class="said">'+esc(d.note)+'</div>':'';
    var values=d.rules;
    function num(v,name) { return '<input type="number" min="0" max="1000000" step="1" value="'+Number(v)+'" aria-label="'+esc(name)+'">'; }
    if (!values) { put(body,out,d.mode); return; }
    if (d.mode==='steward') {
      var rates=values.holds[d.hold] || [values.fares.within,values.fares.between];
      out+='<h3>Your hold</h3><div class="row">'+num(rates[0],'Same hold fare')+num(rates[1],'Another hold fare')+
        '<button data-control="fares">Save fares</button><button data-control="default">Use default</button></div>';
    } else {
      out+='<h3>Default fares and shares</h3><p class="note">Fare, removed %, leaving court %, receiving court %.</p>';
      var names={within:'Within hold',between:'Between holds',ferry:'Ferry',crossing:'Northern Maiden'};
      Object.keys(names).forEach(function(k){
        var share=values.shares[k] || [33,33,34];
        out+='<div class="row"><span class="nm">'+names[k]+'</span>'+num(values.fares[k],'Fare')+num(share[0],'Removed percent')+
          num(share[1],'Leaving court percent')+num(share[2],'Receiving court percent')+
          '<button data-control="fares" data-key="'+k+'">Save</button></div>';
      });
      out+='<h3>Hold fare overrides</h3>';
      var holds=d.holdNames || {};
      Object.keys(holds).forEach(function(k){
        var override=values.holds[k], rate=override || [values.fares.within,values.fares.between];
        out+='<div class="row"><span class="nm">'+esc(holds[k])+(override?'':' · Default')+'</span>'+
          num(rate[0],'Same hold fare')+num(rate[1],'Another hold fare')+
          '<button data-control="hold-fares" data-key="'+esc(k)+'">Save</button>'+
          (override?'<button data-control="hold-default" data-key="'+esc(k)+'">Use default</button>':'')+'</div>';
      });
      out+='<h3>Drivers</h3>';
      (d.drivers || []).forEach(function(driver){
        out+='<div class="row"><span class="nm">'+esc(driver.driver)+' · '+esc(driver.name)+'</span>'+
          '<span>'+ (driver.stopped?'Stopped by staff':'Running') +'</span><button data-control="'+(driver.stopped?'start':'stop')+
          '" data-key="'+esc(driver.key)+'">'+(driver.stopped?'Start':'Stop')+'</button></div>';
      });
    }
    put(body,out,d.mode);
    Array.prototype.forEach.call(body.querySelectorAll('button[data-control]'),function(b){
      b.onclick=function(){
        var op=b.getAttribute('data-control'), key=b.getAttribute('data-key') || '';
        var prefix='/ride '+d.mode+' '+(d.hold || 'all')+' '+op;
        var inputs=b.parentNode.querySelectorAll('input');
        var nums=Array.prototype.map.call(inputs,function(input){return input.value;});
        if (op==='stop' || op==='start') {
          if (b.getAttribute('data-confirm')!=='yes') { b.setAttribute('data-confirm','yes'); b.textContent='Confirm '+op; return; }
        }
        net(prefix+(key?' '+key:'')+(nums.length && (op==='fares' || op==='hold-fares')?' '+nums.join(' '):''));
      };
    });
  }

  function onRide() {
    var stop = ((data && data.stops) || [])[Number(this.getAttribute('data-n'))];
    if (!stop) { return; }
    // One press, one ride. The server's answer draws the panel again.
    var buttons = root.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = true; }
    net('/ride ' + stop.name);
  }

  function voyage(v) {
    if (voyageClock) { clearInterval(voyageClock); voyageClock=0; }
    if (!v) { if(voyageHud) voyageHud.style.display='none'; return; }
    build();
    if (!voyageHud) {
      voyageHud=document.createElement('div'); voyageHud.id='ts-ride-voyage'; document.body.appendChild(voyageHud);
    }
    var due=Date.now()+Number(v.dueMs), total=Math.max(1,Number(v.totalMs));
    function tick(){
      var left=Math.max(0,due-Date.now()), sec=Math.ceil(left/1000);
      voyageHud.style.display='';
      voyageHud.innerHTML=(v.kind==='carriage'?'Leaves for ':'At sea · ')+esc(v.to)+' · '+Math.floor(sec/60)+'m '+sec%60+'s<i style="width:'+Math.round(Math.max(0,1-Math.min(1,left/total))*100)+'%"></i>';
      if (!left) { clearInterval(voyageClock); voyageClock=0; }
    }
    voyageClock=setInterval(tick,1000); tick();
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
    if (departClock) { clearInterval(departClock);departClock=0; }
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodRide = {
    open: function () { if (data && data.open) { open(); } },
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      data = d || null;
      if (data && (data.voyage || data.voyageEnded)) voyage(data.voyage);
      if (!data || !data.open) { close(); return; }
      var showingControl = data.mode === 'staff' || data.mode === 'steward';
      if (shown) { draw(); return; }
      if(showingControl && window.thornswoodMenu && window.thornswoodMenu.isOpen()) window.thornswoodMenu.close();
      var driverId = Number(data.driverId);
      tell(showingControl ? 'wants-control' : Number.isInteger(driverId) && driverId > 0 && driverId <= 0xffffffff ? 'wants-driver ' + driverId : 'wants');
    }
  };

  tell('ready');
})();
