// ==== thornswood server menu: the engine's panels ====
/*
  THE ESC MENU'S RECIPE, WEAPON DAMAGE AND SPELL DAMAGE TABS, which run on
  the engine's own numbers.

  The bought Server Mechanics package (14 Dec 2026) ships these three as
  server systems (craftingEditorSystem, equipmentBalanceSystem and
  spellDamageSystem) over natives the engine did not have. The fork has them
  now (skymp5-server/cpp/addon/MechanicsApi.cpp and CraftingEditorApi.cpp):
    mp.getSpellDamageCatalog / setSpellDamageOverrides
        the base damage of every spell that hurts, and a value of its own
        for any of them. The server's damage formula scales each effect
        of the spell by it, then the caster's perks and the target's
        resistances as before, and counts a damage over time effect's whole
        duration (the package's fix).
    mp.getEquipmentBaseCatalog / setEquipmentBaseOverrides
        weapon and arrow base damage. Every blow, bash, block and shot reads
        it, and the client puts it on the form too (EquipmentBalanceService),
        so the inventory shows what the server deals.
    mp.getCraftingEditorCatalog / setCraftingEditorOverrides
        a recipe's inputs, output, count, bench and whether it is made at
        all. The server's CraftService matches and makes the edited recipe,
        and the client puts it on the game's record (CraftingEditorService)
        so the crafting menu lists it. The class and profession gate
        (crafting.ts) still answers every craft by its recipe, so an edit is
        laid over the generated recipe table, as Patrick asked.
  This block is the package's three systems, on Thornswood's roles: all
  three are admin tabs (server-menu.ts says who is an admin). A person who
  is not gets no answer at all, as the package does.

  THE PROTOCOL. The page asks with window.skyrimPlatform.sendMessage(type,
  payload); the client's OwnerPanelService sends that as a custom packet,
  which the server hands to mp.onCustomPacket(userId, type, content); the
  answer comes back to the page as a window event named for its type, the
  packet in event.detail. These are the package's own packets:
    ownerPanelSpellDamageQuery {requestId, search, page, onlyChanged}
    ownerPanelSpellDamageSave  {requestId, session, expectedRevision, desc,
                                value | reset: true, search, page, onlyChanged}
      -> ownerPanelSpellDamageState {ok, requestId, session, revision, rows
         [{id, desc, editorId, name, original, value, overridden}], page,
         pages, message}
    ownerPanelEquipmentQuery {requestId, search, page, kind, plugin, onlyChanged}
      -> ownerPanelEquipmentState {ok, requestId, session, revision, rows
         [{id, desc, kind, editorId, name, original, value, overridden,
         changedBy, changedAt}], page, total, plugins}
    ownerPanelEquipmentSave {requestId, session, expectedRevision, desc, kind,
                             value | reset: true, filter}
      -> ownerPanelEquipmentResult {ok, requestId, message, revision}, then a
         fresh ownerPanelEquipmentState for filter
    ownerPanelCraftingQuery {requestId, search, page, plugin, onlyChanged,
                             target: 'choices', choiceKind: item|station|gate}
      -> ownerPanelCraftingState {ok, requestId, session, revision, rows, refs,
         page, total, globals, plugins, history}
         or, for target 'choices', ownerPanelCraftingChoices {ok, requestId, rows}
    ownerPanelCraftingSave {requestId, session, expectedRevision, kind:
                            'recipe', desc, value | reset: true, filter}
      value: {enabled, inputs [{desc, count}], output, count, station,
              gates: null | [desc], replaceNativeConditions?}
      -> ownerPanelCraftingResult {ok, requestId, message, revision}, then a
         fresh ownerPanelCraftingState
  Every refusal is the same answer type with ok false and a message. The
  game's own two: the client asks equipmentBalanceSync and
  craftingEditorSync when it joins, and is sent equipmentBalanceSnapshot
  and craftingEditorSnapshot, again to everybody after each save.

  THE FILES are private/spell-damage.json, private/equipment-balance.json
  and private/crafting-editor.json, the package's own shapes, written whole
  with mp.writeFileWhole. A file that does not read, or names a record the
  load order no longer has, is kept as it is, said in the log and on the tab,
  and the tab saves nothing until it is fixed. The engine's values change
  first and the file second; when the file cannot be written the engine is
  put back, so the two never differ.

  Before the engine has these natives (a server on an older build) each tab
  says so and does nothing; mp.onCustomPacket is still set and harmless.
*/
(function () {
  'use strict';
  var g = globalThis;
  var SPELL_FILE = 'spell-damage.json';
  var EQUIP_FILE = 'equipment-balance.json';
  var CRAFT_FILE = 'crafting-editor.json';
  var SPELL_MAX = 10000, SPELL_PAGE = 24, SPELL_LIMIT = 20000;
  var EQUIP_MAX = 32767, EQUIP_PAGE = 40, EQUIP_CHUNK = 100, EQUIP_LIMIT = 20000;
  var CRAFT_PAGE = 20, CRAFT_CHUNK = 10, CRAFT_LIMIT = 10000;
  var session = (Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)).slice(-12);

  function elog() {
    var a = ['[thornswood server menu engine]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { /* no console: nothing else to say it on */ }
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function has(name) { try { return typeof mp[name] === 'function'; } catch (e) { return false; } }
  function errText(e) { return (e && e.message) ? String(e.message) : String(e); }
  function privFile(name) {
    var priv = 'private';
    try {
      var st = mp.getServerSettings();
      if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; }
    } catch (e) { /* the server's own default folder */ }
    return priv.replace(/[\\/]+$/, '') + '/' + name;
  }
  function fsOf() { try { return (typeof require === 'function') ? require('fs') : null; } catch (e) { return null; } }
  /* The file's JSON; null when there is none; throws when it does not read. */
  function readJson(name) {
    var fs = fsOf();
    if (!fs) { return null; }
    var text;
    try { text = fs.readFileSync(privFile(name), 'utf8'); } catch (e) {
      if (e && e.code === 'ENOENT') { return null; }
      throw e;
    }
    return JSON.parse(String(text).replace(/^\uFEFF/, ''));
  }
  function writeJson(name, doc) {
    var file = privFile(name);
    var fs = fsOf();
    if (fs) { var dir = file.slice(0, file.lastIndexOf('/')); if (dir) { fs.mkdirSync(dir, { recursive: true }); } }
    mp.writeFileWhole(file, JSON.stringify(doc, null, 2));
  }
  function nameOf(id, fallback) {
    try { var s = mp.getLocalizedString(id); if (s) { return String(s); } } catch (e) { /* no string table entry */ }
    return fallback;
  }
  function identity(desc) {
    if (typeof desc !== 'string' || desc.length > 300) { return null; }
    var m = /^([0-9a-f]{1,6}):([^\\/:\x00-\x1f]+\.(?:esm|esp|esl))$/i.exec(desc);
    return m ? { localId: parseInt(m[1], 16), plugin: m[2] } : null;
  }
  function pluginOf(desc) { var i = identity(desc); return i ? i.plugin : ''; }
  function uniqueSorted(list) {
    var seen = {}, out = [];
    list.forEach(function (x) { if (!seen[x]) { seen[x] = true; out.push(x); } });
    return out.sort();
  }
  function int(v, lo, hi) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi; }
  function reqId(content) { return typeof content.requestId === 'string' ? content.requestId.slice(0, 100) : ''; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function lowerHas(text, needle) { return !needle || String(text).toLowerCase().indexOf(needle) !== -1; }

  function send(userId, type, body) {
    var packet = { customPacketType: type };
    for (var k in body) { if (own(body, k)) { packet[k] = body[k]; } }
    packet.customPacketType = type;
    try { if (mp.isConnected(userId)) { mp.sendCustomPacket(userId, JSON.stringify(packet)); } }
    catch (e) { elog('could not send', type, 'to user', userId + ':', errText(e)); }
  }
  function sendRaw(userId, json) {
    try { if (mp.isConnected(userId)) { mp.sendCustomPacket(userId, json); } }
    catch (e) { elog('could not send a snapshot to user', userId + ':', errText(e)); }
  }
  function onlineUsers() {
    var out = [];
    var all = [];
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    for (var i = 0; i < all.length; i++) {
      var u = -1;
      try { u = mp.getUserByActor(all[i]); } catch (e2) { u = -1; }
      if (typeof u === 'number' && u >= 0) { out.push(u); }
    }
    return out;
  }
  /* Who sent it: the profile behind the user's character, and a name for the files. */
  function who(userId) {
    var actorId = 0, pid = 0;
    try { actorId = mp.getUserActor(userId) || 0; } catch (e) { actorId = 0; }
    try { pid = actorId ? (Number(mp.get(actorId, 'profileId')) || 0) : 0; } catch (e2) { pid = 0; }
    var name = '';
    try { name = actorId ? String(mp.getActorName(actorId) || '') : ''; } catch (e3) { name = ''; }
    return { actorId: actorId, pid: pid, name: (name || ('profile ' + pid)).slice(0, 60) };
  }
  function allowed(person, permission) {
    var m = g.__thornswoodServerMenu;
    return !!(m && typeof m.allows === 'function' && person.pid && m.allows(person.pid, permission));
  }
  function staffLog(person, tabLabel, said, detail) {
    var st = g.__thornswoodStaff;
    if (!st || !st.record) { return; }
    try { st.record('settings', person.pid, person.name, 0, '', tabLabel + ': ' + said, 0, detail); }
    catch (e) { elog('could not write the staff log:', errText(e)); }
  }
  /* A person's queries: at most one each 80 ms of a kind, so a held key cannot flood the server. */
  var lastAsk = {};
  function tooSoon(userId, kind, ms) {
    var k = userId + ':' + kind, now = Date.now();
    if (lastAsk[k] && now - lastAsk[k] < ms) { return true; }
    lastAsk[k] = now;
    return false;
  }

  // ============================================================ spell damage
  var spell = { ready: false, error: 'Spell damage needs the engine update first.', catalog: [], byDesc: {},
                overrides: {}, revision: 0 };
  function spellApply(values) {
    var rows = [];
    for (var k in values) { if (own(values, k) && spell.byDesc[k]) { rows.push({ id: spell.byDesc[k].id, value: values[k] }); } }
    mp.setSpellDamageOverrides(rows);
  }
  function spellInit() {
    if (!has('getSpellDamageCatalog') || !has('setSpellDamageOverrides')) { return; }
    spell.engine = true;
    try {
      spell.catalog = mp.getSpellDamageCatalog().map(function (r) {
        return { id: r.id, desc: r.desc, editorId: r.editorId || '', original: r.original,
                 name: nameOf(r.id, r.name || r.editorId || r.desc) };
      }).sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : (a.desc < b.desc ? -1 : 1); });
      spell.byDesc = {};
      spell.catalog.forEach(function (r) { spell.byDesc[r.desc.toLowerCase()] = r; });
      var doc = readJson(SPELL_FILE);
      if (doc) {
        if (doc.version !== 1 || !int(doc.revision, 0, 9007199254740991) || !Array.isArray(doc.entries) ||
            doc.entries.length > SPELL_LIMIT) { throw new Error('its version, revision or entries do not read'); }
        var values = {};
        doc.entries.forEach(function (e) {
          var key = e && typeof e.desc === 'string' ? e.desc.toLowerCase() : '';
          if (!spell.byDesc[key]) { throw new Error('it names a spell the load order does not have (' + (e && e.desc) + ')'); }
          if (typeof e.value !== 'number' || !isFinite(e.value) || e.value < 0 || e.value > SPELL_MAX || own(values, key)) {
            throw new Error('a value for ' + e.desc + ' does not read');
          }
          values[key] = e.value;
        });
        spell.overrides = values;
        spell.revision = doc.revision;
      }
      spellApply(spell.overrides);
      spell.ready = true;
      spell.error = '';
      elog('spell damage:', spell.catalog.length, 'spells,', Object.keys(spell.overrides).length, 'set, revision', spell.revision);
    } catch (e) {
      spell.error = 'The spell damage file is refused (' + errText(e) + ') and kept as it was. Saving is off until it is fixed.';
      elog(spell.error);
    }
  }
  function spellPacket(userId, type, content) {
    var person = who(userId);
    if (!allowed(person, 'panel.spellDamage')) { return; }
    var requestId = reqId(content);
    var saving = type === 'ownerPanelSpellDamageSave';
    if (!saving && tooSoon(userId, 'spell', 80)) { return; }
    try {
      if (!spell.ready) { throw new Error(spell.error); }
      var message = '';
      if (saving) {
        if (content.session !== session || content.expectedRevision !== spell.revision) {
          throw new Error('Settings have changed. Refresh and try again.');
        }
        var key = typeof content.desc === 'string' ? content.desc.toLowerCase() : '';
        var row = spell.byDesc[key];
        if (!row) { throw new Error('That spell is not in the load order.'); }
        var reset = content.reset === true;
        if (!reset && (typeof content.value !== 'number' || !isFinite(content.value) || content.value < 0 || content.value > SPELL_MAX)) {
          throw new Error('Damage is from 0 to ' + SPELL_MAX + '.');
        }
        var next = clone(spell.overrides);
        var before = own(next, key) ? next[key] : row.original;
        if (reset) { delete next[key]; } else { next[key] = content.value; }
        if (Object.keys(next).length > SPELL_LIMIT) { throw new Error('The spell damage list is full.'); }
        spellApply(next);
        try {
          writeJson(SPELL_FILE, { version: 1, revision: spell.revision + 1,
            entries: Object.keys(next).map(function (k) { return { desc: spell.byDesc[k].desc, value: next[k] }; }),
            changedBy: person.name, changedByProfile: person.pid, changedAt: new Date().toISOString() });
        } catch (we) {
          spellApply(spell.overrides);
          elog('could not write', SPELL_FILE + ':', errText(we));
          throw new Error('The server could not keep the setting, so nothing changed. The server log says why.');
        }
        spell.overrides = next;
        spell.revision++;
        var after = reset ? row.original : content.value;
        staffLog(person, 'Spell damage', row.name + ' ' + before + ' to ' + after + (reset ? ' (its own)' : ''),
                 { tab: 'spellDamage', revision: spell.revision, desc: row.desc });
        elog(person.name, '(profile ' + person.pid + ') set', row.name, row.desc, 'to', after, 'revision', spell.revision);
        message = 'Spell damage saved.';
      }
      var needle = typeof content.search === 'string' ? content.search.slice(0, 100).trim().toLowerCase() : '';
      var matches = spell.catalog.filter(function (r) {
        var k = r.desc.toLowerCase();
        return (!content.onlyChanged || own(spell.overrides, k)) &&
          lowerHas(r.name + ' ' + r.editorId + ' ' + k + ' 0x' + r.id.toString(16), needle);
      });
      var pages = Math.max(1, Math.ceil(matches.length / SPELL_PAGE));
      var page = int(content.page, 0, 1e9) ? Math.min(pages - 1, content.page) : 0;
      var rows = matches.slice(page * SPELL_PAGE, (page + 1) * SPELL_PAGE).map(function (r) {
        var k = r.desc.toLowerCase();
        return { id: r.id, desc: r.desc, editorId: r.editorId, name: r.name, original: r.original,
                 value: own(spell.overrides, k) ? spell.overrides[k] : r.original, overridden: own(spell.overrides, k) };
      });
      send(userId, 'ownerPanelSpellDamageState', { ok: true, requestId: requestId, session: session, revision: spell.revision,
        rows: rows, page: page, pages: pages, message: message });
    } catch (e) {
      send(userId, 'ownerPanelSpellDamageState', { ok: false, requestId: requestId, message: errText(e) });
    }
  }

  // ======================================================= weapon damage
  var equip = { ready: false, error: 'Weapon damage needs the engine update first.', catalog: [], byDesc: {},
                state: { version: 1, revision: 0, entries: [] }, snapshots: [], extended: [], extendedUsers: {} };
  function equipApply(entries) {
    mp.setEquipmentBaseOverrides(entries.map(function (e) {
      return { id: equip.byDesc[e.desc.toLowerCase()].id, kind: e.kind, value: e.value };
    }));
  }
  function snapshotPackets(type, sess, revision, entries, chunk, extra) {
    var count = Math.max(1, Math.ceil(entries.length / chunk));
    var out = [];
    for (var i = 0; i < count; i++) {
      var p = { customPacketType: type, session: sess, revision: revision, index: i, count: count,
                entries: entries.slice(i * chunk, (i + 1) * chunk) };
      for (var k in extra) { if (own(extra, k)) { p[k] = extra[k]; } }
      out.push(JSON.stringify(p));
    }
    return out;
  }
  function equipBuild() {
    var entries = equip.state.entries.map(function (e) { return { desc: e.desc, kind: e.kind, value: e.value }; });
    // An older client knows weapons only; the one that asks for more gets arrows too.
    equip.snapshots = snapshotPackets('equipmentBalanceSnapshot', session, equip.state.revision,
      entries.filter(function (e) { return e.kind === 'WEAP'; }), EQUIP_CHUNK, {});
    equip.extended = snapshotPackets('equipmentBalanceSnapshot', session + ':forms', equip.state.revision,
      entries, EQUIP_CHUNK, { extended: true });
  }
  function equipSync(userId) {
    if (!equip.ready) { return; }
    (equip.extendedUsers[userId] ? equip.extended : equip.snapshots).forEach(function (j) { sendRaw(userId, j); });
  }
  function equipInit() {
    if (!has('getEquipmentBaseCatalog') || !has('setEquipmentBaseOverrides')) { return; }
    equip.engine = true;
    try {
      equip.catalog = mp.getEquipmentBaseCatalog().filter(function (r) { return r.kind === 'WEAP' || r.kind === 'AMMO'; })
        .map(function (r) {
          return { id: r.id, desc: r.desc, kind: r.kind, editorId: r.editorId || '', original: r.original,
                   name: nameOf(r.id, r.name || r.editorId || r.desc) };
        }).sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      equip.byDesc = {};
      equip.catalog.forEach(function (r) { equip.byDesc[r.desc.toLowerCase()] = r; });
      var doc = readJson(EQUIP_FILE);
      if (doc) {
        if (doc.version !== 1 || !int(doc.revision, 0, 9007199254740991) || !Array.isArray(doc.entries) ||
            doc.entries.length > EQUIP_LIMIT) { throw new Error('its version, revision or entries do not read'); }
        var seen = {};
        doc.entries.forEach(function (e) {
          var row = e && typeof e.desc === 'string' ? equip.byDesc[e.desc.toLowerCase()] : null;
          if (!row || row.kind !== e.kind || !int(e.value, 0, EQUIP_MAX) || seen[row.desc]) {
            throw new Error('it names an item the load order does not have, or a value that does not read (' + (e && e.desc) + ')');
          }
          e.desc = row.desc;
          seen[row.desc] = true;
        });
        equip.state = doc;
      }
      equipApply(equip.state.entries);
      equipBuild();
      equip.ready = true;
      equip.error = '';
      onlineUsers().forEach(equipSync);
      elog('weapon damage:', equip.catalog.length, 'items,', equip.state.entries.length, 'set, revision', equip.state.revision);
    } catch (e) {
      equip.error = 'The weapon damage file is refused (' + errText(e) + ') and kept as it was. Saving is off until it is fixed.';
      elog(equip.error);
    }
  }
  function equipQuery(userId, content) {
    var needle = typeof content.search === 'string' ? content.search.slice(0, 100).trim().toLowerCase() : '';
    var plugin = typeof content.plugin === 'string' ? content.plugin.toLowerCase() : '';
    var over = {};
    equip.state.entries.forEach(function (e) { over[e.desc] = e; });
    var rows = equip.catalog.filter(function (r) {
      return (!content.kind || r.kind === content.kind) && (!plugin || pluginOf(r.desc).toLowerCase() === plugin) &&
        (!content.onlyChanged || own(over, r.desc)) &&
        lowerHas(r.name + ' ' + r.editorId + ' ' + r.desc + ' ' + r.id.toString(16), needle);
    });
    var last = Math.max(0, Math.ceil(rows.length / EQUIP_PAGE) - 1);
    var page = int(content.page, 0, 1e9) ? Math.min(last, content.page) : 0;
    send(userId, 'ownerPanelEquipmentState', { ok: true, requestId: reqId(content), session: session,
      revision: equip.state.revision, page: page, total: rows.length,
      plugins: uniqueSorted(equip.catalog.map(function (r) { return pluginOf(r.desc); })),
      rows: rows.slice(page * EQUIP_PAGE, (page + 1) * EQUIP_PAGE).map(function (r) {
        var o = own(over, r.desc) ? over[r.desc] : null;
        return { id: r.id, desc: r.desc, kind: r.kind, editorId: r.editorId, name: r.name, original: r.original,
                 value: o ? o.value : r.original, overridden: !!o, changedBy: o ? o.changedBy : undefined,
                 changedAt: o ? o.changedAt : undefined };
      }) });
  }
  function equipPacket(userId, type, content) {
    if (type === 'equipmentBalanceSync') {
      var upgrade = content.extended === true && !equip.extendedUsers[userId];
      if (upgrade) { equip.extendedUsers[userId] = true; }
      if (!upgrade && tooSoon(userId, 'equipSync', 2000)) { return; }
      equipSync(userId);
      return;
    }
    var person = who(userId);
    if (!allowed(person, 'panel.equipment')) { return; }
    var saving = type === 'ownerPanelEquipmentSave';
    try {
      if (!equip.ready) { throw new Error(equip.error); }
      if (!saving) { if (!tooSoon(userId, 'equip', 80)) { equipQuery(userId, content); } return; }
      if (content.session !== session || content.expectedRevision !== equip.state.revision) {
        throw new Error('Another admin changed the settings. Refresh the list and save again.');
      }
      var row = identity(content.desc) ? equip.byDesc[content.desc.toLowerCase()] : null;
      if (!row || row.kind !== content.kind) { throw new Error('That item is not in the load order.'); }
      var reset = content.reset === true;
      if (!reset && !int(content.value, 0, EQUIP_MAX)) { throw new Error('Enter a whole number from 0 to ' + EQUIP_MAX + '.'); }
      var before = row.original;
      var entries = equip.state.entries.filter(function (e) {
        if (e.desc === row.desc) { before = e.value; return false; }
        return true;
      });
      if (!reset) {
        entries.push({ desc: row.desc, kind: row.kind, value: content.value, changedBy: person.name,
                       changedAt: new Date().toISOString() });
      }
      if (entries.length > EQUIP_LIMIT) { throw new Error('The weapon damage list is full.'); }
      var next = { version: 1, revision: equip.state.revision + 1, entries: entries };
      equipApply(entries);
      try { writeJson(EQUIP_FILE, next); } catch (we) {
        equipApply(equip.state.entries);
        elog('could not write', EQUIP_FILE + ':', errText(we));
        throw new Error('The server could not keep the setting, so nothing changed. The server log says why.');
      }
      equip.state = next;
      equipBuild();
      onlineUsers().forEach(equipSync);
      var after = reset ? row.original : content.value;
      staffLog(person, 'Weapon damage', row.name + ' ' + before + ' to ' + after + (reset ? ' (its own)' : ''),
               { tab: 'equipment', revision: next.revision, desc: row.desc });
      elog(person.name, '(profile ' + person.pid + ') set', row.name, row.desc, 'to', after, 'revision', next.revision);
      send(userId, 'ownerPanelEquipmentResult', { ok: true, requestId: reqId(content), revision: next.revision,
        message: 'Saved, and sent to everybody in the world.' });
      var filter = (content.filter && typeof content.filter === 'object') ? content.filter : {};
      filter.requestId = content.requestId;
      equipQuery(userId, filter);
    } catch (e) {
      send(userId, saving ? 'ownerPanelEquipmentResult' : 'ownerPanelEquipmentState',
           { ok: false, requestId: reqId(content), message: errText(e) });
    }
  }

  // ============================================================ recipes
  var craft = { ready: false, error: 'The recipe editor needs the engine update first.', rows: [], byKey: {},
                choices: [], byDesc: {}, state: { version: 1, revision: 0, entries: [], history: [] }, snapshots: [] };
  function craftKey(kind, desc) { return kind + ':' + String(desc).toLowerCase(); }
  function canonical(desc, type) {
    var row = typeof desc === 'string' ? craft.byDesc[desc.toLowerCase()] : null;
    var ok = row && (type === 'station' ? row.kind === 'KYWD' : type === 'gate' ? row.kind === 'GLOB'
      : ['KYWD', 'GLOB', 'MGEF'].indexOf(row.kind) === -1);
    if (!ok) { throw new Error('Could not find that ' + (type === 'item' ? 'item' : type === 'station' ? 'bench' : 'perk gate') + ' in the load order (' + desc + ').'); }
    return row.desc;
  }
  function craftValid(entry) {
    var v = entry && entry.value;
    if (!entry || entry.kind !== 'recipe' || !identity(entry.desc) || !v || typeof v !== 'object' ||
        typeof v.enabled !== 'boolean' || !int(v.count, 1, 65535) || !Array.isArray(v.inputs) ||
        v.inputs.length < 1 || v.inputs.length > 32 ||
        !(v.gates === null || (Array.isArray(v.gates) && v.gates.length <= 16)) ||
        !(v.replaceNativeConditions === undefined || (v.replaceNativeConditions === true && Array.isArray(v.gates) && v.gates.length > 0))) {
      throw new Error('That recipe does not read.');
    }
    var row = craft.byKey[craftKey(entry.kind, entry.desc)];
    if (!row) { throw new Error('That recipe is not in the load order.'); }
    var seen = {};
    var value = {
      enabled: v.enabled, count: v.count,
      inputs: v.inputs.map(function (i) {
        if (!i || !int(i.count, 1, 100000)) { throw new Error('An ingredient count is from 1 to 100000.'); }
        var d = canonical(i.desc, 'item');
        if (seen[d]) { throw new Error('An ingredient is listed twice.'); }
        seen[d] = true;
        return { desc: d, count: i.count };
      }),
      output: canonical(v.output, 'item'), station: canonical(v.station, 'station'), gates: null
    };
    if (seen[value.output]) { throw new Error('A recipe cannot use what it makes.'); }
    var bench = craft.byDesc[value.station.toLowerCase()].id & 0xffffff;
    if (bench === 0xadb78 || bench === 0x88108) { throw new Error('The armour table and the grindstone are not recipe benches.'); }
    if (v.gates !== null) {
      if (!row.gateEditable && v.replaceNativeConditions !== true) {
        throw new Error('This recipe has conditions of its own: confirm that the gates replace them.');
      }
      var gs = {};
      value.gates = v.gates.map(function (d) {
        var c = canonical(d, 'gate');
        if (gs[c]) { throw new Error('A gate is listed twice.'); }
        gs[c] = true;
        return c;
      });
      if (v.replaceNativeConditions === true) { value.replaceNativeConditions = true; }
    }
    return { desc: row.desc, kind: 'recipe', value: value };
  }
  function craftApply(entries) {
    var id = function (d) { return craft.byDesc[d.toLowerCase()].id; };
    mp.setCraftingEditorOverrides(JSON.stringify({ recipes: entries.map(function (e) {
      var v = e.value;
      var r = { id: craft.byKey[craftKey(e.kind, e.desc)].id, enabled: v.enabled, count: v.count, output: id(v.output),
                station: id(v.station), inputs: v.inputs.map(function (i) { return { id: id(i.desc), count: i.count }; }),
                gates: v.gates ? v.gates.map(id) : null };
      if (v.replaceNativeConditions) { r.replaceNativeConditions = true; }
      return r;
    }) }));
  }
  function craftBuild() {
    craft.snapshots = snapshotPackets('craftingEditorSnapshot', session, craft.state.revision,
      craft.state.entries.map(function (e) { return { desc: e.desc, kind: e.kind, value: e.value }; }), CRAFT_CHUNK, {});
  }
  function craftSync(userId) {
    if (!craft.ready) { return; }
    craft.snapshots.forEach(function (j) { sendRaw(userId, j); });
  }
  function craftInit() {
    if (!has('getCraftingEditorCatalog') || !has('setCraftingEditorOverrides')) { return; }
    craft.engine = true;
    try {
      var catalog = JSON.parse(mp.getCraftingEditorCatalog());
      craft.choices = catalog.choices.map(function (c) {
        c.name = nameOf(c.id, c.name || c.editorId || c.desc);
        return c;
      });
      craft.byDesc = {};
      craft.choices.forEach(function (c) { craft.byDesc[c.desc.toLowerCase()] = c; });
      catalog.rows.forEach(function (r) {
        if (r.kind === 'global') { r.kind = 'GLOB'; craft.byDesc[r.desc.toLowerCase()] = r; }
      });
      craft.rows = catalog.rows.filter(function (r) { return r.kind === 'recipe'; });
      craft.byKey = {};
      craft.rows.forEach(function (r) {
        r.name = nameOf(r.productId || r.id, r.name || r.editorId || r.desc);
        craft.byKey[craftKey(r.kind, r.desc)] = r;
      });
      craft.rows.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      var doc = readJson(CRAFT_FILE);
      if (doc) {
        if (doc.version !== 1 || !int(doc.revision, 0, 9007199254740991) || !Array.isArray(doc.entries) ||
            doc.entries.length > CRAFT_LIMIT || !Array.isArray(doc.history) || doc.history.length > 100) {
          throw new Error('its version, revision, entries or history do not read');
        }
        var seen = {};
        doc.entries.forEach(function (e) {
          var v = craftValid(e);
          var k = craftKey(v.kind, v.desc);
          if (seen[k]) { throw new Error('it lists ' + v.desc + ' twice'); }
          seen[k] = true;
          e.desc = v.desc;
          e.value = v.value;
        });
        craft.state = doc;
      }
      craftApply(craft.state.entries);
      craftBuild();
      craft.ready = true;
      craft.error = '';
      onlineUsers().forEach(craftSync);
      elog('recipes:', craft.rows.length, 'recipes,', craft.state.entries.length, 'edited, revision', craft.state.revision);
    } catch (e) {
      craft.error = 'The recipe file is refused (' + errText(e) + ') and kept as it was. Saving is off until it is fixed.';
      elog(craft.error);
    }
  }
  function craftQuery(userId, content) {
    var needle = typeof content.search === 'string' ? content.search.slice(0, 100).trim().toLowerCase() : '';
    var match = function (r) { return lowerHas(r.name + ' ' + (r.editorId || '') + ' ' + r.desc, needle); };
    if (content.target === 'choices') {
      var list = [];
      if (content.choiceKind === 'gate') {
        for (var k in craft.byDesc) { if (own(craft.byDesc, k) && craft.byDesc[k].kind === 'GLOB') { list.push(craft.byDesc[k]); } }
      } else if (content.choiceKind === 'station') {
        list = craft.choices.filter(function (c) { return c.kind === 'KYWD' && /craft|cook|loom|forge|smelt|tann|bench/i.test(c.editorId || ''); });
      } else {
        list = craft.choices.filter(function (c) { return ['KYWD', 'GLOB', 'MGEF'].indexOf(c.kind) === -1; });
      }
      send(userId, 'ownerPanelCraftingChoices', { ok: true, requestId: reqId(content),
        rows: list.filter(match).slice(0, 40).map(function (c) {
          return { desc: c.desc, id: c.id, name: c.name, editorId: c.editorId, kind: c.kind };
        }) });
      return;
    }
    var over = {};
    craft.state.entries.forEach(function (e) { over[craftKey(e.kind, e.desc)] = e; });
    var plugin = typeof content.plugin === 'string' ? content.plugin.toLowerCase() : '';
    function ownership(r) {
      var author = typeof craftRow === 'function' ? craftRow(r.desc) : null;
      return author && author.owner ? author.owner : 'Other';
    }
    var profession = typeof content.profession === 'string' ? content.profession : '';
    var filtered = craft.rows.filter(function (r) {
      if (plugin && pluginOf(r.desc).toLowerCase() !== plugin) { return false; }
      if (content.onlyChanged && !own(over, craftKey(r.kind, r.desc))) { return false; }
      if (profession && ownership(r) !== profession) { return false; }
      if (content.onlyAmmo) {
        var changed = over[craftKey(r.kind, r.desc)];
        var output = (changed ? changed.value : r.original).output;
        var record = craft.byDesc[String(output).toLowerCase()];
        if (!record || record.kind !== 'AMMO') return false;
      }
      return match(r);
    });
    var last = Math.max(0, Math.ceil(filtered.length / CRAFT_PAGE) - 1);
    var page = int(content.page, 0, 1e9) ? Math.min(last, content.page) : 0;
    var rows = filtered.slice(page * CRAFT_PAGE, (page + 1) * CRAFT_PAGE).map(function (r) {
      var o = over[craftKey(r.kind, r.desc)];
      return { id: r.id, desc: r.desc, kind: r.kind, editorId: r.editorId, name: r.name, original: r.original,
               profession: ownership(r),
               value: o ? o.value : r.original, overridden: !!o, gateEditable: !!r.gateEditable,
               canReplaceNativeConditions: !!r.canReplaceNativeConditions, sourceGates: r.sourceGates || [],
               changedBy: o ? o.changedBy : undefined, changedAt: o ? o.changedAt : undefined };
    });
    var refs = {};
    rows.forEach(function (r) {
      [r.value, r.original].forEach(function (v) {
        [v.output, v.station].concat(v.inputs.map(function (i) { return i.desc; }), v.gates || []).forEach(function (d) {
          var c = craft.byDesc[String(d).toLowerCase()];
          refs[d] = c ? c.name : d;
        });
      });
    });
    var globals = [];
    for (var gk in craft.byDesc) {
      if (own(craft.byDesc, gk) && craft.byDesc[gk].kind === 'GLOB') { globals.push({ desc: craft.byDesc[gk].desc, name: craft.byDesc[gk].editorId }); }
    }
    send(userId, 'ownerPanelCraftingState', { ok: true, requestId: reqId(content), session: session,
      revision: craft.state.revision, rows: rows, refs: refs, page: page, total: filtered.length, globals: globals,
      plugins: uniqueSorted(craft.rows.map(function (r) { return pluginOf(r.desc); })),
      professions: uniqueSorted(craft.rows.map(ownership)),
      history: craft.state.history.slice(-20).reverse() });
  }
  function craftPacket(userId, type, content) {
    if (type === 'craftingEditorSync') {
      if (!tooSoon(userId, 'craftSync', 2000)) { craftSync(userId); }
      return;
    }
    var person = who(userId);
    if (!allowed(person, 'panel.crafting')) { return; }
    var saving = type === 'ownerPanelCraftingSave';
    try {
      if (!craft.ready) { throw new Error(craft.error); }
      if (!saving) {
        if (!tooSoon(userId, 'craft:' + (content.target === 'choices' ? 'choices' : 'rows'), 80)) { craftQuery(userId, content); }
        return;
      }
      if (content.session !== session || content.expectedRevision !== craft.state.revision) {
        throw new Error('Another admin changed the recipes. Refresh and save again.');
      }
      var row = craft.byKey[craftKey(String(content.kind), String(content.desc))];
      if (!row) { throw new Error('Could not find that recipe.'); }
      var key = craftKey(row.kind, row.desc);
      var before = null;
      var entries = craft.state.entries.filter(function (e) {
        if (craftKey(e.kind, e.desc) === key) { before = e; return false; }
        return true;
      });
      var at = new Date().toISOString();
      var after = null;
      if (content.reset !== true) {
        var v = craftValid({ desc: row.desc, kind: row.kind, value: content.value });
        after = { desc: v.desc, kind: v.kind, value: v.value, changedBy: person.name, changedAt: at };
        entries.push(after);
      }
      if (entries.length > CRAFT_LIMIT) { throw new Error('The recipe edit list is full.'); }
      var revision = craft.state.revision + 1;
      var next = { version: 1, revision: revision, entries: entries,
                   history: craft.state.history.concat([{ revision: revision, desc: row.desc, kind: row.kind,
                     before: before, after: after, by: person.name, at: at }]).slice(-100) };
      craftApply(entries);
      try { writeJson(CRAFT_FILE, next); } catch (we) {
        craftApply(craft.state.entries);
        elog('could not write', CRAFT_FILE + ':', errText(we));
        throw new Error('The server could not keep the recipe, so nothing changed. The server log says why.');
      }
      craft.state = next;
      craftBuild();
      onlineUsers().forEach(craftSync);
      staffLog(person, 'Recipes', row.name + (after ? (after.value.enabled ? ' edited' : ' turned off') : ' put back as its plugin has it'),
               { tab: 'crafting', revision: revision, desc: row.desc });
      elog(person.name, '(profile ' + person.pid + ')', after ? 'edited' : 'reset', 'recipe', row.name, row.desc, 'revision', revision);
      send(userId, 'ownerPanelCraftingResult', { ok: true, requestId: reqId(content), revision: revision,
        message: 'Saved, and sent to everybody in the world. A crafting menu already open shows it once it is opened again.' });
      var filter = (content.filter && typeof content.filter === 'object') ? content.filter : {};
      filter.requestId = content.requestId;
      craftQuery(userId, filter);
    } catch (e) {
      send(userId, saving ? 'ownerPanelCraftingResult' : (content.target === 'choices' ? 'ownerPanelCraftingChoices' : 'ownerPanelCraftingState'),
           { ok: false, requestId: reqId(content), message: errText(e) });
    }
  }

  // ======================================================= the packets
  /*
    mp.onCustomPacket is the engine's one door for a client's custom packets
    to the gamemode (skymp5-server/ts/index.ts). Other blocks add a handler
    for their types to g.__thornswoodCustomPackets rather than set it again.
  */
  var handlers = g.__thornswoodCustomPackets = g.__thornswoodCustomPackets || {};
  ['ownerPanelSpellDamageQuery', 'ownerPanelSpellDamageSave'].forEach(function (t) { handlers[t] = spellPacket; });
  ['equipmentBalanceSync', 'ownerPanelEquipmentQuery', 'ownerPanelEquipmentSave'].forEach(function (t) { handlers[t] = equipPacket; });
  ['craftingEditorSync', 'ownerPanelCraftingQuery', 'ownerPanelCraftingSave'].forEach(function (t) { handlers[t] = craftPacket; });
  mp.onCustomPacket = guard('onCustomPacket', function (userId, type, content) {
    var h = own(handlers, type) ? handlers[type] : null;
    if (!h) { return; }
    h(userId, type, (content && typeof content === 'object') ? content : {});
  });

  spellInit();
  equipInit();
  craftInit();

  var menu = g.__thornswoodServerMenu;
  if (menu && menu.TABS) {
    var states = { spellDamage: spell, equipment: equip, crafting: craft };
    menu.TABS.forEach(function (t) {
      if (!own(states, t.key)) { return; }
      // Without the natives the tab keeps server-menu.ts's own words.
      if (!states[t.key].engine) { return; }
      t.ready = states[t.key].ready;
      t.via = 'panel';
      t.needs = states[t.key].ready ? '' : states[t.key].error;
    });
  }
  g.__thornswoodServerMenuEngine = {
    session: session, spell: spell, equip: equip, craft: craft, handlers: handlers,
    spellPacket: spellPacket, equipPacket: equipPacket, craftPacket: craftPacket
  };
})();
// ==== end thornswood server menu: the engine's panels ====
