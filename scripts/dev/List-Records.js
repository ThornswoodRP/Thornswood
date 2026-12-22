#!/usr/bin/env node
/*
  List-Records.js

  Read only. Prints the records of the load order whose editor id matches
  one of the patterns it is given, each as the game uses it (the last plugin
  in the load order to carry it), with what is in it. Writes nothing.

  WHY (#8415). Skyrim's plugins are on the box and on Patrick's own machine,
  and nowhere a cloud thread can read. A thread that needed one record (a
  scrap item's value and model, a vein's script properties, a recipe's
  inputs) had to ask for a Remote Control session on One, which Patrick
  does not want ("Dude why can't you do this in the cloud", 13 Dec 2026).
  The deploy gate already runs read-only listers on the box for any cloud
  thread (List-GameData, #5736), and none read an arbitrary record. This is
  that lister:

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister Records -Edids DwarvenScrap*,MineOreIron01'

  WHAT IT MATCHES. -Edids / --edids: up to ten editor id patterns, comma
  separated, * standing for any run of letters, matched whole and without
  case. At most --most records a pattern (50 by default) are printed, and the
  count of the rest is said.

  WHAT IT PRINTS for each record: its type, its id as the tables write it
  (object id in hex, then its plugin), its editor id, the plugin whose copy
  wins and every other plugin that carries it; then its name (FULL, or the
  string id when the plugin is localized), model (MODL), bounds (OBND), a
  MISC's or an item's value and weight (DATA), the scripts on it with every
  property and its value (VMAD; an object property names the record it
  points at), a recipe's inputs (CNTO), output (CNAM), bench (BNAM) and
  count (NAM1), its conditions (CTDA: the function, its parameters, the
  test and the value or global it is held against), an item's enchantment
  (EITM), an effect's archetype (MGEF DATA: 1 is a script, which our client
  never runs; and the perk it gives while it lasts, with its description,
  DNAM), a perk's entries (PRKE, DATA, PRKC, EPFT), keywords (KWDA), and
  the subrecords in order with their sizes. A record a field points at is named with its type and editor id.

  AN NPC AND A RACE (#9800). An NPC_ prints its race, its flags, level and
  the health, magicka and stamina its ACBS adds (ACBS), its skills and the
  health the Creation Kit worked out (DNAM), its factions (SNAM), spells
  (SPLO), perks (PRKR), outfit (DOFT) and what it carries (CNTO). Then its
  template chain: each record TPLT leads to, with what is taken from it
  (Traits, Stats and the rest), down to the NPC it ends at or the levelled
  list it draws from. What a tester meets at a spot, and whether anything
  about it is still drawn, is read here. A RACE prints its starting health,
  unarmed damage and reach, heights (DATA), its spells and every attack: the
  event, what its blow is multiplied by, and its flags (ATKD, ATKE).

  A ROOM (#8854). A pattern that matches an interior cell's editor id prints
  the cell and every reference placed in it, as the last plugin to carry
  each has it: its base (named), where it stands (x y z, then the rotation in
  radians), and where the record has them a door's teleport (XTEL: the door
  it leads to and the spot it puts you on, the six floats exactly as the
  plugin holds them), a lock (XLOC: its level and key), the location ref
  types (XLRT: Boss, BossContainer and the rest, which say a place's boss
  and end chest) and the enable parent (XESP). Then each door a teleport
  names that stands outside the rooms printed, wherever it is, the same way,
  so both halves of every way in are read. The dungeon tiers' answers of
  13 Dec 2026 (the end chest's lock from tier 2, the bosses each tier
  places, Morokei's chamber, Kilkreath Temple's doors) are measured with
  this, from a cloud session through the gate, not on One:

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister Records -Edids BleakFallsBarrow02,KilkreathRuins01'

  WHAT IT READS. The five masters in --data, then each plugin --plugins
  (plugins.txt, '*' before an active one) names, in that order. Not
  Thornswood-Last.esp, which the content build makes from the rest.

    node scripts/dev/List-Records.js --data <Data folder> [--plugins <plugins.txt>] --edids <patterns> [--most N]
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'];
const LAST_PLUGIN = 'thornswood-last.esp';
// The records a reference or a cell holds: never what a pattern asks for,
// and the bulk of every plugin, so they are not indexed.
const SKIP = new Set(['REFR', 'ACHR', 'PGRE', 'PHZD', 'NAVM', 'LAND', 'CELL', 'WRLD', 'INFO', 'DIAL', 'NAVI']);
const PATTERN = /^[A-Za-z0-9_*]{1,64}$/;
// ACBS's template flags: what an NPC takes from the record its TPLT names.
const TAKES = ['Traits', 'Stats', 'Factions', 'Spell List', 'AI Data', 'AI Packages', 'Model/Animation', 'Base Data',
  'Inventory', 'Script', 'Def Pack List', 'Attack Data', 'Keywords'];
const SKILLS = ['One-Handed', 'Two-Handed', 'Archery', 'Block', 'Smithing', 'Heavy Armor', 'Light Armor', 'Pickpocket',
  'Lockpicking', 'Sneak', 'Alchemy', 'Speech', 'Alteration', 'Conjuration', 'Destruction', 'Illusion', 'Restoration', 'Enchanting'];
const NPC_FLAGS = [[0x1, 'female'], [0x2, 'essential'], [0x10, 'auto-calc stats'], [0x20, 'unique'], [0x80, 'level follows the person'],
  [0x800, 'protected']];
const ATTACK_FLAGS = [[0x1, 'ignores weapon'], [0x2, 'bash'], [0x4, 'power'], [0x8, 'left'], [0x10, 'rotating']];
const bitNames = (v, table) => table.filter(([b]) => v & b).map(([, n]) => n).join(', ');
const takes = (v) => TAKES.filter((n, i) => v & (1 << i)).join(', ') || 'nothing';

function args(argv) {
  const out = { data: null, plugins: null, edids: [], most: 50 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data') { out.data = argv[++i]; }
    else if (argv[i] === '--plugins') { out.plugins = argv[++i]; }
    else if (argv[i] === '--edids') { out.edids = String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean); }
    else if (argv[i] === '--most') { out.most = Number(argv[++i]); }
    else { throw new Error('unknown argument ' + argv[i]); }
  }
  if (!out.data) { throw new Error('--data names no Data folder'); }
  if (!out.edids.length || out.edids.length > 10 || !out.edids.every(p => PATTERN.test(p))) {
    throw new Error('--edids takes one to ten editor id patterns, letters, digits, _ and * only');
  }
  if (!Number.isInteger(out.most) || out.most < 1 || out.most > 500) { throw new Error('--most is 1 to 500'); }
  return out;
}

function order(data, pluginsTxt) {
  const names = MASTERS.slice();
  if (pluginsTxt) {
    const lower = new Set(MASTERS.map(m => m.toLowerCase()));
    for (const line of fs.readFileSync(pluginsTxt, 'utf8').split(/\r?\n/)) {
      const n = line.trim().replace(/^\*/, '');
      if (n && !n.startsWith('#') && !lower.has(n.toLowerCase())) { names.push(n); lower.add(n.toLowerCase()); }
    }
  }
  return names.filter(n => n.toLowerCase() !== LAST_PLUGIN);
}

