'use strict';
/*
  test-9753-stand-in-engine.js

      node game/tests/test-9753-stand-in-engine.js

  #9753. Every harness starts from one stand-in engine
  (tests/stand-in-engine.js), whose list names every call the engine has.
  A call the gamemode makes that the list does not name breaks each harness
  that runs that part of the gamemode, one at a time and each on its own, so
  this is the one check that finds it, on the pull request that adds the call.

    A  every engine call in the gamemode's parts (game/gamemode/*.ts) is in the
       list. If this is red, add the name it prints to ENGINE in
       tests/stand-in-engine.js, with the quiet answer it gives.
    B  the reading behind A finds a new call however a part makes it: on mp, on
       another name for the engine, through a helper that takes the call's
       name, and in a list of names; and it takes no other object for the
       engine
    C  what the stand-in does: a call nobody wrote is there and answers, a
       harness's own is kept, a name the engine does not have is refused, and
       an engine without a call has none
    D  every name in the list is one the engine at the pin has, so no harness
       leans on a call a server lacks. Read from engine/skymp, which only the
       nightly and an engine build have; elsewhere it says SKIP.

    E  no harness writes its own engine: an mp in a tests folder comes from
       standInEngine, or from stand-in-server.js. If this is red, wrap the
       object it names: mp: standInEngine({ ... }).

  Reads files only. Under a second.
*/
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const PARTS = path.join(ROOT, 'game', 'gamemode');
const KNOWN = new Set(standInEngine.METHODS);
let pass = 0, fail = 0;
function yes(what, ok, detail) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (detail ? '\n      ' + String(detail) : '')); }
}

/*
  The names a Map, a timer or a character's state answers to as well, so an
  object asked only for these may be anything.
*/
const COMMON = new Set(['clear', 'get', 'isConnected', 'kick', 'on', 'place', 'set', 'tick']);
const HANDLER = /^on[A-Z]/;   // what the engine calls on the gamemode, not the other way round

function withoutComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, function (c) { return c.replace(/[^\n]/g, ' '); })
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
}

/*
  The functions given the engine as their first argument, packIds(mp, row),
  whatever part they are written in: the parts share one scope.
*/
function takersOf(sources) {
  const takers = new Set();
  sources.forEach(function (source) {
    for (const m of withoutComments(source).matchAll(/([A-Za-z_$][\w$]*)\(\s*mp\s*[,)]/g)) { takers.add(m[1]); }
  });
  return takers;
}

