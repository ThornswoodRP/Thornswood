// ==== thornswood staff player base rules ====
(function () {
  'use strict';
  var g = globalThis;
  var fields = [
    ['health', 'Health', 1, 10000], ['stamina', 'Stamina', 1, 10000],
    ['magicka', 'Magicka', 1, 10000], ['healRate', 'Health regeneration', 0, 100],
    ['staminaRate', 'Stamina regeneration', 0, 100], ['magickaRate', 'Magicka regeneration', 0, 100]
  ];
  var movementFields=[['carryWeight','Carry weight',0,10000],['speedMult','Move speed',1,1000]];
  function movementReady(){var c=g.__thornswoodCharacter;return !!(c&&c.supportsPlayerBaseMovement===true&&'supportsPlayerBaseMovement' in mp&&typeof mp.supportsPlayerBaseMovement==='function'&&mp.supportsPlayerBaseMovement());}
  function activeFields(){return movementReady()?fields.concat(movementFields):fields;}
  var file = require('path').join((mp.getServerSettings() || {}).privDir || 'private', 'player-base-rules.json');
  var state = {version:1, revision:0, rows:[]};
  var error = '', initialized = false;
  function log(text, cause) { console.log('[player base rules] ' + text, String(cause || '')); }
  function own(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }
  function object(obj) { return !!obj && typeof obj === 'object' && !Array.isArray(obj); }
  function nativeReady() {
    var c = g.__thornswoodCharacter;
    return 'getPlayerBaseCatalog' in mp && 'setPlayerBaseOverrides' in mp && typeof mp.getPlayerBaseCatalog === 'function' && typeof mp.setPlayerBaseOverrides === 'function' &&
      !!(c && typeof c.refreshPlayerBase === 'function');
  }
  function allowed(pid) {
    var policy = g.__thornswoodStaffPermissions, roles = g.__thornswoodCommandRoles;
    return policy ? policy.allows(pid, 'rules', 'admin') : !!(roles && roles.admin && roles.admin(pid));
  }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function catalog() { return mp.getPlayerBaseCatalog(); }
  function validRows(rows, known) {
    if (!Array.isArray(rows) || rows.length > known.size + 1) return false;
    var seen = new Set();
    return rows.every(function (row) {
      if (!object(row) || Object.keys(row).length !== 2 || typeof row.desc !== 'string' ||
          (row.desc !== '*' && !known.has(row.desc)) || seen.has(row.desc) || !object(row.value) || !Object.keys(row.value).length) return false;
      seen.add(row.desc);
      return Object.keys(row.value).every(function (key) {
        var field = activeFields().find(f => f[0] === key), value = row.value[key];
        return !!field && typeof value === 'number' && Number.isFinite(value) && value >= field[2] && value <= field[3];
      });
    });
  }
  function initialize() {
    if (initialized || !nativeReady()) return;
    initialized = true;
    try {
      var saved;
      try { saved = JSON.parse(require('fs').readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; saved = state; }
      var known = new Set(catalog().races.map(r => r.desc));
      if (!object(saved) || saved.version !== 1 || !Number.isSafeInteger(saved.revision) || saved.revision < 0 || !validRows(saved.rows, known)) {
        throw Error('Invalid player base revision or descriptor');
      }
      mp.setPlayerBaseOverrides(saved.rows);
      state = saved;
    } catch (e) {
      error = 'Player base settings could not be loaded. Saving is disabled.';
      log(error, e);
    }
  }
  function refreshPlayers() {
    var c = g.__thornswoodCharacter;
    (mp.get(0, 'onlinePlayers') || []).forEach(function (actor) {
      try { c.refreshPlayerBase(actor); }
      catch (e) { log('Owner base refresh failed for ' + Number(actor).toString(16), e); }
    });
  }
  function view(pid) {
    if (!allowed(pid) || !nativeReady()) return null;
    initialize();
    var data;
    try { data = catalog(); }
    catch (e) { log('Could not read native catalogue', e); return null; }
    return { revision:state.revision, error:error, fields:activeFields().map(f => ({key:f[0],label:f[1],min:f[2],max:f[3]})),
      global: data.global, races: data.races.map(r => ({desc:r.desc, name:r.editorId || r.desc, original:r.original,value:r.value,overrides:r.overrides})) };
  }
  function save(pid, me, revision, edits) {
    if (!allowed(pid) || !nativeReady()) return {ok:false, why:'Player base access is unavailable.'};
    initialize();
    if (error) return {ok:false, why:error};
    if (revision !== state.revision) return {ok:false, why:'Settings changed. Refresh before saving.'};
    var known = new Set(catalog().races.map(r => r.desc));
    if (!Array.isArray(edits) || !edits.length || edits.length > 500) return {ok:false, why:'Invalid player base changes.'};
    var next = copy(state), rows = new Map(next.rows.map(r => [r.desc,r.value])), seen = new Set(), changes = [];
    for (var edit of edits) {
      if (!Array.isArray(edit) || edit.length !== 3) return {ok:false, why:'Invalid player base change.'};
      var [desc,key,value] = edit, field = activeFields().find(f => f[0] === key), id = JSON.stringify([desc,key]);
      if ((desc !== '*' && !known.has(desc)) || !field || seen.has(id) ||
          (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < field[2] || value > field[3]))) {
        return {ok:false, why:'Invalid race or base value.'};
      }
      seen.add(id);
      var row = rows.get(desc) || {}, previous = own(row,key) ? row[key] : null;
      if (value === previous) continue;
      if (value === null) delete row[key]; else row[key] = value;
      if (Object.keys(row).length) rows.set(desc,row); else rows.delete(desc);
      changes.push(desc + ' ' + key + ': ' + (previous === null ? 'default' : previous) + ' to ' + (value === null ? 'default' : value));
    }
    if (!changes.length) return {ok:true};
    next.rows = Array.from(rows, function (pair) { return {desc:pair[0],value:pair[1]}; });
    next.revision++;
    if (!validRows(next.rows, known) || !allowed(pid)) return {ok:false, why:'Invalid change or access ended.'};
    // Native validation/installation is a synchronous atomic replacement. If
    // the durable write fails, put the last committed map back before a tick.
    try { mp.setPlayerBaseOverrides(next.rows); }
    catch (e) { log('Native rejected settings', e); return {ok:false, why:'The engine refused those settings.'}; }
    try { mp.writeFileWhole(file, JSON.stringify(next,null,2)); }
    catch (e) {
      log('Settings write failed', e);
      try { mp.setPlayerBaseOverrides(state.rows); }
      catch (rollback) { error = 'Player base rollback failed. Saving is disabled.'; log(error, rollback); }
      return {ok:false, why:error || 'The server could not save the settings.'};
    }
    state = next;
    var staff = g.__thornswoodStaff;
    if (staff && staff.record) changes.forEach(function (change) {
      try { staff.record('settings',pid,me,0,'',change,0,{tab:'player-base',revision:state.revision}); }
      catch (e) { log('Could not audit committed settings', e); }
    });
    refreshPlayers();
    return {ok:true};
  }
  initialize();
  g.__thornswoodPlayerBaseRules = {view:view,save:save,allowed:allowed};
})();
// ==== end thornswood staff player base rules ====
