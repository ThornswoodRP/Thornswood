#!/usr/bin/env node
// scripts/bot/New-LoadServer.js
//
// #4623. Lays out the load test's server on GitHub's runner, from three
// things and nothing else:
//   the engine   the server build records\server-build.json names: the
//                fork's own build of the pin, as Get-EngineArtifact.ps1
//                takes it and holds every file to the record, the same build
//                merge-release.yml makes the build Release's server zip from
//                (the workflow unpacks that zip, server-build.json and all). Every
//                file the record names is held to its sha256 again here. A
//                rebuild is never the same bytes (engine\README.md), and
//                after the history rewrite the fork built one commit twice
//                (run 41340857541); EngineArtifact.ps1 takes only the build
//                whose files are the record's. Until #6153 this took the
//                build Release instead, which a pin merge left behind until
//                the next dev release;
//   the game     game\gamemode.js, its tables (game\gamemode-tables, which
//                the gamemode reads as it loads since #5280) and
//                game\content\Thornswood-Content.esp from this checkout;
//   the masters  Skyrim.esm, Update.esm, Dawnguard.esm, HearthFires.esm and
//                Dragonborn.esm, downloaded from the copy the fork's own
//                build downloads (cmake\download_skyrim_data.cmake in the
//                fork) and held to the same sha256 (THIRD-PARTY.md). They
//                stay on the runner and go with it.
// The collection's plugins are not here: they are other people's, and only
// Thornswood-Content.esp of ours needs nothing but the five masters. So the
// world is the vanilla one with Thornswood's content on it.
//
// The settings are a load copy's: offline, seats for every bot, a name of
// its own for itself ("load"), the join pass held as on main, and where new
// characters are put. The gamemode starts its NPC runtime and dungeon loot on
// the servers named main and dev, and there it wants the whole load order and
// closes the server when it is another one (npc-server-startup.ts). These six
// plugins are never that load order, so the runner's server is neither. The
// box's copy has the installed server's whole load order and is named dev.
// The gamemode ends every session that has no valid join pass three minutes
// in, whatever thornswoodRequirePass says (#937; measured on run
// 41353332627, where every bot was ended at 180 s), so the load copy has a
// pass key of its own: 32 random bytes made here, in private\door.json,
// that no site or real server has. load-bots.js signs each bot's pass with
// it, as the site signs a person's, and answers the login challenge with
// it.
// Where new characters are put:
//   crowd   everybody at one spot outside Whiterun (the engine's own start
//           point), so everybody is near everybody: the most the server
//           sends;
//   spread  36 spots on a grid over Tamriel, 60,000 units apart, so a bot
//           has few or nobody near it.
// Creation is off (thornswoodChargen false): a person's time on the server
// is in the world, and the load copy has no hall to stand in, which is in
// the collection.
//
//     node New-LoadServer.js --build <unpacked server zip> --masters <folder>
//         --out <server folder> [--shape crowd|spread] [--seats 100]
//         [--download yes]
//     node New-LoadServer.js --from <server installed on the box> --out <folder>
//         --port <n> --voice-port <n> [--shape crowd|spread] [--seats 100]
//         [--world-db thornswood-load --world-uri <connection file>]
// The second lays out the collection's world on the box (fromInstalled).
// Its world is a folder of its own, or with --world-db and --world-uri the
// load test's own database in the box's MongoDB (#6237, records\mongodb.json
// "load"), for a server whose world is kept there: Load-Box.ps1 passes them
// then and empties that database before and after, so the test saves the
// way the server does and never into the server's database.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
// A load copy has its own synthetic launcher and its own pass key. Keep
// version checks on for the copy without copying a real server's identity.
const LOAD_LAUNCHER = '1.3.0';
function writeLoadIdentity(out) {
  fs.mkdirSync(path.join(out, 'private'), { recursive: true });
  fs.writeFileSync(path.join(out, 'private', 'door.json'), JSON.stringify({ passKey: crypto.randomBytes(32).toString('hex') }) + '\n');
  fs.writeFileSync(path.join(out, 'thornswood-build.json'), JSON.stringify({ launcherVersion: LOAD_LAUNCHER }) + '\n');
}
const SE_DATA = 'https://gitlab.com/pospelov/se-data/-/raw/main/';
const MASTERS = {
  'Skyrim.esm': '9ec6b3818bbd002487bdc4104add07f814cc067e70c79ea2d164108a6c960f04',
  'Update.esm': '8502f3975a84fc4fd62c9781e867df5bb661972887c93f017db0857b20dc90f2',
  'Dawnguard.esm': '501bbcf0c61c8f28396a13a2ca877f904803ef9c0002b329edde7fb741119023',
  'HearthFires.esm': '30d319a8e439dbd1c5dec03860a60aaec9142642f2c9168419b424c897f592d1',
  'Dragonborn.esm': '4f2fe839956db8807e07b1a0feb805130487899ce337e60ad43f15ed9f8cb988'
};
// The engine's own start point (skymp5-server/ts/settings.ts): outside
// Whiterun, in Tamriel.
const WHITERUN = { pos: [133857, -61130, 14662], worldOrCell: '0x3c', angleZ: 72 };
// Where the box's crowd stands: the Frozen Hearth in Winterhold (13814 in
// Skyrim.esm), the cell with the most guild traders the NPC runtime keeps,
// four of them (Dagur, Haran, Nelacar and the Woodworker, between 250 and 540
// units from here, in game/data/npc-population.json). The runner's crowd
// stands outside Whiterun, where its five masters have nobody to trade with.
// On the box the copy is there to measure the collection's NPCs and traders,
// and every one of the 60 traders the runtime keeps is indoors, so a crowd at
// the engine's own start point never met one (8 Nov 2026, #4623: 4764 NPCs
// up, and "noTraderNear" for every bot at every step).
const TRADERS_ROOM = { pos: [1890, 160, 0], worldOrCell: '0x13814', angleZ: 0 };

