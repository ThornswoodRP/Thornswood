'use strict';
// #4641: a guild trader keeps shop hours. The population policy gives every
// trader, and nobody else, work hours on the server's game clock and a post
// around its home; test-npc-shared-runtime.js holds the runtime to them.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source=fs.readFileSync(path.join(__dirname,'../../game/gamemode.js'),'utf8'),ctx={};
vm.createContext(ctx);
vm.runInContext(source.slice(source.indexOf('// NPC POPULATION POLICY BEGIN'),source.indexOf('// NPC POPULATION POLICY END')),ctx);
let passed=0,failed=0;
function check(name,fn) {
  try {fn();console.log('PASS '+name);passed++;} catch(e) {console.error('FAIL '+name+': '+e.message);failed++;}
}
function configure(role,title,extra) {
  const api=standInEngine({makeProperty(){},setServerMadeNpcPlacements(){},setNpcPlacementExclusions(){},getIdFromDesc:d=>parseInt(d,16),getDescFromId:()=>'1:Skyrim.esm',
    get:(id,key)=>key==='baseDesc'?'a:Skyrim.esm':undefined,set(){},callPapyrusFunction(){}});
  const row=['1:Skyrim.esm','a:Skyrim.esm','3c:Skyrim.esm',[10,20,30],512,360,role,'city',null,4,'shop',0,'nord'];
  if(title) row[13]=title;
  const data=Object.assign({version:1,plugins:['Skyrim.esm'],keep:[row]},extra||{});
  const policy=ctx.createNpcPopulation(api,data,data.plugins);
  return policy.configure(1,{pos:[10,20,30],cellOrWorld:60,isHuman:false});
}
check('a guild trader keeps its post from 8 AM to 8 PM, within 128 units of its home',()=>{
  for(const title of ['Smith','Woodworker','Tailor','Enchanter','Cook','Alchemist']) {
    const policy=configure('trader',title,{merchantRoles:{'1:Skyrim.esm':title}});
    assert.ok(policy,title);
    assert.equal(JSON.stringify(policy.work),JSON.stringify({from:8,to:20,radius:128}),title);
    assert.equal(JSON.stringify(policy.home),JSON.stringify([10,20,30]),'its post is its home');
    assert.equal(policy.leash,512,'its home range is unchanged');
  }
});
check('nobody else has work hours: animals, enemies and the sewer creatures',()=>{
  for(const role of ['animal','enemy','sewer']) {
    const policy=configure(role);
    assert.ok(policy,role);
    assert.equal(policy.work,undefined,role);
  }
});
check('the hours sit inside a day and the post inside every trader\'s home range',()=>{
  const policy=configure('trader','Smith',{merchantRoles:{'1:Skyrim.esm':'Smith'}});
  const w=policy.work;
  assert.ok(w.from>=0 && w.from<24 && w.to>0 && w.to<=24 && w.from!==w.to);
  // 57 traders have a 512 unit range and 3 have 1,536 (game/data/NPC-SPAWNS.csv).
  assert.ok(w.radius>0 && w.radius<512);
});
console.log(passed+' passed, '+failed+' failed');
process.exitCode=failed ? 1 : 0;
