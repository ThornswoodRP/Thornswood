'use strict';
/*
  test-scenario-offices.js

  Scenario: systems/offices.md

  #5198. Windhelm's offices and its jail, end to end: the WHOLE of
  game/gamemode.js over the stand-in server (tests/stand-in-server.js), every
  step a message the engine sends in the order it sends them.

  The site's list of Discord roles names Svana's account Jarl of Windhelm
  and Torvar's Guard of Windhelm. Corvin holds nothing.

    A  Svana chooses this character for Jarl of Windhelm on the Office page.
       She names Torvar Guard of Windhelm, a role his account holds, and the
       office is his character's. Corvin cannot name anybody to anything.
    B  At a cell door of Windhelm Barracks, Corvin, no guard, cannot lock it.
       Torvar opens it and locks it: the server's one lock on the cell is
       shut, for everybody, the guard too (#9062), law.json has the cell
       locked, and Corvin standing by hears it lock.
    C  Corvin's honest client never sends the press on the locked cell. A
       client that sends it anyway is refused by the engine: the cell stays
       shut. Torvar unlocks it with the lock key and it opens, then locks
       it again.
    D  Corvin claims the ordinary building; Svana cannot take his holding.
       The claim grants no guard authority and leaves actual cells locked.
    E  A restart: the cell is still locked and Torvar still the guard. He
       unlocks it and it opens for Corvin.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-offices.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({
  name: 'offices',
  files: {
    'private/allowed.json': {
      profiles: [3000, 3001, 1002],
      accounts: { 3000: 'acct-svana', 3001: 'acct-torvar', 1002: 'acct-corvin' },
      offices: { 3000: { jarl: ['windhelm'] }, 3001: { guard: ['windhelm'] } }
    }
  }
});

// --------------------------------------------------------- the barracks --
const BARRACKS = '1677a:Skyrim.esm';             // the jail's room, and the building
const CELL_DESC = 'd61e5:Skyrim.esm';            // a cell door in it the game ships unlocked (game/data/jails.json)
const FRONT_DESC = 'c0e0d:Skyrim.esm';           // the barracks' door in from the street
const CELL_BASE = '40bb2:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm';
w.record(CELL_BASE, 'DOOR');
w.record(DOOR_BASE, 'DOOR');
const CELL = w.ref(w.idOf(CELL_DESC), { base: CELL_BASE, cell: BARRACKS, pos: [0, 0, 0] });
const FRONT = w.ref(w.idOf(FRONT_DESC), { base: DOOR_BASE, cell: BARRACKS, pos: [0, 600, 0] });

const SVANA = w.person(0xff000900, { profileId: 3000, name: 'Svana', town: 'windhelm', cell: BARRACKS, pos: [0, 500, 0] });
const TORVAR = w.person(0xff000901, { profileId: 3001, name: 'Torvar', town: 'windhelm', cell: BARRACKS, pos: [40, 0, 0] });
const CORVIN = w.person(0xff000902, { profileId: 1002, name: 'Corvin', town: 'windhelm', cell: BARRACKS, pos: [-40, 0, 0] });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[SVANA, TORVAR, CORVIN].forEach(w.arrive);
w.run(30000);
const P = () => w.box().__thornswoodProperty;
function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
function law() { return w.readPrivate('law.json') || {}; }
// The server's one lock on the cell, the same for everybody (#9062).
function locked(id) { return w.prop(id, 'isLocked') === true; }
const hex = CELL.toString(16);

// ------------------------------------------------------------ A. offices --
yes('A0 the barracks are Windhelm\'s jail', P().jailOfBuilding(BARRACKS) === 'windhelm' && P().jailHoldOf(CELL_DESC) === 'windhelm');
w.say(CORVIN, '/office guard windhelm 1002');
yes('A1 Corvin cannot name anybody to anything (' + last(CORVIN) + ')', /Only the Jarl of Windhelm or staff give its offices/.test(last(CORVIN)) &&
    !P().isGuard(1002, 'windhelm'));
w.say(SVANA, '/office hold jarl windhelm');
yes('A2 Svana chooses this character for Jarl of Windhelm (' + last(SVANA) + ')', P().isJarlOf(3000, 'windhelm'));
yes('A2 Torvar is no guard until somebody puts a character in the office', !P().isGuard(3001, 'windhelm'));
// #4836: no office holds the jail building since #7071, so the Jarl is not told they claim it.
yes('A2 what the Jarl office does names no jail claim (' + last(SVANA) + ')',
    /You name and remove Windhelm's Court, Steward and Guards/.test(last(SVANA)) && !/jail/.test(last(SVANA)));
w.say(SVANA, '/office guard windhelm 3001');
yes('A3 she names Torvar Guard of Windhelm, a role his account holds (' + last(SVANA) + ')',
    /Torvar holds Guard of Windhelm now/.test(last(SVANA)) && P().isGuard(3001, 'windhelm'));
yes('A3 and he is told', w.heard(TORVAR).some(function (l) { return /names this character Guard of Windhelm/.test(l); }));

// ------------------------------------------------------------- B. a cell --
w.activate(CELL, CORVIN);
w.say(CORVIN, '/lock ' + hex);
yes('B1 Corvin cannot lock a cell (' + last(CORVIN) + ')', last(CORVIN) === 'A cell is a guard\'s to lock.' && !(law().cells || {})[CELL_DESC]);
let heardAt = w.heard(CORVIN).length;
const b2 = w.activate(CELL, TORVAR);
yes('B2 Torvar opens the cell door', b2.allowed && b2.opened);
w.say(TORVAR, '/lock ' + hex);
yes('B2 and locks it: law.json has the cell locked (' + last(TORVAR) + ')', (law().cells || {})[CELL_DESC] === true);
yes('B2 the server\'s lock on the cell is shut, for Corvin and the guard alike', locked(CELL) &&
    !w.activate(CELL, TORVAR).opened);
yes('B2 Corvin, standing by, hears it lock', w.heardSince(CORVIN, heardAt).indexOf('The cell door is locked.') >= 0);

// ---------------------------------------------------------- C. shut in --
yes('C1 Corvin\'s honest client never sends the press on the locked cell', w.honestActivate(CELL, CORVIN).notSent === true);
heardAt = w.heard(CORVIN).length;
const c2 = w.activate(CELL, CORVIN);
yes('C2 a client that sends it anyway is refused by the engine and the cell stays shut', c2.locked === true && !c2.opened && locked(CELL));
w.say(TORVAR, '/doorlook ' + hex);
yes('C3 Torvar\'s door line offers Unlock at the cell (' + JSON.stringify(w.prop(TORVAR, 'thornswoodDoorLine')) + ')',
    (w.prop(TORVAR, 'thornswoodDoorLine') || {}).x === 'unlock');
w.say(TORVAR, '/unlock ' + hex);
yes('C3 Torvar unlocks it and it opens', !locked(CELL) && w.activate(CELL, TORVAR).opened);
w.say(TORVAR, '/lock ' + hex);
yes('C3 and locks it again', locked(CELL) && (law().cells || {})[CELL_DESC] === true);

// ----------------------------------------------------- D. the building --
w.activate(FRONT, CORVIN);
w.say(CORVIN, '/claim');
yes('D1 Corvin may claim the ordinary jail building (' + last(CORVIN) + ')',
    /^You claim/.test(last(CORVIN)) && P().holderOf(BARRACKS)?.by === 1002);
w.activate(FRONT, SVANA);
w.say(SVANA, '/claim');
yes('D2 Svana cannot take Corvin\'s existing holding without its deed (' + last(SVANA) + ')',
    /is held by/.test(last(SVANA)) && P().holderOf(BARRACKS)?.by === 1002);
yes('D2 and her claim leaves the cell as the guard left it', (law().cells || {})[CELL_DESC] === true);
// #4836: the jail building is Corvin's own property like any other, so it is
// the one he claims himself (#6894), and no office comes into it.
w.record('3c:Skyrim.esm', 'WRLD');
const JORN_DOOR = w.ref(w.idOf('11aeda:WindhelmSSE.esp'), { base: DOOR_BASE, cell: '3c:Skyrim.esm', pos: [130000, -9000, 9000] });
w.moveTo(CORVIN, '3c:Skyrim.esm', [130040, -9000, 9000]);
w.activate(JORN_DOOR, CORVIN);
w.say(CORVIN, '/claim');
yes('D3 holding the jail building, Corvin cannot claim a house as well (' + last(CORVIN) + ')',
    /You hold Windhelm Barracks already, and a character claims one property of their own/.test(last(CORVIN)) &&
    !P().holderOf('115c21:WindhelmSSE.esp'));
w.moveTo(CORVIN, BARRACKS, [-40, 0, 0]);

// ----------------------------------------------------------- E. restart --
const r = w.restart();
yes('E1 the server restarts and the gamemode loads again', r.loaded);
[SVANA, TORVAR, CORVIN].forEach(w.arrive);
w.run(30000);
yes('E1 the cell is still locked and Torvar still the guard', (law().cells || {})[CELL_DESC] === true && P().isGuard(3001, 'windhelm'));
yes('E1 the server kept the cell\'s lock over the restart, and Corvin is still refused at it',
    locked(CELL) && !w.activate(CELL, CORVIN).opened);
w.activate(CELL, TORVAR);
w.say(TORVAR, '/unlock ' + hex);
yes('E2 Torvar unlocks it (' + last(TORVAR) + ')', (law().cells || {})[CELL_DESC] === false);
yes('E2 and it opens for Corvin', !locked(CELL) && w.activate(CELL, CORVIN).opened);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
