// NPC SERVER STARTUP BEGIN
(function () {
const owner={};
globalThis.__thornswoodNpcStartupOwner=owner;
let merchants=null,trading=null,population=null,runtime=null;
function current() {
  if(globalThis.__thornswoodNpcStartupOwner!==owner) throw new Error('NPC startup ownership is revoked');
}
function cleanup(key,value,method) {
  if(value && typeof value[method]==='function') {
    try {value[method]();} catch(error) {log('NPC startup cleanup failed: '+error);}
  }
  if(globalThis[key]===value) globalThis[key]=null;
}
/*
  WHETHER THE PREVIOUS LOAD'S NPCS CAN CARRY ON IN THIS ONE (#3296). The
  runtime and the population hand over what they know when they stop, and
  this load takes it only when both loads have the same NPC code and the same
  catalogue: the text of the population policy, catalogue and runtime blocks
  and of this block, read from the file that is loading, and the catalogue
  the merchant roles made from it. Anything different takes the full load,
  because what the old load knew may not fit this code.
*/
function carryKey(populationData) {
  const text=require('fs').readFileSync(__filename,'utf8').replace(/\r\n/g,'\n');
  const marker=(name,end)=>'// NPC '+name+(end ? ' END' : ' BEGIN');
  const from=text.indexOf(marker('POPULATION POLICY')),to=text.indexOf(marker('SERVER RUNTIME',true),from);
  const at=text.lastIndexOf(marker('SERVER STARTUP')),until=text.indexOf(marker('SERVER STARTUP',true),at);
  if(from<0 || to<0 || at<0 || until<0) throw new Error('the NPC blocks are not in the loading file');
  const fs=require('fs'),path=require('path');
  let patrolSettings='';
  try{patrolSettings=fs.readFileSync(path.join((mp.getServerSettings()||{}).privDir||'private','thalmor-patrol-settings.json'),'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
  return require('crypto').createHash('sha256').update(text.slice(from,to)).update(text.slice(at,until))
    .update(JSON.stringify(populationData)).update(JSON.stringify(quietRooms)).update(patrolSettings)
    .update(JSON.stringify(globalThis.__thornswoodDungeonCamps && globalThis.__thornswoodDungeonCamps.DOC || null)).digest('hex');
}
// Every room of a dungeon made for stealth (dungeon-tiers.json, a place's
// quiet), its tier copies' too: most of its enemies walk rounds (roundOf, in
// the population policy).
const quietRooms={};
((globalThis.__thornswoodDungeonLoot || {}).TIER_PLACES || []).filter(place=>place.quiet===true).forEach(place=>{
  const rooms=place.cells.concat(...Object.values(place.copies || {}).map(copy=>Object.values(copy.cells)));
  rooms.forEach(room=>{quietRooms[String(room).toLowerCase()]=true;});
});
// Whether this load's NPC start failed, and why (#4777): '' until it does.
globalThis.__thornswoodNpcStartFailed='';
try {
  const teardownErrors=[],handed={};
  // A runtime or population from before handover() existed only stops.
  const priorControllers=[['__thornswoodMerchantTrade','shutdown'],['__thornswoodNpcRuntime','handover','stop'],
    ['__thornswoodNpcPopulation','handover','stop'],['__thornswoodNpcMerchants','shutdown']]
    .map(([key,...methods])=>[key,methods,globalThis[key]]);
  current();
  for(const [key,methods,prior] of priorControllers) {
    try {
      const method=prior && methods.find(name=>typeof prior[name]==='function');
      if(method) handed[key]=prior[method]();
    }
    catch(error) {teardownErrors.push(error);}
    // Finish every captured controller even if a callback starts a successor.
    // Only the current startup may clear its global slots.
    if(globalThis.__thornswoodNpcStartupOwner===owner && globalThis[key]===prior) globalThis[key]=null;
  }
  current();
  for(const [key] of priorControllers) {
    if(globalThis[key]!==null && globalThis[key]!==undefined)
      teardownErrors.push(new Error('NPC startup controller was replaced during teardown'));
  }
  if(teardownErrors.length) throw teardownErrors[0];
  const cfgNpc = mp.getServerSettings();
  current();
  if (/^(main|dev)$/i.test(String(cfgNpc.thornswoodServer || 'main'))) {
    // Build the winning-record indexes during startup, before scheduled work.
    mp.prepareNpcLoad();
    current();
    const plugins=(cfgNpc.loadOrder || []).map(p=>String(p).split(/[\\/]/).pop());
    if(JSON.stringify(NPC_POPULATION_DATA.plugins)!==JSON.stringify(plugins))
      throw new Error('Merchant catalogue does not match the installed load order');
    // Resolve role evidence before opening a writer. Each native callback may
    // reload the gamemode, so the old startup must stop immediately afterwards.
    const roleNative={};
    for(const key of ['getIdFromDesc','getDescFromId','lookupEspmRecordById','validateInventoryTransaction']) {
      const method=mp[key];
      roleNative[key]=function(...args) {current();const value=Reflect.apply(method,mp,args);current();return value;};
    }
    const roleStage=MERCHANT_TRADING.prepareRoles(NPC_POPULATION_DATA,roleNative);
    current();
    const populationData=roleStage.population;
    let key=null;
    try {key=carryKey(populationData);} catch(error) {log('NPC handover is unavailable: '+error);}
    current();
    const runtimeCarry=handed.__thornswoodNpcRuntime,populationCarry=handed.__thornswoodNpcPopulation;
    const carried=!!(key && runtimeCarry && populationCarry && runtimeCarry.key===key && populationCarry.key===key);
    if(!carried && priorControllers[1][2])
      log('Shared NPC runtime starts over: '+(!runtimeCarry || !populationCarry ? 'the previous gamemode load handed nothing over' :
        !key ? 'this load cannot name its NPC code' : 'the previous gamemode load had other NPC code or another catalogue'));
    // The ledger, each trader's copy of it and a trade's terms keep their
    // pieces by plugin, through the engine (#6245, packIds).
    merchants=createNpcMerchantPurses(mp,populationData,
      createPrivateMerchantLedger(require('fs'),require('path'),cfgNpc,
        npcMerchantManifest(populationData).map(identity=>identity.reference),
        typeof mp.writePrivateEconomyLedger==='function' ? mp.writePrivateEconomyLedger.bind(mp) : null,mp),mp);
    current();
    // A deleted character's supply waits and waiting trade are let go here,
    // once the purses are read and before trading or any tick can act on
    // them (#2351, #2652). So is their name on the traders' Sales record
    // (#10996), read here for it and handed to the trading below.
    var salesBook=MERCHANT_TRADING.createSalesBook({
      file: require('path').join((mp.getServerSettings() || {}).privDir || 'private', 'merchant-sales.json'), mp: mp,
      log: function (line) { log(line); }
    });
    function releaseMerchants(who){
      var r=merchants.release(who);
      if(!r||!r.saved) return r;
      var s=salesBook.release(who),counts={};
      Object.keys(r.counts||{}).forEach(function(k){ counts[k]=r.counts[k]; });
      counts.sales=s.counts.sales;
      return {counts:counts,saved:s.saved};
    }
    if(typeof globalThis.__thornswoodRelease==='function') globalThis.__thornswoodRelease('merchants',releaseMerchants);
    current();
    trading = MERCHANT_TRADING.installMerchantTrading({
        mp: mp,
        g: globalThis,
        // A hair dye is not the plain Bowl a merchant would buy (#2675).
        minted: mintedEntry,
        purses: merchants,
        catalog: roleStage.catalog,
        roleTables: roleStage.roleTables,
        commissions: roleStage.commissions,
        // Who gives a quest and trades nothing (#9578).
        givers: typeof STAFF_DATA !== 'undefined' && STAFF_DATA['quest-givers.json']
          ? JSON.parse(JSON.stringify(STAFF_DATA['quest-givers.json']))
          : JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'quest-givers.json'), 'utf8')),
        stableForm: function (value) { return packIds(mp, value, 'out', 'a merchant trade\'s terms'); },
        suspended: true,
        salesBook: salesBook,
        log: function (line) { log(line); }
      });
    function ready() {
      current();
      if(!trading.nativeReady())
        throw new Error('Merchant roster admission is unavailable');
      current();
    }
    ready();
    population=createNpcPopulation(mp,populationData,plugins,merchants,{suspended:true,
      // #2623: a temporary spawn left from an earlier run is taken out of
      // the world on the next turn of the event loop, never inside the
      // runtime's own preparation pass that asked about it.
      quiet:quietRooms,run:serverRunId(),discard:id=>setTimeout(()=>removeSpawned(id),0),
      // #1390: the staff's patrol roads, as the patrol keeper below read them.
      patrols:()=>globalThis.__thornswoodThalmorPatrols,
      // #9721: the world events switched on, as the world events block below read them.
      events:()=>globalThis.__thornswoodWorldEventTable,
      // #9587: the outdoor camps, as the camps block below read them.
      camps:()=>globalThis.__thornswoodDungeonCamps,
      // #6620: each coach driver's seat on his carriage, from the carriages block.
      seats:()=>globalThis.__thornswoodCarriages && globalThis.__thornswoodCarriages.DRIVER_SEATS,
      // #3296: what the previous load decided, and the key the next one checks.
      key,carry:carried ? populationCarry : null,log,
      staffSettings:cfgNpc});
    current();
    // #8986, #9000, #9553. The engine swings a server NPC only by the attack
    // its race's behaviour graph plays: the next swing when that attack is
    // over, each blow at its hit frame. How long each runs and when it
    // strikes is read out of the game's animations by the content build
    // (scripts/dev/Build-AttackTimings.py). A table the engine cannot read
    // throws here, and the NPCs do not start.
    mp.setAttackTimings(JSON.stringify(ATTACK_TIMINGS));
    current();
    // Each step it schedules is counted on the minute line (#385).
    runtime = startSharedNpcServerRuntime(
      mp, {setTimeout:(fn,delay)=>setTimeout(counted('npc '+(fn.npcRuntimeTask||'task'),fn),delay), clearTimeout},
      Date.now, text=>log(text),population,{suspended:true,key,carry:carried ? runtimeCarry : null,
        // #10494: a member of a world event starts a fight with a person.
        fightBegan:(id,person)=>{const events=globalThis.__thornswoodWorldEvents;if(events && events.fightBegan) events.fightBegan(id,person);},
        // What a fight asks of the rest of the server (npc-fight-world.ts).
        ...globalThis.__thornswoodNpcFight.options,
        // How Skyrim places a gate, for one the server has not moved (#9536).
        startPose:id=>globalThis.__thornswoodPlacedScripts.startPose(id)});
    ready();
    // Every fallible constructor and initial timer is staged before this commit attempt.
    population.commit();
    current();
    globalThis.__thornswoodNpcMerchants=merchants;
    globalThis.__thornswoodMerchantTrade=trading;
    globalThis.__thornswoodNpcPopulation=population;
    globalThis.__thornswoodNpcRuntime=runtime;
    if(runtime.start()!==true) throw new Error('NPC runtime activation is unavailable');
    current();
    trading.start();
    current();
  }
} catch (e) {
  cleanup('__thornswoodMerchantTrade',trading,'shutdown');
  cleanup('__thornswoodNpcRuntime',runtime,'stop');
  cleanup('__thornswoodNpcPopulation',population,'stop');
  cleanup('__thornswoodNpcMerchants',merchants,'shutdown');
  log('NPC server runtime failed to start: ' + e);
  globalThis.__thornswoodNpcStartFailed=String(e && e.message || e) || 'unknown';
}
})();
// NPC SERVER STARTUP END

