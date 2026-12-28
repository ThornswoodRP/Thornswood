'use strict';
/*
  test-7844-voice-words.js

      node tests\test-7844-voice-words.js

  #7844, for the captions of #4605: the launcher turns its person's own
  voice into words on their own PC, and sends only the words, as
  { t: 'caption', text } on its voice connection. This runs the launcher's
  own VoiceSession.cs and VoiceWords.cs (tests\voice-launcher, the manual
  clock and a socket the harness answers for the service), with a stand-in
  for the engine (WordsStandIn in tests\voice-launcher\StandIns.cs) that
  says how long each phrase it was handed is and how loud 300 Hz and 7 kHz
  are in it. The microphone is frames of a tone or of silence, handed to
  the session as the microphone's thread hands them.

  1. Nothing is turned into words, and the engine is not even opened, until
     the service says sharing is on and the talk key is held: not before
     any captions message, not
     with share on and the service's captions off, not after a new welcome.
  2. With sharing on, a phrase said while the talk key is held becomes one
     { t: 'caption', text } on the voice connection, with the engine's words.
  3. Where a phrase ends: half a second of quiet after speech, the key
     coming up, or six seconds. A third of a second before the first sound
     is kept; a held key with nothing said makes no phrase.
  4. 48 kHz becomes 16 kHz with what is over 8 kHz taken out first: 9 kHz
     in does not come out at 7 kHz.
  5. Turning sharing off, even in the middle of a phrase, sends nothing
     more; turning it on again uses the engine already open.
  6. No word that was made, and no audio, reaches the launcher's log lines
     or the swallowed-exception log.
  7. An engine that cannot open says why in the log, sends nothing, and is
     asked again the next time sharing is turned on; a launcher with no
     engine says so and sends nothing.
  8. Words made too late for the press they were said in are not sent,
     also when the key is down again by then; made in time, they are.
*/
const VL = require('./voice-launcher');

let pass = 0, fail = 0;
function yes(what, cond, detail) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (detail ? ' (' + detail + ')' : '')); }
}

const BASE = 'https://example.invalid/voice';

function msgOf(m) { return typeof m === 'string' ? JSON.parse(m) : m; }

async function launcher(words) {
  const l = await VL.start({ clock: 'manual', wire: 'fake', jitter: 0.5, words: words });
  await l.send({ do: 'configure', profileId: 7, name: 'Aela', token: 't', base: BASE });
  const n = l.dials()[0].n;
  await l.send({ do: 'admit', n: n });
  await l.send({ do: 'say', n: n, msg: { t: 'welcome', peer: 1, profileId: 7 } });
  l.n = n;
  l.jobs = 0;
  l.say = (msg) => l.send({ do: 'say', n: n, msg: msg });
  l.captions = () => l.sent(n).map(msgOf).filter((m) => m && m.t === 'caption');
  l.words = (what) => l.events.filter((e) => e.ev === 'words' && (!what || e.what === what));
  l.mic = (frames, hz, level) => l.send({ do: 'mic', frames: frames, hz: hz || 300, level: level === undefined ? 0.3 : level });
  l.ptt = (on) => l.send({ do: 'ptt', on: on });
  // Waits until the words thread has handed the loop k more jobs, then runs them.
  l.done = (k) => { l.jobs += k; return l.send({ do: 'words-done', jobs: l.jobs }); };
  // Talk: the key down, these frames, the key up, and the one frame after it.
  l.talk = async (parts) => {
    await l.ptt(true);
    for (const p of parts) { await l.mic(p[0], p[1], p[2]); }
    await l.ptt(false);
    await l.mic(1, 300, 0);
  };
  return l;
}

const near = (a, b, d) => Math.abs(a - b) <= d;

