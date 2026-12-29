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

// ---------------------------------------------------------------------------
// Thornswood proximity voice, game side.
//
// The launcher holds the voice: the microphone, the connections and the
// sound. The game's page (game/ui/thornswood-voice.js) draws what you see of
// it, and this plugin carries what only the game has across to the launcher:
//
//   who you are      the front's pick, or Data/Platform/Plugins/skymp5-client-settings.txt
//   push to talk     a real game key, read from Thornswood.ini, written to a file
//   the voice mode   the same file, on the mode key
//   the mute list    from the page, written to its own file
//
// and brings the launcher's state back to the page, from the file it writes.
//
// Push to talk being a game key rather than a browser key is the whole point.
// The game's browser does not hold the keyboard while you play, and the
// launcher is not the window anybody is looking at.
// ---------------------------------------------------------------------------

const sp = skyrimPlatform;

const SETTINGS  = 'Data/Platform/Plugins/skymp5-client-settings.txt';
const INI       = 'Data/SKSE/Plugins/Thornswood.ini';
const LOG_FILE  = 'Data/Platform/thornswood-voice.log';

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

/*
  The conversation with the launcher, through the file system.

  The page asking the launcher over loopback was a fetch from a file:// origin
  into 127.0.0.1, which the browser is free to refuse, and when it refused it
  did so silently: the microphone indicator sat on LISTENING ONLY all session
  while voice itself was working. A file has no origin to argue about, and
  reading and writing files is this plugin's strong suit rather than the
  page's. The loopback route is not used at all since #7002: everything goes
  through these three files.

  voice-status.txt   written by the launcher   "<mic> <peers> <talking> <mode> <silent>"
  voice-ptt.txt      written by us             "<on> <mode>"
  voice-muted.txt    written by us             "<profileId> <profileId> ...", ended by
                                               a new line, also when it is empty
*/
const STATUS_FILE = 'voice-status.txt';
const PTT_FILE    = 'voice-ptt.txt';
const MUTED_FILE  = 'voice-muted.txt';
const SETTINGS_FILE = 'voice-settings.txt';
const MICS_FILE   = 'voice-mics.txt';

/*
  Where those files are. Data/Platform inside the game folder first,
  then ../Profile.

  ../Profile was the only place, and it is right when the game folder is
  Root\Game and nowhere else. On a collection install the game is the Steam
  copy, ../Profile from there does not exist, and this plugin never found the
  port or the status: the page ran its own voice, asked the browser for a
  microphone NirnLab's Chromium cannot grant, and sat on LISTENING ONLY while
  the launcher was connected with the microphone open. Push to talk went into
  a file nothing read. Data/Platform is the one folder both ends can find, and
  the launcher writes its two files there as well from 1.1.33.
*/
const CHANNEL_DIRS = ['Data/Platform/', '../Profile/'];

function writeChannel(name, text) {
  let wrote = false;
  for (const d of CHANNEL_DIRS) {
    try { if (fsm) { fsm.writeFileSync(d + name, text); wrote = true; } } catch (e) { }
  }
  return wrote;
}

/*
  The launcher's status file, read off the game's thread.

  Every sp.on('update') handler runs on the game's thread between frames, and
  the status handler further down used to read with readFileSync there,
  every 400 ms, up to two files (the port file went with #7002). Small, but
  a synchronous open waits on whatever else has the disk, antivirus included,
  and the frame waits with it. To Do List entry 270: "Get the disk off the
  render thread".

  So the handlers take the last thing a background read brought back, and
  start the next one. sp.readFileInBackground hands the path to the fork's
  SkyrimPlatform, which reads it on a worker thread and answers on a later
  tick (FileReadApi, BackgroundFileReads.h), with the text, or with nothing
  and why when the file is not there. The front plugin reads its own
  repeating files the same way (backgroundReader, #4765).

  Not fs.readFile, which this used before (#8364): that answers through
  Node's loop, which SkyrimPlatform runs only at the start of an update, and
  this did not take it on trust, so after five seconds with no answer it went
  back to readFileSync for the rest of the session. The engine's reader is
  answered by the engine itself, so there is nothing to give up on and no
  second way to read.

  One read of a file is out at a time. The engine has one worker and reads in
  the order asked, so a read that has not come back has the worker, and
  asking again would only queue another behind it. The handler asks on its
  next turn once the last one is in.
*/
const channelCache = {};    // file name -> { text, out }

