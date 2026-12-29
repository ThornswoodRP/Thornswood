'use strict';
/*
  What the server sends the Esc menu's staff pages that are not under People,
  made up: test-esc-staff-look-browser.js draws the pages from it. The shapes are
  server-menu.ts viewFor's, property.ts officeView's, staff-world.ts's, the
  carriages' farePanel's and the trade dock's staffView's. A function, so it runs
  inside the browser too.
*/
module.exports = function (now) {
  var DAY = 86400000, H = 3600000;
  function f(key, label, unit, value, def, group, live, integer) { return {key: key, label: label, unit: unit, value: value, def: def, group: group, live: !!live, integer: !!integer, min: 0, max: 100000, step: integer ? 1 : 0.1}; }
  function skill(key, name, perPoint) { return {key: key, name: name, perPoint: perPoint, points: 0, cap: 5, needs: null, open: true, why: '', perk: {key: key, name: name, does: '', inGame: true, held: false}}; }
  function race(desc, name, health) {
    var own = {health: health, stamina: 100, magicka: 100, healRate: 0.7, staminaRate: 5, magickaRate: 3};
    return {desc: desc, name: name, original: own, value: own, overrides: {}};
  }
  var PLACES = [['windhelm:docks', 'Windhelm docks', 'windhelm'], ['solitude:docks', 'Solitude docks', 'solitude'], ['dawnstar:pier', 'Dawnstar pier', 'dawnstar'], ['ravenrock:docks', 'Raven Rock', 'ravenrock']];
  var STOPS = [['whiterun:stables', 'Whiterun stop', 'whiterun'], ['riften:stables', 'Riften stop', 'riften'], ['falkreath:stop', 'Falkreath stop', 'falkreath']];
  function register(list, routes, days) {
    return {ports: list.map(function (p, i) { return {key: p[0], name: p[1], hold: p[2], crate: i < 3, ships: i < 2 ? [{id: 'x' + i}] : []}; }),
      routes: routes.map(function (r) { return {from: r[0], to: r[1], minutes: r[2], crew: r[3] ? 1 : 0, crewRefs: r[3] ? [r[3]] : [], raids: 0}; }), days: days};
  }
  var ports = register(PLACES, [['windhelm:docks', 'solitude:docks', 25, '1a2b3:Skyrim.esm'], ['windhelm:docks', 'dawnstar:pier', 18], ['windhelm:docks', 'ravenrock:docks', 30]], 7);
  var stops = register(STOPS, [['whiterun:stables', 'riften:stables', 90], ['whiterun:stables', 'falkreath:stop', 45]], 7);
  function place(name, hold, tiers, until, inside, opened, built) { return {key: name, name: name, hold: hold, tiers: tiers, active: !until, until: until, inside: inside, opened: opened, built: !!built, go: true, omen: null, omens: built ? [] : tiers.length === 1 && tiers[0] === 5 ? ['dark'] : ['swarm', 'dark', 'bosses']}; }
  function kind(id, role, species, placed, back) {
    return {kind: id, role: role, species: species, placed: placed, extra: 0, tiers: role === 'enemy' ? [1, 2] : [], returns: [back],
      value: {tier: null, healthMultiplier: null, damageMultiplier: null, aggression: null, returnMinutes: null, extraCap: null}};
  }
  var RANKS = {Owner: 'admin', 'Co-Owner': 'admin', 'Lead Dev': 'admin', Dev: 'admin', 'Lead Gamemaster': 'staff', Gamemaster: 'staff', 'Trial Gamemaster': 'staff', 'Lead Loremaster': 'staff', Loremaster: 'staff'};
  var RIGHTS = [['online', 'Online, staff view', 2], ['movement', 'Go to, bring, freeze', 2], ['visibility', 'Spectate, invisible', 1], ['kick', 'Kick', 2], ['ban', 'Ban, PK', 2], ['items', 'Give an item', 1], ['claims', 'Claims', 2],
    ['progression', 'Progression', 2], ['reports', 'Reports', 2], ['record', 'Staff record', 2], ['trade', 'Trade log', 3], ['rules', 'Rules and Economy', 2], ['world', 'World', 2], ['quests', 'Quests and events', 2], ['health', 'Server health', 4]];
  function may(rank) { var out = {}; RIGHTS.forEach(function (x) { out[x[0]] = rank >= x[2]; }); return out; }
  function building(id, name, kind, by, rent, due, owed, current) {
    return {id: id, name: name, hold: 'whiterun', where: 'Whiterun', current: !!current, by: by, profile: 1, rent: rent ? {amount: rent, every: 7, owed: owed || 0, due: now + due} : null,
      owing: owed ? [{pid: 5, name: by, owed: owed, holds: true}] : [], free: !by, kind: kind,
      give: kind !== 'stall' || !by, take: kind !== 'stall' && !!by, near: false, own: false, stewards: false};
  }
  return {
    // What the Jarl of Whiterun's Office pages have: officeView's, with the hold's buildings, board, jail and drop box.
    steward: {jarls: [{hold: 'whiterun', where: 'Whiterun', seat: 'Jarl'}],clash:[],courtOf:[],stewardOf:[],guardOf:[],toHold:[],pages:[],steward:true,staff:false,
      door:{id:'a:S',openedAt:now - 21000,openedAge:21000,name:'Breezehome',by:'Lydia Stone-Hand',where:'Whiterun',hold:'whiterun',seat:'Jarl',ours:true,staff:false,owing:[]},
      buildings:[building('a:S','Breezehome','building','Lydia Stone-Hand',50,2*DAY+5*3600000,50,true),building('b:S','The Drunken Huntsman','building','Imani Saadia',120,5*DAY,0),building('c:S',"Arcadia's Cauldron",'building','Selene Varo',90,3*DAY+7200000,0),building('d:S',"Severio Pelagia's house",'building',null,0,0,0),Object.assign(building('e:S','Hall of the Dead','hall',null,0,0,0),{take:true,stewards:true}),building('st1','Stall 1, Plains District','stall',"Kesh Ri'Dar",15,DAY+3600000,15),building('st2','Stall 2, Plains District','stall',null,15,0,0),building('st3','Stall 3, Plains District','stall',null,15,0,0)],
      grant:[{pid:7,name:'Imani Saadia'},{pid:8,name:"Kesh Ri'Dar"},{pid:9,name:'Corvus Aldaine'}],stand:{near:'Wind District, under the Gildergreen',facing:90},
      boards:[{hold:'whiterun',where:'whiterun',near:'Plains District',facing:0,moved:now - 9*DAY,movedBy:'Proventus',fees:[['notice',20],['job',30],['letter',20],['parcel',25],['haul',30]].map(x=> ({kind:x[0],amount:x[1]}))}],
      jails:[{hold:'whiterun',where:'Whiterun jail',canLock:true,people:[],cells:[['Dragonsreach, east cell',1,'Vex Morrow','Hrothmar Coal-Hand',6],['Dragonsreach, west cell',1,"Kesh Ri'Dar",'Alva Frost',9],['Dragonsreach, deep cell',0,'','',22],['Whiterun barracks, cell',0,'','',240]].map((c,i)=> ({id:'c'+i,name:c[0],locked:!!c[1],by:c[3],in:c[2]?[c[2]]:[],metres:c[4],canLock:c[4]<=15}))}],
      courtBoxes:[{hold:'whiterun',where:'Whiterun',rent:65,gold:1395,fares:[{key:'a',driver:'Bjorlam',total:50,rows:[{at:now - 3600000,count:20,route:'Whiterun to Riften'},{at:now - 7200000,count:20,route:'Whiterun to Solitude'},{at:now - 9200000,count:10,route:'Whiterun to Riverwood'}]},{key:'b',driver:'Ferryman Gjalund',total:40,rows:[{at:now - 8200000,count:40,route:'Raven Rock crossing'}]}],
       rows:[{n:1,who:'Lydia Stone-Hand',what:'Gold',count:50,at:now - 3600000,forName:'',kind:'',gold:true,rent:true,rentFor:'Breezehome'},{n:2,who:"Kesh Ri'Dar",what:'Gold',count:15,at:now - 2*DAY,kind:'stall-rent',forName:'',gold:true,rent:true,rentFor:'Stall 1'},{n:9,who:'Board fees',what:'Gold',count:1240,at:now - 2*DAY,kind:'',forName:'',gold:true,rent:false},
        {n:3,who:'Vex Morrow',what:'Iron Ingot',count:4,at:now - 8*DAY,forName:'Imani Saadia'},{n:4,who:"Kesh Ri'Dar",what:'Wolf Pelt',count:6,at:now - 9*DAY,forName:''},{n:5,who:'Selene Varo',what:'Letter',count:1,at:now - 7*DAY,forName:'Corvus Aldaine'}],
       records:[{at:now - 3600000,act:'in',who:'Lydia Stone-Hand',what:'Gold',count:50,note:'rent'},{at:now - 8*DAY,act:'in',who:'Vex Morrow',what:'Iron Ingot',count:4,forName:'Imani Saadia',note:''},{at:now - 10*DAY,act:'out',who:'Torvald Grey-Mane',what:'Gold',count:120,note:''}]}]},
    character: {creating: false, identity: {name: 'Ulfgar the Lean', profile: 2155}, staffWorld: true, dungeonStaff: true, staffWorldRules: true,
      treeBranches: [{name: 'Body', groups: [{key: 'health', name: 'Health', skills: [skill('vitality', 'Vitality', '+10 health'), skill('fortitude', 'Fortitude', '+10% health recovery'), skill('might', 'Might', '+0.05 melee damage'), skill('toughness', 'Toughness', '+10 poison and disease resistance')]},
        {key: 'stamina', name: 'Stamina', skills: [skill('endurance', 'Endurance', '+10 stamina'), skill('burden', 'Burden', '+15 carry weight')]}]}]},
    office: {
      staff: true, ships: true, carts: true, pages: [],
      down: {canProgression: true, canRules: true, seconds: 600, leastSeconds: 1, mostSeconds: 1800, people: []},
      company: {openHauls: 7, fields: [
        {key: 'post', label: 'Posting a haul', kind: 'gold', value: 30}, {key: 'cut', label: 'Company cut of a haul', kind: 'percent', value: 10}, {key: 'from', label: 'Cut starts at', kind: 'gold', value: 10},
        {key: 'worker', label: 'Sale: to the worker', kind: 'percent', value: 10}, {key: 'deleted', label: 'Sale: deleted', kind: 'percent', value: 10},
        {key: 'who', label: 'Who charters a ship', kind: 'choice', value: 'Trading Company role', choices: ['Trading Company role', 'Anybody']}],
      pending: {at: now - H, by: 'Ulfgar the Lean', openHaulsKeepTerms: 7, changes: [{term: 'cut', label: 'Company cut of a haul', from: 10, to: 8}]},
      history: [{at: now - 20 * DAY, changes: [{term: 'post', from: 25, to: 30}]}]},
      world: {catalogueRevision: 3, catalogueError: '', stage: {id: 'peace', name: 'Peace', text: 'The Kingdom is at peace. Nothing in the world changes.', force: '', since: now - 30 * DAY},
        pending: null, stages: [{id: 'peace', name: 'Peace', text: 'The Kingdom is at peace. Nothing in the world changes.', force: '', removable: false},
          {id: 'unrest', name: 'Unrest', text: 'The Thalmor walk the roads in numbers.', force: 'Thalmor patrols', removable: true}]}
    },
    view: {
      at: now, session: 'made-up', revision: 4, error: '', said: '', ok: true,
      tabs: [{key: 'gameplay', label: 'XP', ready: true}, {key: 'player-base', label:'Base stats', ready: true, via: 'playerBase'}, {key: 'combat-rules', label: 'Combat rules', ready: true, via: 'combatRules'},
        {key: 'fee-rules', label: 'Fares and fees', ready: true, via: 'fees'}, {key: 'roles', label: 'Roles', ready: true, via: 'roles'}, {key: 'server-health', label: 'Server health', ready: true, via: 'health'}],
      pages: {gameplay: {fields: [f('xp.advanced', 'Novice to Advanced', 'pieces of work', 100, 100, 'To the next rank', true, true), f('xp.expert', 'Advanced to Expert', 'pieces of work', 250, 250, 'To the next rank', true, true),
        f('party', 'In a party', '%', 10, 10, 'Bonuses', true), f('master', 'Taught by a Master', '%', 25, 20, 'Bonuses', true), f('vein', 'A vein mined out', 'pieces', 20, 20, 'Work that counts', true, true), f('herb', 'A herb picked', 'pieces', 1, 1, 'Work that counts', true, true)]}},
      playerBase: {revision: 2, error: '', fields: [['health', 'Health', 1, 10000], ['stamina', 'Stamina', 1, 10000], ['magicka', 'Magicka', 1, 10000], ['healRate', 'Health regeneration', 0, 100], ['staminaRate', 'Stamina regeneration', 0, 100], ['magickaRate', 'Magicka regeneration', 0, 100]]
        .map(function (x) { return {key: x[0], label: x[1], min: x[2], max: x[3]}; }), global: {health: 110}, races: [race('nord', 'Nord', 120), race('breton', 'Breton', 100)]},
      combatRules: {revision: 1, error: '', fields: [{key: 'pp', label: 'Damage between people', value: 100, def: 100}, {key: 'pn', label: 'Damage to NPCs', value: 100, def: 100}, {key: 'np', label: 'Damage from NPCs', value: 100, def: 100}]},
      feeRules: {fares: [{key: 'within', amount: 10, shares: [34, 33, 33]}, {key: 'between', amount: 20, shares: [34, 33, 33]}, {key: 'ferry', amount: 10, shares: [34, 33, 33]}, {key: 'crossing', amount: 40, shares: [34, 33, 33]}],
        boards: [['whiterun', 'Whiterun'], ['rift', 'The Rift']].map(function (h) { return {hold: h[0], name: h[1], rows: [{kind: 'notice', amount: 20, deleted: 50}, {kind: 'job', amount: 30, deleted: 50}, {kind: 'letter', amount: 20, deleted: 50}]}; }),
        taxes: {stalls: [0, 20], guild: [0, 15], building: [0, 500]}},
      roles: {revision: 5, error: '', canCopy: true, copy: null,
        // The roles the site is set up with, in its order (site/lib/config.js), and staff-permissions.ts's rows.
        roles: ['Owner', 'Co-Owner', 'Lead Dev', 'Dev', 'Lead Gamemaster', 'Gamemaster', 'Trial Gamemaster', 'Lead Loremaster', 'Loremaster', 'Lead Moderator', 'Lead Content Creator', 'Lead Support', 'Moderator', 'Content Creator', 'Support']
          .map(function (name) { return {name: name, tier: RANKS[name] || 'member', council: /^(Owner|Co-Owner|Lead .*)$/.test(name)}; }),
        fields: RIGHTS.map(function (x) { return {key: x[0], label: x[1]}; }),
        defaults: {Dev: may(3), Gamemaster: may(2), 'Trial Gamemaster': may(2), Loremaster: may(2), Moderator: may(0), 'Content Creator': may(0), Support: may(0)}, overrides: {Loremaster: {items: false}}},
      health: {server: 'main', uptime: 273600, rssMB: 2130, online: 8, sample: {at: now, cpu: 31, busy: '24%', gameMode: 12, loop: {p50: 9, p99: 22, worst: 41}},
        connections: [{profile: 1931, name: 'Kesh Ri\u2019Dar', ping: 212, loss: 3}, {profile: 1876, name: 'Corvus Aldaine', ping: 61, loss: 0}, {profile: 2090, name: 'Brynja Ice-Veil', ping: 48, loss: 0}]}
    },
    world: {
      // The undead uprising and an occupied city (#9721, #9722): the first on, the second off with its people gone.
      worldevents: {revision: 12, error: '', fighters: {always: ['Vigilants of Stendarr', 'Dawnguard'], asks: ['The Cleansing of Falkreath'], others: [{name: 'Silver Hand', on: false}, {name: 'The Companions', on: true}]}, rows: [
        {id: 'undead-uprising', name: 'The undead uprising', about: 'Undead walk the roads by the barrows.', on: true, since: 1766800000000, groups: 20, slots: 80, standing: 61, fallen: 19, buildings: 0, holds: [], people: null, peopleGone: false},
        {id: 'held-whiterun', name: 'Whiterun held', about: 'The lich jarl holds the city.', on: false, since: 0, groups: 6, slots: 24, standing: 0, fallen: 0, buildings: 31, holds: ['whiterun'], people: 74, peopleGone: true, takes: true, losing: 3}]},
      patrols: {editable: true, revision: 4, activeRevision: 3, activeCap: 3, on: true, most: 3, returnMinutes: 45, leash: 1500, tier: 3, stage: 'peace', stageMost: {peace: 1}, draft: null,
        stages: [{id: 'peace', name: 'Peace'}, {id: 'unrest', name: 'Unrest'}],
        roads: [{id: 'whiterun-riverwood', name: 'Whiterun to Riverwood', on: true, active: true, points: 3, members: 3, returnMinutes: 45, leash: 1500}, {id: 'pale-pass', name: 'The Pale pass', on: true, active: false, points: 4, members: 4, returnMinutes: 45, leash: 1500},
          {id: 'dragon-bridge', name: 'Dragon Bridge', on: true, active: true, points: 2, members: 2, returnMinutes: 60, leash: 1500}]},
      npcs: {editable: true, revision: 7, kinds: [kind('enemy:bandit', 'enemy', 'bandit', 213, 45), kind('enemy:draugr', 'enemy', 'draugr', 41, 60), kind('animal:wolf', 'animal', 'wolf', 96, 30), kind('animal:deer', 'animal', 'deer', 120, 30)],
        protected: [{role: 'Merchant', reference: 'a', cell: 'x'}, {role: 'Merchant', reference: 'b', cell: 'x'}, {role: 'Ferry operator', reference: 'c', cell: 'y'}]},
      economy: [{hold: 'whiterun', activity: [{kind: 'sold', items: [{name: 'Bread', count: 42}, {name: 'Iron ingot', count: 118}]}]}, {hold: 'riften', activity: [{kind: 'taxed', items: [{name: 'Gold', count: 412}]}]}],
      dungeons: {rows: [Object.assign(place('Bleak Falls Barrow', 'Falkreath', [1, 2, 3, 4], 0, 3, 4), {omen: {what: 'swarm', week: 2972}}), place('Labyrinthian', 'Hjaalmarch', [5], 0, 5, 11), place('Halted Stream Camp', 'Whiterun', [2], now + 95000, 0, 0),
        Object.assign(place('Ironbind Barrow', 'The Pale', [1, 2, 3], 0, 0, 0), {omen: {what: 'dark', week: 2972}}), Object.assign(place('Kilkreath Ruins', 'Haafingar', [1, 2, 3], now + 26 * 60000, 0, 0), {shut: true}), place('Morvunskar', 'Eastmarch', [2], 0, 1, 0, true), place('Old Hall', 'Eastmarch', [2], now + 12 * 60000 + 9000, 0, 0, true),
        Object.assign(place('Pinewatch', 'Falkreath', [1, 2], now - 60000, 0, 0), {waiting: true}),
        place('Redoran\u2019s Retreat', 'Whiterun', [1, 2, 3, 4], now + 22 * 60000 + 14000, 2, 0)], finding: false, off: false, activeMinutes: 60, restMinutes: 30, leftMinutes: 5, active: 30, of: 30, runs: 3,
        refused: [{at: now - 4 * 60000, pid: 1204, who: 'Imani Saadia', place: 'Bleak Falls Barrow', tier: 4, why: 'Tier 4 needs 3 or more people from your party going in together, and you are on your own. Gather your party at the door, each ready.', times: 2}],
        omens: [['swarm', 'Twice as many'], ['dark', 'No light'], ['bosses', 'Two bosses']], people: 11, query: '', offset: 0, total: 131, places: 131, size: 20, tiers: {1: 44, 2: 71, 3: 48, 4: 39, 5: 21}}
    },
    builder: {embedded: true, open: true, staff: true, admin: true, at: 2, total: 2, search: '', max: {own: 5}, kinds: [{key: 'cave', name: 'Cave'}, {key: 'dwarven_ruin', name: 'Dwarven ruin'}], contentRevision: 1,
      rows: [{id: 'one', name: 'Old hall', kindWord: 'cave', tier: 2, points: 2, chests: 1, enabled: true, verified: true, owner: 'Corvus Aldaine', status: 'cooldown', total: 2, defeated: 2, cooldownEndsAt: now + 60000},
        {id: 'two', name: 'Wolf den', kindWord: 'cave', tier: 1, points: 0, chests: 0, enabled: false, verified: false, owner: '', status: 'draft'}],
      detail: {id: 'two', revision: 2, name: 'Wolf den', kindWord: 'cave', tier: 1, may: true, enabled: false, verified: false, owner: 'Corvus Aldaine', offeredTiers: [1], points: [{id: 'p1', monster: 'Draugr', role: 'boss'}, {id: 'p2', monster: 'Draugr', role: 'normal'}],
        chests: [{id: 'c1', kind: 'chest'}], monsters: [{name: 'Draugr'}], themeId: 'barrow', settings: {tier: 1, healthMultiplier: 1, damageMultiplier: 1, cooldownMinSeconds: 1800}, progress: null},
      themes: [{id: 'barrow', name: 'Barrow', monsters: ['draugr']}], monsterChoices: [{key: 'draugr', name: 'Draugr'}], lootTiers: [],
      settings: [{key: 'tier', label: 'Tier', min: 1, max: 5, integer: true}, {key: 'healthMultiplier', label: 'Health multiplier', min: 0.1, max: 20}, {key: 'damageMultiplier', label: 'Damage multiplier', min: 0.1, max: 20}, {key: 'cooldownMinSeconds', label: 'Cooldown, least seconds', min: 0, max: 86400, integer: true}]},
    rides: {open: true, mode: 'staff', note: '', hold: 'all', holdNames: {whiterun: 'Whiterun', rift: 'The Rift', haafingar: 'Haafingar'}, rules: {fares: {within: 10, between: 20, ferry: 10, crossing: 40}, shares: {}, holds: {rift: [12, 25, 10]}, stopped: {dawnstar: true}},
      drivers: [{key: 'whiterun', name: 'Whiterun', hold: 'Whiterun', driver: 'Bjorlam', stopped: false}, {key: 'riften', name: 'Riften', hold: 'The Rift', driver: 'Sigaar', stopped: false}, {key: 'dawnstar', name: 'Dawnstar', hold: 'The Pale', driver: 'Alfarinn', stopped: true}]},
    ships: {open: true, mode: 'staff', base: 'b1', note: '', holdKeys: ['whiterun', 'solitude', 'windhelm'], inForce: ports, draft: ports, changes: ['Windhelm docks to Dawnstar pier takes 18 minutes, not 20'], strands: [], canConfirm: true, crate: {here: true, dockOf: null},
      taken: [{at: now - H, count: 3, item: 'Iron ingot', hold: 'The Red Wave', by: 'Corvus Aldaine'}], waiting: [], ships: [{id: 'The Red Wave', at: 'Windhelm docks', port: 'windhelm:docks', used: 4, max: 40}, {id: 'Northern Maiden', from: 'Solitude docks', to: 'Raven Rock', bound: 'ravenrock:docks', left: 'solitude:docks', used: 12, max: 40}]},
    carts: {open: true, mode: 'staff', kind: 'cart', word: '/cart', base: 'b2', note: '', holdKeys: ['whiterun', 'riften'], inForce: stops, draft: stops, changes: [], strands: [], canConfirm: false, crate: null, taken: [], waiting: [], ships: [],
      onRoad: [{id: 'cart-3', from: 'Whiterun stop', to: 'Riften stop', driver: 1, driverName: 'Imani Saadia', raids: 0, dueMs: 1500000}]}
  };
};
