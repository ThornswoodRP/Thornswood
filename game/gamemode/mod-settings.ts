// ==== thornswood mod settings ====
/*
  ============================================================================
  MOD SETTINGS, SET BY THE SERVER FOR EVERYBODY. Issues #488 and #9209.

  Nobody opens a mod settings menu, staff included: Patrick, 16 December
  2026, the server sets them. Mod Configuration is off the journal's System
  page (scripts\mods\Build-ModMenus.py) and the launcher turns SKSE Menu
  Framework's keys off before every Play (launcher\app\Enforce.cs). Until
  then (#488, 28 September) each character's choices in five classic menus
  were sent here as /modset lines and kept in private\mod-settings.json;
  that file is no longer read or written, and a /modset line is refused.

  WHAT CAN BE SET IS WHAT IS IN A GLOB RECORD, and nothing else. A classic
  menu's own variables live in its script, which Skyrim Platform cannot write;
  a global variable it can. scripts\mods\Audit-ModMenus.js -v reads the
  plugins and lists the globals wired to those menus, and MOD_GLOBALS
  below is that list: plugin, editor id, and the id inside the plugin, which
  does not move when the load order does.

  THE VALUES ARE STAFF DATA: game\data\mod-settings.json, carried inside
  gamemode.js as STAFF_DATA. Only the names below with plain numbers are
  taken; a name that is not set there is the mod's own default. Everybody in
  the world gets the same values through an owner-visible property whose
  updateOwner script sets each global on that person's own machine, edge
  triggered on a stamp like the swing and the alert, because updateOwner
  runs every frame.
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var fs = null, path = null;
  try { fs = require('fs'); path = require('path'); } catch (e) { return; }

  function mlog() {
    var a = ['[thornswood mods]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var MOD_SETTINGS_PROPERTY = 'thornswoodModSettings';

  var MOD = {
    // How often the online list is walked for somebody who just came in.
    every: 3000,
    // The longest editor id in the list is 53 characters.
    name: 64,
    // Hotkeys, percentages, multipliers and switches, none near this.
    most: 1e9
  };

  /*
    Written out of Audit-ModMenus.js on 28 September against the shipping
    load order: 31 + 40 + 98 + 6 + 1 = 176. Atlas Map Markers' 98 came out
    with it (#3649): 31 + 40 + 6 + 1 = 78.
  */
  var MOD_GLOBALS = {
    'Apocalypse - Magic of Skyrim.esp': {
      WB_Alteration_ThrummingStone_Global_Delay: 0xa6ec1,
      WB_Alteration_TranasasReversal_Global_XP: 0x98ff9,
      WB_Alteration_Undermine_Global_Mult: 0x98ffc, WB_Alteration_Undermine_Global_XP: 0x98ffb,
      WB_Conjuration_AtronachMark_Global_XP: 0x3ba29,
      WB_Conjuration_ConjureAvengingWraith_Global_Mult: 0x17aaf,
      WB_Conjuration_ConjureDremoraAssassin_Global_Health: 0x1a60d,
      WB_Conjuration_ConjureLich_Global_Cost: 0x1b649,
      WB_Conjuration_ConjureLich_Global_Cost_DualCast: 0x1b64a,
      WB_Destruction_ShockScythe_Global_Threshold: 0x24e48,
      WB_Destruction_Shockbloom_Global_Percentage: 0x2283f,
      WB_Destruction_Shockbloom_Global_XP: 0x3996f, WB_General_Global_XP: 0x43cef,
      WB_Illusion_Counterspell_Global_Percentage: 0x207bd,
      WB_Illusion_EmpathicAgony_Global_XP: 0x321bd, WB_Illusion_Global_AllowNNPC: 0x40bef,
      WB_Illusion_HarrowingDirge_Global_Percentage: 0x20d36,
      WB_Illusion_HarrowingDirge_Global_XP: 0x30c19, WB_Illusion_Lobotomize_Global_Mult2: 0x73b52,
      WB_Illusion_Lobotomize_Global_XP: 0x71ad2, WB_Illusion_MagickaVoid_Global_XP: 0x71ad5,
      WB_Illusion_MimicsCloak_Global_XP: 0x30c1f, WB_Illusion_PaleMoon_Global_Drain: 0x32c8f,
      WB_Illusion_ScreamOfPain_Global_XP: 0x321b9,
      WB_Restoration_Bloodseeker_Global_Mult: 0x71ad7,
      WB_Restoration_Bloodseeker_Global_XP: 0x71ad6,
      WB_Restoration_CullingRune_Global_Threshold: 0x3527a,
      WB_Restoration_CullingRune_Global_XP: 0x35279,
      WB_Restoration_FingerOfDeath_Global_Percentage: 0x1e196,
      WB_Restoration_KingsHeart_Global_EnableCraftingSkills: 0xba90a,
      WB_Restoration_WellingBlood_Global_Threshold: 0x1fcd4
    },
    'AHZmoreHUD.esp': {
      AHZActivationMode: 0x145b4, AHZBottomWidgetRightAligned: 0x10513,
      AHZBottomWidgetScale: 0x1b15b, AHZBottomWidgetXPercent: 0xdf5e,
      AHZBottomWidgetYPercent: 0xdf5f, AHZDisplayDelay: 0x227b9, AHZEffectsWidgetStyle: 0x10fd9,
      AHZEnemyLevelMax: 0x1e72a, AHZEnemyLevelMin: 0x1e72b, AHZHotKey: 0x145b3,
      AHZHotkeyToggles: 0x16604, AHZIconSize: 0x25d94, AHZIngredientsWidgetStyle: 0x10fda,
      AHZInventoryWidgetRightAligned: 0x10514, AHZInventoryWidgetScale: 0x1b15d,
      AHZInventoryWidgetXPercent: 0xffaf, AHZInventoryWidgetYPercent: 0xffb0,
      AHZShowBookSkill: 0x1507a, AHZShowBooksRead: 0x11aa1, AHZShowBottomWidget: 0x9963,
      AHZShowBottomWidgetAlways: 0x242a2, AHZShowEffectsWidget: 0x10fdb,
      AHZShowEnchantmentKnown: 0x1ec8d, AHZShowEnemyHealthStats: 0x24d6c,
      AHZShowEnemyLevel: 0x1d1a5, AHZShowEnemyMagickaMeter: 0x24d68,
      AHZShowEnemyMagickaStats: 0x24d6b, AHZShowEnemySoulLevel: 0x24805,
      AHZShowEnemyStaminaMeter: 0x24d69, AHZShowEnemyStaminaStats: 0x24d6a,
      AHZShowIngredientWidget: 0x22ed, AHZShowInventoryCount: 0xffae,
      AHZShowInventoryCountWithZero: 0x25831, AHZShowTargetWeight: 0x155dd, AHZShowVW: 0x19112,
      AHZShowWeightClass: 0x11aa2, AHZSideWidgetScale: 0x1b15c, AHZSideWidgetXPercent: 0xdf61,
      AHZSideWidgetYPercent: 0xdf60, AHZToggleState: 0x14b17
    },
    'Skyrim Unbound.esp': {
      DelayDragonLevel1: 0x1209c, DelayDragonLevel2: 0x1209d, DelayDragonMax: 0xfae4,
      DelayDragonMin: 0xfae3, UnlockShouts: 0x1209b, WhiterunThanePrerequisite: 0xb8eb5e
    },
    'chfshVariousActions.esp': {
      chfshVAMenuHotkey: 0x539c
    }
  };

  // name -> [plugin, id inside it]. Own properties only, so a name like
  // __proto__ or constructor is never found.
  var BY_NAME = {};
  var TOTAL = 0;
  Object.keys(MOD_GLOBALS).forEach(function (file) {
    Object.keys(MOD_GLOBALS[file]).forEach(function (name) {
      BY_NAME[name] = [file, MOD_GLOBALS[file][name]];
      TOTAL++;
    });
  });
  function known(name) {
    return Object.prototype.hasOwnProperty.call(BY_NAME, name) ? BY_NAME[name] : null;
  }

  /* A plain number and nothing else: no Infinity, no NaN, nothing huge. */
  function usable(v) { return typeof v === 'number' && isFinite(v) && Math.abs(v) <= MOD.most; }

  /*
    The staff table: name -> number. Anything that is not a known name with a
    usable number is dropped and logged, so a hand edit or an older table
    cannot put a stray value on anybody's machine.
  */
  function readTable(doc) {
    var out = {};
    var dropped = [];
    var values = doc && doc.values;
    if (values && typeof values === 'object') {
      Object.keys(values).forEach(function (name) {
        if (known(name) && usable(values[name])) { out[name] = values[name]; }
        else { dropped.push(String(name).slice(0, MOD.name)); }
      });
    }
    if (dropped.length) { mlog('dropped from mod-settings.json:', dropped.join(', ')); }
    return out;
  }

  function tableDoc() {
    // #2873: on a server the file is not beside this one; STAFF_DATA carries it.
    try {
      var root = typeof __dirname === 'string' ? __dirname : (typeof __filename === 'string' ? path.dirname(__filename) : '.');
      return typeof STAFF_DATA !== 'undefined' && STAFF_DATA['mod-settings.json']
        ? JSON.parse(JSON.stringify(STAFF_DATA['mod-settings.json']))
        : JSON.parse(fs.readFileSync(path.join(root, 'data', 'mod-settings.json'), 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) { return null; }
  }

  var table = readTable(tableDoc());
  // One stamp for this load's values: a new load with other values is a new
  // stamp, so everybody's machine sets them again.
  var stamp = Date.now();

  /*
    What goes on the property: the values grouped by plugin, as the id inside
    the plugin and the number, so the script on the client needs no table.
    The same for everybody. Nothing when the table names nothing.
  */
  function payload(at, values) {
    var row = values || table;
    var set = {};
    var n = 0;
    Object.keys(row).forEach(function (name) {
      var where = known(name);
      if (!where || !usable(row[name])) { return; }
      (set[where[0]] = set[where[0]] || []).push([where[1], row[name]]);
      n++;
    });
    return n ? { at: at, set: set } : null;
  }

  /*
    Run on the person's own machine EVERY FRAME for as long as the property
    holds a value (see the note over SWING_PROPERTY), so it is edge triggered
    on v.at: a value that has not changed costs one comparison. The world may
    not be up the first time it runs, so a pass that finds none of the globals
    is tried again a second later, up to thirty times, and then left.
  */
  function putBackScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || !v.at || !v.set) { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodModsAt === v.at) { return; }',
      '    var now = Date.now();',
      '    if (st.thornswoodModsFor !== v.at) { st.thornswoodModsFor = v.at; st.thornswoodModsTries = 0; st.thornswoodModsLast = 0; }',
      '    if (now - (st.thornswoodModsLast || 0) < 1000) { return; }',
      '    st.thornswoodModsLast = now;',
      '    st.thornswoodModsTries = (st.thornswoodModsTries || 0) + 1;',
      '    var sp = ctx.sp;',
      '    var put = 0, miss = 0;',
      '    for (var file in v.set) {',
      '      if (!Object.prototype.hasOwnProperty.call(v.set, file)) { continue; }',
      '      var rows = v.set[file];',
      '      if (!rows || !rows.length) { continue; }',
      '      for (var i = 0; i < rows.length; i++) {',
      '        var id = Number(rows[i] && rows[i][0]);',
      '        var val = Number(rows[i] && rows[i][1]);',
      '        if (!id || !isFinite(val)) { miss++; continue; }',
      '        try {',
      '          var gv = sp.GlobalVariable.from(sp.Game.getFormFromFile(id, String(file)));',
      '          if (gv) { gv.setValue(val); put++; } else { miss++; }',
      '        } catch (e) { miss++; }',
      '      }',
      '    }',
      '    if (put > 0 || st.thornswoodModsTries >= 30) {',
      '      st.thornswoodModsAt = v.at;',
      '      try { sp.printConsole("[thornswood] mod settings set by the server: " + put + " set, " + miss + " not found"); } catch (e) { }',
      '    }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  /*
    Who has been sent this load's values: actor id -> the stamp. Kept on
    globalThis so a hot reload with the same values sends nobody's again, and
    one with other values (a new stamp) sends everybody's.
  */
  if (!g.__thornswoodModSent) { g.__thornswoodModSent = {}; }
  var sent = g.__thornswoodModSent;

  /*
    null when the table names nothing: a character still carrying the values
    kept for them before #9209 (the property is saved with the actor) has
    them taken off, so nothing of theirs is set again.
  */
  function send(actorId, at) {
    var v = payload(at);
    try { mp.set(actorId, MOD_SETTINGS_PROPERTY, v); return !!v; }
    catch (e) { mlog('could not set the property on', actorId.toString(16) + ':', e); return false; }
  }

  /* Once every MOD.every: anybody newly in the world gets the values. */
  function tick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    var here = {};
    for (var i = 0; i < online.length; i++) {
      var actorId = online[i];
      here[actorId] = true;
      if (sent[actorId] === stamp) { continue; }
      sent[actorId] = stamp;
      send(actorId, stamp);
    }
    Object.keys(sent).forEach(function (k) { if (!here[k]) { delete sent[k]; } });
  }

  /*
    A /modset line, which a front plugin from before #9209 sends when a value
    moves. Refused whole: the server sets these. Nothing is said back in the
    chat: nobody typed it.
  */
  function command(pid, actorId, parts) {
    var n = Math.max(0, (parts || []).length - 1);
    mlog('refused /modset from profile', (Number(pid) || 0) + ':', n, 'value(s); mod settings are set by the server');
    return { took: 0, refused: ['mod settings are set by the server'] };
  }

  try {
    mp.makeProperty(MOD_SETTINGS_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: putBackScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  if (g.__thornswoodModTimer) { try { clearInterval(g.__thornswoodModTimer); } catch (e) { } }
  g.__thornswoodModTimer = setInterval(guard('modSettingsTick', tick), MOD.every);

  g.__thornswoodModSettings = {
    MOD: MOD, MOD_GLOBALS: MOD_GLOBALS, MOD_SETTINGS_PROPERTY: MOD_SETTINGS_PROPERTY,
    table: table, readTable: readTable, known: known, usable: usable, payload: payload,
    putBackScript: putBackScript, command: command, tick: tick, sent: sent
  };

  mlog('ready:', TOTAL, 'settings in', Object.keys(MOD_GLOBALS).length, 'menus,',
       Object.keys(table).length, 'set by the server');
})();
// ==== end thornswood mod settings ====