/* The first folder's text that is not empty, or '' when none has any. */
function readChannelInBackground(name, done) {
  let i = 0;
  const next = function () {
    if (i >= CHANNEL_DIRS.length) { done(''); return; }
    sp.readFileInBackground(CHANNEL_DIRS[i++] + name, function (raw) {
      const text = typeof raw === 'string' ? raw : '';
      if (text.trim()) { done(text); } else { next(); }
    });
  };
  next();
}

/* Start the next read of a channel file, unless one is still out. */
function refreshChannel(name) {
  const c = channelCache[name] || (channelCache[name] = { text: '', out: false });
  if (c.out) { return; }
  if (typeof sp.readFileInBackground !== 'function') {
    // An engine older than the plugin, which a release never pairs: the
    // engine and this file go out together. Said once, and nothing is read.
    once('no-reader', 'this engine has no sp.readFileInBackground, so the ' +
         'launcher\'s status file is not read');
    return;
  }
  c.out = true;
  // A throw here is the call itself refused (a path the engine will not
  // take), which the handler's guard logs; it leaves nothing out.
  try {
    readChannelInBackground(name, function (text) {
      c.text = text;
      c.out = false;
    });
  } catch (e) { c.out = false; throw e; }
}

/* The last thing read from a channel file, empty until a read has come back,
   and the same with the spaces at its ends, which a microphone's name may have. */
function channelRaw(name) {
  const c = channelCache[name];
  return c ? c.text : '';
}
function channelText(name) { return channelRaw(name).trim(); }

let fsm = null;
try { fsm = require('fs'); fsm.writeFileSync(LOG_FILE, ''); } catch (e) { fsm = null; }

function log() {
  const line = '[voice] ' + Array.prototype.slice.call(arguments).join(' ');
  // Written once (#10741): in the console's own log only when this file can't be written.
  if (fsm) { try { fsm.appendFileSync(LOG_FILE, line + '\n'); return; } catch (e) { fsm = null; } }
  try { sp.printConsole(line); } catch (e) { }
}

function guard(name, fn) {
  return function () {
    try { return fn.apply(null, arguments); }
    catch (e) { log(name, 'threw:', e && e.stack ? e.stack : e); return undefined; }
  };
}

// ------------------------------------------------------------- who and where --
let profileId = 0;

try {
  const raw = fsm ? fsm.readFileSync(SETTINGS, 'utf8') : '';
  const text = raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw;
  const doc = JSON.parse(text);
  profileId = Number(doc && doc.gameData && doc.gameData.profileId) || 0;
} catch (e) {
  log('could not read the client settings:', e);
}

// --------------------------------------------------------- the Voice page ----
/*
  WHAT SETTINGS, VOICE CHOOSES. Push to talk off (VoicePush = 0) opens the
  microphone when the game starts, and the lock key shuts and opens it.
  VoiceStarts is how far a voice carries at the start: 0 whisper, 1 local,
  2 yell. Both are this plugin's.

  How loud the others are and the noise filter are the launcher's voice, which
  plays and listens. They go to it in voice-settings.txt, one name=value to a
  line, at the start and on every change. A microphone picked in the game goes
  the same way, and only then: the launcher keeps which one it is, with the
  picker on its own Settings, so the game never says one it was not asked for.
  pick= is a number that is new with every pick. The launcher takes the
  microphone when it changes: a pick there in between would otherwise leave
  this file saying the same thing before and after picking the first one again.

  voice-mics.txt is its answer: takes=, the settings it follows; microphone=,
  the one in use, empty for Windows' own; then one name to a line. Settings
  draws a row only for what is on the takes line.
*/
const voiceSet = { push: true, starts: 1, volume: 80, noise: 1 };
let pickedMicrophone = null;    // the name picked in the game, or null for none
let pickedAt = 0;               // when, so picking the same one again reads as a new pick
function readVoiceSettings(text) {
  const get = function (name, low, high, def) { const v = iniNumber(text, name, def); return v >= low && v <= high ? v : def; };
  voiceSet.push = get('VoicePush', 0, 1, 1) === 1;
  voiceSet.starts = get('VoiceStarts', 0, 2, 1);
  voiceSet.volume = get('VoiceVolume', 0, 100, 80);
  voiceSet.noise = get('VoiceNoise', 0, 1, 1);
}
function writeVoiceSettings() {
  writeChannel(SETTINGS_FILE, 'volume=' + voiceSet.volume + '\nnoise=' + voiceSet.noise + '\n' +
    (pickedMicrophone === null ? '' : 'microphone=' + pickedMicrophone + '\npick=' + pickedAt + '\n'));
}
function voiceSettingsChanged(text) {
  const was = JSON.stringify(voiceSet), pushed = voiceSet.push;
  readVoiceSettings(text);
  if (JSON.stringify(voiceSet) === was) { return; }
  writeVoiceSettings();
  if (voiceSet.push !== pushed) { voiceLocked = !voiceSet.push; if (ready) { sendTalking(); } }
}

