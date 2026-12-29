'use strict';

// node tests/test-10949-saved-start.js
// Scratch files only. A fake process, clock and HTTP client stand in for
// the limited scheduled task's child and its manifest listener.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../tools/DeployAgent/SavedStart.js');

const BLOB = 'a'.repeat(40), TREE = 'b'.repeat(40), NONCE = 'c'.repeat(32);
const URI = 'mongodb://trial:' + 'd'.repeat(64) +
  '@127.0.0.1:27017/thornswood-trial?authSource=thornswood-trial&directConnection=true';
const SECRET = 'an unpublishable player name';
let passed = 0;

class Pipe extends EventEmitter {
  setEncoding(encoding) { assert.equal(encoding, 'utf8'); }
  write(s) { this.emit('data', s); }
  end() { this.emit('end'); }
}

async function scenario(label, want, options = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-saved-start-'));
  const cwd = path.join(home, 'run'), root = path.join(cwd, 'server');
  const data = path.join(root, 'data'), plugins = path.join(home, 'plugins');
  const entry = path.join(root, 'dist_back', 'skymp5-server.js');
  const out = path.join(cwd, 'result.json'), stop = path.join(data, 'stop.json');
  const file = Boolean(options.file);
  const plan = { schema: 1, nonce: NONCE, blob: BLOB, tree: options.noTree ? '' : TREE,
    driver: file ? 'file' : 'mongodb', count: 2, ...options.plan };
  const manifest = JSON.stringify({ versionMajor: 1, loadOrder: ['Skyrim.esm', 'Test.esl'],
    mods: [{ filename: 'Skyrim.esm' }], light: [{ filename: 'Test.esl' }] });
  const settings = {
    listenHost: '127.0.0.1', uiListenHost: '127.0.0.1', port: 7900, thornswoodVoicePort: 7902,
    thornswoodRequirePass: false, password: 'e'.repeat(32), master: '', offlineMode: true,
    privDir: 'private', dataDir: 'data', databaseDriver: file ? 'file' : 'mongodb',
    ...(file ? { databaseName: 'world' } : { databaseName: 'thornswood-trial', databaseUriFile: 'trial.uri' }),
    loadOrder: ['Skyrim.esm', 'Test.esl'].map(name => path.join(plugins, name)),
    archives: [path.join(plugins, 'Skyrim.bsa')], scriptFolders: ['game-scripts'], ...options.settings
  };
  let launched, requested, sentStop, killed, time = 0;
  const child = new EventEmitter();
  child.stdout = new Pipe();
  child.stderr = new Pipe();
  child.pid = 12345;
  function end(code, signal = null) {
    child.emit('exit', code, signal);
    child.stdout.end();
    child.stderr.end();
    child.emit('close', code, signal);
  }
  child.kill = () => { killed = true; end(null, 'SIGKILL'); };
  function launch(exe, args, config) {
    launched = { exe, args, config };
    if (options.cannotStart) throw new Error(SECRET);
    return child;
  }
  function started() {
    const lines = [
      file ? "Using file with name 'world'" : "Using mongodb with name 'thornswood-trial'",
      ...(file ? [] : ['MongoDB: loading every form', 'MongoDB: loaded 2 forms']),
      'AttachSaveStorage took 0 seconds and 17 milliseconds, loaded 1 ChangeForms (Including 1 player characters)',
      '[thornswood] gamemode.js is git blob ' + BLOB + ', 62 bytes',
      ...(options.noTree ? [] : ['[thornswood] gamemode tables are git tree ' + TREE + ', 3 files, in gamemode-tables']),
      '[thornswood] gamemode client scripts 123456abcdef (17), the first load in this process'
    ];
    if (options.crash) {
      child.stdout.write(lines.slice(0, 2).join('\n') + '\n');
      child.stderr.write('simdjson: baseId was a string ' + SECRET + '\n');
      end(1);
      return;
    }
    if (options.mutate) options.mutate(lines);
    fs.writeFileSync(path.join(data, 'manifest.json'), options.local || manifest);
    const text = lines.map((line, i) => '[2026-12-29 12:00:00.123] ' +
      (i === 1 || i === 2 ? '' : '[console] ') + '[info] ' + line + '\r\n').join('');
    // Partial output on one pipe must never be completed by the other.
    child.stdout.write(text.slice(0, 69));
    child.stderr.write(SECRET + '\n');
    child.stdout.write(text.slice(69));
    if (options.early) end(0);
  }
  async function pause(ms) {
    if (time === 0) started();
    time += options.timeout ? 310000 : ms;
    if (fs.existsSync(stop)) {
      sentStop = JSON.parse(fs.readFileSync(stop, 'utf8'));
      if (options.hang) { time += 41000; return; }
      fs.unlinkSync(stop);
      if (options.lateFailure) child.stderr.write('[thornswood] NPC server runtime failed to start: ' + SECRET + '\n');
      if (options.tickFailure) child.stderr.write('in server.tick:\n' + SECRET + '\n');
      if (!options.noAck) child.stdout.write('[thornswood] stopping (' + (options.signal || 'stop.json asked') + '): no more ticks, writing every save first\n');
      const durable = options.durable ?? !file;
      if (!options.noSave) child.stdout.write('[thornswood] stop: every save written in 3 ms (writes-completed, durable ' + durable + '); the process ends\n');
      end(options.exitCode || 0);
    }
  }
  function get(call, deliver) {
    requested = call;
    const req = new EventEmitter();
    req.destroy = () => {};
    queueMicrotask(() => {
      if (options.networkError) { req.emit('error', new Error(SECRET)); return; }
      const res = new EventEmitter();
      res.statusCode = options.status || 200;
      res.complete = !options.truncated;
      deliver(res);
      const body = Buffer.from(options.body || manifest);
      res.emit('data', body.subarray(0, 14));
      res.emit('data', body.subarray(14));
      res.emit('end');
      if (options.died) end(0);
    });
    return req;
  }
  try {
    for (const dir of [plugins, path.dirname(entry), path.join(data, 'game-scripts'), path.join(root, 'private')]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    for (const name of ['Skyrim.esm', 'Test.esl', 'Skyrim.bsa']) fs.writeFileSync(path.join(plugins, name), '');
    for (const at of [entry, path.join(root, 'gamemode.js')]) fs.writeFileSync(at, '');
    if (file) {
      const forms = path.join(root, 'world', 'changeForms');
      fs.mkdirSync(forms, { recursive: true });
      for (const name of ['a.json', 'b.json']) fs.writeFileSync(path.join(forms, name), '{}');
    } else if (!options.noUri) fs.writeFileSync(path.join(root, 'trial.uri'), options.uri || URI);
    if (options.extra) fs.writeFileSync(path.join(root, options.extra), SECRET);
    fs.writeFileSync(path.join(cwd, 'start.json'), JSON.stringify(plan));
    fs.writeFileSync(path.join(root, 'server-settings.json'), JSON.stringify(settings));
    const args = ['--root', root, '--out', options.badOut ? path.join(data, 'leak.json') : out];
    const ok = await main(cwd, args, { launch, get, now: () => time, pause });
    const result = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(ok, want === 'ready');
    assert.deepEqual(result, { schema: 1, nonce: options.invalidNonce ? '' : NONCE, ok, step: want });
    assert.deepEqual(fs.readdirSync(cwd).sort(), ['result.json', 'server', 'start.json']);
    assert(!fs.existsSync(path.join(data, 'leak.json')));
    assert(!fs.existsSync(path.join(root, 'bot-pass-server.log')));
    assert.equal(!!launched, want !== 'config');
    assert.equal(!!killed, !!options.hang);
    if (launched) {
      assert.equal(launched.exe, process.execPath);
      assert.deepEqual(launched.args, [entry]);
      assert.equal(launched.config.cwd, root);
      assert.equal(launched.config.windowsHide, true);
      assert.deepEqual(launched.config.stdio, ['ignore', 'pipe', 'pipe']);
      assert(Object.keys(launched.config.env).every(k => ['SystemRoot', 'TEMP', 'TMP', 'TMPDIR'].includes(k)));
      if (!options.early && !options.crash && !options.died && !options.cannotStart) assert.deepEqual(sentStop, { pid: child.pid });
    }
    if (want === 'ready') assert(requested);
    if (requested) assert.deepEqual(requested, { host: '127.0.0.1', port: 7901, path: '/manifest.json',
      agent: false, headers: { 'Accept-Encoding': 'identity' } });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  console.log('PASS  ' + label);
  passed++;
}

async function suite() {
  await scenario('Mongo processes two forms even though AttachSaveStorage retains only one', 'ready');
  await scenario('file saves and a gamemode without tables', 'ready', { file: true, noTree: true });
  for (const [k, v] of Object.entries({
    listenHost: '0.0.0.0', uiListenHost: undefined, port: 7787, thornswoodVoicePort: 7778,
    password: '', offlineMode: false, master: 'elsewhere', thornswoodRequirePass: true, dataDir: '..',
    privDir: 'other', databaseDriver: 'file', databaseName: 'thornswood-live', databaseUriFile: '../trial.uri',
    databaseUri: SECRET, additionalServerSettings: [], masterKey: SECRET, metricsAuth: {}, discordAuth: {},
    gamemodePath: 'other.js', loadOrder: ['../other.esm'], archives: ['../other.bsa'], scriptFolders: ['..']
  })) await scenario('reject an unsafe ' + k + ' before launch', 'config', { settings: { [k]: v } });
  await scenario('reject another account in the trial URI', 'config', { uri: URI.replace('trial:', 'live:') });
  await scenario('reject another database in the trial URI', 'config', { uri: URI.replace('thornswood-trial', 'thornswood-dev') });
  await scenario('reject a missing trial URI', 'config', { noUri: true });
  await scenario('reject an inherited door key', 'config', { extra: 'private/door.json' });
  await scenario('reject a previous manifest', 'config', { extra: 'data/manifest.json' });
  await scenario('reject an old stop request', 'config', { extra: 'data/stop.json' });
  await scenario('reject a redirected receipt', 'config', { badOut: true });
  await scenario('reject an invalid nonce without echoing it', 'config', { invalidNonce: true, plan: { nonce: SECRET } });
  await scenario('reject an unknown plan version', 'config', { plan: { schema: 2 } });
  await scenario('a trial of an empty world cannot pass', 'config', { plan: { count: 0 } });
  await scenario('reject missing file forms', 'config', { file: true, plan: { count: 3 } });
  await scenario('a spawn error leaves only a failure receipt', 'start', { cannotStart: true });
  await scenario('a saved inventory parse crash blocks the release', 'world', { crash: true });
  await scenario('a partial Mongo load fails', 'world', { plan: { count: 3 } });
  await scenario('a filtered load cannot pass', 'world', { mutate: l => { l[1] = 'MongoDB: loading 2 named forms'; } });
  await scenario('a skipped file parse cannot pass', 'world', { file: true, mutate: l => l.splice(1, 0, 'Parsing of a file failed with ' + SECRET) });
  await scenario('missing save attachment cannot pass', 'world', { mutate: l => l.splice(3, 1) });
  await scenario('an unrelated blob cannot pass', 'gamemode', { plan: { blob: TREE } });
  await scenario('a different tables tree cannot pass', 'gamemode', { plan: { tree: BLOB } });
  await scenario('missing tables cannot pass', 'gamemode', { mutate: l => l.splice(5, 1) });
  await scenario('no script load by the deadline', 'gamemode', { timeout: true, mutate: l => l.pop() });
  await scenario('a failed gamemode cannot pass by reloading', 'gamemode', { mutate: l => l.unshift('[thornswood] gamemode did not load') });
  await scenario('a closed server can still have loaded scripts', 'gamemode', { mutate: l => l.splice(6, 0, '[thornswood] the NPCs did not start, so the server is closed to everybody: ' + SECRET) });
  await scenario('NPC failure on the other pipe survives shutdown', 'gamemode', { lateFailure: true });
  for (const reason of ['unable to find base record a', 'unable to parse appearanceDump',
    'Appearance::FromJson failed to parse', 'bad raceId 8 in appearanceDump']) {
    await scenario('a counted but unreadable form fails at load ' + reason, 'world',
      { mutate: l => l.splice(2, 0, 'Skipping ChangeForm ff000003: ' + reason) });
  }
  await scenario('a tick error after the manifest is read cannot pass', 'gamemode', { tickFailure: true });
  await scenario('only the requested stop can pass', 'stop', { signal: 'SIGTERM' });
  await scenario('completed saves without a stop acknowledgement cannot pass', 'stop', { noAck: true });
  await scenario('Mongo must report durable writes', 'stop', { durable: false });
  await scenario('a healthy server must be running until asked to stop', 'health', { early: true });
  await scenario('a process that dies during the check fails', 'health', { died: true });
  await scenario('an unrelated or stale response cannot pass', 'health', { body: SECRET });
  await scenario('do not follow redirects', 'health', { status: 302 });
  await scenario('an incomplete response fails', 'health', { truncated: true });
  await scenario('a corrupt local manifest fails', 'health', { local: '{}' });
  await scenario('no response fails without leaking details', 'health', { networkError: true });
  await scenario('a child ending with save failure fails', 'stop', { exitCode: 1 });
  await scenario('zero exit with no durable write receipt fails', 'stop', { noSave: true });
  await scenario('a hung child is ended and fails', 'stop', { hang: true });
}

suite().catch(error => {
  console.error('FAIL  saved startup check', error);
  process.exitCode = 1;
}).finally(() => console.log(passed + ' passed, ' + (process.exitCode ? 1 : 0) + ' failed'));
