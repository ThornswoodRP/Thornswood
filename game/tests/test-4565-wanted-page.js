'use strict';
// #4565: wanted posters on the actual board page and front bridge. Local checks only; the
// server checks the kind, the bounty, who confirms and who takes down again
// (tests/test-4565-wanted-posters.js).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const makePage=require('../../tests/fixtures/panel-page'),root=path.join(__dirname,'../..');
let pass=0,fail=0;function test(name,fn){try{fn();pass++;console.log('PASS '+name);}catch(e){fail++;console.log('FAIL '+name+': '+e.message);}}
function wantedRow(over){return Object.assign({n:4,at:5,job:true,letter:false,haul:false,wanted:true,name:'Alice',title:'Wanted: Hjalti',
  reward:75,text:'Took three horses.',taken:'Bob',mine:false,held:false},over||{});}
function rig(board){
 const p=makePage();p.win.crypto={getRandomValues:a=>require('node:crypto').randomFillSync(a)};
 for(const f of ['bridge','board'])p.run(f,fs.readFileSync(path.join(root,'game/ui/thornswood-'+f+'.js'),'utf8'));
 p.state={me:1000,boardSubmissions:{owner:{profileId:1000,actorDesc:'wanted-fixture',runtime:'1'},results:[]},
  board:Object.assign({hold:'whiterun',where:'Whiterun',here:true,x:1,y:2,z:3,wall:[wantedRow()],jobs:[],dests:[],arrivals:[],submit:[],
   pack:[],parcelPayMin:15,guard:false,bountyGuard:false,steward:false},board||{})};
 p.api=p.win.thornswoodBoard;p.api.setData(JSON.parse(JSON.stringify(p.state)));p.api.open();
 p.press=b=>{assert(b,'control exists');const e=p.fire(b,'click','');if(!e.defaultPrevented&&b.onclick)b.onclick.call(b,e);};
 p.buttons=(verb)=>Array.from(p.doc.querySelectorAll('[data-do="'+verb+'"]'));
 p.labels=()=>Array.from(p.doc.querySelectorAll('button')).map(b=>b.textContent);
 return p;
}
function type(p,id,value){const f=p.doc.getElementById('ts-board-'+id);assert(f,'field '+id);f.value=value;p.fire(f,'input','');}
const read=p=>p.press(p.doc.querySelector('[data-read="w4"]'));
{
 const p=rig();
 test('a wanted poster reads as WANTED with its reward on the wall',()=>{const t=p.doc.querySelector('[data-read="w4"]').textContent;assert(/WANTED/.test(t)&&/75 gold/.test(t));});
 read(p);
 test('nobody but a guard is offered Settled or Take it down on it',()=>{
  assert(!p.labels().includes('Settled'));assert.equal(p.buttons('unpin').length,0);assert.equal(p.buttons('paid').length,0);assert.equal(p.buttons('reopen').length,0);});
 test('and nobody but a guard is offered Post a bounty',()=>assert.equal(p.doc.querySelector('[data-section="wanted"]'),null));
}
{
 const p=rig({wall:[wantedRow({mine:true})]});read(p);
 test('the one who put it up gets neither Settled nor Take it down on it',()=>{
  assert.equal(p.buttons('paid').length,0);assert.equal(p.buttons('unpin').length,0);});
}
{
 const p=rig({guard:true,bountyGuard:true});read(p);
 test('a guard of the hold gets Settled, Put it back up and Take it down on a taken poster',()=>{
  assert(p.labels().includes('Settled'));assert.equal(p.buttons('reopen').length,1);assert.equal(p.buttons('unpin').length,1);});
 p.press(p.buttons('paid')[0]);
 test('and Settled sends the line that closes it',()=>assert.equal(p.sent[p.sent.length-1],'/job done 4'));
 read(p);p.press(p.buttons('reopen')[0]);
 test('and Put it back up names the board, the paper and when it went up',()=>assert.equal(p.sent[p.sent.length-1],'/board reopen whiterun 4 5'));
 p.press(p.doc.querySelector('[data-section="bounties"]'));
 test('Taken bounties lists it with who has it',()=>assert(/Bob/.test(p.doc.querySelector('.sheet').textContent)));
}
{
 const p=rig({guard:true,bountyGuard:true,wall:[wantedRow({held:true})]});read(p);
 test('a guard who took it is offered no Settled on it',()=>assert(!p.labels().includes('Settled')));
}
{
 const p=rig({guard:true,bountyGuard:false});read(p);
 test('the Jarl gets Take it down and no Settled',()=>{
  assert.equal(p.buttons('unpin').length,1);assert(!p.labels().includes('Settled'));});
}
{
 const p=rig({guard:true,bountyGuard:true,wall:[wantedRow({taken:''})]});read(p);
 test('nothing to settle before anybody has taken it',()=>assert(!p.labels().includes('Settled')));
}
{
 const p=rig({wall:[],guard:true});
 const wanted=p.doc.querySelector('[data-section="wanted"]');
 test('a guard is offered Post a bounty',()=>assert(wanted&&/Post a bounty/.test(wanted.textContent)));
 p.press(wanted);
 test('and it asks for the reward to write on it',()=>assert(/Reward written on it/.test(p.doc.querySelector('.sheet').textContent)));
 type(p,'title','Hjalti');type(p,'text','Took three horses.');type(p,'reward','');
 const before=p.sent.length;
 p.press(p.buttons('send')[0]);
 test('a reward left blank sends nothing, and says why',()=>{assert.equal(p.sent.length,before);
  assert(/A reward is a whole number of gold/.test(p.doc.getElementById('ts-board-said').textContent));});
 type(p,'reward','75');type(p,'alive','');
 p.press(p.buttons('send')[0]);
 test('a filled poster sends one post: the kind, the reward, who, the words, the board and whether alive',()=>{
  const line=p.sent[p.sent.length-1];assert(line.startsWith('/board-post-v1 '));
  assert.deepEqual(JSON.parse(line.slice('/board-post-v1 '.length)),['wanted',75,'Hjalti','Took three horses.','whiterun',false]);});
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
