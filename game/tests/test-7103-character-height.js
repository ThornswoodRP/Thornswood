'use strict';
// Scenario: systems/creation.md
// RaceMenu close, actor save and reload, and the scripts shipped to observers.
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks();
const w = standIn.world({ name: 'character-height' });
const CELLAR = w.creationCellar();
const HALL = CELLAR.desc;
const POS = CELLAR.pos;
const HEIGHT = 'thornswoodCharacterHeight';
const nord = { name: 'Tall Nord', raceId: 0x13746, isFemale: true, weight: 50 };

function person(id, profileId) {
  const actor = w.person(id, { profileId, name: 'Somebody', finished: false, cell: HALL, pos: POS });
  w.row(actor).appearance = null;
  return actor;
}

const early = person(0xff007100, 7100);
const late = person(0xff007101, 7101);
const old = person(0xff007102, 7102);
const quit = person(0xff007103, 7103);
const invalid = person(0xff007104, 7104);
const actors = [early, late, old, quit, invalid];
t.yes('the gamemode loads', w.boot());
actors.forEach(w.arrive);
w.run(16000);

function say(actor, message) { w.say(actor, message); w.run(100); }
function height(actor) { return w.prop(actor, HEIGHT); }
function stage(actor) { return (w.prop(actor, 'thornswoodChargen') || {}).stage; }

// Run the actual RaceMenu watcher over a scene where the saved NiOverride
// scale can differ from reference scale, and the menu closes once.
const front = fs.readFileSync(path.join(standIn.REPO_DIR, 'game', 'plugins', 'thornswood-front.js'), 'utf8').replace(/\r\n/g, '\n');
const watcherAt = front.indexOf('  let raceWasOpen = false;');
const watcherEnd = front.indexOf('\n  }));', watcherAt) + '\n  }));'.length;
// Date and menuAsks too: the watcher asks about the menu four times a second
// on the clock, and counts the ask for the frame line (#4478).
const watcher = new Function('sp', 'T', 'raceMenuOpen', 'closingGame', 'guard', 'log', 'tellServer', 'Date', 'menuAsks',
  front.slice(watcherAt, watcherEnd));

function closeMenu(asQuit, readHeight, resetHeight) {
  const output = [];
  const nativeCalls = [];
  let open = true;
  let update;
  const playerBase = { getSex: () => 1 };
  const playerBaseForm = {};
  const player = { getBaseObject: () => playerBaseForm };
  const sp = {
    storage: { thornswoodRaceHeightReset: resetHeight },
    Game: { getPlayer: () => player },
    ActorBase: { from: (form) => form === playerBaseForm ? playerBase : null },
    on: (event, fn) => { if (event === 'update') update = fn; },
    callNative: (scope, name, self, actor, firstPerson, female, node, key) => {
      nativeCalls.push([scope, name, self, actor === player, firstPerson, female, node, key]);
      return name === 'GetNodeTransformScale' ? readHeight() : false;
    }
  };
  const clock = { t: 1000000 };
  watcher(sp, { ready: true }, () => open, asQuit, (_, fn) => fn, () => {}, line => output.push(line),
    { now: () => clock.t }, 0);
  update();
  open = false;
  clock.t += 250;
  update();
  clock.t += 250;
  update();
  return { output, nativeCalls };
}

const made = closeMenu(false, () => Math.fround(1.17));
t.yes('the watcher reads the third-person RaceMenu root override once', JSON.stringify(made.nativeCalls) ===
  JSON.stringify([['NiOverride', 'GetNodeTransformScale', undefined, true, false, true, 'NPC', 'RSMPlugin']]));
t.yes('the watcher sends the exact slider step once', made.output.join('|') === '/racemenu|/face done 1.17');
t.yes('a missing RaceMenu scale still closes creation', closeMenu(false, () => { throw Error('unavailable'); }).output.join('|') === '/racemenu|/face done');
t.yes('closing Skyrim sends no preview height', closeMenu(true, () => 1.99).output.join('|') === '/racemenu|/racedown');
const switched = closeMenu(false, () => 1, true);
t.yes('a new profile clears both RaceMenu skeletons before reading its preview',
  switched.nativeCalls.map(call => call[1]).join('|') ===
    'RemoveNodeTransformScale|RemoveNodeTransformScale|RemoveNodeTransformScale|RemoveNodeTransformScale|GetNodeTransformScale');

