// ---------------------------------------------------------------------------
// Thornswood emote wheel, game side.
//
// Why this can be a standalone plugin at all, rather than something welded into
// the SkyMP client: an arbitrary animation name triggered locally does reach
// everybody else. The whole chain takes any string.
//
//   send    AnimationSource hooks sendAnimationEvent and forwards whatever name
//           comes through, minus a short ignore list and a rename of anything
//           containing 'equip'. No whitelist.  (sync/animation.ts:258-285)
//   server  MpActor::SetLastAnimEvent stores it as-is. The only validator,
//           IsValidAnimEventName, guards the gamemode's JSON property, not the
//           relay.                                (MpActor.cpp:905-930)
//   receive applyAnimation calls Debug.sendAnimationEvent with the name it was
//           given. allowedAnims only ever gates *attack* animations on refs with
//           default anims disabled.               (sync/animation.ts:122-199)
//
// So: press the key, play the idle locally, and the client's own hook carries it
// to the server and out to everybody else.
//
// What this file sends, and who reads it (#4547):
//   animation  The event, through that hook. The engine keeps it as the
//              character's lastAnimEvent, and the gamemode reads some of the
//              wheel's by name: the bard emotes Lute, Flute, Drum, Horn and Sing
//              (needs.ts, BARD_PLAYS) and Sit (property.ts, GROUND_SIT).
//              Renaming one of those events is a server change too; the note
//              above EMOTES says what each is for.
//   name       The emote's name from EMOTES, as {t:"emote", name} through the
//              chat page's socket (window.thornswoodNet, game/ui/
//              thornswood-chat.js) to the chat service (voice/voice-server.js),
//              which puts it over the head and in the chat log. See sayEmote.
//              The service takes only the names in voice/headlines.js,
//              EMOTE_NAMES, so a name added or renamed here is changed there
//              in the same change; voice/tests/test-4466-emote-limit.js holds
//              the two lists to each other.
//
// Three names to avoid, from that same send path: anything containing 'equip'
// is rewritten to SkympFakeEquip, and SneakStart/SneakStop are swallowed
// outright. Every name in the table below but Sing's (see EMOTES) was read out
// of an IDLE record's ENAM field in this setup's own Skyrim.esm and
// Dragonborn.esm, and none of them trip those rules.
//
// What changed: this used to call browser.loadUrl on a page of its own. There
// is one browser, so that threw away whatever was in it, which was the chat and
// the names above heads, and it always called last so it always won. The wheel
// is an overlay inside the front now (Data/Platform/UI/thornswood-emotes.js)
// and this file no longer loads a page, sets visibility, or sets focus. The
// front owns all three; focus is borrowed by name while the wheel is up.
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
const T = (globalThis.Thornswood = globalThis.Thornswood || {});

/**
 * Keys come out of Data/SKSE/Plugins/Thornswood.ini rather than living here.
 *
 * Not for the sake of a config file: it is so the Settings panel in the game
 * (game/ui/thornswood-settings.js, #3126) can show and rebind them next to
 * every other Thornswood key. It reads and writes this same file, which is
 * why it cannot drift, and a key hardcoded in here would be invisible to it.
 * Values are DirectInput scan codes, which is already what buttonEvent
 * reports, so nothing has to be translated.
 */
const INI = 'Data/SKSE/Plugins/Thornswood.ini';

function readIni(path) {
  try {
    return require('fs').readFileSync(path, 'utf8');
  } catch (e) {
    // no file, or unreadable. the defaults below stand.
    return '';
  }
}

let ini = readIni(INI);

