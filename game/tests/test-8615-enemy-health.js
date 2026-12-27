'use strict';
// How many hits a dungeon's enemies take (#8615). Reads the table health in
// game/data/dungeon-tiers.json and works out, with the server's own sum for a
// landed blow, that each kind falls in the hits the designer's tables give
// it. Then it runs the population policy out of game/gamemode.js over a fake
// engine and checks who is given that health and who keeps the record's.
//
//   node game/tests/test-8615-enemy-health.js
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'gamemode.js'),'utf8');
const enemies=JSON.parse(fs.readFileSync(path.join(root,'data','dungeon-tiers.json'),'utf8')).enemies;
let passed=0,failed=0;
function yes(label,ok,saw){ok?passed++:failed++;console.log((ok?'PASS  ':'FAIL  ')+label+(ok||saw===undefined?'':': '+saw));}

const context={Map,Set,Math,Number,JSON,RegExp,Object,Error};vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('// NPC POPULATION POLICY BEGIN'),source.indexOf('// NPC POPULATION POLICY END')),context);

// ---- 1. the table against the designer's tables --------------------------
// One landed blow on an enemy with no armour, at Expert (TES5DamageFormula in
// the fork): the weapon's damage, times 1 + skill x 0.5 / 100, times 0.75. A
// new character's One-Handed is 15, a Nord's 20. Fists have no skill.
const BLOWS=[];
for(const [name,damage] of [['woodcutting axe or pickaxe',5],['iron sword',7],['iron war axe',8],['iron mace',9]])
  for(const skill of [15,20]) BLOWS.push([name+' at '+skill,damage*(1+skill*0.5/100)*0.75]);
const FISTS=4*0.75;
// The designer's tables, and Patrick's word of 22 Dec 2026 on what they leave out.
const ONE={1:[1,1],2:[1,1],3:[1,1],4:[1,1],5:[1,1]};
const WANT={skeleton:ONE,skeever:ONE,other:{1:[1,3],2:[2,4],3:[3,5],4:[4,6],5:[5,8]},
  bandit:{1:[2,4],2:[3,5],3:[4,6],4:[5,8],5:[6,10]}};
for(const kind of Object.keys(WANT)) for(const tier of Object.keys(WANT[kind])) {
  const health=(enemies.health[kind]||{})[tier],[least,most]=WANT[kind][tier];
  const hits=BLOWS.map(([name,blow])=>[name,Math.ceil(health/blow)]);
  const off=hits.filter(([,n])=>!(n>=least && n<=most));
  yes('1 a tier '+tier+' '+kind+' of '+health+' health takes '+(least===most ? least : least+' to '+most)+' hits from every iron weapon, axe and pickaxe',
    off.length===0,JSON.stringify(hits));
}
yes('1 a skeleton and a skeever fall to one punch at every tier',
  ['skeleton','skeever'].every(kind=>Object.values(enemies.health[kind]).every(h=>h<FISTS)));
for(const [tier,want] of [[1,10],[2,20],[3,30],[4,40],[5,50]])
  yes('1 a tier '+tier+' boss takes '+want+' iron sword hits',Math.ceil(enemies.health.boss[tier]/(7*(1+15*0.5/100)*0.75))===want,enemies.health.boss[tier]);

// ---- 2. who is given it ----------------------------------------------------
const EDIDS={a:'EncDraugr05Melee1HHeadM00',b:'EncSkeleton01Melee1H',c:'EncBandit04Melee1HNordM',
  d:'EncFalmer03Melee1H',e:'TreasCorpseDraugr01',f:'EncBandit01Boss1HNordM',
  10:'EncDwarvenCenturion03',11:'EncDwarvenSphere02',12:'EncFrostbiteSpiderGiant',14:'dunLabyrinthianUndeadDragon'};
const row=(id,base,role,habitat,tier,flags,species)=>[id+':Skyrim.esm',base+':Skyrim.esm','5:Skyrim.esm',[0,0,0],100,45,role,habitat,tier,20,'b'+id,flags,species];
const keep=[row('1','a','enemy','dungeon',3,0,'draugr'),row('2','b','enemy','dungeon',1,2,'skeleton'),
  row('3','c','enemy','cave',4,0,'nord'),row('4','d','enemy','dungeon',2,0,'falmer'),row('5','e','enemy','dungeon',2,0,'draugr'),
  row('6','f','enemy','dungeon',4,4,'nord'),row('7','a','enemy','dungeon',1,0,'draugr'),row('8','c','enemy','bandit-camp',null,0,'nord'),
  row('9','a','enemy','dungeon',null,0,'draugr'),row('13','10','enemy','dungeon',2,0,'dwarvencenturion'),
  row('14','11','enemy','dungeon',2,0,'dwarvensphere'),row('15','12','enemy','cave',2,0,'spider'),
  row('16','14','enemy','dungeon',3,0,'undeaddragon')];
