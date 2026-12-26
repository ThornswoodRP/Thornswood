'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Server, Server health.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var LATE = 150;   // a ping over this reads as slow

  function view() {
    var d = S.view && S.view.health;
    if (!d) return;
    var s = d.sample || {}, loop = s.loop || {};
    function value(n, unit) { return Number.isFinite(n) ? n + unit : K.el('span', 'faint', 'not measured'); }
    K.show(
      K.line(d.server ? K.stat(K.cap(d.server)) : '', null, K.button('Refresh', function () { K.net('/menustaff view'); })),
      K.tiles([
        K.tile('Up for', Number.isFinite(d.uptime) ? K.lasts(d.uptime * 1000, true) : value()), K.tile('People on', String(d.online)),
        K.tile('Loop wait', Number.isFinite(loop.p50) ? loop.p50 + ' ms, worst ' + value(loop.worst, ' ms') : value()), K.tile('Memory', value(d.rssMB, ' MB')),
        K.tile('CPU, one core', value(s.cpu, '%')), K.tile('Gamemode', value(s.gameMode, '%')),
        K.tile('Busy', s.busy || value()), K.tile('Measured', s.at ? K.day(s.at) : value())
      ], 4),
      K.beside([K.heading('Ping, by person'), d.connections && d.connections.length ? K.table(['Character', 'Number', 'Ping', 'Lost'], d.connections.map(function (r) {
        return [r.name, K.el('span', 'dim', r.profile), r.ping > LATE ? K.el('span', 'bad', r.ping + ' ms') : r.ping + ' ms', r.loss + '%'];
      })) : K.none('Nobody is on')], []));
  }

  K.page({name: 'server', views: {'via:health': view}});
})();
