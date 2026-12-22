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
  var K = window.thornswoodMenuKit, S = K.state;
  var tell = K.tell, net = K.net, el = K.el, officePage = K.officePage, drawFoot = K.drawFoot,
      resetOfficeArm = K.resetOfficeArm, cancelLeave = K.cancelLeave, navButton = K.navButton,
      tabs = K.tabs, ruleFamily = K.ruleFamily, officeSummary = K.officeSummary;

  var elNav = null, groupsNav, sectionsNav;
  var searchBox, searchResults, heading, headingWho, inboxButton;
  var officeText = 'null'; // the office as JSON, to tell a new view from the one drawn
  var drawnKey = '';
  var hadTabs = null, lastTabKeys = '';
  var currentEmbedded = null, selectedGroup = 'You', selectedSection = '';
  var look = {theme:0,text:13,opacity:100,corners:8,width:1180};
  var liveTimer = 0;

  function build() {
    if (S.root) { return; }
    var style = document.createElement('style');
    style.textContent = K.styles.join('\n');
    document.head.appendChild(style);
    S.root = el('div');
    S.root.id = K.ID;
    applyLook();
    var panel = el('div', 'panel');
    heading = el('h2', '', 'Thornswood');
    headingWho = el('span', 'menu-who');
    heading.appendChild(headingWho);
    var search = el('span','tab-search');
    searchBox = document.createElement('input'); searchBox.type = 'search'; searchBox.placeholder = 'Find a tab';
    searchBox.setAttribute('aria-label','Find a tab');
    searchResults = el('span','tab-search-results');
    search.appendChild(searchBox); search.appendChild(searchResults); heading.appendChild(search);
    inboxButton=el('button','menu-inbox','Inbox'); inboxButton.setAttribute('aria-label','Inbox');
    inboxButton.onclick=function () { if (tabOf('inbox')) choose('inbox'); };
    heading.appendChild(inboxButton);
    searchBox.oninput = drawSearch;
    searchBox.onkeydown = function (ev) {
      if (ev.key === 'Escape' && searchBox.value) {
        ev.preventDefault(); searchBox.value = ''; drawSearch();
      } else if (ev.key === 'Enter' && searchResults.firstElementChild) {
        ev.preventDefault(); searchResults.firstElementChild.click();
      }
    };
    panel.appendChild(heading);
    groupsNav = el('div', 'group-nav'); groupsNav.setAttribute('role', 'tablist'); groupsNav.setAttribute('aria-label', 'Menu groups');
    sectionsNav = el('div', 'section-nav'); sectionsNav.setAttribute('role', 'tablist'); sectionsNav.setAttribute('aria-label', 'Menu sections');
    panel.appendChild(groupsNav); panel.appendChild(sectionsNav);
    elNav = el('div', 'nav');
    elNav.setAttribute('role', 'tablist');
    S.elBody = el('div', 'body');
    var foot = el('div', 'foot');
    S.elStatus = el('div', 'status');
    S.elStatus.setAttribute('role', 'status');
    var skyrim = el('button', 'tsbtn', 'Skyrim\'s menu');
    skyrim.onclick = function () { requestClose('skyrim'); };
    var shut = el('button', 'tsbtn', 'Close');
    shut.onclick = function () { requestClose(''); };
    foot.appendChild(S.elStatus); foot.appendChild(skyrim); foot.appendChild(shut);
    panel.appendChild(elNav); panel.appendChild(S.elBody); panel.appendChild(foot);
    S.root.appendChild(panel);
    document.body.appendChild(S.root);
    S.root.addEventListener('click', function (e) { if (e.target === S.root) { requestClose(''); } });
  }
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
  function applyLook() {
    if (!S.root || !S.root.style.setProperty) return;
    var palettes = [
      ['#1b1712','#100e0b','#e4d8bd','#a99c80','#fbf0d4','#d9b25f','#c5a05c','#0c0a08'],
      ['#1a1e23','#0f1215','#d8e0ea','#93a1b2','#f2f6fb','#9cc3ea','#6a90b3','#0b0d10'],
      ['#ece0c4','#dccba6','#3b2d1a','#6e5b3f','#24190b','#8a5a12','#906839','#f6eedb'],
      ['#12100c','#0b0a08','#d9cfb4','#baa98b','#f6e9c8','#e9d19b','#c6aa6d','#0b0a08']
    ];
    var values = palettes[Math.max(0,Math.min(3,Number(look.theme)||0))];
    ['--menu-bg1','--menu-bg2','--menu-text','--menu-dim','--menu-bright','--menu-acc','--menu-edge','--menu-field'].forEach(function (key,i) {
      var value = values[i];
      if (i < 2 && Number(look.opacity) < 100) {
        value = 'rgba(' + [parseInt(value.slice(1,3),16),parseInt(value.slice(3,5),16),parseInt(value.slice(5,7),16),look.opacity/100].join(',') + ')';
      }
      S.root.style.setProperty(key,value);
    });
    S.root.style.setProperty('--menu-round',String(look.corners + 4) + 'px');
    S.root.style.setProperty('--menu-width',String(look.width) + 'px');
    S.root.style.setProperty('--menu-text-size',String(look.text) + 'px');
  }
  function embeddedApi(source) {
    var names = {skills:'thornswoodSkills',party:'thornswoodParty',journal:'thornswoodJournal',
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
    row.appendChild(keep); row.appendChild(discard); card.appendChild(row); S.leaveChoice.appendChild(card);
    S.root.appendChild(S.leaveChoice); keep.focus();
  }
  function choose(key) {
    if (key === S.tab || !tabOf(key)) return;
    whenLeave(function () {
      K.each('left', tabOf(S.tab));
      S.tab = key; S.status = ''; S.statusKind = ''; resetOfficeArm(); draw(true); keepLive();
      var chosen = tabOf(S.tab);
      if (chosen) K.each('chosen', chosen);
    });
  }
  function drawSearch() {
    searchResults.textContent = '';
    var query = String(searchBox.value || '').toLowerCase().trim();
    if (!query) return;
    tabs().filter(function (item) {
      return (item.group + ' ' + item.section + ' ' + item.label).toLowerCase().indexOf(query) >= 0;
    }).forEach(function (item) {
      var result = el('button','',item.group + ' / ' + item.label);
      result.onclick = function () { choose(item.key); searchBox.value = ''; drawSearch(); };
      searchResults.appendChild(result);
    });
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
    if (t.key === 'office' || t.officeTool) return S.office;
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
    if (!o || !o.staff) return;
    var wrap = el('div', 'cards');
    K.tools[tool](wrap, o);
    S.elBody.appendChild(wrap);
  }
  function draw(force) {
    if (!S.root) return;
    var list = tabs();
    if (!tabOf(S.tab)) {
      cancelLeave();
      S.tab = list.length ? list[0].key : '';
    }
    var t = tabOf(S.tab);
    var grouped = !!(S.character && !S.character.creating);
    K.each('beforeDraw');
    S.root.className = S.shown ? 'on' + (grouped ? ' grouped' : '') + rootClasses() : '';
    var pending = grouped && window.thornswoodParty && window.thornswoodParty.requestCount ? window.thornswoodParty.requestCount() : 0;
    inboxButton.textContent = pending ? 'Inbox (' + pending + ')' : 'Inbox';
    headingWho.textContent = grouped && S.character.identity ? String(S.character.identity.name) + '  #' + S.character.identity.profile : '';
    drawSearch();
    var key = JSON.stringify([S.tab, list, S.tab === 'settings' ? [S.character && S.character.firstStepsAvailable, !!(S.character && S.character.firstSteps)] : null, drawnFrom(t)]);
    groupsNav.textContent = sectionsNav.textContent = elNav.textContent = '';
    if (grouped && t) {
      selectedGroup = t.group; selectedSection = t.section;
      var groups = [];
      list.forEach(function (item) { if (groups.indexOf(item.group) < 0) groups.push(item.group); });
      groups.forEach(function (group) {
        var first = list.filter(function (item) { return item.group === group; })[0].key;
        navButton(groupsNav, group, selectedGroup === group, 'data-group', function () { choose(first); });
      });
      list = list.filter(function (item) { return item.group === selectedGroup; });
      var sections = [];
      list.forEach(function (item) { if (sections.indexOf(item.section) < 0) sections.push(item.section); });
      sectionsNav.style.display = sections.length > 1 ? '' : 'none';
      sections.forEach(function (sectionName) {
        var first = list.filter(function (item) { return item.section === sectionName; })[0].key;
        navButton(sectionsNav, sectionName, selectedSection === sectionName, 'data-section', function () { choose(first); });
      });
      list = list.filter(function (item) { return item.section === selectedSection; });
    }
    var drawnFamilies = [];
    list.forEach(function (item) {
      var family = grouped ? ruleFamily(item.key) : '';
      if (family && drawnFamilies.indexOf(family) >= 0) return;
      if (family) drawnFamilies.push(family);
      var b = navButton(elNav, family || item.label, family ? ruleFamily(S.tab) === family : item.key === S.tab, 'data-tab', function () { if (!family || ruleFamily(S.tab) !== family) choose(item.key); });
      b.setAttribute('data-tab', item.key);
      if (item.key === 'office') b.appendChild(el('span', 'sum', officeSummary()));
      else if (!item.ready && !family) b.appendChild(el('span', 'later', 'later'));
    });
    elNav.style.display = grouped && elNav.children.length === 1 ? 'none' : '';
    if (!force && (key === drawnKey || K.each('holds'))) { drawFoot(); return; }
    drawnKey = key;
    var api = t && embeddedApi(t.source);
    if (api && api.attachEsc) {
      K.each('unmount'); resetOfficeArm();
      if (currentEmbedded && currentEmbedded.api === api && currentEmbedded.key === t.key) {
        if (t.source === 'settings' && api.refresh) api.refresh();
        drawFoot(); return;
      }
      if (!currentEmbedded || currentEmbedded.api !== api) {
        detachEmbedded(); S.elBody.textContent = ''; S.elBody.className = 'body embedded-body';
      }
      if (api.attachEsc(S.elBody, t.sub)) {
        currentEmbedded = {api:api,key:t.key};
        if (t.source === 'party' || t.source === 'journal') net('/party refresh');
        if (t.source === 'settings') tell('settings');
        drawFoot(); return;
      }
    }
    detachEmbedded();
    if (t && t.ready && K.keeps[t.via]) { K.keeps[t.via](t); drawFoot(); return; }
    K.each('unmount');
    resetOfficeArm();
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
      if (window.thornswoodDialog) window.thornswoodDialog.open(S.root.querySelector('.panel'), S.root.querySelector('h2'));
      tell('opened');
    } else draw(true);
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
    cancelLeave(); detachEmbedded(); K.each('unmount');
    resetOfficeArm();
    if (S.root) S.root.className = '';
    searchBox.value = ''; drawSearch();
    tell('closed');
    if (how) tell(how);
  }
  function requestClose(how) { whenLeave(function () { close(how); }); }
  /* A page took something new in: the tabs are counted again, and the one on the screen is drawn. */
  function refresh(force) { sayHas(); if (S.shown) draw(force); }

  document.addEventListener('keydown', function (ev) {
    if (K.each('keydownAlways', ev)) return;
    if (!S.shown || ev.defaultPrevented || ev.repeat) return;
    if (K.each('keydown', ev)) return;
    if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); if (S.leaveChoice) cancelLeave(); else requestClose('escape'); }
  });

  K.frame = {draw: draw, choose: choose, tabOf: tabOf, whenLeave: whenLeave, close: close, requestClose: requestClose, refresh: refresh};

  window.thornswoodMenu = {
    open: open,
    openExisting: openExisting,
    setLook: function (v) {
      if (!v || typeof v !== 'object') return;
      look = {theme:Math.max(0,Math.min(3,Number(v.theme)||0)),text:Math.max(11,Math.min(22,Number(v.text)||13)),
        opacity:Math.max(70,Math.min(100,Number(v.opacity)||100)),corners:Math.max(0,Math.min(16,Number(v.corners)||0)),
        width:Math.max(900,Math.min(1600,Number(v.width)||1180))};
      applyLook();
    },
    reasonAction: K.reasonAction,
    durationReason: K.durationReason,
    confirmChoice: K.confirmChoice,
    availableTabs: function () { return S.character && !S.character.creating ? tabs().map(function (t) {
      return {key:t.key,label:t.label,group:t.group};
    }) : []; },
    openTab: function (key) {
      if (!S.character || S.character.creating || !tabOf(key)) return false;
      if (S.shown) choose(key); else { S.tab = key; open(); }
      return true;
    },
    firstStepsState: function () {
      return S.character && S.character.firstStepsAvailable ? (S.character.firstSteps ? 'shown' : 'hidden') : '';
    },
    firstSteps: function (show) { net('/pick firststeps ' + (show ? 'show' : 'hide')); },
    refreshTabs: function () { refresh(false); },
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
    toggle: function () { if (S.shown) requestClose(''); else open(); },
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
