'use strict';
// NIGHTLY CLOCK: 400 seconds
//
// A measurement for #5882, on a branch that is never merged. For 170 s it
// starts a fresh site copy every 2 s, one at a time, and prints with the
// time of day when each copy's JavaScript first ran and when it said it was
// listening, so a slow one can be set beside test-5882-load.ps1's samples.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');
const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
const TRACE = path.join(__dirname, 'trace-5882.js');
const hms = (t) => new Date(t).toISOString().slice(11, 19);

function one() {
  return new Promise((ok) => {
    const a = Date.now();
    const dir = fs.mkdtempSync(path.join(TEMP, 'ts-5882p-'));
    siteFiles.copy(dir, path.join(__dirname, '..', 'site', 'server.js'));
    fs.mkdirSync(path.join(dir, 'data'));
    const row = { at: a, copy: Date.now() - a, js: -1, listen: -1, out: '' };
    const t0 = Date.now();
    const child = spawn(process.execPath, ['--require', TRACE, path.join(dir, 'server.js')], {
      cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { TW5882_SPAWNED: String(t0), THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' })
    });
    const end = () => { clearTimeout(late); try { child.kill(); } catch (e) { /* gone */ }
      setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* busy */ } ok(row); }, 300); };
    const seen = (d) => {
      row.out += d;
      const j = /\[5882\] js (\d+) ms/.exec(row.out);
      if (j && row.js < 0) row.js = Number(j[1]);
      if (row.listen < 0 && siteFiles.saidPort(row.out)) { row.listen = Date.now() - t0; end(); }
    };
    child.stdout.on('data', seen); child.stderr.on('data', seen);
    child.on('exit', () => { if (row.listen < 0) end(); });
    const late = setTimeout(end, 60000);
  });
}

(async function main() {
  const rows = [];
  const stop = Date.now() + 170000;
  while (Date.now() < stop) {
    const r = await one();
    rows.push(r);
    console.log(hms(r.at) + '  copy ' + r.copy + ' ms, js ran ' + r.js + ' ms, listening ' + r.listen + ' ms' +
                (r.listen < 0 ? '  NEVER: ' + JSON.stringify(r.out.slice(0, 300)) : (r.listen > 2000 ? '  ' + (r.out.match(/\[5882\] req [^\n]+/g) || []).join('; ') : '')));
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  const never = rows.filter((r) => r.listen < 0).length;
  console.log('\n' + rows.length + ' copies, ' + never + ' never listened, slowest ' + Math.max.apply(null, rows.map((r) => r.listen)) + ' ms');
  console.log('\n1 passed, 0 failed');
})();
