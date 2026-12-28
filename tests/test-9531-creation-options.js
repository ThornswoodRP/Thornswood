// test-9531-creation-options.js
//
// #9531. The run that goes through every option of character creation in the
// real game: the racemenu and look steps of game/plugins/thornswood-test.js
// and their list, tests/real-client/creation-options.json.
//
// This runs the real plugin in vm against a stand-in for RaceMenu: the same
// members the plugin reads and calls on the menu, answered a frame later as
// the game's interface does, over a character whose look the calls change. It
// checks that a walk
//   - goes through every race the menu lists, both sexes, every tab and row,
//     and ends on the race and sex the list names with one paint left on;
//   - fails naming a slider that changes nothing, a race whose press does
//     nothing, a tab with no rows, and a paint that takes no colour;
//   - leaves the name box holding the name the list gives;
// that a look step fails naming what is not as it was, that the pictures of
// what others see put the client's setting and the camera back, also when the
// step runs out of time, that the step for other people's numbers (#10240)
// passes only when a stranger and a friend each have theirs and takes both
// away again, and that the list's own page steps only ever forget
// or play the run's own character.
// Reads only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('./fixtures/plugin-pass');
const REPO_DIR = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(REPO_DIR, p), 'utf8').replace(/\r/g, '');
const PLUGIN = read('game/plugins/thornswood-test.js');
const ADDRESS = JSON.parse(read('scripts/vps/vps.json')).address;
const LIST = JSON.parse(read('tests/real-client/creation-options.json'));

let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); return; }
  fail++; console.log('FAIL  ' + what);
  if (more !== undefined) { console.log('      ' + String(typeof more === 'string' ? more : JSON.stringify(more)).slice(0, 900)); }
}

const OUT = 'Data/Platform/thornswood-test-results.jsonl';
const ACK = 'Data/Platform/thornswood-test-ack.txt';
const RACES = [{ name: 'Argonian', id: 0x13740 }, { name: 'Nord', id: 0x13746 }];
const TABS = [['RACE', 2], ['BODY', 4], ['FACE', 16], ['HAIR', 256], ['PAINTS', 16384]];

