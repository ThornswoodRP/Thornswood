'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, Steward, Places: the building whose door was opened last on top, and
  every place of the hold under it (Patrick, 18 Dec, R207): its buildings and
  stalls, and what only the Steward claims. The one picked is on the card: its
  rent, what is owed, giving it to somebody, taking it back, evicting whoever
  holds it, and claiming what only the Steward may (Patrick, 27 Dec). Whoever is
  given a place has to be near the Steward, and a claim is made at one of the
  place's doors; taking back and evicting work from anywhere.

    K.giveDoor(door)     the card that gives a free building away, on staff's Claims page
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, at = {find: '', id: '', rent: '', show: 'all'}, ages = [];
  // A claim on a stall is the stall book's (market-stalls-bundle.ts), and on anything else the property block's.
  var LINES = {
    stall: {rent: '/stall rentby ', none: ' 0', end: '/stall endby ', give: function (id, pid) { return '/stall giveby ' + id + ' ' + pid; }},
    building: {rent: '/rent building ', none: ' -', end: '/evict ', give: function (id, pid) { return '/office grant ' + pid + ' ' + id; }}
  };

  var KINDS = {hall: 'Hall of the Dead', walls: 'hold walls', guard: 'guard building', works: 'hold building', guild: 'guild home'};
  var SHOWS = [['all', 'All', function () { return true; }], ['held', 'Held', function (b) { return !!b.by; }], ['free', 'Held by Nobody', function (b) { return !b.by; }],
    ['stewards', 'Steward Only', function (b) { return b.stewards; }]];

  function kindOf(b) { return K.cap(KINDS[b.kind] || b.kind); }
  function linesOf(b) { return LINES[b.kind] || LINES.building; }
  function owedOn(b) { return (b.owing || []).reduce(function (n, x) { return n + (Number(x.owed) || 0); }, 0); }
  function gold(n) { return K.number(n) + ' gold'; }
  function no(words) { S.status = words; S.statusKind = 'no'; K.drawFoot(); }
  function nobody() { return el('span', 'faint', 'Nobody'); }

  /* How long ago the last door was opened, counting on. */
  function age(d) {
    var e = el('span', 'clock'), since = (S.officeAt || Date.now()) - d.openedAge;
    ages.push({element: e, since: since});
    e.textContent = K.clock(Math.floor((Date.now() - since) / 1000) * 1000);
    return ['you opened its door ', e, ' ago'];
  }
  setInterval(function () {
    ages = ages.filter(function (a) { return a.element.isConnected; });
    ages.forEach(function (a) { a.element.textContent = K.clock(Math.floor((Date.now() - a.since) / 1000) * 1000); });
  }, 1000);

  /* Everybody near, each with Give. */
  function giveTo(name, people, line) {
    return [el('div', 'lbl', 'Give It To'), people.length ? K.table(['Who, near you now', {end: true, words: ''}], people.map(function (p) {
      return [p.name, K.press('Give', function () {
        K.ask('Give ' + name + ' to ' + p.name + '?', '', 'Give It', function () { K.officeSay(line(p.pid)); });
      })];
    })) : K.none('Nobody is near you')];
  }
  function giveDoor(d) {
    return K.sheet(d.name, 'the door you opened last', [giveTo(d.name, d.grant || [], function (pid) { return '/office grant ' + pid; })]);
  }

  /* Who a place goes to: one of everybody near, picked from the list. */
  function give(b, people) {
    var find = '', to = null, list = el('div', 'give-list'), ready;
    function draw() {
      var rows = people.filter(function (p) { return p.name !== b.by && K.fits(find, [p.name]); });
      list.textContent = '';
      list.appendChild(rows.length ? K.table([''], rows.map(function (p) {
        return {on: to === p, pick: function () { to = p; ready(true); draw(); }, cells: [p.name]};
      })) : K.none(people.length ? 'Nobody near you by that name' : 'Nobody is near you'));
    }
    K.ask('Who gets ' + b.name + '?', function (set) {
      ready = set; ready(false); draw();
      return [b.by ? K.box('desc', b.by + ' loses it. What is inside stays, the rent goes on, and what was owed stays owed.') : '',
        K.search('Find a person', '', function (words) { find = words; draw(); }), list];
    }, 'Give It', function () { K.officeSay(linesOf(b).give(b.id, to.pid)); });
  }
  function takeBack(b) {
    K.ask('Take ' + b.name + ' back from ' + b.by + '?', 'You hold it. What is inside stays, and rent owed stays owed.', 'Take It Back', function () { K.officeSay('/office take ' + b.id); });
  }
  function claim(b) {
    K.ask('Claim ' + b.name + '?', '', 'Claim It', function () { K.officeSay('/office take ' + b.id); });
  }

  /* Rent handed over in person (#3895): all of it, or as much as was. */
  function paid(b, who) {
    var box = el('input'), words = el('div', 'desc');
    box.value = String(who.owed); box.setAttribute('aria-label', 'Rent paid in gold');
    words.textContent = who.name + ' owes ' + gold(who.owed) + (who.holds ? '.' : ', from when they held it.');
    K.ask('How much did ' + who.name + ' pay?', function () { return [words, K.line(box, el('span', 'unit', 'gold'))]; }, 'Rent Paid', function () {
      var n = Number(String(box.value).trim());
      if (!(n > 0) || Math.floor(n) !== n) { no('Say how much gold was paid, as a whole number above 0.'); return; }
      K.officeSay('/rent building ' + b.id + ' paid ' + who.pid + ' ' + n);
    });
  }
  function card(b, door, people) {
    var lines = linesOf(b), stall = b.kind === 'stall', owed = owedOn(b), field = el('input');
    var last = door && door.id === b.id && Number.isFinite(door.openedAge);
    field.placeholder = 'gold'; field.className = 'gold'; field.value = at.rent; field.setAttribute('aria-label', 'Weekly rent in gold');
    field.oninput = function () { at.rent = field.value; };
    function set() {
      var n = Number(String(field.value).trim());
      if (!(n > 0) || Math.floor(n) !== n) { no('The rent is a whole number of gold above 0.'); return; }
      at.rent = '';
      K.officeSay(lines.rent + b.id + ' ' + n);
    }
    field.onkeydown = function (ev) { if (ev.key === 'Enter') set(); };
    var top = K.line(el('span', 'sheet-name head', b.name), K.box('dim', last ? [kindOf(b) + ' \u00b7 ', age(door)] : kindOf(b), 'span'));
    var claims = K.press('Claim', function () { claim(b); });
    claims.disabled = !b.near;
    var does = [
      b.give ? K.press('Give', function () { give(b, people); }, b.by ? '' : 'primary') : '',
      b.take && !b.by ? claims : '',
      b.take && b.by && !b.own ? K.press('Take Back', function () { takeBack(b); }) : '',
      b.by ? K.press(stall ? 'End the Claim' : 'Evict', function () {
        K.ask((stall ? 'End ' + b.by + '\u2019s claim on ' : 'Evict ' + b.by + ' from ') + b.name + '?',
          stall ? 'What is on it goes to the drop box, for them.' : 'Nobody holds it after. What is inside stays, and rent owed stays owed.',
          stall ? 'End the Claim' : 'Evict', function () { K.officeSay(lines.end + b.id); });
      }, 'bad') : ''
    ];
    // A stall's keeper pays at the stall, so its rent is never handed to the Steward.
    var owing = stall ? [] : b.owing || [], holder = owing.filter(function (x) { return x.holds; })[0];
    return K.box('card door', [
      top,
      K.pairs([['Held by', b.by || nobody()], b.stewards ? ['Who may claim it', 'Only the Steward'] : null, ['Rent', b.rent ? gold(b.rent.amount) + ' every ' + b.rent.every + ' days' : el('span', 'faint', 'None')],
        b.by && b.rent ? ['Next due in', K.left(b.rent.due, 'Due now')] : null, ['Owed', el('span', owed ? 'bad' : '', gold(owed))]]),
      K.line(does), b.take && !b.by && !b.near ? K.box('dim', 'Stand at one of its doors to claim it.') : null,
      b.mine ? el('span', 'dim', 'Another officer sets your rent.') : b.by || stall ? K.line(field, el('span', 'unit', 'gold every 7 days'), K.press('Set Rent', set, 'primary'), b.rent ? K.press('No Rent', function () { K.officeSay(lines.rent + b.id + lines.none); }) : '',
        holder && !holder.mine ? K.press('Rent Paid', function () { paid(b, holder); }) : '') : null,
      owing.filter(function (x) { return !x.holds; }).map(function (x) {
        return K.line(el('span', '', x.name + ' owes ' + gold(x.owed)), el('span', 'dim', 'From when they held it'), null, x.mine ? el('span', 'dim', 'Another officer marks yours paid.') : K.press('Rent Paid', function () { paid(b, x); }));
      })
    ]);
  }
  function page() {
    var o = K.officePage() || {}, holds = o.stewardOf && o.stewardOf.length ? o.stewardOf : o.jarls || [], all = o.buildings || [], h = holds[0] || {};
    var shows = SHOWS.filter(function (x) { return x[0] === at.show; })[0][2];
    var rows = all.filter(function (b) { return shows(b) && K.fits(at.find, [b.name, b.by || '', kindOf(b)]); });
    var pick = rows.filter(function (b) { return b.id === at.id; })[0] || rows[0], door = o.door;
    var elsewhere = door && !door.ours && !all.some(function (b) { return b.id === door.id; });
    K.show(
      K.officeHead(h.hold, (h.where || 'Your hold') + ' Places', 'Steward of ' + (h.where || 'your hold')),
      elsewhere ? K.box('dim', door.name + ', which you opened last, answers to ' + (door.where || 'no hold') + ', so its rent is not yours to set.') : null,
      K.beside([pick ? card(pick, door, o.grant || []) : null],
        {wide: 1.4, parts: [K.line(K.search('Find a place or holder', at.find, function (words) { at.find = words; K.draw(true); }),
          K.chips(SHOWS.map(function (x) { return [x[0], x[1] + ', ' + all.filter(x[2]).length]; }), at.show, function (key) { at.show = key; K.draw(true); })),
          rows.length ? K.table(['Place', 'Kind', 'Held by', 'Rent', 'Due in', 'Owed'], rows.map(function (b) {
            var owed = owedOn(b);
            return {on: b === pick, pick: function () { at.id = b.id; at.rent = ''; K.draw(true); }, cells: [
              [b.name, b.current ? [' ', K.dot('gold', 'last opened')] : ''], kindOf(b), b.by || nobody(), b.rent ? K.number(b.rent.amount) : el('span', 'faint', 'None'),
              b.by && b.rent ? K.left(b.rent.due, 'Due now') : '', el('span', owed ? 'bad' : '', K.number(owed))]};
          })) : K.none(all.length ? 'Nothing by that' : 'Nothing in this hold can be claimed')]}));
  }

  K.css('#' + K.ID + ' .door input.gold{width:80px}\n#' + K.ID + ' .give-list{max-height:300px;margin-top:10px;overflow:auto}');
  K.share({giveDoor: giveDoor});
  K.page({name: 'doors', views: {'office-door': page}, left: function () { at = {find: '', id: '', rent: '', show: 'all'}; }});
})();
