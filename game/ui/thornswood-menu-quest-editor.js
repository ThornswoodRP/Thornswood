'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Content, Quests: every guild job, and the editor for the ones staff
  write. The server's half is game/gamemode/staff-quests.ts, whose view this
  draws. A quest being written is a draft here until Save; the server checks it
  and answers with why when it is not a quest yet.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;
  var TAB = 'staff-quests';
  var DOES = [['talk', 'Talk to'], ['bring', 'Bring'], ['go', 'Go to'], ['kill', 'Kill'], ['send', 'Send to another NPC'], ['use', 'Use an item'], ['wait', 'Wait a time']];
  var data = null, filter = 'all', words = '', wait = null;
  // The quest on the page: a copy of the server's, or a new one. fresh is it as it came, to tell a change by.
  var quest = null, fresh = '', asked = '', looking = null;

  function send(verb, what) { net('/staffquests ' + verb + (what === undefined ? '' : ' ' + JSON.stringify(what))); }
  function said(text, kind) { S.status = text || ''; S.statusKind = kind || ''; K.drawFoot(); }
  function again() { K.draw(true); }
  function changed() { return !!quest && JSON.stringify(quest) !== fresh; }
  function show(q) { quest = q ? JSON.parse(JSON.stringify(q)) : null; fresh = quest ? JSON.stringify(quest) : ''; }
  function whole(text) { return /^\d{1,7}$/.test(String(text).trim()) ? Number(text) : -1; }

  function start(from) {
    asked = '';
    show({ id: '', rev: 0, own: true, name: '', text: '', giver: '', gateKey: 'open', rank: '', steps: [], gold: 0, items: [], hours: 24, map: true, compass: true, on: true, holders: [] });
    if (from) {
      ['name', 'text', 'giver', 'gateKey', 'rank', 'gold', 'hours', 'steps', 'items'].forEach(function (k) { quest[k] = JSON.parse(JSON.stringify(from[k])); });
      quest.gold = Number(quest.gold) || 0;
    }
    again();
  }
  function edit(id) { asked = id; send('edit', id); }
  function back() { K.whenLeave(function () { asked = ''; show(null); send('edit', ''); again(); }); }

  // ------------------------------------------------------------ the list --
  function duration(label, seconds, set) {
    var box = el('input');
    box.type = 'text'; box.value = seconds; box.style.width = '64px'; box.placeholder = '0:00'; box.setAttribute('aria-label', label);
    box.oninput = function () { set(box.value); };
    return box;
  }
  function clockOf(seconds) { return Math.floor(seconds / 3600) + ':' + ('0' + Math.floor(seconds / 60) % 60).slice(-2); }
  /* The seconds in an "h:mm", or -1. */
  function secondsOf(text) {
    var m = /^(\d{1,3}):([0-5]\d)$/.exec(String(text).trim());
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : -1;
  }
  function kindTag(kind) { return K.dot(kind === 'kill' ? 'violet' : 'blue', kind); }
  function pays(q) {
    return q.gold === null ? el('span', 'bad', 'No pay set') : (q.gold || !q.items ? K.number(q.gold) : '') + (q.items ? (q.gold ? ' and ' : '') + q.items + (q.items === 1 ? ' item' : ' items') : '');
  }
  function count(key) { return data.rows.filter(function (q) { return fits(q, key); }).length; }
  function fits(q, key) {
    return key === 'all' || (key === 'off' ? q.state === 'off' : key === 'waits' ? q.state === 'waits' : key === 'own' ? q.own : q.kind === key);
  }
  function list() {
    var showing = wait === null ? clockOf(data.leave) : wait;
    var rewards = K.box('card quest-rules', [K.line(el('span', '', 'Kill rewards'),
      K.chips([['new', 'New takers only'], ['live', 'Everyone, live']], data.mode, function (m) { if (m !== data.mode) send('set', ['mode', m]); }), null,
      el('span', '', 'Wait after leaving work'), duration('Wait after leaving work', showing, function (v) { wait = v; }), el('span', 'faint', 'Hours:minutes'),
      K.press('Save', function () {
        var seconds = secondsOf(wait === null ? showing : wait);
        if (seconds < 0 || seconds > 604800) return said('Write the wait as hours:minutes, up to 168:00.', 'no');
        wait = null; send('set', ['leave', seconds]);
      }))]);
    var kinds = [['all', 'All'], ['kill', 'Kill'], ['bring', 'Bring'], ['magic', 'Magic'], ['own', 'Written by staff'], ['waits', 'Waits for Council'], ['off', 'Off']];
    var chips = K.chips(kinds.filter(function (k) { return ['magic', 'own', 'waits'].indexOf(k[0]) < 0 || count(k[0]); }).map(function (k) { return [k[0], k[1] + ', ' + count(k[0])]; }), filter,
      function (key) { filter = key; again(); });
    var q = words.trim().toLowerCase();
    var rows = data.rows.filter(function (r) { return fits(r, filter) && (!q || [r.name, r.by, r.who].join(' ').toLowerCase().indexOf(q) >= 0); });
    K.show(rewards,
      K.line(chips, null, K.search('Find a quest', words, function (t) { words = t; again(); }), K.toggle('Guild quests on', data.on, function (on) { send('set', ['all', on ? 'on' : 'off']); }),
        el('span', 'dim', data.on ? 'Guild quests on' : 'Guild quests off'), K.press('New quest', function () { start(null); }, 'primary')),
      data.broken ? el('div', 'said no', data.broken) : '',
      rows.length ? K.table(['Quest', 'Given by', 'Kind', 'For', 'Pays', 'Again after', {end: true}], rows.map(function (r) {
        return {pick: function () { edit(r.id); }, cells: [[r.name, r.state === 'off' ? K.dot('bad', 'Off') : r.state === 'waits' ? K.dot('gold', 'Waits for Council') : ''],
          el('span', 'dim', r.by), kindTag(r.kind), el('span', 'dim', r.who), pays(r), el('span', 'dim', r.hours ? r.hours + ' h' : ''), K.press('Edit', function () { edit(r.id); })]};
      })) : K.none('No quest here'));
  }

  // ---------------------------------------------------------- the editor --
  function textBox(label, value, max, set, tag) {
    var b = el(tag || 'input');
    if (!tag) b.type = 'text';
    b.value = value; b.maxLength = max; b.setAttribute('aria-label', label); b.style.width = '100%';
    b.oninput = function () { set(b.value); wake(); };
    return b;
  }
  function numberBox(label, value, set, wide) {
    var b = el('input');
    b.type = 'text'; b.inputMode = 'numeric'; b.value = value < 0 ? '' : String(value); b.style.width = (wide || 54) + 'px'; b.setAttribute('aria-label', label);
    b.oninput = function () { set(whole(b.value)); wake(); };
    return b;
  }
  var saveButton = null;
  function wake() { if (saveButton) saveButton.disabled = !changed(); }

  function look(what) {
    looking = what;
    send('look');
    K.close('');
  }
  function who(step, i) {
    var known = data.traders.some(function (t) { return t.ref === step.who; });
    var rows = data.traders.map(function (t) { return [t.ref, t.label]; });
    if (step.who && !known) rows.unshift([step.who, step.name]);
    return [K.pickList('Who, step ' + (i + 1), rows, step.who, function (ref) { step.who = ref; step.name = rows.filter(function (r) { return r[0] === ref; })[0][1]; again(); }), ' ',
      K.press('Pick by looking', function () { look({ step: i }); })];
  }
  function finder(label, what, step, take) {
    return K.finder(label, {words: step.name, ask: function (q) { send('find', [what, q]); }, pick: function (row) { take(row); again(); }});
  }
  function what(step, i) {
    var n = 'step ' + (i + 1);
    if (step.do === 'talk' || step.do === 'send') return who(step, i);
    if (step.do === 'bring' || step.do === 'use') {
      var parts = [finder('Item, ' + n, 'item', step, function (row) { step.item = row.id; step.name = row.name; })];
      if (step.do === 'bring') parts.push(' \u00d7 ', numberBox('How many, ' + n, step.count, function (v) { step.count = v; }));
      return parts;
    }
    if (step.do === 'kill') {
      var place = quest.steps.slice(0, i).filter(function (s) { return s.do === 'go' && s.name; }).pop();
      return [finder('Creature, ' + n, 'creature', step, function (row) { step.name = row.name; }), ' \u00d7 ', numberBox('How many, ' + n, step.count, function (v) { step.count = v; }),
        place ? [' ', K.pickList('Where, ' + n, [['', 'anywhere'], ['here', 'at ' + place.name]], step.here ? 'here' : '', function (v) { step.here = v === 'here'; again(); })] : ''];
    }
    if (step.do === 'go') {
      return [finder('Place, ' + n, 'place', step, function (row) { step.name = row.name; step.key = row.id; delete step.cell; delete step.pos; }), ' ',
        K.press('Where I stand', function () { looking = { here: i }; send('here'); })];
    }
    return [duration('Wait, ' + n, step.time !== undefined ? step.time : clockOf(step.minutes * 60), function (v) {
      step.time = v; step.minutes = Math.floor(secondsOf(v) / 60); wake();
    }), ' ', el('span', 'faint', 'Hours:minutes')];
  }
  var BLANK = { talk: {who: '', name: ''}, send: {who: '', name: ''}, bring: {item: '', name: '', count: 1}, use: {item: '', name: ''}, kill: {name: '', count: 1, here: false}, go: {name: ''}, wait: {minutes: 60} };
  function blank(does) { var s = JSON.parse(JSON.stringify(BLANK[does])); s.do = does; s.mark = true; return s; }
  function stepRow(step, i) {
    var row = el('div', 'quest-step');
    row.appendChild(el('span', 'quest-nth', String(i + 1)));
    row.appendChild(K.pickList('Step ' + (i + 1), DOES, step.do, function (does) { quest.steps[i] = blank(does); again(); }));
    row.appendChild(K.box('quest-what', what(step, i)));
    if (['use', 'wait'].indexOf(step.do) < 0) {
      var mark = el('button', 'chip' + (step.mark !== false ? ' on' : ''), 'marker');
      mark.setAttribute('aria-pressed', step.mark !== false ? 'true' : 'false'); mark.setAttribute('aria-label', 'Marker, step ' + (i + 1));
      mark.onclick = function () { step.mark = step.mark === false; again(); };
      row.appendChild(mark);
    }
    if (i) row.appendChild(named(K.press('\u2191', function () { quest.steps.splice(i - 1, 0, quest.steps.splice(i, 1)[0]); again(); }), 'Move step ' + (i + 1) + ' up'));
    row.appendChild(named(K.press('\u00d7', function () { quest.steps.splice(i, 1); again(); }, 'bad'), 'Remove step ' + (i + 1)));
    return row;
  }
  function named(b, label) { b.setAttribute('aria-label', label); return b; }
  function fields(rows) {
    var t = el('table', 'quest-fields');
    rows.forEach(function (r) { var tr = el('tr'); tr.appendChild(el('td', '', r[0])); tr.appendChild(K.box('', r[1], 'td')); t.appendChild(tr); });
    return t;
  }

  function sent() {
    var q = JSON.parse(JSON.stringify(quest));
    ['own', 'holders', 'waits', 'giverName', 'who', 'gate', 'kind', 'pay'].forEach(function (k) { delete q[k]; });
    q.steps.forEach(function (s) { delete s.time; delete s.match; });
    return q;
  }
  function taken(q) {
    return [K.heading('Taken now'), q.holders.length ? K.table(['Who', 'Step'], q.holders.map(function (h) { return [h.name, h.step || 'Under way']; })) : K.none('Nobody')];
  }
  function editor() {
    var gate = data.gates.filter(function (g) { return g.key === quest.gateKey; })[0] || data.gates[0];
    saveButton = K.press('Save', function () { send('save', sent()); }, 'primary');
    saveButton.disabled = !changed();
    var old = !!quest.id;
    K.show(K.line(K.press('\u2039 Quests', back), el('span', 'quest-name', quest.name || 'New quest'),
      quest.waits ? K.dot('gold', 'Waits for Council') : '', quest.waits && data.council && !changed() ? K.press('Council yes', function () { send('yes', [quest.id, quest.rev]); }, 'primary') : '', null,
      old ? [el('span', 'dim', quest.on ? 'Offered' : 'Off'), K.toggle('Offered', quest.on, function (on) {
        if (changed()) return said('Save the quest first.', 'no');
        send('on', [quest.id, quest.rev, on]);
      }), K.twice('Delete', 'Press again to delete', function () { send('remove', [quest.id, quest.rev]); })] : '',
      K.press('Test it on me', function () { send('test', sent()); }), saveButton),
    K.beside({wide: 1.5, parts: [
      fields([['Name', textBox('Name', quest.name, 60, function (v) { quest.name = v; })], ['Text', textBox('Text', quest.text, 600, function (v) { quest.text = v; }, 'textarea')],
        ['Given by', [K.pickList('Choose a trader', data.traders.map(function (t) { return [t.ref, t.label]; }), quest.giver, function (ref) { quest.giver = ref; again(); }), ' ',
          K.press('Pick by looking', function () { look({ giver: true }); })]],
        ['For', [K.pickList('For', data.gates.map(function (g) { return [g.key, g.label]; }), quest.gateKey, function (key) {
          quest.gateKey = key;
          var ranks = data.gates.filter(function (g) { return g.key === key; })[0].ranks;
          quest.rank = ranks.length ? ranks.indexOf(quest.rank) >= 0 ? quest.rank : ranks[0] : '';
          again();
        }), ' ', gate.ranks.length ? K.pickList('Standing', gate.ranks.map(function (r) { return [r, r === 'master' ? 'Master' : K.cap(r) + ' and up']; }), quest.rank, function (r) { quest.rank = r; again(); }) : '']]]),
      K.heading('Steps'), quest.steps.map(stepRow),
      K.line(K.press('Add a step', function () { quest.steps.push(blank(quest.steps.length ? 'talk' : 'go')); again(); }))
    ]}, [
      K.heading('Reward'),
      K.pairs([['Gold', [numberBox('Gold', quest.gold, function (v) { quest.gold = v; }, 74), ' ', el('span', 'dim', 'made new')]],
        ['Items', [quest.items.map(function (r, i) {
          return K.box('quest-reward', [r.name, ' \u00d7 ', numberBox(r.name + ' how many', r.count, function (v) { r.count = v; }), ' ',
            named(K.press('\u00d7', function () { quest.items.splice(i, 1); again(); }, 'bad'), 'Remove ' + r.name)]);
        }), K.finder('Add an item', {clear: true, ask: function (q) { send('find', ['item', q]); }, pick: function (row) {
          if (!quest.items.some(function (r) { return r.item === row.id; })) quest.items.push({ item: row.id, name: row.name, count: 1 });
          again();
        }})]],
        ['Again after', [numberBox('Again after, hours', quest.hours, function (v) { quest.hours = v; }), ' ', el('span', 'faint', 'hours')]]]),
      K.heading('Shows in'),
      K.pairs([['Map marker', K.toggle('Map marker', quest.map, function (on) { quest.map = on; again(); })], ['Compass', K.toggle('Compass', quest.compass, function (on) { quest.compass = on; again(); })]]),
      taken(quest)
    ]));
  }
  /* A job from the game's files: read, turned off, and a kill job's pay changed. */
  function fixed() {
    var gold = quest.gold, gate = data.gates.filter(function (g) { return g.key === quest.gateKey; })[0];
    K.show(K.line(K.press('\u2039 Quests', back), el('span', 'quest-name', quest.name), null,
      el('span', 'dim', quest.on ? 'Offered' : 'Off'), K.toggle('Offered', quest.on, function (on) { send('on', [quest.id, 0, on]); }),
      K.press('Copy to a new quest', function () { start(quest); })),
    K.beside({wide: 1.5, parts: [
      fields([['Text', quest.text], ['Given by', quest.giverName], ['For', (gate ? gate.label : '') + (quest.rank ? ', ' + (quest.rank === 'master' ? 'Master' : K.cap(quest.rank) + ' and up') : '')]]),
      quest.steps.length || quest.does ? [K.heading('Steps'), (quest.does || quest.steps.map(function (s) { return 'Bring ' + K.number(s.count) + ' ' + s.name; })).map(function (words, i) {
        return K.box('quest-step', [el('span', 'quest-nth', String(i + 1)), words]);
      })] : ''
    ]}, [
      K.heading('Reward'),
      K.pairs([['Gold', quest.pay ? [numberBox('Gold', gold, function (v) { gold = v; }, 74), ' ', K.press('Save', function () {
        if (gold < quest.pay.min || gold > quest.pay.max) return said('This job pays ' + K.number(quest.pay.min) + ' to ' + K.number(quest.pay.max) + ' gold.', 'no');
        send('pay', [quest.id, gold]);
      }, 'primary')] : quest.gold === null ? el('span', 'bad', 'No pay set') : K.number(quest.gold) + (quest.more ? ', and ' + quest.more : '')], ['Again after', quest.hours ? quest.hours + ' hours' : 'Once']]),
      taken(quest)
    ]));
  }

  function view() {
    saveButton = null;
    if (!data) { K.show(K.none('Asking the server')); return; }
    if (!quest) { list(); return; }
    if (quest.own) editor(); else fixed();
  }

  /* What the server says it found or where somebody stands goes into the step that asked. */
  function take(v) {
    if (v.picked && looking && quest) {
      if (looking.giver) { if (v.picked.trader) quest.giver = v.picked.ref; else said('Only a guild trader gives quests.', 'no'); }
      else if (quest.steps[looking.step]) { quest.steps[looking.step].who = v.picked.ref; quest.steps[looking.step].name = v.picked.name; }
      looking = null;
      return true;
    }
    if (v.here && looking && quest && quest.steps[looking.here]) {
      var s = quest.steps[looking.here];
      s.name = v.here.name; s.cell = v.here.cell; s.pos = v.here.pos; delete s.key;
      looking = null;
      return true;
    }
    return false;
  }

  K.css([
    '.quest-rules{margin-bottom:10px}', '.quest-name{margin-left:6px;color:var(--bright);font:max(12px,calc(var(--size) + 4px)) var(--head)}',
    '.quest-fields td:first-child{width:110px;color:var(--dim)}', '.quest-fields td{height:auto;padding:5px 10px 5px 0;border:0}', '.quest-fields textarea{min-height:76px}',
    '.quest-fields input{width:100%}', '.quest-fields .choice input{width:calc(100% - 16px)}',
    '.quest-step{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line2)}',
    '.quest-nth{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--panel2);color:var(--dim);font-size:max(12px,calc(var(--size,15px) - 2px))}',
    '.quest-what{flex:1;min-width:0}', '.quest-reward{margin-bottom:6px}'
  ].map(function (rule) { return '#' + K.ID + ' ' + rule; }).join('\n'));

  function ours(t) { return !!t && t.key === TAB; }
  function clear() { data = null; show(null); asked = ''; looking = null; wait = null; }
  function picking() { return !!looking && looking.here === undefined; }
  function opened() { looking = null; send('edit', asked || quest && quest.id || ''); }
  K.page({
    name: 'quest-editor', views: {'from:staff-quests': view},
    drawnFrom: function (t) { return ours(t) ? {data: data} : null; },
    opened: function (t) { if (!ours(t)) return false; opened(); return true; },
    chosen: function (t) { if (!ours(t)) return false; opened(); return true; },
    left: function (t) { if (ours(t)) { send('close'); show(null); asked = ''; } },
    // Picking an NPC shuts the menu with the draft in it; the server opens it again.
    closed: function (wasShown, t) { if (wasShown && ours(t) && !picking()) send('close'); },
    dirty: function () { return changed(); },
    discard: function () { show(null); asked = ''; },
    character: function (now) { if (!now || !now.staffQuests) clear(); },
    api: {
      setStaffQuests: function (v) {
        var c = S.character;
        if (!v || !c || c.creating || !c.identity || Number(v.profile) !== Number(c.identity.profile)) return;
        if (!v.allowed) { c.staffQuests = false; clear(); K.refresh(true); return; }
        if (v.part) {
          if (take(v)) K.draw(true);
          if (S.shown && ours(K.tabOf(S.tab))) K.found(v.found);
          return;
        }
        data = v;
        var opens = take(v);
        if (v.removed) { asked = ''; show(null); }
        if (v.saved) { asked = v.saved; show(v.quest); }
        // The server's copy is drawn until something is typed; a draft stays as it is.
        else if (v.quest && v.quest.id === asked && (!quest || quest.id !== asked || !changed())) show(v.quest);
        if (opens && !S.shown) window.thornswoodMenu.openTab(TAB);
        if (!S.shown || !ours(K.tabOf(S.tab))) return;
        if (v.said) { S.status = v.said; S.statusKind = v.ok ? 'ok' : 'no'; }
        K.draw();
      }
    }
  });
  K.share({editQuest: function (id) { asked = id; if (S.tab === TAB) edit(id); else K.choose(TAB); }});
})();
