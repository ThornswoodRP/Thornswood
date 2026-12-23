'use strict';
// #4780: the server writes the character's view again whenever anything on it
// moves. A page of the Esc menu that shows none of what moved is left as it
// is: the same controls, and the keyboard where it was. A page that does
// show it is drawn again with the keyboard on the same control.
const escPages=require('../../tests/fixtures/esc-pages'),who=require('../../tests/fixtures/esc-character');
let pass=0,fail=0;
function yes(label,ok){console.log((ok?'PASS ':'FAIL ')+label);ok?pass++:fail++;}
const NOW=1800000000000;
const m=escPages();m.at(NOW);m.show('identity',{});
let checked=0;
m.tabs().filter(t=>t!=='inbox').forEach(function(tab){
  m.open(tab);
  const at=()=>m.all('button,input,select,textarea').filter(b=>!b.disabled);
  const before=at(),mid=before[Math.floor(before.length/2)],words=m.text();
  if(!mid)return;
  checked++;
  mid.focus();m.feed(who(NOW));
  const after=at();
  yes(tab+': the same view again leaves every control as it is, and the keyboard where it was',
    after.length===before.length&&after.every((n,i)=>n===before[i])&&m.doc.activeElement===mid&&m.text()===words);
});
yes('every page with a control was read ('+checked+')',checked>=15);
{
  m.open('skill-tree');const row=k=>m.all('button[data-skill="'+k+'"]')[0];
  row('burden').click();row('burden').focus();const old=row('burden');
  m.feed(Object.assign(who(NOW),{points:9}));
  yes('a view that changes the page draws it again, on the same skill, with the keyboard on it',
    row('burden')!==old&&/^9/.test(m.all('.count')[0].textContent)&&/Burden/.test(m.all('.skill-detail')[0].textContent)&&
    m.doc.activeElement&&m.doc.activeElement.getAttribute('data-skill')==='burden');
}
console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
