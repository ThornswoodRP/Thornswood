// test-4577-emote-power.js
//
// #4577. An emote as a lesser power, so it can sit on a favourites key.
//
// WHAT IS MEASURED. On main the wheel is the only way to play an emote: the
// favourites menu holds spells and powers, and 1 to 8 with the wheel shut are
// Skyrim's own favourites hotkeys (docs/systems/emotes.md), so nothing a
// person can put there plays one. The fix is a lesser power, Wave, in the
// content plugin, that does nothing of its own, and the emotes plugin playing
// Wave when this person casts it, through the same play path as the wheel.
//
// The real plugin runs in vm, as test-1852-wheel-keys.js runs it. A cast is
// Skyrim Platform's spellCast event ({ caster, spell }, Definitions.txt in the
// fork). The power is Thornswood-Content.esp's own SPEL, ThornswoodEmoteWave,
// made by scripts/mods/content_records/emote_powers.py, its form id held in
// scripts/mods/content-ids.json, and looked up by its local id the way the
// plugin looks up the instruments.
//
// Not checked in game: whether the power's own cast motion shows before the
// wave, and how two presses feel. Those are for a person on Dev.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('../../tests/fixtures/plugin-pass');
const REPO = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(REPO, p), 'utf8').split(String.fromCharCode(13)).join(''); }
const plugin = read(process.env.PLUGIN || path.join('game', 'plugins', 'thornswood-emotes.js'));
const topic = read(path.join('scripts', 'mods', 'content_records', 'emote_powers.py'));
const ids = JSON.parse(read(path.join('scripts', 'mods', 'content-ids.json')));
const serverAddress = JSON.parse(read(path.join('scripts', 'vps', 'vps.json'))).address;

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// The power's local id, as the content builder's id list holds it.
const WAVE_LOCAL = typeof ids.ids.ThornswoodEmoteWave === 'string' ? parseInt(ids.ids.ThornswoodEmoteWave, 16) : -1;
const LOADED_AT = 0x05000000;     // where the game put Thornswood-Content.esp this run
const OTHER_SPELL = 0x0012FCD;    // Flames, Skyrim.esm

function rig() {
  const handlers = {};
  const w = { played: [], told: [], now: 1000 };
  const io = {
    readFileSync(file) {
      if (/skymp5-client-settings\.txt$/.test(file)) { return JSON.stringify({ 'server-ip': serverAddress }); }
      if (/thornswood-session\.txt$/.test(file)) { return String(Date.now()); }
      throw new Error('absent');
    },
    appendFileSync() { }, writeFileSync() { }
  };
  function form(id) { return { getFormID: () => id }; }
  const me = { getFormID: () => 0x14, isWeaponDrawn: () => false, sheatheWeapon() { },
               getParentCell: () => null, getItemCount: () => 1 };
  const them = { getFormID: () => 0xff000123 };
  let hook = null;
  const sp = {
    on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    printConsole() { },
    Game: {
      getPlayer: () => me,
      getFormFromFile(id, file) {
        if (file === 'Thornswood-Content.esp' && WAVE_LOCAL >= 0 && id === WAVE_LOCAL) { return form(LOADED_AT | WAVE_LOCAL); }
        return null;
      }
    },
    Utility: { isInMenuMode: () => false },
    browser: { isFocused: () => false },
    TESModPlatform: { setWeaponDrawnMode() { } },
    hooks: { sendAnimationEvent: { add(h) { hook = h; } } },
    Debug: {
      notification(t) { w.told.push(t); },
      sendAnimationEvent(pc, ev) {
        // The client's own hook, around the native call, the way the game runs it.
        const store = new Map();
        const ctx = { selfId: 0x14, animEventName: ev, storage: { set: (k, v) => store.set(k, v), get: (k) => store.get(k) } };
        if (hook) { hook.enter(ctx); }
        if (ctx.animEventName) { w.played.push(ctx.animEventName); }
        ctx.animationSucceeded = !!ctx.animEventName;
        if (hook) { hook.leave(ctx); }
      }
    }
  };
  const T = { ready: true, isTyping: () => false, setTyping() { }, claimFocus() { }, js() { return true; } };
  const box = { skyrimPlatform: sp, Thornswood: T, require: () => io, Date: Date, JSON: JSON, Math: Math, Number: Number };
  vm.createContext(box);
  pluginPass.load(box, plugin, { filename: 'thornswood-emotes.js' });
  w.emit = function (name, ev) { (handlers[name] || []).forEach(function (fn) { fn(ev); }); };
  w.hears = function (name) { return (handlers[name] || []).length > 0; };
  w.frames = function (n) { for (let i = 0; i < n; i++) { w.emit('update'); } };
  w.cast = function (caster, spellId) { w.emit('spellCast', { caster: caster, spell: form(spellId) }); };
  w.me = me; w.them = them;
  return w;
}
function count(list, what) { return list.filter(function (x) { return x === what; }).length; }

