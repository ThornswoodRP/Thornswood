// ---------------------------------------------------------------------------
// Thornswood: the scripted real game run (#5197).
//
// Some failures only show in the real game: the choice page that froze, the
// journal that crashed it, the launcher's Play, the load order. GitHub's
// runners have no graphics card and no Skyrim, so the real game runs on One,
// started by scripts\test\Run-RealClient.ps1, and this plugin walks it
// through a list of steps while the runner watches.
//
// IT DOES NOTHING unless the runner left a run behind. The runner writes
// Data/Platform/thornswood-test-run.json before it presses Play in the
// launcher; this plugin reads it once, deletes it so the next ordinary Play
// does not run it again, and goes through its steps. Like the mark plugin it
// also needs the site's dev answer on disk (../Profile/dev-allowed.txt), so a
// retail client never runs one even with a file planted beside it. With no
// run file this plugin reads two files at the first tick and stops.
//
// How the two talk. Everything this plugin finds goes in one line of JSON per
// event in Data/Platform/thornswood-test-results.jsonl, which the runner reads
// as it grows. What only the runner can do, a screenshot of the whole window
// (the game and our page over it) or a real key press through Windows, is an
// "ask" line with a number; the runner writes {n,ok,note} to
// Data/Platform/thornswood-test-ack.txt. A rejected key fails its step.
// Successful input means Windows accepted both events and focus checks
// passed; the following menu, message or page check must prove its effect.
//
// The steps (tests\real-client\README.md has the long form):
//   {"do":"wait","for":"menu","menu":"Main Menu","open":true}
//   {"do":"wait","for":"world"}            in a cell, no loading screen
//   {"do":"wait","for":"message","match":["thornswood-front","menu:opened"]}
//   {"do":"page","js":"<an expression>"}   true, a number or a word passes
//   {"do":"shot","name":"menu-open"}
//   {"do":"key","code":36}                 a DirectInput scan code (Escape is 1)
//   {"do":"face","what":"seat"}            closest free ordinary local seat
//   {"do":"wait","for":"furniture","enter":true}
//   {"do":"wait","for":"seated","ms":60000}
//   {"do":"face","what":"bed"}             stand before the nearest bed in the cell
//   {"do":"wait","for":"crosshair","what":"bed"}
//   {"do":"face","what":"driver","ref":"bbf6d:CFTO.esp"}  stand before that driver
//   {"do":"wait","for":"crosshair","what":"driver"}
//   {"do":"face","what":"crop","forms":["bcf48:Skyrim.esm"]}  the nearest crop plot of those bases
//   {"do":"watch","what":"activate","form":"64b3f:Skyrim.esm"}  was a press on it sent, is it picked
//   {"do":"face","what":"ref","ref":"a9d96:Skyrim.esm","out":250,"side":1}  stand before that reference
//   {"do":"refs","refs":["a9d96:Skyrim.esm"],"nodes":["DoorLeft"]}  what the game holds for each: drawn, open, loaded, its nodes
//   {"do":"refs","refs":["bbf6a:CFTO.esp"],"near":96,"up":132}  and the actor nearest each spot: sitting, its furniture, package, link
//   {"do":"weather","form":"81a:Skyrim.esm"}  force that weather here; with no form, read the one on
//   {"do":"watch","what":"bones","race":"Falmer","nodes":["NPC LoinCloth_F_04"],"ms":120000}  creatures' bones against the pelvis (#8603)
//   {"do":"racemenu","what":"all","last":{"race":"Nord","sex":1},"shots":["Orc"]}  every row of every tab, each race and sex (#9531)
//   {"do":"racemenu","what":"name","name":"Menu Check"}  what the name box holds
//   {"do":"look","as":"made"}              keep what the character looks like, RaceMenu's own save with it
//   {"do":"look","same":"made"}            it still looks like that
//   {"do":"look","what":"others","load":true}  pictures of the character as others see it
//   {"do":"look","what":"paints"}          two war paints and more, drawn on the character and on what others see
//   {"do":"look","what":"people"}          a stranger and somebody who becomes a friend, their numbers under their names (#10240)
//   {"do":"point","el":"document.querySelector('#x')","side":"left"}  the mouse onto that button, just inside that edge (#10431)
//   {"do":"wait","for":"time","ms":1500}   a pause, so a shot catches a message
//   {"do":"wait","for":"running","ms":10000}  the world kept running that long
// Any step may carry "task": <issue>; a failing one ends that test task and
// the run goes on with the next.
//   {"do":"end"}
// Each takes "timeout" in milliseconds (30000 when not given). The run stops
// at the first step that fails, after a screenshot named fail-<step>, and
// the last line says how it went.
// ---------------------------------------------------------------------------

