/*
  What staff-people.ts sends each page under Staff, People and World, Notice
  boards and Themes and loot, made up: test-staff-people-browser.js draws the pages from it. A
  function, so it runs inside the browser too.
*/
module.exports = function (now) {
  var DAY = 86400000, H = 3600000, MIN = 60000;
  var people = [{pid: 1876, name: 'Corvus Aldaine'}, {pid: 2077, name: 'Imani Saadia'}, {pid: 1993, name: 'Selene Varo'}, {pid: 2155, name: 'Ulfgar the Lean'}];
  function halves(list) { return list.map(function (k) { return {key: k, name: k.charAt(0).toUpperCase() + k.slice(1)}; }); }
  var stalls = [{id: 'riften:4', hold: 'riften', place: 'Stall 4, Riften market', profile: 1876, name: 'Corvus Aldaine', givenBy: 'Selene Varo', rent: 15, due: now + 3 * DAY, at: {cell: 'c', pos: [0, 0, 0]}},
    {id: 'whiterun:1', hold: 'whiterun', place: 'Stall 1, Plains District', profile: 2077, name: 'Imani Saadia', givenBy: '', rent: 0, due: 0, at: {cell: 'c', pos: [0, 0, 0]}}];
  var property = [
    {id: 'a:S', name: 'Breezehome', hold: 'whiterun', where: 'Whiterun', by: 'Imani Saadia', pid: 2077, at: now - 20 * DAY, seen: now - 9 * DAY, lapses: now + 5 * DAY, locked: true, granted: ''},
    {id: 'b:S', name: 'Honeyside', hold: 'riften', where: 'Riften', by: 'Corvus Aldaine', pid: 1876, at: now - 23 * DAY, seen: now - 13 * DAY, lapses: now + DAY, locked: false, granted: ''},
    {id: 'c:S', name: 'Proudspire Manor', hold: 'solitude', where: 'Solitude', by: 'Selene Varo', pid: 1993, at: now - 15 * DAY, seen: now - 15 * DAY, lapses: 0, locked: true, granted: 'the Jarl of Haafingar'}];
  return {
    online: function (pick) { return {server: 'Main', more: {
      2155: {where: 'Falkreath, Dead Man\u2019s Drink', ping: 32, reports: 0, warns: 0}, 1876: {where: 'Riften, The Ratway', ping: 61, reports: 1, warns: 2},
      1993: {where: 'Solitude, Blue Palace', ping: 48, reports: 0, warns: 0}, 2077: {where: 'Whiterun, Plains District', ping: 55, reports: 0, warns: 0}},
      look: pick.look === 'pack' ? {pid: pick.pid, what: 'pack', items: [{name: 'Hunting Bow', count: 1, worn: true}, {name: 'Iron Arrow', count: 24, worn: false}]}
        : pick.look === 'inspect' ? {pid: pick.pid, what: 'inspect', health: 82, magicka: 100, stamina: 64, food: 64, drink: 41, rest: 77, temp: null, cls: 'Gatherer', clsRank: 'advanced', prof: 'Alchemist', halves: [{name: 'Blightbrewer', rank: 'advanced'}], god: false} : null}; },
    down: function () { return {seconds: 600, least: 1, most: 30, leastSeconds: 1, mostSeconds: 1800, people: [
      {pid: 1876, name: 'Corvus Aldaine', where: 'Riften, The Ratway', by: 'the world', held: false, until: now + 4 * MIN, self: false},
      {pid: 2077, name: 'Imani Saadia', where: 'Whiterun, Plains District', by: 'Corvus Aldaine', held: true, heldBy: 'Ulfgar the Lean', left: 3 * MIN, self: false}]}; },
    claims: function (pick) {
      var kind = pick.kind || 'property', out = {kind: kind, people: people, rows: property};
      if (kind === 'property' && pick.id) out.more = {id: pick.id, keys: ['Corvus Aldaine', 'Selene Varo'], furniture: {here: 12, cap: 40}, plots: 2, chests: pick.look ? [{name: 'Chest', items: [{name: 'Deathbell', count: 41}]}] : undefined, looked: !!pick.look};
      if (kind === 'stalls') out.rows = stalls;
      if (kind === 'storage') { out.rows = [{id: 's1', name: 'Barrel', where: 'Whiterun, The Drunken Huntsman', hold: 'whiterun', by: 'Imani Saadia', pid: 2077, items: 23, seen: now - H, at: now - DAY}]; if (pick.look) out.more = {id: 's1', looked: true, items: [{name: 'Bread', count: 23}]}; }
      if (kind === 'farms') out.rows = [{pid: 2077, name: 'Imani Saadia', label: 'Pelagia Farm', cell: 'c', pos: [0, 0], seen: now, lapses: now + 12 * DAY, plots: 2, hold: 'whiterun',
        sown: [{id: 11, crop: 'Cabbage', at: now - 3 * H, left: 130, by: 'Imani Saadia'}, {id: 12, crop: 'Leek', at: now - 9 * H, left: 0, by: 'Corvus Aldaine'}]}];
      // What Falkreath took as it fell (#10494).
      if (kind === 'lost') { out.rows = [{id: '4', name: 'Lod\u2019s House, Falkreath', kind: 'property', by: 'Selene Varo', pid: 1993, from: 'Falkreath', hold: 'falkreath', at: now - DAY, things: 258, given: null, returned: null},
        {id: '3', name: 'a farm, Pale farm', kind: 'farm', by: 'Imani Saadia', pid: 2077, from: 'Falkreath', hold: '', at: now - DAY, things: 0, given: null, returned: null},
        {id: '2', name: 'What they carried', kind: 'pack', by: 'Kesh', pid: 1931, from: '', died: true, hold: '', at: now - 2 * DAY, things: 12, given: null, returned: null}];
        if (pick.id) out.more = {id: pick.id, chests: pick.id === '4' ? [{name: 'Chest', items: [{name: 'Gold', count: 257}, {name: 'Oathkeeper', count: 1}]}] : []}; }
      return out;
    },
    rents: function () { return {stalls: stalls, rows: [
      {id: 'a:S', name: 'Breezehome', hold: 'whiterun', where: 'Whiterun', by: 'Imani Saadia', pid: 2077, rent: 50, due: now + 2 * DAY + 5 * H, owing: [{pid: 2077, name: 'Imani Saadia', owed: 50, holds: true}]},
      {id: 'b:S', name: 'Honeyside', hold: 'riften', where: 'Riften', by: 'Corvus Aldaine', pid: 1876, rent: 0, due: 0, owing: []},
      {id: 'd:S', name: 'Vlindrel Hall', hold: 'markarth', where: 'Markarth', by: '', pid: 0, rent: 0, due: 0, owing: [{pid: 1993, name: 'Selene Varo', owed: 1060, holds: false}]}]}; },
    progression: function (pick) { return {people: people, may: true, person: pick.pid ? {pid: pick.pid, name: 'Corvus Aldaine', self: false, cls: 'gatherer', prof: 'alchemist', half: 'blightbrewer', schools: [],
      lanes: [{key: 'gatherer', name: 'Gatherer', kind: 'class', rank: 'advanced', work: 142, need: 250}, {key: 'blightbrewer', name: 'Blightbrewer', kind: 'profession', rank: 'advanced', work: 61, need: 250},
        {key: 'hearthcook', name: 'Hearthcook', kind: 'secondary', rank: 'novice', work: 0, need: 0}],
      perks: [{name: 'Master Chemist', has: false, skill: ''}, {name: 'Second Wind', has: true, skill: 'vigor', from: 'Vigor'}, {name: 'Cheat Death', has: false, skill: 'vitality', from: 'Vitality'}],
      tree: [{key: 'vitality', name: 'Vitality', group: 'Health', points: 2}, {key: 'vigor', name: 'Vigor', group: 'Stamina', points: 5}],
      cap: 5, points: 1, mage: false, spellPoints: 0, semester: 0, changed: {class: 1, profession: 0}, ranks: ['novice', 'advanced', 'expert', 'master'],
      classes: halves(['hunter', 'gatherer', 'miner']), professions: [{key: 'alchemist', name: 'Alchemist', halves: halves(['blightbrewer', 'physicker'])}, {key: 'mage', name: 'Mage', halves: halves(['destruction', 'restoration'])}],
      secondaries: halves(['platewright', 'edgewright']),
      check: pick.recipe ? {want: pick.recipe, more: false, rows: [{name: 'Paralysis Draught', half: 'Blightbrewer', rank: 'expert', may: false, why: 'It takes an Expert Blightbrewer.', stale: false, asks: false}]} : null} : null}; },
    give: function (pick) { return {people: people, council: true, waits: {limit: 1000, error: '', asks: [{id: 4, at: now - 20 * MIN, by: 'Selene Varo', pid: 2077, name: 'Imani Saadia', item: 'Silver Ingot', count: 40, why: 'the smelter ate them', here: true}]},
      find: pick.find || '', items: pick.find ? [{name: 'Iron Ingot', desc: '5ace4:Skyrim.esm'}, {name: 'Iron Sword', desc: '12eb7:Skyrim.esm'}] : [], pid: 0, error: '',
      history: [{at: now - 5 * H, by: 'Ulfgar the Lean', who: 'Imani Saadia', pid: 2077, name: 'Iron Ingot', count: 12, why: 'fell through the forge floor in Whiterun'}]}; },
    contracts: function () { return {rows: [{n: 7, from: 'Corvus Aldaine', to: 'Imani Saadia', fromPid: 1876, toPid: 2077, terms: 'Ten Paralysis Draughts delivered to Understone Keep by the 18th.\n600 gold paid on delivery.', at: now - H},
      {n: 5, from: 'Selene Varo', to: 'Imani Saadia', fromPid: 1993, toPid: 2077, terms: 'Two Snowberries a day for a week.', at: now - 9 * DAY, signedAt: now - 8 * DAY, mark: 'kept', otherMark: 'kept'}]}; },
    reports: function (pick, detail) { return {detail: detail, rows: [
      {id: 'iabc1', revision: 2, at: now - H, kind: 'report', name: 'Selene Varo', profile: 1993, title: 'Stole from my stall while I was AFK', target: 'Corvus Aldaine', targetProfile: 1876, cell: 'Riften market', pos: [], targetPlace: null, claimedBy: '', owned: false, state: 'new'},
      {id: 'iabc2', revision: 1, at: now - 2 * H, kind: 'help', name: 'Imani Saadia', profile: 2077, title: 'Stuck under the Whiterun stables', target: '', targetProfile: 0, cell: 'Whiterun', pos: [], targetPlace: null, claimedBy: 'Ulfgar the Lean', owned: true, state: 'taken'}]}; },
    record: function (pick) { return {days: 7, found: 2, bad: 0, error: '', dids: ['warn', 'kick'], staff: ['Ulfgar the Lean'], rows: [
      {at: now - H, by: 'Ulfgar the Lean', byPid: 2155, did: 'warn', who: 'Corvus Aldaine', pid: 1876, why: 'stall theft while AFK', minutes: 0},
      {at: now - 2 * DAY, by: 'Ulfgar the Lean', byPid: 2155, did: 'silence', who: 'Selene Varo', pid: 1993, why: 'shouting', minutes: 30}],
      person: pick.pid ? {pid: pick.pid, name: 'Corvus Aldaine', on: false, data: {fish: 17, ore: 8, crops: 1200, carcasses: 4, potions: 31, sold: 12, saleGold: 340, deaths: 2, lastDeath: 'riften', holds: {riften: 9 * H, whiterun: 40 * MIN}}} : undefined}; },
    trades: function () { return {flag: 1000, more: false, rows: [
      {at: now - MIN, server: 'main', kind: 'trade', from: {pid: 1876, name: 'Corvus Aldaine'}, to: {pid: 2077, name: 'Imani Saadia'}, gold: 0, things: [{n: 'Paralysis Draught', c: 2}], backGold: 240, backThings: [], source: '', where: 'Riften market', flagged: false},
      {at: now - H, server: 'main', kind: 'take', from: null, to: {pid: 1876, name: 'Corvus Aldaine'}, gold: 1200, things: [], source: 'Honeyside chest', where: 'Honeyside', flagged: true}]}; },
    boards: function (pick) { return {stand: 'Whiterun, Wind District', hold: pick.hold || '', rows: [
      {hold: 'whiterun', where: 'Whiterun', near: 'Plains District', moved: now - 7 * DAY, posts: 2}, {hold: 'riften', where: 'Riften', near: 'Riften', moved: 0, posts: 0}],
      wall: pick.hold === 'whiterun' ? [{n: 2, at: now - H, name: 'Imani Saadia', pid: 2077, kind: 'Job', title: 'Firewood wanted', text: 'Twenty logs to Belethor.', taken: ''},
        {n: 1, at: now - DAY, name: 'The Court of Whiterun', pid: 0, kind: 'Notice', title: 'The gate shuts at dusk', text: 'By order.', taken: ''}] : []}; },
    loot: function (pick) {
      function pile(a, b, c, d) { return {gold: [a, b], items: [c, d]}; }
      function tier(urn, chest, end, tome, rare, gear, changed) { return {urn: urn, chest: chest, end: end, tome: tome, rare: rare, gear: gear, tomes: tome > 0, changed: !!changed}; }
      if (pick.view !== 'themes') return {tiers: {
        1: tier(pile(1, 2, 1, 2), pile(2, 5, 1, 3), pile(5, 10, 1, 2), 0, 0.05, 'low'), 2: tier(pile(2, 3, 1, 2), pile(3, 6, 2, 3), pile(10, 20, 1, 2), 0, 0.09, 'low'),
        3: tier(pile(4, 6, 1, 2), pile(5, 10, 3, 5), pile(20, 40, 2, 3), 0.08, 0.14, 'low'), 4: tier(pile(4, 10, 1, 3), pile(10, 20, 4, 6), pile(60, 120, 2, 3), 0.13, 0.22, 'medium', true),
        5: tier(pile(6, 15, 2, 3), pile(20, 40, 5, 7), pile(100, 250, 3, 4), 0.2, 0.3, 'high')}};
      var goods = [['ore', 'iron ore', 1], ['ing', 'iron ingot', 1], ['ring', 'silver ring', 1], ['gar', 'garnet', 2], ['salt', 'void salts', 3], ['eb', 'ebony sword', 4]].map(function (g) { return {desc: g[0], name: g[1], tier: g[2], gear: false}; });
      var rooms = [{cell: 'a', name: 'Ansilvund', tier: 2, theme: 'barrow'}, {cell: 'b', name: 'Bleak Falls Barrow', tier: 1, theme: 'barrow'}, {cell: 'c', name: 'Redoran\u2019s Retreat', tier: 1, theme: 'bandit'}];
      var find = String(pick.find || '').toLowerCase();
      return {goods: goods, common: ['bone meal', 'torch', 'lockpick'], more: 0,
        themes: [{key: 'general', name: 'Mixed', added: false, changed: false, places: 0, goods: ['ore', 'ing', 'gar']}, {key: 'barrow', name: 'Draugr barrow', added: false, changed: true, places: 2, goods: ['ring', 'gar', 'salt']},
          {key: 'bandit', name: 'Bandit hold', added: false, changed: false, places: 1, goods: ['ore', 'ing', 'gar', 'eb']}, {key: 'giantcamp', name: 'Giant camp', added: true, changed: true, places: 0, goods: []}],
        rooms: rooms.filter(function (r) { return pick.theme ? r.theme === pick.theme : find && r.name.toLowerCase().indexOf(find) >= 0; })};
    }
  };
};
