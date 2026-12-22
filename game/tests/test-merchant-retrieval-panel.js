'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const page=require('../../tests/fixtures/panel-page.js')();
page.run('thornswood-merchant.js',fs.readFileSync(path.join(__dirname,'../../game/ui/thornswood-merchant.js'),'utf8'));
for(const [state,drawn] of [['available',0],['open',0],['open',1]]) {
 page.win.thornswoodMerchant.setData({open:true,sessionId:'retrieval',trader:'Cook',place:'Whiterun',purse:0,offers:[],quests:[{
  id:'dispatch',name:'The dispatch',kind:'retrieval',who:'Open to anyone',state,drawn,gold:60,hours:12,
  locations:'Halted Stream Camp. Return to the Eastmarch Cook.',canTake:state==='available',canReturn:drawn===1,canAbandon:state==='open'
 }]});
 const body=page.doc.getElementById('ts-merchant-body').innerHTML;
 assert.match(body,/60 gold/);assert.match(body,/Eastmarch Cook/);assert.match(body,state==='open'?/Progress/:/12 h after/);
 assert(!body.includes('undefined'),'retrieval terms do not use scarce-only ask or holds fields');
 if(state==='open')assert.match(body,drawn?/>Found</ : /Not found yet/);
 if(drawn===1)assert.match(body,/data-action="return"[^>]*>Turn in work/);
}
console.log('PASS actual retrieval panel reward, destination, rest, collection status and return action');
