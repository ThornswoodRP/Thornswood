// ==== thornswood staff scene tools (#6628) ====
// The contract, trust boundary and real-game checks are in
// docs/systems/staff-tools.md. Only server-owned properties reach natives.
(function () {
  'use strict';
  var g = globalThis;
  if (!g.__thornswoodCommandTools || !g.__thornswoodCommandTools.register) {
    throw new Error('Staff scene tools require the registered command catalog.');
  }
  var WORDS = ['/fly', '/phase', '/godmode', '/invisible', '/cleareffects', '/killall'];
  var OWNER = 'thornswoodStaffTools', VISIBLE = 'thornswoodStaffVisible';
  var TAKEOFF = 'private.thornswoodStaffTakeoff';
  var REACH = 1500, MOST = 40, PHASE = 256;
  var GODMODE_SPEED = 50;
  var active = {}, serial = Number(g.__thornswoodStaffToolsSerial) || 0;
  var RUN = serverRunId();

  function tell(pid, text) { if (g.__thornswoodToProfile) { g.__thornswoodToProfile(pid, text); } }
  function report(word, pid, actor, why, extra) {
    var staff = g.__thornswoodStaff;
    if (staff && staff.record) { staff.record(word.slice(1), pid, nameOf(actor), pid, nameOf(actor), why, 0, extra); }
  }
  function nameOf(actor) {
    try { var appearance = mp.get(actor, 'appearance'); return String(appearance && appearance.name || 'staff'); }
    catch (e) { return 'staff'; }
  }
  function pass(pid) { var seen = g.__thornswoodPassSeen; return seen && seen.passes && seen.passes[pid]; }
  function permitted(cmd, word, pid, actor) {
    var staff = g.__thornswoodStaff;
    if (!staff || !staff.authorizeTool || staff.authorizeTool(cmd,pid,actor,word === '/killall' ? 'admin' : 'playtester')) { return false; }
    return mp.get(actor, 'isDead') === false;
  }
  function vec(v) { return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite); }
  function place(actor) {
    var out = {desc: mp.get(actor, 'worldOrCellDesc'), pos: mp.get(actor, 'pos'), rot: mp.get(actor, 'angle')};
    if (typeof out.desc !== 'string' || !out.desc || !vec(out.pos) || !vec(out.rot)) { throw new Error('actor location is unavailable'); }
    return out;
  }
  function movementRefusal(pid, actor) {
    var state = g.__thornswoodStaffState;
    if (!state || !state.frozen) { return 'The staff restraint state is unavailable.'; }
    if (state.frozen[pid]) { return 'Staff have frozen you in place.'; }
    // The jail helper treats an unreadable cell as outside jail. Establish
    // a readable authoritative location before asking that existing helper.
    place(actor);
    var cuffs = g.__thornswoodCuffs, property = g.__thornswoodProperty;
    if (!cuffs || !cuffs.cuffedBy || !property || !property.lockedJailHere) { return 'The restraint checks are unavailable.'; }
    if (cuffs.cuffedBy(actor)) { return 'Your hands are cuffed.'; }
    if (property.lockedJailHere(actor, pid)) { return 'A guard has a cell locked here.'; }
    return '';
  }
  /*
    WHERE A FLIGHT TOOK OFF (#8935). Flight has no collisions, so the place a
    flight reaches can be inside a floor or a wall: on Main on 13 Dec a
    character in god mode ended 60 units under Jorrvaskr's floor, quit, and
    joined again. The server had saved that place and loaded the character
    into it, under the floor, and it fell out of the world.

    A flight that ends in its owner's game comes down where the body fits
    (ownerScript below). A flight that ends with the game gone (a quit, joining
    again, a server restart) has nobody to come down, so the place it reached
    is not one the character stands at. The last place the character stood
    is where the flight took off: saved with the character when flight
    starts, forgotten when the owner's game ends it, and the place the
    character loads at when a session ended in the air (loading below).
  */
  function takeoff(actor, flying, inGame) {
    var saved = mp.get(actor, TAKEOFF);
    if (flying) { if (!saved) { mp.set(actor, TAKEOFF, place(actor)); } return; }
    if (saved && inGame) { mp.set(actor, TAKEOFF, null); }
  }
  function loading(actor) {
    var saved = mp.get(actor, TAKEOFF);
    if (!saved) { return; }
    mp.set(actor, 'locationalData', {cellOrWorldDesc:saved.desc, pos:saved.pos.slice(), rot:saved.rot.slice()});
    mp.set(actor, TAKEOFF, null);
    var pid = Number(mp.get(actor, 'profileId')), stuck = g.__thornswoodStuck;
    if (stuck && stuck.teleported) { stuck.teleported(pid, actor); }
    log('staff tools: ' + Number(actor).toString(16) + ' left the game in flight; it loads where the flight took off, ' +
        saved.desc + ' ' + saved.pos.map(Math.round).join(','));
  }
  function publish(actor, row, gone) {
    var seq = ++serial; g.__thornswoodStaffToolsSerial = serial;
    row.flight = (row.fly === true || row.godmode === true) && !movementRefusal(row.pid,Number(actor));
    takeoff(actor, row.flight, !gone);
    var current = pass(row.pid), until = current ? Number(current.x) : 0;
    row.until = until;
    mp.set(actor, OWNER, {fly: row.flight, godmode: row.godmode === true, seq: seq,run:RUN,until:until});
    mp.set(actor, VISIBLE, {invisible: row.invisible === true, seq: seq,run:RUN,until:until});
  }
  function inGame(actor, row) {
    var online = mp.get(0, 'onlinePlayers');
    return Array.isArray(online) && online.indexOf(Number(actor)) >= 0 &&
      !!row.life && mp.getActorRuntimeIdentity(Number(actor)) === row.life;
  }
  function revoke(actor, row, why) {
    row.speed = false;
    if (row.godmode) {
      var needs = g.__thornswoodNeeds;
      try { if (needs && needs.settle) { needs.settle(Number(actor)); } }
      catch (e) { log('staff tools: needs could not settle before revocation: ' + e); }
      mp.set(actor, 'isGodMode', false);
      try { if (needs && needs.godmodeChanged) { needs.godmodeChanged(Number(actor)); } }
      catch (e) { log('staff tools: needs could not redraw after revocation: ' + e); }
    }
    // A session that cannot be read as the owner's game is taken as ended:
    // the takeoff is kept for the next load, and the revocation goes on.
    var gone = true;
    try { gone = !inGame(actor, row); }
    catch (e) { log('staff tools: could not read whether ' + actor + ' is in its owner\'s game; its takeoff is kept: ' + e); }
    publish(actor, {}, gone);
    delete active[actor];
    report('/tools-off', row.pid, Number(actor), why);
  }
  function tick() {
    Object.keys(active).forEach(function (key) {
      var row = active[key], actor = Number(key);
      try {
        var current = pass(row.pid), roles = g.__thornswoodCommandRoles;
        var online = mp.get(0, 'onlinePlayers');
        if (!Array.isArray(online) || online.indexOf(actor) < 0 ||
            Number(mp.get(actor, 'profileId')) !== row.pid || mp.get(actor, 'isDead') !== false ||
            mp.getActorRuntimeIdentity(actor) !== row.life ||
            !current || !(Number(current.x) > Date.now()) || !roles || !roles.playtester || (!roles.playtester(row.pid)&&!(g.__thornswoodStaffPermissions&&(g.__thornswoodStaffPermissions.allows(row.pid,'movement','playtester')||g.__thornswoodStaffPermissions.allows(row.pid,'visibility','playtester')))) ||
            (row.godmode && mp.get(actor, 'isGodMode') !== true)||
            (g.__thornswoodStaffPermissions && ((row.fly||row.godmode)&&!g.__thornswoodStaffPermissions.allows(row.pid,'movement','playtester')||row.invisible&&!g.__thornswoodStaffPermissions.allows(row.pid,'visibility','playtester')))) {
          revoke(actor, row, 'The staff session or its authority ended.'); return;
        }
        if (Number(current.x) !== row.until) { publish(actor,row); }
        var restrained = movementRefusal(row.pid, actor);
        if (row.flight && restrained) {
          row.fly = false; publish(actor, row);
          report('/fly', row.pid, actor, 'off: movement is restrained');
          tell(row.pid, 'Flight ended because movement is restrained.');
        }
        else if (!row.flight && (row.fly || row.godmode) && !restrained) { publish(actor,row); }
        if (row.speed && restrained) {
          row.speed = false;
          g.__thornswoodNeeds.refreshEffects(actor);
          report('/godmode', row.pid, actor, 'speed off: movement is restrained');
          tell(row.pid, 'The god mode speed boost ended because movement is restrained.');
        }
      } catch (e) {
        // Failure to read authority must revoke, never renew, a privilege.
        try { revoke(actor, row, 'Staff authority could not be checked.'); }
        catch (failure) { log('staff tools: could not revoke actor ' + actor + ': ' + failure); }
      }
    });
  }
  function toggle(words, current) {
    if (!words.length) { return !current; }
    if (words.length !== 1 || (words[0] !== 'on' && words[0] !== 'off')) { return null; }
    return words[0] === 'on';
  }
  function speedBonus(actor) {
    var row = active[actor];
    if (!row || !row.godmode || !row.speed) return 0;
    var current = pass(row.pid);
    return current && Number(current.x) > Date.now() ? GODMODE_SPEED : 0;
  }
  function godmodeSpeed(words, row, pid, actor) {
    var on = toggle(words, !!row.speed);
    if (on === null) { tell(pid, 'Use /godmode speed on or /godmode speed off.'); return; }
    if (on) {
      if (!row.godmode || mp.get(actor, 'isGodMode') !== true) {
        tell(pid, 'Turn on god mode before enabling the speed boost.');
        return;
      }
      var refusal = movementRefusal(pid, actor);
      if (refusal) { tell(pid, refusal + ' The speed boost is unavailable.'); return; }
    }
    if (on === !!row.speed) return;
    row.speed = on;
    g.__thornswoodNeeds.refreshEffects(actor);
    tell(pid, 'God mode speed boost is ' + (on ? 'on.' : 'off.'));
    report('/godmode', pid, actor, 'speed ' + (on ? 'on' : 'off'));
  }
  function killable(id, cell, origin, actor) {
    var population = g.__thornswoodNpcPopulation, runtime = g.__thornswoodNpcRuntime;
    if (!population || !population.staffKillable || !population.staffKillable(id)) { return false; }
    // Hostile as the NPC runtime judges a fight, toward the staff member who
    // asks: a remembered blow, a held fight, aggression, faction reactions
    // and the aggro radius (#9618). Aggression alone left out wolves, which
    // are Unaggressive and fight through their aggro radius.
    if (!runtime || !runtime.hostileTo || runtime.hostileTo(id, actor) !== true) { return false; }
    // This native answer establishes actor type, ownership and authored NPC
    // flags. A missing field is not evidence that an actor is safe to kill.
    var s = mp.getNpcAIState(id);
    if (!s || !Number.isInteger(s.profileId) || s.profileId >= 0 ||
        s.isHuman !== false || s.isConnected !== false || s.isServerControlled !== true ||
        s.isEssential !== false || s.isProtected !== false || s.isUnique !== false ||
        s.isDead !== false || s.isDisabled !== false || s.cellOrWorld !== cell || !vec(s.pos)) { return false; }
    return Math.hypot(s.pos[0]-origin[0], s.pos[1]-origin[1], s.pos[2]-origin[2]) <= REACH;
  }
  function killall(pid, actor) {
    var here = place(actor), cell = mp.getIdFromDesc(here.desc);
    if (!Number.isInteger(cell) || cell <= 0) { throw new Error('cell identity is unavailable'); }
    // The native takes the cell's desc, as mp.get answers worldOrCellDesc,
    // never its number. Until 13 Dec 2026 this passed the number, so every
    // /killall threw "Expected 'cellOrWorldDesc' to be string" and its
    // failure ended the god mode of the staff who used it, in the middle of
    // the fight they used it in (#9000).
    var nearby = mp.getNeighborsByPosition(here.desc, here.pos);
    if (!Array.isArray(nearby)) { throw new Error('nearby actors are unavailable'); }
    var candidates = [], seen = {}, failed = [], killed = [];
    nearby.forEach(function (id) {
      if (!Number.isInteger(id) || id <= 0 || id === actor || seen[id]) { return; }
      seen[id] = true;
      try {
        if (!killable(id, cell, here.pos, actor)) { return; }
        var pos = mp.getNpcAIState(id).pos;
        candidates.push({id:id, distance:Math.hypot(pos[0]-here.pos[0],pos[1]-here.pos[1],pos[2]-here.pos[2])});
      } catch (e) { /* An unreadable actor is excluded, never presumed an NPC. */ }
    });
    candidates.sort(function (a,b) { return a.distance-b.distance || a.id-b.id; });
    candidates.slice(0,MOST).forEach(function (target) {
      try {
        // Recheck immediately before the write, including all identity flags.
        if (!killable(target.id,cell,here.pos,actor)) { failed.push(target.id); return; }
        mp.set(target.id,'isDead',true);
        if (mp.get(target.id,'isDead') === true) { killed.push(target.id); }
        else { failed.push(target.id); }
      } catch (e) { failed.push(target.id); }
    });
    tell(pid, 'Ended ' + killed.length + ' nearby hostile NPCs. ' + failed.length + ' could not be ended. People and protected NPCs were excluded.');
    report('/killall',pid,actor,'Nearby hostile NPCs only.',{killed:killed,failed:failed,limit:MOST,reach:REACH});
  }
  function command(cmd, word, words, pid, actor) {
    if (WORDS.indexOf(word) === -1) { return false; }
    try {
      if (!permitted(cmd,word,pid,actor)) { tell(pid,'That tool needs your proven playtest or admin session and its current living character.'); return true; }
      var key = word.slice(1), row = active[actor] || {pid:pid,fly:false,godmode:false,invisible:false};
      if (key === 'fly' || key === 'godmode' || key === 'invisible') {
        var actorRuntime = mp.getActorRuntimeIdentity(actor);
        if (typeof actorRuntime !== 'string' || !actorRuntime) {
          throw new Error('actor runtime authority is unavailable');
        }
        if (row.life && row.life !== actorRuntime) {
          revoke(actor,row,'Actor runtime authority changed.');
          row = {pid:pid,fly:false,godmode:false,invisible:false};
        }
        row.life = actorRuntime;
        if (key === 'godmode' && words[0] === 'speed') {
          godmodeSpeed(words.slice(1), row, pid, actor);
          return true;
        }
        var on = toggle(words,row[key]);
        if (on === null) { tell(pid,'Use ' + word + ' on or ' + word + ' off.'); return true; }
        if (key === 'fly' && on) {
          var refusal = movementRefusal(pid,actor);
          if (refusal) { tell(pid,refusal + ' Flight is unavailable.'); return true; }
        }
        if (key === 'godmode') {
          if (typeof mp.get(actor,'isGodMode') !== 'boolean') { throw new Error('the server damage-protection API is unavailable'); }
          var modeNeeds = g.__thornswoodNeeds;
          if (!modeNeeds || !modeNeeds.settle || !modeNeeds.godmodeChanged) { throw new Error('the needs mode API is unavailable'); }
          modeNeeds.settle(actor);
          mp.set(actor,'isGodMode',on);
          if (!on) { row.speed = false; }
          // Patrick, 13 Dec 2026 (#8995, answer A): god mode on somebody down
          // stands them up the way a stabilize does. A body god mode keeps
          // alive cannot have its down end in the death the clock waits for.
          // The dead are refused above (permitted) and stay dead.
          var hurt = g.__thornswoodHurt;
          if (on && hurt && hurt.read && hurt.standUp && hurt.read(actor).down) {
            var stood = hurt.standUp(actor, 'god mode');
            if (stood) { tell(pid, stood); }
          }
        }
        row[key] = on; active[actor] = row; publish(actor,row);
        if (key === 'godmode') { modeNeeds.godmodeChanged(actor); }
        tell(pid,word + ' is ' + (on ? 'on.' : 'off.') +
          (key === 'fly' && !on && row.godmode ? ' God mode still enables flight while movement is unrestricted.' : ''));
        report(word,pid,actor,on ? 'on' : 'off');
        if (!row.fly && !row.godmode && !row.invisible) { delete active[actor]; }
        return true;
      }
      if (words.length) { tell(pid,word + ' takes no target or other arguments.'); return true; }
      if (key === 'phase') {
        var noMove = movementRefusal(pid,actor);
        if (noMove) { tell(pid,noMove + ' Phasing is unavailable.'); return true; }
        var here = place(actor), heading = here.rot[2] * Math.PI / 180;
        var pos = [here.pos[0]+Math.sin(heading)*PHASE,here.pos[1]+Math.cos(heading)*PHASE,here.pos[2]].map(Math.fround);
        var stuck = g.__thornswoodStuck;
        if (!stuck || !stuck.teleported) { throw new Error('teleport history is unavailable'); }
        mp.set(actor,'locationalData',{cellOrWorldDesc:here.desc,pos:pos,rot:here.rot.slice()});
        var confirmed = place(actor);
        if (confirmed.desc !== here.desc || confirmed.pos.some(function(n,i){return n !== pos[i];})) {
          throw new Error('the native phase move was not applied');
        }
        stuck.teleported(pid,actor);
        report(word,pid,actor,'Forward in the same cell.',{from:here.pos,to:pos});
        tell(pid,'Moved a short distance forward.'); return true;
      }
      if (key === 'cleareffects') {
        var needs = g.__thornswoodNeeds;
        if (!needs || !needs.clearIntoxication) { throw new Error('intoxication state is unavailable'); }
        needs.clearIntoxication(actor);
        report(word,pid,actor,'Alcohol and drug effects cleared.');
        tell(pid,'Your alcohol and drug effects are cleared.'); return true;
      }
      killall(pid,actor); return true;
    } catch (e) {
      // What the failure ended is said with it (#9000): a god mode ended in
      // silence left staff fighting on as if still protected.
      var ended = [];
      if (active[actor]) {
        var was = active[actor];
        ['fly','godmode','invisible'].forEach(function (m) { if (was[m]) { ended.push('/' + m); } });
        try { revoke(actor,active[actor],'The tool could not be applied.'); }
        catch (revokeError) { log('staff tools: could not revoke after tool failure: ' + revokeError); }
      }
      tell(pid,'The staff tool could not complete. The server log says why.' +
        (ended.length ? ' ' + ended.join(', ') + (ended.length > 1 ? ' are' : ' is') + ' off now.' : ''));
      log('staff tools: ' + word + ' for profile ' + pid + ' failed: ' + e);
      return true;
    }
  }
  function shutdown() {
    var failures = [];
    Object.keys(active).forEach(function(id) {
      try { revoke(Number(id),active[id],'The staff tools reloaded.'); }
      catch (e) { failures.push(e); log('staff tools: could not withdraw actor '+id+' during reload: '+e); }
    });
    // One destroyed/unreadable actor cannot leave every other mode enabled.
    // Still fail the reload visibly and retain the old authority timer.
    if (failures.length) { throw failures[0]; }
  }
  /*
    WHERE A FLIGHT ENDS (#9533). The game's collision switch looks at nothing
    when it goes back on: a body inside a wall when flight ends is shut inside
    it. On Main on 17 Dec a tester in god mode, which is flight, was stuck in
    a dungeon's wall that way. So the owner's game finds where the body fits
    first, moves it there, and only then switches collisions on.

    The places it asks about are where the body is, straight down from there,
    and where the flight has been, nearest first. sp.checkDungeonGeometry says
    whether a body has ground, headroom and space at a place. A house seen from
    outdoors is a hollow shell with ground and room inside and no way out, so
    outdoors a place close by with nothing far above it comes before one under
    a roof. Flight stays on until it has answered. A flight with no such place in reach, high in open
    air, ends where it is, and the character falls as the game has it.
  */
  function ownerScript() {
    return [
      '(function(){',
      'var sp=ctx.sp,v=ctx.value||{},st=ctx.state;if(!sp){return;}',
      'var store=sp.storage;if(!store){sp.printConsole("staff tools: native mode storage unavailable");return;}',
      'var allowed=v.run==='+JSON.stringify(RUN)+'&&Number(v.until)>Date.now();',
      'var fly=allowed&&v.fly===true,god=allowed&&v.godmode===true,flying=store.thornswoodStaffFlight===true;',
      'var signature=String(v.seq)+"|"+allowed,fresh=st.thornswoodToolAttempt!==signature;st.thornswoodToolAttempt=signature;',
      'var STEP=64,REACH=4000,DROP=128,BATCH=6,NEAR=8,BODY=128,SKY=1024;',
      'function far(a,b){return Math.sqrt((a[0]-b[0])*(a[0]-b[0])+(a[1]-b[1])*(a[1]-b[1])+(a[2]-b[2])*(a[2]-b[2]));}',
      'function here(){',
      ' var me=sp.Game.getPlayer(),at=me.getWorldSpace()||me.getParentCell();',
      ' return at?{place:at.getFormID(),outdoors:!!me.getWorldSpace(),pos:[me.getPositionX(),me.getPositionY(),me.getPositionZ()]}:null;',
      '}',
      'function flight(on){sp.Debug.toggleCollisions();store.thornswoodStaffFlight=on;store.thornswoodStaffTrail=null;st.thornswoodLanding=null;}',
      'function remember(){',
      ' var h=here();if(!h){return;}',
      ' var t=store.thornswoodStaffTrail;if(!t||t.place!==h.place){t=store.thornswoodStaffTrail={place:h.place,points:[],last:null};}',
      ' if(t.last&&far(t.last,h.pos)<STEP){return;}t.last=h.pos;',
      ' var known=false;t.points=t.points.filter(function(p){var d=far(p,h.pos);if(d<STEP){known=true;}return d<=REACH;});',
      ' if(!known){t.points.push(h.pos);}',
      '}',
      'function places(h){',
      ' var t=store.thornswoodStaffTrail,out=[h.pos];',
      ' for(var d=DROP;d<=REACH;d+=DROP){out.push([h.pos[0],h.pos[1],h.pos[2]-d]);}',
      ' if(t&&t.place===h.place){out=out.concat(t.points.filter(function(p){return far(p,h.pos)<=REACH;}));}',
      ' out.sort(function(a,b){return far(a,h.pos)-far(b,h.pos);});',
      ' var open=h.outdoors?out.filter(function(p){return far(p,h.pos)<=SKY;}):[];',
      ' return open.map(function(p){return {pos:p,radius:32,height:SKY};}).concat(out.map(function(p){return {pos:p,radius:32,height:BODY};}));',
      '}',
      'function land(){',
      ' if(sp.Ui.isMenuOpen("Loading Menu")){return;}',
      ' var h=here(),job=st.thornswoodLanding;if(!h){return;}',
      ' if(!job||job.place!==h.place){job=st.thornswoodLanding={place:h.place,places:places(h),next:0,busy:false,spot:null,moved:false,why:""};}',
      ' if(job.why){sp.printConsole("staff tools: flight ends where it is: "+job.why);flight(false);return;}',
      ' if(job.busy){return;}',
      ' if(job.spot){',
      '  if(job.moved||far(job.spot,h.pos)<=NEAR){flight(false);return;}',
      '  job.busy=true;',
      '  sp.Game.getPlayer().setPosition(job.spot[0],job.spot[1],job.spot[2]).then(function(){job.busy=false;job.moved=true;},function(e){job.busy=false;job.why=String(e);});',
      '  return;',
      ' }',
      ' var ask=job.places.slice(job.next,job.next+BATCH);',
      ' if(!ask.length){job.why="no ground with room for the body within reach";return;}',
      ' var answer;',
      ' try{answer=sp.checkDungeonGeometry(h.place,ask);}',
      // The engine takes one question at a time, and a dungeon may be asking its own.
      ' catch(e){if(/already queued/.test(String(e))){return;}job.why=String(e);return;}',
      ' job.busy=true;',
      ' answer.then(function(said){',
      '  job.busy=false;',
      '  for(var i=0;i<ask.length;i++){if(said[i]&&said[i].status==="valid"){job.spot=[ask[i].pos[0],ask[i].pos[1],said[i].groundZ];return;}}',
      '  if(said[0]&&said[0].status==="unloaded"&&job.next===0){if(st.thornswoodLanding===job){st.thornswoodLanding=null;}return;}',
      '  job.next+=ask.length;',
      ' },function(e){job.busy=false;job.why=String(e);});',
      '}',
      'try {',
      ' if(fresh&&store.thornswoodStaffGod!==god){sp.Debug.setGodMode(god);store.thornswoodStaffGod=god;}',
      ' if(fly){st.thornswoodLanding=null;if(!flying&&fresh){flight(true);}if(store.thornswoodStaffFlight===true){remember();}}',
      ' else if(flying){try{land();}catch(e){sp.printConsole("staff tools: flight ends where it is: "+e);flight(false);}}',
      '}catch(e){if(fresh){sp.printConsole("staff tools: could not apply native mode: "+e);}}',
      '})();'
    ].join('\n');
  }
  function visibilityScript() {
    return [
      '(function(){var v=ctx.value||{},a=ctx.sp.Actor.from(ctx.refr);if(!a){return;}',
      'var invisible=v.run==='+JSON.stringify(RUN)+'&&Number(v.until)>Date.now()&&v.invisible===true;if(ctx.state.thornswoodStaffInvisible===invisible){return;}',
      'try{a.setAlpha(invisible?0:1,false);ctx.state.thornswoodStaffInvisible=invisible;}',
      'catch(e){ctx.sp.printConsole("staff tools: could not apply visibility: "+e);}})();'
    ].join('\n');
  }
  mp.makeProperty(OWNER,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:ownerScript(),updateNeighbor:''});
  mp.makeProperty(VISIBLE,{isVisibleByOwner:true,isVisibleByNeighbors:true,updateOwner:visibilityScript(),updateNeighbor:visibilityScript()});
  // The loader clears property registrations on reload. Re-register before
  // the old module withdraws its values, or its writes would be refused.
  if (g.__thornswoodStaffTools) { g.__thornswoodStaffTools.shutdown(); }
  if (g.__thornswoodStaffToolsTimer) { clearInterval(g.__thornswoodStaffToolsTimer); }
  g.__thornswoodStaffToolsTimer = setInterval(guard('staffToolAuthority',tick),1000);
  g.__thornswoodStaffTools = {words:WORDS,command:command,tick:tick,ownerScript:ownerScript,visibilityScript:visibilityScript,
    speedBonus:speedBonus,loading:loading,
    isInvisible:function(actor){var row=active[actor];return !!(row && row.invisible && pass(row.pid) && Number(pass(row.pid).x)>Date.now());},
    shutdown:shutdown};
  g.__thornswoodCommandTools.register('scene-tools',{
    command:function(cmd,word,parts,pid,actor){return command(cmd,word,parts.slice(1),pid,actor);},
    help:[
      {word:'/fly',role:'playtester',syntax:'/fly [on|off]',text:'Toggle collision-free flight for yourself; restraints still apply.'},
      {word:'/phase',role:'playtester',syntax:'/phase',text:'Move a short distance forward within this cell; restraints still apply.'},
      {word:'/godmode',role:'playtester',syntax:'/godmode [on|off|speed on|speed off]',text:'Toggle god mode or its optional movement speed boost.'},
      {word:'/invisible',role:'playtester',syntax:'/invisible [on|off]',text:'Hide or show your character.'},
      {word:'/cleareffects',role:'playtester',syntax:'/cleareffects',text:'Clear your alcohol and drug effects without removing injuries or disease.'},
      {word:'/killall',role:'admin',syntax:'/killall',text:'End up to 40 nearby ordinary hostile NPCs; people and protected actors are excluded.'}
    ]
  });
})();
// ==== end thornswood staff scene tools ====
