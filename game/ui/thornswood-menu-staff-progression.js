'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Progression: one character's class, profession, ranks, perks,
  skill tree and magic. Work and tree points are typed and go with Save; every
  other change goes at once. And why a bench will not show them a recipe. The
  rulebook answers each change, and staff never change themselves.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, KIND = {class: 'Class', profession: 'Profession', sister: 'Other half', secondary: 'Secondary'};

  /* A field that holds what the server has until somebody types in it. */
  function box(me, key, words, value) {
    var b = me.field(key, words, 54);
    if (me.typed[key] === undefined) b.value = String(value);
    return b;
  }
  /* What was typed and is not what the server has. */
  function edits(p, me) {
    var out = [];
    function look(key, value, change) {
      var t = me.typed[key];
      if (t !== undefined && t.trim() !== String(value)) out.push(Object.assign(change, {n: /^\d+$/.test(t.trim()) ? Number(t) : NaN}));
    }
    p.lanes.forEach(function (l) { if (l.need) look('work ' + l.key, l.work, {what: 'work', key: l.key, name: l.name, least: 0, most: l.need - 1}); });
    p.tree.forEach(function (k) { look('tree ' + k.key, k.points, {what: 'skill', key: k.key, name: k.name, least: k.placed, most: p.cap}); });
    return out;
  }
  function save(p, me) {
    var list = edits(p, me), wrong = list.filter(function (c) { return !(c.n >= c.least && c.n <= c.most); })[0];
    if (wrong) { me.no(wrong.name + ' is a whole number from ' + wrong.least + ' to ' + wrong.most + '.'); return; }
    if (!list.length) { me.no('Nothing was changed.'); return; }
    me.send('progress', {pid: p.pid, changes: list.map(function (c) { return {what: c.what, key: c.key, n: c.n}; })});
  }

  function ladder(p, may, me) {
    var who = ' #' + p.pid, prof = p.professions.filter(function (x) { return x.key === p.prof; })[0];
    function one(what) { me.send('progress', {pid: p.pid, changes: [what]}); }
    function pick(words, list, on, run) {
      if (!may) return (list.filter(function (x) { return x[0] === on; })[0] || ['', ''])[1];
      me.at[words] = on;
      return me.choice(words, words, (on ? [] : [['', 'None']]).concat(list), function (key) { me.at[words] = on; if (key) run(key); });
    }
    function named(list) { return list.map(function (x) { return [x.key, x.name]; }); }
    function setProfession(key, half) {
      var to = p.professions.filter(function (x) { return x.key === key; })[0];
      var names = half.split(',').map(function (h) { return to.halves.filter(function (x) { return x.key === h; })[0].name; }).join(' and ');
      K.confirmChoice('Make ' + p.name + ' ' + to.name + ', ' + names, 'They start it at Novice, and their ranks in the old one go.', function () { K.officeSay('/setprofession ' + key + ' ' + half + ' for' + who); });
      K.draw(true);
    }
    function which(l) {
      if (l.kind === 'class') return pick('Class', named(p.classes), p.cls, function (key) {
        K.confirmChoice('Make ' + p.name + ' ' + p.classes.filter(function (x) { return x.key === key; })[0].name, 'They start it at Novice, and their rank in the old one goes.', function () { K.officeSay('/setclass ' + key + ' for' + who); });
        K.draw(true);
      });
      if (l.kind === 'profession' && l.key === (p.mage ? p.schools[0] : p.half)) return [professions(l.name), ' ',
        pick(p.mage ? 'First school' : 'Half', named(prof.halves), l.key, function (key) { setProfession(p.prof, p.mage ? [key].concat(p.schools.slice(1)).join(',') : key); })];
      if (l.kind === 'profession') return pick('School ' + l.key, named(prof.halves), l.key, function (key) { setProfession(p.prof, p.schools.map(function (s) { return s === l.key ? key : s; }).join(',')); });
      return l.name;
    }
    function professions() {
      return pick('Profession', named(p.professions), p.prof, function (key) {
        var to = p.professions.filter(function (x) { return x.key === key; })[0];
        setProfession(key, key === 'mage' ? to.halves.slice(0, 2).map(function (h) { return h.key; }).join(',') : to.halves[0].key);
      });
    }
    var rows = p.lanes.map(function (l) { return {lane: l, kind: KIND[l.kind], which: which(l)}; });
    if (!p.cls) rows.unshift({kind: KIND.class, which: which({kind: 'class'})});
    if (!p.prof) rows.push({kind: KIND.profession, which: professions()});
    var on = p.lanes.filter(function (l) { return l.key === me.at.lane; })[0] || p.lanes[0], at = on ? p.ranks.indexOf(on.rank) : -1;
    return [K.heading('Class and profession'), K.table(['', 'Which', 'Rank', 'Work to next'], rows.map(function (r) {
      var l = r.lane;
      return {on: !!l && l === on, pick: l && function () { me.set({lane: l.key}); }, cells: [r.kind, r.which, l ? K.cap(l.rank) : '',
        l && l.need ? [may ? box(me, 'work ' + l.key, 'Work, ' + l.name, l.work) : String(l.work), el('span', 'dim', ' of ' + l.need)] : '']};
    })),
    may ? K.under('Change' + (on ? ' ' + on.name : ''), [
      on && at < p.ranks.length - 1 && K.press('Rank up', function () { K.officeSay('/craftstaff raise ' + p.pid + ' ' + on.key); }),
      on && at > 0 && K.press('Rank down', function () { one({what: 'lower', key: on.key}); }),
      p.changed.class > 0 && K.press('Give back the class change', function () { K.officeSay('/resetprogression class' + who); }),
      p.changed.profession > 0 && K.press('Give back the profession change', function () { K.officeSay('/resetprogression profession' + who); })
    ]) : null,
    may && p.secondaries.length ? K.line(me.choice('teach', 'Secondary', named(p.secondaries)), K.press('Add a secondary', function () {
      var key = me.at.teach;
      one({what: 'teach', key: p.secondaries.some(function (x) { return x.key === key; }) ? key : p.secondaries[0].key});
    })) : null];
  }
  function perks(p, may, me) {
    return [K.heading('Perks'), K.table(['Perk', 'State', {end: true, words: ''}], p.perks.map(function (k) {
      var skill = p.tree.filter(function (x) { return x.key === k.skill; })[0];
      function put(n) { return function () { me.send('progress', {pid: p.pid, changes: [{what: 'skill', key: k.skill, n: n}]}); }; }
      return [k.name, k.has ? el('span', 'ok', 'has it') : el('span', 'dim', skill ? 'with ' + k.from + ' full' : 'at Master'),
        may && skill ? k.has ? skill.placed < p.cap ? K.press('Take away', put(skill.placed)) : '' : K.press('Grant', put(p.cap)) : ''];
    }))];
  }
  function recipe(p, me) {
    var c = p.check, ask = me.field('recipe', 'What the recipe makes', 220);
    function check() { me.look({recipe: String(me.typed.recipe || '').trim()}); }
    ask.onkeydown = function (ev) { if (ev.key === 'Enter') check(); };
    return [K.heading('A recipe they cannot make'), K.line(ask, K.press('Check', check)),
      c ? c.rows.length ? K.table(['Recipe', 'Needs', 'Answer'], c.rows.map(function (x) {
        return [x.name, x.half ? x.half + (x.rank ? ', ' + K.cap(x.rank) : '') : '', !x.may ? x.why : x.stale ? el('span', 'bad', 'they may, and their game does not know it')
          : x.asks ? 'they may, once they have what the recipe itself asks for' : el('span', 'ok', 'they may')];
      })) : K.none('No profession recipe makes that') : null,
      c && c.more ? K.none('More match. Type more of the name.') : null,
      c && c.rows.some(function (x) { return x.stale; }) ? K.line(K.press('Hand their game the list', function () { K.officeSay('/craftstaff recipes ' + p.pid); })) : null];
  }

  K.staffPage('progression', function (d, me) {
    var p = d.person, may = d.may && p && !p.self, picked = me.pick.pid ? String(me.pick.pid) : '';
    me.at.pid = picked;
    K.show(
      K.line(el('span', 'lbl', 'Character'), me.choice('pid', 'Character', [['', 'Pick somebody']].concat(d.people.map(function (x) { return [String(x.pid), x.name + ' (' + x.pid + ')']; })), function (pid) {
        me.typed = {}; me.at.lane = ''; me.look({pid: Number(pid) || 0, recipe: ''});
      }), p && p.self ? el('span', 'faint', 'you: another staff member changes you') : null, null, may ? K.press('Save', function () { save(p, me); }, 'primary') : null),
      !p ? K.none(picked ? 'They are not in the world now' : '') : K.beside([ladder(p, may, me), perks(p, may, me)], [
        K.heading('Skill tree, ' + p.cap + ' points fill a skill'), K.table(['Skill', 'Points'], p.tree.map(function (k) {
          return [k.name + ' (' + k.group + ')', may ? box(me, 'tree ' + k.key, k.name, k.points) : String(k.points)];
        })),
        K.pairs([['Points to spend', String(p.points)]]),
        may ? K.line(box(me, 'points', 'Points to give', 1), K.press('Give points', function () {
          me.send('progress', {pid: p.pid, changes: [{what: 'points', n: Number(me.typed.points === undefined ? 1 : me.typed.points)}]});
        }), K.press('Reset the tree', function () {
          K.confirmChoice('Reset ' + p.name + '\u2019s skill tree', 'Every point in it goes back to them to spend.', function () { K.officeSay('/resetprogression tree #' + p.pid); });
        }, 'bad')) : null,
        K.heading('Magic'), K.pairs([['Spell points', p.mage ? String(p.spellPoints) : [p.spellPoints + ' ', el('span', 'faint', 'not a mage')]],
          p.mage ? ['College semester', p.semester > Date.now() ? ['opens in ', K.left(p.semester, 'now')] : 'open'] : null]),
        recipe(p, me)
      ]));
  });
})();
