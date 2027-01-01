'use strict';
// Real front activation handler + real character owner script. Local critters
// have no remote identity; this fixture models their local script, not a new
// server catch/grant endpoint. Connected Gatherer yield still needs acceptance.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../..');
const front=fs.readFileSync(process.env.FRONT||path.join(root,'game/plugins/thornswood-front.js'),'utf8').replace(/\r/g,'');
const character=fs.readFileSync(path.join(root,'game/gamemode/character.ts'),'utf8').replace(/\r/g,'');
const a=front.indexOf("  sp.on('activate', guard('activate', (e) => {"),b=front.indexOf('\n  }));\n',a);
if(a<0||b<a)throw Error('real activation handler missing');
const ga=front.indexOf('  // LOCAL TORCHBUG GATE BEGIN'),gb=front.indexOf('  // LOCAL TORCHBUG GATE END',ga);
const pickStart=front.indexOf('  function pickedAgain(id) {'),pickEnd=front.indexOf('\n  }\n',pickStart);
if(pickStart<0||pickEnd<pickStart)throw Error('character selection handler missing');
const ca=character.indexOf('  function updateOwnerScript()'),cb=character.indexOf('\n  try {\n    mp.makeProperty',ca);
if(ca<0||cb<ca)throw Error('real owner script missing');
const owner=new Function(character.slice(ca,cb)+'\nreturn updateOwnerScript();')();
let pass=0,fail=0;
function yes(name,ok){console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;}
function rig(){
  const handlers={},first=[],notes=[],logs=[],T={},globals={Thornswood:T},refs=[];
  const chat=[];
  let inTitle=false;
  const base={getFormID:()=>0xc2d3f,getType:()=>24,getName:()=> 'Torchbug'};
  const other={getFormID:()=>0x010c2d3f,getType:()=>24,getName:()=> 'Lever'};
  const cell={getNumRefs:t=>t===24?refs.filter(r=>!r.removed).length:0,getNthRef:(i,t)=>t===24?refs.filter(r=>!r.removed)[i]:null};
  const pc={getFormID:()=>0x14,getParentCell:()=>{
    if(inTitle)throw Error("'ObjectReference.getParentCell' can't be called in this context");
    return cell;
  }};let target=null;
  T.js=line=>chat.push(line);
  const sp={storage: require('../../tests/fixtures/engine-storage')(),on:(event,fn)=>(handlers[event]||(handlers[event]=[])).push(fn),once:(event,fn)=>{if(event==='update')first.push(fn);},
    Game:{getFormFromFile:(id,file)=>id===0xc2d3f&&file==='Skyrim.esm'?base:null,getFormEx:id=>refs.find(r=>r.getFormID()===id&&!r.removed)||null,getPlayer:()=>pc,getCurrentCrosshairRef:()=>target},
    ObjectReference:{from:x=>x&&x.getBaseObject?x:null},Debug:{notification:text=>notes.push(text)},Utility:{wait:()=>({then(){}})}};
  const source=(ga>=0&&gb>ga?front.slice(ga,gb):'')+front.slice(a,b+7);
  new Function('sp','T','globalThis','guard','say','lastLogged',
    source)(sp,T,globals,(_name,fn)=>fn,line=>logs.push(line),{});
  const pickedAgain=new Function('sp','T',front.slice(pickStart,pickEnd+4)+'\nreturn pickedAgain;')(sp,T);
  function fire(event,e){
    if(event==='update')for(const fn of first.splice(0))fn();
    for(const fn of handlers[event]||[])fn(e);
  }
  function make({preblocked=false,unrelated=false,id=0xff004321+refs.length}={}){
    const ref={blocked:preblocked,consumed:false,yield:0,calls:0,getFormID:()=>id,base:unrelated?other:base,
      getBaseObject(){if(this.removed)throw Error('deleted reference');return this.base;},isActivationBlocked(){return this.blocked;},blockActivation(v){this.blocked=v;},
      activate(){this.calls++;if(!this.blocked&&!this.consumed){this.consumed=true;this.yield++;}}};
    refs.push(ref);return ref;
  }
  return {make,notes,logs,fire,globals,T,first,pc,cell,chat,
    pick:id=>{
      inTitle=true;
      try { pickedAgain(id); return true; }
      catch(error){ logs.push(String(error)); return false; }
      finally { inTitle=false; }
    },
    state:classKey=>new Function('ctx','globalThis',owner)({value:{'class':classKey},sp:{printConsole:text=>logs.push(text),browser:{executeJavaScript(){}}}},globals),
    aim:ref=>{target=ref;fire('update');},
    press:ref=>{ref.activate();fire('activate',{target:ref,caster:pc});}};
}
{
  const r=rig(),bug=r.make();r.state('hunter');r.fire('objectLoaded',{object:bug,isLoaded:true});r.press(bug);
  yes('non-Gatherer activation preserves local torchbug and grants nothing',!bug.consumed&&bug.yield===0);
  yes('non-Gatherer receives a useful refusal',r.notes.some(n=>/Gatherer/.test(n)));
}
{
  const r=rig(),bug=r.make();r.fire('objectLoaded',{object:bug,isLoaded:true});r.press(bug);
  yes('unknown character state preserves the torchbug',!bug.consumed&&bug.yield===0);
}
{
  const r=rig(),bug=r.make();r.state('gatherer');r.fire('objectLoaded',{object:bug,isLoaded:true});r.press(bug);
  yes('qualified path is left to one local script activation',bug.consumed&&bug.yield===1&&bug.calls===1&&r.notes.length===0);
}
{
  const r=rig(),lever=r.make({unrelated:true});r.state('hunter');r.fire('objectLoaded',{object:lever,isLoaded:true});r.press(lever);
  yes('unrelated ACTI with same local form number remains unchanged',!lever.blocked&&lever.consumed&&r.notes.length===0);
}
{
  const r=rig(),bug=r.make();r.fire('update');
  yes('already-loaded torchbugs are blocked on the initial frame',bug.blocked);
  r.state('gatherer');yes('Gatherer arrival restores only the gate-owned block',!bug.blocked);
  r.state('hunter');yes('losing Gatherer class protects the same live torchbug',bug.blocked);
  r.state('gatherer');r.T.localCritterGate.selectProfile(1000);r.state('gatherer');
  r.T.localCritterGate.selectProfile(1002);r.fire('update');
  yes('character selection resets stale Gatherer permission',bug.blocked);
  r.state('gatherer');r.T.localCritterGate.selectProfile(1002);
  yes('repeating the same selected profile does not revoke the current class',!bug.blocked);
}
{
  const r=rig(),bug=r.make();
  r.state('gatherer');
  yes('the title-screen pick completes without a Papyrus cell call',
      r.pick(1002)&&r.chat.some(line=>line.includes('rejoinAs(1002')));
  yes('the title screen leaves engine references alone',!bug.blocked);
  r.fire('update');
  yes('the first gameplay update after the pick protects the insect before the class loads',bug.blocked);
}
{
  const r=rig(),bug=r.make({preblocked:true});r.state('hunter');r.state('gatherer');
  yes('a pre-existing activation block is never lifted',bug.blocked);
  r.fire('preLoadGame');yes('load cleanup also preserves a pre-existing block',bug.blocked);
}
{
  const r=rig();r.state('hunter');const bug=r.make();r.aim(bug);
  yes('current-target handling covers an unannounced local ff reference',bug.blocked&&bug.getFormID()>=0xff000000);
  r.fire('preLoadGame');yes('before load restores a gate-owned flag',!bug.blocked);
  r.fire('loadGame');yes('after load starts unknown and protects already-loaded insects',bug.blocked);
  r.state('gatherer');r.state(undefined);yes('missing authoritative class cannot retain Gatherer permission',bug.blocked);
}
{
  const r=rig(),old=r.make(),live=r.make();r.state('hunter');old.removed=true;r.state('gatherer');
  yes('a vanished local reference does not prevent a later valid class update',!live.blocked);
}
{
  const r=rig(),bug=r.make();r.state('hunter');r.fire('objectLoaded',{object:bug,isLoaded:false});
  yes('unloading releases the activation flag owned by this gate',!bug.blocked);
}
{
  const r=rig();r.state('hunter');
  // Same insect, fresh wrapper for each Skyrim event. Last frame's native
  // wrapper is invalid even though the insect is still in the form table.
  const bug=r.make(),old=Proxy.revocable(bug,{});
  r.fire('objectLoaded',{object:old.proxy,isLoaded:true});old.revoke();
  let error;
  try { r.fire('objectLoaded',{object:bug,isLoaded:false}); } catch(e) { error=e; }
  yes('unload uses a fresh wrapper without a native error',!error&&!bug.blocked&&!r.logs.length);
  bug.blocked=true;
  r.fire('cellFullyLoaded',{cell:r.cell});r.state('gatherer');
  yes('the new cell keeps a later block on the same insect',bug.blocked);
}
{
  const r=rig(),gone=r.make();r.state('hunter');gone.removed=true;
  r.fire('objectLoaded',{object:gone,isLoaded:false});
  const replacement=r.make({id:gone.getFormID(),preblocked:true});
  r.pick(1004);r.fire('update');r.state('gatherer');
  yes('a missing form is forgotten on unload before character selection',gone.blocked&&replacement.blocked&&!r.logs.length);
}
{
  const r=rig(),old=r.make();r.state('hunter');old.removed=true;
  const lever=r.make({id:old.getFormID(),preblocked:true,unrelated:true});
  r.fire('objectLoaded',{object:lever,isLoaded:false});
  yes('unload never restores the old wrapper or a replacement activator',old.blocked&&lever.blocked);
}
{
  const r=rig(),changed=r.make(),live=r.make();r.state('hunter');
  const original=changed.base;
  changed.base={getFormID:original.getFormID,getType:()=>29};
  r.fire('objectLoaded',{object:changed,isLoaded:true});
  changed.base=original;r.state('gatherer');r.press(live);
  yes('a change of form type retires ownership without affecting a live catch',changed.blocked&&live.yield===1&&live.calls===1);
}
{
  const r=rig(),gone=r.make();r.state('hunter');gone.removed=true;
  r.fire('objectLoaded',{object:{getFormID:gone.getFormID},isLoaded:false});
  const next=r.make({id:gone.getFormID(),preblocked:true});
  r.state('gatherer');
  yes('an unload with only a form ID retires the block before ID reuse',next.blocked);
}
{
  const r=rig(),bug=r.make();r.state('hunter');
  const block=bug.blockActivation;
  bug.blockActivation=()=>{throw Error('form vanished during cleanup');};
  let error;
  try { r.fire('objectLoaded',{object:bug,isLoaded:false}); } catch(e) { error=e; }
  bug.blockActivation=block;r.state('gatherer');
  yes('an interrupted cleanup forgets ownership before propagating the error',error?.message==='form vanished during cleanup'&&bug.blocked);
}
{
  const r=rig(),bug=r.make();r.fire('cellFullyLoaded',{cell:r.cell});
  yes('a fully loaded cell is scanned even without objectLoaded events',bug.blocked);
}
{
  const draws=[],logs=[],globals={Thornswood:{localCritterClass(){throw Error('fixture delivery failed');}}};
  new Function('ctx','globalThis',owner)({value:{'class':'hunter',panel:{'class':'hunter'}},state:{},
    sp:{printConsole:text=>logs.push(text),browser:{executeJavaScript:text=>draws.push(text)}}},globals);
  yes('failed critter delivery does not swallow the existing character panel',draws.length===1);
  yes('failed critter delivery is visible in the client log',logs.some(line=>line.includes('fixture delivery failed')));
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
