'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Who is down: everybody down in the world now, and what staff do
  about it (#6409). And the length of the clock, on Staff, Rules, Death. The
  server keeps staff off their own down, and every press is in the staff log.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, net = K.net;

  K.staffPage('down', function (d, me) {
    var all = d.people || [], people = all.filter(function (p) { return K.fits(me.at.find, [p.name, p.pid, p.where, p.by]); });
    function buttons(p) {
      if (p.self) return el('span', 'faint', 'you: another staff member settles it');
      return [
        K.press('TP to them', function () { net('/goto #' + p.pid); }),
        p.held ? K.press('Let the clock run', function () { net('/downstaff run ' + p.pid); }) : K.press('Hold the clock', function () { net('/downstaff hold ' + p.pid); }),
        K.press('Stand up', function () { K.reasonAction('Stand ' + p.name + ' up', function (why) { net('/downstaff up ' + p.pid + ' ' + why); }); }, 'primary'),
        K.press('Wake now', function () { K.confirmChoice('Wake ' + p.name + ' at the temple', 'Cuts, bites and burns close. Breaks and diseases stay.', function () { net('/downstaff wake ' + p.pid); }); }, 'bad')
      ];
    }
    K.show(
      K.line(K.search('Find a name or place', me.at.find, function (words) { me.set({find: words}); }), null, K.stat('Down clock ' + K.clock((d.seconds || 0) * 1000)),
        K.tabOf('staff-down') ? K.press('Change on Rules, Death', function () { K.choose('staff-down'); }) : null),
      K.heading('Down now, ' + all.length),
      people.length ? K.table(['Who', 'Number', 'Where', 'Put down by', 'Wakes in', {end: true, words: ''}], people.map(function (p) {
        return [p.name, el('span', 'dim', p.pid), p.where, p.by && p.by !== 'the world' ? p.by : el('span', 'faint', 'the world'),
          p.held ? el('span', 'ok', 'held at ' + K.clock(p.left) + (p.heldBy ? ' by ' + p.heldBy : '')) : K.left(p.until, 'waking'), buttons(p)];
      })) : K.none(all.length ? 'Nobody by that' : 'Nobody is down'));
  });

  /* The clock for the next person to go down. Anybody down now keeps theirs. */
  function downClock(wrap, d) {
    var least = Number(d.leastSeconds) || 1, most = Number(d.mostSeconds) || 1800;
    function box(words, value, top) {
      var b = el('input');
      b.type = 'number'; b.min = '0'; b.max = String(top); b.step = '1'; b.value = String(value);
      b.setAttribute('aria-label', words);
      return b;
    }
    var minutes = box('Down clock minutes', Math.floor(d.seconds / 60), Math.floor(most / 60)), seconds = box('Down clock seconds', d.seconds % 60, 59);
    var save = K.press('Save', function () {
      var m = Number(minutes.value), s = Number(seconds.value), total = m * 60 + s;
      if (minutes.value === '' || seconds.value === '' || !Number.isInteger(m) || !Number.isInteger(s) || m < 0 || s < 0 || s > 59 || total < least || total > most) {
        S.status = 'From ' + K.clock(least * 1000) + ' to ' + K.clock(most * 1000) + ', with 0 to 59 seconds.'; S.statusKind = 'no'; K.drawFoot();
        return;
      }
      K.officeSay('/downstaff seconds ' + total);
    }, 'primary');
    minutes.onkeydown = seconds.onkeydown = function (ev) { if (ev.key === 'Enter') save.onclick(); };
    wrap.appendChild(K.sheet('Down clock', '', [K.line(minutes, el('span', 'dim', 'minutes'), seconds, el('span', 'dim', 'seconds'), save)]));
  }
  K.page({name: 'down', tools: {down: function (wrap, o) { downClock(wrap, o.down); }}});
})();