// The character and the menu over it. broken names what does not work.
function menuGame(steps, broken) {
  broken = broken || {};
  let now = Date.now();
  const files = {
    '../Profile/dev-allowed.txt': 'yes',
    'Data/Platform/Plugins/skymp5-client-settings.txt': JSON.stringify({ 'server-ip': ADDRESS, gameData: { profileId: 1 } }),
    'Data/Platform/thornswood-session.txt': String(now),
    'Data/Platform/thornswood-test-run.json': JSON.stringify({ id: 'r', steps: steps })
  };
  const me = { race: RACES[1].id, sex: 0, weight: 0.5, shapes: {}, extra: {}, hair: 0x101010, part: 1, paints: [0, 0], skin: 0, height: 1 };
  const state = { me: me, queue: [], open: true, shots: [], rowsMoved: 0, settings: { 'skymp5-client': {} }, ini: 120, camera: 9, copy: null, loaded: [], drawn: [] };
  function rowsFor() {
    const rows = RACES.map((r, i) => ({ type: 1, text: '$' + r.name, filterFlag: 2, raceID: i }));
    const slider = (o) => Object.assign({ type: 2, sliderMin: -1, sliderMax: 1, interval: 0.05, position: 0, sliderID: 200 }, o);
    rows.push(slider({ text: '$Sex', filterFlag: 4, callbackName: 'ChangeSex', sliderMin: 0, sliderMax: 1, interval: 1, position: me.sex, set: v => { me.sex = v; rebuild(); } }));
    rows.push(slider({ text: '$Weight', filterFlag: 4, callbackName: 'ChangeWeight', sliderMin: 0, interval: 0.01, position: me.weight, set: v => { me.weight = v; } }));
    rows.push(slider({ text: '$Skin Tone', filterFlag: 4, callbackName: 'ChangeTintingMask', tintType: 6, tintIndex: 0, sliderMin: 0, sliderMax: 4, interval: 1, position: 0, set: v => { me.skin = v ? 0xff000000 + v : 0; } }));
    rows.push(slider({ text: '$Nose', filterFlag: 16, callbackName: 'ChangeDoubleMorph', set: v => { me.shapes[0] = v; } }));
    rows.push(slider({ text: '$Lip Type', filterFlag: 16, callbackName: 'ChangeDoubleMorph', sliderID: 201, set: v => { if (!(broken.dead && me.sex === 0)) { me.extra.CME_LipType = v; } } }));
    rows.push(slider({ text: '$Hair', filterFlag: 256, callbackName: 'ChangeHeadPart', sliderMin: 1, sliderMax: 5, interval: 1, position: me.part, set: v => { me.part = v === 4 ? 3 : v; } }));
    if (!broken.noPaints) { [0, 1].forEach(i => rows.push({ type: 3, text: 'Paint' + i, filterFlag: 16384, tintType: 7, tintIndex: i, texture: 'p' + i + '.dds' })); }
    return rows;
  }
  let filter = 2;
  const shown = () => panel.itemList._entryList.map((r, i) => i).filter(i => panel.itemList._entryList[i].filterFlag & filter);
  const panel = {
    loadingIcon: { _visible: false },
    textEntry: { enabled: false, TextInputInstance: { text: 'Adventurer' } },
    itemList: {
      _entryList: [], _selectedIndex: -1, listState: { activeEntry: { text: '$Nord' } },
      get selectedEntry() { return this._entryList[this._selectedIndex]; },
      get selectedClip() {
        const e = this.selectedEntry;
        if (!e) { return undefined; }
        return broken.noClip ? {} : { _name: 'row' + this._selectedIndex, SliderInstance: {
          __set__value: v => { state.held = v; },
          changedCallback: () => { e.position = state.held; state.rowsMoved++; e.set(state.held); }
        } };
      },
      moveSelectionDown: function () {
        const list = shown(), at = list.indexOf(this._selectedIndex);
        this._selectedIndex = at < 0 ? (list.length ? list[0] : -1) : at + 1 < list.length ? list[at + 1] : -1;
      },
      doSetSelectedIndex: function (i) { if (shown().indexOf(i) >= 0) { this._selectedIndex = i; } },
      invalidateSelection: function () { this._selectedIndex = -1; },
      onItemPress: function () {
        const e = this.selectedEntry;
        if (!e || e.type !== 1 || e.text === '$' + broken.stuckRace) { return; }
        this.listState.activeEntry = e;
        me.race = RACES[e.raceID].id; me.shapes = {}; me.extra = {}; me.paints = [0, 0]; me.skin = 0; me.part = 1;
        rebuild();
      }
    },
    categoryList: {
      _entryList: TABS.map(t => ({ text: '$' + t[0], flag: t[1] })), _selectedIndex: 0,
      get selectedEntry() { return this._entryList[this._selectedIndex]; },
      onItemPress: function (i) {
        this._selectedIndex = i;
        // The same filter again changes nothing in the list, the lit row too.
        if (filter !== this._entryList[i].flag) { filter = this._entryList[i].flag; panel.itemList._selectedIndex = -1; }
      }
    },
    SendPlayerTint: function (type, index, color) {
      if (type === 6) { me.skin = color; }
      if (type === 7 && !broken.noColour) { me.paints[index] = color; }
    }
  };
  function rebuild() { panel.itemList._entryList = rowsFor(); panel.itemList._selectedIndex = -1; }
  panel.itemList._entryList = rowsFor();
  const AT = '_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance.';
  function resolve(target) {
    if (target.indexOf(AT) !== 0) { throw new Error('not the menu: ' + target); }
    const parts = target.slice(AT.length).split('.');
    const last = parts.pop();
    const owner = parts.reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), panel);
    return { owner: owner, last: last, value: owner === undefined ? undefined : owner[last] };
  }
  const base = {
    getSex: () => me.sex, getWeight: () => me.weight, getHairColor: () => ({ getColor: () => me.hair }),
    getFaceMorph: i => me.shapes[i] || 0, getFacePreset: () => 0, getNumHeadParts: () => 1,
    getNthHeadPart: () => ({ getType: () => 3, getFormID: () => 0x500 + me.part })
  };
  let inUpdate = false;
  const only = fn => function () { if (!inUpdate) { throw new Error('a game call outside update'); } return fn.apply(null, arguments); };
  // The world model skymp5-client keeps, with the character alone in it, and
  // the texts over heads: the client's name for each other person it holds,
  // and the front's number under it for each on the near list.
  const world = { playerCharacterFormIdx: 0, forms: [{ refrId: 0xff000001, appearance: { name: 'Menu Check' }, movement: { pos: [0, 0, 0], rot: [0, 0, 0], worldOrCell: 1 } }] };
  const texts = {};
  let lastText = 0;
  Object.assign(state, { world: world, turns: 0 });
  function heads() {
    const table = {};
    Object.keys(texts).forEach(k => { delete texts[k]; });
    const near = (world.forms[0].thornswoodNear || { w: {} }).w;
    world.forms.forEach((f, i) => {
      if (!i || (broken.wall && state.turns < 3)) { return; }
      table[f.refrId] = ++lastText;
      texts[lastText] = { text: f.appearance.name, pos: [100 * i, 500] };
      const row = near[f.refrId.toString(16)];
      if (row && !(broken.noNumber && !row.f)) { texts[++lastText] = { text: '#' + row.p, pos: [100 * i, 526] }; }
    });
    sp.storage.idTextNickname = table;
  }
  const pc = {
    getFormID: () => 0x14, getParentCell: () => ({ getName: () => 'Cellar', getFormID: () => 1 }), getBaseObject: () => base,
    getRace: () => ({ getFormID: () => me.race }), is3DLoaded: () => true, isSprinting: () => false, isWeaponDrawn: () => false,
    queueNiNodeUpdate: () => { state.drawn.push(['own', pushed.own]); },
    getPositionX: () => 0, getPositionY: () => 0, getPositionZ: () => 0, getAngleZ: () => 90, setAngle: only(() => { state.turns++; })
  };
  // In the world the client puts back only the tints with a colour.
  const pushed = { own: null, copy: null };
  const tints = () => pushed.own || [[6, me.skin, 'Skin.dds'], [7, me.paints[0], 'MaleHeadNordWarPaint_01.dds'], [7, me.paints[1], 'MaleHeadWarPaint_01.dds']];
  const handlers = {};
  const sp = {
    on: (name, fn) => { (handlers[name] = handlers[name] || []).push(fn); },
    printConsole: () => { }, getPlatformVersion: () => 'test', browser: { executeJavaScript: () => { } },
    settings: state.settings, storage: { worldModel: world },
    getTextString: id => { if (!texts[id]) { throw new Error('map::at'); } return texts[id].text; },
    getTextPos: id => { if (!texts[id]) { throw new Error('map::at'); } return texts[id].pos; },
    Actor: { from: a => a }, ActorBase: { from: b => b },
    Utility: { getINIFloat: only(() => state.ini), setINIFloat: only((k, v) => { state.ini = v; state.camera = v === 1 ? 1 : 9; }) },
    Ui: {
      isMenuOpen: () => state.open,
      getFloat: only((m, t) => { const v = resolve(t).value; return typeof v === 'number' ? v : 0; }),
      getString: only((m, t) => { const v = resolve(t).value; return typeof v === 'string' ? v : ''; }),
      getBool: only((m, t) => resolve(t).value === true),
      setString: only((m, t, v) => { state.queue.push(() => { const r = resolve(t); r.owner[r.last] = v; }); }),
      invokeFloatA: only((m, t, args) => { state.queue.push(() => { const r = resolve(t); if (r.owner && typeof r.value === 'function') { r.owner[r.last].apply(r.owner, args); } }); })
    },
    Game: {
      getPlayer: only(() => pc), getCurrentCrosshairRef: () => null,
      getNumTintMasks: () => tints().length, getNthTintMaskType: i => tints()[i][0], getNthTintMaskColor: i => tints()[i][1] | 0, getNthTintMaskTexturePath: i => tints()[i][2],
      forceThirdPerson: only(() => { }), forceFirstPerson: only(() => { }), getCameraState: () => state.camera,
      findClosestActor: only(() => (state.settings['skymp5-client']['show-me'] && !broken.noCopy ? { getFormID: () => 0xff000801, is3DLoaded: () => true } : null)),
      getFormEx: id => ({ id: id, queueNiNodeUpdate: () => { state.drawn.push(['copy', pushed.copy]); } })
    },
    TESModPlatform: {
      clearTintMasks: only(a => { pushed[a ? 'copy' : 'own'] = []; }),
      pushTintMask: only((a, type, argb, path) => { pushed[a ? 'copy' : 'own'].push([type, argb, path]); })
    },
    callNative: only((cls, fn, self, a, b) => {
      if (fn === 'SaveCharacterPreset') {
        files['Data/SKSE/Plugins/CharGen/Presets/' + b + '.jslot'] = JSON.stringify({
          version: { formatVersion: 3 }, actor: { weight: me.weight * 100 }, headParts: [{ type: 3, formId: 0x500 + me.part, formIdentifier: 'Skyrim.esm|' + me.part }],
          morphs: { default: { morphs: [me.shapes[0] || 0] }, custom: Object.keys(me.extra).map(k => ({ name: k, value: me.extra[k] })) },
          tintInfo: tints().map((t, i) => ({ index: i, texture: t[2], color: t[1] }))
        });
        return undefined;
      }
      if (fn === 'GetNodeTransformScale') { return me.height; }
      if (fn === 'LoadCharacterPresetEx') { state.loaded.push([a.id, b]); return true; }
      throw new Error('no such native ' + fn);
    })
  };
  const sandbox = {
    skyrimPlatform: sp, console: console, Date: { now: () => now, parse: Date.parse },
    require: () => ({
      readFileSync: p => { if (!(p in files)) { throw new Error('ENOENT ' + p); } return files[p]; },
      writeFileSync: (p, t) => { files[p] = String(t); },
      appendFileSync: (p, t) => { files[p] = (files[p] || '') + t; },
      unlinkSync: p => { if (!(p in files)) { throw new Error('ENOENT ' + p); } delete files[p]; }
    })
  };
  vm.createContext(sandbox);
  pluginPass.load(sandbox, PLUGIN, { filename: 'thornswood-test.js' });
  const fire = name => (handlers[name] || []).forEach(fn => fn());
  const lines = () => String(files[OUT] || '').split('\n').filter(Boolean).map(l => JSON.parse(l));
  let answered = 0;
  function frame() {
    now += 16;
    state.queue.splice(0).forEach(fn => fn());
    heads();
    inUpdate = true; fire('update'); inUpdate = false;
    fire('tick');
    const text = files[OUT] || '';
    if (text.length !== answered) {
      answered = text.length;
      const asks = lines().filter(l => l.t === 'ask');
      const last = asks[asks.length - 1];
      if (last) { files[ACK] = JSON.stringify({ n: last.n, ok: true, note: '' }); state.shots = asks.filter(l => l.do === 'shot').map(l => l.arg); }
    }
  }
  function until(test, most) { for (let i = 0; i < (most || 400000) && !test(); i++) { frame(); } }
  return { state: state, lines: lines, frame: frame, until: until, panel: panel,
    done: () => lines().some(l => l.t === 'done'), step: i => lines().filter(l => l.t === 'step' && l.i === i)[0] || {} };
}
const walk = { do: 'racemenu', what: 'all', last: { race: 'Nord', sex: 1 }, shots: ['Argonian'], timeout: 1750000 };