let micsSeen = '', micsAskedAt = 0;
let mics = { takes: [], microphone: '', names: [] };
function readMics(text) {
  const out = { takes: [], microphone: '', names: [] };
  text.split('\n').forEach(function (raw) {
    const line = raw.replace(/\r$/, '');
    if (line.indexOf('takes=') === 0) { out.takes = line.slice(6).split(',').map(function (t) { return t.trim(); }).filter(Boolean); return; }
    if (line.indexOf('microphone=') === 0) { out.microphone = line.slice(11); return; }
    if (line) { out.names.push(line); }
  });
  return out;
}
(function () {
  const T = (globalThis.Thornswood = globalThis.Thornswood || {});
  T.voiceDevices = function () { return mics; };
  T.pickMicrophone = function (name) { pickedMicrophone = String(name || ''); pickedAt = Date.now(); writeVoiceSettings(); };
})();
// Read while the menu or Settings has the keyboard, which is when somebody can be looking at it.
sp.on('update', guard('microphones', () => {
  const T = globalThis.Thornswood, now = Date.now();
  if (!ready || !T.hasFocus || !(T.hasFocus('menu') || T.hasFocus('settings'))) { return; }
  if (now - micsAskedAt >= 1000) { micsAskedAt = now; refreshChannel(MICS_FILE); }
  const text = channelRaw(MICS_FILE);
  if (text === micsSeen) { return; }
  micsSeen = text;
  mics = readMics(text);
  if (T.voiceDevicesChanged) { T.voiceDevicesChanged(); }
}));

// ------------------------------------------------------------------- keys ----
// A scan code, the same numbering the Settings panel in the game writes
// (#3126). 47 is V, but the number is whatever it was rebound to.
//
// Push to talk and nothing else. There used to be a mute key as well, which
// was a control for shutting a microphone that is already shut: push to talk
// means the mic is closed unless V is held, so mute could only ever repeat
// what not pressing V already does.
let PTT_KEY = 47;

/* Steps whisper -> local -> yell -> whisper. B, which the emote wheel used to
 * sit on before it moved to G. */
let MODE_KEY = 48;

/* Locks the microphone open until it is pressed again, so a bard can sing,
 * or somebody can talk for a while, without holding V. O. Patrick, 27
 * September: "I want a key you can press that will lock voice so like when a
 * bard sings they don't have to hold the key down or put something heavy on
 * their keyboard". */
let LOCK_KEY = 24;

try {
  const ini = fsm ? fsm.readFileSync(INI, 'utf8') : '';
  const grab = function (key, fallback) { return iniNumber(ini, key, fallback); };
  PTT_KEY = grab('PushToTalk', PTT_KEY);
  MODE_KEY = grab('VoiceModeKey', MODE_KEY);
  LOCK_KEY = grab('VoiceLockKey', LOCK_KEY);
  readVoiceSettings(ini);
} catch (e) {
  log('could not read Thornswood.ini, using the default keys');
}

/*
 * A key moved on the Settings panel in the game (#3126): the front writes
 * Thornswood.ini and hands every plugin that reads it the new text, so the
 * three voice keys are the file's from the next press. The defaults are the
 * ones above.
 */
(function () {
  const T = (globalThis.Thornswood = globalThis.Thornswood || {});
  (T.settingsListeners = T.settingsListeners || []).push(function (text) {
    const grab = function (key, fallback) { return iniNumber(text, key, fallback); };
    PTT_KEY = grab('PushToTalk', 47);
    MODE_KEY = grab('VoiceModeKey', 48);
    LOCK_KEY = grab('VoiceLockKey', 24);
    voiceSettingsChanged(text);
    log('keys read again: ptt', PTT_KEY, 'mode key', MODE_KEY, 'lock key', LOCK_KEY);
  });
})();

log('profile', profileId, 'ptt', PTT_KEY, 'mode key', MODE_KEY, 'lock key', LOCK_KEY);

