'use strict';
// Drive the actual helper with owned-process/DevTools doubles, never a browser
// or a real profile. Stream readiness must not consult DevToolsActivePort.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const source = fs.readFileSync(path.join(__dirname, 'chrome-audio.js'), 'utf8');
let pass = 0, fail = 0;
function yes(name, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (ok) pass++; else fail++; }

async function run(options = {}) {
  const trace = { reads: 0, exists: 0, fetch: [], sockets: [], close: 0, kill: 0, removed: [], waits: [], partialFetch: false, written: [], calls: [] };
  let now = 0;
  const child = new EventEmitter();
  child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.exitCode = null;
  child.finish = (code) => { if (child.exitCode === null) { child.exitCode = code; child.emit('exit', code); } };
  child.kill = () => { trace.kill++; child.finish(-1); };
  const fakeFs = {
    mkdtempSync(prefix) { trace.dir = prefix + 'OWNED1'; return trace.dir; },
    existsSync(file) { if (file.endsWith('DevToolsActivePort')) trace.exists++; return !!options.busy; },
    readFileSync() { trace.reads++; const e = Error('profile is busy'); e.code = 'EBUSY'; throw e; },
    rmSync(dir, flags) { trace.removed.push({ dir, flags }); },
    writeFileSync(file, text) { trace.written.push({ file, text }); },
  };
  const fakeCp = {
    spawn(exe, args, config) {
      trace.exe = exe; trace.args = args; trace.stdio = config.stdio;
      queueMicrotask(() => {
        for (const [channel, chunk] of options.chunks || []) {
          child[channel].write(Buffer.from(chunk));
          if (!chunk.includes('\n') && trace.fetch.length) trace.partialFetch = true;
        }
        if (options.exit !== undefined) child.finish(options.exit);
      });
      return child;
    },
    spawnSync(exe, args, config) { trace.waits.push({ exe, args, env: config.env }); return { status: 0, stdout: '', stderr: '' }; },
  };
  class Socket {
    constructor(url) {
      this.url = url;
      trace.sockets.push(url);
      if (options.stallSocket && url.includes('/page/')) return;
      queueMicrotask(() => { if (this.onopen) this.onopen(); });
    }
    send(text) {
      const request = JSON.parse(text);
      if (request.method === 'Browser.close') { trace.close++; if (!options.stallClose) child.finish(0); return; }
      trace.calls.push(request);
      const answer = (m) => queueMicrotask(() => this.onmessage({ data: JSON.stringify(m) }));
      // The page's load comes before or after the navigation's own answer.
      if (request.method === 'Page.navigate') {
        const load = { method: 'Page.lifecycleEvent', params: { frameId: 'F', loaderId: 'L1', name: 'load' } };
        if (options.loadFirst) { answer(load); answer({ id: request.id, result: { frameId: 'F', loaderId: 'L1' } }); }
        else { answer({ id: request.id, result: { frameId: 'F', loaderId: 'L1' } }); answer({ method: 'Page.lifecycleEvent', params: { frameId: 'F', loaderId: 'L0', name: 'load' } }); answer(load); }
      }
      else if (request.method === 'Runtime.evaluate' && options.silent && request.params.expression === 'audio-expression') return;
      else if (request.method === 'Runtime.evaluate' && options.silent === 'page') return;
      else if (request.method === 'Runtime.evaluate' && options.groups && options.groups.includes(request.params.expression)) {
        const at = options.groups.indexOf(request.params.expression);
        const elapsed = options.times[at];
        if (elapsed === null) return;
        // Deliver the reply before Node's timer callback, even when the
        // deadline passed while it was busy processing the previous reply.
        now += elapsed;
        if (at === options.throws) answer({ id: request.id, result: { exceptionDetails: { text: 'layout failed' } } });
        else answer({ id: request.id, result: { result: { value: 'measured ' + at } } });
      }
      else if (request.method === 'Runtime.evaluate') answer({ id: request.id, result: { result: { value: 'rendered' } } });
      else answer({ id: request.id, result: {} });
    }
    close() {}
  }
  const sandbox = {
    module: { exports: {} }, URL, Buffer, AbortController,
    require(name) { return { fs: fakeFs, os: { tmpdir: () => '/owned-temp', platform: () => options.windows ? 'win32' : 'linux' }, path, child_process: fakeCp, url: require('url') }[name]; },
    process: { env: {} }, Date: { now: () => now }, WebSocket: Socket,
    setTimeout(fn, ms) { return setTimeout(() => { now += options.advance || ms; fn(); }, 0); }, clearTimeout,
    async fetch(url, how) {
      trace.fetch.push(how && how.method + ' ' + url);
      if (options.stallPage) return new Promise((_, bad) => {
        how.signal.addEventListener('abort', () => { trace.aborted = true; bad(new Error('cancelled')); });
      });
      return { json: async () => ({ type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/owned' }) };
    },
  };
  vm.runInNewContext(source, sandbox, { filename: 'actual-chrome-audio.js' });
  let value, error;
  const C = sandbox.module.exports;
  try {
    value = options.groups
      ? await C.evaluateGroups('owned-chrome', options.groups, 180000, 225000)
      : await C.evaluate('owned-chrome', 'audio-expression', options.ms);
  }
  catch (e) { error = e; }
  return { value, error, trace, now };
}
const endpoint = 'ws://127.0.0.1:9222/devtools/browser/owned-123';
(async () => {
  for (const channel of ['stdout', 'stderr']) {
    const r = await run({ chunks: [[channel, 'unrelated startup noise\nDevTools list'], [channel, 'ening on ' + endpoint.slice(0, 24)], [channel, endpoint.slice(24) + '\r\n']] });
    yes(channel + ' fragmented complete announcement reaches actual evaluation', r.value === 'rendered' && !r.error && !r.trace.partialFetch);
    yes(channel + ' readiness uses its loopback endpoint and owned Browser.close', r.trace.fetch.join() === 'PUT http://127.0.0.1:9222/json/new?about:blank' && r.trace.sockets.includes(endpoint) && r.trace.close === 1 && r.trace.kill === 0);
    yes(channel + ' cleanup removes only the owned profile after exit', r.trace.removed.length === 1 && r.trace.removed[0].dir === r.trace.dir && r.trace.removed[0].flags.recursive && r.trace.removed[0].flags.force);
  }
  const busy = await run({ busy: true, windows: true, chunks: [['stderr', 'DevTools listening on ' + endpoint + '\n']] });
  yes('a busy profile readiness file is never consulted', busy.value === 'rendered' && busy.trace.reads === 0 && busy.trace.exists === 0);
  yes('existing Chrome flags and owned-profile wait remain in use', busy.trace.args.join('|') === ['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--no-default-browser-check','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--disable-updater-scheduler','--user-data-dir=' + busy.trace.dir,'--no-startup-window'].join('|') && busy.trace.waits.length === 1 && busy.trace.waits[0].env.TS_CHROME_DIR === path.basename(busy.trace.dir));
  // #5438: 19 s after it starts, Chrome wakes its own updater, which outlives
  // it and is no part of the owned profile.
  yes('Chrome is started with its updater left asleep', busy.trace.args.includes('--disable-updater-scheduler'));
  // Alert 334: the page is a file in the owned folder, opened before the
  // expression runs, so a harness's page reads its own files and nothing
  // read from disk is sent over the socket.
  const page = require('url').pathToFileURL(path.resolve(busy.trace.dir, 'page.html')).href;
  yes('the page is written in the owned folder', busy.trace.written.length === 1 && busy.trace.written[0].file === path.join(busy.trace.dir, 'page.html') && /<body><\/body>/.test(busy.trace.written[0].text));
  const order = busy.trace.calls.map((c) => c.method).join('|');
  yes('the page is opened from its file address and has loaded before the expression runs (' + order + ')',
    order === 'Page.enable|Page.setLifecycleEventsEnabled|Page.navigate|Runtime.evaluate' &&
    busy.trace.calls[2].params.url === page && busy.trace.calls[3].params.expression === 'audio-expression');
  const early = await run({ loadFirst: true, chunks: [['stderr', 'DevTools listening on ' + endpoint + '\n']] });
  yes('a load that comes before the navigation\'s answer is not waited for again', early.value === 'rendered' && !early.error);
  // #11080. Only a complete answer advances the clock. The diagnostic on
  // another socket can succeed even when the layout promise never resolves.
  const groups = ['first', 'second', 'third'];
  const series = (times, extra) => run({ groups, times, ...extra, chunks: [['stderr', 'DevTools listening on ' + endpoint + '\n']] });
  const sent = r => r.trace.calls.filter(c => c.method === 'Runtime.evaluate' && groups.includes(c.params.expression))
    .map(c => c.params.expression).join();
  const slow = await series([90000, 90000, 20000]);
  yes('three completed groups can outlast a single call without opening another page or losing results',
    !slow.error && slow.value.join() === 'measured 0,measured 1,measured 2' && sent(slow) === groups.join() &&
    slow.trace.fetch.length === 1 && slow.trace.close === 1 && slow.trace.removed.length === 1);
  const stuck = await series([10000, null, 2000]);
  yes('a stalled second group still fails on its own deadline even when the page responds to diagnostics',
    !!stuck.error && /Runtime\.evaluate.*2 of 3/.test(stuck.error.message) && /still runs script/.test(stuck.error.message) &&
    stuck.now === 190050 && sent(stuck) === 'first,second' && stuck.trace.close === 1 && stuck.trace.removed.length === 1);
  const total = await series([130000, 80000, null]);
  yes('successive groups cannot extend the overall deadline',
    !!total.error && /3 of 3/.test(total.error.message) && total.now === 225000 && total.trace.close === 1);
  const late = await series([180010, 0, 0]);
  yes('a late answer does not start the next group even if the timer has not fired',
    !!late.error && sent(late) === 'first' && late.trace.removed.length === 1);
  const threw = await series([1000, 1000, 1000], { throws: 1 });
  yes('a page exception aborts that share with the original cause and cleans up',
    !!threw.error && /layout failed/.test(threw.error.message) && sent(threw) === 'first,second' && threw.trace.close === 1);
  const pageStall = await series([], { stallPage: true });
  yes('an unresponsive new page is cancelled inside the first budget',
    !!pageStall.error && pageStall.trace.aborted && pageStall.now === 180000 && !sent(pageStall) && pageStall.trace.close === 1);
  const socketStall = await series([], { stallSocket: true });
  yes('a stalled page connection never starts measurements or exceeds the first budget',
    !!socketStall.error && socketStall.now === 180000 && !sent(socketStall) && socketStall.trace.close === 1);
  const frozen = await series([null], { stallClose: true });
  yes('an unresponsive browser is stopped when even its close request stalls',
    !!frozen.error && /1 of 3/.test(frozen.error.message) && frozen.now === 185000 &&
    frozen.trace.kill === 1 && frozen.trace.close === 1 && frozen.trace.removed.length === 1);
  // The 10 standard sizes and 64 setting combinations currently make
  // uneven shares. Run the real scheduling and assembly with a fake page.
  const measure = require('./fixtures/menu-measurements');
  const views = Array.from({ length: 74 }, (_, i) => [1000 + i, 720, 980, 0, 13, 85]);
  const prepare = 'window.prepare();';
  let pages = 0, starts = 0;
  const measured = [], sizes = [];
  function fakePage(expressions) {
    pages++;
    const context = vm.createContext({ window: { prepare() {
      starts++;
      this.measureMenus = batch => {
        sizes.push(batch.length);
        return batch.map(at => { measured.push(at[0]); return { at }; });
      };
    } } });
    return expressions.map(js => vm.runInContext(js, context));
  }
  const rows = await measure(views, prepare, fakePage);
  yes('three browsers prepare once each and measure four views at a time, including the short last groups',
    starts === 3 && pages === 3 && sizes.length === 20 && Math.max(...sizes) === 4 && sizes.filter(n => n === 1).length === 2);
  yes('all 74 screen settings run exactly once and return in the order needed for comparison',
    measured.length === views.length && new Set(measured).size === views.length &&
    JSON.stringify(rows.map(row => row.at)) === JSON.stringify(views));
  for (const [what, change] of [
    ['a missing group', data => data.pop()],
    ['a missing row', data => data[0].pop()],
    ['a repeated row', data => { data[0][1] = data[0][0]; }],
  ]) {
    let error;
    try {
      await measure(views, prepare, expressions => { const data = fakePage(expressions); change(data); return data; });
    } catch (e) { error = e; }
    yes(what + ' fails the menu check instead of shrinking its coverage', !!error && /menu layout/.test(error.message));
  }
  // #9986: a question Chrome leaves unanswered is named, with whether the page
  // itself still runs script.
  for (const [silent, says] of [['expression', /still runs script \(rendered\)/], ['page', /ran no script for 5 s/]]) {
    const r = await run({ silent: silent, chunks: [['stderr', 'DevTools listening on ' + endpoint + '\n']] });
    yes('no answer to the expression is said, and that the ' + (silent === 'page' ? 'page is stopped' : 'page still runs'),
      !!r.error && /no answer to Runtime\.evaluate in 60 s/.test(r.error.message) && says.test(r.error.message) && r.trace.close === 1 && r.trace.removed.length === 1);
  }
  const C = require('./chrome-audio.js');
  yes('fileUrl names a file by its file: address', C.fileUrl(__filename) === require('url').pathToFileURL(__filename).href);
  yes('readText is a page function that reads by address and takes CR out', /^function readText\(address\)/.test(C.readText) && /XMLHttpRequest/.test(C.readText) && /fromCharCode\(13\)/.test(C.readText));
  for (const [host, port] of [['127.0.0.1', 1], ['localhost', 80], ['[::1]', 65535]]) {
    const url = 'ws://' + host + ':' + port + '/devtools/browser/owned';
    const r = await run({ chunks: [['stdout', 'DevTools listening on ' + url + '\n']] });
    yes('valid explicit loopback endpoint ' + host + ':' + port, r.value === 'rendered' && r.trace.fetch.join() === 'PUT http://' + new URL(url).host + '/json/new?about:blank');
  }
  for (const url of ['ws://192.0.2.1:9222/devtools/browser/owned', 'ws://127.0.0.1:0/devtools/browser/owned', 'ws://127.0.0.1:65536/devtools/browser/owned', 'ws://127.0.0.1:9222/devtools/page/owned']) {
    const r = await run({ advance: 60001, chunks: [['stderr', 'DevTools listening on ' + url + '\n']] });
    yes('invalid announcement cannot create readiness: ' + url, !!r.error && /did not open.*60 s/.test(r.error.message) && r.trace.fetch.length === 0);
  }
  const partial = await run({ advance: 60001, chunks: [['stderr', 'DevTools listening on ' + endpoint]] });
  yes('a line fragment without its terminator is not a complete announcement', !!partial.error && partial.trace.fetch.length === 0);
  const mixed = await run({ advance: 60001, chunks: [['stdout', 'DevTools listening on ws://127.0.0.1:9222/devtools/browser/'], ['stderr', 'owned\n']] });
  yes('fragments on separate channels cannot be joined into an endpoint', !!mixed.error && mixed.trace.fetch.length === 0);
  const missing = await run({ advance: 60001, chunks: [['stdout', 'noise only\n'], ['stderr', 'startup diagnostic\n']] });
  yes('missing announcement retains the original 60-second budget and diagnostics', !!missing.error && /60 s/.test(missing.error.message) && /startup diagnostic/.test(missing.error.message) && missing.trace.kill === 1 && missing.trace.removed.length === 1);
  const exited = await run({ exit: 7, chunks: [['stderr', 'startup refused\n']] });
  yes('early process exit still fails and cleans its profile', !!exited.error && /stopped \(exit 7\)/.test(exited.error.message) && /startup refused/.test(exited.error.message) && exited.trace.removed.length === 1);
  const limited = await run({ ms: 75 });
  yes('an explicit smaller whole-run budget is preserved', !!limited.error && limited.now === 100 && limited.trace.fetch.length === 0);
})().catch(e => { fail++; console.log('FAIL  the harness itself: ' + e.stack); }).finally(() => {
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0;
});
