// ---------------------------------------------------------------------------
// FISHING FROM THE PACKAGE: A SPOT, A CAST, A CATCH GAME.
//
// Patrick on the page, 21 Dec 2026, 7:46 PM: swap our fishing for the bought
// Server Mechanics package's, "keep the traps tho". Its licence covers this
// repository (14 Dec 2026). So E on a set of fishing supplies casts a line,
// a bite comes, and the catch is a short game: hold to raise the zone and
// keep the fish in it. The ordinary waters of FISH_BY_BASE give a trap's
// catch and nothing to a pole; the pearl bed and the longfin water keep
// theirs, because a quest counts what comes out of them (fish(), in
// scripted-activators.ts).
//
// WHAT EACH PART OF THE PACKAGE BECAME HERE:
//   shared/fishing.ts        the catch game's arithmetic, step for step (step
//        and replay). The page plays it and sends what was held at each step;
//        the server plays the same steps again and decides. Nothing the page
//        says about the result is read.
//   shared/fishingSettings   FISHING_TUNING, in one place, for the staff page.
//   fishingSystem.ts         createFishing: the phases (preparing, waiting,
//        playing, result), one person at a spot, five catches a spot an hour.
//   fishingSpots.ts          createFishingSpots: the spots staff place, kept
//        whole in private/fishing-spots.json.
//   gatheringProgression     the eight fishing skills, which are unlocks in
//        progression.ts (fisher_1 to fisher_8), and the fishing level below.
//   fishingAnimation.ts      in game/plugins/thornswood-front.js.
//   FishingMinigame.tsx      game/ui/thornswood-fishing.js, plain HTML.
//
// WHAT IS OURS AND STAYS: the three poles and their fifty uses, rest for a
// piece of work, the Fisher's count towards a rank, the season, the hold's
// economy and the character's records. A spot's hour holds the season's share
// of its five catches, so a catch won is always a fish in the hand.
//
// The spots, the fish and the rod in the hand are records of the free
// Creation Club plugin ccBGSSSE001-Fish.esm (Patrick, 14 and 15 Dec 2026,
// docs/DECIDED.md). With it out of the load order there is no spot to press
// and the skills are not for sale; nothing of it is in this repository.
//
// The page and the plugin send /fishing lines; nobody types them (Patrick,
// 4 Oct: buttons, not commands). /fishingspot is staff's.
// ---------------------------------------------------------------------------
// FISHING BEGIN
const FISHING_PLUGIN = 'ccBGSSSE001-Fish.esm';

const FISHING_TUNING = {
  catches: 5,              // what a spot holds
  renewMs: 3600000,        // from its first catch until it has all of them again
  rareChance: 10,          // percent; with Secrets of the Deep, rarePerkChance
  rarePerkChance: 25,
  poleRare: { 0: 0, 2: 5, 3: 10 },   // more percent for a Fine and a Master pole
  chestChance: 8,          // percent; with Shimmering Pouch, chestPerkChance
  chestPerkChance: 15,
  doubleChance: 25,        // Bountiful Catch
  goldChance: 20,          // Shimmering Pouch
  goldMin: 3,
  goldMax: 8,
  perfectGold: 5,          // Secrets of the Deep, a catch that never left the zone
  xp: 15,
  rareXp: 30,
  xpSkill: 1.25,           // Sea Experience
  // The package brings no level curve of its own. Fishing xp each level starts at.
  levels: [0, 150, 450, 900, 1500],
  castMs: 3000,
  biteMinMs: 3000,
  biteMaxMs: 8000,
  playMs: 60000
};
// The staff Fishing page (server-menu.ts) sets these for the next cast.
globalThis.__thornswoodFishingTuning = FISHING_TUNING;

