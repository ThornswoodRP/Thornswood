'use strict';
/*
  One character as the server sends them to the Esc menu, with something on
  every page of You and People, for the harnesses that draw those pages.
  Given the time now, so every clock on it is running.
*/
module.exports = function (now) {
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const drawnTree = {
    Body: [['health', 'Health', [['vitality', 'Vitality', 2, 'Cheat Death', '+10 health', 'Once a day, a killing blow leaves you at 1 health'], ['fortitude', 'Fortitude', 1, 'Troll\'s Blood', '+10% health recovery', 'In a fight, health returns at 2 a second'], ['might', 'Might', 5, 'Devastating Blow', '+5% melee damage', 'A power attack deals 25% more'], ['resilience', 'Resilience', 0, 'Unshakeable', '+10 armour', 'Nothing staggers you while you block'], ['toughness', 'Toughness', 0, 'Purified Blood', '+10 poison and disease resistance', 'Disease does not take; poison deals 25%']]],
      ['magicka', 'Magicka', [['capacity', 'Capacity', 3, 'Archmage\'s Vessel', '+10 magicka', 'Under a tenth, magicka returns to half, once a day'], ['efficiency', 'Efficiency', 5, 'Font of Magic', '-3 spell cost in your schools', 'Once a day, 15 seconds of free spells']]],
      ['stamina', 'Stamina', [['endurance', 'Endurance', 1, 'Tireless', '+10 stamina', 'Sprints, swings and bashes cost half'], ['burden', 'Burden', 4, 'Pack Mule', '+15 carry weight', 'Being overloaded does not slow you']]]],
    Combat: [['weapons', 'Weapons', [['onehanded', 'One-handed', 2, 'Riposte', '+5% one-handed damage', 'A hit straight after a block deals 30% more'], ['dualwield', 'Dual wield', 0, 'Flurry', '+5% attack speed with two weapons', 'Every fourth swing costs no stamina', { unlock: 'dual', name: 'Dual wield' }]]],
      ['defence', 'Defence', [['block', 'Block', 0, 'Shield Wall', '+5% damage blocked', 'Blocking stops arrows and bolts entirely']]]],
    Stealth: [['thieving', 'Thieving', [['sneak', 'Sneak', 1, 'Light Step', '+5% harder to notice', 'Crouched, your steps make no sound'], ['lockpicking', 'Lockpicking', 0, 'Locksmith', 'Picks break 10% less', 'Expert locks open like Advanced ones', { unlock: 'locks', name: 'Pick locks' }]]]]
  };
  const treeBranches = Object.keys(drawnTree).map(name => ({ name: name, groups: drawnTree[name].map(g => ({ key: g[0], name: g[1], skills: g[2].map(s => ({
    key: s[0], name: s[1], points: s[2], cap: 5, perPoint: s[4], gives: {}, perk: { key: s[3], name: s[3], does: s[5], inGame: true, held: s[2] >= 5 },
    needs: s[6] || null, open: s[2] < 5 && !(s[6] && s[6].unlock === 'dual'), why: s[6] && s[6].unlock === 'dual' ? 'Dual wield needs Dual wield first, on the Unlocks tab' : '' })) })) }));
  return {
    creating: false, now: now,
    identity: { name: 'Corvus Aldaine', profile: 41, race: 'Imperial', created: now - 20 * DAY, trackedMs: 214 * HOUR, gold: 1214,
      memberships: [{ kind: 'faction', name: 'College of Winterhold', rank: 'Member' }, { kind: 'business', name: 'The Black-Briar Meadery', rank: 'Clerk' }],
      offices: [], discord: { roles: ['Milk Drinker', 'Playtester'], patron: 'Milk Drinker' },
      hair: { current: { name: 'Brown', colour: '#4a3020' }, made: { name: 'Brown', colour: '#4a3020' } } },
    firstSteps: { steps: [
      { key: 'board', name: 'The notice board', done: true, text: 'Read the notice board in Riften.' },
      { key: 'work', name: 'Your first work', done: true, text: 'Gather one thing with your class.' },
      { key: 'cook', name: 'The Cook', done: false, text: 'Find the Cook at the Bee and Barb in Riften.' }],
      cook: { cell: '16bd9:Skyrim.esm', position: [10, 20, 0], map: null } },
    purse: { gold: 1214, owed: [{ gold: 60, from: 'The Black-Briar Meadery' }],
      moves: [{ at: now - 20 * MIN, what: 'Trade', with: 'Selene Varo', gold: -45, after: 1214 }, { at: now - 26 * HOUR, what: 'Wages', with: 'The Black-Briar Meadery', gold: 60, after: 1259 }],
      trades: [{ at: now - 20 * MIN, them: 'Selene Varo', gave: [], goldGave: 45, got: [{ n: 'Nightshade', c: 3 }], goldGot: 0 }] },
    records: { fish: 17, ore: 8, crops: 21, carcasses: 4, deaths: 2, lastDeath: 'riften', walked: 48210, bigFish: { name: 'Salmon', weight: 9.4 }, holds: { riften: 90 * HOUR, whiterun: 24 * HOUR } },
    'class': 'gatherer', profession: 'alchemist', half: 'blightbrewer', schools: [],
    ranks: { gatherer: 'advanced', blightbrewer: 'advanced', physicker: 'novice', hearthcook: 'novice', restoration: 'advanced', alteration: 'novice' },
    progress: { gatherer: { next: 'expert', done: 142, need: 400 }, blightbrewer: { next: 'expert', done: 61, need: 150 }, physicker: { next: 'advanced', done: 100, need: 100 } },
    apprentice: { used: 1, of: 2, mastered: [], took: [], sister: { half: 'physicker', rank: 'novice' },
      by: [{ id: 'ff000044', name: 'Selene Varo', half: 'hearthcook', kind: 'outside', stands: true, since: now - 13 * DAY }] },
    changeChoices: { 'class': { used: 0, cost: 0, then: 5 }, profession: { used: 1, cost: 5, then: 10 } },
    points: 3, pointOrigins: { creation: 5, creationLeft: 0, rankLeft: 3, ranks: 21 }, skillCap: 5, treeBranches: treeBranches,
    tree: { vitality: 2, fortitude: 1, might: 5, capacity: 3, clarity: 1, efficiency: 5, endurance: 1, burden: 4 },
    perkClocks: { fontofmagic: { ready: 0, until: 0 } },
    pointEffects: { vitality: { health: 10 }, fortitude: { healRateMult: 10 }, might: { attackDamageMult: 0.05 }, resilience: { damageResist: 10 },
      toughness: { poisonResist: 10, diseaseResist: 10 }, capacity: { magicka: 10 }, clarity: { magickaRateMult: 10 }, potency: { spellPowerMult: 5 },
      ward: { magicResist: 5 }, efficiency: { spellCostMult: -4 }, endurance: { stamina: 10 }, vigor: { staminaRateMult: 10 }, agility: { speedMult: 2 },
      burden: { carryWeight: 20 }, precision: { critChance: 2 } },
    unlocks: [['ride', 'Ride a horse', 1, false, 'Mount and ride any horse you may use'], ['locks', 'Pick locks', 2, true, 'Try any lock with a lockpick'],
      ['rob', 'Pickpocket', 2, false, 'Take from somebody\'s pockets'], ['sneak', 'Sneak attacks', 2, false, 'A hit nobody saw coming deals more'],
      ['dual', 'Dual wield', 1, false, 'A weapon in each hand'], ['saddle', 'Fight from the saddle', 2, false, 'Swing and shoot while riding'],
      ['swim', 'Swim in heavy armour', 1, false, 'No sinking in a full heavy set'], ['bow', 'Carry a second bow', 1, false, 'Two bows ready, swapped at once']].map(function (u) {
      return { id: u[0], name: u[1], lets: u[4], cost: u[2], owned: u[3], available: true, needs: u[0] === 'saddle' ? ['ride'] : [], reason: '', blocked: u[0] === 'saddle' ? 'Ride a horse' : '' };
    }),
    book: { halves: [{ key: 'physicker', how: 'sister', rank: 'novice' }, { key: 'hearthcook', how: 'taught', rank: 'novice' }], none: null },
    spells: { Healing: true, 'Fast Healing': true, Oakflesh: true, Candlelight: true }, spellPoints: 1,
    spellFrom: { Healing: 'start', 'Fast Healing': 'a point', Oakflesh: 'tome', Candlelight: 'start' },
    staff: { points: 2, rank: 'advanced', mine: ['a:Skyrim.esm'], spells: [['a:Skyrim.esm', 'Flames', 'novice', 'destruction'], ['b:Skyrim.esm', 'Firebolt', 'advanced', 'destruction'], ['c:Skyrim.esm', 'Fireball', 'expert', 'destruction']] },
    college: { gain: 2, opens: now + 6 * HOUR + 12 * MIN, hours: 24, halls: ['the Hall of Countenance', 'the Hall of Attainment'],
      schools: ['restoration', 'alteration'],
      taken: [{ at: now - 8 * DAY, where: 'the Hall of Attainment', gain: 2 }, { at: now - 12 * DAY, where: 'the Hall of Countenance', gain: 2 }] },
    alchemy: { eaten: [
      { name: 'Canis Root', of: 4, slots: ['Damage Stamina', 'Paralysis', null, null] }, { name: 'Imp Stool', of: 4, slots: ['Damage Health', 'Lingering Damage Health', 'Paralysis', null] },
      { name: 'Deathbell', of: 4, slots: ['Damage Health', 'Ravage Stamina', null, null] }], recipes: [{ makes: ['Paralysis'], 'with': ['Canis Root', 'Imp Stool'], times: 3 }] },
    body: {
      needs: {
        food: { value: 64, word: 'Fed', band: 'fine', costs: {}, fills: [['Cooked meal', '+25'], ['Bread, cheese, ingredients', '+15']] },
        drink: { value: 41, word: 'Thirsty', band: 'weary', costs: { magicka: -20, speedMult: -3 }, fills: [['A river', '+20, 15% fouled'], ['Ale', '+30']] },
        rest: { value: 77, word: 'Rested', band: 'fine', costs: {}, fills: [['Your own bed', '+80 an hour']] },
        temp: { value: 52, word: 'Comfortable', band: 'fine', costs: {}, fills: [['A fire at your feet', '+34']] } },
      on: [{ name: 'Tipsy', gives: { attackDamageMult: 0.05 }, until: now + 4 * MIN }, { name: 'Warm meal', does: 'Warmer by 4', until: now + 13 * MIN }, { name: 'Wet', does: 'Clothes count half' }],
      hurt: { wounds: [{ where: 'Left arm', what: 'Cut', treated: 'bandaged', risk: 10 }], ills: [] } },
    build: { height: 1.02, weight: 60, carrying: 212, most: 300 },   // sent by the game, not by the server
    hairDye: { colours: { current: { name: 'Brown', colour: '#4a3020' }, made: { name: 'Brown', colour: '#4a3020' } }, steeping: { name: 'Nightshade Hair Dye', until: now + 40000 },
      dyes: [{ id: 'black', name: 'Black Hair Dye', count: 2, colour: '#1b1918', washTo: '' }, { id: 'copper', name: 'Copper Hair Dye', count: 1, colour: '#a4512a', washTo: '' }, { id: 'hair-wash', name: 'Hair Wash', count: 1, colour: '#4a3020', washTo: 'Brown' }] },
    contracts: { chars: 1000, next: 5,
      waiting: [{ n: 9, number: 4, from: 'Torvald Grey-Mane', to: 'Corvus Aldaine', at: now - 6 * DAY, terms: 'Ten Paralysis Draughts delivered to Understone Keep by the 18th.\n600 gold paid on delivery.' }],
      sent: [{ n: 8, number: 3, wrote: true, from: 'Corvus Aldaine', to: 'Imani Saadia', at: now - 6 * DAY, terms: 'Two Snowberries a day.' }],
      signed: [{ n: 4, number: 1, from: 'Torvald Grey-Mane', to: 'Corvus Aldaine', at: now - 19 * DAY, signedAt: now - 19 * DAY, mark: 'kept', otherMark: '', terms: 'Silver.' }] },
    property: [
      { name: 'Honeyside', mine: true, what: 'home', where: 'Riften', b: 'honeyside', locked: true, keyed: true, since: now - 23 * DAY, lapses: now + 30 * HOUR, rent: null, before: 0,
        upkeep: { missed: false, asks: true, hours: 20, wood: 2, mendSeconds: 60, mending: false }, sleep: [{ pid: 44, name: 'Selene Varo' }], at: { title: 'Honeyside', cell: '3c:Skyrim.esm', pos: [1, 2, 3], map: null } },
      { name: 'Your farm', mine: true, farm: true, where: 'Riften', lapses: now + 9 * DAY, crops: '3 plots sown' },
      { name: 'Proudspire Manor', mine: false, keyed: true, locked: true, by: 'Selene Varo', b: 'proudspire' }],
    activeQuests: {
      board: [
        { n: 5, at: 501, name: 'Hrothmar Coal-Hand', title: 'A Khajiit with a stolen ledger, alive', wanted: true, where: 'Riften', hold: 'rift', text: '', reward: 200, active: true, position: [1, 2, 3], cell: '3c:Skyrim.esm' },
        { n: 2, at: 502, name: 'Honeyside Apothecary', title: '', haul: true, where: 'Whiterun', hold: 'whiterun', text: 'Grain, Whiterun to Riften', reward: 60, active: true, position: [4, 2, 3], cell: '3c:Skyrim.esm' },
        { n: 7, at: 503, name: 'Hulda', title: 'Firewood for the Mare', where: 'Whiterun', hold: 'whiterun', text: '', reward: 30, active: false, waitUntil: now + 4 * HOUR + 20 * MIN, position: [4, 2, 3], cell: '3c:Skyrim.esm' }],
      guild: [
        { source: 'Guild', id: 'ratway', title: 'Clear the Ratway entrance: skeevers', from: 'Balimund', progress: '1 / 2', gold: 15, active: true, canLeave: true, position: [7, 2, 3], cell: '3c:Skyrim.esm' },
        { source: 'Guild', id: 'deathbell', title: 'Ten Deathbell for the Riften apothecary', from: 'Elgrim', progress: '7 / 10', gold: 120, active: true, canLeave: true, position: [8, 2, 3], cell: '3c:Skyrim.esm' }],
      finished: [{ source: 'Board', kind: 'Job', title: 'Firewood for the Mare, 20 logs', from: 'Hulda', paid: 30, at: now - 5 * DAY, keptTo: now + 25 * DAY },
        { source: 'Guild', kind: 'Guild work', title: 'Five bear pelts', from: 'Fralia Gray-Mane', paid: 90, at: now - 7 * DAY, keptTo: now + 23 * DAY }] },
    party: {
      at: now, me: 41, partyMost: 6, together: true, bonus: 15, partyIntent: { id: 'a1', version: 3 },
      online: [{ p: 41, name: 'Corvus Aldaine', me: true }, { p: 44, name: 'Selene Varo' }, { p: 45, name: 'Imani Saadia' }, { p: 52, name: 'Stranger' }, { p: 61, name: 'Stranger', muted: true }],
      near: [{ p: 45, id: 'ff000050', name: 'Imani Saadia', nearest: 3 }, { p: 52, id: 'ff000051', name: 'Stranger', nearest: 6 }],
      friends: [{ p: 45, name: 'Imani Saadia', on: true, party: true }, { p: 44, name: 'Selene Varo', on: true }, { p: 70, name: 'Kesh Ri\'Dar', on: false, seen: now - 1 * DAY }, { p: 71, name: 'Torvald Grey-Mane', on: false, seen: now - 9 * DAY }],
      party: [{ p: 41, name: 'Corvus Aldaine', me: true, leader: true, on: true }, { p: 45, name: 'Imani Saadia', on: true }, { p: 70, name: 'Kesh Ri\'Dar', on: false }],
      offers: [{ id: 'aaaabbbbccccddddaaaabbbbccccdddd', kind: 'trade', name: 'Imani Saadia', expiresAt: now + 31000, durationMs: 45000 }, { id: 'aaaabbbbccccddddaaaabbbbccccddde', kind: 'friend', name: 'Stranger', expiresAt: now + 20000, durationMs: 45000 }],
      hidden: [{ p: 80, name: 'Ulfgar', muted: true }] },
    journal: {
      limits: { journals: 12, pages: 60, chars: 4000 }, journalSave: null, offices: [{ id: 'g1', name: 'Honeyside Apothecary', kind: 'business', now: 3 }],
      journals: [
        { id: 'j1', title: 'Recipes I found', shared: { 44: 'edit', 45: 'read' }, pages: [
          { id: 'p1', title: 'Paralysis', shared: {}, text: '\uE201Paralysis Draught\n\uE100Canis Root\uE110 and \uE100Imp Stool\uE110 make it at Advanced.\n\uE203Selene says Swamp Fungal Pod might stretch it\n\uE203Try at the Riften table\n\uE205Ten for Torvald by the 18th.' },
          { id: 'p2', title: 'Nightshade spots', shared: {}, text: 'Behind the shrine. \uE150', pin: { cell: '3c:Skyrim.esm', pos: [1, 2, 3], name: 'Falkreath', map: { world: '3c:Skyrim.esm', pos: [1, 2, 3], name: 'Skyrim', landmarks: [{ name: 'Riften', pos: [500, 300] }, { name: 'Falkreath', pos: [-900, -100] }] } } },
          { id: 'p3', title: 'To try', shared: {}, text: '' }] },
        { id: 'j2', title: 'Riften, debts', shared: {}, pages: [] }, { id: 'j3', title: 'Notes on Torvald', shared: {}, pages: [] }],
      shared: [
        { from: 'Hrothmar Coal-Hand', owner: 60, id: 'k1', title: 'The Grey-Mane feud', whole: true, access: 'read', others: 0, mayLeave: true, pages: [{ id: 'q1', title: 'What started it', text: 'A sword sold twice.', access: 'read' }] },
        { from: 'Whiterun Court', owner: 61, id: 'k2', title: 'Whiterun petitions', whole: true, access: 'write', others: 14, mayLeave: false, pages: [{ id: 'q2', title: 'A stall', text: 'I ask for stall 3.', access: 'write' }] }] },
    members: { 41: { w: 'Riften', h: 100 }, 45: { w: 'The Bee and Barb', h: 62 } },
    events: {
      profile: 41, staff: false, hosts: [{key: 'book:b1', name: 'Honeyside Apothecary'}], error: '', rows: [
        { id: 'e1', revision: 1, title: 'Whiterun market festival', host: 'Whiterun Court', place: 'Plains District', details: 'Free stalls for the night. Music, a cheese roll, a fist-fighting ring.', when: now + 2 * DAY, until: now + 2 * DAY + 3 * HOUR,
          state: 'open', gold: 200, places: 40, item: { name: 'Festival Ribbon', count: 1 }, staff: false, mine: false, joined: true, count: 14, spot: { cell: '3c:Skyrim.esm', pos: [1, 2, 3], map: null } },
        { id: 'e2', revision: 1, title: 'The Pale hunt', host: 'Companions', place: 'Dawnstar gate', details: 'Bears.', when: now + 3 * DAY, until: now + 3 * DAY + 2 * HOUR, state: 'open', gold: 0, places: 80, item: null, joined: false, count: 6, spot: null },
        { id: 'e3', revision: 1, title: 'Potion tasting', host: 'Honeyside Apothecary', place: 'Honeyside', details: 'Bring a bottle.', when: now + 4 * DAY, until: now + 4 * DAY + 2 * HOUR, state: 'pending', gold: 10, places: 12, item: null, mine: true, joined: false, count: 0, spot: null },
        { id: 'e4', revision: 4, title: 'Riften fishing contest', host: 'Staff', place: 'Riften docks', details: 'Most fish by nine.', when: now - 12 * DAY, until: now - 12 * DAY + 2 * HOUR, state: 'done', gold: 50, places: 80, item: null, joined: true, came: true, finished: 3, count: 9, spot: null }] }
  };
};

