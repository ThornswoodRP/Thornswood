'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  STAFF'S FRONT PAGE, AND THE LIST BESIDE EVERY STAFF PAGE (Patrick, 27 Dec
  2026: both). Staff opens on a page with all of theirs on it, a box for each
  section. A page picked there, or gone to from anywhere else, has the sections
  down its left, the open one with its pages, and the way back on top. They
  stand in the section row's place, so the row of sections and the row of pages
  the other groups have are not drawn over a staff page.

    K.staffNav(host, list, choose)  the list, into the section row; list is the
                                    tabs of the Staff group. Nothing on the
                                    front page itself.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state, el = K.el;
  var FRONT = 'staff-pages';

  /* The sections, each with its pages; pages of one family are one of them, under the family's name. */
  function sections(list) {
    var out = [];
    list.forEach(function (t) {
      if (t.key === FRONT) return;
      var at = out.filter(function (s) { return s.name === t.section; })[0], family = K.ruleFamily(t.key);
      if (!at) out.push(at = {name: t.section, pages: []});
      if (family && at.pages.some(function (p) { return p.family === family; })) return;
      at.pages.push({key: t.key, label: family || t.label, family: family, later: !t.ready && !family});
    });
    return out;
  }
  function named(node, section) {
    return window.thornswoodIcons.into(node, section);
  }
  function pageButton(host, p, choose) {
    var on = p.family ? K.ruleFamily(S.tab) === p.family : S.tab === p.key;
    var b = K.navButton(host, p.label, on, 'data-tab', function () { if (!on) choose(p.key); });
    b.setAttribute('data-tab', p.key);
    named(b, p.key);
    if (p.later) b.appendChild(el('span', 'later', 'later'));
  }
  function staffNav(host, list, choose) {
    if (S.tab === FRONT || !list.some(function (t) { return t.key === FRONT; })) return false;
    var here = K.tabOf(S.tab).section;
    K.navButton(host, '\u2039 All Staff Pages', false, 'data-tab', function () { choose(FRONT); }).setAttribute('data-tab', FRONT);
    sections(list).forEach(function (s) {
      var open = s.name === here;
      named(K.navButton(host, s.name, false, 'data-section', function () { if (!open) choose(s.pages[0].key); }), s.name).setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) s.pages.forEach(function (p) { pageButton(host, p, choose); });
    });
    return true;
  }
  function front() {
    var d = el('div', 'staff-front');
    sections(K.tabs().filter(function (t) { return t.group === 'Staff'; })).forEach(function (s) {
      var box = el('div', 'card'), pages = el('div', 'staff-front-pages');
      box.appendChild(named(el('h3', '', s.name), s.name));
      s.pages.forEach(function (p) { pageButton(pages, p, K.choose); });
      box.appendChild(pages); d.appendChild(box);
    });
    K.show(d);
  }

  K.css([
    '.staff-front{display:grid;grid-template-columns:repeat(auto-fit,minmax(max(min(300px,100%),30%),1fr));gap:14px}',
    '.staff-front .card{padding:14px 16px}',
    '.staff-front h3{display:flex;align-items:center;gap:10px;margin:0 0 6px;font:max(12px,calc(var(--size) + 6px)) var(--head);color:var(--bright)}',
    '.staff-front h3 .menu-icon{display:block;order:-1}',
    '.staff-front h3 svg{width:24px;height:24px}',
    '.staff-front-pages{display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:2px 10px}',
    '.staff-front-pages button .menu-icon,.panel.beside-list .section-nav button .menu-icon{display:block;flex:none;order:-1}',
    '.staff-front-pages button{display:flex;align-items:center;gap:9px;margin:0 0 0 -10px;padding:5px 10px;border:1px solid transparent;border-radius:var(--round);background:none;color:var(--text);font:var(--size) var(--font);text-align:left;cursor:pointer}',
    '.staff-front-pages button:hover,.panel.beside-list .section-nav button:hover{border-color:var(--edge);color:var(--bright)}',
    // The panel's rows stay as they are, with the list beside the page in the page's own.
    '.panel.beside-list{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto auto;column-gap:20px}',
    // What is laid over the panel (its thorns, the status line) is placed by the panel's edges, not by its rows.
    '.panel.beside-list>h2,.panel.beside-list>.group-nav,.panel.beside-list>.menu-foot{grid-column:1/-1}',
    '.panel.beside-list>.body{grid-area:3/2}',
    '.panel.beside-list .section-nav{grid-area:3/1;flex-flow:column nowrap;gap:1px;box-sizing:border-box;width:max(200px,calc(var(--size)*16));padding:12px 14px 12px 0;border-right:1px solid var(--rowline);border-bottom:0;overflow:hidden auto}',
    '.panel.beside-list .section-nav button{display:flex;align-items:center;gap:8px;flex:none;padding:5px 12px 5px 24px;border-radius:var(--round);text-align:left;overflow:hidden;text-overflow:ellipsis}',
    '.panel.beside-list .section-nav button[data-section]{display:flex;align-items:center;gap:9px;padding:8px 10px;color:var(--bright);font:max(12px,calc(var(--size) + 2px)) var(--head)}',
    '.panel.beside-list .section-nav button[data-tab="' + FRONT + '"]{margin-bottom:6px;padding-left:12px;border-color:var(--btnline);background:var(--btn);color:var(--bright)}',
    '.staff-front-pages svg,.panel.beside-list .section-nav button[data-tab] svg{width:17px;height:17px}'
  ].map(function (r) { return r.split('{')[0].split(',').map(function (one) { return '#' + K.ID + ' ' + one; }).join(',') + r.slice(r.indexOf('{')); }).join('\n'));
  K.share({STAFF_FRONT: FRONT, staffNav: staffNav});
  K.page({name: 'staff-front', views: {'from:staff-front': front}});
})();