// ------------------------------------------------------------ the page -------
function js(src) {
  var T = globalThis.Thornswood;
  if (T && T.js) return T.js(src);
  try { sp.browser.executeJavaScript(src); return true; }
  catch (e) { log('executeJavaScript failed:', e); return false; }
}

/*
 * Who this game is now. The settings file holds the character played last,
 * which the launcher writes before the game starts, and the character is
 * picked after that, at the game's own menu, and can be picked again at the
 * choice in the game (#3128). The front knows which, and says so through
 * Thornswood.profile; the file is only for a front that does not.
 */
function currentProfile() {
  const T = globalThis.Thornswood;
  let id = 0;
  try { id = (T && typeof T.profile === 'function') ? Number(T.profile()) || 0 : 0; } catch (e) { id = 0; }
  return id || profileId;
}
let configuredAs = 0;    // the profile the page was last told
let ready = false;       // whether the front has loaded the page

/*
  The page is told who this is, and handed the launcher's latest state again.

  Told when the front says the page is loaded, and again when the page says
  it is here (thornswood-voice-ready), whichever comes second: the page
  fetches its own script, so it can arrive after the front is ready, and the
  front can be ready after the page has run. A call into a page that is not
  there yet does nothing, so the later of the two is the one that lands.
  This used to be said twelve times, 1200 ms apart, in the hope that one of
  them landed after the page did.

  The status line is pushed only when it changes, so one pushed before the
  page was there would otherwise stay unseen until the launcher's state
  next changed, which can be never in a quiet session.
*/
function configure() {
  configuredAs = currentProfile();
  lastStatusSeen = '';
  return js('try{window.thornswoodVoice&&window.thornswoodVoice.configure(' +
            JSON.stringify({ profileId: configuredAs }) + ');}catch(e){}');
}

sp.on('update', guard('tick', () => {
  if (!ready) {
    // thornswood-front.js loads the page and pulls thornswood-voice.js into
    // it. All this waits for is that being done.
    const T = globalThis.Thornswood;
    if (!T || !T.ready) return;
    ready = true;
    configure();
    writeVoiceSettings();
    if (voiceLocked) { sendTalking(); }
    log('configured');
    return;
  }

  // Another character picked at the choice in the game (#3128): the page is
  // told who it is now. The chat's socket, which the marks ride on, joins
  // again as that character by itself.
  if (currentProfile() !== configuredAs) {
    const was = configuredAs;
    configure();
    log('now profile', configuredAs, '(was', was + ')');
  }
}));

// There is no keyDown and no keyUp.
//
// SkyrimPlatform has one keyboard event, 'buttonEvent', carrying isDown and
// isUp on the same object. The two names this file used to listen for were
// never emitted by anything, so every registration succeeded and no key ever
// arrived: push to talk was dead from the first build, silently, which is the
// worst way for a thing to be broken. Check Data/Platform/Modules/skyrimPlatform.ts
// before adding another one; it declares every event there is.
/*
 * Said once each, the first time it happens.
 *
 * Push to talk and the mode key both did nothing, and from the outside that has
 * three possible causes that look identical: the key never reached this file,
 * it reached it and was turned away by a guard, or it got through and the page
 * did not act on it. Nothing in the log could tell them apart. Now it can.
 */
/*
  Handing push to talk to the launcher.

  The audio is the launcher's: the game's browser has no permission prompt,
  an autoplay policy nobody in a game can satisfy, and a focus flag that takes
  the keyboard away when raised. What the launcher does not have is a
  keyboard, because it is not the window anybody is looking at. So the game
  keeps the key, and this carries it across in voice-ptt.txt.
*/
/*
  Our half: written the instant a key moves rather than on the next poll, so
  the only delay push to talk picks up is the launcher noticing, which it does
  as soon as Windows says the file changed (it looked every 100ms until #977).
*/
const MODE_ORDER = ['whisper', 'local', 'yell'];
let myMode = MODE_ORDER[voiceSet.starts];
let pttHeld = false;
// The lock. Talking is the key held OR the lock on, so letting go of V while
// it is locked leaves the microphone open, and the lock key is what shuts it.
let voiceLocked = !voiceSet.push;
// Compared with true: the engine's storage answers a key nobody has set with a
// function (the fork's storageProxy.js), and the client sets this one only when
// somebody starts to watch.
function observing() { return !!sp.storage && sp.storage.thornswoodObservationActive === true; }
function talkingNow() { return !observing() && (pttHeld || voiceLocked); }
/*
  Staff watching somebody (thornswood-front.js, the watch strip) only look:
  their microphone shuts when it starts, and is as Settings has it when it ends,
  so nothing locked open before comes back on by itself. Answers whether they watch.
*/
let watching = false;
function watch() {
  const on = observing();
  if (on !== watching) {
    watching = on;
    pttHeld = false;
    voiceLocked = !on && !voiceSet.push;
    if (ready) { sendTalking(); }
  }
  return on;
}
let lastPttWritten = '';

