'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Economy, Merchant's Guild: the guild's traders, what each has and
  charges, and what guild work pays for each good. The server's half is
  game/gamemode/staff-guild.ts, whose view this draws. Nothing is changed until
  Save; what is typed is S.typed['staff-guild'] until then:

    counts  { a ware's row: how many }        prices  { good: [buys at, sells at] }, as typed
    add     { good: how many }                pay     { good's record: gold }, as typed
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;
  var TAB = 'staff-guild', NO_PRICE = '';
  var data = null, part = 'traders', hold = '', trade = '', words = '', payWords = '', amount = '';

  function draft() {
    var d = S.typed[TAB] || (S.typed[TAB] = {});
    return d;
  }
  function put(kind, key, value, was) {
    var d = draft();
    if (value === was) { if (d[kind]) { delete d[kind][key]; if (!Object.keys(d[kind]).length) delete d[kind]; } }
    else (d[kind] = d[kind] || {})[key] = value;
  }
  function typed(kind, key, was) { var d = S.typed[TAB]; return d && d[kind] && K.own(d[kind], key) ? d[kind][key] : was; }
  function changed() { return !!S.typed[TAB] && Object.keys(S.typed[TAB]).length > 0; }
  function send(verb, what) { net('/staffguild ' + verb + (what === undefined ? '' : ' ' + JSON.stringify(what))); }
  function said(text, kind) { S.status = text || ''; S.statusKind = kind || ''; K.drawFoot(); }

  /* A small box for a whole number. set(text) on each letter; the Save button wakes with the first change. */
  function numberBox(label, value, set, wide) {
    var b = el('input');
    b.type = 'text'; b.inputMode = 'numeric'; b.value = value === null || value === undefined ? NO_PRICE : String(value);
    b.style.width = (wide || 64) + 'px';
    b.setAttribute('aria-label', label);
    b.oninput = function () { set(b.value.trim()); if (saveButton) saveButton.disabled = !changed(); };
    return b;
  }
  var saveButton = null;
  function whole(text) { return /^\d{1,10}$/.test(text) && Number(text) <= 2147483647 ? Number(text) : null; }

  function top() {
    var chips = K.chips([['traders', 'Traders, ' + data.traders.length], ['quests', 'Quests, ' + data.quests], ['pay', 'Guild work pay']], part, function (key) {
      if (key === 'quests') { K.choose('staff-quests'); return; }
      if (key !== part) K.whenLeave(function () { part = key; K.draw(true); });
    });
    if (part === 'pay') return K.line(chips, null, K.search('Find a good', payWords, function (t) { payWords = t; K.draw(true); }), saveButton);
    function every(key, label) {
      var seen = [];
      data.traders.forEach(function (t) { if (seen.indexOf(t[key]) < 0) seen.push(t[key]); });
      return [['', label]].concat(seen.sort().map(function (x) { return [x, x]; }));
    }
    return K.line(chips, null,
      K.pickList('Hold', every('hold', 'Every hold'), hold, function (v) { hold = v; K.draw(true); }),
      K.pickList('Trade', every('trade', 'Every trade'), trade, function (v) { trade = v; K.draw(true); }),
      K.search('Find a trader', words, function (t) { words = t; K.draw(true); }));
  }

  function traders() {
    var q = words.trim().toLowerCase();
    var rows = data.traders.filter(function (t) {
      return (!hold || t.hold === hold) && (!trade || t.trade === trade) && (!q || [t.name, t.trade, t.town, t.hold].join(' ').toLowerCase().indexOf(q) >= 0);
    });
    if (!rows.length) return K.none('No trader by that name');
    return K.table(['Trader', 'Town', 'Hold', {end: true, words: 'Purse'}, {end: true, words: 'Wares'}], rows.map(function (t) {
      return {on: !!data.trader && data.trader.ref === t.ref, pick: function () {
        if (data.trader && data.trader.ref === t.ref) return;
        K.whenLeave(function () { amount = ''; send('pick', t.ref); });
      }, cells: [t.name, el('span', 'dim', t.town), el('span', 'dim', t.hold), t.purse === null ? el('span', 'faint', 'Not opened') : t.purse ? K.number(t.purse) : el('span', 'bad', 'Empty'),
        t.wares === null ? '' : K.number(t.wares)]};
    }));
  }

  function save(t) {
    var d = draft(), prices = [], counts = [], add = [];
    for (var i in d.counts || {}) {
      var n = whole(d.counts[i]);
      if (n === null) return said('How many is a whole number.', 'no');
      if (i.charAt(0) === '+') { if (n) add.push([i.slice(1), n]); } else counts.push([Number(i), n]);
    }
    for (var good in d.add || {}) {
      var many = whole(d.add[good]);
      if (many === null) return said('How many is a whole number.', 'no');
      if (many) add.push([good, many]);
    }
    for (var name in d.prices || {}) {
      var p = d.prices[name].map(function (x) { return x === NO_PRICE ? null : whole(x); });
      if (d.prices[name].some(function (x, at) { return x !== NO_PRICE && p[at] === null; }) || (p[0] === null) !== (p[1] === null)) return said(name + ' needs both prices, each a whole number of gold.', 'no');
      prices.push([name, p[0], p[1]]);
    }
    send('save', [t.ref, t.revision, counts, add, prices]);
  }

  function card(t) {
    var d = S.typed[TAB] || {}, purse = [el('b', 'big-gold', t.purse ? K.number(t.purse) : ''), t.purse ? ' gold ' : el('span', 'bad', 'Empty ')];
    if (data.edit) {
      var gold = function (sign) {
        var n = whole(amount);
        if (!n) return said('Enter a whole number of gold.', 'no');
        send('gold', [t.ref, t.revision, sign * n]);
        amount = '';
      };
      var much = el('input'); much.type = 'text'; much.inputMode = 'numeric'; much.style.width = '74px'; much.value = amount; much.placeholder = 'Gold';
      much.setAttribute('aria-label', 'How much gold');
      much.oninput = function () { amount = much.value.trim(); };
      purse.push(much, ' ', K.press('Add gold', function () { gold(1); }), ' ', K.press('Take gold', function () { gold(-1); }, 'bad'));
    }
    var rows = t.wares.map(function (w) { return ware(t, w); });
    Object.keys(d.add || {}).forEach(function (name) { rows.push(ware(t, {i: -2, name: name, has: 0, buy: null, sell: null, from: ''})); });

    saveButton = K.press('Save', function () { save(t); }, 'primary');
    saveButton.disabled = !changed() || t.pending;
    var foot = K.line(K.finder('Add an item', {clear: true, ask: function (q) { send('find', q); }, pick: function (row) {
      var there = t.wares.some(function (w) { return w.name === row.name; }) || d.add && K.own(d.add, row.name);
      if (there) return said(row.name + ' is on the list.', '');
      put('add', row.name, data.edit ? '1' : '0'); K.draw(true);
    }}), null, t.pending ? el('span', 'dim', 'Finishing a trade') : '', saveButton);

    return K.box('card', [
      K.line(el('span', 'guild-name', t.name), el('span', 'dim', t.town === t.hold ? t.town : t.town + ' \u00b7 ' + t.hold), null, data.canGo ? K.press('Go to', function () { send('goto', t.ref); K.close(''); }) : ''),
      K.pairs([['Purse', purse], ['Prices from', t.from]]),
      K.heading('Wares'),
      rows.length ? K.table(['Item', 'Has', 'Buys at', 'Sells at', {end: true}], rows) : K.none('Nothing on the shelf'),
      foot,
      K.heading('Quests'),
      t.quests.length ? K.table(['Quest', 'Kind', 'Pays'], t.quests.map(function (q) {
        return {pick: S.character && S.character.staffQuests ? function () { K.whenLeave(function () { K.editQuest(q.id); }); } : null,
          cells: [[q.name, q.state === 'off' ? K.dot('bad', 'Off') : q.state === 'waits' ? K.dot('gold', 'Waits for Council') : ''], K.dot(q.kind === 'kill' ? 'violet' : 'blue', q.kind),
            q.gold === null ? el('span', 'bad', 'No pay set') : K.number(q.gold) + (q.items ? ' and items' : '')]};
      })) : K.none('None')
    ]);
  }
  function ware(t, w) {
    var key = w.i >= 0 ? String(w.i) : '+' + w.name, added = w.i === -2, was = [w.buy, w.sell].map(function (n) { return n === null ? NO_PRICE : String(n); });
    var has = added ? S.typed[TAB].add[w.name] : typed('counts', key, String(w.has)), price = typed('prices', w.name, was);
    function setHas(v) { if (added) S.typed[TAB].add[w.name] = v; else put('counts', key, v, String(w.has)); }
    function box(at, label) {
      return numberBox(w.name + ' ' + label, price[at], function (v) {
        var next = typed('prices', w.name, was).slice(); next[at] = v;
        put('prices', w.name, next.join('/') === was.join('/') ? was : next, was);
      });
    }
    var off = data.edit && (added || Number(has) > 0 || w.from === 'staff' && price.join('') !== '');
    return {cells: [[w.name, w.from === 'staff' && price.join('/') === was.join('/') ? K.dot('gold', 'Staff price') : ''],
      data.edit ? numberBox(w.name + ' how many', has, setHas, 54) : K.number(w.has),
      box(0, 'buys at'), box(1, 'sells at'),
      off ? K.press('Remove', function () {
        if (added) { delete S.typed[TAB].add[w.name]; if (!Object.keys(S.typed[TAB].add).length) delete S.typed[TAB].add; put('prices', w.name, was, was); }
        else { setHas('0'); if (w.from === 'staff') put('prices', w.name, [NO_PRICE, NO_PRICE], was); }
        K.draw(true);
      }, 'bad') : '']};
  }

  function pay() {
    var q = payWords.trim().toLowerCase();
    var rows = data.pay.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) >= 0; });
    saveButton = K.press('Save', function () {
      var d = draft().pay || {}, list = [];
      for (var item in d) {
        var n = whole(d[item]);
        if (n === null) return said('Guild work pays a whole number of gold.', 'no');
        list.push([item, n]);
      }
      if (list.length) send('pay', list);
    }, 'primary');
    saveButton.disabled = !changed();
    return [top(), rows.length ? K.table(['Good', 'Pays for each', {end: true}], rows.map(function (p) {
      var now = typed('pay', p.item, String(p.gold));
      return [p.name, numberBox(p.name + ' pays', now, function (v) { put('pay', p.item, v, String(p.gold)); }, 74),
        now !== String(p.start) ? K.press('Back to ' + K.number(p.start), function () { put('pay', p.item, String(p.start), String(p.gold)); K.draw(true); }) : ''];
    })) : K.none('Nothing by that name')];
  }

  function view() {
    saveButton = null;
    if (!data) { K.show(K.none('Asking the server')); return; }
    if (part === 'pay') { K.show(pay()); return; }
    K.show(top(), K.beside({wide: 1.1, parts: [traders()]}, {wide: 1.4, parts: [data.trader ? card(data.trader) : K.none('Pick a trader')]}));
  }

  K.css([
    '.guild-name{color:var(--bright);font:max(12px,calc(var(--size) + 4px)) var(--head)}',
    '.big-gold{color:var(--bright);font-weight:400}',
    '.card td input{width:64px}'
  ].map(function (rule) { return '#' + K.ID + ' ' + rule; }).join('\n'));

  function ours(t) { return !!t && t.key === TAB; }
  K.page({
    name: 'guild', views: {'from:staff-guild': view},
    drawnFrom: function (t) { return ours(t) ? {data: data} : null; },
    opened: function (t) { if (!ours(t)) return false; send('view'); return true; },
    chosen: function (t) { if (!ours(t)) return false; send('view'); return true; },
    left: function (t) { if (ours(t)) send('close'); },
    closed: function (wasShown, t) { if (wasShown && ours(t)) send('close'); },
    character: function (now) { if (!now || !now.staffWorldRules) { data = null; S.typed[TAB] = {}; } },
    api: {
      setStaffGuild: function (v) {
        var c = S.character;
        if (!v || !c || c.creating || !c.identity || Number(v.profile) !== Number(c.identity.profile)) return;
        if (!v.allowed) { c.staffWorldRules = false; data = null; S.typed[TAB] = {}; K.refresh(true); return; }
        if (v.part) { if (S.shown && ours(K.tabOf(S.tab))) K.found(v.found); return; }
        if (v.saved) S.typed[TAB] = {};
        data = v;
        if (!S.shown || !ours(K.tabOf(S.tab))) return;
        if (v.said) { S.status = v.said; S.statusKind = v.ok ? 'ok' : 'no'; }
        K.draw();
      }
    }
  });
})();
