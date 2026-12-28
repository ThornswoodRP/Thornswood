// test-4649-hunt-chance.js
//
// #4649. Recipes ask for small antlers and boar meat, and no hunt gave them.
// scripts/dev/Build-HuntTable.ps1 followed a sublist under a death item only
// while its chance of giving nothing (LVLD) was zero, which kept the treasure
// lists out and threw out with them the antlers (LItemAntlersSmall50 and
// LItemAntlersLarge50), the goat's horn, the chaurus's eggs and the whole of
// the Solstheim boar, whose death item is nothing but chance lists.
//
// Now a chance list is followed when every item it can reach is an ingredient
// or carries one of BODY_PART_KEYWORDS, and what it gives carries the chance
// it comes off one body, read from LVLD and LVLF (Use All, Calculate For Each
// Item In Count).
// This runs a copy of the builder against a small Data folder made here:
//
//   A  a deer: its hide every time, its antlers half the time, never the gem
//      in the treasure list beside them, nor a horn that is a MISC with no
//      keyword
//   B  a boar: two rolls of a 90% empty list of tusk or meat, each 1 in 2,
//      so each comes off about 1 body in 10; one roll when LVLF does not say
//      Calculate For Each Item In Count
//   C  a list without Use All hands over one of its entries
//   D  a base that can be a deer or a boar is the deer, which gives every time
//   E  a body that gives only treasure is left out and says why
//   G  a werewolf is an expert's body and gives its pelt (#5038; Patrick,
//      27 December 2026); a summoned or unstrikable one is left out
//
// and then runs the carcass block out of the built gamemode:
//
//   F  a part with a chance is rolled when its step is worked; a roll that
//      misses gives nothing and spends the step, so it cannot be rolled again
//
// Nothing outside a temporary folder is written.
//
//     node game\tests\test-4649-hunt-chance.js
const REPO_DIR = require("path").join(__dirname, "..", "..");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const vm = require("vm");
const standInEngine = require("../../tests/stand-in-engine");

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log("PASS  " + what); }
  else { fail++; console.log("FAIL  " + what); }
}

const script = fs.readFileSync(path.join(REPO_DIR, "scripts", "dev", "Build-HuntTable.ps1"), "utf8");
const KEYWORDS = (script.match(/\$BODY_PART_KEYWORDS = @\(([^)]*)\)/) || [])[1] || "";
const bodyWords = KEYWORDS.split(",").map(function (s) { return s.trim().replace(/^'|'$/g, ""); }).filter(Boolean);
yes("the builder names the keywords that make a chance list a body: " + bodyWords.join(", "), bodyWords.length > 0);

