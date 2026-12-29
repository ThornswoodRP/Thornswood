// ==== thornswood college lessons ====
/*
  LESSONS AT THE COLLEGE (#10543). docs/systems/magic.md, "A lesson".

  Patrick, 27 December 2026: a master opens a lesson in a hall of the
  College, and whoever stays 15 minutes has their semester there with one
  spell point more than a desk gives. The master is given work in the school
  they teach for each of them. The desks go on as they were, and a semester
  is one semester wherever it is taken: the same 24 hours (P.study).

  WHO TEACHES. A mage at Master in any school, any school they hold, so a
  school they still climb in is one they can teach and be paid work for. It
  is opened and ended by a button on the College part of Spells and recipes
  in the Esc menu, and only while standing in one of the four halls
  (college.ts, HALLS). One lesson a hall, and one a master.

  WHO LEARNS. Whoever magic is open to, from the moment they are in the hall
  with the lesson. The minutes are one stay: walking out starts them again.
  Somebody whose semester is not open yet is told when they come in, and is
  given it once it opens if they are still there.

  A lesson ends when its master ends it, walks out of the hall or leaves the
  world. It is kept in memory alone, so a restart ends it too, since
  everybody in the room has left with it.

  The minutes, the point and the work are TUNING.lesson and TUNING.study in
  the rules, and staff set them on the XP page.
*/
(function () {
  'use strict';
  var g = globalThis;
  var P = g.__thornswoodProgression;
  var CO = g.__thornswoodCollege;
  if (!P || !CO) { console.log('[lessons] the rules or the college block is missing, nothing registered'); return; }
  var LESSON = P.TUNING.lesson;
  var TICK_MS = 5000;

  function llog() { console.log('[lessons] ' + Array.prototype.slice.call(arguments).join(' ')); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function word(k) { return k.charAt(0).toUpperCase() + k.slice(1); }
  function char() { return g.__thornswoodCharacter; }
  function soc() { return g.__thornswoodSocial; }
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  function office() { return g.__thornswoodCollegeOffice; }
  function redraw(actorId) { var C = char(); C.writeState(actorId, C.stateOf(actorId), true); }

  /* The hall, as CO.HALLS names it -> { teacher, school, since, stays: { actor id: { since, done } } }. */
  var lessons = {};
  /* actor id -> the hall they were in at the last tick, for the Teach button, which only stands in one. */
  var hallWas = {};

  function hallTaughtBy(actorId) {
    return Object.keys(lessons).filter(function (hall) { return lessons[hall].teacher === actorId; })[0] || '';
  }
  /** The schools this character could open a lesson in: every school of a mage at Master in one. */
  function teaches(s) {
    var mine = s && s.prof === 'mage' ? P.schoolsOf(s) : [];
    return mine.some(function (k) { return P.rankOf(s, k) === 'master'; }) ? mine : [];
  }
  /* Everybody a lesson is drawn for: the people in its hall, and the College's members wherever they are. */
  function watchers(hall) {
    var college = office();
    return online().filter(function (id) { return CO.hallOf(id) === hall || !!(college && college.isMember(id)); });
  }
  function minutesLeft(ms) { var m = Math.max(1, Math.ceil(ms / 60000)); return m + (m === 1 ? ' minute' : ' minutes'); }

  function end(hall, why) {
    var lesson = lessons[hall];
    var told = watchers(hall);
    delete lessons[hall];
    llog(hex(lesson.teacher) + "'s", 'lesson in', hall, 'ended:', why);
    told.forEach(function (id) {
      if (lesson.stays[id] && !lesson.stays[id].done) { say(id, 'The lesson in ' + hall + ' is over.'); }
      redraw(id);
    });
    if (told.indexOf(lesson.teacher) === -1 && online().indexOf(lesson.teacher) !== -1) { redraw(lesson.teacher); }
  }

  /* '/pick lesson open <school>' and '/pick lesson end'. Answers { ok, line } or { ok, why }. */
  function pick(actorId, words) {
    var what = String(words[0] || '').toLowerCase(), school = String(words[1] || '').toLowerCase();
    var mine = hallTaughtBy(actorId);
    if (what === 'end') {
      if (!mine) { return { ok: false, why: 'you have no lesson open' }; }
      end(mine, 'the master ended it');
      return { ok: true, line: 'Your lesson in ' + mine + ' is over.' };
    }
    if (what !== 'open') { return { ok: false, why: 'a lesson is opened or ended' }; }
    var can = teaches(char().stateOf(actorId)), hall = CO.hallOf(actorId);
    if (!can.length) { return { ok: false, why: 'only a mage at Master in a school opens a lesson' }; }
    if (can.indexOf(school) === -1) { return { ok: false, why: 'you teach the schools you hold' }; }
    if (!hall) { return { ok: false, why: 'a lesson is opened in one of the College\'s halls' }; }
    if (mine) { return { ok: false, why: 'you have a lesson open in ' + mine + ' already' }; }
    if (lessons[hall]) { return { ok: false, why: 'there is a lesson in ' + hall + ' already' }; }
    lessons[hall] = { teacher: actorId, school: school, since: Date.now(), stays: {} };
    llog(hex(actorId), 'opened a lesson in', school, 'in', hall);
    watchers(hall).forEach(function (id) {
      if (id === actorId) { return; }
      if (CO.hallOf(id) !== hall) {
        say(id, soc().nameInLine(id, actorId, true) + ' opened a lesson in ' + word(school) + ' in ' + hall + ' of the College.');
      }
      redraw(id);
    });
    tick();
    return { ok: true, line: 'Your lesson in ' + word(school) + ' is open. Whoever stays ' + minutesLeft(LESSON.minutes * 60000) +
      ' has their semester here. It ends when you end it or leave ' + hall + '.' };
  }

  function comesIn(hall, lesson, actorId, now) {
    lesson.stays[actorId] = { since: now, done: false };
    var s = char().stateOf(actorId);
    if (!P.schoolsOf(s).length) { return; }
    var opens = P.semesterOpens(s), gain = P.semesterGain(s) + LESSON.extra, stay = LESSON.minutes * 60000;
    say(actorId, soc().nameInLine(actorId, lesson.teacher, true) + ' teaches ' + word(lesson.school) + ' here. ' +
      (opens - now > stay ? 'Your next semester opens in ' + P.hoursAndMinutes(opens - now) + ', so this lesson gives you nothing before then.'
        : 'Stay ' + minutesLeft(stay) + ' for your semester: ' + gain + (gain === 1 ? ' spell point.' : ' spell points.')));
    redraw(actorId);
  }

  /* The 15 minutes are up: their semester, when it is open, and the master's work for it. */
  function gives(hall, lesson, actorId, now) {
    var C = char(), s = C.stateOf(actorId);
    if (!P.schoolsOf(s).length || P.semesterOpens(s) > now) { return; }
    var r = P.study(s, now, null, LESSON.extra);
    if (!r.ok) { return; }
    lesson.stays[actorId].done = true;
    CO.taken(r.state, 'a lesson in ' + hall, r.gained);
    C.writeState(actorId, r.state);
    llog(hex(actorId), 'had a semester from the lesson of', hex(lesson.teacher), 'in', hall, '+' + r.gained);
    say(actorId, 'A semester from the lesson in ' + hall + ': ' + r.gained + (r.gained === 1 ? ' spell point' : ' spell points') +
      '. The next semester opens in ' + P.TABLE.limits.semesterHours + ' hours.');
    var others = g.__thornswoodMagicForOthers;
    var line = others ? others.count(lesson.teacher, [lesson.school], P.TUNING.study.perLesson,
      'Teaching ' + soc().nameInLine(lesson.teacher, actorId)) : '';
    if (line) { say(lesson.teacher, line); }
  }

  function tick() {
    var now = Date.now(), here = {}, all = online();
    all.forEach(function (id) {
      var hall = CO.hallOf(id);
      if (hall) { (here[hall] = here[hall] || []).push(id); }
      if ((hallWas[id] || '') !== hall) {
        hallWas[id] = hall;
        if (teaches(char().stateOf(id)).length) { redraw(id); }
      }
    });
    Object.keys(hallWas).forEach(function (id) { if (all.indexOf(Number(id)) === -1) { delete hallWas[id]; } });
    Object.keys(lessons).forEach(function (hall) {
      var lesson = lessons[hall], inside = here[hall] || [];
      if (inside.indexOf(lesson.teacher) === -1) { end(hall, 'the master left'); return; }
      Object.keys(lesson.stays).forEach(function (id) {
        if (inside.indexOf(Number(id)) !== -1) { return; }
        delete lesson.stays[id];
        if (all.indexOf(Number(id)) !== -1) { redraw(Number(id)); }
      });
      inside.forEach(function (id) {
        if (id === lesson.teacher) { return; }
        var stay = lesson.stays[id];
        if (!stay) { comesIn(hall, lesson, id, now); }
        else if (!stay.done && now - stay.since >= LESSON.minutes * 60000) { gives(hall, lesson, id, now); }
      });
    });
  }

  /* One lesson as somebody sees it: { hall, school, teacher, mine, people, ready }. ready is when their minutes are up. */
  function row(actorId, hall) {
    var lesson = lessons[hall], stay = lesson.stays[actorId], mine = lesson.teacher === actorId;
    return { hall: hall, school: lesson.school, teacher: mine ? '' : soc().nameSeenBy(actorId, lesson.teacher), mine: mine,
      people: Object.keys(lesson.stays).length, ready: stay && !stay.done ? stay.since + LESSON.minutes * 60000 : 0 };
  }
  function rows(actorId) { return Object.keys(lessons).sort().map(function (hall) { return row(actorId, hall); }); }
  /*
    What the College part of Spells and recipes draws: the lessons they may
    see, and teach, the schools they could open one in where they stand.
  */
  function viewFor(actorId, s) {
    var college = office(), hall = CO.hallOf(actorId), member = !!(college && college.isMember(actorId));
    var free = hall && !lessons[hall] && !hallTaughtBy(actorId);
    return { minutes: LESSON.minutes, extra: LESSON.extra, teach: free ? teaches(s) : [],
      rows: rows(actorId).filter(function (r) { return member || r.hall === hall; }) };
  }

  if (g.__thornswoodLessonsTimer) { clearInterval(g.__thornswoodLessonsTimer); }
  g.__thornswoodLessonsTimer = setInterval(guard('collegeLessons', tick), TICK_MS);
  g.__thornswoodLessons = { pick: pick, tick: tick, rows: rows, viewFor: viewFor, teaches: teaches };
  llog('ready');
})();
// ==== end thornswood college lessons ====
