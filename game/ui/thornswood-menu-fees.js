'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Economy, Fares and fees: what a ride and a notice cost, who gets it,
  and how far a Jarl may set a tax. The server keeps one row at a time and says
  what each held before, so Save sends the changed rows one after another, each
  once the last is kept.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, KEY = 'fee-rules', hold = '', queue = [], sentAt = null;
  var RIDES = {within: 'Carriage, same hold', between: 'Carriage, another hold', ferry: 'Ferry', crossing: 'Solstheim crossing'};
  var NOTICES = {notice: 'A notice', job: 'A job', letter: 'A letter'};
  var TAXES = [['stalls', 'Stall sales', '%', 100], ['guild', 'Sales to guild traders', '%', 100], ['building', 'A building or a farm plot a week', 'gold', 1000000]];

  function drafts() { return S.typed[KEY] || (S.typed[KEY] = {}); }
  function forget() { delete S.typed[KEY]; queue = []; sentAt = null; }
  function whole(raw, min, max) { var n = String(raw).trim() === '' ? NaN : Number(raw); return Number.isInteger(n) && n >= min && n <= max ? n : null; }
  function next() {
    if (!queue.length) return;
    if (K.net('/menustaff fees ' + encodeURIComponent(JSON.stringify(queue[0][1])))) { sentAt = S.view.at; return; }
    queue = [];
    K.settingsTold('Could not send the changes. Try again.', 'no');
  }
  /* The server's answer to the row on its way: kept, so the next goes, or refused, so the rest wait for the reader. */
  function answered() {
    if (sentAt === null || !(S.view.at > sentAt) || !S.view.said) return;
    sentAt = null;
    if (S.view.ok === false || S.view.said !== 'Saved.') { queue = []; return; }
    delete drafts()[queue.shift()[0]];
    next();
  }

  /* One changed row: what is typed in its boxes, over what the server has. */
  function row(id, now, build) {
    var d = drafts()[id];
    if (d && JSON.stringify(d.now) !== JSON.stringify(now) && sentAt === null) { delete drafts()[id]; d = null; }
    return {
      value: function (i) { return d ? d.typed[i] : String(now[i]); },
      type: function (i, value) {
        d = drafts()[id] || {now: now, typed: now.map(String), build: build};
        d.typed[i] = value;
        if (d.typed.every(function (v, n) { return v === String(now[n]); })) { delete drafts()[id]; d = null; } else drafts()[id] = d;
      }
    };
  }

  function view() {
    var data = S.view && S.view.feeRules;
    if (!data) return;
    answered();
    var count = el('span'), later = [];
    function changed() {
      count.textContent = '';
      count.appendChild(K.unsaved(Object.keys(drafts()).length));
      later.forEach(function (run) { run(); });
    }
    function box(r, i, words, max, unit, wide) {
      var b = el('input');
      b.type = 'number'; b.step = '1'; b.min = '0'; b.max = String(max); b.style.width = (wide || 54) + 'px';
      b.value = r.value(i); b.disabled = sentAt !== null;
      b.setAttribute('aria-label', words);
      b.oninput = function () { r.type(i, b.value); changed(); };
      return unit ? K.box('counted', [b, el('span', 'dim', ' ' + unit)], 'span') : b;
    }
    /* The bar at the end of a row, kept right while the numbers are typed. */
    function shares(read) {
      var host = el('span');
      function run() { host.textContent = ''; host.appendChild(K.split(read())); }
      later.push(run);
      return host;
    }
    function bad(words) { return {no: words}; }

    var rides = (data.fares || []).map(function (f) {
      var name = RIDES[f.key] || f.key, now = [f.amount].concat(f.shares);
      var r = row(JSON.stringify(['fare', f.key]), now, function (t) {
        var gold = whole(t[0], 1, 1000000), parts = t.slice(1).map(function (v) { return whole(v, 0, 100); });
        if (gold === null) return bad(name + ' costs 1 gold or more, a whole number.');
        if (parts.indexOf(null) >= 0 || parts.reduce(function (a, b) { return a + b; }, 0) !== 100) return bad(name + ': the three shares are whole numbers that make 100%.');
        return ['fare', f.key, now, gold, parts];
      });
      return [name, box(r, 0, name + ', gold', 1000000), box(r, 1, name + ', deleted', 100, '%'), box(r, 2, name + ', court it leaves', 100, '%'), box(r, 3, name + ', court it reaches', 100, '%'),
        shares(function () { return [[r.value(1), 'faint'], [r.value(2), 'acc'], [r.value(3), 'blue']]; })];
    });

    var boards = data.boards || [], here = boards.filter(function (h) { return h.hold === hold; })[0] || boards[0];
    var notices = here ? here.rows.map(function (n) {
      var name = NOTICES[n.kind] || K.cap(n.kind), now = [n.amount, n.deleted];
      var r = row(JSON.stringify(['board', here.hold, n.kind]), now, function (t) {
        var gold = whole(t[0], 0, 1000000), gone = whole(t[1], 0, 100);
        return gold === null || gone === null ? bad(name + ' in ' + here.name + ': whole numbers, the share from 0 to 100.') : ['board', here.hold, n.kind, n.amount, n.deleted, gold, gone];
      });
      var court = el('span');
      later.push(function () { court.textContent = String(100 - Number(r.value(1))) + ' %'; });
      return [name, box(r, 0, name + ', gold', 1000000), box(r, 1, name + ', deleted', 100, '%'), court,
        shares(function () { return [[r.value(1), 'faint'], [100 - Number(r.value(1)), 'acc']]; })];
    }) : [];

    var limits = null;
    if (data.taxes) {
      var now = TAXES.reduce(function (all, t) { return all.concat(data.taxes[t[0]]); }, []);
      var tax = row('["taxes"]', now, function (t) {
        var want = {}, ok = TAXES.every(function (x, i) {
          want[x[0]] = [whole(t[i * 2], 0, x[3]), whole(t[i * 2 + 1], 0, x[3])];
          return want[x[0]].indexOf(null) < 0 && want[x[0]][0] <= want[x[0]][1];
        });
        return ok ? ['taxes', data.taxes, want] : bad('What a Jarl may tax: whole numbers, the least no more than the most.');
      });
      limits = [K.heading('What a Jarl may tax'), K.table(['Tax', 'Least', 'Most', ''], TAXES.map(function (t, i) {
        return [t[1], box(tax, i * 2, t[1] + ', least', t[3], '', 64), box(tax, i * 2 + 1, t[1] + ', most', t[3], '', 64), el('span', 'dim', t[2])];
      }))];
    }

    var save = K.button('Save', function () {
      var all = Object.keys(drafts()).map(function (id) { var d = drafts()[id]; return [id, d.build(d.typed)]; });
      var wrong = all.filter(function (c) { return c[1].no; })[0];
      if (wrong) { K.settingsTold(wrong[1].no + ' Nothing was sent.', 'no'); return; }
      if (!all.length) { K.settingsTold('Nothing is changed.'); return; }
      queue = all;
      next();
      K.draw(true);
    });
    save.disabled = sentAt !== null;
    changed();
    function key(colour, words) { var c = K.stat([el('i', 'share-dot'), words]); c.firstChild.style.background = 'var(--' + colour + ')'; return c; }
    K.show(
      S.view.said ? el('div', 'said' + (S.view.ok === false ? ' no' : ''), S.view.said) : null,
      K.line(null, count, K.button('Undo', function () { forget(); K.draw(true); }), save),
      K.beside({wide: 1.3, parts: [
        K.heading('Rides'),
        K.table(['Ride', 'Fare', 'Deleted', 'Court it leaves', 'Court it reaches', ''], rides),
        here ? [K.heading('Notice board'),
          K.line(el('span', 'dim', 'In'), K.pickList('Hold', boards.map(function (h) { return [h.hold, h.name]; }), here.hold, function (h) { hold = h; K.draw(true); })),
          K.table(['Fee', 'Gold', 'Deleted', 'Court of that board', ''], notices)] : null
      ]}, [limits, K.line(key('faint', 'deleted'), key('acc', 'leaves'), key('blue', 'reaches'))]));
  }

  K.css('#' + K.ID + ' .share-dot{width:6px;height:6px;border-radius:50%}');
  K.page({
    name: 'fees', views: {'via:fees': view},
    data: function () { if (!S.view || !S.view.feeRules) forget(); },
    discard: function (key) { if (key === KEY) forget(); }
  });
})();
