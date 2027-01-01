#!/usr/bin/env node
// scripts/bot/Bot-Pass.js
//
// #5196. The bot pass a dev deploy waits on. The box deploy agent (#5180)
// makes a throwaway copy of the dev server with the gamemode it is about to
// put on dev (tools/DeployAgent/BotPass.cs), and starts this in that copy as
// a task of its own with no rights outside it. This starts that server,
// plays the parts of the game a bot can reach over the game port and over
// the voice service's relay (a copy of its own, beside the server), stops
// them, and writes what happened. A FAIL in it fails the Deployment and the
// gamemode does not go on dev.
//
//     node Bot-Pass.js --root <server folder> --out <result.json> [--id <run id>]
//
// What it checks, each a line in the result:
//   loads      the server starts, says this folder's gamemode.js loaded (the
//              git blob it names is this file's), and takes a connection;
//   plugins    the release's game and the server agree at every full and
//              light plugin index, before a bot without a game logs in;
//   login      a bot logs in as a profile nobody has, the way the game does,
//              and is sent its character (createActor with isMe);
//   relay      the bot joins the voice service with a join token from its
//              /token, the way the game's chat page does, and sends its join
//              pass over it, which the gamemode takes (relay.js; the pass is
//              signed with a key this copy alone has, in its private folder);
//   new        that character is new: it is sent with the race menu open
//              and with creation already open (the thornswoodChargen
//              property at stage appearance), because gamemode.js opens
//              creation and dresses a new character before the engine hands
//              it over (__thornswoodChargen.created, spawn.ts);
//   face       the bot sends a face (UpdateAppearance) and the gamemode
//              moves the character on to choosing a home, which the bot is
//              told as thornswoodChargen at stage choosing (gamemode.js
//              onUpdateAppearanceAttempt, beginChoosing);
//   home       the bot steps up to its hold's door in the creation cellar
//              and presses it, and the gamemode marks that hold in
//              thornswoodChargen (doorTown, #9614); then it picks that home
//              over the relay, as the panel's Start does, and the gamemode
//              ends creation (thornswoodChargen at stage done) and welcomes
//              it there, a line back over the relay;
//   needs      /needs over the relay is answered with the needs line;
//   claim      the bot opens the door of Whiterun Stables, a building nobody
//              holds, near the town's start spot. The gamemode writes it the
//              line at the door (Claim) and the door takes it inside; it
//              presses Claim, which sends /claim over the relay as the lock
//              key does, and the gamemode answers it, puts the deed in its
//              pack and the claim in its register on disk (private/
//              property.json);
//   keys       the master key came with the deed, and from inside the bot
//              opens the door's other half and presses Lock (/lock): the
//              gamemode answers, the engine tells the bot's game the door is
//              locked (isLocked, the server's one lock, #9062), and the line
//              at the door offers Unlock;
//   stations   the bot presses E on Alvor's forge in Riverwood with no trade
//              yet: the gamemode refuses it, says why over the relay, and
//              the bench does not open. It picks Smith, Platewright, over
//              the relay as the K panel does, is handed a hammer, presses
//              the forge again and the bench opens (an OpenContainer for
//              it, the engine's word that the press went through);
//   merchants  the bot goes into Dead Man's Drink in Falkreath, whose cook,
//              Valga Vinicia, is a guild trader the NPC runtime keeps
//              (game/data/npc-population.json). The engine sends it her; it
//              steps up beside her and presses E on her, and the gamemode
//              opens her trade and says so over the relay ("Trading with
//              ... Purse ..."): the runtime started on the copy's merchant
//              ledger (dev's, copied by the agent), loaded her, and her
//              purse answers. It goes back out the inn's door;
//   jail       the bot is a Guard of Falkreath (the role the site would read
//              from Discord is written into the copy's own allowed.json,
//              since its door has no site) and takes the office over the
//              relay as the Office page does (/office hold). It goes through
//              Falkreath Barracks down into the jail, steps up to a cell
//              door and looks at it (/doorlook, as a game asks at the
//              crosshair), and the line there offers it the cell's lock. It turns
//              the cell both ways (/lock and /unlock, as the lock key sends
//              them): the engine tells its game the cell's lock
//              (isLocked), the line follows, and then the law register on
//              disk (private/law.json) says so. It leaves
//              the cell in the opposite of how it found it (the engine's
//              word on the cell's lock as it came in), so the restart has
//              something to keep;
//   saved      the server is asked to stop as the box asks it (stop.json,
//              #9056), writes every save it holds and ends with 0, and the
//              world on disk holds the character with that name;
//   restart    it is started again and loads again;
//   loads back a second bot logs in as the same profile and is sent the same
//              character: its name, where it stood, and no race menu;
//   kept       it joins the relay again, is still in the jail, still the
//              guard, and the cell door offers the opposite of how it found
//              it: the office and the cell as the guard left it came back,
//              not as the game ships it.
//              It walks up and out of the barracks and presses the stables'
//              door again: the engine refuses it and says it is locked, and
//              /deeds names the stables among what it holds: the claim and
//              its lock came back with the restart;
//   towns      a new character is made for every other town there is a door
//              to in the cellar (gamemode.js CHARGEN, towns), the way the
//              first was, and starts there: the engine sends it to that
//              town's start spot, which loads the cells around it and runs
//              their scripts, and a line asked over the relay from there is
//              answered. Until #10230 only Whiterun was started in, and on
//              23 Dec 2026 a script beside Windhelm's start ended the dev
//              server under the first person who chose it (#10228).
// The server's own output goes to bot-pass-server.log beside it, and the
// last lines of it into the result, so a FAIL says what the server said. The
// voice service's goes to bot-pass-voice.log in its folder.
// The pass's own lines, each step as it starts and ends, go to bot-pass.log
// beside the result as they happen, so a pass that never ends says where it
// was (the task keeps no output of its own, and result.json is written only
// at the end; Deployment 7480554210 ran out with neither).
//
// The waits are on things the server says or writes, each with a time
// limit: nothing is sent twice, and nothing is put right after the fact.
'use strict';
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Bot, MSG, loadAddon, mintPass } = require('./bot.js');
const { VoiceRun, Relay } = require('./relay.js');
const { characters } = require('./character.js');

const LOADED = '[thornswood] gamemode client scripts ';
const NOT_LOADED = ['[thornswood] gamemode did not load', 'Bad syntax, ignoring'];
// A gamemode whose NPCs did not start closes the server to everybody and
// ends each session five seconds after it begins (npc-server-startup.ts,
// #4777). Such a load is not a world, so loads fails on it, with the reason
// the gamemode gave. Without this the bot played on until it was sent away
// and the pass named the step it was on: on 21 Dec 1.3.264 and 1.3.265
// failed at keys while the server had closed itself over the merchant ledger.
const CLOSED = '[thornswood] the NPCs did not start, so the server is closed to everybody';
const BLOB = /gamemode\.js is git blob ([0-9a-f]{40})/;
// gamemode.js's creation lines (log('chargen', ...)), and the steps whose
// FAIL carries them.
const CHARGEN = '[thornswood] chargen ';
const CHARGEN_STEPS = ['new', 'face', 'home', 'saved', 'towns'];
// The home the bot picks: a town in game/data/chargen.json, by its key.
const HOME = 'whiterun';
// The line the gamemode takes a join pass with (the join pass block, take).
const PASS_TAKEN = '[thornswood] join pass for profile ';
// A Nord, the race the game's own race menu opens on (NordRace,
// 0x13746:Skyrim.esm), with the shape unit/TestUtils.hpp sends.
const NORD = 0x13746;
// The gamemode's creation record, which its owner is sent (gamemode.js
// CHARGEN_PROPERTY, visible by the owner): in createActor among the
// properties, and after that as an UpdateProperty of its own.
const CHARGEN_PROPERTY = 'thornswoodChargen';

// The property block's lines (plog), which a FAIL from the claim on carries.
const PROPERTY = '[property] ';
const PROPERTY_STEPS = ['claim', 'keys', 'jail', 'kept'];
// The server's lines about its NPCs and traders, which a FAIL at merchants
// carries (the same filter Load-Test.js reads the load copy's log with).
const MERCHANT = /npc|merchant|trader/i;
// The character block's lines (clog), which say whether a pick was taken,
// and which a FAIL at stations carries.
const PICKS = '[thornswood character] ';
// The tick's catch in the engine (skymp5-server ts/index.ts) writes this line
// and then the error's stack, one line each. A throw there drops the rest of
// that tick's work, so what a step waited for may never come, and the world
// loading around a character fills the log's last lines with script warnings
// long before the step runs out: the 1.3.82 and 1.3.83 passes lost the error
// behind their login FAIL that way (#6346). A FAIL carries what was thrown
// while its step ran.
const TICK_THREW = 'in server.tick';
// The tick's own frame (ts/index.ts, server.tick()). A throw that something
// inside the tick caught and wrote out whole, such as the engine's handler of
// a custom packet (index.ts, console.error(e)), which is where the login runs,
// ends its stack with this frame and has no "in server.tick" line (#6346).
const TICK_FRAME = /index\.ts:192:\d+/;
const FRAME = /^\s+at /;

