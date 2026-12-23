'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The jail ledger, in Office: each cell of a hold's jail, who is in it, who
  locked it and how long ago. A guard locks and unlocks within 15 m of the
  cell; the Jarl reads it. A name is the character's own, never Stranger.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, REACH = 15, LOOK_MS = 3000, counting = [], timer = 0, looked = 0;

  /* The distance and who is in are the server's, read again while the ledger is on the screen. */
  function tick() {
    counting = counting.filter(function (c) { return c.element.isConnected; });
    if (!counting.length) { clearInterval(timer); timer = 0; return; }
    counting.forEach(function (c) { if (c.since) c.element.textContent = K.clock(Date.now() - c.since); });
    if (Date.now() - looked >= LOOK_MS) look();
  }
  function look() { looked = Date.now(); K.net('/jailoffice look'); }
  function since(at) {
    var e = el('span', 'clock', at ? K.clock(Date.now() - at) : '');
    counting.push({element: e, since: at});
    return e;
  }
  function jail(j) {
    var locked = j.cells.filter(function (c) { return c.locked; }).length, card = K.sheet(j.where, 'The ledger', [
      K.line(K.stat(locked + ' of ' + j.cells.length + ' locked'), j.canLock ? K.stat('From here within ' + REACH + ' m') : null),
      K.table(['Cell', 'State', 'In it', 'Locked for', 'Locked by', 'You are', {end: true, words: ''}], j.cells.map(function (c) {
        var far = c.metres < 0 || c.metres > REACH;
        return [c.name, el('span', c.locked ? 'bad' : 'ok', c.locked ? 'locked' : 'open'),
          c.in.length ? c.in.join(', ') : el('span', 'faint', 'empty'), since(c.locked ? c.lockedAt : 0), c.by,
          el('span', far ? 'faint' : '', c.metres < 0 ? 'elsewhere' : c.metres + ' m'),
          !j.canLock ? '' : !c.canLock ? el('span', 'faint', 'too far') : K.press(c.locked ? 'Unlock' : 'Lock', function () {
            K.net('/jailoffice ' + (c.locked ? 'unlock' : 'lock') + ' ' + c.id);
          }, c.locked ? '' : 'primary')];
      }))
    ]);
    return card;
  }
  function officeJails(jails) {
    var all = K.box('cards', jails.map(jail));
    if (!timer) { timer = setInterval(tick, 1000); if (S.shown) look(); }
    return all;
  }
  function stop() { if (timer) clearInterval(timer); timer = 0; counting = []; }
  K.share({officeJails: officeJails});
  K.page({name: 'jail', unmount: stop, left: stop, closed: stop});
})();
