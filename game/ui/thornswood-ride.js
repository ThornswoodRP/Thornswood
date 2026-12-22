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

  With mode staff or steward it is the fares instead, opened from the Office
  page: a Steward's own hold beside the default, and for staff every default,
  every hold, and each driver with Stop, Start and Go to ('/to <stop>', the
  staff command that already takes a stop's name).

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
  var root = null, voyageHud = null, voyageClock = 0;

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

  var K = window.thornswoodKit, esc = K.esc;
  /* A carriage leaves every two minutes: once the count runs out it starts again. */
  var LEAVES_MS = 120000;
  var tab = 'all', armed = '', stop = null, leavesAt = 0;

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 760) + '\n' + [
    '#ts-ride-voyage{position:fixed;right:35px;bottom:130px;width:260px;padding:10px;color:#f6e9c8;background:#17120d;border:1px solid #c6aa6d;z-index:2147482000;font:16px Georgia,serif;pointer-events:none}',
    '#ts-ride-voyage i{display:block;height:4px;background:#e9d19b;margin-top:7px}',
    '#' + ID + ' .purse{font:18px/1.2 var(--head);color:var(--bright)}',
    '#' + ID + ' tr.grp td{font:14px/1.4 var(--head);color:var(--acc);padding-top:12px}',
    '#' + ID + ' .fare{font-weight:600;color:var(--acc);white-space:nowrap}'
  ].join('\n');

  function build() {
    if (root) { return; }
    root = K.mount(ID, 'Driver', CSS, close);
  }

  // In place, so the focused control outlasts the update (#4475).
  function put(host, html, subject) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }
  function part(name) { return root.querySelector('#' + ID + '-' + name); }
  function tabs(list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<button type="button" data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>';
    }).join('') + '</div>';
  }
  /* A row's name against what is typed in the find box. */
  function hides(name) {
    var box = document.getElementById(ID + '-find');
    return String(name).toLowerCase().indexOf(String((box && box.value) || '').trim().toLowerCase()) < 0 ? ' hidden' : '';
  }
  function wire(body) {
    var list = body.querySelectorAll('[data-tab]');
    for (var t = 0; t < list.length; t++) { list[t].onclick = function () { tab = this.getAttribute('data-tab'); armed = ''; draw(); }; }
    var box = document.getElementById(ID + '-find');
    if (box) { box.oninput = draw; }
  }

  function draw() {
    if (!root) { return; }
    var body = part('body'), d = data || {};
    part('close').textContent = d.mode ? 'Close' : 'Walk away';
    if (d.mode === 'staff' || d.mode === 'steward') { drawControl(body, d); return; }
    part('title').textContent = d.driver || 'Driver';
    part('sub').textContent = String(d.what || '') + (d.from ? ' from ' + d.from : '');
    while (leavesAt && leavesAt <= Date.now()) { leavesAt += LEAVES_MS; }
    put(part('extra'), (leavesAt ? '<span class="dim">Leaves in ' + K.until(leavesAt - Date.now(), 'ms') + '</span>' : '') +
      (d.gold == null ? '' : '<span class="dim">You carry</span><span class="purse">' + esc(d.gold) + '</span><span class="dim">gold</span>'), '');
    var all = d.stops || [];
    var here = function (stop) { return stop.hold === d.hold; };
    var stops = all.filter(function (stop) { return tab === 'all' || (tab === 'near') === here(stop); }).sort(function (a, b) {
      return Number(b.key === d.last) - Number(a.key === d.last) || Number(here(b)) - Number(here(a)) ||
        String(a.hold || '').localeCompare(String(b.hold || '')) || a.name.localeCompare(b.name);
    });
    var timed = all.some(function (stop) { return stop.minutes; }), wide = timed ? 6 : 5;
    var out = d.note ? '<div class="err" role="status">' + esc(d.note) + '</div>' : '';
    out += '<div class="row">' + tabs([['all', 'All stops'], ['near', 'This hold'], ['far', 'Other holds']]) + '<span class="sp"></span>' +
      '<input class="in" id="' + ID + '-find" aria-label="Find a stop" placeholder="Find a stop"></div>' +
      '<table><thead><tr><th>Stop</th><th>Hold</th><th>Driver there</th>' + (timed ? '<th class="r">Crossing</th>' : '') + '<th class="r">Fare</th><th></th></tr></thead><tbody>';
    var group = '', seen = 0;
    stops.forEach(function (stop) {
      if (hides(stop.name + ' ' + (stop.hold || ''))) { return; }
      seen++;
      var last = stop.key && stop.key === d.last, label = last ? 'Your last stop' : stop.hold || '';
      if (label !== group) { group = label; out += '<tr class="grp" data-row-key="group:' + esc(label) + '"><td colspan="' + wide + '">' + esc(label) + '</td></tr>'; }
      out += '<tr data-row-key="' + esc(stop.name) + '"' + (last ? ' class="pick"' : '') + '><td>' + esc(stop.name) + '</td><td class="dim">' + esc(stop.hold) + '</td>' +
        '<td class="dim">' + esc(stop.driver || 'none') + '</td>' + (timed ? '<td class="r dim">' + esc(stop.minutes) + ' min</td>' : '') +
        '<td class="r fare">' + esc(stop.fare) + ' gold</td><td class="r"><button type="button" class="btn small' + (d.gold == null || d.gold >= stop.fare ? ' main' : '') +
        '" data-focus-key="' + esc(stop.name) + '" data-n="' + all.indexOf(stop) + '">' + (d.ferry ? 'Pay and sail' : 'Ride') + '</button></td></tr>';
    });
    if (!seen) { out += '<tr><td colspan="' + wide + '" class="dim">No stops</td></tr>'; }
    put(body, out + '</tbody></table>', d.driver || '');
    part('count').textContent = seen + (seen === 1 ? ' stop' : ' stops');
    wire(body);
    var buttons = body.querySelectorAll('button[data-n]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = false; buttons[b].onclick = onRide; }
  }

  function box(v, name) { return '<input class="in num" type="number" min="0" max="1000000" step="1" value="' + Number(v) + '" aria-label="' + esc(name) + '">'; }
  function control(op, words, key, kind) {
    var id = op + (key || '');
    return '<button type="button" class="btn small' + (kind ? ' ' + kind : '') + '" data-focus-key="' + esc(id) + '" data-control="' + op + '"' + (key ? ' data-key="' + esc(key) + '"' : '') + '>' +
      (armed === id ? 'Press again: ' + words.toLowerCase() : words) + '</button>';
  }

  function drawControl(body, d) {
    var values = d.rules, staff = d.mode === 'staff', drivers = d.drivers || [];
    part('title').textContent = d.title || 'Fares';
    part('sub').textContent = staff ? drivers.length + (drivers.length === 1 ? ' driver' : ' drivers') : 'Steward';
    part('extra').innerHTML = '';
    part('count').textContent = '';
    var out = d.note ? '<div class="said" role="status">' + esc(d.note) + '</div>' : '';
    if (!values) { put(body, out, d.mode); return; }
    if (!staff) {
      var rates = values.holds[d.hold] || [values.fares.within, values.fares.between];
      out += '<table><thead><tr><th>Ride</th><th>Fare</th><th>Default</th></tr></thead><tbody>' +
        '<tr><td>Same hold</td><td>' + box(rates[0], 'Same hold fare') + ' gold</td><td class="dim">' + esc(values.fares.within) + ' gold</td></tr>' +
        '<tr><td>Another hold</td><td>' + box(rates[1], 'Another hold fare') + ' gold</td><td class="dim">' + esc(values.fares.between) + ' gold</td></tr></tbody></table>' +
        '<div class="row"><span class="sp"></span>' + (values.holds[d.hold] ? control('default', 'Use the default') : '') + control('fares', 'Save', '', 'main') + '</div>';
    } else {
      if (tab !== 'drivers') { tab = 'fares'; }
      out += '<div class="row">' + tabs([['fares', 'Fares'], ['drivers', 'Drivers']]) + '<span class="sp"></span>' +
        (tab === 'drivers' ? '<input class="in" id="' + ID + '-find" aria-label="Find a driver" placeholder="Find a driver">' : '') + '</div>';
      if (tab === 'fares') {
        var names = { within: 'Same hold', between: 'Another hold', ferry: 'Ferry', crossing: 'Northern Maiden' };
        out += '<table data-row-key="defaults"><thead><tr><th>Default</th><th>Fare</th><th>Deleted</th><th>Court it leaves</th><th>Court it reaches</th><th></th></tr></thead><tbody>' + Object.keys(names).map(function (k) {
          var share = values.shares[k] || [33, 33, 34];
          return '<tr data-row-key="' + k + '"><td>' + names[k] + '</td><td>' + box(values.fares[k], names[k] + ' fare') + '</td><td>' + box(share[0], names[k] + ' deleted percent') + ' %</td><td>' +
            box(share[1], names[k] + ' leaving court percent') + ' %</td><td>' + box(share[2], names[k] + ' receiving court percent') + ' %</td><td class="r">' + control('fares', 'Save', k) + '</td></tr>';
        }).join('') + '</tbody></table><h3>Set by each court</h3><table data-row-key="holds"><thead><tr><th>Hold</th><th>Same hold</th><th>Another hold</th><th></th></tr></thead><tbody>' + Object.keys(d.holdNames || {}).map(function (k) {
          var own = values.holds[k], rate = own || [values.fares.within, values.fares.between], name = d.holdNames[k];
          return '<tr data-row-key="hold:' + esc(k) + '"><td>' + esc(name) + (own ? '' : ' <span class="tag">Default</span>') + '</td><td>' + box(rate[0], name + ', same hold fare') + '</td><td>' + box(rate[1], name + ', another hold fare') +
            '</td><td class="r nw">' + (own ? control('hold-default', 'Use the default', k) + ' ' : '') + control('hold-fares', 'Save', k) + '</td></tr>';
        }).join('') + '</tbody></table>';
      } else {
        out += '<table data-row-key="drivers"><thead><tr><th>Driver</th><th>Stop</th><th>Hold</th><th>Status</th><th></th></tr></thead><tbody>' + drivers.map(function (driver) {
          return '<tr data-row-key="' + esc(driver.key) + '"' + hides(driver.driver + ' ' + driver.name + ' ' + (driver.hold || '')) + '><td>' + esc(driver.driver) + '</td><td>' + esc(driver.name) + '</td><td class="dim">' + esc(driver.hold) + '</td>' +
            '<td class="' + (driver.stopped ? 'bad">Stopped by staff' : 'ok">Running') + '</td><td class="r nw"><button type="button" class="btn small" data-focus-key="goto" data-goto="' + esc(driver.name) + '">Go to</button> ' +
            (driver.stopped ? control('start', 'Start', driver.key) : control('stop', 'Stop', driver.key, 'bad')) + '</td></tr>';
        }).join('') + '</tbody></table>';
      }
    }
    put(body, out, d.mode);
    wire(body);
    Array.prototype.forEach.call(body.querySelectorAll('[data-goto]'), function (b) {
      b.onclick = function () { net('/to ' + b.getAttribute('data-goto')); close(); };
    });
    Array.prototype.forEach.call(body.querySelectorAll('button[data-control]'), function (b) {
      b.onclick = function () {
        var op = b.getAttribute('data-control'), key = b.getAttribute('data-key') || '';
        // A stopped driver takes nobody anywhere, so stopping and starting are pressed twice.
        if ((op === 'stop' || op === 'start') && armed !== op + key) { armed = op + key; draw(); return; }
        armed = '';
        var nums = [];
        if (op === 'fares' || op === 'hold-fares') {
          var row = staff ? b.closest('tr') : body;
          nums = Array.prototype.map.call(row.querySelectorAll('input'), function (input) { return input.value; });
        }
        net('/ride ' + d.mode + ' ' + (d.hold || 'all') + ' ' + op + (key ? ' ' + key : '') + (nums.length ? ' ' + nums.join(' ') : ''));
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
    stop = K.live(root, draw);
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    tab = 'all'; armed = '';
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
      leavesAt = data.leavesMs ? Date.now() + Number(data.leavesMs) : 0;
      var showingControl = data.mode === 'staff' || data.mode === 'steward';
      if (shown) { draw(); return; }
      if(showingControl && window.thornswoodMenu && window.thornswoodMenu.isOpen()) window.thornswoodMenu.close();
      var driverId = Number(data.driverId);
      tell(showingControl ? 'wants-control' : Number.isInteger(driverId) && driverId > 0 && driverId <= 0xffffffff ? 'wants-driver ' + driverId : 'wants');
    }
  };

  tell('ready');
})();
