// #5034. Run with Node on Windows against an unpacked, verified Dev release:
// node scripts/bot/Replay-Logins.js <staged-server> <last-plugin.json> <Data> [<Data> ...]
// The stage holds the server ZIP's files, gamemode.js and gamemode-tables.
// Use the same content build's last-plugin.json and the matching local plugins
// (including the plugin made from its Last recipe). Data folders are searched
// in order. No installed server settings, accounts or saves are copied.
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { Bot, MSG, loadAddon } = require('./bot.js');
const { ServerRun, gitBlob } = require('./Bot-Pass.js');
const seedLedger = require('../../tests/fixtures/merchant-ledger.js');

const mine = 0xb6be6;
const entrance = 0xb6cce;
const exit = 0xb6ccd;
const container = 0xb6dae;
const bandit = 0xb6dbb;
const gold = 0xf;
const activate = 6, takeItem = 9, onHit = 17, deathState = 18, teleport = 20, openContainer = 21;
const loopback = '127.0.0.1';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

function prepare(root, stage, content, folders) {
  const files = [...content.builtAgainst, content.plugin];
  const loadOrder = files.map(({ name, sha256 }) => {
    const file = folders.map(dir => path.resolve(dir, name)).find(candidate => fs.existsSync(candidate));
    assert.ok(file, 'Missing plugin ' + name);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), sha256, name);
    return file;
  });
  for (const rel of ['scam_native.node', 'dist_back', 'package.json', 'gamemode.js',
                     'data/scripts', 'gamemode-tables']) {
    fs.cpSync(path.join(stage, rel), path.join(root, rel), { recursive: true });
  }
  const population = read(path.join(root, 'gamemode-tables', 'NPC_POPULATION_DATA.json'));
  assert.deepEqual(population.plugins, files.map(f => f.name), 'the population table and plugin order differ');
  seedLedger(fs, path, path.join(root, 'private'), population.merchantHistory.map(row => row[0]));
  // Like Bot-Pass, use synthetic offline profiles in a fresh file world.
  // The server must load and acknowledge its gamemode before either login.
  const port = crypto.randomInt(20000, 30000);
  const settings = {
    port, listenHost: loopback, uiListenHost: loopback, master: '', offlineMode: true,
    password: crypto.randomBytes(16).toString('hex'), name: 'Two-client replay', maxPlayers: 2,
    dataDir: 'data', privDir: 'private', databaseDriver: 'file', databaseName: 'world',
    loadOrder, npcEnabled: true, npcSettings: {}, npcAllowCrimeFaction: true,
    thornswoodServer: 'dev', thornswoodChargen: false, thornswoodRequirePass: false,
    thornswoodVoicePort: port + 2,
    startPoints: [{ pos: [8889, -58185, 1430], worldOrCell: '0x3c', angleZ: 0 }]
  };
  fs.writeFileSync(path.join(root, 'server-settings.json'), JSON.stringify(settings));
  return settings;
}

function sendPress(bot, target) {
  bot.send({ t: activate, data: { caster: 0x14, target, isSecondActivation: false } });
}

function move(bot, pos, isWeapDrawn = false) {
  bot.send({ t: MSG.UpdateMovement, idx: bot.character.idx, data: {
    worldOrCell: mine, pos, rot: [0, 0, 0], direction: 0, healthPercentage: 1, speed: 0,
    runMode: 'Standing', isInJumpState: false, isSneaking: false, isBlocking: false,
    isWeapDrawn, isDead: false, teleportSeq: bot.teleportSeq
  } });
}

function find(bot, from, test) {
  for (let i = from; i < bot.inbox.length; i++) {
    const { message } = bot.inbox[i];
    if (message && test(message)) return message;
  }
}

function coins(inv) {
  return inv.entries.filter(item => item.baseId === gold).reduce((sum, item) => sum + item.count, 0);
}

