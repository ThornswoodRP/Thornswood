'use strict';
// The Journal page of the Esc menu saves what is written before anything else
// opens, and asks first whenever the words could not be saved (#4772).
const editor=require('../../tests/fixtures/journal-editor');
let pass=0,fail=0;function yes(name,ok){console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;}
const TITLE='DRAFT TITLE',TEXT='DRAFT\n  literal\\n :: words';
function rig(){
 const state={journals:[{id:'j1',title:'First',pages:[{id:'p1',title:'One',text:'SAVED-ONE'},{id:'p2',title:'Two',text:'SAVED-TWO'}]},
  {id:'j2',title:'Second',pages:[{id:'p3',title:'Three',text:'SAVED-THREE'}]}],
  shared:[{id:'s',owner:7,title:'Shared book',from:'Corvin',access:'read',whole:true,mayLeave:true,pages:[{id:'s1',title:'Shared',text:'SHARED',access:'read'}]}]};
 const p=editor({view:()=>JSON.parse(JSON.stringify(state))});
 p.state=state;p.type(TITLE,TEXT);return p;
}
const WRITE='/journal-write-v1 '+JSON.stringify(['j1','p1',TITLE,TEXT]);
const NEW_PAGE='/journal-write-v1 '+JSON.stringify(['j1','','New page','']);
const NEW_BOOK='/journal new Journal';
/* The server's answer to the last save: the page as it now is, and what became of it. */
function answer(p,status,title,text){
 title=title||TITLE;text=text||TEXT;
 if(status==='saved')Object.assign(p.state.journals[0].pages[0],{title:title,text:text});
 p.state.journalSave={journalId:'j1',pageId:'p1',title:title,text:text,status:status};p.feed();
}
/* A page whose save the server refused, so its words are nowhere but on the screen. */
function refused(){const p=rig();p.save();answer(p,'refused');return p;}
// A detached paper can still look right until the next draw. Edit both
// fields, redraw, then check the actual request from the same page (#10785).
function stillWrites(p,label,chat,book='j1',page='p1'){
 yes(label+' keeps the editor',p.box()===''&&p.title()===TITLE&&p.text()===TEXT&&p.paper().isContentEditable);
 p.type('Revised','Still here');
 p.state.journals[0].title+=' updated';p.feed();
 p.win.thornswoodNet=chat;
 yes(label+' can still save to that page',p.title()==='Revised'&&p.text()==='Still here'&&
     p.save()==='/journal-write-v1 '+JSON.stringify([book,page,'Revised','Still here']));
}
const unavailable=[
 ['missing',null],
 ['throwing',{say(){throw new Error('chat stopped');}}],
 ['refusing',{say(){return false;}}]
];
for(const [why,blocked]of unavailable){
 for(const action of ['+ New journal','+ New page','Delete']){
  const p=refused(),chat=p.win.thornswoodNet;
  p.win.thornswoodNet=blocked;
  if(action==='Delete')p.press(action);else p.go(action);
  yes(why+' '+action+' asks first',!!p.box());p.answer();
  yes(why+' '+action+' says it could not be sent',/could not be sent/.test(p.status()));
  stillWrites(p,why+' '+action,chat);
 }
 {
  const p=rig(),chat=p.win.thornswoodNet;
  p.win.thornswoodNet=blocked;p.save();
  yes(why+' save says it failed',/Not saved/.test(p.foot()));
  p.go('Two');yes(why+' save asks before leaving',!!p.box());p.press('Keep Editing');
  stillWrites(p,why+' save',chat);
 }
 {
  const p=rig(),chat=p.win.thornswoodNet;
  p.state.shared[0].access=p.state.shared[0].pages[0].access='edit';
  p.state.shared.unshift({id:'other',owner:8,title:'Other',from:'Kira',access:'read',whole:true,mayLeave:true,
   pages:[{id:'s2',title:'Other page',text:'OTHER',access:'read'}]});
  p.feed();p.press(/^Shared with Me/);p.go('Shared book');
  p.type(TITLE,TEXT);p.win.thornswoodNet=blocked;
  yes(why+' leave asks first',p.press('Leave This Journal')&&p.press('Press Again to Leave'));
  stillWrites(p,why+' leave',chat,'shared_7_s','s1');
 }
}
function added(p,line){
 const fresh={id:'p9',title:'Arrival',text:'NEW'};
 if(line===NEW_PAGE)p.state.journals[0].pages.push(fresh);
 else p.state.journals.push({id:'j9',title:'Added',pages:[fresh]});
 p.feed();
}
for(const [action,line]of [['+ New page',NEW_PAGE],['+ New journal',NEW_BOOK]]){
 const p=refused(),chat=p.win.thornswoodNet;
 p.win.thornswoodNet=null;p.go(action);p.answer();
 p.win.thornswoodNet=chat;p.go(action);p.answer();p.go(action);
 yes(action+' retries a refused send once and holds a second press',p.sent.filter(l=>l===line).length===1&&p.text()===TEXT&&p.title()===TITLE&&!p.status()&&!p.box());
 added(p,line);yes(action+' opens the answer after a confirmed discard',p.text()==='NEW');

 const q=refused();q.go(action);q.answer();q.type('Later','My newer draft');
 q.go(action);q.save();
 yes(action+' while waiting does not send twice',q.sent.filter(l=>l===line).length===1);
 added(q,line);
 yes(action+' does not take newer writing away',q.title()==='Later'&&q.text()==='My newer draft');
 q.go(action);yes(action+' can be requested again after that answer',q.sent.filter(l=>l===line).length===2);
}
{
 const p=rig();p.go('+ New page');answer(p,'refused');p.go('+ New page');
 yes('a pending request does not ask to discard again',!p.box());
 added(p,NEW_PAGE);
 yes('a late save refusal and a second press leave the unsaved page open',p.text()===TEXT&&p.title()===TITLE&&p.sent.filter(l=>l===NEW_PAGE).length===1);
}
{
 const p=rig();p.go('+ New page');p.go('Two');p.type('Next','New draft');
 added(p,NEW_PAGE);
 yes('a reply after moving on keeps edits on the selected page',p.title()==='Next'&&p.text()==='New draft');
}
{
 const p=rig(), count=()=>p.sent.filter(l=>l===NEW_PAGE).length;
 const refusal={journalId:'j1',pageId:'p9',title:'New page',text:'',status:'refused',newPage:true,seq:1};
 p.state.journalSave=refusal;p.feed();
 p.go('+ New page');
 p.state.journalSave={...refusal,seq:2};p.feed();
 yes('a refused new page keeps the current draft',p.title()===TITLE&&p.text()===TEXT);
 p.go('+ New page');yes('New page sends again after its save was refused',count()===2);
 p.state.journals[0].title='First updated';p.feed();p.go('+ New page');
 yes('the old refusal does not clear the next outstanding request',count()===2);
 p.state.journalSave={...refusal,status:'saved',seq:3};
 p.state.journals[0].pages.push({id:'p9',title:'New page',text:''});p.feed();
 yes('the successful second request opens the new page',p.title()==='New page');
}
const moves=[['page',p=>p.go('Two')],['journal',p=>p.go('Second')],['shared list',p=>p.press(/^Shared with Me/)],['read only view',p=>p.press('Read Only View')],
 ['another tab',p=>{p.menu.openTab('quests');return true;}],['closing the menu',p=>{p.menu.toggle();return true;}]];
