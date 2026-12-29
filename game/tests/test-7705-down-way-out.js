// test-7705-down-way-out.js
//
// #7705. Going down had no way out for most people: on main on 28 and 29 Nov
// eight people went down and none was stood back up, because every way up
// took a bandage, a healing spell from somebody else or a potion. Somebody
// down could walk out of the bleedout pose and run, a blow on them opened
// cuts that bled them back down once they were up, there was no way to give
// up, the clock was 3 minutes, and staff /heal filled the bars and left the
// down, so the clock still killed them at full health.
//
// This checks, on the REAL injury and disease block and the REAL mp.onDying
// out of game/gamemode.js, over the same fake engine test-4607-going-down.js
// uses:
//   - somebody near helps a downed person up with nothing in hand, at a quarter
//   - their own panel opens when they go down, with Give up and the time left,
//     and shuts when they are up
//   - Give up lets the death through now, to the temple, with the breaks
//   - Help them up and Give up show only where they fit
//   - a blow on somebody down opens no wound
//   - down is a crawl: crouched and slowed, with sneaking, pressing things,
//     sprint and jump held besides fighting, each given back only when
//     nothing else holds it
//   - staffHeal stands them up and clears the wounds and the sickness, and
//     leaves an agreed loss
//   - everybody else's game plays the pose on a downed body once, and once
//     more each time that body is loaded near them, and ends it when they
//     are up (#8992: the pose reached others only as the last animation
//     event, which the next event the body took replaced)
//   - every event the human graph has leading out of the bleedout state is
//     refused while down, swimming, falling and landing among them, and the
//     death's own events still pass (#9717: on Main on 16 Dec SwimStart
//     took a downed person into the water's state and swimStop stood them
//     up, and they walked about until the clock ran out)
//
// Run it on main and the hand up, Give up, the crawl, the blow and staffHeal
// fail there.
//
//   node game/tests/test-7705-down-way-out.js
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i);
  return (i >= 0 && j >= 0) ? src.slice(i, j + b.length) : null;
}

/* Whether the wounds panel, drawn from what the server sent, has that button to press. */
function offers(view, verb) {
  if (!view || !view.open) { return false; }
  const p = require('../../tests/fixtures/panel-page.js')();
  ['kit', 'bridge', 'treat'].forEach(function (name) { p.run(name, fs.readFileSync(path.join(REPO_DIR, 'game', 'ui', 'thornswood-' + name + '.js'), 'utf8')); });
  p.win.thornswoodTreat.setData(JSON.parse(JSON.stringify(view)));
  const button = p.doc.querySelector('[data-do="' + verb + '"]');
  return !!button && !button.disabled;
}

const HURT_SRC = slice('// ==== thornswood injury and disease ====', '// ==== end thornswood injury and disease ====');
const DYING_SRC = slice("mp.onDying = guard('onDying',", '\n});');
yes('the injury block and mp.onDying are in the gamemode', !!HURT_SRC && !!DYING_SRC);

const ME = 0xff000010, HELPER = 0xff000011, WOLF = 0xff000012;
const BANDAGE = '154c0:Thornswood-Content.esp';
const POTION = 0x3eadd, STEW = 0x3eade, RESTORE = 0x3eb15, BOW = 0x3eb20;

