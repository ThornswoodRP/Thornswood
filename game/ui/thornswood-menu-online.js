'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Online: the requests waiting for an answer, everybody who is on, and
  what can be done with each. The facts are the social view thornswood-party.js
  holds; a friend shows by name and everybody else as Stranger.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;

  var show = 'all', query = '';

  function requests() {
    var party = window.thornswoodParty, list = party.requests(), card = el('div', 'card requests');
    card.appendChild(el('div', 'lbl', 'Requests'));
    if (!list.length) card.appendChild(K.none('No requests'));
    list.forEach(function (r) {
      var row = el('div', 'req'), words = el('div'), line = el('div'), time = r.left === null ? null : K.fading(Date.now() + r.left, r.lasts, 'Gone');
      line.appendChild(el('b', '', r.name)); line.appendChild(document.createTextNode(' ' + r.words));
      words.appendChild(line); if (time) words.appendChild(time[0]);
      row.appendChild(words); if (time) row.appendChild(time[1]);
      [['yes', 'Accept', 'primary'], ['no', 'Refuse', '']].forEach(function (a) {
        row.appendChild(K.press(a[1], function () { party.answer(a[0], r.id); K.draw(true); }, a[2]));
      });
      card.appendChild(row);
    });
    return card;
  }
  function report(who) {
    var me = window.thornswoodParty.view().me;
    K.reasonAction('Report ' + who.name + ' #' + who.p, function (reason) {
      if (window.thornswoodParty.view().me === me) net('/report #' + who.p + ' ' + reason);
    }, '');
  }
  function buttons(v, who, near) {
    var list = [], front = S.front, more = [];
    function add(words, line) { list.push(K.press(words, function () { net(line); })); }
    if (near) {
      add('Trade', '/trade ' + near.id);
      if (!who.party) add('Invite', '/party ' + near.id);
      if (!who.friend) add('Add friend', '/friend ' + near.id);
      list.push(K.press('Whisper', function () { K.whenLeave(function () { K.close(''); K.tell('whisper'); }); }));
      if (front && front.id === near.id && front.halves && front.halves.length) {
        list.push(K.press('Take on as apprentice', function () { K.choose('skill-apprentice'); }));
      }
      if ((near.teach || []).length) list.push(K.press('Teach a spell', function () { K.openCollege(); }));
      if (near.cart) more.push(['Raid cart', function () { net('/cart raid ' + near.id); }]);
      (v.dyes || []).forEach(function (d) {
        more.push([v.dyes.length === 1 ? 'Dye hair' : 'Dye: ' + d.name, function () { net('/hairdye offer ' + near.id + ' ' + d.id); }]);
      });
    }
    add(who.muted ? 'Unmute' : 'Mute', '/mute ' + who.p);
    more.push([who.textOff ? 'Show text' : 'Hide text', function () { net('/mute text ' + who.p); }],
      [who.nameOff ? 'Show name' : 'Hide name', function () { net('/hidename ' + who.p); }],
      [who.blocked ? 'Unblock' : 'Block', function () { net('/mute ' + (who.blocked ? 'unblock ' : 'block ') + who.p); }],
      ['Report', function () { report(who); }]);
    list.push(K.more('online ' + who.p, more));
    return list;
  }
  function everybody(v) {
    var near = {}, friends = {}, party = {};
    (v.near || []).forEach(function (n) { near[n.p] = n; });
    (v.friends || []).forEach(function (f) { friends[f.p] = f; });
    (v.party || []).forEach(function (m) { party[m.p] = m; });
    var on = (v.online || []).map(function (p) {
      return Object.assign({}, p, {friend: !!friends[p.p], party: !!party[p.p], near: near[p.p] || null});
    });
    // Somebody muted or hidden can be switched back on while they are away too.
    var away = (v.hidden || []).filter(function (h) { return !on.some(function (p) { return p.p === h.p; }); });
    var words = query.trim().toLowerCase();
    var list = (show === 'muted' ? on.concat(away.map(function (h) { return Object.assign({away: true}, h); })) : on).filter(function (p) {
      if (show === 'friends' && !p.friend) return false;
      if (show === 'near' && !p.near) return false;
      if (show === 'muted' && !(p.muted || p.textOff || p.nameOff || p.blocked)) return false;
      return !words || (p.name + ' ' + p.p).toLowerCase().indexOf(words) >= 0;
    });
    list.sort(function (a, b) { return Number(!!b.me) - Number(!!a.me) || (show === 'near' ? a.nearest - b.nearest : 0); });
    return list.map(function (p) {
      var name = [p.friend || p.me || p.away ? p.name : el('span', 'dim', p.name)];
      if (p.me) name.push(K.dot('gold', 'you'));
      if (p.friend) name.push(K.dot('ok', 'friend'));
      if (p.party && !p.me) name.push(K.dot('gold', 'party'));
      if (p.near) name.push(K.dot('blue', 'near'));
      if (p.shift) name.push(K.dot('ok', 'guard on shift, ' + p.shift));
      if (p.muted) name.push(K.dot('bad', 'muted'));
      if (p.textOff) name.push(K.dot('bad', 'text hidden'));
      if (p.nameOff) name.push(K.dot('bad', 'name hidden'));
      if (p.blocked) name.push(K.dot('bad', 'blocked'));
      if (p.away) name.push(K.dot('', 'away'));
      // Their titles and renown from a tier 5 clear (#8111).
      if (p.near && p.near.fame) name.push(K.dot('gold', p.near.fame));
      if (!p.away) {
        var talk = el('span', 'talk', 'talking');
        talk.hidden = true; talk.setAttribute('data-talk', p.p);
        name.push(talk);
      }
      return [name, el('span', 'dim', p.p), p.me ? '' : buttons(v, p, p.near)];
    });
  }
  function view() {
    var v = window.thornswoodParty.view();
    if (!v) { K.show(K.none('Waiting for the server.')); return; }
    var count = (v.online || []).length, rows = everybody(v);
    K.show(requests(), K.line(el('span', 'dim', count + (count === 1 ? ' person is on' : ' people are on')), null,
      K.chips([['all', 'Everyone'], ['friends', 'Friends'], ['near', 'Near me'], ['muted', 'Muted']], show, function (k) { show = k; K.draw(true); }),
      K.search('Find a name or number', query, function (q) { query = q; K.draw(true); }),
      K.press(v.strangersOff ? 'Strangers muted' : 'Mute all strangers', function () { net('/mute strangers ' + (v.strangersOff ? 'off' : 'on')); }, v.strangersOff ? 'primary' : '')),
      rows.length ? K.table(['Who', 'Number', {end: true}], rows) : K.none('Nobody'), carts(v));
    talking();
  }
  function carts(v) {
    var left = v.leftCarts || [];
    return left.length ? [K.heading('Carts left on the road'), K.table(['Whose', 'Bound for', {end: true}], left.map(function (c) {
      return [c.name || 'Somebody', c.to || '', K.press('Raid cart', function () { net('/cart raid ' + c.id); })];
    }))] : null;
  }

  /* Who is heard now, off the voice page, while this page is up. */
  var listening = 0;
  function talking() {
    if (listening) return;
    listening = setInterval(function () {
      var marks = S.shown && S.elBody ? S.elBody.querySelectorAll('[data-talk]') : [];
      if (!marks.length) { clearInterval(listening); listening = 0; return; }
      var voice = window.thornswoodVoice, who = voice && voice.who ? voice.who() : {};
      Array.prototype.forEach.call(marks, function (mark) {
        var p = Number(mark.getAttribute('data-talk')), one = who[p];
        mark.hidden = !(one && one.talk && !one.hush && !(voice.isMuted && voice.isMuted(p)));
      });
    }, 200);
  }

  K.css(['.requests{gap:6px;margin-bottom:10px;padding:10px 14px}', '.talk{margin-left:6px;color:var(--ok);font-size:max(12px,calc(var(--size,15px) - 2px))}', '.talk::before{content:"\\25CF "}',
    '.talk[hidden]{display:none}'].map(function (r) { return '#' + K.ID + ' ' + r; }).join('\n'));
  K.page({
    name: 'online', views: {'from:online': view},
    drawnFrom: function (t) {
      if (t.source !== 'online') return null;
      var v = window.thornswoodParty.view();
      return {data: v && [v.online, v.near, v.friends, v.party, v.hidden, v.leftCarts, v.dyes, v.strangersOff, window.thornswoodParty.requests().map(function (r) { return r.id; }), S.front]};
    },
    chosen: function (t) { if (t.source === 'online') net('/party refresh'); return false; },
    closed: function () { query = ''; }
  });
})();