function sha256(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  try {
    for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (!n) { break; } h.update(buf.subarray(0, n)); }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function readJson(file) {
  return JSON.parse(String(fs.readFileSync(file, 'utf8')).replace(/^﻿/, ''));
}

// One https GET into file, following redirects.
function download(url, file, hops) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && (hops || 0) < 5) {
        res.resume();
        resolve(download(new URL(res.headers.location, url).toString(), file, (hops || 0) + 1));
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(url + ' answered HTTP ' + res.statusCode)); return; }
      const out = fs.createWriteStream(file);
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve()));
      out.on('error', reject);
      res.on('error', reject);
    }).on('error', reject);
  });
}

// Throws unless file is the master the fork's build holds name to.
function checkMaster(file, name) {
  if (!MASTERS[name]) { throw new Error(name + ' is not one of the five masters'); }
  if (!fs.existsSync(file)) { throw new Error('there is no ' + file + ' (pass --download yes to fetch the five masters)'); }
  const got = sha256(file);
  if (got !== MASTERS[name]) { throw new Error(name + ' is sha256 ' + got + ', not the ' + MASTERS[name] + ' the fork\'s build holds it to. Nothing was started.'); }
}

function startPoints(shape) {
  if (shape === 'crowd') { return [WHITERUN]; }
  const pts = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      pts.push({ pos: [-150000 + i * 60000, -150000 + j * 60000, 0], worldOrCell: '0x3c', angleZ: 0 });
    }
  }
  return pts;
}

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name); const b = path.join(to, e.name);
    if (e.isDirectory()) { copyTree(a, b); } else { fs.copyFileSync(a, b); }
  }
}

// The gamemode and its tables, as a server's folder holds them: gamemode.js,
// and gamemode-tables beside it. Since #5280 (Refs #5191) the content tables
// are their own files, and the gamemode stops as it loads without them, so a
// load server with gamemode.js alone never started (the load test on #5327,
// 2 Nov 2026: "the gamemode tables are in neither ...").
function copyGame(out, repo = REPO) {
  const tables = path.join(repo, 'game', 'gamemode-tables');
  if (!fs.existsSync(tables) || !fs.readdirSync(tables).some((n) => n.endsWith('.json'))) {
    throw new Error('the checkout has no game\\gamemode-tables, which the gamemode reads as it loads (#5191)');
  }
  fs.copyFileSync(path.join(repo, 'game', 'gamemode.js'), path.join(out, 'gamemode.js'));
  copyTree(tables, path.join(out, 'gamemode-tables'));
}

