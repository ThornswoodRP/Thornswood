'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Spells and recipes: the recipe book, the spell book, an Enchanter's
   staff spells, a mage's rituals, and the College with its lessons and teaching. A person sees the ones that are theirs. The
  recipes are the table scripts/dev/Build-ProfessionGuides.js writes; how far
  somebody's rank reaches into it is the server's.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, cap = K.cap;

  var RANKS = ['novice', 'advanced', 'expert', 'master'];
  var MOST = 80;            // rows of one table: a Platewright's book has 600
  var part = '', typed = '';

  function list(v) { return Array.isArray(v) ? v : []; }
  function at(rank) { return RANKS.indexOf(rank); }
  function faint(row) { return row.map(function (c) { return typeof c === 'string' && c ? el('span', 'faint', c) : c; }); }
  function matches(words) { return !typed || words.toLowerCase().indexOf(typed.toLowerCase()) >= 0; }
  function find(words) { return K.search(words, typed, function (v) { typed = v; K.draw(true); }); }

  // -- the recipe book
  function recipes() {
    var tables = window.ThornswoodTables, book = tables && tables.PROFESSION_GUIDES && tables.PROFESSION_GUIDES.recipes || {};
    var race = String((S.character.identity || {}).race || '').toLowerCase();
    var staves = {};
    list((S.character.staff || {}).mine).forEach(function (d) { staves[d] = true; });
    var halves = list((S.character.book || {}).halves);
    /* A row is [name, rank, needs, what else it waits for, race]. What else is 1, or the staff spell it binds. */
    function table(half) {
      var top = at(half.rank), rows = list(book[half.key]).filter(function (r) {
        return (!r[4] || !race || race.indexOf(r[4].toLowerCase()) >= 0) && matches(r[0] + ' ' + r[2]);
      }).map(function (r) {
        return {row: r, open: r[1] <= top && (!r[3] || !!staves[r[3]])};
      });
      rows.sort(function (a, b) { return b.open - a.open; });
      var shown = rows.slice(0, MOST).map(function (r) {
        var cells = [r.row[0], cap(RANKS[r.row[1]]), r.row[2]];
        return r.open ? cells : faint(cells);
      });
      return [K.heading(K.halfName(half.key)),
        shown.length ? K.table(['Recipe', 'Rank', 'Needs'], shown) : K.none(typed ? 'Nothing by that name' : 'None'),
        rows.length > MOST ? el('div', 'dim', K.number(rows.length - MOST) + ' more') : null];
    }
    return [[find('Find a recipe')], halves.length ? K.beside.apply(null, halves.map(table)) : K.none('None yet')];
  }

  // -- the spell book
  function known() {
    var got = S.character.spells, out = {};
    if (got) Object.keys(got).forEach(function (k) { if (got[k] === true) out[k] = true; });
    return out;
  }
  /* Every spell the book lists, the College's and then a tradition's: {name, school, rank, from}. */
  function book() {
    var out = [], seen = {}, schools = K.tables().spells.schools;
    Object.keys(schools).forEach(function (school) {
      RANKS.forEach(function (rank) {
        list(schools[school][rank]).forEach(function (name) { seen[name] = true; out.push({name: name, school: school, rank: rank}); });
      });
    });
    list(S.character.traditions).forEach(function (t) {
      list(t.spells).forEach(function (s) { if (!seen[s.name] && at(s.rank) >= 0) out.push({name: s.name, school: s.school, rank: s.rank, from: t.name}); });
    });
    return out;
  }
  function cells(s) { return [s.name, cap(s.school), cap(s.rank)]; }
  /* What a spell waits for, or nothing: the rank, and then one spell of the rank below. */
  function waits(rank, mine, holds) {
    if (at(rank) > at(mine)) return 'needs ' + cap(rank);
    return at(rank) && !holds(RANKS[at(rank) - 1]) ? 'Needs ' + (at(rank) === 1 ? 'a ' : 'an ') + cap(RANKS[at(rank) - 1]) + ' spell' : '';
  }
  function learnable(rows, have, button) {
    return rows.length ? rows.slice(0, MOST).map(function (r) {
      if (r.why) return faint(cells(r).concat(r.why));
      var b = K.press(button.words + ', 1 point', function () { K.pick(button.line(r)); }, 'primary');
      b.disabled = have < 1 || K.picking();
      return cells(r).concat(b);
    }) : null;
  }
  function order(rows) { return rows.sort(function (a, b) { return !!a.why - !!b.why || at(a.rank) - at(b.rank); }); }
  function spells() {
    var c = S.character, mine = known(), all = book(), from = c.spellFrom || {}, have = Number(c.spellPoints) || 0;
    var lost = list(K.tables().spells.lost);
    var schools = list(c.schools).concat(all.map(function (s) { return s.school; }).filter(function (s, i, a) {
      return a.indexOf(s) === i && list(c.schools).indexOf(s) < 0 && (c.ranks || {})[s];
    }));
    function holds(school) { return function (rank) { return all.some(function (s) { return s.school === school && s.rank === rank && mine[s.name]; }); }; }
    var got = all.filter(function (s) { return mine[s.name] && matches(s.name + ' ' + s.school); });
    var open = c.profession !== 'mage' ? [] : order(all.filter(function (s) {
      return !mine[s.name] && lost.indexOf(s.name) < 0 && schools.indexOf(s.school) >= 0 && matches(s.name + ' ' + s.school);
    }).map(function (s) {
      s.why = waits(s.rank, (c.ranks || {})[s.school] || 'novice', holds(s.school));
      return s;
    }));
    var rows = learnable(open, have, {words: 'Learn', line: function (s) { return 'spell ' + s.name; }});
    return [[K.stat('Spell points: ' + have), find('Find a spell')], K.beside(
      [K.heading('Known'), got.length ? K.table(['Spell', 'School', 'Rank', 'From'], got.map(function (s) { return cells(s).concat(s.from || from[s.name] || ''); })) : K.none('None')],
      c.profession === 'mage' ? [K.heading('Can learn now'), rows ? K.table(['Spell', 'School', 'Rank', ''], rows) : K.none('None')] : null)];
  }

  // -- an Enchanter's staff spells
  function staves() {
    var b = S.character.staff, mine = {}, have = Number(b.points) || 0;
    list(b.mine).forEach(function (d) { mine[d] = true; });
    var all = list(b.spells).map(function (r) { return {desc: r[0], name: r[1], rank: r[2], school: r[3]}; });
    function holds(rank) { return all.some(function (s) { return s.rank === rank && mine[s.desc]; }); }
    var got = all.filter(function (s) { return mine[s.desc]; });
    var open = order(all.filter(function (s) { return !mine[s.desc]; }).map(function (s) { s.why = waits(s.rank, b.rank, holds); return s; }));
    var rows = learnable(open, have, {words: 'Unlock', line: function (s) { return 'staffspell ' + s.desc; }});
    return [[el('span', 'dim', 'Bladebinder, ' + cap(b.rank)), K.stat('Staff spell points: ' + have)], K.beside(
      [K.heading('Unlocked'), got.length ? K.table(['Staff spell', 'School', 'Rank'], got.map(cells)) : K.none('None')],
      [K.heading('Can unlock now'), rows ? K.table(['Staff spell', 'School', 'Rank', ''], rows) : K.none('None')])];
  }

  // -- the College
  function hall(name) { return cap(String(name).replace(/^the /, '')); }
  /* A master's lessons (#10543): what is open, and a button for each school this mage could teach where they stand. */
  function lessons(v) {
    var open = v.lessons || {}, rows = list(open.rows), teach = list(open.teach);
    return [K.heading('Lessons'), rows.length ? K.table(['Hall', 'School', 'Master', 'Your semester', {end: true}], rows.map(function (l) {
      return [hall(l.hall), cap(l.school), l.mine ? 'You' : l.teacher, l.mine ? '' : l.ready ? (l.ready > Date.now() ? K.left(l.ready, 'Now') : 'When it opens') : '',
        l.mine ? K.twice('End', 'Press again to end', function () { K.pick('lesson end'); }) : ''];
    })) : K.none('None'), teach.length ? K.line.apply(null, [el('span', 'dim', 'Open a Lesson')].concat(teach.map(function (school) {
      var b = K.press(cap(school), function () { K.pick('lesson open ' + school); }, 'primary');
      b.disabled = K.picking();
      return b;
    }))) : null];
  }
  /* The spells this mage could teach the mages near them (#10541), as the server's near list names them. */
  function teaching() {
    var near = window.thornswoodParty ? list((window.thornswoodParty.view() || {}).near) : [], rows = [], names = {};
    near.forEach(function (who) {
      names[who.name] = (names[who.name] || 0) + 1;
      list(who.teach).forEach(function (name) { rows.push({who: who, name: name}); });
    });
    if (S.character.profession !== 'mage') return null;
    return [K.heading('Teach a spell'), rows.length ? K.table(['Who', 'Spell', {end: true}], rows.slice(0, MOST).map(function (r) {
      var b = K.press('Offer', function () { K.pick('teach ' + r.who.id + ' ' + r.name); }, 'primary');
      b.disabled = K.picking();
      return [names[r.who.name] > 1 ? r.who.name + ', ' + r.who.p : r.who.name, r.name, b];
    })) : K.none('Nobody near you can learn one from you')];
  }
  function college() {
    var v = S.character.college, opens = Number(v.opens) || 0, taken = list(v.taken), schools = list(v.schools), mine = known();
    return [[], K.beside(
      [K.heading('Semester'), K.pairs([
        ['Next opens', opens > Date.now() ? K.left(opens, 'Now') : 'Now'],
        ['Gives', v.gain + (v.gain === 1 ? ' spell point' : ' spell points')],
        ['Desks', list(v.halls).map(hall).join(', ')]]),
        K.heading('Schools'), K.table(['School', 'Rank', 'Price', 'Spells'], schools.map(function (school) {
          var off = Number((v.cheaper || {})[school]) || 0;
          return [cap(school), K.rankOf(school) || 'Novice', off ? off + '% less' : 'Full', K.number(book().filter(function (s) { return s.school === school && mine[s.name]; }).length) || '0'];
        })), teaching()],
      [lessons(v), K.heading('Semesters taken'), taken.length ? K.table(['Started', 'Where', 'Points'], taken.map(function (t) { return [K.day(t.at), hall(t.where), t.gain]; })) : K.none('None')])];
  }

  // -- the rituals that take three mages
  function rituals() {
    var v = S.character.rituals, c = v.circle;
    var rows = list(v.rows).map(function (r) {
      var waits = r.ready + (S.ahead || 0) > Date.now();
      var b = waits ? K.left(r.ready, 'Now') : K.press('Begin', function () { K.net('/ritual begin ' + r.id); }, 'primary');
      if (!waits) b.disabled = !!c;
      return [r.name, r.does, b];
    });
    return [[
      c ? K.stat([c.name + ' \u00b7 ', c.ends ? K.left(c.ends, 'closing') : c.mages + ' of 3 mages']) : null,
      v.ward ? K.stat(['This building is warded \u00b7 ', K.left(v.ward, 'over')]) : null
    ].filter(Boolean), [
      K.table(['Ritual', 'What it does', 'Ready'], rows),
      el('div', 'dim', 'Three mages stand together, each with a filled soul gem, and stay in the circle for two minutes. Each ritual once a day.')
    ]];
  }

  function parts() {
    var c = S.character, out = [];
    if (c.book) out.push(['recipes', 'Recipe book']);
    if (c.profession === 'mage' || Object.keys(known()).length || Number(c.spellPoints)) out.push(['spells', 'Spell book']);
    if (c.staff) out.push(['staves', 'Staff spells']);
    if (c.college) out.push(['college', 'College']);
    if (c.rituals) out.push(['rituals', 'Rituals']);
    return out;
  }
  function view() {
    var have = parts();
    if (!have.some(function (p) { return p[0] === part; })) part = have.length ? have[0][0] : '';
    var draw = {recipes: recipes, spells: spells, staves: staves, college: college, rituals: rituals}[part], page = draw ? draw() : [[], K.none('None yet')];
    var chips = have.length > 1 ? K.chips(have, part, function (k) { part = k; typed = ''; K.draw(true); }) : '';
    K.show(chips || page[0].length ? K.line.apply(null, [chips, null].concat(page[0])) : null, page.slice(1));
  }

  K.page({
    name: 'spells and recipes', views: {'from:learning': view},
    left: function (t) { if (t && t.source === 'learning') typed = ''; },
    // Who is near, for Teach a spell, is the social view's.
    chosen: function (t) { if (t.source === 'learning') K.net('/party refresh'); return false; },
    drawnFrom: function (t) {
      var c = S.character;
      return t.source === 'learning' ? {data: [c.book, c.spells, c.spellPoints, c.spellFrom, c.staff, c.college, c.rituals, c.traditions, c.ranks, c.schools, c.note, K.picking(), c.college && window.thornswoodParty ? list((window.thornswoodParty.view() || {}).near).map(function (n) { return [n.id, n.name, n.teach]; }) : null]} : null;
    }
  });
  K.share({learningParts: parts, openCollege: function () { part = 'college'; K.choose('skill-spells'); }});
})();
