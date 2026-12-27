'use strict';
/*
  What J reads: the journals the server sent, for the Esc menu's Journal page
  (thornswood-menu-journal.js draws it), and the list drawn here inside the
  menu: every town's board, for staff.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodJournal = {
      open, close, toggle, isOpen, setData, setJournals, journals, friends }
    page -> plugin  'journal:ready'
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
  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'journal:' + what); }
    catch (e) { }
  }

  function net(line) {
    try { return !!(window.thornswoodNet && window.thornswoodNet.say(line)); } catch (e) { return false; }
  }

  /*
    The list takes the menu's colours (thornswood-theme.js), each with the
    colour beside it for a page drawn before the look is in.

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
    '#' + ID + ' .panel{width:calc(1040px*var(--wide,1)*var(--big,1));max-width:calc(100vw - 48px);height:calc(660px*min(1,var(--big,1)));',
    '  max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid var(--edge,rgba(198,170,109,.42));',
    '  outline:1px solid var(--line,rgba(198,170,109,.14));outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' .cols{display:grid;grid-template-columns:280px 1fr;overflow:hidden}',
    '#' + ID + ' .side{overflow:auto;border-right:1px solid var(--line,rgba(198,170,109,.22));padding:16px 14px;',
    '  font-size:15px}',
    '#' + ID + ' .main{overflow:auto;padding:18px 24px;font-size:17px}',
    '#' + ID + ' h3{margin:14px 0 7px;padding-bottom:6px;font-size:12px;letter-spacing:.24em;text-transform:uppercase;',
    '  color:var(--acc,rgba(198,170,109,.85));font-weight:normal;border-bottom:1px solid var(--line,rgba(198,170,109,.22))}',
    '#' + ID + ' h3:first-child{margin-top:0}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid var(--edge,rgba(198,170,109,.55));background:var(--panel,rgba(0,0,0,.25));color:var(--acc,#e9d19b);',
    '  padding:6px 12px;font-size:14px;line-height:18px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    // A town in the list is a name rather than an action.
    '#' + ID + ' .item{display:block;width:100%;text-align:left;margin-bottom:6px;',
    '  padding:9px 12px;border:1px solid var(--line,rgba(198,170,109,.30));background:var(--panel,rgba(0,0,0,.20));',
    '  color:var(--bright,#f6e9c8);font-size:15px;letter-spacing:.02em;text-transform:none;white-space:normal}',
    '#' + ID + ' .item.sel{border-color:var(--edge,rgba(198,170,109,.55));background:var(--accsoft,rgba(120,94,44,.24));',
    '  box-shadow:inset 3px 0 0 0 var(--acc,#c6aa6d)}',
    '#' + ID + ' .none{color:var(--dim,rgba(217,207,180,.7));font-style:italic;padding:8px 2px;line-height:1.55}',
    '#' + ID + ' .read{white-space:pre-wrap;line-height:1.65;font-size:17px;color:var(--text,#d9cfb4)}',
    '#' + ID + ' .from{color:var(--dim,rgba(217,207,180,.7));font-style:italic;font-size:12.5px;margin-bottom:10px}',
    '#' + ID + ' .main b{font-weight:normal;font-size:16.5px;color:var(--bright,#f6e9c8)}',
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
      '</div>';
    document.body.appendChild(root);
    return root;
  }

  // The quote too: a town's key goes inside an attribute.
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function escSections() {
    var result = [];
    if (data && data.boards && (data.boards.list || []).length) result.push('boards');
    return result;
  }
  function drawSide() {
    var side = root.querySelector('#' + ID + '-side');
    put(side, boardsSide(), 'side');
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

  function drawMain() {
    var main = root.querySelector('#' + ID + '-main');
    drawBoards(main);
  }

  // In place, so the focus outlasts the update (#4475).
  function put(host, html, subject) {
    if (subject === undefined) {
      var bv = data && data.boards;
      subject = JSON.stringify([bv && bv.read && bv.read.hold]);
    }
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root || !shown) { return; }
    drawSide();
    drawMain();
  }

  /* J opens the Journal page of the Esc menu, and shuts it. */
  function onPage() { return !!(window.thornswoodMenu && window.thornswoodMenu.journalShown && window.thornswoodMenu.journalShown()); }
  function open() { if (window.thornswoodMenu && window.thornswoodMenu.openExisting) window.thornswoodMenu.openExisting('journal'); }
  function close() { if (window.thornswoodMenu) window.thornswoodMenu.requestClose(); }

  window.thornswoodJournal = {
    escSections: escSections,
    attachEsc: function (host) {
      build();
      escHost = host; host.appendChild(root); shown = true; root.className = 'on esc-embedded';
      draw(); return true;
    },
    detachEsc: function () {
      if (!escHost) return;
      escHost = null; shown = false; document.body.appendChild(root); root.className = '';
    },
    open: open,
    close: close,
    toggle: function () { if (onPage()) close(); else open(); },
    isOpen: function () { return shown || onPage(); },
    setData: function (d) {
      data = d || null;
      draw();
      refreshMenu();
    },
    /* The journals, from their own property (#4485), and the friends they can be shared with. */
    setJournals: function (j) { journalData = j || null; refreshMenu(); },
    journals: function () { return journalData; },
    friends: function () { return (data && data.friends) || []; }
  };
  function refreshMenu() { if (window.thornswoodMenu && window.thornswoodMenu.refreshTabs) window.thornswoodMenu.refreshTabs(); }
  build();
  // Owner updates can precede this asynchronously loaded script (#1275).
  if (window.thornswoodSocialView) window.thornswoodJournal.setData(window.thornswoodSocialView);
  if (window.thornswoodJournalView) window.thornswoodJournal.setJournals(window.thornswoodJournalView);
  tell('ready');
})();
