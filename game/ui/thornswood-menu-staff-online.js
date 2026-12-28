'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Online: who is in the world, and what staff do about one of
  them. The rows are the P view's (thornswood-party.js); where they are, their
  connection and their record are read live by staff-people.ts. And the strip
  that stands in the menu's place while staff watch somebody.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;
  var COLOURS = {'Jarl': 'gold', 'Councilor': 'gold', 'Steward': 'gold', 'Court': 'gold', 'Guard': 'blue', 'Business Owner': 'violet', 'Faction Leader': 'violet',
    'Trading Company': 'violet', 'New': 'ok', 'Muted': 'bad', 'Frozen': 'bad', 'Owner': 'gold', 'Co-Owner': 'gold', 'Admin': 'gold', 'Gamemaster': 'gold', 'Dev': 'gold'};
  var OFFICES = ['Jarl', 'Councilor', 'Steward', 'Court', 'Guard'];
  var LENGTHS = [['15m', '15 min'], ['30m', '30 min'], ['1h', '1 hour'], ['1d', '1 day']];

  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }
  function flags(more) {
    var out = [];
    if (more.warns) out.push(plural(more.warns, 'warning'));
    if (more.reports) out.push(plural(more.reports, 'report') + ' open');
    return out;
  }
  function tagsOf(r, more) {
    var tags = r.tags.map(function (t) { return K.dot(COLOURS[t] || '', t === 'Muted' && r.silenced ? 'silenced, ' + r.silenced + ' min' : t); });
    if (r.down) tags.push(K.dot('bad', 'Down'));
    return K.box('tags', tags.concat(flags(more).map(function (w) { return K.dot('bad', w); })), 'span');
  }
  function looked(d) {
    var parts = [];
    if (d.what === 'pack') {
      parts = [K.table(['Item', {end: true, words: 'How many'}], d.items.map(function (x) { return [[x.name, x.worn ? el('span', 'faint', ' worn') : null], K.number(x.count)]; }))];
      return [K.heading('Pack')].concat(d.items.length ? parts : [K.none('Empty')]);
    }
    function bar(n, colour) { return n === null ? '' : [K.meter(n, colour), String(n)]; }
    return [K.heading('Inspect'), K.pairs([
      ['Health', bar(d.health, 'health')], ['Magicka', bar(d.magicka, 'magicka')], ['Stamina', bar(d.stamina, 'stamina')],
      ['Food', bar(d.food)], ['Drink', bar(d.drink)], ['Rest', bar(d.rest)], ['Temperature', bar(d.temp)],
      ['Class', d.cls ? d.cls + ', ' + K.cap(d.clsRank) : ''],
      ['Profession', d.prof ? d.prof + ': ' + d.halves.map(function (h) { return h.name + ', ' + K.cap(h.rank); }).join('; ') : ''],
      d.god ? ['God mode', el('span', 'bad', 'On')] : null
    ])];
  }

  function person(r, more, may, d, me) {
    var who = ' #' + r.p, name = r.name;
    function line(words) { return function () { net(words + who); }; }
    function why(title, word) { return function () { K.reasonAction(title + ' ' + name, function (reason) { net('/' + word + who + ' ' + reason); }); }; }
    var record = flags(more), other = !r.me;
    return K.sheet(name, r.p + (r.account ? ' \u00b7 ' + (r.discordName || r.account) : ''), [
      K.pairs([
        ['Where', [more.where || '', more.ping >= 0 ? ' \u00b7 ping ' + more.ping + ' ms' : '']],
        r.account ? ['Discord', [r.discordName ? r.discordName + ' ' : '', el('span', 'faint', r.account)]] : null,
        ['Record', record.length ? el('span', 'bad', record.join(', ')) : el('span', 'faint', 'Nothing open')]
      ]),
      K.under('Move', [
        other && may.movement && K.press('TP to them', line('/goto')), other && may.movement && K.press('TP them to me', line('/bring')),
        other && r.spectate && may.visibility && K.press('Spectate', line('/spectate')),
        other && may.movement && (r.frozen ? K.press('Release', line('/unfreeze')) : K.press('Freeze', why('Freeze', 'freeze')))
      ]),
      K.under('Talk', [
        other && may.reports && K.press('Message', function () { K.reasonAction('Message ' + name, function (words) { me.send('message', {pid: r.p, text: words}); }); }),
        other && may.reports && K.press('Warn', why('Warn', 'warn')),
        other && K.press(r.muted ? 'Unmute for me' : 'Mute for me', function () { net('/mute ' + r.p); })
      ]),
      other && may.reports ? K.line(r.silenced ? K.press('Let them speak', line('/unsilence')) : K.press('Silence', function () {
        var length = me.at.silence || '30m';
        K.reasonAction('Silence ' + name + ' for ' + LENGTHS.filter(function (l) { return l[0] === length; })[0][1], function (reason) { net('/silence' + who + ' ' + length + ' ' + reason); });
      }, 'bad'), r.silenced ? el('span', 'dim', r.silenced + ' min left') : silenceFor(me)) : null,
      K.under('Gear', [may.progressionAdmin && K.press('Repair their gear', function () { net('/repairgear for' + who); }),
        may.progressionAdmin && K.press('Heal', function () { net('/heal for' + who); })]),
      K.under('Look', [
        K.press('Inspect', function () { me.look({pid: r.p, look: 'inspect'}); }), K.press('Pack', function () { me.look({pid: r.p, look: 'pack'}); }),
        K.staffHas('claims') && K.press('Claims', function () { K.staffOpen('claims', {kind: 'property'}, {find: name, hold: '', soon: false}); }),
        K.staffHas('record') && K.press('Record', function () { K.staffOpen('record', {pid: r.p, find: '#' + r.p, days: 365}, {}); }),
        r.down && K.staffHas('down') && K.press('Who is down', function () { K.staffOpen('down', {}, {find: name}); }),
        K.staffHas('progression') && K.press('Progression', function () { K.staffOpen('progression', {pid: r.p}, {}); })
      ]),
      K.under('Remove', [
        other && may.kick && K.press('Kick', why('Kick', 'kick'), 'bad'),
        other && may.ban && K.press('Ban', function () { K.durationReason('Ban ' + name, true, function (length, reason) { net('/ban' + who + ' ' + length + ' ' + reason); }); }, 'bad'),
        other && may.banAdmin && K.press('PK', why('PK', 'pk'), 'bad')
      ]),
      d.look && d.look.pid === r.p ? looked(d.look) : null
    ]);
  }
  function silenceFor(me) {
    if (!me.at.silence) me.at.silence = '30m';
    return me.choice('silence', 'Silence for', LENGTHS);
  }

  K.staffPage('online', function (d, me) {
    var on = window.thornswoodParty.staffOnline() || {rows: [], may: {}}, more = d.more || {}, show = me.at.show || 'all';
    var rows = on.rows.filter(function (r) {
      var m = more[r.p] || {};
      return K.fits(me.at.find, [r.name, '#' + r.p, r.discordName, r.account]) && (show === 'all' ||
        (show === 'offices' ? r.tags.some(function (t) { return OFFICES.indexOf(t) >= 0; }) : show === 'new' ? r.tags.indexOf('New') >= 0 : flags(m).length > 0));
    });
    var pick = rows.filter(function (r) { return r.p === me.pick.pid; })[0] || rows[0];
    K.show(
      K.line(el('span', 'dim', on.rows.length + ' on ' + (d.server || 'Main') + ' \u00b7 ' + on.rows.filter(function (r) { return r.staff; }).length + ' staff'), null,
        K.chips([['all', 'Everyone'], ['offices', 'Offices'], ['new', 'New'], ['flagged', 'Flagged']], show, function (k) { me.set({show: k}); }),
        K.search('Name, account, number', me.at.find, function (words) { me.set({find: words}); })),
      K.beside({wide: 1.3, parts: [rows.length ? K.table(['Character', 'Number', 'Where'], rows.map(function (r) {
        var m = more[r.p] || {};
        return {on: r === pick, pick: function () { me.look({pid: r.p, look: ''}); }, cells: [[r.name, ' ', tagsOf(r, m)], el('span', 'dim', r.p), el('span', 'dim', m.where || '')]};
      })) : K.none('Nobody by that')]}, pick ? [person(pick, more[pick.p] || {}, on.may, d, me)] : null));
  }, function () { return window.thornswoodParty.staffOnline(); });

  // -- watching somebody: the menu stays open, as one strip, and closing it ends the watch
  var watching = false;
  window.addEventListener('thornswoodObservationWatching', function (ev) {
    var panel = S.shown && S.root && S.root.querySelector('.panel');
    if (!panel) return;
    if (!panel.querySelector('.watch-strip')) {
      var strip = el('div', 'watch-strip');
      strip.appendChild(el('span', '', ev.detail && ev.detail.detached ? 'Spectating' : 'Spectating, from beside them'));
      strip.appendChild(K.press('Stop spectating', function () { K.close(''); }));
      panel.appendChild(strip);
    }
    watching = true;
    K.draw(true);
  });
  function ended() {
    if (!watching) return;
    watching = false;
    if (S.shown) K.draw(true);
  }
  window.addEventListener('thornswoodObservationClosed', ended);
  K.css([
    '{background:none;place-items:end center;place-content:end center;padding:0 0 24px;box-sizing:border-box;pointer-events:none}',
    '>.panel{display:block!important;width:auto!important;height:auto!important;max-width:calc(var(--sw,100vw)*.88);pointer-events:auto}',
    '>.panel>*{display:none!important}',
    '>.panel>.watch-strip{display:flex!important;gap:24px;align-items:center;padding:12px 0}'
  ].map(function (rule) { return '#' + K.ID + '.observing' + rule; }).join('\n') + '\n#' + K.ID + ' .watch-strip{display:none}');
  K.page({
    name: 'staff-online', rootClass: function () { return watching ? 'observing' : ''; },
    closed: function () { watching = false; }, api: {isObserving: function () { return watching; }}
  });
})();
