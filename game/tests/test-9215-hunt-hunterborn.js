// test-9215-hunt-hunterborn.js
//
// #9215. scripts/dev/Build-HuntTable.ps1 reads Hunterborn.esp's lists of what
// each animal gives (its parts in three tiers, its bones, its pelts worst to
// best and the carcass it becomes) and joins each body in the hunt table to
// one of its animals, by the game's own items the animal's lists hold and the
// body gives. This runs a copy of the builder against a small Data folder made
// here: a wolf and an ice wolf (told apart by their pelts), a bull and a cow
// elk (the same hide, told apart by the antlers), two mudcrabs that give the
// same chitin (a tie, so neither is joined) and a fox Hunterborn has no lists
// for. It also shows a build without Hunterborn.esp, and one whose three lists
// disagree on how many animals there are, stop the run with the table left as
// it was. Nothing outside a temporary folder is written.
const REPO_DIR = require("path").join(__dirname, "..", "..");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log("PASS  " + what); }
  else { fail++; console.log("FAIL  " + what); }
}

const script = fs.readFileSync(path.join(REPO_DIR, "scripts", "dev", "Build-HuntTable.ps1"), "utf8");

// ---- plugin records ------------------------------------------------------------
function sub(tag, body) {
  const h = Buffer.alloc(6); h.write(tag, 0, "ascii"); h.writeUInt16LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function rec(tag, fid, subs) {
  const body = Buffer.concat(subs);
  const h = Buffer.alloc(24); h.write(tag, 0, "ascii"); h.writeUInt32LE(body.length, 4); h.writeUInt32LE(fid >>> 0, 12);
  return Buffer.concat([h, body]);
}
function grup(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24); h.write("GRUP", 0, "ascii"); h.writeUInt32LE(body.length + 24, 4); h.write(label, 8, "ascii");
  return Buffer.concat([h, body]);
}
function z(s) { return Buffer.from(s + "\0", "ascii"); }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function header(masters) {
  const hedr = Buffer.alloc(12); hedr.writeFloatLE(1.7, 0);
  const subs = [sub("HEDR", hedr)];
  for (const m of masters || []) { subs.push(sub("MAST", z(m)), sub("DATA", Buffer.alloc(8))); }
  return rec("TES4", 0, subs);
}
function npc(fid, edid, race, inam) {
  return rec("NPC_", fid, [sub("EDID", z(edid)), sub("ACBS", Buffer.alloc(24)), sub("INAM", u32(inam)),
    sub("RNAM", u32(race)), sub("CNAM", u32(0x900))]);
}
// [form id, count] pairs, or bare form ids for one of each
function lvl(fid, edid, entries) {
  const subs = [sub("EDID", z(edid)), sub("LVLD", Buffer.from([0]))];
  for (const e of entries) {
    const id = Array.isArray(e) ? e[0] : e, n = Array.isArray(e) ? e[1] : 1;
    const o = Buffer.alloc(12); o.writeUInt16LE(1, 0); o.writeUInt32LE(id >>> 0, 4); o.writeUInt16LE(n, 8);
    subs.push(sub("LVLO", o));
  }
  return rec("LVLI", fid, subs);
}
function item(tag, fid, edid, name, value) {
  const d = Buffer.alloc(8); d.writeUInt32LE(value, 0); d.writeFloatLE(0.5, 4);
  return rec(tag, fid, [sub("EDID", z(edid)), sub("FULL", z(name)), sub("DATA", d)]);
}
function flst(fid, edid, entries) {
  return rec("FLST", fid, [sub("EDID", z(edid))].concat(entries.map(function (e) { return sub("LNAM", u32(e)); })));
}
function race(fid, edid, name, kws) {
  return rec("RACE", fid, [sub("EDID", z(edid)), sub("FULL", z(name)), sub("KWDA", Buffer.concat(kws.map(u32)))]);
}

// Skyrim.esm: the game's animals and their own death items
const K_ANIMAL = 0x100, K_NPC = 0x101;
const R_WOLF = 0x200, R_ELK = 0x201, R_CRAB = 0x202, R_FOX = 0x203;
const WOLF_PELT = 0x300, ICE_PELT = 0x301, ELK_HIDE = 0x302, ANTLERS = 0x303, VENISON = 0x304, CHITIN = 0x305, FOX_PELT = 0x306;
const GHOST_SPELLS = ["GhostAbility", "GhostAbilityFire", "GhostAbilityFireNoAlpha", "GhostAbilityFrost",
  "GhostAbilityNew", "GhostAbilityStorm", "GhostAbilityViolet"];
