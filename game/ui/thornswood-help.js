'use strict';
/*
  HELP, the Esc menu's tab (Patrick's round 7 drawings, approved 18 Dec 2026),
  and the shrine's own window.

  Eight pages down the side: six short topics, the profession guides and
  Report a problem. The topics are written as keys and panels, never as
  commands to type (#1633, Patrick, 4 October), and every key is named as this
  machine has it bound: thornswood-front.js hands the names over (setKeys), and
  until it has, the keys below are what a fresh install has. A key nobody has
  set is not named.

  WHAT IS STILL TYPED is named here, and nothing else: /stuck, /helpme and
  /report (#1682), how a line is said, /me, /do, /w, /s, /y, /ooc and /p, with
  /roll (#1639), and /needs (#2267). The same list is PLAYER_WORDS in the
  gamemode, and tests/test-1633-help-panel.js holds the two together.

  THE GUIDES (#3165) are the facts the game's own tables have, built into
  thornswood-profession-guides.js: what each half makes and where, what the
  materials are and who finds them, and the work each rank takes. No sentence
  is kept here, so a recipe that changes changes its page.

  REPORT A PROBLEM (#3155) has three kinds. A bug goes on the board for the
  developers, with where the person stands and this game's logs. A report about
  a person and a call from somebody stuck go to staff alone. The server
  answers in the chat.

  THE SHRINE'S WINDOW (prayer): a blessing or a prayer, and a faction's
  semester. It stands on its own over the game, and so does Help for a
  character still being made, who has no Esc menu.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodHelp = { open(topic), close(), toggle(), isOpen(), setKeys(names), prayer(view), find(words) }
    page -> plugin  'help:ready' | 'help:opened' | 'help:closed' |
                    'help:problem <words>' | 'help:report <who> <words>' | 'help:staff <words>' |
                    'help:prayer', 'help:blessing' and 'help:study'
*/
(function () {
  if (window.thornswoodHelp) { return; }

  var ID = 'ts-help', R = '#' + ID;
  var shown = false, escHost = null;
  // What is typed in Report a problem, kept across redraws (#3155).
  var report = { kind: 'bug', who: '', words: '', said: '', bad: false };
  var prayerView = null;
  var prayerDraft = '';
  var prayerPending = false;
  var writingPrayer = false;
  var PROBLEM_MAX = 1000;
  var root = null;
  var topic = 'talking';
  var guide = '';

  /* A fresh install's keys: Thornswood.ini's, and the game's own E. */
  var keys = {
    chat: 'Enter', command: '/', invite: 'P', friend: 'Y', trade: 'H', mute: 'L', treat: 'X', letter: 'E',
    apprentice: 'K', sleep: 'Shift+U', mold: 'U', lock: 'X', maneuver: '9', talk: 'V', voiceMode: 'B', wheel: 'G',
    activate: 'E', stop: 'N', voiceLock: 'O', tend: 'H', repair: 'U'
  };

  /*
    THE TOPICS, a list of lines each. A name in braces is a key as bound, and a
    line whose key nobody has set is left out. **Bold** is bold. Lines in a list
    of their own run on as one paragraph, with a gap after it.
  */
  var TOPICS = [
    { id: 'talking', title: 'Talking', text: [
      ['Hold {talk} to talk to whoever is close.', '{voiceMode} changes how far your voice carries.',
        '{voiceLock} keeps the microphone open.', '{chat} opens chat.'],
      '**/help** lists your commands. In the chat, the up arrow brings back earlier ones and Tab fills one in.',
      '**/me** does \u00b7 **/do** describes \u00b7 **/w** whispers \u00b7 **/s** or **/y** shouts \u00b7 **/ooc** out of character \u00b7 **/p** your party \u00b7 **/f** your faction or court \u00b7 **/b** your business \u00b7 **/roll** dice'
    ] },
    { id: 'people', title: 'People', text: [
      '**Esc, People, Online**: who is on. Friends show by name, everyone else by number.',
      'Look at somebody near you for what you can do with them:',
      '{trade} trade', '{invite} invite to your party', '{friend} add as a friend', '{mute} mute',
      '**Party**: work done together in the same place counts for more.'
    ] },
    { id: 'living', title: 'Living', text: [
      '**Hunger, thirst, rest, warmth**: Esc, You, Body, Needs. **/needs** says them in the chat.',
      'Eat cooked food, drink clean water, sleep in a bed, stay by a fire.',
      'Log out in a bed indoors and nothing runs down while you are away.',
      '**Wounds**: bandage them, or see a Physicker.',
      '{tend} in your inventory tends your own wounds.', '{treat} treats somebody you look at.',
      '{wheel} opens the emote wheel.', '{stop} stands you up.'
    ] },
    { id: 'work', title: 'Work', text: [
      '**Class**: what you gather. **Profession**: what you make. Ranks come from work.',
      'Each rank gives a skill point: Esc, You, Skills, Skill tree.',
      'A Master can teach a second half.', '{apprentice} takes on the apprentice you look at.',
      '{maneuver} opens a warrior\'s maneuvers.', '{repair} in your inventory repairs, with a repair kit in it.',
      '{activate} on a crop sows it or brings it in.'
    ] },
    { id: 'land', title: 'Land', text: [
      '**Claims**: a home, a farm, a chest or a stall. Renew before it lapses.',
      '{lock} at a door claims it, or locks and unlocks one you hold.',
      'Keys open what you hold; give one to let somebody in.',
      '{sleep} lets somebody you look at sleep in your building.',
      '{mold} cuts a key from the mold you carry, at a forge.',
      '**/dungeons** builds a dungeon where you stand.'
    ] },
    { id: 'help', title: 'Getting Help', text: [
      'Ask in **/ooc**, or use **Report a Problem**.',
      '**Esc** twice opens Skyrim\'s own menu, to change its settings or quit.',
      '**/helpme** calls staff \u00b7 **/report** tells staff about somebody \u00b7 **/stuck** frees you when you are wedged in the world',
      // The AGPL's offer, where the server is used (#421).
      'Thornswood runs on SkyMP, which is free software. Its source, with our changes: **thornswood.net/credits#source**'
    ] },
    { id: 'guides', title: 'Profession Guides' },
    { id: 'report', title: 'Report a Problem' }
  ];

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'help:' + what); }
    catch (e) { }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var CSS = window.thornswoodTheme.css(R) + '\n' + [
    '{display:none}',
    '.on{display:grid;place-items:center;place-content:center;position:fixed;inset:0;z-index:2147483100;background:var(--veil)}',
    '.on.esc-embedded{display:block;position:relative;inset:auto;z-index:auto;height:100%;background:none}',
    ' .panel{position:relative;box-sizing:border-box;display:flex;flex-direction:column;gap:14px;width:min(calc(var(--width)*var(--wide,1)),calc(var(--sw,100vw) - 72px));height:calc((var(--sh,100vh) - 72px)*var(--tall,1));max-height:calc(var(--sh,100vh) - 72px);padding:18px 24px;border-radius:calc(var(--round) + 4px);background:var(--win);box-shadow:0 24px 70px rgba(0,0,0,.6)}',
    '.shrine .panel{position:relative;width:min(560px,calc(var(--sw,100vw) - 48px));height:auto;max-height:calc(var(--sh,100vh) - 48px)}',
    '.esc-embedded .panel{gap:0;width:100%;height:100%;padding:0;border:0;border-radius:0;background:none;box-shadow:none}',
    ' .top{display:flex;align-items:center;gap:8px}',
    '.esc-embedded .top,.esc-embedded .foot{display:none}',
    ' .top h2{flex:1;margin:0;color:var(--bright);font:400 calc(var(--size,15px) + 8px) var(--head)}',
    ' .panel>.cols{flex:1;min-height:0;align-items:stretch}',
    ' .body{flex:1;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:12px}',
    ' .body p{margin:0 0 8px}', ' .pagebox p{margin:0}', ' .pagebox p.run:not(:last-child){margin-bottom:1.65em}',
    ' .foot{color:var(--faint)}',
    ' .ask{display:flex;flex-direction:column;gap:10px}',
    ' .ask>.tsbtn, .body>.tsbtn{align-self:flex-start}',
    ' textarea{resize:none;height:150px}',
    ' td:first-child{white-space:nowrap}'
  ].map(function (line) {
    var at = line.indexOf('{');
    return line.slice(0, at).split(',').map(function (s) { return R + s; }).join(',') + line.slice(at);
  }).join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel">' +
      '<div class="top"><h2>Help</h2>' +
      '<button type="button" class="tsbtn" id="' + ID + '-settings">Settings</button>' +
      '<button type="button" class="tsbtn" id="' + ID + '-close">Close</button></div>' +
      '<div class="cols"><div class="side" id="' + ID + '-nav"></div>' +
      '<div class="body" id="' + ID + '-body" role="region"></div></div>' +
      '<div class="foot" id="' + ID + '-foot"></div>' +
      '</div>';
    document.body.appendChild(root);
    root.querySelector('#' + ID + '-close').onclick = close;
    // Settings opens first, so the keyboard is never let go between the two.
    root.querySelector('#' + ID + '-settings').onclick = function () {
      try { if (window.thornswoodSettings) { window.thornswoodSettings.open(); } } catch (e) { }
      close();
    };
    var nav = root.querySelector('#' + ID + '-nav');
    nav.innerHTML = TOPICS.map(function (t) {
      return '<button type="button" class="pictured" id="' + ID + '-' + t.id + '-topic" data-topic="' + t.id + '">' + window.thornswoodIcons.html('help-' + t.id) + esc(t.title) + '</button>';
    }).join('');
    Array.prototype.forEach.call(nav.querySelectorAll('button[data-topic]'), function (b) {
      b.onclick = function () { goTo(b.getAttribute('data-topic')); };
    });
    // On its own over the game the page hears Escape itself; in the menu the menu does.
    document.addEventListener('keydown', function (ev) {
      if (!shown || escHost || String(ev.key || '') !== 'Escape') { return; }
      if (ev.preventDefault) { ev.preventDefault(); }
      close();
    });
    return root;
  }

  function topicOf(id) {
    for (var i = 0; i < TOPICS.length; i++) {
      if (TOPICS[i].id === id) { return TOPICS[i]; }
    }
    return null;
  }
  function goTo(id) {
    topic = id;
    report.said = ''; report.bad = false;
    draw();
    root.querySelector('#' + ID + '-body').scrollTop = 0;
  }

  function isSet(name) { return !!keys[name] && keys[name] !== 'not set'; }
  /* One line of a topic, or '' when its key is not set, or a run of them. */
  function line(text) {
    if (Array.isArray(text)) { var run = text.map(words).join(' ').trim(); return run ? '<p class="run">' + run + '</p>' : ''; }
    var one = words(text);
    return one ? '<p>' + one + '</p>' : '';
  }
  function words(text) {
    var ok = true;
    var out = esc(text).replace(/\{(\w+)\}/g, function (all, name) {
      if (!isSet(name)) { ok = false; }
      return '<b>' + esc(keys[name]) + '</b>';
    }).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return ok ? out : '';
  }

  function draw() {
    if (!root) { return; }
    var nav = root.querySelector('#' + ID + '-nav');
    var body = root.querySelector('#' + ID + '-body');
    var foot = root.querySelector('#' + ID + '-foot');
    nav.style.display = prayerView ? 'none' : '';
    root.querySelector('#' + ID + '-settings').hidden = !!prayerView;
    root.className = (shown ? 'on' : '') + (escHost ? ' esc-embedded themed' : '') + (shown && prayerView ? ' shrine' : '');
    root.querySelector('h2').textContent = prayerView
      ? (prayerView.altar ? prayerView.deity : 'Shrine of ' + prayerView.deity) : 'Help';
    if (prayerView) {
      body.removeAttribute('aria-labelledby');
      drawPrayer(body, foot);
      return;
    }
    Array.prototype.forEach.call(nav.querySelectorAll('button[data-topic]'), function (b) {
      var current = b.getAttribute('data-topic') === topic;
      b.className = 'pictured' + (current ? ' on' : '');
      if (current) { b.setAttribute('aria-current', 'page'); } else { b.removeAttribute('aria-current'); }
    });
    foot.textContent = '';
    body.setAttribute('aria-labelledby', ID + '-' + topic + '-topic');
    if (topic === 'guides') { drawGuide(body); return; }
    if (topic === 'report') { drawReport(body); return; }
    body.innerHTML = '<div class="pagebox">' + topicOf(topic).text.map(line).join('') + '</div>';
  }

  // -- the profession guides
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function rows(head, list) {
    return '<table><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' +
      list.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  }
  function drawGuide(body) {
    var facts = (window.ThornswoodTables || {}).PROFESSION_GUIDES;
    if (!facts) { body.innerHTML = ''; return; }
    var names = Object.keys(facts.professions);
    if (names.indexOf(guide) < 0) { guide = names[0]; }
    var page = facts.professions[guide], halves = Object.keys(page.halves), out = '';
    var moves = [];
    halves.forEach(function (h) {
      (page.halves[h].maneuvers || []).forEach(function (m) { moves.push([m[0], cap(h), cap(m[1]), m[2], m[3] + ' s']); });
    });
    if (moves.length) {
      out += rows(['Maneuver', 'Half', 'From rank', 'Stamina', 'Wait'], moves);
    } else {
      out += rows([guide === 'mage' ? 'School' : 'Half', 'Works at', 'Makes'], halves.map(function (h) {
        var half = page.halves[h];
        var most = half.families.slice().sort(function (a, b) { return count(b) - count(a); }).slice(0, 4);
        return [cap(h), half.benches.map(function (b) { return b[0]; }).join(', '),
                most.map(function (f) { return guide === 'mage' ? count(f) + ' spells' : f[0]; }).join(', ')];
      }));
    }
    if (page.materials.length) {
      out += rows(['Material', 'Found by', 'From rank', 'Where'], page.materials.map(function (m) {
        var where = m[6].slice(), more = Number(m[7]) || 0;
        var at = m[4] ? m[4] + (m[5].length ? ', from ' + m[5].join(' and ') : '') : where.join(', ') + (where.length && more ? ' and ' + more + ' more' : '');
        return [m[0], m[2] ? cap(m[2]) : 'Found or bought', m[2] ? cap(m[3]) : '', at];
      }));
    }
    var per = facts.ladder.per;
    out += rows(['Rank', 'Work to reach it'], ['advanced', 'expert', 'master'].map(function (r) { return [cap(r), per[r]]; }));
    body.innerHTML = '<div class="chips">' + names.map(function (n) {
      return '<button type="button" class="chip' + (n === guide ? ' on' : '') + '" aria-pressed="' + (n === guide) + '" data-guide="' + n + '">' + cap(n) + '</button>';
    }).join('') + '</div>' + out;
    Array.prototype.forEach.call(body.querySelectorAll('button[data-guide]'), function (b) {
      b.onclick = function () { guide = b.getAttribute('data-guide'); draw(); body.querySelector('.chip.on').focus(); };
    });
  }
  function count(family) { return family.slice(1).reduce(function (sum, n) { return sum + n; }, 0); }

  // -- Report a problem (#3155)
  var KINDS = [['bug', 'Bug', 'problem '], ['person', 'A Person', 'report '], ['stuck', 'Stuck', 'staff ']];
  function drawReport(body) {
    body.innerHTML = '<div class="ask">' +
      (report.kind === 'person' ? '<input id="' + ID + '-pwho" aria-label="Their number or full name" placeholder="Their number or full name" maxlength="60" value="' + esc(report.who) + '">' : '') +
      '<textarea id="' + ID + '-ptext" aria-label="What went wrong" placeholder="What went wrong, and what were you doing?" maxlength="' + PROBLEM_MAX + '">' + esc(report.words) + '</textarea>' +
      '<div class="bar"><div class="chips">' + KINDS.map(function (k) {
        var on = k[0] === report.kind;
        return '<button type="button" class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-kind="' + k[0] + '">' + k[1] + '</button>';
      }).join('') + '</div><span id="' + ID + '-psaid" role="status" class="' + (report.bad ? 'bad' : 'dim') + '">' + esc(report.said) + '</span><span class="spacer"></span>' +
      // What a bug takes with it is said before it is sent: the board is public.
      (report.kind === 'bug' ? '<span class="faint">Sent with where you are and this game\'s logs</span>' : '') +
      '<button type="button" class="tsbtn primary" id="' + ID + '-psend">Send</button></div></div>';
    var words = body.querySelector('#' + ID + '-ptext'), who = body.querySelector('#' + ID + '-pwho');
    words.oninput = function () { report.words = String(words.value || '').slice(0, PROBLEM_MAX); };
    if (who) { who.oninput = function () { report.who = String(who.value || ''); }; }
    Array.prototype.forEach.call(body.querySelectorAll('button[data-kind]'), function (b) {
      b.onclick = function () { report.kind = b.getAttribute('data-kind'); report.said = ''; report.bad = false; draw(); body.querySelector('.chip.on').focus(); };
    });
    body.querySelector('#' + ID + '-psend').onclick = send;
  }
  function send() {
    // One line to the server, which splits on spaces anyway.
    function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
    var words = clean(report.words).slice(0, PROBLEM_MAX), who = clean(report.who);
    if (/^\d+$/.test(who)) { who = '#' + who; }   // a character's number, as /report takes it
    if (report.kind === 'person' && !who) { say('Say who first.', true); return; }
    if (!words) { say('Say what went wrong first.', true); return; }
    KINDS.forEach(function (k) { if (k[0] === report.kind) { tell(k[2] + (k[0] === 'person' ? who + ' ' : '') + words); } });
    report.words = ''; report.who = '';
    say('Sent. The chat says when it arrives.', false);
  }
  function say(what, bad) { report.said = what; report.bad = bad; draw(); }

  /*
    A faction's semester at its shrine (#8583): the server sends study, the
    faction's name, only to a member when this shrine is that faction's
    place; studyLine, what the last press said; and studied once a semester
    was taken on this visit. Beside the blessing and
    the prayer, so it is drawn under whichever of them is showing. A
    faction's altar (altar true, the Volkihar Clan's Blood Chalice) has no
    blessing or prayer, so its window is the Study row alone, headed with
    the altar's name.
  */
  function drawPrayer(body, foot) {
    if (prayerView && prayerView.altar) {
      body.innerHTML = '';
      foot.textContent = 'You can close this any time.';
    } else {
      drawPrayerChoice(body, foot);
    }
    if (!prayerView || !prayerView.study || writingPrayer) { return; }
    var row = document.createElement('div');
    row.className = 'ask';
    var said = document.createElement('p');
    said.setAttribute('role', 'status');
    if (prayerView.studied) {
      said.textContent = prayerView.studyLine;
      row.appendChild(said);
      body.appendChild(row);
      return;
    }
    said.textContent = prayerView.studyLine || ('A semester with ' + prayerView.study + ' is taken here.');
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'tsbtn primary';
    go.id = ID + '-study';
    go.textContent = 'Study';
    go.onclick = function () {
      if (Date.now() >= prayerView.until) {
        said.textContent = prayerView.altar ? 'Come back here to study.' : 'Come back to this shrine to study.';
        return;
      }
      go.disabled = true;
      said.textContent = 'Studying.';
      tell('study ' + prayerView.id);
    };
    row.appendChild(said);
    row.appendChild(go);
    body.appendChild(row);
  }

  function drawPrayerChoice(body, foot) {
    var sent = prayerView.result === 'sent';
    if (prayerView.choice === 'blessing' || sent) {
      var result = document.createElement('p');
      result.setAttribute('role', 'status');
      result.textContent = sent ? 'Your prayer was saved for the Aetherials.' : prayerView.result;
      body.innerHTML = '';
      body.appendChild(result);
      foot.textContent = 'You can choose again when you return.';
      return;
    }
    if (!writingPrayer && prayerView.choice !== 'prayer') {
      body.innerHTML = '<div class="ask"><div class="bar">' +
        '<button class="tsbtn primary" id="' + ID + '-blessing">Take Blessing</button>' +
        '<button class="tsbtn primary" id="' + ID + '-write-prayer">Write a Prayer</button></div>' +
        '<span role="status"></span></div>';
      foot.textContent = 'Choose one for this visit.';
      var take = body.querySelector('#' + ID + '-blessing');
      var write = body.querySelector('#' + ID + '-write-prayer');
      var choiceStatus = body.querySelector('[role]');
      choiceStatus.textContent = prayerView.result || '';
      take.onclick = function () {
        if (Date.now() >= prayerView.until) { choiceStatus.textContent = 'Come back to this shrine to make your choice.'; return; }
        take.disabled = true;
        write.disabled = true;
        var visit = prayerView;
        tell('blessing ' + visit.id);
        window.setTimeout(function () {
          if (!shown || prayerView !== visit) return;
          prayerView.result = 'Still waiting for the shrine. You can try again.';
          draw();
        }, 12000);
      };
      write.onclick = function () {
        writingPrayer = true;
        draw();
        body.querySelector('textarea').focus();
      };
      return;
    }
    body.innerHTML = '<div class="ask"><p>Your prayer goes privately to the Aetherials.</p>' +
      '<label id="' + ID + '-prayer-label" for="' + ID + '-prayer">Your prayer</label>' +
      '<textarea id="' + ID + '-prayer" aria-labelledby="' + ID + '-prayer-label" maxlength="600"></textarea>' +
      '<div class="bar"><button class="tsbtn primary" id="' + ID + '-pray">Send Prayer</button>' +
      '<span role="status" id="' + ID + '-prayer-status"></span></div></div>';
    if (!prayerView.choice && !prayerPending) {
      var back = document.createElement('button');
      back.type = 'button';
      back.className = 'tsbtn';
      back.textContent = 'Back to choices';
      back.onclick = function () { writingPrayer = false; draw(); };
      body.appendChild(back);
    }
    foot.textContent = 'You can close this any time.';
    var box = body.querySelector('textarea');
    var button = body.querySelector('#' + ID + '-pray');
    var status = body.querySelector('#' + ID + '-prayer-status');
    box.value = prayerDraft;
    box.readOnly = sent || prayerPending;
    button.disabled = sent || prayerPending;
    status.textContent = sent ? 'Your prayer was saved for the Aetherials.' : (prayerView.result || '');
    box.oninput = function () { prayerDraft = box.value; };
    button.onclick = function () {
      var text = prayerDraft.replace(/\s+/g, ' ').trim();
      if (!text) { status.textContent = 'Write your prayer first.'; box.focus(); return; }
      if (Date.now() >= prayerView.until) { status.textContent = 'Come back to the shrine to send your prayer.'; return; }
      prayerPending = true;
      box.readOnly = true;
      button.disabled = true;
      if (back) back.disabled = true;
      status.textContent = 'Sending your prayer.';
      var sentView = prayerView;
      window.setTimeout(function () {
        if (!shown || prayerView !== sentView || !prayerPending) { return; }
        prayerPending = false;
        prayerView.result = 'Still waiting for a reply. You can try again.';
        draw();
      }, 12000);
      tell('prayer ' + prayerView.id + ' ' + text);
    };
  }

  function prayer(view) {
    if (!view || typeof view.id !== 'string' || typeof view.deity !== 'string') { return; }
    if (!prayerView || prayerView.id !== view.id) {
      if (view.result && !view.choice) { return; }
      prayerDraft = '';
      writingPrayer = false;
    }
    if (escHost && window.thornswoodMenu) window.thornswoodMenu.close();
    prayerView = view;
    prayerPending = false;
    open();
  }

  function open(which) {
    if (!escHost && window.thornswoodMenu && window.thornswoodMenu.openExisting && !prayerView) { if (window.thornswoodMenu.openExisting('help', which)) return; }
    build();
    if (typeof which === 'string' && topicOf(which)) { topic = which; }
    var was = shown;
    shown = true;
    draw();
    if (was) { return; }
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    if (escHost && window.thornswoodMenu) { window.thornswoodMenu.requestClose(); return; }
    if (!shown) { return; }
    shown = false;
    prayerView = null;
    prayerDraft = '';
    prayerPending = false;
    writingPrayer = false;
    if (root) { root.className = ''; }
    tell('closed');
  }

  function toggle() { if (shown) { close(); } else { open(); } }

  /* The key names from thornswood-front.js. A name it does not send keeps
     the fresh install's. */
  function setKeys(names) {
    if (!names || typeof names !== 'object') { return; }
    for (var k in keys) {
      if (Object.prototype.hasOwnProperty.call(keys, k) &&
          typeof names[k] === 'string' && names[k]) {
        keys[k] = names[k];
      }
    }
    if (shown) { draw(); }
  }

  /* For the menu's search: a page by its name or a word on it. */
  function find(words) {
    return TOPICS.filter(function (t) {
      return (t.title + ' ' + (t.text || []).join(' ')).toLowerCase().indexOf(words) >= 0;
    }).map(function (t) {
      return { label: t.title, where: 'Help', go: function () { window.thornswoodMenu.openTab('help'); goTo(t.id); } };
    });
  }

  window.thornswoodHelp = {
    attachEsc: function (host, key) {
      build(); escHost = host; host.appendChild(root); shown = true;
      if (typeof key === 'string' && topicOf(key)) topic = key;
      draw(); return true;
    },
    detachEsc: function () {
      if (!escHost) return;
      escHost = null; shown = false; document.body.appendChild(root); root.className = '';
    },
    open: open, close: close, toggle: toggle, setKeys: setKeys, prayer: prayer, find: find,
    isOpen: function () { return shown; }
  };
  build();
  tell('ready');
})();
