'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const source = fs.readFileSync(path.join(__dirname,'../gamemode/player-base-rules.ts'),'utf8');
const descriptor = '13746:Skyrim.esm';
function rig(files = {}, options = {}) {
  let overrides = [], writes = 0, refreshes = [], audits = [], authorized = true;
  const original = {health:100,stamina:100,magicka:100,healRate:.7,staminaRate:5,magickaRate:3};
  const box = {console:{log(){}}, require(name){
    if (name !== 'fs') return require(name);
    return {readFileSync(file){if (!(file in files)) throw Object.assign(Error('absent'),{code:'ENOENT'});return files[file];}};
  }, __thornswoodStaffPermissions:{allows(pid,key,tier){return authorized && pid===1 && key==='rules' && tier==='admin';}},
  __thornswoodStaff:{record(...args){audits.push(args);}},__thornswoodCharacter:{refreshPlayerBase(id){refreshes.push(id);}},mp:standInEngine({
    getServerSettings(){return {privDir:'dev-private'};}, get(id,key){return id===0 && key==='onlinePlayers'?[11,12]:null;},
    getPlayerBaseCatalog(){const global=overrides.find(r=>r.desc==='*')?.value||{};const own=overrides.find(r=>r.desc===descriptor)?.value||{};return {global,races:[{desc:descriptor,editorId:'NordRace',original,value:{...original,...global,...own},overrides:own}]};},
    setPlayerBaseOverrides(rows){if(options.nativeFail)throw Error('native refused');overrides=JSON.parse(JSON.stringify(rows));},
    writeFileWhole(file,contents){if(options.diskFail)throw Error('disk full');files[file]=contents;writes++;}
  })};
  if(options.oldEngine) delete box.mp.setPlayerBaseOverrides;
  if(options.movementNative) box.mp.supportsPlayerBaseMovement=()=>true;
  if(options.movementClient) box.__thornswoodCharacter.supportsPlayerBaseMovement=true;
  vm.createContext(box);vm.runInContext(source,box);
  return { rules:box.__thornswoodPlayerBaseRules,files,refreshes,audits,options,stats:()=>({overrides,writes}),revoke(){authorized=false;} };
}
const a=rig();
assert.equal(a.rules.view(2),null);
assert.equal(a.rules.view(1).revision,0);
assert.equal(a.rules.save(2,'staff',0,[['*','health',120]]).ok,false);
assert.equal(a.rules.save(1,'staff',0,[['*','health',120],[descriptor,'health',140],[descriptor,'healRate',0]]).ok,true);
assert.equal(a.rules.view(1).races[0].value.health,140);
assert.equal(a.rules.view(1).races[0].value.healRate,0);
assert.deepEqual(a.refreshes,[11,12]);assert.equal(a.audits.length,3);
assert.equal(a.stats().writes,1);
assert.equal(a.rules.save(1,'staff',0,[['*','health',150]]).ok,false);
for(const edit of [[['*','health',0]],[['*','stamina',Infinity]],[['*','healRate',101]],[[descriptor,'speedMult',50]],[['bad:Skyrim.esm','health',120]],[['*','health',2],['*','health',3]]]){
  assert.equal(a.rules.save(1,'staff',1,edit).ok,false);
}
assert.equal(a.stats().writes,1);
const restarted=rig(a.files);
assert.equal(restarted.rules.view(1).revision,1);
assert.equal(restarted.rules.view(1).races[0].value.health,140);
assert.equal(restarted.rules.save(1,'staff',1,[[descriptor,'health',null]]).ok,true);
assert.equal(restarted.rules.view(1).races[0].value.health,120);
restarted.options.diskFail=true;
assert.equal(restarted.rules.save(1,'staff',2,[['*','health',200]]).ok,false);
assert.equal(restarted.rules.view(1).races[0].value.health,120);
assert.equal(restarted.rules.view(1).revision,2);
restarted.options.diskFail=false;restarted.options.nativeFail=true;
assert.equal(restarted.rules.save(1,'staff',2,[['*','health',200]]).ok,false);
assert.equal(restarted.rules.view(1).revision,2);
restarted.revoke();assert.equal(restarted.rules.view(1),null);
assert.equal(restarted.rules.save(1,'staff',2,[['*','health',200]]).ok,false);
const old=rig({}, {oldEngine:true});assert.equal(old.rules.view(1),null);assert.equal(old.rules.save(1,'staff',0,[['*','health',200]]).ok,false);
const broken=rig({[path.join('dev-private','player-base-rules.json')]:'corrupt'});
assert.match(broken.rules.view(1).error,/disabled/);assert.equal(broken.rules.save(1,'staff',0,[['*','health',200]]).ok,false);
const movement=rig({}, {movementNative:true,movementClient:true});
assert.equal(movement.rules.save(1,'staff',0,[['*','carryWeight',300],['*','speedMult',105]]).ok,true);
assert.equal(movement.rules.view(1).global.carryWeight,300);
const mixed=rig({}, {movementNative:true});
assert.equal(mixed.rules.save(1,'staff',0,[['*','carryWeight',300]]).ok,false);
assert.equal(mixed.rules.view(1).fields.length,6);
console.log('PASS Player base role checks, native values, revision, bounds, persistence, inherited defaults, atomic failure rollback and version fence');
console.log('1 passed, 0 failed');
