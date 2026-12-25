#!/usr/bin/env node
/*
  Measure-NewSeams.js

  Where new ore seams go in the caves and mines that have too few (#7477),
  measured out of the load order's own plugins, and written into
  game/data/new-seams.json, which scripts/mods/Build-LastPlugin.py places
  them from (step 10c).

  WHY

  Patrick, #7477: "We don't have enough ores in the world, many caves and
  mines even have 0 ores". Measured on 30 Nov 2026 over the catalogue's load
  order: of the 141 interior cells built of the cave and mine kit, 106 held
  fewer than 3 seams and 69 none. Turning the closed seams (step 10 and 10b)
  gives Steamscorch Mine and Redbelly Mine back their own; a cave that never
  had a seam needs new ones.

  HOW A PLACE IS FOUND

  Bethesda set its seams into the pieces of the cave and mine kit, and every
  piece is one mesh wherever it stands. So a seam's place and turn in the
  frame of the piece it is set into (a template) is a place on that same
  rock wherever the piece stands again. Measured: 433 of the 440 seams in
  interiors stand inside a kit piece's bounds.

  1. The vein bases are the winning ACTI records whose script is
     MineOreScript; the kit is every winning STAT whose model is under
     dungeons\caves\ or dungeons\mines\.
  2. A cell is a cave or mine when at least KIT_MIN of its statics, and
     KIT_SHARE of them, are kit pieces, and it can be walked into: a chain
     of doors leads to it from a world's open ground.
  3. Each seam in such a cell gives a template: the smallest kit piece whose
     bounds, turned and scaled as placed, hold the seam's origin (its host),
     the seam's place, turn and scale in the host's frame, and how far the
     seam stands from the cell's navmesh. A host that is a floor or a
     ceiling gives none (a seam there leans on a wall beside it, which is
     not part of the piece), and neither does a seam whose vein shape not
     every common ore has (the gems, stalhrim, Blackreach's geodes). A
     vein's shape is what follows MineOre<ore> in its editor id, the ore
     being the one its MineOreScript's Ore property names (OreIron is
     Iron); the common ores are the ones with the most shapes.
  4. Each cell gets a floor of seams: the most of MIN_SEAMS and its kit
     pieces times the middle density of the cells that already have
     MIN_SEAMS or more. A cell short of it gets the difference, from the
     places its own pieces' templates give, each held to:
       - the navmesh: no farther from the cell's navmesh than the template's
         seam stood from its own, plus NAV_SLACK, and never past NAV_MAX, so
         a person can stand at it;
       - its host is still the smallest piece that holds it, so no other
         rock or wall of the cell stands over it;
       - SEAM_GAP from every seam, old or new, and THING_GAP from every
         door, container, furniture and activator of the cell.
     Of the places left the one farthest from every seam is taken, then the
     next, so a cell's seams spread through it.

  WHAT THE TABLE HOLDS

  One row per new seam: its own object id in Thornswood-Last.esp (light, so
  0x800 to 0xFFF), its cell, its host (the reference and where it stood when
  measured), the seam it was copied from (template), the vein's shape (the
  editor id's end after MineOre<ore>), and its place, turn and scale. The
  ore is not in it: Build-LastPlugin.py gives each new seam an ordinary ore
  by its hold's own seams. A row already in the table whose host still
  stands where it stood keeps its id, so a seam's saved deposit stays its
  own; a new row takes the next id never used (retired holds the ones that
  went).

  WHAT IT READS

  The catalogue's load order (game/data/npc-population.json loadOrder, a
  laid content table, or the same list in a file --order names), every
  plugin held to its sha256 except Thornswood's own, and not
  Thornswood-Last.esp, which is built from this table;
  game/data/last-plugin-policy.json notCopiedFrom (a cell such a plugin wins
  is not copied, so nothing is placed in it); game/data/new-seams.json when
  it is there.

  USAGE

    node scripts/dev/Measure-NewSeams.js --data <Skyrim Data folder>
    node scripts/dev/Measure-NewSeams.js --data <Data> --out game/data/new-seams.json
    node scripts/dev/Measure-NewSeams.js --data <Data> --pack
    node scripts/dev/Measure-NewSeams.js --data <Data> --order <load order json> --pack

  --pack prints the table gzipped and in base64 between two marker lines,
  for a run on a machine whose files cannot be reached from where the table
  is committed. --plugins names the game's plugins.txt in place of the
  catalogue's load order, for a run on the box, where the content build's
  tables are not laid (#8415): the five masters, then each line of it, and
  no plugin is held to a sha256, because they are the server's own. From
  any cloud thread, through the deploy gate:

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister NewSeams'
 --table names the table measured
  before, whose ids are kept (game/data/new-seams.json by default). The script needs the game's
  plugins, so it runs where they are; it reads them and writes only --out.
  A run with no --out and no --pack writes nothing.

  Rotations are the game's: R = Rx(-x) Ry(-y) Rz(-z) (rot3, as
  scripts/dev/Build-WoodworkingBenches.py has it, the pinned CommonLib's
  NiMatrix3::SetEulerAnglesXYZ), a heading turning clockwise seen from
  above.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const KIT = /^(meshes\\)?dungeons\\(caves|mines)\\/i;
const NOT_A_HOST = /floor|ceil/i;
const KIT_MIN = 20;
const KIT_SHARE = 0.4;
const MIN_SEAMS = 3;
const NAV_SLACK = 64;
const NAV_MAX = 300;
const SEAM_GAP = 400;
const THING_GAP = 200;
const PAD = 16;
// A light plugin's own ids are 0x800 to 0xFFF. The new seams take 0x800 to
// 0xDFF; 0xE00 to 0xEFF are the Dwemer wreckage seams' (#8415,
// scripts/dev/Measure-DwemerWreckage.js), and 0xF00 to 0xFFF hold
// Build-LastPlugin.py's fixed records (0xFF0 to 0xFF3). The creation hall's
// doors (game/data/chargen.json, 0xA50 to 0xA68) sit inside the seams' range:
// #9131.
const FIRST_ID = 0x800;
const LAST_ID = 0xDFF;
const LAST_PLUGIN = 'Thornswood-Last.esp';
const OWN = /^Thornswood-/i;

const ROOT = path.resolve(__dirname, '..', '..');
const TABLE = path.join(ROOT, 'game', 'data', 'new-seams.json');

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

// The repository's tables. The load order is a laid content table (#5191),
// so a run where content is not laid names a file holding the same list
// ([{name, sha256}], or the catalogue itself) with --order.
function inputs(order, table, pluginsTxt) {
  const read = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
  let lo = pluginsTxt ? serverOrder(pluginsTxt)
    : order ? JSON.parse(fs.readFileSync(order, 'utf8')) : read('game', 'data', 'npc-population.json');
  if (!Array.isArray(lo)) { lo = lo.loadOrder; }
  return {
    loadOrder: lo,
    notCopiedFrom: (read('game', 'data', 'last-plugin-policy.json').notCopiedFrom || []).map(r => r.plugin),
    table: fs.existsSync(table) ? JSON.parse(fs.readFileSync(table, 'utf8')) : null,
  };
}

// The server's own load order: the five masters, then each plugin a
// plugins.txt names ('*' before an active one), with no sha256, since these
// are the very files the server runs.
const MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'];
function serverOrder(file) {
  const names = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => l.replace(/^\*/, ''));
  const lower = new Set(MASTERS.map(m => m.toLowerCase()));
  return MASTERS.concat(names.filter(n => !lower.has(n.toLowerCase()))).map(name => ({ name, sha256: null }));
}

