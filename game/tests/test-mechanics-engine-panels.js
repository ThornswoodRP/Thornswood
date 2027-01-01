'use strict';
/*
  test-mechanics-engine-panels.js

      node game/tests/test-mechanics-engine-panels.js

  The Esc menu's recipe, weapon damage and spell damage tabs (the Server
  Mechanics package's three server systems), the block "thornswood server
  menu: the engine's panels" of game\gamemode.js, run over a pretend engine
  with the natives the fork has now (cpp/addon/MechanicsApi.cpp and
  CraftingEditorApi.cpp):
    - only an admin is answered; staff and anybody else get nothing back;
    - a spell damage save needs the page's session and revision, reaches
      the engine, writes private/spell-damage.json, and a reset takes the
      spell off the list; a value out of range changes nothing;
    - a weapon save reaches the engine and the file, and every player in the
      world is sent the new equipmentBalanceSnapshot; a client that asks
      for arrows too (extended) gets them;
    - when the file cannot be written the engine is put back as it was;
    - a recipe save checks its items and bench against the load order and
      refuses the armour table, then reaches setCraftingEditorOverrides by
      form ids, and a craftingEditorSnapshot goes to everybody;
    - a file that names a record the load order no longer has is kept, and
      the tab saves nothing;
    - on an engine without the natives each tab says so and nothing throws.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const START = "// ==== thornswood server menu: the engine's panels ====";
const END = "// ==== end thornswood server menu: the engine's panels ====";
const source = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8');
const block = source.slice(source.indexOf(START), source.indexOf(END) + END.length);

let passed = 0, failed = 0;
function check(name, ok) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name);
  if (ok) { passed++; } else { failed++; }
}

const ADMIN = 11, STAFF = 22, NOBODY = 33;
const USERS = { 1: { actor: 0xff000001, pid: ADMIN }, 2: { actor: 0xff000002, pid: STAFF }, 3: { actor: 0xff000003, pid: NOBODY } };

function world(opts) {
  opts = opts || {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-engine-panels-'));
  const w = { dir: dir, sent: [], spell: null, equip: null, craft: null, failWrite: false, logs: [], staffLog: [] };
  if (opts.files) {
    fs.mkdirSync(path.join(dir, 'private'), { recursive: true });
    for (const name in opts.files) { fs.writeFileSync(path.join(dir, 'private', name), JSON.stringify(opts.files[name])); }
  }
  const mp = standInEngine({
    getServerSettings: function () { return { privDir: path.join(dir, 'private') }; },
    writeFileWhole: function (file, text) {
      if (w.failWrite) { throw new Error('disk full'); }
      fs.writeFileSync(file, text);
    },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return [1, 2, 3].map(function (u) { return USERS[u].actor; }); }
      for (const u in USERS) { if (USERS[u].actor === id && key === 'profileId') { return USERS[u].pid; } }
      return undefined;
    },
    getUserActor: function (u) { return USERS[u] ? USERS[u].actor : 0; },
    getUserByActor: function (a) { for (const u in USERS) { if (USERS[u].actor === a) { return Number(u); } } return -1; },
    getActorName: function (a) { return 'Person ' + a.toString(16); },
    isConnected: function (u) { return !!USERS[u]; },
    sendCustomPacket: function (u, json) { w.sent.push({ user: u, packet: JSON.parse(json) }); },
    getLocalizedString: function () { return ''; }
  }, { without: opts.old ? ['getSpellDamageCatalog', 'setSpellDamageOverrides', 'getEquipmentBaseCatalog', 'setEquipmentBaseOverrides',
    'getCraftingEditorCatalog', 'setCraftingEditorOverrides'] : [] });
  if (!opts.old) {
    mp.getSpellDamageCatalog = function () {
      return [{ id: 0x12fcd, desc: '12fcd:Skyrim.esm', editorId: 'Flames', name: 'Flames', original: 8 },
              { id: 0x2b96b, desc: '2b96b:Skyrim.esm', editorId: 'Firebolt', name: 'Firebolt', original: 25 }];
    };
    mp.setSpellDamageOverrides = function (rows) { w.spell = rows; };
    mp.getEquipmentBaseCatalog = function () {
      return [{ id: 0x1397e, desc: '1397e:Skyrim.esm', kind: 'WEAP', editorId: 'IronDagger', name: 'Iron Dagger', original: 4 },
              { id: 0x1397d, desc: '1397d:Skyrim.esm', kind: 'AMMO', editorId: 'IronArrow', name: 'Iron Arrow', original: 8 }];
    };
    mp.setEquipmentBaseOverrides = function (rows) { w.equip = rows; };
    mp.getCraftingEditorCatalog = function () {
      return JSON.stringify({
        rows: [{ id: 0xdb89e, desc: 'db89e:Skyrim.esm', editorId: 'RecipeWeaponSteelWarhammer', name: 'Steel Warhammer',
                 kind: 'recipe', gateEditable: true, canReplaceNativeConditions: true, sourceGates: [], productId: 0x1398a,
                 original: { enabled: true, inputs: [{ desc: '5ace5:Skyrim.esm', count: 4 }], output: '1398a:Skyrim.esm',
                             count: 1, station: '88105:Skyrim.esm', gates: [] } }],
        choices: [{ id: 0x5ace5, desc: '5ace5:Skyrim.esm', editorId: 'IngotSteel', name: 'Steel Ingot', kind: 'MISC' },
                  { id: 0x5ace4, desc: '5ace4:Skyrim.esm', editorId: 'IngotIron', name: 'Iron Ingot', kind: 'MISC' },
                  { id: 0x1398a, desc: '1398a:Skyrim.esm', editorId: 'SteelWarhammer', name: 'Steel Warhammer', kind: 'WEAP' },
                  { id: 0x88105, desc: '88105:Skyrim.esm', editorId: 'CraftingSmithingForge', name: 'Forge', kind: 'KYWD' },
                  { id: 0xadb78, desc: 'adb78:Skyrim.esm', editorId: 'CraftingSmithingArmorTable', name: 'Armour table', kind: 'KYWD' }]
      });
    };
    mp.setCraftingEditorOverrides = function (json) { w.craft = JSON.parse(json); };
  }
  const roles = {
    admin: function (pid) { return pid === ADMIN; },
    staff: function (pid) { return pid === ADMIN || pid === STAFF; }
  };
  const TABS = ['crafting', 'equipment', 'spellDamage'].map(function (k) { return { key: k, ready: false, needs: 'Needs the engine update first.', via: 'panel' }; });
  const PERM = { 'panel.crafting': 2, 'panel.equipment': 2, 'panel.spellDamage': 2 };
  const g = {
    __thornswoodServerMenu: {
      TABS: TABS,
      allows: function (pid, perm) {
        const level = roles.admin(pid) ? 2 : roles.staff(pid) ? 3 : Infinity;
        return Object.prototype.hasOwnProperty.call(PERM, perm) && level <= PERM[perm];
      }
    },
    __thornswoodStaff: { record: function () { w.staffLog.push(Array.prototype.slice.call(arguments)); } }
  };
  g.globalThis = g;
  const ctx = vm.createContext({ guard: function (name, fn) { return fn; }, mp: mp, globalThis: g, require: require, console: { log: function (s) { w.logs.push(String(s)); } },
                                 craftRow: function (desc) { return desc === 'db89e:Skyrim.esm' ? { owner: 'Smith' } : null; },
                                 JSON: JSON, Date: Date, Math: Math, Object: Object, Array: Array, String: String, Number: Number,
                                 Error: Error, isFinite: isFinite, parseInt: parseInt });
  vm.runInContext(block, ctx);
  w.mp = mp;
  w.g = g;
  w.TABS = TABS;
  w.packet = function (user, type, content) { w.sent = []; mp.onCustomPacket(user, type, content || {}); return w.sent; };
  w.file = function (name) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'private', name), 'utf8')); } catch (e) { return null; }
  };
  w.done = function () { fs.rmSync(dir, { recursive: true, force: true }); };
  return w;
}
function only(sent, type) { return sent.filter(function (s) { return s.packet.customPacketType === type; }); }

// ---------------------------------------------------------------- who
{
  const w = world();
  check('the three tabs are ready on an engine with the natives',
        w.TABS.every(function (t) { return t.ready === true && t.via === 'panel' && t.needs === ''; }));
  check('staff are not answered on the spell tab', w.packet(2, 'ownerPanelSpellDamageQuery', {}).length === 0);
  check('nobody is answered on the weapon tab', w.packet(3, 'ownerPanelEquipmentQuery', {}).length === 0);
  check('staff are not answered on the recipe tab', w.packet(2, 'ownerPanelCraftingQuery', {}).length === 0);
  check('a type nobody handles is not answered', w.packet(1, 'ownerPanelNothing', {}).length === 0);
  w.done();
}

// Profession and ammunition filters must describe the real catalogue.
{
  const w = world();
  const page = w.packet(1, 'ownerPanelCraftingQuery', { profession: 'Smith' })[0].packet;
  check('the recipe profession filter matches the authoritative recipe table', page.total === 1 && page.rows[0].profession === 'Smith' && page.professions.includes('Smith'));
  // Query throttling prevents tight requests on one actor. Test the other
  // filters in fresh worlds without altering the clock.
  const extra = world(), third = world();
  const noAmmo = extra.packet(1, 'ownerPanelCraftingQuery', { onlyAmmo: true })[0].packet;
  const other = third.packet(1, 'ownerPanelCraftingQuery', { profession: 'Cook' })[0].packet;
  check('the ammunition filter excludes non-ammunition recipes', noAmmo.total === 0);
  check('unrelated professions have no matching recipes', other.total === 0);
  w.done(); extra.done(); third.done();
}

// ---------------------------------------------------------------- spells
{
  const w = world();
  const first = w.packet(1, 'ownerPanelSpellDamageQuery', { requestId: 'a', search: 'flam' });
  const state = first[0] && first[0].packet;
  check('an admin is sent the spell page', !!state && state.customPacketType === 'ownerPanelSpellDamageState' && state.ok === true);
  check('the search finds Flames only', !!state && state.rows.length === 1 && state.rows[0].desc === '12fcd:Skyrim.esm' &&
        state.rows[0].value === 8 && state.rows[0].overridden === false && state.requestId === 'a');
  const stale = w.packet(1, 'ownerPanelSpellDamageSave', { session: state.session, expectedRevision: 5, desc: '12fcd:Skyrim.esm', value: 20 });
  check('a save from an older page is refused', stale[0].packet.ok === false && w.spell.length === 0 && w.file('spell-damage.json') === null);
  const bad = w.packet(1, 'ownerPanelSpellDamageSave', { session: state.session, expectedRevision: 0, desc: '12fcd:Skyrim.esm', value: 20000 });
  check('a value out of range is refused', bad[0].packet.ok === false && w.spell.length === 0);
  const saved = w.packet(1, 'ownerPanelSpellDamageSave', { session: state.session, expectedRevision: 0, desc: '12FCD:Skyrim.esm', value: 20 });
  check('a save reaches the engine by form id', saved[0].packet.ok === true && saved[0].packet.revision === 1 &&
        JSON.stringify(w.spell) === JSON.stringify([{ id: 0x12fcd, value: 20 }]));
  const file = w.file('spell-damage.json');
  check('and the file, revision 1, with who', !!file && file.version === 1 && file.revision === 1 &&
        file.entries.length === 1 && file.entries[0].desc === '12fcd:Skyrim.esm' && file.entries[0].value === 20 &&
        file.changedByProfile === ADMIN);
  check('and the staff log', w.staffLog.length === 1 && /Flames 8 to 20/.test(w.staffLog[0][5]));
  w.failWrite = true;
  const lost = w.packet(1, 'ownerPanelSpellDamageSave', { session: state.session, expectedRevision: 1, desc: '2b96b:Skyrim.esm', value: 1 });
  check('a save the file cannot keep puts the engine back', lost[0].packet.ok === false &&
        JSON.stringify(w.spell) === JSON.stringify([{ id: 0x12fcd, value: 20 }]));
  w.failWrite = false;
  const reset = w.packet(1, 'ownerPanelSpellDamageSave', { session: state.session, expectedRevision: 1, desc: '12fcd:Skyrim.esm', reset: true });
  check('a reset takes the spell off', reset[0].packet.ok === true && w.spell.length === 0 && w.file('spell-damage.json').entries.length === 0);
  w.done();
}

// ---------------------------------------------------------------- weapons
{
  const w = world();
  const sync = w.packet(2, 'equipmentBalanceSync', { extended: true });
  check('any player is sent the weapon snapshot when it asks', sync.length === 1 &&
        sync[0].packet.customPacketType === 'equipmentBalanceSnapshot' && sync[0].packet.extended === true &&
        sync[0].packet.count === 1 && sync[0].packet.entries.length === 0);
  const page = w.packet(1, 'ownerPanelEquipmentQuery', { requestId: 'q' })[0].packet;
  check('an admin is sent the weapon page with its plugins', page.ok === true && page.total === 2 &&
        JSON.stringify(page.plugins) === JSON.stringify(['Skyrim.esm']));
  const sent = w.packet(1, 'ownerPanelEquipmentSave', { session: page.session, expectedRevision: 0, desc: '1397d:Skyrim.esm',
                                                         kind: 'AMMO', value: 12, filter: { kind: 'AMMO' } });
  const result = only(sent, 'ownerPanelEquipmentResult')[0];
  check('an arrow save is answered', !!result && result.packet.ok === true && result.packet.revision === 1);
  check('and reaches the engine', JSON.stringify(w.equip) === JSON.stringify([{ id: 0x1397d, kind: 'AMMO', value: 12 }]));
  const snaps = only(sent, 'equipmentBalanceSnapshot');
  const toArrowsUser = snaps.filter(function (s) { return s.user === 2; })[0];
  const toOthers = snaps.filter(function (s) { return s.user === 3; })[0];
  check('everybody in the world is sent the new snapshot', snaps.length === 3);
  check('arrows go to the client that asked for them', !!toArrowsUser && toArrowsUser.packet.entries.length === 1 &&
        toArrowsUser.packet.entries[0].value === 12 && toArrowsUser.packet.revision === 1);
  check('weapons only to a client that did not', !!toOthers && toOthers.packet.entries.length === 0);
  const refreshed = only(sent, 'ownerPanelEquipmentState')[0];
  check('the page is drawn again with its filter', !!refreshed && refreshed.packet.rows.length === 1 &&
        refreshed.packet.rows[0].overridden === true && refreshed.packet.rows[0].value === 12);
  const wrongKind = w.packet(1, 'ownerPanelEquipmentSave', { session: page.session, expectedRevision: 1, desc: '1397e:Skyrim.esm', kind: 'AMMO', value: 3 });
  check('a weapon saved as an arrow is refused', only(wrongKind, 'ownerPanelEquipmentResult')[0].packet.ok === false);
  const half = w.packet(1, 'ownerPanelEquipmentSave', { session: page.session, expectedRevision: 1, desc: '1397e:Skyrim.esm', kind: 'WEAP', value: 2.5 });
  check('a damage that is not whole is refused', only(half, 'ownerPanelEquipmentResult')[0].packet.ok === false &&
        w.equip.length === 1);
  w.done();
}

// ---------------------------------------------------------------- recipes
{
  const w = world();
  const page = w.packet(1, 'ownerPanelCraftingQuery', { requestId: 'r' })[0].packet;
  check('an admin is sent the recipe page', page.ok === true && page.rows.length === 1 && page.rows[0].name === 'Steel Warhammer' &&
        page.refs['5ace5:Skyrim.esm'] === 'Steel Ingot');
  const choices = w.packet(1, 'ownerPanelCraftingQuery', { target: 'choices', choiceKind: 'station', search: 'forge' })[0].packet;
  check('the bench choices list the forge', choices.customPacketType === 'ownerPanelCraftingChoices' &&
        choices.rows.length === 1 && choices.rows[0].desc === '88105:Skyrim.esm');
  const value = { enabled: true, inputs: [{ desc: '5ace4:Skyrim.esm', count: 2 }], output: '1398a:Skyrim.esm', count: 1,
                  station: '88105:Skyrim.esm', gates: null };
  const table = JSON.parse(JSON.stringify(value)); table.station = 'adb78:Skyrim.esm';
  const refused = w.packet(1, 'ownerPanelCraftingSave', { session: page.session, expectedRevision: 0, kind: 'recipe',
                                                          desc: 'db89e:Skyrim.esm', value: table });
  check('the armour table is refused as a recipe bench', only(refused, 'ownerPanelCraftingResult')[0].packet.ok === false &&
        w.craft.recipes.length === 0);
  const own = JSON.parse(JSON.stringify(value)); own.inputs.push({ desc: '1398a:Skyrim.esm', count: 1 });
  const loop = w.packet(1, 'ownerPanelCraftingSave', { session: page.session, expectedRevision: 0, kind: 'recipe',
                                                       desc: 'db89e:Skyrim.esm', value: own });
  check('a recipe that uses what it makes is refused', only(loop, 'ownerPanelCraftingResult')[0].packet.ok === false);
  const saved = w.packet(1, 'ownerPanelCraftingSave', { session: page.session, expectedRevision: 0, kind: 'recipe',
                                                        desc: 'db89e:Skyrim.esm', value: value });
  check('a recipe save is answered', only(saved, 'ownerPanelCraftingResult')[0].packet.ok === true);
  const r = w.craft.recipes[0];
  check('and reaches the engine by form ids', w.craft.recipes.length === 1 && r.id === 0xdb89e && r.output === 0x1398a &&
        r.station === 0x88105 && r.inputs.length === 1 && r.inputs[0].id === 0x5ace4 && r.inputs[0].count === 2 && r.gates === null);
  const snaps = only(saved, 'craftingEditorSnapshot');
  check('everybody in the world is sent the recipe snapshot', snaps.length === 3 && snaps[0].packet.entries.length === 1 &&
        snaps[0].packet.revision === 1);
  const file = w.file('crafting-editor.json');
  check('the file keeps the edit and its history', !!file && file.revision === 1 && file.entries.length === 1 &&
        file.history.length === 1 && file.history[0].before === null);
  const sync = w.packet(3, 'craftingEditorSync', {});
  check('a joining player asks and is sent the snapshot', sync.length === 1 && sync[0].packet.entries.length === 1);
  w.done();
}

// ---------------------------------------------------------------- files
{
  const w = world({ files: { 'equipment-balance.json': { version: 1, revision: 3,
    entries: [{ desc: 'fff:Gone.esp', kind: 'WEAP', value: 9 }] } } });
  const tab = w.TABS.filter(function (t) { return t.key === 'equipment'; })[0];
  check('a file naming a record the load order lacks keeps the tab shut', tab.ready === false && /refused/.test(tab.needs));
  const answer = w.packet(1, 'ownerPanelEquipmentQuery', {})[0].packet;
  check('and the tab says so', answer.ok === false && /refused/.test(answer.message));
  check('and the file is kept as it was', w.file('equipment-balance.json').entries[0].desc === 'fff:Gone.esp');
  w.done();
}
{
  const w = world({ files: { 'spell-damage.json': { version: 1, revision: 4, entries: [{ desc: '2b96b:Skyrim.esm', value: 40 }] } } });
  check('a saved spell file is put on the engine at load', JSON.stringify(w.spell) === JSON.stringify([{ id: 0x2b96b, value: 40 }]));
  const page = w.packet(1, 'ownerPanelSpellDamageQuery', { onlyChanged: true })[0].packet;
  check('and the page shows its revision', page.revision === 4 && page.rows.length === 1 && page.rows[0].value === 40);
  w.done();
}

// ---------------------------------------------------------------- old engine
{
  let w = null, threw = false;
  try { w = world({ old: true }); } catch (e) { threw = true; }
  check('on an engine without the natives nothing throws', !threw);
  check('and each tab keeps the menu\'s own words', !!w && w.TABS.every(function (t) { return t.ready === false && t.needs === 'Needs the engine update first.'; }));
  const answer = w && w.packet(1, 'ownerPanelCraftingQuery', {})[0];
  check('and an admin is told so', !!answer && answer.packet.ok === false && /engine update/.test(answer.packet.message));
  if (w) { w.done(); }
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