const D = { wolf: 0x400, ice: 0x401, bull: 0x402, cow: 0x403, crab1: 0x404, crab2: 0x405, fox: 0x406 };
const N = { wolf: 0x500, ice: 0x501, bull: 0x502, cow: 0x503, crab1: 0x504, crab2: 0x505, fox: 0x506 };
function skyrim() {
  return Buffer.concat([header(),
    grup("KYWD", [rec("KYWD", K_ANIMAL, [sub("EDID", z("ActorTypeAnimal"))]), rec("KYWD", K_NPC, [sub("EDID", z("ActorTypeNPC"))])]),
    // what the builder's own knobs name, which a build has to carry
    grup("SPEL", GHOST_SPELLS.map(function (s, i) { return rec("SPEL", 0x600 + i, [sub("EDID", z(s))]); })),
    grup("RACE", [race(R_WOLF, "WolfRace", "Wolf", [K_ANIMAL]), race(R_ELK, "ElkRace", "Elk", [K_ANIMAL]),
      race(R_CRAB, "MudcrabRace", "Mudcrab", [K_ANIMAL]), race(R_FOX, "FoxRace", "Fox", [K_ANIMAL]),
      race(0x204, "C06WolfSpiritRace", "Wolf", [K_ANIMAL])]
      // the races BODY_EXTRAS names (#9760), which a run stops without
      .concat(["TrollRace", "TrollFrostRace", "DLC1TrollRaceArmored", "DLC1TrollFrostRaceArmored", "ChickenRace"]
        .map(function (r, i) { return race(0x210 + i, r, r, [K_ANIMAL]); }))),
    grup("INGR", [item("INGR", WOLF_PELT, "WolfPelt", "Wolf Pelt", 10), item("INGR", ICE_PELT, "IceWolfPelt", "Ice Wolf Pelt", 15),
      item("INGR", ELK_HIDE, "ElkHide", "Elk Hide", 10), item("INGR", ANTLERS, "LargeAntlers", "Large Antlers", 10),
      item("INGR", VENISON, "Venison", "Venison", 4), item("INGR", CHITIN, "MudcrabChitin", "Mudcrab Chitin", 2),
      item("INGR", FOX_PELT, "FoxPelt", "Fox Pelt", 8), item("INGR", 0x310, "HawkFeathers", "Hawk Feathers", 15)]),
    grup("MISC", [item("MISC", 0x311, "BoneTrollSkull01", "Troll Skull", 0)]),
    grup("LVLI", [lvl(D.wolf, "DeathItemWolf", [WOLF_PELT]), lvl(D.ice, "DeathItemIceWolf", [ICE_PELT]),
      lvl(D.bull, "DeathItemElkMale", [ELK_HIDE, ANTLERS, VENISON]), lvl(D.cow, "DeathItemElkFemale", [ELK_HIDE, VENISON]),
      lvl(D.crab1, "DeathItemMudcrab01", [CHITIN]), lvl(D.crab2, "DeathItemMudcrab02", [[CHITIN, 2]]),
      lvl(D.fox, "DeathItemFox", [FOX_PELT]), lvl(0x407, "DeathItemGhost", [VENISON])]),
    grup("NPC_", [npc(N.wolf, "TestWolf", R_WOLF, D.wolf), npc(N.ice, "TestIceWolf", R_WOLF, D.ice),
      npc(N.bull, "TestElkMale", R_ELK, D.bull), npc(N.cow, "TestElkFemale", R_ELK, D.cow),
      npc(N.crab1, "TestMudcrab01", R_CRAB, D.crab1), npc(N.crab2, "TestMudcrab02", R_CRAB, D.crab2),
      npc(N.fox, "TestFox", R_FOX, D.fox)])]);
}

