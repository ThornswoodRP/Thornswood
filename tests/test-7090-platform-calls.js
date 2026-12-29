// test-7090-platform-calls.js
//
//     node tests/test-7090-platform-calls.js
//
// The game plugins call only what the pinned Skyrim Platform has (#7090).
//
// WHY THIS EXISTS. The plugins are run in harnesses against stand-ins of
// Skyrim Platform written by hand, and a stand-in can offer a method the
// real one does not have. That is how a getActorBase call passed two
// harnesses and threw in the game. The same check found two more on main
// on 27 Nov 2026: the front set the field of view with Game.setCameraFOV and
// the mark plugin read a cell's editor id with Utility.getFormEditorID, and
// the fork pinned then had neither (setCameraFOV was a console command there,
// not a call; fork commit d1de964d has since added it, #7200), so both only
// ever took their "this build has none" branch.
// tests/test-3126-settings.js held the field of view against a stand-in
// Game that had setCameraFOV.
//
// WHAT IT CHECKS. records/front-build.json's platformCalls, which
// Build-Front.ps1 -Record writes from the pinned fork commit with
// scripts/dev/Read-ClientPlatform.js: calls, the typings' methods
// (#7202), and others, what those leave out (the classes made with new, the
// .psc natives, the names the platform's C++ sets as functions, and the
// client's WorldView). Every
// method call in game/plugins/*.js (x.name(...)) must be one of those
// names, a name the JavaScript runtime itself gives values, or a name a
// plugin declares itself. Red on any other, with the file and line. A
// function a plugin only sends to a page as text (name.toString()) runs in
// the browser, so it is left out as the scripts in a plugin's strings are.
// tests/test-7202-platform-scripts.js does the same for the scripts the
// gamemode sends.
//
// The record and not engine/skymp: the gate's checkouts do not fetch the
// fork, and this reads no git, so it runs only when a plugin or the record
// changes. tests/test-one-engine.js holds front-build.json to the pin.
//
// First it proves the check finds a call the platform does not have, and
// leaves alone the ones written in a comment, a string, a template or a
// regular expression; then it runs on this tree.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const { tokens, withoutPageFunctions, declared, calls, builtins } = require('./plugin-calls.js');

const REPO = path.join(__dirname, '..');
const PLUGINS = path.join(REPO, 'game', 'plugins');

let pass = 0;
let fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

const front = JSON.parse(fs.readFileSync(path.join(REPO, 'records', 'front-build.json'), 'utf8'));
const server = JSON.parse(fs.readFileSync(path.join(REPO, 'records', 'server-build.json'), 'utf8'));
const pc = front.platformCalls || {};
const words = (list) => String(list || '').split(' ').filter(Boolean);
const others = words(pc.others);
const platform = new Set(Object.values(pc.calls || {}).flatMap(words).concat(others));
const runtime = builtins();

yes('records/front-build.json has platformCalls, written by Build-Front.ps1 -Record', !!pc.calls && platform.size > 0);
yes('  with the names the typings\' methods leave out', others.length > 0);
yes('  of the commit the server is built from', front.forkCommit === (server.source && server.source.commit));
// A pin move merged into a branch that already had platformCalls moves
// forkCommit and leaves the names of the older commit, which the gate cannot
// see without the fork; the names carry their own commit so it can.
yes('  and the names were read at that same commit, not an older pin\'s', pc.commit === front.forkCommit);

// What a set of sources calls that is in none of the three.
function misses(files) {
  const own = new Set();
  const read = {};
  for (const [name, src] of Object.entries(files)) {
    read[name] = withoutPageFunctions(tokens(src));
    for (const n of declared(read[name])) { own.add(n); }
  }
  const out = [];
  for (const [name, T] of Object.entries(read)) {
    for (const c of calls(T)) {
      if (platform.has(c.name) || runtime.has(c.name) || own.has(c.name)) { continue; }
      out.push(name + ':' + c.line + ' ' + c.name);
    }
  }
  return out;
}

// The check, on made up plugins.
{
  const planted = misses({
    'a.js': [
      "const sp = require('skyrimPlatform');",
      'const pc = sp.Game.getPlayer();',
      'const base = pc.getThornswoodNoSuchCall();',
      "sp.on('update', () => { pc.getActorValue('Health'); });",
      '// pc.getThornswoodInAComment();',
      "const s = 'pc.getThornswoodInAString()';",
      'const t = `a ${pc.getThornswoodInATemplate()} b`;',
      'const u = `pc.getThornswoodInTemplateText()`;',
      'const r = /x.getThornswoodInARegex()/;',
      'const o = { getThornswoodOwn() { return 1; } };',
      'o.getThornswoodOwn();',
      'pc?.getThornswoodOptional?.();',
      "[1, 2].map((x) => x).join(',');",
    ].join('\n'),
  });
  yes('a call the platform does not have is found, with its line', planted.includes('a.js:3 getThornswoodNoSuchCall'));
  yes('  and one inside ${ } in a template', planted.includes('a.js:7 getThornswoodInATemplate'));
  yes('  and one made with ?.', planted.includes('a.js:12 getThornswoodOptional'));
  yes('  and nothing else: not a comment, a string, template text, a regex, the plugin\'s own, the platform\'s or the runtime\'s',
      planted.length === 3);
  const page = (extra) => misses({
    'b.js': [
      'function drawn(find, box = {}) {',
      '  if (find) { return find().getThornswoodInThePage(); }',
      '}',
      "js('(' + drawn.toString() + ')()');",
      'pc.getThornswoodAfterIt();',
      'const work = (function* () { yield 1; })();',
      'work.next(); work.return();',
    ].concat(extra).join('\n'),
  });
  yes('a function sent to the page as text is the page\'s, and the call after it is still found',
      page([]).join() === 'b.js:5 getThornswoodAfterIt');
  yes('  and one the plugin runs itself too is read like the rest',
      page(['drawn(pc);']).join() === 'b.js:2 getThornswoodInThePage,b.js:5 getThornswoodAfterIt');
  yes('getActorBase, the one that threw in the game, is not a platform call', !platform.has('getActorBase'));
  yes('HttpClient (a class), closeMenu (a .psc native), getBackend (set by the C++) and getNthFormView (the WorldView) are',
      platform.has('HttpClient') && platform.has('closeMenu') && platform.has('getBackend') && platform.has('getNthFormView'));
  // DevApi.h, not a .cpp, sets blockConsoleMenus, right after
  // setMenuOpenKeyBlocked, whose look ahead once swallowed it.
  yes('blockConsoleMenus, set in a header right after another .Set, is too',
      platform.has('blockConsoleMenus'));
}

// This tree.
{
  const names = fs.readdirSync(PLUGINS).filter((f) => f.endsWith('.js')).sort();
  const files = {};
  for (const f of names) { files[f] = fs.readFileSync(path.join(PLUGINS, f), 'utf8'); }
  yes('game/plugins has plugins to read', names.length > 0);
  const found = misses(files);
  for (const m of found) { console.log('      game/plugins/' + m + ' is not in the pinned Skyrim Platform'); }
  yes('every call in game/plugins is the pinned Skyrim Platform\'s, the runtime\'s or a plugin\'s own', found.length === 0);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
