// ---------------------------------------------------------------------------
// A teleport that actually teleports.
//
// coc does nothing on this server and never did. SkyMP's client forwards
// exactly five console commands to the server, in
// consoleCommandsService.ts: additem, equipitem, placeatme, disable and mp.
// Everything else, coc and tcl and setstage included, runs in your own game
// and is never sent anywhere, so the server carries on believing you are where
// it put you and moves you back on the next position update. There is no
// setting for this and no way to add a sixth command without recompiling the
// client.
//
// So the teleport is a chat command instead. Chat rides the voice service's
// socket, the voice service now holds any line starting with a slash in a
// queue, and this collects that queue over the loopback trip it was already
// making for the launcher's choices.
//
// /where is the other half. It prints the cell, the position and the angle you
// are standing at, which is what the console was being used for.
// ---------------------------------------------------------------------------
(function () {
  'use strict';

  /*
    A hot reload replaces this block rather than being turned away by it.

    This used to return early when it had already run, which kept an in flight
    countdown alive but meant every edit to a command sat in the file doing
    nothing until somebody restarted the server. The countdown is the only
    thing here worth keeping across a reload, so it lives on globalThis and
    survives on its own, and the timer at the bottom clears the old one before
    arming a new one. Everything else is functions, and replacing those is the
    point of a reload.
  */
  var g = globalThis;

  var VOICE_PORT = voicePort();

  function post(path, payload) {
    var http;
    try { http = require('http'); } catch (e) { return; }
    var body = JSON.stringify(payload);
    var req = http.request({
      // A command can hold this turn past the relay's idle limit. Node
      // can still offer a closed positions socket until the turn ends
      // (#10713). Start the timeout on connect and never replay a POST.
      host: '127.0.0.1', port: VOICE_PORT, path: path, method: 'POST', agent: false,
      headers: { 'content-type': 'application/json',
                 'content-length': Buffer.byteLength(body) }
    }, function () { });
    req.on('error', function (e) { log('relay write failed', path, e.code || 'error'); });
    req.setTimeout(2000, function () { req.destroy(); });
    req.end(body);
  }

  /** A line in the chat, to one person. */
  // How far a /roll carries: 4000 units, about the length of a longhouse,
  // which is roughly the group a scene has in it. The same reach as /ooc,
  // which the voice service says (SPEECH in voice/headlines.js, #4238).
  var ROLL_RANGE = 4000;

  /*
    The dice, and their limits.

    A thousand sides because somebody will want a percentile and then a
    thousand; a hundred dice because a handful is the point and a screenful is
    not. Decimals are refused rather than rounded: a roll whose shape nobody
    can predict is worse than no roll.
  */
  var ROLL_MAX_SIDES = 1000;
  var ROLL_MAX_DICE = 100;
  var ROLL_DEFAULT_SIDES = 20;

  function toProfile(profileId, text, channel) {
    var msg = { profileId: profileId, text: text };
    if (channel === 'staff' || channel === 'party' || channel === 'faction' || channel === 'business' || channel === 'loot' || channel === 'roll' || channel === 'needs') msg.channel = channel;
    post('/say', msg);
  }
  // For the load order sweep, which says a line to somebody who sent nothing.
  g.__thornswoodToProfile = toProfile;
  /*
    What somebody of a world event says (#10494): its lines, in the text chat
    and above the head of the actor, to these people. The voice service's
    /speak keeps the lines in order, because it gets them all in one.
  */
  g.__thornswoodSpeakAs = function (actor, name, lines, profileIds) {
    post('/speak', { actor: Number(actor), name: name, lines: lines, to: profileIds });
  };

  /*
    The line at the menu (#481): somebody's place, or that it is their turn,
    for the menu page to show. Data rather than words, under a name no person
    can send from (the service puts from 0 on it), and the page takes it out
    of the chat; see thornswood-chat.js.

    And a session the server is ending on purpose (#1157), { end: <the
    sentence they were told> }, said before the kick: their game closes its
    own connection and goes back to the character choice with the sentence on
    it. skymp5-client connects again after every disconnect, so a kick alone
    brought the same session straight back, refused again, for as long as the
    game stayed open. A restart's kick does not say it, because that
    reconnect is wanted.
  */
  var LINE_NAME = 'Thornswood line';
  g.__thornswoodSayLine = function (profileId, what) {
    post('/say', { profileId: profileId, name: LINE_NAME, text: JSON.stringify(what || {}) });
  };

  /*
    actorId for a connected profile, or 0.

    "The server cannot find your character right now" was reported often
    enough to be the normal answer rather than the rare one, and this is why.
    The sweep is the only lookup, it runs on the tick the line arrives, and
    three separate things make it come back empty for somebody who is plainly
    standing in the world:

      - onlinePlayers is read inside a try that returns 0 on a throw, so one
        bad read loses the whole list rather than one entry;
      - mp.get(id, 'profileId') has its own try that turns a throw into 0, and
        an actor part way through spawning throws there;
      - a chat line composed while the character is being moved or re-created
        arrives in the gap where the actor exists but is not yet listed.

    So the answer is remembered. Every successful sweep records it, and a
    sweep that finds nothing falls back to the last actor seen for that
    profile, confirmed by asking that actor who it belongs to. If the actor is
    gone the confirm throws and the fallback is dropped, so this cannot hand
    back a stale character: it only covers the gap where the sweep is blind and
    the actor is still there.
  */
  // On globalThis, so a hot reload does not forget who everybody was and put
  // the gap straight back.
  if (!globalThis.__thornswoodLastActor) { globalThis.__thornswoodLastActor = {}; }
  var lastActor = globalThis.__thornswoodLastActor;

  function actorOf(profileId) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var id = online[i];
      var pid = 0;
      try { pid = Number(mp.get(id, 'profileId')) || 0; } catch (e) { pid = 0; }
      if (pid === profileId) { lastActor[profileId] = id; return id; }
    }

    var had = lastActor[profileId];
    if (had) {
      var still = 0;
      try { still = Number(mp.get(had, 'profileId')) || 0; } catch (e) { still = 0; }
      if (still === profileId) { return had; }
      delete lastActor[profileId];
    }
    return 0;
  }

  /*
    A LINE TYPED WHILE THE CHARACTER IS ON ITS WAY BACK WAITS FOR IT.

    Patrick, 23 September: "Tried to do /give key so I could atleast test that
    way and it said it couldn't find my chacther". He was coming back from a
    deploy at the time.

    The remembered actor above was never going to help, and not because it
    was wrong. A deploy is a new process, so there is nothing remembered to
    fall back on. Measured in the dev server log for that evening: the
    gamemode loaded at 20:39:00.541 and his character came in at 20:39:47.177;
    loaded at 20:44:04.992, in at 20:44:52.111. About 47 seconds both times.
    The voice service is its own process and keeps every slash line typed
    while the server is down, and the polls in those 47 seconds hand them over
    along with anything typed since, before there is a character to run them
    on. So each one was told "cannot find your character" by a server that was
    about to find it.

    So a line that needs a character and has none waits for one. Every tick
    the waiting lines are tried again, and the moment the sweep finds the
    character they run in the order they were typed. A new line from somebody
    who still has lines waiting goes behind them, so a /give then a /tp cannot
    swap places.

    NOTHING HERE WIDENS THE FALLBACK. A waiting line holds the text and never
    an actor, and it runs through handle() like any other line, which does the
    sweep again at that moment. A line kept with the actor it arrived with
    would be kept with exactly the character that no longer exists.

    BOUNDED BOTH WAYS, so nothing grows. A line waits at most HOLD_FOR, twice
    the 47 seconds measured, and is then answered exactly as it always was.
    One person can have HOLD_MAX lines waiting and the server HOLD_ALL, and a
    line past either is answered at once, the old way. The profile id is a
    claim the page makes about itself, so a page sending lines under a hundred
    made up ids is held to HOLD_ALL as well.

    What never waits: /help, and /tp with nothing after it, which need no
    character; a word this server does not answer, which gets its answer now;
    and the client's reports of a moment, /place, /burn, /chopped and
    /mapfound, because a minute later they describe a moment that has passed.
  */
  // On globalThis, so a hot reload keeps what was waiting. It is plain data,
  // the line and when it began to wait, so the reloaded handle() runs it.
  if (!g.__thornswoodHeld) { g.__thornswoodHeld = {}; }
  var held = g.__thornswoodHeld;
  var HOLD_FOR = 90000;
  var HOLD_MAX = 20;
  var HOLD_ALL = 200;
  // The client's reports of a moment, never kept for later (see runsNow).
  var MOMENTS = ['/place', '/burn', '/chopped', '/racemenu', '/racedown', '/mapfound'];
  // Lines from a chat connection that did not prove who it is, logged at most
  // this often per profile (#410).
  var unprovenSaid = {};
  var UNPROVEN_SAY_MS = 600000;
  // The words handle() refuses to anybody on no list (isPlaytester covers dev,
  // staff and admin too), before it ever asks for a character.
  var GATED_WORDS = ['/give', '/spawn', '/tp', '/goto', '/to', '/where', '/kick', '/freeze',
    '/unfreeze', '/bring', '/silence', '/unsilence', '/warn', '/spawnat', '/ban', '/unban', '/pk',
    '/banish', '/unbanish', '/watchtrade'];

  /* With thornswoodRequirePass on, no pass shown yet for this profile (#410). */
  function passHeld(profileId) {
    var h = g.__thornswoodPassHeld;
    return typeof h === 'function' && h(profileId);
  }

  function runsNow(word, parts) {
    if (word === '/help' || word === '/commands' ||
        word === '/restart' || word === '/shutdown') { return true; }
    if ((word === '/tp' || word === '/goto') && !parts.slice(1).join(' ').trim()) { return true; }
    if (word === '/place' || word === '/burn' || word === '/chopped') { return true; }
    // A map marker found is judged by where the character stands now.
    if (word === '/mapfound') { return true; }
    // "The race menu is up" is a moment too, and one replayed a minute late
    // would hold the give up for somebody who has already left it.
    if (word === '/racemenu' || word === '/racedown') { return true; }
    // Kept by profile id, so it needs no character to run.
    if (word === '/modset') { return true; }
    return WORDS.indexOf(word) === -1;
  }

  function heldCount() {
    var n = 0;
    for (var k in held) {
      if (Object.prototype.hasOwnProperty.call(held, k)) { n += held[k].lines.length; }
    }
    return n;
  }

  /** Every line from the voice service, on its way to handle(). */
  function dispatch(cmd) {
    var profileId = Number(cmd && cmd.profileId) || 0;
    var parts = commandParts(cmd && cmd.text);
    var word = parts[0].toLowerCase();
    // The launcher's join pass, from the front plugin (#937). Needs no
    // character and answers nothing; see the join pass block.
    if (word === '/joinpass') {
      var jp = g.__thornswoodJoinPass;
      if (jp && profileId) {
        try { jp.take(profileId, parts[1], Date.now()); } catch (eJp) { log('/joinpass failed:', eJp); }
      }
      return;
    }
    // NOTHING TRUSTS AN UNPROVEN NUMBER (#410). With thornswoodRequirePass
    // on, a line counts only from a relay connection whose join token the
    // voice service checked (cmd.proven): any other arrived under a number the
    // page picked for itself, and could be anybody's, so it is not run and
    // not answered (an answer would go to whoever really holds that number).
    // The pass above needs no such proof: it is checked against its own
    // signature and must name the profile it arrives under.
    var jpNow = g.__thornswoodJoinPass;
    var enforcing = false;
    try { enforcing = !!(jpNow && jpNow.requiring && jpNow.requiring()); } catch (eReq) { enforcing = true; }
    if (enforcing && profileId && cmd.proven !== true) {
      var sayKey = 'unproven ' + profileId;
      if (!unprovenSaid[sayKey] || Date.now() - unprovenSaid[sayKey] >= UNPROVEN_SAY_MS) {
        unprovenSaid[sayKey] = Date.now();
        log('not run: ' + word + ' under profile ' + profileId + ' from a chat connection that did not prove who it is (#410)');
      }
      return;
    }
    // The line at the menu while the world is full (#481), from the front
    // plugin: "/line" to wait or say they still are, "/line leave" to go,
    // "/line hand <profile>" to give the place to another of the same game's
    // characters. "/line gone" is the relay's own word that the connection
    // closed, and counts only when the relay marked it so (cmd.relay).
    // Needs no character; the place is the seats block's alone.
    if (word === '/line') {
      var seatsApi = g.__thornswoodSeats;
      if (seatsApi && profileId) {
        try {
          var sub = String(parts[1] || '').toLowerCase();
          if (sub === 'leave') { seatsApi.leave(profileId, seatsApi.liveHow()); }
          else if (sub === 'gone') { if (cmd.relay === true) { seatsApi.gone(profileId, Date.now(), seatsApi.liveHow()); } }
          else if (sub === 'hand') { seatsApi.hand(profileId, Number(parts[2]) || 0, Date.now(), seatsApi.liveHow()); }
          else { seatsApi.want(profileId, Date.now(), seatsApi.liveHow()); }
        } catch (eLine) { log('/line failed:', eLine); }
      }
      return;
    }
    // Are you still here (#1142), from the front plugin: "/afk active" and
    // "/afk here" are somebody at the game, "/afk out" is nobody. See the idle block.
    if (word === '/afk') {
      var idleApi = g.__thornswoodIdle;
      if (idleApi && profileId) {
        try { idleApi.heard(profileId, String(parts[1] || '').toLowerCase(), Date.now(), idleApi.liveHow()); }
        catch (eAfk) { log('/afk failed:', eAfk); }
      }
      return;
    }
    // A session that has not shown its pass yet (#410): its lines wait in the
    // same queue as a line waiting for its character, and run once the pass
    // is here. The client's reports of a moment are dropped rather than kept,
    // as they would describe a moment long gone. If the pass never comes the
    // join pass block ends the session, and what waited is dropped unrun.
    if (enforcing && profileId && passHeld(profileId)) {
      if (MOMENTS.indexOf(word) !== -1) { return; }
      var hq = held[profileId];
      if (!hq) {
        hq = held[profileId] = { lines: [], told: false };
        log('holding', word, 'for profile', profileId, 'until its launcher\'s pass arrives');
      }
      if (hq.lines.length >= HOLD_MAX || heldCount() >= HOLD_ALL) {
        log('dropped', word, 'for profile', profileId, ': no pass yet and the queue is full');
        return;
      }
      hq.lines.push({ cmd: cmd, at: Date.now() });
      return;
    }
    if (!profileId || runsNow(word, parts)) { handle(cmd); return; }

    // REFUSED NOW, NOT AFTER ARRIVAL. A word only a listed tier may run, from
    // somebody on no list, is refused by handle() before it needs a character.
    // Holding it told them "That will run as soon as you arrive" and then
    // refused it 90 seconds later, so the refusal goes first (codex sweep,
    // docs/GAMEMODE-COVERAGE.md).
    if (GATED_WORDS.indexOf(word) !== -1 && typeof isPlaytester === 'function' && !isPlaytester(profileId)) { handle(cmd); return; }

    var q = held[profileId];
    if (!q && actorOf(profileId)) { handle(cmd); return; }
    if ((q && q.lines.length >= HOLD_MAX) || heldCount() >= HOLD_ALL) { handle(cmd); return; }

    if (!q) {
      q = held[profileId] = { lines: [], told: false };
      log('holding', word, 'for profile', profileId, 'until the character is in the world');
    }
    q.lines.push({ cmd: cmd, at: Date.now() });
    // Said once, and never for the client's own lines: /face and the load
    // order report are not things anybody typed.
    if (!q.told && word !== '/face' &&
        word !== '/loadorder' && word !== '/loadorderlight' && word !== '/racedown') {
      q.told = true;
      toProfile(profileId, 'Your character is not back in the world yet. That will run ' +
                           'as soon as you arrive.');
    }
  }

  /** Once a tick: run what can run now, and answer what has waited too long. */
  function drainHeld() {
    var now = Date.now();
    for (var key in held) {
      if (!Object.prototype.hasOwnProperty.call(held, key)) { continue; }
      var q = held[key];
      var run = [];
      // Waiting for the launcher's pass (#410): nothing runs until it is here,
      // and a line that waited too long is dropped, never run unproven.
      var noPass = passHeld(Number(key));
      if (actorOf(Number(key)) && !noPass) {
        run = q.lines;
        delete held[key];
        log('running', run.length, 'held line(s) for profile', key, 'after',
            Math.round((now - run[0].at) / 1000) + 's');
      } else {
        while (q.lines.length && now - q.lines[0].at >= HOLD_FOR) { run.push(q.lines.shift()); }
        if (!q.lines.length) { delete held[key]; }
        if (run.length && noPass) {
          log('dropped', run.length, 'held line(s) for profile', key, ': its launcher\'s pass never arrived');
          run = [];
        }
        if (run.length) { log('gave up on', run.length, 'held line(s) for profile', key); }
      }
      // Out of the queue before it runs, so a line that throws is not run
      // again on the next tick.
      for (var i = 0; i < run.length; i++) {
        try { handle(run[i].cmd); }
        catch (e) { log('held command threw:', e && e.stack ? e.stack : e); }
      }
    }
  }

  /** key -> where /tp sends staff: each town's start spot, and "<town> inn" for its inn (#2622). */
  function places() {
    var out = {};
    for (var d in PASSAGES) {
      var t = PASSAGES[d];
      if (!t) { continue; }
      // /tp <town> goes where a new character arrives, and /tp <town> inn
      // to the inn spot it used to be (#2622).
      if (t.start) {
        out[t.key] = { desc: t.start.desc, pos: t.start.pos, rot: t.start.rot,
                       town: t.town };
      }
      if (t.arrival) {
        out[t.key + ' inn'] = { desc: t.arrival.desc, pos: t.arrival.pos, rot: t.arrival.rot,
                                town: t.town + '\'s inn' };
      }
    }
    out.hall = { desc: HALL.desc, pos: HALL.pos, rot: HALL.rot, town: 'the creation cellar' };
    // Where the dead for good arrive (#7475), so staff can go there and bring
    // the living in for a scene.
    var cairn = g.__thornswoodSoulCairn;
    if (cairn && cairn.ARRIVAL) {
      out['soul cairn'] = { desc: cairn.ARRIVAL.desc, pos: cairn.ARRIVAL.pos.slice(), rot: cairn.ARRIVAL.rot.slice(),
                            town: 'the Soul Cairn' };
    }
    // Staff travel only (#9175). REALMS is also the list of places a
    // sentence can send someone to. These destinations have no such rule.
    // The two player markers are DLC2BlackBook01PlayerStartMarker and
    // DLC1VQ08PlayerQuickStartMarkerRef. Read their winning DATA.
    var visits = [
      { key: 'apocrypha', name: 'Apocrypha', desc: '1c0b2:Dragonborn.esm', marker: '16e2e:Dragonborn.esm' },
      { key: 'forgotten vale', name: 'the Forgotten Vale', desc: 'bb5:Dawnguard.esm', marker: '1a18d:Dawnguard.esm' }
    ];
    // The realms only a quest carries somebody into (#9767).
    var destinations = REALMS.concat(visits);
    for (var q = 0; q < destinations.length; q++) {
      var spot = realmSpot(destinations[q]);
      if (!spot) { continue; }
      out[destinations[q].key] = { desc: destinations[q].desc, pos: spot.pos, rot: spot.rot, town: destinations[q].name, part: true };
    }
    /*
      EVERY CARRIAGE AND FERRY STOP, BY ITS NAME (#7172). "/tp Mixwater Mill"
      found nothing: a village is no building, so BUILDING_NAME has no row for
      it (its two houses are "Worker's House" and "Gilfre's House"), and it is
      none of the towns above. The carriages block already holds every stop
      with its name, its world and the spot a ride lands on, so /tp lands
      where the carriage would. A town keeps its own spot: a stop never takes
      a name already here, and of two stops with one name the first is kept.
    */
    var stops = rideStops();
    for (var i = 0; i < stops.length; i++) {
      var st = stops[i];
      var name = String((st && st.name) || '');
      var key = name.toLowerCase();
      if (!key || Object.prototype.hasOwnProperty.call(out, key)) { continue; }
      if (!st.world || !st.pos || st.pos.length !== 3) { continue; }
      out[key] = { desc: st.world, pos: [st.pos[0], st.pos[1], st.pos[2]], rot: [0, 0, Number(st.rot) || 0],
                   town: name, stop: true };
    }
    return out;
  }

  /*
    THE REALMS A QUEST CARRIES SOMEBODY INTO (#9767). /tp knows a building by
    the door on its street and stands people in front of it. Two of the
    Daedric princes' realms have no such door. The Misty Grove's one way in is
    a door in Morvunskar that Skyrim.esm starts switched off until Sanguine's
    quest, so /tp stood people in Morvunskar, on the wrong side of a door
    nobody can see. Pelagius' Mind is a world of its own that no door in
    Skyrim leads to: Sheogorath's quest moves the person there. The server
    runs neither quest.

    So each is a place here, on the spot the game itself puts somebody who
    arrives, read out of the records the server loaded: where the Misty
    Grove's door puts whoever walks through it (its teleport, XTEL), and in
    Pelagius' Mind the heading marker made with the quest's teleport trigger
    (85c53, beside 85c54 and 85c55), where it is placed (DATA). Both are only reached by somebody who may use /tp, or by whoever
    staff send. Nothing opens a door to either.

    SOVNGARDE (#9175). It is a world of its own (2ee41) that the game enters
    only through the end of the main quest, so `/tp sovngarde` found no
    place: no town, ride stop or building is called that. Its one building,
    the Hall of Valor, is entered from it, and the hall's door 227c9 leads
    out onto the steps in front of the hall (its XTEL: door bd061 in 2ee41,
    measured on the box 26 Dec 2026), so that is where /tp stands people.
  */
  var REALMS = [
    { key: 'misty grove', name: 'the Misty Grove', desc: '3d62b:Skyrim.esm', door: '3dc45:Skyrim.esm' },
    { key: "pelagius' mind", name: "Pelagius' Mind", desc: '34240:Skyrim.esm', marker: '85c53:Skyrim.esm' },
    { key: 'sovngarde', name: 'Sovngarde', desc: '2ee41:Skyrim.esm', door: '227c9:Skyrim.esm' }
  ];

  /** Where somebody arrives in a realm, or null when the records do not say. */
  function realmSpot(realm) {
    var id = 0;
    try { id = idOf(realm.door || realm.marker); } catch (e) { id = 0; }
    if (!id) { return null; }
    if (realm.door) { return teleportOf(id); }
    var f = fieldOf(id, 'DATA', 24);
    return f ? spotIn(f.view, 0) : null;
  }
  // For /banish (banish.ts, #9812), which holds people in one of them.
  if (typeof globalThis !== 'undefined') { globalThis.__thornswoodRealms = { list: REALMS, spot: realmSpot }; }

  /** The carriages block's stops, or none while it is not loaded. */
  function rideStops() {
    var g = (typeof globalThis !== 'undefined') ? globalThis : null;
    var c = g && g.__thornswoodCarriages;
    return (c && Object.prototype.toString.call(c.STOPS) === '[object Array]') ? c.STOPS : [];
  }

  /*
    ============ EVERY NAMED PLACE IN THE LOAD ORDER, NOT JUST NINE TOWNS ====

    Patrick, 22 September: "let's add it so we can tp to any city, town,
    stronghold, anwyehre that is nnamed and not just the main holds."

    THE NAMES ALREADY EXIST AND SO DO THE POSITIONS; nothing new is measured.
    BUILDING_NAME is 852 named places read out of the load order, and
    BUILDING_BY_DOOR is the 4,891 doors that lead into them. A door is a
    placed reference, so at run time it HAS a position and a cell, which is
    exactly what a teleport needs and is the one thing a cell descriptor on
    its own cannot give: dropping somebody at an arbitrary point inside an
    interior lands them in the geometry.

    THE OUTSIDE DOOR IS PREFERRED, deliberately. A building's doors come in
    pairs and either would work, but arriving at the street door means you can
    see where you have been sent and walk away from it. Arriving inside a
    locked room you have never seen is a worse answer even when it is the
    literal one.

    Built once and kept, because it walks 4,891 entries and reads a property
    per door. The map is the same for the life of the process.
  */
  var namedDoors = null;
  // Every door into each building, by the building's interior cell (#4935).
  var doorsOfBuilding = {};
  var BLEAK_FALLS_DEMO = '75669:Skyrim.esm', BLEAK_FALLS_TEMPLE = '371de:Skyrim.esm';

  /*
    GROUPED BY BUILDING, NOT BY NAME, AND SEVEN HALLS OF THE DEAD ARE WHY.

    The first version keyed on the name alone, and the load order has SEVEN
    separate buildings all called exactly "Hall of the Dead", one per hold.
    They collapsed into a single entry whose door list was all seven mixed
    together, so the name matched exactly and sent whoever asked to whichever
    door happened to resolve first. Silently, and in a different hold.

    Caught by the harness asking whether an ambiguous name asks rather than
    guesses, which it did not. Worth saying plainly: the bug was not that the
    match was fuzzy, it was that a duplicate name looked unique.

    So a shared name is qualified by its hold, out of DATA.cellToHold and the
    capitals table, and both spellings are offered: "hall of the dead" now
    lists the seven, and "hall of the dead (whiterun)" goes straight there.
  */
  /*
    A DUNGEON'S TIER COPIES ARE NOT PLACES OF THEIR OWN (#8100, #8101). Each
    room of a tier copy is a cell of Thornswood-Content.esp with its original
    room's name and doors of its own, so the door table holds it as a
    building. Indexed here, every copied room shared its name with the
    original, which turned "/tp redbelly" into a pick between Redbelly Mine
    and its copy, whose only door stands inside it. A copy is reached through
    its place's door, at the tier picked there.
  */
  function tierCopyRooms() {
    var out = {};
    var l = g.__thornswoodDungeonLoot;
    var list = (l && l.TIER_PLACES) || [];
    for (var i = 0; i < list.length; i++) {
      var copies = list[i].copies || {};
      for (var t in copies) {
        if (!Object.prototype.hasOwnProperty.call(copies, t)) { continue; }
        var cells = (copies[t] && copies[t].cells) || {};
        for (var c in cells) {
          if (Object.prototype.hasOwnProperty.call(cells, c)) { out[String(cells[c]).toLowerCase()] = true; }
        }
      }
    }
    return out;
  }

  function buildNamedDoors() {
    if (namedDoors) { return namedDoors; }
    namedDoors = {};
    try {
      var copyRoom = tierCopyRooms();
      // One entry per BUILDING first, so two buildings with one name stay two.
      // Every door, not the first few: Hjerim's first six all stand inside it,
      // so a cap left it no street door to find (#4935).
      var byBuilding = {};
      for (var door in BUILDING_BY_DOOR) {
        if (!Object.prototype.hasOwnProperty.call(BUILDING_BY_DOOR, door)) { continue; }
        var building = BUILDING_BY_DOOR[door];
        if (copyRoom[String(building).toLowerCase()]) { continue; }
        // Skyrim.esm's unused demo interior (E3demoBleakFallsBarrow) carries
        // the name Bleak Falls Barrow; the real place is the Temple, which
        // is given that name too below (#8558).
        if (building === BLEAK_FALLS_DEMO) { continue; }
        // A realm is in places(), at the spot inside it (#9767).
        if (REALMS.some(function (r) { return r.desc === building; })) { continue; }
        if (!BUILDING_NAME[building]) { continue; }
        if (!byBuilding[building]) { byBuilding[building] = []; }
        byBuilding[building].push(door);
      }
      doorsOfBuilding = byBuilding;

      /*
        A site issued after the frozen set goes by its name and its code, as
        its key does (#8931): 591 of them are gates the plugins never named,
        and the code is what tells one from the next. It was part of the
        name itself until the claim prompt showed it to everybody.
      */
      var tpName = function (bld) {
        var n = String(BUILDING_NAME[bld]);
        return Object.prototype.hasOwnProperty.call(BUILDING_CODE, bld) ? n + ', site ' + BUILDING_CODE[bld] : n;
      };

      // How many buildings share each name.
      var shared = {};
      for (var b1 in byBuilding) {
        if (!Object.prototype.hasOwnProperty.call(byBuilding, b1)) { continue; }
        var n1 = tpName(b1).toLowerCase();
        shared[n1] = (shared[n1] || 0) + 1;
      }

      for (var b in byBuilding) {
        if (!Object.prototype.hasOwnProperty.call(byBuilding, b)) { continue; }
        var name = tpName(b);
        var base = name.toLowerCase();
        var key = base;
        var shown = name;
        if (shared[base] > 1) {
          var town = holdTownOf(b);
          if (town) {
            shown = name + ' (' + town + ')';
            key = shown.toLowerCase();
          } else {
            /*
              Nothing to tell them apart by, so they are numbered and NONE of
              them keeps the plain name.

              Starting at 2 and leaving the first one on the bare name is the
              same bug in a smaller shape: the plain name would then resolve,
              exactly, to one of several, and that is the silent wrong answer
              this whole grouping exists to prevent. Numbered from one, the
              bare name matches nothing exactly and falls through to the
              listing, which asks.
            */
            var k = 1;
            do { key = base + ' ' + k; shown = name + ' ' + k; k++; }
            while (namedDoors[key]);
          }
        }
        if (namedDoors[key]) { continue; }
        namedDoors[key] = { name: shown, plain: base, building: b, doors: byBuilding[b] };
      }
      // People call the Temple Bleak Falls Barrow, the name the demo room
      // above holds, so that name leads to the Temple's doors (#8558).
      if (byBuilding[BLEAK_FALLS_TEMPLE] && !namedDoors['bleak falls barrow']) {
        namedDoors['bleak falls barrow'] = { name: 'Bleak Falls Barrow', plain: 'bleak falls barrow',
                                             building: BLEAK_FALLS_TEMPLE, doors: byBuilding[BLEAK_FALLS_TEMPLE] };
      }
    } catch (e) {
      log('could not index the named places for /tp:', e);
    }
    return namedDoors;
  }

  /*
    ============ EVERY ITEM AND EVERY CREATURE THIS SERVER ALREADY NAMES ====

    For /give and /spawn. Built once, out of the tables that were generated
    from the load order for other reasons, so there is no second list to keep
    in step with anything: the ore a vein gives, the plants, the crops, the
    fish, what a body carries, the recipe outputs, and the handful of items
    named as constants.

    An item this file has never named cannot be given. That is the honest
    limit of doing it without a new generated table, and it is a large limit
    in the right direction: several thousand things are named here.
  */
  var thingIndex = null;
  var beastIndex = null;

  function addThing(idx, name, desc) {
    if (!name || !desc) { return; }
    var key = String(name).toLowerCase();
    if (!idx[key]) { idx[key] = { name: String(name), desc: desc }; }
  }

  function buildThings() {
    if (thingIndex) { return thingIndex; }
    var idx = {};
    try {
      // Ores, by what the vein hands over rather than by the vein.
      for (var v in ORES_BY_BASE) {
        if (!Object.prototype.hasOwnProperty.call(ORES_BY_BASE, v)) { continue; }
        addThing(idx, ORES_BY_BASE[v].name, ORES_BY_BASE[v].ore);
      }
      // Plants, crops and water produce all hand over a named thing.
      var tables = [HARVESTS_BY_BASE, CROPS_BY_BASE, FISH_BY_BASE];
      for (var t = 0; t < tables.length; t++) {
        for (var k in tables[t]) {
          if (!Object.prototype.hasOwnProperty.call(tables[t], k)) { continue; }
          var row = tables[t][k];
          if (!row) { continue; }
          if (row.gives) {
            for (var gi = 0; gi < row.gives.length; gi++) {
              addThing(idx, row.gives[gi].name, row.gives[gi].item);
            }
          }
          /*
            'produce' is the field, and guessing it was 'item' cost every
            plant, crop and fish in the game.

            All three of those tables are generated with the same shape:
            { produce, name, rank }. The first version of this looked for
            'item' and 'crop', found neither, and quietly indexed nothing from
            any of them: /give nightshade answered "nothing called that" while
            109 plants sat in the table. Caught by asking for nightshade by
            name rather than by trusting the loop. 'item' is still read
            because the hunt table does use it.
          */
          if (row.produce && row.name) { addThing(idx, row.name, row.produce); }
          if (row.item && row.name) { addThing(idx, row.name, row.item); }
        }
      }
      // What a body carries.
      for (var h in HUNTS_BY_BASE) {
        if (!Object.prototype.hasOwnProperty.call(HUNTS_BY_BASE, h)) { continue; }
        var gives = HUNTS_BY_BASE[h].gives || [];
        for (var q = 0; q < gives.length; q++) { addThing(idx, gives[q].name, gives[q].item); }
      }
      // And the several thousand things anybody can make.
      for (var r in RECIPES_BY_ID) {
        if (!Object.prototype.hasOwnProperty.call(RECIPES_BY_ID, r)) { continue; }
        addThing(idx, RECIPES_BY_ID[r].name, RECIPES_BY_ID[r].out);
      }
      /*
        Every output and ingredient in recipes.json, owned or not. Patrick,
        25 September: "/give Iron Ingot it says Nothing called that".
        RECIPES_BY_ID holds only the recipes a profession owns, so the ingots,
        leather strips and everything else anybody may make, and every
        ingredient, were never named here. ITEM_NAMES is generated by
        scripts/dev/Build-ItemNameTable.js.
      */
      for (var nm in ITEM_NAMES) {
        if (!Object.prototype.hasOwnProperty.call(ITEM_NAMES, nm)) { continue; }
        addThing(idx, ITEM_NAMES[nm][0], ITEM_NAMES[nm][1]);
      }
      // The named constants, so a table's own name wins over a nickname.
      for (var c in ITEMS) {
        if (!Object.prototype.hasOwnProperty.call(ITEMS, c)) { continue; }
        addThing(idx, c, ITEMS[c]);
      }
      /*
        Then every named item in the load order, last, so nothing that already
        answered changes. Patrick, 27 September: "/give is an admin/tester
        command I should be able /give any item I like". ADMIN_ITEMS is
        generated by scripts/dev/Build-AdminNameTables.py, gold included.
      */
      for (var ai in ADMIN_ITEMS) {
        if (!Object.prototype.hasOwnProperty.call(ADMIN_ITEMS, ai)) { continue; }
        addThing(idx, ADMIN_ITEMS[ai][0], ADMIN_ITEMS[ai][1]);
      }
    } catch (e) {
      log('could not index the items for /give:', e);
    }
    thingIndex = idx;
    return thingIndex;
  }

  function buildBeasts() {
    if (beastIndex) { return beastIndex; }
    var idx = {};
    try {
      // The hunt table is keyed BY THE CREATURE's own base record, which is
      // exactly what createActor wants.
      for (var b in HUNTS_BY_BASE) {
        if (!Object.prototype.hasOwnProperty.call(HUNTS_BY_BASE, b)) { continue; }
        addThing(idx, HUNTS_BY_BASE[b].name, b);
      }
      for (var g in GAME_BY_BASE) {
        if (!Object.prototype.hasOwnProperty.call(GAME_BY_BASE, g)) { continue; }
        addThing(idx, GAME_BY_BASE[g].name, g);
      }
      /*
        Then every named actor in the load order: trolls, giants, skeletons,
        draugr, dragons and people. Patrick, 27 September: "/span any npc I
        like not just animals but trolls, giants, skeletons, etc".
        ADMIN_ACTORS is generated by scripts/dev/Build-AdminNameTables.py.
      */
      for (var aa in ADMIN_ACTORS) {
        if (!Object.prototype.hasOwnProperty.call(ADMIN_ACTORS, aa)) { continue; }
        addThing(idx, ADMIN_ACTORS[aa][0], ADMIN_ACTORS[aa][1]);
      }
    } catch (e) {
      log('could not index the creatures for /spawn:', e);
    }
    beastIndex = idx;
    return beastIndex;
  }

  /*
    One name out of an index, or a reason.

    The same shape as findPlace and for the same reason: an exact name wins,
    part of a name is enough when it picks out one thing, and several matches
    are listed rather than chosen between. Handing somebody the wrong sword is
    cheap; teaching them the command lies is not.
  */
  function findIn(idx, want, kind) {
    if (Object.prototype.hasOwnProperty.call(idx, want)) { return idx[want]; }
    var hits = [];
    for (var key in idx) {
      if (!Object.prototype.hasOwnProperty.call(idx, key)) { continue; }
      if (key.indexOf(want) !== -1) { hits.push(key); }
      if (hits.length > 14) { break; }
    }
    if (!hits.length) { return { why: 'Nothing called that. This server knows ' + kind + ' by the names in its own tables.' }; }
    if (hits.length === 1) { return idx[hits[0]]; }
    var names = [];
    for (var i = 0; i < hits.length && i < 12; i++) { names.push(idx[hits[i]].name); }
    return { why: 'Which one: ' + names.join(', ') + (hits.length > 12 ? ', and more' : '') + '.' };
  }

  /*
    A plural or a curly apostrophe is still the same thing: "/give iron
    ingots 5" and a curly apostrophe typed on a phone find Iron Ingot and Nord Hero's
    Bow. The name as typed is tried first, so nothing that worked changes.
  */
  function findThing(want) {
    var idx = buildThings();
    var w = String(want).replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
    var hit = findIn(idx, w, 'items');
    if (!hit.desc && /s$/.test(w)) {
      var one = findIn(idx, w.replace(/(es|s)$/, ''), 'items');
      if (one.desc) { return one; }
      one = findIn(idx, w.replace(/s$/, ''), 'items');
      if (one.desc) { return one; }
    }
    return hit;
  }
  function searchThings(want) {
    var query=String(want||'').trim().toLowerCase().slice(0,80);
    if(!query)return [];
    var idx=buildThings(),exact=byFormId(query,'item'),seen=new Set(),rows=[];
    if(exact&&!exact.desc)exact=null;
    function include(item){
      if(seen.has(item.desc))return;
      if(exact?item.desc!==exact.desc:String(item.name).toLowerCase().indexOf(query)===-1)return;
      seen.add(item.desc);rows.push({name:item.name,desc:item.desc});
    }
    Object.keys(idx).sort().forEach(function(key){include(idx[key]);});
    Object.keys(ADMIN_ITEMS).forEach(function(key){var item=ADMIN_ITEMS[key];include({name:item[0],desc:item[1]});});
    if(exact&&!rows.length)rows.push(exact);
    rows.sort(function(a,b){return a.name.localeCompare(b.name)||a.desc.localeCompare(b.desc);});
    return rows.slice(0,40);
  }
  (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodResolveItem = function (name) {
    var hit = findThing(name);
    if (!hit || !hit.desc) { return { error: (hit && hit.why) || 'That item is not known.' }; }
    var id = 0;
    try { id = idOf(hit.desc); } catch (e) { id = 0; }
    if (!id || id === 15) { return { error: 'That item is not known.' }; }
    return { name: hit.name || String(name), baseId: id };
  };

  function findBeast(want) { return findIn(buildBeasts(), want, 'creatures'); }
  /*
    A creature's name from its base record, for /despawn's answer, or ''.
    Read out of the /spawn index (buildBeasts), the one reader of
    ADMIN_ACTORS (test-one-mint.js), so a record is turned into the name
    /spawn knows it by and nothing else reads that table.
  */
  function beastName(desc) {
    if (!desc) { return ''; }
    var idx = buildBeasts();
    for (var k in idx) {
      if (Object.prototype.hasOwnProperty.call(idx, k) && idx[k].desc === desc) { return idx[k].name; }
    }
    return '';
  }

  /*
    Any record by its form id, for the things with no name: "/spawn 23aba",
    or "/give 12eb7:Skyrim.esm". Asked only after the names, and only for
    something with a digit in it, so no name is ever taken for an id. A bare
    id is a Skyrim.esm one, and it has to resolve in this load order.
  */
  /*
    WHAT A FORM ID MAY NAME (#6746, #9549). The id has to be a record of the
    kind asked for: an item a pack can hold for /give and its kin, a creature
    or a person for /spawn. On Main on 18 Dec 2026 "/give 100000", meant as
    gold, read 100000 as an id and put two of 100000:Skyrim.esm in a pack,
    a record that is not an item. No game can hold one, so every later
    login's outfit restore waited on it and gave up (thornswood-outfit.log,
    "pack-entries", baseId 1048576), and none of that person's changes of
    clothes reached the server for two sessions: a cloak taken off came back
    on, and the other person saw an outfit that was not theirs.
  */
  var ITEM_RECORDS = { ARMO: 1, WEAP: 1, AMMO: 1, MISC: 1, ALCH: 1, INGR: 1, BOOK: 1, KEYM: 1, SLGM: 1, SCRL: 1, LIGH: 1 };
  var LIGHT_CARRIED = 0x2;
  function recordKind(id) {
    var res = null;
    try { res = mp.lookupEspmRecordById(id); } catch (e) { res = null; }
    var rec = res && res.record;
    if (!rec || !rec.type) { return ''; }
    if (rec.type !== 'LIGH') { return String(rec.type); }
    // A light is an item only when it can be carried (a torch).
    var data = null;
    (rec.fields || []).forEach(function (f) { if (String(f.type) === 'DATA' && !data) { data = f.data; } });
    var carried = data && data.length >= 16 && ((data[12] | (data[13] << 8)) & LIGHT_CARRIED);
    return carried ? 'LIGH' : 'LIGH (not carried)';
  }
  function byFormId(want, kind) {
    var m = /^(?:0x)?([0-9a-f]{1,6})(?::(\S+\.es[mpl]))?$/i.exec(String(want).trim());
    // A digit in it, so a name like bed or cab is never taken for an id.
    if (!m || !/[0-9]/.test(m[1])) { return null; }
    // What was typed arrives lower-cased, and a record's plugin is named
    // the way the load order spells it.
    var file = m[2] || 'Skyrim.esm';
    var masters = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'];
    for (var mi = 0; mi < masters.length; mi++) {
      if (masters[mi].toLowerCase() === file.toLowerCase()) { file = masters[mi]; }
    }
    var desc = parseInt(m[1], 16).toString(16) + ':' + file;
    var id = 0;
    try { id = idOf(desc); } catch (e) { id = 0; }
    if (!id) { return null; }
    var type = recordKind(id);
    var actor = kind === 'actor';
    if (actor ? type === 'NPC_' : ITEM_RECORDS[type] === 1) { return { name: desc, desc: desc }; }
    return { why: (type ? desc + ' is a ' + type + ' record, not ' : 'No record has the id ' + desc + ', so it is not ') +
      (actor ? 'a creature or a person.' : 'an item. For an amount of something, put the count after its name: /give gold 100000.') };
  }

  /** The town a building's hold is named after, or ''. */
  function holdTownOf(buildingDesc) {
    try {
      var hold = DATA.cellToHold[buildingDesc];
      if (!hold) { return ''; }
      var cap = DATA.capitals[hold];
      return (cap && cap.town) ? String(cap.town) : '';
    } catch (e) { return ''; }
  }

  /*
    Where a named place actually is, asked of the world rather than a table.

    Every door into the building is tried, and a door that stands on the
    street wins. A door in a plugin that is not in this load order simply
    answers 0 from idOf and is skipped, which is how this stays correct when
    the collection changes without anybody maintaining a second list.

    NEVER INSIDE A BUILDING THEY MAY NOT PASS INTO (#4935). A lock only works
    at the doors, so landing inside a locked house is walking past its lock.
    So, in this order:
      - a door into it that stands on the street;
      - else, for a room reached only from inside another building (the
        Bannered Mare Cellar), that building's street door, followed up as
        far as it goes, where they can walk in through the doors;
      - else a door inside, and only when the property block says this
        person may pass that building's doors (mayPass); with no property
        block running no door is locked, so nothing is walked past.
    Nothing else: no street door and a lock they do not hold answers why.

    WHERE A PERSON STANDS AT A DOOR (#8306): the game's own spot, never the
    door's position. A door reference's position is the middle of its mesh,
    so landing there put people in the wall of the doorway (Arnleif and Sons
    in Markarth, Dev, 29 Nov). Every load door carries a teleport (its XTEL):
    the door it leads to, and the spot and facing the game puts somebody on
    who walks through it, which is in front of THAT door. So the spot in
    front of a door is the one in the teleport of the door it is paired
    with, facing away from the door, read out of the records the server
    loaded. Bleak Falls, Labyrinthian and Redbelly Mine each had that spot
    copied in by hand (#8558, #8712, #8585); they are now read like every
    other door.

    A door is a place to stand only when its pair leads back to it. A door
    with no teleport (a gate standing on open ground, a door between two
    rooms) has no such spot in the records, so it is not one. Measured over
    the content build's doors.json (7 Dec): all 2,774 load doors pair back,
    and every one of the 807 buildings with a door on the street has a load
    door there.
  */
  function teleportOf(id) {
    var f = fieldOf(id, 'XTEL', 28);
    if (!f) { return null; }
    var to = 0;
    try { to = Number(f.toGlobal(f.view.getUint32(0, true))) >>> 0; } catch (e) { return null; }
    if (!to) { return null; }
    var spot = spotIn(f.view, 4);
    return { to: to, pos: spot.pos, rot: spot.rot };
  }

  /* One field of a placed reference's record, at least that many bytes long, or null. */
  function fieldOf(id, type, least) {
    var found = null;
    try { found = mp.lookupEspmRecordById(id >>> 0); } catch (e) { return null; }
    var rec = found && found.record;
    if (!rec || String(rec.type) !== 'REFR' || !rec.fields) { return null; }
    for (var i = 0; i < rec.fields.length; i++) {
      var f = rec.fields[i];
      if (!f || f.type !== type || !f.data || f.data.length < least) { continue; }
      return { view: new DataView(f.data.buffer, f.data.byteOffset, f.data.length),
               toGlobal: function (x) { return found.toGlobalRecordId(x); } };
    }
    return null;
  }

  /* A position and a facing as a record holds them, six floats, the facing in degrees. */
  function spotIn(v, at) {
    var deg = 180 / Math.PI;
    return {
      pos: [v.getFloat32(at, true), v.getFloat32(at + 4, true), v.getFloat32(at + 8, true)],
      rot: [v.getFloat32(at + 12, true) * deg, v.getFloat32(at + 16, true) * deg, v.getFloat32(at + 20, true) * deg]
    };
  }

  /* The door's cell, and the spot in front of it, or { none } when it has none. */
  function doorAt(doorDesc) {
    var id = 0;
    try { id = idOf(doorDesc); } catch (e) { id = 0; }
    if (!id) { return null; }
    var cell = '';
    try { cell = String(mp.get(id, 'worldOrCellDesc') || ''); } catch (e) { return null; }
    if (!cell) { return null; }
    var through = teleportOf(id);
    var back = through ? teleportOf(through.to) : null;
    if (!back || back.to !== (id >>> 0)) { return { desc: cell, none: true }; }
    return { desc: cell, pos: back.pos, rot: back.rot };
  }

  /* The other half of a load door, by its plugin form, or '' for a door that leads nowhere else. */
  function farHalf(doorDesc) {
    var through = teleportOf(idOf(doorDesc));
    return through ? String(mp.getDescFromId(through.to)) : '';
  }

  function isBuilding(cell) { return Object.prototype.hasOwnProperty.call(BUILDING_NAME, cell); }

  /*
    A street door into building, or into a building it is reached from, or
    null. A door with no spot to stand on (none) still tells which building
    it opens onto, so the walk outward goes through it.
  */
  function streetDoorOf(building, seen) {
    if (!building || seen[building]) { return null; }
    seen[building] = true;
    var doors = doorsOfBuilding[building] || [];
    var around = [];
    for (var i = 0; i < doors.length; i++) {
      var at = doorAt(doors[i]);
      if (!at) { continue; }
      if (!isBuilding(at.desc)) {
        if (!at.none) { return { at: at, via: building }; }
        continue;
      }
      if (at.desc !== building && around.indexOf(at.desc) === -1) { around.push(at.desc); }
    }
    for (var j = 0; j < around.length; j++) {
      var out = streetDoorOf(around[j], seen);
      if (out) { return out; }
    }
    return null;
  }

  function mayPassInto(actorId, profileId, building) {
    var prop = g.__thornswoodProperty;
    if (!prop || typeof prop.mayPass !== 'function') { return true; }
    try { return prop.mayPass(actorId, Number(profileId) || 0, building) === true; } catch (e) { return false; }
  }

  function namedPlace(key, actorId, profileId) {
    var entry = buildNamedDoors()[key];
    if (!entry) { return null; }
    var street = streetDoorOf(entry.building, {});
    if (street) {
      var found = street.at;
      found.town = street.via === entry.building ? entry.name
        : entry.name + ', at the door of ' + String(BUILDING_NAME[street.via]);
      return found;
    }
    var locked = false, noSpot = false;
    for (var i = 0; i < entry.doors.length; i++) {
      var at = doorAt(entry.doors[i]);
      if (!at) { continue; }
      if (at.none) { noSpot = true; continue; }
      if (!mayPassInto(actorId, profileId, at.desc)) { locked = true; continue; }
      at.town = entry.name;
      return at;
    }
    if (locked) { return { why: entry.name + ' has no door to the street the server can find, and it is locked to you.' }; }
    return noSpot ? { why: entry.name + ' has no door the game walks anybody through, so the records hold ' +
                           'no spot in front of one to stand on.' } : null;
  }

  /*
    What somebody typed, against the towns first and then every named place.

    Exact match wins outright. Otherwise anything containing the words, which
    is how "bannered" finds The Bannered Mare without anybody having to know
    the article. Several matches are listed rather than guessed between:
    sending somebody to the wrong Hall of the Dead is worse than asking.
  */
  function findPlace(want, actorId, profileId) {
    want = String(want || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
    // The exterior is Serpent's Bluff Redoubt, while its destination doors
    // are indexed under the interior name Serpent's Bluff Ruins.
    if (want === "serpent's bluff redoubt") { want = "serpent's bluff ruins"; }
    var table = places();
    if (Object.prototype.hasOwnProperty.call(table, want)) {
      return { where: table[want] };
    }
    var named = buildNamedDoors();
    if (Object.prototype.hasOwnProperty.call(named, want)) {
      var exact = namedPlace(want, actorId, profileId);
      if (exact && exact.why) { return exact; }
      return exact ? { where: exact }
                   : { why: named[want].name + ' is in the load order but the server ' +
                            'cannot find a door into it, so there is nowhere to stand.' };
    }
    // Part of a stop's name (#7172) or a realm's (#9767) counts as part of a building's does.
    var hits = [];
    for (var sk in table) {
      if (!Object.prototype.hasOwnProperty.call(table, sk) || !(table[sk].stop || table[sk].part)) { continue; }
      if (sk.indexOf(want) !== -1) { hits.push({ stop: sk, name: table[sk].town }); }
    }
    for (var key in named) {
      if (!Object.prototype.hasOwnProperty.call(named, key)) { continue; }
      if (key.indexOf(want) !== -1) { hits.push({ key: key, name: named[key].name }); }
      if (hits.length > 12) { break; }
    }
    if (!hits.length) {
      return { why: 'No place called that. Try a town, a carriage stop, or part of a building\'s name: ' +
                    'bannered, jorrvaskr, understone.' };
    }
    if (hits.length === 1) {
      if (hits[0].stop) { return { where: table[hits[0].stop] }; }
      var one = namedPlace(hits[0].key, actorId, profileId);
      if (one && one.why) { return one; }
      return one ? { where: one }
                 : { why: hits[0].name + ' has no door the server can find.' };
    }
    var names = [];
    for (var h = 0; h < hits.length && h < 10; h++) { names.push(hits[h].name); }
    return { why: 'Which one: ' + names.join(', ') +
                  (hits.length > 10 ? ', and more' : '') + '.' };
  }

  /* Every place whose name has the words in it, by name, for the quest editor. */
  function searchPlaces(want) {
    var q = String(want || '').trim().toLowerCase().slice(0, 80), names = {};
    if (!q) { return []; }
    var table = places(), named = buildNamedDoors(), key;
    for (key in table) { if (table[key].stop || key.indexOf(' inn') < 0) { names[key] = table[key].town; } }
    for (key in named) { if (!names[key]) { names[key] = named[key].name; } }
    return Object.keys(names).filter(function (k) { return k.indexOf(q) !== -1; }).sort().slice(0, 40)
      .map(function (k) { return { key: k, name: names[k] }; });
  }

  function round1(v) { return Math.round(Number(v) * 10) / 10; }

  /*
    The journal verbs, which the J panel speaks.

    Patrick asked for "multiple journals, pages inside them, and sharing
    either a whole journal or a single page with a friend", so the shape is
    journal, page, share, and the panel sends exactly these lines rather than
    having a protocol of its own. That is the same choice the K panel made
    with /pick: one way in. Nobody is told to type them and no help names
    them (Patrick, 4 Oct: buttons, not commands; #1630).

    The separator is two colons because a page has a title and a body and a
    body has newlines in it, and the chat socket is line based. Everything
    after the first :: is the page.
  */
  var journalFullSaid = {};
  var FULL_SAY_MS = 10000;
  // These payloads are JSON strings, never words to reconstruct with spaces.
  function commandParts(text) {
    var raw = String(text || '').trim();
    var head = /^\S+/.exec(raw);
    if (head && (head[0] === '/journal-write-v1' || head[0] === '/board-post-v1' || head[0] === '/board-unpin-v1' || head[0] === '/board-submit-v1')) return [head[0]];
    return raw.split(/\s+/);
  }

  function savedTextPayload(text, word, maximum, fields) {
    if (typeof text !== 'string' || text.length > maximum || text.indexOf(word + ' ') !== 0) return null;
    var value;
    try { value = JSON.parse(text.slice(word.length + 1)); } catch (e) { return null; }
    // fields 0: any length, for a word whose handler checks the length of
    // each kind it takes (submitBoard, #9818).
    if (!Array.isArray(value) || (fields && value.length !== fields)) return null;
    return value;
  }
  function journalCommand(soc, actorId, profileId, parts, text) {
    var verb = String(parts[1] || '').toLowerCase();
    var s = soc.stateOf(actorId);

    if (!verb || verb === 'list') {
      if (!s.journals.length) { return 'No journals yet. New journal, on Journal in the Esc menu, starts one.'; }
      var names = [];
      for (var i = 0; i < s.journals.length; i++) {
        names.push(s.journals[i].title + ' (' + s.journals[i].pages.length + ')');
      }
      return 'Journals: ' + names.join(', ');
    }

    if (verb === 'new') {
      var made = soc.newJournal(actorId, parts.slice(2).join(' '));
      // The full refusal is said once a FULL_SAY_MS per character rather than
      // once per press (#2037).
      if (made.full) {
        var fullAt = journalFullSaid[actorId] || 0;
        if (Date.now() - fullAt < FULL_SAY_MS) { return ''; }
        journalFullSaid[actorId] = Date.now();
      }
      return made.why || ('Started ' + made.journal.title + '.');
    }

    if((verb==='pin'||verb==='unpin')&&parts.length===4&&typeof soc.pinJournal==='function')return soc.pinJournal(actorId,parts[2],parts[3],verb==='unpin');

    if (verb === 'drop') {
      return soc.dropJournal(actorId, String(parts[2] || '')) ? 'Thrown away.' : 'No such journal.';
    }

    if (verb === 'page') {
      /*
        THE SEPARATOR IS " :: " (#5429), what the J panel puts between the
        title and the page (thornswood-journal.js). The space after "::" is
        the separator's, not the page's: kept, it was saved at the front of
        the page, the panel opened the page with it, and every save added
        one more, until a page the panel let through at 4000 reached here as
        4001 and was refused. A line that ends at "::" has had that space
        trimmed off with the rest of the line's end, and is an empty page.
        The line as it came, not parts, which split on every run of spaces
        and so closed up two spaces or a tab in the page to one space.
      */
      var line = String(text || '').trim().replace(/^\S+\s+\S+\s+/, '');
      var cut = line.indexOf('::');
      var head = (cut === -1 ? line : line.slice(0, cut)).trim().split(/\s+/);
      var body = cut === -1 ? '' : line.slice(cut + 2);
      if (body.charAt(0) === ' ') { body = body.slice(1); }
      var jid = head.shift() || '';
      var pid = head.shift() || '-';
      var title = head.join(' ');
      /*
        THE CHANNEL IS LINE BASED, so the panel sends a page's newlines as the
        two characters backslash n and they are put back here. A page with
        paragraphs in it would otherwise arrive as several chat lines and the
        second one would be read as a command.
      */
      var why = soc.writePage(actorId, jid, pid === '-' ? '' : pid, title,
                              body.split('\\n').join('\n'));
      return why || '';
    }

    if (verb === 'title') {
      var s3 = soc.stateOf(actorId);
      var b3 = soc.findJournal(s3, String(parts[2] || ''));
      if (!b3) { return 'No such journal.'; }
      var want = parts.slice(3).join(' ').trim();
      if (!want) { return 'Call it what?'; }
      b3.title = want.slice(0, 60);
      soc.write(actorId, s3);
      return '';
    }

    if (verb === 'leave') { return soc.leaveJournal(actorId, Number(parts[2]), String(parts[3] || '')); }
    if(verb==='delegate') {
      if(parts.length!==7)return 'Choose a shared journal, page, friend and access level.';
      return soc.delegateJournalShare(actorId,Number(parts[2]),parts[3],parts[4]==='-'?'':parts[4],parts[6],parts[5])||'Share access saved.';
    }
    if (verb === 'share' || verb === 'unshare' || verb === 'shareaccess') {
      var jid2 = String(parts[2] || '');
      var pid2 = String(parts[3] || '-');
      var who = parts.slice(4).join(' ').trim();
      var s2 = soc.stateOf(actorId);
      var book = soc.findJournal(s2, jid2);
      if (!book) { return 'No such journal.'; }

      if (verb === 'unshare') {
        if (parts.length === 5) { return soc.takeShare(actorId, jid2, pid2 === '-' ? '' : pid2, parts[4]); }
        if (pid2 === '-') { book.shared = {}; }
        else {
          for (var p = 0; p < book.pages.length; p++) {
            if (book.pages[p].id === pid2) { book.pages[p].shared = {}; }
          }
        }
        soc.write(actorId, s2);
        return 'Not shared any more.';
      }

      if(verb==='shareaccess') {
        var mode=String(parts[4]||''), target=String(parts[5]||'');
        if(parts.length!==6)return 'Choose one recipient and access level.';
        return soc.share(actorId,jid2,pid2==='-'?'':pid2,target,mode)||'Share access saved.';
      }
      var resolved = soc.resolveShare(actorId, who);
      if (!resolved.pid) { return resolved.why || 'Share with which friend?'; }
      var refused = soc.share(actorId, jid2, pid2 === '-' ? '' : pid2, resolved.pid);
      if (refused) { return refused; }
      var there = soc.actorForProfile(resolved.pid);
      if (there) {
        try {
          say(there, soc.nameOfPerson(actorId) + ' shared ' +
              (pid2 === '-' ? 'a journal' : 'a page') + ' with you. It is on Journal in the Esc menu.');
        } catch (e) { }
      }
      // The name they are on now, then the one the list kept (#1695).
      var fname = there ? soc.nameOfPerson(there) : (soc.stateOf(actorId).friends[resolved.pid] || {}).name;
      return 'Shared with ' + (fname || 'them') + '.';
    }

    return 'journal: new, title, page, share, unshare, drop, list.';
  }

  function handle(cmd) {
    var profileId = Number(cmd.profileId) || 0;
    if (!profileId) { return; }

    var parts = commandParts(cmd.text);
    var word = parts[0].toLowerCase();
    var arg = (parts[1] || '').toLowerCase();
    var observation=g.__thornswoodObservation;
    // Relay commands bypass the native gameplay packet fence. The spectator
    // menu can only close locally via its exact native session receipt.
    if(observation&&observation.active(actorOf(profileId))){return;}

    // The plugin, not a person: the race menu just closed on this client.
    // Answered with nothing, whatever the state, and never echoed.
    if (word === '/face') {
      try {
        var cg = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodChargen;
        var faceActor = actorOf(profileId);
        if (cg && cg.faceDone && faceActor) { cg.faceDone(faceActor, arg === 'done' && parts.length === 3 ? parts[2] : undefined); }
      } catch (eFace) { log('/face failed:', eFace); }
      return;
    }

    // The plugin, not a person: the race menu is on screen on this client,
    // said when it opens and once a minute while it stays. Answered with
    // nothing, like /face. A different word from /face ON PURPOSE: a gamemode
    // from before this reads any /face as the menu closing and would push the
    // panel over the race menu the moment it opened. An unknown word only
    // earns a "no command called" line, which is harmless and says which half
    // is out of date.
    if (word === '/racemenu') {
      try {
        var cgUp = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodChargen;
        var upActor = actorOf(profileId);
        if (cgUp && cgUp.faceOpen && upActor) { cgUp.faceOpen(upActor); }
      } catch (eUp) { log('/racemenu failed:', eUp); }
      return;
    }

    // The plugin, not a person: the race menu went down with the game
    // (F10 / quit). Not /face done: a half-made face is not finished.
    // A different word so a gamemode from before this only says "no
    // command called", which is harmless.
    if (word === '/racedown') {
      try {
        var cgDown = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodChargen;
        var downActor = actorOf(profileId);
        if (cgDown && cgDown.faceDown && downActor) { cgDown.faceDown(downActor); }
      } catch (eDown) { log('/racedown failed:', eDown); }
      return;
    }

    /*
      A missing character no longer refuses every command.

      This used to stop the dispatcher before it had read the word, so a lookup
      that came back empty answered "The server cannot find your character
      right now" to /help and to /tp with no argument, neither of which needs a
      character at all. Now the commands that need one say so where they need
      it, and the message says what to do about it.
    */
    var actorId = actorOf(profileId);

    // The plugin, not a person: mod settings menu values that changed on this
    // client. Kept by the mod settings block; answered with nothing.
    if (word === '/modset') {
      var mods = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodModSettings;
      if (mods) {
        try { mods.command(profileId, actorId, parts); } catch (eMods) { log('/modset failed:', eMods); }
      }
      return;
    }

    function needCharacter() {
      if (actorId) { return true; }
      toProfile(profileId,
        'The server cannot find your character right now. Give it a moment and ' +
        'try again; if it keeps saying that, say so and what you were doing.');
      return false;
    }

    if (word === '/event-v1') {
      if (!needCharacter()) return;
      var events = g.__thornswoodEvents;
      if (events) events.command(actorId, profileId, cmd);
      return;
    }

    // The Office pages of a business, a faction or a court: the office block.
    if (word === '/group-v1') {
      if (!needCharacter()) return;
      var officeSaid = g.__thornswoodOffice.command(actorId, profileId, String(cmd.text || ''));
      if (officeSaid) toProfile(profileId, officeSaid);
      return;
    }

    if (word === '/party-action-v1') {
      if (!needCharacter()) return;
      var partyApi = g.__thornswoodSocial;
      var partyLine = typeof cmd.text === 'string' ? cmd.text : '';
      var partyMatch = /^\/party-action-v1 (disband|kick) ([a-f0-9]{48}) ([a-f0-9]{48})(?: ([1-9][0-9]{0,15}))?$/.exec(partyLine);
      var partyTarget = partyMatch && partyMatch[4] ? Number(partyMatch[4]) : 0;
      var partyValid = partyMatch && partyMatch[0] === partyLine && (partyMatch[1] === 'kick'
        ? Number.isSafeInteger(partyTarget) && partyTarget > 0 : !partyMatch[4]);
      var partyAnswer = !partyValid ? 'That party request is invalid. Review the party and press again.'
        : !partyApi ? 'Party actions are not available right now.'
        : partyApi.confirmPartyAction(partyApi.profileOf(actorId), partyMatch[1], partyMatch[2], partyMatch[3], partyTarget);
      toProfile(profileId, partyAnswer || (partyMatch[1] === 'kick' ? 'They left the party.' : 'The party is ended.'));
      if (partyApi) partyApi.push(actorId, true);
      return;
    }

    if(word==='/myquests'){
      if(!needCharacter())return;
      var questApi=g.__thornswoodQuests;
      if(parts[1]==='leave'&&questApi&&questApi.abandonFromJournal){
        var left=questApi.abandonFromJournal(actorId,String(parts[2]||''),String(parts[3]||''));
        toProfile(profileId,left.ok?'You hand back the guild work.':'That work could not be handed back.');
      }
      if(parts[1]==='board-leave'&&g.__thornswoodProperty&&g.__thornswoodProperty.dropJob&&parts.length===5&&/^\d+$/.test(parts[3])){
        g.__thornswoodProperty.dropJob(['/dropjob',parts[3],parts[2],parts[4]],actorId,profileId,toProfile);
      }
      var characterApi=g.__thornswoodCharacter;
      if(characterApi&&characterApi.stateOf&&characterApi.writeState)characterApi.writeState(actorId,characterApi.stateOf(actorId),true);
      return;
    }
    if(word==='/jailoffice'){
      if(!needCharacter())return;
      var lawApi=g.__thornswoodProperty;if(lawApi&&lawApi.command)lawApi.command(word,parts,actorId,profileId,toProfile,cmd);
      var ca=g.__thornswoodCharacter;if(ca&&ca.stateOf&&ca.writeState)ca.writeState(actorId,ca.stateOf(actorId),true);return;
    }
    if (word === '/journal-write-v1') {
      // Exact JSON strings, including leading/trailing whitespace and literal
      // backslashes. Nothing here passes through the legacy title/body codec.
      if (!needCharacter()) return;
      var journalPayload = savedTextPayload(cmd.text, word, 25000, 4);
      var journals = g.__thornswoodSocial;
      if (!journalPayload || !journalPayload.every(function (x) { return typeof x === 'string'; }) ||
          !/^[a-zA-Z0-9_-]{1,80}$/.test(journalPayload[0]) ||
          !(journalPayload[1] === '' || /^[a-zA-Z0-9_-]{1,80}$/.test(journalPayload[1])) ||
          journalPayload[2].length > 60) {
        toProfile(profileId, 'That page could not be saved: the request is invalid or too long. Your draft is still on the page.');
        return;
      }
      if (!journals || !journals.writePageExact) {
        toProfile(profileId, 'Saving pages is not running on this server. Keep your draft and try again later.');
        return;
      }
      var journalWhy = journals.writePageExact(actorId, journalPayload[0], journalPayload[1], journalPayload[2], journalPayload[3]);
      if (journalWhy) toProfile(profileId, journalWhy);
      journals.pushJournalSave(actorId);
      return;
    }

    if (word === '/board-submit-v1') {
      if (!needCharacter()) return;
      // Its length is the kind's (a letter 6, a haul 8, a parcel 9), and
      // submitBoard checks it, so it is read here whatever its length: a
      // count here as well left out the parcel, which no board could send
      // (#9818).
      var submitPayload = savedTextPayload(cmd.text, word, 8200, 0);
      var submitProperty = g.__thornswoodProperty;
      if (!submitPayload || !submitProperty || !submitProperty.submitBoard) {
        toProfile(profileId, 'That board submission is invalid or unavailable. Keep your draft.'); return;
      }
      submitProperty.submitBoard(submitPayload, actorId, profileId, toProfile);
      return;
    }

    if (word === '/board-post-v1') {
      if (!needCharacter()) return;
      var postPayload = savedTextPayload(cmd.text, word, 8200, 5) || savedTextPayload(cmd.text, word, 8200, 6);
      var propertyPosts = g.__thornswoodProperty;
      if (!postPayload || (postPayload[0] === 'notice' && postPayload.length !== 5) ||
          (postPayload[0] === 'wanted' && typeof postPayload[5] !== 'boolean') ||
          (postPayload[0] === 'job' && postPayload.length === 6 && !/^[A-Za-z0-9_-]{1,80}$/.test(String(postPayload[5]))) || (postPayload[0] !== 'notice' && postPayload[0] !== 'job' && postPayload[0] !== 'wanted' && postPayload[0] !== 'proclamation') ||
          !Number.isSafeInteger(postPayload[1]) || postPayload[1] < 0 ||
          ((postPayload[0] === 'notice' || postPayload[0] === 'proclamation') && postPayload[1] !== 0) ||
          (postPayload[0] === 'proclamation' && [0,7,30].indexOf(postPayload[5]) < 0) ||
          typeof postPayload[2] !== 'string' || typeof postPayload[3] !== 'string' ||
          postPayload[2].length > 60 || postPayload[3].length > 600 ||
          typeof postPayload[4] !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(postPayload[4])) {
        toProfile(profileId, 'That post request is invalid or too long. Nothing was posted or taken.');
        return;
      }
      if (!propertyPosts || !propertyPosts.postExact) {
        toProfile(profileId, 'Posting is not running on this server. Keep your draft and try again later.');
        return;
      }
      propertyPosts.postExact(postPayload[0], postPayload[1], postPayload[2], postPayload[3],
                              postPayload[4], actorId, profileId, toProfile, postPayload[5]);
      return;
    }

    if (word === '/board-unpin-v1') {
      if (!needCharacter()) return;
      var unpinPayload = savedTextPayload(cmd.text, word, 8200, 3);
      var unpinProperty = g.__thornswoodProperty;
      if (!unpinPayload || typeof unpinPayload[0] !== 'string' ||
          !Number.isSafeInteger(unpinPayload[1]) || unpinPayload[1] <= 0 ||
          !Number.isSafeInteger(unpinPayload[2]) || unpinPayload[2] < 0) {
        toProfile(profileId, 'That Take down request is invalid. Review the current board and press again.');
        return;
      }
      if (!unpinProperty || !unpinProperty.unpin) {
        toProfile(profileId, 'Taking posts down is unavailable right now. Review the board later.');
        return;
      }
      unpinProperty.unpin(['/unpin', String(unpinPayload[1])], actorId, profileId, toProfile,
                          { hold: unpinPayload[0], at: unpinPayload[2] });
      return;
    }

    // Profession, class and the tree. The character block owns these
    // words; it gets the same actor and profile id this function has.
    try {
      var charCmd = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodCharacter;
      if (charCmd && charCmd.command(word, parts, actorId, profileId, toProfile, cmd)) { return; }
    } catch (eChar) { log('character command failed:', eChar); }

    /*
      One fall of the axe, reported by the client. See choppedSwing.

      Nothing is ever said back for an ordinary swing, whether it was credited
      or refused: this arrives once or twice a second while somebody chops, and
      a line per swing is the spam Patrick asked to be rid of in the first
      place. The rank line and the tool warning still come through, because
      choppedSwing answers them the same way a press does.
    */
    /*
      ------------------------------------------------- hunger, thirst, rest

      The world hooks replaced the words that drove the needs block, as they
      were always meant to (#1631): eating and drinking is the item (the
      engine's mp.onEatItem, #3136), the meters are the four bars and the
      Body page in the Esc menu, and the bard is somebody the needs block sees playing
      on the emote wheel.

      /rest    sent by the plugin when somebody sits or lies down, and
               /rest up when they get off; never typed (#1603). What counts
               is what the server saw them press; see "beds" in the property
               block.
    */
    /*
      NOT A COMMAND ANYBODY TYPES. The client reports where somebody is
      standing, as far as temperature cares, whenever any of it changes, so
      the server measures the place again at once. The weather it reports is
      the sky its machine draws, which the season block rolls over. Registered
      in WORDS so the dispatcher answers it, and kept out of PLAYER_WORDS so
      /help never invites anybody to type it. The fire (#4940), the room, the
      roof and the height (#7805), the night, the snow underfoot and the
      water (#8318) are the server's own measures: of the line only the word
      (read for the rain alone) and the weather are passed on, so a typed
      night bit, roof, height or fire distance changes nothing, and a typed
      word cannot claim a room, dry land or bare ground the server cannot see.
    */
    if (word === '/place') {
      var pl = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodNeeds;
      if (pl && pl.place && actorId) {
        // The word and the weather's form id in hex.
        try {
          pl.place(actorId, String(parts[1] || ''), parts[2]);
        } catch (e) {
          // A refused needs write has said itself in the needs block (#5999).
          if (!(e && e.notSaved)) { log('/place failed:', e); }
        }
      }
      return true;
    }

    /*
      The client saying it is on fire, so the server can pass it on.

      Not something anybody types, the same as /place, and kept out of
      PLAYER_WORDS for the same reason. Anybody can type it all the same, so
      the server takes "I am alight" only where it can show the fire: in a
      flame's coals where it has them, or inside a catch it gave them
      (reportBurning in the needs block, #4722). A typed /burn 1 anywhere
      else sets nobody alight, warms nobody and times no burn. /burn 0 is
      always taken: it only ever puts a fire out.
    */
    if (word === '/burn') {
      var bn = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodNeeds;
      var burnOn = String(parts[1] || '') === '1';
      var burnTaken = false;
      if (bn && bn.reportBurning && actorId) {
        try { burnTaken = bn.reportBurning(actorId, burnOn); } catch (e) { log('/burn could not be judged:', e); }
      }
      if (!burnTaken) { return true; }
      /*
        AND THE SAME TWO REPORTS TIME THE FIRE, so a fire that dealt 30 or
        more is a bad burn afterwards (#1383). See burning() in the injury
        and disease block.
      */
      var burnt = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodHurt;
      if (burnt && burnt.burning && actorId) {
        try {
          var burnLine = burnt.burning(actorId, String(parts[1] || '') === '1');
          if (burnLine) { toProfile(profileId, burnLine); }
        } catch (e) { log('/burn could not time the fire:', e); }
      }
      return true;
    }

    /*
      A carriage or ferry (#1394). Sent by the front plugin as /ride e <id>
      when somebody presses E on a driver, and as /ride and the stop by the
      ride panel's buttons (#1635); nobody types it. The carriages block
      answers it, and takes the fare onto the hold's ledger.
    */
    if (word === '/ride') {
      var rides = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodCarriages;
      if (!rides) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { rides.command(parts, actorId, profileId, toProfile); } catch (eRide) {
        log('/ride threw:', eRide);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      What a dungeon container or body holds (#8989). Sent by the list's
      Take, Take all and Close as /loot take, /loot all and /loot close;
      nobody types it. The dungeon loot block answers it.
    */
    if (word === '/loot') {
      var dungeonLoot = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodDungeonLoot;
      if (!dungeonLoot || !dungeonLoot.command) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { dungeonLoot.command(parts, actorId, profileId, toProfile); } catch (eLoot) {
        log('/loot threw:', eLoot);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      The door into a dungeon (#8088). Sent by the dungeon panel's Enter and
      Turn back as /dungeon enter and /dungeon back; nobody types it. The
      dungeon entry block answers it.
    */
    /*
      A stray's or a pet's panel (#8109): Tame, Stay here, Follow me, Let it
      go and Close send /pet and the button; nobody types it. The pets block
      answers it.
    */
    if (word === '/pet') {
      var petPanel = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodPets;
      if (!petPanel) { toProfile(profileId, 'Pets are not running on this server.'); return true; }
      try { petPanel.command(parts, actorId, profileId, toProfile); } catch (ePet) {
        log('/pet threw:', ePet);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    if (word === '/dungeon') {
      var dungeonDoor = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodDungeonEntry;
      if (!dungeonDoor) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { dungeonDoor.command(parts, actorId, profileId, toProfile); } catch (eDungeon) {
        log('/dungeon threw:', eDungeon);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /* What somebody in a world event is told (event-story.ts): the panel's buttons send it. */
    if (word === '/eventsay') {
      var eventStory = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodEventStory;
      if (!eventStory) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { eventStory.command(parts, actorId, profileId); } catch (eStory) {
        log('/eventsay threw:', eStory);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /* A world event's question before a death for good (event-for-good.ts): the panel's two buttons send it. */
    if (word === '/foreverdeath') {
      var forGood = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodEventForGood;
      if (!forGood) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { forGood.command(parts, actorId, profileId); } catch (eForGood) {
        log('/foreverdeath threw:', eForGood);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      The carcass panel (#9215). Sent by its step buttons as /carcass dress,
      skin, harvest or butcher, and by Close as /carcass close; nobody types
      it. The carcass block (carcass.ts) answers it.
    */
    if (word === '/carcass') {
      var carcassWork = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodCarcass;
      if (!carcassWork) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { carcassWork.command(parts, actorId, profileId, toProfile); } catch (eCarcass) {
        log('/carcass threw:', eCarcass);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      Built dungeons (the Server Mechanics package's dungeons, 14 Dec 2026).
      /dungeons alone opens the dungeon panel; its buttons send the rest.
      The dungeons block answers it, after the start poses block.
    */
    if (word === '/dungeons') {
      var built = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodDungeons;
      if (!built) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { built.command(parts, actorId, profileId, toProfile); } catch (eBuilt) {
        log('/dungeons threw:', eBuilt);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      The embassy roll and the remnant roll (#1390). Staff commands: an admin
      writes both, and nobody else is told to type them. The embassy and
      remnant block, after the property block, answers.
    */
    if (word === '/embassy' || word === '/remnant') {
      var accord = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodEmbassy;
      if (!accord) { toProfile(profileId, 'That is not running on this server.'); return true; }
      try { accord.command(word, parts, actorId, profileId, toProfile, cmd); } catch (eAccord) {
        log(word + ' threw:', eAccord);
        toProfile(profileId, 'That did not work. Tell staff with /helpme.');
      }
      return true;
    }

    /*
      ------------------------------------------- friends, parties and mutes

      Patrick, 22 September: "when you look at someone, you are prompted to
      press buttons: one for friend, one for trade, and one for mute... I just
      want to press a key while looking at them."

      EVERY ONE OF THESE TAKES A FORM ID OR A NAME, and the form id is the one
      that matters. A key press while looking at somebody sends the hex form
      id of whatever is under the crosshair, which is exact. A typed name
      still answers, and it refuses an ambiguous one rather than guessing
      which Bjorn was meant.

      NOBODY IS TOLD TO TYPE /friend, /trade, /mute, /hidename, /yes and /no
      (#1628; Patrick, 4 October: "no more commands for things [people] do").
      Y, H and L on the look prompt, the P panel's Near you, Friends and
      Muted and hidden lists, the trade window and the prompt's Accept and
      Refuse send them, so they are in WORDS and not in PLAYER_WORDS.
    */
    if (word === '/merchant') {
      // The generic NPC press is also a fallback when the client's driver
      // base table is unavailable or the driver appearance has changed.
      if (actorId && parts.length === 3 && String(parts[1]).toLowerCase() === 'e' && /^[0-9a-f]+$/i.test(String(parts[2]))) {
        var target = parseInt(parts[2], 16) >>> 0, driverBase = '';
        try { driverBase = mp.get(target, 'baseDesc'); } catch (e) { log('NPC press target could not be read:', String(e)); }
        var drivers = globalThis.__thornswoodCarriages;
        if (drivers && drivers.activate && drivers.activate(actorId, target, driverBase, function(line) { toProfile(profileId, line); }, 'command')) return true;
      }
      /*
        E on a person is also the first errand's Cook (#3166), whether or not
        trading is running: the first steps block answers the Cook's words
        for the one Cook of their errand, in reach, and nothing for anybody else.
      */
      /*
        E on a stray in a den or on a pet (#8109): the pets block opens its
        panel, or says whose pet it is, and nothing else answers that press.
      */
      var petsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodPets;
      if (actorId && petsApi && petsApi.pressed && String(parts[1] || '').toLowerCase() === 'e') {
        var petPressed = false;
        try { petPressed = petsApi.pressed(actorId, parseInt(String(parts[2] || ''), 16) || 0); }
        catch (ePets) { log('pets threw at a press on', parts[2], ':', ePets); }
        if (petPressed) { return true; }
      }
      var stepsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodFirstSteps;
      if (actorId && stepsApi && stepsApi.spoke && String(parts[1] || '').toLowerCase() === 'e') {
        var cookLine = null;
        try { cookLine = stepsApi.spoke(actorId, parseInt(String(parts[2] || ''), 16) || 0); }
        catch (eSteps) { log('first steps threw at a press on', parts[2], ':', eSteps); }
        if (cookLine) { toProfile(profileId, cookLine); }
      }
      var merchants = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodMerchantTrade;
      if (!merchants) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var merchantAnswer = merchants.command({ actorId: actorId, profileId: profileId, parts: parts });
      if (merchantAnswer && merchantAnswer.view && merchants.push) {
        try { merchants.push(actorId, merchantAnswer.view); } catch (eMerchant) { }
      }
      if (merchantAnswer && merchantAnswer.text) { toProfile(profileId, merchantAnswer.text); }
      return true;
    }

    if (word === '/ship') {
      var shipsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodTradeShips;
      if (!shipsApi || !shipsApi.command) { toProfile(profileId, 'Trade ships are not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var shipSaid = shipsApi.command(parts, actorId, profileId, cmd);
      if (shipSaid) { toProfile(profileId, shipSaid); }
      return true;
    }

    if (word === '/stall') {
      var stallsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodStalls;
      if (!stallsApi || !stallsApi.command) { toProfile(profileId, 'Market stalls are not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var stallSaid = stallsApi.command(parts, actorId, profileId, cmd);
      if (stallSaid) { toProfile(profileId, stallSaid); }
      return true;
    }

    // The lock key at a water whose line offers a fish trap (#4655): set one
    // or take it up. Never typed. The scripted activators block answers it.
    if (word === '/trap') {
      var trapsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodTraps;
      if (!trapsApi || !trapsApi.command) { toProfile(profileId, 'Fish traps are not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var trapSaid = trapsApi.command(parts, actorId);
      if (trapSaid) { toProfile(profileId, trapSaid); }
      return true;
    }

    /*
      Fishing (fishing.ts): /fishing is the catch game's page and the rod's
      plugin, never typed. /fishingspot places, takes away and lists the spots,
      for staff.
    */
    if (word === '/fishing') {
      var fishingApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodFishing;
      if (!fishingApi) { toProfile(profileId, 'Fishing is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var fishingSaid = fishingApi.command(parts, actorId);
      if (fishingSaid) { toProfile(profileId, fishingSaid); }
      return true;
    }
    if (word === '/fishingspot') {
      var spotsG = typeof globalThis !== 'undefined' ? globalThis : this, spotRoles = spotsG.__thornswoodCommandRoles;
      var spotStaff = spotsG.__thornswoodStaffPermissions ? spotsG.__thornswoodStaffPermissions.allows(profileId, 'world', 'staff')
        : !!(spotRoles && spotRoles.staff && spotRoles.staff(profileId));
      if (!spotStaff) { toProfile(profileId, 'Fishing spots are placed by staff.'); return true; }
      if (!spotsG.__thornswoodFishingSpots) { toProfile(profileId, 'Fishing is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      spotsG.__thornswoodFishingSpots.command(parts, actorId).forEach(function (line) { toProfile(profileId, line); });
      return true;
    }

    if (word === '/cart') {
      var cartsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodTradeCarts;
      if (!cartsApi || !cartsApi.command) { toProfile(profileId, 'Trade carts are not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var cartSaid = cartsApi.command(parts, actorId, profileId);
      if (cartSaid) { toProfile(profileId, cartSaid); }
      return true;
    }

    if (word === '/book') {
      var booksApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBooks;
      if (!booksApi) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var bookAnswer = booksApi.command({ actorId: actorId, profileId: profileId, parts: parts });
      if (bookAnswer) { toProfile(profileId, bookAnswer); }
      return true;
    }

    // K's Contracts section sends these, never typed (#4561): the contracts block.
    if (word === '/contract') {
      var contractsApi = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodContracts;
      if (!contractsApi) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var contractAnswer = contractsApi.command({ actorId: actorId, profileId: profileId, parts: parts,
                                                 text: String(cmd.text || ''), toProfile: toProfile });
      if (contractAnswer) { toProfile(profileId, contractAnswer); }
      return true;
    }

    if (word === '/friend' || word === '/party' || word === '/mute' ||
        word === '/hidename' || word === '/trade' || word === '/journal' ||
        word === '/captions' || word === '/yes' || word === '/no' || word === '/request-answer-v1') {
      var soc = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
      if (!soc) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
      var mine = soc.profileOf(actorId);
      var rest = parts.slice(1).join(' ').trim();

      // An unqualified answer takes the newest offer. A prompt supplies its
      // own ID and an expired or repeated answer cannot take another offer.
      if (word === '/yes' || word === '/no' || word === '/request-answer-v1') {
        var exact = word === '/request-answer-v1';
        var answer = exact ? /^(yes|no) ([a-f0-9]{32})$/.exec(rest) : null;
        if ((exact && !answer) || (!exact && rest)) {
          toProfile(profileId, 'That request is invalid.');
          return true;
        }
        var o = soc.takeOffer(mine, answer ? answer[2] : '');
        if (!o) {
          toProfile(profileId, exact ? 'That request has gone.' : 'Nobody has asked you anything.');
          if (exact) { soc.push(actorId); }
          return true;
        }
        soc.push(actorId);
        var themActor = soc.actorForProfile(o.from);
        if (word === '/no' || (answer && answer[1] === 'no')) {
          if (o.kind === 'book') {
            var booksNo = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBooks;
            if (booksNo) { booksNo.decline(mine); }
          }
          toProfile(profileId, 'You turned ' + o.fromName + ' down.');
          // A book's owner asked by name, so the book's answers say it (#7476).
          if (themActor) {
            say(themActor, (o.kind === 'book' ? soc.nameOfPerson(actorId) : soc.nameInLine(themActor, actorId, true)) + ' said no.');
          }
          return true;
        }
        /* A book invite stands for 45 seconds even if the person who asked
           has walked off. The book is the group's, not theirs. */
        if (o.kind === 'book') {
          var booksYes = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBooks;
          if (!booksYes) { toProfile(profileId, 'That is not running on this server.'); return true; }
          var joinedBook = booksYes.accept(mine, soc.nameOfPerson(actorId));
          toProfile(profileId, (joinedBook && joinedBook.text) || 'That offer has gone.');
          if (joinedBook && joinedBook.ok && themActor) {
            say(themActor, soc.nameOfPerson(actorId) + ' joined your book.');
          }
          soc.push(actorId);
          return true;
        }
        if (!themActor) { toProfile(profileId, o.fromName + ' has gone.'); return true; }
        if (soc.blockedBetween(actorId, themActor)) { toProfile(profileId, 'That person is not accepting your requests.'); return true; }
        if (o.kind === 'friend') {
          /* BOTH SIDES, because a friends list with one name in it is a
             follower list. Somebody who said yes is a friend of the person
             who asked and the other way round, and unfriending is one sided
             on purpose: you can drop somebody without telling them. */
          /* Both or neither (#5428): befriend checks both lists before it
             writes either, so a full list refuses the accept rather than
             leaving the name on one side only. */
          var befriended = soc.befriend(actorId, themActor);
          if (befriended) {
            toProfile(profileId, befriended.mine);
            say(themActor, befriended.theirs);
            soc.push(actorId);
            soc.push(themActor);
            return true;
          }
          toProfile(profileId, 'You and ' + o.fromName + ' are friends.');
          say(themActor, soc.nameOfPerson(actorId) + ' accepted. You are friends.');
        } else if (o.kind === 'party') {
          var joined = soc.joinParty(o.from, mine);
          if (joined) { toProfile(profileId, joined); return true; }
          toProfile(profileId, 'You joined ' + o.fromName + "'s party.");
          say(themActor, soc.nameInLine(themActor, actorId, true) + ' joined your party.');
        } else if (o.kind === 'trade') {
          var tr = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodTrade;
          if (!tr || !tr.begin) { toProfile(profileId, 'Trading is not running on this server.'); return true; }
          var started = tr.begin(themActor, actorId);
          if (started) { toProfile(profileId, started); return true; }
        } else if (o.kind === 'dye') {
          /* Somebody offered to dye this person's hair (#2675). The hair dye
             block checks it all again and makes the one write. */
          var hdYes = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodHairDye;
          if (!hdYes || !hdYes.accept) { toProfile(profileId, 'Hair dye is not running on this server.'); return true; }
          var dyed = hdYes.accept(actorId, themActor, o);
          toProfile(profileId, dyed.them);
          if (dyed.dyer) { say(themActor, dyed.dyer); }
        } else if (o.kind === 'ritual') {
          // A mage asks this one into a ritual (#10548): rituals.ts checks it all again.
          var ritualSaid = globalThis.__thornswoodRituals.accept(actorId, themActor, o.about);
          if (ritualSaid) { toProfile(profileId, ritualSaid); }
        } else if (o.kind === 'apprentice') {
          /* A Master offered to take this person on (#1388). The character
             block holds the record, so it checks again and writes both. */
          var chAp = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodCharacter;
          if (!chAp || !chAp.acceptApprentice) { toProfile(profileId, 'That is not running on this server.'); return true; }
          var tookOn = chAp.acceptApprentice(actorId, themActor, o);
          toProfile(profileId, tookOn.learner);
          if (tookOn.master) { say(themActor, tookOn.master); }
        } else if (o.kind === 'college') {
          /* The Archmage asked this person into the College (#10546). */
          var coYes = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodCollegeOffice;
          if (!coYes) { toProfile(profileId, 'That is not running on this server.'); return true; }
          var joinedCollege = coYes.accept(mine, o.from, soc.nameOfPerson(actorId));
          toProfile(profileId, joinedCollege.text);
          if (joinedCollege.ok) { say(themActor, soc.nameInLine(themActor, actorId, true) + ' joined the College.'); }
        } else if (o.kind === 'teach') {
          /* A mage offered to teach this person a spell (#10541). */
          var moYes = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodMagicForOthers;
          if (!moYes) { toProfile(profileId, 'That is not running on this server.'); return true; }
          var lesson = moYes.accept(actorId, themActor, o);
          toProfile(profileId, lesson.learner);
          if (lesson.teacher) { say(themActor, lesson.teacher); }
        }
        soc.push(actorId);
        if (themActor) { soc.push(themActor); }
        return true;
      }

      if (word === '/journal') {
        var jr = journalCommand(soc, actorId, profileId, parts, String(cmd.text || ''));
        if (jr) { toProfile(profileId, jr); }
        soc.push(actorId);
        return true;
      }

      /* /party with nothing after it is about your own party rather than
         about somebody else, so those two go first.

         Every /party line is sent by P on somebody (an ask with their form
         id) or by a button on the P panel (leave, disband, kick, lead, and an
         ask beside a friend). Nobody is told to type one (#1629). */
      // Opening or mounting a panel requests its owner's current view (#1275).
      if (word === '/party' && rest === 'refresh') {
        soc.push(actorId, true);
        return true;
      }
      if (word === '/party' && (rest === '' || rest === 'list')) {
        var pp = soc.partyOf(mine);
        if (!pp) { toProfile(profileId, 'You are not in a party. Look at somebody and press the party key to ask them.'); return true; }
        var names = [];
        for (var pi = 0; pi < pp.members.length; pi++) {
          var pa = soc.actorForProfile(pp.members[pi]);
          names.push(pa ? soc.nameSeenBy(actorId, pa) : 'somebody offline');
        }
        toProfile(profileId, 'Your party: ' + names.join(', ') +
                  '. ' + soc.partyNear(actorId) + ' of them here with you.');
        return true;
      }
      if (word === '/party' && rest === 'leave') {
        if (soc.leaveParty(mine)) { toProfile(profileId, 'You left the party.'); }
        else { toProfile(profileId, 'You are not in a party.'); }
        soc.push(actorId);
        return true;
      }
      if (word === '/party' && rest === 'disband') {
        var ended = soc.disbandParty(mine);
        toProfile(profileId, ended || 'The party is ended.');
        soc.push(actorId);
        return true;
      }
      if (word === '/party' && (rest.indexOf('kick ') === 0 || rest.indexOf('lead ') === 0)) {
        var handing = rest.indexOf('lead ') === 0;
        var whom = rest.slice(5).trim();
        var member = soc.partyMember(actorId, whom);
        if (!member.pid) { toProfile(profileId, member.why); return true; }
        var did = handing ? soc.leadParty(mine, member.pid) : soc.kickParty(mine, member.pid);
        toProfile(profileId, did || (handing ? 'They lead the party now.' : 'They left the party.'));
        soc.push(actorId);
        return true;
      }
      if (word === '/friend' && (rest === '' || rest === 'list')) {
        var sv = soc.view(actorId);
        if (!sv.friends.length) { toProfile(profileId, 'No friends yet. Look at somebody and press the friend key.'); return true; }
        var line = [];
        for (var fi = 0; fi < sv.friends.length; fi++) {
          line.push(sv.friends[fi].name + (sv.friends[fi].on ? '' : ' (away)'));
        }
        toProfile(profileId, 'Friends: ' + line.join(', '));
        return true;
      }
      if (word === '/mute' && (rest === '' || rest === 'list')) {
        var sm = soc.stateOf(actorId);
        var mn = [];
        var tn = [];
        for (var mk in sm.muted) {
          if (!Object.prototype.hasOwnProperty.call(sm.muted, mk)) { continue; }
          mn.push(typeof sm.muted[mk] === 'string' ? sm.muted[mk] : mk);
        }
        for (var tk in (sm.textOff || {})) {
          if (!Object.prototype.hasOwnProperty.call(sm.textOff, tk)) { continue; }
          tn.push(typeof sm.textOff[tk] === 'string' ? sm.textOff[tk] : tk);
        }
        toProfile(profileId, (mn.length ? ('Muted: ' + mn.join(', ') + '. ') : 'You have nobody muted. ') +
                  (tn.length ? ('Text off: ' + tn.join(', ') + '.') : 'Nobody\'s text is off.'));
        return true;
      }
      if (word === '/mute' && rest.indexOf('text ') === 0) {
        var textWho = soc.resolveKnown(actorId, rest.slice(5).trim());
        if (!textWho.pid) { toProfile(profileId, textWho.why); return true; }
        var textOn = soc.toggleText(actorId, textWho.pid, textWho.name);
        toProfile(profileId, textOn ? ('You will not read ' + textWho.name + '.')
                                    : ('You will read ' + textWho.name + ' again.'));
        soc.push(actorId);
        return true;
      }
      if (word === '/hidename' && (rest === '' || rest === 'list')) {
        var hn = soc.stateOf(actorId);
        var nn = [];
        for (var nk in (hn.namesOff || {})) {
          if (!Object.prototype.hasOwnProperty.call(hn.namesOff, nk)) { continue; }
          nn.push(typeof hn.namesOff[nk] === 'string' ? hn.namesOff[nk] : nk);
        }
        toProfile(profileId, (hn.namesAll ? 'Every name is hidden. ' : '') +
                  (nn.length ? ('Names hidden: ' + nn.join(', ') + '.') : 'No single name is hidden.'));
        return true;
      }
      if (word === '/hidename' && rest === 'all') {
        var allOn = soc.toggleNamesAll(actorId);
        toProfile(profileId, allOn ? 'Every name above a head is hidden.' : 'Names above heads are shown again.');
        soc.push(actorId);
        return true;
      }
      if (word === '/hidename') {
        var nameWho = soc.resolveKnown(actorId, rest);
        if (!nameWho.pid) { toProfile(profileId, nameWho.why); return true; }
        var nameOn = soc.toggleName(actorId, nameWho.pid, nameWho.name);
        toProfile(profileId, nameOn ? ('You will not see ' + nameWho.name + '\'s name.')
                                    : ('You will see ' + nameWho.name + '\'s name again.'));
        soc.push(actorId);
        return true;
      }
      /*
        P's two Voice as words switches (#7845): /captions share on|off is
        "Show my voice as words", /captions see on|off is "See other
        people's words". Sent by the P panel's buttons with the state they
        show, never typed; see setCaptions in the social block.
      */
      if (word === '/captions') {
        var capM = /^(share|see) (on|off)$/.exec(rest);
        if (!capM) { toProfile(profileId, 'Use the switches on Voice, on Settings in the Esc menu.'); return true; }
        var capOn = soc.setCaptions(actorId, capM[1], capM[2] === 'on');
        toProfile(profileId, capM[1] === 'share'
          ? (capOn ? 'Your voice shows as words above your head to people who can hear you.'
                   : 'Your voice no longer shows as words.')
          : (capOn ? 'You see other people\'s voices as words above their heads.'
                   : 'You no longer see other people\'s voices as words.'));
        soc.push(actorId);
        return true;
      }
      /*
        A VOICE MUTE TAKES THE SAME PEOPLE AS TEXT AND A NAME (#1628): a
        friend, somebody standing here, or somebody already on your muted
        list, online or not. It is kept on the character the same as those
        two, and the P panel's Muted and hidden list has to be able to unmute
        somebody who has logged off.

        NO OFFER AND NO TELLING THEM. A mute is a decision about your own
        ears; asking permission to stop listening would be absurd, and
        telling somebody they have been muted turns it into an argument.
      */
      if (word === '/mute') {
        var blockCommand = /^(block|unblock) ([1-9][0-9]*)$/.exec(rest);
        if (blockCommand) {
          var blockPid = Number(blockCommand[2]);
          var blockResult = Number.isSafeInteger(blockPid) && soc.setBlocked(actorId, blockPid,
            soc.resolveKnown(actorId, String(blockPid)).name, blockCommand[1] === 'block');
          toProfile(profileId, blockResult ? (blockCommand[1] === 'block' ? 'Character blocked.' : 'Character unblocked.') :
            'Could not change the block.');
          soc.push(actorId); return true;
        }
        // Mute all strangers on Online in the Esc menu: the state its button names.
        var strangers = /^strangers (on|off)$/.exec(rest);
        if (strangers) {
          toProfile(profileId, soc.setStrangersOff(actorId, strangers[1] === 'on') ? 'Strangers muted.' : 'Strangers unmuted.');
          soc.push(actorId); return true;
        }
        var muteWho = soc.resolveKnown(actorId, rest);
        if (!muteWho.pid) { toProfile(profileId, muteWho.why); return true; }
        var on = soc.toggleMute(actorId, muteWho.pid, muteWho.name);
        toProfile(profileId, on ? ('You muted ' + muteWho.name + '.') : ('You unmuted ' + muteWho.name + '.'));
        soc.push(actorId);
        return true;
      }

      /* Remove beside a friend on P sends their profile id (#1695), which is
         exact whatever name they are on now. The list keeps the name they had
         the day you became friends, so the name the row shows is not it. */
      if (word === '/friend' && /^remove [1-9][0-9]*$/.test(rest)) {
        var gonePid = Number(rest.slice(7));
        var sfp = soc.stateOf(actorId);
        if (!sfp.friends[gonePid]) { toProfile(profileId, 'They are not on your friends list.'); return true; }
        var goneActor = soc.actorForProfile(gonePid);
        var goneName = goneActor ? soc.nameOfPerson(goneActor) : String(sfp.friends[gonePid].name || 'That friend');
        soc.dropFriend(actorId, gonePid);
        toProfile(profileId, goneName + ' is no longer on your list.');
        soc.push(actorId);
        return true;
      }

      /* Taking somebody off a list does not need them to be standing there. */
      if (word === '/friend' && rest.indexOf('remove ') === 0) {
        var gone = rest.slice(7).trim().toLowerCase();
        var sf = soc.stateOf(actorId);
        var dropped = '';
        for (var fk in sf.friends) {
          if (!Object.prototype.hasOwnProperty.call(sf.friends, fk)) { continue; }
          var fname = String((sf.friends[fk] && sf.friends[fk].name) || '');
          if (fname.toLowerCase() === gone || fname.toLowerCase().indexOf(gone) === 0) {
            soc.dropFriend(actorId, Number(fk));
            dropped = fname;
            break;
          }
        }
        toProfile(profileId, dropped ? (dropped + ' is no longer on your list.') : 'Nobody on your list by that name.');
        soc.push(actorId);
        return true;
      }

      /*
        A trade that is already open takes verbs rather than a name.

        add, remove, gold, agree and cancel, and the panel sends exactly the
        same lines. Agree names a version with a verb older servers never
        interpret as an approval.
      */
      if (word === '/trade') {
        var tr2 = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodTrade;
        if (!tr2) { toProfile(profileId, 'Trading is not running on this server.'); return true; }
        var verb = String(parts[1] || '').toLowerCase();
        if (verb === 'refresh' || verb === 'ok') {
          tr2.refresh(actorId);
          if (verb === 'ok') {
            toProfile(profileId, 'The trade window is out of date. Close the game, let the launcher update, then rejoin before trading.');
          }
          return true;
        }
        // Close on the window of a trade staff are watching.
        if (verb === 'unwatch') { tr2.unwatch(actorId); return true; }
        var live = tr2.tradeOf(actorId);
        if (live || verb === 'cancel' || verb === 'agree' || verb === 'add' ||
            verb === 'remove' || verb === 'gold' || verb === 'pack' || verb === 'sale') {
          if (!live) { toProfile(profileId, 'You are not trading.'); return true; }
          var out = '';
          if (verb === 'cancel') { out = tr2.cancel(actorId); }
          else if (verb === 'agree') { out = tr2.confirm(actorId, parts.length === 3 ? parts[2] : undefined); }
          else if (verb === 'gold') { out = tr2.gold(actorId, parts[2]); }
          // The panel's Buy for the company (#1393). Never typed.
          else if (verb === 'sale') { out = tr2.sale(actorId); }
          else if (verb === 'remove') {
            var rbits = parts.slice(2);
            var rn = 0;
            if (rbits.length > 1 && /^[0-9]+$/.test(rbits[rbits.length - 1])) {
              rn = Number(rbits.pop());
            }
            out = tr2.remove(actorId, rbits.join(' '), rn);
          }
          else if (verb === 'add') {
            /* The count is the last word when it is a number, the same rule
               /give uses, so "add iron ore 2" and "add iron ore" both work. */
            var bits = parts.slice(2);
            var n = 1;
            if (bits.length > 1 && /^[0-9]+$/.test(bits[bits.length - 1])) {
              n = Number(bits.pop());
            }
            out = tr2.add(actorId, bits.join(' '), n);
          } else {
            /* Not a verb the trade window sends, while a trade stands: H on
               somebody, or Trade on the P panel (#1628). One trade at a time,
               so no new one, and this one's window is sent again, which opens
               it if it had been closed. Its buttons are the way out; nobody
               is told to type the verbs. */
            tr2.refresh(actorId);
            out = 'You are already in a trade. Its window is open again.';
          }
          if (out) { toProfile(profileId, out); }
          return true;
        }
      }

      /* Ask to party beside a friend on P sends their profile id (#1695):
         whoever that friend is playing now, never a name. */
      var restPid = Number(rest);
      var found = (word === '/party' && String(restPid) === rest && restPid > 0)
        ? soc.friendNow(actorId, restPid) : soc.findPerson(rest);
      if (!found.actorId) { toProfile(profileId, found.why); return true; }
      var them = found.actorId;
      if (them === actorId) { toProfile(profileId, 'That is you.'); return true; }
      var theirPid = soc.profileOf(them);
      // As you know them: Stranger until they are your friend (#7476).
      var theirName = soc.nameSeenBy(actorId, them);

      // Not a friend in a disguise (#10549): they are asked like any stranger,
      // or the ask would take them off the list and give them away.
      if (word === '/friend' && soc.isFriend(actorId, theirPid) && soc.knowsName(actorId, them)) {
        soc.dropFriend(actorId, theirPid);
        toProfile(profileId, theirName + ' is no longer on your list.');
        soc.push(actorId);
        return true;
      }

      /* Somebody already in your party is not asked again. P draws "Party
         menu" over them rather than an ask, and this is the server's own
         check of the same thing, for an ask that left as they joined. */
      var askerParty = word === '/party' ? soc.partyOf(mine) : null;
      if (askerParty && askerParty.members.indexOf(theirPid) !== -1) {
        toProfile(profileId, soc.nameInLine(actorId, them, true) + ' is already in your party.');
        return true;
      }

      var kind = word === '/friend' ? 'friend' : (word === '/party' ? 'party' : 'trade');
      var refused = soc.offer(kind, actorId, them);
      if (refused) { toProfile(profileId, refused); return true; }
      var asked = kind === 'friend' ? 'wants to be friends'
                : (kind === 'party' ? 'is asking you to join their party'
                                    : 'is offering to trade');
      /* A friend request is them introducing themselves, so it says their
         name; a party invite or a trade offer from somebody you do not know
         says a stranger (#7476, Patrick 29 Nov). */
      var asker = kind === 'friend' ? soc.nameOfPerson(actorId) : soc.nameInLine(them, actorId, true);
      say(them, asker + ' ' + asked + '. Accept or refuse on the prompt.');
      notify(them, asker + ' ' + asked);
      toProfile(profileId, 'Asked ' + soc.nameInLine(actorId, them, false) + '. They have ' +
                Math.round(soc.SOCIAL.offerFor / 1000) + ' seconds.');
      soc.push(actorId);
      soc.push(them);
      return true;
    }

    // A warrior's maneuvers (#1386), as the maneuver panel sends them; nobody
    // is told to type it. See the maneuvers block, after the character
    // block, for what each one does and what the server cannot.
    if (word === '/maneuver') {
      var mvs = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodManeuvers;
      if (!mvs || !mvs.use) {
        toProfile(profileId, 'Maneuvers are not running on this server right now. Tell staff with /helpme.');
        return true;
      }
      if (!needCharacter()) { return true; }
      toProfile(profileId, mvs.use(actorId, parts[1], parts[2]));
      return true;
    }

    // The wheel's slots are the character's (the emote slots block). Said
    // back only when it was not kept: the wheel shows it otherwise.
    if (word === '/emoteslot') {
      var wheelSlots = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodEmoteSlots;
      if (!needCharacter()) { return true; }
      if (!wheelSlots || !wheelSlots.put(actorId, parts[1], parts.slice(2).join(' '))) {
        toProfile(profileId, 'That slot was not kept.');
      }
      return true;
    }

    /*
      WHERE SOMEBODY IS RESTING, AND NOTHING ELSE (#1631). /rest is the
      plugin's line when somebody sits down, lies down or gets up. /eat,
      /drink and /bard are gone: eating or drinking the item is a meal
      (mp.onEatItem), and the bard is somebody the server sees playing
      (bardSeen, in the needs block). Typed, they get the answer every
      unknown word gets.
      /needs went with them and came back on its own (#2267), above.
    */
    if (word === '/rest') {
      var needs = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodNeeds;
      if (!needs) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!needCharacter()) { return true; }
      var where = String(parts[1] || '').toLowerCase();
      var beds = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodBeds;
      if (where === 'up' || where === 'stop') {
        needs.settle(actorId);
        if (beds && beds.off) { beds.off(actorId); }
        needs.resting(actorId, '');
        return true;
      }
      /*
        WHAT WAS PRESSED, NEVER THE WORD (#1392, #1607, #1603). The plugin
        says /rest bed when somebody lies down and /rest sit when they sit,
        and the beds in the property block answer by the furniture the server
        saw them press and whether they are still at it: a seat, a seat by a
        fire, a bed by whose it is. Nobody types this, and help never names
        it. See "beds" in the property block.
      */
      if (!beds || !beds.rest) {
        toProfile(profileId, 'Beds are not running on this server right now. Tell staff with /helpme.');
        return true;
      }
      var restSaid = beds.rest(actorId, Number(profileId) || 0);
      if (restSaid) { toProfile(profileId, restSaid); }
      return true;
    }

    /*
      THE NEEDS BARS AS TEXT (#2267). Typed, by somebody who hid the bars on
      Settings in the game, or anybody else: Patrick's exception to
      "buttons, not commands" on 11 Oct, because it is another view of the
      bars and the Body page in the Esc menu rather than something done in the world.
      /need is the same. It reads and says; it changes nothing. See textView
      in the needs block.
    */
    if (word === '/needs' || word === '/need') {
      var needsSaid = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodNeeds;
      if (!needsSaid || !needsSaid.textView) { toProfile(profileId, 'That is not running on this server.'); return true; }
      if (!needCharacter()) { return true; }
      toProfile(profileId, needsSaid.textView(actorId));
      return true;
    }

    /*
      The game found a map marker (#9059). Not something anybody types, and
      kept out of PLAYER_WORDS: the map markers block keeps it only when the
      character stands by that marker now. It answers nothing, because the
      game has already shown the marker.
    */
    /*
      Favourites marked or taken off in a menu (#9059). Not something anybody
      types, and kept out of PLAYER_WORDS: the favourites block keeps a mark
      only on what the character could mark. It answers nothing, because the
      game has already shown the change.
    */
    if (word === '/favs') {
      var fv = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodFavourites;
      if (fv && fv.changed && actorId) {
        try { fv.changed(actorId, parts.slice(1)); } catch (e) { log('/favs could not be judged:', e); }
      }
      return true;
    }
    if (word === '/mapfound') {
      var mm = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodMapMarkers;
      if (mm && mm.found && actorId) {
        try { mm.found(actorId, String(parts[1] || '')); } catch (e) { log('/mapfound could not be judged:', e); }
      }
      return true;
    }

    if (word === '/chopped') {
      var swung = choppedSwing(actorId);
      if (swung && swung !== ALLOW) {
        notify(actorId, swung);
        say(actorId, swung);
      }
      return true;
    }

    // The client's load order, a line of it at a time. Not a human command:
    // it answers nothing until the whole list is in, and then only when it
    // differs from the server's. See the load order refusal block.
    if (word === '/loadorder' || word === '/loadorderlight') {
      try {
        var lo = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodLoadOrder;
        if (lo && lo.take) {
          lo.take(profileId, parts, actorId, function (text) { toProfile(profileId, text); });
        }
      } catch (eLo) { log('/loadorder failed:', eLo); }
      return;
    }

    if (word === '/where') {
      // A dev's and a tester's tool, refused to everybody else the way
      // /give and /spawn are (#1633).
      if (g.__thornswoodStaffPermissions ? !g.__thornswoodStaffPermissions.allows(profileId,g.__thornswoodStaffPermissions.forCommand(word,parts),'playtester') : !isPlaytester(profileId)) {
        refuseTool(cmd, profileId, word, word + ' is not yours to run. Ask Patrick to add profile ' + profileId + '.');
        return;
      }
      if (!needCharacter()) { return; }
      var pos = [0, 0, 0], ang = [0, 0, 0], cell = '';
      try {
        pos = mp.get(actorId, 'pos') || [0, 0, 0];
        ang = mp.get(actorId, 'angle') || [0, 0, 0];
        cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      } catch (e) { }
      toProfile(profileId,
        cell + '  pos ' + round1(pos[0]) + ', ' + round1(pos[1]) + ', ' + round1(pos[2]) +
        '  facing ' + round1(ang[2]));
      log('command: /where', actorId.toString(16), cell,
          round1(pos[0]), round1(pos[1]), round1(pos[2]), round1(ang[2]));
      return;
    }

    /*
      Staff: /kick, /freeze, /unfreeze, /bring, /goto <person>, /silence,
      /unsilence, /warn, /spawnat, and /give, /spawn and /tp aimed at a
      person (#412). The staff block at the end of this file does the work
      and says whether it took the line; it reuses /give's, /spawn's and
      /tp's lookups, handed over here. A /give, /spawn, /tp or /goto that
      names no person goes on to the branches below, and /roll from somebody
      staff silenced stops here. Their /ooc never arrives: the voice service
      says it, and holds it back from them itself (#4238).
    */
    var commandTools = g.__thornswoodCommandTools;
    if (commandTools && commandTools.command(cmd, word, parts, profileId, actorId)) { return; }
    var staffCmd = g.__thornswoodStaff;
    if (staffCmd) {
      try {
        if (staffCmd.command(cmd, word, parts, profileId, actorId, isStaff,
                             { findThing: findThing, searchThings:searchThings, findBeast: findBeast,
                               byFormId: byFormId, findPlace: findPlace,
                               beastName: beastName })) { return; }
      } catch (eStaff) { log('staff command failed:', eStaff); }
    }

    if (word === '/p') {
      if (!needCharacter()) { return; }
      var partyChat = g.__thornswoodSocial;
      var party = partyChat && partyChat.partyOf(profileId);
      if (cmd.proven !== true) return;
      if (!staffCmd || staffCmd.silencedFor(profileId)) {
        toProfile(profileId, 'Party chat is unavailable right now.'); return;
      }
      if (!party || party.members.indexOf(profileId) === -1) {
        toProfile(profileId, 'You are not in a party.'); return;
      }
      var partyWords = String(cmd.text || '').replace(/^\s*\/p(?:\s+|$)/i, '')
        .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!partyWords) { toProfile(profileId, '/p and what to say.'); return; }
      party.members.forEach(function (reader) {
        var readerActor = partyChat.actorForProfile(reader);
        if (!readerActor) return;
        var record = partyChat.read(readerActor);
        if (reader !== profileId && (!record || (record.textOff && record.textOff[profileId]))) return;
        toProfile(reader, partyChat.nameSeenBy(readerActor, actorId) + ': ' + partyWords, 'party');
      });
      return;
    }

    /*
      A line to their own faction or business (Patrick, R68), as /p is to the
      party. The office block picks the group, keeps the line and sends it to
      everybody who may read it; what comes back is only why it did not go.
    */
    if (word === '/f' || word === '/b') {
      if (!needCharacter()) { return; }
      if (cmd.proven !== true) return;
      var office = g.__thornswoodOffice;
      if (!office || !staffCmd || staffCmd.silencedFor(profileId)) {
        toProfile(profileId, 'Group chat is unavailable right now.'); return;
      }
      var groupWhy = office.sayTo(actorId, profileId, word === '/f' ? 'faction' : 'business',
        String(cmd.text || '').replace(/^\s*\/[fb](?:\s+|$)/i, '')
          .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\ufeff]/g, ' '));
      if (groupWhy) { toProfile(profileId, groupWhy); }
      return;
    }

    if (word === '/tp' || word === '/goto') {
      /*
        Admin only, because the profile id this arrives under is a claim and
        not a fact.

        The chat page joins the voice socket with whatever profile id is in the
        settings file on that machine, the voice service queues the line under
        it, and handle() takes it at its word. So anybody who opens a socket to
        the voice port with somebody else's id could move that person's
        character across Skyrim. It stays until a login hands out a token the
        page has to present.
      */
      if (g.__thornswoodStaffPermissions ? !g.__thornswoodStaffPermissions.allows(profileId,g.__thornswoodStaffPermissions.forCommand(word,parts),'playtester') : !isPlaytester(profileId)) {
        /*
          Which list they are not on, because "not yours to run" told nobody
          anything and the answer was always the same whoever asked.

          And whether there is a list at all, because on 19 and 20 September
          there was not: no door.json, so no roster, and none of the three
          written lists set either. Every tier answered no to everybody and the
          refusal read as a decision about that person. A refusal from a server
          that has nothing to check against should say so, or the next person
          to hit this spends the evening looking at their own Discord roles.
        */
        var src = 'none';
        try {
          var g3 = (typeof globalThis !== 'undefined') ? globalThis : this;
          if (typeof g3.__thornswoodRoleSource === 'function') { src = g3.__thornswoodRoleSource(); }
        } catch (e) { }
        var written = rolelist('thornswoodDevs').length + rolelist('thornswoodPlaytesters').length;

        if (src === 'none' && !written) {
          refuseTool(cmd, profileId, word,
            'This server has no playtester list to check, so /tp refuses everybody. ' +
            'That is a server fault rather than anything about you: the list of who may ' +
            'use it never reached the server. Profile ' + profileId + '.');
          log('/tp refused profile ' + profileId + ' and there is NO ROLE SOURCE AT ALL: ' +
              'no door.json roster and no written lists in server-settings.json');
          return;
        }
        refuseTool(cmd, profileId, word,
          'You are not on the playtester or dev list, so /tp is not yours to run. ' +
          'Ask Patrick to add profile ' + profileId + '.');
        log('/tp refused profile ' + profileId + ' (roster: ' + src + ', written: ' + written + ')');
        return;
      }
      var staffLogTp = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodStaff;
      if (staffLogTp && typeof staffLogTp.unproven === 'function') {
        var unpTp = staffLogTp.unproven(cmd, profileId);
        if (unpTp) { toProfile(profileId, unpTp); return; }
      }
      /*
        THE WHOLE REST OF THE LINE, because a place name has spaces in it.

        arg is only the first word, which was enough while there were nine
        towns and is not now: "The Bannered Mare" arrived as "the". Same shape
        as /pick spell, which takes the rest of the line for the same reason.
      */
      var wanted = parts.slice(1).join(' ').trim().toLowerCase();
      var table = places();
      if (!wanted) {
        toProfile(profileId, 'Where to: ' + Object.keys(table).sort().join(', ') +
                  ', or the name of any carriage stop, inn, keep, shop or house in the world. ' +
                  'Part of the name is enough.');
        return;
      }
      var found = findPlace(wanted, actorId, profileId);
      if (!found.where) {
        toProfile(profileId, found.why);
        return;
      }
      var where = found.where;
      // The listing above answers whether or not the sweep found anybody. The
      // move is the part that needs a character to move.
      if (!needCharacter()) { return; }
      if (staffLogTp && staffLogTp.state && staffLogTp.state.frozen[profileId]) {
        toProfile(profileId, 'Staff have you frozen in place, so you cannot teleport yourself. Ask another staff member to move or release you.');
        return;
      }
      // The dead for good stay in the Soul Cairn (#7475), the banished in their realm (#9812).
      var banishTp = globalThis.__thornswoodBanish;
      var boundTp = banishTp ? banishTp.refuseMove(profileId, where.desc) : '';
      if (boundTp) { toProfile(profileId, boundTp); return; }
      try {
        mp.set(actorId, 'locationalData', {
          cellOrWorldDesc: where.desc, pos: where.pos, rot: where.rot
        });
        var stuck = globalThis.__thornswoodStuck;
        if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
      } catch (e) {
        toProfile(profileId, 'That did not work: ' + e);
        return;
      }
      toProfile(profileId, 'Sent to ' + where.town + '.');
      log('command: /tp', actorId.toString(16), '->', wanted, '=', where.town, where.desc);
      return;
    }

    /*
      /restart is not a chat command any more.

      The profile id a command arrives under is a claim the page makes about
      itself, not something the server checked: the chat page joins the voice
      socket with whatever id is in the settings file on that machine, and
      handle() keyed isAdmin off that. So anybody who opened a socket to the
      voice port carrying an admin's profile id could take the server down.

      The file path is untouched and is how it is actually used: Ship.ps1 and
      Request-Restart.ps1 drop restart.json over ssh, checkRequest below picks
      it up, and the same countdown runs. That path needs the box, not a
      number anybody can type.

      It comes back as a chat command when a login hands each person a token
      the page has to present.
    */
    if (word === '/restart' || word === '/shutdown') {
      /*
        A SENTENCE, NOT A TOOL NAME. This used to answer "Use
        Request-Restart.ps1", which is a file on one machine that almost
        nobody typing /restart has, cannot run, and has never heard of. A
        message to a person names what that person can do; the tool name
        belongs in the log and in the comment above, where it is.
      */
      toProfile(profileId, 'Restarts are not run from chat. Ask whoever runs ' +
                           'the server and they will count everybody down first.');
      log('command:', word, 'from', profileId, 'refused: restarts come from the box');
      return;
    }

    /*
      ------------------------------------------------- /give and /spawn ---

      Patrick, 22 September: "we also need /give and /spwan commands so we can
      give and spawn any item /give iron ore or /give iron ore 2 or /spawn
      chicken /spawn cow 3".

      PLAYTESTER ONLY, and for the same reason /tp is. The profile id a
      command arrives under is a claim the page makes about itself, not
      something the server checked, so anybody who opened a socket to the
      voice port with somebody else's id could hand themselves anything in the
      game. It stays behind that gate until a login hands out a token.

      THE WHOLE LOAD ORDER. Patrick, 27 September: "/give is an admin/tester
      command I should be able /give any item I like and /span any npc I like
      not just animals but trolls, giants, skeletons, etc". So after the
      names this file's own tables give (ores, plants, crops, fish, what a body
      carries, the recipes), /give reads ADMIN_ITEMS, every named item, gold
      included, and /spawn reads ADMIN_ACTORS, every named actor. Both are
      generated by scripts/dev/Build-AdminNameTables.py. Anything with no name
      is reached by its form id: /spawn 23aba, /give 12eb7:Skyrim.esm.
    */
    if (word === '/give' || word === '/spawn') {
      if (g.__thornswoodStaffPermissions ? !g.__thornswoodStaffPermissions.allows(profileId,g.__thornswoodStaffPermissions.forCommand(word,parts),'playtester') : !isPlaytester(profileId)) {
        refuseTool(cmd, profileId, word, word + ' is not yours to run. Ask Patrick to add profile ' + profileId + '.');
        return;
      }
      var staffLogGive = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodStaff;
      if (staffLogGive && typeof staffLogGive.unproven === 'function') {
        var unpGive = staffLogGive.unproven(cmd, profileId);
        if (unpGive) { toProfile(profileId, unpGive); return; }
      }
      if (!needCharacter()) { return; }

      /*
        THE COUNT IS THE LAST WORD, AND ONLY IF IT IS A NUMBER.

        "/give iron ore 2" is two iron ore and "/give iron ore" is one, but
        "/spawn cow 3" and "/spawn horse" have to work the same way, and a
        name can end in a digit. So the last word is taken as a count only
        when it parses as one AND there is something left in front of it.
      */
      var words = parts.slice(1);
      /*
        KEEP, AS THE LAST WORD, MAKES A SPAWN PERMANENT (#2623). Djinn, 17
        October: a spawned creature is never permanent "unless we want to make
        it permanent". So "/spawn wolf 3" is temporary and "/spawn wolf 3
        keep" stays and comes back after it dies. Read before the count, so
        the count is still the last word once keep is off.
      */
      var keep = false;
      if (word === '/spawn' && words.length > 1 && String(words[words.length - 1]).toLowerCase() === 'keep') {
        keep = true;
        words = words.slice(0, words.length - 1);
        if (!mayKeepSpawn(profileId)) {
          toProfile(profileId, 'Only staff can keep a spawn. Leave keep off and it is temporary.');
          log('command: /spawn keep refused profile', profileId);
          return;
        }
      }
      var count = 1;
      if (words.length > 1) {
        var tail = Number(words[words.length - 1]);
        if (isFinite(tail) && tail > 0 && String(Math.floor(tail)) === words[words.length - 1]) {
          count = Math.floor(tail);
          words = words.slice(0, words.length - 1);
        }
      }
      var want = words.join(' ').trim().toLowerCase();
      if (!want) {
        toProfile(profileId, word === '/give'
          ? 'Give what? /give iron ore, or /give iron ore 5.'
          : 'Spawn what? /spawn troll, /spawn giant, or /spawn skeleton 3.');
        return;
      }
      // Forty creatures is plenty for a test and small enough that a typo is
      // not an afternoon of cleaning up after it. Items stack, so /give takes
      // up to a hundred thousand, which is a purse of gold or a crate of arrows.
      var most = (word === '/give') ? 100000 : 40;
      if (count > most) { count = most; }

      var hit = (word === '/give') ? findThing(want) : findBeast(want);
      if (!hit.desc) { hit = byFormId(want, word === '/spawn' ? 'actor' : 'item') || hit; }
      if (!hit.desc) { toProfile(profileId, hit.why); return; }

      if (word === '/give') {
        if (!addItem(actorId, hit.desc, count)) {
          toProfile(profileId, hit.name + ' is named in this server\'s tables but the ' +
                    'plugin that owns it is not in the load order, so there is nothing to hand you.');
          return;
        }
        toProfile(profileId, 'Given ' + count + ' ' + hit.name + '.');
        log('command: /give', actorId.toString(16), '->', count, hit.name, hit.desc);
        return;
      }

      // /spawn. A few steps in front of where they are standing and facing,
      // which is certainly somewhere real, and spread round them when there
      // are several, so three cows are three cows. placeActors (#959).
      var baseId = idOf(hit.desc);
      if (!baseId) {
        toProfile(profileId, hit.name + '\'s plugin is not in this load order.');
        return;
      }
      var at = null, inCell = '', facing = null;
      try {
        at = mp.get(actorId, 'pos');
        inCell = String(mp.get(actorId, 'worldOrCellDesc') || '');
        facing = mp.get(actorId, 'angle');
      } catch (e) { at = null; }
      if (!at || !inCell) {
        toProfile(profileId, 'The server cannot tell where you are standing.');
        return;
      }
      var put = placeActors(baseId, { desc: inCell, pos: at, rot: facing || [0, 0, 0] }, count, 150, true, keep);
      var made = put.made;
      if (!made) {
        log('/spawn failed on', hit.name + ':', put.why);
        toProfile(profileId, 'Nothing was spawned: ' + (put.why || 'the server would not place it') + '.');
        return;
      }
      toProfile(profileId, 'Spawned ' + made + ' ' + hit.name + (made < count ? ' of the ' + count + ' asked for: ' + put.why : '') + '.' +
        (keep ? ' Kept: it stays, and comes back after it dies.'
              : ' Temporary: when it dies its body lies the usual time, then it is gone, and a restart takes it too. Add keep to make one stay.'));
      log('command: /spawn', actorId.toString(16), '->', made, hit.name, hit.desc, keep ? 'kept' : 'temporary');
      return;
    }

    /*
      ------------------------------------------------------------- the dice

      THE WHOLE VALUE OF A DIE IS THAT NOBODY CHOSE THE NUMBER.

      /roll used to be rolled in thornswood-chat.js, on the roller's own
      machine, and sent as an ordinary chat line: the page turned "/roll 20"
      into the words "rolls 20: 17" and posted them. The comment there said it
      out loud and called it the right trade among five friends. It is not the
      right trade on a server where a steward settles a dispute by asking for
      a roll, because anybody who can open a console can type the sentence
      themselves and nobody can tell the difference.

      So the roll happens here. The page sends the SPEC and never a result,
      this rolls it, and what everybody sees is written by the server. There
      is no line a client can send that produces the same output, because the
      page's own /roll is gone rather than merely discouraged.

      Existing notation stays: the number is the number of sides, 6x3 is
      three of them, and a leading d is accepted. Count-d-sides notation,
      such as 3d6, names the same dice (#6476).

      HEARD BY THE SAME PEOPLE /ooc IS, and for the same reason: a roll is
      part of a conversation and belongs in the room it happened in. /ooc is
      said by the voice service and never reaches this server (#4238), so the
      same cell and ROLL_RANGE here are its reach written twice: a change to
      one is a change to voice/headlines.js too.
    */
    if (word === '/roll' || word === '/r') {
      if (!needCharacter()) { return; }
      var spec = parts.slice(1).join('').trim().toLowerCase().replace(/\s+/g, '');
      var notation = /^(\d+)d(\d+)$/.exec(spec);
      if (notation) { spec = notation[2] + 'x' + notation[1]; }
      spec = spec.replace(/(^|[x*])d/g, '$1');
      if (!spec) { spec = String(ROLL_DEFAULT_SIDES); }

      var rm = /^(\d+)(?:[x*](\d+))?$/.exec(spec);
      var rsides = rm ? parseInt(rm[1], 10) : 0;
      var rcount = (rm && rm[2]) ? parseInt(rm[2], 10) : 1;
      if (!rm || !isFinite(rsides) || rsides < 1 || rsides > ROLL_MAX_SIDES ||
          !isFinite(rcount) || rcount < 1 || rcount > ROLL_MAX_DICE) {
        toProfile(profileId,
          'The number is the sides: /roll 20, /roll 1000, or /roll 6x3 (also /roll 3d6) for three of them. ' +
          'Whole numbers, 1 to ' + ROLL_MAX_SIDES + ', up to ' + ROLL_MAX_DICE + ' dice.');
        return;
      }

      var rolls = [], total = 0;
      for (var ri = 0; ri < rcount; ri++) {
        var v = 1 + Math.floor(Math.random() * rsides);
        rolls.push(v);
        total += v;
      }

      var rwho = '';
      try {
        var rap = mp.get(actorId, 'appearance');
        rwho = String((rap && rap.name) || '');
      } catch (e) { }
      if (!rwho) { rwho = 'Somebody'; }

      var rline;
      if (rcount === 1) { rline = rwho + ' rolls ' + rsides + ': ' + total; }
      else if (rcount <= 12) {
        rline = rwho + ' rolls ' + rcount + 'x' + rsides + ': ' + rolls.join(' + ') + ' = ' + total;
      } else {
        rline = rwho + ' rolls ' + rcount + 'x' + rsides + ': ' + total;
      }

      var rPos = [0, 0, 0], rCell = '';
      try {
        rPos = mp.get(actorId, 'pos') || [0, 0, 0];
        rCell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      } catch (e) { }

      var rNear = [];
      try { rNear = mp.get(0, 'onlinePlayers') || []; } catch (e) { rNear = []; }
      var rHeard = 0;
      /*
        A TEXT MUTE HIDES THE ROLL TOO (#4239). Somebody who has turned the
        roller's text off is not told the roll, as the voice service does not
        show them the roller's /ooc. The social block keeps each listener's
        mutes by the speaker's profile; read() is what is saved, and makes
        nothing for a listener who has none.
      */
      var rSocial = (typeof globalThis !== 'undefined' ? globalThis : this).__thornswoodSocial;
      for (var rj = 0; rj < rNear.length; rj++) {
        var rid = rNear[rj], rpid = 0;
        try { rpid = Number(mp.get(rid, 'profileId')) || 0; } catch (e) { continue; }
        if (!rpid) { continue; }
        if (rid !== actorId) {
          var rc = '', rp = [0, 0, 0];
          try {
            rc = String(mp.get(rid, 'worldOrCellDesc') || '');
            rp = mp.get(rid, 'pos') || [0, 0, 0];
          } catch (e) { continue; }
          if (rc !== rCell) { continue; }
          var rdx = rp[0] - rPos[0], rdy = rp[1] - rPos[1], rdz = rp[2] - rPos[2];
          if ((rdx * rdx + rdy * rdy + rdz * rdz) > (ROLL_RANGE * ROLL_RANGE)) { continue; }
          var rSaved = rSocial && rSocial.read ? rSocial.read(rid) : null;
          if (rSaved && rSaved.textOff && rSaved.textOff[profileId]) { continue; }
        }
        toProfile(rpid, rline, 'roll');
        rHeard++;
      }
      log('command: /roll', actorId.toString(16), spec, '=', total, 'heard by', rHeard);
      return;
    }

    // The repair panel (#1384), from the inventory key or a button on the
    // panel. The work is in the durability block; this only hands it the
    // character and the words after /repair.
    if (word === '/repair') {
      if (!needCharacter()) { return; }
      var wear = g.__thornswoodDurability;
      if (!wear) { toProfile(profileId, 'Repair is not running on this server.'); return; }
      var mended = wear.panel(actorId, parts.slice(1));
      if (mended) { toProfile(profileId, mended); }
      return;
    }

    // The preserving panel (#3163), from the inventory key or a button on
    // the panel. The work is in the spoilage block; this only hands it the
    // character and the words after /preserve.
    if (word === '/preserve') {
      if (!needCharacter()) { return; }
      var rot = g.__thornswoodSpoilage;
      if (!rot) { toProfile(profileId, 'Preserving is not running on this server.'); return; }
      var kept = rot.panel(actorId, parts.slice(1));
      if (kept) { toProfile(profileId, kept); }
      return;
    }

    // Hair dye (#2675), from the Hair dye page of K and Dye hair on P. The
    // work is in the hair dye block; this only hands it the character.
    if (word === '/hairdye') {
      if (!needCharacter()) { return; }
      var hairDye = g.__thornswoodHairDye;
      if (!hairDye || !hairDye.command) { toProfile(profileId, 'Hair dye is not running on this server.'); return; }
      var dyeSaid = hairDye.command(parts, actorId);
      if (dyeSaid) { toProfile(profileId, dyeSaid); }
      return;
    }

    // The Rituals page's Begin (#10548). The work is in the rituals block.
    if (word === '/ritual') {
      if (!needCharacter()) { return; }
      toProfile(profileId, g.__thornswoodRituals.command(parts, actorId));
      return;
    }

    // Tending wounds (#1383), from the inventory key, the look prompt's key
    // and the treatment panel's buttons. The work is in the injury and
    // disease block; this only hands it the character and the words.
    if (word === '/treat') {
      if (!needCharacter()) { return; }
      var tending = g.__thornswoodHurt;
      if (!tending || !tending.panel) { toProfile(profileId, 'Tending wounds is not running on this server.'); return; }
      var tended = tending.panel(actorId, parts.slice(1));
      if (tended) { toProfile(profileId, tended); }
      return;
    }

    // Cuff and Uncuff, from the look prompt's one key for both (#10365). The
    // work and every check are in the cuffs block.
    if (word === '/cuff' || word === '/uncuff') {
      if (!needCharacter()) { return; }
      var cuffsKey = g.__thornswoodCuffs;
      if (!cuffsKey || !cuffsKey.takeOff) { toProfile(profileId, 'The cuffs are not working on this server.'); return; }
      var cuffsOn = parseInt(String(parts[1] || ''), 16) || 0;
      if (word === '/cuff') { cuffsKey.putOn(actorId, cuffsOn); } else { cuffsKey.takeOff(actorId, cuffsOn); }
      return;
    }

    // Furniture in a held building (#2679), from the inventory key, the
    // crosshair keys and the furniture panel's buttons. The work and every
    // check are in the furniture block; this only hands it the character.
    if (word === '/furniture') {
      if (!needCharacter()) { return; }
      var arrange = g.__thornswoodFurniture;
      if (!arrange) { toProfile(profileId, 'Furniture is not running on this server.'); return; }
      // The line itself, so a staff press is proved the way every staff press is (#8129).
      var arranged = arrange.command(actorId, parts.slice(1), cmd);
      if (arranged) { toProfile(profileId, arranged); }
      return;
    }

    // Out of a wedged spot (#414). The work is in the stuck block at the end
    // of this file; this only hands it the character.
    if (word === '/stuck') {
      if (!needCharacter()) { return; }
      var stuck = g.__thornswoodStuck;
      if (!stuck) {
        toProfile(profileId, '/stuck is not working on the server right now. /helpme reaches ' +
                  'staff, who can move you by hand.');
        return;
      }
      stuck.command(profileId, actorId);
      return;
    }

    // Asking staff for help, and reporting somebody (#414). The work is in
    // the asking staff block at the end of this file; this only hands it the
    // character, the reply and who counts as staff.
    if (word === '/helpme' || word === '/help-me' || word === '/report') {
      if (!needCharacter()) { return; }
      var askStaff = g.__thornswoodAskStaff;
      if (!askStaff) {
        toProfile(profileId, 'Staff cannot be reached from the game right now. Open a ticket ' +
                  'in the Discord and it will reach them.');
        return;
      }
      askStaff.ask(word === '/report' ? 'report' : 'help', parts, profileId, actorId,
                   toProfile, isDev, cmd.proven===true ? cmd.reportChat : undefined);
      return;
    }

    // Report a problem on the help panel (#3155), the same block's third
    // kind: to the site, and from there onto the board.
    if (word === '/shrine-prayer' || word === '/shrine-blessing' || word === '/shrine-study') {
      if (cmd.proven !== true || !needCharacter()) { return; }
      var prayers = g.__thornswoodAskStaff;
      if (prayers && word === '/shrine-study') {
        prayers.studyAtShrine(actorId, profileId, parts[1], toProfile);
      } else if (prayers && word === '/shrine-blessing') {
        prayers.takeShrineBlessing(actorId, profileId, parts[1], toProfile);
      } else if (prayers) {
        prayers.submitPrayer(actorId, profileId, parts[1], parts.slice(2).join(' '), toProfile);
      }
      return;
    }

    if (word === '/problem') {
      if (!needCharacter()) { return; }
      var askBoard = g.__thornswoodAskStaff;
      if (!askBoard) {
        toProfile(profileId, 'Problems cannot be sent from the game right now. Post it in ' +
                  '#test-findings in the Discord and it will reach the developers.');
        return;
      }
      askBoard.ask('problem', parts, profileId, actorId, toProfile, isDev);
      return;
    }

    /*
      EVERY COMMAND THIS PERSON CAN TYPE (Patrick, 23 December, #10369), from
      the one list in command-tools.ts, and /help <command> for one of them.
      How the world works is not here: that is Help in the Esc menu (#1633).
    */
    if (word === '/help' || word === '/commands') {
      commandTools.answer(profileId, parts[1]).forEach(function (line) { toProfile(profileId, line); });
      return;
    }

    // Anything else beginning with a slash is answered privately, and never
    // put back into the room.
    //
    // It used to be broadcast, on the theory that a slash might be somebody
    // talking rather than a typo. Two things wrong with that. It publishes
    // everybody's mistyped commands to the whole server, and worse, it makes a
    // command that ran and a command that never arrived look identical from
    // the chair: in both cases your line appears in the room and nothing else
    // happens. A screenshot of six commands echoing back could not tell us
    // whether this handler was even running.
    //
    // Now it can. An echo in the room means the line never reached the game
    // server at all, which means the voice service in front of it is not
    // holding slash lines back, which means the copy running up there is old.
    /*
      AND IT DOES NOT ADVERTISE WHAT IT WILL THEN REFUSE.

      This used to end "and /tp <place> for a playtester" to everybody,
      including everybody who is not one, so the first thing a new person
      learned about this server was a command that answers "no". It names no
      command but /help now, which lists that person's own.
    */
    toProfile(profileId, 'No command called ' + word + '. /help lists yours.');
  }

  /*
    Restarts, announced rather than sprung.

    Publishing an update means the server comes down, and up to now that landed
    on whoever was playing as a disconnect with no warning: mid dungeon, mid
    fight, with whatever the server had not yet written still unwritten. This
    gives the room notice, repeats it as the time gets shorter, and then puts
    everybody out deliberately so nobody is holding an open session when the
    process dies.

    Kicking at the end is the point, not a courtesy. A client still connected
    when the server stops sits there believing it is in a world nobody is
    keeping any more, and the reconnect that follows is messier than a clean
    exit. mp.kick ends it on our terms.
  */
  // On globalThis, so a hot reload in the middle of a countdown does not lose
  // it and start announcing from ten minutes again. The login block reads the
  // same object to tell somebody who joins inside a restart why the world may
  // look empty.
  if (!g.__thornswoodRestart) {
    g.__thornswoodRestart = { at: 0, said: {}, why: '', mode: 'update' };
  }
  var restart = g.__thornswoodRestart;

  // Marks at which the room is told again. Anything longer than the notice
  // given is skipped, so /restart 2 does not shout about ten minutes.
  var MARKS = [600, 300, 120, 60, 30, 10];

  function admins() {
    try {
      var cfg = mp.getServerSettings() || {};
      var list = cfg.thornswoodAdmins;
      if (Array.isArray(list) && list.length) { return list.map(Number); }
    } catch (e) { }
    // No written list, no written admin (#410). This used to fall back to one
    // profile number in the source, which anybody could log in under; admin
    // comes from thornswoodAdmins or the site's admin roles, and nothing else.
    return [];
  }

  /*
    Every role below needs the profile proved (#410): with
    thornswoodRequirePass on, a role is held only by a profile whose
    launcher's pass is on hand (__thornswoodPassTrusts, the join pass block),
    because the number a command or a character arrives under is otherwise
    one the client picked. The staff commands ask for the pass and the proven
    chat connection themselves, whatever the switch says (the staff block).
  */
  function passTrusts(profileId) {
    var t = g.__thornswoodPassTrusts;
    return typeof t !== 'function' || !!t(profileId);
  }

  function isAdmin(profileId) {
    if (!passTrusts(profileId)) { return false; }
    if (admins().indexOf(Number(profileId)) !== -1) { return true; }
    // The site's admins, the Owner and Dev roles, by every profile they have
    // checked in with; see the door block. The written list stays for the
    // day the site is down.
    return roleFromDoor('Admin', profileId);
  }

  /*
    Who may run what, in three tiers.

    There was one tier and one name in it, so /tp answered "That one is not
    yours to run" to every developer and every playtester on the server, which
    is what was reported. Asked for by Djinn on 19 Sep: the people running the
    playtest need to move themselves around without asking Patrick to do it.

    The lists live in server-settings.json on the VPS beside thornswoodAdmins,
    as thornswoodDevs and thornswoodPlaytesters, both arrays of profile ids.
    Neither is a secret and neither has a default: a server that names nobody
    has no devs and no playtesters, which is the same as today.

    An admin is a dev is a playtester, so nobody has to be listed twice.

    WHAT THIS WIDENS, said plainly rather than buried. The profile id a chat
    line arrives under is a claim, not a fact: the page joins the voice socket
    with whatever id is in the settings file on that machine, and the service
    queues the line under it. /tp only ever moves the character belonging to
    the id it arrived under, so the worst anybody can do is move a character
    they can already claim to be. Going from one id to a handful widens that by
    a handful, and it is the same hole either way. It closes when a login hands
    the page a token it has to present, which is where this was always going.
  */
  function rolelist(name) {
    try {
      var cfg = mp.getServerSettings() || {};
      var list = cfg[name];
      if (Array.isArray(list) && list.length) { return list.map(Number); }
    } catch (e) { }
    return [];
  }

  /*
    The same question, asked of Discord instead of a hand written list.

    Added 20 September, because the three lists above were the whole answer and
    on the live server not one of them was set. Every tier fell through to the
    single hard coded admin id, which is not an id anybody currently plays, so
    /tp refused every single person including Patrick. The code shipped on 19
    September was right and there was nothing anywhere for it to read.

    The door already fetches this every five minutes and writes it beside
    itself: allowed.json holds everyone the site says may play, and the
    devProfiles inside it are the ones who also hold the dev or admin role. So
    the roles people already have in Discord answer this on their own, and a
    new playtester is a playtester the moment their role lands rather than when
    somebody remembers to add a number to a file.

    The written lists stay and win first. They cost nothing, they work on a
    server with no door configured at all, and they are the way to give
    somebody a tier that their Discord role does not.
  */
  function roleFromDoor(which, profileId) {
    try {
      var g2 = (typeof globalThis !== 'undefined') ? globalThis : this;
      var fn = g2['__thornswoodIs' + which];
      if (typeof fn === 'function') { return !!fn(profileId); }
    } catch (e) { }
    return false;
  }

  function isDev(profileId) {
    if (!passTrusts(profileId)) { return false; }
    if (isAdmin(profileId)) { return true; }
    if (rolelist('thornswoodDevs').indexOf(Number(profileId)) !== -1) { return true; }
    return roleFromDoor('Dev', profileId);
  }

  /*
    Staff, for the moderator commands (#412): the dev tier. The site's
    devProfiles are its access.dev roles, which are the Discord staff roles
    (listed in site/config.example.json; #605), and isDev already
    folds in the admins and the written thornswoodDevs list.
  */
  function isStaff(profileId) {
    return isDev(profileId);
  }
  /*
    The same question for the other blocks (#2551): staff end claims and set
    rent at any building (Patrick, 17 Oct), and the property block asks it
    here, so there is one staff test and not a second copy of it.
  */
  g.__thornswoodIsStaff = isStaff;
  g.__thornswoodCommandRoles = {playtester:isPlaytester,staff:isStaff,admin:isAdmin};
  /*
    /give's, /spawn's and /tp's lookups, the same ones handle() hands the
    staff block, for the site's live page (#9079): a give or a teleport
    asked there finds the item or the place by the same names, and answers
    the same "Which one" and "No place called that".
  */
  g.__thornswoodLookups = { findThing: findThing, searchThings:searchThings, findBeast: findBeast, byFormId: byFormId,
                            findPlace: findPlace, searchPlaces: searchPlaces, beastName: beastName, doorAt: doorAt, farHalf: farHalf };

  /*
    WHO MAY ADD keep TO /spawn (#2623). Djinn, 17 October: "testers and
    staff for right now. can change later. so make it able to change later
    easily". This one word is the switch: 'playtester' lets testers and staff
    keep a spawn, 'staff' lets only staff. Staff's own aimed spawns
    (/spawnat, /spawn x on someone) are staff only already.
  */
  var SPAWN_KEEP_WHO = 'playtester';
  function mayKeepSpawn(profileId) {
    return SPAWN_KEEP_WHO === 'staff' ? isStaff(profileId) : isPlaytester(profileId);
  }

  /*
    THE PLAYTEST TOOLS ARE STAFF'S AND THE WRITTEN LIST'S, NOT EVERYBODY'S
    (Patrick, 28 Nov 2026, with the full wipe of Main and Dev: "remove many
    commands from Playtesters including tp, give, spawn, etc."). Until then
    this ended with roleFromDoor('Allowed'), and allowed.json holds every
    profile the site lets in at all, so being let in to play was being a
    playtester: everybody on either server had /tp, /give, /spawn, /heal,
    /godmode, /fly and the rest of the playtester tier, on Main as well as
    Dev. Now the tier is staff (isDev, which folds in the admins and the
    written thornswoodDevs list) and anybody on the written
    thornswoodPlaytesters list in server-settings.json, the one place
    somebody is named a tester on purpose.
  */
  function isPlaytester(profileId) {
    if (!passTrusts(profileId)) { return false; }
    if (isDev(profileId)) { return true; }
    return rolelist('thornswoodPlaytesters').indexOf(Number(profileId)) !== -1;
  }

  /** What to call somebody in a refusal, so they know which list to be on. */
  function roleOf(profileId) {
    if (isAdmin(profileId)) { return 'admin'; }
    if (isDev(profileId)) { return 'dev'; }
    if (isPlaytester(profileId)) { return 'playtester'; }
    return 'none';
  }

  /*
    A TESTER TOOL REFUSED GOES IN THE STAFF LOG (#4267). /give, /spawn, /tp,
    /goto and /where are staff's and the named testers' alone (isPlaytester),
    and a refusal used to reach only the person and the console. So somebody
    let in to play who tried /give gold 100000 left nothing staff could read.
    Now each refusal is a row in moderation.log, the file the Discord bot
    reads for the staff channel and keeps a year (keeping-times.ts), through
    the staff block's record like every other staff press. The profile a chat
    line carries is the page's own claim until it is proved (#410), and the
    refusal comes before that check, so the row says whether it was proved:
    an unproved one may name somebody who never typed it.
  */
  function refuseTool(cmd, profileId, word, text) {
    toProfile(profileId, text);
    var staffLog = g.__thornswoodStaff;
    if (!staffLog || typeof staffLog.record !== 'function') {
      log(word + ' refused profile ' + profileId + ', and the staff log is not loaded, so the staff channel will not hear of it');
      return;
    }
    var proven = typeof staffLog.unproven === 'function' && !staffLog.unproven(cmd, profileId);
    var who = actorOf(profileId);
    var name = who && typeof staffLog.nameOf === 'function' ? staffLog.nameOf(who) : 'somebody';
    staffLog.record('refusedtool', profileId, name, profileId, name,
      word + ' is a staff and named tester tool, and this profile is on neither list' +
      (proven ? '' : '. The line had not proved whose it was'), 0, { tool: word, proven: proven });
  }

  /** Everybody connected, by profile, so the message goes through the chat. */
  function broadcast(text) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    for (var i = 0; i < online.length; i++) {
      var pid = 0;
      try { pid = Number(mp.get(online[i], 'profileId')) || 0; } catch (e) { pid = 0; }
      if (pid) { toProfile(pid, text); }
    }
  }

  /*
    A RELOAD THAT CHANGED WHAT THE GAMES RUN (#3196). A gamemode-only dev
    deploy loads this file again in the running server instead of restarting
    it (Patrick's C on 22 Oct 2026), so nobody is put out. The server code
    takes effect at once, but the scripts a game was sent when it joined
    (property update scripts, event sources) stay as they were until it logs
    in again: the engine sends them on a reload only with
    enableGamemodeDataUpdatesBroadcast, which is off. After every load the
    engine says whether a reload changed them, and when it did, the people on
    are asked to log in again. A restart did that for them by dropping them.
  */
  g.__thornswoodGamemodeLoaded = function (load) {
    if (!load || !load.reload || !load.clientScriptsChanged) { return; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    log('reload: what the games run changed, asked', online.length, 'people to log in again');
    broadcast('The server was just updated while you were on. Log out and back in ' +
              'to get all of it; until then some of what you see may be the old version.');
  };

  function clearTheServer() {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }

    // A notice ends with a word, not a disconnect.
    if (restart.mode === 'notice') {
      broadcast(parting());
      log('notice: told', online.length, 'people, nobody disconnected');
      return;
    }

    // So does an update. The server stays up through a launcher update, and
    // a kick with no process restart behind it leaves the kicked character's
    // actor in a state where the reconnecting client is never sent the world:
    // 17 Sep, one existing character, 13 reconnects after two such kicks,
    // every one of them dead (no hits, no deaths, no hoster changes, "all the
    // NPCs are gone"), while the same character reconnected fine after the
    // 01:00 process restart and fresh characters always worked. The kick
    // gained nothing anyway: the client reconnects on its own in three
    // seconds, and since 1.1.41 the launcher closes the game itself five
    // minutes after it sees the update. The 'restart' mode still kicks, a
    // process restart follows it and that reconnect works.
    if (restart.mode === 'update') {
      broadcast(parting());
      log('update: told', online.length, 'people, nobody disconnected; the launcher closes the game for the update');
      return;
    }

    var gone = 0;
    for (var i = 0; i < online.length; i++) {
      var actorId = online[i];
      try {
        var pid = Number(mp.get(actorId, 'profileId')) || 0;
        if (pid) { toProfile(pid, parting()); }
      } catch (e) { }
      try {
        var userId = mp.getUserByActor(actorId);
        if (userId !== undefined && userId !== null && userId >= 0) {
          mp.kick(userId);
          gone++;
        }
      } catch (e) { log('could not kick', actorId, e); }
    }
    log('restart: cleared the server,', gone, 'disconnected');
  }

  /*
    Arming from one place, because there are two ways in.

    Typing /restart only works if he is standing in the world, and the moment
    that matters most is the one right after Ship.ps1 has published, when he is
    at a terminal and not in the game at all. So the server also watches for a
    file, and the ship script drops that file over ssh. Same countdown either
    way.

    mode decides the wording, not the behaviour. An update needs everybody to
    quit so their launcher can patch; a restart means the server itself is
    going down. Both end in the same kick, because a client left connected to a
    server that has stopped, or running files the rest of the room has moved
    past, is the thing this exists to prevent.
  */
  function arm(seconds, why, mode) {
    restart.at = Date.now() + Math.round(seconds * 1000);
    restart.said = {};
    /*
      Every mark at or above the time asked for is already said.

      restartTick walks MARKS from the largest down and announces the first one
      it has not said yet, one per tick. With said empty, "/restart 1" matched
      600 on the first tick, 300 on the second, 120 on the third and 60 on the
      fourth, so a one minute warning arrived as "10 minutes", "5 minutes",
      "2 minutes" and "1 minute" on four consecutive ticks, in that order.

      Marking them here means the countdown starts at the first one that is
      actually in the future.
    */
    for (var mi = 0; mi < MARKS.length; mi++) {
      if (MARKS[mi] >= seconds) { restart.said[MARKS[mi]] = true; }
    }
    restart.why = why || 'an update';
    restart.mode = (mode === 'restart' || mode === 'notice') ? mode : 'update';
    broadcast(opening(seconds));
  }

  /*
    THE OPENING NEVER NAMES MORE TIME THAN IS LEFT (#4541). It used to say
    Math.round(seconds / 60) minutes, and requests come in part minutes, so
    30 seconds opened with "1 minute", 90 with "2 minutes" and 150 with "3
    minutes", and people were put out sooner than they were told. Now it
    says the whole minutes and then the seconds over, each rounded down, so a
    whole number of minutes reads as it always did and nothing is promised
    that is not there.
  */
  function timeLeft(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    if (total < 1) { return 'under a second'; }
    var mins = Math.floor(total / 60), secs = total % 60;
    var m = mins + (mins === 1 ? ' minute' : ' minutes');
    var s = secs + (secs === 1 ? ' second' : ' seconds');
    if (!mins) { return s; }
    return secs ? m + ' and ' + s : m;
  }

  function opening(seconds) {
    var when = timeLeft(seconds);
    /*
      Three modes, and only two of them end with anybody put out.

      notice is the common one and the reason this exists. Pushing a server
      build stops and starts the process, which from a chair looks like a
      freeze and then everything carries on: the client holds its session and
      picks back up, so throwing people out for it is a bigger interruption
      than the thing being warned about. They just want to know why the world
      went still for a moment, and not to be mid swing when it does.
    */
    if (restart.mode === 'notice') {
      return 'Pushing a server update in ' + when + '. Expect a freeze of a ' +
             'few seconds when it lands. You do not need to log out, but do ' +
             'not be mid fight.';
    }
    if (restart.mode === 'restart') {
      return 'The server is going down in ' + when + ' for ' + restart.why +
             '. Get somewhere safe and log out before then.';
    }
    /*
      AND IT ONLY HAPPENS TO PEOPLE WHO NEED IT, which this used to promise
      everybody. Patrick, in the world on 23 September: "The server never
      actually kicked me".

      It did not, and it was right not to. The server does not kick for an
      update at all, on purpose: see clearTheServer, where a kick with no
      process restart behind it left thirteen reconnects dead on 17
      September. The launcher closes the game instead, four and a half
      minutes after IT sees the update. Patrick's launcher had already
      installed that pack before he pressed Play, so it had nothing to
      install and no reason to close anything, and the countdown promised
      him something that was never going to happen.

      So the wording says which half of the room it is talking to.
    */
    return 'An update is out. Everyone has ' + when + ' to finish up. Your ' +
           'launcher closes the game when the countdown ends and installs it, ' +
           'unless it already has this one, in which case nothing happens to ' +
           'you. Get somewhere safe either way.';
  }

  function reminder(when) {
    if (restart.mode === 'notice') {
      return 'Server update in ' + when + '. Brief freeze, nothing to do.';
    }
    if (restart.mode === 'restart') {
      return 'Server going down in ' + when + '. Log out somewhere safe.';
    }
    return when + ' until the update. Your launcher closes the game if it ' +
           'still needs it. Finish up and get somewhere safe.';
  }

  /*
    The banner wording, which is not the chat wording.

    IT SAYS WHAT HAPPENS TO YOUR GAME, IN PLAIN WORDS. Patrick, 23 September:
    "says you will be put in the launcher it should say Game will automatically
    close in one minute for an update or something like that it's not
    descriptivist enough".

    He is right, and the old line was written from the server's side of the
    wire. "You are put back to the launcher" describes what the server does. It
    does not tell somebody in a dungeon that their game is about to shut, which
    is the only fact that matters to them, and it does not say why, so the
    reasonable reading was that something had gone wrong.

    So each mode now says the same three things: what happens to the game, when,
    and what it is for. Short enough to read in a glance, because the chat line
    beside it still carries the detail.

    A notice does not throw anybody out, so it must not say it will: telling
    people they are about to be kicked and then not kicking them is how a
    warning stops being believed. It now says nothing closes, in those words.
  */
  function onScreen(secs) {
    var when = secs >= 60 ? '1 minute' : secs + ' seconds';
    if (restart.mode === 'notice') {
      return 'A server update lands in ' + when + '. The world freezes for a ' +
             'few seconds. Your game does not close.';
    }
    if (restart.mode === 'restart') {
      return 'The server goes down in ' + when + ' for ' + restart.why +
             '. Get somewhere safe and log out.';
    }
    return 'Your game closes automatically in ' + when + ' for an update, ' +
           'unless your launcher already has it. Then it installs and puts ' +
           'you back in.';
  }

  function parting() {
    if (restart.mode === 'notice') {
      return 'Going in now. Hold tight.';
    }
    if (restart.mode === 'restart') {
      return 'Going down now. See you in a few minutes.';
    }
    return 'Update time. If your launcher still needs it, it closes the game ' +
           'now and patches, then you come straight back. If it already has ' +
           'it, carry on.';
  }

  /*
    The drop box. Ship.ps1 writes it over ssh, we act on it and delete it, so a
    file left behind by a crash cannot fire a second time on the next boot.

    RESOLVED AGAINST THE SERVER'S OWN DATA FOLDER, not against the working
    directory. 'data/restart.json' is whatever data folder the process happens
    to have been started from, which is the right one today and is a silent
    failure the day anybody starts the server from somewhere else: the file
    would be written where Ship puts it and looked for somewhere else, and a
    restart request would simply never arrive with nothing saying why.

    server-settings.json names the data folder and the voice feed already
    reads it the same way a few hundred lines up. A settings file that cannot
    be read falls back to the old relative path, which is what has always
    worked.
  */
  var REQUEST = (function () {
    try {
      var rfs = require('fs');
      var rpath = require('path');
      var rcfg = JSON.parse(rfs.readFileSync('server-settings.json', 'utf8'));
      if (rcfg && rcfg.dataDir) { return rpath.join(String(rcfg.dataDir), 'restart.json'); }
    } catch (e) { }
    return 'data/restart.json';
  })();

  function checkRequest() {
    var fs;
    try { fs = require('fs'); } catch (e) { return; }
    var raw;
    try {
      if (!fs.existsSync(REQUEST)) { return; }
      raw = fs.readFileSync(REQUEST, 'utf8');
    } catch (e) { return; }

    try { fs.unlinkSync(REQUEST); } catch (e) { }

    var req;
    try { req = JSON.parse(raw); } catch (e) {
      log('restart request was not readable:', raw);
      return;
    }
    if (!req) { return; }

    if (req.cancel) {
      if (restart.at) {
        restart.at = 0;
        restart.said = {};
        broadcast('That is called off. Carry on.');
        log('restart request: cancelled');
      }
      return;
    }

    var secs = Number(req.seconds);
    if (!(secs > 0)) { secs = 300; }
    if (secs > 7200) { secs = 7200; }

    arm(secs, String(req.why || 'an update'), String(req.mode || 'update'));
    log('restart request:', secs, 'seconds,', restart.mode, ',', restart.why);
  }

  function restartTick() {
    checkRequest();
    if (!restart.at) { return; }
    var left = Math.round((restart.at - Date.now()) / 1000);

    if (left <= 0) {
      restart.at = 0;
      /*
        When it ran out, kept so a login inside the stop is told why.

        The countdown reaching zero is not the moment the server goes away.
        Deploy-Server waits the countdown plus twenty seconds and then copies
        files up before it starts anything, and in notice and update mode
        clearTheServer does not disconnect anybody, so somebody can still
        join between the end of the countdown and the stop.
      */
      restart.went = Date.now();
      restart.said = {};
      clearTheServer();
      return;
    }

    for (var i = 0; i < MARKS.length; i++) {
      var m = MARKS[i];
      if (left <= m && !restart.said[m]) {
        restart.said[m] = true;
        var when = m >= 60
          ? (m / 60) + (m === 60 ? ' minute' : ' minutes')
          : m + ' seconds';
        broadcast(reminder(when));
        /*
          AND ON THE SCREEN FOR THE LAST TWO.

          Patrick: "I need it to do an onscreen warninjg and not just in chat
          at one minute and at 30 seoconds before you get kciked from the
          server incase people miss the message in chat."

          Exactly those two marks and no others. The ten and five minute
          warnings are information and belong in chat; a banner over the
          middle of somebody's screen every few minutes is the thing that
          teaches people to ignore banners. Sixty and thirty seconds are the
          ones with a kick behind them.

          Ten seconds is left alone deliberately: there is nothing anybody can
          do with ten seconds that they could not do with thirty, and it would
          land on top of the thirty second banner.

          AND NOT IN UPDATE MODE, WHERE THE SERVER KICKS NOBODY. Issue #610, a
          tester whose launcher was already up to date: "The game still had the
          big warning for game kicking me for an update even though my launcher
          was already up to date and it never kicked me (Which was correct). It
          should only show in the text chat if I have already updated my
          launcher at this point." He is right. In update mode clearTheServer
          disconnects no one; whether your game closes is your launcher's call,
          and a launcher already holding this pack does nothing to you. The
          server cannot tell from here whose launcher still needs it, so the
          one warning it can give everybody without lying is the chat line,
          which already says "unless your launcher already has it". The banner
          cannot be made true for one person and false for the next, so update
          mode is left to chat and the banner is kept for restart mode, the one
          that actually puts the whole room out.
        */
        if ((m === 60 || m === 30) && restart.mode !== 'update') {
          alertAll(onScreen(m), 'bad', m === 30 ? 12000 : 9000);
        }
        break;
      }
    }
  }

  /*
    WHAT HAS RUN, SO A COMMAND OFFERED TWICE RUNS ONCE.

    The voice service used to empty its queue the moment this asked, before a
    byte of the answer was read, so a batch that failed to parse below was
    lost with nobody told. Now it is asked with ?ack=1: it keeps every command
    until this acknowledges it, and offers it again until then. That makes
    delivery at least once, and a command run twice is a second teleport
    somebody did not ask for, so every id that has run is remembered here and
    skipped when it comes round again.

    On globalThis so a hot reload does not forget, and capped, oldest out. The
    service gives up on a command after five offers, so no id needs keeping
    for long; two thousand is ten full queues.
  */
  if (!g.__thornswoodCommandsRun) {
    g.__thornswoodCommandsRun = { seen: Object.create(null), order: [] };
  }
  var commandsRun = g.__thornswoodCommandsRun;
  var COMMANDS_RUN_KEEP = 2000;

  function markRun(id) {
    if (commandsRun.seen[id] === true) { return; }
    commandsRun.seen[id] = true;
    commandsRun.order.push(id);
    while (commandsRun.order.length > COMMANDS_RUN_KEEP) {
      delete commandsRun.seen[commandsRun.order.shift()];
    }
  }

  function poll() {
    var http;
    try { http = require('http'); } catch (e) { return; }
    var req = http.request({
      // A service from before ?ack=1 reads its routes with the query cut off,
      // so it answers this as it always did: the queue emptied, no ids on the
      // commands, and nothing for this to acknowledge.
      host: '127.0.0.1', port: VOICE_PORT, path: '/commands?ack=1', method: 'GET', timeout: 2000
    }, function (res) {
      var body = '';
      res.on('data', function (d) { body += d; });
      res.on('end', function () {
        var list = [];
        var doc = null;
        // Nothing is acknowledged when this fails, so the service offers the
        // same batch again on the next poll rather than it being lost.
        try { doc = JSON.parse(body) || {}; list = doc.commands || []; } catch (e) { pollSaid(false); return; }
        pollSaid(true);
        relayBoot(doc.boot);
        var ran = [];
        for (var i = 0; i < list.length; i++) {
          var id = (list[i] && list[i].id) ? String(list[i].id) : '';
          // Offered again because an acknowledgement went missing. It has
          // run, so it is acknowledged again and not run a second time.
          if (id && commandsRun.seen[id] === true) { ran.push(id); continue; }
          // Marked before it runs and acknowledged even when it throws: one
          // that threw part way through may already have moved somebody.
          // A line dispatch() holds for a character still on its way back is
          // acknowledged too: it waits in the held queue here from then on,
          // just as it did when the service emptied its queue on every ask.
          if (id) { markRun(id); ran.push(id); }
          try { dispatch(list[i]); }
          catch (e) { log('command threw:', e && e.stack ? e.stack : e); }
        }
        if (ran.length) { post('/commands/ack', { ids: ran }); }
      });
    });
    req.on('error', function () { pollSaid(false); });
    req.on('timeout', function () { pollSaid(false); req.destroy(); });
    req.end();
  }

  // Whether the relay is answering, for the load order sweep: a report rides
  // it, so no report while it is down is the server's failure, not theirs.
  function pollSaid(ok) {
    var s = g.__thornswoodCommandPoll || (g.__thornswoodCommandPoll = { okAt: 0, failAt: 0 });
    if (ok) { s.okAt = Date.now(); } else { s.failAt = Date.now(); }
  }

  /*
    The relay's boot stamp, on every answer. A new one means the voice service
    restarted, and every socket that was waiting in line died with it without
    a word, so the seats block gives each waiting menu a minute to ask again
    (#481). On globalThis, so a hot reload of this file is not taken for one.
  */
  function relayBoot(boot) {
    boot = String(boot || '');
    if (!boot) { return; }
    var was = g.__thornswoodRelayBoot;
    g.__thornswoodRelayBoot = boot;
    if (!was || was === boot) { return; }
    log('the relay restarted (' + was + ' is now ' + boot + ')');
    var seatsApi = g.__thornswoodSeats;
    if (seatsApi) {
      try { seatsApi.relayRestarted(Date.now(), seatsApi.liveHow()); } catch (e) { log('relay restart for the line failed:', e); }
    }
  }

  if (g.__thornswoodCommandTimer) { clearInterval(g.__thornswoodCommandTimer); }
  g.__thornswoodCommandTimer = setInterval(function () {
    // Every tick, whatever the poll brings back, so a waiting line runs within
    // a second and a half of its character arriving. See dispatch.
    try { drainHeld(); } catch (e) { log('held commands threw:', e); }
    try { poll(); } catch (e) { }
    try { restartTick(); } catch (e) { log('restart tick threw:', e); }
  }, 1500);

  // Typed out rather than derived, so it drifts. It had drifted: /plant,
  // /claim and /plot were live and this line had never heard of them, and
  // the one place anybody looks to see what a build answers to is this line
  // in the log.
  console.log('[thornswood] chat commands running:', WORDS.join(', '));
})();
// ==== end thornswood chat commands ====