/*
  The fourteen catches. id and edid are the plugin's, and both are checked
  against the record before a fish is handed over. lb is the least and the
  most one weighs, for the biggest catch on the Records page.
*/
const FISHING_CATCHES = [
  { id: 0x898, edid: 'ccBGSSSE001_FoodCarp', kind: 'ALCH', name: 'Carp', rare: false, lb: [2, 25] },
  { id: 0x8a2, edid: 'ccBGSSSE001_FoodAtlanticCod', kind: 'ALCH', name: 'Cod', rare: false, lb: [3, 40] },
  { id: 0x8a4, edid: 'ccBGSSSE001_FoodArcticChar', kind: 'ALCH', name: 'Arctic Char', rare: false, lb: [1, 12] },
  { id: 0x8eb, edid: 'ccBGSSSE001_AngelfishIng', kind: 'INGR', name: 'Angelfish', rare: false, lb: [0.2, 2] },
  { id: 0x8ec, edid: 'ccBGSSSE001_PearlfishIng', kind: 'INGR', name: 'Pearlfish', rare: false, lb: [0.1, 1] },
  { id: 0x8ee, edid: 'ccBGSSSE001_GlassfishIng', kind: 'INGR', name: 'Glassfish', rare: true, lb: [0.1, 1] },
  { id: 0x8f3, edid: 'ccBGSSSE001_PinnateSpadefishIng', kind: 'INGR', name: 'Spadefish', rare: true, lb: [1, 10] },
  { id: 0x896, edid: 'ccBGSSSE001_FoodDragonfish', kind: 'ALCH', name: 'Direfish', rare: true, lb: [4, 30] },
  { id: 0x890, edid: 'ccBGSSSE001_FoodAngler', kind: 'ALCH', name: 'Angler', rare: true, lb: [5, 50] },
  { id: 0x8ef, edid: 'ccBGSSSE001_GoldfishIng', kind: 'INGR', name: 'Goldfish', rare: false, lb: [0.1, 2] },
  { id: 0x89c, edid: 'ccBGSSSE001_FoodBucketFish', kind: 'ALCH', name: 'Brook Bass', rare: false, lb: [1, 9] },
  { id: 0x897, edid: 'ccBGSSSE001_FoodCuckooCatfish', kind: 'ALCH', name: 'Catfish', rare: false, lb: [2, 45] },
  { id: 0x89b, edid: 'ccBGSSSE001_FoodSalmon', kind: 'ALCH', name: 'Salmon', rare: false, lb: [4, 35] },
  { id: 0x89e, edid: 'ccBGSSSE001_FoodTripodFish', kind: 'ALCH', name: 'Tripod Spiderfish', rare: true, lb: [0.5, 4] }
];

/*
  What a treasure chest on the line holds: one row of these, each as likely.
  Its gold, Shimmering Pouch's and Secrets of the Deep's are new gold
  (docs/systems/gold.md); tests/test-one-mint.js holds the amounts.
*/
const FISHING_CHEST = [
  { item: 'f:Skyrim.esm', name: 'gold', min: 5, max: 15 },
  { item: '5ace4:Skyrim.esm', name: 'Iron Ingot', min: 1, max: 1 },
  { item: '6f993:Skyrim.esm', name: 'Firewood', min: 1, max: 1 }
];

/* The rod drawn in the hand for each of our poles: the plugin's own rods, by what the pole covers. */
const FISHING_ROD_FX = { 0: '84b', 2: 'b81', 3: 'b82' };

// ------------------------------------------------------------ the catch game --
const FISHING_STEP_MS = 50;
const FISHING_MAX_STEPS = 900;

function fishingFrame() {
  return { tick: 0, bar: 0.5, velocity: 0, fish: 0.5, progress: 0.2, perfect: true, caught: false,
    escaped: false, treasureProgress: 0, treasureCaught: false };
}

/*
  One step of the package's game. The page holds the same arithmetic (step,
  in game/ui/thornswood-fishing.js); game/tests/test-package-fishing.js runs
  both on the same holds and wants the same frames, because a difference is a
  catch the person saw and the server refused.
*/
function fishingStep(frame, held, game) {
  const clamp = function (n, lo, hi) { return Math.max(lo, Math.min(hi, n)); };
  const tick = frame.tick + 1, elapsed = tick * FISHING_STEP_MS;
  const swim = elapsed / 1000 * 1.2, phase = (game.seed % 1000) / 159;
  const drift = Math.sin(swim * game.speed + phase) * 0.28 + Math.sin(swim * 2.37 + phase) * (game.rare ? 0.14 : 0.08);
  const fish = clamp(0.5 + drift * Math.min(1, elapsed / 500), 0.06, 0.94);
  let velocity = frame.velocity + ((held ? -0.035 : 0.04) - frame.velocity) * (held ? 0.35 : 0.5);
  const half = game.barSize / 2, moved = frame.bar + velocity;
  const bar = clamp(moved, half, 1 - half);
  if (bar !== moved) velocity = 0;
  const inside = Math.abs(fish - bar) <= half;
  const progress = clamp(frame.progress + (inside ? 0.008 : elapsed <= 2000 ? 0 : -0.006), 0, 1);
  let treasureProgress = frame.treasureProgress, treasureCaught = frame.treasureCaught;
  if (game.treasure && !treasureCaught && tick >= game.treasure.appearTick) {
    const on = Math.abs(game.treasure.position - bar) <= half;
    treasureProgress = clamp(treasureProgress + (on ? 1 / 24 : -1 / 80), 0, 1);
    treasureCaught = treasureProgress >= 1;
  }
  const caught = progress >= 1;
  return { tick: tick, bar: bar, velocity: velocity, fish: fish, progress: progress, perfect: frame.perfect && inside,
    caught: caught, escaped: !caught && (progress <= 0 || tick >= FISHING_MAX_STEPS),
    treasureProgress: treasureProgress, treasureCaught: treasureCaught };
}

