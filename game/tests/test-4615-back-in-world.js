// test-4615-back-in-world.js
//
//     node game/tests/test-4615-back-in-world.js
//
// Coming back into the world after leaving it (#4615). Every way out of the
// world clears __thornswoodInWorld and quits to the main menu, and only the
// first arrival set the flag again, so after a return the idle check, the end
// of the choice and everything else that asks whether the world is there
// stayed off for the rest of the game.
//
// The real loadGame handler and cameBack, lifted out of thornswood-front.js,
// run against a stand-in game that sends update the way SkyrimPlatform does
// after one of our own quits: on through the main menu (25 Nov, main: the
// update pulse logged "menu yes [Main Menu, Fader Menu]" after the server
// ended a session). The flag must go up only once the world is back (a pick
// connected again, a character, no menu), never in the old world's last
// frames before the main menu nor at the main menu itself, and a choice still
// up comes down the way the first arrival takes it down.
//
// #7473: after such a quit skymp5-client places the picked character by a
// move, with no load, because update runs. The arrival used to wait for a
// load, so on 27 Nov on main the flag never came back, and every second
// Change character said "you left the world".
//
// Read only.
const fs = require('fs');
const path = require('path');
const REPO_DIR = path.join(__dirname, '..', '..');
const SRC = process.env.FRONT || path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js');
const src = fs.readFileSync(SRC, 'utf8').split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

/** One whole two-space-indented function, by its first line. */
function lift(first) {
  const a = src.indexOf(first);
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }\n', a);
  return b < 0 ? null : src.slice(a, b + 4);
}
/** A two-space-indented sp.on(...) block, by its first line. */
function liftOn(first) {
  const a = src.indexOf(first);
  if (a < 0) { return null; }
  const b = src.indexOf('\n  }));\n', a);
  return b < 0 ? null : src.slice(a, b + 7);
}

const came = lift('  function cameBack(now) {');
const onLoad = liftOn("  sp.on('loadGame', guard('world load', () => {");
const onPlace = liftOn("  sp.on('update', guard('place', () => {");
// The ground under the feet and the place word the tick asks for (#4653).
const groundAt = src.indexOf('  const SNOW_GROUND');
const groundTo = src.indexOf('\n  }\n', src.indexOf('  function placeKind(')) + 4;
const ground = groundAt >= 0 && groundTo > groundAt ? src.slice(groundAt, groundTo) : '';
yes('cameBack is in the plugin', came !== null);
yes('and the world load it waits on', onLoad !== null);
yes('the place report samples the world', onPlace !== null);

// The tick asks it on every frame after the first arrival, before anything
// else the world frame does.
const tickAt = src.indexOf("sp.on('update', guard('tick', () => {");
const firstArrival = src.indexOf('    if (phase === 0) {', tickAt);
const asks = src.indexOf('    if (cameBack(now)) { return; }', tickAt);
const arbiter = src.indexOf('    if (phase >= 2) {', tickAt);
yes('the tick asks after the first arrival and before the focus arbiter',
    tickAt > 0 && firstArrival > tickAt && asks > firstArrival && arbiter > asks);

// Every way out clears the flag and closes the connection before the quit,
// which is what cameBack's two waits stand on.
const ways = [
  ['the idle check', '  function afkOut(why) {'],
  ['the server ending the session', '  function sessionEnded(sentence) {'],
  ['a refusal or failed arrival', '  function leaveFailedJoin(sentence, showName) {'],
  ['Change character', '  function switchLeave() {']
];
for (const [what, first] of ways) {
  const body = lift(first);
  const flag = body ? body.indexOf('globalThis.__thornswoodInWorld = false') : -1;
  const closed = body ? body.indexOf('destroyClient()') : -1;
  const quit = body ? body.indexOf('quitToMainMenu()') : -1;
  yes('leaving through ' + what + ' clears the flag and closes the connection before the main menu',
      flag !== -1 && closed !== -1 && quit !== -1 && flag < quit && closed < quit);
}

