'use strict';
/*
  The trade ships' panel (#2700, split from #511): the dock, and the staff
  side that keeps the ports and routes. The trade carts (#3158) use it too:
  a cart stop, a raid on a cart on the road, and the staff side that keeps
  the stops and roads.

  E on a port's crate opens the dock side; Ports and routes on the Office tab
  of K opens the staff side. The server answers on thornswoodShipView, and
  setData with open draws this panel; open false closes it.

  THE CONTRACT with thornswood-front.js, the same shape the box panel uses:

    window.thornswoodShip = { open, close, isOpen, setData }
    page -> plugin  'ship:ready' | 'ship:opened' | 'ship:closed'
    page -> server  '/ship load|sail|collect|return|take|close ...' at a dock and
                    '/ship draft|confirm|add|move|staff ...' for staff, through
                    window.thornswoodNet.say; nobody is told to type them
                    (Patrick, 4 Oct: no chat commands for what people do).
                    A cart's view says kind 'cart' and word '/cart', and every
                    line goes out under that word instead: '/cart load|drive|
                    pullin|collect|return|take|close ...' and the staff's
                    '/cart draft|confirm|add|bring|staff ...'.

  WHAT IT SHOWS IS WHAT THE SERVER SENT. The server decides who may load or
  sail (the Trading Company's charter), whose name a person sees on a line,
  what they may collect, take back or take (#511), and what a staff draft
  would change. This page draws the rows it is given and never
  works out who may do what. Nothing here moves a piece or a coin.
*/
(function () {
  if (window.thornswoodShip) { return; }

  var ID = 'ts-ship';
  var data = null, tab = '', armed = '', crewOpen = '';
  var shown = false;
  var root = null;
  var K = window.thornswoodKit, esc = K.esc;
  // trade-cargo.js ID_RE: the first character is a letter or digit too.
  var KEY_RULE = 'Start with a lowercase letter or digit. Use 1 to 64 lowercase letters, digits, : _ . or - with no spaces.';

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
    '#ts-cart-road{position:fixed;right:35px;bottom:195px;width:260px;padding:10px;background:#17120d;color:#f6e9c8;border:1px solid #c6aa6d;z-index:2147482000;font:16px Georgia,serif;pointer-events:none}',
    '#ts-cart-road i{display:block;height:4px;background:#e9d19b;margin-top:7px}',
    '#' + ID + ' .voy{border:1px solid rgba(143,178,222,.4);background:rgba(143,178,222,.07);border-radius:8px;padding:10px 14px;display:flex;flex-direction:column;gap:8px}',
    '#' + ID + ' .voy .meter{width:100%;margin:0}', '#' + ID + ' .sea{color:var(--blue)}',
    '#' + ID + ' .cnt{width:70px}', '#' + ID + ' td .row{gap:6px;flex-wrap:nowrap;justify-content:flex-end}',
    '#' + ID + ' .hold{display:flex;align-items:baseline;gap:12px}', '#' + ID + ' .hold h3{flex:1}'
  ].join('\n');

  function away() { net(word() + ' close'); close(); }
  function build() {
    if (root) { return root; }
    root = K.mount(ID, 'Ship', CSS, away);
    root.querySelector('#' + ID + '-close').textContent = 'Step back';
    root.addEventListener('click', onClick);
    root.addEventListener('input', clearValidity);
    root.addEventListener('input', findCargo);
    root.addEventListener('change', onChange);
    return root;
  }

  function clearValidity(ev) {
    var field = ev.target;
    if (field && field.setCustomValidity) { field.setCustomValidity(''); }
    if (field && (field.id === ID + '-rfrom' || field.id === ID + '-rto')) {
      var to = document.getElementById(ID + '-rto');
      if (to && to.setCustomValidity) { to.setCustomValidity(''); }
    }
  }
  /* A number in the staff's draft goes to the server as it is left, so the draft on the page is the draft there. */
  function onChange(ev) {
    clearValidity(ev);
    var el = ev.target, what = el.getAttribute && el.getAttribute('data-draft');
    if (!what) { return; }
    var n = count(el.id);
    if (n) { net(word() + ' draft ' + what + ' ' + n); }
  }
  function refuse(id, reason) {
    var field = document.getElementById(id);
    if (field) {
      field.setCustomValidity(reason);
      field.focus();
      field.reportValidity();
    }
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
    if (a === 'tab') { tab = k; if (el.getAttribute('data-line')) { net(el.getAttribute('data-line')); } else { draw(); } return; }
    if (a === 'crew-open') { crewOpen = crewOpen === k ? '' : k; draw(); return; }
    // What cannot be put back is pressed twice: a take, a sail, a drive.
    var sure = el.getAttribute('data-twice');
    if (sure && was !== sure) { armed = sure; draw(); return; }
    if (was) { draw(); }
    if (a === 'say') { net(el.getAttribute('data-line')); return; }
    if(a==='confirm'){
      var reason=val(ID+'-reason').trim();if(!reason){refuse(ID+'-reason','Give a reason for this change.');return;}
      net(word()+' confirm '+data.base+' '+reason.replace(/\s+/g,' ').slice(0,200));return;
    }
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
    if (a === 'port') {
      var key = val(ID + '-pkey').toLowerCase(), hold = val(ID + '-phold'), name = val(ID + '-pname');
      if (!/^[a-z0-9][a-z0-9:_.-]{0,63}$/.test(key)) { refuse(ID + '-pkey', 'The key is not valid. ' + KEY_RULE); return; }
      if (key && hold && name) { net(w + 'draft port ' + key + ' ' + hold + ' ' + name); }
      return;
    }
    if (a === 'route') {
      var m = count(ID + '-rmin');
      var from = val(ID + '-rfrom'), to = val(ID + '-rto');
      if (m && from === to) { refuse(ID + '-rto', 'Choose two different ' + places().places + ' for this ' + places().route + '.'); return; }
      if (m) { net(w + 'draft route ' + from + ' ' + to + ' ' + m); }
      return;
    }
    if (a === 'crew') {
      var crew = val(el.getAttribute('data-count')).split(/\s+/).filter(Boolean);
      if (crew.some(function (ref) { return !/^[0-9a-f]{1,8}:[^:\s][^:\s]{0,95}$/i.test(ref); })) { refuse(el.getAttribute('data-count'), 'Use full record references.'); return; }
      net(w + 'draft crew ' + k + (crew.length ? ' ' + crew.join(' ') : ''));
      return;
    }
    if (a === 'move') {
      var mto = val(ID + '-mv-' + h);
      if (mto) { net(w + 'move ' + h + ' ' + mto); }
      return;
    }
    // A piece left being handed out, settled once staff have looked in the
    // person's pack (#4885): have, or back aboard.
    if (a === 'settle') {
      var how = el.getAttribute('data-how');
      if (how === 'have' || how === 'back') { net(w + 'settle ' + h + ' ' + el.getAttribute('data-out') + ' ' + how); }
    }
  }

  function button(words, kind, attrs) { return '<button type="button" class="btn small' + (kind ? ' ' + kind : '') + '" ' + attrs + '>' + esc(words) + '</button>'; }
  function say(words, l, kind) { return button(words, kind, 'data-act="say" data-line="' + esc(l) + '"'); }
  function twice(words, sure, key, kind, attrs) { return button(armed === key ? 'Press again to ' + sure : words, kind, attrs + ' data-focus-key="' + esc(key) + '" data-twice="' + esc(key) + '"'); }
  function options(list, valueOf, textOf, selected) {
    return list.map(function (x) { return '<option value="' + esc(valueOf(x)) + '"' +
      (selected !== undefined && valueOf(x) === selected ? ' selected' : '') + '>' + esc(textOf(x)) + '</option>'; }).join('');
  }
  function same(x) { return x; }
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
      return '<button type="button" data-act="tab" data-key="' + t[0] + '"' + (t[2] ? ' data-line="' + t[2] + '"' : '') + ' aria-pressed="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>';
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
      table(['In your pack', '>Count'], pack.map(function (p) { return ['pack:' + p.base + ':' + p.mark, esc(p.name), '>' + esc(p.count)]; }), '');
  }

  function drawDock() {
    var holds = data.holds || [], inc = data.incoming || [];
    var b = said() + (data.outbound || []).map(function (s) { return journey(esc(s.id) + ' at sea to ' + esc(s.to), s.dueMs, s.voyageMs); }).join('');
    b += tabs([['hold', 'Hold'], ['load', 'Load'], ['sail', 'Sail'], ['bound', 'Bound here']]);
    if (tab === 'hold') {
      if (!holds.length) { return b + section(dim('No ship is at this dock.')); }
      return b + section('<div class="row"><input class="in" id="' + ID + '-find" style="width:220px" aria-label="Find cargo" placeholder="Find cargo"></div>' + holds.map(function (h) {
        return '<div class="hold"><h3>' + esc(h.id) + ', ' + esc(h.used) + ' of ' + esc(h.max) + ' lines</h3></div>' +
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
        sails.push(['sail:' + h.id + ':' + r.to, esc(h.id), esc(r.name), '>' + esc(r.minutes), '>' + esc(r.crew),
          '>' + twice('Sail', 'sail', 'sail:' + h.id + ':' + r.to, 'main', 'data-act="say" data-line="' + esc('/ship sail ' + h.id + ' ' + r.to) + '"')]);
      }); });
      return b + section(table(['Ship', 'To', '>Minutes at sea', '>Crew', ''], sails, holds.length ? 'No route from this dock.' : 'No ship is at this dock.'));
    }
    return b + section(table(['Ship', 'From', '>Due in'], inc.map(function (s) { return ['in:' + s.id, esc(s.id), esc(s.from), '>' + countdown(s.dueMs)]; }), 'No ship is bound here.'));
  }

  /* A cart stop (#3158): the carts standing here, a load, the roads out, and the carts on their way in. */
  function drawStop() {
    var carts = data.carts || [], inc = data.incoming || [], d = data.driving;
    var b = said() + (d ? journey('You drive ' + esc(d.id) + ' to ' + esc(d.to), d.dueMs, d.voyageMs) : '');
    b += tabs([['here', 'Carts here'], ['load', 'Load'], ['drive', 'Drive'], ['coming', 'On the way here']]);
    if (tab === 'here') {
      if (!carts.length) { return b + section(dim('No cart is at this stop.')); }
      return b + section(carts.map(function (c) {
        return '<div class="hold"><h3>' + esc(c.id) + ', ' + esc(c.used) + ' of ' + esc(c.max) + ' lines</h3>' + (c.others ? '<span class="dim">' + esc(c.others) + ' more for other people</span>' : '') + '</div>' +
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

  /* The words staff read for a ship's places, or a cart's. */
  function places() {
    return isCart()
      ? { place: 'stop', Place: 'Stop', places: 'stops', at: 'a cart stop', route: 'road', put: 'Put a cart here', minutes: 'Least minutes', list: 'stops' }
      : { place: 'port', Place: 'Port', places: 'ports', at: 'a dock', route: 'route', put: 'Put a ship here', minutes: 'Minutes', list: 'ports' };
  }
  function when(at) { return at ? new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; }
  function placeOf(list, key) { var hit = list.filter(function (p) { return p.key === key; })[0]; return hit ? hit.name : key; }

  /* Ports, routes and ships, and the carts' stops and roads: two registers, one set of tabs. The other's tabs ask the server for it. */
  function drawStaff() {
    var P = places(), w = word() + ' ', cart = isCart();
    var force = data.inForce || { ports: [], routes: [] }, draft = data.draft || { ports: [], routes: [] };
    // A tab of the other register shows once that one has come.
    if (cart ? ['stops', 'roads', 'taken'].indexOf(tab) < 0 : tab === 'stops' || tab === 'roads') { tab = cart ? 'stops' : 'ports'; }
    var b = said() + tabs([['ports', 'Ports', cart ? '/ship staff' : ''], ['routes', 'Routes', cart ? '/ship staff' : ''], ['ships', 'Ships', cart ? '/ship staff' : ''], ['out', 'Being handed out', cart ? '/ship staff' : ''],
      ['stops', 'Cart stops', cart ? '' : '/cart staff'], ['roads', 'Cart roads', cart ? '' : '/cart staff'], ['taken', 'Taken']]);
    if (tab === 'ports' || tab === 'stops') { b += section(staffPlaces(P, w, force, draft)); }
    else if (tab === 'routes' || tab === 'roads') { b += section(staffRoutes(P, w, force, draft, cart)); }
    else if (tab === 'ships') {
      b += section(table(['Ship', 'Where', 'Lines', 'Move to', ''], (data.ships || []).map(function (s) {
        // A ship at sea is never sent back where it left (trade-cargo's amend).
        var here = s.bound || s.port, others = force.ports.filter(function (p) { return p.key !== here && p.key !== s.left; });
        return ['ship:' + s.id, esc(s.id), s.to ? '<span class="sea">At sea from ' + esc(s.from) + ' to ' + esc(s.to) + '</span>' : esc(s.at), s.max ? esc(s.used) + ' of ' + esc(s.max) : ''].concat(others.length
          ? ['<select class="in" id="' + ID + '-mv-' + esc(s.id) + '" aria-label="' + (s.to ? 'Send it to' : 'Move it to') + '">' + options(others, function (p) { return p.key; }, function (p) { return p.name; }) + '</select>',
            '>' + button(s.to ? 'Send it there' : 'Move it there', '', 'data-act="move" data-hold="' + esc(s.id) + '"')] : ['', '']);
      }), 'No ships.'));
    } else if (tab === 'out') {
      // What a stop or a failed write left being handed out (#4885). The ship
      // cannot sail until each is settled; staff look in the person's pack
      // first, then press the one that is true.
      b += section(table(['What', 'From', 'To', 'When', ''], (data.waiting || []).map(function (p) {
        var at = 'data-hold="' + esc(p.hold) + '" data-out="' + esc(p.out) + '"';
        return ['out:' + p.hold + ':' + p.out, esc(p.count) + ' ' + esc(p.item), esc(p.hold), esc(p.to), '<span class="dim">' + esc(when(p.at)) + '</span>',
          '><div class="row">' + button('They have it', '', 'data-act="settle" data-how="have" ' + at) + button('Put it back aboard', '', 'data-act="settle" data-how="back" ' + at) + '</div>'];
      }), 'Nothing is being handed out.'));
    } else {
      b += section(table(['What', 'From', 'By', 'When'], (data.taken || []).map(function (t) {
        return ['', esc(t.count) + ' ' + esc(t.item), esc(t.hold), esc(t.by), '<span class="dim">' + esc(when(t.at)) + '</span>'];
      }), 'Nothing taken.'));
    }
    if (tab !== 'ports' && tab !== 'stops' && tab !== 'routes' && tab !== 'roads') { return b; }
    var changes = data.changes || [], strands = data.strands || [];
    if (changes.length) { b += '<div><div class="lbl">Changes in the draft</div>' + changes.map(function (c) { return '<div class="acc">' + esc(c) + '</div>'; }).join('') + '</div>'; }
    if (strands.length) { b += '<div class="err">' + strands.map(esc).join('<br>') + '</div>'; }
    return b + '<div class="row"><span class="' + (changes.length ? 'acc' : 'dim') + '">' + (changes.length ? 'Draft not confirmed, ' + changes.length + (changes.length === 1 ? ' change' : ' changes') : 'No changes') + '</span><span class="sp"></span>' +
      (data.canConfirm ? '<input class="in wide" id="' + ID + '-reason" type="text" maxlength="200" placeholder="Reason" aria-label="Reason for the change">' : '') +
      '<button type="button" class="btn" data-act="say" data-line="' + w + 'draft reset"' + (changes.length ? '' : ' disabled') + '>Undo</button>' +
      '<button type="button" class="btn main" data-act="confirm"' + (data.canConfirm ? '' : ' disabled') + '>Confirm draft</button></div>';
  }
  function staffPlaces(P, w, force, draft) {
    var crate = data.crate && data.crate.here ? data.crate : null, free = crate && !crate.dockOf;
    return table([P.Place, 'Key', 'Hold', 'Crate', '>' + (isCart() ? 'Carts' : 'Ships'), ''], draft.ports.map(function (p) {
      var live = force.ports.filter(function (f) { return f.key === p.key; })[0];
      return ['port:' + p.key, esc(p.name), '<span class="dim">' + esc(p.key) + '</span>', esc(p.hold), p.crate ? '<span class="ok">Set</span>' : '<span class="bad">No crate yet</span>', '>' + (live ? (live.ships || []).length : 0),
        '><div class="row">' + (free ? say('Use the opened crate', w + 'draft crate ' + p.key) : '') + (live ? say(P.put, w + 'add ' + p.key) : '') + say('Remove', w + 'draft unport ' + p.key, 'bad') + '</div>'];
    }), 'No ' + P.places + '.') +
      (free ? '<div class="row"><input class="in" id="' + ID + '-pkey" type="text" maxlength="64" placeholder="key" aria-label="Key" style="width:130px">' +
        '<select class="in" id="' + ID + '-phold" aria-label="Hold">' + options(data.holdKeys || [], same, same) + '</select>' +
        '<input class="in wide" id="' + ID + '-pname" type="text" maxlength="64" placeholder="Name people read" aria-label="Name"><button type="button" class="btn" data-act="port">Add ' + P.place + '</button></div>'
        : '<div class="row"><span class="lbl">Opened crate</span><span class="' + (crate ? '' : 'bad') + '">' + (crate ? esc(placeOf(draft.ports, crate.dockOf)) : 'None in the last minute. Open one at ' + P.at + ' to add a ' + P.place + '.') + '</span></div>');
  }
  function staffRoutes(P, w, force, draft, cart) {
    var keys = draft.ports.map(function (p) { return p.key; });
    var rows = [];
    draft.routes.forEach(function (r) {
      var pair = r.from + ' ' + r.to, id = ID + '-m-' + r.from + '-' + r.to, live = force.routes.filter(function (f) { return f.from === r.from && f.to === r.to; })[0] || {};
      rows.push(['route:' + pair, esc(placeOf(draft.ports, r.from)), esc(placeOf(draft.ports, r.to)),
        '><input class="in num cnt" id="' + esc(id) + '" type="number" min="1" max="10080" step="1" value="' + esc(r.minutes) + '" aria-label="Minutes" data-draft="route ' + esc(pair) + '">',
        '>' + (cart ? esc(live.raids || 0) : button(String(r.crew), crewOpen === pair ? 'on' : '', 'data-act="crew-open" data-key="' + esc(pair) + '" data-focus-key="crew:' + esc(pair) + '" aria-label="Crew, ' + esc(r.crew) + '"')),
        '>' + say('Remove', w + 'draft unroute ' + pair, 'bad')]);
    });
    var open = draft.routes.filter(function (r) { return !cart && r.from + ' ' + r.to === crewOpen; })[0];
    var out = table(['From', 'To', '>' + P.minutes, cart ? '>Raids' : '>Crew', ''], rows, 'No ' + P.route + 's.');
    if (open) {
      var crewId = ID + '-crew-' + open.from + '-' + open.to, refs = open.crewRefs || [];
      out += '<div class="card" data-row-key="crew"><div class="lbl">Crew, ' + esc(placeOf(draft.ports, open.from)) + ' to ' + esc(placeOf(draft.ports, open.to)) + '</div>' +
        refs.map(function (ref) { return '<div class="row"><span>' + esc(ref) + '</span>' + say('Remove', w + 'draft crew ' + open.from + ' ' + open.to + ' ' + refs.filter(function (x) { return x !== ref; }).join(' '), 'bad') + '</div>'; }).join('') +
        '<div class="row"><input class="in" style="flex:1" id="' + esc(crewId) + '" type="text" maxlength="6208" placeholder="Crew references" aria-label="Crew record references" value="' + esc(refs.join(' ')) + '">' +
        button('Set crew', '', 'data-act="crew" data-key="' + esc(open.from + ' ' + open.to) + '" data-count="' + esc(crewId) + '"') + '</div></div>';
    }
    if (keys.length > 1) {
      out += '<div class="row"><select class="in" id="' + ID + '-rfrom" aria-label="From">' + options(draft.ports, function (p) { return p.key; }, function (p) { return p.name; }) + '</select><span class="dim">to</span>' +
        '<select class="in" id="' + ID + '-rto" aria-label="To">' + options(draft.ports, function (p) { return p.key; }, function (p) { return p.name; }, keys[1]) + '</select>' +
        '<input class="in num cnt" id="' + ID + '-rmin" type="number" min="1" max="10080" step="1" value="60" aria-label="Minutes"><span class="dim">min</span><button type="button" class="btn" data-act="route">Add ' + P.route + '</button></div>';
    }
    if (!cart) {
      return out + '<div class="row"><span>Cargo nobody collects goes to the drop box after</span><input class="in num cnt" id="' + ID + '-days" type="number" min="1" max="60" step="1" value="' + esc(draft.days || 7) + '" aria-label="Days" data-draft="days"><span class="dim">days</span></div>';
    }
    return out + '<h3>On the road</h3>' + table(['Cart', 'Road', 'Driver', '>Raids', '>Left', ''], (data.onRoad || []).map(function (c) {
      return ['road:' + c.id, esc(c.id), esc(c.from) + ' to ' + esc(c.to), c.driver ? esc(c.driverName || 'Somebody') : '<span class="bad">Gone</span>', '>' + esc(c.raids || 0), '>' + (c.dueMs > 0 ? countdown(c.dueMs) : 'Road done'),
        '>' + twice('Bring it in', 'bring it in', 'bring:' + c.id, '', 'data-act="say" data-line="' + w + 'bring ' + esc(c.id) + '"')];
    }), 'No cart is on the road.');
  }

  function draw() {
    build();
    if (!data || data.open !== true) { close(); return; }
    root.className = 'on';
    var was = shown, mode = data.mode;
    shown = true;
    var place = (mode === 'stop' ? data.stop : data.port) || {}, force = data.inForce || { ports: [], routes: [] };
    root.querySelector('#' + ID + '-title').textContent = mode === 'staff' ? (isCart() ? 'Cart stops and roads' : 'Ports and routes') :
      mode === 'raid' ? 'A cart on the road' : place.name || (mode === 'stop' ? 'The cart stop' : 'The dock');
    root.querySelector('#' + ID + '-sub').textContent = mode === 'staff' ? force.ports.length + (isCart() ? ' stops, ' : ' ports, ') + force.routes.length + (isCart() ? ' roads' : ' routes') :
      mode === 'raid' ? data.driver + "'s cart" : 'Trading Company';
    var html = mode === 'staff' ? drawStaff() : mode === 'stop' ? drawStop() : mode === 'raid' ? drawRaid() : drawDock();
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
    armed = ''; crewOpen = '';
    if (stop) { stop(); stop = null; }
  }
  function setData(next) {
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
