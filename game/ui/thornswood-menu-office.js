'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The Office tab: the offices this character holds, with their cards.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, officePage = K.officePage, officeButton = K.officeButton, officeRow = K.officeRow,
      rideCard = K.rideCard, officeCompany = K.officeCompany, officeDown = K.officeDown,
      officeCraft = K.officeCraft, officeShips = K.officeShips, officeCarts = K.officeCarts,
      officeDoor = K.officeDoor, claimsList = K.claimsList, officeWorld = K.officeWorld,
      officeBoards = K.officeBoards, officeJails = K.officeJails;

  /*
    THE OFFICE TAB (#1638), which was the K panel's Office page until the
    Esc menu replaced it (Patrick, 14 Dec 2026). The code moved here as it
    was; what it says about the page is the tab now.

    Patrick, 4 Oct: no commands for things people do, and a Jarl and a
    steward are people. So the offices are buttons here, for anybody who
    holds one: the Jarl names and removes their hold's Court, Steward and
    Guards by picking somebody in the world, and a steward has Evict and the
    rent at the door they just opened, and their hold's board moved to where
    they stand. A steward no longer marks a container as a hold's box: the
    drop box on the board is the only one (#2298, Patrick, 15 Oct).

    THE OFFICES ARE DISCORD ROLES (#2551). Patrick, 15 Oct: a Jarl's hold is
    their "Jarl of <Hold>" role, and the Court, Steward and Guards are roles
    the Jarl gives. Nothing here takes an office or picks a hold. Name and
    Remove send /office <court|steward|guard> <hold> <id> (or -<id>); the
    server asks the site, the bot's account sets the role in Discord, and the
    page is written again once the game has read it back.

    EVERYTHING ON IT IS THE SERVER'S. Who holds what, who is in the world,
    the door are mine.officePage, and each button sends
    the server's own line through the chat line every panel uses, the way
    the property page's Stop does. The server checks it all again and
    answers in the chat, and writes the page again.

    A PERSON IS PICKED, NOT TYPED. Two characters can share a name, so a row
    carries the profile id the server sent with the name, and Name sends that
    id. The id is shown, small, so two of one name can be told apart.

    THE ONES THAT CANNOT BE PUT BACK ASK TWICE. Evict ends somebody's claim
    and moving a board leaves it wherever the steward is standing, so the
    first press says what a second press does, and the second sends it.
  */

  /* The Office tab's line under its name, as the K panel's row had it: the first office held names it (#2551). */
  function officeSummary() {
    var ov = officePage() || {};
    var first = function (list) { return (Array.isArray(list) && list.length) ? String(list[0].where || list[0].hold) : ''; };
    if (first(ov.jarls)) return 'Jarl of ' + first(ov.jarls);
    if (first(ov.clash)) return 'Jarl of ' + first(ov.clash) + ', held twice';
    if (first(ov.stewardOf)) return 'Steward of ' + first(ov.stewardOf);
    if (first(ov.courtOf)) return first(ov.courtOf) + ' Court';
    if (first(ov.guardOf)) return 'Guard of ' + first(ov.guardOf);
    if (Array.isArray(ov.toHold) && ov.toHold.length) return String(ov.toHold[0].role) + ', not held here';
    // Staff hold no office, and settle any building as staff (#2551).
    if (ov.staff) return 'staff, at any door';
    return 'an office';
  }
  /* A card saying an office this person holds, and what it lets them do. */
  function officeHeld(wrap, title, desc) {
    var card = el('div', 'card mine');
    var head = el('div', 'name', title);
    head.appendChild(el('span', 'tag', 'held'));
    card.appendChild(head);
    card.appendChild(el('div', 'desc', desc));
    wrap.appendChild(card);
    return card;
  }
  /*
    One office of the Jarl's hold: who holds it, with Remove, and the people
    in the world who do not, with Name. Remove takes the role in Discord, so
    it asks twice.
  */
  function officeGiven(wrap, hold, office, o) {
    var card = el('div', 'card');
    var role = String(o.role || office);
    card.appendChild(el('div', 'name', role));
    var holders = Array.isArray(o.holders) ? o.holders : [];
    if (!holders.length) card.appendChild(el('div', 'inn', 'Nobody holds it.'));
    holders.forEach(function (w) {
      var pid = Number(w.pid) || 0;
      // The character that holds it (#2551), or an account whose role gives it and none of whose characters holds it yet.
      var who = w.name ? String(w.name) : (w.was ? String(w.was) : 'Profile ' + pid);
      var extra = w.chosen === false ? 'no character holds it yet' : (w.name ? 'profile ' + pid : 'not in the world now');
      officeRow(card, who, extra,
        [officeButton('Remove', '/office ' + office + ' ' + hold + ' -' + pid, 'Press again to take ' + role + ' back')]);
    });
    var people = Array.isArray(o.people) ? o.people : [];
    card.appendChild(el('div', 'inn', people.length
      ? 'Name somebody from the people in the world now:'
      : 'Everybody in the world now holds it already, or nobody is in the world to name.'));
    people.forEach(function (p) {
      var pid = Number(p.pid) || 0;
      officeRow(card, String(p.name || 'somebody'), 'profile ' + pid,
        [officeButton('Name', '/office ' + office + ' ' + hold + ' ' + pid)]);
    });
    wrap.appendChild(card);
  }
  /* Every hold's offices, for staff, who name them too (R239): the hold first, then its three offices. */
  var officeHold = '';
  function holdOffices(wrap, offices) {
    var holds = Array.isArray(offices && offices.holds) ? offices.holds : [];
    var hold = holds.filter(function (h) { return h.hold === officeHold; })[0] || holds[0];
    if (!hold) return;
    var pick = document.createElement('select');
    pick.setAttribute('aria-label', 'Hold');
    holds.forEach(function (h) { var o = el('option', '', h.where); o.value = h.hold; pick.appendChild(o); });
    pick.value = hold.hold;
    pick.onchange = function () { officeHold = pick.value; K.draw(true); };
    var card = el('div', 'card');
    card.appendChild(pick);
    wrap.appendChild(card);
    hold.offices.forEach(function (o) {
      officeGiven(wrap, hold.hold, o.office, { role: o.role, holders: o.holders, people: (offices.people || []).filter(function (p) {
        return !o.holders.some(function (w) { return w.chosen && w.pid === p.pid; });
      }) });
    });
  }
  function officeCourtBoxes(boxes){
    var card=el('div','card');card.appendChild(el('div','name','Court drop boxes'));
    boxes.forEach(function(box){
      card.appendChild(el('div','name',box.where));
      if(box.rent!==null)card.appendChild(el('div','desc','Rent gold · '+box.rent));
      box.rows.forEach(function(row){officeRow(card,row.count+' '+row.what,row.who+(row.forName?' · For '+row.forName:''),[]);});
      if(!box.rows.length)card.appendChild(el('div','desc','No visible drop-offs.'));
      card.appendChild(el('div','desc','Take it at the board.'));
      if(box.records.length){
        var details=el('details','card');details.appendChild(el('summary','','Records'));
        box.records.forEach(function(row){details.appendChild(el('div','desc',[row.who,row.act,row.count,row.what,row.note].filter(Boolean).join(' · ')));});card.appendChild(details);
      }
    });
    return card;
  }
  function drawOffice() {
    var o = officePage();
    if (!o) return;
    var wrap = el('div', 'cards');
    var list = function (x) { return Array.isArray(x) ? x : []; };
    var town = function (h) { return String((h && (h.where || h.hold)) || ''); };

    // The Jarl of a hold (#2551): from their Jarl role, with its three offices.
    list(o.jarls).forEach(function (j) {
      var where = town(j);
      officeHeld(wrap, 'Jarl of ' + where, 'This character is Jarl of ' + where + ', by your Discord role. You name and ' +
        'remove its Court, its Steward and its Guards here, and the same roles change in Discord. The office is ' +
        'this character\'s; your other characters are ordinary.');
      var offices = (j && j.offices) || {};
      ['court', 'steward', 'guard'].forEach(function (k) {
        if (offices[k]) officeGiven(wrap, String(j.hold), k, offices[k]);
      });
    });

    // An office this account's role gives that this character does not hold
    // (#2551, Patrick, 16 Oct: an office is one character's). Hold it here.
    list(o.toHold).forEach(function (t) {
      var card = el('div', 'card');
      card.appendChild(el('div', 'name', String(t.role || t.office)));
      card.appendChild(el('div', 'desc', (t.by
        ? 'Your account holds the ' + String(t.role) + ' role, and ' + String(t.by) + ', another of your characters, holds the office.'
        : 'Your account holds the ' + String(t.role) + ' role, and none of your characters holds the office yet.') +
        ' One character holds it. Press Hold it here to make it this one.'));
      officeRow(card, '', '', [officeButton('Hold it here', '/office hold ' + String(t.office) + ' ' + String(t.hold),
        'Press again to hold ' + String(t.role) + ' with this character')]);
      wrap.appendChild(card);
    });

    // A Jarl role another account holds too: neither acts (Patrick, 15 Oct).
    list(o.clash).forEach(function (c) {
      var card = el('div', 'card');
      card.appendChild(el('div', 'name', 'Jarl of ' + town(c) + ', held twice'));
      card.appendChild(el('div', 'desc', 'Another Discord account holds the Jarl of ' + town(c) + ' role too, so neither ' +
        'of you acts as Jarl until staff take it from all but one. Staff have been told.'));
      wrap.appendChild(card);
    });

    list(o.stewardOf).forEach(function (h) {
      var fares=el('div','card');
      fares.appendChild(el('div','name',town(h)+' carriage fares'));
      officeRow(fares,'','',[officeButton('Set fares','/ride steward '+String(h.hold))]);
      wrap.appendChild(fares);
      officeHeld(wrap, 'Steward of ' + town(h), 'The Jarl of ' + town(h) + ' made you its Steward. You end claims and ' +
        'set rent at a door, move ' + town(h) + '\'s notice board, and take anything out of its drop box.');
    });
    list(o.courtOf).forEach(function (h) {
      officeHeld(wrap, town(h) + ' Court', 'The Jarl of ' + town(h) + ' named you to its Court. You take anything ' +
        'out of ' + town(h) + '\'s drop box and read its records.');
    });
    list(o.guardOf).forEach(function (h) {
      officeHeld(wrap, 'Guard of ' + town(h), 'The Jarl of ' + town(h) + ' named you a guard. Every cell of ' +
        String(h.jail || 'the jail') + ' opens for you, and the lock key at a cell door locks or unlocks it for ' +
        'everybody else. At ' + town(h) + '\'s notice board you can take down any post, and you take anything out ' +
        'of its drop box.');
    });

    // Staff (#2551, Patrick, 17 Oct): no office, and the door card at any building.
    if (o.staff && !(S.character && !S.character.creating)) {
      officeHeld(wrap, 'Staff', 'Staff hold no office, but you end claims and set rent at any building, in any ' +
        'hold or none. At a building whose hold you do not keep you act as staff, and every press goes in the ' +
        'staff log with your name.');
    }
    // Where the world is, for staff (#513): propose, confirm and drop a move.
    var legacy = !(S.character && !S.character.creating);
    if (legacy && o.world) wrap.appendChild(officeWorld(o.world));
    if (o.steward || (legacy && o.staff)) wrap.appendChild(officeDoor(o.door));
    if(o.steward&&o.buildings)wrap.appendChild(claimsList(o,false));
    // The trade ships' ports and routes (#2700), staff only, while the ships are on.
    if (legacy && o.ships) wrap.appendChild(officeShips());
    if (legacy && o.staff) {
      wrap.appendChild(rideCard());
    }
    // The trade carts' stops and roads (#3158), staff only, while the carts are on.
    if (legacy && o.carts) wrap.appendChild(officeCarts());
    if (o.steward) wrap.appendChild(officeBoards(o.boards,!!o.staff));
    if(Array.isArray(o.jails))wrap.appendChild(officeJails(o.jails));
    if(Array.isArray(o.courtBoxes))wrap.appendChild(officeCourtBoxes(o.courtBoxes));
    // The company's terms, for staff (#512, #2695): propose, confirm and drop.
    if (legacy && o.company) wrap.appendChild(officeCompany(o.company));
    // The crafting tools, for staff (#3167): ranks, a stuck recipe, and giving back what was lost.
    if (legacy && o.craft) officeCraft(wrap, o.craft);
    // Who is down, for staff (#6409): stand up, the wake, the clock, and the minutes.
    if (legacy && o.down) officeDown(wrap, o.down);
    S.elBody.appendChild(wrap);
  }

  K.share({officeSummary: officeSummary});
  K.page({name: 'office', tools: {offices: function (wrap, o) { holdOffices(wrap, o.offices); }}, views: {office: function () {
    S.elBody.appendChild(el('p', 'lead', 'The offices your Discord roles give you. The Jarl of a hold names its Court, its Steward and ' +
      'its Guards. A steward ends a claim and sets the rent at a door, and moves their hold\'s notice board. A guard keeps the ' +
      'cells of their hold\'s jail. Staff hold no office, but end a claim and set the rent at any door, and have every staff ' +
      'tool here; each press is logged for staff.'));
    drawOffice();
  }}});
})();
