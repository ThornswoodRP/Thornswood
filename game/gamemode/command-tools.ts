// Every command a person can type, in one list: /help, the chat box's
// suggestions and the staff lists all read it (#6731, #10369).
// Only modules loaded by the server can register an implemented command.
(function () {
  'use strict';
  var g = globalThis;
  var levels = { playtester: 1, staff: 2, admin: 3 };
  var refresh = 0;
  var modules = Object.create(null), routes = Object.create(null), entries = [];

  function register(id, definition) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || modules[id] || !definition ||
        typeof definition.command !== 'function' || !Array.isArray(definition.help) || !definition.help.length) {
      throw new Error('A command module needs a unique name, a handler and help entries.');
    }
    var own = Object.create(null);
    var added = definition.help.map(function (entry) {
      if (!entry || typeof entry.word !== 'string' || !/^\/[a-z][a-z0-9-]*$/.test(entry.word) ||
          typeof entry.role !== 'string' ||
          !Object.prototype.hasOwnProperty.call(levels, entry.role) ||
          typeof entry.syntax !== 'string' || !entry.syntax.trim() ||
          typeof entry.text !== 'string' || !entry.text.trim() || routes[entry.word] || own[entry.word + '|' + entry.role]) {
        throw new Error('Command help needs a unique command, a known role, syntax and a description.');
      }
      own[entry.word + '|' + entry.role] = true;
      return { word: entry.word, role: entry.role, syntax: entry.syntax, text: entry.text, page: entry.page === true };
    });
    modules[id] = definition.command;
    added.forEach(function (entry) {
      if (!routes[entry.word] || levels[entry.role] < levels[routes[entry.word].role]) {
        routes[entry.word] = { handler: definition.command, role: entry.role };
      }
      entries.push(entry);
      if (WORDS.indexOf(entry.word) === -1) { WORDS.push(entry.word); }
    });
    refresh++;
  }

  function command(cmd, word, parts, pid, actorId) {
    var route = routes[word];
    if (!route) { return false; }
    var staff = g.__thornswoodStaff;
    if (!staff) { throw new Error('The staff authorization boundary is not available.'); }
    var refused = staff.authorizeTool(cmd, pid, actorId, route.role);
    if (refused) { staff.tell(pid, refused); return true; }
    route.handler(cmd, word, parts, pid, actorId);
    return true;
  }

  /*
    WHAT ANYBODY CAN TYPE is PLAYER_WORDS (chat-commands.ts), in its order;
    this says what each one does. more is the other spellings the server
    answers.
  */
  var about = {
    '/help': { more: ['/commands'], syntax: '/help [command]', text: 'Your commands, or how to use one.' },
    '/stuck': { syntax: '/stuck', text: 'Get out of a wedged spot.' },
    '/helpme': { more: ['/help-me'], syntax: '/helpme <what>', text: 'Ask staff for help.' },
    '/report': { syntax: '/report <person> <what>', text: 'Report somebody to staff.' },
    '/me': { syntax: '/me <what you do>', text: 'Do something.' },
    '/do': { syntax: '/do <what is there>', text: 'Describe the scene.' },
    '/w': { more: ['/whisper'], syntax: '/w <words>', text: 'Whisper.' },
    '/s': { more: ['/shout'], syntax: '/s <words>', text: 'Shout.' },
    '/y': { more: ['/yell'], syntax: '/y <words>', text: 'Shout.' },
    '/ooc': { more: ['/o'], syntax: '/ooc <words>', text: 'Talk out of character.' },
    '/p': { syntax: '/p <words>', text: 'Talk to your party.' },
    '/f': { syntax: '/f <words>', text: 'Talk to your faction or court.' },
    '/b': { syntax: '/b <words>', text: 'Talk to your business.' },
    '/roll': { more: ['/r'], syntax: '/roll [dice]', text: 'Roll dice: 20, 6x3 or 3d6.' },
    '/needs': { more: ['/need'], syntax: '/needs', text: 'Your hunger, thirst, rest and warmth.' },
    '/dungeons': { syntax: '/dungeons', text: 'Build a dungeon.' }
  };
  var anybody = PLAYER_WORDS.map(function (word) { return Object.assign({ word: word }, about[word]); });

  // Implemented by the router and the staff blocks rather than registered.
  // A row a form. key is the staff right it asks for where its word has none
  // of its own in staff-permissions.ts, and on the one server that answers it.
  var routed = [
    { word: '/give', role: 'playtester', syntax: '/give <item> [count]', text: 'Give yourself an item: /give iron ore 5.' },
    { word: '/spawn', role: 'playtester', syntax: '/spawn <creature> [count] [keep]', text: 'Spawn nearby: /spawn troll 2.' },
    { word: '/tp', role: 'playtester', syntax: '/tp <place>', text: 'Move yourself: /tp whiterun. /tp lists places.' },
    { word: '/goto', role: 'playtester', syntax: '/goto <place>', text: 'The same as /tp.' },
    { word: '/where', role: 'playtester', syntax: '/where', text: 'Your location and facing.' },
    { word: '/silence', role: 'staff', syntax: '/silence <person> [length] [why]', text: 'Stop their speech, 30 minutes if you give no length.' },
    { word: '/unsilence', role: 'staff', syntax: '/unsilence <person>', text: 'Give their speech back.' },
    { word: '/freeze', role: 'staff', syntax: '/freeze <person> [why]', text: 'Hold them in place.' },
    { word: '/unfreeze', role: 'staff', syntax: '/unfreeze <person>', text: 'Release them.' },
    { word: '/to', role: 'staff', syntax: '/to <place or person>', text: 'Move yourself.' },
    { word: '/to', role: 'staff', syntax: '/to <person> <place, person or here>', text: 'Move them: /to #123456789 Whiterun.' },
    { word: '/goto', role: 'staff', syntax: '/goto <person>', text: 'Move yourself to them.' },
    { word: '/bring', role: 'staff', syntax: '/bring <person>', text: 'Move them to you.' },
    { word: '/tp', role: 'staff', syntax: '/tp <person> <place or person>', text: 'Move them.' },
    { word: '/testroom', role: 'staff', on: 'dev', syntax: '/testroom [back]', text: 'Go to the crafting room, or back.' },
    { word: '/give', role: 'staff', syntax: '/give <person> <item> [count]', text: 'Give them an item.' },
    { word: '/spawn', role: 'staff', syntax: '/spawn <creature> [count] on <person> [keep]', text: 'Spawn beside them.' },
    { word: '/spawnat', role: 'staff', syntax: '/spawnat <person> <creature> [count] [keep]', text: 'Spawn beside them.' },
    { word: '/despawn', role: 'staff', syntax: '/despawn', text: 'Remove the nearest spawned creature.' },
    { word: '/warn', role: 'staff', syntax: '/warn <person> <why>', text: 'Warn them.' },
    { word: '/kick', role: 'staff', syntax: '/kick <person> [why]', text: 'End their session.' },
    { word: '/ban', role: 'staff', syntax: '/ban <person> <length> <why>', text: 'Ban this character: 30m, 2h, 3d, 1w or forever.' },
    { word: '/unban', role: 'staff', syntax: '/unban <person>', text: 'Lift the ban on this character.' },
    { word: '/banaccount', role: 'staff', syntax: '/banaccount <person> <length> <why>', text: 'Ban their whole account.' },
    { word: '/unbanaccount', role: 'staff', syntax: '/unbanaccount <person>', text: 'Lift the ban on their account.' },
    { word: '/banish', role: 'staff', syntax: '/banish <person> <realm> <length> <why>', text: 'Hold them in the Misty Grove or Pelagius\' Mind.' },
    { word: '/unbanish', role: 'staff', syntax: '/unbanish <person>', text: 'End it.' },
    { word: '/pk', role: 'staff', syntax: '/pk <person> <why>', text: 'Kill a character for good; they play on only in the Soul Cairn.' },
    { word: '/note', role: 'staff', syntax: '/note <person> <text>', text: 'Keep a staff note on them.' },
    { word: '/hurt', role: 'staff', syntax: '/hurt <person> [what]', text: 'Their wounds, or give them one.' },
    { word: '/unclaim', role: 'staff', syntax: '/unclaim <person> [property, farm, storage or all]', text: 'What they hold, or end that claim.' },
    { word: '/book', role: 'staff', key: '', syntax: '/book reward <good> [gold or start]', text: 'What a good pays in guild work.' },
    { word: '/fishingspot', role: 'staff', key: 'world', syntax: '/fishingspot add <name>', text: 'Put a fishing spot where you stand.' },
    { word: '/fishingspot', role: 'staff', key: 'world', syntax: '/fishingspot remove <name>', text: 'Take one away.' },
    { word: '/fishingspot', role: 'staff', key: 'world', syntax: '/fishingspot list', text: 'List them.' },
    { word: '/watchtrade', role: 'admin', syntax: '/watchtrade <person>', text: 'Watch the trade they are in. It is logged.' },
    { word: '/unpk', role: 'admin', syntax: '/unpk <person or character> <why>', text: 'Undo a permanent death made by mistake.' },
    { word: '/embassy', role: 'admin', key: 'world', syntax: '/embassy', text: 'The embassy roll.' },
    { word: '/embassy', role: 'admin', key: 'world', syntax: '/embassy add <name> [armed]', text: 'Put them on it.' },
    { word: '/embassy', role: 'admin', key: 'world', syntax: '/embassy arm, disarm or remove <name>', text: 'Change or end their place.' },
    { word: '/remnant', role: 'admin', key: 'world', syntax: '/remnant', text: 'The Thalmor remnant roll.' },
    { word: '/remnant', role: 'admin', key: 'world', syntax: '/remnant add or remove <name>', text: 'Put them on it, or take them off.' }
  ];

  // A row whose line a page of the Esc menu sends (page) is nobody's to type.
  function typed() { return routed.concat(entries.filter(function (row) { return !row.page; })); }

  // Asked the way authorizeTool asks it, so a command is named to exactly the
  // people it then answers.
  function may(pid, row) {
    var policy = g.__thornswoodStaffPermissions, roles = g.__thornswoodCommandRoles;
    if (row.on && row.on !== policy.realm()) { return false; }
    var key = row.key === undefined ? policy.forCommand(row.word, [row.word]) : row.key;
    return key ? policy.allows(pid, key, row.role) : !!roles[row.role](pid);
  }
  function rowsFor(pid) {
    return anybody.concat(typed().filter(function (row) { return may(pid, row); }));
  }

  /** What the chat box suggests from: word, how it is used, what it does. */
  function list(pid) {
    return rowsFor(pid).map(function (row) { return { word: row.word, syntax: row.syntax, text: row.text }; });
  }
  /** Moves when list(pid) can: their rights, or a command registered since. */
  function mark(pid) { return refresh + '|' + g.__thornswoodStaffPermissions.mark(pid); }

  /*
    THE ANSWER TO /help (#10369): every command this person can type, by who
    it is for, each word once and in the lowest group that has it. /help
    <command> is how that one is used.
  */
  function answer(pid, asked) {
    var rows = rowsFor(pid);
    if (asked) {
      var word = '/' + String(asked).toLowerCase().replace(/^\/+/, '');
      var of = rows.filter(function (row) { return row.word === word || (row.more && row.more.indexOf(word) !== -1); });
      return of.length ? of.map(line) : ['You have no ' + word.slice(0, 30) + ' command. /help lists yours.'];
    }
    var seen = Object.create(null);
    return [['', 'Yours'], ['playtester', 'Testing'], ['staff', 'Staff'], ['admin', 'Admin']].map(function (group) {
      var words = rows.filter(function (row) { return (row.role || '') === group[0] && !seen[row.word] && (seen[row.word] = true); })
        .map(function (row) { return row.word; });
      return words.length ? group[1] + ': ' + words.join(' ') : '';
    }).filter(Boolean).concat('/help <command> says how to use one. The rest is in Esc, Help.');
  }
  function line(row) { return row.syntax + ': ' + row.text; }

  g.__thornswoodCommandTools = { register: register, command: command, answer: answer, list: list, mark: mark };

  function showHelp(cmd, word, parts, pid, actorId) {
    var role = word === '/adminhelp' ? 'admin' : word === '/staffhelp' ? 'staff' : 'playtester';
    var staff = g.__thornswoodStaff;
    if (parts.length !== 1) { staff.tell(pid, 'Usage: ' + word); return true; }
    staff.tell(pid, role === 'admin' ? 'Admin commands' : role === 'staff' ? 'Staff commands' : 'Playtest commands');
    typed().filter(function (row) { return levels[row.role] <= levels[role] && may(pid, row); })
      .forEach(function (row) { staff.tell(pid, line(row)); });
    return true;
  }
  register('help', {
    command: showHelp,
    help: [
      { word: '/testhelp', role: 'playtester', syntax: '/testhelp', text: 'How each testing command is used.' },
      { word: '/staffhelp', role: 'staff', syntax: '/staffhelp', text: 'How each staff command is used.' },
      { word: '/adminhelp', role: 'admin', syntax: '/adminhelp', text: 'How every command is used.' }
    ]
  });
})();