// ========================================================== the record
yes('R1 the content builder makes the Wave power (ThornswoodEmote + Wave) and its id is held', WAVE_LOCAL > 0 &&
  /'ThornswoodEmote%s'/.test(topic) && /\('Wave', /.test(topic) && /b'SPEL'/.test(topic));

// ============================================================ the cast
{
  const w = rig();
  yes('C1 the emotes plugin hears casts (spellCast)', w.hears('spellCast'));
  w.cast(w.me, LOADED_AT | WAVE_LOCAL);
  w.frames(6);
  yes('C2 casting the Wave power plays Wave once, through the wheel\'s path', count(w.played, 'IdleWave') === 1);
  yes('C2 and stands the stance down first, as the wheel does', w.played.indexOf('IdleForceDefaultState') !== -1 &&
      w.played.indexOf('IdleForceDefaultState') < w.played.indexOf('IdleWave'));
}
{
  const w = rig();
  w.cast(w.me, OTHER_SPELL);
  w.frames(6);
  yes('C3 any other spell plays nothing', w.played.length === 0);
}
{
  const w = rig();
  w.cast(w.them, LOADED_AT | WAVE_LOCAL);
  w.frames(6);
  yes('C4 somebody else casting it plays nothing here: their own machine plays theirs', w.played.length === 0);
}
{
  const w = rig();
  w.emit('spellCast', { caster: null, spell: null });
  w.emit('spellCast', {});
  w.frames(3);
  yes('C5 a cast with no caster or no spell plays nothing and throws nothing', w.played.length === 0);
}

// =========================================================== the grant
// The real rules and character blocks out of game/gamemode.js, with spellOn
// (the Actor.AddSpell helper the shrines use) recording what it is asked.
{
  // Only the two blocks are given their tables, so a table neither reads
  // (one a newer content build adds) is not needed to run them.
  const GM = read(path.join('game', 'gamemode.js'));
  const joined = require('../../tests/gamemode-tables.js').joined;
  function between(a, b) { const i = GM.indexOf(a); const j = i < 0 ? -1 : GM.indexOf(b, i); return (i >= 0 && j >= 0) ? joined(GM.slice(i, j)) : null; }
  const RULES = between('// ==== thornswood progression ====', '// ==== end thornswood progression ====');
  const CHARACTER = between('// ==== thornswood character ====', '// ==== end thornswood character ====');
  const store = {}, put = [];
  const ctx = {
    mp: {
      makeProperty() { }, getDescFromId: () => 'x:Nowhere.esp', lookupEspmRecordById: () => ({}),
      get(id, key) { if (key === 'profileId') { return 1000 + (id & 0xff); } const p = store[id] || {}; return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined; },
      set(id, key, value) { (store[id] = store[id] || {})[key] = JSON.stringify(value); }
    },
    JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math,
    console: { log() { }, error() { } }, guard: (n, fn) => fn, notify() { }, say() { }, log() { },
    spellOn(actorId, desc, on) { put.push([actorId, desc, on]); return true; }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  let C = null;
  try {
    vm.runInContext(RULES, ctx);
    vm.runInContext(CHARACTER, ctx);
    C = ctx.__thornswoodCharacter;
  } catch (e) { console.log('the blocks threw: ' + e); }
  const WAVE_DESC = WAVE_LOCAL.toString(16) + ':Thornswood-Content.esp';
  const PERSON = 0xff000aa1;
  if (C) { C.grantKnown(PERSON); }
  yes('S1 on arrival every character is given the Wave power (' + WAVE_DESC + ')',
      put.some((c) => c[0] === PERSON && c[1] === WAVE_DESC && c[2] === true));
  yes('S2 and only given it, never taken off', !put.some((c) => c[1] === WAVE_DESC && c[2] !== true));
}

// A character with a spell history (every character since #6738) is not
// granted by grantKnown's loop: its spells go in one atomic write
// (character-knowledge.ts commit), which has to hold the power as well,
// beside the book, and keep it through every later write.
{
  const standIn = require('../../tests/stand-in-server.js');
  const w = standIn.world({ name: '4577-emote-power-history' });
  yes('S3 the whole gamemode loads in the stand-in', w.boot());
  if (w.loaded()) {
    const box = w.box(), P = box.__thornswoodProgression, C = box.__thornswoodCharacter;
    const wave = w.idOf(WAVE_LOCAL.toString(16) + ':Thornswood-Content.esp');
    const actor = w.person(0xff004577, { profileId: 4577, name: 'Waver' });
    let s = P.pickClass(P.fresh(), 'miner').state;
    s = P.pickProfession(s, 'mage', ['destruction', 'restoration']).state;
    C.writeState(actor, P.captureKnowledge(s), true);
    yes('S3 the atomic spell write puts the Wave power on a character with a spell history',
      !!C.stateOf(actor).spellHistory && w.spellsOf(actor).includes(wave));
    C.grantKnown(actor);
    C.writeState(actor, C.stateOf(actor));
    yes('S4 and later writes keep it, once', w.spellsOf(actor).filter((id) => id === wave).length === 1);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
