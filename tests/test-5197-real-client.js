// test-5197-real-client.js
//
// #5197. The scripted real game run on One: game/plugins/thornswood-test.js
// walks the real game through a list of steps, and
// scripts/dev/Run-RealClient.ps1 starts the launcher, presses Play, takes the
// screenshots and presses the keys the plugin asks for.
//
// This runs the real plugin in vm with a fake Skyrim Platform, a fake disk
// and a fake clock, and plays the runner's half by hand, and checks:
//   - it idles with no run file, and with no dev answer on disk, so a retail
//     game never runs one;
//   - it takes the run file and deletes it, so the next ordinary Play does
//     not run it again;
//   - each kind of step passes on what it waits for, asks the runner and
//     waits for its answer (a menu wait also on a menu that opened and closed
//     between two ticks, as a loading screen does), and the run ends with a done line and an end ask;
//   - a step that times out fails, asks for a screenshot named after it, and
//     ends the run as failed, unless it is a wait with skip (or a page step
//     answered with its skipIf word), which passes
//     over the steps that deal with what it waited for (creation, for a
//     character the server has not got);
//   - a watch of bones (#8603) reads only creatures of the race it names,
//     writes an event with their animation state when a node rises or jumps,
//     asks no more pictures than it is allowed, and passes either way;
//   - an actor face step stands before a named actor, a click asks the
//     runner for a mouse button and is pressed only as the run's own step,
//     and a hit watch writes the character's own blows and the faced
//     actor's health before and after (#9552, blows.json);
//   - every step in tests/real-client/*.json is one the plugin knows, every
//     list's own creation steps make a new character on the real panel, and
//     the runner names the same three files the plugin does;
//   - the runner's Windows helper compiles under PowerShell 7, where pwsh is;
//   - a game that sits -StallMinutes without taking the run is looked at
//     (stacks and wait chains with the run, a dump beside it) and the run
//     ends as stalled (#8888), and the stall helper's native offsets match;
//   - the run needs a Dev install of its own and changes no install's
//     channel (#9863), and Play waits for dev's launcher;
//   - -Publish puts the run on a draft Release of its own, since a build's
//     Release is immutable once published, and writes nothing on the Dev
//     Deployment, whose statuses only the box writes (#9864);
//   - the runner reads the results file sharing writing, so the plugin's
//     append never fails under it, and takes only whole lines (on a file in
//     the system's temp folder).
//
// Reads only, but for that config.json and that results file, each in a
// folder of its own in the system's temp, removed after.
'use strict';
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('./fixtures/plugin-pass');
const CR = String.fromCharCode(13);
function read(p) {
  return fs.readFileSync(path.isAbsolute(p) ? p : path.join(REPO_DIR, p), 'utf8').split(CR).join('');
}
const PLUGIN = read(process.env.PLUGIN || path.join('game', 'plugins', 'thornswood-test.js'));
const RUNNER = read(path.join('scripts', 'dev', 'Run-RealClient.ps1'));
const WATCH_TEXT = read(path.join('scripts', 'dev', 'Watch-RealClient.ps1')) || '';
const escPages = require('./fixtures/esc-pages');
const escCharacter = require('./fixtures/esc-character');
const OUR_ADDRESS = JSON.parse(read(path.join('scripts', 'vps', 'vps.json'))).address;

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const RUN = 'Data/Platform/thornswood-test-run.json';
const OUT = 'Data/Platform/thornswood-test-results.jsonl';
const ACK = 'Data/Platform/thornswood-test-ack.txt';
const DEV = '../Profile/dev-allowed.txt';

/*
  The game around the plugin. opts.dev: the site's dev answer on disk.
  opts.steps: the run file's steps, or none for no run file.
*/
function game(opts) {
  let now = Date.now();
  const files = {};
  files['Data/Platform/Plugins/skymp5-client-settings.txt'] = JSON.stringify({ 'server-ip': OUR_ADDRESS, gameData: { profileId: 1 } });
  files['Data/Platform/thornswood-session.txt'] = String(now);
  if (opts.dev !== false) { files[DEV] = 'yes'; }
  if (opts.steps) { files[RUN] = JSON.stringify({ id: 'run-1', steps: opts.steps }); }
  const fakeFs = {
    readFileSync: function (p) {
      if (!Object.prototype.hasOwnProperty.call(files, p)) { throw new Error('ENOENT ' + p); }
      return files[p];
    },
    writeFileSync: function (p, text) { files[p] = String(text); },
    appendFileSync: function (p, text) { files[p] = (files[p] || '') + String(text); },
    unlinkSync: function (p) {
      if (!Object.prototype.hasOwnProperty.call(files, p)) { throw new Error('ENOENT ' + p); }
      delete files[p];
    }
  };
  const handlers = {};
  const world = { cell: null };
  const pageRuns = [];
  const sp = {
    on: function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    printConsole: function () { },
    getPlatformVersion: function () { return 'test'; },
    browser: { executeJavaScript: function (src) { pageRuns.push(src); } },
    Game: {
      getPlayer: function () { return world.pc || { getParentCell: function () { return world.cell; } }; },
      getCurrentCrosshairRef: function () { return world.crosshair || null; }
    }
  };
  const FakeDate = { now: function () { return now; }, parse: Date.parse };
  const sandbox = {
    skyrimPlatform: sp,
    require: function (name) { if (name === 'fs') { return fakeFs; } throw new Error(name); },
    console: console, Date: FakeDate, JSON: JSON, Number: Number, String: String,
    Math: Math, Array: Array, Object: Object, RegExp: RegExp, isFinite: isFinite
  };
  if (typeof opts.before === 'function') { opts.before(sp); }
  vm.createContext(sandbox);
  pluginPass.load(sandbox, PLUGIN, { filename: 'thornswood-test.js' });
  function fire(name, ev) { (handlers[name] || []).forEach(function (fn) { fn(ev); }); }
  function lines() {
    return String(files[OUT] || '').split('\n').filter(Boolean).map(function (l) { return JSON.parse(l); });
  }
  return {
    files: files, handlers: handlers, world: world, pageRuns: pageRuns, lines: lines, box: sandbox, fire: fire,
    // A frame: time moves on by ms, then update and tick, as the game sends them.
    frame: function (ms) { now += ms || 16; fire('update'); fire('tick'); },
    // A frame of a paused game: tick comes, update does not.
    tickOnly: function (ms) { now += ms || 16; fire('tick'); },
    menu: function (name, open) { fire(open ? 'menuOpen' : 'menuClose', { name: name }); },
    button: function (ev) { fire('buttonEvent', ev); },
    page: function () { fire('browserMessage', { arguments: [].slice.call(arguments) }); },
    // The runner's half: answer every ask so far.
    ack: function (reply) {
      const asks = lines().filter(function (l) { return l.t === 'ask'; });
      if (asks.length) {
        const ask = asks[asks.length - 1];
        files[ACK] = JSON.stringify(Object.assign({ n: ask.n, ok: true, note: '' }, reply));
      }
      return asks;
    }
  };
}

// ----------------------------------------------------- it idles unless --
{
  const g = game({ steps: null });
  yes('no run file: the plugin hooks nothing', Object.keys(g.handlers).length === 0);
  yes('and writes nothing', !g.files[OUT]);
}
{
  const g = game({ dev: false, steps: [{ do: 'end' }] });
  yes('no dev answer on disk: the plugin hooks nothing, even with a run file there', Object.keys(g.handlers).length === 0);
  yes('and leaves the file alone', !!g.files[RUN] && !g.files[OUT]);
}

// A weather step (#9497): forces the weather it names with the game's own
// ForceActive and passes once the game says it is on; without a form it
// reads the one on. Each writes a weather line; a form not in the load order
// fails, naming it.
{
  function skyGame(steps, has) {
    const g = game({ steps: steps });
    const sky = { on: 0x81a, forced: [] };
    const weather = function (id) { return { getFormID: function () { return id; }, forceActive: function (o) { sky.forced.push([id, o]); sky.on = id; } }; };
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { return has[id.toString(16) + ':' + file] ? weather(id) : null; };
    g.box.skyrimPlatform.Weather = { from: function (f) { return f; }, getCurrentWeather: function () { return weather(sky.on); } };
    const cell = { getFormID: function () { return 0x3c; } };
    g.world.cell = cell;
    g.world.pc = {
      getFormID: function () { return 0x14; }, getParentCell: function () { return cell; },
      getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; }
    };
    for (let i = 0; i < 8; i++) { g.frame(16); }
    return { g: g, sky: sky, st: g.lines().filter(function (l) { return l.t === 'step'; }), w: g.lines().filter(function (l) { return l.t === 'weather'; }) };
  }
  const rain = skyGame([{ do: 'weather', form: 'c8220:Skyrim.esm', label: 'rain' }, { do: 'weather', label: 'after' }, { do: 'end' }], { 'c8220:Skyrim.esm': true });
  yes('a weather step forces the weather it names, once, with ForceActive(true)', rain.sky.forced.length === 1 && rain.sky.forced[0][0] === 0xc8220 && rain.sky.forced[0][1] === true);
  yes('  passes once the game has it on, naming it', !!rain.st[0] && rain.st[0].ok && /rain: forced c8220:Skyrim\.esm, on after/.test(rain.st[0].note));
  yes('  a weather step with no form reads the one on and passes', !!rain.st[1] && rain.st[1].ok && /after: the weather on is c8220/.test(rain.st[1].note));
  yes('  each writes a weather line', rain.w.length === 2 && rain.w[0].forced === 'c8220:Skyrim.esm' && rain.w[0].on === 'c8220' && rain.w[1].on === 'c8220' && !('forced' in rain.w[1]));
  const none = skyGame([{ do: 'weather', form: 'c8220:Nope.esp' }, { do: 'end' }], {});
  yes('a weather not in the load order fails the step and names it', !!none.st[0] && none.st[0].ok === false && /not "c8220:Nope\.esp"/.test(none.st[0].note) && none.sky.forced.length === 0);
}

// Inventory input receipts contain only the scripted key and bounded state.
{
  const g = game({ steps: [
    { do: 'key', code: 23, inventoryTrace: true },
    { do: 'wait', for: 'menu', menu: 'InventoryMenu', open: false },
    { do: 'shot', name: 'inventory-closed' },
    { do: 'key', code: 23 },
    { do: 'end' }
  ] });
  const receipts = () => g.lines().filter(l => l.t === 'inventory-key');
  const event = { device: 0, code: 23, isDown: true, isUp: false, userEventName: 'Quick Inventory' };
  g.button(event);
  yes('an inventory trace is idle before the runner is asked', receipts().length === 0);
  g.menu('InventoryMenu', true);
  g.frame();
  g.button({ ...event, code: 36 });
  g.button({ ...event, device: 2 });
  g.button({ ...event, isRepeating: true });
  g.button({ ...event, isHeld: true });
  g.button({ ...event, userEventName: '' });
  g.button(event);
  g.ack();
  g.frame(300);
  g.menu('InventoryMenu', false);
  g.frame();
  g.button({ ...event, isDown: false, isUp: true, userEventName: 'ignored event name' });
  const got = receipts();
  yes('records one physical down and later up even after the release wait has already passed',
    got.length === 2 && got[0].phase === 'down' && got[1].phase === 'up' && got.every(l => l.i === 0) && got[0].inventoryOpen && !got[1].inventoryOpen);
  yes('receipts distinguish no action and another action without storing raw action values',
    got.length === 2 && got[0].action === 'none' && got[1].action === 'other' && !JSON.stringify(got).includes('ignored event name'));
  g.frame();
  g.ack();
  g.frame(300);
  g.frame();
  g.button(event);
  yes('an untraced key step retires the inventory probe', receipts().length === 2);
}
{
  const g = game({ steps: [{ do: 'key', code: 23, inventoryTrace: true }, { do: 'end' }] });
  const event = { device: 0, code: 23, isDown: true, userEventName: 'Quick Inventory' };
  g.frame();
  g.button(event);
  g.frame(6000);
  g.button({ ...event, isDown: false, isUp: true });
  const receipts = g.lines().filter(l => l.t === 'inventory-key');
  yes('a named Inventory action is reported and releases past the trace deadline are ignored',
    receipts.length === 1 && receipts[0].action === 'inventory');
}

// --------------------------------------------------------- a whole run ----
{
  const g = game({ steps: [
    { do: 'page', js: '!!window.thornswoodSelect' },
    { do: 'shot', name: 'choice page' },
    { do: 'wait', for: 'world' },
    { do: 'key', code: 36 },
    { do: 'wait', for: 'message', match: ['thornswood-front', 'journal:opened'] },
    { do: 'wait', for: 'menu', menu: 'InventoryMenu', open: true },
    { do: 'wait', for: 'menu', menu: 'InventoryMenu', open: false },
    { do: 'end' }
  ] });
  yes('the run file is taken and deleted, so the next Play does not run it', !g.files[RUN]);
  yes('the start line says how many steps', g.lines()[0] && g.lines()[0].t === 'start' && g.lines()[0].steps === 8);

  g.frame();
  yes('a page step asks the page', g.pageRuns.length === 1 && g.pageRuns[0].indexOf('!!window.thornswoodSelect') >= 0);
  const id = /"page","([^"]+)"/.exec(g.pageRuns[0]);
  g.page('thornswood-test', 'page', id ? id[1] : '', 'false');
  g.frame(100);
  yes('an answer of false does not pass it', !g.lines().some(function (l) { return l.t === 'step'; }));
  g.frame(500);
  yes('and it asks again half a second on', g.pageRuns.length === 2);
  const id2 = /"page","([^"]+)"/.exec(g.pageRuns[1]);
  g.page('thornswood-test', 'page', id2 ? id2[1] : '', 'true');
  g.frame();
  const s0 = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('an answer of true passes it', s0.length === 1 && s0[0].ok === true && s0[0].i === 0);

  g.frame();
  let asks = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('a shot asks the runner, by name', asks.length === 1 && asks[0].do === 'shot' && asks[0].arg === 'choice page');
  g.frame(1000);
  yes('and waits for its answer', g.lines().filter(function (l) { return l.t === 'step'; }).length === 1);
  g.ack();
  g.frame(300);
  yes('the runner\'s answer ends the step', g.lines().filter(function (l) { return l.t === 'step' && l.ok; }).length === 2);

  g.frame(); g.frame();
  yes('waiting for the world while a menu is up', g.lines().filter(function (l) { return l.t === 'step'; }).length === 2);
  g.world.cell = {};
  g.menu('Loading Menu', true);
  g.frame();
  yes('a loading screen is not the world', g.lines().filter(function (l) { return l.t === 'step'; }).length === 2);
  g.menu('Loading Menu', false);
  g.frame();
  yes('in a cell with no loading screen is', g.lines().filter(function (l) { return l.t === 'step'; }).length === 3);

  g.frame();
  asks = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('a key asks the runner to press it', asks.length === 2 && asks[1].do === 'key' && asks[1].arg === 36);
  g.page('thornswood-front', 'journal:opened');   // the journal opened before the runner said it pressed
  g.ack();
  g.frame(300);
  g.frame();
  yes('a message that came while the key step ran still counts for the wait after it',
      g.lines().filter(function (l) { return l.t === 'step' && l.do === 'wait' && l.ok; }).length === 2);

  g.frame();
  g.menu('InventoryMenu', true);
  g.frame();
  g.menu('InventoryMenu', false);
  g.frame();
  g.frame();
  g.frame();
  const done = g.lines().filter(function (l) { return l.t === 'done'; });
  yes('the menu waits pass on open and on close, and the run ends passed, 8 of 8',
      done.length === 1 && done[0].ok === true && done[0].passed === 8);
  asks = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('and asks the runner to end it', asks[asks.length - 1].do === 'end' && asks[asks.length - 1].arg === 'pass');
  const before = g.lines().length;
  g.frame(); g.frame(1000);
  yes('nothing more after that', g.lines().length === before);
}

// --------------------------------------- a wait for what may not come ----
// Creation, for a character the server has not got: the race menu opens in
// the hall. For one it has, the wait runs out and the creation steps after it
// are passed over, and the run goes on.
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'RaceSex Menu', open: true, timeout: 1000, skip: 2 },
    { do: 'key', code: 19 },
    { do: 'wait', for: 'menu', menu: 'RaceSex Menu', open: false },
    { do: 'end' }
  ] });
  g.frame(); g.frame(1100);
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('a wait with skip that runs out passes, saying so', st.length >= 1 && st[0].ok === true && /RaceSex Menu to open, so the next 2 step\(s\) are skipped/.test(st[0].note));
  yes('  and the next two steps are skipped, asking the runner nothing', st.length === 3 && st[1].note === 'skipped' && st[2].note === 'skipped' &&
      !g.lines().some(function (l) { return l.t === 'ask'; }));
  g.frame(); g.frame();
  const done = g.lines().filter(function (l) { return l.t === 'done'; });
  yes('  and the run goes on to its end, passed', done.length === 1 && done[0].ok === true && done[0].passed === 4);
}
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'RaceSex Menu', open: true, timeout: 1000, skip: 1 },
    { do: 'key', code: 19 },
    { do: 'end' }
  ] });
  g.frame();
  g.menu('RaceSex Menu', true);
  g.frame();
  g.frame();
  const asks = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('when it comes, the steps after it run', asks.length === 1 && asks[0].do === 'key' && asks[0].arg === 19);
}

// A page step with skipIf: a character the server has placed already needs
// no Starting Location, so the page says so and the steps for it are passed
// over; any other answer passes the step and the run goes on to them.
{
  const steps = [
    { do: 'page', js: 'k()', skip: 2, skipIf: 'placed' },
    { do: 'shot', name: 'home-chosen' },
    { do: 'wait', for: 'menu', menu: 'Loading Menu', open: true },
    { do: 'end' }
  ];
  const g = game({ steps: steps });
  g.frame();
  const id = /"page","([^"]+)"/.exec(g.pageRuns[0] || '');
  g.page('thornswood-test', 'page', id ? id[1] : '', 'placed');
  g.frame(); g.frame();
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('a page step answered with its skipIf word passes, saying so', st.length >= 1 && st[0].ok === true && /the page said placed, so the next 2 step\(s\) are skipped/.test(st[0].note));
  yes('  and the two steps after it are skipped, asking the runner for nothing but the end', st.length >= 3 && st[1].note === 'skipped' && st[2].note === 'skipped' &&
      !g.lines().some(function (l) { return l.t === 'ask' && l.do !== 'end'; }));
  const done = g.lines().filter(function (l) { return l.t === 'done'; });
  yes('  and the run ends passed', done.length === 1 && done[0].ok === true && done[0].passed === 4);

  const h = game({ steps: steps });
  h.frame();
  const id2 = /"page","([^"]+)"/.exec(h.pageRuns[0] || '');
  h.page('thornswood-test', 'page', id2 ? id2[1] : '', 'confirmed Whiterun');
  h.frame(); h.frame();
  const st2 = h.lines().filter(function (l) { return l.t === 'step'; });
  const asks = h.lines().filter(function (l) { return l.t === 'ask'; });
  yes('any other answer passes it and the next step runs', st2.length === 1 && st2[0].note === 'confirmed Whiterun' && asks.length === 1 && asks[0].arg === 'home-chosen');
}

// ----------------------------------- a menu seen only between two ticks ----
// Tick does not come while a loading screen is up, so the trip from the hall
// to the town (16 Nov) opened and closed the Loading Menu between two ticks.
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'Loading Menu', open: true, timeout: 5000 },
    { do: 'end' }
  ] });
  g.frame();
  g.menu('Loading Menu', true);
  g.menu('Loading Menu', false);
  g.frame();
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('a menu that opened and closed between two ticks passes its wait', st.length >= 1 && st[0].ok === true && /opened and closed again/.test(st[0].note));
}
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'InventoryMenu', open: true },
    { do: 'wait', for: 'menu', menu: 'InventoryMenu', open: false },
    { do: 'wait', for: 'menu', menu: 'Loading Menu', open: true, timeout: 1000 },
    { do: 'end' }
  ] });
  g.frame(100);
  g.menu('Loading Menu', true);
  g.menu('Loading Menu', false);
  g.frame(100);
  g.menu('InventoryMenu', true);
  g.frame(100);
  g.menu('InventoryMenu', false);
  g.frame(100);
  g.frame(500); g.frame(600); g.frame(); g.frame();
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and one that came and went before the step before it began does not', st.length >= 3 && st[0].ok && st[1].ok && st[2].ok === false);
}

// ------------------------------------------------------ a failing step ----
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'Journal Menu', open: true, timeout: 1000 },
    { do: 'end' }
  ] });
  g.frame(); g.frame(500);
  yes('a wait inside its time has not failed', !g.lines().some(function (l) { return l.t === 'step'; }));
  g.frame(600);
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('past its time it fails, saying what it waited for', st.length === 1 && st[0].ok === false && /Journal Menu to open/.test(st[0].note));
  const asks = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('and asks for a screenshot named after the step', asks.length === 1 && asks[0].do === 'shot' && asks[0].arg === 'fail-0');
  g.ack();
  g.frame(300);
  const done = g.lines().filter(function (l) { return l.t === 'done'; });
  yes('once it is taken the run ends failed, 0 of 2, without the steps after it',
      done.length === 1 && done[0].ok === false && done[0].passed === 0);
}

// -------------------------------------------- the lists and the runner ----
// A keyboard acknowledgement must say whether delivery succeeded. Merely
// seeing an ask number (the old runner's reply) cannot prove it did.
[
  { reply: { ok: false, note: 'the game window does not have the keyboard' }, ok: false },
  { reply: { ok: false, note: 'SendInput sent 1 of 2 events' }, ok: false },
  { reply: { ok: true, note: '2 events, game window focused' }, ok: true }
].forEach(function (c) {
  const g = game({ steps: [{ do: 'key', code: 36 }, { do: 'end' }] });
  g.frame(); g.ack(c.reply); g.frame(300);
  const step = g.lines().find(function (l) { return l.t === 'step'; });
  yes('key delivery result reaches the step: ' + c.reply.note,
      !!step && step.ok === c.ok && step.note === c.reply.note);
  if (!c.ok) {
    g.ack(); g.frame(300);
    const done = g.lines().find(function (l) { return l.t === 'done'; });
    yes('a rejected key stops the run with zero steps passed', !!done && !done.ok && done.passed === 0);
  }
});
{
  const g = game({ steps: [{ do: 'key', code: 36 }, { do: 'end' }] });
  g.frame(); g.files[ACK] = '1'; g.frame(300);
  const step = g.lines().find(function (l) { return l.t === 'step'; });
  yes('an old numeric acknowledgement cannot pass a key step', !!step && step.ok === false);
}
{
  const g = game({ steps: [{ do: 'key', code: 36 }, { do: 'end' }] });
  g.frame(); g.ack({ n: 2 }); g.frame(300);
  yes('an acknowledgement for another request cannot pass a key step',
      !g.lines().some(function (l) { return l.t === 'step'; }));
}

