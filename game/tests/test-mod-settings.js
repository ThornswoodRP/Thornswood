// test-mod-settings.js
//
// Mod settings are set by the server, the same for everybody, and nobody
// changes them in the game. Issues #488 and #9209.
//
// WHY. Patrick, 16 December 2026: no mod settings menu for anybody, staff
// included; the server sets them. Until then (#488) each character's choices
// in the classic SkyUI menus came in as /modset lines from the front plugin
// and were kept in private\mod-settings.json. Now the values are staff data,
// game\data\mod-settings.json carried inside gamemode.js, and go to everybody
// through an owner-visible property; a /modset line is refused.
//
// This cuts the mod settings block out of gamemode.js and runs it against a
// stand-in mp, with an empty table (the shipped one) and with a table of
// staff values, and runs the property's script against a stand-in Skyrim
// Platform. It also checks the front plugin sends no /modset any more.
//
// Read only, apart from its own temp folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const SRC = process.env.GAMEMODE || path.join(ROOT, 'game', 'gamemode.js');
const FRONT = process.env.FRONT || path.join(ROOT, 'game', 'plugins', 'thornswood-front.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
const front = fs.readFileSync(FRONT, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const START = '// ==== thornswood mod settings ====';
const END = '// ==== end thornswood mod settings ====';
const a = src.indexOf(START);
const b = a < 0 ? -1 : src.indexOf(END, a);
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;
yes('gamemode.js has its mod settings block', block !== null);

const shippedTable = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'mod-settings.json'), 'utf8').replace(/^﻿/, ''));

/*
  One server process: a stand-in mp, the block loaded into it with the staff
  table given (or STAFF_DATA left out, so it reads game/data beside it), and
  the tick it starts. room is who is on, as actor id -> profile id.
*/
function boot(room, table, box) {
  const made = {};
  const sets = [];
  const mp = standInEngine({
    makeProperty: function (name, opts) { made[name] = opts; },
    get: function (id, what) {
      if (id === 0 && what === 'onlinePlayers') { return Object.keys(room).map(Number); }
      if (what === 'profileId') { return room[id]; }
      return undefined;
    },
    set: function (id, name, value) { sets.push({ id: id, name: name, value: value === null ? null : JSON.parse(JSON.stringify(value)) }); },
    writeFileWhole: function (p) { throw new Error('the block wrote ' + p); }
  });
  let tick = null;
  const logged = [];
  const sandbox = {
    mp: mp,
    require: require,
    console: { log: function (s) { logged.push(String(s)); } },
    setInterval: function (fn) { tick = fn; return 1; },
    clearInterval: function () { },
    guard: function (name, fn) { return fn; },
    Date: Date, JSON: JSON, String: String, Number: Number, Object: Object, Math: Math
  };
  if (table) { sandbox.STAFF_DATA = { 'mod-settings.json': table }; }
  sandbox.globalThis = sandbox;
  const was = process.cwd();
  process.chdir(box);
  try {
    vm.runInNewContext(block, sandbox, { filename: path.join(box, 'gamemode.js') });
  } finally {
    process.chdir(was);
  }
  return { api: sandbox.__thornswoodModSettings, made: made, sets: sets, tick: tick, logged: logged, room: room };
}
function line(text) { return String(text).trim().split(/\s+/); }

