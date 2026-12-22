'use strict';
/*
  What J reads: the journals the server sent, for the Esc menu's Journal page
  (thornswood-menu-journal.js draws it), and the two lists drawn here inside the
  menu: a group's book, for who is in one, and every town's board, for staff.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodJournal = {
      open, close, toggle, isOpen, setData, setJournals, journals, setFacing }
    page -> plugin  'journal:ready'
    plugin -> page  setFacing({ id, name }) or setFacing(null): who the look
                    prompt was drawn for

  A book's lines go out as /book. Nobody is told to type them, and no help
  names them (Patrick, 4 Oct: buttons, not commands; #1630).
*/
(function () {
  if (window.thornswoodJournal) { return; }

  var ID = 'ts-journal';
  var data = null;
  /*
    The journals: what this person owns, what is shared with them and the
    answer to their last save. The server sends them on a property of their
    own (thornswoodSocialJournals) when they change or the panel opens, not
    in the P and J panel it sends every time anything on it moves (#4485).
  */
  var journalData = null;
  var shown = false, escHost = null;
  var root = null;
  var destructiveArm = null, destructiveTimer = 0, destructiveHeld = '';
  var groupFieldError = null;
  var DESTRUCTIVE_ARM_MS = 5000; // The same second-press window as Office.
  var openGroup = '';
  var escSection = 'books';
  // Who was in front of you when J opened, { id, name }, or null. The plugin
  // hands it over from the look prompt (#1630); see setFacing.
  var facing = null;
  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'journal:' + what); }
    catch (e) { }
  }

  function net(line) {
    try { return !!(window.thornswoodNet && window.thornswoodNet.say(line)); } catch (e) { return false; }
  }

  /*
    THE LOOK IS THE K PANEL'S. Patrick, 23 September, playing on dev: "Also
    the journal menu works but is ugly asf and doesn't match the theme we use
    with our other menus". It had been drawn from another template: system-ui
    sans serif, rounded 12px and 7px corners, flat grey #1b1f26 and a brass
    #d9ab52, which is the To Do List web page's palette and not the game's.
    Every colour below is one thornswood-skills.js already uses, and the rest
    follows it too: the Palatino stack (fonts on the machine, never one off
    the network, because this is the game's own browser), parchment text,
    gold hairlines, square corners, the dark vignette behind the panel,
    uppercase gold buttons with one gold primary, and gold scrollbars.
    tools/test-journal-theme.js fails on a colour here that the K panel does
    not use.

    Only the look changed. The grid, the sizes, the ids and classes the
    script reads and every line it sends are as they were.

    No :hover and no transitions, for the reason the K panel has none (see
    the head of thornswood-skills.js). The journal and page you picked are
    lit by the click, and the cursor still turns into a hand.

    The front's own stylesheet, in this same document, sets margin, padding,
    border and background to nothing on every element (measured in its
    build.js on 24 September), so each rule sets what it needs rather than
    leaning on the browser's defaults.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:var(--text,#d9cfb4)}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' .panel{width:1040px;max-width:calc(100vw - 48px);height:660px;',
    '  max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid var(--edge,rgba(198,170,109,.42));',
    '  outline:1px solid var(--line,rgba(198,170,109,.14));outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:var(--bright,#f6e9c8);border-bottom:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' .cols{display:grid;grid-template-columns:280px 1fr;overflow:hidden}',
    '#' + ID + ' .side{overflow:auto;border-right:1px solid var(--line,rgba(198,170,109,.22));padding:16px 14px;',
    '  font-size:15px}',
    '#' + ID + ' .main{overflow:auto;padding:18px 24px;font-size:17px}',
    '#' + ID + ' .foot{padding:12px 24px;border-top:1px solid var(--line,rgba(198,170,109,.22));display:flex;gap:10px;',
    '  align-items:center;font-size:13.5px;font-style:italic;color:var(--dim,rgba(217,207,180,.7))}',
    '#' + ID + ' h3{margin:14px 0 7px;padding-bottom:6px;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:var(--acc,rgba(198,170,109,.85));font-weight:normal;border-bottom:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' h3:first-child{margin-top:0}',
    // The K panel's button at 11px rather than its 13px. Uppercase and spaced
    // is wider than the old buttons were, and at 12px Save no longer fit on
    // the line with the page's title and went onto one of its own, pushing
    // the text box down (measured in Edge at 1920 by 1080, 24 September).
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.25));color:var(--acc,#e9d19b);',
    '  padding:6px 12px;font-size:14px;line-height:18px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' button.go{background:var(--acc,#c6aa6d);border-color:var(--acc,#e9d19b);color:var(--acc-ink,#1b1205)}',
    // A journal in the list and a page tab are names rather than actions, so
    // they read as the K panel's cards and choices do, not as its buttons.
    '#' + ID + ' .item{display:block;width:100%;text-align:left;margin-bottom:6px;',
    '  padding:9px 12px;border:1px solid var(--line,rgba(198,170,109,.30));background:var(--panel,rgba(0,0,0,.20));',
    '  color:var(--bright,#f6e9c8);font-size:15px;letter-spacing:.02em;text-transform:none;white-space:normal}',
    '#' + ID + ' .item.sel{border-color:var(--edge,rgba(198,170,109,.55));background:var(--accsoft,rgba(120,94,44,.24));',
    '  box-shadow:inset 3px 0 0 0 var(--acc,#c6aa6d)}',
    '#' + ID + ' .item.go{text-align:center;font-size:12px;letter-spacing:.14em;text-transform:uppercase;',
    '  background:var(--acc,#c6aa6d);border-color:var(--acc,#e9d19b);color:var(--acc-ink,#1b1205)}',
    '#' + ID + ' .item .c{float:right;color:var(--dim,rgba(217,207,180,.7));font-size:12px;font-style:italic}',
    '#' + ID + ' button[data-page]{font-size:13.5px;letter-spacing:.02em;text-transform:none;color:var(--text,#d9cfb4);',
    '  border-color:var(--line,rgba(198,170,109,.30));background:var(--panel,rgba(0,0,0,.20))}',
    '#' + ID + ' button[data-page].go{border-color:var(--acc,#e9d19b);background:var(--accsoft,rgba(201,162,75,.20));color:var(--bright,#f6e9c8)}',
    '#' + ID + ' input,#' + ID + ' textarea,#' + ID + ' select{font-family:inherit;font-size:16px;color:var(--bright,#f6e9c8);',
    '  background:var(--field,rgba(0,0,0,.35));border:1px solid var(--line,rgba(198,170,109,.30));padding:8px 10px;width:100%}',
    '#' + ID + ' input:focus,#' + ID + ' textarea:focus,#' + ID + ' select:focus{border-color:var(--edge,rgba(198,170,109,.55))}',
    // the list the select drops down is drawn on its own, so it gets a solid
    // colour rather than a see-through one
    '#' + ID + ' option{background:var(--field,#1b1205);color:var(--text,#d9cfb4)}',
    '#' + ID + ' textarea{min-height:300px;resize:vertical;line-height:1.55;font-size:15px}',
    '#' + ID + ' .bar{display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap}',
    '#' + ID + ' .bar .grow{flex:1}',
    '#' + ID + ' .none{color:var(--dim,rgba(217,207,180,.7));font-style:italic;padding:8px 2px;line-height:1.55}',
    '#' + ID + ' .read{white-space:pre-wrap;line-height:1.65;font-size:17px;color:var(--text,#d9cfb4)}',
    '#' + ID + ' .from{color:var(--dim,rgba(217,207,180,.7));font-style:italic;font-size:12.5px;margin-bottom:10px}',
    '#' + ID + ' .main b{font-weight:normal;font-size:16.5px;color:var(--bright,#f6e9c8)}',
    // The K panel's scrollbars, the same rules scoped to this panel, so the
    // journal has them whether or not the K panel's page loaded first.
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:var(--panel,rgba(0,0,0,.25))}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:var(--line,rgba(198,170,109,.35));border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-thumb:active{background:var(--edge,rgba(233,209,155,.55));background-clip:padding-box}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}'
  ].join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel">' +
      '<div class="cols">' +
      '<div class="side" id="' + ID + '-side"></div>' +
      '<div class="main" id="' + ID + '-main"></div>' +
      '</div>' +
      '<p id="' + ID + '-field-reason" role="status" aria-live="polite" style="display:none;margin:0;padding:0 18px"></p>' +
      '</div>';
    document.body.appendChild(root);
    root.addEventListener('input', resetDestructive);
    root.addEventListener('input', function (ev) {
      if (groupFieldError && ev.target === groupFieldError.field) clearGroupFieldError();
    });
    root.addEventListener('click', function (ev) {
      if (destructiveArm && ev.target !== destructiveArm.button) resetDestructive();
    }, true);
    root.addEventListener('keydown', function (ev) {
      if (shown && destructiveHeld && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault(); ev.stopPropagation(); return;
      }
      var button = ev.target;
      if (!shown || !button || button.tagName !== 'BUTTON' ||
          (button.getAttribute('data-g') !== 'disband' && button.getAttribute('data-g') !== 'remove') || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault(); ev.stopPropagation();
      if (ev.repeat || destructiveHeld) return;
      destructiveHeld = ev.key;
      button.click();
    }, true);
    document.addEventListener('keyup', function (ev) {
      if (ev.key === destructiveHeld) { destructiveHeld = ''; ev.preventDefault(); }
    });
    window.addEventListener('blur', function () { destructiveHeld = ''; resetDestructive(); });
    document.addEventListener('keydown', function (ev) {
      if (shown && ev.key === 'Escape' && !ev.repeat && destructiveArm) { ev.preventDefault(); resetDestructive(); }
    });
    return root;
  }

  // True when a key would go into a title, a page or any other text field.
  function typing(el) {
    if (!el || !el.tagName) { return false; }
    var t = String(el.tagName).toUpperCase();
    return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || !!el.isContentEditable;
  }

  // The quote too: a role or a price line's name goes inside an attribute
  // (data-role, data-name), and a name with a quote in it would end it there.
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function resetDestructive() {
    if (destructiveArm) destructiveArm.button.textContent = destructiveArm.text;
    destructiveArm = null;
    if (destructiveTimer) clearTimeout(destructiveTimer);
    destructiveTimer = 0;
  }

  // A mounted control and an unchanged authoritative view, never a cached
  // command alone. A redraw or changed ownership cannot inherit an arm.
  function confirmDestructive(button, current, wording, send) {
    if (!shown || !root.contains(button)) return;
    var target = current();
    if (!target) { resetDestructive(); return; }
    var snapshot = JSON.stringify(target);
    var again = destructiveArm && destructiveArm.button === button &&
      destructiveArm.snapshot === snapshot && Date.now() < destructiveArm.until;
    resetDestructive();
    if (again) { send(); return; }
    var armed = {button:button,text:button.textContent,snapshot:snapshot,until:Date.now()+DESTRUCTIVE_ARM_MS};
    destructiveArm = armed;
    button.textContent = 'Press again to ' + wording;
    destructiveTimer = setTimeout(function () {
      if (destructiveArm === armed) resetDestructive();
    }, DESTRUCTIVE_ARM_MS);
  }

  function escSections() {
    var result = [];
    if (data && data.boards && (data.boards.list || []).length) result.push('boards');
    if (data && data.group && data.group.show) result.push('books');
    return result;
  }
  function drawSide() {
    var side = root.querySelector('#' + ID + '-side');
    var html = '';
    var group = data && data.group;
    if (group && group.show && escSection === 'books') {
      html += '<h3>Group</h3>';
      var gb = group.books || [];
      if (!gb.length) { html += '<div class="none">No book yet.</div>'; }
      for (var gi = 0; gi < gb.length; gi++) {
        html += '<button class="item' + (gb[gi].id === openGroup ? ' sel' : '') +
                '" data-group="' + esc(gb[gi].id) + '">' + esc(gb[gi].name) +
                '<span class="c">' + esc(gb[gi].kind) + '</span></button>';
      }
      if (group.canBusiness || group.canFaction) {
        html += '<input id="' + ID + '-gname" aria-label="Group name" placeholder="A name">';
        if (group.canBusiness) {
          html += '<button class="item go" data-found="business">New business</button>';
        }
        if (group.canFaction) {
          html += '<button class="item go" data-found="faction">New faction</button>';
        }
      }
    }
    if (escSection === 'boards') html += boardsSide();
    put(side, html, 'side');

    var groupBtns = side.querySelectorAll('button[data-group],button[data-found]');
    for (var gbi = 0; gbi < groupBtns.length; gbi++) {
      groupBtns[gbi].onclick = function () {
        if (!shown || !root.contains(this)) return;
        var found = this.getAttribute('data-found');
        if (found) {
          var nameEl = root.querySelector('#' + ID + '-gname');
          var gname = nameEl ? String(nameEl.value || '').trim() : '';
          clearGroupFieldError();
          if (!needGroupField('gname', 'Give the group a name first.')) return;
          net('/book new ' + found + ' ' + gname);
          return;
        }
        var groupId = this.getAttribute('data-group');
        openGroup = groupId; draw();
      };
    }
    var boardBtns = side.querySelectorAll('button[data-board]');
    for (var bb = 0; bb < boardBtns.length; bb++) {
      boardBtns[bb].onclick = function () {
        var hold = this.getAttribute('data-board');
        net('/board ' + hold); draw();
      };
    }
  }

  /*
    BOARDS (issue 1627). Every town's notice board, read only, from anywhere, and
    the jobs you have taken under it. It was /board <hold> and /jobs, typed;
    Patrick, 4 Oct: nothing people do is a chat command. Picking a town sends
    /board <town>, which nobody is told to type, and the server answers by
    putting that board in this panel's data (boards.read). Which town is
    lit is the server's answer, not a guess here, so after a restart none is.
    Posting, taking and handing back stay at the board itself, on its panel.
  */
  function boardsSide() {
    var bv = data && data.boards;
    var towns = (bv && bv.list) || [];
    if (!towns.length) { return ''; }
    var reading = (bv.read && bv.read.hold) || '';
    var html = '<h3>Boards</h3>';
    for (var i = 0; i < towns.length; i++) {
      html += '<button class="item' + (towns[i].hold === reading ? ' sel' : '') +
              '" data-board="' + esc(towns[i].hold) + '">' + esc(towns[i].where || towns[i].hold) + '</button>';
    }
    return html;
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* When a post went up, as the board panel says it: 6:43 PM, 15 Oct (#2554). */
  function postedAt(at) {
    var t = Number(at);
    if (!(t > 0)) { return ''; }
    var d = new Date(t);
    var h = d.getHours();
    var m = d.getMinutes();
    var half = h < 12 ? 'AM' : 'PM';
    h = h % 12;
    if (h === 0) { h = 12; }
    return h + ':' + (m < 10 ? '0' : '') + m + ' ' + half + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function drawBoards(main) {
    var bv = data && data.boards;
    var read = bv && bv.read;
    if (!read) {
      put(main, '<div class="none">Pick a town under Boards to read its notice board.</div>');
      return;
    }
    var out = '<div class="from">The notice board in ' + esc(read.where || read.hold) +
              '. Post, take and hand back at the board itself.</div>';
    var wall = read.wall || [];
    if (!wall.length) { out += '<div class="none">Nothing on it.</div>'; }
    for (var i = 0; i < wall.length; i++) {
      var row = wall[i];
      var kind = row.letter ? 'Letter' : (row.haul ? 'Haul' : (row.job ? 'Job' : 'Notice'));
      /*
        A notice or a job has a title and a body (#2554): the title heads
        it, with Job or Notice, a job's reward, who and when, and the body is
        under it. This page is only for reading, so nothing is folded away.
      */
      if (!row.letter && !row.haul) {
        out += '<div style="margin-bottom:14px"><b>' + esc(row.n) + '. ' + esc(row.title) + '</b><br>' +
               kind + (row.job ? ', ' + esc(String(Number(row.reward) || 0)) + ' gold reward' : '') + ', ' +
               esc(row.name) + (row.at ? ', ' + esc(postedAt(row.at)) : '') +
               (row.taken ? ', taken by ' + esc(row.taken) : '') +
               '<div class="read">' + esc(row.text) + '</div></div>';
        continue;
      }
      out += '<div style="margin-bottom:14px"><b>' + esc(row.n) + '. ' + kind + ', ' + esc(row.name) +
             (row.taken ? ', taken by ' + esc(row.taken) : '') + '</b>' +
             '<div class="read">' + esc(row.text) + '</div></div>';
    }
    var older = Number(read.older) || 0;
    if (older > 0) {
      out += '<div class="none">' + older + (older === 1 ? ' older one is' : ' older ones are') +
             ' up and not on the wall.</div>';
    }
    var jobs = (bv && bv.jobs) || [];
    out += '<h3 style="margin-top:20px">Your jobs</h3>';
    if (!jobs.length) { out += '<div class="none">You have taken none.</div>'; }
    for (var j = 0; j < jobs.length; j++) {
      var job = jobs[j];
      var what = job.letter ? 'Letter' : (job.haul ? 'Haul' : 'Job');
      var head = (!job.letter && !job.haul)
        ? esc(job.title) + '</b><br>' + esc(String(Number(job.reward) || 0)) + ' gold reward'
        : '</b>';
      out += '<div style="margin-bottom:14px"><b>' + esc(job.where || job.hold) + ', ' + esc(job.n) + '. ' +
             what + ', for ' + esc(job.name) + (job.letter || job.haul ? '' : ': ') + head +
             '<div class="read">' + esc(job.text) + '</div></div>';
    }
    if (jobs.length) {
      out += '<div class="none">A job is handed back at the board it came from.</div>';
    }
    put(main, out);
  }

  function groupBook() {
    var g = data && data.group;
    var rows = (g && g.books) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === openGroup) { return rows[i]; }
    }
    return null;
  }

  function leftWords(row) {
    if (row.on) { return 'here'; }
    if (!row.left) { return ''; }
    try {
      var d = new Date(row.left);
      if (isNaN(d.getTime())) { return ''; }
      return 'left ' + d.toLocaleString();
    } catch (e) { return ''; }
  }

  function gold(n) { return n == null || n === '' ? '' : String(n); }

  function drawGroup(main) {
    var book = groupBook();
    if (!book) { put(main, '<div class="none">Gone.</div>'); return; }
    var out = '<div class="from">' + esc(book.name) + ', ' + esc(book.kind) + '</div>';
    if (book.read) {
      out += '<b>People</b>';
      var people = book.people || [];
      if (!people.length) { out += '<div class="none">Nobody in it.</div>'; }
      for (var i = 0; i < people.length; i++) {
        var when = leftWords(people[i]);
        out += '<div class="read">' + esc(people[i].name) + ', ' + esc(people[i].role) +
               (when ? ', ' + esc(when) : '') + '</div>';
      }
      out += '<b>Prices</b>';
      if (book.frozen) {
        out += '<div class="none">Frozen: the owner\'s Discord account no longer holds Business Owner. ' +
               'Its prices cannot be set or submitted, and its lists in the holds\' boxes do not count ' +
               'until the role is back.</div>';
      }
      if (book.submitted && book.submitted.length) {
        out += '<div class="none">Submitted to ' + esc(book.submitted.join(', ')) + '.</div>';
      }
      if (book.canPrices) {
        out += '<div class="none">Leave the list on the notice board while you are standing at it. The list stays in the book.</div>';
      }
      var list = book.priceList || [];
      if (!list.length) { out += '<div class="none">No prices yet.</div>'; }
      for (var p = 0; p < list.length; p++) {
        out += '<div class="read">' + esc(list[p].name) +
               ' buy ' + esc(gold(list[p].buy)) + ' sell ' + esc(gold(list[p].sell));
        if (book.canPrices) {
          out += ' <button data-g="drop" data-name="' + esc(list[p].name) + '">Remove</button>';
        }
        out += '</div>';
      }
      if (book.canPrices) {
        out += '<div class="bar"><input id="' + ID + '-price-name" aria-label="Item name" placeholder="what">' +
               '<input id="' + ID + '-price-buy" aria-label="Buying price" placeholder="buy, blank if not">' +
               '<input id="' + ID + '-price-sell" aria-label="Selling price" placeholder="sell, blank if not">' +
               '<button data-g="price">Set price</button></div>';
      }
      out += '<b>Talk</b>';
      var chat = book.chat || [];
      if (!chat.length) { out += '<div class="none">Nothing said yet.</div>'; }
      for (var c = 0; c < chat.length; c++) {
        out += '<div class="read">(( ' + esc(chat[c].name) + ': ' + esc(chat[c].text) + ' ))</div>';
      }
    } else {
      out += '<div class="none">You cannot read this book.</div>';
    }
    if (book.speak) {
      out += '<div class="bar"><input id="' + ID + '-gline" aria-label="Out of character message" placeholder="out of character">' +
             '<button class="go" data-g="say">Say</button></div>';
    }
    if (book.invite) {
      /*
        factions.md: "You invite the character in front of you, or by name".
        The person in front is whoever the look prompt named when J opened,
        sent as the same form id Y, H and L send. Nobody in front, no button.
      */
      out += '<div class="bar">' +
             (facing ? '<button data-g="invitefacing">Invite ' + esc(facing.name) + '</button>' : '') +
             '<input id="' + ID + '-ginvite" aria-label="Person to invite" placeholder="who is here">' +
             '<button data-g="invite">Invite</button></div>';
    }
    if (book.canRoles) {
      /*
        Each role and what it may do, a permission lit while the role holds
        it. A press switches that one and sends the role's whole list
        (factions.md, Roles: "The owner makes the roles and sets what each
        role may do").
      */
      out += '<b>Roles</b>';
      var roleRows = book.roles || [];
      var permNames = (data && data.group && data.group.permNames) || [];
      /*
        Roles reaches only as far as the permissions you hold (#4304): a
        permission you lack cannot be switched, and a role that holds one
        is the owner's to change. The server refuses both; the buttons say
        so before anybody presses.
      */
      var grant = book.grant || [];
      for (var ri = 0; ri < roleRows.length; ri++) {
        out += '<div class="bar"><span class="grow">' + esc(roleRows[ri].name) + '</span>';
        for (var pn = 0; pn < permNames.length; pn++) {
          var held = (roleRows[ri].perms || []).indexOf(permNames[pn]) !== -1;
          var shut = !!roleRows[ri].locked || grant.indexOf(permNames[pn]) === -1;
          out += '<button data-g="perm" data-role="' + esc(roleRows[ri].name) + '" data-perm="' +
                 esc(permNames[pn]) + '"' + (held ? ' class="go"' : '') + (shut ? ' disabled' : '') + '>' +
                 esc(permNames[pn]) + '</button>';
        }
        out += '</div>';
      }
      out += '<div class="bar"><input id="' + ID + '-grole" aria-label="New role name" placeholder="a role">' +
             '<button data-g="rolenew">New role</button></div>';
      out += '<div class="bar"><input id="' + ID + '-grold" aria-label="Current role name" placeholder="a role">' +
             '<input id="' + ID + '-grnew" aria-label="Replacement role name" placeholder="its new name">' +
             '<button data-g="rolerename">Rename role</button></div>';
    }
    // Invite also removes someone who is not the owner (factions.md, Roles).
    if (book.canRoles || book.invite) {
      out += '<div class="bar"><input id="' + ID + '-gwho" aria-label="Person in the book" placeholder="who is in the book">' +
             (book.canRoles ? '<input id="' + ID + '-gset" aria-label="Role to assign" placeholder="their role">' +
                              '<button data-g="setrole">Set role</button>' : '') +
             (book.invite ? '<button data-g="remove">Remove</button>' : '') + '</div>';
    }
    if (book.owner) {
      out += '<div class="bar"><input id="' + ID + '-grename" aria-label="New group name" placeholder="a new name">' +
             '<button data-g="rename">Rename</button>' +
             '<button data-g="disband">Disband</button></div>';
    }
    if (book.staff) {
      out += '<div class="bar"><input id="' + ID + '-ghand" aria-label="New owner" placeholder="who already belongs">' +
             '<button data-g="give">Hand it on</button></div>';
    }
    if (book.leave) {
      out += '<div class="bar"><button data-g="leave">Leave</button></div>';
    }
    put(main, out);
    var actions = main.querySelectorAll('button[data-g]');
    for (var a = 0; a < actions.length; a++) {
      actions[a].onclick = onGroup;
    }
  }

  // Own only the validity and description token installed for this refusal.
  // Existing hints/errors, and newer changes by another owner, survive cleanup.
  function clearGroupFieldError() {
    var error = groupFieldError;
    if (!error) return;
    groupFieldError = null;
    var field = error.field;
    var ownsValidity = field.validity.customError && field.validationMessage === error.reason;
    var newerError = field.validity.customError && !ownsValidity;
    if (ownsValidity) field.setCustomValidity(error.custom);
    // A surviving replacement error also owns its ordinary true ARIA marker.
    if (field.getAttribute('aria-invalid') === 'true' && !newerError) {
      if (error.invalid == null) field.removeAttribute('aria-invalid');
      else field.setAttribute('aria-invalid', error.invalid);
    }
    if (error.added) {
      var now = field.getAttribute('aria-describedby');
      var remaining = now === error.installed ? error.described :
        String(now || '').split(/\s+/).filter(function (id) { return id && id !== ID + '-field-reason'; }).join(' ');
      if (remaining == null || remaining === '') field.removeAttribute('aria-describedby');
      else field.setAttribute('aria-describedby', remaining);
    }
    var note = root.querySelector('#' + ID + '-field-reason');
    note.textContent = ''; note.style.display = 'none';
  }

  function needGroupField(id, reason) {
    var field = root.querySelector('#' + ID + '-' + id);
    if (!field || !root.contains(field)) return false;
    if (String(field.value || '').trim()) return true;
    var described = field.getAttribute('aria-describedby');
    var added = String(described || '').split(/\s+/).indexOf(ID + '-field-reason') < 0;
    var installed = added ? (described ? described + ' ' : '') + ID + '-field-reason' : described;
    groupFieldError = {field:field,reason:reason,custom:field.validity.customError ? field.validationMessage : '',
      invalid:field.getAttribute('aria-invalid'),described:described,added:added,installed:installed};
    var note = root.querySelector('#' + ID + '-field-reason');
    note.textContent = reason; note.style.display = 'block';
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', installed);
    field.setCustomValidity(reason); field.focus(); field.reportValidity();
    return false;
  }

  function gval(id) {
    var el = root.querySelector('#' + ID + '-' + id);
    return el ? String(el.value || '').trim() : '';
  }

  function blankGold(id) {
    var v = gval(id);
    return v ? v : '-';
  }

  function onGroup() {
    if (!shown || !root.contains(this)) return;
    clearGroupFieldError();
    var book = groupBook();
    if (!book) { return; }
    var verb = this.getAttribute('data-g');
    if (verb === 'say') {
      var line = gval('gline');
      if (!needGroupField('gline', 'Write a message first.')) return;
      net('/book say ' + book.id + ' ' + line);
      return;
    }
    if (verb === 'invite') {
      var who = gval('ginvite');
      if (!needGroupField('ginvite', 'Name the person to invite.')) return;
      net('/book invite ' + book.id + ' ' + who);
      return;
    }
    if (verb === 'invitefacing') {
      if (!facing) { return; }
      net('/book invite ' + book.id + ' ' + facing.id);
      return;
    }
    if (verb === 'leave') { net('/book leave ' + book.id); openGroup = ''; return; }
    if (verb === 'rename') {
      var next = gval('grename');
      if (!needGroupField('grename', 'Give the group a new name.')) return;
      net('/book rename ' + book.id + ' ' + next);
      return;
    }
    if (verb === 'disband') {
      confirmDestructive(this, function () {
        var current = groupBook(); return current && current.id === book.id && current.owner ? current : null;
      }, 'disband "' + book.name + '"', function () {
        if (net('/book disband ' + book.id)) { openGroup = ''; draw(); }
      });
      return;
    }
    if (verb === 'price') {
      var item = gval('price-name');
      if (!needGroupField('price-name', 'Name the item to price.')) return;
      net('/book price ' + book.id + ' | ' + item + ' | ' + blankGold('price-buy') + ' | ' + blankGold('price-sell'));
      return;
    }
    if (verb === 'drop') {
      net('/book price ' + book.id + ' drop | ' + (this.getAttribute('data-name') || ''));
      return;
    }
    if (verb === 'rolenew') {
      var role = gval('grole');
      if (!needGroupField('grole', 'Give the new role a name.')) return;
      net('/book role ' + book.id + ' new | ' + role);
      return;
    }
    if (verb === 'rolerename') {
      var was = gval('grold');
      var renamed = gval('grnew');
      if (!needGroupField('grold', 'Name the current role.') ||
          !needGroupField('grnew', 'Give the role a new name.')) return;
      net('/book role ' + book.id + ' rename | ' + was + ' | ' + renamed);
      return;
    }
    if (verb === 'perm') {
      var rname = this.getAttribute('data-role') || '';
      var flip = this.getAttribute('data-perm') || '';
      var rows = book.roles || [];
      var perms = [];
      for (var ri = 0; ri < rows.length; ri++) {
        if (rows[ri].name === rname) { perms = (rows[ri].perms || []).slice(); }
      }
      var at = perms.indexOf(flip);
      if (at === -1) { perms.push(flip); } else { perms.splice(at, 1); }
      // An empty list is a role that may do nothing, which the server keeps.
      net('/book role ' + book.id + ' perm | ' + rname + ' | ' + perms.join(' '));
      return;
    }
    if (verb === 'setrole') {
      var person = gval('gwho');
      var set = gval('gset');
      if (!needGroupField('gwho', 'Name the person whose role changes.') ||
          !needGroupField('gset', 'Name the role to assign.')) return;
      net('/book member ' + book.id + ' role | ' + person + ' | ' + set);
      return;
    }
    if (verb === 'remove') {
      var gone = gval('gwho');
      if (!needGroupField('gwho', 'Name the person to remove.')) { resetDestructive(); return; }
      confirmDestructive(this, function () {
        var current = groupBook();
        return current && current.id === book.id && current.invite && gval('gwho') === gone
          ? { book: current, who: gone } : null;
      }, 'remove "' + gone + '" from "' + book.name + '"', function () {
        net('/book member ' + book.id + ' remove | ' + gone);
      });
      return;
    }
    if (verb === 'give') {
      var heir = gval('ghand');
      if (!needGroupField('ghand', 'Name the new owner.')) return;
      net('/book give ' + book.id + ' | ' + heir);
    }
  }

  function drawMain() {
    var main = root.querySelector('#' + ID + '-main');
    if (openGroup) drawGroup(main);
    else if (escSection === 'boards') drawBoards(main);
    else put(main, '<div class="none">Choose a book or start a group.</div>');
  }

  // In place, so what is being typed and its focus outlast the update (#4475).
  // The main page's controls are new ones whenever it shows something else.
  function put(host, html, subject) {
    if (subject === undefined) {
      var bv = data && data.boards;
      subject = JSON.stringify([openGroup, bv && bv.read && bv.read.hold]);
    }
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root || !shown) { return; }
    clearGroupFieldError();
    resetDestructive();
    drawSide();
    drawMain();
  }

  /* J opens the Journal page of the Esc menu, and shuts it. */
  function onPage() { return !!(window.thornswoodMenu && window.thornswoodMenu.journalShown && window.thornswoodMenu.journalShown()); }
  function open() { if (window.thornswoodMenu && window.thornswoodMenu.openExisting) window.thornswoodMenu.openExisting('journal'); }
  function close() { if (window.thornswoodMenu) window.thornswoodMenu.requestClose(); }

  window.thornswoodJournal = {
    escSections: escSections,
    attachEsc: function (host, key) {
      build();
      if (key !== escSection || !escHost) {
        escSection = key || 'books'; openGroup = '';
        if (escSection === 'books' && data && data.group && data.group.books && data.group.books[0]) openGroup = data.group.books[0].id;
      }
      escHost = host; host.appendChild(root); shown = true; root.className = 'on esc-embedded';
      draw(); return true;
    },
    detachEsc: function () {
      if (!escHost) return;
      escHost = null; shown = false; document.body.appendChild(root); root.className = '';
      clearGroupFieldError(); resetDestructive(); destructiveHeld = '';
    },
    open: open,
    close: close,
    toggle: function () { if (onPage()) close(); else open(); },
    isOpen: function () { return shown || onPage(); },
    /* Who was in front of you, from the look prompt, or null for nobody: a book's Invite names them. */
    setFacing: function (f) {
      facing = (f && f.id) ? { id: String(f.id), name: String(f.name || 'them') } : null;
      redraw();
    },
    setData: function (d) {
      resetDestructive();
      data = d || null;
      redraw();
      refreshMenu();
    },
    /* The journals, from their own property (#4485), and the friends they can be shared with. */
    setJournals: function (j) { journalData = j || null; refreshMenu(); },
    journals: function () { return journalData; },
    friends: function () { return (data && data.friends) || []; }
  };
  function refreshMenu() { if (window.thornswoodMenu && window.thornswoodMenu.refreshTabs) window.thornswoodMenu.refreshTabs(); }
  // Not under somebody typing: that would take the field away from them.
  function redraw() {
    var el = document.activeElement;
    if (!shown || (el && root.contains(el) && typing(el))) return;
    draw();
  }

  build();
  // Owner updates can precede this asynchronously loaded script (#1275).
  if (window.thornswoodSocialView) window.thornswoodJournal.setData(window.thornswoodSocialView);
  if (window.thornswoodJournalView) window.thornswoodJournal.setJournals(window.thornswoodJournalView);
  tell('ready');
})();
