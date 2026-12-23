// test-recipeless-craft.js
//
// Brewing, enchanting and tempering: the three things that reach the craft
// event with no recipe behind them.
//
// THE FIRST VERSION OF THIS GATE DECIDED ON THE OUTPUT'S RECORD TYPE AND ALL
// THREE OF ITS FAULTS CAME FROM THAT. The audit of 21 September found them:
//
//   * a brewed potion HAS NO RECORD. Mixing a potion and enchanting an item
//     both MAKE A NEW FORM, so the id is above 0xff000000 and kindOf, which
//     reads plugin records, answers nothing. The gate refused every brew: the
//     change written to let the Alchemist work was the thing stopping it.
//   * TEMPERING ARRIVES HERE NOW. CraftService throws out the armour table and
//     the sharpening wheel before it considers a recipe, which leaves the
//     recipe list EMPTY, and an empty list is what the fork patch reports
//     rather than drops. A tempered sword is a WEAP, so it read as an
//     enchantment and was refused to every smith in the world.
//   * NOTHING CREDITED THE WORK, so an Alchemist could brew for ever and stay
//     a novice: creditWork is the only road to rankUp.
//
// So the runtime line is the discriminator. Above it something was made from
// nothing and the BENCH says which trade. Below it the item already existed.
//
// BELOW THE LINE WAS A DOOR ROUND THE WHOLE CRAFT GATE (To Do 347g, #4695).
// A craft whose list of inputs matched no recipe exactly came below the line
// and was allowed, at first with nobody asked, then when any recipe row for
// the item let the person make it, and always for an item no row makes. A
// changed client could list one ingot and name gold coins. Below the line,
// with no effects named, a craft matches no recipe and makes nothing for
// anybody: S9 to S11 drive a short input list and gold. The woodworking bench
// and the kiln came this way honestly until the engine matched a bench's own
// keyword (#8097, fork #259).
//
// A TEMPER IS REFUSED (#1384). Tempering is cut and a piece is mended
// with a kit (docs/systems/durability.md), so a craft at the sharpening wheel
// or the armour table is refused to everybody, points at the kit in the
// inventory and never at a command (no chat commands for what people do,
// Patrick, 4 October), and is not credited. S12 drives it.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const START = 'function recipelessCraft(actorId, craftedItemBaseId, workbenchId, effects) {';
const END = '\n}\n';
const a = src.indexOf(START);
const b = a < 0 ? -1 : src.indexOf(END, a);
const block = (a >= 0 && b >= 0) ? src.slice(a, b + END.length) : null;

yes('the recipeless gate is in the gamemode', block !== null);

// What splits made-from-nothing from the rest, and the line a craft that
// matches no recipe is refused with (#4695), cut out as they are.
const mfnAt = src.indexOf('function madeFromNothing(craftedItemBaseId, effects) {');
const MADE_FROM_NOTHING = mfnAt < 0 ? '' : src.slice(mfnAt, src.indexOf('\n}\n', mfnAt) + 3);
const noMatchM = /^const NO_RECIPE_MATCHED = '([^']*)' \+\s*'([^']*)';$/m.exec(src);
const NO_MATCH = noMatchM ? noMatchM[1] + noMatchM[2] : null;
const NO_MATCH_LINE = noMatchM ? noMatchM[0] : '';
yes('madeFromNothing is in the gamemode', MADE_FROM_NOTHING.length > 0);

// The one sentence somebody with no profession hears at any bench (#1037).
const noProfM = /^const NO_PROFESSION_AT_A_BENCH = '([^']*)';$/m.exec(src);
const NO_PROF = noProfM ? noProfM[1] : null;
yes('the no-profession sentence is in the gamemode and says where to choose one', !!NO_PROF && /Press Escape and choose one under Profession\.$/.test(NO_PROF));

