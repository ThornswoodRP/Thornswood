'use strict';

// #10949. The agent installs this as the limited bot task's only script for
// one start. No bot joins this copy. Never forward a server line, file name,
// HTTP body or exception to the task's caller, even when the start fails.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const LOCAL = '127.0.0.1';
const HEX40 = /^[a-f0-9]{40}$/;
const MONGO = /^mongodb:\/\/trial:[0-9a-f]{64}@127\.0\.0\.1:27017\/thornswood-trial\?authSource=thornswood-trial&directConnection=true$/;

function check(ok) {
  if (!ok) throw new Error('invalid trial');
}

function directory(at) {
  check(fs.lstatSync(at).isDirectory());
  return at;
}

function bytes(at) {
  const stat = fs.lstatSync(at);
  check(stat.isFile() && stat.nlink === 1 && stat.size <= 1024 * 1024);
  return fs.readFileSync(at);
}

function document(at) {
  return JSON.parse(bytes(at).toString('utf8').replace(/^\uFEFF/, ''));
}

function preflight(root, plan) {
  check(plan.schema === 1 && typeof plan.blob === 'string' && HEX40.test(plan.blob) &&
    typeof plan.tree === 'string' && (plan.tree === '' || HEX40.test(plan.tree)) &&
    Number.isSafeInteger(plan.count) && plan.count > 0);
  directory(root);
  const data = directory(path.join(root, 'data'));
  const priv = directory(path.join(root, 'private'));
  check(!fs.existsSync(path.join(priv, 'door.json')) &&
    !fs.existsSync(path.join(data, 'stop.json')) && !fs.existsSync(path.join(data, 'manifest.json')));
  const s = document(path.join(root, 'server-settings.json'));
  check(s.listenHost === LOCAL && s.uiListenHost === LOCAL &&
    s.master === '' && s.offlineMode === true && s.thornswoodRequirePass === false &&
    typeof s.password === 'string' && /^[a-f0-9]{32}$/.test(s.password) &&
    Number.isInteger(s.port) && s.port >= 7900 && s.port <= 7996 &&
    Number.isInteger(s.thornswoodVoicePort) && s.thornswoodVoicePort > s.port + 1 && s.thornswoodVoicePort <= 7998 &&
    s.dataDir === 'data' && s.privDir === 'private' && s.databaseDriver === plan.driver);
  for (const key of ['discordAuth', 'metricsAuth', 'masterKey', 'additionalServerSettings', 'gamemodePath', 'databaseUri']) {
    check(!(key in s));
  }
  const uri = path.join(root, 'trial.uri');
  if (plan.driver === 'mongodb') {
    check(s.databaseName === 'thornswood-trial' && s.databaseUriFile === 'trial.uri' &&
      MONGO.test(bytes(uri).toString('utf8').trim()));
  } else {
    check(plan.driver === 'file' && s.databaseName === 'world' && !('databaseUriFile' in s) && !fs.existsSync(uri));
    const world = directory(path.join(root, 'world'));
    const forms = directory(path.join(world, 'changeForms'));
    check(fs.readdirSync(forms).filter(n => n.endsWith('.json')).length === plan.count);
  }
  const plugins = directory(path.resolve(root, '..', '..', 'plugins'));
  check(Array.isArray(s.loadOrder) && s.loadOrder.length > 0 &&
    (s.archives === undefined || Array.isArray(s.archives)));
  for (const file of s.loadOrder.concat(s.archives || [])) {
    check(path.dirname(file) === plugins && fs.lstatSync(file).isFile());
  }
  if (s.scriptFolders !== undefined) {
    check(Array.isArray(s.scriptFolders) && s.scriptFolders.length === 1 && s.scriptFolders[0] === 'game-scripts');
    directory(path.join(data, 'game-scripts'));
  }
  const entry = path.join(directory(path.join(root, 'dist_back')), 'skymp5-server.js');
  check(fs.lstatSync(entry).isFile() && fs.lstatSync(path.join(root, 'gamemode.js')).isFile());
  return { entry, data, port: s.port + 1, order: s.loadOrder.map(file => path.basename(file)) };
}

