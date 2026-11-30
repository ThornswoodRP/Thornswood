'use strict';
/*
  test-7680-pole-models.js

  #7680: "The fishing poles and the fish trap look like charcoal in the pack".
  The Crude, Fine and Master Fishing Poles (0x5015498 to 0x501549A) and the
  Fish Trap (0x501549B) were stick()s in scripts/mods/Add-ContentRecords.py,
  on the charcoal's mesh, Clutter\Quest\TG06CharcoalStick.nif. Read on the box
  with scripts/dev/List-ToolRecords.py (30 Nov 2026): Skyrim's own mesh
  archive holds a single fishing pole, Clutter\Common\FishingPole.nif, made to
  be carried as the charcoal stick is (BSXFlags 0xc2, a body on the clutter
  layer, box (-10, -7, -8, 3, 168, 3)), and Skyrim.esm's Basket MISC
  (Basket06, 0x9BAF8) wears Clutter\Basket06.nif with bounds
  (-30, -19, 0, 30, 17, 28). The three poles now wear the pole and the trap
  the basket.

    S  the tool's numbers: the models, the bounds (the pole's box rounded
       inward by one, as Skyrim rounds the charcoal's and the basket's), and
       the four records written with them, never with stick()
    R  the plugin the box built from the tool carries them: each pole on the
       pole, the trap on the basket, worth and weight unchanged, no MODT
    T  the tool, loaded as a module, writes the four records the plugin
       carries, byte for byte (#5191)

  R and T read game/content/Thornswood-Content.esp, which the box builds at
  each merge (#5191): the merge release runs them over the build of the merge.
*/
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const ESP = path.join(ROOT, 'game', 'content', 'Thornswood-Content.esp');
const TOOL = path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py');
const COMPRESSED = 0x00040000;
const POLE = 'Clutter\\Common\\FishingPole.nif';
const TRAP = 'Clutter\\Basket06.nif';
const POLE_BOUNDS = [-9, -6, -7, 2, 167, 2];
const TRAP_BOUNDS = [-30, -19, 0, 30, 17, 28];
// form id, editor id, name, model, bounds, worth, weight
const ITEMS = [
  [0x5015498, 'ThornswoodMiscPoleCrude', 'Crude Fishing Pole', POLE, POLE_BOUNDS, 25, 1.0],
  [0x5015499, 'ThornswoodMiscPoleFine', 'Fine Fishing Pole', POLE, POLE_BOUNDS, 80, 1.0],
  [0x501549A, 'ThornswoodMiscPoleMaster', 'Master Fishing Pole', POLE, POLE_BOUNDS, 200, 1.0],
  [0x501549B, 'ThornswoodMiscFishTrap', 'Fish Trap', TRAP, TRAP_BOUNDS, 10, 0.5],
];
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

// ------------------------------------------------------------------ S
const tool = fs.readFileSync(TOOL, 'utf8');
const str = (name) => { const m = new RegExp('^' + name + " = '([^']*)'", 'm').exec(tool); return m ? m[1].split('\\\\').join('\\') : null; };
const tuple = (name) => { const m = new RegExp('^' + name + ' = \\(([^)]*)\\)', 'm').exec(tool); return m ? m[1].split(',').map(Number) : null; };
yes('S1 POLE_MODEL is Skyrim\'s own fishing pole: ' + str('POLE_MODEL'), str('POLE_MODEL') === POLE);
yes('S1 TRAP_MODEL is Skyrim\'s Basket: ' + str('TRAP_MODEL'), str('TRAP_MODEL') === TRAP);
yes('S2 POLE_BOUNDS is the pole\'s box (-10, -7, -8, 3, 168, 3) rounded inward by one',
    JSON.stringify(tuple('POLE_BOUNDS')) === JSON.stringify(POLE_BOUNDS));
yes('S2 TRAP_BOUNDS is Basket06\'s own (-30, -19, 0, 30, 17, 28)',
    JSON.stringify(tuple('TRAP_BOUNDS')) === JSON.stringify(TRAP_BOUNDS));
