'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, Steward, Notice board: where the hold's one board stands and its fees
  (Patrick, 18 Dec, R144, R145, R209, R210). It is moved with the button on the
  board itself (Patrick, 28 Dec, #10727).
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, typed = {};
  var WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  // In the order they are read; the server takes them in its own (BOARD_FEE_KINDS).
  var FEES = [['notice', 'A notice'], ['job', 'A job'], ['haul', 'A haul'], ['letter', 'A letter'], ['parcel', 'A parcel']];
  var SENT = ['notice', 'job', 'letter', 'parcel', 'haul'];

  function round(d) { return ((Math.round(d) % 360) + 360) % 360; }
  function facing(d) { d = round(d); return WAYS[Math.round(d / 45) % 8] + ', ' + d + '\u00b0'; }

  function fees(b) {
    var boxes = {}, now = {};
    (b.fees || []).forEach(function (f) { now[f.kind] = f.amount; });
    function save() {
      var amounts = SENT.map(function (kind) { return String(boxes[kind].value).trim(); });
      var bad = FEES.filter(function (f) { return !/^\d{1,7}$/.test(boxes[f[0]].value.trim()) || Number(boxes[f[0]].value) > 1000000; })[0];
      if (bad) { S.status = bad[1] + ': a whole number of gold, up to 1,000,000.'; S.statusKind = 'no'; K.drawFoot(); return; }
      typed = {};
      K.officeSay('/board fees ' + b.hold + ' ' + amounts.map(Number).join(','));
    }
    return [K.heading('Fees, gold'), K.table(['', '', ''], FEES.map(function (f) {
      var box = boxes[f[0]] = el('input', 'num');
      box.inputMode = 'numeric'; box.value = typed[f[0]] === undefined ? String(now[f[0]] === undefined ? '' : now[f[0]]) : typed[f[0]];
      box.setAttribute('aria-label', f[1] + ', gold');
      box.oninput = function () { typed[f[0]] = box.value; };
      return [f[1], box, el('span', 'unit', 'gold')];
    })), K.line(K.press('Save the fees', save, 'primary'))];
  }
  function page() {
    var o = K.officePage() || {};
    K.show.apply(null, (o.boards || []).map(function (b) {
      var name = K.cap(b.where);
      return [K.officeHead(b.hold, name + ' board', 'Steward of ' + name), K.beside([
        K.heading('Where it stands'),
        K.pairs([['Now', [b.near, b.near ? ', facing ' : 'Facing ', facing(b.facing + 180)]], ['Moved', b.moved ? K.day(b.moved) + (b.movedBy ? ', ' + b.movedBy : '') : el('span', 'faint', 'Never')]]),
        K.stat('Move it with the button on the board itself.')
      ], fees(b))];
    }));
  }

  function gone() { typed = {}; }
  K.page({name: 'boards', views: {'office-board': page}, left: gone, closed: gone});
})();