// Load-Test.js reads the engine's minute line about its saves, which is a
// debug line except for a slow minute (#10742).
const LOG_LEVEL = 'debug';

// The runner's server-settings.json.
function runnerSettings({ order, seats, port, npcs, shape }) {
  return {
    dataDir: 'data',
    loadOrder: order,
    master: '',
    name: 'Thornswood load test',
    offlineMode: true,
    port,
    maxPlayers: seats,
    npcEnabled: npcs,
    npcSettings: {},
    npcAllowCrimeFaction: npcs,
    npcAllowEssential: npcs,
    startPoints: startPoints(shape),
    thornswoodServer: 'load',
    thornswoodRequirePass: true,
    thornswoodChargen: false,
    // The voice service Load-Test.js starts beside it, as the box's is, on
    // the live voice service's default port.
    thornswoodVoicePort: 7778,
    logLevel: LOG_LEVEL
  };
}

async function build(o) {
  const shape = o.shape || 'crowd';
  if (!['crowd', 'spread'].includes(shape)) { throw new Error('--shape is crowd or spread, not ' + shape); }
  const seats = Number(o.seats) || 100;
  // --npcs yes: the engine keeps the masters' placed NPCs alive near the
  // bots, guards and named people too, so bots that host (load-bots.js
  // --play host) have NPCs to run (#6252). Off unless asked, as before.
  const npcs = o.npcs === 'yes';
  const record = readJson(path.join(REPO, 'records', 'server-build.json'));
  const commit = String(record.source && record.source.commit || '');
  const dist = path.resolve(o.build);
  const theirs = readJson(path.join(dist, 'server-build.json'));
  if (String(theirs.sha256) !== String(record.sha256)) { throw new Error('the build in ' + dist + ' records scam_native.node as sha256 ' + theirs.sha256 + ', and records\\server-build.json holds ' + record.sha256); }
  const out = path.resolve(o.out);
  if (fs.existsSync(out)) { throw new Error(out + ' is there already'); }
  copyTree(dist, out);
  for (const rel of Object.keys(record.files || {})) {
    const f = path.join(out, rel);
    if (!fs.existsSync(f)) { throw new Error('the build has no ' + rel + ', which records\\server-build.json names'); }
    const got = sha256(f);
    if (got !== record.files[rel].sha256) { throw new Error(rel + ' in the build is sha256 ' + got + ', not the ' + record.files[rel].sha256 + ' records\\server-build.json holds'); }
  }
  fs.copyFileSync(path.join(REPO, 'records', 'server-build.json'), path.join(out, 'server-build.json'));
  copyGame(out);

  const masters = path.resolve(o.masters);
  fs.mkdirSync(masters, { recursive: true });
  const order = [];
  for (const name of Object.keys(MASTERS)) {
    const f = path.join(masters, name);
    if (!fs.existsSync(f) && o.download === 'yes') {
      console.log('downloading ' + name + ' from ' + SE_DATA);
      await download(SE_DATA + name, f + '.part');
      fs.renameSync(f + '.part', f);
    }
    checkMaster(f, name);
    order.push(f.replace(/\\/g, '/'));
  }
  const content = path.join(masters, 'Thornswood-Content.esp');
  fs.copyFileSync(path.join(REPO, 'game', 'content', 'Thornswood-Content.esp'), content);
  order.push(content.replace(/\\/g, '/'));

  const settings = runnerSettings({ order, seats, port: Number(o.port) || 7777, npcs, shape });
  fs.writeFileSync(path.join(out, 'server-settings.json'), JSON.stringify(settings, null, 2) + '\n');
  writeLoadIdentity(out);
  console.log('the load server is in ' + out + ': fork ' + commit + ', ' + shape + ', ' + seats + ' seats, ' + order.length + ' plugins, engine NPCs ' + (npcs ? 'on' : 'off'));
  return { out, commit, settings };
}

