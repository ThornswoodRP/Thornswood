'use strict';
/*
  Trading, the panel.

  Patrick, 22 September: "Currently the looking at people doesnt have the trade
  menu and when it did you had to use youyr cursor and a bunch of other bs I
  just want to press a key while looking at them."

  So the key does the asking and this only ever appears once both people are in
  a trade. Nobody has to find it, and it opens and closes itself: there is no
  trade key that opens an empty trade window.

  THE PILES BELONG TO THE SERVER. Everything on this panel is drawn from what
  the server says the two piles are, and every button sends an ordinary
  /trade line. This page cannot move an item; it can only ask. That is what
  makes it safe to let a page draw a trade at all.

  THE RULE THAT MATTERS, and it is worth knowing before you press Agree:
  ANY change to either pile takes BOTH agreements back. What you agreed to is
  what you get, or nothing happens.

  STAFF WATCHING (Patrick, 21 Dec) are sent the same trade as the first of the
  two sees it, with watching set: every pile and nothing to press but Close.
  The two are not told, and the server writes down who watched whom.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodTrade = { open, close, toggle, isOpen, setData }
    page -> plugin  'trade:ready' | 'trade:opened' | 'trade:closed'
*/
(function () {
  if (window.thornswoodTrade) { return; }

  var K = window.thornswoodKit;
  var esc = K.esc;
  var ID = 'ts-trade';
  var data = null;
  var shown = false;
  var root = null;
  var filter = '';
  var cat = '';
  // Counts typed into a row, kept for the piece while Find or a category
  // hides its row, so it is still there when the row comes back.
  var typed = {};
  var goldDraft = null;
  var sessionId = '';
  var past = false, changed = {}, changedOffer = false;
  var idleLeft = 0;
  var stop = null;

  function resetDrafts() {
    typed = {}; goldDraft = null; filter = ''; cat = '';
    past = false; changed = {}; changedOffer = false;
    var active = document.activeElement;
    if (root && active && root.contains(active) && active.blur) active.blur();
  }

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'trade:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        return window.thornswoodNet.say(line) !== false;
      }
    } catch (e) { }
    return false;
  }

  var CSS = K.css(ID, 1140) + '\n' + [
    // Over the other panels: a trade can start while one of them is up.
    ['', 'z-index:2147483100'],
    ['.panel', 'height:666px'],
    ['.pb', 'overflow:hidden'],
    ['.three', 'display:grid;grid-template-columns:1.25fr 1fr 1fr;grid-template-rows:minmax(0,1fr);gap:14px;flex:1 1 0;min-height:0;align-items:start'],
    ['.side', 'display:flex;flex-direction:column;max-height:100%;border:1px solid var(--line2);background:var(--card);border-radius:8px;padding:12px'],
    ['.side.pack', 'height:100%'],
    ['.side h3', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:none'],
    ['.side h3 .tag', 'font-family:var(--font)'],
    ['.chips', 'display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;flex:none'],
    ['.chips button', 'padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--dim)'],
    ['.chips button.on', 'background:var(--accsoft);border-color:var(--accline);color:var(--bright)'],
    ['.find', 'width:100%;margin-bottom:6px;flex:none'],
    ['.list', 'overflow:auto;min-height:0;padding-right:4px'],
    ['.ln', 'padding:7px 0;border-bottom:1px solid var(--line2)'],
    ['.ln .top', 'display:flex;gap:8px;align-items:baseline'],
    ['.ln .nm', 'flex:1;color:var(--bright);overflow-wrap:anywhere'],
    ['.ln .c', 'color:var(--acc);font-variant-numeric:tabular-nums'],
    ['.ln .ctl', 'display:flex;gap:5px;justify-content:flex-end;margin-top:5px;flex-wrap:wrap'],
    ['.ln .in', 'width:52px;height:25px;font-size:max(12px,calc(var(--size,15px) - 1.5px))'],
    ['.ln.chg', 'background:var(--accsoft);box-shadow:-3px 0 0 var(--acc)'],
    ['.ln.off .nm', 'color:var(--dim)'],
    ['.watch', 'color:var(--blue);border:1px solid var(--blue);border-radius:6px;padding:7px 12px']
  ].map(function (r) { return '#' + ID + (r[0] ? ' ' + r[0] : '') + '{' + r[1] + '}'; }).join('\n');

  function part(name) { return document.getElementById(ID + '-' + name); }
  function leave() { net(data && data.watching ? '/trade unwatch' : '/trade cancel'); }

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel"><div class="ph" style="padding-right:18px"><h2 id="' + ID + '-title">Trade</h2><span class="sub" id="' + ID + '-number"></span><span class="sp"></span>' +
      '<span class="dim" id="' + ID + '-idle"></span><button class="btn small" type="button" id="' + ID + '-past">Past Trades</button></div>' +
      '<div class="pb"><div class="watch" id="' + ID + '-watch" hidden></div><div id="' + ID + '-split" hidden></div><div class="three">' +
      '<div class="side pack" id="' + ID + '-pack"></div><div class="side" id="' + ID + '-mine"></div><div class="side" id="' + ID + '-theirs"></div></div></div>' +
      '<div class="pf"><span class="bad" id="' + ID + '-gift"></span><span class="dim" id="' + ID + '-state"></span><span class="sp"></span>' +
      '<button class="btn" type="button" id="' + ID + '-sale">Buy for the Company</button>' +
      '<button class="btn bad" type="button" id="' + ID + '-cancel">Walk Away</button>' +
      '<button class="btn main" type="button" id="' + ID + '-ok">Agree</button></div><div id="' + ID + '-history"></div></div>';
    document.body.appendChild(root);
    part('cancel').onclick = leave;
    // A sale out of Skyrim (#1393): only a company worker sees it.
    part('sale').onclick = function () { net('/trade sale'); };
    part('past').onclick = function () { past = true; draw(); };
    /*
      Escape outside an editing field WALKS AWAY rather than hiding the panel.
      A trade you cannot see is a trade you have forgotten you are in, holding
      somebody else standing there waiting. In a text box its first press
      only leaves that edit; a fresh second press can then walk away.
    */
    document.addEventListener('keydown', function (ev) {
      if (!shown) { return; }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (ev.repeat) { return; }
        var field = ev.target || document.activeElement;
        if (field && root.contains(field) &&
            (field.tagName === 'INPUT' || field.tagName === 'TEXTAREA' || field.isContentEditable)) {
          field.blur();
          return;
        }
        if (past) { past = false; draw(); return; }
        leave();
      }
    });
    return root;
  }

  function pile(items, gold) {
    var list = (items || []).map(function (item) { return item.c + ' ' + item.n; });
    if (gold) { list.push(gold + ' gold'); }
    return esc(list.join(', ') || 'Nothing');
  }

  function drawHistory() {
    put(part('history'), !past ? '' : K.sheet('class="sheet" style="width:760px"', '<h3>Past Trades</h3><table><thead><tr><th>When</th><th>With</th><th>You gave</th><th>You got</th></tr></thead><tbody>' +
      ((data.history || []).map(function (row) {
        return '<tr><td class="dim nw">' + new Date(row.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</td><td>' + esc(row.them) +
          (row.company ? ' <span class="tag">For the company</span>' : '') + '</td><td>' + pile(row.gave, row.goldGave) + '</td><td>' + pile(row.got, row.goldGot) +
          (row.company ? '<div class="dim">Price ' + row.companyPrice + ' · cut ' + row.workerCut + ' · leaves Skyrim ' + row.companyFee + '</div>' : '') + '</td></tr>';
      }).join('') || '<tr><td colspan="4" class="dim">None</td></tr>') +
      '</tbody></table><div class="row"><span class="sp"></span><button class="btn" type="button" id="' + ID + '-back">Close</button></div>'));
    K.ringed(part('history'));
    if (past) { part('back').onclick = function () { past = false; draw(); }; }
  }

  function submitGold(value) {
    var draft = goldDraft, sentSession = sessionId;
    if (net('/trade gold ' + value)) {
      // This is local delivery acceptance, not a server receipt. Subsequent
      // authoritative views own submitted text; unrelated views keep unsent text.
      if (sessionId === sentSession && goldDraft === draft) goldDraft = null;
      if (shown) draw();
    }
  }

  /*
    WHAT A BUTTON ASKS FOR, #1718. Each line is one piece (a key to one
    house, a sword at its own condition, an enchanted dagger), and the
    server numbers each piece for the trade, so a button sends '#' and that
    number: the piece the line was drawn for, never the first one that has
    its name. A server from before #1718 sends no number and is asked by
    the name.
  */
  function ref(line) {
    return line.p ? '#' + line.p : String(line.n);
  }

  /*
    A SALE OUT OF SKYRIM (#1393). When a company worker has pressed Buy for
    the company, both sides read what happens before they agree: the things
    leave Skyrim, and the gold is split as the server says. The seller sees
    the worker's cut too (Patrick, 17 Dec).
  */
  function saleHtml(s) {
    if (!s) { return ''; }
    var buyer = s.mine ? you() : s.worker, seller = s.mine ? data.them : you();
    var rows;
    if (s.available !== true) {
      rows = [['Price', s.price ? s.price + ' gold' : 'None yet']].concat(s.price ? [['Payout', '<span class="bad">Unavailable</span>']] : []);
    } else {
      var gets = s.seller + ' gold';
      var cut = s.cut ? s.cut + ' gold (' + Math.round(100 * s.cut / s.price) + '%)' : 'None';
      rows = [['Price', s.price + ' gold'], [s.mine ? (data.watching ? esc(buyer) + '\'s cut' : 'Your cut') : esc(buyer) + '\'s cut', cut],
        ['Leaves Skyrim', s.gone ? s.gone + ' gold' : 'No gold'], [s.mine || data.watching ? esc(seller) + ' receives' : 'You receive', gets]];
    }
    return '<div class="card"><div class="lbl">Leaves Skyrim: what ' + (s.mine || data.watching ? esc(seller) + ' puts' : 'you put') + ' up</div><div class="kv" style="grid-template-columns:auto 1fr auto 1fr">' +
      rows.map(function (r) { return '<b>' + r[0] + '</b><span>' + r[1] + '</span>'; }).join('') + '</div></div>';
  }

  function you() { return data.watching ? data.you : 'You'; }
  function agreed(on, waiting) { return '<span class="tag' + (on ? ' ok' : '') + '">' + (on ? 'Agreed' : waiting) + '</span>'; }
  function small(words, attrs, off) { return '<button class="btn small" type="button" ' + attrs + (off ? ' disabled' : '') + '>' + window.thornswoodTheme.title(words) + '</button>'; }

  function packHtml() {
    var off = !!data.watching;
    var low = filter.toLowerCase();
    var kinds = [];
    (data.pack || []).forEach(function (it) {
      var k = it.k || 'Other';
      if (kinds.indexOf(k) < 0) { kinds.push(k); }
    });
    kinds.sort();
    if (cat && kinds.indexOf(cat) < 0) { cat = ''; }
    var items = (data.pack || []).filter(function (it) {
      if (cat && (it.k || 'Other') !== cat) { return false; }
      return !low || String(it.n).toLowerCase().indexOf(low) !== -1 ||
        String(it.k || '').toLowerCase().indexOf(low) !== -1;
    });
    return '<h3>' + (off ? esc(data.you) + '\'s Pack' : 'Your Pack') + '</h3><div class="chips">' + [''].concat(kinds).map(function (k) {
      return '<button type="button" data-cat="' + esc(k) + '" class="' + (cat === k ? 'on' : '') + '" aria-pressed="' + (cat === k) + '">' + (esc(k) || 'All') + '</button>';
    }).join('') + '</div><input class="in find" type="search" id="' + ID + '-find" aria-label="Find by name" placeholder="Find by name" value="' + esc(filter) + '"><div class="list">' +
      (items.length > 200 ? '<div class="dim">200 of ' + items.length + ' shown</div>' : '') +
      (items.length ? '' : '<div class="dim">' + (low ? 'No matches.' : cat ? 'Nothing in that group.' : 'Nothing.') + '</div>') +
      // A pack of two hundred things is not a list anybody reads.
      items.slice(0, 200).map(function (it) {
        var at = esc(ref(it)), key = 'add:' + ref(it), left = it.available === undefined ? it.c : it.available, shut = off || !!it.unavailable;
        function quick(n, words) { return left >= n ? small(words, 'data-quick="' + at + '" data-n="' + n + '"', shut) : ''; }
        return '<div class="ln' + (it.unavailable ? ' off' : '') + '" data-row-key="' + esc(key) + '"><div class="top"><span class="nm">' + esc(it.n) + '</span><span class="c">' + left + '</span></div>' +
          (it.unavailable ? '<div class="dim">' + esc(it.unavailable) + '</div>' : off ? '' :
            '<div class="ctl"><input class="in" inputmode="numeric" data-side="add" data-for="' + at + '" aria-label="Count to offer" placeholder="1" value="' + esc(typed[key] || '') + '">' +
            small('Add', 'data-add="' + at + '"', shut) + quick(1, 'Add 1') + quick(5, 'Add 5') + quick(10, 'Add 10') +
            (left > 1 ? small('All', 'data-quick="' + at + '" data-n="' + left + '"', shut) : '') + '</div>') + '</div>';
      }).join('') + '</div>';
  }

  function mineHtml() {
    var off = !!data.watching;
    var rows = (data.mine || []).map(function (row) {
      var at = esc(ref(row)), key = 'rem:' + ref(row);
      return '<div class="ln' + (changed['mine:' + ref(row)] ? ' chg' : '') + '" data-row-key="' + esc(key) + '"><div class="top"><span class="nm">' + esc(row.n) + '</span><span class="c">' + row.c + '</span></div>' +
        (off ? '' : '<div class="ctl"><input class="in" inputmode="numeric" data-side="rem" data-for="' + at + '" aria-label="Count to take back" placeholder="1" value="' + esc(typed[key] || '') + '">' +
          small('Take', 'data-take="' + at + '"') + (row.c > 1 ? small('Take 1', 'data-rem="' + at + '" data-n="1"') : '') + small('Take back', 'data-rem="' + at + '"') + '</div>') + '</div>';
    }).join('');
    return '<h3>' + (off ? esc(data.you) + ' is offering ' : 'You are offering ') + agreed(data.iAgreed, 'Not agreed') + '<span class="sp"></span><span class="dim nums">' + (data.mine || []).length + ' / ' + (data.mostLines || 48) + '</span></h3>' +
      '<div class="list">' + rows + (data.myGold ? '<div class="ln' + (changed['mine:gold'] ? ' chg' : '') + '"><div class="top"><span class="nm">Gold</span><span class="c">' + data.myGold + '</span></div></div>' : rows ? '' : '<div class="dim">Nothing yet.</div>') + '</div>' +
      '<div class="ln"><div class="top"><span class="nm">Gold in pack</span><span class="c">' + (data.heldGold || 0) + '</span></div>' + (off ? '' :
        '<div class="ctl"><input class="in" style="width:80px" id="' + ID + '-gold" inputmode="numeric" aria-label="Gold to offer" value="' + esc(goldDraft === null ? (data.myGold || 0) : goldDraft) + '">' +
        small('Set', 'data-do="gold"') + small('All', 'data-do="goldall"') + small('None', 'data-do="goldclear"') + '</div>') + '</div>';
  }

  function theirsHtml() {
    var rows = (data.theirs || []).map(function (row) {
      // What kind of thing it is, its condition, and what is laid on it.
      return '<div class="ln' + (changed['theirs:' + ref(row)] ? ' chg' : '') + '" data-row-key="' + esc('got:' + ref(row)) + '"><div class="top"><span class="nm">' + esc(row.n) + '</span><span class="c">' + row.c + '</span></div>' +
        ((row.details || []).length ? '<div class="dim">' + row.details.map(esc).join(' · ') + '</div>' : '') + '</div>';
    }).join('');
    return '<h3>' + esc(data.them) + ' is offering ' + agreed(data.theyAgreed, 'deciding') + '</h3><div class="list">' + rows +
      (data.theirGold ? '<div class="ln' + (changed['theirs:gold'] ? ' chg' : '') + '"><div class="top"><span class="nm">Gold</span><span class="c">' + data.theirGold + '</span></div></div>' : rows ? '' : '<div class="dim">Nothing yet.</div>') + '</div>';
  }

  function draw() {
    if (!root || !data) { return; }
    var watching = !!data.watching, them = data.them || 'somebody';
    part('title').textContent = watching ? 'Trade' : data.sale ? (data.sale.mine ? 'Buying for the company from ' : 'Selling out of Skyrim to ') + them : 'Trading with ' + them;
    part('number').textContent = !watching && Number(data.theirNumber) > 0 ? 'Character #' + data.theirNumber : '';
    put(part('idle'), 'Ends in ' + K.until(idleLeft));
    part('past').hidden = watching;
    part('watch').hidden = !watching;
    part('watch').textContent = watching ? 'Watching: ' + data.you + ' and ' + them : '';
    part('split').hidden = !data.sale;
    put(part('split'), saleHtml(data.sale));
    put(part('pack'), packHtml());
    put(part('mine'), mineHtml());
    put(part('theirs'), theirsHtml());
    drawHistory();

    var offerVersion = data.offerVersion;
    var versioned = typeof offerVersion === 'string' && /^[0-9a-f]{48}$/.test(offerVersion);
    part('state').textContent = !versioned ? 'Waiting for the offer.' : data.iAgreed && data.theyAgreed ? 'Swapping...' :
      watching ? '' : data.iAgreed ? 'Waiting for ' + them + '.' : data.theyAgreed ? them + ' has agreed.' : changedOffer ? 'Changed. Both agreements are taken back.' : '';
    // One side giving for nothing is said before it is agreed to (Patrick, 17 Dec).
    var gives = (data.mine || []).length || data.myGold, receives = (data.theirs || []).length || data.theirGold;
    part('gift').textContent = watching || data.sale || !gives === !receives ? '' : (gives ? them + ' offers' : 'You offer') + ' nothing for ' +
      (gives ? 'your ' : 'their ') + ((gives ? data.myGold : data.theirGold) ? 'gold' : 'things');

    var saleBtn = part('sale');
    saleBtn.hidden = watching || !data.canBuy;
    saleBtn.textContent = data.sale && data.sale.mine ? 'Make it a trade' : 'Buy for the company';
    part('cancel').textContent = watching ? 'Close' : 'Walk Away';
    var okBtn = part('ok');
    okBtn.hidden = watching;
    okBtn.textContent = data.iAgreed ? 'Agreed' : 'Agree';
    // Capture this draw, rather than reading whichever data arrives after a
    // click. The server checks it again before recording any agreement.
    var canAgree = !watching && !past && versioned && (!data.sale || data.sale.available === true) && !data.iAgreed;
    okBtn.disabled = !canAgree;
    okBtn.onclick = function () { if (canAgree) { net('/trade agree ' + offerVersion); } };

    part('find').oninput = function () { filter = this.value; draw(); };
    var chips = part('pack').querySelectorAll('button[data-cat]');
    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].onclick = function () { cat = this.getAttribute('data-cat') || ''; draw(); };
    }
    if (watching) { return; }
    wire(part('pack')); wire(part('mine'));
    part('gold').oninput = function () { goldDraft = this.value; };
    showDrafts();
  }

  /*
    What each box holds is this page's to say: what is typed and not yet
    sent, or else what the server says. A box kept through an update keeps
    whatever was in it, so it is told here, and only when it differs, so
    the caret stays where it was.
  */
  function showDrafts() {
    var gold = root.querySelector('#' + ID + '-gold');
    setValue(gold, goldDraft === null ? String(data.myGold || 0) : goldDraft);
    setValue(root.querySelector('#' + ID + '-find'), filter);
    var boxes = root.querySelectorAll('input[data-for]');
    for (var i = 0; i < boxes.length; i++) {
      setValue(boxes[i], typed[(boxes[i].getAttribute('data-side') || 'add') + ':' + boxes[i].getAttribute('data-for')] || '');
    }
  }
  function setValue(box, value) {
    if (box && box.value !== value) { box.value = value; }
  }

  // In place, so a count being typed and its focus outlast the update (#4475).
  function put(host, html) {
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(host, html, sessionId); } else { host.innerHTML = html; }
  }

  function readQty(where, name) {
    var boxes = where.querySelectorAll('input');
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].getAttribute('data-for') !== name) { continue; }
      var raw = String(boxes[i].value || '').replace(/[^0-9]/g, '');
      var n = parseInt(raw, 10);
      if (!n || n < 1) { n = 1; }
      if (n > 9999) { n = 9999; }
      return n;
    }
    return 1;
  }

  function wire(where) {
    var boxes = where.querySelectorAll('input');
    for (var q = 0; q < boxes.length; q++) {
      if (!boxes[q].getAttribute('data-for')) { continue; }
      boxes[q].oninput = function () {
        var side = this.getAttribute('data-side') || 'add';
        typed[side + ':' + this.getAttribute('data-for')] = this.value;
      };
    }
    var b = where.querySelectorAll('button[data-add],button[data-rem],button[data-do],button[data-quick],button[data-take]');
    for (var i = 0; i < b.length; i++) {
      b[i].onclick = function () {
        if (this.disabled || this.hasAttribute('disabled')) return;
        var addWhat = this.getAttribute('data-add');
        var remWhat = this.getAttribute('data-rem');
        var quickWhat = this.getAttribute('data-quick');
        var takeWhat = this.getAttribute('data-take');
        if (addWhat) { net('/trade add ' + addWhat + ' ' + readQty(where, addWhat)); return; }
        if (takeWhat) { net('/trade remove ' + takeWhat + ' ' + readQty(where, takeWhat)); return; }
        if (quickWhat) { net('/trade add ' + quickWhat + ' ' + this.getAttribute('data-n')); return; }
        if (remWhat) {
          var n = this.getAttribute('data-n');
          net('/trade remove ' + remWhat + (n ? ' ' + n : ''));
          return;
        }
        var act = this.getAttribute('data-do');
        var g = root.querySelector('#' + ID + '-gold');
        if (act === 'gold') { submitGold(g ? g.value : '0'); }
        else if (act === 'goldall') {
          var all = (data && data.heldGold) || 0;
          if (g) { g.value = String(all); }
          goldDraft = String(all);
          submitGold(all);
        }
        else if (act === 'goldclear') {
          if (g) { g.value = '0'; }
          goldDraft = '0';
          submitGold(0);
        }
      };
    }
  }

  function open() {
    build();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    draw();
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    stop = K.live(root);
    tell('opened');
  }

  function close() {
    resetDrafts(); sessionId = '';
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    if (root) { root.className = ''; }
    tell('closed');
  }

  function compareOffer(previous, next) {
    if (previous.offerVersion === next.offerVersion) return;
    changedOffer = true;
    changed = {};
    ['mine', 'theirs'].forEach(function (side) {
      var counts = {};
      (previous[side] || []).forEach(function (row) { counts[ref(row)] = row.c; });
      (next[side] || []).forEach(function (row) {
        if (counts[ref(row)] !== row.c) changed[side + ':' + ref(row)] = true;
      });
    });
    if (previous.myGold !== next.myGold) changed['mine:gold'] = true;
    if (previous.theirGold !== next.theirGold) changed['theirs:gold'] = true;
  }

  window.thornswoodTrade = {
    open: open,
    close: close,
    toggle: function () { if (shown) { leave(); } },
    isOpen: function () { return shown; },
    /*
      THE PANEL FOLLOWS THE TRADE RATHER THAN A KEY. The server sends
      open:false when the trade ends, whichever way it ended, so the window
      cannot be left up over a trade that is over.
    */
    setData: function (d) {
      var previous = data;
      data = d || null;
      if (!data || !data.open) { close(); return; }
      var nextSession = typeof data.sessionId === 'string' && /^[0-9a-f]{48}$/.test(data.sessionId) ? data.sessionId : '';
      if (!nextSession || nextSession !== sessionId) resetDrafts();
      else if (previous && previous.open) compareOffer(previous, data);
      sessionId = nextSession;
      idleLeft = Math.min(Number(data.idleFor) || 0, Math.max(0, Number(data.idleRemaining) || 0));
      if (!shown) { open(); } else { draw(); }
    }
  };

  build();
  // Owner updates can precede this asynchronously loaded script (#1275).
  if (window.thornswoodTradeView) {
    window.thornswoodTrade.setData(window.thornswoodTradeView);
  }
  tell('ready');
})();
