/*
  test-7897-overlay-ice-restart.js

      node tests/test-7897-overlay-ice-restart.js

  #7897. A game's overlay restarts ICE on a voice connection whose ICE has
  failed (pc.restartIce() in game/ui/thornswood-voice.js). Its offer carries
  a new ICE username and password and keeps its DTLS session, as Chromium
  always does: same certificate, same DTLS role, and the SRTP keys that DTLS
  made are kept. The launcher's voice had one remote ICE username for the
  life of a connection, so it could not take that:

    - where the launcher offered first, it refused the offer ("it restarts
      ICE, which this connection cannot take in place"), and the overlay sat
      on its offer for good;
    - where the launcher answered, it built a whole new connection, whose
      new DTLS handshake the overlay never answers, because its own DTLS is
      still up.

  The overlay here is real Chromium (headless, over the DevTools protocol,
  tests\chrome-audio.js), with the overlay's own rules for a connection:
  perfect negotiation with the side that offers first impolite, its
  microphone on from the start, and restartIce() to restart. The launcher is
  its own voice, built from its own files (tests\voice-launcher.js, the
  .NET 10 SDK), on a fake socket this file answers in the voice service's
  place, passing each sdp and ice message on as the service does. Both run
  on this machine; nothing goes to a server.

  For each role (the overlay offers first, the launcher offers first):

  1. The pair connects: DTLS is up on both sides and each hears the other's
     tone.
  2. The overlay restarts ICE. The launcher takes the offer on the
     connection it has: Chromium's path moves to a pair of the new ICE
     session, the launcher answers with a new ICE username of its own and
     the DTLS role it holds, no second DTLS handshake starts on either side,
     Chromium keeps its DTLS transport connected throughout, and the audio
     goes on both ways under the keys it had.

  3. Where the launcher offered first, its own restart (its ICE failed,
     said to it by the driver as VoicePeer says it): the same, the other
     way round, with Chromium answering the launcher's offer.

  Without Chrome or Chromium (CHROME names one) the checks say SKIP.
*/
'use strict';
const VL = require('./voice-launcher');
const Chrome = require('./chrome-audio');

let pass = 0, fail = 0, skip = 0;
function yes(what, cond, detail) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (detail ? ' (' + detail + ')' : '')); }
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(cond, ms) {
  const from = Date.now();
  while (Date.now() - from < ms) {
    if (await cond()) return true;
    await sleep(100);
  }
  return !!(await cond());
}

const LAUNCHER = 2;          // the launcher's own peer id
const LAUNCHER_TONE = 440;
// Peer 1 is lower than the launcher's, so the overlay offers first; peer 3
// is higher, so the launcher does. Each has a tone of its own.
const PARTS = [
  { peer: 1, tone: 660, who: 'the overlay offers first' },
  { peer: 3, tone: 880, who: 'the launcher offers first' },
];

