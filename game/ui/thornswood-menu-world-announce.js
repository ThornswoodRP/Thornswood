'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, World, Announcements: one announcement, to the servers and the Discord
  picked, now or at a time; what was sent, by whom and where; and the restart
  with its countdown.

  Every place answers for itself. Where no answer came the same announcement is
  sent again under the same id, which each place says only once.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, SERVERS = {main: 'Main', dev: 'Dev'}, CHANNELS = {main: '#announcements', dev: '#staff-updates'}, DAY = 86400000;
  var STATE = {queued: ['gold', 'waiting'], pending: ['gold', 'on its way'], dispatching: ['gold', 'on its way'], partial: ['bad', 'some missed it'],
    failed: ['bad', 'failed'], expired: ['bad', 'too late'], cancelled: ['', 'cancelled']};
  var to = null, days = '', hour = '20:00', intent = null, sending = false;
  var minutes = '10', reason = '';

  function two(n) { return ('0' + n).slice(-2); }
  function stamp(ms) { var d = new Date(ms), day = K.day(ms); return /:\d\d$/.test(day) ? day : day + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); }
  function newId() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), function (n) { return ('0' + n.toString(16)).slice(-2); }).join(''); }
  function named(p) { return p.medium === 'game' ? SERVERS[p.target] : 'Discord ' + CHANNELS[p.target]; }
  function list(words) { return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]; }

  function places(d) {
    var out = d.outside || {targets: [], gameTargets: []};
    return {games: ['main', 'dev'].filter(function (t) { return t === d.server ? d.usable : out.gameTargets.indexOf(t) >= 0; }), discord: out.targets};
  }
  /* Discord follows the servers picked; by itself it is what Main reads. */
  function wanted(d) {
    var can = places(d), games = can.games.filter(function (t) { return to[t]; });
    var discord = !to.discord ? [] : games.length ? games.filter(function (t) { return can.discord.indexOf(t) >= 0; }) : can.discord.slice(0, 1);
    return {games: games, discord: discord};
  }
  function chips(d, me) {
    var can = places(d), row = el('div', 'chips');
    can.games.map(function (t) { return [t, SERVERS[t]]; }).concat(can.discord.length ? [['discord', 'Discord']] : [], can.games.length ? [['banner', 'In-game banner']] : []).forEach(function (c) {
      var b = el('button', 'chip' + (to[c[0]] ? ' on' : ''), c[1]);
      b.setAttribute('aria-pressed', to[c[0]] ? 'true' : 'false'); b.setAttribute('data-chip', c[0]);
      b.onclick = function () { to[c[0]] = !to[c[0]]; intent = null; me.draw(); };
      row.appendChild(b);
    });
    return row;
  }
  function whenRow(me) {
    var today = new Date(), choices = [['', 'Now']];
    for (var i = 0; i < 30; i++) {
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      choices.push([String(i), i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'})]);
    }
    var at = el('input');
    at.value = hour; at.style.width = '60px'; at.setAttribute('aria-label', 'At');
    at.oninput = function () { hour = at.value; intent = null; };
    return K.line(el('span', 'dim', 'Send'), K.pickList('Send', choices, days, function (v) { days = v; intent = null; me.draw(); }), days === '' ? '' : [el('span', 'dim', 'at'), at]);
  }
  function time() {
    if (days === '') return 0;
    var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hour.trim()), now = new Date();
    return m ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(days), Number(m[1]), Number(m[2])).getTime() : NaN;
  }

  function send(d, me) {
    var text = String(me.typed().text || '').replace(/\s+/g, ' ').trim();
    function go(ask) { intent = ask; sending = me.send('post', ask); me.draw(); }
    if (intent) { go(Object.assign({}, intent, {again: true})); return; }
    var where = wanted(d), when = time();
    if (!text) { me.no('Write the announcement first.'); return; }
    if (!where.games.length && !where.discord.length) { me.no('Pick where it goes.'); return; }
    if (to.discord && !where.discord.length) { me.no('Discord has no channel for that server.'); return; }
    if (when !== when) { me.no('The time is hours and minutes, like 20:00.'); return; }
    if (when && (when < Date.now() + 10000 || when > Date.now() + 30 * DAY)) { me.no('That time has gone by.'); return; }
    var names = where.games.map(function (t) { return SERVERS[t]; }).concat(where.discord.map(function (t) { return 'Discord ' + CHANNELS[t]; }));
    K.confirmChoice('Send to ' + list(names) + (when ? ', ' + stamp(when) : ' now') + '?', text, function () {
      go({id: newId(), games: where.games, discord: where.discord, banner: !!to.banner && where.games.length > 0, when: when, text: text});
    });
  }
  /* What each place said of it. Only the ones still without it are asked again. */
  function answered(d, me) {
    var post = d.post;
    if (!post && d.ok !== false) return;
    sending = false;
    if (!post || !intent || post.id !== intent.id) return;
    // Refused before it went anywhere: the foot says why.
    if (!post.parts.length) { intent = null; return; }
    var left = post.parts.filter(function (p) { return p.state !== 'ok'; });
    if (!left.length) {
      intent = null; me.type('text', undefined);
      K.told(post.when ? 'Set for ' + stamp(post.when) + '.' : 'Sent.', 'ok');
      return;
    }
    intent = Object.assign({}, intent, {
      games: left.filter(function (p) { return p.medium === 'game'; }).map(function (p) { return p.target; }),
      discord: left.filter(function (p) { return p.medium === 'discord'; }).map(function (p) { return p.target; })
    });
    K.told('Not sent to ' + left.map(function (p) { return named(p) + ': ' + p.why; }).join(' '), 'no');
  }

  /* The same words from the same person at the same time are one announcement, wherever it went. */
  function sent(d) {
    var rows = [], by = {};
    d.rows.concat(d.outside ? d.outside.rows : []).forEach(function (r) {
      var key = JSON.stringify([r.text, Math.round(r.when / 60000)]);
      if (!by[key]) { by[key] = {when: r.when, name: r.name, text: r.text, parts: []}; rows.push(by[key]); }
      by[key].parts.push(r);
    });
    d.history.forEach(function (r) { rows.push({when: r.at, name: r.by, text: r.text, parts: [{medium: 'game', target: d.server, state: 'sent'}]}); });
    function waits(r) { return r.parts.some(function (p) { return p.state === 'queued'; }); }
    return rows.sort(function (a, b) { return waits(b) - waits(a) || (waits(a) ? a.when - b.when : b.when - a.when); }).slice(0, 60);
  }
  /* Where it went, and a tag for what is not done: one for all of it, or one for each place that differs. */
  function where(r) {
    var words = r.parts.map(function (p) { return p.medium === 'game' ? SERVERS[p.target] : 'Discord'; }), said = {};
    r.parts.forEach(function (p, i) {
      if (!STATE[p.state]) return;
      if (!said[p.state]) said[p.state] = {places: [], why: ''};
      said[p.state].places.push(words[i]); said[p.state].why = said[p.state].why || p.why || '';
    });
    return K.box('tags', [words.filter(function (w, i) { return words.indexOf(w) === i; }).join(', ')].concat(Object.keys(said).map(function (state) {
      var s = said[state], tag = K.dot(STATE[state][0], (s.places.length < r.parts.length ? list(s.places) + ' ' : '') + STATE[state][1]);
      if (s.why) tag.title = s.why;
      return tag;
    })), 'span');
  }
  K.css('#' + K.ID + ' .sent td{padding-top:5px;padding-bottom:5px}');
  function table(d, me) {
    var rows = sent(d);
    return rows.length ? K.box('sent', [K.table(['When', 'By', 'Where', 'What', {end: true, words: ''}], rows.map(function (r) {
      var stop = r.parts.filter(function (p) { return p.canCancel; }).slice(0, 4).map(function (p) { return [p.medium, p.target, p.id]; });
      return [stamp(r.when), r.name, where(r), r.text, stop.length ? K.twice('Cancel', 'Press again', function () { me.send('cancel', stop); }) : ''];
    }))]) : K.none('Nothing yet');
  }

  function restart(d, me) {
    var r = d.restart, now = r && r.receipt;
    if (!r) return null;
    var running = !!now && ['queued', 'countdown', 'restarting'].indexOf(now.state) >= 0;
    function box(words, value, wide, typed) { var b = el('input'); b.value = value; b.style.width = wide + 'px'; b.setAttribute('aria-label', words); b.oninput = function () { typed(b.value); }; return b; }
    var why = box('Why', reason, 220, function (v) { reason = v; });
    why.placeholder = 'Why'; why.maxLength = 100;
    return [K.heading('Restart'), running ? K.pairs([['Dev', String(now.message || now.state)]]) : !r.ready ? K.none('The box is not answering') : [
      now && now.state === 'error' ? el('div', 'said no', String(now.message)) : null,
      K.line(el('span', '', 'Restart Dev in'), box('Restart minutes', minutes, 50, function (v) { minutes = v; }), el('span', 'dim', 'minutes'), why, K.press('Count down', function () {
        var n = Number(minutes), words = reason.trim();
        if (!Number.isInteger(n) || n < 1 || n > 30) { me.no('A countdown is 1 to 30 minutes.'); return; }
        if (!words) { me.no('Say why it restarts.'); return; }
        K.confirmChoice('Restart Dev in ' + n + (n === 1 ? ' minute?' : ' minutes?'), words, function () { reason = ''; me.send('restart', [n * 60, words]); });
      }))]];
  }

  K.worldPage('announcements', function (d, me) {
    if (!to) { to = {banner: false, discord: false}; to[d.server] = true; }
    var text = el('textarea');
    text.maxLength = 300; text.value = me.typed().text || ''; text.setAttribute('aria-label', 'New announcement');
    text.oninput = function () { intent = null; me.type('text', text.value || undefined); go.textContent = 'Send'; };
    var go = K.press(sending ? 'Sending\u2026' : intent ? 'Try again' : 'Send', function () { send(d, me); }, 'primary');
    go.disabled = sending;
    K.show(K.beside(
      [K.heading('New announcement'), text, chips(d, me), whenRow(me), K.line(go), restart(d, me)],
      {wide: 1.4, parts: [K.heading('Sent'), table(d, me)]}));
  }, answered);
})();
