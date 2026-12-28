'use strict';
/*
  CHARACTER CREATION: the panel over the cellar, from the face to the door.

  Profession and its half or schools, a mage's first spells, class, the skill
  points, the guides, and a review that says what is missing and what they
  start with. It is made of the Esc menu's own pieces (thornswood-menu-parts.js)
  in the look somebody picked, under a root of its own.

  WHAT IS SENT WHEN. A mark is this panel's until Confirm, and the server keeps
  a copy of the marks for next time ('/pick marks'). A skill point is the
  server's at once. Where to start is the door of the cellar somebody opens and
  nothing on the panel (Patrick, 20 Dec 2026: "just use the door"): the button
  in Review puts the panel down for the walk, and the door brings it back
  asking whether they are ready. Confirm sends profession, spells, class and
  then the town, which is the pick that ends creation on the server.

    window.thornswoodCreation = { open, close, isOpen, changed(view, before) }
    page -> plugin  'skills:opened' | 'skills:closed' | 'skills:refresh' |
                    'skills:pick <words>' | 'skills:quit'

  Of the server's view (character.ts) it reads creating, profession, class,
  picks, treeBranches, points, starter, towns, hallDoors and note.
*/
(function () {
  if (window.thornswoodCreation) return;
  var K = window.thornswoodMenuKit, el = K.el, ID = 'ts-creation';
  var SPELLS = 2, ANSWER_MS = 30000, QUIT_MS = 6000;
  var NAMES = {prof: 'Profession', spells: 'Spells', 'class': 'Class', tree: 'Skill Tree', guides: 'Profession Guides', review: 'Review'};

  var mine = null, marks = fresh(), seeded = false;
  var step = 'prof', branch = '', guideAt = 'alchemist';
  var sentAt = 0, ending = false, placing = '', closing = false, said = '';
  var root = null, side, content, foot, stepLine, box = null;

  function fresh() { return {profession: '', subs: [], 'class': '', spells: [], later: []}; }
  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'skills:' + what); } catch (e) { /* no plugin outside the game: nobody to tell */ }
  }
  function list(v) { return Array.isArray(v) ? v : []; }
  function creating() { return !!(mine && mine.creating); }

  // -- what is picked: the server's where it has it, the mark here where not
  function profRow() { return K.named('profession', mine.profession || marks.profession); }
  function classRow() { return K.named('class', mine['class'] || marks['class']); }
  function subs() { return mine.profession ? (mine.profession === 'mage' ? list(mine.schools) : [mine.half]) : marks.subs; }
  function later(what) { return marks.later.indexOf(what) >= 0; }
  function isMage() { var p = profRow(); return !!p && p.key === 'mage'; }
  function most() { var p = profRow(); return p && p.pick || 1; }
  function door() {
    var at = mine.hallDoors && mine.hallDoors.town;
    return at ? list(mine.towns).filter(function (t) { return t.key === at; })[0] || null : null;
  }
  function novice(school) { return K.tables().spells.schools[school].novice; }

  // -- the skill points
  /* What the marked profession, half and class will place when they are sent, kept under each skill's most. */
  function skills(each) {
    list(mine.treeBranches).forEach(function (b) { b.groups.forEach(function (g) { g.skills.forEach(function (s) { each(s, g, b); }); }); });
  }
  function free() { return Number(mine.points) || 0; }
  function bought() { return list(mine.unlocks).filter(function (u) { return u.owned && !u.given; }); }
  function holds(id) { return list(mine.unlocks).some(function (u) { return u.id === id && u.owned; }); }
  function spent() {
    var n = 0;
    skills(function (s) { n += s.points; });
    bought().forEach(function (u) { n += u.cost; });
    return n;
  }
  function pointWords() {
    var out = [];
    skills(function (s) { if (s.points) out.push(s.name + ' ' + s.points); });
    bought().forEach(function (u) { out.push(u.name); });
    return out.join(', ');
  }

  // -- the steps
  function steps() { return ['prof'].concat(isMage() ? 'spells' : [], 'class', 'tree', 'guides', 'review'); }
  /* What a step still waits for, or ''. */
  function need(what) {
    if (what === 'prof') {
      if (later('profession')) return '';
      if (!profRow()) return 'Profession needed';
      return subs().length < most() ? (isMage() ? 'Two schools needed' : 'Half needed') : '';
    }
    if (what === 'spells') return marks.spells.length === SPELLS || later('spells') ? '' : 'Two spells, or keep the points';
    if (what === 'class') return classRow() || later('class') ? '' : 'Class needed';
    if (what === 'tree') return free() ? free() + ' skill point' + (free() === 1 ? '' : 's') + ' to place' : '';
    if (what === 'review') return steps().slice(0, -1).map(need).filter(Boolean)[0] || '';
    return '';
  }
  function names(keys) { return keys.map(function (k) { return K.halfName(k); }).join(', '); }
  function profWords() {
    if (later('profession')) return 'Later';
    var p = profRow();
    return p ? p.name + (subs().length ? ', ' + names(subs()) : '') : '';
  }
  function classWords() { return later('class') ? 'Later' : classRow() ? classRow().name : ''; }
  function spellWords() { return later('spells') ? 'Points kept' : marks.spells.join(', '); }
  function sum(what) {
    return {prof: profWords, spells: spellWords, 'class': classWords, tree: function () { return spent() + ' of ' + (spent() + free()) + ' placed'; },
      guides: function () { return ''; }, review: function () { return need('review') ? '' : 'Ready'; }}[what]();
  }
  function go(to) { step = to; draw(); content.scrollTop = 0; }

  // -- marking
  function mark(change) {
    change();
    K.net('/pick marks ' + JSON.stringify(marks));
    draw();
  }
  function setLater(what, on) { marks.later = marks.later.filter(function (k) { return k !== what; }).concat(on ? what : []); }
  function pickProf(key) {
    mark(function () {
      if (marks.profession !== key) { marks.profession = key; marks.subs = []; marks.spells = []; setLater('spells', false); }
      setLater('profession', false);
    });
  }
  function pickSub(key) {
    mark(function () {
      if (!isMage()) { marks.subs = [key]; return; }
      if (marks.subs.indexOf(key) >= 0) marks.subs = marks.subs.filter(function (k) { return k !== key; });
      else marks.subs = marks.subs.concat(key).slice(-SPELLS);
      marks.spells = marks.spells.filter(function (n) { return marks.subs.some(function (s) { return novice(s).indexOf(n) >= 0; }); });
    });
  }

  // -- the pages
  function choice(name, lines, on, run, look) {
    var b = el('button', 'choice' + (on ? ' on' : '') + (look ? ' ' + look : ''));
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.appendChild(el('b', '', name));
    lines.forEach(function (words) { if (words) b.appendChild(el('small', '', words)); });
    b.disabled = !run;
    b.onclick = run;
    return b;
  }
  function laterChoice(what, clear) {
    return choice('Choose Later', ['Pick in the Esc menu'], later(what), function () {
      mark(function () { var on = !later(what); setLater(what, on); if (on) clear(); });
    }, 'later');
  }
  function goods(rows, tools) {
    return list(rows).filter(function (r) { return !!r.uses === tools; }).map(function (r) { return tools ? r.name : r.count + ' ' + r.name; }).join(', ');
  }
  function starter(kind, key) { return mine.starter && mine.starter[kind][key] || []; }
  function said2(words, value) { return value ? words + ': ' + value : ''; }
  function profPage() {
    var rows = K.tables().profession.rows, p = profRow(), had = !!mine.profession, parts = [K.heading('Profession'),
      K.box('choices', rows.map(function (r) {
        return choice(r.name, [r.pick ? 'Two of five schools' : r.subs.map(function (s) { return s.name; }).join(' \u00b7 '),
          r.pick ? '' : said2('Tool', goods(starter('professions', r.subs[0].key), true))], r === p, had ? null : function () { pickProf(r.key); });
      }).concat(had ? [] : laterChoice('profession', function () { marks.profession = ''; marks.subs = []; marks.spells = []; })))];
    if (p) parts.push(K.heading(isMage() ? 'Schools \u00b7 ' + subs().length + ' of 2' : 'Half'), K.box('choices', p.subs.map(function (s) {
      return choice(s.name, [s.desc, isMage() ? novice(s.key).length + ' novice spells' : said2('Starts with', goods(starter('professions', s.key), false))],
        subs().indexOf(s.key) >= 0, had ? null : function () { pickSub(s.key); });
    })));
    return parts;
  }
  function spellPage() {
    var keep = later('spells'), left = SPELLS - marks.spells.length;
    return [K.line(K.heading('Novice spells'), K.box('tag', left + ' spell point' + (left === 1 ? '' : 's') + ' left', 'span')),
      K.beside.apply(null, subs().map(function (school) {
        return [K.sheet(K.halfName(school), '', novice(school).map(function (name) {
          var on = marks.spells.indexOf(name) >= 0, tick = el('input'), row = K.box('tick', [tick, name], 'label');
          tick.type = 'checkbox'; tick.checked = on; tick.disabled = keep || !on && !left;
          tick.setAttribute('aria-label', name);
          tick.onchange = function () {
            mark(function () { marks.spells = tick.checked ? marks.spells.concat(name) : marks.spells.filter(function (n) { return n !== name; }); });
          };
          return row;
        }))];
      })),
      K.line(K.press('Keep both points for later', function () { mark(function () { setLater('spells', !keep); marks.spells = []; }); }, keep ? 'on' : ''))];
  }
  function classPage() {
    var had = !!mine['class'];
    return [K.heading('Class'), K.box('choices', K.tables()['class'].rows.map(function (r) {
      var kit = starter('classes', r.key);
      return choice(r.name, [r.desc, said2('Tool', goods(kit, true)), said2('Starts with', goods(kit, false))], r === classRow(), had ? null : function () {
        mark(function () { marks['class'] = r.key; setLater('class', false); });
      });
    }).concat(had ? [] : laterChoice('class', function () { marks['class'] = ''; })))];
  }
  function put(skill, back) {
    placing = JSON.stringify([mine.points, skill]);
    tell('pick ' + (back ? 'refund ' : 'spend ') + skill);
    draw();
  }
  function buy(id) {
    placing = JSON.stringify([mine.points, 'unlock:' + id]);
    tell('pick unlock ' + id);
    draw();
  }
  /*
    THE UNLOCKS, BESIDE THE BRANCHES (23 Dec 2026). A skill that needs an
    unlock said "needs Pick locks" with nowhere on this page to buy it, and
    Ride a horse could not be found at all. The unlocks are the server's
    list, bought from the same 5 points, and taken back like a point.
  */
  var UNLOCKS = 'Unlocks';
  function unlockPage() {
    return K.table(['Unlock', 'Lets you', 'Cost', {end: true}], list(mine.unlocks).map(function (u) {
      var last;
      if (u.given) last = el('span', 'ok', 'Yours');
      else if (u.owned) {
        last = K.press('Take back', function () { put('unlock:' + u.id, true); });
        last.disabled = !!placing;
      } else if (u.blocked || !u.available) last = el('span', 'faint', u.blocked ? 'Needs ' + u.blocked : K.cap(u.reason || 'Not yet'));
      else {
        last = K.press('Unlock', function () { buy(u.id); }, 'primary');
        last.disabled = free() < u.cost || !!placing;
      }
      return [el('b', '', u.name), el('span', 'dim', K.cap(u.lets)), u.given ? el('span', 'ok', 'Free') : u.cost + (u.cost === 1 ? ' point' : ' points'), last];
    }));
  }
  function treePage() {
    var branches = list(mine.treeBranches), names = branches.map(function (b) { return b.name; }).concat(Array.isArray(mine.unlocks) ? UNLOCKS : []), rows = [];
    var at = branches.filter(function (b) { return b.name === branch; })[0] || (branch === UNLOCKS && names.indexOf(UNLOCKS) >= 0 ? null : branches[0]);
    if (!at && branch !== UNLOCKS) return [K.none('Waiting for the server.')];
    if (at) at.groups.forEach(function (g) {
      rows.push([K.heading(g.name), '', '', '']);
      g.skills.forEach(function (s) {
        var own = s.points, pips = el('span', 'pips'), minus, plus;
        for (var i = 0; i < s.cap; i++) pips.appendChild(el('i', i < own ? 'own' : ''));
        minus = K.press('\u2212', function () { put(s.key, true); }); plus = K.press('+', function () { put(s.key, false); });
        minus.setAttribute('aria-label', 'Take a point back from ' + s.name); plus.setAttribute('aria-label', 'Put a point in ' + s.name);
        minus.disabled = !own || !!placing; plus.disabled = !free() || !s.open || own >= s.cap || !!placing;
        rows.push([el('b', '', s.name), el('span', 'dim', s.perPoint), [pips, ' ' + own + ' of ' + s.cap],
          s.open || own ? [minus, plus] : s.needs && s.needs.unlock && !holds(s.needs.unlock) ? K.press('Needs ' + s.needs.name, function () { branch = UNLOCKS; draw(); })
            : el('span', 'faint', s.needs && s.needs.school ? 'Needs the school' : K.cap(s.why || 'Later'))]);
      });
    });
    var all = K.press('Take all back', function () { put('all', true); });
    all.disabled = !spent() || !!placing;
    return [K.line(K.heading('Skill tree'), K.box('tag', free() + ' of ' + (free() + spent()) + ' points left', 'span'), all),
      K.chips(names.map(function (n) { return [n, n]; }), at ? at.name : UNLOCKS, function (n) { branch = n; draw(); }),
      at ? K.table(['Skill', 'One point', 'Points', {end: true}], rows) : unlockPage()];
  }
  function guidePage() {
    var rows = K.tables().profession.rows, row = rows.filter(function (r) { return r.key === guideAt; })[0], unit = row.pick ? 'School' : 'Half';
    return [K.heading('Profession guides'), K.chips(rows.map(function (r) { return [r.key, r.name]; }), row.key, function (k) { guideAt = k; draw(); }),
      K.table([unit, 'Makes', 'Starts with'], row.subs.map(function (s) {
        var given = starter('professions', row.pick ? row.key : s.key);
        return [el('b', '', s.name), s.desc, el('span', 'dim', [goods(given, true), goods(given, false)].filter(Boolean).join(', '))];
      }))];
  }
  function kit() {
    var out = [];
    function add(rows) { list(rows).forEach(function (r) { out.push(r.uses ? r.name + ' (' + r.uses + ' uses)' : r.name === 'Gold' ? r.count + ' gold' : r.count + ' ' + r.name); }); }
    add(mine.starter && mine.starter.basics);
    if (isMage()) { add(starter('professions', 'mage')); out = out.concat(marks.spells.length ? marks.spells : SPELLS + ' spell points'); }
    else if (profRow() && subs()[0]) add(starter('professions', subs()[0]));
    if (classRow()) add(starter('classes', classRow().key));
    return out;
  }
  function doorWords() { var d = door(); return d ? d.name + (d.hold && d.hold !== d.name ? ', ' + d.hold : '') : ''; }
  function toDoors() { tell('pick halldoor walk'); }
  function reviewRows() {
    return [['Profession', profWords(), 'prof'], isMage() && !later('profession') ? ['Spells', spellWords(), 'spells'] : null, ['Class', classWords(), 'class'],
      ['Skill Points', free() ? '' : pointWords(), 'tree'], ['Starting Location', doorWords(), '']].filter(Boolean);
  }
  function reviewPage() {
    return [K.beside({wide: 1.4, parts: [K.heading('Review'), K.table(['', '', {end: true}], reviewRows().map(function (r) {
      var words = r[1] || (r[2] ? 'Not chosen yet' : 'The door you open');
      return [el('span', 'dim', r[0]), el('span', !r[1] && r[2] ? 'bad' : !r[1] || r[1] === 'Later' ? 'dim' : '', words),
        r[2] ? K.press('Change', function () { go(r[2]); }) : K.press(r[1] ? 'Another door' : 'Go to the doors', toDoors)];
    }))]}, [K.heading('You start with'), K.box('kit', kit().map(function (w) { return el('li', '', w); }), 'ul')])];
  }
  var PAGES = {prof: profPage, spells: spellPage, 'class': classPage, tree: treePage, guides: guidePage, review: reviewPage};

  // -- the last question, and what Confirm sends
  function shutBox() { if (box) { box.remove(); box = null; } }
  function question(title, rows, words, run, look) {
    shutBox();
    box = el('div', 'menu-leave');
    var card = K.box('card', [el('div', 'name', title), rows.length ? K.pairs(rows) : null,
      K.line(null, K.press('Back', function () { shutBox(); draw(); }), K.press(words, run, look))]);
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', title);
    K.over(box, card, root);
    card.querySelector('button').focus();
  }
  function ask() {
    question('Confirm and leave the hall?', reviewRows(), 'Confirm', confirm, 'primary');
  }
  function confirm() {
    if (sentAt || need('review') || !door()) return;
    sentAt = Date.now(); said = ''; shutBox();
    if (!mine.profession && !later('profession')) tell('pick profession ' + marks.profession + ' ' + marks.subs.join(','));
    if (isMage()) marks.spells.forEach(function (n) { if (!(mine.spells || {})[n]) tell('pick spell ' + n); });
    if (!mine['class'] && !later('class')) tell('pick class ' + marks['class']);
    tell('pick town ' + door().key);
    // Nothing came back at all: the button is theirs again.
    setTimeout(function () { if (sentAt && Date.now() - sentAt >= ANSWER_MS) { sentAt = 0; said = 'The server did not answer.'; draw(); } }, ANSWER_MS);
    draw();
  }
  function askQuit() {
    question('Close Skyrim?', [['Your picks', 'kept for next time']], 'Close Skyrim', function () {
      shutBox(); closing = true; tell('quit'); draw();
      // The game is still here: its own refusal is in the log, and the button comes back.
      setTimeout(function () { closing = false; tell('quit did not take, the game is still here'); draw(); }, QUIT_MS);
    }, 'bad');
  }

  // -- the panel
  function build() {
    if (root) return;
    var style = el('style'), panel = el('div', 'panel'), head = el('h2', '', 'Character Creation'), middle = el('div', 'middle');
    style.textContent = [window.thornswoodTheme.css('#' + ID), K.partCss('#' + ID), CSS].join('\n');
    document.head.appendChild(style);
    root = el('div'); root.id = ID;
    // Enter held down on a button is one press of it.
    root.onkeydown = function (ev) { if (ev.repeat && ev.key === 'Enter' && ev.target.tagName === 'BUTTON') ev.preventDefault(); };
    stepLine = el('span', 'dim');
    head.appendChild(stepLine);
    side = el('div', 'side'); content = el('div', 'content'); foot = el('div', 'foot');
    middle.appendChild(side); middle.appendChild(content);
    [head, middle, foot].forEach(function (part) { panel.appendChild(part); });
    root.appendChild(panel); document.body.appendChild(root);
  }
  function fill(host, parts) { host.textContent = ''; parts.forEach(function (p) { if (p) host.appendChild(p); }); }
  /* The button somebody pressed is made again with the page, so the keyboard goes back to its twin. */
  function keep(run) {
    var at = document.activeElement, inside = at && root.contains(at) && !(box && box.contains(at));
    function name(e) { return e.tagName + (e.getAttribute('aria-label') || e.textContent); }
    var was = inside ? name(at) : '';
    run();
    if (!was) return;
    var twin = Array.from(root.querySelectorAll('button,input')).filter(function (e) { return name(e) === was && !e.disabled; })[0];
    if (twin) twin.focus({preventScroll: true});
  }
  function draw() {
    if (!root || !isOpen() || K.pressed(root, draw)) return;
    keep(function () {
      var all = steps(), at = all.indexOf(step), missing, next, back, quit;
      if (at < 0) { step = all[at = 0]; }
      stepLine.textContent = 'Step ' + (at + 1) + ' of ' + all.length;
      fill(side, all.map(function (k) {
        var b = el('button', 'pictured' + (k === step ? ' on' : ''), NAMES[k]), words = sum(k);
        window.thornswoodIcons.into(b, 'creation-' + k);
        if (words) b.appendChild(el('small', need(k) ? '' : 'ok', words));
        b.onclick = function () { go(k); };
        return b;
      }));
      fill(content, PAGES[step]());
      missing = need(step);
      quit = K.press(closing ? 'Closing Skyrim' : 'Close Skyrim', askQuit, 'bad'); quit.disabled = closing || !!sentAt;
      back = at ? K.press('Back', function () { go(all[at - 1]); }) : '';
      if (step !== 'review') next = K.press('Next', function () { go(all[at + 1]); }, 'primary');
      else next = door() ? K.press(ending ? 'Off you go' : sentAt ? 'Sent' : 'Confirm', ask, 'primary') : K.press('Go to the doors', toDoors, 'primary');
      next.disabled = !!missing || !!sentAt || ending;
      fill(foot, [quit, el('span', 'spacer'), missing || said ? el('span', 'bad', missing || said) : null, back || null, next]);
    });
  }

  function isOpen() { return !!root && root.className === 'on'; }
  function open() {
    if (!creating() || isOpen() || mine.hallDoors && mine.hallDoors.walking) return;
    build();
    root.className = 'on';
    draw();
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }
  function down() {
    if (!isOpen()) return;
    shutBox(); root.className = '';
    tell('closed');
  }
  /* The server's view, on every write. */
  function changed(view, before) {
    mine = view;
    if (!creating()) {
      if (before && before.creating && isOpen()) { ending = true; shutBox(); }
      down(); marks = fresh(); seeded = ending = false; sentAt = 0; step = 'prof';
      return;
    }
    if (!seeded) { seeded = true; if (view.picks) marks = Object.assign(fresh(), view.picks); }
    if (placing && placing.indexOf(JSON.stringify(view.points)) !== 1) placing = '';
    var note = view.note, old = before && before.note, had = before && before.hallDoors, doors = view.hallDoors;
    if (note && note.text && (!old || old.at !== note.at || old.text !== note.text)) { said = 'No: ' + note.text + '.'; sentAt = 0; placing = ''; }
    if (doors && doors.walking) { down(); return; }
    draw();
    // A door was opened: the panel comes back on the question whether they are ready.
    if (doors && doors.choice && (!had || had.choice !== doors.choice)) {
      step = 'review';
      open(); draw();
      if (!need('review')) ask();
    }
  }

  var CSS = [
    '&{position:fixed;inset:0;z-index:2147483000;display:none;background:var(--veil)}',
    '&.on{display:grid;place-items:center;place-content:center}',
    '&>.panel{position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:min(calc(var(--width)*var(--wide,1)),calc(var(--sw,100vw) - 72px));height:calc((var(--sh,100vh) - 72px)*var(--tall,1));max-height:calc(var(--sh,100vh) - 72px);padding:4px 26px 0;border-radius:calc(var(--round) + 4px);background:linear-gradient(180deg,var(--win1),var(--win2));box-shadow:0 30px 90px rgba(0,0,0,.65)}',
    '& h2{flex:none;display:flex;align-items:baseline;gap:12px;margin:0;padding:14px 0 12px;border-bottom:1px solid var(--rowline);color:var(--bright);font:400 calc(var(--size,15px) + 11px) var(--head);letter-spacing:.03em}',
    '& h2 .dim{font:max(12px,calc(var(--size) - .5px)) var(--font);letter-spacing:0}',
    // As large as the usual words of the character choice (Patrick, 27 Dec 2026, C of three sizes side by side); Font size and Menu size go on top.
    '&>.panel>h2,&>.panel>.middle,&>.panel>.foot,& .menu-leave>.card{zoom:1.36}',
    '& .middle{display:flex;gap:20px;flex:1;min-height:0}',
    '& .side{box-sizing:border-box;width:max(200px,min(calc(var(--size)*15),33%));padding:14px 14px 14px 0;border-right:1px solid var(--rowline);overflow:hidden auto}',
    '& .side button{flex:none;color:var(--bright);font:max(12px,calc(var(--size) + 2px))/1.4 var(--head)}', '& .side button:focus-visible{outline-offset:-2px}',
    '& .side small{display:block;color:var(--dim);font:max(12px,calc(var(--size,15px) - 1.5px)) var(--font);overflow-wrap:anywhere}', '& .side .on small{color:var(--text)}', '& .side small.ok{color:var(--ok)}',
    '& .content{flex:1;min-width:0;overflow:auto;padding:16px 4px 16px 2px;display:flex;flex-direction:column;gap:14px}', '& .content>*{flex:none}',
    '& .foot{flex:none;display:flex;align-items:center;gap:8px;padding:10px 0 20px;border-top:1px solid var(--rowline)}',
    '& .bar h4{flex:1}', '& .tag{display:inline-flex;align-items:center;height:21px;padding:0 8px;border-radius:999px;background:var(--panel2);font-size:max(12px,calc(var(--size,15px) - 2px));white-space:nowrap}',
    '& .choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(calc(var(--size)*12.5),23%),1fr));gap:12px}',
    '& .choice{display:flex;flex-direction:column;gap:4px;margin:0;padding:12px 14px 13px;border:1px solid var(--tileline);border-radius:var(--round);background:var(--tile);color:var(--text);font:inherit;line-height:1.35;text-align:left;overflow-wrap:anywhere;cursor:pointer}',
    '& .choice b{color:var(--bright);font:400 max(12px,calc(var(--size) + 5px)) var(--head)}', '& .choice small{color:var(--dim);font-size:max(12px,calc(var(--size,15px) - .5px))}',
    '& .choice.on{border-color:var(--acc);background:var(--lit);box-shadow:inset 0 0 0 1px var(--acc)}', '& .choice.later{border-style:dashed}', '& .choice:disabled{cursor:default}',
    '& .tick{display:flex;align-items:center;gap:8px;cursor:pointer}', '& .sheet-name{color:var(--acc);font:600 var(--size) var(--font)}',
    '& td b{color:var(--bright);font-weight:600}', '& td h4{padding:10px 0 0;border:0}', '& td .bad{color:var(--bad)}',
    '& .pips{display:inline-flex;gap:3px;margin-right:4px;vertical-align:middle}', '& .pips i{box-sizing:border-box;width:12px;height:12px;border:1px solid var(--edge);border-radius:2px}',
    '& .pips .own{background:var(--acc)}',
    '& .kit{margin:0;padding:0 0 0 18px}', '& .kit li{padding:2px 0}',
    '& .menu-leave>.card{width:520px}'
  ].join('\n').split('&').join('#' + ID);

  window.thornswoodCreation = {open: open, close: function () { if (!creating()) down(); }, isOpen: isOpen, changed: changed};
  tell('refresh');
})();
