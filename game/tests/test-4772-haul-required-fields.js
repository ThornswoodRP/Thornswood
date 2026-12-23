'use strict';
// Actual board page/front bridge: local validation only, not a commit receipt.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const makePage=require('../../tests/fixtures/panel-page'),root=path.join(__dirname,'../..');
let pass=0,fail=0;function test(name,fn){try{fn();pass++;console.log('PASS '+name);}catch(e){fail++;console.log('FAIL '+name+': '+e.message);}}
function rig(){
 const p=makePage();p.win.crypto={getRandomValues:a=>require('node:crypto').randomFillSync(a)};for(const f of ['bridge','board'])p.run(f,fs.readFileSync(f==='board'&&process.env.BOARD_UI||path.join(root,'game/ui/thornswood-'+f+'.js'),'utf8'));
 p.state={me:1000,boardSubmissions:{owner:{profileId:1000,actorDesc:'haul-fixture',runtime:'1'},results:[]},board:{hold:'windhelm',where:'Windhelm',here:true,x:1,y:2,z:3,wall:[],jobs:[],dests:[{hold:'whiterun',where:'Whiterun'}],arrivals:[],submit:[],letterTo:[{pid:2001,name:'Brenna'}]}};
 p.api=p.win.thornswoodBoard;p.field=id=>p.doc.getElementById('ts-board-'+id);
 p.prepare=()=>{for(const field of p.doc.querySelectorAll('input,select,textarea'))if(!field.setCustomValidity){
  field.validationMessage='';field.validity={customError:false};field.reports=0;
  field.setCustomValidity=text=>{field.validationMessage=String(text);field.validity.customError=!!text;};
  field.reportValidity=()=>{field.reports++;return !field.validity.customError;};
 }};
 p.feed=()=>{p.api.setData(JSON.parse(JSON.stringify(p.state)));p.prepare();};p.feed();p.api.open();p.prepare();
 p.press=button=>{assert(button,'current control exists');button.focus();const e=p.fire(button,'click','');if(!e.defaultPrevented&&button.onclick)button.onclick.call(button,e);p.prepare();};
 p.button=()=>p.doc.querySelector('[data-do="haul"]');p.values=()=>['pay','dest','haul'].map(id=>p.field(id)?.value);
 p.press(p.doc.querySelector('[data-section="haul"]'));
 p.field('pay').value=' 25 ';p.field('dest').value='whiterun';p.field('haul').value=' timber ';
 return p;
}
function packets(lines){return lines.map(line=>{assert(line.startsWith('/board-submit-v1 '));const p=JSON.parse(line.slice('/board-submit-v1 '.length));assert.match(p[1],/^[0-9a-f]{32}$/);assert.deepEqual(p[3],[1000,'haul-fixture','1']);return[p[0],p[2],...p.slice(4)];});}
for(const id of ['pay','dest','haul'])for(const blank of ['', '   ']){
 const p=rig(),field=p.field(id);field.value=blank;const before=p.values(),state=JSON.stringify(p.state);p.press(p.button());
 test(id+' blank '+JSON.stringify(blank)+' sends nothing and preserves all values',()=>{assert.equal(p.sent.length,0);assert.deepEqual(p.values(),before);assert.equal(JSON.stringify(p.state),state);});
 test(id+' blank '+JSON.stringify(blank)+' has the focus, is marked invalid and has a visible associated reason',()=>{
  assert.equal(p.doc.activeElement,field);assert.equal(field.getAttribute('aria-invalid'),'true');assert(field.validity.customError&&field.reports===0);
  const ids=(field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean),nodes=ids.map(id=>p.doc.getElementById(id)).filter(Boolean);
  assert(nodes.some(n=>n.style.display!=='none'&&new RegExp(id==='dest'?'destination':id==='haul'?'carr':'pay','i').test(n.textContent)));
 });
}
{
 const p=rig();for(const id of ['pay','dest','haul'])p.field(id).value='';
 for(const [id,value]of [['dest','whiterun'],['haul','Timber'],['pay','20']]){
  p.press(p.button());test('first missing field progresses to '+id,()=>{assert.equal(p.doc.activeElement,p.field(id));assert.equal(p.sent.length,0);});
  p.field(id).value=value;p.fire(p.field(id),id==='dest'?'change':'input');
  test('editing '+id+' retires only its missing-field reason',()=>{assert.equal(p.field(id).validity.customError,false);assert.equal(p.field(id).getAttribute('aria-invalid'),null);const note=p.field('haul-reason');assert(!note||note.style.display==='none'||!note.textContent);});
 }
 p.press(p.button());test('completed required fields keep their exact payload and captured hold',()=>assert.deepEqual(packets(p.sent),[['haul','windhelm','20','whiterun','Timber','']]));
}
for(const kind of ['prior','newer','cleared']){
 const p=rig(),f=p.field('haul');f.value='';f.setAttribute('aria-describedby','existing-hint');
 const hint=p.doc.createElement('p');hint.id='existing-hint';hint.textContent='Existing hint';p.doc.body.appendChild(hint);
 if(kind==='prior'){f.setCustomValidity('Prior error');f.setAttribute('aria-invalid','grammar');}
 p.press(p.button());
 test(kind+' ownership control starts with an installed missing-field error',()=>assert(f.validity.customError&&f.validationMessage!=='Prior error'));
 if(kind==='newer'){f.setCustomValidity('A newer error');f.setAttribute('aria-invalid','true');}
 if(kind==='cleared'){f.setCustomValidity('');f.removeAttribute('aria-invalid');}
 f.value='Timber';p.fire(f,'input');
 test(kind+' validity and descriptions retain their actual ownership',()=>{
  assert.equal(f.validationMessage,kind==='prior'?'Prior error':kind==='newer'?'A newer error':'');
  assert.equal(f.getAttribute('aria-invalid'),kind==='prior'?'grammar':kind==='newer'?'true':null);
  assert.equal(f.getAttribute('aria-describedby'),'existing-hint');
 });
}
for(const mode of ['redraw','close','compose']){
 const p=rig(),f=p.field('haul');f.value='';p.press(p.button());const old=p.button(),handler=old.onclick;
 test(mode+' lifecycle control starts with native missing-field validation',()=>assert(f.validity.customError));
 if(mode==='redraw')p.feed();else if(mode==='close')p.api.close();else p.press(p.doc.querySelector('[data-do="compose"]'));
 if(p.field('haul'))p.field('haul').value='Timber';
 // An update keeps the form and its button (#4475): a press after it sends the haul as now written.
 test(mode+' retires stale owned error and '+(mode==='redraw'?'keeps the live haul button':'the removed haul handler'),()=>{assert.equal(f.validity.customError,false);assert.equal(f.getAttribute('aria-invalid'),null);const before=p.sent.length;handler.call(old);
  if(mode==='redraw'){assert.equal(p.button(),old);assert.equal(p.sent.length,before+1);}else assert.equal(p.sent.length,before);});
}
for(const delivery of ['sent','queued','throws']){
 const p=rig(),calls=[],values=p.values();p.win.thornswoodNet.say=line=>{calls.push(line);if(delivery==='throws')throw Error('after queue');return delivery==='sent';};p.press(p.button());
 test(delivery+' preserves entered values with no retry or acknowledgement claim',()=>{assert.deepEqual(packets(calls),[['haul','windhelm','25','whiterun','timber','']]);assert.deepEqual(p.values(),values);});
}
{
 const p=rig();p.field('pay').value='0';p.press(p.button());test('zero still follows the authoritative refusal path',()=>assert.deepEqual(packets(p.sent),[['haul','windhelm','0','whiterun','timber','']]));
 const q=rig();q.field('pay').value='1a2';q.press(q.button());test('existing pay grammar is unchanged by empty-field feedback',()=>assert.deepEqual(packets(q.sent),[['haul','windhelm','12','whiterun','timber','']]));
 const r=rig();r.press(r.doc.querySelector('[data-do="back"]'));r.state.board.dests=[];r.feed();r.press(r.doc.querySelector('[data-section="haul"]'));r.field('haul').value='timber';r.field('pay').value='5';
 r.press(r.button());test('with nowhere to send it no destination is invented and nothing is sent',()=>{assert.equal(r.sent.length,0);assert(/destination/.test(r.field('haul-reason').textContent));});
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
