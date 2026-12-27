'use strict';
// A choice that has gone to the server is not sent again before its answer:
// the pages of the Esc menu and character creation, pressed as somebody would.
// The server replies explicitly, through the page API the front uses.
const escPages=require('../../tests/fixtures/esc-pages'),who=require('../../tests/fixtures/esc-character');
let pass=0,fail=0;
function yes(name,condition){console.log((condition?'PASS ':'FAIL ')+name);condition?pass++:fail++;}
function copy(v){return JSON.parse(JSON.stringify(v));}
function rig(view){
  const m=escPages();let current=view;
  m.reply=patch=>{current=Object.assign({},current,patch);m.feed(copy(current));};
  m.picks=()=>m.lines.filter(l=>/^\/pick (?!refresh|marks)/.test(l)).concat(m.told.filter(l=>/skills:pick /.test(l)).map(l=>'/'+l.slice(l.indexOf('pick '))));
  m.reply({});return m;
}
const NOW=1800000000000;
// ---- a point in the skill tree
{
  const m=rig(who(NOW));m.open('skill-tree');
  const row=k=>m.all('button[data-skill="'+k+'"]')[0];row('vitality').click();
  m.press('Spend a point');m.press('Spend a point');
  yes('a point is sent once on a quick second press',m.picks().join()==='/pick spend vitality');
  row('burden').click();yes('and every other skill waits for the answer too',m.button('Spend a point').disabled);
  const view=who(NOW);view.points--;m.reply(view);
  yes('the answer gives the button back',!m.button('Spend a point').disabled);
  m.press('Spend a point');yes('and another point can go',m.picks().length===2&&m.picks()[1]==='/pick spend burden');
  m.reply({note:{at:NOW+1,about:'spend',text:'that point was refused'}});
  yes('a refusal says why and gives the button back',/that point was refused/i.test(m.status())&&!m.button('Spend a point').disabled);
  m.press('Spend a point');m.menu.close();m.open('skill-tree');
  yes('an answer that never came does not lock the page: opening it again is a fresh start',!m.button('Spend a point').disabled);
}
// ---- a change of class
{
  const m=rig(who(NOW));m.open('skill-class');
  const change=()=>m.button(/^Change (class|for)/,0);change().click();
  m.press('Miner');m.answer();
  yes('a change of class is sent once, from the box that asks',m.picks().filter(l=>/changeclass/.test(l)).join()==='/pick changeclass miner'&&m.box()==='');
  yes('and nothing else can be changed until the answer',change().disabled);
  m.reply({});yes('the answer gives the buttons back',!change().disabled);
}
// ---- character creation
function making(){
  const m=rig(who.creating(NOW));m.win.thornswoodCreation.open();const c=m.creation();
  c.content.press(/^Smith/);c.content.press(/^Platewright/);c.go('Class');c.content.press(/^Hunter/);
  const v=who.creating(NOW);let left=5;
  v.treeBranches[0].groups[0].skills.forEach(s=>{const n=Math.min(left,s.cap);s.points+=n;left-=n;});v.points=0;
  m.reply({treeBranches:v.treeBranches,points:0,hallDoors:{walking:false,town:'whiterun',choice:1}});
  return m;
}
const sends=m=>m.picks().filter(l=>/^\/pick (profession|class|town)/.test(l));
{
  const m=making(),c=m.creation();
  yes('the door opens creation on its question',c.at().indexOf('Review')===0&&/Confirm and leave the hall/.test(c.text()));
  const go=c.button('Confirm',1)||c.button('Confirm');go.click();go.click();
  yes('Confirm sends the profession, the class and the town once each on a quick second press ('+sends(m).join(' | ')+')',
    sends(m).join('|')==='/pick profession smith platewright|/pick class hunter|/pick town whiterun');
  yes('and says it is sent, unlit',c.foot.button('Sent')&&c.foot.button('Sent').disabled);
  m.reply({mail:1});yes('an unrelated update does not release it',c.foot.button('Sent')&&c.foot.button('Sent').disabled);
  m.reply({note:{at:NOW+5,about:'class',text:'try a different choice'}});
  yes('a refusal says why, gives Confirm back and keeps what was marked',/try a different choice/.test(c.foot.text())&&!c.foot.button('Confirm').disabled&&/Hunter/.test(c.text()));
}
{
  const m=making(),c=m.creation();m.at(NOW);(c.button('Confirm',1)||c.button('Confirm')).click();m.at(NOW+31000);
  yes('with no answer at all for half a minute it says so and can be pressed again',/did not answer/.test(c.foot.text())&&!c.foot.button('Confirm').disabled);
}
{
  const m=rig(who.creating(NOW));m.win.thornswoodCreation.open();const c=m.creation();c.go('Skill tree');
  c.content.press('Put a point in Vitality');c.content.press('Put a point in Vitality');c.content.press('Put a point in Fortitude');
  yes('one point at a time while making a character',m.picks().join()==='/pick spend vitality');
  const v=who.creating(NOW);m.reply({points:5});
  yes('an update that did not spend it does not release it',c.content.button('Put a point in Vitality').disabled);
  v.treeBranches[0].groups[0].skills[0].points=1;m.reply({treeBranches:v.treeBranches,points:4});
  c.content.press('Put a point in Vitality');yes('and the next goes after the answer',m.picks().length===2);
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
