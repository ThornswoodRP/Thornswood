// test-4802-jsout-on-fail.js
//
//     node tests/test-4802-jsout-on-fail.js
//
// #4802. The recipe, harvest, hunt, ore and spell table builders leave their
// json and the gamemode's table file alone when a check fails, and exit 1.
// Each also takes -JsOut, a file with the same table as JavaScript, and wrote
// it whatever the checks said: the write sat after the json was skipped and
// before the exit, behind nothing but whether -JsOut was given. So a failed
// run still left a table on disk that nothing had passed.
//
//   S  every builder that takes -JsOut writes it only when no check failed,
//      read off the script: one -JsOut write, behind `elseif ($JsOut)` after
//      `if ($JsOut -and $fail -gt 0)`
//   R  the ore builder, run against a Data folder made here (the way
//      tests/test-1787-ore-eol.js runs it): with a vein whose ore is not in
//      the load order, a check fails, it exits 1, writes no -JsOut file and
//      leaves ores.json as it was; with the same folder put right, the same
//      run writes the -JsOut file, so the run above was able to
//
// Nothing outside a temporary folder is written.
const REPO_DIR = require("path").join(__dirname, "..");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log("PASS  " + what); }
  else { fail++; console.log("FAIL  " + what); }
}

// ---- S. every builder, read ----------------------------------------------
const BUILDERS = ["Build-RecipeTable.ps1", "Build-HarvestTable.ps1", "Build-HuntTable.ps1", "Build-OreTable.ps1", "Build-SpellTable.ps1"];
const withJsOut = fs.readdirSync(path.join(REPO_DIR, "scripts", "dev"))
  .filter(function (n) { return /\.ps1$/.test(n) && /\$JsOut\b/.test(fs.readFileSync(path.join(REPO_DIR, "scripts", "dev", n), "utf8")); })
  .sort();
yes("the builders that take -JsOut are the five this holds (" + withJsOut.join(", ") + ")",
  JSON.stringify(withJsOut) === JSON.stringify(BUILDERS.slice().sort()));