/*
  The overlay's connection, as game/ui/thornswood-voice.js holds it, on
  Chromium's own RTCPeerConnection: the initiator is impolite and ignores
  an offer that crosses its own, the polite side rolls back and takes it;
  both offer when negotiation is needed; candidates that come before the
  description wait for it; restart is pc.restartIce(). Its microphone is
  an oscillator at the part's tone.
*/
const PAGE = String.raw`
window.ts = (function () {
  var ctx = new AudioContext();
  var conns = new Map();
  function send(m) { window.tsSend(JSON.stringify(m)); }
  function open(id, initiator, hz) {
    var pc = new RTCPeerConnection({ iceServers: [] });
    var osc = ctx.createOscillator();
    osc.frequency.value = hz;
    var gain = ctx.createGain();
    gain.gain.value = 0.3;
    var dest = ctx.createMediaStreamDestination();
    osc.connect(gain).connect(dest);
    osc.start();
    var rec = { pc: pc, polite: !initiator, makingOffer: false, applyingAnswer: false, pendingIce: [],
                errors: [], dtls: [], haveRemote: false };
    conns.set(id, rec);
    dest.stream.getAudioTracks().forEach(function (t) { pc.addTrack(t, dest.stream); });
    pc.onicecandidate = function (e) { if (e.candidate) send({ t: 'ice', to: ${LAUNCHER}, from: id, candidate: e.candidate.toJSON() }); };
    pc.ontrack = function (e) {
      // As the overlay does: Chromium pumps a WebRTC stream through Web
      // Audio only while a media element holds it too.
      var a = new Audio();
      a.srcObject = e.streams[0];
      a.muted = true;
      a.play().catch(function () { });
      rec.el = a;
      var an = ctx.createAnalyser();
      an.fftSize = 4096;
      an.smoothingTimeConstant = 0;
      ctx.createMediaStreamSource(e.streams[0]).connect(an);
      rec.analyser = an;
    };
    pc.onnegotiationneeded = function () {
      rec.makingOffer = true;
      Promise.resolve()
        .then(function () { return pc.setLocalDescription(); })
        .then(function () { send({ t: 'sdp', to: ${LAUNCHER}, from: id, sdp: pc.localDescription.toJSON() }); })
        .catch(function (e) { rec.errors.push('could not offer: ' + e); })
        .then(function () { rec.makingOffer = false; });
    };
    // Every DTLS transport the connection has had, and every state each
    // was in. One rolled back with an offer is closed and left behind; the
    // one that carries the audio is the last.
    rec.transports = [];
    setInterval(function () {
      var s = pc.getSenders()[0];
      var tr = s && s.transport;
      if (!tr || rec.transports.indexOf(tr) >= 0) return;
      rec.transports.push(tr);
      var states = [tr.state];
      rec.dtls.push(states);
      tr.onstatechange = function () { states.push(tr.state); };
    }, 5);
  }
  function flush(rec) {
    var q = rec.pendingIce;
    rec.pendingIce = [];
    q.forEach(function (c) { rec.pc.addIceCandidate(c).catch(function (e) { rec.errors.push('candidate: ' + e); }); });
  }
  function deliver(m) {
    var rec = conns.get(m.from);
    if (!rec) return;
    if (m.t === 'ice') {
      if (!rec.haveRemote) { rec.pendingIce.push(m.candidate); return; }
      rec.pc.addIceCandidate(m.candidate).catch(function (e) { rec.errors.push('candidate: ' + e); });
      return;
    }
    var ready = !rec.makingOffer && (rec.pc.signalingState === 'stable' || rec.applyingAnswer);
    var collision = m.sdp.type === 'offer' && !ready;
    if (collision && !rec.polite) return;
    var answer = m.sdp.type === 'answer';
    if (answer) rec.applyingAnswer = true;
    rec.pc.setRemoteDescription(m.sdp).then(function () {
      if (answer) rec.applyingAnswer = false;
      rec.haveRemote = true;
      flush(rec);
      if (m.sdp.type !== 'offer') return null;
      return rec.pc.setLocalDescription().then(function () {
        send({ t: 'sdp', to: ${LAUNCHER}, from: m.from, sdp: rec.pc.localDescription.toJSON() });
      });
    }, function (e) {
      if (answer) rec.applyingAnswer = false;
      throw e;
    }).catch(function (e) { rec.errors.push('sdp failed: ' + e); });
  }
  async function look(id) {
    var rec = conns.get(id);
    var pc = rec.pc;
    var stats = await pc.getStats();
    var out = { signaling: pc.signalingState, connection: pc.connectionState, ice: pc.iceConnectionState,
                errors: rec.errors.slice(), dtls: rec.dtls.length ? rec.dtls[rec.dtls.length - 1].slice() : [],
                transportCount: rec.transports.length, ctx: ctx.state, localUfrag: '', remoteUfrag: '',
                transport: null, pair: null, energy: 0, packets: 0 };
    var parse = function (sdp, key) {
      var l = (sdp || '').split('\n').filter(function (x) { return x.indexOf('a=' + key + ':') === 0; })[0];
      return l ? l.slice(key.length + 3).trim() : '';
    };
    out.localUfrag = parse(pc.localDescription && pc.localDescription.sdp, 'ice-ufrag');
    out.remoteUfrag = parse(pc.remoteDescription && pc.remoteDescription.sdp, 'ice-ufrag');
    out.localSetup = parse(pc.currentLocalDescription && pc.currentLocalDescription.sdp, 'setup');
    out.remoteSetup = parse(pc.currentRemoteDescription && pc.currentRemoteDescription.sdp, 'setup');
    out.remoteFingerprint = parse(pc.currentRemoteDescription && pc.currentRemoteDescription.sdp, 'fingerprint');
    var byId = {};
    stats.forEach(function (s) { byId[s.id] = s; });
    stats.forEach(function (s) {
      if (s.type === 'transport') out.transport = { dtlsState: s.dtlsState, iceState: s.iceState, localUfrag: s.iceLocalUsernameFragment,
        pairChanges: s.selectedCandidatePairChanges, pairId: s.selectedCandidatePairId, cert: s.localCertificateId, remoteCert: s.remoteCertificateId,
        srtpCipher: s.srtpCipher, dtlsRole: s.dtlsRole };
      if (s.type === 'inbound-rtp' && s.kind === 'audio') { out.energy = s.totalAudioEnergy || 0; out.packets = s.packetsReceived || 0; }
    });
    if (out.transport && out.transport.pairId && byId[out.transport.pairId]) {
      var p = byId[out.transport.pairId];
      var l = byId[p.localCandidateId] || {};
      var r = byId[p.remoteCandidateId] || {};
      out.pair = { state: p.state, nominated: p.nominated, localUfrag: l.usernameFragment || '', remoteUfrag: r.usernameFragment || '',
                   local: l.address + ':' + l.port, remote: r.address + ':' + r.port, responses: p.responsesReceived };
    }
    return out;
  }
  function restart(id) { conns.get(id).pc.restartIce(); }
  /* How loud the tone at hz is in what this connection hears now, in dB
     over the median of the spectrum. */
  function hears(id, hz) {
    var an = conns.get(id).analyser;
    if (!an) return -1;
    var d = new Float32Array(an.frequencyBinCount);
    an.getFloatFrequencyData(d);
    var bin = Math.round(hz / (ctx.sampleRate / an.fftSize));
    var peak = Math.max(d[bin - 1], d[bin], d[bin + 1]);
    var sorted = Array.prototype.slice.call(d).filter(function (x) { return isFinite(x); }).sort(function (a, b) { return a - b; });
    if (!sorted.length || !isFinite(peak)) return -1;
    return peak - sorted[Math.floor(sorted.length / 2)];
  }
  return { open: open, deliver: deliver, look: look, restart: restart, hears: hears };
})();
`;

