'use strict';
/*
  THE ESC MENU (the Server Mechanics package's admin panels, adapted; Patrick,
  14 Dec 2026: "A new Esc menu, as in the package", replacing the K panel's
  Office page, which is retired).

  Escape in the world opens this for anybody it has a tab for: somebody who
  holds an office of a hold, or staff. Everybody else's Escape opens
  Skyrim's own menu as it always did. Inside it, Escape closes it, and
  Escape again straight after opens Skyrim's own menu (settings and quit),
  and so does the Skyrim's menu button. thornswood-front.js keeps Escape
  from the game's menu opener while this has a tab, and decides which of
  the two an Escape opens.

  THE TABS, each shown only to whoever may use it, the server deciding:
    Office          what the K panel's Office page held (#1638, #2551): a
                    Jarl's Court, Steward and Guards, the steward's door and
                    boards, and every staff tool on it: the world, the trade
                    ships and carts, the company's terms, the crafting tools
                    (#3167) and who is down (#6409). Drawn from the K view's
                    officePage, which thornswood-skills.js hands here.
    XP, Rest        staff's settings (Gamemaster and up), from the server
                    menu block's view (game/gamemode/server-menu.ts).
    Fishing         Gamemaster and up; comes with the fishing part of the port.
    Recipes, Weapon damage, Spell damage
                    admins; each says it needs the engine update first.

  THE CONTRACT with thornswood-front.js, thornswood-skills.js and the server:
    window.thornswoodMenu = { open(), close(), toggle(), isOpen(), has(),
                              setData(view), setOffice(officePage) }
    page -> plugin  'menu:ready' | 'menu:opened' | 'menu:closed' | 'menu:escape'
                    | 'menu:skyrim' | 'menu:has 1' | 'menu:has 0'
    page -> server  the Office tab's lines as the Office page sent them, and
                    '/menustaff view' and '/menustaff save <tab> <session>
                    <revision> <key>=<number> ...', through
                    window.thornswoodNet.say; nobody is told to type them.
  Everything on it is the server's, and the server checks every line again.
*/
(function () {
  if (window.thornswoodMenu) { return; }

  var ID = 'ts-menu';
  var root = null;
  var elNav = null, elBody = null, elStatus = null;
  var shown = false;
  var tab = '';
  var office = null;       // the K view's officePage, or null
  var officeText = 'null'; // the same as JSON, to tell a new view from the one drawn
  var view = null;         // the server menu block's view, or null
  var status = '', statusKind = '';
  var drawnKey = '';
  var hadTabs = null;
  var typed = {};          // what was typed into a settings field and not yet saved, by tab and key

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'menu:' + what); }
    catch (e) { /* no plugin to tell, outside the game: nothing holds the keyboard for it */ }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { window.thornswoodNet.say(line); return true; }
    } catch (e) { /* the line is not sent; false says so */ }
    return false;
  }
  function el(tag, cls, text) {
    var d = document.createElement(tag);
    if (tag === 'button') d.type = 'button';
    if (cls) d.className = cls;
    if (text !== undefined && text !== null) d.textContent = text;
    return d;
  }
  function cap(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                'September', 'October', 'November', 'December'];
  function whenOpens(ms) {
    var d = new Date(ms);
    var t = new Date();
    var hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var day = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    var then = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (then === day) return 'today at ' + hm;
    if (then === day + 86400000) return 'tomorrow at ' + hm;
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' at ' + hm;
  }
  function officePage() {
    if (!office || typeof office !== 'object' || Array.isArray(office)) return null;
    return office;
  }
  function drawFoot() {
    if (!elStatus) return;
    elStatus.className = 'status' + (statusKind ? ' ' + statusKind : '');
    elStatus.textContent = status || 'Escape closes this. Escape again straight after opens Skyrim\'s own menu.';
  }

  /*
    THE LOOK IS THE K PANEL'S: its cards, rows and buttons, so the Office tab
    reads as the Office page did. No :hover and no transitions.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:960px;max-width:calc(100vw - 48px);height:calc(100vh - 96px);max-height:760px;',
    '  display:grid;grid-template-rows:auto 1fr auto;grid-template-columns:210px 1fr;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{grid-column:1 / 3;margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .nav{overflow:auto;border-right:1px solid rgba(198,170,109,.22);padding:10px 0}',
    '#' + ID + ' .nav button{display:block;width:100%;text-align:left;border:0;border-left:3px solid transparent;',
    '  background:none;color:#d9cfb4;padding:8px 16px;font-family:inherit;font-size:15px;cursor:pointer}',
    '#' + ID + ' .nav button.on{border-left-color:#e9d19b;color:#f6e9c8;background:rgba(201,162,75,.14)}',
    '#' + ID + ' .nav button .later{display:block;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:rgba(217,207,180,.6)}',
    '#' + ID + ' .nav button .sum{display:block;font-size:12.5px;color:rgba(217,207,180,.7)}',
    '#' + ID + ' .body{overflow:auto;padding:16px 24px;font-size:15px;line-height:1.45}',
    '#' + ID + ' .lead{margin:0 0 12px;color:rgba(217,207,180,.85)}',
    '#' + ID + ' .said{color:#f6e9c8;padding:8px 12px;margin-bottom:12px;border:1px solid rgba(198,170,109,.42);background:rgba(0,0,0,.30)}',
    '#' + ID + ' .said.no{border-color:#e9a27a;color:#f6c9b0}',
    '#' + ID + ' .cards{display:grid;gap:10px}',
    '#' + ID + ' .card{border:1px solid rgba(198,170,109,.32);background:rgba(0,0,0,.22);padding:10px 14px}',
    '#' + ID + ' .card.mine{border-color:rgba(160,205,150,.85)}',
    '#' + ID + ' .card .name{font-size:16.5px;color:#f6e9c8;display:flex;align-items:baseline;gap:12px}',
    '#' + ID + ' .card .desc{font-size:13px;line-height:1.5;color:rgba(217,207,180,.78);margin-top:4px}',
    '#' + ID + ' .card .inn{font-size:12.5px;color:rgba(217,207,180,.7);font-style:italic;margin-top:3px}',
    '#' + ID + ' .card .guest{display:flex;align-items:center;gap:12px;font-size:13px;color:#d9cfb4;margin-top:5px}',
    '#' + ID + ' .card .guest.wrap{flex-wrap:wrap;gap:8px}',
    '#' + ID + ' .card .guest .who{flex:1;min-width:160px}',
    '#' + ID + ' .card .guest .dim{color:rgba(217,207,180,.7)}',
    '#' + ID + ' .card .guest input,#' + ID + ' .card .guest select{width:80px;font-family:inherit;font-size:13px;color:#d9cfb4;',
    '  background:rgba(0,0,0,.25);border:1px solid rgba(198,170,109,.42);padding:1px 6px}',
    '#' + ID + ' .stop{border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;padding:1px 9px;',
    '  font-family:inherit;font-size:12px;cursor:pointer}',
    '#' + ID + ' .tag{margin-left:auto;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#9fcf92;white-space:nowrap}',
    '#' + ID + ' table{border-collapse:collapse;width:100%;margin-bottom:14px}',
    '#' + ID + ' th{text-align:left;font-weight:normal;color:#e9d19b;font-size:13px;letter-spacing:.12em;text-transform:uppercase;',
    '  padding:10px 6px 4px;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' td{padding:4px 6px;font-size:14px;border-bottom:1px solid rgba(198,170,109,.08)}',
    '#' + ID + ' td input{width:90px;font-family:inherit;font-size:14px;color:#d9cfb4;background:rgba(0,0,0,.25);',
    '  border:1px solid rgba(198,170,109,.42);padding:1px 6px}',
    '#' + ID + ' td.dim{color:rgba(217,207,180,.6);font-size:12.5px}',
    '#' + ID + ' .row{display:flex;gap:10px;margin:6px 0 14px}',
    '#' + ID + ' .foot{grid-column:1 / 3;padding:12px 24px;border-top:1px solid rgba(198,170,109,.22);',
    '  display:flex;gap:10px;align-items:center}',
    '#' + ID + ' .foot .status{flex:1;font-size:13px;color:rgba(217,207,180,.75)}',
    '#' + ID + ' .foot .status.no{color:#f6c9b0}',
    '#' + ID + ' .foot .status.ok{color:#9fcf92}',
    '#' + ID + ' .tsbtn{font-family:inherit;cursor:pointer;border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);',
    '  color:#e9d19b;padding:6px 12px;font-size:14px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' .tsbtn.primary{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}'
  ].join('\n');

  function build() {
    if (root) { return; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = el('div');
    root.id = ID;
    var panel = el('div', 'panel');
    panel.appendChild(el('h2', '', 'Menu'));
    elNav = el('div', 'nav');
    elNav.setAttribute('role', 'tablist');
    elBody = el('div', 'body');
    var foot = el('div', 'foot');
    elStatus = el('div', 'status');
    elStatus.setAttribute('role', 'status');
    var skyrim = el('button', 'tsbtn', 'Skyrim\'s menu');
    skyrim.onclick = function () { close('skyrim'); };
    var shut = el('button', 'tsbtn', 'Close');
    shut.onclick = function () { close(''); };
    foot.appendChild(elStatus); foot.appendChild(skyrim); foot.appendChild(shut);
    panel.appendChild(elNav); panel.appendChild(elBody); panel.appendChild(foot);
    root.appendChild(panel);
    document.body.appendChild(root);
    root.addEventListener('click', function (e) { if (e.target === root) { close(''); } });
  }

  /* The tabs this person has: the Office tab when the K view carries one, then the server's. */
  function tabs() {
    var out = [];
    if (officePage()) out.push({ key: 'office', label: 'Office', ready: true });
    var vt = view && Array.isArray(view.tabs) ? view.tabs : [];
    vt.forEach(function (t) { if (t && typeof t.key === 'string') out.push(t); });
    return out;
  }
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
  function tabOf(key) {
    var list = tabs();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function sayHas() {
    var has = tabs().length > 0;
    if (has !== hadTabs) { hadTabs = has; tell('has ' + (has ? 1 : 0)); }
    if (!has && shown) close('');
  }

  // ------------------------------------------------------------ settings --
  function fmt(n) { n = Number(n); return isFinite(n) ? String(Math.round(n * 1000) / 1000) : ''; }
  function drawSettings(key) {
    var page = view && view.pages && view.pages[key];
    if (view && view.said) elBody.appendChild(el('div', 'said' + (view.ok === false ? ' no' : ''), String(view.said)));
    if (view && view.error) elBody.appendChild(el('div', 'said no', String(view.error)));
    if (!page) { elBody.appendChild(el('p', 'lead', 'The server has not sent this tab yet.')); return; }
    elBody.appendChild(el('p', 'lead', String(page.lead || '')));
    if (view.changed && view.changed.at) {
      elBody.appendChild(el('p', 'lead', 'Last saved ' + String(view.changed.at).replace('T', ' ').slice(0, 16) + ' UTC' +
        (view.changed.by ? ', by ' + String(view.changed.by) : '') + '. Every save is in the staff log.'));
    }
    var mine = typed[key] || (typed[key] = {});
    var boxes = [];
    var table = el('table');
    var group = null;
    (Array.isArray(page.fields) ? page.fields : []).forEach(function (f) {
      if (f.group !== group) {
        group = f.group;
        var hr = el('tr');
        hr.appendChild(el('th', '', String(group || '')));
        hr.appendChild(el('th', '', 'Value'));
        hr.appendChild(el('th', '', 'Its own'));
        table.appendChild(hr);
      }
      var tr = el('tr');
      tr.setAttribute('data-row-key', f.key);
      tr.appendChild(el('td', '', String(f.label)));
      var td = el('td');
      var box = el('input');
      box.setAttribute('type', 'number');
      box.setAttribute('aria-label', String(f.label) + ', ' + String(f.unit));
      box.setAttribute('min', String(f.min)); box.setAttribute('max', String(f.max)); box.setAttribute('step', String(f.step));
      box.value = Object.prototype.hasOwnProperty.call(mine, f.key) ? mine[f.key] : fmt(f.value);
      box.oninput = function () { mine[f.key] = box.value; };
      boxes.push({ f: f, box: box });
      td.appendChild(box);
      td.appendChild(document.createTextNode(' ' + String(f.unit)));
      tr.appendChild(td);
      tr.appendChild(el('td', 'dim', fmt(f.def)));
      table.appendChild(tr);
    });
    var row = el('div', 'row');
    var saveBtn = el('button', 'tsbtn primary', 'Save');
    saveBtn.onclick = function () {
      var pairs = [];
      for (var i = 0; i < boxes.length; i++) {
        var f = boxes[i].f, raw = String(boxes[i].box.value || '').trim(), n = Number(raw);
        var why = (!raw || !isFinite(n)) ? String(f.label) + ' needs a number.'
          : (n < f.min || n > f.max) ? String(f.label) + ' is from ' + f.min + ' to ' + f.max + '.'
          : (f.integer && Math.floor(n) !== n) ? String(f.label) + ' is a whole number.' : '';
        if (why) { status = why + ' Nothing was sent.'; statusKind = 'no'; drawFoot(); boxes[i].box.focus(); return; }
        pairs.push(f.key + '=' + fmt(n));
      }
      typed[key] = {};
      status = 'Sent. The server says here what it kept.'; statusKind = '';
      drawFoot();
      net('/menustaff save ' + key + ' ' + String(view.session) + ' ' + String(view.revision) + ' ' + pairs.join(' '));
    };
    var again = el('button', 'tsbtn', 'Draw again');
    again.onclick = function () { typed[key] = {}; status = ''; statusKind = ''; drawFoot(); net('/menustaff view'); };
    var own = el('button', 'tsbtn', 'Its own numbers');
    own.onclick = function () {
      boxes.forEach(function (b) { b.box.value = fmt(b.f.def); mine[b.f.key] = b.box.value; });
      status = 'Every value is its own number again, not saved yet. Save keeps it.'; statusKind = '';
      drawFoot();
    };
    row.appendChild(saveBtn); row.appendChild(again); row.appendChild(own);
    elBody.appendChild(row);
    elBody.appendChild(table);
  }
  function drawLater(t) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', String(t.label)));
    card.appendChild(el('div', 'desc', String(t.needs || 'Not ready yet.')));
    elBody.appendChild(card);
  }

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
  function officeSay(line) {
    if (window.thornswoodNet && window.thornswoodNet.say) window.thornswoodNet.say(line);
    status = 'Sent. The server answers in the chat.'; statusKind = '';
    drawFoot();
  }

  /*
    THE COMPANY'S TERMS, FOR STAFF (#512, #2695, Patrick, 18 Oct): the server
    proposes, staff confirm. The terms in force, the proposal waiting with
    each change, who proposed it and when, and every term to set and
    propose. Confirm asks twice. Everything here is the server's, under
    officePage.company, and the server checks staff again on every line.
  */
  function officeCompany(c) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'The company\'s terms'));
    var fields = Array.isArray(c && c.fields) ? c.fields : [];
    card.appendChild(el('div', 'desc', (c && c.changed)
      ? 'Last changed ' + whenOpens(Number(c.changed.at) || 0) + '. Who changed it is in the staff log.'
      : 'These are the terms the company shipped with.'));
    var p = c && c.pending;
    if (p) {
      var list = (Array.isArray(p.changes) ? p.changes : []).map(function (ch) {
        return String(ch.label || ch.term) + ' from ' + String(ch.from) + ' to ' + String(ch.to);
      }).join('; ');
      officeRow(card, 'Proposed: ' + list, (p.by ? 'by ' + String(p.by) + ', ' : '') + whenOpens(Number(p.at) || 0), [
        officeButton('Confirm', '/companyterms confirm ' + String(Number(p.at) || 0), 'Press again to change the company\'s terms'),
        officeButton('Drop', '/companyterms drop ' + String(Number(p.at) || 0))
      ]);
      var keep = Number(p.openHaulsKeepTerms) || 0;
      card.appendChild(el('div', 'desc', keep + (keep === 1 ? ' open haul keeps' : ' open hauls keep') +
        ' the terms it was posted under.'));
    } else {
      card.appendChild(el('div', 'desc', 'Nothing is proposed.'));
    }
    var inputs = [];
    fields.forEach(function (f) {
      if (!f || typeof f.key !== 'string') return;
      var box;
      if (f.kind === 'choice') {
        box = document.createElement('select');
        (Array.isArray(f.choices) ? f.choices : []).forEach(function (ch) {
          var opt = document.createElement('option');
          opt.value = String(ch);
          opt.textContent = String(ch);
          if (String(ch) === String(f.value)) opt.selected = true;
          box.appendChild(opt);
        });
      } else {
        box = document.createElement('input');
        box.value = String(f.value);
        box.placeholder = f.kind === 'percent' ? 'percent' : 'gold';
      }
      box.setAttribute('aria-label', String(f.label || f.key));
      inputs.push({ f: f, box: box });
      officeRow(card, String(f.label || f.key), f.kind === 'percent' ? String(f.value) + '%' : String(f.value), [box]);
    });
    var send = officeButton('Propose', function () {
      var pairs = [];
      for (var i = 0; i < inputs.length; i++) {
        var f = inputs[i].f;
        var v = String(inputs[i].box.value || '').trim();
        if (f.kind !== 'choice' && !/^\d+$/.test(v)) {
          status = String(f.label || f.key) + ' is a whole number.'; statusKind = 'no';
          drawFoot();
          return '';
        }
        if (v !== String(f.value)) pairs.push(f.key + '=' + v);
      }
      if (!pairs.length) {
        status = 'Change a term first. Those are the terms in force.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/companyterms propose ' + pairs.join(' ');
    });
    officeRow(card, '', '', [send]);
    card.appendChild(el('div', 'desc', 'The terms change only when staff confirm a proposal here, and every press ' +
      'goes in the staff log with your name. Hauls already posted keep the terms they were posted under.'));
    return card;
  }

  var OFFICE_ARM_MS = 5000;
  var officeArmed = null;
  function resetOfficeArm() {
    if (officeArmed) { officeArmed.button.textContent = officeArmed.text; }
    officeArmed = null;
  }

  /* Only one Office action may await its second press, for five seconds. */
  function officeButton(text, line, twice) {
    var b = el('button', 'stop', text);
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      var again = officeArmed && officeArmed.button === b && Date.now() < officeArmed.until;
      resetOfficeArm();
      if (twice && !again) {
        var armed = { button: b, text: text, until: Date.now() + OFFICE_ARM_MS };
        officeArmed = armed;
        b.textContent = twice;
        setTimeout(function () { if (officeArmed === armed) resetOfficeArm(); }, OFFICE_ARM_MS);
        return;
      }
      var said = typeof line === 'function' ? line() : line;
      if (said) officeSay(said);
    };
    return b;
  }

  function officeRow(card, who, extra, buttons) {
    var row = el('div', 'guest wrap');
    var name = el('span', 'who', who);
    if (extra) name.appendChild(el('span', 'dim', ' ' + extra));
    row.appendChild(name);
    (buttons || []).forEach(function (b) { row.appendChild(b); });
    card.appendChild(row);
    return row;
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
    if (o.staff) {
      officeHeld(wrap, 'Staff', 'Staff hold no office, but you end claims and set rent at any building, in any ' +
        'hold or none. At a building whose hold you do not keep you act as staff, and every press goes in the ' +
        'staff log with your name.');
    }
    // Where the world is, for staff (#513): propose, confirm and drop a move.
    if (o.world) wrap.appendChild(officeWorld(o.world));
    if (o.steward || o.staff) wrap.appendChild(officeDoor(o.door));
    // The trade ships' ports and routes (#2700), staff only, while the ships are on.
    if (o.ships) wrap.appendChild(officeShips());
    if (o.staff) {
      var transport=el('div','card');
      transport.appendChild(el('div','name','Carriages and ferries'));
      officeRow(transport,'','',[officeButton('Fares and drivers','/ride staff all')]);
      wrap.appendChild(transport);
    }
    // The trade carts' stops and roads (#3158), staff only, while the carts are on.
    if (o.carts) wrap.appendChild(officeCarts());
    if (o.steward) wrap.appendChild(officeBoards(o.boards));
    // The company's terms, for staff (#512, #2695): propose, confirm and drop.
    if (o.company) wrap.appendChild(officeCompany(o.company));
    // The crafting tools, for staff (#3167): ranks, a stuck recipe, and giving back what was lost.
    if (o.craft) officeCraft(wrap, o.craft);
    // Who is down, for staff (#6409): stand up, the wake, the clock, and the minutes.
    downClocks = [];
    if (o.down) officeDown(wrap, o.down);
    elBody.appendChild(wrap);
  }

  /*
    WHO IS DOWN, FOR STAFF (#6409): everybody down in the world now, where,
    the time left or who holds the clock, and whether the world or a person
    put them down. Stand up, Wake now (asked twice) and Hold the clock or
    Let the clock run, never on yourself; and the downed minutes for the
    next person to go down, a setting the server keeps. Everything here is
    the server's, under officePage.down, and the server checks staff again
    on every line. left is counted here from when the view arrived (downAt).
  */
  var downClocks = [];   // [{ el, until }], the times left drawn now, counted every second
  var downAt = 0;        // when the view with the times left arrived, on this machine's clock
  function downClock(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(secs / 60), r = secs % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function countDownClocks() {
    var now = Date.now();
    downClocks.forEach(function (c) { c.el.textContent = ' ' + downClock(c.until - now) + ' left.'; });
  }
  if (typeof setInterval === 'function') setInterval(countDownClocks, 1000);

  function officeDown(wrap, d) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Who is down'));
    card.appendChild(el('div', 'desc', 'Everybody down in the world now. When a person put somebody down, their clock is ' +
      'when the question is asked: hold it while you ask, then stand them up or let the wake happen. Silence is the ' +
      'temple. Every press goes in the staff log with your name.'));
    var people = Array.isArray(d.people) ? d.people : [];
    if (!people.length) card.appendChild(el('div', 'inn', 'Nobody is down now.'));
    people.forEach(function (p) {
      var pid = Number(p.pid) || 0;
      var who = String(p.name || 'somebody');
      var extra = 'at ' + String(p.where || 'somewhere unknown') + ', put down by ' + String(p.by || 'the world') + '.';
      var buttons = [];
      if (!p.self) {
        buttons.push(officeButton('Stand up', '/downstaff up ' + pid, 'Press again to stand ' + who + ' up'));
        buttons.push(officeButton('Wake now', '/downstaff wake ' + pid, 'Press again to wake ' + who + ' at the temple'));
        buttons.push(p.held ? officeButton('Let the clock run', '/downstaff run ' + pid)
                            : officeButton('Hold the clock', '/downstaff hold ' + pid));
      }
      var row = officeRow(card, who, extra, buttons);
      // The time left, or who holds the clock, beside the name, before the buttons.
      var said = row.children[0];
      if (p.held) {
        said.appendChild(el('span', 'dim', ' Clock held at ' + downClock(Number(p.left) || 0) +
          (p.heldBy ? ' by ' + String(p.heldBy) : '') + '.'));
      } else {
        var left = el('span', 'dim', '');
        said.appendChild(left);
        downClocks.push({ el: left, until: (downAt || Date.now()) + (Number(p.left) || 0) });
      }
      if (p.self) said.appendChild(el('span', 'dim', ' You: another staff member settles your down.'));
    });
    countDownClocks();
    wrap.appendChild(card);

    var mc = el('div', 'card');
    var least = Number(d.least) || 1, most = Number(d.most) || 30;
    mc.appendChild(el('div', 'name', 'The downed clock'));
    mc.appendChild(el('div', 'desc', 'Somebody who goes down has ' + (Number(d.minutes) || 0) +
      (Number(d.minutes) === 1 ? ' minute' : ' minutes') + ' before they wake at the temple. A change here is for the ' +
      'next person to go down; anybody down now keeps their clock. The server keeps it, with no release. ' +
      least + ' to ' + most + ' minutes.'));
    var mins = document.createElement('input');
    mins.setAttribute('aria-label', 'Downed minutes');
    mins.placeholder = 'minutes';
    var setMins = officeButton('Set', function () {
      var n = Number(String(mins.value || '').trim());
      if (!(n >= least && n <= most) || Math.floor(n) !== n) {
        status = 'The downed clock is a whole number of minutes from ' + least + ' to ' + most + '.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/downstaff minutes ' + n;
    });
    mins.onkeydown = function (ev) { if (ev && ev.key === 'Enter') setMins.onclick(ev); };
    officeRow(mc, '', '', [mins, setMins]);
    wrap.appendChild(mc);
  }

  /*
    THE CRAFTING TOOLS, FOR STAFF (#3167, Patrick, 22 Oct: on the Office
    page, not commands). Pick somebody in the world, then their ranks with
    Raise, a recipe check that says why a recipe is stuck, and Give back.
    Everything here is the server's, under officePage.craft, and the server
    checks staff again on every line. Raise and Give back ask twice, and
    neither is offered on yourself: another staff member does it.
  */
  function officeCraft(wrap, c) {
    var them = c && c.them;
    var people = Array.isArray(c && c.people) ? c.people : [];
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', them ? 'Crafting: ' + String(them.name) : 'Crafting'));
    if (!them) {
      card.appendChild(el('div', 'desc', 'Pick somebody in the world to see their ranks, check a recipe they cannot ' +
        'make, or give back something they lost. Every change goes in the staff log with your name.'));
      if (!people.length) card.appendChild(el('div', 'inn', 'Nobody is in the world to pick.'));
      people.forEach(function (p) {
        officeRow(card, String(p.name || 'somebody'), 'profile ' + (Number(p.pid) || 0),
          [officeButton('Pick', '/craftstaff pick ' + (Number(p.pid) || 0))]);
      });
      wrap.appendChild(card);
      return;
    }
    var pid = Number(them.pid) || 0;
    var who = String(them.name || 'them');
    officeRow(card, 'Profile ' + pid, them.self ? 'you: check only, another staff member changes you' : '',
      [officeButton('Pick somebody else', '/craftstaff pick -')]);
    wrap.appendChild(card);

    // Ranks: one step up through the rulebook, or the rulebook's reason it will not.
    var ranks = el('div', 'card');
    ranks.appendChild(el('div', 'name', 'Ranks'));
    var list = Array.isArray(them.ranks) ? them.ranks : [];
    ranks.appendChild(el('div', 'desc', list.length
      ? 'A raise is one rank, and gives what a rank always gives: a skill point, and a spell point for a mage\'s ' +
        'school or an Enchanter\'s staff spells. Their count toward the next rank starts again at 0.'
      : who + ' has no class, profession or school yet.'));
    list.forEach(function (k) {
      var name = String(k.name || k.key);
      var rank = cap(k.rank);
      var at = Number(k.need) > 0 ? rank + ', ' + (Number(k.work) || 0) + ' of ' + Number(k.need) + ' toward ' + cap(k.next || '') : rank;
      var buttons = [];
      if (k.next && !them.self) {
        buttons.push(officeButton('Raise to ' + cap(k.next), '/craftstaff raise ' + pid + ' ' + String(k.key),
          'Press again to make ' + who + ' ' + cap(k.next) + ' in ' + name));
      }
      var row = officeRow(ranks, name, at, buttons);
      if (!k.next && k.why) row.appendChild(el('span', 'dim', ' ' + String(k.why) + '.'));
    });
    wrap.appendChild(ranks);

    // A recipe: what the craft gate says, and what their game was handed.
    var rc = el('div', 'card');
    rc.appendChild(el('div', 'name', 'Owned recipes and kept smelts'));
    rc.appendChild(el('div', 'desc', 'This check searches only profession-owned recipes and the kept smelting recipes. ' +
      'Unowned recipes are outside this check. Type part of the name of what it makes. For a match, the server says whether ' + who +
      ' may make it, and why not, and whether their game lists it.'));
    var ask = document.createElement('input');
    ask.setAttribute('aria-label', 'Owned recipe or kept smelt output name');
    ask.placeholder = 'owned recipe output';
    var check = officeButton('Check', function () {
      var w = String(ask.value || '').trim();
      if (!w) { status = 'Type part of the name of what the recipe makes.'; statusKind = 'no'; drawFoot(); return ''; }
      return '/craftstaff recipe ' + pid + ' ' + w;
    });
    ask.onkeydown = function (ev) { if (ev && ev.key === 'Enter') check.onclick(ev); };
    officeRow(rc, '', '', [ask, check]);
    var ch = them.check;
    if (ch) {
      var rows = Array.isArray(ch.rows) ? ch.rows : [];
      if (!rows.length) rc.appendChild(el('div', 'inn', 'This check found no owned recipe or kept smelt making ' + String(ch.want) + '. Unowned recipes are outside this check.'));
      var stale = false;
      rows.forEach(function (x) {
        var what = x.half ? String(x.half) + (x.rank ? ', ' + cap(x.rank) : '') : '';
        var said;
        if (!x.may) said = String(x.why);
        else if (x.stale) said = 'They may make it, but their game was handed it as one to leave off the benches.';
        else if (x.asks) said = 'They may make it, and the server lists it. The game\'s own recipe asks for something first ' +
          '(a perk, an item or a spell), so the bench leaves it out until they have that.';
        else said = 'They may make it, and the server lists it for them.';
        if (!x.may && x.stale) said += ' Their game still lists it, from an older answer.';
        if (x.stale) stale = true;
        var row = officeRow(rc, String(x.name), what, []);
        row.appendChild(el('span', 'dim', ' ' + said));
      });
      if (ch.more) rc.appendChild(el('div', 'inn', 'More recipes than these match. Type more of the name.'));
      if (stale) {
        rc.appendChild(el('div', 'desc', 'Their game has an older answer than the craft gate gives now. Hand it the list, ' +
          'and say in the dev channel what changed for them just before: nothing should leave it old.'));
        officeRow(rc, '', '', [officeButton('Hand their game the list', '/craftstaff recipes ' + pid)]);
      }
    }
    wrap.appendChild(rc);

    // Give back: nothing records what somebody lost, so the reason is the record.
    if (them.self) return;
    var gb = el('div', 'card');
    gb.appendChild(el('div', 'name', 'Give back'));
    gb.appendChild(el('div', 'desc', 'Nothing records what somebody lost, so you go on what they and the logs say. Name ' +
      'the item, how many, and why: the reason goes in the staff log with your name, and ' + who + ' is told.'));
    var item = document.createElement('input');
    item.setAttribute('aria-label', 'Item to give back');
    item.placeholder = 'item';
    var count = document.createElement('input');
    count.setAttribute('aria-label', 'Count to give back');
    count.placeholder = 'how many';
    var why = document.createElement('input');
    why.setAttribute('aria-label', 'Reason for giving items back');
    why.placeholder = 'why: what they lost, and how';
    var give = officeButton('Give back', function () {
      var n = Number(String(count.value || '').trim());
      var thing = String(item.value || '').trim();
      var because = String(why.value || '').replace(/\|/g, ' ').trim();
      var no = !thing ? 'Name the item to give back.'
        : (!(n > 0) || Math.floor(n) !== n || n > 1000) ? 'How many is a whole number from 1 to 1000.'
        : !because ? 'Say why: what they lost, and how.' : '';
      if (no) { status = no; statusKind = 'no'; drawFoot(); return ''; }
      return '/craftstaff give ' + pid + ' ' + n + ' ' + thing.replace(/\|/g, ' ') + ' | ' + because;
    }, 'Press again to give it back to ' + who);
    officeRow(gb, '', '', [item, count]);
    officeRow(gb, '', '', [why, give]);
    wrap.appendChild(gb);
  }

  /* The trade ships' staff panel (#2700): ports, routes and ships, a draft staff confirm. */
  function officeShips() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade ships'));
    card.appendChild(el('div', 'desc', 'The ports, routes and ships. Open a crate at a dock within a minute before, to make it a port. ' +
      'Every edit is a draft, and nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Ports and routes', '/ship staff')]);
    return card;
  }

  /* The trade carts' staff panel (#3158): cart stops, roads and carts, a draft staff confirm. */
  function officeCarts() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade carts'));
    card.appendChild(el('div', 'desc', 'The cart stops, the roads between them, and the carts. Open a crate at a stop within a minute ' +
      'before, to make it a cart stop. A road\'s minutes are the least a loaded cart takes on it. Every edit is a draft, and ' +
      'nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Cart stops and roads', '/cart staff')]);
    return card;
  }

  /* The door the steward opened in the last minute: evict, and the rent. */
  function officeDoor(d) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', d ? String(d.name || 'This building') : 'At a door'));
    if (!d) {
      card.appendChild(el('div', 'desc', 'Open the door of a building, then open this page within a minute, to end a claim on it or set its rent.'));
      return card;
    }
    var r = d.rent;
    // Who owes rent here: the holder, and anybody who held it before (#3893).
    var owing = Array.isArray(d.owing) ? d.owing : [];
    card.appendChild(el('div', 'desc', (d.by ? 'Held by ' + d.by + '. ' : 'Nobody holds it. ') +
      (r ? 'Rent ' + r.amount + ' gold every ' + r.every + ' days, ' + r.owed + ' owed.' : 'No rent on it.')));
    // A steward settles only their own hold's buildings (#2551); the server says whose this one is.
    // Staff settle any building, as staff, and the server logs it.
    if (d.staff) {
      card.appendChild(el('div', 'desc', (d.where ? 'It answers to ' + String(d.where) + '. ' : 'It answers to no hold. ') +
        'You act as staff here: what you press goes in the staff log with your name.'));
    } else if (!d.ours) {
      card.appendChild(el('div', 'desc', d.where
        ? 'It answers to ' + String(d.where) + '. Only the Steward of ' + String(d.where) + ' or its Jarl ends a claim or sets rent here.'
        : 'It answers to no hold the server knows, so no steward ends a claim or sets rent here.'));
      return card;
    }
    // Rent handed over in person (#3895): Rent paid beside each who owes, the clock untouched.
    owing.forEach(function (o) { officeRow(card, String(o.name || 'somebody'), rentOwedText(o), rentPaidButtons(o)); });
    if (!d.by) {
      // A free building, granted to somebody in the world (#6894): it is theirs
      // beside the one property they claim themselves.
      var grant = Array.isArray(d.grant) ? d.grant : [];
      if (grant.length) {
        card.appendChild(el('div', 'desc', 'Grant it to somebody in the world. It is theirs beside the one property they claim themselves.'));
        grant.forEach(function (p) {
          officeRow(card, String(p.name || 'somebody'), '', [officeButton('Grant', '/office grant ' + (Number(p.pid) || 0),
            'Press again to grant ' + String(d.name || 'it') + ' to ' + String(p.name || 'them'))]);
        });
      }
      return card;
    }
    officeRow(card, '', '', [officeButton('Evict', '/evict', 'Press again to end ' + d.by + '\'s claim')]);
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Weekly rent in gold');
    input.placeholder = 'gold';
    var set = officeButton('Set rent', function () {
      var n = Number(String(input.value || '').trim());
      if (!(n > 0) || Math.floor(n) !== n) {
        status = 'The rent is a whole number of gold above 0.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') set.onclick(ev); };
    var buttons = [input, set];
    if (r) buttons.push(officeButton('No rent', '/rent -'));
    officeRow(card, 'Rent every 7 days', '', buttons);
    return card;
  }

  function rentOwedText(o) {
    return (Number(o.owed) || 0) + ' gold owed' + (o.holds ? '' : ', from when they held it');
  }

  /* An amount and Rent paid, for gold of rent somebody handed the steward (#3895). */
  function rentPaidButtons(o) {
    var input = document.createElement('input');
    input.setAttribute('aria-label', 'Rent paid in gold');
    input.placeholder = String(Number(o.owed) || 0);
    var paid = officeButton('Rent paid', function () {
      var raw = String(input.value || '').trim();
      var n = raw ? Number(raw) : (Number(o.owed) || 0);
      if (!(n > 0) || Math.floor(n) !== n) {
        status = 'Say how much gold was paid, as a whole number above 0.'; statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/rent paid ' + (Number(o.pid) || 0) + ' ' + n;
    });
    input.onkeydown = function (ev) { if (ev && ev.key === 'Enter') paid.onclick(ev); };
    return [input, paid];
  }

  /*
    THE WORLD, FOR STAFF (#513, Patrick, 17 Oct): server proposes, staff
    confirm. Where the world is, with its force when the stage names one and
    when it got there, the proposal waiting with when it was made and who
    made it while the server remembers (#2860: who moved the world is in the
    staff log, not here), and a button for every other stage to propose it. Confirm asks twice, because it moves the world for
    everybody. Everything here is the server's, under officePage.world, and
    the server checks staff again on every line.
  */
  function officeWorld(w) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'The world'));
    var st = (w && w.stage) || {};
    var name = String(st.name || st.id || 'the start');
    card.appendChild(el('div', 'desc', 'The world is at ' + name + '.' +
      (st.force ? ' Behind it: ' + String(st.force) + '.' : '') +
      (Number(st.since) > 0
        ? ' It got there ' + whenOpens(Number(st.since)) + '.'
        : ' It has been there from the start.') +
      (st.text ? ' ' + String(st.text) : '')));
    var p = w && w.pending;
    if (p) {
      var pname = String(p.name || p.id);
      officeRow(card, 'Proposed: ' + pname + (p.force ? ' (' + String(p.force) + ')' : ''),
        (p.by ? 'by ' + String(p.by) + ', ' : '') + whenOpens(Number(p.at) || 0), [
          officeButton('Confirm', '/world confirm ' + String(p.id) + ' ' + String(Number(p.at) || 0),
            'Press again to move the world to ' + pname + (p.notice ? ' and put up its notice' : '')),
          officeButton('Drop', '/world drop ' + String(Number(p.at) || 0))
        ]);
    } else {
      card.appendChild(el('div', 'desc', 'Nothing is proposed.'));
    }
    var others = (w && Array.isArray(w.stages) ? w.stages : []).filter(function (s) { return s && s.id !== st.id; });
    if (others.length) {
      var row = officeRow(card, 'Propose', '', []);
      others.forEach(function (s) {
        row.appendChild(officeButton(String(s.name || s.id), '/world propose ' + String(s.id)));
      });
    } else {
      card.appendChild(el('div', 'desc', 'There is no other stage in the list to propose.'));
    }
    card.appendChild(el('div', 'desc', 'The world moves only when staff confirm a proposal here, and every press ' +
      'goes in the staff log with your name.'));
    return card;
  }

  /* Any of the boards, moved to where the steward stands. */
  function officeBoards(boards) {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'The notice boards'));
    card.appendChild(el('div', 'desc', 'Stand where a board should go and press its town. It moves to where you stand, and its box with it.'));
    var row = officeRow(card, '', '', []);
    (Array.isArray(boards) ? boards : []).forEach(function (h) {
      var where = String(h.where || h.hold);
      row.appendChild(officeButton(where, '/board move ' + String(h.hold), 'Press again to move ' + where + '\'s board here'));
    });
    return card;
  }

  // ------------------------------------------------------------ drawing --
  function draw(force) {
    if (!root) return;
    var list = tabs();
    if (!tabOf(tab)) tab = list.length ? list[0].key : '';
    var key = JSON.stringify([tab, list, tab === 'office' ? office : (view && view.at)]);
    elNav.textContent = '';
    list.forEach(function (t) {
      var b = el('button', t.key === tab ? 'on' : '', String(t.label));
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', t.key === tab ? 'true' : 'false');
      b.setAttribute('data-tab', t.key);
      if (t.key === 'office') b.appendChild(el('span', 'sum', officeSummary()));
      else if (!t.ready) b.appendChild(el('span', 'later', 'later'));
      b.onclick = function () { if (tab !== t.key) { tab = t.key; status = ''; statusKind = ''; resetOfficeArm(); draw(true); } };
      elNav.appendChild(b);
    });
    // The open tab is built again only when what it is drawn from moved (#4475), so a field being typed in stays.
    if (!force && key === drawnKey) { drawFoot(); return; }
    drawnKey = key;
    resetOfficeArm();
    elBody.textContent = '';
    var t = tabOf(tab);
    if (!t) elBody.appendChild(el('p', 'lead', 'There is nothing on this menu for you.'));
    else if (t.key === 'office') {
      elBody.appendChild(el('p', 'lead', 'The offices your Discord roles give you. The Jarl of a hold names its Court, its Steward and ' +
        'its Guards. A steward ends a claim and sets the rent at a door, and moves their hold\'s notice board. A guard keeps the ' +
        'cells of their hold\'s jail. Staff hold no office, but end a claim and set the rent at any door, and have every staff ' +
        'tool here; each press is logged for staff.'));
      drawOffice();
    } else if (!t.ready) drawLater(t);
    else drawSettings(t.key);
    drawFoot();
  }

  function open() {
    if (!tabs().length) return;
    build();
    if (!shown) {
      shown = true;
      status = ''; statusKind = '';
      root.className = 'on';
      draw(true);
      // What is on it is read again as it opens: the offices with the K view, the settings with the menu's own.
      net('/pick refresh');
      if (view && Array.isArray(view.tabs) && view.tabs.length) net('/menustaff view');
      if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
      tell('opened');
    } else draw(true);
  }
  /* how: '' a close, 'escape' Escape (the next Escape is Skyrim's), 'skyrim' the button (the same). */
  function close(how) {
    if (!shown) return;
    shown = false;
    resetOfficeArm();
    if (root) root.className = '';
    tell('closed');
    if (how) tell(how);
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) return;
    if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); close('escape'); }
  });

  window.thornswoodMenu = {
    open: open,
    close: function () { close(''); },
    toggle: function () { if (shown) close(''); else open(); },
    isOpen: function () { return shown; },
    has: function () { return tabs().length > 0; },
    setData: function (v) {
      view = (v && typeof v === 'object') ? v : null;
      if (view && view.said) { status = ''; statusKind = ''; }
      sayHas();
      if (shown) draw(false);
    },
    setOffice: function (o) {
      var next = (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
      // Kept as its own copy: what the K view holds may change under it, and only a new view redraws the tab.
      var text = JSON.stringify(next);
      if (text === officeText) return;
      officeText = text;
      office = next ? JSON.parse(text) : null;
      downAt = Date.now();
      sayHas();
      if (shown) draw(false);
    }
  };
  tell('ready');
})();
