'use strict';
/*
  Test-WorldByPlugin.js

  The world check before a keep-the-world move (docs/LOAD-ORDER-MOVE.md):
  whether every form id a world and its private registers keep follows its
  plugin when the load order moves, read before anything live changes.

      node scripts/deploy/Test-WorldByPlugin.js --was <order> --now <order>
           --forms <changeForms folder or one JSON array> [--private <folder>]
           [--data <plugins folder>] [--forget <name>]... [--start]

  <order> is a JSON file with a loadOrder list, a server-settings.json or
  records/load-order.json. Whether a plugin is light is read from its file's
  header in --data (0x200, or an .esl name), or from the file's own "light"
  list when it has one; a plugin that is in neither and is not an .esl stops
  the check, since its forms' ids cannot be worked out. --forms is a world the
  way the file driver lays it out, one change form a file, which is what
  scripts/deploy/World.ps1's Open-ThornswoodWorld reads a MongoDB world out
  as; --private is the server's private folder.

  WHAT IT HOLDS. Since #6237 and #6245 a saved form id is a descriptor,
  "<local hex>:<plugin>", and the engine (StableIds in the fork) and the
  gamemode (idOf, packIds) turn it into this load order's id when they read
  it. So a move translates nothing on disk: each descriptor is the same
  record under the new order, at its new id. This holds the three ways that
  could still fail:

    - a raw id a plugin that moves owns, anywhere the world or a register
      keeps one: it is read as the same number after the move, which is
      another record. In a change form's own id fields the engine refuses a
      raw id a loaded plugin owns at start, so there it stops the check even
      when the plugin does not move: the server would not start.
    - a raw id no plugin owns before the move and one does after (the top
      byte the new plugin takes up at the end of the full order): the same.
    - a descriptor naming a plugin the new order does not load and
      forgetPlugins does not name: the engine refuses it at start.

  A FORM THAT IS A FORGOTTEN PLUGIN'S (#9569). The engine (StableIds.Decode
  in the fork, ThornswoodRP/skymp 467) answers for such a form as a whole,
  and this says what it will do, one FORGETS line each: a form of the
  plugin's own (formDesc), made on its base (baseDesc), templated on it
  (templateChain), or standing in its cell or world when it is not a
  character, is dropped with what it held; a character standing in one is
  put at their spawn point; a spawn point in one becomes the server's start
  point for a character, and where it stands for anything else. A character
  whose spawn point is gone stops the check unless --start says the server
  names a start point (its settings' startPoints), as the engine stops then.

  A raw number is read as an id where StableIds keeps ids, under a key that
  names an id (id, ids, ref, base, form, and every word ending in one), and
  as eight hex digits anywhere, a key included. One that names the same
  record before and after the move, a base master's or nobody's, is counted
  and let be.

  Two numbers that look like one are not (#9874), and are counted apart:

    - a character's number: the launcher draws it at random, so it can fall
      where a plugin's forms are. It is one under a key that names a person
      (pid, profileId, and every word ending in one), and where it is written
      in decimal as a person the world or a characters register knows.
    - the needs record's weather when it is a bare number, as gamemodes
      before #9874 wrote it. needs.ts reads a weather only by its plugin, so
      that number is read as no weather under any order, and the next
      report writes the sky again.

  Prints MOVE and INSERTED lines for the order, FOLLOWS for each moved
  plugin with how many kept descriptors name it (one as it was and as it
  will be read), STOP for each problem, and KEEP-THE-WORLD CHECK PASSED or
  FAILED. Exit 0 only when it passed. It reads and writes nothing else, and
  needs no game, server or database. tests/test-load-order-move.ps1 holds it.
*/
const fs = require('fs');
const path = require('path');