function writePtt(on) {
  const line = (on ? '1' : '0') + ' ' + myMode;
  if (line === lastPttWritten) { return; }
  lastPttWritten = line;
  writeChannel(PTT_FILE, line);
}

/*
  Their half. Pushed straight into the page, which is the same route the push
  to talk key already takes and the only one that has ever arrived.
*/
let lastStatusSeen = '';
let statusCheckedAt = 0;

function readStatusFile() {
  return channelText(STATUS_FILE);
}

sp.on('update', guard('status', () => {
  watch();
  const now = Date.now();
  // The file is asked for every 400 ms, as before. What came back is looked
  // at every frame, which is one string compared with another, so a new line
  // reaches the page as soon as it is in rather than a poll later.
  if (now - statusCheckedAt >= 400) {
    statusCheckedAt = now;
    refreshChannel(STATUS_FILE);
  }

  const line = readStatusFile();
  if (!line || line === lastStatusSeen) { return; }
  lastStatusSeen = line;

  const bits = line.split(' ');
  const mic     = bits[0] === '1';
  const peers   = Number(bits[1]) || 0;
  const talking = bits[2] === '1';
  const mode    = bits[3] || 'local';
  // Held, and nothing but digital silence coming in (#6470). A launcher
  // older than that writes four words, which reads as not silent.
  const silent  = bits[4] === '1';

  js('try{window.thornswoodVoice&&window.thornswoodVoice.setLauncherStatus(' +
     (mic ? 'true' : 'false') + ',' + peers + ',' +
     (talking ? 'true' : 'false') + ',"' + mode + '",' +
     (silent ? 'true' : 'false') + ');}' +
     'catch(e){window.skyrimPlatform.sendMessage("thornswood-voice",' +
     '"launcher status threw | "+e);}');

  once('status-first', 'the launcher is reporting its own state, the indicator ' +
       'is drawing from that now');
}));

const said = {};
function once(what, line) {
  if (said[what]) { return; }
  said[what] = true;
  log(line);
}