const data={version:1,plugins:['Skyrim.esm'],keep};
let stats,tiers;
const api={makeProperty(){},setServerMadeNpcPlacements(){},getIdFromDesc:d=>parseInt(String(d).split(':')[0],16),
  getDescFromId:id=>id.toString(16)+':Skyrim.esm',setNpcServerControlled(){},set(){},
  get:(id,key)=>key==='baseDesc' ? keep.find(r=>parseInt(r[0],16)===id)[1] : undefined,
  lookupEspmRecordById:id=>({record:{id,type:'NPC_',editorId:EDIDS[id.toString(16)]}}),
  setNpcDifficultyTier:(id,n)=>{tiers[id]=n;},setNpcCombatStats:(id,s)=>{stats[id]=s===null ? null : JSON.parse(s);}};
function run(table) {
  stats={};tiers={};
  const policy=context.createNpcPopulation(api,data,data.plugins,null,{health:context.dungeonEnemyHealth(table)});
  for(const r of keep) policy.admit(parseInt(r[0],16),{pos:[0,0,0],cellOrWorld:5,isHuman:false});
}
run(enemies);
const h=enemies.health;
yes('2 a tier 3 draugr of a 500 health base gets the table\'s health, whole',JSON.stringify(stats[1])===JSON.stringify({health:h.other[3]}),JSON.stringify(stats[1]));
yes('2 a tier 1 skeleton waiting in ambush gets it',JSON.stringify(stats[2])===JSON.stringify({health:h.skeleton[1]}),JSON.stringify(stats[2]));
yes('2 a tier 4 bandit, whose race says only Nord, gets it',JSON.stringify(stats[3])===JSON.stringify({health:h.bandit[4]}),JSON.stringify(stats[3]));
yes('2 a kind the tables do not name gets the row for every other kind',JSON.stringify(stats[4])===JSON.stringify({health:h.other[2]}),JSON.stringify(stats[4]));
yes('2 the dead keep theirs',stats[5]===null,JSON.stringify(stats[5]));
yes('2 a boss gets the boss row, whatever its kind',JSON.stringify(stats[6])===JSON.stringify({health:h.boss[4]}),JSON.stringify(stats[6]));
yes('2 a tier 1 draugr gets it too',JSON.stringify(stats[7])===JSON.stringify({health:h.other[1]}),JSON.stringify(stats[7]));
yes('2 a centurion Skyrim did not mark is a boss all the same',JSON.stringify(stats[0x13])===JSON.stringify({health:h.boss[2]}),JSON.stringify(stats[0x13]));
yes('2 a kind no pattern names gets the row for every other kind',JSON.stringify(stats[0x14])===JSON.stringify({health:h.other[2]}),JSON.stringify(stats[0x14]));
yes('2 a giant spider is a spider, not a giant',JSON.stringify(stats[0x15])===JSON.stringify({health:h.other[2]}),JSON.stringify(stats[0x15]));
yes('2 a skeletal dragon Skyrim did not mark has a boss\'s health',JSON.stringify(stats[0x16])===JSON.stringify({health:h.boss[3]}),JSON.stringify(stats[0x16]));
yes('2 a bandit camp is no dungeon tier: the world\'s own rules hold there',stats[8]===null,JSON.stringify(stats[8]));
yes('2 a dungeon with no tier has none',stats[9]===null,JSON.stringify(stats[9]));
yes('2 the tier itself still goes on, for how hard they hit',tiers[1]===3 && tiers[3]===4 && tiers[6]===4,JSON.stringify(tiers));

// ---- 3. a table that is wrong is refused, never half used ------------------
const bad=change=>{const t=JSON.parse(JSON.stringify(enemies));change(t);try{context.dungeonEnemyHealth(t);return '';}catch(error){return error.message;}};
yes('3 a kind the patterns do not know',/which is not one of its kinds/.test(bad(t=>{t.health.dragur=t.health.other;})));
yes('3 a tier past 5, or one left out',/tiers 1 to 5/.test(bad(t=>{t.health.other[6]=40;})) && /tiers 1 to 5/.test(bad(t=>{delete t.health.bandit[1];})));
yes('3 a health that is no number, or none at all',/not 1 to 100000/.test(bad(t=>{t.health.other[2]='15';})) && /not 1 to 100000/.test(bad(t=>{t.health.boss[2]=0;})));
yes('3 no table, no row for every other kind, no boss row',[t=>{delete t.health;},t=>{delete t.health.other;},t=>{delete t.health.boss;}]
  .every(change=>/needs people, kinds and health/.test(bad(change))));

// ---- 4. the server's start hands it over -----------------------------------
const start=source.slice(source.lastIndexOf('// NPC SERVER STARTUP BEGIN'),source.lastIndexOf('// NPC SERVER STARTUP END'));
yes('4 the NPC start gives the policy the table',/health:dungeonEnemyHealth\(globalThis\.__thornswoodDungeonLoot\.TIER_ENEMIES\)/.test(start));
yes('4 a changed table starts the NPCs over, so it reaches who already stands',/TIER_ENEMIES\)\)\.digest/.test(start));

console.log('\n'+passed+' passed, '+failed+' failed');
process.exitCode = failed ? 1 : 0;
