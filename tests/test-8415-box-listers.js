// test-8415-box-listers.js
//
//     node tests/test-8415-box-listers.js
//
// #8415: a cloud thread reads Skyrim's records on the box, never on One
// (Patrick, 13 Dec 2026: "Dude why can't you do this in the cloud"). The
// deploy gate's List-GameData verb runs three more read-only tools there:
// List-Records.js (any record by editor id), Measure-DwemerWreckage.js (where
// the Dwemer wreckage a Miner works goes) and Measure-NewSeams.js, which now
// reads the server's plugins.txt. tests/test-5736-list-game-data.ps1 holds
// the verb; this runs the tools themselves on a small load order it writes,
// with no game and no network:
//
//   R  List-Records.js prints each matching record as the last plugin to
//      carry it has it: name, model, bounds, value, a script's properties
//      with the record an object property names, a recipe's inputs, output
//      and count; a pattern matches whole and without case; a pattern it
//      cannot take is refused. A pattern that names a room prints every
//      reference in it with a door's teleport, lock, ref types and enable
//      parent, and the door on the other side (#8854).
//      A magic effect prints the perk it gives, and a perk its entries
//      and their conditions (#9672). An NPC prints its stats and its
//      template chain down to the levelled list it draws from, and a race
//      its unarmed damage and attacks (#9800).
//   W  Measure-DwemerWreckage.js finds the scrap from the ingot's recipe,
//      takes only a Dwemer ruin a door chain reaches, skips scrap that is
//      gone, switched off or beside a door, takes at most four a cell, the
//      farthest first and each 800 units from the rest, writes the scrap's
//      heading alone, gives ids from 0xE00 to 0xEFF, keeps the id of a row
//      whose scrap has not moved, and prints the table packed. A cell built
//      of the kit is a ruin only when its location, or one it stands in,
//      carries LocSetDwarvenRuin: Markarth's palace is built of it too.
//   S  Measure-NewSeams.js takes --plugins: the five masters, then the
//      file's plugins, no sha256 asked of them, Thornswood-Last.esp left out.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ the plugins --
function sub(t, data) {
  const h = Buffer.alloc(6);
  h.write(t, 0, 'latin1');
  h.writeUInt16LE(data.length, 4);
  return Buffer.concat([h, data]);
}
const z = (s) => Buffer.from(s + '\0', 'latin1');
const u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x >>> 0, i * 4)); return b; };
const f32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
const i16 = (...v) => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeInt16LE(x, i * 2)); return b; };
function rec(t, fid, subs, flags) {
  const data = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(t, 0, 'latin1');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(flags || 0, 8);
  h.writeUInt32LE(fid, 12);
  h.writeUInt16LE(44, 20);
  return Buffer.concat([h, data]);
}
function grup(label, type, kids) {
  const data = Buffer.concat(kids);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'latin1');
  h.writeUInt32LE(data.length + 24, 4);
  if (typeof label === 'string') { h.write(label, 8, 'latin1'); } else { h.writeUInt32LE(label, 8); }
  h.writeInt32LE(type, 12);
  return Buffer.concat([h, data]);
}
function plugin(masters, groups) {
  const head = rec('TES4', 0, [sub('HEDR', Buffer.concat([f32(1.71), u32(0, 0x800)]))]
    .concat(...masters.map(m => [sub('MAST', z(m)), sub('DATA', Buffer.alloc(8))])), 0x1);
  return Buffer.concat([head].concat(groups));
}
// An NPC's ACBS (its flags, level, template flags and added health) and DNAM
// (its skills by place, and the health the Creation Kit worked out).
function acbs(flags, level, template, health) {
  const d = Buffer.alloc(24);
  d.writeUInt32LE(flags, 0); d.writeUInt16LE(level, 8); d.writeUInt16LE(100, 14); d.writeUInt16LE(template, 18); d.writeInt16LE(health, 20);
  return d;
}
function dnam(skills, health) {
  const d = Buffer.alloc(52, 0);
  for (let i = 0; i < 18; i++) { d[i] = skills[i] || 15; }
  d.writeUInt16LE(health, 36);
  return d;
}
function vmadOre(ore) {
  const ws = (s) => { const b = Buffer.alloc(2); b.writeUInt16LE(s.length); return Buffer.concat([b, Buffer.from(s, 'latin1')]); };
  const obj = Buffer.alloc(8); obj.writeUInt16LE(0, 0); obj.writeInt16LE(-1, 2); obj.writeUInt32LE(ore, 4);
  return Buffer.concat([Buffer.from([5, 0, 2, 0, 1, 0]), ws('MineOreScript'), Buffer.from([0]), Buffer.from([1, 0]),
    ws('Ore'), Buffer.from([1, 1]), obj]);
}
const ref = (fid, base, pos, extra, flags) =>
  rec('REFR', fid, [sub('NAME', u32(base))].concat(extra || [], [sub('DATA', f32(...pos, 0, 0, 0.75))]), flags);

