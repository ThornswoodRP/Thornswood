// ==== thornswood written quests ====
/*
  QUESTS STAFF WRITE IN THE GAME (Esc, Staff, Content, Quests).

  A quest is given by one guild trader and is a list of steps, done in order:

    talk   press E on an NPC
    bring  hand goods to whoever the quest is with: the trader who gave it, or
           the NPC the last "send" step sent the person to
    go     reach a place
    kill   creatures, anywhere or at the place the last "go" step named
    send   press E on another NPC, who has the quest from then on
    use    eat, drink or read an item
    wait   a time

  The last step pays the reward: gold made new, and items. The pack and the
  quest record change in one save, the way every other quest's do
  (game/quest-transactions.js), so a reward is never paid twice or lost.

  WHERE IT IS KEPT. The quests are in private/staff-quests.json. What somebody
  holds is on their character (thornswoodWrittenQuests), with the quest as it
  was when they took it: staff changing a quest changes it for who takes it
  next. The one exception is a kill quest's reward while Kill rewards says
  "Everyone, live" (custom-quests.ts, rules.mode).

  A REWARD WORTH OVER 1,000 GOLD, in gold and items, waits for a Council yes
  (Patrick, 21 Dec 2026). Until then nobody is offered the quest. An item is
  worth what its record in the game's files says; that number is only for this
  check and nobody is shown it as a price.

  THE TRADERS' WORK FOR MAGES (#10545) is done here too. Its jobs are written in
  the game's files (game/data/mage-work.json, the MAGE_WORK table) and never
  change in the game, so they are no part of the staff's book. They have three
  kinds of step nobody can put in a staff quest:

    write  tomes or scrolls at a writing desk; the "bring" step after it takes
           the very ones the person wrote
    cast   a spell, by its name or by its school and rank, at the place the
           last "go" step named
    heal   people who are hurt, each of them counted once a day

  and a kill step with "by": the last blow was a spell of one school, or came
  from a creature the person called. mage-work.ts says what happened (did
  below). A job for what somebody wrote pays its own gold and the reward price
  staff set for each piece (#6180). All of them together pay at most
  WORK_GOLD in a day.

  custom-quests.ts is the one way in for the rest of the server: its describe,
  act, activeView, abandonFromJournal and noteKill ask here too. The staff page
  is staff-quests.ts.
*/
(function () {
  'use strict';
  var g = globalThis;
  var PROPERTY = 'thornswoodWrittenQuests', RECORD_BYTES = 16384;
  var COUNCIL_OVER = 1000;
  var NAME = 60, TEXT = 600, STEPS = 12, REWARDS = 8, KEPT = 20, KEPT_MS = 30 * 86400000;
  // How close counts: to a place outdoors, and to a body for a party's kill.
  var REACH = 2048, PARTY_NEAR = 4096, KILL_NEAR = 8192;
  var DAY = 86400000, WORK_GOLD = 150;

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function plain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function whole(n, min, max) { return Number.isSafeInteger(n) && n >= min && n <= max; }
  function words(s, max) { return typeof s === 'string' && s.trim().length > 0 && s.length <= max; }
  function desc(s) { return typeof s === 'string' && /^[0-9a-f]{1,8}:[^:\r\n]{1,80}\.es[mpl]$/i.test(s); }
  // An NPC staff placed is a form the server made, so its desc names no file.
  function person(s) { return desc(s) || typeof s === 'string' && /^[0-9a-f]{1,8}$/i.test(s); }
  function point(p) { return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite); }
  function apart(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  /* A creature's kind from its race: every sort of person is one kind. */
  var PEOPLE = /^(argonian|breton|darkelf|highelf|imperial|khajiit|nord|orc|redguard|woodelf|elder)(racevampire)?$/;
  function family(species) {
    var s = String(species || '').toLowerCase().replace(/race$/, '');
    if (s.indexOf('sabre') >= 0) { return 'sabre-cat'; }
    return PEOPLE.test(s) ? 'person' : s;
  }
  /*
    Whether a creature is the one a kill step names. { name } is that name and
    no other. { any, family } is every creature of that kind: the name itself,
    or the name with a word before or after it (Bandit, Bandit Outlaw; Wolf,
    Ice Wolf), of the same family, so a Giant is never a Giant Frostbite Spider.
  */
  function isCreature(match, name, kind) {
    var n = String(name || '').toLowerCase();
    if (match.name) { return n === match.name.toLowerCase(); }
    var any = match.any.toLowerCase();
    return kind === match.family && (n === any || n.indexOf(any + ' ') === 0 || n.slice(-any.length - 1) === ' ' + any);
  }

  var KINDS = { talk: 'talk', bring: 'bring', go: 'go to', kill: 'kill', send: 'errand', use: 'use', wait: 'wait' };
  // The steps whose count is said while they are under way.
  var COUNTED = ['kill', 'write', 'cast', 'heal'];
  function kindOf(quest) {
    if (quest.work) { return 'magic'; }
    var does = quest.steps.map(function (s) { return s.do; });
    return ['kill', 'bring', 'use', 'send', 'go', 'talk', 'wait'].filter(function (k) { return does.indexOf(k) >= 0; })
      .map(function (k) { return KINDS[k]; })[0];
  }
  /* Who a "bring" step's goods go to: the last NPC the steps before it sent the person to, or the giver. */
  function keeperOf(quest, at) {
    for (var i = Math.min(at, quest.steps.length) - 1; i >= 0; i--) {
      if (quest.steps[i].do === 'send') { return { who: quest.steps[i].who, name: quest.steps[i].name }; }
    }
    return { who: quest.giver, name: 'the ' + quest.giverName };
  }
  function placeOf(quest, at) {
    for (var i = at - 1; i >= 0; i--) { if (quest.steps[i].do === 'go') { return quest.steps[i]; } }
    return null;
  }
  function stepWords(quest, at) {
    var s = quest.steps[at];
    if (!s) { return ''; }
    if (s.do === 'talk') { return 'Talk to ' + s.name; }
    if (s.do === 'send') { return 'Go and see ' + s.name; }
    if (s.do === 'write') { return 'Write ' + s.count + ' ' + s.name + ' at a writing desk'; }
    if (s.do === 'cast') { return 'Cast ' + s.name + ' at ' + placeOf(quest, at).name; }
    if (s.do === 'heal') { return 'Heal ' + s.name; }
    if (s.do === 'bring') { return 'Bring ' + s.count + ' ' + s.name + ' to ' + keeperOf(quest, at).name; }
    if (s.do === 'go') { return 'Go to ' + s.name; }
    if (s.do === 'kill') {
      var there = s.here && placeOf(quest, at);
      return 'Kill ' + s.count + ' ' + s.name + (there ? ' at ' + there.name : '') + (s.by ? ' with ' + s.by.name : '');
    }
    if (s.do === 'use') { return 'Use ' + s.name; }
    return 'Wait';
  }

  /* What a job pays beside its gold: the price of what was written for it. */
  function givesFor(q) {
    return q.work && q.steps.some(function (s) { return s.written; }) ? 'what the ' + q.steps[0].name + (q.steps[0].count > 1 ? ' are' : ' is') + ' worth' : '';
  }

  /* Why this is not a quest, or ''. The shape only: who, what and where are looked up when it is saved. */
  function wrongShape(q) {
    if (!plain(q) || !words(q.name, NAME)) { return 'Give the quest a name of up to ' + NAME + ' letters.'; }
    if (typeof q.text !== 'string' || q.text.length > TEXT) { return 'The text can be up to ' + TEXT + ' letters.'; }
    if (!desc(q.giver) || !words(q.giverName, 80)) { return 'Choose the trader who gives it.'; }
    if (!plain(q.gate)) { return 'Choose who it is for.'; }
    if (!Array.isArray(q.steps) || !q.steps.length || q.steps.length > STEPS) { return 'A quest has 1 to ' + STEPS + ' steps.'; }
    for (var i = 0; i < q.steps.length; i++) {
      var s = q.steps[i], n = 'Step ' + (i + 1) + ': ';
      if (!plain(s) || !own(KINDS, s.do)) { return n + 'choose what is done.'; }
      if (s.do !== 'wait' && !words(s.name, 80)) { return n + 'choose ' + (s.do === 'talk' || s.do === 'send' ? 'who.' : s.do === 'go' ? 'where.' : 'what.'); }
      if ((s.do === 'talk' || s.do === 'send') && !person(s.who)) { return n + 'choose who.'; }
      if ((s.do === 'bring' || s.do === 'use') && !desc(s.item)) { return n + 'choose the item from the list.'; }
      if (s.do === 'bring' && !whole(s.count, 1, 1000)) { return n + 'bring 1 to 1,000.'; }
      if (s.do === 'kill' && (!whole(s.count, 1, 100) || !plain(s.match) || !words(s.match.name || s.match.any, 80))) { return n + 'choose the creature from the list, and 1 to 100 of them.'; }
      if (s.do === 'kill' && s.here && !placeOf(q, i)) { return n + 'put a "Go to" step before it, or let the kill count anywhere.'; }
      if (s.do === 'go' && (typeof s.cell !== 'string' || !s.cell || !point(s.pos))) { return n + 'choose the place from the list.'; }
      if (s.do === 'wait' && !whole(s.minutes, 1, 10080)) { return n + 'wait from 1 minute to 7 days.'; }
    }
    if (!whole(q.gold, 0, 1000000)) { return 'Pay from 0 to 1,000,000 gold.'; }
    if (!Array.isArray(q.items) || q.items.length > REWARDS || !q.items.every(function (r) {
      return plain(r) && desc(r.item) && words(r.name, 80) && whole(r.count, 1, 1000); })) {
      return 'Choose up to ' + REWARDS + ' reward items from the list, 1 to 1,000 of each.';
    }
    if (!whole(q.hours, 0, 8760)) { return 'Again after 0 to 8,760 hours.'; }
    return '';
  }
  function rewardKey(q) { return JSON.stringify([q.gold, q.items.map(function (r) { return [r.item, r.count]; })]); }

  /*
    THE QUESTS THEMSELVES. store = { v: 1, next, quests: { id: quest } }; a
    quest is what wrongShape reads plus
      rev    goes up by one with every save
      on     false: nobody new is offered it
      yes    the reward the Council said yes to (rewardKey), or ''
      liveRev  the save whose reward everybody who holds it is paid
  */
  function createBook(deps) {
    var store = { v: 1, next: 1, quests: {} }, broken = '';
    try {
      var raw = deps.read();
      if (raw !== null) {
        var saved = JSON.parse(raw);
        if (!plain(saved) || saved.v !== 1 || !whole(saved.next, 1, 1e9) || !plain(saved.quests)) { throw Error('it is not a quest book'); }
        Object.keys(saved.quests).forEach(function (id) {
          var q = saved.quests[id], why = /^w-[1-9][0-9]{0,8}$/.test(id) ? wrongShape(q) : 'its number';
          if (why || q.id !== id || !whole(q.rev, 1, 1e9) || !whole(q.liveRev, 0, 1e9)) { throw Error(id + ': ' + why); }
        });
        store = saved;
      }
    } catch (error) {
      broken = 'The staff quests could not be read, so none are offered.';
      deps.log('staff quests could not be read:', String(error));
    }
    function write(next) {
      if (broken) { return broken; }
      try { deps.write(JSON.stringify(next)); } catch (error) {
        deps.log('staff quests could not be saved:', String(error));
        return 'The quests could not be saved. Nothing changed.';
      }
      store = next;
      return '';
    }
    function worth(q) {
      return q.items.reduce(function (sum, r) { return sum + deps.value(r.item) * r.count; }, q.gold);
    }
    function waits(q) { return worth(q) > COUNCIL_OVER && q.yes !== rewardKey(q); }
    function live(q) { return !broken && q.on !== false && !waits(q); }
    /* Saves a quest: a new one when it has no id. rev is the save it was opened at. */
    function save(draft, council, everyoneLive) {
      var why = wrongShape(draft);
      if (why) { return { ok: false, why: why }; }
      var next = copy(store), was = draft.id ? next.quests[draft.id] : null, q = {};
      if (draft.id && !was) { return { ok: false, why: 'Somebody took that quest away.' }; }
      if (was && was.rev !== draft.rev) { return { ok: false, why: 'Somebody else changed this quest. Open it again.' }; }
      ['name', 'text', 'giver', 'giverName', 'gate', 'who', 'gold', 'hours'].forEach(function (k) { q[k] = draft[k]; });
      q.steps = draft.steps; q.items = draft.items;
      q.map = draft.map !== false; q.compass = draft.compass !== false; q.on = draft.on !== false;
      q = copy(q);
      q.name = q.name.trim(); q.text = q.text.trim();
      q.id = was ? was.id : 'w-' + next.next++;
      q.rev = was ? was.rev + 1 : 1;
      q.yes = council ? rewardKey(q) : was ? was.yes : '';
      q.liveRev = was ? was.liveRev : 0;
      if (was && everyoneLive && kindOf(q) === 'kill' && rewardKey(was) !== rewardKey(q)) { q.liveRev = q.rev; }
      next.quests[q.id] = q;
      why = write(next);
      return why ? { ok: false, why: why } : { ok: true, quest: q, was: was, waits: waits(q) };
    }
    function change(id, rev, run) {
      var next = copy(store), q = next.quests[id];
      if (!q) { return { ok: false, why: 'Somebody took that quest away.' }; }
      if (q.rev !== rev) { return { ok: false, why: 'Somebody else changed this quest. Open it again.' }; }
      if (run(q, next) !== false) { q.rev++; }
      var why = write(next);
      return why ? { ok: false, why: why } : { ok: true, quest: q };
    }
    return {
      all: function () { return Object.keys(store.quests).map(function (id) { return store.quests[id]; }); },
      get: function (id) { return own(store.quests, id) ? store.quests[id] : null; },
      error: function () { return broken; },
      save: save, worth: worth, waits: waits, live: live,
      turn: function (id, rev, on) { return change(id, rev, function (q) { q.on = on; }); },
      yes: function (id, rev) { return change(id, rev, function (q) { q.yes = rewardKey(q); }); },
      remove: function (id, rev) { return change(id, rev, function (q, next) { delete next.quests[id]; return false; }); }
    };
  }

  /*
    WHO HOLDS WHAT, AND WHAT HAPPENS TO IT.

    record = { v: 1, open: { id: { q, step, have, until } }, cool: { id: ms }, left: { id: ms },
               done: { id: { name, from, gold, at } } }
    q is the quest as it was taken; have counts a kill step's kills; until is
    when a wait step ends. done is what the Quests page lists as finished: the
    newest twenty, for thirty days.
  */
  function createWrittenQuests(deps) {
    var book = deps.book, active = true, tests = {}, kept = {};

    function read(actor) {
      var raw = deps.load(actor);
      if (raw === undefined || raw === null) { return { v: 1, open: {}, cool: {}, left: {}, done: {}, raw: null }; }
      if (!plain(raw) || raw.v !== 1 || !plain(raw.open) || !plain(raw.cool) || !plain(raw.left) || !plain(raw.done)) {
        deps.log('the written quests on', actor, 'are not a quest record, so nothing is written over them');
        return null;
      }
      var rec = copy(raw);
      rec.raw = raw;
      return rec;
    }
    /* What this person holds, read once a session and after every change. */
    function held(actor) {
      var who = deps.identity(actor);
      if (!who) { return null; }
      if (!kept[actor] || kept[actor].who !== who) { kept[actor] = { who: who, rec: read(actor) }; }
      return kept[actor].rec;
    }
    // What was finished in the last thirty days, the newest first.
    function recent(rec) {
      return Object.keys(rec.done).filter(function (id) { return rec.done[id].at > deps.now() - KEPT_MS; })
        .sort(function (a, b) { return rec.done[b].at - rec.done[a].at; });
    }
    function write(actor, rec, changes, admission) {
      var next = { v: 1, open: rec.open, cool: {}, left: {}, done: {} }, now = deps.now();
      Object.keys(rec.cool).forEach(function (id) {
        if (rec.cool[id] <= now) { return; }
        next.cool[id] = rec.cool[id];
        if (rec.left[id] === rec.cool[id]) { next.left[id] = rec.left[id]; }
      });
      recent(rec).slice(0, KEPT).forEach(function (id) { next.done[id] = rec.done[id]; });
      if (Buffer.byteLength(JSON.stringify(next), 'utf8') > RECORD_BYTES) { return { ok: false, why: 'open-limit' }; }
      if (changes && changes.length && globalThis.__thornswoodPurse) { globalThis.__thornswoodPurse.about(actor, 'Guild work', ''); }
      var done = deps.commit(actor, rec.raw, next, changes || [], admission);
      delete kept[actor];
      if (done.ok) { deps.changed(actor, next.open); return { ok: true }; }
      return { ok: false, why: 'unwritten' };
    }

    /* Everything somebody has under way, the test they are running included. */
    function jobs(actor) {
      var rec = held(actor), list = [];
      if (rec) { Object.keys(rec.open).forEach(function (id) { list.push({ id: id, open: rec.open[id] }); }); }
      var test = tests[actor];
      if (test && test.who === deps.identity(actor)) { list.push({ id: 'test', open: test.open, test: true }); }
      else if (test) { delete tests[actor]; }
      return list;
    }
    function find(id) { return book.get(id) || deps.work.filter(function (q) { return q.id === id; })[0] || null; }
    function reward(id, open) {
      var now = book.get(id);
      return now && now.liveRev > open.q.rev && !book.waits(now) ? now : open.q;
    }
    function rewardWords(q) {
      var out = q.gold ? [q.gold + ' gold'] : [];
      q.items.forEach(function (r) { out.push(r.count + ' ' + r.name); });
      return out.join(', ');
    }
    function begin(open) {
      var step = open.q.steps[open.step];
      open.have = 0; open.until = 0;
      if (step && step.do === 'wait') { open.until = deps.now() + step.minutes * 60000; }
    }

    /*
      One thing done on one job. did(open) changes it and answers 'more' (the
      step is not finished), 'next' (it is) or '' (nothing happened). goods is
      what a "bring" step takes. Answers { ok, line, paid }, or null.
    */
    function act(actor, job, did, goods, admission) {
      var rec = job.test ? null : read(actor);
      if (!job.test && (!rec || !own(rec.open, job.id))) { return null; }
      var open = copy(job.test ? job.open : rec.open[job.id]), said = did(open);
      if (!said) { return null; }
      if (said === 'next') { open.step++; begin(open); }
      var over = open.step >= open.q.steps.length, changes = goods ? goods.slice() : [], pays = null, line;
      if (job.test) {
        if (over) { delete tests[actor]; } else { tests[actor].open = open; }
        line = over ? 'Test finished: ' + open.q.name + '. It pays ' + (rewardWords(open.q) || 'nothing') + '.' : 'Test: ' + open.q.name + '. ' + now(open);
        deps.say(actor, line);
        return { ok: true, line: line };
      }
      if (over) {
        pays = reward(job.id, open);
        if (open.wrote) { pays = Object.assign({}, pays, { gold: pays.gold + open.wrote.reduce(function (sum, w) { return sum + deps.worth(w.item) * w.count; }, 0) }); }
        if (pays.gold) { changes.push({ item: deps.goldDesc, count: pays.gold }); }
        pays.items.forEach(function (r) { changes.push({ item: r.item, count: r.count }); });
        delete rec.open[job.id];
        if (open.q.hours) { rec.cool[job.id] = deps.now() + open.q.hours * 3600000; }
        delete rec.left[job.id];
        rec.done[job.id] = { name: open.q.name, from: open.q.giverName, gold: pays.gold, at: deps.now() };
      } else { rec.open[job.id] = open; }
      var wrote = write(actor, rec, changes, admission);
      if (!wrote.ok) { return wrote; }
      line = over ? open.q.name + ' is done.' + (rewardWords(pays) ? ' You are given ' + rewardWords(pays) + '.' : '') : open.q.name + ': ' + now(open);
      deps.say(actor, line);
      return { ok: true, line: line, paid: over };
    }
    function now(open) {
      var s = open.q.steps[open.step];
      return stepWords(open.q, open.step) + (COUNTED.indexOf(s.do) >= 0 && s.count > 1 ? ' (' + open.have + ' of ' + s.count + ')' : '') + '.';
    }
    function stepOf(job) { return job.open.q.steps[job.open.step]; }

    /* The goods a "bring" step takes, out of what the person carries, or null when they are short. */
    function delivery(actor, job) {
      var s = stepOf(job);
      if (job.test) { return []; }
      if (s.written) {
        return job.open.wrote.every(function (w) { return deps.goods(actor, w.item) >= w.count; }) ?
          job.open.wrote.map(function (w) { return { item: w.item, count: -w.count }; }) : null;
      }
      return deps.goods(actor, s.item) >= s.count ? [{ item: s.item, count: -s.count }] : null;
    }

    /* E on an NPC: a talk or a send step ends there, and an NPC who is no trader takes what they were brought. */
    function press(actor, ref) {
      if (!active) { return; }
      var who = deps.descOf(ref);
      jobs(actor).forEach(function (job) {
        var s = stepOf(job);
        if ((s.do === 'talk' || s.do === 'send') && s.who === who) { act(actor, job, function () { return 'next'; }); return; }
        if (s.do !== 'bring' || deps.isTrader(who) || keeperOf(job.open.q, job.open.step).who !== who) { return; }
        var goods = delivery(actor, job);
        if (goods) { act(actor, job, function () { return 'next'; }, goods); }
        else { deps.say(actor, job.open.q.name + ': ' + now(job.open)); }
      });
    }
    function used(actor, itemDesc) {
      if (!active) { return; }
      jobs(actor).forEach(function (job) {
        var s = stepOf(job);
        if (s.do === 'use' && deps.same(s.item, itemDesc)) { act(actor, job, function () { return 'next'; }); }
      });
    }
    /* killers is who struck the blow and whoever of their party stands near. */
    function killed(killers, victim) {
      if (!active || !victim) { return; }
      killers.forEach(function (actor) {
        jobs(actor).forEach(function (job) {
          var s = stepOf(job);
          if (s.do !== 'kill' || s.by || !isCreature(s.match, victim.name, victim.family)) { return; }
          if (s.here && !atPlace(placeOf(job.open.q, job.open.step), victim.at, KILL_NEAR)) { return; }
          act(actor, job, function (open) { open.have++; return open.have >= s.count ? 'next' : 'more'; });
        });
      });
    }
    /*
      What a mage did, as mage-work.ts saw it, for the steps only their own work
      has. what is one of
        { do: 'write', what: 'tome' | 'scroll', item, count, spell, school, rank }
        { do: 'cast', spell, school, rank }
        { do: 'heal', who }
        { do: 'kill', creatures: ['wolf'], school | called }
    */
    function did(actor, what) {
      if (!active) { return; }
      jobs(actor).forEach(function (job) {
        var s = stepOf(job), count = 1;
        if (s.do !== what.do) { return; }
        if (s.do === 'write' || s.do === 'cast') {
          if (s.what !== what.what || !(s.spells ? s.spells.indexOf(what.spell) >= 0 : s.school === what.school && s.rank === what.rank)) { return; }
        }
        if (s.do === 'cast' && !atPlace(placeOf(job.open.q, job.open.step), deps.at(actor), REACH)) { return; }
        if (s.do === 'write') { count = Math.min(what.count, s.count - job.open.have); }
        if (s.do === 'heal' && job.open.healed && job.open.healed[what.who] > deps.now() - DAY) { return; }
        if (s.do === 'kill' && (!s.by || what.creatures.indexOf(s.creature) < 0 || !(s.by.called ? what.called : s.by.school === what.school))) { return; }
        act(actor, job, function (open) {
          if (s.do === 'write') { (open.wrote = open.wrote || []).push({ item: what.item, count: count }); }
          if (s.do === 'heal') { (open.healed = open.healed || {})[what.who] = deps.now(); }
          open.have += count;
          return open.have >= s.count ? 'next' : 'more';
        });
      });
    }
    function atPlace(place, at, reach) {
      if (!place || !at) { return false; }
      return at.cell === place.cell ? !deps.outdoors(at.cell) || apart(at.pos, place.pos) <= reach : deps.nameOfCell(at.cell) === place.name;
    }
    /* The steps nobody presses anything for: being somewhere, and time. */
    function tick(actor) {
      if (!active) { return; }
      jobs(actor).forEach(function (job) {
        var s = stepOf(job);
        if (s.do === 'wait' && (job.test || deps.now() >= job.open.until) || s.do === 'go' && atPlace(s, deps.at(actor), REACH)) {
          act(actor, job, function () { return 'next'; });
        }
      });
    }

    // What the account's other characters hold or wait on: a quest is one
    // person's, not one character's (#4843).
    function others(actor) {
      var out = { open: {}, cool: {}, left: {} }, kin = deps.kin(actor);
      for (var i = 0; i < kin.length; i++) {
        var rec = read(kin[i]);
        if (!rec) { return null; }
        Object.keys(rec.open).forEach(function (id) { out.open[id] = true; });
        Object.keys(rec.cool).forEach(function (id) {
          if (rec.cool[id] > (out.cool[id] || 0)) { out.cool[id] = rec.cool[id]; out.left[id] = rec.left[id] || 0; }
        });
      }
      return out;
    }
    function waitOf(rec, rest, id) {
      var mine = rec.cool[id] || 0, theirs = rest.cool[id] || 0, until = Math.max(mine, theirs);
      return { until: until > deps.now() ? until : 0, left: until > 0 && (mine >= theirs ? rec.left[id] : rest.left[id]) === until };
    }
    function offered(q) { return q.work ? !deps.off(q.id) : !deps.closed() && book.live(q); }
    /*
      The gold a day of mage work leaves this account: what its characters hold,
      and what they finished in the last day. Each job rests a day once it is
      paid, so a wait that is not from leaving one is a job paid today.
    */
    function workLeft(rec, rest) {
      return deps.work.reduce(function (left, q) {
        var wait = waitOf(rec, rest, q.id);
        return own(rec.open, q.id) || own(rest.open, q.id) || wait.until && !wait.left ? left - q.gold : left;
      }, WORK_GOLD);
    }

    /* The rows for one trader's panel (game/ui/thornswood-merchant.js). */
    function describe(actor, ref) {
      var who = deps.descOf(ref), rec = held(actor), rest = rec && others(actor), rows = [];
      if (!active || !rest) { return []; }
      var ready = deps.ready(actor);
      jobs(actor).forEach(function (job) {
        var q = job.open.q, s = stepOf(job), here = s.do === 'bring' && keeperOf(q, job.open.step).who === who;
        if (q.giver !== who && !here) { return; }
        var pays = job.test ? q : reward(job.id, job.open);
        rows.push(Object.assign(face(job.id, q, pays), { state: 'open', step: job.open.step + 1, steps: q.steps.length, now: now(job.open),
          waitUntil: s.do === 'wait' ? job.open.until : 0, left: false, waitMinutes: 0,
          canTake: false, canReturn: ready && here && !!delivery(actor, job), canAbandon: ready }));
      });
      book.all().concat(deps.work).forEach(function (q) {
        if (q.giver !== who || own(rec.open, q.id) || !offered(q)) { return; }
        var wait = waitOf(rec, rest, q.id), gate = deps.eligible(actor, q.gate), elsewhere = own(rest.open, q.id);
        var state = elsewhere ? 'unavailable' : wait.until ? 'cooldown' : !gate.ok ? 'locked' : q.work && workLeft(rec, rest) < q.gold ? 'unavailable' : 'available';
        rows.push(Object.assign(face(q.id, q, q), { state: state, step: 0, steps: q.steps.length, now: stepWords(q, 0) + '.',
          waitUntil: wait.until, left: wait.left, waitMinutes: wait.until ? Math.ceil((wait.until - deps.now()) / 60000) : 0,
          canTake: ready && state === 'available', canReturn: false, canAbandon: false }));
      });
      return rows;
    }
    function face(id, q, pays) {
      return { id: id, name: (id === 'test' ? 'Test: ' : '') + q.name, kind: 'written', does: kindOf(q), who: q.who || 'Anybody', check: q.text, text: q.text,
        locations: 'The ' + q.giverName, gold: pays.gold, items: pays.items.map(function (r) { return { name: r.name, count: r.count }; }), hours: q.hours,
        gives: givesFor(q), token: null };
    }

    function has(id) { return id === 'test' || /^w-\d+$/.test(String(id)) || deps.work.some(function (q) { return q.id === id; }); }
    function jobOf(actor, id) { return jobs(actor).filter(function (j) { return j.id === id; })[0] || null; }
    function perform(actor, verb, id, ref, admission) {
      if (!active || !deps.ready(actor)) { return { ok: false, why: 'unavailable' }; }
      var who = deps.descOf(ref), job = jobOf(actor, id);
      if (verb === 'take') {
        var q = find(id), rec = read(actor), rest = rec && others(actor);
        if (!rest) { return { ok: false, why: 'unread' }; }
        if (own(rec.open, id) || own(rest.open, id)) { return { ok: false, why: 'open' }; }
        if (!q || !offered(q)) { return { ok: false, why: 'retired' }; }
        if (q.giver !== who) { return { ok: false, why: 'role' }; }
        var wait = waitOf(rec, rest, id);
        if (wait.until) { return { ok: false, why: 'cooldown', waitMinutes: Math.ceil((wait.until - deps.now()) / 60000) }; }
        var gate = deps.eligible(actor, q.gate);
        if (!gate.ok) { return gate; }
        if (q.work && workLeft(rec, rest) < q.gold) { return { ok: false, why: 'allowance' }; }
        var taken = {};
        ['work', 'rev', 'name', 'text', 'giver', 'giverName', 'who', 'steps', 'gold', 'items', 'hours', 'map', 'compass'].forEach(function (k) { if (q[k] !== undefined) { taken[k] = q[k]; } });
        rec.open[id] = { q: copy(taken), step: 0, have: 0, until: 0 };
        begin(rec.open[id]);
        return write(actor, rec, [], admission);
      }
      if (!job) { return { ok: false, why: 'none' }; }
      if (verb === 'abandon') { return leave(actor, id, admission); }
      if (verb !== 'return') { return { ok: false, why: 'unknown' }; }
      if (stepOf(job).do !== 'bring' || keeperOf(job.open.q, job.open.step).who !== who) { return { ok: false, why: 'role' }; }
      var goods = delivery(actor, job);
      if (!goods) { return { ok: false, why: 'short-goods' }; }
      return act(actor, job, function () { return 'next'; }, goods, admission) || { ok: false, why: 'none' };
    }
    function leave(actor, id, admission) {
      if (id === 'test') { delete tests[actor]; return { ok: true, left: true }; }
      var rec = read(actor);
      if (!active || !rec || !own(rec.open, id)) { return { ok: false, why: 'none' }; }
      delete rec.open[id];
      var seconds = deps.leaveSeconds();
      if (seconds > 0) { rec.cool[id] = Math.max(rec.cool[id] || 0, deps.now() + seconds * 1000); rec.left[id] = rec.cool[id]; }
      var wrote = write(actor, rec, [], admission);
      return wrote.ok ? { ok: true, left: true } : wrote;
    }

    /* Where the step under way is, for its map and compass mark. */
    function target(actor, job) {
      var q = job.open.q, s = stepOf(job);
      if (s.mark === false) { return null; }
      if (s.do === 'go') { return deps.mark(actor, { cell: s.cell, position: s.pos }); }
      if (s.do === 'kill' || s.do === 'cast') { var p = placeOf(q, job.open.step); return p ? deps.mark(actor, { cell: p.cell, position: p.pos }) : null; }
      var ref = s.do === 'talk' || s.do === 'send' ? s.who : s.do === 'bring' ? keeperOf(q, job.open.step).who : '';
      var at = ref ? deps.locationOf(ref) : null;
      return at ? deps.mark(actor, at) : null;
    }
    /* The rows for the Quests tab (thornswood-menu-quests.js). */
    function activeView(actor) {
      var rec = held(actor);
      if (!active || !rec) { return []; }
      var rows = jobs(actor).map(function (job) {
        var q = job.open.q, s = stepOf(job), at = q.map || q.compass ? target(actor, job) : null, pays = job.test ? q : reward(job.id, job.open);
        return { id: job.id, title: (job.test ? 'Test: ' : '') + q.name, kind: kindOf(q), source: 'Guild', from: q.giverName, active: true, step: job.open.step + 1, check: q.text,
          progress: 'Step ' + (job.open.step + 1) + ' of ' + q.steps.length + ': ' + now(job.open), gold: pays.gold,
          items: pays.items.map(function (r) { return { name: r.name, count: r.count }; }), location: q.giverName,
          waitUntil: s.do === 'wait' ? job.open.until : 0, token: '', position: at && at.position, cell: at && at.cell, map: at && at.map,
          noMap: !q.map, noCompass: !q.compass, canLeave: true };
      });
      Object.keys(rec.cool).forEach(function (id) {
        var q = find(id);
        if (!q || rec.cool[id] <= deps.now() || own(rec.open, id)) { return; }
        rows.push({ id: id, title: q.name, kind: kindOf(q), source: 'Guild', from: q.giverName, active: false, check: q.text, progress: '', gold: q.gold,
          items: q.items.map(function (r) { return { name: r.name, count: r.count }; }), location: q.giverName, waitUntil: rec.cool[id], token: '', canLeave: false });
      });
      return rows;
    }
    function finishedView(actor) {
      var rec = held(actor);
      return active && rec ? recent(rec).map(function (id) {
        var d = rec.done[id];
        return { source: 'Guild', kind: 'Guild work', title: d.name, from: d.from, paid: d.gold, at: d.at, keptTo: d.at + KEPT_MS };
      }) : [];
    }
    /* Runs a quest on the staff member who is writing it, saved or not: nothing is taken and nothing is paid. */
    function test(actor, quest) {
      var why = wrongShape(quest), who = deps.identity(actor);
      if (why || !who) { return why || 'You cannot test a quest right now.'; }
      tests[actor] = { who: who, open: { q: copy(quest), step: 0, have: 0, until: 0 } };
      deps.say(actor, 'Test: ' + quest.name + '. ' + now(tests[actor].open));
      return '';
    }

    return { book: book, has: has, describe: describe, act: perform, abandon: leave, activeView: activeView, finishedView: finishedView, press: press, used: used, killed: killed, did: did, work: deps.work,
      tick: tick, test: test, testing: function (actor) { return jobOf(actor, 'test'); }, shutdown: function () { active = false; } };
  }

  g.__thornswoodWrittenQuestsCreate = { quests: createWrittenQuests, book: createBook };
  g.__thornswoodWrittenQuestsParts = { WORK_GOLD: WORK_GOLD, wrongShape: wrongShape, kindOf: kindOf, stepWords: stepWords, givesFor: givesFor, family: family, isCreature: isCreature, COUNCIL_OVER: COUNCIL_OVER };

  if (typeof mp === 'undefined' || !mp || typeof MERCHANT_TRADING === 'undefined') { return; }

  var NPC_NAMES = table('NPC_NAMES');

  /*
    What an item is worth in the game's own files: the gold in its record. The
    number stands in a different place in each kind of record (UESP, the plugin
    file format): byte 8 of a book's DATA, byte 12 of an arrow's, byte 40 of a
    torch's, in ENIT for food and potions, and first in DATA for the rest.
  */
  var VALUE_AT = { ALCH: ['ENIT', 0], BOOK: ['DATA', 8], AMMO: ['DATA', 12], LIGH: ['DATA', 40] }, valued = {};
  function recordOf(d) {
    var found = mp.lookupEspmRecordById(mp.getIdFromDesc(d));
    return found && found.record || null;
  }
  function value(d) {
    if (own(valued, d)) { return valued[d]; }
    var record = recordOf(d), at = record && (VALUE_AT[String(record.type)] || ['DATA', 0]);
    var field = at && (record.fields || []).filter(function (f) { return String(f.type) === at[0]; })[0], n = NaN;
    if (field && field.data && field.data.length >= at[1] + 4) { n = Buffer.from(field.data).readInt32LE(at[1]); }
    // An item nobody can read the worth of is one the Council looks at.
    valued[d] = Number.isFinite(n) && n >= 0 ? n : COUNCIL_OVER + 1;
    return valued[d];
  }

  function placed(id) {
    try {
      var at = mp.get(id, 'locationalData');
      return at && typeof at.cellOrWorldDesc === 'string' && point(at.pos) ? { cell: at.cellOrWorldDesc, pos: at.pos.slice() } : null;
    } catch (error) { return null; }
  }
  /*
    An NPC's name, by its record. The game's own files hold a number there and
    not a name, so the names come from the world's catalogue (Build-NpcNames.js)
    and, for one staff placed, from the list /spawn reads.
  */
  var spawnable = null;
  function fullName(baseDesc) {
    if (own(NPC_NAMES, baseDesc)) { return NPC_NAMES[baseDesc]; }
    if (!spawnable) {
      spawnable = {};
      var actors = table('ADMIN_ACTORS');
      Object.keys(actors).forEach(function (k) { spawnable[actors[k][1]] = actors[k][0]; });
    }
    return own(spawnable, baseDesc) ? spawnable[baseDesc] : '';
  }
  /* The name over somebody's head: a ferry driver is a Ferry Operator there. */
  var shown = null;
  function personName(ref, baseDesc) {
    if (!shown) {
      shown = {};
      NPC_POPULATION_DATA.keep.forEach(function (row) { if (row[13]) { shown[row[0]] = row[13]; } });
    }
    return own(shown, ref) ? shown[ref] : fullName(baseDesc);
  }

  /*
    THE CREATURES A KILL STEP CAN NAME: the ones the world keeps, so a quest
    never asks for something nobody can find. Each name is one choice, and a
    name others are built on (Bandit, Wolf, Draugr) is also "any" of them.
  */
  var creatures = null;
  function creatureList() {
    if (creatures) { return creatures; }
    var names = {};
    (NPC_POPULATION_DATA.keep || []).forEach(function (row) {
      if (row[6] !== 'enemy' && row[6] !== 'animal') { return; }
      var name = fullName(row[1]);
      if (!name) { return; }
      (names[name] = names[name] || { name: name, n: 0, families: {} }).n++;
      names[name].families[family(row[12])] = true;
    });
    creatures = [];
    Object.keys(names).sort().forEach(function (name) {
      var kin = Object.keys(names[name].families), others = [];
      if (kin.length === 1) {
        others = Object.keys(names).filter(function (n) { return n !== name && names[n].families[kin[0]] && isCreature({ any: name, family: kin[0] }, n, kin[0]); });
      }
      if (others.length) { creatures.push({ name: 'Any ' + name, match: { any: name, family: kin[0] } }); }
      creatures.push({ name: name, match: { name: name } });
    });
    return creatures;
  }

  try {
    if (g.__thornswoodWrittenQuests) { g.__thornswoodWrittenQuests.shutdown(); }
    if (g.__thornswoodWrittenTransactions) { g.__thornswoodWrittenTransactions.shutdown(); }
    mp.makeProperty(PROPERTY, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
    var transactions = g.__thornswoodWrittenTransactions = MERCHANT_TRADING.createQuestTransactions({ mp: mp, log: log, property: PROPERTY,
      withInventoryMutation: function (actor, change) {
        var merchants = g.__thornswoodMerchantTrade;
        return merchants ? merchants.withQuestInventoryMutation(actor, change) : { ok: false, why: 'unavailable' };
      } });
    var progression = g.__thornswoodProgression, character = g.__thornswoodCharacter;
    var eligibility = MERCHANT_TRADING.createQuestEligibility({ table: progression.TABLE, spellIds: progression.SPELL_IDS });
    var file = require('path').join((mp.getServerSettings() || {}).privDir || 'private', 'staff-quests.json');
    var book = createBook({ log: log, value: value,
      read: function () {
        try { return require('fs').readFileSync(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') { return null; } throw error; }
      },
      write: function (text) { mp.writeFileWhole(file, text); } });
    var guild = function () { return g.__thornswoodQuests; };
    var TRADERS = table('MERCHANT_TRADERS').byRef;

    var holders = null;
    /*
      WHO HOLDS EACH QUEST: { quest id: { character: step } }. Every character
      is read once, the first time staff open the page, and after that each
      change says so itself, here and from custom-quests.ts.
    */
    var noteHeld = function (actor, open, from) {
      if (!holders) { return; }
      Object.keys(holders).forEach(function (id) { if (holders[id][actor] && holders[id][actor].from === from) { delete holders[id][actor]; } });
      Object.keys(open || {}).forEach(function (id) {
        var job = open[id];
        (holders[id] = holders[id] || {})[actor] = { from: from, step: from === 'written' ? (job.step + 1) + ' of ' + job.q.steps.length : '' };
      });
    };
    var holdersOf = function (id) {
      if (!holders) {
        holders = {};
        Array.from(mp.getAllForms(0xff)).forEach(function (actor) {
          var pid = 0;
          try { pid = Number(mp.get(actor, 'profileId')) || 0; } catch (error) { return; /* a form that is no character */ }
          if (pid <= 0) { return; }
          [['written', PROPERTY], ['guild', 'thornswoodQuests']].forEach(function (kept) {
            var rec = mp.get(actor, kept[1]);
            if (plain(rec) && plain(rec.open)) { noteHeld(actor, rec.open, kept[0]); }
          });
        });
      }
      return Object.keys(holders[id] || {}).filter(function (actor) {
        try { return Number(mp.get(Number(actor), 'profileId')) > 0; } catch (error) { return false; /* the character is gone */ }
      }).map(function (actor) { return { name: g.__thornswoodStaff.nameOf(Number(actor)), step: holders[id][actor].step }; });
    };

    var quests = createWrittenQuests({
      book: book, log: log, goldDesc: g.__thornswoodDungeonLoot.GOLD_DESC,
      now: function () { return Date.now(); },
      load: function (actor) { return mp.get(actor, PROPERTY); },
      commit: transactions.commit, identity: transactions.identity,
      ready: function (actor) {
        var merchants = g.__thornswoodMerchantTrade;
        return transactions.available() && !!merchants && merchants.questReady(actor);
      },
      kin: function (actor) {
        var pid = Number(mp.get(actor, 'profileId')) || 0, all = pid > 0 && g.__thornswoodAccountProfiles ? g.__thornswoodAccountProfiles(pid) : null, out = [];
        (all || []).forEach(function (p) {
          (mp.getActorsByProfileId(Number(p) || 0) || []).forEach(function (a) { if (a !== actor && out.indexOf(a) < 0) { out.push(a); } });
        });
        return out;
      },
      eligible: function (actor, gate) {
        if (gate.open === true) { return { ok: true }; }
        return eligibility.check(gate, mp.get(actor, character.PROPERTY));
      },
      closed: function () { return !guild() || guild().isOff(''); },
      work: table('MAGE_WORK'),
      off: function (id) { return !guild() || guild().isOff(id); },
      worth: function (item) {
        var price = g.__thornswoodBooks && g.__thornswoodBooks.rewardPrice(item);
        if (!price) { log('there is no reward price for', item, 'so mage work pays nothing for it'); }
        return price ? price.gold : 0;
      },
      leaveSeconds: function () { return guild() ? guild().leaveSeconds() : 0; },
      descOf: function (id) { try { return mp.getDescFromId(id); } catch (error) { return ''; } },
      isTrader: function (d) { return own(TRADERS, d); },
      same: function (a, b) { return a === b || Number(mp.getIdFromDesc(a)) === Number(mp.getIdFromDesc(b)); },
      goods: function (actor, item) { return packCount(actor, item); },
      at: placed, outdoors: function (cell) { return WORLDSPACES.has(cell); },
      nameOfCell: function (cell) { return BUILDING_NAME[cell] || ''; },
      locationOf: function (d) {
        var id = Number(mp.getIdFromDesc(d)) || 0, at = id ? placed(id) : null;
        return at ? { cell: at.cell, position: at.pos } : null;
      },
      mark: function (actor, at) { return guild() ? guild().markAt(actor, at) : null; },
      say: function (actor, line) { notify(actor, line); say(actor, line); },
      changed: function (actor, open) {
        noteHeld(actor, open, 'written');
        if (character && character.writeState && character.stateOf) { character.writeState(actor, character.stateOf(actor), true); }
      }
    });
    quests.value = value;
    quests.creatures = creatureList;
    quests.recordOf = recordOf;
    quests.personName = personName;
    quests.holdersOf = holdersOf;
    quests.noteHeld = noteHeld;
    quests.placed = placed;
    quests.gate = function (gate) { return eligibility.validate(gate); };
    /* A creature that died, as a kill step reads it. */
    quests.victim = function (id) {
      try { return { name: fullName(mp.get(id, 'baseDesc')), family: family(raceEdidOf(id)), at: placed(id) }; } catch (error) { return null; }
    };
    /*
      A PARTY'S KILL IS EVERYBODY'S who is near (Patrick, 21 Dec 2026): who
      struck the blow, and the rest of their party within PARTY_NEAR of the body.
    */
    quests.near = function (killer, victim) {
      var out = [killer], social = g.__thornswoodSocial, body = placed(victim);
      var party = social && body ? social.partyOf(social.profileOf(killer)) : null;
      (party ? party.members : []).forEach(function (pid) {
        var actor = social.actorForProfile(pid), at = actor && actor !== killer ? placed(actor) : null;
        if (at && at.cell === body.cell && apart(at.pos, body.pos) <= PARTY_NEAR) { out.push(actor); }
      });
      return out;
    };
    g.__thornswoodWrittenQuests = quests;
    if (g.__thornswoodWrittenTimer) { clearInterval(g.__thornswoodWrittenTimer); }
    g.__thornswoodWrittenTimer = setInterval(guard('written quests', function () {
      (mp.get(0, 'onlinePlayers') || []).forEach(function (actor) { quests.tick(actor); });
    }), 2000);
  } catch (error) { log('the staff quests failed to start:', String(error && error.stack || error)); }
})();
// ==== end thornswood written quests ====
