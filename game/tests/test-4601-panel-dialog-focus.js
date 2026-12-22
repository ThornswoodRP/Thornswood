'use strict';
// Actual panels with the real front bridge; native Chrome/AX is checked separately.
const fs=require('fs'),path=require('path'),makePage=require('../../tests/fixtures/panel-page');
const root=path.join(__dirname,'../..'),ui=process.env.UI_ROOT||path.join(root,'game/ui');
let pass=0,fail=0;function yes(name,ok){console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;}
const cases=[
 ['journal','Journal',{journals:[]}],['board','Board',{board:{here:true,hold:'whiterun',where:'Whiterun'},rows:[],mine:[]}],
 ['party','Party',{}],['skills','Skills',null],['trade','Trade',{open:true,sessionId:'a'.repeat(48),pack:[],mine:[],theirs:[]}],
 ['box','Box',{open:true,where:'Whiterun',rows:[],pack:[],packGold:50}],
 ['ride','Ride',{open:true,driver:'Bjorlam',stops:[{name:'Solitude',fare:20}]}],
 ['dungeon','Dungeon',{open:true,name:'Bleak Falls Temple',tier:2,tierWord:'Tier 2',of:4,enemies:'Its enemies have a quarter more health and hit a tenth harder.',chests:'',inside:'Nobody else is inside now.'}],
 ['preserve','Preserve',{open:true,may:true,salt:3,rows:[{base:'1%3ASkyrim.esm',left:2,name:'Venison',count:3}]}], ['treat','Treat',{rows:[]}],['repair','Repair',{rows:[],kits:[]}],['furniture','Furniture',{rows:[]}],
 ['maneuvers','Maneuvers',null],['help','Help',null],
 ['merchant','Merchant',{open:true,sessionId:'merchant-a',trader:'Smith',place:'Whiterun',rows:[],quests:[]}],
 ['ship','Ship',{open:true,mode:'dock',port:{name:'Solitude'},lines:[],boats:[],routes:[]}]
];
for(const [name,word,data]of cases){
 try{
  const p=makePage();p.doc.createElementNS=(_,tag)=>p.doc.createElement(tag);
  p.run('bridge',fs.readFileSync(path.join(root,'game/ui/thornswood-bridge.js'),'utf8'));
  if(name==='help')p.run('theme',fs.readFileSync(path.join(ui,'thornswood-theme.js'),'utf8'));
  p.run(name,fs.readFileSync(path.join(ui,'thornswood-'+name+'.js'),'utf8'));
  const api=p.win['thornswood'+word],sentinel=p.doc.createElement('input');p.doc.body.appendChild(sentinel);sentinel.focus();
  const feed=()=>{
   if(name==='skills')api.setData(null,{panel:{class:'hunter',profession:'smith',ranks:{},tree:{},points:0}});
   else if(name==='maneuvers')api.setRows([{key:'cover',name:'Cover',stamina:10,ready:true}],'M');
   else if(data)api.setData(data);
  };
  feed();if(!api.isOpen())api.open();
  const dialogs=p.doc.querySelectorAll('[role="dialog"]'),dialog=dialogs[0];
  yes(name+' opens one named dialog',dialogs.length===1&&
   (dialog.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).some(id=>{const title=p.doc.getElementById(id);return title&&title.textContent.trim();}));
  const labelId=dialog&&dialog.getAttribute('aria-labelledby');
  yes(name+' label points to one mounted title',!!labelId&&p.doc.querySelectorAll('[id="'+labelId+'"]').length===1);
  yes(name+' keeps its existing modal policy',!!dialog&&dialog.hasAttribute('aria-modal')===(name==='merchant'||name==='ship'));
  yes(name+' moves initial focus to a mounted control inside its dialog',!!dialog&&!!p.doc.activeElement&&p.doc.activeElement!==sentinel&&dialog.contains(p.doc.activeElement)&&/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(p.doc.activeElement.tagName));
  const inside=p.doc.activeElement;
  feed();api.open();
  const replacement=p.doc.activeElement;
  yes(name+' redraw preserves focus inside the dialog on the same control',
   !!dialog&&dialog.contains(replacement)&&inside.tagName===replacement.tagName&&inside.id===replacement.id&&
    inside.textContent===replacement.textContent);
  sentinel.focus();feed();api.open();yes(name+' repeated open and owner view do not steal typing focus',p.doc.activeElement===sentinel);
  api.close();api.open();yes(name+' a later closed to open moves focus again',!!dialog&&dialog.contains(p.doc.activeElement)&&p.doc.activeElement!==sentinel);
 }catch(error){yes(name+' real page setup succeeds: '+error.stack,false);}
}
// New native buttons retain their existing actions without invoking the page shortcut too.
for(const name of ['skills','maneuvers']){
 const p=makePage();p.doc.createElementNS=(_,tag)=>p.doc.createElement(tag);
 for(const file of ['bridge',name])p.run(file,fs.readFileSync(path.join(ui,'thornswood-'+file+'.js'),'utf8'));
 const api=p.win[name==='skills'?'thornswoodSkills':'thornswoodManeuvers'];
 if(name==='skills')api.setData(null,{panel:{class:'hunter',profession:'smith',ranks:{},tree:{},points:0}});
 else api.setRows([{key:'set',name:'Set',stamina:10,ready:true}],'M');
 api.open();const button=name==='skills'?p.doc.querySelectorAll('#ts-skills .navrow')[1]:p.doc.querySelector('#ts-maneuvers .row');
 yes(name+' navigation rows are native buttons',button&&button.tagName==='BUTTON');button.focus();
 const before=p.sent.length;
 for(const key of ['Enter',' ']){
  const fresh=p.fire(button,'keydown',key),held=p.fire(button,'keydown',key,{repeat:true});
  yes(name+' leaves a fresh native activation to its button and bounds repeats '+JSON.stringify(key),!fresh.defaultPrevented&&held.defaultPrevented&&p.sent.length===before);
 }
 if(name==='skills'){
  button.click();const next=p.doc.querySelectorAll('#ts-skills .navrow')[1];
  yes('K native navigation keeps the chosen section and focus without confirming',next.classList.contains('on')&&p.doc.activeElement===next&&p.sent.length===before);
 }else{
  p.fire(button,'click','');yes('a native maneuver click keeps its existing single command',p.sent.length===before+1&&p.sent.at(-1)==='/maneuver set'&&!api.isOpen());
 }
}
// An explicit empty/disabled/hidden-control boundary, independent of any panel.
{
 const p=makePage();p.win.getComputedStyle=node=>node.style;
 p.run('bridge',fs.readFileSync(path.join(root,'game/ui/thornswood-bridge.js'),'utf8'));
 const wrap=p.doc.createElement('div');wrap.id='boundary';p.doc.body.appendChild(wrap);
 const dialog=p.doc.createElement('div'),title=p.doc.createElement('h2');title.textContent='Boundary title';wrap.appendChild(dialog);dialog.appendChild(title);
 const hidden=p.doc.createElement('button');hidden.style.display='none';dialog.appendChild(hidden);
 const disabled=p.doc.createElement('button');disabled.disabled=true;dialog.appendChild(disabled);
 const group=p.doc.createElement('div');group.setAttribute('inert','');dialog.appendChild(group);group.appendChild(p.doc.createElement('button'));
 const first=p.doc.createElement('input');dialog.appendChild(first);
 p.win.thornswoodDialog.open(dialog,title);
 yes('the shared open boundary skips hidden disabled and inert controls',p.doc.activeElement===first);
 yes('the shared helper adds no modal declaration or focus trap',!dialog.hasAttribute('aria-modal'));
 dialog.removeChild(first);p.win.thornswoodDialog.open(dialog,title);
 yes('an empty enabled-control list focuses the named dialog itself',p.doc.activeElement===dialog&&dialog.getAttribute('tabindex')==='-1');
}
// A regenerated action must follow its identity, not its previous row number.
{
 const p=makePage();
 for(const file of ['bridge','maneuvers'])p.run(file,fs.readFileSync(path.join(ui,'thornswood-'+file+'.js'),'utf8'));
 const api=p.win.thornswoodManeuvers;
 const cover={key:'cover',name:'Cover',stamina:10,ready:true};
 const other={key:'other',name:'Other',stamina:5,ready:true};
 api.setRows([cover,other],'M');api.open();
 api.setRows([other,{...cover,ready:false}],'M');
 const focus=p.doc.activeElement;
 yes('maneuver refresh keeps the same focused maneuver after rows reorder',
  focus.getAttribute('data-focus-key')==='cover'&&focus.getAttribute('data-n')==='1');
 api.setRows([other],'M');
 yes('a disappeared maneuver returns focus to the named dialog without selecting another',
  p.doc.activeElement===p.doc.getElementById('ts-maneuvers')&&!p.sent.length);
}
{
 const p=makePage();
 let tick,clock=1000;
 p.win.Date={now:()=>clock};
 p.win.setInterval=fn=>{tick=fn;return 1;};
 for(const file of ['bridge','preserve'])p.run(file,fs.readFileSync(path.join(ui,'thornswood-'+file+'.js'),'utf8'));
 const api=p.win.thornswoodPreserve;
 const a={base:'1%3ASkyrim.esm',left:2,name:'Venison',count:5,leftMs:2000};
 const b={base:'2%3ASkyrim.esm',left:4,name:'Beef',count:2,leftMs:4000};
 const data={open:true,may:true,salt:5,wood:2,fire:true,rows:[a,b]};
 api.setData(data);
 const qty=p.doc.querySelector('[data-count="0"]');qty.value='2';qty.focus();
 api.setData({...data,rows:[b,a]});
 yes('preserving refresh retains the same focused food quantity when rows reorder',
  p.doc.activeElement===qty&&qty.getAttribute('data-count')==='1'&&qty.value==='2');
 clock=3000;tick();tick();
 yes('expired food requests one refresh and disables its stale action',p.sent.filter(x=>x==='/preserve refresh').length===1&&p.doc.querySelector('[data-n="1"]').disabled);
 clock=7999;tick();yes('pending refresh is rate limited to five seconds',p.sent.filter(x=>x==='/preserve refresh').length===1);
 clock=8000;tick();yes('a lost refresh can retry after five seconds',p.sent.filter(x=>x==='/preserve refresh').length===2);
 api.setData({...data,rows:[b],spoiled:[{name:'Venison (spoiled)',count:5}]});
 yes('a removed raw row releases its focused quantity to the named dialog',p.doc.activeElement.getAttribute('role')==='dialog');
 api.close();
 api.setData({...data,refresh:true});
 yes('a delayed timer reply does not reopen the closed preserving panel',!api.isOpen());
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
