'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Server, Roles: which staff role may do what. Owner, Co-Owner and the
  leads may always do all of it (staff-permissions.ts, roleAllows), so they are
  one column, Council, and only the other roles have switches.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  function page() { return S.view && S.view.roles; }
  var draft = K.settingsDraft('roles', page, function (revision, edits) {
    return '/menustaff roles ' + revision + ' ' + encodeURIComponent(JSON.stringify(edits.map(function (e) { return JSON.parse(e[0]).concat([e[1]]); })));
  }, true);

  function view() {
    var p = page();
    if (!p) return;
    draft.open();
    var council = p.roles.filter(function (r) { return r.council; }).map(function (r) { return r.name; }), roles = p.roles.filter(function (r) { return !r.council; });
    var first = council.length ? ['Council'] : [];
    function idOf(role, key) { return JSON.stringify([role, key]); }
    function kept(role, key) { return K.own(p.overrides[role], key) ? p.overrides[role][key] : null; }
    function set(role, key, value) { draft.set(idOf(role, key), value, kept(role, key)); }
    var copy = null, waiting = p.copy && p.copy.state === 'waiting';
    if (p.canCopy) {
      copy = K.button(waiting ? 'Check copy' : 'Copy to Main', function () {
        if (waiting) { K.net('/menustaff rolecopy status'); return; }
        K.confirmChoice('Copy to Main', 'Copy the saved Dev role permissions to Main? This changes Main staff access.', function () { K.net('/menustaff rolecopy ' + p.revision); });
      });
      copy.disabled = draft.locked() || Object.keys(draft.mine()).length > 0;
    }
    var grid = K.table(['Tab or tool'].concat(first, roles.map(function (r) { return r.name; })), p.fields.map(function (f) {
      return [f.label].concat(first.map(function () {
        var tick = el('span', 'ok', '\u2713'); tick.title = 'Always: ' + council.join(', '); return tick;
      }), roles.map(function (r) {
        var v = draft.value(idOf(r.name, f.key), kept(r.name, f.key)), on = v === null ? p.defaults[r.name][f.key] : v;
        var b = K.toggle(r.name + ', ' + f.label, on, function (now) { set(r.name, f.key, now); K.draw(true); });
        b.title = (v === null ? 'By default ' : 'Set to ') + (on ? 'allowed' : 'not allowed');
        b.disabled = draft.locked();
        return b;
      }));
    }));
    grid.className = 'role-grid'; grid.setAttribute('aria-label', 'Staff role permissions');
    K.show(draft.bar(null, function () {
      roles.forEach(function (r) { p.fields.forEach(function (f) { set(r.name, f.key, null); }); });
    }, copy), grid);
  }

  K.css('#' + K.ID + ' .role-grid th:not(:first-child),#' + K.ID + ' .role-grid td:not(:first-child){padding-left:4px;padding-right:4px;text-align:center}');
  K.page({
    name: 'roles', views: {'via:roles': view},
    data: function () { if (!page()) draft.forget(); },
    discard: function (key) { if (key === 'roles') draft.forget(); }
  });
})();
