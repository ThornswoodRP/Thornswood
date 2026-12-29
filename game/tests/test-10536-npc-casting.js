// test-10536-npc-casting.js
//
//     node game/tests/test-10536-npc-casting.js
//
// #10536: no enemy cast anything. The engine can have one cast now, and
// game/gamemode/npc-casting.ts picks the spell. This runs that block with a
// fake engine that answers as the fork's does (the hands or the spell are
// readied first, then the cast is told through mp.onSpellCast), and checks
// Patrick's answers of 27 Dec 2026: which kinds of spell each tier has, the
// heal and the ward from tier 2, one summon a fight from tier 3, and the 2
// second freeze of a tier 4 or 5 mage's frost, once in 20 seconds.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('module');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : '\n      ' + JSON.stringify(why))); }
}

const MAGE = 0x100, PERSON = 0xff000030, WOLF = 0x101;
const BOLT = 1, FROST = 2, FLAMES = 3, FIREBALL = 4, HEAL = 5, WARD = 6, FLESH = 7, ATRONACH = 8, STAFF = 9;
const ALL = [[BOLT, 'bolt', 2000], [FROST, 'bolt', 2000], [FLAMES, 'stream', 500], [FIREBALL, 'area', 2000], [HEAL, 'heal', 0],
  [WARD, 'ward', 0], [FLESH, 'armour', 0], [ATRONACH, 'summon', 0]]
  .map(([id, kind, range]) => ({ id, kind, range, isHeld: ['stream', 'heal', 'ward'].includes(kind) }));
const KIND = Object.fromEntries(ALL.map(s => [s.id, s.kind]));

function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
const FROST_KEYWORD = 0x1ceae, FROST_EFFECT = 0x200, FIRE_EFFECT = 0x201;
const RECORDS = {
  [FROST]: { type: 'SPEL', fields: [{ type: 'EFID', data: u32(FIRE_EFFECT) }, { type: 'EFID', data: u32(FROST_EFFECT) }] },
  [STAFF]: { type: 'ENCH', fields: [{ type: 'EFID', data: u32(FROST_EFFECT) }] },
  [BOLT]: { type: 'SPEL', fields: [{ type: 'EFID', data: u32(FIRE_EFFECT) }] },
  [FROST_EFFECT]: { type: 'MGEF', fields: [{ type: 'KWDA', data: Buffer.concat([u32(0x1ea70), u32(FROST_KEYWORD)]) }] },
  [FIRE_EFFECT]: { type: 'MGEF', fields: [{ type: 'KWDA', data: u32(0x1cead) }] }
};
const source = stripTypeScriptTypes(read('game', 'gamemode', 'npc-casting.ts'));

function world(options = {}) {
  let clock = 1000000;
  const casts = [], frozen = [], tiers = { [MAGE]: options.tier || 0, [WOLF]: 5 };
  let reads = 0, ready = 0;
  const mp = standInEngine({
    get: (id, prop) => prop === 'profileId' ? (id === PERSON ? 7 : -1) : undefined,
    getNpcAIState: id => ({ id, difficultyTier: tiers[id] }),
    getServerNpcSpells: id => { reads++; return id === MAGE ? (options.spells || ALL) : []; },
    lookupEspmRecordById: id => ({ record: RECORDS[id] || null, toGlobalRecordId: local => local }),
    freezeActor(id, causer, seconds, spell) { frozen.push([id, causer, seconds, spell]); return options.freezes !== false; },
    // The first ask readies the hands, the next one casts.
    serverNpcCast(caster, target, spell, seconds) {
      if (options.refuses) { return 0; }
      if (ready !== spell) { ready = spell; return 500; }
      ready = 0;
      casts.push({ kind: KIND[spell], id: spell, target, seconds, at: clock });
      ctx.__thornswoodNpcCasting.casts(caster, spell);
      return 1700 + seconds * 1000;
    }
  });
  const ctx = {
    mp, Map, Math, Number, String, JSON, Date: { now: () => clock }, console,
    guard: (name, fn) => fn, log() {}, setInterval: () => 1, clearInterval() {},
    __thornswoodNpcMagic: { rangeOf: () => 0, act: () => 0, heldBy: () => '', heldFrom: () => 0, unseen: () => false, sight: () => 1 }
  };
  ctx.globalThis = ctx;
  if (options.magic) { ctx.__thornswoodProgression = { TUNING: { magic: options.magic } }; }
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const w = {
    ctx, casts, frozen, reads: () => reads, pass(ms) { clock += ms; },
    // The runtime's step, a quarter of a second apart, for this long.
    fight(seconds, info) {
      const until = clock + seconds * 1000;
      let busy = 0;
      while (clock < until) {
        if (clock >= busy) {
          const took = ctx.__thornswoodNpcMagic.act(MAGE, PERSON, { distance: 900, clear: true, seen: true, health: 1,
            tier: options.tier || 0, friends: 0, sinceCast: Infinity, sinceHurt: Infinity, ...info });
          if (took > 0) { busy = clock + took; }
        }
        clock += 250;
      }
      return casts;
    }
  };
  return w;
}
const kinds = casts => [...new Set(casts.map(c => c.kind))].sort();

