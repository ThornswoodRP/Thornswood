'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Events: what is coming and what was, with a place to sign up; the form a
  group's leader sends one in on; and staff's own page, where they are approved,
  started, and their rewards given. events-register.ts keeps them.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, draw = K.draw;

  var HOUR = 3600000, DAY = 24 * HOUR, WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var picked = '', show = 'coming', form = null, came = null, query = '', asked = 0;

  function send(row) { net('/event-v1 ' + JSON.stringify(row)); }
  function act(verb, e, more) { send([verb, e.id, e.revision].concat(more === undefined ? [] : [more])); }
  function two(n) { return ('0' + n).slice(-2); }
  function hour(ms) { var d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); }
  /* 'Sat 20:00' within the week, and the date beyond it. */
  function whenWords(ms) {
    var days = (ms - Date.now()) / DAY;
    return days > 0 && days < 6 ? WEEK[new Date(ms).getDay()] + ' ' + hour(ms) : K.day(ms) + (/:/.test(K.day(ms)) ? '' : ' ' + hour(ms));
  }
  function rewards(e) {
    var list = [e.gold ? K.number(e.gold) + ' gold' : '', e.item ? (e.item.count > 1 ? e.item.count + ' ' : /^[aeiou]/i.test(e.item.name) ? 'an ' : 'a ') + e.item.name : ''].filter(Boolean);
    return list.length ? list.join(' and ') : 'none';
  }
  function nth(n) { return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }
  function result(e) {
    if (e.state === 'cancelled') return el('span', 'faint', 'Cancelled');
    return e.came ? 'You came' + (e.finished ? ' ' + nth(e.finished) : '') : '';
  }
  function isPast(e) { return e.state === 'done' || e.state === 'cancelled'; }
  function running(e) { return e.state === 'open' && e.when <= Date.now(); }
  function stateDot(e) {
    return e.state === 'paying' ? K.dot('', 'taking the gold') : e.state === 'pending' ? K.dot('gold', 'waiting for staff') : running(e) ? K.dot('ok', 'running') : null;
  }
  function spotOf(e) { return {title: e.title, cell: e.spot.cell, pos: e.spot.pos, map: e.spot.map}; }

  // -- the form
  function local(ms) { var d = new Date(ms); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + 'T' + hour(ms); }
  function blank(staff) {
    var start = Math.ceil((Date.now() + HOUR) / HOUR) * HOUR;
    return {staff: staff, group: (S.events.hosts[0] || {}).key || '', only: false, title: '', place: '', details: '', when: local(start), until: local(start + 2 * HOUR), gold: '0', places: '20', here: false, item: null, count: '1'};
  }
  function editing(e, staff) {
    return {id: e.id, revision: e.revision, staff: staff, paid: !e.staff, host: e.host, title: e.title, place: e.place, details: e.details, when: local(e.when), until: local(e.until),
      gold: String(e.gold), places: String(e.places), here: false, item: e.item || null, count: String(e.item ? e.item.count : 1)};
  }
  function field(key, words, type, most) {
    var box = el(type === 'long' ? 'textarea' : 'input');
    if (type !== 'long') box.type = type;
    box.value = form[key]; box.setAttribute('aria-label', words);
    if (most) box.maxLength = most;
    if (type === 'number') box.min = '0';
    box.oninput = function () { form[key] = box.value; if (type === 'number') total(); };
    return box;
  }
  function total() {
    var line = S.elBody.querySelector('[data-total]');
    if (line) line.textContent = K.number(form.gold * form.places) + ' gold';
  }
  function submit() {
    var out = {title: form.title.trim(), place: form.place.trim(), details: form.details.trim().replace(/\s+/g, ' '), when: new Date(form.when).getTime(), until: new Date(form.until).getTime(),
      gold: Number(form.gold), places: Number(form.places), here: form.here, item: form.item ? {desc: form.item.desc, count: Number(form.count)} : null};
    if (form.id) send(['edit', form.id, form.revision, out]);
    else { out.staff = form.staff; if (!form.staff) { out.group = form.group; out.only = form.only; } send(['create', out]); }
    form = null; draw(true);
  }
  function itemRow() {
    if (form.item) {
      return [form.item.name + ' ', field('count', 'How many of the item', 'number'), ' ', K.press('Take off', function () { form.item = null; draw(true); })];
    }
    var found = query.trim() && S.events.items ? S.events.items.slice(0, 6) : [];
    return [K.search('Find an item', query, function (q) {
      query = q; clearTimeout(asked); asked = setTimeout(function () { send(['items', query.trim()]); }, 300);
    })].concat(found.map(function (row) {
      var pick = K.press('', function () { form.item = {desc: row.desc, name: row.name}; query = ''; draw(true); });
      pick.textContent = row.name;
      return K.box('', pick);
    }));
  }
  function formCard() {
    var hosts = S.events.hosts, host = null;
    if (!form.staff && !form.id && hosts.length > 1) {
      host = el('select'); host.setAttribute('aria-label', 'By');
      hosts.forEach(function (row) { var o = el('option', '', row.name); o.value = row.key; host.appendChild(o); });
      host.value = form.group; host.onchange = function () { form.group = host.value; };
    }
    var held = form.id && form.paid;
    return K.sheet(form.id ? 'Edit Event' : 'New Event', '', [K.pairs([
      form.staff && !form.id ? null : ['By', form.id ? form.host : host || (hosts[0] || {}).name || ''],
      form.staff || form.id ? null : ['Shown to', K.chips([['all', 'Everybody'], ['group', 'Only the group']], form.only ? 'group' : 'all', function (k) { form.only = k === 'group'; draw(true); })],
      ['Name', field('title', 'Name', 'text', 70)],
      ['Where', [field('place', 'Where', 'text', 100), ' ', K.press('Mark where I stand', function () { form.here = !form.here; draw(true); }, form.here ? 'on' : '')]],
      ['Starts', field('when', 'Starts', 'datetime-local')], ['Ends', field('until', 'Ends', 'datetime-local')],
      ['What', field('details', 'What', 'long', 340)],
      ['Gold each', held ? K.number(form.gold) : field('gold', 'Gold each', 'number')],
      ['Places', held ? form.places : field('places', 'Places', 'number')],
      form.staff ? ['Item each', itemRow()] : held ? null : ['From your pack', K.box('', (function () { var s = el('span', '', K.number(form.gold * form.places) + ' gold'); s.setAttribute('data-total', ''); return s; })(), 'span')]
    ]), K.line(K.press(form.id ? 'Save' : form.staff ? 'Put it up' : 'Send to staff', submit, 'primary'), K.press('Cancel', function () { form = null; draw(true); }))]);
  }
  function newEvent(staff) { return K.button('New event', function () { form = blank(staff); draw(true); }, staff ? '' : 'primary'); }

  /* An event starts and ends with the page open, so it is drawn again at the next of those. */
  var turn = 0;
  function atNextTurn() {
    if (turn) clearTimeout(turn);
    var next = S.events.rows.reduce(function (soon, e) {
      return [e.when, e.until].reduce(function (n, ms) { return !isPast(e) && ms > Date.now() && ms < n ? ms : n; }, soon);
    }, Date.now() + DAY);
    turn = setTimeout(function () { if (S.shown && isOurs({key: S.tab})) draw(true); }, next - Date.now() + 50);
  }

  // -- everybody's page
  function details(e) {
    return K.pairs([['By', e.host],
      ['Where', [e.place, ' ', e.spot ? K.markButton('Mark on map', spotOf(e), 'map') : '']],
      ['What', e.details], ['Rewards', K.cap(rewards(e))], ['Going', K.number(e.count) + (e.gold || e.item ? ' of ' + e.places : '')]]);
  }
  function eventsView() {
    var data = S.events;
    if (!data) { K.show(K.none('Waiting for the server.')); return; }
    atNextTurn();
    var coming = data.rows.filter(function (e) { return !isPast(e) && (e.state === 'open' || e.mine); }), past = data.rows.filter(function (e) { return isPast(e) && (e.joined || e.mine); });
    var at = coming.concat(past).find(function (e) { return e.id === picked; }) || coming[0] || null;
    function pick(e) { return function () { picked = e.id; form = null; draw(true); }; }
    var side = form ? [formCard()] : at ? [K.sheet(at.title, whenWords(at.when) + ' to ' + hour(at.until), [stateDot(at), details(at), K.line(
      at.joined && at.state === 'open' ? K.press('Not going', function () { act('withdraw', at); }) : null,
      at.mine && at.state === 'pending' ? K.press('Edit', function () { form = editing(at, false); draw(true); }) : null,
      at.mine && (at.state === 'pending' || at.state === 'open') ? K.twice('Cancel the event', 'Press again to cancel', function () { act('cancel', at); }) : null)])] : null;
    K.show(data.error ? K.none(data.error) : null, data.hosts.length ? K.line(null, newEvent(false)) : null, K.beside(
      {wide: 1.2, parts: [K.heading('Coming'), coming.length ? K.table(['Event', 'By', 'When', ''], coming.map(function (e) {
        var can = e.state !== 'open' ? stateDot(e) : e.joined ? K.press('Going', function () { act('withdraw', e); }, 'primary') : K.press('Sign up', function () { act('signup', e); });
        if (e.state === 'open' && !e.joined && e.count >= e.places) can = K.none('full');
        return {cells: [e.title, e.host, whenWords(e.when), can], on: e === at, pick: pick(e)};
      })) : K.none('Nothing yet')].concat(past.length ? [K.heading('Past'), K.table(['Event', 'When', ''], past.map(function (e) {
        return {cells: [e.title, K.day(e.when), result(e)], on: e === at, pick: pick(e)};
      }))] : [])}, side));
  }

  // -- staff's page
  function cameCard(e) {
    var ticks = e.members.map(function (m) {
      var on = m.pid in came, box = el('input'), place = el('input');
      box.type = 'checkbox'; box.checked = on; box.setAttribute('aria-label', m.name + ' came');
      box.onchange = function () { if (box.checked) came[m.pid] = ''; else delete came[m.pid]; draw(true); };
      place.type = 'number'; place.min = '1'; place.max = '80'; place.value = on ? came[m.pid] : ''; place.disabled = !on; place.setAttribute('aria-label', m.name + ' finished');
      place.oninput = function () { came[m.pid] = place.value; };
      return [box, m.name + ' #' + m.pid, place];
    });
    var n = Object.keys(came).length;
    return K.sheet('Who Came', e.title, [ticks.length ? K.table(['', 'Who', 'Finished'], ticks) : K.none('Nobody signed up'), K.pairs([['Each gets', K.cap(rewards(e))]]),
      K.line(K.press('Give the rewards', function () {
        var list = Object.keys(came).map(function (pid) { return [Number(pid), Math.floor(Number(came[pid])) || 0]; });
        K.ask('Give the rewards?', n + (n === 1 ? ' person gets ' : ' people get ') + rewards(e) + '.', 'Give', function () { act('reward', e, list); came = null; });
      }, 'primary'), K.press('Back', function () { came = null; draw(true); }))]);
  }
  function staffView() {
    var data = S.events;
    if (!data) { K.show(K.none('Waiting for the server.')); return; }
    if (!data.staff) { K.show(K.none('This page is for staff.')); return; }
    atNextTurn();
    var lists = {
      coming: data.rows.filter(function (e) { return !isPast(e) && !running(e); }), running: data.rows.filter(running), past: data.rows.filter(isPast)
    }, rows = lists[show], at = rows.find(function (e) { return e.id === picked; }) || rows[0] || null, can = [];
    if (at && !isPast(at)) {
      if (at.mayApprove) can.push(K.press('Approve', function () { act('approve', at); }, 'primary'));
      if (at.state !== 'paying') can.push(K.press('Edit', function () { form = editing(at, true); draw(true); }));
      if (at.state === 'open' && !running(at)) can.push(K.press('Start now', function () { act('start', at); }));
      if (running(at)) can.push(K.press('Give the rewards', function () { came = {}; draw(true); }));
      if (at.state !== 'paying') can.push(K.twice('Cancel', 'Press again to cancel', function () { act('cancel', at); }));
    }
    var side = form ? formCard() : at && came ? cameCard(at) : at ? K.sheet(at.title, whenWords(at.when), [stateDot(at), K.pairs([
      ['By', at.host], ['Where', [at.place, ' ', at.spot ? K.press('Go to', function () { K.close(''); act('goto', at); }) : '']], ['Runs', hour(at.when) + ' to ' + hour(at.until)], ['What', at.details],
      ['Rewards', [K.cap(rewards(at)), at.staff || !at.gold ? '' : K.dot('ok', 'paid by the host')]],
      at.group ? ['Shown to', at.only ? 'Only the group' : 'Everybody'] : null,
      at.only ? null : ['Announced', 'on Discord and in the game, the day before and 10 minutes before'], ['Sign-ups', at.count + ' of ' + at.places]]),
    at.members.length ? K.table(['Who', ''], at.members.map(function (m) { return [m.name + ' #' + m.pid, m.came ? m.place ? 'Came ' + nth(m.place) : 'Came' : '']; })) : null, K.line(can)]) : null;
    K.show(data.error ? K.none(data.error) : null, K.line(K.chips([['coming', 'Coming, ' + lists.coming.length], ['running', 'Running, ' + lists.running.length], ['past', 'Past']], show,
      function (k) { show = k; form = came = null; draw(true); }), null, newEvent(true)),
    K.beside({wide: 1.2, parts: [rows.length ? K.table(['Event', 'When', 'Where', 'Signed up'], rows.map(function (e) {
      return {cells: [[e.title, stateDot(e)], whenWords(e.when) + ' to ' + hour(e.until), e.place, String(e.count)], on: e === at, pick: function () { picked = e.id; form = came = null; draw(true); }};
    })) : K.none('Nothing yet')]}, side ? [side] : null));
  }

  function forget() { S.events = null; picked = ''; show = 'coming'; form = came = null; query = ''; }
  function isOurs(t) { return t.key === 'events' || t.key === 'staff-events'; }
  K.page({
    name: 'events',
    views: {'from:events': eventsView, 'from:staff-events': staffView},
    drawnFrom: function (t) {
      return isOurs(t) ? {data: S.events && [S.events.rows, S.events.staff, S.events.hosts, S.events.items, S.events.error, S.events.rows.map(function (e) { return e.spot && K.marked(spotOf(e), 'map'); })]} : null;
    },
    chosen: function (t) { if (isOurs(t)) { form = came = null; send(['view']); } return false; },
    opened: function () { send(['view']); return false; },
    character: function (next, before) {
      if (!next || next.creating || !before || before.creating || (S.events && next.identity && S.events.profile !== next.identity.profile)) forget();
    },
    dirty: function () { return !!form && !!(form.title || form.details); },
    discard: function () { form = null; },
    api: {
      setEvents: function (v) {
        var c = S.character;
        if (!v || !c || c.creating || !c.identity || Number(v.profile) !== Number(c.identity.profile)) return;
        S.events = v;
        K.refresh(false);
      }
    }
  });
})();
