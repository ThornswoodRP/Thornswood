'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const front=fs.readFileSync(path.join(__dirname,'../plugins/thornswood-front.js'),'utf8');
const block=front.split('// >>> quest destination: begin >>>')[1].split('// <<< quest destination: end <<<')[0];
let now=1000,world='3c:Skyrim.esm',menu=false,focused=false,nativeResult='pending';
const methods=[],page=[],handlers={},logs=[];
function reference(){return {setDisplayName:n=>methods.push(['name',n]),setPosition:(...p)=>{methods.push(['position',...p]);return Promise.resolve();},addToMap:v=>methods.push(['add',v]),disable:()=>methods.push(['disable']),delete:()=>methods.push(['delete'])};}
const pc={getWorldSpace:()=>({getFormID:()=>1}),getParentCell:()=>null,placeAtMe:()=>{methods.push(['place',world]);return reference();},getPositionX:()=>0,getPositionY:()=>0,getPositionZ:()=>0,getAngleZ:()=>0};
const box={PROFILE:41,MAP_MARKER_BASE:16,Date:{now:()=>now},guard:(_n,f)=>f,T:{js:s=>page.push(s)},anyClaim:()=>focused,busyMenuOpen:()=>menu?'MapMenu':'',busyMenuOpenNow:()=>menu?'MapMenu':'',mapDesc:()=>world,log:(...a)=>logs.push(a),note:()=>{},sp:{browser:{isFocused:()=>focused},Game:{getPlayer:()=>pc,getFormFromFile:()=>({getFormID:()=>60}),getFormEx:()=>({})},Form:{from:x=>x},Input:{getMappedKey:()=>51,tapKey:()=>{methods.push(['tap']);}},Ui:{isMenuOpen:()=>menu},TESModPlatform:{closeMenu:()=>{menu=false;}},centerWorldMap:(...v)=>{methods.push(['center',...v]);return nativeResult;},on:(n,f)=>{handlers[n]=f;}}};
vm.createContext(box);vm.runInContext(block+'\nthis.place=placeQuestMarker;this.tick=tickQuestMarker;',box);
const target={title:'Hidden stock',cell:'800:Dragonborn.esm',pos:[15,22,3],map:{world:'800:Dragonborn.esm',pos:[15,22,3],name:'Solstheim',landmarks:[]},openMap:true};
let passes=0;
function yes(label,cond){assert.ok(cond,label);passes++;console.log('PASS '+label);}
function tick(){now+=300;box.tick();}
(async()=>{
  box.place(JSON.stringify(target));
  yes('browser message queues without calling native',methods.length===0);
  tick();tick();
  yes('other world goes to recorded diagram without native map or a local reference',page.some(s=>s.includes('showDestinationMap')&&s.includes('Solstheim'))&&methods.length===0);
  world=target.cell;tick();await Promise.resolve();await new Promise(resolve=>setImmediate(resolve));tick();
  yes('crossing into destination world creates an ephemeral marker with fast travel off',methods.some(m=>m[0]==='place'&&m[1]===world)&&methods.some(m=>m[0]==='add'&&m[1]===false));
  world='3c:Skyrim.esm';tick();
  yes('moving out removes the local reference',methods.some(m=>m[0]==='delete'));
  world=target.cell;box.place(JSON.stringify(target));focused=true;tick();
  yes('focused browser blocks native map opening',!methods.some(m=>m[0]==='tap'));
  focused=false;tick();menu=true;nativeResult='centered';tick();
  yes('native map uses the requested coordinate and real world id',methods.some(m=>m.join(',')==='center,60,15,22'));
  box.PROFILE=42;tick();
  yes('profile switch clears the bearing and diagram',page.slice(-3).some(s=>s.includes('closeDestinationMap'))&&page[page.length-1].includes('setQuestMarks([])'));
  methods.length=0;box.place(JSON.stringify({...target,pos:[Infinity,2,3]}));tick();
  yes('invalid source coordinate does not invoke native',methods.length===0);
  handlers.loadGame();yes('load drops old location and closes diagram',page.slice(-2).some(s=>s.includes('closeDestinationMap')));
  console.log(passes+' passed, 0 failed');
})().catch(e=>{console.error(e);process.exitCode=1;});
