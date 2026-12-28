// Exercise the Downloads renderer and the release revision cache without network or settings.
'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '../lib', name + '.js'), 'utf8');
const base = 'https://example.invalid/collection';
let setup;
const requests = [];
const errors = [];
const newestSetup = (channel) => {
  assert.equal(channel, 'main');
  return setup;
};
const feed = read('feed');
const clock = vm.runInNewContext(feed.slice(feed.indexOf('const revisionOf ='),
  feed.indexOf('/* ---- end release copies ---- */')) + '\nserverRevision', {
  newestSetup,
  console: { log() {}, error(message) { errors.push(message); } },
  releaseAsset(tag, name) {
    assert.equal(name, 'manifest.json');
    return Promise.resolve({ url: 'https://example.invalid/' + tag });
  },
  https: { get(url, options, callback) {
    requests.push({ url, callback });
    return Object.assign(new EventEmitter(), { setTimeout() {} });
  } }
});
const moduleBox = {};
const imports = {
  fs: { existsSync: () => false }, path,
  './base': { FILES: 'unused' }, './config': { cfg: { discord: {} } },
  './pages': { escAttr: String, pageMarkdown: () => '' }, './store': { jsonFile: () => ({}) },
  './feed': { newestSetup, serverRevision: clock }, './news': {},
  './written': { needTable: () => '' },
  './limits': { publicJson: () => ({ collection: base + '/revisions/99', collectionRevision: 99 }) }
};
vm.runInNewContext(read('downloads'), { module: moduleBox, require(name) {
  assert.ok(Object.hasOwn(imports, name), name);
  return imports[name];
} });
const { downloadsFacts, downloadsBody } = moduleBox.exports;
const turn = () => new Promise(setImmediate);
async function answer(build, status, doc) {
  await turn();
  const request = requests.shift();
  assert.equal(request?.url, 'https://example.invalid/' + build);
  const res = Object.assign(new EventEmitter(), { statusCode: status, resume() {}, setEncoding() {} });
  request.callback(res);
  if (status === 200) {
    res.emit('data', JSON.stringify(doc));
    res.emit('end');
  }
  await turn();
}
let passes = 0, failures = 0;
function check(label, revision) {
  const facts = downloadsFacts();
  const html = downloadsBody(facts);
  try {
    assert.equal(facts.collectionRevision, revision);
    assert.equal(facts.collection, revision ? base + '/revisions/' + revision : '');
    assert.deepEqual(html.match(/href="https:\/\/example\.invalid\/collection[^"]*"/g) || [],
      revision ? ['href="' + base + '/revisions/' + revision + '"'] : []);
    console.log('PASS  ' + label);
    passes++;
  } catch (error) {
    failures++;
    console.log('FAIL  ' + label + ': ' + error.message.replace(/\n/g, '\n      '));
  }
}
async function main() {
  check('cold start without a Main setup', 0);
  setup = { tag: 'main-build-1.3.10' };
  check('first manifest read still pending', 0);
  await answer('build-1.3.10', 503);
  assert.equal(errors.length, 1);
  check('failed manifest read leaves no link', 0);
  await answer('build-1.3.10', 200, { tag: 'build-1.3.10', collectionRevision: 7 });
  check('successful read links only the Main revision', 7);
  setup = { tag: 'main-build-1.3.11' };
  check('new release does not link the previous revision', 0);
  setup = { tag: 'main-build-1.3.12' };
  check('another new release remains unlinked', 0);
  await answer('build-1.3.11', 200, { tag: 'build-1.3.11', collectionRevision: 8 });
  check('late answer for the previous release stays unlinked', 0);
  await answer('build-1.3.12', 200, { tag: 'build-1.3.12', collectionRevision: 9 });
  check('new release links its own exact revision', 9);
  setup = { tag: 'main-build-1.3.13' };
  downloadsFacts();
  await answer('build-1.3.13', 200, { tag: 'build-1.3.13' });
  check('manifest with no revision leaves no link', 0);
  console.log(passes + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