/*
  THE REAL CRAFT GATE GOES BESIDE IT, NOT A STUB OF IT. The point of 347g is
  that this path asks craftAnswer exactly what the recipe gate asks of a matched
  recipe, so a stub answering what this file expects would prove nothing.
  craftAnswer and everything it calls on the way to a sentence are cut out of
  the gamemode as they are. Only raceOf and the progression rules are stubbed:
  raceOf reads a RACE table and an appearance the harness has neither of, and
  the rules live in another block.
*/
function take(start, end) {
  const i = src.indexOf(start);
  const j = i < 0 ? -1 : src.indexOf(end || '\n}\n', i);
  return (i >= 0 && j >= 0) ? src.slice(i, j + (end || '\n}\n').length) : null;
}
const GATE_PARTS = [
  take('function craftAnswer(actorId, row) {'),
  take('function raceGate(actorId, row) {'),
  take('var RACE_CALLED = {', '\n};\n'),
  take('function professionName(prof) {'),
  take('function aWord(name) {'),
  take('function rankWord(rank) {')
];
yes('craftAnswer and what it calls are in the gamemode',
    GATE_PARTS.every(function (p) { return p !== null; }));
const GATE = GATE_PARTS.join('\n');

// The generated tables, read as they are rather than copied, so the tempering
// benches and the helmet below are the ones the server has.
const ladderLine = /const RANK_LADDER = (\[[^\]]*\]);/.exec(src);
const RANK_LADDER = ladderLine ? JSON.parse(ladderLine[1].replace(/'/g, '"')) : [];
const benchLine = /const BENCH_BY_BASE = (\{.*\});/.exec(src);
const REAL_BENCHES = benchLine ? JSON.parse(benchLine[1]) : {};
const tableAt = src.indexOf('  var RECIPES_BY_ID = {');
const tableEnd = tableAt < 0 ? -1 : src.indexOf('\n  };\n', tableAt);
let REAL_TABLE = {};
try {
  REAL_TABLE = require('../../tests/gamemode-tables.js').inGamemode(src, 'RECIPES_BY_ID');
} catch (e) { REAL_TABLE = {}; }
yes('the rank ladder, the bench table and the recipe table all read',
    RANK_LADDER.length === 4 && Object.keys(REAL_BENCHES).length > 10 &&
    Object.keys(REAL_TABLE).length > 1000);

function basesFor(keyword) {
  return Object.keys(REAL_BENCHES).filter(function (b) { return REAL_BENCHES[b] === keyword; });
}
const FORGES = basesFor('88105:Skyrim.esm');
const WHEELS = basesFor('88108:Skyrim.esm');
const ARMOUR_TABLES = basesFor('adb78:Skyrim.esm');
yes('the bench table knows a forge, a sharpening wheel and an armour table',
    FORGES.length > 0 && WHEELS.length > 0 && ARMOUR_TABLES.length > 0);
const FORGE = FORGES[0];

// A potion or an enchanted item: made at runtime, so above the line.
const BREWED = 0xff001234;
// A tempered sword: the same record it always was, so below it.
const TEMPERED = 0x12eb7;
const ACTOR = 0xff000058;

// The halves of each profession, for the progression stub.
const HALVES = {
  alchemist: ['blightbrewer', 'physicker'],
  enchanter: ['bladebinder', 'wardweaver'],
  smith: ['platewright', 'edgewright'],
  cook: ['hearthcook', 'confectioner']
};

/**
 * The rules craftAnswer leans on, cut down to what classes.md says: your own
 * half up to your rank, your sister half and a taught half at novice only.
 */
function progression() {
  function sisterOf(prof, half) {
    const h = HALVES[prof] || [];
    if (h.indexOf(half) === -1) { return null; }
    return h[0] === half ? h[1] : h[0];
  }
  return {
    TABLE: { professions: {
      smith: { name: 'Smith' }, cook: { name: 'Cook' },
      alchemist: { name: 'Alchemist' }, enchanter: { name: 'Enchanter' } } },
    has: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); },
    halvesOf: function (prof) { return HALVES[prof] || []; },
    sisterOf: sisterOf,
    rankOf: function (s, half) {
      if (s.half === half) { return (s.ranks || {})[half] || 'novice'; }
      if ((s.taught || []).indexOf(half) !== -1) { return 'novice'; }
      return null;
    },
    canWork: function (s, half, rank) {
      const want = RANK_LADDER.indexOf(rank);
      if (s.half === half) {
        return RANK_LADDER.indexOf((s.ranks || {})[half] || 'novice') >= want;
      }
      if (s.half && sisterOf(s.prof, s.half) === half) { return want <= 0; }
      if ((s.taught || []).indexOf(half) !== -1) { return want <= 0; }
      return false;
    }
  };
}

