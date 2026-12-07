'use strict';
// chrome-audio.js
//
// Chrome's own Web Audio and WebRTC, for a harness that compares what the
// launcher does with what a browser does (tests\test-voice-hrtf.js), or
// runs the launcher against one (tests\test-7897-overlay-ice-restart.js). It
// starts a headless Chrome of this machine's with a profile of its own in a
// temp folder, talks to it over the DevTools protocol (node's own WebSocket,
// nothing installed), runs one expression in a blank page and hands back
// what the expression's promise gave, or keeps the page open (open) for as
// many as a harness needs.
//
//   const C = require('./chrome-audio');
//   const exe = C.find();                 // null when this machine has none
//   const out = await C.evaluate(exe, '(async () => { ... })()');
//
// CHROME names a Chrome or Chromium to use instead of the usual places.

const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const url = require('url');

function find() {
  const tries = [];
  if (process.env.CHROME) { tries.push(process.env.CHROME); }
  if (os.platform() === 'win32') {
    for (const base of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
      if (base) { tries.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe')); }
    }
  } else if (os.platform() === 'darwin') {
    tries.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    tries.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/local/bin/chromium');
  }
  for (const t of tries) { if (fs.existsSync(t)) { return t; } }
  return null;
}

// On Windows, chrome.exe takes no --version: it opens a browser window and
// keeps running, which held the gate's Windows runner until the harness was
// killed at 300 s. So there the version is the one the exe's own file
// version resource carries, read by PowerShell 7 (pwsh, as every script
// runs since #5356); elsewhere --version prints it and exits.
function version(exe) {
  const r = os.platform() === 'win32'
    ? cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
      '$v = (Get-Item -LiteralPath $env:TS_CHROME_EXE).VersionInfo; $v.ProductName + \' \' + $v.ProductVersion'],
    { encoding: 'utf8', env: Object.assign({}, process.env, { TS_CHROME_EXE: exe }) })
    : cp.spawnSync(exe, ['--version'], { encoding: 'utf8' });
  return ((r.stdout || '') + (r.stderr || '')).trim();
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* Runs expression in a blank page and gives back its value (returnByValue).

   The page is a file of its own in the temp folder (page.html), opened from
   a file: address with --allow-file-access-from-files, so an expression
   reads the files it needs itself, by their fileUrl, with readText's lines
   in the page. Nothing a harness read from disk is sent over the DevTools
   socket, only the expression and the addresses in it: CodeQL counted the
   socket as a network request carrying file data (js/file-access-to-http,
   alert 334) while the harnesses read each page script in node and put its
   text in the expression.

   ms is the whole run's time, Chrome's start with it: on a runner with every
   core busy, Chrome took more than the 20 s its start once had of its own
   (gate run 41503513653), and a start that is only slow is no failure. */
async function evaluate(exe, expression, ms) {
  const limit = ms || 60000;
  const page = await open(exe, { ms: limit });
  try { return await page.evaluate(expression, Math.max(0, page.by - Date.now())); }
  finally { await page.close(); }
}

/* The same blank page, kept open for a harness that talks to it more than
   once (tests\test-7897-overlay-ice-restart.js):

     const page = await C.open(exe, { ms: 120000, args: ['--some-flag'] });
     await page.bind('tsSend', (payload) => { ... });   // window.tsSend(text) in the page
     const v = await page.evaluate('1 + 1');
     await page.close();

   ms is how long Chrome has to start; args are added to Chrome's own. */