// ------------------------------------------------------------ whose game ----
// thornswood-front.js owns the whose-game check (issue #485): the client
// settings must point at this server and the launcher's session note must be
// fresh, or every Thornswood plugin stays idle. Front publishes the check as
// globalThis.Thornswood.whoseGame, and only when it says ours. This plugin
// runs nothing until the first tick: Skyrim Platform runs every file in
// Data/Platform/Plugins in one pass and sends that tick after the pass
// (TickImpl in the fork's skyrim-platform SkyrimPlatform.cpp), so by then
// front has published the check or did not load, whichever order the files
// came in. Nothing published means idle; so does the check saying not ours.
(function (start) {
  skyrimPlatform.once('tick', function () {
    const T = globalThis.Thornswood;
    if (!T || typeof T.whoseGame !== 'function' || !T.whoseGame()) { return; }
    start();
  });
})(function () {
'use strict';

const sp = skyrimPlatform;
const fs = require('fs');

const RUN = 'Data/Platform/thornswood-test-run.json';
const OUT = 'Data/Platform/thornswood-test-results.jsonl';
const ACK = 'Data/Platform/thornswood-test-ack.txt';
const DEV = '../Profile/dev-allowed.txt';
const TIMEOUT = 30000;
const INVENTORY_TRACE_MS = 5000;

function log() {
  try { sp.printConsole('[test] ' + Array.prototype.slice.call(arguments).join(' ')); } catch (e) { }
}

// The site's dev answer first, then the run. Either missing: nothing else
// in this file runs.
try { fs.readFileSync(DEV, 'utf8'); } catch (e) { return; }
let run = null;
try { run = JSON.parse(fs.readFileSync(RUN, 'utf8')); } catch (e) { run = null; }
if (!run || !Array.isArray(run.steps) || run.steps.length === 0) { return; }
try { fs.unlinkSync(RUN); } catch (e) { log('could not delete the run file, so the next Play would run it again:', e); }

const runId = String(run.id || '');
const steps = run.steps;
const observesSeats = steps.some(s => s && (s.what === 'seat' || s.for === 'seated' || s.for === 'furniture'));

function write(obj) {
  obj.run = runId;
  obj.at = Date.now();
  try { fs.appendFileSync(OUT, JSON.stringify(obj) + '\n'); }
  catch (e) { log('could not write a result:', e); }
}

write({ t: 'start', steps: steps.length, platform: (function () { try { return sp.getPlatformVersion(); } catch (e) { return ''; } })() });
log('run', runId, 'with', steps.length, 'steps');

// ---------------------------------------------------------- what we see ----
// Menus from their events, which come at the main menu too, where update
// (and so any call into the game) does not run yet.
// When each menu last opened and last closed, as well as which are open
// now: steps run on tick, and tick does not come while a loading screen is
// up, so a Loading Menu that opened and closed between two ticks was never
// seen open (16 Nov: the trip from the hall to Whiterun, about a second).
const openMenus = {};
const menuOpenedAt = {};
const menuClosedAt = {};
// The menus that hide the world, and when one of them last opened or closed.
const WORLD_MENUS = ['Loading Menu', 'Main Menu', 'Fader Menu'];
let worldMenuAt = 0;
// TEMPORARY #6721: distinguish a late key, invisible menu and missing items
const MENU_TRACE_MS = 15000;
let packTrace = null;
function startPackTrace(now, key, nextStep) {
  if (!key || !nextStep || nextStep.do !== 'wait' || nextStep.for !== 'menu' ||
      nextStep.open === false || !['InventoryMenu', 'ContainerMenu'].includes(nextStep.menu) ||
      openMenus[nextStep.menu]) return;
  finishPackTrace('interrupted', now);
  packTrace = { i: key.i, start: now, until: now + MENU_TRACE_MS, menu: nextStep.menu,
    inputMs: null, openMs: null, visibleMs: null, dataMs: null, populatedMs: null,
    updates: 0, last: now, gap: 0 };
}
function finishPackTrace(result, now) {
  const p = packTrace;
  if (!p) return;
  packTrace = null;
  write({ t: 'inventory-timing', i: p.i, menu: p.menu, result: result, elapsedMs: now - p.start,
    inputMs: p.inputMs, openMs: p.openMs, visibleMs: p.visibleMs, dataMs: p.dataMs, populatedMs: p.populatedMs,
    updates: p.updates, longestGapMs: Math.max(p.gap, now - p.last) });
}
function samplePackTrace(now) {
  const p = packTrace;
  if (!p) return;
  if (now >= p.until) { finishPackTrace('timeout', now); return; }
  p.gap = Math.max(p.gap, now - p.last);
  p.last = now;
  p.updates++;
  if (p.openMs === null || p.populatedMs !== null) return;
  // SkyUI keeps the raw entries separately from the filtered list.
  // A loaded pack can still have no visible rows.
  const root = '_root.Menu_mc.';
  const panel = root + 'inventoryLists.';
  const list = panel + 'itemList.';
  function visible(path) {
    return sp.Ui.getBool(p.menu, path + '_visible') === true && sp.Ui.getFloat(p.menu, path + '_alpha') > 0;
  }
  try {
    if (!visible(root) || (p.menu === 'InventoryMenu' && sp.Ui.getBool(p.menu, root + '_bMenuClosing') === true)) return;
    if (p.visibleMs === null) p.visibleMs = now - p.start;
    const rows = sp.Ui.getFloat(p.menu, list + '_entryList.length');
    if (!Number.isSafeInteger(rows) || rows <= 0) return;
    if (p.dataMs === null) p.dataMs = now - p.start;
    if (!visible(panel) || !visible(list)) return;
    const count = sp.Ui.getFloat(p.menu, list + 'itemCount');
    if (Number.isSafeInteger(count) && count > 0) p.populatedMs = now - p.start;
  } catch (e) { /* The movie is not ready. Leave missing times as null. */ }
}
// END TEMPORARY #6721
sp.on('menuOpen', function (e) {
  const name = String((e && e.name) || '');
  openMenus[name] = true;
  menuOpenedAt[name] = Date.now();
  if (WORLD_MENUS.indexOf(name) >= 0) { worldMenuAt = menuOpenedAt[name]; }
  if (packTrace) {
    const now = menuOpenedAt[name];
    if (now >= packTrace.until) finishPackTrace('timeout', now);
    else if (WORLD_MENUS.includes(name) || (name === packTrace.menu && packTrace.openMs !== null)) {
      finishPackTrace('interrupted', now);
    } else if (name === packTrace.menu) packTrace.openMs = now - packTrace.start;
  }
  write({ t: 'menu', name: name, open: true });
});
sp.on('menuClose', function (e) {
  const name = String((e && e.name) || '');
  delete openMenus[name];
  menuClosedAt[name] = Date.now();
  if (WORLD_MENUS.indexOf(name) >= 0) { worldMenuAt = menuClosedAt[name]; }
  if (packTrace && name === packTrace.menu) {
    finishPackTrace(menuClosedAt[name] >= packTrace.until ? 'timeout' : 'closed', menuClosedAt[name]);
  }
  write({ t: 'menu', name: name, open: false });
});

// In the world: read on update, which only runs once there is a game.
// The steps run on tick, where a call into the game is refused ("can't be
// called in this context"), so what a step needs from the game is read or
// done here and left for the step to pick up.
let inWorld = false;
// When update last set inWorld. Update does not run while a loading screen
// is up, so inWorld still says what the last update before a door saw: on
// 29 Nov (Dev, build-1.3.152) a world wait 6 ms after Warmaiden's door
// passed with the Fader Menu open, and the forge was looked for in a cell
// still loading. A step takes the world only from an update that came after
// the last of those menus opened or closed, and only while none is open.
let inWorldAt = 0;
function worldNow() {
  return inWorld && inWorldAt > worldMenuAt && !WORLD_MENUS.some(function (m) { return !!openMenus[m]; });
}
let crosshairSeat = '';
let facedSeat = 0, furnitureEpoch = 0, furnitureState = null;
let seatObservation = null, seatPress = null, seatExitPress = null, seatHold = null, confirmedSeatEntry = null;
const furnitureEvents = [];
let crosshairBed = '';     // the bed under the crosshair now, or ''
let crosshairDriver = '';  // the carriage or ferry driver under it, or ''
let faceAsked = '';        // what a face step wants stood before
let faceRef = '';          // the reference it names, "<id>:<plugin>", for a driver or a seat
let faceOther = false;     // "other": pass over what an earlier face step stood before
let faceOut = 0, faceSide = 1; // a ref face step's distance and side (#7480)
let faceAcross = false;    // some gates' leaves run along their facing, so stand across it (#8752)
let faceStay = false, faceUp = 0; // a ref face step that only turns, and how high above the reference it looks (#7480)
const facedIds = [];       // every reference a face step has stood before, by form id
let faceDone = null;       // { ok, note } once the update has done it
let faceTry = null;        // the bed and the spots beside it still to try
let faceMove = null;       // a ref face step's move, until the character stands on its spot (#7480)
let cellName = '';         // the name of the cell the character is in
let gearAsk = null;        // an equip or sheathe step's work for update
let gearDone = null;       // { ok, note } once update has done it
let stacksAsk = null;      // a stacks step's forms, for update to read
let stacksDone = null;     // { ok, note } once update has read them
let refsAsk = null;        // a refs step's references, for update to read (#7480)
let refsDone = null;       // { ok, note } once update has read them
let skyAsk = null;         // a weather step, for update to force or read (#9497)
let skyDone = null;        // { ok, note } once update has it
const moves = [];          // { t, z, sprint, drawn } a frame, for watch steps
let faceForms = [];        // a crop face step's bases, "<id>:<plugin>" (#7472)
let facedCrop = 0;         // the crop plot a face step stood before, by form id
const presses = [];        // { at, ref } activations this game sent, the character's own
let cropAsk = null;        // a watch of a press on the crop: the form it counts in the pack
let cropRead = null;       // { at, harvested, crosshair, onCrop, count } read on update
let bonesAsk = null;       // a watch of creatures' bones (#8603): the step, read on every update
let bonesSeen = {};        // per actor, by form id: what the watch has read of it
let bonesState = null;     // the watch's own counts: rows and shots written
const animSeen = {};       // per actor, by form id: the last animation events the game sent for it (#8603)
let faceName = '';         // an actor face step's name, when it names no reference (#9552)
let facedActor = 0;        // the actor an actor face step stood before, by form id (#9552)
const hits = [];           // the character's own blows as the game reported them, for a hit watch (#9552)
const healthSeen = [];     // the faced actor's health on each update, in a run with a hit watch (#9552)
const watchesHits = steps.some(function (s) { return s && s.do === 'watch' && s.what === 'hit'; });
function isBed(ref) {
  const T = globalThis.Thornswood;
  return !!(T && typeof T.isBedRef === 'function' && T.isBedRef(ref));
}
function isSeat(ref) {
  try {
    const base = ref && ref.getBaseObject();
    return !!(base && base.getType() === 40 && /\b(chair|bench|stool)\b/i.test(String(base.getName() || '')) &&
      !isBed(ref) && typeof sp.getWorkbenchType === 'function' && sp.getWorkbenchType(base.getFormID()) === 0 &&
      typeof ref.isFurnitureInUse === 'function' && ref.isFurnitureInUse(false) === false);
  } catch (e) { return false; }
}
function noteFurniture(e, enter) {
  if (!observesSeats) { return; }
  let id = 0;
  try { id = e.target ? e.target.getFormID() >>> 0 : 0; } catch (err) { log('seat event target is unavailable:', err); }
  furnitureState = { epoch: ++furnitureEpoch, ref: id, enter: enter, at: Date.now() };
  furnitureEvents.push(furnitureState);
  if (furnitureEvents.length > 32) { furnitureEvents.shift(); }
}
function refName(ref) {
  let id = 0, name = '';
  try { id = ref.getFormID(); } catch (e) { log('could not read a reference id:', e); }
  try { const b = ref.getBaseObject(); name = b ? String(b.getName() || '') : ''; } catch (e) { log('could not read a reference name:', e); }
  return (id >>> 0).toString(16) + (name ? ' "' + name + '"' : '');
}
// Stand beside the nearest bed in the cell, turned to it and looking down at
// it, as somebody walks up to a bed to use it. 40 is kFurniture.
//
// Where beside it is measured, not guessed: a bed stands against a wall on
// some sides, and which of its sides are free differs bed to bed. So the
// spots on its four sides, 45 units clear of its bounds (GetWidth along its
// own x, GetLength along its own y), are tried in turn, nearest to the
// character first, and the first from which the crosshair lands on that bed
// is the one. The camera goes to first person so the crosshair is the eyes'
// line. Each spot gets FACE_LOOK_MS before the crosshair is read, and every
// spot that does not see the bed is said in the step's note.
const FACE_LOOK_MS = 400;
const EYE_HEIGHT = 115;
// What a face step can stand before: the reference types searched, which of
// them count, and the height on it the eyes look at. A bed's is the top of
// the mattress and the character stands on the bed's floor; a door's and a
// seam's is their middle, from the floor the character is on (a seam sits on
// a wall, so its own height is no floor).
const FACE_KINDS = {
  seat: { types: [40], is: isSeat, standOnRef: true, aim: function (h) { return Math.min(60, h * 0.6); } },
  bed: { types: [40], is: function (r) { return isBed(r); }, standOnRef: true, aim: function (h) { return Math.min(60, h * 0.6); } },
  // A door is stood before within reach of its own spot, not off its
  // bounds: a mine's load door ("Passage", 2de23) is about 1200 units across
  // with its rock frame, so the spots 45 units clear of that were all in the
  // cliff, and the game left the character where it stood for each (#4549,
  // 29 Nov). Where the character already stands is tried too.
  door: { types: [29], is: function () { return true; }, standOnRef: false, aim: function () { return 100; }, reach: 45 },
  vein: { types: [40, 24], is: function (r) { const b = r.getBaseObject(); return !!b && /vein/i.test(String(b.getName() || '')); }, standOnRef: false, aim: function (h) { return h * 0.5; } },
  // A smith's forge is furniture named for it; the run turns to one to open
  // its recipes for the news pictures.
  forge: { types: [40], is: function (r) { const b = r.getBaseObject(); return !!b && /forge/i.test(String(b.getName() || '')); }, standOnRef: false, aim: function (h) { return h * 0.5; } },
  // A notice board is the server's own reference of the content plugin's
  // board (BOARD_BASE_DESC in the gamemode), stood in the open where it may
  // be in the cell beside the character's, so it is looked for around the
  // character rather than in its cell.
  // A crop plot (#7472): the nearest placed reference, within 4000 units, of
  // any of the bases the step names ("forms"), since a farm runs across the
  // cell lines around the character.
  crop: { find: function (pc) {
    let best = null, bestD = Infinity;
    faceForms.forEach(function (desc) {
      const base = formOfDesc(desc);
      const ref = base ? closestOfType(base, pc, 4000) : null;
      if (!ref || (faceOther && facedIds.indexOf(ref.getFormID() >>> 0) >= 0)) { return; }
      const d = Math.hypot(ref.getPositionX() - pc.getPositionX(), ref.getPositionY() - pc.getPositionY());
      if (d < bestD) { bestD = d; best = ref; }
    });
    return best;
  }, standOnRef: false, aim: function (h) { return h * 0.5; } },
  board: { find: function (pc) {
    const base = sp.Game.getFormFromFile(0x593b, 'Thornswood-Content.esp');
    return base ? closestOfType(base, pc, 4000) : null;
  }, standOnRef: false, aim: function (h) { return h * 0.5; } }
};
// The nearest placed reference of a base within a radius of a reference.
// Papyrus's Game.FindClosestReferenceOfTypeFromRef is not a native, only
// FindClosestReferenceOfType at the reference's position, so Skyrim Platform
// has no findClosestReferenceOfTypeFromRef (#7090); this is what it does.
function closestOfType(base, from, radius) {
  return sp.Game.findClosestReferenceOfType(base, from.getPositionX(), from.getPositionY(), from.getPositionZ(), radius);
}
// A record by plugin, "<id>:<plugin>", or null when this load order has none.
function formOfDesc(desc) {
  const m = /^([0-9a-f]{1,8}):(.+\.es[mpl])$/i.exec(String(desc || ''));
  if (!m) { return null; }
  try { return sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]) || null; } catch (e) { return null; }
}
function faceStart(what) {
  const kind = FACE_KINDS[what];
  if (!kind) { return { ok: false, note: 'cannot face a ' + what }; }
  const pc = sp.Game.getPlayer();
  const cell = pc ? pc.getParentCell() : null;
  if (!cell) { return { ok: false, note: 'not in a cell' }; }
  const T = globalThis.Thornswood;
  if (what === 'bed' && (!T || typeof T.isBedRef !== 'function')) { return { ok: false, note: 'thornswood-front.js shares no isBedRef, so this build cannot tell a bed' }; }
  if (what === 'seat') {
    facedSeat = 0;
    if (!T || typeof T.isBedRef !== 'function' || typeof sp.getWorkbenchType !== 'function') {
      return { ok: false, note: 'seat verification needs the bed classifier and native getWorkbenchType' };
    }
    if (typeof pc.getSitState !== 'function' || typeof pc.getFurnitureReference !== 'function' ||
        pc.getSitState() !== 0 || pc.getFurnitureReference()) {
      return { ok: false, note: 'seat verification must start standing outside furniture' };
    }
  }
  const px = pc.getPositionX(), py = pc.getPositionY(), pz = pc.getPositionZ();
  let best = null, bestD = Infinity, beds = 0, n = 0;
  // A seat named by its placed reference is that one, whatever its name: a
  // jarl's throne is no chair, bench or stool to isSeat (#7468, the Windhelm
  // throne 94124:Skyrim.esm). It must be loaded in the character's cell and
  // free.
  if (what === 'seat' && faceRef) {
    const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(faceRef);
    if (!m) { return { ok: false, note: 'a seat step names its reference as <id>:<plugin>, not ' + JSON.stringify(faceRef) }; }
    const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
    const ref = form ? sp.ObjectReference.from(form) : null;
    const refCell = ref ? ref.getParentCell() : null;
    if (!ref || !refCell || (refCell.getFormID() >>> 0) !== (cell.getFormID() >>> 0)) { return { ok: false, note: 'seat ' + faceRef + ' is not loaded in the character\'s cell' }; }
    if (typeof ref.isFurnitureInUse !== 'function' || ref.isFurnitureInUse(false) !== false) { return { ok: false, note: 'seat ' + faceRef + ' is in use' }; }
    n = 1; beds = 1; best = ref;
    bestD = Math.hypot(ref.getPositionX() - px, ref.getPositionY() - py, (ref.getPositionZ() - pz) * 2);
  } else if (kind.find) {
    const ref = kind.find(pc);
    n = ref ? 1 : 0;
    if (ref && !(faceOther && facedIds.indexOf(ref.getFormID() >>> 0) >= 0)) {
      beds = 1; best = ref;
      bestD = Math.hypot(ref.getPositionX() - px, ref.getPositionY() - py, (ref.getPositionZ() - pz) * 2);
    }
  }
  (what === 'seat' && faceRef ? [] : kind.types || []).forEach(function (type) {
    const count = cell.getNumRefs(type);
    n += count;
    for (let i = 0; i < count; i++) {
      const ref = cell.getNthRef(i, type);
      if (!ref || !kind.is(ref)) { continue; }
      // A seam the first spell of mining emptied is still a seam, so the
      // second spell asks for another one (#4549).
      if (faceOther && facedIds.indexOf(ref.getFormID() >>> 0) >= 0) { continue; }
      beds++;
      const d = Math.hypot(ref.getPositionX() - px, ref.getPositionY() - py, (ref.getPositionZ() - pz) * 2);
      if (d < bestD) { bestD = d; best = ref; }
    }
  });
  if (!best) { return { ok: false, note: 'no ' + what + (faceOther ? ' not stood before already' : '') + ' among the ' + n + (what === 'bed' ? ' furniture' : ' references looked at') + (kind.find ? ' within 4000 units' : ' in this cell') }; }
  facedIds.push(best.getFormID() >>> 0);
  const bx = best.getPositionX(), by = best.getPositionY(), bz = best.getPositionZ();
  const h = best.getAngleZ() * Math.PI / 180;
  // The bed's own axes on the ground: y is where its heading points
  // (0 is north, clockwise), x is to its right.
  const ax = { x: Math.cos(h), y: -Math.sin(h) }, ay = { x: Math.sin(h), y: Math.cos(h) };
  const halfW = kind.reach || (Number(best.getWidth()) || 100) / 2, halfL = kind.reach || (Number(best.getLength()) || 200) / 2;
  const floor = kind.standOnRef ? bz : pz;
  const top = floor + kind.aim(Number(best.getHeight()) || 100) + (kind.standOnRef ? 0 : bz - floor);
  const spots = [
    { side: 'right', x: bx + ax.x * (halfW + 45), y: by + ax.y * (halfW + 45) },
    { side: 'left', x: bx - ax.x * (halfW + 45), y: by - ax.y * (halfW + 45) },
    { side: 'foot', x: bx - ay.x * (halfL + 45), y: by - ay.y * (halfL + 45) },
    { side: 'head', x: bx + ay.x * (halfL + 45), y: by + ay.y * (halfL + 45) }
  ].concat(kind.reach && Math.hypot(bx - px, by - py) <= 2 * (kind.reach + 45) ? [{ side: 'where it stood', x: px, y: py }] : []).sort(function (p, q) { return Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py); });
  try { sp.Game.forceFirstPerson(); } catch (e) { log('could not go to first person:', e); }
  faceTry = { what: what, bed: best, name: refName(best), beds: beds, off: Math.round(bestD), bx: bx, by: by, bz: floor, top: top, spots: spots, k: -1, at: 0, missed: [] };
  return null;
}
// One look per update: put the character on the next spot, or read whether
// the crosshair found the bed from the spot it was put on.
function faceStep() {
  const f = faceTry, now = Date.now();
  if (f.k >= 0 && now - f.at < FACE_LOOK_MS) { return null; }
  if (f.k >= 0) {
    let on = '';
    try { const r = sp.Game.getCurrentCrosshairRef(); on = r ? refName(r) : ''; } catch (e) { log('could not read the crosshair:', e); }
    if (on === f.name) {
      if (f.what === 'seat') { facedSeat = f.bed.getFormID() >>> 0; }
      if (f.what === 'crop') { facedCrop = f.bed.getFormID() >>> 0; }
      faceTry = null;
      return { ok: true, note: 'before ' + f.what + ' ' + f.name + ' from its ' + f.spots[f.k].side + ', ' + f.beds + ' ' + f.what + '(s) in the cell, it was ' + f.off + ' units off' + (f.missed.length ? '; not from ' + f.missed.join(', ') : '') };
    }
    let stood = '';
    try { const p = sp.Game.getPlayer(); stood = ', stood at ' + Math.round(p.getPositionX()) + ',' + Math.round(p.getPositionY()) + ',' + Math.round(p.getPositionZ()) + ' for ' + Math.round(f.spots[f.k].x) + ',' + Math.round(f.spots[f.k].y) + ',' + Math.round(f.bz); } catch (e) { stood = ''; }
    f.missed.push(f.spots[f.k].side + ' (' + (on || 'nothing') + ' under the crosshair' + stood + ')');
  }
  f.k++;
  if (f.k >= f.spots.length) {
    faceTry = null;
    return { ok: false, note: f.what + ' ' + f.name + ' at ' + Math.round(f.bx) + ',' + Math.round(f.by) + ', ' + f.off + ' units off, was under the crosshair from none of its sides: ' + f.missed.join(', ') };
  }
  const pc = sp.Game.getPlayer(), s = f.spots[f.k];
  pc.setPosition(s.x, s.y, f.bz);
  const dist = Math.hypot(f.bx - s.x, f.by - s.y) || 1;
  // Papyrus angles are degrees. Heading 0 is north (+y), turning clockwise;
  // a positive x looks down, here from the eyes to the top of the bed.
  pc.setAngle(Math.atan2(f.bz + EYE_HEIGHT - f.top, dist) * 180 / Math.PI, 0, Math.atan2(f.bx - s.x, f.by - s.y) * 180 / Math.PI);
  f.at = now;
  return null;
}
// Stand 100 units out from the driver the step names, on the side the
// person is on, turned to him and looking level, as somebody walks up to
// talk to him (#4581). He is named by his placed reference, because a
// driver stands outside, where the nearest person in the cell is as likely
// a guard.
function isDriver(ref) {
  const T = globalThis.Thornswood;
  return !!(T && typeof T.isRideDriverRef === 'function' && T.isRideDriverRef(ref));
}
function faceDriver(desc) {
  const pc = sp.Game.getPlayer();
  if (!pc || !pc.getParentCell()) { return { ok: false, note: 'not in a cell' }; }
  const T = globalThis.Thornswood;
  if (!T || typeof T.isRideDriverRef !== 'function') { return { ok: false, note: 'thornswood-front.js shares no isRideDriverRef, so this build cannot tell a driver' }; }
  const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(desc || ''));
  if (!m) { return { ok: false, note: 'a driver step names his reference as <id>:<plugin>, not ' + JSON.stringify(desc) }; }
  const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
  const ref = form ? sp.ObjectReference.from(form) : null;
  if (!ref) { return { ok: false, note: 'no reference ' + desc + ' in this load order' }; }
  // A form is a new object at every call, so they are told apart by id. An
  // interior has no world space, and then the cell is the place.
  const cell = ref.getParentCell();
  if (!cell) { return { ok: false, note: 'driver ' + refName(ref) + ' is not loaded, so he is not near the character' }; }
  const wsOf = function (r) { const w = r.getWorldSpace(); return w ? w.getFormID() >>> 0 : 0; };
  if (wsOf(ref) !== wsOf(pc) || (!wsOf(pc) && (cell.getFormID() >>> 0) !== (pc.getParentCell().getFormID() >>> 0))) {
    return { ok: false, note: 'driver ' + refName(ref) + ' is not where the character is' };
  }
  if (!isDriver(ref)) { return { ok: false, note: refName(ref) + ' is not a driver to thornswood-front.js, so E on him is not taken' }; }
  const px = pc.getPositionX(), py = pc.getPositionY();
  const bx = ref.getPositionX(), by = ref.getPositionY(), bz = ref.getPositionZ();
  const dx = px - bx, dy = py - by, len = Math.hypot(dx, dy) || 1;
  const sx = bx + dx / len * 100, sy = by + dy / len * 100;
  pc.setPosition(sx, sy, bz);
  pc.setAngle(0, 0, Math.atan2(bx - sx, by - sy) * 180 / Math.PI);
  return { ok: true, note: 'before driver ' + refName(ref) + ', he was ' + Math.round(len) + ' units off' };
}
// Stand "out" units (250 when not given) from the reference the step names,
// along its own facing, on the side "side" says (1 in front, -1 behind),
// or along its local X axis with "across" (1 right, -1 left) for a model
// like Windhelm's gate whose leaves run along Y (#8752),
// turned to it and looking level (#7480). It is named as <id>:<plugin> and
// may be anywhere in the character's world space, or in its cell indoors: a persistent reference,
// like a town's gate, is in memory before its cell is loaded, and the move
// is what loads it. Papyrus angles are degrees, heading 0 north (+y),
// turning clockwise.
//
// The turn waits for the move to land (#7480). On 6 Dec the move to the
// Helgen north gate, 2,800 units off, needed a loading screen, and the turn
// was asked in the same update: 7 s later the game had the character where
// it stood before, and the server had sent it no teleport (skyrim-platform.log
// holds only /tp's and the keep door's), so the game's own move was undone in
// the game. A bed's or a driver's move, inside the loaded cells, landed with
// the turn in the same update. So the turn is asked once the character
// stands on the spot, and the step names where it stands; a move that never
// lands fails the step at its timeout with that reading.
const FACE_LANDED = 64;
function faceNamedRef(desc, out, side, across) {
  if (faceMove) { return faceMoveStep(); }
  const pc = sp.Game.getPlayer();
  if (!pc || !pc.getParentCell()) { return { ok: false, note: 'not in a cell' }; }
  const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(desc || ''));
  if (!m) { return { ok: false, note: 'a ref step names its reference as <id>:<plugin>, not ' + JSON.stringify(desc) }; }
  const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
  const ref = form ? sp.ObjectReference.from(form) : null;
  if (!ref) { return { ok: false, note: 'no reference ' + desc + ' in this load order' }; }
  // An interior has no world space, and then the cell is the place: a door
  // of the creation cellar is stood before from inside the cellar.
  const wsOf = function (r) { const w = r.getWorldSpace(); return w ? w.getFormID() >>> 0 : 0; };
  const cellOf = function (r) { const c = r.getParentCell(); return c ? c.getFormID() >>> 0 : 0; };
  if (wsOf(ref) !== wsOf(pc) || (!wsOf(pc) && (!cellOf(ref) || cellOf(ref) !== cellOf(pc)))) {
    return { ok: false, note: refName(ref) + ' is not in the world space or the cell the character is in' };
  }
  const d = Number(out) > 0 ? Number(out) : 250;
  const k = Number(side) < 0 ? -1 : 1;
  const h = (ref.getAngleZ() + (across ? 90 : 0)) * Math.PI / 180;
  const bx = ref.getPositionX(), by = ref.getPositionY(), bz = ref.getPositionZ();
  const sx = bx + Math.sin(h) * d * k, sy = by + Math.cos(h) * d * k;
  const where = across ? (k > 0 ? 'right' : 'left') : (k > 0 ? 'in front' : 'behind');
  const was = Math.round(Math.hypot(pc.getPositionX() - bx, pc.getPositionY() - by));
  pc.setPosition(sx, sy, bz + 10);
  faceMove = { sx: sx, sy: sy, sz: bz + 10, heading: Math.atan2(bx - sx, by - sy) * 180 / Math.PI, stood: '',
               note: 'before ' + refName(ref) + ', ' + d + ' units ' + where + ', it was ' + was + ' units off' };
  return null;
}
// Each update after the move: once the character is in the world and on the
// move's spot, turn it to the reference and pass.
function faceMoveStep() {
  const m = faceMove, pc = sp.Game.getPlayer();
  if (!pc || !inWorld) { return null; }
  const x = pc.getPositionX(), y = pc.getPositionY(), z = pc.getPositionZ();
  const off = Math.round(Math.hypot(x - m.sx, y - m.sy));
  m.stood = 'stands at ' + Math.round(x) + ',' + Math.round(y) + ',' + Math.round(z) + ', ' + off + ' units from the spot ' +
    Math.round(m.sx) + ',' + Math.round(m.sy) + ',' + Math.round(m.sz);
  if (off > FACE_LANDED) { return null; }
  let heading = m.heading, pitch = 0;
  if (m.actor) {
    // An actor may have moved while the character was moved (#9552).
    const a = sp.Actor.from(sp.Game.getFormEx(m.actor));
    if (a) {
      const ax = a.getPositionX(), ay = a.getPositionY();
      const flat = Math.hypot(ax - x, ay - y);
      heading = Math.atan2(ax - x, ay - y) * 180 / Math.PI;
      pitch = Math.atan2(z + EYE_HEIGHT - (a.getPositionZ() + m.up), flat) * 180 / Math.PI;
      m.stood += ', it ' + Math.round(flat) + ' units off, pitch ' + Math.round(pitch);
    }
  }
  pc.setAngle(pitch, 0, heading);
  faceMove = null;
  return { ok: true, note: m.note + ', ' + m.stood };
}
// Turn the character where it stands to look at the reference the step names,
// "up" units above its own spot, without moving it (#7480). A move of the
// character to the Helgen gate on 6 Dec did not land, and a picture of the
// gate is what is missing: the game holds the gate whole, and no shot has yet
// had it in view. Papyrus angles are degrees: heading 0 north (+y), turning
// clockwise, and a positive pitch looks down.
function turnToRef(desc, up) {
  const pc = sp.Game.getPlayer();
  if (!pc || !pc.getParentCell()) { return { ok: false, note: 'not in a cell' }; }
  const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(desc || ''));
  if (!m) { return { ok: false, note: 'a ref step names its reference as <id>:<plugin>, not ' + JSON.stringify(desc) }; }
  const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
  const ref = form ? sp.ObjectReference.from(form) : null;
  if (!ref) { return { ok: false, note: 'no reference ' + desc + ' in this load order' }; }
  const wsOf = function (r) { const w = r.getWorldSpace(); return w ? w.getFormID() >>> 0 : 0; };
  if (!wsOf(ref) || wsOf(ref) !== wsOf(pc)) { return { ok: false, note: refName(ref) + ' is not in the world space the character is in' }; }
  const sx = pc.getPositionX(), sy = pc.getPositionY(), eye = pc.getPositionZ() + EYE_HEIGHT;
  const bx = ref.getPositionX(), by = ref.getPositionY(), bz = ref.getPositionZ() + (Number(up) || 0);
  const flat = Math.hypot(bx - sx, by - sy);
  const heading = Math.atan2(bx - sx, by - sy) * 180 / Math.PI;
  const pitch = Math.atan2(eye - bz, flat) * 180 / Math.PI;
  pc.setAngle(pitch, 0, heading);
  return { ok: true, note: 'turned to ' + refName(ref) + ', ' + Math.round(flat) + ' units off, heading ' + Math.round((heading + 360) % 360) + ', pitch ' + Math.round(pitch) };
}
// Stand "out" units (90 when not given) from an actor, on the side the
// character is on, turned to it and looking at "up" units above its feet (90
// when not given), in first person so the crosshair is the eyes' line, as
// somebody squares up to strike it (#9552). The actor is named by its placed
// reference "<id>:<plugin>" (Jonna, 1aa62:Skyrim.esm), or by "name": the
// nearest living actor in the character's cell whose base name holds it,
// which is how a creature /spawn made is found. The move waits to land as a
// ref step's does, and the turn is taken then, at where the actor stands by
// that time, since it may have moved. A hit watch after it reads this
// actor's health.
function faceActor(desc, name, out, up) {
  if (faceMove) { return faceMoveStep(); }
  const pc = sp.Game.getPlayer();
  const cell = pc ? pc.getParentCell() : null;
  if (!cell) { return { ok: false, note: 'not in a cell' }; }
  let ac = null;
  if (desc) {
    const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(desc));
    if (!m) { return { ok: false, note: 'an actor step names its reference as <id>:<plugin>, not ' + JSON.stringify(desc) }; }
    const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
    const ref = form ? sp.ObjectReference.from(form) : null;
    ac = ref ? sp.Actor.from(ref) : null;
    if (!ac) { return { ok: false, note: 'no actor ' + desc + ' in this load order' }; }
    const c = ac.getParentCell();
    if (!c || (c.getFormID() >>> 0) !== (cell.getFormID() >>> 0)) {
      return { ok: false, note: refName(ac) + ' is not in the cell the character is in' + (cellName ? ', ' + cellName : '') };
    }
  } else {
    const want = String(name || '').toLowerCase();
    if (!want) { return { ok: false, note: 'an actor step names a reference or a name' }; }
    const px = pc.getPositionX(), py = pc.getPositionY();
    let bestD = Infinity;
    const n = cell.getNumRefs(62);
    for (let i = 0; i < n; i++) {
      const r = cell.getNthRef(i, 62);
      const a = r ? sp.Actor.from(r) : null;
      if (!a || (a.getFormID() >>> 0) === 0x14 || a.isDead()) { continue; }
      const b = a.getBaseObject();
      if (String(b ? b.getName() || '' : '').toLowerCase().indexOf(want) < 0) { continue; }
      const d = Math.hypot(a.getPositionX() - px, a.getPositionY() - py);
      if (d < bestD) { bestD = d; ac = a; }
    }
    if (!ac) { return { ok: false, note: 'no living ' + name + ' in ' + (cellName || 'the cell the character is in') }; }
  }
  if (ac.isDead()) { return { ok: false, note: refName(ac) + ' is dead' }; }
  const d = Number(out) > 0 ? Number(out) : 90;
  const above = Number(up) > 0 ? Number(up) : 90;
  const px = pc.getPositionX(), py = pc.getPositionY();
  const ax = ac.getPositionX(), ay = ac.getPositionY(), az = ac.getPositionZ();
  const len = Math.hypot(px - ax, py - ay) || 1;
  const sx = ax + (px - ax) / len * d, sy = ay + (py - ay) / len * d;
  try { sp.Game.forceFirstPerson(); } catch (e) { log('could not go to first person:', e); }
  pc.setPosition(sx, sy, az + 10);
  facedActor = ac.getFormID() >>> 0;
  healthSeen.length = 0; // Each approach needs its own baseline, even for the same actor.
  faceMove = { sx: sx, sy: sy, sz: az + 10, heading: Math.atan2(ax - sx, ay - sy) * 180 / Math.PI, stood: '',
               actor: facedActor, up: above,
               note: 'before ' + refName(ac) + ', ' + d + ' units off, it was ' + Math.round(len) + ' units off, health ' +
                 Math.round(ac.getActorValue('Health') * 10) / 10 };
  return null;
}
// What the game holds for each reference a refs step names (#7480): whether
// it is disabled, its open state (a door's: 0 none, 1 open, 2 opening, 3
// closed, 4 closing), whether its 3D is loaded, deleted, locked, its base,
// spot, angle, scale and distance, with what is under the crosshair and where
// the character stands. A measurement: written as one {"t":"refs",...} line
// and passed, so a reference that cannot be read is a row that says why.
// What the game says an actor is doing (#8934), for a refs row: its sit
// state (0 not sitting, 2 wants to sit, 3 sitting, 4 wants to stand), the
// furniture it uses, the AI package it runs, its linked reference (a coach
// driver's package seats him on his) and whether its AI is on. Nothing for a
// reference that is not an actor.
function actorState(ref) {
  let ac = null;
  try { ac = sp.Actor.from(ref); } catch (e) { return { actor: 'threw: ' + e }; }
  if (!ac) { return {}; }
  const read = function (fn) { try { const v = fn(); return v === undefined ? null : v; } catch (e) { return 'threw: ' + e; } };
  const idOf = function (f) { return f && typeof f === 'object' ? (read(function () { return f.getFormID(); }) >>> 0).toString(16) : (f === null ? '' : f); };
  return {
    sit: read(function () { return ac.getSitState(); }),
    furniture: idOf(read(function () { return ac.getFurnitureReference(); })),
    package: idOf(read(function () { return ac.getCurrentPackage(); })),
    linked: idOf(read(function () { return ac.getLinkedRef(null); })),
    ai: read(function () { return ac.isAIEnabled(); })
  };
}
function readRefs(pc, s) {
  const read = function (fn) { try { const v = fn(); return v === undefined ? null : v; } catch (e) { return 'threw: ' + e; } };
  const round = function (v) { return typeof v === 'number' ? Math.round(v) : v; };
  const px = pc.getPositionX(), py = pc.getPositionY(), pz = pc.getPositionZ();
  const rows = [];
  const list = Array.isArray(s.refs) ? s.refs : [];
  for (let i = 0; i < list.length; i++) {
    const desc = String(list[i]);
    const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(desc);
    if (!m) { return { ok: false, note: 'a refs step names its references as <id>:<plugin>, not ' + JSON.stringify(desc) }; }
    const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
    const ref = form ? sp.ObjectReference.from(form) : null;
    if (!ref) { rows.push({ ref: desc, found: false }); continue; }
    const base = read(function () { return ref.getBaseObject(); });
    const x = read(function () { return ref.getPositionX(); }), y = read(function () { return ref.getPositionY(); });
    const z = read(function () { return ref.getPositionZ(); });
    rows.push(Object.assign({
      ref: desc, found: true, id: (read(function () { return ref.getFormID(); }) >>> 0).toString(16),
      base: base && typeof base === 'object' ? (read(function () { return base.getFormID(); }) >>> 0).toString(16) : null,
      name: base && typeof base === 'object' ? String(read(function () { return base.getName(); }) || '') : '',
      disabled: read(function () { return ref.isDisabled(); }),
      open: read(function () { return ref.getOpenState(); }),
      loaded: read(function () { return ref.is3DLoaded(); }),
      deleted: read(function () { return ref.isDeleted(); }),
      locked: read(function () { return ref.isLocked(); }),
      scale: read(function () { return ref.getScale(); }),
      pos: [round(x), round(y), round(z)],
      angle: [round(read(function () { return ref.getAngleX(); })), round(read(function () { return ref.getAngleY(); })), round(read(function () { return ref.getAngleZ(); }))],
      cell: read(function () { const c = ref.getParentCell(); return c ? (c.getFormID() >>> 0).toString(16) : ''; }),
      dist: typeof x === 'number' && typeof y === 'number' && typeof z === 'number' ? Math.round(Math.hypot(x - px, y - py, z - pz)) : null
    }, actorState(ref)));
    // The actor nearest the reference's spot, `up` units above it, within
    // `near` units (#8934: who stands where the server seats a coach driver,
    // and whether the game has him in the seat). Whoever it is: the placed
    // reference this game took for the server's NPC, or a copy it spawned
    // (an id from ff000000 up), which has none of the placed one's links.
    if (Number(s.near) > 0 && typeof x === 'number' && typeof y === 'number' && typeof z === 'number') {
      const at = [x, y, z + (Number(s.up) || 0)];
      const ac = read(function () { return sp.Game.findClosestActor(at[0], at[1], at[2], Number(s.near)); });
      const row = rows[rows.length - 1];
      if (!ac || typeof ac !== 'object') { row.nearest = null; } else {
        const ax = read(function () { return ac.getPositionX(); }), ay = read(function () { return ac.getPositionY(); });
        const az = read(function () { return ac.getPositionZ(); });
        const nb = read(function () { return ac.getBaseObject(); });
        row.nearest = Object.assign({
          id: (read(function () { return ac.getFormID(); }) >>> 0).toString(16),
          base: nb && typeof nb === 'object' ? (read(function () { return nb.getFormID(); }) >>> 0).toString(16) : null,
          name: nb && typeof nb === 'object' ? String(read(function () { return nb.getName(); }) || '') : '',
          pos: [round(ax), round(ay), round(az)],
          angle: [round(read(function () { return ac.getAngleX(); })), round(read(function () { return ac.getAngleY(); })), round(read(function () { return ac.getAngleZ(); }))],
          off: typeof ax === 'number' && typeof ay === 'number' && typeof az === 'number' ? Math.round(Math.hypot(ax - at[0], ay - at[1], az - at[2])) : null
        }, actorState(ac));
      }
    }
    // Named nodes of its 3D (#7480: a gate's two leaves, DoorLeft and
    // DoorRight, against the frame they hang in): whether the node is there,
    // its scale, and its spot in the world and in its parent, as the game's
    // own NetImmerse reads them. Only once the 3D is loaded, when there is a
    // node to read.
    if (Array.isArray(s.nodes) && rows[rows.length - 1].loaded === true) {
      const N = sp.NetImmerse;
      rows[rows.length - 1].nodes = s.nodes.map(function (nm) {
        const n = String(nm);
        if (!N) { return { node: n, has: 'no NetImmerse in this platform' }; }
        const has = read(function () { return N.hasNode(ref, n, false); });
        if (has !== true) { return { node: n, has: has }; }
        return {
          node: n, has: true,
          scale: read(function () { return Math.round(N.getNodeScale(ref, n, false) * 1000) / 1000; }),
          world: [round(read(function () { return N.getNodeWorldPositionX(ref, n, false); })), round(read(function () { return N.getNodeWorldPositionY(ref, n, false); })), round(read(function () { return N.getNodeWorldPositionZ(ref, n, false); }))],
          local: [round(read(function () { return N.getNodeLocalPositionX(ref, n, false); })), round(read(function () { return N.getNodeLocalPositionY(ref, n, false); })), round(read(function () { return N.getNodeLocalPositionZ(ref, n, false); }))]
        };
      });
    }
  }
  let on = '';
  try { const r = sp.Game.getCurrentCrosshairRef(); on = r ? refName(r) : ''; } catch (e) { on = 'threw: ' + e; }
  const nearNote = function (r) {
    if (!('nearest' in r)) { return ''; }
    if (!r.nearest) { return ', no actor within ' + s.near; }
    return ', nearest actor ' + r.nearest.id + ' ' + r.nearest.off + ' off, sit ' + r.nearest.sit + ', furniture ' + r.nearest.furniture;
  };
  write({ t: 'refs', label: String(s.label || ''), crosshair: on, stood: [Math.round(px), Math.round(py), Math.round(pz)], rows: rows });
  return { ok: true, note: (s.label ? s.label + ': ' : '') + rows.map(function (r) {
    return !r.found ? r.ref + ' not found' : r.id + (r.name ? ' "' + r.name + '"' : '') + ' disabled ' + r.disabled + ', open ' + r.open + ', 3D ' + r.loaded + ', ' + r.dist + ' units off' + nearNote(r);
  }).join('; ') + '; ' + (on || 'nothing') + ' under the crosshair' };
}
// The weather the game has on, and a weather forced on it (#9497: is the
// world map grey because of the weather outside, or because of the map's
// own?). With "form" the step forces that weather here with the game's own
// ForceActive, as the server's sky does, and passes once the game says it is
// the one on; without, it reads the one on. Either way a {"t":"weather",...}
// line names it. Forced here, it holds on this machine until the server
// sends the next sky, which a later weather step without a form would show.
function skyStep(s, now) {
  const W = sp.Weather;
  if (!W || typeof W.getCurrentWeather !== 'function') { return { ok: false, note: 'this platform has no Weather' }; }
  const idOf = function (w) { try { return w ? (w.getFormID() >>> 0).toString(16) : ''; } catch (e) { return ''; } };
  if (s.form) {
    const form = formOfDesc(s.form);
    if (!form) { return { ok: false, note: 'a weather step names its weather as <id>:<plugin> in this load order, not ' + JSON.stringify(String(s.form)) }; }
    const want = (form.getFormID() >>> 0).toString(16);
    if (!s.asked) {
      const w = W.from(form);
      if (!w) { return { ok: false, note: s.form + ' is not a weather' }; }
      s.asked = now;
      w.forceActive(true);
      return null;
    }
    const on = idOf(W.getCurrentWeather());
    if (on !== want) { return null; }
    write({ t: 'weather', label: String(s.label || ''), forced: s.form, on: on });
    return { ok: true, note: (s.label ? s.label + ': ' : '') + 'forced ' + s.form + ', on after ' + (now - s.asked) + ' ms' };
  }
  const on = idOf(W.getCurrentWeather());
  write({ t: 'weather', label: String(s.label || ''), on: on });
  return { ok: true, note: (s.label ? s.label + ': ' : '') + 'the weather on is ' + (on || 'none') };
}
// Equip an item from the pack (and draw it), or sheathe, in update, where
// the game takes calls. "give" is the line said in chat when the pack has
// none, once, so a run never piles up copies (a heavy pack would stop the
// sprint it measures).
function gearStep(pc, g, now) {
  if (g.do === 'sheathe') {
    if (!g.asked) { g.asked = now; pc.sheatheWeapon(); return null; }
    return pc.isWeaponDrawn() ? null : { ok: true, note: 'sheathed after ' + (now - g.asked) + ' ms' };
  }
  const form = sp.Game.getFormEx(parseInt(String(g.form), 16));
  if (!form) { return { ok: false, note: 'no form ' + g.form + ' in this load order' }; }
  // A real unequip, so the game sends its unequip event: what #4549's "after
  // mining" lines wait for, after the next equip.
  if (g.do === 'unequip') {
    if (!g.asked) { g.asked = now; pc.unequipItem(form, false, true); return null; }
    return pc.isEquipped(form) ? null : { ok: true, note: 'unequipped ' + g.form + ' after ' + (now - g.asked) + ' ms' };
  }
  if (!g.equippedAt) {
    if (pc.getItemCount(form) < 1) {
      if (g.give && !g.gave) {
        g.gave = now;
        try { sp.browser.executeJavaScript('try{window.thornswoodNet.say(' + JSON.stringify(String(g.give)) + ',{quiet:true});}catch(e){/* no chat on the page: the step times out naming the give */}'); }
        catch (e) { return { ok: false, note: 'could not say ' + g.give + ': ' + e }; }
      }
      return null;
    }
    pc.equipItem(form, false, true);
    g.equippedAt = now;
    return null;
  }
  if (!g.draw) { return { ok: true, note: 'equipped ' + g.form + (g.gave ? ', given by ' + g.give : '') }; }
  if (!g.drawAt) { if (now - g.equippedAt < 500) { return null; } g.drawAt = now; pc.drawWeapon(); return null; }
  return pc.isWeaponDrawn() ? { ok: true, note: 'equipped ' + g.form + (g.gave ? ', given by ' + g.give : '') + ', drawn after ' + (now - g.drawAt) + ' ms' } : null;
}
// What the game holds for each named form, as its container changes list it
// (#7169): the entry's count and each extra list's Count and display name.
// Two count-1 lists with their own names, or one list of Count 2 with one
// name, is what tells where keys and deeds of two properties fold into one
// row.
//
// "add" first gives the pack items the game alone makes, with
// TESModPlatform.addItemEx as the client does, each { form, count, name }, and
// reads two updates later: what the game folds is what it does with two adds
// of one record that differ only in their name. The server takes test items
// back on its next pass, which is fine once the read is written.
function formOf(desc) {
  const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(desc || ''));
  return m ? { form: sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]) } : null;
}
function readStacks(pc, s, now) {
  const adds = Array.isArray(s.add) ? s.add : [];
  if (adds.length && !s.addedAt) {
    for (let i = 0; i < adds.length; i++) {
      const a = adds[i] || {};
      const f = formOf(a.form);
      if (!f) { return { ok: false, note: 'a stacks step names its forms as <id>:<plugin>, not ' + JSON.stringify(a.form) }; }
      if (!f.form) { return { ok: false, note: 'no ' + a.form + ' in this load order to add' }; }
      try {
        sp.TESModPlatform.addItemEx(pc, f.form, Math.max(1, Math.floor(Number(a.count) || 1)), 1, null, 0, false, 0,
          a.name ? String(a.name) : '', 0, null, 0);
      } catch (e) { return { ok: false, note: 'addItemEx threw for ' + a.form + ': ' + e }; }
    }
    s.addedAt = now; s.updates = 0;
    return null;
  }
  if (adds.length && ++s.updates < 2) { return null; }
  const out = [];
  const forms = Array.isArray(s.forms) ? s.forms : [];
  let changes = [];
  try { changes = sp.getExtraContainerChanges(pc.getFormID()) || []; } catch (e) { return { ok: false, note: 'getExtraContainerChanges threw: ' + e }; }
  for (let i = 0; i < forms.length; i++) {
    const m = /^([0-9a-f]{1,6}):(\S+\.es[mpl])$/i.exec(String(forms[i] || ''));
    if (!m) { return { ok: false, note: 'a stacks step names its forms as <id>:<plugin>, not ' + JSON.stringify(forms[i]) }; }
    const form = sp.Game.getFormFromFile(parseInt(m[1], 16), m[2]);
    if (!form) { out.push({ form: forms[i], missing: true }); continue; }
    const id = form.getFormID() >>> 0;
    const entries = changes.filter(function (c) { return c && (c.baseId >>> 0) === id; }).map(function (c) {
      return {
        count: Number(c.count) || 0,
        lists: (c.extendDataList || []).map(function (l) {
          const o = { count: null, name: null, types: [] };
          (l || []).forEach(function (x) {
            if (!x) { return; }
            o.types.push(String(x.type));
            if (x.type === 'Count') { o.count = Number(x.count); }
            if (x.type === 'TextDisplayData') { o.name = String(x.name || ''); }
          });
          return o;
        })
      };
    });
    out.push({ form: forms[i], id: id.toString(16), held: pc.getItemCount(form), entries: entries });
  }
  write({ t: 'stacks', label: String(s.label || ''), added: adds, forms: out });
  return { ok: true, note: out.map(function (f) {
    return f.missing ? f.form + ' not in this load order' :
      f.form + ' held ' + f.held + ' in ' + f.entries.length + ' entr' + (f.entries.length === 1 ? 'y' : 'ies') + ' with ' +
      f.entries.reduce(function (n, e) { return n + e.lists.length; }, 0) + ' extra list(s)';
  }).join('; ') };
}
// ------------------------------------------- the character creation menu ----
// racemenu and look steps (#9531). RaceMenu draws the menu from its own movie
// (the copy the launcher makes), so what a person can pick is read off the
// menu itself and never from a list kept here: its tabs, and in each tab the
// rows a press of Down goes through. A row is moved by what an arrow key
// calls on it, its slider's __set__value and changedCallback, and has worked
// when the character's own look is different afterwards.
//
// The work is a generator run one piece per update: the menu's calls are
// queued for the game's interface, and the game takes a change some updates
// later. update comes while this menu is open, though the world is paused.
const MAKER = 'RaceSex Menu';
const MAKER_AT = '_root.RaceSexMenuBaseInstance.RaceSexPanelsInstance.';
const TAB_RACE = 2;          // the flag of the tab that lists the races
const ROW_RACE = 1, ROW_SLIDER = 2;
// Opaque brown and green, exact in the 32 bit float the call takes.
const PAINT_ON = 0xFF804000, PAINT_ELSE = 0xFF408000;
const PAINT_OFF = 0;
const TINT_WARPAINT = 7;
const MOST_TINTS = 15; // what RaceMenu lets a face have on at once
// The server gives the face step up after half an hour of an open menu
// (FACE_CAP_MS in character-creation.ts), so a walk stops before that.
const MAKER_MS = 25 * 60000;
const LOOK_NAME = 'thornswood-check';
const LOOK_FILE = 'Data/SKSE/Plugins/CharGen/Presets/' + LOOK_NAME + '.jslot';
let makerAsk = null, makerWork = null, makerDone = null, makerDoing = '';
let makerCut = null;         // work a step gave up on, ended on the next update
const looks = {};            // what a look step kept, by its name
let lookFileWritten = false; // RaceMenu's file is written out whole once
let warPaints = [];          // the war paint textures the menu's last face can wear

