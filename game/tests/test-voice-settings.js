// test-voice-settings.js
//
// What Settings, Voice chooses reaches the launcher, and the microphones the
// launcher sees reach Settings.
//
// The launcher does the listening and the playing, so how loud the others are,
// the noise filter and a microphone picked in the game go to it in
// voice-settings.txt, and voice-mics.txt is its answer: what it follows, the
// microphone in use, and the ones there are.
//
// WHAT THIS RUNS. The real text of thornswood-voice.js's Voice page block,
// over a pretend pair of files.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'thornswood-voice.js'), 'utf8').split('\r').join('');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const from = src.indexOf('const voiceSet = {'), to = src.indexOf('// ------', from);
const reader = /^function iniNumber\([\s\S]*?^}/m.exec(src);
yes('the Voice page block and the ini reader are in the plugin', from > 0 && to > from && !!reader);

const w = { file: '', writes: 0, mics: '', asked: 0, focus: '', told: 0, talking: 0, now: 5000, update: null };
globalThis.Thornswood = { hasFocus: function (who) { return w.focus === who; }, voiceDevicesChanged: function () { w.told++; } };
const T = globalThis.Thornswood;
const api = new Function('sp', 'guard', 'w', 'Date',
  "const SETTINGS_FILE = 'voice-settings.txt', MICS_FILE = 'voice-mics.txt';\nlet ready = true, voiceLocked = false;\n" +
  'function writeChannel(name, text) { if (name === SETTINGS_FILE) { w.file = text; w.writes++; } }\n' +
  'function refreshChannel(name) { if (name === MICS_FILE) { w.asked++; } }\nfunction channelRaw() { return w.mics; }\n' +
  'function sendTalking() { w.talking++; }\n' + reader[0] + '\n' + src.slice(from, to) +
  '\nreturn { write: writeVoiceSettings, changed: voiceSettingsChanged, set: voiceSet, locked: function () { return voiceLocked; } };')(
  { on: function (ev, f) { w.update = f; } }, function (n, f) { return f; }, w, { now: function () { return w.now; } });

api.write();
yes('a fresh install: today\'s loudness, the filter on, and no microphone named', w.file === 'volume=80\nnoise=1\n');
api.changed('VoiceVolume = 35\nVoiceNoise = 0\n');
yes('a change on Settings is written', w.file === 'volume=35\nnoise=0\n' && w.writes === 2);
api.changed('VoiceVolume = 35\nVoiceNoise = 0\nFov = 90\n');
yes('a change that is not the voice\'s writes nothing', w.writes === 2);
api.changed('VoiceVolume = 500\nVoiceNoise = 7\n');
yes('a number out of its range is the default', w.file === 'volume=80\nnoise=1\n');

T.pickMicrophone('Headset (USB) ');
const first = w.file;
yes('a picked microphone goes by its exact name, with the number of the pick last',
    first === 'volume=80\nnoise=1\nmicrophone=Headset (USB) \npick=5000\n');
w.now = 9000;
T.pickMicrophone('Headset (USB) ');
yes('picking the same one again is a new number, so the launcher takes it after a pick of its own',
    w.file !== first && /\npick=9000\n$/.test(w.file));
api.changed('VoiceVolume = 50\n');
yes('and a later change of loudness is not a new pick', /^volume=50\n/.test(w.file) && /\npick=9000\n$/.test(w.file));
T.pickMicrophone('');
yes('Windows\' own is an empty name', /\nmicrophone=\npick=/.test(w.file));

api.changed('VoicePush = 0\n');
yes('push to talk off opens the microphone', api.locked() === true && w.talking === 1);
api.changed('');
yes('and on again shuts it', api.locked() === false && w.talking === 2);

w.mics = 'takes=volume,noise,microphone\r\nmicrophone=Desk mic\r\nDesk mic\r\nHeadset (USB) \r\n';
w.update();
yes('nobody looking at Settings: the launcher\'s list is not read', w.asked === 0 && w.told === 0);
w.focus = 'menu'; w.now += 2000; w.update();
yes('with the menu up it is, and Settings is told', w.asked === 1 && w.told === 1 &&
    T.voiceDevices().takes.join() === 'volume,noise,microphone' && T.voiceDevices().microphone === 'Desk mic' &&
    JSON.stringify(T.voiceDevices().names) === '["Desk mic","Headset (USB) "]');
w.now += 200; w.update();
yes('it is asked for once a second, and an unchanged list draws nothing again', w.asked === 1 && w.told === 1);
w.mics = 'takes=volume,microphone\nmicrophone=Old mic\nOld mic\n'; w.now += 2000; w.update();
yes('a microphone whose filter cannot be turned off takes that row away', w.told === 2 && T.voiceDevices().takes.indexOf('noise') < 0);
const page = fs.readFileSync(path.join(__dirname, '..', 'ui', 'thornswood-settings.js'), 'utf8');
yes('Settings draws each of the three only when its own word is there',
    ['volume', 'noise', 'microphone'].every(function (n) { return page.indexOf("follows('" + n + "')") >= 0; }));
delete globalThis.Thornswood;
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
