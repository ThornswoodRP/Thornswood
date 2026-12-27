'use strict';
// #4834: a sealed letter is for one character, chosen by the sender, and
// delivery to anybody else is refused and pays nothing (Patrick, 30 Nov).
// Real board page and front bridge -> whole queued gamemode -> carry -> hand over.
//
// Two characters carry the same name, Lydia "Red" Stone. Brenna is friends with
// one of them (#7476), so the board's pick offers that one, by profile. The other
// is never marked on the courier's look prompt, is refused at the hand over, and
// reads nothing; the courier is paid once, by the right one. Before #4834 the
// letter named its reader by words, and either Lydia took it.
const fs=require('fs'),path=require('path'),standIn=require('../../tests/stand-in-server'),makePage=require('../../tests/fixtures/panel-page');
const {attachScenarioReservation}=require('../../tests/fixtures/pack-first');
const t=standIn.checks(),yes=t.yes,root=path.join(__dirname,'../..');
const w=standIn.world({name:'4834-letter',settings:{thornswoodServer:'main'}});
const cell='1691d:Skyrim.esm',spot=[134265.1,35842.3,-12397.5];
w.record('593b:Thornswood-Content.esp','ACTI');w.ref(w.idOf('23592:Skyrim.esm'),{base:'1a2b3:Skyrim.esm',cell,pos:[spot[0]+876,spot[1],spot[2]]});
const NAME='Lydia "Red" Stone';
const sender=w.person(0xff004834,{profileId:1000,name:'Brenna',cell,pos:spot,inventory:{entries:[{baseId:15,count:300}]}});
const courier=w.person(0xff004835,{profileId:1001,name:'Corvin',cell,pos:[spot[0]+100,spot[1],spot[2]],inventory:{entries:[]}});
const recipient=w.person(0xff004836,{profileId:1002,name:NAME,cell,pos:[spot[0]+200,spot[1],spot[2]]});
const namesake=w.person(0xff004837,{profileId:1003,name:NAME,cell,pos:[spot[0]+250,spot[1],spot[2]]});
yes('the whole gamemode loads',w.boot());if(!w.loaded())t.done(w);attachScenarioReservation(w);
for(const a of [sender,courier,recipient,namesake])w.arrive(a);w.run(30000);
const soc=w.box().__thornswoodSocial,prop=w.box().__thornswoodProperty;
yes('Brenna and the first Lydia become friends through the real social block',soc.befriend(sender,recipient)===null&&soc.isFriend(sender,1002)&&!soc.isFriend(sender,1003));
w.run(2200);
const rows=()=>w.readPrivate('property.json').notices.windhelm||[];
function command(a,line){w.say(a,line);w.run(2200);}
function page(){const p=makePage();p.win.crypto={getRandomValues:a=>require('node:crypto').randomFillSync(a)};for(const file of ['bridge','board'])p.run(file,fs.readFileSync(path.join(root,'game/ui/thornswood-'+file+'.js'),'utf8'));
 p.win.thornswoodBoard.setData(soc.view(sender));p.win.thornswoodBoard.open();p.doc.querySelector('[data-section="letter"]').click();return p;}
const view=soc.view(sender),offered=view&&view.board&&view.board.letterTo;
yes('the board offers Brenna her friend to write to, by profile, and not the namesake she does not know',
 JSON.stringify(offered)===JSON.stringify([{pid:1002,name:NAME}]));
const p=page(),pick=p.doc.getElementById('ts-board-to');
yes('the actual page draws who it is for as a pick with that one friend',!!pick&&pick.tagName==='SELECT'&&/<option value="1002">/.test(pick.innerHTML)&&!/1003/.test(pick.innerHTML));
pick.value='1002';p.doc.getElementById('ts-board-letter').value='SEALED-4834';p.doc.querySelector('[data-do="letter"]').click();
const sent=p.sent.length===1&&p.sent[0].startsWith('/board-submit-v1 ')?JSON.parse(p.sent[0].slice('/board-submit-v1 '.length)):null;
yes('the page sends the profile picked, not a name',!!sent&&sent[0]==='letter'&&sent[4]==='1002'&&sent[5]==='SEALED-4834');
const prior=w.count(sender,15);for(const line of p.sent)command(sender,line);
const index=rows().length,row=rows().at(-1);
yes('the letter is on the board for that one character, under her whole name, for the ordinary 35',
 !!row&&row.toPid===1002&&row.to===NAME&&row.text==='SEALED-4834'&&w.count(sender,15)===prior-35);
const forged=w.count(sender,15),count=rows().length;
command(sender,'/board-submit-v1 '+JSON.stringify(['letter','b'.repeat(32),'windhelm',sent[3],'1003','FORGED-4834']));
yes('a hand-made request for a character who is not her friend posts nothing and takes nothing',rows().length===count&&w.count(sender,15)===forged);
command(courier,'/take '+index);
const near=w.prop(courier,'thornswoodNear'),mark=id=>near&&near.w&&near.w[id.toString(16)]&&near.w[id.toString(16)].d;
yes('the courier\'s look prompt offers the hand over on the chosen Lydia only',mark(recipient)===1&&!mark(namesake));
yes('the carried-letter gate follows the profile',prop.lettersCarried().carries(1001,1002)&&!prop.lettersCarried().carries(1001,1003));
const before=w.count(courier,15);command(courier,'/deliver '+namesake.toString(16));
yes('the namesake is refused: nothing paid, the letter still carried, the words unread',
 w.count(courier,15)===before&&!rows()[index-1].down&&rows()[index-1].taken===1001&&!w.said.some(m=>m.profileId===1003&&m.text.includes('SEALED-4834')));
yes('and the courier is not told the stranger\'s name',w.said.some(m=>m.profileId===1001&&/A stranger is not who it is for/.test(m.text)));
command(courier,'/deliver '+recipient.toString(16));
yes('the chosen Lydia receives the sealed words',w.said.some(m=>m.profileId===1002&&m.text.includes('SEALED-4834')));
yes('the courier is paid once, and the letter is delivered to her profile',w.count(courier,15)===before+15&&!!rows()[index-1].down&&rows()[index-1].deliveredTo===1002);
command(courier,'/deliver '+recipient.toString(16));yes('a replay pays nothing more',w.count(courier,15)===before+15);
const typed=w.count(sender,15),typedRows=rows().length;
command(sender,'/letter "'+NAME+'" TYPED-4834');command(sender,'/letter-post-v1 '+encodeURIComponent(NAME)+' TYPED-4834');
yes('the typed and name-carrying letter lines are gone: nothing posts and nothing is taken',rows().length===typedRows&&w.count(sender,15)===typed);
t.done(w);