/* A page step's own script, on the stand-in page. */
function page(m, js) { return vm.runInNewContext(js, { window: m.win, document: m.doc }); }
/* The two creation steps, asked over and over as the plugin asks them, with the server's part played here. */
function runCreation(walk, begin) {
  const m = escPages(), view = escCharacter.creating(Date.now());
  Object.assign(view, { profession: '', 'class': '', picks: null, points: 5 });
  view.hallDoors = Object.assign({}, view.hallDoors, { town: '', walking: false, choice: 0 });
  function put() { m.feed(JSON.parse(JSON.stringify(view))); }
  put(); m.win.thornswoodCreation.open();
  let heard = 0;
  function serve() {
    m.told.slice(heard).forEach(function (l) {
      const spend = /skills:pick spend (\S+)/.exec(l);
      if (spend) {
        view.treeBranches.forEach(function (b) { b.groups.forEach(function (g) { g.skills.forEach(function (s) { if (s.key === spend[1]) { s.points++; } }); }); });
        view.points--; put();
      }
      if (/skills:pick halldoor walk/.test(l)) { view.hallDoors.walking = true; put(); }
      if (/skills:pick town/.test(l)) { view.creating = false; put(); }
    });
    heard = m.told.length;
  }
  function ask(js) { for (let i = 0; i < 60; i++) { const v = page(m, js); serve(); if (v) { return v; } } return ''; }
  const walked = ask(walk);
  if (walked !== 'walking') { return 'never at the doors, at ' + (m.creation() ? m.creation().at() + ': ' + m.creation().foot.text() : 'no panel'); }
  if (view.points || !view.hallDoors.walking) { return 'at the doors with ' + view.points + ' points to place'; }
  Object.assign(view.hallDoors, { walking: false, town: view.towns[0].key, choice: 1 }); put();
  if (!ask(begin)) { return 'nothing to confirm'; }
  return view.creating ? 'not confirmed' : 'made';
}
const creation = {};
{
  const known = [];
  const rx = /case '([a-z]+)':/g;
  let m;
  while ((m = rx.exec(PLUGIN))) { known.push(m[1]); }
  const dir = path.join(REPO_DIR, 'tests', 'real-client');
  const lists = fs.readdirSync(dir).filter(function (n) { return /\.json$/.test(n); });
  yes('tests/real-client has a step list, ' + lists.length + ' in all', lists.length > 0);
  lists.forEach(function (n) {
    let doc = null;
    try { doc = JSON.parse(read(path.join(dir, n))); } catch (e) { doc = null; }
    const bad = doc && Array.isArray(doc.steps) ? doc.steps.filter(function (s) { return known.indexOf(s.do) < 0; }) : null;
    yes(n + ' reads, and every step is one the plugin knows', !!bad && bad.length === 0);
    if (bad && bad.length) { console.log('      unknown: ' + bad.map(function (s) { return s.do; }).join(', ')); }
    yes(n + ' ends with an end step', !!doc && doc.steps.length > 0 && doc.steps[doc.steps.length - 1].do === 'end');
    // The run plays its own character, by the name on its slot, and never
    // the slot the page picks by itself, which is the last played: at 2:08
    // PM on 26 Nov the run joined as somebody's own character.
    if (doc && Array.isArray(doc.steps)) {
      const sel = read(path.join('game', 'ui', 'thornswood-select.js'));
      const picks = doc.steps.filter(function (s) { return s.do === 'page' && /#ts-select/.test(s.js || '') && /querySelector\('\.btn2'\)\.click\(\)|play\(\)/.test(s.js || ''); });
      yes(n + ': its character is picked by the name on its slot, never by Play on whatever is picked',
          picks.length > 0 && picks.every(function (s) { return !/thornswoodSelect\.play\(\)/.test(s.js) && /\.name'\)/.test(s.js) && /textContent==='[^']+'/.test(s.js); }));
      yes(n + ': the slot card, its name and the button that picks it are where the page draws them',
          /el\('div', 'slot'/.test(sel) && /el\('div', 'name'/.test(sel) && /el\('div', 'btn2' \+/.test(sel) && /b\.onclick = function \(\) \{[^}]*play\(\);/.test(sel));
      // When its character is gone (forgotten at the menu, 26 Nov 5:59 PM),
      // the run makes it again in an empty slot, after looking for it by
      // name, and with none empty it fails naming the slots; it never falls
      // back to a taken slot.
      // creation-options.json makes a new character of its own every time and
      // forgets it at the end; tests/test-9531-creation-options.js runs its
      // steps at the choice page and holds whose character they touch.
      // menu-look.json makes one the same way, with the same lines.
      const ownOnly = n === 'creation-options.json' || n === 'menu-look.json';
      if (!ownOnly) { yes(n + ': with its character gone it makes it in an empty slot, looked for after the name, and else fails naming the slots',
          picks.length > 0 && picks.every(function (s) {
            const byName = s.js.indexOf("textContent==='"), byEmpty = s.js.indexOf("classList.contains('empty')");
            return byName >= 0 && byEmpty > byName && /none is empty.*: '\+names\.join/.test(s.js);
          })); }
      // Patrick, 29 Nov 11:20 AM, on Dev: the run may play any existing
      // character. It still takes only one made with the name box's default,
      // Adventurer and a number, after the name and the empty slot, so it
      // never joins as a character somebody named.
      if (!ownOnly) { yes(n + ': with no slot empty it plays a default-named Adventurer<number>, last, and never a named character',
          picks.length > 0 && picks.every(function (s) {
            const byEmpty = s.js.indexOf("classList.contains('empty')"), byDefault = s.js.indexOf('/^Adventurer\\d+$/');
            return byEmpty >= 0 && byDefault > byEmpty;
          })); }
      yes(n + ': an empty slot is drawn with the class empty',
          /\(c \? '' : ' empty'\)/.test(sel));
    }
    // After the face the page's view still says not creating until the
    // server's answer comes, so the run waits for creating before the step
    // that tells a new character from a placed one, inside the race menu's
    // skip (26 Nov, 1:44 PM: placed was read 21 ms after the menu closed).
    if (doc && Array.isArray(doc.steps)) {
      const st = doc.steps;
      const open = st.findIndex(function (s) { return s.do === 'wait' && s.menu === 'RaceSex Menu' && s.open === true; });
      const close = st.findIndex(function (s) { return s.do === 'wait' && s.menu === 'RaceSex Menu' && s.open === false; });
      if (open >= 0 && close > open) {
        const after = st[close + 1] || {};
        yes(n + ': after the race menu closes the run waits for the server to say creating, inside the race menu\'s skip',
            after.do === 'page' && /isCreating\(\)===true/.test(after.js || '') && open + Number(st[open].skip) === close + 1);
      }
    }
    // Where to start is a door of the creation cellar (20 Dec 2026): a new
    // character goes to the doors from Review, stands inside the cellar before
    // a hold door chargen.json places, presses E, and confirms on Review, and a
    // placed one skips all of it and the trip to town.
    if (doc && Array.isArray(doc.steps)) {
      const st = doc.steps;
      const walk = st.findIndex(function (s) { return s.do === 'page' && s.skipIf === 'placed' && /Go to the Doors/.test(s.js || ''); });
      if (walk >= 0) {
        let doors = {};
        try { doors = JSON.parse(read(path.join('game', 'data', 'chargen.json'))).hallDoors || {}; } catch (e) { doors = {}; }
        const refs = Object.keys(doors).map(function (k) { return doors[k].ref; });
        // A look step reads the finished face and a shot takes it, moving nothing, and neither does a pause or a page step that only looks.
        const then = st.slice(walk + 1).filter(function (s) { return s.do !== 'look' && s.do !== 'shot' && s.for !== 'time' && !(s.do === 'page' && !/click|say\(/.test(s.js)); });
        const face = then[0] || {}, key = then[1] || {}, begin = then[2] || {};
        const landed = st[walk + Number(st[walk].skip) + 1] || {};
        yes(n + ': a new character walks to a cellar door chargen.json places, stands inside before it, presses E and confirms',
            face.do === 'face' && face.what === 'ref' && refs.indexOf(face.ref) >= 0 && Number(face.side) === -1 && Number(face.out) > 0 && Number(face.out) < 240 &&
            key.do === 'key' && key.code === 18 && begin.do === 'page' && /=== 'Confirm'|==='Confirm'/.test(begin.js || '') &&
            landed.do === 'wait' && landed.for === 'world');
      }
    }
    // Creation itself, run on the real panel: a renamed button or a step that
    // waits for something new fails here and not two minutes into a run on One
    // (26 Nov: #6454 renamed Home to Starting Location).
    if (doc && Array.isArray(doc.steps)) {
      const walk = doc.steps.filter(function (s) { return s.do === 'page' && s.skipIf === 'placed'; })[0];
      const begin = doc.steps.filter(function (s) { return s.do === 'page' && /__ts5197home/.test(s.js || ''); })[0];
      const key = (walk ? walk.js : '') + (begin ? begin.js : '');
      if (walk && !creation[key]) { creation[key] = runCreation(walk.js, begin ? begin.js : ''); }
      if (walk) { yes(n + ': its creation steps make a new character on the real panel (' + creation[key] + ')', creation[key] === 'made'); }
    }
    if (n === 'switch.json') {
      const presses = doc.steps.filter(function (s) { return s.do === 'page' && /Change Character/.test(s.js || ''); });
      const m = escPages();
      m.feed(escCharacter(Date.now())); m.open('identity');
      const ran = presses.map(function (s) { return page(m, s.js); });
      yes(n + ': its press finds Change character on the Character page, and the plugin is told',
          presses.length === 2 && ran[0] === 'pressed' && m.told.indexOf('thornswood-front menu:switch') >= 0);
    }
  });
  [['thornswood-test-run.json', RUN], ['thornswood-test-results.jsonl', OUT], ['thornswood-test-ack.txt', ACK]].forEach(function (p) {
    yes('the plugin and the runner name the same ' + p[0],
        PLUGIN.indexOf("'" + p[1] + "'") >= 0 && RUNNER.indexOf("'" + p[0] + "'") >= 0);
  });
  // The launcher puts its build's own Data\\Platform files back before Play,
  // so a copy laid in by hand never reaches the game (26 Nov). The runner
  // lays none, and says when the game's plugin is not this checkout's.
  yes('the runner lays no plugin of its own into the game', !/InstallPlugin/.test(RUNNER) && !/Copy-Item[^\n]*thornswood-test\.js/.test(RUNNER));
  yes('  and says, once the game is up, when the game\'s plugin is not this checkout\'s',
      /function Get-PluginMismatch\b/.test(RUNNER) && /Get-FileHash -LiteralPath \$inGame/.test(RUNNER) &&
      /if \(-not \$sawGame\) \{[\s\S]{0,200}\$pluginOff = Get-PluginMismatch/.test(RUNNER) && /if \(\$pluginOff\) \{ \$note = /.test(RUNNER));
  yes('the runner presses the launcher\'s Play by its name in MainWindow.axaml',
      /AutomationIdProperty, 'BtnPlay'/.test(RUNNER) && /x:Name="BtnPlay"/.test(read(path.join('launcher', 'app', 'MainWindow.axaml'))));
  // The run uses a Dev install of its own (#9863): test-9863-dev-install.ps1
  // tries its checks on a made-up install. Here, that they read the names and
  // the port the launcher itself uses.
  const place = read(path.join('launcher', 'app', 'InstallPlace.cs')) || '';
  const checks = read(path.join('scripts', 'dev', 'RealClientInstall.ps1')) || '';
  const cfg = read(path.join('launcher', 'app', 'Config.cs')) || '';
  const dev = read(path.join('launcher', 'app', 'DevBuild.cs')) || '';
  yes('the Dev install\'s launcher is told by the record the launcher writes',
      /"install-root\.txt"/.test(place) && /Join-Path \$launcherHome 'install-root\.txt'/.test(checks) &&
      /Join-Path \$launcherHome 'current\/Thornswood\.exe'/.test(checks));
  ['Channel', 'UpdateBranch', 'ServerPort', 'VoicePort', 'VoiceUrl'].forEach(function (n) {
    yes('the install is told to be dev\'s by ' + n + ', a field config.json keeps',
        new RegExp('\\$cfg\\.' + n + (n === 'VoiceUrl' ? '\\)\\.Trim\\(\\)' : ' -cne ')).test(checks) &&
        new RegExp('\\[JsonInclude[^\\]]*\\] public string ' + n + '\\b').test(cfg));
  });
  yes('and by the dev ports DevBuild names', /DevPort = "7787"/.test(dev) && /\$cfg\.ServerPort -cne '7787'/.test(checks) &&
      /DevVoicePort = "7789"/.test(dev) && /\$cfg\.VoicePort -cne '7789'/.test(checks));
  yes('the runner changes no install\'s channel', !/Set-RunChannel|\$channelFields|\$cfgFile/.test(RUNNER));
  yes('and presses Play only once the launcher in place is dev\'s',
      /\$ch = Get-InstalledChannel\s*\n\s*if \(\$ch -and \$ch -ne 'dev'\)[\s\S]*?continue[\s\S]*?BtnPlay|\$ch = Get-InstalledChannel\s*\n\s*if \(\$ch -and \$ch -ne 'dev'\)[\s\S]*?continue[\s\S]*?\$btn\.Current\.IsEnabled/.test(RUNNER));
}

// The runner's Windows helper is compiled by Add-Type when it starts. On One,
// under PowerShell 7, it failed with CS1069 (Bitmap is in System.Drawing.Common)
// before the launcher started (16 Nov). Compile it here the same way, with the
// text the runner has, wherever PowerShell 7 is.
{
  const cp = require('child_process');
  const from = RUNNER.indexOf("if (-not ('ThornswoodRealClient.Win' -as [type])) {");
  const end = from >= 0 ? RUNNER.indexOf("\n'@\n}", from) : -1;
  yes('the runner has its Windows helper block', from >= 0 && end > from);
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  yes('PowerShell 7 is available for the required keyboard delivery regressions', ver.status === 0);
  const keyFunction = /function Invoke-GameKey\b[\s\S]*?\n}\n/.exec(RUNNER);
  const gameProcessFunction = /function Get-GameProcess\b[\s\S]*?\n}\n/.exec(RUNNER);
  yes('the runner has a testable keyboard delivery function', !!keyFunction);
  yes('the runner has a testable process lookup', !!gameProcessFunction);
  if (ver.status === 0 && keyFunction && gameProcessFunction) {
    // Execute the production PowerShell control flow against fake user32
    // calls. This neither launches a window nor injects any real input.
    const script = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
namespace ThornswoodRealClient {
  public static class Win {
    public static IntPtr Foreground;
    public static bool Activate, MoveOnActivate, LoseOnHold, LoseOnUp, ThrowDown, ThrowHold, ThrowUp, Down, SawDown;
    public static uint DownSent, UpSent;
    public static int Calls;
    public static int NativeCalls;
    public static string Events = "";
    public static bool SetForegroundWindow(IntPtr h) {
      NativeCalls++;
      if (Activate && MoveOnActivate) Foreground = h;
      return Activate;
    }
    public static IntPtr GetForegroundWindow() { NativeCalls++; return Foreground; }
    public static string ForegroundWho() { return "notepad " + Foreground + " \\"Untitled\\""; }
    public static uint SendScan(ushort scan, bool up) {
      Calls++; NativeCalls++; Events += (up ? "U" : "D") + scan + ";";
      if (up) {
        Down = false;
        if (LoseOnUp) Foreground = new IntPtr(99);
        if (ThrowUp) throw new Exception("release error");
        return UpSent;
      }
      if (ThrowDown) throw new Exception("press error");
      Down = DownSent == 1;
      return DownSent;
    }
    public static void Hold(int ms) {
      Events += "H" + ms + ";";
      // A current-state reader samples between down and up, like the CEF
      // listener. Buffered native events alone cannot establish this.
      SawDown = Down;
      if (LoseOnHold) Foreground = new IntPtr(99);
      if (ThrowHold) throw new Exception("hold error");
    }
  }
}
'@
${keyFunction[0]}
${gameProcessFunction[0]}
function Start-Sleep([int]$Milliseconds) { [ThornswoodRealClient.Win]::Hold($Milliseconds) }
function Get-Process { $script:fakeProcess }
$script:fakeProcess = [pscustomobject]@{ MainWindowHandle = [IntPtr]::Zero }
$p = Get-GameProcess
if ($p) {
  $r = Invoke-GameKey $p.MainWindowHandle 36
  if (-not $r.ok) { 'WINDOWLESS ALIVE: ' + $r.note }
}
$script:fakeProcess = $null
if (-not (Get-GameProcess)) { 'TERMINATED ABSENT' }
function Case($name, $handle, $foreground, $activate, $move, $down, $up, $lose, $throwDown=$false, $throwHold=$false, $throwUp=$false, $loseOnUp=$false, $code=36) {
  [ThornswoodRealClient.Win]::Foreground = [IntPtr]$foreground
  [ThornswoodRealClient.Win]::Activate = $activate
  [ThornswoodRealClient.Win]::MoveOnActivate = $move
  [ThornswoodRealClient.Win]::DownSent = $down
  [ThornswoodRealClient.Win]::UpSent = $up
  [ThornswoodRealClient.Win]::LoseOnHold = $lose
  [ThornswoodRealClient.Win]::LoseOnUp = $loseOnUp
  [ThornswoodRealClient.Win]::ThrowDown = $throwDown
  [ThornswoodRealClient.Win]::ThrowHold = $throwHold
  [ThornswoodRealClient.Win]::ThrowUp = $throwUp
  [ThornswoodRealClient.Win]::Down = $false
  [ThornswoodRealClient.Win]::SawDown = $false
  [ThornswoodRealClient.Win]::Calls = 0
  [ThornswoodRealClient.Win]::NativeCalls = 0
  [ThornswoodRealClient.Win]::Events = ''
  $r = Invoke-GameKey ([IntPtr]$handle) $code
  @{name=$name; code=$code; ok=$r.ok; note=$r.note; calls=[ThornswoodRealClient.Win]::Calls; nativeCalls=[ThornswoodRealClient.Win]::NativeCalls; events=[ThornswoodRealClient.Win]::Events; sawDown=[ThornswoodRealClient.Win]::SawDown} | ConvertTo-Json -Compress
}
Case 'unsupported' 42 99 $true $true 1 1 $false -code 200
Case 'zero-code' 42 99 $true $true 1 1 $false -code 0
Case 'fraction' 42 99 $true $true 1 1 $false -code 36.4
Case 'rounded-boundary' 42 99 $true $true 1 1 $false -code 127.4
Case 'preserved-fraction' 42 99 $true $true 1 1 $false -code '127.00000000000000001'
Case 'missing' 0 0 $true $true 1 1 $false
Case 'denied' 42 99 $false $false 1 1 $false
Case 'not-foreground' 42 99 $true $false 1 1 $false
Case 'zero-down' 42 42 $true $true 0 1 $false
Case 'zero-up' 42 42 $true $true 1 0 $false
Case 'lost' 42 42 $true $true 1 1 $true -code 1
Case 'press-error' 42 42 $true $true 1 1 $false $true
Case 'hold-error' 42 42 $true $true 1 1 $false $false $true
Case 'release-error' 42 42 $true $true 1 1 $false $false $false $true
Case 'release-focus' 42 42 $true $true 1 1 $false -loseOnUp $true
Case 'already' 42 42 $false $false 1 1 $false
Case 'activated' 42 99 $true $true 1 1 $false -code 23
`;
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const cases = (r.stdout || '').split('\n').filter(function (l) { return l.trim().startsWith('{'); }).map(JSON.parse);
    yes('a living process without a window reaches the failed-key path instead of the crashed exit',
        /WINDOWLESS ALIVE: no game window/.test(r.stdout || ''));
    yes('a terminated process is still detected as absent', /TERMINATED ABSENT/.test(r.stdout || ''));
    yes('keyboard delivery cases execute without real Windows calls', r.status === 0 && cases.length === 17);
    ['unsupported', 'zero-code', 'fraction', 'rounded-boundary', 'preserved-fraction'].forEach(function (name) {
      const c = cases.find(function (x) { return x.name === name; });
      yes(name + ': invalid code cannot query or change native focus', !!c && !c.ok && c.nativeCalls === 0);
    });
    ['denied', 'not-foreground', 'lost'].forEach(function (name) {
      const c = cases.find(function (x) { return x.name === name; });
      yes(name + ': the note names the window that is in front', !!c && /in front: notepad (99|42) "Untitled"/.test(c.note || ''));
    });
    yes('the runner\'s helper asks Windows which process and title are in front',
        /public static string ForegroundWho\(\)/.test(RUNNER) && /GetWindowThreadProcessId\(h, out pid\)/.test(RUNNER) && /GetWindowText\(h, t, t\.Capacity\)/.test(RUNNER));
    ['unsupported', 'zero-code', 'fraction', 'rounded-boundary', 'preserved-fraction', 'missing', 'denied', 'not-foreground'].forEach(function (name) {
      const c = cases.find(function (x) { return x.name === name; });
      yes(name + ': no injection without game focus', !!c && !c.ok && c.calls === 0 && !!c.note);
    });
    ['zero-down', 'zero-up', 'lost', 'press-error', 'hold-error', 'release-error', 'release-focus'].forEach(function (name) {
      const c = cases.find(function (x) { return x.name === name; });
      yes(name + ': rejected delivery cannot pass, and releases the requested key',
          !!c && !c.ok && c.calls === 2 && c.events.endsWith('U' + c.code + ';') && c.events.startsWith('D' + c.code + ';') && !!c.note);
    });
    ['already', 'activated'].forEach(function (name) {
      const c = cases.find(function (x) { return x.name === name; });
      yes(name + ': snapshot input sees the requested held key before release',
          !!c && c.ok && c.calls === 2 && c.sawDown && c.events === 'D' + c.code + ';H120;U' + c.code + ';');
    });
    if (r.status !== 0) { console.log(r.stderr || r.stdout); }
  }
  if (ver.status !== 0) {
    console.log('      Install PowerShell 7 to run the keyboard delivery regressions and compile the Windows helper.');
  } else if (from >= 0 && end > from) {
    const block = 'Add-Type -AssemblyName System.Drawing\n' + RUNNER.slice(from, end + 5) + '\n' +
      "if ('ThornswoodRealClient.Win' -as [type]) { 'HELPER OK' }\n";
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(block, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const said = (r.stdout || '') + (r.stderr || '');
    yes('the runner\'s Windows helper compiles under PowerShell ' + ver.stdout.trim().replace(/^PowerShell /, ''), /HELPER OK/.test(said));
    if (!/HELPER OK/.test(said)) { console.log(said.split('\n').slice(0, 12).map(function (l) { return '      ' + l; }).join('\n')); }

    // Exercise production packet construction, replacing only the native
    // SendInput boundary. Counts, flags and scan bytes must match exactly;
    // no Windows input is sent, on either Windows or Linux.
    const boundary = /\[DllImport\("user32\.dll", SetLastError = true\)\] static extern uint SendInput\(uint n, INPUT\[\] inputs, int size\);/;
    yes('the native input boundary is identified for packet checks', boundary.test(block));
    // A changed declaration must fail this check without ever executing the
    // unreplaced P/Invoke on a Windows test machine.
    if (boundary.test(block)) {
    const recording = block.replace(boundary, `public static string Packets = "";
    public static bool PacketLayoutOkay = true;
    static uint SendInput(uint n, INPUT[] inputs, int size) {
      int nativeSize = IntPtr.Size == 8 ? 40 : 28;
      int unionOffset = IntPtr.Size == 8 ? 8 : 4;
      PacketLayoutOkay &= size == nativeSize && inputs[0].type == 1 &&
        Marshal.OffsetOf(typeof(INPUT), "u").ToInt32() == unionOffset &&
        Marshal.OffsetOf(typeof(INPUTUNION), "ki").ToInt32() == 0 &&
        Marshal.OffsetOf(typeof(KEYBDINPUT), "wScan").ToInt32() == 2;
      Packets += n + "," + inputs.Length + "," + inputs[0].u.ki.wScan + "," + inputs[0].u.ki.dwFlags + ";";
      return n;
    }`) + `
foreach ($scan in @(1,23,36)) {
  [void][ThornswoodRealClient.Win]::SendScan([uint16]$scan, $false)
  [void][ThornswoodRealClient.Win]::SendScan([uint16]$scan, $true)
}
'PACKETS ' + [ThornswoodRealClient.Win]::Packets
'LAYOUT ' + [ThornswoodRealClient.Win]::PacketLayoutOkay
`;
    const packets = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(recording, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    yes('production native code sends one requested scan per call with down/up flags', packets.status === 0 &&
        (packets.stdout || '').includes('PACKETS 1,1,1,8;1,1,1,10;1,1,23,8;1,1,23,10;1,1,36,8;1,1,36,10;'));
    yes('production packets use keyboard input and the Windows INPUT layout and size', packets.status === 0 && /LAYOUT True/.test(packets.stdout || ''));
    if (packets.status !== 0) { console.log(packets.stderr || packets.stdout); }
    }
  }

  // -Publish: a draft Release of the run's own, since a build's Release is
  // immutable once published (GitHub's 422 on 16 Nov), and older runs past
  // the newest ten taken down. Nothing on the Deployment (#9864): on 22 Dec
  // the run's "Real game run: error" went on build-1.3.268's Dev Deployment
  // as a success status after the box's, close-shipped.yml started on it,
  // and Close-ShippedIssues.ps1 refused the build, because the newest status
  // was no longer the box's. Every reader of a Dev Deployment takes its
  // newest status as the box's.
  yes('-Publish puts the run on a draft Release of its own, never on the build\'s Release',
      /gh release create \$relTag @files --repo \$Repo --draft --target \$dep\.sha/.test(RUNNER) && !/gh release upload/.test(RUNNER));
  yes('  and writes no status on the Dev Deployment, which only the box writes',
      !/statuses"? --input/.test(RUNNER) && !/--method POST "repos\/\$Repo\/deployments/.test(RUNNER) && !/Real game run: \$result/.test(RUNNER));
  yes('  and only the runs\' own drafts past the newest ten are taken down',
      /Where-Object \{ \$_\.draft -and \(\[string\]\$_\.tag_name\)\.StartsWith\('real-client-'\) \}[\s\S]*Select-Object -Skip 10/.test(RUNNER));

  // The results file: read sharing writing, so the plugin's append never
  // fails under the read and loses its line (16 Nov), and only whole lines.
  yes('the runner reads the results file sharing writing, never with ReadAllLines',
      !/ReadAllLines\(\$resultsFile\)/.test(RUNNER) &&
      /\[IO\.File\]::Open\(\$resultsFile, 'Open', 'Read', 'ReadWrite, Delete'\)/.test(RUNNER) &&
      /\$lines = @\(Read-NewResultLines\)/.test(RUNNER));
  const rf = RUNNER.indexOf('$script:resultsReadAt = 0\nfunction Read-NewResultLines');
  const re = rf >= 0 ? RUNNER.indexOf('\n}\n', rf) : -1;
  yes('the runner has Read-NewResultLines', rf >= 0 && re > rf);
  if (ver.status === 0 && rf >= 0 && re > rf) {
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5197-'));
    const file = path.join(dir, 'results.jsonl');
    fs.writeFileSync(file, '{"t":"start"}\n{"t":"ask","n":1}\n{"t":"ask","n"');
    const script = '$ErrorActionPreference = "Stop"\n$resultsFile = ' + JSON.stringify(file).replace(/"/g, "'") + '\n' +
      RUNNER.slice(rf, re + 3) +
      "'FIRST ' + (@(Read-NewResultLines) -join '|')\n" +
      "'NONE ' + (@(Read-NewResultLines).Count)\n" +
      "[IO.File]::AppendAllText($resultsFile, ':2}' + [char]10)\n" +
      "'SECOND ' + (@(Read-NewResultLines) -join '|')\n";
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout || '') + (r.stderr || '');
    yes('it takes the whole lines and leaves a line still being written',
        ((/FIRST (.*)/.exec(out) || [])[1] || '').trim() === '{"t":"start"}|{"t":"ask","n":1}' && ((/NONE (.*)/.exec(out) || [])[1] || '').trim() === '0');
    yes('  and takes that line once its end is there, once', ((/SECOND (.*)/.exec(out) || [])[1] || '').trim() === '{"t":"ask","n":2}');
    if (!/SECOND/.test(out)) { console.log(out.split('\n').slice(0, 12).map(function (l) { return '      ' + l; }).join('\n')); }
    fs.rmSync(dir, { recursive: true, force: true });
  }

}

// A Play the launcher could not start (26 Nov, 10:59 AM on One: "Could not
// redirect ... Skyrim Special Edition") leaves the launcher open with no game.
// The run must stop on the launcher's own "Failed to start" line, with its
// reason, and not wait -Minutes for a game that is never coming.
{
  const cp = require('child_process');
  const os = require('os');
  const fn = /function Read-LauncherLines \{[\s\S]*?\nfunction Read-LauncherFailure \{[\s\S]*?\n\}\n/.exec(RUNNER);
  yes('the runner reads the launcher log for a failed Play', !!fn);
  const loop = RUNNER.indexOf('$sawGame = $false');
  const check = RUNNER.indexOf('$failed = Read-LauncherFailure', loop);
  const game = RUNNER.indexOf("Say \"The game is up", loop);
  yes('the game wait stops on it before any game is up',
      loop > 0 && check > loop && game > check &&
      /if \(\$failed\) \{ throw "The launcher could not start the game: \$failed" \}/.test(RUNNER));
  // The run closes the game, waits for the launcher's own line that it saw
  // the game close (which is when it puts Windows' Skyrim folders back), and
  // then closes the launcher's window as a person does. Ending the launcher
  // by force first left both folders pointing into Profile after every run
  // (26 Nov, 12:42 PM on One).
  const fin = RUNNER.slice(RUNNER.indexOf('} finally {', RUNNER.indexOf('$sawGame = $false')));
  const killGame = fin.indexOf("Get-Process -Name SkyrimSE");
  const sawClose = fin.indexOf("'Game closed after '");
  const closeWin = fin.indexOf('CloseMainWindow()');
  const forced = fin.indexOf('$lp | Stop-Process -Force');
  yes('after the run the game closes first, then the launcher says the folders are back, then its window is closed',
      killGame >= 0 && sawClose > killGame && closeWin > sawClose && forced > closeWin);
  yes('the launcher is not ended by force before its window was asked to close',
      !/\$ours \| Stop-Process/.test(fin) && /if \(\$lp\.WaitForExit\(30000\)\)/.test(fin));
  yes('folders still pointing at the build after the run fail it and are named',
      /\$left = @\(Get-StillRedirected\)/.test(fin) && /if \(\$result -eq 'passed'\) \{ \$result = 'failed' \}/.test(fin));
  // A locked PC stops the run before the launcher starts, with its reason.
  {
    const lock = RUNNER.indexOf("Get-Process -Name LogonUI");
    const start = RUNNER.indexOf('$launcher = Start-Process -FilePath $launcherExe');
    const tryAt = RUNNER.indexOf('\ntry {', RUNNER.indexOf('$launcherLogStart'));
    yes('a PC on the lock screen stops the run inside its try, before the launcher starts',
        lock > tryAt && tryAt > 0 && start > lock && /\$_\.SessionId -eq \$mySession/.test(RUNNER) && /throw 'This PC is on the lock screen/.test(RUNNER));
  }
  // Not from inside an app's container (27 Nov: started from the Claude
  // app's Remote Control, the launcher's folder moves went to that app's
  // store). Patrick's pick B: runs on One go only through the task.
  {
    const guard = RUNNER.indexOf('$container = Get-AppContainerStore');
    const launch = RUNNER.indexOf('$launcher = Start-Process -FilePath $launcherExe');
    const reads = RUNNER.indexOf('$dep = Get-RealClientDeployment');
    yes('the run looks for an app container before it reads or starts anything, and stops with where runs go instead',
        guard > 0 && guard < reads && guard < launch &&
        /\. \(Join-Path \$PSScriptRoot 'Get-AppContainerStore\.ps1'\)/.test(RUNNER) &&
        /if \(\$container\) \{\s*throw \("This run is inside the app container of \$container/.test(RUNNER) &&
        /Watch-RealClient\.ps1 -Now -Root <Dev install> \[-Steps <file>\] asks it/.test(RUNNER));
    const fnAt = WATCH_TEXT.indexOf('    if ($container) {\n');
    const hand = fnAt >= 0 ? WATCH_TEXT.slice(fnAt, WATCH_TEXT.indexOf('\n    }\n', fnAt)) : '';
    yes('-Now inside a container writes the request and starts the task, making no run itself',
        /if \(\$Now\) \{[^}]*\$container = Get-AppContainerStore/.test(WATCH_TEXT) && /WriteAllText\(\$nowFile/.test(hand) &&
        /Start-ScheduledTask -TaskName \$taskName/.test(hand) && /return\s*$/.test(hand) &&
        hand.indexOf('WriteAllText($nowFile') < hand.indexOf('Start-ScheduledTask'));
    yes('the task has no times of its own, so nothing looks between runs (#10248)',
        /Register-ScheduledTask -TaskName \$taskName -Action \$action -Principal/.test(hand) && !/New-ScheduledTaskTrigger|RepetitionInterval|-Trigger/.test(WATCH_TEXT));
    const asks = WATCH_TEXT.indexOf("if ($verdict -ne 'run') { throw");
    yes('a run that cannot start now is said so to whoever asked, before any task is made',
        asks > 0 && asks < fnAt && /\$verdict = Get-WatchVerdict \$seen \$gameOpen \$locked \$runGoing\n/.test(WATCH_TEXT));
    const last = WATCH_TEXT.slice(WATCH_TEXT.lastIndexOf('} finally {'));
    yes('the task\'s run takes the request and the task off however it ends, and a -Now made by hand takes off neither',
        /if \(-not \$Now\) \{\s*Remove-Item -LiteralPath \$nowFile -Force[^\n]*\n\s*Unregister-ScheduledTask -TaskName \$taskName -Confirm:\$false\s*\}/.test(last));
    yes('the steps asked for are the Deployment worktree\'s own file',
        /if \(\$Steps\) \{ \$runArgs \+= @\('-Steps', \(Join-Path \$tree \$Steps\)\) \}/.test(WATCH_TEXT) && /\[string\]\$Steps = ''/.test(WATCH_TEXT));
    const helper = read(path.join('scripts', 'dev', 'Get-AppContainerStore.ps1')) || '';
    yes('the container is told by where a new folder lands, which it takes away again',
        /New-Item -ItemType Directory -Path \$made/.test(helper) && /LocalCache\\Local\\' \+ \$name/.test(helper) &&
        /finally \{\s*Remove-Item -LiteralPath \$made -Force\s*\}/.test(helper));
    const pv = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
    if (pv.status === 0) {
      const home = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5197-container-'));
      const local = path.join(home, '.local', 'share');
      fs.mkdirSync(path.join(local, 'Packages', 'Some.App_x', 'LocalCache', 'Local'), { recursive: true });
      const f = path.join(REPO_DIR, 'scripts', 'dev', 'Get-AppContainerStore.ps1').replace(/'/g, "''");
      const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', ". '" + f + "'; 'STORE [' + (Get-AppContainerStore) + ']'"],
        { encoding: 'utf8', timeout: 120000, env: Object.assign({}, process.env, { HOME: home, XDG_DATA_HOME: local }) });
      const left = fs.readdirSync(local).filter(function (n) { return n.indexOf('thornswood-container-look-') === 0; });
      yes('outside a container it says none and leaves nothing behind', /STORE \[\]/.test(r.stdout || '') && left.length === 0);
      fs.rmSync(home, { recursive: true, force: true });
    } else { console.log('SKIP  outside a container it says none (no pwsh)'); }
  }
  // And the launcher says why. "Could not redirect" alone, with Junction's
  // reason dropped, is all One's log had to go on.
  const swap = read(path.join('launcher', 'app', 'Swap.cs'));
  yes('a redirect that fails says what Windows said and what was found there',
      /static bool MakeLink\(string link, string target, out string why\)/.test(swap) &&
      /if \(!MakeLink\(win, ours\[i\], out why\)\)\s*throw new Exception\("Could not redirect " \+ win \+ " \(" \+ why \+ "; found " \+ found \+ "\)"\)/.test(swap));
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  if (ver.status === 0 && fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5197-log-'));
    const log = path.join(dir, 'launcher.log');
    const old = '2026-11-26T16:00:00Z  Failed to start: an older Play, before the run\n';
    fs.writeFileSync(log, old);
    const q = function (v) { return "'" + v.replace(/'/g, "''") + "'"; };
    const script = '$ErrorActionPreference = "Stop"\n$launcherLog = ' + q(log) + '\n' +
      '$script:launcherLogReadAt = ' + Buffer.byteLength(old) + '\n' + fn[0] +
      "'NONE [' + (Read-LauncherFailure) + ']'\n" +
      "[IO.File]::AppendAllText($launcherLog, \"2026-11-26T17:59:51Z  Play pressed by no input device`n2026-11-26T17:59:53Z  Failed to start: Windows would not let go of`n`n    C:\\x`n`nSomething else has it open.`n2026-11-26T17:59:54Z  Next line`n\")\n" +
      "'GOT [' + (Read-LauncherFailure) + ']'\n" +
      "'AGAIN [' + (Read-LauncherFailure) + ']'\n" +
      "[IO.File]::AppendAllText($launcherLog, '2026-11-26T18:00:00Z  Failed to start: half a li')\n" +
      "'PART [' + (Read-LauncherFailure) + ']'\n";
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout || '') + (r.stderr || '');
    yes('a failure from before the run is not taken for this one', /NONE \[\]/.test(out));
    yes('the failure is read with every line of its reason, and stops at the next stamped line',
        /GOT \[Windows would not let go of C:\\x Something else has it open\.\]/.test(out));
    yes('a failure is read once', /AGAIN \[\]/.test(out));
    yes('a line still being written is not read yet', /PART \[\]/.test(out));
    if (!/GOT \[Windows/.test(out)) { console.log(out.split('\n').slice(0, 12).map(function (l) { return '      ' + l; }).join('\n')); }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Facing a bed (#6712): the step tries the spots on the nearest bed's four
// sides, 45 units clear of its bounds, nearest first, and stands at the
// first from which the crosshair lands on it; the crosshair wait sees it; a
// pause waits its time; lying down is a results line.
{
  function ref(id, name, x, y, bed) {
    return {
      bed: bed, getFormID: function () { return id; },
      getBaseObject: function () { return { getName: function () { return name; } }; },
      getPositionX: function () { return x; }, getPositionY: function () { return y; }, getPositionZ: function () { return 64; },
      getAngleZ: function () { return 0; }, getWidth: function () { return 100; }, getLength: function () { return 200; }, getHeight: function () { return 50; }
    };
  }
  const chair = ref(0x101, 'Chair', 10, 10, false);
  const far = ref(0x102, 'Bed', 1000, 1000, true);
  const near = ref(0x103, 'Bed', 300, 0, true);
  const refs = [chair, far, near];
  const g = game({ steps: [
    { do: 'face', what: 'bed' },
    { do: 'wait', for: 'crosshair', what: 'bed', timeout: 2000 },
    { do: 'wait', for: 'time', ms: 1500 },
    { do: 'end' }
  ] });
  g.box.Thornswood.isBedRef = function (r) { return !!(r && r.bed); };
  let firstPerson = 0;
  g.box.skyrimPlatform.Game.forceFirstPerson = function () { firstPerson++; };
  const cell = { getNumRefs: function (t) { return t === 40 ? refs.length : 0; }, getNthRef: function (i) { return refs[i]; }, getName: function () { return 'The Bannered Mare'; } };
  const at = { x: 0, y: 0, angle: null, tried: [] };
  g.world.cell = cell;
  // A wall on the bed's left (the side nearest the character): from there
  // the crosshair meets the wall. From its foot it meets the bed.
  Object.defineProperty(g.world, 'crosshair', { get: function () { return at.y < -100 ? near : null; } });
  g.world.pc = {
    getParentCell: function () { return cell; },
    getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; }, getPositionZ: function () { return 64; },
    setPosition: function (x, y) { at.x = x; at.y = y; at.tried.push([Math.round(x), Math.round(y)]); },
    setAngle: function (x, y, z) { at.angle = [x, y, z]; }
  };
  const steps = function () { return g.lines().filter(function (l) { return l.t === 'step'; }); };
  for (let i = 0; i < 40 && steps().length < 2; i++) { g.frame(100); }
  const faced = steps()[0];
  yes('face bed passes and names the nearest bed', !!faced && faced.ok && /before bed 103 "Bed" from its foot, 2 bed\(s\) in the cell, it was 300 units off/.test(faced.note));
  yes('  trying its sides nearest first, 45 units clear of its bounds', JSON.stringify(at.tried.slice(0, 2)) === JSON.stringify([[205, 0], [300, -145]]));
  yes('  and says the side the crosshair did not find it from', /not from left \(nothing under the crosshair, stood at -?\d+,-?\d+,-?\d+ for -?\d+,-?\d+,-?\d+\)/.test(faced.note));
  yes('  turned to the bed (heading north from its foot), looking down at it, in first person', !!at.angle && Math.round(at.angle[2]) === 0 && at.angle[0] > 30 && at.angle[0] < 50 && firstPerson === 1);
  yes('  and the crosshair wait after it passes', steps().length >= 2 && steps()[1].ok && /bed 103/.test(steps()[1].note));
  const t0 = steps().length;
  g.frame(1000);
  yes('a pause has not passed before its time', steps().length === t0);
  g.frame(600); g.frame(16);
  yes('  and passes after it', steps().length >= t0 + 1 && steps()[t0].ok && steps()[t0].do === 'wait');
  g.fire('furnitureEnter', { actor: { getFormID: function () { return 0x14; } }, target: near });
  g.fire('furnitureEnter', { actor: { getFormID: function () { return 0x999; } }, target: near });
  const sat = g.lines().filter(function (l) { return l.t === 'furniture'; });
  yes('lying down in a bed is a results line, the character\'s own only', sat.length === 1 && sat[0].enter === true && sat[0].bed === true && /103/.test(sat[0].ref));
}
// A bed the crosshair finds from none of its sides fails, naming each.
{
  const g = game({ steps: [{ do: 'face', what: 'bed' }, { do: 'end' }] });
  g.box.Thornswood.isBedRef = function (r) { return !!(r && r.bed); };
  const bed = { bed: true, getFormID: function () { return 0x200; }, getBaseObject: function () { return { getName: function () { return 'Bed'; } }; },
    getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
    getAngleZ: function () { return 90; }, getWidth: function () { return 100; }, getLength: function () { return 200; }, getHeight: function () { return 50; } };
  const cell = { getNumRefs: function () { return 1; }, getNthRef: function () { return bed; } };
  g.world.cell = cell;
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return 500; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
    setPosition: function () {}, setAngle: function () {} };
  for (let i = 0; i < 30; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('face bed fails when the crosshair finds the bed from none of its four sides, naming them', st.length && st[0].ok === false &&
      /from none of its sides: .*right.*left.*foot.*head|from none of its sides: (?=.*right)(?=.*left)(?=.*foot)(?=.*head)/.test(st[0].note));
}
{
  const g = game({ steps: [{ do: 'face', what: 'bed' }, { do: 'end' }] });
  g.box.Thornswood.isBedRef = function (r) { return !!(r && r.bed); };
  const cell = { getNumRefs: function () { return 0; }, getNthRef: function () { return null; } };
  g.world.cell = cell;
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; } };
  for (let i = 0; i < 4; i++) { g.frame(16); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('face bed in a cell with no bed fails and says so', st.length && st[0].ok === false && /no bed among the 0 furniture/.test(st[0].note));
}
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'dev-release.json')) || '{}').steps || []; } catch (e) { list = []; }
  const tp = list.filter(function (x) { return x.do === 'page' && /\/tp bannered/.test(x.js || ''); });
  yes('the bed steps go to an inn with one /tp, sent once though a page step is asked again every half second',
      tp.length === 1 && /if\(window\.__tsBedTp\)\{return 'sent';\}/.test(tp[0].js) && /window\.__tsBedTp=1/.test(tp[0].js) &&
      /    say: function \(text, how\)/.test(read(path.join('game', 'ui', 'thornswood-chat.js'))));
  const face = list.findIndex(function (x) { return x.do === 'face' && x.what === 'bed'; });
  yes('  then face a bed, wait for its prompt and use it with E', face > 0 && list[face + 1].for === 'crosshair' && list.slice(face, face + 4).some(function (x) { return x.do === 'key' && x.code === 18; }));
  yes('  and press T in the same room', list.slice(face).some(function (x) { return x.do === 'key' && x.code === 20; }));
}
{
  const FRONT_SRC = read(path.join('game', 'plugins', 'thornswood-front.js'));
  yes('front shares its bed rule as Thornswood.isBedRef, the one the face step uses', /T\.isBedRef = isBedRef;/.test(FRONT_SRC) && /T\.isBedRef\(ref\)/.test(PLUGIN));
}

// Facing a carriage driver (#4581): the step finds the driver by his placed
// reference, stands 100 units out on the character's side, turned to him and
// looking level; the crosshair wait sees him; one not front's driver fails.
{
  const WS = { getFormID: function () { return 0x3c; } };
  const cell = { getFormID: function () { return 0x9999; } };
  function person(id, x, y, driver) {
    return {
      driver: driver, getFormID: function () { return id; },
      getBaseObject: function () { return { getName: function () { return 'Bjorlam'; } }; },
      getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return x; }, getPositionY: function () { return y; }, getPositionZ: function () { return -4750; }
    };
  }
  function run(driver, ref) {
    const bjorlam = person(0x5bbf6d, 400, 0, driver);
    const asked = [];
    const g = game({ steps: [
      { do: 'face', what: 'driver', ref: ref || 'bbf6d:CFTO.esp' },
      { do: 'wait', for: 'crosshair', what: 'driver', timeout: 2000 },
      { do: 'end' }
    ] });
    g.box.Thornswood.isRideDriverRef = function (r) { return !!(r && r.driver); };
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { asked.push(id.toString(16) + ':' + file); return id === 0xbbf6d ? bjorlam : null; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    const at = { x: 0, y: 0, angle: null };
    g.world.cell = cell;
    g.world.pc = {
      getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; },
      setPosition: function (x, y) { at.x = x; at.y = y; },
      setAngle: function (x, y, z) { at.angle = [x, y, z]; }
    };
    for (let i = 0; i < 5; i++) { g.frame(16); }
    const steps = function () { return g.lines().filter(function (l) { return l.t === 'step'; }); };
    return { g: g, at: at, asked: asked, steps: steps, bjorlam: bjorlam };
  }
  const r = run(true);
  const faced = r.steps()[0];
  yes('face driver asks for the reference the step names', r.asked[0] === 'bbf6d:CFTO.esp');
  yes('  passes and names him', !!faced && faced.ok && /before driver 5bbf6d "Bjorlam", he was 400 units off/.test(faced.note));
  yes('  and stands 100 units out on the side the character was on', Math.round(r.at.x) === 300 && Math.round(r.at.y) === 0);
  yes('  turned to him, heading east (90), looking level', !!r.at.angle && Math.round(r.at.angle[2]) === 90 && r.at.angle[0] === 0);
  yes('the crosshair wait holds while no driver is under it', r.steps().length === 1);
  r.g.world.crosshair = r.bjorlam;
  r.g.frame(16); r.g.frame(16);
  yes('  and passes once he is', r.steps().length >= 2 && r.steps()[1].ok && /driver 5bbf6d/.test(r.steps()[1].note));
  const notOne = run(false).steps()[0];
  yes('a person front does not take for a driver fails the face, and says E is not taken', !!notOne && notOne.ok === false && /is not a driver to thornswood-front\.js/.test(notOne.note));
  const badRef = run(true, 'Bjorlam').steps()[0];
  yes('a driver step without <id>:<plugin> fails and says so', !!badRef && badRef.ok === false && /names his reference as <id>:<plugin>/.test(badRef.note));
  const missing = run(true, '123:CFTO.esp').steps()[0];
  yes('a reference not in the load order fails and says so', !!missing && missing.ok === false && /no reference 123:CFTO\.esp/.test(missing.note));
}
// Facing a named reference and reading what the game holds for references
// (#7480): the Helgen gates, which the console would have read, but the
// console is switched off on Thornswood.
{
  const WS = { getFormID: function () { return 0x3c; } };
  const cell = { getFormID: function () { return 0x9999; }, getName: function () { return 'Helgen'; } };
  function gate(id, x, y, opts) {
    const o = opts || {};
    return {
      getFormID: function () { return id; },
      getBaseObject: function () { return { getFormID: function () { return 0xe41da; }, getName: function () { return 'Gate'; } }; },
      getParentCell: function () { return cell; }, getWorldSpace: function () { return o.ws === undefined ? WS : o.ws; },
      getPositionX: function () { return x; }, getPositionY: function () { return y; }, getPositionZ: function () { return 100; },
      getAngleX: function () { return 0; }, getAngleY: function () { return 0; }, getAngleZ: function () { return o.heading || 0; },
      isDisabled: function () { return !!o.disabled; }, getOpenState: function () { return o.open || 3; },
      is3DLoaded: function () { return o.loaded !== false; }, isDeleted: function () { return false; },
      isLocked: function () { if (o.lockThrows) { throw new Error('no lock'); } return false; }, getScale: function () { return 1; }
    };
  }
  function run(steps, refs) {
    const asked = [];
    const g = game({ steps: steps });
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { asked.push(id.toString(16) + ':' + file); return refs[id.toString(16) + ':' + file] || null; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    const at = { x: 0, y: 0, z: 0, angle: null };
    g.world.cell = cell;
    g.world.pc = {
      getFormID: function () { return 0x14; },
      getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; }, getPositionZ: function () { return at.z; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
      setPosition: function (x, y, z) { at.x = x; at.y = y; at.z = z; },
      setAngle: function (x, y, z) { at.angle = [x, y, z]; }
    };
    for (let i = 0; i < 6; i++) { g.frame(16); }
    const st = g.lines().filter(function (l) { return l.t === 'step'; });
    return { g: g, at: at, asked: asked, st: st };
  }
  const north = gate(0xa9d96, 1000, 2000, { heading: 90 });
  const front = run([{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm', out: 250, side: 1 }, { do: 'end' }], { 'a9d96:Skyrim.esm': north });
  yes('face ref asks for the reference the step names', front.asked[0] === 'a9d96:Skyrim.esm');
  yes('  passes and names it, with how far it was', !!front.st[0] && front.st[0].ok && /before a9d96 "Gate", 250 units in front, it was 2236 units off/.test(front.st[0].note));
  yes('  stands 250 units out along its own facing, above its feet', Math.round(front.at.x) === 1250 && Math.round(front.at.y) === 2000 && front.at.z === 110);
  yes('  turned to it, heading west (-90), looking level', !!front.at.angle && Math.round(front.at.angle[2]) === -90 && front.at.angle[0] === 0);
  yes('  and names where it stands once the move has landed', !!front.st[0] && /stands at 1250,2000,110, 0 units from the spot 1250,2000,110/.test(front.st[0].note));
  {
    // A move the game does not carry out (#7480, 6 Dec): no turn, and the
    // step fails at its timeout with where the character stands.
    const g = game({ steps: [{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm', timeout: 60 }, { do: 'end' }] });
    g.box.skyrimPlatform.Game.getFormFromFile = function () { return north; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    let turned = null;
    g.world.cell = cell;
    g.world.pc = {
      getFormID: function () { return 0x14; }, getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
      setPosition: function () { }, setAngle: function (x, y, z) { turned = [x, y, z]; }
    };
    for (let i = 0; i < 12; i++) { g.frame(16); }
    const st = g.lines().filter(function (l) { return l.t === 'step'; });
    yes('a ref move that does not land is never turned, and fails at its timeout saying where the character stands',
        turned === null && !!st[0] && st[0].ok === false &&
        /did not land in 60 ms, before a9d96 "Gate", 250 units in front, it was 2236 units off: stands at 0,0,0, 2358 units from the spot 1250,2000,110/.test(st[0].note));
  }
  const back = run([{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm', side: -1 }, { do: 'end' }], { 'a9d96:Skyrim.esm': north });
  yes('  side -1 stands behind it, 250 units when out is not given', Math.round(back.at.x) === 750 && Math.round(back.at.y) === 2000 && /behind/.test(back.st[0].note));
  const away = run([{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm' }, { do: 'end' }], { 'a9d96:Skyrim.esm': gate(0xa9d96, 0, 0, { ws: null }) });
  yes('a reference in another world space fails the face and says so', !!away.st[0] && away.st[0].ok === false && /not in the world space or the cell the character is in/.test(away.st[0].note));
  // Windhelm's docks gate (#8752, #9523). Its two leaves run along local Y.
  // The arrival markers are on the -X side in the city and +X at the docks.
  {
    const route = JSON.parse(read(path.join('tests', 'real-client', 'gates-9520-9523.json'))).steps;
    const steps = route.filter(s => s.task === 8752);
    const sides = steps.filter(s => s.do === 'face' && !s.stay);
    const inside = 'a17d3:Skyrim.esm', outside = 'a17d2:Skyrim.esm';
    yes('Windhelm uses the two sides of the docks gate and no removed city plugin or second teleport',
        !/WindhelmSSE\.esp/i.test(JSON.stringify(route)) && sides.length === 2 &&
        sides[0].ref === inside && sides[1].ref === outside && steps.filter(s => s.do === 'page').length === 1 &&
        /\/tp windhelm/.test(steps[0].js) && route.some(s => s.task === 9520));
    [inside, outside].forEach(function (ref, i) {
      const step = sides[i] || {};
      const r = run([step, { do: 'end' }], { [ref]: gate(parseInt(ref, 16), 0, 0, { heading: 45 }) });
      const localX = (r.at.x - r.at.y) / Math.SQRT2;
      yes('  stands on the arrival side of ' + ref + ', across the gate leaves',
          r.st[0] && r.st[0].ok && Math.abs(r.at.x + r.at.y) < 0.01 &&
          Math.abs(Math.abs(localX) - step.out) < 0.01 && (i ? localX > 0 : localX < 0));
      const leg = steps.slice(steps.indexOf(step) + 1, i ? steps.length : steps.indexOf(sides[1]));
      const press = leg.findIndex(s => s.do === 'key' && s.code === 18);
      const wait = leg[press + 1] || {}, landed = leg[press + 2] || {};
      yes('  opens ' + ref + ' with E and must finish the trip',
          press >= 0 && wait.for === 'menu' && wait.menu === 'Loading Menu' && wait.open && !wait.skip &&
          landed.for === 'world' && !landed.skip);
    });
    const last = steps.slice(steps.indexOf(sides[1]) + 1);
    const cameBack = last.findIndex(s => s.do === 'face' && s.ref === inside && s.stay);
    yes('  confirms the city side after returning without moving the character',
        cameBack > 0 && cameBack > last.findIndex(s => s.for === 'world') &&
        last.slice(cameBack).some(s => s.do === 'refs' && s.refs.includes('f3c1f:Skyrim.esm') && s.refs.includes('383c2:Skyrim.esm')));
  }
  // Indoors there is no world space, and the cell is the place: the creation
  // cellar's doors are stood before from inside the cellar.
  const cellarCell = { getFormID: function () { return 0x502a000; } };
  function cellarFace(doorCell) {
    const g = game({ steps: [{ do: 'face', what: 'ref', ref: '2a020:Thornswood-Content.esp', out: 120, side: -1 }, { do: 'end' }] });
    const door = Object.assign(gate(0x502a020, 2080, -614, { ws: null, heading: 180 }), { getParentCell: function () { return doorCell; } });
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { return id === 0x2a020 && file === 'Thornswood-Content.esp' ? door : null; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    const at = { x: 1568, y: -224, z: 0, angle: null };
    g.world.cell = cellarCell;
    g.world.pc = {
      getFormID: function () { return 0x14; }, getParentCell: function () { return cellarCell; }, getWorldSpace: function () { return null; },
      getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; }, getPositionZ: function () { return at.z; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
      setPosition: function (x, y, z) { at.x = x; at.y = y; at.z = z; }, setAngle: function (x, y, z) { at.angle = [x, y, z]; }
    };
    for (let i = 0; i < 6; i++) { g.frame(16); }
    return { at: at, st: g.lines().filter(function (l) { return l.t === 'step'; }) };
  }
  const inCellar = cellarFace(cellarCell);
  yes('a door of the creation cellar, an interior with no world space, is stood before from inside the cellar',
      !!inCellar.st[0] && inCellar.st[0].ok === true && Math.round(inCellar.at.x) === 2080 && Math.round(inCellar.at.y) === -494 &&
      !!inCellar.at.angle && Math.round(Math.abs(inCellar.at.angle[2])) === 180);
  const otherCell = cellarFace({ getFormID: function () { return 0x1234; } });
  yes('  and a reference in another interior fails the face and says so',
      !!otherCell.st[0] && otherCell.st[0].ok === false && /not in the world space or the cell/.test(otherCell.st[0].note));
  const turn = run([{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm', stay: true, up: 215 }, { do: 'end' }], { 'a9d96:Skyrim.esm': north });
  yes('face ref with stay turns to it where the character stands and does not move it',
      !!turn.st[0] && turn.st[0].ok && turn.at.x === 0 && turn.at.y === 0 && turn.at.z === 0 && /turned to a9d96 "Gate", 2236 units off/.test(turn.st[0].note));
  yes('  heading to it and looking at "up" above its spot', !!turn.at.angle && Math.round(turn.at.angle[2]) === 27 && Math.round(turn.at.angle[0] * 10) === -51 && turn.at.angle[1] === 0);
  const turnAway = run([{ do: 'face', what: 'ref', ref: 'a9d96:Skyrim.esm', stay: true }, { do: 'end' }], { 'a9d96:Skyrim.esm': gate(0xa9d96, 0, 0, { ws: null }) });
  yes('  and fails, saying so, for a reference in another world space', !!turnAway.st[0] && turnAway.st[0].ok === false && /not in the world space/.test(turnAway.st[0].note));
  const bad = run([{ do: 'face', what: 'ref', ref: 'gate' }, { do: 'end' }], {});
  yes('a ref face without <id>:<plugin> fails and says so', !!bad.st[0] && bad.st[0].ok === false && /names its reference as <id>:<plugin>/.test(bad.st[0].note));

  const got = run([{ do: 'refs', refs: ['a9d96:Skyrim.esm', 'aa79f:Skyrim.esm', '1041b0:Skyrim.esm'], label: 'north gate' }, { do: 'end' }],
    { 'a9d96:Skyrim.esm': north, 'aa79f:Skyrim.esm': gate(0xaa79f, 3000, 0, { disabled: true, open: 1, loaded: false, lockThrows: true }) });
  const line = got.g.lines().filter(function (l) { return l.t === 'refs'; })[0];
  yes('refs writes one line with the label, the spot and every reference asked', !!line && line.label === 'north gate' && line.stood.length === 3 && line.rows.length === 3);
  const n = line && line.rows[0], e = line && line.rows[1], m = line && line.rows[2];
  yes('  a reference row holds its base, disabled, open state, 3D, spot, angle, cell and distance',
      !!n && n.found && n.id === 'a9d96' && n.base === 'e41da' && n.disabled === false && n.open === 3 && n.loaded === true &&
      n.pos.join() === '1000,2000,100' && n.angle[2] === 90 && n.cell === '9999' && n.dist === 2238);
  yes('  a disabled, open, unloaded one says so, and a read that throws is the row\'s answer, not the step\'s failure',
      !!e && e.disabled === true && e.open === 1 && e.loaded === false && /^threw: /.test(String(e.locked)));
  yes('  a reference not in the load order is a row that says so', !!m && m.found === false && m.ref === '1041b0:Skyrim.esm');
  yes('  and the step passes, a measurement', !!got.st[0] && got.st[0].do === 'refs' && got.st[0].ok && /north gate: a9d96 "Gate" disabled false, open 3/.test(got.st[0].note));
  const badRefs = run([{ do: 'refs', refs: ['north gate'] }, { do: 'end' }], {});
  yes('refs fails a reference not named as <id>:<plugin>, naming it', !!badRefs.st[0] && badRefs.st[0].ok === false && /"north gate"/.test(badRefs.st[0].note));

  // The gate model's nodes (#7480): read with the game's NetImmerse, only
  // for a reference whose 3D is loaded.
  {
    const calls = [];
    const NI = {
      hasNode: function (r, n) { calls.push(n); return n !== 'Nope'; },
      getNodeScale: function (r, n) { return n === 'DoorLeft' ? 0 : 1; },
      getNodeWorldPositionX: function () { return 1000.4; }, getNodeWorldPositionY: function () { return 2000; }, getNodeWorldPositionZ: function () { return 100; },
      getNodeLocalPositionX: function (r, n) { return n === 'DoorLeft' ? -120 : 0; }, getNodeLocalPositionY: function () { return 0; },
      getNodeLocalPositionZ: function (r, n) { if (n === 'DoorRight') { throw new Error('no'); } return 0; }
    };
    const g = game({ steps: [{ do: 'refs', refs: ['a9d96:Skyrim.esm', 'aa79f:Skyrim.esm'], nodes: ['DoorLeft', 'DoorRight', 'Nope'], label: 'nodes' }, { do: 'end' }] });
    const refs = { 'a9d96:Skyrim.esm': north, 'aa79f:Skyrim.esm': gate(0xaa79f, 3000, 0, { loaded: false }) };
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { return refs[id.toString(16) + ':' + file] || null; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    g.box.skyrimPlatform.NetImmerse = NI;
    g.world.cell = cell;
    g.world.pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; } };
    for (let i = 0; i < 6; i++) { g.frame(16); }
    const nl = g.lines().filter(function (l) { return l.t === 'refs'; })[0];
    const nodes = nl && nl.rows[0].nodes;
    yes('refs with nodes reads each node of a loaded reference: there or not, scale, world and local spot',
        !!nodes && nodes.length === 3 && nodes[0].node === 'DoorLeft' && nodes[0].has === true && nodes[0].scale === 0 &&
        nodes[0].world.join() === '1000,2000,100' && nodes[0].local.join() === '-120,0,0' && nodes[2].has === false);
    yes('  a node read that throws is that value\'s answer', !!nodes && /^threw: /.test(String(nodes[1].local[2])));
    yes('  and a reference with no 3D gets no node reads', !!nl && nl.rows[1].nodes === undefined && calls.length === 3);
  }

  // A coach driver's seat (#8934): what the game says the actor nearest the
  // spot the server seats him at is doing, and what an actor reference itself
  // is doing.
  {
    const asked = [];
    const actor = function (id, x, y, z, o) {
      return {
        getFormID: function () { return id; }, getBaseObject: function () { return { getFormID: function () { return 0x1234; }, getName: function () { return 'Bjorlam'; } }; },
        getPositionX: function () { return x; }, getPositionY: function () { return y; }, getPositionZ: function () { return z; },
        getAngleX: function () { return 0; }, getAngleY: function () { return 0; }, getAngleZ: function () { return 188; },
        isDisabled: function () { return false; }, getOpenState: function () { return 0; }, is3DLoaded: function () { return true; },
        isDeleted: function () { return false; }, isLocked: function () { return false; }, getScale: function () { return 1; },
        getParentCell: function () { return cell; },
        isActor: true,
        getSitState: function () { return o.sit; },
        getFurnitureReference: function () { return o.furniture ? { getFormID: function () { return o.furniture; } } : null; },
        getCurrentPackage: function () { if (o.packageThrows) { throw new Error('no package'); } return { getFormID: function () { return 0x72a09; } }; },
        getLinkedRef: function (k) { asked.push(k); return o.linked ? { getFormID: function () { return o.linked; } } : null; },
        isAIEnabled: function () { return true; }
      };
    };
    const seat = gate(0xbbf6a, 17740, -12438, { heading: 188 });
    const standing = actor(0xff001234, 17741, -12437, 232, { sit: 0, furniture: 0, linked: 0, packageThrows: true });
    const placed = actor(0xbbf6d, 17528, -12396, -4753, { sit: 3, furniture: 0xbbf6a, linked: 0xbbf6a });
    const g = game({ steps: [{ do: 'refs', refs: ['bbf6a:CFTO.esp', 'bbf6d:CFTO.esp'], near: 96, up: 132, label: 'seat' }, { do: 'end' }] });
    const refs = { 'bbf6a:CFTO.esp': seat, 'bbf6d:CFTO.esp': placed };
    const closest = [];
    g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { return refs[id.toString(16) + ':' + file] || null; };
    g.box.skyrimPlatform.Game.findClosestActor = function (x, y, z, r) { closest.push([x, y, z, r]); return closest.length === 1 ? standing : null; };
    g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
    g.box.skyrimPlatform.Actor = { from: function (f) { return f && f.isActor ? f : null; } };
    g.world.cell = cell;
    g.world.pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return cell; }, getWorldSpace: function () { return WS; },
      getPositionX: function () { return 17640; }, getPositionY: function () { return -12438; }, getPositionZ: function () { return 100; },
      isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; } };
    for (let i = 0; i < 6; i++) { g.frame(16); }
    const sl = g.lines().filter(function (l) { return l.t === 'refs'; })[0];
    const st = g.lines().filter(function (l) { return l.t === 'step'; })[0];
    const s0 = sl && sl.rows[0], s1 = sl && sl.rows[1];
    yes('refs with near looks for the closest actor at the reference\'s spot raised "up", within "near"',
        closest.length === 2 && closest[0].join() === '17740,-12438,232,96');
    yes('  and writes who it is, where, how far off the spot, and what the game says it is doing',
        !!s0 && !!s0.nearest && s0.nearest.id === 'ff001234' && s0.nearest.base === '1234' && s0.nearest.name === 'Bjorlam' &&
        s0.nearest.pos.join() === '17741,-12437,232' && s0.nearest.off === 1 && s0.nearest.sit === 0 && s0.nearest.furniture === '' &&
        s0.nearest.linked === '' && s0.nearest.ai === true && /^threw: /.test(String(s0.nearest.package)));
    yes('  a reference that is no actor gets no actor reads of its own', !!s0 && s0.sit === undefined && s0.package === undefined);
    yes('  an actor reference gets its sit state, furniture, package, linked reference (no keyword) and AI',
        !!s1 && s1.sit === 3 && s1.furniture === 'bbf6a' && s1.package === '72a09' && s1.linked === 'bbf6a' && s1.ai === true && asked.indexOf(null) >= 0);
    yes('  no actor near a spot is a row that says so', !!s1 && s1.nearest === null);
    yes('  and the step passes, naming the nearest actor and whether it sits',
        !!st && st.ok && /nearest actor ff001234 1 off, sit 0, furniture /.test(st.note) && /no actor within 96/.test(st.note));
  }

  {
    let dl = [];
    try { dl = JSON.parse(read(path.join('tests', 'real-client', 'driver-seat.json')) || '{}').steps || []; } catch (e3) { dl = []; }
    const dr = dl.filter(function (x) { return x.do === 'refs'; });
    yes('driver-seat.json reads Bjorlam\'s seat and placed reference with the nearest actor 132 above, five times, and presses nothing after the trip',
        dr.length === 5 && dr.every(function (r) { return r.refs.indexOf('bbf6a:CFTO.esp') >= 0 && r.refs.indexOf('bbf6d:CFTO.esp') >= 0 && r.near > 0 && r.up === 132; }) &&
        !dl.slice(22, dl.map(function (x) { return x.do; }).lastIndexOf('refs')).some(function (x) { return x.do === 'key'; }));
    // Stop NPCs from speaking (23 Dec): after every reading, E on him says
    // whether Skyrim's own Dialogue Menu opens, which it should not, and
    // whether the fare panel does.
    const lastRead = dl.map(function (x) { return x.do; }).lastIndexOf('refs');
    const tail = dl.slice(lastRead + 1);
    const e = tail.findIndex(function (x) { return x.do === 'key' && x.code === 18; });
    const dlg = e >= 0 ? tail[e + 1] : null;
    yes('  and only after the last reading presses E on him, watching for the Dialogue Menu before the fare panel',
        e > 0 && tail[e - 1].do === 'shot' && !!dlg && dlg.do === 'wait' && dlg.menu === 'Dialogue Menu' && dlg.open === true && Number(dlg.skip) === 1 &&
        tail.slice(e).some(function (x) { return x.do === 'wait' && x.match && x.match[1] === 'ride:opened'; }) &&
        tail.slice(tail.findIndex(function (x) { return x.do === 'face' && x.what === 'driver'; })).filter(function (x) { return x.do !== 'end'; }).every(function (x) { return x.task === 4581; }) &&
        tail.some(function (x) { return x.do === 'face' && x.what === 'driver' && x.ref === 'bbf6d:CFTO.esp'; }));
    // 22 Dec: the 1.3.270 run had him sitting in his seat on the air. A watch
    // of bones reads only the character's own cell, and the cells split at
    // y -12288, between the seat and the spot behind the carriage, so the
    // body is read from in front of the seat, inside his cell.
    const body = ['NPC Root [Root]', 'NPC Pelvis [Pelv]', 'NPC L Foot [Lft ]', 'NPC R Foot [Rft ]', 'NPC Head [Head]'];
    const front = dl.findIndex(function (x) { return x.do === 'face' && x.ref === 'bbf6a:CFTO.esp' && x.side === 1 && x.stay !== true; });
    const after = front >= 0 ? dl.slice(front + 1) : [];
    const bodyReads = after.filter(function (x) { return x.do === 'refs' && Array.isArray(x.nodes) && x.refs.indexOf('bbf6d:CFTO.esp') >= 0 &&
      body.every(function (n) { return x.nodes.indexOf(n) >= 0; }); });
    const bones = after.filter(function (x) { return x.do === 'watch' && x.what === 'bones'; })[0];
    const ahead = front >= 0 ? dl[front] : null;
    const sy = ahead ? -12438.1 + Math.cos(188.1 * Math.PI / 180) * ahead.out : 0;
    yes('  then stands in front of the seat, inside his exterior cell, and reads his skeleton\'s root, pelvis, feet and head twice, with a watch of bones against the root between',
        !!ahead && Math.floor(sy / 4096) === Math.floor(-12438.1 / 4096) && bodyReads.length === 2 && !!bones &&
        bones.from === 'NPC Root [Root]' && body.slice(1).every(function (n) { return bones.nodes.indexOf(n) >= 0; }) &&
        after.indexOf(bones) > after.indexOf(bodyReads[0]) && after.indexOf(bones) < after.indexOf(bodyReads[1]));
  }
  {
    // #9548 and #9514, two tester reports read in the game. The dance is the
    // wheel's own Dance, clicked by the ids the wheel's page draws, in third
    // person through several repeats of the clip. The bedroll is Iron-Breaker
    // Mine's, pressed and left with E.
    let db = [];
    try { db = JSON.parse(read(path.join('tests', 'real-client', 'dance-bedroll.json')) || '{}').steps || []; } catch (e4) { db = []; }
    const wheel = read(path.join('game', 'ui', 'thornswood-emotes.js'));
    const emotes = read(path.join('game', 'plugins', 'thornswood-emotes.js'));
    const dance = db.filter(function (x) { return x.task === 9548; });
    const click = dance.filter(function (x) { return x.do === 'page'; })[0];
    const views = dance.filter(function (x) { return x.do === 'key' && x.code === 33; });
    // Count only time between clicking Dance and switching back to first person.
    let elapsed = 0;
    const pictures = [];
    dance.slice(dance.indexOf(click) + 1, dance.indexOf(views[1])).forEach(function (x) {
      if (x.do === 'wait' && x.for === 'time') { elapsed += x.ms; }
      if (x.do === 'shot') { pictures.push([x.name, elapsed]); }
    });
    yes('dance-bedroll.json opens the wheel with its key and clicks Dance by the ids and the button the wheel\'s page draws',
        dance.some(function (x) { return x.do === 'key' && x.code === Number((/key\('WheelKey', (\d+)\)/.exec(emotes) || [])[1]); }) && !!click &&
        /thornswood-emote-find/.test(click.js) && /#thornswood-emote-rows button\[data-play="Dance"\]/.test(click.js) && /thornswood-wheel/.test(click.js) &&
        wheel.indexOf("id=\"thornswood-emote-find\"") >= 0 && wheel.indexOf("id=\"thornswood-emote-rows\"") >= 0 &&
        wheel.indexOf('data-play="') >= 0 && /thornswood-wheel\.gone\{display:none\}/.test(wheel) && /\{ name: 'Dance', event: '/.test(emotes));
    yes('  puts the weapon away, takes third-person pictures through three repeats of Dance and switches back',
        dance[0] && dance[0].do === 'sheathe' && views.length === 2 && dance.indexOf(views[0]) < dance.indexOf(click) &&
        [1, 4, 8, 14, 21].every(function (s) {
          return pictures.some(function (p) { return p[0] === 'dance-' + s + 's' && p[1] === s * 1000; });
        }));
    const bed = db.filter(function (x) { return x.task === 9514; });
    const tp = bed.filter(function (x) { return x.do === 'page' && /\/tp iron-breaker mine/.test(x.js || ''); });
    const presses = bed.filter(function (x) { return x.do === 'key' && x.code === 18; });
    yes('  and lies down on Iron-Breaker Mine\'s bedroll with E and gets up with E, faced the way a bed is',
        tp.length === 1 && bed.some(function (x) { return x.do === 'wait' && x.for === 'cell' && x.name === 'Iron-Breaker'; }) &&
        bed.some(function (x) { return x.do === 'face' && x.what === 'bed'; }) && presses.length === 2 &&
        db[db.length - 1].do === 'end');
    // #9506: a punch at nothing. Empty hands, the fists raised with R, then
    // punches at the air before any face step and at a door after one, each
    // a click and a hit watch, so a blow the game reports on a miss shows.
    let pa = [];
    try { pa = JSON.parse(read(path.join('tests', 'real-client', 'punch-air.json')) || '{}').steps || []; } catch (e5) { pa = []; }
    const raise = pa.findIndex(function (x) { return x.task === 9506 && x.do === 'key' && x.code === 19; });
    const door = pa.findIndex(function (x) { return x.do === 'face' && x.what === 'door'; });
    const pairs = function (from, to) {
      let n = 0;
      for (let i = from; i < to - 1; i++) { if (pa[i].do === 'click' && pa[i].button === 'left' && pa[i + 1].do === 'watch' && pa[i + 1].what === 'hit') { n++; } }
      return n;
    };
    yes('punch-air.json empties the hands, raises the fists, punches the air three times and a door twice, each a click and a hit watch',
        raise > 0 && pa.slice(0, raise).some(function (x) { return x.do === 'unequip' && x.form === '12eb7'; }) &&
        pa.slice(0, raise).some(function (x) { return x.do === 'unequip' && x.form === '13985'; }) &&
        !pa.slice(raise, door).some(function (x) { return x.do === 'face' || x.do === 'equip'; }) &&
        door > raise && pairs(raise, door) === 3 && pairs(door, pa.length) === 2 && pa.every(function (x) { return x.do === 'end' || x.task === undefined || x.task === 9506; }));
    // #9061: the function dump. In the world, 9 with O and L held together
    // for a second, the keys skymp 515's dump listens for, then a wait while
    // the game writes it, and no other key or click of the run's own.
    let fd = [];
    try { fd = JSON.parse(read(path.join('tests', 'real-client', 'functions-dump.json')) || '{}').steps || []; } catch (e6) { fd = []; }
    const fdTask = fd.filter(function (x) { return x.task === 9061; });
    const chord = fdTask.filter(function (x) { return x.do === 'key'; });
    const chordAt = fd.indexOf(chord[0]);
    yes('functions-dump.json joins the world, then holds 9, O and L together for a second and waits for the dump, pressing nothing else',
        chord.length === 1 && chord[0].code === 10 && Array.isArray(chord[0].with) && chord[0].with.length === 2 &&
        chord[0].with.indexOf(24) >= 0 && chord[0].with.indexOf(38) >= 0 && chord[0].hold >= 1000 &&
        fd.slice(0, chordAt).some(function (x) { return x.do === 'shot' && x.name === 'in-world'; }) &&
        !fdTask.some(function (x) { return x.do === 'click'; }) &&
        fd.slice(chordAt + 1).some(function (x) { return x.do === 'wait' && x.for === 'time' && x.ms >= 10000; }) &&
        fd[fd.length - 1].do === 'end' && fd.every(function (x) { return x.do === 'end' || x.task === undefined || x.task === 9061; }));
  }
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'helgen-gate.json')) || '{}').steps || []; } catch (e2) { list = []; }
  const reads = list.filter(function (x) { return x.do === 'refs'; });
  // The creation steps stand the character before a cellar door; the gate
  // read is everything after the trip to town.
  list = list.slice(list.findIndex(function (x) { return x.do === 'shot' && x.name === 'home-chosen'; }) + 1);
  yes('helgen-gate.json reads both gates and the leaves of both gate models, from the keep twice, before each gate inside and outside, and never walks',
      reads.length === 6 && reads.every(function (r) { return r.refs.indexOf('a9d96:Skyrim.esm') >= 0 && r.refs.indexOf('aa79f:Skyrim.esm') >= 0 &&
        ['DoorLeft', 'DoorRight', 'DoorLeft01', 'DoorRight01'].every(function (n) { return r.nodes.indexOf(n) >= 0; }); }) &&
      !list.some(function (x) { return x.do === 'key' && Number(x.code) === 17; }));
  const turns = list.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'face' && o.x.stay === true; });
  yes('  turns to each gate where it stands, with a shot of each after the turn',
      turns.length === 6 && turns[0].x.ref === 'a9d96:Skyrim.esm' && turns[1].x.ref === 'aa79f:Skyrim.esm' &&
      turns.every(function (o) { return o.x.what === 'ref' && list.slice(o.k + 1, o.k + 5).some(function (y) { return y.do === 'shot'; }); }));
  const moves = list.filter(function (x) { return x.do === 'face' && x.stay !== true; });
  yes('  and stands 400 units before each gate on its town side (north in front, east behind), then on its outside, a turn after each',
      moves.length === 4 && moves[0].ref === 'a9d96:Skyrim.esm' && moves[0].side === 1 && moves[1].ref === 'aa79f:Skyrim.esm' && moves[1].side === -1 &&
      moves[2].ref === 'a9d96:Skyrim.esm' && moves[2].side === -1 && moves[3].ref === 'aa79f:Skyrim.esm' && moves[3].side === 1 &&
      turns[4].x.ref === 'a9d96:Skyrim.esm' && turns[5].x.ref === 'aa79f:Skyrim.esm' && turns[4].k > list.indexOf(moves[2]) && turns[5].k > list.indexOf(moves[3]) &&
      moves.every(function (x) { return x.what === 'ref' && x.out === 400 && Number(x.timeout) >= 30000; }) &&
      turns[2].x.ref === 'a9d96:Skyrim.esm' && turns[3].x.ref === 'aa79f:Skyrim.esm' && turns[2].k > list.indexOf(moves[0]) && turns[3].k > list.indexOf(moves[1]));
}

// A watch of creatures' bones (#8603: Falmer skirts that go up during a
// fight). Every update reads each named node of every creature of the race
// in the character's cell against the pelvis, in the creature's heading;
// a node that rises above "above" or jumps writes an event line with the
// creature's animation state and its last animation events, the first
// "shots" events ask for a picture, and the step passes either way with a
// line a creature at the end.
{
  let tipZ = -40;
  const nodeZ = { 'NPC Pelvis [Pelv]': 100, 'NPC LoinCloth_F_04': function () { return 100 + tipZ; }, 'NPC LoinCloth_B_04': function () { return 70; } };
  const NI = {
    hasNode: function (r, n) { return Object.prototype.hasOwnProperty.call(nodeZ, n); },
    getNodeWorldPositionX: function (r) { return r.x; },
    getNodeWorldPositionY: function (r, n) { return r.y + (n === 'NPC LoinCloth_F_04' ? 10 : n === 'NPC LoinCloth_B_04' ? -10 : 0); },
    getNodeWorldPositionZ: function (r, n) { const v = nodeZ[n]; return typeof v === 'function' ? v() : v; }
  };
  function creature(id, raceName, x, y) {
    return {
      x: x, y: y,
      getFormID: function () { return id; }, is3DLoaded: function () { return true; },
      getRace: function () { return { getName: function () { return raceName; }, getFormID: function () { return 0x131f0; } }; },
      getBaseObject: function () { return { getName: function () { return raceName; }, getFormID: function () { return 0x23aaa; }, getType: function () { return 43; } }; },
      getAngleZ: function () { return 0; }, getScale: function () { return 1; }, getDistance: function () { return 300; },
      getAnimationVariableBool: function (n) { return n === 'IsAttacking'; }, getAnimationVariableInt: function () { return 0; },
      getAnimationVariableFloat: function () { return 120; }, isInCombat: function () { return true; },
      isWeaponDrawn: function () { return true; }, isDead: function () { return false; }, isAIEnabled: function () { return true; },
      getSitState: function () { return 0; }
    };
  }
  const falmer = creature(0xff000a01, 'Falmer', 500, 500);
  const spider = creature(0xff000a02, 'Frostbite Spider', 0, 0);
  const pcRef = creature(0x14, 'Nord', 0, 0);
  // As Cell.GetNumRefs does in the game: the filter is the form type of each
  // reference's base object (an NPC record is 43), not of the reference, so
  // a watch that asks for Characters (62) finds none (the 22 Dec run).
  const inCave = [pcRef, spider, falmer, { getFormID: function () { return 0xff000a03; }, getBaseObject: function () { return { getType: function () { return 29; } }; } }];
  const ofType = function (t) { return inCave.filter(function (r) { return !t || r.getBaseObject().getType() === t; }); };
  const cave = { getNumRefs: function (t) { return ofType(t).length; }, getNthRef: function (i, t) { return ofType(t)[i] || null; }, getName: function () { return 'Chillwind Depths'; } };
  const g = game({ steps: [
    { do: 'watch', what: 'bones', race: 'Falmer', nodes: ['NPC LoinCloth_F_04', 'NPC LoinCloth_B_04', 'NPC Nope'], above: -10, jump: 15, every: 1000, shots: 1, ms: 5000, label: 'fight' },
    { do: 'shot', name: 'after' },
    { do: 'end' }
  ] });
  const g2box = g.box.skyrimPlatform;
  g2box.Actor = { from: function (r) { return r; } };
  g2box.NetImmerse = NI;
  g.world.cell = cave;
  g.world.pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return cave; },
    getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; } };
  for (let k = 0; k < 4; k++) { g.frame(16); }
  tipZ = 5;                    // the front of the skirt goes up past the pelvis
  for (let k = 0; k < 3; k++) { g.frame(16); }
  tipZ = -40;
  for (let k = 0; k < 2; k++) { g.frame(16); }
  tipZ = 8;                    // up again: a second event, two seconds apart for the picture rule
  g.frame(16);
  tipZ = -40;
  for (let k = 0; k < 400; k++) { g.frame(16); }
  g.ack();
  for (let k = 0; k < 10; k++) { g.frame(300); }
  const L = g.lines();
  const actors = L.filter(function (l) { return l.t === 'bones-actor'; });
  yes('a bones watch reads only creatures of the race it names, never the character',
      actors.length === 1 && actors[0].id === 'ff000a01' && actors[0].raceName === 'Falmer');
  const ev = L.filter(function (l) { return l.t === 'bones-event'; });
  yes('  a skirt bone that rises above the line writes an event, with where each node is in the creature\'s heading',
      ev.length >= 1 && ev[0].rose.indexOf('NPC LoinCloth_F_04') >= 0 && ev[0].nodes['NPC LoinCloth_F_04'].up === 5 &&
      ev[0].nodes['NPC LoinCloth_F_04'].fwd === 10 && ev[0].nodes['NPC LoinCloth_B_04'].fwd === -10 && ev[0].nodes['NPC Nope'] === null);
  yes('  with the creature\'s animation state', ev.length >= 1 && ev[0].state.IsAttacking === 1 && ev[0].state.combat === 1 && ev[0].state.Speed === 120 && ev[0].state.dist === 300);
  yes('  and one event a rise or a fall past the jump, not one a frame while it stays up', ev.filter(function (e) { return e.rose.length; }).length === 2 && ev.length === 4 && ev[1].jumped.indexOf('NPC LoinCloth_F_04') >= 0);
  const shotAsks = L.filter(function (l) { return l.t === 'ask' && l.do === 'shot'; });
  yes('  the first event asks for a picture named after the creature, and no more than "shots" of them',
      ev[0].shot === 'bones-ff000a01-1' && shotAsks.length >= 1 && shotAsks[0].arg === 'bones-ff000a01-1' && !ev[1].shot);
  const samples = L.filter(function (l) { return l.t === 'bones-sample'; });
  yes('  a sample a second of each creature', samples.length >= 5 && samples.length <= 8 && samples.every(function (x) { return x.id === 'ff000a01'; }));
  const sum = L.filter(function (l) { return l.t === 'bones'; });
  yes('  at the end one line a creature with the lowest and highest height of each node',
      sum.length === 1 && sum[0].nodes['NPC LoinCloth_F_04'].lo === -40 && sum[0].nodes['NPC LoinCloth_F_04'].hi === 8 && sum[0].frames > 300);
  const st = L.filter(function (l) { return l.t === 'step'; });
  yes('  and the step passes, a measurement, naming how many it watched and the highest',
      st.length >= 1 && st[0].ok === true && /^fight: 1 Falmer\(s\) watched, 4 event\(s\), 1 picture\(s\); highest: NPC LoinCloth_F_04 8, NPC LoinCloth_B_04 -30$/.test(st[0].note));
  yes('  and the shot after it still gets its own answer', st.length >= 2 && st[1].do === 'shot' && st[1].ok === true);
}
{
  // The hook for the animation events, only in a run with a bones watch.
  const added = [];
  game({ steps: [{ do: 'watch', what: 'bones', race: 'Falmer', nodes: ['NPC LoinCloth_F_04'], ms: 1000 }, { do: 'end' }],
    before: function (sp) { sp.hooks = { sendAnimationEvent: { add: function (h, lo, hi) { added.push({ h: h, lo: lo, hi: hi }); } } }; } });
  yes('a run with a bones watch hooks every actor\'s animation events but the character\'s own',
      added.length === 1 && added[0].lo === 0 && added[0].hi === 0xffffffff);
  const none = [];
  game({ steps: [{ do: 'end' }], before: function (sp) { sp.hooks = { sendAnimationEvent: { add: function () { none.push(1); } } }; } });
  yes('  and a run without one hooks none', none.length === 0);
}
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'falmer-skirts.json')) || '{}').steps || []; } catch (e) { list = []; }
  const ws = list.filter(function (x) { return x.do === 'watch' && x.what === 'bones'; });
  yes('falmer-skirts.json goes into Chillwind Depths through its door and the dungeon panel, and watches the Falmer\'s skirt bones there twice',
      list.some(function (x) { return x.do === 'page' && /\/tp chillwind depths/.test(x.js); }) &&
      list.some(function (x) { return x.do === 'page' && /ts-dungeon/.test(x.js) && /data-do=\\?"enter/.test(x.js); }) &&
      list.some(function (x) { return x.do === 'wait' && x.for === 'cell' && x.name === 'Chillwind' && x.in !== false; }) &&
      ws.length === 2 && ws.every(function (w) { return w.race === 'Falmer' && w.nodes.indexOf('NPC LoinCloth_F_04') >= 0 && w.nodes.indexOf('NPC LoinCloth_B_04') >= 0 && w.timeout > w.ms; }));
  const sp = list.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'page' && /\/spawn falmer/.test(o.x.js); });
  yes('  the fight watch comes after one Falmer is spawned beside the character', sp.length === 1 && list.indexOf(ws[1]) > sp[0].k && list.indexOf(ws[0]) < sp[0].k);
  // 20 Dec: a wolf at the door downed the character 14 s after /tp and the
  // run ended at the door, so no bone was read.
  const tp = list.find(function (x) { return x.do === 'page' && /\/tp chillwind depths/.test(x.js); });
  yes('  god mode is turned on before the trip, so a wolf at the door cannot put the character down',
      !!tp && tp.js.indexOf("'/godmode on'") >= 0 && tp.js.indexOf("'/godmode on'") < tp.js.indexOf("'/tp chillwind depths'"));
  const door = list.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.task === 8603; });
  yes('  the door and the cave watch are one task that ends before the spawn, so a door that cannot be reached still leaves the fight to watch',
      door.length > 0 && door[0].x.do === 'face' && door[door.length - 1].x === ws[0] &&
      door.every(function (o, j) { return j === 0 || o.k === door[j - 1].k + 1; }) && sp.length === 1 && sp[0].x.task === undefined && ws[1].task === undefined);
  // 28 Dec: pictures of the skirt standing, walking and fighting, so the
  // cause can be named from them as well as from the bone lines.
  const shotAt = function (n) { return list.findIndex(function (x) { return x.do === 'shot' && x.name === n; }); };
  const faceFalmer = list.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'face' && o.x.what === 'actor' && o.x.name === 'Falmer'; });
  yes('  after the spawn the Falmer is faced and pictured standing and walking before the fight watch, and faced again for a picture in the fight after it',
      sp.length === 1 && faceFalmer.length === 2 && faceFalmer[0].k > sp[0].k &&
      shotAt('falmer-standing') > faceFalmer[0].k && shotAt('falmer-walking') > shotAt('falmer-standing') &&
      list.indexOf(ws[1]) > shotAt('falmer-walking') && faceFalmer[1].k > list.indexOf(ws[1]) && shotAt('falmer-fighting') > faceFalmer[1].k &&
      faceFalmer.every(function (o) { return o.x.task === undefined; }));
}

// #8589: the gates of Serpent's Bluff Redoubt. In by its door at the first
// tier with god mode on, E on the wall button for gate 26401 and the altar
// plate stood on for gate d2815, each gate's open state read after.
{
  let sb = [];
  try { sb = JSON.parse(read(path.join('tests', 'real-client', 'serpents-bluff.json')) || '{}').steps || []; } catch (e) { sb = []; }
  const at = function (f) { return sb.findIndex(f); };
  const tp = sb.find(function (x) { return x.do === 'page' && /\/tp serpent's bluff redoubt/.test(x.js); });
  const button = at(function (x) { return x.do === 'face' && x.ref === '26402:Skyrim.esm' && !x.stay; });
  const press = at(function (x, k) { return k > button && x.do === 'key' && x.code === 18; });
  const gateRead = at(function (x, k) { return k > press && x.do === 'refs' && x.refs.indexOf('26401:Skyrim.esm') >= 0; });
  const plate = at(function (x) { return x.do === 'face' && x.ref === '26460:Skyrim.esm' && Number(x.out) > 0; });
  const plateRead = at(function (x, k) { return k > plate && x.do === 'refs' && x.refs.indexOf('d2815:Skyrim.esm') >= 0; });
  yes('serpents-bluff.json goes in by the dungeon panel with god mode on, presses the wall button and stands on the altar plate, and reads each gate after',
      !!tp && tp.js.indexOf("'/godmode on'") >= 0 && tp.js.indexOf("'/godmode on'") < tp.js.indexOf('/tp ') &&
      sb.some(function (x) { return x.do === 'page' && /ts-dungeon/.test(x.js) && /data-do=\\?"enter/.test(x.js); }) &&
      button > 0 && press > button && gateRead > press && plate > gateRead && plateRead > plate &&
      sb.some(function (x, k) { return k < button && x.do === 'refs' && ['26401', '26402', '26460', 'd2815'].every(function (r) { return x.refs.indexOf(r + ':Skyrim.esm') >= 0; }); }) &&
      sb[sb.length - 1].do === 'end');
}

// Blows that take no health (#9552, #8592). An actor face step stands before
// the nearest living actor of a name (or a placed one by its reference), in
// first person, turned to it once the move lands; a click asks the runner for
// a mouse button bound to its own step; and a hit watch writes the
// character's own blows as the game reported them, with the faced actor's
// health before the click and after, and passes either way.
{
  let hp = 100;
  const cell = { getFormID: function () { return 0x9001; }, getName: function () { return 'Morthal'; },
    getNumRefs: function (t) { return t === 62 ? refs.length : 0; }, getNthRef: function (i) { return refs[i]; } };
  function npc(id, name, x, y, z, opts) {
    opts = opts || {};
    return { x: x, y: y, z: z,
      getFormID: function () { return id; }, isDead: function () { return !!opts.dead; },
      getBaseObject: function () { return { getName: function () { return name; }, getFormID: function () { return 0x23abc; } }; },
      getPositionX: function () { return this.x; }, getPositionY: function () { return this.y; }, getPositionZ: function () { return this.z; },
      getActorValue: function () { return opts.hp ? opts.hp() : 50; },
      getActorValuePercentage: function () { return opts.hp ? opts.hp() / 200 : 1; },
      getParentCell: function () { return cell; } };
  }
  const wolf = npc(0xff000b01, 'Werewolf', 0, 1000, 0, { hp: function () { return hp; } });
  const far = npc(0xff000b02, 'Werewolf', 0, 5000, 0);
  const deadWolf = npc(0xff000b03, 'Werewolf', 0, 300, 0, { dead: true });
  const guard = npc(0x1aa62, 'Morthal Guard', 0, 200, 0);
  const pc = { x: 0, y: 0, z: 0, angle: null, first: 0,
    getFormID: function () { return 0x14; }, getParentCell: function () { return cell; },
    getPositionX: function () { return this.x; }, getPositionY: function () { return this.y; }, getPositionZ: function () { return this.z; },
    setPosition: function (x, y, z) { this.x = x; this.y = y; this.z = z; },
    setAngle: function (a, b, c) { this.angle = [a, b, c]; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return true; }, isDead: function () { return false; } };
  const refs = [pc, far, deadWolf, guard, wolf];
  const byId = {};
  refs.forEach(function (r) { byId[r.getFormID()] = r; });
  function arm(g) {
    const box = g.box.skyrimPlatform;
    box.Actor = { from: function (r) { return r || null; } };
    box.ObjectReference = { from: function (r) { return r || null; } };
    box.Game.getPlayer = function () { return pc; };
    box.Game.getFormEx = function (id) { return byId[id >>> 0] || null; };
    box.Game.getFormFromFile = function (id, file) { return file === 'Skyrim.esm' ? byId[id] || null : null; };
    box.Game.forceFirstPerson = function () { pc.first++; };
    g.world.cell = cell;
    g.world.pc = pc;
  }
  const g = game({ steps: [
    { do: 'face', what: 'actor', name: 'Werewolf', out: 90, up: 120 },
    { do: 'click' },
    { do: 'watch', what: 'hit', ms: 2000, label: 'wolf' },
    { do: 'end' }
  ] });
  arm(g);
  g.frame(); g.frame(); g.frame(); g.frame();
  let st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('an actor face step stands before the nearest living actor of that name, not a farther one or a dead one',
      st.length === 1 && st[0].ok === true && /before ff000b01 "Werewolf", 90 units off, it was 1000 units off, health 100/.test(st[0].note));
  yes('  out units from it on the side the character was on, in first person',
      Math.round(pc.x) === 0 && Math.round(pc.y) === 910 && pc.z === 10 && pc.first === 1);
  yes('  turned to it, looking at up units above its feet, once the move landed',
      !!pc.angle && Math.round(pc.angle[2]) === 0 && Math.round(pc.angle[0]) === Math.round(Math.atan2(10 + 115 - 120, 90) * 180 / Math.PI));
  g.frame();
  const ask = g.lines().filter(function (l) { return l.t === 'ask'; });
  yes('a click asks the runner for the left button, held 150 ms, by its own step',
      ask.length === 1 && ask[0].do === 'click' && ask[0].arg.button === 'left' && ask[0].arg.hold === 150 && ask[0].i === 1);
  g.ack({ ok: false, note: 'the game window is not in front; no mouse input sent' });
  g.frame(300);
  st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  a click the runner could not deliver fails the step with its reason',
      st.length === 2 && st[1].ok === false && /not in front/.test(st[1].note));

  const swings = JSON.parse(read(path.join('tests', 'real-client', 'claw.json'))).steps.filter(x => x.do === 'click');
  yes('three unarmed trials per button and movement condition',
      ['left', 'right'].every(b => [true, false].every(f =>
        swings.filter(x => x.button === b && x.forward === f && x.clawTrace).length === 3)));
  const trial = game({ steps: [swings[7], { do: 'end' }] });
  arm(trial);
  trial.box.skyrimPlatform.Game.getPlayer = () => ({
    getRace: () => ({ getFormID: () => 0x13745 }),
    getEquippedItemType: () => 0,
    getAnimationVariableBool: n => n === 'IsBeastRace',
    getAnimationVariableFloat: () => 90,
    getAnimationVariableInt: () => 1
  });
  trial.frame();
  yes('claw trace records beast selector and speed and asks for a moving right swing',
      trial.lines().some(l => l.t === 'claw' && l.state.IsBeastRace && l.state.Speed === 90) &&
      trial.lines().some(l => l.t === 'ask' && l.arg.button === 'right' && l.arg.forward === true));

  const g2 = game({ steps: [
    { do: 'face', what: 'actor', name: 'Werewolf' },
    { do: 'click', hold: 1800 },
    { do: 'watch', what: 'hit', ms: 2000, label: 'wolf' },
    { do: 'end' }
  ] });
  pc.x = 0; pc.y = 0; pc.z = 0; hp = 100;
  arm(g2);
  for (let k = 0; k < 5; k++) { g2.frame(); }
  g2.ack();
  g2.frame(300);
  g2.fire('hit', { aggressor: pc, target: wolf, source: { getFormID: function () { return 0x12eb7; } }, projectile: null,
    isPowerAttack: false, isSneakAttack: false, isBashAttack: false, isHitBlocked: false });
  g2.fire('hit', { aggressor: guard, target: wolf, source: { getFormID: function () { return 0x1359c; } }, projectile: null });
  hp = 82.25;
  for (let k = 0; k < 12; k++) { g2.frame(200); }
  const w = g2.lines().filter(function (l) { return l.t === 'watch' && l.what === 'hit'; });
  yes('a hit watch writes the character\'s own blows only, with what was struck and with what',
      w.length === 1 && w[0].value === 1 && w[0].onTarget === 1 && w[0].did === true && w[0].target === 'ff000b01' &&
      w[0].hits[0].target === 'ff000b01' && w[0].hits[0].source === '12eb7' && w[0].hits[0].blocked === false);
  yes('  and the faced actor\'s health in this game before the click and at the end',
      w.length === 1 && w[0].before.hp === 100 && w[0].after.hp === 82.3 && w[0].after.dead === false);
  st = g2.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and passes, a measurement, saying both',
      st.length >= 3 && st[2].ok === true && st[2].note === 'wolf: 1 blow(s) the game reported, 1 on ff000b01; its health 100 before, 82.3 after');
  yes('  a held click asks for its hold', g2.lines().some(function (l) { return l.t === 'ask' && l.do === 'click' && l.arg.hold === 1800; }));

  const gone = game({ steps: [
    { do: 'face', what: 'actor', name: 'Werewolf' },
    { do: 'click' },
    { do: 'watch', what: 'hit', ms: 2000 },
    { do: 'end' }
  ] });
  pc.x = 0; pc.y = 0; pc.z = 0; hp = 100;
  arm(gone);
  for (let k = 0; k < 5; k++) { gone.frame(); }
  gone.box.skyrimPlatform.Game.getFormEx = () => null;
  gone.ack();
  for (let k = 0; k < 13; k++) { gone.frame(200); }
  const missing = gone.lines().find(l => l.t === 'watch' && l.what === 'hit');
  yes('a vanished target cannot reuse the health from before the click as the result',
      missing && missing.before && missing.before.hp === 100 && missing.after === null);

  const g3 = game({ steps: [{ do: 'face', what: 'actor', ref: '1aa62:Skyrim.esm' }, { do: 'end' }] });
  pc.x = 0; pc.y = 0; pc.z = 0;
  arm(g3);
  for (let k = 0; k < 4; k++) { g3.frame(); }
  st = g3.lines().filter(function (l) { return l.t === 'step'; });
  yes('an actor face step by reference stands before that actor whatever its name', st.length >= 1 && st[0].ok === true && /before 1aa62 "Morthal Guard"/.test(st[0].note));
  const g4 = game({ steps: [{ do: 'face', what: 'actor', name: 'Troll' }, { do: 'end' }] });
  arm(g4);
  for (let k = 0; k < 3; k++) { g4.frame(); }
  st = g4.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and none of that name in the cell fails it, saying where it looked', st.length >= 1 && st[0].ok === false && st[0].note === 'no living Troll in Morthal');
  const g5 = game({ steps: [{ do: 'end' }] });
  yes('a run without a hit watch hooks no hit event', !g5.handlers.hit && !!g2.handlers.hit);
}
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'blows.json')) || '{}').steps || []; } catch (e) { list = []; }
  const at = list.map(function (x, k) { return { x: x, k: k }; });
  const watches = at.filter(function (o) { return o.x.do === 'watch' && o.x.what === 'hit'; });
  yes('blows.json watches every blow, each straight after its click, and each click after an actor face step',
      watches.length >= 12 && watches.every(function (o) { return list[o.k - 1].do === 'click'; }) &&
      watches.every(function (o) { return list.slice(Math.max(0, o.k - 6), o.k - 1).some(function (y) { return y.do === 'face' && y.what === 'actor'; }); }));
  const target = function (o) { return /^(Jonna|Restless Draugr|Werewolf),/.exec(o.x.label || '') || []; };
  const kinds = {};
  watches.forEach(function (o) { const t = target(o)[1]; kinds[t] = kinds[t] || {}; kinds[t][/Hunting Bow/.test(o.x.label) ? 'bow' : 'sword'] = o.x.task; });
  yes('  Jonna, a Restless Draugr and a werewolf, each with the sword and the bow',
      ['Jonna', 'Restless Draugr', 'Werewolf'].every(function (t) { return kinds[t] && kinds[t].bow && kinds[t].sword; }));
  yes('  Jonna by her own reference, in Moorside Inn, and the creatures by name after their /spawn',
      list.some(function (x) { return x.do === 'face' && x.ref === '1aa62:Skyrim.esm'; }) &&
      list.some(function (x) { return x.do === 'page' && /\/tp morthal inn/.test(x.js); }) &&
      list.some(function (x) { return x.do === 'page' && /\/spawn restless draugr/.test(x.js); }) &&
      list.some(function (x) { return x.do === 'page' && /\/spawn werewolf/.test(x.js); }));
  yes('  one task a target: Jonna and the werewolf for #9552, the draugr for #8592',
      kinds.Jonna && kinds.Jonna.sword === 9552 && kinds.Werewolf && kinds.Werewolf.sword === 9552 && kinds['Restless Draugr'] && kinds['Restless Draugr'].sword === 8592);
  const godAt = function (k) {
    let on = null;
    for (let j = 0; j < k; j++) { const js = list[j].do === 'page' ? list[j].js || '' : ''; if (/\/godmode on/.test(js)) { on = true; } if (/\/godmode off/.test(js)) { on = false; } }
    return on;
  };
  yes('  godmode is off for each blow whose label says off, and on for each that says on',
      watches.every(function (o) { const on = godAt(o.k); return /godmode on/.test(o.x.label) ? on === true : on === false; }));
  yes('  each creature has a sword and bow comparison with godmode both off and on',
      ['Restless Draugr', 'Werewolf'].every(t => [true, false].every(on =>
        ['Hunting Bow', 'Iron Sword'].every(weapon => watches.some(o =>
          o.x.label.startsWith(t + ', ' + weapon + ',') && godAt(o.k) === on)))));
  yes('  a bow is held long enough to draw, a swing is a tap',
      watches.every(function (o) { const c = list[o.k - 1]; return /Hunting Bow/.test(o.x.label) ? c.hold >= 1500 : c.hold <= 300; }));
  yes('  and the run puts godmode off again before it ends', list.length > 2 && list[list.length - 1].do === 'end' && /\/godmode off/.test(list[list.length - 2].js || ''));
}
// The count of blows in the harder tiers (#8615): every blow is an iron
// sword's with god mode off, on a draugr and on the boss, in the copy the
// panel was asked for. The boss is named by its reference, so it has
// to be one of that copy's own.
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'tier-hits.json')) || '{}').steps || []; } catch (e) { list = []; }
  const lair = JSON.parse(read(path.join('game', 'data', 'dungeon-tiers.json'))).places.find(function (p) { return p.name === 'Silverdrift Lair'; });
  [2, 3].forEach(function (n) {
    const steps = list.filter(function (x) { return x.task === (n === 2 ? 8615 : 10100); });
    const first = list.indexOf(steps[0]);
    yes('tier-hits.json, tier ' + n + ': one task whose steps follow each other', steps.length > 0 && steps.every(function (x, k) { return list[first + k] === x; }));
    const pick = steps.findIndex(function (x) { return x.do === 'page' && x.js.indexOf('data-tier="' + n + '"') >= 0 && /aria-pressed/.test(x.js); });
    const enter = steps.findIndex(function (x) { return x.do === 'page' && /data-do="enter"/.test(x.js); });
    const inside = steps.findIndex(function (x) { return x.do === 'wait' && x.for === 'cell' && x.name === 'Silverdrift'; });
    yes('  it goes to the lair in god mode, picks the tier and waits for it to show, then presses Enter',
        /'\/godmode on'.*'\/tp silverdrift lair'/.test((steps[0] || {}).js || '') && pick > 0 && enter > pick && inside > enter);
    const blows = steps.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'watch' && o.x.what === 'hit'; });
    yes('  four blows on a draugr and four on the boss, each a tap straight after a face step or its picture',
        blows.length === 8 && blows.every(function (o) {
          const click = steps[o.k - 1], before = steps[o.k - 2].do === 'shot' ? steps[o.k - 3] : steps[o.k - 2];
          return o.k > inside && click.do === 'click' && click.hold <= 300 && before.do === 'face' && before.what === 'actor' &&
            (/boss/.test(o.x.label) ? /:Thornswood-Content\.esp$/.test(before.ref || '') : before.name === 'Draugr');
        }));
    const says = steps.map(function (x) { return x.do === 'page' && /\/godmode/.test(x.js) ? /\/godmode off/.test(x.js) : null; });
    yes('  with god mode off and a heal before every one', blows.every(function (o) {
      const said = says.slice(0, o.k).filter(function (v) { return v !== null; });
      return said[said.length - 1] === true && steps.slice(Math.max(0, o.k - 5), o.k).some(function (x) { return x.do === 'page' && /\/heal/.test(x.js); });
    }));
    const copy = lair && lair.copies[n], boss = (steps.find(function (x) { return x.ref; }) || {}).ref || '';
    const room = copy ? parseInt(copy.first, 16) : 0, id = parseInt(boss, 16);
    yes('  and the boss is one of that tier\'s own copy', room > 0 && id > room && id < room + 0x4000);
  });
  yes('  and the run puts god mode off again before it ends', list.length > 2 && list[list.length - 1].do === 'end' && /\/godmode off/.test(list[list.length - 2].js || ''));
}
// The counted fight (#8650): what one blow of each kind of weapon does, how
// many of six fast swings the server refuses, and what a person takes with and
// without armour. A blow counts only with god mode off, on an enemy of its own
// that the step before it stood in front of.
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'combat-count.json')) || '{}').steps || []; } catch (e) { list = []; }
  const tasks = [];
  list.forEach(function (x) { if (x.task !== undefined && tasks.indexOf(x.task) < 0) { tasks.push(x.task); } });
  const of = function (t) { return list.filter(function (x) { return x.task === t; }); };
  const kinds = ['Iron Dagger', 'Iron Sword', 'Iron War Axe', 'Iron Mace', 'Iron Greatsword', 'Iron Battleaxe', 'Iron Warhammer', 'Hunting Bow'];
  yes('combat-count.json: a task for each of seven blades and blunts and the bow, one for fast swings and one for blows taken',
      JSON.stringify(tasks) === JSON.stringify(kinds.map(function (k) { return '8650 ' + k; }).concat('8650 fast swings', '8650 blows taken')));
  yes('  whose steps follow each other, so one that fails leaves the others', tasks.every(function (t) {
    const first = list.indexOf(of(t)[0]);
    return of(t).every(function (x, k) { return list[first + k] === x; });
  }));
  const godAt = function (steps, k) {
    return steps.slice(0, k).reduce(function (on, x) { return /\/godmode on/.test(x.js || '') ? true : /\/godmode off/.test(x.js || '') ? false : on; }, null);
  };
  yes('  each spawns an enemy of its own, healed and with god mode off, before the first blow', tasks.every(function (t) {
    const steps = of(t), spawn = steps.findIndex(function (x) { return /'\/godmode off'.*'\/heal'.*'\/spawn restless draugr'/.test(x.js || ''); });
    return spawn >= 0 && spawn < steps.findIndex(function (x) { return x.do === 'click'; });
  }));
  yes('  every counted blow is struck with god mode off, and the one that clears the enemy away with it on, last', tasks.every(function (t) {
    const steps = of(t), watches = steps.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'watch'; });
    return watches.length >= 2 && watches.every(function (o, j) { return godAt(steps, o.k) === (j === watches.length - 1) && /clearing$/.test(o.x.label) === (j === watches.length - 1); });
  }));
  yes('  a weapon strikes with itself in hand: two swings and a held power attack, a bow two full draws, each straight after a face step', kinds.every(function (k) {
    const steps = of('8650 ' + k), inHand = steps.filter(function (x) { return x.do === 'equip' && x.draw; });
    const clicks = steps.map(function (x, i) { return { x: x, before: steps[i - 1] }; }).filter(function (o) { return o.x.do === 'click'; });
    const holds = clicks.map(function (o) { return o.x.hold; });
    return inHand.length === 1 && inHand[0].give === '/give ' + k.toLowerCase() &&
      clicks.every(function (o) { return o.before.do === 'face' && o.before.name === 'Restless Draugr'; }) &&
      JSON.stringify(holds) === JSON.stringify(k === 'Hunting Bow' ? [1800, 1800, 1800] : [150, 150, 1200, 150]);
  }));
  const taken = of('8650 blows taken'), waits = taken.map(function (x, k) { return { x: x, k: k }; }).filter(function (o) { return o.x.do === 'wait' && o.x.ms === 12000; });
  const wornAt = function (k) {
    const worn = {};
    taken.slice(0, k).forEach(function (x) { if (x.do === 'equip') { worn[x.form] = true; } else if (x.do === 'unequip') { delete worn[x.form]; } });
    return Object.keys(worn).length;
  };
  yes('  it is struck for twelve seconds in no armour and twelve in four pieces, then blocks with a shield, and takes it all off again',
      waits.length === 2 && wornAt(waits[0].k) === 0 && wornAt(waits[1].k) === 4 &&
      taken.some(function (x, k) { return x.do === 'click' && x.button === 'right' && x.hold === 9000 && taken[k - 1].do === 'face' && taken.slice(0, k).some(function (y) { return y.do === 'equip' && y.form === '12eb6'; }); }) &&
      ['12e49', '12e4b', '12e46', '12e4d', '12eb6'].every(function (f) { return taken.slice(-5).some(function (x) { return x.do === 'unequip' && x.form === f; }); }));
  yes('  and the run puts god mode off again before it ends', list.length > 2 && list[list.length - 1].do === 'end' && /\/godmode off/.test(list[list.length - 2].js || '') && list[list.length - 2].task === undefined);
}
// The runner's click (#9552): the production Invoke-GameClick and
// Test-ClickRequest against fake user32 calls, under PowerShell 7. Nothing is
// sent unless the game window is in front, a button sent down is always let
// go, and only the run's own click step, once, is pressed.
{
  const cp = require('child_process');
  const clickFunction = /function Invoke-GameClick\b[\s\S]*?\n}\n/.exec(RUNNER);
  const matchFunction = /function Test-ClickRequest\b[\s\S]*?\n}\n/.exec(RUNNER);
  yes('the runner has a testable click and a check that a click is the run\'s own', !!clickFunction && !!matchFunction);
  yes('  its Windows helper sends the left and right buttons\' own down and up flags',
      /public static uint SendMouseButton\(bool right, bool up\)/.test(RUNNER) && /right \? \(up \? 0x0010u : 0x0008u\) : \(up \? 0x0004u : 0x0002u\)/.test(RUNNER));
  yes('  and the ack loop presses a click only through that check',
      /elseif \(\$o\.do -ceq 'click'\) \{[\s\S]*?if \(Test-ClickRequest \$o \$runId \$stepsJson\.steps \$clickRequests\) \{\s*\$delivery = Invoke-GameClick/.test(RUNNER));
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  // A point step's mouse moves (#10431). tests/test-10431-real-clicks.js runs
  // the plugin's half on the real pages.
  const moveFunctions = ['Invoke-GameMove', 'Test-MoveRequest'].map(function (n) { return (new RegExp('function ' + n + '\\b[\\s\\S]*?\\n}\\n').exec(RUNNER) || [''])[0]; });
  yes('the runner moves the mouse only for a point step, through its check',
      moveFunctions.every(Boolean) && /elseif \(\$o\.do -ceq 'move'\) \{[\s\S]*?if \(Test-MoveRequest \$o \$runId \$stepsJson\.steps \$moveRequests\) \{\s*\$delivery = Invoke-GameMove/.test(RUNNER));
  if (ver.status === 0 && moveFunctions.every(Boolean)) {
    const moves = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
namespace ThornswoodRealClient {
  public static class Win {
    public static IntPtr Foreground; public static bool Activate; public static string Sent = "";
    public static bool SetForegroundWindow(IntPtr h) { if (Activate) Foreground = h; return Activate; }
    public static IntPtr GetForegroundWindow() { return Foreground; }
    public static string ForegroundWho() { return "notepad"; }
    public static uint SendMouseMove(int dx, int dy) { Sent += dx + "," + dy + ";"; return 1u; }
  }
}
'@
${moveFunctions.join('\n')}
function Case($handle, $foreground, $activate) {
  [ThornswoodRealClient.Win]::Foreground = [IntPtr]$foreground; [ThornswoodRealClient.Win]::Activate = $activate; [ThornswoodRealClient.Win]::Sent = ''
  $r = Invoke-GameMove ([IntPtr]$handle) -12 34
  "$($r.ok) $([ThornswoodRealClient.Win]::Sent)"
}
'CASES ' + (@((Case 0 0 $true), (Case 42 99 $false), (Case 42 99 $true), (Case 42 42 $false)) -join '|')
$plans = @([pscustomobject]@{ do = 'point' }, [pscustomobject]@{ do = 'click' })
$used = @{}
function Req($i, $dx, $dy, $run='r1', $do='move') { [pscustomobject]@{ do = $do; run = $run; i = $i; arg = [pscustomobject]@{ dx = $dx; dy = $dy } } }
'MOVES ' + (@((Test-MoveRequest (Req 0 600 -600) 'r1' $plans $used), (Test-MoveRequest (Req 0 601 0) 'r1' $plans $used), (Test-MoveRequest (Req 0 'x' 0) 'r1' $plans $used),
  (Test-MoveRequest (Req 1 5 5) 'r1' $plans $used), (Test-MoveRequest (Req 0 5 5 'r2') 'r1' $plans $used), (Test-MoveRequest (Req 7 5 5) 'r1' $plans $used)) -join ',')
$n = 1; while (Test-MoveRequest (Req 0 1 1) 'r1' $plans $used) { $n++ }
"MOST $n"
`;
    const mr = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(moves, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    yes('  nothing moves without the game window in front', /CASES False \|False \|True -12,34;\|True -12,34;/.test(mr.stdout || ''));
    yes('  600 either way at most, only for this run\'s own point step, and 40 for one step',
        /MOVES True,False,False,False,False,False/.test(mr.stdout || '') && /MOST 40\b/.test(mr.stdout || ''));
    if (mr.status !== 0) { console.log(mr.stderr || mr.stdout); }
  }
  if (ver.status === 0 && clickFunction && matchFunction) {
    const script = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
namespace ThornswoodRealClient {
  public static class Win {
    public static IntPtr Foreground;
    public static bool Activate, LoseOnHold;
    public static uint DownSent;
    public static int NativeCalls;
    public static string Events = "";
    public static bool SetForegroundWindow(IntPtr h) { NativeCalls++; if (Activate) Foreground = h; return Activate; }
    public static IntPtr GetForegroundWindow() { NativeCalls++; return Foreground; }
    public static string ForegroundWho() { return "notepad"; }
    public static uint SendScan(ushort scan, bool up) {
      Events += scan + (up ? "U" : "D") + ";";
      return 1u;
    }
    public static uint SendMouseButton(bool right, bool up) {
      NativeCalls++; Events += (right ? "R" : "L") + (up ? "U" : "D") + ";";
      return up ? 1u : DownSent;
    }
    public static void Hold(int ms) { Events += "H" + ms + ";"; if (LoseOnHold) Foreground = new IntPtr(99); }
  }
}
'@
${clickFunction[0]}
${matchFunction[0]}
function Start-Sleep([int]$Milliseconds) { [ThornswoodRealClient.Win]::Hold($Milliseconds) }
function Case($name, $handle, $foreground, $activate, $down, $lose, $button='left', $hold=150, $forward=$false) {
  [ThornswoodRealClient.Win]::Foreground = [IntPtr]$foreground
  [ThornswoodRealClient.Win]::Activate = $activate
  [ThornswoodRealClient.Win]::DownSent = $down
  [ThornswoodRealClient.Win]::LoseOnHold = $lose
  [ThornswoodRealClient.Win]::NativeCalls = 0
  [ThornswoodRealClient.Win]::Events = ''
  $r = Invoke-GameClick ([IntPtr]$handle) $button $hold $forward
  @{name=$name; ok=$r.ok; note=$r.note; native=[ThornswoodRealClient.Win]::NativeCalls; events=[ThornswoodRealClient.Win]::Events} | ConvertTo-Json -Compress
}
Case 'button' 42 42 $true 1 $false 'middle'
Case 'hold' 42 42 $true 1 $false 'left' 20000
Case 'missing' 0 0 $true 1 $false
Case 'denied' 42 99 $false 1 $false
Case 'zero-down' 42 42 $true 0 $false
Case 'lost' 42 42 $true 1 $true
Case 'swing' 42 99 $true 1 $false
Case 'forward' 42 42 $true 1 $false 'right' 150 $true
Case 'interrupted' 42 42 $true 1 $true 'right' 150 $true
Case 'draw' 42 42 $true 1 $false 'left' 1800
$plans = @(
  [pscustomobject]@{ do = 'face' },
  [pscustomobject]@{ do = 'click' },
  [pscustomobject]@{ do = 'click'; button = 'left'; hold = 1800 }
)
$used = [Collections.Generic.HashSet[int]]::new()
function Req($i, $button, $hold, $run='r1', $do='click') { [pscustomobject]@{ do = $do; run = $run; i = $i; arg = [pscustomobject]@{ button = $button; hold = $hold } } }
'MATCH ' + (@(
  (Test-ClickRequest (Req 1 'left' 150) 'r1' $plans $used),
  (Test-ClickRequest (Req 1 'left' 150) 'r1' $plans $used),
  (Test-ClickRequest (Req 2 'left' 150) 'r1' $plans $used),
  (Test-ClickRequest (Req 2 'left' 1800 'r2') 'r1' $plans $used),
  (Test-ClickRequest (Req 0 'left' 150) 'r1' $plans $used),
  (Test-ClickRequest (Req 9 'left' 150) 'r1' $plans $used),
  (Test-ClickRequest (Req 2 'left' 1800) 'r1' $plans $used)
) -join ',')
`;
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const cases = (r.stdout || '').split('\n').filter(function (l) { return l.trim().startsWith('{'); }).map(JSON.parse);
    const c = function (n) { return cases.find(function (x) { return x.name === n; }) || {}; };
    yes('click delivery cases run without real Windows calls', r.status === 0 && cases.length === 10);
    yes('W spans a right click and releases even when focus is lost during the lead-in',
        c('forward').ok && c('forward').events === '17D;H300;RD;H150;RU;17U;' &&
        !c('interrupted').ok && c('interrupted').events === '17D;H300;RU;17U;');
    yes('  a button other than left or right, or a hold past 10 s, is refused before any Windows call',
        c('button').ok === false && c('button').native === 0 && c('hold').ok === false && c('hold').native === 0);
    yes('  no game window, or Windows refusing it focus, sends nothing',
        c('missing').ok === false && c('missing').events === '' && c('denied').ok === false && c('denied').events === '' && /in front: notepad/.test(c('denied').note || ''));
    yes('  a down Windows did not take, or focus lost while held, fails and still lets the button go',
        c('zero-down').ok === false && c('zero-down').events === 'LD;LU;' && c('lost').ok === false && c('lost').events === 'LD;H150;LU;' && /lost focus/.test(c('lost').note || ''));
    yes('  a swing is the left button down, held 150 ms, and up, after bringing the game in front',
        c('swing').ok === true && c('swing').events === 'LD;H150;LU;');
    yes('  and a bow is drawn by holding it', c('draw').ok === true && c('draw').events === 'LD;H1800;LU;');
    yes('only the run\'s own click step is pressed, with its own button and hold, and once',
        /MATCH True,False,False,False,False,False,True/.test(r.stdout || ''));
    if (r.status !== 0) { console.log(r.stderr || r.stdout); }
  }
}
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'dev-release.json')) || '{}').steps || []; } catch (e) { list = []; }
  const ride = list.filter(function (x) { return String(x.task) === '4581'; });
  const at = list.findIndex(function (x) { return String(x.task) === '4581'; });
  const tp = ride.filter(function (x) { return x.do === 'page' && /\/tp whiterun'/.test(x.js || ''); });
  yes('the driver task goes to Whiterun with one /tp, sent once', tp.length === 1 && /if\(window\.__tsRideTp\)\{return 'sent';\}/.test(tp[0].js) && /window\.__tsRideTp=1/.test(tp[0].js));
  const face = ride.findIndex(function (x) { return x.do === 'face'; });
  yes('  faces Bjorlam, the Whiterun carriage driver the server knows, and waits for him under the crosshair',
      face > 0 && ride[face].what === 'driver' && /ref: 'bbf6d:CFTO\.esp'/.test(read(path.join('game', 'gamemode', 'carriages.ts'))) &&
      ride[face].ref === 'bbf6d:CFTO.esp' && ride[face + 1].for === 'crosshair' && ride[face + 1].what === 'driver');
  const e = ride.findIndex(function (x) { return x.do === 'key' && x.code === 18; });
  const wants = ride.findIndex(function (x) { return x.for === 'message' && x.match && x.match[1] === 'ride:wants'; });
  const opened = ride.findIndex(function (x) { return x.for === 'message' && x.match && x.match[1] === 'ride:opened'; });
  const closed = ride.findIndex(function (x) { return x.for === 'message' && x.match && x.match[1] === 'ride:closed'; });
  yes('  presses E, waits for the server\'s answer and the panel, shoots it and closes it', e > face && wants > e && opened > wants &&
      ride.slice(opened).some(function (x) { return x.do === 'shot'; }) && closed > opened);
  yes('  every step of it carries the task, and it comes last, before the end', at > 0 && list.slice(at, list.length - 1).every(function (x) { return String(x.task) === '4581'; }) && list[list.length - 1].do === 'end');
}
{
  const FRONT_SRC = read(path.join('game', 'plugins', 'thornswood-front.js'));
  yes('front shares its driver rule as Thornswood.isRideDriverRef, the one E on a driver and the face step use',
      /T\.isRideDriverRef = isRideDriverRef;/.test(FRONT_SRC) && /if \(!ref \|\| !isRideDriverRef\(ref\)\) \{ return false; \}/.test(FRONT_SRC) && /T\.isRideDriverRef\(ref\)/.test(PLUGIN));
}

// Test tasks (#5197): a failing step ends its task, not the run, after its
// screenshot; the next task runs; each task gets one results line; the run
// ends failed and names the failed tasks.
{
  const g = game({ steps: [
    { do: 'wait', for: 'menu', menu: 'Nope', open: true, timeout: 100, task: 101 },
    { do: 'shot', name: 'never', task: 101 },
    { do: 'wait', for: 'time', ms: 10, task: 202 },
    { do: 'wait', for: 'time', ms: 10, task: 202 },
    { do: 'end' }
  ] });
  for (let i = 0; i < 12; i++) { g.frame(50); g.ack({ ok: true }); }
  const L = g.lines();
  const tasks = L.filter(function (l) { return l.t === 'task'; });
  const shots = L.filter(function (l) { return l.t === 'ask' && l.do === 'shot'; }).map(function (l) { return l.arg; });
  const done = L.filter(function (l) { return l.t === 'done'; })[0];
  yes('a failing step of a task takes its fail shot and fails only that task', shots.indexOf('fail-0') >= 0 && shots.indexOf('never') < 0 &&
      tasks.length === 2 && tasks[0].task === '101' && tasks[0].ok === false && /waited 100 ms for Nope/.test(tasks[0].note));
  yes('  the next task runs and passes', tasks[1].task === '202' && tasks[1].ok === true);
  yes('  and the run ends failed, naming the failed task', !!done && done.ok === false && /test task\(s\) failed: #101/.test(done.note));
}
// The cell wait: not in the Bannered Mare skips the trip's steps when the
// character is there already, and the wait for it fails naming where it is.
{
  const cell = { name: 'The Bannered Mare' };
  const g = game({ steps: [
    { do: 'wait', for: 'cell', name: 'Bannered Mare', in: false, timeout: 300, skip: 2 },
    { do: 'wait', for: 'time', ms: 99999 }, { do: 'wait', for: 'time', ms: 99999 },
    { do: 'wait', for: 'cell', name: 'Bannered Mare', timeout: 300 },
    { do: 'wait', for: 'cell', name: 'Jorrvaskr', timeout: 300, task: 9 },
    { do: 'end' }
  ] });
  g.world.cell = { getName: function () { return cell.name; } };
  for (let i = 0; i < 20; i++) { g.frame(50); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('the cell wait skips the trip when the character is in the Bannered Mare already', st.length >= 4 && st[0].ok && /so the next 2 step\(s\) are skipped/.test(st[0].note) && st[1].note === 'skipped' && st[2].note === 'skipped');
  yes('  then sees it there', st[3].ok && st[3].note === 'in The Bannered Mare');
  yes('  and a wait for another cell fails naming the one it is in', st.length >= 5 && st[4].ok === false && /the character is in The Bannered Mare/.test(st[4].note));
}
// A key with ifMenu presses only while one of those menus is open, and the
// shut wait holds until none is.
{
  const g = game({ steps: [
    { do: 'key', code: 1, ifMenu: ['InventoryMenu', 'TweenMenu'] },
    { do: 'key', code: 1, ifMenu: ['InventoryMenu', 'TweenMenu'] },
    { do: 'wait', for: 'shut', menus: ['InventoryMenu', 'TweenMenu'], timeout: 5000 },
    { do: 'end' }
  ] });
  g.frame(16);
  let st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('a key with ifMenu is not pressed while none of its menus is open', st.length >= 1 && st[0].ok && /so not pressed/.test(st[0].note) &&
      !g.lines().some(function (l) { return l.t === 'ask' && l.do === 'key'; }));
  g.menu('InventoryMenu', true);
  g.frame(16);
  const asked = g.lines().filter(function (l) { return l.t === 'ask' && l.do === 'key'; });
  yes('  and pressed while one is', asked.length === 1 && asked[0].arg === 1);
  g.ack({}); g.frame(16);
  g.frame(16); g.frame(16);
  st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and the shut wait holds while it is still open', st.length === 2);
  g.menu('InventoryMenu', false); g.frame(16);
  st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and passes once it shut', st.length >= 3 && st[2].ok);
}
// The dev release run: after the world, every step belongs to a task, so a
// failure stops only its own part (26 Nov: the inventory step ended the run
// and nothing after it ran), and each task after the first starts by
// shutting whatever a failed one left open.
{
  const dev = JSON.parse(read(path.join('tests', 'real-client', 'dev-release.json'))).steps;
  const tt = JSON.parse(read(path.join('tests', 'real-client', 'test-tasks.json'))).steps;
  const cut = dev.findIndex(function (x) { return x.do === 'shot' && x.name === 'in-world'; });
  const after = dev.slice(cut + 1, -1);
  yes('the dev release run puts every step after the world in a task', after.length > 0 && after.every(function (x) { return x.task !== undefined; }));
  function starts(list) {
    const out = [];
    for (let i = 1; i < list.length; i++) {
      if (list[i].task !== undefined && list[i].task !== list[i - 1].task) { out.push(i); }
    }
    return out;
  }
  function clean(list, i) {
    return list[i].do === 'key' && list[i].code === 1 && Array.isArray(list[i].ifMenu) && list[i].ifMenu.indexOf('InventoryMenu') >= 0 &&
      list[i + 1].for === 'shut' && JSON.stringify(list[i + 1].menus) === JSON.stringify(list[i].ifMenu) &&
      list[i + 2].do === 'page' && /thornswoodJournal/.test(list[i + 2].js);
  }
  const ds = starts(dev).slice(1), ts = starts(tt);
  yes('  and every task after its first starts by shutting what was left open', ds.length >= 3 && ds.every(function (i) { return clean(dev, i); }));
  yes('  the same in the test-task run, for every task', ts.length >= 7 && ts.every(function (i) { return clean(tt, i); }));
  const bed = dev.findIndex(function (x) { return x.do === 'page' && /\/tp bannered/.test(x.js || ''); });
  yes('  the trip to the inn is skipped when the character is in it already', bed > 0 && dev[bed - 1].for === 'cell' && dev[bed - 1].in === false && dev[bed - 1].skip === 3 &&
      dev[bed + 1].menu === 'Loading Menu' && dev[bed + 1].skip === 1 && dev[bed + 2].for === 'world' && dev[bed + 3].for === 'cell' && dev[bed + 3].in !== false);
  const jShut = dev.findIndex(function (x, i) { return i > cut && x.do === 'page' && /isOpen\(\)\?'shut'/.test(x.js || ''); });
  yes('  and Escape shutting our journal is checked, not only the game\'s', jShut > cut && dev[jShut - 1].code === 1);
}
// Mining (#4549): equip gives the pickaxe once when the pack has none, then
// equips and draws it; a held key goes as { code, hold, with }; the watches
// write what the character did, and sheathe puts the weapon away.
{
  const g = game({ steps: [
    { do: 'equip', form: '0E3C16', give: '/give pickaxe', draw: true, timeout: 5000, task: 4549 },
    { do: 'key', code: 57, task: 4549 },
    { do: 'watch', what: 'jump', ms: 1000, label: 'drawn', task: 4549 },
    { do: 'key', code: 56, hold: 2000, with: [17], task: 4549 },
    { do: 'watch', what: 'sprint', ms: 300, label: 'drawn', task: 4549 },
    { do: 'sheathe', timeout: 5000, task: 4549 },
    { do: 'end' }
  ] });
  const pick = { id: 0x0E3C16 };
  const pc = { count: 0, drawn: false, z: 0, sprint: false, equipped: null, gives: 0,
    getParentCell: function () { return g.world.cell; }, getPositionX: function () { return 0; }, getPositionY: function () { return 0; },
    getPositionZ: function () { return this.z; }, isSprinting: function () { return this.sprint; }, isWeaponDrawn: function () { return this.drawn; },
    getItemCount: function (f) { return f === pick ? this.count : 0; }, equipItem: function (f) { this.equipped = f; },
    drawWeapon: function () { this.drawn = true; }, sheatheWeapon: function () { this.drawn = false; } };
  g.world.cell = { getName: function () { return 'Iron-Breaker Mine'; } };
  g.world.pc = pc;
  g.box.skyrimPlatform.Game.getFormEx = function (id) { return id === 0x0E3C16 ? pick : null; };
  for (let i = 0; i < 5; i++) { g.frame(100); }
  const gives = g.pageRuns.filter(function (src) { return /\/give pickaxe/.test(src); });
  yes('equip says /give once while the pack has no pickaxe, and waits', gives.length === 1 && pc.equipped === null);
  pc.count = 1;
  for (let i = 0; i < 10; i++) { g.frame(100); }
  let st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  then equips and draws it', st.length >= 1 && st[0].ok && pc.equipped === pick && pc.drawn && /drawn after/.test(st[0].note) && /given by \/give pickaxe/.test(st[0].note));
  // The jump: the key, then the character rises 60 units and comes down.
  g.ack({}); g.frame(16);
  [20, 45, 60, 40, 0].forEach(function (z) { pc.z = z; g.frame(100); });
  for (let i = 0; i < 8; i++) { g.frame(100); }
  const keyAsk = g.lines().filter(function (l) { return l.t === 'ask' && l.do === 'key'; });
  // The held sprint key: asked as one object.
  for (let i = 0; i < 3; i++) { g.frame(100); }
  const held = g.lines().filter(function (l) { return l.t === 'ask' && l.do === 'key'; });
  yes('a held key is asked as { code, hold, with }', held.length === 2 && held[1].arg && held[1].arg.code === 56 && held[1].arg.hold === 2000 && JSON.stringify(held[1].arg.with) === '[17]' && keyAsk[0].arg === 57);
  pc.sprint = true;
  g.frame(100); g.frame(100);
  g.ack({}); pc.sprint = true; g.frame(100); pc.sprint = false;
  for (let i = 0; i < 6; i++) { g.frame(100); }
  const watches = g.lines().filter(function (l) { return l.t === 'watch'; });
  yes('the jump watch writes that the character jumped, and how high', watches.length >= 1 && watches[0].what === 'jump' && watches[0].did === true && watches[0].value === 60 && watches[0].drawn === true && watches[0].label === 'drawn');
  yes('  and the sprint watch that it sprinted', watches.length >= 2 && watches[1].what === 'sprint' && watches[1].did === true);
  for (let i = 0; i < 4; i++) { g.frame(100); }
  st = g.lines().filter(function (l) { return l.t === 'step'; });
  const sh = st.filter(function (l) { return l.do === 'sheathe'; })[0];
  yes('  and sheathe puts the weapon away', !!sh && sh.ok && pc.drawn === false);
}
// Unequip (#4549): the game's own unequip, so its unequip event comes, and
// the step passes once the item is no longer equipped.
{
  const g = game({ steps: [{ do: 'unequip', form: '0E3C16', timeout: 5000, task: 4549 }, { do: 'end' }] });
  const pick = { id: 0x0E3C16 };
  const pc = { on: true, calls: [],
    getParentCell: function () { return g.world.cell; }, getPositionZ: function () { return 0; }, isSprinting: function () { return false; },
    isWeaponDrawn: function () { return false; }, isEquipped: function (f) { return f === pick && this.on; },
    unequipItem: function (f, a, b) { this.calls.push([f === pick, a, b]); this.on = false; } };
  g.world.cell = { getName: function () { return 'Iron-Breaker Mine'; } };
  g.world.pc = pc;
  g.box.skyrimPlatform.Game.getFormEx = function (id) { return id === 0x0E3C16 ? pick : null; };
  for (let i = 0; i < 6; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('unequip calls the game\'s unequip once on the item, and passes once it is off',
      pc.calls.length === 1 && pc.calls[0][0] === true && st.length >= 1 && st[0].do === 'unequip' && st[0].ok && /unequipped 0E3C16/.test(st[0].note));
}
// Stacks (#7169): each named form's container entries, with every extra
// list's Count and display name, as a results line.
{
  const g = game({ steps: [{ do: 'stacks', forms: ['15493:Thornswood-Content.esp', '154e0:Thornswood-Content.esp', 'zz'], label: 'two deeds', timeout: 5000, task: 7169 }, { do: 'end' }] });
  const deed = { getFormID: function () { return 0x0A015493; } };
  const master = { getFormID: function () { return 0x0A0154E0; } };
  g.world.cell = { getName: function () { return 'Whiterun'; } };
  g.world.pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return g.world.cell; }, getPositionZ: function () { return 0; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
    getItemCount: function (f) { return f === deed ? 2 : f === master ? 2 : 0; } };
  g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) {
    if (file !== 'Thornswood-Content.esp') { return null; }
    return id === 0x15493 ? deed : id === 0x154e0 ? master : null;
  };
  let asked = -1;
  g.box.skyrimPlatform.getExtraContainerChanges = function (id) {
    asked = id;
    return [
      { baseId: 0x0A015493, count: 2, extendDataList: [[{ type: 'TextDisplayData', name: 'Deed: Breezehome' }], [{ type: 'TextDisplayData', name: 'Deed: Drunken Huntsman' }]] },
      { baseId: 0x0A0154E0, count: 2, extendDataList: [[{ type: 'Count', count: 2 }, { type: 'TextDisplayData', name: 'Master key: Breezehome' }]] },
      { baseId: 0x0F, count: 100, extendDataList: [] }
    ];
  };
  for (let i = 0; i < 6; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('stacks fails a form not named as <id>:<plugin>, naming it', st.length >= 1 && st[0].ok === false && /"zz"/.test(st[0].note));
}
{
  const g = game({ steps: [{ do: 'stacks', forms: ['15493:Thornswood-Content.esp', '154e0:Thornswood-Content.esp'], label: 'two deeds', timeout: 5000, task: 7169 }, { do: 'end' }] });
  const deed = { getFormID: function () { return 0x0A015493; } };
  const master = { getFormID: function () { return 0x0A0154E0; } };
  g.world.cell = { getName: function () { return 'Whiterun'; } };
  g.world.pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return g.world.cell; }, getPositionZ: function () { return 0; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
    getItemCount: function (f) { return f === deed ? 2 : f === master ? 2 : 0; } };
  g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) {
    if (file !== 'Thornswood-Content.esp') { return null; }
    return id === 0x15493 ? deed : id === 0x154e0 ? master : null;
  };
  let asked = -1;
  g.box.skyrimPlatform.getExtraContainerChanges = function (id) {
    asked = id;
    return [
      { baseId: 0x0A015493, count: 2, extendDataList: [[{ type: 'TextDisplayData', name: 'Deed: Breezehome' }], [{ type: 'TextDisplayData', name: 'Deed: Drunken Huntsman' }]] },
      { baseId: 0x0A0154E0, count: 2, extendDataList: [[{ type: 'Count', count: 2 }, { type: 'TextDisplayData', name: 'Master key: Breezehome' }]] },
      { baseId: 0x0F, count: 100, extendDataList: [] }
    ];
  };
  for (let i = 0; i < 6; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  const line = g.lines().filter(function (l) { return l.t === 'stacks'; })[0];
  const d = line && line.forms[0], m = line && line.forms[1];
  yes('stacks reads the player\'s own container changes and passes', asked === 0x14 && st.length >= 1 && st[0].do === 'stacks' && st[0].ok);
  yes('  two count-1 lists with their own names stay two, each with its name',
      !!d && d.held === 2 && d.entries.length === 1 && d.entries[0].lists.length === 2 &&
      d.entries[0].lists[0].name === 'Deed: Breezehome' && d.entries[0].lists[1].name === 'Deed: Drunken Huntsman' && d.entries[0].lists[0].count === null);
  yes('  and one list of Count 2 shows its count and its one name',
      !!m && m.entries[0].lists.length === 1 && m.entries[0].lists[0].count === 2 && m.entries[0].lists[0].name === 'Master key: Breezehome' && line.label === 'two deeds');
}
// Stacks with "add": the game is given the items first, with addItemEx as
// the client gives them, and the pack is read two updates later.
{
  const g = game({ steps: [{ do: 'stacks', add: [{ form: '15493:Thornswood-Content.esp', count: 1, name: 'Deed to Test A' }, { form: '15493:Thornswood-Content.esp', count: 1, name: 'Deed to Test B' }],
    forms: ['15493:Thornswood-Content.esp'], label: 'two named adds', timeout: 5000, task: 7169 }, { do: 'end' }] });
  const deed = { getFormID: function () { return 0x0A015493; } };
  const lists = [];
  const pc = { getFormID: function () { return 0x14; }, getParentCell: function () { return g.world.cell; }, getPositionZ: function () { return 0; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; }, getItemCount: function () { return lists.length; } };
  g.world.cell = { getName: function () { return 'Whiterun'; } };
  g.world.pc = pc;
  g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { return id === 0x15493 && file === 'Thornswood-Content.esp' ? deed : null; };
  const calls = [];
  let readAt = -1;
  g.box.skyrimPlatform.TESModPlatform = { addItemEx: function () { const a = Array.prototype.slice.call(arguments); calls.push(a); lists.push([{ type: 'TextDisplayData', name: a[8] }]); } };
  g.box.skyrimPlatform.getExtraContainerChanges = function () { readAt = calls.length; return [{ baseId: 0x0A015493, count: lists.length, extendDataList: lists.slice() }]; };
  for (let i = 0; i < 8; i++) { g.frame(100); }
  const line = g.lines().filter(function (l) { return l.t === 'stacks'; })[0];
  yes('stacks with add gives each item through addItemEx with its count and name, on the player',
      calls.length === 2 && calls[0][0] === pc && calls[0][1] === deed && calls[0][2] === 1 && calls[0][8] === 'Deed to Test A' && calls[1][8] === 'Deed to Test B');
  yes('  and reads the pack after the adds, writing both names',
      readAt === 2 && !!line && line.forms[0].entries[0].lists.length === 2 && line.forms[0].entries[0].lists[1].name === 'Deed to Test B' && line.added.length === 2);
}
// The world wait ends only once the Fader Menu has closed as well: the
// shots between the loading screen closing and the fade ending were black.
{
  yes('the world is the world only once the Fader Menu has closed too',
      /inWorld = !!cell && !openMenus\['Loading Menu'\] && !openMenus\['Main Menu'\] && !openMenus\['Fader Menu'\];/.test(PLUGIN));
  yes('the world and cell waits take the world only from an update after the last loading, main or Fader menu event, with none of them open',
      /if \(WORLD_MENUS\.indexOf\(name\) >= 0\) \{ worldMenuAt = menuOpenedAt\[name\]; \}/.test(PLUGIN) &&
      /if \(WORLD_MENUS\.indexOf\(name\) >= 0\) \{ worldMenuAt = menuClosedAt\[name\]; \}/.test(PLUGIN) &&
      /inWorldAt = lastUpdateAt;/.test(PLUGIN) &&
      /return inWorld && inWorldAt > worldMenuAt && !WORLD_MENUS\.some/.test(PLUGIN) &&
      /if \(worldNow\(\)\) \{ pass\(\); return; \}/.test(PLUGIN) && /if \(worldNow\(\) && here === want\)/.test(PLUGIN));
  yes('a face step that fails says where the reference is, how far off, and where the character stood for each side',
      /' units off, was under the crosshair from none of its sides: '/.test(PLUGIN) && /', stood at ' \+ Math\.round\(p\.getPositionX\(\)\)/.test(PLUGIN));
}
// A crop plot (#7472): the nearest reference of any base the step names,
// within 4000 units, then a press on it watched: whether the game sent the
// activation for that plot, whether it holds the plot picked, what is under
// the crosshair and the pack's count of the produce.
{
  const steps = [
    { do: 'face', what: 'crop', forms: ['bcf48:Skyrim.esm', '2493e:JKs Skyrim.esp'] },
    { do: 'key', code: 18 },
    { do: 'watch', what: 'activate', ms: 1000, form: '64b3f:Skyrim.esm', label: 'bring-in' },
    { do: 'key', code: 18 },
    { do: 'watch', what: 'activate', ms: 1000, form: '64b3f:Skyrim.esm', label: 'sow' },
    { do: 'end' }];
  const g = game({ steps: steps });
  function crop(id, y, name) {
    let picked = false;
    return { getFormID: function () { return id; }, getBaseObject: function () { return { getName: function () { return name; } }; },
      getPositionX: function () { return 0; }, getPositionY: function () { return y; }, getPositionZ: function () { return 0; },
      getAngleZ: function () { return 0; }, getWidth: function () { return 60; }, getLength: function () { return 60; }, getHeight: function () { return 40; },
      isHarvested: function () { return picked; }, pick: function () { picked = true; } };
  }
  const near = crop(0xbcf48 + 0x100, 300, 'Cabbage'), far = crop(0x2493e + 0x100, 2000, 'Leek');
  const asked = [];
  g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { asked.push([id, file]); return { getFormID: function () { return id; } }; };
  // Skyrim Platform has findClosestReferenceOfType at a point, not Papyrus's
  // FromRef wrapper (#7090), so the stand-in offers only that.
  g.box.skyrimPlatform.Game.findClosestReferenceOfType = function (base, x, y, z, r) {
    asked.push(['near', base.getFormID(), r]);
    return base.getFormID() === 0xbcf48 ? near : base.getFormID() === 0x2493e ? far : null;
  };
  g.box.skyrimPlatform.Game.getFormEx = function (id) { return id === near.getFormID() ? near : null; };
  g.box.skyrimPlatform.ObjectReference = { from: function (f) { return f; } };
  const cell = { getNumRefs: function () { return 0; }, getNthRef: function () { return null; } };
  const at = { x: 0, y: 0 };
  let held = 0, lookAway = false;
  g.world.cell = cell;
  Object.defineProperty(g.world, 'crosshair', { get: function () { return !lookAway && Math.hypot(at.x, at.y - 300) < 200 ? near : null; } });
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; }, getPositionZ: function () { return 0; },
    setPosition: function (x, y) { at.x = x; at.y = y; }, setAngle: function () {}, isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; },
    getItemCount: function (f) { return f && f.getFormID() === 0x64b3f ? held : -1; } };
  function steps_() { return g.lines().filter(function (l) { return l.t === 'step'; }); }
  for (let i = 0; i < 40 && steps_().length < 1; i++) { g.frame(100); }
  const st = steps_();
  yes('face crop takes the nearest of the named bases within 4000 units and stands before it',
      st.length === 1 && st[0].ok === true && /before crop .*Cabbage/.test(st[0].note) &&
      asked.some(function (a) { return a[0] === 'near' && a[1] === 0x2493e && a[2] === 4000; }));
  // The first E: the game sends the press, the server hands the cabbage over
  // and the plot is shown picked.
  for (let i = 0; i < 5 && steps_().length < 2; i++) { g.frame(50); g.ack({ ok: true }); }
  g.fire('activate', { target: near, caster: { getFormID: function () { return 0x14; } } });
  held = 1; near.pick();
  for (let i = 0; i < 40 && steps_().length < 3; i++) { g.frame(100); }
  // The second E: nothing is sent and nothing is under the crosshair.
  lookAway = true;
  for (let i = 0; i < 5 && steps_().length < 4; i++) { g.frame(50); g.ack({ ok: true }); }
  for (let i = 0; i < 40 && steps_().length < 5; i++) { g.frame(100); }
  const w = g.lines().filter(function (l) { return l.t === 'watch'; });
  yes('a press watch on a crop says the game sent the press, the plot is now held picked, and the produce reached the pack',
      w.length >= 1 && w[0].what === 'activate' && w[0].did === true && w[0].value === 1 && w[0].harvested === true &&
      w[0].onCrop === true && w[0].count === 1 && w[0].label === 'bring-in' && w[0].crop === near.getFormID().toString(16));
  yes('  and the second watch counts only its own press: none sent, nothing under the crosshair',
      w.length >= 2 && w[1].did === false && w[1].value === 0 && w[1].crosshair === '' && w[1].onCrop === false && w[1].harvested === true);
  yes('  both watches pass, so the run goes on to the next crop',
      steps_().length >= 5 && steps_().every(function (s) { return s.ok === true; }));
}
{
  const g = game({ steps: [{ do: 'watch', what: 'activate', ms: 100 }, { do: 'end' }] });
  const cell = { getNumRefs: function () { return 0; }, getNthRef: function () { return null; } };
  g.world.cell = cell;
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; },
    isSprinting: function () { return false; }, isWeaponDrawn: function () { return false; }, getItemCount: function () { return 0; } };
  g.box.skyrimPlatform.ObjectReference = { from: function () { return null; } };
  g.box.skyrimPlatform.Game.getFormEx = function () { return null; };
  for (let i = 0; i < 10; i++) { g.frame(50); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  a press watch with no crop faced fails, saying so', st.length && st[0].ok === false && /no face step stood before a crop/.test(st[0].note));
}
// A notice board is the server's reference, looked for around the
// character (it may stand in the cell beside), not among the cell's own.
{
  const g = game({ steps: [{ do: 'face', what: 'board' }, { do: 'end' }] });
  const board = { getFormID: function () { return 0xff000123; }, getBaseObject: function () { return { getName: function () { return 'Notice Board'; } }; },
    getPositionX: function () { return 0; }, getPositionY: function () { return 400; }, getPositionZ: function () { return 0; },
    getAngleZ: function () { return 180; }, getWidth: function () { return 120; }, getLength: function () { return 20; }, getHeight: function () { return 150; } };
  const asked = [];
  g.box.skyrimPlatform.Game.getFormFromFile = function (id, file) { asked.push([id, file]); return { getFormID: function () { return 0x0600593b; } }; };
  g.box.skyrimPlatform.Game.findClosestReferenceOfType = function (base, x, y, z, r) { asked.push([base.getFormID(), r]); return board; };
  const cell = { getNumRefs: function () { return 0; }, getNthRef: function () { return null; } };
  const at = { x: 0, y: 0 };
  g.world.cell = cell;
  Object.defineProperty(g.world, 'crosshair', { get: function () { return at.y > 400 ? board : null; } });
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return at.x; }, getPositionY: function () { return at.y; }, getPositionZ: function () { return 0; },
    setPosition: function (x, y) { at.x = x; at.y = y; }, setAngle: function () {} };
  for (let i = 0; i < 40; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('face board looks for the content plugin\'s board within 4000 units of the character and stands before it',
      asked.length === 2 && asked[0][0] === 0x593b && asked[0][1] === 'Thornswood-Content.esp' && asked[1][1] === 4000 &&
      st.length && st[0].ok === true && /before board .*Notice Board/.test(st[0].note));
}
{
  const g = game({ steps: [{ do: 'face', what: 'board' }, { do: 'end' }] });
  g.box.skyrimPlatform.Game.getFormFromFile = function () { return { getFormID: function () { return 0x0600593b; } }; };
  g.box.skyrimPlatform.Game.findClosestReferenceOfType = function () { return null; };
  const cell = { getNumRefs: function () { return 0; }, getNthRef: function () { return null; } };
  g.world.cell = cell;
  g.world.pc = { getParentCell: function () { return cell; }, getPositionX: function () { return 0; }, getPositionY: function () { return 0; }, getPositionZ: function () { return 0; } };
  for (let i = 0; i < 4; i++) { g.frame(16); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and fails, saying so, with no board within 4000 units', st.length && st[0].ok === false && /no board .*within 4000 units/.test(st[0].note));
}
{
  yes('face forge takes furniture named for a forge', /forge: \{ types: \[40\], is: function \(r\) \{ const b = r\.getBaseObject\(\); return !!b && \/forge\/i\.test/.test(PLUGIN));
}
// The wipe news pictures: the Scan picture before Play, then a door, a
// forge's recipes and a notice board's panel.
{
  const RUNNER = read(path.join('scripts', 'dev', 'Run-RealClient.ps1'));
  yes('a steps file with scanShot has the runner press Diagnostics and Scan before Play, and shoot after the launcher\'s "Scan finished." line',
      /\$scanShot = \(\$stepsJson\.PSObject\.Properties\.Name -contains 'scanShot'\)/.test(RUNNER) &&
      /Invoke-LauncherButton \$win 'NavDiag'/.test(RUNNER) && /Invoke-LauncherButton \$win 'BtnScan'/.test(RUNNER) &&
      /Scan finished\\\./.test(RUNNER) && /'launcher-scan\.png'/.test(RUNNER) && /Invoke-LauncherButton \$win 'NavPlay'/.test(RUNNER) &&
      /if \(\$why\) \{ Say "No Scan picture: \$why" \}/.test(RUNNER));
  const news = JSON.parse(read(path.join('tests', 'real-client', 'news-pictures.json')));
  const faced = news.steps.filter(function (x) { return x.do === 'face'; }).map(function (x) { return x.what; });
  const shots = news.steps.filter(function (x) { return x.do === 'shot'; }).map(function (x) { return x.name; });
  yes('news-pictures.json asks for the Scan picture and faces a door, a forge and a board, shooting each',
      news.scanShot === true && faced.indexOf('forge') >= 0 && faced.indexOf('board') >= 0 &&
      ['news-door-prompt', 'news-forge-menu', 'news-forge-recipe-1', 'news-board-panel'].every(function (n) { return shots.indexOf(n) >= 0; }));
  // The way out of Warmaiden's is taken only when /tp put the character
  // inside: a wait for being in the shop, whose running out passes the way
  // out over. On 29 Nov an "in": false there took the character in from the
  // street, where no forge stands.
  const wm = news.steps.findIndex(function (x) { return x.do === 'wait' && x.for === 'cell' && x.name === 'Warmaiden'; });
  yes('the way out of Warmaiden\'s is taken only when the character is inside the shop',
      wm > 0 && news.steps[wm].in !== false && news.steps[wm].skip === 4 &&
      news.steps[wm + 1].do === 'face' && news.steps[wm + 1].what === 'door' && news.steps[wm + 5].do === 'face' && news.steps[wm + 5].what === 'forge');
}
// A door is stood before within reach of its own spot, not 45 units clear
// of its bounds: a mine's door with its rock frame put all four spots in the
// cliff (#4549, 29 Nov).
{
  yes('a door is faced from 90 units off its own spot, not off its bounds',
      /door: \{[^\n]*reach: 45 \}/.test(PLUGIN) && /const halfW = kind\.reach \|\| /.test(PLUGIN) && /halfL = kind\.reach \|\| /.test(PLUGIN));
  yes('  and where the character stands is tried too when it is within reach',
      /\.concat\(kind\.reach && Math\.hypot\(bx - px, by - py\) <= 2 \* \(kind\.reach \+ 45\) \? \[\{ side: 'where it stood', x: px, y: py \}\] : \[\]\)\.sort\(/.test(PLUGIN));
}
// A seat named by its placed reference is that one, whatever its name: the
// Windhelm throne is no chair, bench or stool (#7468).
{
  yes('a seat face step with a ref stands before that reference and looks at no other seat',
      /if \(what === 'seat' && faceRef\) \{/.test(PLUGIN) && /'seat ' \+ faceRef \+ ' is not loaded in the character\\'s cell'/.test(PLUGIN) &&
      /\(what === 'seat' && faceRef \? \[\] : kind\.types \|\| \[\]\)\.forEach/.test(PLUGIN));
  const throne = JSON.parse(read(path.join('tests', 'real-client', 'throne-camera.json')));
  const ts = throne.steps;
  const at = ts.findIndex(function (x) { return x.do === 'face' && x.what === 'seat' && x.ref === '94124:Skyrim.esm'; });
  const traced = ts.filter(function (x) { return x.cameraTrace === true; });
  const turnBefore = { 'throne-seated': 'throne-after-turn', 'throne-stood': 'stood-after-turn', 'chair-seated': 'chair-after-turn' };
  const turns = ts.filter(function (x) { return x.do === 'turn'; });
  yes('the throne, standing and ordinary chair each have the same mouse turn between two local screenshots',
      turns.length === Object.keys(turnBefore).length && Object.keys(turnBefore).every(function (name) {
        const shot = ts.findIndex(function (x) { return x.do === 'shot' && x.name === name; });
        return shot >= 0 && ts[shot + 1].do === 'turn' && ts[shot + 1].delta === 96 && ts[shot + 1].cameraTrace === true &&
          ts[shot + 2].do === 'shot' && ts[shot + 2].name === turnBefore[name];
      }));
  yes('the throne test also checks the separate POV key on both seats',
      at > 0 && ts[at + 2].do === 'key' && ts[at + 2].code === 18 && ts[at + 3].for === 'furniture' && ts[at + 3].enter === true &&
      traced.length === 7 && ts.filter(function (x) { return x.do === 'key' && x.code === 33; }).length === 2 &&
      ts.filter(function (x) { return x.for === 'furniture' && x.enter === false; }).length === 2 &&
      ts.some(function (x, i) { return i > at && x.do === 'face' && x.what === 'seat' && !x.ref; }) && ts[ts.length - 1].do === 'end');
}
// Farming needs a crop the step before did not empty: a face
// step with "other" passes over every reference a face step stood before.
{
  yes('face with other passes over the references earlier face steps stood before, and records each it stands before',
      /if \(faceOther && facedIds\.indexOf\(ref\.getFormID\(\) >>> 0\) >= 0\) \{ continue; \}/.test(PLUGIN) &&
      /facedIds\.push\(best\.getFormID\(\) >>> 0\);/.test(PLUGIN) && /faceOther = s\.other === true;/.test(PLUGIN));
}
{
  const g = game({ steps: [{ do: 'equip', form: '0E3C16', draw: true, timeout: 500, task: 1 }, { do: 'end' }] });
  g.world.cell = {};
  g.world.pc = { getParentCell: function () { return g.world.cell; }, getPositionZ: function () { return 0; }, isSprinting: function () { return false; },
    isWeaponDrawn: function () { return false; }, getItemCount: function () { return 0; } };
  g.box.skyrimPlatform.Game.getFormEx = function () { return { id: 1 }; };
  for (let i = 0; i < 10; i++) { g.frame(100); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('equip with nothing to give fails, naming what is not in the pack', st.length && st[0].ok === false && /no 0E3C16 in the pack/.test(st[0].note));
}
// The mining task in the list: a Miner at the Iron-Breaker Mine, the
// pickaxe drawn before the first press, jump and sprint after each spell,
// and the second spell from sheathed.
{
  const tt = JSON.parse(read(path.join('tests', 'real-client', 'test-tasks.json'))).steps;
  const m = tt.filter(function (x) { return x.task === 4549; });
  const iEquip = m.findIndex(function (x) { return x.do === 'equip'; });
  const iSheathe = m.findIndex(function (x) { return x.do === 'sheathe'; });
  const presses = m.map(function (x, i) { return x.do === 'key' && x.code === 18 ? i : -1; }).filter(function (i) { return i >= 0; });
  const watches = m.filter(function (x) { return x.do === 'watch'; });
  yes('the mining task makes the character a Miner and goes to the Iron-Breaker Mine', m.some(function (x) { return x.do === 'page' && /\/setclass miner/.test(x.js) && /\/tp Iron-Breaker Mine/.test(x.js); }));
  yes('  draws the pickaxe before the first press on the seam, and sheathes before the second spell',
      iEquip > 0 && m[iEquip].draw === true && m[iEquip].form === '0E3C16' && m[iEquip].give === '/give pickaxe' &&
      presses.filter(function (i) { return i > iEquip && i < iSheathe; }).length === 2 && presses.filter(function (i) { return i > iSheathe; }).length === 2);
  yes('  and watches a jump and a sprint after each spell', watches.length === 4 && watches.filter(function (x) { return x.what === 'jump'; }).length === 2 &&
      m.filter(function (x) { return x.do === 'key' && x.code === 56 && x.hold >= 1000 && JSON.stringify(x.with) === '[17]'; }).length === 2);
  const pg = read(path.join('game', 'gamemode', 'staff-progression.ts'));
  const tp = read(path.join('game', 'gamemode', 'teleport.ts'));
  yes('  with lines the server takes: /setclass for oneself, /give by name', /word: '\/setclass', role: 'playtester'/.test(pg) && /word === '\/give' \|\| word === '\/spawn'/.test(tp));
}
// The test-task list starts as the dev-release run does, up to the world,
// and every step after that belongs to a test task.
{
  const dev = JSON.parse(read(path.join('tests', 'real-client', 'dev-release.json'))).steps;
  const tt = JSON.parse(read(path.join('tests', 'real-client', 'test-tasks.json'))).steps;
  const cut = dev.findIndex(function (x) { return x.do === 'shot' && x.name === 'in-world'; });
  yes('test-tasks.json joins the world with dev-release.json\'s own steps', cut > 0 && JSON.stringify(tt.slice(0, cut + 1)) === JSON.stringify(dev.slice(0, cut + 1)));
  const firstTidy = tt.findIndex(function (x) { return x.tidy === true; });
  const tasksEnd = firstTidy > 0 ? firstTidy : tt.length - 1;
  yes('  and every step after that carries its test task, but the tidy steps and the end', tt.slice(cut + 1, tasksEnd).every(function (x) { return x.task !== undefined; }) &&
      tt.slice(tasksEnd, -1).every(function (x) { return x.tidy === true && x.task === undefined; }) && tt[tt.length - 1].do === 'end');
  // The journal tasks (2135, 5429, 2563) and the tidying press what the real
  // Journal page draws, with the server's part played here.
  const front = read(path.join('game', 'plugins', 'thornswood-front.js'));
  {
    const kept = { journals: [], shared: [], friends: [], limits: { journals: 12, pages: 60, chars: 4000 }, journalSave: null };
    const p = require('./fixtures/journal-editor')({ view: function () { return JSON.parse(JSON.stringify(kept)); } });
    let clock = Date.now(), heard = 0, made = 0, later = [];
    p.doc.execCommand = function (what, ui, words) {
      if (what === 'insertText') { p.type(p.title(), words); }
      return true;
    };
    p.doc.createRange = function () { return { selectNodeContents: function () { } }; };
    const env = { window: p.win, document: p.doc, getSelection: function () { return { removeAllRanges: function () { }, addRange: function () { } }; },
      Event: function (type) { this.type = type; }, Date: { now: function () { return clock; } }, setTimeout: function (run) { later.push(run); } };
    const serve = function () {
      const said = p.sent.slice(heard); heard = p.sent.length;
      said.forEach(function (l) {
        let m;
        if (l === '/journal new Journal') { kept.journals.push({ id: 'j' + (++made), title: 'Journal', pages: [{ id: 'q' + made, title: 'Page 1', text: '' }] }); }
        else if ((m = /^\/journal drop (\S+)/.exec(l))) { kept.journals = kept.journals.filter(function (b) { return b.id !== m[1]; }); }
        else if (l.indexOf('/journal-write-v1 ') === 0) {
          const a = JSON.parse(l.slice(18)), b = kept.journals.filter(function (x) { return x.id === a[0]; })[0];
          let g = b.pages.filter(function (x) { return x.id === a[1]; })[0];
          if (!g) { g = { id: 'n' + (++made) }; b.pages.push(g); }
          g.title = a[2]; g.text = a[3];
          kept.journalSave = { journalId: a[0], pageId: a[1], title: a[2], text: a[3], status: 'saved' };
        } else { return; }
        p.feed();
      });
    };
    let bad = '';
    tt.forEach(function (x, i) {
      if (bad || [2135, 5429, 2563].indexOf(x.task) < 0 && !x.tidy) { return; }
      if (x.do === 'key' && x.code === 1 && !x.ifMenu) { p.menu.close(''); return; }
      if (x.do !== 'page') { return; }
      let v = '';
      for (let n = 0; n < 40 && !v; n++) { v = vm.runInNewContext(x.js, env); clock += 500; p.at(clock); serve(); later.splice(0).forEach(function (run) { run(); }); serve(); }
      if (!v || String(v)[0] === '!') { bad = 'step ' + i + ', ' + (x.why || 'no words') + ': ' + (v || 'never came'); }
    });
    yes('  its journal steps write, save, read back and tidy on the real Journal page' + (bad ? ' (' + bad + ')' : ''), !bad && kept.journals.length === 0);
  }
  const opens = function (x) { return x.do === 'page' && /thornswoodMenu;return M&&M\.openTab\('journal'\)/.test(x.js); };
  yes('  they open the menu on the journal and shut it with Escape, for no key is the journal\'s until somebody picks one',
      [2135, 5429, 2563].every(function (n) { return tt.some(function (x) { return x.task === n && opens(x); }); }) &&
      tt.concat(dev).filter(function (x) { return [2135, 5429, 2563, 1016].indexOf(x.task) >= 0 && x.do === 'key'; }).every(function (x) { return x.code === 1; }) &&
      !/JournalKey/.test(front) && /openTab: function \(key\)/.test(read(path.join('game', 'ui', 'thornswood-menu.js'))));
  yes('  every page step\'s script parses', tt.every(function (x) { if (x.do !== 'page') { return true; } try { new Function('return ' + x.js); return true; } catch (e) { return false; } }));
  const tp = read(path.join('game', 'gamemode', 'teleport.ts'));
  yes('  its dice check reads the lines the server writes', /rline = ' rolls ' \+ rsides \+ ': ' \+ total/.test(tp) && /rline = ' rolls ' \+ rcount \+ 'x' \+ rsides \+ ': ' \+ rolls\.join\(' \+ '\) \+ ' = ' \+ total/.test(tp) && /'The number is the sides: /.test(tp));
}
// The world-runs wait: passes while updates keep coming, fails on a pause.
{
  const g = game({ steps: [{ do: 'wait', for: 'running', ms: 300, task: 7 }, { do: 'end' }] });
  for (let i = 0; i < 10; i++) { g.frame(50); }
  const ran = g.lines().filter(function (l) { return l.t === 'task'; });
  yes('the world-runs wait passes while updates keep coming', ran.length === 1 && ran[0].task === '7' && ran[0].ok === true);
}
{
  const g = game({ steps: [{ do: 'wait', for: 'running', ms: 5000, task: 8 }, { do: 'end' }] });
  g.frame(16);
  // Ticks for 1.6 s with no update between them.
  for (let i = 0; i < 4; i++) { g.tickOnly(400); }
  const st = g.lines().filter(function (l) { return l.t === 'step'; });
  yes('  and fails when the game stops sending updates (a paused world)', st.length && st[0].ok === false && /sent no update for \d+ ms/.test(st[0].note));
}

// The inventory is closed with a second I, the way Patrick wants it to
// close (26 Nov): the run checks that it does, rather than going round it
// with Tab or Escape.
{
  let list = [];
  try { list = JSON.parse(read(path.join('tests', 'real-client', 'dev-release.json')) || '{}').steps || []; } catch (e) { list = []; }
  const shut = list.findIndex(function (x) { return x.do === 'wait' && x.menu === 'InventoryMenu' && x.open === false; });
  yes('the key before the inventory close wait is a second I (23)', shut > 0 && list[shut - 1].do === 'key' && list[shut - 1].code === 23);
}

// The game's own logs are kept with the run, since the next game start
// writes over them (26 Nov: #6619's "Owner outfit" lines were gone).
{
  const RUN = read(path.join('scripts', 'dev', 'Run-RealClient.ps1')) || '';
  yes('the run keeps the SKSE logs its game wrote, under game\\',
      /\$runStarted = Get-Date/.test(RUN) && /'Profile\\MyGames\\SKSE'/.test(RUN) &&
      /Filter '\*\.log' -File \| Where-Object \{ \$_\.LastWriteTime -ge \$runStarted \}/.test(RUN) &&
      /Join-Path \$Out 'game'/.test(RUN));
  yes('  read while the game may still hold them, as launcher.log is', /\[IO\.File\]::Open\(\$f\.FullName, 'Open', 'Read', 'ReadWrite'\)/.test(RUN));
  yes('  and kept before the summary is written, so they go up with the run', RUN.indexOf("Join-Path $Out 'game'") > 0 && RUN.indexOf("Join-Path $Out 'game'") < RUN.indexOf("Compress-Archive"));
}

// The watcher starts a run only when somebody asked for one (22 Dec): the
// game starts on One only after Patrick's tick for that run (his answer A on
// q-one-standing-rule, 21 Dec), and the look after each Dev release used to
// start one by itself. Never over somebody's game, on a locked PC, or while
// its own run is going.
{
  const cp = require('child_process');
  const WATCH = read(path.join('scripts', 'dev', 'Watch-RealClient.ps1')) || '';
  yes('the watcher is there and names its rule', /function Get-WatchVerdict/.test(WATCH));
  yes('it makes the run from the Deployment\'s own commit, in a worktree that goes afterwards',
      /worktree add -q --detach \$tree \$dep\.sha/.test(WATCH) && /finally \{\s*git -C \$repoRoot worktree remove --force \$tree/.test(WATCH));
  const stopAt = WATCH.indexOf('if (-not $asked) { return }');
  yes('a look nobody asked for stops before it reads GitHub, writes a line or starts anything',
      stopAt > 0 && stopAt > WATCH.indexOf('} elseif (Test-Path -LiteralPath $nowFile) {') &&
      stopAt < WATCH.indexOf('gh api "repos/$Repo/deployments') && stopAt < WATCH.indexOf('    Note ("') &&
      stopAt < WATCH.indexOf("Run-RealClient.ps1'), '-Publish'"));
  yes('  and nothing is left of the run it used to start by itself after a dev release: no idle wait, no list of Deployments it ran',
      !/IdleMinutes|LastInputInfo|watch-started|startedFile/.test(WATCH));
  yes('the task runs the watcher from its own worktree, moved to origin/main before every run',
      /\$watcher = Join-Path \$repoRoot 'worktrees\\real-client-watcher'/.test(WATCH) &&
      /git -C \$watcher checkout -q --detach origin\/main \} else \{ git -C \$repoRoot worktree add -q --detach \$watcher origin\/main \}/.test(WATCH) &&
      /-File "' \+ \(Join-Path \$watcher 'scripts\\dev\\Watch-RealClient\.ps1'\)/.test(WATCH));
  yes('its worktrees and temp hang off the clone, found through git\'s shared directory',
      /rev-parse --git-common-dir/.test(WATCH) && /\$repoRoot = Split-Path -Parent/.test(WATCH));
  yes('-Now is the request', /\[switch\]\$Now/.test(WATCH) && /\$asked = \[pscustomobject\]@\{ steps = \$Steps/.test(WATCH));
  yes('the run goes on the Deployment it was started for, not the newest when it ends',
      /'-Deployment', \[string\]\$dep\.id/.test(WATCH) && /\[string\]\$Deployment = ''/.test(RUNNER) &&
      /\$dep = Get-RealClientDeployment \$Repo \$Deployment\n/.test(RUNNER) && RUNNER.split('$dep = ').length === 2 &&
      /"deployments\/\$Id"/.test(read(path.join('scripts', 'dev', 'RealClientInstall.ps1'))));
  yes('the Dev install asked for goes with the request to the task\'s run, and on to the runner',
      /\$asked = \[pscustomobject\]@\{ [^}\n]*root = \$Root;/.test(WATCH) && /if \(\$asked\.root\) \{ \$Root = \[string\]\$asked\.root \}/.test(WATCH) &&
      /if \(\$Root\) \{ \$runArgs \+= @\('-Root', \$Root\) \}/.test(WATCH));
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  if (ver.status === 0) {
    const file = path.join(REPO_DIR, 'scripts', 'dev', 'Watch-RealClient.ps1').replace(/'/g, "''");
    const script = "$ErrorActionPreference = 'Stop'\n. '" + file + "'\n" +
      "$d = [pscustomobject]@{ id = '7'; state = 'success' }\n" +
      "function V($dep, $open, $locked, $going) { Get-WatchVerdict $dep $open $locked $going }\n" +
      "'A ' + (V $d $false $false $false)\n" +
      "'D ' + (V $d $true $false $false)\n" +
      "'E ' + (V $d $false $true $false)\n" +
      "'G ' + (V $d $false $false $true)\n" +
      "'H ' + (V ([pscustomobject]@{ id = '8'; state = 'in_progress' }) $false $false $false)\n" +
      "'I ' + (V $null $false $false $false)\n" +
      "'J ' + (V ([pscustomobject]@{ id = '9'; state = $null }) $false $false $false)\n";
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout || '') + (r.stderr || '');
    const said = function (k) { const m = new RegExp('^' + k + ' (.*)$', 'm').exec(out); return m ? m[1].trim() : ''; };
    yes('asked for, a successful Deployment, nothing open, unlocked: it runs', said('A') === 'run');
    yes('not over an open launcher or game', /launcher or the game is open/.test(said('D')));
    yes('not on the lock screen', /lock screen/.test(said('E')));
    yes('not while its own run is going', /still going/.test(said('G')));
    yes('not before the Deployment has succeeded', /in_progress, not success/.test(said('H')));
    yes('and not with no Deployment', said('I') === 'no Dev Deployment');
    yes('a Deployment with no status yet is said so, not with a blank', said('J') === 'the newest Dev Deployment has no status yet');
    if (said('A') !== 'run') { console.log(out.split('\n').slice(0, 12).map(function (l) { return '      ' + l; }).join('\n')); }
  }
}

// A seat acceptance run observes the actual furniture event and native state.
// It neither calls Activate directly nor repairs the animation or position.
{
  function seating(options) {
    options = options || {};
    const steps = [
      { do: 'face', what: 'seat' },
      { do: 'wait', for: 'crosshair', what: 'seat', timeout: 2000 },
      { do: 'key', code: 18 },
      { do: 'wait', for: 'furniture', enter: true, timeout: 3000 },
      { do: 'wait', for: 'seated', ms: options.duration === undefined ? 60000 : options.duration },
      { do: 'key', code: 17 },
      { do: 'wait', for: 'furniture', enter: false, timeout: 3000 },
      { do: 'end' }
    ];
    const g = game({ steps: steps });
    let sit = 0, nativeRef = null;
    const calledTypes = [];
    function seat(id, x, name, workbench, occupied, bed) {
      return { bed: !!bed, workbench: workbench || 0,
        getFormID: () => id, getBaseObject: () => ({ getFormID: () => id + 0x1000,
          getType: () => 40, getName: () => name }),
        getPositionX: () => x, getPositionY: () => 0, getPositionZ: () => 0,
        getAngleZ: () => 0, getWidth: () => 80, getLength: () => 80, getHeight: () => 70,
        isFurnitureInUse: () => !!occupied };
    }
    const target = seat(0x303, 300, 'Bench', 0, options.occupied || options.allOccupied);
    const farSeat = seat(0x304, 500, 'Chair', 0, options.allOccupied);
    const refs = options.missing ? [] : [seat(0x301, 10, 'Bed', 0, false, true),
      seat(0x302, 50, 'Crafting Bench', 1), target, farSeat];
    const cell = { getNumRefs: type => { calledTypes.push(type); return refs.length; }, getNthRef: i => refs[i] };
    g.world.cell = cell;
    g.world.pc = { getFormID: () => 0x14, getParentCell: () => g.world.cell,
      getPositionX: () => 0, getPositionY: () => 0, getPositionZ: () => 0,
      setPosition: () => {}, setAngle: () => {}, getSitState: () => sit,
      getFurnitureReference: () => nativeRef };
    g.box.Thornswood.isBedRef = r => !!(r && r.bed);
    g.box.skyrimPlatform.getWorkbenchType = id => {
      const r = refs.find(x => x.getBaseObject().getFormID() === id); return r ? r.workbench : 0;
    };
    g.box.skyrimPlatform.Game.forceFirstPerson = () => {};
    g.world.crosshair = options.occupied ? farSeat : target;
    function advance(n, ms) { for (let i = 0; i < n; i++) { g.frame(ms || 100); g.ack(); } }
    function enter(actor, ref) {
      sit = 3; nativeRef = ref === undefined ? target : ref;
      g.fire('furnitureEnter', { actor: { getFormID: () => actor || 0x14 }, target: nativeRef });
    }
    function exit() {
      sit = 0; nativeRef = null;
      g.fire('furnitureExit', { actor: { getFormID: () => 0x14 }, target: target });
    }
    return { g, target, advance, enter, exit, calledTypes,
      state: value => { sit = value; }, nativeRef: value => { nativeRef = value; },
      steps: () => g.lines().filter(l => l.t === 'step'),
      presses: () => g.lines().filter(l => l.t === 'ask' && l.do === 'key') };
  }
  const normal = seating(); normal.advance(12);
  yes('seat fixture faces the closest valid non-bed, noncraft chair or bench in this room',
    normal.steps()[0]?.ok && /before seat 303/.test(normal.steps()[0].note) &&
    normal.calledTypes.every(x => x === 40));
  yes('one normal E press is requested, with no direct Activate call',
    normal.presses().filter(x => x.arg === 18).length === 1);
  normal.enter(); normal.advance(2);
  yes('a fresh own enter and native seated state pass the entry wait', normal.steps()[3]?.ok === true);
  normal.advance(59, 1000);
  yes('the seat hold cannot pass before its full minute', !normal.steps()[4]);
  normal.advance(2, 1000);
  yes('the uninterrupted native seated minute passes', normal.steps()[4]?.ok === true);
  const holdReceipt = normal.g.lines().filter(l => l.t === 'seated-observation');
  yes('a successful hold emits one bounded native sampling receipt', holdReceipt.length === 1 &&
    holdReceipt[0].ref === '303' && holdReceipt[0].ms >= 60000 && holdReceipt[0].samples >= 60 && holdReceipt[0].maxGap <= 1000);
  normal.advance(3); normal.exit(); normal.advance(3);
  yes('only the intentional movement follows the hold and its own Exit ends the wait',
    normal.presses().filter(x => x.arg === 17).length === 1 && normal.steps()[6]?.ok === true);

  const staleExit = seating(); staleExit.advance(12); staleExit.enter(); staleExit.advance(3); staleExit.advance(61, 1000); staleExit.advance(3);
  staleExit.exit(); staleExit.nativeRef(staleExit.target); staleExit.advance(35);
  yes('an Exit event with a stale native furniture ref cannot pass standing verification', staleExit.steps()[6]?.ok === false);
  const missingEvent = seating(); missingEvent.advance(12); missingEvent.state(3); missingEvent.advance(35);
  yes('native seated state without furnitureEnter cannot pass acceptance', missingEvent.steps()[3]?.ok === false);
  const otherActor = seating(); otherActor.advance(12); otherActor.enter(0x99); otherActor.advance(35);
  yes('another actor entering does not count as the runner entering', otherActor.steps()[3]?.ok === false);
  const wrongTarget = seating(); wrongTarget.advance(12);
  wrongTarget.enter(0x14, { getFormID: () => 0x304, getBaseObject: () => ({ getName: () => 'Bench' }) }); wrongTarget.advance(35);
  yes('an enter for another same-named seat does not verify the target', wrongTarget.steps()[3]?.ok === false && /fresh own furnitureEnter/.test(wrongTarget.steps()[3].note));
  const premature = seating(); premature.advance(12); premature.enter(); premature.advance(3); premature.exit(); premature.advance(3);
  yes('a premature Exit fails the hold', premature.steps()[4]?.ok === false);
  const silent = seating(); silent.advance(12); silent.enter(); silent.advance(3); silent.state(0); silent.advance(3);
  yes('native unseating without Exit also fails the hold', silent.steps()[4]?.ok === false);
  const reentry = seating(); reentry.advance(12); reentry.enter(); reentry.advance(3); reentry.exit(); reentry.enter(); reentry.advance(3);
  yes('Exit followed by immediate reentry cannot conceal a broken hold', reentry.steps()[4]?.ok === false);
  const lostWorld = seating(); lostWorld.advance(12); lostWorld.enter(); lostWorld.advance(3); lostWorld.g.world.cell = null; lostWorld.advance(2);
  yes('a lost room fails instead of counting time outside the world', lostWorld.steps()[4]?.ok === false && /lost the world/.test(lostWorld.steps()[4].note));
  const paused = seating(); paused.advance(12); paused.enter(); paused.advance(3); paused.g.tickOnly(1500);
  yes('lost update/world progress fails with a verification error', paused.steps()[4]?.ok === false);
  const blocked = seating(); blocked.advance(12); blocked.enter(); blocked.advance(3); blocked.g.frame(1500);
  yes('a gap with neither ticks nor updates cannot be counted as continuous seating', blocked.steps()[4]?.ok === false);
  const gap = seating(); gap.advance(12); gap.enter(); gap.advance(1); gap.exit(); gap.enter(); gap.advance(3);
  yes('an Exit/reentry between entry confirmation and the first hold tick still fails', gap.steps()[4]?.ok === false);
  const flicker = seating(); flicker.advance(12); flicker.enter(); flicker.advance(3); flicker.nativeRef(null); flicker.advance(61, 1000);
  yes('a null native furniture reference cannot verify the exact occupied target', flicker.steps()[4]?.ok === false);
  const switched = seating(); switched.advance(12); switched.enter(); switched.advance(3);
  switched.nativeRef({ getFormID: () => 0x999 }); switched.advance(3);
  yes('native furniture changing to another reference fails the hold', switched.steps()[4]?.ok === false);
  const missingApi = seating(); missingApi.g.box.skyrimPlatform.getWorkbenchType = undefined; missingApi.advance(5);
  yes('missing bench classification is an explicit verification error', missingApi.steps()[0]?.ok === false && /getWorkbenchType/.test(missingApi.steps()[0].note));
  const occupied = seating({ occupied: true }); occupied.advance(12);
  yes('an occupied nearest seat is skipped for the closest valid free seat', occupied.steps()[0]?.ok && /before seat 304/.test(occupied.steps()[0].note));
  const allOccupied = seating({ allOccupied: true }); allOccupied.advance(5);
  yes('an entirely occupied room reports that no valid seat is available', allOccupied.steps()[0]?.ok === false && /no seat/.test(allOccupied.steps()[0].note));
  const badDuration = seating({ duration: 0 }); badDuration.advance(12); badDuration.enter(); badDuration.advance(3);
  yes('a missing positive observation interval cannot pass a seat hold', badDuration.steps()[4]?.ok === false);
  const absent = seating({ missing: true }); absent.advance(5);
  yes('no ordinary seat in the local room is an actionable failure', absent.steps()[0]?.ok === false && /no seat/.test(absent.steps()[0].note));
}

{
  const seatRun = JSON.parse(read('tests/real-client/bench-seat.json')).steps;
  const defaultSteps = JSON.parse(read('tests/real-client/dev-release.json')).steps;
  const prefix = defaultSteps.findIndex(s => s.do === 'shot' && s.name === 'in-world') + 1;
  yes('the separate seat fixture preserves the exact canonical choice/world preamble', prefix > 0 &&
    JSON.stringify(seatRun.slice(0, prefix)) === JSON.stringify(defaultSteps.slice(0, prefix)));
  const face = seatRun.findIndex(s => s.do === 'face' && s.what === 'seat');
  const hold = seatRun.findIndex(s => s.do === 'wait' && s.for === 'seated');
  const exit = seatRun.findIndex(s => s.do === 'key' && s.code === 17);
  yes('the separate seat recipe uses exactly one normal E interaction after the shared preamble (whose E opens a creation cellar door)', seatRun.slice(prefix).filter(s => s.do === 'key' && s.code === 18).length === 1);
  yes('it waits for its own entry, holds a minute and exits intentionally in that order',
    face >= 0 && seatRun.slice(face, hold).some(s => s.for === 'furniture' && s.enter === true) &&
    seatRun[hold].ms === 60000 && exit > hold && seatRun.slice(exit).some(s => s.for === 'furniture' && s.enter === false));
  yes('the seat fixture does not send a fabricated rest command', !JSON.stringify(seatRun).includes('/rest '));
}

// #8888. On 13 Dec run 20261213-114302 started the game, whose main thread
// then waited before the data load for four minutes; the logs could not say
// on what. A game that has not taken the run file -StallMinutes after it came
// up is looked at from outside: every thread's stack and Windows' wait chain
// into game-stacks.txt with the run, a dump beside the run folder only, and
// the run ends as stalled instead of waiting on.
{
  const cp = require('child_process');
  const loop = RUNNER.indexOf('$sawGame = $false');
  const body = RUNNER.slice(loop, RUNNER.indexOf('} catch {', loop));
  yes('the runner has -StallMinutes, 3 by default', /\[int\]\$StallMinutes = 3,/.test(RUNNER));
  yes('the time the game came up is kept when it is first seen',
      /Say "The game is up[^\n]*\n[\s\S]*?\$gameUpAt = Get-Date\n\s*\}\n\s*\$sawGame = \$true/.test(body));
  yes('the plugin\'s start line marks the run taken', /'start' \{ \$tookRun = \$true;/.test(body));
  const stall = body.indexOf('if ($proc -and -not $tookRun -and $gameUpAt -and ((Get-Date) - $gameUpAt).TotalMinutes -ge $StallMinutes)');
  yes('a living game that has not taken the run after -StallMinutes is looked at, then the run ends as stalled',
      stall > body.indexOf('if ($ended) { break }') && stall < body.lastIndexOf('Start-Sleep -Milliseconds 200') &&
      /Save-GameStall \$proc \$why\n\s*\$result = 'stalled';[^\n]*\n\s*break/.test(body.slice(stall)));
  const fn = /function Save-GameStall\b[\s\S]*?\n}\n/.exec(RUNNER);
  yes('the stacks go with the run, and the dump stays beside the run folder, not in it',
      !!fn && /Join-Path \$Out 'game-stacks\.txt'/.test(fn[0]) && /\$dumpDir = \$Out \+ '-dump'/.test(fn[0]));
  yes('the main thread is put first, the others busiest first',
      !!fn && /Sort-Object Start \| Select-Object -First 1/.test(fn[0]) && /Sort-Object Cpu -Descending/.test(fn[0]));
  const from = RUNNER.indexOf("if (-not ('ThornswoodRealClient.Stall' -as [type])) {");
  const end = from >= 0 ? RUNNER.indexOf("\n'@\n}", from) : -1;
  yes('the runner has its stall helper block', from >= 0 && end > from);
  const helper = from >= 0 && end > from ? RUNNER.slice(from, end + 5) : '';
  yes('no symbol server is named, so a look fetches nothing over the network', !/srv\*|symsrv|msdl\.microsoft/i.test(helper));
  yes('the dump asks for stacks, threads, handles and the memory map, not the game\'s memory',
      /MiniDumpWriteDump\(process, pid, fs\.SafeFileHandle, 0x4 \| 0x20 \| 0x100 \| 0x800 \| 0x1000, IntPtr\.Zero/.test(helper));
  const ver = cp.spawnSync('pwsh', ['--version'], { encoding: 'utf8' });
  if (ver.status === 0 && helper) {
    // The offsets the helper writes into native memory, against .NET's own
    // layout of the same Windows structures.
    const block = helper + `
if (-not ('ThornswoodRealClient.Stall' -as [type])) { 'NO HELPER'; exit }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class StallLayout {
  [StructLayout(LayoutKind.Sequential)] public struct ADDRESS64 { public ulong Offset; public ushort Segment; public int Mode; }
  [StructLayout(LayoutKind.Sequential)] public struct KDHELP64 { public ulong Thread; public uint a, b, c, d; public ulong e, f, g, h, i, j; public uint k, l; public ulong m; public uint n, o; public ulong r0, r1; }
  [StructLayout(LayoutKind.Sequential)] public struct STACKFRAME64 { public ADDRESS64 AddrPC, AddrReturn, AddrFrame, AddrStack, AddrBStore; public IntPtr FuncTableEntry; public ulong P0, P1, P2, P3; public int Far, Virtual; public ulong R0, R1, R2; public KDHELP64 KdHelp; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct SYMBOL_INFOW { public uint SizeOfStruct, TypeIndex; public ulong R0, R1; public uint Index, Size; public ulong ModBase; public uint Flags; public ulong Value, Address; public uint Register, Scope, Tag, NameLen, MaxNameLen; public char Name; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct LOCKOBJ { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Name; public long Timeout; public int Alertable; }
  public static bool Okay() {
    var S = typeof(ThornswoodRealClient.Stall);
    Func<string, int> c = n => (int)S.GetField(n).GetValue(null);
    return Marshal.SizeOf(typeof(STACKFRAME64)) <= c("FrameSize") &&
      (int)Marshal.OffsetOf(typeof(ADDRESS64), "Mode") == 12 &&
      (int)Marshal.OffsetOf(typeof(STACKFRAME64), "AddrFrame") == 32 &&
      (int)Marshal.OffsetOf(typeof(STACKFRAME64), "AddrStack") == 48 &&
      Marshal.SizeOf(typeof(SYMBOL_INFOW)) == c("SymbolSize") &&
      (int)Marshal.OffsetOf(typeof(SYMBOL_INFOW), "MaxNameLen") == c("SymbolMaxNameAt") &&
      (int)Marshal.OffsetOf(typeof(SYMBOL_INFOW), "Name") == c("SymbolNameAt") &&
      8 + Marshal.SizeOf(typeof(LOCKOBJ)) == c("NodeSize") &&
      c("ContextSize") == 0x4D0 && c("ContextFlagsAt") == 0x30 && c("RspAt") == 0x98 && c("RbpAt") == 0xA0 && c("RipAt") == 0xF8;
  }
}
'@
if ([StallLayout]::Okay()) { 'LAYOUT OK' } else { 'LAYOUT WRONG' }
`;
    // From a file, not -EncodedCommand: the helper is over 11,000 characters
    // (#8901), and encoded it does not fit Windows' 32,767-character command
    // line, so spawnSync failed there with ENAMETOOLONG and said nothing.
    const os = require('os');
    const blockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5197-stall-'));
    const blockFile = path.join(blockDir, 'stall-layout.ps1');
    fs.writeFileSync(blockFile, '﻿' + block, 'utf8');
    const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', blockFile], { encoding: 'utf8', timeout: 120000 });
    fs.rmSync(blockDir, { recursive: true, force: true });
    const said = (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error.message) : '');
    yes('the stall helper compiles, and its native offsets match the Windows structures (x64)', /LAYOUT OK/.test(said));
    if (!/LAYOUT OK/.test(said)) { console.log(said.split('\n').slice(0, 12).map(function (l) { return '      ' + l; }).join('\n')); }
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
