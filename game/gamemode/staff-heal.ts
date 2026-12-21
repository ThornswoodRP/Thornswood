// Restore vitals for a self-only playtest or an admin's named target (#6733).
// The heal is the whole body (#7705): it stands somebody down back up and
// clears their wounds, their diseases and a hangover through the injury
// block's staffHeal, once the bars are confirmed full. Before that it filled the
// bars alone, and somebody down stayed down until the clock let their death
// through at full health. An agreed loss (a hand, an eye, a scar) stays.
(function () {
  'use strict';
  var g = globalThis;
  var USAGE = 'Usage: /heal, or /heal for <person> for an admin.';

  function command(cmd, word, parts, pid, actorId) {
    if (word !== '/heal') { return false; }
    var staff = g.__thornswoodStaff;
    var refused = staff.authorizeTool(cmd, pid, actorId, 'playtester');
    if (refused) { staff.tell(pid, refused); return true; }
    var target = { actorId: actorId, pid: pid, name: staff.nameOf(actorId) };
    var args = parts.slice(1);
    if (args.length) {
      if (args.length < 2 || args[0].toLowerCase() !== 'for') { staff.tell(pid, USAGE); return true; }
      target = staff.takePerson(args.slice(1));
      if (!target.actorId || target.rest.length) { staff.tell(pid, target.why || USAGE); return true; }
      if (target.pid !== pid) {
        refused = staff.authorizeTool(cmd, pid, actorId, 'admin');
        if (refused) { staff.tell(pid, refused); return true; }
      }
    }
    healPerson(target, pid, staff.nameOf(actorId), undefined, pid);
    return true;
  }

  /*
    The heal itself, for /heal and for the site's live page (#9079, Patrick,
    16 Dec 2026: "I need to be able to give, heal, and telport players"),
    which the staff block hands an admin's ask with by 0 and extra marking
    it from the site. caller hears the answer (the staff block's sayTo: a
    profile, or a function keeping it for the page). Answers whether the
    bars and the body were both seen healed.
  */
  function healPerson(target, by, byName, extra, caller) {
    var staff = g.__thornswoodStaff;
    var say = function (text) {
      if (typeof caller === 'function') { caller(String(text)); } else { staff.tell(caller, text); }
    };
    var dead, current;
    try { dead = mp.get(target.actorId, 'isDead'); current = mp.get(target.actorId, 'percentages'); }
    catch (e) { say('The server could not read those vitals. Nothing was requested.'); return false; }
    if (dead === true) { say('That character is dead. Healing cannot undo death; use the normal wake or the appropriate admin process.'); return false; }
    if (dead !== false || !current || ['health', 'magicka', 'stamina'].some(function (key) {
      return typeof current[key] !== 'number' || !Number.isFinite(current[key]);
    })) {
      say('The server could not read those vitals. Nothing was requested.'); return false;
    }
    var full = current.health === 1 && current.magicka === 1 && current.stamina === 1;
    if (!full) {
      try {
        mp.set(target.actorId, 'percentages', { health: 1, magicka: 1, stamina: 1 });
        var confirmed = mp.get(target.actorId, 'percentages');
        if (mp.get(target.actorId, 'isDead') !== false || !confirmed ||
            confirmed.health !== 1 || confirmed.magicka !== 1 || confirmed.stamina !== 1) {
          throw new Error('The native vitals write was not applied.');
        }
      } catch (e) {
        log('heal: could not confirm vitals for ' + target.actorId.toString(16) + ': ' + e);
        say('Healing could not be confirmed. The server recorded why; try again only after the problem is checked.');
        return false;
      }
    }
    var hurt = g.__thornswoodHurt;
    var body = { ok: true, did: [] };
    if (hurt && hurt.staffHeal) {
      try { body = hurt.staffHeal(target.actorId); }
      catch (eBody) { body = { ok: false, why: String(eBody) }; }
    }
    if (!body.ok) {
      log('heal: could not clear the wounds of ' + target.actorId.toString(16) + ': ' + body.why);
      staff.record('heal', by, byName, target.pid, target.name, 'vitals confirmed, wound care failed', 0, extra);
      say('Those vitals are full. Healing could not clear the wounds, and the server recorded why.');
      return false;
    }
    var cleared = body.did.length ? ' and cleared ' + body.did.join(', ') : '';
    if (full) {
      if (!cleared) { say(target.name + ' already has full health, magicka and stamina, and nothing to heal.'); return true; }
      staff.record('heal', by, byName, target.pid, target.name, 'cleared ' + body.did.join(', '), 0, extra);
      say('Healed ' + target.name + ': cleared ' + body.did.join(', ') + '.');
      if (target.pid !== by) { staff.tell(target.pid, 'An admin healed you.'); }
      return true;
    }
    staff.record('heal', by, byName, target.pid, target.name, 'restored health, magicka and stamina' + cleared, 0, extra);
    say('Restored health, magicka and stamina for ' + target.name + cleared + '.');
    if (target.pid !== by) { staff.tell(target.pid, 'An admin healed you.'); }
    return true;
  }
  g.__thornswoodHeal = { command: command, healPerson: healPerson };
  g.__thornswoodCommandTools.register('heal', {
    command: command,
    help: [
      { word: '/heal', role: 'playtester', syntax: '/heal', text: 'Restore your health, magicka and stamina, stand you up if you are down, and clear your wounds and diseases, for testing.' },
      { word: '/heal', role: 'admin', syntax: '/heal for <person>', text: 'Heal another character: their vitals, the down, their wounds and diseases, without undoing death or an agreed loss.' }
    ]
  });
})();
