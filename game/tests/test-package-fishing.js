'use strict';
/*
  test-package-fishing.js

  The Server Mechanics package's fishing in place of ours (Patrick on the
  page, 21 Dec 2026), our fish traps kept. The block (between FISHING BEGIN
  and FISHING END of game/gamemode/fishing.ts) is read out of the built
  gamemode and run with a stand-in for everything it is handed; the real page
  and the front plugin's rod are run too.

    A  The catch game: the page's steps are the server's, the holds survive
       the trip, and holds that do not play out are refused.
    B  A cast from the press to the fish: the phases, their times, one person
       at a spot, five catches an hour, and what is paid.
    C  What each of the eight skills changes, and how they are bought.
    D  The spots staff place.
    E  The rod: stood, cast, bitten, put away, and the controls given back.
    F  The wiring, the biggest fish, and the waters and traps that stay ours.

  Read only.

      node game\tests\test-package-fishing.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
const gm = read('game/gamemode.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function cut(src, from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a + 1);
  if (a < 0 || b < 0) { throw new Error('not found: ' + from); }
  return src.slice(a, b);
}
const plain = (v) => JSON.parse(JSON.stringify(v));

const box = vm.createContext({ console });
vm.runInContext(cut(gm, '// FISHING BEGIN', '// FISHING END') +
  '\nthis.api = { createFishing, createFishingSpots, fishingStep, fishingFrame, fishingReplay, fishingInputs, fishingLevel, FISHING_TUNING, FISHING_CATCHES };', box);
const F = box.api;
const PLUGIN = 'ccBGSSSE001-Fish.esm';
const SPOT = '806:' + PLUGIN, ANN = 7, BEN = 8, WATER = 0x5001234;

const makePage = require('../../tests/fixtures/panel-page.js');
function page() {
  const p = makePage();
  const frames = [];
  p.clock = 0;
  p.win.requestAnimationFrame = (fn) => { frames.push(fn); return frames.length; };
  p.win.cancelAnimationFrame = () => { frames.length = 0; };
  p.win.performance = { now: () => p.clock };
  p.run('thornswood-bridge.js', read('game/ui/thornswood-bridge.js'));
  p.lines = [];
  p.win.thornswoodNet = { say: (line) => { p.lines.push(line); return true; } };
  p.run('perf', 'var performance = window.performance;');
  p.run('thornswood-fishing.js', read('game/ui/thornswood-fishing.js'));
  p.tick = (ms) => { p.clock += ms; const now = frames.splice(0); now.forEach((fn) => fn(p.clock)); };
  return p;
}

/* Holds that land the fish: up while it is above the middle of the zone. */
function play(game) {
  let f = F.fishingFrame(), held = '';
  while (!f.caught && !f.escaped) { const up = f.fish < f.bar; held += up ? '1' : '0'; f = F.fishingStep(f, up, game); }
  return { held: held, end: f };
}

// ------------------------------------------------------------ A. the game --
const P = page();
const game1 = { seed: 123456, rare: true, barSize: 0.31, speed: 1.2, treasure: { position: 0.4, appearTick: 60 } };
{
  let same = true, steps = 0;
  [game1, { seed: 987, rare: false, barSize: 0.17, speed: 1, treasure: null }].forEach((game) => {
    let a = F.fishingFrame(), b = P.win.thornswoodFishing.firstFrame();
    for (let i = 0; i < 400; i++) {
      const up = (i * 7919) % 13 < 6;
      a = F.fishingStep(a, up, game); b = P.win.thornswoodFishing.step(b, up, game); steps++;
      if (JSON.stringify(a) !== JSON.stringify(b)) { same = false; }
    }
  });
  yes('A1 the page and the server play the same ' + steps + ' steps to the same frames', same);
}
{
  let ok = true;
  ['1', '0', '10', '0110', '11111', '000000001', '1'.repeat(900)].forEach((s) => { if (F.fishingInputs(P.win.thornswoodFishing.pack(s)) !== s) { ok = false; } });
  yes('A2 holds packed by the page are the same holds on the server', ok);
  yes('A3 a line that is not holds is nothing', ['', '5', '5-', '5-fff', '0-0', '901-' + 'f'.repeat(226), '4-g', undefined].every((s) => F.fishingInputs(s) === null));
}
{
  const won = play(game1);
  yes('A4 a game can be won, and its replay says caught', won.end.caught && F.fishingReplay(won.held, game1).caught === true);
  yes('A5 holds that stop early or run past the end are refused', F.fishingReplay(won.held.slice(0, -1), game1) === null && F.fishingReplay(won.held + '0', game1) === null);
  const lost = F.fishingFrame(); let f = lost, n = 0;
  while (!f.caught && !f.escaped) { f = F.fishingStep(f, false, { seed: 5, rare: true, barSize: 0.17, speed: 1.5, treasure: null }); n++; }
  yes('A6 a line nobody holds loses the fish (' + n + ' steps)', f.escaped && !f.caught);
}