// THE COLLECTION ON THE BOX. The collection's plugins are other people's and
// are only where the game servers are, so a load of the collection's world
// (its NPCs, the gamemode's NPC runtime, merchants and quests) is laid out on
// the box, from a server installed there, and never leaves it. From that
// server, read and never written: its program (dist_back, scam_native.node,
// package.json), its gamemode.js and gamemode-tables, its Papyrus scripts, its
// merchant ledger and its hold price lists (copied), the plugins its loadOrder names (by their
// full paths, not copied), whether the engine keeps NPCs alive (npcEnabled,
// npcSettings) and which NPCs it lets in (npcAllowCrimeFaction,
// npcAllowEssential), and the gameplay switches below. Nothing else of its settings
// is taken, so the copy has no site, no Discord, no ports and no keys of the
// server's: its own port, its own voice service on 127.0.0.1, its own world
// folder, and a pass key made here. Its world starts empty, as the runner's.
const GAMEPLAY_KEYS = ['thornswoodCalendar', 'thornswoodPlotLine', 'thornswoodLook', 'thornswoodFurnitureLine',
  'thornswoodDoorLine', 'thornswoodCatchFire', 'thornswoodPreserveLine',
  'thornswoodPartyAt', 'thornswoodNear', 'thornswoodHurtCare', 'thornswoodHideAllNames', 'thornswoodBrokenLimbs',
  'thornswoodBodyReset', 'thornswoodLoadOrderRefuse'];
const PROGRAM = ['dist_back', 'scam_native.node', 'package.json', 'gamemode.js', 'gamemode-tables'];
const LEDGER = ['merchant-ledger.json', 'merchant-ledger.initialized'];
// The hold price lists the factions and businesses submitted at the drop
// boxes, kept in the books file (groups.ts), which set what a guild
// trader buys and sells, and the reward prices staff set for guild work
// beside it (#6180), which set what a commission pays; a good staff never
// changed pays its starting price from the gamemode's tables. The copy once
// left the books file out, and every commission on it said "No submitted buy
// price" whatever dev held (#6180).
const PRICE_BOOKS = 'books.json';
const REWARD_PRICES = 'commission-rewards.json';

function plain(v) {
  if (typeof v === 'boolean' || typeof v === 'number') { return true; }
  if (typeof v === 'string') { return v.length <= 200 && !/[:\\/]/.test(v); }
  return false;
}

// How many hold price lists the books file holds, and at which holds, for
// the run's own line: counts and hold names only, never a book, a person or
// a price. The gamemode verifies the file as it loads it; this only reads.
function priceLists(file) {
  const doc = readJson(file);
  const ledgers = (doc && doc.ledgers && typeof doc.ledgers === 'object') ? doc.ledgers : {};
  let lists = 0;
  const holds = [];
  for (const hold of Object.keys(ledgers).sort()) {
    const n = Object.keys(ledgers[hold] || {}).length;
    if (n) { lists += n; holds.push(hold + ' ' + n); }
  }
  return { lists, holds };
}