function mNum(p) { return Number(sp.Ui.getFloat(MAKER, MAKER_AT + p)); }
function mText(p) { return String(sp.Ui.getString(MAKER, MAKER_AT + p) || ''); }
function mBool(p) { return sp.Ui.getBool(MAKER, MAKER_AT + p) === true; }
function mCall(p, args) { sp.Ui.invokeFloatA(MAKER, MAKER_AT + p, args || [0]); }

function* pause(n) { for (let i = 0; i < n; i++) { yield; } }
// Goes on at the first update the test holds; null when it never did.
function* until(test, ms) {
  const from = Date.now();
  for (;;) {
    const v = test();
    if (v) { return v; }
    if (Date.now() - from > ms) { return null; }
    yield;
  }
}
function* picture(name) {
  const n = ask('shot', name);
  return !!(yield* until(function () { return acked(n); }, TIMEOUT));
}

// ---- what the character looks like ----
function hex(n) { return (Number(n) >>> 0).toString(16); }
function round3(n) { return Math.round(Number(n) * 1000) / 1000; }
// RaceMenu's own save of the face, flat: one key per value that is not zero.
// Its extra face shapes are in no call of the game's, only here. An entry of
// a list goes by what it names (a shape's name, a paint's texture, a part's
// type), so the same look saved in another order reads the same.
function flatten(out, key, v) {
  if (v === null || v === undefined || v === 0 || v === '' || v === false) { return; }
  if (Array.isArray(v)) {
    v.forEach(function (x, i) {
      const by = x && typeof x === 'object' ? x.name || x.texture || (x.formIdentifier ? x.type + ' ' + x.formIdentifier : undefined) || x.node || x.keyword : undefined;
      if (x && x.texture && !(Number(x.color) >>> 24)) { return; } // a paint with no colour is not on
      if (x && typeof x === 'object' && by !== undefined && x.value !== undefined && typeof x.value !== 'object') { flatten(out, key + ' ' + by, x.value); return; }
      flatten(out, key + ' ' + (by === undefined ? i : String(by).toLowerCase()), x);
    });
  } else if (typeof v === 'object') {
    Object.keys(v).forEach(function (k) {
      if (k === 'version' || k === 'mods' || k === 'modNames' || (k === 'index' && v.texture !== undefined)) { return; }
      flatten(out, key ? key + '.' + k : k, v[k]);
    });
  } else { out[key] = typeof v === 'number' ? round3(v) : String(v); }
}
function savedLook(pc) {
  try { fs.unlinkSync(LOOK_FILE); } catch (e) { /* none was left */ }
  sp.callNative('CharGen', 'SaveCharacterPreset', undefined, pc, LOOK_NAME);
  return String(fs.readFileSync(LOOK_FILE, 'utf8'));
}
function readLook() {
  const pc = sp.Game.getPlayer();
  const base = sp.ActorBase.from(pc.getBaseObject());
  const race = pc.getRace();
  const out = {};
  out['sex'] = base.getSex();
  out['race'] = race ? hex(race.getFormID()) : '';
  out['weight'] = round3(base.getWeight());
  const hair = base.getHairColor();
  out['hair colour'] = hair ? hex(hair.getColor()) : '';
  for (let i = 0; i < 19; i++) { const v = round3(base.getFaceMorph(i)); if (v) { out['shape ' + i] = v; } }
  for (let i = 0; i < 4; i++) { out['preset ' + i] = base.getFacePreset(i); }
  for (let i = 0, n = base.getNumHeadParts(); i < n; i++) {
    const part = base.getNthHeadPart(i);
    if (part) { out['part ' + part.getType() + ' ' + hex(part.getFormID())] = 1; }
  }
  for (let i = 0, n = sp.Game.getNumTintMasks(); i < n; i++) {
    const color = sp.Game.getNthTintMaskColor(i) >>> 0;
    if (color >>> 24) { out['tint ' + sp.Game.getNthTintMaskType(i) + ' ' + String(sp.Game.getNthTintMaskTexturePath(i)).toLowerCase()] = hex(color); }
  }
  const scale = sp.callNative('NiOverride', 'GetNodeTransformScale', undefined, pc, false, base.getSex() === 1, 'NPC', 'RSMPlugin');
  if (scale) { out['height'] = round3(scale); }
  const text = savedLook(pc);
  if (!lookFileWritten) { lookFileWritten = true; write({ t: 'look-file', text: text }); }
  flatten(out, 'saved', JSON.parse(text));
  return out;
}
function tintsNow() {
  const out = [];
  for (let i = 0, n = sp.Game.getNumTintMasks(); i < n; i++) {
    out.push({ type: sp.Game.getNthTintMaskType(i), argb: sp.Game.getNthTintMaskColor(i), path: String(sp.Game.getNthTintMaskTexturePath(i)) });
  }
  return out;
}
function differs(a, b) {
  const keys = Object.keys(a).concat(Object.keys(b).filter(function (k) { return !(k in a); }));
  return keys.filter(function (k) { return a[k] !== b[k]; });
}