// What the server threw in lines[from..], in its tick or caught inside it:
// each throw's message and its first two frames, at most three throws, each
// one line.
function thrown(lines, from) {
  const out = [];
  const said = new Set();
  const one = (at) => {
    if (said.has(at)) { return; }
    said.add(at);
    const what = [lines[at].trim().replace(/^(\[[^\]]*\] )+/, '')];
    for (let j = at + 1; j < lines.length && what.length < 3 && FRAME.test(lines[j]); j++) { what.push(lines[j].trim()); }
    out.push(what.join(' ').slice(0, 400));
  };
  for (let i = from; i < lines.length && out.length < 3; i++) {
    if (lines[i].indexOf(TICK_THREW) >= 0) {
      // Its message is the line after it.
      if (i + 1 < lines.length && lines[i + 1].trim()) { one(i + 1); } else { out.push('(no message)'); }
      continue;
    }
    if (!TICK_FRAME.test(lines[i]) || !FRAME.test(lines[i])) { continue; }
    // A stack's last frames: its message is the first line above its frames.
    let k = i;
    while (k > from && FRAME.test(lines[k])) { k--; }
    if (FRAME.test(lines[k]) || (k > 0 && lines[k - 1].indexOf(TICK_THREW) >= 0)) { continue; }
    one(k);
  }
  return out;
}
// What a door says to the person who opened it (property.ts doorLine,
// DOOR_LINE_PROPERTY, visible by its owner): x is what the lock key does
// there, claim, lock or unlock, and n the building.
const DOOR_LINE = 'thornswoodDoorLine';
// The engine's Activate message, a press of E (ActivateMessage.h): 0x14 is
// the bot's own character, as the game sends it.
const ACTIVATE = 6;
const TELEPORT = 20;
// Whiterun Stables, the building nearest Whiterun's start spot, which a new
// character is sent to (chargen.json, start, Tamriel 4,-3). Its outside
// door stands in Tamriel and its other half inside the stables, each the
// other's way through (game/data/doors.json, to). The tables beside the
// gamemode must still give both doors to that building, or the pass says
// so instead of pressing a door that is no longer its.
const STABLES = { building: '165a0:Skyrim.esm', cell: 0x165a0, outside: 0x1a81e, inside: 0x16729 };
// A forge (CraftingBlackSmithForge, carrying CraftingSmithingForge) that
// stands in Tamriel, where the start spot is: Alvor's in Riverwood
// (game/data/woodworking-benches.json, riverwood, forge). The engine takes a
// press on anything in the bot's own worldspace (CheckInteractionAbility).
const FORGE = 0xd6987;
const OPEN_CONTAINER = 21;
// crafting.ts NO_PROFESSION_AT_A_BENCH, the bench gate's word to somebody
// with no trade, and the line a pick of the smith's trade hands the hammer
// with (the three starting tools).
const NO_TRADE = 'You have not chosen a profession yet';
const HAMMER = 'You are handed a hammer';
// Dead Man's Drink in Falkreath and its cook, Valga Vinicia, a guild trader
// the NPC runtime keeps (npc-population.json, keep, trader; merchant-roster
// .json): the inn's door in Tamriel, its other half inside, and her
// reference. The engine sends an actor of a plugin with its id above 2^32
// (PartOne.cpp, longFormId), and takes a press on her by her own id. A
// trader opens to somebody within 400 units of her (the trade block's
// REACH), so the bot steps up to 100 from where the engine last put her.
const INN = { outside: 0x17762, inside: 0x3a196, cell: 0x3a184, trader: 0x3a198, near: 100 };
const UPDATE_MOVEMENT = 2;
const CREATE_ACTOR = 33;
const TRADING = /^Trading with .+ in Falkreath\. Purse \d+\./;
// The files the trade block will not start without
// (npc-merchant-purses.ts, requireMerchantEvidence), which the agent copies
// from dev into the copy's private folder (BotPass.cs, Ledger).
const LEDGER = ['merchant-ledger.json', 'merchant-ledger.initialized'];
// Falkreath Jail (game/data/jails.json), reached through Falkreath Barracks:
// the barracks' outside door stands in Tamriel, its door down leads into the
// jail, and the jail's cell door starts as the plugins place it (unlocked
// since #7102), which the engine tells the bot's game when it comes in
// (#9062). Each door's 'to' in game/data/doors.json is the other half it
// comes out at. The pass's character is a Guard of Falkreath, by the role
// written into the copy's allowed.json (guardRole).
//
// beside: where the bot stands to look at the cell door. The cell door is at
// 1568, 223, -1 in the jail (Skyrim.esm, its reference's place) and the door
// down comes out at 1566, -569, 0, about 790 units off, past the lock key's
// reach (property.ts MOLD_REACH, 400), so the bot steps up to it as a guard
// walks up to it.
const JAIL = { hold: 'falkreath', role: 'Guard of Falkreath', barracks: 0xef325, jail: 0xef324,
               outside: 0xef443, out: 0xef3a2, down: 0xef3a1, up: 0xef43a, cell: 0xef434,
               beside: [1568, 150, 0] };

function stageFrom(dump) {
  try { const v = JSON.parse(dump); return v && typeof v.stage === 'string' ? v.stage : ''; } catch (e) { return ''; }
}
// The creation stage a createActor carries, or ''.
function stageIn(actor) {
  const props = Array.isArray(actor && actor.customPropsJsonDumps) ? actor.customPropsJsonDumps : [];
  const p = props.find((x) => x && x.propName === CHARGEN_PROPERTY);
  return p ? stageFrom(p.propValueJsonDump) : '';
}
// The creation stage an UpdateProperty for this character carries, or ''.
function stageOf(m, idx) {
  return m.t === MSG.UpdateProperty && m.idx === idx && m.propName === CHARGEN_PROPERTY ? stageFrom(m.dataDump) : '';
}

// The hold of the cellar door this character last opened, as an
// UpdateProperty of its creation record carries it (character-creation.ts
// activateInHall, doorTown), or ''.
function doorTownOf(m, idx) {
  if (!(m.t === MSG.UpdateProperty && m.idx === idx && m.propName === CHARGEN_PROPERTY)) { return ''; }
  try { const v = JSON.parse(m.dataDump); return v && typeof v.doorTown === 'string' ? v.doorTown : ''; } catch (e) { return ''; }
}

// THE CREATION CELLAR (#9614). A new character starts in a copy of the
// Frozen Hearth's cellar and chooses where to start by opening that hold's
// door there; the gamemode refuses "/pick town" until it has (character.ts,
// doorTownOf; Patrick, 20 Dec 2026: "remove the Panel's Hold pick and just
// use the door"). Where the cellar and the home's door are, as the copy's
// own gamemode.js holds them (character-creation.ts CHARGEN, built from
// game/data/chargen.json hall and hallDoors): the local ids of the cell and
// the door's reference in Thornswood-Content.esp, and the places of the
// door and of the spot a new character stands on. Or why it cannot say.
function hallIn(root, home) {
  let src;
  try { src = fs.readFileSync(path.join(root, 'gamemode.js'), 'utf8'); }
  catch (e) { return { why: 'the copy\'s gamemode.js does not read (' + e.message + ')' }; }
  const line = /^const CHARGEN = (\{.*\});\r?$/m.exec(src);
  if (!line) { return { why: 'the copy\'s gamemode.js has no CHARGEN line, so where the creation cellar\'s doors stand is not known' }; }
  let c;
  try { c = JSON.parse(line[1]); } catch (e) { return { why: 'the copy\'s CHARGEN line does not read (' + e.message + ')' }; }
  const local = (desc) => parseInt(String(desc || '').split(':')[0], 16);
  const door = c.hallDoors && c.hallDoors[home];
  if (!c.hall || !Array.isArray(c.hall.pos) || !door || !Array.isArray(door.pos)) {
    return { why: 'the copy\'s CHARGEN has no creation cellar with a door for ' + home };
  }
  return { cell: local(c.hall.desc), door: local(door.ref), doorPos: door.pos.map(Number), spot: c.hall.pos.map(Number) };
}

// Every town a character can start in, as the copy's own gamemode.js holds
// them (CHARGEN, towns, built from game/data/chargen.json): its key, the
// hold its welcome names, and the start spot it is sent to, whose world or
// cell is Skyrim.esm's, the first plugin, so its id is the local one. Or why
// it cannot say.
function townsIn(root) {
  let c = null;
  try { c = JSON.parse(/^const CHARGEN = (\{.*\});\r?$/m.exec(fs.readFileSync(path.join(root, 'gamemode.js'), 'utf8'))[1]); }
  catch (e) { return { why: 'the copy\'s gamemode.js has no CHARGEN line that reads, so its towns are not known' }; }
  const list = Object.values(c.towns || {});
  const bad = list.filter((t) => !t || !t.key || !t.hold || !t.start || !Array.isArray(t.start.pos) || !/^[0-9a-f]+:Skyrim\.esm$/i.test(String(t.start.desc)));
  if (!list.length || bad.length) {
    return { why: 'the copy\'s CHARGEN ' + (list.length ? 'has a town with no start spot in Skyrim.esm: ' + bad.map((t) => t && t.key).join(', ') : 'has no towns') };
  }
  return { towns: list.map((t) => ({ key: t.key, hold: t.hold, world: parseInt(t.start.desc, 16), pos: t.start.pos.map(Number) })) };
}

// The line at a door an UpdateProperty for this character carries, or null.
// The engine's word on a reference's lock (#9062): true or false when this
// message is the isLocked of that reference, else null.
function lockOf(m, refrId) {
  if (!(m.t === MSG.UpdateProperty && m.propName === 'isLocked' && (Number(m.refrId) >>> 0) === (refrId >>> 0))) { return null; }
  try { const v = JSON.parse(m.dataDump); return typeof v === 'boolean' ? v : null; } catch (e) { return null; }
}