// ------------------------------------------------------------- reading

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

// The form id an object property of a script on a record's VMAD holds, or
// null. A record's VMAD: version, object format, then its scripts, each a
// name, a status and its properties (name, type, status, value).
function vmadObject(d, script, prop) {
  let i = 0;
  const u8 = () => d.readUInt8(i++);
  const u16 = () => { const v = d.readUInt16LE(i); i += 2; return v; };
  const u32 = () => { const v = d.readUInt32LE(i); i += 4; return v; };
  const ws = () => { const n = u16(); const v = d.toString('latin1', i, i + n); i += n; return v; };
  try {
    u16();
    const fmt = u16();
    const nScripts = u16();
    for (let s = 0; s < nScripts; s++) {
      const name = ws();
      u8();
      const nProps = u16();
      for (let p = 0; p < nProps; p++) {
        const pname = ws();
        const type = u8();
        u8();
        const value = () => {
          switch (type % 10) {
            case 1: { if (fmt === 1) { const id = u32(); u32(); return id; } u32(); return u32(); }
            case 2: ws(); return null;
            case 3: case 4: u32(); return null;
            case 5: u8(); return null;
            default: throw new Error('a property of type ' + type);
          }
        };
        if (type >= 11) {
          const n = u32();
          for (let j = 0; j < n; j++) { value(); }
          continue;
        }
        const v = value();
        if (name === script && pname === prop && type === 1) { return v; }
      }
    }
  } catch (e) { return null; }
  return null;
}

