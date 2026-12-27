'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules, Combat, Whole server: the combat numbers everybody shares.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var KEY = 'combat-rules';

  function page() { return S.view && S.view.combatRules; }
  var draft = K.settingsDraft(KEY, page, function (revision, edits) {
    var out = {}, bad = edits.some(function (e) {
      var n = out[e[0]] = Number(e[1]);
      return !String(e[1]).trim() || !isFinite(n) || n < 0 || n > 1000;
    });
    if (bad) { K.settingsTold('A percentage is from 0 to 1000.', 'no'); return ''; }
    return '/menustaff combatrules ' + revision + ' ' + encodeURIComponent(JSON.stringify(out));
  });
  function view() {
    if (!page()) return;
    draft.open();
    var fields = page().fields;
    K.show(
      draft.bar(null, function () { fields.forEach(function (f) { draft.set(f.key, String(f.def), String(f.value)); }); }),
      K.ruleSubnav(KEY),
      K.heading('Whole server'),
      K.table(['', '', '', '', {end: true}], fields.map(function (f) {
        var box = K.el('input', 'num');
        box.type = 'number'; box.min = '0'; box.max = '1000'; box.step = '0.1';
        box.value = draft.value(f.key, String(f.value));
        box.setAttribute('aria-label', f.label + ', percent'); box.disabled = draft.locked();
        box.oninput = function () { draft.set(f.key, box.value, String(f.value)); };
        return [f.label, box, K.el('span', 'dim', '%'), K.el('span', 'faint', 'default ' + f.def), K.el('span', 'mk live', 'Live')];
      })));
  }

  K.page({
    name: 'combat', views: {'via:combatRules': view},
    data: function () { if (!page()) draft.forget(); },
    discard: function (key) { if (key === KEY) draft.forget(); }
  });
})();
