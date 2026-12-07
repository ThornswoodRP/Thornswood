// test-7844-voice-words.js
//
//     node tests\test-7844-voice-words.js
//
// Your own voice as words, made by the launcher on your own PC (#7844), for
// the captions over your head (#4605). The launcher holds the microphone
// (VoiceSession.cs), so it is the one that can turn what you say into words.
// The decisions of 18 Oct: the audio never leaves your PC, and your voice as
// words is off until you turn it on. The voice service says which it is on
// the launcher's connection, { t: 'captions', share, see, on } (#7843), and
// takes the words as { t: 'caption', text } while the talk key is down or
// for two seconds after it comes up (voice-server.js, CAPTION_TAIL_MS).
//
// This runs the REAL voice session (tests\voice-launcher.js) on the real
// clock, with its microphone (the driver's tone) and its words thread
// (VoiceWords.cs) as they are, on a socket this answers for the service.
// Only whisper itself is the driver's (tests\voice-launcher\Ear.cs): it says
// what this sets and tells this every phrase it was handed. Done when, from
// the issue:
//   - with sharing on, a phrase said while the talk key is held becomes one
//     { t: 'caption', text } on the voice connection;
//   - with sharing off, nothing is made into words or sent;
//   - no audio and no caption text reaches launcher.log or any file.
// And: words that come later than two seconds after the key went up are
// not sent, an ear that cannot start says why and sends nothing, and the
// files that make the words write nothing but the model.
//
// Needs the .NET 10 SDK (DOTNET names one). Read only, but for the voice
// driver's build and its log in the temp folder.
'use strict';
const fs = require('fs');
const path = require('path');
const VL = require('./voice-launcher');

const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (more ? '  (' + more + ')' : '')); }
}
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ------------------------------------------------------------- the source
//
// What makes the words writes nothing but the model: no file, no stream, no
// log line with the words in it.
const words = read('launcher/app/VoiceWords.cs');
const native = read('launcher/app/VoiceWhisperNative.cs');
const ear = read('launcher/app/VoiceWhisper.cs');
const session = read('launcher/app/VoiceSession.cs');
const code = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
yes('VoiceWords.cs and VoiceWhisperNative.cs write no file and open no stream',
  !/\b(File|Directory|StreamWriter|FileStream|LauncherLog|Swallow)\s*\./.test(code(words) + code(native)) &&
  !/new\s+(FileStream|StreamWriter)\b/.test(code(words) + code(native)));
