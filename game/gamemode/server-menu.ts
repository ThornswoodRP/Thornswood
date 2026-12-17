// ==== thornswood server menu ====
/*
  THE ESC MENU'S SERVER SIDE: WHO SEES WHICH TAB, AND THE XP AND REST
  SETTINGS STAFF CHANGE ON IT.

  The bought Server Mechanics package (14 Dec 2026) opens its admin panels
  from an Esc menu, with the tabs a person may use and the same checks again
  on the server. Patrick's answers for Thornswood, 14 Dec 2026:
    - where: "A new Esc menu, as in the package", replacing the K panel's
      Office page, which is retired. Everything that was on the Office page
      (the offices of the holds and every staff tool) is the menu's Office
      tab now, drawn by game/ui/thornswood-menu.js from the same officeView;
    - who: Gamemasters get the gameplay (XP), rest (exhaustion and energy)
      and fishing panels; Admins get the recipe, damage and dungeon panels;
    - recipes: staff edits are laid over the generated recipe table every
      time it is rebuilt (server-menu-engine.ts: the class and profession
      gate still answers each craft by its recipe).

  ROLES, MAPPED ONTO THORNSWOOD'S OWN (the addendum's adminRoleManager: owner
  1, admin 2, everybody else above 2; unknown commands and unverified people
  are refused). The gamemode knows two staff tiers, both from the chat
  block (g.__thornswoodCommandRoles): admin (isAdmin: thornswoodAdmins or
  the site's access.admin roles, Owner, Co-Owner, Lead Dev and Dev) and
  staff (isStaff, which is isDev: the site's access.dev roles, which hold
  the Gamemaster ranks and the Loremasters, with the admins folded in). So:
      admin  -> level 2, every panel
      staff  -> level 3, the Gamemaster tier: XP, Rest and Fishing
      anybody else, or a profile whose join pass is not on hand (isAdmin and
      isDev both ask passTrusts) -> no level at all, no tab.
  The gamemode has no Owner tier apart from admin, so level 1 is never
  handed out: the package keeps it for the dungeon scan, which is another
  part of the port. Every line the menu sends goes through the staff block
  as /menustaff, which also asks for the proven chat and the join pass before
  this block hears it, and this block asks the panel's own level again.

  THE SETTINGS are private/gameplay-settings.json, written whole with
  mp.writeFileWhole (the way down-minutes.json is), with a revision and who
  changed it last, and laid over the progression and needs tables at every
  load. A file that does not read is left as it is, said in the log and on
  the tabs, and saving is off until it is fixed, so nothing guesses over a
  staff member's numbers. A save names the revision it was drawn from, and
  a save drawn from an older one is refused ("Settings have changed").

  THE TABS, and what each needs before it does anything. The page draws
  each as the package's own panel (game/ui/thornswood-menu.js, in the
  package's look, Patrick, 16 Dec 2026):
    office       the offices and the staff tools of the old Office page,
                 sent with the K view (officePage); the page draws it.
    gameplay     XP: a multiplier for each class and profession, the work
                 each rank needs, and what study counts. Laid over
                 TUNING in the progression block. Answered here.
    exhaustion   Exhaustion: rest lost each hour, the rest a piece of work
                 costs by rank and by class or profession, and what each
                 place gives back. Laid over NEEDS in the needs block.
                 Answered here.
    fishing      the package's fishing settings (catch rates, the catch
                 limit, renewal), which come with the fishing part of the
                 port. Shown, not yet usable.
    crafting, equipment, spellDamage
                 the recipe editor, weapon and ammunition damage, and spell
                 damage (with the package's damage over time fix). Admin
                 tabs, run by server-menu-engine.ts over the engine's own
                 natives and the package's packets (via 'panel': the page
                 talks to them with window.skyrimPlatform.sendMessage, not
                 /menustaff). On a server without those natives the tab
                 says so and does nothing.
    dungeons, dungeonContent
                 the package's dungeon catalogue and its themes and loot, for
                 admins. No server part answers their requests yet.

  The page sends, never anybody typing them (Patrick, 4 Oct):
    /menustaff view
    /menustaff save <gameplay|exhaustion> <session> <revision> <key>=<number> ...
    /menustaff packet <ownerPanelGameplayQuery|ownerPanelGameplaySave> <payload>
  The last is the package's own request, its payload as URI-encoded JSON, for
  the XP and Exhaustion tabs; its answer, the package's
  ownerPanelGameplayState, goes back in the next view (view.packets).
*/
(function () {
  'use strict';
  var g = globalThis;

  var MENU_PROPERTY = 'thornswoodMenu';
  var FILE = 'gameplay-settings.json';
  var ROLE_HIERARCHY = { owner: 1, admin: 2, gamemaster: 3 };
  var PERMISSIONS = {
    'panel.gameplay': ROLE_HIERARCHY.gamemaster,
    'panel.exhaustion': ROLE_HIERARCHY.gamemaster,
    'panel.fishing': ROLE_HIERARCHY.gamemaster,
    'panel.crafting': ROLE_HIERARCHY.admin,
    'panel.equipment': ROLE_HIERARCHY.admin,
    'panel.spellDamage': ROLE_HIERARCHY.admin,
    'panel.dungeons': ROLE_HIERARCHY.admin
  };
  var ENGINE = 'Needs the engine update first. Nothing here changes the game yet.';
  var TABS = [
    { key: 'gameplay', label: 'XP', permission: 'panel.gameplay', ready: true },
    { key: 'exhaustion', label: 'Exhaustion', permission: 'panel.exhaustion', ready: true },
    { key: 'fishing', label: 'Fishing', permission: 'panel.fishing', ready: false,
      needs: 'Comes with the fishing part of the port (rods, fishing spots and the catch). Nothing here changes the game yet.' },
    { key: 'crafting', label: 'Recipes', permission: 'panel.crafting', ready: false,
      needs: ENGINE + ' Recipe edits will be laid over the generated recipe table every time it is rebuilt.', via: 'panel' },
    { key: 'equipment', label: 'Weapon damage', permission: 'panel.equipment', ready: false,
      needs: ENGINE + ' Weapon and ammunition damage, with the original values kept for a reset.', via: 'panel' },
    { key: 'spellDamage', label: 'Spell damage', permission: 'panel.spellDamage', ready: false,
      needs: ENGINE + ' Spell damage, with the package\'s fix for damage over time.', via: 'panel' },
    // The package's two dungeon panels (AI_INSTALL.md: admin or owner). Their requests are the package's
    // ownerPanelDungeonQuery and ownerPanelDungeonManage, which no server block answers yet.
    { key: 'dungeons', label: 'Dungeons', permission: 'panel.dungeons', ready: false,
      needs: 'No server part answers the dungeon catalogue yet (the package\'s ownerPanelDungeonQuery and ownerPanelDungeonManage). ' +
             'Nothing here changes the game yet.' },
    { key: 'dungeonContent', label: 'Dungeon themes and loot', permission: 'panel.dungeons', ready: false,
      needs: 'No server part answers the dungeon themes and loot yet (the package\'s ownerPanelDungeonManage). ' +
             'Nothing here changes the game yet.' }
  ];
  /*
    The package's requests this block answers itself, by scope (the page
    sends each as /menustaff packet <type> <the payload as URI-encoded JSON>,
    and the answer goes back in the next view, as one of view.packets). The
    rest of the package's requests go the package's own way, to the client's
    OwnerPanelService, for the server systems the engine port brings.
  */
  var ANSWERS = { ownerPanelGameplayQuery: ['gameplay', 'exhaustion'], ownerPanelGameplaySave: ['gameplay', 'exhaustion'] };
  var PACKETS_KEPT = 4;
  var PACKET_CHARS = 7000;
  var LEADS = {
    gameplay: 'How fast each class and profession climbs. A multiplier divides the work a rank needs: 2 is half the work, ' +
              '0.5 twice it. A save counts from the next piece of work; nobody\'s count is changed.',
    exhaustion: 'How tiring the world is. A save counts from the next swing and the next minute of rest. Set a class or ' +
                'profession to 0 to make its work free.'
  };
  var RECOVER_WORDS = {
    sit: 'A seat', rough: 'A bed on the road', campfire: 'A seat by a fire', camp: 'A bed on the road, by a fire',
    inn: 'A bed you are allowed in', bed: 'Your own bed', common: 'An inn or temple bed nobody holds',
    commonfire: 'An inn or temple bed nobody holds, by a fire', rollrough: 'A bedroll on the road',
    rollcamp: 'A bedroll by a fire', rollcommon: 'A bedroll in an inn or temple nobody holds',
    rollcommonfire: 'A bedroll in an inn or temple nobody holds, by a fire', rollinn: 'A bedroll where you are allowed',
    rollbed: 'A bedroll in your own place'
  };
  var RANK_WORDS = { novice: 'Novice', advanced: 'Advanced', expert: 'Expert', master: 'Master' };

  function mlog() {
    var a = ['[thornswood server menu]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { /* no console: nothing else to say it on */ }
  }
  function tell(pid, text) {
    var t = g.__thornswoodToProfile;
    if (t && pid) { try { t(pid, text); } catch (e) { mlog('could not tell profile', pid + ':', e); } }
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function online() {
    try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
  }
  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }

  // ------------------------------------------------------------ who may --
  /* The addendum's getRoleLevel: 2 an admin, 3 staff, Infinity anybody else or anybody unproven. */
  function roleLevel(pid) {
    pid = Number(pid) || 0;
    var roles = g.__thornswoodCommandRoles;
    if (!pid || !roles) { return Infinity; }
    try { if (typeof roles.admin === 'function' && roles.admin(pid)) { return ROLE_HIERARCHY.admin; } } catch (e) { return Infinity; }
    try { if (typeof roles.staff === 'function' && roles.staff(pid)) { return ROLE_HIERARCHY.gamemaster; } } catch (e2) { return Infinity; }
    return Infinity;
  }
  /* The addendum's hasStaffCommandPermission: an unknown permission is refused, whoever asks. */
  function allows(pid, permission) {
    if (!own(PERMISSIONS, permission)) { return false; }
    return roleLevel(pid) <= PERMISSIONS[permission];
  }
  function tabsFor(pid) {
    return TABS.filter(function (t) { return allows(pid, t.permission); });
  }

  // ------------------------------------------------------------ the fields --
  /*
    Each field: key, label, group, unit, min, max, step, integer, def (the
    table's own number at this load, before anything is laid over it), and
    set, which writes it into the table the game reads.
  */
  function prog() { var P = g.__thornswoodProgression; return (P && P.TUNING) ? P : null; }
  function needs() { var N = g.__thornswoodNeeds; return (N && N.NEEDS) ? N : null; }

  function gameplayFields() {
    var P = prog();
    if (!P) { return []; }
    var T = P.TUNING;
    if (!T.xp || typeof T.xp !== 'object') { T.xp = {}; }
    var out = [];
    var mult = function (key, name, group) {
      out.push({ key: 'xp.' + key, label: name + ' XP', group: group, unit: 'times', min: 0.1, max: 100, step: 0.1,
                 integer: false, def: own(T.xp, key) ? Number(T.xp[key]) : 1,
                 set: function (v) { T.xp[key] = v; } });
    };
    Object.keys(P.CLASSES || {}).forEach(function (k) { mult(k, P.CLASSES[k].name, 'Classes'); });
    Object.keys(P.PROFESSIONS || {}).forEach(function (k) { mult(k, P.PROFESSIONS[k].name, 'Professions'); });
    ['advanced', 'expert', 'master'].forEach(function (r) {
      if (!own(T.workPerRank, r)) { return; }
      out.push({ key: 'work.' + r, label: 'Work to reach ' + RANK_WORDS[r] + ', from the rank below', group: 'Ranks',
                 unit: 'pieces of work', min: 1, max: 100000, step: 1, integer: true, def: Number(T.workPerRank[r]),
                 set: function (v) { T.workPerRank[r] = v; } });
    });
    if (T.study) {
      out.push({ key: 'study.perSpell', label: 'Work a spell learned counts in its school', group: 'Study',
                 unit: 'pieces of work', min: 0, max: 1000, step: 1, integer: true, def: Number(T.study.perSpell),
                 set: function (v) { T.study.perSpell = v; } });
      out.push({ key: 'study.perRank', label: 'Work a rank gained elsewhere counts in each of a mage\'s schools', group: 'Study',
                 unit: 'pieces of work', min: 0, max: 1000, step: 1, integer: true, def: Number(T.study.perRank),
                 set: function (v) { T.study.perRank = v; } });
    }
    return out;
  }

  function exhaustionFields() {
    var N = needs();
    var P = prog();
    if (!N) { return []; }
    var NE = N.NEEDS;
    if (!NE.workBy || typeof NE.workBy !== 'object') { NE.workBy = {}; }
    var out = [];
    if (NE.drain && typeof NE.drain.rest === 'number') {
      out.push({ key: 'rest.drain', label: 'Rest lost each real hour, awake', group: 'The clock', unit: 'points an hour',
                 min: 0, max: 100, step: 0.1, integer: false, def: NE.drain.rest,
                 set: function (v) { NE.drain.rest = v; } });
    }
    ['novice', 'advanced', 'expert', 'master'].forEach(function (r) {
      if (!NE.work || typeof NE.work[r] !== 'number') { return; }
      out.push({ key: 'rest.work.' + r, label: 'A piece of ' + RANK_WORDS[r] + ' work costs', group: 'Work, by rank',
                 unit: 'points', min: 0, max: 100, step: 0.1, integer: false, def: NE.work[r],
                 set: function (v) { NE.work[r] = v; } });
    });
    var by = function (key, name, group) {
      out.push({ key: 'rest.workBy.' + key, label: name + ' work costs', group: group, unit: 'times', min: 0, max: 10,
                 step: 0.1, integer: false, def: own(NE.workBy, key) ? Number(NE.workBy[key]) : 1,
                 set: function (v) { NE.workBy[key] = v; } });
    };
    if (P) {
      Object.keys(P.CLASSES || {}).forEach(function (k) { by(k, P.CLASSES[k].name, 'Work, by class'); });
      Object.keys(P.PROFESSIONS || {}).forEach(function (k) { by(k, P.PROFESSIONS[k].name, 'Work, by profession'); });
    }
    Object.keys(NE.recover || {}).forEach(function (k) {
      if (typeof NE.recover[k] !== 'number') { return; }
      out.push({ key: 'rest.recover.' + k, label: RECOVER_WORDS[k] || k, group: 'Rest given back, each real hour',
                 unit: 'points an hour', min: 0, max: 200, step: 1, integer: false, def: NE.recover[k],
                 set: function (v) { NE.recover[k] = v; } });
    });
    if (typeof NE.bard === 'number') {
      out.push({ key: 'rest.bard', label: 'A bard playing nearby adds', group: 'Rest given back, each real hour',
                 unit: 'points an hour', min: 0, max: 200, step: 1, integer: false, def: NE.bard,
                 set: function (v) { NE.bard = v; } });
    }
    return out;
  }

  /* The fields of each page, read from the tables as this load found them. */
  var FIELDS = { gameplay: gameplayFields(), exhaustion: exhaustionFields() };
  function fieldOf(scope, key) {
    var list = FIELDS[scope] || [];
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) { return list[i]; } }
    return null;
  }
  function fieldError(f, v) {
    if (typeof v !== 'number' || !isFinite(v)) { return f.label + ' is not a number.'; }
    if (v < f.min || v > f.max) { return f.label + ' is from ' + f.min + ' to ' + f.max + ' ' + f.unit + '.'; }
    if (f.integer && Math.floor(v) !== v) { return f.label + ' is a whole number.'; }
    return '';
  }
  /* A page's values as a whole: every key known, every value in range. '' when it holds. */
  function pageError(scope, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return 'The ' + scope + ' settings are not a list of values.'; }
    for (var k in value) {
      if (!own(value, k)) { continue; }
      var f = fieldOf(scope, k);
      if (!f) { return 'There is no setting called ' + k + ' on that tab.'; }
      var why = fieldError(f, value[k]);
      if (why) { return why; }
    }
    return '';
  }

  // ------------------------------------------------------------ the file --
  var state = { session: '', revision: 0, values: { gameplay: {}, exhaustion: {} }, error: '', changed: null };
  state.session = (Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)).slice(-12);

  function settingsFile() {
    var priv = 'private';
    try {
      var st = mp.getServerSettings();
      if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; }
    } catch (e) { /* no settings to read: the server's own default folder, 'private' */ }
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  function fsOf() {
    try { return (typeof require === 'function') ? require('fs') : null; } catch (e) { return null; }
  }

  /* Every field of one page as the game should run it: the saved value, else the table's own. */
  function pageValues(scope) {
    var out = {};
    (FIELDS[scope] || []).forEach(function (f) {
      out[f.key] = own(state.values[scope], f.key) ? state.values[scope][f.key] : f.def;
    });
    return out;
  }
  function applyAll() {
    ['gameplay', 'exhaustion'].forEach(function (scope) {
      var v = pageValues(scope);
      (FIELDS[scope] || []).forEach(function (f) {
        try { f.set(v[f.key]); } catch (e) { mlog('could not set', f.key + ':', e); }
      });
    });
  }

  function load() {
    var fs = fsOf();
    var file = settingsFile();
    if (!fs) { return; }
    var text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) {
        state.error = 'The settings file could not be read, so saving is off until it is fixed. The server log says why.';
        mlog('could not read', file + ':', (e && e.message) || e);
      }
      return;
    }
    var doc = null;
    try { doc = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e2) { doc = null; }
    var why = '';
    if (!doc || typeof doc !== 'object') { why = 'it is not JSON'; }
    else if (doc.version !== 1) { why = 'its version is not 1'; }
    else if (typeof doc.revision !== 'number' || Math.floor(doc.revision) !== doc.revision || doc.revision < 0) { why = 'its revision is not a whole number'; }
    else {
      var pages = ['gameplay', 'exhaustion'];
      for (var i = 0; i < pages.length && !why; i++) {
        if (doc[pages[i]] === undefined) { continue; }
        why = pageError(pages[i], doc[pages[i]]);
      }
    }
    if (why) {
      state.error = 'The settings file is refused (' + why + '), and kept as it was. Saving is off until it is fixed; ' +
                    'the game runs on the tables\' own numbers.';
      mlog(file, 'is refused:', why + '. It is kept as it was, and the tables\' own numbers stand.');
      return;
    }
    state.values = { gameplay: doc.gameplay || {}, exhaustion: doc.exhaustion || {} };
    state.revision = doc.revision;
    state.changed = doc.changedAt ? { at: String(doc.changedAt), by: String(doc.changedBy || '') } : null;
    mlog('settings revision', state.revision, 'from', file);
  }

  /* Writes the whole file with one page changed; false and the reason when it could not. */
  function save(scope, value, by, byPid) {
    var next = { gameplay: state.values.gameplay, exhaustion: state.values.exhaustion };
    next[scope] = value;
    var doc = { version: 1, revision: state.revision + 1, gameplay: next.gameplay, exhaustion: next.exhaustion,
                changedBy: String(by || '').slice(0, 60), changedByProfile: Number(byPid) || 0,
                changedAt: new Date().toISOString() };
    var file = settingsFile();
    try {
      var fs = fsOf();
      if (fs) {
        var dir = file.slice(0, file.lastIndexOf('/'));
        if (dir) { fs.mkdirSync(dir, { recursive: true }); }
      }
      mp.writeFileWhole(file, JSON.stringify(doc, null, 2));
    } catch (e) {
      mlog('could not write', file + ':', (e && e.message) || e);
      return { ok: false, why: 'The server could not keep the settings, so nothing changed. The server log says why.' };
    }
    state.values = next;
    state.revision = doc.revision;
    state.changed = { at: doc.changedAt, by: doc.changedBy };
    applyAll();
    return { ok: true };
  }

  // ------------------------------------------------------------ the view --
  function pageView(scope) {
    var v = pageValues(scope);
    return {
      lead: LEADS[scope],
      fields: (FIELDS[scope] || []).map(function (f) {
        return { key: f.key, label: f.label, group: f.group, unit: f.unit, min: f.min, max: f.max, step: f.step,
                 integer: f.integer, def: f.def, value: v[f.key] };
      })
    };
  }
  var shownAt = 0;
  function viewFor(pid, said, ok) {
    var tabs = tabsFor(pid);
    var pages = {};
    tabs.forEach(function (t) { if (t.ready && !t.via) { pages[t.key] = pageView(t.key); } });
    shownAt = Math.max(Date.now(), shownAt + 1);
    return {
      at: shownAt, session: state.session, revision: state.revision, error: state.error, changed: state.changed,
      tabs: tabs.map(function (t) { return { key: t.key, label: t.label, ready: !!t.ready, needs: t.needs || '', via: t.via || '' }; }),
      pages: pages, said: said || '', ok: ok !== false,
      // The package's requests this block answers, the answers waiting, and whether the dungeon scan is
      // offered (the package keeps it for the owner; Thornswood's top tier is admin).
      answers: ANSWERS, packets: (packetsBy[pid] || []).slice(), canMigrate: roleLevel(pid) <= ROLE_HIERARCHY.admin
    };
  }
  function show(actorId, pid, said, ok) {
    try { mp.set(actorId, MENU_PROPERTY, viewFor(pid, said, ok)); } catch (e) {
      mlog('could not send the menu to', Number(actorId).toString(16) + ':', e);
    }
  }
  /* Everybody in the world with a tab here, so nobody saves over a page drawn from an older revision unseen. */
  function showStaff(exceptActor) {
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if (all[i] === exceptActor) { continue; }
      var pid = profileOf(all[i]);
      if (pid && tabsFor(pid).length) { show(all[i], pid, '', true); }
    }
  }

  // ------------------------------------------------------------ the lines --
  /*
    From the staff block's command, once it has said this is staff with the
    proven chat and the join pass. words is the line after /menustaff.
  */
  function command(words, pid, actorId, me) {
    var verb = String(words[0] || '').toLowerCase();
    if (verb === 'packet') { return packet(words, pid, actorId, me); }
    if (verb === 'view') {
      if (!tabsFor(pid).length) { tell(pid, 'There is nothing on the Esc menu for you to change.'); return true; }
      show(actorId, pid, '', true);
      return true;
    }
    if (verb !== 'save') {
      tell(pid, 'The Esc menu does not know that one, so nothing changed.');
      mlog('refused an unknown line from profile', pid + ':', verb || '(nothing)');
      return true;
    }
    var scope = String(words[1] || '');
    var tab = null;
    for (var t = 0; t < TABS.length; t++) { if (TABS[t].key === scope) { tab = TABS[t]; } }
    if (!tab || !tab.ready || tab.via) {
      tell(pid, 'That tab saves nothing yet, so nothing changed.');
      return true;
    }
    if (!allows(pid, tab.permission)) {
      tell(pid, 'That one is not yours to run.');
      mlog('refused a', scope, 'save from profile', pid + ', whose role does not give', tab.permission);
      return true;
    }
    var parsed = {};
    for (var i = 4; i < words.length; i++) {
      var m = /^([A-Za-z0-9_.]+)=(-?[0-9]+(?:\.[0-9]+)?)$/.exec(String(words[i]));
      if (!m) { show(actorId, pid, 'The line from the page did not read. Nothing changed.', false); return true; }
      parsed[m[1]] = Number(m[2]);
    }
    var r = saveScope(tab, String(words[2] || ''), String(words[3] || ''), parsed, pid, me);
    show(actorId, pid, r.ok ? r.said : r.why + ' Nothing changed.', r.ok);
    if (r.saved) { showStaff(actorId); }
    return true;
  }

  /*
    One save of a settings tab, from either line: { ok, said } or { ok: false, why }, and saved when the
    file was written. value holds the keys sent; a key not sent keeps what the game runs on now.
  */
  function saveScope(tab, session, revision, value, pid, me) {
    var scope = tab.key;
    if (state.error) { return { ok: false, why: state.error }; }
    if (session !== state.session || revision !== String(state.revision)) {
      return { ok: false, why: 'The settings have changed since this page was drawn. It is drawn again now: look, then save.' };
    }
    var why = pageError(scope, value);
    if (why) { return { ok: false, why: why }; }
    // Only what differs from the table's own number is kept, so a later change to a default reaches this server.
    var keep = {};
    var changes = [];
    var before = pageValues(scope);
    (FIELDS[scope] || []).forEach(function (f) {
      var v = own(value, f.key) ? value[f.key] : before[f.key];
      if (v !== f.def) { keep[f.key] = v; }
      if (v !== before[f.key]) { changes.push(f.key + ' ' + before[f.key] + ' to ' + v); }
    });
    if (!changes.length) { return { ok: true, said: 'Those are the settings already. Nothing changed.' }; }
    var done = save(scope, keep, me, pid);
    if (!done.ok) { return { ok: false, why: done.why }; }
    var st = g.__thornswoodStaff;
    if (st && st.record) {
      try { st.record('settings', pid, me, 0, '', tab.label + ': ' + changes.join(', '), 0, { tab: scope, revision: state.revision }); }
      catch (e) { mlog('could not write the staff log:', e); }
    }
    mlog(me, '(profile ' + pid + ') saved', scope, 'revision', state.revision + ':', changes.join(', '));
    return { ok: true, saved: true, said: 'Saved. ' + changes.length + (changes.length === 1 ? ' setting changed' : ' settings changed') +
             ', from the next piece of work and the next minute of rest. It is in the staff log.' };
  }

  // ------------------------------------------------------------ the package's requests --
  /* The answers waiting for each profile, newest last, each with its own number; a view carries them. */
  var packetSeq = 0;
  var packetsBy = {};
  function answer(pid, type, detail) {
    var list = packetsBy[pid] || (packetsBy[pid] = []);
    list.push({ seq: ++packetSeq, type: type, detail: detail });
    while (list.length > PACKETS_KEPT) { list.shift(); }
  }
  /* The package's settings page, as its GameplaySettingsPanel reads it: every value, and the fields that name them. */
  function gameplayState(scope, requestId, message) {
    return {
      ok: true, requestId: requestId, session: state.session, revision: state.revision, value: pageValues(scope),
      fields: (FIELDS[scope] || []).map(function (f) {
        return { key: f.key, label: f.label, group: f.group, unit: f.unit, min: f.min, max: f.max, step: f.step,
                 integer: f.integer, scale: 1 };
      }),
      lead: LEADS[scope], message: message || ''
    };
  }
  /*
    /menustaff packet <type> <payload>: the package's ownerPanelGameplayQuery and ownerPanelGameplaySave for
    the XP and Exhaustion tabs, answered as the package's ServerGameplaySettings answers them
    (ownerPanelGameplayState). As there, a request from somebody the tab is not for has no answer.
  */
  function packet(words, pid, actorId, me) {
    var type = String(words[1] || '');
    if (!own(ANSWERS, type)) {
      tell(pid, 'The Esc menu does not answer that one here, so nothing changed.');
      mlog('refused an unknown request from profile', pid + ':', type || '(nothing)');
      return true;
    }
    var raw = String(words.slice(2).join(' '));
    var content = null;
    if (raw.length <= PACKET_CHARS) {
      try { content = JSON.parse(decodeURIComponent(raw)); } catch (e) { content = null; }
    }
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      mlog('a', type, 'from profile', pid, 'did not read');
      return true;
    }
    var scope = content.scope === undefined ? 'gameplay' : String(content.scope);
    var tab = null;
    for (var t = 0; t < TABS.length; t++) { if (TABS[t].key === scope) { tab = TABS[t]; } }
    if (!tab || ANSWERS[type].indexOf(scope) < 0 || !allows(pid, tab.permission)) {
      mlog('no answer to a', type, 'for', scope, 'from profile', pid);
      return true;
    }
    var requestId = typeof content.requestId === 'string' ? content.requestId.slice(0, 100) : '';
    var saved = false;
    if (type === 'ownerPanelGameplaySave') {
      var value = content.value;
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        answer(pid, 'ownerPanelGameplayState', { ok: false, requestId: requestId, message: 'The settings sent did not read. Nothing changed.' });
      } else {
        var r = saveScope(tab, String(content.session || ''), String(content.expectedRevision), value, pid, me);
        if (!r.ok) answer(pid, 'ownerPanelGameplayState', { ok: false, requestId: requestId, message: r.why + ' Nothing changed.' });
        else { answer(pid, 'ownerPanelGameplayState', gameplayState(scope, requestId, r.saved ? 'Server settings saved.' : r.said)); saved = !!r.saved; }
      }
    } else {
      answer(pid, 'ownerPanelGameplayState', state.error ? { ok: false, requestId: requestId, message: state.error } : gameplayState(scope, requestId, ''));
    }
    show(actorId, pid, '', true);
    if (saved) { showStaff(actorId); }
    return true;
  }

  // ------------------------------------------------------------ start --
  try {
    mp.makeProperty(MENU_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st) { return; }',
        '    if (st.thornswoodMenuAt === v.at) { return; }',
        '    st.thornswoodMenuAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    var src = "(function(){try{" +',
        '      "var d=" + body + ";" +',
        '      "if(window.thornswoodMenu&&window.thornswoodMenu.setData){window.thornswoodMenu.setData(d);}" +',
        '      "}catch(e){/* no menu on the page yet: the next send draws it */}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  load();
  applyAll();
  showStaff(0);

  g.__thornswoodServerMenu = {
    ROLE_HIERARCHY: ROLE_HIERARCHY, PERMISSIONS: PERMISSIONS, TABS: TABS,
    roleLevel: roleLevel, allows: allows, tabsFor: tabsFor, viewFor: viewFor,
    command: command, packet: packet, ANSWERS: ANSWERS, state: state, FIELDS: FIELDS, pageError: pageError, settingsFile: settingsFile
  };
  mlog('ready:', FIELDS.gameplay.length, 'XP settings,', FIELDS.exhaustion.length, 'rest settings, revision', state.revision +
       (state.error ? ', saving off: ' + state.error : ''));
})();
// ==== end thornswood server menu ====