// The engine's word on a reference's lock in a message: an isLocked update
// (lockOf), or the lock a reference comes with when the engine sends it to a
// game that comes near (CreateActor's isLocked, #9062); null when it says
// nothing of that reference's lock.
function lockNewsOf(m, refrId) {
  const v = lockOf(m, refrId);
  if (v !== null) { return v; }
  if (m.t === CREATE_ACTOR && (Number(m.refrId) >>> 0) === (refrId >>> 0) && m.props && typeof m.props.isLocked === 'boolean') {
    return m.props.isLocked;
  }
  return null;
}

function doorLineOf(m, idx) {
  if (!(m.t === MSG.UpdateProperty && m.idx === idx && m.propName === DOOR_LINE)) { return null; }
  try { const v = JSON.parse(m.dataDump); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
}

// The names on the entries of the newest pack the bot was sent (SetInventory,
// whole each time) after inbox index from, or null when none came.
function packNames(bot, from) {
  for (let i = bot.inbox.length - 1; i >= from; i--) {
    const m = bot.inbox[i].message;
    if (m && m.t === MSG.SetInventory) {
      const entries = (m.inventory && Array.isArray(m.inventory.entries)) ? m.inventory.entries : [];
      return entries.filter((e) => e && typeof e.name === 'string' && Number(e.count) > 0).map((e) => e.name);
    }
  }
  return null;
}

// The register's claim on a building (private/property.json, the property
// block's save), or null.
function claimOn(root, settings, building) {
  try {
    const doc = readJson(path.join(root, String(settings.privDir || 'private'), 'property.json'));
    const c = doc && doc.claims ? doc.claims[building] : null;
    return c && typeof c === 'object' ? c : null;
  } catch (e) { return null; }
}

// What the copy's own tables (gamemode-tables, #5191) call the stables:
// { name } when both its doors are the building's, else { why }.
function stablesIn(root) {
  const dir = path.join(root, 'gamemode-tables');
  let byDoor = null, names = null;
  try { byDoor = readJson(path.join(dir, 'BUILDING_BY_DOOR.json')); names = readJson(path.join(dir, 'BUILDING_NAME.json')); }
  catch (e) { return { why: 'the copy\'s gamemode-tables has no readable BUILDING_BY_DOOR.json and BUILDING_NAME.json (' + e.message + ')' }; }
  const desc = (id) => id.toString(16) + ':Skyrim.esm';
  const wrong = [STABLES.outside, STABLES.inside].filter((id) => byDoor[desc(id)] !== STABLES.building);
  if (wrong.length) {
    return { why: 'the copy\'s tables no longer give door ' + wrong.map(desc).join(' and ') + ' to ' + STABLES.building +
                  ', so the pass\'s door for a claim has to be picked again' };
  }
  return { name: String(names[STABLES.building] || STABLES.building) };
}

// What the copy's own tables say of Falkreath Jail: {} when its cell door is
// still that hold's and the doors the pass walks through still lead into and
// out of the jail; else { why }. How the cell starts is the engine's word,
// read when the bot comes into the jail (#9062), so the pass works whether
// the plugins lock it or not (#7102) and always leaves the cell in the
// opposite state before the restart.
function jailIn(root) {
  const dir = path.join(root, 'gamemode-tables');
  let jailDoor = null, byDoor = null;
  try {
    jailDoor = readJson(path.join(dir, 'JAIL_DOOR.json'));
    byDoor = readJson(path.join(dir, 'BUILDING_BY_DOOR.json'));
  } catch (e) { return { why: 'the copy\'s gamemode-tables has no readable JAIL_DOOR.json and BUILDING_BY_DOOR.json (' + e.message + ')' }; }
  const desc = (id) => id.toString(16) + ':Skyrim.esm';
  const cell = desc(JAIL.cell);
  if (jailDoor[cell] !== JAIL.hold) {
    return { why: 'the copy\'s tables no longer give cell door ' + cell + ' to ' + JAIL.hold + '\'s jail, ' +
                  'so the pass\'s cell has to be picked again' };
  }
  const wrong = [[JAIL.outside, JAIL.barracks], [JAIL.out, JAIL.barracks], [JAIL.up, JAIL.barracks], [JAIL.down, JAIL.jail]]
    .filter(([d, b]) => byDoor[desc(d)] !== desc(b));
  if (wrong.length) {
    return { why: 'the copy\'s tables no longer give ' + wrong.map(([d, b]) => desc(d) + ' to ' + desc(b)).join(' and ') +
                  ', so the pass\'s way into Falkreath Jail has to be picked again' };
  }
  return {};
}

// The law register's word on the cell (private/law.json, the property
// block's saveLaw): true locked, false unlocked, undefined when no guard has
// turned it.
function cellOn(root, settings) {
  try {
    const doc = readJson(path.join(root, String(settings.privDir || 'private'), 'law.json'));
    return doc && doc.cells ? doc.cells[JAIL.cell.toString(16) + ':Skyrim.esm'] : undefined;
  } catch (e) { return undefined; }
}

function readJson(file) {
  return JSON.parse(String(fs.readFileSync(file, 'utf8')).replace(/^﻿/, ''));
}

// #10135. LoadOrder.cs, in Skyrim.ccc order. OwnGame places a free creation
// only if plugins.txt enables it. Assuming Fish just because the server has
// its file would let build 1.3.274 through again. The resource pack is part
// of the base game even when the list says nothing about it.
const MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'];
const FREE_CREATION = ['ccBGSSSE001-Fish.esm', 'ccQDRSSE001-SurvivalMode.esl', 'ccBGSSSE037-Curios.esl', 'ccBGSSSE025-AdvDSGS.esm'];

function trialPlugins(root, settings, folder) {
  const enabled = new Map();
  for (const raw of fs.readFileSync(path.join(folder, 'plugins.txt'), 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('*')) { continue; }
    const name = line.slice(1).trim();
    if (!name) { continue; }
    if (!/^[^\\/:*?"<>|\x00-\x1f]+\.es[mpl]$/i.test(name)) { throw new Error('invalid plugin in plugins.txt: ' + name); }
    const key = name.toLowerCase();
    if (!enabled.has(key)) { enabled.set(key, name); }
  }
  if (!enabled.size) { throw new Error('plugins.txt enables no plugins'); }

  // Use only the files the agent staged, and only for their TES4 flags.
  // Neither the settings order nor the manifest decides a game's indices.
  const files = new Map(settings.loadOrder.map(file => [path.basename(file).toLowerCase(), file]));
  const full = MASTERS.slice();
  const light = [];
  const seen = new Set(full.map(n => n.toLowerCase()));
  const ccc = FREE_CREATION.filter(n => enabled.has(n.toLowerCase())).concat('_ResourcePack.esl');
  for (const name of [...ccc, ...enabled.values()]) {
    const key = name.toLowerCase();
    if (seen.has(key)) { continue; }
    seen.add(key);
    if (key.endsWith('.esl')) { light.push(name); continue; }
    const file = files.get(key);
    if (!file) { throw new Error('No staged header for ' + name + ' from plugins.txt at full position ' + full.length + ' or light position ' + light.length); }
    const head = Buffer.alloc(12);
    const fd = fs.openSync(file, 'r');
    try {
      if (fs.readSync(fd, head, 0, head.length, 0) !== head.length || head.toString('ascii', 0, 4) !== 'TES4') {
        throw new Error('Invalid TES4 header for ' + name);
      }
    } finally { fs.closeSync(fd); }
    ((head.readUInt32LE(8) & 0x200) ? light : full).push(name);
  }

  // server-manifest.ts publishes synchronously before the engine announces
  // the load. BotPass.Prepare starts the copy without a previous manifest.
  const published = readJson(path.resolve(root, settings.dataDir || 'data', 'api', 'servers', 'thornswood', 'manifest.json'));
  function compare(kind, game, field) {
    const server = published && published[field];
    if (!Array.isArray(server)) { throw new Error('The published manifest has no ' + field + ' list'); }
    for (let i = 0; i < Math.max(game.length, server.length); i++) {
      const name = server[i] && server[i].filename;
      if (!game[i] || typeof name !== 'string' || name.trim().toLowerCase() !== game[i].toLowerCase()) {
        throw new Error(kind + ' position ' + i + ': the game has ' + (game[i] || 'nothing') +
          ', the server has ' + (i >= server.length ? 'nothing' : name || 'no filename'));
      }
    }
  }
  compare('full', full, 'mods');
  compare('light', light, 'light');
  return full.length + ' full and ' + light.length + ' light plugins in the same order';
}

// git's id for a file's bytes, which the gamemode logs as it loads.
function gitBlob(file) {
  const b = fs.readFileSync(file);
  return crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex');
}

function face(name) {
  return {
    isFemale: false, raceId: NORD, weight: 50, skinColor: -1, hairColor: -1,
    headpartIds: [], headTextureSetId: 0, tints: [], name,
    options: new Array(19).fill(0), presets: new Array(4).fill(0)
  };
}

// The character with this profile id in the world folder, or null. It is
// read as character.js reads every world (the restore rehearsal and the
// nightly count read the same way, #5287): the engine names a form's file by
// its local id in hex with no plugin (FormDesc::ToString with %x,
// FileDatabase): 0xff000800 is 800.json and 0xff00080a is 80a.json, so
// reading digits alone misses characters. It is how the first pass to reach
// saved failed (#5379).
function formOf(root, settings, profileId) {
  let all = [];
  try { all = characters(root, settings); } catch (e) { return null; }
  const c = all.find((x) => x.profileId === profileId);
  return c ? c.form : null;
}

function nameIn(form) {
  if (!form || !form.appearanceDump) { return ''; }
  try {
    const a = typeof form.appearanceDump === 'string' ? JSON.parse(form.appearanceDump) : form.appearanceDump;
    return a && typeof a.name === 'string' ? a.name : '';
  } catch (e) { return ''; }
}

// One run of the server in root: node dist_back/skymp5-server.js, as the
// server's task starts it, its output kept and read line by line.
class ServerRun {
  constructor(root, spawn, logFile) {
    this.root = root;
    this.spawn = spawn;
    this.logFile = logFile;
    this.child = null;
    this.lines = [];
    this.tail = [];
    this.exited = null;
    this.partial = '';
  }

  start() {
    this.lines = [];
    this.exited = null;
    this.partial = '';
    this.child = this.spawn(this.root);
    const take = (chunk) => {
      const text = this.partial + String(chunk);
      const parts = text.split(/\r?\n/);
      this.partial = parts.pop();
      for (const l of parts) {
        this.lines.push(l);
        this.tail.push(l);
        if (this.tail.length > 60) { this.tail.shift(); }
        try { fs.appendFileSync(this.logFile, l + '\n'); } catch (e) { /* the result still holds the tail */ }
      }
    };
    this.child.stdout.on('data', take);
    this.child.stderr.on('data', take);
    this.child.on('exit', (code, signal) => { this.exited = { code, signal }; });
  }

  // Until the server says how the gamemode load went: '' when the gamemode
  // with this blob loaded, else why not.
  async awaitLoad(blob, ms) {
    const end = Date.now() + ms;
    let seen = 0;
    let said = '';
    for (;;) {
      for (; seen < this.lines.length; seen++) {
        const l = this.lines[seen];
        const m = BLOB.exec(l);
        if (m) { said = m[1]; continue; }
        if (l.indexOf(LOADED) >= 0) {
          if (said === blob) { return ''; }
          return said ? 'a different gamemode loaded, git blob ' + said + ', not ' + blob
            : 'a gamemode loaded without saying which it is';
        }
        if (NOT_LOADED.some((x) => l.indexOf(x) >= 0)) { return 'the gamemode did not load: ' + l.trim(); }
        if (l.indexOf(CLOSED) >= 0) { return 'the gamemode loaded but closed the server: ' + l.slice(l.indexOf(CLOSED) + 13).trim(); }
      }
      if (this.exited) { return 'the server ended (' + JSON.stringify(this.exited) + ') before the gamemode loaded'; }
      if (Date.now() > end) { return 'the server said nothing about the gamemode loading within ' + Math.round(ms / 1000) + ' s'; }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  // Asked to stop the way the box and its deploy agent ask the server
  // (#9056): stop.json in its data folder, naming its process. Between two
  // ticks it writes every save it has accepted and ends, with 0 once they
  // are written. Ending the process instead (kill) throws away what was not
  // written yet: on 22 Dec the cell lock the pass had turned 1.6 s before
  // its stop came back unlocked after the restart, though the gamemode's
  // own register said locked. '' once it ended with its saves written, else
  // why not. A server that does not end in ms is then ended, and that is
  // said as a failure, since what it held is lost.
  async stop(ms) {
    if (!this.child || this.exited) { return ''; }
    let dataDir = './data';
    try {
      const s = readJson(path.join(this.root, 'server-settings.json'));
      if (s && typeof s.dataDir === 'string' && s.dataDir) { dataDir = s.dataDir; }
    } catch (e) { /* the engine's default, as it reads none */ }
    const file = path.resolve(this.root, dataDir, 'stop.json');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ pid: this.child.pid }));
    } catch (e) {
      this.child.kill();
      return 'stop.json could not be written to ' + file + ' (' + e.message + '), so the server was ended without writing its saves';
    }
    const from = this.lines.length;
    const end = Date.now() + ms;
    while (!this.exited && Date.now() < end) { await new Promise((r) => setTimeout(r, 50)); }
    if (!this.exited) {
      this.child.kill();
      return 'the server did not end within ' + Math.round(ms / 1000) + ' s of being asked to stop by ' + file +
        ', so it was ended, and the saves it held were lost';
    }
    if (this.exited.code !== 0) {
      const said = this.lines.slice(from).filter((l) => l.indexOf('[thornswood] stop') >= 0).map((l) => l.trim());
      return 'asked to stop, the server ended with ' + JSON.stringify(this.exited) + ', not 0 with every save written' +
        (said.length ? ': ' + said.join(' | ') : ', and it said nothing about its saves');
    }
    return '';
  }
}

function spawnNode(root) {
  return childProcess.spawn(process.execPath, ['dist_back/skymp5-server.js'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
}

// The copy's own join pass key, in its own private folder (privDir), which
// starts empty: the agent never copies dev's (BotPass.cs). The gamemode
// checks a join pass against it, and the bot signs its pass with it.
function doorKey(root, settings) {
  const dir = path.join(root, String(settings.privDir || 'private'));
  fs.mkdirSync(dir, { recursive: true });
  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(path.join(dir, 'door.json'), JSON.stringify({ passKey: key }));
  return key;
}

// The roles the door reads, in the copy's own private folder. On dev the door
// fetches them from the site, which reads them from Discord, and writes them
// to allowed.json (door.ts, the refresh); the copy's door.json names no site,
// so nothing fetches and this file is the whole of what it reads. Written the
// way the site's answer lands: this profile alone, with the Guard of
// Falkreath role, and the door watching only (enforce false), as on dev.
function guardRole(root, settings, profileId) {
  const dir = path.join(root, String(settings.privDir || 'private'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'allowed.json'), JSON.stringify({
    enforce: false, profiles: [profileId], offices: { [profileId]: { guard: [JAIL.hold] } },
    note: 'Written by the bot pass (scripts/bot/Bot-Pass.js) in its throwaway copy.'
  }));
}

// The pass. opts: { root, id, loadMs, stepMs, spawn, addon, profileId, log,
// voiceFrom (the voice files, the bot's own folder when unset), voiceDir
// (where the voice copy runs, <root>/../voice when unset), voiceMs (how long
// the voice service may take to say it is listening, stepMs when unset) }.
// Returns { ok, lines: [{ step, ok, detail }], blob, tail }.
async function pass(opts) {
  const root = path.resolve(opts.root);
  const log = opts.log || (() => {});
  const loadMs = opts.loadMs || 600000;
  const stepMs = opts.stepMs || 60000;
  // Starting the voice service is a process coming up, which takes as long as
  // the machine is busy; the wait ends at its listening line, and this clock
  // only bounds a service that hangs. A caller that shortens stepMs for the
  // steps it breaks keeps this one apart.
  const voiceMs = opts.voiceMs || stepMs;
  const lines = [];
  // A FAIL from the character on says what the gamemode's creation said
  // about it (the copy has nobody else on it), so the Deployment's log holds
  // the reason and nobody has to fetch the server's log off the box.
  // The same for a claim, from the property block's lines.
  const said = (step) => {
    const which = CHARGEN_STEPS.includes(step) ? [CHARGEN, 'creating it'] : PROPERTY_STEPS.includes(step) ? [PROPERTY, 'the stables']
      : step === 'stations' ? [PICKS, 'the trade it picked'] : null;
    if (which && step === 'jail') { which[1] = 'the guard and the cell'; }
    if (step === 'merchants') {
      const c = server.lines.filter((l) => MERCHANT.test(l)).slice(-3).map((l) => l.trim().slice(0, 300));
      return c.length ? '. The gamemode said: ' + c.join(' | ') : '. The gamemode said nothing about its NPCs or traders';
    }
    if (!which) { return ''; }
    const c = server.lines.filter((l) => l.indexOf(which[0]) >= 0).slice(-3).map((l) => l.trim().slice(0, 300));
    return c.length ? '. The gamemode said: ' + c.join(' | ') : '. The gamemode said nothing about ' + which[1];
  };
  // Where the server's output stood when the step before this one ended (a
  // restart starts a new list of lines, read from its first).
  let stepLines = null;
  let stepFrom = 0;
  const say = (step, ok, detail) => {
    if (!ok) {
      detail += said(step);
      const t = thrown(server.lines, server.lines === stepLines ? stepFrom : 0);
      if (t.length) { detail += '. The server threw: ' + t.join(' | '); }
      if (server.exited && !/server ended|asked to stop/.test(detail)) { detail += '. The server ended (' + JSON.stringify(server.exited) + ')'; }
    }
    stepLines = server.lines;
    stepFrom = server.lines.length;
    lines.push({ step, ok, detail }); log((ok ? 'PASS  ' : 'FAIL  ') + step + ': ' + detail); return ok;
  };
  const settings = readJson(path.join(root, 'server-settings.json'));
  const port = Number(settings.port);
  const password = settings.password === undefined ? '' : String(settings.password);
  const blob = gitBlob(path.join(root, 'gamemode.js'));
  // A profile no real character has: the agent's throwaway world starts
  // empty, and the number says it was a bot.
  const profileId = opts.profileId || 1900000000 + crypto.randomInt(0, 90000000);
  const name = 'Bot Pass ' + profileId;
  const server = new ServerRun(root, opts.spawn || spawnNode, path.join(root, 'bot-pass-server.log'));
  const voice = new VoiceRun({ from: opts.voiceFrom || __dirname, dir: opts.voiceDir || path.join(path.dirname(root), 'voice'),
                               port: settings.thornswoodVoicePort === 0 ? 0 : Number(settings.thornswoodVoicePort), log });
  const result = () => ({ ok: lines.length > 0 && lines.every((l) => l.ok), lines, blob, profileId,
                          tail: server.tail.slice(), voiceTail: voice.tail.slice() });
  const bots = [];
  const relays = [];
  let addon = null;
  let why = '';
  // A FAIL on the relay says what the voice service said last.
  const voiceSaid = () => voice.tail.length ? '. The voice service said: ' + voice.tail.slice(-3).map((l) => l.trim().slice(0, 300)).join(' | ') : '';
  // E on a door, as the game sends it: the gamemode writes the line at the
  // door on the character (onActivate, touched) and, when it lets the press
  // through, the engine opens the door and sends the character through it
  // (MpObjectReference::ProcessActivateNormal, a TeleportMessage). Returns
  // the line once both have come.
  const press = async (bot, idx, door, to, what) => {
    const at = bot.inbox.length;
    log('the bot presses E on ' + what + ', ' + door.toString(16));
    bot.send({ t: ACTIVATE, data: { caster: 0x14, target: door, isSecondActivation: false } }, true);
    const line = await bot.until(() => {
      for (let i = bot.inbox.length - 1; i >= at; i--) { const l = bot.inbox[i].message && doorLineOf(bot.inbox[i].message, idx); if (l) { return l; } }
      return null;
    }, stepMs, 'line at ' + what + ' after pressing it');
    await bot.until(() => bot.inbox.slice(at).some((x) => x.message && x.message.t === TELEPORT && x.message.idx === idx &&
      Number(x.message.worldOrCell) === to), stepMs, 'the door opening and taking it through (to ' + to.toString(16) + ')');
    return line;
  };
  // E on a door the server keeps locked: the engine refuses the press before
  // the gamemode hears of it and tells the game it is locked (#9062,
  // LockLetsPress); answers whether it said so with nothing opening first.
  const refusedAt = async (bot, idx, door, what) => {
    const at = bot.inbox.length;
    log('the bot presses E on ' + what + ', ' + door.toString(16));
    bot.send({ t: ACTIVATE, data: { caster: 0x14, target: door, isSecondActivation: false } }, true);
    const told = await bot.until(() => {
      for (let i = at; i < bot.inbox.length; i++) {
        const m = bot.inbox[i].message;
        if (m && m.t === TELEPORT && m.idx === idx) { return { opened: true }; }
        if (m && lockOf(m, door) !== null) { return { locked: lockOf(m, door) }; }
      }
      return null;
    }, stepMs, 'the engine refusing ' + what + ' or opening it');
    return told.locked === true && !told.opened;
  };
  // E on a door that only takes the bot through it: the same press, waiting
  // for the engine to send it through and not for a line.
  const through = async (bot, idx, door, to, what) => {
    const at = bot.inbox.length;
    log('the bot presses E on ' + what + ', ' + door.toString(16));
    bot.send({ t: ACTIVATE, data: { caster: 0x14, target: door, isSecondActivation: false } }, true);
    const tp = await bot.until(() => { const x = bot.inbox.slice(at).find((y) => y.message && y.message.t === TELEPORT && y.message.idx === idx &&
      Number(y.message.worldOrCell) === to); return x ? x.message : null; }, stepMs, what + ' opening and taking it through (to ' + to.toString(16) + ')');
    return tp;
  };
  // Joins the relay as this bot and sends its join pass over it, which every
  // session needs; answers the relay once the gamemode took the pass.
  const joinRelay = async (bot, pid, key, what) => {
    const r = new Relay(voice, { profileId: pid, name: bot.name, log });
    relays.push(r);
    await r.connect(stepMs);
    const now = Date.now();
    const serverName = String(settings.thornswoodServer || '').trim().toLowerCase() || 'main';
    const seenAt = server.lines.length;
    r.say('/joinpass ' + mintPass(key, { p: pid, s: serverName, v: 'bot pass', d: 'bot-' + pid, i: now, x: now + 3600000 }));
    await bot.until(() => server.lines.slice(seenAt).some((l) => l.indexOf(PASS_TAKEN + pid) >= 0),
      stepMs, 'word from the gamemode that it took the ' + what + ' sent over the relay');
    return r;
  };
  // A move to pos, as the game sends one: it echoes the newest teleport the
  // engine sent this character.
  const stepTo = (bot, worldOrCell, pos) => {
    const idx = bot.character.idx;
    let seq = 0;
    for (const x of bot.inbox) { if (x.message && x.message.t === TELEPORT && x.message.idx === idx) { seq = Number(x.message.teleportSeq) || 0; } }
    bot.send({ t: UPDATE_MOVEMENT, idx, data: { worldOrCell, pos, rot: [0, 0, 0], direction: 0,
      healthPercentage: 1, speed: 0, runMode: 'Standing', isInJumpState: false, isSneaking: false, isBlocking: false,
      isWeapDrawn: false, isDead: false, teleportSeq: seq } }, true);
  };
  // Up to a hold's door in the creation cellar and E on it, as a person
  // does; ends once the gamemode marked that hold in the creation record
  // (doorTown), which it asks for before it takes a home.
  const openHoldDoor = async (bot, home) => {
    const me = bot.character;
    const hall = hallIn(root, home);
    if (hall.why) { throw new Error(hall.why); }
    const cell = Number(me.transform && me.transform.worldOrCell) >>> 0;
    if ((cell & 0xffffff) !== hall.cell) {
      throw new Error('the character was sent standing in ' + cell.toString(16) + ', not in the creation cellar (' +
        hall.cell.toString(16) + ' of Thornswood-Content.esp), so it has no door to choose its home by');
    }
    // The cellar's plugin index is the top byte of the cell the engine put
    // the character in; the door's reference is in the same plugin.
    const door = (cell - hall.cell) + hall.door;
    // A step in front of the door, on the cellar's side of it: 100 units
    // from it toward the spot a new character stands on, inside the 240 a
    // press on a hall door is taken from (character-creation.ts).
    const toward = [hall.spot[0] - hall.doorPos[0], hall.spot[1] - hall.doorPos[1]];
    const len = Math.hypot(toward[0], toward[1]) || 1;
    const at = [hall.doorPos[0] + 100 * toward[0] / len, hall.doorPos[1] + 100 * toward[1] / len, hall.doorPos[2]];
    log('the bot steps up to the ' + home + ' door in the creation cellar, at ' + at.map((x) => Math.round(x)).join(','));
    stepTo(bot, cell, at);
    const pressedAt = bot.inbox.length;
    log('the bot presses E on the ' + home + ' door, ' + door.toString(16));
    bot.send({ t: ACTIVATE, data: { caster: 0x14, target: door, isSecondActivation: false } }, true);
    await bot.until(() => bot.inbox.slice(pressedAt).some((x) => x.message && doorTownOf(x.message, me.idx) === home),
      stepMs, 'the ' + home + ' door marking that hold in the creation record after it was pressed');
  };
  // A new character made and started in a town: login, join pass, face,
  // door, home, then the start spot and an answer from there. The answer
  // comes a tick after the engine loaded the cells around the start and ran
  // their scripts, so a server one of them ended does not give it.
  const startIn = async (town, pid, key) => {
    let heard = null;
    const bot = new Bot(addon, { port, password, name: 'bot for ' + town.key, log });
    bots.push(bot);
    // A server that ended says nothing more: say that, not a wait run out.
    const up = (test) => () => {
      const v = test();
      if (!v && server.exited) { throw new Error('the server ended (' + JSON.stringify(server.exited) + ')'); }
      return v;
    };
    let doing = 'logging in';
    try {
      await bot.connect(stepMs);
      const me = await bot.login(pid, null, stepMs);
      doing = 'joining the relay';
      heard = await joinRelay(bot, pid, key, 'join pass');
      doing = 'making its face';
      const from = bot.inbox.length;
      bot.send({ t: 4, idx: me.idx, data: face('Bot Pass ' + pid) }, true);
      await bot.until(up(() => bot.inbox.slice(from).some((x) => x.message && stageOf(x.message, me.idx) === 'choosing')),
        stepMs, 'creation moving on to choosing after the face was sent');
      doing = 'opening the door';
      await openHoldDoor(bot, town.key);
      doing = 'starting there';
      const at = bot.inbox.length;
      heard.say('/pick town ' + town.key);
      const tp = await bot.until(up(() => { const x = bot.inbox.slice(at).find((y) => y.message && y.message.t === TELEPORT && y.message.idx === me.idx); return x ? x.message : null; }),
        stepMs, 'the engine sending it to the start spot');
      const off = Math.hypot(...town.pos.map((x, i) => x - Number(tp.pos[i])));
      if (Number(tp.worldOrCell) !== town.world || !(off <= 1)) {
        throw new Error('it was sent to ' + JSON.stringify(tp.pos) + ' in ' + Number(tp.worldOrCell).toString(16) + ', not to its start spot, ' +
          JSON.stringify(town.pos) + ' in ' + town.world.toString(16));
      }
      await bot.until(up(() => bot.inbox.slice(at).some((x) => x.message && stageOf(x.message, me.idx) === 'done')), stepMs, 'creation ending');
      await heard.until(up(() => heard.said(0).some((t) => t.indexOf('Welcome to ' + town.hold + ',') === 0)), stepMs, 'the welcome to ' + town.hold + ' over the relay');
      doing = 'standing at the start';
      stepTo(bot, town.world, town.pos);
      const asked = heard.heard.length;
      heard.say('/needs');
      await heard.until(up(() => heard.said(asked).some((t) => /^Hunger \d+% /.test(t))), stepMs, 'an answer to /needs over the relay');
    } catch (e) {
      const back = heard ? heard.said(0) : [];
      throw new Error(town.key + ', ' + doing + ': ' + e.message + (back.length ? '. Over the relay it was told: ' + back.slice(-2).join(' | ').slice(0, 300) : ''));
    }
    heard.close();
    bot.close();
  };
  // The line at the cell door, as a guard's game gets it: it looks at the
  // door, and its game asks the server what the lock key would do there
  // (/doorlook, the front's crosshair), since a press on a locked cell is
  // refused before the gamemode hears of it (#9062). Coming in by the door
  // down (tp, its teleport), it first steps up beside the cell door.
  const atCell = async (bot, idx, said, tp) => {
    if (tp) {
      log('the bot steps up beside the cell door, at ' + JAIL.beside.join(','));
      bot.send({ t: UPDATE_MOVEMENT, idx, data: { worldOrCell: JAIL.jail, pos: JAIL.beside.slice(), rot: [0, 0, 0], direction: 0,
        healthPercentage: 1, speed: 0, runMode: 'Standing', isInJumpState: false, isSneaking: false, isBlocking: false,
        isWeapDrawn: false, isDead: false, teleportSeq: Number(tp.teleportSeq) || 0 } }, true);
    }
    const at = bot.inbox.length;
    log('the bot looks at the cell door, ' + JAIL.cell.toString(16));
    said.say('/doorlook ' + JAIL.cell.toString(16));
    return bot.until(() => {
      for (let i = bot.inbox.length - 1; i >= at; i--) { const l = bot.inbox[i].message && doorLineOf(bot.inbox[i].message, idx); if (l) { return l; } }
      return null;
    }, stepMs, 'the line at the cell door after looking at it');
  };
  try {
    if (!(port > 0)) { say('loads', false, 'server-settings.json names no port'); return result(); }
    if (settings.thornswoodRequirePass !== false) {
      say('loads', false, 'this server holds every login for a join pass (thornswoodRequirePass is not false), so it is not a bot pass copy');
      return result();
    }
    log('loading the engine\'s addon, scam_native.node');
    addon = opts.addon || loadAddon(root);
    const key = doorKey(root, settings);
    guardRole(root, settings, profileId);

    // The voice service first, as on the box: the gamemode pushes positions
    // to it and collects commands from it from the moment it loads.
    log('the voice service starts beside the copy');
    why = await voice.start(voiceMs);
    if (why) { say('loads', false, 'the voice service beside the copy did not start: ' + why + voiceSaid()); return result(); }
    // Given port 0, the service bound a free one and said it (#6050); the
    // gamemode reads the port from server-settings.json as it loads, so the
    // port goes there before the server starts.
    if (settings.thornswoodVoicePort === 0) {
      const file = path.join(root, 'server-settings.json');
      const doc = readJson(file);
      doc.thornswoodVoicePort = voice.port;
      fs.writeFileSync(file, JSON.stringify(doc, null, 2));
      settings.thornswoodVoicePort = voice.port;
      log('the voice service took port ' + voice.port + ', written to server-settings.json');
    }

    server.start();
    log('the server started; it has ' + Math.round(loadMs / 1000) + ' s to say gamemode.js loaded');
    why = await server.awaitLoad(blob, loadMs);
    if (!say('loads', why === '', why || 'gamemode.js, git blob ' + blob.slice(0, 12) + ', loaded')) { return result(); }

    try {
      say('plugins', true, trialPlugins(root, settings, path.join(path.dirname(root), 'bot')));
    } catch (e) { say('plugins', false, e.message); return result(); }

    const first = new Bot(addon, { port, password, name: 'bot', log });
    bots.push(first);
    try {
      log('a bot connects to port ' + port);
      await first.connect(stepMs);
      const me = await first.login(profileId, null, stepMs);
      say('login', me.isMe === true, 'profile ' + profileId + ' was sent its character, idx ' + me.idx);
    } catch (e) { say('login', false, e.message); return result(); }
    const me = first.character;

    // The relay, as the game's chat page joins it, and the join pass the
    // launcher sends over it, which every session needs within three minutes
    // or the gamemode ends it (the join pass block, sweep).
    let relay = null;
    try {
      log('the bot joins the voice service and sends its join pass');
      relay = await joinRelay(first, profileId, key, 'join pass');
      say('relay', true, 'the bot joined the voice service with a join token and the gamemode took its join pass over it');
    } catch (e) {
      const refused = server.lines.filter((l) => l.indexOf('[thornswood] join pass from profile ' + profileId) >= 0).slice(-1);
      say('relay', false, e.message + (refused.length ? '. The gamemode said: ' + refused[0].trim().slice(0, 300) : '') + voiceSaid());
      return result();
    }
    const props = me.props || {};
    if (props.isRaceMenuOpen !== true) {
      say('new', false, 'the character was sent with the race menu ' + (props.isRaceMenuOpen === undefined ? 'not named' : 'closed') + ', so it was not made new');
      return result();
    }
    // Creation is open from the first packet: the gamemode opens it before
    // the engine hands the character over, so the stage comes in createActor
    // among the properties its owner may see. Its plain clothes are already
    // in the pack there too, so no later inventory message says creation
    // began; waiting for one is how the second real pass (Deployment
    // 7476990469) failed at new.
    const stage = stageIn(me);
    if (!say('new', stage === 'appearance', stage === 'appearance'
      ? 'a new character: the race menu is open and creation is open at the face'
      : (stage ? 'the character came with creation at stage ' + stage + ', not appearance, so the gamemode did not make it new'
        : 'the character came with no creation stage, so the gamemode did not open creation for it'))) {
      return result();
    }

    // What moves creation on is the gamemode setting the stage to choosing
    // when the face lands. The race menu's close is not sent: the engine
    // closes it as it takes the face (ActionListener::OnUpdateAppearance),
    // the game closed its own menu before it sent one, and the gamemode's
    // closeRaceMenu then finds it closed and sends nothing
    // (PartOne::SetRaceMenuOpen). Waiting for that close is how the first
    // real pass (Deployment 7475814060) failed at face.
    const sentAt = first.inbox.length;
    log('the bot sends a face');
    first.send({ t: 4, idx: me.idx, data: face(name) }, true);
    try {
      await first.until(() => first.inbox.slice(sentAt).some((x) => x.message && stageOf(x.message, me.idx) === 'choosing'),
        stepMs, 'creation moving on to choosing after the face was sent');
      say('face', true, 'the face was taken and creation moved on to choosing a home');
    } catch (e) { say('face', false, e.message); return result(); }

    // The home: the bot walks up to its hold's door in the creation cellar
    // and presses it, as a person does, and the gamemode marks that hold in
    // the creation record (doorTown). Then the home is picked over the relay
    // as the panel's Start picks it, which the gamemode takes only for the
    // door opened, and it ends creation (arriveAt) and says the welcome.
    let heardAt = relay.heard.length;
    try {
      await openHoldDoor(first, HOME);
    } catch (e) { say('home', false, e.message); return result(); }
    const inboxAt = first.inbox.length;
    log('the bot picks its home, ' + HOME);
    relay.say('/pick town ' + HOME);
    try {
      await first.until(() => first.inbox.slice(inboxAt).some((x) => x.message && stageOf(x.message, me.idx) === 'done'),
        stepMs, 'creation ending after the home was picked over the relay');
      await relay.until(() => relay.said(heardAt).some((t) => /^Welcome to /.test(t)), stepMs, 'the welcome over the relay');
      say('home', true, 'the home was picked over the relay, creation ended and the gamemode said: ' +
        relay.said(heardAt).find((t) => /^Welcome to /.test(t)));
    } catch (e) {
      const back = relay.said(heardAt);
      say('home', false, e.message + (back.length ? '. Over the relay it was told: ' + back.slice(-2).join(' | ').slice(0, 300) : ''));
      return result();
    }

    heardAt = relay.heard.length;
    log('the bot asks for its needs');
    relay.say('/needs');
    try {
      const line = await relay.until(() => relay.said(heardAt).find((t) => /^Hunger \d+% /.test(t)), stepMs, 'an answer to /needs over the relay');
      say('needs', true, 'the needs answered over the relay: ' + line.slice(0, 200));
    } catch (e) {
      const back = relay.said(heardAt);
      say('needs', false, e.message + (back.length ? '. Over the relay it was told: ' + back.slice(-2).join(' | ').slice(0, 300) : ''));
      return result();
    }

    // The stables: a door pressed, the line it offers, and Claim.
    const stables = stablesIn(root);
    if (stables.why) { say('claim', false, stables.why); return result(); }
    const told = (from) => {
      const back = relay.said(from);
      return back.length ? '. Over the relay it was told: ' + back.slice(-2).join(' | ').slice(0, 300) : '';
    };
    heardAt = relay.heard.length;
    let packAt = first.inbox.length;
    try {
      const line = await press(first, me.idx, STABLES.outside, STABLES.cell, 'the stables\' outside door');
      if (line.x !== 'claim' || line.n !== stables.name) {
        throw new Error('the line at the door offers ' + JSON.stringify(line.x) + ' at ' + JSON.stringify(line.n) + ', not claim at ' + stables.name);
      }
      log('the bot presses Claim');
      relay.say('/claim ' + STABLES.outside.toString(16));
      const answer = await relay.until(() => relay.said(heardAt).find((t) => t.indexOf('You claim ' + stables.name + '.') === 0),
        stepMs, 'an answer to /claim over the relay');
      const deed = 'Deed to ' + stables.name;
      await first.until(() => (packNames(first, packAt) || []).some((n) => n.indexOf(deed) === 0), stepMs, 'the deed in its pack');
      const c = await first.until(() => { const x = claimOn(root, settings, STABLES.building); return x && x.by === profileId ? x : null; },
        stepMs, 'its claim in the register, ' + path.join(String(settings.privDir || 'private'), 'property.json'));
      say('claim', true, 'the door offered Claim at ' + stables.name + ', and the gamemode said: ' + answer.slice(0, 120) +
        ' The deed is in its pack and the register holds the claim');
    } catch (e) { say('claim', false, e.message + told(heardAt)); return result(); }

    heardAt = relay.heard.length;
    try {
      const master = 'Master key to ' + stables.name + ', no. ';
      if (!(packNames(first, packAt) || []).some((n) => n.indexOf(master) === 0)) {
        throw new Error('no master key came with the deed: its pack holds ' + JSON.stringify(packNames(first, packAt) || []));
      }
      packAt = first.inbox.length;
      const line = await press(first, me.idx, STABLES.inside, 0x3c, 'the stables\' inside door');
      if (line.x !== 'lock') { throw new Error('the line at the inside door offers ' + JSON.stringify(line.x) + ', not lock, to the one who holds it'); }
      const lineAt = first.inbox.length;
      log('the bot presses Lock');
      relay.say('/lock ' + STABLES.inside.toString(16));
      // A turned lock is not said in the chat (property.ts, SAID IN THE CHAT,
      // OR SEEN AT THE DOOR): the engine and the line at the door show it.
      // The engine tells the games that have a door's cell when its lock
      // turns (SendLockProperty, to that door's listeners), so a game that
      // has just come out of the stables hears of the outside door it stands
      // by, never of the inside one behind it.
      await first.until(() => first.inbox.slice(lineAt).some((x) => x.message && lockOf(x.message, STABLES.outside) === true),
        stepMs, 'the engine telling its game the stables\' outside door is locked');
      await first.until(() => first.inbox.slice(lineAt).some((x) => { const l = x.message && doorLineOf(x.message, me.idx); return l && l.x === 'unlock'; }),
        stepMs, 'the line at the door offering Unlock');
      say('keys', true, 'the master key came with the deed; Lock was pressed at the inside door' +
        ', the engine says the door is locked and it now offers Unlock');
    } catch (e) { say('keys', false, e.message + told(heardAt)); return result(); }

    // A station: shut to somebody with no trade, open once they have one.
    heardAt = relay.heard.length;
    const opened = (from) => first.inbox.slice(from).some((x) => x.message && x.message.t === OPEN_CONTAINER && Number(x.message.target) === FORGE);
    try {
      let at = first.inbox.length;
      log('the bot presses E on the forge, ' + FORGE.toString(16) + ', with no trade');
      first.send({ t: ACTIVATE, data: { caster: 0x14, target: FORGE, isSecondActivation: false } }, true);
      const refused = await relay.until(() => relay.said(heardAt).find((t) => t.indexOf(NO_TRADE) === 0), stepMs,
        'the forge\'s refusal over the relay to somebody with no trade');
      first.pump();
      if (opened(at)) { throw new Error('the forge opened for somebody with no trade, though the gamemode said: ' + refused); }
      heardAt = relay.heard.length;
      log('the bot picks Smith, Platewright');
      relay.say('/pick profession smith platewright');
      await relay.until(() => relay.said(heardAt).find((t) => t.indexOf(HAMMER) === 0), stepMs, 'the hammer a new smith is handed');
      at = first.inbox.length;
      log('the bot presses E on the forge again, a smith');
      first.send({ t: ACTIVATE, data: { caster: 0x14, target: FORGE, isSecondActivation: false } }, true);
      await first.until(() => opened(at), stepMs, 'the forge opening for a smith with a hammer');
      say('stations', true, 'the forge was shut to it with no trade (' + refused.slice(0, 80) + '), and opened once it was a smith with a hammer');
    } catch (e) { say('stations', false, e.message + told(heardAt)); return result(); }

    // A guild trader: the runtime up on dev's ledger, the trader sent, her
    // trade open to somebody beside her.
    heardAt = relay.heard.length;
    try {
      const priv = path.join(root, String(settings.privDir || 'private'));
      const missing = LEDGER.filter((n) => !fs.existsSync(path.join(priv, n)));
      if (missing.length) {
        throw new Error('the copy has no ' + missing.join(' or ') + ' in its private folder, so the NPC runtime does not start; ' +
                        'the deploy agent copies them from dev (an agent older than that copy, or a dev with none)');
      }
      const from = first.inbox.length;
      const tp = await through(first, me.idx, INN.outside, INN.cell, 'the door of Dead Man\'s Drink');
      // Where the engine last put her: her createActor, then her moves.
      const her = await first.until(() => {
        let idx = -1, pos = null;
        for (let i = from; i < first.inbox.length; i++) {
          const m = first.inbox[i].message;
          if (!m) { continue; }
          if (m.t === CREATE_ACTOR && Number(m.refrId) === INN.trader + 0x100000000 && m.transform && Array.isArray(m.transform.pos)) {
            idx = m.idx; pos = m.transform.pos.map(Number);
          } else if (m.t === UPDATE_MOVEMENT && m.idx === idx && m.data && Array.isArray(m.data.pos)) {
            pos = m.data.pos.map(Number);
          }
        }
        return pos ? { idx, pos } : null;
      }, stepMs, 'Valga Vinicia, the trader in Dead Man\'s Drink, sent to it by the engine');
      const at = [her.pos[0] + INN.near, her.pos[1], her.pos[2]];
      log('the bot steps up beside the trader, at ' + at.map((x) => Math.round(x)).join(','));
      first.send({ t: UPDATE_MOVEMENT, idx: me.idx, data: { worldOrCell: INN.cell, pos: at, rot: [0, 0, 270], direction: 0,
        healthPercentage: 1, speed: 0, runMode: 'Standing', isInJumpState: false, isSneaking: false, isBlocking: false,
        isWeapDrawn: false, isDead: false, teleportSeq: Number(tp.teleportSeq) || 0 } }, true);
      log('the bot presses E on the trader, ' + INN.trader.toString(16));
      first.send({ t: ACTIVATE, data: { caster: 0x14, target: INN.trader, isSecondActivation: false } }, true);
      const open = await relay.until(() => relay.said(heardAt).find((t) => TRADING.test(t) || t === 'You are not close enough to trade.' ||
        t === 'That is not a guild trader.'), stepMs, 'an answer from the trader over the relay');
      if (!TRADING.test(open)) { throw new Error('pressing E beside her was answered: ' + open); }
      await through(first, me.idx, INN.inside, 0x3c, 'the inn\'s door out');
      say('merchants', true, 'the engine sent it the trader in Dead Man\'s Drink and her trade opened beside her: ' + open.slice(0, 100));
    } catch (e) { say('merchants', false, e.message + told(heardAt)); return result(); }

    // The jail: the guard's office taken, a cell door's lock turned both ways.
    const jail = jailIn(root);
    if (jail.why) { say('jail', false, jail.why); return result(); }
    heardAt = relay.heard.length;
    try {
      log('the bot takes the office its role gives, ' + JAIL.role);
      // Taking it is shown on the Office page and not said (#10757). Asked for
      // again, the server answers that this character holds it already.
      relay.say('/office hold guard ' + JAIL.hold);
      relay.say('/office hold guard ' + JAIL.hold);
      const held = await relay.until(() => relay.said(heardAt).find((t) => t === 'This character holds ' + JAIL.role + ' already.'),
        stepMs, 'an answer to /office hold over the relay');
      await through(first, me.idx, JAIL.outside, JAIL.barracks, 'the barracks\' outside door');
      const downAt = first.inbox.length;
      const tp = await through(first, me.idx, JAIL.down, JAIL.jail, 'the door down into the jail');
      const line = await atCell(first, me.idx, relay, tp);
      // How the cell starts: the engine's word on its lock since the bot came
      // down (#9062), and unlocked when it said none, as the plugins place it
      // with no lock since #7102.
      jail.startsLocked = false;
      for (let i = downAt; i < first.inbox.length; i++) {
        const v = first.inbox[i].message ? lockNewsOf(first.inbox[i].message, JAIL.cell) : null;
        if (v !== null) { jail.startsLocked = v; }
      }
      const firstX = jail.startsLocked ? 'unlock' : 'lock';
      if (line.x !== firstX || line.n !== 'the cell') {
        throw new Error('the line at the cell door offers ' + JSON.stringify(line.x) + ' at ' + JSON.stringify(line.n) +
                        ', not ' + firstX + ' at the cell, to a guard of the hold');
      }
      const turn = async (word, on, x) => {
        const lineAt = first.inbox.length;
        log('the bot presses ' + word.slice(1) + ' at the cell');
        relay.say(word + ' ' + JAIL.cell.toString(16));
        await first.until(() => first.inbox.slice(lineAt).some((m) => m.message && lockOf(m.message, JAIL.cell) === on),
          stepMs, 'the engine telling its game the cell is ' + (on ? 'locked' : 'unlocked'));
        await first.until(() => first.inbox.slice(lineAt).some((m) => { const l = m.message && doorLineOf(m.message, me.idx); return l && l.x === x; }),
          stepMs, 'the line at the cell door offering ' + x);
        // The register is opened only now, and once. The gamemode saves it and
        // then draws that line (property.ts, /lock and /unlock at a cell), so the
        // save is over; Windows refuses to replace a file somebody has open,
        // and reading it from the press on lost the save it was read for
        // (#10942).
        if (cellOn(root, settings) !== on) {
          throw new Error('the line at the cell door followed, without the law register saying the cell is ' + (on ? 'locked' : 'unlocked'));
        }
      };
      if (jail.startsLocked) {
        await turn('/unlock', false, 'lock');
        await turn('/lock', true, 'unlock');
        await turn('/unlock', false, 'lock');
        say('jail', true, 'it holds ' + JAIL.role + ' (' + held.slice(0, 60) + '), went down into Falkreath Jail, and the cell door ' +
          'unlocked, locked and unlocked again for it, the law register and the line at the door following each');
      } else {
        await turn('/lock', true, 'unlock');
        await turn('/unlock', false, 'lock');
        await turn('/lock', true, 'unlock');
        say('jail', true, 'it holds ' + JAIL.role + ' (' + held.slice(0, 60) + '), went down into Falkreath Jail, and the cell door ' +
          'locked, unlocked and locked again for it, the law register and the line at the door following each');
      }
    } catch (e) { say('jail', false, e.message + told(heardAt)); return result(); }
    relay.close();
    first.close();

    // The world is read once the server has written every save and ended:
    // the engine replaces those files too, and a file open here is one it
    // cannot replace (#10942).
    log('the server is stopped');
    const stopped = await server.stop(stepMs);
    if (stopped) { say('restart', false, stopped); return result(); }
    const form = formOf(root, settings, profileId);
    if (!say('saved', !!form && nameIn(form) === name, form
      ? (nameIn(form) === name ? 'the world holds ' + name : 'the world holds the character as "' + nameIn(form) + '", not ' + name)
      : 'the world holds no character for profile ' + profileId)) {
      return result();
    }
    server.start();
    log('the server started again; it has ' + Math.round(loadMs / 1000) + ' s to say gamemode.js loaded');
    why = await server.awaitLoad(blob, loadMs);
    if (!say('restart', why === '', why || 'asked to stop by stop.json, it wrote every save and ended with 0, started again, and the gamemode loaded again')) { return result(); }

    const second = new Bot(addon, { port, password, name: 'bot again', log });
    bots.push(second);
    try {
      log('a second bot connects to port ' + port);
      await second.connect(stepMs);
      const again = await second.login(profileId, null, stepMs);
      const p = again.props || {};
      const got = again.appearance || p.appearance;
      const pos = (again.transform || {}).pos || [];
      const want = form.position || [];
      const near = want.length === 3 && pos.length === 3 && want.every((x, i) => Math.abs(Number(x) - Number(pos[i])) <= 1);
      const wrong = [];
      if (!got || got.name !== name) { wrong.push('its name is ' + JSON.stringify(got ? got.name : undefined) + ', not ' + name); }
      if (!near) { wrong.push('it stands at ' + JSON.stringify(pos) + ', and the world saved ' + JSON.stringify(want)); }
      if (p.isRaceMenuOpen === true) { wrong.push('the race menu is open again'); }
      if (!say('loads back', wrong.length === 0, wrong.length ? wrong.join('; ') : name + ' came back where it was saved, with no race menu')) {
        return result();
      }
    } catch (e) { say('loads back', false, e.message); return result(); }

    // What the server read back at its start: the office (law.json) and the
    // cell's lock (the engine's, #9062), where it was left, then the claim
    // (property.json) and its lock (the engine's), up and out at the stables.
    // The second bot joins the relay and sends its join pass, as the first
    // did, since the lines it reads come over it.
    try {
      const idx = second.character.idx;
      const again = await joinRelay(second, profileId, key, 'second join pass');
      // It stands where it was saved, beside the cell door.
      const cell = await atCell(second, idx, again, null);
      const wantX = jail.startsLocked ? 'lock' : 'unlock';
      const shipX = jail.startsLocked ? 'unlock' : 'lock';
      if (cell.x !== wantX) {
        throw new Error('after the restart the line at the cell door offers ' + JSON.stringify(cell.x) + ', not ' + wantX + ', so ' +
                        (cell.x === shipX ? 'the cell is as the game ships it and the guard\'s turn of it was lost'
                          : 'the guard\'s office was lost'));
      }
      await through(second, idx, JAIL.up, JAIL.barracks, 'the door up out of the jail');
      await through(second, idx, JAIL.out, 0x3c, 'the barracks\' door out');
      // Locked: the engine refuses the stables' door and says it is locked.
      const shut = await refusedAt(second, idx, STABLES.outside, 'the stables\' outside door');
      if (!shut) { throw new Error('after the restart the stables\' door opened, or the engine said it is unlocked, so its lock was lost'); }
      // Held: the gamemode names it among the bot's holdings.
      const from = again.heard.length;
      log('the bot asks what it holds');
      again.say('/deeds');
      const deeds = await again.until(() => again.said(from).find((t) => t.indexOf('You hold ') === 0), stepMs, 'an answer to /deeds over the relay');
      const wantLabel = wantX === 'lock' ? 'Lock' : 'Unlock';
      const holds = deeds.indexOf(stables.name) >= 0;
      say('kept', holds, holds
        ? 'after the restart the cell door still offers its guard ' + wantLabel + ', the stables\' door is still locked to its press and the gamemode ' +
          'says it holds ' + stables.name + ': the office, the cell as it was left, the claim and its lock came back'
        : 'after the restart the stables\' door is still locked, and the gamemode says ' + JSON.stringify(deeds.slice(0, 120)) +
          ', not ' + stables.name + ', so the claim was lost');
      if (!holds) { return result(); }
    } catch (e) { say('kept', false, e.message); return result(); }

    // Every other town a character can start in, one new character each
    // (#10230): starting in one loads the cells around its start spot, and
    // whatever their scripts do to the server happens here and not under the
    // first person who picks that town.
    try {
      const all = townsIn(root);
      if (all.why) { throw new Error(all.why); }
      const others = all.towns.filter((t) => t.key !== HOME);
      for (let i = 0; i < others.length; i++) {
        log('a new character starts in ' + others[i].key);
        await startIn(others[i], profileId + 1 + i, key);
      }
      say('towns', true, 'a new character started in each of the other ' + others.length + ' towns, and the server answered it from there: ' +
        others.map((t) => t.key).join(', '));
    } catch (e) { say('towns', false, e.message); }
    return result();
  } catch (e) {
    say('pass', false, 'the pass itself failed: ' + (e && e.stack || e));
    return result();
  } finally {
    for (const b of bots) { try { b.close(); } catch (e) { /* closing a closed bot */ } }
    for (const r of relays) { r.close(); }
    log('the pass ends; the server is stopped');
    await server.stop(stepMs);
    await voice.stop(stepMs);
  }
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z]+)$/.exec(argv[i]);
    if (!m || i + 1 >= argv.length) { throw new Error('what is "' + argv[i] + '"? Use --root, --out and --id.'); }
    o[m[1]] = argv[++i];
  }
  return o;
}

