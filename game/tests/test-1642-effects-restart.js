// test-1642-effects-restart.js
//
// #1642. An effect the server runs for a few seconds rides the K panel's
// view, and that view is kept on the character: a warrior's Rush (+4 speed),
// Font of Magic (100 on each school's cost value) and restoration strain.
// Each ends on a timer in memory, which a restart loses. This drives the real
// blocks out of gamemode.js over one store, restarts the server over the same
// store, and plays the client's half with the client's own code: the
// property's updateOwner script, and the skill tree hand lifted out of
// thornswood-front.js, setting a fake character's values.
//
// Done when a restart while those run leaves nobody with the speed, the free
// spells or the strain once they are back in the world.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const root = path.join(__dirname, '..', '..');
const gm = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(root, 'game', 'gamemode.js'), 'utf8')).replace(/\r/g, '');
const front = fs.readFileSync(path.join(root, 'game', 'plugins', 'thornswood-front.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(src, a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return (i >= 0 && j >= 0) ? src.slice(i, j + b.length) : null;
}

const RULES = between(gm, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const CHARACTER = between(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
const PERKS = between(gm, '// ==== thornswood skill perks ====', '// ==== end thornswood skill perks ====');
const MANEUVERS = between(gm, '// ==== thornswood warrior maneuvers ====', '// ==== end thornswood warrior maneuvers ====');
const TOMES = between(gm, '// ==== thornswood spell tomes ====', '// ==== end thornswood spell tomes ====');
const COLLEGE = between(gm, '// ==== thornswood college ====', '// ==== end thornswood college ====');
const SPELLON = between(gm, 'function spellOn(actorId, spellDesc, on) {', '\n}\n');
const TREE = between(front, '// >>> tree apply: begin >>>', '// <<< tree apply: end <<<');
// Ends at the settle wait. It used to end at the dressIfBare watch, which came
// out with the other dress asks when a new character began to be dressed where
// it is made (#1560, #1604).
const FIRST_SIGHT = between(gm, '    if (!firstSeen.has(actorId)) {', '    if (now - firstSeen.get(actorId) < SETTLE_MS) {');
const ok = RULES && CHARACTER && PERKS && MANEUVERS && TOMES && COLLEGE && SPELLON && TREE && FIRST_SIGHT;
yes('the rules, character, skill perks, maneuvers, tomes and college blocks, the chargen tick\'s first sight ' +
    'and the client\'s skill tree hand are where this reads them', !!ok);
if (!ok) { done(); } else {

// ------------------------------------------------------- a fake load order --
const PLUG = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'];
function idOf(desc) {
  const at = String(desc).indexOf(':');
  if (at < 0) { return parseInt(String(desc), 16) >>> 0; }
  const i = PLUG.indexOf(String(desc).slice(at + 1));
  return i < 0 ? 0 : (i * 0x1000000 + parseInt(String(desc).slice(0, at), 16)) >>> 0;
}
function descOf(id) {
  if (id >= 0xff000000) { return (id >>> 0).toString(16); }
  return (id & 0xffffff).toString(16) + ':' + PLUG[Math.floor(id / 0x1000000)];
}
function put32(b, at, v) { v = v >>> 0; b[at] = v & 255; b[at + 1] = (v >>> 8) & 255; b[at + 2] = (v >>> 16) & 255; b[at + 3] = (v >>> 24) & 255; return b; }
function text(s) { const out = []; for (let i = 0; i < s.length; i++) { out.push(s.charCodeAt(i)); } out.push(0); return out; }

/*
  The records the server reads: a race whose DATA starts stamina at 50 and a
  base whose ACBS adds 50, so 100, the way a person starts (the maneuvers
  block's engineStamina), and Healing, a restoration spell.
*/
const RACE = '13746:Skyrim.esm';
const RECORDS = {};
{
  const race = Buffer.alloc(104); race.writeFloatLE(50, 44);
  const npc = Buffer.alloc(24); npc.writeInt16LE(50, 6);
  RECORDS[idOf(RACE)] = { type: 'RACE', fields: [{ type: 'DATA', data: Array.from(race) }] };
  RECORDS[idOf('7:Skyrim.esm')] = { type: 'NPC_', fields: [{ type: 'ACBS', data: Array.from(npc) }] };
  const mgef = idOf('5f0000:Skyrim.esm');
  const data = new Array(0x48).fill(0);
  put32(data, 12, 22);   // Restoration
  RECORDS[mgef] = { type: 'MGEF', editorId: 'HealEffect', fields: [{ type: 'DATA', data: data }] };
  const spit = new Array(36).fill(0);
  RECORDS[idOf('12fcc:Skyrim.esm')] = { type: 'SPEL', editorId: 'Healing',
    fields: [{ type: 'FULL', data: text('Healing') }, { type: 'SPIT', data: spit },
             { type: 'EFID', data: put32([0, 0, 0, 0], 0, mgef) }] };
}
const HEALING = '12fcc:Skyrim.esm';

// ------------------------------------------------------------ the store --
/* Every actor's properties, as the engine keeps them across a restart. */
const store = {};
/* The client of each actor that has one: the property's script runs on every write. */
const clients = {};
let charProp = '';

/* One server process over the store. A second one over the same store is a restart. */
function server(t) {
  let clock = t;
  const timers = [];
  const said = [];
  const nativeValues = {};
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return Object.keys(clients).map(Number); }
      if (key === 'valueAdds') { return Object.assign({}, nativeValues[id]); }
      const p = store[id] || {};
      return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined;
    },
    set: function (id, key, value) {
      if (key === 'valueAdds') { nativeValues[id] = Object.assign({}, value); return; }
      (store[id] = store[id] || {})[key] = JSON.stringify(value);
      if (key === charProp && clients[id]) { clients[id].frame(); }
    },
    getIdFromDesc: idOf,
    getDescFromId: descOf,
    lookupEspmRecordById: function (id) {
      const r = RECORDS[id];
      return r ? { record: r, toGlobalRecordId: function (local) { return local; } } : null;
    },
    callPapyrusFunction: function (kind, cls, fn) {
      if (fn === 'GetRace') { return { type: 'espm', desc: RACE }; }
      return undefined;
    }
  });
  const FakeDate = function () { return new Date(clock); };
  FakeDate.now = function () { return clock; };
  const ctx = {
    mp: mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: FakeDate,
    Buffer: Buffer, isFinite: isFinite, parseInt: parseInt, Infinity: Infinity,
    console: { log: function () { }, error: function () { } },
    guard: function (name, fn) { return fn; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    setTimeout: function (fn, ms) { timers.push({ fn: fn, at: clock + (ms || 0) }); return timers.length; },
    notify: function () { },
    say: function (id, m) { said.push({ id: id, text: m }); },
    log: function () { },
    giveTool: function () { return null; }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SPELLON, ctx, { filename: 'spellOn' });
  vm.runInContext(RULES, ctx, { filename: 'gamemode.js rules' });
  vm.runInContext(CHARACTER, ctx, { filename: 'gamemode.js character' });
  vm.runInContext(PERKS, ctx, { filename: 'gamemode.js perks' });
  vm.runInContext(MANEUVERS, ctx, { filename: 'gamemode.js maneuvers' });
  vm.runInContext(TOMES, ctx, { filename: 'gamemode.js tomes' });
  vm.runInContext(COLLEGE, ctx, { filename: 'gamemode.js college' });
  const C = ctx.__thornswoodCharacter;
  charProp = C.PROPERTY;
  return {
    ctx: ctx, C: C, P: ctx.__thornswoodProgression, PK: ctx.__thornswoodPerks,
    M: ctx.__thornswoodManeuvers, CO: ctx.__thornswoodCollege, said: said,
    nativeValues: function (id) { return mp.get(id, 'valueAdds'); },
    now: function () { return clock; },
    /* Time passes on this server, and every timer due by then runs. */
    run: function (ms) {
      clock += ms;
      for (;;) {
        const due = timers.filter(function (x) { return !x.done && x.at <= clock; });
        if (!due.length) { break; }
        due.forEach(function (x) { x.done = true; x.fn(); });
      }
    },
    /* A press on the K panel reaches the server as this line. */
    pick: function (id, words) {
      const parts = ('/pick ' + words).split(/\s+/);
      C.command('/pick', parts, id, Number(mp.get(id, 'profileId')) || 0, function () { });
    }
  };
}

/*
  A warrior, a Berserker, so Rush is theirs, with Efficiency full, so Font
  of Magic is theirs, standing in the world with full bars.
*/
function person(srv, id, pid) {
  store[id] = store[id] || {};
  store[id].profileId = JSON.stringify(pid);
  store[id].appearance = JSON.stringify({ name: 'P' + pid });
  store[id].percentages = JSON.stringify({ health: 1, magicka: 1, stamina: 1 });
  store[id].baseDesc = JSON.stringify('7:Skyrim.esm');
  store[id].isOnline = 'true';
  let s = srv.P.fresh();
  const r = srv.P.pickProfession(s, 'warrior', 'berserker');
  if (r.ok) { s = r.state; }
  // Vitality and Might as well, so the engine holds other values a strain must leave alone.
  s.tree = Object.assign({}, s.tree, { efficiency: 5, vitality: 1, might: 1 });
  srv.C.writeState(id, s);
  return id;
}
function stored(id) { return JSON.parse(store[id][charProp]); }
/* The character block's arrival, as the chargen tick's first sight calls it. */
function arrive(srv, id) { return (srv.C && typeof srv.C.arrival === 'function') ? srv.C.arrival(id) : undefined; }

// ------------------------------------------------------------ the client --
/* What a value of the game reads before anything sets it. */
const NATURAL = { speedmult: 100, staminaratemult: 100, healratemult: 100, stamina: 100, health: 100, magicka: 100 };
const SCRIPT = (function () { const s = server(1); return s.C.updateOwnerScript(); })();

/*
  One person's game: the property's own script (ctx.state lives as long as
  the game does, as skymp5-client makes it), a page that has the K panel or
  not yet, and thornswood-front.js's skill tree hand setting a character.
*/
function client(id, mounted) {
  const c = { id: id, drawn: [], base: Object.assign({}, NATURAL), update: null };
  const page = {};
  page.window = page;
  page.skyrimPlatform = {
    sendMessage: function (name, msg) {
      if (name === 'thornswood-front' && String(msg).indexOf('skills:view ') === 0) { hand.treeFromView(String(msg).slice(12)); }
    }
  };
  vm.createContext(page);
  const pc = {
    getBaseActorValue: function (name) {
      const k = String(name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(c.base, k) ? c.base[k] : 0;
    },
    setActorValue: function (name, v) { c.base[String(name).toLowerCase()] = v; }
  };
  const hand = {
    console: { log: function () { } },
    T: { js: function (src) { vm.runInContext(src, page); } },
    log: function () { },
    guard: function (name, fn) { return fn; },
    sp: {
      on: function (ev, fn) { if (ev === 'update') { c.update = fn; } },
      Game: { getPlayer: function () { return pc; } }
    }
  };
  hand.globalThis = hand;
  hand.__thornswoodInWorld = true;
  vm.createContext(hand);
  vm.runInContext(TREE, hand, { filename: 'thornswood-front.js tree apply' });
  const script = new Function('ctx', SCRIPT);
  const ctx = { value: undefined, state: {}, sp: { browser: { executeJavaScript: function (src) { vm.runInContext(src, page); } } } };
  /* The panel is in: what 'skills:ready' does in thornswood-front.js before it asks /pick refresh. */
  c.mount = function () {
    page.thornswoodSkills = {
      setData: function (table, got) { c.drawn.push(got); },
      open: function () { }
    };
    hand.treeForwardInstall();
  };
  /* A frame: the script over what is on the character now, then the hand's update. */
  c.frame = function () {
    const raw = store[id] && store[id][charProp];
    ctx.value = raw ? JSON.parse(raw) : undefined;
    script(ctx);
    c.update();
  };
  c.value = function (name) { return pc.getBaseActorValue(name); };
  c.script = script;
  if (mounted) { c.mount(); }
  clients[id] = c;
  c.frame();
  return c;
}

/* What the tree alone puts on a value, from the server's own rules. */
function treeOnly(srv, id, name) {
  const map = srv.P.treeApplies(srv.C.stateOf(id));
  return Number(map[name] || 0);
}
const SCHOOLS = ['AlterationMod', 'ConjurationMod', 'DestructionMod', 'IllusionMod', 'RestorationMod'];

const T0 = 1800000000000;
const W = 0xff000011, F = 0xff000012, R = 0xff000013, MAKING = 0xff000014;

// ---------------------------------- A. a restart, the game still connected --
let srv = server(T0);
person(srv, W, 11);
const w = client(W, true);
yes('A1 the client draws the view and sets the tree: speed is the tree\'s, no school is free',
  w.drawn.length >= 1 && w.value('speedMult') === 100 + treeOnly(srv, W, 'speedMult') &&
  SCHOOLS.every(function (k) { return w.value(k) === treeOnly(srv, W, k); }));

yes('A2 Rush starts', srv.M.use(W, 'rush') === 'Rush: +4 speed for 5 seconds.');
const font = srv.PK.use(W, srv.C.stateOf(W), 'fontofmagic');
yes('A2 Font of Magic starts', font.ok === true);
// The engine's values as the character write left them (#8416: it writes
// valueAdds whole, from the same map the client is sent), before the strain.
const beforeStrain = srv.nativeValues(W);
for (let i = 0; i < 4; i++) { srv.CO.cast(W, { desc: HEALING }); }
yes('A2 and four restoration spells strain them', !!srv.CO.effects(W) && srv.CO.effects(W).RestorationMod === -1000000);
yes('A3 the client has +4 speed on',
  w.value('speedMult') === 100 + treeOnly(srv, W, 'speedMult') + 4);
yes('A3 and every school\'s cost value 100 more, restoration also shut by the strain',
  ['AlterationMod', 'ConjurationMod', 'DestructionMod', 'IllusionMod'].every(function (k) {
    return w.value(k) === treeOnly(srv, W, k) + 100;
  }) && w.value('RestorationMod') === treeOnly(srv, W, 'RestorationMod') + 100 - 1000000);
yes('A3 and stamina and health come back 20 slower',
  w.value('staminaRateMult') === 100 + treeOnly(srv, W, 'staminaRateMult') - 20 &&
  w.value('healRateMult') === 100 + treeOnly(srv, W, 'healRateMult') - 20);
// Every value the character had besides the restoration price stays: the
// strain only changes that price and adds its own slower recovery.
function keeps(now, before, skip) {
  const keys = Object.keys(before).filter(function (k) { return k !== skip; });
  return keys.length > 0 && keys.every(function (k) { return now[k] === before[k]; });
}
yes('A3 the native engine has the same restoration price including strain, and keeps its other values',
  srv.nativeValues(W).RestorationMod === w.value('RestorationMod') &&
  keeps(srv.nativeValues(W), beforeStrain, 'RestorationMod'));

const S = 0xff000015;
person(srv, S, 15);
for (let i = 0; i < 4; i++) { srv.CO.cast(S, { desc: HEALING }); }
yes('A3 a second actor gets their own refusal on the native engine',
  srv.nativeValues(S).RestorationMod < -100000);
const expiry = server(T0);
person(expiry, 0xff000016, 16);
const unstrained = expiry.nativeValues(0xff000016);
for (let i = 0; i < 4; i++) { expiry.CO.cast(0xff000016, { desc: HEALING }); }
expiry.run(20050);
yes('A3 the refusal expires on the native engine without removing other values',
  (expiry.nativeValues(0xff000016).RestorationMod || 0) === treeOnly(expiry, 0xff000016, 'RestorationMod') &&
  keeps(expiry.nativeValues(0xff000016), unstrained, 'RestorationMod') &&
  keeps(unstrained, expiry.nativeValues(0xff000016), 'RestorationMod'));

// Two seconds in, the server restarts. Its timers go with it.
srv.run(2000);
const before = stored(W);
srv = server(T0 + 60000);
yes('A4 measured: the view kept on the character still carries all three',
  before.panel.effects.speedMult === treeOnly(srv, W, 'speedMult') + 4 &&
  before.panel.effects.DestructionMod === treeOnly(srv, W, 'DestructionMod') + 100 &&
  before.panel.effects.RestorationMod === treeOnly(srv, W, 'RestorationMod') + 100 - 1000000);
yes('A4 and nothing runs on the new server: the three ended with the old one',
  srv.M.effects(W) === null && srv.PK.effects(W) === null && srv.CO.effects(W) === null);
const drawnBefore = w.drawn.length;
w.frame();
yes('A5 the game reconnects to the same view and draws nothing new, so the speed is still on it',
  w.drawn.length === drawnBefore && w.value('speedMult') === 100 + treeOnly(srv, W, 'speedMult') + 4);

arrive(srv, W);
yes('A6 arrival sends the view worked out now, and the client draws it', w.drawn.length === drawnBefore + 1);
yes('A6 the speed is the tree\'s again', w.value('speedMult') === 100 + treeOnly(srv, W, 'speedMult'));
yes('A6 no school is free and restoration is not shut',
  SCHOOLS.every(function (k) { return w.value(k) === treeOnly(srv, W, k); }));
yes('A6 the native engine has the restored baseline after arrival',
  (srv.nativeValues(W).RestorationMod || 0) === w.value('RestorationMod'));
yes('A6 stamina and health come back at the usual rate',
  w.value('staminaRateMult') === 100 + treeOnly(srv, W, 'staminaRateMult') &&
  w.value('healRateMult') === 100 + treeOnly(srv, W, 'healRateMult'));
const after = stored(W);
yes('A7 and the view kept on the character carries none of the three now',
  after.panel.effects.speedMult === (treeOnly(srv, W, 'speedMult') || undefined) &&
  after.panel.effects.DestructionMod === (treeOnly(srv, W, 'DestructionMod') || undefined) &&
  !after.panel.perkClocks.fontofmagic.until);
yes('A7 the day Font of Magic spent is still spent', /^Font of Magic comes back in \d+ hours$/.test(
  (srv.PK.use(W, srv.C.stateOf(W), 'fontofmagic') || {}).why || ''));
yes('A7 the write\'s sent mark sits beside the panel, not in it (#4785)', typeof after.sent === 'number' && after.panel.sent === undefined);

// ------------------------------------- B. a restart, the game started again --
srv = server(T0 + 120000);
person(srv, F, 12);
srv.M.use(F, 'rush');
srv.PK.use(F, srv.C.stateOf(F), 'fontofmagic');
srv.run(1000);
yes('B1 Rush and Font of Magic are on the view kept for somebody who then quits',
  stored(F).panel.effects.speedMult === treeOnly(srv, F, 'speedMult') + 4);
srv = server(T0 + 240000);
const f = client(F, false);
yes('B2 the game starts afresh and reads the kept view before the K panel is in: nothing drawn, nothing set',
  f.drawn.length === 0 && f.value('speedMult') === 100);
arrive(srv, F);
const arrivedView = stored(F);
yes('B3 arrival writes the view worked out now, still before the panel is in', f.drawn.length === 0 &&
  arrivedView.panel.effects.speedMult === (treeOnly(srv, F, 'speedMult') || undefined));
f.mount();
srv.pick(F, 'refresh');
const answer = stored(F);
yes('B4 the panel is in and asks: the answer carries a later sent mark than arrival\'s, beside the panel (#1730, #4785)',
  answer.sent > arrivedView.sent && answer.panel.sent === undefined);
{
  const a = JSON.parse(JSON.stringify(arrivedView)), b = JSON.parse(JSON.stringify(answer));
  const as = Object.assign({}, a), bs = Object.assign({}, b);
  delete as.sent; delete bs.sent;
  yes('B4 and apart from that it is the same view arrival sent', JSON.stringify(as) === JSON.stringify(bs));
  // The trap: the client's script holds back a value it last handed, even to a page with no panel.
  const st = {};
  let handed = 0;
  const probe = { state: st, sp: { browser: { executeJavaScript: function () { handed++; } } } };
  probe.value = a; f.script(probe);
  probe.value = b; f.script(probe);
  yes('B4 its later mark is what has the script draw the answer over the same view', handed === 2);
}
yes('B5 the answer is drawn', f.drawn.length === 1);
yes('B5 and the tree is set with no Rush and no free spells on it',
  f.value('speedMult') === 100 + treeOnly(srv, F, 'speedMult') &&
  SCHOOLS.every(function (k) { return f.value(k) === treeOnly(srv, F, k); }));
srv.run(1000);
srv.pick(F, 'refresh');
yes('B6 a second ask, the panel opened again, is drawn too', f.drawn.length === 2);

// ------------------------------------------ C. arrival with no restart --
person(srv, R, 13);
const r = client(R, true);
srv.M.use(R, 'rush');
yes('C1 Rush is on', r.value('speedMult') === 100 + treeOnly(srv, R, 'speedMult') + 4);
const drawnC = r.drawn.length;
arrive(srv, R);
yes('C2 arrival while it runs keeps it: the view is worked out now, and it is running now',
  r.value('speedMult') === 100 + treeOnly(srv, R, 'speedMult') + 4 && srv.M.effects(R).speedMult === 4);
yes('C2 and the view is the one this server last sent, so nothing is sent again',
  r.drawn.length === drawnC && stored(R).panel === undefined);
srv.run(5100);
yes('C3 its own end still takes it off', r.value('speedMult') === 100 + treeOnly(srv, R, 'speedMult') &&
  stored(R).panel.effects.speedMult === (treeOnly(srv, R, 'speedMult') || undefined));

// ------------------------------------------------ D. somebody being made --
person(srv, MAKING, 14);
srv.ctx.__thornswoodChargen = { isChoosing: function (id) { return id === MAKING; } };
const kept = store[MAKING][charProp];
yes('D1 somebody still in creation is left to the hall: arrival writes nothing',
  arrive(srv, MAKING) === null && store[MAKING][charProp] === kept);
delete srv.ctx.__thornswoodChargen;

// ------------------------------------------ E. what else runs for a while --
{
  const t = srv.now();
  srv.M.state.on[R] = { set: t + 8000, plant: t + 8000, wall: t + 10000, heavy: t + 8000, 'break': t + 8000, wreck: t + 8000,
                        cover: { until: t + 8000, who: W } };
  yes('E1 Set, Plant, Cover, Wall, Heavy, Break and Wreck put nothing on the client\'s map: the server applies them ' +
      'at the hit, so a restart that clears them leaves nothing on anybody', srv.M.effects(R) === null);
  delete srv.M.state.on[R];
}

// ------------------------- G. a game that keeps values as 32 bit floats --
/*
  #8572: magicka stayed empty after restoration strain. The game stores an
  actor value as a float, so a fractional strain total reads back a hair off
  what was set, and the hand once took its own change for the natural value
  and added the strain again on every pass. This character rounds what it is
  given the way the game does.
*/
{
  const base = { restorationmod: 0, speedmult: 100 };
  const pc = {
    getBaseActorValue: function (name) { const k = String(name).toLowerCase(); return k in base ? base[k] : 0; },
    setActorValue: function (name, v) { base[String(name).toLowerCase()] = Math.fround(v); }
  };
  let update = null;
  const hand = {
    console: { log: function () { } }, T: { js: function () { } }, log: function () { },
    guard: function (name, fn) { return fn; },
    sp: { on: function (ev, fn) { if (ev === 'update') { update = fn; } }, Game: { getPlayer: function () { return pc; } } }
  };
  hand.globalThis = hand;
  hand.__thornswoodInWorld = true;
  vm.createContext(hand);
  vm.runInContext(TREE, hand, { filename: 'thornswood-front.js tree apply' });
  function send(map) { hand.treeFromMap(JSON.stringify(map)); update(); }
  function near(a, b) { return Math.abs(a - b) < 1e-3; }
  const steps = [-21.55, -47.21, -77.31, -112.55];
  let ok = true;
  for (let i = 0; i < steps.length; i++) {
    send({ RestorationMod: steps[i], speedMult: 4 });
    if (!near(base.restorationmod, steps[i]) || !near(base.speedmult, 104)) { ok = false; }
    // The same view again, and a view that only moves another value.
    send({ RestorationMod: steps[i], speedMult: 5 });
    if (!near(base.restorationmod, steps[i]) || !near(base.speedmult, 105)) { ok = false; }
  }
  yes('G1 each rising strain total lands on the character as sent, not added to the last (' + base.restorationmod + ')', ok);
  send({ speedMult: 5 });
  yes('G2 the strain ends and restoration is back to its natural value (' + base.restorationmod + ')',
    near(base.restorationmod, 0));
  base.restorationmod = Math.fround(12.7);
  send({ RestorationMod: -21.55, speedMult: 5 });
  send({ speedMult: 5 });
  yes('G3 a value the game moved itself is still the natural one under a fractional strain (' + base.restorationmod + ')',
    near(base.restorationmod, 12.7));
}

// ------------------------- H. absolute base rules and relative effects --
{
  const base = {health: 100, stamina: 100, magicka: 100, healrate: 0.7, staminarate: 5, magickarate: 3};
  const current = {health: 45, stamina: 20, magicka: 0};
  // A worn effect is independent of the base being edited.
  const worn = {health: 20, stamina: 0, magicka: 0};
  function max(k) { return base[k] + (worn[k] || 0); }
  const pc = {
    getBaseActorValue: name => base[name.toLowerCase()] || 0,
    getActorValue: name => current[name.toLowerCase()],
    getActorValuePercentage(name) { const k = name.toLowerCase(); return current[k] / max(k); },
    setActorValue: (name, value) => { base[name.toLowerCase()] = Math.fround(value); },
    restoreActorValue(name, value) { current[name.toLowerCase()] += value; },
    damageActorValue(name, value) { current[name.toLowerCase()] -= value; },
    isDead: () => false
  };
  let update;
  const hand = {T:{js(){}}, log(){}, guard: (_n, f) => f,
    sp:{on: (_e,f) => {update=f;},Game:{getPlayer:() => pc}}};
  hand.globalThis = hand; hand.__thornswoodInWorld=true;
  vm.createContext(hand); vm.runInContext(TREE, hand);
  const original={health:100,stamina:100,magicka:100,healRate:0.7,staminaRate:5,magickaRate:3};
  const rules = overrides => hand.T.playerBase({original, value:{...original,...overrides}, overrides});
  const effect = map => hand.treeFromMap(JSON.stringify(map));
  const near = (a,b) => Math.abs(a-b)<0.001;
  rules({health:180,stamina:160,magicka:120,healRate:0});
  effect({health:10,Stamina:5,healRateMult:20});
  update();
  yes('H1 the absolute rules and relative tree add exactly once, including zero regen', base.health===190 && base.stamina===165 && base.magicka===120 && base.healrate===0 && base.healratemult===20);
  yes('H2 the override preserves current fractions, zero mana and equipment', near(current.health/210,45/120) && near(current.stamina/165,0.2) && current.magicka===0 && worn.health===20);
  rules({health:180,stamina:160,magicka:120,healRate:0}); update();
  yes('H3 an unchanged rule does not repeat the relative addition', base.health===190);
  rules({health:160}); update();
  yes('H4 removing some rule fields resets them to original but retains tree', base.stamina===105 && base.magicka===100 && near(base.healrate,0.7) && base.health===170);
  rules({}); update();
  yes('H5 reset removes the remaining override while keeping the filled node and fraction', base.health===110 && near(current.health/130,45/120));
  effect({}); update();
  yes('H6 removing the tree does not leave an override behind', base.health===100 && base.stamina===100);
  // New owner bootstrap has restored the server's own rate and pool base.
  rules({health:180}); effect({health:10}); update();
  hand.T.resetPlayerBase();
  base.health=140;
  const second={...original,health:140};
  hand.T.playerBase({original:second,value:second,overrides:{}}); effect({health:5}); update();
  yes('H7 a new owner never inherits the previous actor rule or tree', base.health===145);
  base.health=140; hand.T.playerBaseBootstrapped(); update();
  yes('H8 late native owner bootstrap reapplies the current tree exactly once', base.health===145);
}

// ---------------------- I. carry weight and SpeedMult in the real owner AV path --
{
  const base={carryweight:300,speedmult:102};
  const writes=[];
  const pc={getBaseActorValue:n=>base[n.toLowerCase()]||0,
    setActorValue(n,v){base[n.toLowerCase()]=v;writes.push([n,v]);}};
  let update;
  const h={T:{js(){}},log(){},guard:(_n,f)=>f,sp:{on:(_e,f)=>{update=f;},Game:{getPlayer:()=>pc}}};
  h.globalThis=h;h.__thornswoodInWorld=true;vm.createContext(h);vm.runInContext(TREE,h);
  const original={health:100,stamina:100,magicka:100,healRate:0.7,staminaRate:5,magickaRate:3,carryWeight:null,speedMult:100};
  const rules=overrides=>h.T.playerBase({original,value:{...original,...overrides},overrides});
  const effect=map=>h.treeFromMap(JSON.stringify(map));
  rules({});effect({carryWeight:15,speedMult:2});update();
  yes('I1 the existing Burden and Agility remain relative to native local defaults',base.carryweight===315 && base.speedmult===104);
  rules({carryWeight:400,speedMult:120});update();
  yes('I2 realm movement rules replace real bases but retain the relative nodes',base.carryweight===415 && base.speedmult===122);
  h.T.playerBaseBootstrapped();update();
  yes('I3 late pool bootstrap does not duplicate movement bonuses',base.carryweight===415 && base.speedmult===122);
  const n=writes.length;rules({carryWeight:400,speedMult:120});update();
  yes('I4 repeated owner values do not rewrite or accumulate movement changes',writes.length===n);
  rules({carryWeight:0,speedMult:1});update();
  yes('I5 valid minimums remain actual bases plus earned values',base.carryweight===15 && base.speedmult===3);
  rules({});update();
  yes('I6 reset restores the game-derived original, including a non-100 local speed',base.carryweight===315 && base.speedmult===104);
  h.T.resetPlayerBase();rules({});effect({carryWeight:5,speedMult:4});update();
  yes('I7 new owner on same native reference never inherits the old relative values',base.carryweight===305 && base.speedmult===106);
  h.T.resetPlayerBase();base.carryweight=350;base.speedmult=110;rules({});effect({carryWeight:15,speedMult:2});update();
  yes('I8 if a loaded character has a different local base it is preserved',base.carryweight===365 && base.speedmult===112);
}

// ------------------------------------------------------------ the wiring --
{
  const at = FIRST_SIGHT.indexOf('c.arrival(actorId)');
  // The login ask that put worn clothes back on is gone (#1560), so arrival
  // comes after the spells, and no clothes ask is left in front of it.
  yes('F1 the chargen tick\'s first sight of somebody calls arrival, after the spells',
    at > 0 && at > FIRST_SIGHT.indexOf('c.grantKnown(actorId)') && FIRST_SIGHT.indexOf('wearWhatIsWorn') < 0);
  yes('F2 the character block hands arrival out', /beginCreation: beginCreation, arrival: arrival,/.test(CHARACTER));
  yes('F3 the refresh answers as a redraw, which carries a new sent mark (#1730, #4785)',
    /if \(what === 'refresh'\) \{[\s\S]{0,300}writeState\(actorId, s, true\);/.test(CHARACTER) &&
    (CHARACTER.match(/\.sent = /g) || []).length === 1 && /s\.panel = view;\n\s*s\.sent = sentNow\(\);/.test(CHARACTER));
  yes('F4 arrival is not a redraw, so a view this server already sent is not sent again',
    // Whatever arrival does first (withered's end, #1387; what the character
    // knows of alchemy, #3134; the markers and favourites, #9059; the trade
    // window, #5464), its last line writes the view with writeState, which
    // sends only a view not sent before.
    /\n\s*return writeState\(actorId, stateOf\(actorId\)\);\n  \}\n$/.test(between(CHARACTER, '  function arrival(actorId) {', '\n  }\n')));
  yes('F5 nothing here watches for a stale effect: no timer in the character block reads one',
    !/setInterval\(/.test(CHARACTER) && !/setTimeout\(/.test(between(CHARACTER, '  function arrival(actorId) {', '\n  }\n')));
}

done();
}