// An event registered with makeEventSource is called by the engine. Its
// handler can live in another part. An underscore alone is not a registration.
function customEvents(sources) {
  const names = new Set();
  for (const source of sources) {
    for (const m of withoutComments(source).matchAll(/\bmp\.makeEventSource\(\s*(['"])(_\w+)\1\s*,/g)) names.add(m[2]);
  }
  return names;
}

/*
  The engine calls in one part's text, name to line. The engine is mp
  wherever it is written, any other name the same part calls something on
  that only the engine has (api.getDescFromId(id)), and what a function that
  is given mp calls it. Everything asked of any of them is an engine call. A
  call by name, mp[key], takes its names from the helper it stands in,
  call('getDescFromId', id), from the line that sets key, or from the list
  last written above it.
*/
function engineCalls(source, known, takers, events = customEvents([source])) {
  const text = withoutComments(source);
  const found = new Map();
  function add(name, at) {
    if (!HANDLER.test(name) && !found.has(name)) { found.set(name, text.slice(0, at).split('\n').length); }
  }
  const asked = Array.from(text.matchAll(/([A-Za-z_$][\w$]*)\)?\s*\??\.\s*(?=([A-Za-z_$][\w$]*)(\s*\()?)/g));
  const engines = new Set(['mp']);
  asked.forEach(function (m) { if (m[3] && known.has(m[2]) && !COMMON.has(m[2])) { engines.add(m[1]); } });
  for (const m of text.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(\s*([A-Za-z_$][\w$]*)/g)) {
    if (takers && takers.has(m[1])) { engines.add(m[2]); }
  }
  asked.forEach(function (m) {
    if (!engines.has(m[1])) return;
    const afterName = m.index + m[0].length + m[2].length;
    if (m[1] === 'mp' && events.has(m[2]) && /^\s*=(?!=|>)/.test(text.slice(afterName))) return;
    add(m[2], m.index);
  });

  for (const m of text.matchAll(/'([A-Za-z_$][\w$]*)'\s+in\s+([A-Za-z_$][\w$]*)/g)) {
    if (engines.has(m[2])) { add(m[1], m.index); }
  }
  for (const m of text.matchAll(/([A-Za-z_$][\w$]*)\[\s*([A-Za-z_$][\w$]*)\s*\]/g)) {
    if (!engines.has(m[1])) { continue; }
    const above = text.slice(Math.max(0, m.index - 600), m.index);
    // A helper whose first word is the call's name: every name it is given.
    const helpers = Array.from(above.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(\s*([A-Za-z_$][\w$]*)/g))
      .filter(function (h) { return h[2] === m[2]; });
    if (helpers.length) {
      const name = helpers[helpers.length - 1][1];
      for (const c of text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\(\s*'([\w$]+)'/g)) {
        if (c[1] === name) { add(c[2], c.index); }
      }
      continue;
    }
    const sets = Array.from(above.matchAll(/(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=([^;\n]*'[^;\n]*);/g))
      .filter(function (d) { return d[1] === m[2]; });
    if (sets.length) {
      for (const n of sets[sets.length - 1][2].matchAll(/[?:]\s*'([A-Za-z_$][\w$]*)'/g)) { add(n[1], m.index); }
      continue;
    }
    const lists = Array.from(above.matchAll(/\[(\s*'[\w$]+'\s*(?:,\s*'[\w$]+'\s*)*),?\s*\]/g));
    if (lists.length) {
      const last = lists[lists.length - 1];
      for (const n of last[1].matchAll(/'([\w$]+)'/g)) { add(n[1], m.index); }
    }
  }
  return found;
}

// ---- A. the gamemode's calls -------------------------------------------------
{
  const calls = new Map(), texts = new Map();
  fs.readdirSync(PARTS).filter(function (f) { return f.endsWith('.ts'); }).sort().forEach(function (part) {
    texts.set(part, fs.readFileSync(path.join(PARTS, part), 'utf8'));
  });
  const takers = takersOf(Array.from(texts.values()));
  const events = customEvents(texts.values());
  texts.forEach(function (text, part) {
    engineCalls(text, KNOWN, takers, events).forEach(function (line, name) {
      if (!calls.has(name)) { calls.set(name, part + ':' + line); }
    });
  });
  const missing = Array.from(calls.keys()).filter(function (name) { return !KNOWN.has(name); });
  yes('A1 every engine call the gamemode makes is in tests/stand-in-engine.js (' + calls.size + ' calls)', missing.length === 0,
    'add to ENGINE: ' + missing.map(function (name) { return name + ' (' + calls.get(name) + ')'; }).join(', '));
  // One of each shape in the real parts, so a reading that went blind is seen.
  const shapes = ['makeProperty', 'setServerMadeNpcPlacements', 'setNpcServerControlled', 'getFactionReactions',
    'getPersistenceCapabilities', 'canPlaceFerryDeck', 'encodeInventory'];
  const unseen = shapes.filter(function (name) { return !calls.has(name); });
  yes('A2 and the reading sees the calls made on api, by name, in a list and through a function given mp', unseen.length === 0, 'not seen: ' + unseen.join(', '));
}

// ---- B. the reading ----------------------------------------------------------
{
  const names = function (text) {
    return Array.from(engineCalls(text, KNOWN, takersOf([text])).keys()).filter(function (n) { return !KNOWN.has(n); }).join(',');
  };
  yes('B1 a new call on mp', names('mp.set(1, 2, 3);\nmp.brandNew(1);') === 'brandNew');
  yes('B2 a new call on another object\'s mp', names('deps.mp.brandNew(1);') === 'brandNew');
  yes('B3 a new call asked about first', names('if (typeof mp.brandNew === \'function\') { }') === 'brandNew' &&
    names('return \'brandNew\' in mp;') === 'brandNew');
  yes('B4 a new call on a second name for the engine',
    names('const d = api.getDescFromId(1);\napi.brandNew([d]);') === 'brandNew');
  yes('B5 a new call through a helper that takes its name',
    names('function call(method, ...args) {\n  const fn = mp[method];\n  return fn.apply(mp, args);\n}\ncall(\'brandNew\', 1);') === 'brandNew');
  yes('B6 a new call in a list of names',
    names('[\'getDescFromId\', \'brandNew\'].every(function (k) { return typeof mp[k] === \'function\'; });') === 'brandNew');
  yes('B7 a new call in a function that is given mp',
    names('function f(engine) {\n  engine.brandNew();\n}\nf(mp);') === 'brandNew' &&
    names('function f(engine, way) {\n  var call = way ? \'encodeInventory\' : \'brandNew\';\n  engine[call]();\n}\nf(mp, 1);') === 'brandNew');
  yes('B8 a handler the engine calls is not one', names('mp.onBrandNew = guard(\'onBrandNew\', f);') === '');
  yes('B9 nor is a comment', names('/* mp.brandNew */\n// mp.brandNew(1)\nmp.set(1); // mp.brandNew') === '');
  yes('B10 nor another object that answers get and set', names('store.get(1); store.brandNew(2); state.isConnected; state.brandNew;') === '');
  yes('B11 only a registered event assignment is a custom handler',
    names("mp.makeEventSource('_sample', ''); mp._sample = f;") === '' &&
    names("mp.makeEventSource('_sample', ''); mp._sample();") === '_sample' &&
    names("mp.makeEventSource('_sample', ''); mp._another = f;") === '_another' &&
    names("// mp.makeEventSource('_sample', '');\nmp._sample = f;") === '_sample');
}

// ---- C. the stand-in ---------------------------------------------------------
{
  const refused = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message); } };
  const own = { get: function () { return 'mine'; }, onDeath: function () { } };
  const mp = standInEngine(own);
  yes('C1 it gives back the harness\'s own object, with what it wrote', mp === own && mp.get(1, 'x') === 'mine');
  const failed = standInEngine.METHODS.filter(function (name) {
    return typeof mp[name] !== 'function' || refused(function () { mp[name]({ entries: [] }); }) !== '';
  });
  yes('C2 and every call of the engine, each answering', failed.length === 0, failed.join(', '));
  yes('C3 two engines share no answer that can be changed', (function () {
    mp.getActorPos(1)[0] = 9;
    mp.loadNpcBatch(0, 1).actorIds.push(1);
    const other = standInEngine();
    return other.getActorPos(1)[0] === 0 && other.loadNpcBatch(0, 1).actorIds.length === 0;
  })());
  yes('C4 a name the engine does not have is refused by name',
    /brandNew/.test(refused(function () { standInEngine({ brandNew: function () { } }); })) &&
    /brandNew/.test(refused(function () { standInEngine({}, { without: ['brandNew'] }); })));
  yes('C5 an engine older than a call has none',
    !('setRealmClock' in standInEngine({}, { without: ['setRealmClock'] })));
  yes('C8 the realm clock gives one moment, as the engine does, on a clock that moves at each reading', (function () {
    const real = Date.now;
    let at = 1000;
    Date.now = function () { return at++; };
    try { const c = standInEngine().getRealmClock(); return c.realMs === c.gameMs; } finally { Date.now = real; }
  })());
  const heard = [];
  standInEngine({}, { quiet: function (name) { heard.push(name); } }).kick(1);
  yes('C6 a quiet answer can be counted', heard.join() === 'kick');
  yes('C7 and told from the harness\'s own', standInEngine.answers(mp, 'get') && !standInEngine.answers(mp, 'set'));
}

// ---- E. nobody writes an engine of their own ---------------------------------
{
  const own = /(?<![\w$.])mp\s*[=:]\s*(?:\{(?!\s*\})|new Proxy\b)/;
  const found = [];
  (function look(dir, inTests) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!/^(\.git|node_modules|engine|worktrees|temp|bin|obj)$/.test(entry.name)) { look(full, inTests || entry.name === 'tests'); }
      } else if (inTests && entry.name.endsWith('.js') && full !== __filename) {
        const text = withoutComments(fs.readFileSync(full, 'utf8'));
        const at = text.search(own);
        if (at >= 0) { found.push(path.relative(ROOT, full).split(path.sep).join('/') + ':' + text.slice(0, at).split('\n').length); }
      }
    });
  })(ROOT, false);
  yes('E1 no harness writes its own engine', found.length === 0, 'wrap with standInEngine: ' + found.join(', '));
  yes('E2 and the reading knows one: an object, one in a list of globals, and a Proxy',
    own.test('const mp = { get() {} };') && own.test('{ console, mp: { get() {} } }') && own.test('const mp = new Proxy(base, {});') &&
    !own.test('const mp = standInEngine({ get() {} });') && !own.test('const sample = { get() {} };'));
}

// ---- D. the engine at the pin ------------------------------------------------
{
  const file = path.join(ROOT, 'engine', 'skymp', 'skymp5-server', 'cpp', 'addon', 'ScampServer.cpp');
  if (!fs.existsSync(file)) {
    if (process.env.THORNSWOOD_FORK_REQUIRED === '1') {
      yes('D0 engine/skymp is checked out (THORNSWOOD_FORK_REQUIRED is set)', false);
    } else {
      console.log('SKIP  engine/skymp is not checked out here; the nightly fetches it at the pin and runs D1');
    }
  } else {
    const there = new Set(Array.from(fs.readFileSync(file, 'utf8').matchAll(/InstanceMethod\(\s*"(\w+)"/g), function (m) { return m[1]; }));
    const lacking = standInEngine.METHODS.filter(function (name) { return !there.has(name); });
    yes('D1 the engine at the pin has every call in the list (' + there.size + ' there)', there.size > 0 && lacking.length === 0, lacking.join(', '));
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