/* The same person as the Archmage and a master who may teach (#10543, #10546): what the character's page is told, and the groups under Office. */
module.exports.college = function (now) {
  const c = module.exports(now), schools = ['alteration', 'conjuration', 'destruction', 'illusion', 'restoration'];
  const halls = ['the Hall of the Elements', 'the Hall of Attainment', 'the Hall of Countenance', 'the Arcanaeum'];
  Object.assign(c.college, { cheaper: { restoration: 30, alteration: 10 }, lessons: { minutes: 15, extra: 1, teach: schools, rows: [
    { hall: halls[1], school: 'restoration', teacher: 'Hrothmar Coal-Hand', mine: false, people: 12, ready: now + 10 * 60000 },
    { hall: halls[3], school: 'destruction', teacher: '', mine: true, people: 2, ready: 0 }] } });
  c.party.near = [{ id: 'ff000002', p: 45, name: 'Ingrid of the Bee and Barb', teach: ['Fast Healing', 'Oakflesh'] }];
  const people = ['Hrothmar Coal-Hand', 'Ingrid of the Bee and Barb', 'Selene'].map((name, i) => ({ pid: 60 + i, name: name, on: i !== 1, school: schools[i] || '' }));
  return { panel: c, groups: { profile: 41, error: '', can: {}, at: now, rows: [{
    key: 'college:winterhold', kind: 'college', name: 'The College', town: 'Winterhold', error: '', role: 'Archmage', names: true, member: false,
    look: { letter: 'C', sigil: 'book', colours: ['#7aa7d9', '#1f3a5c', '#0c1622'] }, archmage: c.identity.name, people: people,
    schools: schools.map((s, i) => ({ school: s, pid: i < 3 ? people[i].pid : 0, name: i < 3 ? people[i].name : '' })),
    halls: halls.map((name, i) => ({ name: name, held: i < 3, ours: i < 2 })),
    lessons: [{ hall: halls[1], school: 'restoration', teacher: 'Hrothmar Coal-Hand', mine: false, people: 12, ready: 0 }],
    near: [{ pid: 44, name: 'Dagny' }] }] } };
};