/* '<steps>-<hex>', four steps a digit, the first step the highest bit; as '0' and '1', or null. */
function fishingInputs(packed) {
  const m = /^(\d{1,3})-([0-9a-f]{1,225})$/.exec(String(packed || ''));
  if (!m) return null;
  const n = Number(m[1]);
  if (n < 1 || n > FISHING_MAX_STEPS || m[2].length !== Math.ceil(n / 4)) return null;
  let out = '';
  for (let i = 0; i < m[2].length; i++) out += parseInt(m[2][i], 16).toString(2).padStart(4, '0');
  return out.slice(0, n);
}

/* The last frame of a game played with these holds, or null for holds that do not end it. */
function fishingReplay(inputs, game) {
  if (typeof inputs !== 'string' || !inputs || inputs.length > FISHING_MAX_STEPS || /[^01]/.test(inputs)) return null;
  let frame = fishingFrame();
  for (let i = 0; i < inputs.length; i++) {
    if (frame.caught || frame.escaped) return null;
    frame = fishingStep(frame, inputs[i] === '1', game);
  }
  return frame.caught || frame.escaped ? frame : null;
}

function fishingLevel(xp) {
  let level = 0;
  FISHING_TUNING.levels.forEach(function (from, i) { if (Number(xp) >= from) level = i; });
  return level;
}

// --------------------------------------------------------- the spots staff place --
/*
  A spot is the plugin's own fishing supplies, stood where the staff member
  stands and facing as they face, the way a hold's board is stood
  (property.ts): the angle first, then the move, because the move is what
  streams it. The world keeps the reference over a restart; the file says
  which references are spots, so a set of supplies that got into the world any
  other way is not one.
*/
function createFishingSpots(env) {
  const FILE = 'fishing-spots.json';
  const BASE = '806:' + FISHING_PLUGIN;
  const state = { spots: [], error: '' };

  function nameKey(name) { return String(name).normalize('NFC').toLowerCase(); }
  function validName(name) {
    return typeof name === 'string' && name.length >= 1 && name.length <= 60 && name === name.trim() && !/[\p{Cc}\p{Cf}]/u.test(name);
  }
  function validSpot(s) {
    return !!s && validName(s.name) && Number.isSafeInteger(s.ref) && s.ref > 0 && typeof s.cell === 'string' && !!s.cell &&
      Array.isArray(s.pos) && s.pos.length === 3 && s.pos.every(Number.isFinite) && Number.isFinite(s.turn);
  }

  function load() {
    const raw = env.read(FILE);
    if (raw === null) return;
    try {
      const doc = JSON.parse(raw);
      if (!doc || doc.version !== 1 || !Array.isArray(doc.spots) || !doc.spots.every(validSpot) ||
          new Set(doc.spots.map(function (s) { return nameKey(s.name); })).size !== doc.spots.length) throw new Error('not version 1');
      state.spots = doc.spots;
    } catch (e) {
      state.error = 'The fishing spot file does not read, so it is kept as it is and no spot can be changed until it is fixed.';
      env.log('[fishing]', FILE, 'is refused:', String(e && e.message || e));
    }
  }

  function save(spots) {
    env.write(FILE, JSON.stringify({ version: 1, spots: spots }));
    state.spots = spots;
  }

  function named(name) {
    return state.spots.filter(function (s) { return nameKey(s.name) === nameKey(name); })[0] || null;
  }

  function add(actorId, name) {
    if (!validName(name)) return 'Name the spot, in 60 letters or fewer.';
    if (named(name)) return 'There is already a fishing spot called ' + name + '.';
    if (!env.idOf(BASE)) return 'The fishing plugin is not in the load order, so there are no supplies to place.';
    const at = env.standing(actorId);
    if (!at) return 'You are not standing anywhere a spot can go.';
    let ref = 0;
    try {
      ref = env.place(BASE);
      env.stand(ref, actorId, at);
    } catch (e) {
      if (ref) env.remove(ref);
      env.log('[fishing] a spot could not be stood:', String(e));
      return 'The supplies could not be placed here.';
    }
    try { save(state.spots.concat([{ name: name, ref: ref, cell: at.cell, pos: at.pos, turn: at.turn }])); }
    catch (e) {
      env.remove(ref);
      env.log('[fishing] a spot could not be saved:', String(e));
      return 'The spot could not be saved, so it was taken away again.';
    }
    return name + ' is a fishing spot now.';
  }

  function remove(name) {
    const spot = named(name);
    if (!spot) return 'No fishing spot is called ' + name + '.';
    save(state.spots.filter(function (s) { return s !== spot; }));
    if (env.stands(spot.ref, BASE)) env.remove(spot.ref);
    return spot.name + ' is gone.';
  }

  function command(parts, actorId) {
    if (state.error) return [state.error];
    const verb = String(parts[1] || '').toLowerCase(), name = parts.slice(2).join(' ').trim();
    if (verb === 'list') {
      return state.spots.length ? state.spots.map(function (s) {
        return s.name + (env.stands(s.ref, BASE) ? '' : ' (its supplies are missing)');
      }) : ['No fishing spots are placed.'];
    }
    if (verb === 'add') return [add(actorId, name)];
    if (verb === 'remove') return [remove(name)];
    return ['/fishingspot add <name>, /fishingspot remove <name>, /fishingspot list'];
  }

  load();
  return { command: command, state: state, FILE: FILE,
    managed: function (ref) { return state.spots.some(function (s) { return s.ref === ref; }); } };
}

