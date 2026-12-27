// test-3165-profession-guides.js
//
// #3165: a guide per profession (Patrick's answer A, 22 Oct): what it makes,
// where its materials come from, how it ranks up. They are a page of Help.
//
//   A  game/ui/thornswood-profession-guides.js is what
//      scripts/dev/Build-ProfessionGuides.js writes today (--check), a step
//      of the content chain (#6193); the front injects it with the other
//      overlays
//   B  the block agrees with what the server runs: each half's count is the
//      recipe book's rows for that half in RECIPES_BY_ID, the ladder is the
//      gamemode's tuning, the benches are BENCH_ACCESS, and the maneuvers are
//      MANEUVERS
//   C  the pages, in a stand-in document: Help has a tab for each
//      profession and sends nothing; in creation the guides come right before
//      Review, and Next and Back reach every step, each waiting for its pick
//   D  the words on every page: no em dash and no banned word
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(...bits) { return fs.readFileSync(path.join(REPO, ...bits), 'utf8').split(CR).join(''); }
const gm = require('../../tests/gamemode-tables.js').joined(read('game', 'gamemode.js'));
const recipes = JSON.parse(read('game', 'data', 'recipes.json'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// ------------------------------------------------------- A. the builder --
const built = cp.spawnSync(process.execPath, [path.join(REPO, 'scripts', 'dev', 'Build-ProfessionGuides.js'), '--check'], { encoding: 'utf8' });
yes('A1 Build-ProfessionGuides.js --check passes (' + (built.stdout + built.stderr).trim() + ')', built.status === 0);
const GB = require(path.join(REPO, 'scripts', 'dev', 'Build-ProfessionGuides.js'));
const guidesFile = read('game', 'ui', 'thornswood-profession-guides.js');
const G = GB.read();
yes('A2 the guides file is LF, one line of facts on window.ThornswoodTables, and it parses',
    !!G && fs.readFileSync(GB.OUT, 'utf8').indexOf(CR) < 0 && guidesFile.split('\n' + GB.PREFIX).length === 2);
const chain = JSON.parse(read('scripts', 'mods', 'content-tables.json'));
yes('A3 a step of the content chain writes it',
    chain.steps.some(function (s) { return s.tool === 'scripts/dev/Build-ProfessionGuides.js' &&
      (s.writes || []).indexOf('game/ui/thornswood-profession-guides.js') >= 0; }));
const front = read('game', 'plugins', 'thornswood-front.js');
yes('A4 the front injects it before the panels that read it', /'thornswood-profession-guides\.js', 'thornswood-skills\.js'/.test(front));
if (!G) { done(); } else {

// ------------------------------------------------- B. against the server --
// The gamemode reads RECIPES_BY_ID from game/gamemode-tables (#5191).
const BOOK = require('../../tests/gamemode-tables.js').inGamemode(gm, 'RECIPES_BY_ID') || {};
const book = {};
Object.keys(BOOK).forEach(function (k) {
  const row = BOOK[k];
  if (!row || !row.half || row.roll) return;
  const h = row.half.toLowerCase();
  book[h] = (book[h] || 0) + 1;
});
const halvesHere = {};
Object.keys(G.professions).forEach(function (p) {
  Object.keys(G.professions[p].halves).forEach(function (h) { halvesHere[h] = G.professions[p].halves[h]; });
});
const mismatched = Object.keys(book).filter(function (h) { return !halvesHere[h] || halvesHere[h].count !== book[h]; })
  .concat(Object.keys(halvesHere).filter(function (h) { return (halvesHere[h].count || 0) !== (book[h] || 0); }));
yes('B1 every half counts exactly the rows the recipe book counts in RECIPES_BY_ID (' + JSON.stringify(book) + ')',
    Object.keys(book).length >= 10 && mismatched.length === 0);
yes('B1 and each half\'s families add up to its count',
    Object.keys(halvesHere).every(function (h) {
      const sum = halvesHere[h].families.reduce(function (n, f) { return n + f[1] + f[2] + f[3] + f[4]; }, 0);
      return sum === halvesHere[h].count;
    }));

const per = /workPerRank: \{ advanced: (\d+), expert: (\d+), master: (\d+) \}/.exec(gm);
yes('B2 the ladder is the gamemode\'s workPerRank (' + JSON.stringify(G.ladder.per) + ')',
    !!per && G.ladder.per.advanced === +per[1] && G.ladder.per.expert === +per[2] && G.ladder.per.master === +per[3]);
yes('B2 the rest a piece costs, the craft floor, the party bonus, the study work and the tool uses are the gamemode\'s',
    G.ladder.rest.novice === 1.5 && G.ladder.rest.master === 0.6 && new RegExp('var CRAFT_REST = ' + G.ladder.craftRest + ';').test(gm) &&
    new RegExp('partyBonus: ' + (G.ladder.party / 100) + ',').test(gm) &&
    new RegExp('study: \\{ perSpell: ' + G.ladder.perSpell + ', perRank: ' + G.ladder.perRank + ' \\}').test(gm) &&
    new RegExp('\\nconst TOOL_USES = ' + G.ladder.toolUses + ';').test(gm));

const ACCESS = JSON.parse(/const BENCH_ACCESS = (\{.*\});/.exec(gm)[1]);
const BUILD = require(path.join(REPO, 'scripts', 'dev', 'Build-ProfessionGuides.js'));
const benchMiss = [];
// A class's own row (#4675: a Hunter grinds bone meal at the grain mill) is
// the class's work, not a profession half's, so it is on no half's page.
const CLASS_WORK = recipes.classWork || {};
const classOf = {};
Object.keys(CLASS_WORK).forEach(function (k) { classOf[CLASS_WORK[k].cls] = true; });
Object.keys(ACCESS).forEach(function (id) {
  const bench = ACCESS[id];
  if (bench.shut) return;
  Object.keys(bench.halves || {}).forEach(function (h) {
    if (classOf[h] && !halvesHere[h]) return;
    const words = BUILD.BENCH_WORDS[bench.name];
    const got = (halvesHere[h] && halvesHere[h].benches) || [];
    if (!got.some(function (x) { return x[0] === words; })) benchMiss.push(h + ' ' + bench.name);
  });
});
yes('B3 every bench BENCH_ACCESS opens for a half is on that half\'s page (' + benchMiss.join(', ') + ')', benchMiss.length === 0);
yes('B3 the Skyforge reads at Advanced for a Platewright, and the forge from Novice',
    JSON.stringify(halvesHere.platewright.benches).indexOf('["Skyforge","advanced"]') >= 0 &&
    JSON.stringify(halvesHere.platewright.benches).indexOf('["Forge","novice"]') >= 0);

const bul = halvesHere.bulwark.maneuvers || [], ber = halvesHere.berserker.maneuvers || [];
yes('B4 a warrior\'s maneuvers are MANEUVERS, four a half in rank order (' + bul.map(function (x) { return x[0]; }).concat(ber.map(function (x) { return x[0]; })).join(', ') + ')',
    bul.map(function (x) { return x[0]; }).join() === 'Set,Plant,Cover,Wall' && ber.map(function (x) { return x[0]; }).join() === 'Rush,Heavy,Break,Wreck' &&
    /set: +\{ name: 'Set', +half: 'bulwark', +rank: 'novice', +stamina: 15, cooldown: 45,/.test(gm) &&
    bul[0][2] === 15 && bul[0][3] === 45);

const iron = G.professions.smith.materials.filter(function (x) { return x[0] === 'Iron Ingot'; })[0];
yes('B6 a Smith\'s Iron Ingot is smelted at the smelter from Iron Ore, a Miner\'s at Novice, with the mines that hold it (' + JSON.stringify(iron) + ')',
    !!iron && iron[2] === 'miner' && iron[3] === 'novice' && iron[4] === 'Smelter' && iron[5].join() === 'Iron Ore' &&
    iron[6].length === 3 && iron[6].indexOf('Halted Stream Camp') >= 0);
// Dungeon tiers can repeat the same mine. Count destinations, including
// those behind the guide's "more", rather than tier instances (#7731).
const mineList = require('../data/mine-buildings.json').buildings;
for (const page of Object.values(G.professions)) {
  for (const row of page.materials) {
    if (row[2] !== 'miner' || !row[6].length || row[5].length > 1) continue;
    const names = new Set(Object.values(mineList)
      .filter(b => b.ores[row[5][0] || row[0]]).map(b => b.name));
    yes('B6 distinct mining destinations for ' + row[0],
        new Set(row[6]).size === row[6].length && row[6].every(n => names.has(n)) &&
        row[6].length + row[7] === names.size);
  }
}
const fat = G.professions.tailor.materials.filter(function (x) { return x[0] === 'Troll Fat'; })[0];
yes('B6 a Tailor\'s Troll Fat names kinds of troll and no troll with a name of its own (' + JSON.stringify(fat) + ')',
    !!fat && fat[2] === 'hunter' && fat[6].length > 0 && fat[6].every(function (n) { return /Troll/.test(n); }));

// ---------------------------------------------------------- C. the pages --
// The guides are a page of Help on the Esc menu, and creation has a shorter one before Review.
const m = require('../../tests/fixtures/esc-pages')(['profession-guides', 'help']);
const who = require('../../tests/fixtures/esc-character');
const pages = [];
m.feed(who(Date.now()));
m.open('help');
const before = m.lines.length;
yes('C1 Help has the guides', m.press('Profession guides'));
const chip = function () { return m.all('button[data-guide]'); };
yes('C1 with a tab for each of the eight professions, one of them open',
    chip().length === 8 && chip().filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; }).length === 1);
function guide(name) { m.press(name); const t = m.text(); pages.push(t); return t; }
let text = guide('Smith');
yes('C2 a Smith reads what each half makes and the benches it works at', /PlatewrightForge.*Skyforge.*Body armour.*Edgewright/.test(text));
yes('C2 where the materials come from, Iron Ingot with the smelter and the Miner', /Iron IngotMinerNoviceSmelter, from Iron Ore/.test(text));
yes('C2 and the work each rank takes', /Advanced100Expert250Master600/.test(text));
text = guide('Warrior');
yes('C4 a Warrior reads the maneuvers, by half and rank', /SetBulwarkNovice1545 s/.test(text) && /WreckBerserkerMaster/.test(text));
yes('C4 a Mage counts each school\'s spells', /Destruction.*\d+ spells/.test(guide('Mage')));
yes('C4 an Alchemist reads the alchemy lab', /BlightbrewerAlchemy lab/.test(guide('Alchemist')));
['Cook', 'Enchanter', 'Tailor', 'Woodworker'].forEach(guide);
yes('C5 nothing on any tab was sent to the server', m.lines.length === before && !m.told.some(function (t) { return /pick/.test(t); }));
m.menu.close();

// Somebody new: the guides are a step of creation, right before Review, and every step is reached by Next.
const fresh = who.creating(Date.now());
m.feed(fresh);
m.win.thornswoodSkills.open();
const c = m.creation();
yes('C6 creation opens on Profession, with the guides right before Review and no Starting Location step (' + c.steps().join(', ') + ')',
    c.at() === 'Profession' && c.steps().join('|') === 'Profession|Class|Skill tree|Profession guides|Review');
const sends = function () { return m.told.filter(function (t) { return /skills:(pick|closed)/.test(t); }).length; };
yes('C7 the first step has no Back and waits for a profession', !c.foot.button('Back') && c.foot.button('Next').disabled && /Profession needed/.test(c.foot.text()));
c.content.press(/^Choose later/);
yes('C7 Choose later lights Next and sends no pick', !c.foot.button('Next').disabled && sends() === 0 && m.lines.some(function (l) { return /^\/pick marks .*"later":\["profession"\]/.test(l); }));
m.win.thornswoodCreation.close(); m.win.thornswoodSkills.close();
yes('C7 nothing closes the panel on an unfinished character', c.up() && sends() === 0);
c.foot.press('Next');
yes('C7 Next reaches Class and waits again', c.at() === 'Class' && c.foot.button('Next').disabled);
c.content.press(/^Choose later/);
c.foot.press('Next');
yes('C7 the skill tree waits for its points', c.at() === 'Skill tree' && c.foot.button('Next').disabled && /5 skill points to place/.test(c.foot.text()));
fresh.points = 0;
m.feed(fresh);
c.foot.press('Next');
pages.push(c.content.text());
yes('C6 the guides are read and wait for nothing', c.at() === 'Profession guides' && !c.foot.button('Next').disabled && c.content.press('Cook') && /HearthcookDinners/.test(c.content.text()));
c.foot.press('Next');
yes('C7 Review has the walk to the doors in place of Next', c.at() === 'Review' && !c.foot.button('Next') && !!c.foot.button('Go to the doors'));
const backward = [c.at()];
while (c.foot.press('Back')) { backward.push(c.at()); }
yes('C7 Back visits the same steps in reverse and ends on Profession', backward.join('|') === c.steps().reverse().join('|'));
c.content.press(/^Mage/);
yes('C8 a Mage waits for two schools, and has the Spells step', c.foot.button('Next').disabled && c.steps()[1] === 'Spells');
c.content.press(/^Destruction/);
yes('C8 one school is not enough', c.foot.button('Next').disabled);
c.content.press(/^Restoration/);
c.foot.press('Next');
yes('C8 two are, and Next reaches Spells', c.at() === 'Spells');
c.foot.press('Back');
c.content.press(/^Choose later/);
yes('C8 choosing later takes the Spells step away', c.steps().indexOf('Spells') < 0 && !c.foot.button('Next').disabled);

// ---------------------------------------------------------- D. the words --
const words = pages.join('\n');
yes('D1 no em dash on any page', words.indexOf('—') < 0 && !/&mdash;/.test(words));
yes('D1 no banned word on any page', !/\bplayers?\b/i.test(words));
yes('D1 nothing undefined on any page', !/undefined|NaN/.test(words));
done();
}
