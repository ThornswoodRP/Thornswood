// ---------------------------------------------------------------------------
// Thornswood front: the one plugin that owns the browser.
//
// There is exactly one browser and three things wanted it. The emote wheel
// called loadUrl on a page of its own, which replaced the chat and the names
// above heads; whichever called loadUrl last won, and since the wheel opens
// later than the front starts, the wheel always won. That is why the chat never
// appeared even after the files were installed.
//
// So one page is loaded, once, by this file, and everything else mounts itself
// into it as an overlay. Nobody else calls loadUrl, nobody else sets visible,
// and nobody else sets focused.
//
// It also fixes the address. SkyrimPlatform's default is the bare string
// 'file:///Data/Platform/UI/index.html', which CEF reads from the filesystem
// root: C:\Data\Platform\UI, which does not exist on any install. Plugins run
// in the game's own Node instance with the game folder as the working
// directory, so cwd is the anchor.
//
// Plugins share a global scope. A top level `function log()` becomes a property
// of that shared object and the last plugin loaded silently replaces everybody
// else's. Every plugin here is wrapped so nothing leaks, and anything
// deliberately shared goes on globalThis.Thornswood by name.
// ---------------------------------------------------------------------------

(function () {
  'use strict';

  // ------------------------------------------------------------ whose game ----
  // Skyrim Platform loads every plugin in Data/Platform/Plugins, whichever server
  // skymp5-client is about to join. Somebody who also plays another server starts
  // it from this same Skyrim, so on 2026-09-16 Thornswood's voice indicator sat
  // on top of that server's menu. Whichever launcher ran last wrote
  // skymp5-client-settings.txt, and its server-ip says whose game this is. Not
  // ours: this file does nothing at all. Unreadable: carry on, as before.
  //
  // Ours is the address in Thornswood.ini's ServerAddress line when there is
  // one, and the game's own name below when there is not. Since #8908 the
  // launcher writes the address it looked that name up to into server-ip, so
  // the game needs no lookup of its own, with the name beside it as
  // thornswood-name and the address it wrote as thornswood-address. A
  // server-ip that is still that address is read as the name; one another
  // launcher wrote over it is not. The launcher looks the name up at every
  // Play, so a server move is still a DNS record and nothing here (#3690).
  //
  // This is the one copy (issue #485). The other plugins in game/plugins hold
  // no check of their own: this file publishes it below as
  // globalThis.Thornswood.whoseGame, only once it has said ours, and each of
  // them asks it on the first tick and stays idle when it is not there.
  // tests/test-whose-game-gate.js holds that together.
  if (!thornswoodGame()) { return; }
  function thornswoodGame() {
    const ours = ['play.thornswood.net'];
    let ip = '';
    try {
      const fs = require('fs');
      try {
        const m = fs.readFileSync('Data/SKSE/Plugins/Thornswood.ini', 'utf8')
          .match(/^\s*ServerAddress\s*=\s*([^\s;]+)/m);
        if (m) { ours.push(m[1]); }
      } catch (e) { }
      let raw = fs.readFileSync('Data/Platform/Plugins/skymp5-client-settings.txt', 'utf8');
      if (raw.charCodeAt(0) === 0xFEFF) { raw = raw.slice(1); }
      const doc = JSON.parse(raw) || {};
      ip = String(doc['server-ip'] || '').trim();
      const wrote = String(doc['thornswood-address'] || '').trim();
      const named = String(doc['thornswood-name'] || '').trim();
      if (ip && named && ip === wrote) { ip = named; }
    } catch (e) { return true; }
    if (ip && ours.indexOf(ip) < 0) {
      try { skyrimPlatform.printConsole('[thornswood] the client points at ' + ip + ', not this server. Every Thornswood plugin idle.'); } catch (e) { }
      return false;
    }
    // The client can point at us and this still not be our session: another
    // server's launcher that never rewrites the client settings leaves our
    // address in them. So the launcher leaves a note when it starts the game
    // and takes it away when the game closes. No fresh note, not our session.
    try {
      const note = String(require('fs').readFileSync('Data/Platform/thornswood-session.txt', 'utf8')).trim();
      const first = note.split(/\s+/)[0];
      let when = Number(first);           // unix milliseconds from the launcher
      if (!isFinite(when) || when < 1e12) { when = Date.parse(first); }
      if (isFinite(when) && Math.abs(Date.now() - when) < 24 * 3600 * 1000) { return true; }
      try { skyrimPlatform.printConsole('[thornswood] the launcher\'s session note is stale, so this is another server\'s session. Every Thornswood plugin idle.'); } catch (e) { }
    } catch (e) {
      try { skyrimPlatform.printConsole('[thornswood] the launcher left no session note, so this is another server\'s session. Every Thornswood plugin idle.'); } catch (e2) { }
    }
    return false;
  }

  const sp = skyrimPlatform;

  const T = (globalThis.Thornswood = globalThis.Thornswood || {});
  // The whose-game check, for the other plugins (see above). Published before
  // the line under it, so a second load of this file hands over a current copy.
  T.whoseGame = thornswoodGame;
  if (T.front) return;      // already loaded, do not load the page twice
  T.front = true;
  // Each other plugin that reads Thornswood.ini puts a reader here, and the
  // Settings panel's changes are handed to every one (applySettings, #3126).
  T.settingsListeners = T.settingsListeners || [];

  const UI_PATH = 'Data/Platform/UI/index.html';
  const OVERLAYS = ['thornswood-theme.js', 'thornswood-icons.js', 'thornswood-chat.js', 'thornswood-emotes.js', 'thornswood-voice.js',
                    'thornswood-profession-guides.js', 'thornswood-skills.js', 'thornswood-party.js',
                    'thornswood-journal.js', 'thornswood-board.js', 'thornswood-trade.js', 'thornswood-merchant.js',
                    'thornswood-repair.js', 'thornswood-treat.js', 'thornswood-maneuvers.js', 'thornswood-ride.js',
                    'thornswood-help.js', 'thornswood-settings.js', 'thornswood-afk.js', 'thornswood-box.js', 'thornswood-ship.js',
                    'thornswood-preserve.js', 'thornswood-furniture.js', 'thornswood-stall.js', 'thornswood-dungeon.js',
                    'thornswood-loot.js', 'thornswood-dungeons.js', 'thornswood-carcass.js', 'thornswood-pet.js', 'thornswood-fishing.js', 'thornswood-hallboard.js',
                    // The Esc menu: what its pages share, a file for each page, and the frame last.
                    'thornswood-menu-kit.js', 'thornswood-menu-parts.js', 'thornswood-menu-choices.js', 'thornswood-menu-staff-pages.js', 'thornswood-menu-staff-front.js', 'thornswood-menu-rule-tables.js', 'thornswood-menu-rules.js', 'thornswood-menu-race-base.js',
                    'thornswood-menu-combat.js', 'thornswood-menu-fees.js', 'thornswood-menu-roles.js',
                    'thornswood-menu-server.js', 'thornswood-menu-staff-trades.js', 'thornswood-menu-engine.js',
                    'thornswood-menu-company.js', 'thornswood-menu-down.js', 'thornswood-menu-staff-online.js',
                    'thornswood-menu-staff-claims.js', 'thornswood-menu-staff-rents.js', 'thornswood-menu-staff-progression.js',
                    'thornswood-menu-staff-give.js', 'thornswood-menu-staff-record.js',
                    'thornswood-menu-transport.js', 'thornswood-menu-doors.js', 'thornswood-menu-war.js',
                    'thornswood-menu-boards.js', 'thornswood-menu-staff-boards.js', 'thornswood-menu-staff-loot.js', 'thornswood-menu-jail.js', 'thornswood-menu-office.js',
                    'thornswood-menu-quests.js', 'thornswood-menu-staff-reports.js', 'thornswood-menu-records.js',
                    'thornswood-menu-contracts.js', 'thornswood-menu-staff-contracts.js', 'thornswood-menu-health.js', 'thornswood-menu-purse.js',
                    'thornswood-menu-character.js', 'thornswood-menu-start.js', 'thornswood-menu-class.js',
                    'thornswood-menu-tree.js', 'thornswood-menu-spells.js', 'thornswood-menu-alchemy.js',
                    'thornswood-menu-masters.js', 'thornswood-menu-dye.js', 'thornswood-menu-claims.js',
                    'thornswood-menu-online.js', 'thornswood-menu-party.js', 'thornswood-menu-friends.js',
                    'thornswood-menu-journal.js', 'thornswood-menu-world.js', 'thornswood-menu-world-time.js', 'thornswood-menu-world-spawns.js',
                    'thornswood-menu-world-announce.js', 'thornswood-menu-world-patrols.js',
                    'thornswood-menu-world-npcs.js', 'thornswood-menu-world-activity.js', 'thornswood-menu-world-dungeons.js', 'thornswood-menu-world-events.js', 'thornswood-menu-events.js', 'thornswood-menu-letters.js',
                    'thornswood-menu-group.js', 'thornswood-menu-business.js', 'thornswood-menu-court.js',
                    'thornswood-menu-guild.js', 'thornswood-menu-quest-editor.js',
                    'thornswood-menu-tabs.js', 'thornswood-menu.js',
                    'thornswood-creation.js'];
  const LOG_FILE = 'Data/Platform/thornswood-front.log';
  const OUTFIT_FILE = 'Data/Platform/thornswood-outfit.log';
  const INI = 'Data/SKSE/Plugins/Thornswood.ini';
  const CLIENT_SETTINGS = 'Data/Platform/Plugins/skymp5-client-settings.txt';

  const UI_URL = (function () {
    try {
      var root = process.cwd().replace(/\\/g, '/').replace(/\/+$/, '');
      return encodeURI('file:///' + root + '/' + UI_PATH).replace(/#/g, '%23').replace(/\?/g, '%3F');
    } catch (e) {
      return 'file:///' + UI_PATH;
    }
  })();

  // Not under Data/Platform/Plugins. SkyrimPlatform watches that folder and
  // reloads every plugin whenever anything in it changes, so a log file written
  // there is a plugin reload per line: a black screen and a dead keyboard.
  let fsm = null;
  try { fsm = require('fs'); fsm.writeFileSync(LOG_FILE, ''); } catch (e) { fsm = null; }
  // The outfit check's own log (#7628), started afresh with this one.
  let outfitFs = null;
  try { outfitFs = require('fs'); outfitFs.writeFileSync(OUTFIT_FILE, ''); } catch (e) { outfitFs = null; }

  // Every line carries the clock, because a report that the K panel opened
  // late after the face (20 September) had nothing in this log to measure it
  // against: the server's log is timed and this one was not.
  function clock() {
    const d = new Date();
    const two = function (n) { return (n < 10 ? '0' : '') + n; };
    return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' +
           ('00' + d.getMilliseconds()).slice(-3);
  }

  function log() {
    const line = '[front] ' + clock() + ' ' + Array.prototype.slice.call(arguments).join(' ');
    try { sp.printConsole(line); } catch (e) { }
    if (fsm) { try { fsm.appendFileSync(LOG_FILE, line + '\n'); } catch (e) { fsm = null; } }
  }

  /*
    WHAT THE ENGINE'S WORLD CLEANER REMOVED (#8169, #7947). The cleaner takes
    every actor the server does not own out of this game, one a frame, and
    until now said nothing, so somebody flashing into a room could not be
    matched to anybody: a kept trader's placed copy walking in on its own
    schedule, or the shape seen in The Winking Skeever. The engine leaves one
    note per removal in storage, and its n counts them from the start of the
    game, so a note this missed shows as a gap in n.
  */
  let lastCleanerNote = '';
  // No catch: it runs inside the pulse's guard(), which logs what throws.
  function logCleanerRemoval() {
    const note = sp.storage && sp.storage.worldCleanerRemoved;
    if (typeof note !== 'string' || note === lastCleanerNote) { return; }
    lastCleanerNote = note;
    log('world cleaner removed:', note);
  }

  /*
    THE OUTFIT CHECK, IN A SMALL LOG OF ITS OWN (#7628). The launcher sends
    skyrim-platform.log and this plugin's log by their tail, so in a session
    of half an hour or more the login's outfit check was gone from both, and
    #6723 was left with a whole session whose failed check nobody could
    explain. The engine queues every step of each check (the snapshot, the
    waits, ready or failed, the face menu's), each naming what it was still
    waiting for, and they go here as they come, whole and nothing else, so
    the log stays small however long the session runs: about a kilobyte a
    step, five or six steps a check.
    The note the engine leaves for the line below holds only its newest
    record, so two in one frame left that line the second; the queue keeps
    both.
  */
  function logOwnerOutfitChecks() {
    const queue = sp.storage && sp.storage.ownerOutfitChecks;
    if (!Array.isArray(queue) || queue.length === 0) { return; }
    const taken = queue.splice(0, queue.length);
    if (!outfitFs) { return; }
    let text = '';
    for (const record of taken) { text += '[outfit] ' + clock() + ' ' + record + '\n'; }
    try { outfitFs.appendFileSync(OUTFIT_FILE, text); }
    catch (e) { outfitFs = null; log('the outfit check log could not be written, so it stops here:', e); }
  }

  /*
    WHAT THE GAME CHANGED THAT A VIEW PUT BACK (#8486). Every server form's
    view puts the server's state back over the game's own on three clocks
    (a door's open state every 133 ms, switched on and harvested every
    666 ms, an actor another game hosts back to its place every 2 s), and
    nobody has measured what the game changes that they put back, so they
    cannot yet be taken out at a cause. The engine notes each kind it puts
    back once a reference (storage.viewStateCorrections, the last 20, each
    with its n) and counts every one (storage.viewStateCorrectionCount).
    The front writes each new note once, and the count every pulse it moved.
  */
  let lastViewCorrection = 0;
  let lastViewCorrectionList = null;
  // No catch: it runs inside the pulse's guard(), which logs what throws.
  function logViewCorrections() {
    const list = sp.storage && sp.storage.viewStateCorrections;
    if (!Array.isArray(list) || list === lastViewCorrectionList) { return; }
    lastViewCorrectionList = list;
    for (let i = 0; i < list.length; i++) {
      if (typeof list[i] !== 'string') { continue; }
      let n = 0;
      try { n = JSON.parse(list[i]).n; } catch (e) { continue; }
      if (typeof n !== 'number' || n <= lastViewCorrection) { continue; }
      lastViewCorrection = n;
      log('view put back:', list[i]);
    }
  }

  let lastViewCorrectionCount = 0;
  function logViewCorrectionCount() {
    const count = sp.storage && sp.storage.viewStateCorrectionCount;
    if (typeof count !== 'number' || count === lastViewCorrectionCount) { return; }
    lastViewCorrectionCount = count;
    log('views put back so far:', count);
  }

  let lastOwnerOutfitNote = '';
  function logOwnerOutfitTransition() {
    try {
      const note = sp.storage && sp.storage.ownerOutfitDiagnostic;
      if (typeof note !== 'string' || note === lastOwnerOutfitNote) { return; }
      lastOwnerOutfitNote = note;
      log('native outfit:', note);
    } catch (e) { }
  }

  /*
    WHERE THE FRAME GOES, because nobody has ever been able to say.

    Patrick, 21 September: "it's really laggy and I don't know why we need to
    do some performance enhcanments", and on 23 September: it is on BOTH
    servers. That second half is the useful one. The dev server simulates
    interior NPCs only and the live one simulates every NPC in Skyrim, so if
    both feel the same then the number of simulated NPCs is not the cost, and
    the entry on the list says plainly that nothing should be optimised before
    that answer is known.

    What both servers share is this plugin. Every handler it puts on
    sp.on('update') runs EVERY FRAME in skymp5-client, and three of them
    used to do real work every frame before they were given a heartbeat: the
    swing, the skills panel and the door locks, the last of those only on
    23 September.

    So the frame is measured rather than guessed at. Every handler already
    goes through guard(), so this is the one place that can time all of them
    without touching each handler's body. Two Date.now() calls per handler per
    frame is a rounding error against what the handlers themselves do, and the
    report is one line every thirty seconds naming the five that cost the most.

    READ IT AS: worst is the single slowest call, which is what a stutter
    feels like, and total is where the time actually went. A handler that is
    1ms every frame costs more than one that is 40ms once a minute.
  */
  const spent = {};
  let frames = 0;
  // The native isMenuOpen asks the update handlers make every frame (the
  // race and console handlers), said on the frame line as asks a frame (#4478).
  let menuAsks = 0;
  let spentAt = 0;
  const SPENT_EVERY = 30000;

  /*
    AND WHAT THE FRAME LOOKS LIKE, 20 October (#385). The line above said how
    many frames and how much of them was this plugin, and on 17 October in
    Whiterun it said 28 to 45 frames a second with this plugin at 1 to 5% of
    a core, so the rest of the frame went somewhere this line could not see.
    Three more numbers make the same spot with the NPCs on and off decide it:

      longest   the longest gap between two frames, which is what a stutter
                is, and how many gaps were over 50ms. A gap of a second or
                more is a load screen, not a stutter, and is counted apart.
      drawn     how many forms the SkyMP client is keeping in the world for
                the server, and how many of those are actors. Every one is
                updated by the client every frame, and the NPCs are most of
                them, so this is the number the NPC switch moves.
  */
  const HITCH_MS = 50;
  const PAUSE_MS = 1000;
  let frameAt = 0;
  let longestFrame = 0;
  let hitches = 0;
  let pauses = 0;

  function drawnByClient() {
    try {
      /* The engine's storage answers a key nobody set with a function, not
         undefined (the fork's storageProxy.js), so the view is read by type
         (#3333). */
      const view = sp.storage.view;
      const views = (view && typeof view === 'object' && typeof view.getFormViews === 'function')
        ? view.getFormViews() : null;
      if (!views) { return 'not known'; }
      let forms = 0;
      let actors = 0;
      const n = views.getFormViewsArrayLength();
      for (let i = 0; i < n; i++) {
        const v = views.getNthFormView(i);
        if (!v) { continue; }
        forms++;
        const id = v.getLocalRefrId();
        if (id && sp.Actor.from(sp.Game.getFormEx(id))) { actors++; }
      }
      return forms + ' forms, ' + actors + ' of them actors';
    } catch (e) {
      return 'not known (' + e + ')';
    }
  }

  /*
    A HANDLER THAT KEEPS FAILING SAYS SO ONCE, WITH ITS STACK (#4476).

    guard used to write every failure with its whole stack, and log() writes
    each line to disk on the game's own thread. A handler that failed every
    frame wrote about sixty stack traces a second from inside the frame it was
    already slowing. Now a handler's first failure is written with its stack,
    the same failure again is only counted, and the count is one line once its
    thirty seconds are up. A different failure is written with its stack at
    once. After a quiet thirty seconds the next failure is new again, stack
    and all, so a log read later still shows what it was.
  */
  const FAILED_EVERY_MS = 30000;
  const failing = {};
  let failingRows = 0;
  function failedSay(now) {
    for (const k in failing) {
      if (!Object.prototype.hasOwnProperty.call(failing, k)) { continue; }
      const row = failing[k];
      if (now - row.at < FAILED_EVERY_MS) { continue; }
      if (row.again) {
        log(k, 'threw the same ' + row.again + ' more time(s) in ' +
            Math.round((now - row.at) / 1000) + 's:', row.said);
      }
      delete failing[k];
      failingRows--;
    }
  }
  function failed(name, e) {
    const now = Date.now();
    if (failingRows) { failedSay(now); }
    const said = String(e && e.message !== undefined ? e.message : e);
    const row = failing[name];
    if (row && row.said === said) { row.again++; return; }
    if (row) {
      if (row.again) { log(name, 'threw the same ' + row.again + ' more time(s):', row.said); }
    } else {
      failingRows++;
    }
    failing[name] = { said: said, again: 0, at: now };
    log(name, 'threw:', e && e.stack ? e.stack : e);
  }

  function guard(name, fn) {
    return function () {
      const began = Date.now();
      try { return fn.apply(null, arguments); }
      catch (e) { failed(name, e); return undefined; }
      finally {
        const took = Date.now() - began;
        const row = spent[name] || (spent[name] = { ms: 0, runs: 0, worst: 0 });
        row.ms += took;
        row.runs++;
        if (took > row.worst) { row.worst = took; }
      }
    };
  }

  /*
    Counted here rather than inside guard, because guard wraps every handler
    and a frame is one pass through all of them. The 'pulse' handler is the
    one that already runs on a five second beat and is always registered, so
    it is the cheapest honest marker of a frame having happened.
  */
  function frameWent() {
    frames++;
    const now = Date.now();
    // A handler that stopped failing still has its count said (#4476).
    if (failingRows) { failedSay(now); }
    if (frameAt) {
      const gap = now - frameAt;
      if (gap >= PAUSE_MS) { pauses++; }
      else {
        if (gap > longestFrame) { longestFrame = gap; }
        if (gap > HITCH_MS) { hitches++; }
      }
    }
    frameAt = now;
    if (!spentAt) { spentAt = now; return; }
    if (now - spentAt < SPENT_EVERY) { return; }
    const seconds = (now - spentAt) / 1000;
    spentAt = now;

    const rows = [];
    for (const k in spent) {
      if (Object.prototype.hasOwnProperty.call(spent, k)) {
        rows.push({ name: k, ms: spent[k].ms, runs: spent[k].runs, worst: spent[k].worst });
      }
    }
    rows.sort(function (a, b) { return b.ms - a.ms; });
    const total = rows.reduce(function (t, r) { return t + r.ms; }, 0);

    log('frame: ' + Math.round(frames / seconds) + ' updates a second, ' +
        total + 'ms of plugin in ' + Math.round(seconds) + 's (' +
        (total / Math.max(1, seconds) / 10).toFixed(1) + '% of one core), worst five: ' +
        rows.slice(0, 5).map(function (r) {
          return r.name + ' ' + r.ms + 'ms/' + r.runs + ' runs, worst ' + r.worst + 'ms';
        }).join('; ') +
        '; longest frame ' + longestFrame + 'ms, ' + hitches + ' over ' + HITCH_MS + 'ms, ' +
        pauses + ' pause(s) of a second or more; ' +
        (menuAsks / Math.max(1, frames)).toFixed(2) + ' menu asks a frame; the client draws ' + drawnByClient());
    log(readingsLine(now));

    for (const k in spent) {
      if (Object.prototype.hasOwnProperty.call(spent, k)) {
        spent[k].ms = 0; spent[k].runs = 0; spent[k].worst = 0;
      }
    }
    frames = 0;
    menuAsks = 0;
    longestFrame = 0;
    hitches = 0;
    pauses = 0;
  }

  /*
    PING AND PAGE SPEED, IN THE SESSION LOG (#9081).

    A lag report said "it lags" and nothing else: no ping was shown anywhere
    and the page's own speed was never measured. Now this log, which the
    launcher sends with the session, carries one line every thirty seconds
    beside the frame line:

      ping      this person's round trip to the game server as the server's
                transport measured it, handed over by the gamemode every 5 s
                (thornswoodPing): the newest, the transport's average of its
                last five, the lowest since joining, and the packets lost
                since joining
      page      the panels' page, measured inside it by thornswood-bridge.js
                and sent here every 30 s: the long tasks (stretches of 50 ms
                or more when the page could do nothing else, so nothing on
                it moved or answered a click) in the last 30 s, the longest,
                how long the page took to load, and its script memory

    READ IT AS: ping high everywhere is the person's link; a page line with
    long tasks is the panels being slow, not the game or the server. The
    Settings panel's Connection tab shows the same numbers to the person.
  */
  let pingNow = null;          // { last, average, lowest, loss, at } or null
  let pageSpeed = null;        // the page's last report, or null
  let settingsShown = false;   // the Settings panel is up, so a new ping goes to it

  globalThis.thornswoodPing = function (v) {
    if (!v || typeof v !== 'object') { return; }
    const num = function (x) { const n = Number(x); return isFinite(n) && n >= 0 ? n : null; };
    const last = num(v.last);
    if (last === null) { return; }
    pingNow = { last: last, average: num(v.average), lowest: num(v.lowest), loss: num(v.loss), at: Date.now() };
    if (settingsShown) { pingToPage(); }
  };

  function pingToPage() {
    T.js('window.thornswoodSettings&&window.thornswoodSettings.setPing&&window.thornswoodSettings.setPing(' +
         JSON.stringify(pingNow) + ');');
  }

  /* The page's report, as the bridge sends it: 'page:speed {json}'. */
  function heardPageSpeed(text) {
    let v = null;
    try {
      v = JSON.parse(text);
    } catch (e) {
      log('page speed: the page sent what could not be read (' + e + '):', String(text).slice(0, 200));
      return;
    }
    if (!v || typeof v !== 'object') { log('page speed: the page sent what could not be read:', String(text).slice(0, 200)); return; }
    pageSpeed = v;
  }

  function readingsLine(now) {
    const n = function (x) { return typeof x === 'number' && isFinite(x) ? x : null; };
    let ping = 'ping not measured yet';
    if (pingNow) {
      ping = 'ping ' + pingNow.last + 'ms (average ' + pingNow.average + ', lowest ' + pingNow.lowest +
             ', loss ' + (n(pingNow.loss) === null ? '?' : pingNow.loss.toFixed(1)) + '%, ' +
             Math.round((now - pingNow.at) / 1000) + 's old)';
    }
    let page = 'page speed not reported yet';
    const p = pageSpeed;
    if (p) {
      page = 'page: ' + (p.longTasks === null ? 'long tasks not measured by this browser'
        : n(p.longTasks) + ' long task(s) in ' + n(p.seconds) + 's, longest ' + n(p.longestMs) + 'ms, ' +
          n(p.blockedMs) + 'ms in all') +
        ', loaded in ' + (n(p.loadMs) === null ? '?' : p.loadMs) + 'ms' +
        (n(p.heapMb) === null ? '' : ', script memory ' + p.heapMb + ' MB');
    }
    return 'readings: ' + ping + '; ' + page;
  }

  T.log = log;

  /**
   * A line in the log.
   *
   * This used to also put every line in the corner of the screen, on the
   * reasoning that a log somebody has to go and find is a round trip and if
   * enter does nothing the reason should be on screen at that moment. That was
   * true while one key was being chased and false the rest of the time, and
   * the rest of the time is what people actually play in. A pulse every five
   * seconds counting keystrokes is not something anybody should be reading
   * over their own game, next to notifications from their actual mods.
   *
   * So the log takes everything and the screen takes nothing, unless somebody
   * deliberately calls the one below.
   */
  function say(text) {
    log(text);
  }

  T.say = say;

  // ------------------------------------------------------ client tables ----
  // The tables this plugin reads that the content build writes out of the
  // load order (#5191): PLACED_WATERS, STALL_SPOTS, NO_BOUNTY_FACTIONS and
  // WET_ROOMS (#8168).
  // Each is a plugin of its own, Data/Platform/Plugins/thornswood-table-*.js
  // (scripts/dev/ClientTables.js), which puts its rows on
  // globalThis.Thornswood.clientTables (T here) as Skyrim Platform loads it.
  // Read when a table is used, not when this file loads, since Skyrim
  // Platform loads the plugins in an order nobody here chooses. One that is
  // not there is said in the log, once, and reads as no rows.
  const clientTableSaid = {};
  function clientTable(name) {
    const all = T.clientTables;
    const rows = all ? all[name] : undefined;
    if (Array.isArray(rows)) { return rows; }
    if (!clientTableSaid[name]) {
      clientTableSaid[name] = true;
      say('client table ' + name + ' is not there: its plugin thornswood-table-' + name.toLowerCase().replace(/_/g, '-') + '.js did not load (#5191)');
    }
    return [];
  }

  /**
   * A line in the corner of the screen, for the handful of things a person
   * needs to be told rather than a log needs to record.
   */
  /*
    ON SCREEN AND IN THE LOG, for the handful of things a person must see.

    This existed, worked and had no callers at all: everything went through
    say(), which is log only. That was right for a week of chasing a keystroke
    and wrong the moment anybody who is not us plays, because a log somebody
    has to go and find is not a message.

    The bar for using it is deliberately high. A notification interrupts
    somebody's game and sits over their screen next to their own mods' ones, so
    it is for a thing that is happening TO them and that they can act on: they
    are on fire, the fire is out, the console is not theirs. Everything else
    stays in the log where it belongs.
  */
  function note(text) {
    try { sp.Debug.notification('ThornsWood: ' + text); } catch (e) { }
    log(text);
  }
  T.note = note;

  T.js = function (src) {
    try { sp.browser.executeJavaScript(src); return true; }
    catch (e) { log('executeJavaScript failed:', e); return false; }
  };

  T.ready = false;

  // ------------------------------------------------------------- settings --
  function readText(p) {
    try { return require('fs').readFileSync(p, 'utf8'); } catch (e) { return ''; }
  }

  /*
    READ OFF THE GAME'S THREAD (#4765, #8344).

    Every sp.on('update') and sp.on('tick') handler runs on the game's thread
    between frames. readText waits there for the disk, and a busy disk
    (antivirus, a download, the launcher writing beside it) holds the frame
    with it. That is fine for a read made once, and wrong for one made every
    second or every few seconds, which is what the join pass sender, the join
    token watch and the line at the menu did.

    So a handler that reads again and again asks one of these instead.
    read() hands each path in turn to sp.readFileInBackground, which the
    fork's SkyrimPlatform reads on a worker thread and answers on a later
    tick (FileReadApi, BackgroundFileReads.h). Tick fires at the main menu as
    well as in the world, so the same reader serves both. take() hands the
    texts over once, trimmed, '' for a file that is not there. One read is
    out at a time: read() while one is out does nothing, and the handler
    asks again on its next turn, as it always did.

    Not fs.readFile: that answers through Node's loop, which SkyrimPlatform
    runs only at the start of an update, so at the menu it never answers.
  */
  function backgroundReader(paths) {
    let out = false;
    let landed = null;
    function readFrom(i, texts) {
      if (i >= paths.length) { out = false; landed = texts; return; }
      sp.readFileInBackground(paths[i], function (text) {
        texts.push(typeof text === 'string' ? text.trim() : '');
        readFrom(i + 1, texts);
      });
    }
    return {
      read: function () {
        if (out) { return; }
        out = true;
        // A throw here is the call itself refused (a bad path, an engine
        // without the reader), which the handler's guard logs; it leaves
        // nothing out.
        try { readFrom(0, []); } catch (e) { out = false; throw e; }
      },
      take: function () {
        const texts = landed;
        landed = null;
        return texts;
      }
    };
  }

  /*
    A whole number out of Thornswood.ini, read the one way every reader of the
    file reads it (#8518). thornswood-front.js, thornswood-voice.js,
    thornswood-emotes.js and thornswood-mark.js carry this function word for
    word, IniNumber in launcher\app\Keys.cs is the same rule, and
    tests\test-8518-ini-numbers.ps1 runs one set of lines through all of them.
    The line is the first one outside a ; or # comment whose name is key, A to
    Z in any case, which is the line the Settings panel rewrites (iniWith in
    the front). Its value is a whole number, a minus sign and up to nine
    digits, with or without a ; or # comment after it. A line that does not
    read that way, or no line, gives the fallback. 0 and -1 are kept as
    written: no key has either code, so a key set to one is not bound.
  */
  function iniNumber(text, key, fallback) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    const low = function (s) { return s.replace(/[A-Z]+/g, function (c) { return c.toLowerCase(); }); };
    const name = low(String(key));
    for (let n = 0; n < lines.length; n++) {
      const t = lines[n].replace(/^[ \t]+|[ \t]+$/g, '');
      if (t[0] === ';' || t[0] === '#') { continue; }
      const at = t.indexOf('=');
      if (at < 0 || low(t.slice(0, at).replace(/[ \t]+$/, '')) !== name) { continue; }
      const m = /^[ \t]*(-?[0-9]{1,9})[ \t]*(?:[;#][\s\S]*)?$/.exec(t.slice(at + 1));
      return m ? Number(m[1]) : fallback;
    }
    return fallback;
  }

  /* Every Thornswood key on Settings, by its name in Thornswood.ini, with what
     a fresh install has it on, and the words that name it. A key kept for one
     place only says which in KEY_PLACES: two keys of two such places are
     never both listened to, so they may be the same one. */
  const SETTINGS_KEYS = {
    ChatKey: 28, CommandKey: 53, PushToTalk: 47, VoiceModeKey: 48, VoiceLockKey: 24, WheelKey: 34,
    ManeuverKey: 10, StopKey: 49, AcceptRequestKey: 201, RefuseRequestKey: 209,
    LockKey: 45, MoldKey: 22, FriendKey: 21, TradeWithKey: 35,
    PageKey: 15, CloseKey: 1, CloseGameKey: 68
  };
  const SETTINGS_LABELS = {
    ChatKey: 'Chat', CommandKey: 'Type a command', PushToTalk: 'Talk', VoiceModeKey: 'Voice distance',
    VoiceLockKey: 'Open microphone', WheelKey: 'Emote wheel', ManeuverKey: 'Maneuvers', StopKey: 'Stop an idle',
    AcceptRequestKey: 'Accept a request', RefuseRequestKey: 'Refuse a request',
    LockKey: 'Claim, lock or pick up', MoldKey: 'Furniture, master keys and repair', FriendKey: 'Preserve food',
    TradeWithKey: 'Tend your own wounds', PageKey: 'Search the wheel', CloseKey: 'Close the wheel',
    CloseGameKey: 'Close Skyrim while making a character'
  };
  const KEY_PLACES = { LockKey: 'things', MoldKey: 'things', FriendKey: 'things', TradeWithKey: 'things',
                       PageKey: 'wheel', CloseKey: 'wheel' };
  /* Heard by the emote wheel's own page, or only while a face is being made: one key each. */
  const ONE_KEY_ONLY = { PageKey: true, CloseKey: true, CloseGameKey: true };

  let ini = readText(INI);
  let CHAT_KEY = iniNumber(ini, 'ChatKey', 28);       // Enter
  // Opens the chat with a slash already in it, ready for a command. /, which
  // is the game's Quick Stats; see STATS_MENU below for why that stays shut.
  let COMMAND_KEY = iniNumber(ini, 'CommandKey', 53);  // /
  const VOICE_PORT = iniNumber(ini, 'VoicePort', 7778);
  /*
    How long the chat stays up after its last line, and whether the needs bars
    are drawn, from the Settings panel in the game (ChatFade and NeedsBars in
    Thornswood.ini, #3126). Both go to the page in window.THORNSWOOD, which is
    where the chat and the bars live, at load and again whenever the panel
    changes one (chatSettingsToPage). 0 is a real answer here: it is the
    chat staying up for good, and iniNumber keeps it. Anything past
    CHAT_FADE_MOST is ten.
  */
  const CHAT_FADE_MOST = 120;
  function chatFadeOf(text) {
    const v = iniNumber(text, 'ChatFade', 10);
    return v >= 0 && v <= CHAT_FADE_MOST ? v : 10;
  }
  function needsBarsOf(text) { return !/^\s*NeedsBars\s*=\s*0\s*$/im.test(text); }
  // Your party on the world map, from the menu's Party page; shown unless PartyMarkers = 0.
  function partyMarkersOf(text) { return !/^\s*PartyMarkers\s*=\s*0\s*$/im.test(text); }
  // The arrows and distances of your party under the compass, shown unless PartyStrip = 0.
  function partyStripOf(text) { return !/^\s*PartyStrip\s*=\s*0\s*$/im.test(text); }
  let CHAT_FADE = chatFadeOf(ini);
  let NEEDS_BARS = needsBarsOf(ini);
  let PARTY_MARKERS = partyMarkersOf(ini);
  let PARTY_STRIP = partyStripOf(ini);
  // Your own name over your own head (#9832), from the same panel; see ownNameToClient.
  function ownNameOf(text) { return !/^\s*OwnName\s*=\s*0\s*$/im.test(text); }
  let OWN_NAME = ownNameOf(ini);
  /*
    How big every panel's words are, in percent (#4474), from the Settings
    panel in the game (TextSize in Thornswood.ini). It goes to the page as
    window.THORNSWOOD.textSize, where thornswood-scale.js scales every panel
    by the screen and then by this. Anything that is not one of the choices
    is 100, as Skyrim draws them now.
  */
  const TEXT_SIZE_CHOICES = [85, 100, 115, 130, 150];
  function textSizeOf(text) {
    const v = iniNumber(text, 'TextSize', 100);
    return TEXT_SIZE_CHOICES.indexOf(v) >= 0 ? v : 100;
  }
  let TEXT_SIZE = textSizeOf(ini);
  /*
    Where voice lives: https://thornswood.net/voice, or /voice-dev on the dev
    build. Written by the launcher at every Play, the same way VoicePort is,
    and always https since #1304, when the raw port it used to fall back to
    was shut and the chat stopped opening anything but wss.
  */
  const VOICE_URL = (function () {
    const m = ini.match(/^\s*VoiceUrl\s*=\s*(\S+)/m);
    return m ? String(m[1]).replace(/\/+$/, '') : '';
  })();
  // Separate from the HTTPS issuer. Old launchers without this key retain
  // the base-derived socket; both early chat and the full overlay need it.
  const VOICE_SOCKET_URL = (function () {
    const m = ini.match(/^\s*VoiceSocketUrl\s*=\s*(\S+)/m);
    return m ? String(m[1]) : '';
  })();
  /*
    Two keys for things in the inventory, by the names they were first given:
    Y salts and smokes food (preservePress), H tends your own wounds
    (treatSelfPress). What is done to a person under the crosshair has a key
    each of its own, in LOOK_ACTIONS below.

    DirectInput scan codes, the same as ChatKey above, because that is what
    buttonEvent hands back.
  */
  let FRIEND_KEY  = iniNumber(ini, 'FriendKey', 21);     // Y, not G: G is the emote wheel (#529)
  let TRADE_KEY   = iniNumber(ini, 'TradeWithKey', 35);  // H
  let ACCEPT_REQUEST_KEY = iniNumber(ini, 'AcceptRequestKey', 201); // Page up
  let REFUSE_REQUEST_KEY = iniNumber(ini, 'RefuseRequestKey', 209); // Page down
  /*
    The key mold, pressed into the lock of the door under the crosshair.
    Patrick, 24 September: "actually can we make it a different key that is
    unused in tis scenario and include a prompt when loooking at a door to
    press that key to set a mold". Not E, because E opens the door. U, scan
    code 22, because vanilla Skyrim binds nothing to it and neither does
    anything of ours: not a default in this file or in the emote, voice and
    mark plugins, not a value in Thornswood.ini and not a row on the
    launcher's Controls page, checked on 24 September and held there by
    test-mold-key.js. Like G, H and L it only means anything while its
    prompt is up.
  */
  let MOLD_KEY    = iniNumber(ini, 'MoldKey', 22);       // U
  let LOCK_KEY    = iniNumber(ini, 'LockKey', 45);       // X
  /*
    "Tend your wounds" in the inventory (#1383). THE TRADE KEY, H: in the
    inventory the social keys refuse to act, Skyrim's controlmap.txt binds
    nothing to H (measured 24 September, tests/test-creation-close.js), and
    U, the key the repair kit uses there, can be up at the same time as this.
    See treatSelfPress.
  */
  let TREAT_SELF_KEY = TRADE_KEY;
  /*
    "Salt or smoke your food" in the inventory (#3163). THE FRIEND KEY, Y,
    and not a new one: every letter is already Skyrim's or ours. In the
    inventory the social keys refuse to act and Skyrim binds nothing to Y,
    and U, H and X, the other three keys with a line there, are other keys,
    so all four lines can be up at once. Rebinding FriendKey moves both. See
    preservePress.
  */
  let PRESERVE_KEY = FRIEND_KEY;
  /*
    A warrior's maneuvers (#1386): opens the maneuver panel. 9, scan code 10:
    1 to 8 are the game's own favourites hotkeys (and the emote slots while
    the wheel is open), and every letter is already one of ours or the game's.
  */
  let MANEUVER_KEY = iniNumber(ini, 'ManeuverKey', 10);  // 9
  /*
    Five keys the help panel names that are read by the voice and emote
    plugins and not used here: the help says the key as this machine has it.
    The stop key gets somebody out of an idle they are stuck in, and the
    voice lock keeps the microphone open (#4548).
  */
  let TALK_KEY = iniNumber(ini, 'PushToTalk', 47);       // V
  let VOICE_MODE_KEY = iniNumber(ini, 'VoiceModeKey', 48); // B
  let WHEEL_KEY = iniNumber(ini, 'WheelKey', 34);        // G
  let STOP_KEY = iniNumber(ini, 'StopKey', 49);          // N
  let VOICE_LOCK_KEY = iniNumber(ini, 'VoiceLockKey', 24); // O
  /* What the prompt calls them. Read off the scan code so a rebind in the ini
     changes the letter on the screen as well as the key that works. */
  function keyName(code) {
    const letters = {
      16: 'Q', 17: 'W', 18: 'E', 19: 'R', 20: 'T', 21: 'Y', 22: 'U', 23: 'I',
      24: 'O', 25: 'P', 30: 'A', 31: 'S', 32: 'D', 33: 'F', 34: 'G', 35: 'H',
      36: 'J', 37: 'K', 38: 'L', 44: 'Z', 45: 'X', 46: 'C', 47: 'V', 48: 'B',
      49: 'N', 50: 'M',
      2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8', 10: '9', 11: '0',
      // The help panel names the chat keys and its own (#1633).
      28: 'Enter', 53: '/',
      59: 'F1', 60: 'F2', 61: 'F3', 62: 'F4', 63: 'F5', 64: 'F6', 65: 'F7',
      66: 'F8', 67: 'F9', 68: 'F10', 87: 'F11', 88: 'F12',
      // The rest the Settings panel offers (#3126), so a key moved there is
      // named on the prompts as it is on the panel, and Escape, the wheel's
      // close key unless it is moved.
      1: 'Escape', 12: '-', 13: '=', 14: 'Backspace', 15: 'Tab', 26: '[', 27: ']', 39: ';', 40: '\'',
      41: '`', 43: '\\', 51: ',', 52: '.', 54: 'Right Shift', 58: 'Caps Lock', 69: 'Num Lock',
      70: 'Scroll Lock', 157: 'Right Ctrl', 184: 'Right Alt', 197: 'Pause', 199: 'Home',
      201: 'Page up', 207: 'End', 209: 'Page down', 210: 'Insert', 211: 'Delete',
      258: 'Mouse 3', 259: 'Mouse 4', 260: 'Mouse 5'
    };
    if (!(code > 0)) { return 'not set'; }
    return letters[code] || ('#' + code);
  }
  /*
    A SECOND KEY FOR THE SAME THING. Each key on Settings can have another
    beside it, kept as its name with a 2 after it (WheelKey2). A press of the
    second is read as a press of the first, here and in every plugin that
    asks T.mainKey, so nothing past the first line of a key handler knows
    there are two.
  */
  let otherKeys = otherKeysOf(ini);
  function otherKeysOf(text) {
    const out = {};
    Object.keys(SETTINGS_KEYS).forEach(function (name) {
      const other = iniNumber(text, name + '2', 0);
      const main = iniNumber(text, name, SETTINGS_KEYS[name]);
      if (other > 0 && main > 0) { out[other] = main; }
    });
    return out;
  }
  function mainKey(code) { return otherKeys[code] || code; }
  T.mainKey = mainKey;
  let MOLD_NAME = keyName(MOLD_KEY);
  let LOCK_NAME = keyName(LOCK_KEY);
  let MANEUVER_NAME = keyName(MANEUVER_KEY);
  let TREAT_SELF_NAME = keyName(TREAT_SELF_KEY);
  let PRESERVE_NAME = keyName(PRESERVE_KEY);

  /*
    A KEY CHANGED IN THE GAME (#3126). The Settings panel writes
    Thornswood.ini (setSetting, below) and this reads it again, so every key
    above and every name the prompts show is the file's from the next press.
    Each line is its declaration's again, with the default the Settings
    panel's list (SETTINGS_KEYS, below) gives it, and
    tests/test-3126-settings.js holds the two together.
  */
  function readKeys(text) {
    ini = text;
    otherKeys = otherKeysOf(ini);
    CHAT_KEY = iniNumber(ini, 'ChatKey', SETTINGS_KEYS.ChatKey);
    COMMAND_KEY = iniNumber(ini, 'CommandKey', SETTINGS_KEYS.CommandKey);
    CHAT_FADE = chatFadeOf(ini);
    NEEDS_BARS = needsBarsOf(ini);
    PARTY_MARKERS = partyMarkersOf(ini);
    PARTY_STRIP = partyStripOf(ini);
    OWN_NAME = ownNameOf(ini);
    TEXT_SIZE = textSizeOf(ini);
    FRIEND_KEY = iniNumber(ini, 'FriendKey', SETTINGS_KEYS.FriendKey);
    TRADE_KEY = iniNumber(ini, 'TradeWithKey', SETTINGS_KEYS.TradeWithKey);
    ACCEPT_REQUEST_KEY = iniNumber(ini, 'AcceptRequestKey', SETTINGS_KEYS.AcceptRequestKey);
    REFUSE_REQUEST_KEY = iniNumber(ini, 'RefuseRequestKey', SETTINGS_KEYS.RefuseRequestKey);
    MOLD_KEY = iniNumber(ini, 'MoldKey', SETTINGS_KEYS.MoldKey);
    LOCK_KEY = iniNumber(ini, 'LockKey', SETTINGS_KEYS.LockKey);
    TREAT_SELF_KEY = TRADE_KEY;
    PRESERVE_KEY = FRIEND_KEY;
    MANEUVER_KEY = iniNumber(ini, 'ManeuverKey', SETTINGS_KEYS.ManeuverKey);
    TALK_KEY = iniNumber(ini, 'PushToTalk', SETTINGS_KEYS.PushToTalk);
    VOICE_MODE_KEY = iniNumber(ini, 'VoiceModeKey', SETTINGS_KEYS.VoiceModeKey);
    WHEEL_KEY = iniNumber(ini, 'WheelKey', SETTINGS_KEYS.WheelKey);
    STOP_KEY = iniNumber(ini, 'StopKey', SETTINGS_KEYS.StopKey);
    VOICE_LOCK_KEY = iniNumber(ini, 'VoiceLockKey', SETTINGS_KEYS.VoiceLockKey);
    MOLD_NAME = keyName(MOLD_KEY);
    LOCK_NAME = keyName(LOCK_KEY);
    MANEUVER_NAME = keyName(MANEUVER_KEY);
    TREAT_SELF_NAME = keyName(TREAT_SELF_KEY);
    PRESERVE_NAME = keyName(PRESERVE_KEY);
    CLOSE_GAME_KEY = iniNumber(ini, 'CloseGameKey', SETTINGS_KEYS.CloseGameKey);
    CLOSE_GAME_NAME = keyName(CLOSE_GAME_KEY);
  }
  /*
    HANDING OVER A LETTER (#1595). Patrick, 4 Oct: /deliver becomes a key on
    the look prompt, shown while you carry a letter for the person under the
    crosshair. Which key was not said; the question is on #1595 and this is
    its suggested answer: E, Skyrim's own Activate, on that person, the way E
    works on a board, a driver or a trader. Every letter is already Skyrim's
    or ours, and U, the one other key a person under the crosshair can have,
    is the holder's Let sleep here (#1603), which can be up at the same time.
    0 means the Activate control, wherever the person has bound it; a scan
    code here (MOLD_KEY, say) puts it on that key instead.
  */
  const DELIVER_KEY = 0;
  function deliverName() {
    if (DELIVER_KEY) { return keyName(DELIVER_KEY); }
    let code = 0;
    try { code = sp.Input.getMappedKey('Activate', 0); } catch (e) { code = 0; }
    // 18 is E, Skyrim's own default for Activate, when the game does not say.
    return keyName(code > 0 && code < 256 ? code : 18);
  }

  const ESC = 1;

  const client = (function () {
    try { return JSON.parse(readText(CLIENT_SETTINGS)) || {}; } catch (e) { return {}; }
  })();
  // ADDRESS is where the game connects, server-ip, which the launcher writes
  // as the address it looked the server's name up to (#8908), so nothing here
  // asks this PC's own lookup (DNS). HOST is the server's name, which says
  // which server this is: the chat's secure address and the favourites key go
  // by it. A server-ip somebody else wrote is both.
  const ADDRESS = String(client['server-ip'] || '');
  const HOST = (ADDRESS && client['thornswood-name'] && ADDRESS === String(client['thornswood-address'] || ''))
    ? String(client['thornswood-name']) : ADDRESS;

  /*
    THE SERVER'S OWN RESOURCE PORT, the HTTP beside the game port that serves
    online.json and the load order manifest. The rule is
    SkyMp.ResourcePortFor's: 3000 for the main server on 7777, the game port
    plus one for any other, so 7788 for the dev server on 7787.

    Every address here that talks to the game server's HTTP is made from this
    one line (#1264). Until 29 Sep the server probe and the server handled
    bases asked port 3000 whatever server the game was on, so a game on the
    dev server watched the live server. On 29 Sep the dev server went down
    three times under people in the world, the probe kept hearing live answer,
    and nobody was taken back to the menu: they stood in a world with no
    server behind it until they closed the game themselves.
  */
  const SERVER_PORT = Number(client['server-port']) || 7777;
  const RESOURCE_PORT = SERVER_PORT === 7777 ? 3000 : SERVER_PORT + 1;
  const RESOURCE_URL = ADDRESS ? 'http://' + ADDRESS + ':' + RESOURCE_PORT : '';

  /*
    The token that says which profile may join the voice room.

    Fetched by the launcher, which is the only thing here holding a Discord
    ticket, and left in the same folder it already uses for the push to talk
    state: the last one it minted for this game, or nothing.

    Empty is not an error to report here. The service refuses a handshake
    without one, and says so in its own log.
  */
  const TOKEN_FILES = ['Data/Platform/voice-token.txt', '../Profile/voice-token.txt'];
  // The first of the files' texts that is not empty: what the launcher left.
  function firstToken(texts) {
    for (const t of texts) { if (t) { return t; } }
    return '';
  }
  // On the game's thread, so only where it is once: an ask, a page load.
  function joinToken() {
    for (const p of TOKEN_FILES) {
      const raw = readText(p).trim();
      if (raw) { return raw; }
    }
    return '';
  }
  // v2.<profile>.<minted>.<nonce>.<mac>: whose a token is, or 0.
  function tokenProfile(tok) { return Number(String(tok || '').split('.')[1]) || 0; }

  /*
    ASKING FOR ONE (#1322). A token opens one connection and is good for two
    minutes, so nothing here keeps one. When the chat is about to connect and
    has none it says 'token? <profile>', and this writes the ask into
    voice-token-ask.txt, "<profile> <time>", in the two folders the voice
    plugin uses for push to talk, so every ask is a change the launcher's
    watch on that folder wakes for. The launcher mints a token for that
    character and writes it to voice-token.txt, and the tick hands it to the
    chat (tokenWant, below; lineTick at the menu).
  */
  let tokenWant = 0;           // the profile an ask is out for, 0 for none
  let tokenBeforeAsk = '';    // a file left by an earlier try is not this answer
  function askToken(id) {
    id = Number(id) || 0;
    if (id <= 0) { return; }
    askTokenOver(id, tokenWant !== id ? joinToken() : tokenBeforeAsk);
  }
  /*
    The ask itself, with what the token file holds now (onDisk), for a caller
    that has just read it in the background (the line at the menu, #8344).
  */
  function askTokenOver(id, onDisk) {
    if (id <= 0) { return; }
    // Keep this baseline across retries of the same pending ask: a fetch
    // may have completed just before the next retry writes its request.
    if (tokenWant !== id) { tokenBeforeAsk = onDisk; }
    tokenWant = id;
    let wrote = false;
    for (const d of ['Data/Platform/', '../Profile/']) {
      try { require('fs').writeFileSync(d + 'voice-token-ask.txt', id + ' ' + Date.now() + '\n'); wrote = true; }
      catch (e) { }
    }
    if (!wrote) { log('could not write voice-token-ask.txt, so the launcher was not asked for a join token'); }
  }
  // Whose session this is. From the settings file until 20 September; now the
  // settings hold the last one played and the real answer comes from the main
  // menu (the block below), so this is reassigned when the choice is made.
  let PROFILE = Number((client.gameData || {}).profileId) || 0;
  // For the other plugins, which read the settings file and so had the
  // character played last rather than the one picked (#3128): voice asks
  // this, and follows a pick made again at the choice in the game.
  T.profile = function () { return PROFILE; };

  /*
    Whose a join pass is: its p, or 0 (#3128). jp1.<payload>.<mac>, the
    payload base64url JSON the site signs (readPass in gamemode.js reads the
    same). Only read here, never trusted: the server checks the signature.
    A pass is put in storage and sent only for the character this game is
    now, so a character picked again at the choice in the game is never
    offered the one before it's pass while the launcher fetches its own.
  */
  function passProfile(raw) {
    const parts = String(raw || '').split('.');
    if (parts.length !== 3 || parts[0] !== 'jp1') { return 0; }
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let bits = 0, acc = 0, text = '';
    for (let i = 0; i < parts[1].length; i++) {
      const v = A.indexOf(parts[1].charAt(i));
      if (v < 0) { return 0; }
      acc = ((acc << 6) | v) & 0xffffff;
      bits += 6;
      if (bits >= 8) { bits -= 8; text += String.fromCharCode((acc >> bits) & 255); }
    }
    try { return Number(JSON.parse(text).p) || 0; } catch (e) { return 0; }
  }

  // ------------------------------------------------- the main menu choice --
  /*
    Who you are is chosen at the game's main menu, not in the launcher.

    Asked for by Patrick on 20 September. The launcher writes the list of this
    install's characters to thornswood-characters.json and sets
    gameData.chooseAtMenu in the client settings; our fork of skymp5-client
    then waits at the menu instead of logging in as gameData.profileId. This
    block loads the page into the browser at the menu, hands the list to
    thornswood-select.js, and the page's pick goes straight to the client as

        sendMessage('thornswood', 'select', profileId)

    which the client hears (it is a browserMessage like any other) and logs in
    as. This plugin hears the same message, remembers the profile for the
    voice join and the chat, and writes it to thornswood-choice.txt for the
    launcher, which fetches the voice token for that profile and keeps the
    books.

    It runs on tick and not on update, because update does not fire at the
    main menu (it needs the Papyrus VM, which needs a game). Nothing here
    calls into the game, only the browser and the disk, which is what tick is
    allowed. The rest of this file waits for update as before and finds the
    page already loaded, which it handles the same way it handles a reload.

    With no list on disk (an older launcher) the settings' profileId is sent
    as the choice at once, so nobody sits at a menu that asks nothing.
  */
  const CHOICE_FILE = 'Data/Platform/thornswood-choice.txt';
  const CHARACTERS_FILE = 'Data/Platform/thornswood-characters.json';
  const FORGET_FILE = 'Data/Platform/thornswood-forget.txt';
  // "Start without the scroll next time" on the choice page (Djinn, 24
  // September): "off" in here and the launcher tells the page, and the
  // injected list below carries it too. Anything else, or no file, shows it.
  const INTRO_FILE = 'Data/Platform/thornswood-intro.txt';
  const chooseAtMenu = !!((client.gameData || {}).chooseAtMenu);
  let menuPhase = 0;
  /*
    Every move of menuPhase goes through here, so skymp5-client knows when the
    choice is held (#4616). Its BrowserService hid the page for the main menu,
    where the choice is, again when the HUD closed on the way back to it, and
    took the mouse off it on Escape and F6; this block used to put it back
    four times a second. Now BrowserService reads __thornswoodChoiceHeld on
    the shared globalThis and leaves the page alone while it is true: from
    the start, and from a session ended back to the menu (backToChoice), until
    a pick goes in or the world is up (9). Set before the choice is shown, so
    the main menu that opens behind a session ended is already covered.
  */
  function setMenuPhase(p) {
    menuPhase = p;
    globalThis.__thornswoodChoiceHeld = chooseAtMenu && p !== 9;
  }
  setMenuPhase(0);
  let menuAt = 0;
  let menuFgAt = 0;
  let menuFgWas = null;
  // Back at the choice after being moved out for being idle (#1142):
  // { id, name } of the character they were, until the world is up again.
  let menuAgain = null;

  function chosenOnDisk() {
    try { return !!readText(CHOICE_FILE).trim(); } catch (e) { return false; }
  }


  /*
    ------------------------------------------- which race the body is (#614)

    Patrick via Smeagle: any clothes a Goblin or Riekling wears break on rejoin
    or leaving a building, the neck sits wrong and the body shows through. What
    answered it took every worn piece off and put it back on at each cell
    change, and that is what left people undressed at a door and on arriving
    in their home town (4 October), so it is gone and the cause is measured
    here instead.

    The lead: skymp5-client sets the race on the character's base record
    (TESModPlatform.setNpcRace in applyAppearanceCommon) and never on the
    character itself, so after the body is rebuilt the body and the clothes can
    be built for two different races. This writes both down each time the cell
    changes, for everybody, and changes nothing: the character's own race
    (Actor.GetRace) and its base record's (ActorBase.GetRace). One line a cell.

    Four times a second, not every frame (#963): the old remount check was the
    costliest handler in the frame when it read the race on every one.
  */
  let raceReadCell = -1;
  let raceReadAt = 0;
  function raceName(race) {
    if (!race) { return 'none'; }
    let name = '';
    try { name = String(race.getName() || ''); } catch (e) { name = ''; }
    let id = 0;
    try { id = race.getFormID(); } catch (e) { id = 0; }
    return (name || '(no name)') + ' ' + id.toString(16);
  }
  function raceReadTick() {
    const at = Date.now();
    if (at - raceReadAt < 250) { return; }
    raceReadAt = at;
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { return; }
    if (!pc) { return; }
    let cellId = 0;
    try {
      const cell = pc.getParentCell();
      cellId = cell ? cell.getFormID() : 0;
    } catch (e) { cellId = 0; }
    if (!cellId || cellId === raceReadCell) { return; }
    raceReadCell = cellId;
    let own = null, base = null;
    try { own = sp.Actor.from(pc).getRace(); } catch (e) { own = null; }
    try { base = sp.ActorBase.from(pc.getBaseObject()).getRace(); } catch (e) { base = null; }
    let same = false;
    try { same = !!own && !!base && own.getFormID() === base.getFormID(); } catch (e) { same = false; }
    log('race at cell ' + cellId.toString(16) + ': the character ' + raceName(own) +
        ', its base record ' + raceName(base) + (same ? '' : ', NOT THE SAME'));
  }

  /*
    WATCH THE CHOICE UNTIL THE WORLD LOADS, AND SAY IT ONCE (#8178).

    The page is up long before the plugins are: SkyrimPlatform loads
    index.html at start and runs plugins about fifteen seconds later. The
    page sends its pick to skymp5-client, and skymp5-client's AuthService
    used to act on it only while it waited for one, from authNeeded on. A
    pick made before that was dropped, the menu went, and the main menu was
    where you stayed: what a tester reported twice, and what Djinn hit
    ("click make a new character and then are stuck on the main menu with
    selector menu gone").

    This plugin covered that by saying the pick again every two seconds until
    the world loaded. A retry over an ordering gap: in a tester's main games
    of 28 Nov the client took the first one in the same millisecond
    ("Menu choice received") and every repeat after it fell to the default
    of AuthService's switch, while each one came back here through menuChose
    and, until #6713, took the focus from whatever panel was open. AuthService
    now holds a pick that comes before authNeeded and takes it then (fork
    pull request 266), so the page's one pick is enough and nothing here
    says it again.

    What is left is the watch: the choice is done when the world is up, when
    the world loads after the pick (#7098), or when the connection after a
    return is open (#7473), and those clear the state the pick set. A world
    that never comes is written down once, with what decides it.
  */
  const MENU_WATCH_FOR = 90000;
  let menuChosenId = 0;
  let menuChosenAt = 0;
  let menuGiveUpTold = false;

  function watchChoice(now) {
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (here) {
      log('menu: in the world as profile', menuChosenId, 'so the choice is done');
      menuChosenId = 0;
      menuAgain = null;
      return;
    }
    /*
      Or the world loaded after the pick (#7098). skymp5-client loads the
      world with a save of its own only once it has taken a pick
      (remoteServer.ts, while __thornswoodInWorld is down), so a load after
      the pick is the client having taken it. The world flag alone said so
      only once no menu was open, and creation is all menus: on main on
      24 Nov the pick was said again every 2 s through creation, and at 90 s
      the log said the client never took it, with the character already in
      the creation hall. loadedOutOfWorld is the loadGame handler's, beside
      the update tick.
    */
    if (loadedOutOfWorld && loadedOutOfWorld >= menuChosenAt) {
      log('menu: the world loaded for profile', menuChosenId, 'so the client took the choice');
      menuChosenId = 0;
      menuAgain = null;
      return;
    }
    /*
      Or this is a pick after a return, and its connection is open (#7473).
      Saying the pick to the client is for its first login only (AuthService
      takes one while it waits for it); after a return relogAs opens the
      connection as the profile picked (storage.authGameData), so an open
      connection after relogAs is the choice taken. The world may come by a
      move with no load (cameBack says why), and creation is all menus, so
      neither of the two above would end it.
    */
    if (menuAgain && relogAt) {
      let up = false;
      try { up = !!sp.mpClientPlugin.isConnected(); } catch (e) { up = false; }
      if (up) {
        log('menu: connected again as profile', menuChosenId, 'so the choice is done');
        menuChosenId = 0;
        menuAgain = null;
        return;
      }
    }
    if (now - menuChosenAt < MENU_WATCH_FOR || menuGiveUpTold) { return; }
    menuGiveUpTold = true;
    /*
      THE TWO FLAGS ARE THE WHOLE DIAGNOSIS, so they go in the line.

      remoteServer.ts decides whether to load the world with
      `alreadyInAGame = __thornswoodInWorld || __thornswoodUncausedLoad > 0`,
      and when that is true it stands down and leaves the moving to the
      other spawn path. At a real main menu there is no other path, so
      nothing happens at all and the person sits there.

      21 September: a tester picked a character, the server logged him
      connected and put him in the creation hall correctly, and his own
      machine never left the main menu. Everything up to that point was
      provable from the server log and this one. That decision was not,
      because nothing wrote either flag down.

      uncaused is the count of game loads SkyrimPlatform did not ask for.
      Start On Save made one on every launch that had a save to load, until
      it left the build (issue #394). If it reads above zero here, at a main
      menu, something else loaded a save, and that guard is why the world
      never came.
    */
    let inWorld = '?', uncaused = '?';
    try { inWorld = String(!!globalThis.__thornswoodInWorld); } catch (e) { }
    try { uncaused = String(Number(globalThis.__thornswoodUncausedLoad) || 0); } catch (e) { }

    /*
      AND WHAT IS IN THE SAVES FOLDER, which is the question this whole
      entry now turns on and which nobody can answer without walking to the
      stuck machine.

      sp.loadGame builds a synthetic save and loads it, and it leaves the
      file behind. On a machine where this works the folder holds exactly one
      file, TESMODPLATFORM-<guid>.ess. So:

        EMPTY means loadGame was never called at all, and the fault is above
        it, in whatever decides to call it or in the message never arriving.

        A TESMODPLATFORM FILE means loadGame ran and Skyrim refused the save,
        which on a fresh install points at the mod files being incomplete.

      Those two answers go to completely different places, which is exactly
      why it is worth one line in a log rather than one trip to somebody's
      house. The launcher redirects My Games into the Thornswood Profile
      folder, so the path here is the redirected one and not the real
      Documents.

      Guarded to nothing: a client with no fs, or a folder that is not there
      yet, says so instead of stopping the watch that is the point of this
      function.
    */
    let saves;
    try {
      const fsm2 = require('fs');
      /*
        RELATIVE TO THE GAME FOLDER, which is where the process runs: the
        crash logs record "Working Directory: C:\Thornswood\Game", and the
        log file this function writes to is 'Data/Platform/...' for the same
        reason. The Profile folder sits BESIDE Game, not inside it, so this
        is one level up. Written relative rather than absolute so the dev
        build, which lives in Thornswood-DevBuild, answers about its own
        saves and not about the play install's.
      */
      const dir = '../Profile/MyGames/Saves';
      const names = fsm2.readdirSync(dir);
      const ess = names.filter(function (n) { return /\.ess$/i.test(n); });
      const plat = ess.filter(function (n) { return /^TESMODPLATFORM/i.test(n); });
      saves = ess.length + ' save(s), ' + plat.length + ' from loadGame' +
              (plat.length ? ' (' + plat[0] + ')' : '');
    } catch (e) {
      saves = 'could not read the saves folder: ' + ((e && e.message) || e);
    }

    log('menu: picked profile', menuChosenId,
        Math.round(MENU_WATCH_FOR / 1000) + 's ago and the world never loaded.',
        'inWorld=' + inWorld, 'uncausedLoads=' + uncaused, 'saves: ' + saves);
    menuChosenId = 0;
  }

  sp.on('tick', guard('menu', () => {
    if (!chooseAtMenu) { return; }
    const now = Date.now();

    // The choice holds the keyboard by name, the way every panel does, for as
    // long as it is up and not a tick longer, whichever path below ended it.
    // First, so nothing that throws further down can leave it held.
    T.claimFocus('select', choiceUp());

    if (globalThis.__thornswoodPreviewDeferredPick && !globalThis.__thornswoodSelectionBusy) {
      const id = globalThis.__thornswoodPreviewDeferredPick; globalThis.__thornswoodPreviewDeferredPick = 0; menuChose(id);
    }
    // The game refused to build the save for the pick (#1994): the choice comes back.
    if (loadRefused()) { return; }

    // Which window the keys are going to, and the two words that hold the
    // client's wait open. Both are needed for as long as the choice is up and
    // neither can be left to the page alone: see menuWatch.
    if (choiceUp()) { menuWatch(now); }
    if (choiceUp()) lineCapacityTick(now);

    // Before the phase check, because menuChose parks the phase at 9 and this
    // has to go on running after it.
    if (menuChosenId) { watchChoice(now); }
    // The line at the menu while the world is full (#481).
    lineTick(now);

    if (menuPhase === 9) { return; }

    /*
      No loadUrl here, ever. What the browser's own log showed on 20
      September at 15:09: SkyrimPlatform loads Data/Platform/UI/index.html
      itself at start, fifteen seconds before any plugin runs, so the page
      is already ours and already drawing the choice from the list the
      launcher wrote. Tilted applies a loadUrl only inside its mouse move
      handler, so the one this block used to issue sat until the first
      mouse move and then navigated away from the page the person was
      looking at. That was the vanish, four times over.

      So this asks the page where it is and what it has, and only fills in
      what is missing: an index.html from before this change gets the list
      and the script injected; a browser on some other address (none known)
      gets a loadUrl as a last resort and the wait that comes with it.

      Shown from the start (#3129). The page was drawn and hidden for those
      fifteen seconds, with the game's own menu picture the only thing on
      screen, because SkyrimPlatform makes its browser hidden and nothing
      showed it before this tick. The fork's SkyrimPlatform now shows and
      focuses it as it is made ([Browser] ShowAtStart, on unless the ini
      says false), and skymp5-client no longer hides it as it loads when the
      choice is made here. The setVisible and setFocused below are what
      shows it when ShowAtStart is off.
    */
    if (menuPhase === 0) {
      // The plugin can start with a world already up. Its first update
      // may follow this tick, so do not open the selector over that world.
      if (!menuAgain && globalThis.__thornswoodInWorld) { setMenuPhase(9); return; }
      if (!menuAgain && chosenOnDisk()) { setMenuPhase(9); log('menu: a choice is already on disk for this session'); return; }
      try {
        sp.browser.setVisible(true);
        sp.browser.setFocused(true);
      } catch (e) {
        log('menu: no browser backend:', e);
        setMenuPhase(9);
        return;
      }
      setMenuPhase(1); menuAt = now; menuAsked = 0;
      // The page can already be on screen. Give it focus and its first
      // answer together, on the first tick that can take a pick (#7763).
      T.claimFocus('select', true);
      menuWatch(now, true);
      log('menu: showing the page and asking where it is');
      return;
    }

    if (menuPhase === 1) {
      // Ask once a second until the page answers (browserMessage below).
      if (now - menuAsked > 1000) {
        menuAsked = now;
        T.js('try{window.skyrimPlatform.sendMessage("thornswood-front","where "+location.href+" "+(window.thornswoodSelect?"select":(window.THORNSWOOD_SELECT?"list":"bare")));}catch(e){}');
      }
      // Nothing back in five seconds: the page is not ours or not up. Load
      // ours; Tilted applies it on the next mouse move, which is the wait
      // this block otherwise avoids.
      if (now - menuAt > 5000 && !menuLoaded) {
        menuLoaded = true;
        log('menu: the page did not answer in five seconds, loading ours');
        try { sp.browser.loadUrl(UI_URL); sp.browser.setVisible(true); sp.browser.setFocused(true); } catch (e) { }
        menuAt = now;
      }
      return;
    }

    if (menuPhase === 2) {
      /*
        The page's own pulse, and a reload when it stops. Kept from the
        earlier cut as the safety net: the page beats every two seconds
        while the choice is up; six seconds of silence and this reloads it,
        three times at most, and says so.
      */
      if (menuBeatAt && now - menuBeatAt > 6000) {
        if (menuReloads >= 3) {
          if (!menuGaveUp) {
            menuGaveUp = true;
            log('menu: the page went silent three times; leaving it.',
                'The client logs in only as a character picked, so the game stays at the menu.');
          }
        } else {
          menuReloads++;
          log('menu: the page went silent for six seconds, loading it again (' + menuReloads + ' of 3)');
          try { sp.browser.loadUrl(UI_URL); sp.browser.setVisible(true); sp.browser.setFocused(true); } catch (e) { }
          setMenuPhase(1); menuAt = now; menuAsked = 0; menuBeatAt = 0; menuLoaded = true;
          return;
        }
      }
    }
  }));
  let menuAsked = 0;
  let menuLoaded = false;

  /*
    The page answered "where": its address and whether the choice is
    mounted. Ours with the choice up: done, watch it. Ours without: an
    index.html from before 20 September, so the list and the script go in
    by hand. Anything else: load ours.
  */
  function menuWhere(href, has) {
    if (menuPhase !== 1) { return; }
    const ours = /\/Data\/Platform\/UI\/index\.html$/i.test(String(href));
    if (!ours) {
      if (!menuLoaded) {
        menuLoaded = true;
        log('menu: the browser is on', href, 'and not our page; loading ours');
        try { sp.browser.loadUrl(UI_URL); sp.browser.setVisible(true); sp.browser.setFocused(true); } catch (e) { }
      }
      return;
    }
    if (has === 'select') {
      try { sp.browser.setVisible(true); sp.browser.setFocused(true); } catch (e) { log('menu: could not show the browser:', e); }
      setMenuPhase(2); menuAt = Date.now(); menuBeatAt = Date.now();
      // A script sent before OnLoadEnd is silently dropped. This reply
      // proves the page can receive one, even if its own ready word was lost.
      menuWatch(menuAt, true);
      log('menu: the page is ours and the choice is up');
      return;
    }
    // Ours, but the page did not bring the choice up itself.
    let list = null;
    try { list = JSON.parse(readText(CHARACTERS_FILE)); } catch (e) { list = null; }
    if (!list || !Array.isArray(list.characters)) {
      if (PROFILE > 0) {
        T.js('try{window.skyrimPlatform.sendMessage("thornswood","select",' + PROFILE + ');}catch(e){}');
        log('menu: no character list on disk, so joining as profile', PROFILE, 'from the settings');
      } else {
        log('menu: no character list on disk and no profile in the settings; the client will wait and then say so');
      }
      try { sp.browser.setFocused(false); } catch (e) { }
      setMenuPhase(9);
      return;
    }
    try { if (readText(INTRO_FILE).trim() === 'off') { list.intro = false; } } catch (e) { }
    // Back from being idle (#1142): no scroll and no theme, and the page
    // starts in the place in line this game holds for the character it was.
    // Ended by the server (#1157): the slots, with the server's sentence over
    // them, and no place in line.
    // Change character (#3128): the slots and nothing over them, with
    // the character they just left lit and named, since a character made in
    // this game has no name in the list the launcher wrote at its pick.
    if (menuAgain) {
      list.intro = false; list.music = '';
      if (menuAgain.ended) { list.ended = String(menuAgain.ended); }
      else if (menuAgain.switched) {
        list.last = menuAgain.id;
        list.characters.forEach(function (c) {
          if (c && Number(c.profileId) === menuAgain.id && !c.name && menuAgain.name) { c.name = menuAgain.name; }
        });
      }
      else { list.away = menuAgain; }
    }
    // Written by the front, so the page knows the front is in and does not
    // say it is still loading (#5140).
    list.front = true;
    if (has !== 'list' || menuAgain) { T.js('window.THORNSWOOD_SELECT=' + JSON.stringify(list) + ';'); }
    inject('thornswood-select.js');
    try { sp.browser.setVisible(true); sp.browser.setFocused(true); } catch (e) { log('menu: could not show the browser:', e); }
    setMenuPhase(2); menuAt = Date.now(); menuBeatAt = Date.now();
    log('menu: the page is ours without the choice; put it in,', list.characters.length, 'character(s) listed');
  }
  let menuBeatAt = 0;
  let menuReloads = 0;
  let menuGaveUp = false;

  /* The page chose. Called from the browserMessage handler below. */
  function menuChose(id) {
    if (globalThis.__thornswoodSelectionBusy) { globalThis.__thornswoodPreviewDeferredPick = id; return; }
    PROFILE = id;
    try {
      require('fs').writeFileSync(CHOICE_FILE, id + ' ' + Date.now() + '\n');
    } catch (e) {
      log('menu: could not write the choice for the launcher:', e);
    }
    setMenuPhase(9);
    /*
      THE FOCUS GOES WHERE THE CLAIMS SAY, NOT DOWN (#6713).

      This used to lower the focus itself, after the claim, every time it
      ran. keepSayingChoice (gone since #8178) said the pick again every two
      seconds until the world loaded, and each one came back here. So
      for up to ninety seconds after a pick, whatever panel held the
      keyboard had the focus taken from it every two seconds: the creation
      hall's K panel, F7's help, Settings. A tester's main game on 28 Nov
      (de13a838, 5:40 PM MT) has it line for line: "menu: chosen profile"
      and "browser: focus let go" in the same millisecond, the Cursor Menu
      closing 15 ms later, the arbiter taking the focus back for the skills
      claim 2 ms after that, every two seconds for the whole minute the K
      panel was up in the creation hall.
      With the focus down the platform hands the page no mouse up and no
      move, so a click whose up fell in the gap did nothing, and a slider
      drag, which spans seconds, nearly always lost its release, and the
      Field of view changes only on the release.

      applyFocus is the one place the focus is put, from the claims: with
      nothing claiming it, it comes down here as before, including the focus
      the platform gave the page at the start, before this plugin claimed
      anything for the choice.
    */
    T.claimFocus('select', false);
    applyFocus();
    // The page repeats its pick every two seconds until this says it heard,
    // because the page can be up long before this plugin is. Acking stops
    // that repeat, so this plugin takes it over in the same breath rather
    // than leaving nobody saying it. The client holds a pick that comes
    // before it waits for one (#8178), so one is enough: see watchChoice.
    /*
      ONLY THE FIRST TIME STARTS THE CLOCK, and that is not a detail.

      A pick said again (this plugin's own resends until #8178, the page's
      repeat until it is heard) arrives back here as another call to this
      function. Setting the
      clock on each one meant the ninety second give up could never expire
      while the retry was doing its job: it was reset two seconds before it
      was due, for ever. Exactly the shape of the chargen nudge that sat
      unreachable behind its own guard.

      PROVED IN A TESTER'S LOG, 21 September: the resends ran from 17:35:55 to
      17:38:01, which is 126 seconds, and nothing gave up at 90.
    */
    if (menuChosenId !== id) {
      menuChosenId = id;
      menuChosenAt = Date.now();
      menuGiveUpTold = false;
      if (menuAgain && menuAgain.id !== id) { sp.storage.thornswoodRaceHeightReset = true; }
    }
    T.js('try{window.thornswoodSelect&&window.thornswoodSelect.acked();}catch(e){}');
    // The list the launcher wrote for the page. Gone now, so the page
    // reload in the world (phase 0 below) does not bring the choice back.
    try { require('fs').unlinkSync('Data/Platform/UI/thornswood-characters.js'); } catch (e) { }
    if (lineId) {
      log('menu: profile', lineId, 'leaves the line for the world after',
          Math.round((Date.now() - lineSince) / 1000) + 's');
      lineId = 0;
    }
    log('menu: chosen profile', id);
    if (menuAgain) { pickedAgain(id); relogAs(id); }
  }

  /*
    PICKED AGAIN AT THE CHOICE IN THE GAME, maybe as somebody else (#3128).

    The page, the chat's connection and the join pass in storage all outlive
    the world: they were the character this game was before it came back to
    the choice (the idle check, the server ending the session, or Change
    character on K). A pick at the menu at the start of a game is before any
    of them exist; a pick here is not, so each is moved to the new one here.

    - The chat (and voice, which rides on its socket) joins again as the
      new character: rejoinAs closes the connection and opens it as id,
      asking the launcher for that character's own token, and does nothing
      for the same character.
    - The join pass in storage, which skymp5-client answers the game
      server's login challenge with, goes when it is another character's.
      The client then waits for one, and the joinpass block puts this
      character's there once the launcher has fetched it (passProfile).
  */
  function pickedAgain(id) {
    if (T.localCritterGate) T.localCritterGate.selectProfile(id);
    T.js('try{window.thornswoodNet&&window.thornswoodNet.rejoinAs(' + id + ',"");}catch(e){}');
    let jp = null;
    try { jp = sp.storage.thornswoodJoinPass; } catch (e) { jp = null; }
    if (jp && typeof jp === 'object' && passProfile(jp.pass) !== id) {
      try { sp.storage.thornswoodJoinPass = null; } catch (e) { }
      log('menu: the join pass in storage was another character\'s, so the login waits for profile', id + '\'s own');
    }
  }

  /*
    BACK INTO THE WORLD FROM THE CHOICE THIS GAME CAME BACK TO (#1142).

    skymp5-client takes a pick only while it waits for its first login, which
    was long ago, and afkOut closed its connection. So the connection is
    opened again here, to the address the client itself connected to: the
    login it sends on connecting reads the profile from
    storage.authGameData (AuthService.handleConnectionAccepted in the fork),
    and the world loads as it does after any reconnect. The page said its
    pick every two seconds until it was heard, so this goes once while a
    connection is up or on its way.
  */
  let relogAt = 0;
  // targetIp and targetPort are read by type: a key nobody set in storage is
  // a function, not undefined (the fork's storageProxy.js, #3333).
  function relogAs(id) {
    const now = Date.now();
    if (now - relogAt < 15000) { return; }
    let up = false;
    try { up = !!sp.mpClientPlugin.isConnected(); } catch (e) { up = false; }
    if (up) { return; }
    relogAt = now;
    try {
      sp.storage.authGameData = { local: { profileId: id } };
      const ip = sp.storage.targetIp;
      const host = String((typeof ip === 'string' && ip) || ADDRESS || '');
      const port = (typeof sp.storage.targetPort === 'number' && sp.storage.targetPort) ||
                   Number(client['server-port']) || 7777;
      sp.mpClientPlugin.createClient(host, port);
      log('menu: back into the world as profile', id, 'through', host + ':' + port);
    } catch (e) {
      log('menu: could not connect again as profile', id + ':', e);
    }
  }

  /*
    ------------------------------------------------- the line at the menu (#481)

    Patrick, 29 Sep: a full world lets people "in the main menu if full but
    they sit there until a slot is free and it's their turn to join".

    The page no longer hands its pick straight to the client. It says
    'select:want <id>' here, and this asks the server's online.json (the same
    HTTP the load order manifest and the server probe use) whether somebody
    picking now would wait. Not full, or no answer in LINE_ASK_MS: go(), and
    the pick goes to the client exactly as before; the gamemode's seats block
    still judges the arrival.

    Full: the person stays at the menu with the page up, and waits in line.
    The line is the gamemode's, so this only says who is waiting: it opens
    the chat's relay at the menu (the voice join token the launcher fetches
    for the picked character proves who is asking), sends the launcher's
    join pass, and says "/line" every LINE_EVERY_MS. The gamemode answers the
    page directly with the place and, when a seat frees and it is their turn,
    go; the page then sends the pick and the world loads. Nothing is asked of
    the person while they wait: the "/line" is this plugin's. Closing the
    game closes the chat's connection, and the relay tells the gamemode at
    once, which drops the place (Patrick, 29 Sep); the "/line" every
    LINE_EVERY_MS is only how a menu asks again after the relay restarts. The
    choice file is written at once, because that is what makes the launcher
    fetch the token and the pass for this character.
  */
  const LINE_PASS_FILE = 'Data/Platform/thornswood-pass.txt';
  const LINE_ASK_MS = 5000;
  const LINE_EVERY_MS = 10000;
  const LINE_PASS_EVERY_MS = 60000;
  // Made when first needed, on the server's own resource port (RESOURCE_URL).
  let lineHttp = null;
  function lineClient() {
    if (lineHttp) { return lineHttp; }
    try {
      lineHttp = RESOURCE_URL ? new sp.HttpClient(RESOURCE_URL) : null;
    } catch (e) { lineHttp = null; }
    return lineHttp;
  }
  let lineAsk = null;      // { id, at, seq } while online.json is asked about a pick
  let lineAskSeq = 0;
  let lineId = 0;          // the profile waiting in line, 0 for nobody
  let lineSince = 0;
  let lineTickAt = 0;
  const lineRead = backgroundReader(TOKEN_FILES.concat([LINE_PASS_FILE]));
  let lineSaidAt = 0;
  let linePassAt = 0;
  let linePassSent = '';
  let lineToken = '';
  let lineTokenAt = 0;
  let lineToldLauncher = false;
  let lineAskedAt = 0;
  let lineCapacityAt = 0;
  let lineCapacityBusy = false;
  function lineCapacityTick(now) {
    if (lineCapacityBusy && now - lineCapacityAt < 15000) return;
    if (now - lineCapacityAt < 5000 || !lineClient()) return;
    lineCapacityAt = now;
    const askedAt = now;
    lineCapacityBusy = true;
    try {
      lineHttp.get('/online.json', undefined, guard('line capacity', (res) => {
        if (askedAt !== lineCapacityAt) return;
        lineCapacityBusy = false;
        let info = null;
        try { info = res && res.status >= 200 && res.status < 300 ? JSON.parse(String(res.body || '{}')) : null; } catch (e) { log('menu: invalid seat capacity response'); }
        if (info) T.js('try{window.thornswoodSelect&&window.thornswoodSelect.capacity(' + JSON.stringify(info) + ');}catch(e){console.warn("seat capacity could not be displayed");}');
      }));
    } catch (e) { lineCapacityBusy = false; }
  }
  /* How often the line asks the launcher for this character's token again
     while it has none. The launcher's fetch is a request over the network,
     and one that fails writes nothing, so the ask is repeated rather than
     waited on for ever; the page already says the line waits for the
     launcher (#1322). */
  const LINE_TOKEN_ASK_MS = 15000;

  /* The page picked. A seat, or the line. */
  function lineWant(id) {
    // The character already waiting: the page only looked at the slots
    // (back from being idle, #1142), so it goes back to its place.
    if (id === lineId) {
      T.js('try{window.thornswoodSelect&&window.thornswoodSelect.line(' + JSON.stringify({ id: id }) + ');}catch(e){}');
      return;
    }
    if ((lineAsk && lineAsk.id === id) || id === menuChosenId) { return; }
    // Another of this game's characters takes the place it already holds.
    if (lineId) { lineHand(id); return; }
    if (!lineClient()) { lineGo(id, 'no server address to ask'); return; }
    const seq = ++lineAskSeq;
    lineAsk = { id: id, at: Date.now(), seq: seq };
    log('menu: profile', id, 'picked, asking the server whether there is a seat');
    try {
      lineHttp.get('/online.json', undefined, guard('line ask', (res) => {
        if (!lineAsk || lineAsk.seq !== seq) { return; }
        lineAsk = null;
        let o = null;
        try {
          o = (res && res.status >= 200 && res.status < 300) ? JSON.parse(String(res.body || '{}')) : null;
        } catch (e) { o = null; }
        if (o && o.full === true) { lineStart(id, o); return; }
        lineGo(id, o ? 'a seat is free (' + (Number(o.now) || 0) + ' in the world)'
                     : 'the server did not say, so the pick goes and the server judges it');
      }));
    } catch (e) {
      lineAsk = null;
      lineGo(id, 'could not ask the server: ' + e);
    }
  }

  function lineGo(id, why) {
    log('menu: profile', id, 'goes in:', why);
    T.js('try{window.thornswoodSelect&&window.thornswoodSelect.go();}catch(e){}');
  }

  function lineStart(id, o) {
    lineId = id;
    lineSince = Date.now();
    lineTickAt = 0; lineSaidAt = 0; linePassAt = 0;
    linePassSent = ''; lineToken = ''; lineTokenAt = 0; lineToldLauncher = false; lineAskedAt = 0;
    PROFILE = id;
    try { require('fs').writeFileSync(CHOICE_FILE, id + ' ' + Date.now() + '\n'); }
    catch (e) { log('menu: could not write the choice for the launcher:', e); }
    T.js('try{window.thornswoodSelect&&window.thornswoodSelect.line(' + JSON.stringify(Object.assign({ id: id }, o || {})) + ');}catch(e){}');
    if (o) {
      log('menu: the world is full (' + (Number(o.now) || 0) + ' in it, ' + (Number(o.max) || 0) +
          ' seats, ' + (Number(o.line) || 0) + ' waiting), so profile', id, 'waits at the menu for a place in line');
    } else {
      log('menu: profile', id, 'waits at the menu in the place in line this game already holds');
    }
  }

  /*
    Another of this game's characters takes the place in line (#1142).

    Back at the choice after being moved out for being idle, the place is the
    character they were, over the connection that was that character's in the
    world. The connection says "/line hand <new>" while it is still the one
    that holds the place, so nobody else can give a place away, and then
    lineTick opens it again as the new character once the launcher has its
    token (thornswoodNet.rejoinAs), whose first "/line" takes the place.
  */
  function lineHand(id) {
    const from = lineId;
    T.js('try{window.thornswoodNet&&window.thornswoodNet.say(' + JSON.stringify('/line hand ' + id) + ',{quiet:true});}catch(e){}');
    log('menu: profile', from, 'hands its place in line to profile', id);
    lineStart(id, null);
  }

  /* Every tick at the menu. */
  function lineTick(now) {
    if (lineAsk && now - lineAsk.at > LINE_ASK_MS) {
      const id = lineAsk.id;
      lineAsk = null;
      lineGo(id, 'the server took more than ' + (LINE_ASK_MS / 1000) + 's to say whether there is a seat, ' +
                 'so the pick goes and the server judges it');
    }
    if (!lineId) { return; }
    // The token and the pass, read in the background once a second
    // (backgroundReader, #8344); the rest goes the tick they land.
    if (now - lineTickAt >= 1000) {
      lineTickAt = now;
      lineRead.read();
    }
    const texts = lineRead.take();
    if (!texts) { return; }

    // The relay needs this character's own voice join token, which the
    // launcher mints when asked (#1322).
    const tok = firstToken(texts.slice(0, TOKEN_FILES.length));
    if (!tok || tokenProfile(tok) !== lineId) {
      if (now - lineAskedAt >= LINE_TOKEN_ASK_MS) { lineAskedAt = now; askTokenOver(lineId, tok); }
      if (!lineToldLauncher && now - lineSince > 5000) {
        lineToldLauncher = true;
        T.js('try{window.thornswoodSelect&&window.thornswoodSelect.line(' +
             JSON.stringify({ id: lineId, phase: 'launcher' }) + ');}catch(e){}');
        log('menu: no voice join token for profile', lineId, 'yet, so the line waits for the launcher');
      }
      return;
    }
    if (tok !== lineToken) {
      if (!lineToken) { log('menu: joining the relay as profile', lineId, 'to wait in line'); }
      if (tokenWant === lineId) { tokenWant = 0; }
      lineToken = tok;
      lineTokenAt = now;
      lineSaidAt = 0;
    }
    // Every two seconds while the relay is still coming up (the chat script
    // loads and joins after this first asks, and a say before it is there
    // goes nowhere), then every LINE_EVERY_MS.
    const early = now - lineTokenAt < 20000;
    if (now - lineSaidAt < (early ? 2000 : LINE_EVERY_MS)) { return; }
    lineSaidAt = now;

    // Idempotent, so a page the silence watch reloaded gets all of it back.
    T.js('try{if(!window.thornswoodNet){window.THORNSWOOD=' + JSON.stringify({
      host: HOST, port: VOICE_PORT, profileId: lineId, name: '', token: tok, base: VOICE_URL, socket: VOICE_SOCKET_URL,
      chatFade: CHAT_FADE, chat: chatSettings(), needsBars: NEEDS_BARS, partyMarkers: PARTY_MARKERS, partyStrip: PARTY_STRIP, textSize: TEXT_SIZE
    }) + ';}}catch(e){}');
    inject('thornswood-chat.js');
    // rejoinAs only takes the token while the connection is already this
    // character's, and opens it again as this one when it is another's.
    T.js('try{window.thornswoodNet&&window.thornswoodNet.rejoinAs(' + lineId + ',' + JSON.stringify(tok) + ');' +
         'window.thornswoodSelect&&window.thornswoodSelect.line(' + JSON.stringify({ id: lineId }) + ');}catch(e){}');

    // The pass when it is new and every minute, as the world does (#937), so
    // a staff role can be seated ahead of the line and a required pass is on hand.
    const pass = texts[TOKEN_FILES.length];
    const passOk = /^jp1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(pass) && passProfile(pass) === lineId;
    if (passOk && (early || pass !== linePassSent || now - linePassAt >= LINE_PASS_EVERY_MS)) {
      linePassSent = pass;
      linePassAt = now;
      T.js('try{window.thornswoodNet&&window.thornswoodNet.say(' + JSON.stringify('/joinpass ' + pass) + ',{quiet:true});}catch(e){}');
    }
    T.js('try{window.thornswoodNet&&window.thornswoodNet.say("/line",{quiet:true});}catch(e){}');
  }

  /* Close the game from the page: give the place up now, before the connection closes. */
  function lineLeave() {
    if (!lineId) { return; }
    T.js('try{window.thornswoodNet&&window.thornswoodNet.say("/line leave",{quiet:true});}catch(e){}');
    log('menu: profile', lineId, 'gave up their place in line');
    lineId = 0;
  }

  /*
    ------------------------------------------------- are you still here (#1142)

    Patrick, 29 Sep: "we also need an AFK kick in game after 15 mins idle with
    the opportunity for a menu to pop after that 15 minutes with the option to
    click I am still here, if they do click I'm still here it resets, if not
    it kicks them to the main menu where they can rechoose their character and
    they automatically rejoin the queue with the same 1 minute to join rule".
    The window counts down 60 seconds, and staff get it too (agreed the same
    day).

    INPUT is a key or a mouse button (buttonEvent), the mouse moving
    (mouseMove), a gamepad stick (thumbstickEvent), a key held while a panel
    or the chat has the keyboard (Input.getNumKeysPressed, which the browser
    does not hide), or the character moving or turning. Somebody in the race
    menu is never idle. While input comes this says "/afk active" every
    AFK_ACTIVE_EVERY_MS at most, so the server's own watch (the idle block in
    gamemode.js) knows somebody is there while the character stands still.

    AFTER AFK_AWAY_MS with none, a small clock in the top right corner counts
    from the last input, and the next input takes it away.

    AFTER AFK_MS with none, thornswood-afk.js puts up "Are you still here?"
    with its countdown and the keyboard (the 'afk' claim, so the button can be
    clicked). "I am still here" says "/afk here" and starts the 15 minutes
    again. No press in AFK_WINDOW_S: "/afk out", and afkOut takes the game out
    of the world. The server can also say so over the relay (its own watch
    moved them): chat.js hands that here as 'afk:out server'.

    OUT OF THE WORLD: the connection to the game server closes
    (mpClientPlugin.destroyClient, so skymp5-client does not reconnect as the
    same character), the game goes to the main menu, and the character choice
    comes back up with the place in line the server gave them. This game keeps
    that place as the character it was (lineStart), over the same chat
    connection; picking another character hands it over (lineHand), and their
    turn is the same minute to press Join now. Joining opens the connection
    again (relogAs).
  */
  const AFK_MS = 15 * 60000;
  const AFK_AWAY_MS = 5 * 60000;   // idle from here on: the clock in the corner shows
  const AFK_WINDOW_S = 60;
  const AFK_SAMPLE_MS = 500;
  const AFK_ACTIVE_EVERY_MS = 120000;
  const AFK_MOVE_UNITS = 8;
  const AFK_TURN_DEGREES = 0.5;
  let afkLastInput = Date.now();
  let afkTouched = false;     // set by the input events between samples
  let afkSampleAt = 0;
  let afkWas = null;          // { x, y, z, az, ax } at the last sample
  let afkAskAt = 0;           // the window went up, 0 while it is down
  let afkSaidAt = 0;
  let afkSince = false;       // input since the last "/afk active"
  let afkHere = false;        // in the world at the last sample
  let afkBadgeAt = null;       // last timestamp handed to the browser
  let afkBadgeSent = 0;
  let afkBadgePageAt = 0;
  let afkGone = false;        // taken out, until the world is up again
  let afkOutAsked = '';       // afkOut wanted from outside update (the relay), done on the next one
  let sessionEndAsked = '';   // sessionEnded wanted from the relay (#1157), with the server's sentence

  function afkTouch() { afkTouched = true; }
  try { sp.on('buttonEvent', afkTouch); } catch (e) { log('idle: no buttonEvent:', e); }
  try { sp.on('mouseMove', afkTouch); } catch (e) { log('idle: no mouseMove:', e); }
  try { sp.on('thumbstickEvent', afkTouch); } catch (e) { log('idle: no thumbstickEvent:', e); }

  function afkTurned(a, b) {
    const d = Math.abs((Number(a) || 0) - (Number(b) || 0)) % 360;
    return Math.min(d, 360 - d);
  }

  /* Whether anything came from the person since the last sample. */
  function afkInput() {
    let any = afkTouched;
    afkTouched = false;
    if (keysHeldNow() > 0) { any = true; }
    let at = null;
    try {
      const pc = sp.Game.getPlayer();
      if (pc) {
        at = { x: pc.getPositionX(), y: pc.getPositionY(), z: pc.getPositionZ(),
               az: pc.getAngleZ(), ax: pc.getAngleX() };
      }
    } catch (e) { at = null; }
    if (at && afkWas) {
      const dx = at.x - afkWas.x, dy = at.y - afkWas.y, dz = at.z - afkWas.z;
      if (dx * dx + dy * dy + dz * dz > AFK_MOVE_UNITS * AFK_MOVE_UNITS ||
          afkTurned(at.az, afkWas.az) > AFK_TURN_DEGREES || afkTurned(at.ax, afkWas.ax) > AFK_TURN_DEGREES) {
        any = true;
      }
    }
    if (at) { afkWas = at; }
    return any;
  }

  function afkAsk(now) {
    afkAskAt = now;
    log('idle: nothing from the keyboard, mouse or character in', AFK_MS / 60000, 'minutes, asking "Are you still here?"');
    // For a page that has not loaded the window yet; the window reads it when it comes in.
    T.js('try{window.THORNSWOOD_AFK_ASK=' + AFK_WINDOW_S + ';' +
         'if(window.thornswoodAfk){window.THORNSWOOD_AFK_ASK=0;window.thornswoodAfk.ask(' + AFK_WINDOW_S + ');}}catch(e){}');
    inject('thornswood-afk.js');
    // The keyboard goes to the window once it says it is drawn (afk:shown),
    // so a page without it leaves the keyboard with the game (#9529).
  }

  /* The window says it is drawn: now it holds the keyboard, so its button can be clicked. */
  function afkShown() {
    if (afkAskAt) { T.claimFocus('afk', true); }
  }

  function afkClose() {
    afkAskAt = 0;
    T.js('try{window.THORNSWOOD_AFK_ASK=0;window.thornswoodAfk&&window.thornswoodAfk.close();}catch(e){}');
    T.claimFocus('afk', false);
  }

  // The front owns the idle clock and says when somebody is idle: since is
  // their last input once that is AFK_AWAY_MS ago, and 0 until then, which
  // shows nothing (#10160). The browser renders its timestamp locally, so a
  // still character needs no per-frame bridge messages.
  function afkBadge(since) {
    const now = Date.now();
    if (afkBadgeAt === since && (!since || now - afkBadgeSent < 5000)) { return; }
    if (!T.js('try{window.THORNSWOOD_AFK_IDLE=' + since + ';' +
         'if(window.thornswoodAfk){window.thornswoodAfk.idle(' + since + ');}}catch(e){console.warn("[thornswood AFK] Idle badge update failed", e);}')) { return; }
    // A browser reload can lose both the page and its last timestamp. The
    // idempotent injector checks for the script before adding it.
    if (since > 0 && (!(afkBadgeAt > 0) || now - afkBadgePageAt >= 5000)) {
      inject('thornswood-afk.js');
      afkBadgePageAt = now;
    }
    afkBadgeAt = since;
    afkBadgeSent = now;
  }

  /* "I am still here" was pressed. */
  function afkStillHere() {
    if (!afkAskAt) { return; }
    log('idle: "I am still here" pressed after', Math.round((Date.now() - afkAskAt) / 1000) + 's');
    afkClose();
    afkLastInput = Date.now();
    afkBadge(0);
    afkSince = false;
    afkSaidAt = Date.now();
    tellServer('/afk here');
  }

  /* Out of the world, to the character choice, with the place in line. In update only (quitToMainMenu is Papyrus). */
  function afkOut(why) {
    if (afkGone) { return; }
    afkGone = true;
    afkBadge(0);
    const me = PROFILE;
    const name = myName();
    log('idle: ' + why + ', so out of the world to the character choice as profile', me, '(' + (name || 'no name') + ')');
    tellServer('/afk out');
    afkClose();
    try { globalThis.__thornswoodInWorld = false; } catch (e) { }
    try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('idle: could not close the connection to the game server:', e); }
    try { sp.Game.quitToMainMenu(); } catch (e) { log('idle: could not go to the main menu:', e); }
    if (!chooseAtMenu || !(me > 0)) {
      log('idle: this game does not choose its character at the menu, so it stays at the main menu');
      return;
    }
    backToChoice({ id: me, name: name });
    // The place the server keeps for them: this game waits in line as the
    // character it was, and says "/line" as that one from now on.
    lineStart(me, null);
  }

  /* The character choice again, after the world (afkOut, sessionEnded). again is menuAgain. */
  function backToChoice(again) {
    worldOffScreen();
    maneuverRows = [];
    maneuversToPage();
    // The choice the world left behind goes, so the page asks for a fresh one
    // (menuWhere) and the choice comes up again with the list the launcher wrote.
    T.js('try{if(window.thornswoodShip){window.thornswoodShip.setJourney(null);}' +
         'window.thornswoodCartJourney=null;if(window.thornswoodRide){window.thornswoodRide.setData({open:false,voyageEnded:true});}' +
         'var o=window.thornswoodSelect;if(o&&o.close){o.close();}' +
         'var ids=["ts-select","ts-select-css","ts-thornswood-select-js"];' +
         'for(var i=0;i<ids.length;i++){var n=document.getElementById(ids[i]);if(n&&n.parentNode){n.parentNode.removeChild(n);}}' +
         'window.thornswoodSelect=undefined;window.THORNSWOOD_SELECT=undefined;}catch(e){}');
    menuAgain = again;
    setMenuPhase(0); menuAt = Date.now(); menuAsked = 0; menuLoaded = false;
    menuBeatAt = 0; menuReloads = 0; menuGaveUp = false; menuChosenId = 0;
    relogAt = 0;
  }

  let outageTitlePending = false;
  function returnedToTitle() {
    // Esc can open the native Main Menu while Papyrus updates are paused.
    // The outage countdown already closed the connection but still needs choice.
    const wasInWorld = !!globalThis.__thornswoodInWorld;
    if (!wasInWorld && !outageTitlePending) { return; }
    outageTitlePending = false;
    globalThis.__thornswoodInWorld = false;
    if (wasInWorld) {
      try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('menu: could not close the old connection:', e); }
    }
    if (chooseAtMenu && PROFILE > 0) {
      backToChoice({ id: PROFILE, name: '', switched: true });
    } else {
      worldOffScreen();
    }
  }

  /*
    THE PAGE THE WORLD'S BARS ARE ON (#10721).

    The needs bars and the wounds box are drawn by the server's own scripts
    (hudScript in game/gamemode/needs.ts and injury-and-disease.ts), which run
    every frame and draw only what differs from the last thing they drew. That
    memory is the game's and the drawing is the page's. The page loads after
    the first frames in the world, and leaving the world takes the bars down,
    so the memory said "drawn" of a page with nothing on it. On Dev, where
    needs are paused and no number moves, the bars never came back.

    So this says which page is up for the world: 0 while there is none, and a
    new number each time one is, once the overlays are in and again on the way
    back from the choice. The scripts draw on no page at 0, and draw again on
    a new number.
  */
  let hudPages = 0;
  globalThis.thornswoodHudPage = 0;
  function hudPageUp() {
    hudPages += 1;
    globalThis.thornswoodHudPage = hudPages;
  }

  /*
    THE WORLD LEAVES THE SCREEN WITH THE CONNECTION (#8932).

    Every way out of the world (Change character, the idle check, a session
    the server ended, a connection turned away, a save the game could not
    build, the game's own main menu) closes the connection to the game
    server and comes here, through backToChoice. What the world drew stays
    drawn unless this game takes it down: the server closes a trade when a
    side goes offline, but the window's close is a message on the connection
    that has just gone, so on 13 Dec a trade window ("Trading with ...") was
    still open over "Who are you today?", with the other person's name tag
    above it.

    So every window that belongs to the world (each name in WORLD_WINDOWS but
    the choice itself) is closed and its hold on the keyboard let go, and the
    name tags, the marks over heads, the needs bars and the wounds box go.
    Until #8932 only
    the main menu path took the tags down, and nothing closed the windows.
  */
  function closeWindows(windows) {
    // One window's close failing must not leave the rest up, so each has its
    // own catch, and it says which window and why in the page's console.
    T.js(windows.map(function (who) {
      const win = WORLD_WINDOWS[who];
      return 'try{window.' + win + '&&window.' + win + '.close&&window.' + win + '.close();}' +
        'catch(e){console.error("the ' + who + ' window did not close:",e);}';
    }).join(''));
  }
  function worldOffScreen() {
    globalThis.thornswoodHudPage = 0;
    const windows = Object.keys(WORLD_WINDOWS).filter(function (who) { return who !== 'select'; });
    closeWindows(windows);
    T.placing(null);
    for (const who of windows) { T.claimFocus(who, false); }
    const tags = nameTags();
    if (tags) {
      for (const id of Object.values(tags)) {
        try { sp.destroyText(id); } catch (e) { log('menu: could not clear a name tag:', e); }
      }
      sp.storage.idTextNickname = {};
    }
    if (typeof clearCharacterNumberTags === 'function') { clearCharacterNumberTags(); }
    clearOverhead();
    T.js("['ts-hud','ts-hurt'].forEach(function(id){var old=document.getElementById(id);if(old){old.remove();}});");
  }
  /*
    THE GAME REFUSED TO BUILD THE PICK'S SAVE (#1994).

    A character picked at the menu is loaded from a save SkyrimPlatform builds
    on the spot. When it cannot build it (a form it cannot name, such as a
    face part from a plugin past the end of this game's lists, or a starting
    pack it cannot write), skymp5-client's LoadGameService logs the reason,
    hands it here in __thornswoodLoadRefused and loads nothing. Until 10 Oct
    upstream's catch loaded the character again with no appearance at all, and
    they arrived with the menu template's face, race and gear, which is what
    Patrick saw on dev on 5 Oct and nothing said why.

    The game is still at the main menu, so nothing is quit: the connection
    closes (destroyClient, so the client has nothing to connect again) and the
    choice comes back with a sentence over the slots, the way it does when the
    server ends a session. A pick connects again (relogAs). On tick, because
    the main menu has no update.
  */
  const LOAD_REFUSED_WORDS = 'That character could not be loaded: this game could not build their save, so nothing was loaded. ' +
                             'The reason is in the logs this game sends when it closes. Tell staff the time and which character it was.';
  function loadRefused() {
    let why = '';
    try { why = String(globalThis.__thornswoodLoadRefused || ''); } catch (e) { why = ''; }
    if (!why) { return false; }
    try { globalThis.__thornswoodLoadRefused = ''; } catch (e) { }
    const me = menuChosenId || PROFILE;
    log('menu: the game refused to build the save for profile', me + ', so nothing loads and the choice comes back:', why);
    try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('menu: could not close the connection to the game server:', e); }
    backToChoice({ id: me, name: '', ended: LOAD_REFUSED_WORDS });
    return true;
  }

  try {
    sp.on('mainMenuOpened', guard('return to title', returnedToTitle));
  } catch (e) {
    // Older SkyrimPlatform builds do not expose the native title event.
    log('menu: this engine does not expose native main menu arrival');
  }

  /*
    THE SERVER ENDED THIS SESSION ON PURPOSE (#1157).

    A refusal at the door, a missing join pass or load order report, a ban, a
    character dead for good, a staff /kick. The server says the sentence, then
    says { end: <that sentence> } on the line (chat.js hands it here as
    'session:end'), and kicks a few seconds later. skymp5-client connects
    again after every disconnect and logs in as the same character
    (networkingService.ts and AuthService.handleConnectionAccepted in the
    fork), so the kick alone brought the same session straight back, to be
    told the same sentence and ended again, for as long as the game stayed open.

    So the game ends its own side first, the way afkOut does: the connection
    closes (destroyClient, so the client has no disconnect to answer and
    nothing to connect again), the game goes to the main menu, and the
    character choice comes back with the sentence on it and no place in line.
    Nothing connects again until the person picks a character (relogAs). In
    update only (quitToMainMenu is Papyrus).

    What it ends is the connection, so that is what it asks about: a game that
    has already closed its own (moved out, or ended once already) has nothing
    to end, and one that picked again and is still loading into the world has.
  */
  function sessionEnded(sentence) {
    let up = false;
    try { up = !!sp.mpClientPlugin.isConnected(); } catch (e) { up = false; }
    if (!up) { log('session: the server ended a session this game had already closed'); return; }
    afkGone = true;
    afkBadge(0);
    const me = PROFILE;
    log('session: the server ended it ("' + sentence + '"), so the connection is closed and the game goes ' +
        'to the character choice as profile', me + '; nothing connects again until a character is picked');
    afkClose();
    try { globalThis.__thornswoodInWorld = false; } catch (e) { }
    try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('session: could not close the connection to the game server:', e); }
    try { sp.Game.quitToMainMenu(); } catch (e) { log('session: could not go to the main menu:', e); }
    if (!chooseAtMenu || !(me > 0)) {
      log('session: this game does not choose its character at the menu, so it stays at the main menu');
      return;
    }
    backToChoice({ id: me, name: myName(), ended: sentence });
  }

  /*
    THE ENGINE TURNED THE CONNECTION AWAY (#1893).

    A refusal at the engine's own door (no free incoming connections, IP
    recently connected, already connected, banned) never reaches the gamemode,
    so nothing says { end } for it. The fork's networkingService.ts no longer
    answers it with a new connection: it closes the client and leaves the
    reason in storage.thornswoodConnectionDenied ({ error, at }). This shows
    it at the character choice the way sessionEnded shows the server's
    sentence, and nothing connects again until a character is picked
    (relogAs). A hot reload does not show an old one again.
  */
  let deniedSeenAt = 0;
  // By type: an unset key in storage is a function, not undefined (#3333).
  function deniedInStorage() {
    try {
      const d = sp.storage.thornswoodConnectionDenied;
      return (d && typeof d === 'object') ? d : null;
    } catch (e) { return null; }
  }
  deniedSeenAt = Number((deniedInStorage() || {}).at) || 0;
  function connectionDenied(reason) {
    const me = PROFILE;
    const sentence = 'The server turned the connection away' + (reason ? ': ' + reason : '.');
    log('session: ' + sentence + ' The game goes to the character choice as profile', me + '; nothing connects again until a character is picked');
    afkGone = true;
    afkBadge(0);
    afkClose();
    try { globalThis.__thornswoodInWorld = false; } catch (e) { }
    try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('session: could not close the connection to the game server:', e); }
    try { sp.Game.quitToMainMenu(); } catch (e) { log('session: could not go to the main menu:', e); }
    if (!chooseAtMenu || !(me > 0)) {
      log('session: this game does not choose its character at the menu, so it stays at the main menu');
      return;
    }
    backToChoice({ id: me, name: myName(), ended: sentence });
  }
  sp.on('update', guard('idle check', () => {
    const now = Date.now();
    const denied = deniedInStorage();
    if (denied && (Number(denied.at) || 0) > deniedSeenAt) {
      deniedSeenAt = Number(denied.at) || 0;
      connectionDenied(String(denied.error || ''));
      return;
    }
    if (afkOutAsked) {
      const why = afkOutAsked;
      afkOutAsked = '';
      afkOut(why);
      return;
    }
    if (sessionEndAsked) {
      const sentence = sessionEndAsked;
      sessionEndAsked = '';
      sessionEnded(sentence);
      return;
    }
    if (now - afkSampleAt < AFK_SAMPLE_MS) { return; }
    afkSampleAt = now;
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (here && !afkHere) {
      // Into the world, the first time or back from the choice: the clock starts now.
      afkGone = false;
      afkLastInput = now;
      afkWas = null;
      afkTouched = false;
    }
    afkHere = here;
    if (!here || afkGone) {
      afkBadge(0);
      if (afkAskAt) { afkClose(); }
      return;
    }
    if (afkAskAt) {
      // The window is up: only its button counts, and the game goes when its minute does.
      if (now - afkAskAt >= AFK_WINDOW_S * 1000) {
        afkOut('no answer to "Are you still here?" in ' + AFK_WINDOW_S + ' seconds');
      }
      return;
    }
    // The race handler's answer, not an ask of its own (#4478).
    const creating = raceWasOpen;
    if (afkInput() || creating) {
      afkLastInput = now;
      afkSince = true;
    }
    afkBadge(now - afkLastInput >= AFK_AWAY_MS ? afkLastInput : 0);
    if (afkSince && now - afkSaidAt >= AFK_ACTIVE_EVERY_MS) {
      afkSaidAt = now;
      afkSince = false;
      tellServer('/afk active');
    }
    if (now - afkLastInput >= AFK_MS) { afkAsk(now); }
  }));

  /*
    ------------------------------------------------- change character (#3128)

    Patrick's ask: switch to another character from inside the game, without
    closing Skyrim and going back through the launcher, and the same screen
    picks a slot, makes a new character and deletes one. His answer on the
    report page, 22 Oct: any time out of combat, after a 10 s wait in place.

    THE WAY OUT IS THE ONE THE IDLE CHECK TAKES. Change character on the
    Esc menu's Character page says 'menu:switch'. The character has to be out of combat, and
    then stand where it is for SWITCH_WAIT_MS, a line a second saying how long
    is left. Moving more than SWITCH_MOVE_UNITS, getting into combat, losing
    health, dying or leaving the world stops it and says why; the button
    again stops it too. At the end the connection to the game server closes
    (destroyClient, so skymp5-client does not connect again as the same
    character), the game goes to the main menu, and the character choice
    comes up with the slots, the one just left lit (backToChoice). A slot
    plays that character, an empty one makes a new one and the delete icon
    forgets one, the way the choice at the start of a game does; a pick
    connects again (relogAs) as whoever was picked (pickedAgain).

    The game server sees a connection close, as when somebody quits, so the
    character left is put away the same way. Out of combat is this game's
    check: closing Skyrim leaves at any moment, so a check on the server
    would hold nobody who wanted out, and the wait is there so a switch is
    not a way out of a fight.

    In update only: quitToMainMenu and the reads of the character are
    Papyrus, and the menu's message arrives on tick.
  */
  const SWITCH_WAIT_MS = 10000;
  const SWITCH_MOVE_UNITS = 32;
  let switchAsked = false;   // the button was pressed, for the next update
  let switchAt = 0;          // when the wait began, 0 while there is none
  let switchFrom = null;     // { x, y, z, hp } when it began
  let switchSaid = 0;        // the whole seconds left that were last said

  /* What would stop a switch now, in words, or '' when nothing would. */
  function switchHeld(pc) {
    if (!pc) { return 'there is no character'; }
    try { if (pc.isDead()) { return 'your character is dead'; } } catch (e) { }
    try { if (pc.isInCombat()) { return 'you are in combat'; } } catch (e) { }
    return '';
  }

  function switchWhere(pc) {
    try {
      return { x: pc.getPositionX(), y: pc.getPositionY(), z: pc.getPositionZ(),
               hp: pc.getActorValue('Health') };
    } catch (e) { return null; }
  }

  function switchStop(why) {
    switchAt = 0;
    switchFrom = null;
    switchSaid = 0;
    note('Change of character stopped: ' + why + '.');
  }

  function switchStart(now) {
    if (!chooseAtMenu || !(PROFILE > 0)) {
      note('This game does not choose its character in the game. Close Skyrim and press Play to pick another.');
      return;
    }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    const held = switchHeld(pc);
    if (held) { note('You cannot change character now: ' + held + '.'); return; }
    switchFrom = switchWhere(pc);
    if (!switchFrom) { note('You cannot change character now: your character could not be found.'); return; }
    switchAt = now;
    switchSaid = 0;
    log('change character: profile', PROFILE, 'asked; waiting', SWITCH_WAIT_MS / 1000 + 's in place');
  }

  function switchLeave() {
    const me = PROFILE;
    const name = myName();
    switchAt = 0;
    switchFrom = null;
    log('change character: ' + SWITCH_WAIT_MS / 1000 + 's in place and out of combat, so out of the world ' +
        'to the character choice as profile', me, '(' + (name || 'no name') + ')');
    afkGone = true;
    afkBadge(0);
    afkClose();
    try { globalThis.__thornswoodInWorld = false; } catch (e) { }
    try { sp.mpClientPlugin.destroyClient(); } catch (e) { log('change character: could not close the connection to the game server:', e); }
    try { sp.Game.quitToMainMenu(); } catch (e) { log('change character: could not go to the main menu:', e); }
    backToChoice({ id: me, name: name, switched: true });
  }

  sp.on('update', guard('change character', () => {
    const now = Date.now();
    if (switchAsked) {
      switchAsked = false;
      if (switchAt) { switchStop('as you asked'); return; }
      switchStart(now);
      return;
    }
    if (!switchAt) { return; }
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (!here || afkGone) { switchStop('you left the world'); return; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    const held = switchHeld(pc);
    if (held) { switchStop(held); return; }
    const at = switchWhere(pc);
    if (!at) { switchStop('your character could not be found'); return; }
    const dx = at.x - switchFrom.x, dy = at.y - switchFrom.y, dz = at.z - switchFrom.z;
    if (dx * dx + dy * dy + dz * dz > SWITCH_MOVE_UNITS * SWITCH_MOVE_UNITS) { switchStop('you moved'); return; }
    // Against the most it has been since the wait began, so health coming
    // back first does not hide a hit after it.
    if (at.hp < switchFrom.hp) { switchStop('you were hurt'); return; }
    switchFrom.hp = at.hp;
    const left = Math.ceil((SWITCH_WAIT_MS - (now - switchAt)) / 1000);
    if (left <= 0) { switchLeave(); return; }
    if (left !== switchSaid) {
      switchSaid = left;
      note('Changing character in ' + left + (left === SWITCH_WAIT_MS / 1000 ? '. Stay where you are.' : '.'));
    }
  }));

  /* The choice is on screen and this block is holding it up: asking the page
     where it is (1) or watching it (2). */
  function choiceUp() { return menuPhase === 1 || menuPhase === 2; }

  /*
    WHAT THE CHOICE PAGE CANNOT DO FOR ITSELF, every tick that it is up:
    WHICH WINDOW THE KEYS ARE GOING TO. Djinn, 25 September: the sealed scroll
    opened at 16:23:50 with nobody at the game, because four key presses typed
    into another program reached it (thornswood-input.log for that window: fg
    another window, focus 0, keys 4). The scroll was made click only the same
    day; the slots behind it were not, and they play the lit character on
    Enter, so the same stray keys still took somebody into the world as
    whoever happened to be lit. A page has no way to ask who has the keyboard.
    sp.win32.foregroundWindow does, and the pulse already asks it every five
    seconds once the world is up. So it is asked once a second here and the
    answer is handed to the page, which swallows every key while the game is
    behind something else. The first answer also tells the page the front
    can take a click (#7763). At the opening handshake, answer even if
    Windows could not be asked, without granting the keyboard. After that
    ask once a second, not on every tick.
  */
  function menuWatch(now, opening) {
    if (opening || now - menuFgAt > 1000) {
      menuFgAt = now;
      let fg = null;
      try {
        if (sp.win32 && typeof sp.win32.foregroundWindow === 'function') {
          fg = sp.win32.foregroundWindow();
        }
      } catch (e) { fg = null; }
      if (fg || opening) {
        const here = !!(fg && fg.isGame);
        T.js('try{window.thornswoodSelect&&window.thornswoodSelect.keys(' +
             (here ? 'true' : 'false') + ');}catch(e){}');
        // Said when it changes and never on the repeats, so the log shows
        // when somebody left the game and came back and nothing else.
        if (fg && menuFgWas !== here) {
          menuFgWas = here;
          log('menu: the keys are going to', here ? 'the game' : ('another window (' + (fg.exe || fg.title || 'unnamed') + '), so the choice page ignores them'));
        }
      }
    }
  }

  /*
    The page's own ask, 'select:keycheck <n>' (#591): a key landed with no
    answer from the last moment, so it is held until Windows is asked again,
    now rather than on the next second. The answer carries the same n, which
    is what lets the page act on the held key. Nothing is written to the log:
    menuWatch already says when the keyboard moves.
  */
  function menuKeyCheck(ask) {
    const n = Number(ask) || 0;
    let fg = null;
    try {
      if (sp.win32 && typeof sp.win32.foregroundWindow === 'function') {
        fg = sp.win32.foregroundWindow();
      }
    } catch (e) { fg = null; }
    const here = !!(fg && fg.isGame);
    T.js('try{window.thornswoodSelect&&window.thornswoodSelect.keys(' +
         (here ? 'true' : 'false') + ',' + n + ');}catch(e){}');
  }

  /*
    THE WORLD ARRIVED WITH THE CHOICE STILL UP AND NOTHING PICKED.

    Djinn on dev, 24 September: "Sitting on the character select window for
    too long causes you to lose your cursor, pressing F6 doesn't work, and you
    have to esc to quit".

    Too long was three minutes: the fork's skymp5-client used to log in as
    the settings' profileId, the last character played, after three minutes
    with no pick. It no longer does (#7687): that login never had a join pass,
    because the launcher fetches one only for a character picked here, so the
    server dropped it 180 s later. The client now logs in only as the
    character picked. What still brings the world up under a choice nobody
    made is a save something else loaded, which __thornswoodUncausedLoad
    counts. Then menuChose never ran, so the page
    was never acked and never hid itself, and the list the launcher wrote was
    still on disk. The update tick then did what it always does when the
    world is up: stopped this block, dropped focus and reloaded the page, and
    the reload drew the choice again from that list. A full screen choice
    over the world with no cursor, and a click the client no longer listens
    for. The game had the keyboard, so Escape reached the System page. F6 did
    raise focus, and applyFocus put it back down on its next pass, because a
    focus nothing claimed is only held inside character creation.

    It was never the two minute F6 cap. Update does not fire at the main
    menu, so applyFocus never runs there: the two logs on this machine from
    23 September (the dev build's at 20:07, the live one's at 10:20) have no
    pulse, no frame line and no F6 line between the choice going up and the
    pick, and the 20:07 one had the choice up for 57 seconds.

    So the page goes the way a pick takes it: the claim is let go, the page
    is told to close, and the list is removed so the reload in the world
    cannot bring it back, and the log says so with the uncaused load count,
    because a world nobody picked is a fault to find.
  */
  function menuGone() {
    T.claimFocus('select', false);
    T.js('try{window.thornswoodSelect&&window.thornswoodSelect.close();}catch(e){}');
    try { require('fs').unlinkSync('Data/Platform/UI/thornswood-characters.js'); } catch (e) { }
    // The client logs in only as a character picked here, so a world with
    // nothing picked came from a load: the uncaused count says whether a
    // save something else loaded is it.
    let uncaused = '?';
    try { uncaused = String(Number(globalThis.__thornswoodUncausedLoad) || 0); } catch (e) { }
    log('menu: the world loaded with the choice still up and nothing picked here',
        '(profile ' + PROFILE + '; uncausedLoads=' + uncaused + '; the client logs in only as a',
        'character picked, so something else loaded the world).',
        'Taking the choice down so it does not sit over the world with no cursor');
  }

  // ---------------------------------------------------------------- focus --
  // One arbiter, because focus is the thing that kept going wrong.
  //
  // browser.setFocused(true) raises DInputHook::ChromeFocus, and while that is
  // up the game gets no keyboard and no mouse at all. skymp5-client binds Enter
  // and F6 to raise it whenever none of its own menus are open, and binds only
  // Escape to lower it, which is why an Enter pressed in the world used to
  // leave you standing in Riften unable to move.
  //
  // So nothing sets it directly. Everything that wants the mouse claims it by
  // name, and this puts the flag where the claims say it should be, every
  // frame, in both directions.
  const claims = {};

  function anyClaim() {
    for (const k in claims) { if (claims[k]) return true; }
    return false;
  }

  /**
   * True while character creation is on screen.
   *
   * The one place focus is never touched. setFocused(false) also sends a hide
   * to the game's own CursorMenu whenever the matching setFocused(true) is what
   * opened it, and that hide landing on the race menu's cursor is how the
   * cursor kept disappearing mid creation. skymp5-client already refuses to
   * raise focus there, so there is nothing to lower either.
   */
  function raceMenuOpen() {
    try { return !!sp.Ui.isMenuOpen('RaceSex Menu'); } catch (e) { return false; }
  }

  function gameMenuOpen() {
    try { return sp.Utility.isInMenuMode(); } catch (e) { return true; }
  }

  /**
   * A menu that owns the keyboard, asked for by name.
   *
   * Utility.isInMenuMode was the gate on the chat key and it is the wrong
   * question. Your log said so four times:
   *
   *     [front] chat key seen, but the game says a menu is open
   *
   * while you were standing in the world. It answers yes for things that are
   * not in anybody's way, the browser's own CursorMenu among them, which is
   * raised and lowered by the very focus handling this file does. So enter was
   * being swallowed by a menu that exists because of the chat.
   *
   * This asks about the menus that actually mean something instead. The list is
   * skymp5-client's own badMenus, which it uses for the same purpose, plus the
   * few that take text.
   *
   * Every name here is Skyrim's own, and Skyrim is not consistent about the
   * space: some have one and some do not, and Ui.isMenuOpen answers no to a
   * name that is off by a character rather than saying it has never heard of
   * it. 'Favorites Menu' was such a name. The quick favourites menu, the one
   * on Q, is 'FavoritesMenu', so for as long as somebody had it open this file
   * believed no menu was open at all: the chat key, the emote wheel and the
   * old stuck and controls watchdogs (#2620) all treated it as open world. The magic
   * menu was simply missing. Both are what skymp5-client's own isBadMenuShown
   * asks for, spelled the way it spells them.
   */
  const KEYBOARD_MENUS = [
    'Console', 'Crafting Menu', 'ContainerMenu', 'Dialogue Menu', 'FavoritesMenu',
    'GiftMenu', 'InventoryMenu', 'Journal Menu', 'Lockpicking Menu', 'Loading Menu',
    'MagicMenu', 'MapMenu', 'RaceSex Menu', 'StatsMenu', 'TweenMenu', 'Main Menu',
    'MessageBoxMenu', 'Book Menu', 'Sleep/Wait Menu', 'Barter Menu', 'Training Menu',
  ];

  /*
    Asked at most four times a second, not thirty times a frame.

    busyMenuOpen walks twenty menus and calls into the game for each one, and
    three update handlers call it every frame, so the real cost was about sixty
    native calls per frame for an answer that cannot change between two frames
    in any way a person could act on. A menu opening a quarter of a second
    later than it might have is not something anybody can see; sixty calls a
    frame is.
  */
  const MENU_CACHE_MS = 250;
  let menuCachedAt = 0;
  let menuCached = '';

  function busyMenuOpenNow() {
    let asked = false;
    for (const name of KEYBOARD_MENUS) {
      try {
        if (sp.Ui.isMenuOpen(name)) { return name; }
        asked = true;
      } catch (e) { }
    }
    // Ui.isMenuOpen answered nothing at all, so fall back to the blunt test
    // rather than handing the keyboard over blind.
    if (!asked) { return gameMenuOpen() ? 'a menu' : ''; }
    return '';
  }

  function busyMenuOpen() {
    const now = Date.now();
    if (now - menuCachedAt < MENU_CACHE_MS) { return menuCached; }
    menuCachedAt = now;
    menuCached = busyMenuOpenNow();
    return menuCached;
  }

  // Menus the game can raise while the browser holds the keyboard, which is
  // to say the ones that need no key press: a load screen, a quit, a forced
  // message box, somebody talking to you.
  const SELF_OPENING_MENUS = [
    'Loading Menu', 'Main Menu', 'MessageBoxMenu', 'Dialogue Menu', 'RaceSex Menu',
  ];

  function interrupted() {
    for (const name of SELF_OPENING_MENUS) {
      try { if (sp.Ui.isMenuOpen(name)) { return name; } } catch (e) { }
    }
    return '';
  }

  // Focus that is up while nothing here claimed it, and since when.
  let strayFocusSince = 0;

  /*
    A PANEL TAKES THE KEYBOARD AT ONCE, KEYS DOWN OR NOT. Issues 528 and 898.

    Djinn on dev, 24 September: after picking a character F and the mouse
    wheel stopped at a very close third person view and Tab did not open the
    Tween Menu. His platform log for that session names it:

      14:59:36.506 input: 84 keys in 5s, browser focus no, menu yes [RaceSex Menu]
      14:59:41.108 focus claimed by party (holding: party)
      14:59:44.104 focus released by party (holding: nobody)
      14:59:46.512 input: 1878 keys in 5s, browser focus no, menu yes [RaceSex Menu]
      15:00:01.522 input: 1800 keys in 5s, browser focus yes, menu no, controls on

    Shift and P were down, for the P in the name he typed, when the party
    window opened and raised focus. DInputHook.cpp in the fork handed the
    game none of the keyboard while focus was up, key ups included, so the
    game held Shift and P down for the rest of the session. Blade (K, 25
    September) and Djinn (the emote wheel and K, 26 and 27 September) hit
    the same.

    Issue 528 made this plugin hold a claim back until every key was up, for
    up to a second. Issue 898 fixed it where it happens: the fork's
    DInputHook now lets the key up of every key the game holds through while
    focus is up (HeldKeyRelease, in the client that records\client-build.json
    names), and still withholds every key down. So a panel takes the keyboard
    on the frame it asks, and a key that was down comes up in the game when
    it is let go. The wait is gone; nothing here has to know which keys are
    down.

    keysHeldNow is SKSE's count of the keys under the fingers, which the idle
    watch reads.
  */
  function keysHeldNow() {
    try { return sp.Input.getNumKeysPressed() || 0; } catch (e) { return 0; }
  }

  /**
   * Put the focus flag where the claims say it should be.
   *
   * The line that used to be here said: if nothing wants focus and the race
   * menu is open, leave it alone. That was to protect the cursor, because
   * setFocused(false) also sends a hide to the game's own CursorMenu. What it
   * actually built was a trap with no way out.
   *
   * Something raised focus during character creation. While focus is up
   * DirectInput is withheld from the game, so escape, enter and every other
   * key did nothing, and the one thing that could have put it back refused to,
   * for as long as the race menu was open, which was forever because you
   * cannot finish a race menu you cannot press a key in. Your log shows it
   * exactly: one line saying keys work, and then nothing ever again.
   *
   * So the guard is now a pause rather than a veto. A second of grace, which
   * covers the flicker it was written for, and then the keyboard comes back
   * whatever is on screen. A cursor that blinks is a cosmetic problem. A
   * keyboard that never returns is somebody closing the game through the task
   * manager.
   */
  function applyFocus() {
    let up;
    try { up = !!sp.browser.isFocused(); } catch (e) { return; }
    /*
      F6 IS A PERSON, NOT A STRAY, AND NOW IT IS ASKED FOR BY NAME.

      skymp5-client binds F6 to toggling browser focus. Somebody looking at a
      panel with no claim behind it presses F6, focus goes up, and this
      function put it straight back down on the very next frame, for ever. No
      cursor, and with focus down the browser is sent no keys and no clicks
      either, so the panel's own Escape and Close are unreachable: Task
      Manager was the only way out, which is exactly what Djinn reported on
      22 September.

      THE FIRST ANSWER TO THAT DID NOT WORK, AND THIS IS WHY. It held an
      unexplained focus once it had been up 1.2 seconds. Outside the race menu
      nothing ever got to 1.2 seconds: the first frame fell through to the put
      down below, so F6 at a panel still did nothing. tools\test-f6-focus.js
      run against that text has the focus down again on the first frame.
      Inside the race menu it did hold, for two minutes, with the browser
      hidden because a menu was open and nothing claimed: a keyboard taken
      from the race menu and given to a page nobody could see.

      AND THE PUT DOWN ON THE FIRST FRAME HAS TO STAY. skymp5-client binds
      Enter to raise focus as well (browserService.ts in the fork, at the
      commit client-build.json records), and that put down is the only thing
      that stops an Enter pressed in the world leaving somebody unable to
      move. So the two keys are told apart at the key rather than guessed at
      here: F6 is watched for by watchFocusKeys below, and the focus it asks
      for counts as a claim until F6 or Escape gives it back, a claim comes
      along and takes over, a menu opens by itself, or MANUAL_FOCUS_MS runs
      out. Every other focus nothing asked for, Enter's included, goes back
      down exactly as it did before.
    */
    const claimed = anyClaim();
    if (claimed) { manualFocusSince = 0; }
    const want = claimed || manualFocusHeld();

    if (up === want) { strayFocusSince = 0; return; }

    if (!want) {
      if (!strayFocusSince) { strayFocusSince = Date.now(); }
      const waited = Date.now() - strayFocusSince;
      if (raceMenuOpen() && waited < 1200) { return; }
      if (waited >= 1200) {
        say('something took the keyboard and nothing here asked for it, taking it back');
      }
    }

    try { sp.browser.setFocused(want); } catch (e) { }
    strayFocusSince = 0;
  }

  /*
    When somebody's own F6 raised focus, and how long that is allowed to last.

    Two minutes, the same number and the same reasoning as every other cap in
    this file: far longer than anybody spends reading a panel, far shorter
    than giving up on the game. Without it, a focus raised by F6 and never
    lowered would be a keyboard that never comes back, which is the fault the
    caps exist for.
  */
  let manualFocusSince = 0;
  const MANUAL_FOCUS_MS = 120000;

  /** Whether an F6 focus still stands, ending it when it should end. */
  function manualFocusHeld() {
    if (!manualFocusSince) { return false; }
    // A load screen, a message box or somebody talking to you needs the
    // keyboard the page is holding, the same reason the chat box is shut.
    const over = interrupted();
    if (over) {
      say('F6 focus given back, ' + over + ' opened');
      manualFocusSince = 0;
      return false;
    }
    if (Date.now() - manualFocusSince < MANUAL_FOCUS_MS) { return true; }
    say('F6 focus has been up for ' + Math.round(MANUAL_FOCUS_MS / 60000) +
        ' minutes, taking it back');
    manualFocusSince = 0;
    return false;
  }

  /*
    F6, AND THE ESCAPE THAT ENDS IT, ARE ASKED OF THE KEYBOARD, NOT WAITED FOR
    AS KEY EVENTS. 0x40 is F6's DirectInput scan code, the code
    skymp5-client's own binding asks for (DxScanCode.F6).

    buttonEvent cannot hear the F6 that gives the keyboard back. It is built
    from the game's own input events (the kButton case in EventHandler.cpp in
    the fork), and while focus is up DInputHook.cpp hands the game no key
    downs, only the key up of a key it already held (issue 898). The snapshot it reads first goes to the browser and
    nowhere else: OnKeyStateChange in the fork's main.cpp returns at once
    unless the browser has focus, and then only injects the key into it.
    This machine's platform log for 23 September agrees: the K panel held
    focus from 10:21:04 to 10:21:31, a class, a profession and a town were
    picked in it with the mouse, and every five second line in between says
    "input: 0 keys in 5s, browser focus yes". Not one button event of any
    kind reached this file while focus was up. An F6 caught there would
    raise focus, and the F6 meant to lower it would never arrive:
    skymp5-client would lower it and applyFocus would raise it again, for two
    minutes.

    skymp5-client hears F6 with focus up because it asks Input.isKeyPressed
    whenever the number of keys held changes (keyboardEventsService.ts in the
    fork). This asks the same question the same way, so the two see the same
    presses, for one call a frame, the same one skymp5-client already makes.
    Both codes are keyboard codes to Input.isKeyPressed, so the left stick
    click (0x40 from a pad) and the right mouse button (1 from a mouse) are
    neither of them.

    Set outright rather than toggled, because skymp5-client toggles on the
    same press and two toggles cancel: whichever of the two runs first, the
    arbiter above ends up where this says. Nothing while a claim holds the
    keyboard, since focus is already up and the claim decides when it comes
    down. Nothing in a menu that owns the keyboard either, which is
    skymp5-client's own list of menus it refuses F6 in plus the few that take
    text (KEYBOARD_MENUS above): in the race menu a raised focus is a keyboard
    taken from the race menu and handed to a page that is hidden.

    Escape ends it too, the way skymp5-client's own Escape binding lowers
    focus.
  */
  const F6_KEY = 0x40;
  let f6Was = false;
  let escWas = false;
  let keysHeldWas = -1;

  function watchFocusKeys() {
    if (!T.ready) { return; }
    let held;
    try { held = sp.Input.getNumKeysPressed(); } catch (e) { return; }
    if (held === keysHeldWas) { return; }
    keysHeldWas = held;
    let f6 = false;
    let esc = false;
    try {
      f6 = !!sp.Input.isKeyPressed(F6_KEY);
      esc = !!sp.Input.isKeyPressed(ESC);
    } catch (e) { return; }
    const f6Down = f6 && !f6Was;
    const escDown = esc && !escWas;
    f6Was = f6;
    escWas = esc;
    if (escDown && manualFocusSince) {
      manualFocusSince = 0;
      say('Escape, the F6 keyboard goes back to the game');
    }
    if (f6Down) { f6Pressed(); }
  }

  function f6Pressed() {
    if (anyClaim()) { return; }
    if (manualFocusSince) {
      manualFocusSince = 0;
      say('F6 again, the keyboard goes back to the game');
      applyFocus();
      return;
    }
    const busy = busyMenuOpen();
    if (busy) {
      say('F6 seen, but ' + busy + ' is open');
      return;
    }
    manualFocusSince = Date.now();
    say('F6: the cursor is on the overlay until F6 or Escape, or ' +
        Math.round(MANUAL_FOCUS_MS / 60000) + ' minutes');
    applyFocus();
  }

  /*
    NO CLOCK ON A CLAIM (#9529). Until 20 December every claim but the chat
    box's was taken back after two minutes, and its window closed with it:
    the Esc menu shut itself under somebody reading it (a Main session on
    18 December shows "the menu claim has held the keyboard for two minutes,
    closing it and taking it back" at 01:04:37, two minutes to the
    millisecond after menu:opened).

    That cap was written for claims that went up and never came down, so the
    keyboard stayed with a page that had nothing on it. Each way that
    happened is now closed where it happens:
      - every panel claims on its page's own "opened", once its window is
        drawn and holding focus, so its Escape and its Close can always be
        reached, and releases on that page's "closed";
      - the wheel and the away window claim on the page's word that they are
        drawn (__shown, afk:shown), not before (they claimed first and asked
        the page after, so a page with no wheel kept the keyboard);
      - a page that reloads takes every window with it, and every claim goes
        with them (see 'bridge is up').
    A panel's time on screen is the person's to choose.
  */

  /*
    EVERY WINDOW THAT BELONGS TO THE WORLD, by the name it claims the
    keyboard under, so leaving the world closes each one (worldOffScreen,
    #8932). It was the cap's list until #9529 took the cap away; nothing
    closes a window from it on a clock. The wheel's name is thornswoodEmotes,
    and the select window is the choice itself, which leaving the world
    does not close.
  */
  const WORLD_WINDOWS = {
    skills: 'thornswoodSkills', party: 'thornswoodParty', journal: 'thornswoodJournal',
    board: 'thornswoodBoard', repair: 'thornswoodRepair', treat: 'thornswoodTreat', preserve: 'thornswoodPreserve',
    trade: 'thornswoodTrade', merchant: 'thornswoodMerchant', select: 'thornswoodSelect', wheel: 'thornswoodEmotes',
    afk: 'thornswoodAfk', maneuvers: 'thornswoodManeuvers', ride: 'thornswoodRide',
    help: 'thornswoodHelp', settings: 'thornswoodSettings', box: 'thornswoodBox', ship: 'thornswoodShip', stall: 'thornswoodStall',
    furniture: 'thornswoodFurniture', dungeon: 'thornswoodDungeon', loot: 'thornswoodLoot', menu: 'thornswoodMenu', dungeons: 'thornswoodDungeons',
    carcass: 'thornswoodCarcass', pet: 'thornswoodPet', fishing: 'thornswoodFishing', hallboard: 'thornswoodHallBoard'
  };

  T.claimFocus = function (who, on) {
    if (!!claims[who] === !!on) return;
    claims[who] = !!on;
    ownNameToClient();
    // Logged every time, because a claim that goes up and does not come down is
    // indistinguishable from the game freezing: focus withholds DirectInput,
    // so the keyboard stops reaching the game AND stops reaching every plugin
    // that would otherwise notice something was wrong. When somebody says a
    // key locked everything up, this line is the only place the answer lives.
    say('focus ' + (on ? 'claimed by ' : 'released by ') + who +
        ' (holding: ' + (Object.keys(claims).filter(function (k) { return claims[k]; })
                          .join(', ') || 'nobody') + ')');
    applyFocus();
  };
  T.hasFocus = function (who) { return !!claims[who]; };

  /*
    YOUR OWN NAME OVER YOUR OWN HEAD (#9832). The game client draws it
    (ownNameTag.ts in the engine fork) unless __thornswoodOwnName is false.
    Settings, Screen hides it (OwnName in Thornswood.ini). So does any window
    of ours that has the mouse: a name is drawn over the page, and your
    character stands in the middle of the screen, behind the window. The chat
    box is at the side and covers nobody, so typing leaves the name up.
  */
  function ownNameToClient() {
    const windowOpen = Object.keys(claims).some(function (who) { return who !== 'chat' && claims[who]; });
    globalThis.__thornswoodOwnName = OWN_NAME && !windowOpen;
  }
  ownNameToClient();

  /*
    A PANEL THAT HOLDS THE KEYBOARD HAS A CURSOR (#958) is the fork's job,
    not this file's (#2384). browser.setFocused only queues the Cursor
    Menu's show, so a check on the next frame always found it down, and the
    lower and raise that used to answer it fired on every claim and queued
    a hide on top of the show still on its way. BrowserApiTilted.cpp now
    keeps the show it asked for until the game opens the menu, and shows it
    again from the Cursor Menu's own close event when something else (the
    console closing, a game menu that used the cursor) takes it down while
    focus is up. Nothing here lowers and raises focus to bring it back.
  */

  // ---------------------------------------------------------------- typing --
  // Asked for, not taken.
  //
  // The keyboard is only handed over once the page has said it has a box to
  // type into, and it is handed back on a message from the page.
  //
  // A plugin cannot hear a key press as a buttonEvent while focus is up.
  // DInputHook::GetDeviceData does read the keyboard and call
  // ProcessKeyboardData before it checks ChromeFocus, but ProcessKeyboardData
  // feeds OnKeyStateChange in the fork's main.cpp, which only injects the key
  // into the browser. buttonEvent comes from the game's own input events, and
  // the game gets no key downs; since issue 898 it gets only the key up of a
  // key it already held (HeldKeyRelease), so nothing stays held:
  //
  //     if (hr == DI_OK) { ProcessKeyboardData(rawData); ... }   // to the page
  //     g_heldKeys.Filter(..., listening)                        // the game
  //
  // So no press reaches the game or the plugins; only the page hears keys.
  // Escape below is caught by asking Input.isKeyPressed, the way F6 is (see
  // watchFocusKeys), not by waiting for a buttonEvent, and the cap further down
  // does not need any key at all. Both exist because everything that routes
  // through the page is one stopPropagation away from leaving somebody frozen.
  //
  // Which is exactly what went wrong. Enter raised focus whether or not
  // anything had drawn a chat box, and when there was no box there was nothing
  // on screen and nothing listening: a cursor, no movement, and a fight to get
  // back out.
  let asked = 0;        // when we last asked the page to take the keyboard
  let beat = 0;         // when the page last said it still has it
  let heldSince = 0;    // when the keyboard was handed over, for the hard cap
  let boxReady = false; // the page has said, once, that it has a chat box

  // Connected play keeps these menus open without pausing the game.
  // Suppress chat independently of CEF visibility so inventory kit hints still render.
  const CHAT_GAME_MENUS = ['InventoryMenu', 'ContainerMenu', 'Lockpicking Menu'];
  let chatGameMenuOpen = false;

  function syncChatGameMenu(force) {
    const open = CHAT_GAME_MENUS.some(function (name) {
      try { return sp.Ui.isMenuOpen(name); } catch (e) { return false; }
    });
    if (!force && open === chatGameMenuOpen) { return; }
    chatGameMenuOpen = open;
    if (open) { wantTyping(false); }
    T.js('if(window.thornswoodChat){window.thornswoodChat.setGameMenuOpen(' + open + ');}');
  }

  function chatGameMenuChanged(e) {
    if (T.ready && e && CHAT_GAME_MENUS.includes(e.name)) { syncChatGameMenu(false); }
  }

  sp.on('menuOpen', guard('chat game menu open', chatGameMenuChanged));
  sp.on('menuClose', guard('chat game menu close', chatGameMenuChanged));

  // prefill is typed into an empty box as it opens: '/' from the command key.
  function wantTyping(on, prefill) {
    if (on) {
      if (claims.chat || chatGameMenuOpen) return;
      const fill = JSON.stringify(String(prefill || ''));

      // Once the page has reported a box, the keyboard goes over immediately
      // and the page is told afterwards. Waiting for the answer first was
      // correct and slow: a round trip through executeJavaScript, the page's
      // reply, and the next update tick, during which enter did nothing and a
      // second press did nothing either, because `asked` was set.
      //
      // The safety that made the wait worth it is still here and does not need
      // the wait: the heartbeat below takes the keyboard back on its own if the
      // page stops answering, and typing-fail takes it back at once.
      if (boxReady) {
        beat = Date.now();
        heldSince = Date.now();
        T.claimFocus('chat', true);
        T.js('try{if(window.thornswoodChat){window.thornswoodChat.focusInput(' + fill + ');window.thornswoodChat.state();}else{window.skyrimPlatform.sendMessage("thornswood-front","the page has no chat object, so there is nothing to type into");}}catch(e){try{window.skyrimPlatform.sendMessage("thornswood-front","focusInput threw "+e);}catch(e2){}}');
        return;
      }

      if (asked) return;
      asked = Date.now();
      T.js('try{if(window.thornswoodChat){window.thornswoodChat.focusInput(' + fill + ');window.thornswoodChat.state();}else{window.skyrimPlatform.sendMessage("thornswood-front","the page has no chat object, so there is nothing to type into");}}catch(e){try{window.skyrimPlatform.sendMessage("thornswood-front","focusInput threw "+e);}catch(e2){}}');
      return;
    }
    asked = 0;
    heldSince = 0;
    if (!claims.chat) return;
    T.js('try{window.thornswoodChat&&window.thornswoodChat.blurInput();}catch(e){}');
    // Not waiting for the answer. If the page is in a state where it cannot
    // reply, the keyboard has to come back anyway.
    T.claimFocus('chat', false);
  }

  T.setTyping = wantTyping;
  T.isTyping = function () { return !!claims.chat; };
  // The game menu that takes keys right now, by name, or '' (busyMenuOpen).
  // The voice plugin's lock and mode keys stand down while one is up (#4799).
  T.keyboardMenu = function () { return busyMenuOpen(); };

  // Said once, so a log with nothing in it can be told apart from a log that
  // never had anything to say. If this line is missing, the plugin is not being
  // given key events at all and nothing below it can possibly work.
  let sawAnyKey = false;

  /*
   * A pulse, so a lock can be told apart from the two things it looks like.
   *
   * When the keyboard dies the moment the microphone opens, there are two
   * completely different worlds and no way to tell them apart from the chair:
   *
   *   keys still arriving here  the game is being starved on purpose, which
   *                             means something has raised browser focus and
   *                             DInputHook is zeroing the game's read while
   *                             still feeding plugins.
   *   keys stop here too        DirectInput itself is gone, which is the game
   *                             losing the device rather than anybody taking
   *                             it, and nothing in this build can cause that
   *                             by raising a flag.
   *
   * Every fix so far has been aimed at the first world on the assumption it
   * was that one. This says which it is. Five seconds is often enough to see
   * the gap and rare enough to read.
   */
  let keysSeen = 0;

  /*
   * The last twenty key presses, so the thing that opens the console has to
   * say which key it is on.
   *
   * The console opening is the lock. Two config changes aimed at the two mods
   * whose hotkeys collide with keys held while playing did not stop it, which
   * means the opener is a third thing and guessing at mod lists one at a time
   * is not converging. Every key press passes through this file already, so
   * the cheapest possible answer is to remember the recent ones and print them
   * the moment the console appears. Whatever scan code is sitting at the end
   * of that list is the hotkey, and the hotkey names the mod.
   *
   * Twenty entries of two numbers. It costs nothing and it is only ever read
   * on the one event that matters.
   */
  const recentKeys = [];

  function rememberKey(code) {
    recentKeys.push([code, Date.now()]);
    if (recentKeys.length > 20) { recentKeys.shift(); }
  }

  function recentKeysText() {
    if (!recentKeys.length) { return 'nothing at all'; }
    const now = Date.now();
    const parts = [];
    for (let i = 0; i < recentKeys.length; i++) {
      parts.push(recentKeys[i][0] + ' (' + (now - recentKeys[i][1]) + 'ms ago)');
    }
    return parts.join(', ');
  }
  let lastPulse = 0;

  /*
   * The console opens by itself, and while it is open the game ignores you.
   *
   * That is the whole lockup. The pulse caught it:
   *
   *     input: 173 keys in 5s, browser focus no, menu yes [Console Native UI Menu]
   *
   * 173 keys means the keyboard is fine and the plugin is getting every press.
   * The game is not, because a menu has the input, and the menu is the
   * console. Stuck running follows from the same thing: the last movement the
   * game saw is the last one it will ever see, so the character keeps going.
   *
   * Nobody opened it. It appears on its own, and so far only ever within a
   * second or two of the browser opening a capture device, which is why this
   * looked like a microphone problem for most of a day.
   *
   * Shut it. TESModPlatform.CloseMenu queues a hide for a menu by name, and it
   * is bound in the VM even though the generated type declarations predate it,
   * which is why this goes through the proxy rather than a typed call.
   *
   * Deliberately not conditional on anything. There is no legitimate way for
   * this menu to be open on this build: the console is not how anybody plays
   * here, and a console somebody opened on purpose being shut is a smaller
   * problem than a console nobody opened taking the keyboard.
   */
  /*
   * The client switching itself to single player, said out loud.
   *
   * skymp5-client used to do that whenever a loadGame event arrived that it did
   * not believe it caused: message box, connection closed, syncing stopped.
   * Both halves were invisible from here. The modal took the keyboard, and the
   * disconnect is why the character carried on running with nothing correcting
   * them.
   *
   * It fired on every launch, because Skyrim has no command line for loading a
   * save and this build used Start On Save to walk into the right character,
   * until it left the build (issue #394). That load was real and SkyMP did not
   * cause it, so the guard was right about the facts and wrong about what they
   * meant.
   *
   * The disconnect is patched out in skymp5-client.js and the count is kept
   * here instead, because how often this happens is worth knowing even now
   * that it costs nothing.
   */
  let saidSingle = 0;
  let saidMove = 0;

  sp.on('update', guard('singleplayer', () => {
    let n = 0;
    try { n = Number(globalThis.__thornswoodUncausedLoad) || 0; } catch (e) { return; }
    if (n <= saidSingle) { return; }
    saidSingle = n;
    say('a save was loaded that SkyMP did not cause (' + n + ' so far). ' +
        'still connected; this used to disconnect and lock the keyboard.');
  }));

  /*
   * Which of the two spawn paths put the character in the world.
   *
   * skymp5-client has two and they race on one flag. One moves the character
   * with moveRefrToPosition. The other writes a save on the spot and loads it,
   * which when Start On Save was in the build meant reverting the save it had
   * just finished loading and never coming back out of it. That is the infinite loading
   * screen, and the second path is now told to stand down whenever there is
   * already a game to be in.
   *
   * Worth a line in the log either way. If this stops appearing, the spawn went
   * back through the load and the loading screen is the next thing to expect.
   */
  sp.on('update', guard('spawnpath', () => {
    let n = 0;
    try { n = Number(globalThis.__thornswoodSpawnedByMove) || 0; } catch (e) { return; }
    if (n <= saidMove) { return; }
    saidMove = n;
    say('spawn: the save reload stood down, moving the character instead (' +
        n + ' so far)');
  }));

  /*
   * Every activation, said out loud.
   *
   * Handles, levers and cages do nothing when pressed, and taking the
   * activation block off activators did not change it, which makes sense now:
   * dealWithRef only ever runs on refs the server already knows about, and a
   * lever in a dungeon is not one of those. So it was never blocked by us and
   * something else is eating it.
   *
   * There are only three things it can be and this tells them apart in one
   * press. No line at all means the game never registered an activation, so
   * the press is being lost before anything here sees it. A line with blocked
   * yes means something set blockActivation on that ref and it is still set. A
   * line with blocked no, followed by nothing happening on screen, means the
   * activation ran and the Papyrus script behind it did not, which is a
   * different problem in a different place.
   */
  /* target -> when its activation was last written down. See the log line
     in the activate handler: one per press was one per door in the town. */
  const lastLogged = {};

  /*
   * Which browser backend is actually running.
   *
   * SkyrimPlatform has two: tilted, which is the original CEF stack living in
   * src/tilted and is where DInputHook, ChromeFocus and every input bug chased
   * in this file comes from, and nirnlab, which replaces it with the NirnLab UI
   * Platform SKSE plugin. BrowserApi.cpp picks between them from
   * SkyrimPlatform.ini, and "auto" is NOT a choice: it logs "Auto mode not
   * implemented yet" and falls back to tilted, which upstream's own source
   * calls legacy.
   *
   * Worth one line at startup, because the difference decides whether
   * BrowserApiTilted::SetFocused exists at all, and that function is the only
   * writer of the flag that zeroes every keyboard read.
   */
  try {
    const b = sp.browser.getBackend();
    say('browser backend: ' + ((b && b.name) || 'unknown'));
  } catch (e) {
    say('browser backend: could not ask (' + e + ')');
  }

  // LOCAL TORCHBUG GATE BEGIN
  // Skyrim.esm ACTI CritterFirefly: VMAD FireFly, lootable Torchbug Thorax.
  // These insects are normally spawned locally, with no remote reference.
  // This gate never reports a catch or asks the server to grant an item.
  function createLocalTorchbugGate() {
    let classKey = null, baseId = 0, resolved = false, profileId = null;
    const tracked = new Map();
    function matches(ref) {
      if (!ref) return false;
      if (!resolved) {
        const form = sp.Game.getFormFromFile(0xc2d3f, 'Skyrim.esm');
        baseId = form ? form.getFormID() : 0;
        resolved = true;
      }
      const base = ref.getBaseObject();
      return !!baseId && !!base && base.getFormID() === baseId;
    }
    function release(row) {
      if (!row.owned) return;
      if (row.ref.isActivationBlocked()) row.ref.blockActivation(false);
      row.owned = row.ref.isActivationBlocked();
      if (row.owned) say('torchbug gate: could not restore its activation block');
    }
    function eachOwned(action) {
      tracked.forEach((row, id) => {
        try {
          const ref = sp.ObjectReference.from(sp.Game.getFormEx(id));
          if (!ref || !matches(ref)) { tracked.delete(id); return; }
          row.ref = ref;
          action(row, id);
        } catch (error) {
          tracked.delete(id);
          say('torchbug gate: discarded an unavailable local reference: ' + error);
        }
      });
    }
    function observe(ref) {
      if (!matches(ref)) return false;
      const id = ref.getFormID();
      let row = tracked.get(id);
      if (classKey === 'gatherer') {
        if (row) { release(row); if (!row.owned) tracked.delete(id); }
      }
      else if (!ref.isActivationBlocked()) {
        ref.blockActivation(true);
        if (ref.isActivationBlocked()) tracked.set(id, { ref: ref, owned: true });
        else say('torchbug gate: could not block the local insect');
      }
      return true;
    }
    function scan(cell) {
      if (!cell) return;
      // Unload events can arrive after a temporary form has disappeared.
      // Keep only live references whose activation flag this gate owns.
      eachOwned(() => {});
      const n = cell.getNumRefs(24);
      for (let i = 0; i < n; i++) observe(cell.getNthRef(i, 24));
    }
    function scanHere() {
      const pc = sp.Game.getPlayer();
      if (pc) scan(pc.getParentCell());
    }
    function setClass(value) {
      const next = typeof value === 'string' ? value : null;
      if (next === classKey) return;
      classKey = next;
      eachOwned(row => observe(row.ref));
      scanHere();
    }
    function selectProfile(id) {
      if (profileId === id) return;
      profileId = id;
      classKey = null;
      // The title's browser callback runs while Papyrus is paused. Its pick
      // must finish before the new world can load and supply an update.
      sp.once('update', guard('torchbug profile', scanHere));
    }
    function beforeLoad() {
      eachOwned(row => release(row));
      tracked.clear(); classKey = null; baseId = 0; resolved = false;
    }
    function loaded() { tracked.clear(); classKey = null; baseId = 0; resolved = false; scanHere(); }
    function unload(ref) {
      if (!ref) return;
      const row = tracked.get(ref.getFormID());
      if (row) { release(row); tracked.delete(ref.getFormID()); }
    }
    function activate(ref) {
      if (!observe(ref)) return false;
      if (classKey !== 'gatherer') {
        sp.Debug.notification(classKey ? 'Only a Gatherer can catch torchbugs.' : 'Your character is still loading. Wait before catching torchbugs.');
      }
      // A qualified insect runs its own original activation, once.
      return true;
    }
    return { setClass, selectProfile, beforeLoad, loaded, unload, observe, scan, scanHere, activate };
  }
  // #10158. The server owns the trap. This local reference draws only the
  // mark. No placed projectile, even for a moment (#10157). A copy can be
  // an interior or a world. In the latter, wait for the rune's own cell.
  function createDungeonRune() {
    const file = 'Thornswood-Content.esp';
    let held = null, checkAt = 0;
    function clear() {
      const old = held;
      held = null;
      if (!old) return;
      const ref = sp.ObjectReference.from(sp.Game.getFormEx(old.id));
      if (ref && ref.getBaseObject()?.getFormID() === old.model) {
        ref.disableNoWait(false);
        ref.delete().catch(e => log('dungeon rune: could not remove the mark', e));
      }
    }
    function draw() {
      const now = Date.now();
      if (now < checkAt) return;
      checkAt = now + 200;
      const view = sp.storage.thornswoodDungeonRune;
      const v = view && now - view.seen < 2000 && view.value;
      if (!v || !v.room || !sp.mpClientPlugin.isConnected()) { clear(); return; }
      const pc = sp.Game.getPlayer();
      const cell = pc && pc.getParentCell();
      const world = cell && !cell.isInterior() ? pc.getWorldSpace() : null;
      const at = world || cell;
      const room = sp.Game.getFormFromFile(v.room, file);
      if (!at || !room || at.getFormID() !== room.getFormID() ||
          !cell.isAttached() || !pc.is3DLoaded() || sp.Ui.isMenuOpen('Loading Menu')) {
        clear();
        return;
      }
      const [x, y, z] = v.xyz;
      const dx = pc.getPositionX() - x, dy = pc.getPositionY() - y, dz = pc.getPositionZ() - z;
      if (Math.hypot(dx, dy, dz) > 1800 ||
          (world && (Math.floor(pc.getPositionX() / 4096) !== Math.floor(x / 4096) ||
                     Math.floor(pc.getPositionY() / 4096) !== Math.floor(y / 4096)))) {
        clear();
        return;
      }
      if (held && held.room === v.room) {
        const same = sp.ObjectReference.from(sp.Game.getFormEx(held.id));
        if (same && same.getBaseObject()?.getFormID() === held.model) {
          // The stock art includes a Havok box. Only the server tests steps.
          if (!held.quiet && same.is3DLoaded()) {
            sp.setCollision(held.id, false);
            held.quiet = true;
          }
          return;
        }
      }
      clear();
      const base = sp.Game.getFormFromFile(v.model, file);
      if (!base || base.getType() !== 34 /* STAT */) return;
      const ref = pc.placeAtMe(base, 1, false, true);
      if (!ref) return;
      const mark = { id: ref.getFormID(), room: v.room, model: base.getFormID(), quiet: false };
      held = mark;
      try {
        sp.TESModPlatform.moveRefrToPosition(ref, cell, world, x, y, z, ...v.angles);
      } catch (e) {
        clear();
        throw e;
      }
      // A delayed native call must not turn a mark back on after the blast.
      Promise.resolve(ref.setScale(v.scale)).then(() => {
        if (held !== mark) return;
        if (sp.storage.thornswoodDungeonRune?.value?.room !== mark.room) { clear(); return; }
        const same = sp.ObjectReference.from(sp.Game.getFormEx(mark.id));
        if (same && same.getBaseObject()?.getFormID() === mark.model) same.enableNoWait(false);
      }).catch(e => {
        if (held === mark) clear();
        log('dungeon rune: could not show the mark', e);
      });
    }
    return { clear, draw };
  }
  const dungeonRune = createDungeonRune();
  sp.on('update', guard('dungeon rune', dungeonRune.draw));
  sp.on('preLoadGame', guard('dungeon rune before load', dungeonRune.clear));

  const localTorchbugs = createLocalTorchbugGate();
  T.localCritterGate = localTorchbugs;
  T.localCritterClass = guard('torchbug class', value => localTorchbugs.setClass(value));
  sp.on('objectLoaded', guard('torchbug loaded', e => {
    if (!e || !e.object) return;
    const ref = sp.ObjectReference.from(e.object);
    if (e.isLoaded) localTorchbugs.observe(ref); else localTorchbugs.unload(ref);
  }));
  sp.on('cellFullyLoaded', guard('torchbug cell', e => { if (e && e.cell) localTorchbugs.scan(e.cell); }));
  sp.once('update', guard('torchbug start', () => localTorchbugs.scanHere()));
  sp.on('update', guard('torchbug target', () => localTorchbugs.observe(sp.Game.getCurrentCrosshairRef())));
  sp.on('preLoadGame', guard('torchbug before load', () => localTorchbugs.beforeLoad()));
  sp.on('loadGame', guard('torchbug after load', () => localTorchbugs.loaded()));
  // LOCAL TORCHBUG GATE END

  /*
    Beds are sleepable for everybody (#839).

    Vanilla marks most beds Owned by an NPC or a faction, and the game's
    sleep check then refuses them. Under SkyMP there is nobody home to ask, so an Owned bed is
    just a bed nobody can rest in. Clear the owner when the bed comes into the
    world here (its 3D loads, or its cell finishes loading), and when somebody actually lies down tell the
    server /rest bed so the exhaustion meter recovers the way Blade's pitch
    asked.

    Not at the press (#4583). The press reaches this plugin a frame after
    Skyrim has handled it (the fork's activate sink runs it as an update
    task), so an owner cleared there was always cleared too late for that
    press, and the plugin used to press the bed a second time to make up for
    it. The owner is the plugin record's: nothing in the fork sets one.

    Claimed-property beds are left as a later gate if Patrick wants one: the
    done line for #839 is ordinary beds sleepable, not a new property lock.
  */
  const BED_KEYWORDS = [
    'FurnitureBedDouble', 'FurnitureBedSingle', 'FurnitureBedRoll',
    'isBedRoll', 'VendorItemBed'
  ];
  const BED_NAME = /\b(bed|cot|bunk|mattress|pallet|bedroll|sleeping\s*bag)\b/i;

  function isBedRef(ref) {
    if (!ref) { return false; }
    let base = null;
    try { base = ref.getBaseObject(); } catch (e) { return false; }
    if (!base) { return false; }
    try {
      if (base.getType() !== 40) { return false; }
    } catch (e) { return false; }
    for (let i = 0; i < BED_KEYWORDS.length; i++) {
      try {
        const kw = sp.Keyword.getKeyword(BED_KEYWORDS[i]);
        if (kw && base.hasKeyword(kw)) { return true; }
      } catch (e) { }
    }
    try {
      const n = base.getName() || '';
      if (BED_NAME.test(n)) { return true; }
    } catch (e) { }
    return false;
  }

  function clearBedOwnership(ref) {
    if (!isBedRef(ref)) { return false; }
    let cleared = false;
    if (ref.getActorOwner()) { ref.setActorOwner(null); cleared = true; }
    if (ref.getFactionOwner()) { ref.setFactionOwner(null); cleared = true; }
    return cleared;
  }

  // A throw here reaches guard, which says which handler it was.
  sp.on('objectLoaded', guard('bed owner', (e) => {
    if (!e || !e.isLoaded || !e.object) { return; }
    const ref = sp.ObjectReference.from(e.object);
    if (!ref) { return; }
    clearBedOwnership(ref);
  }));

  /*
    EVERY BED IN A CELL, not only the ones whose 3D this plugin watched load.
    A cell that comes in with a save or a login (somebody who logs in inside
    an inn) may hand its references their 3D without an objectLoaded for
    each, so the whole cell's furniture is walked once it has finished
    loading (cellFullyLoaded, the fork's TESCellFullyLoadedEvent sink), and
    the person's own cell is walked once when this plugin starts, for a cell
    that loaded before it did. 40 is kFurniture.
  */
  function clearBedsIn(cell) {
    if (!cell) { return 0; }
    const n = cell.getNumRefs(40);
    let cleared = 0;
    for (let i = 0; i < n; i++) {
      const ref = cell.getNthRef(i, 40);
      if (ref && clearBedOwnership(ref)) { cleared++; }
    }
    return cleared;
  }

  sp.on('cellFullyLoaded', guard('bed owners', (e) => {
    if (!e || !e.cell) { return; }
    clearBedsIn(e.cell);
  }));

  /*
    ON THE FIRST FRAME, NOT AS THE PLUGIN LOADS. Skyrim Platform answers a
    game call made while a plugin file is still being run with "can't be
    called in this context": game calls belong to the game's own thread,
    which runs the update handlers. So this walk used to throw on every PC
    at every start ("bed owners at start threw: Error:
    'ObjectReference.getParentCell' can't be called in this context", two
    PCs on 15 Nov 2026) and the beds already in the person's cell kept
    their owners. sp.once runs it once, on the first update.
  */
  sp.once('update', guard('bed owners at start', () => {
    const pc = sp.Game.getPlayer();
    if (!pc) { return; }
    const cleared = clearBedsIn(pc.getParentCell());
    if (cleared) { say('cleared the owner of ' + cleared + ' bed(s) already here'); }
  }));


  /*
    WHO IS FIGHTING YOU, AND WHERE IT CAME FROM (#7482). A tester on Main
    on 28 Nov 2026 met Falmer and other enemies near Helgen, and the server
    held none there: no Falmer stands in Tamriel in the NPC catalogue, kept
    or cut, and the server's own NPCs near that road were two bandits and a
    snow fox. So the enemy was made by something in the tester's game, and
    nothing said what. One line the first time each actor turns on this
    character: its ref, base, name, race, cell, worldspace and position,
    and the server's form for it when the server is the one drawing it.
    "made here" means no server form holds it, so the game or a mod made or
    kept it on this machine alone. Once per actor, so a long fight is one
    line and the log stays small enough to arrive whole.
  */
  const enemiesSeen = new Set();
  function serverFormOf(localId) {
    try {
      const view = sp.storage.view;
      const views = (view && typeof view === 'object' && typeof view.getFormViews === 'function')
        ? view.getFormViews() : null;
      if (!views) { return -1; }
      const n = views.getFormViewsArrayLength();
      for (let i = 0; i < n; i++) {
        const v = views.getNthFormView(i);
        if (v && v.getLocalRefrId() === localId) { return v.getRemoteRefrId(); }
      }
      return 0;
    } catch (e) {
      return -1;
    }
  }
  function formHex(form) {
    return form ? (form.getFormID() >>> 0).toString(16) : 'none';
  }
  sp.on('combatState', guard('enemy on you', (e) => {
    if (!e || !e.isCombat || !e.actor || !e.target) { return; }
    const pc = sp.Game.getPlayer();
    if (!pc || e.target.getFormID() !== pc.getFormID()) { return; }
    const ac = sp.Actor.from(e.actor);
    if (!ac) { return; }
    const id = ac.getFormID() >>> 0;
    if (enemiesSeen.has(id)) { return; }
    enemiesSeen.add(id);
    const base = ac.getBaseObject();
    const race = ac.getRace();
    const server = serverFormOf(id);
    log('enemy on you: ref ' + id.toString(16) +
        ' base ' + formHex(base) + ' "' + (base ? base.getName() : '') + '"' +
        ' race ' + formHex(race) + ' "' + (race ? race.getName() : '') + '"' +
        ' cell ' + formHex(ac.getParentCell()) + ' world ' + formHex(ac.getWorldSpace()) +
        ' at ' + Math.round(ac.getPositionX()) + ',' + Math.round(ac.getPositionY()) + ',' +
        Math.round(ac.getPositionZ()) + '; ' +
        (server > 0 ? 'server form ' + (server >>> 0).toString(16)
          : server === 0 ? 'made here, no server form holds it' : 'server forms not readable'));
  }));

  /*
    A BODY THAT DOES NOT FALL (#9534). On Main on 17 Dec 2026 a tester
    killed a Draugr Wight and a Restless Draugr in Bleak Falls Barrow, both
    run by the server, and neither fell over: each froze standing. The
    server had them dead (the Restless Draugr's respawn was set 1800 s after
    it died), and nothing in this game's logs said how its own copy died,
    so the cause cannot be told yet: a death the game started and never
    finished, or one it finished with the body held up.

    Two lines for each death near this character. When the game starts the
    death: the actor, its race, whether the server draws it, the killer,
    and what it was doing (sitting, sleeping, a kill move, flying, its
    package, the graph's own animation driven, stagger and attack flags),
    and how high its pelvis stands over its feet. Three seconds later:
    whether it is dead, whether the game finished the death, and how high
    the pelvis is now. A body that fell has its pelvis near the floor; one
    that froze keeps it where it stood. It only reads; every read is caught
    on its own, so one the game refuses shows as "?".
  */
  const deathsFinished = new Set();
  const DEATH_NEAR = 4096;
  function deathRead(fn) {
    try { return fn(); } catch (e) { return '?'; }
  }
  function deathYesNo(v) {
    return v === true ? 'yes' : v === false ? 'no' : String(v);
  }
  function deathPelvisHeight(ac) {
    const feet = deathRead(() => ac.getPositionZ());
    let node = deathRead(() => sp.NetImmerse.getNodeWorldPositionZ(ac, 'NPC Pelvis [Pelv]', false));
    if (typeof node !== 'number' || node === 0) {
      node = deathRead(() => sp.NetImmerse.getNodeWorldPositionZ(ac, 'NPC Root [Root]', false));
    }
    return (typeof node === 'number' && node !== 0 && typeof feet === 'number')
      ? String(Math.round(node - feet)) : 'none';
  }
  sp.on('deathEnd', guard('death finished', (e) => {
    const ac = e && e.actorDying ? sp.Actor.from(e.actorDying) : null;
    if (ac) { deathsFinished.add(ac.getFormID() >>> 0); }
  }));
  sp.on('deathStart', guard('death start', (e) => {
    const ac = e && e.actorDying ? sp.Actor.from(e.actorDying) : null;
    const pc = sp.Game.getPlayer();
    if (!ac || !pc || ac.getFormID() === pc.getFormID()) { return; }
    if (deathRead(() => ac.getDistance(pc)) > DEATH_NEAR) { return; }
    const id = ac.getFormID() >>> 0;
    deathsFinished.delete(id);
    const base = ac.getBaseObject();
    const race = ac.getRace();
    const server = serverFormOf(id);
    const killer = e.actorKiller ? (e.actorKiller.getFormID() >>> 0).toString(16) : 'none';
    const pkg = deathRead(() => ac.getCurrentPackage());
    const was = deathPelvisHeight(ac);
    log('death start: ref ' + id.toString(16) +
        ' base ' + formHex(base) + ' "' + (base ? base.getName() : '') + '"' +
        ' race ' + formHex(race) + ' "' + (race ? race.getName() : '') + '"' +
        '; ' + (server > 0 ? 'server form ' + (server >>> 0).toString(16)
          : server === 0 ? 'made here' : 'server forms not readable') +
        '; killer ' + killer +
        '; sit ' + deathRead(() => ac.getSitState()) +
        ' sleep ' + deathRead(() => ac.getSleepState()) +
        ' kill move ' + deathYesNo(deathRead(() => ac.isInKillMove())) +
        ' flying ' + deathRead(() => ac.getFlyingState()) +
        ' package ' + (pkg && pkg !== '?' ? formHex(pkg) : pkg === '?' ? '?' : 'none') +
        '; animation driven ' + deathYesNo(deathRead(() => ac.getAnimationVariableBool('bAnimationDriven'))) +
        ' staggering ' + deathYesNo(deathRead(() => ac.getAnimationVariableBool('IsStaggering'))) +
        ' attacking ' + deathYesNo(deathRead(() => ac.getAnimationVariableBool('IsAttacking'))) +
        '; pelvis ' + was + ' over its feet');
    sp.Utility.wait(3).then(guard('death after', () => {
      const later = sp.Actor.from(sp.Game.getFormEx(id));
      if (!later) {
        log('death after 3 s: ref ' + id.toString(16) + ' is gone from this game');
        return;
      }
      log('death after 3 s: ref ' + id.toString(16) +
          ' dead ' + deathYesNo(deathRead(() => later.isDead())) +
          ', the game finished the death ' + deathYesNo(deathsFinished.has(id)) +
          '; pelvis ' + deathPelvisHeight(later) + ' over its feet (was ' + was + ')');
    }));
  }));

  sp.on('activate', guard('activate', (e) => {
    // Declared here, once, for the whole handler. It used to be declared
    // further down, after the door block, and a const is not usable
    // before its line: every door press threw "Cannot access 'now'
    // before initialization" and the door rescue below never ran.
    const now = Date.now();

    /*
      SOMEBODY ELSE'S PRESS IS NOT OURS.

      Patrick, 21 September, from playing it: "Theres a weird thing when yoiu
      walk my quarries an npc will spawn and force you to start mining when one
      you didnt click on it and two you have no pickaxe and arent a miner".
      His clip shows him walking past the quarry with nothing under the
      crosshair while the server says "Only a miner can work a seam. Ask one."
      four times over, and "Only a farmer can bring a crop in" three times.

      This event fires for EVERY activation in the loaded area, by anybody. The
      comment on the log line below already said so: "every door an NPC opens
      and every crate anybody walks past". Whiterun's own miners and farmhands
      work their seams and their crops all day, and every one of those strikes
      arrived here.

      And then the ACTI branch at the bottom re-activated the thing AS THE
      PERSON: `e.target.activate(pc, false)`, with pc fetched from
      Game.getPlayer(). So an NPC swinging at a vein made us activate that vein
      on the person's behalf, which ran the vanilla mine script on them, which
      is the animation and the marker Patrick read as an NPC spawning and
      forcing him to mine. The same call is forwarded to the server, which is
      where the four refusals came from: the server was answering presses he
      never made.

      caster is the actionRef out of TESActivateEvent, set in EventHandler.cpp
      next to target. 0x14 is the person's own reference and is fixed for every
      Skyrim there has ever been. An activation with no actionRef at all
      (caster 0) is the game activating something while a cell loads, which is
      likewise not a press, so it is dropped with the rest.
    */
    let casterId = 0;
    try { casterId = e.caster ? e.caster.getFormID() : 0; } catch (err) { }
    if (casterId !== 0x14) { return; }

    let target = 0, base = 0, type = -1, blocked = 'unknown', name = '';
    try { target = e.target ? e.target.getFormID() : 0; } catch (err) { }
    try {
      const b = e.target ? e.target.getBaseObject() : null;
      if (b) { base = b.getFormID(); type = b.getType(); name = b.getName() || ''; }
    } catch (err) { }
    try { blocked = e.target.isActivationBlocked() ? 'yes' : 'no'; } catch (err) { }
    /*
      Not a line per press.

      This wrote a line, and appended it to a file, for every activation
      anywhere in the loaded area, which in a town is every door an NPC opens
      and every crate anybody walks past. The same target within two seconds
      is the same person pressing the same thing, and is the case this was
      written to watch, so it is still logged; the rest is not.
    */
    if (!lastLogged[target] || now - lastLogged[target] > 2000) {
      lastLogged[target] = now;
      say('activate: ' + (name || 'something') +
          ' target ' + target.toString(16) +
          ' base ' + base.toString(16) +
          ' type ' + type +
          ' blocked ' + blocked);
    }

    /*
      ONE PRESS, ANSWERED BY THE SERVER (#8189, #9022).

      Until 13 Dec 2026 the server loaded no game scripts, so an activator
      (a handle, a lever, a chain, a shrine) did nothing when pressed, and an
      ACTI here was pressed a second time with default processing off so its
      script ran on this machine alone; the server's answers were kept off a
      list it published (server-bases.json), and a door had a rescue that
      pressed it again after a second and a half. Every deploy now lays the
      game's scripts out for the server, which runs the thing's own script
      once, for everybody, on the person's own press. A second press here
      would run it a second time, so there is none.

      What is left is the torchbug gate: a torchbug is spawned on this
      machine alone and the server never hears of it, so its press is
      answered here.
    */
    if (type !== 24) { return; }
    const critters = globalThis.Thornswood && globalThis.Thornswood.localCritterGate;
    if (critters && critters.activate(e.target)) { return; }

    // Fishing supplies: the server casts the line, and the rod is stood where they are.
    const fishing = globalThis.Thornswood && globalThis.Thornswood.fishingRod;
    if (fishing) { fishing.pressed(target, base); }
  }));

  /*
    A BUILDING YOU HOLD IS YOURS TO USE (#6883).

    Main, 26 Nov: after claiming a Whiterun tavern its storage could not be
    used without the game's red Steal, even after signing out and back in,
    and a Riften building did the same. The claim is the server's register,
    and nothing told the game: what Skyrim calls theft is its own ownership,
    on the cell (the tavern belongs to its keeper) and on references in it
    (a chest, a plate, a sack), read in this game from the plugin records.
    So every container and loose thing in a claimed building still belonged
    to the people it had in vanilla.

    The server now puts the interior cells this character holds on the lock
    list (own), and the lock script hands the list here. A held building
    that is loaded is made the character's own, the way the game makes a
    bought house the player's: the cell's owner, and every container and
    item in it that had an owner of its own. What each had before is kept,
    and a building that is no longer held (a lapse, an eviction, a deed
    handed on, another character) is given back its owners, so somebody
    else's building and everything in it is still theirs. A thing whose cell
    is not loaded when it is given back is given back when that cell loads.
    Beds are left to the bed code above, which clears them for everybody.

    Only the holder: the bench reads "chests you own" the same way (#3159),
    and a key or a guest's night lets somebody in, not take what is there.
  */
  // CONT, ARMO, BOOK, INGR, LIGH, MISC, WEAP, AMMO, KEYM, ALCH, SLGM, SCRL.
  const OWN_REF_TYPES = [28, 26, 27, 30, 31, 32, 41, 42, 45, 46, 52, 23];
  let ownWanted = [];
  const ownKept = {};   // cell id -> { taken, cell: [actor, faction] | null, refs: { ref id: [actor, faction] } }

  function ownerIds(x) {
    const a = x.getActorOwner(), f = x.getFactionOwner();
    return [a ? a.getFormID() : 0, f ? f.getFormID() : 0];
  }
  function putOwner(x, was) {
    if (was[0]) { x.setActorOwner(sp.ActorBase.from(sp.Game.getFormEx(was[0]))); }
    else if (was[1]) { x.setFactionOwner(sp.Faction.from(sp.Game.getFormEx(was[1]))); }
    else { x.setActorOwner(null); }
  }

  function takeCell(id, me) {
    const cell = sp.Cell.from(sp.Game.getFormEx(id));
    if (!cell || !cell.isAttached()) { return 0; }
    const rec = ownKept[id] || (ownKept[id] = { taken: false, cell: null, refs: {} });
    if (!rec.cell) { rec.cell = ownerIds(cell); }
    cell.setActorOwner(me);
    const mine = me.getFormID();
    let n = 0;
    for (let t = 0; t < OWN_REF_TYPES.length; t++) {
      const count = cell.getNumRefs(OWN_REF_TYPES[t]);
      for (let i = 0; i < count; i++) {
        const ref = cell.getNthRef(i, OWN_REF_TYPES[t]);
        if (!ref) { continue; }
        const rid = ref.getFormID();
        if (Object.prototype.hasOwnProperty.call(rec.refs, rid)) { continue; }
        const was = ownerIds(ref);
        if ((!was[0] && !was[1]) || was[0] === mine) { continue; }
        rec.refs[rid] = was;
        ref.setActorOwner(me);
        n++;
      }
    }
    rec.taken = true;
    return n;
  }

  function giveCellBack(id) {
    const rec = ownKept[id];
    if (rec.taken) {
      const cell = sp.Cell.from(sp.Game.getFormEx(Number(id)));
      if (cell && rec.cell) { putOwner(cell, rec.cell); rec.cell = null; rec.taken = false; }
    }
    for (const rid in rec.refs) {
      if (!Object.prototype.hasOwnProperty.call(rec.refs, rid)) { continue; }
      const ref = sp.ObjectReference.from(sp.Game.getFormEx(Number(rid)));
      if (!ref) { continue; }   // not loaded: given back when its cell loads
      putOwner(ref, rec.refs[rid]);
      delete rec.refs[rid];
    }
    if (!rec.taken && !Object.keys(rec.refs).length) { delete ownKept[id]; }
  }

  // loaded: a cell that has just finished loading, whose things are all there
  // now, so a held one is gone through again for any that were not yet.
  function settleOwnCells(loaded) {
    // The character's own record, the one a bought house is set to. Skyrim
    // Platform has no getActorBase: Papyrus writes it as a script function
    // over GetBaseObject, and only natives reach plugins (#7089).
    const pc = sp.Game.getPlayer();
    const me = pc ? sp.ActorBase.from(pc.getBaseObject()) : null;
    if (!me) { return; }
    for (const key in ownKept) {
      if (Object.prototype.hasOwnProperty.call(ownKept, key) && ownWanted.indexOf(Number(key)) < 0) {
        giveCellBack(key);
      }
    }
    for (let i = 0; i < ownWanted.length; i++) {
      const rec = ownKept[ownWanted[i]];
      if (rec && rec.taken && ownWanted[i] !== loaded) { continue; }
      const first = !(rec && rec.taken);
      const n = takeCell(ownWanted[i], me);
      if (first && ownKept[ownWanted[i]] && ownKept[ownWanted[i]].taken) {
        say('a building this character holds is theirs to use: ' + ownWanted[i].toString(16) +
            ', ' + n + ' thing(s) in it that had an owner');
      }
    }
  }

  function wantOwnCells(ids) {
    ownWanted = (Array.isArray(ids) ? ids : []).map(Number).filter((x) => x > 0);
    settleOwnCells();
  }

  // The own-cells script calls this on every change (ownScript in property.ts).
  globalThis.__thornswoodOwnCells = guard('own cells', wantOwnCells);
  sp.on('cellFullyLoaded', guard('own cells loaded', (e) => {
    settleOwnCells(e && e.cell ? e.cell.getFormID() : 0);
  }));
  sp.once('update', guard('own cells at start', () => {
    let ids = [];
    try { ids = globalThis.__thornswoodPropertyOwn || []; } catch (e) { ids = []; }
    wantOwnCells(ids);
  }));

  /*
    A lock that has just been opened here.

    Handing the reference back to the server (its activation blocked again
    the moment the lock opens, so the press that finishes the mini game goes
    through the server and the chest's contents come from it) is the
    engine's own now: its ActivationService sets the block again for every
    lock change, and tells the server the lock opened (#9062), which tells
    the gamemode who opened it and how (a pick is word for a property's
    holder, #2680). What is left here is the line saying what the door was
    doing.

    Containers and doors only.
  */
  sp.on('lockChanged', guard('lockchanged', (e) => {
    const ref = e ? e.lockedObject : null;
    if (!ref) { return; }

    let locked = true;
    try { locked = ref.isLocked(); } catch (err) { return; }
    if (locked) { return; }

    let type = -1;
    try {
      const b = ref.getBaseObject();
      type = b ? b.getType() : -1;
    } catch (err) { }
    if (type !== 28 && type !== 29) { return; }

    let id = 0;
    try { id = ref.getFormID(); } catch (err) { }

    /*
      WHAT THE DOOR WAS DOING (#7029, #6475): its open state (1 open,
      2 opening, 3 closed, 4 closing) and its lock level. This line is what
      found the hand-back loop: twelve doors, all closed, reported twice a
      heartbeat because each game locked a building's way in and then
      unlocked its way out, which in the game is the same lock.
    */
    let doing = '';
    if (type === 29) {
      let openState, level;
      // A call that throws puts its error in the line in place of the value.
      try { openState = String(ref.getOpenState()); } catch (err) { openState = '? (' + err + ')'; }
      try { level = String(ref.getLockLevel()); } catch (err) { level = '? (' + err + ')'; }
      doing = ' (open state ' + openState + ', lock level ' + level + ')';
    }

    say('lock opened on ' + id.toString(16) + doing);
  }));

  const toServer = [];

  /*
    say marks every line as pressed rather than typed (#2251, #2732), and
    quiet asks the chat page to queue it without saying "Not connected yet"
    over it. Patrick, 24 September, over a tester in the creation hall who
    had typed nothing: "it says mulitple trimes he wasnt connected yet". The
    two are separate answers in thornswood-chat.js (TWO ANSWERS, over send).
  */
  function tellServer(line) {
    if (globalThis.__thornswoodObservationStage) { toServer.length=0; return; }
    if (line) { toServer.push(line); }
    if (toServer.length > 20) { toServer.splice(0, toServer.length - 20); }
    if (!T.ready) { return; }
    while (toServer.length) {
      const sent = T.js('try{window.thornswoodNet&&window.thornswoodNet.say(' +
                        JSON.stringify(toServer[0]) + ',{quiet:true});}catch(e){}');
      if (!sent) { return; }
      toServer.shift();
    }
  }

  /*
    ------------------------------------------------- lying down in a bed (#839)

    In a live world a bed press lies the character down like any furniture
    (#6712): the engine fork sends it down the game's own furniture branch
    instead of the Sleep/Wait picker, whose OK cannot skip hours here
    (engine/skymp, GameplayMenuPatches.h kBedWindow), and the client no
    longer turns waiting off, which made the game answer every bed with
    "You cannot sleep in this location". This half tells the exhaustion
    meter: furnitureEnter on a bed is /rest bed, on any other
    furniture /rest sit, and furnitureExit is /rest up. Nobody types them
    (#1603). The server answers by the furniture it saw pressed, so a chair
    is a seat, a chair by a fire is a campfire, and a forge or a chopping
    block is nothing and is answered with nothing (chopping has its own
    watcher below). This side only says which of the two it saw.
  */
  // The scripted real game run (thornswood-test.js) finds a bed to face with
  // the same rule as above, so a bed it tests is a bed this plugin clears.
  T.isBedRef = isBedRef;
  let restSent = false;
  /* #843: chairs/benches leave controls off with no menu. ownTheCharacter,
     holdSprintGate and holdNpcClear refuse to fight that state when
     notOurs() says so. getFurnitureReference alone can flicker null while
     still seated, so furnitureEnter/Exit keep a seated flag too. */
  let seatedInFurniture = false;

  try {
    sp.on('furnitureEnter', guard('bedenter', (e) => {
      let actorId = 0;
      try { actorId = e.actor ? e.actor.getFormID() : 0; } catch (err) { }
      if (actorId !== 0x14) { return; }
      const ref = e ? e.target : null;
      if (!ref) { return; }
      seatedInFurniture = true;
      let bed = false;
      try { bed = isBedRef(ref); } catch (err) { }
      restSent = true;
      tellServer(bed ? '/rest bed' : '/rest sit');
      say(bed ? 'resting in a bed' : 'sitting down');
    }));
    sp.on('furnitureExit', guard('bedexit', (e) => {
      let actorId = 0;
      try { actorId = e.actor ? e.actor.getFormID() : 0; } catch (err) { }
      if (actorId !== 0x14) { return; }
      seatedInFurniture = false;
      if (!restSent) { return; }
      restSent = false;
      tellServer('/rest up');
      say('got up');
    }));
    say('watching for beds');
  } catch (e) {
    say('could not watch for beds: ' + e);
  }

  /*
    WHAT A BED SENDS, MEASURED (#9525, #9514). Others still see somebody
    lying down after they got up, until a door, and eyes stay shut after a
    bedroll. Which animation events this character's graph is sent on
    getting in and out of a bed, and which of them it took, is not in any
    log, and neither is what another person's actor here is sent when they
    get up. So: for four seconds after this character gets in or out of
    furniture, every event its graph is sent is a line, with whether the
    graph took it; the sit and sleep state is read on getting out and again
    two seconds later; and an event about furniture sent to another person's
    actor here is a line, once per name per person in ten seconds.
  */
  const FURNITURE_EVENT = /bed|chair|stool|bench|furniture|exit|getup|sleep|wake/i;
  let furnitureLinesUntil = 0;
  const remoteFurnitureSaid = {};
  let furnitureHookFailed = false;
  function readState(fn) {
    try { return String(fn()); } catch (err) { return 'threw (' + err + ')'; }
  }
  function sitSleep(why) {
    const pc = sp.Game.getPlayer();
    say('furniture lines, ' + why + ': sit state ' + readState(() => pc.getSitState()) +
        ', sleep state ' + readState(() => pc.getSleepState()));
  }
  try {
    sp.on('furnitureEnter', guard('furniturelinesin', (e) => {
      const actorId = e.actor ? e.actor.getFormID() : 0;
      if (actorId === 0x14) { furnitureLinesUntil = Date.now() + 4000; }
    }));
    sp.on('furnitureExit', guard('furniturelinesout', (e) => {
      const actorId = e.actor ? e.actor.getFormID() : 0;
      if (actorId !== 0x14) { return; }
      furnitureLinesUntil = Date.now() + 4000;
      sitSleep('on getting out');
      sp.Utility.wait(2).then(guard('furniturelineslater', () => sitSleep('two seconds after getting out')));
    }));
    sp.hooks.sendAnimationEvent.add({
      enter: () => { },
      leave: (ctx) => {
        try {
          const name = String(ctx.animEventName || '');
          if (!name) { return; }
          const id = ctx.selfId >>> 0;
          if (id === 0x14) {
            if (Date.now() <= furnitureLinesUntil) {
              say('furniture lines, this character: ' + name + (ctx.animationSucceeded ? ' played' : ' refused'));
            }
            return;
          }
          if (id < 0xff000000 || !FURNITURE_EVENT.test(name)) { return; }
          const k = id.toString(16) + ':' + name;
          const now = Date.now();
          if (remoteFurnitureSaid[k] && now - remoteFurnitureSaid[k] < 10000) { return; }
          for (const old in remoteFurnitureSaid) {
            if (now - remoteFurnitureSaid[old] >= 10000) { delete remoteFurnitureSaid[old]; }
          }
          remoteFurnitureSaid[k] = now;
          say('furniture lines, person ' + id.toString(16) + ': ' + name + (ctx.animationSucceeded ? ' played' : ' refused'));
        } catch (err) {
          if (!furnitureHookFailed) { furnitureHookFailed = true; say('furniture lines stopped reading an event: ' + err); }
        }
      }
    });
  } catch (e) {
    say('could not take furniture lines: ' + e);
  }

  /*
    ------------------------------------------------- every fall of the axe

    Patrick, 21 September: "the chopping block is still not always doing the
    animation and not always giving the wood apon hit still".

    THE SERVER SEES A PRESS AND SKYRIM DOES THE SWINGING. A chopping block is a
    FURN record, so pressing it puts the person into Skyrim's own chopping
    furniture and the axe falls over and over with the server hearing nothing.
    Vanilla's own block script would have handed wood over per swing and it
    does not run here, for the same reason MineOreScript does not and the
    Whiterun gate stays locked. So one press was one handover and every swing
    after it was free exercise.

    Skyrim's animation graph emits the actor clip's axe impact internally.
    The native woodChopImpact event carries that annotation to JS. The
    server still checks the player's active chopping block, tool and cadence.
  */
  let hasWoodChopImpact = false;
  function reportWoodChopImpact() { tellServer('/chopped'); }
  try {
    sp.on('woodChopImpact', reportWoodChopImpact);
    hasWoodChopImpact = true;
  } catch (err) {
    say('chopping: this client does not expose axe impacts');
  }

  /*
    ---------------------------------------------- and every fall of the pick

    THIS WATCHES AND REPORTS NOTHING, ON PURPOSE.

    Patrick, 22 September: "you dont get the ore as it hits the vein". The ore
    used to arrive on the press; the server now holds it back until the pick
    lands, and "when the pick lands" is a constant in the gamemode,
    SWING_LAND_MS, because nothing on the server can see inside an animation.
    The strike is an annotation in IdlePickaxeEnter and this hook is the only
    place on either machine that annotation passes through.

    So this writes down, once each, every event a mining swing emits, exactly
    the way the chopping watcher above it did before the axe was understood.
    After one session at a seam the log names the real strike event, and
    SWING_LAND_MS can be replaced by it instead of guessed at twice.

    It never returns and never counts: IdleChairExitStart ends a mining swing
    AND a chopping session, so a branch here that swallowed events would take
    them off the axe. Everything below still sees every event it did.
  */
  const MINE_START = /pickaxe.*(enter|start)/i;
  const MINE_END = /pickaxe.*(exit|stop)|idlechairexitstart|idleforcedefaultstate/i;
  const MINE_IDLE_MS = 15000;
  let mining = 0;
  let mineSeen = 0;
  const mineEvents = {};

  function watchTheSwing(name, now) {
    if (MINE_START.test(name)) {
      mining = now; mineSeen = now;
      say('mining: swing started on ' + name);
      return;
    }
    if (!mining) { return; }
    if (now - mineSeen > MINE_IDLE_MS) { mining = 0; return; }
    mineSeen = now;
    if (MINE_END.test(name)) {
      // Read before mining is zeroed, or every swing is reported as 0ms long.
      say('mining: swing ended on ' + name + ', ' + (now - mining) + 'ms in');
      mining = 0;
      return;
    }
    if (!mineEvents[name]) {
      mineEvents[name] = true;
      say('mining: ' + name + ' arrived ' + (now - mining) + 'ms into the swing');
    }
  }

  // A handler, told on the next frame (#9057): ctx.time is when the game
  // sent the event, so the swing's timings are the game's, not this frame's.
  try {
    sp.hooks.sendAnimationEvent.add({
      enter: (ctx) => {
        try {
          const name = String(ctx.animEventName || '');
          if (!name) { return; }
          const now = ctx.time;

          watchTheSwing(name, now);
          if (!hasWoodChopImpact && (name === 'SoundPlay.NPCHumanWoodChop' ||
              name === 'SoundPlay . NPCHumanWoodChop')) {
            reportWoodChopImpact();
          }
        } catch (err) { }
      },
      leave() { }
    }, 0x14, 0x14);
  } catch (e) {
    say('could not watch for mining animation events: ' + e);
  }

  /*
    WHAT THE GAME SAYS IS IN EACH HAND WHEN A WEAPON IS DRAWN (#2039).

    A measurement, not a fix. With nothing equipped, M1 sometimes draws with
    the one-handed weapon ready pose and swing instead of raising the fists,
    and only in some sessions: a later login on the same character raises the
    fists. The server's saved record is the same either way (both hands empty,
    every spell slot 0; read on dev on 8 Oct for ff000033 and ff000036), so
    the difference is in the game's own state, and nothing logged it.

    So this writes one line when the character's draw or attack starts: the
    animation event, what is equipped in each hand, the item type the game
    reports for each hand, and the hand types the behaviour graph is using
    (iLeftHandType, iRightHandType), which is what picks the pose. At most one
    line every two seconds. It changes nothing in play.

    The hook only notes the event; the reads happen on the next frame, outside
    the hook, and the frame handler returns at once while nothing is noted.
  */
  const HANDS_EVENT = /^(WeaponDraw|weaponDraw|AttackStart|attackStart|BowDraw|bowDraw)/;
  const HANDS_EVERY_MS = 2000;
  let handsAsked = '';
  let handsSaidAt = 0;

  function handsLine(eventName) {
    const pc = sp.Game.getPlayer();
    if (!pc) { return; }
    const part = (label, read) => {
      let v;
      try { v = read(); } catch (e) { v = 'threw'; }
      return label + ' ' + v;
    };
    const formOf = (f) => {
      if (!f) { return 'none'; }
      let id = 0, name = '';
      try { id = f.getFormID() >>> 0; } catch (e) { id = 0; }
      try { name = f.getName() || ''; } catch (e) { name = ''; }
      return id.toString(16) + (name ? ' (' + name + ')' : '');
    };
    say('hands at ' + eventName + ': ' + [
      part('right weapon', () => formOf(pc.getEquippedWeapon(false))),
      part('left weapon', () => formOf(pc.getEquippedWeapon(true))),
      part('right object', () => formOf(pc.getEquippedObject(1))),
      part('left object', () => formOf(pc.getEquippedObject(0))),
      part('right type', () => pc.getEquippedItemType(1)),
      part('left type', () => pc.getEquippedItemType(0)),
      part('iRightHandType', () => pc.getAnimationVariableInt('iRightHandType')),
      part('iLeftHandType', () => pc.getAnimationVariableInt('iLeftHandType')),
      part('weapon out', () => (pc.isWeaponDrawn() ? 'yes' : 'no'))
    ].join(', '));
  }

  try {
    sp.hooks.sendAnimationEvent.add({
      enter: (ctx) => {
        try {
          const name = String(ctx.animEventName || '');
          if (!handsAsked && HANDS_EVENT.test(name)) { handsAsked = name; }
        } catch (err) { /* a hook must not throw into the game; this only notes a name */ }
      },
      leave() { }
    }, 0x14, 0x14);
  } catch (e) {
    say('could not watch the hands at a draw: ' + e);
  }

  sp.on('update', guard('hands', () => {
    if (!handsAsked) { return; }
    const name = handsAsked;
    handsAsked = '';
    const now = Date.now();
    if (now - handsSaidAt < HANDS_EVERY_MS) { return; }
    handsSaidAt = now;
    handsLine(name);
  }));

  // Lockpicking combat guard (#8548).
  // The lockpicking screen can keep the world running. Guard only the local
  // actor's combat animations, leaving the lockpick controls and world live.
  const LOCKPICK_MENU = 'Lockpicking Menu';
  const LOCKPICK_COMBAT = /^(?:weaponDraw|attack(?:Power)?Start|attackRelease|bow(?:Draw|AttackStart)|crossbowAttackStart|bashStart|blockStart|castStart|shoutStart)/i;
  let lockpicking = false;

  sp.on('menuOpen', guard('lockpicking opens', (e) => {
    if (!e || e.name !== LOCKPICK_MENU) { return; }
    lockpicking = true;
    sp.hooksStorage.set('tw.lockpicking', true);
    sp.hooksStorage.set('tw.lockCombatUnreported', true);
  }));
  sp.on('menuClose', guard('lockpicking closes', (e) => {
    if (!e || e.name !== LOCKPICK_MENU) { return; }
    lockpicking = false;
    sp.hooksStorage.erase('tw.lockpicking');
  }));
  sp.on('loadGame', guard('lockpicking resets', () => {
    lockpicking = false;
    sp.hooksStorage.erase('tw.lockpicking');
    sp.hooksStorage.erase('tw.lockCombatEvent');
  }));
  sp.on('update', guard('lockpicking combat receipt', () => {
    const blocked = sp.hooksStorage.pop('tw.lockCombatEvent');
    if (typeof blocked !== 'string') { return; }
    say('lockpicking: blocked local combat animation ' + blocked);
  }));

  // A hook script (#9057): it runs on the game's thread and reads the
  // lockpicking flag from hooksStorage. The first name it blanks in a
  // lockpicking is handed back for the log line above.
  try {
    sp.hooks.sendAnimationEvent.add([
      'var COMBAT = ' + LOCKPICK_COMBAT.toString() + ';',
      'function enter(ctx) {',
      '  if (hooksStorage.get("tw.lockpicking") !== true) { return; }',
      '  var name = String(ctx.animEventName || "");',
      '  if (!COMBAT.test(name)) { return; }',
      '  ctx.animEventName = "";',
      '  if (hooksStorage.take("tw.lockCombatUnreported")) { hooksStorage.set("tw.lockCombatEvent", name); }',
      '}'
    ].join('\n'), 0x14, 0x14);
  } catch (e) {
    say('could not hold combat during lockpicking: ' + e);
  }
  // End lockpicking combat guard.

  /*
    WHAT THE CHARACTER IS LEFT IN AFTER A MINING SPELL (#2244).

    A measurement, not a fix. After a spell with the pickaxe only in the pack,
    the character cannot jump, sprint or use a forge until a pickaxe is
    equipped and taken off again. The spell ends with IdleChairExitStart and
    IdleForceDefaultState (swingScript in the gamemode), and those do not
    clear whatever holds them; the equip does. #2289 cycled the pick to clear
    it, which is a band-aid and was reverted (#2306). Nothing has said what
    the state is.

    So this writes the character's state as lines in this log: when a mining
    spell ends, again half a second and three seconds later, and again after
    the next equip or unequip, which is what frees them. Each line has the sit
    state, whether a weapon is out, the hand types, and the behaviour graph
    variables that gate jumping, sprinting and furniture. Every animation
    event in the five seconds after the end is written down too, once each.
    Comparing the stuck lines with the line after the equip names the
    variable that changed, and the event that clears it can then be sent
    instead. It changes nothing in play.
  */
  const AFTER_BOOLS = ['bAnimationDriven', 'bMotionDriven', 'bIsSynced', 'bAllowRotation',
    'bInJumpState', 'IsEquipping', 'IsUnequipping', 'IsAttacking', 'IsSprinting', 'bSprintOK',
    'bEquipOk', 'bAnimObjectLoaded', 'bHeadTrackSpine', 'bInFurnitureState', 'IsInFurniture',
    'bWantCastLeft', 'bWantCastRight', 'Is1HM', 'IsShouting', 'IsStaggering', 'IsBlocking'];
  const AFTER_INTS = ['iState', 'iFurnitureState', 'iSyncIdleLocomotion', 'iRightHandType',
    'iLeftHandType', 'iWantBlock', 'iGetUpType'];
  const AFTER_EVENTS_MS = 5000;
  let afterPick = false;         // a pickaxe idle started and has not ended
  let afterAsked = [];           // [label, when] to read on a later frame
  let afterEnded = 0;            // when the last mining spell ended, 0 for none
  let afterWaitEquip = false;    // a line is still owed for the next equip
  let afterEvents = {};          // event names written since the last end, once each
  /*
    THE START OF A SPELL TOO (#4549). The session logs of 23 Nov 2026 have
    a spell that ended with the character sitting nowhere (sit 0) and the
    weapon out, where every other spell ended in the mining state (sit 3):
    IdlePickaxeEnter was asked for and not taken, and that spell is the one
    a Main tester reported, with the pickaxe drawn, the pickaxe gone, the ore
    with no swing, and no normal movement until the pickaxe came off. So the
    same line is written as the idle is asked for and half a second into it,
    which says whether it was taken and what the character was in when it
    was asked for, and the events of the three seconds before it are written
    in one line, which shows the sheathe the gamemode asks for first.
  */
  const AFTER_BEFORE_MS = 3000;
  let afterRecent = [];          // [name, when] of the last events, newest last

  /*
    ONLY THE CHARACTER'S OWN EQUIP COUNTS. The game sends equip and unequip
    for every actor near the camera, so an NPC drawing a sword after the spell
    used to take the one "after the next equip" line before the person had
    touched their pickaxe, and the line that should show what the equip
    changed showed the state they were still stuck in.
  */
  function afterMine(e) {
    try {
      const pc = sp.Game.getPlayer();
      return !!(e && e.actor && pc && e.actor.getFormID() === pc.getFormID());
    } catch (err) { return false; }
  }

  function afterLine(label) {
    const pc = sp.Game.getPlayer();
    if (!pc) { return; }
    const part = (name, read) => {
      let v;
      try { v = read(); } catch (e) { v = 'threw'; }
      return name + ' ' + v;
    };
    const parts = [
      part('sit', () => pc.getSitState()),
      part('sleep', () => pc.getSleepState()),
      part('weapon out', () => (pc.isWeaponDrawn() ? 'yes' : 'no')),
      part('right type', () => pc.getEquippedItemType(1)),
      part('left type', () => pc.getEquippedItemType(0))
    ];
    AFTER_BOOLS.forEach((n) => parts.push(part(n, () => (pc.getAnimationVariableBool(n) ? 1 : 0))));
    AFTER_INTS.forEach((n) => parts.push(part(n, () => pc.getAnimationVariableInt(n))));
    parts.push(part('Speed', () => Math.round(pc.getAnimationVariableFloat('Speed'))));
    say('after mining, ' + label + ': ' + parts.join(', '));
  }

  try {
    sp.hooks.sendAnimationEvent.add({
      enter: (ctx) => {
        try {
          const name = String(ctx.animEventName || '');
          if (!name) { return; }
          const now = ctx.time;   // a handler, told a frame later (#9057)
          if (MINE_START.test(name)) {
            afterPick = true;
            const before = afterRecent.filter((r) => now - r[1] <= AFTER_BEFORE_MS)
              .map((r) => r[0] + ' ' + (r[1] - now) + 'ms').join(', ');
            say('after mining: before ' + name + ': ' + (before || 'no events in the last ' + AFTER_BEFORE_MS + 'ms'));
            afterRecent = [];
            afterAsked.push(['as ' + name + ' was asked for', now], ['0.5 s into ' + name, now + 500]);
            return;
          }
          afterRecent.push([name, now]);
          if (afterRecent.length > 12) { afterRecent.shift(); }
          if (/^idlechairexitstart$/i.test(name) && afterPick) {
            afterPick = false;
            afterEnded = now;
            afterWaitEquip = true;
            afterEvents = {};
            afterAsked.push(['at the end (' + name + ')', now], ['0.5 s later', now + 500], ['3 s later', now + 3000]);
            return;
          }
          if (afterEnded && now - afterEnded < AFTER_EVENTS_MS && !afterEvents[name]) {
            afterEvents[name] = true;
            say('after mining: ' + name + ' sent ' + (now - afterEnded) + 'ms after the end');
          }
        } catch (err) { /* a hook must not throw into the game; this only notes a name */ }
      },
      leave() { }
    }, 0x14, 0x14);
  } catch (e) {
    say('could not watch the state after mining: ' + e);
  }

  sp.on('equip', guard('after mining equip', (e) => {
    if (!afterWaitEquip || !afterMine(e)) { return; }
    afterWaitEquip = false;
    afterAsked.push(['after the next equip', Date.now() + 200]);
  }));
  sp.on('unequip', guard('after mining unequip', (e) => {
    if (!afterEnded || afterWaitEquip || !afterMine(e)) { return; }
    afterAsked.push(['after the next unequip', Date.now() + 200]);
    afterEnded = 0;
  }));

  sp.on('update', guard('after mining', () => {
    if (!afterAsked.length) { return; }
    const now = Date.now();
    const due = afterAsked.filter((a) => a[1] <= now);
    if (!due.length) { return; }
    afterAsked = afterAsked.filter((a) => a[1] > now);
    due.forEach((a) => afterLine(a[0]));
  }));

  const CONSOLE_MENUS = ['Console Native UI Menu', 'Console'];
  const consoleBlockedNatively = typeof sp.blockConsoleMenus === 'function' &&
    sp.blockConsoleMenus();
  let consoleSince = 0;
  /*
    SAY IT ON THE SCREEN, NOT ONLY IN A LOG ON THE VPS.

    From the To Do List: "Pressing tilde makes the console flash and vanish,
    silently, forever, and nothing says why... Anti-cheat behaviour is
    disclosed. Say it on the rules page and put a line on screen when it
    triggers: the console is disabled on Thornswood. The explanation is
    already written, it just goes to a file on the VPS."

    Every message this block produced went through say(), which writes to
    thornswood-front.log and nowhere else. From the chair it is a console that
    opens for a fifth of a second and shuts, every time, with no explanation
    anywhere, which reads as a broken game rather than as a rule.

    Debug.notification is Skyrim's own corner message and needs no browser, so
    it lands whether or not the overlay ever mounted.

    ONCE, THEN EVERY FIVE MINUTES. Somebody who presses tilde out of habit
    four times in a row does not need telling four times, and somebody who
    comes back an hour later has forgotten.
  */
  const CONSOLE_SAY_EVERY = 300000;
  let consoleToldAt = 0;

  function shutConsole(which) {
    // Printed before the close, so it is in the log even if closing throws.
    say('the ' + which + ' is open. Keys just before it, newest last: ' +
        recentKeysText());
    const now = Date.now();
    if (now - consoleToldAt > CONSOLE_SAY_EVERY) {
      consoleToldAt = now;
      try {
        note('the console is switched off here');
      } catch (e) { }
      /*
        And in the chat, where it stays on screen long enough to read and can
        be scrolled back to. thornswoodChat.add is the widget's own way in,
        the same one thornswood-chat.js note() uses; there is no note on the
        object itself. Guarded, because the overlay may never have mounted and
        the corner message above has to be enough on its own.
      */
      T.js('try{window.thornswoodChat&&window.thornswoodChat.add&&' +
           'window.thornswoodChat.add([{text:"The console is switched off on ' +
           'Thornswood. It is the same rule for everybody.",color:"#d9ab52"}],' +
           '"plain");}catch(e){}');
    }
    try {
      sp.TESModPlatform.closeMenu(which);
      say('the ' + which + ' opened on its own and has been shut');
      return true;
    } catch (e) {
      say('the ' + which + ' opened on its own and closeMenu threw: ' + e);
      return false;
    }
  }

  // RaceMenu sends these through SKSE, while the multiplayer client blocks
  // their stock Papyrus receivers. Write the same native appearance fields
  // that SkyMP reads when the player accepts the menu.
  sp.on('modEvent', guard('RaceMenu colors', (event) => {
    const hair = event.eventName === 'RSM_HairColorChange';
    if (!hair && event.eventName !== 'RSM_TintColorChange') { return; }
    if (event.sender || !raceMenuOpen() || !/^-?\d{1,10}$/.test(event.strArg)) { return; }
    const argb = Number(event.strArg);
    if (argb < -0x80000000 || argb > 0xffffffff) { return; }

    if (hair) {
      const player = sp.Actor.from(sp.Game.getPlayer());
      const base = player && sp.ActorBase.from(player.getBaseObject());
      // Use RaceMenu's own reusable ColorForm. Creating a new form for
      // every color-picker preview would accumulate forms.
      const color = sp.ColorForm.from(sp.Game.getFormFromFile(0x801, 'RaceMenu.esp'));
      if (base && color) {
        color.setColor(argb & 0xffffff);
        base.setHairColor(color);
        sp.Game.updateHairColor();
      }
      return;
    }

    const argument = event.numArg;
    // RaceMenu encodes type * 1000 + index. Only native tint types are
    // captured by SkyMP, and the index must name that type's actual mask.
    if (!Number.isInteger(argument) || argument < 0 || argument >= 15000) { return; }
    const type = Math.floor(argument / 1000);
    const index = argument % 1000;
    const available = sp.Game.getNumTintsByType(type);
    if (index >= available) { return; }
    // RaceMenu selects one native warpaint at a time. Clear the alpha of
    // the previously selected mask so observers never receive two.
    if (type === 7 && (argb >>> 24)) {
      for (let i = 0; i < available; i++) {
        if (i === index) { continue; }
        const previous = sp.Game.getTintMaskColor(type, i) | 0;
        if (previous >>> 24) { sp.Game.setTintMaskColor(previous & 0xffffff, type, i); }
      }
    }
    sp.Game.setTintMaskColor(argb | 0, type, index);
    sp.Game.updateTintMaskColors();
  }));

  /*
    The race menu closing, told to the server as a line. The server waits
    for the face to arrive on the change form and reads it as new when its
    mark changed; a face confirmed as it was, or a name kept, changes no
    mark, and until 20 September that left people standing until they
    walked. The menu closing is the fact itself, and this is the one place
    that can see it.
  */
  /*
    AND THE RACE MENU BEING UP, told as /racemenu when it opens and once a
    minute while it stays.

    Djinn, 22 September: "Sitting in the selector window, it automatically
    timed me out to name choice without any input commands". The server's five
    minute give up could not tell somebody making a face from a race menu that
    never opened, fired on him at 300 seconds exactly, and pushed the K panel
    over a race menu the client cannot close. This is the one place that can
    see the menu, so it says so, and the server holds the give up while the
    reports keep coming (FACE_SEEN_MS in the gamemode). Only once the overlays
    are in: a line queued before then would arrive late and say something
    that is no longer true.
  */
  let raceWasOpen = false;
  let raceAskedAt = 0;
  const RACE_ASK_MS = 250;
  let raceToldAt = 0;
  const RACE_BEAT_MS = 60000;
  sp.on('update', guard('race', () => {
    if (sp.storage?.thornswoodRaceHeightReset === true) {
      sp.storage.thornswoodRaceHeightReset = false;
      // Change character can reuse the same Skyrim player reference without a
      // save load. Clear its old RaceMenu key before the new actor uses it.
      try {
        const pc = sp.Game.getPlayer();
        if (pc) {
          for (const female of [false, true]) {
            for (const firstPerson of [false, true]) {
              const removed = sp.callNative('NiOverride', 'RemoveNodeTransformScale', undefined, pc, firstPerson, female, 'NPC', 'RSMPlugin');
              if (removed) { sp.callNative('NiOverride', 'UpdateNodeTransform', undefined, pc, firstPerson, female, 'NPC'); }
            }
          }
        }
      } catch (e) { log('could not clear the previous RaceMenu height:', e); }
    }
    // The one place an update handler asks about the race menu, four times a
    // second like the controls tick (#4478). It used to ask every frame, and
    // the idle check and the close key line asked again; they read
    // raceWasOpen now. A menu that opened or closed a quarter second ago
    // changes nothing anybody can see, and the beat below is once a minute.
    const askedAt = Date.now();
    if (askedAt - raceAskedAt < RACE_ASK_MS) { return; }
    raceAskedAt = askedAt;
    menuAsks++;
    const open = raceMenuOpen();
    if (open && T.ready && Date.now() - raceToldAt >= RACE_BEAT_MS) {
      if (!raceToldAt) { log('the race menu is up, telling the server once a minute while it is'); }
      raceToldAt = Date.now();
      tellServer('/racemenu');
    }
    if (open === raceWasOpen) { return; }
    raceWasOpen = open;
    if (!open) {
      raceToldAt = 0;
      // closingGame is F10 twice or the quit paths. A face left half made
      // is not /face done, so that word is not sent. The server still has
      // to learn the menu is down: if faceOpenAt stays set, a player who
      // is still connected is never asked again. /racedown is that fact.
      if (closingGame) {
        log('the race menu closed with the game closing, telling the server it is down');
        tellServer('/racedown');
        return;
      }
      log('the race menu closed, telling the server');
      let height = '';
      try {
        const pc = sp.Game.getPlayer();
        const base = pc && sp.ActorBase.from(pc.getBaseObject());
        if (base) {
          // RaceMenu uses the NPC node override, separate from actor scale.
          const scale = sp.callNative('NiOverride', 'GetNodeTransformScale', undefined, pc, false, base.getSex() === 1, 'NPC', 'RSMPlugin');
          if (scale === 0) { height = ' 1.00'; } // NiOverride has no custom height.
          else if (typeof scale === 'number' && scale >= 0.25 && scale <= 2) { height = ' ' + scale.toFixed(2); }
        }
      } catch (e) { log('could not read the RaceMenu height:', e); }
      tellServer('/face done' + height);
    }
  }));

  // RaceMenu preview light. Its SWF sends these SKSE events even when the
  // stock Papyrus menu-open handler did not run. Use its own light and move
  // it to the same spot, with no change to the general Papyrus event block.
  let previewLight = null;
  let previewLightWanted = true;

  function previewLightRef(light) {
    return sp.ObjectReference.from(sp.Game.getFormEx(light.id));
  }
  function previewLightBase() { return sp.Game.getFormFromFile(0x803, 'RaceMenu.esp'); }
  /*
    Puts light, made switched off, at the height of the person's head and that
    far ahead of them (behind them below 0), on this machine alone. light.id is
    its reference: SkyrimPlatform's Papyrus wrappers belong to the current
    update, so placed and failed are called in one of their own and look it up
    again. The You page's picture stands in two of these (portraitLights).
  */
  function placePreviewLight(light, player, base, ahead, placed, failed) {
    const ref = player.placeAtMe(base, 1, false, true);
    if (!ref) { return false; }
    light.id = ref.getFormID();
    const heading = player.getAngleZ() * Math.PI / 180;
    try {
      void ref.moveTo(player, ahead * Math.sin(heading), ahead * Math.cos(heading), player.getHeight(), false).then(
        () => sp.once('update', guard('preview light placed', placed)),
        e => sp.once('update', guard('preview light placement failed', () => failed(e))),
      );
    } catch (e) { failed(e); }
    return true;
  }
  function deletePreviewLight(light) {
    const ref = previewLightRef(light);
    if (!ref) { return; }
    ref.disableNoWait(false);
    void ref.delete().catch(e => log('could not delete a preview light:', e));
  }
  function clearPreviewLight() {
    const light = previewLight;
    previewLight = null;
    previewLightWanted = true;
    if (light && light.owned) { deletePreviewLight(light); }
  }

  function startPreviewLight() {
    const player = sp.Game.getPlayer();
    const base = previewLightBase();
    if (!player || !base) { return; }
    // The initialized event comes after the menu opens. Reuse the stock
    // light if RaceMenu already made one, and leave ownership with its script.
    const cell = player.getParentCell();
    if (!cell) { return; }
    const formId = base.getFormID(), formType = base.getType();
    const count = cell.getNumRefs(formType);
    let existing = null, nearest = 256 * 256;
    for (let i = 0; i < count; i++) {
      const candidate = cell.getNthRef(i, formType);
      const candidateBase = candidate && candidate.getBaseObject();
      if (!candidateBase || candidateBase.getFormID() !== formId) { continue; }
      const dx = candidate.getPositionX() - player.getPositionX();
      const dy = candidate.getPositionY() - player.getPositionY();
      const dz = candidate.getPositionZ() - player.getPositionZ();
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < nearest) { existing = candidate; nearest = distance; }
    }
    if (existing) {
      previewLight = { id: existing.getFormID(), owned: false, ready: true };
      if (!previewLightWanted) { existing.disableNoWait(false); }
      return;
    }
    const light = { id: 0, owned: true, ready: false };
    previewLight = light;
    if (!placePreviewLight(light, player, base, 60, () => {
      if (previewLight !== light || !raceMenuOpen()) { return; }
      const placed = previewLightRef(light);
      if (!placed) { previewLight = null; return; }
      light.ready = true;
      if (previewLightWanted) { placed.enableNoWait(false); }
    }, e => {
      if (previewLight === light) { clearPreviewLight(); }
      log('could not position the RaceMenu preview light:', e);
    })) { previewLight = null; }
  }

  sp.on('modEvent', guard('race menu preview light', e => {
    if (!e || e.sender || !raceMenuOpen()) { return; }
    if (e.eventName === 'RSM_Initialized' || e.eventName === 'RSM_Reinitialized') {
      if (!previewLight) { startPreviewLight(); }
      return;
    }
    if (e.eventName !== 'RSM_ToggleLight' || e.strArg !== '' || (e.numArg !== 0 && e.numArg !== 1)) { return; }
    previewLightWanted = e.numArg === 1;
    if (!previewLight) {
      if (previewLightWanted) { startPreviewLight(); }
      return;
    }
    if (!previewLight.ready) { return; }
    const active = previewLightRef(previewLight);
    if (!active) { previewLight = null; return; }
    if (previewLightWanted) { active.enableNoWait(false); }
    else { active.disableNoWait(false); }
  }));
  sp.on('menuClose', guard('race menu preview light close', e => {
    if (e && e.name === 'RaceSex Menu') { clearPreviewLight(); }
  }));
  sp.on('preLoadGame', guard('race menu preview light before load', () => {
    // The old world owns the temporary reference. This event has no VM,
    // so invalidate it without touching it once a save transition begins.
    previewLight = null;
    previewLightWanted = true;
  }));
  // End RaceMenu preview light.

  /*
    ------------------------------------------ closing Skyrim while making a face

    Patrick, 24 September: "there is no button to close skyrim still while
    doing the actiual chacrther making and desing stuff before naming
    yourself". The face and body are made in Skyrim's own RaceSex Menu,
    which owns the mouse, and skymp5-client hides the browser for the whole
    of it (badMenus in browserService.ts), so nothing on our page can be
    shown there, let alone clicked. A key is the only way in.

    F10 PRESSED TWICE within five seconds, and only while the RaceSex Menu
    is open. The first press arms it and the line on screen says to press it
    again; five seconds without a second press disarms it. With the menu
    shut the key does nothing at all, so it can never end a session in the
    world. The quit is closeGame, the same one the character page's Close
    the game uses.

    WHY F10, checked on 24 September against what is really bound rather
    than remembered, and held there by tools\test-creation-close.js:
      RaceMenu, which draws this menu here, reads Accept, Activate, Cancel,
      the four directions, Jump, Quicksave (F5), Quickload (F9), Ready
      Weapon, Shout, Sneak, Sprint, Toggle POV and Wait, and Tab, Enter,
      Shift, Alt and Space by code: read out of racesex_menu.swf in the game
      folder. Skyrim's own controlmap.txt (Skyrim - Interface.bsa) has F5,
      F9 and F12 in play; its other function key rows are the debug
      overlay's. skymp5-client holds F1, F2 and F6. SkyUI's four favourite
      group keys are F1 to F4, the mod settings menu is F4, and
      thornswood-mark.js has F8. F10 was the minimap's settings panel until
      the minimap left the build on 20 September (Keys.cs), and nothing else
      of ours or in the installed mods' ini files answers to it. And the
      name box on this same menu takes letters, which is why it is not one.

    CloseGameKey in Thornswood.ini, like every other key here, and 68 when
    it is not there.

    THE LINE. SkyrimPlatform draws its own texts (createText, the call
    skymp5-client draws the names above heads with), not the page, but by
    default only while the browser is visible: 'inheritBrowser', TextApi.h
    in the fork. So while the menu is open the texts are switched 'on', and
    when it closes they go back to what they were. For those minutes a name
    above somebody else in the hall can show over the menu too; that is the
    whole cost, and it ends with the menu.
  */
  let closingGame = false;   // set by closeGame, read by the race menu above
  let CLOSE_GAME_KEY = iniNumber(ini, 'CloseGameKey', 68);   // F10
  let CLOSE_GAME_NAME = keyName(CLOSE_GAME_KEY);
  const CLOSE_ARM_MS = 5000;
  const CLOSE_LINE_EVERY = 200;
  const CLOSE_LINE_COLOUR = [0.91, 0.82, 0.61, 0.95];   // the K panel's gold
  let closeArmedAt = 0;
  let closeLineId = 0;
  let closeLineSaid = '';
  let closeTextsOn = false;    // this block switched the texts on
  let closeTextsWere = '';     // and what they were before it did
  let closeLineAt = 0;

  function closeLineText() {
    return closeArmedAt ? 'Press ' + CLOSE_GAME_NAME + ' again to close Skyrim'
                        : CLOSE_GAME_NAME + ' twice closes Skyrim';
  }

  /* Up, or brought up to date. Only ever called with the menu open. The
     line is ours while its id still says our words: destroyAllTexts, which
     any plugin may call, empties every text and starts SkyrimPlatform's ids
     again from one (TextsCollection.cpp in the fork), so the id can be gone
     or be somebody's name, and then a new line is made rather than their
     text written over. */
  function closeLineShow() {
    const text = closeLineText();
    if (closeLineId) {
      let ours = false;
      try { ours = sp.getTextString(closeLineId) === closeLineSaid; } catch (e) { ours = false; }
      if (ours && text === closeLineSaid) { return; }
      if (ours) {
        try { sp.setTextString(closeLineId, text); closeLineSaid = text; return; } catch (e) { }
      }
      closeLineId = 0;
    }
    let w = 0, h = 0;
    try {
      w = Number(sp.Utility.getINIInt('iSize W:Display')) || 0;
      h = Number(sp.Utility.getINIInt('iSize H:Display')) || 0;
    } catch (e) { }
    if (!w || !h) { w = 1920; h = 1080; }
    try {
      closeLineId = sp.createText(Math.round(w / 2), Math.round(h * 0.06), text, CLOSE_LINE_COLOUR);
      closeLineSaid = text;
    } catch (e) {
      closeLineId = 0;
      log('close key: could not put the line up:', e);
      return;
    }
    try { sp.setTextSize(closeLineId, 0.5); } catch (e) { }
    if (!closeTextsOn) {
      try {
        closeTextsWere = typeof sp.getTextsVisibility === 'function' ? String(sp.getTextsVisibility() || '') : '';
        sp.setTextsVisibility('on');
        closeTextsOn = true;
      } catch (e) { log('close key: could not switch the texts on over the menu:', e); }
    }
    log('close key: the RaceSex Menu is open, the line says "' + text + '"');
  }

  /* Down, and the texts back to what they were. The id is only destroyed
     while it still says our words, for the reason above. */
  function closeLineHide() {
    closeArmedAt = 0;
    if (closeLineId) {
      try { if (sp.getTextString(closeLineId) === closeLineSaid) { sp.destroyText(closeLineId); } } catch (e) { }
      closeLineId = 0;
      closeLineSaid = '';
      log('close key: the RaceSex Menu is shut, the line is down');
    }
    if (closeTextsOn) {
      try { sp.setTextsVisibility(closeTextsWere || 'inheritBrowser'); } catch (e) { }
      closeTextsOn = false;
      closeTextsWere = '';
    }
  }

  sp.on('update', guard('close key line', () => {
    const now = Date.now();
    if (now - closeLineAt < CLOSE_LINE_EVERY) { return; }
    closeLineAt = now;
    if (closeArmedAt && now - closeArmedAt >= CLOSE_ARM_MS) { closeArmedAt = 0; }
    // The race handler's answer, not an ask of its own (#4478).
    if (raceWasOpen) { closeLineShow(); } else { closeLineHide(); }
  }));

  sp.on('buttonEvent', guard('close key', (e) => {
    if (!e.isDown || e.isUp || e.code !== CLOSE_GAME_KEY) { return; }
    // Asked at the press, never cached: this is the one gate between a key
    // and the end of somebody's session.
    if (!raceMenuOpen()) { closeArmedAt = 0; return; }
    const now = Date.now();
    if (closeArmedAt && now - closeArmedAt < CLOSE_ARM_MS) {
      closeArmedAt = 0;
      closeGame('the close key, in the RaceSex Menu');
      return;
    }
    closeArmedAt = now;
    log('close key: pressed once in the RaceSex Menu, once more inside ' +
        (CLOSE_ARM_MS / 1000) + ' seconds closes Skyrim');
    closeLineShow();
  }));

  sp.on('update', guard('console', () => {
    // Older native builds still need the menu-close fallback.
    if (consoleBlockedNatively) { return; }
    let open = '';
    // Every frame, since this is the console's gate: each of its two menus
    // once (#4478 counts them on the frame line).
    for (const name of CONSOLE_MENUS) {
      menuAsks++;
      try { if (sp.Ui.isMenuOpen(name)) { open = name; break; } } catch (e) { }
    }
    if (!open) { consoleSince = 0; return; }

    // A moment's grace, so a console opened and closed inside one frame is not
    // chased, and so the log records how long it was actually up.
    const now = Date.now();
    if (!consoleSince) { consoleSince = now; return; }
    if (now - consoleSince < 400) { return; }

    consoleSince = 0;
    shutConsole(open);
  }));

  /*
   * The eight control flags, read for the log and nothing else (#2620).
   *
   * Skyrim's EnablePlayerControls and DisablePlayerControls take these flags.
   * Two timers used to sit here, the controls watchdog and the stuck rescue,
   * that switched every control back on and took the character off the AI
   * without knowing who had switched them off. The tester logs from 24
   * September to 16 October say what they were catching: the mining furniture
   * switching fighting and camera off on purpose, which #843 taught notOurs()
   * to see, and nothing else. The keyboard lock they were written for was the
   * engine's console idle branch, switched off in the fork. Nothing in this
   * tree switches a control off or turns AI driven on, so both are gone.
   *
   * What stays is the reading: the five second input line below names any
   * control that is off, so a control that ever sticks again is in the log
   * with its name, which is the trail to whatever switched it off.
   */
  const CONTROLS = [
    ['movement', 'isMovementControlsEnabled'],
    ['fighting', 'isFightingControlsEnabled'],
    ['camera', 'isCamSwitchControlsEnabled'],
    ['looking', 'isLookingControlsEnabled'],
    ['sneaking', 'isSneakingControlsEnabled'],
    ['menus', 'isMenuControlsEnabled'],
    ['activate', 'isActivateControlsEnabled'],
    ['journal', 'isJournalControlsEnabled']
  ];

  /*
    CONTROLS THE SERVER HOLDS OFF ON PURPOSE (#2573, #2620).

    Whoever switches a control off on purpose says so in sp.storage
    .thornswoodControlsHeld: a name per control (the names in CONTROLS) with
    the reason. The cuffs' own property script sets 'fighting' while somebody
    is bound and takes it off when they are freed (#2573). sp.storage, not a
    variable here, because the property script runs outside this file.

    The one hold made in this file is for something being placed
    (holdForPlacing). Nothing else here switches a control on or off: the
    input line reads the record so the log tells a control held off on
    purpose apart from one that is off with nobody saying why.
  */
  function heldOff() {
    let h = null;
    try { h = sp.storage.thornswoodControlsHeld || null; } catch (e) { h = null; }
    const out = [];
    if (h && typeof h === 'object') {
      for (const k of Object.keys(h)) { if (h[k]) { out.push(k); } }
    }
    return out;
  }

  /*
    Two states where controls being off is the game doing its job: death, and
    sitting in anything (chairs, benches, beds, carts, mining, chopping).
    Dying and sitting both switch controls off on purpose and open no menu.
    ownTheCharacter, holdSprintGate and holdNpcClear leave both alone.

    Both answers are cheap and both are wrapped, because a build without one
    of these natives must not take its callers down with it. Cached at a
    quarter second: several handlers ask every frame, and getPlayer, isDead
    and the furniture and sit reads do not need answering thirty times a
    frame (measured 26 September, #1033 audit).
  */
  const CONTROLS_CACHE_MS = 250;
  let notOursCachedAt = 0;
  let notOursCached = '';

  function notOursNow() {
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { return ''; }
    if (!pc) { return ''; }
    try { if (pc.isDead()) { return 'dead'; } } catch (e) { }
    /* Chair/bench kick-out (#843). Sitting turns controls off with no menu.
       enablePlayerControls / setPlayerAIDriven(false) stood people up. Three
       signals, any one is enough: the enter/exit flag, the furniture ref,
       and getSitState (non-zero = waiting to sit, sitting, or standing up).
       The ref alone used to flicker null and the old watchdog kicked them out. */
    try {
      if (typeof seatedInFurniture !== 'undefined' && seatedInFurniture) {
        return 'in furniture';
      }
    } catch (e) { }
    try {
      const f = pc.getFurnitureReference();
      if (f) { return 'in furniture'; }
    } catch (e) { }
    try {
      if (typeof pc.getSitState === 'function') {
        const sit = pc.getSitState();
        if (sit) { return 'in furniture'; }
      }
    } catch (e) { }
    return '';
  }

  function notOurs() {
    const now = Date.now();
    if (now - notOursCachedAt < CONTROLS_CACHE_MS) { return notOursCached; }
    notOursCachedAt = now;
    notOursCached = notOursNow();
    return notOursCached;
  }

  function readControlsNow() {
    const off = [];
    for (const pair of CONTROLS) {
      try {
        const fn = sp.Game[pair[1]];
        if (typeof fn !== 'function') { continue; }
        if (!fn.call(sp.Game)) { off.push(pair[0]); }
      } catch (e) { }
    }
    return off;
  }

  /* The input line's controls part: on, or off with the names, and what the
     server holds off on purpose named on its own (heldOff). Asked once every
     five seconds, by the pulse only. */
  function pulseControls() {
    const held = heldOff();
    const off = readControlsNow().filter((name) => held.indexOf(name) === -1);
    return (off.length ? ', controls off [' + off.join(', ') + ']' : ', controls on') +
      (held.length ? ', held [' + held.join(', ') + ']' : '');
  }

  /*
    ------------------------------------- three chopping blocks, taken away

    Djinn, 22 September, "Removal from area - Woodworking chopping Blocks":
    Solitude, Solitude Stables and Dragon Bridge. Patrick: "I want them
    actually removed and not there visible anymore."

    THE SERVER HOLDS THEM OFF, AND NOTHING HERE DOES. The gamemode sets
    isDisabled on the three references at every start (disableBlocksOff,
    #495), and the client applies that flag each time a reference streams
    in and on every update, in one decision with the harvested flag (fork
    #61, Thornswood #2328). Until both were true this plugin disabled the
    three itself and did it again every four seconds, because the client
    put them back on each stream. That loop is gone (#5052): this plugin and
    skymp5-client.js come in the same pack, so no game runs this file with a
    client from before the fix.
  */
  /*
    ======================= WALKING A CELL FOR A BASE =======================

    Game.findClosestReferenceOfType FINDS PERSISTENT REFERENCES, and almost
    nothing anybody stands next to is one. Two features in this file asked it
    for things and quietly got nothing, for the whole of their lives:

      the fire probe, which read "62 bases, 0 in reach, 0 threw" standing in
      the Bannered Mare's fire pit, in its cooking fire, and in the brazier
      outside it, on 23 September

      the chopping blocks at Solitude, the stables and Dragon Bridge, which
      never once wrote their own "took the chopping block out of the world"
      line in any log on this machine (the server holds them off now: see
      the note above this one)

    Neither was a table problem or a radius problem. Cell.getNumRefs and
    getNthRef see everything in the cell, temporary references included, so
    that is what the fire probe uses now.

    THE FORM TYPES ARE THE FILTER AND THEY MATTER: walking every reference in
    an exterior cell is thousands of native calls. Activator 24, static 34,
    movable static 36 and furniture 42 are the four the fire table is built
    from.
  */
  const CELL_TYPES = [24, 34, 36, 42];

  /*
    A SLICE A FRAME, NOT THE CELL IN ONE GO. Issue #976, from the #963 audit:
    the walk used to run whole inside the place tick, and a cell holding 402
    references of those four types cost that one frame 385 ms, a visible
    hitch every time somebody walked into a busy cell or an empty walk was
    retried. Now each frame takes the references that fit in FIRE_SLICE_MS
    and stops, and the next frame carries on where it left off. Only numbers
    are kept between frames: a native object does not survive the frame it
    was made in (see "THE IDS, RESOLVED ONCE" below), so the cell is asked
    for again in each slice, and whether a fire is switched off is asked in
    the same slice that fetched it.
  */
  /*
    The slice is measured with performance.now where the runtime has it
    (SkyrimPlatform's Node does), which reads fractions of a millisecond.
    Date.now only reads whole ones, so "2 ms gone" by it can be nearly 3, and
    the slice is 1 ms on that clock to stay under the same ceiling.
  */
  const SLICE_PRECISE = typeof performance === 'object' && !!performance &&
                        typeof performance.now === 'function';
  const sliceNow = SLICE_PRECISE
    ? function () { return performance.now(); }
    : function () { return Date.now(); };
  const FIRE_SLICE_MS = SLICE_PRECISE ? 2 : 1;

  /**
   * One slice of a walk of `cell`. `w` is { t, i, n, walked, out } and holds
   * where the walk has got to, between frames; optional water holds numeric
   * pending reference identity. Every lit reference whose base
   * is one of `want` goes into w.out as [x, y, z]; nothing in here moves, so
   * the finished list is kept by the caller. Stops once FIRE_SLICE_MS has
   * gone since `began`, the start of the slice, which the caller may already
   * have spent some of. Given no `began` it starts the clock itself and
   * takes at least one reference. True once the walk is finished.
   */
  function walkCellSlice(cell, w, want, onThrew, began, waters, stationFires) {
    const from = began || sliceNow();
    // A slice of our own always gets something done; a shared one that is
    // already spent does nothing, and the next frame's slice is all walk.
    let took = began ? 1 : 0;
    // Water needs four more native reads than a fire. Capture it separately
    // from discovery so a late reference cannot overrun the shared slice.
    // Only numeric identity/index crosses frames; every wrapper is reacquired.
    if (w.water) {
      // Leave room for this indivisible current-frame snapshot. A caller
      // that used half the shared budget leaves water for the next slice.
      if (began && sliceNow() - from >= FIRE_SLICE_MS / 2) { return false; }
      const pending = w.water;
      delete w.water;
      try {
        const r = cell.getNthRef(pending.i, CELL_TYPES[pending.t]);
        const b = r ? r.getBaseObject() : null;
        if (!r || r.getFormID() !== pending.ref || !b || b.getFormID() !== pending.base) {
          throw new Error('placed water reference changed during its cell walk');
        }
        if (!r.isDisabled()) {
          const point = [r.getPositionX(), r.getPositionY(), r.getPositionZ(), pending.base,
                         r.getScale(), r.getAngleX(), r.getAngleY(), r.getAngleZ()];
          if (!point.every(Number.isFinite) || point[4] <= 0) {
            throw new Error('placed water has an invalid reference transform');
          }
          w.out.push(point);
        }
      } catch (e) {
        if (onThrew) { onThrew(e); }
      }
      return false;
    }
    while (w.t < CELL_TYPES.length) {
      if (took > 0 && sliceNow() - from >= FIRE_SLICE_MS) { return false; }
      if (w.n < 0) {
        took++;
        try { w.n = cell.getNumRefs(CELL_TYPES[w.t]); } catch (e) {
          if (onThrew) { onThrew(e); }
          w.t++; w.i = 0; w.n = -1;
          continue;
        }
      }
      while (w.i < w.n) {
        if (took > 0 && sliceNow() - from >= FIRE_SLICE_MS) { return false; }
        const i = w.i++;
        took++;
        w.walked++;
        try {
          const r = cell.getNthRef(i, CELL_TYPES[w.t]);
          if (!r) { continue; }
          const b = r.getBaseObject();
          const baseId = b ? b.getFormID() : 0;
          if (!b || !want[baseId]) { continue; }
          if (waters && waters[baseId]) {
            const refId = r.getFormID();
            if (!Number.isSafeInteger(refId) || refId <= 0) {
              throw new Error('placed water has no readable reference identity');
            }
            w.water = { t: w.t, i: i, ref: refId, base: baseId };
            return false;
          }
          // A fire somebody has switched off is still a placed reference.
          // The toggled ones are the reason this asks rather than trusting
          // the base.
          let off = false;
          try { off = !!r.isDisabled(); } catch (e) { off = false; }
          if (off) { continue; }
          /* Its scale too: a flame drawn at half size burns half as far
             (#7467, fireNearest). */
          const scale = r.getScale();
          if (!Number.isFinite(scale) || scale <= 0) {
            throw new Error('a fire has an invalid reference scale');
          }
          const x = r.getPositionX(), y = r.getPositionY(), z = r.getPositionZ();
          w.out.push([x, y, z, b.getFormID(), scale]);
          /* The fire a forge's model draws, away from the smith's spot
             (#7483, FIRE_BASES): placed and turned with the reference, the
             same turn as placedWaterAt (degrees from Papyrus; a positive
             turn about z takes +x to -y), and marked 1 so the catch counts
             it as a flame and not as the station. */
          const at = stationFires && stationFires[baseId];
          if (at) {
            const ax = (r.getAngleX() % 360) * Math.PI / 180;
            const ay = (r.getAngleY() % 360) * Math.PI / 180;
            const az = (r.getAngleZ() % 360) * Math.PI / 180;
            const sx = Math.sin(ax), cx = Math.cos(ax), sy = Math.sin(ay), cy = Math.cos(ay);
            const sz = Math.sin(az), cz = Math.cos(az);
            const u = [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz];
            const v = [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz];
            const n = [-sy, sx * cy, cx * cy];
            const fire = [x, y, z].map(function (p, k) {
              return p + scale * (at[0] * u[k] + at[1] * v[k] + at[2] * n[k]);
            });
            if (!fire.every(Number.isFinite)) {
              throw new Error('a forge has an invalid reference turn');
            }
            w.out.push([fire[0], fire[1], fire[2], baseId, scale * at[3], 1]);
          }
        } catch (e) {
          if (onThrew) { onThrew(e); }
        }
      }
      w.t++; w.i = 0; w.n = -1;
    }
    return true;
  }

  /*
    ------------------------------------------- where you are standing

    Patrick, 23 September, with five screenshots: the temperature meter read
    "Fine 50" outside at night, beside a lit brazier in Whiterun, inside the
    Bannered Mare, and standing in the middle of the Bannered Mare's fire pit.
    "not any warmer when near or in fire or in a building also make so if you
    are in a fire you catch on fire", and then "yeah forges and stuff like
    that should be included too because they are hot".

    THE METER WAS NEVER BROKEN. The needs block has moved temperature toward a
    target since it was written, and /place is the command that sets the
    target. Nothing ever sent it. n.place was '' on every character, the target
    was always comfort, and the number sat on 50 for ever. A whole system that
    worked perfectly and was never asked a question.

    IT HAS TO BE THE CLIENT. Whether it is snowing on you, whether you are
    swimming, whether you are under a roof and whether there is a fire in front
    of you are facts about the machine drawing the world. The server holds a
    position and a cell descriptor and cannot answer one of them. So this
    measures them here and reports the answer the same way a fall of the axe is
    reported, over the chat socket, and the server does the rest.

    THE FIRE BASES ARE MEASURED, NOT TYPED. tools\fires.json is built by
    tools\Build-FireTable.js out of Skyrim.esm: 44 base records whose model is
    one of the fire effects or wood fires, plus the forge, skyforge, smelter
    and cooking spit markers, with the unlit versions dropped by the rule
    rather than by hand. Rebuild it with:

        node tools\Build-FireTable.js

    and tools\test-temp.js fails if this list and that file have drifted
    apart, which is the only thing keeping a hand edit here honest.
  */
  /*
    A CRAFTING STATION WARMS YOU AND DOES NOT SET YOU ON FIRE (#2259).

    Rows marked 'craft' are the forge, skyforge, smelter, kiln and cooking
    spit markers, kind "craft" in fires.json. They count for the warmth and
    never for the catch: using one seats you on it, which read as standing
    in the coals, and the Whiterun forge gave a bad burn within seconds of
    sitting down at it. game/tests/test-temp.js fails if these marks and the
    table's kinds drift apart, so a rebuild cannot quietly undo it.

    A FORGE'S OWN FIRE BURNS (#7483). The forge markers' models draw the
    whole forge, and its fire is not at the smith's spot: the forge's fire
    in BlacksmithForgeMarker.nif, BlacksmithForgeMarkerWR.nif and
    BlackSmithingSkyforgeMarker.nif burns about 177 units in front of the
    marker, and the standalone BlacksmithForge01.nif's at its own origin
    (read out of Skyrim's meshes on the box, 30 Nov). A row's fourth element
    is that fire, x, y, z in the model and its size beside a campfire flame,
    fires.json's "fire" (STATION_FIRES in scripts/dev/Build-FireTable.js
    says how each was measured).
    The walk places it with the reference's turn and scale, and it burns
    like any flame; the smith's spot stays warmth only.
  */
  const FIRE_BASES = [
    ['Skyrim.esm', 0x13b40],   // FXFire01
    ['Skyrim.esm', 0x13b42],   // FXFire02
    ['Skyrim.esm', 0x33da4],   // FXfireWithEmbersHeavy
    ['Skyrim.esm', 0x33da9],   // FXfireWithEmbersLight
    ['Skyrim.esm', 0x35f47],   // Campfire01LandBurning
    ['Skyrim.esm', 0x35f49],   // Campfire01Burning
    ['Skyrim.esm', 0x35f4a],   // FireplaceWood01Burning
    ['Skyrim.esm', 0x42521],   // bwcStatuePuzzleFlame
    ['Skyrim.esm', 0x4318b],   // FXfireWithEmbersLogs01
    ['Skyrim.esm', 0x48748, 'craft', [0, -10.1, 0, 0.47]],   // CraftingBlacksmithForgeSTATIC
    ['Skyrim.esm', 0x4c5ce],   // GiantCampfire01BurningSnow01
    ['Skyrim.esm', 0x4c5cf],   // GiantCampfire01BurningSnow01B
    ['Skyrim.esm', 0x51577],   // GiantCampfire01Burning
    ['Skyrim.esm', 0x68adb, 'craft'],   // CraftingCookingFireSpit
    ['Skyrim.esm', 0x90ca4],   // Campfire01LandBurning_ReachDirt01
    ['Skyrim.esm', 0x951d8],   // Campfire01LandBurningReachDirt01
    ['Skyrim.esm', 0x9c6ce, 'craft'],   // CraftingSmelterMarker1
    ['Skyrim.esm', 0xa9230],   // Campfire01LandBurning_Heavy_SN
    ['Skyrim.esm', 0xaa71c],   // FXfireWithEmbers02Toggle
    ['Skyrim.esm', 0xb6c08],   // Campfire01LandBurningPineForest01
    ['Skyrim.esm', 0xbbcf1, 'craft', [-2.5, 177.2, 7.7, 0.63]],   // CraftingBlackSmithForgeSkyforge
    ['Skyrim.esm', 0xbf9e1, 'craft', [-2.5, 177.2, 7.7, 0.63]],   // CraftingBlackSmithForgeWR
    ['Skyrim.esm', 0xc2bf1],   // Campfire01LandBurningCoastalBeach01
    ['Skyrim.esm', 0xc6918],   // Campfire01LandBurningFallForestDirt01
    ['Skyrim.esm', 0xcae0b, 'craft', [-2.5, 177.2, 7.7, 0.63]],   // CraftingBlackSmithForge
    ['Skyrim.esm', 0xcbb23],   // Campfire01LandBurningFrozenMarshDirtSlope01
    ['Skyrim.esm', 0xcbb2f],   // Campfire01LandBurningRocks01
    ['Skyrim.esm', 0xcd823],   // FXfireWithEmbers01_lite
    ['Skyrim.esm', 0xcd824],   // FXfireWithEmbers01_Cheap
    ['Skyrim.esm', 0xd61b6],   // BFXFireVol01
    ['Skyrim.esm', 0xd61be],   // BFXFireVolCorner
    ['Skyrim.esm', 0xdb682],   // Campfire01LandBurningDirt01
    ['Skyrim.esm', 0xe7c9a],   // Campfire01LandBurningRiverBedEdge01
    ['Skyrim.esm', 0xef77f],   // BFXFireVolCornerRound
    ['Skyrim.esm', 0xf2ac6],   // BFXFireVolCornerRoundNoFloor
    ['Skyrim.esm', 0xf597f],   // GiantCampfire01BurningDirt01
    ['Skyrim.esm', 0xf6304],   // GiantCampfire01BurningDirt02Blank
    ['Skyrim.esm', 0xfb9b0],   // Campfire01LandBurningFieldGrass01
    ['Skyrim.esm', 0x101a51],   // Campfire01LandBurningTundra01
    ['Skyrim.esm', 0x106112],   // FXfireWithEmbersHeavySCALED
    ['Skyrim.esm', 0x1092e2],   // FXfireWithEmbersHeavyToggle
    ['Skyrim.esm', 0x1094ab],   // FXFireSovngarde
    ['Skyrim.esm', 0x10acc0],   // GiantCampfire01BurningNoLand
    ['Skyrim.esm', 0x10d820],   // Campfire01LandBurningCaveBaseGround02
    ['Dawnguard.esm', 0x1838f],   // DLC1VC_EmbersToggleable
    ['Dragonborn.esm', 0x18616],   // Campfire01LandBurning_SnowRocks
    ['Dragonborn.esm', 0x18619],   // Campfire01LandBurning_LDirtSnowPath
    ['Dragonborn.esm', 0x289e8],   // Campfire01LandBurning_Ash
    ['Dragonborn.esm', 0x2c0b0],   // Campfire01LandBurningDirtPath01
    ['Embers XD.esm', 0x13010e],   // GiantCampfire01BurningDirt02
    ['Embers XD.esp', 0x6a956],   // FXfireWithEmbersLight04
    ['Embers XD.esp', 0x982a3],   // FXfireWithEmbersLogs02
    ['Embers XD.esp', 0xc5bb1],   // FXfireWithEmbersLogs03
    ['Embers XD.esp', 0xe92ff],   // FXfireWithEmbersLogs04
    ['Embers XD.esp', 0x102800],   // Campfire01LandBurningCaveBaseGround01
    ['Embers XD.esp', 0x13010e],   // GiantCampfire01BurningDirt02
    ['Embers XD.esp', 0x135210],   // FXFirepit01
    ['Embers XD.esp', 0x171e23],   // Campfire01LandBurningMineFloorDirt01
    ['Embers XD.esp', 0x17c025],   // Campfire01LandBurningGrassSnow01
    ['Embers XD.esp', 0x17c026],   // FXfireWithEmbersLightSilent
    ['Embers XD.esp', 0x19f73f],   // FXfireWithEmbersLight02
    ['Embers XD.esp', 0x19f741],   // FXfireWithEmbers01_brazier
    // #608 near a forge: these editor ids do not begin with the old craft prefixes.
    ['Dawnguard.esm', 0xf812, 'craft', [-2.5, 177.2, 7.7, 0.63]],   // DLC1DawnguardCraftingBlackSmithForge
    ['Dragonborn.esm', 0x3cf6e, 'craft'],   // DLC2CraftingBlackSmithForge
    ['Dragonborn.esm', 0x2b074, 'craft', [-2.5, 177.2, 7.7, 0.63]],   // DLC2CraftingBlackSmithSkaalForge
    ['Thornswood-Content.esp', 0x1547e, 'craft'],   // ThornswoodCraftingCharcoalKilnMarker
  ];
  // The plugins the list spans, for the log line when they are resolved.
  const FIRE_FILES = ["Skyrim.esm","Dawnguard.esm","Dragonborn.esm","Embers XD.esm","Embers XD.esp","Thornswood-Content.esp"];

  // Standing at a fire, and standing IN one. A campfire is about a hundred
  // units across, so 300 is warming your hands and 90 is in the coals.
  const FIRE_REACH = 300;
  const FIRE_INSIDE = 90;
  /*
    How often the world is asked. Four seconds while nothing is near, one
    second once a fire is in reach, because the second number is what decides
    whether somebody is burning and four seconds of that is four seconds of
    standing in a fire taking nothing.
  */
  const PLACE_SLOW = 4000;
  const PLACE_FAST = 1000;
  /*
    EVERYTHING ELSE ABOUT THE PLACE IS ASKED TEN TIMES A SECOND (#6479).
    Patrick, 7 December: "Are we able to make it fully live instead of every
    second". The water, the roof, the snow underfoot, the weather and the
    night are a dozen native calls, and the line goes to the server only when
    one of them changes, so stepping into a river, through a door or under
    the rain is on the server and on the HUD within a tenth of a second
    instead of four. The fire walk above stays on its own clock: the server
    measures the fire itself and the HUD measures it every frame.
  */
  const PLACE_LIVE = 100;
  // How often the tick writes a line even when its answer has not moved. See
  // the heartbeat below: without it, a dead tick and a steady one read the
  // same in the log.
  const PLACE_BEAT = 30000;
  // How far the water can be over your feet and still be wading. A character
  // is about 128 units tall, so this is roughly waist deep.
  const WADE_DEEP = 70;
  /*
    SNOW IS WHAT YOU STAND IN, NOT WHAT FALLS ON YOU (#4653).

    The cold rules say the snow place is standing in snow on the ground
    (docs/systems/temperature.md), and until 27 Nov 2026 this said snow only
    while the weather was snowing: a clear day in deep snow in the Pale was
    plain outdoors, and a snowfall on bare road was snow. Snow falling on you
    is the weather's own line on the server (NEEDS.weather.snow, read from
    the weather id this line carries), so the place is only the ground.

    The ground is the landscape's material under your feet, which the game
    keeps for every exterior cell and plays footsteps from. Papyrus Extender
    (in the collection) reads it: PO3_SKSEFunctions.GetLandMaterialType
    gives the material's name, "Snow" for the snow textures and "SnowStairs"
    for snowy steps. Indoors and in the water it is not asked.
  */
  const SNOW_GROUND = ['Snow', 'SnowStairs'];
  // What the last ground read threw, said in the heartbeat until one works.
  let groundWhy = '';
  function groundUnder(px, py, pz) {
    try {
      const material = sp.callNative('PO3_SKSEFunctions', 'GetLandMaterialType', undefined, px, py, pz);
      groundWhy = '';
      return typeof material === 'string' ? material : '';
    } catch (e) {
      groundWhy = 'GetLandMaterialType threw: ' + (e && e.message ? e.message : e);
      return '';
    }
  }
  // One word, in order of what wins: water, then a roof, then snow under
  // your feet, then rain falling on you, and outdoors last.
  function placeKind(p) {
    if (p.swimming) { return 'water'; }
    if (p.wading) { return 'shallow'; }
    if (p.indoors) { return 'indoors'; }
    if (SNOW_GROUND.indexOf(p.ground) >= 0) { return 'snow'; }
    if (p.sky === 2) { return 'rain'; }
    return 'outdoors';
  }
  /*
    PLACED WATER, READ OUT OF THE RECORDS (#2302).

    There used to be a feet slack of 24 here (#608): wading counted with the
    cell's water plane up to 24 units BELOW the actor's position, on the
    guess that getPositionZ is "the actor root, not a true feet probe". It
    was never measured, and the records say it could not have worked. A
    reference's position is its base, so an actor's is its feet. The Temple
    of Kynareth (CELL 165a7 in Skyrim.esm) has XCLW 0, so getWaterLevel
    answers 0 there, while its pool is a placed activator,
    Water1024ClearAnkleStill (an ACTI with a WNAM), at z 48, and nothing in
    that room stands lower than z 32. 0 minus 32 or more is never above -24.
    The cell plane and the pool are different objects, and getWaterLevel only
    knows the plane.

    So the place tick reads both: the cell plane, which counts only when it
    is above the feet, and every placed water in the cell, which the cell walk
    keeps with the fires (activator 24 is one of its four types). Each row is
    [plugin, local id, x1, y1, x2, y2]: an ACTI with a WNAM and its OBND
    footprint, in the client table PLACED_WATERS, which
    scripts\dev\Build-WaterTable.js writes from the load order (clientTable,
    below). Bounds stay local to the base; each reference supplies its own
    scale and Euler angles for the actual footprint and surface (#4604).
  */
  // FireFXShader, 0001b212 in Skyrim.esm, read out of the EFSH records. This
  // is the engine's own "this thing is burning", the one fire damage uses.
  const FIRE_SHADER = 0x1b212;
  // Per second in the coals. Survivable for a few seconds, fatal if somebody
  // walks in and makes a cup of tea, which is the point. The server times each
  // fire by the /burn reports and multiplies by this same number to tell a bad
  // burn (HURT.burn.perSecond in gamemode.js, #1383): change both together.
  const BURN_PER_SECOND = 7;

  let placeAt = 0;
  let placeFireAt = 0;
  let placeSaid = '';
  let placeFire = -1;

  /*
    WHAT THE FIRE PROBE ACTUALLY DID, because on 23 September it did nothing
    and said nothing.

    Patrick, in the world: "temp isnt working right or fgetting caught on fire
    and taking damage base was 51 I gotta closer and closer to the fire until I
    was standing in it and it stayed the same temp the whole time."

    MEASURED from that session's plugin log. The place tick wrote ONE line, at
    10:20:38, and not another in the ninety seconds after it, while the input
    pulse next to it kept writing every five seconds. So the tick was alive and
    the line it composes never changed, which means the fire distance stayed at
    nothing while he walked into a fire.

    AND NOTHING SAID WHY, because fireDistance swallows every error per base:
    forty four bases that all throw and forty four bases that all resolve and
    find nothing produce the same silent -1. That is the fault this block is
    here to close. The numbers below are counted on every probe and written
    into the heartbeat line, so one session answers which of the two it is and
    what the error was if it is the first.
  */
  let fireBases = 0;      // how many of them resolved to a form at all
  let fireHits = 0;       // how many fires of ours are in this cell
  let fireThrew = 0;      // how many threw
  let fireWhy = '';       // the first thing one of them threw
  let fireWalked = 0;     // how many things in the cell were looked at
  /*
    WHAT THE CELL SAID ABOUT WATER, for the heartbeat line.

    Patrick, 23 September: "Stood in the water in the temple in Whiterun temp
    stayed the same". The client reported `indoors` the whole time he was in
    it, so the server was never told about any water and behaved correctly on
    what it was told.

    Wading is the cell's water level against where somebody is standing, and
    that is the only thing Skyrim Platform exposes: an Actor has isSwimming
    and a Cell has getWaterLevel, and there is no submerged depth and no
    is-in-water anywhere in the API. So either that pool's cell answers a
    level nowhere near his feet, or it answers nothing at all, and those are
    different problems with different answers. Neither can be told apart from
    out here, so the numbers go in the line.
  */
  let waterSaid = '';
  /*
    The placed waters of PLACED_WATERS, by runtime id: id -> [x1, y1, x2, y2].
    Resolved once, the way the fire bases are, by the walk's own slice.
    waterHere keeps [x, y, z, id, scale, angleX, angleY, angleZ] numeric snapshots.
  */
  let waterBox = null;
  let waterHere = null;
  let walkWant = null;      // fires and placed waters together, for the walk
  let fireCell = -1;      // the cell the list below was made for
  let fireHere = null;    // where the fires in it are
  let placeBeat = 0;      // when the heartbeat last wrote

  /*
    THE IDS, RESOLVED ONCE. NOT THE FORMS.

    A fire from a mod cannot be reached by the id written in the plugin,
    because a runtime id carries the plugin's place in the load order and
    that moves whenever anybody adds a mod. Game.getFormFromFile is the
    engine's own answer: the file and the id inside it, which do not move.
    Skyrim.esm is index 00 always, so those go the direct way and it is the
    same call underneath.

    A FORM DOES NOT SURVIVE THE FRAME IT WAS MADE IN, and the first version of
    this kept the 62 Form objects for the session because "the answer cannot
    change inside a session". The answer does not; the wrapper does.
    SkyrimPlatform hands out native objects from a pool that it rolls over,
    and one kept past its frame throws on the next use:

      SP3NativeValueCasts::JsObjectToNativeObject - Invalid
      _skyrimPlatform_indexInPool: 109, expected to be in [5201, 5212) range

    Every one of the 62 threw that, on every probe, for the whole of
    23 September. The heartbeat line read "62 bases, 0 in reach, 62 threw"
    and that is the only reason it was found rather than guessed at again:
    fireDistance swallows errors per base, so 62 that throw and 62 that find
    nothing both come out as no fire. WHAT IT COST: no warmth from any fire,
    so the temperature never moved whether you were across the room or
    standing in the coals, and nobody ever caught fire either, because both
    read the same distance.

    So what is kept is the runtime id, which is a number and keeps perfectly,
    and the form is asked for again in the frame it is used in. That is one
    extra call per base per probe, and the probe already makes one.
  */
  let fireIds = null;
  let fireWant = null;      // the same ids as a set, for the walk
  /*
    Resolved a slice at a time as well (#976): sixty odd lookups in one frame
    is its own hitch. fireIdAt is how far through FIRE_BASES the resolving
    has got and fireIdOut what it has found so far.

    ONE PASS, AND ITS ANSWER STANDS (#2590, 16 Oct). Only the walk resolves,
    and the walk starts only once somebody stands in a cell. Skyrim reads
    every plugin's records before its main menu, so by then each base either
    exists or never will this session: there is nothing for a second pass to
    wait for. The pass that found nothing used to be asked again every
    FIRE_IDS_RETRY (4 s), in case "the world" was "not up yet"; nothing was
    ever measured behind that, and both sessions in the front logs on One
    (5 and 15 Oct) resolved 67 of 67 on the first pass. A pass that finds
    none now says so once, with the first error, and the probe stands down
    for the session rather than asking again.
  */
  let fireIdAt = 0;
  let fireIdOut = [];

  /*
    ROOMS WITH WATER (#8168). WET_ROOMS is every interior whose winning
    record has the Has Water flag, as [plugin, local id], which
    scripts/dev/Build-WaterTable.js writes from the load order. A runtime id
    names its plugin by its top byte (a light plugin's by 0xfe and the next
    three digits), and getModName and getLightModName give the name back, so
    a room is looked up once, when somebody first stands in it.
  */
  let wetRooms = null;    // 'plugin:local id' in lower case -> true
  const roomWet = {};     // runtime cell id -> whether its record has water
  let roomWhy = '';       // what the last lookup threw, said in the place line

  function roomKey(id) {
    const index = id >>> 24;
    if (index === 0xff) { return ''; }
    const name = index === 0xfe ? sp.Game.getLightModName((id >>> 12) & 0xfff) : sp.Game.getModName(index);
    const local = index === 0xfe ? id & 0xfff : id & 0xffffff;
    return typeof name === 'string' && name ? name.toLowerCase() + ':' + local : '';
  }

  function roomHasWater(id) {
    if (Object.prototype.hasOwnProperty.call(roomWet, id)) { return roomWet[id]; }
    if (!wetRooms) {
      wetRooms = {};
      const WET_ROOMS = clientTable('WET_ROOMS');
      for (let i = 0; i < WET_ROOMS.length; i++) {
        const row = WET_ROOMS[i];
        if (Array.isArray(row) && typeof row[0] === 'string') { wetRooms[row[0].toLowerCase() + ':' + row[1]] = true; }
      }
    }
    let key = '';
    try { key = roomKey(id); roomWhy = ''; } catch (e) {
      roomWhy = 'its plugin could not be named: ' + (e && e.message ? e.message : e);
      return false;
    }
    roomWet[id] = !!key && wetRooms[key] === true;
    return roomWet[id];
  }

  /**
   * Resolves PLACED_WATERS into waterBox, all at once: the table is a handful
   * of rows, and a row that does not resolve is a plugin not in this load
   * order, which is no water to find.
   */
  function resolveWaterIds() {
    waterBox = {};
    const PLACED_WATERS = clientTable('PLACED_WATERS');
    for (let i = 0; i < PLACED_WATERS.length; i++) {
      const row = PLACED_WATERS[i];
      try {
        const raw = (row[0] === 'Skyrim.esm')
          ? sp.Game.getFormEx(row[1])
          : sp.Game.getFormFromFile(row[1], row[0]);
        const base = sp.Form.from(raw);
        const id = base ? base.getFormID() : 0;
        if (id) { waterBox[id] = [row[2], row[3], row[4], row[5]]; }
      } catch (e) { }
    }
    return waterBox;
  }

  /**
   * The placed water somebody at (px, py, pz) is wading in, as
   * { id, top, deep }, or null. Wading is inside the water's footprint with
   * its surface above the feet and under WADE_DEEP over them.
   */
  function placedWaterAt(px, py, pz, waters, deepest) {
    if (![px, py, pz, deepest].every(Number.isFinite) || deepest <= 0) { return null; }
    let best = null;
    for (let i = 0; i < waters.length; i++) {
      const w = waters[i];
      if (!Array.isArray(w) || w.length !== 8 || !w.every(Number.isFinite) || w[4] <= 0) { continue; }
      const box = waterBox && waterBox[w[3]];
      if (!box || box.length !== 4 || !box.every(Number.isFinite) ||
          box[0] >= box[2] || box[1] >= box[3]) { continue; }
      // Pinned CommonLib b93280e8 NiMatrix3::SetEulerAnglesXYZ, row-dot
      // multiplication. Papyrus supplies degrees; positive yaw turns +X to -Y.
      const ax = (w[5] % 360) * Math.PI / 180;
      const ay = (w[6] % 360) * Math.PI / 180;
      const az = (w[7] % 360) * Math.PI / 180;
      const sx = Math.sin(ax), cx = Math.cos(ax), sy = Math.sin(ay), cy = Math.cos(ay);
      const sz = Math.sin(az), cz = Math.cos(az);
      const ux = cy * cz, uy = sx * sy * cz - cx * sz, uz = cx * sy * cz + sx * sz;
      const vx = cy * sz, vy = sx * sy * sz + cx * cz, vz = cx * sy * sz - sx * cz;
      const nx = -sy, ny = sx * cy, nz = cx * cy;
      // A near-vertical plane has no stable water height under these feet.
      if (Math.abs(nz) < 0.000001) { continue; }
      const dx = px - w[0], dy = py - w[1];
      const dz = -(nx * dx + ny * dy) / nz;
      const top = w[2] + dz;
      const deep = top - pz;
      // Intersect the vertical world line FIRST, then inverse-transform that
      // surface point. Inverse-transforming feet would shift a tilted edge.
      const x = (ux * dx + uy * dy + uz * dz) / w[4];
      const y = (vx * dx + vy * dy + vz * dz) / w[4];
      if (![top, deep, x, y].every(Number.isFinite) ||
          x < box[0] || x > box[2] || y < box[1] || y > box[3]) { continue; }
      if (deep > 0 && deep < deepest && (!best || deep < best.deep)) {
        best = { id: w[3], top: top, deep: deep };
      }
    }
    return best;
  }

  /** The runtime ids of FIRE_BASES, or [] until the walk has resolved them. */
  function fireIdList() {
    return fireIds || [];
  }

  /**
   * Resolves the next of FIRE_BASES, as many as fit in FIRE_SLICE_MS from
   * `from`, and at least one. Only the walk calls it, as part of its slice.
   * Returns the ids once every base has been asked for, [] until then.
   */
  function resolveFireIds(from) {
    if (fireIds) { return fireIds; }
    let did = 0;
    while (fireIdAt < FIRE_BASES.length) {
      if (did > 0 && sliceNow() - from >= FIRE_SLICE_MS) { return []; }
      const file = FIRE_BASES[fireIdAt][0];
      const local = FIRE_BASES[fireIdAt][1];
      fireIdAt++;
      did++;
      try {
        const raw = (file === 'Skyrim.esm')
          ? sp.Game.getFormEx(local)
          : sp.Game.getFormFromFile(local, file);
        const base = sp.Form.from(raw);
        // Read here, in the frame the form was made in, which is the only
        // place it can be read.
        if (base) {
          const id = base.getFormID();
          if (id) {
            const row = FIRE_BASES[fireIdAt - 1];
            fireIdOut.push(id);
            if (row[2] === 'craft') { fireCraft[id] = true; }
            if (row[3]) { fireStation[id] = row[3]; }
          }
        }
      } catch (e) {
        if (!fireWhy) { fireWhy = String((e && e.message) || e); }
      }
    }
    const out = fireIdOut;
    fireIdAt = 0;
    fireIdOut = [];
    fireIds = out;
    fireWant = {};
    for (let i = 0; i < out.length; i++) { fireWant[out[i]] = true; }
    log('fires: ' + out.length + ' of ' + FIRE_BASES.length +
        ' bases resolved, across ' + FIRE_FILES.length + ' plugin(s)' +
        (out.length ? '' : ', so no fire warms or burns anybody this session' +
          (fireWhy ? '; the first one threw: ' + fireWhy : '')));
    return fireIds;
  }

  /*
    THE FIRES IN THIS CELL, WALKED ONCE.

    THE ENGINE CALL THIS REPLACES FINDS PERSISTENT REFERENCES ONLY, and a
    fire is almost never one. Game.findClosestReferenceOfType answered null
    for all 62 bases everywhere: standing in the Bannered Mare's own fire
    pit, standing in its cooking fire, standing in the brazier outside it,
    standing in a fire bowl on a farm. The probe read "62 bases, 0 in reach,
    0 threw" through all of it, which is the call working exactly as
    documented and being the wrong call: the FX fire placed in an inn is a
    temporary reference in that cell, and those functions do not see one.
    That is why nothing ever warmed anybody, and no amount of fixing the
    table would have changed it.

    Cell.getNumRefs and getNthRef see everything in the cell, temporary
    included, so the cell is walked once and the fires in it are kept with
    their positions. A fire does not move, so the list is good until the cell
    changes, and every probe after that is a handful of subtractions instead
    of sixty two native calls.

    FOUR FORM TYPES, WHICH ARE THE FOUR THE TABLE IS BUILT FROM: activator
    24, static 34, movable static 36 and furniture 42. Filtering costs
    nothing and walking every reference in an exterior cell costs a great
    deal.
  */
  /*
    WHEN A WALK IS BELIEVED: ONCE THE CELL HAS SAID IT IS IN (#2590).

    A cell is walked when somebody first stands in it. If it has not finished
    loading by then, the walk can miss what is still coming in, so when the
    engine says the cell underfoot is fully loaded (cellFullyLoaded, the event
    behind Papyrus's OnCellLoad, "every object in this cell is loaded and
    ready") it is walked again, and that walk's list is kept for the stay,
    empty or not. A cell that had finished loading before anybody stood in it
    (an exterior cell loads with the grid around you, ahead of you) sends
    nothing more, and its first walk is the one kept.

    This replaces a retry on a clock. #608 (27 Sep) kept a full list for the
    cell and walked an empty one again every FIRE_EMPTY_RETRY (8 s) for as
    long as it stayed empty, against "bases not resolved yet, cell not fully
    loaded, or a forge room whose FX had not appeared", none of it measured.
    What the front logs on One show (5 and 15 Oct): the first walk of the
    race menu room looked at 49 things and the ones 11 s later at 58, so a
    walk does run before a cell is in; and every walk of a cell already
    walked found as many fires as the first one had (five walks of one room
    found 0 each time, two of an exterior cell 0, and others 4 and 4, 11 and
    11, 6 and 6). The retry only ever walked empty rooms again, and a full
    list from a walk run too soon was never redone at all.
  */
  // The walk under way, { cell, t, i, n, walked, out }, or null. See
  // walkCellSlice. The 'fire walk' handler below the place tick carries it on
  // a slice a frame; the place tick reads whatever list is finished. While a
  // cell is walked again, the list from its first walk stands until the new
  // one is done.
  let fireWalk = null;

  function newFireWalk(cellId) {
    return { cell: cellId, t: 0, i: 0, n: -1, walked: 0, out: [] };
  }

  function fireSpotsHere(pc) {
    let cellId = 0;
    let cell = null;
    try {
      cell = pc.getParentCell();
      cellId = cell ? cell.getFormID() : 0;
    } catch (e) { cellId = 0; }
    if (cellId !== fireCell) { fireCell = cellId; fireHere = null; waterHere = null; fireWalk = null; }
    if (!cell) { return []; }

    // Start the cell's walk, or carry the one under way on by a slice, and
    // answer with what is known now: nothing until the first walk is done,
    // which is a few frames in a busy cell.
    if (!fireHere && !fireWalk) { fireWalk = newFireWalk(cellId); }
    if (fireWalk) { fireWalkStep(cell); }
    return fireHere || [];
  }

  /** One slice of the walk under way, in `cell`, the cell it was started in. */
  function fireWalkStep(cell) {
    const w = fireWalk;
    if (!w) { return; }
    // One slice for both: resolving the bases first while they are not all
    // in, then the walk with whatever time is left of it.
    const began = sliceNow();
    if (!fireIds) {
      resolveFireIds(began);
      if (!fireIds) { return; }
    }
    if (!waterBox) { resolveWaterIds(); }
    fireBases = fireIds.length;
    // No base resolved: there is nothing to look for in any cell.
    if (!fireIds.length && !Object.keys(waterBox).length) {
      fireWalk = null; fireHere = []; waterHere = []; fireHits = 0; return;
    }
    if (!walkWant) {
      walkWant = {};
      for (const k in fireWant) { walkWant[k] = true; }
      for (const k in waterBox) { walkWant[k] = true; }
    }
    const done = walkCellSlice(cell, w, walkWant, function (e) {
      fireThrew++;
      if (!fireWhy) { fireWhy = String((e && e.message) || e); }
    }, began, waterBox, fireStation);
    fireWalked = w.walked;
    if (!done) { return; }

    fireWalk = null;
    fireHere = w.out.filter(function (p) { return !!fireWant[p[3]]; });
    waterHere = w.out.filter(function (p) { return !!waterBox[p[3]]; });
    fireHits = fireHere.length;
    // fireWalked, not walked: naming the walk's own counter here threw on
    // every cell change from #184 on, 80 times in the dev log of 23
    // September, and the place report for that tick never went.
    log('fires: ' + fireHere.length + ' of ours in this cell, out of ' + fireWalked +
        ' thing(s) looked at' +
        (waterHere.length ? ', and ' + waterHere.length + ' placed water(s)' : ''));
  }

  /**
   * The 'fire walk' handler: a walk under way goes on by one slice a frame
   * until it is done. Nothing to do costs one comparison. A walk whose cell
   * is no longer the one underfoot is dropped; the place tick starts the
   * next one for the cell somebody is in now.
   */
  function fireWalkTick() {
    if (!fireWalk) { return; }
    let cell = null;
    try {
      const pc = sp.Game.getPlayer();
      cell = pc ? pc.getParentCell() : null;
      if (!cell || cell.getFormID() !== fireWalk.cell) { fireWalk = null; return; }
    } catch (e) { fireWalk = null; return; }
    fireWalkStep(cell);
  }

  /**
   * The 'fire cell loaded' handler, on cellFullyLoaded. Only the cell
   * somebody is standing in, and only once it has been walked or is being
   * walked: a cell that finishes loading before anybody stands in it is
   * walked whole when they do. The line says what the walk before it had
   * seen, so the log shows what loading late cost.
   */
  function fireCellLoaded(event) {
    let id = 0;
    try { id = (event && event.cell) ? event.cell.getFormID() : 0; } catch (e) { id = 0; }
    if (!id || id !== fireCell) { return; }
    log('fires: cell ' + id.toString(16) + ' finished loading after it was walked (' +
        (fireHere ? fireHere.length + ' of ours, out of ' + fireWalked + ' thing(s) looked at'
                  : 'that walk was not done, at ' + fireWalked + ' thing(s)') +
        '), so it is walked again');
    fireWalk = newFireWalk(id);
  }

  // Runtime ids of the 'craft' rows: warmth only, never the catch (#2259).
  const fireCraft = {};
  // Runtime ids of the forges whose model draws a fire, and where (#7483).
  const fireStation = {};
  // The nearest lit fire that is not a crafting station, set by fireDistance,
  // as that flame's own size measures it (see fireNearest).
  let fireFlame = -1;

  /*
    A FLAME BURNS AS FAR AS IT IS DRAWN (#7467). FIRE_INSIDE is the coals of
    a campfire drawn at its own size. The same flame effects are placed
    smaller on braziers and lanterns: in the Palace of the Kings the two
    braziers either side of the Windhelm throne carry FXfireWithEmbersLight
    at scale 0.49, its centre 87 and 95 units from the throne's spot (read
    out of Skyrim.esm and every plugin of the load order on 29 Nov), so
    walking up to the throne, sitting on it or getting up counted as standing
    in the coals of a flame half that size, and set people alight. So the
    catch divides the distance by the reference's scale: 44 units from a
    half size flame is its coals, as 90 is a whole one's. Warmth (best) stays
    the plain distance.
  */
  /** The nearest spot in reach, or `best`; fireFlame gets the nearest that is no station. */
  function fireNearest(px, py, pz, spots, best) {
    for (let i = 0; i < spots.length; i++) {
      const dx = spots[i][0] - px;
      const dy = spots[i][1] - py;
      const dz = spots[i][2] - pz;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > FIRE_REACH) { continue; }
      if (best < 0 || dist < best) { best = dist; }
      const flame = dist / spots[i][4];
      // A station's own spot never catches; the fire its model draws does (#7483).
      const station = fireCraft[spots[i][3]] && spots[i][5] !== 1;
      if (!station && (fireFlame < 0 || flame < fireFlame)) { fireFlame = flame; }
    }
    return best;
  }

  /** How far the nearest lit fire is, or -1 when there is none in reach. */
  function fireDistance(px, py, pz, pc) {
    /*
      USING A FORGE (OR SMELTER, OR COOKING SPIT) IS STANDING IN THE HEAT.

      The craft markers in FIRE_BASES are furniture. Activating one seats you
      on that reference; a forge's flames are drawn 177 units in front of
      the marker (#7483), and Embers may have swapped the FX for a base we do
      not list. Either way the person at the anvil is in the forge's heat. #608: chilly in a burning forge,
      and it never set anybody on fire. getFurnitureReference is the engine's
      own answer for which station you are at.
    */
    /*
      AND NOBODY THE GAME HAS SEATED IS STANDING IN THE COALS (#6722). A
      cooking spit or pot stands over its own campfire: in Skyrim.esm 87 of
      the 203 cooking stations near a lit fire are within FIRE_INSIDE of it,
      12 to 90 units from the fire's centre, so starting to cook moved the
      cook into the catch and set them alight, 7 health a second for as long
      as they cooked. A person at a station, on a bench or on a chair is
      where the furniture put them, not where they walked; they are warmed
      as before and never caught. Standing up and walking into the fire
      still catches.
    */
    fireFlame = -1;
    let seated = false;
    let warmest = -1;
    try {
      const furn = pc.getFurnitureReference ? pc.getFurnitureReference() : null;
      if (furn) {
        seated = true;
        const b = furn.getBaseObject();
        const id = b ? b.getFormID() : 0;
        if (id) {
          const ids = fireIdList();
          for (let f = 0; f < ids.length; f++) {
            if (ids[f] === id) { warmest = 0; break; }
          }
        }
      }
    } catch (e) { }
    const best = fireNearest(px, py, pz, fireSpotsHere(pc), warmest);
    if (seated) { fireFlame = -1; }
    return best;
  }

  sp.on('update', guard('race read', raceReadTick));

  // The fire probe's cell walk, a slice a frame (#976). See walkCellSlice.
  sp.on('update', guard('fire walk', fireWalkTick));
  // The cell underfoot finished loading after its walk: walk it again (#2590).
  sp.on('cellFullyLoaded', guard('fire cell loaded', fireCellLoaded));

  // Bleak Falls Sanctum's original bat groups. Their Papyrus trigger can be
  // missed during the multiplayer cell handoff, so cue the local ambience as
  // the character reaches each group. No actor or projectile is spawned.
  const SANCTUM_BAT_CELL = 0x371dd;
  const SANCTUM_BAT_REFS = [0x37b0d, 0x37b0e];
  const SANCTUM_BAT_RANGE = 750;
  const sanctumBatsPlayed = new Set();
  let sanctumBatCheckAt = 0;

  function sanctumBatsTick(now) {
    if (now < sanctumBatCheckAt) return;
    sanctumBatCheckAt = now + 300;
    const player = globalThis.__thornswoodInWorld && sp.Game.getPlayer();
    const cell = player && player.getParentCell();
    if (!cell || cell.getFormID() !== SANCTUM_BAT_CELL) {
      sanctumBatsPlayed.clear();
      return;
    }
    for (const id of SANCTUM_BAT_REFS) {
      if (sanctumBatsPlayed.has(id)) continue;
      const bats = sp.ObjectReference.from(sp.Game.getFormEx(id));
      if (!bats || !bats.is3DLoaded() || player.getDistance(bats) > SANCTUM_BAT_RANGE) continue;
      if (bats.playAnimation('MothTakeoff')) sanctumBatsPlayed.add(id);
    }
  }

  sp.on('update', guard('Bleak Falls bats', () => sanctumBatsTick(Date.now())));
  sp.on('preLoadGame', guard('Bleak Falls bats before load', () => sanctumBatsPlayed.clear()));

  sp.on('update', guard('place', () => {
    if (globalThis.__thornswoodObservationStage) { placeSaid=''; return; }
    if (!globalThis.__thornswoodInWorld) { return; }
    const now = Date.now();
    // Fast only when a fire is close enough to be about to burn somebody.
    // Merely standing at one is 44 native calls a second for nothing.
    const close = placeFire >= 0 && placeFire <= FIRE_INSIDE * 2;
    if (now - placeAt < PLACE_LIVE) { return; }
    placeAt = now;
    const fireDue = now - placeFireAt >= (close ? PLACE_FAST : PLACE_SLOW);

    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { return; }
    if (!pc) { return; }
    let px = 0, py = 0, pz = 0;
    try { px = pc.getPositionX(); py = pc.getPositionY(); pz = pc.getPositionZ(); }
    catch (e) { return; }

    let swimming = false;
    try { swimming = !!pc.isSwimming(); } catch (e) { }
    let indoors = false;
    let wading = false;
    try {
      const cell = pc.getParentCell();
      if (cell) {
        indoors = !!cell.isInterior();
        /*
          WADING IS NOT SWIMMING, and Patrick asked for the difference by
          name: "different temperatures for different water types like ice,
          galciers, fresh water, shallow, etc".

          isSwimming only answers once somebody's feet have left the bottom.
          Standing knee deep in a river in the Pale reads as dry land to it,
          which is the wrong answer in the one situation people are actually
          in most of the time. Water above their feet and below swimming is
          wading, and there are two kinds of water (#2302): the cell's own
          plane, and the placed waters the cell walk keeps (PLACED_WATERS).
          pz is the actor's position, which is its feet.

          A ROOM'S PLANE COUNTS ONLY WHEN ITS RECORD HAS WATER (#8168).
          getWaterLevel answers a room's water height whether or not the room
          has any water: The Winking Skeever has height 0 and no Has Water
          flag, its floor is at z 0, and a foot a hair under 0 read as
          wading, so the tavern was "shallow" to the cold and wet rules.
          Outdoors the plane is the world's water and counts as it did.
        */
        fireSpotsHere(pc);
        const placed = placedWaterAt(px, py, pz, waterHere || [], WADE_DEEP);
        const level = cell.getWaterLevel();
        const wetRoom = !indoors || roomHasWater(cell.getFormID());
        let planeSaid = 'the cell has no readable water level';
        if (!wetRoom) {
          planeSaid = 'a room with no water in its record' + (roomWhy ? ' (' + roomWhy + ')' : '');
        } else if (isFinite(level)) {
          const deep = level - pz;
          wading = deep > 0 && deep < WADE_DEEP;
          planeSaid = 'water level ' + Math.round(level) + ', feet at ' +
                      Math.round(pz) + ', so ' + Math.round(deep) + ' deep';
        }
        if (placed) {
          wading = true;
          waterSaid = planeSaid + ', wading in placed water ' +
                      placed.id.toString(16) + ', surface at ' +
                      Math.round(placed.top) + ', ' + Math.round(placed.deep) + ' deep';
        } else {
          waterSaid = planeSaid + (wading ? ', wading' : (wetRoom && isFinite(level) ? ', dry' : ''));
        }
      }
    } catch (e) { }
    let sky = 0;
    let skyId = 0;
    try {
      // The map camera has a weather of its own. Exposure still follows
      // the shared sky, including a new roll while reading the map (#9497).
      const map = globalThis.thornswoodOpenMap;
      const w = map && map.skyId ? sp.Weather.from(sp.Game.getFormEx(map.skyId)) : sp.Weather.getCurrentWeather();
      if (w) { sky = w.getClassification(); skyId = w.getFormID(); }
    } catch (e) { }

    /*
      THE REST OF THE WEATHER, AND THE REST OF THE PLACE.

      Patrick, 23 September: "the temp should also account for wind and all
      other weather reelated and environment factors".

      WIND IS NOT ON THE WEATHER OBJECT. Weather.pex has getWindDirection and
      getWindDirectionRange and no speed at all, so the only way to know how
      hard it is blowing is the WTHR record, which is on the server in
      tools\weather.json. So the weather's form id goes over with everything
      else and the server looks it up.

      NIGHT is what is on the sky, not GameDaysPassed.

      Patrick / Discord close-out #841: day and night for warmth must match
      what people see. SkyMP's TimeService drives the sky from the GameHour
      global (form 0x38), set from UTC (plus optional hoursOffset) every two
      seconds. Utility.getCurrentGameTime reads GameDaysPassed instead.
      Measured in SkyrimSE.exe on 7 Dec 2026 (#4661): the game's Calendar
      writes GameDaysPassed every frame as its whole days plus GameHour / 24,
      and until #4661 those whole days were each game's own count, which
      TimeService never set.

      So night is GameHour itself: under 6 or at/after 20, the same cut the
      old clock used, read straight from the value that paints the sky.

      HEIGHT is the one environment factor that needs nothing but a number
      already in hand. The tundra sits near zero, High Hrothgar is above
      twelve thousand and the Throat of the World is past twenty five, and
      being up there should feel like being up there.
    */
    let night = 0;
    try {
      // GameHour 0x38: same global TimeService writes for the sky (#841).
      const gh = sp.GlobalVariable.from(sp.Game.getFormEx(0x38));
      const hour = gh ? gh.getValue() : 12;
      night = (hour < 6 || hour >= 20) ? 1 : 0;
    } catch (e) { }
    // Asking is 44 native calls, and nobody in the water is at a fire. On
    // its own clock (PLACE_LIVE): between asks the last answer stands.
    if (swimming) { fireFlame = -1; placeFire = -1; }
    else if (fireDue) {
      placeFireAt = now;
      fireFlame = -1;
      placeFire = fireDistance(px, py, pz, pc);
    }
    const fire = placeFire;

    /*
      ONE WORD, IN ORDER OF WHAT WINS.

      Water first, because being in it beats everything else about a place.
      Then fire, which beats a roof: the point of the Bannered Mare is the fire
      in the middle of it. Then the roof, then snow underfoot (#4653), then
      rain, and outdoors last, which is slightly cool rather than neutral so that walking into a
      building is felt. Everything the server does not know a word for is
      comfortable, so a client from before this says nothing and its owner
      simply has no weather.
    */
    const ground = (swimming || wading || indoors) ? '' : groundUnder(px, py, pz);
    const kind = placeKind({ swimming: swimming, wading: wading, indoors: indoors, ground: ground, sky: sky });

    /*
      ONE LINE, AND IT IS SENT WHEN ANY OF IT CHANGES.

      kind, the weather's form id, night, whether there is a roof, the height,
      and how far the nearest fire is. The server has a number for all of it;
      a client that sends only the word still works, because everything after
      the first is optional on that end.

      THE FIRE IS A DISTANCE AND NOT A WORD, which is Patrick, 23 September:
      "temperature should be relative too so like if I am further away or
      closer to a fire it slowly rises and lowers as I walk away from the
      fire". It used to be one of the words up there and it beat every other
      one, so a campfire in a blizzard was worth the same as an inn hearth and
      one pace back turned it off like a switch. Now it is added on top of
      wherever you already are, tapering to nothing at reach.

      EVERYTHING IS ROUNDED AND THE WHOLE LINE IS COMPARED AS A STRING, which
      is what stops this sending a line every second. The height goes to the
      nearest five hundred and the fire to the nearest twenty five, so walking
      up to a hearth is about a dozen lines and standing at it is none.
    */
    const line = '/place ' + kind + ' ' + (skyId ? skyId.toString(16) : '-') +
                 ' ' + night + ' ' + (indoors ? 1 : 0) +
                 ' ' + Math.round(pz / 500) * 500 +
                 ' ' + (fire >= 0 ? Math.round(fire / 25) * 25 : '-');
    if (line !== placeSaid) {
      placeSaid = line;
      tellServer(line);
      say('standing in ' + kind + (fire >= 0 ? ', fire ' + Math.round(fire) + ' away' : '') +
          (night ? ', at night' : '') + (indoors ? ', under a roof' : ''));
      placeBeat = now;
    }
    else if (now - placeBeat >= PLACE_BEAT) {
      /*
        A LINE EVEN WHEN NOTHING CHANGED, once every half minute.

        Without this, a tick that has stopped and a tick whose answer never
        changes look identical in the log, and on 23 September that cost a
        whole session: one line at 10:20:38 and nothing after it, with no way
        to tell which had happened.

        It carries what the fire probe did, because that is the part that was
        silent. 44 resolved, 0 hits means the bases are fine and there is
        genuinely no fire of ours in reach, which points at the list. Anything
        in threw means the probe itself is broken and the reason is printed.
        And whatever the crosshair is on is named, so walking up to a fire and
        looking at it says what that fire actually is, which is the one thing
        nobody could find out from here.
      */
      placeBeat = now;
      let looking = '';
      try {
        const at = sp.Game.getCurrentCrosshairRef();
        if (at) {
          const b = at.getBaseObject();
          looking = ', looking at ' + (b ? ('base ' + b.getFormID().toString(16) +
                    ' "' + (b.getName() || '') + '"') : 'something with no base');
        }
      } catch (e) { }
      say('place: ' + line + '  [fire probe: ' + fireBases + ' bases, ' + fireHits +
          ' in this cell of ' + fireWalked + ' looked at, ' + fireThrew + ' threw' +
          (fireWhy ? ' (' + fireWhy + ')' : '') + ']' +
          (waterSaid ? '  [' + waterSaid + ']' : '') +
          '  [ground ' + (ground || 'not read') + (groundWhy ? ', ' + groundWhy : '') + ']' + looking);
    }

    /*
      AND IF YOU ARE STANDING IN IT, YOU BURN.

      Patrick: "make so if you are in a fire you catch on fire". Vanilla
      Skyrim does not do this. The Bannered Mare's fire pit is set dressing and
      you can stand in the coals all night, which is what the fifth screenshot
      is: a character up to his knees in a fire, reading Fine 50.

      Done here rather than on the server because the server cannot see the
      fire and because damage belongs on the machine that is drawing it.
      DamageActorValue is the engine's own call and goes through everything
      health normally goes through.
    */
    if (fireDue && fireFlame >= 0 && fireFlame <= FIRE_INSIDE) {
      if (burnUntil < now) { note('you are standing in the fire'); }
      // Refreshed rather than set, so walking out of the coals lets it go
      // within about a second instead of burning for the full catch.
      burnUntil = Math.max(burnUntil, now + 1500);
    }
  }));

  /*
    ---------------------------------------------------- burning, and catching

    Patrick, 23 September: "make so if you are in a fire you catch on fire",
    and then "when people catch fire it should be able to spread to other
    people if they ade close enough".

    ONE CLOCK, TWO WAYS TO START IT. Standing in the coals refreshes it every
    beat of the place tick. The server sets it through the thornswoodBurn
    property when somebody alight is standing next to you, because the server
    is the only end that knows where everybody is. Both write the same
    burnUntil, so there is no argument about which of them gets to put it out.

    AND IT REPORTS ITSELF, because the spreading is the server's half and it
    cannot see a fire. One line when it starts and one when it stops, over the
    chat socket, the same channel a fall of the axe goes down.
  */
  const BURN_TICK = 1000;
  // The server lets go of somebody who stops reporting after three of its own
  // beats, so this has to say so again while it is still alight. Every three
  // seconds rather than every one, because it goes down the chat socket.
  const BURN_REPORT = 3000;
  let burnUntil = 0;
  let burnTold = false;
  let burnAt = 0;
  // When the flames were last put back on. See the burning tick.
  let burnFxAt = 0;
  const BURN_FX_EVERY = 3000;
  let burnSaidAt = 0;

  // The hook the gamemode's property script calls. On the global on purpose:
  // an updateOwner script is evaluated in its own scope and this is the only
  // thing the two of them share.
  try {
    globalThis.thornswoodCatchFire = function (ms) {
      const add = Number(ms) || 5000;
      burnUntil = Math.max(burnUntil, Date.now() + add);
    };
  } catch (e) { }

  sp.on('update', guard('burning', () => {
    const now = Date.now();
    if (now - burnAt < BURN_TICK) { return; }
    burnAt = now;

    const alight = burnUntil > now;
    if (alight === burnTold && !alight) { return; }

    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { return; }
    if (!pc) { return; }

    if (alight) {
      try { pc.damageActorValue('Health', BURN_PER_SECOND); } catch (e) { }
      /*
        THE FLAMES ARE PUT BACK ON, over and over, for as long as it burns.

        Patrick, 23 September: "when I am on fire the fire on me goes away
        after awhile even if I am still in the fire but OI still correctly
        keep taking damage its just visibly wrong though".

        An effect shader is played once and runs for as long as the shader
        itself says, which is a few seconds: it was written for a spell
        landing on somebody, not for standing in a fire pit. Playing it once
        when the burning started meant the flames ran out while the burning
        carried on, so the one thing on screen telling somebody they are on
        fire stopped while the damage did not.

        So it is played again every BURN_FX_EVERY while they are alight.
        Playing a shader that is already running on the same target is what
        the engine does to itself constantly; it does not stack into anything.
      */
      if (!burnTold || (now - burnFxAt) >= BURN_FX_EVERY) {
        burnFxAt = now;
        try {
          const shader = sp.EffectShader.from(sp.Game.getFormEx(FIRE_SHADER));
          if (shader) { shader.play(pc, 0); }
        } catch (e) { }
      }
      if (!burnTold) {
        burnTold = true;
        note('you have caught fire');
      }
      if (now - burnSaidAt >= BURN_REPORT) {
        burnSaidAt = now;
        tellServer('/burn 1');
      }
      return;
    }

    burnTold = false;
    burnSaidAt = 0;
    burnFxAt = 0;
    try {
      const shader = sp.EffectShader.from(sp.Game.getFormEx(FIRE_SHADER));
      if (shader) { shader.stop(pc); }
    } catch (e) { }
    tellServer('/burn 0');
    note('the fire is out');
  }));

  /*
    ------------------------------------------ who you are looking at

    Patrick, 22 September: "when you look at someone, you are prompted to
    press buttons: one for friend, one for trade, and one for mute. Currently
    the looking at people doesnt have the trade menu and when it did you had
    to use youyr cursor and a bunch of other bs I just want to press a key
    while looking at them."

    THE CROSSHAIR HAS ALWAYS BEEN AVAILABLE AND WAS NEVER USED. Skyrim
    Platform exposes Game.getCurrentCrosshairRef and a crosshairRefChanged
    event, and before today neither appeared anywhere in this repo. That is
    the whole reason the old trade menu needed a mouse: nothing was asking the
    game what was under the crosshair.

    WHAT THE CLIENT CANNOT ANSWER. A crosshair reference is a form id. It does
    not say whether that is a person, a bandit or a barrel, and it carries no
    profile and no name that the server would recognise. So the server
    publishes who is near you, form id to name, on the thornswoodNear
    property, and this matches against it. Anything not in that list draws no
    prompt at all, which is why looking at a chicken does nothing.

    POLLED RATHER THAN EVENT DRIVEN, deliberately. crosshairRefChanged exists,
    but the prompt also has to redraw when the SERVER's picture changes: a
    friend request accepted while you are still looking at somebody should
    turn "Add friend" into "Remove friend" without them stepping out of your
    crosshair and back into it. One poll answers both and costs one native
    call every third of a second.
  */
  const NEAR_EVERY = 320;
  let nearAt = 0;
  let lookingAt = '';      // the form id hex the prompt is currently drawn for
  let lookingCamera = -1;  // the camera mode last recorded for that person
  let lookingSig = '';     // what the prompt says, so it is not redrawn per poll

  // A key each for what is done to the person, or the lock, under the crosshair.
  const LOOK_ACTIONS = {
    Trade:35, Invite:25, Friend:21, Mute:38, Treat:45, Letter:18, Rob:1042,
    Apprentice:37, Hair:1061, Contract:2085, Mold:22, Sleep:1046,
    Cuffs:20
  };
  const LOOK_LABELS = {
    Trade: 'Trade', Invite: 'Invite to party', Friend: 'Add friend', Mute: 'Mute', Treat: 'Treat',
    Letter: 'Hand over a letter', Rob: 'Rob', Apprentice: 'Take on as apprentice', Hair: 'Offer hair dye',
    Contract: 'Write a contract', Mold: 'Cut a key from a mold', Sleep: 'Let sleep here',
    Cuffs: 'Cuff'
  };
  let lookActionsIni = null, lookActionsCache = null;
  function lookActionState() {
    if (lookActionsCache && lookActionsIni === ini) return lookActionsCache;
    const keys = {}, others = {}, visible = {};
    Object.keys(LOOK_ACTIONS).forEach(function (id) {
      keys[id] = iniNumber(ini, 'LookAction' + id, LOOK_ACTIONS[id]);
      others[id] = iniNumber(ini, 'LookAction' + id + '2', 0);
      visible[id] = iniNumber(ini, 'LookShow' + id, 1) !== 0;
    });
    lookActionsIni = ini;
    lookActionsCache = {keys:keys,others:others,visible:visible};
    return lookActionsCache;
  }
  function actionChord(e) {
    const held = function(code) {
      try { return !!sp.Input.isKeyPressed(code); } catch (err) { return false; }
    };
    return e.code + (held(42)||held(54)?1024:0) + (held(29)||held(157)?2048:0) + (held(56)||held(184)?4096:0);
  }
  function lookMatches(id,e) {
    if (!e || e.isHeld || e.isRepeating) return false;
    const chord = actionChord(e), state = lookActionState();
    return state.keys[id] === chord || state.others[id] === chord;
  }
  function lookActionShown(id) { return lookActionState().visible[id]; }
  /* A key as it is read out, with what is held with it: Shift+E. */
  function chordName(code) {
    return (code & 2048 ? 'Ctrl+' : '') + (code & 4096 ? 'Alt+' : '') + (code & 1024 ? 'Shift+' : '') + keyName(code % 1024);
  }
  function lookKey(id) { return chordName(lookActionState().keys[id]); }

  function nearList() {
    try {
      const w = globalThis.thornswoodNear;
      return (w && typeof w === 'object') ? w : null;
    } catch (e) { return null; }
  }

  /** Draw or clear the little panel that names them and the three keys. */
  function drawPrompt(row) {
    const sig = row ? (row.n + '|' + row.f + '|' + row.m + '|' + row.y + '|' + (row.s || 0) + '|' + (row.c || '') +
                       '|' + (row.d || 0) + '|' + (row.a ? JSON.stringify(row.a) : '') + '|' + (row.hd || 0) +
                       '|' + (row.t || 0) + '|' + (row.rb || 0) + '|' + (row.dn || 0) + '|' + (row.ct || 0) + '|' + (row.cf || 0) + '|' + (row.cu || 0) + '|' + (row.w || '') + '|' + (row.fm || '')) : '';
    if (sig === lookingSig) { return; }
    lookingSig = sig;
    if (!row) {
      T.js('try{var d=document.getElementById("ts-look");if(d){d.style.display="none";}}catch(e){}');
      return;
    }
    /*
      Built here and handed over as one string, the same as the HUD. The page
      is never asked to have a function for it, so an overlay from before this
      existed still draws it.
    */
    const keyRow = function (id, what, on) {
      if (!lookActionShown(id)) return '';
      const key = escapeHtml(lookKey(id));
      return '<div style="margin-top:calc(7 * var(--u));white-space:nowrap">' +
             '<span style="display:inline-block;min-width:calc(34 * var(--u));text-align:center;' +
             'border:calc(1 * var(--u)) solid var(--btnline,rgba(217,171,82,.75));border-radius:calc(6 * var(--u));background:var(--btn,none);padding:calc(2 * var(--u)) calc(7 * var(--u));' +
             'margin-right:calc(12 * var(--u));color:var(--acc,#d9ab52)">' + key + '</span>' +
             '<span style="color:' + (on ? 'var(--ok,#8fb85e)' : 'var(--text,#efe4cc)') + '">' + what + '</span></div>';
    };
    const html =
      '<div style="font-size:max(12px,calc(26 * var(--u)));color:var(--bright,#efe4cc);margin-bottom:calc(4 * var(--u))">' + escapeHtml(row.n) +
      (row.y ? '<span style="color:var(--ok,#8fb85e);font-size:max(12px,calc(18 * var(--u)))"> &middot; your party</span>' : '') +
      '</div>' +
      // What anybody can see is wrong with them: down, bleeding, a broken limb.
      (row.w ? '<div style="font-size:max(12px,calc(15 * var(--u)));color:var(--bad,#e0a98f);margin-bottom:calc(4 * var(--u))">' +
               String(row.w).replace(/[<>&"]/g, '') + '</div>' : '') +
      /*
        Their fame (#8111): the titles a tier 5 clear gave them and their
        renown, from the server's near list, shown to a stranger too. No
        markup is let through, the same as the scar.
      */
      (row.fm ? '<div style="font-size:max(12px,calc(16 * var(--u)));color:var(--acc,#d9ab52);margin-bottom:calc(4 * var(--u));' +
                'max-width:calc(420 * var(--u));white-space:normal">' + String(row.fm).replace(/[<>&"]/g, '') + '</div>' : '') +
      /*
        A scar they agreed to (#1383): injury.md, "a line other people can be
        told when they look at you". The server writes it with no markup in
        it, and nothing that could be markup is let through here either.
      */
      (row.c ? '<div style="font-size:max(12px,calc(16 * var(--u)));font-style:italic;color:var(--dim,#c9b99a);margin-bottom:calc(4 * var(--u));' +
               'max-width:calc(420 * var(--u));white-space:normal">' + String(row.c).replace(/[<>&"]/g, '') + '</div>' : '') +
      keyRow('Friend', row.f ? 'Remove friend' : 'Add friend', !!row.f) +
      keyRow('Trade', LOOK_LABELS.Trade, false) +
      keyRow('Mute', row.m ? 'Unmute' : 'Mute', !!row.m) +
      (row.y ? '' : keyRow('Invite', LOOK_LABELS.Invite, false)) +
      (row.s ? keyRow('Sleep', row.s === 2 ? 'Stop letting sleep here' : LOOK_LABELS.Sleep, row.s === 2) : '') +
      (row.d ? keyRow('Letter', LOOK_LABELS.Letter, false) : '') +
      (row.rb ? keyRow('Rob', row.dn ? 'Open their pack' : LOOK_LABELS.Rob, false) : '') +
      (Array.isArray(row.a) && row.a.length ? keyRow('Apprentice', LOOK_LABELS.Apprentice, false) : '') +
      (row.hd ? keyRow('Hair', LOOK_LABELS.Hair, false) : '') +
      keyRow('Contract', row.ct ? 'Read their contract' : LOOK_LABELS.Contract, !!row.ct) +
      (row.t ? keyRow('Treat', LOOK_LABELS.Treat, false) : '') +
      (row.cf || row.cu ? keyRow('Cuffs', row.cf ? 'Uncuff' : LOOK_LABELS.Cuffs, !!row.cf) : '');

    T.js('(function(){try{' +
         'var d=document.getElementById("ts-look");' +
         'if(!d){d=document.createElement("div");d.id="ts-look";' +
         'd.style.cssText=' + JSON.stringify(LOOK_CSS) + ';' +
         'document.body.appendChild(d);}' +
         'd.innerHTML=' + JSON.stringify(html) + ';' +
         'd.style.display="";' +
         '}catch(e){}})();');
  }

  /*
    Right of centre and a little below the crosshair, which is where Skyrim
    puts its own activate prompt and is where an eye already is. Never over
    the crosshair itself: a panel you cannot see past is worse than no panel.

    BENEATH OUR PANELS (#1739). It stood at 2147483400, above every panel
    (2147483000 to 2147483300), so a panel opened while somebody was under
    the crosshair had the prompt drawn on top of it. It sits with the key
    mold line now, under all of them, and it is taken down while any of them
    is open (see lookCoveredBy).
  */
  const LOOK_CSS =
    '--u:var(--hud,min(calc(100vw / 1920),calc(100vh / 1080)));position:fixed;left:54%;top:46%;z-index:2147482900;pointer-events:none;' +
    'font-family:var(--head,Georgia,serif);font-size:max(12px,calc(19 * var(--u) + var(--size,15px) - 15px));letter-spacing:.03em;color:var(--text,#efe4cc);' +
    'background:var(--win,rgba(12,10,8,.62));border:calc(1 * var(--u)) solid var(--edge,rgba(0,0,0,.65));' +
    'border-radius:calc(9 * var(--u));padding:calc(11 * var(--u)) calc(16 * var(--u)) calc(14 * var(--u));' +
    'text-shadow:0 2px 4px rgba(0,0,0,.95)';

  /*
    NEVER OVER A MENU OR A PANEL (#1739). A tester, on dev and main: the
    panel that names who you look at "doesn't disappear when opening other
    menus and things, and it gets in the way". The crosshair poll below drew
    it from two things only, the crosshair and the server's near list, and
    asked nothing about what else was on screen. Skyrim keeps the same
    reference under the crosshair while one of its menus is up, so the
    prompt stayed drawn over the inventory, the magic menu, the map, the
    Tab menu, a container, a trader's barter, a book, the favourites on Q
    and every other menu in KEYBOARD_MENUS; and over our own panels (K, P,
    J, the trade window, a trader's wares, the board, help, the maneuvers,
    the emote wheel and every other panel that claims) and the chat while it is
    being typed in, which the page draws beneath it.

    So what is open is part of what it is drawn from: nothing that holds
    the keyboard (a claim, the same list the focus arbiter keeps) and none
    of Skyrim's menus that take it. Who is being looked at is still
    followed while it is down, so the keys and the prompt are right the
    moment the menu closes.
  */
  let lookCover = '';      // what the prompt was last taken down for, for one line each time

  function lookCoveredBy() {
    for (const k in claims) { if (claims[k]) { return 'the ' + k + ' panel'; } }
    return busyMenuOpen();
  }

  /*
    WHAT THE GAME ITSELF OFFERS ON A PERSON, said once each time you look at
    somebody new (#2473). Patrick, 12 Oct: the game's own "Talk to" prompt
    shows over a person, twice, over the look panel, the adventure menu and
    the name tags. Two things in this build can draw it, and nothing here
    says which one is on screen:

      the HUD's own line, the activate text Skyrim gives any actor whose race
        allows talking to it. The client blocks a person's activation every
        frame (movementApply.ts blockActivation(true)), which sends the press
        to scripts instead of the dialogue, and leaves the text standing.
      Better Third Person Selection, in the collection, which in third person
        copies that text into a widget of its own drawn at the person, above
        the head for an actor (its MCM settings.ini: the 3D widget on in
        third person, fWidgetZOffsetAdditionalNPC), which is where the name
        tag and the speaking mark are.

    So this writes what the HUD's line holds, whether that mod's menu is up,
    which camera you are in and whether the activation is blocked. Two
    sessions, one in each camera, settle which layer is which and whether
    the two copies are the HUD and that widget, before anything is changed.
    It reads; it changes nothing.
  */
  function gamePromptSaid(ref, cam) {
    const bits = [];
    // SKSE's numbers: 0 first person, 8 and 9 the two third person states.
    bits.push('camera ' + (cam === 0 ? 'first person' : (cam === 8 || cam === 9) ? 'third person' : String(cam)));
    const read = function (target) {
      try { return String(sp.Ui.getString('HUD Menu', target) || ''); } catch (e) { return '?'; }
    };
    bits.push('the HUD line "' + read('_root.HUDMovieBaseInstance.RolloverText.text') + '"' +
              ' / "' + read('_root.HUDMovieBaseInstance.RolloverInfoText.text') + '"');
    let btps = 'unknown';
    try { btps = sp.Ui.isMenuOpen('BTPS Menu') ? 'up' : 'not up'; } catch (e) { btps = 'unknown'; }
    bits.push('Better Third Person Selection\'s widget menu ' + btps);
    let blocked = 'unknown';
    try { blocked = ref.isActivationBlocked() ? 'yes' : 'no'; } catch (e) { blocked = 'unknown'; }
    bits.push('activation blocked ' + blocked);
    return ': ' + bits.join(', ');
  }

  /*
    WHERE A LOAD PUTS THE CHARACTER, AND WHICH CAMERA IT IS IN (#6593, #6594).

    Dev Test #1 on 18 Nov: one tester spawned up in the air, another spawned
    in first person with the mouse wheel doing nothing for a while. Their logs
    could not say either. The first feet height came from a place line 35 to
    50 s after the load, and the camera only from a "looking at" line, which
    needs somebody in front of you.

    So after each arrival (the first world, a new cell indoors, a new
    worldspace, or a jump of more than 2000 units, which is a teleport), this
    writes where the feet are, whether the game has the character in the air
    and which camera it is in. It writes at 0.25, 1, 3 and 6 s after the
    arrival, so a fall shows as the height dropping and a camera change shows
    when it came. It reads only and changes nothing.
  */
  function landingSaid(pc) {
    const bits = [];
    let z = NaN;
    try { z = Number(pc.getPositionZ()); } catch (e) { z = NaN; }
    bits.push('feet at ' + (isFinite(z) ? Math.round(z) : 'unknown'));
    let air = 'unknown';
    try { air = pc.getAnimationVariableBool('bInJumpState') ? 'yes' : 'no'; } catch (e) { air = 'unknown'; }
    bits.push('in the air ' + air);
    let cam = -1;
    try { cam = Number(sp.Game.getCameraState()); } catch (e) { cam = -1; }
    bits.push('camera ' + landingCamera(cam));
    let menu = 'unknown';
    try { menu = sp.Utility.isInMenuMode() ? 'yes' : 'no'; } catch (e) { menu = 'unknown'; }
    bits.push('menu ' + menu);
    return bits.join(', ');
  }

  // SKSE's numbers: 0 first person, 8 and 9 the two third person states.
  function landingCamera(cam) {
    return cam === 0 ? 'first person' : (cam === 8 || cam === 9) ? 'third person' : String(cam);
  }

  // Where the character is, as a key that changes only on an arrival: the
  // cell indoors, the worldspace outdoors, so walking across exterior cells is
  // not one.
  function landingKey(pc) {
    let cell = null;
    try { cell = pc.getParentCell(); } catch (e) { cell = null; }
    let inside = false;
    try { inside = !!(cell && cell.isInterior()); } catch (e) { inside = false; }
    if (inside) {
      try { return 'cell ' + cell.getFormID().toString(16); } catch (e) { return 'cell ?'; }
    }
    let world = null;
    try { world = pc.getWorldSpace(); } catch (e) { world = null; }
    try { return 'world ' + (world ? world.getFormID().toString(16) : '?'); } catch (e) { return 'world ?'; }
  }

  const LAND_AFTER = [250, 1000, 3000, 6000];
  const LAND_JUMP = 2000;
  let landWas = null;     // { key, x, y, z } at the last look
  let landAt = 0;         // when the last arrival was seen
  let landNext = LAND_AFTER.length;
  let landLookAt = 0;
  sp.on('update', guard('landing', () => {
    const now = Date.now();
    if (now < landLookAt) { return; }
    landLookAt = now + 100;
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { landWas = null; return; }
    let x = 0, y = 0, z = 0;
    try { x = pc.getPositionX(); y = pc.getPositionY(); z = pc.getPositionZ(); } catch (e) { return; }
    const key = landingKey(pc);
    let arrived = !landWas || landWas.key !== key;
    if (!arrived) {
      const dx = x - landWas.x, dy = y - landWas.y, dz = z - landWas.z;
      arrived = dx * dx + dy * dy + dz * dz > LAND_JUMP * LAND_JUMP;
    }
    landWas = { key: key, x: x, y: y, z: z };
    if (arrived) {
      landAt = now;
      landNext = 0;
      wheelSaid = cameraSaid = 0;
      firstZoomOut = null;
      return;
    }
    if (firstZoomOut && !firstZoomOut.done && now - firstZoomOut.at >= 500) {
      const elapsed = now - firstZoomOut.at;
      firstZoomOut.done = true;
      log('landing zoom: ' + elapsed + 'ms after the first wheel down, ' + sinceArrival(now) +
          ', before: ' + firstZoomOut.before + ', now: ' + wheelNow());
    }
    if (landNext < LAND_AFTER.length && now - landAt >= LAND_AFTER[landNext]) {
      log('landing: ' + LAND_AFTER[landNext] + 'ms after arriving in ' + key + ', ' + landingSaid(pc));
      landNext++;
    }
  }));

  /*
    WHAT THE MOUSE WHEEL DID AFTER AN ARRIVAL (#6594).

    The landing lines from 27 and 28 Nov answered the first half: every load
    the client starts (the hall, a returning character, a pick after a
    refused seat) arrived in first person, 9 loads out of 9, while a teleport
    kept whatever camera the person had. They cannot say the second half, the
    tester's wheel doing nothing at first. The input log has the wheel only
    for the first 40 reads after the game's data loads, at the main menu.

    One turn comes as a press and a release. The saved 24 Dec log used
    all twelve lines on six turns, all already in third person. Count only
    presses. Read the camera again half a second after the first zoom out,
    even if no camera event came. A new arrival cancels that read. This
    observes the controls without changing them.
  */
  const WHEEL_FOR = 60000;
  const WHEEL_MOST = 12;
  let wheelSaid = 0;
  let cameraSaid = 0;
  let firstZoomOut = null;
  function wheelNow() {
    const bits = [];
    let cam;
    try { cam = Number(sp.Game.getCameraState()); } catch (e) { cam = -1; }
    bits.push('camera ' + landingCamera(cam));
    let sw;
    try { sw = sp.Game.isCamSwitchControlsEnabled() ? 'on' : 'off'; } catch (e) { sw = 'unknown'; }
    bits.push('camera switch ' + sw);
    let menu;
    try { menu = sp.Utility.isInMenuMode() ? 'yes' : 'no'; } catch (e) { menu = 'unknown'; }
    bits.push('menu ' + menu);
    let page;
    try { page = sp.browser.isFocused() ? 'yes' : 'no'; } catch (e) { page = 'unknown'; }
    bits.push('page focus ' + page);
    return bits.join(', ');
  }
  function sinceArrival(now) {
    return (now - landAt) + 'ms after arriving in ' + (landWas ? landWas.key : '?');
  }
  function wheelWindow(now) {
    return landAt > 0 && now - landAt <= WHEEL_FOR;
  }
  // device 1 is the mouse; codes 8 and 9 are its wheel up and down.
  sp.on('buttonEvent', guard('landing wheel', (e) => {
    if (!e || e.device !== 1 || (e.code !== 8 && e.code !== 9) || !(e.value > 0)) { return; }
    const now = Date.now();
    if (!wheelWindow(now)) { return; }
    const firstDown = e.code === 9 && !firstZoomOut;
    if (!firstDown && wheelSaid >= WHEEL_MOST) { return; }
    const controls = wheelNow();
    if (firstDown) { firstZoomOut = { at: now, before: controls, done: false }; }
    if (wheelSaid >= WHEEL_MOST) { return; }
    wheelSaid++;
    log('landing wheel: ' + (e.code === 8 ? 'up' : 'down') + ', the game\'s user event "' +
        String(e.userEventName || '') + '", value ' + e.value + ', ' + sinceArrival(now) + ', ' + controls);
  }));
  sp.on('cameraStateChanged', guard('landing camera', (e) => {
    const now = Date.now();
    if (!wheelWindow(now) || cameraSaid >= WHEEL_MOST) { return; }
    cameraSaid++;
    const from = e && typeof e.oldStateId === 'number' ? landingCamera(e.oldStateId) : 'none';
    const to = e && typeof e.newStateId === 'number' ? landingCamera(e.newStateId) : 'none';
    log('landing camera: ' + from + ' to ' + to + ', ' + sinceArrival(now));
  }));

  // A claim is a variable read, so it is asked every frame and a panel takes
  // the prompt down in the frame it opens, not on the next poll.
  sp.on('update', guard('crosshair', () => {
    if (lookingSig && anyClaim()) { drawPrompt(null); }
    const now = Date.now();
    if (now - nearAt < NEAR_EVERY) { return; }
    nearAt = now;

    const near = nearList();
    if (!near) { lookingAt = ''; drawPrompt(null); return; }

    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { lookingAt = ''; drawPrompt(null); return; }

    let hex = '';
    // Dynamic references have different local and server IDs (#1275).
    try {
      const convert = globalThis.thornswoodSocialServerId;
      const serverId = typeof convert === 'function' ? convert(ref.getFormID() >>> 0) : 0;
      if (serverId) { hex = (serverId >>> 0).toString(16); }
    } catch (e) { hex = ''; }
    if (!hex) { lookingAt = ''; drawPrompt(null); return; }

    const row = Object.prototype.hasOwnProperty.call(near, hex) ? near[hex] : null;
    if (!row) { lookingAt = ''; drawPrompt(null); return; }

    let camera = -1;
    try { camera = Number(sp.Game.getCameraState()); } catch (e) { camera = -1; }
    if (!Number.isFinite(camera)) { camera = -1; }
    // Both third-person states describe the same capture in #4584.
    if (camera === 8) { camera = 9; }
    if (hex !== lookingAt || camera !== lookingCamera) {
      lookingAt = hex;
      lookingCamera = camera;
      say('looking at ' + row.n + ' (' + hex + ')' + gamePromptSaid(ref, camera));
    }
    const cover = lookCoveredBy();
    if (cover !== lookCover) {
      if (cover) { say('look prompt down while ' + cover + ' is open'); }
      lookCover = cover;
    }
    lookingDown = !!row.dn;
    lookingRob = robReach(ref, lookingDown);
    drawPrompt(cover ? null : (lookingRob ? Object.assign({}, row, { rb: 1 }) : row));
  }));

  // Whether the last poll found the person under the crosshair robbable (#8599).
  let lookingRob = false;
  // Whether the near list says that person is down (#9546).
  let lookingDown = false;
  // The person a Rob press asked for, activated in the next update.
  let robAsked = '';
  // Whether they were down when it was pressed (#9546).
  let robAskedDown = false;
  globalThis.__thornswoodRobKeys = true;

  /*
    ROB (#8599). Patrick: robbery is called Rob, it is on this panel when you
    look at another person, and Skyrim's own Pickpocket prompt goes (the
    fork's PickpocketPrompt now gives no actor that line). The panel offers
    it on the people the near list names, while you sneak within the reach
    the server holds a robbery to (MpActor::MayPickpocket: 256 units, the
    same cell). The press activates them, which the client sends to the
    server as an activation, and the server measures all of it again before
    it opens their pack in Skyrim's steal window. A press that comes too late
    opens nothing.
  */
  /*
    A PERSON WHO IS DOWN (#9546). Patrick, 20 Dec 2026: "Anyone can open
    their pack". While the near list marks them down (dn), the same key
    reads Open their pack, for anybody within the same reach, with no sneak
    and no rob unlock; the server opens the pack plain, not in the steal
    window (MpActor::MaySearchDowned).
  */
  const ROB_REACH = 256;
  function robReach(ref, downed) {
    const unlocks=globalThis.thornswoodPaidUnlocks;
    if (!downed && unlocks && !unlocks.rob) return false;
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc || !ref) { return false; }
    try {
      if (!downed && !pc.isSneaking()) { return false; }
      if (pc.getParentCell() && ref.getParentCell() &&
          pc.getParentCell().getFormID() !== ref.getParentCell().getFormID()) { return false; }
      const dx = pc.getPositionX() - ref.getPositionX();
      const dy = pc.getPositionY() - ref.getPositionY();
      const dz = pc.getPositionZ() - ref.getPositionZ();
      return dx * dx + dy * dy + dz * dz <= ROB_REACH * ROB_REACH;
    } catch (e) { return false; }
  }

  /* E while the panel offers Rob. Answers whether it was used, so an E on
     anybody else goes on to the driver or the trader. Nothing is called on
     the game here: the activation goes out in the next update. */
  function robPress(e) {
    if (!e || !lookingAt || !lookingRob) { return false; }
    if (!lookMatches('Rob',e)) { return false; }
    if (claims.chat) { return false; }
    if (busyMenuOpenNow()) { return false; }
    robAsked = lookingAt;
    robAskedDown = lookingDown;
    return true;
  }

  sp.on('update', guard('rob', () => {
    if (!robAsked) { return; }
    const want = robAsked;
    const wantDown = robAskedDown;
    robAsked = '';
    robAskedDown = false;
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    let hex = '';
    try {
      const convert = globalThis.thornswoodSocialServerId;
      const serverId = ref && typeof convert === 'function' ? convert(ref.getFormID() >>> 0) : 0;
      if (serverId) { hex = (serverId >>> 0).toString(16); }
    } catch (e) { hex = ''; }
    if (hex !== want || !robReach(ref, wantDown)) { say('rob on ' + want + ': no longer in reach, nothing sent'); return; }
    try {
      const request = globalThis.__thornswoodRequestRobbery;
      if (typeof request === 'function') {
        if (!request(ref.getFormID() >>> 0)) return;
      } else {
        // An older engine can still perform the explicit action by activation.
        ref.activate(sp.Game.getPlayer(), false);
      }
      say((wantDown ? 'open the pack of ' : 'rob on ') + want + ': asked the server');
    } catch (e) { log('rob: could not activate', want + ':', e); }
  }));

  /*
    One of Skyrim's menus takes the prompt down the moment it opens, rather
    than on the next poll, and the menu memory busyMenuOpen keeps for a
    quarter of a second is let go of, so a "no menu" read just before the
    menu opened cannot put the prompt back over it. Closing lets go of it
    too, so the prompt is back on the next poll.
  */
  sp.on('menuOpen', guard('look menu', (e) => {
    if (KEYBOARD_MENUS.indexOf(String((e && e.name) || '')) === -1) { return; }
    menuCachedAt = 0;
    drawPrompt(null);
  }));
  sp.on('menuClose', guard('look menu closed', (e) => {
    if (KEYBOARD_MENUS.indexOf(String((e && e.name) || '')) === -1) { return; }
    menuCachedAt = 0;
  }));

  /*
    The four keys, and they only mean anything while somebody is under the
    crosshair.

    That is what makes them safe to put on letters. G, H and B do nothing in
    this game on their own, and even if a mod took one of them the prompt is
    the only thing that arms these: with nobody in front of you the key falls
    through to whatever else wants it.

    Each has a key of its own on Settings (LOOK_ACTIONS), and none of them
    opens a panel.
  */
  function lookVerb(cmd) {
    if (!lookingAt) { return false; }
    const line = '/' + cmd + ' ' + lookingAt;
    if (!T.ready) { note('The social connection is loading. Try again in a moment.'); return true; }
    // These are deliberate actions: say marks the line as a key press, and
    // with no quiet the chat says when it is queued offline (#2732).
    const sent = T.js('(function(){try{if(window.thornswoodNet&&window.thornswoodNet.say){' +
      'window.thornswoodNet.say(' + JSON.stringify(line) + ');return;}}catch(e){}' +
      'try{window.skyrimPlatform.sendMessage("thornswood-front","social:unavailable");}catch(e){}})();');
    if (!sent) { note('Could not send the social request. Try again in a moment.'); }
    say(cmd + ' on ' + lookingAt);
    return true;
  }

  /*
    Let the person under the crosshair sleep in the building you hold, or end
    their night (#1603). Only while the prompt offers it, which is the server
    saying so on the near list, and the server measures all of it again when
    the line arrives. Answers whether it was used, so the key falls through
    when it was not.
  */
  /*
    Hand the person under the crosshair the letters you carry for them
    (#1595). Only while the prompt offers it, which is the server's near list
    saying you carry one for them, and deliver measures the name, the reach
    and the cell again when the line arrives. Answers whether it was used,
    so an E on anybody else goes on to the board, the driver or the trader.
  */
  function deliverPress(e) {
    if (!e || !lookingAt) { return false; }
    if (!lookMatches('Letter',e)) { return false; }
    if (claims.chat) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !row.d) { return false; }
    return lookVerb('deliver');
  }

  function sleepPress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !row.s) { return false; }
    return lookVerb('sleephere');
  }

  /* The person under the crosshair, as the menu's pages take them, or null. */
  function personInFront() {
    const near = lookingAt ? nearList() : null;
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    return row ? { id: lookingAt, name: String(row.n || ''), halves: Array.isArray(row.a) ? row.a : [] } : null;
  }
  /* The menu opens on a page about somebody: the person under the crosshair, and that page's tab. */
  function openOn(who, tab) {
    T.js('if(window.thornswoodMenu)window.thornswoodMenu.inFront(' + JSON.stringify(who) + ',' + JSON.stringify(tab) + ');');
  }

  /*
    Take the person under the crosshair on as an apprentice (#1634). Only
    while the prompt offers it, which is the server's near list naming the
    halves this Master could take them on in. Nothing is sent from here:
    the Esc menu opens on Masters and apprentices with that person and a
    Take on for each half, and its button sends the line, so the choice of
    half is made before the offer goes. The server asks every rule again
    when it arrives. Answers whether it was used.
  */
  function apprenticePress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (T.hasFocus('skills')) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !Array.isArray(row.a) || !row.a.length) { return false; }
    const who = { id: lookingAt, name: String(row.n || ''), halves: row.a };
    openOn(who, 'skill-apprentice');
    say('take on as apprentice: ' + lookingAt);
    return true;
  }

  /*
    Offer to dye the hair of the person under the crosshair (#2675). Only
    while the prompt offers it: the server's near list saying you carry a
    dye. Nothing is sent from here: the Esc menu opens on Hair dye with that
    person, and its Offer to dye sends the line once the dye is chosen. The
    server checks it all again. Answers whether it was used.
  */
  function hairDyePress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (T.hasFocus('skills')) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !row.hd) { return false; }
    const who = { id: lookingAt, name: String(row.n || '') };
    openOn(who, 'skill-hairdye');
    say('dye their hair: ' + lookingAt);
    return true;
  }

  /*
    Write a contract with the person under the crosshair, or read the one
    they wrote you (#4561). Only while the prompt offers it: somebody there.
    Nothing is sent from here: the menu opens on Contracts with that person,
    and its Sign and give button sends the line, so the terms are written
    before anything goes. The server asks every rule again when it arrives,
    the reach among them. Answers whether it was used.
  */
  function contractPress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (T.hasFocus('skills')) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row) { return false; }
    const who = { id: lookingAt, name: String(row.n || '') };
    openOn(who, 'skill-contracts');
    say('contract with: ' + lookingAt);
    return true;
  }

  /*
    Tend the wounds of the person under the crosshair (#1383). Only while the
    prompt offers it, which is the server's near list saying they have a
    wound somebody could tend. It sends /treat with their form id, and the
    server answers with the treatment panel for them (game/ui/thornswood-treat.js),
    measuring the reach again. Answers whether it was used, so X falls
    through when it was not.
  */
  function treatPress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !row.t) { return false; }
    return lookVerb('treat');
  }

  /*
    Cuff the person under the crosshair, or uncuff them (#10365): one key,
    and it does what the prompt says. Only while the prompt offers it: the
    server's near list saying they are in cuffs and you are a guard (cf), or
    that you are a guard who can cuff them here with a pair in the pack (cu).
    It sends /uncuff or /cuff with their form id, and the server asks every
    rule again, the reach among them. Answers whether it was used.
  */
  function cuffsPress() {
    if (!lookingAt) { return false; }
    if (claims.chat) { return false; }
    if (busyMenuOpenNow()) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || !(row.cf || row.cu)) { return false; }
    return lookVerb(row.cf ? 'uncuff' : 'cuff');
  }

  /*
    P on somebody who is not in your party asks them in (#1629), the way Y
    sends /friend: the prompt says "Invite to party" for exactly them, from
    the near list's y flag. On a party member there is no such row, and the
    key does nothing. Nobody types /party any more (Patrick, 4 Oct: buttons,
    not commands); this and Party in the Esc menu are what send it, and the
    server checks the ask again when it arrives.

    No menu check here: lookActionPress has made it.
  */
  function partyPress() {
    if (!lookingAt) { return false; }
    const near = nearList();
    const row = (near && Object.prototype.hasOwnProperty.call(near, lookingAt)) ? near[lookingAt] : null;
    if (!row || row.y) { return false; }
    return lookVerb('party');
  }

  /*
    ------------------------------------------ a key mold, into a door's lock

    Patrick, 24 September, in order: "you should press e on a un molded door
    to fill the mold", then "not type" /mold, then "actually can we make it a
    different key that is unused in tis scenario and include a prompt when
    loooking at a door to press that key to set a mold".

    So while somebody carrying a Key Mold looks at a door, one line under the
    crosshair names the key, and the key sends /moldhere with that door's form
    id. The server decides everything else: that it is a door of a building,
    that they are standing at it, and every rule /mold keeps. The id is a
    hint and nothing more. The server's own distance check is what makes it
    safe, so nothing here is the gate.

    ONLY WITH THE PLUGIN THAT HAS BLANKS. The blank key mold's recipe is
    0x15496 in Thornswood-Content.esp. The live build has that file from the
    Nexus collection, which does not carry the record yet; a dev release has
    carried our own copy since #251. A build without the record has no blank
    to press, so on it nothing is drawn and nothing is sent. It is
    asked once, when the world is up, and remembered, because a plugin does
    not gain a record while the game runs. What is kept is the Key Mold's
    runtime id and not the form, for the reason under THE IDS, RESOLVED ONCE.

    ONLY FOR A BLANK (#529). Which door a mold is for is the name on it, and
    getItemCount counts the record, so a stamped mold and a blank look the
    same through it, and every holder saw the line at every door. The name
    reaches the game as TextDisplayData on the item, the same place
    skymp5-client reads it back from (sync/inventory.ts in the fork), so the
    named molds are counted out of getExtraContainerChanges and taken off.
    If that cannot be read, nothing is taken off: the line shows as it did,
    and the server still refuses a stamped mold on the press.

    ON THE CROSSHAIR POLL'S BEAT, a third of a second, never every frame. On a
    build without the recipe that is one comparison and no call into the game.
    With it, one call for the crosshair and two to ask whether it is a door;
    only for a door are the menus and the pack asked.

    NEVER OVER A MENU, and never while the chat or a panel holds the
    keyboard. The key reaches this file even while somebody is typing, and a
    u typed into the chat has to stay a letter. The menus are asked fresh
    rather than out of busyMenuOpen's quarter second memory, because a
    remembered "no menu" from just before the inventory opened would put the
    line back over it; that walk only happens while a door is under the
    crosshair. And a menu opening takes the line down at once, below, rather
    than on the next look.
  */
  const MOLD_EVERY = 320;
  const MOLD_FILE = 'Thornswood-Content.esp';
  const MOLD_RECIPE = 0x15496;   // COBJ ThornswoodRecipeKeyMold, the blank's recipe
  const MOLD_ITEM = 0x15495;     // MISC, the Key Mold itself
  const DOOR_TYPE = 29;          // a DOOR base, the same test the activate handler makes
  let moldAt = 0;
  let moldBase = -1;       // -1 not asked yet, 0 not in this build, else the Key Mold's runtime id
  let moldDoor = '';       // the door the line is up for, its form id in hex
  let moldShown = false;
  let moldSentFor = '';
  let moldSentAt = 0;

  /** Whether this build has blank molds, found out once the world is up. */
  function moldReady() {
    if (moldBase >= 0) { return moldBase > 0; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return false; }
    try {
      const recipe = sp.Game.getFormFromFile(MOLD_RECIPE, MOLD_FILE);
      const item = recipe ? sp.Game.getFormFromFile(MOLD_ITEM, MOLD_FILE) : null;
      moldBase = item ? (item.getFormID() || 0) : 0;
    } catch (e) {
      // Not remembered. A throw is not an answer, so it is asked again.
      return false;
    }
    log(moldBase ? 'key molds: this build has blanks, so ' + MOLD_NAME + ' presses one into a door'
                 : 'key molds: no blank key mold recipe in ' + MOLD_FILE + ', so no prompt and no key');
    return moldBase > 0;
  }

  /*
    How many of the Key Molds carried have a name, which is a door's. 0 when
    it cannot tell. base is the Key Mold's runtime id when the caller has its
    own (the lock key at a forge, #1637), and moldBase otherwise.
  */
  function stampedMolds(pc, base) {
    const want = base || moldBase;
    let named = 0;
    try {
      const changes = sp.getExtraContainerChanges(pc.getFormID()) || [];
      for (let i = 0; i < changes.length; i++) {
        if (!changes[i] || changes[i].baseId !== want) { continue; }
        const lists = changes[i].extendDataList || [];
        for (let j = 0; j < lists.length; j++) {
          let n = 1, name = false;
          (lists[j] || []).forEach(function (x) {
            if (!x) { return; }
            if (x.type === 'Count') { n = Number(x.count) || 1; }
            if (x.type === 'TextDisplayData' && x.name) { name = true; }
          });
          if (name) { named += n; }
        }
      }
    } catch (e) { named = 0; }
    return named;
  }

  /** The door under the crosshair, in hex, while a blank Key Mold could go into it. '' otherwise. */
  function moldDoorNow() {
    if (!moldReady()) { return ''; }
    if (anyClaim()) { return ''; }
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { return ''; }
    let door = false;
    try {
      const b = ref.getBaseObject();
      door = !!b && b.getType() === DOOR_TYPE;
    } catch (e) { door = false; }
    if (!door) { return ''; }
    if (busyMenuOpenNow()) { return ''; }
    let carried = 0;
    let pc = null;
    try {
      pc = sp.Game.getPlayer();
      const mold = sp.Game.getFormEx(moldBase);
      carried = (pc && mold) ? pc.getItemCount(mold) : 0;
    } catch (e) { carried = 0; }
    if (!(carried > 0)) { return ''; }
    if (!(carried - stampedMolds(pc) > 0)) { return ''; }
    let hex = '';
    try { hex = (ref.getFormID() >>> 0).toString(16); } catch (e) { hex = ''; }
    return hex;
  }

  /*
    Under the crosshair and centred, in the K panel's colours. Not right of
    centre where the look prompt sits: for a door that is where Skyrim draws
    its own "Open", and a line over it would hide the one the person needs.
    Beneath our panels, which stand at 2147483000, so one opened while the
    line is up covers it for the moment before the next look takes it down.
  */
  const MOLD_CSS =
    '--u:var(--hud,min(calc(100vw / 1920),calc(100vh / 1080)));position:fixed;left:50%;top:62%;transform:translateX(-50%);z-index:2147482900;' +
    'pointer-events:none;white-space:nowrap;' +
    'font-family:var(--head,Georgia,serif);font-size:max(12px,calc(19 * var(--u) + var(--size,15px) - 15px));letter-spacing:.03em;' +
    'color:var(--text,#d9cfb4);background:var(--win,rgba(11,10,8,.72));border:calc(1 * var(--u)) solid var(--edge,rgba(198,170,109,.42));' +
    'border-radius:calc(7 * var(--u));padding:calc(8 * var(--u)) calc(16 * var(--u)) calc(9 * var(--u));text-shadow:0 2px 4px rgba(0,0,0,.95)';

  /** The line up or down. Only remembered once the page has taken it. */
  function drawMold(on) {
    on = !!on && lookActionShown('Mold');
    if (on === moldShown) { return; }
    if (!on) {
      if (T.js('try{var d=document.getElementById("ts-mold");if(d){d.style.display="none";}}catch(e){}')) {
        moldShown = false;
      }
      return;
    }
    const html =
      '<span style="display:inline-block;min-width:calc(26 * var(--u));text-align:center;margin-right:calc(12 * var(--u));' +
      'padding:calc(1 * var(--u)) calc(7 * var(--u));border:calc(1 * var(--u)) solid var(--btnline,rgba(233,209,155,.55));border-bottom-width:calc(2 * var(--u));' +
      'border-radius:calc(3 * var(--u));background:var(--btn,rgba(0,0,0,.35));color:var(--acc,#e9d19b)">' + escapeHtml(lookKey('Mold')) + '</span>' +
      'Press your key mold into this lock';
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-mold");' +
             'if(!d){d=document.createElement("div");d.id="ts-mold";' +
             'd.style.cssText=' + JSON.stringify(MOLD_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      moldShown = true;
    }
  }

  /*
    One look: the line up for a door a mold could go into, down for anything
    else. While the page is not ready there is nothing to draw on, and a page
    that reloaded has lost the line with everything else, so it is forgotten
    and drawn again once the page is back.
  */
  function moldLook() {
    if (!T.ready) { moldShown = false; moldDoor = ''; return; }
    const hex = moldDoorNow();
    if (hex && hex !== moldDoor) { say('a key mold could go into door ' + hex); }
    moldDoor = hex;
    drawMold(!!hex);
  }

  /*
    The key. Asked again at the moment it goes down rather than read off the
    last look, so the id sent is the door under the crosshair at the press.
    Answers whether it was used, so the key falls through when it was not.
    One line per door per second and a half, so pressing twice in a breath
    is not two refusals in the chat.
  */
  function moldPress() {
    if (!T.ready) { return false; }
    const hex = moldDoorNow();
    moldDoor = hex;
    drawMold(!!hex);
    if (!hex) { return false; }
    const now = Date.now();
    if (hex === moldSentFor && now - moldSentAt < 1500) { return true; }
    moldSentFor = hex;
    moldSentAt = now;
    tellServer('/moldhere ' + hex);
    say('pressed a key mold into door ' + hex);
    return true;
  }

  sp.on('update', guard('mold', () => {
    const now = Date.now();
    if (now - moldAt < MOLD_EVERY) { return; }
    moldAt = now;
    moldLook();
  }));

  // A menu that takes the keyboard takes the line down the moment it opens.
  sp.on('menuOpen', guard('mold menu', (e) => {
    if (!moldShown) { return; }
    if (KEYBOARD_MENUS.indexOf(String((e && e.name) || '')) === -1) { return; }
    moldDoor = '';
    drawMold(false);
  }));

  /*
    ------------------------------------- the lock key: a door, a forge (#1637)

    Patrick, 4 October: no chat commands for anything people do, only
    buttons and GUI. The lock key (X unless LockKey moved it) used to send
    /lock at whatever door was opened last, and claiming, unlocking and
    cutting a key were typed. Now it does what one line under the crosshair
    says, and only while that line is up:

      a door of the building you just     Claim when nobody holds it, Lock or
      opened                              Unlock when it is yours. The
                                          suggested answer on #1637: one key,
                                          and the line says which it will do.
      a forge, carrying a key mold that   Cut a key.
      has been pressed into a door
      a crop (#1636)                      What is in the ground and whose farm
                                          it is, E's Sow a Cabbage when the
                                          press would sow it, and Claim this
                                          farm when the key would claim it.

    THE DOOR'S WORD IS THE SERVER'S. Which building a door belongs to, who
    holds it and whether it is locked are all in the register, so the server
    writes thornswoodDoorLine on every door of a building somebody opens and
    after every press (doorLine in the property block): the word, the name,
    and that building's doors by form id. The line is up while one of those
    doors is under the crosshair, either half of a front door, for as long as
    the server still takes it as the door just opened.

    THE FORGE IS KNOWN BY ITS BASE, the six forges of the bench table in the
    gamemode (BENCH_BY_BASE rows for CraftingSmithingForge), resolved by file
    and local id like the drivers below, and held to that table by
    tests/test-1637-door-gui.js. The mold is a Key Mold with a door's name on
    it, counted the way the mold key counts them.

    A CROP ASKS (#1636). A plot's state is on the plot, where nobody's client
    can read it, and whose farm it is is in the claims file. So a crop that
    stays under the crosshair for a second look sends /plot and its id, and
    the server writes the answer on thornswoodPlotLine (plotLine in the
    farming block) for this person alone. Asked again every PLOT_ASK_MS while
    it is looked at, so the minutes move, and never for a crop only swept
    past. The crops are known by base, every base CROPS answers in the
    gamemode, held to that table by tests/test-1636-farm-gui.js.

    The key sends /claim, /lock, /unlock or /key with the id under the
    crosshair. Those are the lines the server always answered, nobody is told
    to type them, and the server checks everything again: the door just
    opened, the holder, the smith, the forge, the mold and the ingot, and at
    a plot the class, the reach and whose ground it is.

    Never over a menu or while the chat has the keyboard, on the crosshair
    poll's beat, and down the moment a menu takes the keyboard, for the
    reasons the mold line gives.
  */
  const LOCK_EVERY = 320;
  const CONTAINER_TYPE = 28;     // a CONT base: a chest, a barrel, a sack, a wardrobe (#7471)
  // The mold line's look, a line lower, so the two never sit on each other:
  // a holder carrying a blank who looks at their own door has both.
  const LOCK_CSS =
    '--u:var(--hud,min(calc(100vw / 1920),calc(100vh / 1080)));position:fixed;left:50%;top:67%;transform:translateX(-50%);z-index:2147482900;' +
    'pointer-events:none;white-space:nowrap;' +
    'font-family:var(--head,Georgia,serif);font-size:max(12px,calc(19 * var(--u) + var(--size,15px) - 15px));letter-spacing:.03em;' +
    'color:var(--text,#d9cfb4);background:var(--win,rgba(11,10,8,.72));border:calc(1 * var(--u)) solid var(--edge,rgba(198,170,109,.42));' +
    'border-radius:calc(7 * var(--u));padding:calc(8 * var(--u)) calc(16 * var(--u)) calc(9 * var(--u));text-shadow:0 2px 4px rgba(0,0,0,.95)';
  const FORGE_BASES = [
    ['Skyrim.esm', 0x1a2ad], ['Skyrim.esm', 0xbf9e1], ['Skyrim.esm', 0xcae0b],
    ['Dragonborn.esm', 0x2b074], ['Dragonborn.esm', 0x3cf6e]
  ];
  const CROP_BASES = [
    ['Skyrim.esm', 0xbcf48], ['Skyrim.esm', 0xbb952], ['Skyrim.esm', 0xbcf47],
    ['Skyrim.esm', 0xbe3e6], ['Skyrim.esm', 0xbb953], ['Dragonborn.esm', 0x206e8],
    ["JK's Whiterun's Outskirts.esp", 0x1503ff],
    ["JK's Whiterun's Outskirts.esp", 0x18d5d7], ["JK's Whiterun's Outskirts.esp", 0x141081],
    ["JK's Whiterun's Outskirts.esp", 0x141088],
    // The HearthFires garden planters, plots since #3141.
    ['HearthFires.esm', 0x1045e], ['HearthFires.esm', 0x1045f], ['HearthFires.esm', 0x10460],
    ['HearthFires.esm', 0x110b9], ['HearthFires.esm', 0x110ba], ['HearthFires.esm', 0x110cd]
  ];
  /*
    A MARKET STALL (#3160). Stalls are fixed market stalls (Patrick, 22 Oct
    2026), and a stall's counter is a static, which the crosshair never
    names. So the line goes up by where somebody stands: within a stall's
    reach of the point in front of its counter, in its world or cell, with
    nothing else of the lock key's under the crosshair, the line says Market
    stall, and the lock key sends /stall open and the stall's id. The server
    checks again that they stand there, and its panel does the rest
    (game/ui/thornswood-stall.js).
  */
  let stallWorlds = null;  // null not resolved yet, else { stall id: runtime world or cell id }
  /*
    A FISH TRAP AT A WATER (#4655). Which water a trap may go in, and whether
    this person has one there, is the server's, so the line is the one it
    writes for the water somebody just pressed E on (thornswoodWaterLine,
    waterLine in the scripted activators), the way a door's line is written
    for the door just opened. It is drawn while that water stays under the
    crosshair, and the lock key sends /trap with its id.
  */
  const WATER_LINE_MS = 60000;   // a water's line older than this is not drawn
  const PLOT_ASK_MS = 10000;     // asked again this often while one crop is looked at
  const PLOT_LINE_MS = 30000;    // an answer older than this is not drawn
  let lockAt = 0;
  let lockShown = '';      // what the line says while it is up, '' while it is down
  let lockSentFor = '';
  let lockSentAt = 0;
  let forgeIds = null;     // null not found yet, else { runtime id: true }
  let cropIds = null;
  let keyMoldId = -1;      // -1 not asked yet, 0 not in this build, else the Key Mold's runtime id
  let plotLookHex = '';    // the crop under the crosshair at the last look
  let plotAskedFor = '';
  let plotAskedAt = 0;

  /* A list of bases by file and local id as runtime ids, or null until the world answers for any. */
  function basesOf(list) {
    const out = {};
    let found = 0;
    for (let i = 0; i < list.length; i++) {
      try {
        const form = sp.Game.getFormFromFile(list[i][1], list[i][0]);
        const id = form ? (form.getFormID() >>> 0) : 0;
        if (id) { out[id] = true; found++; }
      } catch (err) { }
    }
    return found ? { ids: out, found: found } : null;
  }

  // Remembered once the world answers for any of them; asked again until then.
  function forgeIdSet() {
    if (forgeIds) { return forgeIds; }
    const got = basesOf(FORGE_BASES);
    if (!got) { return {}; }
    forgeIds = got.ids;
    say('forges for the lock key: ' + got.found + ' of ' + FORGE_BASES.length + ' bases found');
    return forgeIds;
  }

  function cropIdSet() {
    if (cropIds) { return cropIds; }
    const got = basesOf(CROP_BASES);
    if (!got) { return {}; }
    cropIds = got.ids;
    say('crops for the line at a plot: ' + got.found + ' of ' + CROP_BASES.length + ' bases found');
    return cropIds;
  }

  /** The server's answer for this crop, while it is new enough to draw. */
  function plotLineNow(hex) {
    let v = null;
    try { v = globalThis.thornswoodPlotLine; } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || v.hex !== hex) { return null; }
    if (Date.now() - (Number(v.seen) || 0) > PLOT_LINE_MS) { return null; }
    return v;
  }

  /*
    Ask the server about the crop under the crosshair: on the second look at
    the same one, so a crop swept past is never asked about, and then every
    PLOT_ASK_MS for as long as it stays there.
  */
  function askPlot(hex) {
    const t = Date.now();
    if (hex !== plotLookHex) { plotLookHex = hex; return; }
    const v = plotLineNow(hex);
    if (v && t - (Number(v.seen) || 0) < PLOT_ASK_MS) { return; }
    if (hex === plotAskedFor && t - plotAskedAt < PLOT_ASK_MS) { return; }
    plotAskedFor = hex;
    plotAskedAt = t;
    tellServer('/plot ' + hex);
  }

  function keyMoldNow() {
    if (keyMoldId >= 0) { return keyMoldId; }
    try {
      if (!sp.Game.getPlayer()) { return 0; }
      const item = sp.Game.getFormFromFile(MOLD_ITEM, MOLD_FILE);
      keyMoldId = item ? (item.getFormID() >>> 0) : 0;
    } catch (e) {
      // Not remembered. A throw is not an answer, so it is asked again.
      return 0;
    }
    return keyMoldId;
  }

  /** The server's line for the water just pressed, while it is new enough and that water is under the crosshair. */
  function waterLineNow(hex) {
    let v = null;
    try { v = globalThis.thornswoodWaterLine; } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || v.hex !== hex) { return null; }
    if (Date.now() - (Number(v.seen) || 0) > WATER_LINE_MS) { return null; }
    if (!v.w && !v.t) { return null; }
    return v;
  }

  /** The line the server wrote for the door just opened, while it still counts. */
  function doorLineNow() {
    let v = null;
    try { v = globalThis.thornswoodDoorLine; } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || !v.x || !Array.isArray(v.d)) { return null; }
    if (Date.now() - (Number(v.seen) || 0) > (Number(v.left) || 0)) { return null; }
    return v;
  }

  const LOCK_WORDS = { claim: 'Claim ', lock: 'Lock ', unlock: 'Unlock ' };

  /** The lock key's line at a stall: what stallAt finds, with no menu over it. */
  function stallNow() {
    const s = stallAt();
    if (!s || busyMenuOpenNow()) { return null; }
    return { hex: s, verb: 'stall open', words: 'Market stall' };
  }

  /** The id of the stall somebody is standing at, by STALL_SPOTS, or ''. */
  function stallAt() {
    const STALL_SPOTS = clientTable('STALL_SPOTS');
    if (!STALL_SPOTS.length) { return ''; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return ''; }
    if (!stallWorlds) {
      const got = {};
      let found = 0;
      for (let i = 0; i < STALL_SPOTS.length; i++) {
        try {
          const f = sp.Game.getFormFromFile(STALL_SPOTS[i][1], STALL_SPOTS[i][2]);
          const id = f ? (f.getFormID() >>> 0) : 0;
          if (id) { got[STALL_SPOTS[i][0]] = id; found++; }
        } catch (e) { }
      }
      if (!found) { return ''; }
      stallWorlds = got;
      say('market stalls for the lock key: ' + found + ' of ' + STALL_SPOTS.length + ' found');
    }
    let where = 0, x = 0, y = 0, z = 0;
    try {
      const w = pc.getWorldSpace();
      const c = pc.getParentCell();
      where = w ? (w.getFormID() >>> 0) : (c ? (c.getFormID() >>> 0) : 0);
      x = pc.getPositionX(); y = pc.getPositionY(); z = pc.getPositionZ();
    } catch (e) { return ''; }
    if (!where) { return ''; }
    // Two stalls side by side reach over each other: the nearer one is the one at hand.
    let best = '', bestD = Infinity;
    for (let i = 0; i < STALL_SPOTS.length; i++) {
      const s = STALL_SPOTS[i];
      if (stallWorlds[s[0]] !== where) { continue; }
      const dx = x - s[3], dy = y - s[4], dz = z - s[5];
      const d = dx * dx + dy * dy + dz * dz;
      if (d <= s[6] * s[6] && d < bestD) { best = s[0]; bestD = d; }
    }
    return best;
  }

  /** What the lock key would do right now: { hex, verb, words }, or null. */
  function lockKeyNow() {
    if (anyClaim()) { return null; }
    return lockKeyRef() || stallNow();
  }

  /** What the lock key would do at what is under the crosshair: a door, a crop, a water or a forge. */
  function lockKeyRef() {
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { return null; }
    let type = 0, baseId = 0, hex = '';
    try {
      const b = ref.getBaseObject();
      type = b ? b.getType() : 0;
      baseId = b ? (b.getFormID() >>> 0) : 0;
      hex = (ref.getFormID() >>> 0).toString(16);
    } catch (e) { return null; }
    if (type === DOOR_TYPE) {
      const v = doorLineNow();
      if (!v || v.d.indexOf(hex) === -1 ||
          !Object.prototype.hasOwnProperty.call(LOCK_WORDS, v.x)) { return null; }
      if (busyMenuOpenNow()) { return null; }
      return { hex: hex, verb: v.x, words: LOCK_WORDS[v.x] + String(v.n || 'this building') };
    }
    if (baseId && cropIdSet()[baseId]) {
      if (busyMenuOpenNow()) { return null; }
      const p = plotLineNow(hex);
      return { hex: hex, plot: true, verb: p && p.x ? 'claim' : '', words: p ? p.x : '',
               info: p ? p.t : '', e: p ? p.e : '' };
    }
    const water = waterLineNow(hex);
    if (water) {
      if (busyMenuOpenNow()) { return null; }
      return { hex: hex, verb: water.x === 'trap' ? 'trap' : '', words: water.w, info: water.t };
    }
    // Storage (#7471): the server's line for the container under the crosshair.
    if (type === CONTAINER_TYPE) {
      const st = storageLineNow(hex);
      if (!st || (!st.x && !st.t) || busyMenuOpenNow()) { return null; }
      // The verb is the server's: claim, or lock and unlock for its holder (#9062).
      return { hex: hex, verb: st.x ? 'storage ' + (st.v || 'claim') : '', words: st.x, info: st.t };
    }
    if (!baseId || !forgeIdSet()[baseId]) { return null; }
    const mold = keyMoldNow();
    if (!mold) { return null; }
    if (busyMenuOpenNow()) { return null; }
    let pc = null, carried = 0;
    try {
      pc = sp.Game.getPlayer();
      const form = sp.Game.getFormEx(mold);
      carried = (pc && form) ? pc.getItemCount(form) : 0;
    } catch (e) { carried = 0; }
    if (!(carried > 0) || !(stampedMolds(pc, mold) > 0)) { return null; }
    // And the mold key's row for the master key, cut again from the same mold
    // for two iron ingots (#2254). See masterPress.
    return { hex: hex, verb: 'key', words: 'Cut a key from your key mold',
             master: 'Cut a master key from your key mold, 2 iron ingots' };
  }

  function plainWords(text) { return String(text || '').replace(/[<>&"]/g, ''); }
  function lockRow(key, words) {
    return '<div style="margin-top:calc(2 * var(--u))"><span style="display:inline-block;min-width:calc(26 * var(--u));' +
      'text-align:center;margin-right:calc(12 * var(--u));padding:calc(1 * var(--u)) calc(7 * var(--u));border:calc(1 * var(--u)) solid var(--btnline,rgba(233,209,155,.55));' +
      'border-bottom-width:calc(2 * var(--u));border-radius:calc(3 * var(--u));background:var(--btn,rgba(0,0,0,.35));color:var(--acc,#e9d19b)">' +
      key + '</span>' + plainWords(words) + '</div>';
  }

  /*
    The line up with what lockKeyNow found, or down for nothing: at a plot
    the server's words first and then a row for each key that does
    something there, E before the lock key; at a door or a forge the lock
    key's row alone. Only remembered once the page has taken it.
  */
  function drawLock(now) {
    const info = now && now.info ? plainWords(now.info) : '';
    const rows = [];
    if (now && now.e) { rows.push(lockRow('E', now.e)); }
    if (now && now.words) { rows.push(lockRow(LOCK_NAME, now.words)); }
    if (now && now.master) { rows.push(lockRow(MOLD_NAME, now.master)); }
    const html = (info ? '<div style="font-size:max(12px,calc(16 * var(--u)));color:var(--dim,#c9b99a);margin-bottom:calc(3 * var(--u))">' + info + '</div>' : '') +
                 rows.join('');
    if (html === lockShown) { return; }
    if (!html) {
      if (T.js('try{var d=document.getElementById("ts-lock");if(d){d.style.display="none";}}catch(e){}')) {
        lockShown = '';
      }
      return;
    }
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-lock");' +
             'if(!d){d=document.createElement("div");d.id="ts-lock";' +
             'd.style.cssText=' + JSON.stringify(LOCK_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      lockShown = html;
    }
  }

  function lockLook() {
    if (!T.ready) { lockShown = ''; return; }
    const now = lockKeyNow();
    if (now && now.plot) { askPlot(now.hex); } else { plotLookHex = ''; }
    if (!now) { askDoor(doorLookedAt()); } else { doorLookHex = ''; }
    askStorage(storageLookedAt());
    drawLock(now);
  }

  /*
    STORAGE (#7471). Whether a container may be claimed, and whose it is,
    is the server's, so a container that stays under the crosshair for a
    second look sends /storagelook and its id, and again every
    STORAGE_ASK_MS while it stays there, the way a door and a crop ask. The
    server writes thornswoodStorageLine for this person alone (storageLine
    in the property block): what it is, and Claim this as your storage when
    the lock key would claim it, which sends /storage claim and the id. A
    container swept past is never asked about.
  */
  const STORAGE_ASK_MS = 15000;
  const STORAGE_LINE_MS = 30000;   // an answer older than this is not drawn
  let storageLookHex = '';
  let storageAskedFor = '';
  let storageAskedAt = 0;

  /** The server's line for this container, while it is new enough to draw. */
  function storageLineNow(hex) {
    let v = null;
    try { v = globalThis.thornswoodStorageLine; } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || v.hex !== hex) { return null; }
    if (Date.now() - (Number(v.seen) || 0) > STORAGE_LINE_MS) { return null; }
    return v;
  }

  /** The container under the crosshair, in hex, or ''. */
  function storageLookedAt() {
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { return ''; }
    try {
      const b = ref.getBaseObject();
      if (!b || b.getType() !== CONTAINER_TYPE) { return ''; }
      return (ref.getFormID() >>> 0).toString(16);
    } catch (e) { return ''; }
  }

  function askStorage(hex) {
    if (!hex || anyClaim() || busyMenuOpenNow()) { storageLookHex = ''; return; }
    if (hex !== storageLookHex) { storageLookHex = hex; return; }
    const t = Date.now();
    const v = storageLineNow(hex);
    if (v && t - (Number(v.seen) || 0) < STORAGE_ASK_MS) { return; }
    if (hex === storageAskedFor && t - storageAskedAt < STORAGE_ASK_MS) { return; }
    storageAskedFor = hex;
    storageAskedAt = t;
    tellServer('/storagelook ' + hex);
  }

  /*
    A DOOR LOOKED AT FROM OUTSIDE (#6980). The line is the server's, written
    for the door somebody just opened, and a front door opened from the
    street is a load door that takes them inside first. So a door under the
    crosshair that no line covers is asked about, /doorlook and its id, on
    the second look at it and again every DOOR_ASK_MS while it stays there,
    the way a crop is. The server writes the line if it is a building's door
    and they stand at it (lookedAtDoor in the property block), and the next
    look draws it. A door swept past is never asked about.
  */
  const DOOR_ASK_MS = 20000;
  let doorLookHex = '';
  let doorAskedFor = '';
  let doorAskedAt = 0;

  /** The door under the crosshair, in hex, or ''. */
  function doorLookedAt() {
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { return ''; }
    try {
      const b = ref.getBaseObject();
      if (!b || b.getType() !== DOOR_TYPE) { return ''; }
      return (ref.getFormID() >>> 0).toString(16);
    } catch (e) { return ''; }
  }

  function askDoor(hex) {
    if (!hex || anyClaim() || busyMenuOpenNow()) { doorLookHex = ''; return; }
    if (hex !== doorLookHex) { doorLookHex = hex; return; }
    const t = Date.now();
    if (hex === doorAskedFor && t - doorAskedAt < DOOR_ASK_MS) { return; }
    doorAskedFor = hex;
    doorAskedAt = t;
    tellServer('/doorlook ' + hex);
  }

  /*
    The key. Asked again at the moment it goes down, so what is sent is what
    is under the crosshair at the press. Answers whether it was used, so the
    key falls through when no line is up. The same word for the same thing
    once in a second and a half, so a double press is not a second answer.
  */
  function lockPress() {
    if (!T.ready) { return false; }
    if (claims.chat) { return false; }
    const now = lockKeyNow();
    drawLock(now);
    if (!now || !now.verb) { return false; }
    const sig = now.verb + ' ' + now.hex;
    const t = Date.now();
    if (sig === lockSentFor && t - lockSentAt < 1500) { return true; }
    lockSentFor = sig;
    lockSentAt = t;
    tellServer('/' + sig);
    say('pressed ' + LOCK_NAME + ' for /' + sig);
    return true;
  }

  /*
    THE MASTER KEY AT A FORGE (#2254). Patrick, 12 Oct 2026: a lost master
    key is cut again from the building's mold for two iron ingots. At a forge
    with a stamped mold in the pack the lock key's line has a second row, the
    mold key's, and the mold key sends /key with the forge's id and master.
    U means nothing else there: the mold's own line wants a door, the sleep
    key a person, the repair line the inventory. The server checks the rest:
    the smith, the forge, the mold, the holder standing there and the ingots.
  */
  let masterSentFor = '';
  let masterSentAt = 0;
  function masterPress() {
    if (!T.ready) { return false; }
    if (claims.chat) { return false; }
    const now = lockKeyNow();
    drawLock(now);
    if (!now || !now.master) { return false; }
    const sig = 'key ' + now.hex + ' master';
    const t = Date.now();
    if (sig === masterSentFor && t - masterSentAt < 1500) { return true; }
    masterSentFor = sig;
    masterSentAt = t;
    tellServer('/' + sig);
    say('pressed ' + MOLD_NAME + ' for /' + sig);
    return true;
  }

  sp.on('update', guard('lock line', () => {
    const now = Date.now();
    if (now - lockAt < LOCK_EVERY) { return; }
    lockAt = now;
    lockLook();
  }));

  sp.on('menuOpen', guard('lock menu', (e) => {
    if (!lockShown) { return; }
    if (KEYBOARD_MENUS.indexOf(String((e && e.name) || '')) === -1) { return; }
    drawLock(null);
  }));

  /*
    ------------------------------------- a repair kit, used from the inventory

    #1384, and Patrick's rule of 4 October: commands only for dev and staff,
    and everything people do takes buttons and GUI. A kit mends a
    piece (docs/systems/durability.md), and a kit is a MISC, which Skyrim's
    inventory cannot use: E on one does nothing and tells nobody. So while
    the inventory is open and a repair kit is in the pack, one line at the
    bottom names a key, and that key shuts the inventory and asks the server
    for the repair panel (game/ui/thornswood-repair.js). The server answers
    with the rows on the panel's own property, and the panel's buttons send
    the rest. /repair is that ask; nobody is told to type it.

    THE KEY IS THE MOLD KEY, U. Every letter is taken by Skyrim or by us, and
    U only means anything while its own line is up. The mold's line needs
    the world with no menu open and a door under the crosshair, and the
    sleep key's (Let sleep here, on the look prompt) a person under it with no menu open;
    this one needs the inventory open. None of them is up with another, and
    moldPress and sleepPress have already said no before this is asked.

    ONLY WITH THE PLUGIN THAT HAS KITS. The three kits are 0x154b0, 0x154b1
    and 0x154b2 in Thornswood-Content.esp (scripts/mods/Add-ContentRecords.py).
    A build without them has no kit to carry, so nothing is drawn and nothing
    is sent. Asked once, when the world is up, and remembered as runtime ids,
    for the reason under THE IDS, RESOLVED ONCE.
  */
  const KIT_FILE = 'Thornswood-Content.esp';
  const KIT_ITEMS = [0x154b0, 0x154b1, 0x154b2];   // MISC Weapon Kit, Armor Kit, Sewing Kit
  const INVENTORY_MENU = 'InventoryMenu';
  let kitBases = null;     // null not asked yet, [] none in this build, else runtime ids
  let repairShown = false;

  /** Whether this build has repair kits, found out once the world is up. */
  function kitsReady() {
    if (kitBases) { return kitBases.length > 0; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return false; }
    const found = [];
    try {
      for (const local of KIT_ITEMS) {
        const form = sp.Game.getFormFromFile(local, KIT_FILE);
        const id = form ? (form.getFormID() >>> 0) : 0;
        if (id) { found.push(id); }
      }
    } catch (e) {
      // Not remembered. A throw is not an answer, so it is asked again.
      return false;
    }
    kitBases = found;
    log(found.length ? 'repair kits: this build has them, so the inventory offers ' + MOLD_NAME
                     : 'repair kits: no kit records in ' + KIT_FILE + ', so no line in the inventory');
    return found.length > 0;
  }

  /** How many repair kits the pack holds, of the three. */
  function kitsCarried() {
    if (!kitsReady()) { return 0; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return 0; }
    let n = 0;
    for (const id of kitBases) {
      try {
        const form = sp.Game.getFormEx(id);
        n += form ? (Number(pc.getItemCount(form)) || 0) : 0;
      } catch (e) { }
    }
    return n;
  }

  // At the bottom of the inventory, in the mold line's colours.
  const REPAIR_CSS =
    '--u:var(--hud,min(calc(100vw / 1920),calc(100vh / 1080)));position:fixed;left:50%;bottom:12%;transform:translateX(-50%);z-index:2147482900;' +
    'pointer-events:none;white-space:nowrap;' +
    'font-family:var(--head,Georgia,serif);font-size:max(12px,calc(19 * var(--u) + var(--size,15px) - 15px));letter-spacing:.03em;' +
    'color:var(--text,#d9cfb4);background:var(--win,rgba(11,10,8,.72));border:calc(1 * var(--u)) solid var(--edge,rgba(198,170,109,.42));' +
    'border-radius:calc(7 * var(--u));padding:calc(8 * var(--u)) calc(16 * var(--u)) calc(9 * var(--u));text-shadow:0 2px 4px rgba(0,0,0,.95)';

  /** The line up or down. Only remembered once the page has taken it. */
  function drawRepairLine(on) {
    if (on === repairShown) { return; }
    if (!on) {
      if (T.js('try{var d=document.getElementById("ts-repair-line");if(d){d.style.display="none";}}catch(e){}')) {
        repairShown = false;
      }
      return;
    }
    const html =
      '<span style="display:inline-block;min-width:calc(26 * var(--u));text-align:center;margin-right:calc(12 * var(--u));' +
      'padding:calc(1 * var(--u)) calc(7 * var(--u));border:calc(1 * var(--u)) solid var(--btnline,rgba(233,209,155,.55));border-bottom-width:calc(2 * var(--u));' +
      'border-radius:calc(3 * var(--u));background:var(--btn,rgba(0,0,0,.35));color:var(--acc,#e9d19b)">' + MOLD_NAME + '</span>' +
      'Mend a piece with your repair kit';
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-repair-line");' +
             'if(!d){d=document.createElement("div");d.id="ts-repair-line";' +
             'd.style.cssText=' + JSON.stringify(REPAIR_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      repairShown = true;
    }
  }

  sp.on('menuOpen', guard('repair line up', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawRepairLine(!!T.ready && kitsCarried() > 0);
  }));
  sp.on('menuClose', guard('repair line down', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawRepairLine(false);
  }));

  /*
    The key, in the inventory. Asked again at the press: the inventory open,
    nothing typing, a kit in the pack. Answers whether it was used, so the
    key falls through when it was not.
  */
  function repairPress() {
    if (!T.ready || claims.chat) { return false; }
    let open = false;
    try { open = !!sp.Ui.isMenuOpen(INVENTORY_MENU); } catch (e) { open = false; }
    if (!open) { return false; }
    if (!(kitsCarried() > 0)) { drawRepairLine(false); return false; }
    drawRepairLine(false);
    try { sp.TESModPlatform.closeMenu(INVENTORY_MENU); }
    catch (err) { say('repair: closeMenu threw on the inventory: ' + err); }
    tellServer('/repair');
    say('pressed ' + MOLD_NAME + ' in the inventory with a repair kit, asked the server for the repair panel');
    return true;
  }

  /*
    ------------------------------------- your own wounds, tended from the inventory

    #1383. A bandage, a splint, a poultice and a physicker's remedy are MISC
    records, which Skyrim's inventory cannot use, and torn cloth and setting
    a bone are no item at all. So it is the repair kit's pattern: while the
    inventory is open and you have a wound somebody could tend, one line at
    the bottom names a key, and that key shuts the inventory and asks the
    server for the treatment panel (game/ui/thornswood-treat.js), whose
    buttons send the rest. /treat is that ask; nobody is told to type it.

    Whether there is anything to tend is the server's: its injury and
    disease block writes it on your own record, and the owner's script puts
    it on thornswoodHurtCare. Above the repair line, so both can be up.
  */
  let treatSelfShown = false;
  const TREAT_SELF_CSS = REPAIR_CSS.replace('bottom:12%', 'bottom:17%');

  function hurtCare() {
    try { return !!globalThis.thornswoodHurtCare; } catch (e) { return false; }
  }

  /** The line up or down. Only remembered once the page has taken it. */
  function drawTreatSelfLine(on) {
    if (on === treatSelfShown) { return; }
    if (!on) {
      if (T.js('try{var d=document.getElementById("ts-treat-line");if(d){d.style.display="none";}}catch(e){}')) {
        treatSelfShown = false;
      }
      return;
    }
    const html =
      '<span style="display:inline-block;min-width:calc(26 * var(--u));text-align:center;margin-right:calc(12 * var(--u));' +
      'padding:calc(1 * var(--u)) calc(7 * var(--u));border:calc(1 * var(--u)) solid var(--btnline,rgba(233,209,155,.55));border-bottom-width:calc(2 * var(--u));' +
      'border-radius:calc(3 * var(--u));background:var(--btn,rgba(0,0,0,.35));color:var(--acc,#e9d19b)">' + TREAT_SELF_NAME + '</span>' +
      'Tend your wounds';
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-treat-line");' +
             'if(!d){d=document.createElement("div");d.id="ts-treat-line";' +
             'd.style.cssText=' + JSON.stringify(TREAT_SELF_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      treatSelfShown = true;
    }
  }

  sp.on('menuOpen', guard('treat line up', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawTreatSelfLine(!!T.ready && hurtCare());
  }));
  sp.on('menuClose', guard('treat line down', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawTreatSelfLine(false);
  }));

  /*
    The key, in the inventory. Asked again at the press: the inventory open,
    nothing typing, something to tend. Answers whether it was used, so the
    key falls through when it was not.
  */
  function treatSelfPress() {
    if (!T.ready || claims.chat) { return false; }
    let open = false;
    try { open = !!sp.Ui.isMenuOpen(INVENTORY_MENU); } catch (e) { open = false; }
    if (!open) { return false; }
    if (!hurtCare()) { drawTreatSelfLine(false); return false; }
    drawTreatSelfLine(false);
    try { sp.TESModPlatform.closeMenu(INVENTORY_MENU); }
    catch (err) { say('treat: closeMenu threw on the inventory: ' + err); }
    tellServer('/treat');
    say('pressed ' + TREAT_SELF_NAME + ' in the inventory with a wound to tend, asked the server for the treatment panel');
    return true;
  }

  /*
    ------------------------------------- salting and smoking food, from the inventory

    #3163. Food spoils (docs/systems/spoilage.md), and a cook keeps raw meat
    and fish by salting or smoking it. There is no item to use for that, so
    it is the repair kit's pattern: while the inventory is open and the
    server says you may preserve something you carry, one line at the bottom
    names a key, and that key shuts the inventory and asks the server for
    the preserving panel (game/ui/thornswood-preserve.js), whose buttons
    send the rest. /preserve is that ask; nobody is told to type it.

    Whether there is anything to preserve is the server's: you have to be a
    cook and carry raw food that spoils, and its spoilage block writes that
    on the thornswoodPreserveLine property, whose owner's script sets
    globalThis.thornswoodPreserveLine. Above the furniture line, so all four
    can be up.
  */
  let preserveShown = false;
  const PRESERVE_CSS = REPAIR_CSS.replace('bottom:12%', 'bottom:27%');

  function preserveCan() {
    try { return !!globalThis.thornswoodPreserveLine; } catch (e) { return false; }
  }

  /** The line up or down. Only remembered once the page has taken it. */
  function drawPreserveLine(on) {
    if (on === preserveShown) { return; }
    if (!on) {
      if (T.js('try{var d=document.getElementById("ts-preserve-line");if(d){d.style.display="none";}}catch(e){}')) {
        preserveShown = false;
      }
      return;
    }
    const html =
      '<span style="display:inline-block;min-width:calc(26 * var(--u));text-align:center;margin-right:calc(12 * var(--u));' +
      'padding:calc(1 * var(--u)) calc(7 * var(--u));border:calc(1 * var(--u)) solid var(--btnline,rgba(233,209,155,.55));border-bottom-width:calc(2 * var(--u));' +
      'border-radius:calc(3 * var(--u));background:var(--btn,rgba(0,0,0,.35));color:var(--acc,#e9d19b)">' + PRESERVE_NAME + '</span>' +
      'Salt or smoke your food';
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-preserve-line");' +
             'if(!d){d=document.createElement("div");d.id="ts-preserve-line";' +
             'd.style.cssText=' + JSON.stringify(PRESERVE_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      preserveShown = true;
    }
  }

  sp.on('menuOpen', guard('preserve line up', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawPreserveLine(!!T.ready && preserveCan());
  }));
  sp.on('menuClose', guard('preserve line down', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawPreserveLine(false);
  }));

  /*
    The key, in the inventory. Asked again at the press: the inventory open,
    nothing typing, something to preserve. Answers whether it was used, so
    the key falls through when it was not.
  */
  function preservePress() {
    if (!T.ready || claims.chat) { return false; }
    let open = false;
    try { open = !!sp.Ui.isMenuOpen(INVENTORY_MENU); } catch (e) { open = false; }
    if (!open) { return false; }
    if (!preserveCan()) { drawPreserveLine(false); return false; }
    drawPreserveLine(false);
    try { sp.TESModPlatform.closeMenu(INVENTORY_MENU); }
    catch (err) { say('preserve: closeMenu threw on the inventory: ' + err); }
    tellServer('/preserve');
    say('pressed ' + PRESERVE_NAME + ' in the inventory with food to preserve, asked the server for the preserving panel');
    return true;
  }

  /*
    ------------------------------------- furniture in a building you hold (#2679)

    Setting a chair, a bed or a chest down, moving it and picking it up again,
    with keys and a panel and nothing typed (Patrick, 4 October). The server
    decides who may (the holder, and whoever the holder put on the building's
    list) and writes what these lines need on thornswoodFurnitureLine: may,
    the building's name, every piece of it you may touch as the server's id
    in hex, where the ones the crosshair never names stand, and the piece in
    your hands with how long it stays there. This
    file only draws the lines and sends what a key means; the furniture
    block in game/gamemode.js checks everything again.

    OUT OF DOORS (#8129) a bedroll may be laid outside the towns. The server
    says the inventory line's words in a (Arrange furniture in a building,
    Lay a bedroll down out of doors, nothing where neither may be done), and
    p is then the bedrolls laid there that you may touch: your own, or any
    for staff.

    THREE LINES, never two at once:
      in the inventory     the lock key, Arrange furniture: shuts the
                           inventory and asks for the furniture panel
                           (game/ui/thornswood-furniture.js), whose Place
                           buttons set a piece down in front of you
      a piece under the    the mold key, Move it; the lock key, Pick it up
      crosshair
      a piece in hand      the mold key, Set it down here; the lock key, Turn it

    THE LOCK KEY IN THE INVENTORY, not the mold key: the repair line has U
    there while a kit is carried, and X means nothing else in the inventory
    (the treatment line is H). In the world a piece is no door, forge, crop
    or person, so neither key means anything else on one; a piece in hand
    takes both keys first, because that is what you are doing.

    The server is asked for the line when you walk into another cell and
    each time the inventory opens, so a building you just claimed shows the
    line on the next open.
  */
  // The browser owns its controls. Native camera/scene calls run only in
  // the update context; a stale page cannot renew or replace the lease.
  let designer = null;
  let designerEnd = '';
  let designerPreview = null;
  let designerPreviewInFlight = false;
  function designerPage(method, args) {
    T.js('if(window.thornswoodFurniture){window.thornswoodFurniture.' + method + '.apply(null,' + JSON.stringify(args) + ')}');
  }
  function stopDesigner(token) {
    if (!designer || (token && token !== designer.token)) return;
    designerEnd = designer.token;
    designer = null;
    designerPreview = null;
  }
  function designerMessage(what) {
    const m = /^furniture:(cameraStart|cameraEnd|cameraInput|preview) (.+)$/.exec(what);
    if (!m) return false;
    let d;
    try { d = JSON.parse(m[2]); } catch(e) { return true; }
    if (!d || typeof d.token!=='string' || !/^room-[0-9]+$/.test(d.token)) return true;
    if (m[1]==='cameraStart') {
      if (!claims.furniture || designer) return true;
      designer={token:d.token, cell:cellNow(), yaw:(Number(d.facing)||0)*Math.PI/180,pitch:.2,offset:[0,0,100],keys:[],live:false,last:Date.now(),markerAt:0};
      return true;
    }
    if (!designer || designer.token!==d.token) return true;
    if (m[1]==='cameraEnd') stopDesigner(d.token);
    else if (m[1]==='cameraInput') {
      designer.yaw=(designer.yaw+(Math.max(-300,Math.min(300,Number(d.dx)||0))*.004)+Math.PI*2)%(Math.PI*2);
      designer.pitch=Math.max(-1.45,Math.min(1.45,designer.pitch+(Math.max(-300,Math.min(300,Number(d.dy)||0))*.004)));
      designer.keys=Array.isArray(d.keys)?d.keys.filter(k=>['w','a','s','d'].includes(k)):[];
      designer.last=Date.now();
    } else if (m[1]==='preview') {
      if (['ray','preview','clear'].includes(d.action) && Array.isArray(d.pos) && d.pos.length===3 && d.pos.every(Number.isFinite) && Array.isArray(d.screen) && d.screen.length===2 && d.screen.every(n=>Number.isFinite(n)&&n>=0&&n<=1) && typeof d.base==='string' && Number.isFinite(d.angle) && Math.abs(d.angle)<=360) designerPreview=d;
    }
    return true;
  }
  function designerBase(desc) {
    const m=/^([0-9a-f]+):([^:]+)$/i.exec(desc);
    if(!m)return 0;
    const form=sp.Game.getFormFromFile(parseInt(m[1],16),m[2]);
    return form ? form.getFormID()>>>0 : 0;
  }
  sp.on('update', guard('furniture designer camera', () => {
    if (designerEnd) {
      try { if(typeof sp.setExperimentalRoomCamera==='function')sp.setExperimentalRoomCamera(designerEnd,'end',0,0,0,0,0); } catch(e) { log('designer camera close:', e); }
      designerEnd='';
    }
    const d=designer;
    if(!d)return;
    if(!claims.furniture||cellNow()!==d.cell||Date.now()-d.last>1500||!T.ready) { stopDesigner(); designerPage('close',[]); return; }
    if (typeof sp.setExperimentalRoomCamera!=='function' || typeof sp.updateRoomPreview!=='function') {
      designerPage('preview',[{token:d.token,status:'unavailable'}]); stopDesigner();return;
    }
    const forward=(d.keys.includes('w')?1:0)-(d.keys.includes('s')?1:0), side=(d.keys.includes('d')?1:0)-(d.keys.includes('a')?1:0);
    d.offset[0]+=Math.sin(d.yaw)*forward*6+Math.cos(d.yaw)*side*6;
    d.offset[1]+=Math.cos(d.yaw)*forward*6-Math.sin(d.yaw)*side*6;
    const length=Math.hypot(...d.offset);if(length>3900)d.offset=d.offset.map(n=>n*3900/length);
    const result=sp.setExperimentalRoomCamera(d.token,d.live?'frame':'begin',...d.offset,d.yaw,d.pitch);
    if (result!=='live') { designerPage('preview',[{token:d.token,status:'unavailable'}]);stopDesigner();return; }
    d.live=true;
    if (designerPreview && !designerPreviewInFlight) {
      const req=designerPreview; designerPreview=null;
      let base=0;
      try { base=designerBase(req.base); } catch(e) { base=0; }
      if(req.action!=='clear'&&!(req.action==='ray'&&!req.base)&&!base) {designerPage('preview',[{token:d.token,status:'model-unavailable'}]);return;}
      designerPreviewInFlight=true;
      const finish=value=>{ if(designer===d) { if(value.target) value.desc=mapDesc(value.target); designerPage('preview',[Object.assign({token:d.token,revision:req.revision},value)]); }designerPreviewInFlight=false;};
      try {
        sp.updateRoomPreview(d.token,req.action,base,req.screen[0],req.screen[1],req.pos,req.angle).then(value=>{
          if(designer===d&&req.action==='ray'&&value.status==='preview'&&[1,4,8,16].includes(req.grid))value.position=value.position.map((n,i)=>i===2?n:Math.round(n/req.grid)*req.grid);
          if(designer===d&&req.action==='ray'&&value.status==='preview'&&[1,4,8,16].includes(req.grid)&&!designerPreview){
            designerPreview=Object.assign({},req,{action:'preview',pos:value.position});
            designerPreviewInFlight=false;return;
          }
          finish(value);
        },()=>finish({status:'unavailable'}));
      } catch(e) {finish({status:'unavailable'});}
    }
    if(Date.now()-d.markerAt>=200) {
      d.markerAt=Date.now();
      const view=globalThis.thornswoodFurnitureView;
      const pieces=view&&Array.isArray(view.placed)?view.placed.filter(p=>Array.isArray(p.pos)):[];
      if(pieces.length) {
        try {
          const points=sp.worldPointToScreenPoint(...pieces.map(p=>[p.pos[0],p.pos[1],p.pos[2]+30]));
          designerPage('markers',[d.token,points.map((p,i)=>({id:pieces[i].id,x:p[0],y:1-p[1],z:p[2]})).filter(p=>p.z>0&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)]);
        }catch(e){ designerPage('markers',[d.token,[]]); }
      } else designerPage('markers',[d.token,[]]);
    }
  }));
  const FURNITURE_CSS = REPAIR_CSS.replace('bottom:12%', 'bottom:22%');
  const PIECE_CSS = LOCK_CSS.replace('top:67%', 'top:72%');
  const FURNITURE_ASK_MS = 1500;
  let arrangeShown = false;
  let pieceShown = '';
  let furnitureCell = -1;
  let furnitureAskedAt = 0;
  let pieceAt = 0;
  let pieceSentFor = '';
  let pieceSentAt = 0;
  let projectedRoom = -1;
  let projectedOriginals = new Map();
  function applyFurnitureOriginals(cell, view) {
    if(cell!==projectedRoom) { projectedRoom=cell;projectedOriginals.clear(); }
    if(!view||!Array.isArray(view.originals))return;
    // The owner's replicated line contains only same-room approved static
    // overrides. Check the local room and base again before any visual change.
    const pc=sp.Game.getPlayer(), parent=pc&&pc.getParentCell();
    if(!parent||mapDesc(parent.getFormID()).toLowerCase()!==String(view.b).toLowerCase())return;
    view.originals.forEach(o=>{
      if(!o||typeof o.desc!=='string'||typeof o.base!=='string')return;
      const m=/^([0-9a-f]+):([^:]+)$/i.exec(o.desc); if(!m)return;
      const ref=sp.ObjectReference.from(sp.Game.getFormFromFile(parseInt(m[1],16),m[2]));
      if(!ref||!ref.getParentCell()||ref.getParentCell().getFormID()!==cell)return;
      const base=ref.getBaseObject();if(!base||mapDesc(base.getFormID()).toLowerCase()!==o.base.toLowerCase())return;
      const disabled=ref.isDisabled();
      if(disabled===!!o.hidden){projectedOriginals.set(o.desc,!!o.hidden);return;}
      if(projectedOriginals.get(o.desc)==='pending')return;
      projectedOriginals.set(o.desc,'pending');
      Promise.resolve(o.hidden?ref.disable(false):ref.enable(false)).then(()=>projectedOriginals.set(o.desc,!!o.hidden),()=>projectedOriginals.delete(o.desc));
    });
  }

  function furnitureLine() {
    let v = null;
    try { v = globalThis.thornswoodFurnitureLine; } catch (e) { v = null; }
    return (v && typeof v === 'object') ? v : null;
  }

  function askFurniture(force) {
    const t = Date.now();
    if (!force && t - furnitureAskedAt < FURNITURE_ASK_MS) { return; }
    furnitureAskedAt = t;
    tellServer('/furniture look');
  }

  /** The line up or down in the inventory. Only remembered once the page has taken it. */
  function drawArrangeLine(on) {
    if (on === arrangeShown) { return; }
    if (!on) {
      if (T.js('try{var d=document.getElementById("ts-furniture-line");if(d){d.style.display="none";}}catch(e){}')) {
        arrangeShown = false;
      }
      return;
    }
    const v = furnitureLine();
    // The server's own words for the line (#8129): Arrange furniture in a
    // building, Lay a bedroll down out of doors.
    const html = lockRow(LOCK_NAME, (v && v.a) || 'Arrange furniture');
    if (T.js('(function(){try{' +
             'var d=document.getElementById("ts-furniture-line");' +
             'if(!d){d=document.createElement("div");d.id="ts-furniture-line";' +
             'd.style.cssText=' + JSON.stringify(FURNITURE_CSS) + ';' +
             'document.body.appendChild(d);}' +
             'd.innerHTML=' + JSON.stringify(html) + ';' +
             'd.style.display="";' +
             '}catch(e){}})();')) {
      arrangeShown = true;
    }
  }

  function inventoryOpen() {
    try { return !!sp.Ui.isMenuOpen(INVENTORY_MENU); } catch (e) { return false; }
  }

  sp.on('menuOpen', guard('furniture line up', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    askFurniture(true);
    const v = furnitureLine();
    drawArrangeLine(!!T.ready && !!(v && v.a));
  }));
  sp.on('menuClose', guard('furniture line down', (e) => {
    if (!e || e.name !== INVENTORY_MENU) { return; }
    drawArrangeLine(false);
  }));

  /* The lock key in the inventory, inside a building you may arrange. */
  function arrangePress() {
    if (!T.ready || claims.chat) { return false; }
    if (!inventoryOpen()) { return false; }
    const v = furnitureLine();
    if (!v || !v.a) { drawArrangeLine(false); return false; }
    drawArrangeLine(false);
    try { sp.TESModPlatform.closeMenu(INVENTORY_MENU); }
    catch (err) { say('furniture: closeMenu threw on the inventory: ' + err); }
    tellServer('/furniture');
    say('pressed ' + LOCK_NAME + ' in the inventory for ' + v.a + ', asked for the furniture panel');
    return true;
  }

  /** The piece in your hands, while it is still there, as its server id in hex. */
  function pieceInHand() {
    const v = furnitureLine();
    if (!v || !v.may || !v.c) { return ''; }
    return (Date.now() - (Number(v.seen) || 0) < (Number(v.left) || 0)) ? v.c : '';
  }

  /** The piece under the crosshair that you may touch, as its server id in hex, or ''. */
  function pieceLookedAt() {
    const v = furnitureLine();
    if (!v || !v.may || !Array.isArray(v.p) || !v.p.length) { return ''; }
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (e) { ref = null; }
    if (!ref) { return staticLookedAt(v.s); }
    let hex = '';
    // Every piece is a reference the server placed, so its local id is not the server's (#1275).
    try {
      const convert = globalThis.thornswoodSocialServerId;
      const serverId = typeof convert === 'function' ? convert(ref.getFormID() >>> 0) : 0;
      if (serverId) { hex = (serverId >>> 0).toString(16); }
    } catch (e) { hex = ''; }
    return hex && v.p.indexOf(hex) !== -1 ? hex : '';
  }

  /*
    A table, a shelf or a rug is a static, and the game's crosshair names only
    what can be used, so a static under it reads as nothing. The server says
    where each one stands (s: { r, p, h }, h the middle of the piece above its
    own origin), and the one drawn nearest the middle of the screen within
    reach is the one looked at.
  */
  const STATIC_REACH = 400;
  const STATIC_AIM = 0.09;
  function staticLookedAt(list) {
    if (!Array.isArray(list) || !list.length) { return ''; }
    const pc = sp.Game.getPlayer();
    if (!pc) { return ''; }
    const at = [pc.getPositionX(), pc.getPositionY(), pc.getPositionZ()];
    const close = list.filter((s) => s && Array.isArray(s.p) &&
      Math.hypot(s.p[0] - at[0], s.p[1] - at[1], s.p[2] - at[2]) <= STATIC_REACH);
    if (!close.length) { return ''; }
    const points = sp.worldPointToScreenPoint(...close.map((s) => [s.p[0], s.p[1], s.p[2] + (Number(s.h) || 0)]));
    let best = '', least = STATIC_AIM;
    points.forEach((q, i) => {
      if (!q || !(q[2] > 0)) { return; }
      const off = Math.hypot(q[0] - 0.5, q[1] - 0.5);
      if (off < least) { least = off; best = String(close[i].r); }
    });
    return best;
  }

  /** What the two keys do in the world right now: { hand, hex, rows }, or null. */
  function pieceKeysNow() {
    if (placing || anyClaim() || busyMenuOpenNow()) { return null; }
    const hand = pieceInHand();
    if (hand) {
      return { hand: hand, hex: hand, info: 'Carrying a piece',
               rows: [lockRow(MOLD_NAME, 'Set it down here'), lockRow(LOCK_NAME, 'Turn it')] };
    }
    const hex = pieceLookedAt();
    if (!hex) { return null; }
    return { hand: '', hex: hex, info: '',
             rows: [lockRow(MOLD_NAME, 'Move it'), lockRow(LOCK_NAME, 'Pick it up')] };
  }

  /* Rows of keys on the page under this id, or off it for ''. Answers whether the page took it. */
  function drawRows(id, css, html) {
    return html ? T.js('(function(){try{' +
        'var d=document.getElementById("' + id + '");' +
        'if(!d){d=document.createElement("div");d.id="' + id + '";' +
        'd.style.cssText=' + JSON.stringify(css) + ';' +
        'document.body.appendChild(d);}' +
        'd.innerHTML=' + JSON.stringify(html) + ';' +
        'd.style.display="";' +
        '}catch(e){}})();')
      : T.js('try{var d=document.getElementById("' + id + '");if(d){d.style.display="none";}}catch(e){}');
  }

  function drawPiece(now) {
    const html = now ? (now.info ? '<div style="font-size:max(12px,calc(16 * var(--u)));color:var(--dim,#c9b99a);margin-bottom:calc(3 * var(--u))">' +
                                   plainWords(now.info) + '</div>' : '') + now.rows.join('') : '';
    if (html !== pieceShown && drawRows('ts-furniture-piece', PIECE_CSS, html)) { pieceShown = html; }
  }

  /*
    SOMETHING CARRIED TO WHERE IT WILL STAND (#10727; placing.ts has the rest).

    The server says what it is on thornswoodPlacing, whose script calls
    T.placing. The windows close, and it is drawn on the ground under the
    middle of the screen while you walk with your own camera; the one that
    still stands is not drawn here meanwhile. Q and E turn it, a left click
    puts it down where it is drawn, Escape leaves it where it was. Only the
    server moves anything: it answers a click by clearing the property, or by
    saying it again when it may not stand there.
  */
  const PLACE_LEFT = 16, PLACE_RIGHT = 18, PLACE_CLICK = 256;
  const PLACE_TAP = 5, PLACE_TURN = 90, PLACE_HELD = 0.25, PLACE_REACH = 512;
  const PLACE_ROWS = [['Left click', 'Put it here'], ['Q', 'Turn it left'], ['E', 'Turn it right'], ['Esc', 'Leave it where it was']];
  let placing = null;
  let placingEnd = '';
  let placingShown = '';
  let placingHolds = false;

  T.placing = function (v) {
    if (placing && v && placing.id === v.id) { placing.sent = false; return; }
    if (placing) { placingEnd = placing.session; placing = null; }
    if (!v) { return; }
    placing = { id: v.id, session: 'placing-' + v.id, name: String(v.name || ''), parts: v.parts, hide: v.hide || [],
                angle: Number(v.angle) || 0, held: 0, pos: null, busy: false, sent: false };
    closeWindows(Object.keys(claims).filter(function (who) { return claims[who] && WORLD_WINDOWS[who]; }));
    say('placing a ' + placing.name);
  };

  function placeLine(rest) {
    placing.sent = true;
    tellServer('/place-v1 ' + rest);
  }

  /*
    The keys that place it are the game's too, so fighting, the menus, activate
    and the journal are held off under the name "placing" while it is carried.
    One that something else still holds stays off.
  */
  function holdForPlacing(on) {
    let held = sp.storage.thornswoodControlsHeld;
    if (!held || typeof held !== 'object') { held = {}; }
    const change = CONTROLS.map(([name]) => {
      if (['fighting', 'menus', 'activate', 'journal'].indexOf(name) === -1) { return false; }
      const why = String(held[name] || '').split(',').filter((r) => r && r !== 'placing');
      if (on) { why.push('placing'); }
      if (why.length) { held[name] = why.join(','); } else { delete held[name]; }
      return on || !why.length;
    });
    sp.storage.thornswoodControlsHeld = held;
    sp.Game[on ? 'disablePlayerControls' : 'enablePlayerControls'](...change, 0);
  }

  /* The keys that place it, taken before anything else hears them. */
  function placingKey(e) {
    if (!placing || anyClaim()) { return false; }
    const turn = e.code === PLACE_LEFT ? -1 : e.code === PLACE_RIGHT ? 1 : 0;
    if (!turn && e.code !== PLACE_CLICK && e.code !== ESC) { return false; }
    if (e.isUp || (placing.sent && e.code !== ESC)) { return true; }
    if (turn) {
      // A tap is a step; held, it turns by the time it has been held since the last word of it.
      const held = Number(e.heldDuration) || 0;
      const by = e.isDown ? PLACE_TAP : held > PLACE_HELD ? PLACE_TURN * (held - Math.max(placing.held, PLACE_HELD)) : 0;
      placing.held = e.isDown ? 0 : held;
      placing.angle = (placing.angle + turn * by + 360) % 360;
    } else if (e.isDown && e.code === ESC) {
      placeLine('stop ' + placing.id);
    } else if (e.isDown && placing.pos) {
      placeLine('put ' + placing.id + ' ' + placing.pos.concat(placing.angle).map((n) => n.toFixed(2)).join(' '));
    }
    return true;
  }

  function drawPlacing(on) {
    const html = on ? '<div style="font-size:max(12px,calc(16 * var(--u)));color:var(--dim,#c9b99a);margin-bottom:calc(3 * var(--u))">Moving the ' +
      plainWords(placing.name) + '</div>' + PLACE_ROWS.map((row) => lockRow(row[0], row[1])).join('') : '';
    if (html !== placingShown && drawRows('ts-placing', PIECE_CSS, html)) { placingShown = html; }
  }

  sp.on('update', guard('placing', () => {
    if (placingEnd) {
      if (typeof sp.endPlacement === 'function') { sp.endPlacement(placingEnd); }
      placingEnd = '';
    }
    const p = placing, dead = sp.Game.getPlayer().isDead();
    // The dead have no controls to be given back.
    if (placingHolds !== !!p && (p || !dead)) { placingHolds = !!p; holdForPlacing(placingHolds); }
    drawPlacing(!!p && !anyClaim());
    // Once they have clicked it stays as it was drawn, until the server answers.
    if (!p || p.busy || p.sent) { return; }
    if (typeof sp.updatePlacement !== 'function') { placeLine('stop ' + p.id + ' old'); return; }
    if (dead) { placeLine('stop ' + p.id); return; }
    if (!p.made) { p.made = p.parts.map((part) => ({ baseId: designerBase(part.base), offset: part.at })); }
    const hidden = p.hide.map(localRef).filter(Boolean).map((ref) => ref.getFormID() >>> 0);
    p.busy = true;
    const done = (value) => {
      p.busy = false;
      if (value.status === 'preview') { p.pos = value.position; }
      if (value.status !== p.status) { p.status = value.status; say('placing: ' + value.status); }
    };
    try { sp.updatePlacement(p.session, p.made, p.angle, PLACE_REACH, hidden).then(done, (e) => done({ status: 'refused, ' + e })); }
    catch (e) { done({ status: 'refused, ' + e }); }
  }));

  /* The cell you stand in, so walking into another one asks for the line again. */
  function cellNow() {
    try {
      const pc = sp.Game.getPlayer();
      const cell = pc ? pc.getParentCell() : null;
      return cell ? (cell.getFormID() >>> 0) : 0;
    } catch (e) { return -1; }
  }

  sp.on('update', guard('furniture line', () => {
    const now = Date.now();
    if (now - pieceAt < LOCK_EVERY) { return; }
    pieceAt = now;
    if (!T.ready) { pieceShown = ''; arrangeShown = false; return; }
    const cell = cellNow();
    if (cell !== -1 && cell !== furnitureCell) { furnitureCell = cell; askFurniture(true); }
    try { applyFurnitureOriginals(cell, furnitureLine()); } catch(e) { log('designer original projection:',e); }
    if (inventoryOpen()) {
      const v = furnitureLine();
      drawArrangeLine(!!(v && v.a));
      drawPiece(null);
      return;
    }
    drawPiece(pieceKeysNow());
  }));

  /*
    The mold key or the lock key in the world, on a piece or with one in
    hand. Asked again at the press. The same thing once in a third of a
    second, so Turn can be pressed as fast as anybody likes and a double
    press of Move is still one.
  */
  function furniturePress(code) {
    if (!T.ready || claims.chat) { return false; }
    const now = pieceKeysNow();
    drawPiece(now);
    if (!now) { return false; }
    let line = '';
    if (now.hand) { line = code === MOLD_KEY ? 'down' : 'turn'; }
    else { line = (code === MOLD_KEY ? 'move ' : 'pick ') + now.hex; }
    const t = Date.now();
    if (line === pieceSentFor && t - pieceSentAt < 330) { return true; }
    pieceSentFor = line;
    pieceSentAt = t;
    tellServer('/furniture ' + line);
    say('pressed ' + (code === MOLD_KEY ? MOLD_NAME : LOCK_NAME) + ' for /furniture ' + line);
    return true;
  }

  /*
    ------------------------------------- your party: the name, the map, the way

    Patrick, 22 September, asked the party menu to let people "see their name
    tag colour, see them on the map and compass". Those three did not ship with
    the rest of the party work, because none of them is something a browser
    overlay can draw: the name above somebody's head is the client's own text,
    and the compass and the map belong to the game.

    ALL THREE ARE HERE NOW, and each one is done where it can actually be done.

    THE NAME, and this is the one that looked impossible and was not.
    skymp5-client draws the tag itself, in formView.ts:

        this.textNameId = createText(x, y, refr.getDisplayName(), [1, 1, 1, 0.8]);

    A plugin cannot reach into that. But the client hands the id straight back
    out: SweetTaffyNicknamesService writes every one of them into
    sp.storage.idTextNickname, keyed BY FORM ID, and that is exactly the key
    the server's party list carries. setTextColor takes the id. So the colour
    is a table lookup and one call, with no change to the client at all.

    THE MAP. MapMarker is STAT 0x00000010 in Skyrim.esm, read out of the file
    rather than remembered. One marker is placed per party member, named after
    them, added to the map with fast travel OFF, and moved to wherever the
    server last said they were. It is taken out of the world the moment they
    leave the party, because a marker nobody owns is worse than no marker.

    THE COMPASS is Skyrim's own (#9816). setCompassDots, in our engine, puts a
    dot on it for each place it is given, every frame, turned by the camera.
    "party dots" below says who has one and in what colour. The strip under
    it, in thornswood-party.js, is ours, and says the name and how far.
  */
  const MAP_MARKER_BASE = 0x00000010;    // STAT MapMarker, Skyrim.esm
  const PARTY_EVERY = 1200;
  // What a party member's name is written in. Green, the same green the HUD
  // uses for a meter that is fine, so the two read as one game.
  const PARTY_COLOUR = [0.56, 0.72, 0.37, 0.95];
  const PLAIN_COLOUR = [1, 1, 1, 0.8];   // what the client itself uses
  const HIDDEN_COLOUR = [1, 1, 1, 0];    // the tag stays, the letters do not

  let partyAt = 0;
  let partySaid = '';
  const partyMarks = {};      // form id hex -> the marker reference
  /*
    WHAT EACH NAME TAG WAS LAST WRITTEN, by the TAG, not by the person (#2474).

    This used to be one flag per person, "this person's name is green", set
    the first time their tag was coloured and kept until they left the party.
    But the client throws a tag away and makes a new one, in its own white,
    every time somebody stops being drawn: they step behind something, walk
    past 1000 units, sneak, change cell, or you simply turn your back on them
    (formView.ts removes the tag the moment the head is behind the camera).
    The flag was still set, so the new tag was never coloured, and a party
    member's name was green only until the first time you looked away. The
    same flag shape left a hidden name showing for up to a pass after its tag
    came back.

    So what is kept is the tag id each person's colour was written into, and
    the colour written. A tag id the client has not had before is a new tag:
    it is coloured once, as it appears. A tag that already has the colour it
    should have is left alone, whatever happens to it. Text ids only grow
    (TextsCollection.cpp counts up, and only destroyAllTexts, which neither
    the client nor any plugin here calls, starts them again), so a new tag
    never reuses an old id.
  */
  /*
    SOMEBODY WHO FLOATS, MEASURED (#9498). After a teleport, another person
    was seen gliding where they walked instead of walking. Every two seconds
    each person with a name tag here is read: one who moved more than a
    hundred units since the last read while their graph's Speed is under
    one is drawn without walking, and is a line with what their graph says,
    once in thirty seconds a person. The cause is not known yet; this line
    is the measurement.
  */
  const floatLast = {};
  function readFloat(ac, name) {
    try { return { value: ac.getAnimationVariableFloat(name), why: '' }; } catch (e) { return { value: NaN, why: 'threw ' + e }; }
  }
  const floatSaid = {};
  let floatNextAt = 0;
  sp.on('update', guard('floating people', () => {
    const now = Date.now();
    if (now < floatNextAt) { return; }
    floatNextAt = now + 2000;
    const tags = nameTags();
    if (!tags) { return; }
    const seen = {};
    for (const key in tags) {
      if (!Object.prototype.hasOwnProperty.call(tags, key)) { continue; }
      const id = Number(key);
      // Name tags carry server ids. As for the voice mark, read the
      // copy actually drawn here, or there is no movement to measure.
      const ref = localRef(id);
      if (!ref) { continue; }
      const ac = sp.Actor.from(ref);
      if (!ac) { continue; }
      const hex = id.toString(16);
      seen[hex] = true;
      const at = [ac.getPositionX(), ac.getPositionY(), ac.getPositionZ()];
      const was = floatLast[hex];
      const localId = ac.getFormID();
      floatLast[hex] = { localId, at };
      // A teleport can replace the copy between samples. It did not
      // glide from the old copy's last spot to the new one's first.
      if (!was || was.localId !== localId) { delete floatSaid[hex]; continue; }
      const moved = Math.hypot(at[0] - was.at[0], at[1] - was.at[1], at[2] - was.at[2]);
      if (!(moved > 100)) { continue; }
      const speedRead = readFloat(ac, 'Speed');
      const speed = speedRead.value;
      if (speed >= 1) { continue; }
      if (floatSaid[hex] && now - floatSaid[hex] < 30000) { continue; }
      floatSaid[hex] = now;
      const read = (name, fn) => { try { return name + ' ' + fn(); } catch (e) { return name + ' threw'; } };
      say('floating: person ' + hex + ' moved ' + Math.round(moved) + ' units in two seconds with graph Speed ' +
          (Number.isFinite(speed) ? speed.toFixed(1) : 'unknown (' + speedRead.why + ')') + '; ' + [
            read('3D', () => (ac.is3DLoaded() ? 'yes' : 'no')),
            read('sit', () => ac.getSitState()),
            read('sleep', () => ac.getSleepState()),
            read('bAnimationDriven', () => (ac.getAnimationVariableBool('bAnimationDriven') ? 'yes' : 'no')),
            read('bIsSynced', () => (ac.getAnimationVariableBool('bIsSynced') ? 'yes' : 'no')),
            read('IsNPC', () => (ac.getAnimationVariableBool('IsNPC') ? 'yes' : 'no')),
            read('currentDefaultState', () => ac.getAnimationVariableInt('currentDefaultState')),
            read('dead', () => (ac.isDead() ? 'yes' : 'no'))
          ].join(', '));
    }
    for (const hex in floatLast) {
      if (!seen[hex]) { delete floatLast[hex]; delete floatSaid[hex]; }
    }
  }));

  const tagWrote = {};        // form id hex -> { id: text id, colour: 'party' | 'hidden' | 'plain' }
  const characterNumberTags = {};
  const CHARACTER_NUMBER_COLOUR = [0.72, 0.74, 0.77, 0.84];
  const CHARACTER_NUMBER_SIZE_RATIO = 0.64;
  /*
    How far below the name the number's centre sits, per unit of the name's
    size (#8639). The engine draws a text centred on the box DirectXTK
    measures for it, and for the Tavern font every one-line text measures
    67.7 units tall (its line spacing), so the ink sits low in that box:
    capitals end 52 units down, a g or y 63, and the number's ink starts 15
    down. At 28 the number touched a name of capitals and ran 6.6 px into one
    with a g or y, at the near size of 0.5. At 52 there are about 5 px clear
    under a g or y and 11 under capitals, and the gap shrinks with the name.
  */
  const CHARACTER_NUMBER_GAP_PER_SIZE = 52;
  let tagParty = {};          // form id hex -> true: in your party (the server's party list)
  let tagHide = {};           // form id hex -> true: you hid their name (near list or party row h)

  function partyList() {
    try {
      const m = globalThis.thornswoodPartyAt;
      return Array.isArray(m) ? m : [];
    } catch (e) { return []; }
  }

  /*
    The client's own table of name tags, by form id.

    Written by SweetTaffyNicknamesService every time one is created and
    deleted, which is why this is read fresh each frame rather than kept: a
    tag is destroyed and remade whenever somebody walks out of sight and back.
    Keyed by the server's form id (formViewArray.ts passes form.refrId, the id
    the server sent), the same id the party list and the near list carry.
  */
  function nameTags() {
    try {
      const t = sp.storage['idTextNickname'];
      return (t && typeof t === 'object') ? t : null;
    } catch (e) { return null; }
  }

  function removeCharacterNumberTag(hex) {
    const tag = characterNumberTags[hex];
    if (!tag) { return; }
    sp.destroyText(tag.id);
    delete characterNumberTags[hex];
  }

  function clearCharacterNumberTags() {
    for (const hex of Object.keys(characterNumberTags)) {
      removeCharacterNumberTag(hex);
    }
  }

  function drawCharacterNumberTag(hex, textId, profileId) {
    let tag = characterNumberTags[hex];
    if (tag && (tag.parent !== textId || tag.profileId !== profileId)) {
      removeCharacterNumberTag(hex);
      tag = null;
    }
    // Use the parent's actual position so the number follows the name through
    // camera motion and uses the same line-of-sight and distance checks.
    const [x, nameY] = sp.getTextPos(textId);
    const nameSize = sp.getTextSize(textId);
    if (!Number.isFinite(x) || !Number.isFinite(nameY) || !(nameSize > 0)) {
      removeCharacterNumberTag(hex);
      return;
    }
    const size = nameSize * CHARACTER_NUMBER_SIZE_RATIO;
    const y = nameY + Math.round(nameSize * CHARACTER_NUMBER_GAP_PER_SIZE);
    if (!tag) {
      const id = sp.createText(x, y, '#' + profileId, CHARACTER_NUMBER_COLOUR);
      characterNumberTags[hex] = { id, parent: textId, profileId, x, y, size };
      sp.setTextSize(id, size);
      return;
    }
    if (tag.size !== size) {
      sp.setTextSize(tag.id, size);
      tag.size = size;
    }
    if (tag.x !== x || tag.y !== y) {
      sp.setTextPos(tag.id, x, y);
      tag.x = x;
      tag.y = y;
    }
  }

  /*
    Who should be green and who should be blank, from what the server sent.
    Read on the party tick. A hidden name is the same tag with no ink: Hide
    every name blanks the whole table, one person is the near list's h flag,
    or the party row's, for somebody who is in the party and not standing
    close enough to be near. Hidden wins over green, so a hidden party name
    stays blank rather than green.
  */
  function tagWants(want) {
    const party = {};
    for (const hex in want) {
      if (Object.prototype.hasOwnProperty.call(want, hex)) { party[hex] = true; }
    }
    const hide = {};
    const near = nearList() || {};
    for (const hex in near) {
      if (!Object.prototype.hasOwnProperty.call(near, hex)) { continue; }
      if (near[hex] && near[hex].h) { hide[String(hex)] = true; }
    }
    for (const hex in want) {
      if (!Object.prototype.hasOwnProperty.call(want, hex)) { continue; }
      if (want[hex] && want[hex].h) { hide[String(hex)] = true; }
    }
    tagParty = party;
    tagHide = hide;
  }

  const TAG_COLOURS = { party: PARTY_COLOUR, hidden: HIDDEN_COLOUR, plain: PLAIN_COLOUR };
  let tagSaid = '';

  /*
    Every frame, because that is when the client makes a tag: its own update
    draws a new one in white, and this writes its colour in the same frame or
    the next, rather than up to a party tick later. Only a tag whose id or
    wanted colour changed is written, so a frame with nothing new is a read of
    a small table and no calls at all.
  */
  sp.on('update', guard('name tags', () => {
    // No list yet means nobody else has been drawn. Your own name still can be.
    const tags = nameTags() || {};
    const near = nearList() || {};
    let hideAll = false;
    try { hideAll = !!globalThis.thornswoodHideAllNames; } catch (e) { hideAll = false; }
    const seen = {};
    let wrote = 0;
    for (const key in tags) {
      if (!Object.prototype.hasOwnProperty.call(tags, key)) { continue; }
      const textId = tags[key];
      if (textId === undefined || textId === null) { continue; }
      const hex = Number(key).toString(16);
      seen[hex] = true;
      const person = near[hex];
      const colour = (hideAll || tagHide[hex]) ? 'hidden' : (tagParty[hex] ? 'party' : 'plain');
      const profileId = person && person.p;
      if (colour !== 'hidden' && person && !person.h && Number.isSafeInteger(profileId) && profileId > 0) {
        drawCharacterNumberTag(hex, textId, profileId);
      } else {
        removeCharacterNumberTag(hex);
      }
      const had = tagWrote[hex];
      if (had && had.id === textId && had.colour === colour) { continue; }
      // A brand new tag that should be plain already is: the client made it white.
      if (colour !== 'plain' || (had && had.id === textId)) {
        // A refused write is kept like a written one (#4476). setTextColor
        // throws only for a text id the client does not have, and the same id
        // is refused again every time, so it used to be tried and logged
        // every frame for every such tag. It is said once here, and a new id
        // or a new colour for the tag is tried afresh.
        try { sp.setTextColor(textId, TAG_COLOURS[colour]); wrote++; }
        catch (e) {
          say('name tag: setTextColor threw for ' + hex + ': ' + e);
          tagWrote[hex] = { id: textId, colour: colour, refused: true };
          continue;
        }
      }
      tagWrote[hex] = { id: textId, colour: colour };
    }
    /*
      YOUR OWN NUMBER, UNDER YOUR OWN NAME (#10240). Your own name is not in the
      table above (ownNameTag.ts in the engine fork says why), so the loop
      never reached it and it stood with no number. The client says here which
      text it is for as long as it draws it: the number comes and goes with it.
    */
    const ownText = globalThis.__thornswoodOwnNameText;
    if (ownText && PROFILE > 0) {
      seen.self = true;
      drawCharacterNumberTag('self', ownText, PROFILE);
    }
    // A tag the client threw away is forgotten, so its next one is new.
    for (const hex in tagWrote) {
      if (!Object.prototype.hasOwnProperty.call(tagWrote, hex)) { continue; }
      if (!seen[hex]) { delete tagWrote[hex]; }
    }
    for (const hex of Object.keys(characterNumberTags)) {
      if (!seen[hex]) { removeCharacterNumberTag(hex); }
    }
    if (wrote) {
      const said = Object.keys(tagWrote).filter(h => tagWrote[h].colour !== 'plain')
        .map(h => h + ' ' + tagWrote[h].colour).sort().join(', ');
      if (said !== tagSaid) { tagSaid = said; say('name tags: ' + (said || 'all plain')); }
    }
  }));

  function markerFor(hex, name) {
    if (partyMarks[hex]) { return partyMarks[hex]; }
    let ref = null;
    try {
      const base = sp.Form.from(sp.Game.getFormEx(MAP_MARKER_BASE));
      if (!base) { return null; }
      const pc = sp.Game.getPlayer();
      if (!pc) { return null; }
      // Not persistent: a marker that outlived the session would be a
      // permanent pin on everybody's map with nothing behind it.
      ref = pc.placeAtMe(base, 1, false, false);
      if (!ref) { return null; }
      try { ref.setDisplayName(name, true); } catch (e) { }
      // false: no fast travel. Somebody's position is a thing to walk to.
      try { ref.addToMap(false); } catch (e) { }
      partyMarks[hex] = ref;
      say('put a map marker down for ' + name);
    } catch (e) {
      say('could not place a map marker for ' + name + ': ' + e);
      return null;
    }
    return ref;
  }

  function dropMarker(hex) {
    const ref = partyMarks[hex];
    delete partyMarks[hex];
    if (!ref) { return; }
    try {
      // disable first, so it stops drawing even if the delete is refused.
      const off = ref.disable(false);
      if (off && typeof off.then === 'function') { off.then(function () { }, function () { }); }
      const gone = ref.delete();
      if (gone && typeof gone.then === 'function') { gone.then(function () { }, function () { }); }
    } catch (e) { }
  }

  /* Navigation lifecycle lifted out by game/tests/test-9285-destination.js */
  // >>> quest destination: begin >>>
  // Marked places last for the selected character. Each can show on the map, under
  // the compass, or both; only its local reference is removed on crossing a cell.
  // Browser messages queue intent because the native map and Papyrus calls require
  // the update tick.
  let questMarks=[], questBearingAt=0;
  let questPending=[], questMapPending=null, questOwner=0;
  function sameMark(a,b){return a.title===b.title&&a.cell===b.cell&&a.pos.join()===b.pos.join();}
  function removeQuestReference(mark){
    if(mark.ref){
      try{mark.ref.disable(false);mark.ref.delete();}catch(e){log('Could not clear quest marker',e);}
    }
    mark.ref=null;mark.refWorld='';mark.placed=false;mark.failed=false;
  }
  function tellQuestMarks(){
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setQuestMarks('+JSON.stringify(questMarks.map(m=>({title:m.title,cell:m.cell,pos:m.pos,quest:m.quest,map:m.onMap,compass:m.onCompass})))+')');
  }
  function clearQuestMarkers(){
    questMarks.forEach(removeQuestReference);questMarks=[];questPending=[];questMapPending=null;
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setQuestBearing("")');
    T.js('window.thornswoodMenu&&window.thornswoodMenu.closeDestinationMap()');
    tellQuestMarks();
  }
  function questWorld(){
    const pc=sp.Game.getPlayer();
    const w=pc&&pc.getWorldSpace();
    const c=pc&&pc.getParentCell();
    return mapDesc(w?w.getFormID():c?c.getFormID():0);
  }
  function questCoordinates(pos,count){
    return Array.isArray(pos)&&pos.length===count&&pos.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7);
  }
  function questDesc(desc){return typeof desc==='string'&&/^[a-f0-9]{1,6}:[^:\r\n]{1,128}$/i.test(desc);}
  function placeQuestMarker(raw){
    let row;
    try{row=JSON.parse(raw);}catch(e){log('Could not read quest marker',e);return;}
    if(!row||!questDesc(row.cell)||!questCoordinates(row.pos,3)||!(PROFILE>0))return;
    let map=row.map;
    if(!map||!questDesc(map.world)||!questCoordinates(map.pos,3))map=null;
    if(map){
      map={world:map.world,pos:map.pos,name:String(map.name||map.world).slice(0,100),
        entrance:String(map.entrance||'').slice(0,100),interior:!!map.interior,
        landmarks:(Array.isArray(map.landmarks)?map.landmarks:[]).filter(m=>m&&questCoordinates(m.pos,2)).slice(0,80)
          .map(m=>({name:String(m.name||'Entrance').slice(0,100),pos:m.pos}))};
    }
    questPending.push({owner:PROFILE,cell:row.cell,pos:row.pos,title:String(row.title||'Quest').slice(0,80),
      quest:String(row.quest||'').slice(0,80),compass:!!row.compass,on:row.on!==false,openMap:!!row.openMap,map:map});
  }
  function destinationDiagram(row){
    T.js('window.thornswoodMenu&&window.thornswoodMenu.showDestinationMap('+JSON.stringify(row)+')');
  }
  function tickQuestMap(now){
    const work=questMapPending;if(!work)return;
    if(work.owner!==PROFILE){questMapPending=null;return;}
    if(anyClaim()||sp.browser.isFocused()){
      if(now>work.until+5000){questMapPending=null;note('Open the destination map again when the other menu is closed.');}
      return;
    }
    const target=work.row.map;
    if(work.fallback){
      if(sp.Ui.isMenuOpen('MapMenu')){if(now>work.until){questMapPending=null;note('Close the map and reopen the destination.');}return;}
      if(busyMenuOpenNow()){if(now>work.until){questMapPending=null;note('Reopen the destination when you are back in the world.');}return;}
      questMapPending=null;destinationDiagram(work.row);return;
    }
    if(!target||target.interior||typeof sp.centerWorldMap!=='function'||questWorld().toLowerCase()!==target.world.toLowerCase()){
      work.fallback=true;work.until=now+2500;return;
    }
    if(!work.tapped){
      if(busyMenuOpenNow()&&!sp.Ui.isMenuOpen('MapMenu')){if(now>work.until){questMapPending=null;note('Reopen the destination when you are back in the world.');}return;}
      const split=target.world.indexOf(':'), form=sp.Game.getFormFromFile(parseInt(target.world.slice(0,split),16),target.world.slice(split+1));
      const key=Number(sp.Input.getMappedKey('Map',0));
      if(!form||!Number.isFinite(key)||key<0||key>=256){work.fallback=true;work.until=now+2500;return;}
      work.worldId=form.getFormID();work.tapped=true;work.until=now+2500;
      if(!sp.Ui.isMenuOpen('MapMenu'))sp.Input.tapKey(key);
    }
    const result=sp.centerWorldMap(work.worldId,target.pos[0],target.pos[1]);
    if(result==='centered'){questMapPending=null;return;}
    if(result!=='pending'||now>work.until){
      work.fallback=true;work.until=now+2500;
      if(sp.Ui.isMenuOpen('MapMenu'))sp.TESModPlatform.closeMenu('MapMenu');
    }
  }
  function tickQuestMarker(){
    const now=Date.now();if(now-questBearingAt<250)return;questBearingAt=now;
    if(questOwner!==PROFILE){questOwner=PROFILE;questPending=questPending.filter(m=>m.owner===PROFILE);const asked=questPending;clearQuestMarkers();questPending=asked;}
    if(questPending.length){
      questPending.splice(0).forEach(setQuestMark);
      tellQuestMarks();
    }
    const world=questMarks.length?questWorld():'';
    if(world)questMarks.forEach(mark=>showQuestMark(mark,world));
    if(questMapPending)tickQuestMap(now);
    const labels=world&&!busyMenuOpen()&&!sp.browser.isFocused()?questMarks.filter(m=>m.onCompass).map(m=>questBearing(m,world)):[];
    if(!labels.length&&!questShown)return;
    questShown=labels.length>0;
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setQuestBearing('+JSON.stringify(labels.join('\n'))+')');
  }
  let questShown=false;
  function setQuestMark(next){
    if(next.owner!==PROFILE)return;
    let mark=questMarks.find(m=>sameMark(m,next));
    if(!mark&&next.on){mark={title:next.title,cell:next.cell,pos:next.pos,map:next.map,quest:next.quest,onMap:false,onCompass:false,ref:null,refWorld:'',placed:false,failed:false};questMarks.push(mark);}
    if(mark){
      if(next.compass)mark.onCompass=next.on;else mark.onMap=next.on;
      if(!mark.onMap)removeQuestReference(mark);
      if(!mark.onMap&&!mark.onCompass)questMarks=questMarks.filter(m=>m!==mark);
    }
    if(next.on&&next.openMap)questMapPending={owner:PROFILE,row:next,until:Date.now()+2500,tapped:false};
  }
  // Where a mark stands in this world: the place itself, or the way in to it from outside.
  function questSpot(mark,world){
    if(world===mark.cell)return mark.pos;
    return mark.map&&!mark.map.interior&&world===mark.map.world?mark.map.pos:null;
  }
  function showQuestMark(mark,world){
    if(mark.ref&&world!==mark.refWorld)removeQuestReference(mark);
    const spot=questSpot(mark,world);
    if(mark.onMap&&spot&&!mark.ref){
      try{
        const pc=sp.Game.getPlayer(),base=sp.Form.from(sp.Game.getFormEx(MAP_MARKER_BASE));
        if(pc&&base){
          const ref=pc.placeAtMe(base,1,false,false);
          if(ref){
            mark.ref=ref;mark.refWorld=world;ref.setDisplayName(mark.title,true);
            Promise.resolve(ref.setPosition(...spot)).then(function(){
              if(mark.ref===ref)mark.placed=true;
            }).catch(function(e){log('Could not place quest marker',e);if(mark.ref===ref)mark.failed=true;});
          }
        }
      }catch(e){log('Could not create quest marker',e);removeQuestReference(mark);}
    }
    if(mark.failed)removeQuestReference(mark);
    if(mark.placed&&mark.ref){mark.placed=false;try{mark.ref.addToMap(false);}catch(e){log('Could not show quest marker',e);removeQuestReference(mark);}}
  }
  function questBearing(mark,world){
    const spot=questSpot(mark,world);
    if(!spot)return mark.title+' \u00b7 '+(mark.map?mark.map.name:mark.cell);
    const pc=sp.Game.getPlayer(),dx=spot[0]-pc.getPositionX(),dy=spot[1]-pc.getPositionY(),dz=spot[2]-pc.getPositionZ();
    const rel=Math.atan2(dx,dy)*180/Math.PI-pc.getAngleZ();
    const arrows=['↑','↗','→','↘','↓','↙','←','↖'];
    return arrows[Math.round(((rel%360)+360)%360/45)%8]+' '+mark.title+' '+Math.round(Math.hypot(dx,dy,dz)/70)+' m';
  }
  sp.on('loadGame',guard('quest marker load',()=>{
    questMarks.forEach(m=>{m.ref=null;});clearQuestMarkers();
  }));
  sp.on('update',guard('quest marker release',tickQuestMarker));
  // <<< quest destination: end <<<

  sp.on('update', guard('party markers', () => {
    const now = Date.now();
    if (now - partyAt < PARTY_EVERY) { return; }
    partyAt = now;

    const list = partyList();
    const want = {};
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (!row || !row.a) { continue; }
      want[String(row.a)] = row;
    }

    tagWants(want);
    const marked = PARTY_MARKERS ? want : {};

    // A marker for everybody in the party, moved to where the server last
    // said they were.
    for (const hex in marked) {
      if (!Object.prototype.hasOwnProperty.call(marked, hex)) { continue; }
      const row = marked[hex];
      const ref = markerFor(hex, String(row.n || 'somebody'));
      if (!ref) { continue; }
      const pos = row.p || [0, 0, 0];
      try {
        const moved = ref.setPosition(Number(pos[0]) || 0, Number(pos[1]) || 0,
                                      Number(pos[2]) || 0);
        if (moved && typeof moved.then === 'function') { moved.then(function () { }, function () { }); }
      } catch (e) { }
    }

    // And nothing left behind for somebody who has gone.
    for (const hex in partyMarks) {
      if (!Object.prototype.hasOwnProperty.call(partyMarks, hex)) { continue; }
      if (marked[hex]) { continue; }
      say('taking the map marker back for ' + hex);
      dropMarker(hex);
    }

    /*
      The overlay draws the strip, so it needs the same list. Handed over
      rather than fetched: the page has no way to read a plugin's variables,
      and this is already the one place that knows when the list changed.
    */
    const cell = list.length ? sp.Game.getPlayer().getParentCell() : null;
    const indoors = !!(cell && cell.isInterior());
    const sig = JSON.stringify(list) + indoors;
    if (sig !== partySaid) {
      partySaid = sig;
      T.js('try{window.thornswoodParty&&window.thornswoodParty.setWhere&&' +
           'window.thornswoodParty.setWhere(' + JSON.stringify(list) + ',' + indoors + ');}catch(e){}');
    }
  }));

  /*
    A DOT ON THE COMPASS FOR EVERYBODY IN YOUR PARTY (#9816), in the strip's
    two colours: green for the same room indoors, gold under the open sky.
    Somebody in another place has none, because their position is in that
    place's own coordinates (#9542). PartyStrip = 0 hides them with the strip.

    Somebody this game is drawing is where it draws them, each frame. Anybody
    further off is where the server last said, which is as good as a compass
    needs at that distance.
  */
  const DOT_INDOORS = 0x9fcf92;
  const DOT_OUTDOORS = 0xe9d19b;
  let dotsSaid = null;

  function partyDots(list) {
    if (!list.length) { return []; }
    const pc = sp.Game.getPlayer();
    const cell = pc ? pc.getParentCell() : null;
    if (!cell) { return []; }
    const color = cell.isInterior() ? DOT_INDOORS : DOT_OUTDOORS;
    const here = String(questWorld()).toLowerCase();
    const dots = [];
    for (const row of list) {
      if (!row || !row.a) { continue; }
      const ref = localRef(parseInt(row.a, 16));
      if (ref && ref.is3DLoaded()) {
        dots.push({ x: Math.round(ref.getPositionX()), y: Math.round(ref.getPositionY()), color });
      } else if (Array.isArray(row.p) && String(row.c).toLowerCase() === here) {
        dots.push({ x: Math.round(Number(row.p[0]) || 0), y: Math.round(Number(row.p[1]) || 0), color });
      }
    }
    return dots;
  }

  sp.on('update', guard('party dots', () => {
    if (typeof sp.setCompassDots !== 'function') { return; }
    const dots = PARTY_STRIP ? partyDots(partyList()) : [];
    const said = JSON.stringify(dots);
    if (said === dotsSaid) { return; }
    dotsSaid = said;
    sp.setCompassDots(dots);
  }));

  /*
    Words above a head, an emote's name on that same line, and the
    speaking mark. The name tag is the client's, and this does not
    touch it: hiding a name leaves the words and the mark where they
    are. One line at a time, for six seconds. The mark is not words.

    THE MARK IS LIVE, the way the microphone at the bottom of your own
    screen is (#2474, Patrick, 12 Oct: "it should be live and reflective
    like the one on your screen"). It is up while their talk key is down,
    gone when it is up, and while it is up it breathes on the same beat as
    yours: full to 58% and back over 1.15 seconds (twPulse in
    thornswood-voice.js). Its colour is the distance they are speaking at,
    the same three colours your own microphone takes while you speak
    (docs/systems/voice.md): whisper pale blue, ordinary white, yell amber.
    Never the party's green, which is the name's alone. It is a round dot
    out of Barlow-SemiBold, Thornswood's own sprite font from the OFL face
    (game\ours, scripts\mods\Build-SpriteFont.py), because the asterisk in
    the client's own Tavern was eleven pixels high. Until #1317 it was
    DIN-Pro-bold, a picture of a commercial face nobody may hand on.
  */
  const HEAD_MS = 6000;
  const HEAD_COLOUR = [0.95, 0.91, 0.82, 0.95];
  const MARK_COLOUR = {
    whisper: [0.62, 0.78, 0.95, 0.95],
    local: [1, 1, 1, 0.95],
    yell: [0.93, 0.68, 0.22, 0.95]
  };
  const MARK_TEXT = '\u2022';            // a bullet, in Barlow-SemiBold.spritefont
  const MARK_FONT = 'Barlow-SemiBold';   // game\ours\Data\Platform\Fonts (#1317)
  const MARK_SIZE = 1.8;                 // nine pixels of dot at 1.0, so sixteen
  const MARK_BEAT_MS = 1150;             // twPulse's 1.15s
  const MARK_LOW = 0.58;                 // twPulse's low point
  const overheadHeads = {};
  const overheadMarks = {};
  let overheadScreen = [1920, 1080];
  let overheadScreenAt = 0;

  function overheadDrop(rec) {
    if (!rec || !rec.id) { return; }
    try {
      if (sp.getTextString(rec.id) === rec.said) { sp.destroyText(rec.id); }
    } catch (e) { }
    rec.id = 0;
    rec.said = '';
  }

  function clearOverhead() {
    for (const records of [overheadHeads, overheadMarks]) {
      for (const key of Object.keys(records)) {
        overheadDrop(records[key]);
        delete records[key];
      }
    }
  }

  /*
    font and size are for the mark (MARK_FONT, MARK_SIZE); words leave them
    out and keep the client's Tavern at half size. The colour is written
    whenever it is not the one last written, which is what lets the mark
    breathe and lets it change colour when the speaker changes distance
    without being made again.
  */
  function overheadPut(rec, x, y, text, colour, font, size) {
    if (rec.id) {
      let ours = false;
      try { ours = sp.getTextString(rec.id) === rec.said; } catch (e) { ours = false; }
      if (ours) {
        try {
          if (text !== rec.said) { sp.setTextString(rec.id, text); rec.said = text; }
          sp.setTextPos(rec.id, x, y);
          if (String(colour) !== rec.colour) { sp.setTextColor(rec.id, colour); rec.colour = String(colour); }
          return;
        } catch (e) { }
      }
      rec.id = 0;
    }
    try {
      rec.id = sp.createText(x, y, text, colour);
      rec.said = text;
      rec.colour = String(colour);
      if (font) { try { sp.setTextFont(rec.id, font); } catch (e3) { } }
      try { sp.setTextSize(rec.id, size || 0.5); } catch (e2) { }
    } catch (e) {
      rec.id = 0;
      rec.said = '';
    }
  }

  /*
    NO SNEAK EYE FOR PEOPLE (#8596). Patrick asked for Skyrim's sneak meter
    to stop answering to other people's characters. On this machine another
    person is an actor the client placed, so the game counted them like any
    NPC: the eye opened when one turned towards you, as if they had spotted
    you. Whether a person noticed you is theirs to roleplay.

    Every two seconds each person the near list names (people online, in
    your cell, within reach) is marked NotShowOnStealthMeter, the game's own
    switch for an actor the meter leaves out. Setting it again is cheap and
    harmless, and doing so every time also catches a character this machine
    placed again after a loading screen. NPCs are not in the near list, so
    the eye still answers to them.
  */
  const STEALTH_EVERY = 2000;
  let stealthAt = 0;
  let stealthMarked = 0;
  function markPeopleOffStealthMeter(now) {
    if (now - stealthAt < STEALTH_EVERY) { return 0; }
    stealthAt = now;
    const near = nearList();
    if (!near) { return 0; }
    let marked = 0;
    for (const hex in near) {
      if (!Object.prototype.hasOwnProperty.call(near, hex)) { continue; }
      const ref = localRef(parseInt(hex, 16));
      if (!ref) { continue; }
      let actor = null;
      try { actor = sp.Actor.from(ref); } catch (e) { actor = null; }
      if (!actor) { continue; }
      try { actor.setNotShowOnStealthMeter(true); marked++; }
      catch (e) { log('stealth meter: could not leave out', hex + ':', e); }
    }
    if (marked !== stealthMarked) {
      say('stealth meter leaves out ' + marked + (marked === 1 ? ' person' : ' people'));
      stealthMarked = marked;
    }
    return marked;
  }
  sp.on('update', guard('stealth-people', () => { markPeopleOffStealthMeter(Date.now()); }));

  /*
    THE SERVER'S FORM ID IS NOT THIS MACHINE'S (#2474). Words and marks come
    keyed by the actor id the server knows, out of the voice feed (the
    gamemode's voiceFeed sends mp's own id). The character standing in front
    of you is a reference the client placed itself, with an id this machine
    gave it, and the two are not the same number: the same split #1275 found
    for the crosshair, which is why the look prompt converts the other way
    through thornswoodSocialServerId. Looking the server's id up as if it
    were this machine's found nobody, or somebody else, so no mark and no
    words ever stood over another person. The client converts it
    (remoteIdToLocalId in worldViewMisc.ts), handed out by the gamemode's
    near script as thornswoodSocialClientId.
  */
  function localRef(serverId) {
    const id = Number(serverId) || 0;
    if (!id) { return null; }
    let local = 0;
    try {
      const convert = globalThis.thornswoodSocialClientId;
      local = typeof convert === 'function' ? (Number(convert(id >>> 0)) || 0) : 0;
    } catch (e) { local = 0; }
    if (!local) { return null; }
    try { return sp.ObjectReference.from(sp.Game.getFormEx(local >>> 0)); }
    catch (e) { return null; }
  }

  /* The head, in screen pixels, or null when it is behind the camera
     or not loaded. Your own line uses the character you are playing. */
  function overheadPoint(key) {
    let refr = null;
    try {
      if (key === 'self') { refr = sp.Game.getPlayer(); }
      else { refr = localRef(key); }
    } catch (e) { refr = null; }
    if (!refr) { return null; }
    let x = 0, y = 0, z = 0, node = false;
    try {
      x = sp.NetImmerse.getNodeWorldPositionX(refr, 'NPC Head [Head]', false);
      y = sp.NetImmerse.getNodeWorldPositionY(refr, 'NPC Head [Head]', false);
      z = sp.NetImmerse.getNodeWorldPositionZ(refr, 'NPC Head [Head]', false);
      node = !(x === 0 && y === 0 && z === 0);
    } catch (e) { node = false; }
    if (!node) {
      try {
        x = refr.getPositionX();
        y = refr.getPositionY();
        z = refr.getPositionZ() + 128;
      } catch (e2) { return null; }
    } else {
      z += 32;
    }
    let p = null;
    try { p = sp.worldPointToScreenPoint([x, y, z]); } catch (e) { return null; }
    const head = p && p[0];
    if (!head || !(head[2] > 0)) { return null; }
    const w = overheadScreen[0], h = overheadScreen[1];
    return {
      x: Math.round(head[0] * w),
      y: Math.round((1 - head[1]) * h)
    };
  }

  /*
    The chat's and voice's messages for the lines above heads: 'head:' with
    the words somebody said near you, 'headclear:' when staff silence them,
    and 'marks:' with who is speaking. True when the message was one of
    those, so the browserMessage handler below returns before its last line,
    which logs whatever nothing took (#3941). These carry other people's
    words and ids, and thornswood-front.log goes up with the session's logs.
    They used to have a browserMessage listener of their own, so the main
    one never knew they were taken and logged every one.
  */
  function overheadMessage(what) {
    if (what.indexOf('headclear:') === 0) {
      const pid = Number(what.slice(10)) || 0;
      for (const k in overheadHeads) {
        if (!Object.prototype.hasOwnProperty.call(overheadHeads, k)) { continue; }
        if (Number(overheadHeads[k].profile) !== pid) { continue; }
        overheadDrop(overheadHeads[k]);
        delete overheadHeads[k];
      }
      return true;
    }
    if (what.indexOf('head:') === 0) {
      let doc = null;
      try { doc = JSON.parse(what.slice(5)); } catch (e) { doc = null; }
      if (!doc || !doc.who || !doc.text) { return true; }
      const key = String(doc.who);
      const had = overheadHeads[key];
      if (had && had.text !== String(doc.text)) { overheadDrop(had); }
      overheadHeads[key] = {
        text: String(doc.text),
        profile: Number(doc.profile) || 0,
        until: Date.now() + HEAD_MS,
        id: had && had.text === String(doc.text) ? had.id : 0,
        said: had && had.text === String(doc.text) ? had.said : ''
      };
      return true;
    }
    if (what.indexOf('marks:') === 0) {
      let list = null;
      try { list = JSON.parse(what.slice(6)); } catch (e) { list = null; }
      if (!Array.isArray(list)) { return true; }
      if (!setNumber('VoiceMarks')) { list = []; }
      const want = {};
      for (let i = 0; i < list.length; i++) {
        const row = list[i];
        if (!row || !row.a) { continue; }
        want[String(row.a)] = row.m === 'whisper' || row.m === 'yell' ? row.m : 'local';
      }
      for (const k in overheadMarks) {
        if (!Object.prototype.hasOwnProperty.call(overheadMarks, k)) { continue; }
        if (want[k]) { overheadMarks[k].mode = want[k]; continue; }
        overheadDrop(overheadMarks[k]);
        delete overheadMarks[k];
      }
      for (const k in want) {
        if (!Object.prototype.hasOwnProperty.call(want, k)) { continue; }
        if (!overheadMarks[k]) { overheadMarks[k] = { mode: want[k], id: 0, said: '' }; }
      }
      return true;
    }
    return false;
  }

  sp.on('update', guard('overhead', () => {
    const now = Date.now();
    let any = false;
    for (const k in overheadHeads) {
      if (!Object.prototype.hasOwnProperty.call(overheadHeads, k)) { continue; }
      if (now >= overheadHeads[k].until) {
        overheadDrop(overheadHeads[k]);
        delete overheadHeads[k];
        continue;
      }
      any = true;
    }
    for (const k in overheadMarks) {
      if (Object.prototype.hasOwnProperty.call(overheadMarks, k)) { any = true; break; }
    }
    if (!any) { return; }
    if (now - overheadScreenAt > 2000) {
      overheadScreenAt = now;
      let w = 0, h = 0;
      try {
        w = Number(sp.Utility.getINIInt('iSize W:Display')) || 0;
        h = Number(sp.Utility.getINIInt('iSize H:Display')) || 0;
      } catch (e) { }
      if (w && h) { overheadScreen = [w, h]; }
    }
    const seen = {};
    // twPulse: full, down to MARK_LOW halfway through the beat, full again.
    const phase = (now % MARK_BEAT_MS) / MARK_BEAT_MS;
    const breath = MARK_LOW + (1 - MARK_LOW) * (0.5 + 0.5 * Math.cos(phase * 2 * Math.PI));
    function drawOne(key) {
      if (seen[key]) { return; }
      seen[key] = true;
      const words = overheadHeads[key];
      const mark = overheadMarks[key];
      const at = overheadPoint(key);
      if (!at) {
        if (words) { overheadDrop(words); }
        if (mark) { overheadDrop(mark); }
        return;
      }
      if (words) { overheadPut(words, at.x, at.y - 28, words.text, HEAD_COLOUR); }
      if (mark) {
        const base = MARK_COLOUR[mark.mode] || MARK_COLOUR.local;
        const colour = [base[0], base[1], base[2], Math.round(base[3] * breath * 100) / 100];
        overheadPut(mark, at.x, at.y - (words ? 46 : 28), MARK_TEXT, colour, MARK_FONT, MARK_SIZE);
      }
    }
    for (const k in overheadHeads) {
      if (Object.prototype.hasOwnProperty.call(overheadHeads, k)) { drawOne(k); }
    }
    for (const k in overheadMarks) {
      if (Object.prototype.hasOwnProperty.call(overheadMarks, k)) { drawOne(k); }
    }
  }));

  /*
   * Jump and sprint.
   *
   * The probe that used to sit here wrote one line per press saying whether
   * the game sent the animation, whether a hook blanked it on the way, or
   * whether the behaviour graph turned it down. It has run, and the answer on
   * 19 September is the same on every press, in Data\Platform\thornswood-
   * front.log:
   *
   *   probe jump: refused, JumpDirectionalStart went through and the
   *   animation graph turned it down. stamina 100 (100%, base 100), speed
   *   369, running yes, in the air no, encumbered no, sneaking no, swimming
   *   no, mounted no, controls on
   *
   *   probe sprint: refused, SprintStart went through and the animation
   *   graph turned it down. stamina 100 (100%, base 100), running yes ...
   *
   * So the key arrives, the game sends the event, nothing blanks it, and the
   * graph says no with full stamina and every control enabled. That is the end
   * of WORKING-NOTES entry 212's diagnosis, which was SunHelm and the server
   * fighting over stamina. Stamina was never the problem.
   *
   * It is not the behaviour files either. The shipped graph was read against
   * the vanilla one it was generated from, Nemesis_0_master.xml, which sits
   * beside it: the two jump transitions, events 637 and 639, carry no
   * condition in either, and the only condition on the sprint transition,
   * event 12, is bSprintOK == 1 in both. A Nemesis patch that gated jump would
   * show up as a condition string in 0_master.hkx that the vanilla file does
   * not have, and the only one there is Precision's, about collision.
   *
   * What is left is the state of the character when the key is pressed, and
   * two states make the graph refuse both events while leaving walking and
   * running working. Neither is ever right for the person's own character:
   *
   *   AI driven   the character is handed to the AI, which walks it where the
   *               keys say and has no jump and no sprint in it. There is no
   *               getter, which is why it has survived every check in this
   *               file, and whoever turns it on is the one meant to turn it
   *               off, so anything that throws or disconnects leaves it on.
   *   IsNPC       a graph variable. Set, the graph takes the branch written
   *               for everybody who is not the person playing, and that branch
   *               has no jump or sprint transition to take.
   *
   * Both are put back where they belong on a two second heartbeat.
   *
   * THAT WAS NOT IT, and this is written here rather than tidied away because
   * the next person will otherwise have the same idea. 1.1.53 shipped the two
   * corrections above and jump and sprint are exactly as broken. The probe
   * lines from that build say why they cannot have been the cause:
   *
   *   jump: refused, JumpDirectionalStart went through and the animation graph
   *   turned it down. stamina 100 (100%), speed 369, running yes, in the air
   *   no, bSprintOK yes, IsNPC no, bIsSynced no, bAnimationDriven no,
   *   controls on
   *
   * Every gate reads clear and both events are still refused. The corrections
   * stay because AI driven has no getter and nothing else keeps it off, but
   * they are not a fix for this and must not be reported as one.
   *
   * #2387, 16 October: the corrections are gone. The real cause was the other
   * launcher's build of MpClientPlugin.dll, replaced by the fork's own client
   * on 20 September (1.1.61.1), after which jump and sprint work. Nothing in
   * the fork writes IsNPC, bSprintOK or AI driven on the local character, and
   * no log since has a line saying a correction had to act. The heartbeat that
   * cleared IsNPC, the per-frame clear and the held sprint gate are removed
   * rather than kept as insurance: a flag put back on a timer hides the next
   * real cause. The probe below still names any gate that reads wrong.
   *
   * The useful part is bSprintOK. It is the ONLY condition on the sprint
   * transition, in 0_master and mt_behavior both. A transition being evaluated
   * cannot refuse with its only condition satisfied, so that transition is not
   * being evaluated at all: the state machine holding it is not the active one,
   * and the jump transitions live in the same place. Which is why the state
   * line now carries bIsInMT, IsFirstPerson, bAttached and currentDefaultState,
   * the four things the shipped graph uses to decide which branch is live.
   *
   * One thing ruled out cheaply and worth not repeating: the behaviour files
   * in the Thornswood game folder are byte for byte the ones in the Steam copy
   * Vortex deploys into, so this is not the folder the launcher builds.
   *
   * That does NOT mean go and try it in Skyrim through Steam. Steam updates
   * its copy on launch and every one of these servers runs a downgraded exe,
   * so that test costs the install, a re-downgrade and an Anniversary upgrade
   * nobody asked for. It was suggested here once and it was wrong.
   *
   * The four variables above answer the same question from an ordinary
   * session. bIsInMT reading no while running means the character is not in
   * the branch that holds jump and sprint, which makes this the graph. All
   * four reading normal while both events are still refused means the graph is
   * in the right place and something between the key and the graph is doing
   * it, which makes it this server. If an offline run is ever genuinely
   * needed, it is this folder's own skse64_loader.exe with MpClientPlugin.dll
   * moved aside under Checks.OffSuffix, and never Steam's copy.
   *
   * bSprintOK is held open separately, while the sprint key is down and
   * Skyrim's own rule says it should be: it is the whole of the game's
   * decision about sprinting and the one condition the graph actually reads.
   *
   * Dying, sitting in anything and riding are left alone. A cart ride is the
   * one time the AI is supposed to have the character, and it is furniture, so
   * notOurs() already names it.
   *
   * The probe stays, quieter. A press that jumps writes nothing; a press the
   * graph still refuses writes one line with the gates beside it, so a fix
   * that stops working says so instead of going quiet.
   */
  const PROBE_WINDOW_MS = 800;    // how long a key press waits for its animation
  const PROBE_GAP_MS = 1500;      // one line per action this often, however hard it is mashed
  const probeSeen = [];           // { name, out, ok, at }, from the hook
  const probePresses = [];        // { kind, at, state }, from the keys
  const probeLast = { jump: 0, sprint: 0 };
  const probeKeys = { jump: -1, sprint: -1, at: 0 };
  // A hook that never runs or always throws would make every press read
  // "no event", which is a verdict. So every line says how the hook is doing.
  let probeHookCalls = 0;
  let probeHookErrors = 0;
  /*
    And whether the flag the whole verdict rests on is ever true.

    "refused" means animationSucceeded came back false. A build where that
    property was not wired would answer false for every event in the game and
    every press would read "refused", which is a diagnosis made of nothing. The
    string is in SkyrimPlatformImpl.dll on this build, so it is real here, but
    a count costs one integer and settles it from the log instead of from a
    grep over a DLL that ships from somewhere else and can change under us.

    Any event at all counts, not only jump and sprint: JumpLand and JumpFall
    come through constantly and those succeed in a game where anything works.
    All-false across thousands is the instrument lying, not the graph refusing.
  */
  let probeHookOk = 0;
  let probeHookNo = 0;
  let probeTallyAt = 0;

  function probeStart(kind, name) {
    return kind === 'jump' ? /^Jump(Standing|Directional)Start/i.test(name) : name === 'SprintStart';
  }

  try {
    // 0x14 to 0x14 is your own character and nobody else's. A handler, told
    // a frame after the game finished the event (#9057): originalEventName
    // is what the game sent, animEventName what it got once every hook
    // script had run ('' when one blanked it), and time is when.
    sp.hooks.sendAnimationEvent.add({
      leave: function (ctx) {
        probeHookCalls++;
        try {
          // Every event that passes through, not only the ones kept below: the
          // tally is about whether the flag answers at all.
          if (ctx.animationSucceeded) { probeHookOk++; } else { probeHookNo++; }
          const name = String(ctx.originalEventName || '');
          if (!/^Jump/i.test(name) && name !== 'SprintStart') { return; }
          probeSeen.push({
            name: name,
            out: String(ctx.animEventName || ''),
            ok: !!ctx.animationSucceeded,
            at: ctx.time
          });
          if (probeSeen.length > 32) { probeSeen.shift(); }
        } catch (e) { probeHookErrors++; }
      }
    }, 0x14, 0x14);
  } catch (e) {
    log('probe: could not hook animation events:', e);
  }

  function probeVerdict(p) {
    for (const s of probeSeen) {
      if (s.at < p.at - 100 || s.at > p.at + PROBE_WINDOW_MS) { continue; }
      if (probeStart(p.kind, s.name)) {
        if (s.out === '') { return 'cancelled, a hook blanked ' + s.name; }
        if (!s.ok) { return 'refused, ' + s.name + ' went through and the animation graph turned it down'; }
        return 'played ' + s.name;
      }
    }
    return 'no event, the game never sent the ' + p.kind + ' animation';
  }

  /* A graph variable a build might not have must not take the caller down
     with it. False is the answer that makes everything below do nothing. */
  function varBool(pc, name) {
    try { return !!pc.getAnimationVariableBool(name); } catch (e) { return false; }
  }

  /* The same read for the log, where "not in this build" and "no" are not the
     same answer and telling them apart is the whole point of the line. */
  function varText(pc, name) {
    try { return pc.getAnimationVariableBool(name) ? 'yes' : 'no'; } catch (e) { return 'unknown'; }
  }

  function varInt(pc, name) {
    try { return String(pc.getAnimationVariableInt(name)); } catch (e) { return 'unknown'; }
  }

  // ==== broken limbs (#1383) ====
  /*
    A BROKEN LEG REFUSES SPRINT, the half of a break that is not an actor
    value. docs/systems/injury.md: "A leg: ... sprint is refused." The server
    keeps the break on the character and its screen script hands this file
    globalThis.thornswoodBrokenLimbs, { leg }, the same way it hands
    thornswoodHurtCare. The -8 speed and the -0.15 melee already ride on the
    skills panel, and a broken arm's dearer block is charged by the server
    when it charges the block (gamemode.js, BLOCK.brokenArm), so nothing of
    the arm is done here.

    bSprintOK is the only condition on the sprint transition (see
    holdSprintGate below, measured on 20 September), so with a broken leg the
    gate is held SHUT while the sprint key is down instead of open, and a
    sprint already running is stopped. The game's own refusals work the same
    way: over encumbered, out of stamina.

    Both callers run under guard(), so a call the game refuses reaches the
    guard's log rather than being swallowed here. Self contained, with sp
    handed in, so game/tests/test-1383-limbs-brews.js can run it over a fake sp.
  */
  const brokenLimbs = (function (sp) {
    const TELL_EVERY_MS = 30000;
    let toldLegAt = 0;

    function leg() {
      const l = globalThis.thornswoodBrokenLimbs;
      return !!(l && l.leg);
    }

    /* Shut the sprint gate on a broken leg. True when it did, so the caller
       does not hold the gate open again on the same frame. */
    function refuseSprint(pc) {
      if (!pc || !leg()) { return false; }
      if (pc.getAnimationVariableBool('bSprintOK')) { pc.setAnimationVariableBool('bSprintOK', false); }
      if (pc.isSprinting()) { sp.Debug.sendAnimationEvent(pc, 'SprintStop'); }
      const now = Date.now();
      if (now - toldLegAt > TELL_EVERY_MS) {
        toldLegAt = now;
        sp.Debug.notification('Your broken leg will not take a sprint.');
      }
      return true;
    }

    return { refuseSprint: refuseSprint, leg: leg };
  })(sp);
  // ==== end broken limbs ====

  // >>> held down: begin >>>
  /*
    HELD DOWN (#7705). Going down plays the bleedout pose on your own
    character (the thornswoodDown property's script in gamemode.js), and
    walking in that pose is the crawl. The pose is only an animation, not
    Skyrim's own bleedout, so any event that takes the animation graph out
    of it stood the body up, able to run but not to fight: a stagger (the
    server's own Break and Wreck sent one to downed people until #7705, and
    the fork's #57 plays one that comes over the network), a hit's recoil, a
    jump, a sprint, a change of stance, or a forced return to the default
    state. While the script's sp.storage.thornswoodDown is set, those are
    blanked on 0x14, your own character, so the game never starts them.
    BleedoutStart and BleedoutStop are the script's own and always pass.

    WHAT IS REFUSED IS WHAT LEAVES THE POSE (#9717). The list was the events
    people had been seen using, and it missed swimming: on Main on 16 Dec a
    person went down at the edge of the water in Windhelm's sewers, walked
    in, and SwimStart took the graph to Swim_State; swimStop then took it to
    Default_State, and they walked about upright until the clock ran out. So
    the list is now every event the human graph (meshes\actors\character,
    Skyrim - Animations.bsa, read on the box on 22 Dec) has leading out of
    BleedOut_State: its parent state machine's transitions from any state
    and Master_Behavior's above it. Swimming, every jump, fall and landing, a
    ward break, a horse or a dragon, the scene idles, a feed or a kill move
    on you, and a werewolf or vampire lord change. Left through on purpose:
    Ragdoll, RagdollInstant, DeathAnim and Dismount_ATR, the death itself,
    which arrives while the down is still set; and bleedOut_TransOutEnd,
    the end of the script's own BleedoutStop.

    The blanking is a hook script (#9057), run on the game's own thread, so
    the flag is copied out of sp.storage once a frame in update into
    hooksStorage as tw.heldDown, the number of this down. Each name refused
    is said once a down, and so is each other event the graph took while
    down, so the session logs say what a downed body did: the script hands
    those lines back in tw.heldDownSaid and update says them.

    The block between the markers is lifted out by
    game/tests/test-7705-down-way-out.js, which drives it against a fake
    skyrimPlatform. Moving the markers moves the test.
  */
  const DOWN_REFUSED = new RegExp('^(' + [
    'stagger', 'recoil', 'WardBreak', 'Jump', 'Swim', 'Horse', 'DragonMount',
    'SprintStart', 'SneakStart', 'SneakStop',
    'IdleForceDefaultState', 'IdleStop', 'IdleHandCut', 'IdlePresentSkeletonKey', 'IdleReadElderScroll',
    'IdleMesmerize', 'IdleWerewolfTransformation', 'IdleVampireLordTransformation', 'IdleWalkingCameraStart',
    'IdleDLC2TentacleWarpBook', 'pa_', 'KillMove', 'VampireFeedStanding', 'VampireLordChangePlayer', 'DLC01WalkForward'
  ].join('|') + ')', 'i');
  let heldDown = false;
  let downs = 0;

  sp.on('update', guard('held down', () => {
    // Skyrim Platform returns a callable placeholder for unset storage keys.
    const d = sp.storage.thornswoodDown === true;
    if (d !== heldDown) {
      heldDown = d;
      if (d) { sp.hooksStorage.set('tw.heldDown', ++downs); } else { sp.hooksStorage.erase('tw.heldDown'); }
      say('held down: ' + (d ? 'down, refusing what would stand you up' : 'up, nothing refused'));
    }
    const lines = sp.hooksStorage.pop('tw.heldDownSaid');
    if (typeof lines !== 'string') { return; }
    lines.split('\n').forEach((line) => { if (line) { say('held down: ' + line); } });
  }));

  try {
    sp.hooks.sendAnimationEvent.add([
      'var REFUSED = ' + DOWN_REFUSED.toString() + ';',
      'var down = 0;',
      'var said = {};',
      'function tell(key, line) {',
      '  if (said[key]) { return; }',
      '  said[key] = true;',
      '  hooksStorage.append("tw.heldDownSaid", line + "\\n");',
      '}',
      'function enter(ctx) {',
      '  var now = hooksStorage.get("tw.heldDown");',
      '  if (typeof now !== "number") { return; }',
      '  if (now !== down) { down = now; said = {}; }',
      '  var name = String(ctx.animEventName || "");',
      '  if (!name || /^Bleedout/i.test(name)) { return; }',
      '  if (REFUSED.test(name)) {',
      '    ctx.animEventName = "";',
      '    tell(name, "refused " + name);',
      '    return;',
      '  }',
      '  tell("+" + name, "let " + name + " through");',
      '}'
    ].join('\n'), 0x14, 0x14);
  } catch (e) {
    log('held down: could not hook animation events, so a stagger can still stand a downed body up:', e);
  }
  // <<< held down: end <<<

  /*
    THE DOWN SCREEN, the approved HUD drawing: red at the edges, DOWN, the
    time until the wake and its bar, and the key that gives up, pressed twice
    (R234). The clock is the server's reading, counted on from when it came
    (sp.storage.thornswoodDownClock, the thornswoodDown property's script);
    held by staff it stands still and says whose hand is on it. Your wounds
    panel has the same clock and button, so this is off the screen while that
    or any other panel or menu is up.
  */
  const GIVE_UP_MS = 4000;
  let downShown = '';
  let downDrawnAt = 0;
  let giveUpUntil = 0;

  function downClock() {
    if (sp.storage.thornswoodDown !== true) { return null; }
    const c = sp.storage.thornswoodDownClock;
    if (!c || typeof c !== 'object' || !(c.of > 0)) { return null; }
    const left = c.heldBy ? c.left : Math.max(0, c.left - (Date.now() - c.since));
    return { left: left, of: c.of, heldBy: String(c.heldBy || ''), ko: c.ko === true };
  }

  function drawDown() {
    const c = downClock();
    if (!c) { giveUpUntil = 0; }
    const over = c ? lookCoveredBy() : '';
    let doc = null;
    if (c && (!over || over === 'the chat panel')) {
      const s = Math.ceil(c.left / 1000);
      doc = { t: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), w: Math.min(100, Math.round(c.left / c.of * 1000) / 10),
              k: lookKey('Treat'), g: Date.now() < giveUpUntil ? 'Press again to give up' : 'Give up', h: c.heldBy ? 'Held by ' + c.heldBy : '', n: c.ko ? 'KNOCKED OUT' : 'DOWN' };
    }
    const sig = doc ? [doc.t, doc.k, doc.g, doc.h, doc.n].join('|') : '';
    if (sig === downShown) { return; }
    if (T.js('(function(doc){' +
             'var d=document.getElementById("ts-down");' +
             'if(!doc){if(d){d.style.display="none";}return;}' +
             'if(!d){d=document.createElement("div");d.id="ts-down";d.style.cssText=' + JSON.stringify(DOWN_CSS) + ';' +
             'd.innerHTML=' + JSON.stringify(DOWN_HTML) + ';document.body.appendChild(d);}' +
             'var put=function(n,w){d.querySelector("[data-d="+n+"]").textContent=w;};' +
             'put("t",doc.t);put("k",doc.k);put("g",doc.g);put("h",doc.h);put("n",doc.n);' +
             'd.querySelector("[data-d=r]").style.display=doc.n==="DOWN"?"":"none";' +
             'd.querySelector("[data-d=w]").style.width=doc.w+"%";d.style.display="";' +
             '})(' + JSON.stringify(doc) + ');')) { downShown = sig; }
  }
  const DOWN_CSS = '--p:min(calc(100vw / 1280),calc(100vh / 720));position:fixed;left:0;top:0;right:0;bottom:0;' +
    'z-index:2147482800;pointer-events:none;text-align:center;font-family:Georgia,serif;color:#efe4cc;' +
    'text-shadow:0 2px 4px rgba(0,0,0,.95);background:radial-gradient(ellipse at center,transparent 35%,rgba(110,10,10,.55))';
  const DOWN_HTML =
    '<div style="position:absolute;left:50%;top:calc(50vh - 110 * var(--p));transform:translateX(-50%);white-space:nowrap">' +
    '<div style="font-size:calc(34 * var(--p));color:#e0645a;letter-spacing:.1em" data-d="n"></div>' +
    '<div data-d="t" style="font-size:calc(26 * var(--p));font-variant-numeric:tabular-nums"></div>' +
    '<div style="width:calc(260 * var(--p));height:calc(6 * var(--p));background:rgba(0,0,0,.6);margin:calc(6 * var(--p)) auto">' +
    '<div data-d="w" style="height:100%;background:#e0645a;transition:width 1s linear"></div></div>' +
    '<div data-d="h" style="font-size:max(12px,calc(13 * var(--p)));color:#e9d19b"></div>' +
    '<div data-d="r" style="font-size:max(12px,calc(13 * var(--p)));color:rgba(239,228,204,.85)">' +
    '<span data-d="k" style="display:inline-block;border:calc(1.5 * var(--p)) solid rgba(217,171,82,.75);border-radius:calc(4 * var(--p));' +
    'padding:calc(1 * var(--p)) calc(5 * var(--p));margin-right:calc(6 * var(--p));color:#d9ab52;font-size:max(12px,calc(12 * var(--p)))"></span>' +
    '<span data-d="g"></span></div></div>';

  sp.on('update', guard('down screen', () => {
    const now = Date.now();
    if (now - downDrawnAt < 200) { return; }
    downDrawnAt = now;
    if (!T.ready) { downShown = ''; return; }
    drawDown();
  }));

  /* The treat key while you are down: pressed twice, it gives up. */
  function giveUpPress(e) {
    const c = downClock();
    // Somebody knocked out gets up alone: there is nothing to give up.
    if (!lookMatches('Treat', e) || !c || c.ko || anyClaim() || busyMenuOpenNow()) { return false; }
    if (Date.now() < giveUpUntil) { giveUpUntil = 0; tellServer('/treat me giveup'); }
    else { giveUpUntil = Date.now() + GIVE_UP_MS; }
    drawDown();
    return true;
  }

  /**
   * A broken leg holds the sprint gate shut while the sprint key is down
   * (#1383). bSprintOK is the only condition on the sprint transition, in
   * 0_master and in mt_behavior both, so with it shut SprintStart is refused
   * however much stamina there is. Nothing here holds the gate open any more
   * (#2387): that chased another launcher's client, which the fork replaced.
   */
  let sprintHeldSince = 0;   // while the sprint key is down, and only then
  function holdSprintShut() {
    if (!sprintHeldSince || !brokenLimbs.leg()) { return; }
    // A release this file never saw, because a menu or the wheel took the
    // keyboard mid press. Eight seconds is longer than anybody sprints in one
    // hold and short enough that it cannot stay stuck.
    if (Date.now() - sprintHeldSince > 8000) { sprintHeldSince = 0; return; }
    brokenLimbs.refuseSprint(sp.Game.getPlayer());
  }

  function probeState() {
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return 'no character'; }
    const bits = [];
    const yn = (b) => (b ? 'yes' : 'no');
    function ask(label, fn) {
      try { bits.push(label + ' ' + fn()); } catch (e) { bits.push(label + ' unknown'); }
    }
    ask('stamina', () => Math.round(pc.getActorValue('Stamina')) + ' (' +
      Math.round(pc.getActorValuePercentage('Stamina') * 100) + '%, base ' +
      Math.round(pc.getBaseActorValue('Stamina')) + ')');
    ask('regen', () => pc.getActorValue('StaminaRate') + ' x ' + pc.getActorValue('StaminaRateMult') + '%');
    ask('speed', () => Math.round(pc.getAnimationVariableFloat('Speed')));
    ask('running', () => yn(pc.isRunning()));
    ask('sprinting', () => yn(pc.isSprinting()));
    ask('in the air', () => yn(pc.getAnimationVariableBool('bInJumpState')));
    ask('encumbered', () => yn(pc.isOverEncumbered()));
    ask('sneaking', () => yn(pc.isSneaking()));
    ask('swimming', () => yn(pc.isSwimming()));
    ask('mounted', () => yn(pc.isOnMount()));
    ask('weapon out', () => yn(pc.isWeaponDrawn()));
    // The gates themselves, so a line that says "refused" also says which one
    // said no rather than leaving the next reader to run the whole thing again.
    ask('bSprintOK', () => varText(pc, 'bSprintOK'));
    ask('IsNPC', () => varText(pc, 'IsNPC'));
    ask('bIsSynced', () => varText(pc, 'bIsSynced'));
    ask('bAnimationDriven', () => varText(pc, 'bAnimationDriven'));
    /*
      Which branch of the graph the character is actually in.

      Those four above all came back clear on 19 September and both events were
      still refused, with bSprintOK yes and SprintStart turned down anyway. That
      is the interesting part: bSprintOK is the ONLY condition on the sprint
      transition, in 0_master and in mt_behavior both, so a transition that is
      being evaluated cannot refuse with it set. It follows that the transition
      is not being evaluated, which means the state machine holding it is not the
      active one, and the jump transitions live in the same place.

      These four are what decide that. bIsInMT is a condition in the shipped
      graph in as many words. bAttached and currentDefaultState gate the attach
      of the sub-behaviours in four separate conditions. IsFirstPerson picks
      between two whole branches. None of them is forced here: they belong to
      the graph and writing them would be lying to it. They are read so the next
      line says which branch the character was in when it said no.
    */
    ask('bIsInMT', () => varText(pc, 'bIsInMT'));
    ask('IsFirstPerson', () => varText(pc, 'IsFirstPerson'));
    ask('bAttached', () => varInt(pc, 'bAttached'));
    ask('currentDefaultState', () => varInt(pc, 'currentDefaultState'));
    const theirs = notOurs();
    if (theirs) { bits.push(theirs); }
    const off = readControlsNow();
    bits.push(off.length ? 'controls off [' + off.join(', ') + ']' : 'controls on');
    return bits.join(', ');
  }

  sp.on('buttonEvent', guard('jump and sprint keys', (e) => {
    // By the game's own name for the control, so a rebound key still counts.
    // The key codes are the fallback for an event that arrives without one.
    let kind = '';
    if (e.userEventName === 'Jump' || (!e.userEventName && e.code === probeKeys.jump)) { kind = 'jump'; }
    if (e.userEventName === 'Sprint' || (!e.userEventName && e.code === probeKeys.sprint)) { kind = 'sprint'; }
    if (!kind) return;

    // Sprint is a hold, not a press: a broken leg holds the gate shut for as
    // long as somebody is holding the key (#1383).
    if (kind === 'sprint') {
      if (e.isUp) { sprintHeldSince = 0; }
      else if (e.isDown && !sprintHeldSince) { sprintHeldSince = Date.now(); }
      // A broken leg (#1383): shut on the press itself, the frame the graph
      // reads the gate, not only on the next update.
      if (e.isDown && !e.isUp && brokenLimbs.leg()) {
        const legPc = sp.Game.getPlayer();
        if (legPc) { brokenLimbs.refuseSprint(legPc); }
      }
    }

    if (!e.isDown || e.isUp) return;
    // The chat or the wheel has the keyboard, or a menu does: not a jump.
    if (anyClaim() || busyMenuOpen()) return;

    const now = Date.now();
    if (now - probeLast[kind] < PROBE_GAP_MS) return;
    probeLast[kind] = now;
    probePresses.push({ kind: kind, at: now, state: '', moving: true });
  }));

  sp.on('update', guard('jump and sprint', () => {
    const now = Date.now();
    if (now - probeKeys.at > 30000) {
      const first = !probeKeys.at;
      probeKeys.at = now;
      try { probeKeys.jump = sp.Input.getMappedKey('Jump', 0); } catch (e) { }
      try { probeKeys.sprint = sp.Input.getMappedKey('Sprint', 0); } catch (e) { }
      if (first) {
        say('jump and sprint: jump is key ' + probeKeys.jump + ', sprint is key ' +
            probeKeys.sprint + '. Every press writes a line now, the one that worked as ' +
            'well as the one that did not, with which branch of the graph the character ' +
            'was in and how many animations have succeeded at all.');
      }
    }

    holdSprintShut();

    // The character is only fetched on a frame that has a press to resolve.
    let pc = null;
    if (probePresses.length) {
      try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    }

    if (!probePresses.length) return;
    for (const p of probePresses) {
      if (!p.state) {
        p.state = probeState();
        try { p.moving = pc ? pc.getAnimationVariableFloat('Speed') > 1 : true; } catch (e) { p.moving = true; }
      }
    }
    while (probePresses.length && now - probePresses[0].at >= PROBE_WINDOW_MS) {
      const p = probePresses.shift();
      const verdict = probeVerdict(p);
      /*
        A press that worked is written down too, and it was a mistake to hide
        it. The last run wrote nothing but "refused", which reads as a graph
        turning everything down, and it was impossible to tell from the log
        whether this file had ever seen a jump succeed on any machine. One line
        per action per 1.5 s is already the limit, so it is not much noise and
        it is the difference between a measurement and an assumption.
      */
      // A sprint key pressed standing still is Skyrim saying no, not a bug, and
      // it is most of what anybody presses. That one still goes unsaid.
      if (p.kind === 'sprint' && !p.moving && verdict.indexOf('no event') === 0) { continue; }
      say(p.kind + ': ' + verdict + '. ' + p.state + '. hook saw ' +
          probeHookCalls + ' events, ' + probeHookOk + ' of them succeeded and ' +
          probeHookNo + ' did not' +
          (probeHookErrors ? ', and threw ' + probeHookErrors + ' times' : ''));
    }
  }));

  // >>> fishing rod: begin >>>
  /*
    THE ROD IN THE HAND (the Server Mechanics package's fishingAnimation.ts,
    21 Dec 2026). The fishing plugin's rod is a thing of its own that stands
    at the fishing marker and plays the cast, the bite and the catch, with the
    person stood behind it in first person. The plugin's own quest, which
    would hand out its own fish, never runs: the server answers the press.

    What the server's view says (T.fishingView, called by the view's script,
    game/gamemode/fishing.ts) drives it: waiting stands the rod and casts,
    playing is the bite, a result ends it. That script also holds the body's
    controls off while the line is out and names them held (#2620); nothing
    here switches a control. Nothing runs a frame while nobody
    fishes: each step asks for the next frame itself.

    Every Skyrim Platform object belongs to the frame that asked for it, so
    what is kept is form ids, and a moveTo's answer only sets a mark.

    The block between the markers is lifted out by
    game/tests/test-package-fishing.js, so moving the markers moves the test.
  */
  const fishingRod = (function () {
    const PLUGIN = 'ccBGSSSE001-Fish.esm';
    const SPOTS = [0x806, 0x89f, 0x8a6, 0x8d0, 0x8d1];
    const STAND_MS = 10000;     // the rod loads in this or the cast is given up
    const FROM_SUPPLIES = 64;   // a staff spot has no marker: this far in front of it
    let supplies = 0;           // the supplies last pressed, in this game's own id
    let scene = null;

    function refOf(id) { return sp.ObjectReference.from(sp.Game.getFormEx(id)); }

    function pressed(target, base) {
      const local = base & 0xfff;
      if (SPOTS.indexOf(local) < 0) { return false; }
      const form = sp.Game.getFormFromFile(local, PLUGIN);
      if (!form || form.getFormID() !== base) { return false; }
      supplies = target;
      return true;
    }

    /* Why this body cannot fish now, or ''. */
    function busy(pc) {
      if (pc.isInCombat()) { return 'You cannot fish while fighting.'; }
      if (pc.isOnMount()) { return 'You cannot fish from the saddle.'; }
      if (pc.getSitState() !== 0) { return 'Stand up to fish.'; }
      return '';
    }

    function giveUp(why) {
      stop();
      if (why) { note(why); }
      tellServer('/fishing cancel');
    }

    function start(view) {
      stop();
      const pc = sp.Game.getPlayer(), at = supplies ? refOf(supplies) : null;
      const marker = at && (view.placed ? at : at.getLinkedRef(null));
      const fx = sp.Game.getFormFromFile(parseInt(view.rod, 16), PLUGIN);
      if (!pc || !marker || !fx) { log('fishing: no', !pc ? 'body' : !marker ? 'marker at the supplies' : 'rod', 'to cast with'); giveUp('The rod could not be cast here.'); return; }
      const why = busy(pc);
      if (why) { giveUp(why); return; }
      const rod = marker.placeAtMe(fx, 1, false, true);
      if (!rod) { log('fishing: the rod could not be made'); giveUp('The rod could not be cast here.'); return; }
      const mine = scene = {
        token: view.token, rod: rod.getFormID(), stood: false, shown: false, cast: false, failed: '',
        until: Date.now() + STAND_MS, endAt: 0,
        first: pc.getAnimationVariableBool('IsFirstPerson')
      };
      pc.sheatheWeapon();
      sp.Game.forceFirstPerson();
      const yaw = view.placed ? marker.getAngleZ() * Math.PI / 180 : 0, out = view.placed ? FROM_SUPPLIES : 0;
      const x = out * Math.sin(yaw), y = out * Math.cos(yaw);
      Promise.all([pc.moveTo(marker, x, y, 0, true), rod.moveTo(marker, x, y, 0, true)])
        .then(() => { mine.stood = true; }, (e) => { mine.failed = String(e); });
      sp.once('update', guard('fishing rod', () => step(mine)));
    }

    function step(mine) {
      if (scene !== mine) { return; }
      if (mine.endAt) {
        if (Date.now() >= mine.endAt) { stop(); return; }
      } else if (!mine.cast) {
        if (mine.failed || Date.now() > mine.until) {
          log('fishing: the rod did not stand:', mine.failed || 'not loaded in ' + STAND_MS + ' ms');
          giveUp('The rod could not be cast here.');
          return;
        }
        const rod = mine.stood ? refOf(mine.rod) : null;
        if (rod && !mine.shown) { rod.enableNoWait(false); mine.shown = true; }
        else if (rod && rod.is3DLoaded()) {
          rod.setAnimationVariableFloat('iFishPopulation', 3);
          rod.playAnimation('Reset');
          if (rod.playAnimation('Cast')) { mine.cast = true; tellServer('/fishing cast ' + mine.token); }
        }
      }
      // Once the line is out, only the end of a catch needs another frame.
      if (!mine.cast || mine.endAt) { sp.once('update', guard('fishing rod', () => step(mine))); }
    }

    function bite() {
      const rod = refOf(scene.rod);
      if (!rod) { giveUp('The rod is gone.'); return; }
      rod.setAnimationVariableFloat('iFishBite', 3);
      rod.playAnimation('BiteFish');
    }

    function finish(caught) {
      const mine = scene;
      mine.endAt = Date.now() + 1000;
      sp.once('update', guard('fishing rod', () => step(mine)));
      const rod = refOf(mine.rod);
      if (rod) { rod.playAnimation(caught ? 'CatchSuccess' : 'CatchFail'); }
    }

    function stop() {
      const was = scene;
      if (!was) { return; }
      scene = null;
      const rod = refOf(was.rod);
      if (rod) {
        rod.disableNoWait(false);
        rod.delete().catch((e) => log('fishing: the rod was not taken away:', e));
      }
      if (!was.first) { sp.Game.forceThirdPerson(); }
    }

    /*
      The page closed. Its message comes as a tick task, where the engine
      refuses every game call ("can't be called in this context"), so the
      cast that was closed is ended in the next update (#10366).
    */
    function closed() {
      const was = scene;
      if (was) { sp.once('update', guard('fishing rod', () => { if (scene === was) { stop(); } })); }
    }

    function view(v) {
      if (!v.open) { stop(); return; }
      if (v.stage === 'waiting') { start(v); return; }
      if (!scene || scene.token !== v.token) { return; }
      if (v.stage === 'playing') { bite(); }
      else if (v.stage === 'result') { finish(v.caught === true); }
    }

    return { pressed: pressed, view: view, closed: closed };
  })();
  T.fishingRod = fishingRod;
  T.fishingView = guard('fishing view', fishingRod.view);
  // <<< fishing rod: end <<<

  /*
    ---------------------------------------------------- no bounty for anything

    Patrick, 11 October (#502): "there should be no bounties at all added
    when killing NPCs". Then on 12 October, the same issue: no bounty for
    anything, killing, attacking, theft, pickpocketing or trespass, "the
    whole bounty system should be removed in its entirety". Guards are
    people now, and no NPC guard comes back.

    WHERE A BOUNTY CAME FROM, measured on 12 October. Nothing Thornswood
    wrote adds one: no line of the gamemode, these plugins or the fork's
    server calls modCrimeGold or setCrimeGold. It is Skyrim's own crime
    system, running here in each person's game. A crime against a member of
    a faction that tracks crime, or against something it owns, adds that
    faction's gold for the crime to its bounty: murder, assault, trespass,
    pickpocketing, theft, escaping jail and being seen to turn into a
    werewolf. A faction on Use Defaults takes the amounts from the game's
    settings and the rest carry their own (CrimeFactionReach, the Companions,
    the Skaal), so zeroing the settings would have left some, and the answer
    is on each faction instead, in two parts of its record. The six ignore
    flags are the Creation Kit's "ignore crimes against non-members": a
    member of the faction who sees a crime of that kind against somebody of
    another crime faction does not report it. A crime against the faction's
    own members is the seventh flag, "do not report crimes against members",
    and without it every crime against a hold's own people was still
    reported to the hold (#6718: your own clothes, dropped and picked up in
    Belethor's, were taken from one of Whiterun's own people in front of
    him and charged as theft, while the log said 83 of 83 took the six).
    Skyrim's own records pair them the same way where a faction is meant to
    report nothing: the Thieves Guild's crime faction, Serana's and most of
    the Dark Brotherhood's contracts carry all seven, and the Companions,
    who settle their own fights, carry the seventh alone.

    Every faction that tracks crime is listed, 83 of them, read out of the
    load order by scripts\dev\Build-CrimeTable.py; game\data\crime-factions.json
    says what each one charged. Escape has no flag, and the game adds it only
    to somebody it jailed, which it does to nobody here: there is no NPC
    guard, and the json lists every script that sends anybody to jail or adds
    gold by itself, and why none of them can run.

    WHAT THE FLAGS DO NOT DO (#10415). The game asks them in one check, and
    trespass (breaking a lock in front of somebody is one) and murder never
    make it, so with all seven set those two were still charged. What takes
    the bounty away is the engine (NoBounty.cpp in the fork's
    skyrim-platform): no crime is charged and no bounty can be stored. The
    flags stay for what else they decide: a theft, a blow or a picked pocket
    that a faction ignores is not reported to it at all.

    WHEN. A faction's flags are the game's own record, so they are set once
    a game is loaded, which is when the world this session plays in starts,
    and before that no crime can be committed. Each one is read back and the
    log says how many took all seven, so the line is a measurement and not a
    hope.
  */
  // Murder, assault, stealing, trespass, pickpocket and werewolf against
  // somebody of another crime faction, then any crime against a member, as
  // the FACT record and SKSE's SetFactionFlag number them.
  const IGNORE_CRIMES = [0x80, 0x100, 0x200, 0x400, 0x2000, 0x10000, 0x800];

  function noBounty() {
    const NO_BOUNTY_FACTIONS = clientTable('NO_BOUNTY_FACTIONS');
    const took = [], absent = [], refused = [];
    for (let i = 0; i < NO_BOUNTY_FACTIONS.length; i++) {
      const row = NO_BOUNTY_FACTIONS[i];
      let f = null;
      try { f = sp.Faction.from(sp.Game.getFormFromFile(row[0], row[1])); } catch (e) { f = null; }
      if (!f) { absent.push(row[2]); continue; }
      try {
        let all = true;
        for (let j = 0; j < IGNORE_CRIMES.length; j++) {
          f.setFactionFlag(IGNORE_CRIMES[j]);
          if (!f.isFactionFlagSet(IGNORE_CRIMES[j])) { all = false; }
        }
        if (all) { took.push(row[2]); }
        else { refused.push(row[2] + ' (the flags did not stay)'); }
      } catch (e) {
        refused.push(row[2] + ' (' + e + ')');
      }
    }
    say('no bounty for any crime: ' + took.length + ' of ' + NO_BOUNTY_FACTIONS.length +
        ' crime factions now ignore murder, assault, theft, trespass, pickpocketing and werewolves,' +
        ' against their own members and everybody else' +
        (absent.length ? '; not in this load order: ' + absent.join(', ') : '') +
        (refused.length ? '; REFUSED: ' + refused.join(', ') : ''));
  }

  sp.on('loadGame', guard('no bounty', noBounty));

  /*
    The town gates are no longer opened here (#2484). Bethesda ships the
    Whiterun main gate (1b1f1) and Riften's two outer leaves (42284, 42286)
    locked, and this used to unlock them every thirty seconds. Thornswood-Last.esp
    (scripts/mods/Build-LastPlugin.py, GATES) now carries the three without
    their lock, so they load unlocked. A claimed gate is still locked by the
    property block's lock script (#615).
  */
  /*
    WHICH MENUS ARE UP, FROM THE GAME'S OWN EVENTS. Issue 1033.

    The pulse below names the open menus when isInMenuMode says there is one.
    It used to find them by asking isMenuOpen for each of these 28 names, one
    after another in the same frame as its other asks, every five seconds
    while any menu was up; the #963 audit measured the pulse's worst single
    call at 122 ms. The game says when a menu opens and closes, so the names are kept
    here as menuOpen and menuClose come, and the pulse reads them without
    asking the game anything.
  */
  const PULSE_MENUS = [
    'Console', 'Console Native UI Menu', 'Loading Menu', 'Main Menu',
    'MessageBoxMenu', 'Dialogue Menu', 'RaceSex Menu', 'InventoryMenu',
    'MagicMenu', 'MapMenu', 'StatsMenu', 'ContainerMenu', 'Journal Menu',
    'Sleep/Wait Menu', 'Crafting Menu', 'Book Menu', 'Lockpicking Menu',
    'Barter Menu', 'FavoritesMenu', 'TweenMenu', 'Fader Menu',
    'LoadWaitSpinner', 'Training Menu', 'GiftMenu', 'Quantity Menu',
    'Tutorial Menu', 'Credits Menu', 'TitleSequence Menu'
  ];
  const pulseMenusUp = {};
  sp.on('menuOpen', guard('pulse menu open', (e) => {
    if (e && e.name) { pulseMenusUp[e.name] = true; }
  }));
  sp.on('menuClose', guard('pulse menu close', (e) => {
    if (e && e.name) { delete pulseMenusUp[e.name]; }
  }));

  // #8574: compare the local engine flag with the tester's compass and music.
  // Only log changes. A load or an unavailable player leaves the duration unknown.
  const COMBAT_CUE_SAMPLE_MS = 500;
  let combatCueSampleAt = null;
  let combatCueWasActive = null;
  let combatCueActiveSince = null;
  function resetCombatCueTrace() {
    combatCueSampleAt = null;
    combatCueWasActive = null;
    combatCueActiveSince = null;
  }
  sp.on('loadGame', resetCombatCueTrace);
  function traceCombatCue(now) {
    if (!globalThis.__thornswoodInWorld) {
      if (combatCueSampleAt !== null) { resetCombatCueTrace(); }
      return;
    }
    if (combatCueSampleAt !== null && now < combatCueSampleAt) { resetCombatCueTrace(); }
    if (combatCueSampleAt !== null && now - combatCueSampleAt < COMBAT_CUE_SAMPLE_MS) { return; }
    combatCueSampleAt = now;

    let active = null;
    try {
      const player = sp.mpClientPlugin.isConnected() && sp.Game.getPlayer();
      if (player) { active = player.isInCombat(); }
    } catch (e) { /* The player can be unavailable while the game changes worlds. */ }
    if (active === combatCueWasActive) { return; }

    if (active === true) {
      combatCueActiveSince = now;
      log(combatCueWasActive === null
        ? 'combat cue: native player combat already active at first sample'
        : 'combat cue: native player combat entered');
    } else {
      if (active === false && combatCueActiveSince !== null) {
        log('combat cue: native player combat cleared after ' + (now - combatCueActiveSince) + ' ms');
      }
      combatCueActiveSince = null;
    }
    combatCueWasActive = active;
  }

  sp.on('update', guard('pulse', () => {
    logOwnerOutfitTransition();
    logOwnerOutfitChecks();
    logCleanerRemoval();
    logViewCorrections();
    // One pass through the handlers is one frame. See frameWent above.
    frameWent();

    const now = Date.now();
    traceCombatCue(now);
    if (!lastPulse) { lastPulse = now; return; }
    if (now - lastPulse < 5000) { return; }
    lastPulse = now;
    logViewCorrectionCount();

    let focused = 'unknown';
    try { focused = sp.browser.isFocused() ? 'yes' : 'no'; } catch (e) { }
    let menu = 'unknown';
    try { menu = sp.Utility.isInMenuMode() ? 'yes' : 'no'; } catch (e) { }

    // Which menu, when there is one.
    //
    // isInMenuMode says a menu is open and says nothing about what. The last
    // run showed it turning on at the exact moment the keyboard died, which
    // rules out everything focus related and makes the name of that menu the
    // whole question: a menu the game opened deliberately is a different bug
    // from a menu that is an artefact of the window losing foreground.
    let names = '';
    if (menu === 'yes') {
      const open = PULSE_MENUS.filter(function (n) { return pulseMenusUp[n] === true; });
      names = open.length ? (' [' + open.join(', ') + ']') : ' [none of the usual ones]';
    }

    // Read now, every flag, whatever else is going on (#2620). A menu or a
    // chair switching some off is named here like anything else; the menu
    // part of the line says which.
    const controls = pulseControls();

    /*
      Which window Windows is sending the keys to.
     
      This is the last thing the pulse could not see, and it is the difference
      between a bug and somebody alt tabbing. Both look identical from in here:
      no menu, no browser focus, controls on, and either no keys arriving at all
      or keys arriving that the game does nothing with. DirectInput hands the
      keyboard back the instant the window stops being the foreground one, so
      the game goes deaf either way.
     
      So it is asked outright, and the answer is named in the log. The game
      being behind one of our own windows is a bug and gets fixed below. The
      game being behind Discord is a person who alt tabbed and gets left alone.
    */
    let fg = null;
    try {
      if (sp.win32 && typeof sp.win32.foregroundWindow === 'function') {
        fg = sp.win32.foregroundWindow();
      }
    } catch (e) { fg = null; }

    let where = '';
    if (fg && !fg.isGame) {
      const who = fg.ourProcess
        ? 'one of our own windows'
        : ((fg.exe || 'another app') + ', not ours');
      const named = fg.title || fg.className || '';
      where = ', keyboard is going to ' + who + (named ? ' (' + named + ')' : '');
    }

    say('input: ' + keysSeen + ' keys in 5s, browser focus ' + focused +
        ', menu ' + menu + names + controls + where);
    keysSeen = 0;

    /*
      This reports and does nothing else, deliberately.

      It used to call SetForegroundWindow on the game whenever the foreground
      was one of our own windows, on the reasoning that Windows would refuse
      the call in the only case where it would be unwelcome. That was a guess
      dressed up as a safeguard, and it was shipped on a session where the game
      was already freezing. A frozen game holding the cursor clip is bad enough
      on its own; a five second timer repeatedly shoving that window back in
      front took a stuck game and made the whole desktop unusable, mouse
      included.

      Nothing here acts on the keyboard again until the log has actually named
      what takes it. Diagnosing first and acting second is the order that
      should have been used the first time.
    */
  }));

  // ------------------------------------------------------- the Esc menu --
  /*
    ESCAPE OPENS THE ESC MENU (the Server Mechanics package's admin panels;
    Patrick, 14 Dec 2026: "A new Esc menu, as in the package", replacing the
    K panel's Office page). thornswood-menu.js is the menu; this is how
    Escape reaches it.

    ONLY FOR SOMEBODY IT HAS A TAB FOR. The page says 'menu:has 1' when it
    holds a tab (an office of a hold, or staff's) and 'menu:has 0' when not.
    Everybody else's Escape is Skyrim's, untouched.

    THE GAME NEVER SEES THAT ESCAPE. Escape goes down as the game's 'Pause',
    which its menu opener turns into the Journal Menu's System page before
    any plugin hears the key. So while the menu has a tab, Escape as 'Pause'
    is on the client's list of keys the menu opener does not see
    (setMenuOpenKeyBlocked, the fork's MenuOpenKeyBlocks, #1016), the same
    list a panel's own key is on, and never while one of the game's own menus is up
    (KEYBOARD_MENUS): there Escape closes that menu as always.

    SKYRIM'S OWN MENU IS ONE PRESS AWAY. Escape inside the menu closes it
    and says so ('menu:escape'), and for ESC_PASS_MS after it the key is let
    go, so the next Escape opens the System page (settings, quit) the game's own way.
    The press that uses the pass ends it. The menu's own button for it
    ('menu:skyrim') is that same press, made here: it asks for the pass, and the
    key goes down in the first update in which the page has let go of the
    keyboard and Escape is off the list.

    Not while a panel of ours holds the keyboard (it has Escape itself), the
    cursor was handed over with F6, or the page has focus.

    This block is lifted out by game/tests/test-mechanics-admin-esc-menu.js,
    which runs it against a pretend game. Moving the markers moves the test.
  */
  /* The portrait bridge is lifted out by game/tests/test-mechanics-admin-esc-menu.js */
  // >>> character portrait: begin >>>
  // The browser asks only for its own authenticated Character tab. Native
  // work happens in update, where game calls are available, and keeps a
  // reversible camera lease. No network movement or actor rotation is sent.
  let portraitProfile = 0;
  let portraitAngle = Math.PI;
  let portraitZoom = 1;        // 1 is the whole of them, 4 their face
  let portraitNative = false;
  let portraitStatus = '';
  let portraitAsked = 0;       // when the page last asked for it: the camera is lent for PORTRAIT_LENT_MS
  const PORTRAIT_LENT_MS = 4000;
  let portraitHole = [];       // where the page has the hole: its middle, width and height, in shares of the screen
  let portraitKept = false;    // the picture of this opening is on this machine
  let portraitLights = null;   // while the character is live: one before them and one behind, { id, on, gone }
  /*
    A light of their own, so they show at night and in a cave as they do by
    day. One before them and one behind, since dragging walks the camera around
    them. The race menu's light, on this machine alone (placePreviewLight).
  */
  function lightPortrait() {
    const player = sp.Game.getPlayer(), base = previewLightBase();
    portraitLights = [];
    if (!player || !base) { return; }
    const lights = portraitLights;
    for (const ahead of [60, -60]) {
      const light = { id: 0, on: false, gone: false };
      if (!placePreviewLight(light, player, base, ahead, () => {
        if (portraitLights !== lights) { return; }
        const placed = previewLightRef(light);
        if (placed) { placed.enableNoWait(false); light.on = true; } else { light.gone = true; }
      }, e => {
        light.gone = true;
        if (portraitLights === lights) { deletePreviewLight(light); }
        log('could not position a light of the character portrait:', e);
      })) { continue; }
      lights.push(light);
    }
  }
  function darkenPortrait() {
    const lights = portraitLights;
    portraitLights = null;
    if (lights) { lights.forEach(light => { if (!light.gone) { deletePreviewLight(light); } }); }
  }
  /* Whether every light that could be placed is lit, for the picture that is kept. */
  function portraitLit() {
    return portraitLights.every(light => {
      const ref = light.on && !light.gone && previewLightRef(light);
      return light.gone || !!ref && !ref.isDisabled();
    });
  }
  /* The picture kept from the last time, to the page: nothing here until the first one is. */
  function sendPortraitPicture(profile) {
    let picture = null;
    try { picture = require('fs').readFileSync('Data/Platform/thornswood-portrait-' + profile + '.jpg'); }
    catch (e) { return; }
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setPortraitPicture(' + profile + ',"data:image/jpeg;base64,' + picture.toString('base64') + '")');
  }
  function portraitPanel(profile, live) {
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setPortrait('+profile+','+!!live+')');
  }
  function stopPortrait() {
    if (portraitProfile) portraitPanel(portraitProfile,false);
    portraitProfile=0; portraitStatus='';
  }
  function portraitMessage(what) {
    if (what==='menu:portrait close' || what==='menu:closed' || what==='bridge is up') {
      stopPortrait(); return;
    }
    const bits=what.split(' ');
    if(bits[0]!=='menu:portrait')return;
    const profile=Number(bits[2]);
    if(!Number.isSafeInteger(profile)||profile<1||profile!==PROFILE)return;
    if(bits[1]==='open' && bits.length===7) {
      const hole=bits.slice(3).map(Number);
      if(!hole.every(n=>n>0&&n<1))return;
      if(profile!==portraitProfile){stopPortrait();portraitProfile=profile;portraitAngle=Math.PI;portraitZoom=1;portraitKept=false;sendPortraitPicture(profile);}
      portraitHole=hole; portraitAsked=Date.now();
    } else if(bits[1]==='turn' && bits.length===4 && profile===portraitProfile) {
      const angle=Number(bits[3]);if(Number.isFinite(angle)&&Math.abs(angle)<=2*Math.PI)portraitAngle=angle;
    } else if(bits[1]==='zoom' && bits.length===4 && profile===portraitProfile) {
      const zoom=Number(bits[3]);if(zoom>=1&&zoom<=4)portraitZoom=zoom;
    }
  }
  sp.on('browserMessage',guard('portrait message',(event)=>{
    const args=event&&event.arguments;
    if(args&&args[0]==='thornswood-front')portraitMessage(String(args[1]||''));
  }));
  sp.on('update',guard('portrait camera',()=>{
    // The page asks again each second (thornswood-menu-character.js). One that has stopped asking is gone, and what it borrowed goes back.
    if(portraitProfile && Date.now()-portraitAsked>PORTRAIT_LENT_MS)stopPortrait();
    if(portraitProfile && (!T.ready||portraitProfile!==PROFILE||skillsCreating||choiceUp()||
      !globalThis.__thornswoodInWorld||!T.hasFocus('menu')||busyMenuOpen())) {
      // menu:opened and the initial portrait open are delivered in one page turn;
      // focus has a frame of latency. Wait until it is acquired before starting.
      if(portraitNative||portraitStatus==='live'||!T.ready||portraitProfile!==PROFILE||skillsCreating||choiceUp()||!globalThis.__thornswoodInWorld||busyMenuOpen())stopPortrait();
      else return;
    }
    // The engine that keeps the picture is the one that can stand the character in the hole.
    if(typeof sp.saveCharacterPortrait!=='function'){
      if(portraitProfile&&portraitStatus!=='unavailable'){portraitStatus='unavailable';portraitPanel(portraitProfile,false);}
      return;
    }
    if(!portraitProfile){
      darkenPortrait();
      if(portraitNative){try{sp.setCharacterPortraitCamera(null);}finally{portraitNative=false;}}
      return;
    }
    if(portraitStatus==='unavailable')return;
    let state;
    try {state=sp.setCharacterPortraitCamera(portraitAngle,...portraitHole,portraitZoom);portraitNative=state==='live'||state==='pending';}
    catch(err){
      log('Character portrait camera could not be shown:',err);
      try{sp.setCharacterPortraitCamera(null);}catch(closeError){log('Could not restore portrait camera:',closeError);}
      portraitNative=false;state='unavailable';
    }
    if(state!==portraitStatus){portraitStatus=state;portraitPanel(portraitProfile,state==='live');}
    if(state!=='live')darkenPortrait();
    else if(!portraitLights)lightPortrait();
    // Kept once an opening, whole, facing the camera and lit; the engine answers true once they stand in the hole.
    if(state==='live'&&!portraitKept&&portraitAngle===Math.PI&&portraitZoom===1&&portraitLit())portraitKept=sp.saveCharacterPortrait(portraitProfile);
  }));
  // The old world owns the lights, and this event has no VM to take them away with.
  sp.on('preLoadGame',guard('portrait before load',()=>{portraitLights=null;stopPortrait();}));
  sp.on('loadGame',guard('portrait after load',stopPortrait));
  sp.on('mainMenuOpened',guard('portrait at title',stopPortrait));
  // <<< character portrait: end <<<

  /* The Esc menu block is lifted out by game/tests/test-mechanics-admin-esc-menu.js */
  // >>> esc menu: begin >>>
  const ESC_PASS_MS = 5000;
  let escMenuIn = false;     // the menu page said ready
  let escMenuHas = false;    // and that it has a tab for this person
  let escPassUntil = 0;      // until then, Escape is Skyrim's
  let escPressDue = false;   // the menu's button asked for Skyrim's menu
  let escKeyKept = null;
  let escKeySaid = false;

  function keepEscKey(on) {
    if (escKeyKept === on) { return; }
    escKeyKept = on;
    try { sp.setMenuOpenKeyBlocked('Pause', ESC, on, KEYBOARD_MENUS); }
    catch (err) {
      if (!escKeySaid) { escKeySaid = true; say('Esc menu: the client could not keep Escape from the game: ' + err); }
    }
  }

  sp.on('update', guard('esc menu key kept', () => {
    keepEscKey(((escMenuIn && escMenuHas) || skillsCreating) && !!T.ready && Date.now() >= escPassUntil);
    if (!escPressDue) { return; }
    if (Date.now() >= escPassUntil || busyMenuOpenNow()) { escPressDue = false; return; }
    if (anyClaim() || manualFocusSince || sp.browser.isFocused()) { return; }
    escPressDue = false;
    sp.Input.tapKey(ESC);
  }));

  sp.on('browserMessage', guard('esc menu', (event) => {
    const a = event && event.arguments;
    if (!a || a[0] !== 'thornswood-front') { return; }
    const what = String(a[1] || '');
    if (what === 'bridge is up') { escMenuIn = false; escMenuHas = false; menuAvailableTabs = []; return; }
    if (what === 'menu:ready') { escMenuIn = true; log('the Esc menu is in'); settingsToPage(''); return; }
    if (what.indexOf('esc menu did not open: ') === 0) { log(what); return; }
    if (what === 'menu:has 1' || what === 'menu:has 0') {
      escMenuIn = true;
      escMenuHas = what === 'menu:has 1';
      log('Esc menu: ' + (escMenuHas ? 'has a tab, so Escape opens it' : 'no tab, so Escape is Skyrim\'s'));
      return;
    }
    if (what.indexOf('menu:tabs ') === 0) {
      menuAvailableTabs = what.slice('menu:tabs '.length).split(',').filter(function (key) {
        return isTabKey(key);
      });
      return;
    }
    if (what === 'menu:settings') { settingsToPage(''); return; }
    if (what === 'menu:opened' || what === 'menu:map opened') { T.claimFocus('menu', true); return; }
    if (what === 'menu:closed' || what === 'menu:map closed') { T.claimFocus('menu', false); return; }
    // Change character (#3128); the wait itself runs in update.
    if (what === 'menu:switch') { switchAsked = true; return; }
    if (what === 'menu:whisper') { wantTyping(true, '/w '); return; }
    if (what === 'menu:escape') { escPassUntil = Date.now() + ESC_PASS_MS; return; }
    if (what === 'menu:skyrim') { escPassUntil = Date.now() + ESC_PASS_MS; escPressDue = true; return; }
  }));

  // From the key handler, for Escape: true when it opened the menu.
  function escMenuPress(e) {
    if (!escMenuIn || !escMenuHas) { return false; }
    if (e.userEventName && e.userEventName !== 'Pause') { return false; }
    if (escPassUntil && Date.now() < escPassUntil) { escPassUntil = 0; return false; }
    escPassUntil = 0;
    if (anyClaim() || manualFocusSince || busyMenuOpenNow()) { return false; }
    try { if (sp.browser.isFocused()) { return false; } } catch (err) { return false; }
    T.js('try{if(window.thornswoodMenu){window.thornswoodMenu.inFront(' + JSON.stringify(personInFront()) + ');window.thornswoodMenu.open();}}catch(e){window.skyrimPlatform.sendMessage("thornswood-front","esc menu did not open: "+e);}');
    return true;
  }
  /*
    Escape while the character is still being made: the creation panel, if it
    is not up already. It has no close of its own then, so this is for one that
    went away with its page.
  */
  function creationPress() {
    if (!skillsCreating || anyClaim() || manualFocusSince || busyMenuOpenNow()) { return false; }
    T.js('try{window.thornswoodSkills&&window.thornswoodSkills.open();}catch(e){}');
    return true;
  }
  // <<< esc menu: end <<<

  // How big you are and what you carry, for Health, while the menu is up: only this game knows it.
  let bodySaid = '';
  let bodyAt = 0;
  sp.on('update', guard('body size', () => {
    if (!T.hasFocus('menu')) { bodySaid = ''; return; }
    if (Date.now() - bodyAt < 1000) { return; }
    bodyAt = Date.now();
    const me = sp.Game.getPlayer();
    const base = me && sp.ActorBase.from(me.getBaseObject());
    if (!base) { return; }
    const size = JSON.stringify({ height: Math.round(me.getScale() * base.getHeight() * 100) / 100, weight: base.getWeight(),
      carrying: me.getActorValue('InventoryWeight'), most: me.getActorValue('CarryWeight') });
    if (size === bodySaid) { return; }
    bodySaid = size;
    T.js('window.thornswoodMenu&&window.thornswoodMenu.build(' + size + ');');
  }));

  // ----------------------------------------- Skyrim's menus on our keys --
  /*
    A KEY OF OURS IS OURS ALONE. / is Skyrim's Quick Stats, P its Quick Magic
    and J its Journal, and a person can put any of our panels on any of its
    menu keys (Settings, Panel keys). The game's own menu opener has the same
    press before any plugin hears it, so its menu was drawn for a frame or two
    and then shut (#957, #958, Patrick on #1016: "Don't accept the flash make
    the game client change").

    So the client keeps a list of presses the opener does not see, by the key
    and the name the game gives it (setMenuOpenKeyBlocked, MenuOpenKeyBlocks in
    the fork), and this puts our keys on it while each one is ours to use:

      the keys for the world, / among them     once the overlays are ready
      a panel's keys                           while the Esc menu has that tab
      the look prompt's keys                   while somebody is under the crosshair

    The list knows a key and not what is held with it, and Skyrim's opener
    takes J with Shift as it takes J. So a panel's key and the look prompt's are
    on it only while exactly what they are set with is held: Shift+J is ours
    from Shift going down to Shift coming up, and plain J stays Skyrim's. Not
    while one of the game's own menus is up (KEYBOARD_MENUS): there every key is
    the game's.
    Escape is keepEscKey's, above, since it is the game's again on the second
    press.

    Looked at every frame against what the last answer was made from, and the
    client is told only what changed.
  */
  const GAME_MENU_CONTROLS = ['Journal', 'Quick Stats', 'Quick Magic', 'Quick Inventory', 'Quick Map', 'Tween Menu', 'Wait'];
  let menuKeysKept = null;     // the keys on the client's list, or null before the first look
  let menuKeysFrom = [];       // what they were worked out from
  let menuKeysSaid = false;
  const MODIFIER_KEYS = [42, 54, 29, 157, 56, 184];   // Shift, Ctrl and Alt, both of each
  let modifiersHeld = 0;       // what actionChord adds to a key pressed now

  function ourMenuKeys() {
    const out = {};
    if (!T.ready) { return out; }
    const add = function (code) { if (code > ESC && code < 256) { out[code] = true; } };
    const chord = function (code) { if (code - code % 1024 === modifiersHeld) { add(code % 1024); } };
    Object.keys(SETTINGS_KEYS).forEach(function (name) {
      if (KEY_PLACES[name] || name === 'CloseGameKey') { return; }
      add(iniNumber(ini, name, SETTINGS_KEYS[name]));
      add(iniNumber(ini, name + '2', 0));
    });
    if (escMenuIn && escMenuHas) {
      const tabs = menuTabBindings();
      menuAvailableTabs.forEach(function (key) { (tabs[key] || []).forEach(chord); });
    }
    if (lookingAt) {
      const look = lookActionState();
      Object.keys(LOOK_ACTIONS).forEach(function (id) { chord(look.keys[id]); chord(look.others[id]); });
    }
    return out;
  }

  function keepMenuKeys() {
    // Asked for only while one is held: the key handler below hears it go down.
    if (modifiersHeld) { modifiersHeld = actionChord({ code: 0 }); }
    const from = [!!T.ready, escMenuIn && escMenuHas, menuAvailableTabs, !!lookingAt, ini, modifiersHeld];
    if (menuKeysKept && from.every(function (v, n) { return v === menuKeysFrom[n]; })) { return; }
    menuKeysFrom = from;
    const want = ourMenuKeys();
    const had = menuKeysKept || {};
    const tell = function (code, on) {
      GAME_MENU_CONTROLS.forEach(function (control) {
        try { sp.setMenuOpenKeyBlocked(control, code, on, KEYBOARD_MENUS); }
        catch (err) {
          if (!menuKeysSaid) { menuKeysSaid = true; say('the client could not keep our keys from the game\'s menus: ' + err); }
        }
      });
    };
    // An earlier copy of this file may have left any of them on the list.
    if (!menuKeysKept) { for (const code in SETTINGS_OFFERED) { if (code < 256 && !want[code]) { tell(Number(code), false); } } }
    for (const code in had) { if (!want[code]) { tell(Number(code), false); } }
    for (const code in want) { if (!had[code]) { tell(Number(code), true); } }
    menuKeysKept = want;
  }
  sp.on('update', guard('our keys kept from the game\'s menus', keepMenuKeys));
  sp.on('buttonEvent', guard('shift, ctrl and alt', (e) => {
    if (e.isDown && MODIFIER_KEYS.indexOf(e.code) >= 0) { modifiersHeld = actionChord({ code: 0 }); keepMenuKeys(); }
  }));

  function commandKeyPressed() {
    if (claims.chat) { return; }
    const busy = busyMenuOpenNow();
    if (busy) { say('/ seen, but ' + busy + ' is open'); return; }
    say('/ seen, opening the chat with a slash in it');
    wantTyping(true, '/');
  }

  /*
    THE NOTICE BOARDS AND THEIR DROP BOXES ARE THE SERVER'S (#2516). This
    plugin used to put every board down itself: placeAtMe where the person
    stood, then setPosition to the town, and two seconds later getFormEx no
    longer found a copy moved into a cell that was not loaded, so it put
    another down at the person, for every far town, for ever (Patrick on dev,
    12 Oct). The server now stands one board and one box per hold as its own
    references, sent to every game, and answers E on each: the board opens
    the board's panel, the box the box's (Patrick, 12 Oct, #2298). Nothing
    here places, finds or presses either.

    What is left is the reach: the board's panel says where its board is
    ('board:near'), and both panels close when you walk out of reach of it.
  */
  const BOARD_REACH = 400;
  let boardNear = null;
  let boardWatchAt = 0;

  function boardDist(px, py, pz, spot) {
    const dx = px - spot.x, dy = py - spot.y, dz = pz - spot.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /* The board the server says you are near, while you are within 1500 of it. */
  function boardAimSpot(pc, px, py, pz) {
    if (boardNear && boardDist(px, py, pz, boardNear) <= 1500) { return boardNear; }
    return null;
  }

  /*
    A CARRIAGE OR FERRY DRIVER OPENS HIS PANEL (#1394, #1635).

    Pressing E on a driver opens the carriage mod's own talk, and that talk
    does not know the hold's ledger: its ride is a fade on this machine that
    the server undoes, because the server refuses a move it did not make.
    So the same press also tells the server which driver it was, as
    /ride e <id>, the way the merchant press does, and the server answers
    with where this driver goes and what each stop costs, which
    game/ui/thornswood-ride.js draws. A stop's Ride button there is the ride
    that counts. Nobody types a line (Patrick, 4 Oct: no chat commands for
    what people do).

    THE DRIVERS ARE KNOWN BY THEIR BASE, the same rows as the carriages block
    in the gamemode (game/tests/test-1394-fares.js holds the two lists together).
    A base from a plugin is asked for by its file and its own id, because a
    runtime id carries the plugin's place in the load order. Kept as numbers,
    never as forms: a form does not outlive its frame (see THE IDS, RESOLVED
    ONCE, above). A first press before the world answers resolves nothing and
    is tried again on the next one.
  */
  const RIDE_DRIVER_BASES = [
    ['CFTO.esp', 0x6ae98], ['CFTO.esp', 0x6ae97], ['CFTO.esp', 0x6ae99],
    ['CFTO.esp', 0x6ae96], ['CFTO.esp', 0x6ae95], ['CFTO.esp', 0xbbf8f],
    ['CFTO.esp', 0xbbf8c], ['CFTO.esp', 0xbbf8d], ['CFTO.esp', 0x1be45a],
    ['CFTO.esp', 0x14c5a], ['CFTO.esp', 0xaa08], ['CFTO.esp', 0x2d4c09],
    ['CFTO.esp', 0xaa0b], ['CFTO.esp', 0xaa07], ['CFTO.esp', 0x158ffc],
    ['CFTO.esp', 0xaa09], ['CFTO.esp', 0xfb28], ['CFTO.esp', 0xfb24],
    ['CFTO.esp', 0x14c52], ['CFTO.esp', 0x2e1e6], ['CFTO.esp', 0x332f5],
    ['CFTO.esp', 0x332ed], ['CFTO.esp', 0x14c6e], ['CFTO.esp', 0x14c78],
    ['CFTO.esp', 0x14c6c], ['Dragonborn.esm', 0x182ae], ['Dragonborn.esm', 0x2582b],
    ['Skyrim.esm', 0x13666], ['Skyrim.esm', 0x1403f], ['Skyrim.esm', 0x1367a],
    ['Skyrim.esm', 0x13b69], ['Skyrim.esm', 0x13b77], ['Skyrim.esm', 0x1996c],
    ['Skyrim.esm', 0x19a28], ['Skyrim.esm', 0x133af], ['Skyrim.esm', 0x350a7],
    ['Skyrim.esm', 0x13475], ['Skyrim.esm', 0x136bb], ['Skyrim.esm', 0x136c3],
    ['Skyrim.esm', 0x19c00], ['Skyrim.esm', 0x13627], ['Skyrim.esm', 0x14136],
    ['Skyrim.esm', 0x13609], ['Dragonborn.esm', 0x18f15], ['Skyrim.esm', 0x1367c],
    ['Skyrim.esm', 0x1364e]
  ];
  let rideDriverIds = null;
  let rideDriverNoneSaid = false;

  /*
    THE RIDE PANEL REPLACES THE MOD'S CONVERSATION. Legacy views still wait;
    a server-confirmed driver view closes that driver's vanilla Dialogue Menu.
    The same E can open
    the carriage mod's own talk, the Dialogue Menu, and a panel that took the
    keyboard while that is up would leave the talk with no keys. So the
    panel is up only while no menu is. When the page says the server's view
    has come ('ride:wants'), it opens at once if no menu is open, or when the
    menu that is open closes. A menu the game raises over the panel (the
    talk opening after the server answered, a load screen) closes the panel,
    and it waits again. It is over when you walk out of reach of the driver
    you pressed, the reach the server measures (RIDE_REACH in the carriages
    block), and when the page closes it: Step back, Escape, or the server
    after a ride that went. The driver is kept as his local form id, never
    as a form, and asked for in the frame it is used.

    IN THE UPDATE FRAME, NEVER IN THE MESSAGE (#4581). 'ride:wants' is a
    browserMessage, which Skyrim Platform hands over as a tick task with no
    Papyrus VM, so a game call there throws "can't be called in this
    context". The reach check made two (Game.getPlayer, Game.getFormEx), its
    catch read the throw as out of reach, and the panel was dropped on every
    press: the box's session logs from 27 to 29 November say "the ride panel
    is not opened: driver 250bbf6d is out of reach (unreadable: Error:
    'Game.getFormEx' can't be called in this context)" after each "the server
    sent the ride panel", while the server had measured him 43 to 197 apart.
    So the message only marks the panel waiting, and the update handler
    below, where game calls work, opens it once he is in reach and no menu
    is up, or says why not.
  */
  const RIDE_REACH = 400;
  let rideDriver = 0;
  let rideDriverServerId = 0;
  let rideServerDriver = 0;
  let rideResponseAt = 0;
  let rideState = '';
  let rideWatchAt = 0;

  // A kept placed NPC may be represented by a dynamic local actor. Use
  // the verified press identity or the engine's extended remote reference.
  function rideRef() {
    if (!rideServerDriver) return sp.ObjectReference.from(sp.Game.getFormEx(rideDriver));
    const toServer = globalThis.thornswoodSocialServerId;
    const toClient = globalThis.thornswoodSocialClientId;
    const read = (id) => id ? sp.ObjectReference.from(sp.Game.getFormEx(id >>> 0)) : null;
    const matches = (ref) => ref && typeof toServer === 'function' &&
      (Number(toServer(ref.getFormID() >>> 0)) >>> 0) === rideServerDriver;
    if (rideDriver && rideDriverServerId === rideServerDriver) {
      const pressed = read(rideDriver);
      if (matches(pressed)) return pressed;
    }
    const aim = sp.Game.getCurrentCrosshairRef();
    if (matches(aim)) return aim;
    if (typeof toClient === 'function' && rideServerDriver < 0xff000000) {
      const adopted = read(toClient(rideServerDriver + 0x100000000));
      if (matches(adopted)) return adopted;
    }
    const mapped = typeof toClient === 'function' ? read(toClient(rideServerDriver)) : null;
    return matches(mapped) ? mapped : null;
  }

  function rideInReach() {
    if (!rideDriver && !rideServerDriver) { return false; }
    try {
      const pc = sp.Game.getPlayer();
      const ref = rideRef();
      if (!pc || !ref) { return false; }
      const dx = pc.getPositionX() - ref.getPositionX();
      const dy = pc.getPositionY() - ref.getPositionY();
      const dz = pc.getPositionZ() - ref.getPositionZ();
      return Math.sqrt(dx * dx + dy * dy + dz * dz) <= RIDE_REACH;
    } catch (err) { return false; }
  }

  // Called from the update frame only (see IN THE UPDATE FRAME above).
  // What the panel waited on is said once a wait (#4581): no press on a
  // driver from 15 to 27 November opened it, and the log said nothing after
  // "asked the server where driver ... goes".
  let rideWaitSaid = '';
  function rideOpenIfFree() {
    if (rideState !== 'waiting') { return; }
    if (!rideInReach()) {
      // The server's actor mapping can reach the client a frame after the view.
      if (rideServerDriver && Date.now() - rideResponseAt < 1000) {
        try { if (!rideRef()) return; } catch (err) { return; }
      }
      rideState = '';
      say('the ride panel is not opened: driver ' + (rideServerDriver || rideDriver >>> 0).toString(16) + ' is out of reach (' + rideApart() + ')');
      return;
    }
    const busy = busyMenuOpenNow('');
    if (busy === 'Dialogue Menu' && rideServerDriver) {
      // A server-confirmed ride replaces only that NPC's obsolete dialogue.
      let target = null;
      try { target = sp.Game.getDialogueTarget(); } catch (err) { return; }
      if (!target) return;
      const mapped = rideRef();
      if (!mapped || target.getFormID() !== mapped.getFormID()) return;
      if (rideWaitSaid !== busy) {
        rideWaitSaid = busy;
        try { sp.TESModPlatform.closeMenu(busy); } catch (err) { rideWaitSaid = ''; }
      }
      return;
    }
    if (busy) {
      if (rideWaitSaid !== busy) { rideWaitSaid = busy; say('the ride panel waits for the ' + busy + ' to close'); }
      return;
    }
    rideWaitSaid = '';
    T.js('try{window.thornswoodRide&&window.thornswoodRide.open();}catch(e){}');
  }

  // How far the driver pressed is, for the line above: a distance, or why none.
  function rideApart() {
    if (!rideDriver && !rideServerDriver) { return 'no driver kept'; }
    try {
      const pc = sp.Game.getPlayer();
      const ref = rideRef();
      if (!pc) { return 'no character'; }
      if (!ref) { return 'he is not loaded'; }
      const dx = pc.getPositionX() - ref.getPositionX();
      const dy = pc.getPositionY() - ref.getPositionY();
      const dz = pc.getPositionZ() - ref.getPositionZ();
      return Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz)) + ' apart, reach ' + RIDE_REACH;
    } catch (err) { return 'unreadable: ' + err; }
  }

  function rideDriverIdSet() {
    if (rideDriverIds) { return rideDriverIds; }
    const out = {};
    let found = 0;
    for (let i = 0; i < RIDE_DRIVER_BASES.length; i++) {
      try {
        const form = sp.Game.getFormFromFile(RIDE_DRIVER_BASES[i][1], RIDE_DRIVER_BASES[i][0]);
        const id = form ? (form.getFormID() >>> 0) : 0;
        if (id) { out[id] = true; found++; }
      } catch (err) { }
    }
    if (found) {
      rideDriverIds = out;
      say('carriage and ferry drivers: ' + found + ' of ' + RIDE_DRIVER_BASES.length + ' bases found');
    } else if (!rideDriverNoneSaid) {
      // A press on a person found none of them, so E on a driver is a
      // press on nobody we know (#4581). Said once; asked again next press.
      rideDriverNoneSaid = true;
      say('carriage and ferry drivers: none of ' + RIDE_DRIVER_BASES.length + ' bases found');
    }
    return out;
  }

  // Whether a reference is a carriage or ferry driver: a person whose base
  // is one of the drivers'. 43 is kNPC.
  function isRideDriverRef(ref) {
    if (!ref) { return false; }
    try {
      const base = ref.getBaseObject();
      if (!base || base.getType() !== 43) { return false; }
      const baseId = base.getFormID() >>> 0;
      return !!baseId && !!rideDriverIdSet()[baseId];
    } catch (err) { return false; }
  }
  // The scripted real game run (thornswood-test.js) faces a driver and knows
  // him by the same rule, so the driver it presses E on is one this press
  // takes (#4581).
  T.isRideDriverRef = isRideDriverRef;

  function driverPress(e) {
    if (!e || e.userEventName !== 'Activate') { return false; }
    if (claims.chat || busyMenuOpenNow('Dialogue Menu')) { return false; }
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (err) { ref = null; }
    if (!ref) { try { ref = sp.Game.getDialogueTarget(); } catch (err) { ref = null; } }
    if (!ref || !isRideDriverRef(ref)) { return false; }
    let hex = '';
    let localId = 0;
    try {
      const convert = globalThis.thornswoodSocialServerId;
      localId = ref.getFormID() >>> 0;
      const serverId = typeof convert === 'function' ? (convert(localId) >>> 0) : localId;
      if (serverId) { hex = serverId.toString(16); }
    } catch (err) { hex = ''; }
    if (!hex) { return false; }
    rideServerDriver = 0;
    rideDriver = localId;
    rideDriverServerId = parseInt(hex,16) >>> 0;
    tellServer('/ride e ' + hex);
    say('asked the server where driver ' + hex + ' goes');
    return true;
  }

  sp.on('menuOpen', guard('ride panel waits', (e) => {
    if (rideState !== 'up' || !e || SELF_OPENING_MENUS.indexOf(e.name) < 0) { return; }
    rideState = 'waiting';
    T.js('try{window.thornswoodRide&&window.thornswoodRide.close();}catch(e){}');
  }));

  sp.on('update', guard('ride distance', () => {
    if (!rideState) { return; }
    if (rideState === 'waiting') { rideOpenIfFree(); return; }
    const now = Date.now();
    if (now - rideWatchAt < 250) { return; }
    rideWatchAt = now;
    if (rideInReach()) { return; }
    rideState = '';
    T.js('try{window.thornswoodRide&&window.thornswoodRide.close();}catch(e){}');
  }));

  function merchantPress(e) {
    if (!e || e.userEventName !== 'Activate') { return false; }
    if (claims.chat || busyMenuOpen()) { return false; }
    let ref = null;
    try { ref = sp.Game.getCurrentCrosshairRef(); } catch (err) { ref = null; }
    if (!ref) { return false; }
    let type = 0;
    try { type = ref.getBaseObject().getType(); } catch (err) { return false; }
    if (type !== 43) { return false; }
    let hex = '';
    try {
      const convert = globalThis.thornswoodSocialServerId;
      const localId = ref.getFormID() >>> 0;
      const serverId = typeof convert === 'function' ? (convert(localId) >>> 0) : localId;
      if (serverId) { hex = serverId.toString(16); }
    } catch (err) { hex = ''; }
    if (!hex) { return false; }
    tellServer('/merchant e ' + hex);
    return true;
  }

  sp.on('update', guard('board distance', () => {
    if (!T.hasFocus('board')) { return; }
    const now = Date.now();
    if (now - boardWatchAt < 250) { return; }
    boardWatchAt = now;
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return; }
    let dist = 99999;
    try {
      const spot = boardAimSpot(pc, pc.getPositionX(), pc.getPositionY(), pc.getPositionZ());
      if (spot) { dist = boardDist(pc.getPositionX(), pc.getPositionY(), pc.getPositionZ(), spot); }
    } catch (e) { dist = 99999; }
    if (dist > BOARD_REACH) {
      T.js('try{window.thornswoodBoard&&window.thornswoodBoard.close();}catch(e){}');
    }
  }));

  // The drop box's panel closes when you walk away from its board, as the board's does.
  let boxWatchAt = 0;
  sp.on('update', guard('box distance', () => {
    if (!T.hasFocus('box')) { return; }
    const now = Date.now();
    if (now - boxWatchAt < 250) { return; }
    boxWatchAt = now;
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return; }
    let dist = 99999;
    try {
      const spot = boardAimSpot(pc, pc.getPositionX(), pc.getPositionY(), pc.getPositionZ());
      if (spot) { dist = boardDist(pc.getPositionX(), pc.getPositionY(), pc.getPositionZ(), spot); }
    } catch (e) { dist = 99999; }
    if (dist > BOARD_REACH) {
      T.js('try{window.thornswoodBox&&window.thornswoodBox.close();}catch(e){}');
    }
  }));

  // A market stall's panel closes when you walk away from the stall (#3160).
  let stallWatchAt = 0;
  sp.on('update', guard('stall distance', () => {
    if (!T.hasFocus('stall')) { return; }
    const now = Date.now();
    if (now - stallWatchAt < 250) { return; }
    stallWatchAt = now;
    if (!stallAt()) {
      T.js('try{window.thornswoodStall&&window.thornswoodStall.close();}catch(e){}');
    }
  }));

  let shownPartyRequest = '';

  function requestKeysToPage() {
    const labels = [ACCEPT_REQUEST_KEY > 0 ? keyName(ACCEPT_REQUEST_KEY) : '',
                    REFUSE_REQUEST_KEY > 0 ? keyName(REFUSE_REQUEST_KEY) : ''];
    T.js('if(window.thornswoodParty&&window.thornswoodParty.setRequestKeys)' +
         'window.thornswoodParty.setRequestKeys.apply(null,' + JSON.stringify(labels) + ');');
  }

  sp.on('buttonEvent', guard('request answer keys', (e) => {
    const id = shownPartyRequest;
    if (!id || !T.ready || (e.device !== 0 && e.device !== 1) ||
        !e.isDown || e.isUp || e.isHeld || e.isRepeating) return;
    const code = mainKey(e.code);
    const name = code === ACCEPT_REQUEST_KEY ? 'AcceptRequestKey' :
                 code === REFUSE_REQUEST_KEY ? 'RefuseRequestKey' : '';
    if (!name || anyClaim() || manualFocusSince || busyMenuOpenNow() ||
        sp.browser.isFocused() || !sp.browser.isVisible()) return;
    const verb = name === 'AcceptRequestKey' ? 'yes' : 'no';
    T.js('if(window.thornswoodParty&&window.thornswoodParty.answerPrompt)' +
         'window.thornswoodParty.answerPrompt(' + JSON.stringify(verb) + ',' + JSON.stringify(id) + ');');
  }));

  function lookActionPress(e) {
    if (anyClaim() || !lookingAt) return false;
    const near = nearList(), row = near && near[lookingAt];
    if (!row) return false;
    if (busyMenuOpenNow()) return false;
    if (lookMatches('Letter',e) && deliverPress(e)) return true;
    if (lookMatches('Rob',e) && robPress(e)) return true;
    if (lookMatches('Trade',e)) return lookVerb('trade');
    if (lookMatches('Friend',e)) return lookVerb('friend');
    if (lookMatches('Mute',e)) return lookVerb('mute');
    if (lookMatches('Invite',e) && partyPress()) return true;
    if (lookMatches('Sleep',e) && sleepPress()) return true;
    if (lookMatches('Treat',e) && treatPress()) return true;
    if (lookMatches('Cuffs',e) && cuffsPress()) return true;
    if (lookMatches('Apprentice',e) && apprenticePress()) return true;
    if (lookMatches('Hair',e) && hairDyePress()) return true;
    return lookMatches('Contract',e) && contractPress();
  }

  sp.on('buttonEvent', guard('keys', (e) => {
    keysSeen++;
    if (placingKey(e)) return;
    if (!e.isDown || e.isUp) return;

    // Skyrim's browser sends only left, right and middle mouse clicks.
    if ((e.code === 259 || e.code === 260) && (T.hasFocus('settings') || T.hasFocus('menu'))) {
      T.js('if(window.thornswoodSettings)window.thornswoodSettings.captureThumbButton(' + e.code + ',' + actionChord(e) + ');');
      return;
    }

    rememberKey(e.code);

    if (!sawAnyKey) {
      sawAnyKey = true;
      // The one fact that decides everything else. If this never appears, no
      // plugin in this build is being given keys and the wheel, the chat and
      // the mark key are all dead for the same reason.
      say('keys work, first one was scan code ' + e.code);
    }

    if (!T.ready) return;

    if (returnFromHallWalk(e)) return;

    if (giveUpPress(e)) return;
    // Independent look actions take priority only when they apply to this target.
    if (lookActionPress(e)) return;
    if (driverPress(e)) return;
    if (merchantPress(e)) return;

    // Escape in the world opens the Esc menu for somebody it has a tab for (escMenuPress).
    if (e.code === ESC && typeof escMenuPress === 'function' && escMenuPress(e)) { return; }
    if (e.code === ESC && creationPress()) { return; }
    // Reachable only while focus is down, which is the only time it is needed.
    if (e.code === ESC) { wantTyping(false); return; }
    if (typeof menuTabKeyPress === 'function' && menuTabKeyPress(e)) return;

    // Each of our keys from here on may have a second one beside it.
    const code = mainKey(e.code);

    // The mold key, and only while a door is under the crosshair and a Key
    // Mold is in the pack. Otherwise it is not used and goes on down the list.
    // A piece of furniture in hand or under the crosshair, in a building you
    // may arrange (#2679): the mold key moves or sets it down, the lock key
    // picks it up or turns it. In the inventory the lock key is Arrange
    // furniture. See furniturePress and arrangePress.
    if ((code === MOLD_KEY || code === LOCK_KEY) && furniturePress(code)) { return; }
    if (code === LOCK_KEY && arrangePress()) { return; }
    if (lookMatches('Mold',e) && moldPress()) { return; }
    // The same key in the inventory, with a repair kit in the pack (#1384).
    if (code === MOLD_KEY && repairPress()) { return; }
    // The same key at a forge with a stamped mold: the master key (#2254).
    if (code === MOLD_KEY && masterPress()) { return; }
    if (code === LOCK_KEY && lockPress()) { return; }
    // In the inventory, with a wound to tend (#1383). See TREAT_SELF_KEY.
    if (code === TREAT_SELF_KEY && treatSelfPress()) { return; }
    // In the inventory, for a cook with raw food (#3163). See PRESERVE_KEY.
    if (code === PRESERVE_KEY && preservePress()) { return; }

    if (code === MANEUVER_KEY) { maneuverKeyPressed(); return; }
    if (code === COMMAND_KEY) { commandKeyPressed(); return; }

    if (code !== CHAT_KEY) return;

    // Not while a real menu is up: Enter means something to every one of them.
    const busy = busyMenuOpen();
    if (!claims.chat && busy) {
      say('chat key seen, but ' + busy + ' is open');
      return;
    }
    say(claims.chat ? 'chat key seen, closing the box' : 'chat key seen, asking the page');
    wantTyping(!claims.chat);
  }));

  // ------------------------------------------------------------- overlays --
  // Each overlay is fetched by the page rather than pasted in as source, so it
  // stays a file that can be edited without touching any plugin.
  // async is off so the files run in the order OVERLAYS has them, whichever is
  // read first: the Esc menu's pages need its kit before them and its frame after.
  function inject(file) {
    const id = 'ts-' + file.replace(/[^a-z0-9]/gi, '-');
    return T.js(
      '(function(){' +
      'if(document.getElementById("' + id + '")){return;}' +
      'var s=document.createElement("script");s.async=false;' +
      's.id="' + id + '";' +
      's.src="' + file + '";' +
      's.onerror=function(){try{window.skyrimPlatform.sendMessage("thornswood-front","could not fetch ' + file + '");}catch(e){}};' +
      's.onload=function(){try{window.skyrimPlatform.sendMessage("thornswood-front","' + file + ' is in");}catch(e){}};' +
      '(document.head||document.documentElement).appendChild(s);' +
      '})();'
    );
  }

  function myName() {
    try {
      const pc = sp.Game.getPlayer();
      if (!pc) return '';
      let n = '';
      try { n = pc.getDisplayName() || ''; } catch (e) { n = ''; }
      if (!n) { try { n = pc.getBaseObject().getName() || ''; } catch (e) { n = ''; } }
      return String(n).trim();
    } catch (e) { return ''; }
  }

  // ------------------------------------------------------------------ tick --
  let phase = 0;
  let at = 0;
  let sentName = '';
  // The last join token handed to the browser, or on disk when it was
  // injected, and when the file was last read for an ask (see tokenWant).
  let lastToken = '';
  let tokenAt = 0;
  const tokenRead = backgroundReader(TOKEN_FILES);

  /*
    BACK IN THE WORLD AFTER LEAVING IT (#4615, #7473).

    Every way out of the world (the idle check, the server ending the session,
    a refused connection, Change character, the server going down) clears
    __thornswoodInWorld and quits to the main menu. Only the first arrival
    above set it again, so after a return the world was up and the flag still
    said it was not: the idle check never started again, the choice went on
    being said to the client for ninety seconds, and a second Change
    character was refused at once with "you left the world", because the
    change character block reads the same flag.

    WHAT SAYS A WORLD CAME BACK is the connection a pick opened again, with
    a character and no menu. Every leave closes the connection before it
    quits and backToChoice clears relogAt, so the only way to be connected
    again is relogAs, which a pick at the choice runs and which sets relogAt.
    So the leave's own last frames, which still have the old world with a
    character and no menu, are never taken for an arrival: the connection is
    already closed in them and no pick has been made.

    NOT THE LOAD. Until #7473 this waited for a loadGame while the flag was
    down, on the reading that update does not run at the main menu, so
    skymp5-client always places a returning character by loading a save of
    its own (remoteServer.ts, its tick path). That is true of the main menu
    a game starts at, and not of the one this file quits to: there the
    update event goes on (25 Nov, main, after the server ended a session:
    "input: 0 keys in 5s, browser focus yes, menu yes [Main Menu, Fader
    Menu]" from the update pulse, 22:38:49), so the client's update path
    wins and moves the character there with moveRefrToPosition, with no
    load ("saves: 1 save(s), 0 from loadGame", and the choice gave up at
    90 s with the character already in the creation hall). On 27 Nov on main
    both Change characters went that way: the server let the new character
    in within 11 s, the choice said the world never loaded, and every later
    Change character said "you left the world". The connection is the same
    whichever path places the character.

    The page is not loaded again, unlike the first arrival: it outlived the
    world on purpose, with its chat moved to whoever was picked (pickedAgain),
    so only what the first arrival does for the world itself is done again.
    loadedOutOfWorld stays for watchChoice, where a load after a pick is
    the client taking a pick at the first login (#7098).
  */
  let loadedOutOfWorld = 0;
  sp.on('loadGame', guard('world load', () => {
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (!here && !globalThis.__thornswoodSelectionStage) { loadedOutOfWorld = Date.now(); }
  }));
  function cameBack(now) {
    if (!relogAt || globalThis.__thornswoodSelectionStage) { return false; }
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (here) { return false; }
    let up = false;
    try { up = !!sp.mpClientPlugin.isConnected(); } catch (e) { up = false; }
    if (!up || gameMenuOpen()) { return false; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return false; }
    try { globalThis.__thornswoodInWorld = true; } catch (e) { /* a plain property of globalThis, which nothing here locks */ }
    // The old connection's last report can match the first sample in this
    // world. The server still needs the new session's place and fire.
    placeSaid = '';
    log('back in the world as profile', PROFILE, Math.round((now - relogAt) / 1000) + 's after the pick connected again');
    if (choiceUp()) { menuGone(); }
    setMenuPhase(9);
    hudPageUp();
    return true;
  }

  sp.on('update', guard('tick', () => {
    const now = Date.now();

    // Not at the first tick. The Tilted backend draws through a D3D11 render
    // hook, and early on the game is still tearing its swap chain down and
    // rebuilding it around every load screen. Loading a page into that is how
    // you get a wheel painted over the loading screen.
    if (phase === 0) {
      if (globalThis.__thornswoodSelectionStage) return;
      let pc = null;
      try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
      if (gameMenuOpen() || !pc) return;

      /*
        Left where anything without a virtual machine can read it.

        skymp5-client decides whether to spawn somebody by reloading a save or
        by moving them, and it decides from a tick handler, where every call
        into the game throws. So it cannot ask the game anything. This runs in
        update, where the calls work, and the answer to the only question it
        needs is already settled right here: there is a character and no menu,
        so there is a game to be in.
      */
      try { globalThis.__thornswoodInWorld = true; } catch (e) { }

      // Cleared again on the way out, below. Nothing in the shipped client
      // bundle reads this today, so it costs nothing either way, but a flag
      // that is only ever set true is a flag that lies the moment anything
      // does start reading it.

      // The world is up, so the main menu block above stands down for
      // good; it used to stand down on the first update instead, which is
      // not the same moment and is not a moment this file can be sure of.
      // A choice still up here was never made: see menuGone.
      if (choiceUp()) { menuGone(); }
      setMenuPhase(9);
      phase = 1; at = now;
      try {
        sp.browser.loadUrl(UI_URL);
        sp.browser.setVisible(true);
        sp.browser.setFocused(false);
        log('loading', UI_URL);
      } catch (e) {
        log('no browser backend:', e);
        phase = 9;
      }
      return;
    }

    // Back in the world after leaving it (#4615).
    if (cameBack(now)) { return; }

    /*
      The focus arbiter waits until our own overlays are in.

      It used to start the moment the browser existed, to cover the few seconds
      between the world loading and the overlays going in, because skymp5-client
      bound Enter to raise focus and nothing lowered it. That binding is gone
      now, and running early costs something real instead.

      The login widget is skymp5-client's page in this same browser, and it
      needs focus to be typed into. Nothing here claims focus on its behalf, so
      the arbiter saw focus up with no claim and took it back after a second,
      every second. From the outside that is a login box that accepts a few
      characters and then goes dead with the game already holding the keyboard,
      which is the freeze at character creation that has to be alt tabbed out
      of.

      Phase two is our overlays being in, which is after login, in the world,
      and is the first moment anything here has any business deciding who gets
      the keyboard.
    */
    if (phase >= 2) {
      // F6 and Escape first, so the focus they ask for is settled this frame.
      watchFocusKeys();
      applyFocus();
    }

    // Give the page time to parse before asking it to fetch anything. It is a
    // file on the same disk, so this is a pause, not a download.
    if (phase === 1 && now - at > 1200) {
      phase = 2; at = now;
      sentName = myName() || 'Traveller';
      // No token: whatever is on disk was minted for an earlier try and may
      // be spent, so the chat asks for its own when it connects (#1322).
      lastToken = joinToken();
      T.js('window.THORNSWOOD=' + JSON.stringify({
        host: HOST, port: VOICE_PORT, profileId: PROFILE, name: sentName,
        token: '', base: VOICE_URL, socket: VOICE_SOCKET_URL,
        chatFade: CHAT_FADE, chat: chatSettings(), needsBars: NEEDS_BARS, partyMarkers: PARTY_MARKERS, partyStrip: PARTY_STRIP, textSize: TEXT_SIZE
      }) + ';');
      OVERLAYS.forEach(inject);
      hudPageUp();
      // The token itself is never logged. It is what somebody would need to
      // join as this person, and this log is a file on disk.
      log('overlays injected. host', HOST + ':' + VOICE_PORT, 'profile', PROFILE,
          'as', sentName, '; the chat asks the launcher for its join token');
      return;
    }

    if (phase === 2 && now - at > 600) {
      phase = 3; at = now;
      T.ready = true;
      T.js('try{window.thornswoodChat&&window.thornswoodChat.show();}catch(e){}');
      log('ready');
      // Anything queued for the server before ready, which is always the
      // skills panel's '/pick refresh' (the panel mounts before this line),
      // goes now rather than on the next pick. Until 20 September it sat in
      // the queue and a person who never picked never saw their own state.
      tellServer('');
      return;
    }

    if (phase !== 3) return;

    try {
      // ---- visible --------------------------------------------------------
      // Visible is not only about what is drawn. TPInputService injects every
      // mouse move, click and key into CEF whenever the render handler reports
      // itself visible, asking nothing about focus. So it is held on while you
      // are playing, because that is when the chat and the names have to be on
      // screen, and held off in every game menu, because that is when CEF
      // answering a mouse move takes the cursor away from the menu that needs
      // it. Tilted's visibility is a plain bool other code flips, so both
      // directions have to be held rather than set.
      //
      // Never hidden while this file is the reason a menu is open. Raising
      // focus opens the game's own CursorMenu, so asking isInMenuMode here
      // would hide the browser at the exact moment somebody was handed the
      // chat box: the box vanishes, and because TPInputService only injects
      // input while the render handler reports itself visible, every letter
      // typed after that goes nowhere. That is the chat that draws, takes the
      // cursor, and then will not accept a word.
      //
      // An F6 focus is the same case with no claim behind it. Without the
      // middle test its CursorMenu turns this answer to hide, and the cursor F6
      // asked for would come up over a page no longer drawn or sent a click.
      const hide = !anyClaim() && !manualFocusSince && gameMenuOpen();
      if (sp.browser.isVisible() === hide) { sp.browser.setVisible(!hide); }

      // A menu opening while the chat box has the keyboard would leave the
      // caret in the box and the menu unusable, so the box is closed for it.
      //
      // Only these, and not busyMenuOpen's whole list. While focus is up the
      // game has no keyboard and no mouse, so nobody can open an inventory or
      // a map; the only menus that can appear are the ones the game raises by
      // itself. Asking the wide question here is how the box kept being taken
      // away half a second after it was given.
      if (claims.chat) {
        const over = interrupted();
        if (over) {
          say('closing the chat box, ' + over + ' opened');
          wantTyping(false);
        }
      }

      applyFocus();
    } catch (e) { }

    // Two watchdogs, because the worst outcome here is somebody standing in a
    // town unable to move and unable to say so.
    //
    // The first: a request the page never answered. Four seconds and the ask
    // is dropped, so enter simply did nothing.
    if (asked && now - asked > 4000) {
      asked = 0;
      say('asked the page for the keyboard and it never answered');
    }
    // The second: the page took it and then stopped talking, which is what a
    // crashed or reloaded front looks like from here. The keyboard comes back
    // whether or not anybody asks for it.
    if (claims.chat && beat && now - beat > 12000) {
      beat = 0;
      T.claimFocus('chat', false);
      log('the chat box went quiet, taking the keyboard back');
    }

    // The third, and the only one that does not trust the page at all.
    //
    // The heartbeat above catches a page that died. It cannot catch a page that
    // is perfectly healthy and simply never closes the box, which is what a
    // swallowed keystroke looks like: the beat keeps coming, typing=yes
    // forever, and the person cannot move. Holding the keyboard is capped
    // outright. Two minutes is far longer than anybody spends writing one line
    // and far shorter than giving up on the game.
    if (claims.chat && heldSince && now - heldSince > 120000) {
      heldSince = 0;
      T.js('try{window.thornswoodChat&&window.thornswoodChat.blurInput();}catch(e){}');
      T.claimFocus('chat', false);
      log('the chat box has held the keyboard for two minutes, taking it back');
    }

    checkServer(now);

    // Five seconds between saying so and doing it, so the line is readable.
    /*
      AND THE LINE IS ON THE SCREEN, WITH THE COUNTDOWN.

      Entry 159 on the To Do List: "Connection to the server was lost,
      returning to the main menu, on screen, with the countdown. Every online
      game does this." Until now the five seconds were a bare delay with
      nothing drawn, and the one sentence explaining them went to the log.

      Drawn here, in update, and in one place: checkServer's last lines say
      why a note from a tick callback never reaches the screen.

      One line for each whole second, not one per frame, because
      Debug.notification queues every call and a frame's worth would still be
      scrolling past long after the quit. The first line carries the reason
      whichever second it lands on, so a slow first frame cannot leave
      somebody looking at a bare number.
    */
    if (leaving && now - leaving >= 0 && now - leaving <= 5000) {
      /* Close the game connection on the first second, not after the quit.
         skymp5-client reconnects the moment a connection drops and then
         moves you to the last place the server had, which is a few feet
         behind where you were walking, and that move wins over the menu.
         The idle kick already closes it first for the same reason. */
      if (!leftClosed) {
        leftClosed = true;
        try {
          if (sp.mpClientPlugin && sp.mpClientPlugin.destroyClient) {
            sp.mpClientPlugin.destroyClient();
          }
        } catch (e) { log('could not close the connection to the game server:', e); }
      }
      const left = Math.max(1, Math.ceil((5000 - (now - leaving)) / 1000));
      if (left !== leavingSaid) {
        note((leavingSaid ? '' : 'the connection to the server was lost, ') +
             'returning to the main menu in ' + left);
        leavingSaid = left;
      }
    }
    if (leaving && now - leaving > 5000) {
      /* Once per outage (#4774). This used to push leaving an hour ahead,
         which brought the countdown and the quit back an hour later, at the
         menu or in whatever world the person was in by then. The outage ends
         here: checkServer stands down until they are in a world again. */
      leaving = 0;
      quitFor = true;
      // No longer in the world, and said so before the quit rather than after,
      // because after it there is no tick to say it in.
      outageTitlePending = !!globalThis.__thornswoodInWorld;
      try { globalThis.__thornswoodInWorld = false; } catch (e) { }
      try {
        if (sp.mpClientPlugin && sp.mpClientPlugin.destroyClient) {
          sp.mpClientPlugin.destroyClient();
        }
      } catch (e) { log('could not close the connection to the game server:', e); }
      try {
        sp.Game.quitToMainMenu();
      } catch (e) {
        outageTitlePending = false;
        log('could not quit to the main menu:', e);
        // On screen, because this is the one path where the person is left
        // standing in a world with no server behind it.
        note('the server is down. Close the game and press Play again.');
      }
    }

    // The name is a guess until the race menu has been through, so it is
    // checked now and then rather than once. setName reconnects, which is
    // cheap and is the only way the service will take a new one.
    if (now - at > 5000) {
      at = now;
      const n = myName();
      if (n && n !== sentName) {
        sentName = n;
        T.js('try{window.thornswoodNet&&window.thornswoodNet.setName(' +
             JSON.stringify(n) + ');}catch(e){}');
        log('name is now', n);
      }
    }

    /*
      The token the chat asked for (#1322). The chat says 'token? <profile>'
      when it is about to connect and has none, askToken writes the ask, the
      launcher writes its answer to voice-token.txt, and this hands it over:
      the file is read once a second while an ask is out, and not at all
      otherwise, in the background (#4765), and what it says is looked at the
      update it lands. setToken sends a try that is waiting on it at once.

      It used to read the file every five minutes and pass on whatever the
      launcher had renewed there, the same hour long token the launcher's own
      page held. A token opens one connection now, so one nobody asked for is
      no use to anybody.
    */
    if (tokenWant && now - tokenAt > 1000) {
      tokenAt = now;
      tokenRead.read();
    }
    const tokenTexts = tokenRead.take();
    if (tokenWant && tokenTexts) {
      const tok = firstToken(tokenTexts);
      if (tok && tok !== lastToken && tok !== tokenBeforeAsk && tokenProfile(tok) === tokenWant) {
        lastToken = tok;
        tokenWant = 0;
        T.js('try{window.thornswoodNet&&window.thornswoodNet.setToken(' +
             JSON.stringify(tok) + ');}catch(e){}');
        // Never the token itself, same as at injection.
        log('join token handed to the chat');
      }
    }
  }));

  // ------------------------------------------------------------ the server --
  // A black screen is not an answer.
  //
  // When the server stops, which it does on purpose every time an update is
  // published, the client does not say so and does not put anybody back
  // anywhere. It sits there, trying to connect again, and after a moment the
  // screen goes black, and the only way out is the task manager.
  //
  /*
    THE ENGINE'S CONNECTION EVENTS ARE WHAT IS WATCHED (#8956).

    This used to ask the server's resources folder for online.json every ten
    seconds (RESOURCE_URL: 3000 on the main server, 7788 on dev) and quit to
    the main menu after twelve asks in a row went unanswered. That is a
    different connection from the game's: a new TCP connection to another
    port each time, with its own name lookup, while the game talks to the
    server over its one UDP connection. On 13 Dec 2026, on main, one tester's
    PC could not open those reads for minutes at a time (its launcher's reads
    of 3000 and 7788 timed out in the same minutes) while its game connection
    stayed whole: the server measured a 29 ms ping, no loss and nothing
    waiting to send. Twelve unanswered reads put testers back at the main
    menu from a server that was up and a game that was still connected to
    it, one of them a few seconds into a restart's five minute countdown
    (#8999), which read as a restart with no warning.

    So the outage is read from the game connection's own events, which the
    fork's networkingService.ts leaves in storage.thornswoodConnection
    ({ state, error, at, seq }) as they happen:
      lost      the server closed the connection, or was not heard from for
                the client's 60 s timeout (MpClientPlugin.cpp); skymp5-client
                asks for a new connection at once.
      failed    a new connection was asked for and nothing at the server's
                address answered RakNet's handshake: the server is not there.
      accepted  the server took the connection.
    A failed connection while in a world is the outage, and the way back to
    the menu starts on it. A lost connection the server takes again carries
    on. There is no clock in this: every decision is one of those events.

    A restart is the same. Restart mode puts everybody out at the end of its
    countdown ("Get somewhere safe and log out"), and update mode's server
    stops for the deploy; the countdown in chat and on screen is the warning,
    and nothing more is read from online.json.
  */


  /*
    The last connection event of the engine's (#8956), as networkingService.ts
    left it, or null. By type: an unset key in storage is a function, not
    undefined (#3333).
  */
  function connectionInStorage() {
    try {
      const c = sp.storage.thornswoodConnection;
      return (c && typeof c === 'object') ? c : null;
    } catch (e) { return null; }
  }
  /* The newest event already acted on. A hot reload does not act on an old
     one again. */
  let connectionSeen = Number((connectionInStorage() || {}).seq) || 0;
  /* When the connection was lost in this world, 0 while it is whole. For the
     log only: how long it was gone. */
  let lostAt = 0;
  let leaving = 0;
  /* The game connection was closed for this outage, so a reconnect cannot
     put them back where they were standing. See the countdown above. */
  let leftClosed = false;
  /* The last whole second the way-out countdown put on screen, 0 before the
     first. See the quit in the tick above, the only place that can draw it. */
  let leavingSaid = 0;
  /* The quit for an outage has run, and nothing is watched until the person
     is in a world again: there is no game connection left to lose (#4774).
     The world flag is set by the first arrival in the tick above; coming
     back after leaving the world does not set it again yet, which is #4615,
     so until that lands the check stays off for the rest of the session. */
  let quitFor = false;

  function checkServer(now) {
    const c = connectionInStorage();
    const seq = c ? (Number(c.seq) || 0) : 0;
    const fresh = seq > connectionSeen;
    if (fresh) { connectionSeen = seq; }
    if (leaving) return;
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (quitFor) {
      if (!here) return;
      // A new world, so a new watch: none of the last outage carries over.
      quitFor = false;
      lostAt = 0;
      leftClosed = false;
      leavingSaid = 0;
      log('in a world again, watching the server again');
    }
    if (!fresh) return;
    const state = String(c.state || '');
    const why = String(c.error || '');
    if (state === 'accepted') {
      if (lostAt) {
        log('the game connection is back after', Math.round((now - lostAt) / 1000), 's');
      }
      lostAt = 0;
      return;
    }
    // Out of a world there is no game connection to watch: the choice, the
    // menus and every way this file closes the connection on purpose clear
    // the world flag first.
    if (!here) {
      lostAt = 0;
      return;
    }
    if (state === 'lost') {
      lostAt = now;
      log('the game connection was lost (' + (why || 'no reason given') +
          '); the engine is asking the server for a new one');
      return;
    }
    if (state !== 'failed') return;
    leaving = Date.now();
    /*
      A LOG LINE, NOT A NOTE, AND ON PURPOSE.

      The quit in the update tick above draws the message and the countdown,
      where game calls work, so there is one message and one countdown however
      the outage was noticed. A note from a tick callback would only ever reach
      the log: SkyrimPlatform delivers those where there is no Papyrus VM, and
      CallNativeApi.cpp throws "can't be called in this context" (entry 159).
    */
    say('the server has gone down, going back to the menu');
    log('server unreachable: ' + (lostAt ? 'the game connection was lost ' +
        Math.round((now - lostAt) / 1000) + ' s ago and ' : '') +
        'nothing at the server\'s address answered a new connection, quitting to the main menu');
  }

  /*
    Close the game, the one way this file ends Skyrim, for the three things
    that ask: the character choice page's Close the game ('select:quit'),
    the K panel's Close Skyrim while creating ('skills:quit'), and the close
    key in the RaceSex Menu (CLOSE_GAME_KEY). Every one of them asks twice
    before it gets here, so nothing here asks again.

    The two notes on 'select:quit' in the handler below say why this is
    win32.exitProcess and not Debug.quitGame, and why the browser is put down
    first. They were written for the character page and hold for all three:
    exitProcess needs no Papyrus, so it works from a tick as well as from
    the key's update.

    closingGame goes up first, so the race menu closing as the game comes
    apart is told as /racedown, not as a finished face.

    The connection to the game server is closed before the exit (#6724).
    exitProcess ends the process without closing it, so the server never
    heard this game leave and held it for its own 60 s timeout, and the same
    account picking again inside that minute was turned away as a second
    game (24 Nov, main: three refusals 1 to 3 s after a close). destroyClient
    puts the client down, and the client's own shutdown says goodbye to the
    server and returns once the server has it (fork #204, at most 500 ms).
    It is done only when exitProcess is there to follow it, so a game that
    cannot close stays connected.
  */
  function closeGame(from) {
    closingGame = true;
    log('menu: closing the game, asked from ' + from);
    try {
      T.js('try{' +
           'var v=document.querySelector("#ts-select video");' +
           'if(v){v.pause();v.removeAttribute("src");v.load();}' +
           'var a=document.querySelectorAll("audio");' +
           'for(var i=0;i<a.length;i++){a[i].pause();a[i].removeAttribute("src");}' +
           '}catch(e){}');
    } catch (e) { }
    try { sp.browser.setFocused(false); } catch (e) { }
    try { sp.browser.setVisible(false); } catch (e) { }

    let asked = false;
    try {
      if (sp.win32 && typeof sp.win32.exitProcess === 'function') {
        try { sp.mpClientPlugin.destroyClient(); log('menu: closed the connection to the game server'); }
        catch (e) { log('menu: could not close the connection to the game server:', e); }
        sp.win32.exitProcess();
        asked = true;
      }
    } catch (e) {
      log('menu: win32.exitProcess threw:', e);
    }
    if (!asked) {
      // Older clients have no win32. Debug.quitGame will almost certainly
      // throw from a tick for the reason in the notes, but a refusal that is
      // logged is better than none, and the page's own timeout puts the
      // button back.
      try { sp.Debug.quitGame(); asked = true; }
      catch (e) { log('menu: nothing could close the game:', e); }
    }
    if (asked) { log('menu: asked the engine to exit'); }
    else { closingGame = false; }
  }

  /*
    Whether the server's last word on this character is that it is being
    created. Read off the view the K panel passes back ('skills:view', see
    the tree block), so 'skills:quit' is taken only from somebody the server
    itself says is still creating, whatever the page thinks.
  */
  let skillsCreating = false;
  let skillsHallWalking = false;
  // Escape is kept from the game the whole time a character is being made
  // (keepEscKey), so nothing of Skyrim's opens over the walk back.
  function returnFromHallWalk(e) {
    if (!skillsHallWalking || claims.chat || e.code !== ESC) return false;
    tellServer('/pick halldoor return');
    return true;
  }

  function skillsCreatingFrom(json) {
    try {
      const v = JSON.parse(String(json));
      const p = (v && v.panel && typeof v.panel === 'object') ? v.panel : v;
      skillsCreating = !!(p && p.creating);
      const walking = skillsCreating && !!(p.hallDoors && p.hallDoors.walking);
      const startedWalking = walking && !skillsHallWalking;
      skillsHallWalking = walking;
      if (startedWalking) {
        sp.Debug.notification('Open the door of the hold you want to start in. Press Escape to return.');
      }
    } catch (e) { }
  }

  sp.on('browserMessage', guard('browserMessage', (event) => {
    const a = event.arguments;
    if (!a) return;
    // The main menu's pick, addressed to skymp5-client and overheard here.
    if (a[0] === 'thornswood' && a[1] === 'select') {
      const id = Number(a[2]) || 0;
      if (id > 0) { menuChose(id); }
      return;
    }
    if (a[0] === 'thornswood-front' && String(a[1]).indexOf('where ') === 0) {
      const parts = String(a[1]).split(/\s+/);
      menuWhere(parts[1] || '', parts[2] || '');
      return;
    }
    if (a[0] !== 'thornswood-front') return;
    const what = String(a[1]);

    // Words above heads and speaking marks, never logged (overheadMessage).
    if (overheadMessage(what)) { return; }

    // A held key on the choice page asking who has the keyboard now (#591).
    if (what.indexOf('select:keycheck ') === 0) {
      menuBeatAt = Date.now();
      menuKeyCheck(what.slice(16));
      return;
    }

    // The chat is about to connect and has no join token (#1322).
    if (what.indexOf('token? ') === 0) {
      askToken(what.slice(7));
      return;
    }

    // The delete icon carries the typed name to the launcher, which asks the
    // site to verify ownership and queue offline deletion.
    // The scroll in front of the choice: its checkbox, and the way back.
    // One word on disk for the launcher to pass on next time.
    if (what === 'select:intro off' || what === 'select:intro on') {
      try { require('fs').writeFileSync(INTRO_FILE, what.slice(13) + '\n'); }
      catch (e) { log('menu: could not write the scroll setting:', e); }
      log('menu: the scroll at the start is now', what.slice(13));
      menuBeatAt = Date.now();
      return;
    }
    if (what.indexOf('select:forget ') === 0) {
      try {
        const deletion = JSON.parse(what.slice(14));
        if (deletion && Number.isSafeInteger(deletion.id) && deletion.id > 0 && typeof deletion.name === 'string') {
          require('fs').appendFileSync(FORGET_FILE, JSON.stringify(deletion) + '\n');
          log('menu: requesting deletion for character', deletion.id);
        }
      } catch (e) { log('menu: could not write the deletion request for the launcher'); }
      return;
    }
    /*
      Close the game, asked for from the character choice page.

      Patrick, 22 September: "add a close game button in the main menu with
      the chacrther selector". There was no way out of that page except
      alt-tabbing and killing the process, which is also what somebody does
      when the page itself is stuck, and Djinn's "Timed out" report ends with
      exactly that: "have to task out exit".

      Debug.quitGame is the engine's own exit and is what the main menu's Quit
      does. It goes through the front rather than the page because nothing in
      a browser can close Skyrim, and the page already talks to this plugin.

      The page asks twice before sending this, so there is no confirm here: a
      message that only arrives after somebody has said yes to leaving is not
      one to second guess.
    */
    // Are you still here (#1142); see the idle check.
    if (what === 'afk:here') { afkStillHere(); return; }
    if (what === 'afk:shown') { afkShown(); return; }
    if (what.indexOf('afk:out') === 0) {
      // From the relay (the server moved them) or the page; the move itself
      // needs update, where quitToMainMenu can run.
      if (!afkGone && !afkOutAsked) { afkOutAsked = 'the server moved them out for being idle'; }
      return;
    }
    if (what.indexOf('afk:') === 0) { log('idle window:', what.slice(4)); return; }
    // The server is ending this session (#1157), from the relay; the move
    // itself needs update, where quitToMainMenu can run. See sessionEnded.
    if (what === 'session:end') {
      if (!sessionEndAsked) { sessionEndAsked = String(a[2] || 'The server ended this session.'); }
      return;
    }
    // The pick, asking for a seat first (#481); see the line block.
    if (what.indexOf('select:want ') === 0) {
      menuBeatAt = Date.now();
      const wid = Number(what.slice(12)) || 0;
      if (wid > 0) { lineWant(wid); }
      return;
    }
    if (what === 'select:quit') {
      log('menu: closing the game, asked from the character choice page');
      // Nothing about the line may stop the quit.
      try { lineLeave(); } catch (e) { }
      /*
        win32.exitProcess, NOT Debug.quitGame, and the difference is the whole
        bug.

        Patrick, 22 September: "close game button in main menu doesnt wokr
        just says closing game forever", then "O it eventually closed it after
        like a whole minuite or so".

        Debug.quitGame is a PAPYRUS native. Every one of those needs a live VM
        and stack, which SkyrimPlatform only has inside its update handler:
        CallNativeApi throws "can't be called in this context" when the VM
        pointer is null. A browserMessage does not arrive inside one. It comes
        off a CEF thread and is handed over as a tick task, and tick tasks run
        with no VM at all, so the call threw every single time and the catch
        below ate it. thornswood-emotes.js has the same lesson written out at
        length, and solves it by queueing to update.

        QUEUEING WOULD NOT HAVE HELPED HERE. This button is only ever pressed
        at the main menu, and there is no update event at the main menu: the
        update loop is driven by a Papyrus native, so with no game loaded it
        never fires. That is why the whole character choice block in this file
        runs on tick rather than update.

        win32.exitProcess is a plain function with no Papyrus anywhere near
        it: it sets the engine's own quitGame flag, which is what
        Debug.quitGame ends up doing anyway. It works from a tick.

        The minute he waited was the game shutting down on its own terms after
        he gave up and closed it another way, not this call working slowly.
      */
      /*
        THE BROWSER IS PUT DOWN FIRST, AND THAT IS THE SLOW PART.

        Patrick, after the first fix: "close game button in main menu takes too
        long to actually close the game."

        Asking the engine to quit is instant. What is not is the unwind:
        SkyrimPlatform starts CEF with a multi threaded message loop, a
        windowless renderer and a separate browser subprocess, and CefShutdown
        is never called anywhere in the tree. So the UI, IO and renderer
        threads and the child process are left for the operating system to
        reap while the game is already coming apart, which is a well known way
        to sit there for a long time.

        And at the moment this button is pressed the page is doing its
        heaviest work: the character chooser is playing a looping background
        video and the theme track. An active video and audio pipeline inside a
        windowless CEF at teardown is the worst case of an already bad case.

        None of that can be fixed from here, since the shutdown is the
        engine's. What CAN be done is arriving at it with less to unwind: stop
        the media, drop focus, hide the browser, and only then ask to exit.

        The code these two notes describe is closeGame, above this handler,
        since the K panel's Close Skyrim and the close key in the RaceSex
        Menu end the game the same way.
      */
      closeGame('the character choice page');
      return;
    }
    // The character choice page reports in plain lines: ready, alive, the
    // first mouse move, the music, the pick. Every one is a pulse for the
    // silence watch above; the alive beats are not written down, the rest are.
    if (what.indexOf('select:') === 0) {
      menuBeatAt = Date.now();
      // The page mounted after our first tick or reloaded while choosing.
      if (choiceUp() && what.indexOf('select:ready ') === 0) { menuWatch(menuBeatAt, true); }
      // Their turn in line, and a minute to press Join now: the taskbar
      // button flashes until the game is in front.
      if (what === 'select:line: our turn' && sp.win32 && typeof sp.win32.flashWindow === 'function') { sp.win32.flashWindow(); }
      if (what.indexOf('select:alive') !== 0) { log('choice page:', what.slice(7)); }
      return;
    }
    // The loading screen (#3130) says when it went up and down by the page's
    // own clock, and how far the loop played. Sent during a load, so they
    // reach this log after it: the times in them are the record, not this
    // log's.
    if (what.indexOf('load:') === 0) { log('loading screen:', what.slice(5)); return; }

    /*
      The skills panel says when it opens and closes rather than being
      assumed. It can close itself on Escape, and a focus claim left up after
      that is a keyboard that never comes back, which is the failure
      claimFocus logs every single time for exactly this reason.
    */
    /*
      The three social panels say when they open and close, the same as the
      skills panel and for the same reason: a panel can close itself on
      Escape, and a focus claim left up after that is a keyboard that never
      comes back.
    */
    if (what === 'social:unavailable') {
      note('The social connection is loading. Try again in a moment.'); return;
    }
    if (what === 'party:opened' || what === 'journal:opened' || what === 'board:opened') {
      tellServer('/party refresh');
    }
    if (what.indexOf('party:request ') === 0) {
      const id = what.slice('party:request '.length);
      shownPartyRequest = /^[a-f0-9]{32}$/.test(id) ? id : '';
      return;
    }
    if (what === 'party:opened') { T.claimFocus('party', true); return; }
    if (what === 'party:closed') { T.claimFocus('party', false); return; }
    if (what === 'menu:ready') { tellQuestMarks(); return; }
    if (what.indexOf('menu:quest-marker ')===0) { placeQuestMarker(what.slice(18)); return; }
    if (what === 'journal:opened') { T.claimFocus('journal', true); return; }
    if (what === 'journal:closed') { T.claimFocus('journal', false); return; }
    if (what === 'board:opened') { T.claimFocus('board', true); return; }
    if (what === 'board:closed') { T.claimFocus('board', false); return; }
    // The hold's drop box (#2298): its own panel, opened by E on the box.
    if (what === 'box:opened') { T.claimFocus('box', true); return; }
    if (what === 'box:closed') { T.claimFocus('box', false); return; }
    if (what === 'box:ready') { log('the drop box panel is in'); return; }
    // The trade ships' panel (#2700): a dock crate's E, or Ports and routes on K.
    if (what === 'ship:opened') { T.claimFocus('ship', true); return; }
    if (what === 'ship:closed') { T.claimFocus('ship', false); return; }
    if (what === 'ship:ready') { log('the trade ships panel is in'); return; }
    // A market stall's panel (#3160): the lock key at a stall.
    if (what === 'stall:opened') { T.claimFocus('stall', true); return; }
    if (what === 'stall:closed') { T.claimFocus('stall', false); return; }
    if (what === 'stall:ready') { log('the market stall panel is in'); return; }
    // The door into a dungeon (#8088): the server's view, sent when E on the
    // door was held back, opens it; Enter and Turn back go to the server.
    if (what === 'dungeon:opened') { T.claimFocus('dungeon', true); return; }
    if (what === 'dungeon:closed') { T.claimFocus('dungeon', false); return; }
    if (what === 'dungeon:ready') { log('the dungeon door panel is in'); return; }
    // What a dungeon container or body holds (#8989): the server's list, sent
    // when E on it is held back; Take, Take all and Close go to the server.
    if (what === 'loot:opened') { T.claimFocus('loot', true); return; }
    if (what === 'loot:closed') { T.claimFocus('loot', false); return; }
    if (what === 'loot:ready') { log('the dungeon loot list is in'); return; }
    // Built dungeons (the Server Mechanics package, 14 Dec 2026): /dungeons
    // opens the panel from the server's view; its buttons go to the server.
    // The zone title on the same page never takes the keyboard.
    if (what === 'dungeons:opened') { T.claimFocus('dungeons', true); return; }
    if (what === 'dungeons:closed') { T.claimFocus('dungeons', false); return; }
    if (what === 'dungeons:ready') { log('the built dungeons panel is in'); return; }
    // The carcass panel (#9215): the server's view, sent when a Hunter's E on
    // an animal body was held back; its step buttons go to the server.
    if (what === 'carcass:opened') { T.claimFocus('carcass', true); return; }
    if (what === 'carcass:closed') { T.claimFocus('carcass', false); return; }
    if (what === 'carcass:ready') { log('the carcass panel is in'); return; }
    // A stray in its den, or your own pet (#8109): the server's view, sent
    // when E on it reached the server as /merchant e, opens it; its buttons
    // go to the server as /pet.
    if (what === 'pet:opened') { T.claimFocus('pet', true); return; }
    if (what === 'pet:closed') { T.claimFocus('pet', false); return; }
    if (what === 'pet:ready') { log('the pet panel is in'); return; }
    // Fishing (the Server Mechanics package): the server's view opens it; the
    // rod goes away with it, however it closed.
    if (what === 'fishing:opened') { T.claimFocus('fishing', true); return; }
    if (what === 'fishing:closed') { T.claimFocus('fishing', false); fishingRod.closed(); return; }
    if (what === 'fishing:ready') { log('the fishing panel is in'); return; }
    if (what.indexOf('board:near ') === 0) {
      const bits = what.slice('board:near '.length).trim().split(/\s+/);
      if (bits[0] === 'none' || bits.length < 3) { boardNear = null; return; }
      let hold = '';
      let bx, by, bz;
      if (bits.length >= 4 && !isFinite(Number(bits[0]))) {
        hold = bits[0];
        bx = Number(bits[1]); by = Number(bits[2]); bz = Number(bits[3]);
      } else {
        bx = Number(bits[0]); by = Number(bits[1]); bz = Number(bits[2]);
      }
      if (!isFinite(bx) || !isFinite(by) || !isFinite(bz)) { boardNear = null; return; }
      boardNear = { hold: hold, x: bx, y: by, z: bz };
      return;
    }
    if (what === 'maneuvers:opened') { T.claimFocus('maneuvers', true); return; }
    if (what === 'maneuvers:closed') { T.claimFocus('maneuvers', false); return; }
    if (what === 'maneuvers:ready') { log('the maneuver panel is in'); maneuversToPage(); return; }
    if (what === 'maneuvers:refresh') { treeForwardInstall(); tellServer('/pick refresh'); return; }
    if (what === 'help:opened') { T.claimFocus('help', true); return; }
    if (what === 'help:closed') { T.claimFocus('help', false); return; }
    if (what === 'help:ready') { log('the help panel is in'); helpToPage(); return; }
    // Report a problem (#3155): to the game server as /problem, which takes
    // where the character stands itself and sends it on to the site.
    if (what.indexOf('help:blessing ') === 0) {
      tellServer('/shrine-blessing ' + what.slice('help:blessing '.length));
      return;
    }
    // A faction's semester at its shrine (#8583).
    if (what.indexOf('help:study ') === 0) {
      tellServer('/shrine-study ' + what.slice('help:study '.length));
      return;
    }
    if (what.indexOf('help:prayer ') === 0) {
      tellServer('/shrine-prayer ' + what.slice('help:prayer '.length));
      return;
    }
    if (what.indexOf('help:problem ') === 0) {
      const text = what.slice(13).replace(/\s+/g, ' ').trim().slice(0, 1000);
      if (text) { log('help: a problem report sent,', text.length, 'characters'); tellServer('/problem ' + text); }
      return;
    }
    // Report a problem's other two kinds, which go to staff alone: about a person, and somebody stuck.
    if (what.indexOf('help:report ') === 0 || what.indexOf('help:staff ') === 0) {
      const about = what.indexOf('help:report ') === 0;
      const text = what.slice(about ? 12 : 11).replace(/\s+/g, ' ').trim().slice(0, 1000);
      if (text) { log('help: staff asked', about ? 'about a person' : 'for help'); tellServer((about ? '/report ' : '/helpme ') + text); }
      return;
    }
    // The Settings panel (#3126): every change it asks for is checked and written here.
    if (what === 'settings:opened') { settingsShown = true; T.claimFocus('settings', true); settingsToPage(''); return; }
    if (what === 'settings:closed') { settingsShown = false; T.claimFocus('settings', false); return; }
    // How fast the page is (#9081), from thornswood-bridge.js every 30 s.
    if (what.indexOf('page:speed ') === 0) { heardPageSpeed(what.slice('page:speed '.length)); return; }
    if (what === 'settings:ready') { log('the settings panel is in'); settingsToPage(''); return; }
    // A tab of the Esc menu now, which has the keyboard's claim itself.
    if (what === 'settings:up' || what === 'settings:down') { settingsShown = what === 'settings:up'; return; }
    if (what.indexOf('settings:set ') === 0 || what.indexOf('settings:use ') === 0) {
      const bits = what.slice('settings:set '.length).trim().split(/\s+/);
      setSetting(bits[0], bits[1], what.indexOf('settings:use ') === 0);
      return;
    }
    if (what.indexOf('settings:many ') === 0) { setNumbers(what.slice('settings:many '.length)); return; }
    if (what.indexOf('settings:reset ') === 0) { resetSettings(what.slice('settings:reset '.length)); return; }
    // The microphone's name as the launcher spells it, spaces and all, '' for the default one.
    if (what.indexOf('settings:microphone ') === 0) {
      if (typeof T.pickMicrophone === 'function') { T.pickMicrophone(JSON.parse(what.slice('settings:microphone '.length))); }
      return;
    }
    if (what === 'trade:opened') { T.claimFocus('trade', true); return; }
    if (what === 'trade:closed') { T.claimFocus('trade', false); return; }
    if (what === 'repair:opened') { T.claimFocus('repair', true); return; }
    if (what === 'repair:closed') { T.claimFocus('repair', false); return; }
    if (what === 'repair:ready') { log('the repair panel is in'); return; }
    if (what === 'preserve:opened') { T.claimFocus('preserve', true); return; }
    if (what === 'preserve:closed') { T.claimFocus('preserve', false); return; }
    if (what === 'preserve:ready') { log('the preserving panel is in'); return; }
    if (what === 'furniture:opened') { T.claimFocus('furniture', true); return; }
    if (what === 'furniture:closed') { stopDesigner(); T.claimFocus('furniture', false); return; }
    if (what.indexOf('furniture:') === 0 && designerMessage(what)) { return; }
    if (what === 'furniture:ready') { log('the furniture panel is in'); return; }
    if (what === 'treat:opened') { T.claimFocus('treat', true); return; }
    if (what === 'treat:closed') { T.claimFocus('treat', false); return; }
    if (what === 'treat:ready') { log('the treatment panel is in'); return; }
    if (what === 'merchant:opened') { T.claimFocus('merchant', true); return; }
    if (what === 'merchant:closed') { T.claimFocus('merchant', false); return; }
    if (what === 'merchant:ready') {
      log('the merchant panel is in');
      return;
    }
    // The ride panel (#1635): see THE RIDE PANEL WAITS above.
    if (what === 'ride:wants' || /^ride:wants-driver [1-9][0-9]{0,9}$/.test(what)) {
      rideServerDriver = what === 'ride:wants' ? 0 : Number(what.slice('ride:wants-driver '.length)) >>> 0;
      rideResponseAt = Date.now();
      say('the server sent the ride panel for driver ' + (rideServerDriver || rideDriver >>> 0).toString(16));
      rideState = 'waiting'; return;
    }
    if (what === 'ride:opened') { rideState = 'up'; T.claimFocus('ride', true); return; }
    if (what === 'ride:closed') {
      T.claimFocus('ride', false);
      if (rideState === 'up') { rideState = ''; rideServerDriver = 0; }
      return;
    }
    if (what === 'ride:ready') { log('the ride panel is in'); return; }
    if (what === 'party:ready' || what === 'journal:ready' || what === 'trade:ready' || what === 'board:ready') {
      if (what === 'party:ready') { requestKeysToPage(); }
      tellServer(what === 'trade:ready' ? '/trade refresh' : '/party refresh');
      log('the ' + what.split(':')[0] + ' panel is in');
      return;
    }

    /*
      Close Skyrim, from the K panel while creating. The page offers it only
      while creating and asks twice first (closeButton in
      thornswood-skills.js); this also asks the server's own last word, so
      nothing outside creation can end the game from here.
    */
    if (what === 'skills:quit') {
      if (!skillsCreating) {
        log('skills: the panel asked to close the game, but the server last said this character is not being created; not closing');
        return;
      }
      closeGame('the K panel, while creating');
      return;
    }
    if (what.indexOf('skills:quit ') === 0) { log('skills:', what.slice(7)); return; }

    if (what === 'skills:opened') { T.claimFocus('skills', true); return; }
    if (what === 'skills:closed') { T.claimFocus('skills', false); return; }
    if (what === 'skills:ready' || what === 'skills:refresh') {
      if (what === 'skills:ready') {
        log('the skills panel is in');
      }
      // The panel mounts after the first property write of the session, so
      // it asks the server to say again what this character already is, and
      // asks again every time it opens. The answer comes back through the
      // property's own updateOwner script.
      //
      // That script hands the view to the page and never to this file, so the
      // page is asked to pass it back before the answer to that refresh
      // arrives. See the tree block below.
      treeForwardInstall();
      tellServer('/pick refresh');
      return;
    }
    if (what.indexOf('skills:pick ') === 0) {
      /*
        Sent to the server as a slash line over the chat socket, the same
        route a broken lockpick travels. The voice service stamps the profile
        id from the connection, so what arrives is "this person picked",
        never "this text claims to be". The server answers by rewriting the
        property, which is what redraws the panel; a refusal comes back as a
        chat line saying why.
      */
      const rest = what.slice(12).trim();
      log('skills: picked', rest, '- sent as /pick');
      tellServer('/pick ' + rest);
      return;
    }

    /*
      The panel view, passed back out of the page. Two spellings, because two
      halves can send it: the forwarder this file puts on the panel's setData
      sends the whole view, and a panel that decides to send the totals on its
      own can send the map by itself. The same numbers arriving twice cost
      nothing; an unchanged map is never applied twice.
    */
    if (what.indexOf('skills:view ') === 0) {
      skillsCreatingFrom(what.slice(12));
      treeFromView(what.slice(12));
      maneuversFromView(what.slice(12));
      perksFromView(what.slice(12));
      return;
    }
    if (what.indexOf('skills:effects ') === 0) { treeFromMap(what.slice(15)); return; }

    if (what === 'typing') { beat = Date.now(); return; }
    if (what === 'typing-idle') {
      log('nobody typed for a while, the box is giving the keyboard back');
      return;
    }

    if (what === 'typing-on') {
      if (chatGameMenuOpen) { return; }
      asked = 0;
      beat = Date.now();
      T.claimFocus('chat', true);
      return;
    }

    if (what === 'typing-off') {
      asked = 0;
      T.claimFocus('chat', false);
      return;
    }

    if (what === 'typing-fail') {
      asked = 0;
      boxReady = false;
      T.claimFocus('chat', false);
      say('the page has no chat box, so the keyboard stays with the game');
      return;
    }

    if (what === 'chat is up') {
      boxReady = true;
      syncChatGameMenu(true);
      log('chat box is ready, enter is immediate from here');
      return;
    }

    /*
      The page can be reloaded out from under us, and on some machines it is.
     
      The bridge announces itself once per page load. Seeing it again after the
      overlays have gone in does not mean the bridge restarted, it means the
      page did, and everything our scripts built went with it: the chat box, the
      microphone indicator, the wheel. The scripts themselves are gone too.
     
      Nothing noticed, because by then this file has reached its last phase and
      stops injecting. One machine's log is the whole story:
     
          overlays injected
          thornswood-voice.js is in
          ready
          bridge is up            <- the page went away here
     
      followed by a session of "the page has no chat box" and a voice log that
      never gets past being told to open a microphone. Same files as everybody
      else, same build, and nothing on screen, because the browser was showing
      a page our overlays had already been removed from.
     
      Whoever reloads it, the answer from here is the same: go back and put them
      in again. Injection already refuses to add a script twice, so a spurious
      one costs nothing.
    */
    if (what === 'bridge is up') {
      if (phase >= 2) {
        say('the page reloaded after the overlays went in, putting them back');
        phase = 1;
        at = Date.now();
        boxReady = false;
        T.ready = false;
        shownPartyRequest = '';
        // Every window went with the page, so every claim on one goes too
        // (#9529): a claim left up here holds the keyboard for a window
        // nobody can see or close.
        for (const who of Object.keys(claims)) {
          if (claims[who]) { try { T.claimFocus(who, false); } catch (e) { } }
        }
      }
      return;
    }

    log(what);
  }));

  // ------------------------------------------------- the map's calendar --
  /*
    THE MAP'S CALENDAR: THE DATE, THE SEASON AND THE SERVER CLOCK (#3156).

    Patrick, 22 Oct 2026, on his page: C, on the map menu. A strip at the top
    of the screen while MapMenu is up, gone the moment it closes:

      Morndas, 26th of Frostfall, 4E 205
      Autumn, winter in 3 days
      Server clock 9:46 AM MDT, yours 4:46 PM
      Game hour 3:46 PM, on UTC

    THE DATE is the game's own calendar, the globals the game's map line
    reads (GameDay 0x37, GameMonth 0x36, GameYear 0x35), which the engine's
    TimeService writes from today's date in UTC. It is read here rather than
    worked out again, so this line and the game's never disagree.

    THE DAY OF THE WEEK leads the date (#8450), as the Wait menu's line does:
    the game takes it from the whole days of GameDaysPassed (0x39), seven to
    a week from Sundas (GetDayOfWeek and GetTimeDateString in SkyrimSE.exe,
    measured 7 Dec 2026, #4661). The engine's TimeService sets those whole
    days from the same date in UTC, counted from Sundas 28 December 2025, so
    the day is the real day of the week and the same for everybody.

    THE SEASON AND THE SERVER CLOCK are the server's, handed over by the
    calendar property (gamemode.js, THE DATE, THE SEASON AND THE SERVER CLOCK
    ON THE MAP) through globalThis.thornswoodCalendar, as the drunk screen's
    is. The server clock is the box's zone put on this machine's own clock,
    the clock the sky already runs on. Yours shows only when your zone is not
    the server's. Before the server has said anything, the date shows alone.

    THE GAME HOUR (#9741) is the hour the sky and the game's own menus show,
    the GameHour global (0x38), which the engine's TimeService sets from UTC
    (#9083). It is neither the server clock nor yours, so without this line
    the game's 5:23 PM next to "Server clock 10:24 AM MST, yours 12:24 PM"
    read as two clocks that disagree. The line reads the global itself rather
    than working the hour out again, so it always shows what the game shows.
    After it comes the clock the server says the hour is on: "on UTC" for the
    plain realm clock, "set by staff" once staff moved the hour or its rate on
    the staff panel, nothing before the server has said.

    Read once a second while the map is up, and written to the page only when
    a line changed, which is once a minute.
  */
  const MAP_MENU = 'MapMenu';
  const MAP_CAL_ID = 'ts-map-calendar';
  const MAP_CAL_EVERY_MS = 1000;
  // GameMonth counts from 0, Morning Star.
  const MONTHS = ['Morning Star', 'Sun\'s Dawn', 'First Seed', 'Rain\'s Hand', 'Second Seed', 'Midyear',
                  'Sun\'s Height', 'Last Seed', 'Hearthfire', 'Frostfall', 'Sun\'s Dusk', 'Evening Star'];
  const GAME_DAY = 0x37;
  const GAME_MONTH = 0x36;
  const GAME_YEAR = 0x35;
  const GAME_DAYS_PASSED = 0x39;
  const GAME_HOUR = 0x38;
  // GameDaysPassed's whole days, seven to a week, count from Sundas.
  const WEEKDAYS = ['Sundas', 'Morndas', 'Tirdas', 'Middas', 'Turdas', 'Fredas', 'Loredas'];
  let mapCalendar = null;   // what the server last handed over
  // Shared with the weather owner. Only plain data survives an update.
  globalThis.thornswoodOpenMap = null;
  let mapCalAt = 0;
  let mapCalShown = '';
  let mapCalUnread = false; // the calendar could not be read, said once a map

  globalThis.thornswoodCalendar = function (v) { mapCalendar = v; mapCalShown = ''; };

  function ordinal(n) {
    const t = n % 100;
    if (t >= 11 && t <= 13) { return n + 'th'; }
    if (n % 10 === 1) { return n + 'st'; }
    if (n % 10 === 2) { return n + 'nd'; }
    if (n % 10 === 3) { return n + 'rd'; }
    return n + 'th';
  }

  function clock12(h, m) {
    const hh = h % 12 === 0 ? 12 : h % 12;
    return hh + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM');
  }

  function gameGlobal(id) {
    const gv = sp.GlobalVariable.from(sp.Game.getFormEx(id));
    return gv ? Math.floor(gv.getValue()) : NaN;
  }

  function mapDateLine() {
    let day, month, year, days;
    try {
      day = gameGlobal(GAME_DAY);
      month = gameGlobal(GAME_MONTH);
      year = gameGlobal(GAME_YEAR);
      days = gameGlobal(GAME_DAYS_PASSED);
    } catch (e) {
      if (!mapCalUnread) { mapCalUnread = true; log('map calendar: the game\'s calendar could not be read: ' + e); }
      return '';
    }
    if (!(day >= 1 && day <= 31) || !(month >= 0 && month <= 11) || !(year >= 1) || !(days >= 0)) {
      if (!mapCalUnread) {
        mapCalUnread = true;
        log('map calendar: the game\'s calendar reads day ' + day + ', month ' + month + ', year ' + year +
            ', days passed ' + days + ', so no date');
      }
      return '';
    }
    return WEEKDAYS[days % 7] + ', ' + ordinal(day) + ' of ' + MONTHS[month] + ', 4E ' + year;
  }

  /* The date alone, for a page of a journal: '17 Last Seed, 4E 202'. */
  function journalDate() {
    const day = gameGlobal(GAME_DAY), month = gameGlobal(GAME_MONTH), year = gameGlobal(GAME_YEAR);
    return day >= 1 && day <= 31 && month >= 0 && month <= 11 && year >= 1 ? day + ' ' + MONTHS[month] + ', 4E ' + year : '';
  }
  let journalDateAsked = false;
  sp.on('browserMessage', guard('journal date asked', (event) => {
    const a = event && event.arguments;
    if (a && a[0] === 'thornswood-front' && a[1] === 'menu:game-date') { journalDateAsked = true; }
  }));
  sp.on('update', guard('journal date', () => {
    if (!journalDateAsked) { return; }
    journalDateAsked = false;
    T.js('window.thornswoodMenu&&window.thornswoodMenu.setGameDate(' + JSON.stringify(journalDate()) + ')');
  }));

  function untilWords(ms) {
    const H = 3600000;
    if (ms >= 36 * H) { return 'in ' + Math.round(ms / (24 * H)) + ' days'; }
    if (ms >= 90 * 60000) { return 'in ' + Math.round(ms / H) + ' hours'; }
    return 'within the hour';
  }

  function capital(w) { return w.charAt(0).toUpperCase() + w.slice(1); }

  function mapSeasonLine(cal, now) {
    if (!cal || !cal.season) { return ''; }
    const line = capital(cal.season);
    if (!cal.next || !(cal.turns > now)) { return line; }
    return line + ', ' + cal.next + ' ' + untilWords(cal.turns - now);
  }

  function mapClockLine(cal, now) {
    if (!cal || typeof cal.off !== 'number' || !isFinite(cal.off)) { return ''; }
    const s = new Date(now + cal.off * 60000);
    let line = 'Server clock ' + clock12(s.getUTCHours(), s.getUTCMinutes()) + (cal.tz ? ' ' + cal.tz : '');
    const here = new Date(now);
    if (-here.getTimezoneOffset() !== cal.off) {
      line += ', yours ' + clock12(here.getHours(), here.getMinutes());
    }
    return line;
  }

  function mapGameHourLine(cal) {
    let h;
    try {
      const gv = sp.GlobalVariable.from(sp.Game.getFormEx(GAME_HOUR));
      h = gv ? gv.getValue() : NaN;
    } catch (e) {
      if (!mapCalUnread) { mapCalUnread = true; log('map calendar: the game hour could not be read: ' + e); }
      return '';
    }
    if (typeof h !== 'number' || !(h >= 0 && h < 24)) {
      if (!mapCalUnread) { mapCalUnread = true; log('map calendar: the game hour reads ' + h + ', so no game hour'); }
      return '';
    }
    const mins = Math.floor(h * 60);
    const on = cal && cal.clock === 'utc' ? ', on UTC' : cal && cal.clock === 'staff' ? ', set by staff' : '';
    return 'Game hour ' + clock12(Math.floor(mins / 60), mins % 60) + on;
  }

  function mapCalendarLines(now) {
    return [mapDateLine(), mapSeasonLine(mapCalendar, now), mapClockLine(mapCalendar, now), mapGameHourLine(mapCalendar)]
      .filter(function (l) { return !!l; });
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /*
    The strip, in the needs HUD's own pixels (--ts, gamemode.js hudScript):
    the screen's height over 720 or its width over 1280, whichever is smaller,
    so it sits in the same place at every screen size. Both map views use
    MapMenu, and the local map's title is centered, so keep the strip to the
    upper right in both views.
  */
  const MAP_CAL_CSS = '--ts:min(0.078125vw,0.1388889vh);' +
    'position:fixed;top:calc(10 * var(--ts));right:calc(30 * var(--ts));max-width:calc(280 * var(--ts));' +
    'z-index:2147483500;pointer-events:none;text-align:center;' +
    'font-family:Georgia,serif;font-size:max(12px,calc(11 * var(--ts)));line-height:1.35;color:#efe4cc;' +
    'background:rgba(12,10,8,.62);border:calc(1 * var(--ts)) solid rgba(0,0,0,.65);' +
    'border-radius:calc(4 * var(--ts));padding:calc(4 * var(--ts)) calc(10 * var(--ts));' +
    'text-shadow:0 1px 3px rgba(0,0,0,.95)';

  function drawMapCalendar(now) {
    const lines = mapCalendarLines(now);
    const text = lines.join('\n');
    if (text === mapCalShown) { return; }
    mapCalShown = text;
    if (!lines.length) { hideMapCalendar(); return; }
    const html = lines.map(function (l) { return '<div>' + escapeHtml(l) + '</div>'; }).join('');
    T.js('(function(){try{' +
         'var d=document.getElementById(' + JSON.stringify(MAP_CAL_ID) + ');' +
         'if(!d){d=document.createElement("div");d.id=' + JSON.stringify(MAP_CAL_ID) + ';' +
         'd.style.cssText=' + JSON.stringify(MAP_CAL_CSS) + ';document.body.appendChild(d);}' +
         'd.innerHTML=' + JSON.stringify(html) + ';' +
         '}catch(e){}})();');
  }

  function hideMapCalendar() {
    T.js('(function(){try{var d=document.getElementById(' + JSON.stringify(MAP_CAL_ID) + ');' +
         'if(d&&d.parentNode){d.parentNode.removeChild(d);}}catch(e){}})();');
  }

  sp.on('menuOpen', guard('map calendar open', (e) => {
    if (!e || e.name !== MAP_MENU) { return; }
    if (!globalThis.thornswoodOpenMap) { globalThis.thornswoodOpenMap = {}; }
    mapCalAt = 0;
    mapCalShown = '';
    mapCalUnread = false;
  }));
  function closeMap() {
    if (!globalThis.thornswoodOpenMap) { return; }
    globalThis.thornswoodOpenMap = null;
    mapCalShown = '';
    hideMapCalendar();
  }
  sp.on('menuClose', guard('map calendar close', (e) => {
    if (e && e.name === MAP_MENU) { closeMap(); }
  }));
  sp.on('preLoadGame', guard('map before load', closeMap));
  sp.on('update', guard('map calendar', () => {
    if (!globalThis.thornswoodOpenMap) { return; }
    const now = Date.now();
    if (now - mapCalAt < MAP_CAL_EVERY_MS) { return; }
    mapCalAt = now;
    drawMapCalendar(now);
  }));
  // ------------------------------------------------ end the map's calendar --

  // ------------------------------------------------------- the screen look --
  /*
    docs/systems/drink.md and exhaustion.md: drunk, high, a hangover and
    withdrawal each have a look of their own (Patrick, 12 Oct 2026, decision 3
    on #1382 for drunk; 22 Oct 2026 on #3153 for the rest: "I also want visual
    affects"). The server decides which one shows (lookNow in gamemode.js) and
    the needs HUD script hands the word here through globalThis.thornswoodLook,
    the one thing the two scopes share, as thornswoodCatchFire is.

    Each look is a content plugin record of Thornswood's own
    (scripts/mods/Add-ContentRecords.py, THE SCREEN LOOKS): drunk is double
    vision, blur and a sway as the head turns; high is colour and light turned
    up with a warm wash; a hangover is light too bright and colour drained;
    withdrawal is grey, hard and cold at the edges. None is animatable, so
    each holds for as long as it is applied: applied as the cross fade
    modifier while the server says so, cross faded into the next when the
    word changes, and taken off when it is nothing. Skyrim keeps one cross
    fade modifier at a time, so it is only ever taken off after this applied
    one.
  */
  const LOOK_FILE = 'Thornswood-Content.esp';
  const LOOKS = { drunk: 0x18020, high: 0x18021, hangover: 0x18022, withdrawal: 0x18023 };
  const LOOK_FADE = 3.0;   // seconds, in and out
  let lookWanted = '';
  let lookShown = '';
  // A content plugin older than a record: said once, and nothing drawn for it.
  const lookMissing = {};

  globalThis.thornswoodLook = function (name) {
    lookWanted = Object.prototype.hasOwnProperty.call(LOOKS, name) ? name : '';
  };

  sp.on('update', guard('look', () => {
    const want = (lookWanted && !lookMissing[lookWanted]) ? lookWanted : '';
    if (want === lookShown) { return; }
    if (!want) {
      sp.ImageSpaceModifier.removeCrossFade(LOOK_FADE);
      lookShown = '';
      return;
    }
    const mod = sp.ImageSpaceModifier.from(sp.Game.getFormFromFile(LOOKS[want], LOOK_FILE));
    if (!mod) {
      log('look: no', want, 'record in', LOOK_FILE, 'so nothing is drawn for it');
      lookMissing[want] = true;
      return;
    }
    mod.applyCrossFade(LOOK_FADE);
    lookShown = want;
  }));

  // ----------------------------------------------- what the skill tree adds --
  /*
    The tree has to change the character, and the server cannot do it.

    Base health, magicka and stamina are worked out from the race record when
    the character is made (skymp5-server, GetBaseActorValues.cpp), and our own
    Thornswood-Content.esp holds no spell, magic effect or perk record to hand
    out, which is what a parse of it says. So the server owns the arithmetic
    and this file owns the hand that puts it on the character. It decides
    nothing else: a value the server did not send is a value nothing here
    touches.

    WHAT ARRIVES. A map of what the tree adds up to, only the entries that are
    not zero:

        { health: 25, magicka: 10, stamina: 0, carryWeight: 40, speedMult: 3 }

    and anything else of the same shape. The key is a Skyrim actor value name
    in lower camel case and goes through to the game as it arrives, because
    the game's own names are case insensitive: skymp5-client.js sets "health"
    and "Aggression" in the same breath (line 5453 and its neighbours).

    HOW IT ARRIVES. The property's updateOwner script runs inside
    skymp5-client and hands the view to window.thornswoodSkills.setData in the
    page. It never reaches this file. So the page is asked to pass it back:
    treeForwardInstall puts a wrapper on setData that sends the view out as a
    browserMessage, the same route every other line from the panel travels,
    and it goes in when the panel says it is ready, before the /pick refresh
    that answer comes from.

    SET, NOT MOD. setActorValue writes the base value to a number this block
    worked out. modActorValue adds to whatever is in front of it, and a
    repeated add is the whole failure being avoided here: the view is pushed
    again every time anything about the character changes, and a session of
    adds is somebody growing without limit. Every pass here works out one
    total, the natural value plus what the tree adds, and sets that, so the
    same map applied a second time lands on the same number. getBaseActorValue
    reads the base back, which is what the total is worked out from.

    WHAT NATURAL IS. The base with this plugin's own change taken back out of
    it. The record below keeps both halves of the last pass, what was added
    and what the base was left reading, because our change is not always still
    there: skymp5-client rewrites health, magicka, stamina and their rates
    from the server's spawn props every time it spawns somebody
    (skymp5-client.js line 5453). So the base only counts as ours when it
    still reads exactly what we set it to. Anything else and the base in front
    of us is the natural one already and there is nothing of ours to take
    back.

    The block between the markers is lifted out by
    game/tests/test-1642-effects-restart.js, which drives it against a fake
    skyrimPlatform. Moving the markers moves the test.
  */
  // >>> tree apply: begin >>>

  /* The map the server last sent, waiting for a frame that can call the game. */
  let treeWant = null;
  /* That map as sorted text, so a view saying the same thing costs nothing. */
  let treeSig = '';
  /* Set while treeWant has not been put on the character yet. */
  let treeDirty = false;
  /* lower case name -> { name, add, total }: what was added and what the base
     was left reading. See WHAT NATURAL IS above. */
  let treeMine = {};
  // Server absolute bases are separate from the skill-tree / needs additions.
  // A rule reset still carries the original record so it can remove a prior
  // override, including zero regeneration, without undoing a filled node.
  const PLAYER_BASE_NAMES = ['health', 'stamina', 'magicka', 'healRate', 'staminaRate', 'magickaRate'];
  const PLAYER_BASE_MOVEMENT = ['carryWeight', 'speedMult'];
  let treeMovementDefaults = {};
  let treeMovementRestore = {};
  let treeBase = null;
  let treeBaseSeen = null;
  let treeBaseSig = '';
  T.resetPlayerBase = function () {
    treeBase = null;
    treeBaseSeen = null;
    treeBaseSig = '';
    treeWant = null;
    // The owner bootstrap replaces only the pools and their recovery. If
    // the same native reference is still carrying our old movement value,
    // remove it on the first safe update before applying the new rules.
    for (const name of PLAYER_BASE_MOVEMENT) {
      const key = name.toLowerCase();
      if (treeMine[key]) treeMovementRestore[key] = {
        name, total: treeMine[key].total,
        natural: typeof treeMovementDefaults[key] === 'number' ? treeMovementDefaults[key] : treeMine[key].natural
      };
    }
    treeMovementDefaults = {};
    treeMine = {};
    treeSig = '';
    treeDirty = Object.keys(treeMovementRestore).length > 0;
  };
  T.playerBaseBootstrapped = function () {
    // CreateActor's native bases are applied after the owner property may
    // already have been received. Use them as the new natural baseline.
    for (const name of PLAYER_BASE_NAMES.concat(['healRateMult','magickaRateMult','staminaRateMult'])) {
      delete treeMine[name.toLowerCase()];
    }
    treeDirty = true;
  };
  T.playerBase = function (values) {
    if (values === treeBaseSeen || !values || !values.original || !values.value || !values.overrides) return;
    treeBaseSeen = values;
    const wanted = {};
    for (const name of PLAYER_BASE_NAMES) {
      const value = values.value[name];
      const original = values.original[name];
      if (typeof value !== 'number' || !isFinite(value) || typeof original !== 'number' || !isFinite(original)) return;
      wanted[name.toLowerCase()] = { name, value, original, active: Object.prototype.hasOwnProperty.call(values.overrides, name) };
    }
    for (const name of PLAYER_BASE_MOVEMENT) {
      // Older engines have no movement fields, so keep their existing tree
      // behavior. A supported engine's null default means use the actual
      // owner actor's unmodified game value instead of guessing a number.
      if (!Object.prototype.hasOwnProperty.call(values.original, name)) continue;
      const active = Object.prototype.hasOwnProperty.call(values.overrides, name);
      const value = values.value[name];
      if (active && (typeof value !== 'number' || !isFinite(value))) return;
      wanted[name.toLowerCase()] = {name, value, original: values.original[name], active, localDefault: true};
    }
    const sig = JSON.stringify(wanted);
    if (treeBaseSig === sig) return;
    treeBase = wanted;
    treeBaseSig = sig;
    treeDirty = true;
  };

  /*
    The wrapper the page runs. Idempotent: the flag it leaves means a second
    install does nothing, and a page that reloads takes the flag with it, so
    the next 'skills:ready' puts a fresh one on the fresh panel.
  */
  const TREE_FORWARD = [
    '(function(){try{',
    '  var s = window.thornswoodSkills;',
    '  if (!s || s.__thornswoodTreeForward) { return; }',
    '  var was = s.setData;',
    '  s.setData = function(table, got){',
    '    try { window.skyrimPlatform.sendMessage("thornswood-front",',
    '          "skills:view " + JSON.stringify(got || null)); } catch(e) {}',
    '    return was.apply(this, arguments);',
    '  };',
    '  s.__thornswoodTreeForward = true;',
    '}catch(e){}})();'
  ].join('\n');

  function treeForwardInstall() {
    try { T.js(TREE_FORWARD); } catch (e) { log('tree: could not ask the page to pass the view back:', e); }
  }

  /* Only names the game could have, only numbers, and nothing that adds up to
     zero, which is the same as not being sent. */
  function treeNumbers(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') { return out; }
    for (const k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) { continue; }
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(k)) { continue; }
      const n = Number(raw[k]);
      if (!isFinite(n) || n === 0) { continue; }
      out[k] = n;
    }
    return out;
  }

  function treeSigOf(map) {
    const keys = Object.keys(map).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) { parts.push(keys[i] + '=' + map[keys[i]]); }
    return parts.join(',');
  }

  /* A map has arrived. Nothing is called on the game here: this can be any
     frame at all, and the calls only work in update. */
  function treeSeen(map) {
    const sig = treeSigOf(map);
    if (sig === treeSig && !treeDirty) { return; }
    treeWant = map;
    treeDirty = true;
  }

  /* The whole panel view. The totals are its own field and nothing else in it
     is read, because a view is full of numbers that are not actor values. */
  function treeFromView(json) {
    let v = null;
    try { v = JSON.parse(String(json)); } catch (e) { log('tree: the view did not parse:', e); return; }
    if (!v || typeof v !== 'object') { return; }
    let raw = {};
    if (v.effects && typeof v.effects === 'object') { raw = v.effects; }
    else if (v.panel && v.panel.effects && typeof v.panel.effects === 'object') { raw = v.panel.effects; }
    treeSeen(treeNumbers(raw));
  }

  /* The map on its own. */
  function treeFromMap(json) {
    let m = null;
    try { m = JSON.parse(String(json)); } catch (e) { log('tree: the totals did not parse:', e); return; }
    if (!m || typeof m !== 'object') { return; }
    if (m.effects && typeof m.effects === 'object') { m = m.effects; }
    treeSeen(treeNumbers(m));
  }

  function treeApplyNow(pc) {
    const next = treeWant || {};
    // A save/character may already have replaced the actor value. Only
    // undo our exact old readback, and never touch a different local value.
    for (const key in treeMovementRestore) {
      const old = treeMovementRestore[key];
      try {
        const base = pc.getBaseActorValue(old.name);
        if (Math.fround(base) === Math.fround(old.total)) pc.setActorValue(old.name, old.natural);
      } catch (e) { log('tree: could not restore movement base', old.name, e); }
    }
    treeMovementRestore = {};
    const mine = {};
    const said = [];
    /* Every value this block last touched, so it can be taken back, and every
       value the server is sending now. Nothing else is looked at. */
    const todo = {};
    for (const key in treeMine) { todo[key] = treeMine[key].name; }
    for (const k in next) { todo[k.toLowerCase()] = k; }
    for (const key in treeBase || {}) {
      if (treeBase[key].active || (treeMine[key] && treeMine[key].absolute)) todo[key] = treeBase[key].name;
    }

    for (const key in todo) {
      const name = todo[key];
      const additionKey = Object.keys(next).find(k => k.toLowerCase() === key);
      const add = Number(next[additionKey] || 0) || 0;
      const absolute = treeBase && treeBase[key];
      const rec = treeMine[key];
      try {
        const base = Number(pc.getBaseActorValue(name));
        if (!isFinite(base)) {
          if (rec) { mine[key] = rec; }
          log('tree: the game had no number for', name + ', leaving it alone');
          continue;
        }
        /* The game keeps an actor value as a 32 bit float (#8572), so a
           total like 78.45 reads back as 78.44999694824219. Compared exactly,
           our own fractional change looked like somebody else's and was
           counted into the natural value, and restoration strain grew on
           every pass and stayed after it ended. So the readback is ours when
           it is the float our total became, and the natural value is the one
           this record kept, not the readback less what we added. */
        const ours = rec && Math.fround(base) === Math.fround(rec.total);
        let natural = ours ? (typeof rec.natural === 'number' ? rec.natural : base - rec.add) : base;
        const hasAbsolute = !!(absolute && absolute.active);
        const hadAbsolute = !!(rec && rec.absolute);
        if (absolute && absolute.localDefault) {
          if (!ours || typeof treeMovementDefaults[key] !== 'number') {
            treeMovementDefaults[key] = natural;
          }
          natural = hasAbsolute ? absolute.value : treeMovementDefaults[key];
        } else if (hasAbsolute) natural = absolute.value;
        else if (hadAbsolute && absolute) natural = absolute.original;
        const want = natural + add;
        if (Math.fround(want) !== Math.fround(base)) {
          const vital = key === 'health' || key === 'stamina' || key === 'magicka';
          const ruleChanged = (hasAbsolute || hadAbsolute) && (!rec || natural !== rec.natural || hasAbsolute !== hadAbsolute);
          const before = vital && ruleChanged ? pc.getActorValuePercentage(name) : NaN;
          pc.setActorValue(name, want);
          // Keep the fraction already left, including zero, when a staff rule
          // changes the maximum. Gear and temporary modifiers remain intact.
          if (isFinite(before) && before >= 0 && before <= 1 && !(key === 'health' && pc.isDead())) {
            const after = pc.getActorValuePercentage(name);
            const current = pc.getActorValue(name);
            const maximum = after > 0 ? current / after : Math.max(want, 1);
            const difference = (before - after) * maximum;
            if (isFinite(difference) && Math.abs(difference) > 0.001) {
              if (difference > 0) pc.restoreActorValue(name, difference);
              else pc.damageActorValue(name, -difference);
            }
          }
        }
        if (add || hasAbsolute) {
          mine[key] = { name: name, add: add, total: want, natural: natural, absolute: hasAbsolute };
          said.push(name + ' ' + (add > 0 ? '+' : '') + add + ' (' + want + ')');
        }
      } catch (e) {
        /* The set threw, so the base is whatever it was and the old record is
           still the truth about it. Said once and not retried: the next view
           that says something different comes through here again. */
        if (rec) { mine[key] = rec; }
        log('tree: could not set', name + ':', e);
      }
    }

    treeMine = mine;
    treeSig = treeSigOf(next);
    log('tree:', said.length
      ? ('the server\'s totals are on the character: ' + said.join(', '))
      : 'the server sends no totals, so anything this plugin added is off again');
  }

  /*
    After the world and not before. __thornswoodInWorld is the flag the tick
    above sets the moment there is a character and no menu, which is the same
    signal this file already uses for the browser, and update is the event
    where calls into the game work at all.
  */
  sp.on('update', guard('tree', () => {
    if (!treeDirty) { return; }
    let here = false;
    try { here = !!globalThis.__thornswoodInWorld; } catch (e) { here = false; }
    if (!here) { return; }
    let pc = null;
    try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
    if (!pc) { return; }
    treeDirty = false;
    treeApplyNow(pc);
  }));

  // <<< tree apply: end <<<

  // ------------------------------------ what a filled perk does on this machine --
  /*
    THE FILLED PERKS THAT HAPPEN ON THE PERSON'S OWN MACHINE (#1385).

    docs/systems/skill-tree.md is the table. The server fires every perk it
    can reach (the skill perks block in game/gamemode.js). These
    happen where it cannot: what a stagger, a sprint, a power attack and a
    fall do to you is worked out by the game on your own machine, and the
    health and stamina that leaves is what skymp5-client sends the server
    (sendInputsService.ts, a change of values the server takes as it comes,
    ActionListener::OnChangeValues).

    WHICH ARE HELD comes off the K panel's view, the same view the tree hand
    and the maneuver rows read (skills:view): its perks, the server's own
    list (P.perks over the tree, forPanel in the character block). A view
    with no list says nothing about perks and changes nothing here.

    UNSHAKEABLE, "nothing staggers you while you are blocking"
    (site/data/site/classes.md, the Resilience row). A stagger is the
    animation event staggerStart on your own character, 0x14: the same event
    Plant refuses below, and skymp5-client's deathService refuses on
    everybody else's characters, in the same sendAnimationEvent hook. While
    Unshakeable is held and your block is up it is blanked, so the game
    never starts it. AnimationSource sends only an event that played, so
    nobody else sees it either: the fork's #57 plays a stagger that came
    over the network, and this one never goes out. Script functions cannot
    be called inside a hook, so whether the block is up is the game's own
    IsBlocking read once a frame in update, the variable skymp5-client reads
    every frame to send your block to the server (movementGet.ts), the same
    way its own combat service hands sprint and stamina to its hooks. The
    server refuses its own Break and Wreck on a blocking holder the same
    way (staggerOf in the maneuvers block).

    WINDWALKER, the fall. Fall damage is the game's own sum, from three game
    settings that are the person's own character's: fJumpFallHeightMin,
    fJumpFallHeightMult and fJumpFallHeightExponent. Everybody else has a
    set of their own, the same names ending in NPC. Both sets were read out
    of Skyrim.esm on 12 Oct and nothing in the load order overrides either.
    So fJumpFallHeightMult is 0 while Windwalker is held: the sum comes to
    nothing however far the fall, for this character and nobody else.

    TIRELESS. Running costs nothing in this game. A plain swing costs what
    the swing cost block below takes, half of it while Tireless is held. A
    sprint, a power attack and a shield bash each cost the game's own sum
    from game settings (Skyrim.esm, overridden by nothing in the load order;
    skymp5-server's attack costs are SweetPie's only, and this server does
    not load SweetPie): fSprintStaminaDrainMult for a
    sprint, fStaminaAttackWeaponBase plus fStaminaAttackWeaponMult times the
    weapon's weight for a power attack, and fStaminaBashBase and
    fStaminaPowerBashBase for a bash and a power bash. A bash counts as a
    swing (Patrick, 12 Oct: one rule for every attack). Each is held at half
    while Tireless is held. These have no second set for everybody else, so
    an NPC this machine runs pays half as well, which Patrick kept (12 Oct).

    PACK MULE, "being overloaded does not slow you". Being overloaded has
    one effect here: the game makes you walk, on your own machine, and no
    game setting changes that. The engine fork's client keeps a list of
    characters the game does not hold to their carry weight (Patrick chose
    the engine change on 12 Oct, #1385): for one on it, the game's own
    Actor::IsOverEncumbered answers no, so it never makes you walk, and the
    fork's movement sends your run to everybody else as it plays. While Pack
    Mule is held, your own character is on that list. The inventory still
    shows your real carry weight.

    FLEET FOOT, "all light pieces: no speed lost to weight" (#9823). What the
    weight of worn armour takes off how fast you move is the game's own sum,
    from fMoveEncumEffect with a weapon out and fMoveEncumEffectNoWeapon with
    none. Both are 0 while it is held and you wear a light cuirass and no
    heavy piece.

    DUAL WIELD, "+5% attack speed with two weapons" a point (#9823). The game
    swings a hand WeaponSpeedMult and LeftWeaponSpeedMult times as fast, 0
    being no change. They are the view's swingSpeed while each hand holds a
    one-handed weapon, and 0 otherwise. The server holds the blows to the same
    pace (dualWieldSpeedMult in hitMods).

    OVERCHARGE, "one spell in five ... holds twice as long". A spell's
    effects run on the machine that runs the actor they land on, and the
    game gives each one its duration there. The engine fork counts the casts
    this machine makes for a character with a rule on it
    (setCastDurationEvery): every fifth spell of yours that holds (one you
    cast and let go, with an effect that lasts a time and none that takes
    health) holds twice as long here, and the cast says so to the server.
    The server counts the same casts by the same rule (holdsLonger in the
    skill perks block) and tells everybody else's machine to hold it twice
    as long too. While Overcharge is held, your own character has that rule;
    the numbers are the gamemode's PERKS.overcharge, inEvery and longer.

    SET FROM THE GAME'S OWN VALUE, NOT FROM A NUMBER WRITTEN HERE. What a
    setting read before this file first touched it is kept in sp.storage,
    which outlives a plugin reload in the same game, so a reload never takes
    this file's own write for the game's. A perk not held puts the game's
    own value back. Each change is one line in the log.

    The block between the markers is lifted out by game/tests/test-1385-perks.js,
    which drives it against a fake skyrimPlatform.
  */
  // >>> machine perks: begin >>>

  /* perk -> { game setting: the share of the game's own value it is held at }. */
  const PERK_SETTINGS = {
    windwalker: { fJumpFallHeightMult: 0 },
    tireless: {
      fSprintStaminaDrainMult: 0.5, fStaminaAttackWeaponBase: 0.5, fStaminaAttackWeaponMult: 0.5,
      fStaminaBashBase: 0.5, fStaminaPowerBashBase: 0.5
    },
    fleetfoot: { fMoveEncumEffect: 0, fMoveEncumEffectNoWeapon: 0 }
  };

  /* perk -> { game setting: the setting whose own value it takes }. How wide
     the spot is where a pick turns an Expert lock (3.75), and how near it a
     pick starts to turn one (10), are an Advanced lock's (7.5 and 14). */
  const PERK_TAKES = {
    locksmith: { fSweetSpotHard: 'fSweetSpotAverage', fPartialPickHard: 'fPartialPickAverage' }
  };

  let perksHeld = {};               // perk -> true, the view's list
  let perksSig = null;              // that list as text, null until a view has said
  let perksDirty = false;           // the settings have not caught up with perksHeld yet
  let swingSpeed = 1;               // Dual wield's points, the view's number
  let swingSpeedKept = null;        // what this character's swings were last set to, null until a view has said
  let lightSet = false;             // a light cuirass and no heavy piece, read only while Fleet Foot is held
  let wornSeenAt = 0;
  let unshakeableBlocking = false;  // IsBlocking at the last frame, read only while Unshakeable is held
  // The hook script counts in hooksStorage (#9057): tw.unshakeableRefused,
  // staggers refused while blocking, and tw.unshakeableOpen, staggers that
  // played with the block down, for the log.
  let unshakeableSaid = 0;
  let unshakeableOpenSaid = 0;
  let packMuleKept = null;          // what the client's list was last told, null until a view has said
  let lightFingersKept = null;      // whether the character was last given Light Fingers' perk, null until a view has said
  let overchargeKept = null;        // what the client's cast count was last told, null until a view has said
  let spellLength = 1;              // the view's spellLength: how long your Alteration spells hold (#9823)
  let spellLengthKept = null;       // what the client was last told, null until a view has said

  /* Overcharge's other half: every fifth cast that holds, twice as long. */
  const OVERCHARGE = { every: 5, longer: 2 };

  /* The whole panel view, as treeFromView takes it. Only its perks are read. */
  function perksFromView(json) {
    let v = null;
    try { v = JSON.parse(String(json)); } catch (e) { return; }
    if (!v || typeof v !== 'object') { return; }
    const view = (v.panel && typeof v.panel === 'object') ? v.panel : v;
    if (!Array.isArray(view.perks)) { return; }
    const length = Number(view.spellLength);
    const lengthNow = (isFinite(length) && length > 0) ? length : 1;
    if (lengthNow !== spellLength) { spellLength = lengthNow; perksDirty = true; }
    const held = {};
    for (let i = 0; i < view.perks.length; i++) {
      const k = view.perks[i];
      if (typeof k === 'string' && /^[a-z]+$/.test(k)) { held[k] = true; }
    }
    const speed = Number(view.swingSpeed) >= 1 ? Number(view.swingSpeed) : 1;
    const sig = Object.keys(held).sort().join(',') + ' ' + speed;
    if (sig === perksSig) { return; }
    perksSig = sig;
    perksHeld = held;
    swingSpeed = speed;
    wornSeenAt = 0;
    perksDirty = true;
    sp.hooksStorage.set('tw.unshakeable', !!held.unshakeable);
    if (!held.unshakeable) {
      unshakeableBlocking = false;
      sp.hooksStorage.erase('tw.unshakeableBlocking');
    }
  }

  function perkNatural() {
    let kept = null;
    try { kept = sp.storage.thornswoodPerkNatural; } catch (e) { kept = null; }
    if (!kept || typeof kept !== 'object') {
      kept = {};
      try { sp.storage.thornswoodPerkNatural = kept; } catch (e) { }
    }
    return kept;
  }

  /* Every setting a perk touches: the game's own value times the share of
     each perk held that names it. Only in update, where the calls work. */
  function perkSettingsNow() {
    const natural = perkNatural();
    const share = {};
    const takes = {};
    for (const key in PERK_TAKES) {
      for (const name in PERK_TAKES[key]) {
        const from = PERK_TAKES[key][name];
        share[name] = 1;
        share[from] = 1;
        if (perksHeld[key]) { takes[name] = from; }
      }
    }
    for (const key in PERK_SETTINGS) {
      for (const name in PERK_SETTINGS[key]) {
        if (!Object.prototype.hasOwnProperty.call(share, name)) { share[name] = 1; }
        if (perksHeld[key] && (key !== 'fleetfoot' || lightSet)) { share[name] *= PERK_SETTINGS[key][name]; }
      }
    }
    const said = [];
    const naturalOf = (name) => {
      if (typeof natural[name] !== 'number') {
        const was = Number(sp.Game.getGameSettingFloat(name));
        if (!isFinite(was)) { log('perks: the game has no number for', name + ', leaving it alone'); return null; }
        natural[name] = was;
      }
      return natural[name];
    };
    for (const name in share) {
      try {
        const own = naturalOf(name);
        const base = takes[name] ? naturalOf(takes[name]) : own;
        if (own === null || base === null) { continue; }
        const want = base * share[name];
        if (Number(sp.Game.getGameSettingFloat(name)) === want) { continue; }
        sp.Game.setGameSettingFloat(name, want);
        said.push(name + ' ' + want + (want === own ? ', the game\'s own' : ', from the game\'s ' + own));
      } catch (e) {
        /* Said once and not retried: the next view that changes what is
           held comes through here again. */
        log('perks: could not set', name + ':', e);
      }
    }
    if (said.length) { log('perks: ' + said.join('; ')); }
  }

  /* Your own character on the client's list while Pack Mule is held, and off
     it while not. Told only when it changes; null at load, so a reloaded
     plugin sets the list whatever an earlier copy left in it. */
  function packMuleNow() {
    const on = !!perksHeld.packmule;
    if (packMuleKept === on) { return; }
    packMuleKept = on;
    try {
      sp.setOverEncumberedIgnored(0x14, on);
      log('perks: Pack Mule ' + (on ? 'held, so carrying past your carry weight does not make you walk'
                                    : 'not held, so carrying past your carry weight makes you walk, as the game does'));
    } catch (e) {
      /* Said once and not retried: the next view that changes what is
         held comes through here again. */
      log('perks: could not set Pack Mule:', e);
    }
  }

  /* Light Fingers: the steal window lists a ring or a necklace somebody is
     wearing only to a thief with this perk (scripts/mods/content_records/
     light_fingers.py). The server holds the take to the same rule. */
  const LIGHT_FINGERS_PERK = 0x71d3ed;   // ThornswoodPerkLightFingers, by content_ids.py
  function lightFingersNow() {
    const on = !!perksHeld.lightfingers;
    if (lightFingersKept === on) { return; }
    lightFingersKept = on;
    try {
      const perk = sp.Perk.from(sp.Game.getFormFromFile(LIGHT_FINGERS_PERK, 'Thornswood-Content.esp'));
      const me = sp.Game.getPlayer();
      if (!perk) { log('perks: Thornswood-Content.esp has no Light Fingers perk, so a worn ring is not offered'); return; }
      if (on) { me.addPerk(perk); } else { me.removePerk(perk); }
      log('perks: Light Fingers ' + (on ? 'held, so a worn ring or necklace can be taken from a pocket' : 'not held'));
    } catch (e) {
      /* Said once and not retried: the next view that changes what is
         held comes through here again. */
      log('perks: could not set Light Fingers:', e);
    }
  }

  /* The armour's slots: head, hair, body, hands, forearms, feet, calves,
     shield and circlet. getWeightClass is 0 light, 1 heavy, 2 clothing. */
  const ARMOUR_SLOTS = [0x1, 0x2, 0x4, 0x8, 0x10, 0x80, 0x100, 0x200, 0x1000];
  function wearsLightSet(pc) {
    const weight = (slot) => {
      const piece = sp.Armor.from(pc.getWornForm(slot));
      return piece ? piece.getWeightClass() : 2;
    };
    return weight(0x4) === 0 && ARMOUR_SLOTS.every((slot) => weight(slot) !== 1);
  }
  /* A one-handed weapon in each hand: a sword, a dagger, a war axe, a mace. */
  function dualWields(pc) {
    return [false, true].every((left) => {
      const weapon = pc.getEquippedWeapon(left);
      const type = weapon ? weapon.getWeaponType() : 0;
      return type >= 1 && type <= 4;
    });
  }
  /* What Fleet Foot and Dual wield follow is what is worn and in the hands,
     so it is looked at twice a second while either is held. */
  function wornNow(pc) {
    const light = !!perksHeld.fleetfoot && wearsLightSet(pc);
    if (light !== lightSet) { lightSet = light; perksDirty = true; }
    // 0 is the game's own value for both, no change at all.
    const speed = swingSpeed > 1 && dualWields(pc) ? swingSpeed : 0;
    swingSpeedKept = speed;
    // The game keeps it as a 32 bit float (#8572).
    const now = ['WeaponSpeedMult', 'LeftWeaponSpeedMult'].filter((n) => pc.getBaseActorValue(n) !== Math.fround(speed));
    if (!now.length) { return; }
    now.forEach((n) => pc.setActorValue(n, speed));
    log('perks: ' + (speed ? 'a weapon in each hand, swung ' + speed + ' times as fast' : 'weapons swing at their own speed'));
  }

  /* Your own character's casts counted while Overcharge is held, and not
     while not. Told only when it changes; null at load, so a reloaded
     plugin sets the rule whatever an earlier copy left. */
  function overchargeNow() {
    const on = !!perksHeld.overcharge;
    if (overchargeKept === on) { return; }
    overchargeKept = on;
    try {
      sp.setCastDurationEvery(0x14, on ? OVERCHARGE.every : 0, on ? OVERCHARGE.longer : 1);
      log('perks: Overcharge ' + (on ? 'held, so every ' + OVERCHARGE.every + 'th spell of yours that holds holds ' +
                                       OVERCHARGE.longer + ' times as long'
                                     : 'not held, so every spell of yours holds its own time'));
    } catch (e) {
      /* Said once and not retried: the next view that changes what is
         held comes through here again. */
      log('perks: could not set Overcharge:', e);
    }
  }

  /* ALTERATION'S LENGTH (#9823). A point in Alteration makes your
     Alteration spells that hold (one you cast and let go, with an effect
     that lasts a time) hold a twentieth longer. Your own machine gives each
     cast's effects their time, so the engine fork holds the number for your
     character and school (setCastDurationSchool; 18 is Alteration's actor
     value), on top of Overcharge's, and the cast says so to the server,
     which answers everybody else's machine with the same (lengthOf in the
     skill perks block). Told only when it changes; null at load, so a
     reloaded plugin sets it whatever an earlier copy left. */
  const ALTERATION = 18;
  function spellLengthNow() {
    if (spellLengthKept === spellLength) { return; }
    spellLengthKept = spellLength;
    try {
      sp.setCastDurationSchool(0x14, ALTERATION, spellLength);
      log('perks: your Alteration spells that hold hold ' + spellLength + ' times their own time');
    } catch (e) {
      /* Said once and not retried: the next view that changes the length
         comes through here again. */
      log('perks: could not set how long your Alteration spells hold:', e);
    }
  }

  // A hook script (#9057): it runs on the game's own thread and knows only
  // what update and the view put in hooksStorage.
  try {
    sp.hooks.sendAnimationEvent.add([
      'function enter(ctx) {',
      '  if (hooksStorage.get("tw.unshakeable") !== true) { return; }',
      '  if (hooksStorage.get("tw.unshakeableBlocking") !== true) {',
      '    hooksStorage.add("tw.unshakeableOpen", 1);',
      '    return;',
      '  }',
      '  ctx.animEventName = "";',
      '  hooksStorage.add("tw.unshakeableRefused", 1);',
      '}'
    ].join('\n'), 0x14, 0x14, 'staggerStart');
  } catch (e) {
    log('unshakeable: could not hook animation events, so Unshakeable stops only the server\'s own staggers:', e);
  }

  /* A character comes into the world from a save that holds no perk and no
     changed value, so what was put on the last one is put on again. */
  sp.on('loadGame', guard('perks after a load', () => {
    lightFingersKept = null;
    swingSpeedKept = null;
    perksDirty = perksSig !== null;
  }));

  sp.on('update', guard('perks', () => {
    if (perksSig !== null && Date.now() - wornSeenAt >= 500 && (perksHeld.fleetfoot || lightSet || swingSpeed > 1 || swingSpeedKept !== 0)) {
      const me = sp.Game.getPlayer();
      if (me) { wornSeenAt = Date.now(); wornNow(me); }
    }
    if (perksDirty) {
      perksDirty = false;
      perkSettingsNow();
      packMuleNow();
      overchargeNow();
      spellLengthNow();
      lightFingersNow();
    }
    if (perksHeld.unshakeable) {
      let pc = null;
      try { pc = sp.Game.getPlayer(); } catch (e) { pc = null; }
      let up = false;
      if (pc) { try { up = !!pc.getAnimationVariableBool('IsBlocking'); } catch (e) { up = false; } }
      if (up !== unshakeableBlocking) { sp.hooksStorage.set('tw.unshakeableBlocking', up); }
      unshakeableBlocking = up;
    }
    // One line for each stagger, said outside the hook.
    const unshakeableRefused = sp.hooksStorage.get('tw.unshakeableRefused') || 0;
    const unshakeableOpen = sp.hooksStorage.get('tw.unshakeableOpen') || 0;
    if (unshakeableRefused !== unshakeableSaid) {
      unshakeableSaid = unshakeableRefused;
      say('unshakeable: refused a stagger while blocking (' + unshakeableRefused + ' so far)');
    }
    if (unshakeableOpen !== unshakeableOpenSaid) {
      unshakeableOpenSaid = unshakeableOpen;
      say('unshakeable: a stagger played with the block down (' + unshakeableOpen + ' so far)');
    }
  }));

  // <<< machine perks: end <<<

  // ------------------------------------------------------ what a swing costs --
  /*
    #9823, Patrick's answer of 27 Dec 2026 (docs/DECIDED.md, "Combat"): an
    ordinary swing takes a little stamina, 3 for the lightest weapon and 8 for
    the heaviest. The game takes nothing for one. It takes its own for a power
    attack, a sprinting attack and a bash, so those are left alone here.

    A swing is the attack event on your own character that the game says
    played: a press it refused, in the middle of another swing, plays nothing
    and costs nothing. Script functions cannot be called in a hook, so the
    hook counts the swings of each hand and the next frame takes the stamina,
    the way the game's own costs are taken: on this machine, and the health
    and stamina that leaves is what skymp5-client sends. The server halves a
    swing that began with less than it takes, by the same numbers
    (swingCost in game/gamemode/combat-blows.ts).

    Stamina never goes under nothing by this, so somebody worn out is not
    kept from it any longer than the game's own recovery takes.

    The block between the markers is lifted out by
    game/tests/test-9823-swing-cost.js, which reads it by those markers.
  */
  // >>> swing cost: begin >>>
  // By the weapon's animation type: fists, sword, dagger, war axe, mace,
  // greatsword, battleaxe and warhammer. A bow, a crossbow and a staff none.
  const SWING_COST = [3, 4, 3, 5, 5, 6, 8];
  const SWING_TIRELESS = 0.5;
  try {
    sp.hooks.sendAnimationEvent.add([
      'function leave(ctx) {',
      '  if (!ctx.animationSucceeded) { return; }',
      '  var name = String(ctx.animEventName || "").toLowerCase();',
      '  if (name.indexOf("attackstart") !== 0 || name.indexOf("sprint") !== -1) { return; }',
      '  var both = name.indexOf("dual") !== -1;',
      '  var left = name.indexOf("left") !== -1;',
      '  if (both || !left) { hooksStorage.add("tw.swingsRight", 1); }',
      '  if (both || left) { hooksStorage.add("tw.swingsLeft", 1); }',
      '}'
    ].join('\n'), 0x14, 0x14);
  } catch (e) {
    log('swing cost: could not hook animation events, so a swing costs no stamina:', e);
  }
  // Flurry (#9823): with a weapon in each hand, every fourth swing is free.
  const FLURRY_EVERY = 4;
  let flurry = 0;
  function swingCost(pc, left) {
    if (perksHeld.flurry && dualWields(pc) && ++flurry % FLURRY_EVERY === 0) { return 0; }
    const weapon = pc.getEquippedWeapon(left);
    const cost = SWING_COST[weapon ? weapon.getWeaponType() : 0] || 0;
    return perksHeld.tireless ? cost * SWING_TIRELESS : cost;
  }
  function swingsCost(pc, swings, left) {
    let cost = 0;
    for (let i = 0; i < swings; i++) { cost += swingCost(pc, left); }
    return cost;
  }
  sp.on('update', guard('swing cost', () => {
    const right = sp.hooksStorage.pop('tw.swingsRight') || 0;
    const left = sp.hooksStorage.pop('tw.swingsLeft') || 0;
    if (!right && !left) { return; }
    const pc = sp.Game.getPlayer();
    if (!pc) { return; }
    const cost = swingsCost(pc, right, false) + swingsCost(pc, left, true);
    const takes = Math.min(cost, pc.getActorValue('Stamina'));
    if (takes > 0) { pc.damageActorValue('Stamina', takes); }
  }));
  // <<< swing cost: end <<<

  // ------------------------------------------------- a warrior's maneuvers --
  /*
    #1386. Patrick, 4 October: no chat commands for anything people do. So a
    warrior's maneuver is a key and a panel, not /maneuver typed into the
    chat. The maneuver key (ManeuverKey in Thornswood.ini, 9 by default,
    because 1 to 8 are the game's favourites hotkeys and every letter is
    somebody's) opens
    game/ui/thornswood-maneuvers.js, which lists the rows this character
    holds; a number or a click there sends /maneuver <name> to the server
    through the chat's socket, the way the trade and party keys do, and the
    server's answer comes back in the chat. The relay is collected every one
    and a half seconds (the chat commands block in the gamemode), so a
    maneuver starts within a second or two of the press.

    THE ROWS come off the character panel's view, the same view the tree
    hand reads (skills:view, see treeFromView), as v.panel.maneuvers: the
    name, the stamina and whether its wait is over. The server redraws that
    view when one starts and when its wait ends, so nothing here keeps a
    clock. A character who holds none has no rows, and the key says so.

    The panel holds the keyboard while it is up, under the 'maneuvers' claim,
    so 1 to 8 reach the panel and not the game's own hotkeys. It says when it opens and closes, the same as every other panel.
  */
  let maneuverRows = [];

  let maneuverSeenAt = 0;
  function maneuversToPage() {
    const elapsed = Math.max(0, Date.now() - maneuverSeenAt);
    const rows = maneuverRows.map(r => Object.assign({}, r, { waitMs: Math.max(0, r.waitMs - elapsed), activeMs: Math.max(0, r.activeMs - elapsed) }));
    T.js('try{window.thornswoodManeuvers&&window.thornswoodManeuvers.setRows(' +
         JSON.stringify(rows) + ',' + JSON.stringify(MANEUVER_NAME) + ');}catch(e){}');
  }

  /* The whole panel view, as treeFromView takes it. Only v.panel.maneuvers
     is read. */
  function maneuversFromView(json) {
    let v = null;
    try { v = JSON.parse(String(json)); } catch (e) { return; }
    if (!v || typeof v !== 'object') { return; }
    const view = (v.panel && typeof v.panel === 'object') ? v.panel : v;
    const list = Array.isArray(view.maneuvers) ? view.maneuvers : [];
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || typeof r.key !== 'string' || !/^[a-z]+$/.test(r.key)) { continue; }
      rows.push({ key: r.key, name: String(r.name || r.key), stamina: Number(r.stamina) || 0,
                  half: typeof r.half === 'string' ? r.half : '',
                  cooldown: Number(r.cooldown) || 0, seconds: Number(r.seconds) || 0, ready: !!r.ready,
                  waitMs: Math.max(0, Number(r.waitMs) || 0), activeMs: Math.max(0, Number(r.activeMs) || 0),
                  choices: Array.isArray(r.choices) ? r.choices : [] });
      if (r.key === 'plant') { plantSeen(!!r.on, Number(r.activeMs) / 1000 || Number(r.seconds) || 0); }
    }
    if (!list.some(function (r) { return r && r.key === 'plant'; })) { plantSeen(false, 0); }
    const was = JSON.stringify(maneuverRows);
    maneuverRows = rows;
    maneuverSeenAt = Date.now();
    if (JSON.stringify(rows) !== was) { maneuversToPage(); }
  }

  /*
    PLANT: "You are not staggered for 8 seconds" (#1386). The server refuses
    the staggers it sends itself (Break and Wreck). Every other one, a power
    attack, a shield bash, a shout, a spell, is played by the game on the
    person's own machine as the animation event staggerStart on their own
    character, which passes through Skyrim Platform's sendAnimationEvent
    hook; skymp5-client's deathService blanks that same event in that same
    hook to keep staggers off everybody else's characters. So while the
    view says Plant is on, staggerStart for 0x14, your own character, is
    blanked and the stagger never starts.

    The view's on turns false when the server's window ends, and the server
    redraws the view then. If that redraw never arrives (the connection
    dropped), the row's own length, seconds from the moment on was first
    seen, is the end: nothing here outlasts the maneuver.
  */
  let plantUntil = 0;     // when this machine stops refusing staggers, 0 for not planted
  let plantSaid = 0;
  // The hook script reads tw.plantUntil and counts the staggers it refused
  // in this Plant in tw.plantRefused, for the log (#9057).
  function plantRefused() { return sp.hooksStorage.get('tw.plantRefused') || 0; }

  function plantSeen(on, secs) {
    const now = Date.now();
    if (!on) {
      if (plantUntil) {
        say('plant: over, ' + plantRefused() + ' stagger(s) refused');
        plantUntil = 0;
        sp.hooksStorage.erase('tw.plantUntil');
      }
      return;
    }
    if (plantUntil && now < plantUntil) { return; }   // the same Plant, seen again
    const len = Math.max(0, Math.min(60, secs)) * 1000;
    if (!len) { return; }
    plantUntil = now + len;
    sp.hooksStorage.erase('tw.plantRefused');
    sp.hooksStorage.set('tw.plantUntil', plantUntil);
    plantSaid = 0;
    say('plant: no stagger lands on this character for ' + (len / 1000) + ' seconds');
  }

  try {
    sp.hooks.sendAnimationEvent.add([
      'function enter(ctx) {',
      '  var until = hooksStorage.get("tw.plantUntil");',
      '  if (typeof until !== "number" || Date.now() >= until) { return; }',
      '  ctx.animEventName = "";',
      '  hooksStorage.add("tw.plantRefused", 1);',
      '}'
    ].join('\n'), 0x14, 0x14, 'staggerStart');
  } catch (e) {
    log('plant: could not hook animation events, so Plant stops only the server\'s own staggers:', e);
  }

  // One line for each stagger refused, said outside the hook.
  sp.on('update', guard('plant', () => {
    const refused = plantRefused();
    if (refused === plantSaid) { return; }
    plantSaid = refused;
    say('plant: refused a stagger (' + refused + ' in this Plant)');
  }));

  /* The maneuver key, with the panel shut: a panel up holds the keyboard, and
     then the page hears the key and closes itself. */
  function maneuverKeyPressed() {
    if (claims.chat) { return; }
    const busyNow = busyMenuOpen();
    if (busyNow) { say('maneuver key seen, but ' + busyNow + ' is open'); return; }
    if (skillsCreating) { return; }
    if (!maneuverRows.length) {
      note('You have no maneuvers. They are a warrior\'s, on the half you picked.');
      return;
    }
    treeForwardInstall();
    tellServer('/pick refresh');
    maneuversToPage();
    maneuverStamina = -1;
    maneuverStaminaToPage();
    T.js('try{window.thornswoodManeuvers&&window.thornswoodManeuvers.open();}catch(e){}');
  }

  /* While the panel is up it fades the rows this character has not the
     stamina for, so it is told the stamina each time the whole number moves. */
  let maneuverStamina = -1;
  function maneuverStaminaToPage() {
    const pc = sp.Game.getPlayer();
    if (!pc) { return; }
    const now = Math.floor(pc.getActorValue('Stamina'));
    if (now === maneuverStamina) { return; }
    maneuverStamina = now;
    T.js('window.thornswoodManeuvers&&window.thornswoodManeuvers.setStamina(' + now + ');');
  }
  sp.on('update', guard('maneuver stamina', () => { if (claims.maneuvers) { maneuverStaminaToPage(); } }));

  // ------------------------------------------------------------ the help --
  /*
    #1633. Patrick, 4 October: no chat commands for anything people do, and
    /help was a menu typed into the chat. It is game/ui/thornswood-help.js, a
    tab of the Esc menu, and the shrine's window. The page holds the topics; this hands it the name of every key it mentions,
    as this machine has them bound, so a rebind on Settings is what the help
    says, at once (helpToPage runs again on every change). E is the game's Activate, wherever that is bound.

    The panel holds the keyboard while it is up, under the 'help' claim, and
    says when it opens and closes like every other panel. With the panel up the
    page hears Escape and closes itself.
  */
  function helpKeys() {
    return {
      chat: keyName(CHAT_KEY), command: keyName(COMMAND_KEY),
      invite: lookKey('Invite'), treat: lookKey('Treat'), apprentice: lookKey('Apprentice'), sleep: lookKey('Sleep'),
      letter: lookKey('Letter'), tend: keyName(TRADE_KEY), repair: MOLD_NAME,
      friend: lookKey('Friend'), trade: lookKey('Trade'), mute: lookKey('Mute'), mold: lookKey('Mold'),
      lock: LOCK_NAME, maneuver: MANEUVER_NAME, talk: keyName(TALK_KEY),
      voiceMode: keyName(VOICE_MODE_KEY), wheel: keyName(WHEEL_KEY), activate: deliverName(),
      stop: keyName(STOP_KEY), voiceLock: keyName(VOICE_LOCK_KEY)
    };
  }

  function helpToPage() {
    T.js('try{window.thornswoodHelp&&window.thornswoodHelp.setKeys(' +
         JSON.stringify(helpKeys()) + ');}catch(e){}');
  }

  // -------------------------------------------------------- the settings --
  /*
    #3126. Patrick: every setting in the launcher that is really an in-game
    setting is in the game's own settings, every key binding included; and on
    #3146, the launcher keeps Play, news, update, diagnostics, account and
    the display settings that need a restart. The Settings panel
    (game/ui/thornswood-settings.js) is a tab of the Esc menu. The page never
    touches a file: it sends 'settings:set <Name> <value>', and this checks the
    value, writes Thornswood.ini in place, reads it back, and applies it at
    once:

      - a key: readKeys above, the names the help and maneuver panels show, and
        every other plugin that reads Thornswood.ini, through
        T.settingsListeners. One that is something else already is answered
        with what has it, and 'settings:use <Name> <value>' takes it anyway;
      - the field of view: fovChanged;
      - the look: thornswood-theme.js, on every panel it goes on;
      - the chat and the needs bars: window.THORNSWOOD, which the chat page
        reads (chatSettingsToPage).

    'settings:reset keys', 'look' or 'rows' puts one page back. The panel's
    state always comes back from the file, with a line saying what was done or
    why not, so what it shows is what is set.
  */

  /*
    The keys the panel can catch: the ones the launcher's Controls page
    offered (letters, numbers, function keys and a handful of others), and
    Enter, so the chat key can go back to it, by scan code. Escape is not
    one; it gives up listening. A key's own default is always allowed.
  */
  const SETTINGS_OFFERED = (function () {
    const out = {};
    const add = function (c) { out[c] = true; };
    for (let c = 2; c <= 13; c++) { add(c); }          // 1 to 0, - and =
    for (let c = 14; c <= 28; c++) { add(c); }         // Backspace, Tab, Q to P, [ ], Enter
    for (let c = 30; c <= 41; c++) { add(c); }         // A to L, ; ' `
    for (let c = 43; c <= 53; c++) { add(c); }         // \ Z to M , . /
    add(54);                                           // Right Shift
    for (let c = 58; c <= 70; c++) { add(c); }         // Caps Lock, F1 to F10, Num and Scroll Lock
    [87, 88, 157, 184, 197, 199, 201, 207, 209, 210, 211, 258, 259, 260].forEach(add);
    return out;
  })();

  /* The game client's own, compiled in: names over heads, its overlay, its focus. */
  const CLIENT_KEYS = { 59: 'the names over heads', 60: 'the game client\'s overlay', 64: 'the game client\'s' };

  /*
    Skyrim's own controls that a Thornswood key on top would share or take
    away, by the names the game gives them.
  */
  const GAME_CONTROLS = ['Forward', 'Back', 'Strafe Left', 'Strafe Right', 'Activate', 'Jump',
    'Sprint', 'Sneak', 'Run', 'Toggle Always Run', 'Auto-Move', 'Ready Weapon', 'Shout',
    'Toggle POV', 'Wait', 'Favorites', 'Quick Inventory', 'Quick Map', 'Quick Magic', 'Quick Stats',
    'Journal', 'Left Attack/Block', 'Right Attack/Block'];

  function gameControlOn(code) {
    for (let n = 0; n < GAME_CONTROLS.length; n++) {
      for (let device = 0; device <= 1; device++) {
        let got = -1;
        try { got = Number(sp.Input.getMappedKey(GAME_CONTROLS[n], device)); } catch (e) { got = -1; }
        if (got === code) { return GAME_CONTROLS[n]; }
      }
    }
    return '';
  }

  /*
    THE OTHER MODS' KEYS, read from where each keeps them, for the panel to
    show. MCM Helper keeps what a person chose in Data/MCM/Settings/<mod>.ini
    over the mod's own Data/MCM/Config/<mod>/settings.ini; the defaults are
    the mods' own. A mod whose files are not here is left off.
  */
  const MOD_KEYS = [
    ['search', 'SkyUI_SE', 'iSearchKey', 57], ['switchtab', 'SkyUI_SE', 'iSwitchTabKey', 56],
    ['equipmode', 'SkyUI_SE', 'iEquipModeKey', 42], ['favadd', 'SkyUI_SE', 'iFavoriteGroupAddKey', 33],
    ['favuse', 'SkyUI_SE', 'iFavoriteGroupUseKey', 19], ['favicon', 'SkyUI_SE', 'iFavoriteSetIconKey', 56],
    ['favstate', 'SkyUI_SE', 'iFavoriteEquipStateKey', 20], ['favfocus', 'SkyUI_SE', 'iFavoriteToggleFocusKey', 57],
    ['favhot1', 'SkyUI_SE', 'iFavoriteGroupUseHotkey1', 59], ['favhot2', 'SkyUI_SE', 'iFavoriteGroupUseHotkey2', 60],
    ['favhot3', 'SkyUI_SE', 'iFavoriteGroupUseHotkey3', 61], ['favhot4', 'SkyUI_SE', 'iFavoriteGroupUseHotkey4', 62],
    ['lock', 'TrueDirectionalMovement', 'uTargetLockKey', 258],
    ['lockleft', 'TrueDirectionalMovement', 'uSwitchTargetLeftKey', -1],
    ['lockright', 'TrueDirectionalMovement', 'uSwitchTargetRightKey', -1],
    ['lockbehind', 'TrueDirectionalMovement', 'uTargetLockBehindTargetKey', -1],
    ['cyclehold', 'BetterThirdPersonSelection', 'iObjectCycleModifierKey', 42],
    ['cycleup', 'BetterThirdPersonSelection', 'iCycleUpKey', 264],
    ['cycledown', 'BetterThirdPersonSelection', 'iCycleDownKey', 265]
  ];

  // The ones heard in the world: the rest only mean anything in Skyrim's own menus.
  const WORLD_MOD_KEYS = /^(?:favhot|lock|cycle)/;

  function iniValue(text, key) {
    const lines = String(text || '').split(/\r?\n/);
    const rx = new RegExp('^\\s*' + key + '\\s*=\\s*(.*?)\\s*$', 'i');
    for (let n = 0; n < lines.length; n++) {
      const t = lines[n].trim();
      if (t[0] === ';' || t[0] === '#') { continue; }
      const m = rx.exec(lines[n]);
      if (m) { return m[1]; }
    }
    return null;
  }

  function modKeys() {
    const out = {};
    const files = {};
    for (let n = 0; n < MOD_KEYS.length; n++) {
      const row = MOD_KEYS[n];
      const mod = row[1];
      if (!files[mod]) {
        files[mod] = {
          user: readText('Data/MCM/Settings/' + mod + '.ini'),
          own: readText('Data/MCM/Config/' + mod + '/settings.ini')
        };
      }
      const f = files[mod];
      if (!f.own && !f.user) { continue; }
      let raw = iniValue(f.user, row[2]);
      if (raw === null) { raw = iniValue(f.own, row[2]); }
      const v = raw === null ? NaN : Math.round(Number(raw));
      out[row[0]] = isFinite(v) ? v : row[3];
    }
    return out;
  }

  /*
    WHICH TABS CAN HAVE A KEY is what the menu says this person has
    ('menu:tabs'), so a page added to the menu can have one from its first day.
  */
  let menuAvailableTabs = [];
  let menuBindingsCache = null, menuBindingsIni = null, menuBindingsTabs = null;
  function isTabKey(key) { return /^[A-Za-z0-9-]{1,40}$/.test(key); }
  function menuTabSetting(name) {
    const hit = /^MenuTab_([A-Za-z0-9_]{1,40})_([12])$/.exec(String(name || ''));
    const key = hit ? hit[1].replace(/_/g, '-') : '';
    return key && menuAvailableTabs.indexOf(key) >= 0 ? key : '';
  }
  function menuTabIni(key, slot) { return 'MenuTab_' + key.replace(/-/g, '_') + '_' + slot; }
  function menuTabBindings() {
    if (menuBindingsCache && menuBindingsIni === ini && menuBindingsTabs === menuAvailableTabs) return menuBindingsCache;
    const out = {};
    menuAvailableTabs.forEach(function (key) {
      out[key] = [iniNumber(ini, menuTabIni(key, 1), 0), iniNumber(ini, menuTabIni(key, 2), 0)];
    });
    menuBindingsIni = ini; menuBindingsTabs = menuAvailableTabs; menuBindingsCache = out;
    return out;
  }
  function menuTabKeyPress(e) {
    if (!escMenuIn || !escMenuHas || !menuAvailableTabs.length || anyClaim() || manualFocusSince || busyMenuOpenNow() ||
        e.isHeld || e.isRepeating || !(e.code > 0)) return false;
    const bindings = menuTabBindings();
    const chord = actionChord(e);
    const tab = menuAvailableTabs.find(function (key) { return bindings[key] && bindings[key].indexOf(chord) >= 0; });
    if (!tab) return false;
    openOn(personInFront(), tab);
    return true;
  }

  /*
    THE SETTINGS THAT ARE A WHOLE NUMBER: the lowest, the highest and what a
    fresh install has. A switch is 0 or 1 and a colour 0xRRGGBB. One at its
    default has no line in the file.
  */
  const COLOUR = 0xffffff;
  const NUMBER_SETTINGS = {
    // Look (thornswood-theme.js says what each is)
    MenuTheme: [0, 4, 4], MenuTextSize: [12, 20, 15], MenuOpacity: [50, 100, 70], MenuCorners: [0, 16, 7], MenuHeight: [0, 2, 0],
    MenuWidth: [900, 1840, 1180], MenuFont: [0, 8, 0], MenuHead: [0, 8, 5], MenuLookOff: [0, 255, 0],
    MenuAccent: [0, COLOUR, 0xd9b25f], MenuBackground: [0, COLOUR, 0x14291d], MenuInk: [0, COLOUR, 0xe4d8bd],
    MenuGood: [0, COLOUR, 0xa3d59a], MenuWarning: [0, COLOUR, 0xf0a58c],
    // Chat. A colour of -1 is the chat's own.
    ChatShow: [0, 1, 1], ChatFade: [0, CHAT_FADE_MOST, 10], ChatTimes: [0, 1, 0], ChatLines: [50, 500, 200],
    ChatOoc: [0, 1, 1], ChatGroups: [0, 1, 1], ChatStaff: [0, 1, 1],
    ChatColourLocal: [-1, COLOUR, -1], ChatColourParty: [-1, COLOUR, -1], ChatColourFaction: [-1, COLOUR, -1],
    ChatColourBusiness: [-1, COLOUR, -1], ChatColourOoc: [-1, COLOUR, -1], ChatColourStaff: [-1, COLOUR, -1],
    // Voice. VoiceStarts is 0 whisper, 1 local, 2 yell.
    VoicePush: [0, 1, 1], VoiceStarts: [0, 2, 1], VoiceMarks: [0, 1, 1], VoiceVolume: [0, 100, 80], VoiceNoise: [0, 1, 1],
    // Screen
    NeedsBars: [0, 1, 1], OwnName: [0, 1, 1],
    PartyMarkers: [0, 1, 1], PartyStrip: [0, 1, 1]
  };
  function setNumber(name) {
    const r = NUMBER_SETTINGS[name], v = iniNumber(ini, name, r[2]);
    return v >= r[0] && v <= r[1] ? v : r[2];
  }
  function menuLookSettings() {
    return {
      theme: setNumber('MenuTheme'), text: setNumber('MenuTextSize'), opacity: setNumber('MenuOpacity'),
      corners: setNumber('MenuCorners'), width: setNumber('MenuWidth'), height: setNumber('MenuHeight'), font: setNumber('MenuFont'),
      head: setNumber('MenuHead'), off: setNumber('MenuLookOff'), accent: setNumber('MenuAccent'),
      background: setNumber('MenuBackground'), ink: setNumber('MenuInk'), good: setNumber('MenuGood'),
      warning: setNumber('MenuWarning')
    };
  }
  function menuOpensAt() {
    const key = String(iniValue(ini, 'MenuOpens') || '');
    return isTabKey(key) ? key : '';
  }
  function chatSettings() {
    const colour = function (name) {
      const v = setNumber('ChatColour' + name);
      return v < 0 ? '' : '#' + ('00000' + v.toString(16)).slice(-6);
    };
    return {
      show: !!setNumber('ChatShow'), fade: setNumber('ChatFade'), times: !!setNumber('ChatTimes'), lines: setNumber('ChatLines'),
      ooc: !!setNumber('ChatOoc'), groups: !!setNumber('ChatGroups'), staff: !!setNumber('ChatStaff'),
      colours: { local: colour('Local'), party: colour('Party'), faction: colour('Faction'),
                 business: colour('Business'), ooc: colour('Ooc'), staff: colour('Staff') }
    };
  }
  /* The voice page, with what the launcher says it follows and the microphones it sees (thornswood-voice.js). */
  function voiceSettings() {
    const theirs = typeof T.voiceDevices === 'function' ? T.voiceDevices() : { takes: [], microphone: '', names: [] };
    return { push: !!setNumber('VoicePush'), starts: setNumber('VoiceStarts'), marks: !!setNumber('VoiceMarks'),
             volume: setNumber('VoiceVolume'), noise: !!setNumber('VoiceNoise'),
             takes: theirs.takes, microphone: theirs.microphone, microphones: theirs.names };
  }

  /* said is a line about the last change, bad when it was refused, and taken a key that is something else already. */
  function settingsState(said, bad, taken) {
    const keys = {}, look = lookActionState(), lookKeys = {};
    for (const k in SETTINGS_KEYS) { keys[k] = [iniNumber(ini, k, SETTINGS_KEYS[k]), iniNumber(ini, k + '2', 0)]; }
    for (const id in LOOK_ACTIONS) { lookKeys[id] = [look.keys[id], look.others[id]]; }
    return {
      fov: { value: wantedFov || FOV_DEFAULT, min: FOV_MIN, max: FOV_MAX, def: FOV_DEFAULT },
      needsBars: NEEDS_BARS, ownName: OWN_NAME, partyStrip: PARTY_STRIP, textSize: TEXT_SIZE,
      keys: keys, look: { keys: lookKeys, visible: look.visible }, menuTabs: menuTabBindings(),
      menuLook: menuLookSettings(), opensAt: menuOpensAt(), chat: chatSettings(), voice: voiceSettings(),
      mods: modKeys(), said: said || '', bad: !!bad, taken: taken || null, ping: pingNow
    };
  }

  function settingsToPage(said, bad, taken) {
    T.js('try{window.thornswoodTheme&&window.thornswoodTheme.set(' + JSON.stringify(menuLookSettings()) + ');' +
         'window.thornswoodMenu&&window.thornswoodMenu.opensAt(' + JSON.stringify(menuOpensAt()) + ');' +
         'window.thornswoodSettings&&window.thornswoodSettings.setState(' +
         JSON.stringify(settingsState(said, bad, taken)) + ');}catch(e){console.error("Settings did not draw",e);}');
  }
  // The voice plugin calls this when the launcher's list of microphones changes.
  T.voiceDevicesChanged = function () { settingsToPage(''); };

  /* The chat's settings and whether the needs bars are drawn, to the page,
     which reads them off window.THORNSWOOD. */
  function chatSettingsToPage() {
    T.js('try{var c=window.THORNSWOOD=window.THORNSWOOD||{};c.chatFade=' + CHAT_FADE +
         ';c.chat=' + JSON.stringify(chatSettings()) +
         ';c.needsBars=' + NEEDS_BARS + ';c.partyMarkers=' + PARTY_MARKERS + ';c.partyStrip=' + PARTY_STRIP + ';c.textSize=' + TEXT_SIZE +
         ';window.thornswoodParty&&window.thornswoodParty.settings&&window.thornswoodParty.settings()' +
         ';window.thornswoodChat&&window.thornswoodChat.settings&&' +
         'window.thornswoodChat.settings();window.thornswoodScale&&window.thornswoodScale.settings&&' +
         'window.thornswoodScale.settings();window.thornswoodMenu&&window.thornswoodMenu.refreshTabs();}catch(e){}');
  }

  /*
    Thornswood.ini with one line changed, the way the launcher's writers did
    it: the line rewritten where it is with its own spacing, comments and
    every other line left alone, a second copy dropped, and a key the file
    does not have yet added at the end. null takes the line out, which is how
    a setting goes back to its default.
  */
  function iniWith(text, key, value) {
    const nl = text.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
    const lines = text.length ? text.split(/\r?\n/) : [];
    const rx = new RegExp('^(\\s*)(' + key + ')(\\s*=\\s*)', 'i');
    const out = [];
    let done = false;
    for (let n = 0; n < lines.length; n++) {
      const t = lines[n].trim();
      const m = (t[0] === ';' || t[0] === '#') ? null : rx.exec(lines[n]);
      if (!m) { out.push(lines[n]); continue; }
      if (done || value === null) { continue; }
      out.push(m[1] + m[2] + m[3] + value);
      done = true;
    }
    if (!done && value !== null) {
      let end = out.length;
      while (end > 0 && out[end - 1].trim() === '') { end--; }
      out.splice(end, 0, key + ' = ' + value);
    }
    let joined = out.join(nl);
    if (joined && joined.slice(-nl.length) !== nl) { joined += nl; }
    return joined;
  }

  /*
    EVERY PLACE A KEY CAN BE PUT, each with the key on it now: our own keys and
    the look prompt's, two apiece, and two for each tab of the menu. place is
    where the key is listened to: two places that are never listened to at once
    may share a key, as H is Trade on a person and tends your own wounds in the
    inventory.
  */
  function keySlots() {
    const out = [];
    Object.keys(SETTINGS_KEYS).forEach(function (name) {
      const base = { label: SETTINGS_LABELS[name], place: KEY_PLACES[name] || 'world', of: name };
      out.push(Object.assign({ name: name, first: name, def: SETTINGS_KEYS[name], code: iniNumber(ini, name, SETTINGS_KEYS[name]) }, base));
      if (!ONE_KEY_ONLY[name]) { out.push(Object.assign({ name: name + '2', first: name, def: 0, code: iniNumber(ini, name + '2', 0) }, base)); }
    });
    const look = lookActionState();
    Object.keys(LOOK_ACTIONS).forEach(function (id) {
      const name = 'LookAction' + id, base = { label: LOOK_LABELS[id], place: 'person', of: name, chords: true };
      out.push(Object.assign({ name: name, first: name, def: LOOK_ACTIONS[id], code: look.keys[id] }, base));
      out.push(Object.assign({ name: name + '2', first: name, def: 0, code: look.others[id] }, base));
    });
    const tabs = menuTabBindings();
    menuAvailableTabs.forEach(function (key) {
      const base = { label: '', tab: key, place: 'world', of: key, chords: true, first: menuTabIni(key, 1), def: 0 };
      out.push(Object.assign({}, base, { name: menuTabIni(key, 1), code: tabs[key][0] }));
      out.push(Object.assign({}, base, { name: menuTabIni(key, 2), code: tabs[key][1] }));
    });
    return out;
  }
  function placesMeet(a, b) {
    if (a === b) { return true; }
    return a !== 'wheel' && b !== 'wheel' && (a === 'world' || b === 'world');
  }

  /*
    WHAT IS ON A KEY ALREADY, or null: { name, code, by, tab, mod, can }. by is
    what has it, or tab the menu's tab or mod a row of MOD_KEYS, whose words
    are the page's. can is whether it may be used anyway: one of ours moves
    over, Skyrim's control and another mod's do both, and the game client's own
    cannot be moved or shared.
  */
  function keyTaken(slot, code) {
    const base = code % 1024;
    const say = function (what) { return Object.assign({ name: slot.name, code: code, by: '', tab: '', mod: '', can: true }, what); };
    if (CLIENT_KEYS[base]) { return say({ by: CLIENT_KEYS[base], can: false }); }
    const ours = keySlots().filter(function (o) { return o.of !== slot.of && o.code === code && placesMeet(o.place, slot.place); });
    if (ours.length) { return say(ours[0].tab ? { tab: ours[0].tab } : { by: ours.map(function (o) { return o.label; }).reverse().join(' and ') }); }
    if (code === slot.def || slot.place === 'wheel') { return null; }
    const control = gameControlOn(base);
    if (control) { return say({ by: control }); }
    const mods = modKeys();
    for (const id in mods) { if (mods[id] === base && WORLD_MOD_KEYS.test(id)) { return say({ mod: id }); } }
    return null;
  }

  /*
    The changes that put a key in a slot, as [name, value] for the file. A key
    that was in another slot leaves it, and an action whose first key left has
    its second one moved up, so a prompt always has the key to name.
  */
  function keyChanges(slot, code) {
    const all = keySlots(), now = {}, was = {};
    all.forEach(function (o) { now[o.name] = was[o.name] = o.code; });
    if (code) {
      all.forEach(function (o) {
        if (o.name !== slot.name && now[o.name] === code && (o.of === slot.of || placesMeet(o.place, slot.place))) { now[o.name] = 0; }
      });
    }
    now[slot.name] = code;
    all.forEach(function (o) {
      if (o.name !== o.first) { if (now[o.name] && !now[o.first]) { now[o.first] = now[o.name]; now[o.name] = 0; } }
    });
    return all.filter(function (o) { return now[o.name] !== was[o.name]; }).map(function (o) {
      return [o.name, now[o.name] === o.def ? null : String(now[o.name])];
    });
  }

  /* The changes, written to the file in one go, read back and applied. True when they were saved. */
  function saveSettings(changes) {
    let text = readText(INI);
    changes.forEach(function (c) { text = iniWith(text, c[0], c[1]); });
    try { require('fs').writeFileSync(INI, text); }
    catch (e) {
      log('settings: could not write', INI, e);
      settingsToPage('Could not save that. Thornswood.ini could not be written.', true);
      return false;
    }
    log('settings:', changes.map(function (c) { return c[0] + ' ' + (c[1] === null ? '(default)' : c[1]); }).join(', '));
    return true;
  }

  /* The page asked for one change. Checked, written, read back, applied. anyway is a key it was told is taken. */
  function setSetting(name, raw, anyway) {
    const refuse = function (why) { settingsToPage(why, true); };
    let changes = null, said = 'Saved.';
    const slot = keySlots().filter(function (o) { return o.name === name; })[0];
    if (slot) {
      const code = Number(raw), base = code % 1024;
      if (!Number.isInteger(code) || code < 0 || code >= 8192 || (code > 1023 && !slot.chords) ||
          (code !== 0 && code !== slot.def && !SETTINGS_OFFERED[base])) {
        refuse('That key cannot be used here.'); return;
      }
      if (code === slot.code) { settingsToPage(''); return; }
      const taken = code ? keyTaken(slot, code) : null;
      if (taken && !(anyway && taken.can)) { settingsToPage('', false, taken); return; }
      changes = keyChanges(slot, code);
      said = code ? chordName(code) + ' is set.' : 'Cleared.';
    } else if (name === 'Fov') {
      const v = Math.round(Number(raw));
      if (!(v >= FOV_MIN && v <= FOV_MAX)) { refuse('The field of view goes from ' + FOV_MIN + ' to ' + FOV_MAX + '.'); return; }
      changes = [[name, v === FOV_DEFAULT ? null : String(v)]];
    } else if (name === 'TextSize') {
      const v = Number(raw);
      if (TEXT_SIZE_CHOICES.indexOf(v) < 0) { refuse('That is not one of the choices.'); return; }
      changes = [[name, v === 100 ? null : String(v)]];
    } else if (name === 'MenuOpens') {
      const key = String(raw || '');
      if (key !== 'last' && menuAvailableTabs.indexOf(key) < 0) { refuse('That is not one of the choices.'); return; }
      changes = [[name, key === 'last' ? null : key]];
    } else if (Object.prototype.hasOwnProperty.call(NUMBER_SETTINGS, name)) {
      const r = NUMBER_SETTINGS[name], v = raw === undefined || raw === '' ? NaN : Number(raw);
      if (!Number.isInteger(v) || v < r[0] || v > r[1]) { refuse('Between ' + r[0] + ' and ' + r[1] + '.'); return; }
      changes = [[name, v === r[2] ? null : String(v)]];
    } else if (/^LookShow/.test(name) && Object.prototype.hasOwnProperty.call(LOOK_ACTIONS, name.slice(8))) {
      if (raw !== '0' && raw !== '1') { return; }
      changes = [[name, raw === '1' ? null : '0']];
    } else {
      log('settings: the page asked for', name, 'which is not a setting');
      return;
    }
    if (!saveSettings(changes)) { return; }
    const fovApplied = applySettings(readText(INI));
    if (name === 'Fov' && !fovApplied) { said = 'Saved. The camera could not be updated.'; }
    settingsToPage(said);
  }

  /* Whole numbers that change together, '<Name>=<value> ...': the first colour somebody picks takes the theme's others with it. */
  function setNumbers(list) {
    const changes = list.trim().split(/\s+/).map(function (one) {
      const bits = one.split('='), r = Object.prototype.hasOwnProperty.call(NUMBER_SETTINGS, bits[0]) ? NUMBER_SETTINGS[bits[0]] : null, v = Number(bits[1]);
      return r && bits[1] && Number.isInteger(v) && v >= r[0] && v <= r[1] ? [bits[0], v === r[2] ? null : String(v)] : null;
    });
    if (changes.indexOf(null) >= 0) { settingsToPage('That is not one of the choices.', true); return; }
    if (!saveSettings(changes)) { return; }
    applySettings(readText(INI));
    settingsToPage('Saved.');
  }

  /* One of Settings' buttons that puts a whole page back: every key, the look, or every row of the look prompt. */
  function resetSettings(what) {
    let names = [];
    if (what === 'keys') { names = keySlots().filter(function (o) { return !o.tab; }).map(function (o) { return o.name; }); }
    if (what === 'look') { names = Object.keys(NUMBER_SETTINGS).filter(function (n) { return n.indexOf('Menu') === 0; }).concat('MenuOpens'); }
    if (what === 'rows') { names = Object.keys(LOOK_ACTIONS).map(function (id) { return 'LookShow' + id; }); }
    if (!names.length || !saveSettings(names.map(function (n) { return [n, null]; }))) { return; }
    applySettings(readText(INI));
    settingsToPage(what === 'keys' ? 'Every key is back.' : 'Saved.');
  }

  /*
    Thornswood.ini changed: every key, the field of view and the chat, and
    every panel and plugin that names or reads one, from the file as it is now.
  */
  function applySettings(text) {
    readKeys(text);
    // Both prompt caches must be cleared even if the looked-at reference remains the same.
    if (typeof lookingSig !== 'undefined') lookingSig = '';
    if (typeof moldShown !== 'undefined' && moldShown) {
      T.js('try{var d=document.getElementById("ts-mold");if(d){d.style.display="none";}}catch(e){console.error("Mold prompt refresh failed",e);}');
      moldShown = false;
    }
    const fovApplied = fovChanged(text);
    ownNameToClient();
    chatSettingsToPage();
    helpToPage();
    maneuversToPage();
    requestKeysToPage();
    const others = T.settingsListeners || [];
    for (let n = 0; n < others.length; n++) {
      try { others[n](text); } catch (e) { log('settings: a plugin threw reading the new settings:', e); }
    }
    return fovApplied;
  }

  // ---------------------------------------------- SkyUI's favourite groups (#4511)
  /*
    SKYUI'S FAVOURITE GROUPS ARE KEPT, PER CHARACTER, ON THIS MACHINE.

    SkyUI keeps its eight favourite groups only in SKI_FavoritesManager's
    arrays (each group's 32 items and their item ids, in _items1 and
    _itemIds1 for groups 1 to 4 and the "2" arrays for 5 to 8, and each
    group's main hand, off hand and icon), and those live in the save. There
    is no save here, so OnInit made them empty at every session's start and
    every group was gone. Only the Favorites menu's own events fill them, and
    no function of the script takes a whole group from outside. Measured
    26 Nov 2026 from SKI_FavoritesManager.pex in SkyUI_SE.bsa.

    SO WHEN THE FAVORITES MENU CLOSES, where groups are made, the arrays are
    read (getScriptVariable, engine fork, Thornswood #4511) and written to
    Data\Platform\thornswood-favourite-groups.json under this server and
    character. At the next start, once OnInit has made the arrays and the
    version update has made _itemInvalidFlags2, they are filled back
    (setScriptVariable), and the menu sends them to its page when it opens,
    as it does after a load. A character with nothing kept gets them empty,
    which is also what a pick of another character at the choice puts back.

    An item is kept as its plugin and the id inside it, so a change in the
    load order does not point it at another record. Its item id is SKSE's,
    the one the menu gave and EquipItemById takes, kept as it was given, as
    a save keeps it. A form the game made this session (an 0xFF id) cannot
    be found again and is left out with its id.

    The launcher keeps the file with the person's settings on thornswood.net
    (YourSettings.cs). The site refuses a file over 64 KB, so the characters
    kept longest ago are left out first when the file would pass FAV_MOST.
  */
  const FAV_PLUGIN = 'SkyUI_SE.esp';
  const FAV_QUEST = 0x82a;          // SKI_FavoritesManagerInstance
  const FAV_SCRIPT = 'SKI_FavoritesManager';
  const FAV_MENU = 'FavoritesMenu';
  const FAV_FILE = 'Data/Platform/thornswood-favourite-groups.json';
  const FAV_MOST = 48 * 1024;
  const FAV_HALF = 128;
  // Each group's own form and item id: main hand, off hand, icon.
  const FAV_HANDS = [['main', '_groupMainHandItems', '_groupMainHandItemIds'],
                     ['off', '_groupOffHandItems', '_groupOffHandItemIds'],
                     ['icon', '_groupIconItems', '_groupIconItemIds']];
  let favQuestId = 0;
  let favFor = '';              // whose groups the script holds now
  let favPutOk = false;         // and whether they were put back whole
  let favWaitLogged = false;

  function favQuest() {
    if (favQuestId) { return favQuestId; }
    try {
      const form = sp.Game.getFormFromFile(FAV_QUEST, FAV_PLUGIN);
      favQuestId = form ? form.getFormID() : 0;
    } catch (e) { favQuestId = 0; }
    return favQuestId;
  }

  function favKey() { return PROFILE ? HOST + '/' + PROFILE : ''; }

  // A form as "<plugin>|<id inside it, hex>", or '' when it has none to keep.
  function favFormKey(raw) {
    if (!raw) { return ''; }
    const form = sp.Form.from(raw);
    const id = form ? form.getFormID() >>> 0 : 0;
    if (!id) { return ''; }
    const hi = id >>> 24;
    if (hi === 0xff) { return ''; }
    const file = hi === 0xfe ? sp.Game.getLightModName((id >>> 12) & 0xfff) : sp.Game.getModName(hi);
    const local = hi === 0xfe ? (id & 0xfff) : (id & 0xffffff);
    return file ? file + '|' + local.toString(16) : '';
  }

  function favForm(key) {
    const bar = typeof key === 'string' ? key.lastIndexOf('|') : -1;
    if (bar <= 0) { return null; }
    const local = parseInt(key.slice(bar + 1), 16);
    if (!(local > 0)) { return null; }
    return sp.Game.getFormFromFile(local, key.slice(0, bar)) || null;
  }

  function favRead() {
    try { return JSON.parse(require('fs').readFileSync(FAV_FILE, 'utf8')); } catch (e) { return null; }
  }

  // The arrays as they are now, or null while the script has not made them.
  function favArrays(quest) {
    const names = ['_items1', '_itemIds1', '_items2', '_itemIds2', '_itemInvalidFlags2'];
    FAV_HANDS.forEach((h) => { names.push(h[1], h[2]); });
    const out = {};
    for (const n of names) {
      const v = sp.getScriptVariable(quest, FAV_SCRIPT, n);
      if (!Array.isArray(v)) { return null; }
      out[n] = v;
    }
    return out;
  }

  // What is kept of one character: each filled slot, 0 to 255 over both
  // halves, and each group's hands and icon, as [form, item id].
  function favTake(a) {
    const slots = {};
    for (let i = 0; i < 2 * FAV_HALF; i++) {
      const half = i < FAV_HALF ? '1' : '2';
      const j = i % FAV_HALF;
      const itemId = Number(a['_itemIds' + half][j]) | 0;
      const form = itemId ? favFormKey(a['_items' + half][j]) : '';
      if (itemId && form) { slots[i] = [form, itemId]; }
    }
    const kept = { saved: Date.now(), slots: slots };
    FAV_HANDS.forEach((h) => {
      const by = {};
      for (let g = 0; g < 8; g++) {
        const itemId = Number(a[h[2]][g]) | 0;
        const form = itemId ? favFormKey(a[h[1]][g]) : '';
        if (itemId && form) { by[g] = [form, itemId]; }
      }
      kept[h[0]] = by;
    });
    return kept;
  }

  function favSave() {
    const key = favKey();
    const quest = favQuest();
    // Never before this character's groups were put back: the empty arrays
    // of a fresh start would be written over what was kept.
    if (!key || !quest || favFor !== key || !favPutOk) { return; }
    const a = favArrays(quest);
    if (!a) { log('favourite groups: the menu closed before SkyUI made its arrays, so nothing was kept'); return; }
    const all = favRead() || {};
    const chars = (all.characters && typeof all.characters === 'object') ? all.characters : {};
    chars[key] = favTake(a);
    // Newest first, and only as many as fit.
    const order = Object.keys(chars).sort((x, y) => (Number(chars[y].saved) || 0) - (Number(chars[x].saved) || 0));
    const out = { version: 1, characters: {} };
    for (const k of order) {
      out.characters[k] = chars[k];
      if (JSON.stringify(out).length > FAV_MOST) { delete out.characters[k]; log('favourite groups: left out ' + k + ', kept longest ago, to stay under ' + FAV_MOST + ' bytes'); }
    }
    const fs = require('fs');
    fs.writeFileSync(FAV_FILE + '.tmp', JSON.stringify(out));
    fs.renameSync(FAV_FILE + '.tmp', FAV_FILE);
    log('favourite groups: kept ' + Object.keys(chars[key].slots).length + ' items for ' + key);
  }

  // Puts this character's groups in the script's arrays, every value checked
  // by setScriptVariable before any is written.
  function favPut(quest, a, kept) {
    const next = {};
    ['1', '2'].forEach((half) => {
      next['_items' + half] = a['_items' + half].map(() => null);
      next['_itemIds' + half] = a['_itemIds' + half].map(() => 0);
    });
    let put = 0, lost = 0;
    const slots = (kept && kept.slots) || {};
    for (const s of Object.keys(slots)) {
      const i = Number(s);
      if (!(i >= 0 && i < 2 * FAV_HALF) || !Array.isArray(slots[s])) { continue; }
      const form = favForm(slots[s][0]);
      const itemId = Number(slots[s][1]) | 0;
      if (!form || !itemId) { lost++; continue; }
      const half = i < FAV_HALF ? '1' : '2';
      next['_items' + half][i % FAV_HALF] = form;
      next['_itemIds' + half][i % FAV_HALF] = itemId;
      put++;
    }
    FAV_HANDS.forEach((h) => {
      next[h[1]] = a[h[1]].map(() => null);
      next[h[2]] = a[h[2]].map(() => 0);
      const by = (kept && kept[h[0]]) || {};
      for (let g = 0; g < 8; g++) {
        if (!Array.isArray(by[g])) { continue; }
        const form = favForm(by[g][0]);
        const itemId = Number(by[g][1]) | 0;
        if (form && itemId) { next[h[1]][g] = form; next[h[2]][g] = itemId; }
      }
    });
    for (const n of Object.keys(next)) {
      if (!sp.setScriptVariable(quest, FAV_SCRIPT, n, next[n])) { throw new Error('SkyUI has no ' + n); }
    }
    return { put: put, lost: lost };
  }

  // Once the script has made its arrays, and again after a pick of another
  // character, its groups are this character's.
  let favLook = 0;
  sp.on('update', guard('favourite groups', () => {
    const key = favKey();
    if (!key || key === favFor || ++favLook % 30) { return; }
    const quest = favQuest();
    if (!quest) { return; }
    const a = favArrays(quest);
    if (!a) {
      if (!favWaitLogged) { favWaitLogged = true; log('favourite groups: waiting for SkyUI to make its arrays'); }
      return;
    }
    const all = favRead();
    const kept = all && all.characters ? all.characters[key] : null;
    // Looked at once for each character. One that could not be put back is
    // never saved this session, so what was kept is not written over.
    favFor = key;
    favPutOk = false;
    try {
      const got = favPut(quest, a, kept);
      favPutOk = true;
      log('favourite groups: put back ' + got.put + ' items for ' + key + (got.lost ? ', ' + got.lost + ' whose record is not loaded left out' : ''));
    } catch (err) {
      log('favourite groups: could not put them back for ' + key + ', so none are kept this session: ' + (err && err.message ? err.message : err));
    }
  }));

  sp.on('menuClose', guard('favourite groups close', (e) => {
    if (e && e.name === FAV_MENU) { favSave(); }
  }));
  // ---------------------------------------------- end SkyUI's favourite groups

  // ---------------------------------------------- found map markers (#9059)
  /*
    THE MAP MARKERS THE CHARACTER FOUND ARE KEPT ON THE SERVER.

    Skyrim keeps which markers were found on the save, and there is no save
    here, so the map forgot them at every login. When the game finds one it
    raises locationDiscovery, and the engine names the marker reference it
    found as markerRefId (fork, Thornswood #9059): the nearest map marker
    would not do, because a party member's marker (above) can be nearer.
    Its desc goes to the server as /mapfound, which keeps it only when the
    character stands near it (the map markers block of the gamemode), and
    which puts every kept one back on the map at arrival.
  */
  // A form as the server's desc, "<id inside its plugin, hex>:<plugin>", or ''.
  function mapDesc(id) {
    id = id >>> 0;
    const hi = id >>> 24;
    if (!id || hi === 0xff) { return ''; }
    const file = hi === 0xfe ? sp.Game.getLightModName((id >>> 12) & 0xfff) : sp.Game.getModName(hi);
    const local = hi === 0xfe ? (id & 0xfff) : (id & 0xffffff);
    return file ? local.toString(16) + ':' + file : '';
  }

  sp.on('locationDiscovery', guard('map marker found', (e) => {
    const desc = mapDesc(Number(e && e.markerRefId) || 0);
    if (!desc) {
      log('map markers: found ' + String(e && e.name) + ' but the game named no marker from a plugin');
      return;
    }
    tellServer('/mapfound ' + desc);
  }));
  // ---------------------------------------------- end found map markers

  /*
    ----------------------------------------------------- favourites (#9059)

    THE CHARACTER'S FAVOURITES ARE KEPT ON THE SERVER.

    Skyrim keeps which items, spells and shouts are favourites on the save,
    and there is no save here, so the Favorites menu came up empty at every
    login. A favourite is marked or taken off only in the Inventory, Magic or
    Favorites menu, so the game's favourites (sp.getFavorites, fork, #9059)
    are read as one of them opens and again as it closes, and what changed
    goes to the server as /favs: "+<desc>" marked, "-<desc>" taken off, each
    desc URI encoded, in lines of at most FAVS_LINE characters, under the
    voice service's COMMAND_CHARS. The favourites block of the gamemode keeps
    them and gives them back at arrival.
  */
  const FAVS_MENUS = ['InventoryMenu', 'MagicMenu', 'FavoritesMenu'];
  const FAVS_LINE = 4000;
  let favsBefore = null;
  function favsNow() {
    if (typeof sp.getFavorites !== 'function') { return null; }
    const out = {};
    for (const id of sp.getFavorites()) {
      const desc = mapDesc(id);
      if (desc) { out[desc] = true; }
    }
    return out;
  }
  sp.on('menuOpen', guard('favourites menu open', (e) => {
    if (FAVS_MENUS.indexOf(e && e.name) < 0 || favsBefore) { return; }
    favsBefore = favsNow();
  }));
  sp.on('menuClose', guard('favourites menu close', (e) => {
    if (FAVS_MENUS.indexOf(e && e.name) < 0 || !favsBefore) { return; }
    // Another of the three still open (Favorites over Inventory): wait for the last.
    if (FAVS_MENUS.some((m) => m !== e.name && sp.Ui.isMenuOpen(m))) { return; }
    const before = favsBefore;
    favsBefore = null;
    const after = favsNow();
    if (!after) { return; }
    const words = [];
    for (const d in after) { if (!before[d]) { words.push('+' + encodeURIComponent(d)); } }
    for (const d in before) { if (!after[d]) { words.push('-' + encodeURIComponent(d)); } }
    let favsLine = '';
    for (const w of words) {
      if (favsLine && favsLine.length + 1 + w.length > FAVS_LINE) { tellServer(favsLine); favsLine = ''; }
      favsLine = (favsLine || '/favs') + ' ' + w;
    }
    if (favsLine) { tellServer(favsLine); }
  }));
  // ----------------------------------------------------- end favourites

  /*
    Write the game's real load order to disk, once, on the first update.

    The server compares its own list against this one POSITIONALLY, by name and
    size and crc32, and refuses the session on any disagreement. Working out
    what the game actually loaded from plugins.txt is guesswork: Skyrim puts
    masters first, then light plugins, then the rest, and plugins.txt records
    none of that ordering. Game.getModName walks the real thing in the real
    order, so it is the only honest source for what the server's loadOrder has
    to be set to.

    One file, written once per session, so the two lists can be reconciled from
    ground truth instead of from a best guess.

    getModCount COUNTS REGULAR PLUGINS ONLY. Light ones live in their own index
    behind getLightModCount, and leaving them out is correct for this file,
    because the server's list drops them too and this file has to match it
    positionally. It was not correct for the sentence underneath, which called
    60 of 102 plugins the real load order. On 20 September that read as a
    collection with 42 mods missing from it and sent somebody looking through
    Vortex for a fault that was not there: every one of the 42 was loaded and
    light, confirmed by reading bit 0x200 out of each TES4 header.

    So the light ones are written beside it rather than into it. Nothing that
    consumes the first file sees any change, and the question "where are the
    other 42" now has an answer sitting next to it instead of needing a header
    parser to work out.
  */
  let dumpedOrder = false;
  let orderToReport = null;
  // The light plugins, for the light half of the report (#1715). Null on a
  // build without the light index, which then sends the full half alone.
  let lightToReport = null;
  sp.on('update', guard('loadorder', () => {
    if (dumpedOrder) { return; }
    dumpedOrder = true;
    try {
      const fs = require('fs');

      const names = [];
      const n = sp.Game.getModCount();
      for (let i = 0; i < n; i++) {
        const name = sp.Game.getModName(i);
        if (name) { names.push(name); }
      }
      // Before the write, so a file that cannot be written still reports.
      orderToReport = names.slice();
      fs.writeFileSync('Data/Platform/thornswood-loadorder.txt',
                       names.join('\n') + '\n');

      /* A build without the light index must still get the file above, so this
         is separate and its failure is not the other one's. */
      const light = [];
      try {
        const ln = sp.Game.getLightModCount();
        for (let i = 0; i < ln; i++) {
          const name = sp.Game.getLightModName(i);
          if (name) { light.push(name); }
        }
        // Before the write, as for the full list.
        lightToReport = light.slice();
        fs.writeFileSync('Data/Platform/thornswood-plugins-light.txt',
                         light.join('\n') + '\n');
      } catch (e2) {
        log('could not write the light plugin list:', e2);
      }

      say('wrote ' + names.length + ' regular plugins, in load order, to ' +
          'Data/Platform/thornswood-loadorder.txt, and ' + light.length +
          ' light plugins to thornswood-plugins-light.txt. That is ' +
          (names.length + light.length) + ' loaded in total. The first file is ' +
          'the one the server reconciles against and it holds regular plugins ' +
          'only, on purpose. A mod in neither file is genuinely not loaded; a ' +
          'mod in the second one is loaded.');
    } catch (e) {
      log('could not write the load order:', e);
    }
  }));

  /*
    And the same list to the server, which compares it with its manifest and
    tells the person, in one sentence, where it parts and to press Fix (#402).
    The game's own check only paints LOAD ORDER ERROR and carries on, and on
    17 Sep a tester reported bugs from a session showing that caption.

    Five hex a plugin, because a chat line stops at 400 characters: see the
    load order refusal block in gamemode.js, which carries the other copy of
    loadOrderMark. tests\test-load-order-refusal.js holds the two together.

    The ten files Steam owns go by name alone, the ones Verify.cs leaves out of
    its byte check, because Fix cannot mend them and the sentence says press
    Fix. That also skips reading Skyrim.esm, a quarter of a gigabyte. The rest
    are read one plugin a frame, since getFileInfo reads the whole file for its
    crc32 and sixty of them in one frame would be a hitch you could see.
  */
  const LOAD_ORDER_STOREFRONT = [
    'skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm',
    'ccbgssse001-fish.esm', 'ccbgssse025-advdsgs.esm', 'ccbgssse037-curios.esl',
    'ccqdrsse001-survivalmode.esl', '_resourcepack.esl'
  ];
  const LOAD_ORDER_CHUNK = 64;

  function loadOrderMark(name, size, crc32) {
    var s = String(name == null ? '' : name).trim().toLowerCase();
    if (size !== undefined && size !== null) { s += '|' + Number(size) + '|' + (Number(crc32) >>> 0); }
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('00000' + ((h >>> 0) & 0xfffff).toString(16)).slice(-5);
  }

  /*
    SENT AGAIN EVERY TWO MINUTES, for the life of the game. The server treats a
    profile online five minutes with no complete report as a list that differs,
    so a report lost on the way (the voice service restarting, the server
    restarting under a session that carries on, a line dropped from a full
    queue) must not stay lost. The server says a verdict it has already said at
    most every ten minutes, so this is quiet on the other end.
  */
  const LOAD_ORDER_RESEND_MS = 120000;
  const orderMarks = [];
  const lightMarks = [];
  let orderSentAt = 0;
  function markOf(name) {
    let mark = loadOrderMark(name);
    if (LOAD_ORDER_STOREFRONT.indexOf(String(name).toLowerCase()) < 0) {
      try {
        const info = sp.getFileInfo(name);
        if (info) { mark = loadOrderMark(name, info.size, info.crc32); }
      } catch (e) {
        log('could not read ' + name + ' for the load order report, sent by name only:', e);
      }
    }
    return mark;
  }
  // One list after the other, under its own word: the server holds the
  // light plugins to its light list, where a light index is a place (#1715).
  function sendMarks(word, marks) {
    const total = marks.length;
    for (let from = 0; from < total; from += LOAD_ORDER_CHUNK) {
      tellServer(word + ' ' + total + ' ' + from + ' ' + marks.slice(from, from + LOAD_ORDER_CHUNK).join(''));
    }
  }
  sp.on('update', guard('loadorderreport', () => {
    if (!orderToReport) { return; }
    if (orderMarks.length < orderToReport.length) {
      orderMarks.push(markOf(orderToReport[orderMarks.length]));
      return;
    }
    if (lightToReport && lightMarks.length < lightToReport.length) {
      lightMarks.push(markOf(lightToReport[lightMarks.length]));
      return;
    }
    const now = Date.now();
    if (orderSentAt && now - orderSentAt < LOAD_ORDER_RESEND_MS) { return; }
    const first = !orderSentAt;
    orderSentAt = now;
    sendMarks('/loadorder', orderMarks);
    if (lightToReport) { sendMarks('/loadorderlight', lightMarks); }
    if (first) {
      say('reported ' + orderMarks.length + ' plugins' +
          (lightToReport ? ' and ' + lightMarks.length + ' light plugins' : '') +
          ' to the server to check against its own');
    }
  }));

  /*
    The join pass (#937). The game server ends a session that has not shown it
    one: a short lived note, signed by the site, that this character came
    through an up to date Thornswood launcher. The launcher fetches it when a
    character is picked at the menu and every minute after, and leaves it in
    thornswood-pass.txt. It goes over the command relay at once when it
    changes and every minute, so a relay or server restart never leaves the
    server without one. Never written to the log: it is good for ten minutes
    to whoever holds it.

    A pass proves one session only (#1320), and every connection the server
    accepts is a session of its own. One that follows a pick has the pass the
    pick asked for. One the game makes by itself, after the connection
    dropped, has no pick, so the launcher is asked here, the way a pick asks
    it: the character and the time in the choice file. Without that it came
    with the launcher's next renewal, up to a minute later, with nothing they
    did counting (#10720).
  */
  const PASS_FILE = 'Data/Platform/thornswood-pass.txt';
  /*
    The pass's own key (#1320). The launcher leaves it beside the pass, named
    by the pass's mac, and the client the fork builds answers the game
    server's login challenge with the pass and a mac over that connection's
    nonce under this key (skymp5-client, thornswoodLoginProof.ts), read from
    storage.thornswoodJoinPass. Paired only with the pass it was given for,
    and never logged.
  */
  const PASS_KEY_FILE = 'Data/Platform/thornswood-pass-key.txt';
  const PASS_RESEND_MS = 60000;
  const PASS_READ_MS = 5000;
  // While the server still needs one for this session.
  const PASS_WAIT_READ_MS = 500;
  let passSent = '';
  let passSentFor = 0;
  // The pass an earlier session used, while this one waits for its own.
  let passUsedUp = '';
  let passSessionSeen = Number((connectionInStorage() || {}).seq) || 0;
  let passSentAt = 0;
  let passReadAt = 0;
  /*
    Tick, not update: a connection can be accepted while a load has the
    updates stopped, and storage holds the last event only.
  */
  sp.on('tick', guard('joinpass session', () => {
    const c = connectionInStorage();
    const seq = c ? (Number(c.seq) || 0) : 0;
    if (seq <= passSessionSeen) { return; }
    passSessionSeen = seq;
    // Another character's pass, or none sent yet: the pick asked already.
    if (c.state !== 'accepted' || !passSent || passSentFor !== PROFILE) { return; }
    passUsedUp = passSent;
    require('fs').writeFileSync(CHOICE_FILE, PROFILE + ' ' + Date.now() + '\n');
    log('a new connection to the server, so the launcher is asked for a join pass for it');
  }));
  /*
    Both files every five seconds for the whole session, and twice a second
    while the server waits for this session's, so read in the background
    (#4765, backgroundReader): the read starts on one update and what it
    found is sent on the update it lands, a few frames later.
  */
  const passRead = backgroundReader([PASS_FILE, PASS_KEY_FILE]);
  sp.on('update', guard('joinpass', () => {
    const now = Date.now();
    const waits = passSentFor !== PROFILE || passSent === passUsedUp;
    if (now - passReadAt >= (waits ? PASS_WAIT_READ_MS : PASS_READ_MS)) {
      passReadAt = now;
      passRead.read();
    }
    const texts = passRead.take();
    if (!texts) { return; }
    const raw = texts[0];
    if (!/^jp1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw)) { return; }
    // The one before's, until the launcher has this character's (#3128).
    if (passProfile(raw) !== PROFILE) { return; }
    const keyLine = texts[1].split(' ');
    if (keyLine.length === 2 && keyLine[0] === raw.split('.')[2] && /^[A-Za-z0-9_-]{16,128}$/.test(keyLine[1])) {
      sp.storage.thornswoodJoinPass = { pass: raw, key: keyLine[1] };
    }
    if (raw === passSent && now - passSentAt < PASS_RESEND_MS) { return; }
    const first = !passSent;
    passSent = raw;
    passSentFor = PROFILE;
    passSentAt = now;
    tellServer('/joinpass ' + raw);
    if (first) { log('sent the launcher\'s join pass to the server'); }
  }));

  /*
    Field of view, from the Settings panel in the game.

    Skyrim's own fDefaultWorldFOV is not enough here. The game rewrites it at
    various points, mods fight over it, and a value in an ini only lands when
    the game reads that ini. Setting it at runtime and putting it back whenever
    the camera changes is the only version that holds, which is why the working
    RP servers carry a service to do exactly this.

    Read from Thornswood.ini, the same file the keys come from, which the
    Settings panel in the game writes (#3126) and reads again through
    fovChanged. Absent or nonsense leaves the game alone entirely rather than
    forcing a default on anybody.
  */
  const FOV_INI = 'Data/SKSE/Plugins/Thornswood.ini';
  const FOV_MIN = 60;
  const FOV_MAX = 140;
  // Skyrim's own. A setting equal to this is the same as no setting, and the
  // panel does not write it at all, but checking here as well means a file
  // edited by hand costs nothing either.
  const FOV_DEFAULT = 65;

  /* The field of view a Thornswood.ini asks for, or 0 for Skyrim's own. */
  function fovOf(text) {
    const m = String(text || '').match(/^\s*Fov\s*=\s*(\d+(?:\.\d+)?)\s*$/m);
    if (!m) { return 0; }
    const v = Number(m[1]);
    if (v === FOV_DEFAULT) {
      log('fov is set to Skyrim\'s own ' + FOV_DEFAULT + ', leaving the camera alone');
      return 0;
    }
    if (v >= FOV_MIN && v <= FOV_MAX) { return v; }
    log('fov ' + v + ' is outside ' + FOV_MIN + ' to ' + FOV_MAX + ', ignoring it');
    return 0;
  }

  let wantedFov = fovOf(readText(FOV_INI));
  let fovOverrideApplied = false;

  function setFov(v) {
    if (typeof sp.setCameraFOV !== 'function') { return false; }
    try { sp.setCameraFOV(v, v); }
    catch (e) { return false; }
    fovOverrideApplied = v !== FOV_DEFAULT;
    return true;
  }

  function applyFov() {
    if (!wantedFov && !fovOverrideApplied) { return true; }
    return setFov(wantedFov || FOV_DEFAULT);
  }

  /*
    Apply a saved preference immediately. When removing one, restore the
    default if the previous setting reached the camera.
  */
  function fovChanged(text) {
    wantedFov = fovOf(text);
    if (!wantedFov && !fovOverrideApplied) { return true; }
    const applied = applyFov();
    if (applied) { say(wantedFov ? 'field of view set to ' + wantedFov : 'field of view back to Skyrim\'s own ' + FOV_DEFAULT); }
    else { log('settings: Skyrim Platform could not set the field of view'); }
    return applied;
  }

  let fovAt = 0;
  sp.on('update', guard('fov', () => {
    if (!wantedFov && !fovOverrideApplied) { return; }
    // Cheap, and it has to be repeated: loading, a menu, mounting a horse
    // and anything that swaps the camera all put it back to the game's own
    // number. Once a second is under the noise floor and is not noticeable
    // when something else has just reset it.
    const now = Date.now();
    if (now - fovAt < 1000) { return; }
    fovAt = now;
    applyFov();
  }));
  try { sp.on('cameraStateChanged', guard('fovcam', () => { applyFov(); })); } catch (e) { }

  /*
    HOW FAR PEOPLE AND NPCS ARE DRAWN, the same for everybody (#963).

    Patrick, 28 September: lower the draw distance for everyone to one value
    we set, not left to each person's settings. The launcher writes it into
    SkyrimPrefs.ini before every Play (Enforce.ActorFade in launcher\app\
    Enforce.cs, which must say the same number as ACTOR_FADE; the harness
    tests\test-963-perf-settings.ps1 holds the two together), so the game
    starts on it. This holds it for the session: the Display menu's Actor
    Fade slider changes it in memory, and this puts it back. One ini read
    every five seconds.
  */
  const ACTOR_FADE = 10;
  const ACTOR_FADE_KEY = 'fLODFadeOutMultActors:LOD';
  let actorFadeAt = 0;
  let actorFadeSet = 0;
  let actorFadeFailed = false;
  sp.on('update', guard('actor fade', () => {
    const now = Date.now();
    if (now - actorFadeAt < 5000) { return; }
    actorFadeAt = now;
    let cur = NaN;
    try { cur = Number(sp.Utility.getINIFloat(ACTOR_FADE_KEY)); } catch (e) { return; }
    if (Math.abs(cur - ACTOR_FADE) < 0.01) { return; }
    try { sp.Utility.setINIFloat(ACTOR_FADE_KEY, ACTOR_FADE); } catch (e) {
      if (!actorFadeFailed) { actorFadeFailed = true; log('actor fade: could not set it:', e); }
      return;
    }
    actorFadeSet++;
    // Said the first few times only: somebody dragging the slider back and
    // forth is not worth a line every five seconds.
    if (actorFadeSet <= 3) {
      log('actor fade was ' + cur + ', put back to ' + ACTOR_FADE + ', the same for everybody');
    }
  }));

  /*
    WHERE THIS GAME DRAWS EACH NOTICE BOARD AND DROP BOX (#2516). A measurement,
    not a fix. The server stands every board and box (standBoard in
    gamemode.js) and logs its point and angle in its 'boards: stood' line.
    Patrick on dev, 15 Oct, saw the boards each wrong by a different amount
    and some boxes off their shelves. This writes, once per reference, where
    this game drew it: when its 3D first loads near the person, and again two
    seconds later, once skymp5-client's FormView has moved it from where it
    is made (at the person) to the server's point. Set the two lines beside
    the server's to read the angle and the box's point as drawn.
  */
  const DRAWN_FILE = 'Thornswood-Content.esp';
  const DRAWN_BOARD = 0x593b;    // BOARD_BASE_DESC in gamemode.js, the message board
  const DRAWN_BOX = 0x154d0;     // BOX_BASE_DESC, the drop box
  let drawnBases = null;         // { board, box } runtime base ids, once read
  const drawnSeen = {};          // reference id -> true once it has been written
  const drawnLater = [];         // { id, what, at } to be written again once settled

  function drawnLine(ref, what, when) {
    let cell = 0, world = 0;
    try { const c = ref.getParentCell(); cell = c ? c.getFormID() : 0; } catch (e) { }
    try { const w = ref.getWorldSpace(); world = w ? w.getFormID() : 0; } catch (e) { }
    const f = function (n) { return Math.round(Number(n) * 10) / 10; };
    log('board drawn:', what, (ref.getFormID() >>> 0).toString(16), when, 'at',
        f(ref.getPositionX()) + ',' + f(ref.getPositionY()) + ',' + f(ref.getPositionZ()),
        'angle', f(ref.getAngleX()) + ',' + f(ref.getAngleY()) + ',' + f(ref.getAngleZ()),
        'cell', cell.toString(16), 'world', world.toString(16));
  }

  sp.on('objectLoaded', guard('board drawn', (e) => {
    if (!e || !e.isLoaded || !e.object) { return; }
    const ref = sp.ObjectReference.from(e.object);
    if (!ref) { return; }
    const id = ref.getFormID() >>> 0;
    if (drawnSeen[id]) { return; }
    if (!drawnBases) {
      const b = sp.Game.getFormFromFile(DRAWN_BOARD, DRAWN_FILE);
      const x = sp.Game.getFormFromFile(DRAWN_BOX, DRAWN_FILE);
      drawnBases = { board: b ? b.getFormID() >>> 0 : 0, box: x ? x.getFormID() >>> 0 : 0 };
    }
    const base = ref.getBaseObject();
    const bid = base ? base.getFormID() >>> 0 : 0;
    const what = !bid ? '' : bid === drawnBases.board ? 'board' : bid === drawnBases.box ? 'drop box' : '';
    if (!what) { return; }
    drawnSeen[id] = true;
    drawnLine(ref, what, 'loaded');
    drawnLater.push({ id: id, what: what, at: Date.now() });
  }));

  sp.on('update', guard('board drawn later', () => {
    if (!drawnLater.length || Date.now() - drawnLater[0].at < 2000) { return; }
    const one = drawnLater.shift();
    const ref = sp.ObjectReference.from(sp.Game.getFormEx(one.id));
    if (ref) { drawnLine(ref, one.what, 'settled'); }
  }));

  log('loaded. browser:', typeof sp.browser, 'chat key', CHAT_KEY);
})();
