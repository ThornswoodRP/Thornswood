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

  THE CONTRACT with thornswood-front.js:
    window.thornswoodTrade = { open, close, toggle, isOpen, setData }
    page -> plugin  'trade:ready' | 'trade:opened' | 'trade:closed'
*/
(function () {
  if (window.thornswoodTrade) { return; }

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
  var selected = '', removeSelected = '', detailKey = '', past = false, receiptId = '', changed = {}, changedOffer = false;
  var idleUntil = 0, idleFor = 0;

  function resetDrafts() {
    typed = {}; goldDraft = null; filter = ''; cat = '';
    selected = ''; removeSelected = ''; detailKey = ''; past = false; receiptId = ''; changed = {}; changedOffer = false;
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

  /*
    THE LOOK IS THE K PANEL'S, as the journal's and the party panel's are.
    Patrick, 23 September, about the journal: "the journal menu works but is
    ugly asf and doesn't match the theme we use with our other menus". This
    window was drawn from the same old template: system-ui sans serif, a
    rounded 12px panel, flat grey #1b1f26 and #212630 and a brass #d9ab52.
    It now carries thornswood-skills.js's values, the way the head of
    thornswood-party.js describes, and tools/test-party-trade-theme.js fails
    on a colour here that the K panel does not use.

    THIS IS WHERE ITEMS CHANGE HANDS, so no control got smaller. Every button
    keeps the font size and padding it had, Agree and Walk away keep their
    larger ones, and the buttons and the two boxes carry the line height the
    old type gave them, so each is the height it was whichever font of the
    stack the machine has. Uppercase and spaced, every button is wider than
    it was. Measured in Edge at 1920 by 1080 under the front's reset on
    24 September: the row buttons 24px tall as before, Agree and Walk away
    35px, the find and gold boxes 32px, and all of them inside their rows.
    Agree, once you have agreed, is drawn at the same opacity it was.

    No :hover, for the reason the K panel has none (see the head of
    thornswood-skills.js). The front's stylesheet in this same document sets
    margin, padding, border and background to nothing on every element, so
    each rule sets what it needs.
  */
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483100;display:none;',
    '  background:radial-gradient(ellipse at center,rgba(0,0,0,.50) 0%,rgba(0,0,0,.72) 100%);',
    '  font-family:"Palatino Linotype",Palatino,Georgia,serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' *{box-sizing:border-box}',
    '#' + ID + ' .panel{width:1120px;max-width:calc(100vw - 48px);height:640px;',
    '  max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;',
    '  background:rgba(11,10,8,.94);border:1px solid rgba(198,170,109,.42);',
    '  outline:1px solid rgba(198,170,109,.14);outline-offset:4px;',
    '  box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden}',
    '#' + ID + ' h2{margin:0;padding:18px 24px 14px;font-size:26px;font-weight:normal;line-height:1.1;',
    '  color:#f6e9c8;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .header{display:flex;align-items:center;gap:15px;padding-right:20px;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .header h2{flex:1;border-bottom:0}',
    '#' + ID + ' .head-name{flex:1;padding:12px 24px}',
    '#' + ID + ' .head-name h2{padding:0 0 4px}',
    '#' + ID + ' .character-number{color:rgba(217,207,180,.7);font-size:13px}',
    '#' + ID + ' .clock{font-size:13px;min-width:148px;color:#cfba8d}',
    '#' + ID + ' .clock-track{display:block;height:3px;margin-top:6px;background:#4b402b}',
    '#' + ID + ' .clock-fill{display:block;width:100%;height:3px;background:#d2b87b}',
    '#' + ID + ' .cols{display:grid;grid-template-columns:1.03fr 1fr 1fr;gap:12px;padding:16px 18px;overflow:hidden}',
    '#' + ID + ' .col{overflow:auto;padding:14px 13px;border:1px solid rgba(198,170,109,.25);background:rgba(0,0,0,.20);',
    '  font-size:16px;min-width:0;overflow-x:hidden}',
    '#' + ID + ' .col:last-child{border-right:1px solid rgba(198,170,109,.25)}',
    '#' + ID + ' h3{margin:0 0 9px;padding-bottom:10px;font-size:19px;display:flex;justify-content:space-between;gap:8px;',
    '  color:#e9d19b;font-weight:normal;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' .line{display:flex;align-items:stretch;gap:8px;padding:10px 6px;flex-wrap:wrap;',
    '  border-bottom:1px solid rgba(198,170,109,.18);margin-bottom:2px}',
    '#' + ID + ' .line.selected,#' + ID + ' .line.changed{background:rgba(198,170,109,.10);box-shadow:inset 3px 0 #d5b87c}',
    '#' + ID + ' .line.unavailable{color:#a29985}',
    '#' + ID + ' .line.unavailable .top{opacity:.65}',
    '#' + ID + ' .line .reason{font-size:13px;color:#b2a68d;flex-basis:100%}',
    '#' + ID + ' .packline .acts,#' + ID + ' .offerline .acts{display:none}',
    '#' + ID + ' .packline.selected .acts,#' + ID + ' .offerline.selected .acts{display:flex}',
    '#' + ID + ' .receipt-detail{flex:1 1 100%;min-width:0}',
    '#' + ID + ' .top{display:flex;align-items:center;gap:10px;flex:1 1 100%;min-width:0}',
    '#' + ID + ' .acts{display:flex;align-items:center;gap:8px;flex-wrap:wrap;width:100%}',
    '#' + ID + ' .line .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:17px}',
    '#' + ID + ' button.nm{text-align:left;background:transparent;border:0;padding:1px 3px;line-height:24px;letter-spacing:0;text-transform:none}',
    '#' + ID + ' button.nm:focus{outline:1px solid rgba(198,170,109,.55)}',
    '#' + ID + ' .line .c{color:rgba(217,207,180,.7);font-variant-numeric:tabular-nums;font-size:16px}',
    '#' + ID + ' .qty{width:88px;margin:0;flex:none}',
    '#' + ID + ' button{font-family:inherit;font-style:normal;font-weight:normal;cursor:pointer;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.25);color:#e9d19b;',
    '  padding:5px 10px;font-size:15px;line-height:20px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}',
    '#' + ID + ' .foot button{padding:8px 18px;font-size:16px;line-height:22px}',
    '#' + ID + ' button.go{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' button.off{opacity:.55}',
    '#' + ID + ' button:disabled{cursor:default;opacity:.55}',
    '#' + ID + ' input{font-family:inherit;font-size:16px;line-height:22px;color:#f6e9c8;background:rgba(0,0,0,.35);',
    '  border:1px solid rgba(198,170,109,.30);padding:8px 10px;width:100%;margin-bottom:9px}',
    '#' + ID + ' input:focus{border-color:rgba(198,170,109,.55)}',
    '#' + ID + ' .none{color:rgba(217,207,180,.7);font-style:italic;padding:6px 2px;line-height:1.5}',
    '#' + ID + ' .chips{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}',
    '#' + ID + ' .chips button{font-size:12px;letter-spacing:0;text-transform:none;padding:2px 7px;line-height:18px}',
    '#' + ID + ' .chips button.on{background:#c6aa6d;border-color:#e9d19b;color:#1b1205}',
    '#' + ID + ' .gold{display:flex;gap:7px;align-items:center;margin-top:14px;flex-wrap:wrap;padding:10px;border:1px solid rgba(198,170,109,.28);background:#211c12;position:sticky;bottom:0}',
    '#' + ID + ' .gold input{width:110px;margin:0}',
    '#' + ID + ' .available,#' + ID + ' .offer-count{font-size:13px;color:#b3a384}',
    '#' + ID + ' .changed-label{font-size:12px;color:#e6bd66;display:block;line-height:18px}',
    '#' + ID + ' .offerline button[data-partial],#' + ID + ' .offerline button[data-rem],#' + ID + ' button[data-detail]{font-size:13px;letter-spacing:.04em;padding:3px 7px}',
    '#' + ID + ' .offer-detail,#' + ID + ' .receipt-detail{margin-top:12px;border:1px solid rgba(198,170,109,.35);background:#211c14;padding:12px;font-size:14px;line-height:1.6}',
    '#' + ID + ' .offer-detail strong,#' + ID + ' .receipt-detail strong{display:block;color:#e9d19b;font-size:16px}',
    '#' + ID + ' .gift{font-size:14px;color:#e2b38e;background:#352417;border:1px solid #7b4c2f;padding:7px 13px;margin:0 20px 8px}',
    '#' + ID + ' .history{display:none;grid-column:1/-1;overflow:auto;padding:14px;border:1px solid rgba(198,170,109,.28)}',
    '#' + ID + ' .ok{color:#9fcf92}',
    '#' + ID + ' .sale{padding:10px 12px;margin-bottom:10px;line-height:1.5;',
    '  border:1px solid rgba(198,170,109,.55);background:rgba(0,0,0,.20)}',
    '#' + ID + ' .wait{color:rgba(217,207,180,.7)}',
    '#' + ID + ' .foot{padding:12px 20px;border-top:1px solid rgba(198,170,109,.22);display:flex;gap:12px;',
    '  align-items:center;font-size:13.5px;font-style:italic;color:rgba(217,207,180,.7)}',
    // The K panel's scrollbars, the same rules scoped to this window, so it
    // has them whether or not the K panel's page loaded first.
    '#' + ID + ' ::-webkit-scrollbar{width:10px;height:10px}',
    '#' + ID + ' ::-webkit-scrollbar-track{background:rgba(0,0,0,.25)}',
    '#' + ID + ' ::-webkit-scrollbar-thumb{background:rgba(198,170,109,.35);border:2px solid transparent;',
    '  background-clip:padding-box;border-radius:6px}',
    '#' + ID + ' ::-webkit-scrollbar-thumb:active{background:rgba(233,209,155,.55);background-clip:padding-box}',
    '#' + ID + ' ::-webkit-scrollbar-corner{background:transparent}'
  ].join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML =
      '<div class="panel">' +
      '<div class="header"><div class="head-name"><h2 id="' + ID + '-title">Trade</h2><div class="character-number" id="' + ID + '-number"></div></div><button id="' + ID + '-past">Past trades</button><div class="clock">Idle time remaining <b id="' + ID + '-idle">--:--</b><span class="clock-track"><span id="' + ID + '-bar" class="clock-fill"></span></span></div></div>' +
      '<div class="cols">' +
      '<div class="col" id="' + ID + '-pack"></div>' +
      '<div class="col" id="' + ID + '-mine"></div>' +
      '<div class="col" id="' + ID + '-theirs"></div>' +
      '<div class="history" id="' + ID + '-history"></div>' +
      '</div>' +
      '<div><div class="gift" id="' + ID + '-gift" style="display:none"></div><div class="foot"><span id="' + ID + '-state"></span><span style="flex:1"></span>' +
      '<button id="' + ID + '-sale" style="display:none">Buy for the company</button>' +
      '<button id="' + ID + '-cancel">Cancel trade</button>' +
      '<button class="go" id="' + ID + '-ok">Accept trade</button></div></div>' +
      '</div>';
    document.body.appendChild(root);
    root.querySelector('#' + ID + '-cancel').onclick = function () { net('/trade cancel'); };
    // A sale out of Skyrim (#1393): only a company worker sees it.
    root.querySelector('#' + ID + '-sale').onclick = function () { net('/trade sale'); };
    root.querySelector('#' + ID + '-past').onclick = function () { past = !past; draw(); };
    if (window.setInterval) window.setInterval(updateClock, 250);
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
        net('/trade cancel');
      }
    });
    return root;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Text and double-quoted HTML attributes have different escaping rules.
  function attr(s) { return esc(s).replace(/"/g, '&quot;'); }

  function updateClock() {
    if (!shown || !idleFor) return;
    var remaining = Math.max(0, idleUntil - Date.now());
    var secs = Math.ceil(remaining / 1000);
    root.querySelector('#' + ID + '-idle').textContent = Math.floor(secs / 60) + ':' + ('0' + secs % 60).slice(-2);
    root.querySelector('#' + ID + '-bar').style.width = (100 * remaining / idleFor) + '%';
  }

  function updateHistory() {
    var el = root.querySelector('#' + ID + '-history');
    var rows = data.history || [];
    var html = '<h3>Past trades <span class="offer-count">Last ' + rows.length + '</span></h3>';
    if (!rows.length) html += '<p class="none">No completed trades recorded yet.</p>';
    rows.forEach(function (row) {
      html += '<div class="line"><div class="top"><span class="nm">' + esc(row.them) + '</span><span class="available">' +
        new Date(row.at).toLocaleDateString() + ' · ' + (row.company ? 'Company sale' : 'Trade') + '</span><button data-receipt="' + attr(row.id) + '">Details</button></div>';
      if (row.id === receiptId) {
        function pile(items, gold) {
          var list = (items || []).map(function (item) { return esc(item.n) + ' ×' + item.c; });
          if (gold) list.push(gold + ' gold');
          return list.length ? list.join('<br>') : 'Nothing';
        }
        html += '<div class="receipt-detail"><strong>You gave</strong>' + pile(row.gave, row.goldGave) +
          '<strong>You received</strong>' + pile(row.got, row.goldGot) +
          (row.company ? '<p>Company price: ' + row.companyPrice + ' gold · fee: ' + row.companyFee + ' · worker cut: ' + row.workerCut + '</p>' : '') + '</div>';
      }
      html += '</div>';
    });
    put(el, html);
    var buttons = el.querySelectorAll('button[data-receipt]');
    for (var i = 0; i < buttons.length; i++) buttons[i].onclick = function () {
      var id = this.getAttribute('data-receipt'); receiptId = id === receiptId ? '' : id; updateHistory();
    };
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
    leave Skyrim, and the gold is split as the server says.
  */
  function saleLine(s) {
    if (!s) { return ''; }
    var split = s.available !== true
      ? (s.price ? 'The company payout is unavailable. Read the trade again before agreeing.'
                 : (s.mine ? 'Put the price up as gold.' : 'No price is up yet.'))
      : (s.cut || s.gone)
      ? (s.mine
        ? 'Of ' + s.price + ' gold, ' + esc(data.them) + ' receives ' + s.seller + ', ' + s.cut +
          ' stays with you for handling it, and ' + s.gone + ' leaves the world.'
        : 'Of ' + s.price + ' gold, you receive ' + s.seller + ', ' + s.cut + ' is ' + esc(s.worker) +
          '\'s for handling it, and ' + s.gone + ' leaves the world.')
      : (s.price
        ? 'Nothing is cut: the whole ' + s.price + ' goes to ' + (s.mine ? esc(data.them) : 'you') + '.'
        : (s.mine ? 'Put the price up as gold.' : 'No price is up yet.'));
    return '<div class="sale">' + (s.mine
      ? 'You are buying for the Free Skyrim Trading Company. What ' + esc(data.them) +
        ' puts up leaves Skyrim and does not come back. Your gold is the price. '
      : esc(s.worker) + ' is buying for the Free Skyrim Trading Company. What you put up leaves Skyrim ' +
        'and does not come back. Their gold is the price. ') + split + '</div>';
  }

  function draw() {
    if (!root || !data) { return; }
    root.querySelector('#' + ID + '-title').textContent = data.sale
      ? (data.sale.mine ? 'Buying for the company from ' + (data.them || 'somebody')
                        : 'Selling out of Skyrim to ' + (data.them || 'somebody'))
      : 'Trading with ' + (data.them || 'somebody');
    root.querySelector('#' + ID + '-number').textContent = Number(data.theirNumber) > 0 ? 'Character #' + data.theirNumber : '';
    var saleBtn = root.querySelector('#' + ID + '-sale');
    saleBtn.style.display = data.canBuy ? '' : 'none';
    saleBtn.textContent = data.sale && data.sale.mine ? 'Make it a trade' : 'Buy for the company';
    var pastBtn = root.querySelector('#' + ID + '-past');
    pastBtn.textContent = past ? 'Back to trade' : 'Past trades';
    var historyPanel = root.querySelector('#' + ID + '-history');
    historyPanel.style.display = past ? 'block' : 'none';
    var columns = root.querySelectorAll('.col');
    for (var col = 0; col < columns.length; col++) columns[col].style.display = past ? 'none' : '';
    if (past) updateHistory();

    // What you are carrying, with a box to narrow it down: a pack of two
    // hundred things is not a list anybody reads.
    var pack = root.querySelector('#' + ID + '-pack');
    var low = filter.toLowerCase();
    var kinds = [];
    (data.pack || []).forEach(function (it) {
      var k = it.k || 'Other';
      if (kinds.indexOf(k) < 0) { kinds.push(k); }
    });
    kinds.sort();
    if (cat && kinds.indexOf(cat) < 0) { cat = ''; }
    var ph = '<h3>Your pack <span class="offer-count">' + (data.pack || []).reduce(function (count, row) { return count + (Number(row.c) || 0); }, 0) + ' objects</span></h3>' +
             '<input id="' + ID + '-find" aria-label="Find by name" placeholder="Find by name" value="' + attr(filter) + '">';
    ph += '<div class="chips"><button data-cat=""' + (cat ? '' : ' class="on"') + '>All</button>';
    for (var c = 0; c < kinds.length; c++) {
      ph += '<button data-cat="' + attr(kinds[c]) + '"' + (cat === kinds[c] ? ' class="on"' : '') + '>' +
            esc(kinds[c]) + '</button>';
    }
    ph += '</div>';
    var items = (data.pack || []).filter(function (it) {
      if (cat && (it.k || 'Other') !== cat) { return false; }
      return !low || String(it.n).toLowerCase().indexOf(low) !== -1 ||
        String(it.k || '').toLowerCase().indexOf(low) !== -1;
    });
    if (!items.length) {
      ph += '<div class="none">' + (low ? 'No matches. Try a different name or choose All.'
        : cat ? 'Nothing in that category.' : 'You are carrying nothing.') + '</div>';
    } else {
      if (items.length > 200) ph += '<div class="none">Showing 200 of ' + items.length + ' matches. Use Find or a category to narrow the list.</div>';
      var grouped = {};
      var order = [];
      for (var i = 0; i < items.length && i < 200; i++) {
        var key = items[i].k || 'Other';
        if (!grouped[key]) { grouped[key] = []; order.push(key); }
        grouped[key].push(items[i]);
      }
      for (var g = 0; g < order.length; g++) {
        var rows = grouped[order[g]];
        for (var r = 0; r < rows.length; r++) {
          var it = rows[r];
          var itRef = attr(ref(it));
          var addKey = 'add:' + ref(it);
          var disabled = !!it.unavailable;
          var inactive = disabled ? ' disabled' : '';
          ph += '<div class="line packline' + (selected === ref(it) ? ' selected' : '') + (disabled ? ' unavailable' : '') + '" data-row-key="' + attr(addKey) + '"><div class="top">' +
                '<button class="nm" type="button" data-select="' + itRef + '" title="' + attr(it.n) + '"' + inactive + '>' + esc(it.n) + '</button>' +
                '<span class="c">×' + (it.available === undefined ? it.c : it.available) + '</span></div>' +
                (disabled ? '<span class="reason">' + esc(it.unavailable) + '</span>' : '') +
                '<div class="acts"><input class="qty" type="text" inputmode="numeric" data-side="add" data-for="' + itRef + '" aria-label="Count to offer" placeholder="1" value="' + attr(typed[addKey] || '') + '"' + inactive + '>' +
                '<button data-add="' + itRef + '" data-qty="' + itRef + '"' + inactive + '>Add</button></div></div>';
        }
      }
    }
    put(pack, ph);

    var mine = root.querySelector('#' + ID + '-mine');
    var mh = '<h3>You offer <span class="offer-count">' + (data.mine || []).length + ' / ' + (data.mostLines || 48) + '</span></h3>' +
             saleLine(data.sale);
    if (!(data.mine || []).length) { mh += '<div class="none">Nothing yet.</div>'; }
    for (var j = 0; j < (data.mine || []).length; j++) {
      var mineRow = data.mine[j];
      var mineRef = attr(ref(mineRow));
      var remKey = 'rem:' + ref(mineRow);
      mh += '<div class="line offerline' + (changed['mine:' + ref(mineRow)] ? ' changed' : '') + (removeSelected === ref(mineRow) ? ' selected' : '') + '" data-row-key="' + attr(remKey) + '"><div class="top"><span class="nm" title="' + attr(mineRow.n) + '">' + esc(mineRow.n) + (changed['mine:' + ref(mineRow)] ? '<span class="changed-label">Changed</span>' : '') + '</span>' +
            '<button data-partial="' + mineRef + '" aria-label="Choose quantity to remove">×' + mineRow.c + '</button><button data-rem="' + mineRef + '">Remove</button></div><div class="acts">' +
            '<input class="qty" data-side="rem" data-for="' + mineRef + '" aria-label="Count to take back" placeholder="How many" value="' + attr(typed[remKey] || '') + '">' +
            '<button data-take="' + mineRef + '">Take</button>' +
            (mineRow.c > 1 ? '<button data-rem="' + mineRef + '" data-n="1">Take 1</button>' : '') +
            '</div></div>';
    }
    mh += '<div class="gold"><span>Gold</span><span class="available">' + (data.heldGold || 0) + ' available</span>' +
          '<input id="' + ID + '-gold" inputmode="numeric" aria-label="Gold to offer" value="' + attr(goldDraft === null ? (data.myGold || 0) : goldDraft) + '">' +
          '<button data-do="gold">Set</button>' +
          '<button data-do="goldall">Max</button>' +
          '<button data-do="goldclear">None</button></div>';
    put(mine, mh);

    var theirs = root.querySelector('#' + ID + '-theirs');
    var th = '<h3>' + esc(data.them) + ' offers <span class="offer-count">' + (data.theirs || []).length + ' / ' + (data.mostLines || 48) + '</span></h3>';
    if (!(data.theirs || []).length && !data.theirGold) { th += '<div class="none">Nothing yet.</div>'; }
    for (var k = 0; k < (data.theirs || []).length; k++) {
      var theirsRow = data.theirs[k], theirsRef = ref(theirsRow);
      th += '<div class="line' + (changed['theirs:' + theirsRef] ? ' changed' : '') + '"><div class="top"><span class="nm" title="' + attr(theirsRow.n) + '">' + esc(theirsRow.n) + (changed['theirs:' + theirsRef] ? '<span class="changed-label">Changed</span>' : '') + '</span>' +
            '<span class="c">×' + theirsRow.c + '</span><button data-detail="' + attr(theirsRef) + '">Details</button></div></div>';
    }
    th += '<div class="gold"><span>Gold</span><span style="flex:1"></span><span class="c">' + (data.theirGold || 0) + '</span></div>';
    var detail = (data.theirs || []).find(function (row) { return ref(row) === detailKey; });
    if (detail) th += '<div class="offer-detail"><strong>' + esc(detail.n) + '</strong>' + (detail.details || []).map(esc).join('<br>') + '</div>';
    put(theirs, th);

    var offerVersion = data.offerVersion;
    var versioned = typeof offerVersion === 'string' && /^[0-9a-f]{48}$/.test(offerVersion);
    root.querySelector('#' + ID + '-state').innerHTML =
      '<span class="' + (data.iAgreed ? 'ok' : 'wait') + '">You · ' + (data.iAgreed ? 'Accepted' : 'Reviewing') + '</span> &nbsp; <span class="' + (data.theyAgreed ? 'ok' : 'wait') + '">' + esc(data.them) + ' · ' + (data.theyAgreed ? 'Accepted' : 'Reviewing') + '</span><br>' +
      (!versioned ? 'Waiting for a current offer.' : data.iAgreed && data.theyAgreed ? 'Swapping...' : changedOffer ? 'Offer changed. Both acceptances cleared.' : 'Changing either offer clears both acceptances.');
    var okBtn = root.querySelector('#' + ID + '-ok');
    okBtn.className = data.iAgreed ? 'off' : 'go';
    okBtn.textContent = data.iAgreed ? 'Accepted' : 'Accept trade';
    var payoutAvailable = !data.sale || data.sale.available === true;
    okBtn.disabled = past || !versioned || !payoutAvailable || !!data.iAgreed;
    // Capture this draw, rather than reading whichever data arrives after a
    // click. The server checks it again before recording any agreement.
    var canAgree = !past && versioned && payoutAvailable && !data.iAgreed;
    okBtn.onclick = function () { if (canAgree) { net('/trade agree ' + offerVersion); } };
    var gives = (data.mine || []).length || data.myGold, receives = (data.theirs || []).length || data.theirGold;
    var gift = root.querySelector('#' + ID + '-gift');
    gift.style.display = !past && !data.sale && (!!gives !== !!receives) ? 'block' : 'none';
    gift.textContent = gives ? 'Gift: you will receive nothing in return.' : 'Gift: you will give nothing in return.';
    updateClock();

    var find = root.querySelector('#' + ID + '-find');
    if (find) {
      find.oninput = function () { filter = this.value; draw(); };
    }
    var chips = pack.querySelectorAll('button[data-cat]');
    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].onclick = function () { cat = this.getAttribute('data-cat') || ''; draw(); };
    }
    wire(pack); wire(mine);
    var parts = mine.querySelectorAll('button[data-partial]');
    for (var m = 0; m < parts.length; m++) parts[m].onclick = function () {
      var item = this.getAttribute('data-partial'); removeSelected = removeSelected === item ? '' : item; draw();
    };
    var pick = pack.querySelectorAll('button[data-select]');
    for (var p = 0; p < pick.length; p++) {
      pick[p].onclick = function () { if (!this.disabled && !this.hasAttribute('disabled')) { selected = this.getAttribute('data-select'); draw(); } };
      pick[p].ondblclick = function () { if (!this.disabled) net('/trade add ' + this.getAttribute('data-select') + ' 1'); };
    }
    var showDetails = theirs.querySelectorAll('button[data-detail]');
    for (var d = 0; d < showDetails.length; d++) showDetails[d].onclick = function () { detailKey = this.getAttribute('data-detail'); draw(); };
    root.querySelector('#' + ID + '-gold').oninput = function () { goldDraft = this.value; };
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
    var b = where.querySelectorAll('button[data-add],button[data-rem],button[data-do],button[data-qty],button[data-take]');
    for (var i = 0; i < b.length; i++) {
      b[i].onclick = function () {
        if (this.disabled || this.hasAttribute('disabled')) return;
        var addWhat = this.getAttribute('data-add');
        var remWhat = this.getAttribute('data-rem');
        var qtyWhat = this.getAttribute('data-qty');
        var takeWhat = this.getAttribute('data-take');
        if (qtyWhat) { net('/trade add ' + qtyWhat + ' ' + readQty(where, qtyWhat)); return; }
        if (takeWhat) { net('/trade remove ' + takeWhat + ' ' + readQty(where, takeWhat)); return; }
        if (addWhat) { net('/trade add ' + addWhat + ' ' + (this.getAttribute('data-n') || '1')); return; }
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
    tell('opened');
  }

  function close() {
    resetDrafts(); sessionId = '';
    if (!shown) { return; }
    shown = false;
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
  }

  window.thornswoodTrade = {
    open: open,
    close: close,
    toggle: function () { if (shown) { net('/trade cancel'); } },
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
      idleFor = Number(data.idleFor) || 0;
      idleUntil = Date.now() + Math.min(idleFor, Math.max(0, Number(data.idleRemaining) || 0));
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
