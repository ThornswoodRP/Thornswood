'use strict';
/*
  The trade ships' panel (#2700, split from #511): the dock. The trade carts
  (#3158) use it too: a cart stop, and a raid on a cart on the road. Staff keep
  the ports, routes, stops and roads on the Esc menu's Routes and roads
  (thornswood-menu-transport.js), which is handed the views with mode 'staff'.

  E on a port's crate opens the dock. The server answers on thornswoodShipView,
  and setData with open draws this panel; open false closes it.

  THE CONTRACT with thornswood-front.js, the same shape the box panel uses:

    window.thornswoodShip = { open, close, isOpen, setData }
    page -> plugin  'ship:ready' | 'ship:opened' | 'ship:closed'
    page -> server  '/ship load|sail|collect|return|take|close ...' at a dock, through
                    window.thornswoodNet.say; nobody is told to type them
                    (Patrick, 4 Oct: no chat commands for what people do).
                    A cart's view says kind 'cart' and word '/cart', and every
                    line goes out under that word instead: '/cart load|drive|
                    pullin|collect|return|take|close ...'.

  WHAT IT SHOWS IS WHAT THE SERVER SENT. The server decides who may load or
  sail (the Trading Company's charter), whose name a person sees on a line,
  what they may collect, take back or take (#511). This page draws the rows it is given and never
  works out who may do what. Nothing here moves a piece or a coin.
*/
(function () {
  if (window.thornswoodShip) { return; }

  var ID = 'ts-ship';
  var data = null, tab = '', armed = '';
  var shown = false;
  var root = null;
  var K = window.thornswoodKit, esc = K.esc;

  /* The word every line goes out under: the view's, or the ships' when it names none. */
  function word() { return data && data.word === '/cart' ? '/cart' : '/ship'; }
  function isCart() { return !!data && data.kind === 'cart'; }

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'ship:' + what); }
    catch (e) { }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { window.thornswoodNet.say(line); return true; }
    } catch (e) { }
    return false;
  }
  var stop = null, receivedAt = 0, roadHud=null, roadTimer=0;
  function setJourney(journey) {
    if (roadTimer) {clearInterval(roadTimer);roadTimer=0;}
    if (!journey) {if (roadHud) roadHud.style.display='none';return;}
    if (typeof setInterval!=='function' || !document.body) return;
    build();
    if (!roadHud) { roadHud=document.createElement('div');roadHud.id='ts-cart-road';document.body.appendChild(roadHud); }
    var end=Date.now()+journey.dueMs, total=Math.max(1,journey.voyageMs);
    function tick(){
      var left=Math.max(0,end-Date.now());
      roadHud.style.display='';
      roadHud.innerHTML=esc(journey.id)+' to '+esc(journey.to)+' · '+(left?duration(left):'Ready to pull in')+'<i style="width:'+Math.round(Math.max(0,1-Math.min(1,left/total))*100)+'%"></i>';
      if(!left){clearInterval(roadTimer);roadTimer=0;}
    }
    roadTimer=setInterval(tick,1000);tick();
  }
  function duration(ms) {
    var seconds=Math.max(0,Math.ceil(ms/1000)), days=Math.floor(seconds/86400), hours=Math.floor(seconds/3600)%24;
    var mins=Math.floor(seconds/60)%60, sec=seconds%60;
    return (days?days+'d ':'')+(hours?hours+'h ':'')+mins+'m '+sec+'s';
  }
  // A time that counts down in place, and a bar that fills as it passes.
  function countdown(ms) { return ms === null || ms === undefined ? '' : K.until(ms - (Date.now() - receivedAt), 'dhms'); }
  function journey(words, ms, total) {
    return '<div class="voy"><div class="row"><b>' + words + '</b><span class="sp"></span><span>' + countdown(ms) + ' left</span></div>' + K.untilBar(ms - (Date.now() - receivedAt), total) + '</div>';
  }
  function plain(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 900) + '\n' + [
    '#ts-cart-road{position:fixed;right:calc(35*var(--hud));bottom:calc(195*var(--hud));width:calc(260*var(--hud));padding:calc(10*var(--hud));background:var(--win);color:var(--bright);border-radius:calc(var(--round)*var(--one,1));z-index:2147482000;font:calc(16*var(--hud)) var(--font);pointer-events:none}',
    '#ts-cart-road i{display:block;height:calc(4*var(--hud));background:var(--acc);margin-top:calc(7*var(--hud))}',
    '#' + ID + ' .voy{border:1px solid rgba(143,178,222,.4);background:rgba(143,178,222,.07);border-radius:8px;padding:10px 14px;display:flex;flex-direction:column;gap:8px}',
    '#' + ID + ' .voy .meter{width:100%;margin:0}', '#' + ID + ' .sea{color:var(--blue)}',
    '#' + ID + ' .cnt{width:70px}', '#' + ID + ' td .row{gap:6px;flex-wrap:nowrap;justify-content:flex-end}',
    '#' + ID + ' .hold{display:flex;align-items:baseline;gap:12px}', '#' + ID + ' .hold h3{flex:1}'
  ].join('\n');

  function away() { net(word() + ' close'); close(); }
  function build() {
    if (root) { return root; }
    root = K.mount(ID, 'Ship', CSS, away);
    root.querySelector('#' + ID + '-close').textContent = 'Step Back';
    root.addEventListener('click', onClick);
    root.addEventListener('input', clearValidity);
    root.addEventListener('input', findCargo);
    root.addEventListener('change', clearValidity);
    return root;
  }

  function clearValidity(ev) {
    var field = ev.target;
    if (field && field.setCustomValidity) { field.setCustomValidity(''); }
  }
  function val(id) { var el = document.getElementById(id); return el ? plain(el.value) : ''; }
  function count(id) {
    var el = document.getElementById(id);
    var n = el ? Number(el.value) : 0;
    if (!Number.isInteger(n) || n < 1 || (el.max && n > Number(el.max))) {
      if (el && el.setCustomValidity) { el.setCustomValidity('Choose a whole count from 1 to ' + (el.max || 'any') + '.'); el.reportValidity(); }
      return 0;
    }
    if (el.setCustomValidity) { el.setCustomValidity(''); }
    return n;
  }

  /* Every button carries what it sends; a button that needs a box reads it here. */
  function onClick(ev) {
    var el = ev.target;
    while (el && el !== root && !(el.getAttribute && el.getAttribute('data-act'))) { el = el.parentNode; }
    if (!el || el === root) { return; }
    var a = el.getAttribute('data-act'), h = el.getAttribute('data-hold') || '', k = el.getAttribute('data-key') || '';
    var n, was = armed;
    armed = '';
    if (a === 'tab') { tab = k; draw(); return; }
    // What cannot be put back is pressed twice: a take, a sail, a drive.
    var sure = el.getAttribute('data-twice');
    if (sure && was !== sure) { armed = sure; draw(); return; }
    if (was) { draw(); }
    if (a === 'say') { net(el.getAttribute('data-line')); return; }
    var w = word() + ' ';
    if (a === 'collect' || a === 'return' || a === 'take') {
      n = count(el.getAttribute('data-count'));
      if (n) { net(w + a + ' ' + h + ' ' + el.getAttribute('data-line') + ' ' + n); }
      return;
    }
    if (a === 'load') {
      h = h || val(ID + '-vehicle');
      var piece = val(ID + '-piece').split(':'), to = val(ID + '-for');
      n = count(ID + '-count');
      if (piece.length === 2 && to && n) { net(w + 'load ' + h + ' ' + piece[0] + ' ' + piece[1] + ' ' + n + ' ' + to); }
      return;
    }
  }

  function button(words, kind, attrs) { return '<button type="button" class="btn small' + (kind ? ' ' + kind : '') + '" ' + attrs + '>' + esc(window.thornswoodTheme.title(words)) + '</button>'; }
  function twice(words, sure, key, kind, attrs) { return button(armed === key ? 'Press again to ' + sure : words, kind, attrs + ' data-focus-key="' + esc(key) + '" data-twice="' + esc(key) + '"'); }
  function options(list, valueOf, textOf, selected) {
    return list.map(function (x) { return '<option value="' + esc(valueOf(x)) + '"' +
      (selected !== undefined && valueOf(x) === selected ? ' selected' : '') + '>' + esc(textOf(x)) + '</option>'; }).join('');
  }
  function dim(words) { return '<div class="dim">' + esc(words) + '</div>'; }
  /* heads: '>' before a name puts that column to the right. rows: [key, cell, cell ...], a cell starting '>' the same. */
  // The cargo with those words in it, whatever the page was last drawn with.
  function findCargo() {
    var box = root.querySelector('#' + ID + '-find'), want = box ? String(box.value || '').toLowerCase().trim() : '';
    Array.prototype.forEach.call(root.querySelectorAll('[data-row-key]'), function (row) {
      if (/^cargo:/.test(row.getAttribute('data-row-key'))) { row.hidden = row.textContent.toLowerCase().indexOf(want) < 0; }
    });
  }
  function table(heads, rows, none) {
    if (!rows.length) { return dim(none); }
    return '<table><thead><tr>' + heads.map(function (h) { return h.charAt(0) === '>' ? '<th class="r">' + h.slice(1) + '</th>' : '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr' + (r[0] ? ' data-row-key="' + esc(r[0]) + '"' : '') + '>' + r.slice(1).map(function (c) {
          c = String(c); return c.charAt(0) === '>' ? '<td class="r">' + c.slice(1) + '</td>' : '<td>' + c + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  function tabs(list) {
    if (!list.some(function (t) { return t[0] === tab; })) { tab = list[0][0]; }
    return '<div class="tabs">' + list.map(function (t) {
      return '<button type="button" data-act="tab" data-key="' + t[0] + '"' + ' aria-pressed="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>';
    }).join('') + '</div>';
  }
  function section(html) { return '<div class="stack" data-row-key="tab:' + esc(tab) + '">' + html + '</div>'; }
  function said() { return data.note ? '<div class="said" role="status">' + esc(data.note) + '</div>' : ''; }

  /* The count box and the button at the end of a cargo row. */
  function moves(act, holdId, l) {
    var id = ID + '-c-' + holdId + '-' + l.line;
    var attrs = 'data-act="' + act + '" data-hold="' + esc(holdId) + '" data-line="' + esc(l.line) + '" data-count="' + id + '"';
    return ['><input class="in num cnt" id="' + id + '" type="number" min="1" max="' + esc(l.count) + '" step="1" value="' + esc(l.count) + '" aria-label="Count">',
      '>' + (act === 'collect' ? button('Collect', 'main', attrs) : act === 'return' ? button('Take back', '', attrs) :
        twice('Take', 'take', 'take:' + holdId + ':' + l.line, 'bad', attrs))];
  }
  function capital(words) { return String(words).charAt(0).toUpperCase() + String(words).slice(1); }
  function loadForm(list) {
    var can = list.filter(function (h) { return h.canLoad; }), pack = data.pack || [], people = data.people || [];
    if (data.charter && !data.charter.may) { return '<div class="err">' + esc(data.charter.why) + '</div>'; }
    if (!list.length) { return dim(isCart() ? 'No cart is at this stop.' : 'No ship is at this dock.'); }
    if (!can.length) { return '<div class="err">' + (isCart() ? 'The cart is full.' : 'The hold is full.') + '</div>'; }
    if (!pack.length) { return dim('Nothing in your pack to load.'); }
    return '<div class="row"><select class="in" id="' + ID + '-piece" aria-label="What to load">' +
      options(pack, function (p) { return p.base + ':' + p.mark; }, function (p) { return p.name + ' (' + p.count + ')'; }) + '</select>' +
      '<input class="in num cnt" id="' + ID + '-count" type="number" min="1" step="1" value="1" aria-label="Count"><span class="dim">for</span>' +
      '<select class="in" id="' + ID + '-for" aria-label="Who it is for">' + options(people, function (p) { return p.actor; }, function (p) { return p.name; }) + '</select>' +
      (can.length > 1 ? '<span class="dim">on</span><select class="in" id="' + ID + '-vehicle" aria-label="Which one to load">' + options(can, function (h) { return h.id; }, function (h) { return h.id; }) + '</select>' : '') +
      '<button type="button" class="btn main" data-act="load"' + (can.length > 1 ? '' : ' data-hold="' + esc(can[0].id) + '"') + '>Load</button></div>' +
      (data.freight ? dim('The Trading Company\'s freight is ' + data.freight + ' gold a load, from your pack. The gold leaves Skyrim.') : '') +
      table(['In your pack', '>Count'], pack.map(function (p) { return ['pack:' + p.base + ':' + p.mark, esc(p.name), '>' + esc(p.count)]; }), '');
  }

  function drawDock() {
    var holds = data.holds || [], inc = data.incoming || [];
    var b = said() + (data.outbound || []).map(function (s) { return journey(esc(s.id) + ' at sea to ' + esc(s.to), s.dueMs, s.voyageMs); }).join('');
    b += tabs([['hold', 'Hold'], ['load', 'Load'], ['sail', 'Sail'], ['bound', 'Bound Here']]);
    if (tab === 'hold') {
      if (!holds.length) { return b + section(dim('No ship is at this dock.')); }
      return b + section('<div class="row"><input class="in" id="' + ID + '-find" style="width:220px" aria-label="Find cargo" placeholder="Find cargo"></div>' + holds.map(function (h) {
        return '<div class="hold"><h3>' + esc(h.id) + ', ' + esc(h.used) + ' of ' + esc(h.max) + ' Lines</h3></div>' +
          table(['>Count', 'What', 'For', 'Loaded by', 'Drop box in', '>Take', ''], (h.lines || []).map(function (l) {
            var act = l.canCollect ? 'collect' : l.canReturn ? 'return' : l.canTake ? 'take' : '';
            return ['cargo:' + h.id + ':' + l.line, '>' + esc(l.count), esc(l.item), esc(capital(l.forName)), '<span class="dim">' + esc(capital(l.byName || '')) + '</span>', '<span class="dim">' + countdown(l.expiresMs) + '</span>']
              .concat(act ? moves(act, h.id, l) : ['', '']);
          }), 'The hold is empty.');
      }).join(''));
    }
    if (tab === 'load') { return b + section(loadForm(holds)); }
    if (tab === 'sail') {
      if (data.charter && !data.charter.may) { return b + section('<div class="err">' + esc(data.charter.why) + '</div>'); }
      var sails = [];
      holds.forEach(function (h) { (h.sail || []).forEach(function (r) {
        sails.push(['sail:' + h.id + ':' + r.to, esc(h.id), esc(r.name), '>' + esc(r.minutes), '>' + esc(r.crew), '>' + esc(r.freight || 0),
          '>' + twice('Sail', 'sail', 'sail:' + h.id + ':' + r.to, 'main', 'data-act="say" data-line="' + esc('/ship sail ' + h.id + ' ' + r.to) + '"')]);
      }); });
      return b + section((data.freight ? dim('You pay the Trading Company\'s freight of ' + data.freight + ' gold for each load aboard when you sail. The gold leaves Skyrim.') : '') +
        table(['Ship', 'To', '>Minutes at sea', '>Crew', '>Freight', ''], sails, holds.length ? 'No route from this dock.' : 'No ship is at this dock.'));
    }
    return b + section(table(['Ship', 'From', '>Due in'], inc.map(function (s) { return ['in:' + s.id, esc(s.id), esc(s.from), '>' + countdown(s.dueMs)]; }), 'No ship is bound here.'));
  }

  /* A cart stop (#3158): the carts standing here, a load, the roads out, and the carts on their way in. */
  function drawStop() {
    var carts = data.carts || [], inc = data.incoming || [], d = data.driving;
    var b = said() + (d ? journey('You drive ' + esc(d.id) + ' to ' + esc(d.to), d.dueMs, d.voyageMs) : '');
    b += tabs([['here', 'Carts Here'], ['load', 'Load'], ['drive', 'Drive'], ['coming', 'On the Way Here']]);
    if (tab === 'here') {
      if (!carts.length) { return b + section(dim('No cart is at this stop.')); }
      return b + section(carts.map(function (c) {
        return '<div class="hold"><h3>' + esc(c.id) + ', ' + esc(c.used) + ' of ' + esc(c.max) + ' Lines</h3>' + (c.others ? '<span class="dim">' + esc(c.others) + ' more for other people</span>' : '') + '</div>' +
          table(['>Count', 'What', 'For', '>Take', ''], (c.lines || []).map(function (l) {
            var act = l.canCollect ? 'collect' : l.canReturn ? 'return' : '';
            return ['cargo:' + c.id + ':' + l.line, '>' + esc(l.count), esc(l.item), esc(capital(l.forName))].concat(act ? moves(act, c.id, l) : ['', '']);
          }), c.others ? 'Nothing on it for you.' : 'The cart is empty.');
      }).join(''));
    }
    if (tab === 'load') { return b + section(loadForm(carts)); }
    if (tab === 'drive') {
      var roads = [];
      carts.forEach(function (c) { (c.drive || []).forEach(function (r) {
        roads.push(['drive:' + c.id + ':' + r.to, esc(c.id), esc(r.name), '>' + esc(r.minutes),
          '>' + twice('Drive', 'drive', 'drive:' + c.id + ':' + r.to, 'main', 'data-act="say" data-line="' + esc('/cart drive ' + c.id + ' ' + r.to) + '"')]);
      }); });
      return b + section(table(['Cart', 'Road to', '>Least minutes', ''], roads, d ? 'You already drive a cart.' : !carts.length ? 'No cart is at this stop.' : 'No cart here is yours to drive.'));
    }
    return b + section(table(['Cart', 'From', 'Driver', '>Soonest in', ''], inc.map(function (c) {
      return ['in:' + c.id, esc(c.id), esc(c.from), esc(c.driver || ''), '>' + (c.dueMs > 0 ? countdown(c.dueMs) : 'Ready'),
        '>' + (c.mine ? button('Pull in', 'main', 'data-act="say" data-line="/cart pullin ' + esc(c.id) + '"' + (c.dueMs > Date.now() - receivedAt ? ' disabled' : '')) : '')];
    }), 'No cart is on the way here.'));
  }

  /* A raid on a cart on the road (#3158): every piece aboard, and Take. */
  function drawRaid() {
    var road = data.road || {}, taken = data.taken || [];
    return said() + '<div class="kv"><b>Driver</b><span>' + esc(data.driver) + '</span><b>Road</b><span>' + esc(road.from) + ' to ' + esc(road.to) + '</span>' +
      '<b>Taken so far</b><span>' + (taken.length ? esc(taken.join(', ')) : 'Nothing') + '</span></div>' +
      table(['>Count', 'What', '>Take', ''], (data.lines || []).map(function (l) {
        return ['cargo:' + data.cart + ':' + l.line, '>' + esc(l.count), esc(l.item)].concat(moves('take', data.cart, l));
      }), 'Nothing left on it.');
  }

  function draw() {
    build();
    if (!data || data.open !== true) { close(); return; }
    root.className = 'on';
    var was = shown, mode = data.mode;
    shown = true;
    var place = (mode === 'stop' ? data.stop : data.port) || {};
    root.querySelector('#' + ID + '-title').textContent = mode === 'raid' ? 'A Cart on the Road' : window.thornswoodTheme.title(place.name) || (mode === 'stop' ? 'The Cart Stop' : 'The Dock');
    root.querySelector('#' + ID + '-sub').textContent = mode === 'raid' ? data.driver + "'s cart" : 'Trading Company';
    var html = mode === 'stop' ? drawStop() : mode === 'raid' ? drawRaid() : drawDock();
    // In place, so a count being typed and its focus outlast the update (#4475).
    var host = root.querySelector('#' + ID + '-body');
    if (window.thornswoodDialog) window.thornswoodDialog.patch(host, html, JSON.stringify([mode, data.kind, place.name, data.cart])); else host.innerHTML = html;
    findCargo();
    var here = (data.holds || []).map(function (h) { return h.id + ' docked'; }).concat((data.outbound || []).map(function (s) { return s.id + ' at sea'; }));
    root.querySelector('#' + ID + '-count').textContent = mode === 'raid' ? (data.lines || []).length + ' lines aboard' :
      mode === 'stop' ? (data.driving ? 'You drive ' + data.driving.id : 'Not driving') : mode === 'dock' ? here.join(', ') : '';
    // A cart may pull in once its road is done, so the page is drawn again then.
    if (!stop) { stop = K.live(root, draw); }
    if (!was) {
      if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
      tell('opened');
    }
  }

  function open() { draw(); }
  function close() {
    if (root) { root.className = ''; }
    if (shown) { tell('closed'); }
    shown = false;
    armed = '';
    if (stop) { stop(); stop = null; }
  }
  function setData(next) {
    if (next && next.mode === 'staff') { if (window.thornswoodMenu) window.thornswoodMenu.setStaffRoutes(next); return; }
    receivedAt = Date.now();
    data = next || null;
    if (!data || data.open !== true) { close(); } else { draw(); }
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { ev.preventDefault(); away(); }
  });

  window.thornswoodShip = {
    open: open, close: close, setData: setData, setJourney:setJourney,
    isOpen: function () { return shown; }
  };
  if(window.thornswoodCartJourney) setJourney(window.thornswoodCartJourney);
  tell('ready');
})();
