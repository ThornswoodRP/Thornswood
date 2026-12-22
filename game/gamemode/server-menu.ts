// ==== thornswood server menu ====
/*
  THE ESC MENU'S SERVER SIDE: WHO SEES WHICH TAB, AND THE XP AND REST
  SETTINGS STAFF CHANGE ON IT.

  The bought Server Mechanics package (14 Dec 2026) opens its admin panels
  from an Esc menu, with the tabs a person may use and the same checks again
  on the server. Patrick's answers for Thornswood, 14 Dec 2026:
    - where: "A new Esc menu, as in the package", replacing the K panel's
      Office page, which is retired. Everything that was on the Office page
      (the offices of the holds and every staff tool) is the menu's Office
      tab now, drawn by game/ui/thornswood-menu.js from the same officeView;
    - who: Gamemasters get the gameplay (XP), rest (exhaustion and energy)
      and fishing panels; Admins get the recipe and damage panels;
    - recipes: staff edits are laid over the generated recipe table every
      time it is rebuilt (server-menu-engine.ts: the class and profession
      gate still answers each craft by its recipe).

  ROLES, MAPPED ONTO THORNSWOOD'S OWN (the addendum's adminRoleManager: owner
  1, admin 2, everybody else above 2; unknown commands and unverified people
  are refused). The gamemode knows two staff tiers, both from the chat
  block (g.__thornswoodCommandRoles): admin (isAdmin: thornswoodAdmins or
  the site's access.admin roles, Owner, Co-Owner, Lead Dev and Dev) and
  staff (isStaff, which is isDev: the site's access.dev roles, which hold
  the Gamemaster ranks and the Loremasters, with the admins folded in). So:
      admin  -> level 2, every panel
      staff  -> level 3, the Gamemaster tier: XP, Rest and Fishing
      anybody else, or a profile whose join pass is not on hand (isAdmin and
      isDev both ask passTrusts) -> no level at all, no tab.
  The gamemode has no Owner tier apart from admin, so level 1 is never
  handed out: the package keeps it for the dungeon scan, which is another
  part of the port. Every line the menu sends goes through the staff block
  as /menustaff, which also asks for the proven chat and the join pass before
  this block hears it, and this block asks the panel's own level again.

  THE SETTINGS are private/gameplay-settings.json, written whole with
  mp.writeFileWhole (the way down-minutes.json is), with a revision and who
  changed it last, and laid over the progression and needs tables at every
  load. A file that does not read is left as it is, said in the log and on
  the tabs, and saving is off until it is fixed, so nothing guesses over a
  staff member's numbers. A save names the revision it was drawn from, and
  a save drawn from an older one is refused ("Settings have changed").

  THE TABS, and what each needs before it does anything:
    office       the offices and the staff tools of the old Office page,
                 sent with the K view (officePage); the page draws it.
    gameplay     XP: a multiplier for each class and profession, the work
                 each rank needs, and what study counts. Laid over
                 TUNING in the progression block.
    exhaustion   Rest: rest lost each hour, the rest a piece of work costs
                 by rank and by class or profession, and what each place
                 gives back. Laid over NEEDS in the needs block.
    fishing      the package's fishing settings: what a spot holds and when
                 it is full again, the rare fish, the double catch and the
                 wait for a bite (fishing.ts, FISHING_TUNING), and the waters
                 of the traps and the fishing quests. The gold a chest or a
                 skill gives is not on it, because it is new gold.
    crafting, equipment, spellDamage
                 the recipe editor, weapon and ammunition damage, and spell
                 damage (with the package's damage over time fix). Admin
                 tabs, run by server-menu-engine.ts over the engine's own
                 natives and the package's packets (via 'panel': the page
                 talks to them with window.skyrimPlatform.sendMessage, not
                 /menustaff). On a server without those natives the tab
                 says so and does nothing.

  The page sends, never anybody typing them (Patrick, 4 Oct):
    /menustaff view
    /menustaff save <gameplay|exhaustion> <session> <revision> <key>=<number> ...
*/
(function () {
  'use strict';
  var g = globalThis;

  var MENU_PROPERTY = 'thornswoodMenu';
  var FILE = 'gameplay-settings.json';
  var ROLE_HIERARCHY = { owner: 1, admin: 2, gamemaster: 3 };
  var PERMISSIONS = {
    'panel.gameplay': ROLE_HIERARCHY.gamemaster,
    'panel.exhaustion': ROLE_HIERARCHY.gamemaster,
    'panel.fishing': ROLE_HIERARCHY.gamemaster,
    'panel.journals': ROLE_HIERARCHY.gamemaster,
    'panel.crafting': ROLE_HIERARCHY.admin,
    'panel.equipment': ROLE_HIERARCHY.admin,
    'panel.spellDamage': ROLE_HIERARCHY.admin
  };
  var ENGINE = 'Needs the engine update first. Nothing here changes the game yet.';
  var TABS = [
    { key: 'gameplay', label: 'XP', permission: 'panel.gameplay', ready: true },
    { key: 'exhaustion', label: 'Rest', permission: 'panel.exhaustion', ready: true },
    { key: 'fishing', label: 'Fishing', permission: 'panel.fishing', ready: false,
      needs: 'The server has no fishing rules to set.' },
    { key: 'crafting', label: 'Recipes', permission: 'panel.crafting', ready: false,
      needs: ENGINE + ' Recipe edits will be laid over the generated recipe table every time it is rebuilt.', via: 'panel' },
    { key: 'equipment', label: 'Weapon damage', permission: 'panel.equipment', ready: false,
      needs: ENGINE + ' Weapon and ammunition damage, with the original values kept for a reset.', via: 'panel' },
    { key: 'spellDamage', label: 'Spell damage', permission: 'panel.spellDamage', ready: false,
      needs: ENGINE + ' Spell damage, with the package\'s fix for damage over time.', via: 'panel' }
  ];
  var LEADS = {
    gameplay: 'How fast each class and profession climbs. A multiplier divides the work a rank needs: 2 is half the work, ' +
              '0.5 twice it. A save counts from the next piece of work; nobody\'s count is changed.',
    fishing: 'Fishing spots, and the waters traps and fishing quests use. A save counts from the next cast; what a spot ' +
             'has left this hour stays as it is.',
    exhaustion: 'How tiring the world is. A save counts from the next swing and the next minute of rest. Set a class or ' +
                'profession to 0 to make its work free.'
  };
  var RECOVER_WORDS = {
    sit: 'A seat', rough: 'A bed on the road', campfire: 'A seat by a fire', camp: 'A bed on the road, by a fire',
    inn: 'A bed you are allowed in', bed: 'Your own bed', common: 'An inn or temple bed nobody holds',
    commonfire: 'An inn or temple bed nobody holds, by a fire', rollrough: 'A bedroll on the road',
    rollcamp: 'A bedroll by a fire', rollcommon: 'A bedroll in an inn or temple nobody holds',
    rollcommonfire: 'A bedroll in an inn or temple nobody holds, by a fire', rollinn: 'A bedroll where you are allowed',
    rollbed: 'A bedroll in your own place'
  };
  var RANK_WORDS = { novice: 'Novice', advanced: 'Advanced', expert: 'Expert', master: 'Master' };

  function mlog() {
    var a = ['[thornswood server menu]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { /* no console: nothing else to say it on */ }
  }
  function tell(pid, text) {
    var t = g.__thornswoodToProfile;
    if (t && pid) { try { t(pid, text); } catch (e) { mlog('could not tell profile', pid + ':', e); } }
  }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function online() {
    try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
  }
  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }

  // ------------------------------------------------------------ who may --
  /* The addendum's getRoleLevel: 2 an admin, 3 staff, Infinity anybody else or anybody unproven. */
  function roleLevel(pid) {
    pid = Number(pid) || 0;
    var roles = g.__thornswoodCommandRoles;
    if (!pid || !roles) { return Infinity; }
    try { if (typeof roles.admin === 'function' && roles.admin(pid)) { return ROLE_HIERARCHY.admin; } } catch (e) { return Infinity; }
    try { if (typeof roles.staff === 'function' && roles.staff(pid)) { return ROLE_HIERARCHY.gamemaster; } } catch (e2) { return Infinity; }
    return Infinity;
  }
  /* The addendum's hasStaffCommandPermission: an unknown permission is refused, whoever asks. */
  function allows(pid, permission) {
    if (!own(PERMISSIONS, permission)) { return false; }
    var policy=g.__thornswoodStaffPermissions;
    return policy?policy.allows(pid,'rules',PERMISSIONS[permission]===ROLE_HIERARCHY.admin?'admin':'staff'):roleLevel(pid) <= PERMISSIONS[permission];
  }
  function tabsFor(pid) {
    return TABS.filter(function (t) { return allows(pid, t.permission); });
  }

  // ------------------------------------------------------------ the fields --
  /*
    Each field: key, label, group, unit, min, max, step, integer, def (the
    table's own number at this load, before anything is laid over it), and
    set, which writes it into the table the game reads.
  */
  function prog() { var P = g.__thornswoodProgression; return (P && P.TUNING) ? P : null; }
  function needs() { var N = g.__thornswoodNeeds; return (N && N.NEEDS) ? N : null; }

  function gameplayFields() {
    var P = prog();
    if (!P) { return []; }
    var T = P.TUNING;
    if (!T.xp || typeof T.xp !== 'object') { T.xp = {}; }
    var out = [];
    var mult = function (key, name, group) {
      out.push({ key: 'xp.' + key, label: name + ' XP', group: group, unit: 'times', min: 0.1, max: 100, step: 0.1,
                 integer: false, def: own(T.xp, key) ? Number(T.xp[key]) : 1,
                 set: function (v) { T.xp[key] = v; } });
    };
    Object.keys(P.CLASSES || {}).forEach(function (k) { mult(k, P.CLASSES[k].name, 'Classes'); });
    Object.keys(P.PROFESSIONS || {}).forEach(function (k) { mult(k, P.PROFESSIONS[k].name, 'Professions'); });
    ['advanced', 'expert', 'master'].forEach(function (r) {
      if (!own(T.workPerRank, r)) { return; }
      out.push({ key: 'work.' + r, label: 'Work to reach ' + RANK_WORDS[r] + ', from the rank below', group: 'Ranks',
                 unit: 'pieces of work', min: 1, max: 100000, step: 1, integer: true, def: Number(T.workPerRank[r]),
                 set: function (v) { T.workPerRank[r] = v; } });
    });
    if (T.study) {
      out.push({ key: 'study.perSpell', label: 'Work a spell learned counts in its school', group: 'Study',
                 unit: 'pieces of work', min: 0, max: 1000, step: 1, integer: true, def: Number(T.study.perSpell),
                 set: function (v) { T.study.perSpell = v; } });
      out.push({ key: 'study.perRank', label: 'Work a rank gained elsewhere counts in each of a mage\'s schools', group: 'Study',
                 unit: 'pieces of work', min: 0, max: 1000, step: 1, integer: true, def: Number(T.study.perRank),
                 set: function (v) { T.study.perRank = v; } });
    }
    return out;
  }

  function exhaustionFields() {
    var N = needs();
    var P = prog();
    if (!N) { return []; }
    var NE = N.NEEDS;
    if (!NE.workBy || typeof NE.workBy !== 'object') { NE.workBy = {}; }
    var out = [];
    if (NE.drain && typeof NE.drain.rest === 'number') {
      out.push({ key: 'rest.drain', label: 'Rest lost each real hour, awake', group: 'The clock', unit: 'points an hour',
                 min: 0, max: 100, step: 0.1, integer: false, def: NE.drain.rest,
                 set: function (v) { NE.drain.rest = v; } });
    }
    ['novice', 'advanced', 'expert', 'master'].forEach(function (r) {
      if (!NE.work || typeof NE.work[r] !== 'number') { return; }
      out.push({ key: 'rest.work.' + r, label: 'A piece of ' + RANK_WORDS[r] + ' work costs', group: 'Work, by rank',
                 unit: 'points', min: 0, max: 100, step: 0.1, integer: false, def: NE.work[r],
                 set: function (v) { NE.work[r] = v; } });
    });
    var by = function (key, name, group) {
      out.push({ key: 'rest.workBy.' + key, label: name + ' work costs', group: group, unit: 'times', min: 0, max: 10,
                 step: 0.1, integer: false, def: own(NE.workBy, key) ? Number(NE.workBy[key]) : 1,
                 set: function (v) { NE.workBy[key] = v; } });
    };
    if (P) {
      Object.keys(P.CLASSES || {}).forEach(function (k) { by(k, P.CLASSES[k].name, 'Work, by class'); });
      Object.keys(P.PROFESSIONS || {}).forEach(function (k) { by(k, P.PROFESSIONS[k].name, 'Work, by profession'); });
    }
    Object.keys(NE.recover || {}).forEach(function (k) {
      if (typeof NE.recover[k] !== 'number') { return; }
      out.push({ key: 'rest.recover.' + k, label: RECOVER_WORDS[k] || k, group: 'Rest given back, each real hour',
                 unit: 'points an hour', min: 0, max: 200, step: 1, integer: false, def: NE.recover[k],
                 set: function (v) { NE.recover[k] = v; } });
    });
    if (typeof NE.bard === 'number') {
      out.push({ key: 'rest.bard', label: 'A bard playing nearby adds', group: 'Rest given back, each real hour',
                 unit: 'points an hour', min: 0, max: 200, step: 1, integer: false, def: NE.bard,
                 set: function (v) { NE.bard = v; } });
    }
    // Explicitly enumerate the server values that the active needs calculations read.
    // Bounds are per unit and never allow zero divisors or unsupported files.
    function numeric(table, path, label, group, unit, min, max, step) {
      if (!table || typeof table[path] !== 'number' || !Number.isFinite(table[path])) return;
      out.push({ key: 'needs.' + label, label: label.split('.').slice(-1)[0].replace(/([a-z])([A-Z])/g, '$1 $2'), group: group, unit: unit,
        min: min, max: max, step: step, integer: step === 1, def: table[path], set: function(v){table[path]=v;} });
    }
    function list(table, prefix, group, unit, min, max, step) {
      Object.keys(table || {}).forEach(function(k){numeric(table,k,prefix+'.'+k,group,unit,min,max,step);});
    }
    ['food','drink'].forEach(function(k){numeric(NE.drain,k,'drain.'+k,'Hunger and thirst','points an hour',0,200,.1);});
    list(NE.food,'food','Food','points',0,100,.1);
    list(NE.drink,'drink','Drink','points',1,100,.1);
    Object.keys(NE.foodGroup || {}).forEach(function(k){
      var row=NE.foodGroup[k];
      ['food','drink'].forEach(function(m){numeric(row,m,'foodGroup.'+k+'.'+m,'Food · '+k,'points',0,100,.1);});
      list(row.restore,'foodGroup.'+k+'.restore','Food · '+k+' · restoration','fraction',0,1,.01);
    });
    Object.keys(NE.waterSource || {}).forEach(function(k){numeric(NE.waterSource[k],'thirst','waterSource.'+k+'.thirst','Water · '+k,'points',1,100,.1);});
    numeric(NE,'boilSeconds','boilSeconds','Water','seconds',1,3600,1);
    numeric(NE,'comfort','comfort','Temperature','points',1,99,1);
    numeric(NE,'settleMinutes','settleMinutes','Temperature','minutes',.05,60,.05);
    numeric(NE,'settleWarmMinutes','settleWarmMinutes','Temperature','minutes',.05,60,.05);
    list(NE.place,'place','Temperature · places','points',0,100,.1);
    list(NE.water,'water','Temperature · water types','degrees',-100,100,.1);
    ['at','master'].forEach(function(k){numeric(NE.fire,k,'fire.'+k,'Temperature · fire','degrees',0,100,.1);});
    if(NE.wear){
      list(NE.wear.perPart,'wear.perPart','Clothing · parts','fraction',0,1,.01);
      list(NE.wear.material,'wear.material','Clothing · materials','factor',0,3,.01);
      numeric(NE.wear,'most','wear.most','Clothing','factor',0,3,.01);
      numeric(NE.wear,'heat','wear.heat','Clothing','factor',0,3,.01);
      numeric(NE.wear,'degrees','wear.degrees','Clothing','degrees',0,100,.1);
      numeric(NE.wear.weight,'adds','wear.weight.adds','Clothing','factor',0,3,.01);
      numeric(NE.wear.woven,'degrees','wear.woven.degrees','Clothing · master woven','degrees',0,100,.1);
    }
    if(NE.weather){
      ['wind','snow','rain','cloud','sun','night','highMost','highPer1000','storm'].forEach(function(k){numeric(NE.weather,k,'weather.'+k,'Temperature · exposure','points',0,100,.1);});
      numeric(NE.weather,'townWind','weather.townWind','Temperature · exposure','fraction',0,1,.01);
      numeric(NE.weather,'highFrom','weather.highFrom','Temperature · exposure','units',0,30000,1);
    }
    numeric(NE,'wetMinutes','wetMinutes','Temperature · wet clothing','minutes',.1,120,.1);
    if(NE.wetWear){numeric(NE.wetWear,'clothes','wetWear.clothes','Temperature · wet clothing','fraction',0,1,.01);
      numeric(NE.wetWear,'fireDries','wetWear.fireDries','Temperature · wet clothing','factor',1,20,.1);}
    list(NE.coldDrain,'coldDrain','Temperature · hunger and thirst','factor',0,10,.1);
    Object.keys(NE.away || {}).forEach(function(k){
      var row=NE.away[k];
      numeric(row,'drain','away.'+k+'.drain','Offline · '+(RECOVER_WORDS[k]||k),'fraction',0,1,.01);
      ['floor','rest','food','drink'].forEach(function(m){numeric(row,m,'away.'+k+'.'+m,'Offline · '+(RECOVER_WORDS[k]||k),'points',0,100,.1);});
    });
    numeric(NE,'sleptFor','sleptFor','Offline','milliseconds',60000,86400000,1);
    if(NE.mealHelp){numeric(NE.mealHelp,'minutes','mealHelp.minutes','Food · meal effects','minutes',1,1440,1);
      numeric(NE.mealHelp,'warm','mealHelp.warm','Food · meal effects','degrees',0,100,.1);
      numeric(NE.mealHelp,'stamina','mealHelp.stamina','Food · meal effects','points',0,100,.1);}
    if(NE.potion){numeric(NE.potion,'def','potion.def','Drink · potion','points',0,100,.1);numeric(NE.potion,'windowSeconds','potion.windowSeconds','Drink · potion','seconds',1,3600,1);}
    if(NE.meal){numeric(NE.meal,'eatSeconds','meal.eatSeconds','Food · fullness','seconds',1,300,1);numeric(NE.meal,'fullAt','meal.fullAt','Food · fullness','points',1,100,1);}
    if(NE.activity){numeric(NE.activity,'run','activity.run','Temperature · activity','degrees',0,100,.1);numeric(NE.activity,'work','activity.work','Temperature · activity','degrees',0,100,.1);numeric(NE.activity,'still','activity.still','Temperature · activity','degrees',-100,0,.1);}
    if(NE.drinkWarm){['tea','ale'].forEach(function(k){numeric(NE.drinkWarm,k,'drinkWarm.'+k,'Drink · warmth','degrees',0,100,.1);});['teaMinutes','aleMinutes'].forEach(function(k){numeric(NE.drinkWarm,k,'drinkWarm.'+k,'Drink · warmth','minutes',1,1440,1);});}
    if(NE.tea){numeric(NE.tea,'holdMinutes','tea.holdMinutes','Drink · tea','minutes',1,1440,1);numeric(NE.tea,'share','tea.share','Drink · tea','fraction',0,1,.01);numeric(NE.tea,'crashRest','tea.crashRest','Drink · tea','points',0,100,.1);}
    if(NE.drug){numeric(NE.drug,'holdMinutes','drug.holdMinutes','Stimulant','minutes',1,1440,1);['crashRest','crashFood'].forEach(function(k){numeric(NE.drug,k,'drug.'+k,'Stimulant','points',0,100,.1);});
      if(NE.drug.withdrawal){numeric(NE.drug.withdrawal,'uses','drug.withdrawal.uses','Stimulant · withdrawal','uses',1,100,1);numeric(NE.drug.withdrawal,'dayHours','drug.withdrawal.dayHours','Stimulant · withdrawal','hours',1,168,1);numeric(NE.drug.withdrawal,'minutes','drug.withdrawal.minutes','Stimulant · withdrawal','minutes',1,1440,1);list(NE.drug.withdrawal.cost,'drug.withdrawal.cost','Stimulant · withdrawal','modifier',-100,0,.1);}}
    if(NE.ale){numeric(NE.ale,'drink','ale.drink','Drink · alcohol','points',1,100,.1);['food','rest'].forEach(function(k){numeric(NE.ale,k,'ale.'+k,'Drink · alcohol','points',-100,0,.1);});
      ['worse','less'].forEach(function(k){numeric(NE.ale,k,'ale.'+k,'Drink · alcohol','fraction',0,1,.01);});['sober','helpMinutes','hangoverMinutes'].forEach(function(k){numeric(NE.ale,k,'ale.'+k,'Drink · alcohol','minutes',1,1440,1);});
      ['drunkFrom','helpThrough'].forEach(function(k){numeric(NE.ale,k,'ale.'+k,'Drink · alcohol','drinks',1,100,1);});numeric(NE.ale,'help','ale.help','Drink · alcohol','fraction',0,1,.01);list(NE.ale.hangover,'ale.hangover','Drink · hangover','modifier',-100,0,.1);}
    if(NE.cookQuality){numeric(NE.cookQuality,'fineMinutes','cookQuality.fineMinutes','Food · quality','minutes',1,1440,1);
      numeric(NE.cookQuality.burnt,'food','burnt.food','Food · quality','points',0,100,.1);
      numeric(NE.cookQuality.burnt,'stamina','burnt.stamina','Food · quality','points',-100,0,.1);
      numeric(NE.cookQuality.burnt,'minutes','burnt.minutes','Food · quality','minutes',1,1440,1);}
    ['food','drink','rest'].forEach(function(k){
      Object.keys(N.COST&&N.COST[k]||{}).forEach(function(band){Object.keys(N.COST[k][band]).forEach(function(key){numeric(N.COST[k][band],key,'cost.'+k+'.'+band+'.'+key,k+' · '+band,'modifier',key==='attackDamageMult'?-.9:-100,0,.01);});});
    });
    ['cold','hot'].forEach(function(k){Object.keys(N.TEMP_COST&&N.TEMP_COST[k]||{}).forEach(function(band){list(N.TEMP_COST[k][band],'tempCost.'+k+'.'+band,k+' · '+band,'modifier',-100,0,.01);});});
    var hurt=g.__thornswoodHurt;
    if(hurt){
      var injury=hurt.HURT;
      if(injury){
        list(injury.bleed,'injury.bleed','Injury · bleeding','damage',0,100,.1);
        numeric(injury,'feverAfter','injury.feverAfter','Injury','minutes',1,1440,1);
        list(injury.fever,'injury.fever','Injury · fever','chance',0,1,.01);
        list(injury.bite,'injury.bite','Injury · bite','chance',0,1,.01);
        numeric(injury,'breakDays','injury.breakDays','Injury','days',1,30,1);
        list(injury.eye,'injury.eye','Injury · eye','modifier',-100,0,.1);
      }
      Object.keys(hurt.EXPOSED||{}).forEach(function(k){list(hurt.EXPOSED[k],'disease.'+k,'Disease · '+k,'chance',0,1,.01);});
      Object.keys(hurt.DISEASE||{}).forEach(function(k){var d=hurt.DISEASE[k];if(d.lasts>0)numeric(d,'lasts','disease.'+k+'.lasts','Disease · '+k,'minutes',1,1440,1);});
      Object.keys(hurt.MEAL_GUARD||{}).forEach(function(k){var d=hurt.MEAL_GUARD[k];numeric(d,'mult','mealGuard.'+k+'.mult','Disease protection · '+k,'fraction',0,1,.01);numeric(d,'min','mealGuard.'+k+'.min','Disease protection · '+k,'minutes',1,1440,1);});
    }
    return out;
  }

  function journalFields() {
    var social = g.__thornswoodSocial && g.__thornswoodSocial.SOCIAL;
    if (!social) return [];
    return [
      {key:'journal.count',label:'Journals per character',field:'mostJournals',max:32,unit:'journals'},
      {key:'journal.pages',label:'Pages per journal',field:'mostPages',max:120,unit:'pages'},
      {key:'journal.characters',label:'Characters per page',field:'pageChars',max:4000,unit:'characters'}
    ].map(function (f) {
      return {key:f.key,label:f.label,group:'Journal limits',unit:f.unit,min:1,max:f.max,step:1,
        integer:true,def:social[f.field],set:function (v) { social[f.field] = v; }};
    });
  }
  function fishingFields() {
    var rows=[], spot=g.__thornswoodFishingTuning;
    function value(key,label,group,unit,object,field,min,max,per) {
      rows.push({key:key,label:label,group:group,unit:unit,min:min,max:max,step:1,integer:true,
        def:object[field]/per,set:function(v){object[field]=v*per;}});
    }
    if(spot){
      value('spot.catches','Catches a spot holds','Fishing spots','catches',spot,'catches',1,100,1);
      value('spot.renew','A spot is full again after','Fishing spots','minutes',spot,'renewMs',1,1440,60000);
      value('bite.min','Shortest wait for a bite','Fishing spots','seconds',spot,'biteMinMs',1,120,1000);
      value('bite.max','Longest wait for a bite','Fishing spots','seconds',spot,'biteMaxMs',1,120,1000);
      value('rare.chance','A rare fish','Chances','in 100',spot,'rareChance',0,100,1);
      value('rare.perk','A rare fish, with Secrets of the Deep','Chances','in 100',spot,'rarePerkChance',0,100,1);
      value('rare.fine','More for a Fine pole','Chances','in 100',spot.poleRare,2,0,100,1);
      value('rare.master','More for a Master pole','Chances','in 100',spot.poleRare,3,0,100,1);
      value('double','A second fish, with Bountiful Catch','Chances','in 100',spot,'doubleChance',0,100,1);
    }
    var tuning=g.__thornswoodFishingRules;
    if(!tuning)return rows;
    ['novice','advanced','expert','master'].forEach(function(rank,index){
      rows.push({key:'renew.'+rank,label:RANK_WORDS[rank]+' water renews',group:'Trap and quest water renewal',unit:'seconds',min:1,max:86400,step:1,integer:true,
        def:tuning.cooldownMs[rank]/1000,set:function(v){tuning.cooldownMs[rank]=v*1000;}});
      ['min','max'].forEach(function(bound,side){
        rows.push({key:'yield.'+rank+'.'+bound,label:RANK_WORDS[rank]+' catch '+bound,group:'Trap and quest water catch',unit:'items',min:0,max:100,step:1,integer:true,
          def:tuning.yieldByStep[index][side],set:function(v){tuning.yieldByStep[index][side]=v;}});
      });
    });
    return rows;
  }
  function craftWorkFields() {
    var rows=[], P=prog(), N=needs();
    function value(key,label,group,unit,object,field,min,max,step) {
      if(!object||!Number.isFinite(object[field]))return;
      rows.push({key:key,label:label,group:group,unit:unit,min:min,max:max,step:step,integer:step===1,
        def:object[field],set:function(v){object[field]=v;}});
    }
    var farm=P&&P.TUNING.farming;
    if(farm){
      ['novice','advanced','expert','master'].forEach(function(rank,index){
        value('farm.grow.'+rank,RANK_WORDS[rank]+' growth time','Farming','multiplier',farm.growByRank,index,.1,10,.05);
        value('farm.yield.'+rank,RANK_WORDS[rank]+' crop yield','Farming','items',farm.yieldByRank,index,1,100,1);
      });
      value('farm.seedAgain','Replacement seed wait','Farming','hours',farm,'seedAgainHours',1,168,1);
      value('farm.compostGrow','Composted growth duration','Farming','multiplier',farm,'compostGrow',.1,1,.05);
      value('farm.compostExtra','Composted extra yield','Farming','items',farm,'compostExtra',0,50,1);
    }
    var mine=g.__thornswoodMiningRules;
    if(mine){
      value('mine.deposit','New deposit capacity','Mining','ore',mine,'depositSize',1,1000,1);
      Object.keys(mine.renew||{}).forEach(function(name){
        value('mine.renew.'+name.replace(/ /g,'-'),name.charAt(0).toUpperCase()+name.slice(1)+' renewal','Mining','minutes',mine.renew,name,1,1440,1);
      });
    }
    var wood=g.__thornswoodWoodcuttingRules;
    value('wood.split','Firewood per split','Woodcutting','items',wood,'perSplit',1,20,1);
    var hunt=g.__thornswoodHangingGameRules;
    if(hunt){
      ['novice','advanced','expert','master'].forEach(function(rank,index){
        value('hunt.renew.'+rank,RANK_WORDS[rank]+' game renewal','Hunting','milliseconds',hunt.cooldownMs,rank,1000,86400000,1000);
        ['min','max'].forEach(function(bound,side){
          value('hunt.yield.'+rank+'.'+bound,RANK_WORDS[rank]+' game yield '+bound,'Hunting','items',hunt.yieldByStep[index],side,0,100,1);
        });
      });
    }
    var quality=N&&N.NEEDS.cookQuality;
    if(quality&&quality.odds){
      Object.keys(quality.odds).forEach(function(rank){
        ['burnt','fine'].forEach(function(kind){
          value('cook.'+rank+'.'+kind,RANK_WORDS[rank]+' '+kind+' chance','Cooking','fraction',quality.odds[rank],kind,0,1,.01);
        });
      });
    }
    return rows;
  }
  function treeRuleFields() {
    var P=prog(); if(!P||!P.TABLE||!P.TUNING)return [];
    var rows=[], tuning=P.TUNING;
    function field(key,label,group,unit,value,min,max,step,set) {
      if(!Number.isFinite(value))return;
      rows.push({key:key,label:label,group:group,unit:unit,min:min,max:max,step:step,integer:step===1,def:value,set:set});
    }
    Object.keys(P.TABLE.tree||{}).forEach(function(branch){
      var group=P.TABLE.tree[branch];
      Object.keys(group.skills).forEach(function(skill){
        var effects=tuning.perPoint[skill]||{};
        Object.keys(effects).forEach(function(key){
          var original=effects[key],max=key==='attackDamageMult'?1:100;
          field('effect.'+skill+'.'+key,group.skills[skill].name+' · '+key.replace(/([a-z])([A-Z])/g,'$1 $2'),'Skills','per point',original,original<0?-max:0,original<0?0:max,.01,function(v){effects[key]=v;});
        });
      });
    });
    Object.keys(P.UNLOCKS||{}).forEach(function(id){
      var unlock=P.UNLOCKS[id];
      field('unlock.'+id+'.cost',unlock.name+' cost','Unlocks','points',unlock.cost,1,100,1,v=>{unlock.cost=v;});
      field('unlock.'+id+'.enabled',unlock.name+' purchases','Unlocks','0/1',unlock.staffDisabled?0:1,0,1,1,v=>{unlock.staffDisabled=!v;});
    });
    [['treeCreationPoints','Points at creation',0,100],['treePointsPerRank','Points per rank',0,100],['treePointsAtMaster','Points at Master',0,100],['treeFreeClassChanges','Free class changes',0,20],['treeFreeProfessionChanges','Free profession changes',0,20],['treeFirstPaidChange','First paid change',0,100],['treeLaterChangeIncrease','Each later change costs more by',0,100]].forEach(function(f){
      field(f[0],f[1],'Points and changes','points',tuning[f[0]],f[2],f[3],1,v=>{tuning[f[0]]=v;});
    });
    var limits=P.TABLE.limits;
    field('skillCap','Maximum points per skill','Points and changes','points',limits.skillCap,1,15,1,v=>{limits.skillCap=v;});
    return rows;
  }
  /* The fields of each page, read from the tables as this load found them. */
  var FIELDS = { gameplay: gameplayFields(), exhaustion: exhaustionFields(), journals: journalFields(), fishing:fishingFields(), craftwork:craftWorkFields(), treeRules:treeRuleFields() };
  if(FIELDS.craftwork.length&&typeof g.__thornswoodFishingRules!=='undefined'){PERMISSIONS['panel.craftwork']=ROLE_HIERARCHY.gamemaster;TABS.push({key:'craftwork',label:'Gathering and cooking',permission:'panel.craftwork',ready:true});}
  if(FIELDS.treeRules.length){PERMISSIONS['panel.treeRules']=ROLE_HIERARCHY.admin;TABS.push({key:'treeRules',label:'Skill tree',permission:'panel.treeRules',ready:true});}
  if(FIELDS.fishing.length){var fishing=TABS.find(t=>t.key==='fishing');fishing.ready=true;fishing.needs='';}
  if (FIELDS.journals.length) {
    TABS.push({key:'journals',label:'Journals',permission:'panel.journals',ready:true});
    LEADS.journals = 'Journal and page limits.';
  }
  function fieldOf(scope, key) {
    var list = FIELDS[scope] || [];
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) { return list[i]; } }
    return null;
  }
  function fieldError(f, v) {
    if (typeof v !== 'number' || !isFinite(v)) { return f.label + ' is not a number.'; }
    if (v < f.min || v > f.max) { return f.label + ' is from ' + f.min + ' to ' + f.max + ' ' + f.unit + '.'; }
    if (f.integer && Math.floor(v) !== v) { return f.label + ' is a whole number.'; }
    return '';
  }
  /* A page's values as a whole: every key known, every value in range. '' when it holds. */
  function pageError(scope, value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) { return 'The ' + scope + ' settings are not a list of values.'; }
    for (var k in value) {
      if (!own(value, k)) { continue; }
      var f = fieldOf(scope, k);
      if (!f) { return 'There is no setting called ' + k + ' on that tab.'; }
      var why = fieldError(f, value[k]);
      if (why) { return why; }
    }
    if(scope==='craftwork'){
      for(var rank of ['novice','advanced','expert','master']){
        var min=fieldOf(scope,'hunt.yield.'+rank+'.min'),max=fieldOf(scope,'hunt.yield.'+rank+'.max');
        if(min&&max&&(own(value,min.key)?value[min.key]:min.def)>(own(value,max.key)?value[max.key]:max.def))
          return RANK_WORDS[rank]+' minimum game yield cannot exceed maximum.';
        var burnt=fieldOf(scope,'cook.'+rank+'.burnt'),fine=fieldOf(scope,'cook.'+rank+'.fine');
        if(burnt&&fine&&(own(value,burnt.key)?value[burnt.key]:burnt.def)+(own(value,fine.key)?value[fine.key]:fine.def)>1.000000001)
          return RANK_WORDS[rank]+' burnt and fine chances must add to at most one.';
      }
    }
    if(scope==='fishing'){
      var valueOf=function(key){var f=fieldOf(scope,key);return own(value,key)?value[key]:f.def;};
      if(fieldOf(scope,'bite.min')&&valueOf('bite.min')>valueOf('bite.max'))return 'The shortest wait for a bite cannot be longer than the longest.';
      for(var rank of ['novice','advanced','expert','master']){
        if(!fieldOf(scope,'yield.'+rank+'.min'))continue;
        if(valueOf('yield.'+rank+'.min')>valueOf('yield.'+rank+'.max'))return RANK_WORDS[rank]+' minimum catch cannot exceed maximum.';
      }
    }
    return '';
  }

  // ------------------------------------------------------------ the file --
  var state = { session: '', revision: 0, values: { gameplay: {}, exhaustion: {}, journals: {}, fishing:{}, craftwork:{}, treeRules:{} }, error: '', changed: null };
  state.session = (Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)).slice(-12);

  function settingsFile() {
    var priv = 'private';
    try {
      var st = mp.getServerSettings();
      if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; }
    } catch (e) { /* no settings to read: the server's own default folder, 'private' */ }
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  function fsOf() {
    try { return (typeof require === 'function') ? require('fs') : null; } catch (e) { return null; }
  }

  /* Every field of one page as the game should run it: the saved value, else the table's own. */
  function pageValues(scope) {
    var out = {};
    (FIELDS[scope] || []).forEach(function (f) {
      out[f.key] = own(state.values[scope], f.key) ? state.values[scope][f.key] : f.def;
    });
    return out;
  }
  function applyAll() {
    ['gameplay', 'exhaustion', 'journals', 'fishing', 'craftwork', 'treeRules'].forEach(function (scope) {
      var v = pageValues(scope);
      (FIELDS[scope] || []).forEach(function (f) {
        try { f.set(v[f.key]); } catch (e) { mlog('could not set', f.key + ':', e); }
      });
    });
  }

  function load() {
    var fs = fsOf();
    var file = settingsFile();
    if (!fs) { return; }
    var text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) {
        state.error = 'The settings file could not be read, so saving is off until it is fixed. The server log says why.';
        mlog('could not read', file + ':', (e && e.message) || e);
      }
      return;
    }
    var doc = null;
    try { doc = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e2) { doc = null; }
    var why = '';
    if (!doc || typeof doc !== 'object') { why = 'it is not JSON'; }
    else if (doc.version !== 1) { why = 'its version is not 1'; }
    else if (typeof doc.revision !== 'number' || Math.floor(doc.revision) !== doc.revision || doc.revision < 0) { why = 'its revision is not a whole number'; }
    else {
      var pages = ['gameplay', 'exhaustion', 'journals', 'fishing', 'craftwork', 'treeRules'];
      for (var i = 0; i < pages.length && !why; i++) {
        if (doc[pages[i]] === undefined) { continue; }
        why = pageError(pages[i], doc[pages[i]]);
      }
    }
    if (why) {
      state.error = 'The settings file is refused (' + why + '), and kept as it was. Saving is off until it is fixed; ' +
                    'the game runs on the tables\' own numbers.';
      mlog(file, 'is refused:', why + '. It is kept as it was, and the tables\' own numbers stand.');
      return;
    }
    state.values = { gameplay: doc.gameplay || {}, exhaustion: doc.exhaustion || {}, journals: doc.journals || {}, fishing:doc.fishing||{}, craftwork:doc.craftwork||{}, treeRules:doc.treeRules||{} };
    state.revision = doc.revision;
    state.changed = doc.changedAt ? { at: String(doc.changedAt), by: String(doc.changedBy || '') } : null;
    mlog('settings revision', state.revision, 'from', file);
  }

  /* Writes the whole file with one page changed; false and the reason when it could not. */
  function save(scope, value, by, byPid) {
    var next = { gameplay: state.values.gameplay, exhaustion: state.values.exhaustion, journals: state.values.journals, fishing:state.values.fishing, craftwork:state.values.craftwork, treeRules:state.values.treeRules };
    next[scope] = value;
    var doc = { version: 1, revision: state.revision + 1, gameplay: next.gameplay, exhaustion: next.exhaustion, journals: next.journals, fishing:next.fishing, craftwork:next.craftwork, treeRules:next.treeRules,
                changedBy: String(by || '').slice(0, 60), changedByProfile: Number(byPid) || 0,
                changedAt: new Date().toISOString() };
    var file = settingsFile();
    try {
      var fs = fsOf();
      if (fs) {
        var dir = file.slice(0, file.lastIndexOf('/'));
        if (dir) { fs.mkdirSync(dir, { recursive: true }); }
      }
      mp.writeFileWhole(file, JSON.stringify(doc, null, 2));
    } catch (e) {
      mlog('could not write', file + ':', (e && e.message) || e);
      return { ok: false, why: 'The server could not keep the settings, so nothing changed. The server log says why.' };
    }
    state.values = next;
    state.revision = doc.revision;
    state.changed = { at: doc.changedAt, by: doc.changedBy };
    if(scope==='exhaustion') {
      var n=needs();
      if(n&&n.settle) online().forEach(function(actor){try{n.settle(actor,Date.now());}catch(e){mlog('could not settle before needs change:',e);}});
    }
    applyAll();
    if(scope==='exhaustion') {
      var n=needs();
      if(n&&n.refreshEffects) online().forEach(function(actor){try{n.refreshEffects(actor);}catch(e){mlog('could not refresh needs effects:',e);}});
    }
    if(scope==='treeRules') {
      var n=needs();
      if(n&&n.refreshEffects)online().forEach(function(actor){try{n.refreshEffects(actor,true);}catch(e){mlog('could not refresh skill effects:',e);}});
    }
    return { ok: true };
  }

  // ------------------------------------------------------------ the view --
  function pageView(scope) {
    var v = pageValues(scope);
    return {
      lead: LEADS[scope],
      fields: (FIELDS[scope] || []).map(function (f) {
        return { key: f.key, label: f.label, group: f.group, unit: f.unit, min: f.min, max: f.max, step: f.step,
                 integer: f.integer, def: f.def, value: v[f.key], live:true };
      })
    };
  }
  var shownAt = 0;
  function isCouncil(pid) {
    try {return g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.council(pid):!!(g.__thornswoodIsCouncil&&g.__thornswoodIsCouncil(pid));}catch(e){return false;}
  }
  function healthView(pid) {
    if(!isCouncil(pid)&&!(g.__thornswoodStaffPermissions&&g.__thornswoodStaffPermissions.allows(pid,'health','council')))return null;
    var sample=g.__thornswoodHealthSample||null, list=online(), rows=[];
    list.forEach(function(actor){
      try{
        var user=mp.getUserByActor(actor), raw=mp.getConnectionStats&&mp.getConnectionStats(user);
        if(!raw||!Number.isFinite(raw.lastPingMs))return;
        rows.push({profile:profileOf(actor),name:String((mp.get(actor,'appearance')||{}).name||'Character'),ping:raw.lastPingMs,loss:Math.round(Number(raw.packetLoss||0)*1000)/10});
      }catch(e){/* disconnected before the transport read */}
    });
    var uptime=null,rss=null,server='';
    try{uptime=Math.floor(process.uptime());rss=Math.round(process.memoryUsage().rss/1048576);}catch(e){/* stand-in or unavailable */}
    try{server=String((mp.getServerSettings()||{}).thornswoodServer||'');}catch(e){/* unavailable */}
    return {server:server,uptime:uptime,rssMB:rss,online:list.length,sample:sample,connections:rows};
  }
  function feeRulesView(pid){
    var policy=g.__thornswoodStaffPermissions;
    if(!(policy?policy.allows(pid,'rules','admin'):roleLevel(pid)<=ROLE_HIERARCHY.admin))return null;
    var rides=g.__thornswoodCarriages, property=g.__thornswoodProperty;
    if(!rides||!rides.fareRuleRows||!property||!property.boardRuleRows)return null;
    return {fares:rides.fareRuleRows(pid),boards:property.boardRuleRows(pid)};
  }
  function viewFor(pid, said, ok, record, personalRecord, reports, tradeLog) {
    var tabs = tabsFor(pid);
    var health=healthView(pid);
    var policy=g.__thornswoodStaffPermissions;
    var mayReadRecord=policy?policy.allows(pid,'record','staff'):roleLevel(pid)<=ROLE_HIERARCHY.gamemaster;
    var mayReadReports=policy?policy.allows(pid,'reports','staff'):mayReadRecord;
    var rolesPage=policy&&policy.view(pid);
    var baseRules=g.__thornswoodPlayerBaseRules, playerBase=baseRules&&baseRules.view(pid);
    if(playerBase)tabs=tabs.concat([{key:'player-base',label:'Player base',ready:true,via:'playerBase'}]);
    var combatRules=g.__thornswoodCombatRules&&g.__thornswoodCombatRules.view(pid);
    if(combatRules)tabs=tabs.concat([{key:'combat-rules',label:'Combat rules',ready:true,via:'combatRules'}]);
    var feeRules=feeRulesView(pid);
    if(feeRules)tabs=tabs.concat([{key:'fee-rules',label:'Fares and fees',ready:true,via:'fees'}]);
    var mayReadTrade=tradeAllowed(pid);
    if(mayReadTrade&&g.__thornswoodStaff&&g.__thornswoodStaff.tradeLogCall)tabs=tabs.concat([{key:'staff-trade-log',label:'Trade log',ready:true,via:'tradeLog'}]);
    var restart=g.__thornswoodStaffRestart&&g.__thornswoodStaffRestart.view(pid);
    if(restart)tabs=tabs.concat([{key:'staff-restart',label:'Restart',ready:true,via:'restart'}]);
    if(rolesPage&&policy.realm()==='dev'){rolesPage.canCopy=true;rolesPage.copy=copyRequests[pid]||null;}
    if(rolesPage)tabs=tabs.concat([{key:'roles',label:'Roles',ready:true,via:'roles'}]);
    if(mayReadRecord&&g.__thornswoodStaff&&g.__thornswoodStaff.recentRecord)tabs=tabs.concat([{key:'staff-record',label:'Record',ready:true,via:'record'}]);
    if(mayReadReports&&g.__thornswoodStaff&&g.__thornswoodStaff.reportCall)tabs=tabs.concat([{key:'staff-reports',label:'Reports',ready:true,via:'reports'}]);
    if(health)tabs=tabs.concat([{key:'server-health',label:'Server health',ready:true,via:'health'}]);
    var pages = {};
    tabs.forEach(function (t) { if (t.ready && !t.via) { pages[t.key] = pageView(t.key); } });
    shownAt = Math.max(Date.now(), shownAt + 1);
    return {
      at: shownAt, session: state.session, revision: state.revision, error: state.error, changed: state.changed,
      tabs: tabs.map(function (t) { return { key: t.key, label: t.label, ready: !!t.ready, needs: t.needs || '', via: t.via || '' }; }),
      pages: pages, roles:rolesPage, playerBase:playerBase, combatRules:combatRules, feeRules:feeRules, restart:restart, health:health, record:mayReadRecord?(record||null):null, personalRecord:mayReadRecord?(personalRecord||null):null, reports:mayReadReports?(reports||null):null, tradeLog:mayReadTrade?(tradeLog||null):null, said: said || '', ok: ok !== false
    };
  }
  function show(actorId, pid, said, ok, record, personalRecord, reports, tradeLog) {
    try { mp.set(actorId, MENU_PROPERTY, viewFor(pid, said, ok, record,personalRecord,reports,tradeLog)); } catch (e) {
      mlog('could not send the menu to', Number(actorId).toString(16) + ':', e);
    }
  }
  /* Everybody in the world with a tab here, so nobody saves over a page drawn from an older revision unseen. */
  var viewers={}, reportRequests={}, tradeRequests={}, copyRequests={};
  function tradeAllowed(pid) {
    var policy=g.__thornswoodStaffPermissions;
    return policy?policy.allows(pid,'trade','admin'):roleLevel(pid)<=ROLE_HIERARCHY.admin;
  }
  function showStaff(exceptActor) {
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if (all[i] === exceptActor) { continue; }
      var pid = profileOf(all[i]);
      if (pid && (tabsFor(pid).length||isCouncil(pid)||(g.__thornswoodStaffPermissions&&g.__thornswoodStaffPermissions.canStaff(pid)))) { viewers[pid]=true;show(all[i],pid,'',true); }
      else if(pid&&viewers[pid]){delete viewers[pid];show(all[i],pid,'',true);}
    }
  }

  var permissionSignatures={};
  function permissionSignature(pid) {
    var policy=g.__thornswoodStaffPermissions;
    if(!policy)return '';
    return ['online','movement','visibility','kick','ban','items','claims','progression','reports','record','trade','rules','world','quests','health'].map(function(key){return Number(policy.allows(pid,key,'staff'))+''+Number(policy.allows(pid,key,'admin'));}).join('')+Number(policy.council(pid));
  }
  function refreshPermissions(exceptActor) {
    showStaff(exceptActor||0);
    var c=g.__thornswoodCharacter, social=g.__thornswoodSocial, events=g.__thornswoodEvents;
    online().forEach(function(actor){
      try {var pid=profileOf(actor);permissionSignatures[pid]=permissionSignature(pid);if(c&&c.writeState)c.writeState(actor,c.stateOf(actor),true);if(social&&social.push)social.push(actor,true);}
      catch(e){mlog('could not refresh staff authorization',e);}
    });
    if(events&&events.refresh)events.refresh();
  }
  if(typeof setInterval==='function')setInterval(function(){
    if(g.__thornswoodServerMenu!==apiRef)return;
    var c=g.__thornswoodCharacter,social=g.__thornswoodSocial,next={};
    online().forEach(function(actor){
      var pid=profileOf(actor);if(!pid)return;
      var signature=permissionSignature(pid);next[pid]=signature;
      if(permissionSignatures[pid]===undefined||permissionSignatures[pid]===signature)return;
      show(actor,pid,'',true);
      try{if(c&&c.writeState)c.writeState(actor,c.stateOf(actor),true);if(social&&social.push)social.push(actor,true);}catch(e){mlog('permission refresh failed',e);}
      if(g.__thornswoodEvents&&g.__thornswoodEvents.refresh)g.__thornswoodEvents.refresh();
    });
    permissionSignatures=next;
  },10000);
  // ------------------------------------------------------------ the lines --
  /*
    From the staff block's command, once it has said this is staff with the
    proven chat and the join pass. words is the line after /menustaff.
  */
  function command(words, pid, actorId, me, cmd) {
    var verb = String(words[0] || '').toLowerCase();
    var policy=g.__thornswoodStaffPermissions;
    if(verb==='playerbase') {
      var base=g.__thornswoodPlayerBaseRules, reply;
      if(!base||!base.allowed(pid)){show(actorId,pid,'Player base access ended.',false);return true;}
      try {
        if(words.length!==3)throw Error('Invalid edit');
        reply=base.save(pid,me,Number(words[1]),JSON.parse(decodeURIComponent(words[2])));
      }catch(e){reply={ok:false,why:'Invalid player base changes.'};}
      show(actorId,pid,reply.ok?'Saved.':reply.why,reply.ok);
      if(reply.ok)showStaff(actorId);
      return true;
    }
    if(verb==='combatrules') {
      var combat=g.__thornswoodCombatRules,result;
      try { result=combat?combat.save(pid,me,Number(words[1]),JSON.parse(decodeURIComponent(words.slice(2).join(' ')))):{ok:false,why:'Combat settings unavailable.'}; }
      catch(e){result={ok:false,why:'Invalid combat settings.'};}
      show(actorId,pid,result.ok?'Saved.':result.why,result.ok);
      if(result.ok)showStaff(actorId);
      return true;
    }
    if(verb==='fees') {
      var allowed=feeRulesView(pid), change, result=false;
      if(!allowed){show(actorId,pid,'Fee rules access ended.',false);return true;}
      try{change=JSON.parse(decodeURIComponent(words[1]||''));}catch(e){change=null;}
      if(words.length===2&&Array.isArray(change)){
        if(change[0]==='fare'&&change.length===5)result=g.__thornswoodCarriages.setFareRule(pid,change[1],change[2],change[3],change[4]);
        if(change[0]==='board'&&change.length===7)result=g.__thornswoodProperty.setBoardRule(pid,...change.slice(1));
      }
      if(result){
        var staff=g.__thornswoodStaff;
        try{if(staff&&staff.record)staff.record('settings',pid,me,0,'','Fare and fee rule: '+JSON.stringify(change),0,{tab:'fee-rules'});}catch(e){mlog('could not audit fee rule:',e);}
        show(actorId,pid,'Saved.',true);showStaff(actorId);
      }else show(actorId,pid,'Fee or shares invalid, or settings changed. Review and try again.',false);
      return true;
    }
    if(verb==='tradelog') {
      var staff=g.__thornswoodStaff;
      if(!tradeAllowed(pid)||!staff||!staff.tradeLogCall) { show(actorId,pid,'Trade log access ended.',false); return true; }
      var query;
      try{query=JSON.parse(decodeURIComponent(words[1]||''));}catch(e){query=null;}
      if(words.length!==2||!query||typeof query.q!=='string'||query.q.length>64||typeof query.flagged!=='boolean'||
         ![1,7,30,90].includes(query.days)||typeof query.kind!=='string'||!['','trade','sale','take','drop','put','takeback'].includes(query.kind)) {
        show(actorId,pid,'Invalid trade log filters.',false);return true;
      }
      var prior=tradeRequests[pid], now=Date.now();
      if(prior&&now-prior.at<1000){show(actorId,pid,'',false,null,null,null,{profile:pid,query:query,error:'Wait a second before another search.'});return true;}
      var request={at:now,life:typeof mp.getActorRuntimeIdentity==='function'?mp.getActorRuntimeIdentity(actorId):null};
      tradeRequests[pid]=request;
      staff.tradeLogCall({byProfileId:pid,q:query.q,flagged:query.flagged,days:query.days,kind:query.kind,limit:40},function(ok,result){
        if(g.__thornswoodServerMenu!==apiRef||tradeRequests[pid]!==request||profileOf(actorId)!==pid||online().indexOf(actorId)<0||!tradeAllowed(pid)||
           request.life!==null&&mp.getActorRuntimeIdentity(actorId)!==request.life)return;
        var realm=String((mp.getServerSettings()||{}).thornswoodServer||'').toLowerCase()==='dev'?'dev':'main';
        if(!ok||!result||!Array.isArray(result.rows)||result.rows.length>40||result.rows.some(r=>!r||r.server!==realm)) {
          show(actorId,pid,'',false,null,null,null,{profile:pid,query:query,error:'Trade log unavailable.'});return;
        }
        show(actorId,pid,'',true,null,null,null,{profile:pid,query:query,rows:result.rows,more:!!result.more,keepDays:result.keepDays});
      });return true;
    }
    if(verb==='restartdev') {
      var api=g.__thornswoodStaffRestart,result;
      try {result=api?api.queue(pid,actorId,cmd,Number(words[1]),decodeURIComponent(String(words[2]||''))):{ok:false,why:'Restart access unavailable.'};}
      catch(e){mlog('restart request failed',e);result={ok:false,why:'Invalid restart request.'};}
      show(actorId,pid,result.ok?'Request queued. Awaiting box receipt.':result.why,result.ok);
      return true;
    }
    if(verb==='rolecopy') {
      if(!policy||!policy.council(pid)||policy.realm()!=='dev')return true;
      var current=copyRequests[pid], status=words[1]==='status';
      if(status&&(!current||!current.id)){show(actorId,pid,'No copy requested.',false);return true;}
      if(!status&&Number(words[1])!==policy.view(pid).revision){show(actorId,pid,'Dev permissions changed. Refresh first.',false);return true;}
      if(!status&&current&&current.state==='waiting'){show(actorId,pid,'A copy is already waiting for Main.',false);return true;}
      var request=status?{id:current.id}:{revision:Number(words[1])};
      policy.requestCopy(pid,request,function(why,doc){
        if(g.__thornswoodServerMenu!==apiRef||profileOf(actorId)!==pid||online().indexOf(actorId)<0||!policy.council(pid))return;
        if(why||!doc||!doc.ok){show(actorId,pid,why||String(doc&&doc.error||'The copy was refused.'),false);return;}
        copyRequests[pid]={id:doc.id,state:doc.state,mainRevision:doc.mainRevision,why:doc.why||''};
        show(actorId,pid,doc.state==='waiting'?'Waiting for Main to apply the saved permissions.':doc.state==='done'?'Main permissions copied.':String(doc.why||'The copy did not complete.'),doc.state==='waiting'||doc.state==='done');
      });
      return true;
    }
    if(verb==='roles') {
      if(!policy||!policy.council(pid)){show(actorId,pid,'Council only.',false);return true;}
      var result;
      try {if(words.length<3)throw Error('Invalid edit');result=policy.save(pid,Number(words[1]),JSON.parse(decodeURIComponent(words.slice(2).join(' '))));}
      catch(e){result={ok:false,why:'Invalid permission changes.'};}
      show(actorId,pid,result.ok?'Saved.':result.why,result.ok);
      if(result.ok)refreshPermissions(actorId);
      return true;
    }
    if (verb === 'view') {
      if (!tabsFor(pid).length&&!isCouncil(pid)&&!(policy&&policy.canStaff(pid))) {
        delete viewers[pid];show(actorId,pid,'',true);
        tell(pid, 'There is nothing on the Esc menu for you to change.');return true;
      }
      viewers[pid]=true;
      show(actorId, pid, '', true);
      return true;
    }
    if(verb==='characterrecord') {
      var st=g.__thornswoodStaff,c=g.__thornswoodCharacter;
      if((policy?!policy.allows(pid,'record','staff'):roleLevel(pid)>ROLE_HIERARCHY.gamemaster)||!st||!c||!c.recordsFor){show(actorId,pid,'',false);return true;}
      var want=String(words[1]||'');
      if(!/^#[1-9][0-9]{0,14}$/.test(want)){tell(pid,'Give the online character number to read their record.');return true;}
      var found=st.find(want);
      if(!found.actorId){show(actorId,pid,'',true,null,{error:found.why||'Character is offline.'});return true;}
      try{show(actorId,pid,'',true,null,{name:found.name,profile:found.pid,data:c.recordsFor(found.actorId)});}
      catch(e){show(actorId,pid,'',true,null,{error:'Character record unavailable.'});}
      return true;
    }
    if(verb==='reports') {
      var staff=g.__thornswoodStaff;
      if((policy?!policy.allows(pid,'reports','staff'):roleLevel(pid)>ROLE_HIERARCHY.gamemaster)||!staff||!staff.reportCall)return true;
      var action=String(words[1]||'view'),id=String(words[2]||''),revision=Number(words[3])||0;
      if(['view','detail','claim','close','reply'].indexOf(action)<0||((action!=='view')&&!/^i[a-z0-9]{3,40}$/i.test(id)))return true;
      var request=(reportRequests[pid]||0)+1;reportRequests[pid]=request;
      staff.reportCall({byProfileId:pid,act:action,id:id,revision:revision,text:words.slice(4).join(' ').slice(0,300)},function(ok,result){
        // A successfully persisted reply still belongs to its reporting character,
        // even if this staff member refreshed the page before the response arrived.
        if(ok&&result.reply&&Number(result.reply.profile)>0){tell(result.reply.profile,'Staff replied to your report: '+String(result.reply.text||''));}
        if(g.__thornswoodServerMenu!==apiRef||reportRequests[pid]!==request||profileOf(actorId)!==pid||online().indexOf(actorId)<0||(policy?!policy.allows(pid,'reports','staff'):roleLevel(pid)>ROLE_HIERARCHY.gamemaster))return;
        if(!ok){show(actorId,pid,'',false,null,null,{error:String(result||'Could not read reports').slice(0,200)});return;}
        show(actorId,pid,'',true,null,null,{rows:result.rows});
      });return true;
    }
    if (verb === 'record') {
      if ((policy?!policy.allows(pid,'record','staff'):roleLevel(pid)>ROLE_HIERARCHY.gamemaster) || !g.__thornswoodStaff || !g.__thornswoodStaff.recentRecord) {
        show(actorId,pid,'',false);
        tell(pid,'You cannot read the staff record.');return true;
      }
      show(actorId,pid,'',true,g.__thornswoodStaff.recentRecord(Number(words[1]||7)));return true;
    }
    if (verb !== 'save' && verb !== 'reset') {
      tell(pid, 'The Esc menu does not know that one, so nothing changed.');
      mlog('refused an unknown line from profile', pid + ':', verb || '(nothing)');
      return true;
    }
    var scope = String(words[1] || '');
    var tab = null;
    for (var t = 0; t < TABS.length; t++) { if (TABS[t].key === scope) { tab = TABS[t]; } }
    if (!tab || !tab.ready || tab.via) {
      tell(pid, 'That tab saves nothing yet, so nothing changed.');
      return true;
    }
    if (!allows(pid, tab.permission)) {
      tell(pid, 'That one is not yours to run.');
      mlog('refused a', scope, 'save from profile', pid + ', whose role does not give', tab.permission);
      return true;
    }
    var fail = function (why) { show(actorId, pid, why + ' Nothing changed.', false); };
    if (state.error) { fail(state.error); return true; }
    if (String(words[2] || '') !== state.session || String(words[3] || '') !== String(state.revision)) {
      fail('The settings have changed since this page was drawn. It is drawn again now: look, then save.');
      return true;
    }
    var value = {};
    if(verb==='reset'){
      if(words.length!==4){fail('A reset names only the current tab and revision.');return true;}
      (FIELDS[scope]||[]).forEach(function(f){value[f.key]=f.def;});
    }
    for (var i = 4; i < words.length; i++) {
      var m = /^([A-Za-z0-9_.]+)=(-?[0-9]+(?:\.[0-9]+)?)$/.exec(String(words[i]));
      if (!m) { fail('The line from the page did not read.'); return true; }
      value[m[1]] = Number(m[2]);
    }
    var why = pageError(scope, Object.assign({},pageValues(scope),value));
    if (why) { fail(why); return true; }
    // Only what differs from the table's own number is kept, so a later change to a default reaches this server.
    var keep = {};
    var changes = [];
    var before = pageValues(scope);
    (FIELDS[scope] || []).forEach(function (f) {
      var v = own(value, f.key) ? value[f.key] : before[f.key];
      if (v !== f.def) { keep[f.key] = v; }
      if (v !== before[f.key]) { changes.push(f.key + ' ' + before[f.key] + ' to ' + v); }
    });
    if (!changes.length) { show(actorId, pid, 'Those are the settings already. Nothing changed.', true); return true; }
    var done = save(scope, keep, me, pid);
    if (!done.ok) { fail(done.why); return true; }
    var st = g.__thornswoodStaff;
    if (st && st.record) {
      try { st.record('settings', pid, me, 0, '', tab.label + ': ' + changes.join(', '), 0, { tab: scope, revision: state.revision }); }
      catch (e) { mlog('could not write the staff log:', e); }
    }
    mlog(me, '(profile ' + pid + ') saved', scope, 'revision', state.revision + ':', changes.join(', '));
    show(actorId, pid, 'Saved. ' + changes.length + (changes.length === 1 ? ' setting changed' : ' settings changed') +
         ', from the next piece of work and the next minute of rest. It is in the staff log.', true);
    showStaff(actorId);
    return true;
  }

  // ------------------------------------------------------------ start --
  try {
    mp.makeProperty(MENU_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st) { return; }',
        '    if (st.thornswoodMenuAt === v.at) { return; }',
        '    st.thornswoodMenuAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    var src = "(function(){try{" +',
        '      "var d=" + body + ";" +',
        '      "if(window.thornswoodMenu&&window.thornswoodMenu.setData){window.thornswoodMenu.setData(d);}" +',
        '      "}catch(e){/* no menu on the page yet: the next send draws it */}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  load();
  applyAll();
  showStaff(0);

  var apiRef = g.__thornswoodServerMenu = {
    ROLE_HIERARCHY: ROLE_HIERARCHY, PERMISSIONS: PERMISSIONS, TABS: TABS,
    roleLevel: roleLevel, allows: allows, tabsFor: tabsFor, viewFor: viewFor, isCouncil:isCouncil,
    command: command, rolesRead:refreshPermissions, state: state, FIELDS: FIELDS, pageError: pageError, settingsFile: settingsFile
  };
  mlog('ready:', FIELDS.gameplay.length, 'XP settings,', FIELDS.exhaustion.length, 'rest settings, revision', state.revision +
       (state.error ? ', saving off: ' + state.error : ''));
})();
// ==== end thornswood server menu ====
