// ==== thornswood staff spells ====
/*
  THE STAFF SPELLS: WHAT A STAFF BINDS, AND WHO HAS UNLOCKED IT.

  160 of the Bladebinder's 161 staff recipes carry a HasSpell condition naming
  the staff's own spell. A staff is made only when its spell is unlocked for
  staves: recorded in staffSpells on the character (the thornswoodCharacter
  property, so it survives a restart), which craftAnswer asks through
  refusal() below once rank and half have said yes.

  HOW A SPELL IS UNLOCKED, since 29 September (#1128). Patrick: "Enchanters
  also get their own spell point and spell unlocking system like the Mages
  have ... like Mages, they do not need the tomes; their Enchanter rank
  decides which ranks they can unlock", and "they must also have at least one
  spell of the level below".
    - An Enchanter (either half) unlocks it on K, under Staff spells, which
      sends '/pick staffspell <desc>' (unlock below, P.pickStaffSpell in the
      rules). Three things, the Mage's three: a staff spell point (two to
      start, one with every Bladebinder rank, two at Master), Bladebinder rank
      at or above the spell's rank, and a staff spell of the rank below
      already unlocked (Novice needs none). No tome.
    - Somebody a Master Enchanter taught the Bladebinder half learns it only
      from its tome, under the non-mage rules (learn below,
      P.learnStaffFromTome): a place under LIMITS.outsiderSpells, and Novice
      only, since a taught half never leaves Novice. The spell tomes block
      calls learn when they read one, and spends the tome when the engine
      would not.
    - Reading a tome is otherwise the Mage rules for the spell itself, for an
      Enchanter as for anybody (THE SPELL TOMES block above), and records
      nothing for an Enchanter's staves: the K page is their way in.
  What was recorded under #967 and #1026, when a tome was the only way in,
  stays unlocked.

  WHAT RANK A STAFF SPELL IS. rankOf below: the rulebook's SPELLS when it
  lists the spell, otherwise the rank Build-RecipeTable read out of the game's
  records and wrote beside it in STAFF_SPELLS (the half cost perk's editor
  id, then the effects, the same reading the tomes block does at runtime).

  A SPELL NO TOME TEACHES. Some Apocalypse staves name the copy of a spell only
  a creature casts. Build-RecipeTable prints every one and STAFF_SPELLS lists
  them with no tomes: an Enchanter can still unlock one, and nobody else can.
*/
(function () {
  'use strict';
  var g = globalThis;

  /* Written by scripts\dev\Build-RecipeTable.ps1 out of the game's own records into its
     table file (#5191): every spell a staff recipe binds.
     Spell desc -> its name, its school and rank read out of the records (#1128; null when they cannot be),
     and every BOOK record whose teaches spell flag names it. */
  var STAFF_SPELLS = table('STAFF_SPELLS');

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  // Tome desc -> the spell desc it teaches, built once out of STAFF_SPELLS.
  var byTome = null;
  function spellForTome(tomeDesc) {
    if (!byTome) {
      byTome = {};
      for (var sp in STAFF_SPELLS) {
        if (!own(STAFF_SPELLS, sp)) { continue; }
        var tomes = STAFF_SPELLS[sp].tomes || [];
        for (var i = 0; i < tomes.length; i++) { byTome[tomes[i]] = sp; }
      }
    }
    return own(byTome, tomeDesc) ? byTome[tomeDesc] : null;
  }

  function spellName(spellDesc) {
    return (own(STAFF_SPELLS, spellDesc) && STAFF_SPELLS[spellDesc].name) || 'its spell';
  }

  function taught(spellDesc) {
    return own(STAFF_SPELLS, spellDesc) && (STAFF_SPELLS[spellDesc].tomes || []).length > 0;
  }

  function isStaffSpell(spellDesc) { return own(STAFF_SPELLS, spellDesc); }

  /*
    THE RANK OF A STAFF SPELL (#1128). A spell the rulebook's SPELLS lists is
    the book's, rank and all, the same rule the tomes block keeps; any other
    takes the rank Build-RecipeTable read out of the game's records (the half
    cost perk, then the effects), written beside it in STAFF_SPELLS. null when
    neither can say, and nobody can unlock a spell whose rank cannot be read.
  */
  function rankOf(spellDesc) {
    if (!own(STAFF_SPELLS, spellDesc)) { return null; }
    var P = g.__thornswoodProgression;
    var listed = (P && P.spellByDesc) ? P.spellByDesc(spellDesc) : null;
    if (listed) { return listed.rank; }
    return STAFF_SPELLS[spellDesc].rank || null;
  }

  /** A staff spell as the rules take it: { desc, name, rank }, or null. */
  function spellFor(spellDesc) {
    if (!own(STAFF_SPELLS, spellDesc)) { return null; }
    return { desc: spellDesc, name: spellName(spellDesc), rank: rankOf(spellDesc) };
  }

  /** A staff spell by its desc or by its name as somebody typed it, or null. */
  function find(words) {
    var want = String(words || '').trim();
    if (!want) { return null; }
    if (own(STAFF_SPELLS, want)) { return spellFor(want); }
    var lower = want.toLowerCase();
    for (var sp in STAFF_SPELLS) {
      if (own(STAFF_SPELLS, sp) && sp.toLowerCase() === lower) { return spellFor(sp); }
    }
    for (var sp2 in STAFF_SPELLS) {
      if (own(STAFF_SPELLS, sp2) && String(STAFF_SPELLS[sp2].name || '').toLowerCase() === lower) { return spellFor(sp2); }
    }
    return null;
  }

  /** The staff spells recorded on this character state, as a fresh array. */
  function known(state) {
    var list = state && state.staffSpells;
    return Array.isArray(list) ? list.slice() : [];
  }

  function knows(state, spellDesc) { return known(state).indexOf(spellDesc) !== -1; }

  /**
    An Enchanter unlocks a staff spell on K (/pick staffspell <name>). words
    is the spell's desc or its name. Pure: { ok, state, spell } or
    { ok: false, why, missing }.
  */
  function unlock(P, state, words) {
    var spell = find(words);
    if (!spell) { return { ok: false, why: 'no staff binds a spell called ' + String(words || '').trim() }; }
    if (!spell.rank) { return { ok: false, why: 'nobody can unlock ' + spell.name + ' yet, because its rank cannot be read' }; }
    var r = P.pickStaffSpell(state, spell, rankOf);
    if (r.ok) { r.spell = spell; }
    return r;
  }

  /**
    Somebody a Master Enchanter taught reads the tome of a staff spell: the
    non-mage rules (P.learnStaffFromTome). Pure, the same answer as unlock.
  */
  function learn(P, state, spellDesc) {
    var spell = spellFor(spellDesc);
    if (!spell) { return { ok: false, why: 'not a staff spell' }; }
    if (!spell.rank) { return { ok: false, why: 'nobody can learn ' + spell.name + ' for staves yet, because its rank cannot be read' }; }
    var r = P.learnStaffFromTome(state, spell, rankOf);
    if (r.ok) { r.spell = spell; }
    return r;
  }

  /*
    THE STAFF SPELL PAGE ON K, for an Enchanter, and null for anybody else.

      { points: n, rank: '<their Bladebinder rank>', mine: [desc, ...],
        spells: [[desc, name, rank], ...] }

    spells is every staff spell whose rank can be read, Novice first, then by
    name: 160 short rows, sent only to an Enchanter and only when the panel
    changes. The page draws it the way it draws a mage's spell book and sends
    back '/pick staffspell <desc>' for each one marked.
  */
  var pageRows = null;
  function view(P, state) {
    if (!state || !P || !P.isEnchanter || !P.isEnchanter(state)) { return null; }
    if (!pageRows) {
      var order = { novice: 0, advanced: 1, expert: 2, master: 3 };
      var rows = [];
      for (var sp in STAFF_SPELLS) {
        if (!own(STAFF_SPELLS, sp)) { continue; }
        var rk = rankOf(sp);
        if (!rk || !own(order, rk)) { continue; }
        rows.push([sp, spellName(sp), rk, STAFF_SPELLS[sp].school]);
      }
      rows.sort(function (a, b) {
        if (order[a[2]] !== order[b[2]]) { return order[a[2]] - order[b[2]]; }
        return a[1] < b[1] ? -1 : (a[1] > b[1] ? 1 : 0);
      });
      pageRows = rows;
    }
    return { points: P.staffPoints(state), rank: P.rankOf(state, P.STAFF_HALF) || 'novice',
             mine: known(state), spells: pageRows };
  }

  /** null when this state may bind this row's spell, otherwise the sentence. */
  function refusal(state, row) {
    if (!row || !row.spell || knows(state, row.spell)) { return null; }
    var made = aWord(row.name || 'staff');
    made = made.charAt(0).toUpperCase() + made.slice(1);
    var name = spellName(row.spell);
    var rk = rankOf(row.spell);
    if (!rk) {
      return made + ' binds ' + name + ', and its rank cannot be read, so nobody can make one yet.';
    }
    var P = g.__thornswoodProgression;
    if (P && P.isEnchanter && P.isEnchanter(state)) {
      return made + ' binds ' + name + ', and you have not unlocked it for staves yet. ' +
             'Unlock it on Staff spells in the Esc menu: it takes a staff spell point, ' +
             rk.charAt(0).toUpperCase() + rk.slice(1) +
             ' rank as a Bladebinder, and a staff spell of the rank below. No tome is needed.';
    }
    if (!taught(row.spell)) {
      return made + ' binds ' + name + ', and no spell tome here teaches it, so only an Enchanter can unlock it.';
    }
    return made + ' binds ' + name + ', and you have not learned it for staves yet. ' +
           'Read a spell tome of ' + name + ': somebody a Master Enchanter taught learns Novice staff spells ' +
           'from their tomes, up to ' + ((P && P.TABLE && P.TABLE.limits.outsiderSpells) || 2) + ' of them.';
  }

  g.__thornswoodStaffSpells = {
    STAFF_SPELLS: STAFF_SPELLS, spellForTome: spellForTome, known: known, knows: knows,
    isStaffSpell: isStaffSpell, rankOf: rankOf, spellFor: spellFor, find: find,
    unlock: unlock, learn: learn, view: view, refusal: refusal
  };
})();

