'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Masters and apprentices: who took you on, your sister half, and for a
  Master who they teach and whom they could take on now.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var part = 'by', asked = {};
  function list(v) { return Array.isArray(v) ? v : []; }
  function kind(k) { return k === 'outside' ? 'Outside trade' : k === 'sister' ? 'Sister half' : k === 'class' ? 'Second class' : ''; }
  function rows(from, line) {
    return from.map(function (r) {
      return [r.name, K.halfName(r.half), kind(r.kind), K.day(r.since), K.twice('End', 'Press again to end', function () { K.net(line(r)); })];
    });
  }
  function byPage(a) {
    var by = list(a.by), sister = a.sister, p = sister && (S.character.progress || {})[sister.half];
    return [K.heading('Your Masters'),
      by.length ? K.table(['Master', 'Trade', 'Kind', 'Since', {end: true}], rows(by, function (r) { return '/apprentice leave ' + r.half; })) : K.none('None'),
      sister ? [K.heading('Your sister half'), K.table(['Half', 'Rank', p ? 'Work to ' + K.cap(p.next) : 'Work', 'Master'], [[
        K.halfName(sister.half), K.cap(sister.rank),
        [p ? [K.meter(100 * p.done / p.need), K.number(p.done) + ' of ' + K.number(p.need)] : '', K.dot('gold', 'waiting for a Master')], K.none('none')]])] : null];
  }
  function teaching(a) {
    var who = S.front, halves = who ? list(who.halves) : [], took = list(a.took);
    return [K.heading('In front of you'),
      halves.length ? K.table(['Who', 'Trade', 'Kind', {end: true}], halves.map(function (h) {
        var key = who.id + ' ' + h.h;
        return [who.name, K.halfName(h.h), kind(h.k), asked[key] ? el('span', 'faint', 'asked') : K.press('Take on', function () {
          if (K.net('/apprentice ' + key)) asked[key] = true;
          K.draw(true);
        }, 'primary')];
      })) : K.none('Nobody'),
      K.heading('You teach'),
      took.length ? K.table(['Who', 'Trade', 'Kind', 'Since', {end: true}], rows(took, function (r) { return '/apprentice end ' + r.id + ' ' + r.half; })) : K.none('Nobody')];
  }
  function view() {
    var a = S.character.apprentice || {}, teaches = list(a.mastered).length || list(a.took).length;
    if (!teaches) part = 'by';
    K.show(K.line(K.chips([['by', 'Taken on, ' + list(a.by).length]].concat(teaches ? [['took', 'Teaching, ' + list(a.took).length]] : []), part, function (k) { part = k; K.draw(true); }),
      null, K.stat('Outside trades: ' + (Number(a.used) || 0) + ' of ' + (Number(a.of) || 0)),
      a.classOf ? K.stat('Second class: ' + (Number(a.classUsed) || 0) + ' of ' + Number(a.classOf)) : null), part === 'by' ? byPage(a) : teaching(a));
  }
  K.page({
    name: 'masters and apprentices', views: {'from:masters': view},
    inFront: function (who, tab) { asked = {}; if (tab === 'skill-apprentice') part = 'took'; },
    drawnFrom: function (t) { return t.source === 'masters' ? {data: [S.character.apprentice, S.front, S.character.progress]} : null; }
  });
})();