// ==== thornswood npc start closed ====
/*
  NOBODY PLAYS ON A SERVER WHOSE NPCS DID NOT START (#4777).

  A failed NPC start used to be logged and the server carried on with no NPC
  population. Every NPC in the plugins then stood in the world, the ones the
  population disables too, each came back after the engine's twenty five
  seconds (the return time is the started population's, event-handlers.ts
  population.returnMinutes), and each new life paid a fresh body roll and
  warrior kill credit: gold with no limit. No merchants traded and no NPC rule
  held. That world is not Thornswood's, so it is not opened: while this load's
  start has failed, everybody online is told, the way the door turns
  somebody away, and their session ends five seconds later. A load whose NPCs
  start (a fixed deploy, a restart) opens it again. The failures seen so far
  were each fixed where they came from (#5557, #6218); this is what a new one
  does until it is.
*/
(function () {
  var g = globalThis;
  if (g.__thornswoodNpcClosedTimer) { clearInterval(g.__thornswoodNpcClosedTimer); g.__thornswoodNpcClosedTimer = null; }
  var why = String(g.__thornswoodNpcStartFailed || '');
  if (!why) return;
  var LINE = 'The server\'s world did not start, so nobody can play on it until staff fix it. ' +
    'Your character is safe. Try again later.';
  var ENDS_MS = 5000;
  var told = {};
  log('the NPCs did not start, so the server is closed to everybody until a load starts them: ' + why);
  function end(actorId, pid) {
    var userId = -1;
    try { userId = mp.getUserByActor(actorId); } catch (e) { userId = -1; }
    if (userId === undefined || userId === null || userId < 0) {
      log('profile ' + (pid || 'unknown') + ' had already gone when the closed server ended the session');
      return;
    }
    try { mp.kick(userId); log('the closed server ended the session of profile ' + (pid || 'unknown')); }
    catch (e) { log('the closed server could not end the session of profile ' + (pid || 'unknown') + ': ' + e); }
  }
  function sweep() {
    var online = mp.get(0, 'onlinePlayers') || [];
    var here = {};
    for (var i = 0; i < online.length; i++) {
      var actorId = online[i];
      here[actorId] = true;
      if (told[actorId]) continue;
      told[actorId] = true;
      var pid = 0;
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      if (pid) {
        if (typeof g.__thornswoodToProfile === 'function') g.__thornswoodToProfile(pid, LINE);
        if (typeof g.__thornswoodSayLine === 'function') g.__thornswoodSayLine(pid, { end: LINE });
      }
      setTimeout(end.bind(null, actorId, pid), ENDS_MS);
    }
    for (var k in told) { if (!here[k]) delete told[k]; }
  }
  g.__thornswoodNpcClosedTimer = setInterval(guard('npcClosedSweep', sweep), 2000);
  guard('npcClosedSweep', sweep)();
})();
// ==== end thornswood npc start closed ====

// The release of deleted characters (#2351): which parts did not let go at
// this start, now that every block that keeps a register has loaded. The
// NPC startup, where the merchant purses are read (#2652), is the last.
if (typeof globalThis.__thornswoodReleaseWaiting === 'function') { globalThis.__thornswoodReleaseWaiting(); }

