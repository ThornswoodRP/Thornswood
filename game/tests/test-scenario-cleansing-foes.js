'use strict';
/*
  Scenario: systems/world-events.md
  #10494, the Cleansing of Falkreath: its enemies outdoors, in the Longhouse
  and in the inn. This runs the whole gamemode over the stand-in server: the
  event goes on only by its own switch and never beside another that holds
  Falkreath, its members stand at the fifth tier under their own names, the
  alarm brings the rest once somebody is seen in town and not before, over a
  restart too, a boss killed stays gone, and a body holds the designer's 1 to
  100 gold and one thing, once. The hatches open while it is on and not after,
  and a door inside the rooms always does.
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: '10494-cleansing-foes', settings: { thornswoodAdmins: [101] } });
const ADMIN = w.person(0xff010494, { profileId: 101, name: 'Admin', cell: '3c:Skyrim.esm', pos: [-32000, -88000, -3100] });
// The hatches into the rooms of our own (own-rooms.ts), where the plugin has them.
const ROOMS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'own-rooms.json'), 'utf8'));
const hatch = {};
ROOMS.ways.filter(h => h.event === 'falkreath-cleansing').forEach(h => { hatch[h.key] = w.ref(w.idOf(h.ref), { desc: h.ref, base: h.base, type: 'DOOR', cell: h.cell || h.world, pos: h.pos }); });
const back = w.ref(w.idOf('5f8196:Thornswood-Content.esp'), { desc: '5f8196:Thornswood-Content.esp', base: '453d8:Skyrim.esm', type: 'DOOR', cell: ROOMS.rooms[1].cell, pos: [-130, -5999, -132] });
const opens = ref => { w.moveTo(ADMIN, w.row(ref).worldOrCellDesc, w.row(ref).pos); return w.activate(ref, ADMIN).allowed !== false; };
// The kinds of enemy the catalogue has no other use for.
JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world-events.json'), 'utf8')).events
  .forEach(e => e.groups.forEach(g => g.bases.forEach(b => { if (e.id === 'falkreath-cleansing') w.record(b, 'NPC_'); })));
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
w.arrive(ADMIN);
w.run(30000);

const ID = 'falkreath-cleansing', GOLD = 0xf;
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world-events.json'), 'utf8')).events.find(e => e.id === ID);
const E = () => w.box().__thornswoodWorldEvents, L = () => w.box().__thornswoodDungeonLoot;
const row = id => E().view().rows.find(r => r.id === (id || ID));
const press = (action, v) => { w.say(ADMIN, '/staffworld worldevents ' + action + ' ' + encodeURIComponent(JSON.stringify([E().view().revision].concat(v)))); w.run(5000); };
const flip = (id, on) => press('switch', [id, on]);
const slots = () => w.readPrivate('world-events.json').slots;
const member = key => parseInt(slots()[ID + '/' + key], 16) >>> 0;
const FOES = DATA.groups.filter(g => !g.people && !g.helps), first = DATA.groups.filter(g => !g.when), waits = DATA.groups.filter(g => g.when === 'alarm'), size = gs => gs.reduce((n, g) => n + g.bases.length, 0);

// ------------------------------------------------- A. the switch --
press('all', [true]);
yes('A1 "every event on" leaves it off', row('held-falkreath').on && !row().on);
yes('A2 its row says that it takes Falkreath over from the plain hold', row().over === row('held-falkreath').name && row().after === '');
flip(ID, true);
yes('A3 and its own switch does, in one press', row().on && !row('held-falkreath').on && row('held-falkreath').standing === 0);
yes('A3 its people are gone by the story now, which one press brings back', row().peopleGone && !row('held-falkreath').peopleGone);
press('all', [true]);
yes('A4 "every event on" leaves the plain hold off while the story runs', row().on && row('held-falkreath').after === row().name && !row('held-falkreath').on && row('held-riften').on);
press('all', [false]);
flip(ID, true);
yes('A4 and it goes on by itself too', row().on);
flip('held-falkreath', true);
yes('A5 and the other cannot go on beside it', !row('held-falkreath').on);
yes('A6 Falkreath is held', E().heldBy('falkreath') === row().name);

// ---------------------------------------------------- B. who stands --
yes('B1 everybody stands but those who wait for a word (' + row().standing + ')',
  row().standing === size(first) && row().slots === row().standing && !row().seen);
const boss = member('graveyard-overlord#0');
yes('B2 the overlord is made from its record and stands in the graveyard', w.row(boss).baseDesc === DATA.groups.find(g => g.id === 'graveyard-overlord').bases[0]);
yes('B3 it fights at the fifth tier, under its own name', w.row(boss).difficultyTier === 5 && w.row(boss).displayName === 'Draugr Overlord');
const named = DATA.groups.filter(g => g.names).every(g => g.names.length === g.bases.length);
yes('B4 every name has its member', named && DATA.groups.flatMap(g => g.names || []).filter(n => n === 'Draugr Overlord').length === 3);

// ----------------------------------------------------- C. the alarm --
const HIS = DATA.groups.find(g => g.id === 'hall-tansing'), tansing = () => member('hall-tansing#0');
const at = (id, p) => Math.hypot(...w.row(id).pos.map((v, i) => v - p[i])) < 1, part = () => { const s = w.row(tansing()).npcCombatStats; return s ? s.healthMultiplier : 1; };
yes('C1 Tansing stands in his Hall at his whole strength', at(tansing(), HIS.points[0]) && part() === 1);
yes('C2 a fight in the forest raises nothing', E().fightBegan(member('forest-patrol-1#0'), ADMIN) === false && !row().seen);
yes('C3 a creature that is no member raises nothing', E().fightBegan(ADMIN, ADMIN) === false);
yes('C4 a fight in the streets does', E().fightBegan(member('streets-west#0'), ADMIN) === true && row().seen);
w.run(1000);
yes('C5 and the rest stand up', row().standing === size(first) + size(waits) && row().slots === row().standing);
yes('C6 with nobody in his Hall, Tansing hides', at(tansing(), HIS.hides) && w.row(tansing()).displayName === HIS.names[0]);
yes('C7 once', E().fightBegan(member('streets-east#0'), ADMIN) === false);

// ----------------------------------------------------- D. the bodies --
w.moveTo(ADMIN, '3c:Skyrim.esm', w.row(boss).pos);
w.die(boss, ADMIN, null);
yes('D1 Tansing is weaker from the moment an overlord falls', Math.abs(part() - 0.8) < 1e-6);
const take = id => { const before = w.count(ADMIN, GOLD); w.moveTo(ADMIN, w.row(id).worldOrCellDesc, w.row(id).pos); const said = L().onBody(ADMIN, id); if (said === '') L().take(ADMIN, 'all', ''); return w.count(ADMIN, GOLD) - before; };
const gold = take(boss);
yes('D2 the overlord\'s body holds 1 to 100 gold (' + gold + ')', gold >= 1 && gold <= 100);
yes('D3 and something beside it', w.row(ADMIN).inventory.entries.length >= 2);
yes('D4 it pays once', take(boss) === 0);
const skeleton = member('perimeter-east#0');
w.moveTo(ADMIN, '3c:Skyrim.esm', w.row(skeleton).pos);
w.die(skeleton, ADMIN, null);
w.run(6 * 60000);
if (w.row(boss) && w.row(boss).isDead) w.respawn(boss);
if (w.row(skeleton) && w.row(skeleton).isDead) w.respawn(skeleton);
w.run(1000);
yes('D5 the overlord stays gone', row().fallen === 2 && !slots()[ID + '/graveyard-overlord#0']);

// ---------------------------------------------------- E. a restart --
yes('E1 the server restarts', w.restart().loaded);
w.arrive(ADMIN);
w.run(30000);
yes('E2 the alarm, the dead and the rest are as they were', row().seen && row().fallen === 2 && row().standing === size(first) + size(waits) - 2);
yes('E3 Tansing hides still, as weak as he was', at(tansing(), HIS.hides) && Math.abs(part() - 0.8) < 1e-6);

// ------------------------------------------------------ F. a new run --
flip(ID, false);
yes('F1 switched off, nobody of it stands', row().standing === 0 && !row().seen && E().heldBy('falkreath') === null);
flip(ID, true);
yes('F2 on again: nobody has been seen, and the overlord stands', !row().seen && row().standing === size(first) && !!slots()[ID + '/graveyard-overlord#0']);
const again = member('graveyard-overlord#0');
w.die(again, ADMIN, null);
yes('F3 and its body pays anew', take(again) >= 1);

yes('F4 Tansing is back in his place, weakened by the one that fell just now', at(tansing(), HIS.points[0]) && Math.abs(part() - 0.8) < 1e-6);
w.moveTo(ADMIN, HIS.world, DATA.groups.find(g => g.id === 'hall-necromancers').points[0]);
E().fightBegan(member('streets-west#0'), ADMIN);
w.run(1000);
yes('F5 with somebody in his Hall as the alarm is raised he stays', row().seen && at(tansing(), HIS.points[0]));

// ------------------------------------------------- G. the hatches --
const outer = Object.keys(hatch).filter(k => DATA.forGood.doors.indexOf(w.row(hatch[k]).desc || ROOMS.ways.find(x => x.key === k).ref) >= 0);
yes('G0 without the right party the two in the open stay shut', outer.length === 2 && outer.every(k => !opens(hatch[k])));
w.box().__thornswoodPlague.rightParty = () => true;
opens(hatch['temple-hatch']);
yes('G0b nobody has told of them, so the hidden ones still will not lift, and say why', outer.every(k => !opens(hatch[k])) && w.heard(ADMIN).some(l => /bread crumbs/.test(l)) && w.heard(ADMIN).some(l => /under the leaves/.test(l)));
E().tell(ID, ['forest-way', 'crypt-way'], ADMIN);
opens(hatch['crypt-hatch']); w.say(ADMIN, '/foreverdeath yes'); w.run(1000);
yes('G1 for a party that may take the quest, and said yes, every hatch opens while the event is on', Object.keys(hatch).every(k => opens(hatch[k])));
flip(ID, false);
yes('G2 and none of them once it is off', Object.keys(hatch).every(k => !opens(hatch[k])));
yes('G3 they are told why', w.heard(ADMIN).some(l => /barred from the other side/.test(l) || /will not lift/.test(l)));
yes('G4 but somebody still down there gets out', opens(back));

// ------------------------------------------- H. what the designer asked --
const named_ = n => FOES.reduce((c, g) => c + (g.names || []).filter(x => x === n).length, 0), within = (n, lo, hi) => n >= lo && n <= hi;
const count = re => FOES.reduce((n, g) => n + g.bases.filter(b => re.test(b)).length, 0);
yes('H1 no more than 100 enemies (' + size(FOES) + ')', size(FOES) <= 100);
yes('H4 his six bosses, each once, by name', ['Arch-necromancer Tansing', 'Avatar of Peryite', 'Vampire Master'].every(n => named_(n) === 1) && named_('Draugr Overlord') === 3);
yes('H5 8 to 12 cultists, 8 to 12 ghosts and shades, 5 to 8 vampires, 5 to 7 warlocks',
  within(named_('Cultist of Peryite'), 8, 12) && within(named_('Ghost') + named_('Shade'), 8, 12) &&
  within(count(/^(17f8|1770|2e1)/), 5, 8) && within(count(/^551b/), 5, 7));
yes('H2 of his 20 to 25 skeletons and 15 to 20 draugr, those who stand outdoors',
  count(/^2d1(de|e0|fc|fd):/) <= 25 && count(/^(5593b|1fe8b|1ff2a|22400|38922|387c7):/) <= 20);
yes('H3 every member of a placed group has a point on the walkable ground', DATA.groups.every(g => g.place && g.points.length === g.bases.length));
t.done(w);