if (block) {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-mod-settings-'));
  const privDir = path.join(box, 'private');
  fs.writeFileSync(path.join(box, 'server-settings.json'), JSON.stringify({ port: 7787, privDir: privDir }));
  // A per-character file from before #9209, which nothing reads now.
  fs.mkdirSync(privDir);
  fs.writeFileSync(path.join(privDir, 'mod-settings.json'), JSON.stringify({ who: { '77': { AHZHotKey: 5 } } }));

  // ------------------------------------------------------------ the table
  const one = boot({ 10: 77 }, shippedTable, box);
  const M = one.api;
  yes('the block publishes its interface', !!(M && M.command && M.tick && M.payload));
  if (M) {
    const TABLE = M.MOD_GLOBALS;
    const files = Object.keys(TABLE);
    const counts = {};
    let total = 0;
    files.forEach(function (f) { counts[f] = Object.keys(TABLE[f]).length; total += counts[f]; });
    yes('47 settings can be set (got ' + total + ')', total === 47);
    yes('across three menus, with the audit\'s counts (got ' + JSON.stringify(counts) + ')',
        counts['AHZmoreHUD.esp'] === 40 &&
        counts['Skyrim Unbound.esp'] === 6 && counts['chfshVariousActions.esp'] === 1 && files.length === 3);
    let idsOk = true;
    files.forEach(function (f) {
      Object.keys(TABLE[f]).forEach(function (n) {
        const id = TABLE[f][n];
        if (typeof id !== 'number' || id <= 0 || id > 0xffffff) { idsOk = false; }
      });
    });
    yes('every id is the id inside its plugin, never a load order index', idsOk);
    const shipped = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'collection-plugins.json'), 'utf8')).plugins
      .map(function (p) { return p.name.toLowerCase(); });
    const gone = files.filter(function (f) { return shipped.indexOf(f.toLowerCase()) < 0; });
    yes('every menu is a plugin of the collection (not: ' + gone.join(', ') + ')', gone.length === 0);

    // ---- the property
    const prop = one.made[M.MOD_SETTINGS_PROPERTY];
    yes('the property is made', !!prop);
    yes('its owner sees it and nobody else does', prop && prop.isVisibleByOwner === true && prop.isVisibleByNeighbors === false);
    yes('it carries the script that sets the values', prop && prop.updateOwner === M.putBackScript() && prop.updateOwner.length > 100);

    // ---- the shipped table, and what was kept before
    yes('the shipped table names no value: every mod is at its own default', Object.keys(M.table).length === 0 &&
        shippedTable.values && Object.keys(shippedTable.values).length === 0);
    yes('the per-character file from before is not read', !('AHZHotKey' in M.table));
    one.tick();
    yes('somebody coming in has the property cleared, so values kept for them before are not set again',
        one.sets.length === 1 && one.sets[0].id === 10 && one.sets[0].value === null);
    one.tick();
    yes('and once only', one.sets.length === 1);

    // ---- /modset is refused
    const r = M.command(77, 10, line('/modset AHZShowBookSkill=0 DelayDragonMin=1'));
    yes('a /modset line is refused whole', r.took === 0 && r.refused.length === 1);
    yes('and logged', one.logged.some(function (l) { return /refused \/modset from profile 77/.test(l); }));
    yes('and sets nothing on anybody', one.sets.length === 1);
    yes('no file is written: the block has no write left', !/writeFileWhole|writeFileSync/.test(block));
    yes('private\\mod-settings.json is not named', block.indexOf("'mod-settings.json')") === block.lastIndexOf("'mod-settings.json')") &&
        !/privDir/.test(block));

    // ---- a staff table
    const staff = {
      values: { AHZShowBookSkill: 0, chfshVAMenuHotkey: 62, DelayDragonLevel1: 1.5,
                Bogus: 1, __proto__x: 2, AHZHotKey: 'five', DelayDragonMin: Infinity, AHZIconSize: 2e9 }
    };
    const two = boot({ 10: 77, 11: 78 }, staff, box);
    const T = two.api;
    yes('staff values with known names and plain numbers are taken (got ' + JSON.stringify(T.table) + ')',
        JSON.stringify(T.table) === JSON.stringify({ AHZShowBookSkill: 0, chfshVAMenuHotkey: 62, DelayDragonLevel1: 1.5 }));
    yes('the rest are dropped and logged', two.logged.some(function (l) {
      return /dropped from mod-settings\.json/.test(l) && /Bogus/.test(l) && /AHZHotKey/.test(l) && /DelayDragonMin/.test(l) && /AHZIconSize/.test(l);
    }));
    two.tick();
    yes('everybody in the world gets the same values', two.sets.length === 2 &&
        JSON.stringify(two.sets[0].value) === JSON.stringify(two.sets[1].value) && two.sets[0].value && two.sets[0].value.set);
    const v = two.sets[0].value;
    yes('grouped by plugin, as the id inside it and the number',
        v.set['AHZmoreHUD.esp'] && v.set['AHZmoreHUD.esp'][0][0] === TABLE['AHZmoreHUD.esp'].AHZShowBookSkill &&
        v.set['AHZmoreHUD.esp'][0][1] === 0 && v.set['chfshVariousActions.esp'][0][1] === 62);
    two.room[12] = 79;
    two.tick();
    yes('somebody coming in later gets them too, and nobody gets them twice', two.sets.length === 3 && two.sets[2].id === 12);

    // ---- the script on the person's machine
    function stubSp(present) {
      const globals = {};
      const calls = [];
      return {
        globals: globals, calls: calls,
        sp: {
          Game: {
            getFormFromFile: function (id, file) {
              calls.push(file + ':' + id.toString(16));
              return present ? { file: file, id: id } : null;
            }
          },
          GlobalVariable: {
            from: function (f) {
              if (!f) { return null; }
              return { setValue: function (val) { globals[f.file + ':' + f.id.toString(16)] = val; } };
            }
          },
          printConsole: function () { }
        }
      };
    }
    const script = new Function('ctx', T.putBackScript());
    const s1 = stubSp(true);
    const ctx = { value: T.payload(12345), state: {}, sp: s1.sp };
    script(ctx);
    yes('the script sets every value on the right global',
        s1.globals['AHZmoreHUD.esp:' + TABLE['AHZmoreHUD.esp'].AHZShowBookSkill.toString(16)] === 0 &&
        s1.globals['chfshVariousActions.esp:539c'] === 62 && Object.keys(s1.globals).length === 3);
    const n1 = s1.calls.length;
    script(ctx); script(ctx);
    yes('and on the frames after, with the same stamp, does nothing', s1.calls.length === n1);
    ctx.value = T.payload(12346);
    script(ctx);
    yes('a new stamp sets them again', s1.calls.length === n1 * 2);
    const s2 = stubSp(false);
    const ctx2 = { value: T.payload(12345), state: {}, sp: s2.sp };
    script(ctx2);
    const tried = s2.calls.length;
    script(ctx2);
    yes('a world not up yet is not asked again inside the same second', tried > 0 && s2.calls.length === tried);
    const s3 = stubSp(true);
    new Function('ctx', T.putBackScript())({ value: null, state: {}, sp: s3.sp });
    yes('a cleared property sets nothing', s3.calls.length === 0);
  }
  try { fs.rmSync(box, { recursive: true, force: true }); } catch (e) { }
}

// ---------------------------------------------------- the gamemode's router
const hs = src.indexOf('  function handle(cmd) {');
const route = hs < 0 ? -1 : src.indexOf("if (word === '/modset') {", hs);
yes('handle() still takes a /modset from an older front plugin to the block, which refuses it',
    route > hs && /__thornswoodModSettings;[\s\S]{0,120}mods\.command\(profileId, actorId, parts\)/.test(src.slice(route, route + 400)));

// ---------------------------------------------------- the front plugin
yes('the front plugin sends no /modset line', front.indexOf("'/modset'") === -1 && front.indexOf('"/modset"') === -1);
yes('and reads no mod settings menu\'s globals to send', front.indexOf('mod settings menus (#488)') === -1 && !/\bmodCheck\b/.test(front));

done();
