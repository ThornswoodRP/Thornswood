'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Help, Profession guides: what each half makes and the work a rank takes. The
  same page stands in character creation (thornswood-creation.js), so it is
  made here once: K.guide(at, pick) is its parts, with one profession open.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;

  /* starts(half) is what a half is given to begin with, where that is still to come. */
  function guide(at, pick, starts) {
    var rows = K.tables().profession.rows, row = rows.filter(function (r) { return r.key === at; })[0] || rows[0];
    var tables = window.ThornswoodTables, per = tables && tables.PROFESSION_GUIDES && tables.PROFESSION_GUIDES.ladder.per;
    return [K.chips(rows.map(function (r) { return [r.key, r.name]; }), row.key, pick),
      K.table([row.pick ? 'School' : 'Half', 'Makes'].concat(starts ? 'Starts with' : []), row.subs.map(function (s) {
        return [s.name, s.desc].concat(starts ? K.box('dim', starts(row.pick ? row.key : s.key), 'span') : []);
      })),
      per ? K.table(['Rank', 'Work to reach it'], ['advanced', 'expert', 'master'].map(function (r) { return [K.cap(r), K.number(per[r])]; })) : null];
  }
  K.share({guide: guide});

  var open = '';
  K.page({
    name: 'guides',
    views: {'from:guides': function () {
      K.show(guide(open || S.character.profession, function (key) { open = key; K.draw(true); }));
    }},
    drawnFrom: function (t) { return t.source === 'guides' ? {data: S.character.profession} : null; }
  });
})();
