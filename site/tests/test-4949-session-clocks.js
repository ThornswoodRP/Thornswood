'use strict';
// Render the real session table and chat export in three host
// zones. In particular the two repeated autumn hours must stay distinguishable.
const cp=require('node:child_process');
if(!process.env.SESSION_CLOCK_CHILD){
 let failed=0;
 for(const zone of ['UTC','America/Denver','Asia/Kolkata']){
  const r=cp.spawnSync(process.execPath,[__filename],{encoding:'utf8',env:{...process.env,TZ:zone,SESSION_CLOCK_CHILD:'1'}});
  console.log(zone+'\n'+r.stdout);if(r.status!==0){failed++;console.error(r.stderr);}
 }
 process.exitCode=failed?1:0;
}else{
 const hub=require('../../tests/fixtures/hub-page')({run:true}),ctx=hub.win;
 let pass=0,fail=0;const yes=(name,ok)=>{console.log((ok?'PASS ':'FAIL ')+name);ok?pass++:fail++;};
 const first=Date.parse('2026-11-01T07:30:00Z'),second=Date.parse('2026-11-01T08:30:00Z');
 const table=ctx.sessionTable([{start:first,end:second,who:'123',session:'a',channel:'dev',profile:1}]);
 yes('session endpoints name UTC and distinguish both repeated hours',table.includes('1 Nov 07:30 UTC')&&table.includes('1 Nov 08:30 UTC'));
 const text=ctx.chatText([{at:first,name:'A',text:'first',proven:true},{at:second,name:'A',text:'second',proven:true}]);
 yes('downloaded chat carries dated UTC stamps for both instants',text.includes('2026-11-01 07:30:00 UTC  A: first')&&text.includes('2026-11-01 08:30:00 UTC  A: second'));
 yes('missing endpoints are said, never made up',ctx.sessionTable([{who:'123',session:'b',channel:'dev'}]).split('not sent').length===3);
 yes('unusable timestamps cannot become a false date or an exception',ctx.sessionTime('bad')==='unknown'&&ctx.sessionTime(null)==='unknown'&&ctx.whenUtc('bad')===''&&ctx.whenUtc(null)==='');
 console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
}