function readPlugins(dataDir, loadOrder) {
  const crypto = require('crypto');
  const rows = loadOrder.filter(r => r.name !== LAST_PLUGIN);
  const canon = {};
  for (const r of rows) { canon[r.name.toLowerCase()] = r.name; }
  const plugins = [], problems = [];
  for (const r of rows) {
    const p = path.join(dataDir, r.name);
    if (!fs.existsSync(p)) { problems.push(r.name + ' is not in ' + dataDir); continue; }
    const buf = fs.readFileSync(p);
    if (r.sha256 !== null && !OWN.test(r.name) && crypto.createHash('sha256').update(buf).digest('hex') !== r.sha256) {
      problems.push(r.name + ' is not the bytes npc-population.json was built from');
      continue;
    }
    const masters = [];
    const hsize = buf.readUInt32LE(4);
    for (const [t, d] of subs(buf.subarray(24, 24 + hsize))) {
      if (t === 'MAST') { const m = zstr(d); masters.push(canon[m.toLowerCase()] || m); }
    }
    plugins.push({ name: r.name, buf, masters, start: 24 + hsize });
  }
  if (problems.length) {
    throw new Error('the load order is not the one the catalogue was built from:\n  ' + problems.join('\n  '));
  }
  return plugins;
}

// A record's id as the tables write it: object id in hex, then its plugin.
function gid(pl, fid) {
  const idx = fid >>> 24;
  return (fid & 0xffffff).toString(16) + ':' + (idx < pl.masters.length ? pl.masters[idx] : pl.name);
}

function walk(pl, off, end, ctx, visit) {
  const buf = pl.buf;
  while (off + 24 <= end) {
    const t = buf.toString('latin1', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (t === 'GRUP') {
      const label = buf.readUInt32LE(off + 8), gtype = buf.readInt32LE(off + 12);
      let c = ctx;
      if (gtype === 0) { c = { top: buf.toString('latin1', off + 8, off + 12) }; }
      else if (gtype === 1) { c = Object.assign({}, ctx, { world: gid(pl, label) }); }
      else if (gtype === 6 || gtype === 8 || gtype === 9) { c = Object.assign({}, ctx, { cell: gid(pl, label) }); }
      if (visit.group(c, gtype)) { walk(pl, off + 24, off + size, c, visit); }
      off += size;
    } else {
      visit.record(t, off, ctx);
      off += 24 + size;
    }
  }
}

// ------------------------------------------------------------- geometry

const mm = (A, B) => A.map((row, i) => B[0].map((_, j) => row.reduce((s, _, k) => s + A[i][k] * B[k][j], 0)));
const T = (A) => A[0].map((_, j) => A.map(r => r[j]));
const mv = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
/*
  The turn a placement's angles (radians, as DATA holds them) give it: the
  game's own, the pinned CommonLib's NiMatrix3::SetEulerAnglesXYZ (CharmedBaryon
  CommonLibSSE b93280e8, src/RE/N/NiMatrix3.cpp), whose matrix takes a point of
  the model out into the world (operator*). It is R = Rx(-x) Ry(-y) Rz(-z): the
  heading is turned first, then y and x about the world's axes, each clockwise.
  This turned the other way round before #9521 (Rz Ry Rx), which is the same for
  a placement turned about one axis only, so a heading alone came out right,
  but a seam tilted on two axes was set in its new host turned wrong: 125
  degrees for the seam by Movarth's Lair door, its rock out in the passage.
  thornswood-front.js placedWaterAt and Build-FireTable.js modelPointAt turn
  the same way.
*/
function rot3(rx, ry, rz) {
  const ca = Math.cos(-rx), sa = Math.sin(-rx), cb = Math.cos(-ry), sb = Math.sin(-ry);
  const cc = Math.cos(-rz), sc = Math.sin(-rz);
  return mm([[1, 0, 0], [0, ca, -sa], [0, sa, ca]], mm([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]], [[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]]));
}
// The angles rot3 makes R from. R = Rx(a) Ry(b) Rz(c), a = -x, b = -y, c = -z.
function angles(R) {
  const b = Math.asin(Math.max(-1, Math.min(1, R[0][2])));
  let a, c;
  if (Math.abs(Math.cos(b)) > 1e-6) {
    a = Math.atan2(-R[1][2], R[2][2]);
    c = Math.atan2(-R[0][1], R[0][0]);
  } else {
    a = Math.atan2(R[2][1], R[1][1]);
    c = 0;
  }
  const norm = (v) => { let x = v % (2 * Math.PI); if (x < 0) { x += 2 * Math.PI; } return x; };
  return [norm(-a), norm(-b), norm(-c)];
}
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ------------------------------------------------------------- measuring

