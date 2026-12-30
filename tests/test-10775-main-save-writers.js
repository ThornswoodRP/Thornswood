'use strict';
// The real file and Mongo writers, with temporary files and a collection in
// memory. No process, database, broker or real server is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const swap = require('../scripts/ops/SwapForgottenForms');
const held = require('../scripts/ops/MainSaveHold');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-main-save-'));
const hold = path.join(root, 'Thornswood-Watch', 'holds', 'Thornswood-Server.json');
const work = path.join(root, 'Thornswood-Agent', 'state', 'working-main.json');
const deployment = '10101555666', mainSwap = { root, deployment };
const now = Math.floor(Date.now() / 1000);
function activate(id = deployment, change = {}) {
  fs.writeFileSync(work, JSON.stringify({ Env: 'main', Deployment: id }));
  fs.writeFileSync(hold, JSON.stringify({ target: 'Thornswood Server',
    why: 'the gate may still be swapping items in the saves', by: 'the deploy agent, deployment-' + id,
    set: now, until: now + 7200, ...change }));
}

try {
  for (const name of [work, hold]) fs.mkdirSync(path.dirname(name), { recursive: true });
  activate();
  assert.ok(held(mainSwap));
  for (const change of [{ target: 'Thornswood Dev Server' }, { why: 'maintenance' },
    { set: now + 3600 }, { until: now - 1 }, { until: now + 600 }, { until: 'unreadable' }, { by: 'operator' },
    { by: 'the deploy agent, deployment-' + deployment + ' (check saves)' }]) {
    activate(deployment, change);
    assert.ok(!held(mainSwap), JSON.stringify(change));
  }
  activate();
  fs.utimesSync(hold, now - 6900, now - 6900);
  assert.ok(!held(mainSwap), 'the watchdog limits a hold to two hours from the file write');
  activate();
  fs.writeFileSync(hold + '.checking', '{}');
  assert.ok(!held(mainSwap));
  fs.unlinkSync(hold + '.checking');
  fs.writeFileSync(work, JSON.stringify({ Env: 'dev', Deployment: deployment }));
  assert.ok(!held(mainSwap));
  fs.writeFileSync(work, JSON.stringify({ Env: 'main', Deployment: Number(deployment) }));
  assert.ok(!held(mainSwap));
  fs.writeFileSync(work, '{');
  assert.ok(!held(mainSwap));
  console.log('PASS  Only a matching Main Deployment with enough time can write');

  const forms = path.join(root, 'forms');
  fs.mkdirSync(forms);
  const file = path.join(forms, '101.json');
  const original = '{"formDesc":"101","baseDesc":"1:Old.esp"}';
  fs.writeFileSync(file, original);
  const opts = { forms, map: swap.parseSwap('1:Old.esp=2:New.esp'), aside: path.join(root, 'aside'), main: mainSwap };
  activate();
  assert.equal(swap.run(opts, line => {
    if (line.startsWith('SWAP ')) activate('2000');
  }), 75);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  console.log('PASS  A stalled file writer cannot use a later Deployment’s hold');

  // world.js reads and validates the whole export before issuing batches.
  // Take the hold away after validation, immediately before the bulk write.
  const script = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'world.js'), 'utf8');
  const plan = { db: 'thornswood-fixture', op: 'apply', mode: 'changes', from: forms,
    manifest: path.join(root, 'manifest.json'), uri: path.join(root, 'fixture.uri'), mainSwap };
  fs.writeFileSync(plan.manifest, JSON.stringify({ db: plan.db, forms: {} }));
  fs.writeFileSync(plan.uri, 'mongodb://fixture');
  const planFile = path.join(root, 'plan.json');
  fs.copyFileSync(require.resolve('../scripts/ops/MainSaveHold'), path.join(root, 'MainSaveHold.js'));
  function apply(takeover) {
    fs.writeFileSync(planFile, JSON.stringify(plan));
    const writes = [];
    const coll = {
      find() { return []; },
      createIndex(index) { if (takeover && index.profileId) activate('2000'); },
      bulkWrite(ops) { writes.push(...ops); return { matchedCount: 0, upsertedCount: ops.length }; },
      countDocuments() { return writes.length; }
    };
    const lines = [];
    const context = {
      require, process: { env: { THORNSWOOD_WORLD_PLAN: planFile } },
      Mongo: class { getDB() { return { getCollection: () => coll }; } },
      print: line => lines.push(line), quit: () => { throw new Error(lines.join('\n')); }
    };
    if (takeover) {
      assert.throws(() => vm.runInNewContext(script, context), /Main save hold lost/);
      assert.equal(writes.length, 0);
    } else {
      vm.runInNewContext(script, context);
      assert.equal(writes.length, 1);
      assert.match(lines.join('\n'), /APPLIED\|1\|/);
    }
  }
  activate();
  apply(true);
  activate();
  apply(false);
  delete plan.mainSwap;
  fs.unlinkSync(work);
  apply(false);
  console.log('PASS  Mongo checks again at the batch and other world operations need no hold');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