const KIT = 0x100, CAVE = 0x101, SCRAP = 0x200, NOTSCRAP = 0x201, INGOT = 0xdb8a2, DOOR = 0x400, VEIN = 0x500;
const WORLD = 0x600, OUTSIDE = 0x601, OUT_DOOR = 0x602, RUIN = 0x700, IN_DOOR = 0x702, SHUT = 0x800;
// A palace built of the same kit a door reaches, whose location is a
// dwelling's, and the ruin's location: a room of it, standing in the ruin.
const TOWN = 0x880, TOWN_DOOR = 0x881, OUT_DOOR2 = 0x603;
const RUIN_SET = 0x130f0, DWELLING = 0x130dc, RUIN_LOC = 0x900, RUIN_ROOM = 0x901, TOWN_LOC = 0x902;
const scrapAt = { 0x720: [100, 0, 0], 0x721: [1000, 0, 0], 0x722: [1200, 0, 0], 0x723: [3000, 0, 0],
                  0x724: [5000, 0, 0], 0x725: [7000, 0, 0], 0x726: [9000, 0, 0], 0x727: [11000, 0, 0] };
function skyrim(moved) {
  const ruinKids = [ref(IN_DOOR, DOOR, [0, 0, 0], [sub('XTEL', Buffer.concat([u32(OUT_DOOR), Buffer.alloc(28)])),
    sub('XLOC', Buffer.concat([Buffer.from([50, 0, 0, 0]), u32(KIT), Buffer.alloc(12)])), sub('XLRT', u32(0x130f7, 0x130f8)),
    sub('XESP', u32(KIT, 1))])];
  for (let i = 0; i < 25; i++) { ruinKids.push(ref(0x740 + i, KIT, [i * 10, 500, 0])); }
  for (const [k, p] of Object.entries(scrapAt)) {
    const fid = Number(k);
    const flags = fid === 0x724 ? 0x800 : fid === 0x727 ? 0x20 : 0;
    ruinKids.push(ref(fid, SCRAP, moved && fid === 0x726 ? [9100, 0, 0] : p, [], flags));
  }
  const townKids = [ref(TOWN_DOOR, DOOR, [0, 0, 0], [sub('XTEL', Buffer.concat([u32(OUT_DOOR2), Buffer.alloc(28)]))]),
                    ref(0x882, SCRAP, [2000, 0, 0]), ref(0x883, SCRAP, [4000, 0, 0])];
  for (let i = 0; i < 25; i++) { townKids.push(ref(0x890 + i, KIT, [i * 10, 500, 0])); }
  const shutKids = [ref(0x810, SCRAP, [0, 0, 0])];
  for (let i = 0; i < 25; i++) { shutKids.push(ref(0x820 + i, KIT, [i * 10, 0, 0])); }
  return plugin([], [
    grup('STAT', 0, [rec('STAT', KIT, [sub('EDID', z('DweHallKit01')), sub('OBND', i16(-10, -10, 0, 10, 10, 20)),
                                         sub('MODL', z('Dungeons\\Dwemer\\Halls\\DweHall01.nif'))]),
                     rec('STAT', CAVE, [sub('EDID', z('CaveRock01')), sub('MODL', z('Dungeons\\Caves\\Rock01.nif'))])]),
    grup('MISC', 0, [rec('MISC', SCRAP, [sub('EDID', z('DwarvenScrapTest')), sub('FULL', z('Test Plate')),
                                          sub('MODL', z('Clutter\\Dwemer\\ScrapTest.nif')), sub('DATA', Buffer.concat([u32(25), f32(10)]))]),
                     rec('MISC', NOTSCRAP, [sub('EDID', z('OreTest')), sub('DATA', Buffer.concat([u32(40), f32(1)]))]),
                     rec('MISC', INGOT, [sub('EDID', z('IngotDwarven')), sub('DATA', Buffer.concat([u32(30), f32(1)]))])]),
    grup('DOOR', 0, [rec('DOOR', DOOR, [sub('EDID', z('DoorTest'))])]),
    grup('ARMO', 0, [rec('ARMO', 0x310, [sub('EDID', z('AmuletTest')), sub('EITM', u32(0x311))])]),
    grup('ENCH', 0, [rec('ENCH', 0x311, [sub('EDID', z('AmuletTestEnch')), sub('EFID', u32(0x312))])]),
    grup('MGEF', 0, [rec('MGEF', 0x312, [sub('EDID', z('AmuletTestEffect')),
                                         sub('DATA', Buffer.concat([u32(0), f32(5), Buffer.alloc(56), u32(1, 0xffffffff)]))])]),
    // #9772: a projectile of each kind #8569 asks about. DATA: flags, type,
    // gravity, speed, range, then the rest of its 92 bytes.
    grup('PROJ', 0, [rec('PROJ', 0x950, [sub('EDID', z('SpearProjTestArrow')),
                       sub('DATA', Buffer.concat([Buffer.from([0x40, 0x01, 0x40, 0x00]), f32(0.25, 3500, 12000), Buffer.alloc(76)]))]),
                     rec('PROJ', 0x951, [sub('EDID', z('SpearProjTestMissile')),
                       sub('DATA', Buffer.concat([Buffer.from([0x00, 0x00, 0x01, 0x00]), f32(0, 1800, 6000), Buffer.alloc(76)]))])]),
    // #9672: a magic effect that gives a perk while it lasts, and the perk,
    // whose Activate entry opens a lock of level 50 or less.
    grup('MGEF', 0, [rec('MGEF', 0x960, [sub('EDID', z('UnlockTestEffect')),
                       sub('DATA', (() => { const d = Buffer.alloc(152); d.writeUInt32LE(16, 64); d.writeInt32LE(-1, 68); d.writeUInt32LE(0x961, 136); return d; })()),
                       sub('DNAM', z('Opens a lock of Adept or lower.'))])]),
    grup('PERK', 0, [rec('PERK', 0x961, [sub('EDID', z('UnlockTestPerk')), sub('PRKE', Buffer.from([2, 0, 0])),
                       sub('DATA', Buffer.from([0x25, 0x03, 0x01])), sub('PRKC', Buffer.from([1])),
                       sub('CTDA', (() => { const d = Buffer.alloc(32); d[0] = 5 << 5; d.writeFloatLE(50, 4); d.writeUInt16LE(65, 8); return d; })()),
                       sub('EPFT', Buffer.from([4]))])]),
    // #4672: a writing chair, whose marker fields say how it is sat in.
    grup('FURN', 0, [rec('FURN', 0x970, [sub('EDID', z('ChairTestWriting')), sub('MODL', z('Furniture\\Common\\CommonChair01.nif')),
                       sub('FNAM', Buffer.from([0x00, 0x00])), sub('MNAM', u32(0x1)), sub('WBDT', Buffer.from([0x00, 0xff])),
                       sub('FNPR', Buffer.from([0x01, 0x00, 0x0d, 0x00]))])]),
    // #9800: a hagraven that holds a spot takes all but its AI from the plain
    // one, which stands on its own; a spot's head draws from a list; and the
    // race they hit with.
    grup('NPC_', 0, [
      rec('NPC_', 0x980, [sub('EDID', z('HagTestPlain')), sub('ACBS', acbs(0x10, 20, 0, 150)), sub('SNAM', Buffer.concat([u32(0x985), Buffer.from([1, 0, 0, 0])])),
        sub('RNAM', u32(0x984)), sub('SPLO', u32(0x311)), sub('DNAM', dnam({ 0: 45, 14: 60 }, 300))]),
      rec('NPC_', 0x981, [sub('EDID', z('HagTestHoldsSpot')), sub('ACBS', acbs(0, 1, 0x1183, 0)), sub('TPLT', u32(0x980)), sub('RNAM', u32(0x984))]),
      rec('NPC_', 0x982, [sub('EDID', z('HagTestSpotHead')), sub('ACBS', acbs(0, 1, 0x1, 0)), sub('TPLT', u32(0x983)), sub('RNAM', u32(0x984))]),
      rec('NPC_', 0x986, [sub('EDID', z('HagTestAmbush')), sub('ACBS', acbs(0, 1, 0x3, 0)), sub('TPLT', u32(0x982)), sub('RNAM', u32(0x984))])]),
    grup('LVLN', 0, [rec('LVLN', 0x983, [sub('EDID', z('LCharHagTest')), sub('LVLO', Buffer.concat([u32(1, 0x980), u32(1)]))])]),
    grup('FACT', 0, [rec('FACT', 0x985, [sub('EDID', z('HagTestFaction'))])]),
    grup('RACE', 0, [rec('RACE', 0x984, [sub('EDID', z('HagTestRace')),
      sub('DATA', (() => { const d = Buffer.alloc(164); d.writeFloatLE(1.1, 16); d.writeFloatLE(1.05, 20); d.writeFloatLE(50, 36); d.writeFloatLE(20, 96); d.writeFloatLE(110, 100); return d; })()),
      sub('ATKD', Buffer.concat([f32(1.5, 1), u32(0, 0x4), Buffer.alloc(28)])), sub('ATKE', z('attackPowerStart_Claw')),
      sub('ATKD', Buffer.concat([f32(1, 0.5), u32(0x311, 0), Buffer.alloc(28)])), sub('ATKE', z('attackStart_Claw'))])]),
    grup('KYWD', 0, [rec('KYWD', RUIN_SET, [sub('EDID', z('LocSetDwarvenRuin'))]),
                     rec('KYWD', DWELLING, [sub('EDID', z('LocTypeDwelling'))])]),
    grup('LCTN', 0, [rec('LCTN', RUIN_LOC, [sub('EDID', z('DweRuinTestLocation')), sub('KSIZ', u32(1)), sub('KWDA', u32(RUIN_SET))]),
                     rec('LCTN', RUIN_ROOM, [sub('EDID', z('DweRuinTestRoomLocation')), sub('PNAM', u32(RUIN_LOC))]),
                     rec('LCTN', TOWN_LOC, [sub('EDID', z('DwePalaceTestLocation')), sub('KSIZ', u32(1)), sub('KWDA', u32(DWELLING))])]),
    grup('ACTI', 0, [rec('ACTI', VEIN, [sub('EDID', z('MineOreTest01')), sub('VMAD', vmadOre(NOTSCRAP)),
                                         sub('MODL', z('Landscape\\Mining\\Vein01.nif'))])]),
    grup('COBJ', 0, [rec('COBJ', 0x300, [sub('EDID', z('RecipeIngotDwarvenScrapTest')), sub('COCT', u32(1)),
                                          sub('CNTO', u32(SCRAP, 2)),
                                          sub('CTDA', Buffer.concat([Buffer.from([3 << 5, 0, 0, 0]), f32(2), Buffer.from([47, 0, 0, 0]), u32(SCRAP, 0, 0, 0, 0)])),
                                          sub('CNAM', u32(INGOT)), sub('NAM1', Buffer.from([1, 0]))])]),
    grup('CELL', 0, [
      rec('CELL', RUIN, [sub('EDID', z('DweRuinTest')), sub('DATA', Buffer.from([1, 0])), sub('XLCN', u32(RUIN_ROOM))]),
      grup(RUIN, 6, [grup(RUIN, 9, ruinKids)]),
      rec('CELL', TOWN, [sub('EDID', z('DwePalaceTest')), sub('DATA', Buffer.from([1, 0])), sub('XLCN', u32(TOWN_LOC))]),
      grup(TOWN, 6, [grup(TOWN, 9, townKids)]),
      rec('CELL', SHUT, [sub('EDID', z('DweShutTest')), sub('DATA', Buffer.from([1, 0]))]),
      grup(SHUT, 6, [grup(SHUT, 9, shutKids)]),
    ]),
    grup('WRLD', 0, [
      rec('WRLD', WORLD, [sub('EDID', z('TestWorld'))]),
      grup(WORLD, 1, [rec('CELL', OUTSIDE, [sub('DATA', Buffer.from([0, 0]))]),
                      grup(OUTSIDE, 6, [grup(OUTSIDE, 9, [ref(OUT_DOOR, DOOR, [0, 0, 0],
                        [sub('XTEL', Buffer.concat([u32(IN_DOOR), f32(1.5, -2.25, 64, 0, 0, 3.1415927)]))]),
                        ref(OUT_DOOR2, DOOR, [50, 0, 0], [sub('XTEL', Buffer.concat([u32(TOWN_DOOR), Buffer.alloc(28)]))])])])]),
    ]),
  ]);
}
// A later plugin that makes the scrap a test plate of its own name.
function later() {
  return plugin(['Skyrim.esm'], [grup('MISC', 0, [rec('MISC', SCRAP, [sub('EDID', z('DwarvenScrapTest')),
    sub('FULL', z('Later Plate')), sub('MODL', z('Clutter\\Dwemer\\ScrapLater.nif')), sub('DATA', Buffer.concat([u32(30), f32(9)]))])])]);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'test-8415-'));