/*
  The rig. The engine half is death(): what MpActor::AskBeforeDeath and the
  death after it do, reached from a blow (hitToNothing) or from the
  gamemode's own write of health to nothing (mp.set of percentages).
*/
function rig(opts) {
  opts = opts || {};
  const G = {};
  const clock = { now: 1700000000000 };
  const actors = {};
  const props = {};
  const made = {};
  const said = [];
  const papyrus = [];
  const deaths = [];
  const timers = [];
  const pack = {};
  const taken = [];
  let dyingHealth = null;
  function actor(id, o) {
    actors[id] = Object.assign({ pid: 0, dead: false, health: 1, magicka: 0.5, stamina: 0.75,
                                 cell: '3c:Skyrim.esm', pos: [0, 0, 0] }, o || {});
    return id;
  }
  const records = {};
  records[POTION] = { type: 'ALCH', fields: [{ type: 'ENIT', data: [10, 0, 0, 0, 0, 0, 0, 0] }, { type: 'EFID', data: [0x15, 0xeb, 0x03, 0x00] }] };
  records[STEW] = { type: 'ALCH', fields: [{ type: 'ENIT', data: [10, 0, 0, 0, 2, 0, 0, 0] }, { type: 'EFID', data: [0x15, 0xeb, 0x03, 0x00] }] };
  records[RESTORE] = { type: 'MGEF', editorId: 'AlchRestoreHealth', fields: [] };
  // A bow: DNAM's first byte is the animation type, 7 a bow (weaponKind).
  records[BOW] = { type: 'WEAP', fields: [{ type: 'DNAM', data: [7, 0, 0, 0] }] };
  const mp = standInEngine({
    makeProperty: function (name, o) { made[name] = o; },
    getDescFromId: function (id) { return 'ff' + id.toString(16) + ':Runtime'; },
    lookupEspmRecordById: function (id) {
      return records[id] ? { record: records[id], toGlobalRecordId: function (x) { return x; } } : null;
    },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') {
        return Object.keys(actors).map(Number).filter(function (a) { return actors[a].pid > 0; });
      }
      const a = actors[id] || {};
      if (key === 'profileId') { return a.pid || 0; }
      if (key === 'isDead') { return !!a.dead; }
      if (key === 'worldOrCellDesc') { return a.cell; }
      if (key === 'pos') { return a.pos; }
      if (key === 'percentages') { return { health: a.health, magicka: a.magicka, stamina: a.stamina }; }
      return props[id] ? props[id][key] : undefined;
    },
    set: function (id, key, v) {
      if (key === 'dyingHealth') { dyingHealth = v; return; }
      if (key === 'percentages') {
        const a = actors[id];
        if (!(v.health > 0) && !a.dead) { death(id, 0); }
        else { a.health = v.health; }
        a.magicka = v.magicka; a.stamina = v.stamina;
        return;
      }
      if (!props[id]) { props[id] = {}; }
      props[id][key] = JSON.parse(JSON.stringify(v));
    },
    callPapyrusFunction: function (kind, cls, fn, self, args) { papyrus.push({ fn: fn, self: self, args: args }); }
  });
  // MpActor::AskBeforeDeath, then the death and onDeath.
  function death(id, killer) {
    dyingHealth = null;
    const answer = mp.onDying(id, killer || 0, actors[id].health);
    if (answer === false) {
      actors[id].health = dyingHealth === null ? actors[id].health : dyingHealth;
      return false;
    }
    actors[id].dead = true;
    actors[id].health = 0;
    deaths.push(id);
    // mp.onDeath for a person: the injury block's died() (event-handlers.ts).
    if (actors[id].pid > 0 && G.__thornswoodHurt) { G.__thornswoodHurt.died(id); }
    return true;
  }
  const D = { now: function () { return clock.now; } };
  const names = ['globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval', 'guard', 'notify',
                 'say', 'Math', 'idOf', 'BENCH_BY_BASE', 'packCount', 'takeItem'];
  const vals = [G, mp, D, { log: function () { } },
                function (f, ms) { timers.push({ f: f, ms: ms }); return 0; }, function () { },
                function (n, f) { return f; }, function () { },
                function (id, line) { said.push({ id: id, line: line }); }, Math,
                function (desc) { return desc === BANDAGE ? 0x154c0 : 0; }, {},
                function (id, desc) { return (pack[id] && pack[id][desc]) || 0; },
                function (id, desc, n) {
                  if (!pack[id] || (pack[id][desc] || 0) < n) { return false; }
                  pack[id][desc] -= n; taken.push(id.toString(16) + ' ' + desc); return true;
                }];
  new Function(names.join(','), HURT_SRC).apply(null, vals);
  if (opts.cheatDeath) { G.__thornswoodPerks = { cheatDeath: opts.cheatDeath }; }
  // Names as social.ts gives them (#7476): a friend by name, anybody else
  // Stranger. opts.friends lists [viewer, other] pairs who know each other.
  const NAMES = {};
  NAMES[ME] = 'Onund'; NAMES[HELPER] = 'Brynja';
  G.__thornswoodSocial = {
    nameOfPerson: function (id) { return NAMES[id] || ''; },
    nameSeenBy: function (viewer, other) {
      if (viewer === other) { return NAMES[other]; }
      return (opts.friends || []).some(function (f) { return f[0] === viewer && f[1] === other; }) ? NAMES[other] : 'Stranger';
    }
  };
  // The healing spells, the way the progression block names them.
  const H = G.__thornswoodHurt;
  const healingName = H && H.HEALING ? Object.keys(H.HEALING).filter(function (k) { return !H.HEALING[k].self; })[0] : '';
  G.__thornswoodProgression = {
    spellByDesc: function (desc) { return desc === 'heal-other' ? { name: healingName, rank: 'novice' } : null; }
  };
  const box = { guard: function (n, f) { return f; }, mp: mp };
  box.globalThis = G;
  vm.createContext(box);
  vm.runInContext(DYING_SRC || '', box);
  return {
    G: G, H: H, mp: mp, made: made, said: said, papyrus: papyrus, deaths: deaths, taken: taken, pack: pack,
    actors: actors, clock: clock, actor: actor, timers: timers,
    hitToNothing: function (id, killer) { return death(id, killer); },
    downProp: function (id) { return (props[id] && props[id].thornswoodDown) || {}; },
    treatView: function (id) { return (props[id] && props[id].thornswoodTreatView) || null; },
    rec: function (id) { return H.read(id); },
    lines: function (id) { return said.filter(function (s) { return s.id === id; }).map(function (s) { return s.line; }); },
    minutes: function (m) { clock.now += m * 60000; }
  };
}