async function replay(root, settings, server, addon) {
  const bots = [1, 2].map(n => new Bot(addon, {
    host: loopback, port: settings.port, password: settings.password, name: 'client ' + n
  }));
  const [first, second] = bots;

  async function until(test, what, ms = 20000) {
    const limit = Date.now() + ms;
    do {
      assert.equal(server.exited, null, 'Server exited during ' + what + ': ' + JSON.stringify(server.exited));
      for (const bot of bots) {
        bot.pump();
        assert.equal(bot.state, 'connected', bot.name + ' disconnected during ' + what);
      }
      const result = test();
      if (result) return result;
      await delay(20);
    } while (Date.now() < limit);
    throw new Error('No confirmation of ' + what);
  }

  async function door(bot, target, destination) {
    const from = bot.inbox.length;
    sendPress(bot, target);
    const tp = await until(() => find(bot, from, m => m.t === teleport &&
      m.idx === bot.character.idx && m.worldOrCell === destination), bot.name + ' crossing the door');
    bot.teleportSeq = tp.teleportSeq;
  }

  try {
    await Promise.all(bots.map(bot => bot.connect(15000)));
    const began = Date.now();
    const characters = await Promise.all(bots.map((bot, i) => bot.login(1950005034 + i, null, 30000)));
    assert.notEqual(characters[0].refrId, characters[1].refrId);
    console.log('PASS  Two overlapping logins completed in ' + (Date.now() - began) + ' ms');
    for (const bot of bots) await door(bot, entrance, mine);
    const targets = await Promise.all(bots.map(bot => until(() => find(bot, 0,
      m => m.t === MSG.CreateActor && m.refrId === bandit + 0x100000000), bot.name + ' seeing the bandit')));
    assert.equal(targets[0].idx, targets[1].idx);
    console.log('PASS  Both clients entered Embershard Mine and saw the same bandit');

    move(first, [465, 1790, 8280]);
    const opening = first.inbox.length;
    sendPress(first, container);
    await until(() => find(first, opening, m => m.t === openContainer && m.target === container), 'opening the container');
    const inventory = await until(() => find(first, opening, m => m.t === MSG.UpdateProperty &&
      m.refrId === container && m.propName === 'inventory'), 'receiving the contents');
    const before = coins(JSON.parse(inventory.dataDump));
    assert.ok(before > 0, 'The mine container had no gold to transfer');
    const prior = first.inbox.findLast(x => x.message?.t === MSG.SetInventory);
    const held = coins(prior?.message.inventory || first.character.props.inventory || { entries: [] });
    const taking = first.inbox.length;
    first.send({ t: takeItem, baseId: gold, count: 1, target: container });
    await until(() => find(first, taking, m => m.t === MSG.SetInventory && coins(m.inventory) === held + 1),
      'the player receiving one coin');
    // TakeItem updates the player's pack. Read the other side from the save.
    const saved = path.join(root, 'world', 'changeForms', 'b6dae_Skyrim.esm.json');
    await until(() => fs.existsSync(saved) && coins(read(saved).inv) === before - 1, 'the saved debit');
    console.log('PASS  Container ' + before + ' to ' + (before - 1) + ', player ' + held + ' to ' + (held + 1));

    move(first, [765, 1260, 8285], true);
    move(second, [570, 1240, 8285]);
    const offsets = bots.map(bot => bot.inbox.length);
    const sawDeath = i => find(bots[i], offsets[i], m => {
      const state = m.t === deathState ? m.tIsDead : m;
      return state?.idx === targets[i].idx && state.propName === 'isDead' && state.dataDump === 'true';
    });
    let next = 0, swings = 0;
    await until(() => {
      const firstSawDeath = sawDeath(0), secondSawDeath = sawDeath(1);
      if (firstSawDeath || secondSawDeath) return firstSawDeath && secondSawDeath;
      if (Date.now() >= next) {
        next = Date.now() + 1050;
        first.send({ t: 3, idx: first.character.idx, data: { animEventName: 'attackStart', numChanges: ++swings } });
        first.send({ t: onHit, data: { aggressor: 0x14, target: bandit, source: 0x1f4, projectile: 0,
          isBashAttack: false, isHitBlocked: false, isPowerAttack: false, isSneakAttack: false } });
      }
    }, 'both clients receiving the NPC death', 60000);
    const dead = path.join(root, 'world', 'changeForms', 'b6dbb_Skyrim.esm.json');
    await until(() => fs.existsSync(dead) && read(dead).isDead === true, 'the saved NPC death');
    console.log('PASS  Both clients received the saved NPC death after ' + swings + ' unarmed swings');
    for (const bot of bots) {
      move(bot, [2450, 1340, 9247]);
      await door(bot, exit, 0x3c);
    }
    assert.equal(server.exited, null);
    console.log('PASS  Both clients left through the door on the same server process');
  } finally {
    for (const bot of bots) bot.close();
  }
}

async function main([stage, record, ...folders]) {
  if (!stage || !record || !folders.length) throw new Error('Supply a staged server, last-plugin.json and plugin folders');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-5034-'));
  const server = new ServerRun(root, cwd => spawn(process.execPath, ['dist_back/skymp5-server.js'], {
    cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  }), path.join(root, 'replay.log'));
  try {
    const settings = prepare(root, path.resolve(stage), read(record), folders);
    // Load the client from the stage so Windows can remove our server copy.
    const addon = loadAddon(path.resolve(stage));
    server.start();
    const blob = gitBlob(path.join(root, 'gamemode.js'));
    const failure = await server.awaitLoad(blob, 150000);
    if (failure) throw new Error(failure);
    console.log('PASS  Loaded gamemode ' + blob.slice(0, 12) + ' and ' + settings.loadOrder.length + ' verified plugins');
    await replay(root, settings, server, addon);
  } catch (error) {
    console.error('Replay diagnostics retained in ' + root);
    throw error;
  } finally {
    // '' once it ended with its saves written (ServerRun.stop, stop.json), else why not.
    const stopped = await server.stop(15000);
    if (stopped) throw new Error('The isolated server did not stop cleanly: ' + stopped + '. Scratch retained in ' + root);
  }
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}

main(process.argv.slice(2)).catch(error => {
  console.error('FAIL  ' + error.message);
  process.exitCode = 1;
});
