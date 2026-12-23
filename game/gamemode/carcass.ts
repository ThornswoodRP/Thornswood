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
//   pelts A  A pelt has a quality, from the rank and the hunting knife.
//   knife A  A hunting knife is the Hunter's tool, like the Miner's pickaxe:
//            no knife in the pack, no work on a body (toolGate, refused at
//            the press and again when a step starts and when it is paid). A
//            better knife gives more, and it wears down: one use a body, at
//            Field dress, the step that counts toward the rank, the way a
//            seam takes one use off a pick (wearTool). The best knife in the
//            pack is the one that grades the work and the one that wears.
//   items A  Hunterborn's own records: its pelts, parts and bones.
//
// HUNTERBORN'S PARTS. A body the hunt table joins to one of Hunterborn's
// animals carries hb (scripts/dev/Build-HuntTable.ps1 reads them out of
// Hunterborn.esp): its pelts worst to best (Poor, the game's own, Fine and
// Flawless), its parts in three tiers worst to best, and its bones. Skin
// gives one pelt, Harvest one tier of parts, and Butcher the body's meat and
// its bones. Which pelt and which tier is the GRADE: the Hunter's rank counts
// two and the knife's tier one, halved, so a novice with a plain knife gets
// the poorest, a novice with an ebony knife or an advanced Hunter with a
// plain one the next, and an expert with an ebony knife or any master the
// best the animal has. A body Hunterborn has no animal for (a troll, a
// spider) or that two of its animals match equally gives what
// it gave before, split by kind as below.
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
// CARRYING (Patrick's answers on the page, 21 Dec 7:12 AM, after "others C"
// and "carry A" of the 20th):
//
//   carrysize A  Size 1 is small and size 2 is medium (the sizes above). A
//                Hunter carries both; anyone else carries a small one only,
//                to bring it to a Hunter. Size 3 and up is worked where it
//                fell.
//   carrywork A  A carried carcass is Hunterborn's own item for that animal
//                (hb.carcass, _DS_CarcassFresh_<animal>). Dropped and
//                pressed, it opens this same panel, with a Pick up button.
//   spoil A      A carried carcass goes off on the raw meat clock (the
//                spoilage block asks carcassOf for its name and life). Once
//                spoiled, Butcher gives only its bones; the pelt and the
//                parts keep.
//
// A body is carried off whole or not at all: only before Field dress, and
// only while nobody is at a step on it. Carrying takes every step of this
// life at once on the shared stock (stock.carry), so nobody else works it,
// and the body is put out of the world (isDisabled) until it stands back up,
// when onStand puts it back. The engine's own respawn leaves a disabled
// actor disabled (MpActor::Respawn, read in the fork 21 Dec).
//
// A dropped carcass is the engine's own item on the ground. A press on it is
// answered by pressedItem before anything else in mp.onActivate: anyone may
// pick up one they may carry (the engine's pickup, which keeps the days or
// "(spoiled)" the item carries in its name); a Hunter who may work it gets
// the panel, whose Pick up presses it again for them; anybody else is told
// why not. The engine tells the gamemode the name the item lies with
// (pickupName, skymp #439), which is how a spoiled one is known. Its steps
// are kept on the item (thornswoodCarcassWork) and it is picked up only
// while none is done; once the last step with something on it is done, the
// item is gone (ObjectReference.Delete, as a dropped item is when picked
// up). Every animal that shares a carcass item shares its row: the lowest
// rank of those rows works it, because the item cannot say which of them it
// was (the wolves are one Hunterborn animal).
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
  // The biggest size each may carry (carrysize A).
  const CARRY = { hunter: 2, anyone: 1 };
  // On a dropped carcass: { version: 1, dressed, steps }, its steps done.
  const WORK_PROPERTY = 'thornswoodCarcassWork';
  // On a body carried off: { version: 1 }, so onStand puts it back.
  const CARRIED_PROPERTY = 'thornswoodCarriedOff';
  const SPOILED = / \(spoiled\)$/;
  /*
    Hunterborn's hunting knives, worst to best: the accept list of the
    Hunter's tool (TOOLS.hunter in the tool block, which says where the order
    was read), handed in as env.knives so there is one list. A knife's tier
    is its third of the list: Stone to Steel 0, Dwarven to Glass 1, Ebony to
    Dragonbone 2. The best knife in the pack counts.
  */
  const HUNTING_KNIVES = env.knives || [];

  const mp = env.mp;
  const state = env.state || { asked: {}, busy: {}, shownAt: 0 };
  state.asked = state.asked || {};
  state.busy = state.busy || {};
  let token = 0;
  // The Pick up button's own press, let through while it runs: { ref, actor }.
  let picking = null;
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

  try {
    [WORK_PROPERTY, CARRIED_PROPERTY].forEach(function (name) {
      mp.makeProperty(name, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  /*
    The hunt table's row for a carcass item, by its record: of the rows that
    share it, the one of the lowest rank (the header says why). Its key, or
    null for an item that is no carcass.
  */
  let rowsByCarcass = null;
  function rowOfCarcass(desc) {
    if (!rowsByCarcass) {
      rowsByCarcass = {};
      const RANKS = ['novice', 'advanced', 'expert', 'master'];
      const rankOf = function (row) { const at = RANKS.indexOf(String(row.rank || 'novice')); return at < 0 ? 0 : at; };
      Object.keys(env.hunts || {}).sort().forEach(function (base) {
        const row = env.hunts[base];
        const item = row && row.hb && row.hb.carcass;
        if (!item) return;
        if (!own(rowsByCarcass, item) || rankOf(row) < rankOf(env.hunts[rowsByCarcass[item]])) rowsByCarcass[item] = base;
      });
    }
    return own(rowsByCarcass, desc) ? rowsByCarcass[desc] : null;
  }

  /* For the spoilage block: { name } of a carcass item, or null. */
  function carcassOf(desc) {
    const base = rowOfCarcass(String(desc || ''));
    if (!base) return null;
    const hb = env.hunts[base].hb;
    return { name: hb.carcassName || (env.hunts[base].name + ' Carcass') };
  }

  function sizeOf(refrId) {
    return sizeOfRace(String(env.raceOf(refrId) || ''));
  }

  /* The size of what this ask is about: a body by its race, a carcass item by its row's. */
  function sizeOfAsk(ask) {
    return ask.item ? sizeOfRace(String(((env.hunts[ask.base] || {}).hb || {}).race || '')) : sizeOf(ask.ref);
  }

  function sizeOfRace(race) {
    if (race && own(SIZE_BY_RACE, race)) return SIZE_BY_RACE[race];
    const key = race || '(none)';
    if (!unplaced[key]) {
      unplaced[key] = true;
      env.log('[carcass] no size for race', key + ': worked as size', UNPLACED_SIZE);
    }
    return UNPLACED_SIZE;
  }

  function stepMs(refrId, rankStep) {
    return msOfSize(sizeOf(refrId), rankStep);
  }

  function msOfSize(size, rankStep) {
    const share = SECONDS.byRank[rankStep] || SECONDS.byRank[0];
    return Math.round((SECONDS.base + SECONDS.perSize * size) * share * 1000);
  }

  /* The best hunting knife in the pack: its place in HUNTING_KNIVES, or -1. */
  function bestKnife(actorId) {
    let inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { return -1; }
    const held = {};
    ((inv && inv.entries) || []).forEach(function (e) { if (e && e.count > 0) held[e.baseId] = true; });
    for (let i = HUNTING_KNIVES.length - 1; i >= 0; i--) {
      const id = env.idOf(HUNTING_KNIVES[i]);
      if (id && held[id]) return i;
    }
    return -1;
  }

  function knifeTier(actorId) {
    const at = bestKnife(actorId);
    return at < 0 ? 0 : Math.floor(at * 3 / HUNTING_KNIVES.length);
  }

  /* The refusal when there is no hunting knife in the pack, else null. */
  function noKnife(actorId) {
    return env.toolGate ? env.toolGate(actorId) : null;
  }

  /* Which of `top + 1` pelts or tiers this Hunter gets: rank twice, knife once, halved. */
  function gradeOf(actorId, top) {
    const g = Math.floor((env.rankStep(actorId) * 2 + knifeTier(actorId)) / 2);
    return Math.max(0, Math.min(top, g));
  }

  /*
    What one step gives this Hunter on this body: rows of { item, name, count },
    where a count of 0 means as many as the rank's pair rolls (the body's own
    parts, as before) and any other count is Hunterborn's own. A spoiled
    carcass's Butcher gives only its bones (spoil A): the meat is gone, the
    pelt and the parts keep.
  */
  function partsFor(actorId, body, step, spoiled) {
    if (step === 'dress' || !body) return [];
    const gives = body.gives || [];
    const bodyOwn = function (s) {
      return gives.filter(function (g) { return stepOf(g.item) === s; })
        .map(function (g) { return { item: g.item, name: g.name, count: 0, rank: g.rank, chance: g.chance }; });
    };
    const hb = body.hb;
    if (!hb) return bodyOwn(step);
    const fixed = function (list) {
      return (list || []).map(function (g) { return { item: g.item, name: g.name, count: Math.max(1, Number(g.count) || 1) }; });
    };
    if (step === 'skin') {
      const pelts = hb.pelts || [];
      return pelts.length ? fixed([pelts[gradeOf(actorId, pelts.length - 1)]]) : [];
    }
    if (step === 'harvest') {
      const tiers = hb.parts || [];
      return tiers.length ? fixed(tiers[gradeOf(actorId, tiers.length - 1)]) : [];
    }
    return (spoiled ? [] : bodyOwn('butcher')).concat(fixed(hb.bones));
  }

  /* The gate for what this ask is about: a body's (huntGate) or a dropped carcass's. */
  function gateOf(actorId, ask) {
    return ask.item ? itemGate(actorId, ask.ref, ask.base) : env.gate(actorId, ask.ref, ask.base);
  }

  /* Whether a dropped carcass still lies there as the item it was. */
  function itemHere(refrId, base) {
    const hb = (env.hunts[base] || {}).hb;
    if (!hb) return false;
    try {
      return mp.get(refrId, 'isDisabled') === false && mp.get(refrId, 'baseDesc') === hb.carcass;
    } catch (e) { return false; }
  }

  /* The name a dropped item lies with (pickupName, skymp #439), or null when the engine cannot say. */
  function lyingName(refrId) {
    try { return String(mp.get(refrId, 'pickupName') || ''); } catch (e) {
      env.log('[carcass] the engine could not say the name', Number(refrId).toString(16), 'lies with:', String(e));
      return null;
    }
  }

  /*
    A dropped carcass, answered the way huntGate answers for a body: null
    when it is not there any more, else { refusal } or { body, pair }, the
    body being its row under the carcass's own name, and spoiled.
  */
  function itemGate(actorId, refrId, base) {
    if (!itemHere(refrId, base)) return null;
    if (!env.reach(actorId, refrId)) return { refusal: 'Come closer to this carcass.' };
    const name = lyingName(refrId);
    if (name === null) return { refusal: 'This carcass is unavailable for now.' };
    const row = env.hunts[base];
    const check = Object.assign({}, env.workGate(actorId, row) || {});
    check.body = Object.assign({}, row, { name: row.hb.carcassName || row.name + ' Carcass' });
    check.spoiled = SPOILED.test(name);
    return check;
  }

  /* A dropped carcass keeps its own steps, as the stock keeps a body's. */
  function itemSteps(refrId) {
    let kept = null;
    try { kept = mp.get(refrId, WORK_PROPERTY); } catch (e) { kept = null; }
    if (!kept || kept.version !== 1) return { dressed: false, steps: [] };
    return { dressed: !!kept.dressed, steps: Array.isArray(kept.steps) ? kept.steps.slice() : [] };
  }

  function itemReserve(refrId, before, after, grant) {
    mp.set(refrId, WORK_PROPERTY, { version: 1, dressed: after.dressed, steps: after.steps });
    let ok = false;
    try { ok = grant() !== false; } finally {
      if (!ok) mp.set(refrId, WORK_PROPERTY, { version: 1, dressed: before.dressed, steps: before.steps });
    }
    return { ok: ok };
  }

  const ITEM_STOCK = {
    steps: itemSteps,
    dress: function (refrId, grant) {
      const before = itemSteps(refrId);
      if (before.dressed) return { ok: false };
      return itemReserve(refrId, before, { dressed: true, steps: before.steps }, grant);
    },
    part: function (refrId, step, grant) {
      const before = itemSteps(refrId);
      if (!before.dressed || before.steps.indexOf(step) >= 0) return { ok: false };
      return itemReserve(refrId, before, { dressed: true, steps: before.steps.concat([step]) }, grant);
    }
  };

  function stockOf(ask) { return ask.item ? ITEM_STOCK : env.stock(); }

  function stockState(ask) {
    const stock = stockOf(ask);
    return (stock && stock.steps ? stock.steps(ask.ref) : null) || { dressed: false, steps: [] };
  }

  /*
    Whether this person may carry this off now: null when there is no
    carrying it at all (no carcass item for the animal, or no body), '' when
    they may, else the sentence why not.
  */
  function carryWhy(actorId, ask, check, done) {
    if (!check || !check.body) return null;
    const hb = check.body.hb;
    if (!hb || !hb.carcass || !env.idOf(hb.carcass)) return null;
    const size = sizeOfAsk(ask);
    const limit = check.hunter === false ? CARRY.anyone : CARRY.hunter;
    if (size > CARRY.hunter) return 'Too big to carry. It is worked where it fell.';
    if (size > limit) return 'Only a Hunter can carry a ' + check.body.name + '.';
    if (done.dressed || done.steps.length) {
      return ask.item ? 'It is opened. Finish it where it lies.' : 'It is opened. Finish it here.';
    }
    if (state.busy[ask.ref]) return 'Someone is working it.';
    return '';
  }

  /* Whether a step with something on it is still to be done. */
  function anyLeft(actorId, ask, check, done) {
    return STEPS.some(function (step) {
      const taken = step === 'dress' ? done.dressed : done.steps.indexOf(step) >= 0;
      return !taken && (step === 'dress' || partsFor(actorId, check.body, step, check.spoiled).length > 0);
    });
  }

  /* What the panel shows for this person at this body or carcass. */
  function view(actorId, note) {
    const ask = state.asked[actorId];
    if (!ask) return { open: false };
    const check = gateOf(actorId, ask);
    const body = check && check.body;
    const spoiled = !!(check && check.spoiled);
    const done = stockState(ask);
    const busy = state.busy[ask.ref] || null;
    const lacking = check && !check.refusal ? noKnife(actorId) : null;
    const rankStep = env.rankStep(actorId);
    const rows = STEPS.map(function (step) {
      const here = partsFor(actorId, body, step, spoiled);
      const parts = here.map(function (g) {
        if (!partFor(g, rankStep)) return g.name + ' (' + g.rank + ' Hunter)';
        return typeof g.chance === 'number' ? g.name + ' (sometimes)' : g.name;
      });
      const mine = here.filter(function (g) { return partFor(g, rankStep); });
      const taken = step === 'dress' ? done.dressed : done.steps.indexOf(step) >= 0;
      let can = !busy && !taken && (step === 'dress' || (done.dressed && mine.length > 0));
      if (!check || check.refusal || lacking) can = false;
      return {
        step: step, label: LABEL[step], parts: parts, done: taken,
        empty: step !== 'dress' && parts.length === 0, can: can,
        busy: !!busy && busy.step === step, mine: !!busy && busy.step === step && busy.actor === actorId,
        ms: busy && busy.step === step ? Math.max(0, busy.until - env.now()) : 0,
        of: busy && busy.step === step ? busy.ms : 0
      };
    });
    const name = body ? body.name : 'body';
    let line = note || '';
    if (!line && busy && busy.actor !== actorId) line = 'Someone is ' + DOING[busy.step] + ' this ' + name + '.';
    if (!line && check && check.refusal) line = check.refusal;
    if (!line && lacking) line = lacking;
    const left = rows.some(function (r) { return !r.done && !r.empty; });
    if (!line && !left) line = 'There is nothing more to take off this ' + name + '.';
    const out = { open: true, name: body ? body.name + (spoiled ? ' (spoiled)' : '') : 'Carcass', steps: rows, note: line };
    const why = carryWhy(actorId, ask, check, done);
    if (why !== null) {
      out.carry = { step: 'carry', label: ask.item ? 'Pick up' : 'Carry', can: why === '',
        what: why || (ask.item ? 'Takes it with you, to work later.' : 'Takes the ' + name + ' with you, to work later.') };
    }
    return out;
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

  /* Everybody at this body or carcass has their panel closed. */
  function closeAt(refrId) {
    Object.keys(state.asked).forEach(function (key) {
      if (state.asked[key].ref !== refrId) return;
      delete state.asked[key];
      show(Number(key), { open: false });
    });
  }

  /*
    Called by loot() for a press on a body of the hunt table within reach.
    '' means the panel went up; anything else is said.
  */
  function open(actorId, refrId, baseDesc) {
    const ask = { ref: refrId, base: baseDesc };
    return openAsk(actorId, ask, env.gate(actorId, refrId, baseDesc));
  }

  /*
    The panel goes up for a Hunter who may work it, and for anybody who may
    carry it; a Hunter with no knife who could not carry it either is told so.
  */
  function openAsk(actorId, ask, check) {
    if (!check) return 'The body is gone.';
    const carry = carryWhy(actorId, ask, check, stockState(ask)) === '';
    if (check.refusal && !carry) return check.refusal;
    if (!check.refusal && !carry) {
      const lacking = noKnife(actorId);
      if (lacking) return lacking;
    }
    state.asked[actorId] = ask;
    show(actorId, view(actorId, ''));
    return '';
  }

  /*
    A press on anything, asked first in mp.onActivate: null when it is no
    dropped carcass, '' to let the engine pick it up, 'asked' when the panel
    went up, else the sentence why not.
  */
  function pressedItem(actorId, refrId, baseDesc) {
    const base = rowOfCarcass(String(baseDesc || ''));
    if (!base) return null;
    if (picking && picking.ref === refrId && picking.actor === actorId) return '';
    const ask = { ref: refrId, base: base, item: true };
    const check = itemGate(actorId, refrId, base);
    if (!check) return null;
    if (check.refusal && !check.body) return check.refusal;
    if (check.hunter === false) {
      const why = carryWhy(actorId, ask, check, itemSteps(refrId));
      return why === '' ? '' : why || check.refusal;
    }
    return openAsk(actorId, ask, check) || 'asked';
  }

  /* The body stands back up: one carried off comes back into the world. */
  function onStand(actorId) {
    let off = null;
    try { off = mp.get(actorId, CARRIED_PROPERTY); } catch (e) { return; }
    if (!off) return;
    try {
      mp.set(actorId, CARRIED_PROPERTY, null);
      mp.set(actorId, 'isDisabled', false);
    } catch (e) {
      env.log('[carcass] could not put back the body carried off', Number(actorId).toString(16) + ':', String(e));
    }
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
    const check = gateOf(actorId, ask);
    if (!check) { delete state.asked[actorId]; show(actorId, { open: false }); return 'The body is gone.'; }
    if (check.refusal) { show(actorId, view(actorId, check.refusal)); return ''; }
    const lacking = noKnife(actorId);
    if (lacking) { show(actorId, view(actorId, lacking)); return ''; }
    if (state.busy[ask.ref]) { show(actorId, view(actorId, '')); return ''; }
    const row = view(actorId, '').steps.filter(function (r) { return r.step === step; })[0];
    if (!row || !row.can) {
      const dressed = stockState(ask).dressed;
      const why = row && row.done ? 'That is already done on this ' + check.body.name + '.' :
        row && row.empty ? 'There is nothing to ' + LABEL[step].toLowerCase() + ' on this ' + check.body.name + '.' :
        !dressed || step === 'dress' ? 'Field dress the ' + check.body.name + ' first.' :
        'What is left to ' + LABEL[step].toLowerCase() + ' on this ' + check.body.name + ' takes a higher Hunter.';
      show(actorId, view(actorId, why));
      return '';
    }
    stop(actorId);
    const ms = msOfSize(sizeOfAsk(ask), env.rankStep(actorId));
    const mark = ++token;
    state.busy[ask.ref] = { actor: actorId, step: step, base: ask.base, item: !!ask.item, until: env.now() + ms, ms: ms, token: mark };
    arm(ask.ref);
    showAll(ask.ref, actorId, '');
    return '';
  }

  /* Carry or Pick up: the whole body or carcass goes into the pack. */
  function carry(actorId) {
    const ask = state.asked[actorId];
    if (!ask) return 'Press the body again.';
    const check = gateOf(actorId, ask);
    if (!check) { delete state.asked[actorId]; show(actorId, { open: false }); return 'The body is gone.'; }
    const why = carryWhy(actorId, ask, check, stockState(ask));
    if (why !== '') { show(actorId, view(actorId, why || check.refusal || 'That cannot be carried.')); return ''; }
    stop(actorId);
    const done = ask.item ? pickUp(actorId, ask, check) : carryBody(actorId, ask, check);
    if (!done.ok) { show(actorId, view(actorId, done.line)); return ''; }
    closeAt(ask.ref);
    env.say(actorId, done.line);
    return '';
  }

  /*
    The body into the pack as Hunterborn's carcass item, and out of the
    world until it stands back up. Every step of this life is taken with it
    on the shared stock, so nobody works a body that is not there.
  */
  function carryBody(actorId, ask, check) {
    const stock = env.stock();
    if (!stock || !stock.carry) return { ok: false, line: 'This carcass is unavailable for now.' };
    const hb = check.body.hb;
    const named = hb.carcassName || check.body.name + ' Carcass';
    const result = stock.carry(ask.ref, function () {
      mp.set(ask.ref, CARRIED_PROPERTY, { version: 1 });
      mp.set(ask.ref, 'isDisabled', true);
      let given = false;
      try { given = env.give(actorId, [{ item: hb.carcass, count: 1 }]) !== false; } finally {
        if (!given) {
          mp.set(ask.ref, 'isDisabled', false);
          mp.set(ask.ref, CARRIED_PROPERTY, null);
        }
      }
      return given;
    });
    if (!result.ok) return { ok: false, line: 'Someone has already started on this ' + check.body.name + '.' };
    return { ok: true, line: 'You pick up the ' + named + '.' };
  }

  /*
    A dropped carcass is picked up by the engine, as any item is: this
    presses it again for the Hunter, and pressedItem lets that one press
    through. The engine keeps the name it lies with, its days or "(spoiled)".
  */
  function pickUp(actorId, ask, check) {
    picking = { ref: ask.ref, actor: actorId };
    try {
      env.activate(ask.ref, actorId);
    } catch (e) {
      env.log('[carcass] the pick up of', Number(ask.ref).toString(16), 'did not go:', String(e));
    } finally {
      picking = null;
    }
    if (itemHere(ask.ref, ask.base)) return { ok: false, line: 'The carcass did not come up. Tell staff with /helpme.' };
    return { ok: true, line: 'You pick up the ' + check.body.name + '.' };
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
    const at = { ref: refrId, base: busy.base, item: busy.item };
    const row = env.hunts[busy.base] || {};
    const name = busy.item ? (row.hb && row.hb.carcassName) || 'carcass' : row.name || 'body';
    const check = gateOf(actorId, at);
    const lacking = check && !check.refusal ? noKnife(actorId) : null;
    if (!ask || ask.ref !== refrId || !check || check.refusal || lacking) {
      const why = !check ? (busy.item ? 'The ' + name + ' was taken before you finished.' : 'The ' + name + ' stood back up before you finished.') :
        check.refusal || lacking || 'You stopped ' + DOING[busy.step] + ' the ' + name + '.';
      env.say(actorId, why);
      showAll(refrId, actorId, why);
      return;
    }
    const stock = stockOf(at);
    const said = busy.step === 'dress' ? dress(actorId, refrId, check, stock) : take(actorId, refrId, busy.step, check, stock);
    env.say(actorId, said);
    if (busy.item && !anyLeft(actorId, at, check, stockState(at))) {
      // Nothing more comes off it: the carcass is gone, as a picked up item is.
      closeAt(refrId);
      env.remove(refrId);
      return;
    }
    showAll(refrId, actorId, said);
  }

  function dress(actorId, refrId, check, stock) {
    if (!stock) return 'This carcass is unavailable for now.';
    const result = stock.dress(refrId, function () { return true; });
    if (!result.ok) return 'Someone has already field dressed this ' + check.body.name + '.';
    env.activity(actorId);
    const rank = env.credit(actorId);
    const worn = env.wearTool ? env.wearTool(actorId) : null;
    return 'You field dress the ' + check.body.name + '.' + (rank ? ' ' + rank : '') + (worn ? ' ' + worn : '');
  }

  function take(actorId, refrId, step, check, stock) {
    if (!stock) return 'This carcass is unavailable for now.';
    const goods = [], took = [];
    let unloadable = false, missed = false;
    const rankStep = env.rankStep(actorId);
    partsFor(actorId, check.body, step, check.spoiled).forEach(function (g) {
      // a part above this Hunter's rank (#9760) stays on the body
      if (!partFor(g, rankStep)) return;
      // a part not every body has (hunts.json chance, #4649): the antlers
      // off half the elk, the boar's meat now and then
      if (typeof g.chance === 'number' && env.randInt(1, 100) > g.chance) { missed = true; return; }
      const n = g.count || env.randInt(check.pair[0], check.pair[1]);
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
    /carcass carry                        Carry, or Pick up on a dropped carcass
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
    const line = what === 'carry' ? carry(actorId) : start(actorId, what);
    if (line) toProfile(profileId, line);
    return true;
  }

  // A reload keeps state on globalThis: a step under way is finished on time.
  Object.keys(state.busy).forEach(function (ref) { arm(Number(ref)); });

  return { open: open, command: command, view: view, pressedItem: pressedItem, onStand: onStand, carcassOf: carcassOf,
    rowOfCarcass: rowOfCarcass, CARRY: CARRY, stepOf: stepOf, sizeOf: sizeOf, stepMs: stepMs,
    partsFor: partsFor, gradeOf: gradeOf, knifeTier: knifeTier, HUNTING_KNIVES: HUNTING_KNIVES,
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
    // A dropped carcass: who may work its row, its reach, pressing it for
    // the Pick up button and taking it away once it is worked to the bone.
    workGate: huntWorkGate,
    reach: function (actorId, refrId) { return withinResourceReach(actorId, refrId); },
    activate: function (refrId, actorId) {
      mp.callPapyrusFunction('method', 'ObjectReference', 'Activate',
        { type: 'form', desc: mp.getDescFromId(refrId) }, [{ type: 'form', desc: mp.getDescFromId(actorId) }, false]);
    },
    remove: function (refrId) {
      try {
        mp.callPapyrusFunction('method', 'ObjectReference', 'Delete', { type: 'form', desc: mp.getDescFromId(refrId) }, []);
      } catch (e) { log('[carcass] could not take away the worked carcass', Number(refrId).toString(16) + ':', String(e)); }
    },
    // The Hunter's tool (TOOLS.hunter): its knives worst to best, its gate and its wear.
    knives: TOOLS.hunter.accept,
    toolGate: function (actorId) { return toolGate(actorId, 'hunter'); },
    wearTool: function (actorId) { return wearTool(actorId, 'hunter'); },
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
