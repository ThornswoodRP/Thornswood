'use strict';
// Evaluate only the ICE list and relay status code, without a service or real configuration.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'voice-server.js'), 'utf8');
const start = src.indexOf('const TURN_URL =');
const end = src.lastIndexOf('/*', src.indexOf('THE CHARACTER REGISTER IS GONE', start));
const status = src.match(/^\s+turn: (.+),$/m);
if (start < 0 || end <= start || !status) throw new Error('could not find ICE configuration');
const url = 'turn:relay.example.invalid:3478';
const legacy = { THORNSWOOD_TURN_USER: 'fixture-user', THORNSWOOD_TURN_PASS: 'fixture-password' };
const key = 'fixture-key';
const now = 1700000000;
function load(env, keyFile) {
  const log = [];
  let time = now;
  const evaluate = vm.runInNewContext(src.slice(start, end) + '\n(() => ({ ice: iceServers(), turn: ' + status[1] + ' }));', {
    process: { env }, path, HERE: '/fixture', Buffer, crypto,
    fs: { readFileSync() {
      if (keyFile) return Buffer.from(keyFile);
      throw Object.assign(new Error('fixture file absent'), { code: 'ENOENT' });
    } },
    Date: { now: () => time * 1000 }, console: { log: line => log.push(line) }
  });
  return { read: evaluate, log, advance: () => { time++; } };
}
let passed = 0, failed = 0;
function yes(label, ok) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label);
  if (ok) passed++; else failed++;
}
function stunOnly(result) {
  return JSON.stringify(result.ice) === '[{"urls":"stun:stun.l.google.com:19302"}]';
}
const none = load({}).read();
yes('no relay configured keeps STUN and reports none', stunOnly(none) && none.turn === 'none');
const old = load({ ...legacy, THORNSWOOD_TURN_URL: url });
const refused = old.read();
yes('legacy settings cannot add a relay entry', stunOnly(refused));
yes('legacy settings do not make the relay healthy', refused.turn === 'MISCONFIGURED');
old.read();
yes('no signing key produces one warning', old.log.length === 1 && /no credentials/.test(old.log[0]));
const missing = load({ THORNSWOOD_TURN_URL: url }).read();
yes('a URL alone keeps STUN and reports misconfiguration', stunOnly(missing) && missing.turn === 'MISCONFIGURED');
function valid(result, expiry) {
  const relay = result.ice[1];
  return result.turn === 'ephemeral' && relay && relay.urls[0] === url &&
    relay.username === String(expiry) &&
    relay.credential === crypto.createHmac('sha1', key).update(String(expiry)).digest('base64');
}
const configured = load({ ...legacy, THORNSWOOD_TURN_URL: url, THORNSWOOD_TURN_SECRET: key,
  THORNSWOOD_TURN_TTL: '600' }, 'different fixture file key');
yes('the configured signing key still issues an expiring credential', valid(configured.read(), now + 600));
configured.advance();
yes('expiry is calculated when the list is built', valid(configured.read(), now + 601));
yes('the synthetic key file still works with the default lifetime',
  valid(load({ THORNSWOOD_TURN_URL: url }, key).read(), now + 3600));
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
