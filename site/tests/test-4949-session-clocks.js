'use strict';
// Render the real session table and chat export in three host
// zones. In particular the two repeated autumn hours must stay distinguishable.
const cp=require('node:child_process');
if(!process.env.SESSION_CLOCK_CHILD){
 let failed=0;
 for(const zone of ['UTC','America/Denver','Asia/Kolkata']){
  const r=cp.spawnSync(process.execPath,[__filename],{windowsHide:true,encoding:'utf8',env:{...process.env,TZ:zone,SESSION_CLOCK_CHILD:'1'}});
  console.log(zone+'\n'+r.stdout);if(r.status!==0){failed++;console.error(r.stderr);}
 }
 process.exitCode=failed?1:0;
}else{
 const hub=require('../../tests/fixtures/hub-page')({run:true}),ctx=hub.win;
 let pass=0,fail=0;const yes=(name,ok)=>{console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;};
 const first=Date.parse('2026-11-01T07:30:00Z'),second=Date.parse('2026-11-01T08:30:00Z');
 // The table leaves off the current UTC year. Read the same session on
 // both sides of New Year, even when the host is on a different day.
 function tableAt(instant){
  const now=Date.parse(instant);
  ctx.Date=class extends Date{
   constructor(...args){super(...(args.length?args:[now]));}
   static now(){return now;}
  };
  return ctx.sessionTable([{start:first,end:second,who:'123',session:'a',channel:'dev',profile:1}]);
 }
 const sameYear=tableAt('2026-12-31T23:59:59Z');
 yes('session endpoints name UTC and distinguish both repeated hours',
     sameYear.includes('data-label="Started">1 Nov 07:30 UTC</td>')&&sameYear.includes('data-label="Stopped">1 Nov 08:30 UTC</td>'));
 const nextYear=tableAt('2027-01-01T00:00:00Z');
 yes('both endpoints gain the year at midnight UTC',
     nextYear.includes('data-label="Started">1 Nov 2026 07:30 UTC</td>')&&nextYear.includes('data-label="Stopped">1 Nov 2026 08:30 UTC</td>'));
 const text=ctx.chatText([{at:first,name:'A',text:'first',proven:true},{at:second,name:'A',text:'second',proven:true}]);
 yes('downloaded chat carries dated UTC stamps for both instants',text.includes('2026-11-01 07:30:00 UTC  A: first')&&text.includes('2026-11-01 08:30:00 UTC  A: second'));
 yes('missing endpoints are said, never made up',ctx.sessionTable([{who:'123',session:'b',channel:'dev'}]).split('not sent').length===3);
 yes('unusable timestamps cannot become a false date or an exception',ctx.sessionTime('bad')==='unknown'&&ctx.sessionTime(null)==='unknown'&&ctx.whenUtc('bad')===''&&ctx.whenUtc(null)==='');
 console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
}
