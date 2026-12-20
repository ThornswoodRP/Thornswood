'use strict';
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const actorId = 0xff00f001, otherId = 0xff00f002;
function exercise(realm, native) {
  const test = {desc:'',profileId:606,ride:true,saddle:false};
  const w = standIn.world({name:'mount-test-bridge-'+realm,settings:{thornswoodServer:realm,thornswoodMountedTestCharacters:[test]}});
  test.desc = w.descOf(actorId);
  const actor = w.person(actorId, {profileId:606,name:'Mount test',character:{points:5}});
  const other = w.person(otherId, {profileId:607,name:'Other',character:{points:5}});
  yes(realm+' test world boots',w.boot());
  if (native) w.mp().supportsMountAuthority = () => true;
  w.mp().getServerSettings().thornswoodMountedTestCharacters=[test];
  w.arrive(actor); w.arrive(other); w.run(30000);
  function current(id){return w.prop(id,'thornswoodCharacter')||{};}
  const expected = realm==='dev' && native;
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
  t.done(w);
}
exercise('dev',true);
exercise('main',true);
exercise('dev',false);
