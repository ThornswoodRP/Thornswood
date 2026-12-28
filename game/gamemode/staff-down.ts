// ==== thornswood staff down ====
/*
  WHO IS DOWN, FOR STAFF, ON THE OFFICE PAGE OF K (#6409). Going down is the
  injury block's (#4607, #7705): health that would reach nothing leaves a
  person down for the downed minutes, and then the wake at the temple.
  death.md: "If another person did it, that minute is when the question is
  asked." Staff could not see who was down, and nothing waited for them. So:

    The list     everybody down in the world now: their name, where they
                 are, the time left on their clock (or that it is held, and
                 by whom), and whether the world or a person put them down,
                 by name.
    Stand up     up at a quarter of their health, the same way up a hand up
                 or a potion gives (the injury block's standUp).
    Wake now     the death goes through now, the same wake the clock and
                 Give up give (wake): the temple, with the breaks and
                 diseases they had. The page asks twice.
    Hold the     the clock stops where it is while the question is asked
    clock        (holdDown), and Let the clock run starts it again from
                 there (runDown). Their own panel says the clock is held.
    The downed   the minutes the next person to go down gets, a setting the
    minutes      server keeps (setDownMinutes, down-minutes.json), changed
                 here with no release. A clock already running keeps its own.

  Who settles it is whoever on staff presses, nobody named in code (decided
  17 Oct). When a person puts somebody down, the staff in the world are told
  at once with where to look (putDown, from goDown). The list is drawn again
  for staff in the world whenever a down starts, ends or is held (changed,
  from the injury block's one writer of the record).

  WHO MAY. /downstaff is in the staff block's WORDS_STAFF, so somebody who
  is not staff is told "That one is not yours to run.", and staff need the
  proven chat and the join pass. Nobody settles their own down: another
  staff member does, so the staff log names two people. Every press is in
  the staff log.

  /downstaff is a line the page sends, never one anybody is told to type:
    up <profile>        stand them up
    wake <profile>      let the wake happen now
    hold <profile>      hold their clock
    run <profile>       let their clock run again
    minutes <n>         the downed minutes for the next person to go down
*/
(function () {
  'use strict';
  var g = globalThis;

  function dlog() {
    log.apply(null, ['staff down:'].concat(Array.prototype.slice.call(arguments)));
  }
  function tell(pid, text) {
    var t = g.__thornswoodToProfile;
    if (t && pid) { t(pid, text); }
  }
  function online() {
    try { return mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
  }
  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  function nameOfActor(actorId) {
    try {
      var ap = mp.get(actorId, 'appearance');
      if (ap && ap.name) { return String(ap.name); }
    } catch (e) { /* somebody who left as they were read: named 'somebody' on the card and in the line */ }
    return 'somebody';
  }
  function actorOf(pid) {
    var all = online();
    for (var i = 0; i < all.length; i++) { if (profileOf(all[i]) === pid) { return all[i]; } }
    return 0;
  }
  function isStaff(pid) {
    if(g.__thornswoodStaffPermissions)return g.__thornswoodStaffPermissions.allows(pid,'progression','staff');
    var f = g.__thornswoodIsStaff;
    try { return typeof f === 'function' && !!f(pid); } catch (e) { return false; }
  }
  function whereOf(actorId) {
    var f = g.__thornswoodPlaceName;
    try { return (typeof f === 'function' && String(f(mp.get(actorId, 'worldOrCellDesc'), mp.get(actorId, 'pos')) || '')) || 'somewhere unknown'; }
    catch (e) { return 'somewhere unknown'; }
  }
  function hurt() {
    var H = g.__thornswoodHurt;
    return (H && H.read && H.standUp && H.wake && H.holdDown && H.runDown && H.setDownMinutes) ? H : null;
  }
  function clock(ms) {
    var secs = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(secs / 60), r = secs % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function byWords(down) {
    if (!down.by) { return 'the world'; }
    var them = actorOf(down.by);
    return them ? nameOfActor(them) : (down.byName || ('profile ' + down.by));
  }

  /* Everybody down in the world now, for the card. */
  function downNow(H) {
    var out = [];
    var all = online();
    var now = Date.now();
    for (var i = 0; i < all.length; i++) {
      var a = all[i];
      var rec = null;
      try { rec = H.read(a); } catch (e) { rec = null; }
      // A brawl is no question for staff: who is knocked out gets up alone.
      if (!rec || !rec.down || rec.down.ko) { continue; }
      var pid = profileOf(a);
      if (!pid) { continue; }
      out.push({ pid: pid, name: nameOfActor(a), where: whereOf(a),
                 left: rec.down.held ? rec.down.left : Math.max(0, rec.down.until - now),
                 until: rec.down.held ? 0 : rec.down.until, held: !!rec.down.held, heldBy: rec.down.held ? rec.down.heldBy : '',
                 person: !!rec.down.by, by: byWords(rec.down) });
    }
    out.sort(function (a, b) { return a.left - b.left || (a.name < b.name ? -1 : (a.name > b.name ? 1 : 0)); });
    return out;
  }

  /* The card on the Office tab, for staff: officeView asks this only for staff. */
  function staffView(pid) {
    var H = hurt();
    if (!H) { return null; }
    var policy=g.__thornswoodStaffPermissions;
    var canProgression=!policy||policy.allows(pid,'progression','staff'),canRules=!policy||policy.allows(pid,'rules','staff');
    if(!canProgression&&!canRules)return null;
    var people = (canProgression?downNow(H):[]).map(function (p) { p.self = p.pid === pid; return p; });
    return { canProgression:canProgression,canRules:canRules,minutes: H.DOWN.minutes, least: H.DOWN_LEAST, most: H.DOWN_MOST, seconds:Math.round(H.DOWN.minutes*60), leastSeconds:1, mostSeconds:H.DOWN_MOST*60, people: people };
  }

  /* The K panel of every staff member in the world again, so the list says what is true now. */
  function redrawStaff() {
    var C = g.__thornswoodCharacter;
    if (!C || !C.writeState || !C.stateOf) { return; }
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var pid = profileOf(all[i]);
      if (!pid || !isStaff(pid)) { continue; }
      try { C.writeState(all[i], C.stateOf(all[i]), true); } catch (e) { dlog('the Office tab of', pid, 'could not be drawn again:', e); }
    }
  }

  /* From the injury block's writer: a down started, ended or was held. */
  function changed() { redrawStaff(); }

  /* From goDown: a person put somebody down, so the question is asked now (death.md). */
  function putDown(actorId, killerId) {
    var H = hurt();
    var name = nameOfActor(actorId);
    var by = nameOfActor(killerId);
    var mins = H ? H.minutesWord(H.DOWN.minutes) : 'a minute';
    var line = name + ' is down at ' + whereOf(actorId) + ', put down by ' + by + '. This is when the question is asked: ' +
               'Who is down, under Staff in the Esc menu, holds the clock, stands them up or lets the wake happen. ' +
               'Silence is the temple in ' + mins + '.';
    var downed = profileOf(actorId), killer = profileOf(killerId);
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var pid = profileOf(all[i]);
      if (!pid || pid === downed || pid === killer || !isStaff(pid)) { continue; }
      tell(pid, line);
    }
    dlog(name, '(profile ' + downed + ') was put down by', by, '(profile ' + killer + ')');
  }

  /*
    From the staff block's command, once it has said this is staff with the
    proven chat and the join pass. words is the line after /downstaff, me is
    the staff member's name.
  */
  function command(words, pid, actorId, me) {
    var st = g.__thornswoodStaff;
    var H = hurt();
    var verb = String(words[0] || '').toLowerCase();
    if (!H || !st || !st.record) {
      tell(pid, 'The staff down tools are not running on this server. Say so in the dev channel.');
      return true;
    }

    if (verb === 'minutes' || verb === 'seconds') {
      var n = /^\d+$/.test(String(words[1] || '')) ? Number(words[1]) : NaN;
      var set = verb === 'seconds' && H.setDownSeconds ? H.setDownSeconds(n,me) : H.setDownMinutes(n, me);
      if (!set.ok) { tell(pid, set.why + ' Nothing changed.'); return true; }
      tell(pid, 'The downed clock is ' + H.minutesWord(H.DOWN.minutes) + ' for the next person to go down. Anybody down ' +
                'now keeps the clock they have. It is in the staff log.');
      st.record('downminutes', pid, me, 0, '', 'from ' + H.minutesWord(set.was) + ' to ' +
                H.minutesWord(H.DOWN.minutes), 0, { from: set.was, to: H.DOWN.minutes });
      redrawStaff();
      return true;
    }

    var whoPid = /^\d+$/.test(String(words[1] || '')) ? Number(words[1]) : 0;
    var them = whoPid ? actorOf(whoPid) : 0;
    if (!them) { tell(pid, 'That person is not in the world now, so nothing changed.'); redrawStaff(); return true; }
    var name = nameOfActor(them);
    if (verb !== 'up' && verb !== 'wake' && verb !== 'hold' && verb !== 'run') {
      tell(pid, 'Who is down, under Staff in the Esc menu, stands somebody up, lets the wake happen, and holds or runs their ' +
                'clock. Nothing changed.');
      return true;
    }
    if (whoPid === pid) {
      tell(pid, 'Not on yourself: another staff member settles your down, so the staff log names two people. Nothing changed.');
      return true;
    }
    var rec = H.read(them);
    if (!rec.down) { tell(pid, name + ' is not down, so nothing changed.'); redrawStaff(); return true; }
    var where = whereOf(them);

    if (verb === 'up') {
      var reason = words.slice(2).join(' ').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
      var said = H.standUp(them, reason ? 'staff stood them up: ' + reason : 'staff stood them up');
      if (!said) { tell(pid, name + ' could not be stood up: the wound record could not be written. Nothing changed.'); return true; }
      tell(whoPid, 'Staff stood you up.' + (reason ? ' Reason: ' + reason + '.' : '') + ' ' + said);
      tell(pid, name + ' is back on their feet, still hurt. It is in the staff log.');
      st.record('downup', pid, me, whoPid, name, 'at ' + where + (reason ? '; reason: ' + reason : ''), 0);
      return true;
    }
    if (verb === 'wake') {
      if (!H.wake(them, 'staff let the wake happen')) {
        tell(pid, 'The wake for ' + name + ' did not go through. The server log says why. ' +
          (H.read(them).down ? 'They are still down.' : 'The server kept them alive, so they are back on their feet.'));
        return true;
      }
      tell(whoPid, 'Staff let the wake happen: you wake at the temple.');
      tell(pid, name + ' wakes at the temple. It is in the staff log.');
      st.record('downwake', pid, me, whoPid, name, 'at the temple, from ' + where, 0);
      return true;
    }
    if (verb === 'hold') {
      var held = H.holdDown(them, me);
      if (!held.ok) { tell(pid, name + ': ' + held.why); redrawStaff(); return true; }
      tell(whoPid, 'Staff are holding your clock at ' + clock(held.left) + ' while they ask what happens. Stay where you are.');
      tell(pid, name + '\'s clock is held at ' + clock(held.left) + '. Stand them up, let the wake happen, or let the clock run ' +
                'once the question is answered. It is in the staff log.');
      st.record('downhold', pid, me, whoPid, name, 'with ' + clock(held.left) + ' left, at ' + where, 0);
      return true;
    }
    var ran = H.runDown(them);
    if (!ran.ok) { tell(pid, name + ': ' + ran.why); redrawStaff(); return true; }
    tell(whoPid, 'Staff let your clock run again: ' + clock(ran.left) + ' until you wake at the temple.');
    tell(pid, name + '\'s clock runs again from ' + clock(ran.left) + '. It is in the staff log.');
    st.record('downrun', pid, me, whoPid, name, 'from ' + clock(ran.left) + ', at ' + where, 0);
    return true;
  }

  g.__thornswoodStaffDown = { staffView: staffView, command: command, changed: changed, putDown: putDown };
  dlog('ready');
})();
// ==== end thornswood staff down ====