const CREATED = 0xff000000;
const DESC = /^([0-9a-f]{1,8}):(.+\.(?:esm|esp|esl))$/i;
const HEX8 = /^(?:0x)?([0-9a-f]{8})$/i;
const IDISH = /(?:^|[a-z_])(?:id|ids|ref|refs|base|form|forms)$/i;
// A key whose number is a character's, never a form's (#9874).
const PERSON = /(?:^pid|^profileId|Pid|ProfileId)s?$/;
// Where needs.ts reads a weather, by its plugin only (#9874).
const SKY = /\.dynamicFields\.thornswoodNeeds\.sky$/;
// The fields StableIds keeps a plugin's form ids in (utils/StableIds.h).
const STABLE = new Set(['baseId', 'enchantmentId', 'poisonId', 'effectId', 'leftSpell', 'rightSpell',
  'voiceSpell', 'instantSpell', 'raceId', 'headTextureSetId', 'headpartIds', 'learnedSpells', 'learnedEnchantments']);

function leaf(p) { return String(p).trim().split(/[\\/]/).pop(); }

/* The plugin's kind from its header: an .esl name or 0x200 in its flags. */
function lightOfFile(file) {
  if (/\.esl$/i.test(file)) { return true; }
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(12);
    const n = fs.readSync(fd, b, 0, 12, 0);
    if (n < 12 || b.toString('latin1', 0, 4) !== 'TES4') { throw new Error(file + ' is not a plugin'); }
    return (b.readUInt32LE(8) & 0x200) !== 0;
  } finally { fs.closeSync(fd); }
}

/*
  A load order as the engine numbers it: full plugins by their index, light
  ones by their slot under 0xFE. names in load order; isLight(name).
*/
function makeOrder(names, isLight) {
  const full = [], light = [], all = [];
  const at = new Map();
  for (const raw of names) {
    const n = leaf(raw);
    if (!n || at.has(n.toLowerCase())) { continue; }
    const l = !!isLight(n);
    at.set(n.toLowerCase(), { name: n, light: l, index: l ? light.length : full.length });
    (l ? light : full).push(n);
    all.push(n);
  }
  return { full, light, all, at };
}

/* Read an order file; data is a plugins folder to read headers from. */
function readOrder(file, data) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const names = (doc.loadOrder || []).map(String);
  if (!names.length) { throw new Error(file + ' names no loadOrder'); }
  const given = new Set((doc.light || []).map((x) => leaf(x).toLowerCase()));
  return makeOrder(names, (n) => {
    if (given.has(n.toLowerCase())) { return true; }
    if (Array.isArray(doc.light)) { return /\.esl$/i.test(n); }
    if (/\.esl$/i.test(n)) { return true; }
    const raw = names.find((x) => leaf(x).toLowerCase() === n.toLowerCase());
    for (const f of [data ? path.join(data, n) : '', raw && path.isAbsolute(raw) ? raw : '']) {
      if (f && fs.existsSync(f)) { return lightOfFile(f); }
    }
    throw new Error(n + ' is in ' + file + ' and in no --data folder, so whether it is light cannot be read');
  });
}

/* The runtime id a descriptor names under order, or null when its plugin is not loaded. */
function idOfDesc(desc, order) {
  const m = DESC.exec(String(desc));
  if (!m) { throw new Error(desc + ' is not a descriptor'); }
  const local = parseInt(m[1], 16) >>> 0;
  const p = order.at.get(m[2].toLowerCase());
  if (!p) { return null; }
  if (p.light) {
    if (local > 0xfff) { throw new Error(desc + ' names no form: ' + p.name + ' is light'); }
    return (0xfe000000 | (p.index << 12) | local) >>> 0;
  }
  if (local > 0xffffff) { throw new Error(desc + ' names no form'); }
  return ((p.index << 24) | local) >>> 0;
}

/* The plugin and local id a runtime id names under order, or null for none. */
function ownerOf(id, order) {
  id = id >>> 0;
  if (!id || id >= CREATED) { return null; }
  if ((id >>> 24) === 0xfe) {
    const n = order.light[(id >>> 12) & 0xfff];
    return n ? { plugin: n, local: id & 0xfff } : null;
  }
  const n = order.full[id >>> 24];
  return n ? { plugin: n, local: id & 0xffffff } : null;
}

function sameRecord(a, b) {
  return !!a && !!b && a.plugin.toLowerCase() === b.plugin.toLowerCase() && a.local === b.local;
}
function hex(n) { return (n >>> 0).toString(16).padStart(8, '0'); }
function said(o) { return o ? o.local.toString(16) + ':' + o.plugin : 'nothing'; }

