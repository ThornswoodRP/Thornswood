'use strict';
const {execFileSync} = require('node:child_process');
const path = require('node:path');

// #7202. The gate has no engine checkout. Record the public API when the
// build reads its pin, with each method under its actual owner.
function readPlatform(source) {
  const names = new Map();
  const add = (owner, method) => {
    if (!names.has(owner)) names.set(owner, new Set());
    names.get(owner).add(method);
  };
  const receivers = new Map();
  for (const m of source.matchAll(/^export declare (?:let|const) (\w+): (\w+)/gm)) {
    receivers.set(m[2], m[1]);
  }
  for (const m of source.matchAll(/^export declare function (\w+)\(/gm)) add('sp', m[1]);
  const instances = new Set();
  const classes = /^export (?:declare )?(?:class|interface) (\w+)[^\n]*\{\r?\n([\s\S]*?)^}/gm;
  for (const [, type, body] of source.matchAll(classes)) {
    const receiver = receivers.get(type);
    for (const [, isStatic, method] of body.matchAll(/^\s*(static )?(\w+)\(/gm)) {
      if (isStatic || receiver) add(isStatic ? type : receiver, method);
      else instances.add(method);
    }
  }
  names.set('instanceMethods', instances);
  return Object.fromEntries([...names].sort().map(([k, values]) => [k, [...values].sort()]));
}

function record(fork, commit) {
  const file = 'skyrim-platform/src/platform_se/codegen/convert-files/skyrimPlatform.ts';
  const source = execFileSync('git', ['-C', fork, 'show', commit + ':' + file], { encoding: 'utf8' });
  const calls = readPlatform(source);
  if (!calls.Game?.includes('getPlayer') || !calls.browser?.includes('executeJavaScript')) {
    throw new Error('No player or browser API in ' + file);
  }
  // The fork also registers native functions without adding them to the
  // type file. Read those exports at the same commit with one git process.
  const nativeDir = 'skyrim-platform/src/platform_se/skyrim_platform';
  const lines = execFileSync('git', ['-C', fork, 'grep', '-h', '-A', '2', '-F', 'exports.Set(', commit,
    '--', nativeDir + '/*.cpp', nativeDir + '/*.h'], {encoding: 'utf8'});
  const exports = new Set(calls.sp);
  const native = /\bexports\.Set\(\s*"(\w+)"\s*,\s*Napi::Function::New\(/g;
  for (const [, fn] of lines.matchAll(native)) exports.add(fn);
  calls.sp = [...exports].sort();

  // Keep the JSON front record readable. Declaration names never contain
  // whitespace and the gate splits them back into complete names.
  return { commit, file, calls: Object.fromEntries(
    Object.entries(calls).map(([owner, names]) => [owner, names.join(' ')])
  ) };
}

if (require.main === module) {
  const [fork, commit] = process.argv.slice(2);
  if (!fork || !/^[a-f0-9]{40}$/.test(commit)) throw new Error('Expected the engine checkout and its full commit');
  process.stdout.write(JSON.stringify(record(path.resolve(fork), commit)));
}
module.exports = { readPlatform, record };
