'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World: Carriages, the drivers and what each court asks for a ride
  (#1635), and Routes and roads, the trade ships' ports and routes (#2700) and
  the trade carts' stops and roads (#3158).

  The server sends both as it sends a driver's or a dock's panel; the views with
  mode 'staff' are these pages', and thornswood-ride.js and thornswood-ship.js
  hand them over (setStaffRides, setStaffRoutes). A change to a route goes in a
  draft the server keeps. Nothing is live before the draft is confirmed.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, RIDES = 'staff-carts', ROUTES = 'staff-ships';
  function up(tab) { return S.shown && S.tab === tab; }
  function plain(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
  function whole(v, min, max) { var n = Number(v); return String(v).trim() && Number.isInteger(n) && n >= min && n <= max ? n : null; }
  function no(words) { K.settingsTold(words, 'no'); }
  function said(d) { if (d.said || d.note) K.settingsTold(d.said || d.note, /^Saved|^Done/.test(d.said || d.note) ? 'ok' : ''); }

  // -------------------------------------------------------------- carriages --
  var rides = null, find = '', fares = {};
  function ridesView() {
    if (!rides) { K.show(K.none('Reading\u2026')); return; }
    if (!rides.rules) { K.show(K.none(rides.note || 'The carriages are not running on this server')); return; }
    var rules = rides.rules, words = find.toLowerCase().trim(), holds = Object.keys(rides.holdNames || {});
    var standard = [rules.fares.within, rules.fares.between, rules.fares.ferry];
    function now(hold) { return rules.holds[hold] || standard; }
    var count = el('span');
    function changed() { count.textContent = ''; count.appendChild(K.unsaved(Object.keys(fares).length)); }
    function box(hold, i, what) {
      var b = el('input'), typed = fares[hold] || now(hold).map(String);
      b.type = 'number'; b.min = '0'; b.step = '1'; b.style.width = '58px'; b.value = typed[i];
      b.setAttribute('aria-label', rides.holdNames[hold] + ', ' + what);
      b.oninput = function () {
        typed[i] = b.value;
        if (typed.every(function (v, n) { return v === String(now(hold)[n]); })) delete fares[hold]; else fares[hold] = typed;
        changed();
      };
      return b;
    }
    function save() {
      var all = Object.keys(fares), bad = all.filter(function (h) { return fares[h].some(function (v) { return whole(v, 0, 1000000) === null; }); })[0];
      if (bad) { no('A fare in ' + rides.holdNames[bad] + ' is a whole number of gold.'); return; }
      if (!all.length) { K.settingsTold('Nothing is changed.'); return; }
      all.forEach(function (h) { K.net('/ride staff all hold-fares ' + h + ' ' + fares[h].join(' ')); });
      fares = {};
    }
    changed();
    var drivers = rides.drivers.filter(function (d) { return !words || [d.name, d.driver, d.hold].join(' ').toLowerCase().indexOf(words) >= 0; });
    K.show(
      K.line(K.search('Find a stop or driver', find, function (t) { find = t; K.draw(true); }), null, count, K.button('Undo', function () { fares = {}; K.draw(true); }), K.button('Save', save)),
      K.beside({wide: 1.3, parts: [K.heading('Drivers'), drivers.length ? K.table(['Stop', 'Driver', 'Runs', {end: true}], drivers.map(function (d) {
        return [[d.name, ' ', el('span', 'dim', d.hold)], d.driver, d.stopped ? el('span', 'bad', 'stopped by staff') : el('span', 'ok', 'running'), [
          K.press('Go to', function () { K.whenLeave(function () { K.net('/to ' + d.name); K.close(''); }); }),
          d.stopped ? K.press('Start', function () { K.net('/ride staff all start ' + d.key); })
            : K.press('Stop', function () { K.confirmChoice('Stop ' + d.driver, 'Nobody rides from ' + d.name + ' till staff start it again.', function () { K.net('/ride staff all stop ' + d.key); }); })
        ]];
      })) : K.none('Nobody by that')]},
      [K.heading('Fares by hold'), K.table(['Hold', 'Same hold', 'Another', 'Ferry', {end: true}], holds.map(function (h) {
        return [rides.holdNames[h], box(h, 0, 'same hold'), box(h, 1, 'another hold'), box(h, 2, 'ferry'),
          rules.holds[h] ? K.press('Use the default', function () { delete fares[h]; K.net('/ride staff all hold-default ' + h); }) : el('span', 'faint', 'default')];
      })), K.tabOf('fee-rules') ? K.line(el('span', 'dim', 'The defaults and shares are on'), K.press('Fares and fees', function () { K.choose('fee-rules'); })) : null]));
  }

  // ------------------------------------------------------- routes and roads --
  var sent = {ship: null, cart: null}, part = 'ship', typed = {};
  var KEY = /^[a-z0-9][a-z0-9:_.-]{0,63}$/, RECORD = /^[0-9a-f]{1,8}:[^:\s][^:\s]{0,95}$/i;
  var WORDS = {
    ship: {word: '/ship', place: 'port', Place: 'Port', Places: 'Ports', route: 'route', Routes: 'Routes, minutes', here: 'Put a ship here', vessels: 'Ships', open: 'a dock'},
    cart: {word: '/cart', place: 'stop', Place: 'Stop', Places: 'Cart stops', route: 'road', Routes: 'Roads, least minutes', here: 'Put a cart here', vessels: 'Carts', open: 'a cart stop'}
  };
  function kindOf(name) { return name === 'cart' ? 'cart' : 'ship'; }
  function nameOf(places, key) { var hit = places.filter(function (p) { return p.key === key; })[0]; return hit ? hit.name : key; }
  function field(key, words, wide, first) {
    var b = el('input');
    b.value = typed[key] === undefined ? first || '' : typed[key]; b.placeholder = words; b.style.width = wide + 'px';
    b.setAttribute('aria-label', words);
    b.oninput = function () { typed[key] = b.value; };
    return b;
  }
  function list(key, words, choices) { return K.pickList(words, choices, typed[key], function (v) { typed[key] = v; K.draw(true); }); }
  function until(d, ms) { return K.left(d.cameAt + ms - (S.ahead || 0), 'there'); }

  function draftCard(d, w) {
    var changes = d.changes || [], strands = d.strands || [], some = changes.length > 0;
    var drop = K.press('Drop the draft', function () { K.net(w.word + ' draft reset'); }, some ? 'bad' : '');
    var confirm = K.press('Confirm', function () {
      K.reasonAction('Confirm ' + changes.length + (changes.length === 1 ? ' change' : ' changes'), function (why) { K.net(w.word + ' confirm ' + d.base + ' ' + why.slice(0, 200)); }, 'They are live once confirmed.');
    }, 'primary');
    drop.disabled = !some; confirm.disabled = !d.canConfirm;
    var card = K.sheet('Draft', '', [some ? K.box('draft-list', changes.map(function (c) { return el('li', '', c); }), 'ol') : null, strands.map(function (s) { return el('div', 'bad', s); })]);
    var name = card.firstChild, rest = name.nextSibling;
    name.classList.add('head');
    card.insertBefore(K.line(name, K.stat(changes.length + (changes.length === 1 ? ' change' : ' changes')), null, drop, confirm), rest);
    return card;
  }

  function placesPart(d, w) {
    var crate = d.crate && d.crate.here ? d.crate : null, free = crate && !crate.dockOf, places = d.draft.ports;
    var rows = places.map(function (p) {
      var live = d.inForce.ports.filter(function (f) { return f.key === p.key; })[0];
      var more = [];
      if (live) more.push([w.here, function () { K.net(w.word + ' add ' + p.key); }]);
      if (free) more.push(['Use the opened crate', function () { K.net(w.word + ' draft crate ' + p.key); }]);
      return [p.name, el('span', 'faint', p.key), p.hold, p.crate ? el('span', 'ok', 'set') : el('span', 'bad', 'no crate'), live ? live.ships.length : 0, [
        more.length ? K.more(p.name, more) : null,
        K.press('Remove', function () { K.net(w.word + ' draft unport ' + p.key); }, 'bad')
      ]];
    });
    function add() {
      var key = plain(typed.key).toLowerCase(), name = plain(typed.name);
      if (!KEY.test(key)) { no('A key is 1 to 64 small letters, digits, : _ . or -, and starts with a letter or digit.'); return; }
      if (!typed.hold) { no('Pick the hold.'); return; }
      if (!name) { no('Give it a name people read.'); return; }
      K.net(w.word + ' draft port ' + key + ' ' + typed.hold + ' ' + name);
      delete typed.key; delete typed.name; delete typed.hold;
    }
    return [K.heading(w.Places), rows.length ? K.table([w.Place, 'Key', 'Hold', 'Crate', w.vessels, {end: true}], rows) : K.none('None yet'),
      el('div', 'lbl', 'The crate you just opened, as a new ' + w.place),
      free ? K.line(field('key', 'key', 120), list('hold', 'Hold', d.holdKeys.map(function (h) { return [h, K.cap(h)]; })), field('name', 'name people read', 150), K.press('Put in the draft', add, 'primary'))
        : K.none(crate ? 'That crate is ' + nameOf(places, crate.dockOf) + '\'s' : 'Open a crate at ' + w.open + ' first, within the last minute')];
  }

  function routesPart(d, w, cart) {
    var places = d.draft.ports, choices = places.map(function (p) { return [p.key, p.name]; });
    function minutes(what, words, now, most) {
      var b = el('input');
      b.type = 'number'; b.min = '1'; b.max = String(most); b.step = '1'; b.value = String(now); b.style.width = '64px';
      b.setAttribute('aria-label', words);
      b.onchange = function () {
        var n = whole(b.value, 1, most);
        if (n === null) { no(words + ': a whole number from 1 to ' + most + '.'); return; }
        K.net(w.word + ' draft ' + what + ' ' + n);
      };
      return b;
    }
    function add() {
      var n = whole(typed.minutes === undefined ? '60' : typed.minutes, 1, 10080);
      if (!typed.from || !typed.to || typed.from === typed.to) { no('Pick two different places.'); return; }
      if (n === null) { no('Minutes are a whole number from 1 to 10080.'); return; }
      K.net(w.word + ' draft route ' + typed.from + ' ' + typed.to + ' ' + n);
      delete typed.from; delete typed.to; delete typed.minutes;
    }
    var rows = d.draft.routes.map(function (r) {
      var live = d.inForce.routes.filter(function (f) { return f.from === r.from && f.to === r.to; })[0] || {}, from = nameOf(places, r.from), to = nameOf(places, r.to);
      return [from, to, minutes('route ' + r.from + ' ' + r.to, from + ' to ' + to + ', minutes', r.minutes, 10080)].concat(cart ? [live.raids || 0] : [],
        [K.press('Remove', function () { K.net(w.word + ' draft unroute ' + r.from + ' ' + r.to); }, 'bad')]);
    });
    return [K.heading(w.Routes), rows.length ? K.table(['From', 'To', 'Minutes'].concat(cart ? ['Raids'] : [], [{end: true}]), rows) : K.none('None yet'),
      cart ? null : [el('div', 'lbl', 'Uncollected cargo to the drop box after'), K.line(minutes('days', 'Days', d.draft.days || 7, 60), el('span', 'dim', 'days'))],
      el('div', 'lbl', 'A new ' + w.route),
      K.line(list('from', 'From', choices), list('to', 'To', choices), field('minutes', 'minutes', 70, '60'), K.press('Put in the draft', add, 'primary')),
      cart ? [K.heading('On the road'), d.onRoad && d.onRoad.length ? K.table(['Cart', 'Road', 'Driver', 'Raids', 'Left', {end: true}], d.onRoad.map(function (c) {
        return [c.id, c.from + ' to ' + c.to, c.driver ? c.driverName || 'somebody' : el('span', 'bad', 'gone'), c.raids || 0, c.dueMs > 0 ? until(d, c.dueMs) : 'road done',
          K.twice('Bring it in', 'Press again to bring it in', function () { K.net('/cart bring ' + c.id); })];
      })) : K.none('No cart is on the road')] : null];
  }

  function shipsPart(d) {
    return [K.heading('Move a ship'), d.ships.length ? K.table(['Ship', 'At', 'Lines', 'To', {end: true}], d.ships.map(function (s) {
      // A ship at sea is never sent back where it left (trade-cargo's amend).
      var others = d.inForce.ports.filter(function (p) { return p.key !== (s.bound || s.port) && p.key !== s.left; }).map(function (p) { return [p.key, p.name]; }), key = 'ship ' + s.id;
      return [s.id, s.to ? el('span', '', 'at sea, ' + s.from + ' to ' + s.to) : s.at, s.max ? s.used + ' of ' + s.max : '', others.length ? list(key, 'Pick a port', others) : '',
        others.length ? K.press('Move it', function () {
          if (!typed[key]) { no('Pick where ' + s.id + ' goes.'); return; }
          K.net('/ship move ' + s.id + ' ' + typed[key]); delete typed[key];
        }) : null];
    })) : K.none('No ships')];
  }
  function crewPart(d) {
    var places = d.draft.ports;
    return [K.heading('Crew, by route'), d.draft.routes.length ? K.table(['Route', 'Crew', {end: true}], d.draft.routes.map(function (r) {
      var refs = r.crewRefs || [], key = 'crew ' + r.from + ' ' + r.to;
      function set(next) { K.net('/ship draft crew ' + r.from + ' ' + r.to + (next.length ? ' ' + next.join(' ') : '')); }
      return [nameOf(places, r.from) + ' to ' + nameOf(places, r.to), refs.length ? refs.map(function (ref) {
        var out = K.press('\u00d7', function () { set(refs.filter(function (x) { return x !== ref; })); });
        out.setAttribute('aria-label', 'Take ' + ref + ' off the crew');
        return K.box('tag', [ref + ' ', out], 'span');
      }) : el('span', 'faint', 'nobody'), [field(key, 'record of a person', 170), K.press('Add', function () {
        var ref = plain(typed[key]);
        if (!RECORD.test(ref)) { no('The person\'s record in full, like 1a2b3:Skyrim.esm.'); return; }
        delete typed[key]; set(refs.concat(ref));
      })]];
    })) : K.none('No routes yet')];
  }
  /* What a stop left half handed out (#4885): the ship waits till staff have looked in the person's pack. */
  function waitingPart(d) {
    return [K.heading('Being handed out'), d.waiting && d.waiting.length ? K.table(['What', 'From', 'To', 'When', {end: true}], d.waiting.map(function (p) {
      function settle(how) { return function () { K.net('/ship settle ' + p.hold + ' ' + p.out + ' ' + how); }; }
      return [p.count + ' ' + p.item, p.hold, p.to, el('span', 'dim', K.day(p.at)), [K.press('They have it', settle('have')), K.press('Put it back aboard', settle('back'))]];
    })) : K.none('Nothing')];
  }
  function takenPart(ship, cart) {
    var all = (ship ? ship.taken : []).concat(cart ? cart.taken || [] : []).sort(function (a, b) { return b.at - a.at; });
    return [K.heading('Taken from a ship or a cart'), all.length ? K.table(['When', 'What', 'From', 'By'], all.map(function (t) { return [el('span', 'dim', K.day(t.at)), t.count + ' ' + t.item, t.hold, t.by]; })) : K.none('Nothing')];
  }

  function routesView() {
    var o = K.officePage() || {}, kind = kindOf(part), w = WORDS[kind], d = sent[kind];
    var parts = [['ship', 'Ports and routes', o.ships], ['cart', 'Cart stops and roads', o.carts], ['move', 'Move a ship', o.ships], ['crew', 'Crew', o.ships], ['out', 'Being handed out', o.ships], ['taken', 'Taken', true]]
      .filter(function (p) { return p[2]; });
    if (!parts.some(function (p) { return p[0] === part; })) { part = parts[0][0]; routesView(); read(); return; }
    var body = !d && part !== 'taken' ? K.none('Reading\u2026')
      : part === 'move' ? shipsPart(d) : part === 'crew' ? crewPart(d) : part === 'out' ? waitingPart(d) : part === 'taken' ? takenPart(sent.ship, sent.cart)
        : K.beside({wide: 1.2, parts: placesPart(d, w)}, routesPart(d, w, kind === 'cart'));
    K.show(K.line(K.chips(parts, part, function (p) { part = p; typed = {}; K.draw(true); read(); })), d && ['ship', 'cart', 'crew'].indexOf(part) >= 0 ? draftCard(d, w) : null, body);
  }

  function ask(t) {
    if (!t || t.key !== RIDES && t.key !== ROUTES) return false;
    if (t.key === RIDES) K.net('/ride staff all'); else read();
    return true;
  }
  /* The ships and the carts are two registers and answer on one line, so one is asked for once the other is here. */
  function read() {
    var o = K.officePage() || {}, missing = (part === 'taken' ? ['ship', 'cart'] : [kindOf(part)]).filter(function (k) { return o[k + 's'] && !sent[k]; })[0];
    if (missing) K.net(WORDS[missing].word + ' staff');
  }
  function done(t) {
    if (t && t.key === ROUTES) { if (sent.ship) K.net('/ship close'); if (sent.cart) K.net('/cart close'); }
    rides = null; sent = {ship: null, cart: null}; typed = {}; fares = {};
  }
  K.css('#' + K.ID + ' .draft-list{margin:0 0 0 20px;padding:0}');
  K.page({
    name: 'transport', tools: {ships: routesView, carts: ridesView},
    chosen: ask, opened: ask, left: done, closed: function (wasShown, t) { if (wasShown) done(t); },
    dirty: function () { return S.tab === RIDES && Object.keys(fares).length > 0; },
    discard: function () { fares = {}; },
    api: {
      setStaffRides: function (d) { if (!up(RIDES)) return; rides = d; said(d); K.draw(true); },
      setStaffRoutes: function (d) {
        if (!up(ROUTES)) return;
        d.cameAt = Date.now();
        sent[kindOf(d.kind)] = d; said(d); K.draw(true); read();
      }
    }
  });
})();