function measure(plugins, input) {
  // 1. The bases, and the misc items a vein's Ore property names.
  const bases = {};
  const miscs = {};
  const TOPS = ['STAT', 'ACTI', 'MSTT', 'DOOR', 'CONT', 'FURN', 'MISC'];
  for (const pl of plugins) {
    walk(pl, pl.start, pl.buf.length, {}, {
      group: (c, g) => g === 0 ? TOPS.includes(c.top) : true,
      record: (t, off) => {
        if (!TOPS.includes(t)) { return; }
        const k = gid(pl, pl.buf.readUInt32LE(off + 12));
        const r = { type: t, edid: '', modl: '', ob: null, vein: false, ore: null };
        for (const [s, d] of subs(body(pl.buf, off))) {
          if (s === 'EDID') { r.edid = zstr(d); }
          else if (s === 'MODL') { r.modl = zstr(d); }
          else if (s === 'OBND' && d.length >= 12) { r.ob = [0, 1, 2, 3, 4, 5].map(i => d.readInt16LE(i * 2)); }
          else if (s === 'VMAD' && d.indexOf('MineOreScript', 0, 'latin1') >= 0) {
            r.vein = true;
            const ore = vmadObject(d, 'MineOreScript', 'Ore');
            r.ore = ore === null ? null : gid(pl, ore);
          }
        }
        if (t === 'MISC') { miscs[k] = r.edid; } else { bases[k] = r; }
      }
    });
  }
  // The vein shapes: MineOre<ore><shape>, the ore being its Ore property's
  // misc item without its Ore (OreIron is Iron). The common ores are the
  // ones with the most shapes, and a shape counts when every one has it.
  const shapesOf = {};
  const shapeOfBase = {};
  for (const [k, b] of Object.entries(bases)) {
    if (b.type !== 'ACTI' || !b.vein || !b.ore || !miscs[b.ore]) { continue; }
    const word = miscs[b.ore].replace(/^Ore/, '');
    const own = 'MineOre' + word;
    if (!word || !b.edid.startsWith(own)) { continue; }
    const shape = b.edid.slice(own.length);
    (shapesOf[word] = shapesOf[word] || new Set()).add(shape);
    shapeOfBase[k] = shape;
  }
  const most = Math.max(...Object.values(shapesOf).map(s => s.size));
  const full = Object.keys(shapesOf).filter(n => shapesOf[n].size === most).sort();
  const everyOre = new Set([...shapesOf[full[0]]].filter(s => full.every(n => shapesOf[n].has(s))));
  const isVein = (b) => bases[b] && bases[b].type === 'ACTI' && bases[b].vein;
  const isKit = (b) => bases[b] && bases[b].type === 'STAT' && KIT.test(bases[b].modl) && bases[b].ob;

  // 2. The cells, their placed references (winning copies), their navmeshes
  // and their doors.
  const cells = {};
  const refs = {};
  const navms = {};
  const cellOf = (k) => cells[k] || (cells[k] = { edid: '', world: null, winner: null });
  for (const pl of plugins) {
    walk(pl, pl.start, pl.buf.length, {}, {
      group: (c, g) => g === 0 ? (c.top === 'CELL' || c.top === 'WRLD') : true,
      record: (t, off, c) => {
        if (t === 'CELL') {
          const cell = cellOf(gid(pl, pl.buf.readUInt32LE(off + 12)));
          cell.world = c.world || null;
          cell.winner = pl.name;
          for (const [s, d] of subs(body(pl.buf, off))) { if (s === 'EDID') { cell.edid = zstr(d); } }
          return;
        }
        if (t === 'NAVM' && c.cell) {
          const me = gid(pl, pl.buf.readUInt32LE(off + 12));
          const flags = pl.buf.readUInt32LE(off + 8);
          let verts = null;
          for (const [s, d] of subs(body(pl.buf, off))) {
            if (s !== 'NVNM' || d.length < 16) { continue; }
            let i = 8;
            i += 8;     // the world, then the cell (or the grid in a world)
            const n = d.readUInt32LE(i); i += 4;
            verts = [];
            for (let v = 0; v < n && i + 12 <= d.length; v++, i += 12) {
              verts.push([d.readFloatLE(i), d.readFloatLE(i + 4), d.readFloatLE(i + 8)]);
            }
          }
          navms[me] = (flags & 0x20) || !verts ? null : { cell: c.cell, verts };
          return;
        }
        if (t !== 'REFR' || !c.cell) { return; }
        const flags = pl.buf.readUInt32LE(off + 8);
        const me = gid(pl, pl.buf.readUInt32LE(off + 12));
        let base = null, d6 = null, scale = 1, tel = null;
        for (const [s, d] of subs(body(pl.buf, off))) {
          if (s === 'NAME') { base = gid(pl, d.readUInt32LE(0)); }
          else if (s === 'DATA' && d.length >= 24) { d6 = [0, 1, 2, 3, 4, 5].map(i => d.readFloatLE(i * 4)); }
          else if (s === 'XSCL') { scale = d.readFloatLE(0); }
          else if (s === 'XTEL' && d.length >= 4) { tel = gid(pl, d.readUInt32LE(0)); }
        }
        // Out in a world only the doors count: they are the ways in.
        if (!base || !d6 || !bases[base] || c.world && bases[base].type !== 'DOOR') { delete refs[me]; return; }
        refs[me] = { k: me, cell: c.cell, base, pos: d6.slice(0, 3), rot: d6.slice(3), scale, tel,
                     off: !!(flags & 0x820) };
      }
    });
  }

  // The cells a person can walk into: from a world's open ground, through
  // doors.
  const edges = {};
  for (const r of Object.values(refs)) {
    if (r.off || !r.tel || !refs[r.tel]) { continue; }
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
    if (r.off || cells[r.cell] && cells[r.cell].world) { continue; }
    const c = byCell[r.cell] || (byCell[r.cell] = { kit: [], veins: [], stats: 0, solid: [], things: [] });
    const b = bases[r.base];
    if (isVein(r.base)) { c.veins.push(r); }
    else if (b.type === 'STAT') {
      c.stats++;
      if (isKit(r.base)) { c.kit.push(r); }
      if (b.ob) { c.solid.push(r); }
    } else if (b.type !== 'MSTT') { c.things.push(r); }
  }
  const navOf = {};
  for (const n of Object.values(navms)) {
    if (n) { (navOf[n.cell] = navOf[n.cell] || []).push(...n.verts); }
  }
  const navDist = (cell, p) => {
    let best = Infinity;
    for (const v of navOf[cell] || []) { const d = dist(v, p); if (d < best) { best = d; } }
    return best;
  };
  const blocked = new Set((input.notCopiedFrom || []).map(n => n.toLowerCase()));
  const caves = Object.keys(byCell).filter(k => {
    const c = byCell[k];
    return c.kit.length >= KIT_MIN && c.kit.length >= KIT_SHARE * c.stats && reach.has(k) && navOf[k] &&
      cells[k] && !blocked.has(String(cells[k].winner).toLowerCase());
  }).sort();

  // 3. The templates.
  const vol = (b) => { const ob = bases[b].ob; return Math.max(1, (ob[3] - ob[0]) * (ob[4] - ob[1]) * (ob[5] - ob[2])); };
  function local(piece, p, pad) {
    const ob = bases[piece.base].ob;
    const R = rot3(...piece.rot);
    const l = mv(T(R), [p[0] - piece.pos[0], p[1] - piece.pos[1], p[2] - piece.pos[2]]).map(v => v / piece.scale);
    return l[0] >= ob[0] - pad && l[0] <= ob[3] + pad && l[1] >= ob[1] - pad && l[1] <= ob[4] + pad &&
      l[2] >= ob[2] - pad && l[2] <= ob[5] + pad ? l : null;
  }
  function smallest(c, p) {
    let best = null;
    for (const s of c.solid) {
      if (Math.hypot(s.pos[0] - p[0], s.pos[1] - p[1]) > 4000) { continue; }
      const l = local(s, p, PAD);
      if (l && (!best || vol(s.base) < vol(best.s.base))) { best = { s, l }; }
    }
    return best;
  }
  const templates = {};
  let hosted = 0, kept = 0;
  for (const ck of Object.keys(byCell)) {
    const c = byCell[ck];
    for (const v of c.veins) {
      const best = smallest(c, v.pos);
      if (!best) { continue; }
      hosted++;
      const shape = shapeOfBase[v.base];
      if (!isKit(best.s.base) || NOT_A_HOST.test(bases[best.s.base].edid) || shape === undefined ||
          !everyOre.has(shape) || !navOf[ck]) { continue; }
      const nd = navDist(ck, v.pos);
      if (nd > NAV_MAX) { continue; }
      kept++;
      const Rk = rot3(...best.s.rot), Rv = rot3(...v.rot);
      (templates[best.s.base] = templates[best.s.base] || []).push({
        from: v.k, shape, local: best.l, rel: mm(T(Rk), Rv), scale: v.scale / best.s.scale, nav: nd });
    }
  }

  // 4. The floor each cell gets, from the cells that already have enough.
  const dens = caves.map(k => byCell[k]).filter(c => c.veins.length >= MIN_SEAMS)
    .map(c => c.veins.length / c.kit.length).sort((a, b) => a - b);
  const density = dens.length ? dens[Math.floor(dens.length / 2)] : 0;

  const old = new Map();
  for (const row of (input.table && input.table.seams) || []) { old.set(row.cell + '|' + row.host + '|' + row.from, row); }
  const used = new Set([...((input.table && input.table.seams) || []).map(r => r.id),
                        ...((input.table && input.table.retired) || [])]);
  const round = (v, n) => Number(v.toFixed(n));
  const seams = [], perCell = [];
  for (const ck of caves) {
    const c = byCell[ck];
    const want = Math.max(MIN_SEAMS, Math.round(density * c.kit.length));
    const need = want - c.veins.length;
    const row = { cell: ck, edid: cells[ck].edid, seams: c.veins.length, kit: c.kit.length, floor: want,
                  places: 0, added: 0 };
    perCell.push(row);
    if (need <= 0) { continue; }
    const cands = [];
    for (const host of c.kit) {
      const hostAt = host.pos.map(v => round(v, 2)).concat(host.rot.map(v => round(v, 5)), [round(host.scale, 4)]);
      for (const t of templates[host.base] || []) {
        const Rk = rot3(...host.rot);
        const templatePos = mv(Rk, t.local.map(v => v * host.scale)).map((v, i) => v + host.pos[i]);
        const top = smallest(c, templatePos);
        if (!top || top.s.base !== host.base) { continue; }
        const previous = old.get(ck + '|' + host.k + '|' + t.from);
        // A verified clearance correction retains its position while its host stands still.
        const surveyed = previous?.surveyed === true &&
          JSON.stringify(previous.hostAt) === JSON.stringify(hostAt);
        const p = surveyed ? previous.pos : templatePos;
        const nd = navDist(ck, p);
        if (nd > Math.min(t.nav + NAV_SLACK, NAV_MAX)) { continue; }
        if (c.veins.some(v => dist(v.pos, p) < SEAM_GAP)) { continue; }
        if (c.things.some(x => dist(x.pos, p) < THING_GAP)) { continue; }
        cands.push({ host, hostAt, t, p, R: mm(Rk, t.rel), nav: nd, surveyed });
      }
    }
    row.places = cands.length;
    cands.sort((a, b) => a.host.k < b.host.k ? -1 : a.host.k > b.host.k ? 1 : a.t.from < b.t.from ? -1 : 1);
    const taken = c.veins.map(v => v.pos);
    for (let n = 0; n < need; n++) {
      let best = null, bestGap = -1;
      for (const x of cands) {
        if (x.done) { continue; }
        const gap = taken.length ? Math.min(...taken.map(q => dist(q, x.p))) : Infinity;
        if (gap < SEAM_GAP) { continue; }
        if (gap > bestGap) { best = x; bestGap = gap; }
      }
      if (!best) { break; }
      best.done = true;
      taken.push(best.p);
      row.added++;
      seams.push({
        cell: ck, host: best.host.k, hostBase: best.host.base,
        hostAt: best.hostAt,
        from: best.t.from, shape: best.t.shape,
        pos: best.p.map(v => round(v, 2)), surveyed: best.surveyed, rot: angles(best.R).map(v => round(v, 6)),
        scale: round(best.host.scale * best.t.scale, 4), nav: Math.round(best.nav), templateNav: Math.round(best.t.nav),
      });
    }
  }

  // Ids: a row measured before keeps its own while its host stands where it
  // stood; every other row takes the next id never used.
  let next = FIRST_ID;
  const nextId = () => { while (used.has(next)) { next++; } used.add(next); return next; };
  const kept_ids = new Set();
  for (const s of seams) {
    const was = old.get(s.cell + '|' + s.host + '|' + s.from);
    if (was && JSON.stringify(was.hostAt) === JSON.stringify(s.hostAt)) { s.id = was.id; kept_ids.add(was.id); }
  }
  for (const s of seams) { if (s.id === undefined) { s.id = nextId(); } }
  if (seams.some(s => s.id > LAST_ID)) {
    throw new Error('more new seams than a light plugin has ids for (' + FIRST_ID + ' to ' + LAST_ID + ')');
  }
  const retired = [...used].filter(id => !seams.some(s => s.id === id)).sort((a, b) => a - b);
  seams.sort((a, b) => a.id - b.id);
  const table = {
    issue: 7477,
    builtBy: 'scripts/dev/Measure-NewSeams.js',
    rules: { kitMin: KIT_MIN, kitShare: KIT_SHARE, minSeams: MIN_SEAMS, density: round(density, 5),
             navSlack: NAV_SLACK, navMax: NAV_MAX, seamGap: SEAM_GAP, thingGap: THING_GAP },
    seams: seams.map(s => ({ id: s.id, cell: s.cell, host: s.host, hostBase: s.hostBase, hostAt: s.hostAt,
                             from: s.from, shape: s.shape, pos: s.pos, rot: s.rot, scale: s.scale,
                             ...(s.surveyed ? { surveyed: true } : {}) })),
    retired,
  };
  return { table, perCell, seams, stats: { caves: caves.length, hosted, kept, templates: Object.keys(templates).length,
    density, everyOre: everyOre.size, full, keptIds: kept_ids.size } };
}