function* subs(data) {
  let i = 0, big = null;
  while (i + 6 <= data.length) {
    const t = data.toString('latin1', i, i + 4);
    let n = data.readUInt16LE(i + 4);
    i += 6;
    if (t === 'XXXX') { big = data.readUInt32LE(i); i += n; continue; }
    if (big !== null) { n = big; big = null; }
    yield [t, data.subarray(i, i + n)];
    i += n;
  }
}
function body(buf, off) {
  const size = buf.readUInt32LE(off + 4), flags = buf.readUInt32LE(off + 8);
  const raw = buf.subarray(off + 24, off + 24 + size);
  return (flags & 0x40000) ? zlib.inflateSync(raw.subarray(4)) : raw;
}
function zstr(b) { const z = b.indexOf(0); return b.toString('latin1', 0, z < 0 ? b.length : z); }

function readPlugins(data, names) {
  const canon = {};
  for (const n of names) { canon[n.toLowerCase()] = n; }
  const out = [], missing = [];
  for (const name of names) {
    const p = path.join(data, name);
    if (!fs.existsSync(p)) { missing.push(name); continue; }
    const buf = fs.readFileSync(p);
    const masters = [];
    const hsize = buf.readUInt32LE(4);
    const flags = buf.readUInt32LE(8);
    for (const [t, d] of subs(buf.subarray(24, 24 + hsize))) {
      if (t === 'MAST') { const m = zstr(d); masters.push(canon[m.toLowerCase()] || m); }
    }
    out.push({ name, buf, masters, start: 24 + hsize, localized: !!(flags & 0x80) });
  }
  return { plugins: out, missing };
}
function gid(pl, fid) {
  const idx = fid >>> 24;
  return (fid & 0xffffff).toString(16) + ':' + (idx < pl.masters.length ? pl.masters[idx] : pl.name);
}
function walk(pl, visit) {
  const buf = pl.buf;
  const stack = [[pl.start, buf.length]];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top[0] + 24 > top[1]) { stack.pop(); continue; }
    const off = top[0];
    const t = buf.toString('latin1', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (t === 'GRUP') {
      top[0] = off + size;
      const gtype = buf.readInt32LE(off + 12);
      const label = buf.toString('latin1', off + 8, off + 12);
      if (gtype === 0 && SKIP.has(label)) { continue; }
      stack.push([off + 24, off + size]);
    } else {
      top[0] = off + 24 + size;
      visit(t, off);
    }
  }
}

