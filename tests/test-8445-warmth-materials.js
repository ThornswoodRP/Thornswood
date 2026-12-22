'use strict';
// test-8445-warmth-materials.js
//
//     node tests/test-8445-warmth-materials.js
//
// #8445. Thornswood-Last.esp gives each craftable armour piece that names no
// material the keyword game/data/last-plugin-policy.json armourMaterials says
// (#4650). The warmth table is built before that plugin is made and reads none
// of it, so it read those pieces as cloth: a fur cuirass as warm as a shirt.
// scripts/dev/Build-WarmthTable.js now reads the same policy row and adds the
// keyword after the piece's own, as the plugin adds it. This holds:
//
//   W1  a piece the policy names is classed by the keyword it is given (fur
//       armour with no keyword reads fur, a Guild Master's piece reads leather);
//   W2  a piece the policy does not name, with no keyword, still reads cloth;
//   W3  a piece's own keywords still class it (iron reads heavy);
//   W4  every keyword the committed policy gives is in one of the builder's
//       classes, so no piece the policy names is left as cloth.
//
// The builder writes game/gamemode-tables/WARMTH.json beside itself, so it is
// run from a copy in a temporary folder, with made-up plugins. Read only.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..');
const BUILDER = path.join(ROOT, 'scripts', 'dev', 'Build-WarmthTable.js');
const POLICY = path.join(ROOT, 'game', 'data', 'last-plugin-policy.json');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function sub(tag, body) {
  const h = Buffer.alloc(6);
  h.write(tag, 0, 'ascii');
  h.writeUInt16LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function z(text) { return Buffer.from(text + '\0', 'latin1'); }
function u32(...n) { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32LE(v >>> 0, 4 * i)); return b; }
function record(tag, fid, subs) {
  const data = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(tag, 0, 'ascii');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(fid >>> 0, 12);
  return Buffer.concat([h, data]);
}
function group(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'ascii');
  h.writeUInt32LE(24 + body.length, 4);
  h.write(label, 8, 'ascii');
  return Buffer.concat([h, body]);
}
function plugin(groups) {
  const hedr = Buffer.alloc(12);
  hedr.writeFloatLE(1.7, 0);
  const head = sub('HEDR', hedr);
  const h = Buffer.alloc(24);
  h.write('TES4', 0, 'ascii');
  h.writeUInt32LE(head.length, 4);
  return Buffer.concat([h, head].concat(groups));
}
function kw(fid, edid) { return record('KYWD', fid, [sub('EDID', z(edid))]); }
// A body piece (slot 32, bit 2) weighing 6.
function armo(fid, edid, keywords) {
  const data = Buffer.alloc(8);
  data.writeUInt32LE(10, 0);
  data.writeFloatLE(6, 4);
  const subs = [sub('EDID', z(edid)), sub('BOD2', u32(4, 1))];
  if (keywords.length) { subs.push(sub('KSIZ', u32(keywords.length)), sub('KWDA', u32(...keywords))); }
  subs.push(sub('DATA', data));
  return record('ARMO', fid, subs);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-8445-'));
try {
  const dev = path.join(tmp, 'scripts', 'dev');
  fs.mkdirSync(dev, { recursive: true });
  fs.mkdirSync(path.join(tmp, 'game', 'gamemode-tables'), { recursive: true });
  for (const f of ['Build-WarmthTable.js', 'OwnPlugins.js', 'GamemodeTables.js']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', 'dev', f), path.join(dev, f));
  }
  const data = path.join(tmp, 'Data');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), plugin([
    group('KYWD', [kw(0x101, 'ArmorMaterialHide'), kw(0x102, 'ArmorMaterialIron'),
                   kw(0x103, 'ArmorMaterialThievesGuildLeader')]),
    group('ARMO', [armo(0x200, 'FurCuirass', []), armo(0x201, 'PlainShirt', []),
                   armo(0x202, 'IronCuirass', [0x102]), armo(0x203, 'GuildMasterCuirass', [])])
  ]));
  for (const m of ['Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']) {
    fs.writeFileSync(path.join(data, m), plugin([]));
  }
  const pluginsTxt = path.join(tmp, 'plugins.txt');
  fs.writeFileSync(pluginsTxt, '# made up\r\n');
  const policy = path.join(tmp, 'policy.json');
  fs.writeFileSync(policy, JSON.stringify({ armourMaterials: { pieces: [
    { armour: '200:Skyrim.esm', name: 'Fur Armor', keyword: 'ArmorMaterialHide' },
    { armour: '203:Skyrim.esm', name: 'Guild Master\'s Armor', keyword: 'ArmorMaterialThievesGuildLeader' }
  ] } }));
  const out = path.join(tmp, 'warmth.json');
  const r = cp.spawnSync(process.execPath, [path.join(dev, 'Build-WarmthTable.js'), '--data', data,
    '--plugins', pluginsTxt, '--out', out, '--policy', policy], { encoding: 'utf8', timeout: 60000 });
  const said = String(r.stdout || '') + String(r.stderr || '');
  yes('the builder runs to the end on the made-up plugins (exit ' + r.status + ')', r.status === 0 && fs.existsSync(out));
  if (r.status !== 0) { console.log(said); }
  const items = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')).items : {};
  const m = (d) => (items[d] || {}).m;
  yes('W1 fur armour with no keyword reads fur, by the keyword the policy gives it (' + m('200:Skyrim.esm') + ')',
    m('200:Skyrim.esm') === 'fur');
  yes('W1 a Guild Master\'s piece with no keyword reads leather (' + m('203:Skyrim.esm') + ')',
    m('203:Skyrim.esm') === 'leather');
  yes('W2 a piece the policy does not name, with no keyword, still reads cloth (' + m('201:Skyrim.esm') + ')',
    m('201:Skyrim.esm') === 'cloth');
  yes('W3 a piece\'s own keyword still classes it (' + m('202:Skyrim.esm') + ')', m('202:Skyrim.esm') === 'heavy');
  const thin = path.join(tmp, 'game', 'gamemode-tables', 'WARMTH.json');
  yes('the gamemode\'s table carries the same material',
    fs.existsSync(thin) && JSON.parse(fs.readFileSync(thin, 'utf8')).items['200:Skyrim.esm'].m === 'fur');

  // ---- W4: the committed policy against the builder's classes.
  const src = fs.readFileSync(BUILDER, 'utf8');
  const block = /const MATERIALS = (\{[\s\S]*?\n\});/.exec(src);
  const MATERIALS = block ? new Function('return ' + block[1])() : {};
  const classed = new Set([].concat(...Object.values(MATERIALS)).map((k) => k.toLowerCase()));
  const given = JSON.parse(fs.readFileSync(POLICY, 'utf8')).armourMaterials.pieces.map((p) => p.keyword);
  const left = [...new Set(given.filter((k) => !classed.has(k.toLowerCase())))].sort();
  yes('W4 every keyword the policy gives is in one of the warmth classes' + (left.length ? ': ' + left.join(', ') + ' are not' : ''),
    block && given.length > 0 && left.length === 0);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