// ---- the menu ----
const rowAt = 'itemList.selectedEntry.';
const tabAt = 'categoryList.selectedEntry.';
function named(p) { return mText(p).replace(/^\$/, ''); }
const sliderAt = 'itemList.selectedClip.SliderInstance.';
function rowIndex() { return Math.round(mNum('itemList._selectedIndex')); }
// The rows are made again after a race, a sex or a preset: settled is the
// same number of them on ten updates running, with the character drawn.
function* settled() {
  let same = 0, was = -1;
  return yield* until(function () {
    const n = mNum('itemList._entryList.length');
    const pc = sp.Game.getPlayer();
    same = n > 0 && n === was && !mBool('loadingIcon._visible') && pc.is3DLoaded() ? same + 1 : 0;
    was = n;
    return same >= 10;
  }, TIMEOUT);
}
function* openTab(i) {
  mCall('categoryList.onItemPress', [i, 0]);
  yield* pause(3);
  // Pressing the tab that is open already leaves the lit row where it was.
  if (rowIndex() !== -1) { mCall('itemList.invalidateSelection'); yield* until(function () { return rowIndex() === -1; }, 2000); }
  return { i: i, text: named(tabAt + 'text'), flag: Math.round(mNum(tabAt + 'flag')) };
}
function* tabsNow() {
  const out = [];
  for (let i = 0; i < mNum('categoryList._entryList.length'); i++) { out.push(yield* openTab(i)); }
  return out;
}
// The next row of the open tab, as Down goes to it; null past the last.
function* nextRow() {
  const was = rowIndex();
  mCall('itemList.moveSelectionDown', [0]);
  yield* until(function () { return rowIndex() !== was; }, 2000);
  const i = rowIndex();
  if (i < 0 || i === was) { return null; }
  return { i: i, type: Math.round(mNum(rowAt + 'type')), text: named(rowAt + 'text'),
    callback: mText(rowAt + 'callbackName'), id: mNum(rowAt + 'sliderID'),
    min: mNum(rowAt + 'sliderMin'), max: mNum(rowAt + 'sliderMax'), step: mNum(rowAt + 'interval'), at: mNum(rowAt + 'position'),
    tint: Math.round(mNum(rowAt + 'tintType')), tintIndex: Math.round(mNum(rowAt + 'tintIndex')) };
}
function* backTo(row) {
  if (rowIndex() === row.i) { return true; }
  yield* until(function () { return mNum('itemList._entryList.length') > row.i; }, 2000);
  mCall('itemList.doSetSelectedIndex', [row.i, 0]);
  return yield* until(function () { return rowIndex() === row.i; }, 2000);
}
// Moves the lit row to v. True when the menu holds it there.
function* moveRow(row, v) {
  if (!(yield* backTo(row))) { return false; }
  mCall(sliderAt + '__set__value', [v]);
  mCall(sliderAt + 'changedCallback', [0]);
  return !!(yield* until(function () { return rowIndex() !== row.i || Math.abs(mNum(rowAt + 'position') - v) < 0.002; }, 2000));
}
// Waits for the look to be another than it was, up to a second.
function* changedFrom(was) {
  let last = was, keys = [];
  yield* pause(2);
  yield* until(function () { last = readLook(); keys = differs(was, last); return keys.length > 0; }, 1000);
  return { look: last, keys: keys };
}
// A slider that counts through parts, colours or presets is put on each of
// them; one that shapes the face is put near its far end, and near the other
// when the face was like that already.
function valuesOf(row) {
  const step = row.step > 0 ? row.step : 1;
  const on = function (v) { return round3(row.min + Math.round((v - row.min) / step) * step); };
  if (step >= 1) {
    const out = [];
    for (let v = row.min; v <= row.max; v += step) { if (Math.abs(v - row.at) > 0.001) { out.push(v); } }
    const keep = on(row.min + (row.max - row.min) / 2);
    if (out.length > 1 && out[out.length - 1] !== keep) { out.push(keep); }
    return out;
  }
  const high = on(row.min + (row.max - row.min) * 0.8);
  const low = on(row.min + (row.max - row.min) * 0.2);
  return Math.abs(high - row.at) > 0.001 ? [high, low] : [low, high];
}
function* tryRow(row, was) {
  const out = { tried: 0, dead: [], changed: [], look: was, why: '' };
  if (row.type === ROW_SLIDER) {
    const values = valuesOf(row);
    if (!values.length) { out.why = 'has nothing to pick (' + row.min + ' to ' + row.max + ')'; return out; }
    for (const v of values) {
      out.tried++;
      if (!(yield* moveRow(row, v))) { out.why = 'did not go to ' + v; return out; }
      const seen = yield* changedFrom(out.look);
      if (seen.keys.length) { out.changed = seen.keys; } else { out.dead.push(v); }
      out.look = seen.look;
      if (row.step > 0 && row.step < 1 && seen.keys.length) { break; }
    }
    if (out.dead.length === out.tried) { out.why = 'changes nothing'; return out; }
  }
  // The colour a person mixes in the colour picker ends in this call.
  if (row.tint > 0) {
    for (const color of [PAINT_ON, PAINT_ELSE]) {
      mCall('SendPlayerTint', [row.tint, row.tintIndex, color]);
      const seen = yield* changedFrom(out.look);
      out.colour = seen.keys.length > 0;
      out.look = seen.look;
      if (out.colour) { if (!out.changed.length) { out.changed = seen.keys; } break; }
    }
    if (!out.colour) { out.why = 'takes no colour'; }
  }
  return out;
}
function* goToRace(name) {
  const tab = (yield* tabsNow()).filter(function (t) { return t.flag === TAB_RACE; })[0];
  if (!tab) { return 'no tab lists the races'; }
  yield* openTab(tab.i);
  let row = yield* nextRow();
  while (row && !(row.type === ROW_RACE && row.text === name)) { row = yield* nextRow(); }
  if (!row) { return 'the race tab no longer lists it'; }
  if (named('itemList.listState.activeEntry.text') !== name) {
    const was = readLook().race;
    mCall('itemList.onItemPress', [row.i, 0]);
    const went = yield* until(function () { const r = sp.Game.getPlayer().getRace(); return r && hex(r.getFormID()) !== was; }, TIMEOUT);
    if (!went) { return 'the race was pressed and stayed as it was'; }
  }
  return (yield* settled()) ? '' : 'the menu did not settle after the race';
}
function sexNow() { return sp.ActorBase.from(sp.Game.getPlayer().getBaseObject()).getSex(); }
function* goToSex(sex) {
  if (sexNow() === sex) { return ''; }
  for (const tab of (yield* tabsNow())) {
    yield* openTab(tab.i);
    for (let row = yield* nextRow(); row; row = yield* nextRow()) {
      if (row.callback !== 'ChangeSex') { continue; }
      yield* moveRow(row, sex);
      if (!(yield* until(function () { return sexNow() === sex; }, TIMEOUT))) { return 'Sex was moved and the sex stayed'; }
      return (yield* settled()) ? '' : 'the menu did not settle after Sex';
    }
  }
  return 'no tab has the Sex slider';
}
// Every row of every tab for the race and sex the character is now.
function* walkTabs(who, shots, faults) {
  let rows = 0, look = readLook();
  if (shots) { yield* picture('look-' + who.slug + '-0-as-it-comes'); }
  for (const tab of (yield* tabsNow())) {
    yield* openTab(tab.i);
    let inTab = 0, paint = null;
    for (let row = yield* nextRow(); row; row = yield* nextRow()) {
      inTab++;
      if (row.type === ROW_RACE || row.callback === 'ChangeSex') { continue; }
      rows++;
      const got = yield* tryRow(row, look);
      look = got.look;
      write({ t: 'option', race: who.race, sex: who.sex, tab: tab.text, text: row.text, type: row.type, callback: row.callback, id: row.id,
        min: row.min, max: row.max, step: row.step, tint: row.tint, tried: got.tried, repeats: got.dead, colour: got.colour,
        changed: got.changed.slice(0, 6), ok: !got.why, why: got.why });
      if (got.why) { faults.push(who.name + ', ' + tab.text + ', ' + (row.text || 'a row with no name') + ' ' + got.why); }
      // One paint at a time: each is taken off again before the next.
      if (row.type !== ROW_SLIDER && got.colour) {
        mCall('SendPlayerTint', [row.tint, row.tintIndex, PAINT_OFF]);
        const off = yield* changedFrom(look);
        if (!off.keys.length) { faults.push(who.name + ', ' + tab.text + ', ' + row.text + ' does not come off'); }
        look = off.look;
        paint = row;
      }
      if (!(yield* backTo(row))) { faults.push(who.name + ', ' + tab.text + ': the list lost its place after ' + row.text); break; }
    }
    // With none left on, the last one goes back on, so the picture and the
    // look that is kept have one.
    if (paint && !Object.keys(look).some(function (k) { return k.indexOf('tint ' + paint.tint + ' ') === 0; })) {
      mCall('SendPlayerTint', [paint.tint, paint.tintIndex, PAINT_ON]);
      look = (yield* changedFrom(look)).look;
    }
    write({ t: 'tab', race: who.race, sex: who.sex, tab: tab.text, flag: tab.flag, rows: inTab });
    if (!inTab) { faults.push(who.name + ': the tab ' + tab.text + ' is empty'); }
    if (shots) { yield* picture('look-' + who.slug + '-' + (tab.i + 1) + '-' + slugOf(tab.text)); }
  }
  return rows;
}
function slugOf(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

function* walkMenu(s) {
  const from = Date.now();
  if (!sp.Ui.isMenuOpen(MAKER)) { return { ok: false, note: 'the race menu is not open' }; }
  if (!(yield* settled())) { return { ok: false, note: 'the menu never held its rows' }; }
  // The races as the menu lists them, in its own order and words.
  const tab = (yield* tabsNow()).filter(function (t) { return t.flag === TAB_RACE; })[0];
  if (!tab) { return { ok: false, note: 'no tab lists the races' }; }
  yield* openTab(tab.i);
  const races = [];
  let clip = '';
  for (let row = yield* nextRow(); row; row = yield* nextRow()) {
    if (row.type === ROW_RACE) { races.push(row); }
    clip = clip || mText('itemList.selectedClip._name');
  }
  write({ t: 'races', names: races.map(function (r) { return r.text; }), clip: clip });
  if (!clip) { return { ok: false, note: 'the lit row\'s own clip cannot be reached, so no slider can be moved' }; }
  if (!races.length) { return { ok: false, note: 'the race tab lists no race' }; }
  const last = s.last || {};
  const all = [];
  races.forEach(function (r, k) { [0, 1].forEach(function (sex) { all.push({ k: k, sex: sex, last: r.text === last.race && sex === last.sex }); }); });
  const end = all.filter(function (x) { return x.last; });
  if (!end.length) { return { ok: false, note: 'the menu lists no ' + last.race + ' to end on; it lists ' + races.map(function (r) { return r.text; }).join(', ') }; }
  const faults = [], missed = [], seenRaces = {};
  let rows = 0, went = 0;
  for (const x of all.filter(function (y) { return !y.last; }).concat(end)) {
    const race = races[x.k].text, sex = x.sex ? 'female' : 'male', name = race + ' ' + sex;
    if (!x.last && Date.now() - from > MAKER_MS) { missed.push(name); continue; }
    makerDoing = name;
    const wrong = (yield* goToRace(race)) || (yield* goToSex(x.sex));
    if (wrong) {
      faults.push(name + ': ' + wrong);
      write({ t: 'race', race: race, sex: sex, ok: false, why: wrong });
      continue;
    }
    const id = readLook().race;
    if (seenRaces[id] && seenRaces[id] !== race) { faults.push(name + ' is the same race as ' + seenRaces[id]); }
    seenRaces[id] = race;
    const started = Date.now();
    const n = yield* walkTabs({ race: race, sex: sex, name: name, slug: slugOf(name) }, x.last || (s.shots || []).indexOf(race) >= 0, faults);
    if (!(x.last || (s.shots || []).indexOf(race) >= 0)) { yield* picture('look-' + slugOf(name)); }
    rows += n; went++;
    write({ t: 'race', race: race, sex: sex, id: id, ok: true, rows: n, ms: Date.now() - started });
  }
  warPaints = tintsNow().filter(function (t) { return t.type === TINT_WARPAINT; }).map(function (t) { return t.path; });
  write({ t: 'war-paints', paths: warPaints });
  if (missed.length) { faults.push('not reached in ' + MAKER_MS / 60000 + ' minutes: ' + missed.join(', ')); }
  const note = races.length + ' races, ' + went + ' with their sex gone through, ' + rows + ' options moved in ' + Math.round((Date.now() - from) / 1000) + ' s';
  return { ok: !faults.length, note: note + (faults.length ? '; ' + faults.length + ' fault(s): ' + faults.slice(0, 40).join('; ') : '') };
}
// The name box after Done, which holds the name until Enter.
function* nameBox(s) {
  if (!(yield* until(function () { return mBool('textEntry.enabled'); }, TIMEOUT))) { return { ok: false, note: 'the name box did not come up' }; }
  sp.Ui.setString(MAKER, MAKER_AT + 'textEntry.TextInputInstance.text', String(s.name));
  yield* pause(3);
  const holds = mText('textEntry.TextInputInstance.text');
  return { ok: holds === s.name, note: 'the name box holds ' + JSON.stringify(holds) };
}

// ---- after the menu ----
function* lookStep(s) {
  const now = readLook();
  if (s.as) {
    looks[s.as] = now;
    write({ t: 'look', as: s.as, look: now });
    return { ok: true, note: Object.keys(now).length + ' values kept as ' + s.as };
  }
  const kept = looks[s.same];
  if (!kept) { return { ok: false, note: 'no look was kept as ' + s.same }; }
  const off = differs(kept, now);
  write({ t: 'look', same: s.same, label: String(s.label || ''), off: off.map(function (k) { return { what: k, was: kept[k], now: now[k] }; }) });
  return { ok: !off.length, note: off.length ? off.length + ' of ' + Object.keys(kept).length + ' values are not as ' + s.same + ': ' +
    off.slice(0, 12).map(function (k) { return k + ' ' + kept[k] + ' to ' + now[k]; }).join('; ') : 'all ' + Object.keys(kept).length + ' values are as ' + s.same };
}
// The character as other people see it: skymp5-client's own show-me setting
// draws the character's form a second time, made from what the server sends
// everybody, 128 units off on both axes. The game's idle camera goes round
// the two of them for the pictures. With "load" the copy is then given
// RaceMenu's save of the character's own face, which measures whether that
// save can be drawn on somebody else, and the pictures are taken again.
function* othersStep(s) {
  return yield* besideCopy(function* (id) {
    yield* rounds(s, s.name || 'others');
    if (!s.load) { return ''; }
    const pc = sp.Game.getPlayer();
    savedLook(pc);
    const hair = sp.ActorBase.from(pc.getBaseObject()).getHairColor();
    const said = sp.callNative('CharGen', 'LoadCharacterPresetEx', undefined, sp.Actor.from(sp.Game.getFormEx(id)), LOOK_NAME, hair, 0);
    write({ t: 'others-load', answer: said });
    yield* rounds(s, (s.name || 'others') + '-loaded');
    return ', and RaceMenu answered ' + said + ' to its save being put on it';
  });
}
// RaceMenu lets a face wear 15 tints at once, war paints among them, and
// skymp5-client draws none of a face's tints when two are war paints: its note
// says Skyrim crashes. This puts them on through the same calls, on the
// character and on the copy others see, writing each down before it is drawn,
// so a crash names the one that did it. It changes only this machine's
// picture, and the character's own tints go back on after.
function* paintsStep(s) {
  const ofRace = warPaints.filter(function (p) { return /Head.+WarPaint/i.test(p); });
  const ofAll = warPaints.filter(function (p) { return /HeadWarPaint/i.test(p); });
  const was = tintsNow().filter(function (t) { return t.argb >>> 24; });
  const bare = was.filter(function (t) { return t.type !== TINT_WARPAINT; });
  const sets = [['two of the race', ofRace.slice(0, 2)], ['one of the race and one of all', ofRace.slice(0, 1).concat(ofAll.slice(0, 1))],
    ['as many as the menu lets on', warPaints.slice(0, Math.max(0, MOST_TINTS - bare.length))]].filter(function (x) { return x[1].length > 1; });
  if (!sets.length) { return { ok: false, note: 'the menu listed ' + warPaints.length + ' war paints for this face, so no two can be put on' }; }
  const wear = function (actor, tints) {
    sp.TESModPlatform.clearTintMasks(actor);
    tints.forEach(function (t) { sp.TESModPlatform.pushTintMask(actor, t.type, t.argb, t.path); });
    (actor || sp.Game.getPlayer()).queueNiNodeUpdate();
  };
  return yield* besideCopy(function* (id) {
    try {
      for (let i = 0; i < sets.length; i++) {
        const on = sets[i][1].map(function (p) { return { type: TINT_WARPAINT, argb: PAINT_ON | 0, path: p }; });
        for (const whose of ['own', 'copy']) {
          write({ t: 'paints', set: sets[i][0], on: whose, paths: sets[i][1], when: 'before' });
          wear(whose === 'own' ? null : sp.Actor.from(sp.Game.getFormEx(id)), bare.concat(on));
          yield* rounds({ count: 2, every: s.every }, 'paints-' + (i + 1) + '-' + whose);
          write({ t: 'paints', set: sets[i][0], on: whose, when: 'after' });
        }
      }
    } finally { wear(null, was); }
    return ', and wore ' + sets.map(function (x) { return x[0] + ' (' + x[1].length + ')'; }).join(', ');
  });
}
// Work done with the copy others see standing by, and the idle camera going
// round the two. The client's setting and the camera go back after it.
function* besideCopy(work) {
  const client = sp.settings['skymp5-client'];
  const pc = sp.Game.getPlayer();
  const delay = 'fAutoVanityModeDelay:Camera', was = sp.Utility.getINIFloat(delay);
  client['show-me'] = true;
  try {
    const copy = yield* until(function () {
      const a = sp.Game.findClosestActor(pc.getPositionX() + 128, pc.getPositionY() + 128, pc.getPositionZ(), 100);
      return a && a.getFormID() !== 0x14 && a.getFormID() >>> 0 >= 0xff000000 && a.is3DLoaded() ? a : null;
    }, TIMEOUT);
    if (!copy) { return { ok: false, note: 'no copy of the character came' }; }
    const id = copy.getFormID();
    sp.Game.forceThirdPerson();
    sp.Utility.setINIFloat(delay, 1);
    const round = !!(yield* until(function () { return sp.Game.getCameraState() === 1; }, TIMEOUT));
    const did = yield* work(id);
    return { ok: round, note: 'the copy is ' + hex(id) + (round ? '' : ', but the idle camera did not start (camera state ' + sp.Game.getCameraState() + ')') + did };
  } finally {
    client['show-me'] = false;
    sp.Utility.setINIFloat(delay, was);
  }
}
// Two people who are not there, put in front of the character the way the
// server puts somebody in front of it, on a PC with nobody else on (#10240).
// What the server sends for a person ends as a form in skymp5-client's own
// world model, and who is near as thornswoodNear on the character's own form;
// everything after that (the body, the name over its head, the front plugin's
// number under the name) is the client's and the front's own work, and that is
// what this looks at. Both start as strangers. Then one becomes a friend, as
// the server says it: a new name on their face and on the near list. Each must
// have their number under their name both times. Nothing goes to the server,
// and both are taken away after.
const PEOPLE = [{ refr: 0xff0f0001, p: 1234500002, side: -70, friend: 'Corvin Check' }, { refr: 0xff0f0002, p: 987600003, side: 70 }];
const PEOPLE_AHEAD = 200;
function textSays(id) { try { return { text: String(sp.getTextString(id)), pos: sp.getTextPos(id) }; } catch (e) { return null; } }
// What stands over one of them now: their name, and the number drawn under it.
function overHead(who) {
  const tags = sp.storage.idTextNickname;
  const id = tags && typeof tags === 'object' ? tags[who.refr] : 0;
  const name = id ? textSays(id) : null;
  if (!name) { return { name: '', number: '' }; }
  // The number is made after the name, and stands straight under it.
  for (let i = id + 1; i < id + 400; i++) {
    const t = textSays(i);
    if (t && /^#\d+$/.test(t.text) && Math.abs(t.pos[0] - name.pos[0]) < 6 && t.pos[1] > name.pos[1] && t.pos[1] - name.pos[1] < 60) {
      return { name: name.text, number: t.text, below: Math.round(t.pos[1] - name.pos[1]) };
    }
  }
  return { name: name.text, number: '' };
}
function* peopleStep(s) {
  const model = sp.storage.worldModel;
  const mine = model && Array.isArray(model.forms) ? model.forms[model.playerCharacterFormIdx] : null;
  if (!mine || !mine.appearance || !mine.movement) { return { ok: false, note: 'the client holds no character of ours to stand people before' }; }
  const pc = sp.Game.getPlayer();
  const first = model.forms.length + 32; // past every place the server's next people get
  const was = mine.thornswoodNear, facing = pc.getAngleZ();
  const near = function (friend) {
    const w = Object.assign({}, was && was.w);
    PEOPLE.forEach(function (who) {
      const known = friend && who.friend;
      w[hex(who.refr)] = { n: known ? who.friend : 'Stranger', p: who.p, f: known ? 1 : 0, m: 0, h: 0, y: 0, s: 0 };
    });
    mine.thornswoodNear = { w: w, hideAll: 0, at: Date.now() };
  };
  const stand = function (turn) {
    const a = (facing + turn) * Math.PI / 180;
    PEOPLE.forEach(function (who, i) {
      const move = JSON.parse(JSON.stringify(mine.movement));
      move.pos = [pc.getPositionX() + PEOPLE_AHEAD * Math.sin(a) + who.side * Math.cos(a),
        pc.getPositionY() + PEOPLE_AHEAD * Math.cos(a) - who.side * Math.sin(a), pc.getPositionZ()];
      move.rot = [0, 0, (facing + turn + 180) % 360];
      Object.assign(move, { runMode: 'Standing', isSneaking: false, isInJumpState: false, isWeapDrawn: false, isDead: false });
      model.forms[first + i] = { idx: 0x7ffff000 + i, refrId: who.refr, movement: move, numMovementChanges: 0, numAppearanceChanges: 0, numChanges: 1,
        isHostedByOther: true, appearance: Object.assign(JSON.parse(JSON.stringify(mine.appearance)), { name: 'Stranger' }) };
    });
  };
  const away = function () { PEOPLE.forEach(function (who, i) { delete model.forms[first + i]; }); };
  const right = function (friend) {
    return PEOPLE.map(overHead).every(function (t, i) { return t.name === (friend && PEOPLE[i].friend || 'Stranger') && t.number === '#' + PEOPLE[i].p; });
  };
  const faults = [];
  const look = function* (label, friend) {
    const ok = !!(yield* until(function () { return right(friend); }, 5000));
    const seen = PEOPLE.map(overHead);
    write({ t: 'people', when: label, seen: seen, ok: ok });
    yield* picture((s.name || 'people') + '-' + label);
    if (!ok) { faults.push(label + ': ' + seen.map(function (t, i) { return JSON.stringify(t.name || 'no name') + ' with ' + (t.number || 'no number') + ' for #' + PEOPLE[i].p; }).join(', ')); }
  };
  try {
    sp.Game.forceFirstPerson();
    // A name shows only in sight, so the character turns until nothing is
    // between it and the two.
    let sight = false;
    for (let turn = 0; turn < 360 && !sight; turn += 45) {
      pc.setAngle(0, 0, (facing + turn) % 360);
      stand(turn);
      near(false);
      sight = !!(yield* until(function () { return PEOPLE.map(overHead).every(function (t) { return t.name; }); }, 6000));
      if (!sight) { away(); yield* pause(5); }
    }
    if (!sight) { return { ok: false, note: 'no name came over the two in any direction' }; }
    yield* look('strangers', false);
    PEOPLE.forEach(function (who, i) {
      if (!who.friend) { return; }
      const form = model.forms[first + i];
      form.appearance = Object.assign({}, form.appearance, { name: who.friend });
      form.numAppearanceChanges++;
      form.numChanges++;
    });
    near(true);
    yield* look('friend', true);
    return { ok: !faults.length, note: faults.length ? faults.join('; ') : 'a stranger and a friend each had their number under their name' };
  } finally {
    away();
    mine.thornswoodNear = { w: (was && was.w) || {}, hideAll: (was && was.hideAll) || 0, at: Date.now() };
  }
}
function* rounds(s, name) {
  const n = Number(s.count) || 8, every = Number(s.every) || 4000;
  for (let i = 1; i <= n; i++) {
    yield* picture(name + '-' + i);
    const from = Date.now();
    while (Date.now() - from < every) { yield; }
  }
}
function makerStart(s) {
  if (s.do === 'racemenu') { return s.what === 'name' ? nameBox(s) : walkMenu(s); }
  if (s.what === 'paints') { return paintsStep(s); }
  if (s.what === 'people') { return peopleStep(s); }
  return s.what === 'others' ? othersStep(s) : lookStep(s);
}
// Ends the work of a step that failed or ran out of time. What it changed is
// put back by calls into the game, which only update may make.
function makerStop() {
  if (makerWork) { makerCut = makerWork; }
  makerAsk = null; makerWork = null; makerDone = null; makerDoing = '';
}
function makerUpdate() {
  if (makerCut) {
    const cut = makerCut;
    makerCut = null;
    try { cut.return(); } catch (e) { log('could not put back what a look step changed:', e); }
  }
  if (!makerAsk || makerDone) { return; }
  try {
    if (!makerWork) { makerWork = makerStart(makerAsk); }
    const at = makerWork.next();
    if (at.done) { makerWork = null; makerDone = at.value; }
  } catch (e) {
    makerWork = null;
    makerDone = { ok: false, note: (makerDoing ? makerDoing + ': ' : '') + 'threw: ' + e };
  }
}

let lastUpdateAt = 0;
const updateTimes = [];
function updatesSince(t) {
  let n = 0;
  for (let i = updateTimes.length - 1; i >= 0 && updateTimes[i] >= t; i--) { n++; }
  return n;
}
sp.on('update', function () {
  lastUpdateAt = Date.now();
  updateTimes.push(lastUpdateAt);
  if (updateTimes.length > 2000) { updateTimes.splice(0, updateTimes.length - 2000); }
  let cell = null;
  try { const pc = sp.Game.getPlayer(); cell = pc ? pc.getParentCell() : null; } catch (e) { cell = null; }
  // The world is drawn only once the Fader Menu has closed too: it opens
  // with the loading screen and closes about 2 s after it (29 Nov, Dev: the
  // shots taken between were black, the crosshair found no door, and E on
  // a door did nothing).
  inWorld = !!cell && !openMenus['Loading Menu'] && !openMenus['Main Menu'] && !openMenus['Fader Menu'];
  inWorldAt = lastUpdateAt;
  if (inWorld && packTrace) samplePackTrace(lastUpdateAt);
  try { cellName = cell ? String(cell.getName() || '') : ''; } catch (e) { cellName = ''; log('could not read the cell name:', e); }
  crosshairBed = '';
  crosshairSeat = '';
  crosshairDriver = '';
  try {
    const r = sp.Game.getCurrentCrosshairRef();
    if (r && isBed(r)) { crosshairBed = refName(r); }
    if (observesSeats && r && isSeat(r)) { crosshairSeat = refName(r); }
    if (r && isDriver(r)) { crosshairDriver = refName(r); }
  } catch (e) { log('could not read the crosshair:', e); }
  if (observesSeats) {
    seatObservation = null;
    try {
      const pc = sp.Game.getPlayer();
      if (pc && inWorld) {
        const ref = pc.getFurnitureReference();
        seatObservation = { at: Date.now(), sit: pc.getSitState(), ref: ref ? ref.getFormID() >>> 0 : 0 };
      }
    } catch (e) { log('seat verification could not read native state:', e); }
  }
  if (faceAsked && !faceDone) {
    try {
      if (faceAsked === 'driver') { faceDone = faceDriver(faceRef); }
      else if (faceAsked === 'ref') { faceDone = faceStay ? turnToRef(faceRef, faceUp) : faceNamedRef(faceRef, faceOut, faceSide, faceAcross); }
      else if (faceAsked === 'actor') { faceDone = faceActor(faceRef, faceName, faceOut, faceUp); }
      else { faceDone = faceTry ? faceStep() : faceStart(faceAsked); }
    } catch (e) { faceTry = null; faceMove = null; faceDone = { ok: false, note: 'facing threw: ' + e }; }
  }
  makerUpdate();
  try {
    const pc = sp.Game.getPlayer();
    if (pc && cell) {
      moves.push({ t: lastUpdateAt, z: pc.getPositionZ(), sprint: !!pc.isSprinting(), drawn: !!pc.isWeaponDrawn() });
      if (moves.length > 2000) { moves.splice(0, moves.length - 2000); }
      if (gearAsk && !gearDone) { gearDone = gearStep(pc, gearAsk, lastUpdateAt); }
      if (stacksAsk && !stacksDone) { stacksDone = readStacks(pc, stacksAsk, lastUpdateAt); }
      if (refsAsk && !refsDone && inWorld) { refsDone = readRefs(pc, refsAsk); }
      if (skyAsk && !skyDone && inWorld) { skyDone = skyStep(skyAsk, lastUpdateAt); }
      if (watchesHits && facedActor && inWorld) {
        try { readHealth(lastUpdateAt); } catch (e) { log('could not read the faced actor\'s health:', e); }
      }
      if (bonesAsk && inWorld) {
        try { readBones(pc, bonesAsk, lastUpdateAt); } catch (e) { log('could not read the bones of the creatures around:', e); }
      }
      if (cropAsk) {
        try { cropRead = readCrop(pc, cropAsk, lastUpdateAt); }
        catch (e) { cropRead = { at: lastUpdateAt, error: String(e) }; }
      }
    }
  } catch (e) { if (gearAsk && !gearDone) { gearDone = { ok: false, note: 'threw: ' + e }; } else { log('could not read how the character moves:', e); } }
});

// Presses on a crop plot (#7472). Farming answers a press on a plot it has
// emptied: that press sows it. After a bring-in the server shows the plot
// picked on this machine (showPicked), so a watch of a press says whether
// this game still sent the activation for a picked crop, with what was under
// the crosshair, whether the game holds the plot picked, and the pack's
// count of the produce. Only a run that watches a press hooks it.
if (steps.some(function (s) { return s && s.do === 'watch' && s.what === 'activate'; })) {
  sp.on('activate', function (e) {
    try {
      if (!e || !e.target || !e.caster || e.caster.getFormID() !== 0x14) { return; }
      presses.push({ at: Date.now(), ref: e.target.getFormID() >>> 0 });
      if (presses.length > 64) { presses.shift(); }
    } catch (err) { log('could not note a press:', err); }
  });
}
// The character's own blows (#9552): the game's hit event for every blow
// whose aggressor is the character, with what it struck, with what and how.
// Only a run that watches blows hooks it.
if (watchesHits) {
  sp.on('hit', function (e) {
    try {
      if (!e || !e.aggressor || (e.aggressor.getFormID() >>> 0) !== 0x14) { return; }
      const id = function (f) { try { return f ? f.getFormID() >>> 0 : 0; } catch (err) { return 0; } };
      hits.push({ at: Date.now(), target: id(e.target), source: id(e.source), projectile: id(e.projectile),
        power: !!e.isPowerAttack, sneak: !!e.isSneakAttack, bash: !!e.isBashAttack, blocked: !!e.isHitBlocked });
      if (hits.length > 64) { hits.shift(); }
    } catch (err) { log('could not note a blow:', err); }
  });
}
// The faced actor's health as this game holds it, on every update: what the
// server sent for it, and what this game took off it itself.
function readHealth(now) {
  const a = sp.Actor.from(sp.Game.getFormEx(facedActor));
  if (!a) { return; }
  healthSeen.push({ t: now, id: facedActor, hp: a.getActorValue('Health'), pct: a.getActorValuePercentage('Health'), dead: !!a.isDead() });
  if (healthSeen.length > 600) { healthSeen.splice(0, healthSeen.length - 600); }
}
function readCrop(pc, ask, now) {
  const ref = facedCrop ? sp.ObjectReference.from(sp.Game.getFormEx(facedCrop)) : null;
  const r = sp.Game.getCurrentCrosshairRef();
  const form = ask.form ? formOfDesc(ask.form) : null;
  return { at: now, harvested: ref ? !!ref.isHarvested() : null, crosshair: r ? refName(r) : '',
    onCrop: !!(r && facedCrop && (r.getFormID() >>> 0) === facedCrop),
    count: form ? pc.getItemCount(form) : null };
}

// The bones of the creatures around the character (#8603). On the 9 Dec Dev
// playtest a Falmer's skirt went up during a fight in Chillwind Depths. The
// skirt is Skyrim's own Falmer body, skinned to the eight LoinCloth bones
// under the pelvis, and the installed skeleton holds those bones, the ragdoll
// and the mappers exactly as Skyrim's does (read on One, 13 Dec), so what
// moves the skirt is whatever moves those bones while the game runs. A watch
// of bones reads, on every update, each named node of every creature of that
// race in the character's cell against the "from" node: how far above it
// (up), ahead of it (fwd) and to its right (side), in the creature's own
// heading. It writes a "bones-event" line, with the creature's animation
// state and the last animation events the game sent for it, each time a
// node rises above "above" units under the "from" node or jumps more than
// "jump" units in one update, a "bones-sample" line for each creature every
// "every" ms, and one "bones" line a creature at the end with the lowest,
// highest and mean height of each node. The first "shots" events each ask
// for a picture, two seconds apart. A measurement: it passes either way.
const NPC_FORM_TYPE = 43;
const BONE_BOOLS = ['IsAttacking', 'IsPowerAttacking', 'IsStaggering', 'IsRecoiling', 'IsBlocking', 'IsSneaking', 'bInJumpState', 'bAnimationDriven', 'bIsSynced'];
const BONE_INTS = ['iState', 'iSyncIdleLocomotion'];
if (steps.some(function (s) { return s && s.do === 'watch' && s.what === 'bones'; })) {
  try {
    sp.hooks.sendAnimationEvent.add({
      enter: function (ctx) {
        const id = ctx.selfId >>> 0;
        const name = String(ctx.animEventName || '');
        if (!name || id === 0x14) { return; }
        const list = animSeen[id] || (animSeen[id] = []);
        // Told a frame late on this thread (#9057): time is when the game sent it.
        list.push((ctx.time || Date.now()) + ' ' + name);
        if (list.length > 12) { list.shift(); }
      },
      leave: function () { }
    }, 0, 0xffffffff);
  } catch (e) { log('could not watch the animation events of creatures:', e); }
}
function boneStateOf(pc, ac) {
  const o = {};
  const put = function (k, fn) { try { o[k] = fn(); } catch (e) { o[k] = 'threw'; } };
  BONE_BOOLS.forEach(function (n) { put(n, function () { return ac.getAnimationVariableBool(n) ? 1 : 0; }); });
  BONE_INTS.forEach(function (n) { put(n, function () { return ac.getAnimationVariableInt(n); }); });
  put('Speed', function () { return Math.round(ac.getAnimationVariableFloat('Speed')); });
  put('combat', function () { return ac.isInCombat() ? 1 : 0; });
  put('drawn', function () { return ac.isWeaponDrawn() ? 1 : 0; });
  put('dead', function () { return ac.isDead() ? 1 : 0; });
  put('ai', function () { return ac.isAIEnabled() ? 1 : 0; });
  put('sit', function () { return ac.getSitState(); });
  put('scale', function () { return Math.round(ac.getScale() * 100) / 100; });
  put('dist', function () { return Math.round(ac.getDistance(pc)); });
  return o;
}
function readBones(pc, s, now) {
  const N = sp.NetImmerse;
  const cell = pc.getParentCell();
  if (!N || !cell) { return; }
  const want = String(s.race || '').toLowerCase();
  const from = String(s.from || 'NPC Pelvis [Pelv]');
  const nodes = Array.isArray(s.nodes) ? s.nodes.map(String) : [];
  const above = Number.isFinite(Number(s.above)) ? Number(s.above) : -10;
  const jump = Number(s.jump) || 15;
  const every = Number(s.every) || 1000;
  const most = Number(s.rows) || 400;
  const mostSamples = Number(s.samples) || 1200;
  const shots = Number(s.shots) || 0;
  const tenth = function (v) { return Math.round(v * 10) / 10; };
  const hex = function (f) { try { return f ? (f.getFormID() >>> 0).toString(16) : ''; } catch (e) { return ''; } };
  // The cell's filter is the form type of each reference's base object, not
  // of the reference: a creature is a Character (62) placed from an NPC
  // record (43), so 43 lists every creature and 62 lists none. The 22 Dec
  // run asked for 62 and read no Falmer through a three-minute fight.
  const count = cell.getNumRefs(NPC_FORM_TYPE);
  for (let i = 0; i < count; i++) {
    const ref = cell.getNthRef(i, NPC_FORM_TYPE);
    const ac = ref ? sp.Actor.from(ref) : null;
    if (!ac) { continue; }
    const id = ac.getFormID() >>> 0;
    if (id === 0x14) { continue; }
    let seen = bonesSeen[id];
    if (!seen) {
      const race = ac.getRace();
      const raceName = race ? String(race.getName() || '') : '';
      if (want && raceName.toLowerCase().indexOf(want) < 0) { bonesSeen[id] = { skip: true }; continue; }
      const base = ac.getBaseObject();
      seen = bonesSeen[id] = { id: id.toString(16), base: hex(base), name: base ? String(base.getName() || '') : '',
        race: hex(race), raceName: raceName, frames: 0, nodes: {}, last: {}, over: {}, events: 0, sampledAt: 0 };
      write({ t: 'bones-actor', label: String(s.label || ''), id: seen.id, base: seen.base, name: seen.name, race: seen.race, raceName: raceName });
    }
    if (seen.skip || !ac.is3DLoaded()) { continue; }
    if (N.hasNode(ac, from, false) !== true) {
      if (!seen.noFrom) { seen.noFrom = true; write({ t: 'bones-event', label: String(s.label || ''), id: seen.id, note: 'no node ' + from }); }
      continue;
    }
    const fx = N.getNodeWorldPositionX(ac, from, false), fy = N.getNodeWorldPositionY(ac, from, false), fz = N.getNodeWorldPositionZ(ac, from, false);
    // Papyrus heading: 0 north (+y), turning clockwise.
    const h = ac.getAngleZ() * Math.PI / 180;
    const read = {};
    const rose = [], jumped = [];
    seen.frames++;
    nodes.forEach(function (nm) {
      if (N.hasNode(ac, nm, false) !== true) { read[nm] = null; return; }
      const dx = N.getNodeWorldPositionX(ac, nm, false) - fx, dy = N.getNodeWorldPositionY(ac, nm, false) - fy;
      const dz = N.getNodeWorldPositionZ(ac, nm, false) - fz;
      const r = { up: tenth(dz), fwd: tenth(dx * Math.sin(h) + dy * Math.cos(h)), side: tenth(dx * Math.cos(h) - dy * Math.sin(h)) };
      read[nm] = r;
      const k = seen.nodes[nm] || (seen.nodes[nm] = { lo: dz, hi: dz, sum: 0, n: 0 });
      k.lo = Math.min(k.lo, dz); k.hi = Math.max(k.hi, dz); k.sum += dz; k.n++;
      const prev = seen.last[nm];
      const isOver = dz > above;
      if (isOver && !seen.over[nm]) { rose.push(nm); }
      seen.over[nm] = isOver;
      if (prev && Math.abs(r.up - prev.up) > jump) { jumped.push(nm); }
      seen.last[nm] = r;
    });
    if ((rose.length || jumped.length) && bonesState.rows < most) {
      bonesState.rows++;
      seen.events++;
      const row = { t: 'bones-event', label: String(s.label || ''), id: seen.id, rose: rose, jumped: jumped, nodes: read,
        state: boneStateOf(pc, ac), anims: (animSeen[id] || []).slice() };
      if (bonesState.shots < shots && now - bonesState.shotAt >= 2000) {
        bonesState.shots++;
        bonesState.shotAt = now;
        row.shot = 'bones-' + seen.id + '-' + bonesState.shots;
        ask('shot', row.shot);
      }
      write(row);
    }
    if (now - seen.sampledAt >= every && bonesState.samples < mostSamples) {
      seen.sampledAt = now;
      bonesState.samples++;
      write({ t: 'bones-sample', label: String(s.label || ''), id: seen.id, nodes: read, state: boneStateOf(pc, ac) });
    }
  }
}

// Sitting down and getting up, the character's own only, as results lines:
// whether somebody lay down in a bed is what #6712 asks.
sp.on('furnitureEnter', function (e) {
  try {
    if (!e || !e.actor || e.actor.getFormID() !== 0x14) { return; }
    noteFurniture(e, true);
    write({ t: 'furniture', enter: true, bed: isBed(e.target), ref: e.target ? refName(e.target) : '' });
  } catch (err) { log('could not note sitting down:', err); }
});
sp.on('furnitureExit', function (e) {
  try {
    if (!e || !e.actor || e.actor.getFormID() !== 0x14) { return; }
    noteFurniture(e, false);
    write({ t: 'furniture', enter: false, bed: isBed(e.target), ref: e.target ? refName(e.target) : '' });
  } catch (err) { log('could not note getting up:', err); }
});

// Every message the page sends, kept with when it came, so a step can look
// for one that arrived since the step before it started. Our own page
// answers come back here too, under 'thornswood-test'.
const messages = [];
const pageAnswers = {};
sp.on('browserMessage', function (e) {
  const a = (e && e.arguments) || [];
  if (a[0] === 'thornswood-test' && a[1] === 'page') {
    pageAnswers[String(a[2])] = String(a[3]);
    return;
  }
  messages.push({ at: Date.now(), args: a.map(function (x) { return String(x); }) });
  if (messages.length > 500) { messages.shift(); }
});

function matches(args, want) {
  for (let i = 0; i < want.length; i++) {
    if (String(args[i]) !== String(want[i])) { return false; }
  }
  return true;
}

// --------------------------------------------------- asking the runner ----
let askNo = 0;
let ackSeen = null;
let ackReadAt = 0;
function ask(what, arg) {
  askNo++;
  const row = { t: 'ask', n: askNo, do: what, arg: arg };
  if (what === 'wheel' || what === 'turn' || what === 'click' || what === 'move') { row.i = at; }
  write(row);
  return askNo;
}
function readAck(n) {
  const now = Date.now();
  if ((!ackSeen || ackSeen.n !== n) && now - ackReadAt >= 250) {
    ackReadAt = now;
    try {
      const reply = JSON.parse(String(fs.readFileSync(ACK, 'utf8')).trim());
      // Older runners write just the ask number. That can still finish a
      // screenshot, but it says nothing about keyboard delivery.
      ackSeen = typeof reply === 'number' ? { n: reply, legacy: true } : reply;
    } catch (e) { }
  }
  return ackSeen && ackSeen.n === n ? ackSeen : null;
}
function acked(n) {
  return !!readAck(n);
}

// ----------------------------------------------------------- the steps ----
let at = 0;            // the step being run
let stepAt = 0;        // when it started
let prevAt = 0;        // when the step before it started
let waitingAsk = 0;    // the ask this step waits on
let pageId = '';       // the page question this step waits on
let pageAskedAt = 0;
let failing = false;   // the fail screenshot is being taken
let failNote = '';     // what the failing step said
let finished = false;
let passed = 0;
// Test tasks (#5197): steps that carry "task": <issue> belong to that test
// task. One that fails ends its task, not the run: the run goes on at the
// first step of the next task, so one list checks many tasks and each has its
// own "task" results line, passed or failed.
const failedTasks = [];
let inventoryKey = null;
let cameraInputStart = null;
let cameraInputRequest = null;

function isCameraInput(step) {
  return step && ((step.do === 'wheel' && (step.delta === 120 || step.delta === -120)) ||
    (step.do === 'turn' && (step.delta === 96 || step.delta === -96)));
}

// Camera traces run only in opted-in steps and write local receipts. This
// plugin observes game state while the runner delivers requested mouse input.
// buttonEvent is delivered outside the update/Papyrus context, so its "before"
// is the last update sample (with its age), not a synchronous camera read.
if (steps.some(s => s && s.cameraTrace === true)) {
  const seen = new Set();
  const menus = ['Loading Menu', 'Main Menu', 'RaceSex Menu', 'InventoryMenu',
    'TweenMenu', 'Console Native UI Menu', 'Dialogue Menu'];
  let active = null;
  let receipts = 0;
  let inputCount = 0;
  let traceUntil = 0;
  function safe(read) { try { return read(); } catch (e) { return null; } }
  function number(value) { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
  function id(value) { return Number.isInteger(value) && value > 0 && value <= 0xffffffff ? value : null; }
  function point(value) {
    return Array.isArray(value) && value.length === 3 && value.every(v => number(v) !== null) ? value.slice() : null;
  }
  function flag(read) { const value = safe(read); return typeof value === 'boolean' ? value : null; }
  function fieldOfView() {
    const raw = sp.getCameraFOV();
    if (!raw) { return null; }
    const { world, firstPerson, defaultWorld, defaultFirstPerson } = raw;
    if (![world, firstPerson, defaultWorld, defaultFirstPerson].every(v =>
        Number.isFinite(v) && v > 0 && v < 180)) { return null; }
    return { world, firstPerson, defaultWorld, defaultFirstPerson };
  }
  function sample() {
    const pc = safe(() => sp.Game.getPlayer());
    const actorXYZ = point(safe(() => [pc.getPositionX(), pc.getPositionY(), pc.getPositionZ()]));
    const cell = id(safe(() => pc.getParentCell().getFormID()));
    const world = id(safe(() => pc.getWorldSpace().getFormID()));
    let owner = null;
    const text = safe(() => sp.storage.ownerOutfitDiagnostic);
    if (typeof text === 'string' && text.length <= 32768) {
      owner = safe(() => JSON.parse(text));
    }
    const targetXYZ = point(owner && owner.target && owner.target.pos);
    const targetWorld = id(owner && owner.target && owner.target.worldOrCell);
    const ownerEpoch = owner && Number.isSafeInteger(owner.epoch) && owner.epoch >= 0 ? owner.epoch : null;
    const targetAt = number(owner && owner.at);
    const targetAgeMs = targetAt !== null && targetAt <= Date.now() ? Date.now() - targetAt : null;
    const targetLocationMatches = targetWorld !== null && (targetWorld === world || targetWorld === cell);
    const camera = safe(() => sp.Game.getCameraState());
    return { sampledAt: Date.now(), actorXYZ: actorXYZ, cell: cell, world: world,
      actorScale: number(safe(() => pc.getScale())), loaded: flag(() => pc.is3DLoaded()),
      targetXYZ: targetXYZ, targetWorld: targetWorld, targetAgeMs: targetAgeMs, ownerEpoch: ownerEpoch,
      targetLocationMatches: targetLocationMatches,
      actorTargetZ: actorXYZ && targetXYZ && targetLocationMatches ? actorXYZ[2] - targetXYZ[2] : null,
      cameraState: Number.isInteger(camera) && camera >= 0 && camera <= 15 ? camera : null,
      fov: safe(fieldOfView),
      // The pinned public API has no camera world-position getter. Mode and
      // actor height cannot be substituted for actual camera displacement.
      cameraWorldAvailable: false, cameraWorldXYZ: null, cameraActorDistance: null,
      browserFocus: flag(() => sp.browser.isFocused()),
      cameraControls: flag(() => sp.Game.isCamSwitchControlsEnabled()),
      lookingControls: flag(() => sp.Game.isLookingControlsEnabled()),
      menus: menus.filter(name => !!openMenus[name]) };
  }
  function record(phase, value, input) {
    if (receipts >= 64) { return; }
    const row = { t: 'camera-trace', phase: phase, i: active.i, sample: value };
    if (input) {
      row[input.kind] = input.n;
      row.direction = input.direction;
      row.eventSource = input.platform ? 'platform-request' : 'game-buttonEvent';
      row[input.kind + 'At'] = input.at;
      row.beforeSampleAgeMs = Math.max(0, input.at - input.before.sampledAt);
      if (input.platform) {
        row.requestedDelta = input.delta;
        row.platformAccepted = input.acknowledged ? input.acknowledged.ok : null;
        row.platformAckAt = input.acknowledged ? input.acknowledged.at : null;
        if (input.kind === 'turn') { row.gameMouseObserved = input.gameMouseObserved; }
      }
      if (!phase.endsWith('-before')) {
        const before = input.before;
        row.sameOwnerEpoch = before.ownerEpoch !== null && before.ownerEpoch === value.ownerEpoch &&
          before.targetWorld === value.targetWorld && before.cell === value.cell && before.world === value.world;
        row.actorDeltaXYZ = before.actorXYZ && value.actorXYZ && before.cell === value.cell && before.world === value.world
          ? value.actorXYZ.map((v, i) => v - before.actorXYZ[i]) : null;
      }
    }
    receipts++;
    write(row);
  }
  cameraInputStart = function (kind, delta) {
    if (!active || active.i !== at || Date.now() >= active.until || inputCount >= 8 || receipts >= 63) { return false; }
    let direction = delta > 0 ? 'right' : 'left';
    if (kind === 'wheel') { direction = delta > 0 ? 'up' : 'down'; }
    cameraInputRequest = { kind: kind, n: ++inputCount, direction: direction, delta: delta, at: Date.now(),
      before: active.last, platform: true, acknowledged: null, after: false, done: false, gameMouseObserved: false };
    active.pending.push(cameraInputRequest);
    record(kind + '-request-before', cameraInputRequest.before, cameraInputRequest);
    return true;
  };
  sp.on('buttonEvent', function (e) {
    if (!active || finished || failing || at !== active.i || Date.now() >= active.until || inputCount >= 8 ||
        !e || e.device !== 1 || (e.code !== 8 && e.code !== 9) || !e.isDown || e.isUp || e.isRepeating || e.isHeld) { return; }
    // Native ButtonEventData exports the device-local mouse idCode (8/9),
    // not the 256-offset DxScanCode enum (264/265).
    const wheel = { kind: 'wheel', n: ++inputCount, direction: e.code === 8 ? 'up' : 'down', at: Date.now(), before: active.last, after: false };
    active.pending.push(wheel);
    record('wheel-before', wheel.before, wheel);
  });
  if (steps.some(s => s && s.do === 'turn' && s.cameraTrace === true)) {
    sp.on('mouseMove', function (e) {
      const turn = cameraInputRequest;
      if (!active || finished || failing || at !== active.i || Date.now() >= active.until ||
          !turn || turn.kind !== 'turn' || turn.done || !active.pending.includes(turn)) { return; }
      if (e && e.device === 1 && Number.isFinite(e.inputX) && e.inputX * turn.delta > 0) {
        turn.gameMouseObserved = true;
      }
    });
  }
  sp.on('update', function () {
    const now = Date.now();
    if (active && (finished || failing || at !== active.i || now >= active.until || receipts >= 63)) {
      record('end', active.last);
      active = null;
    }
    if (finished || failing) { return; }
    const step = steps[at];
    const timed = step && step.do === 'wait' && step.for === 'time' && Number.isFinite(step.ms) && step.ms > 0;
    if (!active && receipts < 63 && (!traceUntil || now < traceUntil) && !seen.has(at) && step && step.cameraTrace === true && (timed || isCameraInput(step))) {
      seen.add(at);
      if (!traceUntil) { traceUntil = now + 30000; }
      active = { i: at, until: timed ? Math.min(now + step.ms, traceUntil) : traceUntil, last: sample(), pending: [] };
      record('start', active.last);
    }
    if (!active) { return; }
    const due = active.pending.some(w => (!w.platform || w.acknowledged) && (!w.after || now - (w.acknowledged ? w.acknowledged.at : w.at) >= 250));
    if (!due && now - active.last.sampledAt < 250) { return; }
    const value = sample();
    for (const input of active.pending) {
      if (input.platform && !input.acknowledged) { continue; }
      const since = input.acknowledged ? input.acknowledged.at : input.at;
      const phase = input.kind + (input.platform ? '-ack' : '');
      if (!input.after) { record(phase + '-after', value, input); input.after = true; }
      else if (now - since >= 250) { record(phase + '-settled', value, input); input.done = true; }
    }
    active.pending = active.pending.filter(w => !w.done);
    if (value.cameraState !== active.last.cameraState) { record('state', value); }
    else if (JSON.stringify(value.fov) !== JSON.stringify(active.last.fov)) { record('fov', value); }
    active.last = value;
  });
}

// Windows acknowledging a press and Skyrim routing it are two observations.
// Only explicitly traced script steps can log their own requested key.
if (steps.some(s => s && s.do === 'key' && s.inventoryTrace === true)) {
  sp.on('buttonEvent', function (e) {
    if (finished || failing || !inventoryKey ||
        !e || e.device !== 0 || e.code !== inventoryKey.code || e.isRepeating || e.isHeld) return;
    // A stalled first opening can outlast the usual five-second receipt window.
    const opening = packTrace && packTrace.i === inventoryKey.i;
    const now = Date.now();
    if (now > (opening ? packTrace.until : inventoryKey.until)) return;
    const phase = e.isDown && !e.isUp ? 'down' : e.isUp && !e.isDown ? 'up' : '';
    if (!phase || inventoryKey[phase]) return;
    inventoryKey[phase] = true;
    if (phase === 'down' && opening) packTrace.inputMs = now - packTrace.start;
    const action = e.userEventName === 'Quick Inventory' ? 'inventory' : e.userEventName ? 'other' : 'none';
    write({ t: 'inventory-key', i: inventoryKey.i, phase: phase, action: action,
      inventoryOpen: !!openMenus['InventoryMenu'] });
  });
}

function pass(note) {
  write({ t: 'step', i: at, do: steps[at].do, ok: true, ms: Date.now() - stepAt, note: note || '' });
  passed++;
  next();
}
function fail(note) {
  finishPackTrace('failed', Date.now());
  write({ t: 'step', i: at, do: steps[at].do, ok: false, ms: Date.now() - stepAt, note: note || '' });
  log('step', at, 'failed:', note);
  failNote = String(note || '');
  failing = true;
  waitingAsk = ask('shot', 'fail-' + at);
  stepAt = Date.now();
}
// A wait with "skip": n that does not see what it waits for in its time is
// no failure: what it waits for happens only sometimes (creation, for a
// character the server has not got), and the next n steps are the ones that
// deal with it, so they are passed over and said so.
function skipOn(note) {
  const s = steps[at];
  const n = Math.max(0, Math.floor(Number(s.skip) || 0));
  write({ t: 'step', i: at, do: s.do, ok: true, ms: Date.now() - stepAt, note: note + ', so the next ' + n + ' step(s) are skipped' });
  passed++;
  next();
  for (let k = 0; k < n && at < steps.length; k++) {
    write({ t: 'step', i: at, do: steps[at].do, ok: true, ms: 0, note: 'skipped' });
    passed++;
    next();
  }
}
function taskOf(i) {
  const s = steps[i];
  return s && s.task !== undefined ? String(s.task) : '';
}
function next() {
  const task = taskOf(at);
  at++;
  if (task && taskOf(at) !== task) finishPackTrace('ended', Date.now());
  if (task && taskOf(at) !== task && failedTasks.indexOf(task) < 0) { write({ t: 'task', task: task, ok: true }); }
  prevAt = stepAt;
  stepAt = Date.now();
  waitingAsk = 0;
  pageId = '';
  pointing = null;
  seatHold = null;
}
// The failing step of a task has had its screenshot: the task is failed and
// the run goes on at the next task's first step.
function failTask() {
  const task = taskOf(at);
  failedTasks.push(task);
  write({ t: 'task', task: task, ok: false, step: at, note: failNote });
  failing = false;
  while (at < steps.length && taskOf(at) === task) { at++; }
  prevAt = stepAt;
  stepAt = Date.now();
  waitingAsk = 0;
  pageId = '';
  pointing = null;
  faceAsked = '';
  faceRef = '';
  faceDone = null;
  faceTry = null;
  seatPress = null; seatExitPress = null; seatHold = null; confirmedSeatEntry = null;
  gearAsk = null;
  gearDone = null;
  stacksAsk = null;
  stacksDone = null;
  refsAsk = null;
  refsDone = null;
  skyAsk = null;
  skyDone = null;
  cropAsk = null;
  cropRead = null;
  bonesAsk = null;
  makerStop();
}
function tasksNote() {
  return failedTasks.length ? 'test task(s) failed: ' + failedTasks.map(function (t) { return '#' + t; }).join(', ') : '';
}
function end(ok, note) {
  finishPackTrace('ended', Date.now());
  finished = true;
  write({ t: 'done', ok: ok, passed: passed, steps: steps.length, note: note || '' });
  log('run', runId, ok ? 'passed' : 'failed', passed + '/' + steps.length);
  ask('end', ok ? 'pass' : 'fail');
}

function answerPasses(a) {
  return a !== undefined && a !== '' && a !== 'false' && a !== 'null' && a !== 'undefined' && a !== '0' && a.charAt(0) !== '!';
}

// Asks the page one expression; its answer comes back under pageId.
function askPage(js, now) {
  pageId = runId + '-' + at + '-' + now;
  pageAskedAt = now;
  const src = 'try{var r=(' + js + ');window.skyrimPlatform.sendMessage("thornswood-test","page",' +
    JSON.stringify(pageId) + ',String(r));}catch(e){try{window.skyrimPlatform.sendMessage("thornswood-test","page",' +
    JSON.stringify(pageId) + ',"!"+e);}catch(e2){}}';
  try { sp.browser.executeJavaScript(src); } catch (e) { fail('executeJavaScript threw: ' + e); }
}

/*
  Pointing the mouse (#10431). The runner can only move Windows' mouse by so
  much, and how far the game's arrow goes for it is the game's affair, so a
  point step moves, reads from the page where the mouse is now, and moves again
  until it is on the spot. The page's own last mouse move is what a click goes
  by. Once there it draws a thin cross on that spot, for a picture that shows
  whether the arrow's tip is on it, and keeps what the next click lands on:
  __tsPoint.clicked() says it, for the page step after the click.

  pointPage runs in the page, so it may use nothing of this file's.
*/
function pointPage(find, side, inside, within) {
  var P = window.__tsPoint;
  if (!P) {
    P = window.__tsPoint = { x: null, y: null, clicks: [] };
    window.addEventListener('mousemove', function (e) { P.x = e.clientX; P.y = e.clientY; }, true);
    window.addEventListener('mousedown', function () { P.downAt = performance.now(); }, true);
    window.addEventListener('click', function (e) {
      var one = { x: e.clientX, y: e.clientY, on: P.aim && (P.aim === e.target || P.aim.contains(e.target)), what: P.words(e.target), ms: 0 };
      P.clicks.push(one);
      if (P.cross) { P.cross.remove(); P.cross = null; }
      // The page has drawn what the click did by the second frame after it.
      requestAnimationFrame(function () { requestAnimationFrame(function () { one.ms = Math.round(performance.now() - P.downAt); }); });
    }, true);
    P.words = function (el) { return el ? (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('class') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40) : 'nothing'; };
    P.clicked = function () {
      var c = P.clicks[0];
      if (!c || !c.ms) { return c ? '' : '!no click has come'; }
      return (c.on ? 'the click landed on "' : '!the click missed "' + P.label + '" and landed on "') + c.what + '" at ' + c.x + ',' + c.y + ', drawn ' + c.ms + ' ms after the button went down';
    };
  }
  var el = find();
  if (!el) { return ''; }
  var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (!r.width || !r.height) { return ''; }
  if (side === 'left') { x = r.left + inside; }
  if (side === 'right') { x = r.right - inside; }
  if (side === 'top') { y = r.top + inside; }
  if (side === 'bottom') { y = r.bottom - inside; }
  P.aim = el; P.label = P.words(el); P.clicks = [];
  var under = document.elementFromPoint(P.x || 0, P.y || 0), on = under && (el === under || el.contains(under));
  if (P.cross) { P.cross.remove(); P.cross = null; }
  if (on && Math.abs(P.x - x) <= within && Math.abs(P.y - y) <= within) {
    P.cross = document.createElement('div');
    P.cross.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
    [[P.x - 40, P.y, 81, 1], [P.x, P.y - 40, 1, 81]].forEach(function (b) {
      var line = document.createElement('div');
      line.style.cssText = 'position:fixed;pointer-events:none;background:#f0f;left:' + b[0] + 'px;top:' + b[1] + 'px;width:' + b[2] + 'px;height:' + b[3] + 'px';
      P.cross.appendChild(line);
    });
    document.documentElement.appendChild(P.cross);
  }
  return JSON.stringify({ x: P.x, y: P.y, toX: Math.round(x), toY: Math.round(y), there: !!P.cross, label: P.label, under: P.words(under), w: window.innerWidth, h: window.innerHeight });
}
const POINT_MOST = 600; // the furthest one move goes either way, which the runner holds it to
let pointing = null;
function pointStep(s, now, late) {
  if (!pointing) { pointing = { moves: 0, gain: [1, 1], from: null, asked: null, last: null, readAt: 0 }; }
  const p = pointing;
  if (late) {
    const l = p.last;
    fail(p.broke ? 'the page said ' + p.broke : !l ? 'the page has no such thing to point at' : 'the mouse did not get onto "' + l.label + '" at ' + l.toX + ',' + l.toY + ' in ' + p.moves + ' moves: it is at ' + l.x + ',' + l.y + ' on "' + l.under + '"');
    return;
  }
  if (waitingAsk) {
    const reply = readAck(waitingAsk);
    if (!reply) { return; }
    waitingAsk = 0;
    if (reply.ok !== true || reply.legacy) { fail(String(reply.note || 'the runner did not confirm the move; update Run-RealClient.ps1')); return; }
    // The game takes the move in on its next frames.
    p.readAt = now + 150;
    return;
  }
  if (now < p.readAt) { return; }
  const answer = pageId ? pageAnswers[pageId] : undefined;
  if (answer !== undefined) { p.broke = answer.charAt(0) === '!' ? answer : ''; }
  if (!answerPasses(answer)) {
    if (!pageId || now - pageAskedAt >= 500) {
      askPage('(' + pointPage.toString() + ')(function(){return ' + String(s.el) + ';},' + JSON.stringify(String(s.side || '')) + ',' + (Number(s.inside) || 4) + ',' + (Number(s.within) || 2) + ')', now);
    }
    return;
  }
  pageId = '';
  let at1;
  try { at1 = JSON.parse(answer); } catch (e) { fail('the page answered ' + answer); return; }
  p.last = at1;
  if (at1.there) {
    write({ t: 'point', i: at, label: at1.label, side: String(s.side || 'middle'), x: at1.x, y: at1.y, w: at1.w, h: at1.h, moves: p.moves });
    pass('on "' + at1.label + '", ' + (s.side || 'middle') + ', at ' + at1.x + ',' + at1.y + ' of ' + at1.w + ' x ' + at1.h + ', ' + p.moves + ' moves');
    return;
  }
  const here = [at1.x, at1.y], size = [at1.w, at1.h], to = [at1.toX, at1.toY];
  const known = here[0] !== null && here[1] !== null;
  // How far the arrow goes for one of Windows' steps, from the move before.
  // One that ended at the window's edge was cut short and says nothing.
  if (known && p.from && p.asked) {
    for (let k = 0; k < 2; k++) {
      const went = here[k] - p.from[k];
      if (Math.abs(p.asked[k]) >= 4 && went * p.asked[k] > 0 && here[k] > 1 && here[k] < size[k] - 2) { p.gain[k] = Math.min(20, Math.max(0.05, went / p.asked[k])); }
    }
  }
  const move = [0, 1].map(function (k) {
    if (!known) { return 8; } // the page has not been told of a mouse yet
    const d = to[k] - here[k];
    const n = Math.round(d / p.gain[k]) || Math.sign(d);
    return Math.max(-POINT_MOST, Math.min(POINT_MOST, n));
  });
  if (!move[0] && !move[1]) { p.readAt = now + 250; return; } // on the spot, with something still over it
  p.from = known ? here : null;
  p.asked = move;
  p.moves++;
  waitingAsk = ask('move', { dx: move[0], dy: move[1] });
}

let clawSample = '';
function sampleClaw(step) {
  const pc = sp.Game.getPlayer();
  if (!pc || !pc.getRace() || pc.getRace().getFormID() !== 0x13745 ||
      pc.getEquippedItemType(0) !== 0 || pc.getEquippedItemType(1) !== 0) {
    fail('Use a Khajiit with both hands empty for the claw check');
    return;
  }
  const state = {};
  function read(key, fn) {
    try { state[key] = fn(); } catch (e) { state[key] = null; }
  }
  read('IsBeastRace', () => pc.getAnimationVariableBool('IsBeastRace'));
  read('IsAttacking', () => pc.getAnimationVariableBool('IsAttacking'));
  read('iState', () => pc.getAnimationVariableInt('iState'));
  read('Speed', () => Math.round(pc.getAnimationVariableFloat('Speed')));
  const signature = JSON.stringify([at, state]);
  if (signature !== clawSample) {
    clawSample = signature;
    write({ t: 'claw', i: at, button: step.button, forward: step.forward, state });
  }
}

stepAt = Date.now();
prevAt = stepAt;

sp.on('tick', function () {
  if (finished) { return; }
  const now = Date.now();
  if (packTrace && now >= packTrace.until) finishPackTrace('timeout', now);

  if (failing) {
    if (acked(waitingAsk) || now - stepAt > TIMEOUT) {
      if (taskOf(at)) { failTask(); } else { end(false, ['step ' + at + ' failed', tasksNote()].filter(Boolean).join('; ')); }
    }
    return;
  }
  if (at >= steps.length) { end(failedTasks.length === 0, tasksNote()); return; }

  const s = steps[at] || {};
  if (s.clawTrace && (s.do === 'click' || s.do === 'watch')) {
    try { sampleClaw(s); } catch (e) { fail('claw sample: ' + e); }
    if (failing || finished || steps[at] !== s) { return; }
  }
  const limit = Number(s.timeout) || TIMEOUT;
  const late = now - stepAt > limit;

  switch (s.do) {
    case 'wheel':
    case 'turn': {
      if (s.cameraTrace !== true || !isCameraInput(s)) {
        fail('a camera input step needs cameraTrace and one supported signed delta'); return;
      }
      if (late) { fail('the camera input request or its samples did not complete'); return; }
      if (!waitingAsk) {
        // The update handler must capture the before sample before Windows
        // receives this request. No game API is called from this tick.
        if (cameraInputStart && cameraInputStart(s.do, s.delta)) { waitingAsk = ask(s.do, s.delta); }
        return;
      }
      const reply = readAck(waitingAsk);
      if (reply && cameraInputRequest) {
        if (!cameraInputRequest.acknowledged) {
          cameraInputRequest.acknowledged = { ok: reply.ok === true, at: now };
          return;
        }
        if (cameraInputRequest.done) {
          if (cameraInputRequest.acknowledged.ok) { pass('Windows accepted one mouse event; camera observations are separate evidence'); }
          else { fail(String(reply.note || 'Windows did not accept the mouse request')); }
        }
      }
      return;
    }
    case 'wait': {
      if (s.for === 'menu') {
        // Open (or shut) now, or it opened (or closed) since the step before
        // this one started, as a message counts for the wait after a key.
        const want = s.open !== false;
        const name = String(s.menu);
        const since = want ? menuOpenedAt[name] : menuClosedAt[name];
        // Keep the menu open for the observation without treating a
        // genuinely empty pack or box as a failed open.
        if (want && packTrace && packTrace.menu === name && openMenus[name] &&
            packTrace.populatedMs === null && now - since < Number(s.observeItemsMs) && !late) return;
        if (!!openMenus[name] === want) { pass(); return; }
        if (since !== undefined && since >= prevAt) { pass(want ? 'it opened and closed again before this tick' : 'it closed and opened again before this tick'); return; }
      } else if (s.for === 'world') {
        if (worldNow()) { pass(); return; }
      } else if (s.for === 'shut') {
        // None of "menus" is open.
        const up = (Array.isArray(s.menus) ? s.menus : []).filter(function (m) { return !!openMenus[String(m)]; });
        if (!up.length) { pass(); return; }
        if (late) { fail('waited ' + limit + ' ms for ' + up.join(', ') + ' to shut'); }
        return;
      } else if (s.for === 'cell') {
        // In (or, with "in": false, not in) a cell whose name holds "name".
        const want = s.in !== false;
        const here = cellName.toLowerCase().indexOf(String(s.name || '').toLowerCase()) >= 0 && cellName !== '';
        if (worldNow() && here === want) { pass(cellName ? 'in ' + cellName : 'in an unnamed cell'); return; }
      } else if (s.for === 'crosshair') {
        if (s.what === 'bed' && crosshairBed) { pass('bed ' + crosshairBed); return; }
        if (s.what === 'seat' && crosshairSeat) { pass('seat ' + crosshairSeat); return; }
        if (s.what === 'driver' && crosshairDriver) { pass('driver ' + crosshairDriver); return; }
      } else if (s.for === 'furniture') {
        if (!inWorld || !seatObservation || now - seatObservation.at >= 1000) { fail('seat verification lost the world or native updates'); return; }
        const press = s.enter === false ? seatExitPress : seatPress;
        if (!facedSeat || !press || press.ref !== facedSeat) { fail('seat verification has no matching normal key press'); return; }
        const entries = furnitureEvents.filter(e => e.epoch > press.epoch && e.ref === facedSeat && e.enter);
        if (s.enter !== false && entries.length > 1) { fail('one seat press produced repeated furnitureEnter events'); return; }
        if (furnitureState && furnitureState.epoch > press.epoch && furnitureState.ref === facedSeat &&
            furnitureState.enter === (s.enter !== false) && seatObservation &&
            seatObservation.sit === (s.enter === false ? 0 : 3) &&
            (s.enter === false ? seatObservation.ref === 0 : seatObservation.ref === facedSeat)) {
          if (s.enter !== false) { confirmedSeatEntry = { epoch: furnitureEpoch, ref: facedSeat }; }
          pass('own furniture' + (s.enter === false ? 'Exit' : 'Enter') + ' and native state for ' + facedSeat.toString(16)); return;
        }
        if (late) { fail('seat verification saw no fresh own furniture' + (s.enter === false ? 'Exit' : 'Enter') + ' and matching native state for ' + facedSeat.toString(16) + ' in ' + limit + ' ms'); return; }
      } else if (s.for === 'seated') {
        const interval = Number(s.ms);
        if (!Number.isFinite(interval) || interval <= 0) { fail('seat verification needs a positive interval'); return; }
        if (!inWorld || !seatObservation || now - seatObservation.at >= 1000) { fail('seat verification lost the world or native updates'); return; }
        if (!confirmedSeatEntry || confirmedSeatEntry.epoch !== furnitureEpoch || confirmedSeatEntry.ref !== facedSeat) {
          fail('the confirmed seat entry changed before the hold'); return;
        }
        if (!seatHold) { seatHold = { epoch: furnitureEpoch, ref: facedSeat, last: seatObservation.at, samples: 0, maxGap: 0 }; }
        const sampleGap = seatObservation.at - seatHold.last;
        if (sampleGap > 1000) { fail('seat verification has an unobserved world gap of ' + sampleGap + ' ms'); return; }
        seatHold.maxGap = Math.max(seatHold.maxGap, sampleGap);
        if (!seatHold.samples || seatObservation.at !== seatHold.last) { seatHold.samples++; }
        seatHold.last = seatObservation.at;
        if (!furnitureState || !furnitureState.enter || furnitureEpoch !== seatHold.epoch ||
            furnitureState.ref !== seatHold.ref || seatObservation.sit !== 3 ||
            seatObservation.ref !== seatHold.ref) {
          fail('the seat was left or entered again before the full interval'); return;
        }
        if (now - stepAt >= interval) {
          write({ t: 'seated-observation', ref: facedSeat.toString(16), ms: now - stepAt, samples: seatHold.samples, maxGap: seatHold.maxGap });
          pass('remained in seat ' + facedSeat.toString(16) + ' for ' + (now - stepAt) + ' ms');
        }
        return;
      } else if (s.for === 'running') {
        // The world runs while a menu is up: update, which the game sends
        // only while it is not paused, kept coming for ms with no gap of a
        // second (#6408, #6428).
        if (lastUpdateAt && now - lastUpdateAt >= 1000) { fail('the game sent no update for ' + (now - lastUpdateAt) + ' ms, so the world stood still'); return; }
        if (now - stepAt >= (Number(s.ms) || 0)) { pass(updatesSince(stepAt) + ' updates in ' + (now - stepAt) + ' ms'); return; }
        return;
      } else if (s.for === 'time') {
        if (now - stepAt >= (Number(s.ms) || 0)) { pass(); return; }
        return;
      } else if (s.for === 'message') {
        const want = Array.isArray(s.match) ? s.match : [];
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i].at < prevAt) { break; }
          if (matches(messages[i].args, want)) { pass(messages[i].args.join(' ')); return; }
        }
      } else {
        fail('no such wait: ' + s.for);
        return;
      }
      if (late) {
        const what = 'waited ' + limit + ' ms for ' + (s.for === 'menu' ? s.menu + (s.open === false ? ' to close' : ' to open') : s.for === 'message' ? JSON.stringify(s.match) : s.for === 'crosshair' ? 'a ' + s.what + ' under the crosshair' : s.for === 'cell' ? (s.in === false ? 'a cell other than ' : 'the cell ') + s.name + ', and the character is in ' + (cellName || 'no named cell') : 'the world');
        if (Number(s.skip) > 0) { skipOn(what); } else { fail(what); }
      }
      return;
    }
    case 'page': {
      // Asked again every half second until the answer passes, because the
      // thing asked about (a panel drawn, a button there) may come later.
      // With "skipIf" and "skip": n, the answer skipIf names says what the
      // next n steps deal with is not here (a character the server has
      // already placed needs no Starting Location), so they are passed over.
      if (pageId && answerPasses(pageAnswers[pageId])) {
        if (Number(s.skip) > 0 && s.skipIf !== undefined && pageAnswers[pageId] === String(s.skipIf)) { skipOn('the page said ' + pageAnswers[pageId]); }
        else { pass(pageAnswers[pageId]); }
        return;
      }
      if (late) { fail('the page said ' + JSON.stringify(pageId ? pageAnswers[pageId] : undefined) + ' to ' + String(s.js).slice(0, 200)); return; }
      if (!pageId || now - pageAskedAt >= 500) { askPage(String(s.js), now); }
      return;
    }
    case 'point': pointStep(s, now, late); return;
    case 'stacks': {
      if (!stacksAsk) { stacksAsk = Object.assign({}, s); stacksDone = null; return; }
      if (stacksDone) {
        const done = stacksDone;
        stacksAsk = null; stacksDone = null;
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late) { stacksAsk = null; fail('no update came in ' + limit + ' ms to read the pack'); }
      return;
    }
    case 'refs': {
      if (!refsAsk) { refsAsk = Object.assign({}, s); refsDone = null; return; }
      if (refsDone) {
        const done = refsDone;
        refsAsk = null; refsDone = null;
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late) { refsAsk = null; fail('no update in the world came in ' + limit + ' ms to read the references'); }
      return;
    }
    case 'weather': {
      if (!skyAsk) { skyAsk = Object.assign({}, s); skyDone = null; return; }
      if (skyDone) {
        const done = skyDone;
        skyAsk = null; skyDone = null;
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late) {
        const asked = skyAsk;
        skyAsk = null;
        fail(asked.form && asked.asked ? 'the weather here was still not ' + asked.form + ' ' + limit + ' ms after it was forced' :
          'no update in the world came in ' + limit + ' ms to ' + (asked.form ? 'force' : 'read') + ' the weather');
      }
      return;
    }
    case 'equip':
    case 'unequip':
    case 'sheathe': {
      if (!gearAsk) { gearAsk = Object.assign({}, s); gearDone = null; return; }
      if (gearDone) {
        const done = gearDone;
        gearAsk = null; gearDone = null;
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late) {
        const why = s.do === 'sheathe' ? 'the weapon was still out after ' + limit + ' ms' :
          s.do === 'unequip' ? (gearAsk.asked ? s.form + ' was still equipped after ' + limit + ' ms' : 'no update came in ' + limit + ' ms to unequip ' + s.form) :
          gearAsk.equippedAt ? 'the weapon was not drawn in ' + limit + ' ms' :
          gearAsk.gave ? 'no ' + s.form + ' reached the pack in ' + limit + ' ms after ' + s.give : 'no ' + s.form + ' in the pack';
        gearAsk = null; gearDone = null;
        fail(why);
      }
      return;
    }
    case 'watch': {
      // A measurement, not a check: what the character did from the start of
      // the step before (the key) for ms, written as a results line and
      // passed either way, so the steps after it still run.
      if (s.what === 'activate') {
        // A press on the crop the last face step stood before (#7472): read
        // on update once the time is up, so the count and the crosshair are
        // what the game holds then.
        if (!cropAsk) { cropAsk = { form: String(s.form || '') }; cropRead = null; }
        if (now - stepAt < (Number(s.ms) || 1500)) { return; }
        if (!cropRead || cropRead.at < stepAt + (Number(s.ms) || 1500)) {
          if (late) { cropAsk = null; fail('no update came in ' + limit + ' ms to read the crop'); }
          return;
        }
        const read = cropRead;
        cropAsk = null; cropRead = null;
        if (!facedCrop) { fail('no face step stood before a crop'); return; }
        const sent = presses.filter(function (p) { return p.at >= prevAt && p.ref === facedCrop; }).length;
        write({ t: 'watch', what: 'activate', did: sent > 0, value: sent, crop: facedCrop.toString(16),
          harvested: read.harvested, crosshair: read.crosshair || '', onCrop: !!read.onCrop,
          count: read.count, form: String(s.form || ''), error: read.error || '', label: String(s.label || '') });
        pass((s.label ? s.label + ': ' : '') + (sent ? 'the game sent ' + sent + ' press(es) on ' : 'the game sent no press on ') +
          facedCrop.toString(16) + ', ' + (read.harvested ? 'held picked' : read.harvested === false ? 'held unpicked' : 'not readable') +
          ', ' + (read.crosshair ? read.crosshair + (read.onCrop ? ' (the crop)' : '') : 'nothing') + ' under the crosshair' +
          (read.count !== null && read.count !== undefined ? ', ' + read.count + ' of ' + s.form + ' in the pack' : '') +
          (read.error ? ', read threw: ' + read.error : ''));
        return;
      }
      if (s.what === 'hit') {
        // The character's own blows from the start of the step before (the
        // click) for ms, as the game reported them, and the faced actor's
        // health in this game before that step and at the end (#9552). The
        // server's side is its line for each blow in its log. A measurement:
        // one line, passed either way.
        if (now - stepAt < (Number(s.ms) || 2000)) { return; }
        const hex = function (n) { return n ? n.toString(16) : ''; };
        const seen = hits.filter(function (h) { return h.at >= prevAt; });
        const on = seen.filter(function (h) { return facedActor && h.target === facedActor; });
        const mine = healthSeen.filter(function (h) { return h.id === facedActor; });
        const before = mine.filter(function (h) { return h.t < prevAt; }).pop() || null;
        // A lost reference after the click is missing evidence, not zero damage.
        const after = mine.filter(function (h) { return h.t >= stepAt && h.t > prevAt; }).pop() || null;
        const hp = function (h) { return h ? { hp: Math.round(h.hp * 10) / 10, pct: Math.round(h.pct * 1000) / 10, dead: h.dead } : null; };
        const say = function (h) { return h ? Math.round(h.hp * 10) / 10 + (h.dead ? ' (dead)' : '') : 'unread'; };
        write({ t: 'watch', what: 'hit', did: on.length > 0, value: seen.length, onTarget: on.length, target: hex(facedActor),
          hits: seen.map(function (h) { return { ms: h.at - prevAt, target: hex(h.target), source: hex(h.source), projectile: hex(h.projectile),
            power: h.power, sneak: h.sneak, bash: h.bash, blocked: h.blocked }; }),
          before: hp(before), after: hp(after), label: String(s.label || '') });
        pass((s.label ? s.label + ': ' : '') + seen.length + ' blow(s) the game reported, ' + on.length + ' on ' +
          (facedActor ? hex(facedActor) : 'no faced actor') + '; its health ' + say(before) + ' before, ' + say(after) + ' after');
        return;
      }
      if (s.what === 'bones') {
        // Creatures' bones (#8603), read on every update for ms; at the end
        // one line a creature, and the step passes either way.
        if (!bonesAsk) {
          bonesAsk = Object.assign({}, s); bonesSeen = {};
          bonesState = { rows: 0, samples: 0, shots: 0, shotAt: 0 };
          return;
        }
        if (now - stepAt < (Number(s.ms) || 60000)) { return; }
        bonesAsk = null;
        const list = Object.keys(bonesSeen).map(function (k) { return bonesSeen[k]; }).filter(function (x) { return !x.skip; });
        const span = {};
        list.forEach(function (x) {
          const per = {};
          Object.keys(x.nodes).forEach(function (nm) {
            const k = x.nodes[nm];
            per[nm] = { lo: Math.round(k.lo * 10) / 10, hi: Math.round(k.hi * 10) / 10, mean: k.n ? Math.round(k.sum / k.n * 10) / 10 : null };
            span[nm] = Math.max(span[nm] === undefined ? -Infinity : span[nm], per[nm].hi);
          });
          write({ t: 'bones', label: String(s.label || ''), id: x.id, base: x.base, name: x.name, raceName: x.raceName, frames: x.frames, events: x.events, nodes: per });
        });
        pass((s.label ? s.label + ': ' : '') + list.length + ' ' + (s.race || 'creature') + '(s) watched, ' +
          bonesState.rows + ' event(s), ' + bonesState.shots + ' picture(s)' +
          (Object.keys(span).length ? '; highest: ' + Object.keys(span).map(function (nm) { return nm + ' ' + Math.round(span[nm]); }).join(', ') : ''));
        return;
      }
      if (now - stepAt < (Number(s.ms) || 1500)) { return; }
      const seen = moves.filter(function (m) { return m.t >= prevAt; });
      let value, did;
      if (s.what === 'jump') {
        const z0 = seen.length ? seen[0].z : 0;
        value = Math.round(seen.reduce(function (hi, m) { return Math.max(hi, m.z - z0); }, 0));
        did = value >= 20;
      } else if (s.what === 'sprint') {
        value = seen.filter(function (m) { return m.sprint; }).length;
        did = value > 0;
      } else { fail('no such watch: ' + s.what); return; }
      const drawn = seen.some(function (m) { return m.drawn; });
      write({ t: 'watch', what: String(s.what), did: did, value: value, frames: seen.length, drawn: drawn, label: String(s.label || '') });
      pass((s.label ? s.label + ': ' : '') + (s.what === 'jump' ? (did ? 'jumped, ' : 'did not jump, ') + 'rose ' + value + ' units' :
        (did ? 'sprinted, ' : 'did not sprint, ') + value + ' of ' + seen.length + ' frames sprinting') + (drawn ? ', weapon out' : ''));
      return;
    }
    case 'face': {
      if (!faceAsked) {
        faceAsked = String(s.what || ''); faceRef = String(s.ref || ''); faceOther = s.other === true; faceDone = null;
        faceOut = Number(s.out) || 0; faceSide = Number(s.side) || 1;
        faceAcross = s.across === true;
        faceStay = s.stay === true; faceUp = Number(s.up) || 0; faceName = String(s.name || '');
        faceForms = Array.isArray(s.forms) ? s.forms.map(String) : [];
        if (faceAsked === 'crop') { facedCrop = 0; }
        return;
      }
      if (faceDone) {
        const done = faceDone;
        faceAsked = ''; faceDone = null;
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late && faceMove) {
        const m = faceMove;
        faceAsked = ''; faceMove = null;
        fail('the move did not land in ' + limit + ' ms, ' + m.note + ': ' + (m.stood || 'the character was not in the world after it'));
        return;
      }
      if (late) { faceAsked = ''; faceTry = null; fail('no update came in ' + limit + ' ms to stand before a ' + s.what); }
      return;
    }
    case 'shot':
    case 'click':
    case 'key': {
      // A key with "ifMenu": [names] is pressed only while one of those menus
      // is open: the first step of a task shuts what a failed task before it
      // left open, and presses nothing when nothing is.
      if (!waitingAsk && s.do === 'key' && Array.isArray(s.ifMenu) && !s.ifMenu.some(function (m) { return !!openMenus[String(m)]; })) {
        pass('none of ' + s.ifMenu.join(', ') + ' is open, so not pressed');
        return;
      }
      if (!waitingAsk) {
        if (s.do === 'key') {
          if (observesSeats && facedSeat && Number(s.code) === 18) { seatPress = { epoch: furnitureEpoch, ref: facedSeat }; }
          if (observesSeats && facedSeat && Number(s.code) === 17) { seatExitPress = { epoch: furnitureEpoch, ref: facedSeat }; }
          inventoryKey = s.inventoryTrace === true
            ? { i: at, code: Number(s.code), until: now + INVENTORY_TRACE_MS, down: false, up: false }
            : null;
          startPackTrace(now, inventoryKey, steps[at + 1]);
        }
        // A held key, or keys held together, go as { code, hold, with }.
        const held = s.do === 'key' && (Number(s.hold) > 0 || Array.isArray(s.with));
        // A click (#9552) goes as { button, hold }: the left button swings
        // or, held, draws and lets fly a bow.
        waitingAsk = ask(s.do, s.do === 'shot' ? String(s.name || ('step-' + at)) :
          s.do === 'click' ? { button: String(s.button || 'left'), hold: Number(s.hold) || 150, forward: s.forward === true } :
          held ? { code: Number(s.code), hold: Number(s.hold) || 120, with: (s.with || []).map(Number) } : Number(s.code));
        return;
      }
      const reply = readAck(waitingAsk);
      if (reply) {
        if ((s.do === 'key' || s.do === 'click') && reply.ok !== true) {
          fail(reply.legacy ? 'the runner did not confirm ' + (s.do === 'key' ? 'keyboard' : 'mouse') + ' delivery; update Run-RealClient.ps1' :
            String(reply.note || 'the runner could not deliver the ' + (s.do === 'key' ? 'key' : 'click')));
        } else { pass(reply.note); }
        return;
      }
      if (late) { fail('the runner did not answer ' + s.do + ' in ' + limit + ' ms'); }
      return;
    }
    case 'racemenu':
    case 'look': {
      if (!makerAsk) { makerAsk = Object.assign({}, s); makerDone = null; return; }
      if (makerDone) {
        const done = makerDone;
        makerStop();
        if (done.ok) { pass(done.note); } else { fail(done.note); }
        return;
      }
      if (late) {
        const doing = makerDoing;
        makerStop();
        fail('not done in ' + limit + ' ms' + (doing ? ', at ' + doing : '') + (now - lastUpdateAt > 5000 ? ': no update came for ' + (now - lastUpdateAt) + ' ms' : ''));
      }
      return;
    }
    case 'end':
      write({ t: 'step', i: at, do: 'end', ok: true, ms: 0, note: '' });
      passed++;
      end(failedTasks.length === 0, tasksNote());
      return;
    default:
      fail('no such step: ' + s.do);
  }
});
});
