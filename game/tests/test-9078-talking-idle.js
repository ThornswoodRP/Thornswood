'use strict';
/*
  test-9078-talking-idle.js

  #9078: while somebody speaks on voice, the people who can see them see
  their character play a talking idle, it stops when they stop, and it
  never plays over anything that matters more (a fight, a seat, a downed
  body, an emote).

  Two halves, both run here as the game runs them:

    A  The voice page (game/ui/thornswood-voice.js, publishSpeaking) says
       'thornswood-talking' 1 only while the voice server's row for this
       person says talk and their key or lock is down, and 0 the moment
       either ends or staff silence them. Said on a change only.
    B  The emote plugin (game/plugins/thornswood-emotes.js) plays the
       talking idle on this person's own character from rest, once a
       stretch, inside a game update, and Stop when the talking ends while
       the idle is still what plays. Nothing it guards against is ever
       talked over, a turn on the spot changes nothing, a refusal is not
       asked again until something changes, and walking off and stopping
       is a new stretch.
    C  The idle is not one the server reads: not a wheel emote, not the
       bard's Sing, not in BARD_PLAYS.

      node game\tests\test-9078-talking-idle.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pluginPass = require('../../tests/fixtures/plugin-pass');
const hookScripts = require('../../tests/hook-scripts'); // the fork's hook scripts and handlers (#9057)

const ROOT = path.join(__dirname, '..', '..');
// A Windows checkout ends lines with CR LF; the checks below match LF.
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) { passed++; console.log('PASS  ' + what); }
  else { failed++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ A. the page --
const page = read('game/ui/thornswood-voice.js');
{
  const m = /\n  var speakingSaid = null;\n  function publishSpeaking\(\) \{[\s\S]*?\n  \}\n/.exec(page);
  yes('A0 the voice page has publishSpeaking', !!m);
  if (m) {
    const sent = [];
    const state = {
      lastWho: { 7: { talk: 0 } },
      cfg: { profileId: 7 },
      talking: false,
      hushed: false,
      selfHushed: function () { return state.hushed; },
      window: { skyrimPlatform: { sendMessage: function (to, what) { sent.push(to + ' ' + what); } } }
    };
    const publish = new Function('state', 'with (state) {' + m[0] + '\nreturn publishSpeaking; }')(state);
    publish();
    yes('A1 the first word is not speaking', sent.length === 1 && sent[0] === 'thornswood-talking 0');
    state.talking = true; publish();
    yes('A2 the key down alone is not speaking: the server has not said talk', sent.length === 1);
    state.lastWho[7].talk = 1; publish();
    yes('A3 key down and the server says talk: speaking', sent.length === 2 && sent[1] === 'thornswood-talking 1');
    publish(); publish();
    yes('A4 said on a change only', sent.length === 2);
    state.hushed = true; publish();
    yes('A5 a staff silence is not speaking', sent.length === 3 && sent[2] === 'thornswood-talking 0');
    state.hushed = false; publish();
    state.talking = false; publish();
    yes('A6 the key up ends it at once, before the server says so', sent.length === 5 && sent[4] === 'thornswood-talking 0');
    state.talking = true; delete state.lastWho[7]; publish();
    yes('A7 no row for this person (voice not connected): not speaking', sent.length === 5);
  }
  // Its own call beside the marks, not inside publishMarks, so the harnesses
  // that run publishMarks alone (test-2474-heads, test-social) need nothing of it.
  const rows = (page.match(/noteRows\([^;]*\); publishSpeaking\(\); publishMarks\(\);/g) || []).length;
  yes('A8 every position tick and move says it again', rows === 2);
  yes('A8b a silence starting or ending says it again',
      /noteHush\(m\.profileId, m\.on\);[\s\S]{0,400}?publishSpeaking\(\); publishMarks\(\); drawMic\(\); return;/.test(page));
  yes('A8c a new profile says it again',
      /report\('config', 'profile ' \+ cfg\.profileId\);\n      publishSpeaking\(\);/.test(page));
  yes('A8d publishMarks itself is the marks alone', !/function publishMarks\(\) \{\n    publishSpeaking/.test(page));
  yes('A9 the key and the lock reaching the page say it again',
      /talking = v;\n      publishSpeaking\(\);/.test(page));
}

// ---------------------------------------------------------- B. the plugin --
const source = read('game/plugins/thornswood-emotes.js');
const serverAddress = JSON.parse(read('scripts/vps/vps.json')).address;
const TALK = (/const TALK = '([^']+)';/.exec(source) || [])[1] || '';
const STOP = 'IdleForceDefaultState';

function fixture() {
  const handlers = {}, sent = [], logs = [], tasks = [];
  let inUpdate = false, time = Date.now();
  const refuse = {};
  let answer = true;
  const st = {
    dead: false, drawn: false, combat: false, sit: 0, bleeding: false, killmove: false,
    mounted: false, swimming: false, sneaking: false, menu: false
  };
  class Clock extends Date { static now() { return time; } }
  const hook = hookScripts.newHook({ Date: Clock });
  function native(fn) { if (!inUpdate) { throw new Error('native outside update'); } return fn(); }
  const actor = {
    getFormID: () => 0x14,
    isDead: () => native(() => st.dead),
    isWeaponDrawn: () => native(() => st.drawn),
    isInCombat: () => native(() => st.combat),
    getSitState: () => native(() => st.sit),
    isBleedingOut: () => native(() => st.bleeding),
    isInKillMove: () => native(() => st.killmove),
    isOnMount: () => native(() => st.mounted),
    isSwimming: () => native(() => st.swimming),
    isSneaking: () => native(() => st.sneaking),
    // The graph's Speed, which the plugin reads while a wheel emote plays to
    // end it when its person walks off (#9502). Standing still here.
    getAnimationVariableFloat: (name) => native(() => (name === 'Speed' ? (st.speed || 0) : 0)),
    sheatheWeapon: () => { st.drawn = false; },
    getParentCell: () => null,
    getItemCount: () => 1
  };
  const io = {
    readFileSync(file) {
      if (file.endsWith('skymp5-client-settings.txt')) { return JSON.stringify({ 'server-ip': serverAddress }); }
      if (file.endsWith('thornswood-session.txt')) { return String(Date.now()); }
      throw new Error('absent');
    },
    appendFileSync(file, line) { logs.push(String(line)); },
    writeFileSync() { }
  };
  const T = { ready: true, isTyping: () => false, claimFocus() { }, js() { return true; } };
  // The game's own animation event on this character, through the hooks as
  // the fork runs them (#9057): every hook script, whether the graph took
  // the name they left, then every leave and handler. With no answer the
  // game never tells the hooks at all.
  function game(event) {
    if (!answer) { return event; }
    let took = false;
    const name = hook.send(0x14, event, (n) => (took = !!n && !refuse[n]));
    return took ? name : '';
  }
  const sp = {
    on(name, fn) { (handlers[name] || (handlers[name] = [])).push(fn); },
    printConsole() { },
    storage: require('../../tests/fixtures/engine-storage')(),
    Game: { getPlayer: () => native(() => actor), getFormFromFile: () => native(() => null) },
    Utility: { isInMenuMode: () => native(() => st.menu) },
    browser: { isFocused: () => false },
    TESModPlatform: { setWeaponDrawnMode() { } },
    hooks: { sendAnimationEvent: hook.target }, hooksStorage: hook.storage,
    Debug: {
      notification() { },
      sendAnimationEvent(pc, event) {
        if (!inUpdate) { throw new Error('Debug.sendAnimationEvent can\'t be called in this context'); }
        tasks.push(() => { sent.push(event); game(event); });
      }
    }
  };
  const box = { skyrimPlatform: sp, Thornswood: T, require: () => io, Date: Clock, JSON, Math, Number };
  vm.createContext(box);
  pluginPass.load(box, source, { filename: 'thornswood-emotes.js' });
  function emit(name, event) {
    inUpdate = name === 'update' || name === 'buttonEvent';
    for (const fn of handlers[name] || []) { fn(event); }
    if (name === 'update') { while (tasks.length) { tasks.shift()(); } }
    inUpdate = false;
  }
  return {
    st, sent, logs, sp,
    speak(on) { emit('browserMessage', { arguments: ['thornswood-talking', on ? '1' : '0'] }); },
    frames(n) { for (let i = 0; i < (n || 1); i++) { emit('update'); time += 16; } },
    game(event) { inUpdate = true; const r = game(event); inUpdate = false; return r; },
    refuse(event) { refuse[event] = true; },
    noAnswer() { answer = false; },
    later(ms) { time += ms; },
    load() { emit('loadGame'); },
    // An emote off the wheel, the way a person plays one: G opens it, the
    // page sends the pick, and the plugin plays it over a few updates.
    wheel(name) {
      emit('buttonEvent', { device: 0, code: 34, isDown: true, isUp: false, isRepeating: false, heldDuration: 0 });
      emit('browserMessage', { arguments: ['thornswood-emote', '__play ' + name] });
      for (let i = 0; i < 4; i++) { emit('update'); time += 16; }
    },
    count(event) { return sent.filter(e => e === event).length; }
  };
}

yes("B0 the plugin names its talking idle", !!TALK);

{
  const f = fixture();
  f.frames(3);
  yes('B1 nobody speaking: nothing is played', f.sent.length === 0);
  f.speak(true);
  yes('B2 the word arrives off the game\'s thread and plays nothing there', f.sent.length === 0);
  f.frames(5);
  yes('B3 speaking at rest: the talking idle plays once, in an update', f.count(TALK) === 1 && f.sent.length === 1);
  f.game('TurnLeft'); f.game('turnStop'); f.frames(5);
  yes('B4 turning on the spot changes nothing: not asked again', f.count(TALK) === 1);
  f.speak(false); f.frames(5);
  yes('B5 the talking ends: Stop, once', f.count(STOP) === 1 && f.sent.length === 2);
  f.speak(true); f.frames(2);
  yes('B6 speaking again is a new stretch: asked again', f.count(TALK) === 2);
}

{
  const guards = [
    ['weapon out', (f) => { f.st.drawn = true; }],
    ['in a fight', (f) => { f.st.combat = true; }],
    ['seated in furniture', (f) => { f.st.sit = 3; }],
    ['bleeding out', (f) => { f.st.bleeding = true; }],
    ['dead', (f) => { f.st.dead = true; }],
    ['in a killmove', (f) => { f.st.killmove = true; }],
    ['mounted', (f) => { f.st.mounted = true; }],
    ['swimming', (f) => { f.st.swimming = true; }],
    ['sneaking', (f) => { f.st.sneaking = true; }],
    ['in a menu or a load', (f) => { f.st.menu = true; }],
    ['down (the server\'s downed state)', (f) => { f.sp.storage.thornswoodDown = true; }],
    ['bound (a control the server holds)', (f) => { f.sp.storage.thornswoodControlsHeld = { fighting: 'cuffs' }; }],
    ['in the bound pose', (f) => { f.game('OffsetBoundStandingStart'); }],
    ['downed on the ground', (f) => { f.game('BleedoutStart'); }],
    ['playing an emote off the wheel (Kneel)', (f) => { f.wheel('Kneel'); }],
    ['sitting on the ground off the wheel', (f) => { f.wheel('Sit'); }],
    ['walking', (f) => { f.game('moveStart'); }]
  ];
  for (const [what, set] of guards) {
    const f = fixture();
    set(f);
    const before = f.sent.length;
    f.speak(true); f.frames(5);
    yes('B7 ' + what + ': speaking plays nothing over it', f.count(TALK) === 0 && f.sent.length === before);
    f.speak(false); f.frames(3);
    yes('B7 ' + what + ': and the talking ending sends no Stop', f.sent.length === before);
  }
  const f = fixture();
  f.st.drawn = true;
  f.speak(true); f.frames(3);
  f.st.drawn = false; f.frames(2);
  yes('B8 the weapon put away while still speaking: the idle plays then', f.count(TALK) === 1);
}

{
  const f = fixture();
  f.wheel('Wave');
  yes('B9 the wheel played the wave', f.count('IdleWave') === 1);
  f.speak(true); f.frames(3);
  yes('B9 after an emote, still standing in it: nothing', f.count(TALK) === 0);
  f.game(STOP); f.frames(2);
  yes('B9 stood up out of it: the idle plays', f.count(TALK) === 1);

  const w = fixture();
  w.wheel('Wave');
  w.speak(true); w.frames(2);
  const stopsBefore = w.count(STOP);
  w.st.speed = 200; w.frames(3);
  yes('B9 walking off the emote while speaking: the emote\'s one Stop and no talking idle over the walk',
      w.count(STOP) === stopsBefore + 1 && w.count(TALK) === 0);
  w.st.speed = 0; w.frames(2);
  yes('B9 standing still again: the idle plays', w.count(TALK) === 1);

  const g = fixture();
  g.game('IdleChairExitStart'); g.speak(true); g.frames(2);
  yes('B10 getting out of a seat ends the pose: the idle plays', g.count(TALK) === 1);

  const h = fixture();
  h.game('OffsetBoundStandingStart'); h.speak(true); h.frames(2);
  h.game('OffsetStop'); h.frames(2);
  yes('B11 out of the bound pose: the idle plays', h.count(TALK) === 1);
}

{
  const f = fixture();
  f.speak(true); f.frames(2);
  f.st.drawn = true; f.game('WeapEquip');
  f.frames(3);
  yes('B12 a draw plays over the talking idle: not asked again over it', f.count(TALK) === 1);
  f.speak(false); f.frames(3);
  yes('B12 and the talking ending sends no Stop over what replaced it', f.count(STOP) === 0);

  const g = fixture();
  g.speak(true); g.frames(2);
  g.game('moveStart'); g.frames(4);
  yes('B13 walking off ends the idle and it is not asked while walking', g.count(TALK) === 1);
  g.game('moveStop'); g.frames(2);
  yes('B13 standing still again, still speaking: asked once more', g.count(TALK) === 2);
  g.frames(10);
  yes('B13 and only once', g.count(TALK) === 2);
  g.speak(false); g.frames(2);
  yes('B13 the talking ends: Stop', g.count(STOP) === 1);

  const e = fixture();
  e.speak(true); e.frames(2);
  e.wheel('Laugh'); e.frames(3);
  yes('B14 an emote off the wheel over the talking idle: it plays', e.count('IdleLaugh') === 1);
  yes('B14 and it holds: nothing asked over it', e.count(TALK) === 1);
  const stops = e.count(STOP);
  e.speak(false); e.frames(2);
  yes('B14 and the talking ending sends no Stop that would knock the emote off', e.count(STOP) === stops);
}

{
  const f = fixture();
  f.refuse(TALK);
  f.speak(true); f.frames(30);
  yes('B15 the game turns the idle down: asked once, not again on a timer', f.count(TALK) === 1);
  yes('B15 and that is said in the log', f.logs.some(l => /talking: the game turned down/.test(l)));
  f.speak(false); f.frames(2);
  yes('B15 nothing played, so the end sends no Stop', f.count(STOP) === 0);
  f.speak(true); f.frames(3);
  yes('B15 a new stretch of talking asks once more', f.count(TALK) === 2);

  const g = fixture();
  g.noAnswer();
  g.speak(true); g.frames(3);
  g.later(2500); g.frames(20);
  yes('B16 no answer at all: taken as turned down after its wait, not asked again', g.count(TALK) === 1);

  const h = fixture();
  h.game(TALK); h.frames(2);
  yes('B17 a load or a door plays the talking idle again with nobody speaking: Stop', h.count(STOP) === 1);

  const k = fixture();
  k.speak(true); k.frames(2);
  k.load(); k.frames(2);
  yes('B18 after a load, still speaking: played again from rest', k.count(TALK) === 2);
}

// ------------------------------------------------- C. what the server reads --
{
  const low = TALK.toLowerCase();
  const wheel = Array.from(source.matchAll(/\{ name: '[^']+', event: '([^']+)' \}/g)).map(x => x[1].toLowerCase());
  yes('C1 the wheel still has its emotes', wheel.length > 40);
  yes('C2 the talking idle is not a wheel emote, so the wheel\'s hook lets it through', wheel.indexOf(low) === -1);
  yes('C3 it is not Sing, which the server counts as a bard', low !== 'idledialoguehappystart');
  const needs = read('game/gamemode/needs.ts');
  const bard = /var BARD_PLAYS = \{([\s\S]*?)\};/.exec(needs);
  yes('C4 the server\'s bard list does not count it', !!bard && bard[1].toLowerCase().indexOf(low) === -1);
  const property = read('game/gamemode/property.ts');
  yes('C5 nor does the server\'s ground seat', property.toLowerCase().indexOf(low) === -1);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
