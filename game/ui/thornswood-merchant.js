'use strict';
/*
  THE GUILD TRADER'S WINDOW: guild work, and trade.

  The server owns the purse, the shelf and the prices. This page draws what
  /merchant already checked and sends the same command back. It cannot move
  gold or goods. People cannot join the guild from here.

  IT OPENS ON GUILD WORK, with Trade on its head (Patrick, 17 Dec, R40). Work
  shows only what this person can take, and what rests with its clock; Taken
  shows this trader's own. Trade has Buy, Sell and Supply, and Sales record for
  whoever may read the trade log: the server sends sales to nobody else.

    window.thornswoodMerchant = { open, close, isOpen, setData }
    page -> plugin  'merchant:ready' | 'merchant:opened' | 'merchant:closed'
    page -> server  '/merchant quest take|return|abandon <id> [@token|gem]',
                    '/merchant buy|sell <count> @<price> <name>',
                    '/merchant supply @<price> <name>', '/merchant close'
*/
(function () {
  if (window.thornswoodMerchant) { return; }
  var ID = 'ts-merchant';
  var K = window.thornswoodKit, esc = K.esc;
  var data = null, shown = false, root = null, dismissed = null, stop = null, viewAt = 0;
  var mode = 'work', page = 'buy', workPage = 'offers', workChosen = false;
  var gemChoices = {}, reading = '', armed = '';

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'merchant:' + what); }
    catch (e) { }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) { return window.thornswoodNet.say(line) === true; }
    } catch (e) { }
    return false;
  }

  var CSS = K.css(ID, 920) + '\n' + [
    '#' + ID + ' .panel{min-height:320px}',
    '#' + ID + ' .job{border:1px solid var(--line2);background:var(--card);border-radius:8px;padding:12px 14px;display:flex;gap:14px;align-items:center}',
    '#' + ID + ' .job>div:first-child{flex:1;display:flex;flex-direction:column;gap:7px}',
    '#' + ID + ' .job .kv{grid-template-columns:90px 1fr;gap:4px 12px}',
    '#' + ID + ' .job .name{display:flex;gap:7px;align-items:center;flex-wrap:wrap;color:var(--bright);font-weight:600}',
    '#' + ID + ' .job .acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}',
    '#' + ID + ' .job .tag{font-weight:400}',
    '#' + ID + ' .tabs em{font-style:normal;color:var(--dim);margin-left:4px}',
    '#' + ID + ' .src{color:var(--faint);font-size:max(12px,calc(var(--size,15px) - 2px))}',
    '#' + ID + ' .cnt{width:64px}', '#' + ID + ' td .row{gap:5px;flex-wrap:nowrap}',
    '#' + ID + ' .purse b{font-weight:600;color:var(--bright);margin:0 14px 0 6px}',
    '#' + ID + ' .words{white-space:pre-wrap;color:var(--text)}', '#' + ID + ' .rumour{font-style:italic}'
  ].join('\n');

  function away() { net('/merchant close'); close(); }
  function build() {
    if (root) { return; }
    root = K.mount(ID, 'Trader', CSS, away);
    root.querySelector('#' + ID + '-close').textContent = 'Step Back';
    document.addEventListener('keydown', function (ev) {
      if (!shown || ev.key !== 'Escape') { return; }
      ev.preventDefault();
      if (reading) { reading = ''; draw(); return; }
      away();
    });
  }

  function gold(n) { return Number.isInteger(n) ? n + ' gold' : 'Unknown'; }
  function hours(n) { return n >= 24 && n % 24 === 0 ? n / 24 + (n === 24 ? ' day' : ' days') : n + ' h'; }
  function kv(pairs) {
    return '<div class="kv">' + pairs.map(function (p) { return '<b>' + window.thornswoodTheme.title(p[0]) + '</b><span>' + p[1] + '</span>'; }).join('') + '</div>';
  }
  function tabs(attr, now, list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<button type="button" ' + attr + '="' + t[0] + '" aria-pressed="' + (now === t[0]) + '"' + (now === t[0] ? ' class="on"' : '') + '>' +
        t[1] + (t[2] === undefined ? '' : '<em>' + t[2] + '</em>') + '</button>';
    }).join('') + '</div>';
  }

  /* ---- guild work ---- */
  var KINDS = { kill: 'Kill', commission: 'Commission', retrieval: 'Find', bakery: 'Kitchen', lesson: 'Lesson', magic: 'Magic' };
  // A rank said before the name ("Novice: Straps for the forge") is drawn as a tag beside it.
  function named(quest) {
    var said = /^(Novice|Advanced|Expert|Master): (.*)$/.exec(String(quest.name || ''));
    return { name: said ? said[2] : String(quest.name || ''), rank: said ? said[1] : '' };
  }
  function capital(words) { return String(words).charAt(0).toUpperCase() + String(words).slice(1); }
  function goodsOf(quest) { return quest.goods || (quest.item ? [{ count: quest.count, name: quest.item }] : []); }
  function where(quest) {
    if (quest.kind === 'commission') { return 'Bring to this trader'; }
    var at = quest.locations;
    if (at && typeof at === 'object') {
      return quest.gem && at[quest.gem] ? at[quest.gem] : Object.keys(at).map(function (gem) { return gem + ': ' + at[gem]; }).join('; ');
    }
    return String(at || '');
  }
  function progress(quest) {
    if (quest.recovery) { return '<span class="bad">Could not be checked. Leave it to take it again.</span>'; }
    if (quest.waiting) { return 'Waiting for the saved trade'; }
    if (quest.retired === true) { return '<span class="bad">No longer offered, and not paid</span>'; }
    if (quest.kind === 'written') { return 'Step ' + esc(quest.step) + ' of ' + esc(quest.steps); }
    if (quest.kind === 'kill') { return Math.min(quest.kills || 0, quest.count) + ' of ' + quest.count; }
    if (quest.kind === 'retrieval') { return quest.drawn >= 1 ? 'Found' : 'Not found yet'; }
    if (quest.kind === 'commission') {
      return quest.have ? goodsOf(quest).map(function (good, i) { return Math.min(quest.have[i] || 0, good.count) + ' of ' + good.count + ' ' + good.name; }).join(', ') : '';
    }
    // A dungeon's work (#8108): how many of the room are down, or that they are off to it.
    if (quest.delve && !quest.canReturn) { return quest.count > (quest.kills || 0) ? (quest.kills || 0) + ' of ' + quest.count : 'On the way'; }
    if (quest.kind === 'bakery' || quest.kind === 'lesson') { return quest.canReturn ? 'Ready to turn in' : 'Under way'; }
    return 'Drawn ' + quest.drawn + ' of ' + quest.holds;
  }
  // What a quest pays: its gold, and the items of one that staff wrote.
  function pays(quest) {
    var items = (quest.items || []).map(function (item) { return esc(item.count + ' ' + item.name); });
    if (items.length) { return (quest.gold ? [gold(quest.gold)] : []).concat(items).join(', '); }
    return quest.gold == null ? '<span class="bad">No pay set</span>' : gold(quest.gold) + (quest.gives ? ' and ' + esc(quest.gives) : '');
  }
  function facts(quest) {
    var rows = quest.kind === 'written' ? [] : [['Where', esc(where(quest))]];
    if (quest.kind === 'written') { if (quest.state === 'open' && quest.now) { rows.push(['Now', esc(quest.now)]); } }
    else if (quest.kind === 'kill') { rows.push(['Defeat', esc(quest.count + ' ' + (quest.foe ? quest.foe + (quest.count > 1 ? 's' : '') : quest.count > 1 ? 'marked enemies' : 'marked enemy'))]); }
    else if (quest.kind === 'commission') { rows.push(['Deliver', esc(goodsOf(quest).map(function (good) { return good.count + ' ' + good.name; }).join(', '))]); }
    else if (!quest.kind) {
      if (quest.gem) { rows.push(['Gem', esc(quest.gem)]); }
      rows.push(['Draw', 'Up to ' + esc(quest.holds)], ['Return', esc(quest.ask)], ['Keep', 'The rest']);
    }
    if (quest.kind && quest.retired !== true) { rows.push(['Pays', pays(quest)]); }
    if (quest.state === 'open') { var done = progress(quest); if (done) { rows.push(['Progress', done]); } }
    else if (quest.kind !== 'written' || quest.hours) { rows.push(['Rests', quest.kind === 'lesson' ? (quest.once === 'character' ? 'Once for each character' : 'Taken once') : hours(quest.hours) + ' after']); }
    return rows;
  }
  function workButton(quest, action, words, kind, token, can, more) {
    return '<button type="button" class="btn small ' + kind + '" data-quest="' + esc(quest.id) + '" data-action="' + action + '"' + token + (more || '') + (can ? '' : ' disabled') + '>' + window.thornswoodTheme.title(words) + '</button>';
  }
  function job(quest) {
    var what = named(quest);
    var head = '<div class="name"><span>' + esc(what.name) + '</span>';
    if (quest.state === 'cooldown') {
      return '<div class="job" data-row-key="quest:' + esc(quest.id) + '"><div>' + head + '<span class="tag">' + (quest.left ? 'Left' : 'Done') + '</span></div></div>' +
        '<span class="dim">' + (quest.left ? 'Again in ' : 'Back in ') + clock(quest.waitUntil) + '</span></div>';
    }
    head += '<span class="tag">' + (quest.kind === 'written' ? KINDS[quest.does] || 'Quest' : KINDS[quest.kind] || 'Gathering') + '</span>' + (what.rank ? '<span class="tag">' + what.rank + '</span>' : '') + '</div>';
    var acts = quest.check || quest.text ? '<button type="button" class="btn small" data-focus-key="read:' + esc(quest.id) + '" data-read="' + esc(quest.id) + '">Read</button>' : '';
    if (quest.state === 'open') {
      var token = Number.isSafeInteger(quest.token) && quest.token > 0 ? ' data-token="' + esc(quest.token) + '"' : '';
      var back = !quest.kind || quest.kind === 'retrieval';
      acts += workButton(quest, 'return', 'Turn in work', 'main', token, quest.canReturn) +
        workButton(quest, 'abandon', armed === quest.id ? 'Press again to leave' : back ? 'Give back and leave' : 'Leave work', 'bad', token, quest.canAbandon);
    } else {
      var gems = quest.gems || [], chosen = gemChoices[quest.id] || '';
      if (gems.length) {
        acts += '<select class="in" data-gem="' + esc(quest.id) + '" aria-label="Gem for ' + esc(what.name) + '"' + (quest.canTake ? '' : ' disabled') + '><option value="">Choose a gem</option>' +
          gems.map(function (gem) { return '<option value="' + esc(gem) + '"' + (chosen === gem ? ' selected' : '') + '>' + esc(gem) + '</option>'; }).join('') + '</select>';
      }
      var quote = quest.kind !== 'commission' ? '' :
        typeof quest.quoteToken === 'string' && /^[0-9a-f]{64}$/.test(quest.quoteToken) ? ' data-token="' + esc(quest.quoteToken) + '"' :
        Number.isSafeInteger(quest.quotedUnit) && quest.quotedUnit >= 0 ? ' data-token="' + esc(quest.quotedUnit) + '"' : '';
      acts += workButton(quest, 'take', 'Take work', 'main', quote, quest.canTake && (!gems.length || chosen), ' data-ready="' + (quest.canTake ? 'yes' : 'no') + '"');
    }
    return '<div class="job" data-row-key="quest:' + esc(quest.id) + '"><div>' + head + kv(facts(quest)) + '</div><div class="acts">' + acts + '</div></div>';
  }
  // A time the server gave, on this machine's clock: the page's clock may be off the server's.
  function clock(at) { return K.until(Number(at) - Number(data.at) - (Date.now() - viewAt), 'hms'); }
  // Only work the server says can be taken, and what rests. What is taken keeps
  // its buttons even when what it needed no longer holds.
  function work() {
    var all = data.quests || [];
    var offered = all.filter(function (q) { return q.canTake === true && q.state !== 'open' || q.state === 'cooldown'; })
      .sort(function (a, b) { return (a.state === 'cooldown') - (b.state === 'cooldown'); });
    var taken = all.filter(function (q) { return q.state === 'open'; });
    var list = workPage === 'taken' ? taken : offered;
    return tabs('data-work-page', workPage, [['offers', 'Work', offered.filter(function (q) { return q.canTake; }).length], ['taken', 'Taken', taken.length]]) +
      // What talk in the shop is of today: a place to find (#8113).
      (data.rumour ? '<div class="rumour">' + esc(data.rumour) + '</div>' : '') +
      (list.length ? list.map(job).join('') : '<div class="dim">' + (workPage === 'taken' ? 'No work taken.' : '&quot;I have nothing for you at the moment.&quot;') + '</div>');
  }
  function readSheet() {
    var quest = (data.quests || []).filter(function (q) { return q.id === reading; })[0];
    if (!quest) { reading = ''; return ''; }
    return K.sheet('class="sheet"', '<div class="big">' + esc(named(quest).name) + '</div><div class="words">' + esc(quest.text || quest.check) + '</div>' +
      kv([['Needs', esc(capital(quest.who || 'Nothing'))]].concat(facts(quest))) + '<div class="row"><span class="sp"></span><button type="button" class="btn" data-unread="1">Close</button></div>', ' data-row-key="read"');
  }

  /* ---- trade ---- */
  // A line is known by what it sells, not where it is in the list, so a
  // count typed into it stays with that item when the list changes (#4475).
  function idOf(name) {
    return String(name).replace(/[^A-Za-z0-9]/g, function (c) { return '_' + c.charCodeAt(0).toString(16); });
  }
  function left(days) { return days === undefined ? '' : ' (' + esc(days) + (days === 1 ? ' day' : ' days') + ' left)'; }
  function tradeRow(row, verb, maximum) {
    var selling = verb === 'sell', unit = selling ? row.buy : row.sell, id = ID + '-' + verb + '-' + idOf(row.name);
    // What can really change hands now, for Max: the shelf or pack, and the gold on the side that pays.
    var purse = selling ? data.purse - (data.reservedPurse || 0) : data.gold;
    var most = Number.isInteger(purse) && unit > 0 ? Math.min(maximum, Math.floor(purse / unit)) : maximum;
    return '<tr data-row-key="' + verb + ':' + esc(row.name) + '" data-find="' + esc(row.name.toLowerCase()) + '"' + (matches(row.name) ? '' : ' hidden') + '>' +
      '<td>' + esc(row.name) + left(selling ? row.packDays : row.shelfDays) +
        (row.from ? '<div class="src">' + (row.from === 'staff' ? 'Set by staff' : row.from === 'hold' ? esc(holdName()) + ' list' : "Other holds' average") + '</div>' : '') + '</td>' +
      '<td class="r nw">' + esc(gold(unit)) + '</td><td class="r">' + esc(selling ? row.carried : row.stock) + '</td>' +
      '<td><div class="row"><input class="in num cnt" id="' + id + '" type="number" min="1" max="' + maximum + '" step="1" value="1" aria-label="' +
        (selling ? 'Sell count for ' : 'Buy count for ') + esc(row.name) + '">' +
        '<button type="button" class="btn small" data-focus-key="max:' + id + '" data-max="' + id + '" data-most="' + Math.max(0, most) + '"' + (most < 1 ? ' disabled' : '') + '>Max</button></div></td>' +
      '<td class="nw nums" data-total="' + id + '" data-unit="' + esc(unit) + '">1 &#215; ' + esc(unit) + ' = ' + esc(unit) + '</td>' +
      '<td class="r"><button type="button" class="btn small' + (selling ? '' : ' main') + '" data-verb="' + verb + '" data-name="' + esc(row.name) + '" data-price="' + unit + '" data-count="' + id + '"' +
        (data.canTrade ? '' : ' disabled') + '>' + (selling ? 'Sell' : 'Buy') + '</button></td></tr>';
  }
  function holdName() { return HOLDS[data.hold] || String(data.hold || ''); }
  // A hold's book is named after its seat.
  var HOLDS = { solitude: 'Haafingar', whiterun: 'Whiterun', riften: 'The Rift', windhelm: 'Eastmarch', markarth: 'The Reach', falkreath: 'Falkreath',
    morthal: 'Hjaalmarch', dawnstar: 'The Pale', winterhold: 'Winterhold', ravenrock: 'Solstheim' };
  function table(heads, rows) {
    return '<table><thead><tr>' + heads.map(function (h) { return '<th' + (/^>/.test(h) ? ' class="r">' + h.slice(1) : '>' + h) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }
  function dim(words) { return '<div class="dim">' + esc(words) + '</div>'; }
  function taxLine() { return data.tax ? dim('This hold takes ' + data.tax + '% of what a trader pays you, as tax.') : ''; }
  var DID = { buy: 'Bought', sell: 'Sold', supply: 'Supplied', work: 'Turned in' };
  function trade() {
    var offers = data.offers || [], kept = data.kept || [];
    var shelf = offers.filter(function (o) { return Number.isInteger(o.sell) && o.sell >= 0 && o.stock > 0; });
    var pack = offers.filter(function (o) { return Number.isInteger(o.buy) && o.carried > 0; });
    var supply = (data.supply || []).filter(function (s) { return s.ready || s.waitUntil; });
    var out = tabs('data-page', page, [['buy', 'Buy', shelf.length], ['sell', 'Sell', pack.length], ['supply', 'Supply', supply.filter(function (s) { return s.ready; }).length]]
      .concat(data.sales ? [['sales', 'Sales record']] : []));
    if (page === 'buy') {
      return out + (shelf.length ? table(['Item', '>Price', '>Shelf', 'Count', 'Total', ''], shelf.map(function (o) { return tradeRow(o, 'buy', Math.min(o.stock, 100000)); })) : dim('No goods on the shelf.'));
    }
    if (page === 'sell') {
      var empty = Number.isInteger(data.purse) && data.purse - (data.reservedPurse || 0) <= 0;
      var can = pack.filter(function (o) { return Number.isInteger(o.maxSell) && o.maxSell > 0; });
      out += taxLine();
      if (empty) { out += '<div class="err">The trader&#39;s purse is empty.</div>'; }
      if (can.length || kept.length) {
        return out + table(['Item', '>Pays', '>Pack', 'Count', 'Total', ''], can.map(function (o) { return tradeRow(o, 'sell', o.maxSell); }).concat(kept.map(function (k) {
          return '<tr data-row-key="kept:' + esc(k) + '" data-find="' + esc(k.toLowerCase()) + '"' + (matches(k) ? '' : ' hidden') + '><td class="dim">' + esc(k) + '</td><td colspan="5" class="dim">Stays in your pack</td></tr>';
        }))) + (can.length || empty ? '' : dim(data.sellReason));
      }
      return out + (empty ? '' : dim(data.sellReason || 'Nothing in your pack this trader buys.'));
    }
    if (page === 'supply') {
      return out + taxLine() + (supply.length ? table(['Supply', '>Count', '>Pays', '>Pack', 'Status', ''], supply.map(function (s) {
        return '<tr data-row-key="supply:' + esc(s.name) + '" data-find="' + esc(s.name.toLowerCase()) + '"' + (matches(s.name) ? '' : ' hidden') + '><td>' + esc(s.name) + '</td><td class="r">' + esc(s.count) + '</td>' +
          '<td class="r nw">' + esc(gold(s.pay)) + '</td><td class="r">' + esc(s.carried) + '</td>' +
          '<td class="nw">' + (s.waitUntil ? '<span class="dim">Again in ' + clock(s.waitUntil) + '</span>' : s.carried < s.count ? '<span class="bad">You carry ' + esc(s.carried) + ' of ' + esc(s.count) + '</span>' : '<span class="ok">Ready</span>') + '</td>' +
          '<td class="r"><button type="button" class="btn small main" data-verb="supply" data-name="' + esc(s.name) + '" data-price="' + s.unit + '"' + (data.canTrade && s.ready && s.carried >= s.count ? '' : ' disabled') + '>Turn In</button></td></tr>';
      })) : dim('No supply wanted now.'));
    }
    var sales = data.sales || [];
    return out + (sales.length ? table(['When', 'Who', 'What', '>Gold'], sales.map(function (s) {
      return '<tr data-find="' + esc((s.who + ' ' + s.name).toLowerCase()) + '"' + (matches(s.who + ' ' + s.name) ? '' : ' hidden') + '><td class="nw dim">' + esc(new Date(s.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) + '</td><td>' + esc(s.who) + '</td>' +
        '<td>' + (DID[s.verb] || '') + ' ' + (s.verb === 'work' ? '' : esc(s.count) + ' ') + esc(s.name) + '</td><td class="r">' + (s.verb === 'buy' ? '+' : s.verb === 'work' ? '' : '-') + esc(s.gold) + '</td></tr>';
    })) : dim('No sales yet.'));
  }

  function findBox() { return root && root.querySelector('#' + ID + '-search'); }
  function matches(name) { var box = findBox(); return String(name).toLowerCase().indexOf(box ? String(box.value || '').toLowerCase() : '') >= 0; }
  function filterRows() {
    var rows = root.querySelectorAll('[data-find]'), box = findBox(), want = box ? String(box.value || '').toLowerCase() : '';
    for (var i = 0; i < rows.length; i++) { rows[i].hidden = !!want && rows[i].getAttribute('data-find').indexOf(want) < 0; }
  }
  function updateTotal(field) {
    var total = root.querySelector('[data-total="' + field.id + '"]');
    if (!total) { return; }
    var count = Number(field.value), unit = Number(total.getAttribute('data-unit'));
    total.textContent = Number.isInteger(count) && count >= 1 && count <= Number(field.max) ? count + ' \u00d7 ' + unit + ' = ' + count * unit : '-';
  }

  function draw() {
    build();
    if (!data || data.open === false) { close(); return; }
    var was = shown;
    root.className = 'on';
    shown = true;
    if (page === 'sales' && !data.sales) { page = 'buy'; }
    if (data.workOnly) { mode = 'work'; }
    var place = String(data.place || '');
    root.querySelector('#' + ID + '-title').textContent = (data.trader || 'Trader') + (place ? ' at ' + place : '');
    root.querySelector('#' + ID + '-sub').textContent = data.workOnly ? 'Work' : mode === 'work' ? 'Guild work' : holdName() === place ? '' : holdName();
    patch('#' + ID + '-extra', (mode === 'trade' ? '<input class="in" id="' + ID + '-search" placeholder="Find" aria-label="Find by name" style="width:170px">' : '') +
      (data.workOnly ? '' : '<button type="button" class="btn" data-mode="' + (mode === 'work' ? 'trade' : 'work') + '">' + (mode === 'work' ? 'Trade' : 'Guild Work') + '</button>'));
    root.querySelector('#' + ID + '-count').innerHTML = '<span class="purse">' + (data.workOnly ? '' : 'Trader&#39;s purse<b id="' + ID + '-purse">' + esc(data.purse == null ? 'Unknown' : data.purse) +
      (data.reservedPurse ? ' (' + esc(data.reservedPurse) + ' promised)' : '') + '</b>') + 'Your gold<b id="' + ID + '-gold">' + (Number.isInteger(data.gold) ? data.gold : 'Unknown') + '</b></span>';
    patch('#' + ID + '-body', (data.note ? '<div class="said" role="status">' + esc(data.note) + '</div>' : '') +
      '<div class="stack" data-row-key="' + mode + '" data-section="' + mode + '">' + (mode === 'work' ? work() : trade()) + '</div>' + (reading ? readSheet() : ''));
    var host = root.querySelector('#' + ID + '-body');
    K.ringed(host);
    var buttons = root.querySelectorAll('button'), i;
    for (i = 0; i < buttons.length; i++) { if (!buttons[i].hasAttribute('data-shut')) { buttons[i].onclick = press; } }
    var selects = host.querySelectorAll('select[data-gem]');
    for (i = 0; i < selects.length; i++) {
      selects[i].onchange = function (ev) { gemChoices[ev.currentTarget.getAttribute('data-gem')] = ev.currentTarget.value; draw(); };
    }
    var counts = host.querySelectorAll('input[type=number]');
    for (i = 0; i < counts.length; i++) {
      counts[i].oninput = function (ev) { updateTotal(ev.currentTarget); };
      updateTotal(counts[i]);
    }
    if (findBox()) { findBox().oninput = filterRows; }
    if (!stop) { stop = K.live(root); }
    if (!was) {
      if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2')); }
      tell('opened');
    }
  }
  function patch(where, html) {
    var host = root.querySelector(where);
    // In place, so a count being typed and its focus outlast the update (#4475).
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, data.sessionId || 'legacy'); } else { host.innerHTML = html; }
  }

  function press(ev) {
    var el = ev.currentTarget, get = function (k) { return el.getAttribute(k); };
    var was = armed;
    armed = '';
    if (get('data-work-page')) { workPage = get('data-work-page'); workChosen = true; draw(); return; }
    if (get('data-mode')) { mode = get('data-mode'); reading = ''; draw(); return; }
    if (get('data-page')) { page = get('data-page'); draw(); return; }
    if (get('data-read')) {
      reading = get('data-read'); draw();
      var shut = root.querySelector('[data-unread]');
      if (shut) { shut.focus(); }
      return;
    }
    if (get('data-unread')) { reading = ''; draw(); return; }
    if (get('data-max')) {
      var box = document.getElementById(get('data-max'));
      if (box) { box.value = get('data-most'); updateTotal(box); }
      return;
    }
    var quest = get('data-quest');
    if (quest) {
      if (get('data-action') === 'abandon' && was !== quest) { armed = quest; draw(); return; }
      // Whether it can be done is the server's word. A line sent has no answer
      // of its own, so no button waits on one.
      var token = get('data-token');
      net('/merchant quest ' + get('data-action') + ' ' + quest + (token ? ' @' + token : gemChoices[quest] ? ' ' + gemChoices[quest] : ''));
      return;
    }
    var verb = get('data-verb'), name = get('data-name');
    if (verb === 'supply') { net('/merchant supply @' + get('data-price') + ' ' + name); return; }
    if (!verb) { return; }
    var input = document.getElementById(get('data-count')), count = input ? Number(input.value) : 0;
    if (!Number.isInteger(count) || count < 1 || count > Number(input.max)) {
      if (input) { input.setCustomValidity('Choose a whole count from 1 to ' + input.max + '.'); input.reportValidity(); }
      return;
    }
    input.setCustomValidity('');
    net('/merchant ' + verb + ' ' + count + ' @' + get('data-price') + ' ' + name);
  }

  function open() { dismissed = null; draw(); }
  function close() {
    if (data && data.open !== false) { dismissed = data.sessionId || 'legacy'; }
    if (root) { root.className = ''; }
    if (shown) { tell('closed'); }
    shown = false;
    if (stop) { stop(); stop = null; }
  }
  function setData(next) {
    var old = data && data.sessionId;
    data = next || null;
    viewAt = Date.now();
    if (data && data.sessionId !== old) {
      mode = 'work'; page = 'buy'; workPage = 'offers'; workChosen = false; reading = ''; armed = '';
      if (findBox()) { findBox().value = ''; }
    }
    if (data && !workChosen) {
      var all = data.quests || [];
      workPage = all.some(function (q) { return q.state === 'open'; }) && !all.some(function (q) { return q.canTake || q.state === 'cooldown'; }) ? 'taken' : 'offers';
    }
    if (!data || data.open === false) { close(); }
    else if (dismissed !== (data.sessionId || 'legacy')) { draw(); }
  }
  window.thornswoodMerchant = { open: open, close: close, setData: setData, isOpen: function () { return shown; } };
  tell('ready');
})();