{
  const g = menuGame([walk, { do: 'look', as: 'made' }, { do: 'look', same: 'made' }, { do: 'end' }]);
  g.until(g.done);
  const all = g.lines(), rows = all.filter(l => l.t === 'option');
  yes('a walk of a working menu passes', g.step(0).ok === true, g.step(0));
  yes('  it goes through both sexes of every race the menu lists',
    all.filter(l => l.t === 'race' && l.ok).map(l => l.race + ' ' + l.sex).join(', ') === 'Argonian male, Argonian female, Nord male, Nord female', all.filter(l => l.t === 'race'));
  yes('  and every row of every tab but the races and Sex, 7 a time', rows.length === 28 && rows.every(r => r.ok && r.changed.length), rows.filter(r => !r.ok));
  yes('  a slider that counts through parts goes to each, and says which looked like the one before',
    rows.filter(r => r.text === 'Hair' && r.race === 'Argonian' && r.sex === 'male').every(r => r.tried === 5 && r.repeats.join() === '4'), rows.filter(r => r.text === 'Hair')[0]);
  yes('  the extra shapes are read from RaceMenu\'s own save',
    rows.filter(r => r.text === 'Lip Type').every(r => r.changed.join() === 'saved.morphs.custom CME_LipType'), rows.filter(r => r.text === 'Lip Type')[0]);
  yes('  it ends on the race and sex the list names, one paint left on',
    g.state.me.race === 0x13746 && g.state.me.sex === 1 && g.state.me.paints.filter(Boolean).length === 1, g.state.me);
  yes('  pictures: every tab for the races named and the last, one for the rest',
    g.state.shots.filter(n => /^look-argonian-male-/.test(n)).length === 6 && g.state.shots.filter(n => /^look-nord-female-/.test(n)).length === 6 &&
    g.state.shots.filter(n => /^look-nord-male/.test(n)).length === 1, g.state.shots);
  yes('  RaceMenu\'s own file is written out whole, once', all.filter(l => l.t === 'look-file').length === 1);
  yes('a look kept and read again unchanged passes', g.step(1).ok === true && g.step(2).ok === true, g.step(2));
}
{
  const g = menuGame([walk, { do: 'end' }], { dead: true });
  g.until(g.done);
  yes('a slider that changes nothing fails the walk, named with its race, sex and tab, and the walk goes on to the end',
    g.step(0).ok === false && /2 fault\(s\): Argonian male, FACE, Lip Type changes nothing; Nord male, FACE, Lip Type changes nothing$/.test(g.step(0).note), g.step(0));
}
{
  const g = menuGame([walk, { do: 'end' }], { stuckRace: 'Argonian' });
  g.until(g.done);
  yes('a race whose press changes nothing is named, and the others are still gone through',
    g.step(0).ok === false && /Argonian male: the race was pressed and stayed/.test(g.step(0).note) && g.lines().some(l => l.t === 'race' && l.race === 'Nord' && l.sex === 'female' && l.ok), g.step(0));
}
{
  const g = menuGame([walk, { do: 'end' }], { noPaints: true });
  g.until(g.done);
  yes('a tab with no rows is named', g.step(0).ok === false && /Nord female: the tab PAINTS is empty/.test(g.step(0).note), g.step(0));
}
{
  const g = menuGame([walk, { do: 'end' }], { noColour: true });
  g.until(g.done);
  yes('a paint that takes no colour is named', g.step(0).ok === false && /Nord female, PAINTS, Paint1 takes no colour/.test(g.step(0).note), g.step(0));
}
{
  const g = menuGame([walk, { do: 'end' }], { noClip: true });
  g.until(g.done);
  yes('a menu whose rows cannot be moved fails before the walk', g.step(0).ok === false && /no slider can be moved/.test(g.step(0).note) && g.step(0).ms < 5000, g.step(0));
}
{
  const g = menuGame([Object.assign({}, walk, { last: { race: 'Dunmer', sex: 0 } }), { do: 'end' }]);
  g.until(g.done);
  yes('a race to end on that the menu does not list fails, naming those it does', g.step(0).ok === false && /lists no Dunmer.*Argonian, Nord/.test(g.step(0).note), g.step(0));
}
{
  const g = menuGame([{ do: 'racemenu', what: 'name', name: 'Menu Check' }, { do: 'end' }]);
  for (let i = 0; i < 20; i++) { g.frame(); }
  yes('the name step waits for the name box', !g.step(0).do);
  g.panel.textEntry.enabled = true;
  g.until(g.done);
  yes('  and leaves it holding the name', g.step(0).ok === true && g.panel.textEntry.TextInputInstance.text === 'Menu Check', g.step(0));
}
{
  const g = menuGame([walk, { do: 'look', as: 'made' }, { do: 'wait', for: 'time', ms: 3000 }, { do: 'look', same: 'made', label: 'after rejoining' }, { do: 'end' }]);
  g.until(() => g.step(1).ok);
  const kept = g.state.me.extra.CME_LipType;
  g.state.me.extra = {};
  g.until(g.done);
  yes('a look that lost an extra shape fails, naming the shape and what it was',
    !!kept && g.step(3).ok === false && g.step(3).note.indexOf('saved.morphs.custom CME_LipType ' + kept + ' to undefined') > 0, g.step(3));
}
{
  const g = menuGame([{ do: 'look', what: 'others', name: 'o', count: 2, every: 100, load: true }, { do: 'end' }]);
  g.until(g.done);
  yes('the pictures of what others see are taken, and again with RaceMenu\'s save on the copy',
    g.step(0).ok === true && g.state.shots.join() === 'o-1,o-2,o-loaded-1,o-loaded-2' && g.state.loaded.length === 1 && g.state.loaded[0][0] === 0xff000801, g.step(0));
  yes('  and the client\'s setting and the camera are put back', g.state.settings['skymp5-client']['show-me'] === false && g.state.ini === 120);
}
{
  const g = menuGame([{ do: 'look', what: 'others', timeout: 2000, task: 1 }, { do: 'wait', for: 'time', ms: 500 }, { do: 'end' }], { noCopy: true });
  g.until(g.done);
  yes('out of time, the step fails and its changes are still put back', g.step(0).ok === false && /not done in 2000 ms/.test(g.step(0).note) &&
    g.state.settings['skymp5-client']['show-me'] === false && g.state.ini === 120, g.step(0));
}

