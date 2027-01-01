// test-8599-rob-key.js
//
// #8599. Patrick: robbery is called Rob, it is on the panel when you look at
// another person, and Skyrim's own Pickpocket prompt goes (the fork's
// PickpocketPrompt gives no actor that line). This lifts the Rob block out
// of game/plugins/thornswood-front.js and drives it against a fake game:
//   R  when the panel offers Rob: sneaking, within the server's 256 units,
//      in the same cell;
//   P  the Rob key checks the skill, and the next update asks the server
//      for that person. Nothing in chat or over a menu does so.
//   M  a press whose person moved out of reach, or away from the crosshair,
//      before the update sends nothing;
//   D  the panel draws "Rob" on the Activate key while it is offered, and
//      gives E to a letter when there is one.
//   N  #9546 (Patrick, 20 Dec 2026, "Anyone can open their pack"): on a
//      person the near list marks down, the same key is offered to anybody
//      in reach, standing and with no rob unlock, reads "Open their pack",
//      and a press sends the same request.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');

const FRONT = fs.readFileSync(path.join(__dirname, '..', 'game', 'plugins', 'thornswood-front.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const START = '  // Whether the last poll found the person under the crosshair robbable (#8599).';
const END = "    } catch (e) { log('rob: could not activate', want + ':', e); }\n  }));";
const a = FRONT.indexOf(START), b = FRONT.indexOf(END, a);
yes('the Rob block is in the front where this reads it', a >= 0 && b > a);
yes('the crosshair poll marks the row robbable from the game', /lookingDown = !!row\.dn;\n\s+lookingRob = robReach\(ref, lookingDown\);\n\s+drawPrompt\(cover \? null : \(lookingRob \? Object\.assign\(\{\}, row, \{ rb: 1 \}\) : row\)\);/.test(FRONT));
yes('the buttons try Rob after a letter and before the driver and the trader',
  /if \(lookActionPress\(e\)\) return;\n\s+if \(driverPress\(e\)\) return;/.test(FRONT) && /lookMatches\('Rob',e\) && robPress\(e\)/.test(FRONT));
if (a < 0 || b < 0) { done(); } else {

  // ------------------------------------------------------- a fake game --
  const world = {
    sneaking: true,
    me: { x: 0, y: 0, z: 0, cell: 0x3c },
    them: { x: 100, y: 100, z: 0, cell: 0x3c, id: 0xff001234 },
    crosshair: true,
    activated: [],
  };
  const cell = (id) => ({ getFormID() { return id; } });
  const player = {
    isSneaking() { return world.sneaking; },
    getParentCell() { return cell(world.me.cell); },
    getPositionX() { return world.me.x; }, getPositionY() { return world.me.y; }, getPositionZ() { return world.me.z; },
  };
  const them = {
    getFormID() { return world.them.id; },
    getParentCell() { return cell(world.them.cell); },
    getPositionX() { return world.them.x; }, getPositionY() { return world.them.y; }, getPositionZ() { return world.them.z; },
    activate(by, defaultOnly) { world.activated.push({ by: by, defaultOnly: defaultOnly }); },
  };
  let update = null;
  const said = [], notes = [], requested = [];
  const owner = { thornswoodCharacter: { unlocks: { rob: 2 } } };
  const storage = require('./fixtures/engine-storage')({ ownerModelSet: true, ownerModel: owner });
  const near = {};
  const box = {
    sp: {
      storage,
      on(ev, fn) { if (ev === 'update') { update = fn; } },
      Input: { isKeyPressed(code) { return code === 42 && world.shift !== false; } },
      Game: { getPlayer() { return player; }, getCurrentCrosshairRef() { return world.crosshair ? them : null; } },
    },
    guard(name, fn) { return fn; },
    say(line) { said.push(line); },
    log() { },
    claims: { chat: false },
    menu: '',
    globalThis: {
      thornswoodSocialServerId(id) { return id; },
      __thornswoodRequestRobbery(id) { requested.push(id); return true; },
    },
  };
  const api = new Function('sp', 'guard', 'say', 'log', 'claims', 'busyMenuOpenNow', 'globalThis', 'note', 'nearList',
    'let lookingAt = ""; const ini = "";\n' + FRONT.slice(FRONT.indexOf('  function iniNumber('), FRONT.indexOf('\n  }\n', FRONT.indexOf('  function iniNumber(')) + 4) + require('./fixtures/look-actions')(FRONT).bindings + FRONT.slice(a, b + END.length) +
    '\nreturn { robReach: robReach, robPress: robPress,' +
    ' look(hex, ok, down) { lookingAt = hex; lookingRob = ok; lookingDown = !!down; }, asked() { return robAsked; } };')(
    box.sp, box.guard, box.say, box.log, box.claims, function () { return box.menu; }, box.globalThis,
    text => notes.push(text), () => near);
  const HEX = (0xff001234).toString(16);
  near[HEX] = {};
  const E = { userEventName: 'Activate', code:18 };

  // ---------------------------------------------------------------- R --
  yes('R1 sneaking 141 units away in the same cell, Rob is offered', api.robReach(them) === true);
  world.sneaking = false;
  yes('R2 standing up, it is not', api.robReach(them) === false);
  world.sneaking = true;
  world.them.x = 256; world.them.y = 0;
  yes('R3 at exactly 256 units it still is, as the server measures', api.robReach(them) === true);
  world.them.x = 200; world.them.y = 200;
  yes('R4 at 283 units it is not', api.robReach(them) === false);
  world.them.x = 100; world.them.y = 100; world.them.z = 300;
  yes('R5 nor 300 units above, the server counts height too', api.robReach(them) === false);
  world.them.z = 0; world.them.cell = 0x99;
  yes('R6 nor in another cell', api.robReach(them) === false);
  world.them.cell = 0x3c;
  yes('R7 nor with nobody under the crosshair', api.robReach(null) === false);

  // ---------------------------------------------------------------- P --
  api.look(HEX, false);
  yes('P1 E on a person the panel does not offer Rob on is left for the next button', api.robPress(E) === false && !api.asked());
  api.look(HEX, true);
  world.shift = false;
  yes('P2 plain E cannot rob', api.robPress(E) === false);
  world.shift = true;
  yes('P2 another key is left alone', api.robPress({ userEventName: 'Jump' }) === false && !api.asked());
  box.claims.chat = true;
  yes('P3 so is E while typing in chat', api.robPress(E) === false && !api.asked());
  box.claims.chat = false; box.menu = 'InventoryMenu';
  yes('P4 and E over one of Skyrim\'s menus', api.robPress(E) === false && !api.asked());
  box.menu = '';
  const unlock = owner.thornswoodCharacter;
  unlock.unlocks = {};
  box.globalThis.thornswoodPaidUnlocks = { rob: 2 };
  world.shift = false;
  yes('ordinary activation is still available without the skill', !api.robPress(E) && !notes.length);
  world.shift = true;
  yes('holding the key does not repeat the explanation',
    !api.robPress({ ...E, isHeld: true }) && !api.robPress({ ...E, isRepeating: true }) && !notes.length);
  yes('P4a an in-reach Rob attempt with no training explains the required skill immediately',
    api.robReach(them) && api.robPress(E) && !api.asked() && notes.join() === 'Pickpocket skill required.');
  update();
  yes('P4b no pack, request or activation, even with old skills left by a different character',
    requested.length === 0 && !world.activated.length);
  for (const invalid of [0, -1, '2', true, 0.5]) {
    unlock.unlocks = { rob: invalid };
    notes.length = 0;
    yes('P4c invalid points do not permit a robbery (' + invalid + ')',
      api.robPress(E) && !api.asked() && notes.join() === 'Pickpocket skill required.');
  }
  for (const missing of [undefined, null, []]) {
    unlock.unlocks = missing;
    notes.length = 0;
    yes('P4d absent or invalid skills give a loading message instead of saying to buy the skill',
      api.robPress(E) && !api.asked() && notes.join() === 'Character skills are loading.');
  }
  unlock.unlocks = { rob: 2 };
  storage.ownerModelSet = false;
  notes.length = 0;
  yes('P4e a stale actor while the next character loads cannot grant the skill',
    api.robPress(E) && !api.asked() && notes.join() === 'Character skills are loading.');
  storage.ownerModelSet = true;
  delete storage.ownerModel;
  notes.length = 0;
  yes('the engine placeholder for an absent owner cannot grant access',
    api.robPress(E) && !api.asked() && notes.join() === 'Character skills are loading.');
  storage.ownerModel = owner;
  notes.length = 0;
  api.robPress(E); unlock.unlocks = {}; update();
  yes('P4f losing the skill before the next update cancels the request',
    !requested.length && !world.activated.length && notes.join() === 'Pickpocket skill required.');
  unlock.unlocks = { rob: 2 };
  notes.length = 0;
  api.robPress(E); storage.ownerModel = { thornswoodCharacter: { unlocks: { rob: 2 } } }; update();
  yes('P4g a different trained character cannot inherit a pending key press', !requested.length);
  storage.ownerModel = owner;
  delete box.globalThis.thornswoodPaidUnlocks;
  yes('P5 E while the panel offers Rob is used, and asks for that person', api.robPress(E) === true && api.asked() === HEX);
  yes('P6 nothing is called on the game in the press itself', world.activated.length === 0);
  update();
  yes('P7 buying the skill in this session sends one explicit request for this person',
    requested.length === 1 && requested[0] === 0xff001234 && world.activated.length === 0 &&
    said.some((l) => l === 'rob on ' + HEX + ': asked the server'));
  update();
  yes('P8 and only once', requested.length === 1 && !notes.length);
  const request = box.globalThis.__thornswoodRequestRobbery;
  delete box.globalThis.__thornswoodRequestRobbery;
  api.robPress(E); update();
  yes('P9 no native activation if the explicit request is unavailable', !world.activated.length && requested.length === 1);
  box.globalThis.__thornswoodRequestRobbery = request;

  // ---------------------------------------------------------------- M --
  api.robPress(E);
  world.sneaking = false;
  update();
  yes('M1 standing up before the update sends nothing', requested.length === 1 &&
    said.some((l) => l === 'rob on ' + HEX + ': no longer in reach, nothing sent'));
  world.sneaking = true;
  api.robPress(E);
  world.crosshair = false;
  update();
  yes('M2 nor looking away before it', requested.length === 1);
  world.crosshair = true;
  api.robPress(E);
  world.them.id = 0xff005678;
  update();
  yes('M3 nor somebody else under the crosshair by then', requested.length === 1);
  world.them.id = 0xff001234;

  // ---------------------------------------------------------------- N --
  world.sneaking = false;
  yes('N1 standing beside a person who is down, the key is offered', api.robReach(them, true) === true);
  unlock.unlocks = {};
  yes('N2 without the rob unlock too', api.robReach(them, true) === true);
  yes('N3 while a person who is up is not robbed without it', api.robReach(them, false) === false);
  world.them.x = 200; world.them.y = 200;
  yes('N4 a person who is down 283 units away is out of reach', api.robReach(them, true) === false);
  world.them.x = 100; world.them.y = 100;
  const askedBefore = [];
  box.globalThis.__thornswoodRequestRobbery = id => { askedBefore.push(id); return true; };
  api.look(HEX, true, true);
  near[HEX] = { dn: 1 };
  notes.length = 0;
  api.robPress(E); near[HEX] = {}; update();
  yes('N4a a recovered person is no longer an open pack', !askedBefore.length);
  near[HEX] = { dn: 1 };
  api.robPress(E); update();
  yes('N5 a press asks the server for their pack, standing, and says so',
    !notes.length && askedBefore.length === 1 && askedBefore[0] === 0xff001234 &&
    said.some((l) => l === 'open the pack of ' + HEX + ': asked the server'));
  delete box.globalThis.__thornswoodRequestRobbery;
  world.sneaking = true;
  api.look(HEX, true, false);

  // ---------------------------------------------------------------- D --
  const d0 = FRONT.indexOf('  function drawPrompt(row) {');
  const d1 = FRONT.indexOf("\n  }\n", d0);
  let html = '';
  const LABELS = require('./fixtures/look-actions.js')(FRONT).labels;
  const draw = new Function('T', 'lookingSig', 'escapeHtml', 'deliverName', 'FRIEND_NAME', 'TRADE_NAME', 'MUTE_NAME',
    'PARTY_NAME', 'SLEEP_NAME', 'APPRENTICE_NAME', 'HAIR_DYE_NAME', 'CONTRACT_NAME', 'TREAT_NAME', 'LOOK_CSS', 'lookActionShown', 'lookKey',
    LABELS + 'let s = lookingSig;\n' + FRONT.slice(d0, d1 + 4).replace(/lookingSig/g, 's') + '\nreturn drawPrompt;')(
    { js(src) { html = src; } }, '', (t) => String(t), () => 'E', 'G', 'H', 'B', 'P', 'U', 'K', 'K', 'K', 'T', '', ()=>true, id=>({Letter:'E',Rob:'Shift+E'})[id]||id);
  draw({ n: 'Ann', rb: 1 });
  yes('D1 the panel draws Rob on Shift+E while it is offered', /E<\\\/span>|E<\/span>/.test(html) && /Rob/.test(html));
  draw({ n: 'Ann' });
  yes('D2 and no Rob when it is not', !/>Rob</.test(html.replace(/\\"/g, '"').replace(/\\\//g, '/')));
  draw({ n: 'Ann', rb: 1, dn: 1 });
  const downHtml = html.replace(/\\"/g, '"').replace(/\\\//g, '/');
  yes('N6 on a person who is down the key reads Open their pack, not Rob', />Open their pack</.test(downHtml) && !/>Rob</.test(downHtml));
  draw({ n: 'Ann', rb: 1, d: 1 });
  const clean = html.replace(/\\"/g, '"').replace(/\\\//g, '/');
  yes('D3 a letter for them keeps E, and Rob remains independently shown', />Hand over a letter</.test(clean) && />Rob</.test(clean));
  done();
}
