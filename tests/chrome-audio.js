'use strict';
// chrome-audio.js
//
// Chrome's own Web Audio, for a harness that compares what the launcher does
// with what the voice page did in a browser (tests\test-voice-hrtf.js). It
// starts a headless Chrome of this machine's with a profile of its own in a
// temp folder, talks to it over the DevTools protocol (node's own WebSocket,
// nothing installed), runs one expression in a blank page and hands back
// what the expression's promise gave.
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
    { encoding: 'utf8', windowsHide: true, env: Object.assign({}, process.env, { TS_CHROME_EXE: exe }) })
    : cp.spawnSync(exe, ['--version'], { encoding: 'utf8', windowsHide: true });
  return ((r.stdout || '') + (r.stderr || '')).trim();
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Startup and shutdown are outside the page's request loop. Give grouped
// runs a bound there too, including a browser that accepted Browser.close
// but never exited. Other harnesses keep their existing lifetime.
async function within(work, ms, what) {
  if (ms === undefined) return work;
  let timer;
  const expired = new Promise((_, bad) => {
    timer = setTimeout(() => bad(new Error('Chrome timed out ' + what)), Math.max(0, ms));
  });
  try { return await Promise.race([work, expired]); }
  finally { clearTimeout(timer); }
}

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
   (gate run 41503513653), and a start that is only slow is no failure.

   --disable-updater-scheduler: 19 s after it starts, Chrome on Windows wakes
   its installed updater (updater.exe --wake-all), which runs on after Chrome
   has closed, so a harness longer than that left processes running (#5438).
   With the switch Chrome never schedules it
   (chrome/browser/chrome_browser_main.cc, PreCreateMainMessageLoop).

   seen, when a harness gives it, is { width, height }: the window's size, and
   what the page's window.shownAt(points) needs. That hands an expression the
   colour [r, g, b] the screen shows at each [x, y], off a screenshot, which is
   the only way to know that nothing is painted over a place. */
function evaluate(exe, expression, ms, seen) {
  return evaluatePage(exe, expression, ms, seen);
}

// #11080. Keep one page and evaluate a finite list, in order. Only a
// completed group buys time for the next one. The overall clock includes
// startup and cannot be extended by progress, messages or diagnostics.
async function evaluateGroups(exe, groups, perGroupMs, totalMs) {
  if (!Array.isArray(groups) || !groups.length || !groups.every(s => typeof s === 'string') ||
      !Number.isSafeInteger(perGroupMs) || perGroupMs <= 0 || !Number.isSafeInteger(totalMs) || totalMs <= 0) {
    throw new Error('Chrome needs expressions and positive group and total time limits');
  }
  return evaluatePage(exe, null, perGroupMs, null, { groups, totalMs });
}

async function evaluatePage(exe, expression, ms, seen, series) {
  const limit = ms || 60000;
  const start = Date.now();
  const end = start + (series ? series.totalMs : limit);
  let by = Math.min(start + limit, end);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-chrome-'));
  const blank = path.join(dir, 'page.html');
  fs.writeFileSync(blank, '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
  const chrome = cp.spawn(exe, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0',
    '--disable-updater-scheduler', '--user-data-dir=' + dir, '--no-startup-window'],
  { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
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
  try {
    while (!browserWs) {
      if (Date.now() > by) { throw new Error('Chrome did not open its DevTools port in ' + Math.round(limit / 1000) + ' s. It said:\n' + said); }
      if (chrome.exitCode !== null) { throw new Error('Chrome stopped (exit ' + chrome.exitCode + '). It said:\n' + said); }
      await sleep(50);
    }
    // Chrome says it listens before it has opened the page it was started
    // with, so this asks for one of its own and runs in that.
    const remaining = () => series ? by - Date.now() : undefined;
    const request = series ? new AbortController() : null;
    let page;
    try {
      const open = fetch('http://' + new URL(browserWs).host + '/json/new?about:blank',
        { method: 'PUT', signal: request?.signal }).then(r => r.json());
      page = await within(open, remaining(), 'creating its page');
    } catch (error) {
      request?.abort();
      throw error;
    }
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    try {
      const connected = new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('no DevTools socket')); });
      await within(connected, remaining(), 'opening its DevTools socket');
    } catch (error) {
      ws.close();
      throw error;
    }
    // One thing waited for at a time: the answer to a call, by its id, or
    // the load of the navigation that call started, by its loader id. A load
    // that comes before the navigation's own answer is kept until asked.
    let waiting = null;
    let last = 0;
    const loads = new Set();
    function settle(w, error, result) { waiting = null; if (error) { w.bad(error); } else { w.ok(result); } }
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      // A busy event loop can deliver a reply before an overdue timer.
      if (series && waiting && Date.now() >= by) { expire(); return; }
      if (m.method === 'Page.lifecycleEvent' && m.params.name === 'load') {
        loads.add(m.params.loaderId);
        if (waiting && waiting.loader === m.params.loaderId) { settle(waiting, null, m.params); }
        return;
      }
      if (waiting && m.id !== undefined && m.id === waiting.id) {
        settle(waiting, m.error ? new Error(JSON.stringify(m.error)) : null, m.result);
      }
    };
    let group = 0;
    async function expire() {
      const w = waiting;
      if (!w) { return; }
      waiting = null; // an answer from here on is too late
      const which = group ? ' group ' + group + ' of ' + series.groups.length : '';
      const budget = series && by === end ? Math.round(series.totalMs / 1000) + ' s overall' : Math.round(limit / 1000) + ' s';
      const state = await stillRuns(page.webSocketDebuggerUrl);
      w.bad(new Error('Chrome gave no answer to ' + w.what + which + ' in ' + budget + '. ' + state + ' It said:\n' + said));
    }
    let late = setTimeout(expire, Math.max(0, by - Date.now()));
    const call = (method, params) => new Promise((ok, bad) => {
      waiting = { id: ++last, what: method, ok: ok, bad: bad };
      ws.send(JSON.stringify({ id: last, method: method, params: params || {} }));
    });
    let value;
    try {
      await call('Page.enable');
      await call('Page.setLifecycleEventsEnabled', { enabled: true });
      const went = await call('Page.navigate', { url: fileUrl(blank) });
      if (went.errorText) { throw new Error('Chrome did not open its page: ' + went.errorText); }
      if (!loads.has(went.loaderId)) {
        await new Promise((ok, bad) => { waiting = { loader: went.loaderId, what: 'the load of its page', ok: ok, bad: bad }; });
      }
      const run = async (text) => {
        const r = await call('Runtime.evaluate', { expression: text, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) { throw new Error('the page threw: ' + JSON.stringify(r.exceptionDetails)); }
        return r.result.value;
      };
      if (series) {
        value = [];
        for (const text of series.groups) {
          ++group;
          if (group > 1) {
            clearTimeout(late);
            const now = Date.now();
            if (now >= end) throw new Error('Chrome ran out of time before group ' + group + ' of ' + series.groups.length);
            by = Math.min(now + limit, end);
            late = setTimeout(expire, by - now);
          }
          value.push(await run(text));
        }
      } else if (seen) {
        await call('Emulation.setDeviceMetricsOverride', { width: seen.width, height: seen.height, deviceScaleFactor: 1, mobile: false });
        // One thing is waited for at a time, so the expression stops where it
        // asks for a picture and goes on once it is handed one.
        await run('window.shownAt = (points) => new Promise((ok, bad) => { window.__asked({ points, ok, bad }); }); ' +
          'window.__next = () => new Promise((ok) => { window.__asked = (a) => { window.__ask = a; ok(true); }; window.__over = () => ok(false); }); ' +
          'window.__step = window.__next(); 0');
        await run('window.__done = (0, eval)(' + JSON.stringify(expression) + '); Promise.resolve(window.__done).then(() => window.__over(), () => window.__over()); 0');
        while (await run('window.__step')) {
          const shot = await call('Page.captureScreenshot', { format: 'png' });
          await run('window.__step = window.__next(); (' + coloursAt + ')(' + JSON.stringify(shot.data) + ', window.__ask); 0');
        }
        value = await run('window.__done');
      } else {
        value = await run(expression);
      }
    } finally {
      clearTimeout(late);
      ws.close();
    }
    return value;
  } finally {
    await close(chrome, exited, browserWs, dir, !!series);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/* What a page that gave no answer is doing, asked over a connection of its
   own: a page that still runs script waits for something its expression
   started, and one that does not is stopped itself (#9986). */
async function stillRuns(pageWs) {
  let ws = null, over = null;
  const answer = new Promise((ok, bad) => {
    over = setTimeout(() => ok(null), 5000);
    ws = new WebSocket(pageWs);
    ws.onerror = () => bad(new Error('no DevTools socket'));
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true,
      expression: 'document.readyState + ", " + document.visibilityState + ", " + Math.round(performance.now()) + " ms old"' } }));
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id === 1) { ok(m); } };
  });
  try {
    const m = await answer;
    if (!m) { return 'Asked again, the page ran no script for 5 s.'; }
    return 'Asked again, the page still runs script (' + (m.result && m.result.result ? m.result.result.value : JSON.stringify(m.error)) + ').';
  } catch (e) {
    return 'The page could not be asked again: ' + e.message + '.';
  } finally {
    clearTimeout(over);
    if (ws) { ws.close(); }
  }
}

