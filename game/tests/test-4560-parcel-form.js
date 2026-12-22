'use strict';
// #4560: Send a parcel on the actual board page and front bridge. Local checks only;
// the server checks the stack, the count and the pay again (tests/test-4560-parcels.js).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const makePage=require('../../tests/fixtures/panel-page'),root=path.join(__dirname,'../..');
let pass=0,fail=0;function test(name,fn){try{fn();pass++;console.log('PASS '+name);}catch(e){fail++;console.log('FAIL '+name+': '+e.message);}}
const DAGGER=0x1397e;
function rig(pack,friends){
 const p=makePage();p.win.crypto={getRandomValues:a=>require('node:crypto').randomFillSync(a)};for(const f of ['bridge','board'])p.run(f,fs.readFileSync(f==='board'&&process.env.BOARD_UI||path.join(root,'game/ui/thornswood-'+f+'.js'),'utf8'));
 p.state={me:1000,boardSubmissions:{owner:{profileId:1000,actorDesc:'parcel-fixture',runtime:'1'},results:[]},board:{hold:'windhelm',where:'Windhelm',here:true,x:1,y:2,z:3,
  wall:[{n:3,at:5,job:true,letter:true,parcel:true,name:'Brenna',title:'',reward:0,text:'A sealed parcel for Lydia',taken:'',mine:false,held:false,haul:false}],
  jobs:[],dests:[{hold:'whiterun',where:'Whiterun'}],arrivals:[],submit:[],
  pack:pack===undefined?[{slot:1,baseId:DAGGER,what:'Iron Dagger',count:2}]:pack,parcelPayMin:15,
  // The sender's friends, whom a parcel can be for (#4834).
  letterTo:friends===undefined?[{pid:2002,name:'Lydia "Red" Stone'}]:friends}};
 p.api=p.win.thornswoodBoard;p.field=id=>p.doc.getElementById('ts-board-'+id);
 p.prepare=()=>{for(const field of p.doc.querySelectorAll('input,select,textarea'))if(!field.setCustomValidity){
  field.validationMessage='';field.validity={customError:false};field.reports=0;
  field.setCustomValidity=text=>{field.validationMessage=String(text);field.validity.customError=!!text;};
  field.reportValidity=()=>{field.reports++;return !field.validity.customError;};
 }};
 p.feed=()=>{p.api.setData(JSON.parse(JSON.stringify(p.state)));p.prepare();};p.feed();p.api.open();p.prepare();
 p.press=button=>{assert(button,'current control exists');button.focus();const e=p.fire(button,'click','');if(!e.defaultPrevented&&button.onclick)button.onclick.call(button,e);p.prepare();};
 p.button=()=>p.doc.querySelector('[data-do="parcel"]');
 p.fill=()=>{if(!p.field('p-to'))return;p.field('p-to').value='2002';p.field('p-item').value='1:'+DAGGER;p.field('p-count').value='2';
  p.field('p-letter').value='For the road.';p.field('p-pay').value=' 25 ';};
 p.feed();p.open=()=>p.press(p.doc.querySelector('[data-section="parcel"]'));p.open();p.fill();
 return p;
}
function packets(lines){return lines.map(line=>{assert(line.startsWith('/board-submit-v1 '));const p=JSON.parse(line.slice('/board-submit-v1 '.length));assert.match(p[1],/^[0-9a-f]{32}$/);assert.deepEqual(p[3],[1000,'parcel-fixture','1']);return[p[0],p[2],...p.slice(4)];});}
{
 const p=rig();
 test('the board offers Send a parcel with the pack\'s stacks and the server\'s least pay',()=>{
  assert(p.button());assert(/Iron Dagger \(2\)/.test(p.field('p-item').textContent));assert.equal(p.field('p-pay').getAttribute('placeholder'),'15');});
 p.press(p.button());
 test('a filled parcel sends one private submission: who, the words, the pay, the slot, its base and how many',()=>
  assert.deepEqual(packets(p.sent),[['parcel','windhelm','2002','For the road.','25','1',String(DAGGER),'2']]));
 test('who it is for is a pick of the sender\'s friends, by profile (#4834)',()=>{const pick=p.field('p-to');
  assert(pick&&pick.tagName==='SELECT');assert(/<option value="2002">Lydia (&quot;|")Red(&quot;|") Stone<\/option>/.test(pick.innerHTML));});
}
{
 const p=rig(undefined,[]);
 test('with no friends there is nothing to send it with, and it says so',()=>{assert.equal(p.button(),null);
  assert(/no friends to write to yet/.test(p.doc.body.textContent));});
}
{
 const p=rig();p.field('p-count').value='';p.press(p.button());
 test('how many left blank is one',()=>assert.deepEqual(packets(p.sent)[0].slice(-1),['1']));
}
for(const id of ['p-to','p-letter','p-pay'])for(const blank of ['','   ']){
 const p=rig(),field=p.field(id);field.value=blank;p.press(p.button());
 test(id+' blank '+JSON.stringify(blank)+' sends nothing, with the reason beside it',()=>{assert.equal(p.sent.length,0);
  assert.equal(p.doc.activeElement,field);assert.equal(field.getAttribute('aria-invalid'),'true');
  const note=p.field('parcel-reason');assert(note&&note.style.display!=='none'&&note.textContent);});
}
{
 const p=rig([]);
 test('with nothing in the pack that can go, there is nothing to send, and it says so',()=>{assert.equal(p.button(),null);
  assert(/Your pack is empty/.test(p.doc.body.textContent));});
}
{
 const p=rig();
 p.press(p.doc.querySelector('[data-do="back"]'));const paper=p.doc.querySelector('[data-read="w3"]').textContent;p.press(p.doc.querySelector('[data-read="w3"]'));
 test('a parcel on the wall reads as a Parcel, sealed, and is taken on its own paper',()=>{assert(/Parcel/.test(paper)&&/Brenna/.test(paper)&&/A sealed parcel for Lydia/.test(paper));
  assert(Array.from(p.doc.querySelectorAll('[data-do="take"]')).some(b=>b.getAttribute('data-n')==='3'));});
}
{
 const p=rig();p.press(p.button());const id=JSON.parse(p.sent[0].slice('/board-submit-v1 '.length))[1];
 p.state.boardSubmissions.results=[{id:id,kind:'parcel',hold:'windhelm',status:'posted'}];p.feed();
 test('the server\'s posted result for that parcel closes its sheet and clears its draft',()=>{assert.equal(p.button(),null);assert(/post was saved/.test(p.field('action-status').textContent));p.open();assert.equal(p.field('p-to').value,'');assert.equal(p.field('p-letter').value,'');
  assert.equal(p.field('p-pay').value,'');});
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
