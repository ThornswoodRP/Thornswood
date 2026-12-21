// test-9627-measure.js: a measurement for #9627, not a check. It prints,
// for each fresh half second the launcher's voice plays, how many samples
// it decoded from each of four talkers, and when, so a window whose count
// was cut short shows which way it was cut.
const VL = require('./voice-launcher');
const TONES = { 2: 500, 3: 600, 4: 700, 5: 800 };
async function main() {
  const r = await VL.room([
    { profileId: 1, name: 'me', tone: 440 },
    { profileId: 2, name: 'b', tone: TONES[2] },
    { profileId: 3, name: 'c', tone: TONES[3] },
    { profileId: 4, name: 'd', tone: TONES[4] },
    { profileId: 5, name: 'e', tone: TONES[5] }
  ]);
  const t0 = Date.now();
  try {
    const me = r.at(0);
    await r.all({ t: 'peers', peers: r.rows() });
    for (let i = 1; i < 5; i++) { await r.at(i).send({ do: 'ptt', on: true }); }
    await me.until(() => ['b', 'c', 'd', 'e'].every((n) => me.says(new RegExp('^receiving from ' + n + '$'))), 30000, 'audio from all four');
    const row = (x) => ({ pos: [x, 0, 0], angleZ: 0, cell: 'c' });
    await r.say(0, { t: 'pos', at: 1, who: { 1: row(0), 2: row(20), 3: row(30), 4: row(40) } });
    console.log('ready at ' + (Date.now() - t0) + ' ms');
    let low = 0;
    for (let w = 0; w < 90; w++) {
      if (w === 45) { await me.send({ do: 'muted', list: '2 3 4' }); console.log('muted 2 3 4'); }
      const s = Date.now() - t0;
      const events = await me.send({ do: 'hear', fresh: true, tones: Object.values(TONES) });
      const p = events.find((e) => e.ev === 'heard');
      const src = Object.fromEntries((p.capture.sources || []).map((x) => [x.peer, x]));
      const counts = [2, 3, 4, 5].map((k) => src[k] ? src[k].decoded.samples : -1);
      if (counts.some((c) => c < 20000)) { low++; }
      console.log('w' + w + ' ' + s + '..' + (Date.now() - t0) + ' ms decoded ' + counts.join(' ') +
        ' all ' + p.capture.decoded.samples + ' rendered ' + p.capture.rendered.samples);
    }
    console.log('PASS  measured, ' + low + ' window(s) with a count under 20000');
  } finally {
    await r.quit();
  }
}
main().catch((e) => { console.log('FAIL  ' + String(e && e.stack || e)); process.exitCode = 1; });