function lay(dir, moved) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'Skyrim.esm'), skyrim(moved));
  for (const m of ['Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']) {
    fs.writeFileSync(path.join(dir, m), plugin(['Skyrim.esm'], []));
  }
  fs.writeFileSync(path.join(dir, 'Later.esp'), later());
  fs.writeFileSync(path.join(dir, 'Thornswood-Last.esp'), Buffer.from('not a plugin'));
  const txt = path.join(dir, 'plugins.txt');
  fs.writeFileSync(txt, '*Later.esp\n*Thornswood-Last.esp\n');
  return txt;
}
function node(args) {
  return spawnSync(process.execPath, args, { encoding: 'utf8', cwd: ROOT, maxBuffer: 1 << 26 });
}

try {
  const data = path.join(work, 'Data');
  const txt = lay(data, false);

  // ---------------------------------------------------------------- R --
  const R = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt,
                  '--edids', 'dwarvenscrap*,MineOreTest01,RecipeIngot*,Nothing*,AmuletTest*']);
  const out = R.stdout;
  yes('R1 it reads the five masters and the plugins.txt plugins, not Thornswood-Last.esp, and exits 0',
    R.status === 0 && /read 6 plugin\(s\), Skyrim\.esm to Later\.esp/.test(out) && !/Thornswood-Last/.test(out));
  yes('R2 a record is printed as the last plugin to carry it has it',
    /MISC 200:Skyrim\.esm DwarvenScrapTest  won by Later\.esp \(also in Skyrim\.esm\)/.test(out) &&
    /FULL Later Plate/.test(out) && /MODL Clutter\\Dwemer\\ScrapLater\.nif/.test(out) && /DATA value 30, weight 9/.test(out));
  yes('R3 a script\'s object property names the record it points at',
    /script MineOreScript/.test(out) && /Ore \(type 1\) = 201:Skyrim\.esm MISC OreTest/.test(out) && /VMAD hex /.test(out));
  yes('R4 a recipe\'s inputs, output and count, each record named',
    /CNTO 2 x 200:Skyrim\.esm MISC DwarvenScrapTest/.test(out) && /CNAM db8a2:Skyrim\.esm MISC IngotDwarven/.test(out) &&
    /NAM1 makes 1/.test(out));
  yes('R4 a recipe\'s condition, its function named and the record it asks about named',
    /CTDA GetItemCount \(47\) 200:Skyrim\.esm MISC DwarvenScrapTest, 0 >= 2, run on 0/.test(out));
  yes('R4 an item\'s enchantment is named, and an effect says it is a script',
    /EITM 311:Skyrim\.esm ENCH AmuletTestEnch/.test(out) && /EFID 312:Skyrim\.esm MGEF AmuletTestEffect/.test(out) &&
    /DATA archetype 1 \(a script\), actor value -1, base cost 5/.test(out));
  yes('R5 a pattern matches the whole editor id, without case, and one that matches nothing says 0',
    /== dwarvenscrap\*: 1 record\(s\)/.test(out) && /== Nothing\*: 0 record\(s\)/.test(out) && !/IngotDwarven  won/.test(out));
  yes('R6 the subrecords are listed in order with their sizes', /subrecords EDID:\d+ FULL:\d+ MODL:\d+ DATA:8/.test(out));
  // A room (#8854): its references, a door's teleport, lock, ref types and
  // parent, and the door on the other side, wherever it stands.
  const room = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt, '--edids', 'dweruintest']).stdout;
  yes('R8 a pattern that names a room prints the room and every reference in it',
    /== dweruintest: 1 room\(s\)/.test(room) && /CELL 700:Skyrim\.esm DweRuinTest  won by Skyrim\.esm  34 reference\(s\)/.test(room) &&
    /REFR 740:Skyrim\.esm 100:Skyrim\.esm STAT DweHallKit01  by Skyrim\.esm  at 0 500 0 rot 0 0 0\.75/.test(room));
  yes('R8 a door says where it leads, its lock, its ref types and its enable parent',
    /REFR 702:Skyrim\.esm 400:Skyrim\.esm DOOR DoorTest .*teleport to 602:Skyrim\.esm \(not in the load order\) at 0 0 0 rot 0 0 0  lock level 50 key 100:Skyrim\.esm STAT DweHallKit01  ref types 130f7:Skyrim\.esm \(not in the load order\); 130f8:Skyrim\.esm \(not in the load order\)  enable parent 100:Skyrim\.esm STAT DweHallKit01 \(opposite\)/.test(room));
  yes('R8 the door on the other side is printed too, with its own teleport, the floats as the plugin holds them',
    /the other side of 702:Skyrim\.esm, in 601:skyrim\.esm:/.test(room) &&
    /REFR 602:Skyrim\.esm 400:Skyrim\.esm DOOR DoorTest .*teleport to 702:Skyrim\.esm \(not in the load order\) at 1\.5 -2\.25 64 rot 0 0 3\.1415927410125732/.test(room));
  yes('R8 a deleted or disabled reference in the room says so',
    /REFR 727:Skyrim\.esm .* deleted/.test(room) && /REFR 724:Skyrim\.esm .* starts disabled/.test(room));
  const bad = node(['scripts/dev/List-Records.js', '--data', data, '--edids', 'a.b']);
  yes('R7 a pattern of anything but letters, digits, _ and * is refused', bad.status !== 0 && /STOP\./.test(bad.stdout));
  // #9772: a projectile says its type by name, so whether it sticks like an
  // arrow can be read through the gate (#8569).
  const proj = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt, '--edids', 'SpearProjTest*']).stdout;
  yes('R9 a projectile prints its type by name, its flags, and its gravity, speed and range',
    /PROJ 950:Skyrim\.esm SpearProjTestArrow[\s\S]*?  DATA type Arrow \(0x40\), flags 0x140, gravity 0\.25, speed 3500, range 12000/.test(proj) &&
    /PROJ 951:Skyrim\.esm SpearProjTestMissile[\s\S]*?  DATA type Missile \(0x1\), flags 0x0, gravity 0, speed 1800, range 6000/.test(proj));

  // #9672: the perk an effect gives and its description, and a perk's
  // entries with their conditions, so a lock spell's reach can be read.
  const eff = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt, '--edids', 'UnlockTest*']).stdout;
  yes('R10 a magic effect prints the perk it gives and its description',
    /MGEF 960:Skyrim\.esm UnlockTestEffect[\s\S]*?  DATA archetype 16, actor value -1, base cost 0, perk 961:Skyrim\.esm PERK UnlockTestPerk/.test(eff) &&
    /  DNAM Opens a lock of Adept or lower\./.test(eff));
  yes('R10 a perk prints its entry, its entry point, each tab and condition, and what its data is',
    /PERK 961:Skyrim\.esm UnlockTestPerk[\s\S]*?  PRKE type 2, rank 0, priority 0/.test(eff) &&
    /  DATA entry point 37, function 3, conditions 1/.test(eff) && /  PRKC tab 1/.test(eff) &&
    /  CTDA GetLockLevel \(65\) 0, 0 <= 50, run on 0/.test(eff) && /  EPFT 4/.test(eff));

  // #4672: a piece of furniture prints its marker fields as the plugin holds them.
  const chair = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt, '--edids', 'ChairTest*']).stdout;
  yes('R11 a piece of furniture prints its flags, markers, workbench and marker entries in hex',
    /FURN 970:Skyrim\.esm ChairTestWriting[\s\S]*?  FNAM 0000\n  MNAM 01000000\n  WBDT 00ff\n  FNPR 01000d00/.test(chair));

  // #9800: what an NPC is and where it comes from, and what its race hits with.
  const hag = node(['scripts/dev/List-Records.js', '--data', data, '--plugins', txt, '--edids', 'HagTest*']).stdout;
  yes('R12 an NPC prints its flags, level, added health, race, faction, spell and skills',
    /NPC_ 980:Skyrim\.esm HagTestPlain[\s\S]*?  ACBS flags 0x10 \(auto-calc stats\), level 20 \(0 to 0\), adds health 150, magicka 0, stamina 0, speed 100, template flags 0x0\n  SNAM rank 1 in 985:Skyrim\.esm FACT HagTestFaction\n  RNAM 984:Skyrim\.esm RACE HagTestRace\n  SPLO 311:Skyrim\.esm ENCH AmuletTestEnch\n  DNAM One-Handed 45, Two-Handed 15,[^\n]*Destruction 60[^\n]*; health 300,/.test(hag));
  yes('R12 an NPC of its own says so, and one that takes from it names it and what it takes',
    /NPC_ 980:Skyrim\.esm[\s\S]*?  template chain: none, it is its own\n/.test(hag) &&
    /NPC_ 981:Skyrim\.esm HagTestHoldsSpot[\s\S]*?  template chain: 980:Skyrim\.esm NPC_ HagTestPlain \(takes Traits, Stats, Base Data, Inventory, Keywords\)\n/.test(hag));
  yes('R12 a chain that ends in a levelled list says it is drawn, through another NPC too',
    /NPC_ 986:Skyrim\.esm HagTestAmbush[\s\S]*?  template chain: 982:Skyrim\.esm NPC_ HagTestSpotHead \(takes Traits, Stats\); then 983:Skyrim\.esm LVLN LCharHagTest \(takes Traits\), a levelled list: drawn\n/.test(hag));
  yes('R12 a race prints its health, unarmed damage and reach, and each attack with its multiplier and flags',
    /RACE 984:Skyrim\.esm HagTestRace[\s\S]*?  DATA starts with health 50, magicka 0, stamina 0; unarmed damage 20, reach 110; height 1\.1 male, 1\.05 female/.test(hag) &&
    /  ATKD attackPowerStart_Claw: blow x 1\.5, chance 1 \(power\)\n  ATKD attackStart_Claw: blow x 1, chance 0\.5, casts 311:Skyrim\.esm ENCH AmuletTestEnch\n/.test(hag));

  // ---------------------------------------------------------------- W --
  const table = path.join(work, 'wreckage.json');
  const W = node(['scripts/dev/Measure-DwemerWreckage.js', '--data', data, '--plugins', txt, '--out', table, '--pack', '--table', path.join(work, 'none.json')]);
  const t = W.status === 0 ? JSON.parse(fs.readFileSync(table, 'utf8')) : { wreckage: [], scrap: [] };
  yes('W1 it runs and finds the scrap in the ingot\'s recipe, and nothing else',
    W.status === 0 && t.scrap.length === 1 && t.scrap[0].item === '200:skyrim.esm' && t.scrap[0].editorId === 'DwarvenScrapTest');
  yes('W2 only the ruin a door reaches is taken', /Dwemer ruins a person can walk into: 1/.test(W.stdout) &&
    t.wreckage.every(r => r.cell === '700:Skyrim.esm'));
  const froms = t.wreckage.map(r => r.from);
  yes('W3 scrap beside a door, switched off or deleted is never a place',
    !froms.includes('720:Skyrim.esm') && !froms.includes('724:Skyrim.esm') && !froms.includes('727:Skyrim.esm'));
  yes('W4 four a cell, the farthest first, each 800 units from the rest (' + froms.join(', ') + ')',
    JSON.stringify(froms) === JSON.stringify(['721:Skyrim.esm', '726:Skyrim.esm', '723:Skyrim.esm', '725:Skyrim.esm']));
  yes('W5 each stands where its scrap lay, turned about the vertical only',
    t.wreckage.every(r => JSON.stringify(r.pos) === JSON.stringify(r.fromAt) && r.rot[0] === 0 && r.rot[1] === 0 && r.rot[2] === 0.75));
  yes('W6 new ids from 0x200000, in order, and the table says which it gives (#10186)',
    JSON.stringify(t.wreckage.map(r => r.id)) === JSON.stringify([0x200000, 0x200001, 0x200002, 0x200003]) &&
    !!t.rules && JSON.stringify(t.rules.ids) === JSON.stringify([0x200000, 0x2FFFFF]));
  yes('W9 a cell of the Dwemer kit whose location is no Dwarven ruin\'s (a palace, a dwelling) takes none, and is counted',
    /not a Dwemer ruin's location, so left out: 1/.test(W.stdout) && !t.wreckage.some(r => r.cell === '880:Skyrim.esm'));
  const packed = /----- dwemer-wreckage\.json, gzip, base64 -----\n([\s\S]*?)\n----- end -----/.exec(W.stdout);
  yes('W7 --pack prints the same table, gzipped in base64',
    !!packed && zlib.gunzipSync(Buffer.from(packed[1].replace(/\n/g, ''), 'base64')).toString('utf8') === fs.readFileSync(table, 'utf8'));
  // Measured again with the scrap at 726 moved: its id goes, the others stay.
  const moved = path.join(work, 'Moved');
  const txt2 = lay(moved, true);
  // The first two have ids from before #10186, and keep them the same way.
  const before = path.join(work, 'before.json');
  t.wreckage.slice(0, 2).forEach((r, i) => { r.id = 0xE00 + i; });
  fs.writeFileSync(before, JSON.stringify(t));
  const again = path.join(work, 'again.json');
  const W2 = node(['scripts/dev/Measure-DwemerWreckage.js', '--data', moved, '--plugins', txt2, '--table', before, '--out', again]);
  const t2 = W2.status === 0 ? JSON.parse(fs.readFileSync(again, 'utf8')) : { wreckage: [], retired: [] };
  const idOf = (tb, from) => (tb.wreckage.find(r => r.from === from) || {}).id;
  yes('W8 a row whose scrap has not moved keeps its id; a moved one takes a new id and its old one is retired',
    W2.status === 0 && idOf(t2, '721:Skyrim.esm') === 0xE00 && idOf(t2, '723:Skyrim.esm') === 0x200002 &&
    idOf(t2, '725:Skyrim.esm') === 0x200003 && idOf(t2, '726:Skyrim.esm') === 0x200000 && t2.retired.includes(0xE01));

  // ---------------------------------------------------------------- S --
  const seams = require(path.join(ROOT, 'scripts', 'dev', 'Measure-NewSeams.js'));
  const order = seams.serverOrder(txt);
  yes('S1 --plugins: the five masters, then the file\'s plugins, none held to a sha256',
    JSON.stringify(order.map(r => r.name)) === JSON.stringify(['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm',
      'Dragonborn.esm', 'Later.esp', 'Thornswood-Last.esp']) && order.every(r => r.sha256 === null));
  const pl = seams.readPlugins(data, order);
  yes('S2 and the reader takes them without a sha256 and leaves Thornswood-Last.esp out',
    pl.length === 6 && !pl.some(p => /Thornswood-Last/.test(p.name)));
  const S = node(['scripts/dev/Measure-NewSeams.js', '--data', data, '--plugins', txt]);
  yes('S3 Measure-NewSeams.js runs with --plugins and writes nothing', S.status === 0 && !/wrote /.test(S.stdout));
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
if (fail) { process.exitCode = 1; }
