'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, Notice board in a hold's court: where the hold's one board stands,
  moving it to where the Steward does, and its fees (Patrick, 18 Dec, R144, R145, R209, R210).
  Turning the board before it is set down is staff's too, on World, Notice boards.

    K.placeBoard(hold, name, staff)  start placing a board; staff say why before it is set
    K.boardPlacer(stand)             the board being turned, or null; stand is { near, facing } as the server has it
    K.facing(degrees)                'south, 180 degrees', as a sign
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, placing = null, typed = {};
  var WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  // In the order they are read; the server takes them in its own (BOARD_FEE_KINDS).
  var FEES = [['notice', 'A notice'], ['job', 'A job'], ['haul', 'A haul'], ['letter', 'A letter'], ['parcel', 'A parcel']];
  var SENT = ['notice', 'job', 'letter', 'parcel', 'haul'];

  function round(d) { return ((Math.round(d) % 360) + 360) % 360; }
  function facing(d) { d = round(d); return WAYS[Math.round(d / 45) % 8] + ', ' + d + '\u00b0'; }
  function placeBoard(hold, where, staff) { placing = {hold: hold, where: where, rotation: 0, staff: staff}; K.draw(true); }
  function turn(by) { placing.rotation = round(placing.rotation + by); K.draw(true); }
  function stop() { placing = null; K.draw(true); }
  function setDown() {
    var p = placing;
    function send(reason) { placing = null; K.officeSay('/board move ' + p.hold + ' ' + p.rotation + (reason ? ' ' + reason : '')); K.draw(true); }
    if (p.staff) K.reasonAction('Set ' + p.where + '\u2019s board here', send);
    else send('');
  }

  /* The board from above, with the way its face looks. */
  function compass(way) {
    var NS = 'http://www.w3.org/2000/svg';
    function part(tag, to, look, words) {
      var e = document.createElementNS(NS, tag);
      Object.keys(look).forEach(function (k) { e.setAttribute(k, look[k]); });
      if (words) e.textContent = words;
      to.appendChild(e);
      return e;
    }
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('class', 'compass'); svg.setAttribute('aria-hidden', 'true');
    part('circle', svg, {cx: 100, cy: 100, r: 92, class: 'rim'});
    [['N', 100, 25], ['E', 180, 105], ['S', 100, 185], ['W', 20, 105]].forEach(function (c) { part('text', svg, {x: c[1], y: c[2], 'text-anchor': 'middle', 'font-size': 13}, c[0]); });
    var board = part('g', svg, {transform: 'rotate(' + round(way) + ' 100 100)'});
    part('rect', board, {x: 70, y: 92, width: 60, height: 12, rx: 2, fill: '#6b4a2a', stroke: '#2a1a0c'});
    part('rect', board, {x: 74, y: 104, width: 4, height: 10, fill: '#4a3018'}); part('rect', board, {x: 122, y: 104, width: 4, height: 10, fill: '#4a3018'});
    part('path', board, {d: 'M100 88 L100 40 M92 50 L100 38 L108 50', class: 'way'});
    return svg;
  }
  function key(button, name) { button.appendChild(el('kbd', '', name)); return button; }
  /* The one setting it down looks at its face, so the board looks back at them. */
  function boardPlacer(stand) {
    if (!placing) return null;
    var way = (stand && Number(stand.facing) || 0) + placing.rotation + 180;
    return K.box('card placer', [compass(way), K.box('col', [
      el('div', 'sheet-name head', K.cap(placing.where) + ' Board'),
      K.pairs([['Where', stand && stand.near || 'Where you stand'], ['Faces', K.cap(facing(way))]]),
      K.line(key(K.press('\u21ba A little ', function () { turn(-5); }), 'Z'), key(K.press('Turn around ', function () { turn(180); }), 'X'), key(K.press('A little \u21bb ', function () { turn(5); }), 'C')),
      K.line(key(K.press('Set it here ', setDown, 'primary'), 'Enter'), key(K.press('Stop ', stop), 'Esc'))])]);
  }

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
  function page(t) {
    var stand = (K.officePage() || {}).stand || {};
    K.show.apply(null, K.officeOf(t, 'boards').map(function (b) {
      var name = K.cap(b.where);
      return [K.officeHead(b.hold, name + ' board', 'Steward of ' + name), K.beside([
        K.heading('Where it stands'),
        K.pairs([['Now', [b.near, b.near ? ', facing ' : 'Facing ', facing(b.facing + 180)]], ['Moved', b.moved ? K.day(b.moved) + (b.movedBy ? ', ' + b.movedBy : '') : el('span', 'faint', 'Never')], ['You stand', stand.near || '']]),
        placing && placing.hold === b.hold ? boardPlacer(stand) : K.line(K.press('Move it here', function () { placeBoard(b.hold, name, false); }, 'primary'))
      ], fees(b))];
    }));
  }

  function gone() { placing = null; typed = {}; }
  K.css('#' + K.ID + ' .placer{display:flex;flex-direction:row;align-items:center;gap:18px}#' + K.ID + ' .placer>.col{flex:1;min-width:0;gap:8px}' +
    '#' + K.ID + ' .compass{flex:none;width:180px;height:180px}#' + K.ID + ' .compass .rim{fill:rgba(0,0,0,.25);stroke:var(--line)}#' + K.ID + ' .compass text{fill:var(--dim);font-family:var(--head)}' +
    '#' + K.ID + ' .compass .way{stroke:var(--acc);stroke-width:3;fill:none}');
  K.share({placeBoard: placeBoard, boardPlacer: boardPlacer, facing: facing});
  K.page({
    name: 'boards', views: {'office-board': page},
    left: gone, closed: gone,
    keydown: function (ev) {
      if (!placing || S.leaveChoice || ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].indexOf(ev.target.tagName) >= 0) return false;
      var by = {z: -5, x: 180, c: 5}[String(ev.key || '').toLowerCase()];
      if (by) turn(by);
      else if (ev.key === 'Enter' && (!ev.target || ev.target.tagName !== 'BUTTON')) setDown();
      else if (ev.key === 'Escape') stop();
      else return false;
      ev.preventDefault();
      return true;
    }
  });
})();
