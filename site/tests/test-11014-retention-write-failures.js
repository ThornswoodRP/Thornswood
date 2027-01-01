'use strict';
// Exercise the four real sweeps and their shared writer on scratch files.
const fs = require('fs');
const os = require('os');
const path = require('path');
const siteFiles = require('../../tests/site-files');

const scratch = fs.mkdtempSync(path.join(process.env.THORNSWOOD_TEMP || os.tmpdir(), 'tw-11014-'));
const day = 86400000, now = Date.now();
const log = console.error, write = fs.writeFileSync, rename = fs.renameSync;
const refusal = () => Object.assign(new Error('private fixture text'), {code: 'EACCES'});
let pass = 0, fail = 0;
function check(label, ok) {
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label);
}

try {
  siteFiles.copy(scratch);
  process.env.THORNSWOOD_GITHUB_API = 'http://127.0.0.1:1';
  const load = name => require(path.join(scratch, 'lib', name));
  write(path.join(scratch, 'config.json'), JSON.stringify({password: 'scratch harness password'}));
  fs.mkdirSync(path.join(scratch, 'public'), {recursive: true});
  fs.copyFileSync(path.join(__dirname, '..', 'public', 'marked-12.0.2.min.js'),
    path.join(scratch, 'public', 'marked-12.0.2.min.js'));
  const { DATA, FOR_BOT } = load('base');
  load('config');
  load('pages');
  const announcement = (id, when) => ({id, when, byId: 'synthetic', realm: 'main', text: 'A notice',
    requestedWhen: when, state: 'cancelled'});
  const game = (digit, when) => ({...announcement(digit.repeat(32), when), byProfileId: 42, name: 'Aela',
    banner: false, createdAt: when, targeted: 0, dispatched: 0});
  const copy = (id, expiresAt) => ({id, expiresAt, state: 'done', byId: 'synthetic'});
  const cases = [
    [DATA, 'takeback.json', load('takeback').sweepTakeBack,
      {rows: [{at: now - 366 * day}, {at: now - 365 * day}]}],
    [DATA, 'staff-role-policy-copies.json', load('staff-policy-copy').sweepPolicyCopies,
      [copy('old', now - 30 * day), copy('keep', now - 30 * day + 1)]],
    [FOR_BOT, 'staff-announcements.json', load('staff-announcements').sweepAnnouncements,
      [announcement('expired1', now - 30 * day), announcement('current1', now - 30 * day + 1)]],
    [DATA, 'staff-game-announcements.json', load('staff-game-announcements').sweepGameAnnouncements,
      [game('1', now - 30 * day), game('2', now - 30 * day + 1)]]
  ];
  for (const [dir, name, sweep, seed] of cases) {
    fs.mkdirSync(dir, {recursive: true});
    const file = path.join(dir, name);
    const original = JSON.stringify(seed);
    const expected = Array.isArray(seed) ? seed.slice(1) : {rows: seed.rows.slice(1)};
    for (const step of ['write', 'rename']) {
      write(file, original);
      const messages = [];
      let attempts = 0;
      console.error = (...args) => messages.push(args.join(' '));
      fs.writeFileSync = (dest, ...args) => {
        if (step === 'write' && dest === path.join(dir, '.' + name + '.' + process.pid + '.tmp')) {
          attempts++; throw refusal();
        }
        return write(dest, ...args);
      };
      fs.renameSync = (from, to) => {
        if (step === 'rename' && to === file) { attempts++; throw refusal(); }
        return rename(from, to);
      };
      let dropped;
      try { dropped = sweep(now); }
      finally { fs.writeFileSync = write; fs.renameSync = rename; console.error = log; }
      check(name + ' ' + step + ' failure names the file and code, not private text', attempts === 1 &&
        messages.length === 1 && messages[0].includes(name) && messages[0].includes('EACCES') &&
        !messages[0].includes('private fixture text'));
      check(name + ' ' + step + ' failure counts nothing and leaves the file as it was',
        dropped === 0 && fs.readFileSync(file, 'utf8') === original);
    }
    check(name + ' counts one removal only after saving and keeps the in-window row',
      sweep(now) === 1 && JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))) === JSON.stringify(expected));
  }
} finally {
  fs.rmSync(scratch, {recursive: true, force: true});
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