const BREAK_ROW = 'break';

if (HURT_SRC && DYING_SRC) {
  // ------------------------------------------------- a hand up, no item --
  {
    const r = rig();
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9 });
    r.pack[HELPER] = {};
    r.H.wound(ME, 'cut', '', r.clock.now);
    r.hitToNothing(ME, WOLF);
    const own = r.treatView(ME);
    yes('P1 going down opens their own panel', !!own && own.open === true && own.target === 'me');
    yes('P1 ...with Give up on it', offers(own, 'giveup'));
    yes('P1 ...and the time until the wake, a minute', !!own && !!own.down && own.down.left === 60000);
    yes('P1 ...and no Help up on yourself', !offers(own, 'up'));
    const theirs = r.H.viewFor(HELPER, ME, '');
    yes('P2 on somebody down, Help up is offered with nothing in hand', offers(theirs, 'up'));
    yes('P2 ...and Give up is not theirs to press', !offers(theirs, 'giveup'));
    const t = r.H.treat(HELPER, ME, 'up');
    yes('H1 a hand up stands them up', t.ok === true && !r.rec(ME).down && /help .* back to their feet/.test(t.line));
    yes('H1 ...at a quarter of their health', r.actors[ME].health === 0.25 && !r.actors[ME].dead);
    yes('H1 ...nothing taken from anybody\'s pack', r.taken.length === 0);
    yes('H1 ...their machine is told they are up', r.downProp(ME).down === false);
    yes('H1 ...their own panel is shut', !!r.treatView(ME) && r.treatView(ME).close === true);
    yes('H1 ...and they are told who helped', /helps you back to your feet/.test(t.them));
    yes('N1 the panel on a stranger is titled Stranger, not their name', theirs.who === 'Stranger');
    yes('N1 ...the helper reads Stranger in their own line', t.line === 'You help Stranger back to their feet.');
    yes('N1 ...and the one helped up reads Stranger for the helper', t.them === 'Stranger helps you back to your feet.');
    yes('H1 the cut is still open: a hand up does not treat it', r.rec(ME).wounds.some(function (w) { return w.k === 'cut' && w.bleed; }));
    const up = r.H.viewFor(HELPER, ME, '');
    yes('H2 on somebody up, Help them up is not on the panel', !up.rows.some(function (x) { return x.id === 'up'; }));
    yes('H3 nobody gets themselves up with a hand', r.H.treat(ME, ME, 'up').ok === false);
  }

  // Friends read each other's names on the panel and in both lines (#7476).
  {
    const r = rig({ friends: [[ME, HELPER], [HELPER, ME]] });
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9 });
    r.pack[HELPER] = {};
    r.hitToNothing(ME, WOLF);
    const theirs = r.H.viewFor(HELPER, ME, '');
    const t = r.H.treat(HELPER, ME, 'up');
    yes('N2 a friend\'s panel is titled with their name', theirs.who === 'Onund');
    yes('N2 ...the helper reads the friend\'s name', t.line === 'You help Onund back to their feet.');
    yes('N2 ...and the friend reads the helper\'s name', t.them === 'Brynja helps you back to your feet.');
  }

  // Only one knows the other: each line is as its own reader knows the other.
  {
    const r = rig({ friends: [[HELPER, ME]] });
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9 });
    r.pack[HELPER] = {};
    r.hitToNothing(ME, WOLF);
    const t = r.H.treat(HELPER, ME, 'up');
    yes('N3 the helper who knows them reads their name', t.line === 'You help Onund back to their feet.');
    yes('N3 ...and the one helped, who does not, reads Stranger', t.them === 'Stranger helps you back to your feet.');
  }

  // A hand up is within reach only.
  {
    const r = rig();
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9, pos: [5000, 0, 0] });
    r.hitToNothing(ME, 0);
    const far = r.H.treat(HELPER, ME, 'up');
    yes('H4 a hand up from across the room is refused', far.ok === false && /closer/.test(far.line) && !!r.rec(ME).down);
  }

  // --------------------------------------------------------- give up --
  {
    const r = rig();
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9 });
    r.H.wound(ME, BREAK_ROW, 'leg', r.clock.now);
    r.H.wound(ME, 'cut', '', r.clock.now);
    r.hitToNothing(ME, HELPER);
    yes('G1 somebody else cannot give up for them', r.H.treat(HELPER, ME, 'giveup').ok === false && !r.actors[ME].dead);
    const line = r.H.panel(ME, ['me', 'giveup']);
    yes('G2 Give up lets the death through now', r.actors[ME].dead && r.deaths.join() === String(ME) &&
      /give up/.test(line));
    const rec = r.rec(ME);
    yes('G2 ...to the temple\'s wake: the cut cleaned, the break kept', rec.wounds.length === 1 && rec.wounds[0].k === 'break');
    yes('G2 ...and the down is over', !rec.down && rec.wake === false && r.downProp(ME).down === false);
    yes('G2 ...and their panel is shut', !!r.treatView(ME) && r.treatView(ME).close === true);
    r.actors[ME].dead = false; r.actors[ME].health = 1;
    yes('G3 not down, there is nothing to give up', r.H.treat(ME, ME, 'giveup').ok === false &&
      !r.H.viewFor(ME, ME, '').rows.some(function (x) { return x.id === 'giveup'; }));
  }

  // ------------------------------------------------- a blow while down --
  {
    const r = rig();
    r.actor(ME, { pid: 7, health: 0.3 });
    r.actor(HELPER, { pid: 9 });
    r.hitToNothing(ME, HELPER);
    r.actors[ME].health = 0.2;
    r.H.blow(ME, HELPER, BOW, 0, false, false, false, false);
    r.actors[ME].health = 0.1;
    r.H.landed();
    yes('B1 an arrow on somebody down opens no wound', r.rec(ME).wounds.length === 0);
    r.H.standUp(ME, 'a test');
    r.actors[ME].health = 0.4;
    r.H.blow(ME, HELPER, BOW, 0, false, false, false, false);
    r.actors[ME].health = 0.2;
    r.H.landed();
    yes('B2 an arrow that takes a fifth of somebody up is a cut', r.rec(ME).wounds.some(function (w) { return w.k === 'cut'; }));
  }

  // ------------------------------------------------------- staff /heal --
  {
    const r = rig();
    r.actor(ME, { pid: 7, health: 0.3 });
    r.H.wound(ME, BREAK_ROW, 'arm', r.clock.now);
    r.H.wound(ME, 'cut', '', r.clock.now);
    r.H.staff(ME, ['scar', 'agreed', 'a', 'line'], 'Staff');
    r.hitToNothing(ME, 0);
    const before = r.rec(ME);
    before.ills.push({ k: 'fever', at: r.clock.now, cold: false, told: '' });
    r.H.write(ME, before);
    const healed = r.H.staffHeal ? r.H.staffHeal(ME) : { ok: false, did: [] };
    const rec = r.rec(ME);
    yes('S1 staffHeal stands somebody down up', healed.ok === true && !rec.down && r.downProp(ME).down === false);
    yes('S1 ...and clears every wound and the sickness', rec.wounds.length === 0 && rec.ills.length === 0);
    yes('S1 ...and says what it cleared', healed.ok && /down/.test(healed.did.join()) &&
      /wounds/.test(healed.did.join()) && /sickness/.test(healed.did.join()));
    yes('S1 ...and shuts their down panel', !!r.treatView(ME) && r.treatView(ME).close === true);
    r.minutes(5);
    r.H.tick();
    yes('S2 the clock that ran out after does nothing', !r.actors[ME].dead && r.deaths.length === 0);
    const again = r.H.staffHeal ? r.H.staffHeal(ME) : { ok: false, did: ['x'] };
    yes('S3 nothing left to heal: nothing written, nothing said', again.ok === true && again.did.length === 0);
  }

  // Each new owner needs a defined down value, even if never injured.
  {
    const r = rig();
    r.actor(ME, { pid: 7 });
    r.actor(HELPER, { pid: 8 });
    r.hitToNothing(ME, 0);
    const initial = r.downProp(ME);
    if (r.H.cameIn) { r.H.cameIn(HELPER); }
    yes('A1 an uninjured arrival sends an explicit false for its owner model',
      r.downProp(HELPER).down === false && r.downProp(HELPER).actorId === HELPER && !r.rec(HELPER).down);
    r.minutes(0.1);
    if (r.H.cameIn) { r.H.cameIn(ME); }
    yes('A2 reconnecting while down republishes true, preserving the original countdown',
      r.downProp(ME)?.down === true && r.downProp(ME)?.at > initial?.at &&
      r.rec(ME).down?.at === initial?.at);
    r.H.staffHeal(ME);
    if (r.H.cameIn) { r.H.cameIn(ME); }
    yes('A3 a staff-healed owner reconnects up', r.downProp(ME)?.down === false && !r.rec(ME).down);
  }

  // ---------------------------------------------- their own machine --
  const script = (r0 => (r0.made.thornswoodDown && r0.made.thornswoodDown.updateOwner) || '')(rig());
  function client(storage) {
    const log = [];
    const anim = { bSprintOK: true };
    const sp = {
      storage: require('../../tests/fixtures/engine-storage')(storage),
      printConsole: function (s) { log.push('console ' + s); },
      Game: {
        getPlayer: function () { return pc; },
        disablePlayerControls: function () { log.push('off ' + Array.prototype.slice.call(arguments, 0, 8).map(Number).join('')); },
        enablePlayerControls: function () { log.push('on ' + Array.prototype.slice.call(arguments, 0, 8).map(Number).join('')); },
        getGameSettingFloat: function (k) { return k === 'fJumpHeightMin' ? 76 : 0; },
        setGameSettingFloat: function (k, x) { log.push(k + ' ' + x); }
      },
      Debug: { sendAnimationEvent: function (who, e) { log.push('anim ' + e); if (e === 'SneakStop') { pc.sneaking = false; } if (e === 'SprintStop') { pc.sprinting = false; } } }
    };
    const pc = { cell: 1, interior: false, ws: 60,
                 getParentCell: function () { return { getFormID: function () { return pc.cell; }, isInterior: function () { return pc.interior; } }; },
                 getWorldSpace: function () { return { getFormID: function () { return pc.ws; } }; },
                 getActorValue: function () { return 100; }, isDead: function () { return false; },
                 isWeaponDrawn: function () { return false; }, sheatheWeapon: function () { },
                 getAnimationVariableBool: function (k) { return !!anim[k]; },
                 setAnimationVariableBool: function (k, x) { anim[k] = x; log.push(k + ' ' + x); } };
    const st = {};
    return { sp: sp, pc: pc, anim: anim, log: log,
             frame: function (value) { new Function('ctx', script)({ sp: sp, state: st, value: value }); } };
  }
  if (script) {
    // The flags in disablePlayerControls' order: movement, fighting, camera,
    // looking, sneaking, menus, activate, journal.
    const c = client();
    c.frame({ down: true, at: 1 });
    yes('M1 down: fighting, sneaking and pressing things off; walking (the crawl), camera, looking, menus and journal left',
      c.log.indexOf('off 01001010') !== -1);
    yes('M1 ...the bleedout pose, not a crouch, and the jump left alone', c.log.indexOf('anim BleedoutStart') !== -1 &&
      !c.log.some(function (l) { return /crouch|fJumpHeightMin|Sneak/.test(l); }));
    const held = c.sp.storage.thornswoodControlsHeld;
    yes('M1 the first hold creates a record the input and talking plugins read', held && typeof held === 'object');
    yes('M1 ...each named held for being down, and walking not', held.fighting === 'down' &&
      held.sneaking === 'down' && held.activate === 'down' && !held.movement);
    yes('M1 ...and the front plugin is told, so it refuses what would stand them up', c.sp.storage.thornswoodDown === true);
    const n = c.log.length;
    c.pc.cell = 2;
    c.frame({ down: true, at: 1 });
    yes('M2 crawling across outdoor cells does not throw the pose again (the "go down again")', c.log.length === n);
    c.pc.ws = 61; c.pc.cell = 9;
    c.frame({ down: true, at: 1 });
    yes('M2 ...a load into another worldspace plays it again', c.log.length === n + 1 && c.log[n] === 'anim BleedoutStart');
    c.frame({ down: false, at: 2 });
    yes('M3 up: all three back, nothing named held, the pose ended', c.log.indexOf('on 01001010') !== -1 &&
      Object.keys(c.sp.storage.thornswoodControlsHeld).length === 0 && c.log[c.log.length - 1] === 'anim BleedoutStop');
    yes('M3 ...and the front plugin is told they are up', c.sp.storage.thornswoodDown === false);
    const cuffed = client({ thornswoodControlsHeld: { fighting: 'cuffed' } });
    cuffed.frame({ down: true, at: 3 });
    cuffed.frame({ down: false, at: 4 });
    yes('M4 up while cuffed: the rest back, fighting still held for the cuffs',
      cuffed.log.indexOf('on 00001010') !== -1 && cuffed.sp.storage.thornswoodControlsHeld.fighting === 'cuffed');
    const switched = client({ thornswoodControlsHeld: { fighting: 'cuffed' } });
    switched.frame({ down: true, at: 5, actorId: ME });
    switched.frame({ down: true, at: 5, actorId: HELPER });
    yes('M5 a second downed owner gets its pose even when sharing a timestamp',
      switched.log.filter(function (line) { return line === 'anim BleedoutStart'; }).length === 2);
    switched.frame({ down: false, at: 5, actorId: ME });
    yes('M5 different owners can share a timestamp; the new healthy owner clears Down alone',
      switched.sp.storage.thornswoodDown === false && switched.log.includes('on 00001010') &&
      switched.sp.storage.thornswoodControlsHeld.fighting === 'cuffed');

  } else {
    yes('M0 the down property has an owner script', false);
  }
}

