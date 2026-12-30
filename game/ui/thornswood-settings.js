'use strict';
/*
  SETTINGS, the Esc menu's tab (Patrick's round 7 drawings, approved 18 Dec
  2026: no explanation text anywhere on it, two keys to an action, one key for
  each thing on the look prompt, and any colours a person likes).

  Every setting that is really the game's is here and takes effect at once
  (#3126). The launcher keeps the ones that need a restart (#3146).

  Seven pages: Keys, Panel keys, Look, Chat, Voice, Screen and Connection. A
  character still being made has no Esc menu, so there it stands as a panel of
  its own with a Close button.

  THE FRONT DECIDES AND WRITES. This page never touches a file. It says what
  was asked, thornswood-front.js checks it, writes
  Data\SKSE\Plugins\Thornswood.ini, applies it and hands the whole state back
  with a line saying what happened. So what is drawn here is always what the
  file says. A key that is something else already comes back as taken, and the
  box that opens then is where it is used anyway or another one is picked.

  A ROW IS DRAWN ONLY WHEN SOMETHING ANSWERS TO IT: the Chat page asks the
  chat which settings it takes (thornswoodChat.takes), and the microphone, the
  volume and the noise filter wait for the launcher to say it follows them.

  THE CONTRACT with thornswood-front.js:
    window.thornswoodSettings = { open(), close(), toggle(), isOpen(), setState(state), setPing(ping),
                                  find(words), tabOfKey(event), captureThumbButton(code, chord) }
    state   settingsState() in the front, which says what each part is
    ping    { last, average, lowest, loss, at } or null: the server's reading of this connection,
            handed over by the gamemode every 5 s (#9081)
    page -> plugin  'settings:ready' | 'settings:opened' | 'settings:closed'   on its own
                    'settings:up' | 'settings:down'                            in the menu
                    'settings:set <Name> <value>'      one setting, or a key's place and its code
                    'settings:use <Name> <code>'       the same key, though something has it
                    'settings:many <Name>=<value> ...' numbers that change together
                    'settings:reset keys|look|rows'
                    'settings:microphone "<name>"'
*/
(function () {
  if (window.thornswoodSettings) { return; }

  var ID = 'ts-settings';
  var theme = window.thornswoodTheme;
  var shown = false, escHost = null, root = null;
  var tab = 'keys';
  var listening = '';      // the place in Thornswood.ini waiting for a key, or ''
  var surely = false;      // Put every key back was pressed once
  var colourOpen = '';     // the colour whose sliders are out, or ''

  var TABS = [['keys', 'Keys'], ['panels', 'Panel Keys'], ['look', 'Look'], ['chat', 'Chat'], ['voice', 'Voice'],
              ['screen', 'Screen'], ['connection', 'Connection']];

  /*
    OUR OWN KEYS, by their name in Thornswood.ini. SETTINGS_KEYS in the front
    has what a fresh install has each on, and the same words. A row with one
    in third place has no second key.
  */
  var KEYS = [
    ['ChatKey', 'Chat'], ['CommandKey', 'Type a command'], ['PushToTalk', 'Talk'], ['VoiceModeKey', 'Voice distance'],
    ['VoiceLockKey', 'Open microphone'], ['WheelKey', 'Emote wheel'], ['ManeuverKey', 'Maneuvers'], ['StopKey', 'Stop an idle'],
    ['AcceptRequestKey', 'Accept a request'], ['RefuseRequestKey', 'Refuse a request']
  ];
  var LOOK_KEYS = [
    ['Trade', 'Trade'], ['Invite', 'Invite to party'], ['Friend', 'Add friend'], ['Mute', 'Mute'], ['Treat', 'Treat'],
    ['Letter', 'Hand over a letter'], ['Rob', 'Rob'], ['Apprentice', 'Take on as apprentice'], ['Hair', 'Offer hair dye'],
    ['Contract', 'Write a contract'], ['Mold', 'Cut a key from a mold'], ['Sleep', 'Let sleep here'],
    ['Cuffs', 'Cuff or uncuff']
  ];
  var THING_KEYS = [
    ['LockKey', 'Claim, lock or pick up'], ['MoldKey', 'Furniture, master keys and repair'],
    ['FriendKey', 'Preserve food'], ['TradeWithKey', 'Tend your own wounds']
  ];
  var OTHER_KEYS = [
    ['PageKey', 'Search the wheel', 1], ['CloseKey', 'Close the wheel', 1], ['CloseGameKey', 'Close Skyrim while making a character', 1]
  ];

  /*
    THE OTHER MODS' KEYS, shown as the server set them (Patrick, 16 December
    2026, #9209: nobody changes a mod's settings, staff either). The name is
    what the front reads each under, MOD_KEYS there.
  */
  var MODS = [
    ['lock', 'Lock on to a target'], ['lockleft', 'Next target on the left'], ['lockright', 'Next target on the right'],
    ['lockbehind', 'Look past your target'], ['cyclehold', 'Hold to step through what is in reach'],
    ['cycleup', 'Next thing in reach'], ['cycledown', 'Last thing in reach'],
    ['favhot1', 'Favourites group 1'], ['favhot2', 'Favourites group 2'], ['favhot3', 'Favourites group 3'], ['favhot4', 'Favourites group 4'],
    ['search', 'Search an inventory'], ['switchtab', 'Switch column'], ['equipmode', 'Equip to the other hand'],
    ['favadd', 'Add to a favourites group'], ['favuse', 'Equip a favourites group'], ['favicon', 'Set a group\'s icon'],
    ['favstate', 'Change how a group equips'], ['favfocus', 'Move between items and groups']
  ];

  /*
    SCAN CODES BY NAME, the DirectInput numbering Thornswood.ini, SkyUI and
    the rest speak, and what buttonEvent reports. Mouse buttons ride past the
    keyboard at 256.
  */
  var DIK = {
    1: 'Escape', 2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8', 10: '9', 11: '0',
    12: '-', 13: '=', 14: 'Backspace', 15: 'Tab', 16: 'Q', 17: 'W', 18: 'E', 19: 'R', 20: 'T',
    21: 'Y', 22: 'U', 23: 'I', 24: 'O', 25: 'P', 26: '[', 27: ']', 28: 'Enter', 29: 'Left Ctrl',
    30: 'A', 31: 'S', 32: 'D', 33: 'F', 34: 'G', 35: 'H', 36: 'J', 37: 'K', 38: 'L', 39: ';',
    40: '\'', 41: '`', 42: 'Left Shift', 43: '\\', 44: 'Z', 45: 'X', 46: 'C', 47: 'V', 48: 'B',
    49: 'N', 50: 'M', 51: ',', 52: '.', 53: '/', 54: 'Right Shift', 55: 'Num *', 56: 'Left Alt',
    57: 'Space', 58: 'Caps Lock', 59: 'F1', 60: 'F2', 61: 'F3', 62: 'F4', 63: 'F5', 64: 'F6',
    65: 'F7', 66: 'F8', 67: 'F9', 68: 'F10', 69: 'Num Lock', 70: 'Scroll Lock',
    71: 'Num 7', 72: 'Num 8', 73: 'Num 9', 74: 'Num -', 75: 'Num 4', 76: 'Num 5', 77: 'Num 6',
    78: 'Num +', 79: 'Num 1', 80: 'Num 2', 81: 'Num 3', 82: 'Num 0', 83: 'Num .', 87: 'F11', 88: 'F12',
    156: 'Num Enter', 157: 'Right Ctrl', 181: 'Num /', 183: 'Print Screen', 184: 'Right Alt',
    197: 'Pause', 199: 'Home', 200: 'Up', 201: 'Page up', 203: 'Left', 205: 'Right', 207: 'End',
    208: 'Down', 209: 'Page down', 210: 'Insert', 211: 'Delete',
    256: 'Left mouse', 257: 'Right mouse', 258: 'Mouse 3', 259: 'Mouse 4', 260: 'Mouse 5',
    264: 'Wheel up', 265: 'Wheel down'
  };

  /* A key with what is held with it: Shift+E. */
  function nameOf(code) {
    // SKSE Menu Framework names its key ("F4") rather than numbering it.
    if (typeof code === 'string') { return code; }
    var n = Number(code);
    if (!(n > 0)) { return 'Not set'; }   // no key has code 0 or below (#8518)
    var base = n % 1024;
    return (n & 2048 ? 'Ctrl+' : '') + (n & 4096 ? 'Alt+' : '') + (n & 1024 ? 'Shift+' : '') + (DIK[base] || ('code ' + base));
  }
  /* The look prompt's keys and the panels' can have Shift, Ctrl or Alt held. */
  function takesChords(place) { return /^(?:MenuTab_|LookAction)/.test(place); }
  function chordOf(code, ev) { return code + (ev.shiftKey ? 1024 : 0) + (ev.ctrlKey ? 2048 : 0) + (ev.altKey ? 4096 : 0); }

  /*
    WHAT A KEY PRESS IS, as a scan code. The browser reports the Windows
    virtual key (keyCode), which is what the launcher's Controls page caught
    too, and only the keys that page offered are taken: the function keys,
    the letters and numbers, and the few others that make sense for a panel
    or a toggle, with Enter, so the chat key can go back to it. Escape is not
    one: it gives up listening.
  */
  var BY_VK = {
    8: 14, 9: 15, 13: 28, 20: 58, 19: 197, 33: 201, 34: 209, 35: 207, 36: 199, 45: 210, 46: 211,
    144: 69, 145: 70, 186: 39, 187: 13, 188: 51, 189: 12, 190: 52, 191: 53, 192: 41,
    219: 26, 220: 43, 221: 27, 222: 40
  };
  var LETTERS = 'QWERTYUIOP';
  var i;
  for (i = 0; i < LETTERS.length; i++) { BY_VK[LETTERS.charCodeAt(i)] = 16 + i; }
  LETTERS = 'ASDFGHJKL';
  for (i = 0; i < LETTERS.length; i++) { BY_VK[LETTERS.charCodeAt(i)] = 30 + i; }
  LETTERS = 'ZXCVBNM';
  for (i = 0; i < LETTERS.length; i++) { BY_VK[LETTERS.charCodeAt(i)] = 44 + i; }
  for (i = 1; i <= 9; i++) { BY_VK[48 + i] = 1 + i; }
  BY_VK[48] = 11;
  for (i = 1; i <= 10; i++) { BY_VK[111 + i] = 58 + i; }
  BY_VK[122] = 87; BY_VK[123] = 88;

  function codeOfKey(ev) {
    var vk = Number(ev.keyCode || ev.which || 0);
    // Shift, Ctrl and Alt come as one virtual key each; only the right hand
    // ones were offered, because the left are Skyrim's sprint, sneak and more.
    if (vk === 16 || vk === 17 || vk === 18) {
      if (ev.location !== 2) { return -1; }
      return vk === 16 ? 54 : (vk === 17 ? 157 : 184);
    }
    return BY_VK.hasOwnProperty(vk) ? BY_VK[vk] : -1;
  }

  /* What there is to draw before the front has said anything. */
  var state = {
    fov: { value: 65, min: 60, max: 140, def: 65 }, needsBars: true, ownName: true, textSize: 100,
    keys: {}, look: { keys: {}, visible: {} }, menuTabs: {}, menuLook: theme.clean({}), opensAt: '',
    chat: { show: true, fade: 10, times: false, lines: 200, ooc: true, groups: true, staff: true, colours: {} },
    voice: { push: true, starts: 1, marks: true, volume: 80, noise: true, takes: [], microphone: '', microphones: [] },
    mods: {}, said: '', bad: false, taken: null, ping: null
  };

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'settings:' + what); }
    catch (e) { }
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function party() { var p = window.thornswoodParty; return p && p.choices ? p : null; }

  // -- the pieces a page is made of
  function button(words, does, what, cls, more) {
    return '<button type="button" class="tsbtn small' + (cls ? ' ' + cls : '') + '" data-do="' + does + '" data-what="' + esc(what) + '"' + (more || '') + '>' + esc(window.thornswoodTheme.title(words)) + '</button>';
  }
  /* The same, as tall as a field, for the bar under a table. */
  function large(words, does, what, cls) { return button(words, does, what, cls).replace('tsbtn small', 'tsbtn'); }
  function table(rows, head, cls) {
    return '<table' + (cls ? ' class="' + cls + '"' : '') + '>' + (head ? '<tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' : '') + rows.join('') + '</table>';
  }
  function row(label, html) { return '<tr><td>' + esc(label) + '</td><td class="end">' + html + '</td></tr>'; }
  function flip(label, name, on) {
    return row(label, '<button type="button" class="switch' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(label) +
      '" data-do="set" data-what="' + esc(name) + ' ' + (on ? 0 : 1) + '"></button>');
  }
  /* Shown or Hidden, for what is on the screen. */
  function show(label, does, what, on) {
    return row(label, button(on ? 'Shown' : 'Hidden', does, what, on ? 'on' : '', ' aria-label="' + esc(label) + '" aria-pressed="' + !!on + '"'));
  }
  function number(label, name, value, low, high) {
    return row(label, '<input type="number" class="num" data-set="' + name + '" aria-label="' + esc(label) + '" min="' + low + '" max="' + high + '" step="1" value="' + value + '">');
  }
  function full(value, low, high) { return Math.round(100 * (value - low) / (high - low)) + '%'; }
  function fovLabel(value) { return Number(value) === state.fov.def ? 'Default' : String(value); }
  function slider(name, label, value, low, high, words) {
    return '<input type="range" style="--at:' + full(value, low, high) + '" data-set="' + name + '" aria-label="' + esc(label) + '" min="' + low + '" max="' + high + '" step="1" value="' + value + '"><span class="much">' + esc(words) + '</span>';
  }
  function pick(name, label, options, value) {
    return '<select data-set="' + name + '" aria-label="' + esc(label) + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('') + '</select>';
  }
  function chips(name, options, value) {
    return '<div class="chips">' + options.map(function (o) {
      var on = String(o[0]) === String(value);
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-do="set" data-what="' + esc(name + ' ' + o[0]) + '">' + esc(window.thornswoodTheme.title(o[1])) + '</button>';
    }).join('') + '</div>';
  }

  // -- Keys and Panel keys
  function place(name, code) {
    var wait = listening === name;
    return '<td class="place"><button type="button" class="tsbtn small key' + (wait ? ' on' : '') + (code > 0 || wait ? '' : ' none') + '" data-do="listen" data-what="' + name + '">' +
      esc(wait ? 'Press a key' : nameOf(code)) + '</button>' +
      (wait && code > 0 ? button('Clear', 'set', name + ' 0') : '') + '</td>';
  }
  function keyRow(label, first, codes, one) {
    var second = /_1$/.test(first) ? first.replace(/_1$/, '_2') : first + '2';
    return '<tr><td>' + esc(label) + '</td>' + place(first, codes[0]) + (one ? '<td></td>' : place(second, codes[1])) + '</tr>';
  }
  function heading(words) { return '<tr><td colspan="3" class="part"><h4>' + esc(window.thornswoodTheme.title(words)) + '</h4></td></tr>'; }
  function codesOf(name) { return state.keys[name] || [0, 0]; }
  function ourRow(r) { return keyRow(r[1], r[0], codesOf(r[0]), r[2]); }
  var KEY_HEAD = ['Action', 'Key', 'Other key'];

  function keysPage() {
    var theirs = MODS.filter(function (m) { return Object.prototype.hasOwnProperty.call(state.mods, m[0]) && (typeof state.mods[m[0]] === 'string' || state.mods[m[0]] > 0); });
    return '<div class="col">' +
      table(['<tr><td>Open the menu</td><td class="place"><span class="fixed">Escape</span></td><td></td></tr>'].concat(
        KEYS.map(ourRow), heading('Look prompt, one key each'),
        LOOK_KEYS.map(function (r) { return keyRow(r[1], 'LookAction' + r[0], state.look.keys[r[0]] || [0, 0]); }),
        heading('Doors, furniture and your inventory'), THING_KEYS.map(ourRow), heading('Now and then'), OTHER_KEYS.map(ourRow)), KEY_HEAD) +
      '<div class="bar">' + (surely ? large('Yes, put every key back', 'reset', 'keys', 'bad') + large('Keep them', 'unsure', '') : large('Put every key back', 'sure', '')) + '</div>' +
      (theirs.length ? '<h4>Set by the Server</h4>' + table(theirs.map(function (m) { return row(m[1], esc(nameOf(state.mods[m[0]]))); }), ['Action', 'Key']) : '') +
      '</div>';
  }
  function menuTabs() {
    var menu = window.thornswoodMenu;
    return menu && menu.availableTabs ? menu.availableTabs() : [];
  }
  function placeOfTab(key, n) { return 'MenuTab_' + key.replace(/-/g, '_') + '_' + n; }
  function panelsPage() {
    var rows = [], group = '';
    menuTabs().forEach(function (t) {
      if (t.group !== group) { group = t.group; rows.push(heading(group)); }
      rows.push(keyRow(t.label, placeOfTab(t.key, 1), state.menuTabs[t.key] || [0, 0]));
    });
    return '<div class="col">' + table(rows, ['Panel', 'Key', 'Other key']) + '</div>';
  }

  // -- Look
  var COLOURS = [['MenuAccent', 'Accent', 'accent', 'acc'], ['MenuBackground', 'Background', 'background', 'bg1'],
                 ['MenuInk', 'Text', 'ink', 'text'], ['MenuGood', 'Good', 'good', 'ok'], ['MenuWarning', 'Warning', 'warning', 'bad']];
  var SWATCHES = [['Gold', 0xd9b25f], ['Blue', 0x8fb2de], ['Violet', 0xc9a6e0], ['Green', 0x94c98a], ['Grey', 0xa99c80], ['Red', 0xe59a77], ['Pale', 0xe4d8bd], ['Dark', 0x1b1712]];
  // The sizes of every menu, each row on its own: the drawing itself, how wide, how tall, and the words.
  var SIZES = [
    ['Scale', 'TextSize', [[85, 'Small'], [100, 'Normal'], [115, 'Large'], [130, 'Larger'], [150, 'Largest']], function () { return state.textSize; }],
    ['Width', 'MenuWidth', [[980, 'Narrow'], [1180, 'Normal'], [1400, 'Wide'], [1840, 'Full']], function () { return state.menuLook.width; }],
    ['Height', 'MenuHeight', [[2, 'Short'], [1, 'Three Quarters'], [0, 'Full']], function () { return state.menuLook.height; }],
    ['Font size', 'MenuTextSize', [[13, 'Small'], [15, 'Normal'], [17, 'Large'], [19, 'Largest']], function () { return state.menuLook.text; }]
  ];
  /* A number somebody wrote into Thornswood.ini by hand has a button of its own while it is the one in use. */
  function sizeRow(s) {
    var at = s[3](), list = s[2].some(function (o) { return o[0] === at; }) ? s[2] : s[2].concat([[at, String(at)]]);
    return '<tr><td>' + s[0] + '</td><td>' + chips(s[1], list, at) + '</td></tr>';
  }
  function colourOf(c) { return state.menuLook.theme === theme.OWN ? theme.hex(state.menuLook[c[2]]) : theme.themeOf(state.menuLook.theme).values[c[3]]; }
  /* One colour: its swatch, and under it while it is open the ready ones and a slider each for red, green and blue. */
  function colourRow(name, label, hex) {
    var out = row(label, '<button type="button" class="swatch" data-do="colour" data-what="' + name + '" aria-expanded="' + (colourOpen === name) +
      '" aria-label="' + esc(label) + ', ' + hex + '" style="background:' + hex + '"></button> <input class="hex" data-hex="' + name + '" aria-label="' + esc(label) + ' as a number" maxlength="7" value="' + hex + '">');
    if (colourOpen !== name) return out;
    var n = parseInt(hex.slice(1), 16);
    return out + '<tr><td colspan="2" class="mixer"><div class="chips">' + SWATCHES.map(function (s) {
      return '<button type="button" class="swatch" data-do="paint" data-what="' + name + ' ' + s[1] + '" aria-label="' + s[0] + '" style="background:' + theme.hex(s[1]) + '"></button>';
    }).join('') + '</div>' + [['Red', 16], ['Green', 8], ['Blue', 0]].map(function (c) {
      return '<label>' + c[0] + ' <input type="range" style="--at:' + full((n >> c[1]) & 255, 0, 255) + '" data-mix="' + name + '" data-shift="' + c[1] + '" min="0" max="255" step="1" value="' + ((n >> c[1]) & 255) + '"></label>';
    }).join('') + '</td></tr>';
  }
  function lookPage() {
    var look = state.menuLook, known = menuTabs(), opens = [['last', 'Last Seen']];
    var cards = theme.THEMES.map(function (t) { return [t.name, t.values.bg1, t.values.acc, t.values.text, t.id]; });
    cards.push(['Your Own', theme.hex(look.background), theme.hex(look.accent), theme.hex(look.ink), theme.OWN]);
    ['identity', 'online', 'journal', 'inbox'].forEach(function (k) {
      known.forEach(function (t) { if (t.key === k) opens.push([k, t.label]); });
    });
    // The Office opens at the first tab this character has in it.
    known.some(function (t) { if (t.group === 'Office') opens.push([t.key, 'Office']); return t.group === 'Office'; });
    var at = state.opensAt || 'last', other = !opens.some(function (o) { return o[0] === at; });
    var fonts = theme.FONTS.map(function (f, i) { return [i, f]; });
    return '<div class="col wide"><h4>Theme</h4><div class="themes">' + cards.map(function (c) {
      return '<button type="button" class="card theme' + (look.theme === c[4] ? ' on' : '') + '" aria-pressed="' + (look.theme === c[4]) + '" data-do="set" data-what="MenuTheme ' + c[4] + '">' +
        '<span class="sample" style="background:' + c[1] + '"><i style="background:' + c[2] + '"></i><i style="background:' + c[3] + '"></i></span><span>' + c[0] + '</span></button>';
    }).join('') + '</div>' +
      '<h4>Size</h4><table class="sizes">' + SIZES.map(sizeRow).join('') + '</table>' +
      '<h4>Font and Shape</h4><table class="four">' +
      '<tr><td>Font</td><td>' + pick('MenuFont', 'Font', fonts, look.font) + '</td><td>Headings</td><td>' + pick('MenuHead', 'Headings', fonts, look.head) + '</td></tr>' +
      '<tr><td>Corners</td><td>' + chips('MenuCorners', [[0, 'Square'], [7, 'Slight'], [12, 'Round']], look.corners) + '</td>' +
      '<td>Transparency</td><td>' + slider('MenuOpacity', 'Transparency', 100 - look.opacity, 0, 50, (100 - look.opacity) + '%') + '</td></tr></table>' +
      '<h4>Colours</h4>' + table(COLOURS.map(function (c) { return colourRow(c[0], c[1], colourOf(c)); }), null, 'near') + '</div>' +
      '<div class="col"><h4>Opens At</h4>' + chips('MenuOpens', opens, at).replace(/<\/div>$/, pick('MenuOpens', 'Pick a tab', [['', 'Pick a tab']].concat(known.map(function (t) { return [t.key, t.group + ' \u203a ' + t.label]; })), other ? at : '') + '</div>') +
      '<h4>Uses This Look</h4>' + table(theme.PANELS.map(function (p, i) {
        var on = !(look.off & (1 << i));
        return flip(p.name, 'MenuLookOff', on).replace(/data-what="[^"]*"/, 'data-what="MenuLookOff ' + (look.off ^ (1 << i)) + '"');
      })) + '<div class="bar">' + large('Back to default', 'reset', 'look') + '</div></div>';
  }

  // -- Chat
  var CHAT_COLOURS = [['Local', 'Local', 'local'], ['Party', 'Party, /p', 'party'], ['Faction', 'Faction', 'faction'],
                      ['Business', 'Business', 'business'], ['Ooc', 'Out of character', 'ooc'], ['Staff', 'Staff help and reports', 'staff']];
  function chatPage() {
    var api = window.thornswoodChat || {}, c = state.chat, takes = api.takes || ['fade'], own = api.colours || {}, rows = [];
    function has(what, html) { if (takes.indexOf(what) >= 0) rows.push(html); }
    has('show', flip('Show chat', 'ChatShow', c.show));
    has('fade', number('Fade after, seconds', 'ChatFade', c.fade, 0, 120));
    has('times', flip('Timestamps', 'ChatTimes', c.times));
    has('lines', number('Lines kept', 'ChatLines', c.lines, 50, 500));
    has('ooc', flip('Out-of-character lines', 'ChatOoc', c.ooc));
    has('groups', flip('Faction and business lines in the box', 'ChatGroups', c.groups));
    has('staff', flip('Staff help and report lines in the box', 'ChatStaff', c.staff));
    return '<div class="col">' + table(rows, null, 'near') + (takes.indexOf('colours') < 0 ? '' : '<h4>Colours</h4>' + table(CHAT_COLOURS.map(function (r) {
      return colourRow('ChatColour' + r[0], r[1], c.colours[r[2]] || own[r[2]] || '#e4d8bd');
    }), null, 'near')) + '</div>';
  }

  // -- Voice
  function voicePage() {
    var v = state.voice, rows = [], p = party(), words = p ? p.choices() : null;
    function follows(what) { return v.takes.indexOf(what) >= 0; }
    if (follows('microphone')) {
      var names = v.microphones.slice();
      if (v.microphone && names.indexOf(v.microphone) < 0) names.push(v.microphone);
      rows.push(row('Microphone', pick('microphone', 'Microphone', [['', 'Default']].concat(names.map(function (n) { return [n, n]; })), v.microphone)));
    }
    if (follows('volume')) rows.push(row('Volume of others', slider('VoiceVolume', 'Volume of others', v.volume, 0, 100, v.volume + '%')));
    rows.push(flip('Push to talk', 'VoicePush', v.push));
    if (follows('noise')) rows.push(flip('Noise filter', 'VoiceNoise', v.noise));
    rows.push(row('Starts in', pick('VoiceStarts', 'Starts in', [[1, 'Local'], [0, 'Whisper'], [2, 'Yell']], v.starts)));
    if (words) {
      rows.push(choice('Your voice as words, speech to text', 'share', words.share));
      rows.push(choice('Other people\'s words', 'see', words.see));
    }
    rows.push(flip('Marks over the head of who is talking', 'VoiceMarks', v.marks));
    return '<div class="col">' + table(rows, null, 'near') + '</div>';
  }
  /* One the server keeps with the character: names over people, and voice as words. */
  function choice(label, which, on) { return flip(label, '', on).replace(/data-do="set" data-what="[^"]*"/, 'data-do="choose" data-what="' + which + ' ' + (on ? 0 : 1) + '"'); }

  // -- Screen
  function screenPage() {
    var f = state.fov, menu = window.thornswoodMenu, first = escHost && menu && menu.firstStepsState ? menu.firstStepsState() : '';
    var p = party(), rows = [];
    if (p) rows.push(show('Names over other people', 'choose', 'names ' + (p.choices().names ? 0 : 1), p.choices().names));
    rows.push(show('Your own name', 'set', 'OwnName ' + (state.ownName ? 0 : 1), state.ownName));
    rows.push(show('Needs bars', 'set', 'NeedsBars ' + (state.needsBars ? 0 : 1), state.needsBars));
    if (typeof state.partyStrip === 'boolean') rows.push(show('Party strip', 'set', 'PartyStrip ' + (state.partyStrip ? 0 : 1), state.partyStrip));
    if (first) rows.push(show('First steps', 'first', first === 'shown' ? 'hide' : 'show', first === 'shown'));
    return '<div class="col"><h4>On the Screen</h4>' + table(rows) +
      '<h4>Camera</h4>' + table([row('Field of view', slider('Fov', 'Field of view', f.value, f.min, f.max, fovLabel(f.value)))]) + '</div>' +
      '<div class="col"><h4>Look Prompt Rows</h4>' + table(LOOK_KEYS.map(function (r) {
        var on = state.look.visible[r[0]] !== false;
        return show(r[1], 'set', 'LookShow' + r[0] + ' ' + (on ? 0 : 1), on);
      })) + '<div class="bar">' + button('Show every row', 'reset', 'rows') + '</div></div>';
  }

  // -- Connection (#9081): the numbers the session log carries, so a lag report can say one
  var PING_GOOD = 80, PING_SLOW = 150;
  function pingWord(ms) { return ms <= PING_GOOD ? ['Good', 'ok'] : ms <= PING_SLOW ? ['Fair', 'dim'] : ['Slow', 'bad']; }
  function connectionPage() {
    var p = state.ping, s = window.thornswoodPageSpeed, rows = [], panels = [];
    if (p && typeof p.last === 'number') {
      var word = pingWord(p.last);
      rows.push(row('Ping', '<b>' + esc(p.last) + ' ms</b> <span class="' + word[1] + '">' + word[0] + '</span>'));
      rows.push(row('Average', esc(p.average) + ' ms'), row('Lowest since you joined', esc(p.lowest) + ' ms'));
      if (typeof p.loss === 'number') rows.push(row('Packets lost', esc(p.loss.toFixed(1)) + '%'));
    } else rows.push(row('Ping', '<span class="faint">Measuring</span>'));
    if (s && s.at && s.longTasks !== null) {
      panels.push(row('Pauses in the last ' + s.seconds + ' seconds', esc(s.longTasks) + (s.longTasks ? ', the longest ' + esc(s.longestMs) + ' ms' : '')));
    } else if (!s || !s.at) panels.push(row('Pauses', '<span class="faint">Measuring</span>'));
    if (s && typeof s.loadMs === 'number') panels.push(row('Loaded in', esc((s.loadMs / 1000).toFixed(1)) + ' s'));
    if (s && typeof s.heapMb === 'number') panels.push(row('Memory', esc(s.heapMb) + ' MB'));
    return '<div class="col"><h4>The Game Server</h4>' + table(rows) + '</div><div class="col"><h4>The Panels</h4>' + table(panels) + '</div>';
  }

  var PAGES = { keys: keysPage, panels: panelsPage, look: lookPage, chat: chatPage, voice: voicePage, screen: screenPage, connection: connectionPage };

  /* The box over the page while a key somebody pressed is something else already. */
  function takenBox() {
    var t = state.taken;
    if (!t) return '';
    var by = t.by;
    if (t.tab) menuTabs().forEach(function (m) { if (m.key === t.tab) by = m.label; });
    if (t.mod) MODS.forEach(function (m) { if (m[0] === t.mod) by = m[1]; });
    var key = nameOf(t.code);
    return '<div class="over"><div class="ask" role="dialog" aria-label="' + esc(key + ' is already ' + by) + '"><div class="name">' + esc(key + ' is already ' + by) + '</div>' +
      '<div class="bar"><span class="spacer"></span>' + button('Pick another key', 'again', t.name) + (t.can ? button('Use ' + key + ' anyway', 'use', t.name + ' ' + t.code, 'primary') : '') + '</div></div></div>';
  }

  var R = '#' + ID;
  var CSS = theme.css(R) + '\n' + [
    '{display:none}',
    '.on{display:grid;place-items:center;place-content:center;position:fixed;inset:0;z-index:2147483110;background:var(--veil)}',
    '.on.esc-embedded{display:block;position:relative;inset:auto;z-index:auto;height:100%;background:none}',
    ' .panel{position:relative;box-sizing:border-box;display:flex;flex-direction:column;gap:14px;width:min(calc(var(--width)*var(--wide,1)),calc(var(--sw,100vw) - 72px));height:calc((var(--sh,100vh) - 72px)*var(--tall,1));max-height:calc(var(--sh,100vh) - 72px);padding:18px 24px;border-radius:calc(var(--round) + 4px);background:var(--win);box-shadow:0 24px 70px rgba(0,0,0,.6)}',
    '.esc-embedded .panel{gap:0;width:100%;height:100%;padding:0;border:0;border-radius:0;background:none;box-shadow:none}',
    ' .top{display:flex;align-items:center;justify-content:space-between}',
    '.esc-embedded .top{display:none}',
    ' .top h2{margin:0;color:var(--bright);font:400 calc(var(--size,15px) + 8px) var(--head)}',
    ' .panel>.cols{flex:1;min-height:0;align-items:stretch}',
    ' .page{flex:1;min-width:0;display:flex;gap:24px;align-items:flex-start;overflow:auto}',
    ' .col.wide{flex:1.3}',
    ' td.part{height:auto;padding:8px 10px 0}', ' td.part h4{margin:0;border:0}',
    ' td.place{width:30%;white-space:nowrap}',
    ' .key{min-width:96px}', ' .key.none{color:var(--dim)}', ' .fixed{display:inline-block;min-width:96px;text-align:center;color:var(--dim)}',
    ' .num{width:74px}', ' .much{display:inline-block;min-width:34px;margin-left:8px}',
    ' input[type=range]{width:150px;vertical-align:middle}', ' .near td.end{text-align:left}', ' .chips select{width:96px;min-height:25px;padding:0 24px 0 11px;border-radius:999px;background-color:transparent;background-position:right 13px top 10px,right 9px top 10px;color:var(--dim);font-size:max(12px,calc(var(--size,15px) - 2px))}',
    ' td:first-child{white-space:nowrap}', ' td.end .chips{justify-content:flex-end}',
    ' .place .key + .tsbtn{margin-left:6px}',
    ' .four td{white-space:nowrap}', ' .four td:nth-child(3){color:var(--dim)}', ' .sizes td:first-child{width:96px}', ' .sizes .chips{flex-wrap:nowrap}', ' .four input[type=range]{width:72px}', ' .four select{max-width:112px}',
    ' .themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}',
    ' .panel .theme{gap:8px;margin:0;padding:10px;color:var(--text);font:max(12px,calc(var(--size) - .5px)) var(--font);text-align:left;cursor:pointer}',
    ' .panel .theme.on{border-color:var(--acc);color:var(--bright)}',
    ' .sample{display:flex;align-items:flex-end;gap:4px;box-sizing:border-box;height:44px;padding:6px;border:1px solid rgba(127,127,127,.3);border-radius:6px}',
    ' .sample i{width:30px;height:6px;border-radius:3px}', ' .sample i + i{width:18px;opacity:.5}',
    ' .panel .swatch{box-sizing:border-box;width:22px;height:22px;margin:0 4px 0 0;padding:0;border:1px solid rgba(127,127,127,.5);border-radius:6px;vertical-align:middle;cursor:pointer}',
    ' .hex{width:88px}',
    ' td.mixer{height:auto;white-space:normal;padding:8px 10px 12px}', ' .mixer label{display:inline-flex;align-items:center;gap:8px;margin:10px 12px 0 0;color:var(--dim)}', ' .mixer input[type=range]{width:74px}',
    ' .said{position:absolute;left:50%;bottom:8px;z-index:3;transform:translateX(-50%);padding:8px 16px;border:1px solid var(--edge);border-radius:var(--round);background:var(--bg1);color:var(--bright)}',
    ' .said:empty{display:none}', ' .said.no{border-color:var(--bad);color:var(--bad)}',
    ' .over{position:absolute;inset:0;z-index:4;display:grid;place-items:center;border-radius:inherit;background:var(--over)}',
    ' .ask{position:relative;box-sizing:border-box;display:flex;flex-direction:column;gap:14px;width:420px;max-width:100%;padding:24px 26px;border-radius:var(--round);background:var(--bg1);box-shadow:0 18px 50px rgba(0,0,0,.6)}',
    ' .ask .name{color:var(--bright);font:max(12px,calc(var(--size) + 4px)) var(--head)}'
  ].map(function (line) {
    var at = line.indexOf('{');
    return line.slice(0, at).split(/,(?![^(]*\))/).map(function (s) { return R + s; }).join(',') + line.slice(at);
  }).join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML = '<div class="panel"><div class="top"><h2>Settings</h2><button type="button" class="tsbtn" id="' + ID + '-close">Close</button></div>' +
      '<div class="cols"><div class="side" id="' + ID + '-nav"></div><div class="page" id="' + ID + '-page"></div></div>' +
      '<div class="said" id="' + ID + '-said" role="status"></div><div id="' + ID + '-taken"></div></div>';
    document.body.appendChild(root);
    root.querySelector('#' + ID + '-close').onclick = close;
    root.addEventListener('click', pressed);
    root.addEventListener('change', changed);
    root.addEventListener('input', sliding);
    // Before the menu's own handler, so Escape gives up listening and not the menu.
    document.addEventListener('keydown', heard, true);
    document.addEventListener('mousedown', clickedKey, true);
    return root;
  }

  /*
    The page hears its own keys: while the browser holds the keyboard no
    plugin sees one (see thornswood-bridge.js). Listening, the next key is the
    answer and Escape gives up.
  */
  function heard(ev) {
    if (!shown) { return; }
    var k = String(ev.key || '');
    if (listening) {
      ev.preventDefault(); ev.stopPropagation();
      if (k === 'Escape') { listening = ''; draw(); return; }
      if (takesChords(listening) && ['Shift', 'Control', 'Alt'].indexOf(k) >= 0) { return; }
      var code = codeOfKey(ev);
      if (code < 0) { state.said = 'That key cannot be used here.'; state.bad = true; draw(); return; }
      answer(takesChords(listening) ? chordOf(code, ev) : code);
      return;
    }
    if (k !== 'Escape') { return; }
    if (state.taken) { ev.preventDefault(); ev.stopPropagation(); state.taken = null; draw(); return; }
    if (!escHost) { ev.preventDefault(); close(); }
  }
  /*
    The wheel's button and the two thumb buttons. The game's browser sends the
    page left, right and middle; the front hands the thumb buttons over with
    captureThumbButton. Left and right are never taken.
  */
  function clickedKey(ev) {
    if (!shown || !listening || [1, 3, 4].indexOf(ev.button) < 0) { return; }
    ev.preventDefault();
    var code = ev.button === 1 ? 258 : ev.button === 3 ? 259 : 260;
    answer(takesChords(listening) ? chordOf(code, ev) : code);
  }
  function captureThumbButton(code, chord) {
    if (!shown || !listening || (code !== 259 && code !== 260)) { return false; }
    answer(takesChords(listening) && Number(chord) > 0 ? chord : code);
    return true;
  }
  function answer(code) {
    var at = listening;
    listening = '';
    draw();
    tell('set ' + at + ' ' + code);
  }

  // -- what a press does
  function paint(name, colour) {
    var own = COLOURS.filter(function (c) { return c[0] === name; })[0];
    if (!own || state.menuLook.theme === theme.OWN) { tell('set ' + name + ' ' + colour); return; }
    // Your own colours start from the theme that was on.
    tell('many MenuTheme=' + theme.OWN + ' ' + COLOURS.map(function (c) {
      return c[0] + '=' + (c[0] === name ? colour : parseInt(colourOf(c).slice(1), 16));
    }).join(' '));
  }
  var DOES = {
    tab: function (what) { goTo(what); },
    set: function (what) { listening = ''; tell('set ' + what); },
    listen: function (what) { listening = listening === what ? '' : what; surely = false; state.said = ''; draw(); },
    use: function (what) { state.taken = null; tell('use ' + what); draw(); },
    again: function (what) { state.taken = null; listening = what; draw(); },
    sure: function () { surely = true; draw(); },
    unsure: function () { surely = false; draw(); },
    reset: function (what) { surely = false; tell('reset ' + what); draw(); },
    colour: function (what) { colourOpen = colourOpen === what ? '' : what; draw(); },
    paint: function (what) { var b = what.split(' '); paint(b[0], Number(b[1])); },
    first: function (what) { window.thornswoodMenu.firstSteps(what === 'show'); },
    choose: function (what) { var b = what.split(' '); party().choose(b[0], b[1] === '1'); }
  };
  function pressed(ev) {
    var b = ev.target.closest ? ev.target.closest('[data-do]') : null;
    if (b && root.contains(b)) { DOES[b.getAttribute('data-do')](b.getAttribute('data-what')); }
  }
  function changed(ev) {
    var t = ev.target, name = t.getAttribute('data-set'), mix = t.getAttribute('data-mix'), hex = t.getAttribute('data-hex');
    if (hex) {
      var m = /^#?([0-9a-f]{6})$/i.exec(String(t.value).trim());
      if (m) { paint(hex, parseInt(m[1], 16)); } else { state.said = 'Six letters or numbers, as #d9b25f.'; state.bad = true; draw(); }
      return;
    }
    if (mix) { paint(mix, mixed(mix)); return; }
    if (!name) { return; }
    if (name === 'microphone') { tell('microphone ' + JSON.stringify(t.value)); return; }
    if (name === 'MenuOpens' && !t.value) { return; }
    tell('set ' + name + ' ' + (name === 'MenuOpacity' ? 100 - Number(t.value) : t.value));
  }
  function mixed(name) {
    var n = 0, list = root.querySelectorAll('input[data-mix="' + name + '"]');
    for (var i = 0; i < list.length; i++) { n |= Number(list[i].value) << Number(list[i].getAttribute('data-shift')); }
    return n;
  }
  /* A slider being dragged says its number, and shows a look at once; it is kept when it is let go. */
  function sliding(ev) {
    var t = ev.target;
    if (t.type !== 'range') { return; }
    t.style.setProperty('--at', full(Number(t.value), Number(t.min), Number(t.max)));
    var name = t.getAttribute('data-set'), mix = t.getAttribute('data-mix');
    var much = t.nextElementSibling;
    if (name && much && much.className === 'much') { much.textContent = name === 'Fov' ? fovLabel(t.value) : t.value + '%'; }
    if (name === 'MenuOpacity') { theme.set(Object.assign({}, state.menuLook, { opacity: 100 - Number(t.value) })); }
    if (mix) {
      var c = mixed(mix), at = root.querySelector('button.swatch[data-what="' + mix + '"]'), box = root.querySelector('input[data-hex="' + mix + '"]');
      if (at) { at.style.background = theme.hex(c); }
      if (box) { box.value = theme.hex(c); }
    }
  }

  function goTo(id) { listening = ''; surely = false; colourOpen = ''; state.said = ''; state.taken = null; tab = id; draw(true); }

  function draw(fresh) {
    if (!root) { return; }
    var pages = TABS.filter(function (t) { return escHost || (t[0] !== 'panels' && t[0] !== 'look'); });
    if (!pages.some(function (t) { return t[0] === tab; })) { tab = 'keys'; }
    put('nav', pages.map(function (t) {
      return '<button type="button" class="pictured' + (t[0] === tab ? ' on" aria-current="page"' : '"') + ' data-do="tab" data-what="' + t[0] + '">' + window.thornswoodIcons.html('settings-' + t[0]) + t[1] + '</button>';
    }).join(''));
    put('page', PAGES[tab](), tab);
    if (fresh) { root.querySelector('#' + ID + '-page').scrollTop = 0; }
    var said = root.querySelector('#' + ID + '-said');
    said.className = 'said' + (state.bad ? ' no' : '');
    said.textContent = state.said;
    put('taken', takenBox());
    if (window.thornswoodThorns) window.thornswoodThorns.put(root.querySelector('.ask'), { size: 0.42, foot: false });
  }
  /* In place, so what has the keyboard keeps it (thornswoodDialog.patch). */
  function put(part, html, subject) {
    var host = root.querySelector('#' + ID + '-' + part);
    if (window.thornswoodDialog && window.thornswoodDialog.patch) { window.thornswoodDialog.patch(host, html, subject); } else { host.innerHTML = html; }
  }

  /* Everything as the file has it, from the front, with what happened. */
  function setState(s) {
    if (!s || typeof s !== 'object') { return; }
    for (var k in s) { state[k] = s[k]; }
    state.menuLook = theme.clean(state.menuLook);
    if (shown) { draw(); }
  }
  /* A new ping from the front, while the panel is up (#9081). */
  function setPing(p) {
    state.ping = p && typeof p === 'object' ? p : null;
    if (shown && tab === 'connection') { draw(); }
  }

  /* For the menu's search: every row by its words, and where it is. */
  function find(words) {
    var out = [];
    function add(page, labels) {
      labels.forEach(function (label) {
        if (label.toLowerCase().indexOf(words) < 0) return;
        out.push({ label: label, where: 'Settings \u203a ' + TABS.filter(function (t) { return t[0] === page; })[0][1], go: function () {
          window.thornswoodMenu.openTab('settings'); goTo(page);
        } });
      });
    }
    function second(r) { return r[1]; }
    TABS.forEach(function (t) { add(t[0], [t[1]]); });
    add('keys', KEYS.concat(LOOK_KEYS, THING_KEYS, OTHER_KEYS).map(second));
    add('look', ['Theme', 'Font', 'Headings', 'Size', 'Scale', 'Width', 'Height', 'Font size', 'Corners', 'Transparency', 'Colours', 'Opens At', 'Uses This Look']);
    add('chat', ['Fade after, seconds']);
    add('voice', ['Push to talk', 'Starts in', 'Your voice as words, speech to text', 'Marks over the head of who is talking']);
    add('screen', ['Names over other people', 'Your own name', 'Needs bars', 'First steps', 'Field of view', 'Look prompt rows']);
    return out;
  }
  /* The tab a key press in the menu is for, or '' (Panel keys). */
  function tabOfKey(ev) {
    var code = codeOfKey(ev);
    if (code < 0) { return ''; }
    code = chordOf(code, ev);
    for (var key in state.menuTabs) { if (state.menuTabs[key].indexOf(code) >= 0) { return key; } }
    return '';
  }

  function open() {
    if (!escHost && window.thornswoodMenu && window.thornswoodMenu.openExisting) { if (window.thornswoodMenu.openExisting('settings')) return; }
    build();
    goTo(tab);
    if (shown) { return; }
    shown = true;
    root.className = 'on';
    if (window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }
  function close() {
    if (escHost && window.thornswoodMenu) { window.thornswoodMenu.requestClose(); return; }
    if (!shown) { return; }
    shown = false;
    listening = '';
    root.className = '';
    tell('closed');
  }
  function toggle() { if (shown) { close(); } else { open(); } }

  window.thornswoodSettings = {
    attachEsc: function (host) {
      build(); escHost = host; host.appendChild(root); shown = true; root.className = 'on esc-embedded themed';
      goTo(tab); tell('up'); return true;
    },
    detachEsc: function () {
      if (!escHost) return;
      escHost = null; shown = false; listening = ''; state.taken = null; document.body.appendChild(root); root.className = '';
      tell('down');
    },
    refresh: function () { if (shown) draw(); },
    open: open, close: close, toggle: toggle, setState: setState, setPing: setPing, find: find, tabOfKey: tabOfKey,
    captureThumbButton: captureThumbButton,
    isOpen: function () { return shown; },
    // For the harness: the rows and the names, read rather than retyped.
    KEYS: KEYS.concat(THING_KEYS, OTHER_KEYS), LOOK_KEYS: LOOK_KEYS, MODS: MODS, nameOf: nameOf
  };
  build();
  tell('ready');
})();
