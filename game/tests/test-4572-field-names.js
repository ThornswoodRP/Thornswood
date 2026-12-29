'use strict';
// Render the real pages with their front bridge and audit live text controls,
// including conditional forms. A placeholder is never an accessible name.
const fs=require('fs'),path=require('path');
const makePage=require('../../tests/fixtures/panel-page');
const root=path.join(__dirname,'../..'),uiRoot=process.env.UI_ROOT||path.join(root,'game/ui');
let pass=0,fail=0;const seen=new Set();
function yes(name,ok){console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;}
function page(name){const p=makePage();p.doc.createElementNS=(_,tag)=>p.doc.createElement(tag);p.run('bridge',fs.readFileSync(path.join(root,'game/ui/thornswood-bridge.js'),'utf8'));p.run('theme',fs.readFileSync(path.join(uiRoot,'thornswood-theme.js'),'utf8'));p.run(name,fs.readFileSync(path.join(uiRoot,'thornswood-'+name+'.js'),'utf8'));return p;}
function fields(p){return p.doc.querySelectorAll('input,textarea').filter(n=>!['range','checkbox','hidden'].includes(n.getAttribute('type')));}
function named(p,n){
  if((n.getAttribute('aria-label')||'').trim())return true;
  const refs=(n.getAttribute('aria-labelledby')||'').trim().split(/\s+/).filter(Boolean);
  return refs.length>0&&refs.every(id=>!!p.doc.getElementById(id));
}
function audit(p,label,minimum){
  const list=fields(p);yes(label+' actually renders its expected text fields',list.length>=minimum);
  const missing=list.filter(n=>!named(p,n));
  yes(label+' names every text field independently of placeholders',missing.length===0);
  if(missing.length)console.log('UNNAMED '+missing.map(n=>n.id||n.placeholder||n.getAttribute('placeholder')||n.tagName).join(', '));
  list.forEach(n=>{seen.add(label+':'+(n.id||n.getAttribute('aria-label')||n.placeholder));n.value='Aldis';n.removeAttribute('placeholder');});
  yes(label+' keeps every name after typing removes the hint',list.every(n=>named(p,n)));
}
{
  const p=page('box');p.win.thornswoodBox.setData({open:true,where:'Whiterun',rows:[{n:1,what:'Bread',count:3,mine:true}],pack:[{mark:'aa',what:'Bread',count:4}],packGold:50});p.win.thornswoodBox.open();audit(p,'drop box',2);
  p.doc.querySelector('[data-row-key="item:aa:1"]').click();p.doc.querySelector('[data-do="act"]').click();audit(p,'drop box, leaving something',4);
}
{
  const p=page('stall'),api=p.win.thornswoodStall;
  const data={mine:true,keeperHere:true,lines:[{n:1,what:'Bread',count:3,words:'2 gold'}],pack:[{base:12,mark:'aa',what:'Bread',count:4}],found:[]};
  api.setData(data);api.open();audit(p,'keeper stall',2);p.doc.querySelector('[data-tab="lay"]').click();audit(p,'keeper stall, laying out',2);
  api.setData({...data,mine:false,pack:[]});audit(p,'buyer stall',1);
}
{
  const p=page('trade');p.win.thornswoodTrade.setData({open:true,myGold:0,pack:[{b:12,n:'Bread',c:3}],mine:[{b:12,n:'Bread',c:2}],theirs:[]});audit(p,'trade',4);
}
{
  const p=page('emotes');p.win.thornswoodSetWheel([{name:'Wave'}],[]);audit(p,'emote search',1);
}
{
  const p=page('help');p.win.thornswoodHelp.open('report');audit(p,'help report',1);p.doc.querySelector('[data-kind="person"]').onclick();audit(p,'help report about a person',2);
}
{
  // The Journal page of the Esc menu.
  const m=require('../../tests/fixtures/esc-pages')(),p={doc:m.doc,win:m.win};
  m.show('journal',{});audit(p,'journal page',3);
  m.press('Share');audit(p,'journal sharing',3);
}
{
  const p=page('board'),api=p.win.thornswoodBoard;
  api.setData({board:{here:true,hold:'whiterun',where:'Whiterun',steward:true,dests:[{hold:'riften',where:'Riften'}],x:0,y:0,z:0,letterTo:[{pid:12,name:'Brenna'}],pack:[{mark:'aa',what:'Bread',count:4}]},rows:[],mine:[]});api.open();audit(p,'notice board',1);
  for(const [sheet,least] of [['letter',2],['parcel',2],['haul',2],['fees',6]]){const b=p.doc.querySelector('[data-section="'+sheet+'"]');yes('the real board opens '+sheet,!!b);if(b){b.click();audit(p,'notice board '+sheet,least);p.doc.querySelector('[data-do="back"]').click();}}// a letter's reader is a pick of friends, not a text field (#4834)
  const make=p.doc.querySelector('[data-do="compose"]');
  yes('the real board exposes its post form action',!!make);if(make){make.click();audit(p,'notice board post form',3);}
}
{
  const staffPages=require('../../tests/fixtures/staff-people')(Date.now());
  const p=page('skills'),api=p.win.thornswoodSkills;p.run('party',fs.readFileSync(path.join(uiRoot,'thornswood-party.js'),'utf8'));p.run('menu',require('../../tests/fixtures/esc-menu').source());const menu=p.win.thornswoodMenu;
  api.setData(null,{panel:{class:'hunter',profession:'smith',half:'edgewright',ranks:{},tree:{},points:0,
    officePage:{staff:true,buildings:[{id:'a',name:'A house',hold:'whiterun',where:'Whiterun',kind:'building',by:'Brenna',profile:5,rent:{amount:20,every:7,owed:20,due:9e15},owing:[]}],door:{name:'A house',by:'Brenna',ours:true,owing:[{pid:12,name:'Corvin',owed:20}]},steward:true,stewardOf:[{hold:'whiterun',where:'Whiterun'}],pages:Object.keys(staffPages),
      company:{fields:[{key:'fee',label:'Haul fee',kind:'percent',value:10}]}}}});api.open();
  menu.open();const staff=p.doc.querySelectorAll('[data-group]').find(n=>n.getAttribute('data-group')==='Staff');
  yes('the real Esc menu exposes authorized staff tools',!!staff);if(staff){staff.click();
    menu.openTab('office-door');audit(p,'Steward claim forms',2);
    let at=0;const pick={pid:1876,find:'steel',id:'b:S',kind:'property'};
    const staffForms=[['claims',2],['rents',2],['progression',6],['give',4],['record',2],['trades',3],['boards',2]];// the menu's own Search is one of them
    for(const [name,least] of staffForms){
      p.win.thornswoodMenuKit.staffOpen(name,pick);
      const current = name==='trades' ? JSON.parse(decodeURIComponent(p.sent.filter(line=>line.startsWith('/staffpage ')).pop().slice(11))).pick : pick;
      menu.setStaffPeople({at:++at,page:name,pick:current,data:staffPages[name](current,null),said:null});
      audit(p,'Staff '+name+' forms',least);
    }
    const world=p.doc.querySelectorAll('[data-section]').find(n=>n.getAttribute('data-section')==='World');if(world){world.click();const company=p.doc.querySelectorAll('[data-tab]').find(n=>n.getAttribute('data-tab')==='staff-company');if(company){company.click();audit(p,'Staff company forms',1);}}
  }
}
{
  // Every page of the Esc menu with something to type in, as it opens.
  const m=require('../../tests/fixtures/esc-pages')(),p={doc:m.doc,win:m.win};m.show('identity',{});
  m.tabs().forEach(tab=>{m.open(tab);if(fields(p).length)audit(p,tab,1);});
  const making=require('../../tests/fixtures/esc-pages')();
  making.feed(require('../../tests/fixtures/esc-character').creating(Date.now()));making.win.thornswoodCreation.open();
  making.creation().steps().forEach(step=>{making.creation().go(step);const q={doc:making.doc,win:making.win};if(fields(q).length)audit(q,'creation, '+step,1);});
}
for(const name of ['box','stall']){
  const source=fs.readFileSync(path.join(uiRoot,'thornswood-'+name+'.js'),'utf8');
  yes(name+' fields retain a visible keyboard focus treatment',!source.includes('outline:none')||/input:focus[^}]*outline:/.test(source)||/\['\.in:focus', 'outline:2px/.test(fs.readFileSync(path.join(uiRoot,'thornswood-kit.js'),'utf8'))&&/thornswoodKit/.test(source));
}
yes('actual conditional pages expose at least forty distinct text fields',seen.size>=40);
{
  const p=page('emotes');p.win.thornswoodSetWheel([],[]);const unnamed=p.doc.createElement('input');p.doc.body.appendChild(unnamed);
  yes('the page audit rejects an added unnamed text box',!named(p,unnamed));
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