{
  const order = JSON.parse(read('game', 'gamemode', 'order.json')).parts || JSON.parse(read('game', 'gamemode', 'order.json')).order;
  yes('npc-casting.ts is built into the gamemode, after the block whose two answers it gives',
    order.indexOf('npc-casting.ts') > order.indexOf('spell-holds.ts') && order.indexOf('spell-holds.ts') > 0);
  yes('mp.onSpellCast and mp.onBlow hand it every cast and every spell that hurts',
    /nc\.casts\(casterId, spell\)/.test(read('game', 'gamemode', 'skill-perks.ts')) &&
    /info\.spell && info\.damage \+ change > 0[\s\S]{0,40}nc\.hits\(aggressorId, targetId, source\)/.test(read('game', 'gamemode', 'warrior-maneuvers.ts')));
}
for (const tier of [0, 1]) {
  const w = world({ tier }), casts = w.fight(60, { health: 0.2 });
  yes(`at tier ${tier} it has one simple spell, the same each time`, casts.length > 5 && new Set(casts.map(c => c.id)).size === 1 &&
    ['bolt', 'stream'].includes(casts[0].kind) && casts.every(c => c.target === PERSON), casts);
}
{
  const w = world({ tier: 2 }), casts = w.fight(120, { distance: 400 });
  yes('at tier 2 it uses all its bolts and streams, and nothing that reaches an area', JSON.stringify(kinds(casts)) === '["bolt","stream"]' &&
    new Set(casts.map(c => c.id)).size === 3, casts.map(c => c.kind));
  yes('a stream is held for seconds and a bolt is not', casts.every(c => c.kind === 'stream' ? c.seconds > 0 : c.seconds === 0));
}
{
  const w = world({ tier: 2 }), casts = w.fight(20, { health: 0.4 });
  const heals = casts.filter(c => c.kind === 'heal');
  yes('badly hurt, it heals itself first, and not again at once', casts[0].kind === 'heal' && casts[0].target === MAGE && casts[0].seconds > 0 &&
    heals.length === 2 && heals[1].at - heals[0].at >= 15000, casts);
}
{
  const w = world({ tier: 2 });
  yes('it holds no ward against somebody with a sword', !w.fight(20).some(c => c.kind === 'ward'));
  w.ctx.__thornswoodNpcCasting.casts(PERSON, BOLT);
  w.casts.length = 0;
  yes('somebody who cast a spell meets a ward', w.fight(4)[0].kind === 'ward' && w.casts[0].target === MAGE, w.casts);
  const one = world({ tier: 1 });
  one.ctx.__thornswoodNpcCasting.casts(PERSON, BOLT);
  yes('but not at tier 1', !one.fight(5).some(c => c.kind === 'ward'));
}
{
  const w = world({ tier: 3 }), casts = w.fight(50);
  yes('at tier 3 it calls one creature a fight, and has its armour up once', casts.filter(c => c.kind === 'summon').length === 1 &&
    casts.filter(c => c.kind === 'armour').length === 1 && casts[0].kind === 'summon', casts.map(c => c.kind));
  const areas = casts.filter(c => c.kind === 'area');
  yes('and its area spells come with a pause between them', areas.length >= 3 && areas.every((c, i) => !i || c.at - areas[i - 1].at >= 10000), areas);
  w.casts.length = 0; w.pass(61000);
  yes('the next fight has its own creature', w.fight(5).some(c => c.kind === 'summon'));
  const close = world({ tier: 3 }).fight(50, { distance: 200 });
  yes('it never throws one at its own feet', !close.some(c => c.kind === 'area') && close.some(c => c.kind === 'bolt'), kinds(close));
}
{
  const near = world({ tier: 2 }).fight(60, { distance: 1500 });
  yes('a spell that does not reach is not cast', near.length > 0 && !near.some(c => c.kind === 'stream'));
  yes('without a clear way to its target it casts nothing at it', world({ tier: 5 }).fight(20, { clear: false }).every(c => c.target === MAGE));
  yes('a cast the engine refuses keeps it standing for nothing', world({ tier: 3, refuses: true }).fight(5).length === 0);
  const slow = world({ tier: 1, spells: [ALL[0]] }).fight(60).length, fast = world({ tier: 5, spells: [ALL[0]] }).fight(60).length;
  yes('a higher tier casts more often', fast > slow * 1.3, [slow, fast]);
}
{
  const w = world({ tier: 1 }), magic = w.ctx.__thornswoodNpcMagic;
  yes('it says how far it casts, and 0 for one with no spells', magic.rangeOf(MAGE) > 0 && magic.rangeOf(WOLF) === 0);
  for (let i = 0; i < 20; i++) { magic.rangeOf(MAGE); }
  yes('and reads its spells once in a while, not at each step', w.reads() === 2, w.reads());
  yes('one who only has an area spell has nothing at tier 1', world({ tier: 1, spells: [ALL[3]] }).ctx.__thornswoodNpcMagic.rangeOf(MAGE) === 0);
}
{
  const w = world({ tier: 4 }), hits = w.ctx.__thornswoodNpcCasting.hits;
  w.fight(2);
  hits(MAGE, PERSON, BOLT);
  yes('fire holds nobody still', w.frozen.length === 0);
  hits(MAGE, WOLF, FROST);
  yes('nor does its frost on another NPC', w.frozen.length === 0);
  hits(MAGE, PERSON, FROST);
  yes('a tier 4 mage\'s frost holds a person for 2 seconds', JSON.stringify(w.frozen) === JSON.stringify([[PERSON, MAGE, 2, FROST]]), w.frozen);
  w.pass(19000); hits(MAGE, PERSON, STAFF);
  yes('and not again within 20 seconds', w.frozen.length === 1);
  w.pass(1500); hits(MAGE, PERSON, STAFF);
  yes('after that a frost staff does it too', w.frozen.length === 2 && w.frozen[1][3] === STAFF);
}
{
  const three = world({ tier: 3 }); three.fight(2); three.ctx.__thornswoodNpcCasting.hits(MAGE, PERSON, FROST);
  yes('a tier 3 mage\'s frost holds nobody', three.frozen.length === 0);
  const safe = world({ tier: 5, freezes: false }); safe.fight(2);
  safe.ctx.__thornswoodNpcCasting.hits(MAGE, PERSON, FROST); safe.ctx.__thornswoodNpcCasting.hits(MAGE, PERSON, FROST);
  yes('one that held nobody, who was safe, does not count as its one', safe.frozen.length === 2);
  const set = world({ tier: 5, magic: { freezeByEnemy: 1, enemyFreezeEvery: 5 } }); set.fight(2);
  set.ctx.__thornswoodNpcCasting.hits(MAGE, PERSON, FROST); set.pass(5000); set.ctx.__thornswoodNpcCasting.hits(MAGE, PERSON, FROST);
  yes('the numbers staff set are the ones used', set.frozen.length === 2 && set.frozen[0][2] === 1, set.frozen);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
