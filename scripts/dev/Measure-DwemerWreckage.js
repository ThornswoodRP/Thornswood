#!/usr/bin/env node
/*
  Measure-DwemerWreckage.js

  Where the Dwemer wreckage a Miner breaks scrap off goes (#8415), measured
  out of the load order's own plugins, and written into
  game/data/dwemer-wreckage.json, which scripts/mods/Build-LastPlugin.py
  places it from.

  WHY

  Every Dwarven Metal Ingot is smelted from Dwemer scrap, and nothing handed
  the scrap out. Patrick, 7 Dec 2026, on his page (q-8415-dwemer-scrap, "A
  and B"): a Miner breaks it off wreckage in the Dwemer ruins, as seams at
  expert, and a Warrior is handed it for a Dwemer machine they destroy.

  HOW A PLACE IS FOUND

  Bethesda left Dwemer scrap lying on the floors of its ruins, and the
  content build switches every floor item off (Build-LastPlugin.py, step 4,
  #3077). Where a piece of scrap lay is a place on the floor of a Dwemer
  room a person can stand at, so the wreckage goes where the scrap lay.

  1. The scrap is every item a smelter recipe turns into a Dwarven Metal
     Ingot (db8a2:Skyrim.esm): the CNTO of each winning COBJ whose CNAM is
     the ingot.
  2. The Dwemer kit is every winning STAT whose model is under
     dungeons\dwemer\. A cell is a Dwemer ruin when it is an interior with
     at least KIT_MIN kit pieces, KIT_SHARE of its statics or more, a chain
     of doors leads to it from a world's open ground, and its location
     (XLCN), or a location that location stands in (PNAM), carries the
     keyword RUIN_SET, LocSetDwarvenRuin. Markarth is built of the same kit:
     measured 14 Dec 2026 over the main server's plugins, Understone Keep and
     the wizard's quarters under it had 1,294 to 1,414 kit pieces and 6 to 50
     pieces of scrap lying, and 10 wreckage went there, in a palace and its
     rooms, which are not ruins. Their locations are a castle's and a
     dwelling's; every Dwemer ruin read (Alftand, Irkngthand, Mzinchaleft,
     Mzulft, Nchuand-Zel, Raldbthar, Bthalft) carries LocSetDwarvenRuin.
  3. Each placed reference of a scrap item in such a cell (the winning copy,
     not deleted, not starting disabled) is a place. A place is kept
     THING_GAP from every door, container, furniture, activator and seam of
     its cell, and each cell takes at most PER_CELL of them, the one
     farthest from the rest first, each WRECK_GAP from the others.

  WHAT THE TABLE HOLDS

  One row per wreckage seam: its own object id in Thornswood-Last.esp
  (0xE00 to 0xEFF, then 0x200000 up; Build-LastPlugin.py says whose the
  others are), its cell, the
  scrap reference whose place it takes (from, fromBase, fromAt, where it
  lay when measured), and its own place and heading: the scrap's place, and
  its turn about the vertical alone, so the wreckage stands on the floor. A
  row already in the table whose scrap still lies where it lay keeps its id,
  so a seam's saved deposit stays its own.

  WHAT IT READS

  The five masters, then each plugin --plugins (plugins.txt) names, as the
  server runs them, or the catalogue's load order (--order) held to its
  sha256, as scripts/dev/Measure-NewSeams.js reads it, whose reader this
  uses. Not Thornswood-Last.esp, which is built from this table.
  game/data/last-plugin-policy.json notCopiedFrom: a cell such a plugin wins
  is not copied, so nothing is placed in it. game/data/dwemer-wreckage.json
  when it is there, for the ids.

  USAGE

    node scripts/dev/Measure-DwemerWreckage.js --data <Data> --plugins <plugins.txt> --pack
    node scripts/dev/Measure-DwemerWreckage.js --data <Data> --out game/data/dwemer-wreckage.json

  From any cloud thread, on the box, through the deploy gate:

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister DwemerWreckage'

  --pack prints the table gzipped and in base64 between two marker lines,
  which is how it comes back from the box. A run with no --out and no
  --pack writes nothing.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const seams = require('./Measure-NewSeams.js');

const KIT = /^(meshes\\)?dungeons\\dwemer\\/i;
const KIT_MIN = 20;
const KIT_SHARE = 0.4;
const PER_CELL = 4;
const WRECK_GAP = 800;
const THING_GAP = 150;
const INGOT = 'db8a2:skyrim.esm';
const FIRST_ID = 0xE00;
const LAST_ID = 0xEFF;
const MORE_FIRST_ID = 0x200000;   // once those have all been used (#10186)
const MORE_LAST_ID = 0x2FFFFF;
const RUIN_SET = 'locsetdwarvenruin';
const ROOT = path.resolve(__dirname, '..', '..');
const TABLE = path.join(ROOT, 'game', 'data', 'dwemer-wreckage.json');
const THINGS = ['DOOR', 'CONT', 'FURN', 'ACTI', 'MSTT', 'FLOR', 'TACT'];

function args(argv) {
  const out = { data: null, out: null, pack: false, order: null, plugins: null, table: TABLE };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data') { out.data = argv[++i]; }
    else if (argv[i] === '--out') { out.out = argv[++i]; }
    else if (argv[i] === '--pack') { out.pack = true; }
    else if (argv[i] === '--order') { out.order = argv[++i]; }
    else if (argv[i] === '--plugins') { out.plugins = argv[++i]; }
    else if (argv[i] === '--table') { out.table = argv[++i]; }
    else { throw new Error('unknown argument ' + argv[i]); }
  }
  return out;
}

function inputs(a) {
  const read = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
  let lo = a.plugins ? seams.serverOrder(a.plugins)
    : a.order ? JSON.parse(fs.readFileSync(a.order, 'utf8')) : read('game', 'data', 'npc-population.json');
  if (!Array.isArray(lo)) { lo = lo.loadOrder; }
  return {
    loadOrder: lo,
    notCopiedFrom: (read('game', 'data', 'last-plugin-policy.json').notCopiedFrom || []).map(r => r.plugin),
    table: fs.existsSync(a.table) ? JSON.parse(fs.readFileSync(a.table, 'utf8')) : null,
  };
}

function measure(plugins, input) {
  const { subs, body, zstr, gid, walk, vmadObject, dist } = seams;
  const low = (g) => g.toLowerCase();

  // 1. The bases: the kit, the scrap (out of the ingot's recipes), the things
  // a place keeps clear of, and the veins.
  const bases = {};
  const recipes = {};
  const TOPS = ['STAT', 'COBJ', 'MISC', 'MSTT', 'LCTN', 'KYWD'].concat(THINGS);
  const locations = {}, keywords = {};
  for (const pl of plugins) {
    walk(pl, pl.start, pl.buf.length, {}, {
      group: (c, g) => g === 0 ? TOPS.includes(c.top) : true,
      record: (t, off) => {
        if (!TOPS.includes(t)) { return; }
        const k = low(gid(pl, pl.buf.readUInt32LE(off + 12)));
        if (t === 'KYWD') {
          for (const [s, d] of subs(body(pl.buf, off))) { if (s === 'EDID') { keywords[k] = low(zstr(d)); } }
          return;
        }
        if (t === 'LCTN') {
          const l = { kw: [], parent: null };
          for (const [s, d] of subs(body(pl.buf, off))) {
            if (s === 'KWDA') { for (let i = 0; i + 4 <= d.length; i += 4) { l.kw.push(low(gid(pl, d.readUInt32LE(i)))); } }
            else if (s === 'PNAM' && d.length >= 4) { l.parent = low(gid(pl, d.readUInt32LE(0))); }
          }
          locations[k] = l;
          return;
        }
        if (t === 'COBJ') {
          const r = { out: null, ins: [] };
          for (const [s, d] of subs(body(pl.buf, off))) {
            if (s === 'CNAM' && d.length >= 4) { r.out = low(gid(pl, d.readUInt32LE(0))); }
            else if (s === 'CNTO' && d.length >= 8) { r.ins.push(low(gid(pl, d.readUInt32LE(0)))); }
          }
          recipes[k] = r;
          return;
        }
        const b = { type: t, edid: '', modl: '', vein: false };
        for (const [s, d] of subs(body(pl.buf, off))) {
          if (s === 'EDID') { b.edid = zstr(d); }
          else if (s === 'MODL') { b.modl = zstr(d); }
          else if (s === 'VMAD' && d.indexOf('MineOreScript', 0, 'latin1') >= 0) {
            b.vein = vmadObject(d, 'MineOreScript', 'Ore') !== null;
          }
        }
        bases[k] = b;
      }
    });
  }
  const scrap = new Set();
  for (const r of Object.values(recipes)) {
    if (r.out === INGOT) { for (const i of r.ins) { if (bases[i] && bases[i].type === 'MISC') { scrap.add(i); } } }
  }
  if (!scrap.size) { throw new Error('no recipe of the load order turns anything into a Dwarven Metal Ingot'); }
  const isKit = (b) => bases[b] && bases[b].type === 'STAT' && KIT.test(bases[b].modl);

  // 2. The cells and their placed references, winning copies.
  const cells = {}, refs = {};
  for (const pl of plugins) {
    walk(pl, pl.start, pl.buf.length, {}, {
      group: (c, g) => g === 0 ? (c.top === 'CELL' || c.top === 'WRLD') : true,
      record: (t, off, c) => {
        if (t === 'CELL') {
          const k = low(gid(pl, pl.buf.readUInt32LE(off + 12)));
          const cell = cells[k] || (cells[k] = { edid: '', world: null, winner: null, desc: gid(pl, pl.buf.readUInt32LE(off + 12)) });
          cell.world = c.world || null;
          cell.winner = pl.name;
          cell.location = null;
          for (const [s, d] of subs(body(pl.buf, off))) {
            if (s === 'EDID') { cell.edid = zstr(d); }
            else if (s === 'XLCN' && d.length >= 4) { cell.location = low(gid(pl, d.readUInt32LE(0))); }
          }
          return;
        }
        if (t !== 'REFR' || !c.cell) { return; }
        const flags = pl.buf.readUInt32LE(off + 8);
        const desc = gid(pl, pl.buf.readUInt32LE(off + 12));
        const me = low(desc);
        let base = null, d6 = null, tel = null;
        for (const [s, d] of subs(body(pl.buf, off))) {
          if (s === 'NAME') { base = low(gid(pl, d.readUInt32LE(0))); }
          else if (s === 'DATA' && d.length >= 24) { d6 = [0, 1, 2, 3, 4, 5].map(i => d.readFloatLE(i * 4)); }
          else if (s === 'XTEL' && d.length >= 4) { tel = low(gid(pl, d.readUInt32LE(0))); }
        }
        if (!base || !d6 || !bases[base] || (c.world && bases[base].type !== 'DOOR')) { delete refs[me]; return; }
        refs[me] = { k: me, desc, cell: low(c.cell), base, pos: d6.slice(0, 3), rot: d6.slice(3), tel,
                     gone: !!(flags & 0x20), off: !!(flags & 0x800) };
      }
    });
  }
  const edges = {};
  for (const r of Object.values(refs)) {
    if (r.gone || r.off || !r.tel || !refs[r.tel]) { continue; }
    (edges[r.cell] = edges[r.cell] || new Set()).add(refs[r.tel].cell);
  }
  const reach = new Set(Object.keys(cells).filter(k => cells[k].world));
  const queue = [...reach];
  while (queue.length) {
    const k = queue.pop();
    for (const n of edges[k] || []) { if (!reach.has(n)) { reach.add(n); queue.push(n); } }
  }
  const byCell = {};
  for (const r of Object.values(refs)) {
    if (r.gone || (cells[r.cell] && cells[r.cell].world)) { continue; }
    const c = byCell[r.cell] || (byCell[r.cell] = { kit: 0, stats: 0, scrap: [], things: [] });
    const b = bases[r.base];
    if (b.type === 'STAT') { c.stats++; if (isKit(r.base)) { c.kit++; } }
    else if (scrap.has(r.base)) { if (!r.off) { c.scrap.push(r); } }
    else if (THINGS.includes(b.type) || b.vein) { c.things.push(r); }
  }
  const blocked = new Set((input.notCopiedFrom || []).map(n => n.toLowerCase()));
  // A location is a Dwemer ruin's when it, or one it stands in, carries
  // RUIN_SET. A loop of parents ends where it starts again.
  const ruinPlace = (loc) => {
    const seen = new Set();
    for (let l = loc; l && locations[l] && !seen.has(l); l = locations[l].parent) {
      seen.add(l);
      if (locations[l].kw.some(kw => keywords[kw] === RUIN_SET)) { return true; }
    }
    return false;
  };
  let notRuin = 0;
  const ruins = Object.keys(byCell).filter(k => {
    const c = byCell[k];
    const kit = c.kit >= KIT_MIN && c.kit >= KIT_SHARE * c.stats && reach.has(k) && cells[k] &&
      !blocked.has(String(cells[k].winner).toLowerCase());
    if (kit && !ruinPlace(cells[k].location)) { notRuin++; return false; }
    return kit;
  }).sort();

  // 3. The places.
  const round = (v, n) => Number(v.toFixed(n));
  const rows = [], perCell = [];
  for (const ck of ruins) {
    const c = byCell[ck];
    const cands = c.scrap.filter(r => !c.things.some(x => dist(x.pos, r.pos) < THING_GAP))
      .sort((x, y) => x.k < y.k ? -1 : 1);
    const taken = [];
    for (let n = 0; n < PER_CELL; n++) {
      let best = null, bestGap = -1;
      for (const x of cands) {
        if (x.done) { continue; }
        const gap = taken.length ? Math.min(...taken.map(q => dist(q, x.pos))) : Infinity;
        if (gap < WRECK_GAP) { continue; }
        if (gap > bestGap) { best = x; bestGap = gap; }
      }
      if (!best) { break; }
      best.done = true;
      taken.push(best.pos);
      rows.push({ cell: cells[ck].desc, from: best.desc, fromBase: best.base, fromAt: best.pos.map(v => round(v, 2)),
                  pos: best.pos.map(v => round(v, 2)), rot: [0, 0, round(best.rot[2], 6)] });
    }
    perCell.push({ edid: cells[ck].edid, cell: cells[ck].desc, kit: c.kit, scrap: c.scrap.length,
                   clear: cands.length, placed: taken.length });
  }

  // Ids: a row measured before keeps its own while its scrap lies where it
  // lay; every other row takes the next id never used.
  const old = new Map(((input.table && input.table.wreckage) || []).map(r => [low(r.cell) + '|' + low(r.from), r]));
  const used = new Set([...((input.table && input.table.wreckage) || []).map(r => r.id),
                        ...((input.table && input.table.retired) || [])]);
  let kept = 0;
  for (const r of rows) {
    const was = old.get(low(r.cell) + '|' + low(r.from));
    if (was && JSON.stringify(was.fromAt) === JSON.stringify(r.fromAt)) { r.id = was.id; kept++; }
  }
  let next = FIRST_ID;
  for (const r of rows) {
    if (r.id !== undefined) { continue; }
    while (used.has(next)) { next = next === LAST_ID ? MORE_FIRST_ID : next + 1; }
    used.add(next);
    r.id = next;
  }
  if (rows.some(r => r.id > MORE_LAST_ID)) {
    throw new Error('more wreckage than its ids hold (up to ' + MORE_LAST_ID + ')');
  }
  const retired = [...used].filter(id => !rows.some(r => r.id === id)).sort((x, y) => x - y);
  rows.sort((x, y) => x.id - y.id);
  const table = {
    issue: 8415,
    builtBy: 'scripts/dev/Measure-DwemerWreckage.js',
    rules: { kitMin: KIT_MIN, kitShare: KIT_SHARE, ruinSet: 'LocSetDwarvenRuin', perCell: PER_CELL, wreckGap: WRECK_GAP,
             thingGap: THING_GAP, ids: [FIRST_ID, LAST_ID] },
    scrap: [...scrap].sort().map(s => ({ item: s, editorId: bases[s].edid, model: bases[s].modl })),
    wreckage: rows.map(r => ({ id: r.id, cell: r.cell, from: r.from, fromBase: r.fromBase, fromAt: r.fromAt,
                               pos: r.pos, rot: r.rot })),
    retired,
  };
  return { table, perCell, stats: { ruins: ruins.length, notRuin, scrap: scrap.size, kept } };
}

function main() {
  const a = args(process.argv.slice(2));
  if (!a.data) {
    console.error('usage: node scripts/dev/Measure-DwemerWreckage.js --data <Data> [--plugins <plugins.txt> | --order <file>] [--table <file>] [--out <file>] [--pack]');
    process.exitCode = 2;
    return;
  }
  const input = inputs(a);
  const plugins = seams.readPlugins(a.data, input.loadOrder);
  const m = measure(plugins, input);
  console.log('the scrap a smelter makes a Dwarven Metal Ingot of: ' + m.table.scrap.map(s => s.editorId + ' ' + s.item + ' ' + s.model).join('; '));
  console.log('Dwemer ruins a person can walk into: ' + m.stats.ruins);
  console.log('built of the Dwemer kit, but not a Dwemer ruin\'s location, so left out: ' + m.stats.notRuin);
  console.log('wreckage: ' + m.table.wreckage.length + ' in ' + new Set(m.table.wreckage.map(r => r.cell)).size + ' cells; ids kept from the table: ' + m.stats.kept);
  console.log('edid | cell | kit pieces | scrap lying | clear of things | placed');
  for (const r of m.perCell) { console.log([r.edid, r.cell, r.kit, r.scrap, r.clear, r.placed].join(' | ')); }
  const text = JSON.stringify(m.table, null, 1) + '\n';
  if (a.out) { fs.writeFileSync(a.out, text); console.log('wrote ' + a.out); }
  if (a.pack) {
    const b = zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64');
    console.log('----- dwemer-wreckage.json, gzip, base64 -----');
    for (let i = 0; i < b.length; i += 120) { console.log(b.slice(i, i + 120)); }
    console.log('----- end -----');
  }
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('STOP. ' + e.message + '. Nothing was written.'); process.exitCode = 1; }
}
module.exports = { measure };