for(const [name,go]of moves){
 const p=rig();yes(name+': the control is there',go(p));
 yes(name+': what is written is sent, once, before it opens, and nothing is asked',p.sent.filter(l=>l===WRITE).length===1&&p.box()==='');
 const q=refused(),before=q.sent.length;go(q);
 yes(name+': a page the server refused is asked about before it is left',/Unsaved changes/.test(q.box())&&q.text()===TEXT&&q.sent.slice(before).every(l=>!/journal/.test(l)));
 q.press('Keep Editing');yes(name+': Keep editing keeps the words exactly',q.box()===''&&q.title()===TITLE&&q.text()===TEXT);
}
{
 const p=refused();yes('a refused save says so under the page',/Not saved/.test(p.foot()));
 p.go('Two');p.answer();yes('Discard goes on to the page that was asked for',p.text()==='SAVED-TWO');
 p.go('One');yes('and the discarded words do not come back',p.text()==='SAVED-ONE');
}
{
 const p=refused();p.menu.close();p.open('journal');
 yes('a menu shut from outside, by a fight or a door, still has the words when it opens again',p.title()===TITLE&&p.text()===TEXT);
}
{
 const p=refused();p.type(TITLE,TEXT+'!');yes('typing after a refusal saves again',p.save()==='/journal-write-v1 '+JSON.stringify(['j1','p1',TITLE,TEXT+'!'])&&!/Not saved/.test(p.foot()));
}
{
 const p=rig();p.type('A','SENT-A');p.save();p.type('B','NEWER-B');answer(p,'saved','A','SENT-A');
 yes('an older save cannot take the newer words off the page',p.title()==='B'&&p.text()==='NEWER-B');
 p.save();const n=p.sent.length;answer(p,'saved','B','NEWER-B');p.go('Two');
 yes('and once the newer ones are saved, leaving sends nothing more',p.text()==='SAVED-TWO'&&p.sent.length===n);
}
{
 const p=rig();p.go('One');yes('the page that is open is not a control to itself',p.text()===TEXT&&p.box()==='');
}
{
 const p=rig(),gone=p.state.journals[0].pages.shift(),n=p.sent.length;p.feed();
 yes('a page deleted under somebody writing keeps their words on the screen',p.text()===TEXT&&/Not saved/.test(p.foot()));
 p.save();yes('and nothing is sent for it',p.sent.length===n);
 p.go('Two');yes('and it is asked about before it is left',/Unsaved changes/.test(p.box()));p.press('Keep Editing');
 p.state.journals[0].pages.unshift(gone);p.feed();yes('a page that comes back takes the same words',p.title()===TITLE&&p.text()===TEXT);
 yes('and they save',p.save()===WRITE||(p.type(TITLE,TEXT),p.save()===WRITE));
}
{
 const p=rig();p.state.journals.shift();p.feed();
 yes('a journal deleted under somebody writing keeps their words on the screen',p.text()===TEXT&&!p.button('Delete'));
 p.go('Second');p.answer();yes('and the journal that is left opens after Discard',p.text()==='SAVED-THREE');
 const q=rig();q.state.journals=[];q.feed();yes('also when it was the only one',q.text()===TEXT);
}
{
 const p=rig();p.state.shared[0].access=p.state.shared[0].pages[0].access='edit';p.feed();p.press(/^Shared with Me/);
 p.type('Mine','MY WORDS');p.state.shared[0].access=p.state.shared[0].pages[0].access='read';p.feed();
 yes('somebody whose access is lowered keeps the words they had not saved',p.text()==='MY WORDS'&&/Not saved/.test(p.foot()));
}
{
 const p=rig();p.press('Delete');yes('Delete asks, naming the journal and its pages',/First/.test(p.box())&&/2 pages/.test(p.box())&&!p.sent.some(l=>/drop/.test(l)));
 p.answer();yes('and then goes once',p.sent.filter(l=>l==='/journal drop j1').length===1);
}
{
 const p=rig();p.go('+ New page');p.go('+ New page');
 yes('New page is asked for once until the answer has it',p.sent.filter(l=>l==='/journal-write-v1 ["j1","","New page",""]').length===1);
 yes('and what was written is saved before it',p.sent.indexOf(WRITE)===0);
 p.state.journals[0].pages.push({id:'p9',title:'New page',text:''});p.feed();yes('the new page opens',p.title()==='New page');
}
{
 const p=rig(),page=p.state.journals[0].pages[1];page.text='Here \uE150';page.pin={cell:'3c:Skyrim.esm',pos:[1,2,3],name:'Falkreath'};p.feed();p.go('Two');
 yes('a page with a map pin shows the place',/Falkreath/.test(p.text()));
 p.type(page.title,'Here and nothing else');p.save();
 yes('a pin rubbed out of the words goes from the page too, after them',p.sent.slice(-2).join('\n')==='/journal-write-v1 '+JSON.stringify(['j1','p2',page.title,'Here and nothing else'])+'\n/journal unpin j1 p2');
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
