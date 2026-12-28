'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares, thornswood-menu-world.js what Staff, World shares).

  Staff, World, Time and weather: how fast the day goes and what time it is,
  the season and how cold winter is, and the sky over each hold. Everything
  changed goes in one Save; the time of day is set at once, by its own button.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, SEASONS = ['spring', 'summer', 'autumn', 'winter'], LEAVE = 'normal';
  var SKIES = {clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', storm: 'Storm'};
  var ticking = 0;

  function two(n) { return ('0' + n).slice(-2); }
  /* The game's own time of day now: what the server said, and what has run since. */
  function timeNow(d) {
    var c = d.time.clock, t = new Date(c.gameMs + (Date.now() - d.cameAt) * c.rate);
    return two(t.getUTCHours()) + ':' + two(t.getUTCMinutes());
  }
  function running(d) {
    var e = el('span', 'clock', timeNow(d));
    clearInterval(ticking);
    ticking = setInterval(function () {
      if (!e.isConnected) { clearInterval(ticking); return; }
      e.textContent = timeNow(d);
    }, 1000);
    return e;
  }
  function whole(words, low, high) { var n = Number(words); return String(words).trim() !== '' && Number.isInteger(n) && n >= low && n <= high ? n : null; }

  /* What a hold's sky is set to on the page: what was picked, or what it is now. */
  function set(r, typed) {
    var picked = typed['sky ' + r.climate];
    return picked || (r.forced ? r.kind : LEAVE);
  }
  function minutesOf(r, typed) {
    var said = typed['minutes ' + r.climate];
    return said !== undefined ? said : r.forced && !typed['sky ' + r.climate] ? String(Math.max(1, Math.ceil((r.until - Date.now()) / 60000))) : '30';
  }

  function save(d, me) {
    var t = d.time, typed = me.typed(), ask = {epoch: t.epoch, clock: t.clock && t.clock.revision, weather: t.weather && t.weather.revision, sky: []}, wrong = '';
    if (typed.rate !== undefined) { ask.rate = whole(typed.rate, 1, 60); if (ask.rate === null) wrong = 'Game minutes are a whole number from 1 to 60.'; }
    if (typed.winter !== undefined) { ask.winterCold = whole(typed.winter, 0, 30); if (ask.winterCold === null) wrong = 'Winter is 0 to 30 degrees colder.'; }
    if (typed.season) ask.season = typed.season;
    (t.weather ? t.weather.rows : []).forEach(function (r) {
      if (typed['sky ' + r.climate] === undefined && typed['minutes ' + r.climate] === undefined) return;
      var kind = set(r, typed), minutes = kind === LEAVE ? 0 : whole(minutesOf(r, typed), 1, 1440);
      if (kind === LEAVE && !r.forced) return;
      if (minutes === null) { wrong = 'Weather lasts 1 to 1,440 minutes.'; return; }
      ask.sky.push([r.climate, kind, minutes]);
    });
    if (wrong) { me.no(wrong); return; }
    me.send('save', ask);
  }

  function time(d, me) {
    var c = d.time.clock;
    if (!c) return [K.heading('Time'), K.none('This server cannot set its clock')];
    var may = d.admin && c.editable;
    return [K.heading('Time'), K.table(['', '', ''], [
      ['Time now', running(d), ''],
      ['Game minutes per real minute', may ? me.field('rate', 'Game minutes per real minute', c.rate, 70) : c.rate, el('span', 'dim', 'times')]
    ].concat(may ? [setTime(d, me)] : []))];
  }
  /* Not a thing to save: the clock would have run on by the time Save is pressed. */
  var hour = '';
  function setTime(d, me) {
    var b = el('input');
    b.placeholder = '21:40'; b.value = hour; b.style.width = '70px'; b.setAttribute('aria-label', 'Set the time now');
    b.oninput = function () { hour = b.value; };
    return ['Set the time now', b, [K.press('Set', function () {
      if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(hour.trim())) { me.no('The time is hours and minutes, like 21:40.'); return; }
      me.send('clock ' + d.time.clock.revision + ' hour ' + ('0' + hour.trim()).slice(-5)); hour = '';
    }), ' ', K.press('Real time', function () { me.send('clock ' + d.time.clock.revision + ' reset'); })]];
  }
  function season(d, me) {
    var t = d.time, typed = me.typed();
    var turns = t.next ? new Date(t.next) : null;
    return [K.heading('Season'), K.table(['', '', ''], [
      ['Season', d.admin ? K.pickList('Season', [['', K.cap(t.season) + ', follows the calendar']].concat(SEASONS.filter(function (s) { return s !== t.season; }).map(function (s) { return [s, K.cap(s) + ' from now']; })), typed.season || '', function (s) {
        me.type('season', s || undefined); me.draw();
      }) : K.cap(t.season), ''],
      turns && ['Next season', K.day(turns.getTime()), ''],
      t.winterCold !== null && ['Winter makes everything colder by', d.admin ? me.field('winter', 'Winter makes everything colder by', t.winterCold, 70) : t.winterCold, el('span', 'dim', 'degrees')]
    ].filter(Boolean))];
  }
  function sky(d, me) {
    var rows = d.time.weather ? d.time.weather.rows : [], typed = me.typed();
    return [K.heading('Weather, by hold'), K.table(['Hold', 'Now', '', ''], rows.map(function (r) {
      var kind = set(r, typed), key = 'sky ' + r.climate;
      return [r.name, SKIES[r.kind] || el('span', 'faint', 'Nobody there'),
        d.admin ? K.pickList('Weather in ' + r.name, [[LEAVE, 'Leave it']].concat(r.choices.map(function (k) { return [k, SKIES[k]]; })), kind, function (k) {
          me.type(key, k === (r.forced ? r.kind : LEAVE) ? undefined : k);
          me.type('minutes ' + r.climate, undefined);
          me.draw();
        }) : kind === LEAVE ? '' : 'Set by staff',
        kind === LEAVE ? '' : typed[key] || !r.forced || !d.admin ? d.admin ? ['For ', me.field('minutes ' + r.climate, 'Minutes in ' + r.name, minutesOf(r, typed), 50), ' min'] : K.left(r.until, '')
          : ['For another ', K.left(r.until, 'moment')]];
    }))];
  }

  K.worldPage('time', function (d, me) {
    if (!d.time.weather) { K.show(K.none('The seasons are not running on this server')); return; }
    K.show(
      K.line(null, K.button('Refresh', function () { me.send('view'); }), d.admin ? K.button('Save', function () { save(d, me); }) : ''),
      K.beside([time(d, me), season(d, me)], [sky(d, me)]));
  }, function (d, me) {
    if (d.said === 'Saved.') Object.keys(me.typed()).forEach(function (key) { me.type(key, undefined); });
  });
})();
