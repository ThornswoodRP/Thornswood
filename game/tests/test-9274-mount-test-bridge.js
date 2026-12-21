'use strict';
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const actorId = 0xff00f001, otherId = 0xff00f002;
function exercise(realm, native) {
  const test = {desc:'',profileId:606,ride:true,saddle:false};
  const w = standIn.world({name:'mount-test-bridge-'+realm,settings:{thornswoodServer:realm,thornswoodMountedSkillsEnabled:false,thornswoodMountedTestCharacters:[test]}});
  test.desc = w.descOf(actorId);
  const actor = w.person(actorId, {profileId:606,name:'Mount test',character:{points:5}});
  const other = w.person(otherId, {profileId:607,name:'Other',character:{points:5}});
  yes(realm+' test world boots',w.boot());
  if (native) w.mp().supportsMountAuthority = () => true;
  w.mp().getServerSettings().thornswoodMountedTestCharacters=[test];
  w.arrive(actor); w.arrive(other); w.run(30000);
  function current(id){return w.prop(id,'thornswoodCharacter')||{};}
  const expected = realm==='dev' && native;
  const rules = w.mp().getServerSettings();
  yes(realm+' hidden test policy is separate from permanent purchase availability',current(actor).mountPurchases===0);
  w.say(actor,'/pick unlock ride'); w.run(1000);
  yes(realm+' hidden test mode cannot charge a point',current(actor).points===5 && !(current(actor).unlocks||{}).ride);
  yes(realm+' capability and exact identity gate the test permission', (current(actor).mountPolicy===1)===expected);
  yes(realm+' other character cannot gain the temporary skill',current(other).mountPolicy!==1);
  yes(realm+' test mode spends no points and records no permanent unlock',current(actor).points===5 && !(current(actor).unlocks||{}).ride && !(current(actor).unlocks||{}).saddle);
  if(expected) {
    yes('Dev riding test can keep saddle combat off',current(actor).mountTest.ride===true && current(actor).mountTest.saddle===false);
    w.mp().getServerSettings().thornswoodMountedTestCharacters[0].saddle=true;
    w.say(actor,'/pick refresh');w.run(1000);
    yes('Dev saddle test can be enabled separately without points',current(actor).mountTest.saddle===true && current(actor).points===5);
    w.mp().getServerSettings().thornswoodMountedTestCharacters=[];
    w.say(actor,'/pick refresh');w.run(1000);
    yes('Removing the explicit assignment revokes test permission',current(actor).mountPolicy===0 && !current(actor).mountTest);
  }
  // The setting is only supplied to this isolated stand-in. Actual realm
  // configuration keeps it absent until approval of graphical proof.
  delete rules.thornswoodMountedSkillsEnabled;
  w.say(other,'/pick unlock saddle');w.run(1000);
  yes(realm+' saddle purchase cannot bypass Ride prerequisite',current(other).points===5 && !(current(other).unlocks||{}).saddle);
  w.say(other,'/pick unlock ride');w.run(1000);
  yes(realm+' permanent ride enabled only by Dev, native and explicit setting',current(other).points===(expected?4:5) && !!(current(other).unlocks||{}).ride===expected);
  w.say(other,'/pick unlock ride');w.run(1000);
  yes(realm+' duplicate purchase never charges again',current(other).points===(expected?4:5));
  w.say(other,'/pick unlock saddle');w.run(1000);
  yes(realm+' saddle costs two and records separate earned unlock',current(other).points===(expected?2:5) && !!(current(other).unlocks||{}).saddle===expected);
  rules.thornswoodMountedSkillsEnabled=false;
  w.say(other,'/pick refresh');w.run(1000);
  yes(realm+' disabling the switch revokes permission but never deletes earned points or purchases',current(other).mountPolicy===0 && current(other).mountPurchases===0 && current(other).points===(expected?2:5));
  t.done(w);
}
exercise('dev',true);
exercise('main',true);
exercise('dev',false);
