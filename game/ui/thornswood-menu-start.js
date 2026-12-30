'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, First steps: a new character's first hour, step by step, until the last
  is done or it is put away. Settings, Look brings it back.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  function view() {
    var data = S.character.firstSteps, steps = data.steps || [], cook = data.cook;
    var done = steps.filter(function (s) { return s.done; }).length;
    var count = el('span', 'big count', done);
    count.appendChild(el('span', 'dim', ' of ' + steps.length + ' done'));
    K.show(
      K.line(count, K.meter(steps.length ? 100 * done / steps.length : 0), data.town ? K.stat(data.town) : '', null,
        cook ? K.press('Mark the Cook on my map', function () { K.mark({title: 'The Cook', cell: cook.cell, pos: cook.position, map: cook.map}, 'map'); }) : '',
        K.press('Put this away', function () { K.net('/pick firststeps hide'); })),
      K.box('steps', K.table(['', 'Step', 'What to do', {end: true}], steps.map(function (s, i) {
        return [i + 1, K.box('bright nobreak', s.name, 'span'), K.box('dim', s.text, 'span'), el('span', s.done ? 'ok' : 'faint', s.done ? 'Done' : 'To do')];
      }))));
  }

  K.css('#ts-menu .big.count{font-size:calc(var(--size,15px) + 6px)}#ts-menu .big.count .dim{font:max(12px,calc(var(--size) + 1px)) var(--font)}#ts-menu .bright{color:var(--bright)}#ts-menu .nobreak{white-space:nowrap}#ts-menu .steps td:first-child,#ts-menu .steps td:nth-child(2){width:1%}');
  K.page({
    name: 'first steps', views: {'from:start': view},
    drawnFrom: function (t) { return t.source === 'start' ? {data: S.character.firstSteps} : null; }
  });
})();
