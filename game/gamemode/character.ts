// ==== thornswood character ====
/*
  What a character IS, held in one place and pushed to the one screen that
  shows it.

  The rules above decide every yes and no. This block decides nothing; it
  stores the answer on the actor as 'thornswoodCharacter', turns a /pick or a
  /spend into a call on the rules, and tells the person why when the answer
  is no. It is the only writer of that property.

  IT IS ALSO THE ONE DOOR THE WORLD KNOCKS ON. A salt seam and a nirnroot ask
  gate() whether this person's class owns that verb, a kiln asks gateHalf()
  about the charburner half, and each of them calls credit() once the yield is
  in somebody's hands, which is what counts the work and raises the rank. The
  stations hold no rules of their own: they know what was pressed and nothing
  about who is allowed to press it.

  A SPELL IS THE ONE PICK THAT LEAVES THE PROPERTY. The rules record it, and
  then it has to be put on the character in the game, which is Actor.AddSpell
  the same way a shrine blessing is. SPELL_IDS above is empty until another
  step generates it, so today a spell is learned, kept and not yet cast, and
  the log says so once per spell rather than throwing.

  THE CHANNEL TO THE PANEL is the property's updateOwner script, and it is the
  only one there is. A visible custom property reaches the client solely
  through that script, run inside skymp5-client with ctx.sp, ctx.value and
  ctx.state; there is no other reader. Until 20 September no property here
  had one, which is why the K panel could draw the rulebook and never learn a
  thing about the person in front of it. The script here hands ctx.value to
  window.thornswoodSkills.setData through executeJavaScript, and a panel that
  mounts after the first write asks for it again with /pick refresh.

  A CHARACTER WITH NO RECORD STARTS FRESH, with nothing chosen, and picks
  from the real tables. Every character on both servers was made through
  creation since the wipe of 29 November 2026, so nothing is carried from
  the launcher's old chargen keys (#7487). mapHalf still reads the
  launcher's half names (tank, brawler, harm, mend and the rest) where a
  person types one.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var P = g.__thornswoodProgression;
  if (!P) { console.log('[thornswood character] the rules block is missing, nothing registered'); return; }

  var CHAR_PROPERTY = 'thornswoodCharacter';
  var PLAYER_BASE_PROPERTY = 'thornswoodPlayerBase';
  // An owner-only derived view, separate from earned character knowledge.
  // A staff rule edit must never rewrite the character's saved progression.
  try {
    mp.makeProperty(PLAYER_BASE_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: '(function(){try{var f=globalThis.Thornswood;if(f&&f.playerBase)f.playerBase(ctx.value);}catch(e){ctx.sp.printConsole("Base stats update failed: "+e);}})();',
      updateNeighbor: ''
    });
  } catch (e) { console.log('[thornswood character] base stats property registration:', e); }

  function refreshPlayerBase(actorId) {
    if (!('getPlayerBaseValues' in mp) || typeof mp.getPlayerBaseValues !== 'function') return false;
    try {
      var values = mp.getPlayerBaseValues(actorId);
      if (!values) return false;
      var last = mp.get(actorId, PLAYER_BASE_PROPERTY);
      if (JSON.stringify(last) !== JSON.stringify(values)) mp.set(actorId, PLAYER_BASE_PROPERTY, values);
      return true;
    } catch (e) {
      clog('could not send base stats to', actorId.toString(16), e);
      return false;
    }
  }
  var PLAYED_PROPERTY = 'thornswoodPlayTime';
  var RECORD_PROPERTY = 'thornswoodPersonalRecord';
  var COMMITTED_ACTIVITY_PROPERTY = 'thornswoodCommittedActivity';
  var RECORD_KEYS = ['fish','ore','crops','carcasses','deaths'];
  var ACTIVITY_KEYS = ['potions','sold','saleGold'];
  try { mp.makeProperty(COMMITTED_ACTIVITY_PROPERTY,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); } catch(e) { /* already registered */ }
  var RECORD_HOLDS = ['falkreath','solitude','morthal','windhelm','whiterun','winterhold','dawnstar','markarth','riften','ravenrock','elsewhere'];
  try { mp.makeProperty(RECORD_PROPERTY,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); } catch(e) { /* already registered */ }
  var playedSessions = g.__thornswoodPlayedSessions || (g.__thornswoodPlayedSessions = new Map());
  try { mp.makeProperty(PLAYED_PROPERTY,{isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''}); } catch(e) { /* already registered */ }
  var SKIRMISH_PROPERTY = 'thornswoodRieklingSkirmish';
  var SKIRMISH_SPEED = 15;
  var SKIRMISH_DURATION = 8000;
  var SKIRMISH_COOLDOWN = 90000;
  var skirmishing = g.__thornswoodSkirmishing || (g.__thornswoodSkirmishing = new Set());

  try {
    mp.makeProperty(SKIRMISH_PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { /* registered by an earlier load */ }

  function clog() {
    var a = Array.prototype.slice.call(arguments);
    console.log('[thornswood character] ' + a.join(' '));
  }

  // The launcher's half names, and the trades that map straight across.
  var HALF_MAP = {
    tank: 'bulwark', brawler: 'berserker',
    harm: 'blightbrewer', mend: 'physicker',
    dinner: 'hearthcook', dessert: 'confectioner',
    armour: 'platewright', weapons: 'edgewright',
    weapon: 'bladebinder', apparel: 'wardweaver',
    robes: 'liverywright', common: 'haberdasher'
  };

  function mapHalf(h) {
    h = String(h || '').toLowerCase();
    if (!h) { return ''; }
    // hasOwnProperty, not a bare lookup: '/pick profession smith constructor'
    // would otherwise map to a function off Object.prototype.
    if (P.has(HALF_MAP, h)) { return HALF_MAP[h]; }
    return h;   // already a rulebook name, or unknown and refused below
  }

  /** The spells in somebody's book, as the panel reads them: name -> true. */
  function spellMap(s) {
    var out = {};
    var known = (s && s.spells && s.spells.known) || [];
    for (var i = 0; i < known.length; i++) { out[known[i]] = true; }
    return out;
  }

  /*
    Where every rank stands and how far the work has got towards the next
    one, under the same keys as ranks: the class, the half, the sister half,
    each school. Both numbers, so the page can draw progress instead of
    guessing at it, and need 0 means there is nothing left to climb.
  */
  function workView(s) {
    var out = {};
    var ranks = (s && s.ranks) || {};
    for (var key in ranks) {
      if (!P.has(ranks, key)) { continue; }
      out[key] = { rank: ranks[key], done: P.workDone(s, key), need: P.workNeeded(s, key) };
    }
    return out;
  }

  /*
    THE PROGRESS THE PANEL DRAWS, and the half of the contract the server
    owes the client.

      progress: { '<key>': { next: '<rank being climbed to>', done: n, need: n } }

    One entry per half, school or class verb that can still climb. A key at
    Master, or one that cannot climb at all, is left out entirely rather than
    sent with a null, and the whole field is left out when there is nothing
    to say. The two halves were written at the same time last round and did
    not match: this sent work with a rank in it, the panel read progress with
    a next in it, and so nothing drew at all. work is still sent beside it
    because the harness pins it; progress is the one the panel reads.
  */
  function progressView(s) {
    var out = {};
    var ranks = (s && s.ranks) || {};
    var any = false;
    for (var key in ranks) {
      if (!P.has(ranks, key)) { continue; }
      var next = P.nextRank(s, key);
      if (!next) { continue; }
      var need = P.workNeeded(s, key);
      if (!need) { continue; }
      out[key] = { next: next, done: P.workDone(s, key), need: need };
      any = true;
    }
    return any ? out : null;
  }

  /*
    THE RECIPE BOOK, AND WHY IT IS COUNTS AND NOT A LIST.

    Patrick, 21 September: 'for non mages add a button in the K menu for the
    recipe book that tells them what all they can do/make at their current
    level', 'and with their current Class/Profession/Sub, as someone could be
    a novice hunter, Master smith and a novice tailor from being taught
    tailoring from a master tailor', and 'don't be very specific because for
    like tailor there are hundreds of clothing items'.

    WHAT IS NOT SENT, AND THE MEASUREMENT THAT SETTLED IT. RECIPES_BY_ID
    carries 1728 rows. The panel is a browser inside the game, drawn over a
    running Skyrim, and the whole of the rest of the view is a few hundred
    bytes. Sending 1728 names through the property and the updateOwner script
    on every write would be the panel's own redraw problem back again, one
    order of magnitude worse, so nothing here sends a row. What goes is what
    Patrick asked for: the families, and how many of each are open.

    A FAMILY IS READ OFF THE RECORD AND NOT DECIDED HERE. Every row in the
    block carries family, written by tools\Build-RecipeTable.ps1 out of the
    output record's own kind keyword: a weapon type, an armour slot, a
    clothing slot or a Gourmet food type. 34 families across the table and
    between 1 and 11 in any one half, which is what 'not very specific'
    means for a Haberdasher with 170 garments.

    THREE THINGS A CHARACTER HOLDS, AND ALL THREE ARE ALREADY THE RULES'.
    Their own half up to their own rank; their sister half at novice, because
    classes.md gives the novice work of the other half away; and every half a
    Master of another profession taught them, also at novice and never more.
    Those are the same three cases canWork answers for the craft gate, so the
    book and the gate cannot disagree: a family counted open here is one
    craftAnswer lets through.
  */
  var BOOK_RANKS = ['novice', 'advanced', 'expert', 'master'];

  /*
    THE FIVE HALVES THAT OWN NO RECIPE AT ALL, in the words a person reads.

    Measured rather than decided. tools\recipes.json carries the same reason
    on each of these five under "why", counted over every COBJ record in the
    load order: not one names them. classes.md names all fourteen halves and
    says nothing about any of them being empty, so the sentences are this
    file's words for what the records say. They live here rather than in the
    panel because the panel is a page and a page can be edited; what a half
    owns is a fact about the build and the server is the side that holds it.
  */
  var HALF_MAKES_NOTHING = {
    bulwark: 'Warriors do not craft. Bulwark is a half of how you fight, and what it learns is maneuvers rather than recipes. There is nothing in the game records for it to make.',
    berserker: 'Warriors do not craft. Berserker is a half of how you fight, and what it learns is maneuvers rather than recipes. There is nothing in the game records for it to make.',
    blightbrewer: 'Skyrim has no alchemy recipes. A potion is worked out from the effects its ingredients share, in the alchemy menu, with no recipe involved at all, so your poisons are mixed there and not from a book.',
    physicker: 'Skyrim has no alchemy recipes. A potion is worked out from the effects its ingredients share, in the alchemy menu, with no recipe involved at all, so your medicines are mixed there and not from a book.',
    wardweaver: 'Enchanting a cuirass or a robe is the enchanting table and not a recipe. The only enchanting recipes in this build are staves, and a staff is a weapon, so they belong to the Bladebinder.'
  };
  var HALF_MAKES_NOTHING_UNKNOWN = 'Nothing in this build carries a recipe for this half.';
  var BOOK_NO_PROFESSION = 'You have no profession yet, so there is nothing here to make. Pick one and its half on the Profession card and this fills with that half\'s work.';
  var BOOK_NO_HALF = 'You have a profession but no half of it yet. Pick the half you will make your own and this fills with its work.';

  /*
    Every half in the block, with its families and how its rows fall across
    the four ranks. Counted once, on the first call, and never again: the
    block is 1728 rows and the panel is written on every property change.

    Built lazily rather than at load, because RECIPES_BY_ID is assigned in
    another part of the file and a harness that runs these blocks in a
    different order would otherwise count an empty table once and cache it.
  */
  var bookIndexes = {};

  /* A race-locked output is not somebody's recipe. Keep the book on the
     same gate as onCraft: level, half and race all have to agree before a
     row contributes to the page. Unknown race data is left open so a
     load-order read failure never hides ordinary work. */
  function recipeRaceMatches(actorId, row) {
    if (!row || !row.race) { return true; }
    var mine = raceOf(actorId);
    if (!mine) { return true; }
    return mine.indexOf(String(row.race).toLowerCase()) !== -1;
  }

  function recipeIndex(actorId) {
    var race = '';
    try { race = raceOf(actorId); } catch (e) { race = ''; }
    var cacheKey = race || '*';
    if (bookIndexes[cacheKey]) { return bookIndexes[cacheKey]; }
    /*
      NO TABLE IS NO BOOK, and it is not an exception either. The recipe block
      is written into this file by tools\Build-RecipeTable.ps1 and lives
      several thousand lines above this one, so this block names something
      another block owns. Reading it through a try is the difference between
      a missing table drawing no recipe book and a missing table throwing
      inside writeState, which is every property write for every person.
      Measured on 21 September: a harness that ran the character block on its
      own, with no recipe block beside it, died with ReferenceError at the
      first stateOf. The answer is not cached, so a table that arrives later
      is still counted.
    */
    var table = null;
    try { table = RECIPES_BY_ID; } catch (e) { table = null; }
    if (!table || typeof table !== 'object') { return null; }
    var out = {};
    for (var desc in table) {
      if (!P.has(table, desc)) { continue; }
      var row = table[desc];
      if (!row || typeof row !== 'object') { continue; }
      if (!recipeRaceMatches(actorId, row)) { continue; }
      if (row.roll) { continue; }
      var half = String(row.half || '').toLowerCase();
      if (!half) { continue; }
      if (!P.has(out, half)) { out[half] = { total: 0, byRank: {}, openByRank: {}, families: [], famAt: {} }; }
      var h = out[half];
      var fam = String(row.family || '') || HALF_MAKES_NOTHING_UNKNOWN;
      if (!P.has(h.famAt, fam)) {
        h.famAt[fam] = { name: fam, total: 0, byRank: {}, openByRank: {} };
        h.families.push(h.famAt[fam]);
      }
      var f = h.famAt[fam];
      var rk = String(row.rank || 'novice').toLowerCase();
      if (BOOK_RANKS.indexOf(rk) < 0) { rk = 'novice'; }
      h.total++;
      f.total++;
      h.byRank[rk] = (P.has(h.byRank, rk) ? h.byRank[rk] : 0) + 1;
      f.byRank[rk] = (P.has(f.byRank, rk) ? f.byRank[rk] : 0) + 1;
      /*
        AND THE SAME COUNT AGAIN OVER THE ROWS SKYRIM WILL ACTUALLY LIST. Added
        21 September. Every row above carries open, written by
        tools\Build-RecipeTable.ps1 and documented in the block header: open is
        true when the recipe carries no condition of its own, and a row with
        open false needs an item, a spell or a vanilla perk first, which
        Skyrim's own crafting menu decides on the machine in front of the
        person before the server is ever asked. This loop ignored it, and the
        panel's "open to you right now" was counting rows nobody will ever be
        offered.

        Measured against the shipped table on 21 September, joined to the needs
        lists in tools\recipes.json:
          a fresh Hearthcook at novice: 49 rows at or under the rank, 48 of
            them behind a HasPerk condition for a perk nobody here can hold,
            so 1 is real and the bar read 49
          a Cook/Confectioner at novice: 7 rows, all 7 behind two vanilla
            perks, so 0 are real and the column read 7 of 28
          an Enchanter/Bladebinder at master: 161 rows, 160 behind a HasSpell
            the server itself evaluates and 1 behind the Aetherium Crest, so 0
            are real and the column read 161 of 161
        tools\recipes.json already said all three in as many words under
        behindAVanillaPerk and nothingToMakeOnDayOne. The panel was the only
        thing disagreeing with it.

        byRank is kept beside it rather than replaced, because the difference
        between the two is what is waiting on a condition, and that number is
        worth a sentence on the page instead of a silence.
      */
      if (row.open === true) {
        h.openByRank[rk] = (P.has(h.openByRank, rk) ? h.openByRank[rk] : 0) + 1;
        f.openByRank[rk] = (P.has(f.openByRank, rk) ? f.openByRank[rk] : 0) + 1;
      }
    }
    bookIndexes[cacheKey] = out;
    return out;
  }

  /** Rows at this rank and every rank under it, which is what a rank opens. */
  function openUpTo(byRank, rank) {
    var top = BOOK_RANKS.indexOf(String(rank || 'novice'));
    if (top < 0) { top = 0; }
    var n = 0;
    for (var i = 0; i <= top; i++) {
      if (P.has(byRank, BOOK_RANKS[i])) { n += byRank[BOOK_RANKS[i]]; }
    }
    return n;
  }

  /** The lowest rank that holds any row at all, or null for a half with none. */
  function lowestRungWithWork(byRank) {
    for (var i = 0; i < BOOK_RANKS.length; i++) {
      if (P.has(byRank, BOOK_RANKS[i]) && byRank[BOOK_RANKS[i]] > 0) { return BOOK_RANKS[i]; }
    }
    return null;
  }

  /** True when the key is a half of a profession, rather than a mage's school. */
  function isCraftHalf(key) {
    var profs = P.TABLE.professions;
    for (var prof in profs) {
      if (!P.has(profs, prof)) { continue; }
      if (P.has(profs[prof].halves, key)) { return true; }
    }
    return false;
  }

  /*
    One half's page of the book: what is open to this person in it, out of
    what the half holds, family by family.

    Only the families with something open are listed. Patrick asked what
    somebody can make at their current level, and a family with nothing open
    is not an answer to that; the half's own open and total say how much of
    it is still ahead. A half with nothing open at all carries why instead,
    so the page is a sentence rather than an empty box.
  */
  function bookHalf(key, how, rank, actorId) {
    var idx = recipeIndex(actorId) || {};
    var got = P.has(idx, key) ? idx[key] : null;
    var out = { key: key, name: nameOf(key), how: how, rank: rank,
                open: 0, locked: 0, total: got ? got.total : 0, families: [] };
    if (!got || !got.total) {
      out.why = P.has(HALF_MAKES_NOTHING, key) ? HALF_MAKES_NOTHING[key] : HALF_MAKES_NOTHING_UNKNOWN;
      return out;
    }
    /*
      TWO NUMBERS AND NOT ONE. open is what the crafting menu will list for
      somebody standing at this rank: rows at or under the rank that carry no
      condition. locked is the rest of what the rank reaches, every one of them
      waiting on an item, a spell or a vanilla perk that Skyrim checks before
      the server is asked. Counting the two together as open is what made the
      panel promise a new Hearthcook 49 recipes when 1 of them could be made.
    */
    out.open = openUpTo(got.openByRank, rank);
    out.locked = openUpTo(got.byRank, rank) - out.open;
    for (var i = 0; i < got.families.length; i++) {
      var f = got.families[i];
      var open = openUpTo(f.openByRank, rank);
      if (!open) { continue; }
      out.families.push({ name: f.name, open: open, total: f.total,
                          locked: openUpTo(f.byRank, rank) - open });
    }
    out.families.sort(function (a, b) { return b.open - a.open; });
    if (!out.open) {
      /*
        WHICH OF THE TWO WALLS IT IS, because they are not the same answer and
        the old sentence gave the rank one to both. A Confectioner at novice has
        7 rows on their own rung and cannot make one of them: telling that
        person the cheapest thing their half makes is novice work, and that rank
        comes from doing the work, is telling them to climb a ladder that is not
        in their way.
      */
      if (out.locked > 0) {
        out.why = 'Your rank reaches ' + out.locked + ' of these and Skyrim will not list one of them. ' +
                  'Each carries a condition of its own, a perk or a spell or something you have to be ' +
                  'holding, and the crafting menu decides that before the server is asked.';
      } else {
        var rung = lowestRungWithWork(got.byRank);
        out.why = 'Nothing in this half is open to you yet. The cheapest thing it makes is ' +
                  rankName(rung) + ' work, and rank comes from doing the work.';
      }
    }
    return out;
  }

  /*
    The whole book, or null when there is no book to draw.

    null is a mage with no craft half taught to them: they have the spell
    book and the recipe book is not theirs. Everybody else gets an object,
    even with nothing in it, because a character who left their profession
    for later has to be told that is why the page is empty rather than shown
    a blank.
  */
  function bookView(s, actorId) {
    // No table, no book. See recipeIndex: this block names something another
    // block owns, and a build that shipped without the recipes draws no
    // recipe section rather than fourteen halves that all make nothing.
    if (!recipeIndex(actorId)) { return null; }
    var halves = [];
    var seen = {};
    var prof = s && s.prof;
    var own = s && s.half;
    if (own) {
      halves.push(bookHalf(own, 'own', P.rankOf(s, own) || 'novice', actorId));
      seen[own] = true;
    }
    /*
      EVERY HALF IS READ AT THE RANK THE STATE HOLDS, INCLUDING THESE TWO, and
      that is the point rather than a shortcut. The two ceilings are rankUp's:
      a taught half is refused a step outright, so its rank never leaves
      novice, and the sister half is refused one unless a Master of it has
      taken the person on, which classes.md allows in as many words. Writing
      novice in here instead would be this function keeping a second copy of
      a rule, and the copy would be wrong for the one character whose Master
      did take them on. Asking rankOf is asking exactly what canWork asks, so
      a family counted open here is one the craft gate lets through.
    */
    var sister = (prof && own) ? P.sisterOf(prof, own) : null;
    if (sister && !P.has(seen, sister)) {
      halves.push(bookHalf(sister, 'sister', P.rankOf(s, sister) || 'novice', actorId));
      seen[sister] = true;
    }
    var taught = (s && s.taught) || [];
    for (var i = 0; i < taught.length; i++) {
      var t = taught[i];
      if (P.has(seen, t) || !isCraftHalf(t)) { continue; }
      halves.push(bookHalf(t, 'taught', P.rankOf(s, t) || 'novice', actorId));
      seen[t] = true;
    }
    if (!halves.length) {
      if (prof === 'mage') { return null; }
      return { halves: [], none: prof ? BOOK_NO_HALF : BOOK_NO_PROFESSION };
    }
    return { halves: halves, none: null };
  }

  /*
    What the panel is told. Not the whole state: the panel marks what is
    yours and shows rank and points, and nothing on the client needs more.
  */
  /*
    THE PROPERTY PAGE, and it only exists once somebody has something on it.

    Patrick, 21 September: "for non stewards once they claim a house or have a
    key to a house a property button should appear in the K menu that lists the
    Properties and wether they own them or not".

    So it is two lists in one, and the row says which it is. A place you hold is
    yours; a place you carry a key to is not, and saying so plainly is the point
    of the page. Somebody with neither gets no page at all, which is what makes
    the button appear rather than sit there empty.

    A KEY IS READ OUT OF THE PACK, not out of a register, because there is no
    register of keys and deliberately so: keys are given away and pickpocketed
    with nobody telling the server. That means this walks the pack once per
    draw, which is why it stops at the first page's worth: somebody carrying
    forty keys is a locksmith, and a list of forty is not a page anybody reads.

    STEWARDS ARE NOT HERE. Patrick said "for non stewards", and an office holder
    seeing every property in their hold is a different page with a different
    question behind it. It is on the list and it is not this.
  */
  var PROPERTY_PAGE_MAX = 24;

  function propertyView(actorId, profileId) {
    var W = g.__thornswoodProperty;
    if (!W || !W.holderOf) { return null; }
    // Who may sleep in each place you hold tonight, with a Stop beside each
    // name (#1603). See guestsOf in the beds, in the property block.
    var B = g.__thornswoodBeds;
    var rows = [], seen = {};
    try {
      /*
        AND THE RENT OWED ON EACH (#1637): what you hold is on this page and
        not behind a typed /deed, rent with it. Counted up to now first, the
        same count /rent makes, so the page and the steward agree.
      */
      if (W.rentDue) { W.rentDue(); }
      var claims = W.claims();
      for (var b in claims) {
        if (!Object.prototype.hasOwnProperty.call(claims, b)) { continue; }
        var held = W.holderOf(b);
        if (!held || held.by !== profileId) { continue; }
        seen[b] = true;
        var rent = held.rent ? { amount: Number(held.rent.amount) || 0,
                                 every: Number(held.rent.everyDays) || 7,
                                 owed: Number(held.rent.owed) || 0,due:(Number(held.rent.since)||Number(held.at)||0)+(Number(held.rent.everyDays)||7)*86400000 } : null;
        rows.push({ ...W.pageRow(b), mine: true, since: held.at, lapses: W.lapsesAt(held), locked: W.buildingLocked(b), rent: rent, tax: W.taxOn ? W.taxOn(b, null) : 0,
                    before: 0,
                    master: !!(W.holdsMasterKey && W.holdsMasterKey(actorId, b)),
                    // Its weekly upkeep (#4564): when it falls due, missed, and a mending under way.
                    upkeep: W.upkeepOf ? W.upkeepOf(b) : null,
                    keyed: W.holdsKey(actorId, b), b: b,
                    sleep: (B && B.guestsOf) ? B.guestsOf(b) : [] });
      }
      // And the farm, one a person: ground with no building on it, which is
      // the farming block's own claim (#1637). See farmOf there.
      var F = g.__thornswoodFarming;
      var farm = (F && F.farmOf) ? F.farmOf(profileId) : null;
      if (farm) {
        var S = g.__thornswoodSocial;
        rows.push({ name: 'Your farm', mine: true, farm: true, lapses: farm.lapses, tax: W.taxOn ? W.taxOn(null, farm.hold) : 0,
                    where: S && S.placeWords ? S.placeWords(farm.cell, farm.pos) : '',
                    crops: farm.sown ? farm.sown + (farm.sown === 1 ? ' plot sown' : ' plots sown') : 'nothing sown',
                    at: W.spotOf(farm.cell, farm.pos, 'Your farm') });
      }
      // And the weekly tax owed to each hold, for what stands in it (countTaxes, the property block).
      (W.taxesOf ? W.taxesOf(profileId) : []).forEach(function (t) {
        rows.push({ name: 'Tax owed to ' + t.where, mine: false, taxOwed: t.owed, where: t.where });
      });
      // And the storage you claimed (#7471): a chest of your own somewhere, with the
      // days it has left and its form for Give it up. See STORAGE in the property block.
      var stores = W.storageOf ? W.storageOf(profileId) : [];
      for (var si = 0; si < stores.length; si++) {
        rows.push(Object.assign({ mine: true, storage: true }, stores[si]));
      }
      // A master key somebody handed you, while it still works (#2254): it
      // opens the door and turns the lock, so its row says both.
      var masters = W.masterKeysOf ? W.masterKeysOf(actorId) : [];
      for (var mi = 0; mi < masters.length && rows.length < PROPERTY_PAGE_MAX; mi++) {
        var mb = masters[mi];
        if (seen[mb]) { continue; }
        seen[mb] = true;
        var mh = W.holderOf(mb);
        rows.push({ ...W.pageRow(mb), mine: false, locked: !!mh && W.buildingLocked(mb),
                    keyed: true, master: true, by: mh ? mh.name : null, b: mb });
      }
      // Then the places somebody let you into. A key to a building you already
      // hold is not a second row: it is the same house and the row above says
      // you carry a key to it.
      var inv = null;
      try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
      var entries = (inv && inv.entries) || [];
      var keyId = idOf(W.KEY);
      for (var i = 0; i < entries.length && rows.length < PROPERTY_PAGE_MAX; i++) {
        var e = entries[i];
        if (!e || !(e.count > 0) || e.baseId !== keyId) { continue; }
        var label = String(e.name || '');
        for (var b2 in BUILDING_NAME) {
          if (!Object.prototype.hasOwnProperty.call(BUILDING_NAME, b2)) { continue; }
          if (label !== W.keyLabel(b2) || seen[b2]) { continue; }
          seen[b2] = true;
          var h2 = W.holderOf(b2);
          rows.push({ ...W.pageRow(b2), mine: false, locked: !!h2 && W.buildingLocked(b2),
                      keyed: true, by: h2 ? h2.name : null, b: b2 });
          break;
        }
      }
      /*
        AND WHAT YOU STILL OWE ON A PLACE YOU NO LONGER HOLD (#3893): the
        deed went to somebody else and the debt stayed yours, so it is here,
        where you would look, and not only on the steward's page. Read it
        after holderOf has ended any unused claims above. The first look at
        the page can itself move the last rent into arrears (#5058).
      */
      var before = {};
      var arrears = W.arrears ? W.arrears() : {};
      for (var a in arrears) {
        if (!Object.prototype.hasOwnProperty.call(arrears, a)) { continue; }
        for (var ai = 0; ai < arrears[a].length; ai++) {
          if (arrears[a][ai].by === profileId) { before[a] = arrears[a][ai].owed; }
        }
      }
      // The places you owe on from before, on the row of a key you carry to one, or a row of their own.
      for (var ob in before) {
        if (!Object.prototype.hasOwnProperty.call(before, ob)) { continue; }
        var onRow = rows.find(function (x) { return x.b === ob; });
        if (onRow) {
          if (onRow.mine) { onRow.before = before[ob]; }
          else { onRow.owes = before[ob]; }
          continue;
        }
        if (seen[ob] || rows.length >= PROPERTY_PAGE_MAX) { continue; }
        seen[ob] = true;
        var oh = W.holderOf(ob);
        rows.push({ ...W.pageRow(ob), mine: false, owes: before[ob], by: oh ? oh.name : null, b: ob });
      }
    } catch (e) {
      clog('the property page threw, so it is left off:', e);
      return null;
    }
    if (!rows.length) { return null; }
    rows.sort(function (a, b) {
      if (a.mine !== b.mine) { return a.mine ? -1 : 1; }
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });
    var stalls=g.__thornswoodStalls;
    if(stalls&&stalls.ownerClaims)rows=rows.concat(stalls.ownerClaims(actorId,profileId));
    return rows;
  }

  /*
    actorId is here for the needs block and nothing else: hunger, thirst and
    exhaustion live on the character rather than in the rules state, because
    they move with the clock rather than with a choice. Everything else in
    this function reads s. A null actorId simply leaves the meters off the
    view, which is what a caller with no character in hand should get.
  */
  /*
    The needs block's two answers, asked for safely.

    Both are guarded rather than assumed, because this block loads before the
    needs block at the end of the file and a hot reload can leave either one
    missing for a tick. A character sheet that draws without the meters is a
    small loss; one that throws is the whole panel gone.
  */
  function withNeeds(actorId, base) {
    var n = g.__thornswoodNeeds;
    if (!n || !actorId) { return base; }
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; }
    }
    try {
      var pen = n.effects(actorId, n.settle(actorId));
      for (var av in pen) {
        if (!Object.prototype.hasOwnProperty.call(pen, av)) { continue; }
        out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + pen[av];
      }
    } catch (e) { return base; }
    return out;
  }

  /*
    And what a warrior's maneuver adds while it lasts (#1386): Rush's +4
    speed for five seconds. Folded into the same map for the same reason the
    needs are: the client SETS each value to the total it is given, so a
    second map would overwrite the first. The maneuvers block loads after
    this one and is asked at write time.
  */
  function withManeuvers(actorId, base) {
    var mv = g.__thornswoodManeuvers;
    if (!mv || !mv.effects || !actorId) { return base; }
    var add = null;
    try { add = mv.effects(actorId); } catch (e) { return base; }
    if (!add) { return base; }
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; }
    }
    for (var av in add) {
      if (!Object.prototype.hasOwnProperty.call(add, av)) { continue; }
      out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + add[av];
    }
    return out;
  }

  /*
    And what a running skill perk adds while it lasts (#1385): Font of
    Magic's 15 seconds of free spells, on each school's cost value. Folded in
    for the same reason as the maneuvers, and asked at write time because the
    skill perks block loads after this one.
  */
  function withPerks(actorId, base) {
    var pk = g.__thornswoodPerks;
    if (!pk || !pk.effects || !actorId) { return base; }
    var add = pk.effects(actorId);
    if (!add) { return base; }
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; }
    }
    for (var av in add) {
      if (!Object.prototype.hasOwnProperty.call(add, av)) { continue; }
      out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + add[av];
    }
    return out;
  }

  /*
    And restoration strain while it lasts (#1387): the rising cost and the
    20 seconds refused, from the college block, folded in for the same
    reason as the maneuvers and asked at write time for the same reason.
    Withered too, last, because it is a share of what the rest add up to.
  */
  function withCollege(actorId, base) {
    var co = g.__thornswoodCollege;
    if (!co || !co.effects || !actorId) { return base; }
    // The map so far goes in: withered takes a fifth of the health and
    // magicka it already holds (#1387).
    var add = co.effects(actorId, undefined, base);
    if (!add) { return base; }
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; }
    }
    for (var av in add) {
      if (!Object.prototype.hasOwnProperty.call(add, av)) { continue; }
      out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + add[av];
    }
    return out;
  }

  /* The College page in the Esc menu (#1387): what a semester hands this character and when the next one opens. */
  function collegeView(actorId, s) {
    var co = g.__thornswoodCollege;
    var v = (co && co.view) ? co.view(s) : null;
    // The lessons they may see, and could open where they stand (#10543).
    var lessons = g.__thornswoodLessons;
    if (v && actorId && lessons) { v.lessons = lessons.viewFor(actorId, s); }
    return v;
  }

  /*
    The map the client applies, folded the way forPanel folds it: the tree,
    the needs, a running maneuver, a running perk and restoration strain
    (#1387). The maneuvers block
    reads its stamina to know a person's real most (#1386): the tree's
    Endurance and the needs' penalties are on it. A change to the fold in
    forPanel is a change here too.
  */
  function withSkirmish(actorId, effects) {
    if (!skirmishing.has(actorId)) { return effects; }
    return Object.assign({}, effects, { speedMult: (effects.speedMult || 0) + SKIRMISH_SPEED });
  }

  /*
    And a Raven Rock shrine blessing while it lasts (#8580): Azura's magic
    resistance, Boethiah's one-handed damage or Mephala's poison resistance,
    from shrineBlessingEffects in the scripted activators block. Folded in
    last for the same reason as the rest: the client sets each value to the
    one total it is sent. One blessing is stored at a time, so these never
    stack with each other or with a Divine blessing.
  */
  function withShrine(actorId, base) {
    if (!actorId || typeof shrineBlessingEffects !== 'function') { return base; }
    var add = null;
    try { add = shrineBlessingEffects(actorId); } catch (e) { return base; }
    if (!add) { return base; }
    var out = {};
    for (var k in base) {
      if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; }
    }
    for (var av in add) {
      if (!Object.prototype.hasOwnProperty.call(add, av)) { continue; }
      out[av] = (Object.prototype.hasOwnProperty.call(out, av) ? out[av] : 0) + add[av];
    }
    return out;
  }

  function effectsOf(actorId) {
    return withShrine(actorId, withSkirmish(actorId,
      withCollege(actorId, withPerks(actorId, withManeuvers(actorId, withNeeds(actorId, P.treeApplies(stateOf(actorId))))))));
  }

  function skirmishTick(online, now) {
    var chargen = g.__thornswoodChargen;
    for (var previous of skirmishing) {
      if (!online.has(previous)) { skirmishing.delete(previous); }
    }
    for (var actorId of online) {
      var race = raceOf(actorId);
      var eligible = (race === '1rieklingbluerace' || race === '1rieklingpurplerace') &&
        !(chargen && chargen.isChoosing && chargen.isChoosing(actorId));
      var down = eligible && mp.get(actorId, 'thornswoodDown');
      var sprinting = eligible && !mp.get(actorId, 'isDead') && !(down && down.down) &&
        mp.callPapyrusFunction('method', 'ObjectReference', 'GetAnimationVariableBool',
          { type: 'form', desc: mp.getDescFromId(actorId) }, ['IsSprinting']);
      var active = false;
      if (sprinting) {
        var times = mp.get(actorId, SKIRMISH_PROPERTY);
        if (!times || now >= times.readyAt) {
          times = { until: now + SKIRMISH_DURATION, readyAt: now + SKIRMISH_COOLDOWN };
          mp.set(actorId, SKIRMISH_PROPERTY, times);
        }
        active = now < times.until;
      }
      if (active === skirmishing.has(actorId)) { continue; }
      if (active) { skirmishing.add(actorId); } else { skirmishing.delete(actorId); }
      writeState(actorId, stateOf(actorId), true);
      if (!g.__thornswoodCharacter.writeSucceeded(actorId)) {
        if (active) { skirmishing.delete(actorId); } else { skirmishing.add(actorId); }
      }
    }
  }

  function publishRestorationCost(actorId, effects) {
    var native;
    try {
      native = mp.get(actorId, 'valueAdds');
    } catch (e) {
      if (String(e && e.message) === "Property 'valueAdds' doesn't exist") { return; }
      throw e;
    }
    if (!native || typeof native !== 'object') { return; }
    var cost = Number(effects && effects.RestorationMod) || 0;
    if ((Number(native.RestorationMod) || 0) === cost) { return; }
    if (cost) { native.RestorationMod = cost; }
    else { delete native.RestorationMod; }
    mp.set(actorId, 'valueAdds', native);
  }

  /*
    A warrior's maneuvers, for the panel the maneuver key opens (#1386). The
    maneuvers block owns the rows and loads after this one, so it is asked at
    write time; absent for somebody who holds none.
  */
  function maneuversView(actorId, s) {
    var mv = g.__thornswoodManeuvers;
    if (!mv || !mv.view || !actorId) { return null; }
    try { return mv.view(actorId, s); } catch (e) {
      clog('the maneuvers view threw for', actorId.toString(16) + ':', e);
      return null;
    }
  }

  /*
    WHAT A MASTER WEAVER'S GARMENTS CARRY (#1398). Patrick's answer on #1398:
    the tailor picks one per garment, warmth or armour. The pick is on the
    profession card on K, whose two buttons send /pick weave warmth and
    /pick weave armour (nobody types either), and it is kept on the character
    as weave until they press the other. wovenOutput reads it at the craft.
    Warmth until they pick armour, which is what every garment woven before
    there was a pick carries. null for anybody who does not hold the perk.
  */
  function weaveOf(s) {
    if (!s || P.perks(s).indexOf('masterweaver') === -1) { return null; }
    return s.weave === 'armour' ? 'armour' : 'warmth';
  }

  /** What a Master Weaver is told when the pick is taken. */
  function weaveLine(weave) {
    if (weave === 'armour') {
      var M = g.__thornswoodManeuvers;
      var back = (M && M.WOVEN) ? Math.round(M.WOVEN.less * 100) : 0;
      return 'The garments you make now carry hidden armour' +
             (back ? ': one worn gives back ' + back + '% of each hit' : '') +
             '. They do not keep the weather off.';
    }
    var N = g.__thornswoodNeeds;
    var degrees = (N && N.NEEDS && N.NEEDS.wear && N.NEEDS.wear.woven) ? N.NEEDS.wear.woven.degrees : 0;
    return 'The garments you make now keep the weather off' +
           (degrees ? ': one worn ignores ' + degrees + ' degrees of exposure' : '') +
           '. They carry no hidden armour.';
  }

  function needsView(actorId) {
    var n = g.__thornswoodNeeds;
    if (!n || !actorId) { return null; }
    try { return n.view(actorId); } catch (e) { return null; }
  }

  function forPanel(s, creating, actorId) {
    if (!s) { return null; }
    var chargen = g.__thornswoodChargen;
    var view = {
      profession: s.prof || null,
      'class': s.cls || null,
      half: s.half || null,
      schools: s.schools || [],
      ranks: s.ranks || {},
      tree: s.tree || {},
      // Notices for the Esc menu's Inbox, each kept until it is read.
      notices: Array.isArray(s.notices) ? s.notices : [],
      starter: creating ? starterKitCatalog(actorId) : undefined,
      points: s.points || 0,
      pointOrigins: P.pointOrigins ? P.pointOrigins(s) : undefined,
      skillCap:P.TABLE&&P.TABLE.limits&&P.TABLE.limits.skillCap,
      pointEffects:P.TUNING&&P.TUNING.perPoint,
      unlocks: P.unlockChoices ? P.unlockChoices(s) : undefined,
      fishingLevel: s.fishingPolicy === 1 && s.cls === 'fisher' ? s.fishingLevel : undefined,
      /*
        The whole tree as the menu draws it (#9823): every branch, group and
        skill with the drawing's words, this character's points, and whether a
        point can go in and why not. See treeBranches in progression.
      */
      treeBranches: P.treeBranches ? P.treeBranches(s) : undefined,
      changeChoices: !creating && P.changeCost ? {
        class: {used:P.changeCount(s,'class'),cost:P.changeCost(s,'class'),then:P.changeCost(s,'class',1)},
        profession: {used:P.changeCount(s,'profession'),cost:P.changeCost(s,'profession'),then:P.changeCost(s,'profession',1)}
      } : undefined,
      perks: P.perks(s),
      // How long this character's Alteration spells hold (#9823), for the
      // front plugin to give your own machine (setCastDurationSchool).
      spellLength: P.spellLengthOf ? P.spellLengthOf(s) : 1,
      // How many times faster a weapon in each hand swings (Dual wield's points,
      // #9823), for the front plugin to play and the server to allow.
      swingSpeed: P.hitModsOf(s).dualWieldSpeedMult || 1,
      /*
        What the tree adds up to, for the client to apply: only the values
        that are not zero. The server cannot set any of them itself, because
        GetBaseActorValues computes the base values from the race record and
        would overwrite whatever was written. The per point amounts are in
        TUNING.perPoint.

        The name is the one the game plugin already reads: thornswood-front.js
        takes the view back off the page and looks at v.panel.effects. Both
        halves were written at the same time last round and did not match,
        which is the whole reason there is a contract, so this one is spelled
        the way the reader spells it.
      */
      /*
        The tree's totals AND what hunger, thirst and exhaustion take off
        them, added together into the one map the client already applies.

        Folded here rather than sent separately because treeApplyNow SETS each
        value to the total it is given: two maps would mean the second one
        overwriting the first, and whichever arrived last would be the only one
        that counted. One map, one total, and a penalty is simply a negative
        number in it. See the needs block at the end of this file.
      */
      effects: withManeuvers(actorId, withNeeds(actorId, P.treeApplies(s))),
      // What the maneuver key draws. See maneuversView.
      maneuvers: maneuversView(actorId, s),
      /*
        The three meters, for the panel to draw. Absent entirely when there is
        no character in hand or the needs block is not loaded, so a page from
        before this existed draws exactly what it drew.
      */
      needs: needsView(actorId),
      // The book and what is left to spend on it. The page reads spells by
      // name and spellPoints as a number; both names are the client's.
      spells: spellMap(s),
      spellPoints: P.spellPoints(s),
      spellFrom: s.spellFrom || {},
      // The College page: absent for somebody magic is not open to.
      college: collegeView(actorId, s),
      // Rank and progress per key. See workView.
      work: workView(s),
      home: s.home || null,
      // The last refusal, so the panel can say why under itself. The chat
      // line says the same; the panel cannot read the chat.
      note: s.note || null,
      // While creating, the panel opens itself, and the towns name the town
      // and hold of the cellar door last opened (hallDoors); the moment the
      // home is chosen this flips and the panel closes.
      creating: !!creating,
      towns: (creating && chargen) ? chargen.towns() : [],
      hallDoors: creating ? chargen?.hallDoorView?.(actorId) : undefined,
      picks: creating ? chargen?.picksOf?.(actorId) : undefined
    };
    // And a running skill perk on top of all of that (#1385): see withPerks.
    view.effects = withPerks(actorId, view.effects);
    // And restoration strain while it lasts (#1387): see withCollege.
    view.effects = withShrine(actorId, withSkirmish(actorId, withCollege(actorId, view.effects)));
    /*
      The recipe book, and only in the world. Creation is about choosing who
      you are, and a page counting what a half you have not picked yet could
      make would be answering a question nobody has asked. The moment the
      home is confirmed the panel redraws with it.
    */
    if (!creating) {
      var book = bookView(s, actorId);
      if (book) { view.book = book; }
      /*
        An Enchanter's staff spells (#1128), drawn as a spell book of its own
        and left off for everybody else. The staff spells block owns the table
        and loads after this one, so it is asked at write time.
      */
      var SS = g.__thornswoodStaffSpells;
      var staff = (SS && SS.view) ? SS.view(P, s) : null;
      if (staff) { view.staff = staff; }
      /*
        When each filled perk that waits is ready again, and Font of Magic
        while it runs (#1385), so the K panel can say so beside the perk. The
        skill perks block owns the clocks and loads after this one.
      */
      var PKV = g.__thornswoodPerks;
      var perkClocks = (PKV && PKV.clocks && actorId) ? PKV.clocks(actorId, s) : null;
      if (perkClocks) { view.perkClocks = perkClocks; }
      /*
        Magic outside the College (#8583): each tradition this character's
        faction books hold them in, with its spells, for the spell book page.
        The college block owns the reading and loads after this one.
      */
      var CO = g.__thornswoodCollege;
      var trad = (CO && CO.traditionView && CO.traditionsOf && actorId)
        ? CO.traditionView(CO.traditionsOf(actorId)) : null;
      if (trad) { view.traditions = trad; }
      // Masters and apprentices (#1634): see apprenticeView.
      var taughtView = apprenticeView(actorId, s);
      if (taughtView) { view.apprentice = taughtView; }
      // What a Master Weaver's next garments carry (#1398): see weaveOf.
      var weave = weaveOf(s);
      if (weave) { view.weave = weave; }
    }
    // Left out entirely when there is nothing to say, per the contract.
    var climbing = progressView(s);
    if (climbing) { view.progress = climbing; }
    return view;
  }

  /*
    WHAT COUNTS AS THE PANEL CHANGING, and why a flower is not it.

    Every credited yield used to call writeState, which fires updateOwner,
    which re-runs the panel's setData in that person's browser. So picking
    one nirnroot redrew the whole panel, and a morning of picking flowers
    redrew it a hundred times to move one number nobody was looking at.

    The counters are kept: the work is the record and the record is written
    every time. What is held back is the PANEL VIEW. This is everything the
    panel draws except the done numbers inside progress and work, so a write
    that only moved a counter carries no panel at all, and the updateOwner
    script sends nothing to the browser for it. The rank, the points, the
    spells, the tree, a note, anything else on the view: the panel goes and
    the browser redraws. The counters catch up with the next real change, or
    at once on /pick refresh, which asks for a redraw outright.
  */
  function drawn(view) {
    if (!view) { return ''; }
    var copy = JSON.parse(JSON.stringify(view));
    var groups = [copy.progress, copy.work];
    for (var i = 0; i < groups.length; i++) {
      for (var key in groups[i]) {
        if (P.has(groups[i], key)) { delete groups[i][key].done; }
      }
    }
    return JSON.stringify(copy);
  }

  /*
    The panel view last sent to each person, as the string above. Kept in
    memory rather than on the property, because it is bookkeeping about what
    the browser has already been told and not a fact about the character. An
    empty map after a restart costs one redraw each, which is right anyway.
  */
  var lastDrawn = {};
  var writeResults = {};

  /*
    The client side script. It runs inside skymp5-client EVERY FRAME for as
    long as the property holds a value, not once per change: the reading of
    skymp5-client that settled that is written out in full at SWING_PROPERTY
    in this file. ctx.value is whatever is on the character at that frame.
    While the server says creating, it also opens the panel, which is how
    creation lands on somebody's screen without them pressing anything.
    Everything it does is guarded, because a page that has not mounted the
    panel yet is the normal case for the first second of a session.

    SO IT COMPARES BEFORE IT DRAWS. Without that, every frame built the whole
    panel payload as a string and handed it to browser.executeJavaScript,
    sixty times a second, for the entire session. drawn() and lastDrawn above
    already hold back a WRITE that would not change the panel; this holds back
    a DRAW of a value that has not changed since the last frame, which is a
    different thing and, until now, the one nothing was holding back.

    AND IT COMPARES A MARK, NOT THE VALUE (#4785). It used to turn the whole
    value into text every frame to compare it with the last frame's: the K
    panel with its property, Office, Hair dye and Body pages, about 3 KB for
    a new character and more for staff, sixty times a second whether the
    panel was open or not. Every write that carries a panel carries sent, a
    number later than any before it on this server (sentNow), so a frame
    whose value has the sent it last drew does nothing at all, and the text
    is made only for the draw itself.

    ctx.state is one object shared by every updateOwner script on the client,
    so the key is namespaced. No state means draw, because a panel that is
    redrawn too often is a cost and one that is never drawn is a character
    sheet nobody can see.
  */
  function updateOwnerScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    try {',
      '      var front = globalThis.Thornswood;',
      '      if (front && typeof front.localCritterClass === "function") front.localCritterClass(v && typeof v === "object" ? v["class"] : null);',
      '    } catch (critterError) { ctx.sp.printConsole("Torchbug class delivery failed: " + critterError); }',
      '    if (!v || typeof v !== "object") { return; }',
      '    globalThis.thornswoodPaidUnlocks = v.unlocks && typeof v.unlocks === "object" ? v.unlocks : null;',
      // No panel on the value means the write moved a counter and nothing
      // the panel draws, so the browser is not touched at all. See drawn().
      '    if (!v.panel) { return; }',
      '    var st = ctx.state;',
      '    if (st) {',
      // "in" first: a fresh state draws whatever is there, a mark or none.
      '      if ("thornswoodPanelSent" in st && st.thornswoodPanelSent === v.sent) { return; }',
      '      st.thornswoodPanelSent = v.sent;',
      '    }',
      '    var body = JSON.stringify(v);',
      '    var open = v.panel.creating && !(v.panel.hallDoors && v.panel.hallDoors.walking) ? "window.thornswoodSkills.open();" : "";',
      '    var src = "try{if(window.thornswoodSkills){window.thornswoodSkills.setData(null," + body + ");" + open + "}}catch(e){}";',
      '    ctx.sp.browser.executeJavaScript(src);',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  try {
    mp.makeProperty(CHAR_PROPERTY, {
      isVisibleByOwner: true,
      isVisibleByNeighbors: false,
      updateOwner: updateOwnerScript(),
      updateNeighbor: ''
    });
    clog('property registered with an updateOwner script,', updateOwnerScript().length, 'chars');
  } catch (e) {
    // already made by a previous load; the script cannot be changed after
    // the fact, so a changed script needs a server restart, which a deploy is.
  }

  function readState(actorId) {
    var v = null;
    try { v = mp.get(actorId, CHAR_PROPERTY); } catch (e) { v = null; }
    if (v && typeof v === 'object' && v.v === 1) { return v; }
    return null;
  }

  /*
    A REDRAW REACHES THE PAGE (#1730). writeState's redraw is a write the
    page has to take whether anything on the panel changed or not: the
    panel's own ask (/pick refresh, sent once it is in and each time it
    opens), a refusal, the creation hall's reminder (beginCreation), an
    effect starting or ending. Measured along the way: the engine sends
    every write (CustomPropertyBinding::Set in the fork has no comparison),
    and the page draws whatever setData is handed and opens when open() is
    called. What held a repeated one back is the client's script
    (updateOwnerScript): it runs every frame, so it cannot tell a second
    write of the same value from the next frame, and it draws only a value
    unlike the one it last handed the page. A reminder is the same value as
    the reminder before it, so the panel stayed shut for somebody who closed
    it while choosing until something else on it moved. The same held back a
    refresh answering the view sent before the page was in (#1642).

    So every write that carries a panel, a redraw among them, carries sent,
    a number later than any before it on this server, and the script draws
    each sent once and compares nothing else (#4785, which made the same
    mark hold back the frames an unchanged value used to be turned into text
    for). It sits on the value beside the panel and not inside it, because it
    is about the write and not about the panel: the page draws from the
    panel (viewKey in thornswood-skills.js), and a refusal or a reminder must
    not tear its cards down. drawn() never sees it, so the signature that
    holds back an unchanged write does not count it, and a write with no
    panel leaves it off.
  */
  var lastSent = 0;
  function sentNow() {
    lastSent = Math.max(Date.now(), lastSent + 1);
    return lastSent;
  }

  /* Session time is a private field on the character. Each checkpoint counts only
     a continuously observed, authenticated session. Missing historical time is unknown. */
  function recordValue(actorId) {
    var raw=mp.get(actorId,RECORD_PROPERTY)||{},out={};
    RECORD_KEYS.forEach(function(k){var n=Number(raw[k]);out[k]=Number.isSafeInteger(n)&&n>=0?n:0;});
    // Metres on foot, and when they were last on.
    ['walked','seen'].forEach(function(k){var n=Number(raw[k]);out[k]=Number.isSafeInteger(n)&&n>0?n:0;});
    out.lastDeath=typeof raw.lastDeath==='string'?raw.lastDeath.slice(0,100):'';
    out.holds={};
    RECORD_HOLDS.forEach(function(k){var n=Number(raw.holds&&raw.holds[k]);if(Number.isSafeInteger(n)&&n>0)out.holds[k]=n;});
    var big=raw.bigFish;
    if(big&&typeof big.name==='string'&&Number(big.weight)>0)out.bigFish={name:big.name.slice(0,60),weight:Number(big.weight)};
    return out;
  }
  /* The biggest fish this character has caught at a fishing spot, in pounds. */
  function recordBigFish(actorId,name,weight) {
    try {
      if(!(Number(mp.get(actorId,'profileId'))>0)||!(weight>0))return false;
      var doc=recordValue(actorId);
      if(doc.bigFish&&doc.bigFish.weight>=weight)return false;
      doc.bigFish={name:String(name).slice(0,60),weight:weight};
      mp.set(actorId,RECORD_PROPERTY,doc);return true;
    }catch(e){clog('could not record the biggest fish',e);return false;}
  }
  function recordActivity(actorId,key,count,detail) {
    if(RECORD_KEYS.indexOf(key)<0||!Number.isSafeInteger(count)||count<1)return false;
    try {
      if(!(Number(mp.get(actorId,'profileId'))>0))return false;
      var doc=recordValue(actorId);doc[key]=Math.min(Number.MAX_SAFE_INTEGER,doc[key]+count);
      if(key==='deaths')doc.lastDeath=String(detail||'').slice(0,100);
      mp.set(actorId,RECORD_PROPERTY,doc);return true;
    }catch(e){clog('could not record character activity',key,e);return false;}
  }
  function holdHere(actorId){
    try {var economy=g.__thornswoodEconomy;var key=economy&&economy.holdOf&&economy.holdOf(actorId);return RECORD_HOLDS.indexOf(key)>=0?key:'elsewhere';}
    catch(e){return 'elsewhere';}
  }
  /*
    WALKED: how far somebody went on foot, from where they stand at each look.
    A step counts inside one cell and up to what the fastest runner covers, so
    a door, a carriage and a gallop are none of it; a horse at a walk is.
  */
  var UNITS_A_METRE=70, RUN_MOST=0.65;   // units a millisecond
  function walk(actorId,session,step){
    var cell=String(mp.get(actorId,'worldOrCellDesc')||''),pos=mp.get(actorId,'pos'),was=session.stood;
    session.stood={cell:cell,pos:pos};
    if(!was||was.cell!==cell||!Array.isArray(pos)||!Array.isArray(was.pos)||!(step>0))return;
    var far=Math.hypot(pos[0]-was.pos[0],pos[1]-was.pos[1]);
    if(far/step<=RUN_MOST)session.walked=(session.walked||0)+far/UNITS_A_METRE;
  }
  /* When a character was last on, or 0 when that was before it was kept. */
  function lastOn(actorId){return recordValue(actorId).seen;}
  function flushHolds(actorId,session){
    if(playedIdentity(actorId)!==session.identity||!session.holds||!Object.keys(session.holds).length)return;
    var doc=recordValue(actorId),metres=Math.floor(session.walked||0);
    doc.walked+=metres;session.walked=(session.walked||0)-metres;
    doc.seen=session.at;
    Object.keys(session.holds).forEach(function(k){doc.holds[k]=Math.min(Number.MAX_SAFE_INTEGER,(doc.holds[k]||0)+session.holds[k]);});
    mp.set(actorId,RECORD_PROPERTY,doc);session.holds={};
  }
  function recordsFor(actorId){
    var doc=recordValue(actorId),session=playedSessions.get(actorId);
    if(session&&session.identity===playedIdentity(actorId)&&session.holds)Object.keys(session.holds).forEach(function(k){doc.holds[k]=(doc.holds[k]||0)+session.holds[k];});
    if(session&&session.identity===playedIdentity(actorId))doc.walked+=Math.floor(session.walked||0);
    var committed=mp.get(actorId,COMMITTED_ACTIVITY_PROPERTY)||{};
    ACTIVITY_KEYS.forEach(function(k){var n=committed[k];if(Number.isSafeInteger(n)&&n>=0)doc[k]=n;});
    var stalls=g.__thornswoodStalls;
    if(stalls && typeof stalls.salesOf==='function') {
      var market=stalls.salesOf(actorId);doc.stallSold=market.sold;doc.stallGold=market.gold;
    }
    return doc;
  }
  function flushPlayed(actorId, session) {
    if (playedIdentity(actorId) !== session.identity) return;
    if (!session.carry) { flushHolds(actorId,session); return; }
    var total = Number(mp.get(actorId, PLAYED_PROPERTY));
    if (!Number.isFinite(total) || total < 0) total = 0;
    mp.set(actorId, PLAYED_PROPERTY, total + session.carry);
    session.carry = 0;
    flushHolds(actorId,session);
  }

  function playedIdentity(actorId) {
    var pid = Number(mp.get(actorId, 'profileId'));
    if (!pid) return '';
    return String(pid) + ':' + (typeof mp.getActorRuntimeIdentity === 'function' ? String(mp.getActorRuntimeIdentity(actorId)) : '');
  }

  function playedTick(online, now) {
    for (var actor of playedSessions.keys()) {
      if (!online.has(actor)) {
        try { flushPlayed(actor, playedSessions.get(actor)); } catch (e) { /* actor was already removed */ }
        playedSessions.delete(actor);
      }
    }
    var cg = g.__thornswoodChargen;
    for (var actorId of online) {
      try {
        var profile = Number(mp.get(actorId, 'profileId'));
        var trust = g.__thornswoodPassTrusts;
        if (!profile || (trust && !trust(profile)) || (cg && cg.inCreation && cg.inCreation(actorId))) {
          playedSessions.delete(actorId);
          continue;
        }
        var identity = playedIdentity(actorId);
        var previous = playedSessions.get(actorId);
        if (!previous || previous.identity !== identity) {
          playedSessions.set(actorId, {identity: identity, at: now, carry: 0, hold:holdHere(actorId), holds:{}});
          continue;
        }
        var step = now - previous.at;
        previous.at = now;
        var hold=holdHere(actorId);
        if (step > 0 && step <= 5000) {
          previous.carry += step;
          walk(actorId, previous, step);
          if(previous.hold===hold){previous.holds=previous.holds||{};previous.holds[hold]=(previous.holds[hold]||0)+step;}
        }
        previous.hold=hold;
        if (previous.carry >= 30000) {
          flushPlayed(actorId, previous);
          if (g.__thornswoodPurse) g.__thornswoodPurse.check(actorId);
        }
      } catch (e) { clog('could not checkpoint character play time', actorId, e); }
    }
  }

  function identityTime(actorId) {
    var played = Number(mp.get(actorId, PLAYED_PROPERTY));
    var creation = mp.get(actorId, 'thornswoodChargen');
    var session = playedSessions.get(actorId);
    return {
      created: creation && creation.stage === 'done' && Number.isFinite(creation.at) ? creation.at : null,
      trackedMs: (Number.isFinite(played) && played > 0 ? played : 0) + (session && session.identity === playedIdentity(actorId) ? session.carry : 0)
    };
  }

  // Ride a horse and Fight from the saddle are bought wherever the engine
  // seats riders (its mount authority), on every server: features ship on,
  // so no realm or setting turns them off (Patrick, 23 Dec 2026: he could
  // not find Ride a horse; it was offered on Dev only). The Dev-only test
  // list that let named characters ride without the skill went with it.
  function mountedPolicy(actorId, s) {
    s.mountPolicy = 0;
    s.mountPurchases = 0;
    delete s.mountTest;
    if (!('supportsMountAuthority' in mp) || typeof mp.supportsMountAuthority !== 'function') return;
    try {
      if (mp.supportsMountAuthority() !== true) return;
      s.mountPolicy = 1;
      s.mountPurchases = 1;
    } catch (e) { clog('could not resolve mounted skill capability for', actorId, e); }
  }

  function writeState(actorId, s, redraw, nativeTome) {
    var expected = null;
    writeResults[actorId] = false;
    if (s.spellHistory) {
      expected = readState(actorId);
      var knowledge = g.__thornswoodCharacterKnowledge;
      if (!knowledge) { throw new Error('The atomic spell writer is not running.'); }
      var active = knowledge.prepare(s);
      if (!active.ok) { throw new Error('Could not prepare active knowledge: ' + active.why); }
      if (nativeTome) {
        var eligible = function (a, b) { return (a || []).every(function (x, i) { return b.indexOf(x) >= 0 && a.indexOf(x) === i; }); };
        if (!eligible(s.spells && s.spells.known, active.state.spells.known) || !eligible(s.staffSpells, active.state.staffSpells)) {
          throw new Error('The tome would grant knowledge that is not currently eligible.');
        }
        // Native ReadBookEvent will add only the tome's own spell. Historical
        // extras made eligible by this study remain latent until an atomic
        // refresh can publish them in the book and engine together.
        active.state.spells.known = ((s.spells && s.spells.known) || []).slice();
        active.state.staffSpells = (s.staffSpells || []).slice();
      }
      s = active.state;
    }
    s.v = 1;
    // A class, a profession, a half or a school once placed points of its own
    // and kept a record of them (placed). Nothing places points now (Patrick,
    // 17 and 23 Dec 2026); settleEveryone below takes them back once.
    // New records explicitly opt in to the matching native unlock policy.
    if (!s.unlocks || typeof s.unlocks !== 'object' || Array.isArray(s.unlocks)) s.unlocks = {};
    // A pre-upgrade merchant purchase may still be waiting for its credit.
    // New purchases use the native capacity reservation; install the bow gate
    // only after all older pending work for this character has settled.
    if ('validateInventoryAdmission' in mp && typeof mp.validateInventoryAdmission === 'function' && s.bowPolicy !== 1) {
      var merchantTrade = g.__thornswoodMerchantTrade;
      try { if (merchantTrade && merchantTrade.questReady(actorId)) s.bowPolicy = 1; }
      catch (eBow) { /* Old pending purchases must finish before opt-in. */ }
    }
    // The native server owns water geometry and worn heavy armour. Old
    // engines keep the option unavailable and do not charge skill points.
    s.swimPolicy = 0;
    if ('supportsHeavyArmourSwimming' in mp && typeof mp.supportsHeavyArmourSwimming === 'function') {
      try { if (mp.supportsHeavyArmourSwimming() === true) s.swimPolicy = 1; }
      catch (eSwim) { /* Capability must be positively confirmed. */ }
    }
    mountedPolicy(actorId, s);
    // The fishing skills are for sale while the fish are in the load order.
    var angling = g.__thornswoodFishing;
    s.fishingPolicy = angling && angling.ready() ? 1 : 0;
    s.fishingLevel = angling ? angling.level(s.fishingXp) : 0;
    // forPanel is what the client sees; the rules state is what is stored.
    // Both travel in the one property so the panel never sees a half state.
    var chargen = g.__thornswoodChargen;
    var view = forPanel(s, !!(chargen && chargen.isChoosing(actorId)), actorId);
    /*
      The property page needs the actor and the profile, which forPanel is not
      handed: it is given the rules state and the rules know nothing about
      buildings. So it is added here, where both are in hand, and left off
      entirely when there is nothing on it.
    */
    if (view && !view.creating) {
      var pid = 0;
      try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
      var race = '';
      try {
        var appearance = mp.get(actorId, 'appearance');
        race = appearance && g.__thornswoodRaceName ? g.__thornswoodRaceName(appearance.raceId) : '';
      } catch (eIdentity) { race = ''; }
      view.identity = { profile: pid, name: personName(actorId), race: race };
      try { var books=g.__thornswoodBooks; if(books&&books.membershipFacts)view.identity.memberships=books.membershipFacts(pid); }catch(eMembership){clog('could not read membership facts',eMembership);}
      try { var facts=g.__thornswoodOwnRoleFacts; if(facts)view.identity.discord=facts(pid); }catch(eRoles){clog('could not read role facts',eRoles);}
      var quests=g.__thornswoodQuests,property=g.__thornswoodProperty;
      try {
        if(pid>0)view.activeQuests={board:property&&property.jobsOf?property.jobsOf(pid,true):[],guild:quests&&quests.activeView?quests.activeView(actorId):[],
          finished:(property&&property.finishedOf?property.finishedOf(pid):[]).concat(quests&&quests.finishedView?quests.finishedView(actorId):[]).sort(function(a,b){return b.at-a.at;})};
      } catch(eQuests) { clog('could not read the quests for the panel:',eQuests); }
      var held = propertyView(actorId, pid);
      if (held) { view.property = held; }
      /*
        The Office tab (#1638), for anybody who holds an office or is staff
        (#2551), and left off for everybody else. The property block owns the offices, which
        are Discord roles on the account since #2551, so it needs only the
        actor and the profile; it never asks stateOf, which from inside
        writeState would ask for itself. See officeView.
      */
      var dungeonRoles=g.__thornswoodCommandRoles;
      view.dungeonStaff=!!(g.__thornswoodDungeons&&(g.__thornswoodStaffPermissions?g.__thornswoodStaffPermissions.allows(pid,'world','staff'):dungeonRoles&&dungeonRoles.staff&&dungeonRoles.staff(pid)));
      var staffWorld=g.__thornswoodStaffWorld;
      view.staffWorld=!!(staffWorld&&staffWorld.permitted(pid,'staff','time'));
      view.staffWorldRules=!!(staffWorld&&staffWorld.permitted(pid,'staff','npcs'));
      view.staffQuests=!!(g.__thornswoodStaffPermissions&&g.__thornswoodStaffPermissions.allows(pid,'quests','staff'));
      var W = g.__thornswoodProperty;
      var desk = (W && W.officeView) ? W.officeView(actorId, pid) : null;
      if (desk) {
        view.officePage = desk;
        var offices=[];
        ['jarls','courtOf','stewardOf','guardOf'].forEach(function(key,index){(desk[key]||[]).forEach(function(row){offices.push([row.seat,'Court','Steward','Guard'][index]+' of '+(row.where||row.hold));});});
        view.identity.offices=offices;
      }
      // The Hair dye page (#2675): the dyes carried, or nothing at all.
      var HD = g.__thornswoodHairDye;
      if (view.identity && HD && HD.colourView) {
        try { view.identity.hair=HD.colourView(actorId); } catch(eHair) { view.identity.hair=null; }
      }
      var dyePage = null;
      try { dyePage = (HD && HD.view) ? HD.view(actorId) : null; } catch (eDye) { dyePage = null; }
      if (dyePage) { view.hairDye = dyePage; }
      // The Rituals page of a mage's Spells and recipes (#10548).
      var rituals = g.__thornswoodRituals;
      var ritualPage = rituals ? rituals.view(actorId, s) : null;
      if (ritualPage) { view.rituals = ritualPage; }
      // First steps (#3166): a new character's guide, until the errand is done.
      var FS = g.__thornswoodFirstSteps;
      var firstSteps = null;
      try { firstSteps = (FS && FS.view) ? FS.view(actorId, s) : null; } catch (eSteps) { firstSteps = null; }
      if (firstSteps) { view.firstSteps = firstSteps; }
      view.firstStepsAvailable = !!(FS && FS.available && FS.available(actorId));
      // The Alchemy journal page (#3142): what was eaten and brewed, or nothing at all.
      var AJ = g.__thornswoodAlchemy;
      var alchemyPage = null;
      try { alchemyPage = (AJ && AJ.page) ? AJ.page(actorId) : null; } catch (eAlch) { alchemyPage = null; }
      if (alchemyPage) { view.alchemy = alchemyPage; }
      // The Contracts page (#4561): this person's own, and all of them for staff, or nothing at all.
      var CT = g.__thornswoodContracts;
      var contractsPage = null;
      try { contractsPage = (CT && CT.pageFor) ? CT.pageFor(actorId) : null; } catch (eContracts) { contractsPage = null; }
      if (contractsPage) { view.contracts = contractsPage; }
    }
    var sig = drawn(view);
    var sending = !!redraw || lastDrawn[actorId] !== sig;
    if (sending) {
      /*
        The Body page (#1631): the meters, the warmth with its working out
        and what is counted as worn, which /needs used to say. Put only on a
        panel that is going anyway, after the signature, because its numbers
        move every minute and a panel sent for them alone would be the flower
        redraw again. K asks for the panel outright as it opens (/pick
        refresh), so the page reads as of that moment.
      */
      if (view && view.identity) {
        var gold = null;
        try {
          var pack = mp.get(actorId, 'inventory');
          if (pack && Array.isArray(pack.entries)) gold = pack.entries.reduce(function (total, entry) {
            return total + (entry && entry.baseId === 0xf ? Math.max(0, Number(entry.count) || 0) : 0);
          }, 0);
        } catch (ePack) { gold = null; }
        view.identity.gold = gold;
        try { var time=identityTime(actorId);view.identity.created=time.created;view.identity.trackedMs=time.trackedMs;view.records=recordsFor(actorId); }catch(eTime){clog('could not read character time',eTime);}
        var tradeApi=g.__thornswoodTrade;
        var purse=g.__thornswoodPurse,events=g.__thornswoodEvents,houses=g.__thornswoodProperty,whose=view.identity.profile;
        view.purse={gold:gold,trades:tradeApi&&tradeApi.history?tradeApi.history(actorId):[],moves:purse?purse.view(actorId):[],
          owed:(events&&events.owed?events.owed(whose):[]).concat(houses&&houses.owedGold?houses.owedGold(whose):[])};
      }
      var N = g.__thornswoodNeeds;
      if (view && !view.creating && N && N.page) { view.body = N.page(actorId); }
      var H = g.__thornswoodHurt;
      if (view && !view.creating && H && H.read && H.lines) {
        var health = H.read(actorId);
        if (health) view.health = H.lines(health, Date.now());
        if (health && view.body && H.page) view.body.hurt = H.page(health, actorId);
      }
      // The clock every date on the panel is read against. Creation has no dates.
      if (view && !view.creating) { view.now = Date.now(); }
      s.panel = view;
      s.sent = sentNow();
    } else {
      // A counter and nothing else. The record is written; the panel is not
      // sent, so the browser is left alone. See drawn() above.
      delete s.panel;
      delete s.sent;
    }
    var written = false;
    try {
      if (s.spellHistory && !nativeTome) {
        written = g.__thornswoodCharacterKnowledge.commit(actorId, expected, s);
        if (!written) { throw new Error('The character or active spells changed before the write.'); }
      } else { mp.set(actorId, CHAR_PROPERTY, s); written = true; }
      // Only once it is actually written. A write that threw sent nothing,
      // and remembering it as sent would hold the next one back as well.
      if (written && sending) { lastDrawn[actorId] = sig; }
    } catch (e) {
      clog('could not write', actorId.toString(16), e);
      if (s.spellHistory || nativeTome) { throw e; }
    }
    /*
      What the menus list goes with the record, so only once it is written
      (#5475). The recipe list asks the craft gate for every recipe, and the
      gate asks stateOf; a record that did not write is not there to read, so
      stateOf built one again and wrote it again, and handed the list again,
      with no end: an actor whose form is gone (a name taken off the embassy
      roll after its character went) stopped the server.
    */
    writeResults[actorId] = written;
    if (written) {
      // The server's Healing reconciliation needs the same price as the game.
      try { publishRestorationCost(actorId, view && view.effects); }
      catch (eCost) { clog('restoration cost could not be published for', actorId.toString(16), eCost); }
      // Twin Souls is a second enchantment slot in the menu (#1389). It lives
      // beside the craft gate, outside this block, the way spellOn does.
      try { if (typeof handEnchantSlots === 'function') { handEnchantSlots(actorId, s); } }
      catch (eSlots) { clog('character saved but enchantment slots could not be published for', actorId.toString(16), eSlots); }
      // And what the crafting menu lists, from the same answer the craft gate gives (#613).
      try { if (typeof handRecipesHidden === 'function') { handRecipesHidden(actorId); } }
      catch (eRecipes) { clog('character saved but recipe visibility could not be published for', actorId.toString(16), eRecipes); }
      /*
        THE SAME MAP FOR THE SERVER'S OWN HITS (#8416). The server works out
        every blow and every spell, and it read none of what the tree, the
        needs, an injury, a maneuver, a perk or the college put on a
        character, because only the client was sent them (effects, above),
        so Might, Resilience, Ward and Toughness changed no hit. The engine's
        valueAdds takes the same totals, whole, by the same names. It is kept
        in the server's memory only and a new change form clears it, so it
        is written on every write, sent or not: a login, a restart and a
        character put on the actor all write the character.
      */
      refreshPlayerBase(actorId);
      try { mp.set(actorId, 'valueAdds', (view && view.effects) || {}); }
      catch (eAdds) { clog('character saved but the server could not be given its values for', actorId.toString(16), eAdds); }
      // And what the tree's perks do to a hit (#9823), with the points in
      // Backstab, Mounted and Dual wield, which the engine works into the
      // hits it works out (hitMods, skymp #445). In memory only,
      // like valueAdds, so it is written with every write too.
      try { mp.set(actorId, 'hitMods', P.hitModsOf(s)); }
      catch (eHits) { clog('character saved but the server could not be given its hit perks for', actorId.toString(16), eHits); }
    }
    return s;
  }

  // First sight of an actor with no character state: a fresh one.
  function fresh(actorId, preview) {
    var s = P.fresh();
    return preview ? s : writeState(actorId, s);
  }

  function stateOf(actorId) {
    return readState(actorId) || fresh(actorId);
  }

  function previewState(actorId) {
    return readState(actorId) || fresh(actorId, true);
  }

  // ------------------------------------------------- gates, work, spells --

  /** The rulebook's own name for a class, a half or a school. */
  function nameOf(key) {
    var T = P.TABLE;
    if (P.has(T.classes, key)) { return T.classes[key].name; }
    for (var prof in T.professions) {
      if (!P.has(T.professions, prof)) { continue; }
      var halves = T.professions[prof].halves;
      if (P.has(halves, key)) { return halves[key]; }
    }
    return String(key).charAt(0).toUpperCase() + String(key).slice(1);
  }

  function rankName(r) {
    return String(r || '').charAt(0).toUpperCase() + String(r || '').slice(1);
  }

  /*
    What somebody is told when the work is not theirs.

    One sentence, the class that owns it named, and what to do about it,
    because 'you cannot do that' with no name in it is how a person ends up
    thinking the server is broken. classes.md: the five verbs are exclusive,
    'if you want leather you know a hunter'.
  */
  var VERB_REFUSAL = {
    loot: 'Only a hunter can take anything off a carcass. Ask one.',
    fish: 'Only a fisher can fish. Ask one.',
    harvest: 'Only a gatherer can pull that out of the ground. Ask one.',
    mine: 'Only a miner can work a seam. Ask one.',
    farm: 'Only a farmer can bring a crop in. Ask one.'
  };

  var NO_CLASS = 'You have not chosen a class yet. Press Escape and choose one under Class.';
  var NO_PROFESSION = 'You have not chosen a profession yet. Press Escape and choose one under Profession.';

  /** null when this person may do that verb, otherwise the sentence to say. */
  function gate(actorId, verb) {
    var s = stateOf(actorId);
    if (!s.cls) { return NO_CLASS; }
    if (P.canDo(s, verb)) { return null; }
    return (P.has(VERB_REFUSAL, verb) && VERB_REFUSAL[verb]) ||
      'That work belongs to another class. Ask somebody whose it is.';
  }

  /**
    The same for a profession's half rather than a class verb: a kiln is
    Charburner work, and a Woodwright gets the novice of it for nothing
    because it is their sister half. The caller passes the sentence for
    'you do not work that half', because only the caller knows what was
    pressed.
  */
  function gateHalf(actorId, half, rank, refusal) {
    var s = stateOf(actorId);
    if (P.canWork(s, half, rank || 'novice')) { return null; }
    if (!s.prof) { return NO_PROFESSION; }
    return refusal;
  }

  /**
    A yield was handed out, so the work is counted, and the rank goes up when
    the count is there. Returns null, or the line to say about a new rank.

    Called only after the gate above said yes, so the standing is there.
  */
  function raiseLine(raised) {
    var rank = rankName(raised.to);
    // A school is a thing you are advanced IN; a class and a half are things
    // you ARE. Both sentences say the same fact and neither reads like a
    // machine wrote it.
    var line = (P.TABLE.schools.indexOf(raised.key) !== -1)
      ? 'Your ' + nameOf(raised.key) + ' is now ' + rank + '.'
      : 'You are now ' + (/^[aeiou]/i.test(rank) ? 'an ' : 'a ') +
        rank + ' ' + nameOf(raised.key) + '.';
    if (raised.points > 0) {
      line += ' ' + raised.points + ' skill point' + (raised.points === 1 ? '' : 's') +
              ' to spend, on Skill tree in the Esc menu.';
    }
    if (raised.spellPoints > 0) {
      line += ' ' + raised.spellPoints + ' more spell point' +
              (raised.spellPoints === 1 ? '' : 's') + ' as well.';
    }
    if (raised.staffPoints > 0) {
      line += ' ' + raised.staffPoints + ' more staff spell point' +
              (raised.staffPoints === 1 ? '' : 's') + ' to unlock staff spells with, on Staff spells in the Esc menu.';
    }
    return line;
  }

  /*
    WHAT THE NEW RANK OPENED (#3149). Patrick, 26 October, on his report page:
    at each rank up the person is told what just opened, from the same count
    the recipe book on K uses. So this reads recipeIndex, the book's own
    index, at the one rank just reached: the rows of that half at exactly that
    rank, by family, and how many of them Skyrim will list.

    A half only. A class verb and a mage's school own no recipe, and a half
    with nothing at the new rank (a Physicker at expert) says nothing more
    than the rank line already does.

    THE SECOND NUMBER IS THE BOOK'S open, said rather than left out. A row
    with open false carries a condition of its own that Skyrim's crafting menu
    checks before the server is asked, and telling a new Advanced Platewright
    that 71 recipes are theirs when the menu lists 2 is the promise bookHalf
    stopped making on 21 September. When #1402 takes the vanilla perk lines
    off and Build-RecipeTable.ps1 writes open again, this sentence shrinks by
    itself.
  */
  function unlockLine(actorId, raised) {
    if (!raised || !isCraftHalf(raised.key)) { return null; }
    var idx = recipeIndex(actorId);
    var got = (idx && P.has(idx, raised.key)) ? idx[raised.key] : null;
    var to = String(raised.to || '');
    var n = (got && P.has(got.byRank, to)) ? got.byRank[to] : 0;
    if (!n) { return null; }
    var open = P.has(got.openByRank, to) ? got.openByRank[to] : 0;
    var fams = [];
    for (var i = 0; i < got.families.length; i++) {
      var f = got.families[i];
      var c = P.has(f.byRank, to) ? f.byRank[to] : 0;
      if (c) { fams.push({ name: String(f.name).toLowerCase(), n: c, at: i }); }
    }
    // The biggest kinds first, and the book's own order between equals.
    fams.sort(function (a, b) { return (b.n - a.n) || (a.at - b.at); });
    var names = fams.map(function (x) { return x.name; });
    var list = names.length > 1
      ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
      : names[0];
    var line = rankName(to) + ' ' + nameOf(raised.key) + ' work opens ' + n + ' more recipe' +
               (n === 1 ? '' : 's') + ' to you: ' + list + '.';
    if (open < n) {
      var held = n - open;
      line += (open === 0)
        ? ' Skyrim will not list ' + (n === 1 ? 'it' : 'any of them') + ' at the bench: ' +
          (n === 1 ? 'it carries' : 'each carries') + ' a condition of its own,'
        : ' Skyrim lists ' + open + ' of them at the bench. The other ' + held + ' ' +
          (held === 1 ? 'carries' : 'each carry') + ' a condition of ' + (held === 1 ? 'its' : 'their') + ' own,';
      line += ' a perk or a spell or something you have to be holding.';
    }
    return line;
  }

  /*
    Every rank that came out of one action, in the order it happened: the one
    the work was for, and then whatever a mage's schools took from it. Each
    one is a sentence of its own rather than a list, because that is how a
    person reads it.
  */
  function raiseLines(actorId, r) {
    var raises = [];
    if (r.raised) { raises.push(r.raised); }
    var also = r.also || [];
    for (var i = 0; i < also.length; i++) { raises.push(also[i]); }
    if (!raises.length) { return null; }
    var out = [];
    for (var j = 0; j < raises.length; j++) {
      var opened = unlockLine(actorId, raises[j]);
      out.push(opened ? raiseLine(raises[j]) + ' ' + opened : raiseLine(raises[j]));
      clog(actorId.toString(16), raises[j].key, raises[j].from, '->', raises[j].to);
    }
    return out.join(' ');
  }

  function credit(actorId, key) {
    var s = stateOf(actorId);
    // The Master who took them on in this half, when one still stands, so a
    // sister half's count rises past the threshold it waits at (#1388).
    var r = P.creditWork(s, key, masterFor(actorId, s, P.classFor(key) || key));
    if (!r.ok) { return null; }
    // The first piece of work is a first step (#3166), ticked before the write
    // below so the panel it sends already shows it.
    var FS = g.__thornswoodFirstSteps;
    if (FS && FS.worked) {
      try { FS.worked(actorId); } catch (eSteps) { clog('first steps threw at a piece of work:', eSteps); }
    }
    writeState(actorId, r.state);
    if (r.state.spellHistory && !writeResults[actorId]) { return null; }
    return raiseLines(actorId, r);
  }

  /*
    Putting a spell on the character in the game.

    The same call the shrine blessing uses, for the same reason: Actor.AddSpell
    takes its target from self rather than from the Papyrus stack, records the
    spell on the server, and the list comes back on every spawn as
    learnedSpells. So a spell learned here survives logging out.

    SPELL_IDS is empty until another step fills it from the game files, and a
    spell with no id in it is known and not granted. That is said in the log
    and nowhere else: nothing throws, and the person keeps the spell in their
    book for the build that can hand it to them.
  */
  function grantSpell(actorId, name, on) {
    // hasOwnProperty, not a bare lookup: a spell called 'constructor' would
    // otherwise find something on Object.prototype and hand a function to
    // Papyrus as a form id.
    // The book's id (SPELL_IDS), or a tradition spell's read off its tome
    // (#8583).
    var desc = P.spellDesc ? (P.spellDesc(name) || null)
      : (Object.prototype.hasOwnProperty.call(P.SPELL_IDS, name) ? P.SPELL_IDS[name] : null);
    if (!desc) {
      clog('no form id for', name, 'yet, so it is known and not granted');
      return false;
    }
    try {
      if (typeof spellOn === 'function') { return !!spellOn(actorId, desc, on); }
      clog('no way to reach the game from here, so', name, 'is known and not granted');
    } catch (e) {
      clog('could not grant', name, e);
    }
    return false;
  }

  /*
    The emote powers (#4577): WAVE_POWER in scripts/mods/Add-ContentRecords.py,
    by descriptor. Every character holds them. A character with a spell
    history gets them in the one atomic spell write (character-knowledge.ts
    commit), every other character from grantKnown below.
  */
  var EMOTE_POWERS = ['27000:Thornswood-Content.esp'];

  /**
    Everything in somebody's book, back onto their character.

    AddSpell on a spell an actor already has does nothing at all, so this
    costs a call per spell per session and is the cheapest way to be sure a
    reconnect, a wipe of the change form or a spell learned on a build that
    had no form id for it all end up in the same place.
  */
  function grantKnown(actorId) {
    if (typeof restoreShrineBlessing === 'function') {
      try { restoreShrineBlessing(actorId); } catch (e) { clog('could not restore shrine blessing:', e); }
    }
    var current = stateOf(actorId);
    if (current.spellHistory) {
      var active = writeState(actorId, current);
      return writeResults[actorId] ? active.spells.known.length + active.staffSpells.length : 0;
    }
    // Only the book is granted (#1387): what it does not list comes off
    // first, out of the book and off the character, in the college block.
    var college = g.__thornswoodCollege;
    if (college && college.cleanAtLogin) { college.cleanAtLogin(actorId); }
    var s = stateOf(actorId);
    var known = (s.spells && s.spells.known) || [];
    var n = 0;
    for (var i = 0; i < known.length; i++) {
      if (grantSpell(actorId, known[i], true)) { n++; }
    }
    if (known.length) {
      clog('spawn:', n, 'of', known.length, 'known spells put back on', actorId.toString(16));
    }
    /*
      And every staff spell unlocked (#1128), by its form id desc. The game's
      crafting menu lists a staff only for somebody who holds its spell (the
      recipe's HasSpell), so an unlocked staff spell has to be on the
      character as well as in the record, or the staff never shows.
    */
    var staff = P.staffKnown ? P.staffKnown(s) : [];
    var put = 0;
    for (var j = 0; j < staff.length; j++) {
      try {
        if (typeof spellOn === 'function' && spellOn(actorId, staff[j], true)) { put++; }
      } catch (e) {
        clog('could not put staff spell', staff[j], 'back on', actorId.toString(16), e);
      }
    }
    if (staff.length) {
      clog('spawn:', put, 'of', staff.length, 'staff spells put back on', actorId.toString(16));
    }
    // And the emote powers (#4577), on every character, so an emote can sit
    // on a favourites key: the content plugin's own lesser powers, which do
    // nothing of their own (game/plugins/thornswood-emotes.js plays the
    // emote when it is cast). The College's sweep above takes off only
    // spells of a school, never a power.
    var powers = 0;
    for (var k = 0; k < EMOTE_POWERS.length; k++) {
      try {
        if (spellOn(actorId, EMOTE_POWERS[k], true)) { powers++; }
      } catch (e) {
        clog('could not put emote power', EMOTE_POWERS[k], 'on', actorId.toString(16), e);
      }
    }
    if (powers) { clog('spawn:', powers, 'emote power(s) put on', actorId.toString(16)); }
    // And the second enchantment slot Twin Souls gives (#1389): a session
    // starts from a save with no perks on it.
    if (typeof handEnchantSlots === 'function') { handEnchantSlots(actorId, s); }
    // And the recipes the crafting menu leaves out (#613): a session starts
    // from a game whose records list every one.
    if (typeof handRecipesHidden === 'function') { handRecipesHidden(actorId); }
    // And the counts set in each game (#613): a session starts from a game
    // whose records ask the mods' own.
    if (typeof handRecipeCounts === 'function') { handRecipeCounts(actorId); }
    return n;
  }

  /*
    MASTERS AND APPRENTICES (#1388, #1147). docs/systems/apprenticeship.md.

      /apprentice <id> <half>           a Master offers to take somebody on
      /apprentice end <id> <half>       the Master ends it
      /apprentice leave <half>          the apprentice ends it (#1634)
      /apprentice                       who you took on, and who took you on

    NOBODY TYPES THESE (#1634; Patrick, 4 Oct: no chat commands for anything
    people do). They are the lines the buttons send. A Master looking at
    somebody they could take on sees a row for it on the look prompt, named
    K (takeOnMark below puts it on the near list), and K opens the Masters
    and apprentices page with a Take on button for each half that could be
    meant, which sends the first line with the form id the crosshair handed
    over. The same page lists who you took on and who took you on, each
    with End, which sends the second or the third (apprenticeView below).
    No help text names them, and no line of the server's tells anybody to
    type one. A name still works in place of the id, and the half is still
    needed only when the Master could take that person on in more than one.

    The Master offers and the person answers, the way a party or a trade is
    asked: the offer stands in the social block's offers for its seconds, and
    /yes or Accept on the prompt lands it in acceptApprentice below. Taking
    somebody on is the Master's decision and nobody is owed it. The person
    saying yes is the other half of the agreement, and it matters most for an
    outside trade, which is one of only two in a life.

    WHICH ARRANGEMENT is read off the person, never chosen: the other half of
    their own profession is the sister half (P.takeOn), and a half or school
    of another profession is an outside trade (P.teach). Their own half, and
    anything else inside their own profession, the rules refuse and say why.

    WHAT IS RECORDED, on both sides, so either can be read with the other
    offline. The person carries masters[half] = { id, name, at }, the Master's
    actor. The Master carries apprentices, a row per person and half. Work is
    counted against the Master's own record: credit() hands the rules the
    Master only while that Master is still a Master of the half and still
    lists the person. Ending it takes the row off both, and nothing else
    raises a rank: there is no fee, and no gold buys one.
  */

  /** A half or a school by what somebody typed, its key, its name or the launcher's word for it, or null. */
  function halfKey(word) {
    var w = mapHalf(word);
    if (!w) { return null; }
    var T = P.TABLE;
    if (T.schools.indexOf(w) !== -1) { return w; }
    // A class, which a Master of it teaches at novice (#9574).
    if (P.has(T.classes, w)) { return w; }
    for (var prof in T.professions) {
      if (!P.has(T.professions, prof)) { continue; }
      if (P.has(T.professions[prof].halves, w)) { return w; }
    }
    return null;
  }

  /** The name over somebody's head, through the social block when it is loaded. */
  function personName(actorId) {
    var soc = g.__thornswoodSocial;
    try { if (soc && soc.nameOfPerson) { return soc.nameOfPerson(actorId); } } catch (e) { }
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { return String(ap.name); }
    } catch (e2) { }
    return 'somebody';
  }

  /** Does this Master's own record still list that person in that half. */
  function lists(masterState, learnerId, half) {
    var rows = (masterState && masterState.apprentices) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].id === learnerId && rows[i].half === half) { return true; }
    }
    return false;
  }

  /*
    The Master to hand the rules when work in a half is counted, or null.

    Read off the Master's own record every time, online or not: a Master who
    ended it, or whose character is gone, hands nothing, and the count waits
    at the threshold again. Ranks already earned are in the person's own
    record and are not touched.
  */
  function masterFor(actorId, s, key) {
    var rec = (s && s.masters && P.has(s.masters, key)) ? s.masters[key] : null;
    if (!rec || !rec.id || rec.id === actorId) { return null; }
    var ms = readState(rec.id);
    if (!ms || P.rankOf(ms, key) !== 'master' || !lists(ms, actorId, key)) { return null; }
    return ms;
  }

  /*
    WORKING BESIDE YOUR MASTER (#4562). Decided 22 Oct: an apprentice climbs
    1.5 times as fast while their master is within 10 m. BESIDE.times is that
    1.5 and BESIDE.reach is 10 m in game units, the reach a letter is handed
    over at.

    The half a piece of work under key counts for, when the Master who took
    this person on in it still stands (masterFor), is online, and is in the
    same place within BESIDE.reach; '' otherwise. creditWork (the class and
    profession gates) pays the extra, banked as whole pieces the way the party
    bonus is. Work in any other half is not touched: a Master speeds the half
    they teach.
  */
  var BESIDE = { times: 1.5, reach: 700 };
  function masterBeside(actorId, key) {
    var s = stateOf(actorId);
    var half = P.classFor(key) || key;
    if (!masterFor(actorId, s, half)) { return ''; }
    var them = s.masters[half].id;
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.actorForProfile || !soc.profileOf) { return ''; }
    if (soc.actorForProfile(soc.profileOf(them)) !== them) { return ''; }
    var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
    if (!cell || String(mp.get(them, 'worldOrCellDesc') || '') !== cell) { return ''; }
    var a = mp.get(actorId, 'pos'), b = mp.get(them, 'pos');
    if (!a || !b) { return ''; }
    var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
    return (dx * dx + dy * dy + dz * dz) <= BESIDE.reach * BESIDE.reach ? half : '';
  }

  /*
    Every half, school and class somebody holds at Master. A class is their
    own class: a Master of it teaches it to somebody at novice (Patrick,
    20 Dec 2026, q-prof-learning-rules A, #9574).
  */
  function mastered(ms) {
    var out = [];
    var ranks = (ms && ms.ranks) || {};
    for (var k in ranks) {
      if (!P.has(ranks, k) || ranks[k] !== 'master') { continue; }
      if (P.has(P.TABLE.classes, k) && ms.cls !== k) { continue; }
      out.push(k);
    }
    return out;
  }

  /** True when key is a class rather than a half or a school. */
  function isClass(key) { return P.has(P.TABLE.classes, key); }

  /*
    The rules' answer for one half, as the arrangement it is for that person.
    A record of a Master that no longer stands (ended on their side, or the
    character gone) is not in the way of a new one.
  */
  function arrange(learnerId, ls, ms, half, who) {
    if (isClass(half)) {
      var c = P.teachClass(ls, ms, half, who);
      c.kind = 'class';
      return c;
    }
    var own = ls && (ls.half === half || (ls.schools || []).indexOf(half) !== -1);
    var sister = (ls && ls.half) ? P.sisterOf(ls.prof, ls.half) : null;
    var r;
    if (own || (sister && sister === half)) {
      var s = ls;
      if (s && s.masters && P.has(s.masters, half) && !masterFor(learnerId, s, half)) {
        s = P.clone(s);
        delete s.masters[half];
      }
      r = P.takeOn(s, ms, half, who);
      r.kind = 'sister';
      return r;
    }
    r = P.teach(ls, ms, half, who);
    r.kind = 'outside';
    return r;
  }

  /*
    THE LOOK PROMPT'S ROW (#1634). The social block builds the near list
    every pass and asks these two, so the prompt offers a Master "Take on as
    apprentice" for exactly the people arrange lets them offer to, with the
    halves it could be. masterRecord is asked once per person per pass, and
    somebody who is a Master of nothing costs that one read and no more.
    takeOnMark is asked for each person near a Master and answers
    [{ h: half, k: 'sister' | 'outside' | 'class' }], or null when there is none. The
    list decides only what is drawn: offerIt asks all of it again when the
    line arrives.
  */
  function masterRecord(actorId) {
    var ms = readState(actorId);
    return (ms && mastered(ms).length) ? ms : null;
  }
  function takeOnMark(ms, learnerId) {
    var ls = readState(learnerId);
    if (!ms || !ls || !(ls.prof || ls.cls)) { return null; }
    var mine = mastered(ms);
    var out = [];
    for (var i = 0; i < mine.length; i++) {
      var r = arrange(learnerId, ls, ms, mine[i], null);
      if (r.ok) { out.push({ h: mine[i], k: r.kind }); }
    }
    return out.length ? out : null;
  }

  /*
    THE K PANEL'S MASTERS AND APPRENTICES PAGE (#1634), under view.apprentice:

      took:     [ { id: '<form id, hex>', name, half, kind } ]  who this character took on
      by:       [ { id, name, half, kind, stands } ]            who took them on, one per half
      mastered: [ '<half>' ]                                    what they could take somebody on in
      sister:   { half, rank } or null                          their sister half, while it waits on a Master
      used:     <number>, of: <number>                          outside trades used in this life, of the two
      classUsed, classOf                                        the same for a second class

    Each row of took and by carries End on the page: took sends
    /apprentice end <id> <half>, and by sends /apprentice leave <half>.
    stands is false for a sister half whose Master no longer lists them or
    is no longer a Master of it; End then clears their own side. Absent for
    somebody with neither a class nor a profession, who can neither teach
    nor be taught.
  */
  function apprenticeView(actorId, s) {
    if (!s || !(s.prof || s.cls)) { return null; }
    var took = [];
    var rows = s.apprentices || [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || !row.id || !row.half) { continue; }
      took.push({ id: Number(row.id).toString(16), name: String(row.name || 'somebody'), half: row.half, kind: row.kind || '' });
    }
    var by = [];
    var stands = {};
    var masters = s.masters || {};
    for (var half in masters) {
      if (!P.has(masters, half)) { continue; }
      var rec = masters[half] || {};
      var outside = (s.taught || []).indexOf(half) !== -1;
      var taughtCls = P.taughtClass(s, half);
      stands[half] = outside || taughtCls || !!masterFor(actorId, s, half);
      by.push({ id: rec.id ? Number(rec.id).toString(16) : '', name: String(rec.name || 'somebody'), half: half,
                 kind: taughtCls ? 'class' : (outside ? 'outside' : 'sister'), stands: stands[half], since: Number(rec.at) || 0 });
    }
    var sister = s.half ? P.sisterOf(s.prof, s.half) : null;
    var ceiling = P.TABLE.limits.sisterCeiling;
    var waits = (sister && P.nextRank(s, sister) && !stands[sister])
      ? { half: sister, rank: P.rankOf(s, sister) || 'novice' } : null;
    return { took: took, by: by, mastered: mastered(s), sister: waits, sisterCeiling: ceiling,
             used: (s.taught || []).length + (s.untaught || []).length, of: P.TABLE.limits.secondaries,
             classUsed: (s.classTaught || []).length + (s.classUntaught || []).length, classOf: P.TABLE.limits.extraClasses };
  }

  /** What /apprentice on its own says: both sides of every arrangement this character is in. */
  function standing(actorId) {
    var s = stateOf(actorId);
    var out = [];
    var rows = s.apprentices || [];
    if (rows.length) {
      var took = [];
      for (var i = 0; i < rows.length; i++) { took.push(rows[i].name + ' in ' + nameOf(rows[i].half)); }
      out.push('You have taken on ' + took.join(', ') + '.');
    }
    var masters = s.masters || {};
    var sister = s.half ? P.sisterOf(s.prof, s.half) : null;
    for (var half in masters) {
      if (!P.has(masters, half)) { continue; }
      var who = (masters[half] && masters[half].name) || 'somebody';
      if ((s.taught || []).indexOf(half) !== -1 || P.taughtClass(s, half)) {
        out.push(who + ' taught you novice ' + nameOf(half) + '.');
      } else {
        out.push(who + ' has taken you on in ' + nameOf(half) +
                 (masterFor(actorId, s, half) ? ', your sister half.' : ', and that no longer stands.'));
      }
    }
    if (sister && !(P.has(masters, sister) && masterFor(actorId, s, sister)) && P.nextRank(s, sister)) {
      out.push(nameOf(sister) + ', your sister half, waits at ' + (P.rankOf(s, sister) || 'novice') +
               ' until a Master of it takes you on.');
    }
    if (s.prof) {
      var used = (s.taught || []).length + (s.untaught || []).length;
      out.push(used + ' of your ' + P.TABLE.limits.secondaries + ' outside trades used in this life.');
    }
    if (s.cls) {
      var clsUsed = (s.classTaught || []).length + (s.classUntaught || []).length;
      out.push(clsUsed + ' of your ' + P.TABLE.limits.extraClasses + ' extra class' +
               (P.TABLE.limits.extraClasses === 1 ? '' : 'es') + ' used in this life.');
    }
    out.push('Masters in the Esc menu lists all of it, each with End.');
    return out.join(' ');
  }

  /** A Master offers. Returns the line for the Master. */
  function offerIt(actorId, words) {
    var half = null;
    if (words.length > 1) {
      half = halfKey(words[words.length - 1]);
      if (half) { words = words.slice(0, -1); }
    }
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.findPerson || !soc.offer) {
      return 'Asking somebody is not running on this server right now. Tell staff with /helpme.';
    }
    var found = soc.findPerson(words.join(' '));
    if (!found.actorId) { return found.why; }
    var them = found.actorId;
    if (them === actorId) { return 'That is you.'; }
    var ms = stateOf(actorId);
    var ls = stateOf(them);
    // Each as the other knows them: Stranger until they are friends (#7476).
    var name = soc.nameSeenBy(actorId, them);
    var mine = mastered(ms);
    if (!mine.length) { return 'Only a Master takes anybody on, and you are not a Master of any half or school yet.'; }
    if (!half) {
      var can = [];
      for (var i = 0; i < mine.length; i++) {
        if (arrange(them, ls, ms, mine[i], null).ok) { can.push(mine[i]); }
      }
      if (can.length > 1) {
        var named = [];
        for (var j = 0; j < can.length; j++) { named.push(nameOf(can[j])); }
        return 'You could take ' + name + ' on in ' + named.join(' or ') + '. Look at them and press the key ' +
               'the prompt names, and pick which.';
      }
      // One that works, or none, in which case the rules say why about the
      // first half they hold at Master.
      half = can.length ? can[0] : mine[0];
    }
    var r = arrange(them, ls, ms, half, null);
    if (!r.ok) { return 'No: ' + r.why + '.'; }
    var refused = soc.offer('apprentice', actorId, them);
    if (refused) { return refused; }
    var pid = soc.profileOf ? soc.profileOf(them) : 0;
    var o = pid ? soc.standingOffer(pid) : null;
    if (o) { o.master = actorId; o.half = half; }
    var me = soc.nameInLine(them, actorId, true);
    var asked = (r.kind === 'sister')
      ? me + ' offers to take you on in ' + nameOf(half) + ', your sister half, so it can climb past novice to ' +
        rankName(P.TABLE.limits.sisterCeiling) + '. It costs nothing and it is not one of your two outside trades.'
      : (r.kind === 'class'
        ? me + ' offers to teach you novice ' + nameOf(half) + ' as a second class. It is your one extra class for life, ' +
          'it never climbs past novice, and if it is ended the place does not come back.'
        : me + ' offers to teach you novice ' + nameOf(half) + '. It is one of your two outside trades for life, ' +
          'it never climbs past novice, and if it is ended the place does not come back.');
    try { if (typeof say === 'function') { say(them, asked + ' Accept or refuse on the prompt.'); } } catch (e) { }
    try { if (typeof notify === 'function') { notify(them, me + ' offers to take you on'); } } catch (e2) { }
    try { if (soc.push) { soc.push(them); soc.push(actorId); } } catch (e3) { }
    var secs = (soc.SOCIAL && soc.SOCIAL.offerFor) ? Math.round(soc.SOCIAL.offerFor / 1000) : 45;
    return 'Asked ' + name + ' to be your apprentice in ' + nameOf(half) + '. They have ' + secs + ' seconds.';
  }

  /*
    The person said yes. The offer is checked again from the start, because
    anything can have moved in the seconds it stood, and only then is either
    side written. Returns { learner, master }: the line for each.
  */
  function acceptApprentice(actorId, masterId, o) {
    var half = o && o.half;
    if (!half || !o.master || o.master !== masterId) {
      return { learner: 'That offer came from another of their characters, and it has gone.', master: '' };
    }
    var ls = stateOf(actorId);
    var ms = stateOf(masterId);
    var who = { id: masterId, name: personName(masterId), at: Date.now() };
    var r = arrange(actorId, ls, ms, half, who);
    if (!r.ok) {
      return { learner: 'That cannot be done now, and ' + who.name + ' has been told why.',
               master: 'No: ' + r.why + '.' };
    }
    var name = personName(actorId);
    writeState(actorId, r.state);
    var m2 = P.clone(ms);
    var rows = [];
    var had = m2.apprentices || [];
    for (var i = 0; i < had.length; i++) {
      if (had[i] && !(had[i].id === actorId && had[i].half === half)) { rows.push(had[i]); }
    }
    rows.push({ id: actorId, name: name, half: half, kind: r.kind, at: who.at });
    m2.apprentices = rows;
    writeState(masterId, m2);
    clog(masterId.toString(16), 'took', actorId.toString(16), 'on in', half, '(' + r.kind + ')');
    if (r.kind === 'sister') {
      return { learner: who.name + ' has taken you on in ' + nameOf(half) + '. Work in it climbs past novice now, ' +
                        'as far as ' + rankName(P.TABLE.limits.sisterCeiling) + ', and the ranks you earn stay yours ' +
                        'if it ends. Either of you can end it on Masters in the Esc menu.',
               master: name + ' is your apprentice in ' + nameOf(half) + '. Masters in the Esc menu lists them, with End.' };
    }
    if (r.kind === 'class') {
      return { learner: who.name + ' taught you novice ' + nameOf(half) + '. You can do its novice work beside your own ' +
                        'class, and it never climbs past novice. It is your one extra class. Either of you can end it on Masters in the Esc menu.',
               master: 'You taught ' + name + ' novice ' + nameOf(half) + '. Masters in the Esc menu lists them, with End.' };
    }
    var school = P.TABLE.schools.indexOf(half) !== -1;
    return { learner: who.name + ' taught you novice ' + nameOf(half) + '. ' +
                      (school ? 'You can learn ' + P.TABLE.limits.outsiderSpells + ' novice spells of it, each from its tome ' +
                                'with a spell point a semester at the College hands you'
                              : 'It is on Recipes in the Esc menu') +
                      ', and it never climbs past novice. It is one of your two outside trades. Either of you ' +
                      'can end it on Masters in the Esc menu.',
             master: 'You taught ' + name + ' novice ' + nameOf(half) + '. Masters in the Esc menu lists them, with End.' };
  }

  /** The Master ends it. Returns the line for the Master. */
  function endIt(actorId, words) {
    var ms = stateOf(actorId);
    var rows = ms.apprentices || [];
    if (!rows.length) { return 'You have taken nobody on.'; }
    var half = null;
    if (words.length > 1) {
      half = halfKey(words[words.length - 1]);
      if (half) { words = words.slice(0, -1); }
    }
    var want = words.join(' ').trim().toLowerCase();
    if (!want) { return 'End whose? Masters in the Esc menu lists the people you took on, each with End.'; }
    var asId = parseInt(want, 16);
    var exact = [], part = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || (half && row.half !== half)) { continue; }
      var n = String(row.name || '').toLowerCase();
      if ((isFinite(asId) && row.id === asId) || n === want) { exact.push(row); }
      else if (n.indexOf(want) === 0) { part.push(row); }
    }
    var hit = exact.length ? exact : part;
    if (!hit.length) { return 'Nobody you have taken on answers to that.'; }
    for (var j = 1; j < hit.length; j++) {
      if (hit[j].id !== hit[0].id) { return 'More than one of yours answers to that. Use more of the name.'; }
    }
    if (hit.length > 1) {
      var named = [];
      for (var k = 0; k < hit.length; k++) { named.push(nameOf(hit[k].half)); }
      return hit[0].name + ' is with you in ' + named.join(' and ') + '. Each has its own End on Masters in the Esc menu.';
    }
    var end = hit[0];
    var ended = null;
    var ls = readState(end.id);
    if (ls) {
      var r = P.release(ls, end.half, actorId);
      if (r.ok) {
        writeState(end.id, r.state);
        ended = r.ended;
      }
    }
    var m2 = P.clone(ms);
    var keep = [];
    for (var m = 0; m < rows.length; m++) {
      if (rows[m] && !(rows[m].id === end.id && rows[m].half === end.half)) { keep.push(rows[m]); }
    }
    m2.apprentices = keep;
    writeState(actorId, m2);
    clog(actorId.toString(16), 'ended', end.id.toString(16), 'in', end.half, '(' + (ended || 'their side was already gone') + ')');
    var me = personName(actorId);
    var told = (ended === 'class')
      ? me + ' has ended your teaching in ' + nameOf(end.half) + ', and its novice work is gone. It still counts as ' +
        'your one extra class.'
      : (ended === 'outside')
      ? me + ' has ended your teaching in ' + nameOf(end.half) + ', and its novice list is gone. It still counts as ' +
        'one of your two outside trades.' + spellsStay(end.half)
      : me + ' has ended your apprenticeship in ' + nameOf(end.half) + '. The ranks you earned in it stay; past them ' +
        'the count waits again until a Master takes you on.';
    if (!ended) {
      // Their own record no longer named this Master in that half, or their
      // character is gone: there was nothing on their side to end.
      return 'You took ' + end.name + ' off your list. Their side no longer named you in ' +
             nameOf(end.half) + ', so nothing else changed.';
    }
    try { if (typeof say === 'function') { say(end.id, told); } } catch (e) { }
    if (ended === 'outside' || ended === 'class') {
      return 'You ended ' + end.name + '\'s novice ' + nameOf(end.half) + '. It is gone from them, and it ' +
             'still counts as ' + (ended === 'class' ? 'their one extra class.' : 'one of their two outside trades.');
    }
    return 'You ended ' + end.name + '\'s apprenticeship in ' + nameOf(end.half) + '. The ranks they earned stay.';
  }

  /*
    Patrick's answer on #1388, 4 Oct: when a taught school or a taught
    Bladebinder ends, the spells already learned stay, and no new one can be
    learned. release() leaves them on the character; this says so.
  */
  function spellsStay(half) {
    return (P.TABLE.schools.indexOf(half) !== -1 || half === 'bladebinder')
      ? ' The spells you already learned from it stay.' : '';
  }

  /*
    The apprentice ends it (#1634). Patrick's answer on #1388, 4 Oct: either
    one can end it, the apprentice as well as the Master. The same release
    as the Master's End, from the other side: the person's own record loses
    the Master in that half, and that Master's list loses the row, online or
    not, so neither side is left naming the other. An outside trade loses
    its novice list and stays counted, as it does when the Master ends it.
    Returns the line for the apprentice.
  */
  function leaveIt(actorId, words) {
    var half = halfKey(words[0]);
    var ls = stateOf(actorId);
    var rec = (half && ls.masters && P.has(ls.masters, half)) ? ls.masters[half] : null;
    if (!rec) { return 'Nobody has taken you on in that.'; }
    var r = P.release(ls, half, null);
    if (!r.ok) { return 'No: ' + r.why + '.'; }
    writeState(actorId, r.state);
    var who = rec.name || 'your Master';
    var masterId = Number(rec.id) || 0;
    var ms = masterId ? readState(masterId) : null;
    if (ms && lists(ms, actorId, half)) {
      var m2 = P.clone(ms);
      var keep = [];
      var rows = ms.apprentices || [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && !(rows[i].id === actorId && rows[i].half === half)) { keep.push(rows[i]); }
      }
      m2.apprentices = keep;
      writeState(masterId, m2);
      try {
        if (typeof say === 'function') {
          say(masterId, personName(actorId) + ((r.ended === 'outside' || r.ended === 'class')
            ? ' has ended the novice ' + nameOf(half) + ' you taught them.'
            : ' has ended their apprenticeship with you in ' + nameOf(half) + '.'));
        }
      } catch (e) { }
    }
    clog(actorId.toString(16), 'left', masterId.toString(16), 'in', half, '(' + r.ended + ')');
    if (r.ended === 'class') {
      return 'You ended your novice ' + nameOf(half) + ' with ' + who + '. Its novice work is gone, and it still ' +
             'counts as your one extra class.';
    }
    if (r.ended === 'outside') {
      return 'You ended your novice ' + nameOf(half) + ' with ' + who + '. Its novice list is gone, and it still ' +
             'counts as one of your two outside trades.' + spellsStay(half);
    }
    return 'You ended your apprenticeship in ' + nameOf(half) + ' with ' + who + '. The ranks you earned in it stay; ' +
           'past them the count waits again until a Master takes you on.';
  }

  /** /apprentice, every form of it. Answers through toProfile and always handles the word. */
  function apprenticeCommand(parts, actorId, profileId, toProfile) {
    if (!actorId) {
      toProfile(profileId, 'The server cannot find your character right now. Give it a moment and try again.');
      return;
    }
    var words = parts.slice(1);
    var first = String(words[0] || '').toLowerCase();
    if (!words.length || first === 'list') { toProfile(profileId, standing(actorId)); return; }
    if (first === 'end') { toProfile(profileId, endIt(actorId, words.slice(1))); return; }
    if (first === 'leave') { toProfile(profileId, leaveIt(actorId, words.slice(1))); return; }
    toProfile(profileId, offerIt(actorId, words));
  }

  /*
    The commands. Called from handle() in the chat block with the same
    arguments it has, so the profile id is the one the voice service stamped
    from the connection and not a number in the text.

      /pick refresh                      send the panel what it already is
      /pick class hunter
      /pick profession smith platewright
      /pick profession mage destruction,restoration
      /pick town riften                  while creating, and never after
      /pick spell Ice Spike              one spell out of the book
      /pick staffspell Thunderbolt       an Enchanter unlocks a staff spell (#1128);
                                         the K page sends the spell's desc
      /pick spend vitality               the panel's spelling of /spend
      /spend vitality

    Returns true when the word was one of these, so handle() stops.

    Creation is these same picks. Somebody whose chargen stage is choosing is
    standing in the hall with the panel open; the moment a home is set, arrive
    sends them to the town and the panel closes on the next property write.
    Class and profession can be set there too, or later in the world, since
    only a second pick of either is refused. Nothing else moves anybody.
  */
  // The pick already hands out its trade tool and seed. These are the
  // remaining supplies for the first recipe or for field work.
  const starterClassGoods = {
    hunter: [{ item: '3b562:Skyrim.esm', count: 1 }, { item: '1397d:Skyrim.esm', count: 12 }]
  };
  const starterProfessionGoods = {
    bulwark: [{ item: '12eb6:Skyrim.esm', count: 1 }],
    berserker: [{ item: '1359d:Skyrim.esm', count: 1 }],
    blightbrewer: [{ item: '77e1d:Skyrim.esm', count: 2 }, { item: '2f44c:Skyrim.esm', count: 2 }],
    physicker: [{ item: '4da23:Skyrim.esm', count: 2 }, { item: '6bc07:Skyrim.esm', count: 2 }],
    hearthcook: [{ item: '34cdf:Skyrim.esm', count: 1 }, { item: '64b3f:Skyrim.esm', count: 1 }, { item: '669a5:Skyrim.esm', count: 1 }],
    confectioner: [{ item: '64b2e:Skyrim.esm', count: 1 }, { item: '3538:HearthFires.esm', count: 1 }, { item: '353c:HearthFires.esm', count: 1 }],
    platewright: [{ item: '5ace4:Skyrim.esm', count: 1 }, { item: 'db5d2:Skyrim.esm', count: 1 }, { item: '15481:Thornswood-Content.esp', count: 1 }],
    edgewright: [{ item: '5ace4:Skyrim.esm', count: 1 }, { item: '800e4:Skyrim.esm', count: 1 }, { item: '15481:Thornswood-Content.esp', count: 1 }],
    enchanter: [{ item: '2e4e3:Skyrim.esm', count: 1 }],
    liverywright: [{ item: '6ce001:Update.esm', count: 2 }],
    haberdasher: [{ item: '3f7f8:Skyrim.esm', count: 1 }],
    woodwright: [{ item: '6f993:Skyrim.esm', count: 2 }, { item: '800e4:Skyrim.esm', count: 1 }, { item: '3f7f8:Skyrim.esm', count: 2 }],
    charburner: [{ item: '6f993:Skyrim.esm', count: 2 }]
  };
  const mageStarterRobe = '10cff1:Skyrim.esm';
  const rieklingMageStarterRobe = 'bfd97:Playable Rieklings.esp';
  function starterGoods(kind, prof, half) {
    return (kind === 'class' ? starterClassGoods[prof] : starterProfessionGoods[prof] || starterProfessionGoods[half]) || [];
  }
  function starterRobe(actorId) {
    return typeof raceOf === 'function' && raceOf(actorId).includes('riekling') ? rieklingMageStarterRobe : mageStarterRobe;
  }

  // The Review page can change its soft picks without writing server state;
  // send the actual grant catalog only during creation. No kit is issued here.
  function starterKitCatalog(actorId) {
    var clothing = g.__thornswoodChargen;
    var spoils = g.__thornswoodSpoils;
    var farm = g.__thornswoodFarming;
    var property = g.__thornswoodProperty;
    function describe(goods) {
      return goods.map(function (entry) {
        var name = entry.name;
        // The two petty gems share a display name in the generated name table.
        if (!name && entry.item === '2e4e3:Skyrim.esm') name = 'Filled Petty Soul Gem';
        if (!name && property && property.baseItemName) name = property.baseItemName(idOf(entry.item));
        return { item: entry.item, name: name || entry.item, count: entry.count };
      });
    }
    function tool(key) {
      if (typeof toolFor !== 'function') return [];
      var found = toolFor(key);
      return found ? [{ item: found.give, name: found.name, count: 1, uses: key === 'fisher' ? POLE_USES : TOOL_USES }] : [];
    }
    var basics = clothing && clothing.startingBasics ? describe(clothing.startingBasics(actorId)) : [];
    var gold = spoils && spoils.startingPurse ? spoils.startingPurse(actorId) : null;
    if (gold) basics.unshift({ item: mp.getDescFromId(spoils.GOLD), name: 'Gold', count: gold });
    var classes = {}, professions = {};
    for (var cls in P.TABLE.classes) {
      var goods = starterGoods('class', cls);
      if (cls === 'farmer' && farm && farm.startingSeedGoods) goods = goods.concat(farm.startingSeedGoods());
      classes[cls] = tool(cls).concat(describe(goods));
    }
    for (var prof in P.TABLE.professions) {
      if (prof === 'mage') {
        professions.mage = describe([{ item: starterRobe(actorId), count: 1 }]);
        continue;
      }
      for (var half of P.halvesOf(prof)) {
        professions[half] = tool(prof).concat(describe(starterGoods('profession', prof, half)));
      }
    }
    return { basics: basics, gold: gold, classes: classes, professions: professions };
  }

  /* The marks as the panel sends them, down to the ones the rulebook knows, or null. */
  function marksOf(text) {
    var got = null;
    if (text.length > 600) { return null; }
    try { got = JSON.parse(text); } catch (e) { return null; }
    if (!got || typeof got !== 'object') { return null; }
    var prof = Object.prototype.hasOwnProperty.call(P.TABLE.professions, got.profession) ? got.profession : '';
    var may = prof ? (prof === 'mage' ? P.TABLE.schools : P.halvesOf(prof)) : [];
    var subs = (Array.isArray(got.subs) ? got.subs : []).filter(function (k, i, all) { return may.indexOf(k) >= 0 && all.indexOf(k) === i; });
    return {
      profession: prof, subs: subs.slice(0, prof === 'mage' ? 2 : 1),
      'class': Object.prototype.hasOwnProperty.call(P.TABLE.classes, got['class']) ? got['class'] : '',
      spells: (prof === 'mage' && Array.isArray(got.spells) ? got.spells : []).filter(function (n) { return typeof n === 'string' && !!P.spellAt(n); }).slice(0, 2),
      later: (Array.isArray(got.later) ? got.later : []).filter(function (k, i, all) { return ['profession', 'class', 'spells'].indexOf(k) >= 0 && all.indexOf(k) === i; })
    };
  }

  function command(word, parts, actorId, profileId, toProfile, cmd) {
    /*
      THE FARMING WORDS, handed straight on.

      They arrive here because handle() in the chat block calls this function
      first and every word this server answers is registered in one place. What
      they do belongs to the farming block, which owns the plots and the claims;
      this is the door they come in at and nothing more.
    */
    if (word === '/plant' || word === '/claim' || word === '/plot' ||
        word === '/deed' || word === '/deeds' || word === '/lock' ||
        word === '/unlock' || word === '/mold' || word === '/moldhere' || word === '/doorlook' || word === '/key' ||
        word === '/companyterms' ||
        word === '/office' || word === '/evict' || word === '/dropbox' ||
        word === '/rent' || word === '/sleephere' || word === '/upkeep' || word === '/notice' || word === '/job' ||
        word === '/board' || word === '/take' ||
        word === '/haul' || word === '/world' ||
        word === '/storage' || word === '/storagelook' || word === '/giveup' ||
        word === '/deliver' ||
        word === '/dropjob' || word === '/unpin') {
      if (!actorId) {
        toProfile(profileId, 'The server cannot find your character right now. Give it a moment and try again.');
        return true;
      }
      /*
        PROPERTY GETS FIRST REFUSAL ON /claim, AND ONLY WHEN THEY ARE AT A DOOR.

        Farming has owned /claim since it was built and it claims ground. The
        property system claims a building, and Patrick settled that claiming
        happens at a door. So the same word means the doorstep when somebody is
        standing on one and the field when they are not, and neither of them has
        to guess: the property block answers false unless the engine has just
        told us they opened a door of a building it knows.

        A home and its farm are one claim, in the code as in the design: the
        house's claim carries the ground outside its front door, and
        claimCovering asks the property block (coversGround) before this
        block's own claims.
      */
      var prop = g.__thornswoodProperty;
      if (prop && prop.command) {
        try {
          if (prop.command(word, parts, actorId, profileId, toProfile, cmd)) { return true; }
        } catch (eProp) {
          clog('the property word', word, 'threw:', eProp);
          toProfile(profileId, 'That did not work. Tell staff with /helpme and say which door you were at.');
          return true;
        }
      }
      if (word !== '/plant' && word !== '/claim' && word !== '/plot') {
        // Every other word here is the property block's alone, so there is no
        // farming answer to fall through to.
        toProfile(profileId, 'Property is not running on this server right now. Tell staff with /helpme.');
        return true;
      }
      var farm = g.__thornswoodFarming;
      if (!farm || !farm.command) {
        toProfile(profileId, 'Farming is not running on this server right now. Tell staff with /helpme.');
        clog('a farming word arrived and the farming block is not loaded:', word);
        return true;
      }
      try {
        farm.command(word, parts, actorId, profileId, toProfile);
      } catch (eFarm) {
        clog('the farming word', word, 'threw:', eFarm);
        toProfile(profileId, 'That did not work. Tell staff with /helpme and say what you were standing next to.');
      }
      return true;
    }

    // Masters and apprentices (#1388): see apprenticeCommand above.
    if (word === '/apprentice') {
      apprenticeCommand(parts, actorId, profileId, toProfile);
      return true;
    }

    if (word !== '/pick' && word !== '/spend') { return false; }
    if (!actorId) {
      toProfile(profileId, 'The server cannot find your character right now. Give it a moment and try again.');
      return true;
    }
    var s = stateOf(actorId);
    var chargen = g.__thornswoodChargen;
    var creating = !!(chargen && chargen.isChoosing(actorId));
    var r = null;
    var spellPicked = null;   // set when this command was a spell, so it can
                              // be put on the character after the write
    var staffPicked = null;   // the same for a staff spell: { desc, name, rank }
    /*
      WHICH PICK A REFUSAL ANSWERS. Part of the contract with the panel: a
      note carries about, so the panel clears that one pick and leaves the
      others where they are. A refusal with no name on it left the panel
      guessing which of four buttons had just been told no.
    */
    var about = null;

    if (word === '/pick') {
      var what = String(parts[1] || '').toLowerCase();
      if (what === 'halldoor') {
        var action = String(parts[2] || '').toLowerCase();
        if (creating && (action === 'walk' || action === 'return') && chargen.setHallDoorWalk(actorId, action === 'walk')) {
          writeState(actorId, s, true);
        }
        return true;
      }
      if (what === 'marks') {
        // The panel's marks while creating, kept for next time. The panel has them already, so nothing is sent.
        var marks = creating ? marksOf(parts.slice(2).join(' ')) : null;
        if (marks) { chargen.savePicks(actorId, marks); }
        return true;
      }
      if (what === 'notice') {
        // Read in the Inbox: the notice goes, or with 'all' every one of them.
        var noticeId = String(parts[2] || ''), kept = noticeId === 'all' ? [] :
          (Array.isArray(s.notices) ? s.notices : []).filter(function (n) { return n && n.id !== noticeId; });
        if (Array.isArray(s.notices) && kept.length < s.notices.length) {
          s.notices = kept;
          writeState(actorId, s, true);
        }
        return true;
      }
      if (what === 'refresh') {
        // A refresh asks for the panel outright, so it is sent whether
        // anything changed or not: that is the whole point of the command.
        // And drawn whether anything changed or not: see sentNow.
        writeState(actorId, s, true);   // the write is what fires updateOwner
        return true;
      }
      /*
        'Not now.' The panel was closed on purpose, so stop pushing it back.

        Djinn: "There is no way to leave the character creation screen except
        to make a character then log out." Escape and K always shut it and the
        reminder reopened it thirty seconds later, which is the same as not
        being able to shut it.

        NOTHING ABOUT THE CHARACTER IS DECIDED HERE. No class, no profession,
        no home, no half made character left behind, which is the trap the
        four stamped-done-with-no-face characters fell into. It moves one
        timestamp. The reminder still comes, ten minutes later instead of
        thirty seconds, because somebody who shut the panel and then forgot
        about it still has to be told how to get back to it.
      */
      /*
        Put this away, on the First steps page (#3166): the guide stops being
        shown, and the panel is sent again without it. Nothing else changes.
      */
      if (what === 'firststeps') {
        var FSH = g.__thornswoodFirstSteps;
        var hid = false;
        var firstAction = String(parts[2] || '').toLowerCase();
        try {
          if (FSH && firstAction === 'hide' && FSH.hide) hid = FSH.hide(actorId);
          if (FSH && firstAction === 'show' && FSH.show) hid = FSH.show(actorId);
        }
        catch (eHide) { hid = false; clog('first steps threw at put away:', eHide); }
        writeState(actorId, s, true);
        if (hid) { toProfile(profileId, firstAction === 'show' ? 'First steps are available again.' : 'Put away. The first steps are off your panel.'); }
        return true;
      }
      if (what === 'later') {
        var pushed = false;
        try { pushed = !!(chargen && chargen.remindLater && chargen.remindLater(actorId)); }
        catch (e) { pushed = false; }
        toProfile(profileId, pushed
          ? 'Closed. Press Escape when you want it back; nothing has been chosen.'
          : 'Closed. Press Escape to open it again.');
        return true;
      }
      /*
        A filled perk's Use button on the K panel (#1385): Font of Magic. The
        skill perks block decides and keeps the clock, so nothing about the
        character changes here. A refusal is answered like any other pick, as
        a note about 'perk' and the same line in the chat.
      */
      if (what === 'perk') {
        var PKU = g.__thornswoodPerks;
        var used = (PKU && PKU.use) ? PKU.use(actorId, s, parts[2])
          : { ok: false, why: 'perks are not running on this server right now' };
        if (!used.ok) {
          toProfile(profileId, 'No: ' + used.why + '.');
          s.note = { text: used.why, at: Date.now(), about: 'perk' };
          writeState(actorId, s, true);
          clog(word, parts.slice(1).join(' '), 'for', actorId.toString(16), 'refused:', used.why);
          return true;
        }
        // An earlier refusal is answered now, as an accepted pick clears it.
        if (s.note) { s.note = null; writeState(actorId, s, true); }
        toProfile(profileId, used.line);
        clog(word, parts.slice(1).join(' '), 'for', actorId.toString(16), 'accepted');
        return true;
      }
      /*
        Teach a spell (#10541), and the lessons of a master (#10543): each
        answers with its own line and writes what it changes itself.
      */
      if (what === 'teach' || what === 'lesson') {
        var MAG = what === 'teach' ? g.__thornswoodMagicForOthers : g.__thornswoodLessons;
        var answered = MAG ? MAG.pick(actorId, parts.slice(2)) : { ok: false, why: 'the College is not running on this server right now' };
        var after = stateOf(actorId);
        after.note = answered.ok ? null : { text: answered.why, at: Date.now(), about: what };
        writeState(actorId, after, true);
        toProfile(profileId, answered.ok ? answered.line : 'No: ' + answered.why + '.');
        return true;
      }
      if (what === 'changeclass' || what === 'changeprofession') {
        about = what;
        var kind = what === 'changeclass' ? 'class' : 'profession';
        var choice = String(parts[2] || '').toLowerCase();
        var detail = String(parts[3] || '').toLowerCase();
        var half = choice === 'mage' ? detail.split(',') : mapHalf(detail);
        r = creating ? {ok:false,why:'finish making your character first'} : P.changeChoice(s,kind,choice,half);
        if (r.ok && kind === 'profession') {
          var knowledge = g.__thornswoodCharacterKnowledge;
          var prepared = knowledge && knowledge.prepare ? knowledge.prepare(r.state) : {ok:false,why:'the spell service is unavailable'};
          if (!prepared.ok) r = {ok:false,why:prepared.why};
          else r.state = prepared.state;
        }
      } else if (what === 'class') {
        about = 'class';
        r = P.pickClass(s, String(parts[2] || '').toLowerCase());
      } else if (what === 'profession') {
        about = 'profession';
        var prof = String(parts[2] || '').toLowerCase();
        var rest = String(parts[3] || '').toLowerCase();
        r = (prof === 'mage')
          ? P.pickProfession(s, prof, rest ? rest.split(',') : [])
          : P.pickProfession(s, prof, mapHalf(rest));
      } else if (what === 'town') {
        about = 'town';
        var town = String(parts[2] || '').toLowerCase();
        if (!creating) {
          r = { ok: false, why: 'your home is already chosen' };
        } else if (!chargen.hasTown(town)) {
          r = { ok: false, why: 'no such town' };
        } else if (chargen.heldBy && chargen.heldBy(town)) {
          r = { ok: false, why: 'it is held (' + chargen.heldBy(town) + ') until it is freed' };
        } else if (!chargen.doorTownOf || chargen.doorTownOf(actorId) !== town) {
          // Where to start is chosen by the cellar door gone through, and
          // nowhere else (Patrick, 20 Dec 2026: "remove the Panel's Hold
          // pick and just use the door").
          r = { ok: false, why: 'open the door of the hold you want to start in first' };
        } else {
          var s2 = P.clone(s);
          s2.home = town;
          r = { ok: true, state: s2 };
        }
      } else if (what === 'spell') {
        about = 'spell';
        // The name has spaces in it, so everything after the word is the
        // name: 'Ice Spike', 'Bane of the Undead'. Case does not matter.
        var wanted = parts.slice(2).join(' ');
        var bookWanted = P.spellAt(wanted);
        var holdsTome = true;
        if (bookWanted && bookWanted.rank === 'master') {
          var tomeDesc = P.masterTomeDesc ? P.masterTomeDesc(bookWanted.name) : '';
          var tomeId = tomeDesc ? idOf(tomeDesc) : 0;
          var held = 0;
          if (tomeId) {
            try {
              var tomeInv = mp.get(actorId, 'inventory');
              var tomeEntries = (tomeInv && tomeInv.entries) || [];
              for (var ti = 0; ti < tomeEntries.length; ti++) {
                if (tomeEntries[ti] && tomeEntries[ti].baseId === tomeId) {
                  held += (tomeEntries[ti].count || 1);
                }
              }
            } catch (eHold) { held = 0; }
          }
          holdsTome = held > 0;
        }
        // The traditions this character's faction books hold them in (#8583).
        var collegeBlock = g.__thornswoodCollege;
        var member = (collegeBlock && collegeBlock.traditionsOf) ? collegeBlock.traditionsOf(actorId) : [];
        // A faction's place teaches its spells (#8583, A on q-8583-teachers):
        // standing there, a master spell of its list needs no tome.
        var placeTeaches = false;
        if (!holdsTome && bookWanted && bookWanted.tradition) {
          var placeBlock = g.__thornswoodAskStaff;
          try {
            placeTeaches = !!(placeBlock && placeBlock.atFactionPlace &&
                              placeBlock.atFactionPlace(actorId, bookWanted.tradition));
          } catch (ePlace) { placeTeaches = false; }
        }
        r = P.pickSpell(s, wanted, holdsTome || placeTeaches, member);
        if (r.ok && bookWanted && bookWanted.rank === 'master' && !placeTeaches) {
          var spentTome = false;
          try {
            spentTome = !!(typeof takeItemById === 'function' &&
              takeItemById(actorId, idOf(P.masterTomeDesc(bookWanted.name)), 1));
          } catch (eSpend) { spentTome = false; }
          if (!spentTome) {
            r = { ok: false, why: 'the master tome has to leave the pack, and it did not' };
          }
        }
        if (r.ok) {
          var book = P.spellAt(wanted);
          spellPicked = book ? book.name : null;
        }
      } else if (what === 'staffspell') {
        /*
          An Enchanter unlocks a staff spell (#1128): the K page sends the
          spell's desc, and a person typing can give its name. Everything
          after the word is the spell, spaces and all ('Odin - Skyrim Magic
          Overhaul.esp' has them).
        */
        about = 'staffspell';
        var SS = g.__thornswoodStaffSpells;
        r = (SS && SS.unlock) ? SS.unlock(P, s, parts.slice(2).join(' '))
          : { ok: false, why: 'staff spells are not running on this server right now' };
        if (r.ok) { staffPicked = r.spell; }
      } else if (what === 'study') {
        /*
          A semester at the College (#1387) is taken by pressing E at a
          study desk in one of its halls (Patrick, 22 October 2026, A), never
          picked: the college block's deskActivated hands out the points. A
          K panel from before the desks still sends this from its Study
          button, and is told where the desks are.
        */
        about = 'study';
        r = { ok: false, why: 'a semester is taken at a study desk in one of the College\'s halls: press E at the desk' };
      } else if (what === 'weave') {
        // A Master Weaver's pick on the profession card (#1398): see weaveOf.
        about = 'weave';
        var weave = String(parts[2] || '').toLowerCase();
        if (!weaveOf(s)) {
          r = { ok: false, why: 'only a Master Weaver picks what a garment carries' };
        } else if (weave !== 'warmth' && weave !== 'armour') {
          r = { ok: false, why: 'a garment carries warmth or armour' };
        } else {
          var woven = P.clone(s);
          woven.weave = weave;
          r = { ok: true, state: woven, line: weaveLine(weave) };
        }
      } else if (what === 'spend') {
        about = 'spend';
        r = P.spendPoint(s, String(parts[2] || '').toLowerCase(), parts[3]);
      } else if (what === 'unlock') {
        about = 'spend';
        var unlock = String(parts[2]||'').toLowerCase();
        if (unlock === 'ride' || unlock === 'saddle') mountedPolicy(actorId, s);
        r = P.buyUnlock(s, unlock);
      } else if (what === 'refund') {
        about = 'spend';
        r = creating ? P.refundCreationPoints(s, String(parts[2] || '').toLowerCase()) : { ok: false, why: 'creation points cannot be taken back after arrival' };
      } else {
        toProfile(profileId, 'Pick what? class, profession, spell, staffspell or town.');
        return true;
      }
    } else {
      about = 'spend';
      r = P.spendPoint(s, String(parts[1] || '').toLowerCase(), parts[2]);
    }

    if (!r.ok) {
      toProfile(profileId, 'No: ' + r.why + '.');
      // The same word to the panel, through the property, since a refusal
      // changes nothing else and the panel would otherwise sit on 'Sent'.
      // about says which pick it answers, so the panel clears that one.
      // Always sent, even when it is the same refusal as a moment ago and the
      // panel is already showing it: a refusal is an answer to something
      // somebody just pressed, and an answer that arrives sometimes is worse
      // than no answer at all.
      s.note = { text: r.why, at: Date.now(), about: about };
      writeState(actorId, s, true);
      clog(word, parts.slice(1).join(' '), 'for', actorId.toString(16), 'refused:', r.why);
      return true;
    }
    r.state.note = null;
    var st = writeState(actorId, r.state);
    if (!writeResults[actorId]) {
      toProfile(profileId, 'The character change could not be saved. Nothing was learned or spent.');
      return true;
    }
    clog(word, parts.slice(1).join(' '), 'for', actorId.toString(16), 'accepted');

    /*
      A point spent says what it did when that is more than the panel shows
      (#1385): the perk, the moment a sub-skill fills, and for Precision,
      what critical chance is worth. The skill perks block words both.
    */
    if (about === 'spend') {
      var PK = g.__thornswoodPerks;
      var spentIn = String((word === '/pick' ? parts[2] : parts[1]) || '').toLowerCase();
      var spentLine = (PK && PK.spendLine) ? PK.spendLine(st, spentIn) : '';
      if (spentLine) { toProfile(profileId, spentLine); }
    }

    /*
      A NEW FARMER GETS SEED. Patrick, 20 September: 'to make it so they can
      become full we could give farmers a few starting crops or something'.

      Here because this is the moment the server learns that somebody has become
      a Farmer, and it cannot run twice: this line is past the refusal above, and
      pickClass refuses a second class for the life of the character, so nobody
      can stand here collecting seed.

      IT IS NO LONGER THE ONLY DOOR, and that is the correction of 20 September.
      Being the only one meant two groups of Farmers could never farm: anybody
      who picked the class on an earlier build, because they have a character
      property and their pick is long past, and
      anybody who lost the nine crops they were handed, because nothing else in
      the server can give them one. Both of them now ask at a plot: offerSeed in
      the farming block hands seed to a Farmer whose pack holds no produce of any
      crop, at /plant, no more often than TUNING.farming.seedAgainHours. It is
      still never handed out from a read: stateOf, which every gate and every
      press calls, writes at most a fresh character with nothing chosen, and
      handing out inventory from a read is how a pack quietly fills up.
    */
    if (about === 'class' && st.cls === 'farmer') {
      var farming = g.__thornswoodFarming;
      if (farming && farming.giveSeeds) {
        try {
          var seeded = farming.giveSeeds(actorId);
          if (seeded) { toProfile(profileId, seeded); }
        } catch (eSeed) {
          clog('could not give starting seed to', actorId.toString(16) + ':', eSeed);
        }
      }
    }

    /*
      THE TOOL THE WORK NEEDS, handed over at the pick.

      Patrick, 20 September: 'if you choose miner you should start with a
      pickaxe, unequipped is fine just in the inventory, the woodworker needs to
      start with an axe', and 'to be able to farm you need a hoe so give farmers
      a hoe'. Skyrim has no hoe and the farmer gets a shovel; the whole of that
      is written out over TOOLS.

      Here for the same reason the seed is here: this is the moment the server
      learns somebody has become a Miner, a Woodworker or a Farmer, and it
      cannot run twice, because this line is past the refusal above and neither
      pickClass nor pickProfession will take a second one.

      IT IS NOT THE ONLY DOOR, and it must not be. Every character that exists
      today picked their class before any of this was written, so the pick is
      long behind them and nothing here would ever reach them. toolGate at the
      seam, the kiln and the plot is the way back, exactly as offerSeed is the
      way back for the seed, and it is what keeps a required tool from being a
      class taken away from the people who already chose it.

      THE BENCH TRADES' TOOLS TOO (#3162, #3166). Patrick, 22 October 2026: a new
      character gets the basic tool for the profession they pick. The Smith,
      Tailor, Cook, Alchemist and Enchanter each have a tool in TOOLS since
      #3162, so their pick hands it over here the way the Miner's does: a
      hammer, a pair of shears, a wooden ladle, an alembic and a rune knife.

      A class or a profession with no tool of its own falls straight through:
      toolFor answers null and giveTool answers null, and nothing is said.
    */
    if (about === 'class' || about === 'profession') {
      var whose = (about === 'class') ? st.cls : st.prof;
      if (whose) {
        try {
          var handed = giveTool(actorId, whose);
          if (handed) { toProfile(profileId, handed); }
        } catch (eTool) {
          clog('could not give the', whose, 'tool to', actorId.toString(16) + ':', eTool);
        }
      }
    }

    let goods = about === 'class' ? starterGoods('class', st.cls) :
                  about === 'profession' ? starterGoods('profession', st.prof, st.half) : [];
    if (!goods.length) goods = null;
    const choseMage = about === 'profession' && st.prof === 'mage';
    if (goods || choseMage) {
      try {
        if (choseMage) {
          const robe = starterRobe(actorId);
          const robeId = idOf(robe);
          const inventory = mp.get(actorId, 'inventory');
          if (!inventory || !Array.isArray(inventory.entries)) { throw new Error('Inventory unavailable'); }
          if (!inventory.entries.some((entry) => entry.baseId === robeId && entry.count > 0)) {
            goods = [{ item: robe, count: 1 }];
          }
        }
        if (goods) {
          if (!addItemsAtomic(actorId, goods)) { throw new Error('One or more starter items are missing from the load order'); }
          toProfile(profileId, 'Your starting supplies are in your pack.');
        }
      } catch (err) {
        clog('could not give starting supplies to', actorId.toString(16) + ':', err);
        toProfile(profileId, 'Your choice was saved, but your starting supplies could not be added. Ask staff for help.');
      }
    }
    if (about === 'class' && st.cls === 'gatherer') {
      toProfile(profileId, 'Start by gathering novice plants such as tundra cotton or thistle. Your hands are enough.');
    }
    if (about === 'profession' && st.prof === 'alchemist') {
      toProfile(profileId, 'Eat one of each ingredient to learn its taste. Keep the other two for your first mix.');
    }

    /*
      A spell is the one pick that has to reach the game as well as the
      state. It is put on the character straight away rather than waiting
      for the next spawn, and put back on every spawn after that. A spell
      with no form id yet is in the book and not in the hands, which
      grantSpell says in the log and nothing else notices.
    */
    if (about === 'weave' && r.line) { toProfile(profileId, r.line); }

    if (spellPicked) {
      grantSpell(actorId, spellPicked, true);
      toProfile(profileId, 'You learn ' + spellPicked + '.');
      // The hours a spell is worth in its school can be the ones that reach
      // a threshold, and a rank reached is something a person is told.
      var climbed = raiseLines(actorId, r);
      if (climbed) { toProfile(profileId, climbed); }
    }

    /*
      A staff spell unlocked goes on the character too, by its desc: the
      crafting menu lists a staff only for somebody who holds its spell (the
      recipe's HasSpell), and grantKnown puts it back on every spawn.
    */
    if (staffPicked) {
      try {
        if (typeof spellOn === 'function') { spellOn(actorId, staffPicked.desc, true); }
      } catch (eStaff) {
        clog('could not put staff spell', staffPicked.desc, 'on', actorId.toString(16), eStaff);
      }
      var left = P.staffPoints(st);
      toProfile(profileId, 'You unlock ' + staffPicked.name + ' for staves, and you can bind it into a staff ' +
                'at a staff enchanter now. ' + (left ? left + ' staff spell point' + (left === 1 ? '' : 's') + ' left.'
                                                      : 'No staff spell points left; more come with every Bladebinder rank.'));
    }

    // The home is the one pick that ends creation. Class and profession may
    // still be unset: they are picked in the world, from the same panel, and
    // the rules (pickClass, pickProfession) refuse only a second one.
    if (creating && st.home) {
      if (chargen.arrive(actorId, st.home)) {
        // Written again so the panel hears creating is over and closes.
        writeState(actorId, st);
        clog('creation finished for', actorId.toString(16) + ':', (st.cls || 'no class yet') + ',',
             (st.prof ? st.prof + (st.half ? '/' + st.half : '') + (st.schools && st.schools.length ? '/' + st.schools.join('+') : '') : 'no profession yet') +
             ', home', st.home);
      }
    }
    return true;
  }

  /*
    The hall calls this when the face is made and on every reminder: one
    property write with creating on, which the client script turns into the
    panel opening. Nothing to decide here; the state is whatever it was.
  */
  function beginCreation(actorId) {
    // Always a redraw. A reminder is the same state as the reminder before it,
    // so a write that only goes out when something changed would send the
    // first one and none of the others, and the panel would never re-open for
    // somebody who closed it while they were still choosing. A redraw carries
    // a new sent, so the client's script draws it and opens the panel (#1730).
    var state = stateOf(actorId);
    if (g.__thornswoodChargen && g.__thornswoodChargen.isChoosing(actorId))
      state = P.creationPoints(state);
    writeState(actorId, state, true);
  }

  /*
    SOMEBODY HAS COME INTO THE WORLD (#1642): the K panel's view, worked out
    now. Called from the chargen tick's first sight of them after a server
    start or a login, the hook the spells and the clothes ride on. A hot
    reload is neither (#3154): the running effects' state is on globalThis
    (__thornswoodPerkState, __thornswoodManeuverState), so the view they
    were last sent still holds.

    The view is kept on the character, and the map the client applies is in
    it (effects): the tree, what the needs take off, and what a running
    effect adds, a warrior's Rush, Font of Magic and restoration strain. Each
    of those runs in memory and ends on a timer that sends the view again
    without it. A restart loses the timers and leaves the stored view carrying
    the effect. skymp5-client reconnects by itself after a restart, with the
    page and the panel still up, so the game keeps the speed or the free
    spells it was last sent, and nothing on it asks for the view again. So
    the view a person gets on arrival is the one worked out at this moment,
    out of what is running now, which after a restart is nothing. Not a
    redraw: it is sent when it is not the view this server last sent them,
    and after a restart this server has sent them none.

    Somebody still being made is left to the creation hall, which sends
    theirs on its first pass after the settle (beginCreation).

    Withered (#1387) is the one that is kept on the character rather than in
    memory, because it lasts 30 real minutes: it is in the view while it runs,
    and its end is armed here, in this process, before the view is worked out.
  */
  function arrival(actorId) {
    var chargen = g.__thornswoodChargen;
    if (chargen && chargen.isChoosing && chargen.isChoosing(actorId)) { return null; }
    var durability = g.__thornswoodDurability;
    if (durability && durability.normalizeStarterBow) {
      try { durability.normalizeStarterBow(actorId); } catch (e) {
        clog('could not correct the starter bow name for', actorId.toString(16) + ':', e);
      }
    }
    var college = g.__thornswoodCollege;
    if (college && college.witheredAtLogin) {
      try { college.witheredAtLogin(actorId); } catch (e) { clog('withered at arrival threw for', actorId.toString(16) + ':', e); }
    }
    // A member casts in their faction's own clothes (#10547).
    if (g.__thornswoodFactionRobes) { g.__thornswoodFactionRobes.tell(actorId); }
    // Whether they wear a disguise still, before anybody is told their name (#10549).
    if (g.__thornswoodDisguise) { g.__thornswoodDisguise.look(actorId); }
    // The game is taught what the character knows of alchemy (#3134).
    var alchemy = g.__thornswoodAlchemy;
    if (alchemy && alchemy.arrival) {
      try { alchemy.arrival(actorId); } catch (e) { clog('alchemy at arrival threw for', actorId.toString(16) + ':', e); }
    }
    // And the map is shown the markers the character found (#9059).
    var markers = g.__thornswoodMapMarkers;
    if (markers && markers.arrival) {
      try { markers.arrival(actorId); } catch (e) { clog('map markers at arrival threw for', actorId.toString(16) + ':', e); }
    }
    // And the game is given back the character's favourites (#9059).
    var favourites = g.__thornswoodFavourites;
    if (favourites && favourites.arrival) {
      try { favourites.arrival(actorId); } catch (e) { clog('favourites at arrival threw for', actorId.toString(16) + ':', e); }
    }
    /*
      The trade window as the server holds it (#5464). A trade lives in memory
      and the window's view is a property the server keeps across a restart,
      so after one the stored view still names a trade nobody is in. Sent here
      for the same reason as the view below: arrival is when the game is told
      what is true now.
    */
    var trade = g.__thornswoodTrade;
    if (trade && trade.refresh) {
      try { trade.refresh(actorId); } catch (e) { clog('the trade window at arrival threw for', actorId.toString(16) + ':', e); }
    }
    // Something waits in the Inbox: say so once at login, in the corner.
    var notices = stateOf(actorId).notices;
    if (Array.isArray(notices) && notices.length) {
      alertOne(actorId, notices.length === 1 ? 'A notice waits in your Inbox (Esc).' : notices.length + ' notices wait in your Inbox (Esc).', 'good', 8000);
    }
    return writeState(actorId, stateOf(actorId));
  }

  /*
    THE STARTING POINTS SETTLED, ONCE, AT SERVER START (Patrick, page answer
    B on q-placed-points-main, 23 Dec 2026). P.settleStartingPoints says what
    is taken back and given. The world has every saved character in memory
    before the gamemode runs (PartOne::AttachSaveStorage reads them all), so
    every one is settled here, the offline ones too: the profiles in this
    server's character register and in the site's allowed list, each looked
    up. Each changed character gets a notice in its Inbox, waiting for them.
    A character is marked settled, so a restart or a reload does nothing
    twice. ONE RELEASE ONLY: the release after Main has run it takes this and
    P.settleStartingPoints out.
  */
  function settledNotice(r) {
    var points = Number(r.state.points) || 0, words = [];
    if (r.took) {
      words.push('Everybody now starts with the same 5 skill points to place, so the ' + r.took +
        (r.took === 1 ? ' point' : ' points') + ' your profession, half or class placed in your skill tree ' + (r.took === 1 ? 'was' : 'were') + ' taken back.');
    }
    if (r.gave) words.push((r.took ? 'You have been given the 5 starting points too.' : 'Everybody now starts with 5 skill points to place, and you have been given yours.'));
    if (r.unfilled.length) {
      words.push((r.unfilled.length === 1 ? r.unfilled[0] + ' is' : r.unfilled.join(' and ') + ' are') + ' at 4 now, so ' + (r.unfilled.length === 1 ? 'its perk waits' : 'their perks wait') + ' until you fill ' + (r.unfilled.length === 1 ? 'it' : 'them') + ' again.');
    }
    if (points > 0) words.push('You have ' + points + (points === 1 ? ' skill point' : ' skill points') + ' to spend on the Skill tree: Esc, then You, then Skill tree.');
    return { id: 'starting-points', at: Date.now(), title: 'Your skill points', text: words.join(' ') };
  }
  function settleEveryone() {
    if (typeof mp.getActorsByProfileId !== 'function' || !P.settleStartingPoints) return;
    var fs = null, path = null;
    try { fs = require('fs'); path = require('path'); } catch (e) { return; }
    var priv = 'private';
    try { var cfg = JSON.parse(fs.readFileSync('server-settings.json', 'utf8')); if (cfg && cfg.privDir) priv = String(cfg.privDir); }
    catch (e) { clog('starting points: server-settings.json unread, so the private folder is', priv + ':', e && e.message); }
    var pids = {};
    try {
      var book = JSON.parse(fs.readFileSync(path.join(priv, 'characters.json'), 'utf8').replace(/^\uFEFF/, ''));
      Object.keys((book && book.who) || {}).forEach(function (k) { if (Number(k) > 0) pids[Number(k)] = true; });
    } catch (e) { clog('starting points: no character register to read:', e && e.message); }
    try {
      var allowed = JSON.parse(fs.readFileSync(path.join(priv, 'allowed.json'), 'utf8').replace(/^\uFEFF/, ''));
      ((allowed && allowed.profiles) || []).forEach(function (k) { if (Number(k) > 0) pids[Number(k)] = true; });
    } catch (e) { clog('starting points: no allowed list to read:', e && e.message); }
    var settled = 0, told = 0;
    Object.keys(pids).forEach(function (pid) {
      var actors = [];
      try { actors = mp.getActorsByProfileId(Number(pid)) || []; } catch (e) { clog('starting points: the characters of', pid, 'could not be listed:', e); actors = []; }
      actors.forEach(function (actorId) {
        var s = readState(actorId);
        if (!s) return;
        var chargen = null;
        try { chargen = mp.get(actorId, 'thornswoodChargen'); } catch (e) { clog('starting points: no creation record for', actorId.toString(16) + ':', e); chargen = null; }
        var creating = !(chargen && chargen.stage === 'done');
        var r = P.settleStartingPoints(s, creating);
        if (!r.ran) return;
        // Somebody still making their character sees the tree as it is now.
        if (!creating && (r.took || r.gave)) {
          r.state.notices = (Array.isArray(r.state.notices) ? r.state.notices : []).filter(function (n) { return n && n.id !== 'starting-points'; });
          r.state.notices.push(settledNotice(r));
          told++;
        }
        try { mp.set(actorId, CHAR_PROPERTY, r.state); settled++; }
        catch (e) { clog('starting points: could not settle', actorId.toString(16) + ':', e); }
      });
    });
    clog('starting points: settled ' + settled + ' character(s), ' + told + ' told in their Inbox');
  }
  settleEveryone();

  /*
    A notice in a character's Inbox, in the world or not, waiting until they
    mark it read: { id, at, title, text }. One with an id they have already is
    replaced. Answers whether it was left.
  */
  function leaveNotice(profileId, notice) {
    var actors = [];
    try { actors = mp.getActorsByProfileId(Number(profileId)) || []; } catch (e) { clog('a notice: the character of profile', profileId, 'could not be found:', e); }
    var actorId = actors[0], s = actorId ? readState(actorId) : null;
    if (!s) { return false; }
    s = Object.assign({}, s, { notices: (Array.isArray(s.notices) ? s.notices : []).filter(function (n) { return n && n.id !== notice.id; }).concat([notice]) });
    if ((mp.get(0, 'onlinePlayers') || []).indexOf(actorId) < 0) {
      try { mp.set(actorId, CHAR_PROPERTY, s); return true; }
      catch (e) { clog('a notice could not be left for', actorId.toString(16) + ':', e); return false; }
    }
    writeState(actorId, s, true);
    if (writeResults[actorId] !== true) { return false; }
    alertOne(actorId, 'A notice waits in your Inbox (Esc).', 'good', 8000);
    return true;
  }

  g.__thornswoodCharacter = {
    leaveNotice: leaveNotice,
    PROPERTY: CHAR_PROPERTY, EMOTE_POWERS: EMOTE_POWERS, stateOf: stateOf, previewState: previewState, writeState: writeState,
    // ReadBookEvent owns AddSpell and consuming the tome after this returns.
    // Saving eligible book/history here must not pre-add that engine spell.
    writeTomeState: function (actorId, s) {
      var next = P.clone(s);
      // Canonical tome rules already enforce the outsider cap. A newly learned
      // eligible spell takes its place beside the currently selected spells.
      if (next.spellHistory && next.spellSelections) {
        if (next.prof !== 'mage' && Object.prototype.hasOwnProperty.call(next.spellSelections, 'spells')) {
          next.spellSelections.spells = ((next.spells && next.spells.known) || []).slice();
        }
        if (next.prof !== 'enchanter' && Object.prototype.hasOwnProperty.call(next.spellSelections, 'staffSpells')) {
          next.spellSelections.staffSpells = (next.staffSpells || []).slice();
        }
      }
      return writeState(actorId, next, false, true);
    },
    writeSucceeded: function (actorId) { return writeResults[actorId] === true; },
    forPanel: forPanel, mapHalf: mapHalf, command: command, skirmishTick: skirmishTick, playedTick: playedTick, recordsFor:recordsFor, recordActivity:recordActivity, recordBigFish:recordBigFish, lastOn:lastOn,
    beginCreation: beginCreation, arrival: arrival, refreshPlayerBase: refreshPlayerBase, supportsPlayerBaseMovement: true, updateOwnerScript: updateOwnerScript,
    gate: gate, gateHalf: gateHalf, credit: credit,
    grantSpell: grantSpell, grantKnown: grantKnown, nameOf: nameOf, raiseLines: raiseLines,
    acceptApprentice: acceptApprentice, masterFor: masterFor, effectsOf: effectsOf,
    masterBeside: masterBeside, BESIDE: BESIDE,
    masterRecord: masterRecord, takeOnMark: takeOnMark, weaveOf: weaveOf,
    rankOf: function (actorId, key) { return P.rankOf(stateOf(actorId), key); }
  };
  clog('ready');
})();
// ==== end thornswood character ====