{
  const g = menuGame([walk, { do: 'look', what: 'paints', every: 100 }, { do: 'look', as: 'after' }, { do: 'end' }]);
  g.until(g.done);
  const drawn = g.state.drawn.map(d => d[0] + ' ' + d[1].filter(t => t[0] === 7).length);
  yes('two war paints are put on the character and on the copy, each written down before it is drawn',
    g.step(1).ok === true && drawn.join() === 'own 2,copy 2,own 2,copy 2,own 1' &&
    g.lines().filter(l => l.t === 'paints').map(l => l.on + ' ' + l.when).slice(0, 4).join() === 'own before,own after,copy before,copy after', [g.step(1), drawn]);
  yes('  with the rest of the face\'s tints, and its own go back on',
    g.state.drawn.every(d => d[1].some(t => t[0] === 6)) && g.state.settings['skymp5-client']['show-me'] === false, g.state.drawn);
}
{
  const g = menuGame([{ do: 'look', what: 'paints' }, { do: 'end' }]);
  g.until(g.done);
  yes('with no war paints known the step fails and says so', g.step(0).ok === false && /listed 0 war paints/.test(g.step(0).note), g.step(0));
}

// ---- other people's numbers (#10240) ----
{
  const g = menuGame([{ do: 'look', what: 'people', name: 'ids', timeout: 120000 }, { do: 'end' }], { wall: true });
  g.state.world.forms[0].thornswoodNear = { w: { ff000009: { n: 'Stranger', p: 5 } }, hideAll: 0, at: 1 };
  g.until(g.done);
  const said = g.lines().filter(l => l.t === 'people').map(l => l.when + ': ' + l.seen.map(t => t.name + ' ' + t.number).join(', '));
  yes('a stranger and a friend each with their number pass, after turning to where they can be seen', g.step(0).ok === true && g.state.turns === 3 &&
    said.join(' / ') === 'strangers: Stranger #1234500002, Stranger #987600003 / friend: Corvin Check #1234500002, Stranger #987600003' && g.state.shots.join() === 'ids-strangers,ids-friend', [g.step(0), said]);
  yes('  and both are gone after, with the near list as it was', g.state.world.forms.filter(Boolean).length === 1 &&
    Object.keys(g.state.world.forms[0].thornswoodNear.w).join() === 'ff000009');
}
{
  const g = menuGame([{ do: 'look', what: 'people', timeout: 120000, task: 1 }, { do: 'end' }], { noNumber: true });
  g.until(g.done);
  yes('a stranger with no number fails, saying whose', g.step(0).ok === false && /friend: "Corvin Check" with #1234500002 for #1234500002, "Stranger" with no number for #987600003/.test(g.step(0).note), g.step(0));
}

// ---- the list: whose character it touches ----
{
  function choice(names) {
    let status = '';
    const did = [];
    let asked = null;
    const input = { value: '', oninput: () => { } };
    const slots = names.map(n => ({ n: n }));
    const card = s => ({
      querySelector: q => (q === '.name' ? (s.n ? { textContent: s.n } : null) : q === '.bin' ? { onclick: () => { asked = s; } } :
        q === '.btn2' ? { click: () => { did.push('play ' + (s.n || 'new')); status = 'Joining'; } } : null),
      classList: { contains: c => c === 'empty' && !s.n }
    });
    const doc = {
      querySelector: q => (/\.status$/.test(q) ? { textContent: status } : /\.forgetname$/.test(q) ? input :
        /\.forgetyes$/.test(q) ? { onclick: () => { if (asked && input.value === asked.n) { did.push('forget ' + asked.n); asked.n = ''; } } } : null),
      querySelectorAll: () => slots.map(card)
    };
    const win = {};
    return { did: did, run: js => { let a = ''; for (let i = 0; i < 6 && !a; i++) { a = vm.runInNewContext(js, { document: doc, window: win }); } return a; } };
  }
  const js = LIST.steps.filter(s => s.do === 'page' && /Menu Check/.test(s.js)).map(s => s.js);
  yes('the list has the three steps at the choice page: a new Menu Check, the same one again, and gone', js.length === 3);
  let c = choice(['Adventurer', 'Pattie', '']);
  c.run(js[0]);
  yes('  a new one is made in the empty slot', c.did.join() === 'play new', c.did);
  c = choice(['Adventurer', 'Menu Check']);
  c.run(js[0]);
  yes('  one an earlier run left is forgotten and made again', c.did.join() === 'forget Menu Check,play new', c.did);
  c = choice(['Adventurer', 'Adventurer3']);
  c.run(js[0]);
  yes('  with no slot empty, one a run left under the default name and a number goes', c.did.join() === 'forget Adventurer3,play new', c.did);
  c = choice(['Adventurer', 'Pattie']);
  const said = c.run(js[0]);
  yes('  and with none of those it stops, naming the slots, with nobody touched', c.did.length === 0 && /^!no slot is empty.*Adventurer, Pattie$/.test(said), said);
  c = choice(['Adventurer', 'Menu Check', '']);
  c.run(js[1]);
  yes('  logging in again plays Menu Check', c.did.join() === 'play Menu Check', c.did);
  c = choice(['Adventurer', '']);
  yes('  and never makes a new one for it', /^!Menu Check is in no slot/.test(c.run(js[1])) && !c.did.length, c.did);
  c = choice(['Adventurer', 'Menu Check']);
  yes('  at the end it is forgotten, Adventurer left', c.run(js[2]) === 'forgotten' && c.did.join() === 'forget Menu Check', c.did);
}
{
  const runner = read('scripts/dev/Run-RealClient.ps1');
  yes('the list asks for the time the walk needs, and the runner gives a list the minutes it asks for',
    LIST.minutes >= 45 && /if \(-not \$PSBoundParameters\.ContainsKey\('Minutes'\) -and \$stepsJson\.minutes\) \{ \$Minutes = \[int\]\$stepsJson\.minutes \}/.test(runner));
  const st = LIST.steps.filter(s => s.do === 'racemenu' && s.what === 'all')[0];
  const cap = Number((/FACE_CAP_MS = (\d+)/.exec(read('game/gamemode/character-creation.ts')) || [])[1]);
  const own = Number((/MAKER_MS = (\d+) \* 60000/.exec(PLUGIN) || [])[1]) * 60000;
  yes('  and the walk ends before the server gives the face step up', own > 0 && own < st.timeout && st.timeout < cap, [own, st.timeout, cap]);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