sp.on('buttonEvent', guard('keys', (e) => {
  if (watch()) { return; }
  // A key's second one (Settings, Keys) is read as the first.
  const front = globalThis.Thornswood;
  const code = front && front.mainKey ? front.mainKey(e.code) : e.code;
  if (code === PTT_KEY || code === MODE_KEY) {
    once('arrived-' + code,
         'key ' + code + ' reached the plugin' +
         (code === PTT_KEY ? ' (push to talk)' : ' (voice mode)'));
  }

  if (!ready) {
    if (code === PTT_KEY || code === MODE_KEY) {
      once('early-' + code, 'key ' + code + ' arrived before voice was ready');
    }
    return;
  }

  // While the chat box holds the keyboard the browser has focus and the game
  // is sent no key downs, so a press never reaches this handler. It is sent
  // the key up of a key it holds (issue 898, HeldKeyRelease in the fork's
  // DInputHook), so talk held when the box opened stops when it is let go:
  // a key up always goes through. This guards the other order: the box was
  // opened and the flag is still up on the tick a press arrives.
  const T = globalThis.Thornswood;
  if (T && T.isTyping && T.isTyping() && !e.isUp) {
    if (code === PTT_KEY || code === MODE_KEY) {
      once('typing-' + code, 'key ' + code + ' ignored, the chat box has the keyboard');
    }
    return;
  }

  // A game menu that takes keys is open (#4799): the name box in the race
  // menu, the console, the inventory, the map. The game is sent its key downs
  // there, so they reach this handler too, and an O in a name locked the
  // microphone open and a B stepped the voice mode. The lock and the mode are
  // for the world, so they stand down in a menu. Push to talk does not: V
  // held over the map is somebody talking. The front names the menu
  // (Thornswood.keyboardMenu), so it is the same list its own keys go by.
  if ((code === LOCK_KEY || code === MODE_KEY) && e.isDown && !e.isUp) {
    let menu = '';
    try { menu = (T && typeof T.keyboardMenu === 'function') ? String(T.keyboardMenu() || '') : ''; } catch (err) { menu = ''; }
    if (menu) {
      once('menu-' + code, 'key ' + code + ' ignored while ' + menu + ' is open');
      return;
    }
  }

  // Whisper, local, yell. On the way down only: a key that cycled on press and
  // again on release would land back where it started.
  if (code === MODE_KEY) {
    if (e.isDown && !e.isUp) {
      // Written first. The page telling the launcher was the part that never
      // arrived, which is why every mode change since the audio moved has gone
      // nowhere and everybody stayed on local.
      const at = MODE_ORDER.indexOf(myMode);
      myMode = MODE_ORDER[(at + 1) % MODE_ORDER.length];
      lastPttWritten = '';
      writePtt(talkingNow());

      const ok = js('try{window.thornswoodVoice&&window.thornswoodVoice.setMode("' + myMode + '");}' +
                    'catch(e){window.skyrimPlatform.sendMessage("thornswood-voice",' +
                    '"mode key threw | "+e);}');
      log('voice mode is now ' + myMode + (ok ? '' : ', but telling the page failed'));
    }
    return;
  }

  // The lock, on the way down only, for the same reason as the mode key. Said
  // in the corner of the screen both ways, because a microphone left open by
  // mistake is everybody nearby hearing the room.
  if (code === LOCK_KEY) {
    if (e.isDown && !e.isUp) {
      voiceLocked = !voiceLocked;
      sendTalking();
      try {
        sp.Debug.notification(voiceLocked ? 'Microphone locked open. Press ' + letterOf(LOCK_KEY) +
                                            ' again to close it.'
                                          : 'Microphone closed.');
      } catch (err) { }
      log('voice lock ' + (voiceLocked ? 'on' : 'off'));
    }
    return;
  }

  if (code !== PTT_KEY) { return; }

  if (e.isDown && !e.isUp) {
    pttHeld = true;
    const ok = sendTalking();
    once('talk-sent', 'push to talk sent to the page' + (ok ? '' : ', but the send failed'));
  } else if (e.isUp) {
    pttHeld = false;
    sendTalking();
  }
}));

// A scan code's letter, for the notice, so a rebound lock names its own key.
function letterOf(code) {
  const rows = [[16, 'QWERTYUIOP'], [30, 'ASDFGHJKL'], [44, 'ZXCVBNM']];
  for (let i = 0; i < rows.length; i++) {
    const at = code - rows[i][0];
    if (at >= 0 && at < rows[i][1].length) { return rows[i][1][at]; }
  }
  return 'the lock key';
}

// Push to talk and the lock both end here: the launcher's file first, then
// the page's microphone icon.
function sendTalking() {
  const on = talkingNow();
  writePtt(on);
  return js('try{window.thornswoodVoice&&window.thornswoodVoice.setTalking(' + on + ');}' +
            'catch(e){window.skyrimPlatform.sendMessage("thornswood-voice",' +
            '"talk ' + (on ? 'on' : 'off') + ' threw | "+e);}');
}

/*
  Who this person has muted, on its way to the launcher.

  The page in the game gets the list from the server and used to be the only
  thing that knew it, but the audio plays in the launcher's page, so a muted
  person was still heard. The page sends the ids here and this writes them
  where the launcher's file channel reads push to talk. Only digits and single
  spaces go into the file, and it is written when the list changes. The first
  list of a session is always written, so one left behind by another character
  is replaced by this one's, even when this one is empty.
*/
let lastMutedWritten = null;

function writeMuted(raw) {
  const line = (String(raw == null ? '' : raw).match(/\d+/g) || []).join(' ');
  if (line === lastMutedWritten) { return; }
  lastMutedWritten = line;
  const n = line ? line.split(' ').length : 0;
  log('mute list for the launcher: ' + n + (n === 1 ? ' person' : ' people') +
      (writeChannel(MUTED_FILE, line + '\n') ? '' : ', but the file could not be written'));
}

sp.on('browserMessage', guard('browserMessage', (event) => {
  const a = event.arguments;
  if (a && a[0] === 'thornswood-voice-muted') { writeMuted(a[1]); return; }
  // The page is here (see configure). Before the front is ready, the
  // configure that readiness makes is the one that reaches it.
  if (a && a[0] === 'thornswood-voice-ready') { if (ready) { configure(); } return; }
  if (!a || a[0] !== 'thornswood-voice') return;
  log(String(a[1]));
}));

log('loaded. browser:', typeof sp.browser);

});
