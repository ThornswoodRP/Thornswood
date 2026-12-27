'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const rules = require('./ClaimReset');

const names = { property: 'property.json', farm: 'farm-claims.json' };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = value => Buffer.from(JSON.stringify(value, null, 1) + '\n');
const decoder = new TextDecoder('utf-8', { fatal: true });

function writeNew(file, bytes) {
  const fd = fs.openSync(file, 'wx+', 0o600);
  try {
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
    const verified = Buffer.alloc(bytes.length);
    let offset = 0;
    while (offset < verified.length) {
      const n = fs.readSync(fd, verified, offset, verified.length - offset, offset);
      if (!n) throw new Error('Write verification failed.');
      offset += n;
    }
    if (!verified.equals(bytes)) throw new Error('Write verification failed.');
  } finally {
    fs.closeSync(fd);
  }
}

function reset(directory, request, write) {
  if (!fs.lstatSync(directory).isDirectory()) throw new Error('The private directory is unavailable.');
  const live = {}, bytes = {}, current = {};
  const absent = [];
  for (const [key, name] of Object.entries(names)) {
    live[key] = path.join(directory, name);
    try {
      const fd = fs.openSync(live[key], fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      try {
        if (!fs.fstatSync(fd).isFile()) throw new Error('Expected an ordinary register file.');
        bytes[key] = fs.readFileSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      current[key] = JSON.parse(decoder.decode(bytes[key]));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        throw new Error('The ' + key + ' register could not be read.', { cause: err });
      }
      current[key] = { claims: {} };
      absent.push(name);
    }
  }
  const plan = rules.plan(request, current);
  if (!write) return { ...plan.counts, result: 'preview' };

  // A repeated or unfinished ID can never release claims players made later.
  const recovery = path.join(directory, 'claim-reset-' + request.id);
  fs.mkdirSync(recovery, { mode: 0o700 });
  const keys = Object.keys(bytes);
  for (const key of keys) writeNew(path.join(recovery, names[key]), bytes[key]);

  const { state } = rules.apply(plan, request, current);
  const staged = {}, after = {};
  for (const key of keys) {
    staged[key] = path.join(recovery, names[key] + '.next');
    after[key] = encode(state[key]);
    writeNew(staged[key], after[key]);
  }
  const receipt = { id: request.id, server: request.server, source: request.source, ...plan.counts, absent,
    hashes: keys.map(key => ({ name: names[key], before: hash(bytes[key]), after: hash(after[key]) })) };
  writeNew(path.join(recovery, 'prepared.json'), encode(receipt));
  for (const name of absent) {
    if (fs.existsSync(path.join(directory, name))) throw new Error('A register appeared during preparation.');
  }
  for (const key of keys) {
    if (hash(fs.readFileSync(live[key])) !== hash(bytes[key])) throw new Error('A register changed during preparation.');
  }

  const changed = [];
  try {
    for (const key of keys) {
      fs.renameSync(staged[key], live[key]);
      changed.push(key);
      if (hash(fs.readFileSync(live[key])) !== hash(after[key])) throw new Error('Replacement verification failed.');
    }
    writeNew(path.join(recovery, 'applied.json'), encode(receipt));
  } catch (err) {
    try {
      for (const key of changed.reverse()) {
        const restored = path.join(recovery, names[key] + '.restore');
        writeNew(restored, fs.readFileSync(path.join(recovery, names[key])));
        fs.renameSync(restored, live[key]);
        if (hash(fs.readFileSync(live[key])) !== hash(bytes[key])) throw new Error('Restore verification failed.');
      }
    } catch {
      const recoveryError = new Error('The private recovery copy needs operator attention before the server starts.');
      recoveryError.requiresRecovery = true;
      throw recoveryError;
    }
    throw err;
  }
  return { ...plan.counts, result: 'applied', recovery: path.basename(recovery) };
}

if (require.main === module) {
  const [server, source, mode] = process.argv.slice(2);
  try {
    if (!['apply', 'preview'].includes(mode)) throw new Error('Unknown reset mode.');
    if (server !== 'dev' && server !== 'main') throw new Error('Unknown server.');
    const directory = server === 'dev' ? 'C:\\Thornswood-Server-Dev\\private' : 'C:\\Thornswood-Server\\private';
    const request = { id: '7996', server, source, at: Date.now(), lapseDays: 14 };
    console.log(JSON.stringify(reset(directory, request, mode === 'apply')));
  } catch (err) {
    console.error(err.requiresRecovery
      ? 'Claim reset requires recovery before restarting.'
      : err.message === 'The property register could not be read.' || err.message === 'The farm register could not be read.'
      ? err.message
      : 'Claim reset refused or rolled back. Check the private recovery directory.');
    process.exitCode = err.requiresRecovery ? 2 : 1;
  }
}

module.exports = { reset };
