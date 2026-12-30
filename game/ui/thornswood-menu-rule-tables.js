'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  HOW THE NUMBER SETTINGS LIE ON THEIR PAGES, for thornswood-menu-rules.js,
  which draws them. The server sends a list of fields with a key each; here is
  the approved drawing's place and words for the keys it has: which part of the
  page, which heading, and which numbers stand on one row.

    K.ruleTables(page)   the page's parts, in order: [{ name, left, right }],
                         or [] for a page drawn by the server's own headings.
                         A part with only a name takes the headings of that name

  left and right are lists of blocks. A block is a heading with lines under it,
  { title, rows: [[words, key, what it counts]] }, or a table,
  { title, heads: [...], rows: [[words, key, key, ...]] }. each(pattern, keys)
  instead of rows makes a row for every key of a pattern the server has, since
  who has a class or an unlock is the server's to say.

  A number the page shows in another measure is [key, times, by]: a share as a
  per cent, milliseconds as minutes, and what the server keeps as a loss (-20)
  as what the words say is taken (20). Every line says what its number counts:
  an empty one read as the line's above it (-20 "real days", #10731). A key the server does not have is left
  out, and one that is not here is drawn under The rest.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var RANKS = [['Novice', 'novice'], ['Advanced', 'advanced'], ['Expert', 'expert'], ['Master', 'master']];
  var BANDS = [['Weary', 'weary'], ['Bad', 'bad'], ['Spent', 'spent']];

  function percent(key) { return [key, 100, 1]; }
  function taken(key) { return [key, -1, 1]; }
  /* A table of rows by columns: the key is before + row + after. */
  function grid(title, heads, before, rows, columns) {
    return {title: title, heads: heads, rows: rows.map(function (row) {
      return [row[0]].concat(columns.map(function (c) { var part = Array.isArray(c) ? c : [c]; return [before + row[1] + '.' + part[0]].concat(part.slice(1)); }));
    })};
  }
  function lines(title, rows) { return {title: title, rows: rows}; }
  function each(title, heads, pattern, columns, words) { return {title: title, heads: heads, each: pattern, columns: columns, words: words}; }

  var LYING = [['Your own bed', 'bed'], ['A bed you are allowed in', 'inn'], ['An inn or temple bed nobody holds', 'common'], ['The same, by a fire', 'commonfire'], ['A bed on the road', 'rough'], ['A bed on the road, by a fire', 'camp']];
  var AWAY = [['Your own bed', 'bed'], ['A bed you are allowed in', 'inn'], ['An inn or temple bed nobody holds', 'common'], ['The same, by a fire', 'commonfire'], ['A bed on the road, by a fire', 'camp'], ['A bed on the road', 'rough'],
    ['Bedroll in your own place', 'rollbed'], ['Bedroll where you are allowed', 'rollinn'], ['Bedroll in an inn or temple', 'rollcommon'], ['The same on a bedroll, by a fire', 'rollcommonfire'], ['Bedroll by a fire', 'rollcamp'], ['Bedroll on the road', 'rollrough'],
    ['A seat by a fire', 'campfire'], ['A seat', 'sit'], ['On your feet', 'up']];
  var SOURCES = [['A well', 'well'], ['Ice', 'ice'], ['Boiled', 'boiled'], ['Any other clean water', 'safe'], ['A river', 'river'], ['Standing water, marsh, puddle', 'standing'], ['The sea', 'sea']];

  var NEEDS = [
    {name: 'Rest', left: [
      lines('The clock', [['Rest lost each real hour, awake', 'rest.drain', 'points']]),
      lines('Work, by rank', [['A piece of Novice work costs', 'rest.work.novice', 'points'], ['Advanced', 'rest.work.advanced', 'points'], ['Expert', 'rest.work.expert', 'points'], ['Master', 'rest.work.master', 'points']]),
      each('Work, by class and profession', ['Class or profession', 'Times'], /^rest\.workBy\.(\w+)$/, function (id) { return ['rest.workBy.' + id]; }, / work costs$/)
    ], right: [
      {title: 'Rest given back, each real hour', heads: ['Where', 'Lying in it', 'On a bedroll'], rows: LYING.map(function (p) { return [p[0], 'rest.recover.' + p[1], 'rest.recover.roll' + p[1]]; })},
      lines('', [['A seat', 'rest.recover.sit', 'points'], ['A seat by a fire', 'rest.recover.campfire', 'points'], ['A bard playing nearby adds', 'rest.bard', 'points']]),
      grid('What low rest does', ['Band', 'Health', 'Stamina', 'Magicka', 'Speed, %', 'Damage, %'], 'needs.cost.rest.', BANDS, ['health', 'stamina', 'magicka', 'speedMult', ['attackDamageMult', 100, 1]])
    ]},
    {name: 'Logging out', left: [
      grid('What the time away does, by where you logged out', ['Where you logged out', 'Drain while away, %', 'Never below', 'Rest after a night', 'Hunger back', 'Thirst back'], 'needs.away.', AWAY, [['drain', 100, 1], 'floor', 'rest', 'food', 'drink']),
      lines('', [['Away this long counts as a night', ['needs.sleptFor', 1, 60000], 'real minutes']])
    ]},
    {name: 'Hunger', left: [
      lines('The clock', [['Food lost each real hour', 'needs.drain.food', 'points'], ['Any other food gives', 'needs.food.def', 'points'], ['Eating takes', 'needs.meal.eatSeconds', 'seconds'], ['At or above this a meal makes you sick', 'needs.meal.fullAt', 'points']]),
      grid('What each kind of food gives', ['Kind', 'Hunger', 'Thirst', 'Health, %', 'Stamina, %'], 'needs.foodGroup.', [['Raw', 'raw'], ['Cooked', 'cooked'], ['Soup', 'soup'], ['Ingredient', 'ingredient'], ['Prepared (bread, cheese)', 'prepared'], ['Drugs', 'drugs'], ['Feast', 'feast']],
        ['food', 'drink', ['restore.health', 100, 1], ['restore.stamina', 100, 1]]),
      lines('', [['A burnt meal fills', 'needs.burnt.food', 'points'], ['and takes off stamina recovery', taken('needs.burnt.stamina'), '%'], ['for', 'needs.burnt.minutes', 'minutes']])
    ], right: [
      grid('What low hunger does', ['Band', 'Stamina', 'Damage, %', 'Health'], 'needs.cost.food.', BANDS, ['stamina', ['attackDamageMult', 100, 1], 'health']),
      lines('A cooked meal\'s help', [['Lasts', 'needs.mealHelp.minutes', 'real minutes'], ['A fine dish\'s lasts', 'needs.cookQuality.fineMinutes', 'real minutes'], ['Warm: target warmer by', 'needs.mealHelp.warm', 'degrees'], ['Adds to stamina recovery', 'needs.mealHelp.stamina', '%']]),
      {title: 'Cold speeds hunger and thirst', heads: ['Cold band', 'Times'], rows: [['Comfortable', 'needs.coldDrain.fine']].concat(BANDS.map(function (b) { return [b[0], 'needs.coldDrain.' + b[1]]; }))}
    ]},
    {name: 'Thirst', left: [
      lines('The clock', [['Drink lost each real hour', 'needs.drain.drink', 'points'], ['An ordinary drink gives', 'needs.drink.def', 'points'], ['A potion gives', 'needs.potion.def', 'points'], ['Potions count together for', 'needs.potion.windowSeconds', 'seconds']]),
      grid('What low thirst does', ['Band', 'Magicka', 'Speed, %', 'Magicka recovery, %'], 'needs.cost.drink.', BANDS, ['magicka', 'speedMult', 'magickaRateMult'])
    ], right: [
      grid('Water, by where it came from', ['Source', 'Thirst'], 'needs.waterSource.', SOURCES, ['thirst']),
      lines('', [['Boiling at a cook spot takes', 'needs.boilSeconds', 'seconds']])
    ]},
    {name: 'Temperature', left: [
      lines('Places', [['Comfortable is', 'needs.comfort', 'on the meter']]),
      {title: '', heads: ['Place', 'Worth'], rows: [['Indoors', 'needs.place.indoors'], ['Outdoors', 'needs.place.outdoors'], ['Rain', 'needs.place.rain'], ['Wading', 'needs.place.shallow'], ['Snow', 'needs.place.snow'], ['Swimming', 'needs.place.water']]},
      {title: 'Kinds of water, added', heads: ['Water', 'Degrees'], rows: [['Lava', 'needs.water.lava'], ['Indoor pool', 'needs.water.still'], ['Marsh', 'needs.water.marsh'], ['Puddle', 'needs.water.puddle'], ['River', 'needs.water.river'], ['Ice', 'needs.water.ice'], ['Sea and lakes', 'needs.water.deep']]},
      lines('How fast it moves', [['Halfway to colder in', 'needs.settleMinutes', 'real minutes'], ['Halfway to warmer in', 'needs.settleWarmMinutes', 'real minutes'], ['Wet lasts after you are out', 'needs.wetMinutes', 'real minutes']])
    ], right: [
      lines('Weather and height', [['A full gale', 'needs.weather.wind', 'degrees colder'], ['Town walls let in', percent('needs.weather.townWind'), '% of the wind'], ['Falling snow', 'needs.weather.snow', 'degrees colder'], ['Rain', 'needs.weather.rain', 'degrees colder'], ['Cloud', 'needs.weather.cloud', 'degrees colder'], ['Night', 'needs.weather.night', 'degrees colder'],
        ['Clear sun', 'needs.weather.sun', 'degrees warmer'], ['Height counts from', 'needs.weather.highFrom', 'units up'], ['Every 1,000 units above that', 'needs.weather.highPer1000', 'degrees colder'], ['Height, at most', 'needs.weather.highMost', 'degrees colder'], ['A storm slows travel by', 'needs.weather.storm', '%']]),
      lines('Fire and work', [['A fire at your feet adds', 'needs.fire.at', 'degrees'], ['A Master Carver\'s fire adds', 'needs.fire.master', 'degrees'], ['Running adds', 'needs.activity.run', 'degrees'], ['Working adds', 'needs.activity.work', 'degrees'], ['Standing still outside takes off', taken('needs.activity.still'), 'degrees']]),
      grid('Cold and heat', ['Band', 'Stamina recovery, %', 'Magicka recovery, %', 'Speed, %', 'Stamina', 'Health'], 'needs.tempCost.', [['Cold, weary', 'cold.weary'], ['Cold, bad', 'cold.bad'], ['Cold, spent', 'cold.spent'], ['Hot, weary', 'hot.weary'], ['Hot, bad', 'hot.bad'], ['Hot, spent', 'hot.spent']],
        ['staminaRateMult', 'magickaRateMult', 'speedMult', 'stamina', 'health'])
    ]},
    {name: 'Clothing', left: [
      {title: 'How much of you each piece is', heads: ['Part', 'Share'], rows: ['Body', 'Pelvis', 'Legs', 'Head', 'Hair', 'Circlet', 'Ears', 'Neck', ['Back (cloak)', 'back'], 'Chest', 'Shoulder', 'Arms', 'Hands', 'Calves', 'Feet'].map(function (p) {
        return Array.isArray(p) ? [p[0], 'needs.wear.perPart.' + p[1]] : [p, 'needs.wear.perPart.' + p.toLowerCase()];
      })}
    ], right: [
      {title: 'What it is made of', heads: ['Material', 'Keeps out'], rows: [['Fur', 'fur'], ['Leather', 'leather'], ['Light armour', 'light'], ['Cloth', 'cloth'], ['Heavy armour', 'heavy'], ['None', 'none']].map(function (m) { return [m[0], 'needs.wear.material.' + m[1]]; })},
      lines('Adding it up', [['Everything worn is worth at most', 'needs.wear.most', 'of the scale'], ['The scale', 'needs.wear.degrees', 'degrees'], ['Past comfortable, clothes count', 'needs.wear.heat', 'times'], ['Weight adds at most', 'needs.wear.weight.adds', 'to the material'],
        ['Wet clothes count', 'needs.wetWear.clothes', 'times'], ['A fire dries you', 'needs.wetWear.fireDries', 'times as fast'], ['A Master-Woven piece ignores', 'needs.wear.woven.degrees', 'degrees']])
    ]},
    {name: 'Ale, skooma and tea', left: [
      lines('Ale and drunk', [['The first ale fills thirst', 'needs.ale.drink', 'points'], ['and costs rest', taken('needs.ale.rest'), 'points'], ['and hunger', taken('needs.ale.food'), 'points'], ['Each next one costs more by', percent('needs.ale.worse'), '%'], ['Each next one fills less by', percent('needs.ale.less'), '%'],
        ['Drunk from', 'needs.ale.drunkFrom', 'ales'], ['An ale counts for', 'needs.ale.sober', 'real minutes'], ['Ale helps up to', 'needs.ale.helpThrough', 'ales'], ['and adds melee damage', percent('needs.ale.help'), '%'], ['for', 'needs.ale.helpMinutes', 'minutes'],
        ['Ale warms by', 'needs.drinkWarm.ale', 'degrees'], ['for', 'needs.drinkWarm.aleMinutes', 'minutes']]),
      lines('Hangover', [['Lasts', 'needs.ale.hangoverMinutes', 'real minutes'], ['Takes off stamina recovery', taken('needs.ale.hangover.staminaRateMult'), '%']])
    ], right: [
      lines('Skooma and the other drugs (high)', [['Holds rest drain at zero for', 'needs.drug.holdMinutes', 'real minutes'], ['Then costs rest', 'needs.drug.crashRest', 'points'], ['and hunger', 'needs.drug.crashFood', 'points']]),
      lines('Withdrawal', [['After this many doses', 'needs.drug.withdrawal.uses', 'doses'], ['in', 'needs.drug.withdrawal.dayHours', 'real hours'], ['Lasts', 'needs.drug.withdrawal.minutes', 'real minutes'], ['Takes off stamina recovery', taken('needs.drug.withdrawal.cost.staminaRateMult'), '%'], ['and off magicka recovery', taken('needs.drug.withdrawal.cost.magickaRateMult'), '%']]),
      lines('Tea', [['Holds rest drain at', percent('needs.tea.share'), '%'], ['for', 'needs.tea.holdMinutes', 'minutes'], ['Then costs rest', 'needs.tea.crashRest', 'points'], ['Warms by', 'needs.drinkWarm.tea', 'degrees'], ['for', 'needs.drinkWarm.teaMinutes', 'minutes']])
    ]},
    {name: 'Injury and disease', left: [
      lines('Wounds', [['An open wound bleeds', 'needs.injury.bleed.open', 'health a second'], ['Through torn cloth, or once it slows', 'needs.injury.bleed.cloth', 'health a second'], ['It slows by itself after', 'needs.injury.bleed.slowAfter', 'seconds'], ['A blow cuts when it takes', percent('needs.injury.bleed.deep'), '% of full health'], ['Fever can start after', 'needs.injury.feverAfter', 'real minutes']]),
      {title: 'Chance of wound fever', heads: ['Wound', 'Chance, %'], rows: [['Left open', percent('needs.injury.fever.open')], ['Bandaged', percent('needs.injury.fever.bandage')], ['Poulticed', percent('needs.injury.fever.poultice')]]},
      lines('Bones and eyes', [['A break heals in', 'needs.injury.breakDays', 'real days'], ['A lost eye takes off bow damage', taken('needs.injury.eye.MarksmanPowerMod'), '%'], ['and off Destruction damage', taken('needs.injury.eye.DestructionPowerMod'), '%']])
    ], right: [
      {title: 'Diseases', heads: ['Disease', 'Lasts, minutes'], rows: [['Chill', 'needs.disease.chill.lasts'], ['Food sickness', 'needs.disease.food.lasts'], ['Fouled water', 'needs.disease.fouled.lasts']]},
      {title: 'Catching them', heads: ['From', 'Chance, %'], rows: [['Raw food', percent('needs.disease.food.raw')], ['Eating when full', percent('needs.disease.food.full')], ['Spoiled food', percent('needs.disease.food.spoiled')], ['A bite, wound closed', percent('needs.injury.bite.closed')], ['A bite, wound open', percent('needs.injury.bite.open')],
        ['Marsh water', percent('needs.disease.fouled.marsh')], ['A puddle', percent('needs.disease.fouled.puddle')], ['Standing water', percent('needs.disease.fouled.standing')], ['Sea water', percent('needs.disease.fouled.sea')], ['River water', percent('needs.disease.fouled.river')]]},
      {title: 'A meal guards against them', heads: ['Meal', 'Chance, times', 'For, minutes'], rows: [['Cooked', 'needs.mealGuard.cooked.mult', 'needs.mealGuard.cooked.min'], ['A feast', 'needs.mealGuard.feast.mult', 'needs.mealGuard.feast.min']]}
    ]}
  ];

  var CRAFT = [
    {name: 'Mining', left: [lines('Mining', [['A new deposit holds', 'mine.deposit', 'ore']])],
      right: [each('How soon ore is back', ['Ore', 'Real minutes'], /^mine\.renew\.(.+)$/, function (id) { return ['mine.renew.' + id]; }, / renewal$/)]},
    {name: 'Hunting', left: [{title: 'Hanging game, by rank', heads: ['Rank', 'Back after, minutes', 'Gives at least', 'At most'], rows: RANKS.map(function (r) { return [r[0], ['hunt.renew.' + r[1], 1, 60000], 'hunt.yield.' + r[1] + '.min', 'hunt.yield.' + r[1] + '.max']; })}], right: []},
    {name: 'Farming', left: [lines('Farming', [['A seed can be had again after', 'farm.seedAgain', 'real hours'], ['With compost a crop grows in', 'farm.compostGrow', 'times the time'], ['Compost adds', 'farm.compostExtra', 'to each crop']])],
      right: [{title: 'By rank', heads: ['Rank', 'Growing takes, times', 'A crop gives'], rows: RANKS.map(function (r) { return [r[0], 'farm.grow.' + r[1], 'farm.yield.' + r[1]]; })}]},
    {name: 'Woodcutting', left: [lines('Woodcutting', [['One split gives', 'wood.split', 'firewood']])], right: []},
    {name: 'Cooking', left: [{title: 'How a cook comes out', heads: ['Rank', 'Burnt, %', 'Fine, %'], rows: RANKS.map(function (r) { return [r[0], percent('cook.' + r[1] + '.burnt'), percent('cook.' + r[1] + '.fine')]; })}], right: []}
  ];

  var FISHING = [{name: '', left: [
    lines('Fishing spots', [['Catches a spot holds', 'spot.catches', 'catches'], ['A spot is full again after', 'spot.renew', 'minutes'], ['Shortest wait for a bite', 'bite.min', 'seconds'], ['Longest wait for a bite', 'bite.max', 'seconds']]),
    lines('Chances', [['A rare fish', 'rare.chance', '%'], ['A rare fish, with Secrets of the Deep', 'rare.perk', '%'], ['More for a Fine pole', 'rare.fine', '%'], ['More for a Master pole', 'rare.master', '%'], ['A second fish, with Bountiful Catch', 'double', '%']])
  ], right: [
    {title: 'Traps and quest water, by rank', heads: ['Rank', 'Back after, minutes', 'Gives at least', 'At most'], rows: RANKS.map(function (r) { return [r[0], ['renew.' + r[1], 1, 60], 'yield.' + r[1] + '.min', 'yield.' + r[1] + '.max']; })}
  ]}];

  var XP = [{name: '', left: [
    {title: 'Work to the next rank', heads: ['Rank', 'Pieces of work'], rows: [['To Advanced', 'work.advanced'], ['To Expert', 'work.expert'], ['To Master', 'work.master']]},
    lines('', [['A spell learned counts', 'study.perSpell', 'pieces of work'], ['A rank elsewhere counts, for a mage', 'study.perRank', 'pieces of work'],
      ['A spell taught to somebody counts', 'study.perTaught', 'pieces of work'], ['Healing somebody hurt counts, once a day each', 'study.perHealed', 'pieces of work'],
      ['A dungeon cleared counts, in each school cast there', 'study.perClear', 'pieces of work'], ['A semester at a lesson counts, for its master', 'study.perLesson', 'pieces of work'],
      ['A College lesson takes', 'lesson.minutes', 'minutes'], ['A lesson gives over a study desk', 'lesson.extra', 'spell points']]),
    lines('Spells that hold somebody still', [['A person, at most', 'magic.freezePerson', 'seconds'], ['Then not again for', 'magic.freezeSafe', 'seconds'],
      ['A person, by an enemy', 'magic.freezeByEnemy', 'seconds'],
      ['One enemy does it once in', 'magic.enemyFreezeEvery', 'seconds'], ['A boss, at most', 'magic.freezeBoss', 'seconds']])
  ], right: [
    {title: 'What a rank takes off its school\'s spells', heads: ['Rank', '% of the price'], rows: [['Advanced', 'magic.cheaper.advanced'], ['Expert', 'magic.cheaper.expert'], ['Master', 'magic.cheaper.master']]},
    each('Multiplier, by class and profession', ['Who', 'Times'], /^xp\.(\w+)$/, function (id) { return ['xp.' + id]; }, / XP$/)
  ]}];

  var TREE = [{name: 'Skills'}, {name: 'Unlocks', left: [
    each('', ['Unlock', 'Cost, points', 'On sale'], /^unlock\.(.+)\.cost$/, function (id) { return ['unlock.' + id + '.cost', 'unlock.' + id + '.enabled']; }, / cost$/)
  ]}, {name: 'Points and changes'}];

  var TABLES = {gameplay: XP, exhaustion: NEEDS, craftwork: CRAFT, fishing: FISHING, treeRules: TREE};
  K.share({ruleTables: function (page) { return TABLES[page] || []; }});
})();
