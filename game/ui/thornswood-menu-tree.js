'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Skill tree: a branch of skills in columns with a ring of points each,
  the picked skill beside them, and the unlocks. The branches, what a point
  gives and why one cannot go in are the server's (treeBranches).
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var tab = 'Body', chosen = '';
  var LETS = {
    ride: 'Mount and ride any horse you may use', locks: 'Try any lock with a lockpick', rob: 'Take from somebody\'s pockets',
    sneak: 'A hit nobody saw coming deals more', dual: 'A weapon in each hand', saddle: 'Swing and shoot while riding',
    swim: 'No sinking in a full heavy set', bow: 'Two bows ready, swapped at once',
    fisher_1: 'Fish at a fishing spot', fisher_2: 'Opens Sea Experience', fisher_3: 'A wider zone', fisher_4: 'A quarter more fishing XP',
    fisher_5: 'Two fish on one catch in four', fisher_6: 'A wider zone still, and a slower fish', fisher_7: 'More chests, and gold on some catches', fisher_8: 'More rare fish, and gold for a perfect catch'
  };
  /* The perks that wait, by the server's name for each. */
  var CLOCKS = {vitality: 'cheatdeath', capacity: 'archmagesvessel', efficiency: 'fontofmagic', vigor: 'secondwind'};

  var COLOURS = {health: '#c76a57', magicka: '#6f93c9', stamina: '#86b979', weapons: '#d39a5a', defence: '#b0a27c',
    brawling: '#c9a6e0', schools: '#6f93c9', thieving: '#8fb2de'};

  function ring(points, of) {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), step = 360 / of, gap = Math.min(5, step / 5);
    function put(tag, attributes, words) {
      var e = document.createElementNS(NS, tag);
      for (var k in attributes) e.setAttribute(k, attributes[k]);
      if (words !== undefined) e.textContent = words;
      svg.appendChild(e);
    }
    function at(degrees) {
      var a = degrees * Math.PI / 180;
      return (22 + 18 * Math.cos(a)).toFixed(2) + ' ' + (22 + 18 * Math.sin(a)).toFixed(2);
    }
    svg.setAttribute('viewBox', '0 0 44 44'); svg.setAttribute('class', 'ring'); svg.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < of; i++) {
      put('path', {d: 'M' + at(-90 + i * step + gap) + ' A18 18 0 0 1 ' + at(-90 + (i + 1) * step - gap), 'class': i < points ? 'lit' : ''});
    }
    put('text', {x: 22, y: 27, 'text-anchor': 'middle', 'class': points ? 'some' : ''}, points);
    return svg;
  }
  /* The unlock a skill still waits for, by name, or ''. */
  function lockedBy(skill) {
    var id = skill.needs && skill.needs.unlock;
    var held = id && (S.character.unlocks || []).some(function (u) { return u.id === id && u.owned; });
    return id && !held ? skill.needs.name : '';
  }
  function skillRow(skill, on) {
    var n = skill.points, lock = lockedBy(skill), name = el('span', 'bright', skill.name), b = el('button', 'skill-row' + (on ? ' on' : '') + (lock ? ' locked' : '')), words = el('span');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('data-skill', skill.key);
    b.setAttribute('aria-label', skill.name + ', ' + n + ' of ' + skill.cap);
    b.appendChild(ring(n, skill.cap));
    if (lock) name.appendChild(el('small', 'faint', ' needs ' + lock));
    words.appendChild(name);
    words.appendChild(el('span', 'perk ' + (skill.perk.held ? 'ok' : 'dim'), (skill.perk.held ? '\u2726 ' : '\u25cb ') + skill.perk.name));
    b.appendChild(words);
    b.onclick = function () { chosen = skill.key; K.draw(true); };
    return b;
  }
  function waits(skill) {
    var id = CLOCKS[skill.key], clock = id && (S.character.perkClocks || {})[id];
    if (!clock || skill.points < skill.cap) return null;
    if (Number(clock.until) + (S.ahead || 0) > Date.now()) return K.line(el('span', 'ok', 'Running'), K.left(clock.until, ''));
    if (Number(clock.ready) + (S.ahead || 0) > Date.now()) return K.line(el('span', 'dim', 'Back in'), K.left(clock.ready, 'ready'));
    if (id !== 'fontofmagic') return el('div', 'ok', 'Ready');
    var use = K.press('Start it', function () { K.pick('perk ' + id); }, 'primary');
    use.disabled = K.picking();
    return K.line(el('span', 'ok', 'Ready'), use);
  }
  function heavy(gate) {
    return el('div', 'dim', gate.map(function (g, i) {
      return 'Weapons of weight ' + g.weight + (i ? ' to ' + (gate[i - 1].weight - 1) : ' and up') + ' need ' + g.might;
    }).join('. ') + '.');
  }
  /* Why a point cannot go in, in the drawing's words where it is an unlock or a school. */
  function needs(skill) {
    var lock = lockedBy(skill);
    if (lock) return el('div', 'bad', 'Needs the unlock ' + lock);
    if (skill.needs && skill.needs.unlock) return el('div', 'dim', 'Unlocked: ' + skill.needs.name);
    if (!skill.open && skill.why && skill.points < skill.cap) return el('div', 'bad', skill.why);
    return skill.needs && skill.needs.school ? el('div', 'dim', 'Hold the school') : null;
  }
  function detail(group, skill) {
    var n = skill.points, most = skill.cap, p = skill.perk, rows = [], does = el('div'), last = null;
    for (var i = 1; i <= most; i++) {
      rows.push([el('span', i <= n ? 'ok' : '', i), i < most ? skill.perPoint : [skill.perPoint + ', and ', el('span', 'ok', p.name)]]);
    }
    does.appendChild(el('div', 'bright strong', p.name)); does.appendChild(el('div', 'dim', p.does));
    if (p.inGame === false) does.appendChild(el('div', 'faint', 'Not in the game yet'));
    if (lockedBy(skill)) last = K.button('Go to Unlocks', function () { tab = 'Unlocks'; K.draw(true); });
    else if (n >= most) last = el('span', 'ok', 'Full');
    else if (!(Number(S.character.points) > 0)) last = K.none('No points to spend');
    else if (skill.open) {
      last = K.button('Spend a point', function () { K.pick('spend ' + skill.key); }, 'primary');
      last.disabled = K.picking();
    }
    var gate = K.tables().gates[skill.key];
    var card = K.sheet(skill.name, '', [
      el('div', 'dim', group.name + ' \u00b7 ' + n + ' of ' + most),
      K.table(['Point', 'Gives'], rows), does, waits(skill), gate ? heavy(gate) : null, needs(skill), last ? K.line(last) : null]);
    card.classList.add('skill-detail');
    return card;
  }
  function columns(branch) {
    var found = null;
    branch.groups.forEach(function (g) { g.skills.forEach(function (s) { if (s.key === chosen) found = [g, s]; }); });
    if (!found) { found = [branch.groups[0], branch.groups[0].skills[0]]; chosen = found[1].key; }
    var line = el('div', 'cols tree');
    branch.groups.forEach(function (g) {
      var spent = g.skills.reduce(function (n, s) { return n + s.points; }, 0), of = g.skills.reduce(function (n, s) { return n + s.cap; }, 0);
      var card = el('div', 'card branch');
      if (COLOURS[g.key]) card.style.setProperty('--branch', COLOURS[g.key]);
      card.appendChild(K.line(el('span', 'branch-name', g.name), null, el('span', 'dim', spent + ' of ' + of)));
      g.skills.forEach(function (s) { card.appendChild(skillRow(s, s.key === chosen)); });
      line.appendChild(card);
    });
    line.appendChild(detail(found[0], found[1]));
    return line;
  }
  function nameOfUnlock(id) { return S.character.unlocks.filter(function (u) { return u.id === id; }).map(function (u) { return u.name; })[0] || ''; }
  function unlocks() {
    var points = Number(S.character.points) || 0;
    return K.table(['Unlock', 'Lets you', 'Needs', 'Cost', {end: true}], S.character.unlocks.map(function (u) {
      var last;
      if (u.owned) last = el('span', 'ok', 'Unlocked');
      else if (u.blocked || !u.available) last = el('span', 'faint', u.blocked ? 'needs ' + u.blocked : u.reason || 'Not yet');
      else {
        last = K.press('Unlock', function () { K.pick('unlock ' + u.id); }, 'primary');
        last.disabled = points < u.cost || K.picking();
      }
      return [u.name, el('span', 'dim', LETS[u.id] || ''), el('span', 'dim', u.needs.map(nameOfUnlock).join(' and ')), u.given ? el('span', 'ok', 'free') : u.cost + (u.cost === 1 ? ' point' : ' points'), last];
    }));
  }
  function view() {
    var c = S.character, from = c.pointOrigins, count = el('span', 'big count', Number(c.points) || 0);
    var said = ' to spend';
    if (from && from.ranks !== null) said += ' \u00b7 ' + (from.creation + from.ranks) + ' earned \u00b7 ' + from.creation + ' at creation, ' + from.ranks + ' from ranks';
    count.appendChild(el('span', 'dim', said));
    var branches = c.treeBranches, tabs = branches.map(function (b) { return b.name; }).concat(Array.isArray(c.unlocks) ? 'Unlocks' : []);
    if (tabs.indexOf(tab) < 0) tab = tabs[0];
    var head = K.line(count, null, K.chips(tabs.map(function (t) { return [t, t]; }), tab, function (t) { tab = t; K.draw(true); }));
    var level = c.fishingLevel === undefined ? null : K.line(K.stat('Fishing level ' + c.fishingLevel));
    if (tab === 'Unlocks') K.show(head, unlocks(), level, K.changes()); else K.show(head, columns(branches[tabs.indexOf(tab)]));
  }

  K.css([
    '.cols.tree{align-items:flex-start}',
    '.branch{--branch:var(--acc);flex:1;min-width:0;gap:2px;padding:12px 10px 8px;border-top:3px solid var(--branch)}',
    '.branch>.bar{min-height:0;margin:0 6px 6px}', '.branch-name{color:var(--bright);font:max(12px,calc(var(--size) + 4px)) var(--head)}',
    '.skill-row{display:flex;align-items:center;gap:12px;width:100%;margin:0;padding:7px 8px;border:1px solid transparent;border-radius:var(--round);background:none;color:var(--text);font:inherit;text-align:left;cursor:pointer}',
    '.skill-row.on{border-color:var(--edge);background:var(--accsoft)}',
    '.skill-row>span>span{display:block}', '.skill-row .perk,.skill-row small{font-size:12px}', '.skill-row.on .perk.dim{color:var(--text)}', '.skill-row.locked{opacity:.75}',
    '.ring{flex:none;width:40px;height:40px}', '.ring path{fill:none;stroke:rgba(127,127,127,.28);stroke-width:4;stroke-linecap:round}',
    '.ring path.lit{stroke:var(--branch)}', '.ring text{fill:var(--faint);font:13px var(--head)}', '.ring text.some{fill:var(--bright)}',
    '.skill-detail{box-sizing:border-box;flex:none;width:280px}', '.skill-detail .sheet-name{font:max(14px,calc(var(--size) + 5px)) var(--head)}', '.skill-detail table{margin:0}', '.strong{font-weight:600}'
  ].map(function (r) { return '#' + K.ID + ' ' + r; }).join('\n'));
  K.page({
    name: 'skill tree', views: {'from:tree': view},
    drawnFrom: function (t) {
      var c = S.character;
      return t.source === 'tree' ? {data: [c.treeBranches, c.points, c.pointOrigins, c.unlocks, c.fishingLevel, c.changeChoices, c.perkClocks, c.note, K.picking()]} : null;
    }
  });
})();