for (const [, edid, name, , , value, weight] of ITEMS) {
  const model = edid === 'ThornswoodMiscFishTrap' ? 'TRAP' : 'POLE';
  const re = new RegExp("misc\\(\\w+, '" + edid + "', '" + name + "', " + model + '_MODEL, ' + model + '_BOUNDS, ' +
                        value + ', ' + weight.toFixed(1).replace(/\.0$/, '.0') + '\\)');
  yes('S3 ' + edid + ' is written with misc() on ' + model + '_MODEL', re.test(tool));
  yes('S3 ' + edid + ' is no stick() any more', !new RegExp("stick\\(\\w+, '" + edid + "'").test(tool));
}

// ------------------------------------------------------------------ R
function records(buf) {
  const out = {};
  const hs = buf.readUInt32LE(4);
  (function walk(s, e) {
    let p = s;
    while (p + 24 <= e) {
      const tag = buf.toString('latin1', p, p + 4);
      const size = buf.readUInt32LE(p + 4);
      if (tag === 'GRUP') { walk(p + 24, p + size); p += size; continue; }
      const flags = buf.readUInt32LE(p + 8), fid = buf.readUInt32LE(p + 12);
      let d = buf.subarray(p + 24, p + 24 + size);
      if (flags & COMPRESSED) { d = zlib.inflateSync(d.subarray(4)); }
      const subs = {};
      let i = 0;
      while (i + 6 <= d.length) {
        const t = d.toString('latin1', i, i + 4), n = d.readUInt16LE(i + 4);
        if (!(t in subs)) { subs[t] = d.subarray(i + 6, i + 6 + n); }
        i += 6 + n;
      }
      out[fid] = { tag: tag, subs: subs };
      p += 24 + size;
    }
  })(24 + hs, buf.length);
  return out;
}
const z = (b) => b ? b.toString('latin1').replace(/\0+$/, '') : '';
const haveEsp = fs.existsSync(ESP);
yes('R0 the content plugin is laid over this checkout', haveEsp);
const r = haveEsp ? records(fs.readFileSync(ESP)) : {};
for (const [fid, edid, name, model, box, value, weight] of ITEMS) {
  const x = r[fid];
  yes('R1 ' + edid + ' is in the plugin, a MISC named ' + name, !!x && x.tag === 'MISC' && z(x.subs.EDID) === edid && z(x.subs.FULL) === name);
  if (!x) { continue; }
  yes('R2 ' + edid + ' wears ' + model + ': ' + z(x.subs.MODL), z(x.subs.MODL) === model);
  yes('R3 ' + edid + ' is not the charcoal stick and carries no MODT', !/Charcoal/i.test(z(x.subs.MODL)) && !x.subs.MODT);
  const b = x.subs.OBND ? [0, 2, 4, 6, 8, 10].map(i => x.subs.OBND.readInt16LE(i)) : [];
  yes('R4 ' + edid + ' has the bounds ' + JSON.stringify(box), JSON.stringify(b) === JSON.stringify(box));
  yes('R5 ' + edid + ' is still worth ' + value + ' and weighs ' + weight,
      !!x.subs.DATA && x.subs.DATA.readUInt32LE(0) === value && Math.abs(x.subs.DATA.readFloatLE(4) - weight) < 1e-6);
}

// ------------------------------------------------------------------ T
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8' });
    if (!p.error) { return p; }
  }
  return null;
}
const run = haveEsp ? python(['-c', [
  'import importlib.util, struct, sys',
  'spec = importlib.util.spec_from_file_location("acr", sys.argv[1])',
  'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
  'raw = open(sys.argv[2], "rb").read()',
  'hs = struct.unpack_from("<I", raw, 4)[0]',
  'have = dict((x.fid, x) for x in m.every_record(m.parse(raw, 24 + hs, len(raw))))',
  'made = dict((x.fid, x) for x in m.thornswood_records(m.clam01(), []))',
  'for f in (0x5015498, 0x5015499, 0x501549A, 0x501549B):',
  '    print("%X %s" % (f, "same" if f in made and f in have and made[f].bytes() == have[f].bytes() else "differs"))',
].join('\n'), TOOL, ESP]) : null;
yes('T0 python is on this machine and the tool loads as a module', !!run && run.status === 0);
if (run && run.status !== 0) { console.log(run.stdout + run.stderr); }
const said = run && run.status === 0 ? run.stdout : '';
for (const [fid, edid] of ITEMS) {
  yes('T1 the tool writes ' + edid + ' as the plugin carries it, byte for byte',
      new RegExp(fid.toString(16).toUpperCase() + ' same').test(said));
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
