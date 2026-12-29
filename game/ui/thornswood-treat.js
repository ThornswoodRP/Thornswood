'use strict';
/*
  The treatment panel (#1383). Opened two ways: from the inventory, where a
  key shows while you have a wound somebody could tend, and from the look
  prompt, where the same row shows on somebody else who has one. Either key
  asks the server, which answers with what is on this page.

  THE CONTRACT with thornswood-front.js and the server, the shape the repair
  panel uses:

    window.thornswoodTreat = { open, close, isOpen, setData }
    page -> plugin  'treat:ready' | 'treat:opened' | 'treat:closed'
    page -> server  '/treat <me or their form id> <up|giveup|cloth|bandage|
                    splint|poultice|remedy|set>', through
                    window.thornswoodNet.say, the one line a button sends

  SOMEBODY DOWN (#7705). The server opens your own panel when you go down,
  with Give up on it and down.left, the time until the wake, which this
  page counts down. Help up is on somebody else's panel while they are
  down. A view with close set shuts the panel: the down it was opened for is
  over. While staff hold the clock to ask what happens (#6409), down.held is
  set, with heldBy, and the clock stands still and says who holds it.

  A view with refresh set is the same panel drawn again, because something on
  that person changed or because this page asked with /treat <whose> refresh:
  a time on it ran out, or you are bleeding, which it asks every 5 seconds.
  It is passed by when the panel is shut or shows somebody else.

  The server owns the wounds, the pack and every rule (docs/systems/injury.md,
  plan() in the injury and disease block of game/gamemode.js). This page only
  draws the rows it worked out and sends one back. Nobody is told to type that
  line: no chat commands for what people do (Patrick, 4 October). setData with
  open set opens the panel; every later one redraws it.
*/
(function () {
  if (window.thornswoodTreat) { return; }

  var ID = 'ts-treat';
  var data = null;
  var shown = false;
  var root = null;
  // armed: the button pressed once and waiting for the second press.
  var armed = '', stop = null, bleeder = 0, beats = 0, drawnAt = 0;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'treat:' + what); }
    catch (e) { }
  }

  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        window.thornswoodNet.say(line);
        return true;
      }
    } catch (e) { }
    return false;
  }

  var K = window.thornswoodKit, esc = K.esc;
  // How often a bleeding person's health is asked for again, in seconds.
  var ASK_S = 5;

  // The look is thornswood-kit.js's; these are the few things only this panel has.
  var CSS = K.css(ID, 820) + '\n' + [
    '#' + ID + ' .down{display:flex;align-items:center;gap:16px;border:1px solid var(--badline);background:var(--badsoft);border-radius:8px;padding:12px 16px}',
    '#' + ID + ' .down .clock{font:calc(var(--size,15px) + 20px)/1.2 var(--head);color:var(--bad);min-width:90px}',
    '#' + ID + ' tr.u3 td:first-child{box-shadow:inset 4px 0 0 #d0553a}',
    '#' + ID + ' tr.u2 td:first-child{box-shadow:inset 4px 0 0 #d9a441}',
    '#' + ID + ' tr.u1 td:first-child{box-shadow:inset 4px 0 0 #7fa86a}',
    '#' + ID + ' .s3{color:var(--bad)}', '#' + ID + ' .s2{color:var(--acc)}', '#' + ID + ' .s1{color:var(--ok)}'
  ].join('\n');

  function build() {
    if (!root) { root = K.mount(ID, 'Your Wounds', CSS, close); }
  }

  // What a row's button says: what doing it is called.
  var VERB = { cloth: 'Tear Cloth', bandage: 'Bandage', splint: 'Splint', poultice: 'Apply', remedy: 'Give', set: 'Set' };

  function ask() { net('/treat ' + ((data && data.target) || 'me') + ' refresh'); }

  /* Your health while you bleed: the server's figure, less the bleed since it came. */
  function healthNow() {
    var h = data && data.health;
    return h ? Math.max(0, Math.round(h.now - h.rate * (Date.now() - drawnAt) / 1000)) : 0;
  }
  function bleed() {
    if (!root || !data || !data.health) { return; }
    var tags = root.querySelectorAll('[data-health]');
    for (var i = 0; i < tags.length; i++) { tags[i].textContent = 'Health ' + healthNow(); }
    if (++beats >= ASK_S) { beats = 0; ask(); }
  }

  function left(row, ms, shape) { return ms == null ? '' : ' ' + K.until(ms, shape || 'ms'); }
  function rowsOf(list, cells, span) {
    return list.length ? list.map(cells).join('') : '<tr><td colspan="' + span + '" class="dim">None</td></tr>';
  }

  function draw() {
    if (!root) { return; }
    var d = data || {};
    var who = d.who ? String(d.who) : '';
    var wounds = d.wounds || [], ills = d.illnesses || [];
    root.querySelector('#' + ID + '-title').textContent = who || (d.down ? (d.down.ko ? 'You Are Knocked Out' : 'You Are Down') : 'Your Wounds');
    root.querySelector('#' + ID + '-sub').textContent = who ? 'Within reach' : (d.down ? '' : 'From your pack');
    var out = '';
    if (d.down) {
      var words = d.down.held ? 'Held by staff' + (d.down.heldBy ? ' (' + d.down.heldBy + ')' : '')
                              : d.down.ko ? (who ? 'Until ' + who + ' gets up' : 'Until you get up')
                              : d.down.ends ? 'Until ' + (who || 'your character') + ' dies for good'
                              : d.down.rises ? (who ? 'Until ' + who + ' rises' : 'Until you rise') + ' as one of the dead'
                              : (who ? 'Until ' + who + ' wakes' : 'Until you wake') + ' at the temple';
      out += '<div class="down"><span class="clock">' + (d.down.held ? K.time(d.down.left, 'ms') : K.until(d.down.left, 'ms')) + '</span>' +
        '<span class="sp">' + esc(words) + '</span>' +
        (who ? '<button type="button" class="btn main" data-focus-key="up" data-do="up">Help Up</button>'
             : d.down.ko ? '' : '<button type="button" class="btn bad" data-focus-key="giveup" data-do="giveup">' + (armed === 'giveup' ? 'Press Again to Give Up' : 'Give Up') + '</button>') + '</div>';
    }
    if (d.note) { out += '<div class="said" role="status">' + esc(d.note) + '</div>'; }

    out += '<div><h3>Wounds</h3><table><thead><tr><th>Wound</th><th>Where</th><th>State</th><th class="r">Fever chance</th></tr></thead><tbody>' +
      rowsOf(wounds, function (w) {
        return '<tr class="u' + Number(w.urgency) + '"><td>' + esc(w.kind) +
          (w.bleeds && d.health ? ' <span class="tag nums" data-health="">Health ' + healthNow() + '</span>' : '') + '</td><td>' + esc(w.where) + '</td>' +
          '<td class="s' + Number(w.urgency) + '">' + esc(w.state) + left(w, w.left, w.shape) + '</td><td class="r">' +
          (w.fever == null ? '' : Number(w.fever) + '%') + (w.bite == null ? '' : ' <span class="tag">Bite sickness ' + Number(w.bite) + '%</span>') + '</td></tr>';
      }, 4) + '</tbody></table></div>';

    out += '<div><h3>Illness</h3><table><thead><tr><th>Disease</th><th>Stage</th><th class="r">Clears</th></tr></thead><tbody>' +
      rowsOf(ills, function (ill) {
        return '<tr><td>' + esc(ill.name) + '</td><td class="' + ({ bad: 's3', ill: 's2' }[ill.kind] || '') + '">' + esc(ill.stage) + left(ill, ill.left) + '</td>' +
          '<td class="r dim">' + esc(ill.clears) + left(ill, ill.clearsLeft, 'hms') + '</td></tr>';
      }, 3) + '</tbody></table></div>';

    out += '<div><h3>Treat</h3><table><thead><tr><th>Treatment</th><th class="r">Carried</th><th></th></tr></thead><tbody>';
    (d.rows || []).forEach(function (row, i) {
      out += '<tr data-row-key="' + esc(row.id) + '"><td>' + esc(row.name) + '</td><td class="r">' +
        (Number(row.count) >= 0 ? esc(row.count) : '<span class="faint">No item</span>') + '</td><td class="r">' +
        (row.can ? '<button type="button" class="btn small main" data-focus-key="do" data-do="' + esc(row.id) + '">' +
          (armed === row.id ? 'Press again: ' + VERB[row.id].toLowerCase() + ' it' : VERB[row.id] || 'Do it') + '</button>'
                 : '<span class="faint">' + esc(row.why) + '</span>') + '</td></tr>';
    });
    if (!(d.rows || []).length) { out += '<tr><td colspan="3" class="dim">' + (d.down ? 'Nothing while down' : 'None') + '</td></tr>'; }
    out += '</tbody></table></div>';

    var body = root.querySelector('#' + ID + '-body');
    if (window.thornswoodDialog) { window.thornswoodDialog.patch(body, out, String(d.target || 'me')); }
    else { body.innerHTML = out; }
    root.querySelector('#' + ID + '-count').textContent = wounds.length + (wounds.length === 1 ? ' wound, ' : ' wounds, ') +
      ills.length + (ills.length === 1 ? ' illness' : ' illnesses');
    var buttons = body.querySelectorAll('button[data-do]');
    for (var b = 0; b < buttons.length; b++) { buttons[b].disabled = false; buttons[b].onclick = onDo; }
  }

  // Giving up and setting a bone are pressed twice: neither is taken back.
  function onDo() {
    var id = this.getAttribute('data-do');
    if (!data || !id) { return; }
    if ((id === 'giveup' || id === 'set') && armed !== id) { armed = id; draw(); return; }
    armed = '';
    this.disabled = true;
    net('/treat ' + (data.target || 'me') + ' ' + id);
  }

  function open() {
    build();
    draw();
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    stop = K.live(root, ask);
    beats = 0;
    bleeder = setInterval(bleed, 1000);
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }

  function close() {
    armed = '';
    if (!shown) { return; }
    shown = false;
    if (stop) { stop(); stop = null; }
    clearInterval(bleeder);
    if (root) { root.className = ''; }
    tell('closed');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); }
  });

  window.thornswoodTreat = {
    open: open,
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      if (d && d.close) { close(); return; }
      var same = !!(data && d && data.target === d.target);
      if (d && d.refresh) {
        if (!shown || !same) { return; }
        // What the last press said stays up while the panel is drawn again.
        d.note = d.note || data.note;
        if (armed === 'giveup' && !d.down) { armed = ''; }
      } else { armed = ''; }
      data = d || null;
      drawnAt = Date.now();
      if (data && data.open) { open(); return; }
      if (shown) { draw(); }
    }
  };

  tell('ready');
})();