// The resource listener starts before attachSaveStorage. Wait for the
// application's own load evidence first, then compare the actual response
// with the manifest this process just made in its empty resource slot.
function healthy(config, get) {
  const expected = bytes(path.join(config.data, 'manifest.json'));
  const m = JSON.parse(expected.toString('utf8'));
  check(m.versionMajor === 1 && Array.isArray(m.mods) && Array.isArray(m.light) &&
    Array.isArray(m.loadOrder) && m.loadOrder.length === config.order.length &&
    config.order.every((name, i) => name === m.loadOrder[i]));
  const named = new Set(m.mods.concat(m.light).map(item => item.filename));
  check(config.order.every(name => named.has(name)));
  return new Promise(resolve => {
    let request;
    const timer = setTimeout(() => finish(false), 10000);
    function finish(ok) {
      clearTimeout(timer);
      resolve(ok);
      request?.destroy();
    }
    try {
      request = get({ host: LOCAL, port: config.port, path: '/manifest.json', agent: false,
        headers: { 'Accept-Encoding': 'identity' } }, response => {
        let offset = 0;
        response.on('error', () => finish(false));
        if (response.statusCode !== 200) return finish(false);
        response.on('data', chunk => {
          if (!expected.subarray(offset, offset + chunk.length).equals(chunk)) return finish(false);
          offset += chunk.length;
        });
        response.on('end', () => finish(response.complete && offset === expected.length));
      });
      request.on('error', () => finish(false));
    } catch { finish(false); }
  });
}

// These are the engine's own milestones. MongoDatabase counts even the
// retired forms it intentionally discards. PartOne's later ChangeForms
// number can be smaller, e.g. deleted forms are skipped there.
function evidence(plan) {
  const state = { step: 'world', failed: '', stopping: false, saved: false };
  const mongo = plan.driver === 'mongodb';
  let opened = false, reading = false, processed = false, blob = false, tree = false, acknowledged = false;
  function fail(step) { state.failed ||= step; }
  function line(text) {
    // spdlog's timestamp, optional logger name and level. Only accept
    // messages at the start of a line, never fragments in error details.
    const msg = text.replace(/^(?:\[[0-9:. -]+\] )?(?:\[console\] )?(?:\[(?:info|error|warning|critical|debug)\] )?/, '');
    if (/^Using (mongodb|file|zip) with name /.test(msg)) {
      const expected = mongo ? "Using mongodb with name 'thornswood-trial'" : "Using file with name 'world'";
      if (opened || msg !== expected) fail('world');
      opened = true;
    } else if (msg === 'MongoDB: loading every form') {
      if (!mongo || !opened || reading) fail('world');
      reading = true;
    } else if (msg.startsWith('MongoDB: loaded ')) {
      if (!reading || processed || msg !== 'MongoDB: loaded ' + plan.count + ' forms') fail('world');
      processed = true;
    } else if (/^Parsing of .* failed with /.test(msg) || msg.startsWith('MongoDB: loading ') ||
      // A row can be counted even if attaching it failed. Deliberately
      // forgotten forms and ordinary tombstones do not emit these errors.
      /^Skipping ChangeForm [a-f\d]+: (?:unable to find base record|unable to parse appearanceDump|Appearance::FromJson failed|bad raceId)\b/i.test(msg) ||
      msg.startsWith('Stopping the server due to the previous error')) {
      fail('world');
    } else if (msg.startsWith('AttachSaveStorage took ')) {
      if (!opened || (mongo && !processed) || state.step !== 'world') fail('world');
      state.step = 'gamemode';
    } else if (msg.startsWith('[thornswood] gamemode.js is git blob ')) {
      if (state.step !== 'gamemode') fail(state.step);
      if (blob || !msg.startsWith('[thornswood] gamemode.js is git blob ' + plan.blob + ',')) fail('gamemode');
      blob = true;
    } else if (msg.startsWith('[thornswood] gamemode tables are git tree ')) {
      if (!blob || tree || !msg.startsWith('[thornswood] gamemode tables are git tree ' + plan.tree + ',')) fail('gamemode');
      tree = true;
    } else if (msg.startsWith('[thornswood] gamemode client scripts ')) {
      if (state.step !== 'gamemode' || !blob || (Boolean(plan.tree) !== tree) ||
        !/^\[thornswood\] gamemode client scripts [a-f0-9]{12} \([1-9]\d*\), the first load in this process$/.test(msg)) fail('gamemode');
      state.step = 'health';
    } else if (/^\[thornswood\] (gamemode did not load|the NPCs did not start|NPC server runtime failed to start)/.test(msg) ||
      msg.startsWith('in server.tick:') || msg.startsWith('Bad syntax, ignoring') || msg.startsWith('in the gamemode\'s __thornswoodGamemodeLoaded:')) {
      fail('gamemode');
    } else if (/^(?:\[!!!\] (?:uncaughtException|unhandledRejection)|UI dev server has been detected)/.test(msg)) {
      fail(state.step);
    } else if (msg.startsWith('[thornswood] stopping (')) {
      if (!state.stopping || acknowledged ||
          msg !== '[thornswood] stopping (stop.json asked): no more ticks, writing every save first') fail('stop');
      acknowledged = true;
    } else if (msg.startsWith('[thornswood] stop: every save written')) {
      const done = /^\[thornswood\] stop: every save written in \d+ ms \(writes-completed, durable (true|false)\); the process ends$/.exec(msg);
      if (!acknowledged || state.saved || !done || (mongo && done[1] !== 'true')) fail('stop');
      state.saved = true;
    } else if (msg.startsWith('[thornswood] stop: the saves could not all be written')) fail('stop');
  }
  function watch(stream) {
    let partial = '';
    stream.setEncoding('utf8');
    stream.on('error', () => fail(state.step));
    stream.on('data', chunk => {
      const lines = (partial + chunk).split(/\r?\n/);
      partial = lines.pop();
      if (partial.length > 1024 * 1024) { partial = ''; fail(state.step); }
      for (const text of lines) line(text);
    });
    stream.on('end', () => { if (partial) line(partial); });
  }
  return { state, watch, fail };
}