function game() {
  const actorAtHearth = {
    getPositionX: () => 0, getPositionY: () => 0, getPositionZ: () => 0,
    isSwimming: () => false, getParentCell: () => null
  };
  const g = {
    menus: { 'Main Menu': false, 'Loading Menu': false },
    player: actorAtHearth,
    connected: true,
    choice: false,
    gone: 0,
    hudPages: 0,
    logs: [],
    placeReports: [],
    fireDistance: 125,
    world: { __thornswoodInWorld: true },
    clock: 1000000
  };
  const handlers = {};
  const sp = {
    on: function (name, fn) { handlers[name] = fn; },
    Game: { getPlayer: function () { return g.player; }, getFormEx: id => ({ id }) },
    Weather: { getCurrentWeather: () => g.sky || null, from: f => f && {
      getFormID: () => f.id, getClassification: () => f.id === 0x1e00088a ? 2 : 1
    } },
    callNative: () => '',
    mpClientPlugin: { isConnected: function () { return g.connected; } }
  };
  const gameMenuOpen = function () {
    for (const k in g.menus) { if (g.menus[k]) { return true; } }
    return false;
  };
  const choiceUp = function () { return g.choice; };
  const menuGone = function () { g.gone++; g.choice = false; };
  const hudPageUp = function () { g.hudPages++; };
  const log = function () { g.logs.push(Array.prototype.join.call(arguments, ' ')); };
  const guard = function (name, fn) { return fn; };
  const clockDate = { now: function () { return g.clock; } };
  const fn = new Function('sp', 'globalThis', 'gameMenuOpen', 'choiceUp', 'menuGone', 'hudPageUp', 'log', 'guard', 'Date', 'PROFILE', 'tellServer', 'fireDistance',
    'let menuPhase = 0;\nconst chooseAtMenu = true;\nlet relogAt = 0;\n' + require('../../tests/fixtures/menu-phase.js') + 'let loadedOutOfWorld = 0;\n' +
    'let placeAt = 0, placeFireAt = 0, placeSaid = "", placeFire = -1, placeBeat = 0, fireFlame = -1;\n' +
    'const FIRE_INSIDE = 90, PLACE_FAST = 250, PLACE_SLOW = 1000, PLACE_LIVE = 100, PLACE_BEAT = 30000;\n' +
    'const say = () => {};\n' + ground + '\n' + onLoad + '\n' + came + '\n' + onPlace +
    '\nreturn { frame: cameBack, menuPhase: function () { return menuPhase; },' +
    ' relog: function (at) { relogAt = at; } };');
  g.api = fn(sp, g.world, gameMenuOpen, choiceUp, menuGone, hudPageUp, log, guard, clockDate, 7,
    line => g.placeReports.push(line), () => g.fireDistance);
  g.samplePlace = () => {
    g.clock += 1000;
    handlers.update();
  };
  // Update frames, on through the main menu, as after our own quit.
  g.frames = function (n) {
    let any = false;
    for (let i = 0; i < n; i++) {
      g.clock += 16;
      any = g.api.frame(g.clock) || any;
    }
    return any;
  };
  g.load = function () { handlers.loadGame(); };
  // A way out: flag down and connection closed, backToChoice clears
  // relogAt, then a few frames of the old world while the quit lands, then
  // the main menu, where update goes on.
  g.leave = function () {
    g.world.__thornswoodInWorld = false;
    g.connected = false;
    g.api.relog(0);
    g.frames(10);
    g.menus['Main Menu'] = true;
    g.frames(30);
  };
  // A pick: relogAs connects again while the main menu is still up, then the
  // character is placed. By a move (how 'move', what the client does after
  // our own quit, 27 Nov) there is no load; by a load there is.
  g.pick = function (how) {
    g.choice = false;
    g.api.relog(g.clock);
    g.connected = true;
    g.frames(20);
    g.menus['Main Menu'] = false;
    g.menus['Loading Menu'] = true;
    if (how === 'load') { g.load(); }
    g.frames(30);
    g.menus['Loading Menu'] = false;
  };
  return g;
}

