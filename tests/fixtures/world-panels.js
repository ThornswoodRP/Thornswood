'use strict';
/*
  Every panel opened in the world, with something on it, for a page to open:
  { name: [root id, the lines the page runs, the box to look at when it is not the root's own panel] }.
  The people and places are the approved drawings' own. Used by
  game/tests/test-10372-panels-in-the-game-browser.js.
*/
const DAY = 86400000;
module.exports = function (now) {
  const ago = (d) => now - d * DAY;
  const wall = [
    { n: 1, office: true, title: 'By order of the Jarl', text: 'No blades drawn inside the walls after dark. Guards may hold any person found doing so until morning.', name: 'Whiterun Court', at: ago(5) },
    { n: 2, office: true, title: 'Tithe for the walls', text: 'Every household gives a sack of grain to the Steward before Morndas.', name: 'Whiterun Court', at: ago(5), expiresAt: now + 4.3 * DAY },
    { n: 3, title: 'Room to let', text: 'A bed above the Drunken Huntsman, by the week.', name: 'Elrindir', at: ago(20) },
    { n: 4, title: 'Market day', text: 'Stalls in the Plains District are free this Sundas from noon.', name: 'Brynja Ice-Veil', at: ago(9) },
    { n: 5, job: true, title: 'Wolf pelts for the tannery', text: 'Six good pelts, no holes. Bring them to the rack by the stables.', reward: 45, name: 'Imani Saadia', at: ago(8), taken: 'Selene Varo', held: true },
    { n: 6, job: true, wanted: true, title: 'Khajiit, grey fur, a torn left ear', text: 'Seen near the Drunken Huntsman with a stolen ledger.', reward: 200, alive: true, name: 'Whiterun Guard', at: ago(4), taken: 'Vex Morrow' },
    { n: 7, job: true, title: 'Firewood for the Mare', text: 'Twenty logs, split. Hulda pays on the counter.', reward: 30, name: 'Corvus Aldaine', at: ago(6), mine: true, taken: 'Kesh Ri\'Dar' },
    { n: 8, job: true, haul: true, dest: 'Riften', goods: 'Forty sacks of grain, collected at the Whiterun stables.', pay: 60, name: 'Honeyside Apothecary', at: ago(3) },
    { n: 9, title: 'Lost: a grey mare', text: 'Answers to Ash. Last seen on the road to Riverwood. A reward to whoever brings her back.', name: 'Selene Varo', at: ago(2) },
    { n: 10, job: true, title: 'Escort to Falkreath', text: 'Two travellers and a cart, leaving at dawn. Bring a bow.', reward: 80, name: 'Torvald Grey-Mane', at: ago(2) },
    { n: 11, job: true, wanted: true, title: 'Nord, red beard, scar over the right eye', text: 'Stole a horse on the Rorikstead road.', reward: 120, name: 'Whiterun Guard', at: ago(1) },
    { n: 12, title: 'Smithing lessons', text: 'Ask for Hrothmar at the Skyforge. Iron work first, steel once you can hold a hammer.', name: 'Hrothmar Coal-Hand', at: ago(1) }];
  const board = { here: true, hold: 'whiterun', where: 'Whiterun', x: 1, y: 2, z: 3, wall, guard: true, bountyGuard: true, older: 0,
    fees: { notice: 5, job: 5, letter: 5, parcel: 5, haul: 10 }, haulCut: 10, dests: [{ hold: 'riften', where: 'Riften' }, { hold: 'solitude', where: 'Solitude' }],
    jobs: [{ hold: 'whiterun', n: 5, title: 'Wolf pelts for the tannery', text: 'Six good pelts, no holes.', reward: 45, name: 'Imani Saadia' }],
    posted: [{ n: 7, title: 'Firewood for the Mare', taken: 'Kesh Ri\'Dar', reward: 30 }],
    letterTo: [{ pid: 12, name: 'Brynja Ice-Veil' }, { pid: 13, name: 'Kesh Ri\'Dar' }], pack: [{ mark: 'aa', what: 'Steel Dagger', count: 1 }],
    pricePapers: [{ name: 'Honeyside Apothecary', at: ago(7), prices: [{ name: 'Cure Disease', buy: 40, sell: 55 }, { name: 'Paralysis Draught', buy: 90, sell: 120 }, { name: 'Restore Health', buy: 25, sell: 40 }] }] };
  const wares = [['Healing Draught', 40, 6], ['Blue Mountain Flower', 3, 24], ['Honey Mead', 12, 10], ['Leather Strips', 4, 30], ['Iron Dagger', 25, 2], ['Beeswax Candle', 2, 40], ['Sweet Roll', 6, 8]];
  const lines = wares.map(([what, gold, count], i) => ({ n: i + 1, what, words: gold + ' gold', count, price: { gold } }));
  const stall = { open: true, id: 'whiterun-6b0b6', place: 'Whiterun, Plains District', keeper: 'Corvus Aldaine', lines, max: 24, packGold: 212, until: now + 11 * DAY };
  const mine = Object.assign({}, stall, { mine: true, rent: 20, tax: 5, due: now + 3 * DAY, last: ago(1), givenBy: 'Brynja Ice-Veil',
    pack: [{ base: '13982', mark: 'aa', count: 2, what: 'Iron Sword' }], found: [{ base: '5ada5', name: 'Leather' }],
    activity: [{ name: 'Selene Varo', at: ago(0.1) }, { name: 'Torvald Grey-Mane', text: '2 Honey Mead for 24 gold', sale: true, at: ago(0.2) }] });
  const trade = { open: true, offerVersion: 'a'.repeat(48), them: 'Torvald Grey-Mane', theirNumber: 214, heldGold: 212, mostLines: 20, idleFor: 0,
    pack: [{ n: 'Iron Ingot', c: 14 }, { n: 'Leather', c: 9 }, { n: 'Snowberries', c: 22 }, { n: 'Steel Sword', c: 1 }, { n: 'Fur Boots', c: 1 }, { n: 'Venison', c: 5 }, { n: 'Linen Wrap', c: 3 }],
    mine: [{ n: 'Iron Ingot', c: 6 }, { n: 'Leather', c: 2 }], myGold: 40, iAgreed: false, theirs: [{ n: 'Steel Greatsword', c: 1 }, { n: 'Salt Pile', c: 5 }], theirGold: 0, theyAgreed: true };
  const offer = (name, buy, sell, stock, carried, from) => ({ name, buy, sell, stock, carried, maxSell: carried, from });
  const trader = { open: true, sessionId: 's', trader: 'Belethor', place: 'Whiterun', hold: 'whiterun', at: now, purse: 640, gold: 212, canTrade: true, tax: 5,
    offers: [offer('Iron Ingot', 6, 9, 12, 14, 'hold'), offer('Leather', 8, 12, 20, 9, 'hold'), offer('Torch', 1, 3, 30, 0, 'staff'), offer('Salt Pile', 2, 4, 44, 0), offer('Firewood', 1, 2, 60, 0), offer('Linen Wrap', 2, 4, 15, 3), offer('Steel Sword', 40, 62, 1, 1), offer('Snowberries', 1, 3, 9, 22)],
    supply: [{ name: 'Wolf Pelt', count: 6, pay: 60, unit: 10, carried: 2, ready: true }, { name: 'Iron Ore', count: 20, pay: 80, unit: 4, carried: 0, waitUntil: now + 7200000 }], kept: ['Old Letter'], quests: [] };
  const work = Object.assign({}, trader, { sessionId: 'w', rumour: 'They say nobody has come back from Bleak Falls this week.', quests: [
    { id: 'a', kind: 'kill', title: 'Wolves on the road', place: 'Whiterun', foe: 'Wolf', count: 5, gold: 60, canTake: true, hours: 20, text: 'Five wolves have been taking lambs west of the farm.' },
    { id: 'b', kind: 'commission', title: 'Leather for the saddler', goods: [{ name: 'Leather', count: 8 }], gold: 90, canTake: true, hours: 20, quoteToken: 'b'.repeat(64) },
    { id: 'c', kind: 'retrieval', title: 'A lost ledger', gold: 40, state: 'cooldown', waitUntil: now + 5400000 }] });
  const stop = (key, name, hold, driver, fare) => ({ key, name, hold, driver, fare });
  const ride = { open: true, driver: 'Bjorlam', what: 'Carriage', from: 'Whiterun', hold: 'Whiterun', gold: 212, last: 'riften', leavesMs: 170000, stops: [
    stop('riften', 'Riften', 'The Rift', 'Sigaar', 40), stop('rorikstead', 'Rorikstead', 'Whiterun', '', 15), stop('riverwood', 'Riverwood', 'Whiterun', '', 10), stop('ivarstead', 'Ivarstead', 'The Rift', '', 30),
    stop('solitude', 'Solitude', 'Haafingar', 'Thaer', 50), stop('windhelm', 'Windhelm', 'Eastmarch', 'Alfarinn', 50), stop('markarth', 'Markarth', 'The Reach', 'Kibell', 55), stop('falkreath', 'Falkreath', 'Falkreath', '', 35)] };
  const ship = { open: true, mode: 'dock', kind: 'ship', port: { key: 'solitude', name: 'Solitude docks' }, charter: { may: true, why: '' },
    pack: [{ base: '5ace4', mark: 'aa', name: 'Iron Ingot', count: 14 }], people: [{ actor: 'x1', name: 'Brynja Ice-Veil' }],
    holds: [{ id: 'Red Wave', used: 3, max: 24, canLoad: true, sail: [{ to: 'windhelm', name: 'Windhelm', minutes: 12, crew: 2 }], lines: [
      { line: 1, count: 40, item: 'Iron Ore', forName: 'Hrothmar Coal-Hand', byName: 'Torvald Grey-Mane', expiresMs: 2 * DAY, canCollect: true },
      { line: 2, count: 12, item: 'Honey Mead', forName: 'you', byName: 'Selene Varo', expiresMs: DAY, canReturn: true }, { line: 3, count: 6, item: 'Bear Pelt', forName: 'the Trading Company', byName: 'Corvus Aldaine', expiresMs: 3 * DAY, canTake: true }] }],
    outbound: [{ id: 'Icerunner', to: 'Dawnstar', dueMs: 400000, voyageMs: 720000 }], incoming: [{ id: 'Dainty Sload', from: 'Raven Rock', dueMs: 600000 }] };
  const cart = { open: true, mode: 'stop', kind: 'cart', stop: { name: 'Whiterun stables' }, pack: ship.pack, people: ship.people, incoming: [{ id: 'Cart 2', from: 'Riften', driver: 'Kesh Ri\'Dar', dueMs: 300000 }],
    carts: [{ id: 'Cart 1', used: 1, max: 12, canLoad: true, others: 2, lines: [ship.holds[0].lines[1]], drive: [{ to: 'riften', name: 'Riften', minutes: 9 }] }] };
  const piece = (name, kind, cond, kit, can, worn, where) => ({ name, kind, cond, to: 100, kit, can, worn, where });
  const repair = { open: true, benches: ['the grindstone'], kits: [{ kind: 'weapon', name: 'Whetstone', count: 3, made: true }, { kind: 'armour', name: 'Repair Kit', count: 1, made: true }],
    rows: [piece('Steel Sword', 'weapon', 62, 'Whetstone', true, true), piece('Iron Dagger', 'weapon', 0, 'Whetstone', true), piece('Banded Iron Armor', 'armour', 38, 'Repair Kit', false, true, 'At a workbench'), piece('Fur Boots', 'armour', 81, 'Repair Kit', false, true, 'At a workbench'), piece('Fine Clothes', 'clothing', 90, 'Needle and Thread', false, false)],
    chests: [{ place: 'Breezehome', lose: 1, nextMs: 30000000, rows: [{ name: 'Iron Helmet', cond: 74, count: 1 }] }] };
  const food = (name, count, leftMs) => ({ base: '1', left: Math.round(leftMs / DAY), leftMs, name, count, keeps: 7 });
  const preserve = { open: true, may: true, salt: 6, wood: 2, fire: true, perWood: 5, rows: [food('Venison', 5, 1.2 * DAY), food('Salmon', 3, 4 * DAY), food('Raw Beef', 2, 6 * DAY)], spoiled: [{ name: 'Rabbit Haunch', count: 1 }],
    smoking: [{ name: 'Horker Loaf', count: 2, left: 300000, total: 600000 }], kept: [{ name: 'Venison', how: 'salted', count: 5 }] };
  const treat = { open: true, target: 'me', health: { now: 72, rate: 0.1 }, wounds: [{ kind: 'Deep cut', where: 'Left arm', state: 'Bleeding', urgency: 3, bleeds: true, fever: 40 }, { kind: 'Broken bone', where: 'Right leg', state: 'Splinted, heals in', left: 5400000, shape: 'hms', urgency: 2, fever: 10 }, { kind: 'Bruise', where: 'Ribs', state: 'Healing', urgency: 1 }],
    illnesses: [{ name: 'Ataxia', stage: 'Early', kind: 'ill', clears: 'In ', clearsLeft: 7200000 }],
    rows: [{ id: 'cloth', name: 'Torn cloth', can: true, count: -1 }, { id: 'bandage', name: 'Linen Wrap', can: true, count: 3 }, { id: 'splint', name: 'Splint', can: false, why: 'Set the bone first', count: 0 }, { id: 'remedy', name: 'Cure Disease', can: true, count: 1 }] };
  const maneuvers = [{ key: 'cover', name: 'Cover', stamina: 20, seconds: 8, choices: [{ profile: 4, name: 'Selene Varo', metres: 2 }] },
    { key: 'rally', name: 'Rally', stamina: 40, seconds: 12, half: 'Half' }, { key: 'shield', name: 'Shield Wall', stamina: 60, seconds: 20, waitMs: 42000 }];
  const emotes = ['Applaud', 'Bow', 'Cry', 'Dance', 'Drink', 'Eat', 'Kneel', 'Laugh', 'Lute', 'Pray', 'Salute', 'Sit', 'Sleep', 'Wave', 'Warm hands'];
  const thing = (key, carried, name, cat) => ({ key, base: key, carried, name, cat, kind: 'Placed', road: true });
  const table = { id: 'p1', name: 'Oak table', cat: 'Tables', pos: [1, 2, 3], angle: 0, move: true, empty: true };
  const furniture = { open: true, generation: 'g1', n: 'Breezehome', owner: true, holder: 'Brynja Ice-Veil', here: 3, cap: 40, undo: 1,
    rows: [thing('a', 2, 'Oak table', 'Tables'), thing('b', 4, 'Oak chair', 'Seats'), thing('c', 1, 'Bear pelt', 'Rugs'), thing('d', 1, 'Iron candlestick', 'Lights')],
    pieces: [table], placed: [table], removed: [], grants: {}, nearby: [], layouts: [{ id: 'l1', name: 'Winter', at: now, count: 12 }], origin: [0, 0, 0] };
  const map = { title: 'A lost ledger', pos: [100, 200, 0], cell: 'tamriel', map: { world: 'tamriel', name: 'Whiterun', pos: [100, 200], entrance: 'Bleak Falls Barrow', landmarks: [{ name: 'Riverwood', pos: [900, -400] }, { name: 'Whiterun', pos: [-1200, 900] }] } };
  const set = (page, d) => 'window.' + page + '.setData(' + JSON.stringify(d) + ');';
  const press = (words) => "[].slice.call(document.querySelectorAll('button')).filter(function(b){return b.offsetWidth&&b.textContent.trim().indexOf(" + JSON.stringify(words) + ")===0})[0].click();";
  const openBoard = set('thornswoodBoard', { me: 7, board }) + 'window.thornswoodBoard.open();';
  return {
    board: ['ts-board', openBoard],
    'board-note': ['ts-board', openBoard + press('Pin a Note')],
    'board-jobs': ['ts-board', openBoard + press('My Jobs')],
    'board-parcel': ['ts-board', openBoard + press('Send a Parcel')],
    'board-read': ['ts-board', openBoard + "document.querySelector('#ts-board [data-read=w11]').click();"],
    stall: ['ts-stall', set('thornswoodStall', stall)],
    'stall-mine': ['ts-stall', set('thornswoodStall', mine)],
    trade: ['ts-trade', set('thornswoodTrade', trade)],
    trader: ['ts-merchant', set('thornswoodMerchant', trader) + press('Trade')],
    'trader-work': ['ts-merchant', set('thornswoodMerchant', work)],
    ride: ['ts-ride', set('thornswoodRide', ride) + 'window.thornswoodRide.open();'],
    ship: ['ts-ship', set('thornswoodShip', ship)],
    cart: ['ts-ship', set('thornswoodShip', cart)],
    repair: ['ts-repair', set('thornswoodRepair', repair)],
    preserve: ['ts-preserve', set('thornswoodPreserve', preserve)],
    treat: ['ts-treat', set('thornswoodTreat', treat)],
    down: ['ts-treat', set('thornswoodTreat', Object.assign({}, treat, { down: { left: 240000 } }))],
    // The small panels in the world. The names in them are the server's.
    carcass: ['ts-carcass', set('thornswoodCarcass', { open: true, name: 'Sabre Cat', note: 'You field dress the Sabre Cat.', steps: [
      { step: 'dress', label: 'Field dress', parts: [], done: true, can: false }, { step: 'skin', label: 'Skin', parts: ['Sabre Cat Pelt'], can: false, busy: true, ms: 2000, of: 4000 },
      { step: 'harvest', label: 'Harvest', parts: ['Sabre Cat Tooth', 'Eye of Sabre Cat'], can: true }, { step: 'butcher', label: 'Butcher', parts: [], empty: true, can: false }] })],
    'dungeon door': ['ts-dungeon', set('thornswoodDungeon', { open: true, name: 'Bleak Falls Barrow', of: 5, tier: 2, tierWord: 'Tier 2', status: 'Open now', runsLeft: 2,
      offered: [{ tier: 1 }, { tier: 2 }, { tier: 3, locked: true, reason: 'Clear tier 2 first' }], enemyKinds: 'Draugr and frostbite spiders', partyCount: 3, readyCount: 2, canReady: true })],
    pet: ['ts-pet', set('thornswoodPet', { open: true, title: 'A stray dog', lines: ['A stray dog has made its den here. It watches you, wary but not hostile.'],
      meets: [{ ok: true, text: 'You found it in tier 4 of Bleak Falls Barrow.' }, { ok: false, text: 'You carry 1 of the 3 pieces it wants.' }], note: '',
      buttons: [{ do: 'close', label: 'Leave' }, { do: 'tame', label: 'Tame', go: true, off: true }] })],
    fishing: ['ts-fishing', set('thornswoodFishing', { open: true, stage: 'result', token: 'a', caught: true, text: 'Salmon \u00b7 9 lb \u00b7 +15 XP' })],
    'still here': ['ts-afk', 'window.thornswoodAfk.ask(60);', '#ts-afk .box'],
    // What lies over a panel: its questions, and the sheets it opens.
    'board-note sheet': ['ts-board', openBoard + press('Pin a Note'), '#ts-board .ring'],
    'trade, past ones': ['ts-trade', set('thornswoodTrade', trade) + press('Past Trades'), '#ts-trade .ring'],
    maneuvers: ['ts-maneuvers', 'window.thornswoodManeuvers.setRows(' + JSON.stringify(maneuvers) + ",'9');window.thornswoodManeuvers.setStamina(50);window.thornswoodManeuvers.open();document.querySelector('#ts-maneuvers .row').click();"],
    'emote wheel': ['thornswood-wheel', 'window.thornswoodSetWheel(' + JSON.stringify(emotes.map((name) => ({ name }))) + ',' + JSON.stringify(emotes) + ",'g','n','');", '#thornswood-wheel .side'],
    furniture: ['ts-furniture', set('thornswoodFurniture', furniture) + 'window.thornswoodFurniture.open();', '#ts-furniture .wood.side'],
    'furniture, saved layouts': ['ts-furniture', set('thornswoodFurniture', furniture) + "window.thornswoodFurniture.open();document.querySelector('#ts-furniture [data-act=layouts]').click();", '#ts-furniture .ask .wood'],
    'map to a quest': ['ts-destination', 'window.thornswoodMenu.showDestinationMap(' + JSON.stringify(map) + ');']
  };
};