async function main() {
  const exe = Chrome.find();
  const names = ['connects', 'takes an ICE restart from the overlay', 'restarts ICE itself'];
  if (!exe) {
    for (const p of PARTS) for (const n of names) { skip++; console.log('SKIP  ' + p.who + ': ' + n + ' (no Chrome or Chromium on this machine; CHROME names one)'); }
    return;
  }
  console.log('      ' + Chrome.version(exe));

  const l = await VL.start({ clock: 'real', wire: 'fake', tone: LAUNCHER_TONE, name: 'launcher' });
  let n = 0;
  let page = null;
  const toPage = [];
  let flushing = Promise.resolve();
  // Everything the launcher sends a peer goes to the page in order, as the
  // service passes it on.
  function pass(msg) {
    toPage.push(msg);
    flushing = flushing.then(async () => {
      while (toPage.length && page) {
        const m = toPage.shift();
        await page.evaluate('ts.deliver(' + JSON.stringify(m) + ')');
      }
    }).catch((e) => { console.log('      the page did not take a message: ' + e.message); });
  }
  l.listeners.push((e) => {
    if (e.ev === 'dial') {
      n = e.n;
      l.send({ do: 'admit', n: e.n }).then(() => l.send({ do: 'say', n: e.n, msg: { t: 'welcome', peer: LAUNCHER, profileId: 200 } }));
    } else if (e.ev === 'host' && e.kind === 'token' && e.text === 'need') {
      l.send({ do: 'token', token: 'room-' + LAUNCHER });
    } else if (e.ev === 'sent' && e.msg && (e.msg.t === 'sdp' || e.msg.t === 'ice')) {
      // The page holds one connection per overlay peer, keyed by that
      // peer's id, so what the launcher sends to peer 3 reaches connection 3.
      const fwd = { t: e.msg.t, from: e.msg.to };
      if (e.msg.t === 'sdp') fwd.sdp = e.msg.sdp; else fwd.candidate = e.msg.candidate;
      pass(fwd);
    }
  });

  try {
    page = await Chrome.open(exe, { ms: 120000, args: [
      // Chromium names its own addresses by mDNS names unless a page may
      // use the microphone; the launcher, like any non-browser, cannot
      // resolve those, and the game's overlay is allowed its microphone.
      '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ] });
    await page.bind('tsSend', (payload) => {
      const m = JSON.parse(payload);
      const fwd = { t: m.t, from: m.from };
      if (m.t === 'sdp') fwd.sdp = m.sdp; else fwd.candidate = m.candidate;
      l.send({ do: 'say', n: n, msg: fwd });
    });
    await page.evaluate(PAGE);

    await l.send({ do: 'configure', profileId: 200, name: 'Launcher', token: 'room-' + LAUNCHER, base: 'https://room.invalid/voice' });
    await l.until(() => n > 0 && l.sent(n).some((x) => x.t === 'join'), 15000, 'join');
    await sleep(200);
    // In the order the service keeps: the overlay the launcher will offer to
    // has its connection before the launcher's roster names it, and the
    // overlay that offers sends its offer only after the launcher has its
    // roster, as the service hands the launcher its roster before anything
    // an overlay sends it. (An offer sent first was turned away as from a
    // peer the launcher does not hold, on the slower Windows runner.)
    for (const p of PARTS.filter((q) => q.peer > LAUNCHER)) await page.evaluate('ts.open(' + p.peer + ', false, ' + p.tone + ')');
    await l.send({ do: 'say', n: n, msg: { t: 'peers', peers: PARTS.map((p) => ({ peer: p.peer, profileId: p.peer * 100, name: 'Overlay ' + p.peer, mode: 'local' })) } });
    for (const p of PARTS.filter((q) => q.peer < LAUNCHER)) await page.evaluate('ts.open(' + p.peer + ', true, ' + p.tone + ')');
    // Everybody beside everybody, in one room, and the launcher talking.
    const who = {};
    for (const pid of [200].concat(PARTS.map((p) => p.peer * 100))) who[pid] = { pos: [0, 0, 0], angleZ: 0, cell: 'a room' };
    await l.send({ do: 'say', n: n, msg: { t: 'pos', who: who } });
    await l.send({ do: 'ptt', on: true });

    const secured = (peer) => l.host('debug').filter((t) => new RegExp('^dtls: peer ' + peer + ' secured').test(t)).length;
    const heard = async (tone) => {
      const ev = await l.send({ do: 'hear', tones: [tone], fresh: true });
      const h = ev.filter((e) => e.ev === 'heard')[0];
      return h ? (h.levels[String(tone)] || 0) : 0;
    };
    const look = (peer) => page.evaluate('ts.look(' + peer + ')');
    const overlayHears = (peer) => page.evaluate('ts.hears(' + peer + ', ' + LAUNCHER_TONE + ')');

    for (const p of PARTS) {
      const up = await until(async () => {
        const s = await look(p.peer);
        return s.connection === 'connected' && s.transport && s.transport.dtlsState === 'connected' && secured(p.peer) === 1;
      }, 30000);
      const s0 = await look(p.peer);
      yes(p.who + ': the pair connects, DTLS up on both sides', up, JSON.stringify(s0) + ' launcher: ' + l.host('debug').filter((t) => t.indexOf('peer ' + p.peer) >= 0 || t.indexOf('dtls') === 0).join(' | '));
      if (!up) continue;
      const before = await until(async () => (await overlayHears(p.peer)) > 30 && (await heard(p.tone)) > 0.01, 15000);
      yes(p.who + ': each hears the other before the restart', before, 'the overlay hears the launcher at ' + (await overlayHears(p.peer)).toFixed(1) +
          ' dB, the launcher hears the overlay at ' + (await heard(p.tone)));
    }

    /* One ICE restart, started by start(), and everything that must hold
       after it. by says whose restart it is, for the check names. */
    async function restarted(p, by, start) {
      const name = p.who + ', ' + by;
      const s0 = await look(p.peer);
      if (s0.connection !== 'connected') { yes(name + ': the pair was up to restart', false, JSON.stringify(s0)); return; }
      const sdps = l.sent(n).filter((x) => x.t === 'sdp' && x.to === p.peer).length;
      const logBefore = l.host('log').length;
      await start();
      // The new session is in once Chromium's path is a pair of both new
      // ICE usernames, its own and the launcher's.
      const moved = await until(async () => {
        const s = await look(p.peer);
        return s.signaling === 'stable' && s.localUfrag !== s0.localUfrag && s.remoteUfrag !== s0.remoteUfrag && s.pair &&
               s.pair.localUfrag === s.localUfrag && s.pair.remoteUfrag === s.remoteUfrag && s.pair.state === 'succeeded' && s.ice === 'connected';
      }, 30000);
      const s1 = await look(p.peer);
      yes(name + ': the path moves to the new ICE session on both sides', moved, 'before ' + JSON.stringify(s0) + ' after ' + JSON.stringify(s1) +
          ' launcher log: ' + l.host('log').slice(logBefore).join(' | '));
      yes(name + ': the launcher sent one description for it', l.sent(n).filter((x) => x.t === 'sdp' && x.to === p.peer).length === sdps + 1,
        'sdps ' + sdps + ' -> ' + l.sent(n).filter((x) => x.t === 'sdp' && x.to === p.peer).length);
      yes(name + ': the overlay took every description and candidate', s1.errors.length === 0, s1.errors.join(' | '));
      yes(name + ': Chromium kept its DTLS transport, connected through the restart',
        s1.transportCount === s0.transportCount && s1.dtls.filter((x) => x !== 'new' && x !== 'connecting').every((x) => x === 'connected') &&
        s1.dtls.filter((x) => x === 'connected').length === 1 && s1.transport && s1.transport.dtlsState === 'connected',
        s0.transportCount + ' -> ' + s1.transportCount + ' transports, states ' + s1.dtls.join(','));
      yes(name + ': the same certificates, DTLS roles and SRTP on both sides', s1.transport && s1.transport.remoteCert && (!s0.transport.remoteCert || s1.transport.remoteCert === s0.transport.remoteCert) &&
        s1.transport.cert === s0.transport.cert && s1.remoteFingerprint === s0.remoteFingerprint && s1.transport.dtlsRole === s0.transport.dtlsRole &&
        s1.transport.srtpCipher === s0.transport.srtpCipher, JSON.stringify([s0.transport, s1.transport]));
      yes(name + ': the launcher started no second DTLS handshake', secured(p.peer) === 1 &&
        !l.host('debug').some((t) => new RegExp('^dtls: could not secure the connection to peer ' + p.peer).test(t)), 'secured ' + secured(p.peer));
      yes(name + ': the launcher said nothing failed', !l.host('log').slice(logBefore).some((t) => /sdp failed|could not reach|offer failed/.test(t)),
        l.host('log').slice(logBefore).join(' | '));
      // Audio both ways after the move, on the keys DTLS made at the start:
      // the launcher's tone in what the overlay plays now, and the
      // overlay's in what the launcher has mixed since.
      const k0 = s1.packets;
      await heard(p.tone);
      await sleep(1000);
      const after = await until(async () => {
        const s = await look(p.peer);
        return s.packets > k0 + 25 && s.pair && s.pair.localUfrag === s1.localUfrag && (await overlayHears(p.peer)) > 30 && (await heard(p.tone)) > 0.01;
      }, 15000);
      const s2 = await look(p.peer);
      yes(name + ': each still hears the other after the restart, over the new session', after, 'packets ' + k0 + ' -> ' + s2.packets +
          ', the overlay hears ' + (await overlayHears(p.peer)).toFixed(1) + ' dB, the launcher ' + (await heard(p.tone)));
    }

    // The overlay restarts, as it does once its ICE failed.
    for (const p of PARTS) await restarted(p, 'the overlay restarts', () => page.evaluate('ts.restart(' + p.peer + ')'));
    // The launcher restarts, as it does once its own ICE failed, where it is
    // the side that offers (where it answers, it asks the other side to).
    const offered = PARTS.filter((p) => p.peer > LAUNCHER)[0];
    await restarted(offered, 'the launcher restarts', () => l.send({ do: 'ice-failed', peer: offered.peer }));
  } finally {
    if (process.env.DEBUG7897) console.log(l.host('debug').join('\n'));
    if (page) await page.close().catch((e) => console.log('      ' + e.message));
    await l.quit();
    const swallowed = l.swallowed();
    if (swallowed) { fail++; console.log('FAIL  nothing swallowed by the launcher\n' + swallowed); }
  }
}

main().then(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
  process.exitCode = fail ? 1 : 0;
}, (e) => { console.log('FAIL  the harness itself: ' + (e && e.stack || e)); process.exitCode = 1; });