BUILDERS.forEach(function (n) {
  const s = fs.readFileSync(path.join(REPO_DIR, "scripts", "dev", n), "utf8");
  const writes = s.split("WriteAllText($JsOut").length - 1;
  const guard = s.indexOf("if ($JsOut -and $fail -gt 0) {");
  const open = s.indexOf("} elseif ($JsOut) {");
  const write = s.indexOf("WriteAllText($JsOut");
  yes(n + " writes -JsOut in one place, and only when no check failed",
    writes === 1 && guard >= 0 && open > guard && write > open && !/^\s*if \(\$JsOut\) \{/m.test(s));
});

// ---- R. the ore builder, run ---------------------------------------------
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
function header() {
  const hedr = Buffer.alloc(12); hedr.writeFloatLE(1.7, 0);
  return rec("TES4", 0, [sub("HEDR", hedr)]);
}
function wstr(s) { const b = Buffer.alloc(2); b.writeUInt16LE(s.length, 0); return Buffer.concat([b, Buffer.from(s, "ascii")]); }
// VMAD version 5, object format 2: MineOreScript with one object property, Ore.
function vmad(oreFid) {
  const head = Buffer.alloc(6); head.writeInt16LE(5, 0); head.writeInt16LE(2, 2); head.writeUInt16LE(1, 4);
  const count = Buffer.alloc(2); count.writeUInt16LE(1, 0);
  const obj = Buffer.alloc(8); obj.writeUInt32LE(oreFid, 4);
  return Buffer.concat([head, wstr("MineOreScript"), Buffer.from([0]), count, wstr("Ore"), Buffer.from([1, 0]), obj]);
}
function misc(fid, edid, name, value) {
  const data = Buffer.alloc(8); data.writeUInt32LE(value, 0); data.writeFloatLE(1, 4);
  return rec("MISC", fid, [sub("EDID", z(edid)), sub("FULL", z(name)), sub("DATA", data)]);
}
function vein(fid, edid, oreFid) {
  return rec("ACTI", fid, [sub("EDID", z(edid)), sub("VMAD", vmad(oreFid)), sub("FULL", z(edid))]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tw-4802-"));
try {
  const data = path.join(tmp, "Data");
  fs.mkdirSync(data);
  // ok: three ores and three veins, as test-1787 has them (RANK_BY_ORE names
  // heart stone and the Dwemer wreckage's plate, so a build without either
  // stops). broken: a fourth vein whose ore, 7ff, is in no plugin, which the
  // builder checks and fails.
  function skyrim(broken) {
    const veins = [vein(0x900, "MineOreIron01", 0x800), vein(0x901, "MineOreHeartStone01", 0x801),
      vein(0x902, "ThornswoodActivatorDwemerWreckage", 0x802)];
    if (broken) { veins.push(vein(0x903, "MineOreNowhere01", 0x7ff)); }
    fs.writeFileSync(path.join(data, "Skyrim.esm"), Buffer.concat([header(),
      grup("MISC", [misc(0x800, "OreIron", "Iron Ore", 2), misc(0x801, "DLC2HeartStone", "Heart Stone", 100),
        misc(0x802, "DwarvenPlateMetalLarge", "Large Dwemer Plate Metal", 15)]),
      grup("ACTI", veins)]));
  }
  ["Update.esm", "Dawnguard.esm", "HearthFires.esm", "Dragonborn.esm"].forEach(function (m) {
    fs.writeFileSync(path.join(data, m), header());
  });
  const pluginsTxt = path.join(tmp, "plugins.txt");
  fs.writeFileSync(pluginsTxt, "# Automatically generated by Vortex\r\n");

  // A copy of the builder in a repository shape of its own, so whatever it
  // installs lands here.
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "scripts", "dev"), { recursive: true });
  fs.mkdirSync(path.join(repo, "game", "data"), { recursive: true });
  const ps1 = path.join(repo, "scripts", "dev", "Build-OreTable.ps1");
  fs.copyFileSync(path.join(REPO_DIR, "scripts", "dev", "Build-OreTable.ps1"), ps1);
  fs.copyFileSync(path.join(REPO_DIR, "scripts", "dev", "OwnPlugins.ps1"), path.join(repo, "scripts", "dev", "OwnPlugins.ps1"));
  fs.copyFileSync(path.join(REPO_DIR, "scripts", "dev", "GamemodeTables.ps1"), path.join(repo, "scripts", "dev", "GamemodeTables.ps1"));
  const out = path.join(repo, "game", "data", "ores.json");
  const js = path.join(tmp, "ores.js");

  const ver = cp.spawnSync("pwsh", ["--version"], { encoding: "utf8" });
  yes("pwsh is on this machine, so the ore builder can be run", !ver.error && ver.status === 0);
  function build() {
    const r = cp.spawnSync("pwsh", ["-NoProfile", "-File", ps1, "-Data", data, "-PluginsTxt", pluginsTxt, "-Out", out, "-JsOut", js],
      { encoding: "utf8", timeout: 120000 });
    return { code: r.status, out: String(r.stdout || "") + String(r.stderr || "") };
  }

  if (!ver.error && ver.status === 0) {
    const before = "{\n  \"old\": true\n}\n";
    fs.writeFileSync(out, before);
    skyrim(true);
    const r1 = build();
    yes("a vein whose ore is in no plugin fails a check, and the run exits 1 (exit " + r1.code + ")",
      r1.code === 1 && /MineOreNowhere01 .*no such record in the load order/.test(r1.out));
    if (r1.code !== 1) { console.log(r1.out.split("\n").slice(-30).join("\n")); }
    yes("the failed run writes no -JsOut file", !fs.existsSync(js));
    yes("and leaves ores.json as it was", fs.readFileSync(out, "utf8") === before);
    yes("and says the -JsOut file was not written", /was not written/.test(r1.out));

    skyrim(false);
    const r2 = build();
    yes("put right, the same run writes the -JsOut file (exit " + r2.code + ")",
      r2.code === 0 && fs.existsSync(js) && /ORES_BY_BASE/.test(fs.readFileSync(js, "utf8")));
    if (r2.code !== 0) { console.log(r2.out.split("\n").slice(-30).join("\n")); }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("");
console.log(pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
