'use strict';
/*
  A market stall (#3160). The lock key at a stall sends /stall open; the
  server answers on thornswoodStallView, and setData with open draws this
  panel. open false, or walking away from the stall, closes it.

  THE CONTRACT with thornswood-front.js, the same shape the drop box uses:

    window.thornswoodStall = { open, close, isOpen, setData }
    page -> plugin  'stall:ready' | 'stall:opened' | 'stall:closed'
    page -> server  '/stall lay <base> <mark> <count> gold <n>',
                    '/stall lay <base> <mark> <count> goods <base> <n>',
                    '/stall price <line,line,...> gold <n>' or '... goods <base> <n>',
                    '/stall give <name>', '/stall rent <n>', '/stall payrent',
                    '/stall back <line> <count>', '/stall buy <line> <count> <price key>',
                    '/stall find <words>', '/stall letgo', '/stall end',
                    '/stall close', through window.thornswoodNet.say; nobody
                    is told to type them (Patrick, 4 Oct: no chat commands
                    for what people do).

  WHAT IT SHOWS IS WHAT THE SERVER SENT. A free stall is given by the hold's
  Steward. Its keeper lays out what they carry at a price, in gold or in
  goods, changes one price or several at once, takes goods back, sees who
  looked and what sold, pays the rent once it is due and lets the stall go.
  Anybody else sees the wares and buys, whether the keeper is there or not. An
  officer of the hold also sees who keeps it, and until when, and gets End
  this claim; its Steward sets the rent and gives a free one. The server
  decides who sees what; this page draws it.
*/
(function () {
  if (window.thornswoodStall) { return; }

  var ID = 'ts-stall';
  var data = null;
  var shown = false;
  var root = null;
  var tab = 'on', armed = '', stop = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'stall:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) { }
    return false;
  }

  var K = window.thornswoodKit, esc = K.esc;

  function num(s) { return String(s || '').replace(/[^0-9]/g, ''); }
  function hex(s) { return String(s || '').replace(/[^0-9a-fA-F]/g, ''); }

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 900) + '\n' + [
    '#' + ID + ' .cnt{width:62px}', '#' + ID + ' .amt{width:70px}',
    '#' + ID + ' select.in{max-width:210px}',
    '#' + ID + ' .st{display:inline-flex;align-items:center;gap:6px}',
    '#' + ID + ' .st i{width:9px;height:9px;border-radius:50%;background:var(--ok)}',
    '#' + ID + ' .st.away i{background:var(--bad)}', '#' + ID + ' .st.free i{background:var(--faint)}',
    '#' + ID + ' .tabs em{font-style:normal;color:var(--dim);margin-left:4px}',
    '#' + ID + ' .lay{display:grid;grid-template-columns:110px 1fr;gap:8px 12px;align-items:center;max-width:620px}',
    '#' + ID + ' td .row{gap:4px;flex-wrap:nowrap}',
    '#' + ID + ' .pick{width:15px;height:15px;accent-color:var(--acc)}'
  ].join('\n');

  function build() {
    if (!root) { root = K.mount(ID, 'Market stall', CSS, close); }
  }

  function field(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  /* The price picker: gold, or one of the goods the find box turned up, with a number. price is the one it has now. */
  function pricePicker(prefix, found, price) {
    var goods = price && price.goods;
    var kinds = goods ? [{ base: goods.base, name: goods.name }] : [];
    found.forEach(function (f) { if (!goods || f.base !== goods.base) { kinds.push(f); } });
    return '<input class="in amt num" id="' + prefix + '-amt" type="number" min="1" aria-label="Price per item" placeholder="price" value="' +
        esc(price ? (goods ? goods.count : price.gold) : '') + '">' +
      '<select class="in" id="' + prefix + '-kind" aria-label="Paid in"><option value="gold">gold</option>' + kinds.map(function (k) {
        return '<option value="' + esc(k.base) + '"' + (goods && k.base === goods.base ? ' selected' : '') + '>' + esc(k.name) + '</option>';
      }).join('') + '</select>';
  }
  function priceWords(prefix) {
    var amt = num(field(prefix + '-amt'));
    var kind = field(prefix + '-kind');
    if (!amt) { return ''; }
    if (!kind || kind === 'gold') { return 'gold ' + amt; }
    return 'goods ' + hex(kind) + ' ' + amt;
  }

  function day(at) { return new Date(Number(at) || 0).toLocaleDateString([], { day: 'numeric', month: 'short' }); }
  function when(at) { return new Date(Number(at) || 0).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function button(verb, words, kind, more) {
    return '<button type="button" class="btn' + (kind ? ' ' + kind : '') + '" data-focus-key="' + verb + '" data-do="' + verb + '"' + (more || '') + '>' + window.thornswoodTheme.title(words) + '</button>';
  }
  function twice(verb, words, sure) { return button(verb, armed === verb ? 'Press again to ' + sure : words, 'bad'); }
  function kv(pairs) { return '<div class="kv">' + pairs.map(function (p) { return '<b>' + window.thornswoodTheme.title(p[0]) + '</b><span>' + p[1] + '</span>'; }).join('') + '</div>'; }
  function due(d) { return Number(d.due) > Date.now() ? K.until(Number(d.due) - Date.now(), 'dhms') : '<span class="bad">Due now</span>'; }
  function tabs(list) {
    return '<div class="tabs">' + list.map(function (t) {
      return '<button type="button" data-do="tab" data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>';
    }).join('') + '</div>';
  }

  /* The wares as anybody but the keeper sees them. */
  function wares(d) {
    var lines = d.lines || [];
    if (!lines.length) { return '<div class="dim">Nothing laid out.</div>'; }
    var out = '<table><thead><tr><th>Item</th><th class="r">Price each</th><th class="r">On stall</th><th>Count</th><th></th></tr></thead><tbody>';
    lines.forEach(function (w) {
      var goods = w.price && w.price.goods;
      out += '<tr data-row-key="line:' + esc(w.n) + '" data-find="' + esc(String(w.what).toLowerCase()) + '"' + (matches(w.what) ? '' : ' hidden') + '><td>' + esc(w.what) + '</td>' +
        '<td class="r">' + esc(w.words) + (goods && Number(w.carried) < goods.count ? '<div class="bad">You carry ' + esc(w.carried || 0) + '</div>' : '') + '</td>' +
        '<td class="r">' + esc(w.count) + '</td>' +
        '<td><input class="in num cnt" id="' + ID + '-buy-' + esc(w.n) + '" type="number" min="1" max="' + esc(w.count) + '" value="1" aria-label="Count to buy"></td>' +
        '<td class="r">' + button('buy', 'Buy', 'small main', ' data-n="' + esc(w.n) + '"') + '</td></tr>';
    });
    return out + '</tbody></table>';
  }
  function matches(name) { return String(name).toLowerCase().indexOf(field(ID + '-search').toLowerCase()) >= 0; }

  function keeperPage(d) {
    var lines = d.lines || [], found = d.found || [], pack = d.pack || [], activity = (d.activity || []).slice().reverse();
    if (tab === 'on') {
      if (!lines.length) { return '<div class="dim">Nothing laid out.</div>'; }
      return '<div class="row"><span class="lbl">Checked</span>' + pricePicker(ID + '-many', found) + button('prices', 'Set price for checked', 'small') + '</div>' +
        '<table><thead><tr><th></th><th>Item</th><th class="r">On stall</th><th>Price each</th><th>Take back</th></tr></thead><tbody>' + lines.map(function (l) {
          var n = esc(l.n);
          return '<tr data-row-key="line:' + n + '"><td><input type="checkbox" class="pick" data-pick="' + n + '" aria-label="Pick ' + esc(l.what) + '"></td><td>' + esc(l.what) + '</td>' +
            '<td class="r">' + esc(l.count) + '</td><td><div class="row">' + pricePicker(ID + '-p' + l.n, found, l.price) + button('price', 'Set price', 'small', ' data-n="' + n + '"') + '</div></td>' +
            '<td><div class="row"><input class="in num cnt" id="' + ID + '-back-' + n + '" type="number" min="1" max="' + esc(l.count) + '" value="' + esc(l.count) + '" aria-label="Count to take back">' +
            button('back', 'Take back', 'small', ' data-n="' + n + '"') + '</div></td></tr>';
        }).join('') + '</tbody></table>';
    }
    if (tab === 'lay') {
      if (!pack.length) { return '<div class="dim">Nothing in your pack to lay out.</div>'; }
      return '<div class="lay"><span class="dim">Item</span><span><select class="in" id="' + ID + '-slot" aria-label="Item to lay out">' + pack.map(function (x) {
          return '<option value="' + esc(x.base + ' ' + x.mark) + '">' + esc(x.what) + (x.count > 1 ? ' (' + esc(x.count) + ')' : '') + '</option>';
        }).join('') + '</select></span>' +
        '<span class="dim">Count</span><span><input class="in num cnt" id="' + ID + '-count" type="number" min="1" value="1" aria-label="Count to lay out"></span>' +
        '<span class="dim">Price each</span><div class="row">' + pricePicker(ID + '-lay', found) + '</div>' +
        '<span class="dim">Ask for goods</span><div class="row"><input class="in" id="' + ID + '-find" aria-label="Goods wanted in return" placeholder="Name of the goods">' + button('find', 'Find', 'small') +
          found.map(function (f) { return '<span class="tag">' + esc(f.name) + '</span>'; }).join(' ') + '</div>' +
        '<span></span><span>' + button('lay', 'Lay it out', 'main') + '</span></div>';
    }
    if (tab === 'visitors') {
      var list = function (sale, none) {
        var rows = activity.filter(function (a) { return !!a.sale === sale; });
        return '<table><tbody>' + (rows.length ? rows.map(function (a) {
          return '<tr><td>' + esc(a.name) + '</td>' + (sale ? '<td>' + esc(a.text) + '</td>' : '') + '<td class="r dim nw">' + esc(when(a.at)) + '</td></tr>';
        }).join('') : '<tr><td class="dim">' + none + '</td></tr>') + '</tbody></table>';
      };
      return '<div class="cols"><div><h3>Looked</h3>' + list(false, 'Nobody yet.') + '</div><div><h3>Sold</h3>' + list(true, 'Nothing sold yet.') + '</div></div>';
    }
    return kv([['Place', esc(d.place)], ['Lines', lines.length + ' / ' + esc(d.max || 24)], ['Given by', esc(d.givenBy || 'The Steward')], ['Last opened', day(d.last)], ['Kept until', day(d.until)],
      ['Rent', d.rent ? esc(d.rent) + ' gold a week' : 'None'],
      ['Tax', d.tax ? esc(d.tax) + '% of each sale in gold' : 'None']].concat(d.rent ? [['Rent due in', due(d)]] : [])) +
      '<div class="row">' + (d.rent && Number(d.due) <= Date.now() ? button('payrent', 'Pay ' + esc(d.rent) + ' gold', 'main') : '') + twice('letgo', 'Let the stall go', 'let it go') + '</div>';
  }

  function officerPage(d) {
    var out = '';
    if (d.officer) {
      out += '<h3>' + (d.steward ? 'For the hold' : 'Staff') + '</h3>' + kv([['Keeper', esc(d.keeper || 'Unknown')], ['Lines', (d.lines || []).length + ' / ' + esc(d.max || 24)], ['Kept until', day(d.until)]]
        .concat(d.steward && d.rent ? [['Rent due in', due(d)]] : []));
    }
    if (d.steward) {
      if (d.free) { out += '<h3>Give This Stall</h3><div class="row"><input id="' + ID + '-who" class="in wide" aria-label="Character name" placeholder="Name">' + button('give', 'Give', 'main') + '</div>'; }
      out += '<div class="row"><span class="lbl">Rent</span><input id="' + ID + '-rent" class="in num" type="number" min="0" value="' + esc(d.rent || 0) + '" aria-label="Weekly gold rent"><span>gold a week</span>' + button('setrent', 'Set rent', 'small') + '</div>';
    }
    return out + (d.officer ? '<div class="row">' + twice('end', 'End this claim', 'end it') + '</div>' : '');
  }

  function draw() {
    if (!root) { return; }
    var body = root.querySelector('#' + ID + '-body');
    var d = data || {}, lines = d.lines || [];
    var out = '';
    root.querySelector('#' + ID + '-sub').textContent = String(d.place || '');
    root.querySelector('#' + ID + '-extra').innerHTML = '<span class="st' + (d.free ? ' free' : d.keeperHere || d.mine ? '' : ' away') + '"><i></i><span>' +
      (d.free ? 'Free' : d.mine ? 'Your stall' : d.keeperHere ? 'Keeper here' : 'Keeper away') + '</span></span>';
    if (d.said) { out += '<div class="said" role="status">' + esc(d.said) + '</div>'; }
    if (d.mine) {
      if (d.until - Date.now() < 2 * 86400000) { out += '<div class="err">Lapses ' + esc(day(d.until)) + '</div>'; }
      out += tabs([['on', 'On Your Stall<em>' + lines.length + ' / ' + esc(d.max || 24) + '</em>'], ['lay', 'Lay Out'], ['visitors', 'Visitors and Sales'], ['stall', 'The Stall']]);
      out += '<div class="stack" data-row-key="tab:' + esc(tab) + '">' + keeperPage(d) + '</div>';
    } else {
      if (d.free) { out += '<div class="row"><span class="dim">Free</span> <span class="tag">Given by the Steward</span></div>'; }
      else { out += (lines.length > 5 ? '<input class="in" id="' + ID + '-search" aria-label="Find on the stall" placeholder="Find">' : '') + wares(d); }
      out += officerPage(d);
    }
    // In place, so what is being typed and its focus outlast the update (#4475).
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(body, out, (d.id || d.place || '') + (d.free ? ' free' : d.mine ? ' mine' : ' wares')); } else { body.innerHTML = out; }
    var carry = {};
    lines.forEach(function (l) { if (l.price && l.price.goods && !d.mine) { carry[l.price.goods.name] = Number(l.carried) || 0; } });
    root.querySelector('#' + ID + '-count').textContent = d.packGold == null ? '' : 'You carry ' + d.packGold + ' gold' +
      Object.keys(carry).map(function (name) { return ', ' + carry[name] + ' ' + name; }).join('');
    var buttons = body.querySelectorAll('button[data-do]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].onclick = onDo; }
    var search = document.getElementById(ID + '-search');
    if (search) { search.oninput = function () {
      var rows = body.querySelectorAll('[data-find]');
      for (var i = 0; i < rows.length; i++) { rows[i].hidden = !matches(rows[i].getAttribute('data-find')); }
    }; }
  }

  function onDo() {
    var verb = this.getAttribute('data-do');
    var n = num(this.getAttribute('data-n'));
    if (verb === 'tab') { tab = this.getAttribute('data-tab'); armed = ''; draw(); return; }
    if ((verb === 'letgo' || verb === 'end') && armed !== verb) { armed = verb; draw(); return; }
    armed = '';
    if (verb === 'give') { var who = field(ID+'-who'); if (who && !/[\r\n]/.test(who)) net('/stall give '+who); return; }
    if (verb === 'setrent') { var rent = field(ID+'-rent'); if (/^\d+$/.test(rent)) net('/stall rent '+rent); return; }
    if (verb === 'payrent' || verb === 'letgo' || verb === 'end') { net('/stall ' + verb); return; }
    if (verb === 'find') {
      var words = field(ID + '-find').replace(/\s+/g, ' ').trim();
      if (words) { net('/stall find ' + words); }
      return;
    }
    if (verb === 'lay') {
      var slot = field(ID + '-slot').split(' ');
      var count = num(field(ID + '-count')) || '1';
      var price = priceWords(ID + '-lay');
      if (slot.length === 2 && price) { net('/stall lay ' + hex(slot[0]) + ' ' + slot[1] + ' ' + count + ' ' + price); }
      return;
    }
    if (verb === 'prices') {
      var many = priceWords(ID + '-many'), picks = root.querySelectorAll('[data-pick]'), picked = [];
      for (var i = 0; i < picks.length; i++) { if (picks[i].checked) { picked.push(num(picks[i].getAttribute('data-pick'))); } }
      if (many && picked.length) { net('/stall price ' + picked.join(',') + ' ' + many); }
      return;
    }
    if (verb === 'price' && n) {
      var pr = priceWords(ID + '-p' + n);
      if (pr) { net('/stall price ' + n + ' ' + pr); }
      return;
    }
    if (verb === 'back' && n) {
      var some = num(field(ID + '-back-' + n)) || '1';
      net('/stall back ' + n + ' ' + num(some));
      return;
    }
    if (verb === 'buy' && n) {
      // With the price this page shows, so a price changed since is refused (#10652).
      var shownLine = ((data && data.lines) || []).filter(function (l) { return String(l.n) === String(n); })[0];
      if (shownLine && shownLine.key) { net('/stall buy ' + n + ' ' + (num(field(ID + '-buy-' + n)) || '1') + ' ' + shownLine.key); }
    }
  }

  function open() {
    build();
    if (shown) { draw(); return; }
    shown = true;
    root.className = 'on';
    draw();
    stop = K.live(root, draw);
    if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2')); }
    tell('opened');
  }

  function close(fromServer) {
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    tab = 'on'; armed = '';
    if (root) { root.className = ''; }
    if (!fromServer) { net('/stall close'); }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodStall = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      if (d && d.refresh && (!shown || !data || data.id !== d.id)) { return; }
      if (d && d.refresh && !d.said) { d.said = data.said; }
      data = d || null;
      if (!data || data.open === false) {
        close(true);
        return;
      }
      if (data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