/*
  A whole number out of Thornswood.ini, read the one way every reader of the
  file reads it (#8518). thornswood-front.js, thornswood-voice.js,
  thornswood-emotes.js and thornswood-mark.js carry this function word for
  word, IniNumber in launcher\app\Keys.cs is the same rule, and
  tests\test-8518-ini-numbers.ps1 runs one set of lines through all of them.
  The line is the first one outside a ; or # comment whose name is key, A to
  Z in any case, which is the line the Settings panel rewrites (iniWith in
  the front). Its value is a whole number, a minus sign and up to nine
  digits, with or without a ; or # comment after it. A line that does not
  read that way, or no line, gives the fallback. 0 and -1 are kept as
  written: no key has either code, so a key set to one is not bound.
*/
function iniNumber(text, key, fallback) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const low = function (s) { return s.replace(/[A-Z]+/g, function (c) { return c.toLowerCase(); }); };
  const name = low(String(key));
  for (let n = 0; n < lines.length; n++) {
    const t = lines[n].replace(/^[ \t]+|[ \t]+$/g, '');
    if (t[0] === ';' || t[0] === '#') { continue; }
    const at = t.indexOf('=');
    if (at < 0 || low(t.slice(0, at).replace(/[ \t]+$/, '')) !== name) { continue; }
    const m = /^[ \t]*(-?[0-9]{1,9})[ \t]*(?:[;#][\s\S]*)?$/.exec(t.slice(at + 1));
    return m ? Number(m[1]) : fallback;
  }
  return fallback;
}

function key(name, fallback) { return iniNumber(ini, name, fallback); }

let OPEN_KEY  = key('WheelKey', 34);   // G, the template's since 13 Sep
let PAGE_KEY  = key('PageKey', 15);    // Tab, while the wheel is open
let CLOSE_KEY = key('CloseKey', 1);    // Escape
let STOP_KEY  = key('StopKey', 49);    // N
let CHAT_KEY  = key('ChatKey', 28);    // Enter, owned by the front

/*
  A key moved on the Settings panel in the game (#3126): the front writes
  Thornswood.ini and hands every plugin that reads it the new text, and the
  wheel's keys are the file's from the next press. The page is told its
  letters the next time the wheel opens (pushWheel).
*/
(T.settingsListeners = T.settingsListeners || []).push(function () {
  ini = readIni(INI);
  OPEN_KEY  = key('WheelKey', 34);
  PAGE_KEY  = key('PageKey', 15);
  CLOSE_KEY = key('CloseKey', 1);
  STOP_KEY  = key('StopKey', 49);
  CHAT_KEY  = key('ChatKey', 28);
  log('keys read again: wheel on scan code', OPEN_KEY, 'stop on', STOP_KEY);
});
const STOP = 'IdleForceDefaultState';

/*
 * One list, not categories.
 *
 * The wheel has sixteen quick slots. Click a slot, or press 1 to 8 or Shift and a number
 * while the wheel is open. The full list sits on the right of the wheel, with
 * a search, in alphabetical order. Tab moves to that search.
 *
 * With the wheel shut, 1 to 8 are Skyrim's own favourites hotkeys (the Q
 * menu) and nothing here listens to them. Until 6 October they also played
 * a slot, so a favourite on 1 was equipped and the first slot played on the
 * same press: two actions on one key, and an equip on top of an idle is the
 * road to the weapon-drawn pin described in standUp below.
 *
 * Every event below but Sing's is an IDLE record's ENAM from Skyrim.esm or
 * Dragonborn.esm, an animation under Actors\Character\Behaviors. The name on
 * the list is ours; the string in `event` is the game's. Chop wood, Drink, Eat, Hoe and Drink
 * potion are the animation only. They do not perform the class verb.
 *
 * Lute, Flute, Drum, Horn and Sing are the bard (#1631). The server reads the last
 * animation it was sent for this character, and the instrument in the pack,
 * and counts somebody playing one of them as a bard for the people resting
 * in the same place: the needs block's BARD_PLAYS. Skyrim has no singing
 * idle (its bards sing over the lute), so Sing is the nearest the base game
 * has: IdleDialogueHappyStart, an event of its own behaviour graph
 * (0_master), the happy talking NPCs do in a conversation. It was read out of
 * the graph's event list, not out of an IDLE record. Whether it lasts until
 * you stand up, the way the lute does, is still to be seen in the game. Sit
 * is read the same way, as a seat on the ground: GROUND_SIT in the property
 * block's beds. Renaming any of their events is a change on the server too.
 *
 * Three to avoid, from skymp5-client's send path: anything containing 'equip'
 * is rewritten to SkympFakeEquip, and SneakStart and SneakStop are swallowed
 * outright. Nothing here trips those.
 */
const EMOTES = [
  { name: 'Ache', event: 'IdleBracedPain' },
  { name: 'Agitated', event: 'IdleCiceroAgitated' },
  { name: 'Applaud', event: 'IdleApplaud2' },
  { name: 'Arms crossed', event: 'IdleOffsetArmsCrossedStart' },
  { name: 'At ease', event: 'IdleHandsBehindBack' },
  { name: 'Attention', event: 'IdleSnapToAttention' },
  { name: 'Bar drink', event: 'IdleBarDrinkingStart' },
  { name: 'Blessing', event: 'IdleBlessingKneelEnter' },
  { name: 'Bow', event: 'IdleSilentBow' },
  { name: 'Cheer', event: 'IdleCivilWarCheer' },
  { name: 'Chop wood', event: 'IdleWoodChopStart' },
  { name: 'Clean blade', event: 'IdleCleanSword' },
  { name: 'Come here', event: 'IdleComeThisWay' },
  { name: 'Crouch warm', event: 'IdleWarmHandsCrouched' },
  { name: 'Dance', event: 'IdleCiceroDance1' },
  { name: 'Drink', event: 'idleDrinkingStandingStart' },
  { name: 'Drink potion', event: 'IdleDrinkPotion' },
  { name: 'Drum', event: 'IdleDrumStart' },
  { name: 'Eat', event: 'idleEatingStandingStart' },
  { name: 'Examine', event: 'IdleExamine' },
  { name: 'Flute', event: 'IdleFluteStart' },
  { name: 'Get attention', event: 'IdleGetAttention' },
  { name: 'Give', event: 'IdleGive' },
  { name: 'Grave bow', event: 'IdleBowHeadAtGrave_01' },
  { name: 'Hard clap', event: 'IdleApplaud3' },
  { name: 'Hoe', event: 'IdleHoe' },
  { name: 'Horn', event: 'IdleBlowHornStormcloak' },
  { name: 'Jig', event: 'IdleCiceroDance2' },
  { name: 'Kneel', event: 'IdleKneelingEnter' },
  { name: 'Laugh', event: 'IdleLaugh' },
  { name: 'Lean', event: 'IdleWallLeanStart' },
  { name: 'Ledger', event: 'IdleWriteLedgerEnter' },
  { name: 'Long clap', event: 'IdleApplaud5' },
  { name: 'Look far', event: 'IdleLookFar' },
  { name: 'Lute', event: 'IdleLuteStart' },
  { name: 'Nervous', event: 'IdleNervous' },
  { name: 'Oath', event: 'IdleHandCut' },
  { name: 'Ovation', event: 'IdleApplaud4' },
  { name: 'Pick up', event: 'IdlePickup_Ground' },
  { name: 'Point', event: 'IdlePointClose' },
  { name: 'Point farther', event: 'IdlePointFar_02' },
  { name: 'Point yonder', event: 'IdlePointFar_01' },
  { name: 'Pray', event: 'IdlePray' },
  { name: 'Read', event: 'IdleNoteRead' },
  { name: 'Read book', event: 'IdleBook_Reading' },
  { name: 'Reel', event: 'IdleCiceroDance3' },
  { name: 'Salute', event: 'IdleSalute' },
  { name: 'Sing', event: 'IdleDialogueHappyStart' },
  { name: 'Sit', event: 'IdleSitCrossLeggedEnter' },
  { name: 'Slow clap', event: 'IdleApplaudSarcastic' },
  { name: 'Study', event: 'IdleStudy' },
  { name: 'Surrender', event: 'IdleSurrender' },
  { name: 'Sweep', event: 'idleLooseSweepingStart' },
  { name: 'Take', event: 'IdleTake' },
  { name: 'Warm arms', event: 'IdleWarmArms' },
  { name: 'Warm close', event: 'IdleWarmHands' },
  { name: 'Warm hands', event: 'IdleWarmHandsStanding' },
  { name: 'Wave', event: 'IdleWave' },
  { name: 'Wipe brow', event: 'IdleWipeBrow' },
  { name: 'Write', event: 'IdleWriteTableStandingEnter' },
];

const SLOT_COUNT = 16;
const DEFAULT_SLOTS = ['Wave', 'Bow', 'Laugh', 'Point', 'Pray', 'Dance', 'Lute', 'Drink', 'Sit', 'Salute', 'Cheer', 'Kneel', 'Read', 'Eat', 'Sing', 'Applaud'];
/* The creation room. While you are standing in it the wheel refuses to open:
 * you are picking a face and a trade, not waving. Resolved through
 * getFormFromFile so it does not depend on a load order position. */
const HALL_LOCAL_ID = 0x2A000;   // the creation cellar, game/data/chargen.json "hall"
const HALL_PLUGIN = 'Thornswood-Content.esp';

let open = false;
let hallId = null;

function emoteByName(name) {
  const low = String(name || '').toLowerCase();
  for (let i = 0; i < EMOTES.length; i++) {
    if (EMOTES[i].name.toLowerCase() === low) { return EMOTES[i]; }
  }
  return null;
}

/*
  THE SLOTS ARE THE CHARACTER'S, kept by the server (the emote slots block in
  the gamemode) and read here off this character's own model, which the client
  keeps as the server says it. A slot the server has no name for is the one
  the wheel comes with. slotsAsked holds a name just put on a slot until the
  server's copy says it too, so the wheel opened again at once still has it.
*/
const SLOT_PROPERTY = 'thornswoodEmoteSlots';
let slotsAsked = {}, slotsOf = 0;
function slotsNow() {
  // By type: a key nobody has set in storage is a function (the fork's storageProxy.js).
  const owner = sp.storage && sp.storage.ownerModel;
  const model = owner && typeof owner === 'object' ? owner : {};
  const kept = Array.isArray(model[SLOT_PROPERTY]) ? model[SLOT_PROPERTY] : [];
  // Another character's asks are not this one's.
  if (slotsOf !== model.refrId) { slotsOf = model.refrId; slotsAsked = {}; }
  return DEFAULT_SLOTS.map((first, i) => {
    if (slotsAsked[i] === kept[i]) { delete slotsAsked[i]; }
    const item = emoteByName(slotsAsked[i] || kept[i]);
    return item ? item.name : first;
  });
}

// Not under Data/Platform/Plugins. SkyrimPlatform watches that folder and
// reloads every plugin whenever anything in it changes, so a log written there
// is a plugin reload per line.
const LOG_FILE = 'Data/Platform/thornswood-emotes.log';

let fsm = null;
try { fsm = require('fs'); fsm.writeFileSync(LOG_FILE, ''); } catch (e) { fsm = null; }

function log() {
  const line = '[emotes] ' + Array.prototype.slice.call(arguments).join(' ');
  // Written once (#10741): in the console's own log only when this file can't be written.
  if (fsm) { try { fsm.appendFileSync(LOG_FILE, line + '\n'); return; } catch (e) { fsm = null; } }
  try { sp.printConsole(line); } catch (e) { }
}

/**
 * The letter a scan code prints, so the page can swallow the key that opened
 * the wheel instead of typing it into whatever has focus.
 *
 * While the wheel is up it holds browser focus, and no key press reaches this
 * file as a buttonEvent. DInputHook::GetDeviceData in the fork does read the
 * keyboard and call ProcessKeyboardData whoever has focus, but that feeds
 * OnKeyStateChange in the fork's main.cpp, which returns unless the browser
 * has focus and then only injects the key into the page. buttonEvent comes
 * from the game's own input events, and with focus up the game's buffer gets
 * no key downs; since #898 it gets only the key up of a key it already held
 * (HeldKeyRelease), so nothing stays held. thornswood-front.js measured the
 * same and gives the code path, in its note on typing over wantTyping.
 *
 * So with the wheel up only the page hears a key, and the page closes it on
 * this letter, on CLOSE_KEY's letter and on Escape by sending __close
 * (#1852); the page's close() sends __close the same way, so this plugin's
 * open follows (#1918). The branches of the keys handler below that shut an open wheel on
 * OPEN_KEY or CLOSE_KEY are reached only while the wheel is drawn without
 * the keyboard. This comment used to say the opposite, that buttonEvent
 * keeps arriving the whole time the wheel is up (#1675).
 *
 * An earlier page closed the wheel on this letter too, and a log of
 * 25 September has one tap opening the wheel and shutting it again before it
 * was drawn. The client records/client-build.json names (fork a247ef27)
 * cannot do that. ProcessKeyboardData compares every keyboard snapshot with
 * the last one whoever has focus, and OnKeyStateChange hands the page a
 * change only while the browser has focus. The snapshot is read in the same
 * GetDeviceData call that hands the game the key going down (the game's
 * buffer is read first and the snapshot right after it), or in an earlier
 * call. So by the time this file hears the press and the wheel takes the
 * keyboard, the snapshot already has the key down, or missed a tap that
 * quick altogether, and the page hears at most the key coming up.
 * tests/test-1852-wheel-keys.js plays that path through.
 */
const LETTERS = {
  30: 'a', 48: 'b', 46: 'c', 32: 'd', 18: 'e', 33: 'f', 34: 'g', 35: 'h',
  23: 'i', 36: 'j', 37: 'k', 38: 'l', 50: 'm', 49: 'n', 24: 'o', 25: 'p',
  16: 'q', 19: 'r', 31: 's', 20: 't', 22: 'u', 47: 'v', 17: 'w', 45: 'x',
  21: 'y', 44: 'z'
};

/**
 * Every handler this plugin registers goes through here.
 *
 * SkyrimPlatform dispatches all plugins' handlers for an event together, so a
 * handler that throws can take the rest of that dispatch with it, and the rest
 * of that dispatch includes skymp5-client's own update loop. That loop is what
 * loads you into the world past the main menu. An unguarded throw in here is
 * not a bug in this plugin, it is the whole client failing to start.
 */
function guard(name, fn) {
  return function () {
    try { return fn.apply(null, arguments); }
    catch (e) { failed(name, e); return undefined; }
    finally { if (failingRows) { failedSay(Date.now()); } }
  };
}

/*
 * A handler that keeps failing says so once, with its stack (#4476).
 *
 * Every failure used to be written with its whole stack, and log() writes to
 * disk on the game's thread, so the hold handler failing every frame would
 * write sixty stack traces a second. The first failure is written with its
 * stack, the same one again is counted, and the count is one line when its
 * thirty seconds are up. A different failure is written at once, and after a
 * quiet thirty seconds the next one is new again. The same as the front's.
 */
const FAILED_EVERY_MS = 30000;
const failing = {};
let failingRows = 0;
function failedSay(now) {
  for (const k in failing) {
    if (!Object.prototype.hasOwnProperty.call(failing, k)) { continue; }
    const row = failing[k];
    if (now - row.at < FAILED_EVERY_MS) { continue; }
    if (row.again) {
      log(k, 'threw the same ' + row.again + ' more time(s) in ' +
          Math.round((now - row.at) / 1000) + 's:', row.said);
    }
    delete failing[k];
    failingRows--;
  }
}
function failed(name, e) {
  const now = Date.now();
  if (failingRows) { failedSay(now); }
  const said = String(e && e.message !== undefined ? e.message : e);
  const row = failing[name];
  if (row && row.said === said) { row.again++; return; }
  if (row) {
    if (row.again) { log(name, 'threw the same ' + row.again + ' more time(s):', row.said); }
  } else {
    failingRows++;
  }
  failing[name] = { said: said, again: 0, at: now };
  log(name, 'threw:', e && e.stack ? e.stack : e);
}

/** Game.getPlayer throws at the main menu rather than returning null. */
function player() {
  try { return sp.Game.getPlayer() || null; } catch (e) { return null; }
}

function js(src) {
  if (T.js) { return T.js(src); }
  try { sp.browser.executeJavaScript(src); return true; }
  catch (e) { log('executeJavaScript failed:', e); return false; }
}

function pushWheel() {
  js('window.thornswoodSetWheel && window.thornswoodSetWheel(' +
     JSON.stringify(EMOTES) + ',' +
     JSON.stringify(slotsNow()) + ',' +
     JSON.stringify(LETTERS[OPEN_KEY] || '') + ',' +
     JSON.stringify(LETTERS[STOP_KEY] || 'n') + ',' +
     JSON.stringify(LETTERS[CLOSE_KEY] || '') + ')');
}

function saveSlot(n, name) {
  slotsNow();
  slotsAsked[n - 1] = name;
  js('try{window.thornswoodNet&&window.thornswoodNet.say(' + JSON.stringify('/emoteslot ' + n + ' ' + name) + ');}catch(e){}');
}

/* The name on the one line above the head. Not a chat line, and not
   for standing up, which never calls this. */
function sayEmote(name) {
  js('try{window.thornswoodNet&&window.thornswoodNet.post({t:"emote",name:' +
     JSON.stringify(String(name || '')) + '});}catch(e){}');
}

/*
  The instruments the wheel asks for, each as the records that count: a
  local id and the plugin it is in. Use the plain instruments the
  Woodwright makes (#4509). The horn is
  Skyrim's own war horn (#7167): the Horn emote blows a horn the animation
  puts in the hand, so it needs one in the pack, Nord or Imperial. The
  Woodwright makes the Nord one at the woodworking bench.
*/
const INSTRUMENT_FILE = 'Skyrim.esm';
const INSTRUMENTS = {
  lute: { forms: [[0xdabab, INSTRUMENT_FILE]], word: 'a lute' },
  flute: { forms: [[0xdaba7, INSTRUMENT_FILE]], word: 'a flute' },
  drum: { forms: [[0xdaba9, INSTRUMENT_FILE]], word: 'a drum' },
  horn: { forms: [[0x200b6, 'Skyrim.esm'], [0x200ba, 'Skyrim.esm']], word: 'a horn' }
};

function instrumentOf(name) {
  return INSTRUMENTS[String(name || '').toLowerCase()] || null;
}

function carryingInstrument(need) {
  const pc = player();
  if (!pc || !need) { return false; }
  for (const [id, file] of need.forms) {
    try {
      const form = sp.Game.getFormFromFile(id, file);
      if (form && pc.getItemCount(form) > 0) { return true; }
    } catch (e) { log('could not read', id.toString(16) + ':' + file, 'in the pack:', String(e && e.message || e)); }
  }
  return false;
}

/* True when this name is an instrument the person does not have. */
function refuseInstrument(name) {
  const need = instrumentOf(name);
  if (!need) { return false; }
  if (carryingInstrument(need)) { return false; }
  try { sp.Debug.notification('You need ' + need.word + '.'); } catch (e) { }
  log('refused', name, 'without', need.word);
  return true;
}

// The last emote chosen, for a right click on the middle of the wheel.
let lastPlayed = '', nothingYet = false;

function playNamed(name) {
  const item = emoteByName(name);
  if (!item) { return; }
  log('picked', item.name);
  lastPlayed = item.name;
  setOpen(false);
  play(item.event, item.name);
}

function playSlot(n) {
  const item = emoteByName(slotsNow()[n - 1]);
  if (!item) { return; }
  log('slot', n, item.name);
  lastPlayed = item.name;
  setOpen(false);
  play(item.event, item.name);
}

/** True while the game is showing anything of its own: a menu, or a load screen. */
function gameIsBusy() {
  try { return sp.Utility.isInMenuMode(); }
  catch (e) { return true; }   // cannot tell, so keep the wheel shut
}

function anotherPanelHasInput() {
  try { return !open && sp.browser.isFocused(); }
  catch (e) { return false; }
}

/** True while the person is still in character creation. */
function inCreationRoom() {
  try {
    if (hallId === null) {
      const form = sp.Game.getFormFromFile(HALL_LOCAL_ID, HALL_PLUGIN);
      hallId = form ? form.getFormID() : 0;
    }
    if (!hallId) { return false; }   // the content plugin is not loaded, so no room to be in
    const pc = player();
    const cell = pc ? pc.getParentCell() : null;
    return !!cell && cell.getFormID() === hallId;
  } catch (e) { return false; }
}

/**
 * Show or hide the wheel.
 *
 * Nothing here touches browser visibility or focus. The front holds visibility
 * on while you are playing and off in every game menu, and the focus flag is
 * claimed by name so that the chat and the wheel cannot take it from each other
 * and neither can leave it raised by accident. That flag is the one that
 * withholds DirectInput from the game, so a plugin setting it directly is a
 * plugin that can lock somebody out of their own character.
 */
function setOpen(v) {
  if (open === v) { return; }
  open = v;
  // Logged both ways. The last run's log had two closes in it and no opens,
  // which is what finally showed the wheel was appearing and shutting itself,
  // but only because closes happened to be logged and opens were not.
  log(v ? 'opening the wheel' : 'closing the wheel');
  if (v) {
    if (T.setTyping) { T.setTyping(false); }
    // The keyboard goes to the wheel once the page says it is drawn
    // (__shown), so a page with no wheel leaves the keyboard with the game,
    // where the wheel key still reaches this plugin (#9529).
    pushWheel();
  } else {
    js('window.thornswoodHideWheel && window.thornswoodHideWheel()');
    if (T.claimFocus) { T.claimFocus('wheel', false); }
  }
}

/**
 * Play an idle on the local character. The client's own sendAnimationEvent hook
 * picks it up from here; there is nothing to send by hand.
 */
/*
 * Queued on purpose, never played on the spot.
 *
 * Every Papyrus native SkyrimPlatform exposes needs a live VM and stack, and it
 * only has one for the length of a game update. main.cpp's OnUpdate sets
 * g_nativeCallRequirements.vm, runs JsTick(env, true), and nulls it again;
 * CallNativeApi throws "<name> can't be called in this context" whenever that
 * pointer is null.
 *
 * A click on the wheel does not arrive inside one of those updates. The page's
 * message comes off a CEF thread and is handed over with AddTickTask, and tick
 * tasks run under JsTick(env, false), where there is no VM. So calling
 * Debug.sendAnimationEvent straight from the browserMessage handler threw every
 * single time, which is exactly what the log showed:
 *
 *   [emotes] clicked Wave
 *   [emotes] sendAnimationEvent threw on IdleWave: Error:
 *     'Debug.sendAnimationEvent' can't be called in this context
 *
 * The keyboard shortcuts failed for the same reason by a longer road: opening
 * the wheel raises browser focus, the game gets no key downs, so buttonEvent
 * goes quiet and the page handles the digits instead, sending them back down
 * the same message path. The note over LETTERS has the fork's code path.
 *
 * Parking the name here and playing it from the update handler puts the call
 * where the VM is. The wait is at most one frame.
 */
const queued = [];
/* The one idle drain() is about to send. Anything else from this list, on
   this character, is the game or a load or a door, and is dropped. */
let permitId = 0;
let inFlight = null;
let consumeUntil = 0;
let consumeActivity = 0;
/*
  WALKING ENDS AN EMOTE (#9502). A jump or an attack is a move of its own in
  Skyrim's behaviour graph, so it leaves an idle by itself; walking is not,
  so a dance, a lute or a kneel the wheel started kept playing while its
  person walked off, and only N or the wheel's STOP ended it. emoteOn is a
  wheel emote the graph took that nothing has ended yet: walking with the
  movement keys, or the stick (the graph's Speed), sends the stop once, the
  way N does. A jump, an attack, N and STOP end it without a second stop.
*/
let emoteOn = false;

/*
  Dance (#9548). In mt_behavior.hkx, IdleCiceroDance1 enters NonOffsetIdles,
  whose BSIsActiveModifier binds bForceIdleStop and bAnimationDriven. Its
  CiceroDance1 clip fires IdleStop 0.222 s before the end (6.44467 s in
  both DefaultMale and DefaultFemale in animationdatasinglefile.txt). That
  internal transition returns to MT_State without a sendAnimationEvent call.
  See scripts/dev/attack_timings.py. Wait for the actual falling edge, only
  after the graph rose. A short interruption is never a completed dance.
*/
let dance = null;
function danceStep() {
  if (!dance) { return; }
  if (!emoteStillOn() || !T.ready || queued.length || inFlight || consumeUntil ||
      (sp.hooksStorage.get('tw.emoteActivity') || 0) !== dance.activity) {
    dance = null;
    return;
  }
  if (gameIsBusy()) { return; }
  const pc = player();
  if (!pc) { dance = null; emoteOn = false; return; }
  let active;
  try { active = pc.getAnimationVariableBool('bForceIdleStop'); }
  catch (e) { dance = null; log('could not read the dance state:', e); return; }
  if (!dance.active && Date.now() - dance.at > 2000) { dance = null; return; }
  if (active === true) { dance.active = true; return; }
  if (active !== false) { dance = null; return; }
  if (!dance.active) { return; }
  const finished = dance;
  dance = null;
  if (Date.now() - finished.at < 6000 || !canPlayAnimation() || blockedActor(pc)) {
    emoteOn = false;
    return;
  }
  // The graph is already at rest. Reuse the one-shot hook permit without a
  // second stance reset, a second emote label or another equipment request.
  queued.push({ event: finished.event, name: finished.name, repeatDance: true,
    sheatheStarted: true, resetDone: true });
}
/* tw.emoteLeaves when the emote was taken: a jump or an attack the hook
   script counts after it left the idle by itself. */
let emoteOnAt = 0;
const MOVE_CONTROLS = new Set(['Forward', 'Back', 'Strafe Left', 'Strafe Right']);
/* Whether the wheel emote still plays: a jump or an attack the hook script
   counted since it was taken left the idle by itself. */
function emoteStillOn() {
  if (emoteOn && (sp.hooksStorage.get('tw.emoteLeaves') || 0) > emoteOnAt) { emoteOn = false; }
  return emoteOn;
}
function walkedOff(why) {
  if (!emoteStillOn()) { return; }
  emoteOn = false;
  log('moved (' + why + '), so the emote ends');
  play(STOP);
}
let bardEvent = '', bardDirty = false, bardPosition = null, bardCheckAt = 0, bardStopsAt = 0;
// TEMPORARY #9548: how long an emote from the wheel plays
// The wheel emote being measured, from watchStart until watchEnd.
let emoteWatch = null;
// END TEMPORARY #9548
const bardNames = new Set(['Lute', 'Flute', 'Drum', 'Horn', 'Sing']);
function showBard(next, stopsAt) {
  if (bardEvent === next) return;
  bardEvent = next;
  bardStopsAt = stopsAt || 0;
  bardPosition = null;
  bardCheckAt = 0;
  bardDirty = true;
}

function clearPermit() {
  sp.hooksStorage.erase('tw.emotePermit');
}

/* The hook's answer for the request in flight, if it has come. */
function readAnswer() {
  const answer = sp.hooksStorage.get('tw.emoteAnswer');
  if (typeof answer !== 'string') { return; }
  const parts = answer.split(':');
  if (Number(parts[0]) !== inFlight.permitId) { return; }
  sp.hooksStorage.erase('tw.emoteAnswer');
  inFlight.accepted = parts[1] === '1';
  inFlight.activity = Number(parts[2]) || 0;
  inFlight.bardStops = Number(parts[3]) || 0;
  inFlight.leaves = Number(parts[4]) || 0;
}

// TEMPORARY #9548: how long an emote from the wheel plays
/*
  HOW LONG AN EMOTE PLAYS, MEASURED (#9548). The clip ends inside the graph.
  The game gives no send hook for that transition.
  For twenty seconds after a wheel emote starts, every change of the graph
  variables below is a line in this log with its time from the start, so a
  session that dances says which of them marks the end. No line is written
  while nothing changes.
*/
const WATCH_MS = 20000;
const WATCH_BOOLS = ['bForceIdleStop', 'bAnimationDriven', 'bIsInMT', 'bIsSynced', 'IsAttacking'];
const WATCH_INTS = ['currentDefaultState', 'iState'];
function watchRead() {
  const pc = player();
  if (!pc) { return null; }
  const out = {};
  WATCH_BOOLS.forEach((n) => { try { out[n] = pc.getAnimationVariableBool(n) ? 'yes' : 'no'; } catch (e) { out[n] = 'unknown'; } });
  WATCH_INTS.forEach((n) => { try { out[n] = String(pc.getAnimationVariableInt(n)); } catch (e) { out[n] = 'unknown'; } });
  return out;
}
function watchStart(event) {
  const now = watchRead();
  if (!now) { return null; }
  log('watching', event + ':', Object.keys(now).map((k) => k + ' ' + now[k]).join(', '));
  return { event: event, at: Date.now(), last: now };
}
function watchTick() {
  if (!emoteWatch) { return; }
  const ms = Date.now() - emoteWatch.at;
  if (ms > WATCH_MS) { watchEnd('twenty seconds'); return; }
  const now = watchRead();
  if (!now) { return; }
  const changed = Object.keys(now).filter((k) => now[k] !== emoteWatch.last[k]);
  if (!changed.length) { return; }
  log(emoteWatch.event, ms + 'ms:', changed.map((k) => k + ' ' + emoteWatch.last[k] + ' to ' + now[k]).join(', '));
  emoteWatch.last = now;
}
function watchEnd(why, when) {
  if (!emoteWatch) { return; }
  log('stopped watching', emoteWatch.event, 'after', ((when || Date.now()) - emoteWatch.at) + 'ms,', why);
  emoteWatch = null;
}
// END TEMPORARY #9548

function play(event, name, consumed) {
  if (typeof event !== 'string' || !event.length) { return; }
  // One emote at a time. Holding a key or double clicking should not stack up
  // a dozen idles to fire on consecutive frames.
  if (queued.length) { queued.length = 0; }
  dance = null;
  queued.push({ event, name: name || '', resetDone: false, consumed: !!consumed });
}

function canPlayAnimation() {
  return T.ready && !(T.isTyping && T.isTyping()) && !anotherPanelHasInput() &&
    !gameIsBusy() && !inCreationRoom();
}

/**
 * Runs inside a game update, so the natives below have a VM to run on.
 *
 * Two events, a frame apart, not one.
 *
 * The call was already succeeding. The log said 'played IdleWave' with no
 * throw and nothing happened on screen, which rules out the whole message and
 * context chain and leaves Skyrim's own behaviour graph. These idles only play
 * from the default standing state: with a weapon out or fists up, the graph is
 * in a combat state that has no transition to IdleWave, so the event arrives,
 * is refused, and nobody is told.
 *
 * Request sheathing and observe it finish before resetting the graph.
 * Sending IdleForceDefaultState during that transition can interrupt it.
 * Reset and the chosen idle then run on separate updates.
 */
function drain() {
  if (inFlight) {
    if (inFlight.accepted === undefined) { readAnswer(); }
    if (inFlight.accepted === undefined && Date.now() < inFlight.until) { return; }
    if (inFlight.accepted) {
      if (inFlight.name && !inFlight.repeatDance) { sayEmote(inFlight.name); }
      showBard(bardNames.has(inFlight.name) ? inFlight.event : '', inFlight.bardStops);
      if (inFlight.consumed && inFlight.event !== 'IdleDrinkPotion') {
        consumeUntil = Date.now() + 3500;
        consumeActivity = inFlight.activity;
      }
      log('played', inFlight.event);
      if (inFlight.name && !inFlight.consumed) { emoteOn = true; emoteOnAt = inFlight.leaves; }
      if (inFlight.event === 'IdleCiceroDance1' && inFlight.name && !inFlight.consumed && !queued.length && T.ready) {
        dance = { event: inFlight.event, name: inFlight.name, at: Date.now(), activity: inFlight.activity, active: false };
      }
      // TEMPORARY #9548: how long an emote from the wheel plays
      if (!inFlight.repeatDance) { emoteWatch = inFlight.name ? watchStart(inFlight.event) : null; }
      // END TEMPORARY #9548
    } else {
      log('animation graph refused or did not acknowledge', inFlight.event);
      if (inFlight.repeatDance) { emoteOn = false; }
      else if (!inFlight.consumed) { sp.Debug.notification('That gesture could not start.'); }
    }
    inFlight = null;
    clearPermit();
  }
  if (!queued.length) { return; }
  if (!canPlayAnimation()) { queued.length = 0; return; }
  const pc = player();
  if (!pc) { queued.length = 0; log('no character yet, nothing to animate'); return; }

  const request = queued.shift();
  const event = request.event;
  if (refuseInstrument(request.name)) { return; }

  if (!request.sheatheStarted) {
    try {
      // A relayed equipment event can leave the stance pinned. Stop alone
      // does not clear that pin or sheathe, so the old queue never advanced.
      sp.TESModPlatform.setWeaponDrawnMode(pc, -1);
      if (pc.isWeaponDrawn && pc.isWeaponDrawn()) {
        pc.sheatheWeapon();
      }
      request.sheatheStarted = true;
      request.sheatheDeadline = Date.now() + 5000;
      queued.unshift(request);
      return;
    } catch (e) { log('could not reset gesture stance:', e); return; }
  }

  if (pc.isWeaponDrawn && pc.isWeaponDrawn()) {
    if (Date.now() < request.sheatheDeadline) { queued.unshift(request); }
    else {
      log('sheathing did not finish, gesture cancelled');
      if (!request.consumed) { sp.Debug.notification('Your gear could not be stowed. Try again once it is lowered.'); }
    }
    return;
  }

  if (!request.resetDone) {
    try {
      showBard('');
      // TEMPORARY #9548: how long an emote from the wheel plays
      watchEnd('stopped');
      // END TEMPORARY #9548
      sp.Debug.sendAnimationEvent(pc, STOP);
      if (event === STOP) { return; }
      request.resetDone = true;
      queued.unshift(request);
    } catch (e) { log('could not reset gesture stance:', e); }
    return;
  }

  try {
    request.permitId = ++permitId;
    sp.hooksStorage.set('tw.emotePermitId', request.permitId);
    if (event === STOP) { clearPermit(); } else { sp.hooksStorage.set('tw.emotePermit', event.toLowerCase()); }
    inFlight = request;
    request.until = Date.now() + 2000;
    // The native dispatch runs after this JS update. Keep the permit until
    // the hook acknowledges that particular queued request.
    sp.Debug.sendAnimationEvent(pc, event);
  } catch (e) {
    inFlight = null;
    clearPermit();
    log('sendAnimationEvent threw on', event + ':', e);
  }
}

/*
  A load and a door both play the last idle again, and the behaviour graph
  will start a lute or a mug on its own. Those are the wheel's idles. On this
  character they are kept only for the one drain() just asked for.

  A potion, a meal, a chop and a hoe use the same names as four of the wheel's
  rows, and the game sends those for the real action, so they are left alone.

  This is a hook script (#9057): it runs on the game's own thread, where the
  event is, and sees only hooksStorage, not this file. drain() puts the
  permit there (tw.emotePermit, the idle's name in lower case, and
  tw.emotePermitId, which request it is for); the script answers in
  tw.emoteAnswer, "<id>:<1 played, 0 refused>:<activity>". tw.emoteActivity
  counts the idles, attacks, jumps, sprints, blocks and ragdolls the graph
  took on this character, so a timed exit from a meal or a drink is dropped
  when something else has already taken the body out of it, whichever of the
  two this file reads first.
*/
const emoteEvent = {};
for (let i = 0; i < EMOTES.length; i++) {
  emoteEvent[EMOTES[i].event.toLowerCase()] = true;
}
const gameplayEvent = {
  idledrinkpotion: true,
  idleeatingstandingstart: true,
  idlewoodchopstart: true,
  idlehoe: true
};
const EMOTE_HOOK = [
  'var emoteEvent = ' + JSON.stringify(emoteEvent) + ';',
  'var gameplayEvent = ' + JSON.stringify(gameplayEvent) + ';',
  'var TAKES_THE_BODY = /^(idle|attack|jump|sprint|block|ragdoll)/i;',
  // Ends a bard's playing: anything that takes the body, or moves it, other
  // than the bard emote's own event played again.
  'var ENDS_THE_BARD = /^(idle|attack|jump|sprint|block|ragdoll|move|walk|run)/i;',
  // A move of its own in the graph, which leaves an idle by itself (#9502).
  'var LEAVES_THE_IDLE = /^(attack|jump|sprint|block|ragdoll)/i;',
  'function enter(ctx) {',
  '  var low = String(ctx.animEventName || "").toLowerCase();',
  '  var permit = hooksStorage.get("tw.emotePermit");',
  '  if (permit && permit === low) {',
  '    ctx.storage.set("permit", hooksStorage.get("tw.emotePermitId"));',
  '    return;',
  '  }',
  '  if (!emoteEvent[low] || gameplayEvent[low]) { return; }',
  '  ctx.animEventName = "";',
  '}',
  'function leave(ctx) {',
  '  if (ctx.animationSucceeded && TAKES_THE_BODY.test(ctx.animEventName)) {',
  '    hooksStorage.add("tw.emoteActivity", 1);',
  '  }',
  '  var low = String(ctx.animEventName || "").toLowerCase();',
  '  if (ctx.animationSucceeded && ENDS_THE_BARD.test(low) && low !== hooksStorage.get("tw.emoteLast")) {',
  '    hooksStorage.add("tw.bardStops", 1);',
  '  }',
  '  if (ctx.animationSucceeded && LEAVES_THE_IDLE.test(low)) {',
  '    hooksStorage.add("tw.emoteLeaves", 1);',
  '  }',
  '  var id = ctx.storage.get("permit");',
  '  if (id === undefined || hooksStorage.get("tw.emotePermitId") !== id) { return; }',
  '  hooksStorage.erase("tw.emotePermit");',
  '  if (ctx.animationSucceeded) { hooksStorage.set("tw.emoteLast", low); }',
  '  hooksStorage.set("tw.emoteAnswer", id + ":" + (ctx.animationSucceeded ? 1 : 0) + ":" +',
  '    (hooksStorage.get("tw.emoteActivity") || 0) + ":" + (hooksStorage.get("tw.bardStops") || 0) + ":" +',
  '    (hooksStorage.get("tw.emoteLeaves") || 0));',
  '}'
].join('\n');
try {
  sp.hooks.sendAnimationEvent.add(EMOTE_HOOK, 0x14, 0x14);
} catch (e) {
  log('could not watch emote idles:', e);
}
// TEMPORARY #9548: how long an emote from the wheel plays
try {
  // Another idle, a jump or an attack took the measured emote's place
  // (#9548). Told a frame later, on this thread (#9057): time is when the
  // game played it, and what it played before the watch began is not this.
  sp.hooks.sendAnimationEvent.add({
    enter: () => { },
    leave: (ctx) => {
      if (!emoteWatch || !ctx.animationSucceeded || ctx.time < emoteWatch.at) { return; }
      const name = String(ctx.animEventName || '');
      if (/^(idle|attack|jump|sprint|block|ragdoll)/i.test(name) && name.toLowerCase() !== emoteWatch.event.toLowerCase()) {
        watchEnd('the game played ' + name, ctx.time);
      }
    }
  }, 0x14, 0x14);
} catch (e) {
  log('could not watch what ends a measured emote:', e);
}
// END TEMPORARY #9548

/*
  TALKING WHILE SPEAKING (#9078). While somebody speaks on voice, the people
  who can see them see their character play a talking idle, and it stops
  when they stop. Upstream SkyMP's PR 2814 did this on every watcher's
  machine, playing the idle on the speaker's character there. That cannot
  work in this engine: skymp5-client's own sendAnimationEvent hook blanks
  every idle on another person's character (0xff ids) that did not come
  over the network (setupHooks in sync/animation.ts), so an idle a plugin
  plays on someone else is dropped before the game sees it. So it is
  played here, on this person's own character, which is the road every
  emote on the wheel already takes: the client's AnimationSource carries an
  idle that played on its own character to the server, and the server to
  everybody who can see them.

  WHEN. The voice page (game/ui/thornswood-voice.js, publishSpeaking) says
  'thornswood-talking' 1 while the voice server's own row for this person
  says talk, which is what lights their mark on everybody else's screen,
  and their key or lock is down; 0 the moment either ends or staff silence
  them. Only that says talk; nothing here reads a key.

  NEVER OVER WHAT MATTERS MORE. It starts only from rest: no weapon or
  spell out, not in a fight, not seated in furniture, not down or bleeding
  out, not mounted, swimming, sneaking, dead or in a killmove, no control
  held by the server (cuffs, going down: thornswoodControlsHeld and
  thornswoodDown), not walking, no emote queued here, and no idle, offset
  or bleedout animation holding the character. That last one is read off
  this character's own accepted animations in the hook below: an Idle,
  Offset or Bleedout event that played holds the character (an emote, the
  bound pose, a downed body, a meal) until an event that ends one plays
  (standing up, Offset stop, Bleedout stop, any exit such as getting out of
  a chair or up off a knee, walking off). Turning on the
  spot does not end one. Anything else that plays over the talking idle
  (a draw, an attack, a seat, an emote) simply replaces it, and then it is
  not stopped at the end, so what replaced it stays.

  ONCE, NOT ON A TIMER. The idle is asked for once per stretch of talking
  at rest. If the graph turns it down it is not asked again until
  something else plays on the character or the talking ends and starts
  again. If walking ended it, it is asked again once they stand still,
  which is a new stretch at rest. When the talking ends and the talking
  idle is still what plays, Stop (IdleForceDefaultState, the wheel's own
  stand-up) ends it, and that too goes to everybody.
*/
const TALK = 'IdleDialogueExpressiveStart';
const TALK_LOW = TALK.toLowerCase();
/* The events that end an idle, offset or bleedout pose on this character. */
const TALK_ENDS = {
  idleforcedefaultstate: true,
  idlestop: true,
  idlestopinstant: true,
  offsetstop: true,
  bleedoutstop: true,
  movestart: true
};
/* The events the game sends this character's graph while it turns on the
   spot or blends a step, the same ones skymp5-client does not send on
   (ignoredAnims in sync/animation.ts, less moveStart and moveStop, which
   are read below). None of them changes what pose plays. */
const TALK_NOISE = {
  turnstop: true,
  turnleft: true,
  turnright: true,
  cycliccrossblend: true,
  cyclicfreeze: true
};
/* What starts a pose that holds the character. */
const TALK_HOLDS = /^(idle|offset|bleedout)/i;
/* How long an asked idle waits for the hook to say whether it played. The
   hook is told the frame after the game's native call (#9057); this is only
   the end of the wait when no answer comes, and it is treated as turned
   down. */
const TALK_ANSWER_MS = 2000;

let talkWanted = false;     // the voice page says this person is speaking
let talkAsked = 0;          // when the idle was sent, 0 for not waiting on an answer
let talkPlaying = false;    // the talking idle is what plays on this character now
let talkRefused = false;    // turned down, not asked again until something changes
let talkHeldBy = '';        // the pose holding the character, '' at rest
let talkMoving = false;     // walking: moveStart played and moveStop has not

function talkNoteAnimation(name, succeeded) {
  const low = String(name || '').toLowerCase();
  if (!low) { return; }
  if (low === TALK_LOW) {
    if (talkAsked) { talkAsked = 0; if (!succeeded) { talkRefused = true; } }
    if (succeeded) { talkPlaying = true; }
    return;
  }
  if (!succeeded || TALK_NOISE[low]) { return; }
  if (low === 'movestop') { talkMoving = false; return; }
  talkPlaying = false;
  talkRefused = false;
  if (low === 'movestart') { talkMoving = true; }
  if (TALK_ENDS[low] || /exit/.test(low)) { talkHeldBy = ''; return; }
  if (TALK_HOLDS.test(low)) { talkHeldBy = String(name); }
}

try {
  sp.hooks.sendAnimationEvent.add({
    enter: () => { },
    // Told a frame after the game sent it, on this thread (#9057), with the
    // name the hook scripts left; a throw here is said on the console.
    leave: (ctx) => {
      if (ctx.selfId !== 0x14) { return; }
      talkNoteAnimation(ctx.animEventName, !!ctx.animationSucceeded);
    }
  }, 0x14, 0x14);
} catch (e) {
  log('could not watch this character\'s animations for talking:', e);
}

/* Each read of the character is its own try: an engine call that throws is
   read as the safe answer, which is not at rest. */
function actorAsks(pc, fn) {
  try { return !!fn(pc); } catch (e) { return true; }
}

/* The name of the first thing that keeps the talking idle off, or '' when
   this character is at rest and nothing matters more. */
function talkBlockedBy(pc) {
  if (!pc) { return 'no character'; }
  if (!T.ready || gameIsBusy() || inCreationRoom()) { return 'not in the world'; }
  if (queued.length || inFlight || consumeUntil) { return 'an emote'; }
  if (talkHeldBy) { return talkHeldBy; }
  if (talkMoving) { return 'walking'; }
  // The graph's own Speed too, the same moving that ends a wheel emote
  // (#9502), so a stick or an autorun counts before any move event is seen.
  if (actorAsks(pc, (a) => a.getAnimationVariableFloat('Speed') > 1)) { return 'walking'; }
  return blockedActor(pc);
}

function blockedActor(pc) {
  let down = false, held = null;
  try { down = sp.storage.thornswoodDown === true; } catch (e) { down = false; }
  if (down) { return 'down'; }
  try { held = sp.storage.thornswoodControlsHeld; } catch (e) { held = null; }
  if (held && typeof held === 'object') {
    for (const k in held) {
      if (Object.prototype.hasOwnProperty.call(held, k) && held[k]) { return 'a held control'; }
    }
  }
  if (actorAsks(pc, (a) => a.isDead())) { return 'dead'; }
  if (actorAsks(pc, (a) => a.isWeaponDrawn())) { return 'weapon out'; }
  if (actorAsks(pc, (a) => a.isInCombat())) { return 'in a fight'; }
  if (actorAsks(pc, (a) => a.getSitState() !== 0)) { return 'seated'; }
  if (actorAsks(pc, (a) => a.isBleedingOut())) { return 'bleeding out'; }
  if (actorAsks(pc, (a) => a.isInKillMove())) { return 'a killmove'; }
  if (actorAsks(pc, (a) => a.isOnMount())) { return 'mounted'; }
  if (actorAsks(pc, (a) => a.isSwimming())) { return 'swimming'; }
  if (actorAsks(pc, (a) => a.isSneaking())) { return 'sneaking'; }
  return '';
}

function talkStep(now) {
  if (talkAsked) {
    if (now - talkAsked < TALK_ANSWER_MS) { return; }
    talkAsked = 0;
    talkRefused = true;
  }
  if (!talkWanted) {
    if (!talkPlaying) { return; }
    const pc = player();
    if (!pc) { talkPlaying = false; return; }
    talkPlaying = false;
    sp.Debug.sendAnimationEvent(pc, STOP);
    return;
  }
  if (talkPlaying || talkRefused) { return; }
  const pc = player();
  if (talkBlockedBy(pc)) { return; }
  talkAsked = now;
  sp.Debug.sendAnimationEvent(pc, TALK);
}

function talkSaid(on) {
  on = !!on;
  if (on === talkWanted) { return; }
  talkWanted = on;
  talkRefused = false;
}

sp.on('loadGame', guard('talking load', () => {
  dance = null;
  emoteOn = false;
  queued.length = 0;
  inFlight = null;
  clearPermit();
  talkAsked = 0;
  talkPlaying = false;
  talkRefused = false;
  talkHeldBy = '';
  talkMoving = false;
}));

/*
  An emote as a lesser power (#4577), so it can sit on a favourites key and
  be pressed without opening the wheel. The power is the content plugin's own
  SPEL, WAVE_POWER in scripts/mods/Add-ContentRecords.py: a lesser power on
  self whose one effect does nothing, so casting it is only the press. The
  server gives it to every character. When this person casts it, Wave plays
  through play(), the same path as the wheel, so the stance reset, the one at
  a time rule and what other people see are the wheel's. Somebody else's
  cast is theirs: their own machine plays it and the relay carries it.
*/
const CONTENT_FILE = 'Thornswood-Content.esp';
const POWERS = [{ local: 0x027000, name: 'Wave' }];   // WAVE_POWER
let powerIds = null;

function powerEmote(spellId) {
  if (powerIds === null) {
    powerIds = {};
    for (let i = 0; i < POWERS.length; i++) {
      const form = sp.Game.getFormFromFile(POWERS[i].local, CONTENT_FILE);
      if (form) { powerIds[form.getFormID() >>> 0] = POWERS[i].name; }
    }
  }
  return emoteByName(powerIds[spellId >>> 0]);
}

sp.on('spellCast', guard('spellCast', (e) => {
  if (!e || !e.caster || !e.spell) { return; }
  if (e.caster.getFormID() !== 0x14) { return; }
  const item = powerEmote(e.spell.getFormID());
  if (!item) { return; }
  log('power', item.name);
  play(item.event, item.name);
}));

// The front closes the wheel for us in a menu, but only for focus. The overlay
// itself has to be told, or it stays drawn over the inventory.
sp.on('update', guard('hold', () => {
  // By type, as slotsNow reads its own: nobody has eaten or drunk yet is a function.
  const eaten = sp.storage && sp.storage.thornswoodConsumeAnimation;
  const consumed = eaten && typeof eaten === 'object' ? eaten : null;
  if (consumed && (!T.ready || Date.now() >= consumed.expires)) {
    delete sp.storage.thornswoodConsumeAnimation;
  } else if (consumed && canPlayAnimation()) {
    delete sp.storage.thornswoodConsumeAnimation;
    if (consumed.anim === 'IdleDrinkPotion' || consumed.anim === 'idleEatingStandingStart' ||
        consumed.anim === 'idleDrinkingStandingStart') { play(consumed.anim, '', true); }
  }
  if (!T.ready || gameIsBusy()) { showBard(''); }
  if (!T.ready) { consumeUntil = 0; dance = null; emoteOn = false; }
  // Something else took the body out of the meal or the drink: no timed exit.
  if (consumeUntil && (sp.hooksStorage.get('tw.emoteActivity') || 0) > consumeActivity) { consumeUntil = 0; }
  if (consumeUntil && Date.now() >= consumeUntil && canPlayAnimation()) {
    consumeUntil = 0;
    const pc = player();
    if (pc) { sp.Debug.sendAnimationEvent(pc, STOP); }
  }
  if (emoteStillOn() && canPlayAnimation()) {
    // The graph's own Speed, the same "moving" the front plugin reads, so a
    // stick or an autorun walks off too, not only the keys below.
    const pc = player();
    if (pc && pc.getAnimationVariableFloat('Speed') > 1) { walkedOff('Speed'); }
  }
  if (nothingYet) { nothingYet = false; sp.Debug.notification('Nothing played yet.'); }
  danceStep();
  drain();
  // Something took the body out of the bard's playing since it started.
  if (bardEvent && (sp.hooksStorage.get('tw.bardStops') || 0) > bardStopsAt) { showBard(''); }
  watchTick();
  talkStep(Date.now());
  if (bardEvent && Date.now() >= bardCheckAt) {
    bardCheckAt = Date.now() + 250;
    const pc = player();
    if (pc && pc.getPositionX && pc.getPositionY && pc.getPositionZ) {
      const point = [pc.getPositionX(), pc.getPositionY(), pc.getPositionZ()];
      if (!bardPosition) bardPosition = point;
      else if (Math.hypot(point[0] - bardPosition[0], point[1] - bardPosition[1], point[2] - bardPosition[2]) > 24) showBard('');
    }
  }
  if (bardDirty) {
    bardDirty = false;
    js('window.thornswoodEmotes&&window.thornswoodEmotes.bard(' + JSON.stringify(!!bardEvent) + ')');
  }
  if (open && gameIsBusy()) { setOpen(false); }
}));

sp.on('browserMessage', guard('browserMessage', (event) => {
  const a = event.arguments;
  if (a && a[0] === 'thornswood-talking') { talkSaid(a[1] === '1'); return; }
  if (!a || a[0] !== 'thornswood-emote') { return; }
  const what = a[1];
  if (typeof what !== 'string') { return; }

  if (what === '__ready') { log('overlay is up'); return; }
  if (what === '__shown') { if (open && T.claimFocus) { T.claimFocus('wheel', true); } return; }
  if (what === '__close') { log('the page asked to close'); setOpen(false); return; }
  if (what === '__back') { setOpen(false); return; }
  if (!open) { return; }

  // The middle stands you up. It does not change which list is showing.
  if (what === '__hub' || what === '__stand') {
    setOpen(false);
    standUp();
    return;
  }

  // A right click on the middle plays the last one again.
  if (what === '__again') {
    if (lastPlayed) { playNamed(lastPlayed); }
    else { nothingYet = true; }   // said in the next update, where natives run
    return;
  }

  if (what.indexOf('__assign ') === 0) {
    const rest = what.slice(9);
    const sp2 = rest.indexOf(' ');
    const n = parseInt(sp2 === -1 ? rest : rest.slice(0, sp2), 10);
    const name = sp2 === -1 ? '' : rest.slice(sp2 + 1);
    const item = emoteByName(name);
    if (!item || !(n >= 1 && n <= SLOT_COUNT)) { return; }
    saveSlot(n, item.name);
    log('assigned', n, item.name);
    return;
  }

  if (what.indexOf('__slot ') === 0) {
    const n = parseInt(what.slice(7), 10);
    if (n >= 1 && n <= SLOT_COUNT) { playSlot(n); }
    return;
  }

  if (what.indexOf('__play ') === 0) {
    playNamed(what.slice(7));
    return;
  }

  // A click from the older page, which sent an index and a name.
  if (what.indexOf('__pick ') === 0) {
    const rest = what.slice(7);
    const sp2 = rest.indexOf(' ');
    const name = sp2 === -1 ? '' : rest.slice(sp2 + 1);
    if (name) { playNamed(name); }
  }
}));

sp.on('buttonEvent', guard('keys', (e) => {
  // A key or a mouse button, and a key's second one (Settings, Keys) read as the first.
  if ((e.device !== 0 && e.device !== 1) || !e.isDown || e.isUp || e.isRepeating || e.isHeld) { return; }
  const code = T.mainKey ? T.mainKey(e.code) : e.code;
  if (!T.ready) { return; }
  // While somebody is typing, every key belongs to the chat box.
  if (T.isTyping && T.isTyping()) { return; }
  if (anotherPanelHasInput()) { return; }
  if (code === CHAT_KEY && !open) { return; }
  if (!open && gameIsBusy()) { return; }

  if (code === OPEN_KEY) {
    // Open here means drawn without the keyboard: see the note over LETTERS.
    if (open) { setOpen(false); return; }
    if (gameIsBusy()) { return; }
    if (inCreationRoom()) {
      log('still in character creation, the wheel stays shut');
      return;
    }
    setOpen(true);
    return;
  }
  // 1 to 8 with the wheel shut belong to the game: they are Skyrim's
  // favourites hotkeys, and playing a slot on them as well equipped the
  // favourite and played the emote on one press. While the wheel is open the
  // page holds the keyboard and hears 1 to 8 itself (it sends __slot), and
  // the game hears none of them.
  if (!open) { return; }
  if (code === CLOSE_KEY) { setOpen(false); return; }
}));

// A way out of an idle that has no natural end. Works whether or not the wheel
// is open, because the usual reason you want it is that you are stuck in one.
// With the wheel open the page sends __stand, so a letter typed into the
// search is not also a stand-up. With the wheel shut this key is the way.
function standUp() {
  emoteOn = false;
  play(STOP);
  /*
   * The same key also takes off a stuck weapon-drawn pin, because the two
   * problems feel identical from the chair: you are locked into something
   * and want out.
   *
   * skymp5-client turns any animation event with "equip" in its name into
   * SkympFakeEquip, and whoever receives that calls
   * TESModPlatform.setWeaponDrawnMode(actor, 1). That value is stored and
   * never expires, and while it is 1 a Frida hook rewrites every sheathe
   * into a draw, so the hands cannot go down again by any means the game
   * offers. Putting clothes on is enough to trigger it.
   *
   * -1 is WEAP_DRAWN_MODE_DEFAULT, which means stop overriding rather than
   * sheathe, so the sheathe below is what actually lowers the hands.
   */
  // drain clears the pin and sheaths inside an update, where natives can run.
}

// The movement keys, whatever they are bound to, by the game's own control names.
sp.on('buttonEvent', guard('walk', (e) => {
  if (!emoteOn || !e.isDown || e.isUp || !MOVE_CONTROLS.has(String(e.userEventName || ''))) { return; }
  if (!T.ready || (T.isTyping && T.isTyping()) || anotherPanelHasInput() || open) { return; }
  walkedOff(e.userEventName);
}));

sp.on('buttonEvent', guard('stopKey', (e) => {
  if ((e.device === 0 || e.device === 1) && e.isDown && !e.isUp && !e.isRepeating && !e.isHeld &&
      (T.mainKey ? T.mainKey(e.code) : e.code) === STOP_KEY && !open) { standUp(); }
}));

log('plugin loaded,', EMOTES.length, 'emotes,', SLOT_COUNT, 'quick slots -',
    'wheel on scan code', OPEN_KEY, '(' + (LETTERS[OPEN_KEY] || '?') + ')',
    'stop on', STOP_KEY);

});