// Hunterborn.esp, whose one master is Skyrim.esm, so its own records carry
// index 1 in their top byte.
const H = function (n) { return 0x01000000 + n; };
const ANIMALS = ["Wolf", "WolfIce", "ElkMale", "ElkFemale", "MudCrab01", "MudCrab02"];
function hunterborn(opts) {
  const items = [], lists = [], forms = [];
  const tooth = H(0x10), claw = H(0x11), heart = H(0x12), eye = H(0x13), bone = H(0x14);
  items.push(item("INGR", tooth, "_DS_CanineTooth", "Canine Tooth", 3), item("INGR", claw, "_DS_WolfClaws", "Wolf Claws", 4),
    item("INGR", heart, "_DS_WolfHeart", "Wolf Heart", 8), item("INGR", eye, "_DS_ElkEye", "Elk Eye", 3),
    item("MISC", bone, "_DS_AnimalBone_Small", "Animal Bone, Small", 2));
  const matsLists = [], peltLists = [], carcasses = [];
  ANIMALS.forEach(function (a, i) {
    const base = 0x100 + i * 0x20;
    const p0 = H(base), p2 = H(base + 1), carcass = H(base + 2);
    const peltName = /^Elk/.test(a) ? "Elk" : a;
    items.push(item("MISC", p0, "_DS_Pelt_" + a + "_00", peltName + " Pelt (Poor)", 5),
      item("MISC", p2, "_DS_Pelt_" + a + "_02", peltName + " Pelt (Fine)", 20),
      item("MISC", carcass, "_DS_CarcassFresh_" + a, a + " Carcass", 15));
    const game = { Wolf: WOLF_PELT, WolfIce: ICE_PELT, ElkMale: ELK_HIDE, ElkFemale: ELK_HIDE }[a];
    let tiers;
    if (/^Wolf/.test(a)) { tiers = [[tooth], [tooth, claw], [[tooth, 2], [claw, 2], heart]]; }
    else if (a === "ElkMale") { tiers = [[ANTLERS], [ANTLERS, eye], [[ANTLERS, 2], [eye, 2]]]; }
    else if (a === "ElkFemale") { tiers = [[eye], [eye], [[eye, 2]]]; }
    else { tiers = [[CHITIN], [CHITIN], [[CHITIN, 2]]]; }
    const li = tiers.map(function (t, n) { return H(base + 3 + n); });
    tiers.forEach(function (t, n) { lists.push(lvl(li[n], "_DS_LI_Mats_" + a + "_0" + n, t)); });
    const liBones = H(base + 6);
    lists.push(lvl(liBones, "_DS_LI_Mats_" + a + "_03", [bone]));
    const fm = H(base + 7), fp = H(base + 8);
    forms.push(flst(fm, "_DS_FL_Mats_" + a, li.concat([liBones])));
    forms.push(flst(fp, "_DS_FL_Pelts" + a, game ? [p0, game, p2] : []));
    matsLists.push(fm); peltLists.push(fp); carcasses.push(carcass);
  });
  if (opts.shortPelts) { peltLists.pop(); }
  forms.push(flst(H(0x900), "_DS_FL_Mats__Lists", matsLists), flst(H(0x901), "_DS_FL_PeltLists", peltLists),
    flst(H(0x902), "_DS_FL_CarcassObjects", carcasses));
  return Buffer.concat([header(["Skyrim.esm"]), grup("INGR", items.filter(function (b) { return b.toString("ascii", 0, 4) === "INGR"; })),
    grup("MISC", items.filter(function (b) { return b.toString("ascii", 0, 4) === "MISC"; })),
    grup("LVLI", lists), grup("FLST", forms)]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tw-9215-"));
try {
  function buildData(dir, opts) {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "Skyrim.esm"), skyrim());
    ["Update.esm", "Dawnguard.esm", "HearthFires.esm"].forEach(function (m) { fs.writeFileSync(path.join(dir, m), header()); });
    // LEFT_OUT names DLC2EncNetchTest, so Dragonborn.esm carries it
    fs.writeFileSync(path.join(dir, "Dragonborn.esm"), Buffer.concat([header(["Skyrim.esm"]),
      grup("NPC_", [npc(0x0102173b, "DLC2EncNetchTest", R_CRAB, D.crab1)])]));
    if (!opts.noHunterborn) { fs.writeFileSync(path.join(dir, "Hunterborn.esp"), hunterborn(opts)); }
  }
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "scripts", "dev"), { recursive: true });
  fs.mkdirSync(path.join(repo, "game", "data"), { recursive: true });
  fs.mkdirSync(path.join(repo, "records"), { recursive: true });
  const ps1 = path.join(repo, "scripts", "dev", "Build-HuntTable.ps1");
  fs.writeFileSync(ps1, script);
  ["OwnPlugins.ps1", "GamemodeTables.ps1"].forEach(function (n) {
    fs.copyFileSync(path.join(REPO_DIR, "scripts", "dev", n), path.join(repo, "scripts", "dev", n));
  });
  fs.copyFileSync(path.join(REPO_DIR, "records", "update-creation-club.json"), path.join(repo, "records", "update-creation-club.json"));
  const gm = path.join(repo, "game", "gamemode-tables", "HUNTS_BY_BASE.json");
  const out = path.join(repo, "game", "data", "hunts.json");
  function build(data, withHb) {
    const txt = path.join(tmp, "plugins-" + path.basename(data) + ".txt");
    fs.writeFileSync(txt, "# Automatically generated by Vortex\r\n" + (withHb ? "*Hunterborn.esp\r\n" : ""));
    const r = cp.spawnSync("pwsh", ["-NoProfile", "-File", ps1, "-Data", data, "-PluginList", txt, "-Out", out],
      { encoding: "utf8", timeout: 170000 });
    return { code: r.status, out: String(r.stdout || "") + String(r.stderr || "") };
  }
  function failures(r) { return r.out.split("\n").filter(function (l) { return /FAIL|rror|line \d/.test(l); }).slice(0, 20).join("\n") || r.out.split("\n").slice(-30).join("\n"); }

  const ver = cp.spawnSync("pwsh", ["--version"], { encoding: "utf8" });
  yes("pwsh is on this machine, so the hunt builder can be run", !ver.error && ver.status === 0);
  if (!ver.error && ver.status === 0) {
    const data = path.join(tmp, "Data");
    buildData(data, {});
    const r = build(data, true);
    yes("a run with Hunterborn.esp in the load order writes the table (exit " + r.code + ")", r.code === 0);
    if (r.code !== 0) { console.log(failures(r)); }
    let doc = null, gt = null;
    try { doc = JSON.parse(fs.readFileSync(out, "utf8")); } catch (e) { doc = null; }
    try { gt = JSON.parse(fs.readFileSync(gm, "utf8")); } catch (e) { gt = null; }
    yes("the table and the gamemode's table file parse", !!doc && !!doc.hunts && !!gt);
    if (doc && doc.hunts && gt) {
      const row = function (n) { return doc.hunts[n.toString(16) + ":Skyrim.esm"] || {}; };
      const hb = function (n) { return row(n).hb || null; };
      yes("the wolf is Hunterborn's Wolf and the ice wolf its WolfIce, told apart by the game pelt each gives",
        !!hb(N.wolf) && hb(N.wolf).animal === "Wolf" && !!hb(N.ice) && hb(N.ice).animal === "WolfIce");
      yes("the bull elk, which gives antlers, is ElkMale, and the cow elk, which does not, is ElkFemale",
        !!hb(N.bull) && hb(N.bull).animal === "ElkMale" && !!hb(N.cow) && hb(N.cow).animal === "ElkFemale");
      yes("the two mudcrabs give the same chitin, so neither is joined, and the run names the tie",
        !hb(N.crab1) && !hb(N.crab2) && /TestMudcrab01|Mudcrab \(504:Skyrim\.esm\) could be MudCrab01 or MudCrab02/.test(r.out) &&
        /match two of Hunterborn's animals equally/.test(r.out));
      yes("the fox, which Hunterborn has no lists for, keeps only what it gave before", !hb(N.fox) && row(N.fox).gives.length === 1);
      const w = hb(N.wolf) || {};
      yes("the wolf's pelts are worst to best, the game's own in the middle, each with its name",
        Array.isArray(w.pelts) && w.pelts.length === 3 && w.pelts[0].name === "Wolf Pelt (Poor)" &&
        w.pelts[1].item === WOLF_PELT.toString(16) + ":Skyrim.esm" && w.pelts[2].name === "Wolf Pelt (Fine)");
      yes("the wolf's parts are three tiers worst to best, counts kept",
        Array.isArray(w.parts) && w.parts.length === 3 && w.parts[0].length === 1 && w.parts[1].length === 2 &&
        w.parts[2].some(function (g) { return g.name === "Canine Tooth" && g.count === 2; }) &&
        w.parts[2].some(function (g) { return g.name === "Wolf Heart" && g.count === 1; }));
      yes("the wolf's bones and the carcass it becomes are Hunterborn's",
        Array.isArray(w.bones) && w.bones.length === 1 && w.bones[0].name === "Animal Bone, Small" &&
        /:Hunterborn\.esp$/.test(w.bones[0].item) && /:Hunterborn\.esp$/.test(w.carcass || ""));
      yes("the carcass carries its name and the body its race, which sizes it (" + w.carcassName + ", " + w.race + ")",
        w.carcassName === "Wolf Carcass" && w.race === "WolfRace");
      yes("the wolf still gives its own pelt as before", row(N.wolf).gives.length === 1 && row(N.wolf).gives[0].name === "Wolf Pelt");
      yes("the gamemode's table file carries the same Hunterborn parts",
        JSON.stringify(gt[N.wolf.toString(16) + ":Skyrim.esm"].hb) === JSON.stringify(w));
      yes("the table says what hb is", typeof doc.hb === "string" && /Hunterborn\.esp/.test(doc.hb));
    }
    const t1 = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";

    // ---- the refusals: each stops the run and leaves the table as it was ------
    const none = path.join(tmp, "DataNone");
    buildData(none, { noHunterborn: true });
    const r2 = build(none, false);
    yes("a build without Hunterborn.esp stops the run (exit " + r2.code + ") and leaves the table as it was",
      r2.code === 1 && /Hunterborn\.esp is not in this build/.test(r2.out) && fs.readFileSync(out, "utf8") === t1);
    const short = path.join(tmp, "DataShort");
    buildData(short, { shortPelts: true });
    const r3 = build(short, true);
    yes("three lists that disagree on how many animals there are stop the run (exit " + r3.code + ")",
      r3.code === 1 && /read by position and have to agree/.test(r3.out) && fs.readFileSync(out, "utf8") === t1);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("");
console.log(pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
