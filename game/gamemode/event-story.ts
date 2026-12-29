// ==== thornswood event story ====
/*
  THE STORY OF A WORLD EVENT (#9581).

  The Storyteller's great sieges are not only fights: a commander gives the
  work, prisoners know a way in, a leader can be talked down. An event of
  game/data/world-events.json has its people, its chests and the list of what
  has happened in its run (world-events.ts, WHAT HAS HAPPENED IN A RUN). This
  block is what is said and done with them. game/data/event-stories.json has
  one story for each event that has any. Code names no event and nobody.

  A STORY is
    work     the work's name, where it is, who it is from, and the goals the journal shows:
             each a text and the word that makes it done, and when, the word
             it is first shown at. hand is the words told when staff give
             it out themselves (hand, below)
    people   who talks, by their group in the event's row
    things   what can be used where it already stands in the world, by its
             form, or one of the event's own things by its key (props in its
             row): a brazier, a lever, a pile of papers. pass: true lets the
             press go on to the thing itself when there is nothing to say
    news     a word, and the line said about it once to those it concerns
    ends     how it can end: on, the word that ends it, and the first row whose
             if and not hold. title goes to those who said yes and live.
             begins starts another event once this one is off
  An event of people alone has neither work nor ends.

  WHAT SOMEBODY SAYS is the first of their rows whose words fit: if are words
  that must be told, not are words that must not be. Its choices may have if
  and not too, party (how many the party must have, or why), tell (the words
  the press tells), says (their answer), join (the work goes in the journal of
  this person and of their party) and begins (another event starts). A choice
  with a rule has more to it than words: a block of its own puts { shows(actorId,
  party, event), done(actorId, event) } in rules by that name (event-rules.ts),
  and a rule nobody put there never shows. Every choice is checked again when
  it is pressed.

  WHO IT CONCERNS: whoever did it and their party, and everybody who said yes
  at the event's door (event-for-good.ts).

  HOW THEY SAY IT (Patrick, 28 Dec 2026: "the're dialogue just goes in the
  text chat", and "above the character's head too"). Everybody close by hears
  it, the way they hear a person: the whole of it in the chat with the
  speaker's name, and above the speaker's head a line at a time. Nobody is told
  the same words again while they are still being said. No box holds them.

  THE PANEL is the dungeon door's (game/ui/thornswood-dungeon.js, ask with
  choices), and /eventsay is its buttons. Nobody is told to type it. For
  somebody who speaks it holds the answers alone, and there is none when there
  is nothing to answer. A thing has nobody to say its words, so its panel does.

  STAFF GIVE THE WORK OUT TOO (hand), as whoever they play: it goes in the
  journal of everybody within hearing whose party may take it.

  WHAT IT KEEPS is on the character: the run of the event whose work they
  took (thornswoodEventWork). Everything else is the event's own state.
*/
(function thornswoodEventStory() {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path');
  var WORK = 'thornswoodEventWork', REACH = 400, HEARING = 1400, EARSHOT = 1000, WORD = /^[a-z0-9-]{1,32}$/, DESC = /^[0-9a-f]{1,8}:[^:\\/]+\.es[mpl]$/i;

  function slog() { log.apply(null, ['event story:'].concat([].slice.call(arguments))); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function lower(s) { return String(s || '').toLowerCase(); }

  /* The file, checked whole against the events it tells of, or an Error that says what is wrong. */
  function eventStories(doc, eventsDoc) {
    var text = function (v, max) { return typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max; };
    var lines = function (v) { return Array.isArray(v) && v.length > 0 && v.length <= 8 && v.every(function (w) { return text(w, 500); }); };
    if (!doc || doc.version !== 1 || !Array.isArray(doc.stories)) throw new Error('event-stories.json needs version 1 and stories');
    doc.stories.forEach(function (s) {
      var ev = eventsDoc.events.find(function (e) { return e.id === s.event; });
      if (!ev) throw new Error('a story is of ' + s.event + ', which is no event');
      var bad = function (why) { throw new Error(s.event + '\'s story: ' + why); };
      // Every word somebody waits for is a word something tells.
      var toldBy = { alarm: true }, waited = [];
      var tells = function (words, where) { (words || []).forEach(function (w) { if (!WORD.test(w)) bad(where + ' tells ' + w); toldBy[w] = true; }); };
      var waits = function (words, where) { (words || []).forEach(function (w) { waited.push([w, where]); }); };
      ev.groups.forEach(function (gr) { tells(gr.tells ? [gr.tells] : [], gr.id); waits([gr.when, gr.until].filter(Boolean), gr.id); });
      (ev.sums || []).forEach(function (m) { tells([m.tell], 'a sum'); waits(m.of, 'the sum ' + m.tell); });
      if (ev.lich) tells([ev.lich.tells], 'its lich');
      if (ev.loot) { tells([ev.loot.tells], 'the end chest'); waits([ev.loot.when], 'the end chest'); }
      var begins = function (id, where) { if (id !== undefined && (id === s.event || !eventsDoc.events.some(function (e) { return e.id === id; }))) bad(where + ' begins ' + id + ', which is no other event'); };
      (ev.props || []).forEach(function (t) { waits([t.when, t.until].filter(Boolean), t.key); });
      if (ev.loot && ev.loot.more) Object.keys(ev.loot.more).forEach(function (c) { waits([ev.loot.more[c].when], 'a chest'); });
      if (ev.quest && ev.quest.back) waits([ev.quest.back.after, ev.quest.back.until], 'its quest');
      var rows = function (list, where) {
        if (!Array.isArray(list) || !list.length) bad(where + ' says nothing');
        list.forEach(function (r) {
          if (!r || !lines(r.words) || r.choices !== undefined && !(Array.isArray(r.choices) && r.choices.length <= 5)) bad(where + ' needs 1 to 8 lines of words and no more than 5 choices');
          waits(r.if, where); waits(r.not, where);
          (r.choices || []).forEach(function (c) {
            if (!c || !text(c.text, 160) || c.says !== undefined && !lines(c.says) || c.party !== undefined && !(Number.isInteger(c.party) && c.party > 1) || c.rule !== undefined && !WORD.test(c.rule) || !c.tell && !c.says && !c.join && !c.rule) bad(where + ' has a choice that is not one');
            waits(c.if, where); waits(c.not, where); tells(c.tell, where); begins(c.begins, where);
          });
        });
      };
      Object.keys(s.people || {}).forEach(function (id) {
        if (!ev.groups.some(function (gr) { return gr.id === id && gr.people; })) bad(id + ' is no people group of the event');
        rows(s.people[id], id);
      });
      ev.groups.forEach(function (gr) { if (gr.people && !own(s.people || {}, gr.id)) bad(gr.id + ' has nothing to say'); });
      (s.things || []).forEach(function (t) { if (!t || !text(t.name, 60) || !Array.isArray(t.refs) || !t.refs.length || !t.refs.every(function (d) { return DESC.test(d) || (ev.props || []).some(function (o) { return o.key === d; }); })) bad('a thing needs a name and its refs'); rows(t.rows, t.name); });
      Object.keys(s.news || {}).forEach(function (w) { if (!text(s.news[w], 300)) bad('the news of ' + w); waits([w], 'the news'); });
      if (s.work === undefined && s.ends === undefined) s.ends = [];
      else {
      if (!s.work || !text(s.work.name, 60) || !text(s.work.place, 60) || !text(s.work.from, 60) || !Array.isArray(s.work.goals) || !s.work.goals.every(function (o) { return o && text(o.text, 160) && o.done; })) bad('its work needs a name, a place, who it is from and goals');
      s.work.goals.forEach(function (o) { waits([o.done].concat(o.when || []), 'a goal'); });
      if (!Array.isArray(s.ends) || !s.ends.length) bad('it has no end');
      s.ends.forEach(function (e) { if (!e || !e.on || !text(e.name, 60) || !text(e.words, 400) || e.title !== undefined && !text(e.title, 64)) bad('an end needs on, a name and its words'); waits([e.on].concat(e.if || [], e.not || []), 'an end'); begins(e.begins, 'an end'); });
      tells(s.work.hand, 'its work');
      }
      waited.forEach(function (w) { if (!toldBy[w[0]]) bad(w[1] + ' waits for ' + w[0] + ', which nothing tells'); });
    });
    return doc;
  }

  var STORIES = {}, THINGS = null;
  try {
    var all = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['event-stories.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['event-stories.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'event-stories.json'), 'utf8').replace(/^\uFEFF/, ''));
    var evs = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['world-events.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['world-events.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'world-events.json'), 'utf8').replace(/^\uFEFF/, ''));
    eventStories(all, evs).stories.forEach(function (s) { STORIES[s.event] = s; });
  } catch (e) { slog('the stories could not be read, so nobody in an event has anything to say:', String(e && e.message || e)); }
  try { mp.makeProperty(WORK, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { /* made by an earlier load */ }

  function events() { return g.__thornswoodWorldEvents; }
  function profileOf(id) { try { return Number(mp.get(id, 'profileId')) || 0; } catch (e) { return 0; } }
  function tellLine(pid, line) { var t = g.__thornswoodToProfile; if (t && pid > 0) t(pid, line); }
  function partyOf(pid) {
    var soc = g.__thornswoodSocial, p = soc && soc.partyOf ? soc.partyOf(pid) : null;
    return p && p.members.length ? p.members.slice() : [pid];
  }
  function fits(row, told) {
    var has = function (w) { return told.indexOf(w) >= 0; };
    return (row.if || []).every(has) && !(row.not || []).some(has);
  }

  // ------------------------------------------------------------- the talk --
  // Who is speaking to what they say, until when, and who heard it.
  var saying = g.__thornswoodEventSaying || (g.__thornswoodEventSaying = {});
  function say(at, words) {
    var now = Date.now(), text = words.join('\n'), last = saying[at.ref];
    if (!last || last.text !== text || now >= last.until) last = saying[at.ref] = { text: text, until: now + 4000 * Math.ceil(text.length / 80) + 2000, heard: [] };
    var pids = online().filter(function (who) { return near(who, at.ref, EARSHOT); }).map(profileOf)
      .filter(function (p) { return p > 0 && last.heard.indexOf(p) < 0; });
    if (!pids.length) return;
    last.heard = last.heard.concat(pids);
    if (g.__thornswoodSpeakAs) g.__thornswoodSpeakAs(at.ref, at.name, words, pids);
  }

  // Person to what is on their panel: { event, run, ref, name, rows, choices }.
  var talking = g.__thornswoodEventTalk || (g.__thornswoodEventTalk = {});

  function show(actorId, payload) { var d = g.__thornswoodDungeonEntry; if (d && d.show) d.show(actorId, payload); }
  function draw(actorId, at, words, choices) {
    if (!at.thing) {
      say(at, words);
      if (!choices.length) { if (talking[actorId]) shut(actorId); return; }
      words = [];
    }
    talking[actorId] = Object.assign({}, at, { choices: choices });
    show(actorId, { open: true, name: at.name, status: at.status,
      ask: { words: words, no: choices.length ? 'Leave' : 'Close', send: '/eventsay', choices: choices.map(function (c) { return c.text; }) } });
  }
  function shut(actorId) { delete talking[actorId]; show(actorId, { open: false }); }
  /* Puts up what fits now. False when they have nothing to say. */
  var rules = g.__thornswoodEventRules || (g.__thornswoodEventRules = {});
  function open(c, told, actorId, event) {
    if (!fits(c, told)) return false;
    var rule = c.rule ? own(rules, c.rule) && rules[c.rule] : null;
    return !c.rule || !!rule && rule.shows(actorId, partyOf(profileOf(actorId)), event) === true;
  }
  function speak(actorId, at) {
    var told = events().told(at.event), row = at.rows.find(function (r) { return fits(r, told); });
    if (!row) return false;
    draw(actorId, at, row.words, (row.choices || []).filter(function (c) { return open(c, told, actorId, at.event); }));
    return true;
  }

  /* From onActivate, for every press by a person. True means the press was a word with somebody, or a thing of a story. */
  function pressed(actorId, refrId) {
    var w = events();
    if (!w || !w.personOf || !(profileOf(actorId) > 0)) return false;
    var who = w.personOf(refrId), story, at = null, risen = g.__thornswoodRisen;
    // The dead have no part in it: nobody speaks with somebody who rose, and a holy thing does what it does to them.
    if (risen && risen.risen(actorId)) { if (who) tellLine(profileOf(actorId), 'They shrink from you.'); return !!who; }
    if (who) {
      story = STORIES[who.event];
      if (!story) return false;
      at = { event: who.event, ref: refrId, name: who.name, status: '', rows: story.people[who.group] };
    } else {
      if (!THINGS) {
        THINGS = {};
        Object.keys(STORIES).forEach(function (id) { (STORIES[id].things || []).forEach(function (t) { t.refs.forEach(function (d) { THINGS[d.indexOf(':') > 0 ? lower(d) : 'event:' + id + '/' + d] = { event: id, thing: t }; }); }); });
      }
      var hit = THINGS[w.thingOf && w.thingOf(refrId) || lower(mp.getDescFromId(refrId))];
      if (!hit || !w.isOn(hit.event)) return false;
      at = { event: hit.event, ref: refrId, name: hit.thing.name, status: '', rows: hit.thing.rows, pass: hit.thing.pass === true, thing: true };
    }
    at.run = w.runOf(at.event);
    if (speak(actorId, at)) return true;
    return !at.pass;
  }

  function near(actorId, ref, reach) {
    try {
      var a = mp.get(actorId, 'pos'), b = mp.get(ref, 'pos');
      return lower(mp.get(actorId, 'worldOrCellDesc')) === lower(mp.get(ref, 'worldOrCellDesc')) && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= (reach || REACH);
    } catch (e) { return false; }
  }

  /* The work goes in the journal of these people, those of them who are here. */
  function join(id, pids) {
    var run = events().runOf(id);
    online().forEach(function (who) { if (pids.indexOf(profileOf(who)) >= 0) mp.set(who, WORK, { event: id, run: run }); });
  }
  /*
    From the staff page (staff-world.ts): the event's work, given out by whoever
    staff are playing. Answers how many people have it now, or -1 when this
    event has no work to give or is off.
  */
  function hand(actorId, id) {
    var w = events(), story = STORIES[id], P = g.__thornswoodPlague;
    if (!story || !story.work || !story.work.hand || !w || !w.isOn(id)) return -1;
    var quest = w.questOf(id), at = mp.get(actorId, 'pos'), place = lower(mp.get(actorId, 'worldOrCellDesc')), pids = [];
    online().forEach(function (who) {
      if (who === actorId || lower(mp.get(who, 'worldOrCellDesc')) !== place) return;
      var p = mp.get(who, 'pos'), pid = profileOf(who);
      if (Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) <= HEARING && (!quest || P.rightParty(pid, quest))) pids = pids.concat(partyOf(pid));
    });
    pids = pids.filter(function (p, i) { return pids.indexOf(p) === i; });
    if (!pids.length) return 0;
    join(id, pids);
    w.tell(id, story.work.hand, 0);
    pids.forEach(function (p) { tellLine(p, 'New work is in your journal: ' + story.work.name + '.'); });
    return pids.length;
  }

  /* /eventsay <n> and /eventsay no, the panel's buttons. */
  function command(parts, actorId, pid) {
    var at = actorId && talking[actorId], what = lower(parts && parts[1]);
    if (!at) return;
    var w = events(), choice = /^[0-4]$/.test(what) ? at.choices[Number(what)] : null;
    if (!choice || !w || w.runOf(at.event) !== at.run || !near(actorId, at.ref)) { shut(actorId); return; }
    // What fitted when it was drawn may not fit now: somebody else has been here.
    if (!open(choice, w.told(at.event), actorId, at.event)) { if (!speak(actorId, at)) shut(actorId); return; }
    var party = partyOf(pid);
    if (choice.party && party.length < choice.party) {
      draw(actorId, at, [choice.few || 'Come back with a party of ' + choice.party + ' or more.'], []);
      return;
    }
    if (choice.join) join(at.event, party);
    if (choice.rule && rules[choice.rule].done) rules[choice.rule].done(actorId, at.event);
    if (choice.tell) w.tell(at.event, choice.tell, actorId);
    if (choice.begins && !w.begin(choice.begins)) slog(at.event, 'could not begin', choice.begins + ', so staff must switch it on on the World events page');
    if (choice.says) draw(actorId, at, choice.says, []);
    else if (w.runOf(at.event) !== at.run || !speak(actorId, at)) shut(actorId);
  }

  // ------------------------------------------------- what came of a word --
  function online() { return mp.get(0, 'onlinePlayers') || []; }
  /* From world-events.ts, with the words that are new and who told them (0 for nobody). */
  function heard(id, fresh, actorId) {
    var story = STORIES[id], w = events();
    if (!story) return;
    var yes = g.__thornswoodEventForGood && g.__thornswoodEventForGood.accepted ? g.__thornswoodEventForGood.accepted(id) : [];
    var pid = profileOf(actorId), to = (pid > 0 ? partyOf(pid) : []).concat(yes);
    to = to.filter(function (p, i) { return to.indexOf(p) === i; });
    fresh.forEach(function (word) { if (own(story.news || {}, word)) to.forEach(function (p) { tellLine(p, story.news[word]); }); });
    var told = w.told(id), end = story.ends.find(function (e) { return fresh.indexOf(e.on) >= 0 && fits(e, told); });
    if (!end) return;
    slog(id, 'ended:', end.name);
    to.forEach(function (p) { tellLine(p, end.words); });
    var legends = g.__thornswoodLegends;
    if (end.title && legends && legends.grant) online().forEach(function (who) { if (yes.indexOf(profileOf(who)) >= 0) legends.grant(who, story.work.name, end.title); });
    // The press or the blow that told it is finished first. Whoever fell and
    // rose in it is dead for good now (event-for-good.ts, settle).
    setTimeout(function () {
      var forGood = g.__thornswoodEventForGood, risen = forGood && forGood.fallen ? forGood.fallen(id) : [];
      if (risen.length && !forGood.settle(id, risen, [])) slog(id, 'could not settle those who rose in it');
      if (!w.end(id)) slog(id, 'could not be switched off, so staff must switch it off on the World events page');
      else if (end.begins && !w.begin(end.begins)) slog(id, 'could not begin', end.begins + ', so staff must switch it on on the World events page');
      // An ending that begins another event is no win: the city is still held.
      if (!end.begins) w.wonOver(id);
    }, 0);
  }

  /* The journal's row for the event whose work this person took, or none (custom-quests.ts, activeView). */
  function journal(actorId) {
    var w = events(), mine = null;
    try { mine = mp.get(actorId, WORK); } catch (e) { return []; }
    var story = mine && STORIES[mine.event];
    if (!story || !story.work || !w || w.runOf(mine.event) !== mine.run) return [];
    var told = w.told(mine.event), goals = story.work.goals.filter(function (o) { return fits({ if: o.when }, told); });
    var done = goals.filter(function (o) { return told.indexOf(o.done) >= 0; });
    var left = goals.filter(function (o) { return done.indexOf(o) < 0; });
    return [{ id: 'event:' + mine.event, title: story.work.name, kind: 'event', source: story.work.from, active: true, from: story.work.from,
      check: left.map(function (o) { return o.text; }).join(' '), progress: done.length + ' / ' + goals.length, gold: 0, location: story.work.place,
      waitUntil: 0, token: '', canLeave: false }];
  }

  g.__thornswoodEventStory = { pressed: pressed, command: command, heard: heard, journal: journal, hand: hand, hands: function (id) { return !!(STORIES[id] && STORIES[id].work && STORIES[id].work.hand); }, eventStories: eventStories, rules: rules, WORK_PROPERTY: WORK };
})();
// ==== end thornswood event story ====
