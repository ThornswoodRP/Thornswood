'use strict';
/*
  Who the things put in a hold's drop box are for (#2298, #10249).

  The box itself opens in Skyrim's own window (Patrick, 24 December: any
  storage at all opens in the normal Skyrim menu). That window has nowhere to
  write a name, and the steward has to know whose a thing is to hand it out.
  So when somebody closes it with things put in, the server answers on
  thornswoodBoxAsk and this small sheet asks.

  THE CONTRACT with thornswood-front.js, the same shape the ride panel uses:

    window.thornswoodBox = { open, close, isOpen, setData }
    page -> plugin  'box:ready' | 'box:opened' | 'box:closed'
    page -> server  '/dropbox for <name>' and '/dropbox keep', through
                    window.thornswoodNet.say; nobody is told to type them
                    (Patrick, 4 Oct: no chat commands for what people do).

  Nothing has left the pack while this is up. Closing it any way but Leave
  them keeps everything.
*/
(function () {
  if (window.thornswoodBox) { return; }

  var K = window.thornswoodKit, esc = K.esc;
  var ID = 'ts-box';
  var data = null;
  var shown = false;
  var sent = false;
  var root = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'box:' + what); }
    catch (e) { /* no game behind the page: a harness or a picture of it */ }
  }
  function send(line) {
    try { window.thornswoodNet.say(line); } catch (e) { /* no game behind the page: a harness or a picture of it */ }
  }
  function nameBox() { return root.querySelector('#' + ID + '-name'); }

  function build() {
    if (root) { return; }
    // A question, so it is as tall as its words, and its buttons stand clear of the gem.
    root = K.mount(ID, 'Who is it for?', K.css(ID) + '\n#' + ID + ' .panel{width:calc(460px*var(--wide,1)*var(--big,1))}' +
      '\n#' + ID + ' .in{width:100%}\n#' + ID + ' .pf{padding-bottom:26px}', close);
    root.querySelector('#' + ID + '-acts').innerHTML = '<button class="btn main" type="button" data-do="leave">Leave them</button>';
    root.querySelector('#' + ID + '-close').textContent = 'Keep them';
    root.querySelector('[data-do="leave"]').onclick = leave;
  }

  function draw() {
    var things = data.things || [];
    var fee = Number(data.fee) || 0;
    root.querySelector('#' + ID + '-sub').textContent = data.where || '';
    root.querySelector('#' + ID + '-body').innerHTML =
      '<table><tbody>' + things.map(function (t) {
        return '<tr><td class="bright">' + esc(t.what) + '</td><td class="r nums">' + (Number(t.count) || 1) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<label class="lbl" for="' + ID + '-name">Their name</label>' +
      '<input class="in" id="' + ID + '-name" type="text" aria-label="Their name" maxlength="60" autocomplete="off">' +
      '<div class="dim">' + (fee ? 'It costs ' + fee + ' gold. ' : '') +
      'They, or the steward, can take it out of the box.</div>';
    root.querySelector('#' + ID + '-acts button').disabled = true;
    nameBox().oninput = function () {
      root.querySelector('#' + ID + '-acts button').disabled = !nameBox().value.trim();
    };
  }

  function leave() {
    var name = nameBox().value.trim().replace(/\s+/g, ' ');
    if (!name || sent) { return; }
    // One press, one name. The server's answer takes the sheet down, or asks again.
    sent = true;
    send('/dropbox for ' + name);
  }

  function open() {
    if (shown) { return; }
    build();
    draw();
    root.className = 'on';
    shown = true;
    tell('opened');
    // The first control is the name, so it takes the keyboard.
    if (window.thornswoodDialog) { window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('#' + ID + '-title')); }
  }
  function hide() {
    if (!shown) { return; }
    shown = false;
    root.className = '';
    tell('closed');
  }
  // Escape, the cross, Keep them, and walking away from the box.
  function close() {
    if (!shown) { return; }
    hide();
    send('/dropbox keep');
  }

  document.addEventListener('keydown', function (ev) {
    if (!shown) { return; }
    if (ev.key === 'Escape') { close(); return; }
    if (ev.key === 'Enter' && ev.target === nameBox() && !ev.repeat) { ev.preventDefault(); leave(); }
  });

  window.thornswoodBox = {
    open: function () { if (data) { open(); } },
    close: close,
    isOpen: function () { return shown; },
    setData: function (d) {
      if (!d || !d.open) { data = null; hide(); return; }
      var same = JSON.stringify(d) === JSON.stringify(data);
      data = d;
      sent = false;
      if (shown && !same) { draw(); }
      open();
    }
  };

  tell('ready');
})();