if (came && onLoad && onPlace) {
  // #9497. The map draws WorldMapWeather, but the character stays in the
  // rain. Keep sampling the ground, water and fire while the map is open.
  {
    const g = game();
    g.sky = { getFormID: () => 0xa6858, getClassification: () => 0 };
    g.world.thornswoodOpenMap = { skyId: 0x1e00088a };
    g.samplePlace();
    g.fireDistance = 250;
    g.samplePlace();
    g.world.thornswoodOpenMap.skyId = 0x1e000817;
    g.samplePlace();
    yes('the character keeps the rain, latest fire distance and regional fog on the map',
        g.placeReports.join('|') === '/place rain 1e00088a 0 0 0 125|/place rain 1e00088a 0 0 0 250|/place outdoors 1e000817 0 0 0 250');
    g.world.thornswoodOpenMap = null;
    g.sky = null;
    g.samplePlace();
    yes('closing the map goes back to the weather over the character',
        g.placeReports.at(-1) === '/place outdoors - 0 0 0 250');
  }
  // R1: in the world, a save something else loads is not an arrival.
  {
    const g = game();
    g.load();
    yes('R1 in the world, nothing to do', !g.frames(20) && g.logs.length === 0);
  }

  // R2: THE BUG. Out to the choice and back in.
  {
    const g = game();
    g.frames(5);
    g.leave();
    yes('R2 the old world\'s last frames do not count as arriving',
        g.world.__thornswoodInWorld === false);
    g.choice = true;
    g.frames(30);
    yes('R2 nor does the main menu, where update goes on', g.world.__thornswoodInWorld === false);
    g.pick('load');
    yes('R2 nor does the loading screen', g.world.__thornswoodInWorld === false);
    const arrived = g.frames(1);
    yes('R2 THE BUG: back in the world, it is marked as back',
        arrived && g.world.__thornswoodInWorld === true);
    yes('R2 the menu stands down', g.api.menuPhase() === 9);
    yes('R2 the bars are drawn again, once (#10721)', g.hudPages === 1);
    yes('R2 and says so in the log', g.logs.join('\n').indexOf('back in the world as profile 7') !== -1);
    yes('R2 a choice already closed by the pick is left alone', g.gone === 0);
    yes('R2 once, not every frame after', !g.frames(50) && g.logs.length === 1);
  }

  // R3: the old world's last frames still connected (a close that did not
  // take): no pick since the flag went down, so no arrival.
  {
    const g = game();
    g.world.__thornswoodInWorld = false;
    g.frames(10);
    yes('R3 no pick since leaving, no arrival even while connected',
        g.world.__thornswoodInWorld === false);
  }

  // R9: #7473. The pick placed by a move, with no load at all.
  {
    const g = game();
    g.leave();
    g.pick('move');
    yes('R9 the pick connected at the main menu is not yet an arrival',
        g.world.__thornswoodInWorld === false);
    const arrived = g.frames(1);
    yes('R9 THE BUG: placed by a move with no load, it is marked as back',
        arrived && g.world.__thornswoodInWorld === true &&
        g.logs.some(function (l) { return /back in the world as profile 7 .*after the pick connected again/.test(l); }));
  }

  // R4: the world came, but the connection did not.
  {
    const g = game();
    g.leave();
    g.pick();
    g.connected = false;
    g.frames(20);
    yes('R4 a world with no connection is not the server\'s world',
        g.world.__thornswoodInWorld === false);
    g.connected = true;
    g.frames(1);
    yes('R4 then connected, it is', g.world.__thornswoodInWorld === true);
  }

  // R5: the world comes with the choice still up.
  {
    const g = game();
    g.leave();
    g.choice = true;
    g.api.relog(g.clock);
    g.connected = true;
    g.menus['Main Menu'] = false;
    g.choice = true;
    g.frames(1);
    yes('R5 a choice still up is taken down, as at the first arrival',
        g.world.__thornswoodInWorld === true && g.gone === 1);
  }

  // R6: out and back twice.
  {
    const g = game();
    for (let round = 1; round <= 2; round++) { g.leave(); g.pick(round === 1 ? 'load' : 'move'); g.frames(3); }
    yes('R6 each return is marked', g.world.__thornswoodInWorld === true &&
        g.logs.filter(function (l) { return l.indexOf('back in the world') !== -1; }).length === 2);
  }

  // R7: no character yet after the pick, so nothing is claimed.
  {
    const g = game();
    g.leave();
    g.player = null;
    g.pick();
    g.frames(10);
    yes('R7 no character, no arrival', g.world.__thornswoodInWorld === false);
    g.player = { id: 0x14 };
    g.frames(1);
    yes('R7 then the character is there, and it is', g.world.__thornswoodInWorld === true);
  }

  // Keep the position, sky and fire identical across two connections.
  // The new session needs the first report even though the text is the same.
  {
    const g = game();
    g.samplePlace();
    const report = g.placeReports[0];
    yes('R8 the first world samples the nearby fire', report === '/place outdoors - 0 0 0 125');
    g.leave();
    g.pick();
    g.fireDistance = 250;
    g.samplePlace();
    yes('R8 a world still waiting for confirmed arrival sends no place report', g.placeReports.length === 1);
    g.frames(1);
    g.fireDistance = 125;
    g.samplePlace();
    g.samplePlace();
    yes('R8 the same place is reported once to the returned session',
        g.placeReports.length === 2 && g.placeReports[1] === report);
  }
}

// The world can still have a party invitation or an action bar when
// Change character opens the choice. Read the actual fixed layers.
{
  function ui(name) {
    return fs.readFileSync(path.join(REPO_DIR, 'game', 'ui', 'thornswood-' + name + '.js'), 'utf8');
  }
  function layer(source, selector) {
    const line = source.split('\n').find(line => line.includes(selector));
    const match = line && /z-index:(\d+)/.exec(line);
    return match ? Number(match[1]) : NaN;
  }
  const selector = ui('select');
  const choice = layer(selector, '#ts-select{position:fixed');
  yes('The choice covers party invitations and maneuvers after Change character',
      choice > layer(ui('party'), '#ts-ask{position:fixed') &&
      choice > layer(ui('maneuvers'), "ID + '{position:fixed"));
  yes('The loading page can still cover the choice and the choice can leave the world',
      choice < layer(ui('loadscreen'), "ID + '{position:fixed") &&
      selector.includes('#ts-select.gone{display:none}'));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
