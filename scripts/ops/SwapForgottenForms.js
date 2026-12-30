'use strict';
/*
  SwapForgottenForms.js (#9569)

  The one-time swap of an item from a plugin the collection takes out for a
  kept item, in a server's saved world, while the server is stopped for the
  load order change that takes the plugin out. Patrick, 27 Dec 2026, on
  q-9569-removed-mod-items: "just the clean water exchange". Each Glacier
  Water (13f598:WindhelmSSE.esp) becomes one Clean Water
  (18042:Thornswood-Content.esp) wherever a person's things are kept.

  It cannot run in the gamemode: the server opens its saves before it loads
  the gamemode (skymp5-server/ts/index.ts, attachSaveStorage), and the engine
  drops what a forgotten plugin's form held right then (StableIds, the fork's
  #467). So the deploy agent runs it between its stop and its start, once,
  when the plugin first goes into forgetPlugins.

      node scripts/ops/SwapForgottenForms.js --forms <changeForms folder>
           --private <private folder> --aside <folder> --swap <from>=<to>[,...]
           [--look]

  Every string in a form or in a gamemode register (the JSON files of the
  private folder: chests, stalls, banks, stock) that is exactly a from
  descriptor becomes its to descriptor, count for count, except a form's own
  formDesc, which stops it (a form that is the item's own record is not a
  thing anybody holds). An inventory ("entries") that then holds two stacks
  that differ only in count is made one stack. Each changed file's original
  goes into the aside folder before it is written, so a form changed here is
  kept as it was, as World.ps1's tools keep what they throw away. Then every
  file is read again, and any from descriptor left anywhere in its text,
  inside a longer string too, stops it: nothing is written when that happens
  in --look, and the caller puts the originals back otherwise.

  It prints file names, where in the file, counts and descriptors, never a
  character's name. Lines:
    SWAP form|register <file> <where>: <n> x <from> -> <to>
    MERGED form|register <file> <where>: <to> is one stack of <n>
    LEFT form|register <file>: names <from> after the swap
    SWAPPED <forms> forms, <registers> registers, <items> items[ (look: nothing written)]
    STOP <why>
  Exit 75 if Main loses its save hold, 0 if the swap succeeds, 1 otherwise.
*/
const fs = require('node:fs');
const path = require('node:path');
const mainSaveHeld = require('./MainSaveHold');

const DESC = /^([0-9a-f]{1,8}):([^\s:=,\\/]+\.(?:esm|esp|esl))$/i;

function parseSwap(text) {
  const map = new Map();
  for (const pair of String(text || '').split(',').filter(Boolean)) {
    const [from, to, extra] = pair.split('=');
    if (extra !== undefined || !DESC.test(from || '') || !DESC.test(to || '')) {
      throw new Error('--swap takes <id>:<plugin>=<id>:<plugin>, comma between pairs; "' + pair + '" is not one');
    }
    const fp = DESC.exec(from)[2].toLowerCase(), tp = DESC.exec(to)[2].toLowerCase();
    if (fp === tp) throw new Error(from + ' and ' + to + ' are the same plugin\'s; a swap takes an item out of a plugin that goes');
    if (map.has(from.toLowerCase())) throw new Error(from + ' is named twice');
    map.set(from.toLowerCase(), to);
  }
  if (!map.size) throw new Error('--swap names nothing to swap');
  for (const to of map.values()) {
    if (map.has(to.toLowerCase())) throw new Error(to + ' is swapped to and from');
  }
  return map;
}