/*
  Reading a book. A book that teaches no spell reads exactly as it does in
  Skyrim and nothing is said. A spell tome is decided by THE SPELL TOMES block
  above under the Mage rules (#1026): false keeps the tome and the spell away
  from the reader, and the line says which of the rules is missing, or what
  was learned.
*/
mp.onReadBook = guard('onReadBook', function (actorId, bookBaseId) {
  const tomes = globalThis.__thornswoodTomes;
  // A staff-written quest's "use an item" step.
  const written = globalThis.__thornswoodWrittenQuests;
  if (written) {
    try { written.used(actorId, mp.getDescFromId(Number(bookBaseId) || 0)); }
    catch (e) { log('a quest step could not read ' + Number(bookBaseId).toString(16) + ': ' + String(e)); }
  }
  let r;
  try { r = tomes ? tomes.read(actorId, bookBaseId) : null; }
  catch (e) {
    log('spell tomes: reading or saving failed for ' + Number(actorId).toString(16) + ': ' + String(e));
    r = { refused: true, line: 'The spell could not be learned safely. You keep the tome and your spell points.' };
  }
  if (r && r.line) {
    notify(actorId, r.line);
    say(actorId, r.line);
  }
  if (r && r.refused) {
    /*
      A REFUSED TOME IS HANDED BACK TO THE READER'S PACK ON SCREEN (#2261).
      false keeps the tome on the server (the engine spends it only when a
      spell was learned), but the reader's own Skyrim has already taken it
      out of their inventory the moment they read it, and nothing told it
      otherwise: Ataxayk was refused, kept the tome on the server and saw it
      gone. So the pack is sent again as the server has it, now and once
      more after the client has finished its own read.
    */
    var back = function () { try { mp.set(actorId, 'inventory', mp.get(actorId, 'inventory')); } catch (e) { } };
    back();
    try { setTimeout(back, 750); } catch (e) { }
    return false;
  }
});
// ==== end thornswood staff spells ====

