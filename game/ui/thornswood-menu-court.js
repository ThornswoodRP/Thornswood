'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, a hold's court: Seats, Guards, Taxes, and the Board with the court's
  proclamations. What it shares with every group (Coffer, Events and Chat too)
  is thornswood-menu-group.js; the server's half is game/gamemode/courts.ts.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state, G = K.groups;
  var el = K.el, add = G.add, button = G.button, bar = G.bar, table = G.table, form = G.form, value = G.value;
  var COURT = ['court'];
  var DAY = 86400000;

  function no(text) { S.status = text; S.statusKind = 'no'; K.drawFoot(); }
  function whole(text) { text = String(text).trim(); return /^\d+$/.test(text) ? Number(text) : NaN; }

  /* Somebody in the world, picked from a list: two of one name are told apart by their number. */
  function picker(row, f, label, taken) {
    var list = (row.offer || []).filter(function (p) { return taken.indexOf(p.pid) < 0; });
    if (!list.length) return null;
    var who = document.createElement('select');
    who.className = 'g-in'; who.setAttribute('aria-label', label); who.setAttribute('data-field', 'who');
    list.forEach(function (p) { var o = el('option', '', p.name + ', ' + p.pid); o.value = String(p.pid); who.appendChild(o); });
    if (list.some(function (p) { return p.pid === f.who; })) who.value = String(f.who);
    who.onchange = function () { f.who = Number(who.value); };
    return who;
  }
  function pickCard(row, name, title, taken, go) {
    var f = form(row, name), who = picker(row, f, title, taken);
    function shut() { G.shut(row, name); G.redraw(); }
    return add(el('div', 'g-form'), bar(el('span', 'g-dim', title), who || G.none('Nobody else is in the world.'),
      who ? button('Name them', 'main', function () { go(Number(who.value)); shut(); }) : null, button('Back', '', shut)));
  }
  function pids(held) { return held.map(function (h) { return h.pid; }); }

  // ---------------------------------------------------------------- Seats --
  function drawSeats(row) {
    var f = form(row, 'seat');
    G.head(row);
    var open = row.names && row.seats.filter(function (s) { return s.seat === f.seat; })[0];
    if (open) {
      S.elBody.appendChild(pickCard(row, 'seat', open.label, pids(open.held), function (pid) { G.send('seat', row, open.seat, pid); }));
    }
    var lines = [], me = Number((G.view() || {}).profile);
    row.seats.forEach(function (s) {
      function pick(text) { return button(text, 'small', function () { f.seat = f.seat === s.seat ? '' : s.seat; delete f.who; G.redraw(); }); }
      var gives = row.names && s.give;
      s.held.forEach(function (h) {
        var tools = [];
        if (gives && !s.many) tools.push(pick('Change'));
        if (row.names && s.seat !== 'jarl') {
          tools.push(button('Remove', 'small bad', function () {
            K.confirmChoice('Remove ' + h.name, 'They are no longer ' + s.label + '.', function () { G.send('unseat', row, s.seat, h.pid); });
          }));
        }
        lines.push([s.label, [h.name, h.pid === me ? ' (you)' : '', h.chosen === false ? el('span', 'g-dim', ' \u00b7 no character holds it yet') : ''], String(h.pid), tools]);
      });
      if (!s.held.length || (s.many && gives)) {
        lines.push([s.label, s.held.length ? '' : el('span', 'g-faint', 'empty'), '', gives ? pick('Name somebody') : '']);
      }
    });
    S.elBody.appendChild(table(['Seat', 'Held by', 'Number', ''], lines));
  }

  // --------------------------------------------------------------- Guards --
  function drawGuards(row) {
    var f = form(row, 'guard'), me = Number((G.view() || {}).profile);
    var mine = row.guards.filter(function (g) { return g.pid === me; })[0];
    G.head(row,
      row.onGuard ? button(mine && mine.since ? 'End shift' : 'Start shift', mine && mine.since ? '' : 'main', function () { G.send('shift', row, !(mine && mine.since)); }) : null,
      row.names ? button('Add a guard', '', function () { f.open = !f.open; G.redraw(); }) : null);
    if (row.names && f.open) {
      S.elBody.appendChild(pickCard(row, 'guard', 'Guard', pids(row.guards), function (pid) { G.send('guard', row, pid); }));
    }
    if (!row.guards.length) { S.elBody.appendChild(G.none('No guards.')); return; }
    S.elBody.appendChild(table(['Guard', 'Number', 'Rank', 'Shift', 'This week', ''], row.guards.map(function (g) {
      var rank = g.rank;
      if (row.names) {
        rank = document.createElement('select'); rank.className = 'g-in'; rank.setAttribute('aria-label', 'Rank of ' + g.name);
        row.ranks.forEach(function (r) { rank.appendChild(el('option', '', r)); });
        rank.value = g.rank;
        rank.onchange = function () { G.send('rank', row, g.pid, rank.value); };
      }
      return [g.name, String(g.pid), rank, g.since ? el('span', 'g-ok', 'on since ' + G.when(g.since)) : el('span', 'g-faint', 'off'), g.hours + ' h',
        row.names ? button('Remove', 'small bad', function () {
          K.confirmChoice('Remove ' + g.name, 'They are no longer a guard here.', function () { G.send('unguard', row, g.pid); });
        }) : ''];
    })));
  }

  // ---------------------------------------------------------------- Taxes --
  // Each tax: its key, its name, what it is counted in, and its name in the limits, where staff set one for buildings and plots.
  var TAXES = [['stalls', 'Stall sales', '%', 'Stall sales'], ['guild', 'Sales to guild traders', '%', 'Guild sales'],
    ['building', 'A claimed building, a week', 'gold', 'Buildings, plots'], ['farm', 'A farm plot, a week', 'gold', '']];
  var FARES = ['Carriage, same hold', 'Carriage, another hold', 'Ferry'];
  function drawTaxes(row) {
    var t = row.taxes, f = form(row, 'taxes'), ff = form(row, 'fares');
    G.head(row);
    var cols = el('div', 'g-cols'), left = el('div'), right = el('div'), fares = t.fares && t.fares.set ? t.fares.now : null;
    function dim(text) { return el('span', 'g-dim', text); }
    /* One Save for both lists. A list is sent only when a number in it was changed. */
    function save() {
      var want = {}, i;
      for (i = 0; t.set && i < TAXES.length; i++) {
        var k = TAXES[i][0], n = whole(value(f, k, t.rates[k])), l = t.limits[k];
        if (!(n >= l[0] && n <= l[1])) { no(TAXES[i][1] + ': ' + l[0] + ' to ' + l[1] + '.'); return; }
        want[k] = n;
      }
      var fare = (fares || []).map(function (now, at) { return whole(value(ff, 'fare' + at, now)); });
      if (!fare.every(function (gold) { return gold > 0; })) { no('A fare is a whole number of gold, 1 or more.'); return; }
      var taxed = t.set && TAXES.some(function (x) { return want[x[0]] !== t.rates[x[0]]; });
      var fared = fare.some(function (gold, at) { return gold !== fares[at]; });
      if (taxed) G.send('taxes', row, want);
      if (fared) G.send('fares', row, fare);
      f.v = {}; ff.v = {};
      if (!taxed && !fared) G.redraw();
    }
    add(left, G.heading('Taxes'), table(['', '', ''], TAXES.map(function (x) {
      var k = x[0];
      return [x[1], t.set ? G.input(f, k, t.rates[k], x[1], { width: 70, type: 'number', enter: save }) : String(t.rates[k]), dim(x[2])];
    })));
    if (t.fares) {
      add(left, G.heading('Fares leaving ' + row.where), table(['', '', ''], FARES.map(function (label, i) {
        return [label, fares ? G.input(ff, 'fare' + i, fares[i], label, { width: 64, type: 'number', enter: save }) : String(t.fares.now[i]), dim('gold, staff default ' + t.fares.usual[i])];
      })));
    }
    if (t.set || fares) left.appendChild(bar(button('Save', 'main', save)));
    add(right, G.heading('Limits staff set'), G.kv(TAXES.filter(function (x) { return x[3]; }).map(function (x) {
      var l = t.limits[x[0]];
      return [x[3], l[0] + ' to ' + l[1] + (x[2] === '%' ? '%' : ' gold')];
    })), G.heading('Taxes owed'), t.owed.length
      ? table(['Who', 'Gold'], t.owed.map(function (o) { return [o.name, o.gold.toLocaleString('en-US')]; }))
      : G.none('Nobody owes any.'));
    S.elBody.appendChild(add(cols, left, right));
  }

  // ---------------------------------------------------------------- Board --
  var STAYS = [[0, 'Until taken down'], [7, '7 days'], [30, '30 days']];
  function down(until) {
    if (!until) return 'until taken down';
    var h = Math.max(1, Math.ceil((until - Date.now()) / 3600000));
    return 'comes down in ' + (h >= 48 ? Math.floor(h / 24) + ' days' : h + (h === 1 ? ' hour' : ' hours'));
  }
  function drawProclamations(row) {
    var f = form(row, 'proclaim'), cols = el('div', 'g-cols'), left = el('div'), right = null;
    left.style.flex = '1.4';
    if (row.posts.length) {
      var pins = el('div', 'g-pins g-wood'); pins.style.gridTemplateColumns = 'repeat(2,minmax(0,1fr))';
      row.posts.forEach(function (p) {
        var pin = add(el('div', 'g-pin'), el('b', '', p.title), el('div', '', p.text), el('small', '', (p.by ? p.by + ', ' : '') + G.when(p.at) + ' \u00b7 ' + down(p.until)));
        if (row.proclaims) {
          pin.appendChild(button('Take down', 'small', function () {
            K.confirmChoice('Take this proclamation down', p.title, function () { G.send('takedown', row, p.at); });
          }));
        }
        pins.appendChild(pin);
      });
      left.appendChild(pins);
    } else left.appendChild(G.none(row.board ? 'None.' : 'This hold has no board.'));
    if (row.proclaims) {
      right = el('div');
      var stays = STAYS.some(function (d) { return d[0] === f.days; }) ? f.days : 0;
      add(right, G.heading('Post a proclamation'),
        bar(G.input(f, 'title', '', 'Heading', { width: 260, max: 60, hint: 'Heading' })),
        G.input(f, 'text', '', 'What it says', { lines: true, max: 600, hint: 'What it says' }),
        el('div', 'lbl', 'Stays up'),
        bar.apply(null, STAYS.map(function (d) { return G.chip(d[1], stays === d[0], function () { f.days = d[0]; G.redraw(); }); })),
        bar(button('Post it', 'main', function () {
          var title = String(value(f, 'title', '')).trim(), text = String(value(f, 'text', '')).trim();
          if (!title || !text) { no('A proclamation needs a heading and a text.'); return; }
          G.send('proclaim', row, title, text, stays); G.shut(row, 'proclaim'); G.redraw();
        })));
    }
    S.elBody.appendChild(add(cols, left, right));
    var notes = G.heading('The court\'s own notes');
    S.elBody.appendChild(notes);
  }

  function reads(r) { return r.read !== false && Array.isArray(r.seats); }
  K.groupTab({ name: 'seats', label: 'Seats', kinds: COURT, shows: reads, draw: drawSeats });
  K.groupTab({ name: 'guards', label: 'Guards', kinds: COURT, shows: reads, draw: drawGuards });
  K.groupTab({ name: 'taxes', label: 'Taxes', kinds: COURT, shows: function (r) { return !!r.taxes; }, draw: drawTaxes });
  K.groupTab({ name: 'board', label: 'Board', kinds: COURT, shows: function (r) { return Array.isArray(r.notes) && Array.isArray(r.posts); },
    draw: function (row) { G.drawBoard(row, drawProclamations, 'Proclamations on the ' + row.where + ' board'); } });
})();
