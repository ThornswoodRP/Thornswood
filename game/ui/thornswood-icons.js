'use strict';
/*
  The small solid pictures beside a page's name in the menus' lists.

    window.thornswoodIcons = {
      into(host, key)  the picture put in host, which it gives back; nothing when key has none
      html(key)        the picture as text, for a list written as html
      has(key)
    }

  Every page in a list has one (Patrick, 27 Dec 2026), so a new page adds its
  picture here under its tab's key: one shape in a 24 by 24 square, filled with
  the colour of the list.
*/
(function () {
  function p(d) { return '<path fill-rule="evenodd" d="' + d + '"/>'; }
  var TWO = '<circle cx="8.5" cy="8" r="3.8"/><path d="M1.5 20c0-8.5 14-8.5 14 0z"/><circle cx="17" cy="8.5" r="3"/><path d="M17 20h5.5c0-6-3-7.5-6.5-7 1.500 2 1.500 4 1 7z"/>';
  var ONE = '<circle cx="12" cy="7.5" r="4.6"/><path d="M3 21c0-10 18-10 18 0z"/>';
  var SWORD = 'M11 1h2l.8 13H17v2h-3.500l.5 5.500h-4l.5-5.500H7v-2h3.200z';
  var SWORDS = '<g transform="rotate(42 12 13)">' + p(SWORD) + '</g><g transform="rotate(-42 12 13)">' + p(SWORD) + '</g>';
  var BOOK = p('M2 4c4-1.200 7-.5 9.200 1.500V21c-2.200-1.800-5.200-2.300-9.200-1.500zM22 4c-4-1.200-7-.5-9.200 1.500V21c2.200-1.800 5.200-2.300 9.200-1.500z');
  var TREE = p('M12 1l6 8h-3l5 7h-7v6h-2v-6H4l5-7H6z');
  var ANVIL = p('M2 6h5V5h15v3.500c-3.500 0-6 1.500-6.500 4L16.500 16H18v4H7v-4h1.500l1-3.500C5 12 2.500 10 2 6z');
  var STAR = p('M12 1.500l3.200 7 7.600.8-5.700 5.100 1.600 7.500L12 18.100l-6.700 3.800 1.600-7.500L1.200 9.300l7.600-.8z');
  var DROP = p('M12 1.500c4.500 6 7.500 9.500 7.500 13.500a7.500 7.500 0 0 1-15 0c0-4 3-7.500 7.500-13.500z');
  var CLOCK = p('M12 2a10 10 0 1 0 .001 0zM11 6h2v5.500l4 2.400-1 1.700-5-3z');
  var BUBBLE = p('M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z');
  var KEYS = p('M2 5h20v14H2zM4.500 7.500v2.500H7V7.500zM9 7.500v2.500h2.500V7.500zM13.500 7.500v2.500H16V7.500zM18 7.500v2.500h1.500V7.500zM4.500 12v2H7v-2zM9 12v2h2.500v-2zM13.500 12v2H16v-2zM18 12v2h1.500v-2zM7 15.500V17h10v-1.500z');
  var HOUSE = p('M12 2l10.500 9H20v11h-6v-7h-4v7H4V11H1.500z');
  var ASK = p('M12 2a10 10 0 1 0 .001 0zM8.500 9.500c0-5 7.500-4.500 7.500 0 0 2.500-3 2.600-3 5h-2c0-3.500 3-3.500 3-5s-3.500-2-3.500 0zM11 16h2.200v2.200H11z');
  var CALENDAR = p('M3 4h4V2h2.500v2h5V2H17v2h4v18H3zM5.300 9.500v10.200h13.400V9.500zM8 12h3.500v3.500H8z');
  var WARN = p('M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10.900 5.500v5.700h2.200V5.500zM10.900 12.700v2.200h2.200v-2.200z');

  var ICONS = {
    // The groups of the Esc menu, and staff's sections.
    You: ONE, People: TWO,
    Office: p('M12 2l10 6v2H2V8zM4 11h3v7H4zM10.500 11h3v7h-3zM17 11h3v7h-3zM2 19h20v3H2z'),
    Help: ASK,
    Staff: p('M12 2l9 3.500V12c0 5.500-4 9-9 10.500C7 21 3 17.500 3 12V5.500zM10.800 16.500l6.200-6.500-1.600-1.500-4.700 5-2.300-2.300L7 12.700z'),
    Rules: p('M11 3h2v2h6l3 8a4 3.500 0 0 1-8 0l2.500-6H13v12h4v2H7v-2h4V7H7.500L10 13a4 3.500 0 0 1-8 0l3-8h6z'),
    Economy: '<ellipse cx="12" cy="6" rx="8" ry="3.4"/>' + p('M4 8.500c2 3 14 3 16 0v3c-2 3-14 3-16 0zM4 14c2 3 14 3 16 0v3.500c-2 3.500-14 3.500-16 0z'),
    World: p('M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.500a2.500 2.500 0 1 0 .001 0z'),
    Content: p('M5 2h10l5 5v15H5zM8 10h9v2H8zM8 14h9v2H8z'),
    Server: p('M3 4h18v7H3zM3 13h18v7H3zM6 6.500h2v2H6zM6 15.500h2v2H6z'),

    // Staff: people.
    'staff-online': '<circle cx="10" cy="8" r="4.300"/><path d="M2 21c0-9.500 16-9.500 16 0z"/><circle cx="19.500" cy="5" r="3"/>',
    'staff-who': '<circle cx="4.700" cy="13.500" r="3.200"/>' + p('M9.500 10.500H18a4.500 4.500 0 0 1 4.500 4.500v2h-13zM1.500 18.500h21V21h-21z'),
    'staff-door': p('M4 2h2.200v1.500H20l-3.500 4.700L20 13H6.200v9H4z'),
    'staff-rents': p('M5 2h14v18h2v2H3v-2h2zM15 10.500a1.500 1.500 0 1 0 .001 0z'),
    'staff-craft': p('M3 14h4.500v8H3zM9.700 8.500h4.500V22H9.700zM16.500 2.500H21V22h-4.500z'),
    'staff-give': p('M9.500 2.500V7H16a7 7 0 0 1 0 14H5v-3.200h11a3.800 3.800 0 0 0 0-7.600H9.500v4.500L2 8.600z'),
    'staff-contracts': p('M3 2h18v12h-8v8H3zM6 5.500v1.800h12V5.500zM6 9.500v1.800h12V9.500z') + '<path d="M15 15.500h6V23l-3-2.200-3 2.200z"/>',
    'staff-reports': WARN,
    'staff-record': BOOK,
    'staff-trade-log': p('M2 6.500h13V2.500L22.500 8 15 13.500v-4H2zM22 14.500H9v-4L1.500 16 9 21.500v-4h13z'),
    'staff-courts': p('M2.500 6l4.700 4L12 3l4.800 7 4.700-4-2 11h-15zM4.500 18.500h15V21h-15z'),
    'staff-groups': p('M12 2l9 3c0 8.500-3 14-9 17-6-3-9-8.500-9-17zM12 4.900v13.800c3.900-2.600 6-6.200 6.300-11.700z'),

    // Staff: rules.
    gameplay: STAR, exhaustion: DROP,
    'staff-down': p('M12 2a9 9 0 0 1 9 9c0 2.700-1.300 4.800-3.300 6.200V22H6.300v-4.800C4.300 15.800 3 13.700 3 11a9 9 0 0 1 9-9zM8.300 9.200a2.300 2.300 0 1 0 .001 0zM15.700 9.200a2.300 2.300 0 1 0 .001 0zM12 14l-1.400 2.700h2.800z'),
    crafting: ANVIL, fishing: ANVIL, craftwork: ANVIL,
    treeRules: TREE,
    journals: p('M7 2h13v15.500H7a1.300 1.300 0 0 0 0 2.600h13V22H6.500A3.500 3.500 0 0 1 3 18.500V6a4 4 0 0 1 4-4zM8 6v2h8.500V6z'),
    equipment: SWORDS, spellDamage: SWORDS, 'combat-rules': SWORDS,
    'staff-npcs': '<ellipse cx="4.300" cy="11" rx="2.300" ry="3"/><ellipse cx="9" cy="5.800" rx="2.400" ry="3.300"/><ellipse cx="15" cy="5.800" rx="2.400" ry="3.300"/><ellipse cx="19.700" cy="11" rx="2.300" ry="3"/><path d="M12 11c3.500 0 6.500 4.500 6.500 7.500 0 3.500-3.500 3-6.500 3s-6.500.5-6.500-3C5.500 15.500 8.500 11 12 11z"/>',
    'player-base': p('M12 21.500C4 15.500 1.500 11.500 1.500 8A5.500 5.500 0 0 1 12 5.800 5.500 5.500 0 0 1 22.500 8c0 3.500-2.500 7.500-10.500 13.500z'),

    // Staff: economy.
    'fee-rules': p('M12 2a10 10 0 1 0 .001 0zM12 5a7 7 0 1 1-.001 0zM12 7.500l4 4.500-4 4.500L8 12z'),
    'staff-guild': p('M3.500 3h17L23 9a3 3 0 0 1-5.500 1.700 3.200 3.200 0 0 1-5.500 0 3.200 3.200 0 0 1-5.500 0A3 3 0 0 1 1 9zM3.500 13.500h17V22H14v-6h-4v6H3.500z'),
    'staff-company': p('M2 4h20v5H2zM3 10.500h18V21H3zM9 13v2.200h6V13z'),
    'staff-economy': p('M2.500 3h2.300v15.700H21.500V21h-19zM6.500 14.500l4.300-5.300 3.200 3L19 5l2 1.500-6.700 9.500-3.200-3-2.700 3.400z'),

    // Staff: world.
    'staff-time': CLOCK,
    'staff-carts': p('M1.500 5H17v8.500H1.500zM18.200 8h2.300l2 3.300v2.200h-4.300zM6.500 14a4 4 0 1 0 .001 0zM6.500 16.700a1.300 1.300 0 1 1-.001 0zM17 14a4 4 0 1 0 .001 0zM17 16.700a1.300 1.300 0 1 1-.001 0z'),
    'staff-spawns': p('M12 1.500a10.500 10.500 0 1 0 .001 0zM12 4.500a7.500 7.500 0 1 1-.001 0zM12 8a4 4 0 1 0 .001 0z'),
    'staff-patrols': '<ellipse cx="7" cy="6.800" rx="3.400" ry="5"/><ellipse cx="7.500" cy="14.500" rx="2.300" ry="2"/><ellipse cx="17" cy="12.300" rx="3.400" ry="5"/><ellipse cx="16.500" cy="20" rx="2.300" ry="2"/>',
    'staff-world': p('M3 1.500h2V3h14V1.500h2V4h-2v17.500L12 17l-7 4.500V4H3z'),
    'staff-worldevents': p('M3.500 22V9.500h3V12H9.500V9.500h5V12h3V9.500h3V22h-5.700v-4a2.800 2.800 0 0 0-5.600 0v4zM11.200 1.500h1.300L19 4l-6.500 2.500V8.500h-1.300z'),
    'staff-ships': p('M11 1.500h2v3l6.500 8.500H13v2.500h9.500L19 21H5l-3.500-5.500H11V13H4.500L11 4.500z'),
    'staff-boards': p('M1.500 3h21v13.500h-21zM4.500 6v6.500H10V6zM12.500 6v2h7V6zM12.500 10.500v2h5v-2zM4 17.500h2.300V22H4zM17.700 17.500H20V22h-2.300z'),

    // Staff: content and server.
    'staff-quests': p('M12 1l11 11-11 11L1 12zM10.800 6v7.500h2.400V6zM10.800 15.300v2.400h2.400v-2.400z'),
    'staff-events': CALENDAR,
    'staff-announcements': p('M2.500 8.500H8L18.500 2v19L8 14.500H2.500zM4.500 16h4L10 22H6z') + '<path d="M20 7.500a4.500 4.500 0 0 1 0 8z"/>',
    'staff-dungeons': p('M2.500 22V11.500a9.500 9.500 0 0 1 19 0V22h-3V11.500a6.500 6.500 0 0 0-13 0V22zM7.500 11h1.800v11H7.500zM11.100 7.500h1.800V22h-1.800zM14.700 11h1.800v11h-1.800z'),
    'staff-dungeon-builder': p('M3 3h13l5 4v3.500h-6V9h-1.500v13h-4V9H3z'),
    'staff-loot': p('M2.500 10.500c0-5 1.500-7 5-7h9c3.500 0 5 2 5 7H14V9h-4v1.500zM2.500 12H10v2.500h4V12h7.500v9h-19z'),
    'server-health': p('M1.500 10.500H6L9 3l4.300 13.500 2.400-6h6.800v2.700h-5L13 23.500 8.800 10.300 7.800 13.200H1.500z'),
    roles: p('M8 2.500a5.700 5.700 0 0 1 1.700 11.200V16H12v2.500H9.700v3.200H6.500v-8A5.700 5.700 0 0 1 8 2.500zM8 5.700a2.300 2.300 0 1 0 .001 0z'),

    // Settings.
    'settings-keys': p('M3 3h18v18H3zM5.500 5.500v11h13v-11zM11 7.500h2.300L16 14.500h-2.200l-.5-1.300h-2.300l-.5 1.300H8.300z'),
    'settings-panels': KEYS,
    'settings-look': p('M12 4.500c5.500 0 9.500 4.500 10.500 7.500-1 3-5 7.500-10.500 7.500S2.500 15 1.500 12C2.500 9 6.500 4.500 12 4.500zM12 7.500a4.500 4.500 0 1 0 .001 0zM12 10a2 2 0 1 1-.001 0z'),
    'settings-chat': BUBBLE,
    'settings-voice': p('M12 1.500a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0v-6a4 4 0 0 1 4-4zM4.500 10.500h2.200v1a5.300 5.300 0 0 0 10.600 0v-1h2.200v1a7.500 7.500 0 0 1-6.400 7.400V20H16v2.500H8V20h2.900v-1.100a7.500 7.500 0 0 1-6.400-7.400z'),
    'settings-screen': p('M1.500 3h21v14h-21zM4 5.500v9h16v-9zM9 18.200h6L16 22H8z'),
    'settings-connection': p('M2 15h4v7H2zM7.700 11h4v11h-4zM13.300 6.500h4V22h-4zM19 2h3.500v20H19z'),

    // Help.
    'help-talking': BUBBLE, 'help-people': TWO, 'help-living': DROP, 'help-work': ANVIL, 'help-land': HOUSE,
    'help-help': ASK, 'help-guides': BOOK, 'help-report': WARN,

    // Character creation.
    'creation-prof': ANVIL, 'creation-spells': STAR, 'creation-class': SWORDS, 'creation-tree': TREE, 'creation-guides': BOOK,
    'creation-review': p('M8.800 19.500L1.500 12.200l2.700-2.700 4.600 4.600L19.800 3.500l2.700 2.700z')
  };
  function has(key) { return Object.prototype.hasOwnProperty.call(ICONS, key); }
  function html(key) {
    return has(key) ? '<span class="menu-icon"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[key] + '</svg></span>' : '';
  }
  function into(host, key) {
    var d = document.createElement('div');
    d.innerHTML = html(key);
    if (d.firstChild) host.appendChild(d.firstChild);
    return host;
  }
  window.thornswoodIcons = {into: into, html: html, has: has};
})();