// The rooms and references: the CELL and WRLD groups only, each record with
// the cell its group says it is placed in (a cell's children, persistent,
// temporary and distant groups are labelled with the cell's id).
function walkPlaced(pl, visit, enter) {
  const buf = pl.buf;
  const stack = [[pl.start, buf.length, null]];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top[0] + 24 > top[1]) { stack.pop(); continue; }
    const off = top[0];
    const t = buf.toString('latin1', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (t === 'GRUP') {
      top[0] = off + size;
      const gtype = buf.readInt32LE(off + 12);
      const label = buf.toString('latin1', off + 8, off + 12);
      if (gtype === 0 && label !== 'CELL' && label !== 'WRLD') { continue; }
      let cell = top[2];
      if (gtype === 6 || gtype === 8 || gtype === 9 || gtype === 10) {
        cell = gid(pl, buf.readUInt32LE(off + 8)).toLowerCase();
        if (enter && !enter(cell)) { continue; }
      }
      stack.push([off + 24, off + size, cell]);
    } else {
      top[0] = off + 24 + size;
      visit(t, off, top[2]);
    }
  }
}

// What a placed reference says: base, place, door, lock, ref types, parent.
function placed(pl, off) {
  const out = { base: null, pos: null, tel: null, lock: null, types: [], parent: null, opposite: false };
  for (const [s, d] of subs(body(pl.buf, off))) {
    if (s === 'NAME' && d.length >= 4) { out.base = gid(pl, d.readUInt32LE(0)); }
    else if (s === 'DATA' && d.length >= 24) { out.pos = [0, 1, 2, 3, 4, 5].map(i => d.readFloatLE(i * 4)); }
    else if (s === 'XTEL' && d.length >= 28) { out.tel = { to: gid(pl, d.readUInt32LE(0)), spot: [0, 1, 2, 3, 4, 5].map(i => d.readFloatLE(4 + i * 4)) }; }
    else if (s === 'XLOC' && d.length >= 8) { const key = d.readUInt32LE(4); out.lock = { level: d[0], key: key ? gid(pl, key) : null }; }
    else if (s === 'XLRT') { for (let i = 0; i + 4 <= d.length; i += 4) { out.types.push(gid(pl, d.readUInt32LE(i))); } }
    else if (s === 'XESP' && d.length >= 8) { out.parent = gid(pl, d.readUInt32LE(0)); out.opposite = !!(d.readUInt32LE(4) & 1); }
  }
  return out;
}

