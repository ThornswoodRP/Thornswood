'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, Jails in a hold's court: the jail's ledger (Patrick, 18 Dec, R211 to
  R213). Every cell of the hold with who is in it and who locked it. A lock has
  no time on it: it stays until somebody opens it (Patrick, 28 Dec). A Guard
  locks and unlocks from here within 15 m of the cell; the Jarl reads it.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, REACH = 15, LOOK_MS = 3000, timer = 0;

  /* The distance and who is in are the server's, read again while the ledger is on the screen. */
  function look() {
    if (S.shown && (K.tabOf(S.tab) || {}).view === 'office-jail') K.net('/jailoffice look');
    else stop();
  }
  function jail(j) {
    var locked = j.cells.filter(function (c) { return c.locked; }).length;
    return [
      K.officeHead(j.hold, j.where, 'The ledger', K.stat(locked + ' of ' + j.cells.length + ' locked'), j.canLock ? K.stat('From here within ' + REACH + ' m') : ''),
      j.cells.length ? K.table(['Cell', 'State', 'In it', 'Locked by', 'You are', {end: true, words: ''}], j.cells.map(function (c) {
        var far = c.metres < 0 || c.metres > REACH;
        return [c.name, el('span', c.locked ? 'bad' : 'ok', c.locked ? 'Locked' : 'Open'),
          c.in.length ? c.in.join(', ') : el('span', 'faint', 'Empty'), c.by,
          el('span', far ? 'faint' : '', c.metres < 0 ? 'Elsewhere' : c.metres + ' m'),
          !j.canLock ? '' : !c.canLock ? el('span', 'faint', 'Too far') : K.press(c.locked ? 'Unlock' : 'Lock', function () {
            K.net('/jailoffice ' + (c.locked ? 'unlock' : 'lock') + ' ' + c.id);
          }, c.locked ? '' : 'primary')];
      })) : K.none('This jail has no cells')
    ];
  }
  function page(t) {
    K.show.apply(null, K.officeOf(t, 'jails').map(jail));
    if (!timer) { timer = setInterval(look, LOOK_MS); if (S.shown) look(); }
  }
  function stop() { if (timer) clearInterval(timer); timer = 0; }
  K.page({name: 'jail', views: {'office-jail': page}, left: stop, closed: stop});
})();