// ------------------------------------------------------------ B. a cast --
function world(opts) {
  opts = opts || {};
  const w = { time: 1e6, timers: [], said: {}, view: {}, props: {}, given: [], gathered: [], records: [], learnt: 0, credits: 0, worn: 0, logs: [],
    skills: { [ANN]: ['fisher_1'], [BEN]: ['fisher_1'] }, near: true, free: true, other: null, pole: null, rolls: [], roll: 0.5, share: (n) => n, takes: true };
  const ids = {};
  F.FISHING_CATCHES.forEach((c) => { ids[c.id.toString(16) + ':' + PLUGIN] = c; });
  w.env = {
    mp: standInEngine({
      makeProperty(name, def) { w.props[name] = def; },
      get: (id, key) => (w[key] || {})[id],
      set(id, key, v) { (w[key] = w[key] || {})[id] = plain(v); if (key === 'thornswoodFishingView') { w.view[id] = plain(v); } },
      lookupEspmRecordById(id) { const c = F.FISHING_CATCHES.filter((x) => x.id === id)[0]; return c && !opts.empty ? { record: { type: c.kind, editorId: opts.wrong === c.id ? 'x' : c.edid } } : {}; }
    }),
    idOf: (d) => ids[d] ? ids[d].id : 0, now: () => w.time, random: () => (w.rolls.length ? w.rolls.shift() : w.roll),
    setTimeout(fn, ms) { const t = { at: w.time + ms, fn }; w.timers.push(t); return t; }, clearTimeout(t) { w.timers = w.timers.filter((x) => x !== t); },
    spotBases: [SPOT.toLowerCase()], managed: (ref) => ref === 0xff000009, near: () => w.near, free: () => w.free, waitWord: (s) => Math.round(s / 60) + ' minutes',
    skill: (a, id) => (w.skills[a] || []).indexOf(id) >= 0, pole: () => w.pole, covers: () => w.covers || 0, season: (n) => w.share(n), fisher: () => w.other, online: () => w.online !== false,
    give(a, goods) { if (!w.takes) { return false; } w.given.push(plain(goods)); return true; },
    gathered: (a, item, n) => w.gathered.push([item, n]), recorded: (a, n, name, weight) => w.records.push([n, name, weight]),
    learn(a, xp) { w.learnt += xp; return xp; }, credit() { w.credits++; return ''; }, wear() { w.worn++; return ''; },
    say(a, text) { (w.said[a] = w.said[a] || []).push(text); }, log: (...a) => w.logs.push(a.join(' '))
  };
  w.fishing = F.createFishing(w.env);
  w.run = (ms) => {
    const until = w.time + ms;
    for (;;) {
      w.timers.sort((a, b) => a.at - b.at);
      if (!w.timers.length || w.timers[0].at > until) { break; }
      const t = w.timers.shift(); w.time = t.at; t.fn();
    }
    w.time = until;
  };
  w.send = (a, ...parts) => w.fishing.command(['/fishing'].concat(parts), a);
  /* From the press to the bite. */
  w.bite = (a, ref) => { w.fishing.pressed(a, ref || WATER, SPOT); w.send(a, 'cast', w.view[a].token); w.run(11000); return w.view[a]; };
  w.land = (a, ref) => {
    const v = w.bite(a, ref); if (v.stage !== 'playing') { return v; }
    const won = play(v.game); w.run(won.held.length * 50); w.send(a, 'finish', v.token, P.win.thornswoodFishing.pack(won.held)); return w.view[a];
  };
  return w;
}
{
  const w = world();
  yes('B1 a press on anything else is not ours', w.fishing.pressed(ANN, WATER, '1:Skyrim.esm') === false && !w.view[ANN]);
  yes('B2 a press on fishing supplies casts: the line waits, with the rod to hold', w.fishing.pressed(ANN, WATER, SPOT) === true && w.view[ANN].stage === 'waiting' && w.view[ANN].rod === '84b' && w.view[ANN].placed === false);
  yes('B3 the game is not told before the bite', w.view[ANN].game === undefined);
  w.fishing.pressed(BEN, WATER, SPOT);
  yes('B4 one person at a spot (' + w.said[BEN][0] + ')', /already fishing here/.test(w.said[BEN][0]) && !w.fishing.casts[BEN]);
  const token = w.view[ANN].token;
  w.send(ANN, 'cast', 'nope'); w.run(10000);
  yes('B5 another cast\'s word does not put this line in', w.view[ANN].stage === 'waiting');
  w.run(1001);
  yes('B6 a rod that never casts ends after 11 seconds', w.view[ANN].open === false && !w.fishing.casts[ANN]);
  w.fishing.pressed(ANN, WATER, SPOT); w.send(ANN, 'cast', w.view[ANN].token); w.run(5999);
  yes('B7 no bite before 6 seconds', w.view[ANN].stage === 'waiting' && w.view[ANN].token !== token);
  w.run(5001);
  yes('B8 a bite by 11 seconds, with the game', w.view[ANN].stage === 'playing' && w.view[ANN].game.barSize === 0.20);
  const late = world();
  late.roll = 0.999999;
  late.fishing.pressed(ANN, WATER, SPOT);
  late.run(9000);
  late.send(ANN, 'cast', late.view[ANN].token);
  late.run(1999);
  yes('B8a the longest wait still runs to 11 seconds', late.view[ANN].stage === 'waiting');
  late.run(1);
  yes('B8b loading the rod counts toward those 11 seconds', late.view[ANN].stage === 'playing');
  const quick = world();
  quick.roll = 0;
  quick.fishing.pressed(ANN, WATER, SPOT);
  quick.run(9000);
  quick.send(ANN, 'cast', quick.view[ANN].token);
  quick.run(0);
  yes('B8c a bite already due starts as soon as the rod is ready', quick.view[ANN].stage === 'playing');
  w.run(60001);
  yes('B9 a game nobody finishes ends after a minute', w.view[ANN].open === false && w.timers.length === 0);
}
{
  const w = world(), v = w.land(ANN);
  yes('B10 the fish is paid once: ' + v.text, v.stage === 'result' && v.caught === true && w.given.length === 1 && w.given[0].length === 1 && w.given[0][0].count === 1 && /:ccBGSSSE001-Fish\.esm$/.test(w.given[0][0].item));
  yes('B11 it counts for the hold, the records, the level, the rank and the pole',
    w.gathered.length === 1 && w.records[0][0] === 1 && w.records[0][2] > 0 && w.learnt === 15 && w.credits === 1 && w.worn === 1);
  w.send(ANN, 'finish', v.token, '1-8');
  yes('B12 the same cast is not paid twice', w.given.length === 1);
  for (let i = 0; i < 4; i++) { w.send(ANN, 'again'); w.send(ANN, 'cast', w.view[ANN].token); w.run(11000); const g = w.view[ANN], won = play(g.game); w.run(won.held.length * 50); w.send(ANN, 'finish', g.token, P.win.thornswoodFishing.pack(won.held)); }
  yes('B13 Cast again goes back to the same spot, five catches in all', w.given.length === 5);
  const said = w.send(ANN, 'again');
  yes('B14 the sixth is refused with the wait (' + said + ')', /fished out/.test(said) && w.view[ANN].open === false);
  w.run(3600000);
  yes('B15 and an hour after the first the spot is full again', w.fishing.node(WATER).left === 5);
}
{
  const w = world(), v = w.bite(ANN), won = play(v.game);
  w.send(ANN, 'finish', v.token, P.win.thornswoodFishing.pack(won.held));
  yes('B16 a win that came faster than it can be played pays nothing', w.view[ANN].caught === false && !w.given.length && /too soon/.test(w.logs.join()));
}
{
  const w = world(), v = w.bite(ANN), won = play(v.game);
  w.run(won.held.length * 50); w.near = false;
  w.send(ANN, 'finish', v.token, P.win.thornswoodFishing.pack(won.held));
  yes('B17 nor does one from somebody who left', !w.given.length && w.view[ANN].caught === false);
}
{
  const w = world(); w.takes = false;
  const v = w.land(ANN);
  yes('B18 a pack that takes nothing leaves the spot its catch', v.caught === false && w.fishing.node(WATER).left === 5 && !w.learnt);
}
{
  const w = world(); w.fishing.pressed(ANN, WATER, SPOT); w.send(ANN, 'cancel');
  yes('B19 Close ends the cast and frees the spot', w.view[ANN].open === false && !w.timers.length && (w.fishing.pressed(BEN, WATER, SPOT), w.view[BEN].stage === 'waiting'));
  w.fishing.shutdown();
  yes('B20 so does a gamemode loaded again', w.view[BEN].open === false && !w.timers.length);
}
{
  const no = (change, want, ref) => { const w = world(change.opts); if (change.do) { change.do(w); } w.fishing.pressed(ANN, ref || WATER, SPOT); return want.test((w.said[ANN] || [''])[0]) && !w.fishing.casts[ANN]; };
  yes('B21 refused: too far, held down, no skill, no pole, supplies nobody placed, no fish in the load order',
    no({ do: (w) => { w.near = false; } }, /closer/) && no({ do: (w) => { w.free = false; } }, /cannot fish now/) && no({ do: (w) => { w.other = 'Only a fisher can fish. Ask one.'; } }, /Only a fisher/) &&
    no({ do: (w) => { w.pole = 'You need a pole.'; } }, /need a pole/) && no({}, /not a fishing spot/, 0xff000001) && no({ opts: { empty: true } }, /no fish/));
  const w = world(); w.fishing.pressed(ANN, 0xff000009, SPOT);
  yes('B22 a spot staff placed is told to the rod as one', w.view[ANN].placed === true);
  const half = world(); half.share = () => 2;
  yes('B23 the season sets how many a spot holds, and never none', half.fishing.node(WATER).left === 2 && (half.share = () => 0, half.fishing.node(WATER).left === 1));
  const wrong = world({ wrong: 0x898 }); wrong.rolls = [0.5, 0];
  const right = world(); right.rolls = [0.5, 0];
  yes('B24 a fish whose record is somebody else\'s is not caught (' + right.land(ANN).text.split(' ')[0] + ', then ' + wrong.land(ANN).text.split(' ')[0] + ')',
    right.view[ANN].text.indexOf('Carp') === 0 && wrong.view[ANN].text.indexOf('Cod') === 0);
}