function matcher(p) {
  return new RegExp('^' + p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
}

// A script's properties out of a VMAD: [script, [[name, type, value]]].
function vmad(d, pl) {
  let i = 0;
  const u8 = () => d.readUInt8(i++);
  const u16 = () => { const v = d.readUInt16LE(i); i += 2; return v; };
  const u32 = () => { const v = d.readUInt32LE(i); i += 4; return v; };
  const ws = () => { const n = u16(); const v = d.toString('latin1', i, i + n); i += n; return v; };
  const out = [];
  try {
    u16();
    const fmt = u16();
    const n = u16();
    for (let s = 0; s < n; s++) {
      const name = ws(); u8();
      const props = [];
      const np = u16();
      for (let p = 0; p < np; p++) {
        const pname = ws(); const type = u8(); u8();
        const one = () => {
          switch (type % 10) {
            case 1: { let id; if (fmt === 1) { id = u32(); u32(); } else { u32(); id = u32(); } return { form: id ? gid(pl, id) : null }; }
            case 2: return ws();
            case 3: { const v = d.readInt32LE(i); i += 4; return v; }
            case 4: { const v = d.readFloatLE(i); i += 4; return Number(v.toFixed(4)); }
            case 5: return !!u8();
            default: throw new Error('a property of type ' + type);
          }
        };
        let v;
        if (type >= 11) { const k = u32(); v = []; for (let j = 0; j < k; j++) { v.push(one()); } } else { v = one(); }
        props.push([pname, type, v]);
      }
      out.push([name, props]);
    }
  } catch (e) { out.push(['(the rest did not read: ' + e.message + ')', []]); }
  return out;
}

function main() {
  const a = args(process.argv.slice(2));
  const names = order(a.data, a.plugins);
  const { plugins, missing } = readPlugins(a.data, names);
  if (missing.length) { console.log('not in ' + a.data + ': ' + missing.join(', ')); }
  if (!plugins.length) { throw new Error('no plugin of the load order is in ' + a.data); }
  console.log('read ' + plugins.length + ' plugin(s), ' + plugins[0].name + ' to ' + plugins[plugins.length - 1].name);
  const pats = a.edids.map(p => ({ p, re: matcher(p) }));
  // Every record's editor id and type, so a field that points at one can be
  // named; and the copies of each record a pattern matches.
  const index = new Map();
  const hits = new Map();
  // The winning copy of each NPC, for the template chains.
  const npcs = new Map();
  for (const pl of plugins) {
    walk(pl, (t, off) => {
      const k = gid(pl, pl.buf.readUInt32LE(off + 12)).toLowerCase();
      let edid = '';
      for (const [s, d] of subs(body(pl.buf, off))) { if (s === 'EDID') { edid = zstr(d); break; } }
      const was = index.get(k);
      index.set(k, { t, edid: edid || (was && was.edid) || '' });
      if (t === 'NPC_') { npcs.set(k, { pl, off }); }
      const e = edid || (was && was.edid) || '';
      if (e && pats.some(x => x.re.test(e))) {
        const h = hits.get(k) || { carriers: [] };
        h.carriers.push(pl.name);
        h.win = { pl, off, t };
        hits.set(k, h);
      }
    });
  }
  // The rooms a pattern names, by the cell's editor id (interior cells only:
  // an exterior cell is a patch of a worldspace, not a place).
  const cells = new Map();
  for (const pl of plugins) {
    walkPlaced(pl, (t, off) => {
      if (t !== 'CELL') { return; }
      let edid = '', inside = false;
      for (const [s, d] of subs(body(pl.buf, off))) {
        if (s === 'EDID') { edid = zstr(d); } else if (s === 'DATA' && d.length >= 1) { inside = !!(d[0] & 1); }
      }
      const k = gid(pl, pl.buf.readUInt32LE(off + 12)).toLowerCase();
      const was = cells.get(k);
      edid = edid || (was && was.edid) || '';
      if (!was && !(inside && edid && pats.some(x => x.re.test(edid)))) { return; }
      cells.set(k, { id: gid(pl, pl.buf.readUInt32LE(off + 12)), edid, win: pl.name, carriers: ((was && was.carriers) || []).concat(pl.name) });
    }, () => false);
  }
  // Their references, the last plugin's copy of each; then the doors their
  // teleports lead to that stand anywhere else.
  const refs = new Map();
  const keep = (pl, off, cell) => {
    const id = gid(pl, pl.buf.readUInt32LE(off + 12));
    const k = id.toLowerCase();
    const r = placed(pl, off);
    const was = refs.get(k);
    // A plugin that deletes a reference may write it bare: it keeps the base
    // and place the one before gave it.
    if (was) { for (const f of ['base', 'pos']) { if (r[f] === null) { r[f] = was[f]; } } }
    refs.set(k, Object.assign(r, { id, t: pl.buf.toString('latin1', off, off + 4), cell, by: pl.name,
      flags: pl.buf.readUInt32LE(off + 8), carriers: ((was && was.carriers) || []).concat(pl.name) }));
  };
  if (cells.size) {
    for (const pl of plugins) {
      walkPlaced(pl, (t, off, cell) => { if ((t === 'REFR' || t === 'ACHR') && cells.has(cell)) { keep(pl, off, cell); } }, (c) => cells.has(c));
    }
    const away = new Set([...refs.values()].filter(r => r.tel).map(r => r.tel.to.toLowerCase()).filter(k => !refs.has(k)));
    if (away.size) {
      for (const pl of plugins) {
        walkPlaced(pl, (t, off, cell) => {
          if (t === 'REFR' && away.has(gid(pl, pl.buf.readUInt32LE(off + 12)).toLowerCase())) { keep(pl, off, cell); }
        });
      }
    }
  }
  // The condition functions a recipe or an enchantment's effect most often
  // asks, by the number a CTDA holds (UESP's Condition Functions list).
  const CONDITION_NAMES = { 14: 'GetActorValue', 47: 'GetItemCount', 56: 'GetQuestRunning', 58: 'GetStage',
    59: 'GetStageDone', 69: 'GetIsRace', 72: 'GetIsID', 74: 'GetGlobalValue', 182: 'GetEquipped',
    277: 'GetBaseActorValue', 448: 'HasPerk', 65: 'GetLockLevel', 5: 'GetLocked', 214: 'HasMagicEffect' };
  const named = (g) => {
    if (!g) { return 'none'; }
    const r = index.get(g.toLowerCase());
    return g + (r ? ' ' + r.t + ' ' + (r.edid || '(no editor id)') : ' (not in the load order)');
  };
  // An NPC's template and what it takes from it, then the template's own, and
  // on, until a record that has none or a levelled list, which the game (and
  // the server, by its own draw) picks one of.
  const chain = (k) => {
    const out = [];
    const seen = new Set();
    while (npcs.has(k) && !seen.has(k)) {
      seen.add(k);
      const { pl, off } = npcs.get(k);
      let from = null, bits = 0;
      for (const [s, d] of subs(body(pl.buf, off))) {
        if (s === 'TPLT' && d.length >= 4 && d.readUInt32LE(0)) { from = gid(pl, d.readUInt32LE(0)); }
        else if (s === 'ACBS' && d.length >= 20) { bits = d.readUInt16LE(18); }
      }
      if (!from) { break; }
      k = from.toLowerCase();
      const list = index.has(k) && index.get(k).t === 'LVLN';
      out.push(named(from) + ' (takes ' + takes(bits) + ')' + (list ? ', a levelled list: drawn' : ''));
    }
    return out;
  };
  for (const { p, re } of pats) {
    const mine = [...hits.entries()].filter(([k]) => re.test(index.get(k).edid)).sort((x, y) => x[0] < y[0] ? -1 : 1);
    console.log('');
    console.log('== ' + p + ': ' + mine.length + ' record(s)' + (mine.length > a.most ? ', the first ' + a.most + ' printed' : ''));
    for (const [k, h] of mine.slice(0, a.most)) {
      const { pl, off, t } = h.win;
      const flags = pl.buf.readUInt32LE(off + 8);
      const fields = [...subs(body(pl.buf, off))];
      const id = gid(pl, pl.buf.readUInt32LE(off + 12));
      console.log(t + ' ' + id + ' ' + index.get(k).edid + '  won by ' + pl.name +
        (h.carriers.length > 1 ? ' (also in ' + h.carriers.filter(n => n !== pl.name).join(', ') + ')' : '') +
        '  flags 0x' + flags.toString(16));
      const kw = [];
      let attack = null;
      for (const [s, d] of fields) {
        if (s === 'FULL') { console.log('  FULL ' + (pl.localized && d.length === 4 ? 'string ' + d.readUInt32LE(0) : zstr(d))); }
        else if (s === 'MODL') { console.log('  MODL ' + zstr(d)); }
        else if (s === 'OBND' && d.length >= 12) { console.log('  OBND ' + [0, 1, 2, 3, 4, 5].map(i => d.readInt16LE(i * 2)).join(' ')); }
        else if (s === 'DATA' && ['MISC', 'INGR', 'SLGM', 'KEYM', 'ALCH'].includes(t) && d.length >= 8 && t !== 'ALCH') {
          console.log('  DATA value ' + d.readInt32LE(0) + ', weight ' + Number(d.readFloatLE(4).toFixed(3)));
        }
        else if (s === 'DATA' && ['WEAP', 'ARMO', 'AMMO', 'BOOK'].includes(t)) { console.log('  DATA ' + d.toString('hex')); }
        // A projectile's kind, which decides what the game makes of it: only
        // an Arrow sticks where it lands (#9772, for #8569). Its flags are
        // printed as the plugin holds them.
        else if (s === 'DATA' && t === 'PROJ' && d.length >= 16) {
          const kind = d.readUInt16LE(2);
          const KINDS = { 0x1: 'Missile', 0x2: 'Lobber', 0x4: 'Beam', 0x8: 'Flame', 0x10: 'Cone', 0x20: 'Barrier', 0x40: 'Arrow' };
          const num = (o) => Number(d.readFloatLE(o).toFixed(4));
          console.log('  DATA type ' + (KINDS[kind] || 'unknown') + ' (0x' + kind.toString(16) + '), flags 0x' +
            d.readUInt16LE(0).toString(16) + ', gravity ' + num(4) + ', speed ' + num(8) + ', range ' + num(12));
        }
        else if (s === 'VMAD') {
          for (const [name, props] of vmad(d, pl)) {
            console.log('  script ' + name);
            for (const [pn, ty, v] of props) {
              const show = (x) => (x && typeof x === 'object' && 'form' in x) ? named(x.form) : JSON.stringify(x);
              console.log('    ' + pn + ' (type ' + ty + ') = ' + (Array.isArray(v) ? '[' + v.map(show).join('; ') + ']' : show(v)));
            }
          }
          console.log('  VMAD hex ' + d.toString('hex'));
        }
        else if (s === 'CNTO' && d.length >= 8) { console.log('  CNTO ' + d.readInt32LE(4) + ' x ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if ((s === 'CNAM' || s === 'BNAM') && t === 'COBJ' && d.length >= 4) { console.log('  ' + s + ' ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'NAM1' && t === 'COBJ' && d.length >= 2) { console.log('  NAM1 makes ' + d.readUInt16LE(0)); }
        // A condition (#9215): whether a recipe shows at its bench, or an
        // effect works, can hang on one of a mod's globals that only its
        // scripts set, and those scripts do not run on our client. The
        // function by its number (and its name, for the ones a recipe or an
        // effect asks), the test, the value or the global it is held against,
        // and the first two parameters, a record named when one is there.
        else if (s === 'CTDA' && d.length >= 24) {
          const op = ['==', '!=', '>', '>=', '<', '<='][d[0] >> 5] || ('op ' + (d[0] >> 5));
          const fl = d[0] & 0x1f;
          const fn = d.readUInt16LE(8);
          const param = (v) => {
            const g = v ? gid(pl, v) : null;
            return (g && index.has(g.toLowerCase())) ? named(g) : String(v);
          };
          const against = (fl & 0x04) ? 'the global ' + named(gid(pl, d.readUInt32LE(4))) : String(Number(d.readFloatLE(4).toFixed(3)));
          console.log('  CTDA ' + (CONDITION_NAMES[fn] || 'function') + ' (' + fn + ') ' + param(d.readUInt32LE(12)) +
            ', ' + param(d.readUInt32LE(16)) + ' ' + op + ' ' + against + ((fl & 0x01) ? ', OR the next' : '') +
            ', run on ' + d.readUInt32LE(20));
        }
        // What an item is enchanted with, and an effect's kind: archetype 0
        // changes a value by itself, 1 is a script, which does not run here.
        else if (s === 'EITM' && d.length >= 4) { console.log('  EITM ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'DATA' && t === 'MGEF' && d.length >= 72) {
          console.log('  DATA archetype ' + d.readUInt32LE(64) + (d.readUInt32LE(64) === 1 ? ' (a script)' : d.readUInt32LE(64) === 0 ? ' (a value modifier)' : '') +
            ', actor value ' + d.readInt32LE(68) + ', base cost ' + Number(d.readFloatLE(4).toFixed(3)) +
            (d.length >= 140 ? ', perk ' + named(gid(pl, d.readUInt32LE(136))) : ''));
        }
        // An effect's description, and a perk's entries: its kind, the entry
        // point and function, each tab, and what its data is (#9672: Odin's
        // Ondusi spells open a lock through the perk their effect gives, and
        // which locks is in the conditions of that perk's Activate entry).
        else if (s === 'DNAM' && t === 'MGEF') {
          console.log('  DNAM ' + (pl.localized && d.length === 4 ? 'string ' + d.readUInt32LE(0) : zstr(d)));
        }
        else if (s === 'PRKE' && d.length >= 3) { console.log('  PRKE type ' + d[0] + ', rank ' + d[1] + ', priority ' + d[2]); }
        else if (s === 'DATA' && t === 'PERK' && d.length === 3) { console.log('  DATA entry point ' + d[0] + ', function ' + d[1] + ', conditions ' + d[2]); }
        else if (s === 'PRKC' && d.length >= 1) { console.log('  PRKC tab ' + d.readInt8(0)); }
        else if (s === 'EPFT' && d.length >= 1) { console.log('  EPFT ' + d[0]); }
        // A piece of furniture's marker fields as the plugin holds them (#4672:
        // the writing desk takes a writing chair's markers, which side each
        // one is entered from and what kind it is): its flags, which markers
        // are on, its workbench, the keyword it asks of a user, its marker
        // entries, and the rest of the small fields, in hex.
        else if (t === 'FURN' && ['PNAM', 'FNAM', 'KNAM', 'MNAM', 'WBDT', 'ENAM', 'NAM0', 'FNPR', 'NAM1'].includes(s)) {
          console.log('  ' + s + ' ' + d.toString('hex'));
        }
        // An NPC (#9800): what it is, and what it takes from where.
        else if (s === 'ACBS' && t === 'NPC_' && d.length >= 24) {
          const f = d.readUInt32LE(0);
          console.log('  ACBS flags 0x' + f.toString(16) + ' (' + (bitNames(f, NPC_FLAGS) || 'none named') + '), level ' +
            ((f & 0x80) ? 'x ' + d.readUInt16LE(8) / 1000 : d.readUInt16LE(8)) + ' (' + d.readUInt16LE(10) + ' to ' + d.readUInt16LE(12) +
            '), adds health ' + d.readInt16LE(20) + ', magicka ' + d.readInt16LE(4) + ', stamina ' + d.readInt16LE(6) +
            ', speed ' + d.readUInt16LE(14) + ', template flags 0x' + d.readUInt16LE(18).toString(16));
        }
        else if (s === 'RNAM' && t === 'NPC_' && d.length >= 4) { console.log('  RNAM ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'SNAM' && t === 'NPC_' && d.length >= 5) { console.log('  SNAM rank ' + d.readInt8(4) + ' in ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'SPLO' && d.length >= 4) { console.log('  SPLO ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'PRKR' && d.length >= 5) { console.log('  PRKR rank ' + d[4] + ' of ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'DOFT' && d.length >= 4) { console.log('  DOFT ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'DNAM' && t === 'NPC_' && d.length >= 42) {
          console.log('  DNAM ' + SKILLS.map((n, i) => n + ' ' + d[i] + (d[18 + i] ? '+' + d[18 + i] : '')).join(', ') +
            '; health ' + d.readUInt16LE(36) + ', magicka ' + d.readUInt16LE(38) + ', stamina ' + d.readUInt16LE(40));
        }
        // A race: what its people start with, and each attack.
        else if (s === 'DATA' && t === 'RACE' && d.length >= 104) {
          const num = (o) => Number(d.readFloatLE(o).toFixed(4));
          console.log('  DATA starts with health ' + num(36) + ', magicka ' + num(40) + ', stamina ' + num(44) + '; unarmed damage ' + num(96) +
            ', reach ' + num(100) + '; height ' + num(16) + ' male, ' + num(20) + ' female; flags 0x' + d.readUInt32LE(32).toString(16));
        }
        else if (s === 'ATKR' && d.length >= 4) { console.log('  ATKR attacks as ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'ATKD' && d.length >= 16) { attack = d; }
        else if (s === 'ATKE' && attack) {
          const sp = attack.readUInt32LE(8);
          console.log('  ATKD ' + zstr(d) + ': blow x ' + Number(attack.readFloatLE(0).toFixed(3)) + ', chance ' + Number(attack.readFloatLE(4).toFixed(3)) +
            (attack.readUInt32LE(12) ? ' (' + (bitNames(attack.readUInt32LE(12), ATTACK_FLAGS) || '0x' + attack.readUInt32LE(12).toString(16)) + ')' : '') +
            (sp ? ', casts ' + named(gid(pl, sp)) : ''));
          attack = null;
        }
        else if (s === 'KWDA') { for (let i = 0; i + 4 <= d.length; i += 4) { kw.push(named(gid(pl, d.readUInt32LE(i)))); } }
        // A form list's entries, in order (#9215: a mod that keeps its
        // tables in lists, one list per animal, is read by these).
        else if (s === 'LNAM' && t === 'FLST' && d.length >= 4) { console.log('  LNAM ' + named(gid(pl, d.readUInt32LE(0)))); }
        // A levelled list's entries: level, what, how many.
        else if (s === 'LVLO' && d.length >= 12) {
          console.log('  LVLO level ' + d.readUInt16LE(0) + ', ' + d.readUInt16LE(8) + ' x ' + named(gid(pl, d.readUInt32LE(4))));
        }
        // An effect, then its magnitude, area and duration.
        else if (s === 'EFID' && d.length >= 4) { console.log('  EFID ' + named(gid(pl, d.readUInt32LE(0)))); }
        else if (s === 'EFIT' && d.length >= 12) {
          console.log('  EFIT magnitude ' + Number(d.readFloatLE(0).toFixed(3)) + ', area ' + d.readUInt32LE(4) + ', duration ' + d.readUInt32LE(8));
        }
        // A quest's flags: whether it starts with the game, which is what
        // decides whether its scripts run on a client at all.
        else if (s === 'DNAM' && t === 'QUST' && d.length >= 2) {
          const q = d.readUInt16LE(0);
          console.log('  DNAM flags 0x' + q.toString(16) + ((q & 1) ? ', starts with the game' : ', does not start with the game'));
        }
        // A message box's text and its buttons, in order.
        else if ((s === 'DESC' || s === 'ITXT') && t === 'MESG') {
          console.log('  ' + s + ' ' + (pl.localized && d.length === 4 ? 'string ' + d.readUInt32LE(0) : zstr(d)));
        }
        // A global's value.
        else if (s === 'FLTV' && t === 'GLOB' && d.length >= 4) { console.log('  FLTV ' + Number(d.readFloatLE(0).toFixed(4))); }
      }
      if (kw.length) { console.log('  KWDA ' + kw.join('; ')); }
      if (t === 'NPC_') {
        const from = chain(k);
        console.log('  template chain: ' + (from.length ? from.join('; then ') : 'none, it is its own'));
      }
      console.log('  subrecords ' + fields.map(([s, d]) => s + ':' + d.length).join(' '));
    }
    const rooms = [...cells.entries()].filter(([, c]) => re.test(c.edid)).sort((x, y) => x[0] < y[0] ? -1 : 1);
    if (rooms.length) { console.log('== ' + p + ': ' + rooms.length + ' room(s)' + (rooms.length > a.most ? ', the first ' + a.most + ' printed' : '')); }
    for (const [k, c] of rooms.slice(0, a.most)) {
      const mine = [...refs.values()].filter(r => r.cell === k).sort((x, y) => x.id < y.id ? -1 : 1);
      console.log('CELL ' + c.id + ' ' + c.edid + '  won by ' + c.win + '  ' + mine.length + ' reference(s)');
      for (const r of mine) { console.log(refLine(r, named)); }
      for (const r of mine.filter(x => x.tel && refs.has(x.tel.to.toLowerCase()) && refs.get(x.tel.to.toLowerCase()).cell !== k)) {
        const o = refs.get(r.tel.to.toLowerCase());
        const there = o.cell && cells.has(o.cell) ? cells.get(o.cell).id + ' ' + cells.get(o.cell).edid : (o.cell || 'no cell');
        console.log('  the other side of ' + r.id + ', in ' + there + ':');
        console.log('  ' + refLine(o, named));
      }
    }
  }
}

// One reference as a line: the floats as the plugin holds them, unrounded
// (a float32 printed as a double reads back to the same bits).
function refLine(r, named) {
  const bits = [r.t + ' ' + r.id + ' ' + named(r.base) + '  by ' + r.by];
  if (r.flags & 0x20) { bits.push('deleted'); }
  if (r.flags & 0x800) { bits.push('starts disabled'); }
  if (r.pos) { bits.push('at ' + r.pos.slice(0, 3).join(' ') + ' rot ' + r.pos.slice(3).join(' ')); }
  if (r.tel) { bits.push('teleport to ' + named(r.tel.to) + ' at ' + r.tel.spot.slice(0, 3).join(' ') + ' rot ' + r.tel.spot.slice(3).join(' ')); }
  if (r.lock) { bits.push('lock level ' + r.lock.level + ' key ' + (r.lock.key ? named(r.lock.key) : 'none')); }
  if (r.types.length) { bits.push('ref types ' + r.types.map(named).join('; ')); }
  if (r.parent) { bits.push('enable parent ' + named(r.parent) + (r.opposite ? ' (opposite)' : '')); }
  return '  ' + bits.join('  ');
}

if (require.main === module) {
  try { main(); } catch (e) { console.log('STOP. ' + e.message + '. Nothing was read.'); process.exitCode = 1; }
}
module.exports = { matcher, order, vmad, placed };