// ---- plugin records ------------------------------------------------------------
function sub(tag, body) {
  const h = Buffer.alloc(6); h.write(tag, 0, "ascii"); h.writeUInt16LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function rec(tag, fid, subs) {
  const body = Buffer.concat(subs);
  const h = Buffer.alloc(24); h.write(tag, 0, "ascii"); h.writeUInt32LE(body.length, 4); h.writeUInt32LE(fid, 12);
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
function acbs(flags, tmpl) {
  const b = Buffer.alloc(24); b.writeUInt32LE(flags >>> 0, 0); b.writeUInt16LE(tmpl || 0, 18); return b;
}
function npc(fid, edid, o) {
  const subs = [sub("EDID", z(edid))];
  if (o.full) { subs.push(sub("FULL", z(o.full))); }
  subs.push(sub("ACBS", acbs(o.flags || 0, o.tmpl || 0)));
  if (o.inam) { subs.push(sub("INAM", u32(o.inam))); }
  subs.push(sub("RNAM", u32(o.race)));
  if (o.tplt) { subs.push(sub("TPLT", u32(o.tplt))); }
  subs.push(sub("CNAM", u32(0x900)));
  return rec("NPC_", fid, subs);
}
// a levelled list: LVLD, LVLF, then [form id, count] entries at level 1
function lvl(tag, fid, edid, chanceNone, flags, entries) {
  const subs = [sub("EDID", z(edid)), sub("LVLD", Buffer.from([chanceNone])), sub("LVLF", Buffer.from([flags]))];
  for (const e of entries) {
    const o = Buffer.alloc(12); o.writeUInt16LE(1, 0); o.writeUInt32LE(e[0], 4); o.writeUInt16LE(e[1] || 1, 8);
    subs.push(sub("LVLO", o));
  }
  return rec(tag, fid, subs);
}
function ingr(fid, edid, name, value, kws) {
  const d = Buffer.alloc(8); d.writeUInt32LE(value, 0); d.writeFloatLE(0.5, 4);
  const subs = [sub("EDID", z(edid)), sub("FULL", z(name))];
  if (kws && kws.length) { subs.push(sub("KSIZ", u32(kws.length)), sub("KWDA", Buffer.concat(kws.map(u32)))); }
  subs.push(sub("DATA", d));
  return rec("INGR", fid, subs);
}
function misc(fid, edid, name, value, kws) {
  const d = Buffer.alloc(8); d.writeUInt32LE(value, 0); d.writeFloatLE(0.5, 4);
  const subs = [sub("EDID", z(edid)), sub("FULL", z(name))];
  if (kws && kws.length) { subs.push(sub("KSIZ", u32(kws.length)), sub("KWDA", Buffer.concat(kws.map(u32)))); }
  subs.push(sub("DATA", d));
  return rec("MISC", fid, subs);
}
// an ALCH carries its weight in DATA and its value at the front of ENIT
function alch(fid, edid, name, value, kws) {
  const d = Buffer.alloc(4); d.writeFloatLE(0.5, 0);
  const e = Buffer.alloc(20); e.writeUInt32LE(value, 0);
  const subs = [sub("EDID", z(edid)), sub("FULL", z(name))];
  if (kws && kws.length) { subs.push(sub("KSIZ", u32(kws.length)), sub("KWDA", Buffer.concat(kws.map(u32)))); }
  subs.push(sub("DATA", d), sub("ENIT", e));
  return rec("ALCH", fid, subs);
}
function race(fid, edid, name, kws) {
  return rec("RACE", fid, [sub("EDID", z(edid)), sub("FULL", z(name)), sub("KWDA", Buffer.concat(kws.map(u32)))]);
}

const GHOST_SPELLS = ["GhostAbility", "GhostAbilityFire", "GhostAbilityFireNoAlpha", "GhostAbilityFrost",
  "GhostAbilityNew", "GhostAbilityStorm", "GhostAbilityViolet"];
const K_ANIMAL = 0x100, K_NPC = 0x101, K_GEM = 0x102;
const K_BODY = bodyWords.map(function (w, i) { return 0x110 + i; });
const K_FOOD_RAW = K_BODY[bodyWords.indexOf("VendorItemFoodRaw")];
const K_HIDE = K_BODY[bodyWords.indexOf("VendorItemAnimalHide")];
const R_DEER = 0x200, R_BOAR = 0x201, R_NETCH = 0x203;
const I_HIDE = 0x300, I_ANTLERS = 0x301, I_GEM = 0x302, I_TUSK = 0x303, I_MEAT = 0x304, I_HORN = 0x305;
const L_TREASURE = 0x400, L_ANTLERS = 0x401, L_BOARPARTS = 0x402, L_HORN = 0x403;
const D_DEER = 0x410, D_BOAR = 0x411, D_BOAR_ONCE = 0x412, D_PICK_ONE = 0x413, D_TREASURE = 0x414;
const USE_ALL = 0x04, EACH_IN_COUNT = 0x02, USE_TRAITS = 0x1;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tw-4649-"));
try {
  const data = path.join(tmp, "Data");
  fs.mkdirSync(data);
  const spells = GHOST_SPELLS.map(function (s, i) { return rec("SPEL", 0x600 + i, [sub("EDID", z(s))]); });
  const kywd = [rec("KYWD", K_ANIMAL, [sub("EDID", z("ActorTypeAnimal"))]), rec("KYWD", K_NPC, [sub("EDID", z("ActorTypeNPC"))]),
    rec("KYWD", K_GEM, [sub("EDID", z("VendorItemGem"))])]
    .concat(bodyWords.map(function (w, i) { return rec("KYWD", K_BODY[i], [sub("EDID", z(w))]); }));
  fs.writeFileSync(path.join(data, "Skyrim.esm"), Buffer.concat([header(),
    grup("KYWD", kywd),
    grup("SPEL", spells),
    grup("RACE", [race(R_DEER, "DeerRace", "Deer", [K_ANIMAL]), race(R_BOAR, "BoarRace", "Boar", [K_ANIMAL]),
      race(R_NETCH, "DLC2NetchRace", "Netch", [K_ANIMAL]), race(0x204, "C06WolfSpiritRace", "Wolf", [K_ANIMAL]),
      // the race WORKED_RACES names (#5038), which a run stops without
      race(0x220, "WerewolfBeastRace", "Werewolf", [])]
      // the races BODY_EXTRAS names (#9760), which a run stops without
      .concat(["TrollRace", "TrollFrostRace", "DLC1TrollRaceArmored", "DLC1TrollFrostRaceArmored", "ChickenRace"]
        .map(function (r, i) { return race(0x210 + i, r, r, [K_ANIMAL]); }))),
    // as the box read them: antlers and tusks are INGR records, the antlers
    // with no keyword; the hide a MISC with the hide keyword; the boar's meat
    // an ALCH with VendorItemFoodRaw; a ruby a MISC with VendorItemGem; the
    // goat's horn a MISC with no keyword
    grup("INGR", [ingr(I_ANTLERS, "AntlersSmall", "Small Antlers", 8, []), ingr(I_TUSK, "BoarTusk", "Boar Tusk", 20, []),
      ingr(0x310, "HawkFeathers", "Hawk Feathers", 15, [])]),
    grup("MISC", [misc(I_HIDE, "DeerHide", "Deer Hide", 10, [K_HIDE]), misc(I_GEM, "GemRuby", "Ruby", 200, [K_GEM]),
      misc(I_HORN, "HornGoat", "Goat Horn", 5, []), misc(0x311, "BoneTrollSkull01", "Troll Skull", 0, []),
      misc(0xfe6a9, "TestWerewolfPelt", "Werewolf Pelt", 100, [K_HIDE])]),
    grup("ALCH", [alch(I_MEAT, "BoarMeat", "Boar Meat", 6, [K_FOOD_RAW])]),
    grup("LVLI", [
      lvl("LVLI", L_TREASURE, "LootSmallTreasure10", 90, 0, [[I_GEM], [I_ANTLERS]]),
      lvl("LVLI", L_ANTLERS, "LItemAntlersSmall50", 50, 0, [[I_ANTLERS]]),
      lvl("LVLI", L_BOARPARTS, "LootBoarIngredients90", 90, 0, [[I_TUSK], [I_MEAT]]),
      lvl("LVLI", L_HORN, "LItemHornGoat50", 50, 0, [[I_HORN]]),
      lvl("LVLI", D_DEER, "DeathItemDeer", 0, USE_ALL, [[I_HIDE], [L_TREASURE], [L_ANTLERS], [L_HORN]]),
      lvl("LVLI", D_BOAR, "DeathItemBoar", 0, USE_ALL | EACH_IN_COUNT, [[L_BOARPARTS, 2], [L_TREASURE]]),
      lvl("LVLI", D_BOAR_ONCE, "DeathItemBoarOnce", 0, USE_ALL, [[L_BOARPARTS, 2]]),
      lvl("LVLI", D_PICK_ONE, "DeathItemPickOne", 0, 0, [[I_HIDE], [I_TUSK]]),
      lvl("LVLI", D_TREASURE, "DeathItemTreasure", 0, USE_ALL, [[L_TREASURE]]),
      lvl("LVLI", 0x415, "DeathItemGhost", 0, USE_ALL, [[I_HIDE]])]),
    grup("LVLN", [lvl("LVLN", 0x700, "TestLvlDeerOrBoar", 0, 0, [[0x501], [0x500]])]),
    grup("NPC_", [
      npc(0x500, "TestDeer", { race: R_DEER, inam: D_DEER }),
      npc(0x501, "TestBoar", { race: R_BOAR, inam: D_BOAR }),
      npc(0x502, "TestBoarOnce", { race: R_BOAR, inam: D_BOAR_ONCE }),
      npc(0x503, "TestPickOne", { race: R_DEER, inam: D_PICK_ONE }),
      npc(0x504, "TestTreasure", { race: R_DEER, inam: D_TREASURE }),
      npc(0x505, "TestDeerOrBoar", { race: R_DEER, inam: D_DEER, tmpl: USE_TRAITS, tplt: 0x700 }),
      npc(0x506, "TestWerewolf", { race: 0x220, inam: D_TREASURE }),
      npc(0x507, "TestSummonedWerewolf", { race: 0x220, flags: 0x4000 }),
      npc(0x508, "TestGhostWerewolf", { race: 0x220, flags: 0x20000000 })])]));
  ["Update.esm", "Dawnguard.esm", "HearthFires.esm"].forEach(function (m) { fs.writeFileSync(path.join(data, m), header()); });
  // DLC2EncNetchTest (LEFT_OUT), DeathItemGhost (GHOST_DEATH_ITEM) and
  // C06WolfSpiritRace (SPIRIT_RACES) are named in the builder's knobs, and a
  // knob that names nothing in the load order stops the run
  fs.writeFileSync(path.join(data, "Dragonborn.esm"), Buffer.concat([header(["Skyrim.esm"]),
    grup("NPC_", [npc(0x0102173b, "DLC2EncNetchTest", { race: R_NETCH, inam: D_DEER, full: "Netch" })])]));

  const pluginsTxt = path.join(tmp, "plugins.txt");
  fs.writeFileSync(pluginsTxt, "# Automatically generated by Vortex\r\n");
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "scripts", "dev"), { recursive: true });
  fs.mkdirSync(path.join(repo, "game", "data"), { recursive: true });
  fs.mkdirSync(path.join(repo, "records"), { recursive: true });
  const ps1 = path.join(repo, "scripts", "dev", "Build-HuntTable.ps1");
  fs.writeFileSync(ps1, script);
  ["OwnPlugins.ps1", "GamemodeTables.ps1"].forEach(function (f) {
    fs.copyFileSync(path.join(REPO_DIR, "scripts", "dev", f), path.join(repo, "scripts", "dev", f));
  });
  fs.copyFileSync(path.join(REPO_DIR, "records", "update-creation-club.json"), path.join(repo, "records", "update-creation-club.json"));
  const out = path.join(repo, "game", "data", "hunts.json");

  const ver = cp.spawnSync("pwsh", ["--version"], { encoding: "utf8" });
  yes("pwsh is on this machine, so the hunt builder can be run", !ver.error && ver.status === 0);
  if (!ver.error && ver.status === 0) {
    const r = cp.spawnSync("pwsh", ["-NoProfile", "-File", ps1, "-Data", data, "-PluginList", pluginsTxt, "-Out", out],
      { encoding: "utf8", timeout: 170000 });
    const said = String(r.stdout || "") + String(r.stderr || "");
    yes("a run against the small Data folder writes the table (exit " + r.status + ")", r.status === 0 && /wrote .*hunts\.json/.test(said));
    if (r.status !== 0) { console.log(said.split("\n").filter(function (l) { return /FAIL|rror/.test(l); }).slice(0, 20).join("\n")); }
    let doc = null;
    try { doc = JSON.parse(fs.readFileSync(out, "utf8")); } catch (e) { doc = null; }
    yes("the table parses", !!doc && !!doc.hunts);
    if (doc && doc.hunts) {
      function row(fid) { return doc.hunts[fid.toString(16) + ":Skyrim.esm"] || { gives: [] }; }
      function give(fid, item) {
        return row(fid).gives.filter(function (g) { return g.item === item.toString(16) + ":Skyrim.esm"; })[0] || null;
      }
      const why = {};
      for (const s of doc.skipped) { why[s.desc] = s.why; }

      const hide = give(0x500, I_HIDE), antlers = give(0x500, I_ANTLERS);
      yes("A1 the deer gives its hide every time, with no chance on it", !!hide && hide.chance === undefined);
      yes("A2 the deer gives its antlers half the time (" + JSON.stringify(antlers) + ")", !!antlers && antlers.chance === 50);
      yes("A3 the deer never gives the ruby in the treasure list beside them", !give(0x500, I_GEM));
      yes("A3b nor the horn in a chance list of a MISC with no keyword, which nothing tells from a coin", !give(0x500, I_HORN) &&
        /LItemHornGoat50\s+gives nothing 50% of the time/.test(said));
      yes("A4 the run names the treasure list it left out and the antler list it kept",
        /LootSmallTreasure10\s+gives nothing 90% of the time/.test(said) &&
        /hold only parts of a body[\s\S]*LItemAntlersSmall50\s+gives nothing 50% of the time/.test(said));
      yes("A5 the deer's rank is its hide's, as before: novice", row(0x500).rank === "novice" && doc.detail["500:Skyrim.esm"].bestValue === 10);

      const tusk = give(0x501, I_TUSK), meat = give(0x501, I_MEAT);
      yes("B1 the boar is in the table, no longer skipped", !!doc.hunts["501:Skyrim.esm"] && !why["501:Skyrim.esm"]);
      yes("B2 two rolls of a 90% empty list of two things: each about 1 in 10 (" + JSON.stringify([tusk, meat]) + ")",
        !!tusk && !!meat && tusk.chance === 10 && meat.chance === 10);
      yes("B3 the boar gives no ruby", !give(0x501, I_GEM));
      const tusk1 = give(0x502, I_TUSK);
      yes("B4 without Calculate For Each Item In Count the two are one roll: 1 in 20 (" + JSON.stringify(tusk1) + ")",
        !!tusk1 && tusk1.chance === 5);

      const a = give(0x503, I_HIDE), b = give(0x503, I_TUSK);
      yes("C1 a list without Use All hands over one of its two entries: each half the time",
        !!a && !!b && a.chance === 50 && b.chance === 50);
      yes("C2 the run names that list", /no Use All flag[\s\S]*DeathItemPickOne\s+one of 2/.test(said));

      yes("D1 a base that can be a deer or a boar is the deer, whose hide comes every time",
        doc.detail["505:Skyrim.esm"] && doc.detail["505:Skyrim.esm"].deathEdid === "DeathItemDeer" && !!give(0x505, I_HIDE));

      yes("E1 a body that gives only treasure is left out, and says so (" + (why["504:Skyrim.esm"] || "") + ")",
        !doc.hunts["504:Skyrim.esm"] && /treasure/.test(why["504:Skyrim.esm"] || ""));
      const were = row(0x506);
      yes("G1 a werewolf, which is no animal, is an expert's body and gives its pelt and nothing else (" + JSON.stringify(were) + ")",
        were.rank === "expert" && were.name === "Werewolf" && were.gives.length === 1 && !!give(0x506, 0xfe6a9) &&
        JSON.stringify(were.yield.slice(0, 2)) === "[[0,0],[0,0]]" && were.yield[2][0] === 1);
      yes("G2 a werewolf a spell brings, and one nothing can strike, are not in the table, and the run names them",
        !doc.hunts["507:Skyrim.esm"] && !doc.hunts["508:Skyrim.esm"] &&
        /never lie as a body[^\n]*TestGhostWerewolf, TestSummonedWerewolf/.test(said));
      yes("E2 the table says how it reads a yield", /chance/.test(doc.yieldIs) && bodyWords.every(function (w) { return doc.yieldIs.indexOf(w) >= 0; }));
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- F. the carcass block rolls the chance -------------------------------------
const gm = fs.readFileSync(path.join(REPO_DIR, "game", "gamemode.js"), "utf8");
const begin = gm.indexOf("// CARCASS WORK BEGIN"), end = gm.indexOf("// CARCASS WORK END");
yes("F0 the carcass block is in the built gamemode", begin >= 0 && end > begin);
if (begin >= 0 && end > begin) {
  const box = { JSON, Math, Number, Object, String, Array };
  vm.createContext(box);
  vm.runInContext(gm.slice(begin, end), box);
  const ELK = { name: "Elk", gives: [{ item: "6bc0b:Skyrim.esm", name: "Small Antlers", chance: 50 }] };
  function world(roll) {
    const w = { time: 1000, timers: [], said: [], views: {}, given: {}, stockState: { dressed: true, steps: [] } };
    w.stock = {
      steps() { return JSON.parse(JSON.stringify(w.stockState)); },
      dress() { return { ok: false }; },
      part(ref, name, grant) {
        if (w.stockState.steps.indexOf(name) >= 0) return { ok: false };
        if (grant() === false) return { ok: false };
        w.stockState.steps.push(name); return { ok: true };
      }
    };
    w.env = {
      mp: standInEngine({ makeProperty() {}, set(id, key, v) { if (key === "thornswoodCarcassView") w.views[id] = v; }, lookupEspmRecordById() { return {}; } }),
      now: () => w.time, setTimeout(fn, ms) { w.timers.push({ at: w.time + ms, fn }); }, state: { asked: {}, busy: {}, shownAt: 0 },
      stock: () => w.stock, hunts: {}, foods: {},
      gate() { return { body: ELK, pair: [1, 1] }; },
      idOf: (d) => (d === "6bc0b:Skyrim.esm" ? 0x6bc0b : 0),
      give(actorId, goods) { goods.forEach((g) => { w.given[g.item] = (w.given[g.item] || 0) + g.count; }); return true; },
      gathered() {}, credit() { return ""; }, activity() {}, rankStep: () => 0,
      raceOf: () => "ElkRace", randInt: (lo, hi) => (lo === 1 && hi === 100 ? roll : lo), saidInOrder: (p) => p.join(" and "),
      say(actorId, text) { w.said.push(text); }, log() {}
    };
    w.work = box.createCarcassWork(w.env);
    w.run = function (ms) {
      const until = w.time + ms;
      for (;;) {
        w.timers.sort((x, y) => x.at - y.at);
        if (!w.timers.length || w.timers[0].at > until) break;
        const t = w.timers.shift(); w.time = Math.max(w.time, t.at); t.fn();
      }
      w.time = until;
    };
    w.cmd = (what) => w.work.command(["/carcass", what], 7, 7, (pid, line) => w.said.push(line));
    w.row = (step) => (w.views[7].steps || []).filter((r) => r.step === step)[0] || {};
    return w;
  }
  const hit = world(50);
  hit.work.open(7, 99, "elk:Skyrim.esm");
  yes("F1 the panel says the antlers come only sometimes (" + JSON.stringify(hit.row("harvest").parts) + ")",
    hit.row("harvest").parts.length === 1 && hit.row("harvest").parts[0] === "Small Antlers (sometimes)");
  hit.cmd("harvest"); hit.run(60000);
  yes("F2 a roll at the chance gives the antlers (" + hit.said.slice(-1)[0] + ")",
    hit.given["6bc0b:Skyrim.esm"] === 1 && hit.stockState.steps.indexOf("harvest") >= 0);
  const miss = world(51);
  miss.work.open(7, 99, "elk:Skyrim.esm");
  miss.cmd("harvest"); miss.run(60000);
  yes("F3 a roll over the chance gives nothing and says so (" + miss.said.slice(-1)[0] + ")",
    !miss.given["6bc0b:Skyrim.esm"] && miss.said.slice(-1)[0] === "You find nothing worth taking off the Elk.");
  yes("F4 and the step is spent, so it cannot be rolled again", miss.stockState.steps.indexOf("harvest") >= 0 && miss.row("harvest").done === true);
}

console.log("");
console.log(pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
