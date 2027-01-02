// ==== thornswood injury and disease ====
/*
  ============================================================================
  WOUNDS AND DISEASE, ON THE CHARACTER THE WAY HUNGER IS (#1383).

  docs/systems/injury.md and docs/systems/disease.md are the design, and every
  number below is one of theirs, named where it is used. A wound and a disease
  are a short list on the character, in the thornswoodHurt property, ticked by
  this server. Not a mod script and not the old survival mod: nothing here
  runs on the client except the lines that draw what you have.

  WHAT THE SERVER CAN SEE, AND SO WHAT STARTS EACH ONE TODAY.

    A burn     the client says when it catches fire and when the fire goes out
               (/burn, the same report the spreading uses), and the coals deal
               BURN_PER_SECOND a second on that client while it burns. So the
               server times the fire and knows what it dealt.
    A chill    an hour of sleep on open ground, read off the rest the needs
               block already holds (resting at the sitting rate, with no roof
               over you), or an hour at spent cold, read off its temperature.
    Wound fever and bite sickness
               a cut, a bite or a bad burn left untreated for 10 minutes.
    Food sickness and fouled water
               what somebody ate or drank, which is the meal and drink work
               (#1382). It calls exposed() with what it was, and the chances
               are here, beside the disease they start.
    A leg break from a fall
               onFallDamage says how much health one fall took (#8899).
    A cut, a break, a bite
               the blow that lands, by Patrick's answer on #1383 (blow, below):
               a power or sneak attack with a blade or an axe, or an arrow or a
               bolt, cuts; a power attack with a mace or a warhammer breaks an
               arm or a leg; an animal that bites, bites. Staff can still give
               one with /hurt for a scene.

  WHAT TREATS THEM (treat, below): torn cloth, a bandage, a splint, a poultice
  and a physicker's remedy, the last four items in Thornswood-Content.esp, and
  a physicker setting a bone. Yours from the inventory, somebody else's from
  the look prompt, both through one panel (game/ui/thornswood-treat.js).

  GOING DOWN (#4607, docs/systems/injury.md, "Down"). The engine asks
  mp.onDying before health reaching zero kills, before anything is sent
  (#1626, fork #101), and a refusal with dyingHealth keeps the person alive
  at that share of their most: no death, no ragdoll, nothing undone. So a
  person whose health would reach zero goes down here instead (goDown): kept
  at DOWN.keep, held from fighting and casting on their own machine (the
  thornswoodDown property's script), crawling in the bleedout pose and
  never standing, and able to talk (#7705). Somebody near helping them up with nothing in
  hand, a bandage from somebody else, a healing spell landing on them, or a
  healing potion, bought or brewed at a lab (#6407), stands them up at a
  quarter of their health (standUp).
  Their own panel opens when they go down, with Give up on it, which lets
  the death through now (#7705). Nobody comes in DOWN.minutes, and the tick
  lets the death through (wake): the ordinary wake at the temple, with the
  breaks and diseases they had. Staff /heal stands them up whole (staffHeal,
  #7705). Staff see who is down on the Office tab of the Esc menu and settle it there
  (#6409, the staff down block): stand them up, let the wake happen now, or
  hold the clock while the question is asked (holdDown, runDown), and set
  DOWN.minutes, which the server keeps in down-minutes.json (setDownMinutes).
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  function hlog() {
    var a = ['[thornswood hurt]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var HURT_PROPERTY = 'thornswoodHurt';
  var MIN = 60000;
  var DAY = 24 * 60 * MIN;

  /*
    THE NUMBERS, ALL OF THEM OFF THE TWO PAGES.

    injury.md: a cut bleeds 2 a second until stopped and torn cloth slows it
    to 1. Left open 10 minutes, wound fever is 40%, 10% with a bandage, 5% with
    a poultice. A bite is a cut and bite sickness, 25% if it is closed inside
    the 10 minutes and 60% if it is not. A break heals in 3 real days looked
    after and crooked in 3 days ignored. A burn is bad at 30 health dealt,
    halves the warmth of what is worn and heals in a day. A missing eye is
    -20% damage with a bow or a Destruction spell.

    disease.md: caught is 10 minutes with no penalty, bad is another 20
    untreated, and the three durations.
  */
  var HURT = {
    /*
      A strong hit only (Patrick, 27 December 2026, on a tester's "Bleed out
      hurts too much, too often"): a blow has to take deep of somebody's most
      health to leave a cut or make a bite bleed, and an untended bleed slows
      to 1 a second by itself after slowAfter seconds.
    */
    bleed: { open: 2, cloth: 1, deep: 0.2, slowAfter: 30 },
    feverAfter: 10,
    fever: { open: 0.40, bandage: 0.10, poultice: 0.05 },
    bite: { closed: 0.25, open: 0.60 },
    fallBreak: 0.5, // share of maximum health lost in one fall
    breakDays: 3,
    /*
      The broken limb and the crooked one, as the engine actor values the
      skills panel already carries. attackDamageMult is a multiplier, which is
      why its numbers are small (see TUNING.perPoint). "A block costs twice the
      stamina" and "sprint is refused" are not actor values: the record carries
      limbs (write, below). The maneuvers block reads it when it charges a
      block's stamina and doubles the charge for a broken arm (BLOCK.brokenArm),
      and the screen script hands it to the front plugin as
      thornswoodBrokenLimbs, which shuts the sprint gate on a broken leg (#1383).
    */
    broken: { arm: { attackDamageMult: -0.15 }, leg: { speedMult: -8 } },
    crooked: { arm: { attackDamageMult: -0.05 }, leg: { speedMult: -4 } },
    /*
      BURN_PER_SECOND in thornswood-front.js is what the coals deal a second
      and has to be the same number, because the server works out what a fire
      dealt from how long it burned.
    */
    burn: { perSecond: 7, bad: 30, healDays: 1, warmth: 0.5 },
    /*
      Bow damage and spell damage. The bow is MarksmanPowerMod; a spell that
      does damage is the destruction school, DestructionPowerMod, the name
      schoolValues in the progression block sends. Both are per cent.
    */
    eye: { MarksmanPowerMod: -20, DestructionPowerMod: -20 },
    // Ordinary wound limit, including /hurt. Keep room for a single
    // broken leg from a fall even when all these places are taken.
    most: 12
  };

  /*
    THE FIVE, AND WHICH METER EACH ONE IS CLOSEST TO. (The sixth is PLAGUE, below.)

    "Ill. The weary penalties of the closest meter: cold for a chill, hunger
    for food sickness, thirst for fouled water, and both hunger and rest for a
    fever." Read as a floor: the meter counts as at least weary while you are
    ill, and at least bad while you are badly ill, so a disease never stacks a
    second copy of a penalty you already have.

    lasts is minutes, and from says what it is counted from: a chill clears in
    2 hours from catching it; food sickness and fouled water last 30 and 45
    minutes once they show. 0 lasts until cured. bad is whether 20 untreated
    minutes after showing make it bad.

    Bite sickness is not on the page's list of closest meters. It is a wound
    disease that turns bad the way a fever does, so it reads as a fever does:
    hunger and rest (Patrick's answer on #1383, 4 October).
  */
  var DISEASE = {
    chill:  { name: 'chill', meters: { cold: true }, lasts: 120, from: 'caught', bad: false },
    food:   { name: 'food sickness', meters: { food: true }, lasts: 30, from: 'ill', bad: false },
    fouled: { name: 'fouled water', meters: { drink: true }, lasts: 45, from: 'ill', bad: false },
    fever:  { name: 'wound fever', meters: { food: true, rest: true }, lasts: 0, from: 'ill', bad: true },
    bite:   { name: 'bite sickness', meters: { food: true, rest: true }, lasts: 0, from: 'ill', bad: true },
    // The sixth, only while a world event spreads it (PLAGUE, #10494).
    plague: { name: 'plague', meters: {}, lasts: 0, from: 'ill', bad: true, dosed: true }
  };
  /*
    THE PLAGUE (#10494, the designer's three stages: "Infection accumulates
    through successful enemy attacks"). The other five have a clock from the
    moment they are caught. This one has a dose, 0 to 100, that each blow adds
    to and that climbs by itself once it shows. shows, worse and worst are
    where its stages begin. Below shows it is only in the air around somebody:
    it fades 10 minutes after the last of it, and nothing is ever felt.

    climb is points a minute: an hour from the first stage to the second, and
    another hour and ten minutes to the worst.

    costs are the actor values of each stage. The five read as a needs meter,
    and the needs meters can be paused, so these stand on their own. None takes
    health away by the second, and the most health it takes off is 30, so
    nobody ever dies of it (Patrick, 27 December 2026).

    ward is the minutes a temple rite keeps it off somebody.
  */
  var PLAGUE = {
    shows: 10, worse: 40, worst: 75, most: 100, climb: 0.5, fades: 10, ward: 30,
    costs: [
      { healRateMult: -25, staminaRateMult: -25, magickaRateMult: -25 },
      { healRateMult: -50, staminaRateMult: -50, magickaRateMult: -50, health: -15, stamina: -20, magicka: -20 },
      { healRateMult: -75, staminaRateMult: -75, magickaRateMult: -75, health: -30, stamina: -45, magicka: -45, speedMult: -5, UnarmedDamage: 15 }
    ]
  };
  var CAUGHT_MIN = 10;
  var BAD_AFTER_MIN = 20;
  // An hour of sleep on open ground, or an hour at spent cold. Shorter does not catch it.
  var CHILL_AFTER_MIN = 60;

  /*
    WHAT STARTS FOOD SICKNESS AND FOULED WATER, which the meal and drink work
    (#1382) reports through exposed(). disease.md: raw meat or fish 40%,
    eating at 90 hunger or above always, spoiled food always (#3163); marsh, a puddle or standing water
    80%, the sea 40%, a river unboiled 15%. Boiled water is no risk at all,
    so it is never reported.
  */
  var EXPOSED = {
    // Spoiled food always (#3163, Patrick, 26 October: it starts food sickness).
    food: { raw: 0.40, full: 1, spoiled: 1 },
    fouled: { marsh: 0.80, puddle: 0.80, standing: 0.80, sea: 0.40, river: 0.15 }
  };

  /*
    WHICH HEALING SPELLS DO WHAT. injury.md, who treats what: novice
    restoration stops a bleed; advanced and up closes a cut; an expert
    healing spell sets a break that is already splinted. The rank is the
    spell's own, out of the progression block's book (spellByDesc), so a
    spell moving rank there moves it here too. self is a spell cast on
    yourself, heard as a cast; the other two land on somebody else and are
    heard as a hit.
  */
  var HEALING = {
    'Healing': { self: true },
    'Fast Healing': { self: true },
    'Close Wounds': { self: true },
    'Grand Healing': { self: true },
    'Guardian Circle': { self: true },
    'Healing Hands': { self: false },
    'Heal Other': { self: false }
  };
  var RANKS = ['novice', 'advanced', 'expert', 'master'];

  /*
    THE POTION OF CURE DISEASE. The one ALCH record in this load order whose
    effect is Cure Disease, CureDisease in Skyrim.esm (game\data\food.json).
    A potion somebody brews has no record (it is made above 0xff000000), so
    neither cureSwallowed() nor healsHealth() can read what it does from a
    record. The alchemy gate tells brewed() which runtime id a brew made and
    the magic effects it carries, and the record remembers that bottle as
    one that cures (CURE_DISEASE_EFFECT, the magic effect AlchCureDisease,
    #1383) and as one that heals (an AlchRestoreHealth effect, the same
    family healsHealth reads off a potion record, #6407). swallowed() reads
    the bottle back from there. The engine raises onEatItem for a brewed
    bottle from fork #78 on.
  */
  var CURE_DISEASE = ['ae723:Skyrim.esm'];
  var CURE_DISEASE_EFFECT = 'ae722:Skyrim.esm';
  var RUNTIME = 0xff000000;
  // The most brewed bottles one record remembers, newest kept.
  var BREWS_MOST = 16;

  /*
    A COOKED MEAL'S HELP AGAINST DISEASE, the guard. food.md: "the chance of
    catching a disease cut in half while it lasts", for 20 real minutes, and
    a feast is "double the help and half the time, so the disease chance is a
    quarter". chanceFor reads it. Patrick, 18 October (#2682): a cooked meal
    gives only its temperature help unless the cook adds one extra ingredient
    at the pot, so the guard comes ONLY from a dish seasoned at the cooking
    pot with garlic. Which extra that is stays data (the one
    FOOD_GROUPS.season.extras maps to 'guard'). This is the only guard; there
    is no second one. The needs block's meal help (#2682) calls
    guarded(actorId, false) for it, and unguarded() when a later meal's
    warmth or stamina replaces it.
  */
  var MEAL_GUARD = { cooked: { mult: 0.5, min: 20 }, feast: { mult: 0.25, min: 10 } };

  /*
    DOWN (#4607). injury.md: "The clock is 1 real minute", and "Health
    returns to 25% of its max, not to full". It was 3 minutes until Patrick
    said on 30 Nov that the wait was far too long; on main it measured 3
    minutes 8 seconds before the 25 second body (#7705).
    keep is the share of their most a person is held at while down: the
    engine takes any share above nothing (DyingHealthBinding), and 1% is the
    least a health bar still shows.

    KNOCKED OUT (Patrick's A on knock-out, 27 Dec 2026): when the last blow is
    a person's fist, somebody lies still for ko.seconds and then gets up by
    themselves at ko.health of their most. No temple, and staff are not told:
    a brawl stays a brawl.
  */
  var DOWN = { minutes: 1, keep: 0.01, stable: 0.25, ko: { seconds: 30, health: 0.1 } };
  function downFor() { return minutesWord(DOWN.minutes); }
  function minutesWord(m) { var seconds=Math.round(m*60), minutes=Math.floor(seconds/60), rest=seconds%60; return (minutes ? minutes+(minutes===1?' minute':' minutes') : '') + (rest ? (minutes?' ':'')+rest+(rest===1?' second':' seconds') : ''); }

  /*
    THE DOWNED MINUTES ARE A STAFF SETTING (#6409): "a staff setting the
    server keeps, changed from the panel without a release". 1 above is what
    a server with no setting uses. Staff set it on the Office tab of the Esc menu
    (setDownMinutes, from the staff down block), it is written whole to
    down-minutes.json in the server's private folder, beside the staff log,
    and read back here at every load, so a restart and a hot reload keep it.
    It sets the clock of the next person to go down: a clock already running
    keeps the minutes it started with. DOWN_LEAST and DOWN_MOST are the whole
    minutes the panel takes; a file holding anything else is refused at load,
    said on the console, and the 1 minute stands.
  */
  var DOWN_LEAST = 1, DOWN_MOST = 30;
  var DOWN_FILE = 'down-minutes.json';
  function downFile() {
    var priv = 'private';
    try {
      var st = mp.getServerSettings();
      if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; }
    } catch (e) { /* no settings to read: the server's own default folder, 'private', as the staff block uses */ }
    return priv.replace(/[\\/]+$/, '') + '/' + DOWN_FILE;
  }
  function fsOf() {
    try { return (typeof require === 'function') ? require('fs') : null; } catch (e) { return null; }
  }
  function downMinutesOk(m) { return typeof m === 'number' && Number.isFinite(m) && Math.floor(m) === m && m >= DOWN_LEAST && m <= DOWN_MOST; }
  function downSecondsOk(s) { return Number.isSafeInteger(s) && s>=1 && s<=DOWN_MOST*60; }
  function loadDownMinutes() {
    var fs = fsOf();
    if (!fs) { return; }
    var file = downFile();
    var text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { hlog('could not read', file + ':', (e && e.message) || e, '; the down clock stays', downFor()); }
      return;
    }
    var v = null;
    try { v = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e2) { v = null; }
    var m = v && typeof v === 'object' ? v.minutes : null;
    var seconds = v && typeof v === 'object' && v.seconds != null ? v.seconds : downMinutesOk(m)?m*60:null;
    if (!downSecondsOk(seconds)) {
      hlog(file, 'is refused: minutes must be a whole number from', DOWN_LEAST, 'to', DOWN_MOST + '; the down clock stays', downFor());
      return;
    }
    DOWN.minutes = seconds/60;
    hlog('the down clock is', downFor(), 'from', file);
  }
  /* Staff set the downed minutes. Answers { ok, was } or { ok: false, why }; nothing changes on a refusal. */
  function setDownMinutes(m, by) {
    m = Number(m);
    if (!downMinutesOk(m)) {
      return { ok: false, why: 'The downed clock is a whole number of minutes from ' + DOWN_LEAST + ' to ' + DOWN_MOST + '.' };
    }
    return setDownSeconds(m*60,by);
  }
  function setDownSeconds(seconds, by) {
    if (!downSecondsOk(seconds)) return {ok:false,why:'Set a duration from 1 second to 30 minutes.'};
    var m=seconds/60;
    var fs = fsOf();
    var file = downFile();
    try {
      if (fs) {
        var dir = file.slice(0, file.lastIndexOf('/'));
        if (dir) { fs.mkdirSync(dir, { recursive: true }); }
      }
      mp.writeFileWhole(file, JSON.stringify({ minutes: m, seconds: seconds, at: Date.now(), by: String(by || '').slice(0, 60) }));
    } catch (e) {
      hlog('could not write', file + ':', (e && e.message) || e, '; the down clock stays', downFor());
      return { ok: false, why: 'The server could not keep the setting, so nothing changed. The server log says why.' };
    }
    var was = DOWN.minutes;
    DOWN.minutes = m;
    hlog('the down clock is', downFor(), 'for the next person to go down, set by', String(by || 'staff'));
    return { ok: true, was: was };
  }
  loadDownMinutes();
  // The down person's own machine reads this (downScript, below), and so does
  // anybody near them, for the look prompt.
  var DOWN_PROPERTY = 'thornswoodDown';

  /*
    BENCHES THAT TAKE BOTH HANDS, by the keyword a bench carries (BENCH_BY_BASE).
    A broken arm and a missing hand refuse these. The page does not list them,
    and Patrick's answer on #1383 (4 October) is these: the forges, the armour
    table, the wheel, the smelter, the tanning rack, the loom and the kiln.
    Cooking, brewing and enchanting are not on it.
  */
  var TWO_HANDS = {
    '88105:Skyrim.esm': 'the forge',
    'f46ce:Skyrim.esm': 'the Skyforge',
    'adb78:Skyrim.esm': 'the armour table',
    '88108:Skyrim.esm': 'the sharpening wheel',
    'a5cce:Skyrim.esm': 'the smelter',
    '7866a:Skyrim.esm': 'the tanning rack',
    'f806:Dawnguard.esm': 'the forge',
    '5756:Dawnguard.esm': 'the forge',
    '6ce000:Update.esm': 'the loom',
    '1547f:Thornswood-Content.esp': 'the kiln'
  };

  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  // The brewed bottle the record remembers by this runtime id, or null.
  function brewOf(rec, id) {
    for (var i = 0; i < rec.brews.length; i++) { if (rec.brews[i].id === id) { return rec.brews[i]; } }
    return null;
  }

  // ------------------------------------------------------------ the record --

  function fresh() {
    return { wounds: [], ills: [], crooked: {}, agreed: {}, cold: 0, ground: 0, ward: 0, show: [], brews: [], guard: null,
             down: null, wake: false };
  }

  /*
    Rebuilt field by field, the same discipline as the needs block: this is
    where JSON somebody else wrote becomes things this file does arithmetic
    on, and a field not named here is dropped.
  */
  function read(actorId) {
    var v = null;
    try { v = mp.get(actorId, HURT_PROPERTY); } catch (e) { v = null; }
    var out = fresh();
    if (!v || typeof v !== 'object') { return out; }
    var ws = Array.isArray(v.wounds) ? v.wounds : [];
    for (var i = 0; i < ws.length && out.wounds.length <= HURT.most; i++) {
      var w = ws[i];
      // A fall can add the first leg break after the ordinary limit (#8899).
      // Keep every earlier wound, including its treatment and healing clock.
      if (out.wounds.length === HURT.most &&
          (!w || w.k !== 'break' || w.limb !== 'leg' || limbsOf(out).leg)) { break; }
      if (!w || typeof w !== 'object') { continue; }
      var k = String(w.k || '');
      if (k !== 'cut' && k !== 'bite' && k !== 'break' && k !== 'burn') { continue; }
      out.wounds.push({
        k: k, at: num(w.at, 0),
        limb: (w.limb === 'leg') ? 'leg' : 'arm',
        bleed: !!w.bleed, cloth: !!w.cloth, slow: !!w.slow, bandage: !!w.bandage,
        poultice: !!w.poultice, closed: !!w.closed, rolled: !!w.rolled,
        splint: !!w.splint, set: num(w.set, 0), dealt: num(w.dealt, 0)
      });
    }
    var is = Array.isArray(v.ills) ? v.ills : [];
    for (var j = 0; j < is.length; j++) {
      var d = is[j];
      if (!d || typeof d !== 'object' || !has(DISEASE, String(d.k || ''))) { continue; }
      var row = { k: String(d.k), at: num(d.at, 0), cold: !!d.cold, told: String(d.told || '') };
      if (DISEASE[row.k].dosed) { row.dose = Math.max(0, Math.min(PLAGUE.most, num(d.dose, 0))); }
      out.ills.push(row);
    }
    var cr = (v.crooked && typeof v.crooked === 'object') ? v.crooked : {};
    if (num(cr.arm, 0) > 0) { out.crooked.arm = num(cr.arm, 0); }
    if (num(cr.leg, 0) > 0) { out.crooked.leg = num(cr.leg, 0); }
    var ag = (v.agreed && typeof v.agreed === 'object') ? v.agreed : {};
    ['hand', 'eye', 'scar'].forEach(function (part) {
      var a = ag[part];
      if (!a || typeof a !== 'object' || !(num(a.at, 0) > 0)) { return; }
      out.agreed[part] = { at: num(a.at, 0), by: String(a.by || ''),
                           text: String(a.text || '').replace(/[<>&"]/g, '').slice(0, 200) };
    });
    out.cold = num(v.cold, 0);
    out.ground = num(v.ground, 0);
    out.ward = num(v.ward, 0);
    out.show = Array.isArray(v.show) ? v.show.map(String) : [];
    var bs = Array.isArray(v.brews) ? v.brews : [];
    for (var b = 0; b < bs.length; b++) {
      var bw = (bs[b] && typeof bs[b] === 'object') ? bs[b] : null;
      var bid = bw ? num(bw.id, 0) : 0;
      if (bid < RUNTIME || brewOf(out, bid) || !(bw.cure === true || bw.heal === true)) { continue; }
      out.brews.push({ id: bid, cure: bw.cure === true, heal: bw.heal === true });
    }
    while (out.brews.length > BREWS_MOST) { out.brews.shift(); }
    var gd = (v.guard && typeof v.guard === 'object') ? v.guard : null;
    if (gd && num(gd.until, 0) > 0 && num(gd.mult, 1) > 0 && num(gd.mult, 1) < 1) {
      out.guard = { until: num(gd.until, 0), mult: num(gd.mult, 1) };
    }
    var dn = (v.down && typeof v.down === 'object') ? v.down : null;
    if (dn && num(dn.at, 0) > 0 && num(dn.until, 0) > 0) {
      out.down = { at: num(dn.at, 0), until: num(dn.until, 0), by: Math.max(0, num(dn.by, 0)),
                   byName: String(dn.byName || '').replace(/[<>&"]/g, '').slice(0, 60) };
      if (dn.ko === true) { out.down.ko = true; }
      // Staff holding the clock while the question is asked (#6409): left is
      // what the clock had when they held it, and it runs on from there.
      if (dn.held === true) {
        out.down.held = true;
        out.down.left = Math.max(0, num(dn.left, 0));
        out.down.heldBy = String(dn.heldBy || '').replace(/[<>&"]/g, '').slice(0, 60);
      }
    }
    out.wake = v.wake === true;
    return out;
  }

  /*
    WHICH LIMB IS BROKEN (#1383). injury.md: a broken arm makes a block cost
    twice the stamina and a broken leg refuses sprint. Neither is an actor
    value, so the record carries the answer: the maneuvers block reads the arm
    when it charges a block, and the screen script hands the leg to the front
    plugin for the sprint gate. As long as the break lasts,
    splinted or set, the same as the -8 speed and the -0.15 melee in forNeeds.
  */
  function limbsOf(rec) {
    var out = { arm: 0, leg: 0 };
    for (var i = 0; i < rec.wounds.length; i++) {
      if (rec.wounds[i].k === 'break') { out[rec.wounds[i].limb === 'leg' ? 'leg' : 'arm'] = 1; }
    }
    return out;
  }

  function isRisen(actorId) { var r = g.__thornswoodRisen; return !!(r && r.risen(actorId)); }
  function write(actorId, rec) {
    rec.show = lines(rec, Date.now(), actorId);
    // Whether anybody could tend something here: the inventory's line and
    // the look prompt's row are offered only then (#1383).
    rec.care = (needsCare(rec) || hungOver(actorId)) ? 1 : 0;
    rec.limbs = limbsOf(rec);
    // Somebody who has risen as one of the dead cannot run (risen.ts, #10494).
    if (isRisen(actorId)) { rec.limbs.leg = 1; }
    var was = null;
    try { was = mp.get(actorId, HURT_PROPERTY); } catch (e0) { was = null; }
    try { mp.set(actorId, HURT_PROPERTY, rec); }
    catch (e) { hlog('could not write', actorId.toString(16) + ':', e); return false; }
    // This is the one writer of the record, so every way a down starts,
    // ends or is held passes here: staff's list of who is down is drawn
    // again from it (#6409).
    if (downKey(was) !== downKey(rec)) {
      var sd = g.__thornswoodStaffDown;
      try { if (sd && sd.changed) { sd.changed(actorId); } } catch (e2) { hlog('the staff down list threw:', e2); }
    }
    return true;
  }
  function downKey(v) {
    var d = v && typeof v === 'object' && v.down && typeof v.down === 'object' ? v.down : null;
    return d ? (num(d.until, 0) + '|' + (d.held === true ? 'held ' + num(d.left, 0) : '')) : '';
  }

  // ------------------------------------------------------------ the clocks --

  function minutesSince(at, now) { return (now - at) / MIN; }

  /* How much of the plague is in somebody now. Below shows it does not climb. */
  function doseOf(ill, now) {
    if (ill.dose < PLAGUE.shows) { return ill.dose; }
    return Math.min(PLAGUE.most, ill.dose + Math.max(0, minutesSince(ill.at, now)) * PLAGUE.climb);
  }
  /* 0 before it shows, then 1, 2 and 3. */
  function plagueLevel(ill, now) {
    var d = doseOf(ill, now);
    return d >= PLAGUE.worst ? 3 : (d >= PLAGUE.worse ? 2 : (d >= PLAGUE.shows ? 1 : 0));
  }
  /* Whether the plague is over: no event spreads it. Not while that is unknown. */
  function plagueOver() {
    var P = g.__thornswoodPlague;
    return !P || P.on() === false;
  }

  /* caught, ill or bad. disease.md, "How sick". */
  function stageOf(ill, now) {
    if (DISEASE[ill.k].dosed) { return ['caught', 'ill', 'ill', 'bad'][plagueLevel(ill, now)]; }
    var m = minutesSince(ill.at, now);
    if (m < CAUGHT_MIN) { return 'caught'; }
    if (DISEASE[ill.k].bad && m >= CAUGHT_MIN + BAD_AFTER_MIN) { return 'bad'; }
    return 'ill';
  }

  /* Whether this one has run its course on its own. */
  function runOut(ill, now) {
    var d = DISEASE[ill.k];
    if (d.dosed) { return plagueOver() || (ill.dose < PLAGUE.shows && minutesSince(ill.at, now) >= PLAGUE.fades); }
    if (!d.lasts) { return false; }
    var start = (d.from === 'caught') ? ill.at : ill.at + CAUGHT_MIN * MIN;
    return now >= start + d.lasts * MIN;
  }

  function hasIll(rec, k) {
    for (var i = 0; i < rec.ills.length; i++) { if (rec.ills[i].k === k) { return true; } }
    return false;
  }

  // ---------------------------------------------------------- resistance --

  function stateOf(actorId) {
    var C = g.__thornswoodCharacter;
    try { return (C && C.stateOf) ? C.stateOf(actorId) : null; } catch (e) { return null; }
  }

  /*
    TOUGHNESS. disease.md: each point adds disease resistance, and filled,
    Purified Blood means no disease takes. Purified Blood is the perks block's
    answer (holds), which is how it asks a disease the server gives to work.
    What a point is worth is the skill tree's own number
    (TUNING.perPoint.toughness.diseaseResist), the one the client puts on the
    actor, so the two cannot disagree.
  */
  function chanceFor(actorId, chance, rec) {
    var K = g.__thornswoodPerks;
    try { if (K && K.holds && K.holds(actorId, 'purifiedblood')) { return 0; } } catch (e) { }
    // A cooked meal's help (MEAL_GUARD), while it lasts.
    var r = rec || read(actorId);
    if (r.guard && Date.now() < r.guard.until) { chance = chance * r.guard.mult; }
    var P = g.__thornswoodProgression;
    var s = stateOf(actorId);
    if (!P || !s) { return chance; }
    var pts = (s.tree && has(s.tree, 'toughness')) ? num(s.tree.toughness, 0) : 0;
    var per = 0;
    try { per = num(P.TUNING.perPoint.toughness.diseaseResist, 0); } catch (e) { per = 0; }
    var resist = Math.min(100, Math.max(0, pts * per));
    return chance * (1 - resist / 100);
  }

  /* One roll at a disease. True when it took. A kind already held is not caught twice. */
  function catchIll(actorId, rec, k, chance, now) {
    if (!has(DISEASE, k) || hasIll(rec, k)) { return false; }
    var c = chanceFor(actorId, chance, rec);
    if (!(c > 0) || Math.random() >= c) { return false; }
    rec.ills.push({ k: k, at: now, cold: false, told: '' });
    hlog(actorId.toString(16), 'caught', DISEASE[k].name);
    return true;
  }

  /*
    MORE OF THE PLAGUE. points is what a blow, the ground or somebody else's
    breath gives: Toughness and a seasoned meal take their part off it, and
    Purified Blood or a temple's ward all of it. Answers whether any took.
  */
  function infect(actorId, points) {
    // The dead do not sicken: somebody who rose, and a Lich.
    if (plagueOver() || g.__thornswoodRisen && g.__thornswoodRisen.undead(actorId)) { return false; }
    var rec = read(actorId), now = Date.now();
    if (now < rec.ward) { return false; }
    var took = chanceFor(actorId, points, rec);
    if (!(took > 0)) { return false; }
    var ill = null;
    for (var i = 0; i < rec.ills.length; i++) { if (rec.ills[i].k === 'plague') { ill = rec.ills[i]; } }
    if (!ill) { ill = { k: 'plague', at: now, cold: false, told: '', dose: 0 }; rec.ills.push(ill); }
    ill.dose = Math.min(PLAGUE.most, doseOf(ill, now) + took);
    ill.at = now;
    write(actorId, rec);
    return true;
  }
  /* 0 to 3 for the plague block: how far along somebody's plague is. */
  function plagueOf(actorId) {
    var rec = read(actorId), now = Date.now();
    for (var i = 0; i < rec.ills.length; i++) { if (rec.ills[i].k === 'plague') { return plagueLevel(rec.ills[i], now); } }
    return 0;
  }

  // ------------------------------------------------------- what it costs --

  var ORDER = ['fine', 'weary', 'bad', 'spent'];
  function worse(a, b) {
    if (!b) { return a; }
    return ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a;
  }

  /*
    What the needs block reads (#1383, "nothing in the needs block reads a
    disease"): the band each meter counts as at least, and the actor values
    the wounds and an agreed loss add.
  */
  function forNeeds(actorId) {
    var rec = read(actorId);
    var now = Date.now();
    var floors = {};
    for (var i = 0; i < rec.ills.length; i++) {
      var stage = stageOf(rec.ills[i], now);
      if (stage === 'caught') { continue; }
      var band = (stage === 'bad') ? 'bad' : 'weary';
      var ms = DISEASE[rec.ills[i].k].meters;
      for (var m in ms) {
        if (has(ms, m)) { floors[m] = worse(floors[m] || 'fine', band); }
      }
    }
    var add = {};
    function plus(cost) {
      for (var av in cost) {
        if (has(cost, av)) { add[av] = (has(add, av) ? add[av] : 0) + cost[av]; }
      }
    }
    var limbs = {};
    for (var w = 0; w < rec.wounds.length; w++) {
      if (rec.wounds[w].k === 'break') { limbs[rec.wounds[w].limb] = true; }
    }
    for (var p = 0; p < rec.ills.length; p++) {
      var level = rec.ills[p].k === 'plague' ? plagueLevel(rec.ills[p], now) : 0;
      if (level) { plus(PLAGUE.costs[level - 1]); }
    }
    if (limbs.arm) { plus(HURT.broken.arm); }
    if (limbs.leg) { plus(HURT.broken.leg); }
    if (rec.crooked.arm) { plus(HURT.crooked.arm); }
    if (rec.crooked.leg) { plus(HURT.crooked.leg); }
    if (rec.agreed.eye) { plus(HURT.eye); }
    if (isRisen(actorId)) { plus({ speedMult: g.__thornswoodRisen.SLOW }); }
    var lich = g.__thornswoodLich ? g.__thornswoodLich.adds(actorId) : null;
    if (lich) { plus(lich); }
    return { floors: floors, add: add };
  }

  /*
    THE BURN ON WHAT YOU WEAR. injury.md: clothing on that part counts at half
    for warmth until it heals. The server is not told where the fire touched
    and the client puts the flames on the whole body, so it is everything
    worn (Patrick's answer on #1383, 4 October). The needs block's
    wearing() asks.
  */
  function burntWear(actorId) {
    var rec = read(actorId);
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if (w.k === 'burn' && w.dealt >= HURT.burn.bad) { return { all: true, counts: HURT.burn.warmth }; }
    }
    return null;
  }

  // ------------------------------------------------------ what you see --

  var WORDS = {
    chill: 'Chilled', food: 'Food sickness', fouled: 'Fouled water',
    fever: 'Wound fever', bite: 'Bite sickness', plague: 'Plague'
  };

  /* The short lines the left edge of the screen draws. A disease still in
     its caught window is not one of them: "a cure in that window and it
     never shows". */
  function lines(rec, now, actorId) {
    var out = [];
    if (isRisen(actorId)) { out.push('One of the dead'); }
    if (rec.down) { out.push(rec.down.ko ? 'Knocked out' : 'Down'); }
    var bleeding = 0, slowed = true;
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if ((w.k === 'cut' || w.k === 'bite') && w.bleed) { bleeding++; if (!w.cloth && !w.slow) { slowed = false; } }
    }
    if (bleeding) { out.push(slowed ? 'Bleeding, slowed' : 'Bleeding'); }
    for (var j = 0; j < rec.wounds.length; j++) {
      var x = rec.wounds[j];
      if (x.k === 'cut' && !x.bleed) { out.push(x.closed ? 'Cut, closed' : (x.bandage ? 'Cut, bandaged' : 'Open cut')); }
      if (x.k === 'bite' && !x.bleed) { out.push((x.closed || x.bandage) ? 'Bite, closed' : 'Open bite'); }
      if (x.k === 'break') {
        out.push('Broken ' + x.limb + (x.set ? ', set' : (x.splint ? ', splinted' : '')));
      }
      if (x.k === 'burn' && x.dealt >= HURT.burn.bad) { out.push('Bad burn'); }
    }
    if (rec.crooked.arm) { out.push('Crooked arm'); }
    if (rec.crooked.leg) { out.push('Crooked leg'); }
    if (rec.agreed.hand) { out.push('Missing hand'); }
    if (rec.agreed.eye) { out.push('Missing eye'); }
    for (var k = 0; k < rec.ills.length; k++) {
      var stage = stageOf(rec.ills[k], now);
      if (stage === 'caught') { continue; }
      out.push(WORDS[rec.ills[k].k] + (stage === 'bad' ? ', bad' : rec.ills[k].k === 'plague' && plagueLevel(rec.ills[k], now) === 2 ? ', worse' : ''));
    }
    return once(out);
  }

  /*
    YOU, HEALTH IN THE ESC MENU: every wound with what was done for it and the
    fever chance it still rolls, and every illness that shows, with what it
    costs and when it clears by itself (until; 0 waits for a cure).
  */
  var WOUND_WORDS = { cut: 'Cut', bite: 'Bite', burn: 'Burn', 'break': 'Break' };
  function page(rec, actorId) {
    var now = Date.now(), N = g.__thornswoodNeeds;
    var wounds = rec.wounds.map(function (w) {
      var done = [w.closed && 'closed', w.poultice && 'poultice', w.bandage && 'bandaged', w.cloth && w.bleed && 'cloth on it', w.set ? 'set' : w.splint && 'splinted'].filter(Boolean);
      var fever = w.k === 'break' || w.rolled || w.closed ? 0 : w.poultice ? HURT.fever.poultice : w.bandage ? HURT.fever.bandage : HURT.fever.open;
      return { where: w.k === 'burn' ? 'Body' : w.limb === 'leg' ? 'Leg' : 'Arm', what: WOUND_WORDS[w.k] + (w.bleed ? ', bleeding' : ''),
               treated: done.join(', '), risk: Math.round(100 * chanceFor(actorId, fever, rec)) };
    });
    ['arm', 'leg'].forEach(function (limb) {
      if (rec.crooked[limb]) { wounds.push({ where: limb === 'leg' ? 'Leg' : 'Arm', what: 'Healed crooked', treated: '', risk: 0 }); }
    });
    if (rec.agreed.hand) { wounds.push({ where: 'Hand', what: 'Missing', treated: 'healed', risk: 0 }); }
    if (rec.agreed.eye) { wounds.push({ where: 'Eye', what: 'Missing', treated: 'healed', risk: 0 }); }
    var ills = rec.ills.filter(function (ill) { return stageOf(ill, now) !== 'caught'; }).map(function (ill) {
      var d = DISEASE[ill.k], bad = stageOf(ill, now) === 'bad', gives = {};
      Object.keys(d.meters).forEach(function (meter) {
        var costs = N && N.bandCosts ? N.bandCosts(meter, bad ? 'bad' : 'weary') : {};
        Object.keys(costs).forEach(function (av) { gives[av] = (gives[av] || 0) + costs[av]; });
      });
      if (d.dosed) { gives = Object.assign({}, PLAGUE.costs[plagueLevel(ill, now) - 1]); }
      return { name: WORDS[ill.k], bad: bad, gives: gives, until: d.lasts ? ill.at + ((d.from === 'caught' ? 0 : CAUGHT_MIN) + d.lasts) * MIN : 0 };
    });
    return { wounds: wounds, ills: ills };
  }

  /*
    ONE LINE FOR ONE KIND (#6616). Every wound is a line, so three bites in a
    fight with skeevers were three "Open bite" lines down the edge of the
    screen, and a tester read them as the same line drawn again and again.
    Lines that read the same are one line now, with how many after it, in
    the order the first of them came: "Open bite (3)".
  */
  function once(list) {
    var order = [], count = {};
    for (var i = 0; i < list.length; i++) {
      if (Object.prototype.hasOwnProperty.call(count, list[i])) { count[list[i]]++; continue; }
      count[list[i]] = 1;
      order.push(list[i]);
    }
    return order.map(function (l) { return count[l] > 1 ? l + ' (' + count[l] + ')' : l; });
  }

  function tell(actorId, line) {
    if (!line) { return; }
    try { notify(actorId, line); } catch (e) { }
    try { say(actorId, line); } catch (e) { }
  }

  /*
    A CHANGE HAS TO REACH THE CHARACTER, for the reason written over
    pushEffects in the needs block: the costs ride on the skills panel, and
    the panel is only written when the character changes. So a disease that
    shows, worsens or clears, and a wound that comes or goes, asks the
    character block to redraw.
  */
  function redraw(actorId) {
    try {
      var c = g.__thornswoodCharacter;
      if (!c || !c.stateOf || !c.writeState) { return; }
      var s = c.stateOf(actorId);
      if (s) { c.writeState(actorId, s, true); }
    } catch (e) { }
    showTreatAgain(actorId);
  }

  // ---------------------------------------------------------- the tick --

  /*
    WHAT THE NEEDS BLOCK KNOWS ABOUT WHERE YOU ARE. Read, never written: the
    chill is caught and cleared by the rest and the warmth that block already
    keeps. A bed is the beds' answer in the property block (#1392), a fire is
    the distance the client reports. read, not settle: the needs tick settles
    every 20 seconds, and a clock an hour long needs nothing fresher, nor a
    second write of that property.
  */
  function needsNow(actorId) {
    var N = g.__thornswoodNeeds;
    if (!N || !N.read) { return null; }
    try { return N.read(actorId); } catch (e) { return null; }
  }

  // The rest kinds that are lying in a bed or a bedroll (NEEDS.recover): the
  // beds, an inn or temple bed nobody holds (#2246), and each bed's bedroll
  // (#8129).
  var IN_BED = { rough: true, camp: true, inn: true, bed: true, common: true, commonfire: true,
                 rollrough: true, rollcamp: true, rollinn: true, rollbed: true,
                 rollcommon: true, rollcommonfire: true };

  var ILL_WORDS = {
    chill: 'A chill has settled in. A fire, a bed or getting warm again will shake it.',
    food: 'Your stomach turns. Food sickness, for a while.',
    fouled: 'The water was bad. You are sick with it for a while.',
    fever: 'Wound fever. A potion of cure disease or a temple shrine will clear it.',
    bite: 'The bite has gone bad: bite sickness. A potion of cure disease or a temple shrine will clear it.',
    plague: 'You have the plague. You heal slower and tire sooner, and it gets worse until it is cured. A potion of cure disease, a physicker\'s remedy or a temple shrine clears it.'
  };
  var PLAGUE_WORSE = 'The plague is worse. You are weaker, and it goes on until it is cured.';
  var PLAGUE_WORST = 'The plague is at its worst. You cannot work at a bench, and anybody who stays near you for a minute catches it. It will not kill you. A potion of cure disease, a physicker\'s remedy or a temple shrine clears it.';

  /*
    Bring one person's record up to now. Answers the lines worth saying and
    whether anything changed. Everything is worked from real time, the way the
    needs are, so a restart, a slow tick or a night away all land on the same
    answer.
  */
  function step(actorId, rec, now) {
    var said = [];
    var changed = false;
    var n = needsNow(actorId);
    var N = g.__thornswoodNeeds;

    /*
      THE CHILL. An hour of sleep on open ground: resting at the sitting rate,
      a seat with no fire in reach (exhaustion.md, "sleeping on open ground is
      sitting, 20 an hour"), with no roof and not indoors. Or an hour at spent
      cold. Each clock starts again once it has caught.
    */
    if (n && N && !(N.ignoresNeeds && N.ignoresNeeds(actorId))) {
      var open = n.resting === 'sit' && !n.roof && !!n.place && n.place !== 'indoors';
      if (open) {
        if (!rec.ground) { rec.ground = now; changed = true; }
        else if (minutesSince(rec.ground, now) >= CHILL_AFTER_MIN) {
          catchIll(actorId, rec, 'chill', 1, now);
          rec.ground = now; changed = true;
        }
      } else if (rec.ground) { rec.ground = 0; changed = true; }

      var t = N.tempBand ? N.tempBand(n.temp) : { name: 'fine', cold: false };
      if (t.cold && t.name === 'spent') {
        if (!rec.cold) { rec.cold = now; changed = true; }
        else if (minutesSince(rec.cold, now) >= CHILL_AFTER_MIN) {
          catchIll(actorId, rec, 'chill', 1, now);
          rec.cold = now; changed = true;
        }
      } else if (rec.cold) { rec.cold = 0; changed = true; }
    } else if (n && N && N.ignoresNeeds && N.ignoresNeeds(actorId)) {
      // God mode cannot accrue an hour of cold exposure for a later tick.
      if (rec.ground || rec.cold) { rec.ground = 0; rec.cold = 0; changed = true; }
    }

    /*
      THE WOUNDS' OWN CLOCKS. At 10 minutes a cut, a bite and a bad burn roll
      wound fever, and a bite rolls bite sickness. A cut or a bite whose bleed
      has stopped and whose rolls are done has nothing left to do and leaves
      the list. A break heals 3 days after it was set, or crooked 3 days after
      it happened if nobody set it. A burn heals in a day.
    */
    var keep = [];
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      var m = minutesSince(w.at, now);
      if ((w.k === 'cut' || w.k === 'bite') && !w.rolled && m >= HURT.feverAfter) {
        if (!w.closed) {
          var fc = w.poultice ? HURT.fever.poultice : (w.bandage ? HURT.fever.bandage : HURT.fever.open);
          catchIll(actorId, rec, 'fever', fc, now);
        }
        if (w.k === 'bite') {
          catchIll(actorId, rec, 'bite', (w.closed || w.bandage) ? HURT.bite.closed : HURT.bite.open, now);
        }
        w.rolled = true; changed = true;
      }
      if ((w.k === 'cut' || w.k === 'bite') && w.rolled && !w.bleed) { changed = true; continue; }
      if (w.k === 'burn') {
        if (!w.rolled && m >= HURT.feverAfter) {
          var bc = w.poultice ? HURT.fever.poultice : (w.bandage ? HURT.fever.bandage : HURT.fever.open);
          catchIll(actorId, rec, 'fever', bc, now);
          w.rolled = true; changed = true;
        }
        if (now - w.at >= HURT.burn.healDays * DAY) {
          said.push('The burn has healed.'); changed = true; continue;
        }
      }
      if (w.k === 'break') {
        if (w.set && now - w.set >= HURT.breakDays * DAY) {
          said.push('Your broken ' + w.limb + ' has healed.'); changed = true; continue;
        }
        if (!w.set && now - w.at >= HURT.breakDays * DAY) {
          rec.crooked[w.limb] = now;
          said.push('Your broken ' + w.limb + ' has healed crooked. A master physicker or a temple shrine can put it right.');
          changed = true; continue;
        }
      }
      keep.push(w);
    }
    rec.wounds = keep;

    /*
      THE DISEASES. A chill clears at a fire, in a bed, or once you are warm
      again after being cold, and on its own after 2 hours. Food sickness and
      fouled water pass. A fever and bite sickness wait for a cure. Each says
      so once when it shows and once when it turns bad.
    */
    var ills = [];
    for (var j = 0; j < rec.ills.length; j++) {
      var ill = rec.ills[j];
      var d = DISEASE[ill.k];
      if (runOut(ill, now)) {
        if (stageOf(ill, now) !== 'caught') { said.push('The ' + d.name + ' has passed.'); }
        changed = true; continue;
      }
      if (ill.k === 'chill' && n && N) {
        var tb = N.tempBand ? N.tempBand(n.temp) : { name: 'fine', cold: false };
        var reach = (N.NEEDS && N.NEEDS.fire) ? N.NEEDS.fire.reach : 300;
        var fire = typeof n.fire === 'number' && n.fire >= 0 && n.fire < reach;
        // Any bed or bedroll, whoever's: every lying kind of the ladder (#1603, #8129).
        var bed = has(IN_BED, n.resting);
        var warm = tb.name === 'fine' && ill.cold;
        if (fire || bed || warm) {
          if (stageOf(ill, now) !== 'caught') {
            said.push(fire ? 'The fire shakes the chill off.'
              : (bed ? 'The bed shakes the chill off.' : 'You are warm again and the chill is gone.'));
          }
          changed = true; continue;
        }
        if (tb.cold && tb.name !== 'fine' && !ill.cold) { ill.cold = true; changed = true; }
      }
      var stage = stageOf(ill, now);
      // The plague says so at each of its three stages.
      if (d.dosed) { stage = ['caught', 'ill', 'worse', 'bad'][plagueLevel(ill, now)]; }
      if (stage !== 'caught' && ill.told !== stage) {
        said.push(d.dosed ? { ill: ILL_WORDS.plague, worse: PLAGUE_WORSE, bad: PLAGUE_WORST }[stage] : stage === 'bad'
          ? ('The ' + d.name + ' is worse. You cannot work at a bench like this, and waiting will not clear it.')
          : ILL_WORDS[ill.k]);
        ill.told = stage; changed = true;
      }
      ills.push(ill);
    }
    rec.ills = ills;
    return { said: said, changed: changed };
  }

  var TICK_MS = 10000;

  /*
    The lines last written are what the screen and the panel last saw, so a
    change in them is what asks for a redraw. A clock that moved and changed
    nothing on screen is written without one.
  */
  function tick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    var now = Date.now();
    for (var i = 0; i < online.length; i++) {
      var who = online[i];
      try {
        var rec = read(who);
        // Our own server stopped while they were down where a death is for
        // good: nobody dies from that (event-crash-prayer.ts).
        var dropped = g.__thornswoodEventPrayer;
        if (rec.down && dropped && dropped.spared(who, rec.down)) {
          if (standUp(who, 'the server stopped while they were down')) { tell(who, 'The server stopped while you were down, so you are back on your feet, still hurt.'); }
          continue;
        }
        // Down past the clock, and nobody came (#4607).
        // A clock staff hold (#6409) does not run out.
        if (rec.down && !rec.down.held && now >= rec.down.until) {
          if (rec.down.ko) { standUp(who, 'came to', DOWN.ko.health); } else { wake(who); }
          continue;
        }
        var was = rec.show.join('|');
        var r = step(who, rec, now);
        var shown = lines(rec, now, who).join('|');
        if (r.changed || shown !== was) { write(who, rec); }
        if (shown !== was) { redraw(who); }
        for (var k = 0; k < r.said.length; k++) { tell(who, r.said[k]); }
      } catch (e) { hlog('tick', who, e); }
    }
  }

  /*
    THE BLEED, every second, for whoever is bleeding. One bleed a person,
    however many cuts: 2 a second, or 1 when every open one is wrapped in torn
    cloth or has slowed by itself. Taken with the engine's own DamageActorValue, which knows the
    person's most health, so nothing here has to. A bleed that empties it is
    the engine's death with no killer: see the top of this block.
  */
  var BLEED_MS = 1000;

  function bleedRate(rec) {
    var rate = 0;
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if ((w.k === 'cut' || w.k === 'bite') && w.bleed) {
        rate = Math.max(rate, (w.cloth || w.slow) ? HURT.bleed.cloth : HURT.bleed.open);
      }
    }
    return rate;
  }

  /* A bleed older than slowAfter slows by itself. Answers whether one did. */
  function bleedSlows(rec, now) {
    var any = false;
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if (cutOrBite(w) && w.bleed && !w.cloth && !w.slow && now - w.at >= HURT.bleed.slowAfter * 1000) {
        w.slow = any = true;
      }
    }
    return any;
  }

  function bleedTick() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    for (var i = 0; i < online.length; i++) {
      var who = online[i];
      // The wounds first: most people are not bleeding, and asking everybody
      // whether they are dead before that was a second engine read a person
      // every second for nothing (#5431).
      var held = read(who);
      // Somebody down is held at DOWN.keep, not bled further (#4607).
      var rate = held.down ? 0 : bleedRate(held);
      if (!rate) { continue; }
      if (bleedSlows(held, Date.now()) && write(who, held)) { redraw(who); rate = bleedRate(held); }
      var dead = false;
      try { dead = !!mp.get(who, 'isDead'); } catch (e) { continue; }
      if (dead) { continue; }
      try {
        mp.callPapyrusFunction('method', 'Actor', 'DamageActorValue',
          { type: 'form', desc: mp.getDescFromId(who) }, ['Health', rate]);
      } catch (e) { hlog('could not bleed', who.toString(16) + ':', e); }
    }
  }

  // -------------------------------------------------------- the wounds --

  function blank(k, limb, now) {
    return { k: k, at: now, limb: limb === 'leg' ? 'leg' : 'arm', bleed: false, cloth: false, slow: false,
             bandage: false, poultice: false, closed: false, rolled: false,
             splint: false, set: 0, dealt: 0 };
  }

  /* A cut, a bite or a break, opened now. A light bite does not bleed.
     Answers what to tell them, or '' when the record is full. */
  function wound(actorId, k, limb, now, light) {
    if (k !== 'cut' && k !== 'bite' && k !== 'break') { return ''; }
    var rec = read(actorId);
    if (rec.wounds.length >= HURT.most) { return ''; }
    return openWound(actorId, rec, k, limb, now || Date.now(), light);
  }

  function openWound(actorId, rec, k, limb, now, light) {
    var w = blank(k, limb, now);
    var line = '';
    if (k === 'cut') { w.bleed = true; line = 'You are cut and bleeding.'; }
    else if (k === 'bite') { w.bleed = !light; line = light ? 'You are bitten.' : 'You are bitten and bleeding.'; }
    else { line = 'Your ' + w.limb + ' is broken.'; }
    rec.wounds.push(w);
    write(actorId, rec);
    redraw(actorId);
    return line;
  }

  /*
    ONE FALL (#8899). The server has accepted this fall's share of maximum
    health after protections, before onDying can keep the person at DOWN.keep.
    Ordinary health updates and landing animations carry no such receipt.
  */
  mp.onFallDamage = guard('onFallDamage', function (actorId, acceptedLossFraction) {
    if (!Number.isFinite(acceptedLossFraction) || acceptedLossFraction < HURT.fallBreak || acceptedLossFraction > 1) { return; }
    if (!Number.isInteger(actorId) || actorId <= 0 || actorId > 0xffffffff || !personal(actorId)) { return; }
    if (mp.get(actorId, 'isDead') || mp.get(actorId, 'isGodMode')) { return; }
    var rec = read(actorId);
    // Leave a splint and the time the bone was set alone.
    if (rec.down || rec.wake || limbsOf(rec).leg) { return; }
    tell(actorId, openWound(actorId, rec, 'break', 'leg', Date.now(), false));
  });

  /*
    THE FIRE, TIMED. The client reports /burn 1 when it catches and every few
    seconds while it burns, and /burn 0 when it goes out. A report after a
    long silence is a new fire. What it dealt is the seconds it burned at the
    coals' rate; 30 or more is a bad burn. Answers what to tell them, or ''.
  */
  // actorId -> { from, last }. On globalThis, so a hot reload mid fire keeps its start.
  if (!g.__thornswoodHurtFires) { g.__thornswoodHurtFires = {}; }
  var fires = g.__thornswoodHurtFires;
  var FIRE_GAP_MS = 6000;  // the needs block lets go of a silent client after three of its beats
  function clearFireExposure(actorId) { delete fires[actorId]; }

  /*
    A FIRE NOBODY PUT OUT STILL BURNT (#2260). The burn used to be written
    only when the client said /burn 0, so logging out while alight, or a
    client that went quiet, sent no 0 and left no burn. Now a fire silent past
    FIRE_GAP_MS is settled at its last report: by the next /burn, and by the
    hurt tick for somebody who never came back to send one.
  */
  function burning(actorId, on, now) {
    var needs = g.__thornswoodNeeds;
    if (needs && needs.ignoresNeeds && needs.ignoresNeeds(actorId)) {
      clearFireExposure(actorId); return '';
    }
    now = now || Date.now();
    var f = has(fires, actorId) ? fires[actorId] : null;
    if (on) {
      if (f && (now - f.last) > FIRE_GAP_MS) { settleFire(actorId, f.last); f = null; }
      if (!f) { fires[actorId] = { from: now, last: now }; }
      else { f.last = now; }
      return '';
    }
    if (!f) { return ''; }
    return settleFire(actorId, (now - f.last) > FIRE_GAP_MS ? f.last : now);
  }
  /* Fires gone quiet, settled at their last report. Run from the hurt tick. */
  function settleQuietFires(now) {
    now = now || Date.now();
    for (var k in fires) {
      if (has(fires, k) && (now - fires[k].last) > FIRE_GAP_MS) { settleFire(Number(k), fires[k].last); }
    }
  }
  function settleFire(actorId, now) {
    var f = has(fires, actorId) ? fires[actorId] : null;
    if (!f) { return ''; }
    delete fires[actorId];
    var seconds = Math.max(1, Math.round((now - f.from) / 1000));
    var dealt = seconds * HURT.burn.perSecond;
    if (dealt < HURT.burn.bad) { return ''; }
    var rec = read(actorId);
    var had = null;
    for (var i = 0; i < rec.wounds.length; i++) { if (rec.wounds[i].k === 'burn') { had = rec.wounds[i]; } }
    if (had) {
      // One burn on a body, and the newest fire starts its day and its 10 minutes again.
      had.at = now; had.dealt = Math.max(had.dealt, dealt); had.rolled = false;
      had.bandage = false; had.poultice = false;
    } else if (rec.wounds.length < HURT.most) {
      var b = blank('burn', '', now);
      b.dealt = dealt;
      rec.wounds.push(b);
    }
    write(actorId, rec);
    redraw(actorId);
    hlog(actorId.toString(16), 'burnt for', seconds, 'seconds,', dealt, 'health');
    return 'That fire burnt you badly. What you wear keeps half its warmth until the burn heals, in a day.';
  }

  /*
    WHAT ONE HEALING SPELL DOES, by the spell's own rank. Answers a line, or ''
    when it changed nothing.
  */
  function healed(actorId, rank) {
    var at = RANKS.indexOf(rank);
    if (at < 0) { return ''; }
    var rec = read(actorId);
    var did = [];
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if (w.k === 'cut' || w.k === 'bite') {
        if (at >= 1 && !w.closed) { w.closed = true; w.bleed = false; did.push('closed'); }
        else if (w.bleed) { w.bleed = false; did.push('stopped'); }
      }
      if (w.k === 'break' && at >= 2 && w.splint && !w.set) { w.set = Date.now(); did.push('set'); }
    }
    if (!did.length) { return ''; }
    write(actorId, rec);
    redraw(actorId);
    if (did.indexOf('set') !== -1) { return 'The spell sets the splinted bone. It heals in 3 days.'; }
    if (did.indexOf('closed') !== -1) { return 'The spell closes the wound.'; }
    return 'The spell stops the bleeding. The wound is still open.';
  }

  /*
    THE CIRCLE OF MENDING (#10548, rituals.ts) on one person inside it: every
    disease is gone, every cut and bite is closed and nothing bleeds, and
    somebody down is back on their feet. A break and a burn heal in their own
    time, as they do after a healing spell. Answers a line, or ''.
  */
  function mend(actorId) {
    var rec = read(actorId);
    var did = [];
    if (rec.ills.length) { rec.ills = []; did.push('cures your sickness'); }
    var closed = false;
    rec.wounds.forEach(function (w) {
      if ((w.k === 'cut' || w.k === 'bite') && !w.closed) { w.closed = true; closed = true; }
      if (w.bleed) { w.bleed = false; closed = true; }
    });
    if (closed) { did.push('closes your wounds'); }
    if (did.length) { write(actorId, rec); redraw(actorId); }
    if (standUp(actorId, 'the Circle of Mending')) { did.push('puts you back on your feet'); }
    if (!did.length) { return ''; }
    hlog(actorId.toString(16), 'was in the Circle of Mending:', did.join(', '));
    return 'The Circle of Mending ' + (did.length > 1 ? did.slice(0, -1).join(', ') + ' and ' : '') + did[did.length - 1] + '.';
  }

  function spellRank(source) {
    var P = g.__thornswoodProgression;
    var desc = (source && typeof source === 'object') ? String(source.desc || '') : String(source || '');
    if (!P || !P.spellByDesc || !desc) { return null; }
    var sp = null;
    try { sp = P.spellByDesc(desc); } catch (e) { sp = null; }
    if (!sp || !has(HEALING, sp.name)) { return null; }
    return { name: sp.name, rank: sp.rank, self: HEALING[sp.name].self };
  }

  function personal(id) {
    try { return Number(mp.get(id, 'profileId')) > 0; } catch (e) { return false; }
  }

  /* A cast, heard from onPapyrusEvent:OnSpellCast: a healing or curing spell on yourself. */
  function cast(casterId, spell) {
    if (cureFromSpell(casterId, spell)) { return; }
    var s = spellRank(spell);
    if (!s || !s.self || !personal(casterId)) { return; }
    if (g.__thornswoodRisen && g.__thornswoodRisen.burnt(casterId)) { return; }
    tell(casterId, healed(casterId, s.rank));
  }

  /* A hit, heard from onPapyrusEvent:OnHit: a healing spell landing on somebody. */
  function hit(targetId, aggressor, source) {
    var s = spellRank(source);
    if (!s || s.self || !personal(targetId)) { return; }
    if (g.__thornswoodRisen && g.__thornswoodRisen.burnt(targetId)) { return; }
    tell(targetId, healed(targetId, s.rank));
    // Any healing spell from somebody else stands them back up (#4607).
    standUp(targetId, 'a healing spell');
  }

  // ----------------------------------------------- the blow that opens one --

  /*
    WHICH BLOW OPENS A WOUND. Patrick's answer on #1383, 4 October:

      a cut    an unblocked power or sneak attack with a blade or an axe, or
               an arrow or a bolt that lands, when it takes a fifth of
               their most health or more (Patrick, 27 December 2026);
      a break  an unblocked power attack with a mace or a warhammer, the arm
               or the leg at even odds;
      a bite   an unblocked hit from an animal that bites: a wolf, a dog, a
               bear, a sabre cat, a skeever, a spider, a chaurus, a troll, a
               horker or a slaughterfish. It bleeds only when it takes a
               fifth of their most health, as a cut does.

    A bash is a shove with the shield or the hilt, and a spell is none of
    these. Held back until a bandage existed, because a cut only a mage could
    stop would kill anybody else in about a minute.

    WHAT THE WEAPON IS, off its record. The weapon type keyword Skyrim puts on
    every weapon (WeapTypeSword and the rest), read by its editor id so no form
    id is remembered here; failing that, the animation type, the first byte of
    DNAM. A bow and a crossbow are told by the animation type alone, the way
    the perks block tells them. The animation type cannot tell a battleaxe
    from a warhammer, which swing alike, so without a keyword that one opens
    nothing.

    WHICH ANIMALS BITE is the warrior block's own lines of races by animal
    (WARRIOR_KILL), so a wolf here is the same races a wolf is there, and the
    race is the one the engine says the body has (raceEdidOf).

    MEASURED, NOT ASSUMED. OnHit is raised before the engine works the damage
    out, and a hit the engine then throws away raised it all the same. So
    health is read at the event and again on the next turn, the way the perks
    and the maneuvers measure a blow, and only a blow that took health and
    left the person standing opens a wound. A blow that killed is the death.
  */
  var BITERS = ['wolf', 'dog', 'bear', 'sabre cat', 'skeever', 'spider', 'chaurus', 'troll',
                'horker', 'slaughterfish'];
  var WEAPON_TYPES = {
    WeapTypeSword: 'blade', WeapTypeGreatsword: 'blade', WeapTypeDagger: 'blade',
    WeapTypeWarAxe: 'axe', WeapTypeBattleaxe: 'axe',
    WeapTypeMace: 'blunt', WeapTypeWarhammer: 'blunt'
  };
  // DNAM's animation type: 1 sword, 2 dagger, 3 war axe, 4 mace, 5 two handed
  // sword, 7 bow, 9 crossbow. 6, the two handed axe, is a battleaxe or a hammer.
  var BY_ANIM = { 1: 'blade', 2: 'blade', 3: 'axe', 4: 'blunt', 5: 'blade', 7: 'bow', 9: 'bow' };
  var weaponKinds = {};
  var biterRaces = null;

  function recordOf(id) {
    try { return mp.lookupEspmRecordById(id) || null; } catch (e) { return null; }
  }
  function fieldOf(res, type) {
    var fields = (res && res.record && res.record.fields) || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] && String(fields[i].type) === type) { return fields[i].data || []; }
    }
    return null;
  }
  function textOf(v) {
    if (typeof v === 'string') { return v; }
    var out = '';
    for (var i = 0; v && i < v.length && v[i]; i++) { out += String.fromCharCode(v[i]); }
    return out;
  }
  function editorIdOf(res) {
    var e = (res && res.record) ? textOf(res.record.editorId) : '';
    return e || textOf(fieldOf(res, 'EDID'));
  }

  /* What landed it: 'blade', 'axe', 'blunt', 'bow', 'spell', or '' for a
     fist, a claw or anything else. Asked once per base. */
  function weaponKind(id) {
    if (!id) { return ''; }
    if (has(weaponKinds, id)) { return weaponKinds[id]; }
    var kind = '';
    var res = recordOf(id);
    var type = (res && res.record) ? String(res.record.type || '') : '';
    if (type === 'SPEL') { kind = 'spell'; }
    if (type === 'WEAP') {
      var dnam = fieldOf(res, 'DNAM');
      var anim = (dnam && dnam.length) ? Number(dnam[0]) : -1;
      if (anim === 7 || anim === 9) { kind = 'bow'; }
      var kw = fieldOf(res, 'KWDA') || [];
      for (var k = 0; !kind && k + 4 <= kw.length; k += 4) {
        var local = (kw[k] | (kw[k + 1] << 8) | (kw[k + 2] << 16)) + kw[k + 3] * 0x1000000;
        var global = local;
        try {
          if (typeof res.toGlobalRecordId === 'function') { global = Number(res.toGlobalRecordId(local)) || local; }
        } catch (e) { global = local; }
        var word = editorIdOf(recordOf(global));
        if (has(WEAPON_TYPES, word)) { kind = WEAPON_TYPES[word]; }
      }
      if (!kind && has(BY_ANIM, anim)) { kind = BY_ANIM[anim]; }
    }
    weaponKinds[id] = kind;
    return kind;
  }

  /* The races that bite, lower case, by the warrior block's lines. */
  function bitingRaces() {
    if (biterRaces) { return biterRaces; }
    var out = {};
    var rows = (typeof WARRIOR_KILL !== 'undefined' && WARRIOR_KILL)
      ? WARRIOR_KILL.kinds.concat(WARRIOR_KILL.unnamed) : [];
    for (var i = 0; i < rows.length; i++) {
      if (BITERS.indexOf(rows[i][0]) === -1) { continue; }
      for (var j = 0; j < rows[i][2].length; j++) { out[String(rows[i][2][j]).toLowerCase()] = rows[i][0]; }
    }
    biterRaces = out;
    return out;
  }

  function idOfForm(v) {
    if (typeof v === 'number') { return v; }
    if (v && v.desc) {
      try { return Number(mp.getIdFromDesc(String(v.desc))) || 0; } catch (e) { return 0; }
    }
    return 0;
  }

  /* 'cut', 'break', 'bite', or '' when this hit opens nothing. */
  function woundFrom(aggressorId, sourceId, power, sneak, bash, blocked) {
    if (blocked || bash) { return ''; }
    var kind = weaponKind(sourceId);
    if (kind === 'bow') { return 'cut'; }
    if (kind === 'blade' || kind === 'axe') { return (power || sneak) ? 'cut' : ''; }
    if (kind === 'blunt') { return power ? 'break' : ''; }
    if (kind === 'spell') { return ''; }
    var race = '';
    try { race = (typeof raceEdidOf === 'function') ? String(raceEdidOf(aggressorId) || '') : ''; } catch (e) { race = ''; }
    return (race && has(bitingRaces(), race.toLowerCase())) ? 'bite' : '';
  }

  function healthOf(id) {
    try {
      var p = mp.get(id, 'percentages');
      return p ? Number(p.health) : -1;
    } catch (e) { return -1; }
  }

  var blows = [];
  var blowsQueued = false;

  /* A hit, heard from onPapyrusEvent:OnHit: does it open a wound. */
  function blow(targetId, aggressor, source, projectile, power, sneak, bash, blocked) {
    var target = Number(targetId) || 0;
    if (!target || !personal(target)) { return; }
    /*
      Somebody down takes no new wound (#7705). A blow on them does not kill
      them (goDown), and a cut it opened bled them back down seconds after
      they were helped up: on main on 27 Nov one person down took three cuts
      in a minute.
    */
    if (read(target).down) { return; }
    var by = idOfForm(aggressor);
    if (!by || by === target) { return; }
    var k = woundFrom(by, idOfForm(source), !!power, !!sneak, !!bash, !!blocked);
    // What a world event's sick leave in a blow, measured like a wound (#10494).
    var plague = g.__thornswoodPlague ? g.__thornswoodPlague.inBlow(by) : 0;
    if (!k && !plague) { return; }
    var before = healthOf(target);
    if (!(before > 0)) { return; }
    blows.push({ target: target, k: k, before: before, plague: plague });
    if (!blowsQueued) {
      blowsQueued = true;
      setTimeout(guard('hurtBlows', landed), 0);
    }
  }

  /* The next turn: each blow that took health and left them standing opens its wound. */
  function landed() {
    blowsQueued = false;
    var all = blows;
    blows = [];
    var now = Date.now();
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      var dead = true;
      try { dead = !!mp.get(b.target, 'isDead'); } catch (e) { dead = true; }
      var after = healthOf(b.target);
      if (dead || !(after > 0) || !(after < b.before)) { continue; }
      if (b.plague) { infect(b.target, b.plague); }
      if (!b.k) { continue; }
      // In hundredths of a percent, so a blow of just a fifth counts.
      var deep = Math.round((b.before - after) * 10000) >= HURT.bleed.deep * 10000;
      if (b.k === 'cut' && !deep) { continue; }
      var limb = (b.k === 'break') ? (Math.random() < 0.5 ? 'arm' : 'leg') : '';
      var line = wound(b.target, b.k, limb, now, !deep);
      if (line) { hlog(b.target.toString(16), 'took a', b.k, limb, 'from a blow'); }
      tell(b.target, line);
    }
  }

  // --------------------------------------------------------- the cures --

  /* Rilm's Cure is a self cast. The engine can remove disease spells, but
     only this block can clear the sickness kept in the character record. */
  function cureFromSpell(actorId, spell) {
    var desc = (spell && typeof spell === 'object') ? String(spell.desc || '') : String(spell || '');
    var plugin = 'Odin - Skyrim Magic Overhaul.esp';
    var tomes = g.__thornswoodTomes;
    if (!desc.endsWith(':' + plugin) || !tomes) { return false; }
    var cure = tomes.tomeSpell(idOf('261206:' + plugin));
    if (!cure || desc !== cure.desc) { return false; }
    if (!personal(actorId)) { return true; }

    var rec = read(actorId);
    var now = Date.now();
    var shown = false;
    var expired = rec.ills.filter(function (ill) {
      if (runOut(ill, now)) { return true; }
      if (stageOf(ill, now) !== 'caught') { shown = true; }
      return false;
    });
    if (expired.length === rec.ills.length) { return true; }
    rec.ills = expired;
    if (write(actorId, rec)) {
      redraw(actorId);
      if (shown) { tell(actorId, "Rilm's Cure clears your sickness."); }
    }
    return true;
  }

  /* The one furthest along, then the oldest. Answers it, or null. */
  function cureOne(rec, now) {
    var best = -1, bestStage = -1;
    for (var i = 0; i < rec.ills.length; i++) {
      var st = ['caught', 'ill', 'bad'].indexOf(stageOf(rec.ills[i], now));
      if (st > bestStage || (st === bestStage && rec.ills[i].at < rec.ills[best].at)) { best = i; bestStage = st; }
    }
    if (best < 0) { return null; }
    return { ill: rec.ills.splice(best, 1)[0], shown: bestStage > 0 };
  }

  /*
    SOMETHING DRUNK FROM THE PACK (mp.onEatItem, below). A healing potion
    stands somebody down back up (#4607), and so does one they brewed at a
    lab (#6407). A potion of cure disease clears one ordinary disease.
    Either is still the thirst sip, which the needs block gives from the
    same event (eaten). Answers a line, or ''.
  */
  function swallowed(actorId, baseId) {
    baseId = Number(baseId) || 0;
    var brew = baseId >= RUNTIME ? brewOf(read(actorId), baseId) : null;
    var heals = brew ? brew.heal : healsHealth(baseId);
    if (heals && isRisen(actorId)) { return 'It burns you.'; }
    if (heals) { standUp(actorId, brew ? 'a brewed healing potion' : 'a healing potion'); }
    return cureSwallowed(actorId, baseId);
  }

  function cureSwallowed(actorId, baseId) {
    var cure = false;
    for (var i = 0; i < CURE_DISEASE.length; i++) {
      var id = 0;
      try { id = idOf(CURE_DISEASE[i]); } catch (e) { id = 0; }
      if (id && id === baseId) { cure = true; }
    }
    var rec = read(actorId);
    // A bottle of cure disease somebody brewed (brewed, below).
    var bottle = (!cure && baseId >= RUNTIME) ? brewOf(rec, baseId) : null;
    var brew = !!bottle && bottle.cure;
    if (!cure && !brew) { return ''; }
    var gone = cureOne(rec, Date.now());
    if (!gone) { return ''; }
    write(actorId, rec);
    redraw(actorId);
    hlog(actorId.toString(16), 'cured of', DISEASE[gone.ill.k].name, brew ? 'by a brewed potion' : 'by a potion');
    return gone.shown ? ('The ' + DISEASE[gone.ill.k].name + ' is gone.') : '';
  }

  /*
    A BREW AT A LAB, from the alchemy gate (recipelessCraft), with the magic
    effects the engine worked out from the ingredients. Remembers baseId as
    a bottle that cures when the brew carries CURE_DISEASE_EFFECT and as one
    that heals when it carries a restore health effect (restoresHealth), and
    forgets it when it carries neither, because a runtime id is the brewing
    client's and the same number can be handed out again for another brew
    after a relog. Answers whether this brew cures.
  */
  function brewed(actorId, baseId, effects) {
    baseId = Number(baseId) || 0;
    if (baseId < RUNTIME || !Array.isArray(effects)) { return false; }
    var cureEffect = 0;
    try { cureEffect = idOf(CURE_DISEASE_EFFECT); } catch (e) { cureEffect = 0; }
    var cures = false, heals = false;
    for (var i = 0; i < effects.length; i++) {
      var effect = Number(effects[i]) || 0;
      if (cureEffect && effect === cureEffect) { cures = true; }
      if (restoresHealth(effect)) { heals = true; }
    }
    var rec = read(actorId);
    var old = brewOf(rec, baseId);
    if (!old && !cures && !heals) { return false; }
    if (old) { rec.brews.splice(rec.brews.indexOf(old), 1); }
    if (cures || heals) {
      rec.brews.push({ id: baseId, cure: cures, heal: heals });
      while (rec.brews.length > BREWS_MOST) { rec.brews.shift(); }
    }
    write(actorId, rec);
    return cures;
  }

  /*
    A COOKED MEAL THAT GUARDS AGAINST DISEASE (MEAL_GUARD). feast is true for
    a feast. The latest meal's help is the one that counts: a cooked meal's
    help is "one of these, not all of them". minutes, when given, is how long
    it lasts instead of the row's: a fine dish's 30 (#2906). Answers true.
  */
  function guarded(actorId, feast, minutes) {
    var row = feast ? MEAL_GUARD.feast : MEAL_GUARD.cooked;
    var lasts = Number(minutes) > 0 ? Number(minutes) : row.min;
    var rec = read(actorId);
    rec.guard = { until: Date.now() + lasts * MIN, mult: row.mult };
    write(actorId, rec);
    return true;
  }

  /*
    THE GUARD TAKEN OFF (#2682). The latest meal's help is the one that
    counts, so a later meal's warmth or stamina replaces the guard. The 20
    minutes is rec.guard.until, which chanceFor compares against; there is no
    timer to stop. True when a guard was on the record and is now gone; false
    when there was none, and then nothing is written.
  */
  function unguarded(actorId) {
    var rec = read(actorId);
    if (!rec.guard) { return false; }
    rec.guard = null;
    write(actorId, rec);
    return true;
  }

  /*
    THE TEMPLE RITE: a shrine pressed inside one of the temples the wake uses
    (the stuck block's TEMPLES, the same cells). injury.md and disease.md: a
    temple sets breaks, clears a crooked heal and clears ordinary disease, and
    does not clear an agreed loss. A wayside shrine is a blessing only
    (Patrick's answer on #1383, 4 October). Answers a line, or ''.
  */
  function inTemple(actorId) {
    var cell = '';
    try { cell = String(mp.get(actorId, 'worldOrCellDesc') || '').toLowerCase(); } catch (e) { return false; }
    var S = g.__thornswoodStuck;
    var list = (S && S.TEMPLES) || [];
    for (var i = 0; i < list.length; i++) {
      if (cell && String(list[i].desc || '').toLowerCase() === cell) { return true; }
    }
    return false;
  }

  function rite(actorId) {
    return inTemple(actorId) ? bless(actorId) : '';
  }
  // The same by somebody who has it from a temple, wherever they stand (event-rules.ts).
  function bless(actorId) {
    var rec = read(actorId);
    var did = [];
    if (rec.ills.length) { rec.ills = []; did.push('the sickness'); }
    var set = false;
    for (var i = 0; i < rec.wounds.length; i++) {
      if (rec.wounds[i].k === 'break' && !rec.wounds[i].set) { rec.wounds[i].set = Date.now(); set = true; }
    }
    if (set) { did.push('the break'); }
    if (rec.crooked.arm || rec.crooked.leg) { rec.crooked = {}; did.push('the crooked bone'); }
    // While there is a plague, the rite keeps it off for a while too (#10494).
    var warded = !plagueOver();
    if (warded) { rec.ward = Date.now() + PLAGUE.ward * MIN; }
    if (!did.length && !warded) { return ''; }
    write(actorId, rec);
    redraw(actorId);
    hlog(actorId.toString(16), 'had the temple rite:', did.concat(warded ? 'a ward against the plague' : []).join(', '));
    return [did.length ? 'The temple sees to ' + did.join(' and ') + '.' : '',
      warded ? 'Its blessing keeps the plague off you for ' + PLAGUE.ward + ' minutes.' : ''].filter(function (s) { return !!s; }).join(' ');
  }

  /*
    EXPOSED, for the meal and drink work (#1382): somebody ate raw meat or
    fish ('food', 'raw'), ate at 90 hunger or above ('food', 'full'), or drank
    from a source with a risk ('fouled', 'marsh' and the rest of EXPOSED). The
    chance is EXPOSED's. Answers whether it took, which is not something to
    tell them: a disease in its caught window does not show.
  */
  function exposed(actorId, kind, source) {
    var row = has(EXPOSED, kind) ? EXPOSED[kind] : null;
    if (!row || !has(row, source)) { return false; }
    var rec = read(actorId);
    var took = catchIll(actorId, rec, kind, row[source], Date.now());
    if (took) { write(actorId, rec); }
    return took;
  }

  /*
    THE BENCH. disease.md: while a disease is bad, crafting is refused.
    injury.md: a broken arm, and a missing hand for good, refuse crafting that
    needs both hands. Answers the refusal, or ''. workbenchId is the bench
    reference the craft was made at. Asked only through unfitToMake (#1733),
    the gate every way of making something asks: a bench's own menu, a key
    cut at a forge and a kiln burned by pressing it.
  */
  function craftRefusal(actorId, workbenchId) {
    var rec = read(actorId);
    var now = Date.now();
    for (var i = 0; i < rec.ills.length; i++) {
      if (stageOf(rec.ills[i], now) === 'bad') {
        return 'You are too sick to work: the ' + DISEASE[rec.ills[i].k].name +
               ' is bad. A potion of cure disease or a temple shrine clears it.';
      }
    }
    var arm = false;
    for (var j = 0; j < rec.wounds.length; j++) {
      if (rec.wounds[j].k === 'break' && rec.wounds[j].limb === 'arm') { arm = true; }
    }
    if (!arm && !rec.agreed.hand) { return ''; }
    var kw = '';
    try {
      var base = mp.get(workbenchId, 'baseDesc');
      kw = (typeof BENCH_BY_BASE !== 'undefined' && has(BENCH_BY_BASE, base)) ? BENCH_BY_BASE[base] : '';
    } catch (e) { kw = ''; }
    if (!kw || !has(TWO_HANDS, kw)) { return ''; }
    return rec.agreed.hand
      ? ('Work at ' + TWO_HANDS[kw] + ' takes two hands, and you have one.')
      : ('Work at ' + TWO_HANDS[kw] + ' takes two hands, and your arm is broken.');
  }

  /*
    A DEATH. The temple's wake clears the cuts, bites and burns, and keeps
    the breaks, the crooked heals and every disease (Patrick's answer B on
    #6616, 27 November; death.md). Before it the record kept every wound,
    and somebody woke with the same row of open cuts each time they died.
    Nothing left bleeds: the cuts and bites are gone, and a cut still
    bleeding in the temple would kill again before anybody could reach it
    (Patrick's answer on #1383, 4 October). The fire goes out with the body.
  */
  function died(actorId) {
    delete fires[actorId];
    var needs = g.__thornswoodNeeds;
    if (needs && needs.clearBurning) { needs.clearBurning(actorId); }
    var rec = read(actorId);
    var kept = [];
    for (var i = 0; i < rec.wounds.length; i++) {
      if (rec.wounds[i].k === 'break') { rec.wounds[i].bleed = false; kept.push(rec.wounds[i]); }
    }
    var any = kept.length !== rec.wounds.length;
    rec.wounds = kept;
    // Down ends with the death (#4607): the wake is the temple's. Their machine
    // is told by what it was last sent, because the wake's own death has
    // already taken the down off the record (wake, below).
    var wasDown = !!rec.down || rec.wake;
    if (wasDown) { rec.down = null; rec.wake = false; any = true; }
    if (any) { write(actorId, rec); }
    var shown = null;
    try { shown = mp.get(actorId, DOWN_PROPERTY); } catch (e) { shown = null; }
    if (wasDown || (shown && shown.down)) { showDown(actorId, false); closeTreat(actorId); }
  }

  // -------------------------------------------------------- going down --

  function profileOf(id) {
    try { return Math.max(0, Number(mp.get(id, 'profileId')) || 0); } catch (e) { return 0; }
  }

  /*
    WHAT THE DOWN PERSON'S MACHINE IS SENT, and anybody near them: whether
    they are down. at moves on every change, so the script acts once a change.
  */
  function showDown(actorId, down) {
    return sendDown(actorId, { down: !!down, at: Date.now(), actorId: actorId });
  }
  function sendDown(actorId, shown) {
    var d = shown.down ? read(actorId) : null;
    if (d) { shown.clock = clockOf(d); shown.ko = !!(d.down && d.down.ko); }
    try { mp.set(actorId, DOWN_PROPERTY, shown); return true; }
    catch (e) { hlog('could not send down to', actorId.toString(16) + ':', e); return false; }
  }
  /*
    The clock on the down screen: the milliseconds left out of how many, and
    who holds it when staff do. n names this reading, so their machine starts
    counting from it once.
  */
  function clockOf(rec) {
    var d = rec.down;
    if (!d) { return null; }
    var now = Date.now();
    return { n: now, left: d.held ? d.left : Math.max(0, d.until - now), of: d.ko ? DOWN.ko.seconds * 1000 : Math.round(DOWN.minutes * MIN), heldBy: d.held ? d.heldBy : '' };
  }
  /* The clock was held or let run: the same down, so at stays and nobody goes down twice. */
  function showClock(actorId) {
    var shown = null;
    try { shown = mp.get(actorId, DOWN_PROPERTY); } catch (e) { shown = null; }
    if (shown && shown.down) { sendDown(actorId, { down: true, at: shown.at, actorId: actorId }); }
  }

  // An owner with no value would leave the previous character's controls held.
  function cameIn(actorId) {
    showDown(actorId, !!read(actorId).down);
  }

  // What this death would be, by a yes they gave (event-for-good.ts): 'ends', 'rises' or ''.
  function fateOf(actorId) { var e = g.__thornswoodEventForGood; return e && e.fate ? e.fate(actorId) : ''; }
  /*
    ASKED BY mp.onDying (event-handlers.ts), after Cheat Death: this person's
    health is about to reach nothing. Answers the share of their most the
    engine keeps them at, or 0 to let the death through.

      somebody who is not a person   0: an animal, a bandit or a guard dies.
      wake set                       0, once: DOWN.minutes ran out (wake,
                                     below), and this is that death.
      risen as one of the dead       0: they are ashes (risen.ts).
      already down                   DOWN.keep, and the clock is not moved: a
                                     blow on somebody down does not kill them.
                                     A death needs a yes (death.md).
      a person's fist did it         knocked out, for DOWN.ko.seconds.
      anybody else                   down now, for DOWN.minutes.

    by is the profile of whoever's blow it was, 0 for the world's (a fall, a
    fire, a bleed): death.md asks the question only when it was a person.
    A record that cannot be written lets the death through, because a down
    nothing remembers could never end.
  */
  function goDown(actorId, killerId) {
    if (!personal(actorId)) { return 0; }
    var rec = read(actorId);
    if (rec.wake) {
      rec.wake = false;
      write(actorId, rec);
      hlog(actorId.toString(16), 'lets the death through, and wakes at the temple');
      return 0;
    }
    if (isRisen(actorId)) { return 0; }
    if (rec.down) { return DOWN.keep; }
    var now = Date.now();
    var by = (killerId && killerId !== actorId) ? profileOf(killerId) : 0;
    var blows = g.__thornswoodBlows;
    var ko = !!(by && blows && blows.byFists(actorId, killerId));
    rec.down = { at: now, until: now + (ko ? DOWN.ko.seconds * 1000 : Math.round(DOWN.minutes * MIN)),
                 by: by, byName: by ? nameOf(killerId) : '' };
    if (ko) { rec.down.ko = true; }
    if (!write(actorId, rec)) { return 0; }
    var trade = g.__thornswoodTrade;
    if (trade && trade.interrupted) { trade.interrupted(actorId); }
    showDown(actorId, true);
    redraw(actorId);
    if (ko) {
      hlog(actorId.toString(16), 'knocked out by profile', by);
      tell(actorId, 'You are knocked out. You get up by yourself in ' + DOWN.ko.seconds + ' seconds.');
      return DOWN.keep;
    }
    hlog(actorId.toString(16), 'went down', by ? ('to profile ' + by) : 'to the world');
    tell(actorId, 'You are down. You can talk and crawl, but not stand, fight or cast. Somebody near you can help you up, ' +
                  'or you can drink a healing potion. If nobody comes in ' + downFor() +
                  (fateOf(actorId) === 'ends' ? ', your character dies for good. Give up, on your wounds, ends it now.'
                 : fateOf(actorId) === 'rises' ? ', you rise as one of the dead, and are gone for good when this is over. Give up, on your wounds, does it now.'
                                    : ', you wake at the temple. Give up, on your wounds, takes you there now.'));
    // Their own panel, with Give up and the time left (#7705).
    showTreat(actorId, viewFor(actorId, actorId, ''));
    // A person put them down: this minute is when the question is asked
    // (death.md), so staff in the world are told now (#6409).
    var sd = g.__thornswoodStaffDown;
    if (by && sd && sd.putDown) {
      try { sd.putDown(actorId, killerId); } catch (e) { hlog('telling staff of a down threw:', e); }
    }
    return DOWN.keep;
  }

  /*
    STAFF HOLD THE CLOCK while the question is asked (#6409, death.md: "If
    another person did it, that minute is when the question is asked"). The
    time left is kept on the down and the tick passes a held clock by; runDown
    starts it again from what it had. Their own panel says the clock is held,
    and who holds it. Answers { ok, left } or { why }.
  */
  function holdDown(actorId, by) {
    var rec = read(actorId);
    if (!rec.down) { return { why: 'They are not down.' }; }
    if (rec.down.held) { return { why: 'Their clock is held already' + (rec.down.heldBy ? ', by ' + rec.down.heldBy : '') + '.' }; }
    rec.down.held = true;
    rec.down.left = Math.max(0, rec.down.until - Date.now());
    rec.down.heldBy = String(by || 'staff').replace(/[<>&"]/g, '').slice(0, 60);
    if (!write(actorId, rec)) { return { why: 'The wound record could not be written, so nothing changed.' }; }
    showClock(actorId);
    showTreat(actorId, viewFor(actorId, actorId, ''));
    hlog(actorId.toString(16), 'down: the clock is held by', rec.down.heldBy, 'with', Math.round(rec.down.left / 1000), 's left');
    return { ok: true, left: rec.down.left };
  }
  function runDown(actorId) {
    var rec = read(actorId);
    if (!rec.down) { return { why: 'They are not down.' }; }
    if (!rec.down.held) { return { why: 'Their clock is running already.' }; }
    var left = rec.down.left;
    rec.down.until = Date.now() + left;
    delete rec.down.held; delete rec.down.left; delete rec.down.heldBy;
    if (!write(actorId, rec)) { return { why: 'The wound record could not be written, so nothing changed.' }; }
    showClock(actorId);
    showTreat(actorId, viewFor(actorId, actorId, ''));
    hlog(actorId.toString(16), 'down: the clock runs again with', Math.round(left / 1000), 's left');
    return { ok: true, left: left };
  }

  // The native setter can return without applying a write during respawn.
  // Keep the countdown and controls held until the health readback agrees.
  function stabilize(actorId, share) {
    var least = share || DOWN.stable;
    try {
      if (mp.get(actorId, 'isDead') !== false) { return false; }
      var p = mp.get(actorId, 'percentages');
      if (!p || typeof p !== 'object') { throw new Error('vitals unavailable'); }
      mp.set(actorId, 'percentages', { health: Math.max(num(p.health, 0), least),
                                       magicka: num(p.magicka, 0), stamina: num(p.stamina, 0) });
      var confirmed = mp.get(actorId, 'percentages');
      if (mp.get(actorId, 'isDead') === false && confirmed && confirmed.health >= least - 0.0001) { return true; }
      throw new Error('health was not restored');
    } catch (e) {
      hlog('could not stand', actorId.toString(16), 'up:', e);
      return false;
    }
  }

  function rise(actorId, how) {
    showDown(actorId, false);
    closeTreat(actorId);
    hlog(actorId.toString(16), 'is back up:', how);
  }

  /* Stood up by a healing spell or a potion, or come to after a brawl, at
     that share of their most (DOWN.stable when none is given). Answers
     whether they stand. Nobody is told: they are up, and their health bar
     says how hurt they are (#10733). */
  function standUp(actorId, how, share) {
    var rec = read(actorId);
    if (!rec.down || !stabilize(actorId, share)) { return false; }
    rec.down = null;
    if (!write(actorId, rec)) { return false; }
    redraw(actorId);
    rise(actorId, how);
    return true;
  }

  /*
    THE CLOCK RAN OUT with nobody standing them up: the death goes through.
    wake tells goDown to let the next one go, and health written to nothing
    is that death, through the engine's own onDying and onDeath, so the wake
    is the temple's with the breaks and diseases they had (died, above). A write the
    engine refuses puts the down back, so the record never says less than
    the truth.
  */
  function wake(actorId, why) {
    var rec = read(actorId);
    if (!rec.down) { return false; }
    hlog(actorId.toString(16), (why || ('was not stood up in ' + downFor())) + ':', 'the death goes through');
    var p = null;
    try { p = mp.get(actorId, 'percentages'); } catch (e) { p = null; }
    if (!p || typeof p !== 'object') {
      hlog('could not read the health of', actorId.toString(16), 'for the wake');
      return false;
    }
    var down = rec.down;
    rec.down = null;
    rec.wake = true;
    if (!write(actorId, rec)) { return false; }
    try {
      mp.set(actorId, 'percentages', { health: 0, magicka: num(p.magicka, 0), stamina: num(p.stamina, 0) });
      // A write the engine takes but keeps them alive through (god mode
      // keeps health, #9000) is no death either. Until 13 Dec 2026 this
      // said the wake had happened: the record held neither a down nor a
      // death while their own machine still held them down, and everybody
      // else saw them standing (#8992).
      // They are alive and the down is over, so they are stood up where
      // they are, with the health the engine kept.
      if (mp.get(actorId, 'isDead') !== true) {
        rec.wake = false;
        write(actorId, rec);
        redraw(actorId);
        rise(actorId, 'the engine kept them alive through the wake');
        return false;
      }
      return true;
    } catch (e) {
      hlog('could not let the death of', actorId.toString(16), 'through:', e);
      rec.down = down;
      rec.wake = false;
      write(actorId, rec);
      return false;
    }
  }

  /*
    THE CLOCK RAN OUT ON SOMEBODY WHO DROPPED OUT, where a death is for good
    (event-crash-prayer.ts, which says it to the event). They are not in the
    world for the engine's own death, so what a death does to the body is
    done here, and they are not left at a downed person's health.
  */
  function fellAway(actorId) {
    died(actorId);
    stabilize(actorId);
  }

  /*
    STAFF /HEAL (staff-heal.ts, #6733, #7705). The bars alone were all it
    filled: somebody down stayed down, held from fighting, and the clock still
    let their death through a minute later at full health; their cuts kept
    bleeding and their diseases kept running. So the heal is the whole body
    here: up from down, every cut, bite, burn and break gone, a crooked heal
    put right, every disease and a hangover ended, and the fire out. An agreed
    loss (a hand, an eye, a scar) stays: it is a decision, not a wound.
    Answers { ok, did: [what it cleared] } or { ok: false, why }. The caller
    confirms the restored bars before asking to clear the down.
  */
  function staffHeal(actorId) {
    var rec = read(actorId);
    var did = [];
    if (rec.down || rec.wake) { did.push('the down'); }
    if (rec.wounds.length) { did.push('the wounds'); }
    if (rec.crooked.arm || rec.crooked.leg) { did.push('the crooked bone'); }
    if (rec.ills.length) { did.push('the sickness'); }
    // A wake not yet through (rec.wake) is a body still held down on their
    // own machine, so it is stood up too (#8992: staff healed somebody whose
    // wake god mode had refused, and they stayed held down at full health).
    var wasDown = !!rec.down || !!rec.wake;
    if (did.length) {
      rec.down = null; rec.wake = false;
      rec.wounds = []; rec.crooked = {}; rec.ills = [];
      if (!write(actorId, rec)) { return { ok: false, why: 'The wound record could not be written.' }; }
    }
    delete fires[actorId];
    var needs = g.__thornswoodNeeds;
    try { if (needs && needs.clearBurning) { needs.clearBurning(actorId); } } catch (e) { hlog('heal: the fire threw:', e); }
    try { if (needs && needs.soberUp && needs.soberUp(actorId)) { did.push('the hangover'); } }
    catch (e) { hlog('heal: the hangover threw:', e); }
    if (wasDown) { showDown(actorId, false); closeTreat(actorId); }
    if (did.length) {
      redraw(actorId);
      hlog(actorId.toString(16), 'healed by staff:', did.join(', '));
    }
    return { ok: true, did: did };
  }

  /*
    WHETHER A DRINK HEALS: a potion record (ALCH without the food flag, ENIT's
    second word, bit 2) with a restore health effect (restoresHealth). Asked
    once per record. A potion brewed at a lab has no record: the record
    remembers what it does instead (brewed, above), and swallowed() asks
    that for a runtime id.
  */
  var healsSeen = {};
  function healsHealth(baseId) {
    baseId = Number(baseId) || 0;
    if (!baseId || baseId >= RUNTIME) { return false; }
    if (has(healsSeen, baseId)) { return healsSeen[baseId]; }
    var heals = false;
    var res = recordOf(baseId);
    if (res && res.record && String(res.record.type || '') === 'ALCH') {
      var enit = fieldOf(res, 'ENIT');
      var flags = (enit && enit.length >= 8) ? (enit[4] | (enit[5] << 8) | (enit[6] << 16)) + enit[7] * 0x1000000 : 0;
      var fields = res.record.fields || [];
      for (var i = 0; !(flags & 2) && !heals && i < fields.length; i++) {
        if (!fields[i] || String(fields[i].type) !== 'EFID') { continue; }
        var d = fields[i].data || [];
        if (d.length < 4) { continue; }
        var local = (d[0] | (d[1] << 8) | (d[2] << 16)) + d[3] * 0x1000000;
        var global = local;
        try {
          if (typeof res.toGlobalRecordId === 'function') { global = Number(res.toGlobalRecordId(local)) || local; }
        } catch (e) { global = local; }
        if (restoresHealth(global)) { heals = true; }
      }
    }
    healsSeen[baseId] = heals;
    return heals;
  }

  /*
    WHETHER A MAGIC EFFECT RESTORES HEALTH: the AlchRestoreHealth family,
    named by editor id the way Build-IngredientTable.js names them. Both a
    potion record's effects (healsHealth) and a brew's (brewed) are asked.
  */
  var restoresSeen = {};
  function restoresHealth(effectId) {
    effectId = Number(effectId) || 0;
    if (!effectId) { return false; }
    if (!has(restoresSeen, effectId)) {
      restoresSeen[effectId] = editorIdOf(recordOf(effectId)).indexOf('AlchRestoreHealth') === 0;
    }
    return restoresSeen[effectId];
  }

  /*
    THE SCAR, the line other people are told when they look at you
    (injury.md). The social block puts it on the look prompt.
  */
  function scarOf(actorId) {
    var rec = read(actorId);
    return rec.agreed.scar ? rec.agreed.scar.text : '';
  }

  // ------------------------------------------------------ the treatments --

  /*
    WHAT TREATS A WOUND, AND WHO MAKES IT. injury.md, who treats what, and
    Patrick's answers on #1383, 4 October:

      torn cloth   anybody, and no item: a bleed from 2 a second to 1. It does
                   not change the fever chance.
      a bandage    a Haberdasher's, at the loom, used by anybody: stops a bleed,
                   and wound fever is 10% instead of 40%.
      a splint     a Woodwright's, at the kiln: holds a break. An expert healing
                   spell sets only a break that is splinted.
      a poultice   a Physicker's, novice, at the alchemy lab: wound fever 5%.
      a remedy     a Physicker's, advanced, at the alchemy lab: closes a cut the
                   way a bandage does, and clears one ordinary disease, wound
                   fever first (disease.md: "the better answer to wound fever").
      setting      a physicker, no item: sets a break, and its 3 days start. A
                   master physicker also clears a crooked heal.

    The four items are MISC records in Thornswood-Content.esp
    (scripts/mods/Add-ContentRecords.py). Skyrim's inventory cannot use a MISC,
    so they are used the way a repair kit is (#1384): in the inventory a key
    opens a panel of your wounds and what you can do for them, and on somebody
    hurt the look prompt's key opens the same panel for them. Its buttons send
    /treat, and nobody types it.

    NOTHING IS TAKEN UNLESS IT HELPS. Each treatment first finds the wound it
    would help, and a refusal leaves the item in the pack.
  */
  var TREAT = {
    bandage:  { name: 'Bandage', item: '154c0:Thornswood-Content.esp',
                maker: 'A Haberdasher makes them at a loom.' },
    splint:   { name: 'Splint', item: '154c1:Thornswood-Content.esp',
                maker: 'A Woodwright makes them at a kiln.' },
    poultice: { name: 'Poultice', item: '154c2:Thornswood-Content.esp',
                maker: 'A Physicker makes them at an alchemy lab.' },
    remedy:   { name: 'Physicker\'s Remedy', item: '154c3:Thornswood-Content.esp',
                maker: 'A Physicker makes them at an alchemy lab, from advanced.' }
  };
  // The panel's rows, in order, and what each is called.
  var TREAT_ROWS = [
    ['cloth', 'Torn cloth'], ['bandage', 'Bandage'], ['splint', 'Splint'],
    ['poultice', 'Poultice'], ['remedy', 'Physicker\'s Remedy'], ['set', 'Set a bone']
  ];
  // About 4 metres. The look prompt offers only somebody under the
  // crosshair, and the server measures again when the line arrives.
  var TREAT_REACH = 300;
  // The panel's view, its owner's only (game/ui/thornswood-treat.js).
  var TREAT_VIEW_PROPERTY = 'thornswoodTreatView';

  function cutOrBite(w) { return w.k === 'cut' || w.k === 'bite'; }
  function badBurn(w) { return w.k === 'burn' && w.dealt >= HURT.burn.bad; }
  /* A bandage helps a bleed, and an open cut, bite or bad burn whose fever is still to roll. */
  function bandageHelps(w) {
    if (cutOrBite(w)) { return w.bleed || (!w.closed && !w.bandage && !w.rolled); }
    return badBurn(w) && !w.bandage && !w.rolled;
  }
  /* A poultice helps an open wound whose fever is still to roll. */
  function poulticeHelps(w) {
    return (cutOrBite(w) || badBurn(w)) && !w.closed && !w.poultice && !w.rolled;
  }
  /* The first wound test passes, taking one prefer also passes first. */
  function firstWound(rec, test, prefer) {
    var fallback = null;
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if (!test(w)) { continue; }
      if (!prefer || prefer(w)) { return w; }
      if (!fallback) { fallback = w; }
    }
    return fallback;
  }
  function wordFor(w) { return w.k === 'break' ? 'broken ' + w.limb : w.k; }

  /* Whether anybody could tend anything on this record. */
  function needsCare(rec) {
    // Somebody down is the first thing anybody near could tend (#4607).
    if (rec.down) { return true; }
    for (var i = 0; i < rec.wounds.length; i++) {
      var w = rec.wounds[i];
      if (bandageHelps(w) || poulticeHelps(w) || (w.k === 'break' && !w.set)) { return true; }
    }
    if (rec.crooked.arm || rec.crooked.leg) { return true; }
    var now = Date.now();
    for (var j = 0; j < rec.ills.length; j++) {
      if (stageOf(rec.ills[j], now) !== 'caught') { return true; }
    }
    return false;
  }
  function careOf(actorId) { return !deadNow(actorId) && (needsCare(read(actorId)) || hungOver(actorId)); }
  /*
    What the look prompt shows of somebody (social block, every pass): the
    scar they agreed to and whether they have something to tend, off one
    read of the record, where scarOf and careOf read it once each (#5283).
  */
  function lookOf(actorId) {
    var rec = read(actorId);
    // down: the look prompt offers Open their pack to anybody (#9546).
    return { scar: rec.agreed.scar ? rec.agreed.scar.text : '', care: needsCare(rec) || hungOver(actorId), down: !!rec.down,
             why: whyOf(rec) };
  }
  /*
    WHY THEY NEED TENDING, as somebody looking at them can see it: down,
    bleeding, an open cut, a broken limb. A sickness is not something you see,
    so it is on the treatment panel alone. Each said once, the worst first.
  */
  function whyOf(rec) {
    var said = [];
    function add(words) { if (said.indexOf(words) < 0) { said.push(words); } }
    if (rec.down) { add(rec.down.ko ? 'Knocked out' : 'Down'); }
    var w = rec.wounds;
    if (w.some(function (x) { return x.bleed && !x.cloth && !x.slow; })) { add('Bleeding'); }
    else if (w.some(function (x) { return x.bleed; })) { add('Bleeding, slowed'); }
    w.forEach(function (x) { if (x.k === 'break') { add('Broken ' + x.limb + (x.set ? ', set' : '')); } });
    if (w.some(function (x) { return cutOrBite(x) && !x.bleed && !x.closed && !x.bandage; })) { add('Open cut'); }
    if (w.some(function (x) { return x.k === 'burn'; })) { add('Burned'); }
    return said.join(' · ');
  }
  /*
    A hangover is something to tend (#1382): a physicker's remedy ends it
    (docs/systems/drink.md), and the remedy is given from this panel, so the
    inventory's line and the look prompt's row are offered for it too. The
    needs block owns the hangover and says when it starts or ends (care).
  */
  function hungOver(actorId) {
    var needsH = g.__thornswoodNeeds;
    return !!(needsH && needsH.hungOver && needsH.hungOver(actorId));
  }
  /* The needs block's word that a hangover started or ended: care again. */
  function careChanged(actorId) { write(actorId, read(actorId)); }

  /* How many of one treatment the pack holds. */
  function carried(actorId, what) {
    if (!has(TREAT, what) || typeof packCount !== 'function') { return 0; }
    try { return Number(packCount(actorId, TREAT[what].item)) || 0; } catch (e) { return 0; }
  }

  function nameOf(actorId) {
    var soc = g.__thornswoodSocial;
    try { return (soc && soc.nameOfPerson) ? String(soc.nameOfPerson(actorId) || 'somebody') : 'somebody'; }
    catch (e) { return 'somebody'; }
  }

  /*
    Another person's name as the one reading it knows them (#7476, #10881): a friend
    by name, anybody else Stranger. The doer reads the person they tend, the
    one tended reads who tended them, and the panel's title is the doer's.
  */
  function seenBy(viewerId, actorId) {
    var soc = g.__thornswoodSocial;
    try { return (soc && soc.nameSeenBy) ? String(soc.nameSeenBy(viewerId, actorId) || 'Stranger') : 'Stranger'; }
    catch (e) { return 'Stranger'; }
  }

  function within(a, b) {
    try {
      var ca = String(mp.get(a, 'worldOrCellDesc') || '');
      var cb = String(mp.get(b, 'worldOrCellDesc') || '');
      if (!ca || ca !== cb) { return false; }
      var pa = mp.get(a, 'pos'), pb = mp.get(b, 'pos');
      if (!pa || !pb) { return false; }
      var dx = pa[0] - pb[0], dy = pa[1] - pb[1], dz = pa[2] - pb[2];
      return (dx * dx + dy * dy + dz * dz) <= TREAT_REACH * TREAT_REACH;
    } catch (e) { return false; }
  }

  function deadNow(id) {
    try { return !!mp.get(id, 'isDead'); } catch (e) { return true; }
  }

  /*
    WHAT ONE TREATMENT WOULD DO, before anything is done. Answers { why },
    the sentence to say, when it cannot be done; or { item, apply } when it
    can: item is what it takes from the doer's pack ('' for nothing), and
    apply changes the record and answers { line, them }, the line for the one
    doing it and the one for the person tended when that is somebody else.
  */
  function plan(doerId, targetId, rec, what, now) {
    var self = doerId === targetId;
    var your = self ? 'your' : (seenBy(doerId, targetId) + '\'s');
    // short is the panel's word for a refusal; why is the sentence for the chat.
    var NONE = 'You carry none';
    var by = self ? '' : seenBy(targetId, doerId);
    /*
      HELP THEM UP, with nothing in hand (#7705). injury.md: "Up, still
      hurt, if someone stabilizes you". On main on 28 and 29 Nov eight people
      went down and none got up, because every way up took a bandage, a
      healing spell from somebody else or a potion. A hand up from anybody
      near stands them at a quarter; their open wounds still bleed, which a
      bandage or a healing spell stops.
    */
    if (what === 'up') {
      if (self) { return { irrelevant: true, why: 'You cannot get yourself back up. Somebody near you has to.' }; }
      if (!rec.down) { return { irrelevant: true, why: 'They are not down.' }; }
      return { item: '', rise: true, apply: function () {
        return { line: 'You help ' + seenBy(doerId, targetId) + ' back to their feet.',
                 them: by + ' helps you back to your feet.' };
      } };
    }
    /*
      GIVE UP, on yourself (#7705): the death goes through now, the same wake
      the clock gives (death.md: silence is the temple, with no new loss).
    */
    if (what === 'giveup') {
      if (!self) { return { irrelevant: true, why: 'Only they can give up.' }; }
      if (!rec.down) { return { irrelevant: true, why: 'You are not down.' }; }
      if (rec.down.ko) { return { irrelevant: true, why: 'You get up by yourself in a moment.' }; }
      return { item: '', apply: function () {
        return { line: fateOf(targetId) ? 'You give up.' : 'You give up, and wake at the temple.', them: '', giveUp: true };
      } };
    }
    if (what === 'cloth') {
      var bleeding = rec.wounds.filter(function (w) { return cutOrBite(w) && w.bleed; });
      if (!bleeding.length) { return { irrelevant: true, short: 'Nothing bleeding', why: 'Nothing is bleeding.' }; }
      if (bleeding.every(function (w) { return w.cloth || w.slow; }) && !bleeding.some(function (w) { return w.cloth; })) {
        return { irrelevant: true, short: 'Already slowed', why: 'The bleeding has already slowed by itself. A bandage stops it.' };
      }
      var bare = bleeding.filter(function (w) { return !w.cloth && !w.slow; });
      if (!bare.length) { return { irrelevant: true, short: 'Already bound', why: 'The bleeding is already bound with cloth. A bandage stops it.' }; }
      return { item: '', apply: function () {
        bare.forEach(function (w) { w.cloth = true; });
        return { line: 'You tear a strip of cloth and bind ' + your + ' bleeding. It slows. It has not stopped.',
                 them: by + ' binds your bleeding with torn cloth. It slows. It has not stopped.' };
      } };
    }
    if (what === 'bandage') {
      var wb = firstWound(rec, bandageHelps, function (w) { return cutOrBite(w) && w.bleed; });
      // A bandage stands somebody down back up (#4607), wound or none. Somebody
      // else's: injury.md, "if someone stabilizes you".
      var downed = !!rec.down && !self;
      if (!wb && !downed) {
        return { irrelevant: true, short: 'No open wound', why: (rec.down && self) ? 'You cannot get yourself back up. Somebody near you has to.'
                                         : 'There is no open wound a bandage would help.' };
      }
      if (carried(doerId, 'bandage') < 1) { return { short: NONE, why: 'You carry no bandage. ' + TREAT.bandage.maker }; }
      return { item: 'bandage', rise: downed, apply: function () {
        if (!wb) {
          return { line: 'You bandage ' + seenBy(doerId, targetId) + ' and help them back up.',
                   them: by + ' bandages you and helps you back up.' };
        }
        var bled = cutOrBite(wb) && wb.bleed;
        wb.bandage = true;
        if (cutOrBite(wb)) { wb.bleed = false; }
        var after = bled ? ' The bleeding stops.' : '';
        var up = downed ? ' You help them back up.' : '';
        var upThem = downed ? ' You are back on your feet.' : '';
        return { line: 'You bandage ' + your + ' ' + wordFor(wb) + '.' + after + up,
                 them: by + ' bandages your ' + wordFor(wb) + '.' + after + upThem };
      } };
    }
    if (what === 'splint') {
      var ws = firstWound(rec, function (w) { return w.k === 'break' && !w.splint && !w.set; });
      if (!ws) { return { irrelevant: true, short: 'No loose break', why: 'There is no broken bone a splint would hold.' }; }
      if (carried(doerId, 'splint') < 1) { return { short: NONE, why: 'You carry no splint. ' + TREAT.splint.maker }; }
      return { item: 'splint', apply: function () {
        ws.splint = true;
        var still = ' It still has to be set: by a physicker, a temple shrine, or an expert healing spell.';
        return { line: 'You splint ' + your + ' ' + wordFor(ws) + '.' + still,
                 them: by + ' splints your ' + wordFor(ws) + '.' + still };
      } };
    }
    if (what === 'poultice') {
      var wp = firstWound(rec, poulticeHelps, cutOrBite);
      if (!wp) { return { irrelevant: true, short: 'No open wound', why: 'There is no open wound whose fever is still to come.' }; }
      if (carried(doerId, 'poultice') < 1) { return { short: NONE, why: 'You carry no poultice. ' + TREAT.poultice.maker }; }
      return { item: 'poultice', apply: function () {
        wp.poultice = true;
        return { line: 'You press a poultice on ' + your + ' ' + wordFor(wp) + '. Wound fever is far less likely now.',
                 them: by + ' presses a poultice on your ' + wordFor(wp) + '. Wound fever is far less likely now.' };
      } };
    }
    if (what === 'remedy') {
      var wr = firstWound(rec, function (w) { return cutOrBite(w) && bandageHelps(w); },
                          function (w) { return w.bleed; });
      // A hangover is the remedy's too (#1382, docs/systems/drink.md).
      var needsR = g.__thornswoodNeeds;
      var hung = hungOver(targetId);
      if (!rec.ills.length && !wr && !hung) { return { irrelevant: true, short: 'Nothing to cure', why: 'There is no sickness, no open cut and no hangover for a remedy.' }; }
      if (carried(doerId, 'remedy') < 1) { return { short: NONE, why: 'You carry no remedy. ' + TREAT.remedy.maker }; }
      return { item: 'remedy', apply: function () {
        var did = [];
        if (wr) { wr.bleed = false; wr.bandage = true; did.push('closes the ' + wordFor(wr)); }
        if (hung && needsR.soberUp(targetId)) { did.push('clears the hangover'); }
        var gone = null;
        for (var i = 0; i < rec.ills.length; i++) {
          if (rec.ills[i].k === 'fever') {
            gone = { shown: stageOf(rec.ills[i], now) !== 'caught', ill: rec.ills.splice(i, 1)[0] };
            break;
          }
        }
        if (!gone) { gone = cureOne(rec, now); }
        if (gone && gone.shown) { did.push('clears the ' + DISEASE[gone.ill.k].name); }
        var words = did.length ? did.join(' and ') + '.' : 'goes down, and nothing you can feel changes.';
        return { line: 'The remedy ' + words, them: by + '\'s remedy ' + words };
      } };
    }
    if (what === 'set') {
      var breaks = rec.wounds.filter(function (w) { return w.k === 'break' && !w.set; });
      var crooked = ['arm', 'leg'].filter(function (l) { return !!rec.crooked[l]; });
      if (!breaks.length && !crooked.length) { return { irrelevant: true, short: 'No break to set', why: 'There is no broken or crooked bone to set.' }; }
      var P = g.__thornswoodProgression;
      var s = stateOf(doerId);
      var rankOk = function (rank) {
        try { return !!(P && P.canWork && s && P.canWork(s, 'physicker', rank)); } catch (e) { return false; }
      };
      if (!rankOk('novice')) { return { short: 'A Physicker or a temple sets it', why: 'Only a physicker sets a bone, or a shrine in a temple.' }; }
      var master = rankOk('master');
      if (!breaks.length && !master) { return { short: 'A master Physicker or a temple clears it', why: 'A crooked heal takes a master physicker, or a shrine in a temple.' }; }
      return { item: '', apply: function () {
        var did = [];
        breaks.forEach(function (w) { w.set = now; did.push('the broken ' + w.limb); });
        if (master && crooked.length) {
          rec.crooked = {};
          crooked.forEach(function (l) { did.push('the crooked ' + l); });
        }
        var list = did.join(' and ');
        var heals = breaks.length ? ' A set break heals in ' + HURT.breakDays + ' days.' : '';
        return { line: 'You set ' + list + (self ? '' : ' for ' + seenBy(doerId, targetId)) + '.' + heals,
                 them: by + ' sets your ' + did.map(function (d) { return d.replace(/^the /, ''); }).join(' and ') +
                       '.' + heals };
      } };
    }
    return { why: 'That is not a treatment.' };
  }

  /*
    ONE TREATMENT, DONE. Answers { ok, line, them }. The item comes out of
    the doer's pack only once the treatment is sure to help.
  */
  function treat(doerId, targetId, what) {
    var self = doerId === targetId;
    if (!self) {
      if (!personal(targetId)) { return { ok: false, line: 'That is nobody you can tend.' }; }
      if (!within(doerId, targetId)) { return { ok: false, line: 'Stand closer. You tend somebody within arm\'s reach.' }; }
    }
    if (deadNow(targetId)) { return { ok: false, line: 'It is too late for that.' }; }
    var rec = read(targetId);
    var now = Date.now();
    var p = plan(doerId, targetId, rec, String(what || ''), now);
    if (p.why) { return { ok: false, line: p.why }; }
    if (p.rise && !stabilize(targetId)) {
      return { ok: false, line: 'The server could not restore their health. They are still down.' };
    }
    if (p.item) {
      var took = false;
      try { took = typeof takeItem === 'function' && takeItem(doerId, TREAT[p.item].item, 1); } catch (e) { took = false; }
      if (!took) {
        return { ok: false, line: 'The ' + TREAT[p.item].name + ' could not be taken from your pack. Nothing was done.' };
      }
    }
    var said = p.apply();
    if (p.rise) { rec.down = null; }
    if (!write(targetId, rec) && p.rise) {
      if (p.item) {
        try { if (!addItem(doerId, TREAT[p.item].item, 1)) { throw new Error('bandage unavailable'); } }
        catch (e) { hlog('could not return the bandage to', doerId.toString(16) + ':', e); }
      }
      return { ok: false, line: 'The server could not record the recovery. They are still down.' };
    }
    redraw(targetId);
    hlog(doerId.toString(16), 'tended', targetId.toString(16) + ':', what);
    if (p.rise) { rise(targetId, (what === 'up' ? 'a hand up from ' : 'a bandage from ') + doerId.toString(16)); }
    if (said.giveUp && !wake(targetId, 'gave up')) {
      return { ok: false, line: read(targetId).down ? 'The server could not let that through. You are still down.' :
        'The server kept you alive, so you are back on your feet.' };
    }
    return { ok: true, line: said.line, them: self ? '' : said.them, gaveUp: !!said.giveUp };
  }

  /*
    A WOUND AS THE PANEL'S ROW: what it is, which limb, how it stands, the
    chance of wound fever while that is still to roll, and how pressing it is
    (3 bleeding or open, 2 still wants tending, 1 on the mend). left is a time
    the page counts down after the words of state.
  */
  function woundRow(actorId, rec, w, self, now) {
    var row = { kind: { cut: 'Cut', bite: 'Bite', 'break': 'Break', burn: 'Burn' }[w.k] || w.k, where: '', state: '', urgency: 1 };
    var roll = w.at + HURT.feverAfter * MIN - now;
    if (cutOrBite(w)) {
      if (w.bleed && rec.down) { row.state = 'Not bleeding while down'; row.urgency = 2; }
      else if (w.bleed) {
        row.state = 'Bleeding ' + (w.cloth ? HURT.bleed.cloth + ' a second, torn cloth' : w.slow ? HURT.bleed.cloth + ' a second, slowed' : HURT.bleed.open + ' a second');
        row.urgency = 3; row.bleeds = true;
      } else if (w.closed || w.bandage) { row.state = w.closed ? 'Closed' : 'Bandaged'; }
      else { row.state = roll > 0 ? 'Open,' : 'Open'; row.urgency = 3; if (roll > 0) { row.left = roll; row.shape = 'ms'; } }
    } else if (w.k === 'break') {
      row.where = w.limb === 'leg' ? 'Leg' : 'Arm';
      if (w.set) { row.state = 'Set, heals in'; row.left = Math.max(0, w.set + HURT.breakDays * DAY - now); row.shape = 'dhms'; }
      else {
        row.state = (w.splint ? 'Splinted, not set' : 'Not set') + (w.limb === 'leg'
          ? ': ' + HURT.broken.leg.speedMult + ' speed, no sprint' : ': ' + HURT.broken.arm.attackDamageMult * 100 + '% damage');
        row.urgency = 2;
      }
    } else if (w.k === 'burn') {
      if (w.dealt >= HURT.burn.bad) { row.kind = 'Bad burn'; row.state = 'Clothing warms at half'; row.urgency = w.bandage ? 1 : 2; }
      else { row.state = 'Heals in'; row.left = Math.max(0, w.at + HURT.burn.healDays * DAY - now); row.shape = 'dhms'; }
    }
    if (w.k !== 'break' && !w.rolled && !w.closed) {
      row.fever = share(actorId, w.poultice ? HURT.fever.poultice : (w.bandage ? HURT.fever.bandage : HURT.fever.open), rec, self);
    }
    if (w.k === 'bite' && !w.rolled) { row.bite = share(actorId, (w.closed || w.bandage) ? HURT.bite.closed : HURT.bite.open, rec, self); }
    return row;
  }
  /* A chance in whole per cent: your own with what your toughness and a cooked
     meal take off it, somebody else's as the wound alone gives it. */
  function share(actorId, chance, rec, self) { return Math.round((self ? chanceFor(actorId, chance, rec) : chance) * 100); }

  /* An illness as the panel's row. One still in its caught window is only on your own. */
  function illRow(ill, now) {
    var d = DISEASE[ill.k], stage = stageOf(ill, now);
    var row = { name: WORDS[ill.k] || ill.k, stage: { caught: 'Caught, shows in', ill: 'Ill', bad: 'Bad: no crafting' }[stage], kind: stage };
    if (ill.k === 'chill') { row.name = 'Chill'; }
    if (d.dosed) {
      var level = plagueLevel(ill, now);
      if (level === 0) { row.stage = 'Caught, and it fades'; row.clears = 'Remedy, potion, temple or'; row.clearsLeft = Math.max(0, ill.at + PLAGUE.fades * MIN - now); return row; }
      if (level === 2) { row.stage = 'Worse'; }
      if (level === 3) { row.stage = 'Bad: no crafting, and catching'; }
    }
    if (stage === 'caught') { row.left = Math.max(0, ill.at + CAUGHT_MIN * MIN - now); }
    if (!d.lasts) { row.clears = 'Remedy, potion or temple'; }
    else {
      row.clears = ill.k === 'chill' ? 'Fire, bed, warmth or' : '';
      row.clearsLeft = Math.max(0, (d.from === 'caught' ? ill.at : ill.at + CAUGHT_MIN * MIN) + d.lasts * MIN - now);
    }
    return row;
  }

  /* What the panel shows: the wounds, the illnesses, and each treatment with whether it can be done and why not. */
  function viewFor(doerId, targetId, note) {
    var self = doerId === targetId;
    var rec = read(targetId);
    var now = Date.now();
    var dead = deadNow(targetId);
    var rows = [];
    // Nothing is tended from the ground: somebody down on their own panel has Give up and no more.
    for (var i = 0; !dead && !(self && rec.down) && i < TREAT_ROWS.length; i++) {
      var what = TREAT_ROWS[i][0];
      var p = plan(doerId, targetId, rec, what, now);
      rows.push({ id: what, name: TREAT_ROWS[i][1], can: !p.why, why: p.short || p.why || '',
                  count: has(TREAT, what) ? carried(doerId, what) : -1 });
    }
    // How long until the wake, for the page to count down (#7705).
    // A clock staff hold says so, and does not count (#6409).
    var down = (rec.down && !dead)
      ? (rec.down.held ? { left: rec.down.left, held: true, heldBy: rec.down.heldBy }
                       : { left: Math.max(0, rec.down.until - now) })
      : null;
    if (down && rec.down.ko) { down.ko = true; }
    var fate = down && !rec.down.ko ? fateOf(targetId) : '';
    if (fate) { down[fate] = true; }
    var wounds = rec.wounds.map(function (w) { return woundRow(targetId, rec, w, self, now); });
    ['arm', 'leg'].forEach(function (limb) {
      if (!rec.crooked[limb]) { return; }
      wounds.push({ kind: 'Crooked heal', where: limb === 'leg' ? 'Leg' : 'Arm', urgency: 2,
                    state: limb === 'leg' ? HURT.crooked.leg.speedMult + ' speed' : HURT.crooked.arm.attackDamageMult * 100 + '% damage' });
    });
    if (rec.agreed.hand) { wounds.push({ kind: 'Missing', where: 'Hand', state: 'No two-handed work', urgency: 1 }); }
    if (rec.agreed.eye) { wounds.push({ kind: 'Missing', where: 'Eye', state: HURT.eye.MarksmanPowerMod + '% bow and Destruction', urgency: 1 }); }
    wounds.sort(function (a, b) { return b.urgency - a.urgency; });
    var illnesses = rec.ills.filter(function (ill) { return self || stageOf(ill, now) !== 'caught'; })
      .map(function (ill) { return illRow(ill, now); });
    if (hungOver(targetId)) { illnesses.push({ name: 'Hangover', stage: 'Ill', kind: 'ill', clears: 'Remedy or time' }); }
    var view = { open: true, who: self ? '' : seenBy(doerId, targetId), target: self ? 'me' : targetId.toString(16),
                 wounds: wounds, illnesses: illnesses, rows: rows, note: String(note || ''), down: down };
    // Your own health, which the page counts down between two views while you bleed.
    var rate = self && !rec.down && !dead ? bleedRate(rec) : 0;
    if (rate) {
      var P = g.__thornswoodPerks;
      var most = P && P.mostHealth ? P.mostHealth(targetId) : NaN;
      if (most > 0) { view.health = { now: Math.round(most * num((mp.get(targetId, 'percentages') || {}).health, 0)), rate: rate }; }
    }
    return view;
  }

  /*
    THE PANEL FOLLOWS THE WOUNDS. Whoever last opened it, on themselves or on
    somebody else, is sent the view again when what is on that person changes:
    a wound, a treatment from another hand, a disease that shows or passes.
    refresh is on it, and the page passes it by when it has been shut or shows
    somebody else.
  */
  if (!g.__thornswoodTreatOpen) { g.__thornswoodTreatOpen = {}; }
  var treatOpen = g.__thornswoodTreatOpen;
  function showTreatAgain(targetId) {
    Object.keys(treatOpen).forEach(function (key) {
      if (treatOpen[key] !== targetId) { return; }
      var viewer = Number(key);
      if (!online(viewer) || !online(targetId) || (viewer !== targetId && !within(viewer, targetId))) { delete treatOpen[key]; return; }
      refreshTreat(viewer, targetId);
    });
  }
  function online(actorId) {
    try { return (mp.get(0, 'onlinePlayers') || []).indexOf(actorId) >= 0; } catch (e) { return false; }
  }
  function refreshTreat(viewer, targetId) {
    var view = viewFor(viewer, targetId, '');
    view.refresh = true;
    showTreat(viewer, view);
  }

  var treatShownAt = 0;
  function showTreat(actorId, view) {
    var payload = JSON.parse(JSON.stringify(view || { open: false }));
    treatShownAt = Math.max(Date.now(), treatShownAt + 1);
    payload.at = treatShownAt;
    if (payload.open && !payload.refresh) { treatOpen[actorId] = payload.target === 'me' ? actorId : parseInt(payload.target, 16); }
    if (payload.close) { delete treatOpen[actorId]; }
    try { mp.set(actorId, TREAT_VIEW_PROPERTY, payload); } catch (e) {
      hlog('could not send the treatment panel to', actorId.toString(16) + ':', e);
    }
  }
  /* Their own panel shut, when the down it was opened for is over (#7705). */
  function closeTreat(actorId) { showTreat(actorId, { open: false, close: true }); }

  /*
    WHAT THE INVENTORY KEY, THE LOOK PROMPT AND THE PANEL SEND, as the words
    after /treat. Nothing: your own panel. A form id: theirs, the one the
    look prompt sends. Either, or me, then one of cloth, bandage, splint,
    poultice, remedy or set: do it, then draw the panel again; or refresh,
    which only draws it again. Answers the
    line to say in the chat, or '' for none.
  */
  function panel(actorId, words) {
    words = words || [];
    var first = String(words[0] || '').trim();
    var target = actorId;
    if (first && first.toLowerCase() !== 'me') {
      var soc = g.__thornswoodSocial;
      var found = (soc && soc.findPerson) ? soc.findPerson(first) : null;
      if (!found || !found.actorId) { return (found && found.why) || 'Nobody here by that name.'; }
      target = found.actorId;
    }
    if (target !== actorId && !within(actorId, target)) {
      return 'Stand closer. You tend somebody within arm\'s reach.';
    }
    var what = String(words[1] || '').toLowerCase();
    var note = '';
    // The page asks what is so now: a time on it has run out, or its owner is bleeding.
    if (what === 'refresh') { refreshTreat(actorId, target); return ''; }
    if (what) {
      var r = treat(actorId, target, what);
      note = r.line;
      if (r.ok && r.them) { tell(target, r.them); }
      // The wake has shut their panel (died, above).
      if (r.gaveUp) { return note; }
    }
    showTreat(actorId, viewFor(actorId, target, note));
    return note;
  }

  // ------------------------------------------------------ staff, /hurt --

  /*
    /hurt <person> [what], for staff, through the staff block. A
    Gamemaster's scene needs a wound before the world opens one, and an
    agreed loss is agreed out of character, so staff are the ones who write
    it down. words are the words after the person. Answers { staff, them }.

      /hurt <person>                         what they have
      /hurt <person> cut | bite | break arm | break leg
      /hurt <person> chill | food | fouled | fever | bitesick | plague
                                             caught now, with no roll
      /hurt <person> agreed hand | eye | scar <what people are told>
                                             they said yes, out of character
      /hurt <person> unagree hand | eye | scar   written down by mistake
      /hurt <person> clear                   every wound and disease, not an agreed loss
  */
  var STAFF_ILLS = { chill: 'chill', food: 'food', fouled: 'fouled', fever: 'fever', bitesick: 'bite' };

  function summary(rec, now) {
    var l = lines(rec, now);
    for (var i = 0; i < rec.ills.length; i++) {
      if (stageOf(rec.ills[i], now) === 'caught') { l.push(DISEASE[rec.ills[i].k].name + ' (caught, not showing yet)'); }
    }
    if (rec.agreed.scar) { l.push('a scar: ' + rec.agreed.scar.text); }
    return l.length ? l.join(', ') + '.' : 'nothing.';
  }

  function staff(actorId, words, byName) {
    var w = (words || []).map(function (s) { return String(s); });
    var what = String(w[0] || '').toLowerCase();
    var rec = read(actorId);
    var now = Date.now();
    if (!what) { return { staff: 'They have ' + summary(rec, now), them: '' }; }
    if (what === 'cut' || what === 'bite' || what === 'break') {
      var limb = String(w[1] || '').toLowerCase();
      if (what === 'break' && limb !== 'arm' && limb !== 'leg') {
        return { staff: 'Break which? /hurt <person> break arm, or break leg.', them: '' };
      }
      var line = wound(actorId, what, limb, now);
      return line ? { staff: 'Done. They have ' + summary(read(actorId), now), them: line }
                  : { staff: 'They already carry as many wounds as the record holds.', them: '' };
    }
    if (what === 'plague') {
      if (plagueOver()) { return { staff: 'There is no plague: no world event that spreads one is on.', them: '' }; }
      return infect(actorId, PLAGUE.shows)
        ? { staff: 'Done. They have ' + summary(read(actorId), now) + '.', them: '' }
        : { staff: 'It did not take: Purified Blood or a temple\'s blessing keeps it off them.', them: '' };
    }
    if (has(STAFF_ILLS, what)) {
      var k = STAFF_ILLS[what];
      if (hasIll(rec, k)) { return { staff: 'They already have ' + DISEASE[k].name + '.', them: '' }; }
      rec.ills.push({ k: k, at: now, cold: false, told: '' });
      write(actorId, rec);
      return { staff: 'Done. The ' + DISEASE[k].name + ' shows in ' + CAUGHT_MIN + ' minutes unless it is cured first.', them: '' };
    }
    if (what === 'agreed' || what === 'unagree') {
      var part = String(w[1] || '').toLowerCase();
      if (part !== 'hand' && part !== 'eye' && part !== 'scar') {
        return { staff: what === 'agreed' ? 'Agreed what? hand, eye, or scar <what people are told>.' : 'Which? hand, eye, or scar.', them: '' };
      }
      if (what === 'unagree') {
        if (!rec.agreed[part]) { return { staff: 'There is no agreed ' + part + ' on them.', them: '' }; }
        delete rec.agreed[part];
        write(actorId, rec);
        redraw(actorId);
        return { staff: 'Taken off the record.', them: 'Staff took the agreed ' + part + ' off your character.' };
      }
      // Drawn on other people's screens, so nothing in it can be markup.
      var text = w.slice(2).join(' ').replace(/[<>&"]/g, '').trim().slice(0, 200);
      if (part === 'scar' && !text) {
        return { staff: 'What is the scar? /hurt <person> agreed scar <what people are told when they look at you>.', them: '' };
      }
      rec.agreed[part] = { at: now, by: String(byName || ''), text: text };
      write(actorId, rec);
      redraw(actorId);
      var told = {
        hand: 'Your character has lost a hand, as you agreed. Work that takes two hands is closed to you.',
        eye: 'Your character has lost an eye, as you agreed. A bow or a Destruction spell does a fifth less damage.',
        scar: 'Your character carries a scar, as you agreed. People who look at you are told: ' + text
      };
      return { staff: 'Written down.', them: told[part] };
    }
    if (what === 'clear') {
      rec.wounds = []; rec.ills = []; rec.crooked = {}; rec.cold = 0; rec.ground = 0;
      write(actorId, rec);
      redraw(actorId);
      return { staff: 'Cleared. An agreed loss stays.', them: 'Staff cleared your wounds and sickness.' };
    }
    return { staff: 'That is not something /hurt knows. cut, bite, break arm, break leg, chill, food, ' +
                    'fouled, fever, bitesick, plague, agreed, unagree, clear.', them: '' };
  }

  // ------------------------------------------------------- the screen --

  /*
    WHAT YOU HAVE, ON THE LEFT EDGE. An updateOwner script, like the needs
    bars, so it ships with the gamemode and needs no release. Edge triggered
    on the lines, because updateOwner runs every frame. Nothing is drawn while
    there is nothing to say. Left of the middle of the screen, because the
    corners are taken: the game's notifications top left, the chat and the
    needs bars bottom left, the voice mark top right.
  */
  function hudScript() {
    // --hud is the page's pixel for what lies on the world: larger on a larger screen (thornswood-scale.js).
    var CSS = 'position:fixed;left:calc(18 * var(--hud,1px));top:40%;z-index:2147483500;' +
              'pointer-events:none;font-family:Georgia,serif;font-size:calc(20 * var(--hud,1px));' +
              'letter-spacing:.04em;color:#e0a98f;' +
              'background:rgba(12,10,8,.62);border:2px solid rgba(0,0,0,.65);' +
              'border-radius:calc(10 * var(--hud,1px));padding:calc(9 * var(--hud,1px)) calc(16 * var(--hud,1px)) calc(11 * var(--hud,1px));' +
              'text-shadow:0 2px 4px rgba(0,0,0,.95)';
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    var show = (v && v.show && v.show.length) ? v.show : [];',
      '    var limbs = (v && v.limbs) ? v.limbs : {};',
      // The page this is drawn on, the way the needs bars' script reads it (#10721).
      '    var page = globalThis.thornswoodHudPage;',
      '    var sig = page + "|hurt:" + show.join("|") + ((v && v.care) ? "|care" : "") +',
      '      (limbs.arm ? "|arm" : "") + (limbs.leg ? "|leg" : "");',
      '    if (st.thornswoodHurtHud === sig) { return; }',
      '    st.thornswoodHurtHud = sig;',
      // The front plugin offers Tend your wounds in the inventory while there
      // is something to tend (#1383). The globalThis a plugin sees; see the
      // note over thornswoodCatchFire.
      '    try { globalThis.thornswoodHurtCare = (v && v.care) ? 1 : 0; } catch (e) { }',
      // And whether a leg is broken (#1383): the plugin shuts the sprint gate.
      // A broken arm's dearer block is charged by the server (BLOCK.brokenArm).
      '    try { globalThis.thornswoodBrokenLimbs = { leg: limbs.leg ? 1 : 0 }; } catch (e) { }',
      '    if (page === 0) { return; }',
      '    var html = "";',
      '    for (var i = 0; i < show.length; i++) {',
      '      html += "<div>" + String(show[i]).replace(/[<>&]/g, "") + "</div>";',
      '    }',
      '    var src = "(function(){try{" +',
      '      "var d=document.getElementById(\'ts-hurt\');" +',
      '      "if(!d){d=document.createElement(\'div\');d.id=\'ts-hurt\';" +',
      '      "d.style.cssText=" + ' + JSON.stringify(JSON.stringify(CSS)) + ' + ";" +',
      '      "document.body.appendChild(d);}" +',
      '      "d.innerHTML=" + JSON.stringify(html) + ";" +',
      '      "d.style.display=" + JSON.stringify(html ? "" : "none") + ";" +',
      '      "}catch(e){}})();";',
      '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  try {
    mp.makeProperty(HURT_PROPERTY, {
      // The owner draws it. A neighbour is told only the scar, on the look prompt.
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: hudScript(),
      updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load. The script cannot change until a restart, which a deploy is.
  }

  /*
    DOWN, ON THEIR OWN MACHINE (#4607). Once a change of the record: down
    names each control it holds for this reason, turns them off, puts the
    weapon away, says so in sp.storage.thornswoodDown and plays the bleedout
    pose; up takes the reason off, gives each control back only when no
    other reason still holds it (the cuffs name fighting the same way), says
    so, and ends the pose. Only the server's record stands them up: the
    script never ends the down on its own.

    THE CRAWL STAYS, GETTING UP DOES NOT (#7705). Patrick, 30 Nov: "you
    should be able to crawl just not get up, run, jump, use a weapon, magic",
    and "the crawling animation thing we had before was great it's just
    people could glitch it and get up". Walking in the bleedout pose is that
    crawl, so walking stays theirs. What stood people up was everything else
    left to them: only fighting was held. So these are held too:

      sneaking   the sneak key, a change of stance;
      activate   doors, chairs, beds and horses, each of which stands the
                 body up into its own animation;

    and the front plugin refuses, while sp.storage.thornswoodDown is set,
    the animation events that take the body out of the pose: a jump, a
    sprint, a change of stance, a stagger and a forced return to the default
    state, and since #9717 every other event the human graph has leading
    out of the bleedout state, swimming among them (thornswood-front.js,
    "held down"). It logs each one it refuses once, so the session logs say
    which one people were using.

    The pose is played again only after a load: a new interior cell or a
    new worldspace. Crossing from one outdoor cell to the next is no load,
    and playing the pose there threw a crawling body flat again. The flags
    are disablePlayerControls' own order: movement, fighting, camera,
    looking, sneaking, menus, activate, journal.
  */
  function downScript() {
    return [
      '(function(){',
      '  var sp = ctx.sp, st = ctx.state, v = ctx.value;',
      '  if (!st) { return; }',
      '  function step(what, f) {',
      '    try { f(); } catch (e) {',
      '      var seen = st.thornswoodDownReported || (st.thornswoodDownReported = {});',
      '      if (seen[what]) { return; }',
      '      seen[what] = true;',
      '      sp.printConsole("[thornswood] down: could not " + what + ": " + e);',
      '    }',
      '  }',
      // Somebody knocked out lies still: they do not crawl either.
      '  var HELD = ["fighting", "sneaking", "activate"].concat(v && v.ko ? ["movement"] : []);',
      // An unset storage key returns a function. The front and talking
      // plugins both need a record, even when this is the first hold (#10237).
      '  function heldControls() {',
      '    var held = sp.storage.thornswoodControlsHeld;',
      '    return held && typeof held === "object" ? held : {};',
      '  }',
      '  function reasons(c) {',
      '    var held = heldControls();',
      '    return String(held[c] || "").split(",").filter(function (r) { return !!r; });',
      '  }',
      '  function name(c, list) {',
      '    var held = heldControls();',
      '    if (list.length) { held[c] = list.join(","); } else { delete held[c]; }',
      '    sp.storage.thornswoodControlsHeld = held;',
      '  }',
      '  function flags(free) {',
      '    return [!!free.movement, !!free.fighting, false, false, !!free.sneaking, false, !!free.activate, false, 0];',
      '  }',
      '  var down = !!(v && v.down);',
      '  var pc = sp.Game.getPlayer();',
      '  if (!pc) { return; }',
      '  var cell = pc.getParentCell();',
      '  var where = 0;',
      '  if (cell) {',
      '    var ws = null;',
      '    try { ws = cell.isInterior() ? null : pc.getWorldSpace(); } catch (e) { ws = null; }',
      '    where = ws ? ("w" + ws.getFormID()) : ("c" + cell.getFormID());',
      '  }',
      '  var at = v ? v.at : 0;',
      '  var actorId = v ? v.actorId : 0;',
      // The down screen's clock (front plugin), counted from when it came here.
      '  var clock = down && v.clock ? v.clock : null;',
      '  var reading = clock ? clock.n : 0;',
      '  if (st.thornswoodDownClock !== reading) {',
      '    st.thornswoodDownClock = reading;',
      '    sp.storage.thornswoodDownClock = clock ? { left: clock.left, of: clock.of, heldBy: clock.heldBy, ko: v.ko === true, since: Date.now() } : null;',
      '  }',
      '  if (st.thornswoodDownAt !== at || st.thornswoodDown !== down || st.thornswoodDownActorId !== actorId) {',
      '    var was = !!st.thornswoodDown;',
      '    if (was && !down && (pc.isDead() || !(pc.getActorValue("Health") > 0))) { return; }',
      '    st.thornswoodDownAt = at;',
      '    st.thornswoodDownActorId = actorId;',
      '    st.thornswoodDown = down;',
      '    st.thornswoodDownWhere = where;',
      '    sp.storage.thornswoodDown = down;',
      '    if (down) {',
      '      st.thornswoodDownHeld = HELD;',
      '      step("name the controls held", function () { HELD.forEach(function (c) { var r = reasons(c); if (r.indexOf("down") < 0) { r.push("down"); } name(c, r); }); });',
      '      step("turn the controls off", function () { var all = {}; HELD.forEach(function (c) { all[c] = true; }); var f = flags(all); sp.Game.disablePlayerControls(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8]); });',
      '      step("put the weapon away", function () { if (pc.isWeaponDrawn()) { pc.sheatheWeapon(); } });',
      '      step("go down", function () { sp.Debug.sendAnimationEvent(pc, "BleedoutStart"); });',
      '      return;',
      '    }',
      '    if (!was) { return; }',
      '    var free = {};',
      '    HELD = st.thornswoodDownHeld || HELD;',
      '    step("stop naming the controls held", function () { HELD.forEach(function (c) { var left = reasons(c).filter(function (r) { return r !== "down"; }); name(c, left); free[c] = !left.length; }); });',
      '    step("give the controls back", function () { if (free.fighting || free.sneaking || free.activate || free.movement) { var f = flags(free); sp.Game.enablePlayerControls(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8]); } });',
      '    step("get up", function () { sp.Debug.sendAnimationEvent(pc, "BleedoutStop"); });',
      '    return;',
      '  }',
      '  if (!down || !where || st.thornswoodDownWhere === where) { return; }',
      '  st.thornswoodDownWhere = where;',
      '  step("go down after a load", function () { sp.Debug.sendAnimationEvent(pc, "BleedoutStart"); });',
      '})();'
    ].join('\n');
  }

  /*
    DOWN, ON EVERYBODY ELSE'S MACHINE (#8992). Somebody down lay on the
    ground on their own screen and stood or walked on everybody else's. The
    pose reached the others only as an animation event: the owner's game
    sends BleedoutStart, and the engine keeps one animation per person, the
    last event their body's graph took (AnimationSource in the client), and
    hands that one to each game that draws the body later. A downed body
    keeps being sent events while it crawls, and the next one the graph
    takes replaces BleedoutStart. Measured on main on 13 Dec 2026: one
    person went down at 1:44:55 PM, and their own front log says their body
    was sent Collision_RecoilStop at 1:45:34, then Collision_WeightResetEnd
    and TDM_Turn_180, none of them the pose and none in the engine's list of
    events it does not relay. A game that drew that body after the graph
    took one of them (coming near, a load, the body coming back into view)
    was handed that event and not the pose, so it drew the body standing,
    and its crawl, which goes out as walking, as a walk.

    So the down is the record here, not the event: everybody else's game
    plays the pose on the body once when the record says down, and once each
    time that body is loaded near them, since a fresh body does not keep a
    pose played on the last one (the cuffs' bound idle works the same way,
    game/gamemode/cuffs.ts). When the record says up it ends the pose it
    played, once.
  */
  function downNeighborScript() {
    return [
      '(function(){',
      '  var sp = ctx.sp, st = ctx.state, v = ctx.value;',
      '  if (!st) { return; }',
      '  function step(what, f) {',
      '    try { f(); } catch (e) {',
      '      var seen = st.thornswoodDownLookReported || (st.thornswoodDownLookReported = {});',
      '      if (seen[what]) { return; }',
      '      seen[what] = true;',
      '      sp.printConsole("[thornswood] down nearby: could not " + what + ": " + e);',
      '    }',
      '  }',
      '  step("look at the downed record nearby", function () {',
      '    var a = sp.Actor.from(ctx.refr);',
      '    if (!a) { return; }',
      '    var down = !!(v && v.down);',
      '    var at = v ? v.at : 0;',
      '    var changed = st.thornswoodDownLookAt !== at || st.thornswoodDownLook !== down;',
      '    st.thornswoodDownLookAt = at;',
      '    st.thornswoodDownLook = down;',
      '    if (!down) {',
      '      if (changed && st.thornswoodDownLookShown) {',
      '        st.thornswoodDownLookShown = false;',
      '        step("end the pose nearby", function () { sp.Debug.sendAnimationEvent(a, "BleedoutStop"); });',
      '      }',
      '      return;',
      '    }',
      '    if (!a.is3DLoaded()) { st.thornswoodDownLookShown = false; return; }',
      '    if (!changed && st.thornswoodDownLookShown) { return; }',
      '    st.thornswoodDownLookShown = true;',
      '    step("play the pose nearby", function () { sp.Debug.sendAnimationEvent(a, "BleedoutStart"); });',
      '  });',
      '})();'
    ].join('\n');
  }

  try {
    mp.makeProperty(DOWN_PROPERTY, {
      // The owner's machine holds them; everybody else's draws the pose (#8992) and reads the record for the look prompt.
      isVisibleByOwner: true,
      isVisibleByNeighbors: true,
      updateOwner: downScript(),
      updateNeighbor: downNeighborScript()
    });
  } catch (e) {
    // Already made by a previous load. The script cannot change until a restart, which a deploy is.
  }

  /*
    THE TREATMENT PANEL'S VIEW, seen by its owner only, handed to the page the
    way the repair panel's is; game/ui/thornswood-treat.js draws it, and a
    view with open set opens it. at moves on every send, so the key pressed
    again draws the panel again even when nothing in it changed.
  */
  var treatScript = [
    '(function(){',
    '  try {',
    '    var v = ctx.value;',
    '    if (!v || typeof v !== "object") { return; }',
    '    var st = ctx.state;',
    '    if (!st) { return; }',
    '    if (st.thornswoodTreatAt === v.at) { return; }',
    '    st.thornswoodTreatAt = v.at;',
    '    var body = JSON.stringify(v);',
    '    var src = "(function(){try{" +',
    '      "var d=" + body + ";window.thornswoodTreatView=d;" +',
    '      "if(window.thornswoodTreat&&window.thornswoodTreat.setData){window.thornswoodTreat.setData(d);}" +',
    '      "}catch(e){}})();";',
    '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
    '  } catch (e) { }',
    '})();'
  ].join('\n');
  try {
    mp.makeProperty(TREAT_VIEW_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: treatScript, updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load. The script cannot change until a restart, which a deploy is.
  }

  var CONSUME_PROPERTY = 'thornswoodConsumedAnimation';
  var consumeStamp = 0;

  // The owner animates in a game update. The existing animation hook sends
  // successful events to nearby characters. A server timer clears old requests.
  try {
    mp.makeProperty(CONSUME_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '',
      updateOwner: [
        'var v = ctx.value, st = ctx.state, sp = ctx.sp;',
        'if (!v || !st || st.thornswoodConsumedStamp === v.stamp) { return; }',
        'if (!ctx.refr || sp.Utility.isInMenuMode()) { return; }',
        'st.thornswoodConsumedStamp = v.stamp;',
        'sp.storage.thornswoodConsumeAnimation = { anim: v.anim, expires: Date.now() + 8000 };'
      ].join('\n')
    });
  } catch (e) { hlog('could not register consumption animation:', e); }

  function showConsumed(actorId, anim) {
    if (!anim) { return; }
    var previous = mp.get(actorId, CONSUME_PROPERTY);
    var previousStamp = Number(previous && previous.stamp) || 0;
    var stamp = Math.max(Date.now(), consumeStamp + 1, previousStamp + 1);
    consumeStamp = stamp;
    mp.set(actorId, CONSUME_PROPERTY, { anim: anim, stamp: stamp });
    setTimeout(guard('clearConsumptionAnimation', function () {
      var current = mp.get(actorId, CONSUME_PROPERTY);
      if (current && current.stamp === stamp) { mp.set(actorId, CONSUME_PROPERTY, null); }
    }), 8000);
  }

  /*
    A POTION DRUNK FROM THE PACK, heard for the potion of cure disease, and
    anything eaten or drunk, heard for the needs block. This is the engine's
    own record of the drink: it is raised only once the server has checked
    the pack holds the thing, and it is the same message that takes it out
    (MpActor::OnEquip). So nobody cures a disease, or fills a meter, by
    saying they drank something. It never refuses: the engine takes the
    thing whatever this answers.
  */
  mp.onEatItem = guard('onEatItem', function (actorId, baseId) {
    /*
      THE POTION WINDOW (#1382) goes first, because the engine applies the
      potion as soon as this returns. A second potion in the minute lands at
      half, a third at a quarter, a fourth at nothing (the sip of thirst still
      comes from the needs block). Nothing is taken back afterwards.
      eatItemScale is the engine's (skymp #62). An engine without it does not
      read it, and the potion lands whole, as it always has.
    */
    /*
      AND A FOOD'S OWN MAGIC (#2682): a food in FOOD_GROUPS.strip lands at
      nothing, so its vanilla regen boost is gone and only the needs block's
      hunger, thirst and meal help are left. effectScale answers both.
    */
    var needsApi = g.__thornswoodNeeds;
    if (needsApi && needsApi.effectScale) {
      try {
        var scale = needsApi.effectScale(actorId, Number(baseId) || 0);
        if (scale < 1) { mp.set(actorId, 'eatItemScale', scale); }
      } catch (e) { hlog('the eat scale threw:', e); }
    }
    try { tell(actorId, swallowed(actorId, Number(baseId) || 0)); } catch (e) { hlog('the drink threw:', e); }
    /*
      WHAT IT DOES TO HUNGER AND THIRST (#3136), the needs block's eaten(),
      from this event and from nothing the client says. Said in the chat
      only, the way a meal's line always was.
    */
    if (needsApi && needsApi.eaten) {
      try {
        var mealLine = needsApi.eaten(actorId, Number(baseId) || 0);
        if (mealLine) { say(actorId, mealLine); }
      } catch (e) { hlog('the meal threw:', e); }
    }
    if (needsApi && needsApi.consumeAnimation) {
      try { showConsumed(actorId, needsApi.consumeAnimation(Number(baseId) || 0)); }
      catch (e) { hlog('the consumption animation threw:', e); }
    }
    // Withered (#1387), in the college block, on its own: five potions in an hour.
    var college = g.__thornswoodCollege;
    if (college && college.drank) {
      try { college.drank(actorId, Number(baseId) || 0); } catch (e) { hlog('withered threw:', e); }
    }
    // An ingredient tasted (#3134), in the alchemy block, on its own.
    var alchemy = g.__thornswoodAlchemy;
    if (alchemy && alchemy.ate) {
      try { alchemy.ate(actorId, Number(baseId) || 0); } catch (e) { hlog('the taste threw:', e); }
    }
    // A staff-written quest's "use an item" step.
    var written = g.__thornswoodWrittenQuests;
    if (written) {
      try { written.used(actorId, mp.getDescFromId(Number(baseId) || 0)); } catch (e) { hlog('the quest step threw:', e); }
    }
  });

  /*
    A POISON PUT ON A WEAPON (#10529). The engine takes the bottle, puts the
    poison on the weapon in the hand and says so here, and the next hit with it
    lands the poison. Nobody drinks it, so nothing of a drink runs. Two things
    count it all the same: thirst, because Patrick said on 23 September that
    potions and poisons count towards it (NEEDS.potion), and a quest's "use an
    item" step.
  */
  mp.onWeaponPoisoned = guard('onWeaponPoisoned', function (actorId, poisonId) {
    var bottle = Number(poisonId) || 0;
    var needsApi = g.__thornswoodNeeds;
    if (needsApi && needsApi.eaten) {
      try {
        var line = needsApi.eaten(actorId, bottle);
        if (line) { say(actorId, line); }
      } catch (e) { hlog('the poison threw in the needs block:', e); }
    }
    var written = g.__thornswoodWrittenQuests;
    if (written) {
      try { written.used(actorId, mp.getDescFromId(bottle)); } catch (e) { hlog('the quest step threw:', e); }
    }
  });

  /*
    EVERY SPELL CAST, heard for the healing spells above. The engine reads
    nothing this family answers (the list over mp.onTakeItem), so it answers
    nothing. A block that needs to hear casts as well adds its call here
    rather than a second handler, which would replace this one.
  */
  mp['onPapyrusEvent:OnSpellCast'] = guard('onPapyrusEvent:OnSpellCast', function (casterId, spell) {
    try { cast(casterId, spell); } catch (e) { hlog('the cast threw:', e); }
    // Restoration strain (#1387), in the college block, on its own.
    var college = g.__thornswoodCollege;
    if (college && college.cast) {
      try { college.cast(casterId, spell); } catch (e) { hlog('the strain threw:', e); }
    }
  });

  if (g.__thornswoodHurtTimer) { try { clearInterval(g.__thornswoodHurtTimer); } catch (e) { } }
  g.__thornswoodHurtTimer = setInterval(guard('hurtTick', function () { settleQuietFires(); tick(); }), TICK_MS);
  if (g.__thornswoodBleedTimer) { try { clearInterval(g.__thornswoodBleedTimer); } catch (e) { } }
  g.__thornswoodBleedTimer = setInterval(guard('bleedTick', bleedTick), BLEED_MS);

  g.__thornswoodHurt = {
    HURT: HURT, DISEASE: DISEASE, EXPOSED: EXPOSED, HEALING: HEALING, TWO_HANDS: TWO_HANDS,
    CURE_DISEASE: CURE_DISEASE, CAUGHT_MIN: CAUGHT_MIN, BAD_AFTER_MIN: BAD_AFTER_MIN,
    CURE_DISEASE_EFFECT: CURE_DISEASE_EFFECT, MEAL_GUARD: MEAL_GUARD, BREWS_MOST: BREWS_MOST,
    brewed: brewed, guarded: guarded, unguarded: unguarded, limbsOf: limbsOf,
    CHILL_AFTER_MIN: CHILL_AFTER_MIN,
    read: read, write: write, step: step, tick: tick, bleedTick: bleedTick, bleedRate: bleedRate,
    stageOf: stageOf, lines: lines, page: page, chanceFor: chanceFor,
    forNeeds: forNeeds, burntWear: burntWear, wound: wound, burning: burning, settleQuietFires: settleQuietFires,
    clearFireExposure: clearFireExposure,
    healed: healed, mend: mend, cast: cast, hit: hit, swallowed: swallowed, rite: rite, bless: bless,
    PLAGUE: PLAGUE, infect: infect, plagueOf: plagueOf,
    exposed: exposed, craftRefusal: craftRefusal, died: died, scarOf: scarOf, staff: staff,
    DOWN: DOWN, DOWN_PROPERTY: DOWN_PROPERTY, goDown: goDown, standUp: standUp, wake: wake, fellAway: fellAway, staffHeal: staffHeal,
    DOWN_LEAST: DOWN_LEAST, DOWN_MOST: DOWN_MOST, setDownMinutes: setDownMinutes, setDownSeconds: setDownSeconds, holdDown: holdDown, runDown: runDown,
    minutesWord: minutesWord,
    healsHealth: healsHealth, downScript: downScript, cameIn: cameIn,
    BITERS: BITERS, TREAT: TREAT, TREAT_REACH: TREAT_REACH,
    weaponKind: weaponKind, woundFrom: woundFrom, bitingRaces: bitingRaces, blow: blow, landed: landed,
    needsCare: needsCare, careOf: careOf, lookOf: lookOf, careChanged: careChanged, plan: plan, treat: treat, viewFor: viewFor, panel: panel
  };

  hlog('ready: wounds and the six diseases, every', TICK_MS / 1000, 'seconds, and the bleed every second');
})();
// ==== end thornswood injury and disease ====