const colorAt = front.indexOf("  sp.on('modEvent', guard('RaceMenu colors'");
const colorEnd = front.indexOf('\n  }));', colorAt) + '\n  }));'.length;
let colorEvent;
let raceOpen = false;
const colors = [];
const hairForm = { setColor: color => colors.push(['hair', color]) };
const nativePlayer = {};
const nativeBase = { setHairColor: form => colors.push(['apply', form === hairForm]) };
const colorSp = {
  on: (event, fn) => { if (event === 'modEvent') { colorEvent = fn; } },
  Actor: { from: form => form === nativePlayer ? { getBaseObject: () => nativeBase } : null },
  ActorBase: { from: form => form === nativeBase ? form : null },
  ColorForm: { from: form => form },
  Game: {
    getPlayer: () => nativePlayer,
    getFormFromFile: (id, plugin) => id === 0x801 && plugin === 'RaceMenu.esp' ? hairForm : null,
    getNumTintsByType: type => ({ 2: 1, 10: 1, 11: 1, 7: 2 })[type] || 0,
    getTintMaskColor: (type, index) => type === 7 && index === 0 ? -1 : 0,
    setTintMaskColor: (color, type, index) => colors.push(['tint', color, type, index]),
    updateHairColor: () => colors.push(['redraw hair']),
    updateTintMaskColors: () => colors.push(['redraw tints'])
  }
};
new Function('sp', 'raceMenuOpen', 'guard', front.slice(colorAt, colorEnd))(colorSp, () => raceOpen, (_, fn) => fn);
const sendColor = (eventName, strArg, numArg) => colorEvent({ eventName, strArg, numArg });
sendColor('RSM_HairColorChange', '4281558681', 0);
raceOpen = true;
sendColor('RSM_HairColorChange', '4281558681', 0);
sendColor('RSM_TintColorChange', '4281558681', 2000);
sendColor('RSM_TintColorChange', '-1', 10000);
sendColor('RSM_TintColorChange', '-1', 11000);
sendColor('RSM_TintColorChange', '-1', 7001);
sendColor('RSM_TintColorChange', '-1', 7002);
sendColor('RSM_TintColorChange', '-1', 256000);
sendColor('RSM_TintColorChange', ' 1', 7000);
sendColor('RSM_TintColorChange', '4294967296', 7000);
sendColor('RSM_TintColorChange', '1', 7000.5);
sendColor('RSM_OverlayColorChange', '-1', 7000);
colorEvent({ eventName: 'RSM_TintColorChange', sender: {}, strArg: '-1', numArg: 7000 });
t.yes('custom hair, cheeks, nose, chin and warpaint update only valid currently visible controls',
  JSON.stringify(colors) === JSON.stringify([
    ['hair', 4281558681 & 0xffffff], ['apply', true], ['redraw hair'],
    ['tint', 4281558681 | 0, 2, 0], ['redraw tints'],
    ['tint', -1, 10, 0], ['redraw tints'], ['tint', -1, 11, 0], ['redraw tints'],
    ['tint', 0xffffff, 7, 0], ['tint', -1, 7, 1], ['redraw tints']
  ]));

made.output.forEach(line => say(early, line));
t.yes('height waits until the native face arrives', height(early) == null);
w.row(early).appearance = nord;
w.run(3000);
t.yes('the accepted appearance saves the selected scale', stage(early) === 'choosing' && height(early) === 1.17);
say(early, '/face done 1.95');
t.yes('a second close cannot replace the saved scale', height(early) === 1.17);

w.row(late).appearance = nord;
w.run(3000);
t.yes('native appearance can open the panel before any menu report is delivered', stage(late) === 'choosing' && height(late) == null);
say(late, '/face done 0.79');
t.yes('the pending menu close also saves height after native appearance', height(late) === 0.79);

