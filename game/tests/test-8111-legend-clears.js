'use strict';
/*
  test-8111-legend-clears.js

  Scenario: systems/dungeon-loot.md

  A Legend can be cleared on the server as it runs. The whole of
  game/gamemode.js over the stand-in server (tests/stand-in-server.js), with
  the real catalogue and tier table: what test-8111-legends.js holds for the
  block by itself, with a catalogue handed to it, held here for the file the
  server loads, where the catalogue is made further down than the block.

    A  With one of its fighters standing, Ysgramor's Tomb is not cleared.
    B  The last one down clears it: the title and the renown for who is in
       it, a line on the timeline, and another Legend opens in its place.
    C  A death anywhere else clears nothing.
    Z  Nothing threw.

  Read only, apart from its temp folder, which it removes.

      node game\tests\test-8111-legend-clears.js
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const NAME = "Ysgramor's Tomb", MIN = 60000, OUTSIDE = '3c:Skyrim.esm';
const place = require('../data/dungeon-tiers.json').places.find(p => p.name === NAME);
const TOMB = place.copies && place.copies[5] ? Object.values(place.copies[5].cells) : place.cells;
const CATALOGUE = standIn.npcCatalogue(), P = CATALOGUE.population;
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: 'legend-clears', loadOrder: P.plugins, settings: { loadOrder: P.plugins, thornswoodServer: 'dev' } });
w.cast(CATALOGUE, { imperial: '13744:Skyrim.esm', breton: '13741:Skyrim.esm', nord: '13746:Skyrim.esm', woodelf: '13749:Skyrim.esm' });
const person = (id, pid, name) => w.person(id, { profileId: pid, name: name, town: 'whiterun', cell: OUTSIDE, pos: [5000 + (pid % 100) * 30, 5000, 0], inventory: { entries: [] } });
const AELA = person(0xff001801, 1201, 'Aela'), DAG = person(0xff001802, 1202, 'Dag');
yes('0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { return t.done(w); }
w.arrive(AELA); w.arrive(DAG);
const L = w.box().__thornswoodLegends, R = w.box().__thornswoodDungeonRest;
for (let m = 0; m < 60 && R.staffRows().finding; m++) { w.run(MIN); }
const key = R.placeFor(TOMB[0]).key;
if (!R.isActive(key)) { R.staffTurn(key, true); }
w.moveTo(AELA, TOMB[0], [40, 0, 0]);
w.run(MIN);

const rooms = new Set(TOMB.map(c => c.toLowerCase()));
const fighters = P.keep.filter(r => r[6] === 'enemy' || r[6] === 'animal');
const standing = id => w.row(id) && !w.row(id).isDead && !w.row(id).isDisabled;
const up = fighters.filter(r => rooms.has(r[2].toLowerCase())).map(r => w.idOf(r[0])).filter(standing);
const elsewhere = fighters.filter(r => !L.placeOfRoom(r[2])).map(r => w.idOf(r[0])).find(standing);
const open = () => L.places().filter(n => L.standing(n).state === 'open');
const before = open();
if (elsewhere) { w.die(elsewhere, DAG, null); }
yes('C a death anywhere else clears nothing', !!elsewhere && L.fameOf(DAG) === '' && open().join() === before.join());
up.slice(1).forEach(id => w.die(id, AELA, null));
yes('A with one of its ' + up.length + ' standing it is not cleared', up.length > 1 && L.fameOf(AELA) === '' && L.standing(NAME).state === 'open');
w.die(up[0], AELA, null);
yes('B1 the last one down makes who is in it its champion (' + L.fameOf(AELA) + ')', /^Champion of Ysgramor's Tomb\. Renown \d+$/.test(L.fameOf(AELA)) && L.fameOf(DAG) === '');
yes('B2 they are told', w.heard(AELA).some(l => /Ysgramor's Tomb is cleared\. You are Champion of Ysgramor's Tomb/.test(l)));
yes('B3 it is cleared, and another opens in its place', L.standing(NAME).state === 'cleared' && open().length === before.length && open().some(n => before.indexOf(n) < 0));
yes('B4 the timeline has the clear', JSON.parse(fs.readFileSync(path.join(w.dir, 'data', 'lore-timeline.json'), 'utf8')).entries.some(e => e.line.indexOf(NAME) === 0 && /cleared/.test(e.line)));
t.done(w);