async function open(exe, opts) {
  opts = opts || {};
  const limit = opts.ms || 60000;
  const by = Date.now() + limit;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-chrome-'));
  const blank = path.join(dir, 'page.html');
  fs.writeFileSync(blank, '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
  const chrome = cp.spawn(exe, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--allow-file-access-from-files', '--remote-debugging-port=0',
    '--user-data-dir=' + dir].concat(opts.args || [], ['about:blank']),
  { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  let browserWs = '';
  // Port zero publishes the actual endpoint. Chrome's documented stdout
  // announcement also appears on stderr; keep partial lines per stream so
  // neither fragmented output nor an unrelated line can become readiness.
  // https://developer.chrome.com/docs/automation-and-testing/debug-headless
  const pending = { stdout: '', stderr: '' };
  function output(channel, data) {
    said += data;
    pending[channel] += data;
    let end;
    while ((end = pending[channel].indexOf('\n')) >= 0) {
      const line = pending[channel].slice(0, end).trim();
      pending[channel] = pending[channel].slice(end + 1);
      const match = /^DevTools listening on (ws:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):([0-9]+)\/devtools\/browser\/[a-z0-9-]+)$/i.exec(line);
      if (!browserWs && match && Number(match[2]) >= 1 && Number(match[2]) <= 65535) { browserWs = match[1]; }
    }
  }
  chrome.stdout.on('data', (d) => output('stdout', d));
  chrome.stderr.on('data', (d) => output('stderr', d));
  const exited = new Promise((ok) => { if (chrome.exitCode !== null) { ok(); } else { chrome.once('exit', ok); } });
  let ws = null;
  let closed = false;
  async function shut() {
    if (closed) { return; }
    closed = true;
    if (ws) { try { ws.close(); } catch (e) { /* closing anyway */ } }
    try { await close(chrome, exited, browserWs, dir); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  try {
    while (!browserWs) {
      if (Date.now() > by) { throw new Error('Chrome did not open its DevTools port in ' + Math.round(limit / 1000) + ' s. It said:\n' + said); }
      if (chrome.exitCode !== null) { throw new Error('Chrome stopped (exit ' + chrome.exitCode + '). It said:\n' + said); }
      await sleep(50);
    }
    const list = await (await fetch('http://' + new URL(browserWs).host + '/json/list')).json();
    const target = list.find((t) => t.type === 'page');
    if (!target) { throw new Error('Chrome has no page to run in'); }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('no DevTools socket')); });
  } catch (e) {
    await shut();
    throw e;
  }
  let id = 0;
  const waits = new Map();
  // What the page calls back, found by comparing names, never by looking a
  // name Chrome sent up as a key: the socket's text picks no function.
  const bindings = [];
  // A load that comes before its navigation's own answer is kept until asked.
  const loads = new Set();
  let loadWait = null;
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Page.lifecycleEvent' && m.params.name === 'load') {
      loads.add(m.params.loaderId);
      if (loadWait && loadWait.loader === m.params.loaderId) { const w = loadWait; loadWait = null; w.ok(); }
      return;
    }
    if (m.method === 'Runtime.bindingCalled') {
      for (const b of bindings) { if (b.name === m.params.name) { b.fn(m.params.payload); } }
      return;
    }
    const w = waits.get(m.id);
    if (!w) { return; }
    waits.delete(m.id);
    if (m.error) { w.bad(new Error(JSON.stringify(m.error))); } else { w.ok(m.result); }
  };
  function call(method, params, ms) {
    const n = ++id;
    return new Promise((ok, bad) => {
      const late = setTimeout(() => { waits.delete(n); bad(new Error('Chrome gave no answer to ' + method + ' in ' + Math.round((ms || limit) / 1000) + ' s')); }, ms || limit);
      waits.set(n, { ok: (r) => { clearTimeout(late); ok(r); }, bad: (e) => { clearTimeout(late); bad(e); } });
      ws.send(JSON.stringify({ id: n, method: method, params: params || {} }));
    });
  }
  try {
    await call('Page.enable');
    await call('Page.setLifecycleEventsEnabled', { enabled: true });
    const went = await call('Page.navigate', { url: fileUrl(blank) });
    if (went.errorText) { throw new Error('Chrome did not open its page: ' + went.errorText); }
    if (!loads.has(went.loaderId)) {
      await new Promise((ok, bad) => {
        const late = setTimeout(() => { loadWait = null; bad(new Error('Chrome did not load its page in ' + Math.round(limit / 1000) + ' s')); }, Math.max(0, by - Date.now()));
        loadWait = { loader: went.loaderId, ok: () => { clearTimeout(late); ok(); } };
      });
    }
  } catch (e) {
    await shut();
    throw e;
  }
  return {
    by: by,
    said: () => said,
    evaluate: async function (expression, ms) {
      const r = await call('Runtime.evaluate', { expression: expression, awaitPromise: true, returnByValue: true }, ms);
      if (r.exceptionDetails) { throw new Error('the page threw: ' + JSON.stringify(r.exceptionDetails)); }
      return r.result.value;
    },
    bind: async function (name, fn) {
      bindings.push({ name: name, fn: fn });
      await call('Runtime.enable');
      await call('Runtime.addBinding', { name: name });
    },
    close: shut
  };
}

/* Ends Chrome and every process it started on the profile in dir, so the
   folder can go. Killing the browser process alone left its children
   holding files in the profile on Windows, and deleting it then failed
   with EPERM (merge queue run 41506188065). So Chrome is asked to close
   (Browser.close) when DevTools is up, killed only when it is not, and on
   Windows the folder waits until no process that names it is left. Named by
   its own name, ts-chrome- and six letters, the same in a short path and a
   long one. */
async function close(chrome, exited, browserWs, dir) {
  let asked = false;
  if (browserWs && chrome.exitCode === null) {
    try {
      const ws = new WebSocket(browserWs);
      await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('no browser socket')); });
      ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
      asked = true;
    } catch (e) { asked = false; }
  }
  if (!asked) { chrome.kill(); }
  await exited;
  if (os.platform() !== 'win32') { return; }
  const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
    '$d = $env:TS_CHROME_DIR; $ids = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) } | ForEach-Object { $_.ProcessId }); ' +
    'if ($ids.Count) { Wait-Process -Id $ids -Timeout 60 -ErrorAction SilentlyContinue }; ' +
    '$left = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) }); ' +
    'if ($left.Count) { \'still running on the profile: \' + (($left | ForEach-Object { $_.Name + \' \' + $_.ProcessId }) -join \', \'); exit 1 }'],
  { encoding: 'utf8', env: Object.assign({}, process.env, { TS_CHROME_DIR: path.basename(dir) }) });
  if (r.status !== 0) { throw new Error('Chrome left processes on its profile after it closed: ' + ((r.stdout || '') + (r.stderr || '')).trim()); }
}

/* The address a page in evaluate reads a file at. */
function fileUrl(file) {
  return url.pathToFileURL(path.resolve(file)).href;
}

/* The page's side of fileUrl: put this in an expression and call
   readText(address) for the file's text, with any CR taken out, as the
   harnesses read their sources. A file that cannot be read throws. */
const readText = 'function readText(address) {' +
  ' var x = new XMLHttpRequest(); x.open("GET", address, false); x.send();' +
  ' if (x.status !== 0 && x.status !== 200 || !x.responseText) { throw new Error("the page could not read " + address); }' +
  ' return x.responseText.split(String.fromCharCode(13)).join(""); }';

module.exports = { find: find, version: version, evaluate: evaluate, open: open, fileUrl: fileUrl, readText: readText };
