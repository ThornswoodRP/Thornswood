'use strict';
/*
  THE ESC MENU (the Server Mechanics package's admin panels, adapted; Patrick,
  14 Dec 2026: "A new Esc menu, as in the package", replacing the K panel's
  Office page, which is retired).

  Escape in the world opens this for anybody it has a tab for: somebody who
  holds an office of a hold, or staff. Everybody else's Escape opens
  Skyrim's own menu as it always did. Inside it, Escape closes it, and
  Escape again straight after opens Skyrim's own menu (settings and quit).
  thornswood-front.js keeps Escape from the game's menu opener while this
  has a tab, and decides which of the two an Escape opens.

  THE TABS, each shown only to whoever may use it, the server deciding:
    Office          what the K panel's Office page held (#1638, #2551): a
                    Jarl's Court, Steward and Guards, the steward's door and
                    boards, and every staff tool on it: the world, the trade
                    ships and carts, the company's terms, the crafting tools
                    (#3167) and who is down (#6409). Drawn from the K view's
                    officePage, which thornswood-skills.js hands here.
    XP, Rest        staff's settings (Gamemaster and up), from the server
                    menu block's view (game/gamemode/server-menu.ts).
    Fishing         Gamemaster and up; the spots, and the traps' waters.
    Recipes, Weapon damage, Spell damage
                    admins; each says it needs the engine update first.

  THE CONTRACT with thornswood-front.js, thornswood-skills.js and the server:
    window.thornswoodMenu = { open(), close(), toggle(), isOpen(), has(),
                              setData(view), setOffice(officePage) }
    page -> plugin  'menu:ready' | 'menu:opened' | 'menu:closed' | 'menu:escape'
                    | 'menu:has 1' | 'menu:has 0'
    page -> server  the Office tab's lines as the Office page sent them, and
                    '/menustaff view' and '/menustaff save <tab> <session>
                    <revision> <key>=<number> ...', through
                    window.thornswoodNet.say; nobody is told to type them.
  Everything on it is the server's, and the server checks every line again.
*/
(function () {
  if (window.thornswoodMenu) { return; }
  var K = window.thornswoodMenuKit, S = K.state;
  var tell = K.tell, net = K.net, el = K.el, officePage = K.officePage, drawFoot = K.drawFoot,
      cancelLeave = K.cancelLeave, navButton = K.navButton,
      tabs = K.tabs, ruleFamily = K.ruleFamily;

  var elNav = null, groupsNav, sectionsNav;
  var searchBox, searchResults, heading, headingWho, inboxButton, inboxBadge, inboxBox;
  var officeText = 'null'; // the office as JSON, to tell a new view from the one drawn
  var drawnKey = '', drawnTabs = ''; // what the page and the rows of tabs were last drawn from
  var opensAt = '';        // the tab Escape opens at, '' for the last one seen
  var hadTabs = null, lastTabKeys = '';
  var currentEmbedded = null, selectedGroup = 'You', selectedSection = '';
  var liveTimer = 0;
  var ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    inbox: '<path d="M4 13l2-8h12l2 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    // One above each group of tabs, solid.
    You: '<circle cx="12" cy="7.5" r="4.6"/><path d="M3 21c0-10 18-10 18 0z"/>',
    People: '<circle cx="8.5" cy="8" r="3.8"/><path d="M1.5 20c0-8.5 14-8.5 14 0z"/><circle cx="17" cy="8.5" r="3"/><path d="M17 20h5.5c0-6-3-7.5-6.5-7 1.5 2 1.5 4 1 7z"/>',
    Office: '<path d="M12 2l10 6v2H2V8zM4 11h3v7H4zM10.5 11h3v7h-3zM17 11h3v7h-3zM2 19h20v3H2z"/>',
    Help: '<path fill-rule="evenodd" d="M12 2a10 10 0 1 0 .001 0zM8.5 9.5c0-5 7.5-4.5 7.5 0 0 2.5-3 2.6-3 5h-2c0-3.5 3-3.5 3-5s-3.5-2-3.5 0zM11 16h2.2v2.2H11z"/>',
    Staff: '<path fill-rule="evenodd" d="M12 2l9 3.5V12c0 5.5-4 9-9 10.5C7 21 3 17.5 3 12V5.5zM10.8 16.5l6.2-6.5-1.6-1.5-4.7 5-2.3-2.3L7 12.7z"/>'
  };

  function icon(host, name) {
    var drawn = el('span', 'menu-icon');
    drawn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
    host.appendChild(drawn);
  }
  function roundButton(name, label, click) {
    var b = el('button', 'menu-round');
    b.setAttribute('aria-label', label);
    icon(b, name);
    b.onclick = click;
    return b;
  }

  function build() {
    if (S.root) { return; }
    var style = document.createElement('style');
    style.textContent = K.styles.join('\n');
    document.head.appendChild(style);
    S.root = el('div');
    S.root.id = K.ID;
    var panel = el('div', 'panel');
    heading = el('h2', '', 'Thornswood');
    headingWho = el('span', 'menu-who');
    heading.appendChild(headingWho);
    var search = el('span', 'tab-search');
    icon(search, 'search');
    searchBox = document.createElement('input'); searchBox.type = 'search'; searchBox.placeholder = 'Search';
    searchBox.setAttribute('aria-label', 'Search');
    searchResults = el('div', 'menu-pop tab-search-results');
    search.appendChild(searchBox); search.appendChild(searchResults); heading.appendChild(search);
    inboxButton = roundButton('inbox', 'Inbox', function () { showInbox(!inboxBox); });
    inboxBadge = el('span', 'menu-badge');
    inboxButton.appendChild(inboxBadge);
    heading.appendChild(inboxButton);
    heading.appendChild(roundButton('close', 'Close', function () { requestClose(''); }));
    searchBox.oninput = drawSearch;
    searchBox.onkeydown = function (ev) {
      if (ev.key === 'Escape' && searchBox.value) {
        ev.preventDefault(); searchBox.value = ''; drawSearch();
      } else if (ev.key === 'Enter' && searchResults.querySelector('button')) {
        ev.preventDefault(); searchResults.querySelector('button').click();
      }
    };
    panel.appendChild(heading);
    groupsNav = el('div', 'group-nav'); groupsNav.setAttribute('role', 'tablist'); groupsNav.setAttribute('aria-label', 'Menu groups');
    sectionsNav = el('div', 'section-nav'); sectionsNav.setAttribute('role', 'tablist'); sectionsNav.setAttribute('aria-label', 'Menu sections');
    elNav = el('div', 'nav');
    elNav.setAttribute('role', 'tablist');
    S.elBody = el('div', 'body');
    S.elStatus = el('div', 'menu-status');
    S.elStatus.setAttribute('role', 'status');
    var foot = el('div', 'menu-foot'), skyrim = el('button', 'tsbtn', 'Skyrim\'s menu');
    skyrim.onclick = function () { requestClose('skyrim'); };
    foot.appendChild(skyrim);
    [groupsNav, sectionsNav, elNav, S.elBody, foot, S.elStatus].forEach(function (part) { panel.appendChild(part); });
    S.root.appendChild(panel);
    document.body.appendChild(S.root);
    S.root.addEventListener('click', function (e) {
      if (e.target === S.root) { requestClose(''); return; }
      if (inboxBox && !inboxBox.contains(e.target) && !inboxButton.contains(e.target)) showInbox(false);
    });
  }

  /*
    THE INBOX, under its button: the requests waiting for an answer, each with
    the time it has left, then what is about to be lost or waits for an answer,
    the notices the server left and the letters they were handed (all in
    thornswood-menu-letters.js). The count on the button is all of it but the
    letters, which stay until they are deleted.
  */
  function requests() {
    var party = window.thornswoodParty;
    return grouped() && party && party.requests ? party.requests() : [];
  }
  function showInbox(on) {
    if (inboxBox) { inboxBox.remove(); inboxBox = null; }
    inboxButton.className = 'menu-round' + (on ? ' on' : '');
    inboxButton.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (!on) return;
    inboxBox = el('div', 'menu-pop menu-inbox-box');
    inboxBox.setAttribute('role', 'dialog'); inboxBox.setAttribute('aria-label', 'Inbox');
    heading.appendChild(inboxBox);
    drawInbox();
  }
  function drawInbox() {
    var list = requests();
    var waiting = list.length + K.newsCount();
    inboxBadge.textContent = waiting || '';
    if (window.thornswoodThorns) window.thornswoodThorns.shine(S.root.querySelector('.panel'), grouped() && waiting > 0);
    inboxButton.style.display = grouped() ? '' : 'none';
    if (!inboxBox) return;
    var drawn = list.map(function (r) { return r.id; }).join(' ') + K.newsDrawnFrom();
    if (inboxBox.getAttribute('data-drawn') !== drawn) {
      if (K.pressed(inboxBox, drawInbox)) return;
      inboxBox.setAttribute('data-drawn', drawn);
      inboxBox.textContent = '';
      var head = el('div', 'menu-pop-head', 'Inbox');
      if (K.noticeCount()) head.appendChild(K.press('Mark all read', K.readAll));
      inboxBox.appendChild(head);
      var box = el('div', 'reqs');
      box.appendChild(el('div', 'lbl', 'Requests'));
      if (!list.length) box.appendChild(el('div', 'faint', 'No requests'));
      list.forEach(function (r) {
        var row = el('div', 'req'), words = el('div'), line = el('div'), bar = el('span', 'timebar');
        line.appendChild(el('b', '', r.name)); line.appendChild(document.createTextNode(' ' + r.words));
        bar.appendChild(el('i'));
        words.appendChild(line); words.appendChild(bar);
        row.appendChild(words); row.appendChild(el('span', 'left'));
        [['yes', 'Accept', 'tsbtn small primary'], ['no', 'Refuse', 'tsbtn small']].forEach(function (a) {
          var b = el('button', a[2], a[1]);
          b.onclick = function () { window.thornswoodParty.answer(a[0], r.id); drawInbox(); };
          row.appendChild(b);
        });
        box.appendChild(row);
      });
      inboxBox.appendChild(box);
      inboxBox.appendChild(K.drawNews());
    }
    var rows = inboxBox.querySelectorAll('.req');
    list.forEach(function (r, i) {
      var known = r.left !== null;
      rows[i].querySelector('.left').textContent = known ? Math.ceil(r.left / 1000) + ' s' : '';
      rows[i].querySelector('.timebar').style.display = known ? '' : 'none';
      rows[i].querySelector('.timebar i').style.width = known ? 100 * r.left / r.lasts + '%' : '0';
    });
  }
  function grouped() { return !!(S.character && !S.character.creating); }
  function tabOf(key) {
    var list = tabs();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function sayHas() {
    var list = tabs();
    var has = list.length > 0;
    var keys = S.character && !S.character.creating ? list.map(function (t) { return t.key; }).join(',') : '';
    if (keys !== lastTabKeys) { lastTabKeys = keys; tell('tabs ' + keys); }
    if (has !== hadTabs) { hadTabs = has; tell('has ' + (has ? 1 : 0)); }
    if (!has && S.shown) close('');
  }
  function embeddedApi(source) {
    var names = {party:'thornswoodParty',ledgers:'thornswoodJournal',
                 help:'thornswoodHelp',settings:'thornswoodSettings',dungeons:'thornswoodDungeons'};
    return window[names[source]];
  }
  function detachEmbedded() {
    if (currentEmbedded) currentEmbedded.api.detachEsc();
    currentEmbedded = null;
    S.elBody.className = 'body';
  }
  function whenLeave(run) {
    if (currentEmbedded && currentEmbedded.api.beforeEscLeave) { currentEmbedded.api.beforeEscLeave(run); return; }
    if (!S.character || S.character.creating || !(S.typed[S.tab] && Object.keys(S.typed[S.tab]).length || K.each('dirty'))) { run(); return; }
    cancelLeave();
    S.leaveChoice = el('div','menu-leave');
    var card = el('div','card');
    card.appendChild(el('div','name','Unsaved changes'));
    var row = el('div','row');
    var keep = el('button','tsbtn','Keep editing'), discard = el('button','tsbtn primary','Discard and continue');
    keep.onclick = cancelLeave;
    var leaving = S.tab;
    discard.onclick = function () {
      if (S.tab !== leaving) { cancelLeave(); return; }
      S.typed[leaving] = {}; K.each('discard', leaving); cancelLeave(); run();
    };
    row.appendChild(keep); row.appendChild(discard); card.appendChild(row); K.over(S.leaveChoice, card); keep.focus();
  }
  function choose(key) {
    if (key === S.tab || !tabOf(key)) return;
    whenLeave(function () {
      cancelLeave(); K.each('left', tabOf(S.tab));
      S.tab = key; S.status = ''; S.statusKind = ''; draw(true); keepLive();
      var chosen = tabOf(S.tab);
      if (chosen) K.each('chosen', chosen);
    });
  }
  /*
    WHAT THE SEARCH FINDS: the tabs this person has, the settings, the help and
    the people on, each group with where a result stands. A panel answers for
    its own with find(words): { label, where, go }.
  */
  function found(query) {
    function of(panel) { var api = window[panel]; return api && api.find ? api.find(query) : []; }
    return [
      ['Tabs', tabs().filter(function (t) {
        return [t.group, t.section, t.label].join(' ').toLowerCase().indexOf(query) >= 0;
      }).map(function (t) {
        return {label: t.label, where: t.section && t.section !== t.group ? t.group + ' \u203a ' + t.section : t.group, go: function () { choose(t.key); }};
      })],
      ['Settings', of('thornswoodSettings')], ['Help', of('thornswoodHelp')], ['People', of('thornswoodParty')]
    ];
  }
  function drawSearch() {
    searchResults.textContent = '';
    var query = String(searchBox.value || '').toLowerCase().trim();
    if (!query) return;
    found(query).forEach(function (part) {
      if (!part[1].length) return;
      searchResults.appendChild(el('div', 'lbl', part[0]));
      part[1].slice(0, 8).forEach(function (item) {
        var result = el('button');
        result.appendChild(el('span', '', item.label)); result.appendChild(el('span', 'faint', item.where));
        result.onclick = function () { searchBox.value = ''; drawSearch(); item.go(); };
        searchResults.appendChild(result);
      });
    });
    if (!searchResults.firstChild) searchResults.appendChild(el('div', 'lbl', 'Nothing by that name'));
  }
  function keepLive(){
    if(liveTimer&&typeof clearInterval==='function')clearInterval(liveTimer);liveTimer=0;
    if(S.tab==='purse'||S.tab==='skill-body'){
      net('/pick refresh');if(typeof setInterval==='function')liveTimer=setInterval(function(){net('/pick refresh');},5000);
    }
  }
  function rootClasses() {
    return K.pages.map(function (p) { var c = p.rootClass ? p.rootClass() : ''; return c ? ' ' + c : ''; }).join('');
  }
  /* What the tab on the screen is drawn from: it is drawn again when this changes. */
  function drawnFrom(t) {
    if (!t) return null;
    if (t.officeTool) return S.office;
    for (var i = 0; i < K.pages.length; i++) {
      var from = K.pages[i].drawnFrom && K.pages[i].drawnFrom(t);
      if (from) return from.data;
    }
    return S.view && S.view.at;
  }
  /* The page that draws a tab. One nobody claims is a list of the server menu block's numbers. */
  function viewOf(t) {
    return K.views['via:' + t.via] || K.views['from:' + t.source] || K.views[t.key] || K.views[t.ready ? 'numbers' : 'later'];
  }
  function drawTool(tool) {
    var o = officePage();
    if (o && o.staff) K.tools[tool](o);
  }
  /* The rows of tabs, made again only when a tab came, went or was picked. */
  function drawTabs(list, t, whole) {
    var from = JSON.stringify([whole, S.tab, list]);
    if (from === drawnTabs) return;
    drawnTabs = from;
    groupsNav.textContent = sectionsNav.textContent = elNav.textContent = '';
    var beside = false, down = sectionsNav.scrollTop;
    if (whole && t) {
      selectedGroup = t.group; selectedSection = t.section;
      var groups = [];
      list.forEach(function (item) { if (groups.indexOf(item.group) < 0) groups.push(item.group); });
      groups.forEach(function (group) {
        var first = list.filter(function (item) { return item.group === group; })[0].key;
        var b = navButton(groupsNav, group, selectedGroup === group, 'data-group', function () { choose(first); });
        if (ICONS[group]) icon(b, group);
      });
      list = list.filter(function (item) { return item.group === selectedGroup; });
      beside = K.staffNav(sectionsNav, list, choose);
      if (beside || S.tab === K.STAFF_FRONT) list = [];
      var sections = [];
      list.forEach(function (item) { if (sections.indexOf(item.section) < 0) sections.push(item.section); });
      if (sections.length > 1) sections.forEach(function (sectionName) {
        var first = list.filter(function (item) { return item.section === sectionName; })[0].key;
        navButton(sectionsNav, sectionName, selectedSection === sectionName, 'data-section', function () { choose(first); });
      });
      list = list.filter(function (item) { return item.section === selectedSection; });
    }
    S.elBody.parentNode.classList.toggle('beside-list', beside);
    if (beside) sectionsNav.scrollTop = down;
    var drawnFamilies = [];
    list.forEach(function (item) {
      var family = whole ? ruleFamily(item.key) : '';
      if (family && drawnFamilies.indexOf(family) >= 0) return;
      if (family) drawnFamilies.push(family);
      var b = navButton(elNav, family || item.label, family ? ruleFamily(S.tab) === family : item.key === S.tab, 'data-tab', function () { if (!family || ruleFamily(S.tab) !== family) choose(item.key); });
      b.setAttribute('data-tab', item.key);
      if (!item.ready && !family) b.appendChild(el('span', 'later', 'later'));
    });
    if (whole && elNav.children.length === 1) elNav.textContent = '';
  }
  function drawAll() { if (S.shown) draw(true); }
  function drawNew() { if (S.shown) draw(false); }
  function draw(force) {
    if (!S.root || S.shown && K.pressed(S.root, force ? drawAll : drawNew)) return;
    var list = tabs();
    if (!tabOf(S.tab)) {
      cancelLeave();
      S.tab = list.length ? list[0].key : '';
    }
    var t = tabOf(S.tab);
    var whole = grouped();
    K.each('beforeDraw');
    S.root.className = S.shown ? 'on' + rootClasses() : '';
    drawInbox();
    headingWho.textContent = whole && S.character.identity ? S.character.identity.name + ' \u00b7 ' + S.character.identity.profile : '';
    drawSearch();
    var key = JSON.stringify([S.tab, list, S.tab === 'settings' ? [S.character && S.character.firstStepsAvailable, !!(S.character && S.character.firstSteps)] : null, drawnFrom(t)]);
    drawTabs(list, t, whole);
    if (!force && (key === drawnKey || K.each('holds'))) { drawFoot(); return; }
    drawnKey = key;
    var api = t && embeddedApi(t.source);
    if (api && api.attachEsc) {
      K.each('unmount');
      if (currentEmbedded && currentEmbedded.api === api && currentEmbedded.key === t.key) {
        if (t.source === 'settings' && api.refresh) api.refresh();
        drawFoot(); return;
      }
      if (!currentEmbedded || currentEmbedded.api !== api) {
        detachEmbedded(); S.elBody.textContent = ''; S.elBody.className = 'body embedded-body';
      }
      if (api.attachEsc(S.elBody, t.sub)) {
        currentEmbedded = {api:api,key:t.key};
        if (t.source === 'party' || t.source === 'ledgers') net('/party refresh');
        if (t.source === 'settings') tell('settings');
        drawFoot(); return;
      }
    }
    detachEmbedded();
    if (t && t.ready && K.keeps[t.via]) { K.keeps[t.via](t); drawFoot(); return; }
    K.each('unmount');
   
    S.elBody.textContent = '';
    if (!t) S.elBody.appendChild(el('p', 'lead', 'There is nothing on this menu for you.'));
    else if (t.officeTool) drawTool(t.officeTool);
    else viewOf(t)(t);
    drawFoot();
  }

  function open() {
    if (!tabs().length) return;
    build();
    if (!S.shown) {
      S.shown = true;
      S.status = ''; S.statusKind = '';
      draw(true);
      keepLive();
      if(S.tab!=='purse'&&S.tab!=='skill-body')net('/pick refresh');
      if (!K.each('opened', tabOf(S.tab)) && S.view && Array.isArray(S.view.tabs) && S.view.tabs.length) net('/menustaff view');
      if (window.thornswoodDialog) window.thornswoodDialog.open(S.root.querySelector('.panel'), S.root.querySelector('h2'), true);
      if (window.thornswoodParty && window.thornswoodParty.drawPrompt) window.thornswoodParty.drawPrompt();
      tell('opened');
    } else draw(true);
  }
  /* Escape opens the menu where the person set it to, or where they left it (Settings, Look, Opens at). */
  function openFromWorld() {
    if (S.shown || !grouped()) { open(); return; }
    if (tabOf(opensAt)) S.tab = opensAt;
    open();
    if (opensAt === 'inbox') showInbox(true);
  }
  function openExisting(source, sub) {
    if (!S.character || S.character.creating) return false;
    var list = tabs().filter(function (item) { return item.source === source; });
    var target = list.filter(function (item) { return item.sub === sub; })[0];
    if (!target) target = list.filter(function (item) { return item.key === source; })[0] || list[0];
    if (!target) return false;
    if (S.shown) choose(target.key);
    else { S.tab = target.key; open(); }
    if (source === 'help' && sub && currentEmbedded && currentEmbedded.key === target.key) currentEmbedded.api.attachEsc(S.elBody, sub);
    return true;
  }
  /* Forced close is also used by the front when the world unloads. */
  function close(how) {
    if (!S.shown) { K.each('closed', false, null); return; }
    var last = tabOf(S.tab);
    S.shown = false;
    K.each('closed', true, last);
    if(liveTimer&&typeof clearInterval==='function')clearInterval(liveTimer);liveTimer=0;
    cancelLeave(); showInbox(false); detachEmbedded(); K.each('unmount');
   
    if (S.root) S.root.className = '';
    searchBox.value = ''; drawSearch();
    if (window.thornswoodParty && window.thornswoodParty.drawPrompt) window.thornswoodParty.drawPrompt();
    tell('closed');
    if (how) tell(how);
  }
  function requestClose(how) { whenLeave(function () { close(how); }); }
  /* A page took something new in: the tabs are counted again, and the one on the screen is drawn. */
  function refresh(force) { sayHas(); if (S.shown) draw(force); }

  document.addEventListener('keydown', function (ev) {
    if (K.each('keydownAlways', ev)) return;
    // Enter held down on a button is one press of it.
    if (S.shown && ev.repeat && ev.key === 'Enter' && ev.target && ev.target.tagName === 'BUTTON' && ev.preventDefault) ev.preventDefault();
    if (!S.shown || ev.defaultPrevented || ev.repeat) return;
    if (K.each('keydown', ev)) return;
    if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); if (S.leaveChoice) cancelLeave(); else if (inboxBox) showInbox(false); else requestClose('escape'); return; }
    // A panel's own key (Settings, Panel keys) goes to it, and closes the menu where it is up already.
    var at = ev.target, writing = at && (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable);
    var key = writing || S.leaveChoice || !window.thornswoodSettings ? '' : window.thornswoodSettings.tabOfKey(ev);
    if (!key) return;
    if (ev.preventDefault) ev.preventDefault();
    if (key === 'inbox' ? !!inboxBox : key === S.tab) requestClose(''); else window.thornswoodMenu.openTab(key);
  });

  K.frame = {draw: draw, choose: choose, tabOf: tabOf, whenLeave: whenLeave, close: close, requestClose: requestClose, refresh: refresh};

  window.thornswoodMenu = {
    open: openFromWorld,
    opensAt: function (key) { opensAt = String(key || ''); },
    openExisting: openExisting,
    reasonAction: K.reasonAction,
    durationReason: K.durationReason,
    confirmChoice: K.confirmChoice,
    availableTabs: function () { return grouped() ? tabs().map(function (t) {
      return {key:t.key,label:t.label,group:t.group};
    }).concat(window.thornswoodParty ? [{key:'inbox',label:'Inbox',group:'People'}] : []) : []; },
    openTab: function (key) {
      if (!grouped()) return false;
      if (key === 'inbox') { if (!S.shown) open(); showInbox(true); return true; }
      if (!tabOf(key)) return false;
      if (S.shown) { if (inboxBox) showInbox(false); choose(key); } else { S.tab = key; open(); }
      return true;
    },
    firstStepsState: function () {
      return S.character && S.character.firstStepsAvailable ? (S.character.firstSteps ? 'shown' : 'hidden') : '';
    },
    firstSteps: function (show) { net('/pick firststeps ' + (show ? 'show' : 'hide')); },
    refreshTabs: function () { refresh(false); },
    drawInbox: function () { if (S.shown) drawInbox(); },
    revokeDungeonStaff:function(){if(S.character){S.character.dungeonStaff=false;refresh(true);}},
    requestClose: function () { requestClose(''); },
    setCharacter: function (c) {
      var before = S.character, had = before && !before.creating;
      S.character = c && typeof c === 'object' ? c : null;
      K.each('character', S.character, before);
      if (!had && S.character && !S.character.creating) S.tab = S.character.firstSteps ? 'start' : (S.character.identity ? 'identity' : '');
      refresh(false);
    },
    close: function () { close(''); },
    toggle: function () { if (S.shown) requestClose(''); else openFromWorld(); },
    isOpen: function () { return S.shown || K.each('isOpen'); },
    has: function () { return tabs().length > 0; },
    setData: function (v) {
      var before = S.view;
      S.view = (v && typeof v === 'object') ? v : null;
      K.each('data', before);
      if (S.view && S.view.said) { S.status = ''; S.statusKind = ''; }
      refresh(false);
    },
    setOffice: function (o) {
      var next = (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
      // Kept as its own copy: what the K view holds may change under it, and only a new view redraws the tab.
      var text = JSON.stringify(next);
      if (text === officeText) return;
      officeText = text;
      S.office = next ? JSON.parse(text) : null;
      S.officeAt = Date.now();
      refresh(false);
    }
  };
  K.pages.forEach(function (p) { for (var name in (p.api || {})) window.thornswoodMenu[name] = p.api[name]; });
  tell('ready');
})();
