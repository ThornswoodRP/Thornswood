'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, Steward, Door: the building whose door was opened last on top, and
  every building and stall of the hold under it (Patrick, 18 Dec, R207). The one
  picked is on the card: its rent, what is owed, ending its claim, and giving it
  to somebody when it is free.

    K.giveDoor(door)     the card that gives a free building away, on staff's Claims page
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, at = {find: '', id: '', rent: ''}, ages = [];
  // A claim on a stall is the stall book's (market-stalls-bundle.ts), and on anything else the property block's.
  var LINES = {
    stall: {rent: '/stall rentby ', none: ' 0', end: '/stall endby ', give: function (id, pid) { return '/stall giveby ' + id + ' ' + pid; }},
    building: {rent: '/rent building ', none: ' -', end: '/evict ', give: function (id, pid) { return '/office grant ' + pid + ' ' + id; }}
  };

  function linesOf(b) { return LINES[b.kind] || LINES.building; }
  function owedOn(b) { return (b.owing || []).reduce(function (n, x) { return n + (Number(x.owed) || 0); }, 0); }
  function gold(n) { return K.number(n) + ' gold'; }
  function no(words) { S.status = words; S.statusKind = 'no'; K.drawFoot(); }
  function nobody() { return el('span', 'faint', 'nobody'); }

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

  /* Everybody in the world, each with Give. */
  function giveTo(name, people, line) {
    return [el('div', 'lbl', 'Give it to'), people.length ? K.table(['Who, in the world now', {end: true, words: ''}], people.map(function (p) {
      return [p.name, K.press('Give', function () {
        K.ask('Give ' + name + ' to ' + p.name + '?', 'It is theirs beside the one place they claim themselves.', 'Give it', function () { K.officeSay(line(p.pid)); });
      })];
    })) : K.none('Nobody else is in the world')];
  }
  function giveDoor(d) {
    return K.sheet(d.name, 'the door you opened last', [giveTo(d.name, d.grant || [], function (pid) { return '/office grant ' + pid; })]);
  }

  /* Rent handed over in person (#3895): all of it, or as much as was. */
  function paid(b, who) {
    var box = el('input'), words = el('div', 'desc');
    box.value = String(who.owed); box.setAttribute('aria-label', 'Rent paid in gold');
    words.textContent = who.name + ' owes ' + gold(who.owed) + (who.holds ? '.' : ', from when they held it.');
    K.ask('How much did ' + who.name + ' pay?', function () { return [words, K.line(box, el('span', 'unit', 'gold'))]; }, 'Rent paid', function () {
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
    var top = K.line(el('span', 'sheet-name head', b.name), K.box('dim', last ? [b.kind + ' \u00b7 ', age(door)] : b.kind, 'span'), null,
      b.by ? K.press(stall ? 'End the claim' : 'Evict', function () {
        K.ask((stall ? 'End ' + b.by + '\u2019s claim on ' : 'Evict ' + b.by + ' from ') + b.name + '?', stall ? 'What is on it goes to the drop box, for them.' : 'What is inside stays, and rent owed stays owed.',
          stall ? 'End the claim' : 'Evict', function () { K.officeSay(lines.end + b.id); });
      }, 'bad') : '');
    // A stall's keeper pays at the stall, so its rent is never handed to the Steward.
    var owing = stall ? [] : b.owing || [], holder = owing.filter(function (x) { return x.holds; })[0];
    return K.box('card door', [
      top,
      K.pairs([['Held by', b.by || nobody()], ['Rent', b.rent ? gold(b.rent.amount) + ' every ' + b.rent.every + ' days' : el('span', 'faint', 'none')],
        b.by && b.rent ? ['Next due in', K.left(b.rent.due, 'due now')] : null, ['Owed', el('span', owed ? 'bad' : '', gold(owed))]]),
      b.mine ? el('span', 'dim', 'Another officer sets your rent.') : b.by || stall ? K.line(field, el('span', 'unit', 'gold every 7 days'), K.press('Set rent', set, 'primary'), b.rent ? K.press('No rent', function () { K.officeSay(lines.rent + b.id + lines.none); }) : '',
        holder && !holder.mine ? K.press('Rent paid', function () { paid(b, holder); }) : '') : null,
      owing.filter(function (x) { return !x.holds; }).map(function (x) {
        return K.line(el('span', '', x.name + ' owes ' + gold(x.owed)), el('span', 'dim', 'from when they held it'), null, x.mine ? el('span', 'dim', 'Another officer marks yours paid.') : K.press('Rent paid', function () { paid(b, x); }));
      }),
      b.free ? giveTo(b.name, people, function (pid) { return lines.give(b.id, pid); }) : null
    ]);
  }
  function page() {
    var o = K.officePage() || {}, holds = o.stewardOf && o.stewardOf.length ? o.stewardOf : o.jarls || [], all = o.buildings || [], h = holds[0] || {};
    var rows = all.filter(function (b) { return K.fits(at.find, [b.name, b.by || '', b.kind]); });
    var pick = rows.filter(function (b) { return b.id === at.id; })[0] || rows[0], door = o.door;
    var elsewhere = door && !door.ours && !all.some(function (b) { return b.id === door.id; });
    K.show(
      K.officeHead(h.hold, (h.where || 'Your hold') + ' buildings', 'Steward of ' + (h.where || 'your hold')),
      elsewhere ? K.box('dim', door.name + ', which you opened last, answers to ' + (door.where || 'no hold') + ', so its rent is not yours to set.') : null,
      K.beside([pick ? card(pick, door, o.grant || []) : null],
        {wide: 1.4, parts: [K.line(K.search('Find a building or holder', at.find, function (words) { at.find = words; K.draw(true); })),
          rows.length ? K.table(['Building', 'Kind', 'Held by', 'Rent', 'Due in', 'Owed'], rows.map(function (b) {
            var owed = owedOn(b);
            return {on: b === pick, pick: function () { at.id = b.id; at.rent = ''; K.draw(true); }, cells: [
              [b.name, b.current ? [' ', K.dot('gold', 'last opened')] : ''], b.kind, b.by || nobody(), b.rent ? K.number(b.rent.amount) : el('span', 'faint', 'none'),
              b.by && b.rent ? K.left(b.rent.due, 'due now') : '', el('span', owed ? 'bad' : '', K.number(owed))]};
          })) : K.none(all.length ? 'Nothing by that' : 'Nothing in this hold can be claimed')]}));
  }

  K.css('#' + K.ID + ' .door input.gold{width:80px}');
  K.share({giveDoor: giveDoor});
  K.page({name: 'doors', views: {'office-door': page}, left: function () { at = {find: '', id: '', rent: ''}; }});
})();
