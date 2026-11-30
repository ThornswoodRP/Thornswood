'use strict';
// NIGHTLY CLOCK: 1500 seconds
//
// A measurement for #5882, on a branch that is never merged. On a Windows
// gate share a just-copied site sometimes says nothing for 15 s, on almost
// no processor. This starts many fresh copies side by side and times, for
// each: the copy itself, the first read of every copied file, when the
// copy's JavaScript first ran, its slow requires, and when it said it was
// listening. It runs that with Windows Defender's real-time scan on, then
// off, to tell whether the wait is the scan of the just-written files.
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');

const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
const TRACE = path.join(__dirname, 'trace-5882.js');
const WIN = process.platform === 'win32';

function ps(cmd) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', timeout: 120000 });
  return ((r.stdout || '') + (r.stderr || '')).trim();
}

function one(kind) {
  return new Promise((ok) => {
    const row = { kind, copy: 0, read: 0, js: -1, listen: -1, reqs: [], said: '' };
    let a = Date.now();
    const dir = fs.mkdtempSync(path.join(TEMP, 'ts-5882-'));
    siteFiles.copy(dir, path.join(__dirname, '..', 'site', 'server.js'));
    fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
      password: crypto.randomBytes(12).toString('hex'),
      discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
      botKey: crypto.randomBytes(16).toString('hex'), admins: ['111111111111111111'],
      secret: crypto.randomBytes(32).toString('hex'), gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
    }));
    row.copy = Date.now() - a;
    if (kind === 'read first') {
      a = Date.now();
      for (const rel of siteFiles.files(path.join(dir, 'server.js'))) fs.readFileSync(path.join(dir, rel));
      row.read = Date.now() - a;
    }
    const t0 = Date.now();
    const child = spawn(process.execPath, ['--require', TRACE, path.join(dir, 'server.js')], {
      cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { TW5882_SPAWNED: String(t0), THORNSWOOD_DOCS_PORT: '0',
                                            THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' })
    });
    let out = '';
    const end = () => {
      clearTimeout(late);
      row.said = out.slice(0, 600);
      try { child.kill(); } catch (e) { /* gone */ }
      setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* busy */ } ok(row); }, 300);
    };
    const seen = (d) => {
      out += d;
      const j = /\[5882\] js (\d+) ms/.exec(out);
      if (j && row.js < 0) row.js = Number(j[1]);
      if (row.listen < 0 && siteFiles.saidPort(out)) {
        row.listen = Date.now() - t0;
        row.reqs = (out.match(/\[5882\] req [^\n]+/g) || []).map((l) => l.slice(11));
        end();
      }
    };
    child.stdout.on('data', seen);
    child.stderr.on('data', seen);
    child.on('exit', () => { if (row.listen < 0) end(); });
    const late = setTimeout(end, 60000);
  });
}

function q(xs, p) { const s = xs.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : -1; }

async function phase(name, workers, rounds) {
  const rows = [];
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    for (let r = 0; r < rounds; r++) rows.push(await one(r % 2 ? 'read first' : 'straight'));
  }));
  console.log('\n== ' + name + ': ' + rows.length + ' copies, ' + workers + ' side by side');
  for (const kind of ['straight', 'read first']) {
    const k = rows.filter((x) => x.kind === kind);
    const col = (f) => k.map(f).filter((v) => v >= 0);
    console.log('  ' + kind + ' (' + k.length + '):');
    for (const [label, f] of [['copy', (x) => x.copy], ['first read', (x) => x.read], ['js ran', (x) => x.js], ['listening', (x) => x.listen]]) {
      const v = col(f);
      console.log('    ' + label + ' ms: median ' + q(v, 0.5) + ', 90% ' + q(v, 0.9) + ', max ' + q(v, 1) + ', over 5 s ' + v.filter((x) => x > 5000).length);
    }
    const never = k.filter((x) => x.listen < 0);
    console.log('    never listened: ' + never.length + (never.length ? ' (js ran in ' + never.map((x) => x.js).join(', ') + ')' : ''));
    for (const x of never.slice(0, 3)) console.log('      said: ' + JSON.stringify(x.said));
    const slow = k.filter((x) => x.listen > 3000).slice(0, 5);
    for (const x of slow) console.log('      slow: copy ' + x.copy + ' read ' + x.read + ' js ' + x.js + ' listen ' + x.listen + ' reqs ' + x.reqs.join('; '));
  }
  return rows;
}

(async function main() {
  if (WIN) {
    console.log('Defender: ' + ps('Get-MpComputerStatus | Select-Object AMRunningMode,RealTimeProtectionEnabled,OnAccessProtectionEnabled | Format-List | Out-String').replace(/\s+/g, ' '));
    console.log('exclusions: ' + ps('(Get-MpPreference).ExclusionPath -join "; "'));
    console.log('temp: ' + TEMP + ', processors: ' + os.cpus().length);
  }
  const W = 6, R = 12;
  const on = await phase('real-time scan as the runner has it', W, R);
  let off = [];
  if (WIN) {
    console.log('\nturning real-time scanning off: ' + ps('Set-MpPreference -DisableRealtimeMonitoring $true; (Get-MpComputerStatus).RealTimeProtectionEnabled'));
    off = await phase('real-time scan off', W, R);
    console.log('\nturning it back on: ' + ps('Set-MpPreference -DisableRealtimeMonitoring $false; (Get-MpComputerStatus).RealTimeProtectionEnabled'));
  }
  const never = on.concat(off).filter((x) => x.listen < 0).length;
  console.log('\n' + (never ? 0 : 1) + ' passed, ' + (never ? 1 : 0) + ' failed');
  process.exitCode = never ? 1 : 0;
})();
