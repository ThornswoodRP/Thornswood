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
  ), others: others(fork, commit, source, new Set(Object.values(calls).flat())).join(' ') };
}

// #7090. What else a game plugin can call. The gamemode's scripts reach none
// of these, so they are kept apart from calls, which holds each method to its
// owner:
//   - every class the type file gives a constructor (new sp.HttpClient(url));
//   - every native Function in the .psc files Skyrim Platform ships, first
//     letter small, as the platform exposes it (TESModPlatform.closeMenu);
//   - every function its C++ sets on an object it hands to JavaScript
//     (.Set("getBackend", Napi::Function::New(...))), headers included;
//   - the methods of the client's WorldView and form views, which reach the
//     plugins as sp.storage.view.
function others(fork, commit, types, known) {
  const git = (...args) => execFileSync('git', ['-C', fork, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const names = new Set();
  for (const [, type, body] of types.matchAll(/^export declare class (\w+)[^\n]*\{\r?\n([\s\S]*?)^}/gm)) {
    if (/^\s*constructor\(/m.test(body)) names.add(type);
  }
  const read = (dir, wanted, each) => {
    const files = git('ls-tree', '-r', '--name-only', commit, dir).split('\n').filter(f => wanted.test(f));
    if (!files.length) throw new Error('No ' + wanted + ' in ' + dir);
    for (const f of files) each(git('show', commit + ':' + f));
  };
  read('skyrim-platform/src/platform_se', /\.psc$/i, source => {
    for (const [, fn] of source.matchAll(/^[ \t]*(?:[\w[\]]+[ \t]+)?Function[ \t]+([A-Za-z_]\w*)[ \t]*\([^)\n]*\)[^;\n]*\bnative\b/gim)) {
      names.add(fn[0].toLowerCase() + fn.slice(1));
    }
  });
  // The value is looked at ahead and not taken, so a short .Set does not
  // swallow the next one.
  read('skyrim-platform/src/platform_se/skyrim_platform', /\/skyrim_platform\/[^/]+\.(?:cpp|h)$/, source => {
    for (const [, fn, after] of source.matchAll(/\.Set\(\s*"([A-Za-z_$][\w$]*)"\s*,(?=([\s\S]{0,200}))/g)) {
      if (/Function::New|NapiHelper::|Napi::Function/.test(after.split(/\)\s*;/)[0])) names.add(fn);
    }
  });
  read('skymp5-client/src/view', /\.ts$/, source => {
    for (const [, fn] of source.matchAll(/^[ \t]+(?:(?:public|private|protected|static|async)[ \t]+)*([A-Za-z_$][\w$]*)[ \t]*\([^)\n]*\)[ \t]*(?::[ \t]*[^{\n]+)?\{?[ \t]*$/gm)) {
      if (!/^(?:if|for|while|switch|catch|function|return)$/.test(fn)) names.add(fn);
    }
  });
  return [...names].filter(name => !known.has(name)).sort();
}

if (require.main === module) {
  const [fork, commit] = process.argv.slice(2);
  if (!fork || !/^[a-f0-9]{40}$/.test(commit)) throw new Error('Expected the engine checkout and its full commit');
  process.stdout.write(JSON.stringify(record(path.resolve(fork), commit)));
}
module.exports = { readPlatform, record };