async function main() {
  const a = args(process.argv.slice(2));
  if (!a.root || !a.out) {
    console.log('node Bot-Pass.js --root <server folder> --out <result.json> [--id <run id>]');
    return 2;
  }
  // The game servers on the box go first for the processor. The server and
  // the voice service this starts take this on. Only the processor: the task
  // is registered at priority 4 and not 7, which would hold their disk and
  // memory back too, and a content build then kept the copy's saves past the
  // engine's 25 seconds (#10762).
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  const started = new Date().toISOString();
  // Fresh for each pass: the agent empties the run folder before it starts one.
  const progress = path.join(path.dirname(path.resolve(a.out)), 'bot-pass.log');
  const log = (s) => {
    const l = new Date().toISOString() + '  ' + s;
    console.log(l);
    try { fs.appendFileSync(progress, l + '\n'); } catch (e) { /* the result still holds the steps */ }
  };
  log('the bot pass starts in ' + path.resolve(a.root));
  const r = await pass({ root: a.root, log });
  const doc = Object.assign({ schema: 1, id: a.id || '', started, ended: new Date().toISOString() }, r);
  // Whole or not at all: the agent reads this file once the task has ended.
  const tmp = a.out + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2));
  fs.renameSync(tmp, a.out);
  log(r.ok ? 'BOT PASS OK' : 'BOT PASS FAILED');
  return r.ok ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.log('BOT PASS FAILED: ' + (e && e.stack || e)); process.exitCode = 1; });
}

module.exports = { townsIn, stageIn, stageOf, pass, gitBlob, face, formOf, nameIn, ServerRun, doorKey, HOME,
                   trialPlugins, MASTERS, FREE_CREATION,
                   STABLES, FORGE, JAIL, INN, doorLineOf, packNames, claimOn, stablesIn, jailIn, cellOn, guardRole };
