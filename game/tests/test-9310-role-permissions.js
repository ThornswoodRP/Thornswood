const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source=fs.readFileSync(require('node:path').join(__dirname,'../gamemode/staff-permissions.ts'),'utf8');
let disk=null, failWrite=false, facts={1:{roles:['Owner']},2:{roles:['Moderator']},3:{roles:['Moderator','Developer']},4:{roles:[]}};
const config={thornswoodPlaytesters:[4]};
let catalog=[{name:'Owner',tier:'admin',council:true},{name:'Moderator',tier:'staff',council:false},{name:'Developer',tier:'admin',council:false}];
let passes=new Set([1,2,3,4]);
function boot(){
  const context=vm.createContext({console:{log(){}},require(name){
    if(name==='path')return require('node:path');
    return {readFileSync(){if(disk===null){const e=new Error();e.code='ENOENT';throw e;}return disk;}};
  },mp:standInEngine({getServerSettings:()=>config,writeFileWhole(path,data){if(failWrite)throw Error('disk error');disk=data;}}),
  __thornswoodRoleCatalog:()=>catalog,__thornswoodPassTrusts:pid=>passes.has(pid),
  __thornswoodPermissionRoleFacts:pid=>passes.has(pid)?facts[pid]:null,
  __thornswoodPermissionAccountFacts:account=>facts[Number(account)],
  __thornswoodCommandRoles:{staff:pid=>pid<=3,admin:pid=>[1,3].includes(pid),playtester:pid=>pid<=4}});
  vm.runInContext(source,context);
  return context.__thornswoodStaffPermissions;
}
let api=boot();
assert(api.council(1));assert(!api.council(2));
assert.equal(api.forCommand('/staffworld',['/staffworld','npcs','save']),'rules');
assert.equal(api.forCommand('/staffworld',['/staffworld','spawns','goto']),'world');
assert.equal(api.forCommand('/staffworld',['/staffworld','time','view']),'world');
assert(api.allows(2,'movement','staff'));assert(!api.allows(2,'trade','admin'));
assert(api.allows(4,'items','playtester'));assert(!api.allows(4,'items','staff'));
assert(!api.save(2,0,[['Moderator','movement',false]]).ok);
assert(!api.save(1,0,[['Owner','movement',false]]).ok);
assert(!api.save(1,0,[['Moderator','unknown',true]]).ok);
assert(api.save(1,0,[['Moderator','movement',false],['Moderator','trade',true]]).ok);
assert(!api.allows(2,'movement','staff'));
assert(api.allows(3,'movement','staff'));
assert(api.allows(2,'trade','admin'));
assert(!api.siteAllows('2','movement','staff'));
assert(api.siteAllows('2','trade','admin'));
assert(!api.save(1,0,[['Moderator','movement',true]]).ok);
api=boot();assert.equal(api.view(1).revision,1);assert(!api.allows(2,'movement','staff'));
failWrite=true;assert(!api.save(1,1,[['Moderator','movement',null]]).ok);assert(!api.allows(2,'movement','staff'));
failWrite=false;assert(api.save(1,1,[['Moderator','movement',null]]).ok);assert(api.allows(2,'movement','staff'));
passes.delete(2);assert(!api.allows(2,'movement','staff'));passes.add(2);
delete facts[2];assert(!api.allows(2,'trade','admin'));assert(!api.siteAllows('2','trade','admin'));
// Copy is a Main-only authenticated saved transaction. The account must
// be fresh Council, the target revision exact, and a replay returns the same receipt.
const beforeCopy=api.view(1).revision;
const proposal={id:'copy_request_001',byId:'10001',sourceRevision:8,expectedRevision:beforeCopy,
  expiresAt:Date.now()+60000,overrides:{Moderator:{movement:false}}};
facts[10001]={roles:['Owner']};
assert(!api.copyFromDev({...proposal,byId:'10002'}).ok);
assert(!api.copyFromDev({...proposal,expectedRevision:beforeCopy-1}).ok);
assert(!api.copyFromDev({...proposal,expiresAt:Date.now()-1}).ok);
assert(!api.copyFromDev({...proposal,overrides:{Owner:{movement:false}}}).ok);
failWrite=true;assert(!api.copyFromDev(proposal).ok);failWrite=false;
const result=api.copyFromDev(proposal);assert(result.ok);assert.equal(result.revision,beforeCopy+1);
api=boot();assert.deepEqual(JSON.parse(JSON.stringify(api.copyFromDev(proposal))),JSON.parse(JSON.stringify(result)));
assert(!api.copyFromDev({...proposal,id:'copy_request_002'}).ok);
config.thornswoodServer='dev';assert(!api.copyFromDev({...proposal,id:'copy_request_003',expectedRevision:result.revision}).ok);
config.thornswoodServer='main';
catalog=[];assert(api.siteActive());assert(!api.allows(3,'movement','staff'));
disk='not json';api=boot();assert(api.siteActive());assert(!api.allows(3,'movement','staff'));assert.equal(api.snapshot().version,0);
console.log('PASS role permissions: Council-only changes, revision, persistence, role union, grants, revocation, proof, stale membership, failure closed');
console.log('1 passed, 0 failed');