// ------------------------------------- everybody else's machine (#8992) --
// The real neighbour script over a fake body near somebody else: the pose
// is played once when the record says down, once more each time that body
// is loaded again, never every frame, and ended once when the record says up.
{
  const nscript = (r0 => (r0.made.thornswoodDown && r0.made.thornswoodDown.updateNeighbor) || '')(rig());
  if (nscript) {
    const log = [];
    const body = { loaded: true, is3DLoaded: function () { return body.loaded; } };
    const sp = {
      printConsole: function (s) { log.push('console ' + s); },
      Actor: { from: function (r) { return r === 'refr' ? body : null; } },
      Debug: { sendAnimationEvent: function (who, e) { log.push((who === body ? 'body ' : 'other ') + e); } }
    };
    const st = {};
    const frame = function (value) { new Function('ctx', nscript)({ sp: sp, state: st, value: value, refr: 'refr' }); };
    frame({ down: false, at: 1 });
    yes('N1 somebody up nearby: nothing is played on their body', log.length === 0);
    frame({ down: true, at: 2 });
    yes('N2 down: the pose is played on their body here', log.length === 1 && log[0] === 'body BleedoutStart');
    frame({ down: true, at: 2 });
    frame({ down: true, at: 2 });
    yes('N2 ...once, not every frame', log.length === 1);
    body.loaded = false;
    frame({ down: true, at: 2 });
    yes('N3 their body unloaded: nothing is played on it', log.length === 1);
    body.loaded = true;
    frame({ down: true, at: 2 });
    yes('N3 ...loaded again (coming near, a load): the pose is played on the new body once', log.length === 2 && log[1] === 'body BleedoutStart');
    frame({ down: true, at: 2 });
    yes('N3 ...and not again while it stays loaded', log.length === 2);
    frame({ down: false, at: 3 });
    yes('N4 up: the pose is ended on their body, once', log.length === 3 && log[2] === 'body BleedoutStop');
    frame({ down: false, at: 3 });
    yes('N4 ...and nothing more while they stay up', log.length === 3);
    const fresh = [];
    const st2 = {};
    const sp2 = Object.assign({}, sp, { Debug: { sendAnimationEvent: function (who, e) { fresh.push(e); } } });
    new Function('ctx', nscript)({ sp: sp2, state: st2, value: { down: false, at: 9 }, refr: 'refr' });
    yes('N5 a game that never drew them down ends no pose when it first sees them up', fresh.length === 0);
    frame({ down: true, at: 4 });
    yes('N6 down again later: the pose again', log.length === 4 && log[3] === 'body BleedoutStart');
    yes('N7 nothing went wrong on the way', !log.some(function (l) { return l.startsWith('console'); }));
  } else {
    yes('N0 the down property has a neighbour script, so others see the pose (#8992)', false);
  }
}

