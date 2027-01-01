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
let setup, dev;
const requests = [];
const records = [];
const errors = [];
let news = { launcher: '1.3.10', collection: 'https://example.invalid/obsolete/revisions/99', collectionRevision: 99 };
const newestSetup = (channel) => {
  if (channel === 'dev') return dev;
  assert.equal(channel, 'main');
  return setup;
};
const feed = read('feed');
const { serverCollection, clientCommit } = vm.runInNewContext(feed.slice(feed.indexOf('const byBuild = new Map();'),
  feed.indexOf('/* ---- end release copies ---- */')) + '\n({ serverCollection, clientCommit })', {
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
  './feed': { newestSetup, serverCollection }, './news': {},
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
let passes = 0, failures = 0;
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
    passes++;
  } catch (error) {
    failures++;
    console.log('FAIL  ' + label + ': ' + error.message.replace(/\n/g, '\n      '));
  }
}
const fork = 'https://github.com/ThornswoodRP/skymp';
async function clientRecord(ref, forkCommit, projectUrl = fork) {
  await turn();
  const path = 'records/client-build.json';
  const request = records.shift();
  assert.equal(request?.path, '/contents/' + path + '?ref=' + ref);
  const content = Buffer.from(JSON.stringify({ fork: projectUrl, forkCommit })).toString('base64');
  request.resolve({ status: 200, body: { type: 'file', path, encoding: 'base64', content } });
  await turn();
}
async function pin(ref, sha, extra = {}) {
  const request = records.shift();
  assert.equal(request?.path, '/contents/engine/skymp?ref=' + ref);
  request.resolve({ status: 200, body: { path: 'engine/skymp', type: 'submodule',
    submodule_git_url: fork + '.git', sha, ...extra } });
  await turn();
}
async function credits() {
  install('build-1.3.17', 'build-1.3.16');
  dev = { tag: 'build-1.3.17', build: 'build-1.3.18' };
  const a = 'c'.repeat(40), b = 'd'.repeat(40);
  assert.equal(clientCommit('main'), null);
  assert.equal(clientCommit('main'), null);
  check('the new collection and both installer pins can load together', 0);
  assert.equal(clientCommit('dev'), null);
  await answer('build-1.3.16', 200, { commit: other });
  await clientRecord(other, a.slice(0, 8));
  await pin(other, a);
  assert.equal(clientCommit('main'), a);
  assert.equal(clientCommit('dev'), null);
  console.log('PASS  the public client follows the reused installer, independently of Dev');
  passes++;
  await answer('build-1.3.17', 200, { collectionRevision: 12 });
  await record(commit, 'shared', 12);
  await clientRecord(commit, b.slice(0, 8));
  await pin(commit, b);
  assert.equal(clientCommit('dev'), b);
  assert.equal(clientCommit('main'), a);
  assert.equal(requests.length + records.length, 0);
  check('Dev installer and Main collection share one manifest for the same tag', 12, 'shared');
  dev = { tag: 'build-1.3.19' };
  assert.equal(clientCommit('dev'), null);
  await answer(dev.tag, 200);
  dev = null;
  await clientRecord(commit, b.slice(0, 8));
  await pin(commit, b);
  assert.equal(clientCommit('dev'), null);
  console.log('PASS  a late reply cannot restore an installer the site no longer offers');
  passes++;

  install('build-1.3.17', 'build-1.3.20');
  const next = 'build-1.3.20';
  assert.equal(clientCommit('main'), null);
  await answer(next, 503);
  assert.equal(clientCommit('main'), null);
  assert.equal(requests.length + records.length, 0);
  now += 60000;
  assert.equal(clientCommit('main'), null);
  await answer(next, 200);
  await clientRecord(commit, a, 'https://example.invalid/fork');
  assert.equal(clientCommit('main'), null);
  assert.equal(records.length, 0);
  now += 60000;
  clientCommit('main');
  await clientRecord(commit, 'unknown');
  assert.equal(clientCommit('main'), null);
  assert.equal(records.length, 0);
  for (const [hash, extra] of [[b, {}], [a, { type: 'file' }], [a, { path: 'engine/other' }],
      [a, { submodule_git_url: 'another project' }], [a.slice(0, 8), {}]]) {
    now += 60000;
    clientCommit('main');
    await clientRecord(commit, a.slice(0, 8));
    await pin(commit, hash, extra);
    assert.equal(clientCommit('main'), null);
    await turn();
    assert.equal(requests.length + records.length, 0);
  }
  check('missing or conflicting client sources do not affect the collection link', 12, 'shared');
  now += 60000;
  clientCommit('main');
  await clientRecord(commit, a);
  await pin(commit, a);
  assert.equal(clientCommit('main'), a);
  assert.equal(requests.length + records.length, 0);
  console.log('PASS  installer credits recover only when both source records agree on the full pin');
  passes++;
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
  // Once a manifest identifies a build, both pages reuse it. Each bad
  // revision here belongs to a different immutable release.
  let badBuild = 100;
  for (const bad of [{ tag: 'build-1.3.1' }, { repo: 'other/project' }, { commit: 'main' },
    { collectionRevision: true }, { collectionRevision: '8' }, { collectionRevision: 2.5 }]) {
    now += 60000;
    install('build-1.3.' + badBuild++);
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
    if (status === 503) await answer(setup.build, 200, { collectionRevision: 8 });
    downloadsFacts();
    await turn();
    assert.equal(requests.length, 0);
    assert.equal(records.length, 1);
    await record(commit, slug, revision, status);
    check(label, expected, slug);
    check('repeated visitor during ' + label, expected, slug);
    await turn();
    assert.equal(requests.length + records.length, 0);
  }
  await credits();
  console.log(passes + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