/** One gamemode's worth of the gate, with everything it says written down. */
function context(opts) {
  const said = [];
  const spoken = [];
  const logs = [];
  const credited = [];
  const told = opts.told || {};
  const fn = new Function(
    'globalThis', 'log', 'notify', 'say', 'mp', 'idOf', 'Number',
    'RECIPES_BY_ID', 'BENCH_BY_BASE', 'RANK_LADDER', 'NO_PROFESSION_AT_A_BENCH', 'raceOf',
    'creditWork', 'holdsPerk', 'toolGate', 'wearTool', 'toolFor', 'benchToolKey', 'listAnswer',
    GATE + '\n' + MADE_FROM_NOTHING + '\n' + NO_MATCH_LINE + '\n' + block +
    '\nreturn { recipelessCraft: recipelessCraft, craftAnswer: craftAnswer };');

  const character = opts.noCharacter ? null : {
    stateOf: function () {
      if (opts.stateThrows) { throw new Error('no character'); }
      return opts.state;
    },
    nameOf: function (k) { return k.charAt(0).toUpperCase() + k.slice(1); },
    credit: function (id, half) { credited.push(half); }
  };

  const g = {
    __thornswoodCharacter: character,
    __thornswoodProgression: progression()
  };

  const api = fn(
    g,
    function () { logs.push(Array.prototype.join.call(arguments, ' ')); },
    function (id, m) { said.push(m); },
    function (id, m) { said.push(m); spoken.push(m); },
    standInEngine({ get: function (id, prop) {
        if (prop === 'baseDesc') {
          if (opts.baseThrows) { throw new Error('no base'); }
          if (opts.benchBase !== undefined) { return opts.benchBase; }
        }
        return 'bench';
      },
      getDescFromId: function (n) {
        if (opts.descThrows) { throw new Error('no desc'); }
        return opts.outDesc !== undefined ? opts.outDesc : 'nothing:Made.esp';
      },
      lookupEspmRecordById: function () {
        if (opts.benchThrows) { throw new Error('no bench record'); }
        return opts.bench === null ? null
          : { record: { editorId: opts.bench || 'AlchemyWorkbench' } };
      } }),
    function () { return 1; },
    Number,
    opts.table || {},
    opts.benches || REAL_BENCHES,
    RANK_LADDER,
    NO_PROF,
    function () { return opts.race || ''; },
    // The work goes through creditWork now (#1389), the one road every other
    // piece of work takes; what it was asked to count is what is checked.
    function (id, half) { credited.push(half); return null; },
    // No perks here: Master Chemist's batch is test-1389-lists.js L9.
    function () { return false; },
    // The trade's tool is held (#3162); game/tests/test-3162-bench-tools.js asks the refusal.
    function () { return null; }, function () { return null; }, function () { return { name: 'tool' }; },
    function () { return ''; },
    // The lists' own answers are test-1389-lists.js; here every effect is listed.
    function () { return {}; });
  return { api: api, said: said, spoken: spoken, logs: logs, credited: credited, told: told };
}

/** Drive the real function. */
function run(opts) {
  const c = context(opts);
  const out = c.api.recipelessCraft(ACTOR, opts.made, 0x1234, opts.effects, opts.inputs);
  return { refused: out === false, said: c.said, spoken: c.spoken, logs: c.logs,
           credited: c.credited, told: c.told };
}

/** What the recipe gate itself answers this person for this row, in a fresh context. */
function expected(opts, row) {
  return context({ state: opts.state, race: opts.race, noCharacter: opts.noCharacter,
                   told: {} }).api.craftAnswer(ACTOR, row);
}