(async () => {
  // ------------------------------------------------------------ 1, 2, 3
  const a = await launcher('fake');

  await a.talk([[60, 300, 0.3]]);
  yes('1. before the service says anything about captions, the engine is not opened', a.words('open').length === 0);
  yes('   and nothing is sent as words', a.captions().length === 0);

  await a.say({ t: 'captions', share: true, see: true, on: false });
  await a.talk([[60, 300, 0.3]]);
  yes('1. with share on and the service\'s captions off, still no engine', a.words('open').length === 0);
  yes('   and nothing sent', a.captions().length === 0);

  await a.say({ t: 'captions', share: true, see: true, on: true });
  await a.mic(5, 300, 0.3);
  yes('2. share and on, and nobody talking: the engine is not opened, so nobody who only listens downloads it', a.words('open').length === 0);
  await a.ptt(true);
  await a.mic(1, 300, 0);
  await a.until((l) => l.words('open').length === 1, 10000, 'the engine opening');
  await a.ptt(false);
  await a.mic(1, 300, 0);
  yes('2. the talk key held: the engine opens, once', a.words('open').length === 1);
  yes('   and the log says voice as words is on', a.says(/voice as words: on/));

  // Lead-in of silence, 1.5 s of speech, then quiet: the pause ends it.
  await a.ptt(true);
  await a.mic(40, 300, 0);
  await a.mic(75, 300, 0.3);
  await a.mic(30, 300, 0);
  await a.done(1);
  let makes = a.words('make');
  yes('3. half a second of quiet after speech ends the phrase while the key is still held', makes.length === 1);
  yes('   the third of a second before the first sound is kept, the rest of the lead-in is not (2.32 s)',
      makes[0] && near(makes[0].seconds, 2.32, 0.001), makes[0] && makes[0].seconds);
  let caps = a.captions();
  yes('2. the phrase becomes one { t: \'caption\', text } on the voice connection', caps.length === 1);
  yes('   carrying the engine\'s words and nothing else',
      caps[0] && caps[0].text === 'phrase 1 of 2.32 s' && Object.keys(caps[0]).sort().join() === 't,text',
      caps[0] && JSON.stringify(caps[0]));
  await a.ptt(false);
  await a.mic(1, 300, 0);
  yes('3. the quiet left over when the key comes up is no phrase', a.words('make').length === 1);

  // The key coming up ends a phrase.
  await a.talk([[50, 300, 0.3]]);
  await a.done(1);
  makes = a.words('make');
  yes('3. the key coming up ends the phrase (1.00 s)', makes.length === 2 && near(makes[1].seconds, 1.0, 0.001), makes[1] && makes[1].seconds);
  yes('4. 300 Hz at 0.3 in comes out at 0.3 at 16 kHz', makes[1] && near(makes[1].at300, 0.3, 0.02), makes[1] && makes[1].at300);
  yes('2. and is sent as its own caption', a.captions().length === 2 && a.captions()[1].text === 'phrase 2 of 1.00 s');

  // Six seconds is a line's worth: the phrase ends there and the next starts.
  await a.talk([[320, 300, 0.3]]);
  await a.done(2);
  makes = a.words('make');
  yes('3. six seconds of speech without a pause is cut at six seconds', makes.length === 4 && near(makes[2].seconds, 6.0, 0.001), makes[2] && makes[2].seconds);
  yes('   and what follows is a phrase of its own (0.40 s)', makes[3] && near(makes[3].seconds, 0.4, 0.001), makes[3] && makes[3].seconds);
  yes('   each sent as its own caption, in order', a.captions().map((c) => c.text).join('|') ===
      'phrase 1 of 2.32 s|phrase 2 of 1.00 s|phrase 3 of 6.00 s|phrase 4 of 0.40 s');

  // A held key with nothing said.
  await a.talk([[200, 300, 0]]);
  yes('3. four seconds of the key held with nothing said makes no phrase', a.words('make').length === 4);
  yes('   and sends nothing', a.captions().length === 4);

  // 9 kHz folds to 7 kHz at 16 kHz unless it is taken out first.
  await a.talk([[50, 9000, 0.3]]);
  await a.done(1);
  makes = a.words('make');
  yes('4. 9 kHz at 0.3 in leaves under 0.003 at 7 kHz: the filter took it out before every third sample was kept',
      makes.length === 5 && makes[4].at7000 < 0.003, makes[4] && makes[4].at7000);

  // ------------------------------------------------------------ 5
  await a.say({ t: 'captions', share: false, see: true, on: true });
  yes('5. the log says voice as words is off', a.says(/voice as words: off/));
  await a.talk([[60, 300, 0.3]]);
  yes('5. with sharing off, nothing is turned into words', a.words('make').length === 5);
  yes('   and nothing sent', a.captions().length === 5);

  await a.say({ t: 'captions', share: true, see: true, on: true });
  await a.ptt(true);
  await a.mic(50, 300, 0.3);
  await a.say({ t: 'captions', share: false, see: true, on: true });
  await a.ptt(false);
  await a.mic(1, 300, 0);
  yes('5. sharing turned off in the middle of a phrase: that phrase is not turned into words', a.words('make').length === 5);
  yes('   and nothing sent', a.captions().length === 5);

  await a.say({ t: 'captions', share: true, see: true, on: true });
  await a.talk([[50, 300, 0.3]]);
  await a.done(1);
  yes('5. on again: the engine already open is used, not opened again', a.words('open').length === 1 && a.words('make').length === 6);
  yes('   and the phrase is sent', a.captions().length === 6);

  // A new connection knows nothing until the service says it again.
  await a.say({ t: 'welcome', peer: 2, profileId: 7 });
  await a.talk([[50, 300, 0.3]]);
  yes('1. after a new welcome, nothing is turned into words until the service says sharing is on', a.words('make').length === 6);
  yes('   and nothing sent', a.captions().length === 6);

  // Staff silence, and another character, end what was being said (#9257).
  await a.say({ t: 'captions', share: true, see: true, on: true });
  await a.ptt(true);
  await a.mic(50, 300, 0.3);
  await a.say({ t: 'hush', profileId: 7, on: true });
  await a.mic(1, 300, 0);
  await a.say({ t: 'hush', profileId: 7, on: false });
  await a.ptt(false);
  await a.mic(1, 300, 0);
  yes('5. a staff silence in the middle of a phrase: that phrase is not turned into words, nor after the silence ends', a.words('make').length === 6);
  yes('   and nothing sent', a.captions().length === 6);

  // ------------------------------------------------------------ 8
  // The words thread has made the phrase, and the loop has not run its job
  // yet, which is what a slow engine or its first download looks like here.
  // The phrase is made, and one more command settles, before the clock moves:
  // only words-done runs its job, however early the words thread was.
  const before = a.captions().length;
  await a.say({ t: 'captions', share: true, see: true, on: true });
  await a.talk([[50, 300, 0.3]]);
  await a.until((l) => l.words('make').length === 7, 10000, 'the phrase made');
  await a.mic(0);
  await a.send({ do: 'advance', ms: 2100 });
  await a.ptt(true);
  await a.done(1);
  yes('8. words made 2.1 s after their press ended are not sent, though the key is down again', a.captions().length === before);
  await a.mic(50, 300, 0.3);
  await a.ptt(false);
  await a.mic(1, 300, 0);
  await a.done(1);
  yes('   and the new press\'s own words are', a.captions().length === before + 1);
  await a.talk([[50, 300, 0.3]]);
  await a.send({ do: 'advance', ms: 1500 });
  await a.ptt(true);
  await a.done(1);
  yes('8. words made 1.5 s after their press ended are sent, with the key down again', a.captions().length === before + 2);
  await a.ptt(false);
  await a.mic(1, 300, 0);
  await a.ptt(true);
  await a.mic(50, 300, 0.3);
  await a.ptt(false);
  await a.ptt(true);
  await a.mic(50, 300, 0.3);
  await a.ptt(false);
  await a.mic(1, 300, 0);
  await a.done(2);
  yes('8. a key let go and pressed again between two frames makes two phrases, not one', a.captions().length === before + 4);

  // ------------------------------------------------------------ 6
  const said = a.captions().map((c) => c.text);
  const lines = a.events.filter((e) => e.ev === 'host').map((e) => e.text).join('\n');
  yes('6. no word made reaches a log line the launcher writes', said.every((t) => lines.indexOf(t) < 0) && !/phrase \d+ of/.test(lines));
  yes('6. nothing was swallowed, and no word reaches the swallowed-exception log', a.swallowed() === '', a.swallowed().slice(0, 200));

  await a.quit();
  yes('the engine is closed when voice stops', a.words('close').length === 1);

  // ------------------------------------------------------------ 7
  const f = await launcher('fail');
  await f.say({ t: 'captions', share: true, see: true, on: true });
  await f.talk([[60, 300, 0.3]]);
  await f.done(1);
  yes('7. an engine that cannot open says why in the log', f.says(/voice as words cannot start: the stand-in engine refuses/));
  await f.talk([[60, 300, 0.3]]);
  yes('   and nothing is sent', f.captions().length === 0);
  await f.say({ t: 'captions', share: false, see: true, on: true });
  await f.say({ t: 'captions', share: true, see: true, on: true });
  await f.talk([[60, 300, 0.3]]);
  await f.done(1);
  yes('7. sharing on again, and the key held: the engine is asked for again', f.words('refused').length === 2);
  await f.quit();

  const none = await launcher('none');
  await none.say({ t: 'captions', share: true, see: true, on: true });
  yes('7. a launcher with no words engine says so', none.says(/has no words engine, so nothing is sent/));
  await none.talk([[60, 300, 0.3]]);
  yes('   and sends nothing', none.captions().length === 0);
  await none.quit();

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); console.log('\n' + pass + ' passed, ' + (fail + 1) + ' failed'); process.exitCode = 1; });
