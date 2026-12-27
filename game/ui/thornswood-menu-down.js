'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Who is down: everybody down in the world now, and what staff do
  about it (#6409). And the length of the clock, on Staff, Rules, Death. The
  server keeps staff off their own down, and every press is in the staff log.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, net = K.net, typed = null;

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
  function clockView(o) {
    var d = o.down, least = d.leastSeconds, most = d.mostSeconds, now = K.clock(d.seconds * 1000);
    var box = el('input', 'num');
    box.value = typed === null ? now : typed; box.setAttribute('aria-label', 'Down before waking, minutes and seconds');
    box.oninput = function () { typed = box.value; };
    function save() {
      var m = /^(\d{1,3}):([0-5]\d)$/.exec(box.value.trim()), total = m ? Number(m[1]) * 60 + Number(m[2]) : -1;
      if (total < least || total > most) { K.settingsTold('From ' + K.clock(least * 1000) + ' to ' + K.clock(most * 1000) + ', as minutes:seconds.', 'no'); return; }
      typed = null;
      K.officeSay('/downstaff seconds ' + total);
    }
    box.onkeydown = function (ev) { if (ev.key === 'Enter') save(); };
    K.show(K.line(null, K.press('Save', save, 'primary')),
      K.beside([K.heading('Going down'), K.table(['', '', '', {end: true}], [['Down before waking', box, el('span', 'dim', 'minutes:seconds'), el('span', 'mk live', 'Live')]])], []));
  }
  K.page({name: 'down', tools: {down: clockView}, left: function () { typed = null; }});
})();
