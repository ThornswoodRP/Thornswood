'use strict';
// Ride a horse and Fight from the saddle are bought with skill points on
// every server whose engine seats riders (its mount authority), Main as well
// as Dev, with no setting that turns them off (Patrick, 23 Dec 2026: Ride a
// horse could not be found; it was offered on Dev only). The old Dev test
// list that let named characters ride without the skill is gone.
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const actorId = 0xff00f001;
function exercise(realm, native) {
  const w = standIn.world({name:'mount-skills-'+realm+(native?'':'-old-engine'),settings:{thornswoodServer:realm,
    thornswoodMountedSkillsEnabled:false,thornswoodMountedTestCharacters:[{desc:'',profileId:606,ride:true,saddle:true}]}});
  const actor = w.person(actorId, {profileId:606,name:'Rider',character:{points:5}});
  yes(realm+' world boots',w.boot());
  if (!native) delete w.mp().supportsMountAuthority;
  w.mp().getServerSettings().thornswoodMountedTestCharacters[0].desc = w.descOf(actorId);
  w.arrive(actor); w.run(30000);
  function current(){return w.prop(actorId,'thornswoodCharacter')||{};}
  const label = realm+(native?'':' without mount authority');
  yes(label+': the old off setting and test list change nothing',(current().mountPolicy===1)===native && !current().mountTest);
  yes(label+': the owner starts with explicit empty skills', !!current().unlocks &&
    !current().unlocks.ride && !current().unlocks.rob);
  w.say(actorId,'/pick unlock saddle');w.run(1000);
  yes(label+': Fight from the saddle needs Ride a horse first',current().points===5 && !(current().unlocks||{}).saddle);
  w.say(actorId,'/pick unlock ride');w.run(1000);
  yes(label+': Ride a horse costs one point where riding works',current().points===(native?4:5) && !!(current().unlocks||{}).ride===native);
  w.say(actorId,'/pick unlock ride');w.run(1000);
  yes(label+': buying it twice never charges again',current().points===(native?4:5));
  w.say(actorId,'/pick unlock saddle');w.run(1000);
  yes(label+': Fight from the saddle costs two more',current().points===(native?2:5) && !!(current().unlocks||{}).saddle===native);
  if (native) {
    w.say(actorId,'/pick unlock rob');w.run(1000);
    yes(label+': buying Pickpocket sends both skills on this same connection',
      current().points===0 && current().unlocks.ride===1 && current().unlocks.rob===2);
  }
  t.done(w);
}
exercise('dev',true);
exercise('main',true);
exercise('main',false);
