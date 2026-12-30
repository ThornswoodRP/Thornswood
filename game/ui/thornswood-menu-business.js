'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, a business or a faction: Overview, People, Roles and Prices. What it
  shares with every group is thornswood-menu-group.js; the server's half is
  game/gamemode/groups.ts. Also New group, for somebody who may start one, and
  staff's lists of every business and faction and of every court, which open
  the same pages.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state, G = K.groups;
  var el = K.el, cap = K.cap, add = G.add, button = G.button, bar = G.bar, table = G.table, form = G.form, value = G.value;

  // What a role can hold, in the order the server lists it (PERMS in groups.ts), and what each is called here.
  var PERMS = [['Read', 'Read'], ['Speak', 'Speak'], ['Prices', 'Prices'], ['Invite', 'Invite'], ['Roles', 'Roles'], ['Coffer', 'See coffer'],
               ['Gold', 'Take gold'], ['Storage', 'Storage'], ['Board', 'Board'], ['Events', 'Events'], ['Look', 'Look'], ['Officer', 'Discord Officer']];
  // Fourteen dyes for a group's colours; any other is typed.
  var DYES = ['#d9b25f', '#8a6a34', '#1b1408', '#e9e2d0', '#8f9aa3', '#2c3642', '#3c5a3a', '#7ea05a', '#2f6f7a', '#3b5f96', '#6a4c8f', '#8f3a3a', '#c4622d', '#b98aa0'];
  var TAKING = [['invite', 'By invite'], ['ask', 'Anybody may ask'], ['closed', 'Closed']];

  function no(text) { S.status = text; S.statusKind = 'no'; K.drawFoot(); }

  /* A line about a faction that is asked for, which is no group yet. */
  function lineOf() { return K.net('/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments))); }

  // ------------------------------------------------------------- Overview --
  function drawOverview(row) {
    var f = form(row, 'look'), look = row.look, cols = el('div', 'g-cols'), left = el('div'), right = el('div');
    left.style.flex = '1.3';
    function now(name, was) { return value(f, name, was); }
    function set(name, v, was) { if (v === was) delete f.v[name]; else f.v[name] = v; G.redraw(); }
    var colours = [0, 1, 2].map(function (i) { return now('c' + i, look.colours[i]); });
    var seen = { key: row.key, name: now('name', row.name), kind: row.kind,
      look: { letter: now('letter', look.letter), sigil: now('sigil', look.sigil), colours: colours } };
    var preview = el('div', 'card');
    function drawPreview() {
      preview.textContent = '';
      seen.name = now('name', row.name); seen.look.letter = now('letter', look.letter);
      preview.style.cssText = 'align-items:center;text-align:center;padding:26px';
      var title = el('div', '', seen.name); title.style.cssText = 'font:max(12px,calc(var(--size) + 7px)) var(--head);color:var(--bright);overflow-wrap:anywhere';
      var foot = el('div', 'g-faint', (row.town ? row.town + ' \u00b7 ' : '') + 'owned by ' + row.ownerName); foot.style.fontSize = '12px';
      add(preview, G.logo(seen, 84), title, now('motto', look.motto) ? el('div', 'g-dim', now('motto', look.motto)) : null, foot);
    }
    drawPreview();

    var facts = [];
    facts.push(['Name', G.input(f, 'name', row.name, 'Name', { width: 280, max: 60, changed: drawPreview })]);
    // A founded faction's new name is with staff, or came back from them (game/gamemode/founding.ts).
    if (row.newName) {
      facts.push(['', bar(el('span', row.newName.state === 'staff' ? 'g-dim' : 'g-bad', row.newName.state === 'staff' ? row.newName.name + ' is with staff' : 'Staff refused ' + row.newName.name + ': ' + row.newName.why),
        button(row.newName.state === 'staff' ? 'Take Back' : 'Clear', 'small', function () { lineOf('takeback', row.newName.id); }))]);
    }
    // A place it asked staff for (founding.ts, askPlace).
    (row.places || []).forEach(function (p) {
      facts.push(['', bar(el('span', 'g-dim', p.name + ' is with staff'), button('Take Back', 'small', function () { lineOf('takeback', p.id); }))]);
    });
    facts.push(['Short name', G.input(f, 'short', look.short, 'Short name', { width: 130, max: 16 })]);
    facts.push(['Motto', G.input(f, 'motto', look.motto, 'Motto', { width: 380, max: 80, changed: drawPreview })]);
    var letter = G.input(f, 'letter', look.letter, 'Letter', { width: 40, max: 1, hint: row.name.charAt(0), changed: drawPreview });
    var pick = el('div', 'g-bar'); pick.style.margin = '8px 0';
    var small = G.logo(seen);
    add(pick, small, button('Pick a sigil', 'small', function () { f.sigils = !f.sigils; G.redraw(); }), el('span', 'g-dim', 'Letter'), letter);
    facts.push(['Logo', pick]);
    if (f.sigils) {
      var grid = el('div', 'g-bar');
      grid.appendChild(G.chip('None', !seen.look.sigil, function () { set('sigil', '', look.sigil); }));
      G.sigils.forEach(function (name) {
        var b = G.chip('', seen.look.sigil === name, function () { f.sigils = false; set('sigil', name, look.sigil); });
        b.setAttribute('aria-label', cap(name)); b.title = cap(name);
        b.style.cssText = 'padding:2px;height:auto;border-radius:8px';
        b.appendChild(G.logo({ name: row.name, look: { sigil: name, colours: colours } }, 40));
        grid.appendChild(b);
      });
      facts.push(['', grid]);
    }
    var logo = row.logo || {}, said = { asked: 'Send it with /logo in Discord', sent: 'Staff have it', refused: 'Staff refused it' }[logo.state];
    var picture = bar(button(logo.has || logo.state ? 'Send another' : 'Send a picture', 'small', function () { G.send('logo', row); }),
      logo.has || logo.state === 'asked' || logo.state === 'sent' ? button('Remove', 'small bad', function () { G.send('logooff', row); }) : null,
      said ? el('span', logo.state === 'refused' ? 'g-bad' : 'g-dim', said) : null);
    facts.push(['Picture', picture]);
    var swatches = el('div', 'g-bar');
    ['Colour one', 'Colour two', 'Colour of the mark'].forEach(function (label, i) {
      var c = el('button', 'g-swatch' + (f.mix === i ? ' on' : ''));
      c.style.background = colours[i]; c.setAttribute('aria-label', label); c.title = label;
      c.onclick = function () { f.mix = f.mix === i ? -1 : i; delete f.v.hex; G.redraw(); };
      swatches.appendChild(c);
    });
    facts.push(['Colours', swatches]);
    if (f.mix >= 0) {
      var i = f.mix, dyes = el('div', 'g-bar'), take = function (v) { f.mix = -1; delete f.v.hex; set('c' + i, v, look.colours[i]); };
      DYES.forEach(function (v) {
        var d = el('button', 'g-swatch' + (colours[i] === v ? ' on' : ''));
        d.style.background = v; d.setAttribute('aria-label', v); d.onclick = function () { take(v); };
        dyes.appendChild(d);
      });
      dyes.appendChild(G.input(f, 'hex', colours[i], 'Any colour, as #rrggbb', { width: 90, max: 7, enter: function () {
        var v = String(value(f, 'hex', colours[i])).trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(v)) take(v); else no('A colour is # and six of 0 to 9 and a to f.');
      } }));
      facts.push(['', dyes]);
    }
    var hall = document.createElement('select'); hall.className = 'g-in'; hall.setAttribute('aria-label', 'Hall');
    [{ cell: '', name: 'None' }].concat(row.halls || []).forEach(function (h) {
      var o = el('option', '', h.name + (h.town ? ', ' + h.town : '')); o.value = h.cell; hall.appendChild(o);
    });
    hall.value = now('hall', row.hallCell || '');
    hall.onchange = function () { set('hall', hall.value, row.hallCell || ''); };
    facts.push(['Hall', hall]);
    var taking = el('div', 'g-bar');
    TAKING.forEach(function (t) { taking.appendChild(G.chip(t[1], now('taking', row.taking) === t[0], function () { set('taking', t[0], row.taking); })); });
    facts.push(['Taking people', taking]);

    var save = button('Save', 'main', function () {
      var name = String(now('name', row.name)).trim();
      if (!name) { no('A name first.'); return; }
      G.send('look', row, { name: name, short: now('short', look.short), motto: now('motto', look.motto), letter: now('letter', look.letter),
        sigil: now('sigil', look.sigil), colours: colours, hall: now('hall', row.hallCell || ''), taking: now('taking', row.taking) });
      f.v = {};
    });
    if (row.frozen) S.elBody.appendChild(el('p', 'g-bad', 'Frozen, the owner no longer holds Business Owner in Discord.'));
    add(left, G.heading('Name and look'), K.table(['', ''], facts), bar(save, el('span', 'g-sp'), row.owner ? button('Disband', 'bad', function () {
      K.confirmChoice('Disband ' + row.name, 'Everybody in it is let go. The coffer\'s chest keeps what is in it.', function () { G.send('disband', row); });
    }) : null));
    add(right, G.heading('How others see it'), preview);
    S.elBody.appendChild(add(cols, left, right));
  }

  // --------------------------------------------------------------- People --
  function drawPeople(row) {
    var f = form(row, 'invite'), me = Number((G.view() || {}).profile);
    G.head(row, row.invite ? button('Invite somebody near you', f.open ? '' : 'main', function () { f.open = !f.open; G.redraw(); }) : null);
    if (row.invite && f.open) {
      var card = el('div', 'g-form'), near = row.near || [];
      card.appendChild(near.length ? bar.apply(null, near.map(function (p) {
        return button(p.name, '', function () { f.open = false; G.send('invite', row, p.id); G.redraw(); });
      })) : G.none('Nobody is near you.'));
      S.elBody.appendChild(card);
    }
    S.elBody.appendChild(table(['Person', 'Number', 'Role', 'Here', ''], row.people.map(function (p) {
      var role = p.owner ? K.dot('gold', p.role) : p.role, tools = [];
      if (row.canRoles && !p.owner) {
        role = document.createElement('select'); role.className = 'g-in'; role.setAttribute('aria-label', 'Role of ' + p.name);
        row.roles.forEach(function (r) { var o = el('option', '', r.name); o.disabled = r.locked && r.name !== p.role; role.appendChild(o); });
        role.value = p.role;
        role.disabled = row.roles.some(function (r) { return r.name === p.role && r.locked; });
        role.onchange = function () { G.send('role', row, p.pid, role.value); };
      }
      if (row.staff && !row.follows && !p.owner) {
        tools.push(button('Make owner', 'small', function () {
          K.confirmChoice('Make ' + p.name + ' the owner', row.name + ' is theirs from now on.', function () { G.send('hand', row, p.pid); });
        }));
      }
      if (row.canHand && !row.staff && !p.owner && p.pid !== me) {
        tools.push(button('Hand Over', 'small', function () {
          K.confirmChoice('Hand Over ' + row.name, p.name + ' leads it once they say yes.', function () { G.send('handover', row, p.pid); });
        }, !p.on));
      }
      if (p.pid === me && row.leave) {
        tools.push(button('Leave', 'small bad', function () { K.confirmChoice('Leave ' + row.name, 'Somebody in it has to ask you back.', function () { G.send('leave', row); }); }));
      } else if (row.canRemove && !p.owner && p.pid !== me) {
        tools.push(button('Remove', 'small bad', function () { K.confirmChoice('Remove ' + p.name, 'They are out of ' + row.name + ' at once.', function () { G.send('remove', row, p.pid); }); }));
      }
      return [p.name, String(p.pid), role, p.on ? el('span', 'g-ok', 'Here') : el('span', 'g-faint', G.ago(p.left)), tools];
    })));
    if (row.asked && row.asked.length) {
      var asked = G.heading('Asked'); 
      add(S.elBody, asked, table(['Person', 'Asked', ''], row.asked.map(function (a) {
        return [a.name, G.ago(a.at), button('Take back', 'small', function () { G.send('unask', row, a.pid); })];
      })));
    }
  }

  // ---------------------------------------------------------------- Roles --
  function drawRoles(row) {
    var f = form(row, 'role');
    function shutForm() { G.shut(row, 'role'); G.redraw(); }
    function save() {
      var name = String(value(f, 'name', '')).trim();
      if (!name) { no('A name first.'); return; }
      if (f.rename) G.send('renamerole', row, f.rename, name); else G.send('newrole', row, name);
      shutForm();
    }
    G.head(row, button('New role', f.open ? '' : 'main', function () { f.open = !f.open || !!f.rename; f.rename = ''; f.v = {}; G.redraw(); }));
    if (f.open) {
      S.elBody.appendChild(add(el('div', 'g-form'), bar(el('span', 'g-dim', f.rename ? 'Rename ' + f.rename : 'New role'),
        G.input(f, 'name', '', 'Name of the role', { width: 200, max: 60, enter: save }), button(f.rename ? 'Rename' : 'Make it', 'main', save), button('Back', '', shutForm))));
    }
    // The Officer role in Discord is a named faction's; a business and a founded faction have none.
    var perms = PERMS.filter(function (p) { return p[0] !== 'Officer' || (row.kind === 'faction' && !row.founded); });
    var heads = ['Role'].concat(perms.map(function (p) { return [p[1], 'c']; }), ['']);
    var lines = [['Owner'].concat(perms.map(function () { return el('span', 'g-ok', '\u2713'); }), [''])];
    row.roles.forEach(function (r) {
      lines.push([r.name].concat(perms.map(function (p) {
        var on = r.perms.indexOf(p[0]) >= 0;
        // Shut before a press the server would refuse: a role out of reach, and a permission they do not hold (#4304).
        return G.toggle(r.name + ', ' + p[1], on, function () {
          G.send('perms', row, r.name, on ? r.perms.filter(function (x) { return x !== p[0]; }) : r.perms.concat(p[0]));
        }, r.locked || row.grant.indexOf(p[0]) < 0);
      }), [button('Rename', 'small', function () { f.open = true; f.rename = r.name; f.v = {}; G.redraw(); }, r.locked)]));
    });
    S.elBody.appendChild(table(heads, lines));
  }

  // --------------------------------------------------------------- Prices --
  function priceOf(text) { text = String(text).trim(); return text === '' ? '-' : /^\d+$/.test(text) ? text : null; }
  function drawPrices(row) {
    var f = form(row, 'prices'), fresh = form(row, 'price'), may = row.canPrices && !row.frozen;
    function shown(n) { return n == null ? '' : String(n); }
    function saveAll() {
      var lines = [];
      for (var i = 0; i < row.priceList.length; i++) {
        var p = row.priceList[i], buy = priceOf(value(f, 'buy:' + p.name, shown(p.buy))), sell = priceOf(value(f, 'sell:' + p.name, shown(p.sell)));
        if (buy === null || sell === null) { no('A price is a whole number of gold.'); return; }
        if (K.own(f.v, 'buy:' + p.name) || K.own(f.v, 'sell:' + p.name)) lines.push([p.name, buy, sell]);
      }
      lines.forEach(function (l) { G.send('price', row, l[0], l[1], l[2]); });
      f.v = {};
    }
    function addLine() {
      var item = String(value(fresh, 'item', '')).trim(), buy = priceOf(value(fresh, 'buy', '')), sell = priceOf(value(fresh, 'sell', ''));
      if (!item) { no('Which item?'); return; }
      if (buy === null || sell === null) { no('A price is a whole number of gold.'); return; }
      G.send('price', row, item, buy, sell); G.shut(row, 'price'); G.redraw();
    }
    G.head(row,
      may ? button('Add a line', '', function () { fresh.open = !fresh.open; G.redraw(); }) : null,
      may && row.priceList.length ? button('Save', '', saveAll) : null,
      may ? button('Submit at a hold\'s box', 'main', function () { G.send('submit', row); }, !row.atBoard || !row.priceList.length) : null);
    if (may && fresh.open) {
      S.elBody.appendChild(add(el('div', 'g-form'), bar(G.input(fresh, 'item', '', 'Item', { width: 240, max: 80, hint: 'Item', enter: addLine }),
        G.input(fresh, 'buy', '', 'We buy at', { width: 110, type: 'number', hint: 'We buy at', enter: addLine }),
        G.input(fresh, 'sell', '', 'We sell at', { width: 110, type: 'number', hint: 'We sell at', enter: addLine }),
        button('Add', 'main', addLine), button('Back', '', function () { G.shut(row, 'price'); G.redraw(); }))));
    }
    if (!row.priceList.length) { S.elBody.appendChild(G.none('No prices yet.')); }
    else {
      S.elBody.appendChild(table(['Item', 'We buy at', 'We sell at', ''], row.priceList.map(function (p) {
        function box(side, n) {
          return may ? G.input(f, side + ':' + p.name, shown(n), (side === 'buy' ? 'We buy ' : 'We sell ') + p.name + ' at', { width: 70, type: 'number', enter: saveAll }) : shown(n);
        }
        return [p.name, box('buy', p.buy), box('sell', p.sell), may ? button('Remove', 'small bad', function () { G.send('unprice', row, p.name); }) : ''];
      })));
    }
    if (row.submitted.length) S.elBody.appendChild(add(el('p', 'g-dim'), document.createTextNode('In the box of ' + row.submitted.map(cap).join(', '))));
  }

  var BOOK = ['book'];
  // ------------------------------ Hauls and Ships, the Trading Company's own --
  var hauls = 'Open';
  function drawHauls(row) {
    var all = row.company.hauls, is = {
      Open: function (h) { return !h.taken; }, Mine: function (h) { return h.mine; }, All: function () { return true; }
    };
    G.head(row);
    var pick = bar();
    Object.keys(is).forEach(function (k) {
      pick.appendChild(G.chip(k + ' ' + all.filter(is[k]).length, hauls === k, function () { hauls = k; G.redraw(); }));
    });
    S.elBody.appendChild(pick);
    var now = all.filter(is[hauls]);
    S.elBody.appendChild(now.length ? table(['Cargo', 'From', 'To', 'Pay', 'Posted', 'Hauler'], now.map(function (h) {
      return [h.what, h.from, h.to, h.pay.toLocaleString('en-US'), G.ago(h.at), h.mine ? 'You' : h.by || (h.taken ? 'Taken' : 'Open')];
    })) : G.none('No hauls.'));
  }
  function drawShips(row) {
    var c = row.company;
    G.head(row);
    S.elBody.appendChild(c.ships.length ? table(['Ship', 'Where', 'Arrives', 'Cargo'], c.ships.map(function (s) {
      return [s.id, s.to ? 'Sailing to ' + s.to : s.at, s.to ? G.when(s.arrives) : '', s.used + ' of ' + s.max];
    })) : G.none('No ships.'));
    if (!c.routes.length) return;
    S.elBody.appendChild(G.heading('Routes'));
    S.elBody.appendChild(table(['From', 'To', 'Voyage'], c.routes.map(function (r) { return [r.from, r.to, r.minutes + ' min']; })));
  }

  K.groupTab({ name: 'overview', label: 'Overview', kinds: BOOK, shows: function (r) { return !!r.canLook; }, draw: drawOverview });
  K.groupTab({ name: 'people', label: 'People', kinds: BOOK, shows: function (r) { return !!r.read; }, draw: drawPeople });
  K.groupTab({ name: 'roles', label: 'Roles', kinds: BOOK, shows: function (r) { return !!r.canRoles; }, draw: drawRoles });
  K.groupTab({ name: 'prices', label: 'Prices', kinds: BOOK, shows: function (r) { return !!r.read; }, draw: drawPrices });
  K.groupTab({ name: 'hauls', label: 'Hauls', kinds: BOOK, shows: function (r) { return !!r.company; }, draw: drawHauls });
  K.groupTab({ name: 'ships', label: 'Ships', kinds: BOOK, shows: function (r) { return !!r.company; }, draw: drawShips });

  // ------------------------------------------------------------ New group --
  var NEW = { key: 'new' };
  function drawNew() {
    var can = (G.view() || {}).can || {}, f = form(NEW, 'found');
    var kind = f.kind && can[f.kind] ? f.kind : can.business ? 'business' : 'faction';
    function start() {
      var name = String(value(f, 'name', '')).trim();
      if (!name) { no('A name first.'); return; }
      K.net('/group-v1 ' + JSON.stringify(['found', kind, name]));
      G.shut(NEW, 'found'); G.redraw();
    }
    add(S.elBody, G.heading('New group'), G.kv([
      ['What', bar.apply(null, ['business', 'faction'].filter(function (k) { return can[k]; }).map(function (k) {
        return G.chip(cap(k), kind === k, function () { f.kind = k; G.redraw(); });
      }))],
      ['Name', G.input(f, 'name', '', 'Name', { width: 280, max: 60, enter: start })]]), bar(button('Start it', 'main', start)));
    G.giveBack();
  }

  // -------------------------------------------- what waits for staff --
  function asksOf() { return (G.view() || {}).asks || []; }
  function refuse(a) {
    var why = document.createElement('textarea');
    K.ask('Refuse ' + a.name, function (ready) {
      why.className = 'g-in g-lines'; why.maxLength = 300; why.setAttribute('aria-label', 'Why'); why.placeholder = 'Why';
      why.oninput = function () { ready(!!why.value.trim()); };
      ready(false);
      return why;
    }, 'Refuse', function () { lineOf('refuse', a.id, why.value.trim()); });
  }
  function drawAsk(a) {
    var facts = a.what === 'name' ? [['New Name', a.name], ['Name Now', a.was], ['Kind', a.kindName], ['Asked By', a.by]]
      : a.what === 'place' ? [['Place', a.name], ['For', a.was], ['Kind', a.kindName], ['Held By', a.holder || 'Nobody'], ['Asked By', a.by]]
      : [['Name', a.name], ['Kind', a.kindName], ['Leader', a.by]];
    facts.push(['Asked', G.ago(a.at)]);
    if (a.about) { var about = el('span', '', a.about); about.style.cssText = 'white-space:pre-line;overflow-wrap:anywhere'; facts.push([a.what === 'place' ? 'What They Did' : 'What It Is For', about]); }
    var approve = K.button('Approve', function () { lineOf('approve', a.id); }, 'primary');
    approve.disabled = !!a.stops;
    var left = {wide: 1.4, parts: [K.pairs(facts), a.stops ? el('p', 'g-bad', a.stops) : null,
      a.may ? K.line(approve, K.button('Refuse', function () { refuse(a); }))
        : K.none(a.own ? 'You are part of this request' : 'A Gamemaster, a Loremaster or the Council answers it')].filter(Boolean)};
    if (!a.people.length) return K.beside(left, []);
    return K.beside(left, [K.table(['Founders', 'Discord', ''], a.people.map(function (p) {
      return [p.name, p.discord, p.free ? '' : K.dot('bad', 'not free')];
    }))]);
  }

  // ------------------------------------------------- staff, every group --
  // One page for businesses and factions and one for courts, by the word before a key's colon.
  var LISTS = { 'group-staff': 'book', 'court-staff': 'court' };
  var open = {}, tab = '';
  function staffRows(source) { return G.rows(true).filter(function (r) { return r.key.split(':')[0] === LISTS[source]; }); }
  function staffRow(source) { return open[source] ? G.rowOf(open[source], true) : null; }
  function staffTab(row) {
    var list = G.tabsOf(row);
    return (list.filter(function (t) { return t.name === tab; })[0] || list[0] || {}).name;
  }
  function drawStaff(t) {
    var source = t.source, row = staffRow(source);
    if (!row) {
      open[source] = '';
      var all = staffRows(source);
      if (source === 'court-staff') {
        S.elBody.appendChild(table(['Court', 'Jarl', 'Guards', 'On shift', ''], all.map(function (r) {
          var jarls = r.seats[0].held.map(function (h) { return h.name; });
          return [r.where, jarls.length ? jarls.join(', ') : el('span', 'g-dim', 'Empty'), String(r.guards.length), String(r.guards.filter(function (g) { return g.since; }).length),
            button('Open', 'small', function () { open[source] = r.key; tab = ''; G.redraw(); })];
        })));
        return;
      }
      var asks = asksOf();
      if (asks.length) {
        S.elBody.appendChild(G.heading('Waiting for Staff'));
        asks.forEach(function (a) { S.elBody.appendChild(drawAsk(a)).style.marginBottom = '28px'; });
        S.elBody.appendChild(G.heading('Businesses and Factions'));
      }
      S.elBody.appendChild(all.length ? table(['Name', 'Kind', 'Owner', 'People', ''], all.map(function (r) {
        return [[r.name, r.frozen ? el('span', 'g-bad', ' frozen') : ''], r.founded || cap(r.kind), r.ownerName, String((r.people || []).length),
          button('Open', 'small', function () { open[source] = r.key; tab = ''; G.redraw(); })];
      })) : G.none('There is no business or faction.'));
      return;
    }
    var now = staffTab(row), nav = bar(button('Back', 'small', function () { open[source] = ''; G.redraw(); }));
    G.tabsOf(row).forEach(function (t) { nav.appendChild(G.chip(t.label, t.name === now, function () { tab = t.name; G.redraw(); })); });
    nav.style.marginTop = '0';
    S.elBody.appendChild(nav);
    G.drawRow(row, now);
    G.giveBack();
  }

  K.page({
    name: 'business',
    views: { 'from:group-new': drawNew, 'from:group-staff': drawStaff, 'from:court-staff': drawStaff },
    drawnFrom: function (t) {
      if (t.source === 'group-new') return { data: (G.view() || {}).can };
      if (!K.own(LISTS, t.source)) return null;
      var row = staffRow(t.source);
      return { data: row ? G.dataOf(row, staffTab(row)) : [t.source === 'group-staff' ? asksOf() : 0].concat(staffRows(t.source).map(function (r) { return [r.key, r.name, r.kind, r.founded, r.ownerName, r.frozen, (r.people || []).length, r.seats && r.seats[0].held, r.guards]; })) };
    },
    character: function (next) { if (!next || next.creating) { open = {}; tab = ''; } }
  });
})();
