// test-7887-voice-forward.js
//
//     node tests/test-7887-voice-forward.js
//
// #7887, the launcher's half of #4665. With THORNSWOOD_VOICE_FORWARD=on the
// voice service's roster says forward: true, and it hands each speaker's
// Opus packets on, as binary frames on the socket every launcher already
// holds, only to those who may hear them now (range, mutes, staff silence;
// voice\voice-server.js, forwardAudio, which came in with #7885). The
// launcher took no notice: it opened a peer connection to everybody on the
// roster as before, so everybody still had everybody's address, and a
// binary frame from the service was read as text and thrown away as JSON
// that would not parse.
//
// Now, when the roster says forward, the launcher (launcher\app\VoiceSession.cs)
// opens no connection of its own to anybody, sends its microphone up the
// socket (VoiceForward.Up), and plays what comes down through the same mixer,
// where LevelFor and the placement set the level and direction as before.
// With forward absent nothing changes.
//
// The launcher's own VoiceSession (tests\voice-launcher.js), three of them,
// each microphone a tone of its own, against the real voice service:
//   1. forward on: Me hears Sera beside them through the voice server, and
//      plays her; nothing at all from Far, who is in the same cell but 200 m
//      off, because the service sends none; and no peer connection is
//      opened by anybody.
//   2. forward off (the service as it runs today): the same room hears each
//      other over their own connections, and nothing comes through the
//      service.
// VOICE names another copy of the service. On main before #7887, 1 fails:
// the launchers connect to each other, so Me hears Sera on a connection of
// its own and receives from Far too.
//
// Writes only to temp folders, on loopback ports the system hands out.
'use strict';
const VL = require('./voice-launcher');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const ME = 1, SERA_ID = 123, FAR_ID = 456;
const ME_TONE = 440, SERA = 660, FAR = 880;
const HEARD = 0.1;    // a voice at full level in front reads about 0.25
const SILENT = 0.02;
const UNITS_PER_METRE = 70;
const settle = () => new Promise((ok) => setTimeout(ok, 750));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Me and Sera side by side; Far in the same cell 200 m away, past every
// mode's reach (7, 30 and 85 m).
const ROOM = [
  { profileId: ME, pos: [0, 0, 0], angleZ: 0, cell: 'c', name: 'Me' },
  { profileId: SERA_ID, pos: [0, 0, 0], angleZ: 0, cell: 'c', name: 'Sera' },
  { profileId: FAR_ID, pos: [200 * UNITS_PER_METRE, 0, 0], angleZ: 0, cell: 'c', name: 'Far' }
];

/* A peer connection's own log lines (IceState): only a launcher that opened one says them. */
function connected(l) {
  return l.host('debug').concat(l.host('log')).filter((t) => /^peer \d+ \(/.test(t) || /^receiving from [A-Za-z]+$/.test(t));
}

async function room(env) {
  const svc = await VL.service({ env: env });
  const all = [];
  try {
    const me = await VL.join(svc, { profileId: ME, name: 'Me', tone: ME_TONE });
    const sera = await VL.join(svc, { profileId: SERA_ID, name: 'Sera', tone: SERA });
    const far = await VL.join(svc, { profileId: FAR_ID, name: 'Far', tone: FAR });
    all.push(me, sera, far);
    await svc.feed(ROOM);
    await sera.send({ do: 'ptt', on: true });
    await far.send({ do: 'ptt', on: true });
    return { svc, me, sera, far, all };
  } catch (e) {
    for (const l of all) { await l.quit(); }
    await svc.stop();
    throw e;
  }
}

async function close(r) {
  for (const l of r.all) {
    const sw = l.swallowed();
    if (sw) { yes(l.name + '\'s session swallowed nothing:\n' + sw, false); }
  }
  for (const l of r.all) { await l.quit(); }
  await r.svc.stop();
}

async function main() {
  // ---- 1. forward on ----------------------------------------------------------
  {
    const r = await room({ THORNSWOOD_VOICE_FORWARD: 'on' });
    try {
      let through = true;
      try { await r.me.until(() => r.me.says(/^receiving from Sera through the voice server$/), 20000, 'Sera through the service'); }
      catch (e) { through = false; console.log('      ' + e.message.split('\n')[0]); }
      yes('1. forward on: Me receives Sera through the voice server', through);
      await settle();
      const v = await r.me.hear([SERA, FAR]);
      yes('1. and plays her beside them (' + v[String(SERA)].toFixed(3) + ')', v[String(SERA)] > HEARD);
      // Two seconds more of Far talking, for anything the service might hand on.
      await sleep(2000);
      yes('1. Far, 200 m off in the same cell, sends Me nothing at all: the service keeps it',
        !r.me.says(/^receiving from Far/));
      yes('1. and Far is not in what Me plays (' + v[String(FAR)].toFixed(3) + ')', v[String(FAR)] < SILENT);
      const opened = r.all.map((l) => l.name + ': ' + connected(l).join(' | ')).filter((t) => !/: $/.test(t));
      yes('1. nobody opens a peer connection of their own (' + (opened.join('; ') || 'none') + ')', opened.length === 0);
    } finally { await close(r); }
  }

  // ---- 2. forward off: nothing changes ----------------------------------------
  {
    const r = await room({});
    try {
      let direct = true;
      try { await r.me.until(() => r.me.says(/^receiving from Sera$/), 20000, 'Sera on her own connection'); }
      catch (e) { direct = false; console.log('      ' + e.message.split('\n')[0]); }
      yes('2. forward off: Me hears Sera on a connection of their own, as before', direct);
      await settle();
      const v = await r.me.hear([SERA]);
      yes('2. and plays her (' + v[String(SERA)].toFixed(3) + ')', v[String(SERA)] > HEARD);
      yes('2. nothing comes through the voice server', !r.all.some((l) => l.says(/through the voice server/)));
    } finally { await close(r); }
  }
}

main().then(() => {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}, (e) => {
  // Indented under its FAIL line, so the stack reads as part of it (test-5660).
  console.log('FAIL  the run threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
  process.exitCode = 1;
});
