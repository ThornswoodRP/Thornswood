'use strict';
// What staff's Ports and routes page sends -> authenticated queue -> canonical draft.
// The page's own words for a key, two places or minutes that will not do, which it
// never sends: test-esc-staff-look-browser.js.
const standIn=require('../../tests/stand-in-server'),cargo=require('../trade-cargo');
const t=standIn.checks(),yes=t.yes;
const routes={v:1,ports:[
  {key:'solitude',name:'Solitude',hold:'solitude',world:'3c:Skyrim.esm',pos:[100,0,0],crate:'1a001:Skyrim.esm'},
  {key:'windhelm',name:'Windhelm',hold:'windhelm',world:'3c:Skyrim.esm',pos:[200,0,0],crate:'1a002:Skyrim.esm'}
],routes:[]};
const saved=driven=>cargo.saveRegister(cargo.adoptRoutes(cargo.openRegister(null,{driven}),routes));
const w=standIn.world({name:'4557-port-form',settings:{thornswoodTradeShips:true,thornswoodDevs:[1001]},
  files:{'private/trade-cargo.json':saved(false),'private/trade-carts.json':saved(true)}});
try{
  const actor=w.person(0xff004557,{profileId:1001,name:'Port Keeper',cell:'3c:Skyrim.esm',pos:[10,0,0]});
  const other=w.person(0xff004558,{profileId:1002,name:'Visitor',cell:'3c:Skyrim.esm',pos:[10,0,0]});
  const crate=w.idOf('1a003:Skyrim.esm');
  w.record('c2cdb:Skyrim.esm','CONT');w.ref(crate,{base:'c2cdb:Skyrim.esm',cell:'3c:Skyrim.esm',pos:[12,0,0]});
  yes('the full gamemode boots with normal staff ship/cart routes',w.boot());
  if(w.loaded()){
    w.arrive(actor);w.arrive(other);w.run(15000);w.activate(crate,actor);
    for(const [word,file]of[['ship','trade-cargo.json'],['cart','trade-carts.json']]){
      const viewKey=word==='cart'?'thornswoodCartView':'thornswoodShipView';
      w.say(actor,'/'+word+' staff');
      const initial=w.prop(actor,viewKey);
      yes(word+' actual staff response exposes the active draft and opened crate',initial&&initial.mode==='staff'&&initial.draft.ports.length===2&&initial.crate&&initial.crate.here);
      yes(word+' response belongs to the requested transport panel',word==='cart'?initial.kind==='cart'&&initial.word==='/cart':initial.kind!=='cart');
      if(!initial||!initial.draft)continue;
      const before=JSON.stringify(w.readPrivate(file)),pack=JSON.stringify(w.row(actor).inventory);
      for(const bad of['bad key','bad@key',':key','a'.repeat(65)]){
        w.say(actor,'/'+word+' draft port '+bad+' whiterun New Quay');
        yes(word+' the key '+JSON.stringify(bad.slice(0,12))+' is refused by the server too, and nothing changes',
          w.prop(actor,viewKey).draft.ports.length===2&&JSON.stringify(w.readPrivate(file))===before);
      }
      w.say(actor,'/'+word+' draft port north:quay_1.a-b whiterun New Quay');
      const next=w.prop(actor,viewKey);
      yes(word+' a good key reaches the canonical draft once',next.draft.ports.filter(port=>port.key==='north:quay_1.a-b').length===1&&/draft changed/i.test(next.note));
      yes(word+' a valid draft does not commit routes or touch inventory',JSON.stringify(w.readPrivate(file))===before&&JSON.stringify(w.row(actor).inventory)===pack);
      w.say(actor,'/'+word+' draft route windhelm windhelm 60');
      yes(word+' a route from a place to itself is refused',!w.prop(actor,viewKey).draft.routes.length);
      w.say(actor,'/'+word+' draft route windhelm solitude 60');
      yes(word+' a valid route reaches the canonical draft',w.prop(actor,viewKey).draft.routes.some(route=>route.from==='windhelm'&&route.to==='solitude'&&route.minutes===60));
      yes(word+' route drafting retains confirmation and no-write semantics',JSON.stringify(w.readPrivate(file))===before);
      w.say(actor,'/'+word+' close');
    }
    w.say(other,'/ship staff');
    yes('normal server staff authorization remains in force',w.heard(other).some(line=>/Only staff/.test(line)));
    yes('the actual queue and timers record no faults',!w.faults.length&&!w.threw.length);
  }
  t.done(w);
}finally{w.done();}
