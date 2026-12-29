'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, The College (#10546): who the Archmage is, the five Master Wizards,
  the members, the halls and the lessons open in them. The Archmage names and
  invites; a member reads. The server's half is game/gamemode/college-office.ts,
  and what it shares with every group's page is thornswood-menu-group.js.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state, G = K.groups;
  var el = K.el, cap = K.cap, add = G.add, button = G.button, bar = G.bar, table = G.table, form = G.form;

  function hall(name) { return cap(String(name).replace(/^the /, '')); }
  function known(p) { return p.name + ', ' + p.pid; }

  /* Somebody out of a list: two of one name are told apart by their number. */
  function pick(list, label, words, go) {
    var who = document.createElement('select');
    who.className = 'g-in'; who.setAttribute('aria-label', label); who.setAttribute('data-field', 'who');
    list.forEach(function (p) { var o = el('option', '', known(p)); o.value = String(p.pid); who.appendChild(o); });
    return bar(who, button(words, 'main', function () { go(Number(who.value)); }));
  }

  function wizards(row) {
    var f = form(row, 'wizard');
    return table(['School', 'Master Wizard', ''], row.schools.map(function (s) {
      var tools = [];
      if (row.names && row.people.length) {
        tools.push(button(s.pid ? 'Change' : 'Name', 'small', function () { f.school = f.school === s.school ? '' : s.school; G.redraw(); }));
      }
      if (row.names && s.pid) {
        tools.push(button('Remove', 'small bad', function () {
          K.confirmChoice('Remove ' + s.name, 'They are no longer Master Wizard of ' + cap(s.school) + '.', function () { G.send('unwizard', row, s.school); });
        }));
      }
      return [cap(s.school), s.pid ? s.name : el('span', 'g-faint', 'Empty'), tools];
    }));
  }
  function members(row) {
    return table(['Member', 'Number', 'Here', ''], row.people.map(function (p) {
      return [p.name, String(p.pid), p.on ? el('span', 'g-ok', 'Yes') : el('span', 'g-faint', 'No'), row.names ? button('Remove', 'small bad', function () {
        K.confirmChoice('Remove ' + p.name, 'The College\'s halls no longer open to them.', function () { G.send('remove', row, p.pid); });
      }) : ''];
    }));
  }

  function draw(row) {
    var f = form(row, 'wizard'), left = el('div'), right = el('div');
    G.head(row, row.member ? button('Leave the College', 'bad', function () {
      K.confirmChoice('Leave the College', 'Its halls no longer open to you.', function () { G.send('leave', row); });
    }) : null);
    add(left, G.kv([['Archmage', row.archmage || el('span', 'g-faint', 'Nobody holds the Hall of the Elements')]]), G.heading('Master Wizards'), wizards(row));
    if (row.names && f.school && row.people.length) {
      left.appendChild(add(el('div', 'g-form'), el('span', 'g-dim', 'Master Wizard of ' + cap(f.school)),
        pick(row.people, 'Master Wizard of ' + cap(f.school), 'Name them', function (pid) { G.send('wizard', row, f.school, pid); G.shut(row, 'wizard'); G.redraw(); })));
    }
    add(left, G.heading('Members'), row.people.length ? members(row) : G.none('None'));
    if (row.names) {
      add(left, G.heading('Invite somebody beside you'), row.near.length
        ? pick(row.near, 'Invite somebody beside you', 'Invite', function (pid) { G.send('invite', row, pid); }) : G.none('Nobody is beside you'));
    }
    add(right, G.heading('Halls'), table(['Hall', 'Opens to members'], row.halls.map(function (h) {
      return [hall(h.name), !h.held ? el('span', 'g-faint', 'Nobody holds it') : h.ours ? el('span', 'g-ok', 'Yes') : el('span', 'g-faint', 'No, somebody else holds it')];
    })), G.heading('Lessons'), row.lessons.length ? table(['Hall', 'School', 'Master', 'There'], row.lessons.map(function (l) {
      return [hall(l.hall), cap(l.school), l.mine ? 'You' : l.teacher, String(l.people)];
    })) : G.none('None'));
    S.elBody.appendChild(add(el('div', 'g-cols'), left, right));
  }

  K.groupTab({ name: 'college', label: 'College', kinds: ['college'], draw: draw });
})();