if (block !== null) {
  const alchemist = { prof: 'alchemist', half: 'physicker', taught: [] };
  const enchanter = { prof: 'enchanter', half: 'bladebinder', taught: [] };
  const smith = { prof: 'smith', half: 'edgewright', taught: [] };

  // S1: THE FAULT THAT BROKE BREWING. A potion is a runtime form with no
  //     record at all, so nothing can be learned from its type.
  {
    const r = run({ made: BREWED, bench: 'AlchemyWorkbench', state: alchemist });
    yes('S1 an Alchemist may brew, and the output having no record does not stop it',
        !r.refused);
    yes('S1 and nothing is said to them', r.said.length === 0);
  }

  // S2: AND THE WORK COUNTS, or the half can never leave novice.
  {
    const r = run({ made: BREWED, bench: 'AlchemyWorkbench', state: alchemist });
    yes('S2 brewing credits the half they hold', r.credited.length === 1 &&
        r.credited[0] === 'physicker');
    const e = run({ made: BREWED, bench: 'CraftingEnchantingTable', state: enchanter });
    yes('S2 and enchanting credits theirs', e.credited[0] === 'bladebinder');
  }

  // S3: THE BENCH DECIDES, NOT THE ITEM. Same runtime output, two benches.
  {
    yes('S3 an Alchemist at an enchanting table is refused',
        run({ made: BREWED, bench: 'CraftingEnchantingTable', state: alchemist }).refused);
    yes('S3 an Enchanter at an alchemy lab is refused',
        run({ made: BREWED, bench: 'AlchemyWorkbench', state: enchanter }).refused);
    const r = run({ made: BREWED, bench: 'AlchemyWorkbench', state: smith });
    yes('S3 a Smith at an alchemy lab is refused and told whose work it is',
        r.refused && r.said[0].indexOf('Alchemist') !== -1);
  }

  // S4: TEMPERING. The item already existed, so the id is below the runtime
  //     line and it never reaches the trade questions above: a smith at a
  //     grindstone is not told the bench is an alchemist's. It is refused,
  //     with the kit's line (#1384), in S12.
  {
    const r = run({ made: TEMPERED, bench: 'CraftingSmithingSharpeningWheel', benchBase: WHEELS[0],
                    state: smith });
    yes('S4 a temper is not asked about the trade or credited',
        r.refused && r.credited.length === 0 && r.spoken.length === 1 && /repair kit/.test(r.spoken[0]));
  }

  // S5: a half taught by a Master of another profession counts, at novice.
  {
    const taughtBrewer = { prof: 'smith', half: 'edgewright', taught: ['physicker'] };
    const r = run({ made: BREWED, bench: 'AlchemyWorkbench', state: taughtBrewer });
    yes('S5 a taught half may do the work', !r.refused);
    yes('S5 and the taught half is what gets credited',
        r.credited[0] === 'physicker');
    yes('S5 a taught half of another profession does not',
        run({ made: BREWED, bench: 'AlchemyWorkbench',
              state: { prof: 'smith', half: 'edgewright', taught: ['hearthcook'] } }).refused);
  }

  // S6: NO PROFESSION, NO BREWING AND NO ENCHANTING (#1037). Patrick, 29
  //     September: "There should be no grace at all".
  {
    const r = run({ made: BREWED, bench: 'AlchemyWorkbench', state: { prof: null, taught: [] } });
    yes('S6 a character with no profession is refused at the alchemy lab', r.refused);
    yes('S6 and told, once, to press K and choose one',
        r.spoken.length === 1 && r.spoken[0] === NO_PROF);
    yes('S6 and nothing is credited', r.credited.length === 0);
    const e = run({ made: BREWED, bench: 'CraftingEnchantingTable', state: { prof: null, taught: [] } });
    yes('S6 the same at the arcane enchanter', e.refused && e.spoken[0] === NO_PROF);
  }

  // S7: A BENCH NOBODY HAS CLASSIFIED IS NOT A REFUSAL. That is a hole in our
  //     table, and it must not cost somebody their materials.
  {
    yes('S7 an unknown bench lets an Alchemist work',
        !run({ made: BREWED, bench: 'SomeModdedThing', state: alchemist }).refused);
    yes('S7 and an Enchanter too',
        !run({ made: BREWED, bench: 'SomeModdedThing', state: enchanter }).refused);
    yes('S7 but still refuses somebody who holds neither trade',
        run({ made: BREWED, bench: 'SomeModdedThing', state: smith }).refused);
    yes('S7 and a bench lookup that throws is treated the same way',
        !run({ made: BREWED, benchThrows: true, state: alchemist }).refused);
  }

  // S8: it fails OPEN on the server's own faults. A character the server
  //     cannot read must not cost somebody their ingredients.
  {
    yes('S8 a character block that is not loaded lets the craft through',
        !run({ made: BREWED, bench: 'AlchemyWorkbench', state: alchemist,
               noCharacter: true }).refused);
    yes('S8 a character read that throws lets it through',
        !run({ made: BREWED, bench: 'AlchemyWorkbench', state: alchemist,
               stateThrows: true }).refused);
  }

  // ------------------------------------------ below the line, 347g and #4695
  //
  // A craft below the runtime line with no effects named matched no recipe:
  // its inputs or its output are not any recipe's. It makes nothing, for
  // anybody, whatever recipe rows make that item (#4695). The rows below are
  // shaped as the generated table writes them, so a row that would let this
  // person make the item is there to be wrongly asked.
  const advancedPlate = { prof: 'smith', half: 'platewright', ranks: { platewright: 'advanced' }, taught: [] };
  const masterPlate = { prof: 'smith', half: 'platewright', ranks: { platewright: 'master' }, taught: [] };
  const nobodyYet = { prof: null, taught: [] };
  const STEEL = { out: 'f6f22:Skyrim.esm', name: 'Steel Armor', type: 'ARMO', makes: 1,
                  owner: 'Smith', half: 'Platewright', race: '', rank: 'advanced',
                  family: 'Body armour', open: false };
  const TABLE = { 'f6f2c:Skyrim.esm': STEEL };
  const PLUGIN_ITEM = 0x0100abcd;
  const IRON_INGOT = 0x5ace4;
  const GOLD = 0xf;
  function atForge(state, outDesc, extra) {
    return Object.assign({ made: PLUGIN_ITEM, benchBase: FORGE, outDesc: outDesc,
                           table: TABLE, state: state, race: 'nordrace' }, extra || {});
  }
  function refusedPlainly(r) {
    return r.refused && r.spoken.length === 1 && r.spoken[0] === NO_MATCH &&
           r.credited.length === 0 && Object.keys(r.told).length === 0;
  }

  yes('the sentence for a craft that matches no recipe is in the gamemode and says the materials are kept',
      !!NO_MATCH && /no recipe/.test(NO_MATCH) && /materials are kept/.test(NO_MATCH));

  // S9: A SHORT INPUT LIST (#4695). One iron ingot listed for Steel Armor, by
  //     an advanced Platewright whose row would let them make it: no recipe
  //     wants one ingot for it, so nothing is made and the ingot is kept.
  {
    const o = atForge(advancedPlate, STEEL.out, { made: 0xf6f22 });
    const r = run(Object.assign({}, o, { inputs: [{ baseId: IRON_INGOT, count: 1 }] }));
    yes('S9 one ingot listed for Steel Armor is refused, though the person may make Steel Armor',
        refusedPlainly(r) && expected(o, STEEL).refusal === null);
    yes('S9 and the log says what the client listed',
        r.logs.some(function (l) {
          return l.indexOf('was refused a craft of f6f22') !== -1 && l.indexOf('matches no recipe') !== -1 &&
                 l.indexOf('"baseId":' + IRON_INGOT) !== -1;
        }));
  }

  // S10: AN ITEM NO RECIPE MAKES (#4695). Gold coins out of one ingot.
  {
    const r = run(atForge(masterPlate, 'f:Skyrim.esm',
                          { made: GOLD, inputs: [{ baseId: IRON_INGOT, count: 1 }] }));
    yes('S10 gold coins named from one ingot are refused to a master smith', refusedPlainly(r));
    yes('S10 and the log names gold, by its form id', r.logs.some(function (l) {
      return l.indexOf('was refused a craft of f at bench') !== -1;
    }));
  }

  // S11: NOT EVEN WITH NOTHING ELSE TO GO ON. A bench the table does not
  //      know, a bench that cannot be read, and an item whose descriptor
  //      cannot be read used to be let through. Refusing them costs nothing.
  {
    [['a bench the table does not know', { benchBase: 'abc:Nowhere.esp' }],
     ['a bench whose base cannot be read', { baseThrows: true }],
     ['a bench whose base reads as nothing', { benchBase: '' }],
     ['an item whose descriptor cannot be read', { descThrows: true }],
     ['an item no row makes', { outDesc: 'nothing:Made.esp' }],
     ['somebody with no profession', {}]].forEach(function (c) {
      const who = c[0] === 'somebody with no profession' ? nobodyYet : masterPlate;
      yes('S11 ' + c[0] + ' is refused with the same line', refusedPlainly(run(atForge(who, STEEL.out, c[1]))));
    });
  }

  // S12: A TEMPER IS REFUSED TO EVERYBODY AND SAYS THE KIT (#1384).
  {
    function aTemper(what, extra) {
      const told = {};
      const r = run(atForge(nobodyYet, STEEL.out, Object.assign({ told: told }, extra)));
      const smithing = run(atForge(masterPlate, STEEL.out, extra));
      yes('S12 ' + what + ' is refused to everybody, a master smith included, and says the kit',
          r.refused && smithing.refused &&
          smithing.spoken.length === 1 && /repair kit/.test(smithing.spoken[0]) &&
          smithing.spoken[0].indexOf('/repair') === -1 && /inventory/.test(smithing.spoken[0]) &&
          Object.keys(told).length === 0 &&
          smithing.logs.some(function (l) { return l.indexOf('was refused a temper') !== -1; }));
      yes('S12 ' + what + ' is not counted as work', r.credited.length === 0 && smithing.credited.length === 0);
    }
    WHEELS.forEach(function (b) { aTemper('tempering at the sharpening wheel ' + b, { benchBase: b }); });
    ARMOUR_TABLES.forEach(function (b) { aTemper('tempering at the armour table ' + b, { benchBase: b }); });
  }

  // S13: THE LINE STILL SPLITS IT. Effects named make it an enchantment, a
  //      runtime id a brew, and neither of those is this refusal.
  {
    const ench = run({ made: PLUGIN_ITEM, bench: 'CraftingEnchantingTable', state: enchanter,
                       effects: [0x1ea6c], benchBase: 'abc:Nowhere.esp' });
    yes('S13 an enchantment, below the line but with its effects named, goes to the enchanting gate',
        !ench.refused && ench.credited[0] === 'bladebinder');
    const brew = run({ made: BREWED, bench: 'AlchemyWorkbench', state: alchemist });
    yes('S13 and a brew still goes to the alchemy gate', !brew.refused && brew.credited[0] === 'physicker');
  }
}

// ---------------------------------------------------------------- structure
{
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  yes('onCraft takes the workbench the fork sends',
      /function \(actorId, craftedItemBaseId, count, recipeId, workbenchId, effects\)/.test(code));
  // One set in each game (#613) is named first and goes on as its recipe.
  yes('and a craft with no recipe goes to the gate',
      /if \(!recipeId && !desc\) \{/.test(code) &&
      /const made = recipelessCraft\(actorId, craftedItemBaseId, workbenchId, effects, inputs\);[\s\S]{0,120}return made;/.test(code));
  yes('the runtime line is what splits made-from-nothing from tempering',
      /0xff000000/.test(code) && /madeFromNothing/.test(code));
  yes('and the output record type is no longer consulted',
      !/RECIPELESS\[kind\]/.test(code));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