// ------------------------------------- the front plugin holds them down --
// The real block between its markers, over a fake skyrimPlatform: what the
// down script says in sp.storage, a frame, and the hook on their own
// character. FRONT=<path> runs it on another copy of the plugin.
{
  const FR = fs.readFileSync(process.env.FRONT || path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'), 'utf8').split(CR).join('');
  const a = FR.indexOf('  // >>> held down: begin >>>');
  const b = FR.indexOf('  // <<< held down: end <<<');
  yes('F0 the front plugin has the held down block', a >= 0 && b > a);
  if (a >= 0 && b > a) {
    const hook = require(path.join(REPO_DIR, 'tests', 'hook-scripts.js')).newHook(); // the fork's hook scripts (#9057)
    const updates = [], said = [];
    const sp = {
      // Skyrim Platform returns a callable sentinel for unset storage keys.
      storage: new Proxy({}, {
        get: function (target, key) {
          if (key in target) { return target[key]; }
          return function () { throw new Error('Unset storage key ' + key); };
        }
      }),
      hooks: { sendAnimationEvent: hook.target },
      hooksStorage: hook.storage,
      on: function (ev, fn) { if (ev === 'update') { updates.push(fn); } }
    };
    new Function('sp', 'guard', 'say', 'log', FR.slice(a, b))(
      sp, function (n, fn) { return fn; }, function (t) { said.push(String(t)); },
      function () { said.push(Array.prototype.slice.call(arguments).join(' ')); });
    const frame = function () { updates.forEach(function (f) { f(); }); };
    const send = function (name) { return hook.send(0x14, name, true); };
    const UP = ['staggerStart', 'recoilStart', 'recoilLargeStart', 'JumpStandingStart', 'JumpDirectionalStart',
                'SprintStart', 'SneakStart', 'SneakStop', 'IdleForceDefaultState', 'IdleStop'];
    yes('F1 one hook, on their own character and nobody else\'s', hook.adds.length === 1 && hook.adds[0].first === 0x14 && hook.adds[0].last === 0x14);
    yes('F1 ...a hook script, run on the game thread where the event is', typeof hook.adds[0].what === 'string');
    frame();
    yes('F2 a never-downed character can jump, sprint, and reset when storage returns its unset-key sentinel',
      typeof sp.storage.thornswoodDown === 'function' && UP.every(function (n) { return send(n) === n; }));
    sp.storage.thornswoodDown = true;
    frame();
    yes('F3 down: a stagger, a recoil, a jump, a sprint, a change of stance and a reset are all refused',
      UP.every(function (n) { return send(n) === ''; }));
    yes('F3 ...the pose itself and walking in it pass', send('BleedoutStart') === 'BleedoutStart' &&
      send('BleedoutStop') === 'BleedoutStop' && send('FootLeft') === 'FootLeft');
    // Every event BleedOut_State's way out names in the human graph (0_master.hkx,
    // read on the box on 22 Dec 2026), besides the death's and the script's own.
    const OUT = ['SwimStart', 'SwimStartFromRagdoll', 'swimStop', 'WardBreak', 'HorseEnterInstant', 'HorseEnterSwim',
                 'DragonMountEnter', 'DragonMountEnterInstant', 'JumpFall', 'JumpFallDirectional', 'JumpLand',
                 'JumpLandDirectional', 'JumpLandEnd', 'IdleHandCut', 'IdlePresentSkeletonKey', 'IdleReadElderScroll',
                 'IdleReadElderScrollLonger', 'IdleMesmerize', 'IdleWerewolfTransformation', 'IdleVampireLordTransformation',
                 'IdleWalkingCameraStart', 'IdleDLC2TentacleWarpBook', 'pa_VampireFeedStanding_Front',
                 'pa_KillMoveDLC02RipHeartOut', 'KillMoveVampireLordFeedFront', 'VampireFeedStanding_Back',
                 'VampireLordChangePlayer', 'DLC01WalkForward'];
    yes('F3 ...swimming, a fall, a landing and every other way out of the pose are refused (#9717)',
      OUT.every(function (n) { return send(n) === ''; }));
    yes('F3 ...the death goes through, and so does the end of the script\'s own stand up',
      ['Ragdoll', 'RagdollInstant', 'DeathAnim', 'Dismount_ATR', 'bleedOut_TransOutEnd', 'moveStart', 'TurnLeft']
        .every(function (n) { return send(n) === n; }));
    sp.storage.thornswoodDown = false;
    frame();
    yes('F5 up again: everything plays', UP.every(function (n) { return send(n) === n; }) &&
      send('SwimStart') === 'SwimStart' && send('JumpFall') === 'JumpFall');
    sp.storage.thornswoodDown = true;
    frame();
    yes('F6 a second down refuses again', send('staggerStart') === '');
    yes('F6 ...and the hook script never threw', hook.errors.length === 0);
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
