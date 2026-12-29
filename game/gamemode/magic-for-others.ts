// ==== thornswood magic for others ====
/*
  MAGIC USED FOR OTHERS COUNTS TOWARD A RANK (#10541). docs/systems/magic.md,
  "What counts as work".

  Patrick, 27 December 2026, on the ways up for a mage: teaching a spell,
  healing somebody who is hurt and clearing a dungeon you cast in are work in
  the school they used. A spell cast at nothing still is not. The numbers are
  TUNING.study in the rules (perTaught, perHealed, perClear), and staff set
  them on the XP page.

    TEACHING. A mage beside another mage offers a spell they know, from the
    College part of Spells and recipes in the Esc menu, and the other accepts
    or refuses on the prompt. P.teachSpell holds the rules: every gate of an
    ordinary pick, the point among them. The teacher's work is counted when
    the spell is learned.

    HEALING. The engine names the health a spell gave back to somebody else
    (mp.onSpellHealed), and only when some was missing. The first time in a
    day for each person is work in Restoration. Who and when is kept on the
    healer (healedFor), so a relog starts no new day.

    A DUNGEON. The schools somebody casts in are noted against the tier they
    are standing in (dungeon-rest.ts), or against the run of a built dungeon
    (dungeons.ts). When it comes down, each mage still inside is given the
    work in every school they used there, once.

  All of it goes through creditWork, the one road work takes, so the ceilings,
  the tiredness and the party bonus hold as they do at a seam.
*/
(function () {
  'use strict';
  var g = globalThis;
  var P = g.__thornswoodProgression;
  if (!P || !P.teachSpell) { console.log('[magic for others] the rules are missing, nothing registered'); return; }
  var STUDY = P.TUNING.study;
  var REACH = 700;   // 10 m in game units, the reach a letter is handed over at

  function mlog() { console.log('[magic for others] ' + Array.prototype.slice.call(arguments).join(' ')); }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function word(k) { return k.charAt(0).toUpperCase() + k.slice(1); }
  function listed(names) { return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0]; }
  function char() { return g.__thornswoodCharacter; }
  function isPerson(id) {
    try { return Number(mp.get(id, 'profileId')) > 0; } catch (e) { return false; }
  }
  function nameFor(viewer, other) {
    var soc = g.__thornswoodSocial;
    return soc && soc.nameInLine ? soc.nameInLine(viewer, other) : 'somebody';
  }
  function traditionsOf(actorId) {
    var college = g.__thornswoodCollege;
    return college && college.traditionsOf ? college.traditionsOf(actorId) : [];
  }

  /** Whether more work in a school still moves this mage: they hold it, and it is not at Master. */
  function climbs(s, school) {
    return s.prof === 'mage' && P.schoolsOf(s).indexOf(school) !== -1 && !!P.nextRank(s, school);
  }
  /*
    n work in each of these schools for one thing done, and the line that says
    so. what is the start of it: 'Teaching Flames'. Nothing is counted, and
    '' is answered, when none of the schools can climb any further.
  */
  function count(actorId, schools, n, what) {
    var s = char().stateOf(actorId);
    var fed = schools.filter(function (school) { return climbs(s, school); });
    if (!fed.length || !(n > 0)) { return ''; }
    var raised = fed.map(function (school) { return creditWork(actorId, school, n); }).filter(Boolean);
    mlog(hex(actorId), what + ':', n, 'work in', fed.join(', '));
    return what + ' counts as ' + n + ' work in ' + listed(fed.map(word)) + '.' + (raised.length ? ' ' + raised.join(' ') : '');
  }

  // ------------------------------------------------------------ teaching --
  function beside(a, b) {
    if (String(mp.get(a, 'worldOrCellDesc') || '') !== String(mp.get(b, 'worldOrCellDesc') || '-')) { return false; }
    var p = mp.get(a, 'pos'), q = mp.get(b, 'pos');
    if (!p || !q) { return false; }
    var dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
    return dx * dx + dy * dy + dz * dz <= REACH * REACH;
  }
  /*
    The near list's row (social.ts): the character a mage teaches from, or
    null, and the spells they could teach one person near them, or null. The
    list decides only what is drawn; the offer asks all of it again.
  */
  function teacherRecord(actorId) {
    var s = char().stateOf(actorId);
    return s && s.prof === 'mage' && s.spells && (s.spells.known || []).length ? s : null;
  }
  function teachMark(teacher, learnerId) {
    var s = char().stateOf(learnerId);
    if (!s || s.prof !== 'mage' || P.spellPoints(s) <= 0) { return null; }
    var names = P.teachable(teacher, s, traditionsOf(learnerId));
    return names.length ? names : null;
  }

  /* '/pick teach <form id> <spell>': the Offer button. Answers { ok, line } or { ok, why }. */
  function offer(actorId, words) {
    var soc = g.__thornswoodSocial;
    if (!soc || !soc.offer) { return { ok: false, why: 'asking somebody is not running on this server right now' }; }
    var found = soc.findPerson(words[0]);
    if (!found.actorId || found.actorId === actorId) { return { ok: false, why: 'nobody like that is here' }; }
    var them = found.actorId;
    if (!beside(actorId, them)) { return { ok: false, why: 'they are too far away, so stand beside them' }; }
    var r = P.teachSpell(char().stateOf(actorId), char().stateOf(them), words.slice(1).join(' '), traditionsOf(them));
    if (!r.ok) { return { ok: false, why: 'they cannot learn it from you: ' + r.why }; }
    var refused = soc.offer('teach', actorId, them, r.spell.name);
    if (refused) { return { ok: false, why: refused.charAt(0).toLowerCase() + refused.slice(1).replace(/\.$/, '') }; }
    var o = soc.standingOffer(soc.profileOf(them));
    o.teacher = actorId;
    say(them, soc.nameInLine(them, actorId, true) + ' offers to teach you ' + r.spell.name + ', ' + word(r.spell.rank) + ' ' +
      word(r.spell.school) + '. It costs you a spell point. Accept or refuse on the prompt.');
    notify(them, 'Somebody offers to teach you ' + r.spell.name);
    soc.push(them);
    return { ok: true, line: 'Offered ' + r.spell.name + ' to ' + nameFor(actorId, them) + '. They have ' +
      Math.round(soc.SOCIAL.offerFor / 1000) + ' seconds.' };
  }

  /*
    The person said yes. Everything is asked again, because anything can have
    moved while the offer stood. Answers { learner, teacher }, a line for each.
  */
  function accept(actorId, teacherId, o) {
    if (o.teacher !== teacherId) {
      return { learner: 'That offer came from another of their characters, and it has gone.', teacher: '' };
    }
    if (!beside(actorId, teacherId)) {
      return { learner: 'You are too far apart to be taught.', teacher: 'They are too far away to be taught.' };
    }
    var C = char();
    var r = P.teachSpell(C.stateOf(teacherId), C.stateOf(actorId), o.about, traditionsOf(actorId));
    if (!r.ok) { return { learner: 'That cannot be taught now: ' + r.why + '.', teacher: 'They cannot learn it now: ' + r.why + '.' }; }
    r.state.note = null;
    C.writeState(actorId, r.state);
    if (!C.writeSucceeded(actorId)) {
      return { learner: 'The spell could not be saved. Nothing was learned or spent.', teacher: 'The spell could not be saved, so nothing was taught.' };
    }
    C.grantSpell(actorId, r.spell.name, true);
    var climbed = C.raiseLines(actorId, r);
    mlog(hex(teacherId), 'taught', r.spell.name, 'to', hex(actorId));
    return { learner: 'You learn ' + r.spell.name + '.' + (climbed ? ' ' + climbed : ''),
             teacher: count(teacherId, [r.spell.school], STUDY.perTaught, 'Teaching ' + r.spell.name) || 'They learn ' + r.spell.name + '.' };
  }

  // ------------------------------------------------------------- healing --
  /* The school of a spell in the College's book or a faction's, by its desc, or ''. */
  var schools = {};
  function schoolOf(desc) {
    var key = String(desc || '');
    if (!own(schools, key)) {
      var book = P.spellByDesc(key);
      schools[key] = book ? book.school : '';
    }
    return schools[key];
  }

  /* mp.onSpellHealed: health a spell gave back to somebody it was missing from. */
  function healed(targetId, casterId, spellId, amount) {
    if (!(amount > 0) || targetId === casterId || !isPerson(targetId) || !isPerson(casterId)) { return false; }
    // The healing jobs keep their own count of who was healed today.
    var jobs = globalThis.__thornswoodMageWork;
    if (jobs) { jobs.healed(casterId, targetId); }
    var school = schoolOf(mp.getDescFromId(spellId));
    var C = char(), s = C.stateOf(casterId);
    if (school !== 'restoration' || !climbs(s, school)) { return false; }
    var at = Date.now(), day = STUDY.healedHours * 3600000, kept = {}, who = hex(targetId);
    Object.keys(s.healedFor || {}).forEach(function (id) { if (at - s.healedFor[id] < day) { kept[id] = s.healedFor[id]; } });
    if (own(kept, who)) { return false; }
    kept[who] = at;
    var next = P.clone(s);
    next.healedFor = kept;
    C.writeState(casterId, next);
    var line = count(casterId, [school], STUDY.perHealed, 'Healing ' + nameFor(casterId, targetId));
    if (line) { say(casterId, line); }
    return !!line;
  }

  // ----------------------------------------------------------- a dungeon --
  /* tier name -> actor id -> the schools they cast in there, until it comes down or rests. */
  var castAt = {};
  function castAnywhere() { return Object.keys(castAt).length > 0; }
  function castIn(tier) { return own(castAt, tier); }
  function forget(tier) { delete castAt[tier]; }

  /* mp.onSpellCast: every cast the engine accepted, by the spell's form id. */
  function cast(casterId, spellId) {
    var school = schoolOf(mp.getDescFromId(spellId));
    if (!school || !isPerson(casterId) || P.schoolsOf(char().stateOf(casterId)).indexOf(school) === -1) { return; }
    // At an outdoor camp the camp is the room they are in (dungeon-camps.ts).
    var camps = g.__thornswoodDungeonCamps, D = g.__thornswoodDungeons, R = g.__thornswoodDungeonRest;
    var cell = camps && camps.roomIn(casterId) || mp.get(casterId, 'worldOrCellDesc');
    var tier = (D && D.runIn && D.runIn(cell)) || (R && R.standingTier && R.standingTier(cell)) || '';
    if (!tier) { return; }
    var here = castAt[tier] = castAt[tier] || {};
    (here[casterId] = here[casterId] || {})[school] = true;
  }

  /* A tier came down with these people inside it. */
  function down(tier, name, inside) {
    var here = castAt[tier];
    forget(tier);
    if (!here) { return; }
    inside.forEach(function (id) {
      if (!own(here, id)) { return; }
      var line = count(id, Object.keys(here[id]), STUDY.perClear, 'Your magic in clearing ' + (name || 'this place'));
      if (line) { say(id, line); }
    });
  }

  g.__thornswoodMagicForOthers = {
    REACH: REACH, beside: beside, count: count, teacherRecord: teacherRecord, teachMark: teachMark, pick: offer, accept: accept,
    healed: healed, cast: cast, castAnywhere: castAnywhere, castIn: castIn, forget: forget, down: down
  };
})();

/*
  Health a spell gave back to somebody other than its caster (the engine's
  SpellHealedEvent): the person healed, the caster, the spell's form id, and
  how much of what was missing came back.
*/
mp.onSpellHealed = guard('onSpellHealed', function (targetId, casterId, spellId, amount) {
  var others = globalThis.__thornswoodMagicForOthers;
  if (others) { others.healed(targetId, casterId, spellId, Number(amount) || 0); }
  // Mender gives the caster a share of it back (#9823).
  var perks = globalThis.__thornswoodPerks;
  if (perks) { perks.healed(targetId, casterId, spellId, Number(amount) || 0); }
});
// ==== end thornswood magic for others ====