/*
  A number keeps the text it was written with: world.js writes a number with
  a point or an exponent to MongoDB as a double and any other as an integer
  (parseForm), so 3.0 read and written again as 3 would change what a form
  holds. Num carries that text; write() puts it back as it was.
*/
class Num {
  constructor(src) { this.src = src; }
  valueOf() { return Number(this.src); }
}
function parse(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''), function (key, value, context) {
    if (typeof value !== 'number') return value;
    if (!context || typeof context.source !== 'string') throw new Error('this node cannot read a number as it is written');
    return new Num(context.source);
  });
}
function write(value) {
  if (value instanceof Num) return value.src;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(write).join(',') + ']';
  return '{' + Object.keys(value).map(k => JSON.stringify(k) + ':' + write(value[k])).join(',') + '}';
}
const isCount = v => v instanceof Num && /^[0-9]+$/.test(v.src);

/*
  Swaps in place in a parsed JSON value. kind is 'form' or 'register'. Gives
  { swaps: [{ where, from, to, count }], merged: [{ where, to, count }],
    refused: [why] }.
*/
function swapValue(value, map, kind) {
  const out = { swaps: [], merged: [], refused: [] };
  const countAt = (holder) => (holder && typeof holder === 'object' && isCount(holder.count) ? Number(holder.count.src) : 1);
  (function walk(v, where, holder) {
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        if (typeof v[i] === 'string') {
          const to = map.get(v[i].toLowerCase());
          if (to) { out.swaps.push({ where: where + '[' + i + ']', from: v[i], to, count: 1 }); v[i] = to; }
        } else walk(v[i], where + '[' + i + ']', v[i]);
      }
      return;
    }
    if (!v || typeof v !== 'object' || v instanceof Num) return;
    for (const k of Object.keys(v)) {
      const at = where ? where + '.' + k : k;
      if (typeof v[k] === 'string') {
        const to = map.get(v[k].toLowerCase());
        if (!to) continue;
        if (kind === 'form' && !where && k === 'formDesc') { out.refused.push('its own record is ' + v[k]); continue; }
        out.swaps.push({ where: at, from: v[k], to, count: countAt(v) });
        v[k] = to;
      } else walk(v[k], at, v);
    }
    // An inventory: stacks that differ only in count become one, as the
    // engine keeps them. Only where this swap made a stack of a to item.
    if (Array.isArray(v.entries) && out.swaps.some(s => s.where.startsWith((where ? where + '.' : '') + 'entries['))) {
      const tos = new Set([...map.values()].map(x => x.toLowerCase()));
      const kept = [];
      const seen = new Map();
      for (const e of v.entries) {
        if (!e || typeof e !== 'object' || typeof e.baseId !== 'string' || !tos.has(e.baseId.toLowerCase()) || !isCount(e.count)) { kept.push(e); continue; }
        const key = Object.keys(e).filter(f => f !== 'count').sort().map(f => JSON.stringify(f) + ':' + write(e[f])).join(',');
        if (seen.has(key)) {
          const into = seen.get(key);
          into.count = new Num(String(Number(into.count.src) + Number(e.count.src)));
          out.merged.push({ where: (where ? where + '.' : '') + 'entries', to: e.baseId, count: Number(into.count.src) });
        } else { seen.set(key, e); kept.push(e); }
      }
      v.entries = kept;
    }
  })(value, '', null);
  return out;
}

function jsonFiles(dir, skipAside) {
  const files = [];
  if (!dir || !fs.existsSync(dir)) return files;
  (function walk(d) {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith('_discarded') || ent.name.startsWith('_before-swap')) continue;
      const full = path.join(d, ent.name);
      if (skipAside && path.resolve(full) === path.resolve(skipAside)) continue;
      if (ent.isDirectory()) { walk(full); continue; }
      if (ent.name.toLowerCase().endsWith('.json')) files.push(full);
    }
  })(dir);
  return files.sort();
}

function namesAny(text, map) {
  const low = text.toLowerCase();
  return [...map.keys()].filter(from => low.includes(from));
}

