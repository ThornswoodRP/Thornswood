'use strict';
// The group book on the Esc menu's Books and ledgers page, and the front bridge; browser-default button activation is
// modeled only after an uncancelled keyboard event, never by calling a mirror.
const fs=require('node:fs'),path=require('node:path'),makePage=require('../../tests/fixtures/panel-page');
const root=path.join(__dirname,'../..');let pass=0,fail=0;
function yes(name,ok){console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;}
function rig(){
 const p=makePage();let now=10000,serial=0;const timers=new Map();
 p.win.Date=class extends Date{static now(){return now;}};
 p.win.setTimeout=(fn,ms)=>{timers.set(++serial,{fn,at:now+ms});return serial;};
 p.win.clearTimeout=id=>timers.delete(id);
 p.advance=ms=>{now+=ms;for(const[id,t]of timers)if(t.at<=now){timers.delete(id);t.fn();}};
 p.state={group:{show:true,books:[{id:'g',name:'Our group',kind:'business',owner:true,invite:true,read:true,speak:true,
    people:[{name:'Aldis',role:'Owner'},{name:'Brenna',role:'Member'}],roles:[],priceList:[],chat:[]}]}};
 p.run('bridge',fs.readFileSync(path.join(root,'game/ui/thornswood-bridge.js'),'utf8'));
 p.run('journal',fs.readFileSync(process.env.JOURNAL_UI||path.join(root,'game/ui/thornswood-journal.js'),'utf8'));
 p.api=p.win.thornswoodJournal;p.feed=()=>p.api.setData(JSON.parse(JSON.stringify(p.state)));
 p.host=p.doc.createElement('div');p.doc.body.appendChild(p.host);
 p.show=()=>p.api.attachEsc(p.host,'books');p.hide=()=>p.api.detachEsc();p.shown=()=>p.host.contains(p.doc.getElementById('ts-journal'));
 p.feed();p.show();
 p.click=button=>{const ev=p.fire(button,'click','');if(!ev.defaultPrevented&&button.onclick)button.onclick.call(button,ev);};
 p.button=verb=>{const button=p.doc.querySelector('[data-g="'+verb+'"]');
   if(button)button.click=function(){p.click(this);};return button;};
 p.target=p.doc.getElementById('ts-journal-gwho');if(p.target)p.target.value='Brenna';
 p.activate=(button,key,repeat=false)=>{const ev=p.fire(button,'keydown',key,{repeat});
  if(!ev.defaultPrevented&&key==='Enter')button.click();return ev;};
 return p;
}
// Member Remove below retains its name-only server route: it cannot be
// replaced with a numeric target, and Invite does not require Read.
const actions=[['disband','/book disband g']];
for(const[verb,line]of actions){
 const p=rig(),b=p.button(verb);b.click();
 yes(verb+' first real button press sends no destructive command',p.sent.length===0);
 yes(verb+' first press visibly names the action and target',/again/i.test(b.textContent)&&b.textContent.includes('Our group'));
 b.click();yes(verb+' second press sends its original exact target once',p.sent.length===1&&p.sent[0]===line);
}
for(const[verb]of actions){
 const p=rig(),b=p.button(verb);b.click();const before=p.sent.length;p.advance(5000);b.click();
 yes(verb+' expires at five seconds and the next press only arms again',p.sent.length===before&&/again/i.test(b.textContent));
}
for(const[verb]of actions){
 // The button is kept through an update (#4475); the update is what retires the arm.
 const p=rig(),b=p.button(verb);b.click();const before=p.sent.length;
 p.feed();
 yes(verb+' an owner update keeps the button and puts its words back',p.button(verb)===b&&!/again/i.test(b.textContent));
 b.click();
 yes(verb+' the press after an update is a fresh first press',p.sent.length===before&&/again/i.test(b.textContent));
}
for(const[verb]of actions){
 const p=rig(),b=p.button(verb);b.click();const before=p.sent.length;
 p.hide();p.show();const fresh=p.button(verb);if(fresh)fresh.click();
 yes(verb+' close and reopen discard the earlier confirmation',p.sent.length===before);
}
for(const[verb]of actions){
 const p=rig(),b=p.button(verb);p.activate(b,'Enter');const before=p.sent.length;
 const held=p.activate(b,'Enter',true);yes(verb+' held Enter cannot supply the second press',p.sent.length===before&&held.defaultPrevented);
 p.fire(b,'keyup','Enter');p.activate(b,'Enter');p.fire(b,'keyup','Enter');
 yes(verb+' a fresh released Enter confirms exactly once',p.sent.length===1);
}
for(const[verb]of actions){
 const p=rig(),b=p.button(verb);
 function space(repeat=false){const down=p.fire(b,'keydown',' ',{repeat});return down;}
 const first=space(),held=space(true),before=p.sent.length;
 const up=p.fire(b,'keyup',' ');if(!first.defaultPrevented&&!up.defaultPrevented)b.click();
 yes(verb+' held Space and its native keyup default cannot confirm',before===0&&p.sent.length===0&&held.defaultPrevented);
 const second=space(),released=p.fire(b,'keyup',' ');if(!second.defaultPrevented&&!released.defaultPrevented)b.click();
 yes(verb+' another released Space confirms exactly once',p.sent.length===1);
}
{
 const p=rig(),b=p.button('disband');b.click();
 const field=p.doc.getElementById('ts-journal-gline');field.value='A harmless message';
 p.button('say').click();b.click();
 yes('another actual button action retires the old Disband confirmation',p.sent.length===1&&p.sent[0]==='/book say g A harmless message');
}
{
 const p=rig(),b=p.button('disband');b.click();p.fire(b,'keydown','Escape');
 yes('Escape cancels an armed action without closing the journal',p.sent.length===0&&p.shown()&&!/again/i.test(b.textContent));
 p.fire(b,'keydown','Escape',{repeat:true});yes('held Escape cannot immediately close after cancelling the arm',p.shown());
}
{
 const p=rig(),b=p.button('disband');b.click();const before=p.sent.length;
 p.state.group.books[0].owner=false;p.feed();b.onclick.call(b);
 yes('lost ownership cannot reuse a retained Disband handler',p.sent.length===before);
}
for(const[verb]of actions){
 const p=rig(),b=p.button(verb);p.win.thornswoodNet.say=()=>false;b.click();b.click();
 yes(verb+' refused local delivery does not close the selected book or claim success',p.sent.length===0&&p.shown()&&!!p.button(verb)&&!/again/i.test(b.textContent));
}
// Group Remove keeps its name-only route and Invite permission even when
// Read is absent. The confirmation binds the visible selector and book.
function memberRig(read=true){
 const p=rig();Object.assign(p.state.group.books[0],{owner:false,read});
 if(!read)p.state.group.books[0].people=[];
 p.feed();p.name=()=>p.doc.getElementById('ts-journal-gwho');p.name().value='Brenna';
 p.release=(b,key)=>{const ev=p.fire(b,'keyup',key);if(key===' '&&!ev.defaultPrevented)b.click();};return p;
}
for(const read of [true,false]){
 const p=memberRig(read),b=p.button('remove');b.click();
 yes('member Remove first press sends nothing with Read='+read,p.sent.length===0);
 yes('member Remove names the exact typed selector and group with Read='+read,/again/.test(b.textContent)&&b.textContent.includes('Brenna')&&b.textContent.includes('Our group'));
 b.click();yes('member Remove second press sends the unchanged name-only route once with Read='+read,p.sent.length===1&&p.sent[0]==='/book member g remove | Brenna');
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.advance(5000);b.click();
 yes('member Remove expires at the exact existing five-second boundary',p.sent.length===0&&/again/.test(b.textContent));
 b.click();yes('member Remove still accepts a subsequent fresh confirmation',p.sent.length===1);
}
for(const key of ['Enter',' ']){
 const p=memberRig(),b=p.button('remove');p.activate(b,key);const held=p.activate(b,key,true);
 yes('member Remove held '+JSON.stringify(key)+' never supplies the second press',p.sent.length===0&&held.defaultPrevented);
 p.release(b,key);yes('member Remove native key release cannot itself confirm',p.sent.length===0);
 p.activate(b,key);p.release(b,key);
 yes('member Remove a second released '+JSON.stringify(key)+' sends exactly once',p.sent.length===1&&p.sent[0]==='/book member g remove | Brenna');
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.name().value='Aldis';b.click();
 yes('a changed selector without an input event cannot inherit the previous confirmation',p.sent.length===0&&b.textContent.includes('Aldis'));
 b.click();yes('the newly named selector can be confirmed without rewriting it',p.sent.length===1&&p.sent[0]==='/book member g remove | Aldis');
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.name().value='Other';p.fire(p.name(),'input','');p.name().value='Brenna';p.fire(p.name(),'input','');b.click();
 yes('editing away and back retires the old member confirmation',p.sent.length===0&&/again/.test(b.textContent));
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.fire(b,'keydown','Escape');
 yes('Escape cancels member Remove without closing the journal or changing the selector',p.shown()&&p.name().value==='Brenna'&&!/again/.test(b.textContent)&&p.sent.length===0);
 b.click();yes('the first press after Escape only arms again',p.sent.length===0);
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.hide();p.show();p.name().value='Brenna';p.button('remove').click();
 yes('close and reopen cannot inherit a member confirmation',p.sent.length===0);
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.state.group.books[0].people.push({name:'New member',role:'Member'});p.feed();p.button('remove').click();
 yes('an authoritative book update retires member Remove before another press',p.sent.length===0);
}
{
 const p=memberRig(),b=p.button('remove');b.click();const before=p.sent.length;
 p.state.group.books[0].invite=false;p.feed();b.onclick.call(b);
 yes('lost Invite cannot reuse a retained member Remove handler',p.sent.length===before&&!p.button('remove'));
}
{
 const p=memberRig(),b=p.button('remove');b.click();p.state.group.books=[];p.feed();b.onclick.call(b);
 yes('a withdrawn group cannot receive a retained member removal',p.sent.length===0);
}
for(const throws of [false,true]){
 const p=memberRig(),b=p.button('remove');let attempts=0;p.win.thornswoodNet.say=()=>{attempts++;if(throws)throw Error('owned refusal');return false;};b.click();b.click();
 yes('uncertain member removal preserves the selector and never retries, throws='+throws,attempts===1&&p.name().value==='Brenna'&&p.shown()&&!/again/.test(b.textContent));
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
