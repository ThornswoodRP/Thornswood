'use strict';
// The test plugin with a simulated clock and movie. No game, input or disk writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const pluginPass = require('../../tests/fixtures/plugin-pass');
const storage = require('../../tests/fixtures/engine-storage');
const source = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-test.js'), 'utf8');
const pack = 'InventoryMenu', box = 'ContainerMenu';
let passed = 0;
function test(title, run) {
  try { run(); console.log('PASS ' + title); passed++; }
  catch (error) { console.error('FAIL ' + title + ': ' + error.message); process.exitCode = 1; }
}
function fixture(menu = pack, traced = true, dev = true, plan) {
  let now = 20000;
  const steps = plan || [
    { do: 'key', code: menu === box ? 18 : 23, inventoryTrace: traced },
    { do: 'wait', for: 'menu', menu, open: true, timeout: 15000 },
    { do: 'wait', for: 'time', ms: 30000 },
    { do: 'end' }
  ];
  const out = 'Data/Platform/thornswood-test-results.jsonl';
  const files = { 'Data/Platform/thornswood-test-run.json': JSON.stringify({ id: 'fixture', steps }) };
  if (dev) files['../Profile/dev-allowed.txt'] = 'yes';
  const disk = {
    readFileSync(p) { if (!(p in files)) throw Error('absent'); return files[p]; },
    appendFileSync(p, value) { files[p] = (files[p] || '') + value; },
    unlinkSync(p) { delete files[p]; }
  };
  const movie = { visible: false, alpha: 100, rows: 0, reads: 0 };
  const callbacks = {}, pc = { getParentCell: () => ({ getName: () => 'private room' }) };
  function read(name, key) {
    movie.reads++;
    assert.equal(name, menu);
    if (movie.unavailable) throw Error('private movie error');
    if (key === '_root.Menu_mc._visible') return movie.visible;
    if (key === '_root.Menu_mc._alpha') return movie.alpha;
    if (menu === pack && key === '_root.Menu_mc._bMenuClosing') return !!movie.closing;
    if (key === '_root.Menu_mc.inventoryLists._visible') return !movie.panelHidden;
    if (key === '_root.Menu_mc.inventoryLists._alpha') return movie.panelAlpha ?? 100;
    if (key === '_root.Menu_mc.inventoryLists.itemList._entryList.length') return movie.rows;
    if (key === '_root.Menu_mc.inventoryLists.itemList._visible') return !movie.hidden;
    if (key === '_root.Menu_mc.inventoryLists.itemList._alpha') return movie.rowAlpha ?? 100;
    if (key === '_root.Menu_mc.inventoryLists.itemList.itemCount') return movie.filtered ?? movie.rows;
    throw Error('unexpected field ' + key);
  }
  const sp = {
    on(name, f) { (callbacks[name] ||= []).push(f); }, printConsole() {},
    Game: { getPlayer: () => pc, getCurrentCrosshairRef: () => null },
    Ui: { getBool: read, getFloat: read }, storage: storage()
  };
  const context = { require: name => { assert.equal(name, 'fs'); return disk; },
    skyrimPlatform: sp, Date: { now: () => now }, console };
  vm.createContext(context);
  pluginPass.load(context, source, { filename: 'thornswood-test.js' });
  function fire(name, ev) { (callbacks[name] || []).forEach(f => f(ev)); }
  function lines() { return String(files[out] || '').split('\n').filter(Boolean).map(JSON.parse); }
  const trace = () => lines().filter(x => x.t === 'inventory-timing');
  const frame = ms => { now += ms; fire('update'); fire('tick'); };
  frame(10);
  const ask = lines().find(r => r.t === 'ask');
  if (ask) files['Data/Platform/thornswood-test-ack.txt'] = JSON.stringify({ n: ask.n, ok: true });
  return { trace, frame, movie, fire, lines, elapse(ms) { now += ms; },
    press() { fire('buttonEvent', { device: 0, code: steps[0].code, isDown: true, userEventName: 'private input' }); },
    open(name = menu) { fire('menuOpen', { name }); }, close() { fire('menuClose', { name: menu }); } };
}
test('a slow opening and a later populated list are separate measurements', () => {
  const f = fixture();
  f.elapse(30); f.press(); f.elapse(3010); f.open();
  f.frame(20);
  f.movie.visible = true; f.movie.alpha = 0; f.frame(20);
  f.movie.alpha = 25; f.frame(20);
  f.movie.rows = 13; f.frame(500);
  f.elapse(100); f.close();
  const [t] = f.trace();
  assert.equal(t.inputMs, 30);
  assert.equal(t.openMs, 3040);
  assert.equal(t.visibleMs, 3100);
  assert.equal(t.populatedMs, 3600);
  assert.equal(t.elapsedMs, 3700);
  assert.equal(t.updates, 4);
  assert.equal(t.longestGapMs, 3060);
  assert.equal(t.result, 'closed');
  assert.doesNotMatch(JSON.stringify(t), /private|profile|itemName/);
});
test('a six-second input stall is distinct from a slow list, with no input captured after close', () => {
  const f = fixture();
  f.elapse(6050); f.press(); f.elapse(10); f.open();
  f.movie.visible = true; f.movie.rows = 1; f.frame(16); f.close();
  f.fire('buttonEvent', { device: 0, code: 23, isUp: true });
  const [t] = f.trace();
  assert.equal(t.inputMs, 6050);
  assert.equal(t.openMs, 6060);
  assert.equal(t.populatedMs, 6076);
  assert.equal(f.lines().filter(l => l.t === 'inventory-key').length, 1);
});
test('storage can open immediately and stay empty while the world keeps updating', () => {
  const f = fixture(box);
  f.press(); f.open(); f.movie.visible = true;
  for (let i = 0; i < 100; i++) f.frame(40);
  f.movie.rows = 4; f.frame(40);
  const reads = f.movie.reads;
  f.frame(40); f.close();
  assert.equal(f.movie.reads, reads);
  const [t] = f.trace();
  assert.equal(t.menu, box);
  assert.equal(t.visibleMs, 40);
  assert.equal(t.populatedMs, 4040);
  assert.equal(t.updates, 102);
  assert.equal(t.longestGapMs, 40);
});
test('ticks while the game is paused cannot pretend the world advanced', () => {
  const f = fixture();
  f.open(); f.movie.visible = true; f.movie.rows = 12;
  f.elapse(3500); f.fire('tick'); f.close();
  const [t] = f.trace();
  assert.equal(t.inputMs, null);
  assert.equal(t.updates, 0);
  assert.equal(t.visibleMs, null);
  assert.equal(t.populatedMs, null);
  assert.equal(t.longestGapMs, 3500);
  assert.equal(f.movie.reads, 0);
});
test('filtered, hidden and transparent lists do not establish a populated frame', () => {
  const f = fixture();
  f.open(); f.movie.visible = true; f.movie.rows = 4; f.movie.hidden = true;
  f.frame(20);
  f.movie.hidden = false; f.movie.rowAlpha = 0; f.frame(20);
  f.movie.rowAlpha = 100; f.movie.filtered = 0; f.frame(20);
  f.movie.filtered = 1; f.movie.panelHidden = true; f.frame(20);
  f.movie.panelHidden = false; f.movie.panelAlpha = 0; f.frame(20);
  f.movie.panelAlpha = 100; f.frame(20); f.close();
  const [t] = f.trace();
  assert.equal(t.visibleMs, 20);
  assert.equal(t.dataMs, 20);
  assert.equal(t.populatedMs, 120);
});
test('the release shot waits for a first item or the bounded empty-list observation', () => {
  const steps = JSON.parse(fs.readFileSync(path.join(__dirname, '../../tests/real-client/dev-release.json'), 'utf8')).steps;
  const i = steps.findIndex(s => s.do === 'key' && s.inventoryTrace);
  assert.ok(i >= 0);
  assert.equal(steps[i + 1].observeItemsMs, 7000);
  for (const empty of [false, true]) {
    const f = fixture(pack, true, true, steps.slice(i, i + 4));
    const shots = () => f.lines().filter(r => r.t === 'ask' && r.do === 'shot');
    f.press(); f.open(); f.movie.visible = true;
    f.frame(10); f.frame(10); f.frame(4800);
    assert.equal(shots().length, 0);
    if (!empty) f.movie.rows = 1;
    f.frame(empty ? 2180 : 16); f.frame(16);
    assert.equal(shots().length, 1);
    f.close();
    assert.equal(f.trace()[0].populatedMs, empty ? null : 4836);
  }
});
test('a hidden or inaccessible movie cannot prove a first frame', () => {
  const f = fixture();
  f.open(); f.movie.rows = 4; f.frame(16);
  f.movie.visible = true; f.movie.unavailable = true; f.frame(16);
  f.movie.unavailable = false; f.movie.closing = true; f.frame(16);
  f.movie.closing = false; f.movie.rows = 0; f.frame(16); f.close();
  const [t] = f.trace();
  assert.equal(t.visibleMs, 64);
  assert.equal(t.populatedMs, null);
  assert.doesNotMatch(JSON.stringify(t), /private/);
});
test('a load or a reopened menu cannot complete the previous observation', () => {
  for (const event of ['Loading Menu', 'Main Menu', 'InventoryMenu']) {
    const f = fixture();
    f.open(); f.frame(30); f.open(event);
    f.movie.rows = 7; f.movie.visible = true; f.frame(10); f.close();
    assert.equal(f.trace().length, 1);
    assert.equal(f.trace()[0].result, 'interrupted');
    assert.equal(f.trace()[0].populatedMs, null);
  }
});
test('a missing menu expires without a fabricated open or a read after timeout', () => {
  const f = fixture();
  f.elapse(15001); f.fire('tick'); f.open(); f.frame(20); f.close();
  assert.equal(f.movie.reads, 0);
  assert.equal(f.trace().length, 1);
  assert.equal(f.trace()[0].result, 'timeout');
  assert.equal(f.trace()[0].openMs, null);
});
test('untraced runs, retail and unrelated menus never read or log movie state', () => {
  for (const f of [fixture(pack, false), fixture(box, true, false), fixture('Journal Menu')]) {
    f.open(); f.frame(20); f.close();
    assert.equal(f.movie.reads, 0);
    assert.deepEqual(f.trace(), []);
  }
});
console.log(passed + ' passed, ' + (process.exitCode ? 'one or more failed' : '0 failed'));
