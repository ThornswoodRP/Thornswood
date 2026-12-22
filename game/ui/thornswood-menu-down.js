'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules, Death: who is down now, and how long somebody stays down.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, drawFoot = K.drawFoot, officeSay = K.officeSay, officeButton = K.officeButton,
      officeRow = K.officeRow, clock = K.clock, reasonAction = K.reasonAction;

  /*
    WHO IS DOWN, FOR STAFF (#6409): everybody down in the world now, where,
    the time left or who holds the clock, and whether the world or a person
    put them down. Stand up, Wake now (asked twice) and Hold the clock or
    Let the clock run, never on yourself; and the downed minutes for the
    next person to go down, a setting the server keeps. Everything here is
    the server's, under officePage.down, and the server checks staff again
    on every line. left is counted here from when the view arrived (downAt).
  */
  var downClocks = [];
  function countDownClocks() {
    var now = Date.now();
    downClocks.forEach(function (c) { c.el.textContent = ' ' + clock(c.until - now) + ' left.'; });
  }
  if (typeof setInterval === 'function') setInterval(countDownClocks, 1000);

  function officeDown(wrap, d) {
    if(d.canProgression!==false){
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Who is down'));
    card.appendChild(el('div', 'desc', 'Everybody down in the world now. When a person put somebody down, their clock is ' +
      'when the question is asked: hold it while you ask, then stand them up or let the wake happen. Silence is the ' +
      'temple. Every press goes in the staff log with your name.'));
    var people = Array.isArray(d.people) ? d.people : [];
    if (!people.length) card.appendChild(el('div', 'inn', 'Nobody is down now.'));
    people.forEach(function (p) {
      var pid = Number(p.pid) || 0;
      var who = String(p.name || 'somebody');
      var extra = 'at ' + String(p.where || 'somewhere unknown') + ', put down by ' + String(p.by || 'the world') + '.';
      var buttons = [];
      if (!p.self) {
        if (Number.isFinite(d.seconds)) {
          var up = officeButton('Stand up', function () {
            reasonAction('Stand up ' + who, function (reason) { officeSay('/downstaff up ' + pid + ' ' + reason); });
            return '';
          });
          buttons.push(up);
        } else {
          buttons.push(officeButton('Stand up', '/downstaff up ' + pid, 'Press again to stand ' + who + ' up'));
        }
        buttons.push(officeButton('Wake now', '/downstaff wake ' + pid, 'Press again to wake ' + who + ' at the temple'));
        buttons.push(p.held ? officeButton('Let the clock run', '/downstaff run ' + pid)
                            : officeButton('Hold the clock', '/downstaff hold ' + pid));
      }
      var row = officeRow(card, who, extra, buttons);
      // The time left, or who holds the clock, beside the name, before the buttons.
      var said = row.children[0];
      if (p.held) {
        said.appendChild(el('span', 'dim', ' Clock held at ' + clock(Number(p.left) || 0) +
          (p.heldBy ? ' by ' + String(p.heldBy) : '') + '.'));
      } else {
        var left = el('span', 'dim', '');
        said.appendChild(left);
        downClocks.push({ el: left, until: (S.officeAt || Date.now()) + (Number(p.left) || 0) });
      }
      if (p.self) said.appendChild(el('span', 'dim', ' You: another staff member settles your down.'));
    });
    countDownClocks();
    wrap.appendChild(card);

    }
    if(d.canRules===false)return;
    var mc = el('div', 'card');
    if (Number.isFinite(d.seconds)) {
      var minSeconds = Number(d.leastSeconds) || 10, maxSeconds = Number(d.mostSeconds) || 1800;
      mc.appendChild(el('div', 'name', 'The downed clock'));
      mc.appendChild(el('div', 'desc', 'The next person to go down has ' + clock(d.seconds * 1000) +
        ' before waking. Anybody down now keeps their clock. Set between ' + clock(minSeconds * 1000) +
        ' and ' + clock(maxSeconds * 1000) + '.'));
      var minuteBox = document.createElement('input'), secondBox = document.createElement('input');
      minuteBox.type = secondBox.type = 'number';
      minuteBox.min = secondBox.min = '0'; minuteBox.max = String(Math.floor(maxSeconds / 60)); secondBox.max = '59';
      minuteBox.step = secondBox.step = '1';
      minuteBox.value = String(Math.floor(d.seconds / 60)); secondBox.value = String(d.seconds % 60);
      minuteBox.setAttribute('aria-label', 'Downed minutes'); secondBox.setAttribute('aria-label', 'Downed seconds');
      var save = officeButton('Set', function () {
        var m = Number(minuteBox.value), sec = Number(secondBox.value), total = m * 60 + sec;
        if (minuteBox.value === '' || secondBox.value === '' || !Number.isInteger(m) || m < 0 ||
            !Number.isInteger(sec) || sec < 0 || sec > 59 || total < minSeconds || total > maxSeconds) {
          S.status = 'Enter a time between ' + clock(minSeconds * 1000) + ' and ' + clock(maxSeconds * 1000) + ', with seconds from 0 to 59.';
          S.statusKind = 'no'; drawFoot(); return '';
        }
        return '/downstaff seconds ' + total;
      });
      minuteBox.onkeydown = secondBox.onkeydown = function (ev) { if (ev && ev.key === 'Enter') save.onclick(ev); };
      var minuteLabel = el('label', '', 'Minutes '); minuteLabel.appendChild(minuteBox);
      var secondLabel = el('label', '', 'Seconds '); secondLabel.appendChild(secondBox);
      officeRow(mc, '', '', [minuteLabel, secondLabel, save]);
      wrap.appendChild(mc);
      return;
    }
    var least = Number(d.least) || 1, most = Number(d.most) || 30;
    mc.appendChild(el('div', 'name', 'The downed clock'));
    mc.appendChild(el('div', 'desc', 'Somebody who goes down has ' + (Number(d.minutes) || 0) +
      (Number(d.minutes) === 1 ? ' minute' : ' minutes') + ' before they wake at the temple. A change here is for the ' +
      'next person to go down; anybody down now keeps their clock. The server keeps it, with no release. ' +
      least + ' to ' + most + ' minutes.'));
    var mins = document.createElement('input');
    mins.setAttribute('aria-label', 'Downed minutes');
    mins.placeholder = 'minutes';
    var setMins = officeButton('Set', function () {
      var n = Number(String(mins.value || '').trim());
      if (!(n >= least && n <= most) || Math.floor(n) !== n) {
        S.status = 'The downed clock is a whole number of minutes from ' + least + ' to ' + most + '.'; S.statusKind = 'no';
        drawFoot();
        return '';
      }
      return '/downstaff minutes ' + n;
    });
    mins.onkeydown = function (ev) { if (ev && ev.key === 'Enter') setMins.onclick(ev); };
    officeRow(mc, '', '', [mins, setMins]);
    wrap.appendChild(mc);
  }

  K.share({officeDown: officeDown});
  K.page({
    name: 'down', tools: {down: function (wrap, o) { officeDown(wrap, o.down); }},
    unmount: function () { downClocks = []; }
  });
})();
