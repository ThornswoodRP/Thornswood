// ---------------------------------------------------------------------------
// THE CARCASS PANEL: A BODY IS WORKED IN STEPS (#9215).
//
// Patrick on the Hunterborn card (q-modreview-add-7900, 20 Dec 2026): "I
// fucking love this actually see if we can make it compatible." Hunterborn's
// own scripts do nothing here, because the client lets no Papyrus event
// through (scripts/dev/Audit-PapyrusEvents.py), so what he picked of it is
// built in the server. His answers on the page, 20 Dec 12:18 PM:
//
//   steps A  A Hunter's press on an animal body opens a panel with four
//            steps: Field dress, Skin, Harvest and Butcher. Field dress
//            comes first and opens the body; each of the other three takes
//            its own part of it.
//   time A   Each step takes a few real seconds: longer for a bigger animal,
//            shorter by rank. The body lies 15 minutes instead of 5 so the
//            steps fit (HUNT_TUNING.bodySeconds).
//   skill A  The Hunter rank decides how much comes off, as it did before.
//
// WHICH PART IS WHOSE. Each thing a body gives (its death items, the hunt
// table) belongs to one step, read from the item itself: food, by the food
// table, is Butcher's; an item carrying Skyrim's VendorItemAnimalHide keyword
// (914ea:Skyrim.esm, read in Skyrim.esm on 20 Dec) is Skin's; anything else,
// the claws, teeth, tusks, chitin, venom and fat, is Harvest's. A step with
// nothing on this body is shown and cannot be pressed.
//
// HOW LONG A STEP TAKES. Hunterborn sizes its animals 1 to 7 (a hare 1, a
// deer 2, a horse 3, a cow 4, a troll 5, a mammoth 7) and spends five game
// minutes a size. Here it is real seconds: 2 and one more for each size, then
// a share off by rank (a master takes a bit over half a novice's time). The
// size is the race's, read from the engine (Actor.GetRace), in SIZE_BY_RACE.
//
// ONCE A LIFE, STEP BY STEP. The shared resource stock already says a body is
// dressed once a life (stock.dress); Field dress is that, and the other three
// are stock.part, each once a life, by whoever finishes it first. Two Hunters
// can work one body: one step at a time on it, and the panel says who is at
// it. A step is finished, and paid, only if the Hunter is still within reach
// of the same body in the same life when its time is up; walking away, closing
// the panel or the body standing back up ends it and nothing is taken.
//
// The panel is game/ui/thornswood-carcass.js. The view goes out on the
// owner-only property thornswoodCarcassView, the way the dungeon door's does,
// and its buttons send /carcass <step> and /carcass close. Nobody types them
// (Patrick, 4 Oct: buttons, not commands).
// ---------------------------------------------------------------------------
// CARCASS WORK BEGIN
function createCarcassWork(env) {
  const STEPS = ['dress', 'skin', 'harvest', 'butcher'];
  const LABEL = { dress: 'Field dress', skin: 'Skin', harvest: 'Harvest', butcher: 'Butcher' };
  const DOING = { dress: 'field dressing', skin: 'skinning', harvest: 'harvesting', butcher: 'butchering' };
  const HIDE_KEYWORD = '914ea:Skyrim.esm';
  // Seconds a step takes: SECONDS.base plus SECONDS.perSize for each size,
  // times the share for the Hunter's rank (novice, advanced, expert, master).
  const SECONDS = { base: 2, perSize: 1, byRank: [1, 0.85, 0.7, 0.55] };
  /*
    Hunterborn's sizes, by the race the engine says the body is. Every race
    with a row in the hunt table has a line (game/tests/test-9215-carcass.js
    holds that). Hunterborn names chickens, hares, skeevers, mudcrabs and
    slaughterfish 1; deer, wolves, foxes, goats, dogs and cow elk 2; brown
    bears, bull elk, horses, sabre cats and chaurus 3; cows 4; cave and snow
    bears, horkers and trolls 5; mammoths 7. The rest are placed beside the
    animal nearest their size: the spiders by their three sizes, the netch,
    the ash hopper, the huskies with the dogs, the boar with the deer and the
    white stag with the elk. The ghosts whose remains a Hunter works (#9760)
    are people's races, put with the bull elk at 3.
  */
  const SIZE_BY_RACE = {
    ChickenRace: 1, OR_ChickenRace: 1, HareRace: 1, SkeeverRace: 1, SkeeverWhiteRace: 1, MudcrabRace: 1,
    SlaughterfishRace: 1, FrostbiteSpiderRace: 1, DLC2AshHopperRace: 1,
    ccBGSSSE001_MudcrabRaceFlamingPot: 1, ccBGSSSE001_MudcrabRaceFrenzied: 1,
    DeerRace: 2, DLC1DeerGlowRace: 2, WolfRace: 2, FoxRace: 2, GoatRace: 2, EE_GoatAnimalRace01: 2,
    DogRace: 2, DogCompanionRace: 2, DLC1HuskyBareRace: 2, DLC1HuskyArmoredRace: 2,
    DLC1HuskyBareCompanionRace: 2, DLC1HuskyArmoredCompanionRace: 2, FrostbiteSpiderRaceLarge: 2,
    DLC1ChaurusHunterRace: 2, DLC2NetchCalfRace: 2, DLC2BoarRace: 2,
    BearBrownRace: 3, ElkRace: 3, WhiteStagRace: 3, HorseRace: 3, CartHorseRace: 3, SabreCatRace: 3,
    SabreCatSnowyRace: 3, DLC1SabreCatGlowRace: 3, ChaurusRace: 3, ChaurusReaperRace: 3,
    DLC1_BF_ChaurusRace: 3, DLC2ExpSpiderBaseRace: 3, ZWJ_Polymorph68_GiantMudcrabRace: 3,
    CowRace: 4, FrostbiteSpiderRaceGiant: 4, DLC2NetchRace: 4,
    BearBlackRace: 5, BearSnowRace: 5, HorkerRace: 5, ccBGSSSE001_HorkerRaceVampire: 5, TrollRace: 5, TrollFrostRace: 5,
    DLC1TrollRaceArmored: 5, DLC1TrollFrostRaceArmored: 5,
    // A werewolf (#5038) stands as big as a troll.
    WerewolfBeastRace: 5,
    MammothRace: 7,
    // A ghost's remains (#9760) are a person's size: the races of Skyrim's
    // people, which its ghosts are, sit with the bull elk and the horse.
    NordRace: 3, ImperialRace: 3, BretonRace: 3, RedguardRace: 3, DarkElfRace: 3, HighElfRace: 3,
    WoodElfRace: 3, OrcRace: 3, ArgonianRace: 3, KhajiitRace: 3
  };
  // A race no line names, one a new plugin brings, is a deer's size until
  // somebody places it; the log says so once per race.
  const UNPLACED_SIZE = 2;
  const PANEL_PROPERTY = 'thornswoodCarcassView';

  const mp = env.mp;
  const state = env.state || { asked: {}, busy: {}, shownAt: 0 };
  state.asked = state.asked || {};
  state.busy = state.busy || {};
  let token = 0;
  const stepOfItem = {};
  const unplaced = {};

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  /*
    A PART THAT ASKS MORE THAN ITS BODY (#9760). hunts.json gives a part a
    rank when it takes a higher Hunter than the body does: Patrick, 22 Dec
    2026, an expert Hunter also takes the skull off a troll, a body an
    advanced Hunter works. Below that rank the part is shown with the rank it
    takes and is not given; the rest of the body is.
  */
  const RANKS = ['novice', 'advanced', 'expert', 'master'];
  function partFor(g, rankStep) {
    if (!g.rank) return true;
    const want = RANKS.indexOf(g.rank);
    return rankStep >= (want < 0 ? RANKS.length - 1 : want);
  }

  function hasHideKeyword(item) {
    const id = env.idOf(item);
    const hide = env.idOf(HIDE_KEYWORD);
    if (!id || !hide || typeof mp.lookupEspmRecordById !== 'function') return false;
    let res = null;
    try { res = mp.lookupEspmRecordById(id) || null; } catch (e) { return false; }
    const fields = (res && res.record && res.record.fields) || [];
    for (let i = 0; i < fields.length; i++) {
      if (!fields[i] || String(fields[i].type) !== 'KWDA') continue;
      const b = fields[i].data || [];
      for (let at = 0; at + 3 < b.length; at += 4) {
        const local = (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
        let global = local;
        if (typeof res.toGlobalRecordId === 'function') {
          try { global = Number(res.toGlobalRecordId(local)) || 0; } catch (e) { global = 0; }
        }
        if (global === hide) return true;
      }
    }
    return false;
  }

  /* The step a part comes off in: food is Butcher's, a hide Skin's, the rest Harvest's. */
  function stepOf(item) {
    if (own(stepOfItem, item)) return stepOfItem[item];
    const food = env.foods && own(env.foods, item) ? env.foods[item] : null;
    const step = food && food.k === 'food' ? 'butcher' : hasHideKeyword(item) ? 'skin' : 'harvest';
    stepOfItem[item] = step;
    return step;
  }

  function sizeOf(refrId) {
    const race = String(env.raceOf(refrId) || '');
    if (race && own(SIZE_BY_RACE, race)) return SIZE_BY_RACE[race];
    const key = race || '(none)';
    if (!unplaced[key]) {
      unplaced[key] = true;
      env.log('[carcass] no size for race', key + ': worked as size', UNPLACED_SIZE);
    }
    return UNPLACED_SIZE;
  }

  function stepMs(refrId, rankStep) {
    const share = SECONDS.byRank[rankStep] || SECONDS.byRank[0];
    return Math.round((SECONDS.base + SECONDS.perSize * sizeOf(refrId)) * share * 1000);
  }

  function stockState(refrId) {
    const stock = env.stock();
    return stock && stock.steps ? stock.steps(refrId) : null;
  }

  /* What the panel shows for this person at this body. */
  function view(actorId, note) {
    const ask = state.asked[actorId];
    if (!ask) return { open: false };
    const check = env.gate(actorId, ask.ref, ask.base);
    const body = check && check.body;
    const done = stockState(ask.ref) || { dressed: false, steps: [] };
    const busy = state.busy[ask.ref] || null;
    const gives = (body && body.gives) || [];
    const rankStep = env.rankStep(actorId);
    const rows = STEPS.map(function (step) {
      const here = step === 'dress' ? [] : gives.filter(function (g) { return stepOf(g.item) === step; });
      const parts = here.map(function (g) {
        if (!partFor(g, rankStep)) return g.name + ' (' + g.rank + ' Hunter)';
        return typeof g.chance === 'number' ? g.name + ' (sometimes)' : g.name;
      });
      const mine = here.filter(function (g) { return partFor(g, rankStep); });
      const taken = step === 'dress' ? done.dressed : done.steps.indexOf(step) >= 0;
      let can = !busy && !taken && (step === 'dress' || (done.dressed && mine.length > 0));
      if (check && check.refusal) can = false;
      return {
        step: step, label: LABEL[step], parts: parts, done: taken,
        empty: step !== 'dress' && parts.length === 0, can: can,
        busy: !!busy && busy.step === step, mine: !!busy && busy.step === step && busy.actor === actorId,
        ms: busy && busy.step === step ? Math.max(0, busy.until - env.now()) : 0,
        of: busy && busy.step === step ? busy.ms : 0
      };
    });
    let line = note || '';
    if (!line && busy && busy.actor !== actorId) line = 'Someone is ' + DOING[busy.step] + ' this ' + (body ? body.name : 'body') + '.';
    if (!line && check && check.refusal) line = check.refusal;
    const left = rows.some(function (r) { return !r.done && !r.empty; });
    if (!line && !left) line = 'There is nothing more to take off this ' + (body ? body.name : 'body') + '.';
    return { open: true, name: body ? body.name : 'Carcass', steps: rows, note: line };
  }

  try {
    mp.makeProperty(PANEL_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st) { return; }',
        '    if (st.thornswoodCarcassAt === v.at) { return; }',
        '    st.thornswoodCarcassAt = v.at;',
        '    var src = "(function(){try{" +',
        '      "var d=" + JSON.stringify(v) + ";" +',
        '      "if(window.thornswoodCarcass&&window.thornswoodCarcass.setData){window.thornswoodCarcass.setData(d);}" +',
        '      "}catch(e){/* no panel on the page yet: the next send draws it */}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  function show(actorId, payload) {
    const v = JSON.parse(JSON.stringify(payload));
    state.shownAt = Math.max(env.now(), state.shownAt + 1);
    v.at = state.shownAt;
    try { mp.set(actorId, PANEL_PROPERTY, v); } catch (e) {
      env.log('[carcass] could not send the panel to', Number(actorId).toString(16) + ':', String(e));
    }
  }

  /* Everybody with this body's panel open sees it as it is now. */
  function showAll(refrId, actorId, note) {
    Object.keys(state.asked).forEach(function (key) {
      const who = Number(key);
      if (state.asked[key].ref !== refrId) return;
      show(who, view(who, who === actorId ? note : ''));
    });
  }

  /*
    Called by loot() once the press is a Hunter's, on a body in the hunt table,
    within reach and of a rank that may work it. '' means the panel went up.
  */
  function open(actorId, refrId, baseDesc) {
    state.asked[actorId] = { ref: refrId, base: baseDesc };
    show(actorId, view(actorId, ''));
    return '';
  }

  function stop(actorId) {
    Object.keys(state.busy).forEach(function (ref) {
      const busy = state.busy[ref];
      if (busy.actor !== actorId) return;
      delete state.busy[ref];
      showAll(Number(ref), 0, '');
    });
  }

  function start(actorId, step) {
    const ask = state.asked[actorId];
    if (!ask) return 'Press the body again.';
    if (STEPS.indexOf(step) < 0) return '';
    const check = env.gate(actorId, ask.ref, ask.base);
    if (!check) { delete state.asked[actorId]; show(actorId, { open: false }); return 'The body is gone.'; }
    if (check.refusal) { show(actorId, view(actorId, check.refusal)); return ''; }
    if (state.busy[ask.ref]) { show(actorId, view(actorId, '')); return ''; }
    const row = view(actorId, '').steps.filter(function (r) { return r.step === step; })[0];
    if (!row || !row.can) {
      const dressed = (stockState(ask.ref) || { dressed: false }).dressed;
      const why = row && row.done ? 'That is already done on this ' + check.body.name + '.' :
        row && row.empty ? 'There is nothing to ' + LABEL[step].toLowerCase() + ' on this ' + check.body.name + '.' :
        !dressed || step === 'dress' ? 'Field dress the ' + check.body.name + ' first.' :
        'What is left to ' + LABEL[step].toLowerCase() + ' on this ' + check.body.name + ' takes a higher Hunter.';
      show(actorId, view(actorId, why));
      return '';
    }
    stop(actorId);
    const ms = stepMs(ask.ref, env.rankStep(actorId));
    const mark = ++token;
    state.busy[ask.ref] = { actor: actorId, step: step, base: ask.base, until: env.now() + ms, ms: ms, token: mark };
    arm(ask.ref);
    showAll(ask.ref, actorId, '');
    return '';
  }

  function arm(refrId) {
    const busy = state.busy[refrId];
    if (!busy) return;
    env.setTimeout(function () { finish(refrId, busy.token); }, Math.max(0, busy.until - env.now()));
  }

  /* The step's time is up: paid if the Hunter is still at the same body in the same life. */
  function finish(refrId, mark) {
    const busy = state.busy[refrId];
    if (!busy || busy.token !== mark) return;
    delete state.busy[refrId];
    const actorId = busy.actor;
    const ask = state.asked[actorId];
    const name = (env.hunts[busy.base] || {}).name || 'body';
    const check = env.gate(actorId, refrId, busy.base);
    if (!ask || ask.ref !== refrId || !check || check.refusal) {
      const why = !check ? 'The ' + name + ' stood back up before you finished.' :
        check.refusal || 'You stopped ' + DOING[busy.step] + ' the ' + name + '.';
      env.say(actorId, why);
      showAll(refrId, actorId, why);
      return;
    }
    const stock = env.stock();
    const said = busy.step === 'dress' ? dress(actorId, refrId, check, stock) : take(actorId, refrId, busy.step, check, stock);
    env.say(actorId, said);
    showAll(refrId, actorId, said);
  }

  function dress(actorId, refrId, check, stock) {
    if (!stock) return 'This carcass is unavailable for now.';
    const result = stock.dress(refrId, function () { return true; });
    if (!result.ok) return 'Someone has already field dressed this ' + check.body.name + '.';
    env.activity(actorId);
    const rank = env.credit(actorId);
    return 'You field dress the ' + check.body.name + '.' + (rank ? ' ' + rank : '');
  }

  function take(actorId, refrId, step, check, stock) {
    if (!stock) return 'This carcass is unavailable for now.';
    const goods = [], took = [];
    let unloadable = false, missed = false;
    const rankStep = env.rankStep(actorId);
    (check.body.gives || []).forEach(function (g) {
      if (stepOf(g.item) !== step) return;
      // a part above this Hunter's rank (#9760) stays on the body
      if (!partFor(g, rankStep)) return;
      // a part not every body has (hunts.json chance, #4649): the antlers
      // off half the elk, the boar's meat now and then
      if (typeof g.chance === 'number' && env.randInt(1, 100) > g.chance) { missed = true; return; }
      const n = env.randInt(check.pair[0], check.pair[1]);
      if (n <= 0) return;
      if (!env.idOf(g.item)) { unloadable = true; return; }
      goods.push({ item: g.item, count: n });
      took.push(n + ' ' + g.name);
    });
    if (unloadable) return 'This carcass has supplies missing from the load order. Tell staff with /helpme.';
    if (!goods.length && missed) {
      // this body has none of it: the step is spent all the same, so it is
      // not worked again until the roll comes up
      const spent = stock.part(refrId, step, function () { return true; });
      if (!spent.ok) return 'Someone has already done that on this ' + check.body.name + '.';
      return 'You find nothing worth taking off the ' + check.body.name + '.';
    }
    if (!goods.length) return 'There is nothing to ' + LABEL[step].toLowerCase() + ' on this ' + check.body.name + '.';
    const result = stock.part(refrId, step, function () { return env.give(actorId, goods); });
    if (!result.ok) return 'Someone has already done that on this ' + check.body.name + '.';
    goods.forEach(function (g) { env.gathered(actorId, g.item, g.count); });
    return 'You take ' + env.saidInOrder(took) + ' off the ' + check.body.name + '.';
  }

  /*
    /carcass dress|skin|harvest|butcher   a step's button
    /carcass close                        Close, or Escape: ends a step not yet done
  */
  function command(parts, actorId, profileId, toProfile) {
    const what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    if (what === 'close') {
      stop(actorId);
      delete state.asked[actorId];
      show(actorId, { open: false });
      return true;
    }
    const line = start(actorId, what);
    if (line) toProfile(profileId, line);
    return true;
  }

  // A reload keeps state on globalThis: a step under way is finished on time.
  Object.keys(state.busy).forEach(function (ref) { arm(Number(ref)); });

  return { open: open, command: command, view: view, stepOf: stepOf, sizeOf: sizeOf, stepMs: stepMs,
    STEPS: STEPS, SIZE_BY_RACE: SIZE_BY_RACE, SECONDS: SECONDS, PANEL_PROPERTY: PANEL_PROPERTY, state: state };
}
// CARCASS WORK END
try {
  globalThis.__thornswoodCarcassState = globalThis.__thornswoodCarcassState || { asked: {}, busy: {}, shownAt: 0 };
  globalThis.__thornswoodCarcass = createCarcassWork({
    mp: mp, now: function () { return Date.now(); },
    setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
    state: globalThis.__thornswoodCarcassState,
    stock: function () { return globalThis.__thornswoodResourceStock || null; },
    hunts: HUNTS_BY_BASE, foods: (typeof FOODS !== 'undefined' && FOODS && FOODS.items) || {},
    gate: huntGate, idOf: idOf,
    // A part's goods in one inventory write, as every gathering pays, and
    // counted for the hold's economy.
    give: function carcassPart(actorId, goods) { return addItemsAtomic(actorId, goods); },
    gathered: function (actorId, item, count) { economyGathered(actorId, item, count); },
    credit: function (actorId) { return creditWork(actorId, 'loot'); },
    activity: function (actorId) { globalThis.__thornswoodCharacter?.recordActivity?.(actorId, 'carcasses', 1); },
    rankStep: function (actorId) { return rankStep(actorId, 'hunter'); },
    raceOf: raceEdidOf, randInt: randInt, saidInOrder: saidInOrder,
    say: function (actorId, text) { notify(actorId, text); say(actorId, text); },
    log: log
  });
} catch (error) { log('The carcass panel could not start: ' + error); }