function main() {
  const a = args(process.argv.slice(2));
  if (!a.data) { console.error('usage: node scripts/dev/Measure-NewSeams.js --data <Data folder> [--order <file> | --plugins <plugins.txt>] [--table <file>] [--out <file>] [--pack]'); process.exitCode = 2; return; }
  const input = inputs(a.order, a.table, a.plugins);
  const plugins = readPlugins(a.data, input.loadOrder);
  const m = measure(plugins, input);
  const s = m.stats;
  console.log('caves and mines a person can walk into: ' + s.caves);
  console.log('seams set into a piece: ' + s.hosted + ', giving a template: ' + s.kept + ' over ' + s.templates + ' pieces');
  console.log('shapes every ordinary ore has: ' + s.everyOre + ' (' + s.full.join(', ') + ')');
  console.log('middle density of the cells with ' + MIN_SEAMS + ' or more: ' + s.density.toFixed(5) + ' seams a kit piece');
  console.log('new seams: ' + m.seams.length + ' in ' + new Set(m.seams.map(x => x.cell)).size + ' cells; ids kept from the table: ' + s.keptIds);
  const navs = m.seams.map(x => x.nav).sort((x, y) => x - y);
  if (navs.length) { console.log('their distance from the navmesh: middle ' + navs[Math.floor(navs.length / 2)] + ', most ' + navs[navs.length - 1]); }
  console.log('edid | cell | seams | kit pieces | floor | places | added');
  for (const r of m.perCell) { console.log([r.edid, r.cell, r.seams, r.kit, r.floor, r.places, r.added].join(' | ')); }
  const text = JSON.stringify(m.table, null, 1) + '\n';
  if (a.out) { fs.writeFileSync(a.out, text); console.log('wrote ' + a.out); }
  if (a.pack) {
    const b = zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64');
    console.log('----- new-seams.json, gzip, base64 -----');
    for (let i = 0; i < b.length; i += 120) { console.log(b.slice(i, i + 120)); }
    console.log('----- end -----');
  }
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('STOP. ' + e.message + '. Nothing was written.'); process.exitCode = 1; }
}
module.exports = { rot3, angles, measure, serverOrder, readPlugins, subs, body, zstr, gid, walk, vmadObject, dist };
