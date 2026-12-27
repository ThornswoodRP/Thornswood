'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Economy, Trading company: the company's terms (#512, #2695). Staff
  propose new ones and confirm them; a haul already posted keeps the terms it
  was posted under. Everything here is the server's, under officePage.company,
  and it checks staff again on every line.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, typed = {};

  function words(f, value) { return f.kind === 'percent' ? value + '%' : f.kind === 'choice' ? String(value) : K.number(value) + ' gold'; }
  function view(o) {
    var c = o.company, fields = c.fields || [], p = c.pending;
    function value(f) { return K.own(typed, f.key) ? typed[f.key] : String(f.value); }
    function set(f, v) { if (v === String(f.value)) delete typed[f.key]; else typed[f.key] = v; }
    function field(f) {
      if (f.kind === 'choice') return K.pickList(f.label, f.choices.map(function (x) { return [String(x), String(x)]; }), value(f), function (v) { set(f, v); K.draw(true); });
      var b = el('input', 'num');
      b.value = value(f); b.inputMode = 'numeric'; b.setAttribute('aria-label', f.label);
      b.oninput = function () { set(f, b.value.trim()); };
      return [b, el('span', 'dim', f.kind === 'percent' ? ' %' : ' gold')];
    }
    function propose() {
      var changed = fields.filter(function (f) { return K.own(typed, f.key); });
      var bad = changed.filter(function (f) { return f.kind !== 'choice' && !/^\d+$/.test(typed[f.key]); })[0];
      if (bad) { K.settingsTold(bad.label + ' is a whole number.', 'no'); return; }
      if (!changed.length) { K.settingsTold('Change a term first. Those are the terms in force.', 'no'); return; }
      K.officeSay('/companyterms propose ' + changed.map(function (f) { return f.key + '=' + typed[f.key]; }).join(' '));
      typed = {};
    }
    function changes(list) {
      return list.map(function (ch) {
        var f = fields.filter(function (x) { return x.key === ch.term; })[0] || {};
        return el('div', '', (ch.label || f.label || ch.term) + ' ' + words(f, ch.from) + ' to ' + words(f, ch.to));
      });
    }
    K.show(
      K.line(el('span', 'dim', 'Free Skyrim Trading Company'), null, K.button('Propose', propose)),
      K.beside([K.heading('Terms'), K.table(['', 'Now', 'Proposed'], fields.map(function (f) { return [f.label, words(f, f.value), field(f)]; }))], [
        p ? K.sheet('Waiting', 'proposed' + (p.by ? ' by ' + p.by : '') + ', ' + K.day(p.at), [
          K.pairs([['Change', changes(p.changes)], ['Open hauls', p.openHaulsKeepTerms ? p.openHaulsKeepTerms + ' keep the old terms' : 'none']]),
          K.line(K.press('Confirm', function () { K.confirmChoice('Change the company\'s terms', 'They count for every haul posted from now on.', function () { K.officeSay('/companyterms confirm ' + p.at); }); }),
            K.press('Drop', function () { K.officeSay('/companyterms drop ' + p.at); }, 'bad'))
        ]) : K.sheet('Waiting', '', [K.none('Nothing is proposed')]),
        K.heading('Changes'),
        K.table(['When', 'Change'], (c.history || []).map(function (h) { return [K.day(h.at), changes(h.changes)]; }).concat([[el('span', 'dim', 'From the start'), 'The terms the company came with']]))
      ]));
  }

  K.page({name: 'company', tools: {company: view}, closed: function () { typed = {}; }});
})();
