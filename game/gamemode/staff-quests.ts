// ==== thornswood staff quests page ====
/*
  THE QUESTS PAGE AND ITS EDITOR (Esc, Staff, Content, Quests), for whoever
  has the Quests permission: Gamemasters and Loremasters among them (U23).

  The page lists every guild job: the ones in the game's files
  (custom-quests.ts), the deliveries traders ask for (MERCHANT_COMMISSION_ROWS)
  and the ones staff wrote (written-quests.ts). A job from the game's files can
  be turned off, and a kill job's pay changed; everything about a staff quest
  can be. A reward worth over 1,000 gold waits for a Council yes.

    /staffquests view                      the list
    /staffquests edit <"id">               one quest
    /staffquests find ["item" | "creature" | "place", "words"]
    /staffquests here                      the place the staff member stands
    /staffquests look                      the next NPC they press E on
    /staffquests test {quest}              run it on themselves: nothing taken, nothing paid
    /staffquests save {quest}
    /staffquests on [id, rev, true | false]
    /staffquests yes [id, rev]             the Council's yes
    /staffquests remove [id, rev]
    /staffquests pay [id, gold]            a kill job from the game's files
    /staffquests set ["leave", seconds] | ["mode", "new" | "live"] | ["all", "on" | "off"]
    /staffquests close
*/
(function () {
  'use strict';
  var g = globalThis;
  var parts = g.__thornswoodWrittenQuestsParts, guild = g.__thornswoodGuildTraders;
  var REWARDS = ['ALCH', 'AMMO', 'ARMO', 'BOOK', 'INGR', 'KEYM', 'LIGH', 'MISC', 'SCRL', 'SLGM', 'WEAP'];
  var USED = ['ALCH', 'INGR', 'BOOK'];

  function written() { return g.__thornswoodWrittenQuests; }
  function jobs() { return g.__thornswoodQuests; }
  function permit(pid) { var p = g.__thornswoodStaffPermissions; return !!p && p.allows(pid, 'quests', 'staff'); }
  function council(pid) { var p = g.__thornswoodStaffPermissions; return !!p && p.council(pid); }
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ------------------------------------------------------- who it is for --
  /* The choices for "For". The key says how the gate is written (quest-eligibility.js). */
  var TABLE = g.__thornswoodProgression.TABLE, GATES = [{ key: 'open', label: 'Anybody', ranks: [] }], RANKS = TABLE.ranks.slice();
  Object.keys(TABLE.classes).forEach(function (k) { GATES.push({ key: 'class:' + k, label: TABLE.classes[k].name, ranks: RANKS }); });
  Object.keys(TABLE.professions).forEach(function (k) {
    var row = TABLE.professions[k];
    // Master standing is a half's or a school's, never the profession's.
    GATES.push({ key: 'prof:' + k, label: row.name, ranks: RANKS.slice(0, 3) });
    Object.keys(row.halves || {}).forEach(function (h) { GATES.push({ key: 'half:' + k + ':' + h, label: row.halves[h], ranks: RANKS }); });
    if (k === 'mage') { TABLE.schools.forEach(function (s) { GATES.push({ key: 'school:' + s, label: 'Mage, ' + capital(s), ranks: RANKS }); }); }
  });
  function gateOf(key, rank) {
    var row = GATES.filter(function (x) { return x.key === key; })[0], p = String(key).split(':');
    if (!row || row.ranks.length && row.ranks.indexOf(rank) < 0) { return null; }
    var gate = p[0] === 'open' ? { open: true } : p[0] === 'class' ? { classKey: p[1], rank: rank } : p[0] === 'prof' ? { profession: p[1], rank: rank }
      : p[0] === 'half' ? { profession: p[1], half: p[2], rank: rank } : { profession: 'mage', school: p[1], rank: rank };
    return { gate: gate, who: p[0] === 'open' ? 'Anybody' : capital(rank) + ' ' + row.label };
  }
  function keyOf(gate) {
    return gate.open ? 'open' : gate.classKey ? 'class:' + gate.classKey : gate.school ? 'school:' + gate.school : gate.half ? 'half:' + gate.profession + ':' + gate.half : 'prof:' + gate.profession;
  }
  function whoOf(gate) { var made = gateOf(keyOf(gate), gate.rank); return made ? made.who : 'Anybody'; }

  // ------------------------------------------------------------ the list --
  /* The deliveries, as the traders' table has them. What each pays is the staff's price for the goods. */
  var DELIVERIES = table('MERCHANT_COMMISSION_ROWS').map(function (row) {
    return { id: row.id, name: row.name, text: row.text, giver: row.merchant.reference, who: whoOf(row.gate), gate: row.gate, hours: row.cooldownHours, goods: row.goods };
  });
  function deliveryPay(row) {
    var books = g.__thornswoodBooks, sum = 0;
    for (var i = 0; i < row.goods.length; i++) {
      var price = books && books.rewardPrice(row.goods[i].item);
      if (!price) { return null; }
      sum += price.gold * row.goods[i].count;
    }
    return sum;
  }
  function rows() {
    var out = [], w = written(), q = jobs();
    (w ? w.book.all() : []).forEach(function (row) {
      out.push({ id: row.id, name: row.name, giver: row.giver, by: row.giverName, kind: parts.kindOf(row), who: row.who, gold: row.gold, items: row.items.length,
        hours: row.hours, state: row.on === false ? 'off' : w.book.waits(row) ? 'waits' : 'on', own: true, rev: row.rev });
    });
    (q ? q.catalogue() : []).forEach(function (row) {
      out.push({ id: row.id, name: row.name, giver: row.giver, by: guild.label(row.giver), kind: row.kind, who: row.who, gold: row.gold, items: 0, hours: row.hours, state: row.off ? 'off' : 'on' });
    });
    (w ? w.work : []).forEach(function (row) {
      out.push({ id: row.id, name: row.name, giver: row.giver, by: row.giverName, kind: 'magic', who: row.who, gold: row.gold, items: 0, hours: row.hours, state: q && q.isJobOff(row.id) ? 'off' : 'on' });
    });
    DELIVERIES.forEach(function (row) {
      out.push({ id: row.id, name: row.name, giver: row.giver, by: guild.label(row.giver), kind: 'bring', who: row.who, gold: deliveryPay(row), items: 0, hours: row.hours,
        state: q && q.isJobOff(row.id) ? 'off' : 'on' });
    });
    return out;
  }

  /* One quest, whole, for the editor. */
  function open(id) {
    var w = written(), own = w && w.book.get(id);
    if (own) {
      var full = JSON.parse(JSON.stringify(own));
      full.own = true; full.gateKey = keyOf(own.gate); full.rank = own.gate.rank || ''; full.waits = w.book.waits(own);
      full.holders = w.holdersOf(id);
      delete full.yes; delete full.liveRev;
      return full;
    }
    var q = jobs(), work = (w ? w.work : []).filter(function (r) { return r.id === id; })[0];
    // A trader's work for a mage (#10545): its steps are its own kinds, so the page is sent their words.
    if (work) {
      return { id: id, own: false, name: work.name, text: work.text, giver: work.giver, giverName: work.giverName, gateKey: keyOf(work.gate), rank: work.gate.rank, gold: work.gold, pay: null,
        more: parts.givesFor(work), hours: work.hours, on: !(q && q.isJobOff(id)), kind: 'magic', steps: [], does: work.steps.map(function (s, i) { return parts.stepWords(work, i); }),
        items: [], map: true, compass: true, holders: w.holdersOf(id) };
    }
    var row = (q ? q.catalogue() : []).filter(function (r) { return r.id === id; })[0], delivery = row ? null : DELIVERIES.filter(function (r) { return r.id === id; })[0];
    if (!row && !delivery) { return null; }
    var from = row || delivery;
    return { id: id, own: false, name: from.name, text: from.text, giver: from.giver, giverName: guild.label(from.giver), gateKey: keyOf(from.gate), rank: from.gate.rank || '',
      gold: row ? row.gold : deliveryPay(delivery), pay: row ? row.pay : null, hours: from.hours, on: !(q && q.isJobOff(id)), kind: row ? row.kind : 'bring',
      steps: delivery ? delivery.goods.map(function (part) {
        var price = g.__thornswoodBooks && g.__thornswoodBooks.rewardPrice(part.item);
        return { do: 'bring', item: part.item, name: price ? price.name : part.item, count: part.count };
      }) : [], items: [], map: true, compass: true, holders: row && w ? w.holdersOf(id) : [] };
  }

  function describe(viewer) {
    var q = jobs(), set = q ? q.staffSettings() : { leaveSeconds: 0, mode: 'new', on: true }, w = written();
    var view = { council: council(viewer.pid), leave: set.leaveSeconds, mode: set.mode, on: set.on, rows: rows(), broken: w ? w.book.error() : 'The staff quests are not running.',
      traders: guild.order.map(function (ref) { return { ref: ref, label: guild.label(ref) }; }), gates: GATES, testing: !!(w && w.testing(viewer.actor)) };
    if (viewer.ask.id) { view.quest = open(viewer.ask.id); }
    return view;
  }
  var page = g.__thornswoodStaffPage({ property: 'thornswoodStaffQuests', api: 'setStaffQuests', describe: describe, allowed: permit });

  // ------------------------------------------------ what the editor picks --
  function find(what, text) {
    var look = g.__thornswoodLookups, q = String(text || '').trim().slice(0, 60), out = [];
    if (!q || !look) { return { what: what, q: q, rows: [] }; }
    if (what === 'item') { out = look.searchThings(q).map(function (hit) { return { id: hit.desc, name: hit.name }; }); }
    if (what === 'place') { out = look.searchPlaces(q).map(function (hit) { return { id: hit.key, name: hit.name }; }); }
    if (what === 'creature') {
      out = written().creatures().filter(function (c) { return c.name.toLowerCase().indexOf(q.toLowerCase()) >= 0; }).map(function (c) { return { id: c.name, name: c.name }; });
    }
    return { what: what, q: q, rows: out.slice(0, 12) };
  }
  function itemOf(d, types) {
    var hit = typeof d === 'string' && d ? g.__thornswoodLookups.searchThings(d).filter(function (h) { return h.desc === d; })[0] : null;
    var record = hit && written().recordOf(hit.desc);
    return record && types.indexOf(String(record.type)) >= 0 ? hit : null;
  }
  function personOf(ref) {
    if (guild.row(ref)) { return { who: ref, name: 'the ' + guild.label(ref) }; }
    var id = typeof ref === 'string' && ref ? Number(mp.getIdFromDesc(ref)) || 0 : 0;
    try {
      if (!id || Number(mp.get(id, 'profileId')) > 0) { return null; }
      var name = written().personName(ref, mp.get(id, 'baseDesc'));
      return name ? { who: ref, name: name } : null;
    } catch (error) { return null; /* it is not in the world any more */ }
  }
  /* The marked spot where a staff member stands, named after the building or the town by it. */
  function here(actor) {
    var at = written().placed(actor);
    if (!at) { return null; }
    var name = BUILDING_NAME[at.cell] || '', map = !name && g.__thornswoodMapLocation(at.cell, at.pos);
    if (!name) {
      var near = (map && map.landmarks || []).slice().sort(function (a, b) {
        return Math.hypot(a.pos[0] - at.pos[0], a.pos[1] - at.pos[1]) - Math.hypot(b.pos[0] - at.pos[0], b.pos[1] - at.pos[1]);
      })[0];
      name = near ? 'the marked place near ' + near.name : 'the marked place';
    }
    return { name: name, cell: at.cell, pos: at.pos.map(function (v) { return Math.round(v); }) };
  }

  /* The quest the page sent, with every name read again from what it points at. { quest } or { why }. */
  function made(ask) {
    if (!ask || typeof ask !== 'object' || Array.isArray(ask) || !Array.isArray(ask.steps) || !Array.isArray(ask.items) || ask.steps.length > 40 || ask.items.length > 40) {
      return { why: 'That could not be read. Nothing changed.' };
    }
    var gate = gateOf(ask.gateKey, ask.rank);
    if (!gate) { return { why: 'Choose who it is for.' }; }
    var q = { id: ask.id || '', rev: ask.rev, name: String(ask.name || ''), text: String(ask.text || ''), giver: guild.row(ask.giver) ? ask.giver : '', giverName: guild.label(ask.giver),
      gate: gate.gate, who: gate.who, gold: ask.gold, hours: ask.hours, map: ask.map !== false, compass: ask.compass !== false, on: ask.on !== false, steps: [], items: [] };
    for (var i = 0; i < ask.steps.length; i++) {
      var s = ask.steps[i] || {}, step = { do: s.do, mark: s.mark !== false }, n = 'Step ' + (i + 1) + ': ', hit;
      if (s.do === 'talk' || s.do === 'send') { hit = personOf(s.who); if (hit) { step.who = hit.who; step.name = hit.name; } }
      if (s.do === 'bring' || s.do === 'use') {
        hit = itemOf(s.item, s.do === 'use' ? USED : REWARDS);
        if (!hit) { return { why: n + (s.do === 'use' ? 'choose food, a potion, an ingredient or a book from the list.' : 'choose the item from the list.') }; }
        step.item = hit.desc; step.name = hit.name;
        if (s.do === 'bring') { step.count = s.count; }
      }
      if (s.do === 'kill') {
        hit = written().creatures().filter(function (c) { return c.name === s.name; })[0];
        if (!hit) { return { why: n + 'choose the creature from the list.' }; }
        step.name = hit.name; step.match = hit.match; step.count = s.count; step.here = s.here === true;
      }
      if (s.do === 'go') {
        var at = s.key ? g.__thornswoodLookups.findPlace(s.key).where : s;
        if (!at || s.key && !at.pos) { return { why: n + 'choose the place from the list.' }; }
        step.name = String(s.name || ''); step.cell = s.key ? at.desc : at.cell; step.pos = (at.pos || []).slice();
        if (!step.cell || !Number(mp.getIdFromDesc(String(step.cell)))) { return { why: n + 'that place is not in the world.' }; }
      }
      if (s.do === 'wait') { step.minutes = s.minutes; }
      q.steps.push(step);
    }
    for (var r = 0; r < ask.items.length; r++) {
      var item = itemOf(ask.items[r] && ask.items[r].item, REWARDS);
      if (!item || Number(mp.getIdFromDesc(item.desc)) === 15) { return { why: 'Choose each reward item from the list.' }; }
      q.items.push({ item: item.desc, name: item.name, count: ask.items[r].count });
    }
    var why = parts.wrongShape(q);
    return why ? { why: why } : { quest: q };
  }

  // -------------------------------------------------------- pick by looking --
  var looking = {};
  /* E on something. True when it was a staff member picking an NPC, and the press ends there. */
  function press(actor, ref) {
    var pick = looking[actor], w = written();
    if (!pick) { if (w) { w.press(actor, ref); } return false; }
    var who = '';
    try { who = mp.getDescFromId(ref); } catch (error) { who = ''; }
    var hit = w && personOf(who);
    if (!hit) { return false; }
    delete looking[actor];
    if (!permit(pick.pid) || Number(mp.get(actor, 'profileId')) !== pick.pid) { return false; }
    page.open(actor, pick.pid, pick.ask);
    page.show(actor, '', true, { picked: { ref: hit.who, name: hit.name, trader: !!guild.row(hit.who) } });
    return true;
  }

  function note(pid, actor, text, id) { g.__thornswoodStaff.record('quest', pid, g.__thornswoodStaff.nameOf(actor), 0, '', text, 0, { from: 'game', quest: id || '' }); }

  function command(cmd, word, list, pid, actor) {
    if (word !== '/staffquests') { return false; }
    var staff = g.__thornswoodStaff, verb = String(list[1] || 'view');
    if (verb === 'close') { page.close(actor); return true; }
    var refused = staff.authorizeTool(cmd, pid, actor, 'staff');
    if (refused) { staff.tell(pid, refused); return true; }
    var w = written(), q = jobs(), held = page.viewer(actor), ask = g.__thornswoodStaffPayload(cmd, word, verb), done = null, said = '', extra = {};
    if (!w || !q) { staff.tell(pid, 'The quests are not running.'); return true; }
    var viewer = page.open(actor, pid, held && held.pid === pid ? held.ask : {}), yes = council(pid);
    delete looking[actor];

    if (verb === 'edit') { viewer.ask = { id: typeof ask === 'string' ? ask : '' }; }
    if (verb === 'find' && Array.isArray(ask)) { page.answer(actor, { found: find(ask[0], ask[1]) }); return true; }
    if (verb === 'here') { page.answer(actor, { here: here(actor) }); return true; }
    if (verb === 'look') {
      looking[actor] = { pid: pid, ask: viewer.ask };
      staff.tell(pid, 'Press E on the NPC.');
      page.close(actor);
      return true;
    }
    if (verb === 'test' || verb === 'save') {
      done = made(ask);
      if (done.why) { done = { ok: false, why: done.why }; }
      else if (verb === 'test') { var not = w.test(actor, done.quest); done = { ok: !not, why: not }; said = 'The test has started.'; extra.tested = !not; }
      else {
        done = w.book.save(done.quest, yes, q.staffSettings().mode === 'live');
        if (done.ok) {
          said = done.waits ? 'Saved. It is worth over 1,000 gold, so it waits for a Council yes.' : 'Saved.';
          viewer.ask = { id: done.quest.id }; extra.saved = done.quest.id;
          note(pid, actor, (done.was ? 'Changed ' : 'Wrote ') + done.quest.name + ' (' + done.quest.id + '), ' + done.quest.giverName + ', ' + done.quest.gold + ' gold' +
            done.quest.items.map(function (r) { return ', ' + r.count + ' ' + r.name; }).join('') + (done.waits ? '; waits for the Council' : ''), done.quest.id);
        }
      }
    }
    if ((verb === 'on' || verb === 'yes' || verb === 'remove') && Array.isArray(ask)) {
      var row = w.book.get(ask[0]);
      if (verb === 'on' && !row) {
        done = open(ask[0]) ? q.changeSettings(['job', String(ask[0]), ask[2] ? 'on' : 'off'], yes) : { ok: false, why: 'That quest is not on the list.' };
        if (done.ok) { note(pid, actor, open(ask[0]).name + (ask[2] ? ' turned on' : ' turned off'), ask[0]); }
      } else if (verb === 'on') {
        done = w.book.turn(ask[0], ask[1], !!ask[2]);
        if (done.ok) { note(pid, actor, row.name + (ask[2] ? ' turned on' : ' turned off'), ask[0]); }
      } else if (verb === 'yes') {
        done = yes ? w.book.yes(ask[0], ask[1]) : { ok: false, why: 'Only the Council says yes to that.' };
        if (done.ok) { said = row.name + ' may go live.'; note(pid, actor, 'Council yes to ' + row.name + ', worth ' + w.book.worth(row) + ' gold', ask[0]); }
      } else {
        done = w.book.remove(ask[0], ask[1]);
        if (done.ok) { said = row.name + ' is deleted. Whoever took it can finish it.'; viewer.ask = {}; extra.removed = true; note(pid, actor, 'Deleted ' + row.name, ask[0]); }
      }
    }
    if (verb === 'pay' && Array.isArray(ask)) {
      done = q.changeSettings(['pay', String(ask[0]), String(ask[1]), q.staffSettings().mode], yes);
      if (done.ok) { said = 'Saved.'; note(pid, actor, open(ask[0]).name + ' pays ' + ask[1] + ' gold', ask[0]); }
    }
    if (verb === 'set' && Array.isArray(ask) && ['leave', 'mode', 'all'].indexOf(ask[0]) >= 0) {
      done = q.changeSettings([ask[0], String(ask[1])], yes);
      if (done.ok) {
        said = ask[0] === 'leave' ? 'Saved.' : '';
        note(pid, actor, ask[0] === 'leave' ? 'Wait after leaving work ' + Math.floor(ask[1] / 3600) + ' h ' + Math.floor(ask[1] / 60) % 60 + ' min'
          : ask[0] === 'mode' ? 'Kill rewards: ' + (ask[1] === 'live' ? 'everyone, live' : 'new takers only') : 'Guild quests ' + ask[1], '');
      }
    }
    page.show(actor, done && !done.ok ? done.why : said, !done || done.ok, extra);
    return true;
  }

  g.__thornswoodStaffQuests = {
    press: press, command: command, describe: describe, page: page,
    count: function () { return rows().length; },
    /* One trader's quests, for its card on the Merchant's Guild page. */
    of: function (ref) {
      return rows().filter(function (r) { return r.giver === ref; }).map(function (r) { return { id: r.id, name: r.name, kind: r.kind, gold: r.gold, items: r.items, state: r.state }; });
    }
  };
  g.__thornswoodCommandTools.register('staff-quests', { command: command,
    help: [{ word: '/staffquests', page: true, role: 'staff', syntax: '/staffquests view', text: 'The Quests page in Esc: every guild quest, and the editor for the ones staff write.' }] });
})();
// ==== end thornswood staff quests page ====