/* Ends Chrome and every process it started on the profile in dir, so the
   folder can go. Killing the browser process alone left its children
   holding files in the profile on Windows, and deleting it then failed
   with EPERM (merge queue run 41506188065). So Chrome is asked to close
   (Browser.close) when DevTools is up, killed only when it is not, and on
   Windows the folder waits until no process that names it is left. Named by
   its own name, ts-chrome- and six letters, the same in a short path and a
   long one. */
async function close(chrome, exited, browserWs, dir, grouped) {
  const by = Date.now() + 5000;
  let asked = false;
  if (browserWs && chrome.exitCode === null) {
    let ws;
    try {
      ws = new WebSocket(browserWs);
      const connected = new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('no browser socket')); });
      await within(connected, grouped ? by - Date.now() : undefined, 'opening its shutdown socket');
      ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
      asked = true;
      if (grouped) await within(exited, by - Date.now(), 'closing');
    } catch (e) { if (ws) ws.close(); asked = false; }
  }
  if (!asked) { if (grouped) chrome.kill('SIGKILL'); else chrome.kill(); }
  await exited;
  if (os.platform() !== 'win32') { return; }
  const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
    '$d = $env:TS_CHROME_DIR; $ids = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) } | ForEach-Object { $_.ProcessId }); ' +
    'if ($ids.Count) { Wait-Process -Id $ids -Timeout 60 -ErrorAction SilentlyContinue }; ' +
    '$left = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) }); ' +
    'if ($left.Count) { \'still running on the profile: \' + (($left | ForEach-Object { $_.Name + \' \' + $_.ProcessId }) -join \', \'); exit 1 }'],
  { encoding: 'utf8', windowsHide: true, env: Object.assign({}, process.env, { TS_CHROME_DIR: path.basename(dir) }) });
  if (r.status !== 0) { throw new Error('Chrome left processes on its profile after it closed: ' + ((r.stdout || '') + (r.stderr || '')).trim()); }
}

/* In the page: the colours of a screenshot at the points an expression asked for. */
function coloursAt(png, ask) {
  const picture = new Image();
  picture.onerror = () => ask.bad(new Error('the screenshot could not be read'));
  picture.onload = () => {
    const c = document.createElement('canvas');
    c.width = picture.width; c.height = picture.height;
    const at = c.getContext('2d');
    at.drawImage(picture, 0, 0);
    ask.ok(ask.points.map((p) => Array.from(at.getImageData(Math.round(p[0]), Math.round(p[1]), 1, 1).data).slice(0, 3)));
  };
  picture.src = 'data:image/png;base64,' + png;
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

module.exports = { find: find, version: version, evaluate: evaluate, evaluateGroups, fileUrl: fileUrl, readText: readText };
