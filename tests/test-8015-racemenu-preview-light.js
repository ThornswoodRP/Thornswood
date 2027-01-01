'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../game/plugins/thornswood-front.js'), 'utf8');
const first = source.indexOf('  // RaceMenu preview light.');
const last = source.indexOf('  // End RaceMenu preview light.', first);
assert.ok(first >= 0 && last > first, 'the front plugin handles the stock RaceMenu light');

function fixture({ nativeLight, failMove, missingBase } = {}) {
  const handlers = {};
  const updates = [];
  const actions = [];
  let open = false;
  let generation = 0;
  const lightId = 0xff000831;
  const base = { getFormID: () => 0x803, getType: () => 31 };
  const light = {
    getFormID: () => lightId,
    getBaseObject: () => base,
    getPositionX: () => 10, getPositionY: () => 80, getPositionZ: () => 150,
    moveTo: (actor, x, y, z, rotation) => {
      assert.equal(actor, player);
      actions.push(['move', x, y, z, rotation]);
      return failMove ? Promise.reject(Error('movement refused')) : Promise.resolve();
    },
    enableNoWait: (fade) => actions.push(['enable', fade]),
    disableNoWait: (fade) => actions.push(['disable', fade]),
    delete: () => { actions.push(['delete']); return Promise.resolve(); },
  };
  function nativeLightRef() {
    const created = generation;
    return Object.fromEntries(Object.entries(light).map(([name, method]) => [name, (...args) => {
      assert.equal(generation, created, 'a cached native object cannot cross an update');
      return method(...args);
    }]));
  }
  const player = {
    getPositionX: () => 10, getPositionY: () => 20, getPositionZ: () => 30,
    getHeight: () => 120, getAngleZ: () => 0,
    getParentCell: () => ({
      getNumRefs: (type) => { assert.equal(type, base.getType()); return nativeLight ? 1 : 0; },
      getNthRef: (index, type) => { assert.deepEqual([index, type], [0, base.getType()]); return nativeLightRef(); },
    }),
    placeAtMe: (form, count, persists, disabled) => {
      actions.push(['place', form, count, persists, disabled]);
      return nativeLightRef();
    },
  };
  const sp = {
    on: (name, handler) => { handlers[name] = handler; },
    once: (name, handler) => { assert.equal(name, 'update'); updates.push(handler); },
    Game: {
      getPlayer: () => player,
      getFormEx: (id) => { assert.equal(id, lightId); return nativeLightRef(); },
      getFormFromFile: (id, plugin) => {
        assert.deepEqual([id, plugin], [0x803, 'RaceMenu.esp']);
        return missingBase ? null : base;
      },
    },
    ObjectReference: { from: (form) => form },
  };
  new Function('sp', 'guard', 'raceMenuOpen', 'log', source.slice(first, last))(
    sp, (name, handler) => handler, () => open, (reason) => actions.push(['log', reason]),
  );
  return {
    actions,
    open: () => { open = true; },
    event: (eventName, numArg, strArg = '', sender = null) => {
      generation++;
      handlers.modEvent({ eventName, strArg, numArg, sender });
    },
    close: () => { generation++; open = false; handlers.menuClose({ name: 'RaceSex Menu' }); },
    load: () => { open = false; handlers.preLoadGame(); },
    update: () => { generation++; updates.splice(0).forEach(handler => handler()); },
    base,
  };
}

async function main() {
  const game = fixture();
  game.event('RSM_ToggleLight', 1);
  assert.deepEqual(game.actions, []);
  game.open();
  game.event('RSM_Initialized');
  game.event('RSM_ToggleLight', 0);
  await Promise.resolve();
  game.update();
  assert.deepEqual(game.actions, [['place', game.base, 1, false, true], ['move', 0, 60, 120, false]]);
  game.event('RSM_ToggleLight', 1);
  game.event('RSM_Reinitialized');
  game.event('RSM_ToggleLight', 2);
  game.event('RSM_ToggleLight', 0, 'spoof');
  game.event('RSM_ToggleLight', 0, '', {});
  assert.deepEqual(game.actions.slice(2), [['enable', false]]);
  game.event('RSM_ToggleLight', 0);
  game.close();
  assert.deepEqual(game.actions.slice(3), [['disable', false], ['disable', false], ['delete']]);

  const defaultLight = fixture();
  defaultLight.open();
  defaultLight.event('RSM_Initialized');
  await Promise.resolve();
  defaultLight.update();
  assert.deepEqual(defaultLight.actions.slice(2), [['enable', false]],
    'the default light is on after it reaches the preview position');
  defaultLight.close();
  defaultLight.open();
  defaultLight.event('RSM_Initialized');
  await Promise.resolve();
  defaultLight.update();
  assert.deepEqual(defaultLight.actions.slice(-3), [
    ['place', defaultLight.base, 1, false, true], ['move', 0, 60, 120, false], ['enable', false],
  ], 'the next RaceMenu session starts with a fresh light and the stock default');

  const existing = fixture({ nativeLight: true });
  existing.open();
  existing.event('RSM_Initialized');
  existing.event('RSM_ToggleLight', 0);
  existing.event('RSM_ToggleLight', 1);
  existing.close();
  assert.deepEqual(existing.actions, [['disable', false], ['enable', false]],
    'an existing RaceMenu-owned light is toggled without a duplicate or deletion');

  const leaving = fixture();
  leaving.open();
  leaving.event('RSM_Initialized');
  leaving.load();
  await Promise.resolve();
  leaving.update();
  assert.deepEqual(leaving.actions.slice(2), [],
    'a late move completion cannot enable a light after loading starts');

  const failed = fixture({ failMove: true });
  failed.open();
  failed.event('RSM_Initialized');
  await Promise.resolve();
  failed.update();
  assert.deepEqual(failed.actions.slice(2).map((entry) => entry[0]), ['disable', 'delete', 'log'],
    'a refused move disposes of the unused temporary reference');

  const missing = fixture({ missingBase: true });
  missing.open();
  missing.event('RSM_Initialized');
  missing.event('RSM_ToggleLight', 1);
  assert.deepEqual(missing.actions, []);
  console.log('PASS  RaceMenu light lifecycle, event validation, and cleanup');
  console.log('1 passed, 0 failed');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