yes('VoiceWhisper.cs writes one file, the model, through its .new, and nothing else',
  (code(ear).match(/new FileStream\(/g) || []).length === 1 && /new FileStream\(next, FileMode\.Create/.test(ear) &&
  !/File\.(Write|Append)|StreamWriter|LauncherLog|Swallow\./.test(code(ear)));
yes('the model is kept only when its sha256 is the one the launcher was built for',
  /if \(!Held\(next\)\)/.test(ear) && /SHA256\.HashData/.test(ear) && /ModelSha256 = "[0-9a-f]{64}"/.test(ear));
yes('the session sends the words in a caption and says them nowhere else',
  /void Heard\(VoiceWords from, string text\)\s*\{\s*if \(from != words \|\| !WordsWanted\(\)\) return;\s*Send\(delegate \(Utf8JsonWriter w\) \{ w\.WriteString\("t", "caption"\); w\.WriteString\("text", text\); \}\);\s*\}/.test(session));
yes('the session makes words only for share and on together', /if \(t == "captions"\) \{ Captions\(Truthy\(m, "share"\) && Truthy\(m, "on"\)\); return; \}/.test(session));
yes('Voice.cs hands the session the whisper ear', /new VoiceSession\(OnSessionEvent, config, new VoiceSession\.World \{ Ear = WhisperEar\.Make \}\)/.test(read('launcher/app/Voice.cs')));

// --------------------------------------------------------------- the run
const TEXT = 'the words of one phrase said with the key held';

async function run() {
  const l = await VL.start({ clock: 'real', wire: 'fake', ear: 'fake', name: 'speaker' });
  let n = 0;
  l.listeners.push((e) => {
    if (e.ev === 'dial' && !n) {
      n = e.n;
      l.send({ do: 'admit', n: e.n }).then(() => l.send({ do: 'say', n: e.n, msg: { t: 'welcome', peer: 1, profileId: 7 } }));
    } else if (e.ev === 'host' && e.kind === 'token' && e.text === 'need') {
      l.send({ do: 'token', token: 'fresh' });
    }
  });
  const say = (msg) => l.send({ do: 'say', n: n, msg: msg });
  const captions = () => l.sent(n).filter((m) => m && m.t === 'caption');
  const heard = () => l.events.filter((e) => e.ev === 'ear-heard');
  const count = (ev) => l.events.filter((e) => e.ev === ev).length;
  async function hold(ms) {
    await l.send({ do: 'ptt', on: true });
    await wait(ms);
    await l.send({ do: 'ptt', on: false });
  }
  try {
    await l.send({ do: 'configure', profileId: 7, name: 'Aela', token: 'first', base: 'https://room.invalid/voice' });
    await l.until(() => n && l.sent(n).some((m) => m && m.t === 'join'), 15000, 'join');
    await l.until(() => l.sent(n).some((m) => m && m.t === 'talk'), 15000, 'welcome');
    await l.send({ do: 'ear', text: TEXT });

    // Off until the service says this person shares it.
    await hold(800);
    await wait(600);
    yes('with nothing said about sharing, no ear is made and nothing is heard', count('ear-ready') === 0 && heard().length === 0);
    yes('  and no caption goes out', captions().length === 0);

    await say({ t: 'captions', share: false, see: true, on: true });
    await hold(800);
    await wait(600);
    yes('sharing off: no ear is made and nothing is heard', count('ear-ready') === 0 && heard().length === 0);
    await say({ t: 'captions', share: true, see: true, on: false });
    await hold(800);
    await wait(600);
    yes('sharing on but captions off on the server: no ear and nothing heard', count('ear-ready') === 0 && heard().length === 0);
    yes('  and still no caption', captions().length === 0);

    // On: one phrase, one caption.
    await say({ t: 'captions', share: true, see: true, on: true });
    await l.until(() => count('ear-ready') === 1, 10000, 'the ear getting ready');
    yes('sharing on: the session says words are made on this PC', l.says(/your voice as words is on: it is made into words on this PC/));
    await l.until(() => l.says(/your voice as words is ready/), 10000, 'ready line');
    await hold(1200);
    await l.until(() => captions().length >= 1, 10000, 'a caption');
    await wait(800);
    const c = captions();
    yes('a phrase said with the key held became one caption', c.length === 1, JSON.stringify(c));
    yes('  carrying the words the ear made', c.length > 0 && c[0].text === TEXT && Object.keys(c[0]).sort().join(',') === 't,text');
    const h = heard();
    yes('  from one phrase the ear was handed once', h.length === 1);
    // 1.2 s held at 16 kHz, give or take the driver's 20 ms frames and the
    // command's own time.
    yes('  and the phrase is what was said while the key was held, at 16 kHz (' + (h[0] ? h[0].samples : 0) + ' samples)',
      h.length === 1 && h[0].samples >= 0.9 * 16000 && h[0].samples <= 2.2 * 16000);
    yes('  with the microphone\'s sound in it, not silence', h.length === 1 && h[0].rms > 0.1);

    // Words later than two seconds after the key came up do not go.
    await l.send({ do: 'ear', text: 'words that came too late', delay: 2600 });
    await hold(900);
    await l.until(() => heard().length === 2, 10000, 'the late phrase');
    await wait(3500);
    yes('words made more than two seconds after the key came up are not sent', captions().length === 1 &&
      !captions().some((m) => m.text === 'words that came too late'));
    await l.send({ do: 'ear', text: 'words in good time', delay: 700 });
    await hold(900);
    await l.until(() => captions().length === 2, 10000, 'the second caption');
    yes('words made within the two seconds are sent', captions()[1].text === 'words in good time');

    // Off again: the ear goes, and nothing more is heard.
    await say({ t: 'captions', share: false, see: true, on: true });
    await l.until(() => count('ear-closed') === 1, 10000, 'the ear closing');
    const before = heard().length;
    await hold(900);
    await wait(800);
    yes('sharing turned off: the ear is let go and nothing more is heard', heard().length === before);
    yes('  and no caption', captions().length === 2);
    yes('  and the session says so', l.says(/your voice as words is off/));

    // An ear that cannot start says why, once, and sends nothing.
    await l.send({ do: 'ear', text: 'never', fail: 'the stand-in model is not here' });
    await say({ t: 'captions', share: true, see: true, on: true });
    await l.until(() => l.says(/your voice as words could not start/), 10000, 'the failure line');
    // The line gives Failure's words for it; the exception itself, with its
    // own message, goes to launcher.log as every caught failure does.
    yes('an ear that cannot start says why, in the launcher\'s words and in full in the log',
      l.says(/your voice as words could not start \(.+\), so nothing you say is made into words/) &&
      l.swallowed().indexOf('the stand-in model is not here') >= 0);
    const before2 = heard().length;
    await hold(900);
    await wait(800);
    yes('  and nothing is heard or sent after it', heard().length === before2 && captions().length === 2);

    // Nothing of what was said anywhere but the caption messages.
    const texts = [TEXT, 'words that came too late', 'words in good time'];
    const said = l.events.filter((e) => e.ev === 'host').map((e) => e.text).join('\n');
    yes('no line the session hands the launcher (its log, its debug, its status) carries the words',
      texts.every((t) => said.indexOf(t) < 0));
    const swallowed = l.swallowed();
    yes('nothing about the words reached the log file', texts.every((t) => swallowed.indexOf(t) < 0));
    yes('  and the driver printed nothing of them to its error stream', texts.every((t) => l.stderr().indexOf(t) < 0));
  } finally {
    await l.quit();
  }
}

run().then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}, (e) => {
  console.log('FAIL  ' + (e && e.stack || e));
  console.log('\n' + pass + ' passed, ' + (fail + 1) + ' failed');
  process.exit(1);
});