/* Every kept plugin whose index changes, and the plugins the new order adds. */
function movesOf(was, now) {
  const moved = [], inserted = [];
  for (const p of now.all) {
    const a = was.at.get(p.toLowerCase()), b = now.at.get(p.toLowerCase());
    if (!a) { inserted.push(p); continue; }
    if (a.light !== b.light || a.index !== b.index) { moved.push({ name: p, light: b.light, from: a.index, to: b.index }); }
  }
  const gone = was.all.filter((p) => !now.at.has(p.toLowerCase()));
  return { moved, inserted, gone };
}

/*
  The check over a world and its registers. forms and registers are
  [{ name, doc }]; forget names the plugins the new order's forgetPlugins
  names. Returns { stops, kept, people, skies, follows, samples, descs, forms,
  registers }.
*/
/* Everybody the world or a characters register knows, by number in decimal. */
function peopleOf(forms, registers) {
  const out = new Set();
  for (const f of forms) { if (f.doc && f.doc.profileId > 0) { out.add(String(f.doc.profileId)); } }
  for (const r of registers) {
    const who = r.doc && /(?:^|\/)characters[^/]*\.json$/.test(r.name) ? r.doc.who : null;
    if (who && typeof who === 'object') { Object.keys(who).forEach((k) => out.add(k)); }
  }
  return out;
}

