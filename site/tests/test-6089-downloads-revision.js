// Exercise the Downloads renderer and the release revision cache without network or settings.
'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '../lib', name + '.js'), 'utf8');
const base = 'https://www.nexusmods.com/games/skyrimspecialedition/collections/';
const project = 'ThornswoodRP/Thornswood';
const commit = 'a'.repeat(40), other = 'b'.repeat(40);
let now = 1000;
let setup;
const requests = [];
const records = [];
const errors = [];
let news = { launcher: '1.3.10', collection: 'https://example.invalid/obsolete/revisions/99', collectionRevision: 99 };
const newestSetup = (channel) => {
  assert.equal(channel, 'main');
  return setup;
};
const feed = read('feed');
const clock = vm.runInNewContext(feed.slice(feed.indexOf('const collections = new Map();'),
  feed.indexOf('/* ---- end release copies ---- */')) + '\nserverCollection', {
  newestSetup, Buffer, Date: { now: () => now }, RELEASE_REPO: project,
  githubSigned: true, LIST_SIGNED_MS: 60000, RELEASE_LOOK_MS: 600000,
  console: { log() {}, error(message) { errors.push(message); } },
  releaseGitHub(path) {
    return new Promise((resolve) => { records.push({ path, resolve }); });
  },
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
  './feed': { newestSetup, serverCollection: clock }, './news': {},
  './written': { needTable: () => '' },
  './limits': { publicJson: () => news }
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
    res.emit('data', JSON.stringify({ tag: build, schema: 1, repo: project, commit, ...doc }));
    res.emit('end');
  }
  await turn();
}
async function record(ref, collection, revision, status = 200) {
  const request = records.shift();
  assert.equal(request?.path, '/contents/records/collection-plugins.json?ref=' + ref);
  const content = Buffer.from(JSON.stringify({ version: 1, collection, revision })).toString('base64');
  request.resolve({ status, body: { path: 'records/collection-plugins.json', type: 'file', encoding: 'base64', content } });
  await turn();
}
function install(build, installer = build) {
  setup = { name: 'Thornswood-Setup.exe', tag: 'main-' + installer, build };
}
let failures = 0;
function check(label, revision, slug) {
  const facts = downloadsFacts();
  const html = downloadsBody(facts);
  try {
    assert.equal(facts.collectionRevision, revision);
    const url = revision ? base + slug + '/revisions/' + revision : '';
    assert.equal(facts.collection, url);
    assert.deepEqual(html.match(/href="https:\/\/www\.nexusmods\.com\/games\/skyrimspecialedition\/collections\/[^"]*"/g) || [],
      url ? ['href="' + url + '"'] : []);
    assert.ok(!html.includes('example.invalid'));
    if (setup) assert.ok(html.includes('href="/file/Thornswood-Setup.exe"'));
    console.log('PASS  ' + label);
  } catch (error) {
    failures++;
    console.log('FAIL  ' + label + ': ' + error.message.replace(/\n/g, '\n      '));
  }
}
async function main() {
  check('cold start without a Main setup', 0);
  install('build-1.3.10');
  check('first manifest read still pending', 0);
  await answer('build-1.3.10', 503);
  assert.equal(errors.length, 1);
  check('failed manifest read leaves no link', 0);
  now += 60000;
  check('a later visitor can refresh a failed lookup', 0);
  await answer('build-1.3.10', 200, { collectionRevision: 7, devCollection: { slug: 'other', revision: 4 } });
  check('the record for the manifest commit has not arrived yet', 0);
  await record(commit, 'first', 7);
  check('Main overrides obsolete news and the Dev collection', 7, 'first');
  news = {};
  check('no feed and no news still links the Main revision', 7, 'first');
  install('build-1.3.11');
  check('new release does not link the previous revision', 0);
  install('build-1.3.12', 'build-1.3.11');
  check('another new release remains unlinked', 0);
  await answer('build-1.3.11', 200, { collectionRevision: 8 });
  await answer('build-1.3.12', 200, { commit: other, collectionRevision: 9 });
  await record(commit, 'second', 8);
  check('late answer for the previous release stays unlinked', 0);
  await record(other, 'updated', 9);
  check('a reused installer links the deployed build and its own collection', 9, 'updated');
  install('build-1.3.11');
  check('a rollback reuses the matching pair', 8, 'second');
  install('build-1.3.13');
  downloadsFacts();
  await answer('build-1.3.13', 200, {});
  check('manifest with no revision leaves no link', 0);
  for (const bad of [{ tag: 'build-1.3.1' }, { repo: 'other/project' }, { commit: 'main' },
    { collectionRevision: true }, { collectionRevision: '8' }, { collectionRevision: 2.5 }]) {
    now += 60000;
    install('build-1.3.14');
    downloadsFacts();
    await answer(setup.build, 200, { collectionRevision: 8, ...bad });
    check('an invalid manifest cannot select a collection (' + JSON.stringify(bad) + ')', 0);
    assert.equal(records.length, 0);
  }
  install('build-1.3.15');
  for (const [label, slug, revision, expected, status] of [
    ['unavailable collection record', 'correct', 8, 0, 503],
    ['mismatched revision', 'wrong', 9, 0],
    ['unsafe collection', 'bad/path', 8, 0],
    ['missing collection', '', 8, 0],
    ['recovery after failed reads', 'correct', 8, 8]
  ]) {
    now += 60000;
    downloadsFacts();
    await answer(setup.build, 200, { collectionRevision: 8 });
    downloadsFacts();
    assert.equal(records.length, 1);
    await record(commit, slug, revision, status);
    check(label, expected, slug);
    check('repeated visitor during ' + label, expected, slug);
    await turn();
    assert.equal(requests.length + records.length, 0);
  }
  process.exitCode = failures ? 1 : 0;
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