function fromInstalled(o) {
  const shape = o.shape || 'crowd';
  if (!['crowd', 'spread'].includes(shape)) { throw new Error('--shape is crowd or spread, not ' + shape); }
  const seats = Number(o.seats) || 100;
  const port = Number(o.port) || 0;
  const voicePort = Number(o['voice-port']) || 0;
  if (!port || !voicePort) { throw new Error('--port and --voice-port are needed on the box, so the copy keeps off the servers\' own'); }
  // Its world: a folder of its own, or the load test's own database (#6237).
  const world = {};
  if (o['world-db'] !== undefined || o['world-uri'] !== undefined) {
    if (o['world-db'] !== 'thornswood-load') { throw new Error('--world-db is the load test\'s own database, thornswood-load, never a server\'s'); }
    if (!o['world-uri'] || !fs.existsSync(o['world-uri'])) { throw new Error('--world-uri names no connection file that is there: ' + o['world-uri']); }
    world.databaseDriver = 'mongodb';
    world.databaseName = o['world-db'];
    world.databaseUriFile = path.resolve(o['world-uri']);
  }
  const from = path.resolve(o.from);
  const out = path.resolve(o.out);
  if (fs.existsSync(out)) { throw new Error(out + ' is there already'); }
  const theirs = readJson(path.join(from, 'server-settings.json'));
  const taken = [Number(theirs.port) || 7777];
  taken.push(taken[0] === 7777 ? 3000 : taken[0] + 1);
  for (const p of [port, port === 7777 ? 3000 : port + 1, voicePort]) {
    if (taken.includes(p)) { throw new Error('port ' + p + ' is one ' + from + ' uses. Nothing was laid out.'); }
  }
  const dataDir = path.resolve(from, String(theirs.dataDir || 'data'));
  const order = [];
  for (const entry of theirs.loadOrder || []) {
    const f = path.isAbsolute(String(entry)) ? String(entry) : path.join(dataDir, String(entry));
    if (!fs.existsSync(f)) { throw new Error(from + ' names ' + entry + ' in its loadOrder, and there is no ' + f); }
    order.push(f.replace(/\\/g, '/'));
  }
  if (!order.length) { throw new Error(from + '\\server-settings.json has no loadOrder'); }
  // The guild traders' purses and shelves. The gamemode's NPC runtime will
  // not start without the saved ledger and its first-start mark beside it
  // (requireMerchantEvidence in npc-merchant-purses.ts), and with a private
  // folder holding only the door it said "Saved merchant ledger or
  // initialization evidence is missing" and stood up no NPC, so the bots
  // found nobody to trade with or carry (the third box run, 8 Nov 2026,
  // #4623). Copies, so the copy's trades never touch the server's purses.
  const theirPrivate = path.resolve(from, String(theirs.privDir || 'private'));
  for (const name of LEDGER) {
    if (!fs.existsSync(path.join(theirPrivate, name))) { throw new Error(from + ' has no ' + path.join(theirPrivate, name) + ', without which the NPC runtime does not start. Nothing was laid out.'); }
  }
  fs.mkdirSync(out, { recursive: true });
  for (const name of PROGRAM) {
    const a = path.join(from, name);
    if (!fs.existsSync(a)) { throw new Error(from + ' has no ' + name); }
    if (fs.statSync(a).isDirectory()) { copyTree(a, path.join(out, name)); } else { fs.copyFileSync(a, path.join(out, name)); }
  }
  const settings = {
    dataDir: 'data',
    loadOrder: order,
    master: '',
    name: 'Thornswood load test',
    offlineMode: true,
    port,
    maxPlayers: seats,
    npcEnabled: theirs.npcEnabled === true,
    npcSettings: theirs.npcSettings && typeof theirs.npcSettings === 'object' ? theirs.npcSettings : {},
    // The engine's two gates on who is loaded (WorldState.cpp
    // AttachEspmRecord): off, it refuses everyone in a hold's crime faction
    // and every essential, protected or unique actor, which is every guard
    // and nearly every named trader. Dev and live have both on
    // (Deploy-DevGamemode.ps1, Deploy-Gamemode.ps1). Without them the box's
    // load copy refused the Frozen Hearth's traders ("Skipping actor
    // 0x200b4a3 because it's in faction 0x2816f") and the crowd there was
    // sent no NPC at all (#5563).
    npcAllowCrimeFaction: theirs.npcAllowCrimeFaction === true,
    npcAllowEssential: theirs.npcAllowEssential === true,
    startPoints: shape === 'crowd' ? [TRADERS_ROOM] : startPoints(shape),
    thornswoodServer: 'dev',
    thornswoodRequirePass: true,
    thornswoodChargen: false,
    thornswoodVoicePort: voicePort,
    logLevel: LOG_LEVEL
  };
  Object.assign(settings, world);
  const kept = [];
  for (const k of GAMEPLAY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(theirs, k) && plain(theirs[k])) { settings[k] = theirs[k]; kept.push(k); }
  }
  fs.writeFileSync(path.join(out, 'server-settings.json'), JSON.stringify(settings, null, 2) + '\n');
  // The copy's own data folder. Its plugins stay where the installed server
  // keeps them (loadOrder above names them whole), but the engine writes its
  // manifest.json into dataDir at start, and with no folder there it ended
  // before the gamemode loaded (the box's first run, 8 Nov 2026, #4623).
  // It also reads the Papyrus scripts from dataDir\scripts (the engine's
  // ScriptStorageFactory) and stops when the folder is not there (the second
  // run, the same day), so the copy gets the server's scripts. A copy, not a
  // link: removing the copy afterwards must never reach the server's own.
  fs.mkdirSync(path.join(out, 'data'), { recursive: true });
  const scripts = path.join(dataDir, 'scripts');
  if (!fs.existsSync(scripts)) { throw new Error(from + ' has no ' + scripts + ', which the engine reads the Papyrus scripts from'); }
  copyTree(scripts, path.join(out, 'data', 'scripts'));
  writeLoadIdentity(out);
  for (const name of LEDGER) { fs.copyFileSync(path.join(theirPrivate, name), path.join(out, 'private', name)); }
  // The price lists, copied like the ledger, so the copy's traders quote
  // what the server's quote. A server nobody has submitted a list to has no
  // file, and the copy has none either.
  const books = path.join(theirPrivate, PRICE_BOOKS);
  const prices = fs.existsSync(books) ? priceLists(books) : { lists: 0, holds: [] };
  if (fs.existsSync(books)) { fs.copyFileSync(books, path.join(out, 'private', PRICE_BOOKS)); }
  const rewards = path.join(theirPrivate, REWARD_PRICES);
  const rewardsSet = fs.existsSync(rewards) ? Object.keys((readJson(rewards) || {}).items || {}).length : 0;
  if (fs.existsSync(rewards)) { fs.copyFileSync(rewards, path.join(out, 'private', REWARD_PRICES)); }
  const engine = sha256(path.join(out, 'scam_native.node'));
  console.log('the load server is in ' + out + ': from ' + from + ', scam_native.node ' + engine + ', ' + shape + ', ' + seats +
    ' seats, ' + order.length + ' plugins, its world in ' + (settings.databaseDriver === 'mongodb' ? settings.databaseName : 'a folder of its own') + ', engine NPCs ' + (settings.npcEnabled ? 'on' : 'off') +
    ' (guards and townsfolk ' + (settings.npcAllowCrimeFaction ? 'in' : 'out') + ', named people ' + (settings.npcAllowEssential ? 'in' : 'out') + ')' + (kept.length ? ', ' + kept.join(' ') : '') +
    ', ' + (prices.lists ? prices.lists + ' submitted price list(s) at ' + prices.holds.join(' ') : 'no submitted price list') +
    ', ' + (rewardsSet ? rewardsSet + ' guild reward price(s) set by staff' : 'the starting guild reward prices'));
  return { out, engine, settings, prices, rewardsSet };
}

async function main() {
  const o = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) { o[String(argv[i]).replace(/^--/, '')] = argv[i + 1]; }
  if (o.from && o.out) { fromInstalled(o); return 0; }
  if (!o.build || !o.masters || !o.out) {
    console.log('node New-LoadServer.js --build <unpacked server zip> --masters <folder> --out <server folder> [--shape crowd|spread] [--seats 100] [--download yes] [--npcs yes]');
    console.log('node New-LoadServer.js --from <server installed on the box> --out <folder> --port <n> --voice-port <n> [--shape crowd|spread] [--seats 100]');
    return 2;
  }
  await build(o);
  return 0;
}

if (require.main === module) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.log('NEW LOAD SERVER FAILED: ' + (e && e.message || e)); process.exitCode = 1; });
}

module.exports = { runnerSettings, build, copyGame, fromInstalled, startPoints, checkMaster, MASTERS, WHITERUN, TRADERS_ROOM, GAMEPLAY_KEYS, LOAD_LAUNCHER };