function scan(forms, registers, was, now, forget, opts) {
  const forgotten = new Set((forget || []).map((x) => String(x).toLowerCase()));
  const hasStart = !!(opts && opts.start);
  const forgets = [];
  // The forgotten plugin a form's own key names, or null (StableIds::Forgotten).
  function gone(text) {
    const m = DESC.exec(String(text || ''));
    if (!m) { return null; }
    const plugin = m[2];
    return !now.at.has(plugin.toLowerCase()) && forgotten.has(plugin.toLowerCase()) ? plugin : null;
  }
  // What the engine does with the form as a whole: true when it drops it.
  function dropsWhole(doc, where) {
    for (const key of ['formDesc', 'baseDesc']) {
      const p = gone(doc[key]);
      if (p) { forgets.push(where + ' is dropped with all it held: its ' + key + ' is ' + doc[key] + ', and ' + p + ' is forgotten'); return true; }
    }
    for (const t of Array.isArray(doc.templateChain) ? doc.templateChain : []) {
      const p = gone(t);
      if (p) { forgets.push(where + ' is dropped with all it held: its template ' + t + ' is ' + p + '\'s, which is forgotten'); return true; }
    }
    const person = typeof doc.profileId === 'number' && doc.profileId >= 0;
    const cell = gone(doc.worldOrCellDesc);
    const spawn = gone(doc.spawnPoint_cellOrWorldDesc);
    if (!person) {
      if (cell) { forgets.push(where + ' is dropped with all it held: it stands in ' + doc.worldOrCellDesc + ', and ' + cell + ' is forgotten'); return true; }
      if (spawn) { forgets.push(where + ' respawned in ' + doc.spawnPoint_cellOrWorldDesc + ' (' + spawn + ', forgotten); it respawns where it stands'); }
      return false;
    }
    if (spawn) {
      if (!hasStart) {
        stops.push(where + ' is a character who respawns in ' + doc.spawnPoint_cellOrWorldDesc + ', and ' + spawn + ' is forgotten, but no start point was given (--start): the server would refuse to start');
      } else {
        forgets.push(where + ' is a character who respawned in ' + doc.spawnPoint_cellOrWorldDesc + ' (' + spawn + ', forgotten); they respawn at the server\'s start point');
      }
    }
    if (cell) { forgets.push(where + ' is a character who stood in ' + doc.worldOrCellDesc + ' (' + cell + ', forgotten); they are put at ' + (spawn ? 'the start point' : 'their spawn point')); }
    return false;
  }
  const moves = movesOf(was, now);
  const movedSet = new Set(moves.moved.map((m) => m.name.toLowerCase()));
  const stops = [];
  const follows = new Map();
  const samples = new Map();
  const persons = peopleOf(forms, registers);
  let kept = 0, descs = 0, people = 0, skies = 0;

  function desc(text, where) {
    const m = DESC.exec(text);
    const plugin = m[2];
    descs++;
    if (!now.at.has(plugin.toLowerCase())) {
      if (forgotten.has(plugin.toLowerCase())) { return; }
      stops.push(where + ' is ' + text + ', and the new order does not load ' + plugin + ' nor forgetPlugins name it: the server would refuse to start');
      return;
    }
    const k = now.at.get(plugin.toLowerCase()).name;
    if (movedSet.has(k.toLowerCase())) {
      follows.set(k, (follows.get(k) || 0) + 1);
      if (!samples.has(k)) {
        const a = was.at.has(plugin.toLowerCase()) ? idOfDesc(text, was) : null;
        samples.set(k, { where, text, was: a, now: idOfDesc(text, now) });
      }
    }
  }
  function raw(id, where, strict) {
    id = id >>> 0;
    if (!id || id >= CREATED) { return; }
    const a = ownerOf(id, was), b = ownerOf(id, now);
    if (strict && a) {
      stops.push(where + ' is the raw id ' + hex(id) + ', which ' + a.plugin + ' owns: the engine refuses a raw id in a saved form at start (StableIds), before and after the move');
      return;
    }
    if ((!a && !b) || sameRecord(a, b)) { kept++; return; }
    stops.push(where + ' is the raw id ' + hex(id) + ', ' + said(a) + ' before the move and ' + said(b) + ' after it: it would point at another record');
  }
  function walk(v, where, key, inForm) {
    if ((typeof v === 'number' || typeof v === 'string') && PERSON.test(key || '') && /^[0-9]+$/.test(String(v))) { people++; return; }
    if (typeof v === 'string') {
      if (persons.has(v)) { people++; return; }
      if (SKY.test(where) && HEX8.test(v)) { skies++; return; }
      let t = v;
      if (/%3a/i.test(t)) { try { t = decodeURIComponent(t); } catch (e) { t = v; } }
      if (DESC.test(t)) { desc(t, where); return; }
      const h = HEX8.exec(t);
      if (h || (key && IDISH.test(key) && /^[0-9a-f]{6,8}$/i.test(t))) { raw(parseInt(h ? h[1] : t, 16), where, false); }
      return;
    }
    if (typeof v === 'number') {
      if (Number.isInteger(v) && v > 0 && key && (STABLE.has(key) || IDISH.test(key))) { raw(v, where, inForm && STABLE.has(key)); }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, where + '[' + i + ']', key, inForm)); return; }
    if (!v || typeof v !== 'object') { return; }
    for (const k of Object.keys(v)) {
      if (DESC.test(k)) { desc(k, where + ' key ' + k); }
      else if (persons.has(k)) { people++; }
      else if (HEX8.test(k)) { raw(parseInt(HEX8.exec(k)[1], 16), where + ' key ' + k, false); }
      // A form's own fields are the engine's; its dynamicFields are the
      // gamemode's, which the engine reads back as they were written.
      walk(v[k], where + '.' + k, k, inForm && k !== 'dynamicFields');
    }
  }
  for (const f of forms) {
    let doc = f.doc;
    // appearanceDump may be kept as text holding JSON.
    if (doc && typeof doc.appearanceDump === 'string' && doc.appearanceDump.trim().startsWith('{')) {
      try { doc = Object.assign({}, doc, { appearanceDump: JSON.parse(doc.appearanceDump) }); } catch (e) { /* read as text */ }
    }
    if (doc && typeof doc === 'object' && !doc.isDeleted && dropsWhole(doc, 'form ' + f.name)) { continue; }
    walk(doc, 'form ' + f.name, '', true);
  }
  for (const r of registers) { walk(r.doc, r.name, '', false); }
  return { stops, forgets, kept, people, skies, follows, samples, descs, moves, forms: forms.length, registers: registers.length };
}

