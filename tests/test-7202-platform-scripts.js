'use strict';
// #7202. A property sends its owner and neighbours JavaScript, not the
// surrounding server code. Read its builders without starting the server.
// The gate does not fetch the fork. Build-Front records its declarations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {readPlatform} = require('../scripts/dev/Read-ClientPlatform');
const root = path.join(__dirname, '..');

function clientLines(source) {
  const lines = source.split(/\r?\n/);
  const builders = new Set();
  for (const match of source.matchAll(/\bupdate(?:Owner|Neighbor)\s*:\s*([\w$]+)(?:\.toString\(\))?/g)) {
    builders.add(match[1]);
  }
  for (const match of source.matchAll(/\bupdate(?:Owner|Neighbor)\s*:\s*['"]\(['"]\s*\+\s*(\w+)\.toString\(/g)) {
    builders.add(match[1]);
  }
  // An event source can install a function on the client just as an
  // owner update can. Check its platform calls against the same pin.
  for (const match of source.matchAll(/\bmp\.makeEventSource\(\s*['"][^'"]+['"]\s*,\s*['"]\(['"]\s*\+\s*(\w+)\.toString\(/g)) {
    builders.add(match[1]);
  }
  const declarations = new Map();
  const rows = new Map();
  const pending = [];
  function fragments(i) {
    const start = i;
    while (i < lines.length) {
      const text = lines[i];
      rows.set(i + 1, {text, name: 'inline update', start});
      if (!/\+\s*$/.test(text)) return;
      i++;
    }
  }
  function collect(start, name, end) {
    for (let i = start; i < lines.length; i++) {
      const text = lines[i];
      if (!/^\s*(?:\/\/|\/\*|\*)/.test(text)) {
        rows.set(i + 1, {text, name, start});
        // Shared builders are spliced into strings or passed to concat.
        for (const match of text.matchAll(/(?:\+|\.concat\()\s*(\w+)\s*(?:\(\)|(?=[+,)]))\s*(?=[+,)])/g)) {
          if (declarations.has(match[1]) && (match[0].includes('()') || /^[A-Z_]+$/.test(match[1]))) {
            builders.add(match[1]);
          }
        }
      }
      if (end(text)) return;
    }
    throw new Error('Cannot find end of ' + name);
  }
  for (const [i, text] of lines.entries()) {
    const decl = /^(\s*)(function|const|let|var)\s+(\w+)\b/.exec(text);
    if (decl) {
      const [, indent, kind, id] = decl;
      if (kind === 'function' || /\b\w+\s*=\s*\[/.test(text)) {
        const end = kind === 'function'
          ? line => line.trimEnd() === indent + '}' || (line === text && /\{.*\}\s*$/.test(line))
          : line => /\]\)?\.join\(/.test(line);
        if (!declarations.has(id)) declarations.set(id, []);
        declarations.get(id).push({i, end});
      }
    }
    if (/\bupdate(?:Owner|Neighbor)\s*:\s*$/.test(text)) {
      const next = lines[i + 1] || '';
      if (/^\s*\[/.test(next)) pending.push(i + 1);
      else if (/^\s*['"`]/.test(next)) fragments(i + 1);
      else throw new Error('Unknown update expression at line ' + (i + 1));
    } else if (/\bupdate(?:Owner|Neighbor)\s*:\s*\[/.test(text)) {
      pending.push(i);
    } else if (/\bupdate(?:Owner|Neighbor)\s*:\s*['"`](?!['"`])/.test(text)) {
      fragments(i);
    }
  }
  for (const i of pending) collect(i, 'inline update', text => /\]\.join\(/.test(text));
  for (const name of builders) {
    if (!declarations.has(name)) throw new Error('Cannot find the client script builder ' + name);
    for (const {i, end} of declarations.get(name)) collect(i, name, end);
  }
  return [...rows].sort(([a], [b]) => a - b);
}

function missing(source, api) {
  const errors = [];
  const forms = new Set();
  const aliases = new Set();
  let lastBuilder;
  for (const [line, {text, name, start}] of clientLines(source)) {
    if (lastBuilder !== start) {
      forms.clear();
      aliases.clear();
      aliases.add('sp');
    }
    for (const [, alias] of text.matchAll(/\b(\w+)\s*=\s*ctx\.sp\b(?!\.)/g)) aliases.add(alias);
    lastBuilder = start;
    // Only follow a local whose source is a form lookup or cast. An
    // unrelated script, browser object or server variable may share a name.
    const assigned = /\b(?:var|let|const)\s+(\w+)\s*=\s*(?:ctx\.)?sp\.(?:\w+\.from|Game\.get(?:Player|FormEx|FormFromFile))\s*\(/g;
    for (const [, id] of text.matchAll(assigned)) forms.add(id);
    const methods = /\b(\w+)(?:\?\.|\.)(\w+)\s*(?:\?\.)?\s*\(/g;
    for (const [, receiver, fn] of text.matchAll(methods)) {
      if (forms.has(receiver) && !api.instanceMethods.includes(fn)) {
        errors.push('game/gamemode.js:' + line + ' ' + name + ' calls ' + receiver + '.' + fn);
      }
    }
    const calls = /\b(\w+)(?:\?\.|\.)(?:(\w+)(?:\?\.|\.))?(\w+)\s*(?:\?\.)?\s*\(/g;
    for (const [, receiver, type, fn] of text.matchAll(calls)) {
      if (!aliases.has(receiver) && !(receiver === 'ctx' && type === 'sp')) continue;
      const owner = receiver === 'ctx' ? 'sp' : type || 'sp';
      if (!api[owner]?.includes(fn)) errors.push('game/gamemode.js:' + line + ' ' + name + ' calls ' + owner + '.' + fn);
    }
  }
  return errors;
}

const sample = readPlatform([
  'export declare class Game extends PapyrusObject {',
  '  static getPlayer(): Actor | null',
  '}',
  'export declare class Actor extends Form {',
  '  static from(form: Form): Actor | null',
  '}',
  'export declare function printConsole(text: string): void',
].join('\n'));
const bad = [
  'function build() {',
  '  return [',
  '    "ctx.sp.Game.getPlayer();",',
  '    "var sp = ctx.sp;",',
  '    "sp.TESModPlatform.setCraftingInput(form, item, count);",',
  '    "sp.printConsole(42);"',
  '  ].join("\\n");',
  '}',
  "mp.makeProperty('a', {updateOwner: build(), updateNeighbor: ''});",
  'mp.makeProperty("b", {updateNeighbor: ["ctx.sp.Actor?.getPlayer?.()"].join("")});',
  'sp.Game.notAClientCall();',
  'mp.makeProperty("c", {updateOwner: ["var pc = sp.Game.getPlayer(); pc.getActorBase();"].join("")});',
  'function install(ctx) { ctx.sp.Game.absent(); }',
  "mp.makeEventSource('_test', '(' + install.toString() + ')(ctx);');",
].join('\n');
assert.deepEqual(missing(bad, sample), [
  'game/gamemode.js:5 build calls TESModPlatform.setCraftingInput',
  'game/gamemode.js:10 inline update calls Actor.getPlayer',
  'game/gamemode.js:12 inline update calls pc.getActorBase',
  'game/gamemode.js:13 install calls Game.absent',
]);

const record = require('../records/front-build.json');
const api = record.platformCalls;
assert.equal(api?.commit, record.forkCommit, 'Rebuild the platform call list at the current pin with Build-Front.ps1 -Record');
const source = fs.readFileSync(path.join(root, 'game', 'gamemode.js'), 'utf8');
const calls = Object.fromEntries(Object.entries(api.calls).map(
  ([owner, list]) => [owner, list.split(' ')]
));
// A line that stopped being recognized as part of an update must fail
// rather than disappearing from the check when a builder gets rewritten.
const scope = new Map(clientLines(source));
const lines = source.split(/\r?\n/);
for (const [i, line] of lines.entries()) {
  if (/^\s*\/\//.test(line)) continue;
  if (/\b(?:ctx\.)?sp\.\w+\.\w+\s*\(/.test(line)) {
    assert.ok(scope.has(i + 1), 'Unrecognized platform call at game/gamemode.js:' + (i + 1));
  }
}
// Exercise the real property builders too. A new missing call must be
// found in the string returned to the owner and in the shared form helper.
for (const [original, absent] of [
  ['sp.openBookWithText(', 'sp.missingBookReader('],
  ['sp.TESModPlatform.setCraftingInput(', 'sp.TESModPlatform.missingCraftingInput('],
  ['sp.Game.getLightModByName(', 'sp.Game.missingLightMod('],
  ['ctx.sp.browser.executeJavaScript(', 'ctx.sp.browser.missingExecute('],
]) {
  const edited = source.replace(original, absent);
  assert.ok(missing(edited, calls).some(error => error.endsWith(absent.slice(absent.indexOf('sp.') + 3, -1))),
    'Did not catch ' + absent);
}
const failures = missing(source, calls);
assert.equal(failures.length, 0, failures.join('\n'));
console.log('Checked ' + scope.size + ' property script lines against ' + api.commit);