/* The same person before they are in the world: the hall, nothing picked, five points to place. */
module.exports.creating = function (now) {
  const c = module.exports(now);
  c.treeBranches.forEach(b => b.groups.forEach(g => g.skills.forEach(s => {
    s.points = 0; s.perk.held = false; s.open = !s.needs; s.why = s.needs ? 'not yet' : '';
  })));
  c.unlocks.forEach(u => { u.owned = !!u.given; });
  const tool = (name, n) => ({ name: name, count: 1, uses: n || 200 }), has = (count, name) => ({ name: name, count: count });
  return Object.assign(c, {
    creating: true, 'class': null, profession: null, half: null, schools: [], points: 5, tree: {}, spells: {}, ranks: {}, picks: null,
    towns: [{ key: 'riften', name: 'Riften', hold: 'The Rift' }, { key: 'whiterun', name: 'Whiterun', hold: 'Whiterun' }],
    hallDoors: { walking: false, town: '', choice: 0 },
    starter: { gold: 100, basics: [has(100, 'Gold'), has(1, 'Clothes'), has(1, 'Boots'), has(3, 'Bread'), has(2, 'Water')],
      classes: { hunter: [tool('Skinning Knife'), has(1, 'Long Bow'), has(12, 'Iron Arrow')], fisher: [tool('Fishing Rod', 100)], gatherer: [tool('Sickle')], miner: [tool('Pickaxe')], farmer: [tool('Hoe'), has(4, 'Wheat Seed')] },
      professions: { mage: [has(1, 'Novice Robes')], bulwark: [has(1, 'Iron Shield')], berserker: [has(1, 'Iron Greatsword')], hearthcook: [tool('Cooking Knife'), has(1, 'Salt Pile')] } }
  });
};
