'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The number settings staff change (XP, Needs, Fishing, Skill tree and the
  rest), drawn from the server menu block's own list of fields, and the row that
  ties Crafting's pages together and Combat's.

    K.settingsDraft(key, page, line, plain)   what is typed on a settings page the server keeps by
                              revision, till that revision is saved:
        open()           before each drawing: a saved draft goes, a refused one stays
        value(id, now)   what is typed for it, or what the server has
        set(id, value, now)   null is the default
        locked()         somebody else saved first, a save is on its way, or the page is broken
        bar(left, defaults, right)   the bar over the page
      plain keeps Save from standing out, as on Roles.
      page() is the server's part of the view, line(revision, edits) the command, with edits
      as [[id, value], ...]; it says what is wrong itself and answers '' then.

  A page is one bar (find, what is unsaved, Undo, Reset to defaults, Save) and
  its fields under their headings, in two columns. A page with too many for one
  screen is cut into parts, picked over the bar.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, fmt = K.fmt, own = K.own, drawFoot = K.drawFoot, draw = K.draw,
      choose = K.choose, tabOf = K.tabOf;

  // ------------------------------------------------- pages that go together --
  var COMBAT = [['equipment', 'Weapons'], ['spellDamage', 'Spells'], ['combat-rules', 'Whole Server']];
  var CRAFTING = [['fishing', 'Fishing'], ['crafting', 'Recipes']];
  function ruleFamily(key) {
    if (['fishing', 'crafting', 'craftwork'].indexOf(key) >= 0) return 'Crafting';
    if (['equipment', 'spellDamage', 'combat-rules'].indexOf(key) >= 0) return 'Combat';
    return '';
  }
  function pageOf(key) { return S.view && S.view.pages && S.view.pages[key]; }
  function fieldsOf(key) { var page = pageOf(key); return page && Array.isArray(page.fields) ? page.fields : []; }
  function whole() { return !!S.character && !S.character.creating; }
  function ruleSubnav(key) {
    var family = ruleFamily(key);
    if (!family || !whole()) return null;
    var labels = family === 'Crafting' ? CRAFTING.slice() : COMBAT;
    if (family === 'Crafting' && tabOf('craftwork')) {
      partsOf('craftwork').forEach(function (p) { labels.push(['craftwork', window.thornswoodTheme.title(p.name)]); });
    }
    var row = el('div', family === 'Crafting' ? 'rule-subnav' : 'rule-subnav chips');
    row.setAttribute('role', 'tablist');
    row.setAttribute('aria-label', family + ' settings');
    labels.forEach(function (pair) {
      if (!tabOf(pair[0])) return;
      var selected = key === pair[0] && (key !== 'craftwork' || partOf('craftwork').name === pair[1]);
      var button = K.navButton(row, pair[1], selected, 'data-rule-page', function () {
        if (pair[0] === 'craftwork') {
          at.craftwork = pair[1];
          if (key === 'craftwork') { draw(true); return; }
        }
        choose(pair[0]);
      });
      button.classList.add(family === 'Crafting' ? 'tsbtn' : 'chip');
    });
    return row;
  }

  // ---------------------------------------------------- a page and its parts --
  /*
    A page's fields on the tables of thornswood-menu-rule-tables.js, made once
    for each answer of the server: parts [{ name, columns: [[block, ...], ...] }],
    a block { title, heads, rows: [{ words, cells: [field or null, ...] }] }, and
    every field with the words it is found and refused by. A field no table has
    a place for goes under the server's own heading.
  */
  var REST = 'The rest', PAUSE = 'needs.paused', made = {};
  function placed(f, words, title, unit, cell) {
    return Object.assign({}, f, {label: words, group: title || f.group, unit: unit, times: cell[1] || 1, by: cell[2] || 1});
  }
  function pageParts(key) {
    var page = pageOf(key), kept = made[key];
    if (kept && kept.page === page) return kept;
    var left = {}, all = [], parts = [];
    // The pause is a button over the page (pauseLine), not one of its numbers.
    fieldsOf(key).forEach(function (f) { if (f.key !== PAUSE) left[f.key] = f; });
    function cellOf(cell, words, title, unit) {
      cell = Array.isArray(cell) ? cell : [cell];
      var f = own(left, cell[0]) ? left[cell[0]] : null;
      if (!f) return null;
      delete left[cell[0]];
      f = placed(f, words, title, unit, cell);
      all.push(f);
      return f;
    }
    function blockOf(b) {
      var title = b.title, rows = b.rows;
      if (b.each) {
        rows = Object.keys(left).filter(function (k) { return b.each.test(k); }).map(function (k) { return [left[k].label.replace(b.words, '')].concat(b.columns(b.each.exec(k)[1])); });
      }
      rows = rows.map(function (r) {
        var cells = b.heads ? r.slice(1).map(function (c, i) { return cellOf(c, r[0] + ', ' + b.heads[i + 1].toLowerCase(), title, b.heads[i + 1]); }) : [cellOf(r[1], r[0], title, r[2])];
        return {words: r[0], cells: cells};
      }).filter(function (r) { return r.cells.some(Boolean); });
      return rows.length ? {title: title, heads: b.heads, rows: rows} : null;
    }
    K.ruleTables(key).forEach(function (p) {
      parts.push({name: p.name, columns: [p.left || [], p.right || []].map(function (c) { return c.map(blockOf).filter(Boolean); })});
    });
    // What no table has a place for, by the server's headings: in the part of that name, or in one of its own.
    var groups = [];
    Object.keys(left).forEach(function (k) {
      var f = placed(left[k], K.cap(left[k].label), '', left[k].unit, []), g = groups.filter(function (x) { return x.name === f.group; })[0];
      if (!g) groups.push(g = {name: f.group, rows: []});
      g.rows.push({words: f.label, cells: [f]});
      all.push(f);
    });
    groups.forEach(function (g) {
      var name = K.ruleTables(key).length ? parts.some(function (p) { return p.name === g.name; }) ? g.name : REST : '';
      var part = parts.filter(function (p) { return p.name === name; })[0];
      if (!part) parts.push(part = {name: name, columns: [[], []]});
      part.spread = part.spread || !part.columns[0].length;
      part.columns[0].push({title: g.name === name || groups.length === 1 && !K.ruleTables(key).length ? '' : K.cap(g.name), rows: g.rows});
    });
    parts.forEach(function (p) { if (p.spread) p.columns = even(p.columns[0]); });
    parts = parts.filter(function (p) { return p.columns.some(function (c) { return c.length; }); });
    return made[key] = {page: page, parts: parts, fields: all};
  }
  /* The headings over two columns, each as full as the other. */
  function even(blocks) {
    if (blocks.length < 2) return [blocks, []];
    var size = blocks.reduce(function (n, b) { return n + b.rows.length + 2; }, 0), left = [], right = [], n = 0;
    blocks.forEach(function (b, i) {
      var mine = b.rows.length + 2;
      if (i === 0 || i < blocks.length - 1 && n + mine / 2 <= size / 2) { left.push(b); n += mine; } else right.push(b);
    });
    return [left, right];
  }
  var at = {}, find = {};
  function partsOf(key) { return pageParts(key).parts; }
  function partOf(key) {
    var parts = partsOf(key);
    return parts.filter(function (p) { return p.name === at[key]; })[0] || parts[0] || {name: '', columns: []};
  }
  function fieldsIn(part) {
    var out = [];
    part.columns.forEach(function (c) { c.forEach(function (b) { b.rows.forEach(function (r) { r.cells.forEach(function (f) { if (f) out.push(f); }); }); }); });
    return out;
  }

  /* A number as the page shows it, and what is typed as the server keeps it. */
  function shown(f, value) { return fmt(Number(value) * f.times / f.by); }
  function kept(f, typed) { return String(typed).trim() && isFinite(Number(typed)) ? String(Number(typed) * f.by / f.times) : typed; }
  /* The two ends as the page shows them: a loss shown as what is taken has them the other way round. */
  function ends(f) { return f.times < 0 ? [shown(f, f.max), shown(f, f.min)] : [shown(f, f.min), shown(f, f.max)]; }
  function why(f, raw) {
    var n = Number(raw);
    return !String(raw).trim() || !isFinite(n) ? f.label + ' needs a number.'
      : n < f.min || n > f.max ? f.label + ' is from ' + ends(f).join(' to ') + '.'
      : f.integer && Math.floor(n) !== n ? f.label + ' is a whole number.' : '';
  }
  function told(words, kind) { S.status = words; S.statusKind = kind || ''; drawFoot(); }

  function boxOf(f, mine, changed) {
    if (!f) return '';
    var now = own(mine, f.key) ? mine[f.key] : f.value;
    if (f.unit === 'On sale') return K.toggle(f.label, Number(now) === 1, function (on) {
      if (Number(f.value) === (on ? 1 : 0)) delete mine[f.key]; else mine[f.key] = on ? '1' : '0';
      draw(true);
    });
    var box = el('input', 'num');
    box.type = 'number'; box.min = ends(f)[0]; box.max = ends(f)[1]; box.step = fmt(Math.abs(f.step * f.times / f.by));
    box.setAttribute('aria-label', f.label + (f.unit && f.label.toLowerCase().slice(-f.unit.length) !== f.unit.toLowerCase() ? ', ' + f.unit : '')); box.setAttribute('data-rule', f.key);
    box.title = 'Default ' + shown(f, f.def);
    box.value = String(now).trim() && isFinite(Number(now)) ? shown(f, now) : now;
    box.oninput = function () {
      if (box.value === shown(f, f.value)) delete mine[f.key]; else mine[f.key] = kept(f, box.value);
      changed();
    };
    return box;
  }
  /* One heading with its numbers: a row each with what it counts and what it starts at, or a table. */
  function block(b, defaults, mine, changed) {
    // The skills say more of themselves: the tree and branch they are on, and the perk a full one has.
    var skills = !b.heads && b.rows.every(function (r) { return r.cells[0].skill; });
    var heads = b.heads ? b.heads.concat({end: true}) : skills ? ['Tree', 'Branch', 'Skill', 'One point gives', '', 'Perk when full', 'Needs', {end: true}] : ['', '', ''].concat(defaults ? [''] : [], {end: true});
    return [b.title ? K.heading(b.title) : null, K.table(heads, b.rows.map(function (r) {
      var live = r.cells.some(function (f) { return f && f.live; }) ? el('span', 'mk live', 'Live') : null;
      if (b.heads) return [r.words].concat(r.cells.map(function (f) { var box = boxOf(f, mine, changed); if (box) box.classList.add('short'); return box; }), [live]);
      var f = r.cells[0], box = boxOf(f, mine, changed), first = el('span', 'faint whole', 'Default ' + shown(f, f.def));
      if (!skills) return [r.words, box, el('span', 'dim whole', f.unit)].concat(defaults ? [first] : [], [live]);
      return [el('span', 'dim', f.skill.tree), el('span', 'dim', f.skill.branch), f.skill.name, K.box('counted', [box, ' ', el('span', 'dim', f.skill.gives)], 'span'), first, f.skill.perk, el('span', 'dim', f.skill.needs), live];
    }))];
  }

  /*
    Whether hunger, thirst and rest count on this server, and the button that
    changes it at once. It is not typed and saved with the numbers, so what is
    typed on the page stays.
  */
  function pauseLine(key) {
    var f = fieldsOf(key).filter(function (x) { return x.key === PAUSE; })[0];
    if (!f) return null;
    var paused = Number(f.value) === 1;
    var button = K.button(paused ? 'Unpause' : 'Pause', function () {
      told(net('/menustaff save ' + key + ' ' + S.view.session + ' ' + S.view.revision + ' ' + PAUSE + '=' + (paused ? 0 : 1)) ? 'Sent.' : 'Could not send the change. Try again.', '');
    });
    button.setAttribute('data-pause', paused ? 'on' : 'off');
    return K.line(el('span', '', 'Hunger, thirst and rest'), el('span', 'chip stat' + (paused ? ' unsaved' : ''), paused ? 'Paused' : 'Counting'), button);
  }

  function drawSettings(key) {
    var said = S.view && [S.view.said ? el('div', 'said' + (S.view.ok === false ? ' no' : ''), String(S.view.said)) : null,
      S.view.error ? el('div', 'said no', String(S.view.error)) : null];
    var subnav = ruleSubnav(key);
    if (!pageOf(key)) { K.show(said, subnav, K.none('The server has not sent this page yet.')); return; }

    var mine = S.typed[key] || (S.typed[key] = {}), fields = pageParts(key).fields, parts = partsOf(key), part = partOf(key);
    var words = String(find[key] || '').toLowerCase().trim();
    // What is looked for is looked for in every part.
    var listed = words ? fields.filter(function (f) { return (f.group + ' ' + f.label).toLowerCase().indexOf(words) >= 0; }) : fieldsIn(part);
    var count = el('span');
    function changed() { count.textContent = ''; count.appendChild(K.unsaved(Object.keys(mine).length)); }
    changed();

    function save() {
      var bad = fields.filter(function (f) { return own(mine, f.key) && why(f, mine[f.key]); })[0];
      if (bad) {
        told(why(bad, mine[bad.key]) + ' Nothing was sent.', 'no');
        if (listed.indexOf(bad) < 0) {
          find[key] = '';
          parts.forEach(function (p) { if (fieldsIn(p).indexOf(bad) >= 0) at[key] = p.name; });
          draw(true);
        }
        S.elBody.querySelector('[data-rule="' + bad.key + '"]').focus();
        return;
      }
      var changes = fields.filter(function (f) { return own(mine, f.key); });
      if (!changes.length) { told('Nothing is changed.'); return; }
      // Every number back to its default is said in one word; the list of them would not fit a line.
      var all = changes.every(function (f) { return Number(mine[f.key]) === f.def; }) &&
        fields.every(function (f) { return own(mine, f.key) || fmt(f.value) === fmt(f.def); });
      var line = '/menustaff ' + (all ? 'reset ' : 'save ') + key + ' ' + S.view.session + ' ' + S.view.revision +
        (all ? '' : ' ' + changes.map(function (f) { return f.key + '=' + fmt(mine[f.key]); }).join(' '));
      if (line.length > 8000) { told('Too many changes for one Save. Save some of them first.', 'no'); return; }
      if (!net(line)) { told('Could not send the changes. Try again.', 'no'); return; }
      S.typed[key] = {};
      draw(true);
      told('Sent.');
    }
    function reset() {
      listed.forEach(function (f) { if (fmt(f.def) === fmt(f.value)) delete mine[f.key]; else mine[f.key] = fmt(f.def); });
      draw(true);
      told((words ? 'What is listed is' : part.name ? part.name + ' is' : 'It is') + ' at its defaults once you save.');
    }

    var columns = part.columns;
    if (words) {
      var hits = [];
      listed.forEach(function (f) {
        var b = hits.filter(function (h) { return h.title === K.cap(f.group); })[0];
        if (!b) hits.push(b = {title: K.cap(f.group), rows: []});
        b.rows.push({words: f.label, cells: [f]});
      });
      columns = even(hits);
    }
    var filled = columns.filter(function (c) { return c.length; }).map(function (c) { return c.map(function (b) { return block(b, key !== 'exhaustion' && key !== 'gameplay', mine, changed); }); });
    // Crafting's pages are picked on the bar itself.
    var crafting = subnav && ruleFamily(key) === 'Crafting';
    var chips = parts.length > 1 && !(crafting && key === 'craftwork') ? K.chips(parts.map(function (p) { return [p.name, window.thornswoodTheme.title(p.name)]; }), words ? '' : part.name, function (name) { at[key] = name; find[key] = ''; draw(true); }) : null;
    var bar = K.line(crafting ? subnav : '', fields.length > 30 && !crafting ? K.search(key === 'treeRules' ? 'Find a skill' : 'Find a setting', find[key], function (t) { find[key] = t; draw(true); }) : '', null, count,
      K.button('Undo', function () { S.typed[key] = {}; told(''); draw(true); }), K.button('Reset to defaults', reset), K.button('Save', save, crafting ? '' : 'primary'));
    K.show(said, pauseLine(key), crafting ? null : subnav, key === 'treeRules' ? [bar, chips] : [chips, bar],
      filled.length ? K.beside.apply(null, filled) : K.none('Nothing by that name'));
  }

  function said() {
    return S.view && [S.view.said ? el('div', 'said' + (S.view.ok === false ? ' no' : ''), String(S.view.said)) : null];
  }
  function settingsDraft(key, page, line, plain) {
    var from = null, sent = null, sentAt = 0, count = null, buttons = {};
    function mine() { return S.typed[key] || (S.typed[key] = {}); }
    function stale() { return from !== null && from !== page().revision; }
    function locked() { return stale() || sent !== null || !!page().error; }
    function update() {
      var n = Object.keys(mine()).length;
      count.textContent = '';
      count.appendChild(stale() ? el('span', 'bad', 'Somebody else saved. Undo to see it.') : K.unsaved(n));
      buttons.save.disabled = !n || locked();
      buttons.undo.disabled = !n || sent !== null;
      buttons.reset.disabled = locked();
    }
    var d = {
      mine: mine, locked: locked,
      forget: function () { S.typed[key] = {}; from = sent = null; },
      open: function () {
        if (sent !== null && page().revision > sent && S.view.ok !== false) d.forget();
        else if (S.view.ok === false || Date.now() - sentAt > 15000) sent = null;
        if (!Object.keys(mine()).length) from = null;
      },
      value: function (id, now) { return own(mine(), id) ? mine()[id] : now; },
      set: function (id, value, now) {
        if (from === null) from = page().revision;
        if (value === now) delete mine()[id]; else mine()[id] = value;
        if (!Object.keys(mine()).length) from = null;
        if (count) update();
      },
      bar: function (left, defaults, right) {
        count = el('span');
        buttons.undo = K.button('Undo', function () { d.forget(); draw(true); });
        buttons.reset = K.button('Reset to defaults', function () { defaults(); draw(true); });
        buttons.save = K.button('Save', function () {
          var words = line(from, Object.keys(mine()).map(function (id) { return [id, mine()[id]]; }));
          if (!words) return;
          if (words.length > 8000) { told('Too many changes for one Save. Save some of them first.', 'no'); return; }
          if (!net(words)) { told('Could not send the changes. Try again.', 'no'); return; }
          sent = from; sentAt = Date.now();
          draw(true);
        }, plain ? '' : 'primary');
        update();
        return [said(), page().error ? el('div', 'said no', page().error) : null,
          K.line(left || '', null, count, buttons.undo, buttons.reset, buttons.save, right || '')];
      }
    };
    return d;
  }

  K.share({ruleFamily: ruleFamily, ruleSubnav: ruleSubnav, settingsDraft: settingsDraft, settingsSaid: said, settingsTold: told});
  K.page({name: 'rules', views: {
    numbers: function (t) { drawSettings(t.key); },
    later: function (t) { K.show(ruleSubnav(t.key), K.sheet(String(t.label), '', K.none(String(t.needs || 'Not ready yet.')))); }
  }, left: function () { find = {}; }});
})();