// ------------------------------------------------------------ C. the skills --
{
  const all = ['fisher_1', 'fisher_2', 'fisher_3', 'fisher_4', 'fisher_5', 'fisher_6', 'fisher_7', 'fisher_8'];
  const wide = world(); wide.skills[ANN] = ['fisher_1', 'fisher_3'];
  yes('C1 Wide Net widens the zone', wide.bite(ANN).game.barSize === 0.26);
  const still = world(); still.skills[ANN] = all;
  const g = still.bite(ANN).game;
  yes('C2 Still Waters widens it more and slows the fish', g.barSize === 0.34 && Math.abs(g.speed - 0.8) < 1e-9);
  const rich = world(); rich.skills[ANN] = all; rich.roll = 0;
  const v = rich.land(ANN), goods = rich.given[0];
  yes('C3 all of them, every roll won: ' + v.text, goods[0].count === 2 && goods.some((x) => x.item === 'f:Skyrim.esm') && /×2/.test(v.text) && /gold/.test(v.text) && rich.learnt === Math.round(30 * 1.25));
  const finds = (covers, roll, skills) => { const w = world(); w.covers = covers; w.skills[ANN] = skills || ['fisher_1']; w.roll = roll; return w.bite(ANN).game.rare; };
  yes('C3b a Fine pole finds more rare fish and a Master pole more still, and with the last skill too',
    [[0, 0.09], [0, 0.1], [2, 0.14], [2, 0.15], [3, 0.19], [3, 0.2]].map((c) => finds(c[0], c[1])).join() === 'true,false,true,false,true,false' &&
    finds(3, 0.34, all) === true && finds(3, 0.35, all) === false);
  yes('C4 the fishing levels start at 0, 10, 30, 60 and 100 catches', [0, 149, 150, 449, 450, 900, 1499, 1500].map(F.fishingLevel).join() === '0,0,1,1,2,3,3,4');
}
{
  const root = vm.createContext({ console, log() {}, Buffer });
  vm.runInContext('globalThis.table = function(){return {};};', root);
  let prog = null;
  try { vm.runInContext(cut(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ===='), root); prog = root.__thornswoodProgression; } catch (e) { console.log('progression: ' + e); }
  yes('C5 the progression block is lifted', !!prog);
  if (prog) {
    const s = Object.assign(prog.fresh(), { cls: 'miner', points: 10, creationLeft: 10, creationPointsGranted: true, creationGrant: 10, fishingPolicy: 1, fishingLevel: 0 });
    const buy = (st, id) => prog.buyUnlock(st, id);
    const fisher = Object.assign({}, s, { cls: 'fisher' });
    yes('C6 with no fishing plugin nothing is for sale', !buy(Object.assign({}, fisher, { fishingPolicy: 0, fishingLevel: 1 }), 'fisher_2').ok);
    const one = buy(Object.assign({}, s, { fishingLevel: 1 }), 'fisher_2');
    yes('C7 nobody but a Fisher can buy one, or is shown one', !one.ok && /only for a Fisher/.test(one.why) &&
      !prog.unlockChoices(s).some((u) => /^fisher_/.test(u.id)) && !prog.holdsUnlock(Object.assign({}, s, { unlocks: { fisher_1: 1, fisher_2: 1 } }), 'fisher_2'));
    yes('C8 a Fisher has it for nothing and cannot buy it', prog.holdsUnlock(fisher, 'fisher_1') && !prog.holdsUnlock(s, 'fisher_1') && !buy(fisher, 'fisher_1').ok);
    const wait = buy(fisher, 'fisher_3');
    yes('C9 a later one waits for its level (' + wait.why + ')', !wait.ok && /fishing level 1/.test(wait.why));
    let st = Object.assign({}, fisher, { fishingLevel: 4 });
    yes('C10 the last waits for both it stands on (' + buy(st, 'fisher_8').why + ')', /Still Waters and Shimmering Pouch/.test(buy(st, 'fisher_8').why));
    ['fisher_2', 'fisher_3', 'fisher_4', 'fisher_5', 'fisher_6', 'fisher_7', 'fisher_8'].forEach((id) => { const r = buy(st, id); st = r.ok ? r.state : st; });
    yes('C11 the other seven are bought in order', Object.keys(st.unlocks).length === 7 && st.points === 3);
    yes('C12 one another stands on is not taken back at creation', !prog.refundCreationPoints(st, 'unlock:fisher_2').ok && prog.refundCreationPoints(st, 'unlock:fisher_8').ok);
    const moved = prog.changeChoice(Object.assign({}, st, { ranks: { fisher: 'novice' } }), 'class', 'miner');
    yes('C12b changing class takes the skills and gives their points back' + (moved.ok ? '' : ' (' + moved.why + ')'), moved.ok && moved.state.points === 10 && !Object.keys(moved.state.unlocks).length && moved.state.cls === 'miner');
    const back = prog.refundCreationPoints(st, 'all');
    yes('C13 all of them are', back.ok && back.state.points === 10 && !Object.keys(back.state.unlocks).length);
    const row = prog.unlockChoices(fisher).filter((u) => u.id === 'fisher_1')[0];
    yes('C14 the page is told whose own it is', row.owned === true && row.given === true);
  }
}

// ------------------------------------------------------------ D. staff's spots --
function spots(file, opts) {
  opts = opts || {};
  const s = { file: file === undefined ? null : file, made: 0xff000010, stood: [], removed: [], gone: {}, logs: [] };
  s.env = { idOf: () => opts.noPlugin ? 0 : 0x5000806, log: (...a) => s.logs.push(a.join(' ')),
    read: () => s.file, write: (n, t) => { if (opts.full) { throw new Error('disk full'); } s.file = t; },
    standing: () => ({ cell: '3c:Skyrim.esm', pos: [1, 2, 3], turn: 90 }), place: () => s.made++,
    stand: (ref, who, at) => { if (opts.noStand) { throw new Error('no'); } s.stood.push([ref, who, at.turn]); },
    stands: (ref) => !s.gone[ref], remove: (ref) => s.removed.push(ref) };
  s.api = F.createFishingSpots(s.env);
  s.cmd = (line) => plain(s.api.command(('/fishingspot ' + line).split(' '), ANN));
  return s;
}
{
  const s = spots();
  yes('D1 a spot is stood where staff stand, facing as they face, and saved', /is a fishing spot now/.test(s.cmd('add Lake Ilinalta')[0]) && s.stood[0][2] === 90 && JSON.parse(s.file).spots[0].name === 'Lake Ilinalta');
  yes('D2 and is a spot to the cast', s.api.managed(0xff000010) && !s.api.managed(0xff000011));
  yes('D3 the same name twice is refused', /already/.test(s.cmd('add lake ilinalta')[0]) && s.stood.length === 1);
  const again = spots(s.file); again.gone[0xff000010] = true;
  yes('D4 a restart reads it back, and says when its supplies are missing (' + again.cmd('list')[0] + ')', /missing/.test(again.cmd('list')[0]));
  yes('D5 taking it away takes the supplies too', /is gone/.test(s.cmd('remove Lake Ilinalta')[0]) && s.removed[0] === 0xff000010 && !s.api.managed(0xff000010));
  const bad = spots('{broken');
  yes('D6 a file that does not read is kept, and nothing changes', /does not read/.test(bad.cmd('add X')[0]) && bad.file === '{broken' && !bad.stood.length);
  const full = spots(null, { full: true });
  yes('D7 a spot that cannot be saved is not left standing', /could not be saved/.test(full.cmd('add X')[0]) && full.removed.length === 1 && !full.api.managed(0xff000010));
  yes('D8 nor one that would not stand', spots(null, { noStand: true }).cmd('add X')[0] === 'The supplies could not be placed here.');
  yes('D9 no plugin, no supplies', /not in the load order/.test(spots(null, { noPlugin: true }).cmd('add X')[0]));
}

// ------------------------------------------------------------ E. the rod --
function rig(opts) {
  opts = opts || {};
  const r = { said: [], notes: [], next: [], played: [], failed: [], deleted: 0, moves: [], first: 0, third: 0, time: 1000, loaded: true, live: true };
  // The engine answers a game call in an update alone (CallNativeApi.cpp); anywhere else it throws.
  const game = (o) => new Proxy(o, { get: (t, k) => (typeof t[k] !== 'function' ? t[k] : (...a) => {
    if (!r.live) { throw new Error("'" + String(k) + "' can't be called in this context"); }
    return t[k](...a);
  }) });
  const rod = game({ getFormID: () => 0xff0000aa, moveTo: (...a) => { r.moves.push(a); return Promise.resolve(); }, enableNoWait() { r.shown = true; }, disableNoWait() { r.hidden = true; }, is3DLoaded: () => r.loaded,
    setAnimationVariableFloat() {}, playAnimation(n) { r.played.push(n); return true; }, delete() { r.deleted++; return Promise.resolve(); } });
  const marker = game({ placeAtMe: () => rod, getAngleZ: () => 90 });
  const supplies = game({ getLinkedRef: () => (opts.noMarker ? null : marker), placeAtMe: () => rod, getAngleZ: () => 90 });
  const pc = game({ isInCombat: () => !!opts.fight, isOnMount: () => false, getSitState: () => 0, getAnimationVariableBool: () => false, sheatheWeapon() {}, moveTo: (...a) => { r.moves.push(a); return Promise.resolve(); } });
  const sp = { ObjectReference: { from: (x) => x }, once: (e, fn) => r.next.push(fn),
    Game: game({ getPlayer: () => pc, getFormEx: (id) => (id === 0xff0000aa ? (r.missing ? null : rod) : supplies), getFormFromFile: (id) => ({ getFormID: () => 0x5000000 + id }),
      forceFirstPerson() { r.first++; }, forceThirdPerson() { r.third++; } }) };
  const front = read('game/plugins/thornswood-front.js');
  const ctx = vm.createContext({ sp, T: {}, guard: (n, fn) => fn, log: (...a) => r.notes.push(a.join(' ')), note: (t) => r.notes.push(t), tellServer: (l) => r.said.push(l), Date: { now: () => r.time }, Promise, Math, parseInt, String });
  vm.runInContext(cut(front, '// >>> fishing rod: begin >>>', '// <<< fishing rod: end <<<') + '\nthis.rod = fishingRod;', ctx);
  r.rod = ctx.rod;
  // What the page sends: a tick task, outside any update.
  r.message = (fn) => { r.live = false; try { fn(); } catch (e) { r.failed.push(e.message); } finally { r.live = true; } };
  r.frame = async () => { await null; await null; const now = r.next.splice(0); now.forEach((fn) => fn()); await null; };
  return r;
}
(async function () {
  const WAIT = { open: true, stage: 'waiting', token: 'ab', rod: '84b', placed: false };
  const r = rig();
  yes('E1 a press on the supplies is known, one on anything else is not', r.rod.pressed(WATER, 0x5000806) === true && r.rod.pressed(1, 0x5000807) === false && r.rod.pressed(1, 0x1000806) === false);
  r.rod.view(WAIT);
  yes('E2 the body and the rod are stood at the spot, in first person', r.first === 1 && r.moves.length === 2);
  await r.frame(); await r.frame(); await r.frame();
  yes('E3 the rod casts once it is stood and loaded, and the server is told', r.played.join() === 'Reset,Cast' && r.said.join() === '/fishing cast ab');
  yes('E4 and nothing runs a frame while the line waits', r.next.length === 0);
  r.rod.view({ open: true, stage: 'playing', token: 'zz' });
  yes('E5 another cast\'s bite is not this rod\'s', r.played.length === 2);
  r.rod.view({ open: true, stage: 'playing', token: 'ab' });
  r.rod.view({ open: true, stage: 'result', token: 'ab', caught: true });
  yes('E6 the bite and the catch are played', r.played.slice(2).join() === 'BiteFish,CatchSuccess' && !r.deleted);
  await r.frame(); r.time += 1000; await r.frame();
  yes('E7 a second later the rod is gone and the camera is back', r.deleted === 1 && r.third === 1 && r.next.length === 0);
  const lost = rig();
  lost.rod.pressed(WATER, 0x5000806); lost.rod.view(WAIT);
  await lost.frame();
  lost.missing = true;
  lost.rod.view({ open: false });
  yes('E7a a rod that is already gone does not keep the camera', lost.third === 1 && !lost.deleted);
  // Close, in the engine's order: the page's message on a tick, an update, the server's view.
  const shut = rig();
  shut.rod.pressed(WATER, 0x5000806); shut.rod.view(WAIT);
  await shut.frame(); await shut.frame(); await shut.frame();
  shut.message(() => shut.rod.closed());
  yes('E7b the page\'s close makes no game call on its tick (' + shut.failed.join() + ')', shut.shown && !shut.failed.length && !shut.deleted);
  await shut.frame();
  yes('E7c the next update takes the rod away and gives the camera back', shut.hidden && shut.deleted === 1 && shut.third === 1);
  shut.rod.view({ open: false }); await shut.frame();
  yes('E7d the server\'s own close after it does nothing more', shut.deleted === 1 && shut.third === 1 && !shut.next.length);
  const recast = rig();
  recast.rod.pressed(WATER, 0x5000806); recast.rod.view(WAIT);
  recast.message(() => recast.rod.closed());
  recast.rod.view({ ...WAIT, token: 'cd' });
  const before = recast.deleted;
  await recast.frame();
  yes('E8 a close before a new cast ends the old one only', before === 1 && recast.deleted === 1 && recast.shown);
  yes('E8a the panel\'s closed message is the one that waits for the update',
    /what === 'fishing:closed'\) \{[^\n]*fishingRod\.closed\(\);/.test(read('game/plugins/thornswood-front.js')) && !shut.rod.stop);
  const slow = rig(); slow.loaded = false; slow.rod.pressed(WATER, 0x5000806); slow.rod.view(WAIT);
  await slow.frame(); slow.time += 10001; await slow.frame();
  yes('E9 a rod that never loads is given up, and the server told', slow.said.join() === '/fishing cancel' && slow.deleted === 1);
  const fight = rig({ fight: true }); fight.rod.pressed(WATER, 0x5000806); fight.rod.view(WAIT);
  yes('E10 nobody casts while fighting', fight.said.join() === '/fishing cancel' && fight.first === 0);
  const staff = rig({ noMarker: true }); staff.rod.pressed(WATER, 0x5000806); staff.rod.view(Object.assign({}, WAIT, { placed: true }));
  yes('E11 a staff spot is stood in front of, by its own angle', Math.round(staff.moves[0][1]) === 64 && Math.round(staff.moves[0][2]) === 0);
  staff.rod.view({ open: false });
  yes('E12 a close puts the rod away', staff.deleted === 1);

  // The view's owner script holds the body, by name.
  {
    const calls = [], state = {}, storage = require('../../tests/fixtures/engine-storage')();
    let dead = false, seen = 0, closed = 0, pages = 0;
    const made = world().props.thornswoodFishingView;
    const sp = { storage, browser: { executeJavaScript() { pages++; } }, Game: { getPlayer: () => ({ isDead: () => dead }),
      disablePlayerControls: (...a) => calls.push('off ' + a.map(Number).join('')), enablePlayerControls: (...a) => calls.push('on ' + a.map(Number).join('')) } };
    const c = vm.createContext({ Thornswood: { fishingView(v) { seen++; if (!v.open) { closed++; } } } });
    const run = (value) => { c.ctx = { sp, state, value }; vm.runInContext(made.updateOwner, c); };
    run({ at: 1, open: true, stage: 'waiting' });
    yes('E13 casting first creates a record the plugins read', typeof storage.thornswoodControlsHeld === 'object' &&
      storage.thornswoodControlsHeld.movement === 'fishing' && storage.thornswoodControlsHeld.fighting === 'fishing');
    storage.thornswoodControlsHeld.fighting += ',cuffed';
    run({ at: 1, open: true, stage: 'waiting' }); run({ at: 2, open: true, stage: 'playing' });
    yes('E13 the body is held once while the line is out, and each control named (' + calls.join() + ')', calls.join() === 'off 111110100' && storage.thornswoodControlsHeld.movement === 'fishing' && storage.thornswoodControlsHeld.fighting === 'fishing,cuffed' && seen === 2);
    dead = true; run({ at: 3, open: false });
    yes('E14 a dead body is given nothing back', calls.length === 1);
    dead = false; run({ at: 3, open: false });
    yes('E15 the end gives back all but what the cuffs still hold (' + calls[1] + ')', calls[1] === 'on 101110100' && JSON.stringify(storage.thornswoodControlsHeld) === '{"fighting":"cuffed"}');
    run({ at: 4, open: true, stage: 'waiting' }); run(undefined);
    yes('E16 so does a view that is gone', calls.length === 4 && calls[3] === 'on 101110100');
    run(undefined);
    yes('E16a losing the view closes the rod and page once, even without a close packet',
      seen === 5 && pages === 5 && closed === 2);
    run({ at: 4, open: true, stage: 'waiting' });
    yes('E16b a new session can reuse the old timestamp', seen === 6 && pages === 6);
    run({ at: 5, open: true, stage: 'result' });
    run(null);
    yes('E16c a lost result closes even though the controls were already free', closed === 3 && pages === 8);
    yes('E17 the view is one session\'s and is never saved', made.isSession === true);
  }

  // The page itself.
  const p = page(), win = p.win.thornswoodFishing;
  win.setData({ open: true, stage: 'waiting', token: 'ab' });
  yes('E13 the page opens and says so', win.isOpen() && p.told.some((t) => JSON.stringify(t).indexOf('fishing:opened') >= 0));
  win.setData({ open: true, stage: 'playing', token: 'ab', game: { seed: 5, rare: false, barSize: 0.17, speed: 1, treasure: null } });
  for (let i = 0; i < 1000 && !p.lines.length; i++) { p.tick(50); }
  const sent = (p.lines[0] || '').split(' ');
  const end = F.fishingReplay(F.fishingInputs(sent[3]), { seed: 5, rare: false, barSize: 0.17, speed: 1, treasure: null });
  yes('E14 a game played out is sent once, and the server\'s replay ends where it did', sent[1] === 'finish' && sent[2] === 'ab' && !!end && p.lines.length === 1);
  win.setData({ open: true, stage: 'result', token: 'ab', caught: false, text: 'The fish escaped.' });
  win.close();
  yes('E15 Close tells the server and lets the keyboard go', p.lines[p.lines.length - 1] === '/fishing cancel' && !win.isOpen());

  // ------------------------------------------------------------ F. the wiring --
  const front = read('game/plugins/thornswood-front.js');
  yes('F1 the page is loaded, and closed with the world', front.indexOf("'thornswood-fishing.js'") > 0 && /fishing: 'thornswoodFishing'/.test(front));
  yes('F2 the rod is stood from the one press, and nothing presses the supplies a second time',
    /const fishing = [^\n]*\.fishingRod;\s*if \(fishing\) \{ fishing\.pressed\(target, base\); \}\s*\}\)\);/.test(front));
  yes('F3 the supplies wait for the server', /FISHING_SPOT_BASES\.length; i\+\+\) \{ add\(/.test(gm));
  yes('F4 /fishing and /fishingspot are routed', gm.indexOf("word === '/fishing'") > 0 && gm.indexOf("word === '/fishingspot'") > 0 && /'\/fishing', '\/fishingspot'/.test(gm));
  yes('F5 nothing of the plugin is in the repository', !fs.readdirSync(path.join(ROOT, 'game')).some((n) => /^ccBGSSSE/i.test(n)));
  const C = vm.createContext({ clog() {}, store: {},
    mp: standInEngine({ get: (a, k) => k === 'profileId' ? 1 : C.store[k], set: (a, k, v) => { C.store[k] = JSON.parse(JSON.stringify(v)); } }) });
  vm.runInContext('var RECORD_PROPERTY="r",RECORD_KEYS=["fish"],RECORD_HOLDS=[];' +
    cut(gm, '  function recordValue(actorId) {', '  function holdHere(actorId){') + ';this.big=recordBigFish;this.act=recordActivity;', C);
  C.big(ANN, 'Salmon', 9); C.big(ANN, 'Carp', 4); C.act(ANN, 'fish', 2);
  yes('F6 the biggest fish is kept, a smaller one is not, and a count leaves it', JSON.stringify(C.store.r.bigFish) === '{"name":"Salmon","weight":9}' && C.store.r.fish === 2);
  C.big(ANN, 'Cod', 12);
  yes('F7 a bigger one takes its place', C.store.r.bigFish.name === 'Cod');

  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
