'use strict';
/*
  test-scenario-combat.js

  Scenario: systems/combat.md

  #5198, #9823. A fight, end to end: the WHOLE of game/gamemode.js over the
  stand-in server (tests/stand-in-server.js), on a dev server with every
  placed person the catalogue keeps, so the bandits of Halted Stream Camp are
  there to fight. A blow is the engine's order (ActionListener::OnWeaponHit):
  OnHit to the target, onBlow with what it works out, then the damage.

  Brenna is a Bulwark, Arvid a Berserker, and Corvin a tailor.

    A  Brenna swings with less stamina than a sword takes: the blow does half,
       and the chat says why, once.
    B  Arvid's war axe leaves the bandit bleeding: 3% of the blow a second for
       five seconds.
    C  Brenna's perfect block staggers the bandit; one just after it does not.
    D  Arvid strikes the last blow. The kill is shared: both halves climb by
       half the pieces, rounded up.
    E  Arvid closes the game after fighting only bandits: nothing keeps their
       character.
    F  Brenna strikes Corvin and Corvin closes the game: Corvin's character
       stays, can still be struck, and is out of the world after a minute.
    G  It happens again and Corvin comes back in that minute: the character is
       theirs, and stays in the world.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-combat.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const CATALOGUE = standIn.npcCatalogue();
const P = CATALOGUE.population;
const LEDGER = require('../../scripts/ops/New-AlphaMerchantLedger.js')
  .createAlphaMerchantLedger(require('../../game/data/merchant-roster.json'), require('../../game/data/npc-population.json'));
const RACES = { imperial: '13744:Skyrim.esm', breton: '13741:Skyrim.esm' };
const CAMP = '3c:Skyrim.esm';
const SWORD = '12eb7:Skyrim.esm';    // Iron Sword: DNAM animation 1
const AXE = '13790:Skyrim.esm';      // Iron War Axe: DNAM animation 3, and its keyword
const AXE_KEYWORD = '1e712:Skyrim.esm';

const w = standIn.world({
  name: 'combat',
  settings: { loadOrder: P.plugins, thornswoodServer: 'dev' },
  loadOrder: P.plugins,
  files: { 'private/merchant-ledger.json': LEDGER, 'private/merchant-ledger.initialized': '1' }
});
w.cast(CATALOGUE, RACES);
w.record(AXE_KEYWORD, 'KYWD', { editorId: 'WeapTypeWarAxe' });
w.record(SWORD, 'WEAP', { editorId: 'IronSword', fields: [{ type: 'DNAM', data: [1, 0, 0, 0] }] });
w.record(AXE, 'WEAP', { editorId: 'IronWarAxe', fields: [{ type: 'DNAM', data: [3, 0, 0, 0] }] });

function at(n) { return [15600 + 40 * n, 20000, -4300]; }
const BRENNA = w.person(0xff000c00, { profileId: 1000, name: 'Brenna', prof: 'warrior', half: 'bulwark', cell: CAMP, pos: at(0) });
const ARVID = w.person(0xff000c01, { profileId: 1002, name: 'Arvid', prof: 'warrior', half: 'berserker', cell: CAMP, pos: at(1) });
const CORVIN = w.person(0xff000c02, { profileId: 1004, name: 'Corvin', prof: 'tailor', cell: CAMP, pos: at(2) });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[BRENNA, ARVID, CORVIN].forEach(w.arrive);
w.run(30000);
const BANDIT = w.idOf('50533:Skyrim.esm');
yes('P1 a bandit of the camp is loaded and server-controlled', !!w.row(BANDIT) && w.row(BANDIT).serverControlled === true);

function hp(a) { return Math.round(w.health(a) * 1000) / 10; }   // health points out of 100
function did(kind, a) { return w.did.filter(function (d) { return d[1] === a && d[2] === kind; }).length; }
function work(a, half) { const s = w.prop(a, 'thornswoodCharacter'); return Number(((s && s.work) || {})[half]) || 0; }
const TIRED = 'You are out of stamina, so your blows do half.';

// ---------------------------------------------------------- A. out of breath --
w.hit(BANDIT, BRENNA, SWORD, { damage: 10, stamina: 1 });
w.hit(BANDIT, BRENNA, SWORD, { damage: 10, stamina: 1 });
w.run(300);
yes('A1 two swings of 10 with 1 stamina left take 5 each (' + hp(BANDIT) + ')', hp(BANDIT) === 90);
yes('A2 and the chat says why, once', w.heard(BRENNA).filter(function (l) { return l === TIRED; }).length === 1);
w.hit(BANDIT, BRENNA, SWORD, { damage: 10, stamina: 4 });
yes('A3 with the 4 a sword takes the swing is whole (' + hp(BANDIT) + ')', hp(BANDIT) === 80);

// ------------------------------------------------------------ B. an axe --
w.hit(BANDIT, ARVID, AXE, { damage: 20 });
yes('B1 the blow itself is 20 (' + hp(BANDIT) + ')', hp(BANDIT) === 60);
w.run(10000);
yes('B2 and the wound bleeds 3 more, then stops (' + hp(BANDIT) + ')', hp(BANDIT) === 57);

// -------------------------------------------------------- C. a perfect block --
const steadyBefore = did('stagger', BANDIT);
w.hit(BRENNA, BANDIT, SWORD, { blocked: true, perfect: true, stopped: 15 });
yes('C1 a perfect block takes no health and staggers the bandit', hp(BRENNA) === 100 && did('stagger', BANDIT) === steadyBefore + 1);
w.hit(BRENNA, BANDIT, SWORD, { blocked: true, perfect: true, stopped: 15 });
yes('C2 another within four seconds does not stagger it again', did('stagger', BANDIT) === steadyBefore + 1);

// ------------------------------------------------------- D. a shared kill --
const was = [work(BRENNA, 'bulwark'), work(ARVID, 'berserker')];
w.hit(BANDIT, ARVID, AXE, { damage: 100 });
w.run(300);
const got = [work(BRENNA, 'bulwark') - was[0], work(ARVID, 'berserker') - was[1]];
yes('D1 the bandit is dead', w.row(BANDIT).isDead === true);
yes('D2 the kill counts for both warriors, the same for each (' + got.join(', ') + ')', got[0] > 0 && got[0] === got[1]);

// ------------------------------------------- E, F, G. leaving in a fight --
yes('E1 leaving after a fight with a bandit keeps nobody in the world', w.leave(ARVID) === false);
w.arrive(ARVID);
w.run(2000);

w.hit(CORVIN, BRENNA, SWORD, { damage: 10 });
w.run(5000);
yes('F1 Corvin leaves five seconds after a person struck them: the character stays', w.leave(CORVIN) === true &&
  did('stand still', CORVIN) === 1 && did('enabled', CORVIN) === 0);
w.hit(CORVIN, BRENNA, SWORD, { damage: 10 });
yes('F2 and can still be struck (' + hp(CORVIN) + ')', hp(CORVIN) < 90);
w.run(61000);
yes('F3 after a minute it is out of the world', w.row(CORVIN).isDisabled === true);

w.arrive(CORVIN);
w.row(CORVIN).isDisabled = false;   // the engine enables a character its owner is given
w.run(2000);
w.hit(CORVIN, BRENNA, SWORD, { damage: 10 });
yes('G1 it stays the next time too', w.leave(CORVIN) === true);
w.run(20000);
w.arrive(CORVIN);
w.run(61000);
yes('G2 coming back in that minute keeps them in the world', w.row(CORVIN).isDisabled === false);

t.done(w);
