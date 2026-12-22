// ==== thornswood staff progression ====
// #6736: a test tool for one legal step on the character's current ladder.
// Progression owns the rewards and character owns the saved record and view.
(function () {
  'use strict';
  var g = globalThis;
  var USAGE = 'Use /rankup class [for <person>] or /rankup profession [school] [for <person>].';

  function resetChoices(cmd,parts,pid,actorId) {
    var staff = g.__thornswoodStaff, P = g.__thornswoodProgression, C = g.__thornswoodCharacter;
    if (!staff || !P || !C) return true;
    var denied = staff.authorizeTool(cmd,pid,actorId,'admin');
    if (denied) { staff.tell(pid,denied); return true; }
    var kind=String(parts[1]||'').toLowerCase();
    var target=staff.takePerson(parts.slice(2));
    if (['class','profession','tree'].indexOf(kind)<0 || !target.actorId || target.rest.length) {
      staff.tell(pid,'Choose class, profession or tree and one character.'); return true;
    }
    var s=P.clone(C.stateOf(target.actorId));
    if (kind==='tree') {
      var returned=0;
      Object.keys(s.tree || {}).forEach(function(key) {
        var keep=Number((s.placed||{})[key])||0;
        returned+=Math.max(0,Number(s.tree[key]||0)-keep);
        if (keep) s.tree[key]=keep; else delete s.tree[key];
      });
      Object.keys(s.unlocks||{}).forEach(function(id){returned+=Math.max(0,Number(s.unlocks[id])||0);});
      var creationRefund=0;
      Object.keys(s.creationSpent||{}).forEach(function(id){if(!/^change:/.test(id)) creationRefund+=Math.max(0,Number(s.creationSpent[id])||0);});
      s.creationLeft=Math.min(P.pointOrigins(s).creation,Number(s.points||0)+returned,(Number(s.creationLeft)||0)+creationRefund);
      s.creationSpent={};
      s.unlocks={};
      s.points=(Number(s.points)||0)+returned;
    } else {
      s.choiceChanges=Object.assign({},s.choiceChanges || {});
      s.choiceChanges[kind]=0;
    }
    try { C.writeState(target.actorId,s,true); }
    catch(e) { staff.tell(pid,'The reset could not be saved.'); return true; }
    if (!C.writeSucceeded(target.actorId)) { staff.tell(pid,'The reset could not be saved.'); return true; }
    staff.record('resetprogression',pid,staff.nameOf(actorId),target.pid,target.name,kind,0);
    staff.tell(pid,'Reset ' + kind + ' for ' + target.name + '.');
    return true;
  }

  function command(cmd, word, parts, pid, actorId) {
    if (word === '/resetprogression') return resetChoices(cmd,parts,pid,actorId);
    var settingClass = word === '/setclass';
    var settingProfession = word === '/setprofession';
    if (word !== '/rankup' && !settingClass && !settingProfession) { return false; }
    var usage = settingClass ? 'Use /setclass <class> [for <person>].' : settingProfession ?
      'Use /setprofession <profession> <half or school,school> [spells <names>] [staffspells <names>] [for <person>].' : USAGE;
    var staff = g.__thornswoodStaff;
    if (!staff) { return true; }
    function refuse(why) { staff.tell(pid, why); return true; }
    var P = g.__thornswoodProgression, C = g.__thornswoodCharacter;
    if (!P || !C) { return refuse('The progression tools are not running.'); }
    var args = parts.slice(1);
    var kind = settingClass ? 'class' : settingProfession ? 'profession' : String(args.shift() || '').toLowerCase();
    if (kind !== 'class' && kind !== 'profession') { return refuse(usage); }
    var at = args.map(function (s) { return String(s).toLowerCase(); }).indexOf('for');
    var targetWords = at < 0 ? [] : args.slice(at + 1);
    var choice = at < 0 ? args : args.slice(0, at);
    if ((at >= 0 && !targetWords.length) ||
        (!settingProfession && choice.length > (settingClass || kind === 'profession' ? 1 : 0)) ||
        (settingClass && choice.length !== 1) || (settingProfession && choice.length < 2)) {
      return refuse(usage);
    }
    var target = { actorId: actorId, pid: pid, name: staff.nameOf(actorId) };
    if (targetWords.length && !(targetWords.length === 1 && targetWords[0].toLowerCase() === 'me')) {
      target = staff.takePerson(targetWords);
      if (!target.actorId || !target.pid || target.rest.length) {
        return refuse(target.why || 'Name exactly one character after for.');
      }
    }
    var denied = staff.authorizeTool(cmd, pid, actorId, target.actorId === actorId ? 'playtester' : 'admin');
    if (denied) { return refuse(denied); }
    if (staff.actorFor(target.pid) !== target.actorId) { return refuse('That character is not in the world.'); }
    var s = C.stateOf(target.actorId), key;
    if (settingProfession) {
      var prof = String(choice[0]).toLowerCase();
      var half = prof === 'mage' ? String(choice[1]).toLowerCase().split(',') : C.mapHalf(choice[1]);
      var replacement = P.setProfessionForTesting(s, prof, half);
      if (!replacement.ok) { return refuse(replacement.why); }
      var selections = replacement.state.spellSelections || {};
      var seen = {};
      for (var n = 2; n < choice.length;) {
        var label = String(choice[n++]).toLowerCase();
        if ((label !== 'spells' && label !== 'staffspells') || seen[label]) { return refuse(usage); }
        seen[label] = true;
        var start = n;
        while (n < choice.length && ['spells', 'staffspells'].indexOf(String(choice[n]).toLowerCase()) < 0) { n++; }
        var text = choice.slice(start, n).join(' ');
        if (!text) { return refuse(usage); }
        var names = text.toLowerCase() === 'none' ? [] : text.split(',').map(function (x) { return x.trim(); });
        var picked = [];
        for (var j = 0; j < names.length; j++) {
          var spell = label === 'spells' ? P.spellAt(names[j]) : g.__thornswoodStaffSpells.find(names[j]);
          if (!spell) { return refuse('No known spell is named ' + names[j] + '.'); }
          picked.push(label === 'spells' ? spell.name : spell.desc);
        }
        selections[label === 'spells' ? 'spells' : 'staffSpells'] = picked;
      }
      replacement.state.spellSelections = selections;
      var prepared = g.__thornswoodCharacterKnowledge.prepare(replacement.state);
      if (!prepared.ok) {
        return refuse(prepared.why + (prepared.choices ? ': ' + prepared.choices.join(', ') + '.' : '.'));
      }
      try { C.writeState(target.actorId, prepared.state, true); }
      catch (e) { return refuse('The profession change could not be saved.'); }
      if (!C.writeSucceeded(target.actorId)) { return refuse('The profession change could not be saved.'); }
      var name = P.TABLE.professions[prof].name;
      staff.tell(target.pid, 'Your profession is now ' + name + ' at Novice. Your learned knowledge is kept; only eligible spells are active.');
      if (target.pid !== pid) { staff.tell(pid, 'Changed ' + target.name + '\'s profession to ' + name + '.'); }
      staff.record('setprofession', pid, staff.nameOf(actorId), target.pid, target.name, name, 0,
        { from: s.prof || null, to: prof, half: prepared.state.half, schools: prepared.state.schools });
      return true;
    }
    if (settingClass) {
      var cls = String(choice[0]).toLowerCase();
      var changed = P.setClassForTesting(s, cls);
      if (!changed.ok) { return refuse(changed.why); }
      try { C.writeState(target.actorId, changed.state, true); }
      catch (e) { return refuse('The class change could not be saved.'); }
      if (C.stateOf(target.actorId).cls !== cls) { return refuse('The class change could not be saved.'); }
      staff.tell(target.pid, 'Your class is now ' + C.nameOf(cls) + ' at Novice.');
      if (target.pid !== pid) { staff.tell(pid, 'Changed ' + target.name + '\'s class to ' + C.nameOf(cls) + '.'); }
      staff.record('setclass', pid, staff.nameOf(actorId), target.pid, target.name, cls, 0,
        { from: s.cls || null, to: cls });
      return true;
    }
    if (kind === 'class') {
      key = s.cls;
      if (!P.has(P.TABLE.classes, key)) { return refuse('Choose a class before advancing its rank.'); }
    } else {
      if (!P.has(P.TABLE.professions, s.prof)) { return refuse('Choose a profession before advancing its rank.'); }
      if (s.prof === 'mage') {
        key = String(choice[0] || '').toLowerCase();
        if (P.TABLE.schools.indexOf(key) < 0 || s.schools.indexOf(key) < 0) {
          return refuse('Name one of that mage\'s chosen schools after profession.');
        }
      } else {
        if (choice.length) { return refuse('This profession advances its chosen half, without a school name.'); }
        key = s.half;
        if (P.halvesOf(s.prof).indexOf(key) < 0) { return refuse('Choose a half of the profession before advancing its rank.'); }
      }
    }
    var from = P.rankOf(s, key);
    var rung = P.TABLE.ranks.indexOf(from);
    if (rung < 0) { return refuse('That progression rank cannot be read. Nothing was advanced.'); }
    if (from === 'master') { return refuse('That rank is already Master.'); }
    var need = P.workNeeded(s, key);
    var done = P.workDone(s, key);
    if (!Number.isFinite(need) || need <= 0 || !Number.isFinite(done) || done < 0) {
      return refuse('That work count cannot be read. Nothing was advanced.');
    }
    // One threshold, once. Normal school rewards are calculated by the same
    // function as earned work; no rank or reward is written by this module.
    var r = P.creditWork(s, key, null, Math.max(1, need - done));
    if (!r.ok || !r.raised || r.raised.key !== key || r.raised.to !== P.TABLE.ranks[rung + 1]) {
      return refuse((r && r.why) || 'That rank cannot advance.');
    }
    try { C.writeState(target.actorId, r.state, true); }
    catch (e) { return refuse('The new rank could not be saved.'); }
    // writeState logs a refused engine write; do not report or audit success
    // unless the single saved character property contains the new rank.
    if (P.rankOf(C.stateOf(target.actorId), key) !== r.raised.to) {
      return refuse('The new rank could not be saved.');
    }
    staff.tell(target.pid, C.raiseLines(target.actorId, r));
    if (target.pid !== pid) {
      staff.tell(pid, 'Advanced ' + target.name + '\'s ' + C.nameOf(key) + ' to ' + r.raised.to + '.');
    }
    staff.record('rankup', pid, staff.nameOf(actorId), target.pid, target.name,
      kind + ' ' + key, 0, { key: key, from: r.raised.from, to: r.raised.to });
    return true;
  }

  // ------------------------------------------------------ the page's side --
  /*
    PROGRESSION ON THE ESC MENU (Staff, People, Progression): one character's
    class, profession, ranks, perks, skill tree and magic, and the changes to
    them. staff-people.ts asks for both, once it has checked who is asking.
    A new class or profession, and giving back a change or the tree, are the
    commands above. Each change answers { ok, said, note }.
  */
  function lanesOf(P, s) {
    var halves = s.prof ? P.halvesOf(s.prof) : [];
    return Object.keys(s.ranks || {}).map(function (key) {
      var kind = key === s.cls ? 'class' : (s.taught || []).indexOf(key) >= 0 ? 'secondary' :
        key === s.half || (s.schools || []).indexOf(key) >= 0 ? 'profession' : halves.indexOf(key) >= 0 ? 'sister' : 'secondary';
      return { key: key, name: g.__thornswoodCharacter.nameOf(key), kind: kind, rank: P.rankOf(s, key), work: P.workDone(s, key), need: P.workNeeded(s, key) };
    }).sort(function (a, b) { var order = ['class', 'profession', 'sister', 'secondary']; return order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name); });
  }
  function view(actorId) {
    var P = g.__thornswoodProgression, C = g.__thornswoodCharacter, T = P.TABLE, s = C.stateOf(actorId), held = P.perks(s), perks = [], tree = [];
    var prof = P.has(T.professions, s.prof) ? T.professions[s.prof] : null, named = (g.__thornswoodPerks && g.__thornswoodPerks.PERKS) || {};
    if (prof && prof.perk) { perks.push({ name: prof.perk.name, has: held.indexOf(prof.perk.key) >= 0, skill: '' }); }
    Object.keys(T.tree).forEach(function (attr) {
      Object.keys(T.tree[attr].skills).forEach(function (key) {
        var k = T.tree[attr].skills[key];
        tree.push({ key: key, name: k.name, group: T.tree[attr].name, points: Number((s.tree || {})[key]) || 0, placed: P.placedIn(s, key) });
        perks.push({ name: (named[k.perk] && named[k.perk].name) || k.perk, has: held.indexOf(k.perk) >= 0, skill: key, from: k.name });
      });
    });
    function halves(key) { return P.halvesOf(key).map(function (h) { return { key: h, name: C.nameOf(h) }; }); }
    var mine = s.prof ? P.halvesOf(s.prof) : [], taught = (s.taught || []).concat(s.untaught || []);
    return { cls: s.cls || '', prof: s.prof || '', half: s.half || '', schools: s.schools || [], lanes: lanesOf(P, s), perks: perks, tree: tree,
      cap: P.TABLE.limits.skillCap, points: Number(s.points) || 0, mage: s.prof === 'mage', spellPoints: P.spellPoints(s), semester: P.semesterOpens(s),
      changed: { class: P.changeCount(s, 'class'), profession: P.changeCount(s, 'profession') }, ranks: T.ranks,
      classes: Object.keys(T.classes).map(function (key) { return { key: key, name: T.classes[key].name }; }),
      professions: Object.keys(T.professions).map(function (key) { return { key: key, name: T.professions[key].name, halves: halves(key) }; }),
      // What a Master could still teach them: another profession's halves, while they have an outside trade left.
      secondaries: s.prof && taught.length < P.TABLE.limits.secondaries ? Object.keys(T.professions).filter(function (key) { return key !== s.prof && T.professions[key].halves; })
        .reduce(function (all, key) { return all.concat(halves(key)); }, []).filter(function (h) { return mine.indexOf(h.key) < 0 && taught.indexOf(h.key) < 0; }) : [] };
  }
  /* A rank taken back: the points it gave go with it, as far as they are unspent. */
  function lower(P, s, key) {
    var from = P.rankOf(s, key), at = P.TABLE.ranks.indexOf(from), mine = key === s.half || (s.schools || []).indexOf(key) >= 0;
    if (at < 1) { return { ok: false, why: 'Novice is the lowest rank.' }; }
    var gave = from === 'master' ? P.TUNING.treePointsAtMaster : P.TUNING.treePointsPerRank;
    s.points = Math.max(0, (Number(s.points) || 0) - gave);
    if (Number.isSafeInteger(s.rankPointsEarned)) { s.rankPointsEarned = Math.max(0, s.rankPointsEarned - gave); }
    if (s.prof === 'mage' && mine && s.spells) { s.spells.points = Math.max(0, (Number(s.spells.points) || 0) - (from === 'master' ? P.TABLE.limits.mageMasterSpells : 1)); }
    if (s.prof === 'enchanter' && key === 'bladebinder') { s.staffPoints = Math.max(0, P.staffPoints(s) - (from === 'master' ? P.TABLE.limits.enchanterMasterStaff : 1)); }
    s.ranks[key] = P.TABLE.ranks[at - 1];
    return { ok: true, state: s };
  }
  function whole(n, least, most) { return Number.isSafeInteger(n) && n >= least && n <= most; }
  function edit(actorId, a) {
    var P = g.__thornswoodProgression, C = g.__thornswoodCharacter, s = P.clone(C.stateOf(actorId)), key = String(a.key || ''), n = Number(a.n), r, note, told;
    function word(rank) { return String(rank).charAt(0).toUpperCase() + String(rank).slice(1); }
    if (a.what === 'lower') {
      var was = P.rankOf(s, key);
      if (!was) { return { ok: false, said: 'They have no standing in that.' }; }
      r = lower(P, s, key);
      if (!r.ok) { return { ok: false, said: r.why }; }
      s = r.state; if (s.work) { s.work[key] = 0; }
      note = C.nameOf(key) + ' from ' + word(was) + ' to ' + word(P.rankOf(s, key)); told = 'Staff changed your rank in ' + note + '.';
    } else if (a.what === 'work') {
      var need = P.workNeeded(s, key);
      if (!need) { return { ok: false, said: 'That rank takes no more work.' }; }
      if (!whole(n, 0, need - 1)) { return { ok: false, said: 'Work is a whole number from 0 to ' + (need - 1) + '.' }; }
      note = C.nameOf(key) + ' work from ' + P.workDone(s, key) + ' to ' + n + ' of ' + need;
      s.work = Object.assign({}, s.work); s.work[key] = n; told = 'Staff set your work toward the next rank in ' + C.nameOf(key) + ' to ' + n + ' of ' + need + '.';
    } else if (a.what === 'teach') {
      var prof = Object.keys(P.TABLE.professions).filter(function (p) { return P.TABLE.professions[p].halves && P.halvesOf(p).indexOf(key) >= 0; })[0];
      if (!prof) { return { ok: false, said: 'Pick what to teach.' }; }
      var ranks = {}; ranks[key] = 'master';
      r = P.teach(s, { prof: prof, half: key, ranks: ranks }, key, null);
      if (!r.ok) { return { ok: false, said: r.why.charAt(0).toUpperCase() + r.why.slice(1) + '.' }; }
      s = r.state; note = C.nameOf(key) + ' as a secondary'; told = 'Staff taught you ' + C.nameOf(key) + ', at Novice.';
    } else if (a.what === 'points') {
      if (!whole(n, 1, 100)) { return { ok: false, said: 'Points are a whole number from 1 to 100.' }; }
      s.points = (Number(s.points) || 0) + n; note = n + (n === 1 ? ' point' : ' points'); told = 'Staff gave you ' + note + ' for your skill tree.';
    } else if (a.what === 'skill') {
      var skill = view(actorId).tree.filter(function (k) { return k.key === key; })[0], cap = P.TABLE.limits.skillCap;
      if (!skill) { return { ok: false, said: 'There is no such skill.' }; }
      if (!whole(n, skill.placed, cap)) { return { ok: false, said: skill.name + ' takes ' + skill.placed + ' to ' + cap + ' points.' }; }
      if (n === skill.points) { return { ok: false, said: skill.name + ' has ' + n + ' already.' }; }
      s.tree = Object.assign({}, s.tree);
      if (n) { s.tree[key] = n; } else { delete s.tree[key]; }
      // No more of it can be handed back at creation than is there.
      if (s.creationSpent && s.creationSpent[key] > n - skill.placed) { s.creationSpent[key] = n - skill.placed; }
      note = skill.name + ' from ' + skill.points + ' to ' + n; told = 'Staff changed your skill tree: ' + note + '.';
    } else { return { ok: false, said: 'There is no such change.' }; }
    C.writeState(actorId, s, true);
    if (!C.writeSucceeded(actorId)) { return { ok: false, said: 'It could not be saved, so nothing changed.' }; }
    return { ok: true, said: note.charAt(0).toUpperCase() + note.slice(1) + '.', note: note, told: told };
  }

  g.__thornswoodStaffProgression = { command: command, view: view, edit: edit };
  var tools = g.__thornswoodCommandTools;
  if (tools && tools.register) {
    tools.register('progression', { command: command, help: [{ word: '/rankup', role: 'playtester',
      syntax: '/rankup class|profession [school]', text: 'Advance your current class or profession by one rank.' },
      { word: '/rankup', role: 'admin', syntax: '/rankup class|profession [school] for <person>',
        text: 'Advance another character\'s current class or profession by one rank.' },
      { word: '/setclass', role: 'playtester', syntax: '/setclass <class>', text: 'Change your gathering class at Novice.' },
      { word: '/setclass', role: 'admin', syntax: '/setclass <class> for <person>',
        text: 'Change another character\'s gathering class at Novice.' },
      { word: '/setprofession', role: 'playtester', syntax: '/setprofession <profession> <half or school,school>',
        text: 'Change your profession at Novice, keeping knowledge with only eligible spells active.' },
      { word: '/setprofession', role: 'admin', syntax: '/setprofession <profession> <half or school,school> for <person>',
        text: 'Change another character\'s profession at Novice, keeping their knowledge.' },
      {word:'/resetprogression',role:'admin',syntax:'/resetprogression class|profession|tree <person>',
        text:'Restore a free class or profession change, or return spent tree points while keeping placed points.'}] });
  }
})();
// ==== end thornswood staff progression ====
