const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('node:assert/strict');
const standInEngine = require('../../tests/stand-in-engine');
const code = fs.readFileSync(path.join(__dirname,'../gamemode/combat-rules.ts'),'utf8');
const defaults = {playerToPlayer:100,playerToNpc:100,npcToPlayer:100,sneakAttack:100};
let persisted, value = {...defaults}, grants=true, writesFail=false, nativeFail=false, calls=0, log=[];
const file = {readFileSync(){if(persisted===undefined)throw Object.assign(Error('absent'),{code:'ENOENT'});return persisted;}};
const mp = standInEngine({getServerSettings(){return {privDir:'test'};},getCombatRuleOverrides(){return {...value};},setCombatRuleOverrides(v){calls++;if(nativeFail)throw Error('Native refused');value={...v};},writeFileWhole(p,t){if(writesFail)throw Error('disk');persisted=t;}});
function boot(native) {
  const ctx={mp:native,require:m=>m==='fs'?file:require(m),console:{log(){}},__thornswoodStaffPermissions:{allows:(pid,key,rank)=>grants&&pid===7&&key==='rules'&&rank==='admin'},__thornswoodStaff:{record(...a){log.push(a);}}};
  vm.runInNewContext(code,ctx);return ctx.__thornswoodCombatRules;
}
const old=boot({});assert.equal(old.view(7),null);assert.equal(old.save(7,'Staff',0,{}).ok,false);
let api=boot(mp);assert.deepEqual(value,defaults);assert.equal(api.view(8),null);
assert.equal(api.save(8,'Other',0,{playerToNpc:70}).ok,false);assert.equal(persisted,undefined);
assert.equal(api.save(7,'Staff',0,{unknown:8}).ok,false);assert.equal(api.save(7,'Staff',0,{sneakAttack:1001}).ok,false);
assert.equal(api.save(7,'Staff',0,{sneakAttack:'99'}).ok,false);assert.deepEqual(value,defaults);
assert.equal(api.save(7,'Staff',0,{playerToNpc:70,sneakAttack:150}).ok,true);assert.equal(value.playerToNpc,70);assert.equal(value.sneakAttack,150);assert.equal(log.length,2);assert.equal(JSON.parse(persisted).revision,1);
assert.equal(api.save(7,'Staff',0,{npcToPlayer:40}).ok,false);assert.equal(value.npcToPlayer,100);
const before=persisted;writesFail=true;assert.equal(api.save(7,'Staff',1,{npcToPlayer:40}).ok,false);assert.equal(value.npcToPlayer,100);assert.equal(persisted,before);writesFail=false;
nativeFail=true;assert.equal(api.save(7,'Staff',1,{npcToPlayer:40}).ok,false);assert.equal(persisted,before);nativeFail=false;
grants=false;assert.equal(api.save(7,'Staff',1,{npcToPlayer:40}).ok,false);assert.equal(api.view(7),null);grants=true;
value={...defaults};api=boot(mp);assert.equal(api.view(7).revision,1);assert.equal(value.playerToNpc,70);
assert.equal(api.save(7,'Staff',1,{playerToNpc:100,sneakAttack:100}).ok,true);assert.deepEqual(value,defaults);assert.equal(JSON.parse(persisted).revision,2);
persisted='{';api=boot(mp);assert.ok(api.view(7).error);assert.equal(api.save(7,'Staff',0,{npcToPlayer:40}).ok,false);assert.equal(persisted,'{');
console.log('PASS native capability, authorization, bounds, stale revision, rollback, reload, reset and corrupt data');
console.log('1 passed, 0 failed');