w.row(old).appearance = nord;
say(old, '/face done');
w.run(3000);
t.yes('old clients still finish creation with default height', stage(old) === 'choosing' && height(old) == null);

say(quit, '/racemenu');
say(quit, '/racedown');
t.yes('the quit leaves no saved height', height(quit) == null);
w.row(quit).appearance = nord;
w.run(3000);
say(quit, '/face done 1.87');
t.yes('a stale close after a down signal cannot set height in the panel', height(quit) == null);

w.row(invalid).appearance = nord;
say(invalid, '/face done 2.01');
w.run(3000);
t.yes('an invalid height does not block the face or become stored', stage(invalid) === 'choosing' && height(invalid) == null);

CELLAR.open(early, 'whiterun');
w.run(100);
say(early, '/pick town whiterun');
say(early, '/face done 1.65');
t.yes('finished characters ignore height submitted in chat', stage(early) === 'done' && height(early) === 1.17);

t.yes('the change form retains height through restart', w.restart().loaded && height(early) === 1.17 && height(late) === 0.79);
const prop = w.propertyDefinition(HEIGHT);
t.yes('the persisted scale is visible to its owner and nearby observers', !!prop && prop.isVisibleByOwner && prop.isVisibleByNeighbors);
if (prop) {
  const own = new Function('ctx', prop.updateOwner);
  const neighbor = new Function('ctx', prop.updateNeighbor);
  const calls = [];
  let menuOpen = true;
  let loaded = false;
  const ref = { is3DLoaded: () => loaded };
  const ctx = {
    refr: ref, state: {}, value: height(early), get: key => key === 'appearance' ? nord : undefined,
    sp: {
      storage: require('../../tests/fixtures/engine-storage')(),
      Ui: { isMenuOpen: () => menuOpen },
      callNative: (scope, name, self, actor, firstPerson, female, node, key, scale) => {
        if (scope !== 'NiOverride' || self !== undefined || actor !== ref || !female || node !== 'NPC') throw Error('wrong transform');
        calls.push([name, firstPerson, key, scale]);
      }
    }
  };
  own(ctx);
  loaded = true;
  own(ctx);
  t.yes('the saved value leaves a live RaceMenu preview alone', calls.length === 0);
  menuOpen = false;
  ctx.sp.storage.ownerInventorySettling = true;
  own(ctx);
  t.yes('the owner waits for the synthetic save and its new skeleton', calls.length === 0);
  delete ctx.sp.storage.ownerInventorySettling;
  own(ctx);
  own(ctx);
  t.yes('the owner applies both skeletons once', JSON.stringify(calls) === JSON.stringify([
    ['AddNodeTransformScale', false, 'RSMPlugin', 1.17], ['UpdateNodeTransform', false, undefined, undefined],
    ['AddNodeTransformScale', true, 'RSMPlugin', 1.17], ['UpdateNodeTransform', true, undefined, undefined]
  ]));
  const freshFace = { ...nord };
  ctx.get = key => key === 'appearance' ? freshFace : undefined;
  calls.length = 0;
  own(ctx);
  t.yes('rejoining as the same character applies the value to the new appearance', calls.length === 4);
  ctx.state = {};
  calls.length = 0;
  loaded = false;
  neighbor(ctx);
  t.yes('nearby clients wait to apply height until the actor has 3D', calls.length === 0);
  loaded = true;
  neighbor(ctx);
  neighbor(ctx);
  t.yes('nearby clients apply the third-person skeleton once', JSON.stringify(calls) === JSON.stringify([
    ['AddNodeTransformScale', false, 'RSMPlugin', 1.17], ['UpdateNodeTransform', false, undefined, undefined]
  ]));
  ctx.value = 1;
  calls.length = 0;
  neighbor(ctx);
  t.yes('the neutral value removes the RaceMenu height override', calls[0]?.[0] === 'RemoveNodeTransformScale');
}

t.yes('no gamemode call or timer failed', w.faults.length === 0 && w.threw.length === 0);
t.done(w);