/*
  run({ forms, private, aside, map, look }, say) -> exit code. Pure but for
  the files it is pointed at.
*/
function run(opts, say) {
  const { map, look } = opts;
  let forms = 0, registers = 0, items = 0, stops = 0;
  const written = [];
  const places = [['form', opts.forms], ['register', opts.private]].filter(([, d]) => d);
  for (const [kind, dir] of places) {
    const base = dir;
    for (const file of jsonFiles(dir, opts.aside)) {
      const text = fs.readFileSync(file, 'utf8');
      if (!namesAny(text, map).length) continue;
      const rel = path.relative(base, file);
      let doc;
      try { doc = parse(text); }
      catch (e) { say('STOP ' + kind + ' ' + rel + ' names a swapped item but does not parse: ' + e.message); stops++; continue; }
      const r = swapValue(doc, map, kind);
      for (const why of r.refused) { say('STOP ' + kind + ' ' + rel + ': ' + why + ', which nobody holds'); stops++; }
      if (r.refused.length) continue;
      for (const s of r.swaps) { say('SWAP ' + kind + ' ' + rel + ' ' + s.where + ': ' + s.count + ' x ' + s.from + ' -> ' + s.to); items += s.count; }
      for (const m of r.merged) say('MERGED ' + kind + ' ' + rel + ' ' + m.where + ': ' + m.to + ' is one stack of ' + m.count);
      const after = write(doc);
      const left = namesAny(after, map);
      for (const from of left) { say('LEFT ' + kind + ' ' + rel + ': names ' + from + ' after the swap'); stops++; }
      if (left.length || !r.swaps.length) continue;
      if (kind === 'form') forms++; else registers++;
      if (!look) written.push({ file, rel, kind, text, after });
    }
  }
  if (stops) {
    say('STOP ' + stops + ' thing(s) above keep a swapped item, so nothing was written');
    return 1;
  }
  if (!look) {
    for (const w of written) {
      const keep = path.join(opts.aside, w.kind === 'form' ? 'forms' : 'private', w.rel);
      fs.mkdirSync(path.dirname(keep), { recursive: true });
      fs.writeFileSync(keep, w.text);
    }
    // A slow read or a stopped broker can use up the hold before the write.
    for (const w of written) {
      if (opts.main && !mainSaveHeld(opts.main)) return 75;
      fs.writeFileSync(w.file, w.after);
    }
    // Read back: what the server will load names none of them.
    for (const w of written) {
      const left = namesAny(fs.readFileSync(w.file, 'utf8'), map);
      if (left.length) { say('LEFT ' + w.kind + ' ' + w.rel + ': names ' + left.join(' ') + ' as written'); stops++; }
    }
    if (stops) { say('STOP what was written still names a swapped item; the originals are in ' + opts.aside); return 1; }
  }
  say('SWAPPED ' + forms + ' forms, ' + registers + ' registers, ' + items + ' items' + (look ? ' (look: nothing written)' : ''));
  return 0;
}

function args(argv) {
  const o = { look: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--look') { o.look = true; continue; }
    if (a === '--main') { o.main = { root: argv[++i], deployment: argv[++i] }; continue; }
    if (!['--forms', '--private', '--aside', '--swap'].includes(a) || i + 1 >= argv.length) throw new Error('usage: SwapForgottenForms.js --forms <dir> --private <dir> --aside <dir> --swap <from>=<to> [--look]');
    o[a.slice(2)] = argv[++i];
  }
  if ((!o.forms && !o.private) || !o.swap || (!o.look && !o.aside)) throw new Error('usage: SwapForgottenForms.js --forms <dir> --private <dir> --aside <dir> --swap <from>=<to> [--look]');
  for (const d of [o.forms, o.private]) if (d && !fs.existsSync(d)) throw new Error(d + ' is not there');
  o.map = parseSwap(o.swap);
  return o;
}

if (require.main === module) {
  try { process.exitCode = run(args(process.argv.slice(2)), s => console.log(s)); }
  catch (err) { console.log('STOP ' + err.message); process.exitCode = 1; }
}

module.exports = { parseSwap, swapValue, run, jsonFiles, parse, write, Num };
