'use strict';
/*
  THE ESC MENU: THE SERVER MECHANICS PACKAGE'S MECHANICS PANEL, IN
  THORNSWOOD'S COLOURS, WITH OUR OFFICE TAB BESIDE IT.

  Patrick, 14 Dec 2026: "A new Esc menu, as in the package", replacing the K
  panel's Office page, which is retired. Then, 16 Dec: "we wanted their
  dynamic panels not our shitty UI theme with our panles also they ahd
  everything in different panels not all in one fcking place", "the ui and
  theme itself too I liked it ours doesnt look good", and "let's keep their
  styling and formatting all except the colors". So this page is the
  package's own panels (skymp5-front/src/features/gameMenu in the package),
  ported from React to plain JavaScript with the same markup, class names,
  wording and behaviour, each tab its own panel:
    MechanicsPanel.tsx         the tab row (op-tabs), the result line
                               (op-result) and which panel is shown
    GameplaySettingsPanel.tsx  XP, Exhaustion and Fishing
    FishingSettingsFields.tsx  the Fishing tab's rates, fish pool and chests
    CraftingEditorPanel.tsx    Recipes
    EquipmentBalancePanel.tsx  Item damage
    SpellDamagePanel.tsx       Spell damage
    DungeonCatalogPanel.tsx    Dungeons
    DungeonContentPanel.tsx    Dungeon themes and loot
    PanelSelect.tsx            their own dropdown, because Skyrim's browser
                               does not draw a native select's list
  The look is thornswood-package-theme.js: the package's SCSS compiled, with
  every colour one of Thornswood's. The one change to their words is the
  house rule's: never "player".

  WHAT IS OURS ON IT: the window round the panels (title, status line,
  Skyrim's menu and Close, which the package left to the game's own server
  menu), and the Office tab: what the K panel's Office page held (#1638,
  #2551), a Jarl's Court, Steward and Guards, the steward's door and boards,
  and every staff tool (the world, the trade ships and carts, the company's
  terms, the crafting tools, #3167, and who is down, #6409), drawn from the
  K view's officePage, which thornswood-skills.js hands here, in the
  package's look.

  WHO SEES WHICH TAB is the server's (game/gamemode/server-menu.ts, the view
  it sends on thornswoodMenu): Office for whoever holds an office or is on
  staff, XP, Exhaustion and Fishing for staff (Gamemaster and up), every
  tab for admins. The server checks every request again.

  THE PACKAGE'S PROTOCOL. Each panel sends the package's requests and hears
  its answers, as the package's OwnerPanelService carries them:
    sends  ownerPanelGameplayQuery, ownerPanelGameplaySave (scope gameplay,
           exhaustion or fishing), ownerPanelCraftingQuery,
           ownerPanelCraftingSave, ownerPanelEquipmentQuery,
           ownerPanelEquipmentSave, ownerPanelSpellDamageQuery,
           ownerPanelSpellDamageSave, ownerPanelDungeonQuery,
           ownerPanelDungeonManage
    hears  ownerPanelGameplayState, ownerPanelCraftingState,
           ownerPanelCraftingResult, ownerPanelCraftingChoices,
           ownerPanelEquipmentState, ownerPanelEquipmentResult,
           ownerPanelSpellDamageState, ownerPanelDungeonState,
           ownerPanelDungeonContentState, ownerPanelResult,
           dungeonValidationProgress
  A request goes one of two ways:
    - to the server menu block, when its view says it answers that request
      (view.answers; today XP and Exhaustion): '/menustaff packet <type>
      <the payload as URI-encoded JSON>' through window.thornswoodNet.say,
      and the answer comes back in the next view, as view.packet;
    - otherwise the package's own way, window.skyrimPlatform.sendMessage(type,
      payload), for the client's OwnerPanelService (the engine's part of the
      port), whose answers arrive as window events of the same names.
  Until a request has an answer, a tab the server marks not ready says what
  it waits for, in the server's own words, on the result line.

  THE CONTRACT with thornswood-front.js, thornswood-skills.js and the server:
    window.thornswoodMenu = { open(), close(), toggle(), isOpen(), has(),
                              setData(view), setOffice(officePage) }
    page -> plugin  'menu:ready' | 'menu:opened' | 'menu:closed' | 'menu:escape'
                    | 'menu:skyrim' | 'menu:has 1' | 'menu:has 0'
    page -> server  the Office tab's lines as the Office page sent them, and
                    '/menustaff view' and '/menustaff packet ...', through
                    window.thornswoodNet.say; nobody is told to type them.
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
  var lastPacket = 0;      // the seq of the last answer taken out of a view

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
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i];
      if (s) { for (var k in s) { if (own(s, k)) { t[k] = s[k]; } } }
    }
    return t;
  }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function later(fn, ms) { try { return setTimeout(fn, ms); } catch (e) { return 0; } }
  function stopLater(id) { try { if (id) clearTimeout(id); } catch (e) { /* nothing to stop */ } }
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

  // ------------------------------------------------------------ the package's protocol --
  /*
    The answers the panels listen for. Each comes as a window event of its
    name (the client's OwnerPanelService dispatches them so) or out of the
    server menu block's view; both go through the same list here.
  */
  var ANSWERS = ['ownerPanelGameplayState', 'ownerPanelSpellDamageState', 'ownerPanelResult', 'ownerPanelDungeonState',
                 'ownerPanelDungeonContentState', 'ownerPanelEquipmentState', 'ownerPanelEquipmentResult',
                 'ownerPanelCraftingState', 'ownerPanelCraftingResult', 'ownerPanelCraftingChoices', 'dungeonValidationProgress'];
  var hearing = {};
  function on(type, fn) {
    (hearing[type] = hearing[type] || []).push(fn);
    return function () { hearing[type] = (hearing[type] || []).filter(function (f) { return f !== fn; }); };
  }
  function emit(type, detail) {
    (hearing[type] || []).slice().forEach(function (fn) {
      try { fn(detail); } catch (e) { try { console.log('[menu] ' + type + ' threw: ' + e); } catch (e2) { /* no console */ } }
    });
  }
  if (typeof window.addEventListener === 'function') {
    ANSWERS.forEach(function (type) {
      window.addEventListener(type, function (ev) { emit(type, ev ? ev.detail : undefined); });
    });
  }
  /* Whether the server menu block answers this request (view.answers), by its scope for the settings panels. */
  function menuAnswers(type, payload) {
    var a = view && view.answers && own(view.answers, type) ? view.answers[type] : null;
    if (!Array.isArray(a)) return false;
    if (type === 'ownerPanelGameplayQuery' || type === 'ownerPanelGameplaySave') {
      return a.indexOf(String((payload && payload.scope) || 'gameplay')) >= 0;
    }
    return a.indexOf('*') >= 0;
  }
  function send(type, payload) {
    payload = payload || {};
    if (type === 'closeGameMenu') { close(''); return; }
    if (menuAnswers(type, payload)) {
      net('/menustaff packet ' + type + ' ' + encodeURIComponent(JSON.stringify(payload)));
      return;
    }
    var carry = PACKAGE_REQUESTS[type];
    if (!carry) { try { console.log('[menu] no such request: ' + type); } catch (e) { /* no console */ } return; }
    try { carry(payload); }
    catch (e) { /* no client to carry it, outside the game: the panel's own wait says no answer came */ }
  }
  /*
    The package's requests, each on its own channel as the package's
    OwnerPanelService hears them (its REQUESTS list), written out one by one
    so game/tests/test-4768-ui-channels.js reads every channel the page
    speaks on.
  */
  var PACKAGE_REQUESTS = {
    ownerPanelGameplayQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelGameplayQuery', p); },
    ownerPanelGameplaySave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelGameplaySave', p); },
    ownerPanelSpellDamageQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageQuery', p); },
    ownerPanelSpellDamageSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelSpellDamageSave', p); },
    ownerPanelDungeonQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelDungeonQuery', p); },
    ownerPanelDungeonManage: function (p) { window.skyrimPlatform.sendMessage('ownerPanelDungeonManage', p); },
    ownerPanelEquipmentQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentQuery', p); },
    ownerPanelEquipmentSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelEquipmentSave', p); },
    ownerPanelCraftingQuery: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingQuery', p); },
    ownerPanelCraftingSave: function (p) { window.skyrimPlatform.sendMessage('ownerPanelCraftingSave', p); }
  };

  // ------------------------------------------------------------ drawing the panels --
  /*
    The package's panels are React. Here each is a function from its state
    to a tree of h(tag, props, children), and the tree is laid over the DOM
    already there, node for node, the way React does it: a field being typed
    in stays the same element, so it keeps its focus, its caret and what was
    typed (#4475). Props named on* are the element's handlers, value,
    checked and disabled are set as properties, key tells siblings apart,
    ref is handed the element, and the rest are attributes.
  */
  function h(tag, props) {
    var kids = [];
    (function add(list) {
      for (var i = 0; i < list.length; i++) {
        var k = list[i];
        if (k === null || k === undefined || k === false || k === true || k === '') continue;
        if (Array.isArray(k)) { add(k); continue; }
        kids.push(typeof k === 'object' ? k : { t: '#', v: String(k) });
      }
    })(Array.prototype.slice.call(arguments, 2));
    return { t: tag, p: props || {}, c: kids };
  }
  function sameNode(node, v) {
    if (!node) return false;
    if (v.t === '#') return node.nodeType === 3;
    if (node.nodeType !== 1 || node.tagName !== v.t.toUpperCase()) return false;
    if ((node.__key || '') !== (v.p.key === undefined || v.p.key === null ? '' : String(v.p.key))) return false;
    if (v.t === 'input' && (node.getAttribute('type') || '') !== String(v.p.type || '')) return false;
    return true;
  }
  function handler(node, name) {
    return function (ev) {
      var e = ev || {};
      if (!e.target) { try { e.target = node; } catch (x) { /* a read-only target is already the node's own */ } }
      if (typeof e.preventDefault !== 'function') { e.preventDefault = function () {}; }
      if (typeof e.stopPropagation !== 'function') { e.stopPropagation = function () {}; }
      // A form never leaves the page: the game's browser would load it again.
      if (name === 'onsubmit') { e.preventDefault(); }
      var fn = node.__on && node.__on[name];
      return fn ? fn(e) : undefined;
    };
  }
  function setProps(node, next, prev) {
    var k;
    for (k in prev) {
      if (!own(prev, k) || own(next, k)) continue;
      if (k.indexOf('on') === 0) { node.__on[k] = null; node[k] = null; }
      else if (k === 'className') node.className = '';
      else if (k === 'disabled') node.disabled = false;
      else if (k === 'checked') node.checked = false;
      else if (k !== 'key' && k !== 'ref' && k !== 'value') node.removeAttribute(k);
    }
    for (k in next) {
      if (!own(next, k)) continue;
      var v = next[k];
      if (k === 'key') { node.__key = v === undefined || v === null ? '' : String(v); }
      else if (k === 'ref') { /* handed the element after it is laid */ }
      else if (k.indexOf('on') === 0) {
        node.__on = node.__on || {};
        node.__on[k] = v || null;
        if (!node[k] || !node[k].__menu) { node[k] = handler(node, k); node[k].__menu = true; }
      }
      else if (k === 'className') { if (node.className !== String(v || '')) node.className = String(v || ''); }
      else if (k === 'value') {
        // A box's value is its state; an option's is its attribute, which the select's value is then matched against.
        if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') setValue(node, v);
        else if (node.tagName !== 'SELECT') { var sv = v === null || v === undefined ? '' : String(v); if (node.getAttribute('value') !== sv) node.setAttribute('value', sv); }
      }
      else if (k === 'checked') { node.checked = !!v; }
      else if (k === 'disabled') { node.disabled = !!v; }
      else if (v === null || v === undefined || v === false) { node.removeAttribute(k); }
      else { var s = v === true ? '' : String(v); if (node.getAttribute(k) !== s) node.setAttribute(k, s); }
    }
  }
  /* A controlled box, as React keeps one: the state's value, unless the box being typed in already reads as it. */
  function setValue(node, v) {
    var want = v === null || v === undefined ? '' : String(v);
    var have = String(node.value === undefined || node.value === null ? '' : node.value);
    if (have === want) return;
    var typing = document.activeElement === node;
    if (typing && node.getAttribute('type') === 'number' && have !== '' && Number(have) === Number(want)) return;
    node.value = want;
  }
  function make(v) {
    if (v.t === '#') return document.createTextNode(v.v);
    var node = document.createElement(v.t);
    if (v.t === 'input' && v.p.type) node.setAttribute('type', String(v.p.type));
    node.__on = {};
    setProps(node, v.p, {});
    node.__p = v.p;
    layKids(node, v.c);
    if (v.t === 'select' && own(v.p, 'value')) setValue(node, v.p.value);
    if (typeof v.p.ref === 'function') v.p.ref(node);
    return node;
  }
  function layKids(parent, list) {
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var cur = parent.childNodes[i] || null;
      if (sameNode(cur, v)) {
        if (v.t === '#') { if (cur.nodeValue !== v.v) cur.nodeValue = v.v; }
        else {
          setProps(cur, v.p, cur.__p || {});
          cur.__p = v.p;
          layKids(cur, v.c);
          if (v.t === 'select' && own(v.p, 'value')) setValue(cur, v.p.value);
          if (typeof v.p.ref === 'function') v.p.ref(cur);
        }
      } else {
        parent.insertBefore(make(v), cur);
      }
    }
    while (parent.childNodes.length > list.length) parent.removeChild(parent.childNodes[list.length]);
  }

  /*
    A panel's effects, as React's useEffect: fx(panel, name, deps, fn) runs
    fn after the draw when deps changed since the last one, with the cleanup
    fn returned last time run first. Unmounting a panel runs every cleanup.
  */
  var pendingFx = [];
  function fx(panel, name, deps, fn) {
    var e = panel.fx[name];
    var changed = !e || !deps || e.deps.length !== deps.length || deps.some(function (d, i) { return d !== e.deps[i]; });
    if (changed) pendingFx.push({ panel: panel, name: name, deps: deps || [], fn: fn });
  }
  function runFx() {
    var list = pendingFx; pendingFx = [];
    list.forEach(function (p) {
      if (p.panel.gone) return;
      var e = p.panel.fx[p.name];
      if (e && e.cleanup) { try { e.cleanup(); } catch (x) { /* a cleanup that threw has nothing left to clean */ } }
      var cleanup = p.fn();
      p.panel.fx[p.name] = { deps: p.deps, cleanup: typeof cleanup === 'function' ? cleanup : null };
    });
  }
  function newPanel() { return { fx: {}, gone: false }; }
  function unmountPanel(panel) {
    if (!panel || panel.gone) return;
    panel.gone = true;
    for (var k in panel.fx) {
      if (own(panel.fx, k) && panel.fx[k].cleanup) { try { panel.fx[k].cleanup(); } catch (x) { /* already gone */ } }
    }
  }

  // ------------------------------------------------------------ text --
  /* The package's useUiText: the English text, with {0}, {1} ... filled in. */
  function ui(text, args) {
    var s = String(text === undefined || text === null ? '' : text);
    if (args) s = s.replace(/\{(\d+)\}/g, function (m, k) { return args[k] !== undefined ? String(args[k]) : m; });
    return s;
  }
  ui.language = 'en';
  function localTime(at) { try { return new Date(at).toLocaleString(ui.language); } catch (e) { return String(at); } }

  // ------------------------------------------------------------ the package's shared definitions --
  /* shared/gameConstants.ts, gatheringProgression.ts and hunterBalance.ts, what the settings panels read. */
  var FIREWOOD_BASE_ID = 0x0006f993;
  var PROFESSION_NAMES = ['alchemist', 'tailor', 'miner', 'woodcutter', 'fisher', 'blacksmith', 'cooking', 'warrior', 'hunter'];
  var HARVEST_RESOURCE_TYPES = ['iron_ore', 'salt_ore', 'corundum_ore', 'quicksilver_ore', 'silver_ore', 'gold_ore', 'orichalcum_ore',
                                'moonstone_ore', 'malachite_ore', 'ebony_ore', 'firewood'];
  var MINING_ORE_LABELS = { iron_ore: 'Iron', salt_ore: 'Salt', corundum_ore: 'Corundum', quicksilver_ore: 'Quicksilver', silver_ore: 'Silver',
                            gold_ore: 'Gold', orichalcum_ore: 'Orichalcum', moonstone_ore: 'Moonstone', malachite_ore: 'Malachite', ebony_ore: 'Ebony' };
  var CURSED = ['malachite_ore', 'ebony_ore'];
  var WOODCUTTING_BASE_ENERGY = 10, KILL_EXHAUSTION_COST = 8;

  /* shared/fishing.ts: the catches of the Creation Club's Fishing. */
  var FISHING_CATCHES = [
    { id: 0x898, name: 'Carp', rare: false }, { id: 0x8a2, name: 'Cod', rare: false }, { id: 0x8a4, name: 'Arctic Char', rare: false },
    { id: 0x8eb, name: 'Angelfish', rare: false }, { id: 0x8ec, name: 'Pearlfish', rare: false }, { id: 0x8ee, name: 'Glassfish', rare: true },
    { id: 0x8f3, name: 'Spadefish', rare: true }, { id: 0x896, name: 'Direfish', rare: true }, { id: 0x890, name: 'Angler', rare: true },
    { id: 0x8ef, name: 'Goldfish', rare: false }, { id: 0x89c, name: 'Brook Bass', rare: false }, { id: 0x897, name: 'Catfish', rare: false },
    { id: 0x89b, name: 'Salmon', rare: false }, { id: 0x89e, name: 'Tripod Spiderfish', rare: true }
  ];

  /* shared/fishingSettings.ts. */
  function integerField(key, label, value, min, max, unit) { return { key: key, label: label, value: value, min: min, max: max, unit: unit || '', scale: 1 }; }
  function chanceField(key, label, value) { return integerField(key, label, value, 0, 100, '%'); }
  function amountField(key, label, value, min) { return integerField(key, label, value, min || 0, 1000); }
  function weightField(key, label) { return integerField(key, label, 1, 0, 1000); }
  var FISHING_RENEWAL_FIELD = { key: 'fishingMs', label: 'Fishing spot replenishment time', unit: 'min', scale: 60000,
                                value: 3600000, min: 60000, max: 30 * 24 * 3600000 };
  var FISHING_LIMIT_FIELD = integerField('fishing.catchesPerSpot', 'Successful catches per spot', 5, 1, 100);
  var FISHING_RATE_FIELDS = [
    FISHING_LIMIT_FIELD,
    FISHING_RENEWAL_FIELD,
    chanceField('fishing.rareChance', 'Rare fish chance', 10),
    chanceField('fishing.rarePerkChance', 'Rare fish chance with Secrets of the Deep', 25),
    chanceField('fishing.chestChance', 'Treasure chest chance', 8),
    chanceField('fishing.chestPerkChance', 'Treasure chest chance with Shimmering Pouch', 15),
    chanceField('fishing.doubleChance', 'Double catch chance with Bountiful Catch', 25),
    chanceField('fishing.bonusGoldChance', 'Bonus gold chance with Shimmering Pouch', 20),
    amountField('fishing.bonusGoldMin', 'Minimum bonus gold with Shimmering Pouch', 3),
    amountField('fishing.bonusGoldMax', 'Maximum bonus gold with Shimmering Pouch', 8),
    amountField('fishing.perfectGold', 'Gold for a perfect catch with Secrets of the Deep', 5)
  ];
  var FISHING_POOL_ROWS = FISHING_CATCHES.map(function (fish) {
    var key = 'fishing.fish.' + fish.id.toString(16);
    return { fish: fish, pool: integerField(key + '.pool', fish.name + ' pool', Number(fish.rare), 0, 1),
             weight: weightField(key + '.weight', fish.name + ' weight') };
  });
  var FISHING_CHEST_ROWS = [
    { id: 'gold', baseId: 0xf, name: 'Gold', min: 5, max: 15 },
    { id: 'iron', baseId: 0x5ace4, name: 'Iron Ingot', min: 1, max: 1 },
    { id: 'wood', baseId: FIREWOOD_BASE_ID, name: 'Firewood', min: 1, max: 1 }
  ].map(function (reward) {
    var key = 'fishing.chest.' + reward.id;
    return { baseId: reward.baseId, name: reward.name, weight: weightField(key + '.weight', reward.name + ' weight'),
             min: amountField(key + '.min', 'Minimum quantity of ' + reward.name, reward.min, 1),
             max: amountField(key + '.max', 'Maximum quantity of ' + reward.name, reward.max, 1) };
  });
  var FISHING_SETTING_FIELDS = FISHING_RATE_FIELDS
    .concat([].concat.apply([], FISHING_POOL_ROWS.map(function (r) { return [r.pool, r.weight]; })))
    .concat([].concat.apply([], FISHING_CHEST_ROWS.map(function (r) { return [r.weight, r.min, r.max]; })));
  function fishingBalanceError(value) {
    var rare = [value['fishing.rareChance'], value['fishing.rarePerkChance']];
    var hasFish = function (pool) { return FISHING_POOL_ROWS.some(function (r) { return value[r.pool.key] === pool && value[r.weight.key] > 0; }); };
    if (rare.some(function (c) { return c < 100; }) && !hasFish(0)) return 'Assign a positive weight to at least one common fish.';
    if (rare.some(function (c) { return c > 0; }) && !hasFish(1)) return 'Assign a positive weight to at least one rare fish.';
    if ((value['fishing.chestChance'] > 0 || value['fishing.chestPerkChance'] > 0) &&
        !FISHING_CHEST_ROWS.some(function (r) { return value[r.weight.key] > 0; })) return 'Assign a positive weight to at least one chest reward.';
    if (FISHING_CHEST_ROWS.some(function (r) { return value[r.min.key] > value[r.max.key]; }) ||
        value['fishing.bonusGoldMin'] > value['fishing.bonusGoldMax']) return 'The minimum quantity cannot exceed the maximum.';
    return undefined;
  }

  /* shared/serverGameplaySettings.ts. */
  var HOUR = 60 * 60 * 1000;
  var PROFESSION_LABELS = { alchemist: 'Alchemy', tailor: 'Tailoring', miner: 'Mining', woodcutter: 'Woodcutting', fisher: 'Fishing',
                            blacksmith: 'Smithing', cooking: 'Cooking', warrior: 'Warrior', hunter: 'Hunting' };
  var GAMEPLAY_SETTING_FIELDS = [
    FISHING_RENEWAL_FIELD,
    { key: 'recoveryMs', label: 'Time to recover all energy', unit: 'min', scale: 60000, value: HOUR, min: 60000, max: 24 * HOUR },
    { key: 'fastRecoveryMs', label: 'Energy recovery time in rest areas', unit: 'min', scale: 60000, value: 15 * 60000, min: 60000, max: 24 * HOUR }
  ].concat(PROFESSION_NAMES.map(function (p) {
    return { key: 'xp.' + p, label: PROFESSION_LABELS[p] + ' XP', unit: 'multiplier', scale: 1, value: 1, min: 0, max: 100 };
  }));
  function exhaustionField(key, label, value) { return { key: key, label: label, value: value, unit: 'energy', scale: 1, min: 0, max: 100 }; }
  var EXHAUSTION_SETTING_FIELDS = [exhaustionField('exhaustion.harvest.firewood', 'Woodcutting round', WOODCUTTING_BASE_ENERGY)]
    .concat(HARVEST_RESOURCE_TYPES.filter(function (r) { return r !== 'firewood' && CURSED.indexOf(r) < 0; }).map(function (r) {
      return exhaustionField('exhaustion.harvest.' + r, 'Mining round (' + MINING_ORE_LABELS[r] + ')', 10);
    }))
    .concat([
      exhaustionField('exhaustion.craft.blacksmith', 'Smithing', 5),
      exhaustionField('exhaustion.craft.tailor', 'Tailoring', 5),
      exhaustionField('exhaustion.craft.cooking', 'Cooking', 5),
      exhaustionField('exhaustion.craft.alchemist', 'Alchemy', 5),
      exhaustionField('exhaustion.fishing', 'Fishing attempt', 2),
      exhaustionField('exhaustion.fishingMinimum', 'Minimum energy to fish', 5),
      exhaustionField('exhaustion.hunt', 'Killing an animal', KILL_EXHAUSTION_COST),
      exhaustionField('exhaustion.kill', 'Killing another creature', KILL_EXHAUSTION_COST)
    ]);
  function validFields(raw, fields, integersOnly) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    return Object.keys(raw).length === fields.length && fields.every(function (f) {
      var v = raw[f.key];
      return own(raw, f.key) && typeof v === 'number' && isFinite(v) && v >= f.min && v <= f.max &&
        (((!integersOnly && f.scale === 1) && !f.integer) || Number.isSafeInteger(v));
    });
  }
  function gameplaySettingsError(raw, scope, fields) {
    if (fields) return validFields(raw, fields) ? undefined : 'Check each setting against its allowed range.';
    if (scope === 'fishing') {
      if (!validFields(raw, FISHING_SETTING_FIELDS, true)) return 'Use whole numbers within the allowed ranges for fishing settings.';
      return fishingBalanceError(raw);
    }
    if (scope === 'exhaustion') return validFields(raw, EXHAUSTION_SETTING_FIELDS) ? undefined : 'Energy values must be between 0 and 100.';
    return validFields(raw, GAMEPLAY_SETTING_FIELDS) ? undefined : 'Check each setting against its allowed range.';
  }

  /* shared/spellDamage.ts, equipmentBalance.ts, craftingEditor.ts. */
  var SPELL_DAMAGE_MAX = 10000;
  function validSpellDamage(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= SPELL_DAMAGE_MAX; }
  var EQUIPMENT_VALUE_MAX = { WEAP: 32767, AMMO: 32767 };
  function validEquipmentValue(kind, v) {
    return (kind === 'WEAP' || kind === 'AMMO') && typeof v === 'number' && Math.floor(v) === v && v >= 0 && v <= EQUIPMENT_VALUE_MAX[kind];
  }
  function equipmentIdentity(desc) {
    if (typeof desc !== 'string' || desc.length > 300) return undefined;
    var m = /^([0-9a-f]{1,6}):([^\\/:\x00-\x1f]+\.(?:esm|esp|esl))$/i.exec(desc);
    return m ? { localId: parseInt(m[1], 16), plugin: m[2] } : undefined;
  }
  var CRAFTING_PAGE = 20;
  function craftInteger(v, min, max) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max; }
  function validCraftingValue(kind, raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || kind !== 'recipe') return false;
    var v = raw;
    var lower = function (s) { return String(s).toLowerCase(); };
    var uniq = function (list) { var seen = {}; return list.every(function (x) { var k = lower(x); if (seen[k]) return false; seen[k] = true; return true; }); };
    return typeof v.enabled === 'boolean' && !!equipmentIdentity(v.output) && !!equipmentIdentity(v.station) &&
      craftInteger(v.count, 1, 65535) && Array.isArray(v.inputs) && v.inputs.length >= 1 && v.inputs.length <= 32 &&
      v.inputs.every(function (i) { return i && equipmentIdentity(i.desc) && craftInteger(i.count, 1, 100000); }) &&
      uniq(v.inputs.map(function (i) { return i.desc; })) &&
      (v.replaceNativeConditions === undefined || (v.replaceNativeConditions === true && Array.isArray(v.gates) && v.gates.length > 0)) &&
      (v.gates === null || (Array.isArray(v.gates) && v.gates.length <= 16 && v.gates.every(function (g) { return !!equipmentIdentity(g); }) && uniq(v.gates)));
  }

  /* shared/dungeonCatalog.ts, dungeonThemes.ts and dungeonContent.ts. */
  var DUNGEON_KINDS = ['mine', 'cave', 'nordic_ruin', 'dwarven_ruin', 'fort', 'crypt', 'dungeon', 'unknown'];
  function dungeonTheme(kind) {
    if (kind === 'dwarven_ruin') return 'dwemer';
    if (kind === 'nordic_ruin' || kind === 'crypt') return 'undead';
    return 'cave';
  }
  var MAX_DUNGEON_LOOT_TIER = 999, MAX_DUNGEON_LOOT_TIERS = 32;
  function validDungeonLootTier(t) { return typeof t === 'number' && Number.isSafeInteger(t) && t >= 1 && t <= MAX_DUNGEON_LOOT_TIER; }
  function newDungeonLootTier(tier) {
    if (!validDungeonLootTier(tier)) throw new Error('Invalid loot tier');
    var profile = function () { return { fillChance: 0.9, items: [], fallback: { baseId: FIREWOOD_BASE_ID, count: 1 } }; };
    return { tier: tier, chest: profile(), barrel: profile() };
  }
  function validateDungeonContent(content) {
    var text = function (v, max) { return typeof v === 'string' && v.trim().length > 0 && v.length <= max; };
    var entry = function (e) { return e && Number.isInteger(e.baseId) && e.baseId > 0 && e.baseId <= 0xffffffff && Number.isInteger(e.count) && e.count >= 1 && e.count <= 1000000; };
    if (!content || content.version !== 1 || !Number.isSafeInteger(content.revision) || content.revision < 1 ||
        !Array.isArray(content.themes) || content.themes.length > 512 || !Array.isArray(content.lootTiers) || !content.lootTiers.length ||
        content.lootTiers.length > MAX_DUNGEON_LOOT_TIERS) throw new Error('Invalid dungeon content');
    content.lootTiers.forEach(function (t) {
      if (!validDungeonLootTier(t.tier)) throw new Error('Invalid loot tier');
      [t.chest, t.barrel].forEach(function (p) {
        if (!p || !isFinite(p.fillChance) || p.fillChance < 0 || p.fillChance > 1 || !entry(p.fallback) || !Array.isArray(p.items) || p.items.length > 24) {
          throw new Error('Invalid container loot profile');
        }
        p.items.forEach(function (i) {
          if (!entry({ baseId: i.baseId, count: i.minCount }) || !Number.isInteger(i.maxCount) || i.maxCount < i.minCount || i.maxCount > 1000000 ||
              !isFinite(i.chance) || i.chance < 0 || i.chance > 1 || (i.name !== undefined && !text(i.name, 100))) throw new Error('Invalid container loot item');
        });
      });
    });
  }

  // ------------------------------------------------------------ PanelSelect.tsx --
  /*
    "HTML popup: Skyrim CEF does not reliably draw native select popups."
    One list is open at a time; a mouse press anywhere else shuts it.
  */
  var openSelect = '', openSelectRoot = null;
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', function (ev) {
      if (!openSelect) return;
      if (openSelectRoot && ev && ev.target && openSelectRoot.contains && openSelectRoot.contains(ev.target)) return;
      openSelect = ''; openSelectRoot = null; redraw();
    });
  }
  function PanelSelect(id, o) {
    var labels = o.labels || {};
    var disabled = !!o.disabled;
    if (disabled && openSelect === id) { openSelect = ''; }
    var open = openSelect === id;
    var name = function (v) { return own(labels, v) && labels[v] !== undefined && labels[v] !== null ? labels[v] : null; };
    return h('div', { className: 'op-custom-select ' + (open ? 'open' : ''), ref: function (node) { if (openSelect === id) openSelectRoot = node; } },
      h('button', { type: 'button', 'aria-label': o.ariaLabel, 'aria-expanded': open ? 'true' : 'false', className: 'op-select-trigger',
                    disabled: disabled || !o.options.length,
                    onclick: function () { openSelect = open ? '' : id; redraw(); },
                    onkeydown: function (e) { if (e.key === 'Escape' && openSelect === id) { openSelect = ''; e.stopPropagation(); redraw(); } } },
        h('span', null, name(o.value) !== null ? name(o.value) : (o.value || o.placeholder)),
        h('span', { className: 'op-select-arrow' }, '⌄')),
      open && h('div', { className: 'op-select-options' }, o.options.map(function (option) {
        return h('button', { type: 'button', key: option, className: option === o.value ? 'active' : '',
                             onclick: function () { o.onChange(option); openSelect = ''; redraw(); } },
          name(option) !== null ? name(option) : option);
      })));
  }

  // ------------------------------------------------------------ GameplaySettingsPanel.tsx --
  var GAMEPLAY_DESCRIPTIONS = {
    gameplay: 'Profession XP multipliers and energy recovery times.',
    fishing: 'Rates apply to new catches. The catch limit applies to the next fishing cycle. Replenishment times apply to new cooldowns.',
    exhaustion: 'Saved costs take effect the next time energy is spent. Set a cost to 0 to make that action free. Woodcutting, hunting and combat perks still reduce costs.'
  };
  var SCOPE_SUPPORT = {
    fishing: { field: FISHING_LIMIT_FIELD.key, message: 'Update the server to use fishing settings.' },
    exhaustion: { field: EXHAUSTION_SETTING_FIELDS[0].key, message: 'Update the server to use exhaustion settings.' }
  };
  /*
    Our one adaptation: Thornswood's server names its own settings, so its
    answer may carry fields ({ key, label, unit, min, max, step, scale }),
    and then the table lists those in place of the package's own list.
  */
  function GameplaySettingsPanel(scope) {
    var P = newPanel();
    var s = { state: null, value: {}, pending: false, message: '', request: '', fields: null };
    var scopePayload = scope === 'gameplay' ? {} : { scope: scope };
    var support = SCOPE_SUPPORT[scope];
    function query() {
      s.request = 'gameplay-' + Date.now() + '-' + Math.random(); s.pending = true; s.message = '';
      send('ownerPanelGameplayQuery', assign({}, scopePayload, { requestId: s.request }));
      redraw();
    }
    function receive(detail) {
      if (!detail || detail.requestId !== s.request) return;
      s.pending = false; s.message = detail.message || '';
      var fields = Array.isArray(detail.fields) ? detail.fields : null;
      if (detail.ok && !fields && support && !own(detail.value || {}, support.field)) {
        s.state = null; s.message = support.message; redraw(); return;
      }
      if (detail.ok) { s.state = { session: detail.session, revision: detail.revision }; s.value = detail.value || {}; s.fields = fields; }
      redraw();
    }
    function update(key, next) { s.message = ''; var v = assign({}, s.value); v[key] = next; s.value = v; redraw(); }
    function render() {
      fx(P, 'listen', [], function () { var off = on('ownerPanelGameplayState', receive); query(); return off; });
      fx(P, 'wait', [s.pending], function () {
        if (!s.pending) return undefined;
        var timer = later(function () { s.request = ''; s.pending = false; s.message = ui('No response. Refresh and try again.'); redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var validationError = s.state ? gameplaySettingsError(s.value, scope, s.fields) : undefined;
      var status = s.message || (scope === 'gameplay' ? '' : validationError);
      var fields = s.fields || (scope === 'exhaustion' ? EXHAUSTION_SETTING_FIELDS
        : GAMEPLAY_SETTING_FIELDS.filter(function (f) { return f.key !== 'fishingMs'; }));
      return h('div', { className: 'op-pane gameplay-settings' },
        h('p', null, ui(GAMEPLAY_DESCRIPTIONS[scope])),
        h('div', { className: 'op-searchbar' },
          h('button', { disabled: s.pending, onclick: query }, ui('Refresh')),
          h('button', { disabled: s.pending || !s.state || !!validationError, onclick: function () {
            if (!s.state) return;
            s.request = 'gameplay-' + Date.now() + '-' + Math.random(); s.pending = true; s.message = '';
            send('ownerPanelGameplaySave', assign({}, scopePayload, { session: s.state.session, expectedRevision: s.state.revision,
              value: s.value, requestId: s.request }));
            redraw();
          } }, ui('Save'))),
        status && h('p', { role: 'status' }, ui(status)),
        s.state && (scope === 'fishing' && !s.fields ? FishingSettingsFields(s.value, s.pending, update)
          : h('table', { className: 'op-table' },
            h('thead', null, h('tr', null, h('th', null, ui('Setting')), h('th', null, ui('Value')), h('th', null, ui('Unit')))),
            h('tbody', null, fields.map(function (field) {
              var scale = field.scale || 1;
              return h('tr', { key: field.key, 'data-row-key': field.key },
                h('td', null, ui(field.label)),
                h('td', null, h('input', { type: 'number', 'aria-label': ui(field.label), disabled: s.pending,
                  min: field.min / scale, max: field.max / scale,
                  step: field.step !== undefined ? field.step : scale === 1 ? 0.1 : field.unit === '%' ? 0.01 : 1,
                  value: isFinite(s.value[field.key]) && s.value[field.key] !== null ? s.value[field.key] / scale : '',
                  oninput: function (e) {
                    var raw = e.target.value;
                    update(field.key, raw === '' ? NaN : Number(raw) * scale);
                  } })),
                h('td', null, ui(field.unit)));
            })))));
    }
    return { panel: P, render: render };
  }

  // ------------------------------------------------------------ FishingSettingsFields.tsx --
  function FishingSettingsFields(value, disabled, onChange) {
    var percent;
    try { percent = new Intl.NumberFormat(ui.language, { style: 'percent', maximumFractionDigits: 2 }); }
    catch (e) { percent = { format: function (n) { return (Math.round(n * 10000) / 100) + '%'; } }; }
    var poolNames = { '0': ui('Common'), '1': ui('Rare') };
    var activeWeight = function (key) { return Math.max(0, value[key] || 0); };
    var poolWeights = FISHING_POOL_ROWS.reduce(function (totals, row) {
      totals[value[row.pool.key]] += activeWeight(row.weight.key);
      return totals;
    }, [0, 0]);
    var chestWeight = FISHING_CHEST_ROWS.reduce(function (total, row) { return total + activeWeight(row.weight.key); }, 0);
    var ratio = function (amount, total) { return total > 0 ? amount / total : 0; };
    var fishChance = function (pool, weight, rareChance) {
      var chance = pool === 1 ? rareChance : 100 - rareChance;
      return isFinite(chance) && chance >= 0 && chance <= 100 ? percent.format(ratio(weight, poolWeights[pool]) * chance / 100) : '—';
    };
    var input = function (field) {
      return h('input', { type: 'number', 'aria-label': ui(field.label), disabled: disabled, min: field.min / field.scale,
        max: field.max / field.scale, step: 1, value: isFinite(value[field.key]) && value[field.key] !== null ? value[field.key] / field.scale : '',
        oninput: function (e) { onChange(field.key, e.target.value === '' ? NaN : Number(e.target.value) * field.scale); } });
    };
    return h('div', { className: 'op-fishing-settings' },
      h('h3', null, ui('Catch rates and fishing spots')),
      h('div', { className: 'op-fishing-rates' }, FISHING_RATE_FIELDS.map(function (field) {
        return h('label', { key: field.key }, h('span', null, ui(field.label), field.unit && ' (' + ui(field.unit) + ')'), input(field));
      })),
      h('h3', null, ui('Fish pool')),
      h('p', { className: 'op-hint' }, ui('All fishing spots share one pool. Fish and rewards with zero weight never appear.')),
      h('table', { className: 'op-table' },
        h('thead', null, h('tr', null, ['Fish', 'Pool', 'Weight', 'Standard chance', 'With Secrets of the Deep'].map(function (label) {
          return h('th', { key: label, scope: 'col' }, ui(label));
        }))),
        h('tbody', null, FISHING_POOL_ROWS.map(function (row) {
          var pool = value[row.pool.key], weight = activeWeight(row.weight.key);
          return h('tr', { key: row.fish.id },
            h('td', null, ui(row.fish.name)),
            h('td', null, PanelSelect('fish-pool-' + row.fish.id, { ariaLabel: ui(row.pool.label), value: String(pool), placeholder: ui('Select pool'),
              options: ['0', '1'], labels: poolNames, disabled: disabled, onChange: function (next) { onChange(row.pool.key, Number(next)); } })),
            h('td', null, input(row.weight)),
            h('td', null, fishChance(pool, weight, value['fishing.rareChance'])),
            h('td', null, fishChance(pool, weight, value['fishing.rarePerkChance'])));
        }))),
      h('h3', null, ui('Chest rewards')),
      h('table', { className: 'op-table' },
        h('thead', null, h('tr', null, ['Reward', 'Weight', 'Minimum quantity', 'Maximum quantity', 'Chance per chest'].map(function (label) {
          return h('th', { key: label, scope: 'col' }, ui(label));
        }))),
        h('tbody', null, FISHING_CHEST_ROWS.map(function (row) {
          return h('tr', { key: row.baseId },
            h('td', null, ui(row.name)), h('td', null, input(row.weight)), h('td', null, input(row.min)), h('td', null, input(row.max)),
            h('td', null, percent.format(ratio(activeWeight(row.weight.key), chestWeight))));
        }))));
  }

  // ------------------------------------------------------------ SpellDamagePanel.tsx --
  function SpellDamagePanel() {
    var P = newPanel();
    var s = { filter: { search: '', onlyChanged: false }, search: '', state: null, edit: null, pending: false, message: '', request: '' };
    function sendRequest(type, payload) {
      s.request = 'spell-damage-' + Date.now() + '-' + Math.random();
      s.pending = true; s.message = '';
      send(type, assign({}, payload, { requestId: s.request }));
      redraw();
    }
    function query(next, page) { s.filter = next; sendRequest('ownerPanelSpellDamageQuery', assign({}, next, { page: page || 0 })); }
    function receive(detail) {
      if (!s.request || !detail || detail.requestId !== s.request) return;
      s.request = ''; s.pending = false; s.message = detail.message || '';
      if (detail.ok) { s.state = detail; s.edit = null; }
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () { var off = on('ownerPanelSpellDamageState', receive); query({ search: '', onlyChanged: false }); return off; });
      fx(P, 'wait', [s.pending], function () {
        if (!s.pending) return undefined;
        var timer = later(function () { s.request = ''; s.pending = false; s.message = 'No response. Refresh and try again.'; redraw(); }, 15000);
        return function () { stopLater(timer); };
      });
      var state = s.state, edit = s.edit;
      var selected = state && edit ? (state.rows || []).filter(function (r) { return r.desc === edit.desc; })[0] : undefined;
      var editedDamage = edit && edit.value.trim() ? Number(edit.value) : NaN;
      var save = function (reset) {
        if (!state || !selected || (!reset && !validSpellDamage(editedDamage))) return;
        sendRequest('ownerPanelSpellDamageSave', assign({}, s.filter, { page: state.page, session: state.session,
          expectedRevision: state.revision, desc: selected.desc, reset: reset }, reset ? {} : { value: editedDamage }));
      };
      return h('div', { className: 'op-pane' },
        // The package's line, with the house rule's one word changed: "character" for the word it bans.
        h('p', null, ui('Base damage is calculated before character and dual-casting multipliers and ward absorption. For concentration spells, the value applies per hit.')),
        h('form', { className: 'op-searchbar', onsubmit: function () { query(assign({}, s.filter, { search: s.search })); } },
          h('input', { className: 'op-search', 'aria-label': ui('Find spell'), placeholder: ui('Spell name, Editor ID or Form ID'),
            maxlength: 100, disabled: s.pending, value: s.search, oninput: function (e) { s.search = e.target.value; redraw(); } }),
          h('button', { disabled: s.pending, type: 'submit', onclick: function (e) { e.preventDefault(); query(assign({}, s.filter, { search: s.search })); } }, ui('Search')),
          h('button', { disabled: s.pending, type: 'button', onclick: function () { query(s.filter, state && state.page); } }, ui('Refresh')),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.pending,
            onchange: function (e) { query({ search: s.search, onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only'))),
        s.message && h('p', { role: 'status' }, ui(s.message)),
        selected && h('form', { className: 'op-searchbar', onsubmit: function () { save(false); } },
          h('label', null, ui('Base damage'), ' ', h('input', { className: 'op-search', type: 'number', min: 0, max: SPELL_DAMAGE_MAX, step: 'any',
            value: edit ? edit.value : '', disabled: s.pending,
            oninput: function (e) { s.edit = { desc: selected.desc, value: e.target.value }; redraw(); } })),
          h('button', { type: 'submit', disabled: s.pending || !validSpellDamage(editedDamage), onclick: function (e) { e.preventDefault(); save(false); } }, ui('Save')),
          h('button', { type: 'button', disabled: s.pending || !selected.overridden, onclick: function () { save(true); } }, ui('Reset to default'))),
        state && [
          (state.rows || []).length ? h('table', { className: 'op-table' },
            h('thead', null, h('tr', null, h('th', null, ui('Spell')), h('th', null, ui('Default')), h('th', null, ui('Base damage')))),
            h('tbody', null, state.rows.map(function (row) {
              return h('tr', { key: row.desc },
                h('td', null, h('button', { className: 'op-linkish', type: 'button', disabled: s.pending,
                  'aria-pressed': String(!!selected && selected.desc === row.desc), title: row.editorId,
                  onclick: function () { s.edit = { desc: row.desc, value: String(row.value) }; redraw(); } }, row.name), ' ', h('small', null, row.desc)),
                h('td', null, String(row.original)), h('td', null, String(row.value)));
            }))) : h('p', null, ui('No spells found.')),
          state.pages > 1 && h('div', { className: 'op-searchbar' },
            h('button', { type: 'button', disabled: s.pending || state.page === 0, onclick: function () { query(s.filter, state.page - 1); } }, ui('Previous')),
            h('span', null, (state.page + 1) + ' / ' + state.pages),
            h('button', { type: 'button', disabled: s.pending || state.page + 1 >= state.pages, onclick: function () { query(s.filter, state.page + 1); } }, ui('Next')))
        ]);
    }
    return { panel: P, render: render };
  }

  // ------------------------------------------------------------ EquipmentBalancePanel.tsx --
  function EquipmentBalancePanel() {
    var P = newPanel();
    var s = { filter: { search: '', kind: '', plugin: '', onlyChanged: false, page: 0 }, state: null, selected: null, value: '',
              message: '', failed: false, loading: false, saving: false, requestId: 0, saveId: null };
    var displayValue = function (base) { return base === null || base === undefined ? ui('Automatic') : String(base); };
    function query() {
      s.loading = true;
      send('ownerPanelEquipmentQuery', assign({}, s.filter, { requestId: ++s.requestId }));
      redraw();
    }
    function receive(page) {
      if (!page || page.requestId !== s.requestId) return;
      s.loading = false;
      if (!page.ok) { s.failed = true; s.message = page.message || ui('Could not load items.'); redraw(); return; }
      s.state = page;
      var want = s.selected && s.selected.desc;
      var next = (page.rows || []).filter(function (r) { return r.desc === want; })[0] || (page.rows || [])[0] || null;
      s.selected = next; s.value = !next || next.value === null || next.value === undefined ? '' : String(next.value);
      redraw();
    }
    function result(response) {
      if (!response || response.requestId !== s.saveId) return;
      s.saving = false; s.saveId = null;
      s.failed = !response.ok; s.message = response.message || '';
      if (!response.ok) query(); else redraw();
    }
    function setFilter(next) { s.filter = next; redraw(); }
    function changeFilter(patch) { s.selected = null; setFilter(assign({}, s.filter, patch, { page: 0 })); }
    function choose(row) { s.selected = row; s.value = row.value === null || row.value === undefined ? '' : String(row.value); s.message = ''; redraw(); }
    function save(reset) {
      var state = s.state, selected = s.selected;
      if (!state || !selected || s.saving || s.loading) return;
      var numeric = s.value.trim() === '' ? NaN : Number(s.value);
      if (!reset && !validEquipmentValue(selected.kind, numeric)) {
        s.failed = true; s.message = ui('Enter an integer from 0 to {0}.', { 0: EQUIPMENT_VALUE_MAX[selected.kind] }); redraw(); return;
      }
      s.saving = true; s.message = '';
      s.saveId = ++s.requestId;
      send('ownerPanelEquipmentSave', { filter: s.filter, requestId: s.saveId, session: state.session, expectedRevision: state.revision,
        desc: selected.desc, kind: selected.kind, value: numeric, reset: reset });
      redraw();
    }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelEquipmentState', receive), b = on('ownerPanelEquipmentResult', result);
        return function () { a(); b(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      var state = s.state, selected = s.selected;
      var pages = Math.max(1, Math.ceil(((state && state.total) || 0) / 40));
      var types = { WEAP: ui('Weapon'), AMMO: ui('Ammunition') };
      return h('div', { className: 'equipment-balance' },
        h('div', { className: 'eb-filters' },
          h('input', { 'aria-label': ui('Search items'), placeholder: ui('Search name, EditorID or FormID'), value: s.filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          PanelSelect('eb-kind', { ariaLabel: ui('Item type'), placeholder: ui('All item types'), value: s.filter.kind, disabled: s.saving,
            options: ['', 'WEAP', 'AMMO'], labels: { '': ui('All item types'), WEAP: ui('Weapons'), AMMO: ui('Arrows and bolts') },
            onChange: function (kind) { changeFilter({ kind: kind }); } }),
          PanelSelect('eb-plugin', { ariaLabel: ui('Source mod'), placeholder: ui('All mods'), value: s.filter.plugin, disabled: s.saving,
            options: [''].concat((state && state.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          h('label', null, h('input', { type: 'checkbox', checked: s.filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified only')),
          h('button', { disabled: s.saving || s.loading, onclick: query }, ui('Refresh'))),
        s.message && h('div', { className: s.failed ? 'eb-error' : 'eb-success', role: s.failed ? 'alert' : 'status' }, s.message),
        h('div', { className: 'eb-layout' },
          h('div', { className: 'eb-list', 'aria-busy': String(s.loading) },
            h('div', { className: 'eb-list-header' }, s.loading ? ui('Loading…') : ui('{0} items', { 0: (state && state.total) || 0 })),
            state && (state.rows || []).map(function (row) {
              var id = equipmentIdentity(row.desc);
              return h('button', { key: row.desc, disabled: s.saving || s.loading, className: selected && selected.desc === row.desc ? 'selected' : '',
                onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, types[row.kind] + ' · ' + (id ? id.plugin : '')),
                h('span', null, row.overridden ? displayValue(row.original) + ' → ' + displayValue(row.value) : displayValue(row.original)));
            }),
            state && !(state.rows || []).length && !s.loading && h('p', null, ui('No items match this filter.')),
            h('div', { className: 'eb-pages' },
              h('button', { disabled: s.saving || s.loading || !state || state.page <= 0,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page - 1 })); } }, ui('Previous')),
              h('span', null, (((state && state.page) || 0) + 1) + ' / ' + pages),
              h('button', { disabled: s.saving || s.loading || !state || state.page + 1 >= pages,
                onclick: function () { setFilter(assign({}, s.filter, { page: state.page + 1 })); } }, ui('Next')))),
          selected && h('div', { className: 'eb-editor' },
            h('h3', null, selected.name), h('code', null, selected.desc),
            h('dl', null, h('dt', null, ui('Mod base value')), h('dd', null, displayValue(selected.original)),
              h('dt', null, ui('Current server base value')), h('dd', null, displayValue(selected.value))),
            h('label', { 'for': 'equipment-base-value' }, ui('New base damage')),
            h('input', { id: 'equipment-base-value', type: 'number', min: '0', max: EQUIPMENT_VALUE_MAX[selected.kind], step: '1',
              value: s.value, disabled: s.saving || s.loading, oninput: function (e) { s.value = e.target.value; redraw(); } }),
            h('div', { className: 'eb-actions' },
              h('button', { disabled: s.saving || s.loading, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              h('button', { disabled: s.saving || s.loading || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            selected.kind === 'AMMO' && h('p', null, ui('The shot\'s damage changes by the difference from the arrow\'s original base damage.')),
            // The package's line, with the house rule's one word changed: "character" for the word it bans.
            selected.kind !== 'AMMO' && h('p', null, ui('Applies to all copies of the item. Perks, spells and combat multipliers are calculated separately, so inventory values vary by character. Staff spell damage is excluded.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')))));
    }
    return { panel: P, render: render };
  }

  // ------------------------------------------------------------ CraftingEditorPanel.tsx --
  var PROFESSION_NAMES_CRAFT = { cooking: 'Cook', blacksmith: 'Armorsmith / Blacksmith', tailor: 'Tailor', alchemist: 'Alchemist', other: 'Other' };
  var numberValue = function (raw) { return String(raw).trim() === '' ? NaN : Number(raw); };
  var inputValue = function (v) { return isFinite(v) && v !== null ? v : ''; };
  function CraftingEditorPanel() {
    var P = newPanel();
    var professions = {};
    Object.keys(PROFESSION_NAMES_CRAFT).forEach(function (k) { professions[k] = ui(PROFESSION_NAMES_CRAFT[k]); });
    var s = { filter: { kind: 'recipe', search: '', profession: '', plugin: '', onlyChanged: false, onlyAmmo: false, page: 0, includeOriginalRecipes: true },
              page: null, selected: null, draft: null, draftPerk: '', loading: false, saving: false, message: '', failed: false,
              picker: null, choiceSearch: '', choices: [], choiceLoading: false, labels: {} };
    var sequence = 0, prefix = 'craft-' + Date.now() + '-' + Math.random();
    var rowRequest = '', saveRequest = '', choiceRequest = '';
    var nextId = function () { return prefix + ':' + (++sequence); };
    function query() {
      s.loading = true; rowRequest = nextId();
      send('ownerPanelCraftingQuery', assign({}, s.filter, { requestId: rowRequest }));
      redraw();
    }
    function selectRow(row) {
      s.selected = row; s.draft = row ? copy(row.value) : null;
      s.draftPerk = row && row.originalRecipe && row.originalRecipe.perk !== undefined && row.originalRecipe.perk !== null ? row.originalRecipe.perk : '';
    }
    function choose(row) { selectRow(row); s.picker = null; s.message = ''; redraw(); }
    function onState(response) {
      if (!response || response.requestId !== rowRequest) return;
      s.loading = false;
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load recipes.'); redraw(); return; }
      s.page = response; s.labels = assign({}, s.labels, response.refs || {});
      var key = s.selected ? s.selected.kind + ':' + s.selected.desc : '';
      var rows = response.rows || [];
      selectRow(rows.filter(function (r) { return r.kind + ':' + r.desc === key; })[0] || rows[0] || null);
      redraw();
    }
    function onResult(response) {
      if (!response || response.requestId !== saveRequest) return;
      // Failed saves preserve the draft; refreshing is an explicit action.
      saveRequest = ''; s.saving = false; s.failed = !response.ok; s.message = response.message || '';
      redraw();
    }
    function onChoices(response) {
      if (!response || response.requestId !== choiceRequest) return;
      s.choiceLoading = false; s.choices = response.ok ? (response.rows || []) : [];
      if (!response.ok) { s.failed = true; s.message = response.message || ui('Could not load items.'); }
      redraw();
    }
    function changeFilter(patch) {
      selectRow(null); s.picker = null; s.loading = true;
      rowRequest = ''; // Old responses cannot populate a different tab during debounce.
      s.filter = assign({}, s.filter, patch, { page: 0 });
      redraw();
    }
    function changePage(number) {
      selectRow(null); s.picker = null; s.loading = true; rowRequest = '';
      s.filter = assign({}, s.filter, { page: number });
      redraw();
    }
    function showPicker(value) { s.picker = value; s.choiceSearch = ''; redraw(); }
    function render() {
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelCraftingState', onState), b = on('ownerPanelCraftingResult', onResult), c = on('ownerPanelCraftingChoices', onChoices);
        return function () { a(); b(); c(); };
      });
      fx(P, 'filter', [s.filter], function () { var timer = later(query, 250); return function () { stopLater(timer); }; });
      fx(P, 'picker', [s.picker, s.choiceSearch], function () {
        if (!s.picker) return undefined;
        var picker = s.picker, search = s.choiceSearch;
        choiceRequest = '';
        s.choiceLoading = true; s.choices = [];
        redraw();
        var timer = later(function () {
          choiceRequest = nextId();
          send('ownerPanelCraftingQuery', { target: 'choices', choiceKind: picker.kind, search: search, requestId: choiceRequest });
        }, 250);
        return function () { stopLater(timer); };
      });
      fx(P, 'wait', [s.loading, s.saving, s.choiceLoading], function () {
        if (!s.loading && !s.saving && !s.choiceLoading) return undefined;
        var timer = later(function () {
          s.loading = false; s.saving = false; s.choiceLoading = false; s.failed = true;
          s.message = ui('No server response. Refresh to check the current state.'); redraw();
        }, 15000);
        return function () { stopLater(timer); };
      });
      var page = s.page, selected = s.selected, draft = s.draft, filter = s.filter;
      var recipe = selected && selected.kind === 'recipe' ? draft : null;
      var originalRecipe = selected ? selected.originalRecipe : undefined;
      var missingReplacementPerk = !!recipe && recipe.replaceNativeConditions === true && !(recipe.gates && recipe.gates.length);
      var materials = recipe;
      var patchRecipe = function (patch) { s.draft = assign({}, recipe, patch); redraw(); };
      var patchMaterials = function (inputs) { s.draft = assign({}, materials, { inputs: inputs }); redraw(); };
      var pick = function (choice) {
        var picker = s.picker;
        if (!picker) return;
        var l = assign({}, s.labels); l[choice.desc] = choice.name; s.labels = l;
        if (picker.kind === 'station' && recipe) s.draft = assign({}, recipe, { station: choice.desc });
        else if (picker.output && recipe) s.draft = assign({}, recipe, { output: choice.desc });
        else if (materials && picker.index !== undefined) {
          s.draft = assign({}, materials, { inputs: materials.inputs.map(function (input, i) { return i === picker.index ? assign({}, input, { desc: choice.desc }) : input; }) });
        } else if (materials) s.draft = assign({}, materials, { inputs: materials.inputs.concat([{ desc: choice.desc, count: 1 }]) });
        s.picker = null; choiceRequest = '';
        s.choiceLoading = false;
        redraw();
      };
      var save = function (reset) {
        if (!selected || !page || s.saving || s.loading) return;
        if (originalRecipe && (reset || !page.originalRecipes)) return;
        if (!reset && (!validCraftingValue(selected.kind, draft) || (originalRecipe && recipe && recipe.count > 1000))) {
          s.failed = true; s.message = ui('Check the recipe. Use positive whole numbers for ingredient quantities and output counts.'); redraw(); return;
        }
        s.saving = true; s.message = ''; saveRequest = nextId(); rowRequest = saveRequest;
        var payload = { session: page.session, expectedRevision: page.revision, requestId: saveRequest,
          kind: selected.kind, desc: selected.desc, value: draft, reset: reset, filter: s.filter };
        if (originalRecipe && page.originalRecipes) {
          payload.originalRecipe = { id: originalRecipe.id, perk: s.draftPerk, session: page.originalRecipes.session, expectedRevision: page.originalRecipes.revision };
        }
        send('ownerPanelCraftingSave', payload);
        redraw();
      };
      var gateLabels = {};
      ((page && page.globals) || []).forEach(function (g) { gateLabels[g.desc] = g.name; });
      var perkLabels = {};
      ((originalRecipe && originalRecipe.perks) || []).forEach(function (p) { perkLabels[p.id] = p.name; });
      var name = function (desc) { return s.labels[desc] || gateLabels[desc] || desc; };
      var describe = function (kind, value, perk) {
        var v = value;
        var conditions = perk ? perkLabels[perk] || perk : v.gates === null ? ui('Mod conditions preserved')
          : (v.gates || []).length ? v.gates.map(name).join(' + ') : v.replaceNativeConditions ? ui('Choose perk') : ui('No perk requirement');
        return ui('{0} · {1} → {2} ×{3} · {4} · {5}', { 0: v.enabled ? ui('On') : ui('Off'),
          1: v.inputs.map(function (i) { return name(i.desc) + ' ×' + i.count; }).join(' + '), 2: name(v.output), 3: v.count, 4: name(v.station), 5: conditions });
      };
      var disabled = s.loading || s.saving;
      var total = (page && page.total) || 0;
      var history = !originalRecipe && selected && page ? (page.history || []).filter(function (item) { return item.desc === selected.desc && item.kind === selected.kind; }) : [];
      return h('div', { className: 'crafting-editor' },
        h('p', null, ui('Edit crafting recipes for the entire server.')),
        h('div', { className: 'ce-tabs', role: 'tablist', 'aria-label': ui('Editing section') },
          [['recipe', ui('Recipes')]].map(function (pair) {
            return h('button', { key: pair[0], role: 'tab', 'aria-selected': String(filter.kind === pair[0]), disabled: s.saving,
              onclick: function () { changeFilter({ kind: pair[0], profession: '', onlyAmmo: false }); } }, ui(pair[1]));
          })),
        h('div', { className: 'ce-filters' },
          h('input', { 'aria-label': ui('Search recipes'), placeholder: ui('Search name or record name'), value: filter.search, disabled: s.saving,
            oninput: function (e) { changeFilter({ search: e.target.value }); } }),
          filter.kind === 'recipe' && PanelSelect('ce-profession', { ariaLabel: ui('Profession'), placeholder: ui('All professions'), value: filter.profession,
            disabled: s.saving, options: [''].concat(Object.keys(professions)), labels: assign({ '': ui('All professions') }, professions),
            onChange: function (profession) { changeFilter({ profession: profession }); } }),
          PanelSelect('ce-plugin', { ariaLabel: ui('Recipe source mod'), placeholder: ui('All mods'), value: filter.plugin, disabled: s.saving,
            options: [''].concat((page && page.plugins) || []), labels: { '': ui('All mods') }, onChange: function (plugin) { changeFilter({ plugin: plugin }); } }),
          filter.kind === 'recipe' && h('label', null, h('input', { type: 'checkbox', checked: filter.onlyAmmo, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyAmmo: !!e.target.checked }); } }), ' ', ui('Arrows and bolts')),
          h('label', null, h('input', { type: 'checkbox', checked: filter.onlyChanged, disabled: s.saving,
            onchange: function (e) { changeFilter({ onlyChanged: !!e.target.checked }); } }), ' ', ui('Modified')),
          h('button', { disabled: disabled, onclick: query }, ui('Refresh'))),
        s.message && h('div', { role: s.failed ? 'alert' : 'status', className: s.failed ? 'ce-error' : 'ce-success' }, s.message),
        h('div', { className: 'ce-layout' },
          h('div', { className: 'ce-list', 'aria-busy': String(s.loading) },
            h('p', null, s.loading ? ui('Loading…') : ui('{0} records', { 0: total })),
            page && (page.rows || []).map(function (row) {
              return h('button', { key: row.kind + ':' + row.desc, className: selected && selected.desc === row.desc && selected.kind === row.kind ? 'selected' : '',
                disabled: disabled, onclick: function () { choose(row); } },
                h('strong', null, row.name), h('small', null, row.profession ? professions[row.profession] : ui('Recipe'), row.overridden ? ui(' · Edited') : ''));
            }),
            page && !(page.rows || []).length && !s.loading && h('p', null, ui('No records match this filter.')),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || !page || page.page === 0, onclick: function () { changePage(page.page - 1); } }, ui('Previous')),
              h('span', null, (((page && page.page) || 0) + 1) + ' / ' + Math.max(1, Math.ceil(total / CRAFTING_PAGE))),
              h('button', { disabled: disabled || !page || (page.page + 1) * CRAFTING_PAGE >= page.total, onclick: function () { changePage(page.page + 1); } }, ui('Next')))),
          selected && draft && h('div', { className: 'ce-editor' }, h('h3', null, selected.name), h('small', null, selected.editorId),
            h('fieldset', { disabled: disabled },
              recipe && h('label', null, h('input', { type: 'checkbox', checked: recipe.enabled, onchange: function (e) { patchRecipe({ enabled: !!e.target.checked }); } }),
                ' ', ui('Recipe enabled')),
              materials && [
                h('h4', null, ui('Materials')),
                materials.inputs.map(function (input, i) {
                  return h('div', { className: 'ce-ingredient', key: i },
                    h('button', { 'aria-label': ui('Material {0}', { 0: i + 1 }), onclick: function () { showPicker({ kind: 'item', index: i }); } }, name(input.desc)),
                    h('input', { 'aria-label': ui('Material {0} count', { 0: i + 1 }), type: 'number', min: '1', max: '100000', value: inputValue(input.count),
                      oninput: function (e) { patchMaterials(materials.inputs.map(function (item, index) { return index === i ? assign({}, item, { count: numberValue(e.target.value) }) : item; })); } }),
                    h('button', { 'aria-label': ui('Remove material {0}', { 0: i + 1 }), disabled: materials.inputs.length <= 1,
                      onclick: function () { patchMaterials(materials.inputs.filter(function (_, index) { return index !== i; })); } }, ui('Delete')));
                }),
                h('button', { disabled: materials.inputs.length >= 32, onclick: function () { showPicker({ kind: 'item' }); } }, ui('Add material'))
              ],
              recipe && [
                h('h4', null, ui('Crafting result')),
                h('div', { className: 'ce-ingredient' }, originalRecipe ? h('span', null, name(recipe.output))
                  : h('button', { onclick: function () { showPicker({ kind: 'item', output: true }); } }, name(recipe.output)),
                  h('input', { 'aria-label': ui('Output count'), type: 'number', min: '1', max: originalRecipe ? 1000 : 65535, value: inputValue(recipe.count),
                    oninput: function (e) { patchRecipe({ count: numberValue(e.target.value) }); } })),
                h('h4', null, ui('Crafting station')), h('button', { onclick: function () { showPicker({ kind: 'station' }); } }, name(recipe.station)),
                h('h4', null, ui('Required profession perks')),
                originalRecipe ? PanelSelect('ce-perk', { ariaLabel: ui('Required perk'), placeholder: ui('Choose perk'), value: s.draftPerk, disabled: disabled,
                  options: Object.keys(perkLabels), labels: perkLabels, onChange: function (v) { s.draftPerk = v; redraw(); } })
                : [
                  selected.canReplaceNativeConditions && (!selected.gateEditable || recipe.replaceNativeConditions) && h('label', null,
                    h('input', { type: 'checkbox', checked: recipe.replaceNativeConditions === true, onchange: function (e) {
                      patchRecipe(e.target.checked ? { replaceNativeConditions: true, gates: [] }
                        : { replaceNativeConditions: undefined, gates: selected.original.gates });
                    } }), ' ', ui('Replace original conditions')),
                  recipe.replaceNativeConditions && h('p', null, ui('Selected perks replace the mod conditions. Choose at least one perk.')),
                  !selected.gateEditable && !recipe.replaceNativeConditions ? h('p', null, ui('This recipe\'s complex mod conditions are preserved.')) : [
                    (recipe.gates || []).map(function (desc, index) {
                      return h('div', { className: 'ce-ingredient', key: index },
                        PanelSelect('ce-gate-' + index, { ariaLabel: ui('Required perk {0}', { 0: index + 1 }), placeholder: ui('Choose perk'), value: desc, disabled: disabled,
                          options: ((page && page.globals) || []).map(function (g) { return g.desc; }), labels: gateLabels,
                          onChange: function (next) { patchRecipe({ gates: (recipe.gates || []).map(function (gate, i) { return i === index ? next : gate; }) }); } }),
                        h('button', { onclick: function () { patchRecipe({ gates: recipe.gates.filter(function (_, i) { return index !== i; }) }); } }, ui('Remove')));
                    }),
                    h('button', { disabled: ((recipe.gates && recipe.gates.length) || 0) >= 16 || !((page && page.globals) || []).some(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; }),
                      onclick: function () {
                        var free = page.globals.filter(function (g) { return (recipe.gates || []).indexOf(g.desc) < 0; })[0];
                        patchRecipe({ gates: (recipe.gates || []).concat([free.desc]) });
                      } }, ui('Add perk requirement')),
                    !(recipe.gates && recipe.gates.length) && !recipe.replaceNativeConditions && h('p', null, ui('No perk required. Other crafting rules apply.'))
                  ]
                ]
              ],
              s.picker && h('div', { className: 'ce-picker' }, h('h4', null, s.picker.kind === 'station' ? ui('Choose station') : ui('Choose item')),
                h('input', { 'aria-label': ui('Search available items'), placeholder: ui('Name or record name'), value: s.choiceSearch,
                  oninput: function (e) { s.choiceSearch = e.target.value; redraw(); } }),
                h('button', { onclick: function () { s.picker = null; s.choiceLoading = false; choiceRequest = ''; redraw(); } }, ui('Close')),
                h('div', { 'aria-busy': String(s.choiceLoading) }, s.choiceLoading ? ui('Searching…') : s.choices.length ? s.choices.map(function (choice) {
                  return h('button', { key: choice.desc, onclick: function () { pick(choice); } }, choice.name, h('small', null, choice.editorId));
                }) : h('p', null, ui('No matching records found.'))))),
            h('div', { className: 'ce-compare' }, h('h4', null, ui('Change preview')),
              h('p', null, h('b', null, ui('Current:')), ' ', describe(selected.kind, selected.value, originalRecipe && originalRecipe.perk)),
              h('p', null, h('b', null, ui('New:')), ' ', describe(selected.kind, draft, originalRecipe ? s.draftPerk : undefined))),
            h('div', { className: 'ce-actions' },
              h('button', { disabled: disabled || missingReplacementPerk, onclick: function () { save(false); } }, s.saving ? ui('Saving…') : ui('Save and apply')),
              !originalRecipe && h('button', { disabled: disabled || !selected.overridden, onclick: function () { save(true); } }, ui('Restore mod value'))),
            // The package's line, with the house rule's one word changed: "everyone" for the word it bans.
            h('p', null, ui('Changes are sent to everyone. Close and reopen any crafting menu.')),
            selected.changedAt && h('small', null, ui('Last change: '), localTime(selected.changedAt), ' · ', String(selected.changedBy || '')),
            !originalRecipe && h('details', null, h('summary', null, ui('Change history')), history.map(function (item) {
              return h('div', { key: item.revision }, h('p', null, localTime(item.at) + ' · ' + item.by),
                h('button', { disabled: disabled, onclick: function () { s.draft = copy((item.before && item.before.value) || selected.original); redraw(); } },
                  ui('Load values from before this change')));
            })))));
    }
    return { panel: P, render: render };
  }

  // ------------------------------------------------------------ DungeonContentPanel.tsx: useDungeonContent --
  function percentText(chance) {
    var n = Number((chance * 100).toFixed(4));
    try { return n.toLocaleString(ui.language, { maximumFractionDigits: 4 }); } catch (e) { return String(n); }
  }
  /* useDungeonContent(send, themeId): the newest themes and loot the server sent, asked for again when themeId changes. */
  function useDungeonContent(P, name, themeId) {
    var hold = P[name] || (P[name] = { content: null });
    fx(P, 'hook:' + name, [themeId], function () {
      var off = on('ownerPanelDungeonContentState', function (incoming) {
        if (!incoming || !Number.isSafeInteger(incoming.revision)) return;
        if (!(hold.content && hold.content.revision > incoming.revision)) { hold.content = incoming; redraw(); }
      });
      send('ownerPanelDungeonManage', { action: 'contentQuery', themeId: themeId });
      return off;
    });
    return hold.content;
  }

  // ------------------------------------------------------------ DungeonCatalogPanel.tsx --
  var KIND_NAMES = { mine: 'Mine', cave: 'Cave', nordic_ruin: 'Nordic ruin', dwarven_ruin: 'Dwemer ruin',
                     fort: 'Fort', crypt: 'Graveyard / crypt', dungeon: 'Dungeon', unknown: 'Unclassified' };
  var DUNGEON_WARNINGS = {
    unresolved_door: 'Some door links could not be resolved.',
    disconnected_cells: 'Some rooms have no door connection.',
    no_direct_exterior_entrance: 'No direct exterior entrance found.',
    no_actor_anchors: 'No existing actor placements found.',
    no_chest_candidates: 'No reward chest candidate found.',
    unclassified_location: 'Location tags could not confirm the dungeon type.',
    conditional_or_scripted_references: 'Conditional or scripted placements exist.',
    native_geometry_validation_required: 'Validate geometry and NPC safety in the matching game version.',
    navigation_layout_required: 'No navmesh layout generated for this dungeon yet.',
    no_safe_reward_chest: 'No validated reward chest found.',
    legacy_group_requires_navigation: 'Validate the legacy multi-spawn group\'s safe distribution.',
    legacy_reward_conflict: 'Legacy reward pools differed; tier loot does not use them.',
    ambiguous_legacy_mapping: 'The legacy zone matches multiple dungeons.',
    legacy_import: 'Migrated from a manually added legacy zone.',
    no_eligible_monster_pool: 'No suitable monster pool found.',
    geometry_candidates_removed: 'Geometry checks removed unsuitable positions.',
    protected_actor_buffer: 'Enemy positions near protected NPCs were removed.',
    restricted_monsters_removed: 'Forbidden or unsuitable monsters were removed from the pool.'
  };
  var nextDungeonRequestId = 0;
  function DungeonCatalogPanel(canMigrate) {
    var P = newPanel();
    var s = { query: { search: '', kind: '', status: 'detected', page: 0, id: '', tier: '' }, search: '', catalog: null, loading: true,
              requestId: 0, managementPending: false, bulkTier: 1, bulkChestTier: '1', bulkBarrelTier: '1', bulkHealth: 1, bulkDamage: 1,
              settings: null };
    function onState(detail) {
      if (!detail || detail.requestId !== s.requestId) return;
      s.catalog = detail; s.loading = false; redraw();
    }
    function onResult(detail) {
      if (detail && detail.ok === false) s.loading = false;
      if (s.managementPending) { s.managementPending = false; s.query = assign({}, s.query); }
      redraw();
    }
    function onValidation(value) {
      if (!value || !value.dungeonId || !value.progress) return;
      var c = s.catalog;
      if (c && c.detail && c.detail.id === value.dungeonId) s.catalog = assign({}, c, { detail: assign({}, c.detail, { validation: value.progress }) });
      if (value.progress.status === 'complete') s.query = assign({}, s.query);
      redraw();
    }
    function change(patch) { s.query = assign({}, s.query, patch); redraw(); }
    function manage(payload) { s.managementPending = true; s.loading = true; send('ownerPanelDungeonManage', payload); redraw(); }
    function settingsFor(selected) {
      var configuration = selected.configuration;
      if (!s.settings || s.settings.id !== selected.id) s.settings = { id: selected.id, configuration: configuration, draft: assign({}, configuration) };
      else if (s.settings.configuration !== configuration) { s.settings.configuration = configuration; s.settings.draft = assign({}, configuration); }
      return s.settings;
    }
    function render() {
      var content = useDungeonContent(P, 'content', undefined);
      fx(P, 'listen', [], function () {
        var a = on('ownerPanelDungeonState', onState), b = on('ownerPanelResult', onResult), c = on('dungeonValidationProgress', onValidation);
        return function () { a(); b(); c(); };
      });
      fx(P, 'query', [s.query], function () {
        s.loading = true;
        s.requestId = ++nextDungeonRequestId;
        send('ownerPanelDungeonQuery', assign({}, s.query, { requestId: s.requestId }));
        redraw();
      });
      var catalog = s.catalog, query = s.query, loading = s.loading;
      var selected = catalog && catalog.detail && catalog.detail.id === query.id ? catalog.detail : null;
      var pages = catalog ? Math.max(1, Math.ceil(catalog.total / catalog.pageSize)) : 1;
      var lootTierOptions = content ? content.lootTiers.map(function (t) { return String(t.tier); }) : [];
      var tierOptions = [1, 2, 3].map(function (t) { return h('option', { key: t, value: t }, String(t)); });
      return h('div', { className: 'op-pane op-dungeon-pane' },
        canMigrate && h('div', { className: 'op-hint' }, h('button', { disabled: loading, onclick: function () { manage({ action: 'scan' }); } }, ui('Scan server files and merge dungeons')),
          ' ', ui('Scanning runs in the background. Existing settings remain; new layouts are added as disabled drafts.')),
        h('form', { className: 'op-searchbar', onsubmit: function () { change({ search: s.search, page: 0, id: '' }); } },
          h('input', { className: 'op-search', 'aria-label': ui('Search dungeons'), placeholder: ui('Search dungeon name…'), value: s.search,
            oninput: function (e) { s.search = e.target.value; redraw(); } }),
          h('select', { 'aria-label': ui('Dungeon type'), value: query.kind, onchange: function (e) { change({ kind: e.target.value, page: 0, id: '' }); } },
            h('option', { value: '' }, ui('All types')),
            DUNGEON_KINDS.map(function (kind) { return h('option', { key: kind, value: kind }, ui(KIND_NAMES[kind])); })),
          h('select', { 'aria-label': ui('Discovery status'), value: query.status, onchange: function (e) { change({ status: e.target.value, page: 0, id: '' }); } },
            h('option', { value: 'detected' }, ui('Discovered')), h('option', { value: 'review' }, ui('Needs review')), h('option', { value: 'all' }, ui('All'))),
          catalog && catalog.managed && h('select', { 'aria-label': ui('Dungeon tier filter'), value: query.tier, onchange: function (e) { change({ tier: e.target.value, page: 0, id: '' }); } },
            h('option', { value: '' }, ui('All tiers')), [1, 2, 3].map(function (t) { return h('option', { key: t, value: t }, ui('Tier '), String(t)); })),
          h('button', { type: 'submit', onclick: function (e) { e.preventDefault(); change({ search: s.search, page: 0, id: '' }); } }, ui('Search')),
          h('button', { type: 'button', onclick: function () { change({}); } }, ui('Refresh'))),
        loading && h('div', { className: 'op-hint', role: 'status' }, ui('Loading catalog…')),
        catalog && !catalog.available && h('div', { className: 'op-empty' }, ui('The dungeon catalog has not been created yet.')),
        catalog && catalog.available && [
          h('div', { className: 'op-hint' }, String(catalog.detected), ' ', ui('dungeons discovered · '), String(catalog.review), ' ', ui('groups to review · '),
            String(catalog.pluginCount), ' ', ui('plugins scanned.'), ' ', ui('Discovery does not confirm safe in-game placement.')),
          !catalog.matchesLoadOrder && h('div', { className: 'op-result bad', role: 'alert' }, ui('Catalog sources are unverified or differ from server load order. Rescan current game files.')),
          catalog.runtimeError && h('div', { role: 'alert', className: 'op-result bad' }, catalog.runtimeError),
          catalog.managed && h('div', { className: 'op-dungeon-bulk' },
            h('label', null, ui('Tier '), h('select', { value: s.bulkTier, onchange: function (e) { s.bulkTier = Number(e.target.value); redraw(); } }, tierOptions)),
            h('button', { disabled: loading || !catalog.total, onclick: function () { manage({ action: 'bulk', filter: query, patch: { tier: s.bulkTier } }); } }, ui('Apply tier to all filtered dungeons')),
            h('div', null, ui('Bulk chest loot tier '), PanelSelect('dc-bulk-chest', { ariaLabel: ui('Bulk chest loot tier'), placeholder: ui('Choose tier'), value: s.bulkChestTier,
              options: lootTierOptions, onChange: function (v) { s.bulkChestTier = v; redraw(); } })),
            h('div', null, ui('Bulk barrel loot tier '), PanelSelect('dc-bulk-barrel', { ariaLabel: ui('Bulk barrel loot tier'), placeholder: ui('Choose tier'), value: s.bulkBarrelTier,
              options: lootTierOptions, onChange: function (v) { s.bulkBarrelTier = v; redraw(); } })),
            h('button', { disabled: loading || !catalog.total || !content, onclick: function () {
              manage({ action: 'bulk', filter: query, patch: { chestLootTier: Number(s.bulkChestTier), barrelLootTier: Number(s.bulkBarrelTier) } });
            } }, ui('Apply loot tier to filtered dungeons')),
            h('label', null, ui('Bulk health multiplier '), h('input', { type: 'number', min: '0.1', max: '20', step: '0.1', value: s.bulkHealth,
              oninput: function (e) { s.bulkHealth = Number(e.target.value); redraw(); } })),
            h('label', null, ui('Bulk damage multiplier '), h('input', { type: 'number', min: '0.1', max: '20', step: '0.1', value: s.bulkDamage,
              oninput: function (e) { s.bulkDamage = Number(e.target.value); redraw(); } })),
            h('button', { disabled: loading || !catalog.total, onclick: function () {
              manage({ action: 'bulk', filter: query, patch: { healthMultiplier: s.bulkHealth, damageMultiplier: s.bulkDamage } });
            } }, ui('Apply health and damage to filtered dungeons')),
            h('button', { disabled: loading || !catalog.total, onclick: function () { manage({ action: 'bulk', filter: assign({}, query, { verifiedOnly: true }), patch: { enabled: true } }); } },
              ui('Enable validated filtered dungeons')),
            h('button', { disabled: loading || !catalog.total, onclick: function () { manage({ action: 'bulk', filter: query, patch: { enabled: false } }); } }, ui('Disable filtered dungeons')),
            h('div', { className: 'op-hint' }, ui('Tier and power multipliers are separate. Changing tier does not automatically raise health or damage.'))),
          h('div', { className: 'op-split op-dungeon-body', 'aria-busy': String(loading) },
            h('div', { className: 'op-list' },
              (catalog.rows || []).map(function (row) {
                return h('button', { key: row.id, className: 'op-list-item ' + (query.id === row.id ? 'active' : ''), onclick: function () { change({ id: row.id }); } },
                  h('span', null, row.name, h('small', { className: 'op-dungeon-meta' }, ui(KIND_NAMES[row.kind]), ' · ', String(row.cellCount), ' ', ui('sections · '),
                    String(row.chestCount), ' ', ui('chest candidates'),
                    row.tier && ui(' · Tier {0} · {1}', { 0: row.tier, 1: row.enabled ? ui('Enabled') : row.verified ? ui('Validated') : ui('Draft') }))));
              }),
              !(catalog.rows || []).length && h('div', { className: 'op-empty' }, ui('No records match the filter.'))),
            h('div', { className: 'op-form' },
              !selected && h('div', { className: 'op-empty' }, ui('Choose a dungeon to view details.')),
              selected && dungeonDetail(selected, content, loading, manage, settingsFor, canMigrate))),
          h('div', { className: 'op-dungeon-pagination' },
            h('button', { disabled: loading || catalog.page === 0, onclick: function () { change({ page: catalog.page - 1, id: '' }); } }, ui('Previous')),
            h('span', null, (catalog.page + 1) + ' / ' + pages + ' · ' + catalog.total + ' ', ui('results')),
            h('button', { disabled: loading || catalog.page + 1 >= pages, onclick: function () { change({ page: catalog.page + 1, id: '' }); } }, ui('Next')))
        ]);
    }
    return { panel: P, render: render };
  }
  function dungeonDetail(selected, content, loading, manage, settingsFor, canMigrate) {
    var cfg = selected.configuration;
    var v = selected.validation, pr = selected.progress;
    var themeNames = { dwemer: ui('Dwemer machines'), undead: ui('Undead'), cave: ui('Cave creatures') };
    var recovery = { sources: ui('Back up old cycle and unlock sources'), layout: ui('Back up old cycle and unlock layout'), pool: ui('Back up old cycle and unlock pool') };
    return [
      h('h4', { className: 'op-col-title' }, selected.name),
      cfg && h('button', { disabled: loading, onclick: function () { manage({ action: 'teleport', id: selected.id }); } }, ui('Teleport there')),
      h('div', { className: 'op-hint' }, ui(KIND_NAMES[selected.kind]), ' · ', String(selected.cellCount), ' ', ui('sections · '), String(selected.actorCount), ' ',
        ui('actor positions · '), String(selected.chestCount), ' ', ui('chest candidates')),
      h('div', { className: 'op-hint' }, String(selected.entranceCount), ' ', ui('exterior links · '), String(selected.conditionalActorCount), ' ', ui('conditional or scripted actors.')),
      !cfg && h('div', { className: 'op-hint' }, ui('This record is not yet migrated to the unified dungeon system.')),
      h('div', { className: 'op-hint' }, ui('Default theme: '), themeNames[dungeonTheme(selected.kind)],
        ui('. Bandits, human NPCs and Dragon Priests cannot auto-spawn; Dwemer machines are restricted to dwarven ruins.')),
      cfg && DungeonSettings(settingsFor(selected), content, selected.kind, selected.actorCount, function (patch) { manage({ action: 'save', id: selected.id, patch: patch }); }),
      cfg && cfg.sourceChanged && h('div', { role: 'alert', className: 'op-result bad' },
        ui('Source files changed. Monster count is the saved plan; old validation is invalid. Disable, rescan, validate in game, then re-enable. Recover a broken legacy cycle below first.')),
      cfg && !cfg.enabled && h('div', { className: 'op-dungeon-validation' },
        h('button', { disabled: loading || (v && v.status === 'checking'), onclick: function () { manage({ action: 'validate', id: selected.id, expectedRevision: cfg.revision }); } },
          ui('Validate dungeon layout in game')),
        v && v.status === 'checking' && h('button', { onclick: function () { manage({ action: 'cancelValidation' }); } }, ui('Stop validation')),
        h('div', { className: 'op-hint' }, ui('Start validation and walk through the dungeon. Loaded areas check floors, ceilings, chests and NPCs automatically. No point placement needed. New monsters and active HUD stay off. After finishing, exit, enable and save.'))),
      v && h('div', { className: 'op-hint', role: 'status' }, ui('Validation: '), v.checked + '/' + v.total, ' ', ui('· Accepted: '), String(v.accepted), ' ',
        ui('· Rejected: '), String(v.rejected),
        h('div', null, v.message), (v.remainingCells || []).length > 0 && h('div', null, ui('Pending sections: '), v.remainingCells.join(', '))),
      cfg && cfg.verified && h('div', { className: 'op-hint' }, ui('Enemies to adopt: '), String(cfg.replacementActorCount || 0), ' ', ui('· Protected NPCs: '), String(cfg.protectedActorCount || 0)),
      pr && h('div', { className: 'op-hint' }, ui('Status: '), String(pr.status), ' ', ui('· Progress: '), pr.defeated + '/' + pr.total,
        pr.cooldownEndsAt > 0 && h('span', null, ' ', ui('· Reopens at: '), (function () { try { return new Date(pr.cooldownEndsAt).toLocaleTimeString(ui.language); } catch (e) { return String(pr.cooldownEndsAt); } })(),
          ' ', ui('(the area must empty after the timer expires)')),
        pr.error && h('span', { role: 'alert' }, ' · ', pr.error)),
      canMigrate && cfg && pr && pr.status === 'faulted' && pr.recoveryReason && h('div', { className: 'op-dungeon-validation' },
        h('div', { className: 'op-hint' }, ui('When empty, back up and close the old cycle. This resets progress without rewards; then refresh sources or pools and validate again.')),
        pr.recoveryReason === 'layout' && h('div', { className: 'op-hint' }, ui('The old cycle\'s layout validation is invalid. A Validated settings badge does not renew it. After recovery, start in-game validation with the same settings.')),
        h('button', { disabled: loading, onclick: function () { manage({ action: 'unlockPool', id: selected.id, expectedRevision: cfg.revision, acknowledgeProgressReset: true }); } },
          recovery[pr.recoveryReason])),
      (selected.warnings || []).length > 0 && h('ul', null, selected.warnings.map(function (w) { return h('li', { key: w }, DUNGEON_WARNINGS[w] ? ui(DUNGEON_WARNINGS[w]) : w); })),
      h('h4', { className: 'op-col-title' }, ui('Linked sections')),
      h('table', { className: 'op-table' }, h('tbody', null, (selected.cells || []).map(function (cell) {
        return h('tr', { key: cell.id }, h('td', null, cell.name), h('td', { className: 'op-mono' }, cell.id));
      }))),
      selected.cellsTruncated && h('div', { className: 'op-hint' }, ui('Showing the first 100 rooms.'))
    ];
  }
  function DungeonSettings(hold, content, kind, candidateCount, onSave) {
    var configuration = hold.configuration, draft = hold.draft;
    var number = function (key, value) { var d = assign({}, hold.draft); d[key] = Number(value); hold.draft = d; redraw(); };
    var tierOptions = content ? content.lootTiers.map(function (t) { return String(t.tier); }) : [];
    var tierOf = function (n) { return content ? content.lootTiers.filter(function (t) { return t.tier === n; })[0] : undefined; };
    var chestTier = draft.chestLootTier !== undefined && draft.chestLootTier !== null ? draft.chestLootTier : 1;
    var barrelTier = draft.barrelLootTier !== undefined && draft.barrelLootTier !== null ? draft.barrelLootTier : 1;
    var chestLoot = tierOf(chestTier) && tierOf(chestTier).chest;
    var barrelLoot = tierOf(barrelTier) && tierOf(barrelTier).barrel;
    var cdMin = draft.cooldownMinSeconds !== undefined && draft.cooldownMinSeconds !== null ? draft.cooldownMinSeconds : 300;
    var cdMax = draft.cooldownMaxSeconds !== undefined && draft.cooldownMaxSeconds !== null ? draft.cooldownMaxSeconds : 900;
    var themeLabels = {};
    if (content) content.themes.forEach(function (t) { themeLabels[t.id] = t.name; });
    var submit = function () {
      onSave({ expectedRevision: draft.revision, themeId: draft.themeId, tier: draft.tier, enabled: draft.enabled,
        healthMultiplier: draft.healthMultiplier, damageMultiplier: draft.damageMultiplier, maxAlive: draft.maxAlive,
        cooldownMinSeconds: cdMin, cooldownMaxSeconds: cdMax, chestLootTier: chestTier, barrelLootTier: barrelTier });
    };
    var enemies = configuration.enemyCount !== undefined && configuration.enemyCount !== null ? configuration.enemyCount : candidateCount;
    return h('form', { className: 'op-fields-grid', key: 'settings-' + hold.id, onsubmit: submit },
      h('div', { className: 'op-hint op-field-wide' }, ui('Total enemies: '), h('strong', null, String(enemies)),
        configuration.requiredEnemyCount !== undefined && configuration.requiredEnemyCount !== configuration.enemyCount && ui(' · Required for reward: {0}', { 0: configuration.requiredEnemyCount }),
        ' · ', configuration.verified ? ui('Validated placement count; each position spawns once per cycle.') : ui('This count may fall after layout validation.')),
      h('div', { className: 'op-field-wide' }, ui('Dungeon theme '), PanelSelect('ds-theme', { ariaLabel: ui('Dungeon theme'), disabled: configuration.enabled || !content,
        value: draft.themeId || '', placeholder: ui('Choose theme'),
        options: content ? content.themes.filter(function (t) { return !t.dwarvenOnly || kind === 'dwarven_ruin'; }).map(function (t) { return t.id; }) : [],
        labels: themeLabels, onChange: function (themeId) { hold.draft = assign({}, hold.draft, { themeId: themeId }); redraw(); } })),
      h('div', { className: 'op-hint op-field-wide' }, ui('Edit monsters in Dungeon Themes / Loot. Changing theme revalidates placement; disable the dungeon and wait for the current cycle first.')),
      h('label', null, ui('Tier '), h('select', { value: draft.tier, onchange: function (e) { number('tier', e.target.value); } },
        [1, 2, 3].map(function (t) { return h('option', { key: t, value: t }, String(t)); }))),
      h('label', null, ui('Health multiplier '), h('input', { type: 'number', min: '0.1', max: '20', step: '0.1', value: draft.healthMultiplier, oninput: function (e) { number('healthMultiplier', e.target.value); } })),
      h('label', null, ui('Damage multiplier '), h('input', { type: 'number', min: '0.1', max: '20', step: '0.1', value: draft.damageMultiplier, oninput: function (e) { number('damageMultiplier', e.target.value); } })),
      h('label', null, ui('Alive at once '), h('input', { type: 'number', min: '2', max: '24', value: draft.maxAlive, oninput: function (e) { number('maxAlive', e.target.value); } })),
      h('label', null, ui('Minimum cooldown (seconds) '), h('input', { type: 'number', min: '0', max: cdMax, step: '1', value: cdMin, oninput: function (e) { number('cooldownMinSeconds', e.target.value); } })),
      h('label', null, ui('Maximum cooldown (seconds) '), h('input', { type: 'number', min: cdMin, max: '86400', step: '1', value: cdMax, oninput: function (e) { number('cooldownMaxSeconds', e.target.value); } })),
      // The package's line, with the house rule's one word changed: "everyone leaves" for the word it bans.
      h('div', { className: 'op-hint op-field-wide' }, ui('After clearing, the dungeon waits '), cdMin + '–' + cdMax, ' ',
        ui('seconds. Set both values equal for a fixed delay. After the timer, a new cycle starts when everyone leaves; changes apply to the next cycle.')),
      h('div', null, ui('Chest loot tier '), PanelSelect('ds-chest', { ariaLabel: ui('Chest loot tier'), value: String(chestTier), placeholder: ui('Choose tier'), options: tierOptions,
        onChange: function (v) { number('chestLootTier', v); } })),
      h('div', null, ui('Barrel loot tier '), PanelSelect('ds-barrel', { ariaLabel: ui('Barrel loot tier'), value: String(barrelTier), placeholder: ui('Choose tier'), options: tierOptions,
        onChange: function (v) { number('barrelLootTier', v); } })),
      chestLoot && h('div', { className: 'op-hint' }, ui('Chest fill chance: %'), String(Number((chestLoot.fillChance * 100).toFixed(3))), ' · ', String(chestLoot.items.length), ' ', ui('randomized items.')),
      barrelLoot && h('div', { className: 'op-hint' }, ui('Barrel fill chance: %'), String(Number((barrelLoot.fillChance * 100).toFixed(3))), ' · ', String(barrelLoot.items.length), ' ', ui('randomized items.')),
      h('div', { className: 'op-hint op-field-wide' }, ui('Validated: '), String(configuration.barrelCount || 0), ' ',
        ui('barrels. To include new barrels, rescan while disabled and empty, then validate. Each safe chest/barrel receives the selected tier\'s loot.')),
      h('div', { className: 'op-hint op-field-wide' }, ui('Enemies spread across nearby sections. Default cap is 24; a killed position cannot respawn in the same cycle.')),
      h('div', { className: 'op-hint op-field-wide' }, ui('Every validated chest and barrel rolls separately from its loot tier. No main/side chest distinction. At 90% some stay empty; choose 100% to fill all. Applies next cycle.')),
      h('label', null, h('input', { type: 'checkbox', checked: draft.enabled, disabled: !configuration.verified,
        onchange: function (e) { hold.draft = assign({}, hold.draft, { enabled: !!e.target.checked }); redraw(); } }), ' ', ui('Enabled')),
      !configuration.verified && h('div', { className: 'op-hint op-field-wide' }, ui('Complete geometry and content validation before enabling.')),
      h('div', { className: 'op-hint op-field-wide' }, ui('Base health and physical damage come from the server creature settings. Changes apply to the next dungeon run.')),
      h('button', { type: 'submit', onclick: function (e) { e.preventDefault(); submit(); } }, ui('Save dungeon settings')));
  }

  // ------------------------------------------------------------ DungeonContentPanel.tsx --
  function DungeonContentPanel() {
    var P = newPanel();
    var s = { selected: '', theme: null, tier: null, filter: '', mode: 'themes', pending: false, newTierNumber: 4, validationError: '', revision: 0,
              formIds: {}, seen: null };
    function save(value) { s.pending = true; send('ownerPanelDungeonManage', assign({ action: 'contentSave', expectedRevision: s.revision }, value)); redraw(); }
    /* FormIdInput: a FormID typed as hex or decimal, shown as hex once the box is left. */
    function FormIdInput(id, value, ariaLabel, onChange) {
      var f = s.formIds[id] || (s.formIds[id] = { text: '0x' + value.toString(16), editing: false, value: value });
      if (!f.editing && f.value !== value) { f.text = '0x' + value.toString(16); }
      f.value = value;
      var parse = function (raw) {
        var parsed = Number(String(raw).trim());
        return /^(?:0x[0-9a-f]+|[0-9]+)$/i.test(String(raw).trim()) && Number.isInteger(parsed) && parsed > 0 && parsed <= 0xffffffff ? parsed : 0;
      };
      return h('input', { 'aria-label': ariaLabel, value: f.text, onfocus: function () { f.editing = true; },
        oninput: function (e) { f.text = e.target.value; onChange(parse(e.target.value)); },
        onblur: function () { f.editing = false; f.text = '0x' + parse(f.text).toString(16); redraw(); } });
    }
    function LootProfile(kind, value, onChange) {
      var label = ui(kind === 'chest' ? 'Chest' : 'Barrel');
      var items = function (fn) { return assign({}, value, { items: value.items.map(fn) }); };
      return h('fieldset', { className: 'op-loot-profile', key: kind },
        h('legend', null, label, ' ', ui('· Fill chance %'), percentText(value.fillChance)),
        h('label', null, kind === 'chest' ? ui('Chest') : ui('Barrel'), ' ', ui('fill chance (%) '), h('input', { 'aria-label': ui('{0} fill chance', { 0: label }), type: 'number',
          min: '0', max: '100', step: '0.01', value: Number((value.fillChance * 100).toFixed(4)),
          oninput: function (e) { onChange(assign({}, value, { fillChance: Number(e.target.value) / 100 })); } })),
        h('label', null, ui('Fallback item FormID '), FormIdInput(kind + '-fallback', value.fallback.baseId, ui('{0} fallback item', { 0: label }),
          function (baseId) { onChange(assign({}, value, { fallback: assign({}, value.fallback, { baseId: baseId }) })); })),
        h('label', null, ui('Fallback count '), h('input', { type: 'number', min: '1', max: '1000000', value: value.fallback.count,
          oninput: function (e) { onChange(assign({}, value, { fallback: assign({}, value.fallback, { count: Number(e.target.value) }) })); } })),
        h('div', { className: 'op-hint' }, ui('Default fallback: 0x0006F993 (1 firewood). If the item list is empty, filled containers contain only this.')),
        h('div', { className: 'op-actions' }, h('strong', null, ui('Item list: '), value.items.length + '/24'),
          h('button', { type: 'button', 'aria-label': ui('Add item to {0}', { 0: label }), disabled: value.items.length >= 24,
            onclick: function () { onChange(assign({}, value, { items: value.items.concat([{ baseId: 0, minCount: 1, maxCount: 1, chance: 1 }]) })); } }, ui('Add item'))),
        value.items.map(function (item, index) {
          var set = function (patch) { onChange(items(function (v, i) { return i === index ? assign({}, v, patch) : v; })); };
          return h('div', { className: 'op-loot-row', key: index },
            h('label', null, ui('FormID '), FormIdInput(kind + '-item-' + index, item.baseId, ui('{0} item {1} FormID', { 0: label, 1: index + 1 }),
              function (baseId) { set({ baseId: baseId }); })),
            h('label', null, ui('Name '), h('input', { 'aria-label': ui('{0} item {1} name', { 0: label, 1: index + 1 }), maxlength: 100, value: item.name || '',
              oninput: function (e) { set({ name: e.target.value || undefined }); } })),
            ['minCount', 'maxCount', 'chance'].map(function (key) {
              var names = { minCount: ui('Minimum count'), maxCount: ui('Maximum count'), chance: ui('Item chance in filled container (%)') };
              return h('label', { key: key }, names[key],
                h('input', { 'aria-label': ui('{0} item {1} {2}', { 0: label, 1: index + 1, 2: key }), type: 'number', min: key === 'chance' ? 0 : 1,
                  max: key === 'chance' ? 100 : 1000000, step: key === 'chance' ? '0.01' : '1',
                  value: key === 'chance' ? Number((item[key] * 100).toFixed(4)) : item[key],
                  oninput: function (e) { var p = {}; p[key] = Number(e.target.value) / (key === 'chance' ? 100 : 1); set(p); } }));
            }),
            h('div', { className: 'op-hint op-loot-probability' }, ui('Overall '), kind === 'chest' ? ui('chests') : ui('barrels'), ' ',
              ui('chance across all containers: %'), percentText(value.fillChance * item.chance)),
            h('button', { type: 'button', onclick: function () { onChange(assign({}, value, { items: value.items.filter(function (_, i) { return i !== index; }) })); } }, ui('Remove')));
        }));
    }
    function render() {
      var content = useDungeonContent(P, 'content', s.selected);
      fx(P, 'content', [content, s.selected], function () {
        if (!content) return;
        s.revision = content.revision;
        if (content.selectedTheme && content.selectedTheme.id === s.selected) s.theme = content.selectedTheme;
        redraw();
      });
      fx(P, 'tiers', [content], function () {
        if (!content) return;
        var next = 1;
        while (content.lootTiers.some(function (t) { return t.tier === next; }) && next <= MAX_DUNGEON_LOOT_TIER) next++;
        s.newTierNumber = next;
        if (!s.tier) s.tier = content.lootTiers[0] ? copy(content.lootTiers[0]) : null;
        redraw();
      });
      fx(P, 'result', [], function () { return on('ownerPanelResult', function () { s.pending = false; redraw(); }); });
      var theme = s.theme, tier = s.tier, pending = s.pending;
      var themeForm = function () {
        var choices = content.monsterChoices || [];
        var known = function (k) { return choices.filter(function (m) { return m.key === k; })[0]; };
        return h('form', { onsubmit: function () { save({ theme: theme }); } },
          h('label', null, ui('Theme name '), h('input', { 'aria-label': ui('Theme name'), maxlength: 100, value: theme.name,
            oninput: function (e) { s.theme = assign({}, theme, { name: e.target.value }); redraw(); } })),
          h('label', null, h('input', { type: 'checkbox', checked: theme.dwarvenOnly, onchange: function (e) { s.theme = assign({}, theme, { dwarvenOnly: !!e.target.checked }); redraw(); } }),
            ' ', ui('Dwarven ruins only')),
          h('div', { className: 'op-hint' }, ui('No human NPCs or Dragon Priests. Dwemer machines may only be added to dwarven ruin themes.')),
          h('input', { className: 'op-search', 'aria-label': ui('Search theme monsters'), placeholder: ui('Search monsters…'), value: s.filter,
            oninput: function (e) { s.filter = e.target.value; redraw(); } }),
          h('div', { className: 'op-theme-monsters' }, choices.filter(function (m) {
            return (theme.dwarvenOnly || !m.dwarvenOnly) && (m.key + ' ' + m.name).toLowerCase().indexOf(s.filter.toLowerCase()) >= 0;
          }).map(function (m) {
            return h('label', { key: m.key }, h('input', { type: 'checkbox', checked: theme.monsters.indexOf(m.key) >= 0, onchange: function (e) {
              s.theme = assign({}, theme, { monsters: e.target.checked ? theme.monsters.concat([m.key]) : theme.monsters.filter(function (k) { return k !== m.key; }) }); redraw();
            } }), m.name, ' ', h('small', null, m.key));
          })),
          h('div', { className: 'op-hint' }, ui('Selected: '), theme.monsters.join(', ') || ui('None yet')),
          theme.monsters.filter(function (k) { return !known(k) || (!theme.dwarvenOnly && known(k).dwarvenOnly); }).map(function (k) {
            return h('button', { type: 'button', key: k, onclick: function () { s.theme = assign({}, theme, { monsters: theme.monsters.filter(function (x) { return x !== k; }) }); redraw(); } },
              k, ' ', ui('— remove'));
          }),
          h('div', { className: 'op-hint' }, ui('Changing monsters disables linked dungeons and requires revalidation. Current cycles and rewards finish with their existing settings.')),
          h('button', { disabled: pending || !theme.monsters.length, type: 'submit', onclick: function (e) { e.preventDefault(); save({ theme: theme }); } }, ui('Save theme')),
          content.themes.some(function (t) { return t.id === theme.id; }) && h('button', { type: 'button', disabled: pending, onclick: function () { save({ deleteThemeId: theme.id }); } }, ui('Delete theme')));
      };
      var submitTier = function () {
        try { validateDungeonContent({ version: 1, revision: 1, themes: [], lootTiers: [tier] }); }
        catch (e) {
          s.validationError = 'Set fill and item chances between 0% and 100%. Check every Form ID and quantity, including the fallback item. The minimum must be at least 1 and cannot exceed the maximum.';
          redraw(); return;
        }
        s.validationError = ''; save({ lootTier: tier });
      };
      return h('div', { className: 'op-pane' },
        h('div', { className: 'op-actions' },
          h('button', { onclick: function () { s.mode = 'themes'; redraw(); } }, ui('Dungeon themes')),
          h('button', { onclick: function () { s.mode = 'loot'; redraw(); } }, ui('Chest / barrel loot tiers')),
          h('button', { onclick: function () { send('ownerPanelDungeonManage', { action: 'contentQuery', themeId: s.selected }); } }, ui('Refresh'))),
        !content && h('div', { className: 'op-hint' }, ui('Loading themes and loot settings…')),
        content && s.mode === 'themes' && h('div', { className: 'op-split' },
          h('div', { className: 'op-list' },
            h('button', { disabled: pending, onclick: function () {
              s.selected = ''; s.theme = { id: 'theme-' + Date.now().toString(36), name: 'New theme', monsters: [], dwarvenOnly: false }; redraw();
            } }, ui('New theme')),
            content.themes.map(function (t) {
              return h('button', { className: 'op-list-item ' + (s.selected === t.id ? 'active' : ''), key: t.id, disabled: pending, onclick: function () {
                var was = s.selected;
                s.theme = null; s.selected = t.id;
                if (was === t.id) send('ownerPanelDungeonManage', { action: 'contentQuery', themeId: t.id });
                redraw();
              } }, t.name);
            })),
          h('div', { className: 'op-form' }, !theme && h('div', { className: 'op-hint' }, ui('Select a theme to edit.')), theme && themeForm())),
        content && s.mode === 'loot' && [
          h('div', { className: 'op-actions' }, content.lootTiers.map(function (t) {
            return h('button', { 'aria-label': ui('Loot Tier {0}', { 0: t.tier }), className: tier && tier.tier === t.tier ? 'active' : '', disabled: pending, key: t.tier,
              onclick: function () { s.tier = copy(t); s.validationError = ''; redraw(); } },
              ui('Loot Tier '), String(t.tier), h('small', { className: 'op-dungeon-meta' }, ui('Chest %'), percentText(t.chest.fillChance), ' ', ui('· Barrel %'), percentText(t.barrel.fillChance)));
          })),
          h('div', { className: 'op-actions op-new-loot-tier' },
            h('label', null, ui('New loot tier number '), h('input', { 'aria-label': ui('New loot tier number'), type: 'number', min: '1', max: MAX_DUNGEON_LOOT_TIER, step: '1',
              value: s.newTierNumber, oninput: function (e) { s.newTierNumber = Number(e.target.value); redraw(); } })),
            h('button', { disabled: pending || !validDungeonLootTier(s.newTierNumber) || content.lootTiers.some(function (t) { return t.tier === s.newTierNumber; }) ||
              content.lootTiers.length >= MAX_DUNGEON_LOOT_TIERS,
              onclick: function () { s.tier = newDungeonLootTier(s.newTierNumber); s.validationError = ''; redraw(); } }, ui('Create new loot tier')),
            h('span', { className: 'op-hint' }, content.lootTiers.length + '/' + MAX_DUNGEON_LOOT_TIERS + ' ', ui('tiers · Save the new tier below to make it available in dungeons.'))),
          h('div', { className: 'op-hint' }, ui('First roll container fill, then each item separately. 90% fill and 20% item chance means 18% overall. A filled container with no successful item rolls gets the fallback item. 100% fill guarantees every validated container is filled. Loot unlocks after clearing.')),
          s.validationError && h('div', { role: 'alert', className: 'op-result bad' }, s.validationError),
          tier && h('form', { novalidate: true, onsubmit: submitTier },
            h('h4', null, ui('Loot Tier '), String(tier.tier), !content.lootTiers.some(function (t) { return t.tier === tier.tier; }) && ' — New, unsaved'),
            LootProfile('chest', tier.chest, function (chest) { s.tier = assign({}, tier, { chest: chest }); redraw(); }),
            LootProfile('barrel', tier.barrel, function (barrel) { s.tier = assign({}, tier, { barrel: barrel }); redraw(); }),
            h('div', { className: 'op-hint' }, ui('Used for new dungeon cycles. Item IDs are FormIDs in the server load order.')),
            h('button', { disabled: pending, onclick: function (e) { e.preventDefault(); submitTier(); } }, ui('Save loot tier')))
        ]);
    }
    return { panel: P, render: render };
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
    var wrap = el('div', 'cards op-office');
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


  // ------------------------------------------------------------ MechanicsPanel.tsx, and the window round it --
  var LABELS = { gameplay: 'XP', exhaustion: 'Exhaustion', fishing: 'Fishing', crafting: 'Recipes', equipment: 'Item damage',
                 spellDamage: 'Spell damage', dungeons: 'Dungeons', dungeonContent: 'Dungeon themes and loot' };
  var ORDER = Object.keys(LABELS);
  var current = null;      // the tab drawn: { key, inst } (inst null for the Office tab)
  var result = null;       // the result line: { ok, message }
  var needsHidden = false; // the server's not-ready line was clicked away
  var resultOff = null;

  function build() {
    if (root) { return; }
    if (window.thornswoodPackageTheme) window.thornswoodPackageTheme.apply();
    root = el('div');
    root.id = ID;
    var panel = el('div', 'panel op-root');
    panel.appendChild(el('h2', '', 'Menu'));
    elNav = el('div', 'nav op-tabs');
    elNav.setAttribute('role', 'tablist');
    elBody = el('div', 'body');
    var foot = el('div', 'foot');
    elStatus = el('div', 'status');
    elStatus.setAttribute('role', 'status');
    var skyrim = el('button', 'op-refresh', 'Skyrim\'s menu');
    skyrim.onclick = function () { close('skyrim'); };
    var shut = el('button', 'op-refresh', 'Close');
    shut.onclick = function () { close(''); };
    foot.appendChild(elStatus); foot.appendChild(skyrim); foot.appendChild(shut);
    panel.appendChild(elNav); panel.appendChild(elBody); panel.appendChild(foot);
    root.appendChild(panel);
    document.body.appendChild(root);
    root.addEventListener('click', function (e) { if (e.target === root) { close(''); } });
  }

  /* The tabs this person has: the server's, in the package's order and with its names, then the Office tab when the K view carries one. */
  function tabs() {
    var out = [];
    var vt = view && Array.isArray(view.tabs) ? view.tabs : [];
    ORDER.forEach(function (k) {
      var t = vt.filter(function (x) { return x && x.key === k; })[0];
      if (t) out.push({ key: k, label: LABELS[k], ready: t.ready !== false, needs: t.needs ? String(t.needs) : '' });
    });
    if (officePage()) out.push({ key: 'office', label: 'Office', ready: true });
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

  /* A tab's panel is made when the tab is shown and unmade when it is left or the menu shuts, as React mounts it. */
  function unmount() {
    if (current && current.inst) unmountPanel(current.inst.panel);
    if (resultOff) { resultOff(); resultOff = null; }
    current = null; result = null; needsHidden = false;
    openSelect = ''; openSelectRoot = null;
    if (elBody) elBody.textContent = '';
    drawnKey = '';
  }
  function mount(key) {
    unmount();
    var inst = null;
    if (key === 'gameplay' || key === 'exhaustion' || key === 'fishing') inst = GameplaySettingsPanel(key);
    else if (key === 'crafting') inst = CraftingEditorPanel();
    else if (key === 'equipment') inst = EquipmentBalancePanel();
    else if (key === 'spellDamage') inst = SpellDamagePanel();
    else if (key === 'dungeons') inst = DungeonCatalogPanel(!!(view && view.canMigrate));
    else if (key === 'dungeonContent') inst = DungeonContentPanel();
    current = { key: key, inst: inst };
    // MechanicsPanel's own listener: the dungeon tabs' results on the result line, and a result that closes the menu.
    if (key === 'dungeons' || key === 'dungeonContent') {
      resultOff = on('ownerPanelResult', function (data) {
        if (data && data.message) result = { ok: !!data.ok, message: String(data.message) };
        if (data && data.ok && data.closeMenu) send('closeGameMenu');
        redraw();
      });
    }
  }

  var drawing = false, drawAgain = false;
  /* The open package tab drawn again from its state, and its effects run; a draw asked for while drawing comes straight after. */
  function redraw() {
    if (!shown || !current || !current.inst || !elBody) return;
    if (drawing) { drawAgain = true; return; }
    drawing = true;
    try {
      var rounds = 0;
      do {
        drawAgain = false;
        if (!current || !current.inst) break;
        var t = tabOf(current.key);
        var line = result ? h('div', { role: 'status', className: 'op-result ' + (result.ok ? 'ok' : 'bad'), onclick: function () { result = null; redraw(); } }, result.message)
          : (t && !t.ready && t.needs && !needsHidden) ? h('div', { role: 'status', className: 'op-result bad', onclick: function () { needsHidden = true; redraw(); } }, t.needs)
          : null;
        var tree = current.inst.render();
        layKids(elBody, line ? [line, tree] : [tree]);
        runFx();
      } while (drawAgain && ++rounds < 25);
    } finally { drawing = false; }
  }

  function draw(force) {
    if (!root) return;
    var list = tabs();
    if (!tabOf(tab)) tab = list.length ? list[0].key : '';
    elNav.textContent = '';
    list.forEach(function (t) {
      var b = el('button', 'op-tab' + (t.key === tab ? ' active' : ''), String(t.label));
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', t.key === tab ? 'true' : 'false');
      b.setAttribute('data-tab', t.key);
      if (t.key === 'office') b.appendChild(el('span', 'sum', officeSummary()));
      b.onclick = function () { if (tab !== t.key) { tab = t.key; status = ''; statusKind = ''; resetOfficeArm(); draw(true); } };
      elNav.appendChild(b);
    });
    if (!tab) { unmount(); elBody.appendChild(el('p', 'op-empty', 'There is nothing on this menu for you.')); drawFoot(); return; }
    if (!current || current.key !== tab) mount(tab);
    if (tab === 'office') {
      // The Office tab is built again only when what it is drawn from moved (#4475), so a field being typed in stays.
      var key = JSON.stringify(office);
      if (force || key !== drawnKey) {
        drawnKey = key;
        resetOfficeArm();
        elBody.textContent = '';
        elBody.appendChild(el('p', 'lead op-hint', 'The offices your Discord roles give you. The Jarl of a hold names its Court, its Steward and ' +
          'its Guards. A steward ends a claim and sets the rent at a door, and moves their hold\'s notice board. A guard keeps the ' +
          'cells of their hold\'s jail. Staff hold no office, but end a claim and set the rent at any door, and have every staff ' +
          'tool here; each press is logged for staff.'));
        drawOffice();
      }
    } else redraw();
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
      // What is on it is read again as it opens: the offices with the K view, the tabs with the menu's own.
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
    unmount();
    if (root) root.className = '';
    tell('closed');
    if (how) tell(how);
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) return;
    if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); close('escape'); }
  });

  var packetSession = '';
  /* The answers the server menu block carried in its view, each heard once, in order. */
  function takePackets(v) {
    if (!v || !Array.isArray(v.packets)) return;
    if (String(v.session || '') !== packetSession) { packetSession = String(v.session || ''); lastPacket = 0; }
    v.packets.slice().sort(function (a, b) { return (a && a.seq) - (b && b.seq); }).forEach(function (p) {
      if (!p || typeof p.type !== 'string' || !(Number(p.seq) > lastPacket)) return;
      lastPacket = Number(p.seq);
      if (ANSWERS.indexOf(p.type) >= 0) emit(p.type, p.detail);
    });
  }

  window.thornswoodMenu = {
    open: open,
    close: function () { close(''); },
    toggle: function () { if (shown) close(''); else open(); },
    isOpen: function () { return shown; },
    has: function () { return tabs().length > 0; },
    setData: function (v) {
      view = (v && typeof v === 'object') ? v : null;
      sayHas();
      if (shown) draw(false);
      takePackets(view);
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