async function run(root, plan, config, { launch = spawn, get = http.get, pause = delay, now = Date.now }) {
  const { state, watch, fail } = evidence(plan);
  // Don't inherit credentials, NODE_OPTIONS, proxy settings or paths to
  // other services. The engine writes its temporary gamemode inside this copy.
  const env = { TEMP: root, TMP: root, TMPDIR: root };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const child = launch(process.execPath, [config.entry], {
    cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  let exited = false, closed = false, clean = false;
  child.on('error', () => fail('start'));
  child.once('exit', () => { exited = true; });
  child.once('close', (code, signal) => {
    exited = closed = true;
    clean = state.stopping && code === 0 && !signal;
  });
  async function until(done, ms) {
    const end = now() + ms;
    while (!done() && now() < end) await pause(50);
    return done();
  }
  try {
    watch(child.stdout);
    watch(child.stderr);
    if (!Number.isSafeInteger(child.pid) || child.pid <= 0) fail('start');
    await until(() => state.failed || exited || state.step === 'health', 300000);
    if (!state.failed && !exited && state.step === 'health') {
      if (!await healthy(config, get)) fail('health');
    } else fail(state.step);
    if (exited) fail(state.step);
  } catch { fail(state.step); }
  // A child that already ended, even with 0, has not demonstrated that
  // it can serve the world and shut down on request. Drain both pipes
  // through 'close' before accepting its final save and exit code.
  if (!exited && child.pid > 0) {
    try {
      state.stopping = true;
      fs.writeFileSync(path.join(config.data, 'stop.json'), JSON.stringify({ pid: child.pid }), { flag: 'wx' });
      if (!await until(() => closed, 40000)) fail('stop');
    } catch { fail('stop'); }
    if (!closed) {
      if (!exited) child.kill();
      await until(() => closed, 5000);
    }
  }
  if (!closed || !clean || !state.saved) fail('stop');
  return state.failed || 'ready';
}

async function main(cwd, args, io = {}) {
  const root = path.join(cwd, 'server');
  const out = path.join(cwd, 'result.json');
  let nonce = '', step = 'config';
  try {
    const plan = document(path.join(cwd, 'start.json'));
    check(typeof plan.nonce === 'string' && /^[a-f0-9]{32}$/.test(plan.nonce));
    nonce = plan.nonce;
    check(args.length === 4 && args[0] === '--root' && args[1] === root &&
      args[2] === '--out' && args[3] === out && !fs.existsSync(out));
    const config = preflight(root, plan);
    step = 'start';
    step = await run(root, plan, config, io);
  } catch { /* Never put the error or child output in the receipt. */ }
  const ok = step === 'ready';
  fs.writeFileSync(out, JSON.stringify({ schema: 1, nonce, ok, step }), { flag: 'wx' });
  return ok;
}

if (require.main === module) {
  // The bot task gives the live servers first use of the CPU without
  // lowering disk priority (#10762). The child inherits that priority.
  Promise.resolve().then(() => {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
    return main(process.cwd(), process.argv.slice(2));
  }).then(ok => { process.exitCode = ok ? 0 : 1; }, () => { process.exitCode = 1; });
}
module.exports = { main };
