'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  WHAT THE PAGES UNDER STAFF, PEOPLE SHARE: how one asks the server for what it
  shows, and the fields on it. staff-people.ts is the other end.

    K.staffPage(page, draw, also)   the page by its server name. draw(data, me)
                              puts it on the screen with K.show, each time what
                              the server says of it changes, or what also()
                              answers does

    me.pick                   what is picked on it, as the server was told
    me.look({...})            pick something else, and ask again
    me.at                     what only the page keeps: a filter, a search
    me.set({...})             change one, and draw
    me.send(what, {...})      a change; the answer comes back over the foot
    me.why(title, what, {...})  the same, once a reason is typed
    me.field(key, words, wide)  a field that keeps what is typed
    me.choice(key, words, list, picked)  a list to pick from

    K.holdName(hold)          a hold's name; K.holdsOf(rows) the holds in a list, for me.choice
    K.theirs(name, pid)       the buttons to somebody's Online row and Record
    K.staffHas(page), K.staffOpen(page, pick, at)  whether this person has another
                              of these pages, and going there with something picked

  A page is asked for while it is up and let go when it is left, so the server
  reads nothing for a page nobody looks at.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var pages = {}, up = '', opened = null;
  // Each page's tab: its key, which the keys people set for tabs are kept under, its words, and its section.
  var TABS = {
    online: ['staff-online', 'Online', 'People'], down: ['staff-who', 'Who is down', 'People'], claims: ['staff-door', 'Claims', 'People'],
    rents: ['staff-rents', 'Doors and rent', 'People'], progression: ['staff-craft', 'Progression', 'People'], give: ['staff-give', 'Give back', 'People'],
    contracts: ['staff-contracts', 'Contracts', 'People'], trades: ['staff-trade-log', 'Trade log', 'People'], reports: ['staff-reports', 'Reports', 'People'], record: ['staff-record', 'Record', 'People'], boards: ['staff-boards', 'Notice boards', 'World'], loot: ['staff-loot', 'Themes and loot', 'World']
  };

  var HOLDS = {whiterun: 'Whiterun', solitude: 'Haafingar', riften: 'The Rift', markarth: 'The Reach', windhelm: 'Eastmarch', falkreath: 'Falkreath',
    morthal: 'Hjaalmarch', dawnstar: 'The Pale', winterhold: 'Winterhold', ravenrock: 'Solstheim'};

  function say(what) { return K.net('/staffpage ' + encodeURIComponent(JSON.stringify(what))); }
  function told(words, kind) { S.status = words || ''; S.statusKind = kind || ''; K.drawFoot(); }
  var tradeSearch = 0, lastTradePick = '';
  function ask(page) {
    var p = pages[page];
    // The server echoes the pick. Returning to the same filters or reopening the log
    // starts a new search, so a late answer to the first one cannot fill it (#10786).
    if (page === 'trades' && (up !== page || lastTradePick !== JSON.stringify(p.me.pick))) {
      p.me.pick = Object.assign({}, p.me.pick, {search: ++tradeSearch});
      lastTradePick = JSON.stringify(p.me.pick);
      if (p.got) p.got = {data: {flag: p.got.data.flag, rows: null}};
    }
    up = page;
    if (!say({do: 'open', page: page, pick: p.me.pick}) && page === 'trades') {
      p.got = {data: {flag: p.got ? p.got.data.flag : undefined, error: 'The server is not connected.'}};
      K.refresh(true);
    }
  }
  function letGo() {
    if (!up) return;
    say({do: 'close'});
    pages[up].got = null;
    up = '';
  }

  function staffPage(page, draw, also) {
    var me = {
      pick: {}, at: {}, typed: {},
      look: function (what) { Object.assign(me.pick, what); ask(page); K.draw(true); },
      set: function (what) { Object.assign(me.at, what); K.draw(true); },
      send: function (what, fields) {
        told('');
        if (!say(Object.assign({do: what}, fields))) told('The server is not connected.', 'no');
      },
      why: function (title, what, fields, detail) {
        K.reasonAction(title, function (why) { me.send(what, Object.assign({why: why}, fields)); }, detail);
      },
      no: function (words) { told(words, 'no'); },
      field: function (key, words, wide) {
        var b = K.el('input');
        b.placeholder = words; b.value = me.typed[key] || '';
        b.setAttribute('aria-label', words);
        if (wide) b.style.width = wide + 'px';
        b.oninput = function () { me.typed[key] = b.value; };
        return b;
      },
      choice: function (key, words, list, picked) {
        var b = K.el('select');
        b.setAttribute('aria-label', words);
        list.forEach(function (row) { var o = K.el('option', '', row[1]); o.value = row[0]; b.appendChild(o); });
        b.value = String(me.at[key] === undefined || me.at[key] === null ? list.length ? list[0][0] : '' : me.at[key]);
        if (b.selectedIndex < 0 && list.length) b.selectedIndex = 0;
        // The page is not drawn again under an open list.
        b.onmousedown = function () { opened = opened === b ? null : b; };
        b.onblur = function () { if (opened === b) { opened = null; K.draw(false); } };
        b.onchange = function () { opened = null; me.at[key] = b.value; if (picked) picked(b.value); else K.draw(true); };
        return b;
      }
    };
    pages[page] = {draw: draw, me: me, got: null, also: also};
  }

  function view(t) {
    var p = pages[t.page], d = p.got && p.got.data;
    if (!d) { K.show(K.none('Reading\u2026')); return; }
    if (d.error && t.page !== 'trades') S.elBody.appendChild(K.el('div', 'said no', d.error));
    p.draw(d, p.me);
  }
  function came(d) {
    var p = d && pages[d.page];
    if (!p || d.page !== up) return;
    // The native property may put object fields in a different order.
    var matches = d.page === 'trades' ? d.pick && ['search', 'q', 'kind', 'days', 'flagged'].every(function (key) {
      return d.pick[key] === p.me.pick[key];
    }) : JSON.stringify(d.pick) === JSON.stringify(p.me.pick);
    if (d.page === 'trades' && (!matches || (p.got && d.at <= p.got.at))) return;
    if (d.said) {
      if (d.said.marker) {
        K.close('');
        K.tell('quest-marker ' + JSON.stringify(Object.assign({compass: false, openMap: true}, d.said.marker)));
        return;
      }
      told(d.said.text, d.said.ok ? 'ok' : 'no');
      if (d.said.ok) p.me.typed = {};
    }
    // An answer to what was picked before this is not what the page shows now.
    if (matches || d.data && d.data.error) { p.got = d; K.refresh(false); }
  }
  function mine(t) { return !!t && t.source === 'staff-people'; }
  function shown(t) { if (!mine(t)) return false; ask(t.page); return true; }

  document.addEventListener('mousemove', function (ev) {
    if (opened && ev.target !== opened && !opened.contains(ev.target)) { opened = null; K.draw(false); }
  });

  K.share({
    staffPage: staffPage, STAFF_TABS: TABS,
    /* A hold's own name, by the town the server knows it by. */
    holdName: function (hold) { return HOLDS[hold] || hold || ''; }, HOLDS: HOLDS,
    staffHas: function (page) { return !!K.tabOf(TABS[page][0]); },
    holdsOf: function (rows) {
      var has = Object.keys(HOLDS).filter(function (h) { return rows.some(function (r) { return r.hold === h; }); });
      return [['', 'Every hold']].concat(has.map(function (h) { return [h, HOLDS[h]]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }));
    },
    /* A page of these with something picked on it, from another page. */
    staffOpen: function (page, pick, at) {
      if (!K.staffHas(page)) return;
      pages[page].me.pick = pick || {}; Object.assign(pages[page].me.at, at);
      if (up === page) { ask(page); K.draw(true); } else K.choose(TABS[page][0]);
    },
    /* A small heading in capitals, and the buttons under it. */
    under: function (words, buttons) {
      buttons = buttons.filter(Boolean);
      return buttons.length ? [K.el('div', 'lbl', words), K.line.apply(null, buttons)] : null;
    },
    /* The words in a list of a page's rows: any of them, whatever the case. */
    fits: function (find, words) { return !find || words.join(' ').toLowerCase().indexOf(String(find).toLowerCase().trim()) >= 0; },
    numbered: function (name, pid) { return [name, pid ? K.el('span', 'dim', ' ' + pid) : null]; },
    /* The page that somebody in a row is on: Online, and their Record. */
    theirs: function (name, pid) {
      return [pid && K.staffHas('online') && K.press('Open ' + String(name).split(' ')[0] + ' in Online', function () { K.staffOpen('online', {pid: pid}, {find: '', show: 'all'}); }),
        pid && K.staffHas('record') && K.press('Record', function () { K.staffOpen('record', {pid: pid, find: '#' + pid, days: 365}, {}); })];
    }
  });
  K.page({
    name: 'staff-pages', views: {'from:staff-people': view},
    drawnFrom: function (t) {
      var p = mine(t) && pages[t.page];
      return p ? {data: [p.got && p.got.at, p.also && p.also()]} : null;
    },
    holds: function () { return !!opened && opened.isConnected; },
    chosen: shown, opened: shown,
    left: function (t) { if (mine(t)) letGo(); },
    closed: letGo,
    api: {setStaffPeople: came}
  });
})();
