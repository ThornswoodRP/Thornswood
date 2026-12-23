'use strict';
/*
  The hold's drop box, on the shelf on its notice board's right post (#2298).
  E on the box sends /dropbox open; the server answers on thornswoodBoxView,
  and setData with open draws this panel. open false, or walking away from
  the board, closes it.

  IT IS A CHEST'S WINDOW (Patrick, 18 Dec): the box on the left and your pack
  on the right, each with its kinds, a find box, and what one of a thing
  weighs. A row is picked with a click or the arrows and acted on with E or a
  second click, and more than one of a thing asks how many.

  THE CONTRACT with thornswood-front.js, the same shape the ride panel uses:

    window.thornswoodBox = { open, close, isOpen, setData }
    page -> plugin  'box:ready' | 'box:opened' | 'box:closed'
    page -> server  '/dropbox gold <amount> <request>',
                    '/dropbox leave <mark> <count> <name>',
                    '/dropbox take <n> [count]', '/dropbox all <n,n,n>',
                    '/dropbox letter <n>', '/dropbox records' and
                    '/dropbox refresh [records]', through
                    window.thornswoodNet.say; nobody is told to type them
                    (Patrick, 4 Oct: no chat commands for what people do).

  WHAT IT SHOWS IS WHAT THE SERVER SENT. The server decides which rows a
  person may see and take, and only a Steward is sent the fares and the
  records; this page draws the rows it is given and never works that out.
*/
(function () {
  if (window.thornswoodBox) { return; }

  var K = window.thornswoodKit;
  var esc = K.esc;
  var ID = 'ts-box';
  var GOLD_REPLY_MS = 30000;
  var data = null;
  var shown = false;
  var root = null;
  var stop = null;
  var refreshTimer = null;
  var kind = { b: 'all', p: 'all' };   // the box's kind and the pack's
  var query = { b: '', p: '', r: '' }; // what is in each find box, and the records'
  var picked = null;                   // { side: 'b' or 'p', key }
  var ask = null;                      // the sheet that is up: how many, or take all
  var showRecords = false;
  var recordKind = 'all';
  var goldPending = null;
  var goldNotice = '';
  var goldSequence = 0;
  var goldInstance = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);

  var KINDS = [['all', 'All'], ['gold', 'Gold'], ['weapon', 'Weapons'], ['apparel', 'Apparel'], ['potion', 'Potions'],
    ['food', 'Food'], ['ingredient', 'Ingredients'], ['book', 'Books'], ['scroll', 'Scrolls'], ['key', 'Keys'],
    ['misc', 'Misc'], ['letter', 'Letters']];
  var GROUPS = ['Rent gold', 'Gold', 'For you', 'Yours', 'Left for others'];

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'box:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) {
      // The bridge may have queued the line before another callback threw.
      // Delivery is unknown, so a deposit must still await its own receipt.
      return null;
    }
    return false;
  }

  function when(ms) {
    var t = Number(ms) || 0;
    if (!t) { return ''; }
    var d = new Date(t), h = d.getHours(), m = d.getMinutes();
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
  }

  var CSS = K.css(ID, 1100) + '\n' + [
    ['.panel', 'height:760px;background:none;border:0;border-radius:0;box-shadow:none'],
    ['.ph', 'justify-content:center;min-height:0;padding:0 0 10px;border:0;flex-wrap:wrap'],
    ['.ph .sp', 'display:none'],
    ['.ph h2', 'font:13px/1.5 var(--font);letter-spacing:0;color:var(--bright)'],
    ['.x', 'display:none'],
    ['.pb', 'padding:0;overflow:hidden'],
    ['.pf', 'justify-content:center;gap:18px;padding:12px 0 0;border:0'],
    ['.pf .sp', 'display:none'],
    ['.chest', 'display:grid;grid-template-columns:1fr 1fr;grid-template-rows:minmax(0,1fr);gap:18px;flex:1 1 0;min-height:0'],
    ['.side', 'display:flex;flex-direction:column;min-height:0;padding:12px 16px;background:var(--win);' +
      'border-top:1px solid var(--accline);border-bottom:1px solid var(--accline)'],
    ['.side h3', 'margin:0 0 8px;padding:0;border:0;font:400 18px/1.3 var(--head);letter-spacing:.12em;text-transform:uppercase;text-align:center;color:var(--bright)'],
    ['.kinds', 'display:flex;gap:4px;flex-wrap:wrap;justify-content:center;margin-bottom:8px'],
    ['.kinds button', 'background:none;border:0;border-bottom:2px solid transparent;color:var(--dim);font-size:13px;padding:4px 8px'],
    ['.kinds button.on', 'color:var(--bright);border-color:var(--acc)'],
    ['.find', 'width:100%;margin-bottom:8px;flex:none'],
    ['.list', 'flex:1 1 0;min-height:0;overflow:auto'],
    ['.list tr[data-pick]', 'cursor:pointer'],
    ['.list tr[data-pick]:focus', 'outline:none'],
    ['.list tr.sel td', 'background:var(--accsoft);color:var(--bright)'],
    ['.list tr.grp td', 'color:var(--acc);font-size:12px;letter-spacing:.08em;text-transform:uppercase'],
    ['.list .who', 'display:block;font-size:12px;color:var(--dim)'],
    ['.tot', 'display:flex;justify-content:space-between;gap:12px;margin-top:8px;padding-top:6px;border-top:1px solid var(--line2);color:var(--dim)'],
    ['.tot b', 'color:var(--bright);font-weight:600'],
    ['.keyed', 'display:inline-flex;align-items:center;gap:6px;background:none;border:0;padding:0;color:var(--bright);font-size:13px'],
    ['.kc', 'display:inline-block;min-width:20px;padding:1px 6px;border:1px solid var(--accline);border-radius:3px;color:var(--bright);font-size:12px;text-align:center'],
    ['.pick', 'width:380px'],
    ['.pick .n', 'align-self:center;width:140px;height:42px;text-align:center;font:28px/1 var(--head)'],
    ['.pick input[type=range]', 'width:100%;accent-color:var(--acc)'],
    ['.recs', 'width:760px'],
    ['.recs .list', 'flex:1 1 auto;max-height:430px'],
    // Two sheets one over the other would hide the second: the records wait under the question.
    ['.over+.over', 'z-index:3']
  ].map(function (r) { return '#' + ID + ' ' + r[0] + '{' + r[1] + '}'; }).join('\n');

  function part(name) { return document.getElementById(ID + '-' + name); }

  // ------------------------------------------------------- the rows

  /* Every row of the box, in the order it is drawn: the server's own, and the letters. */
  function boxRows() {
    var d = data || {};
    var rows = (d.rows || []).map(function (r) {
      return { key: 'row:' + r.n, r: r, n: r.n, what: r.what, count: Number(r.count) || 0, cat: r.cat || (r.gold ? 'gold' : 'misc'), w: r.w,
        who: r.mine ? 'You' : r.who, to: r.forYou ? '' : r.forName, at: r.at, tag: r.rentFor ? 'Rent, ' + r.rentFor : '',
        group: r.gold && r.rent ? 'Rent gold' : r.gold ? 'Gold' :
          r.forYou ? 'For you' : r.forName ? 'Left for others' : r.mine ? 'Yours' : 'Left for others' };
    });
    (d.letters || []).forEach(function (l) {
      rows.push({ key: 'letter:' + l.index, letter: l.index, what: 'Letter', count: 1, cat: 'letter', w: 0, who: l.from, at: l.at, group: 'For you' });
    });
    return rows.map(function (row, at) { row.at0 = at; return row; }).sort(function (a, b) {
      return GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.at0 - b.at0;
    });
  }

  /* Your pack: the gold first. A row is known by the mark the server gave its stack, since its place moves as the pack does (#9826). */
  function packRows() {
    var d = data || {}, seen = {}, rows = [];
    if (Number(d.packGold) > 0) { rows.push({ key: 'gold', what: 'Gold', count: Number(d.packGold), cat: 'gold', w: 0 }); }
    (d.pack || []).forEach(function (p) {
      var mark = String(p.mark);
      seen[mark] = (seen[mark] || 0) + 1;
      rows.push({ key: 'item:' + mark + ':' + seen[mark], mark: mark, what: String(p.what), count: Number(p.count) || 0, cat: p.cat || 'misc', w: p.w });
    });
    return rows;
  }

  function rowsOf(side) { return side === 'b' ? boxRows() : packRows(); }
  function kindOf(side, rows) { return rows.some(function (r) { return r.cat === kind[side]; }) ? kind[side] : 'all'; }
  function shownOf(side, rows) {
    var k = kindOf(side, rows), q = query[side].trim().toLowerCase();
    return rows.filter(function (r) {
      return (k === 'all' || r.cat === k) &&
        (!q || [r.what, r.who, r.to, r.tag].join(' ').toLowerCase().indexOf(q) >= 0);
    });
  }
  function find(side, key) { return rowsOf(side).filter(function (r) { return r.key === key; })[0] || null; }
  function pickedRow() { return picked ? find(picked.side, picked.key) : null; }

  // ------------------------------------------------------- the drawing

  function kindBar(side, rows) {
    var on = kindOf(side, rows);
    return '<div class="kinds">' + KINDS.filter(function (k) {
      return k[0] === 'all' || rows.some(function (r) { return r.cat === k[0]; });
    }).map(function (k) {
      return '<button type="button" data-do="kind" data-side="' + side + '" data-n="' + k[0] + '" class="' + (k[0] === on ? 'on' : '') +
        '" aria-pressed="' + (k[0] === on) + '">' + k[1] + '</button>';
    }).join('') + '</div>';
  }

  function rowHtml(side, r) {
    var sel = !!picked && picked.side === side && picked.key === r.key;
    var who = [r.who ? esc(r.who) + (r.to ? ' &rarr; ' + esc(r.to) : '') : '', esc(when(r.at))].filter(Boolean).join(' · ');
    return '<tr tabindex="-1" data-pick="' + side + '" data-row-key="' + esc(r.key) + '" class="' + (sel ? 'sel' : '') + '"><td>' + esc(r.what) +
      (r.tag ? ' <span class="tag">' + esc(r.tag) + '</span>' : '') + (who ? '<span class="who">' + who + '</span>' : '') +
      '</td><td class="r nums nw">' + esc(r.count) + (side === 'b' && r.cat === 'gold' ? ' gold' : '') +
      '</td><td class="r nums dim">' + (r.w == null ? '' : esc(r.w)) + '</td></tr>';
  }

  function sideHtml(side, title, label, none, foot) {
    var rows = rowsOf(side), some = shownOf(side, rows), last = '', list = '';
    some.forEach(function (r) {
      if (r.group && r.group !== last) {
        last = r.group;
        list += '<tr class="grp" data-row-key="group:' + r.group + '"><td colspan="3">' + r.group + '</td></tr>';
      }
      list += rowHtml(side, r);
    });
    return '<section class="side"><h3>' + esc(title) + '</h3>' + kindBar(side, rows) +
      '<input class="in find" type="search" id="' + ID + '-find-' + side + '" data-find="' + side + '" aria-label="' + label + '" placeholder="' + label +
      '" value="' + esc(query[side]) + '"><div class="list"><table><tbody>' +
      (list || '<tr><td class="dim">' + none + '</td></tr>') + '</tbody></table></div><div class="tot">' + foot(some) + '</div></section>';
  }

  function askHtml() {
    if (!ask) { return ''; }
    if (ask.all) {
      return '<div class="over"><div class="sheet pick" data-row-key="all"><h3>Take all shown?</h3><div>' + ask.all.length +
        (ask.all.length === 1 ? ' row' : ' rows') + '</div>' + askButtons('takeall', 'Take all') + '</div></div>';
    }
    var row = find(ask.side, ask.key);
    if (!row) { return ''; }
    var most = row.count, n = askCount(row), d = data || {};
    var gold = ask.side === 'p' && row.key === 'gold', leave = ask.side === 'p' && !gold;
    var line = '';
    if (gold) { line = '<span id="' + ID + '-pays">' + paysHtml(n) + '</span>'; }
    if (leave) { line = 'The usual fee: ' + esc(d.fee) + ' gold'; }
    if (ask.side === 'b' && row.r && row.r.rent) { line = row.r.mine ? 'This rent is owed again' : 'Their rent stays paid'; }
    return '<div class="over"><div class="sheet pick" data-row-key="' + esc(ask.side + row.key) + '"><h3>' +
      (gold ? 'Put in gold' : esc((leave ? 'Leave ' : 'Take ') + row.what)) + '</h3>' +
      '<input class="in n nums" id="' + ID + '-n" inputmode="numeric" aria-label="How many" value="' + n + '">' +
      (most > 1 ? '<input type="range" id="' + ID + '-slide" aria-label="How many, 1 to ' + most + '" min="1" max="' + most + '" value="' + n + '">' : '') +
      (leave ? '<label class="row"><span class="dim">For</span><input class="in" style="flex:1" id="' + ID + '-for" aria-label="Who it is for" maxlength="60" value=""></label>' : '') +
      (line ? '<div class="dim">' + line + '</div>' : '') +
      (ask.err || (gold && goldNotice) ? '<div class="err" role="alert">' + esc(ask.err || goldNotice) + '</div>' : '') +
      (gold ? askButtons('gold', goldPending ? 'Putting in...' : 'Put in', !!goldPending)
        : askButtons(leave ? 'leave' : 'take', leave ? 'Leave it' : 'Take')) + '</div></div>';
  }
  function askButtons(verb, words, busy) {
    return '<div class="row"><span class="sp"></span><button class="btn" type="button" data-do="back">Back</button>' +
      '<button class="btn main" type="button" data-do="' + verb + '"' + (busy ? ' disabled aria-busy="true"' : '') + '>' + words + '</button></div>';
  }

  /* What the box takes out of gold put in: the rent owed first, then this hold's weekly tax. */
  function paysHtml(n) {
    var d = data || {}, rent = Math.min(n, (d.rent && d.rent.owed) || 0), tax = Math.min(n - rent, Number(d.taxOwed) || 0);
    return [rent ? '<b>' + rent + '</b> of it pays your rent' : '', tax ? '<b>' + tax + '</b> of it pays your tax' : ''].filter(Boolean).join('<br>');
  }

  var ACTS = { in: 'put in', out: 'took out', rent: 'was handed', tax: 'paid tax' };
  /* Fares go to the court's coffer; what each driver took is read here, their total and then every ride. */
  function fareRows(q) {
    return ((data || {}).fareGroups || []).map(function (g) {
      var rows = g.rows.filter(function (f) { return !q || (g.driver + ' ' + f.route).toLowerCase().indexOf(q) >= 0; });
      return !rows.length && q ? '' : '<tr class="grp" data-row-key="fare:' + esc(g.key) + '"><td colspan="3">' + esc(g.driver) + '</td><td class="r nums">' + esc(g.total) + '</td><td>gold</td></tr>' +
        rows.map(function (f) { return '<tr><td class="dim nw">' + esc(when(f.at)) + '</td><td colspan="2"></td><td class="r nums">' + esc(f.count) + '</td><td>' + esc(f.route) + '</td></tr>'; }).join('');
    }).join('');
  }
  function recordsHtml() {
    var d = data || {};
    if (!showRecords || !d.steward) { return ''; }
    var q = query.r.trim().toLowerCase();
    var list = (d.records || []).filter(function (x) { return recordKind === 'all' || x.kind === recordKind; }).map(function (x) {
      var what = [x.what + (x.forName ? ' for ' + x.forName : ''), x.route || x.note,
        x.act === 'rent' ? 'by ' + (x.by || 'somebody') : x.act === 'out' && x.by && x.by !== x.who ? 'put in by ' + x.by : ''].filter(Boolean).join(', ');
      return { at: x.at, who: x.driver || x.who, act: x.kind === 'fare' && x.act === 'in' ? 'fare' : ACTS[x.act] || x.act, count: x.count, what: what };
    }).filter(function (x) { return !q || (x.who + ' ' + x.what).toLowerCase().indexOf(q) >= 0; });
    return '<div class="over"><div class="sheet recs" data-row-key="records"><h3>Records</h3><div class="row">' +
      '<input class="in wide" type="search" id="' + ID + '-find-r" data-find="r" aria-label="Find a name or item" placeholder="Find a name or item" value="' +
      esc(query.r) + '"><div class="tabs">' + [['all', 'All'], ['fare', 'Fares'], ['rent', 'Rent and tax'], ['item', 'Items']].map(function (t) {
        return '<button type="button" data-do="recordfilter" data-n="' + t[0] + '" class="' + (recordKind === t[0] ? 'on' : '') + '" aria-pressed="' +
          (recordKind === t[0]) + '">' + t[1] + '</button>';
      }).join('') + '</div></div><div class="list"><table><thead><tr><th>When</th><th>Who</th><th></th><th class="r">Count</th><th>What</th></tr></thead><tbody>' +
      ((recordKind === 'fare' ? fareRows(q) : list.map(function (x) {
        return '<tr><td class="dim nw">' + esc(when(x.at)) + '</td><td>' + esc(x.who) + '</td><td class="dim nw">' + esc(x.act) + '</td><td class="r nums">' +
          esc(x.count) + '</td><td>' + esc(x.what) + '</td></tr>';
      }).join('')) || '<tr><td colspan="5" class="dim">' + (d.records ? 'None' : 'Loading') + '</td></tr>') +
      '</tbody></table></div><div class="row"><span class="sp"></span><button class="btn" type="button" data-do="norecords">Close</button></div></div></div>';
  }

  function actWord() {
    var row = pickedRow();
    if (!row || picked.side === 'b') { return 'Take'; }
    return row.key === 'gold' ? 'Put in gold' : 'Leave it for someone';
  }
  function keyed(key, verb, words, off) {
    return '<button class="keyed" type="button" data-do="' + verb + '"' + (off ? ' disabled' : '') + '><span class="kc">' + key + '</span>' + words + '</button>';
  }

  function patch(host, html) {
    var d = data || {};
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, d.hold || d.where || ''); } else { host.innerHTML = html; }
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    if (ask && !ask.all && !find(ask.side, ask.key)) { ask = null; }
    part('title').textContent = (d.where || 'Hold') + ' notice board · drop box';
    var rent = d.rent;
    patch(part('sub'), (rent ? '<span class="tag' + (rent.owed > 0 ? ' bad' : '') + '">' + (rent.owed > 0 ? 'Rent owed ' + esc(rent.owed) + ' gold' : 'Rent paid') +
      (rent.nextMs > 0 ? ' · next rent in ' + K.until(rent.nextMs, 'dhms') : '') + '</span>' : '') +
      (d.taxOwed ? (rent ? ' ' : '') + '<span class="tag bad">Tax owed ' + esc(d.taxOwed) + ' gold</span>' : ''));
    patch(part('body'), (d.said ? '<div class="said" role="status">' + esc(d.said) + '</div>' : '') +
      (goldNotice && !(ask && ask.key === 'gold') ? '<div class="err" role="alert">' + esc(goldNotice) + '</div>' : '') +
      '<div class="chest">' +
      sideHtml('b', 'Drop box', 'Find in the box', d.officer ? 'Nothing here.' : 'Nothing of yours, and nothing for you.', function (some) {
        return '<span>' + some.length + ' shown</span><span>' + (d.officer ? 'Gold you can see <b>' + esc(d.allGold || 0) : 'Your gold in it <b>' + esc(d.mineGold || 0)) + '</b></span>';
      }) +
      sideHtml('p', d.name || 'Your pack', 'Find in your pack', 'Nothing.', function () {
        return '<span>Gold <b>' + esc(d.packGold || 0) + '</b></span>' + (d.carried == null ? '' :
          '<span>Carry weight <b>' + esc(Math.round(d.carried)) + '</b>' + (d.carryMax ? ' / ' + esc(Math.round(d.carryMax)) : '') + '</span>');
      }) + '</div>' + recordsHtml() + askHtml());
    patch(part('acts'), keyed('E', 'act', actWord(), !pickedRow()) + keyed('R', 'askall', 'Take all shown', !takeable().length) +
      (d.steward ? keyed('Q', 'records', 'Records') : ''));

    var i, nodes = root.querySelectorAll('button[data-do]');
    for (i = 0; i < nodes.length; i++) { nodes[i].onclick = onDo; }
    nodes = root.querySelectorAll('tr[data-pick]');
    for (i = 0; i < nodes.length; i++) { nodes[i].onclick = onRow; }
    nodes = root.querySelectorAll('input[data-find]');
    for (i = 0; i < nodes.length; i++) { nodes[i].oninput = onFind; }
    var n = part('n'), slide = part('slide');
    if (n) { n.oninput = function () { counted(this.value, slide); }; }
    if (slide) { slide.oninput = function () { counted(this.value, n); }; }
  }

  // ------------------------------------------------------- what is pressed

  function onFind() { query[this.getAttribute('data-find')] = this.value; draw(); }

  function askCount(row) {
    var n = Math.floor(Number(ask.n));
    return Math.min(row.count, Math.max(1, isFinite(n) ? n : row.count));
  }
  /* The number and the slider say the same; the text being typed is left as it is. */
  function counted(value, other) {
    var row = ask && find(ask.side, ask.key);
    if (!row) { return; }
    ask.n = String(value).replace(/[^0-9]/g, '') || '0';
    if (other) { other.value = String(askCount(row)); }
    var pays = part('pays');
    if (pays) { pays.innerHTML = paysHtml(askCount(row)); }
  }

  /* What Take all shown takes: the box's rows on the page. */
  function takeable() { return shownOf('b', boxRows()); }

  function onRow() {
    var side = this.getAttribute('data-pick'), key = this.getAttribute('data-row-key');
    var again = !!picked && picked.side === side && picked.key === key;
    picked = { side: side, key: key };
    if (again) { act(); } else { draw(); }
  }

  function act() {
    var row = pickedRow();
    if (!row) { return; }
    if (row.letter) { net('/dropbox letter ' + row.letter); return; }
    if (picked.side === 'b' && row.count === 1) { net('/dropbox take ' + row.n); return; }
    ask = { side: picked.side, key: row.key, n: row.count };
    draw();
    focus(picked.side === 'p' && row.key !== 'gold' ? 'for' : 'n');
  }
  function focus(name) {
    var el = part(name);
    if (el && el.focus) { el.focus(); if (el.select) { el.select(); } }
  }

  function onDo() {
    var verb = this.getAttribute('data-do');
    var n = this.getAttribute('data-n');
    var row = ask && !ask.all ? find(ask.side, ask.key) : null;
    if (verb === 'kind') { kind[this.getAttribute('data-side')] = n; draw(); return; }
    if (verb === 'recordfilter') { recordKind = n; draw(); return; }
    if (verb === 'act') { act(); return; }
    if (verb === 'askall') { if (takeable().length) { ask = { all: takeable().map(function (r) { return r.key; }) }; draw(); } return; }
    if (verb === 'back') { ask = null; goldNotice = ''; draw(); return; }
    if (verb === 'records') { showRecords = true; net('/dropbox records'); draw(); return; }
    if (verb === 'norecords') { showRecords = false; draw(); return; }
    if (verb === 'takeall' && ask && ask.all) {
      var rows = ask.all.map(function (key) { return find('b', key); }).filter(Boolean);
      ask = null;
      var things = rows.filter(function (r) { return !r.letter; }).map(function (r) { return r.n; });
      rows.forEach(function (r) { if (r.letter) { net('/dropbox letter ' + r.letter); } });
      if (things.length) { net('/dropbox all ' + things.join(',')); }
      draw();
      return;
    }
    if (verb === 'take' && row) {
      var some = askCount(row);
      ask = null;
      net('/dropbox take ' + row.n + (some < row.count ? ' ' + some : ''));
      draw();
      return;
    }
    if (verb === 'leave' && row) {
      var who = String((part('for') || {}).value || '').replace(/\s+/g, ' ').trim();
      if (!who) { ask.err = 'Say who it is for.'; draw(); focus('for'); return; }
      if (data.packGold < data.fee) { ask.err = 'You carry ' + data.packGold + ' gold. The fee is ' + data.fee + '.'; draw(); return; }
      net('/dropbox leave ' + row.mark + ' ' + askCount(row) + ' ' + who);
      ask = null;
      draw();
      return;
    }
    if (verb === 'gold') { putGold(row); }
  }

  function putGold(row) {
    if (!shown || goldPending || !row) { return; }
    if (!(Number(ask.n) > 0)) { ask.err = 'Say how much gold.'; draw(); return; }
    ask.err = '';
    var pending = { hold: data && data.hold, request: goldInstance + '-' + (++goldSequence).toString(36) };
    goldPending = pending;
    goldNotice = '';
    draw(); // Feedback precedes the send, including a synchronous bridge reply.
    if (net('/dropbox gold ' + askCount(row) + ' ' + pending.request) === false) {
      goldPending = null;
      goldNotice = 'The gold request could not be sent. Please try again.';
      draw();
      return;
    }
    window.setTimeout(function () {
      if (goldPending !== pending) { return; }
      goldPending = null;
      goldNotice = 'No answer arrived. Check the box before putting in more gold.';
      if (shown) { draw(); }
    }, GOLD_REPLY_MS);
  }

  // ------------------------------------------------------- open and closed

  function open() {
    if (!root) { root = K.mount(ID, 'Drop box', CSS, close); part('close').innerHTML = '<span class="kc">Tab</span>Close'; part('close').className = 'keyed'; }
    if (shown) { draw(); return; }
    shown = true;
    root.className = 'on';
    draw();
    if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), part('title')); }
    stop = K.live(root);
    tell('opened');
    if (typeof window.setInterval === 'function' && !refreshTimer) {
      refreshTimer = window.setInterval(function () {
        if (shown && !goldPending) { net('/dropbox refresh' + (showRecords ? ' records' : '')); }
      }, 4000);
    }
  }

  function close() {
    if (!shown) { return; }
    shown = false;
    showRecords = false;
    picked = null;
    ask = null;
    if (stop) { stop(); stop = null; }
    if (refreshTimer !== null && typeof window.clearInterval === 'function') { window.clearInterval(refreshTimer); refreshTimer = null; }
    if (root) { root.className = ''; }
    tell('closed');
  }

  /* Up and down move the pick through the side it is on; left and right change sides. */
  function move(by, across) {
    var side = picked ? picked.side : 'b';
    if (across) { side = by < 0 ? 'b' : 'p'; }
    var rows = shownOf(side, rowsOf(side));
    if (!rows.length) { return; }
    var at = picked && !across ? rows.map(function (r) { return r.key; }).indexOf(picked.key) + by : 0;
    picked = { side: side, key: rows[Math.min(rows.length - 1, Math.max(0, at))].key };
    draw();
    var on = root.querySelector('tr.sel');
    if (on && on.scrollIntoView) { on.scrollIntoView({ block: 'nearest' }); }
  }

  function press(verb) {
    var button = root.querySelector('[data-do="' + verb + '"]');
    if (button && !button.disabled) { onDo.call(button); }
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    var target = ev.target || {};
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || '');
    var name = target.getAttribute ? target.getAttribute('data-do') : '';
    var key = String(ev.key || '');
    // A sheet closes before the box does.
    if (key === 'Escape') {
      if (ask) { press('back'); } else if (showRecords) { press('norecords'); } else { close(); }
      return;
    }
    var goes = ask && (ask.all ? 'takeall' : ask.side === 'b' ? 'take' : ask.key === 'gold' ? 'gold' : 'leave');
    if (ask && ((key === 'Enter' && (typing || name === goes)) || (key === ' ' && name === goes))) {
      ev.preventDefault();
      if (!ev.repeat) { press(goes); }
      return;
    }
    if (ask || showRecords || typing || ev.ctrlKey || ev.altKey) { return; }
    var does = { e: act, r: function () { press('askall'); }, q: function () { press('records'); }, tab: close,
      arrowup: function () { move(-1); }, arrowdown: function () { move(1); },
      arrowleft: function () { move(-1, true); }, arrowright: function () { move(1, true); } }[key.toLowerCase()];
    if (!does) { return; }
    ev.preventDefault();
    if (!ev.repeat || /^Arrow/.test(key)) { does(); }
  });

  window.thornswoodBox = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      // A periodic read can arrive after the box was closed or changed.
      if (d && d.refresh && (!shown || (d.open && data && d.hold !== data.hold))) { return; }
      if (d && d.refresh && data && d.open && !d.said) { d.said = data.said || ''; }
      // An answer to something other than the records does not carry them; what was read stays until the next read.
      if (d && data && d.hold === data.hold && d.steward && !d.records) { d.records = data.records; }
      if (d && data && d.hold !== data.hold) { picked = null; ask = null; showRecords = false; }
      // Only this gold action's receipt at its box answers its pending press.
      // A balance change, records refresh or an earlier receipt is unrelated.
      if (goldPending && d && d.goldRequest === goldPending.request &&
          (d.hold === goldPending.hold || d.open === false)) {
        goldPending = null;
        goldNotice = '';
        if (ask && ask.key === 'gold') { ask = null; }
      }
      data = d || null;
      if (!data || data.open === false) { close(); return; }
      if (data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