/*
  A change form as the engine reads it under order (StableIds Decode): each
  descriptor in the fields StableIds keeps becomes this order's id, a number
  stays a number. For a harness, which holds that every descriptor comes back
  as the same record under two orders.
*/
function decodeForm(doc, order) {
  const out = JSON.parse(JSON.stringify(doc));
  (function walk(v) {
    if (Array.isArray(v)) { return v.map((x) => walk(x)); }
    if (!v || typeof v !== 'object') { return v; }
    for (const k of Object.keys(v)) {
      if (STABLE.has(k)) {
        const one = (x) => (typeof x === 'string' && DESC.test(x) ? idOfDesc(x, order) : x);
        v[k] = Array.isArray(v[k]) ? v[k].map(one) : one(v[k]);
      }
      if (v[k] && typeof v[k] === 'object') { v[k] = walk(v[k]); }
    }
    return v;
  })(out);
  return out;
}

function readJsonFiles(dir) {
  const out = [];
  (function go(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!/^_discarded/.test(e.name)) { go(p); } continue; }
      if (!/\.json$/i.test(e.name)) { continue; }
      out.push({ name: path.relative(dir, p), doc: JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) });
    }
  })(dir);
  return out;
}

function main(argv) {
  const opt = { forget: [], start: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--forget') { opt.forget.push(argv[++i]); continue; }
    if (a === '--start') { opt.start = true; continue; }
    if (/^--(was|now|forms|private|data)$/.test(a)) { opt[a.slice(2)] = argv[++i]; continue; }
    console.log('STOP. ' + a + ' is not an argument this takes.');
    return 1;
  }
  if (!opt.was || !opt.now || !opt.forms) {
    console.log('STOP. --was, --now and --forms are needed. Nothing was read.');
    return 1;
  }
  let was, now, forms, registers = [];
  try {
    was = readOrder(opt.was, opt.data);
    now = readOrder(opt.now, opt.data);
    // Read it as a file and fall back to a folder on EISDIR, so nothing is
    // checked first and read later (a stat then a read could see two things).
    let text = null;
    try { text = fs.readFileSync(opt.forms, 'utf8'); } catch (e) { if (e.code !== 'EISDIR') { throw e; } }
    forms = text === null ? readJsonFiles(opt.forms)
      : JSON.parse(text.replace(/^\uFEFF/, '')).map((d, i) => ({ name: d.formDesc || String(i), doc: d }));
    if (opt.private) { registers = readJsonFiles(opt.private).map((r) => ({ name: 'private/' + r.name.replace(/\\/g, '/'), doc: r.doc })); }
  } catch (e) {
    console.log('STOP. ' + e.message + '. Nothing was checked.');
    return 1;
  }
  const r = scan(forms, registers, was, now, opt.forget, { start: opt.start });
  for (const p of r.moves.inserted) { console.log('INSERTED ' + p + (now.at.get(p.toLowerCase()).light ? ' (light)' : '') + ' at index 0x' + now.at.get(p.toLowerCase()).index.toString(16)); }
  for (const g of r.moves.gone) { console.log('GONE ' + g); }
  for (const m of r.moves.moved) { console.log('MOVE ' + m.name + (m.light ? ' light' : ' full') + ' 0x' + m.from.toString(16) + ' to 0x' + m.to.toString(16)); }
  for (const [k, n] of r.follows) {
    const s = r.samples.get(k);
    console.log('FOLLOWS ' + k + ': ' + n + ' kept descriptor(s), e.g. ' + s.where + ' ' + s.text + ' read as ' +
      (s.was === null ? 'nothing' : hex(s.was)) + ' before and ' + hex(s.now) + ' after');
  }
  for (const s of r.forgets) { console.log('FORGETS ' + s); }
  for (const s of r.stops) { console.log('STOP ' + s); }
  const what = r.forms + ' form(s), ' + r.registers + ' register(s), ' + r.descs + ' descriptor(s), ' + r.kept + ' raw number(s) that name the same record either way, ' +
    r.people + ' character number(s), ' + r.skies + ' weather(s) kept as a bare number and read as none';
  if (r.stops.length) { console.log('KEEP-THE-WORLD CHECK FAILED: ' + r.stops.length + ' problem(s) in ' + what); return 1; }
  console.log('KEEP-THE-WORLD CHECK PASSED: ' + what + '; every kept form follows its plugin');
  return 0;
}

module.exports = { makeOrder, readOrder, idOfDesc, ownerOf, movesOf, scan, decodeForm };
if (require.main === module) { process.exitCode = main(process.argv.slice(2)); }