// ------------------------------------------------------------ casting and catching --
function createFishing(env) {
  const VIEW_PROPERTY = 'thornswoodFishingView';
  const NODE_PROPERTY = 'thornswoodFishingNode';
  const MADE = 0xff000000;   // a reference the server made, not a plugin's
  const T = FISHING_TUNING;
  const mp = env.mp;
  const casts = {};          // actor -> the cast under way
  const last = {};           // actor -> the spot Cast again goes to
  let serial = 0, shownAt = 0;

  function pick(list) { return list[Math.min(list.length - 1, Math.floor(env.random() * list.length))]; }
  function between(lo, hi) { return lo + Math.min(hi - lo, Math.floor(env.random() * (hi - lo + 1))); }
  function chance(percent) { return env.random() < percent / 100; }
  function isSpot(base) { return env.spotBases.indexOf(String(base).toLowerCase()) >= 0; }

  function record(id) {
    const res = mp.lookupEspmRecordById(id);
    return res && res.record || null;
  }
  /* The catches this load order really has: the record is there, of its kind and under its own name. */
  let checked = null;
  function catches() {
    if (checked) return checked;
    checked = FISHING_CATCHES.filter(function (c) {
      const id = env.idOf(c.id.toString(16) + ':' + FISHING_PLUGIN);
      const rec = id ? record(id) : null;
      return !!rec && rec.type === c.kind && rec.editorId === c.edid;
    });
    return checked;
  }
  function ready() {
    const list = catches();
    return list.some(function (c) { return c.rare; }) && list.some(function (c) { return !c.rare; });
  }

  try { mp.makeProperty(NODE_PROPERTY, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { /* made by an earlier load: a property is made once a server run */ }
  try {
    mp.makeProperty(VIEW_PROPERTY, {
      // One session's: never saved, and forgotten at logoff, so nobody comes back to an old cast.
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      /*
        The body holds still while the line is out: the controls held are
        named for "fishing" in thornswoodControlsHeld, as the cuffs and the
        hurt block name theirs, and one another reason still holds stays off.
        Then the plugin stands the rod and the page draws the game, each once
        a view.
      */
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value, st = ctx.state, sp = ctx.sp;',
        '    if (!st) { return; }',
        '    var hold = !!(v && v.open && v.stage !== "result");',
        '    if (!!st.thornswoodFishingHeld !== hold) {',
        '      var pc = sp.Game.getPlayer();',
        '      if (pc && (hold || !pc.isDead())) {',
        '        st.thornswoodFishingHeld = hold;',
        '        var held = sp.storage.thornswoodControlsHeld;',
        '        if (!held || typeof held !== "object") { held = {}; }',
        '        var f = ["movement", "fighting", "camera", "looking", "sneaking", "", "activate", ""].map(function (c) {',
        '          if (!c) { return false; }',
        '          var why = String(held[c] || "").split(",").filter(function (r) { return !!r && r !== "fishing"; });',
        '          if (hold) { why.push("fishing"); }',
        '          if (why.length) { held[c] = why.join(","); } else { delete held[c]; }',
        '          return hold || !why.length;',
        '        });',
        '        sp.storage.thornswoodControlsHeld = held;',
        '        sp.Game[hold ? "disablePlayerControls" : "enablePlayerControls"](f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], 0);',
        '      }',
        '    }',
        '    if (!v || typeof v !== "object") {',
        '      if (!st.thornswoodFishingOpen) { return; }',
        '      v = { open: false };',
        '    } else if (st.thornswoodFishingAt === v.at) { return; }',
        '    st.thornswoodFishingAt = v.at;',
        '    st.thornswoodFishingOpen = !!v.open;',
        '    var T = globalThis.Thornswood;',
        '    if (T && T.fishingView) { T.fishingView(v); }',
        '    var src = "(function(){try{" +',
        '      "var d=" + JSON.stringify(v) + ";" +',
        '      "if(window.thornswoodFishing&&window.thornswoodFishing.setData){window.thornswoodFishing.setData(d);}" +',
        '      "}catch(e){/* no panel on the page yet: the next send draws it */}})();";',
        '    try { sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load: a property is made once a server run */ }

  /* To whoever is there: a session's view ends with the session. */
  function show(actorId, view) {
    if (!env.online(actorId)) return;
    shownAt = Math.max(env.now(), shownAt + 1);
    try { mp.set(actorId, VIEW_PROPERTY, Object.assign({ at: shownAt }, view)); }
    catch (e) { env.log('[fishing] could not send the view to', Number(actorId).toString(16) + ':', String(e)); }
  }

  function node(ref) {
    const n = mp.get(ref, NODE_PROPERTY);
    if (!n || !Number.isSafeInteger(n.left) || n.left < 0 || !Number.isFinite(n.until) || (n.until && n.until <= env.now())) {
      return { left: Math.max(1, env.season(T.catches)), until: 0 };
    }
    return { left: n.left, until: n.until };
  }

  function drop(actorId) {
    const cast = casts[actorId];
    if (cast && cast.timer) env.clearTimeout(cast.timer);
    delete casts[actorId];
    return cast;
  }
  function close(actorId) { drop(actorId); show(actorId, { open: false }); }

  /* Still able to work this spot: here, alive, on their feet and in reach. */
  function able(actorId, ref) { return env.free(actorId) && env.near(actorId, ref); }

  /* '' when the line may go in, otherwise what to say. */
  function refusal(actorId, ref) {
    // Only Fishers fish (Patrick, 21 Dec 2026), and a Fisher holds the first skill for nothing.
    const other = env.fisher(actorId);
    if (other) return other;
    if (!env.near(actorId, ref)) return 'Come closer to the fishing supplies.';
    if (!env.free(actorId)) return 'You cannot fish now.';
    if (ref >= MADE && !env.managed(ref)) return 'These supplies are not a fishing spot.';
    if (!ready()) return 'There are no fish in this load order. Tell staff with /helpme.';
    if (Object.keys(casts).some(function (k) { return Number(k) !== actorId && casts[k].ref === ref; })) return 'Someone is already fishing here.';
    const spot = node(ref);
    if (!spot.left) return 'This spot is fished out. ' + env.waitWord((spot.until - env.now()) / 1000) + ' to go.';
    return env.pole(actorId) || '';
  }

  /*
    A time running out on a cast: the line that never went in, the bite, the
    game nobody finished. Each phase arms the next, so nothing here runs while
    nobody fishes.
  */
  function arm(actorId, ms, then) {
    const cast = casts[actorId];
    if (cast.timer) env.clearTimeout(cast.timer);
    cast.timer = env.setTimeout(function () {
      if (casts[actorId] !== cast) return;
      cast.timer = null;
      then(cast);
    }, ms);
  }

  function start(actorId, ref) {
    const why = refusal(actorId, ref);
    if (why) { close(actorId); return why; }
    drop(actorId);
    const covers = env.covers(actorId);
    const rare = chance((env.skill(actorId, 'fisher_8') ? T.rarePerkChance : T.rareChance) + (T.poleRare[covers] || 0));
    const fish = pick(catches().filter(function (c) { return c.rare === rare; }));
    const token = (++serial).toString(16) + between(0x100000, 0xffffff).toString(16);
    const game = {
      seed: between(1, 0x7ffffffe), rare: rare,
      barSize: env.skill(actorId, 'fisher_6') ? 0.34 : env.skill(actorId, 'fisher_3') ? 0.26 : 0.20,
      speed: (rare ? 1.5 : 1) * (env.skill(actorId, 'fisher_6') ? 0.8 : 1),
      treasure: chance(env.skill(actorId, 'fisher_7') ? T.chestPerkChance : T.chestChance)
        ? { position: between(15, 85) / 100, appearTick: between(50, 100) } : null
    };
    last[actorId] = ref;
    // Standing the rod and loading its model are part of the wait for a bite.
    const since = env.now();
    const biteAt = since + T.castMs + between(T.biteMinMs, T.biteMaxMs);
    casts[actorId] = { ref: ref, token: token, game: game, fish: fish, phase: 'preparing', since: since, biteAt: biteAt, timer: null };
    arm(actorId, T.castMs + T.biteMaxMs, function () { close(actorId); });
    show(actorId, { open: true, stage: 'waiting', token: token, rod: FISHING_ROD_FX[covers] || FISHING_ROD_FX[0], placed: ref >= MADE });
    return '';
  }

  /* The rod is in the hand and the line is in the water. */
  function castOut(actorId, cast) {
    if (cast.phase !== 'preparing') return;
    cast.phase = 'waiting';
    arm(actorId, Math.max(0, cast.biteAt - env.now()), function () {
      if (!able(actorId, cast.ref)) { close(actorId); return; }
      cast.phase = 'playing';
      cast.since = env.now();
      arm(actorId, T.playMs, function () { close(actorId); });
      show(actorId, { open: true, stage: 'playing', token: cast.token, game: cast.game });
    });
  }

  function finish(actorId, cast, packed) {
    if (cast.phase !== 'playing') return;
    drop(actorId);   // every answer spends the cast, a refused one too
    const inputs = fishingInputs(packed);
    const end = inputs ? fishingReplay(inputs, cast.game) : null;
    const early = inputs && inputs.length * FISHING_STEP_MS > env.now() - cast.since + 100;
    if (!end || early || !able(actorId, cast.ref)) {
      env.log('[fishing] a catch by', Number(actorId).toString(16), 'was refused:', !end ? 'its holds do not play out' : early ? 'it came too soon' : 'they left the spot');
      result(actorId, cast, false, 'The fish escaped.');
      return;
    }
    if (!end.caught) { result(actorId, cast, false, 'The fish escaped.'); return; }
    const gone = env.pole(actorId);
    if (gone) { result(actorId, cast, false, gone); return; }

    const many = env.skill(actorId, 'fisher_5') && chance(T.doubleChance) ? 2 : 1;
    const item = cast.fish.id.toString(16) + ':' + FISHING_PLUGIN;
    const goods = [{ item: item, count: many }];
    const said = [cast.fish.name + (many > 1 ? ' ×' + many : '')];
    const weight = weigh(cast.fish);
    said.push(weight + ' lb');
    let gold = 0;
    if (env.skill(actorId, 'fisher_7') && chance(T.goldChance)) gold += between(T.goldMin, T.goldMax);
    if (env.skill(actorId, 'fisher_8') && end.perfect) gold += T.perfectGold;
    let chest = null;
    if (end.treasureCaught) {
      const row = pick(FISHING_CHEST);
      chest = { row: row, count: between(row.min, row.max) };
    }
    const chestGold = chest && chest.row === FISHING_CHEST[0] ? chest.count : 0;
    if (chest && !chestGold) goods.push({ item: chest.row.item, count: chest.count });
    if (gold + chestGold) goods.push({ item: FISHING_CHEST[0].item, count: gold + chestGold });

    // The spot's count first, and back if the pack takes nothing.
    const before = node(cast.ref), left = before.left - 1;
    if (left < 0) { result(actorId, cast, false, 'This spot is fished out.'); return; }
    mp.set(cast.ref, NODE_PROPERTY, { left: left, until: before.until || env.now() + T.renewMs });
    let given = false;
    try { given = env.give(actorId, goods); }
    catch (e) { env.log('[fishing] a catch could not be handed to', Number(actorId).toString(16) + ':', String(e)); }
    if (!given) {
      mp.set(cast.ref, NODE_PROPERTY, before);
      result(actorId, cast, false, 'The catch would not go in your pack. Tell staff with /helpme.');
      return;
    }

    env.gathered(actorId, item, many);
    env.recorded(actorId, many, cast.fish.name, weight);
    const xp = env.learn(actorId, Math.round((cast.game.rare ? T.rareXp : T.xp) * (env.skill(actorId, 'fisher_4') ? T.xpSkill : 1)));
    said.push('+' + xp + ' XP');
    if (gold) said.push(gold + ' gold');
    if (chest) said.push('Chest: ' + (chestGold ? chestGold + ' gold' : chest.row.name));
    result(actorId, cast, true, said.join(' · '));
    const rank = env.credit(actorId), worn = env.wear(actorId);
    [rank, worn].forEach(function (line) { if (line) env.say(actorId, line); });
  }

  /* Most fish are small ones: the square of the roll, over the fish's own range. */
  function weigh(fish) {
    const roll = env.random(), lb = fish.lb[0] + (fish.lb[1] - fish.lb[0]) * roll * roll;
    return lb >= 10 ? Math.round(lb) : Math.max(0.1, Math.round(lb * 10) / 10);
  }

  function result(actorId, cast, caught, text) {
    show(actorId, { open: true, stage: 'result', token: cast.token, caught: caught, text: text });
  }

  /* E on fishing supplies. True when the press was one, so the engine does nothing with it. */
  function pressed(actorId, ref, base) {
    if (!isSpot(base)) return false;
    if (casts[actorId]) return true;
    const why = start(actorId, ref);
    if (why) env.say(actorId, why);
    return true;
  }

  /*
    /fishing cast <token>            the plugin: the rod has cast
    /fishing finish <token> <holds>  the page: how the game was played
    /fishing again                   Cast again
    /fishing cancel                  Close, Escape, or a rod that would not stand
  */
  function command(parts, actorId) {
    const what = String((parts && parts[1]) || '').toLowerCase();
    const cast = casts[actorId] || null, mine = !!cast && cast.token === String(parts[2] || '');
    if (what === 'cancel') { close(actorId); return ''; }
    if (what === 'again') {
      if (cast) return '';
      return last[actorId] ? start(actorId, last[actorId]) : 'Press E on the fishing supplies.';
    }
    if (!mine) return '';
    if (what === 'cast') castOut(actorId, cast);
    else if (what === 'finish') finish(actorId, cast, parts[3]);
    return '';
  }

  return { pressed: pressed, command: command, ready: ready, node: node, casts: casts, level: fishingLevel,
    step: fishingStep, frame: fishingFrame, replay: fishingReplay, inputs: fishingInputs, isSpot: isSpot,
    TUNING: T, CATCHES: FISHING_CATCHES, VIEW_PROPERTY: VIEW_PROPERTY, NODE_PROPERTY: NODE_PROPERTY,
    /* A gamemode loaded again drops the casts under way; whoever had one sees it close. */
    shutdown: function () { Object.keys(casts).forEach(function (k) { close(Number(k)); }); } };
}
// FISHING END

try {
  if (globalThis.__thornswoodFishing) { globalThis.__thornswoodFishing.shutdown(); }
  const fishingFile = function (name) {
    let priv = 'private';
    const set = mp.getServerSettings();
    if (set && typeof set.privDir === 'string' && set.privDir) { priv = set.privDir; }
    return priv.replace(/[\\/]+$/, '') + '/' + name;
  };
  const fishingCall = function (fn, id, args) {
    return mp.callPapyrusFunction('method', 'ObjectReference', fn, { type: 'form', desc: mp.getDescFromId(id) }, args);
  };
  const fishingSpots = createFishingSpots({
    idOf: idOf, log: log,
    read: function (name) {
      try { return require('fs').readFileSync(fishingFile(name), 'utf8'); }
      catch (e) { if (e && e.code === 'ENOENT') { return null; } throw e; }
    },
    write: function (name, text) { mp.writeFileWhole(fishingFile(name), text); },
    standing: function (actorId) {
      const at = mp.get(actorId, 'locationalData');
      if (!at || typeof at.cellOrWorldDesc !== 'string' || !Array.isArray(at.pos) || !Array.isArray(at.rot)) { return null; }
      return { cell: at.cellOrWorldDesc, pos: at.pos.slice(), turn: Number(at.rot[2]) || 0 };
    },
    place: function (desc) { return mp.place(idOf(desc)); },
    stand: function (ref, anchor, at) {
      fishingCall('SetAngle', ref, [0, 0, at.turn]);
      const from = mp.get(anchor, 'pos');
      fishingCall('MoveTo', ref, [{ type: 'form', desc: mp.getDescFromId(anchor) },
        at.pos[0] - from[0], at.pos[1] - from[1], at.pos[2] - from[2], false]);
    },
    stands: function (ref, desc) {
      try { return String(mp.get(ref, 'baseDesc') || '').toLowerCase() === desc.toLowerCase(); } catch (e) { return false; }
    },
    remove: function (ref) { fishingCall('Delete', ref, []); }
  });
  globalThis.__thornswoodFishingSpots = fishingSpots;
  globalThis.__thornswoodFishing = createFishing({
    mp: mp, idOf: idOf, log: log, now: function () { return Date.now(); }, random: Math.random,
    setTimeout: function (fn, ms) { return setTimeout(guard('fishing', fn), ms); }, clearTimeout: function (t) { clearTimeout(t); },
    spotBases: FISHING_SPOT_BASES.map(function (d) { return d.toLowerCase(); }),
    managed: function (ref) {
      const property = globalThis.__thornswoodProperty;
      return fishingSpots.managed(ref) || !!(property && property.roomFishingSpot && property.roomFishingSpot(ref));
    },
    online: function (actorId) { try { return mp.getUserByActor(actorId) >= 0; } catch (e) { return false; } },
    near: withinResourceReach, waitWord: waitWord,
    // Here, alive and not held down (the hurt block's pose). An actor nobody plays any more is not free.
    free: function (actorId) {
      try {
        if (!(mp.getUserByActor(actorId) >= 0) || mp.get(actorId, 'isDead') === true) { return false; }
      } catch (e) { return false; }
      const hurt = globalThis.__thornswoodHurt;
      return !(hurt && hurt.read && (hurt.read(actorId) || {}).down);
    },
    skill: function (actorId, id) {
      const P = globalThis.__thornswoodProgression, C = globalThis.__thornswoodCharacter;
      return !!(P && C && P.holdsUnlock(C.stateOf(actorId), id));
    },
    fisher: function (actorId) { return classGate(actorId, 'fish'); },
    pole: function (actorId) { return toolGate(actorId, 'fisher'); },
    // The pole this cast will wear, by the waters it covers: the more worn one first, as wearTool takes it.
    covers: function (actorId) {
      const entries = (mp.get(actorId, 'inventory') || {}).entries || [];
      const at = toolToWear(entries, toolFor('fisher'), POLE_USES);
      const pole = at < 0 ? undefined : Object.keys(POLE_COVERS).filter(function (d) { return idOf(d) === entries[at].baseId; })[0];
      return pole ? POLE_COVERS[pole] : 0;
    },
    season: function (n) { const s = globalThis.__thornswoodSeason; return s && s.seasonYield ? s.seasonYield(n) : n; },
    give: addItemsAtomic, gathered: economyGathered,
    recorded: function (actorId, count, name, weight) {
      const C = globalThis.__thornswoodCharacter;
      if (!C) { return; }
      C.recordActivity(actorId, 'fish', count);
      C.recordBigFish(actorId, name, weight);
    },
    learn: function (actorId, xp) {
      const C = globalThis.__thornswoodCharacter, P = globalThis.__thornswoodProgression;
      if (!C || !P) { return 0; }
      const s = P.clone(C.stateOf(actorId));
      s.fishingXp = (Number(s.fishingXp) || 0) + xp;
      C.writeState(actorId, s);
      return xp;
    },
    credit: function (actorId) { return creditWork(actorId, 'fish'); },
    wear: function (actorId) { return wearTool(actorId, 'fisher'); },
    say: function (actorId, text) { notify(actorId, text); say(actorId, text); }
  });
  log('fishing:', fishingSpots.state.spots.length, 'spots placed by staff,',
      globalThis.__thornswoodFishing.ready() ? 'the fish are in the load order' : 'the fishing plugin is not in the load order');
} catch (error) { log('Fishing could not start: ' + error); }
