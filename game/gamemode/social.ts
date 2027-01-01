// ==== thornswood social: friends, parties, mutes and journals ====
/*
  ============================================================================
  THE PEOPLE AROUND YOU, AND WHAT YOU CAN DO ABOUT THEM.

  Patrick, 22 September, in one message:

    "Friend/Party System & Journals - P for the Party menu... J for Journal...
     Add it so that when you look at someone, you are prompted to press
     buttons: one for friend, one for trade, and one for mute. Currently the
     looking at people doesnt have the trade menu and when it did you had to
     use youyr cursor and a bunch of other bs I just want to press a key while
     looking at them."

  THE TRADE MENU HE REMEMBERS IS GONE AND IS NOT COMING BACK. It was an
  add-on of the old multiplayer mod: the launcher carried six key bindings
  for it (Keys.cs, "Start a trade", "Offer the selected item") and wrote
  them into that add-on's ini under Data\SKSE\Plugins. That file does not
  exist in this build and neither does the DLL, checked on 23 September. So
  every one of those rows on the controls page has been setting a key in a
  file nobody reads, which is why looking at somebody does nothing, and it is
  also the cursor he remembers: that mod's menu was a mouse menu.

  WHY THIS IS ONE BLOCK AND NOT THREE. A friend request, a trade offer and a
  mute all start with the same question, "who am I looking at", and the answer
  is split across the two machines in a way neither can fix alone:

    the client  knows what is under the crosshair. It is an ObjectReference
                with a form id and nothing else: no name, no profile, no way
                to tell a person from a bandit.
    the server  knows every profile, every name and where everybody is
                standing, and cannot see a crosshair at all.

  So the server publishes WHO IS NEAR YOU, as form id to name, on a property;
  the client matches the crosshair against that list and draws the prompt; a
  key press sends the form id back. That one loop is what all three verbs
  ride on, and it is the same shape the chopping block and the temperature
  both use.

  WHAT IS PERSISTENT AND WHAT IS NOT, decided here rather than discovered
  later. Friends, mutes and journals are on the character and survive a
  restart, because losing your friends list to a deploy is not a thing anybody
  would forgive. A PARTY IS THIS EVENING'S, and it comes through a restart and
  a lost connection too: three people in the middle of a tier 4 are not to be
  refused at its door because the server came back up. Whoever does not come
  back within SOCIAL.partyAwayFor leaves it, so nobody is in a group with four
  people who logged off hours ago.
  ============================================================================
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  function slog() {
    var a = ['[thornswood social]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    try { console.log(a.join(' ')); } catch (e) { }
  }

  var SOCIAL_PROPERTY = 'thornswoodSocial';
  var NEAR_PROPERTY = 'thornswoodNear';
  var PARTY_PROPERTY = 'thornswoodPartyAt';

  /*
    THE NUMBERS, in one table, the same way the needs block keeps its balance.
  */
  var SOCIAL = {
    // How close somebody has to be to appear in your nearby list at all. The
    // crosshair reaches about this far and a list of everybody in Whiterun
    // would be a property update a second for no reason.
    nearReach: 2600,
    // How often the nearby list is rebuilt. Fast enough that walking up to
    // somebody prompts within a step, slow enough to be free.
    nearEvery: 1500,
    // How long a friend request, a party invite or a trade offer stands.
    offerFor: 45000,
    mostOffers: 8,
    // The most friends one character can hold. Not a rule anybody asked for,
    // it is a size limit on a property that has to be sent to a client.
    mostFriends: 120,
    // Journals, pages, and how much can go in one page. Same reason.
    mostJournals: 12,
    mostPages: 60,
    pageChars: 4000,
    /*
      What playing together is worth. Blade's pitch had an experience bonus
      for a party and Patrick said yes to it. A flat multiplier on work credit
      while at least one other person in your party is in the same cell: it
      has to be BEING together rather than being listed together, or the bonus
      is a checkbox everybody ticks once and forgets.
    */
    partyBonus: 0.15,
    mostParty: 6,
    // How long somebody who is not on keeps their place in a party, from when
    // they went or from when the server came back up: long enough to start the
    // game again.
    partyAwayFor: 10 * 60 * 1000
  };

  // ------------------------------------------------------------- storage --

  function fresh() {
    // captionShare and captionSee are P's two Voice as words switches
    // (#7845): voice as words starts on, and an explicit player choice is retained.
    return { friends: {}, muted: {}, textOff: {}, blocked: {}, namesOff: {}, namesAll: false, strangersOff: false,
             captionShare: true, captionSee: true, journals: [], at: 0 };
  }

  /*
    ONE READ PER PERSON PER TICK, issue #385. The tick builds every person's
    panel, and each panel used to ask the engine for every other person's
    name, profile id and journals: at twenty people that was about 1,270
    engine reads a second, an appearance parsed 547 times a second, all to
    learn the same twenty names. While a tick runs, tickMemo holds what was
    read, so each fact is read once; outside a tick it is null, so a command
    always reads fresh. Only the social record is kept past a pass (held,
    below). tests\test-server-tick-cost.js.
  */
  var tickMemo = null;

  function memo(key, get) {
    if (!tickMemo) { return get(); }
    if (Object.prototype.hasOwnProperty.call(tickMemo, key)) { return tickMemo[key]; }
    return (tickMemo[key] = get());
  }

  /*
    THE RECORD IS HELD WHILE ITS OWNER IS ON, issue #8152. The engine hands a
    property back as a new copy on every read, journals and all, so reading
    each person's record once a pass still cost 186 ms a pass with twenty
    people and full journals, nearly all of it the copies. Nothing but write()
    below sets this property on this server (no other file sets it, and the
    harness holds that), so the record the last write() set, or the last read
    found, is the record the engine holds. The tick reads it from here and
    asks the engine only for somebody it has not read since they came on, or
    whose write failed (a failed set may or may not have been applied). It is
    let go when they are not online at a pass, and a command still reads
    fresh, outside a tick, as #385 says.
  */
  var held = {};

  function read(actorId) {
    if (!tickMemo) { return readNow(actorId); }
    return memo('s' + actorId, function () {
      var pid = profileOf(actorId);
      var h = held[actorId];
      if (h && h.pid === pid) { return h.s; }
      var s = readNow(actorId);
      if (s) { held[actorId] = { pid: pid, s: s }; } else { delete held[actorId]; }
      return s;
    });
  }

  // null means there is no record; undefined means it could not be read.
  function readNow(actorId) {
    var v;
    try { v = mp.get(actorId, SOCIAL_PROPERTY); } catch (e) { return undefined; }
    if (v === null || v === undefined) { return null; }
    if (typeof v !== 'object' || Array.isArray(v)) { return undefined; }
    /*
      Rebuilt field by field rather than handed back, the same as the needs
      block. That one learned the hard way that this is also where fields get
      silently dropped, so anything added to fresh() has to be added here too
      or it lives for exactly one call.
    */
    var out = fresh();
    if (v.friends && typeof v.friends === 'object') { out.friends = v.friends; }
    if (v.blocked && typeof v.blocked === 'object') { out.blocked = v.blocked; }
    if (v.muted && typeof v.muted === 'object') { out.muted = v.muted; }
    if (v.textOff && typeof v.textOff === 'object') { out.textOff = v.textOff; }
    if (v.namesOff && typeof v.namesOff === 'object') { out.namesOff = v.namesOff; }
    out.namesAll = !!v.namesAll;
    out.strangersOff = !!v.strangersOff;
    out.captionShare = v.captionShare !== false;
    out.captionSee = v.captionSee !== false;
    if (Array.isArray(v.journals)) { out.journals = v.journals; }
    out.at = Number(v.at) || 0;
    return out;
  }

  // How many writes each actor's record has had on this load, so two writes
  // inside one millisecond still mark it as changed (journalMark).
  var wrote = {};
  // What is handed to write() is this person's record from then on: the
  // tick reads it until the next write (held, #8152), so a caller does not
  // change it after.
  function write(actorId, s) {
    s.at = Date.now();
    wrote[actorId] = (wrote[actorId] || 0) + 1;
    try {
      mp.set(actorId, SOCIAL_PROPERTY, s);
      if (tickMemo) { tickMemo['s' + actorId] = s; }
      held[actorId] = { pid: profileOf(actorId), s: s };
      return true;
    } catch (e) {
      if (tickMemo) { delete tickMemo['s' + actorId]; }
      delete held[actorId];
      return false;
    }
  }

  function stateOf(actorId) {
    var s = read(actorId);
    if (s === undefined) { throw new Error('The social record could not be read.'); }
    if (s === null) { s = fresh(); write(actorId, s); }
    return s;
  }

  // ------------------------------------------------------------- people --

  function profileOf(actorId) {
    return memo('p' + actorId, function () {
      try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
    });
  }

  /*
    A PERSON'S APPEARANCE, ONCE A PASS (#1721). Two things in a pass need
    it: whether they are published for others (online, below) and their name.
    The publish test used to ask the chargen block's publishedForOthers, which
    reads the engine itself, outside this memo, so twenty people cost forty
    appearance reads a pass, every 1.5 seconds. So the read is made here, once,
    and the chargen block's own test of a stored face (hasStoredAppearance) is
    asked of what came back. A read that throws is kept as that, and each
    reader answers it the way it always has.
  */
  function appearanceOf(actorId) {
    return memo('a' + actorId, function () {
      try { return { ap: mp.get(actorId, 'appearance') }; } catch (e) { return { threw: true }; }
    });
  }

  function nameOfPerson(actorId) {
    return memo('n' + actorId, function () {
      var seen = appearanceOf(actorId);
      var n = String((seen.ap && seen.ap.name) || '');
      return n || 'somebody';
    });
  }

  /*
    ------------------------------------- WHOSE NAME YOU KNOW (#7476)

    Patrick, 29 Nov 2026, in #test-findings: "have it show as stranger until
    than, let's just use the friend system for that if you get accepted you
    both learn each others name. If a request is sent to you it says what
    there name is so you can tell the difference and not all requests say
    stranger, it's like if they were to introduce themselves to you."

    So a name is known when they are on your friends list, which is this
    character's list of profiles, the same list the P panel shows: a friend
    on another character is still the friend the list names. You always know
    your own. Everybody else is Stranger, in every place this gamemode tells
    one person another's name: the look prompt, the P panel, the party list
    and its map markers, an offer, a trade, a contract (knowsProfile,
    below, #10653), and the chat (knownOf, below,
    goes to the voice service). A friend request is the one offer that says the
    asker's real name (offer, below), because it is them introducing
    themselves. The name over a head is the engine's: knownTick hands it
    each character's set (mp.setKnownNames), and the engine tells each game
    the name or Stranger.

    Records anybody in the world could read keep the real name: a deed, an
    office, a letter's address, a notice board, an apprenticeship on K, and
    the staff tools.
  */
  var STRANGER = 'Stranger';

  function knowsName(viewerActor, otherActor) {
    if (viewerActor === otherActor) { return true; }
    var pid = profileOf(otherActor);
    var s = read(viewerActor);
    return !!(pid && s && sees(s, pid));
  }

  /*
    Whether this record's person knows who they are looking at: a friend, and
    not one in a disguise (#10549, disguise.ts), who is a stranger to them too.
  */
  function sees(s, pid) {
    var disguise = g.__thornswoodDisguise;
    return !!s.friends[pid] && !(disguise && disguise.worn(pid));
  }

  /*
    knowsName for a person kept only by profile, who may be offline: a
    contract's other signer (#10653). Themselves, or a friend not in a
    disguise.
  */
  function knowsProfile(viewerActor, pid) {
    var want = Number(pid) || 0;
    if (!viewerActor || !want) { return false; }
    if (profileOf(viewerActor) === want) { return true; }
    var s = read(viewerActor);
    return !!(s && sees(s, want));
  }

  function nameSeenBy(viewerActor, otherActor) {
    return knowsName(viewerActor, otherActor) ? nameOfPerson(otherActor) : STRANGER;
  }

  /* The same, inside a sentence: "a stranger" where the name would go. */
  function nameInLine(viewerActor, otherActor, first) {
    if (knowsName(viewerActor, otherActor)) { return nameOfPerson(otherActor); }
    return first ? 'A stranger' : 'a stranger';
  }

  function online() {
    return memo('online', function () {
      var all = [];
      try { all = mp.get(0, 'onlinePlayers'); } catch (e) { return []; }
      // Raw membership also proves disconnects for private save outcomes.
      // Keep it only for this pass, before hiding faces still being created.
      if (tickMemo && Array.isArray(all)) tickMemo.onlineRaw = all;
      all = all || [];
      var chargen = g.__thornswoodChargen;
      if (!chargen || !chargen.hasStoredAppearance) { return all; }
      var out = [];
      for (var i = 0; i < all.length; i++) {
        // Published as publishedForOthers says: a face is stored, or the read
        // threw, because hiding a returning character is the worse mistake.
        var seen = appearanceOf(all[i]);
        if (seen.threw || chargen.hasStoredAppearance(seen.ap)) { out.push(all[i]); }
      }
      return out;
    });
  }

  function actorForProfile(pid) {
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if (profileOf(all[i]) === pid) { return all[i]; }
    }
    return 0;
  }

  /*
    Find somebody by what a person typed, or by the form id the crosshair gave.

    THE FORM ID IS THE ONE THAT MATTERS and the name is the fallback. A key
    press while looking at somebody sends a hex form id, which is exact. A
    typed name is a convenience for the chat and is matched case insensitively
    on a prefix, so two people called Bjorn are an ambiguity rather than a
    coin toss.
  */
  function findPerson(whoever) {
    var want = String(whoever || '').trim();
    if (!want) { return { actorId: 0, why: 'Who?' }; }

    var all = online();
    var asId = parseInt(want, 16);
    if (isFinite(asId) && asId > 0) {
      for (var i = 0; i < all.length; i++) {
        if (all[i] === asId) { return { actorId: all[i], why: '' }; }
      }
    }

    var low = want.toLowerCase();
    var exact = [], part = [];
    for (var j = 0; j < all.length; j++) {
      var n = nameOfPerson(all[j]).toLowerCase();
      if (n === low) { exact.push(all[j]); }
      else if (n.indexOf(low) === 0) { part.push(all[j]); }
    }
    var hit = exact.length ? exact : part;
    if (hit.length === 1) { return { actorId: hit[0], why: '' }; }
    if (hit.length > 1) {
      return { actorId: 0, ambiguous: true, why: 'More than one person here answers to that. Look at them and press the key instead.' };
    }
    return { actorId: 0, why: 'Nobody here by that name.' };
  }

  // ------------------------------------------------------- what is near --
  /*
    WHO IS CLOSE ENOUGH TO LOOK AT, published to each person's own client.

    The client cannot ask "is this a person", so it is told. One entry per
    person in the same cell and within reach, keyed by the form id the
    crosshair will hand back, carrying their name and what they already are to
    you, so the prompt can say "Remove friend" rather than "Add friend"
    without a round trip.

    EDGE TRIGGERED ON A SIGNATURE. This is a property and updateOwner runs
    every frame, so the script compares a string and does nothing the rest of
    the time; and the server only writes when the signature changes, so
    standing still in a room costs one build and no writes.
  */
  var nearWas = {};

  function nearScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodNearAt === v.at) { return; }',
      '    st.thornswoodNearAt = v.at;',
      // The plugin reads this. updateOwner bodies are compiled with
      // new Function in the client's own global, so this is the same
      // globalThis a plugin sees; see the note over thornswoodCatchFire.
      '    try { globalThis.thornswoodNear = v.w || {};',
      '      globalThis.thornswoodHideAllNames = v.hideAll ? 1 : 0;',
      '      globalThis.thornswoodSocialServerId = ctx.getFormIdInServerFormat;',
      // And back (#2474): the voice feed's marks and words are keyed by the
      // server's id, and the plugin draws them over this machine's reference.
      '      globalThis.thornswoodSocialClientId = ctx.getFormIdInClientFormat;',
      '    } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  function nearTick() {
    var all = online();
    if (!all.length) { return; }

    // Position and cell once per person per tick, rather than once per pair,
    // and the same read the party list and together() use this pass (#5283).
    var at = [];
    for (var i = 0; i < all.length; i++) {
      var id = all[i];
      var spot = whereIs(id);
      var pos = spot.pos, cell = spot.cell;
      if (!pos || !cell) { continue; }
      /*
        And the scar they agreed to (#1383): injury.md, a line other people
        are told when they look at you. The look prompt draws it.
      */
      // And whether they have a wound somebody could tend (#1383): the look
      // prompt's Tend their wounds. Both off one read of their injury record
      // (lookOf), not one each (#5283).
      var scar = '', care = false, down = false, why = '';
      try {
        var look = (g.__thornswoodHurt && g.__thornswoodHurt.lookOf) ? g.__thornswoodHurt.lookOf(id) : null;
        if (look) { scar = look.scar; care = !!look.care; down = !!look.down; why = look.why; }
      } catch (eLook) { scar = ''; care = false; down = false; why = ''; }
      var tools = g.__thornswoodStaffTools;
      var invisible = !!(tools && tools.isInvisible && tools.isInvisible(id));
      /*
        And their fame (#8111): the titles and renown a tier 5 clear gave
        them, shown to anybody who looks at them, a stranger too.
      */
      var fame = '';
      try { fame = (g.__thornswoodLegends && g.__thornswoodLegends.fameOf) ? g.__thornswoodLegends.fameOf(id) : ''; } catch (eFame) { fame = ''; }
      var disguise = g.__thornswoodDisguise;
      if (disguise && disguise.worn(profileOf(id))) { scar = ''; fame = ''; }
      at.push({ id: id, pos: pos, cell: cell, pid: profileOf(id), name: nameOfPerson(id), scar: scar, care: care, down: down, why: why, invisible: invisible, fame: fame });
    }

    var reach = SOCIAL.nearReach * SOCIAL.nearReach;
    // Whether the look prompt offers "Let sleep here" (#1603). See sleepMark
    // in the beds, in the property block.
    var beds = g.__thornswoodBeds;
    // Whether it offers "Hand over the letter" (#1595): who carries a letter
    // for whom, read once a tick. See lettersCarried in the property block.
    var props = g.__thornswoodProperty;
    var letters = (props && props.lettersCarried) ? props.lettersCarried() : null;
    // And whether it offers a Master "Take on as apprentice" (#1634). See
    // takeOnMark in the character block. Share only the records this pass
    // needs, whether someone is a Master, a learner or both (#11220).
    var ch = g.__thornswoodCharacter;
    var apprenticeships = new Map();
    // And the spells they could teach them, for Teach a spell in the Esc
    // menu (#10541). See teachMark in magic-for-others.ts.
    var forOthers = g.__thornswoodMagicForOthers;
    // And whether it offers "Dye their hair" (#2675): you carry a dye.
    var dyes = g.__thornswoodHairDye;
    // And whether K reads a contract they wrote you (#4561). See waitingFrom
    // in the contracts block.
    var contracts = g.__thornswoodContracts;
    // And whether it offers a guard Cuff or Uncuff (#10365).
    var cuffs = g.__thornswoodCuffs;
    for (var a = 0; a < at.length; a++) {
      var me = at[a];
      var s = read(me.id) || fresh();
      var dyeing = -1;   // asked once, and only with somebody near
      var cuffing = -1;  // the same, and only with somebody free near
      var party = partyOf(me.pid);
      var teacher = null;   // #11220: read only for a visible person in reach
      var mage = null;   // asked once, and only with somebody near
      var w = {};
      for (var b = 0; b < at.length; b++) {
        if (a === b) { continue; }
        var them = at[b];
        // Staff on /invisible are on nobody's near list: no name tag, and no
        // look prompt or its buttons when somebody's crosshair finds them.
        // Hiding only the name (h) left the prompt opening on an empty spot.
        if (them.invisible) { continue; }
        if (them.cell !== me.cell) { continue; }
        var dx = them.pos[0] - me.pos[0];
        var dy = them.pos[1] - me.pos[1];
        var dz = them.pos[2] - me.pos[2];
        if ((dx * dx + dy * dy + dz * dz) > reach) { continue; }
        // n: their name if they are your friend, Stranger if not (#7476),
        // or in a disguise, which shows no scar and no fame either (#10549).
        var knows = sees(s, them.pid);
        w[them.id.toString(16)] = {
          n: knows ? them.name : STRANGER,
          p: them.pid,
          f: knows ? 1 : 0,
          m: s.muted[them.pid] ? 1 : 0,
          h: (s.namesAll || (s.namesOff && s.namesOff[them.pid])) ? 1 : 0,
          y: (party && party.members.indexOf(them.pid) !== -1) ? 1 : 0,
          s: (beds && beds.mark) ? beds.mark(me.pid, them.pid, me.cell) : 0
        };
        // c, not s: s is the holder's sleep key (#1603).
        if (them.scar) { w[them.id.toString(16)].c = them.scar; }
        // w: what anybody can see is wrong with them, under the name on the prompt.
        if (them.why) { w[them.id.toString(16)].w = them.why; }
        // fm: their titles and renown (#8111), for the look prompt and Near you.
        if (them.fame) { w[them.id.toString(16)].fm = them.fame; }
        // d: you carry a letter for them, and the prompt offers to hand it over (#1595).
        // The character the letter is for, by profile, not by name (#4834).
        if (letters && letters.carries(me.pid, them.pid)) { w[them.id.toString(16)].d = 1; }
        // a: the halves this Master could take them on in (#1634).
        if (teacher === null) { teacher = (ch && ch.masterRecord && ch.masterRecord(me.id, apprenticeships)) || false; }
        var canTake = teacher ? ch.takeOnMark(teacher, them.id, apprenticeships) : null;
        if (canTake) { w[them.id.toString(16)].a = canTake; }
        // ts: the spells you could teach them (#10541).
        if (forOthers) {
          if (mage === null) { mage = forOthers.teacherRecord(me.id) || false; }
          var teach = mage ? forOthers.teachMark(mage, them.id) : null;
          if (teach) { w[them.id.toString(16)].ts = teach; }
        }
        // t: they have a wound to tend, and the prompt offers it (#1383).
        if (them.care) { w[them.id.toString(16)].t = 1; }
        // dn: they are down, and the prompt offers anybody Open their pack (#9546).
        if (them.down) { w[them.id.toString(16)].dn = 1; }
        // cf: they are in cuffs, and you are a guard who may take them off (#10365).
        if (cuffs && cuffs.canFree && cuffs.canFree(me.id, them.id)) { w[them.id.toString(16)].cf = 1; }
        // cu: they are not, and you are a guard with a pair who can cuff here.
        if (cuffs && cuffs.mayCuff && !cuffs.isCuffed(them.id)) {
          if (cuffing < 0) { cuffing = cuffs.mayCuff(me.id, me.pid) ? 1 : 0; }
          if (cuffing) { w[them.id.toString(16)].cu = 1; }
        }
        // hd: you carry a hair dye, and the prompt offers to dye theirs (#2675).
        if (dyeing < 0) {
          try { dyeing = (dyes && dyes.carries && dyes.carries(me.id)) ? 1 : 0; } catch (eDy) { dyeing = 0; }
        }
        if (dyeing) { w[them.id.toString(16)].hd = 1; }
        // ct: they wrote you a contract you have not signed, and the prompt's K reads it (#4561).
        if (contracts && contracts.waitingFrom && contracts.waitingFrom(me.pid, them.pid)) { w[them.id.toString(16)].ct = 1; }
      }
      var sig = JSON.stringify(w) + (s.namesAll ? ':all' : '');
      if (nearWas[me.id] === sig) { continue; }
      nearWas[me.id] = sig;
      try { mp.set(me.id, NEAR_PROPERTY, { w: w, hideAll: s.namesAll ? 1 : 0, at: Date.now() }); } catch (e) { }
    }

    // Anybody who has gone offline should not keep a slot in the signature
    // table, or a reconnect would be told nothing is near them.
    var here = {};
    for (var k = 0; k < all.length; k++) { here[all[k]] = true; }
    for (var had in nearWas) {
      if (!Object.prototype.hasOwnProperty.call(nearWas, had)) { continue; }
      if (!here[had]) { delete nearWas[had]; }
    }
  }

  /*
    ---------------------------------------- WHERE YOUR PARTY IS, WHEREVER IT IS

    Patrick, 22 September, asked the party menu to let people "see their name
    tag colour, see them on the map and compass". Those three were the part of
    that message that did not ship with the rest, because none of them can be
    drawn by a browser overlay: a name tag is the client's own text, and the
    compass and the map are the game's.

    ALL THREE NEED THE SAME THING FROM HERE, and it is not what thornswoodNear
    gives. Near is everybody within 2,600 units of you in the same cell, which
    is the right answer for "who am I looking at" and the wrong one for "where
    is my party": the whole point of a marker is that they are somewhere else.
    So this is a second list with no distance and no cell test at all, sent
    only to people who are actually in a party, and empty for everybody else.

    THE FORM ID IS THE IMPORTANT FIELD. The client needs it to find the text
    above their head, which skymp5-client stores by form id in
    sp.storage.idTextNickname, and it is what ties this list to the one thing
    the client can already see.

    ROUNDED TO A HUNDRED UNITS FOR THE SIGNATURE, not for the value. Positions
    move every frame and the signature is what stops this writing a property
    sixty times a second; a hundred units is about a second and a half of
    walking, which is this tick anyway. The coordinates themselves go over
    exactly.
  */
  var partyWas = {};

  function partyScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodPartyAt === v.at) { return; }',
      '    st.thornswoodPartyAt = v.at;',
      // The plugin reads this. updateOwner bodies are compiled with new
      // Function in the client's own global; see the note over nearScript.
      '    try { globalThis.thornswoodPartyAt = v.m || []; } catch (e) { }',
      // And the Party page and the party on the screen: each one's place and health.
      '    ctx.sp.browser.executeJavaScript("window.thornswoodParty&&window.thornswoodParty.setMembers(" + JSON.stringify(v.w || {}) + ")");',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  /* Where a party member is, in words, and their health in percent, for the Party page. */
  function placeOfMember(row) {
    var p = null;
    try { p = mp.get(parseInt(row.a, 16), 'percentages'); } catch (e) { p = null; }
    return { w: placeWords(row.c, row.p), h: p && isFinite(p.health) ? Math.round(100 * Math.max(0, Math.min(1, p.health))) : null };
  }

  function partyTick() {
    var all = online();
    if (!all.length) { return; }

    // Read every position once, rather than once per member per member: the
    // read the Near you list already made this pass (whereIs, #5283).
    var at = {};
    for (var i = 0; i < all.length; i++) {
      var id = all[i];
      try {
        var spot = whereIs(id);
        if (spot.failed) { continue; }
        at[profileOf(id)] = {
          a: id.toString(16),
          n: nameOfPerson(id),
          p: spot.pos || [0, 0, 0],
          c: spot.cell
        };
        var tools = g.__thornswoodStaffTools;
        at[profileOf(id)].invisible = !!(tools && tools.isInvisible && tools.isInvisible(id));
      } catch (e) { }
    }

    for (var j = 0; j < all.length; j++) {
      var who = all[j];
      var mine = profileOf(who);
      var p = partyOf(mine);
      var list = [], about = {};
      var viewer = read(who) || fresh();
      if (p && p.members.length > 1) {
        for (var k = 0; k < p.members.length; k++) {
          var pid = p.members[k];
          var row = at[pid];
          if (!row) { continue; }             // in the party and not online
          if (row.invisible && pid !== mine) { continue; }    // staff on /invisible: no marker that gives them away
          if (!row.w) { row.w = placeOfMember(row); }
          about[pid] = row.w;
          if (pid === mine) { continue; }     // your own arrow is not a marker
          list.push({ a: row.a, id: pid, n: sees(viewer, pid) ? row.n : STRANGER, p: row.p, c: row.c,
                      l: pid === p.leader ? 1 : 0,
                      h: (viewer.namesAll || (viewer.namesOff && viewer.namesOff[pid])) ? 1 : 0 });
        }
      }

      var sig = list.map(function (r) {
        // The name too: a member who becomes a friend is named from then (#7476).
        return r.a + ':' + r.id + ':' + r.n + ':' + r.c + ':' + (r.h ? 'h' : '') + ':' +
               Math.round(r.p[0] / 100) + ',' +
               Math.round(r.p[1] / 100) + ',' +
               Math.round(r.p[2] / 100);
      }).join('|') + JSON.stringify(about);
      if (partyWas[who] === sig) { continue; }
      partyWas[who] = sig;
      try { mp.set(who, PARTY_PROPERTY, { m: list, w: about, at: Date.now() }); } catch (e) { }
    }

    var here = {};
    for (var q = 0; q < all.length; q++) { here[all[q]] = true; }
    for (var had in partyWas) {
      if (!Object.prototype.hasOwnProperty.call(partyWas, had)) { continue; }
      if (!here[had]) { delete partyWas[had]; }
    }
  }

  // -------------------------------------------------------------- offers --
  /*
    A friend request, a party invite and a trade offer are the same thing with
    a different word on it: somebody asked, it stands for a while, and the
    other person says yes or it lapses.

    In memory rather than on the character, because an offer that survived a
    restart would be a request from somebody who is not here any more.
  */
  var offers = {};   // toProfileId -> requests, newest first

  // about: what a book invite is into, for the P prompt (#1591).
  function offer(kind, fromActor, toActor, about) {
    var fromPid = profileOf(fromActor);
    var toPid = profileOf(toActor);
    if (!fromPid || !toPid) { return 'That person is not here.'; }
    if (fromPid === toPid) { return 'That is you.'; }
    if (blockedBetween(fromActor, toActor)) return 'That person is not accepting your requests.';
    // The books service stores one pending invite per recipient. Supersede it
    // here too so an old prompt cannot answer on behalf of a different book.
    var pending = standingOffers(toPid).filter(function (o) {
      return o.kind !== kind || (kind !== 'book' && o.from !== fromPid);
    });
    if (pending.length >= SOCIAL.mostOffers) { return 'That person already has too many requests waiting.'; }
    var id;
    try { id = require('crypto').randomBytes(16).toString('hex'); }
    catch (e) { slog('a social request ID could not be generated'); return 'Requests are unavailable right now.'; }
    // A friend request introduces the asker. Other requests use the name the
    // recipient already knows (#7476).
    pending.unshift({ id: id, kind: kind, from: fromPid,
                      fromName: kind === 'friend' ? nameOfPerson(fromActor) : nameSeenBy(toActor, fromActor),
                      at: Date.now(), about: about ? String(about) : '' });
    offers[toPid] = pending;
    return '';
  }

  function standingOffers(toPid, now) {
    var pending = offers[toPid];
    if (!pending) { return []; }
    if (now === undefined) { now = Date.now(); }
    var live = pending.filter(function (o) { return now - o.at <= SOCIAL.offerFor; });
    if (live.length) { offers[toPid] = live; }
    else { delete offers[toPid]; }
    return live;
  }

  function standingOffer(toPid) {
    return standingOffers(toPid)[0] || null;
  }

  function takeOffer(toPid, id) {
    var pending = standingOffers(toPid);
    var at = id ? pending.findIndex(function (o) { return o.id === id; }) : 0;
    if (at < 0 || at >= pending.length) { return null; }
    var o = pending.splice(at, 1)[0];
    if (!pending.length) { delete offers[toPid]; }
    return o;
  }

  // ------------------------------------------------------------ friends --

  function addFriend(actorId, otherActor) {
    var s = stateOf(actorId);
    var pid = profileOf(otherActor);
    if (!pid) { return 'That person is not here.'; }
    if (!s.friends[pid] && Object.keys(s.friends).length >= SOCIAL.mostFriends) {
      return 'Your friends list is full.';
    }
    s.friends[pid] = { name: nameOfPerson(otherActor), since: Date.now() };
    write(actorId, s);
    return '';
  }

  /*
    BOTH SIDES OR NEITHER (#5428). A friendship is both lists, so the cap of
    120 is asked of both before either is written: the 121st accept is
    refused, and nobody is left on a list with one name in it. Answers null
    when both are written, or the two lines to say when it is refused.
  */
  function befriend(actorId, otherActor) {
    var mine = stateOf(actorId), theirs = stateOf(otherActor);
    var myPid = profileOf(actorId), theirPid = profileOf(otherActor);
    if (!myPid || !theirPid) { return { mine: 'That person is not here.', theirs: 'That person is not here.' }; }
    var mineFull = !mine.friends[theirPid] && Object.keys(mine.friends).length >= SOCIAL.mostFriends;
    var theirsFull = !theirs.friends[myPid] && Object.keys(theirs.friends).length >= SOCIAL.mostFriends;
    if (mineFull) {
      // Said to the asker, who learns the name only when they are friends
      // (#7476), and this refusal makes them none (#10963).
      return { mine: 'Your friends list is full.', theirs: nameInLine(otherActor, actorId, true) + '\'s friends list is full.' };
    }
    if (theirsFull) {
      return { mine: nameOfPerson(otherActor) + '\'s friends list is full.', theirs: 'Your friends list is full.' };
    }
    addFriend(actorId, otherActor);
    addFriend(otherActor, actorId);
    // Both learn the other's name now, over their heads too (#7476).
    knownPass();
    return null;
  }

  /*
    REMOVING A FRIEND ENDS EVERY SHARE WITH THEM (#4519). A share is a flag
    on your journal (journal.shared) or on one page (page.shared), and
    sharedWithMe reads the flags as they are. So the flags go in the same
    write as the friend: they read nothing of yours from then on, a page
    you write later included, and a friend added again starts with nothing
    shared.
  */
  function dropFriend(actorId, pid) {
    var s = stateOf(actorId);
    if (!s.friends[pid]) { return false; }
    delete s.friends[pid];
    endShares(s, function (k) { return String(k) === String(pid); });
    if (!write(actorId, s)) { return null; }
    knownPass();
    return true;
  }

  // Ends each share of this record's journals, of a whole journal or of one
  // page, with a profile that gone(pid) answers true for; answers how many.
  function endShares(s, gone) {
    var n = 0;
    for (var i = 0; i < s.journals.length; i++) {
      var book = s.journals[i];
      var flags = [book.shared];
      for (var p = 0; p < (book.pages || []).length; p++) { flags.push(book.pages[p].shared); }
      for (var f = 0; f < flags.length; f++) {
        if (!flags[f] || typeof flags[f] !== 'object') { continue; }
        for (var k in flags[f]) {
          if (Object.prototype.hasOwnProperty.call(flags[f], k) && gone(k)) { delete flags[f][k]; n++; }
        }
      }
    }
    return n;
  }

  function isFriend(actorId, pid) {
    var s = read(actorId);
    return !!(s && s.friends[pid]);
  }

  // -------------------------------------------------------------- mutes --
  /*
    MUTE IS THE SERVER'S TO REMEMBER AND THE CLIENT'S TO DO.

    The gain node that would silence somebody is in thornswood-voice.js, in
    the overlay, one per peer, already built and already being written to five
    times a second by the distance mixing. So the server keeps the list, sends
    it to the owner with everything else, and the page multiplies by zero.

    It is NOT a server side mute: the server never sees audio, and a mute the
    server enforced would be a mute everybody got, which is a moderation tool
    and not what was asked for.
  */
  function blockedBetween(a, b) {
    var left = read(a), right = read(b);
    return !!(left && left.blocked && left.blocked[profileOf(b)] ||
      right && right.blocked && right.blocked[profileOf(a)]);
  }
  function setBlocked(actorId, pid, name, on) {
    if (!pid || pid === profileOf(actorId)) return false;
    var s = stateOf(actorId);
    if (!s.blocked) s.blocked = {};
    if (on) {
      s.blocked[pid] = name || true;
      s.muted[pid] = name || true;
      s.textOff[pid] = name || true;
    } else {
      delete s.blocked[pid];
    }
    if (!write(actorId,s)) return false;
    if (on) {
      var mine = profileOf(actorId);
      [mine,pid].forEach(function (recipient) {
        var sender = recipient === mine ? pid : mine;
        var keep = standingOffers(recipient).filter(function (o) { return o.from !== sender; });
        if (keep.length) offers[recipient] = keep; else delete offers[recipient];
      });
    }
    pushMutes();
    return true;
  }
  function effectiveMute(actorId, s, field) {
    var out = Object.assign({}, s[field] || {});
    var mine = profileOf(actorId);
    var reverse = memo('reverseBlocks', function () {
      var result = {};
      online().forEach(function (other) {
        var theirs = read(other);
        if (!theirs || !theirs.blocked) return;
        var pid = profileOf(other);
        Object.keys(theirs.blocked).forEach(function (target) {
          if (theirs.blocked[target]) (result[target] || (result[target] = [])).push(pid);
        });
      });
      return result;
    });
    (reverse[mine] || []).forEach(function (other) { out[other] = true; });
    /*
      MUTE ALL STRANGERS. A stranger is anybody who is not a friend, the same
      people whose name reads Stranger. Worked out over who is on, so somebody
      who logs in or stops being a friend is covered, and a new friend is
      heard; each person's own switch is left as it was.
    */
    if (field === 'muted' && s.strangersOff) {
      online().forEach(function (other) {
        var pid = profileOf(other);
        if (pid && pid !== mine && !s.friends[pid]) { out[pid] = true; }
      });
    }
    return out;
  }
  // The switches answer their saved setting, or null when the write fails.
  function toggleMute(actorId, pid, name) {
    var s = stateOf(actorId);
    var on = !s.muted[pid];
    if (on) { s.muted[pid] = name || true; } else { delete s.muted[pid]; }
    if (!write(actorId, s)) { return null; }
    pushMutes();
    return on;
  }

  function setStrangersOff(actorId, on) {
    var s = stateOf(actorId);
    s.strangersOff = !!on;
    if (!write(actorId, s)) { return null; }
    pushMutes();
    return s.strangersOff;
  }

  function toggleText(actorId, pid, name) {
    var s = stateOf(actorId);
    if (!s.textOff) { s.textOff = {}; }
    var on = !s.textOff[pid];
    if (on) { s.textOff[pid] = name || true; } else { delete s.textOff[pid]; }
    if (!write(actorId, s)) { return null; }
    pushMutes();
    return on;
  }

  function toggleName(actorId, pid, name) {
    var s = stateOf(actorId);
    if (!s.namesOff) { s.namesOff = {}; }
    var on = !s.namesOff[pid];
    if (on) { s.namesOff[pid] = name || true; } else { delete s.namesOff[pid]; }
    return write(actorId, s) ? on : null;
  }

  function toggleNamesAll(actorId) {
    var s = stateOf(actorId);
    s.namesAll = !s.namesAll;
    return write(actorId, s) ? s.namesAll : null;
  }

  /*
    VOICE AS WORDS, P'S TWO SWITCHES (#7845, decided on #2475 and #4605,
    18 Oct). "Show my voice as words" (share) starts off and "See other
    people's words" (see) starts on, both kept on the character. The server
    only keeps them: the game's chat connection tells the voice service on
    each new connection and whenever one changes (setCaptions in
    game/ui/thornswood-chat.js, from the view's captions), because the
    service forgets them when the person's last connection closes.
    Set to the state the button shows, not flipped, so two presses that
    cross with a push still land where the second one said.
  */
  function setCaptions(actorId, which, on) {
    var s = stateOf(actorId);
    if (which === 'share') { s.captionShare = !!on; } else { s.captionSee = !!on; }
    return write(actorId, s) ? !!on : null;
  }

  /*
    The name beside a switch, for somebody who may be no friend and may have
    logged off (#1628): the person in the world, then the friend list's, then
    the name the switch was turned on with. The world's first (#1695): the
    list keeps the name a friend had the day you became friends, and a friend
    whose character ended comes back as the same profile on a new one.
  */
  function knownName(s, pid) {
    // Somebody who is no friend is a stranger, here or not (#7476).
    if (!s.friends[pid]) { return STRANGER; }
    var a = actorForProfile(pid);
    if (a) { return nameOfPerson(a); }
    var f = s.friends[pid];
    if (f && f.name) { return String(f.name); }
    var kept = [s.muted, s.textOff, s.namesOff];
    for (var i = 0; i < kept.length; i++) {
      if (kept[i] && typeof kept[i][pid] === 'string') { return kept[i][pid]; }
    }
    return '';
  }

  /*
    A friend on the list, or somebody standing here. Voice, text and a hidden
    name are kept on the character, so a friend who has logged off can still
    be named. The P panel sends a profile id: a friend, somebody near, or
    somebody on the Muted and hidden list, who may be neither (#1628).
  */
  function resolveKnown(actorId, who) {
    var s = stateOf(actorId);
    var want = String(who || '').trim();
    if (!want) { return { pid: 0, name: '', why: 'Who?' }; }
    var asNum = Number(want);
    if (String(asNum) === want && asNum > 0) {
      if (asNum === profileOf(actorId)) { return { pid: 0, name: '', why: 'That is you.' }; }
      return { pid: asNum, name: knownName(s, asNum) || 'somebody', why: '' };
    }
    var low = want.toLowerCase();
    var hits = [];
    for (var pid in s.friends) {
      if (!Object.prototype.hasOwnProperty.call(s.friends, pid)) { continue; }
      var row = s.friends[pid];
      var fn = String((row && row.name) || '');
      var folded = fn.toLowerCase();
      if (folded && (folded === low || folded.indexOf(low) === 0)) {
        hits.push({ pid: Number(pid), name: fn });
      }
    }
    if (hits.length === 1) { return { pid: hits[0].pid, name: hits[0].name, why: '' }; }
    if (hits.length > 1) { return { pid: 0, name: '', why: 'More than one friend by that name.' }; }
    var target = findPerson(want);
    if (!target.actorId) { return { pid: 0, name: '', why: target.why || 'Nobody here by that name.' }; }
    if (target.actorId === actorId) { return { pid: 0, name: '', why: 'That is you.' }; }
    // A typed name finds only somebody whose name you know: a stranger's
    // real name, or its first letters, gets the same answer as a name nobody
    // has (#11045). The form id the look prompt sends still finds anyone.
    var byForm = parseInt(want, 16) === target.actorId;
    if (!byForm && !knowsName(actorId, target.actorId)) { return { pid: 0, name: '', why: 'Nobody here by that name.' }; }
    return { pid: profileOf(target.actorId), name: nameSeenBy(actorId, target.actorId), why: '' };
  }

  /*
    A friend on your list, by the profile id the P panel's friend row sends
    (#1695), and whoever that profile is playing now. The list keys a friend
    by profile and keeps only the name they had the day you became friends,
    so a name sent from the row missed a friend on a new character, and could
    find somebody else who answers to it. A friend who is not in the world is
    said to be away, not looked for by name.
  */
  function friendNow(actorId, pid) {
    var s = stateOf(actorId);
    if (!s.friends[pid]) { return { actorId: 0, why: 'They are not on your friends list.' }; }
    var a = actorForProfile(pid);
    if (!a) { return { actorId: 0, why: (knownName(s, pid) || 'That friend') + ' is not in the world right now.' }; }
    return { actorId: a, why: '' };
  }

  /*
    THE PERSONAL MUTE LISTS, TO THE VOICE SERVICE. Text off (/textmute) and
    voice off (/voicemute, #7845), each the whole map, listener profile to
    the speaker profiles they switched off, for everybody online. The
    service needs them only for what it sends: a typed line and a caption
    go nowhere near a listener who turned that speaker off. The sound
    itself is the listener's own page (toggleMute). Each list goes when it
    changed, from a switch or a pass of the tick, both from here.
  */
  var MUTE_LISTS = [
    { field: 'textOff', path: '/textmute', sig: '' },
    { field: 'muted', path: '/voicemute', sig: '' }
  ];

  function muteMap(field) {
    var by = {};
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var s = read(all[i]);
      var kept = s && effectiveMute(all[i],s,field);
      if (!kept) { continue; }
      var list = [];
      for (var k in kept) {
        if (!Object.prototype.hasOwnProperty.call(kept, k)) { continue; }
        if (kept[k]) { list.push(Number(k)); }
      }
      if (list.length) { by[profileOf(all[i])] = list; }
    }
    return by;
  }

  function postMutes(http, path, body) {
    try {
      var req = http.request({
        host: '127.0.0.1', port: voicePort(), path: path, method: 'POST', timeout: 2000,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }
      }, function (res) { try { res.resume(); } catch (e2) { } });
      req.on('error', function () { });
      req.on('timeout', function () { req.destroy(); });
      req.end(body);
    } catch (e3) { }
  }

  function pushMutes() {
    var http;
    try { http = require('http'); } catch (e) { return; }
    for (var m = 0; m < MUTE_LISTS.length; m++) {
      var one = MUTE_LISTS[m];
      var by = muteMap(one.field);
      var sig = JSON.stringify(by);
      if (sig === one.sig) { continue; }
      one.sig = sig;
      postMutes(http, one.path, JSON.stringify({ by: by }));
    }
  }

  /*
    WHOSE NAMES EACH GAME IS TOLD (#7476), see WHOSE NAME YOU KNOW above.

    For each character in the world, the actors of the friends on their list
    who are in the world too. The engine keeps one set per character and
    tells their game those names and Stranger for everybody else, over the
    head, on the crosshair and in the console. A set is written only when it
    changed, and again after somebody goes and comes back, so a game that
    reconnects is told its set afresh. The voice service is told the same by
    profile, for the chat (knownOf).

    Run every tick and at once when a list changes (befriend, dropFriend), so
    an accepted request shows the names over both heads where they stand.
  */
  var knownWas = {};

  function knownPass() {
    var all = online();
    var by = {};
    var here = {};
    for (var i = 0; i < all.length; i++) {
      var listener = all[i];
      here[listener] = true;
      var s = read(listener) || fresh();
      var ids = [];
      var pids = [];
      for (var j = 0; j < all.length; j++) {
        if (all[j] === listener) { continue; }
        var pid = profileOf(all[j]);
        if (pid && sees(s, pid)) { ids.push(all[j]); pids.push(pid); }
      }
      ids.sort(function (a, b) { return a - b; });
      pids.sort(function (a, b) { return a - b; });
      var mine = profileOf(listener);
      if (mine) { by[mine] = pids; }
      var sig = ids.join(',');
      if (knownWas[listener] === sig || !engineTellsNames) { continue; }
      try { mp.setKnownNames(listener, ids); knownWas[listener] = sig; }
      catch (e) { slog('could not tell the engine whose names', listener.toString(16), 'knows:', e); }
    }
    for (var had in knownWas) {
      if (!Object.prototype.hasOwnProperty.call(knownWas, had)) { continue; }
      if (!here[had]) { delete knownWas[had]; }
    }
    knownBy = by;
  }

  /*
    The voice service's copy, by profile, for the chat: the voice feed sends
    each person's row with the profiles whose names they know (knownOf), five
    times a second with where they stand, so a voice service that restarts
    has it again on its first feed.
  */
  var knownBy = {};
  function knownOf(pid) { return knownBy[pid] || []; }

  // ------------------------------------------------------------ parties --
  /*
    A PARTY COMES THROUGH A RESTART. See the block comment. Every change is
    written whole to private/parties.json: who is in it, by profile id and the
    character they joined as, and who leads. Nothing else is, so whoever is
    not on after a restart is counted as away from when the server came up.

    p.chosen is who leads. While they are away p.leader, which everything else
    reads, is the first member who is on, and it is theirs again when they are
    back. A member who comes back as another character has left.

    Held as one table of parties rather than a field on each character,
    because every question anybody asks of a party is about the whole of it:
    who is in it, is anybody near me, dissolve it. A field per member would be
    the same facts written five times and five chances to disagree.
  */
  var parties = {};      // partyId -> { leader, chosen, members: [pid], as: { pid: actorId }, at }
  var inParty = {};      // pid -> partyId
  var nextParty = 1;
  var partyAway = {};    // pid -> when a member was first seen not to be on
  var partiesOk = true;  // false while the file is there and cannot be read: it is left as it is

  function partiesPath() {
    var priv = 'private';
    try { var st = mp.getServerSettings(); if (st && typeof st.privDir === 'string' && st.privDir) { priv = st.privDir; } } catch (e) { /* the default folder */ }
    return priv.replace(/[\\/]+$/, '') + '/parties.json';
  }
  function saveParties() {
    if (!partiesOk) { return; }
    try {
      var rows = Object.keys(parties).map(function (id) {
        var p = parties[id];
        return { leader: p.chosen, at: p.at, members: p.members.map(function (m) { return { p: m, a: p.as[m] || 0 }; }) };
      });
      mp.writeFileWhole(partiesPath(), JSON.stringify({ version: 1, parties: rows }));
    } catch (e) { slog('the parties were not saved, so a restart now ends them:', e); }
  }
  function loadParties() {
    var raw = null, file = partiesPath();
    function id(n) { return Number.isSafeInteger(n) && n > 0; }
    try { raw = require('fs').readFileSync(file, 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { partiesOk = false; slog('could not read', file + ', so a restart ends parties until it is fixed:', e); }
      return;
    }
    try {
      var doc = JSON.parse(String(raw)), seen = {};
      if (!doc || doc.version !== 1 || !Array.isArray(doc.parties)) { throw new Error('not version 1'); }
      doc.parties.forEach(function (row) {
        if (!row || !id(row.at) || !Array.isArray(row.members) || row.members.length < 2 || row.members.length > SOCIAL.mostParty ||
            !row.members.every(function (m) { var ok = m && id(m.p) && Number.isSafeInteger(m.a) && m.a >= 0 && !seen[m.p]; if (ok) { seen[m.p] = true; } return ok; }) ||
            !row.members.some(function (m) { return m.p === row.leader; })) { throw new Error('a party does not read'); }
      });
      doc.parties.forEach(function (row) {
        var key = 'p' + (nextParty++), p = { leader: row.leader, chosen: row.leader, members: [], as: {}, at: row.at };
        row.members.forEach(function (m) { p.members.push(m.p); if (m.a) { p.as[m.p] = m.a; } inParty[m.p] = key; });
        rotatePartyIntent(p, true);
        parties[key] = p;
      });
    } catch (e2) { partiesOk = false; slog(file, 'is refused and left as it is, so a restart ends parties until it is fixed:', e2); }
  }

  // Public only to party owners. These bind an intent, never grant authority.
  // Retire the UI capability on entropy failure; ordinary party play continues.
  function rotatePartyIntent(p, creating) {
    p.intentVersion = '';
    try {
      var crypto = require('crypto');
      if (creating) p.intentId = crypto.randomBytes(24).toString('hex');
      p.intentVersion = crypto.randomBytes(24).toString('hex');
    } catch (e) { slog('party confirmation is unavailable'); }
  }

  function partyOf(pid) {
    var id = inParty[pid];
    if (!id) { return null; }
    var p = parties[id];
    if (!p) { delete inParty[pid]; return null; }
    return p;
  }

  function joinParty(leaderPid, pid) {
    var p = partyOf(leaderPid);
    if (!p) {
      var id = 'p' + (nextParty++);
      p = { leader: leaderPid, chosen: leaderPid, members: [leaderPid], as: {}, at: Date.now() };
      p.as[leaderPid] = actorForProfile(leaderPid);
      rotatePartyIntent(p, true);
      parties[id] = p;
      inParty[leaderPid] = id;
    }
    if (p.members.length >= SOCIAL.mostParty) { return 'That party is full.'; }
    if (p.members.indexOf(pid) !== -1) { return 'They are already with you.'; }
    leaveParty(pid);
    rotatePartyIntent(p, false);
    p.members.push(pid);
    p.as[pid] = actorForProfile(pid);
    inParty[pid] = inParty[leaderPid];
    saveParties();
    return '';
  }

  function leaveParty(pid) {
    var p = partyOf(pid);
    if (!p) { return false; }
    var id = inParty[pid];
    var at = p.members.indexOf(pid);
    rotatePartyIntent(p, false);
    if (at !== -1) { p.members.splice(at, 1); }
    delete inParty[pid];
    delete p.as[pid];
    delete partyAway[pid];
    if (p.chosen === pid) { p.chosen = p.leader !== pid ? p.leader : p.members.filter(actorForProfile)[0] || p.members[0] || 0; }
    if (p.leader === pid) { p.leader = p.chosen; }
    // A party of one is not a party.
    if (p.members.length < 2) {
      for (var i = 0; i < p.members.length; i++) { delete inParty[p.members[i]]; delete partyAway[p.members[i]]; }
      delete parties[id];
    }
    saveParties();
    return true;
  }

  /*
    Who of each party is on, once a pass; here is { pid: actorId }. Somebody
    away keeps their place for SOCIAL.partyAwayFor, and the lead stands with
    somebody who is on until whoever has it is back.
  */
  function partyPlaces(here, now) {
    for (var member in inParty) {
      if (!Object.prototype.hasOwnProperty.call(inParty, member)) { continue; }
      var pid = Number(member), p = partyOf(pid);
      if (!p) { continue; }
      if (here[pid]) {
        delete partyAway[pid];
        if (!p.as[pid]) { p.as[pid] = here[pid]; saveParties(); }
        else if (p.as[pid] !== here[pid]) { leaveParty(pid); }
      } else if (!partyAway[pid]) { partyAway[pid] = now; }
      else if (now - partyAway[pid] >= SOCIAL.partyAwayFor) { leaveParty(pid); }
    }
    for (var id in parties) {
      if (!Object.prototype.hasOwnProperty.call(parties, id)) { continue; }
      var party = parties[id];
      var lead = here[party.chosen] ? party.chosen : party.members.filter(function (m) { return here[m]; })[0] || party.chosen;
      if (lead !== party.leader) { rotatePartyIntent(party, false); party.leader = lead; pushMembers(party.members.slice()); }
    }
  }

  function partyMember(actorId, who) {
    var mine = profileOf(actorId);
    var p = partyOf(mine);
    if (!p) { return { pid: 0, why: 'You are not in a party.' }; }
    var want = String(who || '').trim();
    if (!want) { return { pid: 0, why: 'Who?' }; }
    var asNum = Number(want);
    if (String(asNum) === want) {
      if (p.members.indexOf(asNum) === -1) { return { pid: 0, why: 'They are not in your party.' }; }
      return { pid: asNum, why: '' };
    }
    var low = want.toLowerCase();
    var hits = [];
    for (var i = 0; i < p.members.length; i++) {
      var them = actorForProfile(p.members[i]);
      var nm = them ? nameOfPerson(them).toLowerCase() : '';
      if (nm && (nm === low || nm.indexOf(low) === 0)) { hits.push(p.members[i]); }
    }
    if (hits.length === 1) { return { pid: hits[0], why: '' }; }
    if (hits.length > 1) { return { pid: 0, why: 'More than one person in the party by that name.' }; }
    return { pid: 0, why: 'They are not in your party.' };
  }

  function pushMembers(pids) {
    for (var i = 0; i < pids.length; i++) {
      var actor = actorForProfile(pids[i]);
      if (actor) { push(actor); }
    }
  }

  function kickParty(leaderPid, whoPid) {
    var p = partyOf(leaderPid);
    if (!p) { return 'You are not in a party.'; }
    if (p.leader !== leaderPid) { return 'Only the leader can do that.'; }
    if (whoPid === leaderPid) { return 'Leave, or disband, rather than kicking yourself.'; }
    if (p.members.indexOf(whoPid) === -1) { return 'They are not in your party.'; }
    var left = p.members.slice();
    leaveParty(whoPid);
    pushMembers(left);
    return '';
  }

  function leadParty(leaderPid, whoPid) {
    var p = partyOf(leaderPid);
    if (!p) { return 'You are not in a party.'; }
    if (p.leader !== leaderPid) { return 'Only the leader can do that.'; }
    if (p.members.indexOf(whoPid) === -1) { return 'They are not in your party.'; }
    if (p.leader === whoPid) { return 'They already lead this party.'; }
    rotatePartyIntent(p, false);
    p.leader = p.chosen = whoPid;
    saveParties();
    pushMembers(p.members.slice());
    return '';
  }

  function disbandParty(leaderPid) {
    var p = partyOf(leaderPid);
    if (!p) { return 'You are not in a party.'; }
    if (p.leader !== leaderPid) { return 'Only the leader can do that.'; }
    var id = inParty[leaderPid];
    var left = p.members.slice();
    for (var i = 0; i < left.length; i++) { delete inParty[left[i]]; delete partyAway[left[i]]; }
    delete parties[id];
    saveParties();
    pushMembers(left);
    return '';
  }

  function partyIntent(p) {
    return p && /^[a-f0-9]{48}$/.test(p.intentId || '') && /^[a-f0-9]{48}$/.test(p.intentVersion || '')
      ? { id: p.intentId, version: p.intentVersion } : null;
  }

  function confirmPartyAction(pid, action, id, version, whoPid) {
    var p = partyOf(pid);
    var current = partyIntent(p);
    if (!current || current.id !== id || current.version !== version) {
      return 'The party changed. Review the current party and press again.';
    }
    // The canonical operations still enforce leader and exact membership.
    if (action === 'disband') return disbandParty(pid);
    if (action === 'kick') return kickParty(pid, whoPid);
    return 'That party action is not available.';
  }

  /*
    Is anybody from your party standing with you.

    This is what the experience bonus is paid on, rather than on being in a
    party at all: a bonus for being listed together is a checkbox everybody
    ticks once, and a bonus for BEING together is a reason to travel together,
    which is the thing Blade and Patrick were both after.
  */
  function partyNear(actorId) {
    var pid = profileOf(actorId);
    var p = partyOf(pid);
    if (!p || p.members.length < 2) { return 0; }
    var n = 0;
    for (var i = 0; i < p.members.length; i++) {
      if (p.members[i] === pid) { continue; }
      var them = actorForProfile(p.members[i]);
      if (them && together(actorId, them)) { n++; }
    }
    return n;
  }

  /*
    Are these two people together (#5046): in the same interior, or outdoors
    in the same worldspace and within nearReach of each other, the reach the
    Near you list already uses for "near you". Until 27 Nov 2026 this was the
    same cell description alone, and outdoors that is the whole worldspace:
    two people a hold apart in Tamriel counted as together for the party's
    work share, the party panel and a bard's rest bonus (needs block,
    bardNear, which asks this).
  */
  function whereIs(actorId) {
    return memo('w' + actorId, function () {
      try {
        return { cell: String(mp.get(actorId, 'worldOrCellDesc') || ''), pos: mp.get(actorId, 'pos') };
      } catch (e) { return { cell: '', pos: null, failed: true }; }
    });
  }
  /* A place in words, for the party's list, a journal's pin and a farm. */
  function placeWords(cell, pos) {
    return g.__thornswoodPlaceName ? g.__thornswoodPlaceName(cell, pos) : '';
  }
  function together(a, b) {
    var x = whereIs(a), y = whereIs(b);
    if (!x.cell || x.cell !== y.cell) { return false; }
    if (!WORLDSPACES.has(x.cell)) { return true; }
    if (!x.pos || !y.pos) { return false; }
    var dx = x.pos[0] - y.pos[0], dy = x.pos[1] - y.pos[1], dz = x.pos[2] - y.pos[2];
    return dx * dx + dy * dy + dz * dz <= SOCIAL.nearReach * SOCIAL.nearReach;
  }

  /** The multiplier work credit is paid at, for somebody with their party. */
  function workBonus(actorId) {
    return partyNear(actorId) > 0 ? (1 + SOCIAL.partyBonus) : 1;
  }

  // ----------------------------------------------------------- journals --
  /*
    Patrick: "J for Journal... multiple journals, pages inside them, and
    sharing either a whole journal or a single page with a friend."

    Stored on the character, because a journal that did not survive a restart
    would be worse than no journal at all. Sharing is by profile id and is
    one directional: sharing a page with somebody puts it in their list of
    things shared with them, and it stays yours.
  */
  function newJournal(actorId, title) {
    var s = stateOf(actorId);
    if (s.journals.length >= SOCIAL.mostJournals) {
      return { why: 'You are carrying as many journals as you can.', full: true };
    }
    // Every /journal new that reaches this is a request of its own (#2135).
    // The panel sends one per press and holds further presses until the
    // journal shows (thornswood-journal.js, #2037), the chat sends a line
    // once, and a command offered again under its id runs once (commandsRun).
    // tests/test-2135-journal-press.js counts it. So there is no time window
    // here: the 2 s one #2037 added guessed at a repeat nothing makes.
    // The id is unique among this person's journals. Two made in the same
    // millisecond drew the same number about once in a thousand, and then
    // every write, share and drop meant for the second went to the first:
    // the gate's test-social failed on it in the merge queue on 15 Nov.
    var base = 'j' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    var id = base;
    for (var n = 2; findJournal(s, id); n++) { id = base + 'x' + n.toString(36); }
    var j = {
      id: id,
      title: String(title || 'Journal').slice(0, 60),
      pages: [], shared: {}, at: Date.now()
    };
    s.journals.push(j);
    if (!write(actorId, s)) { return { why: changeRefused(actorId, 'new', 'The new journal could not be saved.') }; }
    return { journal: j, why: '' };
  }

  /*
    A CHANGE THE RECORD DID NOT TAKE (#11155). The person is told, in words
    that hold whether or not the engine applied it before it failed, and the
    menu is told too, with the journals as they are: it had already drawn the
    new name or access, and was waiting for the new journal, and nothing in
    the journals themselves moves when a save is refused.
  */
  var refusedChanges = {};
  function changeRefused(actorId, what, why) {
    refusedChanges[actorId] = { at: saveSeqNow(), what: what };
    return why;
  }

  function findJournal(s, id) {
    for (var i = 0; i < s.journals.length; i++) {
      if (s.journals[i].id === id) { return s.journals[i]; }
    }
    return null;
  }

  // Each save answer's mark, later than any before it (journalMark).
  // The last receipt survives a hot reload. Keep its counter too, even
  // when several pages save within one clock tick.
  function saveSeqNow() {
    g.__thornswoodJournalSaveSeq = Math.max(Date.now(), (g.__thornswoodJournalSaveSeq || 0) + 1);
    return g.__thornswoodJournalSaveSeq;
  }

  // Kept through a gamemode reload, never persisted. One result per online
  // actor, fenced to the owner/runtime so recycled form ids expose no prose.
  var journalSaves = g.__thornswoodJournalSaveState || (g.__thornswoodJournalSaveState = {});
  function journalSaveState(actorId, create) {
    var profile, runtime;
    try { profile = profileOf(actorId); runtime = mp.getActorRuntimeIdentity(actorId); } catch (e) { return null; }
    if (!Number.isSafeInteger(profile) || !(profile > 0) || typeof runtime !== 'string' || !/^[1-9][0-9]{0,19}$/.test(runtime)) return null;
    var state = journalSaves[actorId];
    if (state && (state.profile !== profile || state.runtime !== runtime)) { delete journalSaves[actorId]; state = null; }
    if (!state && create) state = journalSaves[actorId] = {profile:profile,runtime:runtime,uncertain:false,result:null};
    return state;
  }
  /*
    HOW A PAGE KEEPS ITS LOOK. Bold, a heading, an ink and the rest are marks
    in the text itself, single characters from Unicode's private range that
    nobody can type (thornswood-menu-journal.js has the list). A page without
    one is the plain text it always was. The limit is on what is read, so the
    marks do not count against it; there can be as many of them as letters.
  */
  function lettersOf(text) { return text.replace(/[\uE000-\uF8FF]/g, '').length; }
  function pageTooLong(text) { return lettersOf(text) > SOCIAL.pageChars || text.length > 2 * SOCIAL.pageChars; }

  // A setter can publish a changed page or name locally before queuing it fails.
  // Keep that journal out of print even after a client discards its draft.
  function unconfirmedJournals(actorId) {
    var state = journalSaveState(actorId, false);
    if (!state || !state.uncertain) return [];
    return state.uncertainJournals || (state.result ? [state.result.journalId] : []);
  }
  function unconfirmedPage(state, id) {
    state.uncertain = true;
    if (!state.uncertainJournals) state.uncertainJournals = [];
    if (!state.uncertainJournals.includes(id)) state.uncertainJournals.push(id);
  }
  // A changed title or page queues the owner's whole social record.
  function recordConfirmed(state, digest) {
    state.uncertain = false;
    state.uncertainJournals = [];
    state.confirmedDigest = digest;
  }

  function writePageExact(actorId, journalId, pageId, title, text) {
    if (typeof title !== 'string' || typeof text !== 'string' || title.length > 60 || pageTooLong(text)) {
      return 'That page is too long or invalid. Nothing was saved.';
    }
    var shared=/^shared_([0-9]+)_(.+)$/.exec(journalId);
    if(shared)return sharedJournalWrite(actorId,Number(shared[1]),shared[2],pageId,title,text);
    return writePage(actorId, journalId, pageId, title, text, true);
  }

  function writePage(actorId, journalId, pageId, title, text, exact) {
    var resultState = exact ? journalSaveState(actorId, true) : null;
    if (exact && !resultState) return 'The page save cannot be confirmed right now. Keep your unsaved draft.';
    // Prepare on a clone: a refused property write must not mutate the cached
    // page and publish it as an authoritative successful save.
    var current = exact ? readNow(actorId) : stateOf(actorId);
    if (!current) return 'That journal cannot be read right now. Your draft has not been saved.';
    var s = JSON.parse(JSON.stringify(current));
    var previous = JSON.stringify(s);
    var j = findJournal(s, journalId);
    if (!j) { return 'No such journal.'; }
    /*
      TOO LONG IS REFUSED, NOT CUT (#2563). A cut page was saved short and the
      writer was never told. The panel holds the text box to pageChars and the
      chat socket carries a page this long whole, so a longer one only comes
      from a hand typed line, and it is told how long it is.
    */
    var body = String(text || '');
    if (pageTooLong(body)) {
      return 'That page is too long: ' + lettersOf(body) + ' characters, and a page holds ' +
             SOCIAL.pageChars + '. Nothing was saved.';
    }
    var page = null;
    for (var i = 0; i < j.pages.length; i++) {
      if (j.pages[i].id === pageId) { page = j.pages[i]; break; }
    }
    if (!page) {
      if (j.pages.length >= SOCIAL.mostPages) { return 'That journal is full.'; }
      page = { id: 'p' + Date.now().toString(36) + j.pages.length, shared: {} };
      j.pages.push(page);
    }
    page.title = exact ? title : String(title || 'Page').slice(0, 60);
    page.text = body;
    page.at = Date.now();
    var ok = write(actorId, s);
    var status = ok ? 'saved' : 'refused';
    var digest = '';
    if (ok && resultState) {
      try { digest = require('crypto').createHash('sha256').update(JSON.stringify(s)).digest('hex'); }
      catch (eDigest) { status = 'uncertain'; }
      // An identical-value setter queues nothing. Only our prior successful
      // queue of this exact full snapshot can qualify that no-op as accepted.
      if (JSON.stringify(s) === previous && (!digest || resultState.confirmedDigest !== digest)) status = 'uncertain';
    }
    if (!ok) {
      // The native setter may apply before RequestSave/publication throws.
      // Readback only classifies live state, never proves queued persistence.
      try { if (JSON.stringify(mp.get(actorId, SOCIAL_PROPERTY)) !== previous) status = 'uncertain'; }
      catch (eReadback) { status = 'uncertain'; }
    }
    if (resultState) {
      if (status === 'uncertain') unconfirmedPage(resultState, journalId);
      else if (status === 'saved') recordConfirmed(resultState, digest);
      resultState.result = {journalId:journalId,pageId:page.id,title:page.title,text:body,status:status};
      resultState.seq = saveSeqNow();
      if (pageId === '') {
        resultState.result.newPage = true;
        resultState.result.seq = resultState.seq;
      }
    }
    if (!ok || status === 'uncertain') return status === 'uncertain'
      ? 'The page save could not be confirmed. Keep the unsaved draft and check it before trying again.'
      : 'That page could not be saved. Your draft has not been saved.';
    return '';
  }

  // Only the owner can change the saved pin. Coordinates come from the
  // authoritative actor location, never the journal command or another player.
  function pinJournal(actorId,journalId,pageId,remove){
    var current=readNow(actorId);
    if(!current)return 'That journal is unavailable.';
    var next=JSON.parse(JSON.stringify(current)),book=findJournal(next,journalId);
    var page=book&&book.pages.find(function(p){return p.id===pageId;});
    if(!page)return 'That is not one of your pages.';
    if(remove)delete page.pin;
    else {
      var location=whereIs(actorId);
      if(!location.cell||!Array.isArray(location.pos)||location.pos.length!==3||!location.pos.every(Number.isFinite))return 'Your location could not be read.';
      page.pin={cell:location.cell,pos:location.pos.slice()};
    }
    if(!write(actorId,next))return 'Could not confirm the map pin was changed.';
    return remove?'Map pin removed.':'Your present location is pinned to the page.';
  }

  function titleJournal(actorId, journalId, title) {
    var s = readNow(actorId);
    if (!s) return 'The journal could not be read. Check its name before binding.';
    var book = findJournal(s, journalId);
    if (!book) { return 'No such journal.'; }
    // Keep the previous title intact if the setter refuses the change.
    var journals = s.journals.slice();
    journals[journals.indexOf(book)] = Object.assign({}, book, {title: title.slice(0, 60)});
    if (write(actorId, Object.assign({}, s, {journals: journals}))) {
      var prior = journalSaveState(actorId, false);
      if (prior && book.title !== title.slice(0, 60)) recordConfirmed(prior, '');
      return '';
    }
    // A failed save can still change the live name. As for a page, that
    // name cannot go into print until the journal has been saved again.
    var current = readNow(actorId), kept = current && findJournal(current, journalId);
    if (!kept || kept.title !== book.title) {
      var state = journalSaveState(actorId, true);
      if (state) unconfirmedPage(state, journalId);
    }
    return changeRefused(actorId, 'title', 'The journal name could not be saved. Check it before binding.');
  }

  function dropJournal(actorId, journalId) {
    var s = stateOf(actorId), book = findJournal(s, journalId);
    if (!book) { return 'No such journal.'; }
    s.journals.splice(s.journals.indexOf(book), 1);
    return write(actorId, s) ? '' : changeRefused(actorId, 'drop', 'Throwing the journal away could not be saved.');
  }

  function pushJournalSave(actorId) {
    // A failed input read must not call stateOf's first-use initializer.
    var current = readNow(actorId);
    if (!current) return;
    if (tickMemo) tickMemo['s' + actorId] = current;
    held[actorId] = { pid: profileOf(actorId), s: current };
    push(actorId);
  }

  /*
    Who a share is for. A friend on the list, by the profile id the panel
    sends or by the name stored with them, whether or not they are online.
    Sharing used to ask who is standing here, so a friend who had logged off
    could not be given a page at all.
  */
  function resolveShare(actorId, who) {
    var s = stateOf(actorId);
    var want = String(who || '').trim();
    if (!want) { return { pid: 0, why: 'Share with which friend?' }; }
    var asNum = Number(want);
    if (String(asNum) === want && s.friends[asNum]) { return { pid: asNum, why: '' }; }
    var low = want.toLowerCase();
    var hits = [];
    for (var pid in s.friends) {
      if (!Object.prototype.hasOwnProperty.call(s.friends, pid)) { continue; }
      var row = s.friends[pid];
      var nm = String((row && row.name) || '').toLowerCase();
      if (nm && nm === low) { hits.push(Number(pid)); }
    }
    if (hits.length === 1) { return { pid: hits[0], why: '' }; }
    if (hits.length > 1) { return { pid: 0, why: 'More than one friend by that name.' }; }
    // Everybody online is looked through by the names friends know, and only a
    // friend found that way is an answer: a stranger is answered as nobody, or
    // the answers would spell out strangers' names (#7476, #10967).
    var target = findPerson(want);
    if (!target.actorId || !s.friends[profileOf(target.actorId)]) { return { pid: 0, why: 'Nobody on your friends list by that name.' }; }
    return { pid: profileOf(target.actorId), why: '' };
  }

  function journalAccess(mode) {
    return mode===true?'read':(['read','write','edit','share'].indexOf(mode)>=0?mode:'');
  }
  function mergedAccess(a,b) {
    a=journalAccess(a);b=journalAccess(b);
    if(a==='share'||b==='share')return 'share';
    if(a==='edit'||b==='edit'||(a==='read'&&b==='write')||(a==='write'&&b==='read'))return 'edit';
    return a||b;
  }
  // What a journal can be shared with as a whole: the businesses, factions and
  // courts somebody is in. Who is in one is asked each time, so a member who
  // leaves reads nothing more (R153).
  function journalOffices(pid) {
    var api=g.__thornswoodBooks,property=g.__thornswoodProperty,out=[];
    try {if(api&&api.journalOffices)out=api.journalOffices(pid);}catch(e){slog('could not read the books for journals',e);}
    try {
      var sits=property&&property.officeOf?property.officeOf(pid):null;
      if(sits)(sits.courtOf||[]).forEach(function(hold){out=out.concat([{id:'court-'+hold,name:((property.HOLD_TOWN||{})[hold]||hold)+' Court',kind:'court'}]);});
    } catch(e){slog('could not read the courts for journals',e);}
    return out;
  }
  function officesNow(pid) {
    var here={};
    online().forEach(function(id){journalOffices(profileOf(id)).forEach(function(o){here[o.id]=(here[o.id]||0)+1;});});
    return journalOffices(pid).map(function(o){return Object.assign({},o,{now:here[o.id]||0});});
  }
  function accessFrom(flags,pid,offices) {
    var mode=journalAccess(flags&&flags[pid]);
    (offices||journalOffices(pid)).forEach(function(o){mode=mergedAccess(mode,flags&&flags['office:'+o.id]);});
    return mode;
  }
  function journalSharedAccess(book,page,pid,offices) {
    return mergedAccess(accessFrom(book.shared,pid,offices),page&&accessFrom(page.shared,pid,offices));
  }
  function sharedJournalWrite(actorId,ownerPid,journalId,pageId,title,text) {
    var owner=actorForProfile(ownerPid);
    if(!owner||owner===actorId)return 'The journal owner is not here.';
    var receipt=journalSaveState(actorId,true);
    if(!receipt)return 'The shared save cannot be confirmed right now.';
    var current=readNow(owner);
    if(!current)return 'The journal is unavailable.';
    var s=JSON.parse(JSON.stringify(current)),book=findJournal(s,journalId),mine=profileOf(actorId);
    if(!book)return 'No such shared journal.';
    var page=book.pages.filter(function(p){return p.id===pageId;})[0]||null;
    if(pageId&&!page)return 'No such shared page.';
    var mode=journalSharedAccess(book,page,mine);
    // Write only: your own entries stay yours to correct, and the others are not for you.
    if(mode==='write'&&page&&page.by!==mine)return 'You can only write entries of your own there.';
    if(['write','edit','share'].indexOf(mode)<0)return 'You have no permission to write there.';
    var same=receipt.result;
    if(same&&same.status==='uncertain'&&same.journalId==='shared_'+ownerPid+'_'+journalId&&same.pageId===pageId&&same.title===title&&same.text===text)return 'The earlier shared save is uncertain. Check with its owner before repeating it.';
    if(same&&same.status==='saved'&&same.journalId==='shared_'+ownerPid+'_'+journalId&&same.pageId===pageId&&same.title===title&&same.text===text)return '';
    if(typeof text!=='string'||typeof title!=='string'||title.length>60||pageTooLong(text))return 'That entry is invalid or too long.';
    if(!page){
      if(book.pages.length>=SOCIAL.mostPages)return 'The shared journal is full.';
      page={id:'p'+Date.now().toString(36)+book.pages.length,shared:{},by:mine};
      book.pages.push(page);
    }
    page.title=title||'Entry';page.text=text;
    page.at=Date.now();
    if (!write(owner,s)) {
      var ownerSave = journalSaveState(owner, true);
      if (ownerSave && JSON.stringify(readNow(owner)) !== JSON.stringify(current)) unconfirmedPage(ownerSave, journalId);
      receipt.result={journalId:'shared_'+ownerPid+'_'+journalId,pageId:pageId,title:title,text:text,status:'uncertain'};
      receipt.seq=saveSeqNow();
      return 'The shared journal save could not be confirmed. Keep your entry and check the owner before retrying.';
    }
    if(receipt){receipt.result={journalId:'shared_'+ownerPid+'_'+journalId,pageId:pageId,title:title,text:text,status:'saved'};receipt.seq=saveSeqNow();}
    push(owner);
    return '';
  }

  function delegateJournalShare(actorId,ownerPid,jid,pid,target,mode){
    var owner=actorForProfile(ownerPid), mine=profileOf(actorId);
    if(!owner||owner===actorId)return 'The journal owner is not here.';
    var current=readNow(owner), access=journalAccess(mode);
    if(!current||!access)return 'The journal or access level is unavailable.';
    var s=JSON.parse(JSON.stringify(current)),book=findJournal(s,jid);
    if(!book)return 'No such journal.';
    var page=pid?book.pages.filter(function(p){return p.id===pid;})[0]:null;
    if(pid&&!page)return 'No such page.';
    if(journalSharedAccess(book,page,mine)!=='share')return 'You cannot share that journal.';
    // A delegate can share with a friend on the delegate's own list. The
    // owner can revoke the resulting flag and remains the only owner.
    var friend=stateOf(actorId).friends[target];
    if(!friend||Number(target)===ownerPid)return 'Choose a friend to share with.';
    var flags=page?page.shared:book.shared;
    if(!flags){flags={};if(page)page.shared=flags;else book.shared=flags;}
    flags[target]=access;
    if(!write(owner,s))return 'The share could not be saved.';
    push(owner);
    return '';
  }

  /* One person's or one office's share taken away, of the journal or of one page. With nobody named, every share of it. */
  function takeShare(actorId,journalId,pageId,who) {
    var s=stateOf(actorId),book=findJournal(s,journalId);
    var held=book&&(pageId?book.pages.find(function(p){return p.id===pageId;}):book);
    if(!held)return 'No such journal.';
    if(!who)held.shared={};
    else if(held.shared)delete held.shared[who];
    return write(actorId,s)?'':changeRefused(actorId,'share','Taking the share away could not be saved.');
  }
  /* Somebody it is shared with puts it down: their own shares end, never an office's. */
  function leaveJournal(actorId,ownerPid,journalId) {
    var owner=actorForProfile(ownerPid),mine=profileOf(actorId);
    if(!owner||owner===actorId)return 'The journal owner is not here.';
    var s=stateOf(owner),book=findJournal(s,journalId);
    if(!book)return 'No such journal.';
    if(book.shared)delete book.shared[mine];
    book.pages.forEach(function(p){if(p.shared)delete p.shared[mine];});
    if(!write(owner,s))return 'The journal could not be left.';
    push(owner);
    return '';
  }

  function share(actorId, journalId, pageId, pid, mode) {
    var s = stateOf(actorId);
    var j = findJournal(s, journalId);
    if (!j) { return 'No such journal.'; }
    var access=mode===undefined?true:journalAccess(mode);
    if(!access)return 'No such access level.';
    if(String(pid).indexOf('office:')===0){
      if(!journalOffices(profileOf(actorId)).some(function(o){return 'office:'+o.id===pid;})) return 'That office is unavailable to you.';
    } else if (!s.friends[pid]) { return 'You can only share with a friend.'; }
    if (!pageId) {
      j.shared[pid] = access;
    } else {
      var found = null;
      for (var i = 0; i < j.pages.length; i++) {
        if (j.pages[i].id === pageId) { found = j.pages[i]; break; }
      }
      if (!found) { return 'No such page.'; }
      if (!found.shared) { found.shared = {}; }
      found.shared[pid] = access;
    }
    return write(actorId, s) ? '' : changeRefused(actorId, 'share', 'The share could not be saved.');
  }

  /*
    What other people have shared with you, gathered when the panel is drawn.

    Held nowhere: it is read off the people who shared it, every time, so
    unsharing works by deleting one flag rather than by chasing copies. It only
    finds people who are ONLINE, which is a real limit and is written down
    rather than papered over: a page a friend shared last week is theirs to
    show you again when they are here.
  */
  function shownJournalPin(pin){
    if(!pin||typeof pin.cell!=='string'||!Array.isArray(pin.pos)||pin.pos.length!==3||!pin.pos.every(Number.isFinite))return null;
    var value={cell:pin.cell,pos:pin.pos.slice()};
    if(g.__thornswoodMapLocation)value.map=g.__thornswoodMapLocation(pin.cell,pin.pos);
    value.name=placeWords(pin.cell,pin.pos);
    return value;
  }
  function sharedWithMe(actorId) {
    var mine = profileOf(actorId);
    var out = [], offices=journalOffices(mine);
    var all = online();
    for (var i = 0; i < all.length; i++) {
      if (all[i] === actorId) { continue; }
      var theirs = read(all[i]);
      if (!theirs) { continue; }
      // The owner as this reader knows them: a share passed on by a delegate or
      // made to an office reaches people who are not the owner's friends (#10967).
      var who = nameSeenBy(actorId, all[i]);
      for (var j = 0; j < theirs.journals.length; j++) {
        var book = theirs.journals[j];
        var pages = [], others = 0;
        var whole = accessFrom(book.shared,mine,offices);
        for (var p = 0; p < book.pages.length; p++) {
          var page = book.pages[p];
          var access=journalSharedAccess(book,page,mine,offices);
          if(access==='write'&&page.by!==mine) others++;
          else if(access) pages.push({id:page.id,title:page.title,at:page.at,text:page.text,pin:page.pin?shownJournalPin(page.pin):null,access:access});
        }
        if (pages.length || whole) {
          out.push({ from: who, title: book.title, whole:!!whole, access:whole||'read', others:others,
            mayLeave:!!(accessFrom(book.shared,mine,[])||book.pages.some(function(p){return accessFrom(p.shared,mine,[]);})),
            owner:profileOf(all[i]),id:book.id,pages:pages });
        }
      }
    }
    return out;
  }

  /*
    THE JOURNALS GO ON A PROPERTY OF THEIR OWN, SENT WHEN THEY CHANGE (#4485).

    Every 1.5 seconds the tick builds each online person's P and J panel and
    turns it into text to see whether it changed. That panel used to carry the
    whole text of every journal they own and of every page shared with them,
    so each pass made text of all of it, for everybody. Measured on 6 Dec
    with the tick cost harness's stand-in, twenty people online and the first
    journal of each shared with all the others: 3 ms a pass with no journals,
    20 ms with three journals of ten 1,500 character pages each, and 405 ms
    (27% of one core, all of it on the server's one thread) with full ones,
    twelve journals of sixty 4,000 character pages.

    So the panel carries no journal, and the journals are here: what this
    person owns, what is shared with them and the answer to their last save,
    written only when journalMark moves or the panel is opened (push with
    force), never on a pass where nothing in them changed. The mark is small
    and is made without a word of any page: their own state's at and how
    many writes it has had (write moves both), the answer's seq, and for each
    person online who shares something with them, that person, their name and
    the same two of theirs.
  */
  var JOURNAL_PROPERTY = 'thornswoodSocialJournals';
  var COMMANDS_PROPERTY = 'thornswoodSocialCommands';

  /** The profiles this person shares a journal or a page with, once a pass. */
  function sharesOf(actorId) {
    return memo('h' + actorId, function () {
      var out = {};
      var s = read(actorId);
      if (!s) { return out; }
      for (var j = 0; j < s.journals.length; j++) {
        var book = s.journals[j];
        for (var pid in (book.shared || {})) { if (book.shared[pid]) { out[pid] = true; } }
        for (var p = 0; p < book.pages.length; p++) {
          var page = book.pages[p];
          for (var pp in (page.shared || {})) { if (page.shared[pp]) { out[pp] = true; } }
        }
      }
      return out;
    });
  }

  function journalMark(actorId) {
    var s = stateOf(actorId);
    var mine = profileOf(actorId);
    var save = journalSaveState(actorId, false);
    var refused = refusedChanges[actorId];
    var parts = [s.at + ':' + (wrote[actorId] || 0), save && save.result ? save.seq : 0, refused ? refused.at : 0,
      SOCIAL.mostJournals,SOCIAL.mostPages,SOCIAL.pageChars];
    var offices=journalOffices(mine), officeKeys=offices.map(function(o){return 'office:'+o.id;});
    parts.push(officeKeys.join(','));
    var desk = g.__thornswoodWrittenBooks && g.__thornswoodWrittenBooks.view(actorId);
    if (desk) parts.push(desk.result.request);
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var flags=sharesOf(all[i]);
      if (all[i] === actorId || !(flags[mine] || officeKeys.some(function(k){return flags[k];}))) { continue; }
      var theirs = read(all[i]);
      parts.push(all[i] + ':' + (theirs ? theirs.at : 0) + ':' + (wrote[all[i]] || 0) + ':' + nameOfPerson(all[i]));
    }
    return parts.join('|');
  }

  function journalView(actorId) {
    var s = stateOf(actorId);
    var save = journalSaveState(actorId, false);
    return {
      journals: s.journals.map(function(book){return Object.assign({},book,{pages:book.pages.map(function(page){return page.pin?Object.assign({},page,{pin:shownJournalPin(page.pin)}):page;})});}),
      myLocation:whereIs(actorId),
      offices: officesNow(profileOf(actorId)),
      limits: { journals:SOCIAL.mostJournals,pages:SOCIAL.mostPages,chars:SOCIAL.pageChars },
      shared: sharedWithMe(actorId),
      writingDesk: g.__thornswoodWrittenBooks ? g.__thornswoodWrittenBooks.view(actorId) : null,
      unconfirmedJournals: unconfirmedJournals(actorId),
      journalSave: save && save.result ? Object.assign({ seq: save.seq }, save.result) : null,
      refused: refusedChanges[actorId] || null
    };
  }

  // -------------------------------------------------------- the panel view --

  /* When somebody who is away was last in the world, read once each time they leave. */
  var seenLast = {};
  function lastSeen(pid) {
    if (Object.prototype.hasOwnProperty.call(seenLast, pid)) { return seenLast[pid]; }
    var api = g.__thornswoodCharacter, at = 0;
    try {
      (api && api.lastOn && mp.getActorsByProfileId(pid) || []).forEach(function (id) { at = Math.max(at, Number(api.lastOn(id)) || 0); });
    } catch (e) { slog('when profile', pid, 'was last on could not be read:', e); }
    return (seenLast[pid] = at);
  }

  function view(actorId) {
    var s = stateOf(actorId);
    var mine = profileOf(actorId);
    var p = partyOf(mine);
    var here = {};
    var all = online();
    for (var i = 0; i < all.length; i++) { here[profileOf(all[i])] = nameOfPerson(all[i]); }

    Object.keys(here).forEach(function (n) { delete seenLast[n]; });
    var visible = memo('visibleOnline', function () {
      var tools = g.__thornswoodStaffTools;
      return all.filter(function (id) { return !(tools && tools.isInvisible && tools.isInvisible(id)); });
    });
    var myWhere = whereIs(actorId);
    function distance(id) {
      var other = whereIs(id);
      if (!myWhere.pos || !other.pos || !myWhere.cell || myWhere.cell !== other.cell) return Infinity;
      var dx = myWhere.pos[0] - other.pos[0], dy = myWhere.pos[1] - other.pos[1], dz = myWhere.pos[2] - other.pos[2];
      return dx * dx + dy * dy + dz * dz;
    }
    /* The town somebody is on guard shift for now, which everybody may see, or ''. */
    function shiftOf(pid) {
      var courts = g.__thornswoodCourts, hold = courts ? courts.onShift(pid) : '';
      return hold ? g.__thornswoodProperty.HOLD_TOWN[hold] : '';
    }
    var distanceOrder = visible.slice().sort(function (a, b) { return distance(a) - distance(b) || a - b; });
    var world = visible.concat(visible.indexOf(actorId) < 0 ? [actorId] : []).map(function (id) {
      var pid = profileOf(id);
      return { p: pid, name: pid === mine || sees(s, pid) ? (here[pid] || nameOfPerson(id)) : STRANGER,
        me: pid === mine, shift: shiftOf(pid), nearest: distanceOrder.indexOf(id), muted: !!s.muted[pid], textOff: !!s.textOff[pid], nameOff: !!s.namesOff[pid], blocked: !!s.blocked[pid] };
    }).filter(function (entry) { return entry.p > 0; });
    var roles = g.__thornswoodCommandRoles;
    var staffOnline = null, staffAdmin = false, staffPermissions=null;
    var policy=g.__thornswoodStaffPermissions;
    try {
      if (policy?policy.allows(mine,'online','staff'):roles&&roles.staff&&roles.staff(mine)) {
        staffAdmin = !!(roles.admin && roles.admin(mine));
        if(policy)staffPermissions=Object.fromEntries([['movement','staff'],['kick','staff'],['ban','staff'],['reports','staff'],['progression','staff'],['progressionAdmin','admin'],['banAdmin','admin'],['visibility','staff']].map(function(pair){return [pair[0],policy.allows(mine,pair[0].replace(/Admin$/,''),pair[1])];}));
        staffOnline = all.map(function (id) {
          var pid = profileOf(id);
          var info = g.__thornswoodStaffRoleFacts && g.__thornswoodStaffRoleFacts(mine,pid);
          var staffApi=g.__thornswoodStaff, restraint=g.__thornswoodStaffState || {};
          var hurt=g.__thornswoodHurt, injury=hurt&&hurt.read?hurt.read(id):null;
          var idle=g.__thornswoodIdle, idleRow=idle&&idle.state&&idle.state.by[pid];
          var watch=g.__thornswoodObservation, detached=!!(watch&&watch.detachedReady()), hidden=g.__thornswoodStaffTools;
          var watchable=!!(watch&&watch.ready()&&(detached||mp.get(actorId,'worldOrCellDesc')===mp.get(id,'worldOrCellDesc'))&&!(hidden&&hidden.isInvisible(id)));
          var started=null;
          try {started=mp.get(id,'thornswoodChargen');}catch(e){/* older save lacks creation timestamp */}
          var roleNames=info&&info.roles||[], tags=[];
          ['Owner','Co-Owner','Dev','Gamemaster','Admin','Business Owner'].forEach(function(role){if(roleNames.some(function(r){return String(r).toLowerCase().indexOf(role.toLowerCase())>=0;}))tags.push(role);});
          if(roleNames.some(function(r){return / Leader$/.test(r);}))tags.push('Faction Leader');
          ['Jarl','Councilor'].forEach(function(seat){if(roleNames.some(function(r){return String(r).indexOf(seat+' of ')===0;}))tags.push(seat);});
          if(roleNames.some(function(r){return /^Steward of /.test(r);}))tags.push('Steward');
          if(roleNames.some(function(r){return / Court$/.test(r);}))tags.push('Court');
          if(roleNames.some(function(r){return /^Guard of /.test(r);}))tags.push('Guard');
          if(g.__thornswoodIsCompany&&g.__thornswoodIsCompany(pid))tags.push('Trading Company');
          if(info&&info.patron)tags.push(info.patron);
          if(started&&started.stage==='done'&&Number(started.at)>0&&Date.now()>=Number(started.at)&&Date.now()-Number(started.at)<7*86400000)tags.push('New');
          if(idleRow&&idle&&Date.now()-Number(idleRow.last)>=Number(idle.askMinutes)*60000)tags.push('AFK');
          var silenced=staffApi&&staffApi.silencedFor?staffApi.silencedFor(pid):0;
          if(g.__thornswoodDisguise&&g.__thornswoodDisguise.worn(pid))tags.push('Disguised');
          if(silenced)tags.push('Muted');
          if(restraint.frozen&&restraint.frozen[pid])tags.push('Frozen');
          return {p:pid,name:here[pid],me:pid===mine,staff:!!roles.staff(pid),admin:!!(roles.admin && roles.admin(pid)),
            tags:tags, account:info&&info.account||'', discordName:info&&info.discordName||'',
            down:!!(injury&&injury.down), frozen:!!(restraint.frozen&&restraint.frozen[pid]),silenced:silenced, spectate:watchable};
        }).filter(function (row) {return row.p>0;});
        staffOnline.sort(function(a,b){return Number(b.me)-Number(a.me)||String(a.name).localeCompare(String(b.name));});
      }
    } catch (eStaff) { staffOnline = null; staffAdmin = false; }
    world.sort(function (a, b) { return Number(b.me) - Number(a.me) || a.name.localeCompare(b.name) || a.p - b.p; });

    var friends = [];
    for (var pid in s.friends) {
      if (!Object.prototype.hasOwnProperty.call(s.friends, pid)) { continue; }
      var n = Number(pid);
      friends.push({
        p: n,
        // The name they are online under, then the one kept (#1695).
        name: here[n] || (s.friends[pid] && s.friends[pid].name) || 'somebody',
        on: !!here[n],
        seen: here[n] ? 0 : lastSeen(n),
        muted: !!s.muted[pid],
        textOff: !!(s.textOff && s.textOff[n]),
        nameOff: !!(s.namesAll || (s.namesOff && s.namesOff[n])),
        party: !!(p && p.members.indexOf(n) !== -1)
      });
    }
    friends.sort(function (a, b) {
      if (a.on !== b.on) { return a.on ? -1 : 1; }
      return a.name < b.name ? -1 : 1;
    });

    var party = [];
    if (p) {
      for (var k = 0; k < p.members.length; k++) {
        var mp2 = p.members[k];
        party.push({
          p: mp2, name: here[mp2] ? (mp2 === mine || sees(s, mp2) ? here[mp2] : STRANGER) : (s.friends[mp2] && s.friends[mp2].name) || STRANGER,
          leader: mp2 === p.leader, on: !!here[mp2], me: mp2 === mine
        });
      }
    }

    /*
      WHO IS NEAR YOU, for the P panel's Near you list (#1628): the list the
      look prompt reads, thornswoodNear, so the panel and the prompt agree on
      who is close enough. The switches are read off the character rather
      than the list, so a press shows on the push that follows it.
    */
    var near = [];
    var nearNow = null;
    // Who is driving a trade cart, for Raid cart beside them (#3158). Asked
    // with the profile id the near list already carries: asked by actor alone
    // it read the profile again for every pair, 228 of this tick's 248 profile
    // reads with 20 people together (#5431). Who drives is worked out once a
    // pass for everybody's list, not once for every pair near each other (#5283).
    var cartsNear = g.__thornswoodTradeCarts;
    var drivers = memo('drivers', function () {
      try { return (cartsNear && cartsNear.drivers) ? cartsNear.drivers() : {}; } catch (eCart) { return {}; }
    });
    try { nearNow = mp.get(actorId, NEAR_PROPERTY); } catch (e) { nearNow = null; }
    var nearW = (nearNow && nearNow.w) || {};
    for (var hex in nearW) {
      if (!Object.prototype.hasOwnProperty.call(nearW, hex)) { continue; }
      var nr = nearW[hex] || {};
      var np = Number(nr.p) || 0;
      if (!np) { continue; }
      near.push({
        id: hex, p: np, name: String(nr.n || 'somebody'),
        friend: !!nr.f,
        party: !!(p && p.members.indexOf(np) !== -1),
        muted: !!s.muted[np],
        textOff: !!(s.textOff && s.textOff[np]),
        nameOff: !!(s.namesOff && s.namesOff[np]),
        fame: String(nr.fm || ''),
        teach: Array.isArray(nr.ts) ? nr.ts : [],
        cart: drivers[(parseInt(hex, 16) >>> 0) + ':' + np] === true
      });
    }
    near.sort(function (a, b) { return a.name < b.name ? -1 : 1; });

    /*
      EVERYBODY YOU SWITCHED OFF, friend or not, here or not (#1628), so the
      P panel can switch each one back on. A friend is on both lists. Each
      switch is the one for that person alone, not Hide every name.
    */
    var hidden = [];
    var seenOff = {};
    var offLists = [s.muted || {}, s.textOff || {}, s.namesOff || {}];
    for (var li = 0; li < offLists.length; li++) {
      for (var ok in offLists[li]) {
        if (!Object.prototype.hasOwnProperty.call(offLists[li], ok)) { continue; }
        if (!offLists[li][ok] || seenOff[ok]) { continue; }
        seenOff[ok] = true;
        var op = Number(ok);
        hidden.push({
          p: op, name: knownName(s, op) || 'somebody', on: !!here[op],
          muted: !!s.muted[op],
          textOff: !!(s.textOff && s.textOff[op]),
          nameOff: !!(s.namesOff && s.namesOff[op])
        });
      }
    }
    hidden.sort(function (a, b) {
      if (a.on !== b.on) { return a.on ? -1 : 1; }
      return a.name < b.name ? -1 : 1;
    });

    var incomingOffers = standingOffers(mine).map(function (o) {
      return { id: o.id, kind: o.kind, from: o.from, name: o.fromName, about: o.about || '',
        expiresAt: o.at + SOCIAL.offerFor, durationMs: SOCIAL.offerFor };
    });
    return {
      me: mine,
      friends: friends,
      party: party,
      partyIntent: partyIntent(p),
      near: near,
      // Carts left on the road near you, whose driver is not in the world (#4677): Raid cart on each.
      leftCarts: (function () {
        try { return (cartsNear && cartsNear.leftNear) ? cartsNear.leftNear(actorId) : []; } catch (eLeft) { slog('carts left near', actorId.toString(16) + ':', eLeft); return []; }
      })(),
      online: world,
      staffOnline: staffOnline,
      staffAdmin: staffAdmin, staffPermissions:staffPermissions,
      hidden: hidden,
      together: partyNear(actorId),
      bonus: Math.round(SOCIAL.partyBonus * 100), partyMost: SOCIAL.mostParty,
      namesAll: !!s.namesAll,
      strangersOff: !!s.strangersOff,
      // P's Voice as words switches (#7845); the chat connection reads them.
      captions: { share: !!s.captionShare, see: s.captionSee !== false },
      offer: incomingOffers[0] || null, // Older clients display the newest request.
      offers: incomingOffers,
      // The hair dyes carried, for Dye hair under Near you (#2675).
      dyes: (function () {
        try {
          var HDv = g.__thornswoodHairDye;
          return (HDv && HDv.carried) ? HDv.carried(actorId) : [];
        } catch (eDyes) { return []; }
      })(),
      muted: effectiveMute(actorId,s,'muted'),
      board: (function () {
        try {
          var prop = g.__thornswoodProperty;
          if (!prop || !prop.boardPanel) { return null; }
          // Where they stand, the read this pass already made (#5283).
          return prop.boardPanel(actorId, mine, whereIs(actorId));
        } catch (eBoard) { return null; }
      })(),
      boardSubmissions: (function () {
        var prop = g.__thornswoodProperty;
        return prop && prop.boardSubmissions ? prop.boardSubmissions(actorId, mine) : null;
      })(),
      // The letters they were handed, for the inbox: lettersView in the property block.
      letters: (function () {
        var prop = g.__thornswoodProperty;
        return prop && prop.lettersView ? prop.lettersView(mine, actorId) : null;
      })()
    };
  }

  /*
    The panel script. One property, two panels and the voice mute, because
    they are all the same facts and three properties would be three updates
    every time one friend logged in.
  */
  function panelScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value;',
      '    if (!v || typeof v !== "object") { return; }',
      '    var st = ctx.state;',
      '    if (!st) { return; }',
      '    if (st.thornswoodSocialAt === v.at) { return; }',
      '    st.thornswoodSocialAt = v.at;',
      '    var body = JSON.stringify(v);',
      '    var src = "(function(){try{" +',
      '      "var d=" + body + ";window.thornswoodSocialView=d;" +',
      '      "if(window.thornswoodParty&&window.thornswoodParty.setData){window.thornswoodParty.setData(d);}" +',
      '      "if(window.thornswoodJournal&&window.thornswoodJournal.setData){window.thornswoodJournal.setData(d);}" +',
      '      "if(window.thornswoodBoard&&window.thornswoodBoard.setData){window.thornswoodBoard.setData(d);}" +',
      // The voice page holds the gain nodes. Handing it the mute list is the
      // whole of muting; see toggleMute.
      '      "if(window.thornswoodVoice&&window.thornswoodVoice.setMuted){window.thornswoodVoice.setMuted(d.muted||{});}" +',
      // And the chat connection the two Voice as words switches, which it
      // says to the voice service (#7845); see setCaptions.
      '      "if(window.thornswoodNet&&window.thornswoodNet.setCaptions){window.thornswoodNet.setCaptions(d.captions||{});}" +',
      '      "}catch(e){}})();";',
      '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { }',
      '  } catch (e) { }',
      '})();'
    ].join('\n');
  }

  /*
    The journals' script: the same shape as the panel's, and the page takes
    them beside the panel (setJournals in thornswood-journal.js).
  */
  function journalScript() {
    return [
      // No catch: a failure here is the client's to log, never dropped.
      '(function(){',
      '  var v = ctx.value;',
      '  if (!v || typeof v !== "object") { return; }',
      '  var st = ctx.state;',
      '  if (st) {',
      '    if ("thornswoodJournalsAt" in st && st.thornswoodJournalsAt === v.at) { return; }',
      '    st.thornswoodJournalsAt = v.at;',
      '  }',
      '  var body = JSON.stringify(v);',
      '  ctx.sp.browser.executeJavaScript("window.thornswoodJournalView=" + body + ";" +',
      '    "if(window.thornswoodJournal&&window.thornswoodJournal.setJournals){" +',
      '    "window.thornswoodJournal.setJournals(window.thornswoodJournalView);}");',
      '})();'
    ].join('\n');
  }

  var panelWas = {};
  var panelAt = {};
  var journalsWas = {};
  var journalsAt = {};
  var commandsWas = {};
  var commandsAt = {};

  /*
    What the chat box suggests while somebody types (#10369): the commands
    they can run, from command-tools.ts. Sent when their rights move, as a
    join pass or a staff role arriving moves them, and with every resend.
  */
  function commandsScript() {
    return [
      '(function(){',
      '  var v = ctx.value, st = ctx.state;',
      '  if (!v || !Array.isArray(v.rows) || !st || st.thornswoodCommandsAt === v.at) { return; }',
      '  st.thornswoodCommandsAt = v.at;',
      '  ctx.sp.browser.executeJavaScript("window.thornswoodCommands=" + JSON.stringify(v.rows) + ";");',
      '})();'
    ].join('\n');
  }
  function pushCommands(actorId, force) {
    var tools = g.__thornswoodCommandTools, pid = profileOf(actorId);
    var mark = pid + '|' + tools.mark(pid);
    if (!force && commandsWas[actorId] === mark) { return; }
    var at = Math.max(Date.now(), (commandsAt[actorId] || 0) + 1);
    mp.set(actorId, COMMANDS_PROPERTY, { at: at, rows: tools.list(pid) });
    commandsWas[actorId] = mark;
    commandsAt[actorId] = at;
  }

  /** Push changes, or resend after a panel opens or mounts (#1275). */
  function push(actorId, force) {
    try { pushCommands(actorId, force); } catch (e) { slog('commands:', e); }
    var v;
    try { v = view(actorId); } catch (e) { return; }
    var sig = JSON.stringify(v);
    if (force || panelWas[actorId] !== sig) {
      v.at = Math.max(Date.now(), (panelAt[actorId] || 0) + 1);
      try {
        mp.set(actorId, SOCIAL_PROPERTY + 'View', v);
        panelWas[actorId] = sig;
        panelAt[actorId] = v.at;
      } catch (e) { }
    }
    var mark;
    try { mark = journalMark(actorId); } catch (e) { return; }
    if (!force && journalsWas[actorId] === mark) { return; }
    var j;
    try { j = journalView(actorId); } catch (e) { return; }
    j.at = Math.max(Date.now(), (journalsAt[actorId] || 0) + 1);
    try {
      mp.set(actorId, JOURNAL_PROPERTY, j);
      journalsWas[actorId] = mark;
      journalsAt[actorId] = j.at;
    } catch (e) {
      // Not written, so journalsWas keeps the old mark and the next pass
      // writes it: the mark moving is what sends the journals, not this try.
    }
  }

  /*
    WHAT A GAME WAS SENT ENDS WITH ITS CONNECTION (#8157). nearWas, partyWas,
    panelWas, journalsWas and commandsWas say what each person's game was last sent, so a
    pass writes only what changed. The engine forgets the five session
    properties when that game's connection ends, so a person on a new
    connection, back after a logoff or a quick relog that no pass saw, has
    been sent nothing: their five marks go and the pass sends everything.
    A connection is the user and the network's id for it (join-pass.ts reads
    it the same way); one that cannot be read is left as it was.
  */
  var sentOn = {};

  function connectionOf(actorId) {
    try {
      var userId = mp.getUserByActor(actorId);
      if (userId === undefined || userId === null || userId < 0) { return ''; }
      var guid = String(mp.getUserGuid(userId) || '');
      return guid ? userId + ':' + guid : '';
    } catch (e) { return ''; }
  }

  function newConnections() {
    var all = online();
    for (var i = 0; i < all.length; i++) {
      var conn = connectionOf(all[i]);
      if (!conn || sentOn[all[i]] === conn) { continue; }
      sentOn[all[i]] = conn;
      delete nearWas[all[i]];
      delete partyWas[all[i]];
      delete panelWas[all[i]];
      delete journalsWas[all[i]];
      if (g.__thornswoodWrittenBooks) g.__thornswoodWrittenBooks.forget(all[i]);
      delete commandsWas[all[i]];
    }
  }

  // ------------------------------------------------------------ the tick --

  function tick() {
    tickMemo = {};
    try { tickBody(); } finally { tickMemo = null; }
  }

  function tickBody() {
    try { newConnections(); } catch (e) { slog('new connections:', e); }
    try { nearTick(); } catch (e) { slog('near tick:', e); }
    try { partyTick(); } catch (e) { slog('party tick:', e); }
    try { pushMutes(); } catch (e) { slog('mutes:', e); }
    try { knownPass(); } catch (e) { slog('known names:', e); }
    var all = online();
    // The public list can fail or omit a face still loading. Only a successful
    // raw online read retires outcomes; an unknown read is not a disconnect.
    var saveOnline = tickMemo && tickMemo.onlineRaw;
    if (Array.isArray(saveOnline)) for (var savedActor in journalSaves) {
      if (saveOnline.indexOf(Number(savedActor)) < 0) delete journalSaves[savedActor];
    }
    // Somebody not on at this pass is read fresh when they come back (#8152).
    if (Array.isArray(saveOnline)) for (var heldActor in held) {
      if (saveOnline.indexOf(Number(heldActor)) < 0) delete held[heldActor];
    }
    // Nor is what their game was sent kept for them (#8157).
    if (Array.isArray(saveOnline)) for (var sentActor in sentOn) {
      if (saveOnline.indexOf(Number(sentActor)) < 0) {
        delete sentOn[sentActor];
        delete panelWas[sentActor];
        delete journalsWas[sentActor];
        if (g.__thornswoodWrittenBooks) g.__thornswoodWrittenBooks.forget(Number(sentActor));
        delete commandsWas[sentActor];
        delete refusedChanges[sentActor];
      }
    }
    for (var i = 0; i < all.length; i++) {
      try { push(all[i]); } catch (e) { }
    }
    // A cart's driver back in the world is told what was taken from it while
    // they were away (#4677). The carts block answers '' once told.
    var cartsBack = g.__thornswoodTradeCarts;
    if (cartsBack && cartsBack.back) {
      for (var cb = 0; cb < all.length; cb++) {
        try { cartsBack.back(all[cb], profileOf(all[cb])); } catch (eBack) { slog('cart driver back:', eBack); }
      }
    }
    // Offers that nobody answered.
    var now = Date.now();
    for (var pid in offers) {
      if (!Object.prototype.hasOwnProperty.call(offers, pid)) { continue; }
      standingOffers(pid, now);
    }
    var herePids = {};
    for (var k = 0; k < all.length; k++) { herePids[profileOf(all[k])] = all[k]; }
    partyPlaces(herePids, now);
  }

  // ----------------------------------------------------------- properties --

  /*
    THE FIVE VIEWS ARE THE SESSION'S, NEVER THE CHARACTER'S (#8157). The near
    list, the party list, the P panel, the commands and the journals are built
    from what is live, the last of them carrying the pages other people share with this
    person right now. As ordinary properties the engine saved each with the
    character, so after a logoff the saved view kept a friend's page through
    an unshare, an unfriend or the friend's deletion request, until the next
    time they were on. So they are session properties (isSession, skymp
    #270): the engine sends them like any other, never saves them, and
    forgets them when the person disconnects or moves to another character.
    The record of friends, mutes and journals, SOCIAL_PROPERTY, is the
    character's and stays saved.
  */

  try {
    mp.makeProperty(NEAR_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: nearScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  try {
    mp.makeProperty(SOCIAL_PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false,
      updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { }

  try {
    mp.makeProperty(PARTY_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: partyScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  try {
    mp.makeProperty(SOCIAL_PROPERTY + 'View', {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: panelScript(), updateNeighbor: ''
    });
  } catch (e) { }

  try {
    mp.makeProperty(COMMANDS_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: commandsScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  try {
    mp.makeProperty(JOURNAL_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: journalScript(), updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load */ }

  /*
    A DELETED PERSON COMES OFF EVERYBODY'S LISTS (#7835). Friends, mutes,
    hidden chat and hidden names are kept on each character's own record, by
    the other person's profile id, and the friends list and the mutes keep
    their name too (addFriend, toggleMute). A deletion takes the deleted
    person's own characters away (the saves part, before the engine starts),
    and that is all it took: every other character's record still held their
    profile id and name, and a friend's P panel still showed it. So this block
    asks for its part of the release (release-of-deleted-characters.ts) as it
    loads, before the first tick reads a record: every character the world
    holds is read, and each deleted profile comes off its friends, muted,
    textOff and namesOff, and off every journal share with them, the same as
    dropFriend does for one friend. The world's own forms are the characters
    (0xff, the forms the server made), and all of them are loaded by the time
    the gamemode is (the release block's #5036 note). A record whose write
    does not take leaves the part waiting for the next start, where it runs
    again and finds only what is left.
  */
  var SOCIAL_LISTS = ['friends', 'muted', 'textOff', 'namesOff', 'blocked'];
  function releaseDeleted(who) {
    var counts = { characters: 0, friends: 0, muted: 0, textOff: 0, namesOff: 0, blocked: 0, shares: 0 };
    var forms = mp.getAllForms(0xff);
    for (var i = 0; i < forms.length; i++) {
      var id = forms[i];
      if (!(profileOf(id) > 0)) { continue; }
      var s = readNow(id);
      if (!s) { continue; }
      var took = 0;
      for (var l = 0; l < SOCIAL_LISTS.length; l++) {
        var list = s[SOCIAL_LISTS[l]];
        for (var pid in list) {
          if (Object.prototype.hasOwnProperty.call(list, pid) && who.profile(pid)) {
            delete list[pid];
            counts[SOCIAL_LISTS[l]]++;
            took++;
          }
        }
      }
      var ended = endShares(s, who.profile);
      counts.shares += ended;
      if (!took && !ended) { continue; }
      if (!write(id, s)) { return { saved: false }; }
      counts.characters++;
    }
    if (!counts.blocked) delete counts.blocked;
    return { saved: true, counts: counts };
  }
  if (typeof g.__thornswoodRelease === 'function') { g.__thornswoodRelease('social', releaseDeleted); }

  /*
    Every name a stranger's game is told is Stranger, from before anybody
    joins (#7476). The engine holds it across a reload of this file.
  */
  var engineTellsNames = typeof mp.setNamesKnownOnly === 'function' &&
    typeof mp.setKnownNames === 'function';
  if (engineTellsNames) { mp.setNamesKnownOnly(true); }
  else {
    slog('this engine build has no setNamesKnownOnly (#7476), so every game is still told every name',
         'over a head; the prompt, the P panel, offers, trades and the chat say Stranger');
  }

  loadParties();
  if (g.__thornswoodSocialTimer) { try { clearInterval(g.__thornswoodSocialTimer); } catch (e) { } }
  g.__thornswoodSocialTimer = setInterval(guard('socialTick', tick), SOCIAL.nearEvery);

  g.__thornswoodSocial = {
    SOCIAL: SOCIAL,
    stateOf: stateOf, read: read, write: write, fresh: fresh, placeWords: placeWords,
    findPerson: findPerson, nameOfPerson: nameOfPerson, profileOf: profileOf,
    STRANGER: STRANGER, knowsName: knowsName, knowsProfile: knowsProfile, nameSeenBy: nameSeenBy, nameInLine: nameInLine,
    knownPass: knownPass, knownOf: knownOf,
    actorForProfile: actorForProfile,
    offer: offer, standingOffer: standingOffer, takeOffer: takeOffer,
    addFriend: addFriend, befriend: befriend, dropFriend: dropFriend, isFriend: isFriend,
    blockedBetween: blockedBetween, setBlocked: setBlocked,
    toggleMute: toggleMute, toggleText: toggleText, toggleName: toggleName, setCaptions: setCaptions,
    toggleNamesAll: toggleNamesAll, setStrangersOff: setStrangersOff, resolveKnown: resolveKnown, friendNow: friendNow,
    partyOf: partyOf, joinParty: joinParty, leaveParty: leaveParty,
    partyMember: partyMember, kickParty: kickParty, leadParty: leadParty,
    disbandParty: disbandParty,
    confirmPartyAction: confirmPartyAction,
    partyNear: partyNear, together: together, workBonus: workBonus, parties: parties, inParty: inParty,
    newJournal: newJournal, writePage: writePage, writePageExact: writePageExact, pinJournal:pinJournal, pushJournalSave: pushJournalSave, titleJournal: titleJournal, dropJournal: dropJournal,
    share: share, takeShare: takeShare, leaveJournal: leaveJournal, delegateJournalShare:delegateJournalShare, resolveShare: resolveShare, sharedWithMe: sharedWithMe, findJournal: findJournal,
    unconfirmedJournals: unconfirmedJournals,
    view: view, journalView: journalView, journalMark: journalMark, JOURNAL_PROPERTY: JOURNAL_PROPERTY, push: push, tick: tick, nearTick: nearTick,
    partyTick: partyTick, PARTY_PROPERTY: PARTY_PROPERTY, NEAR_PROPERTY: NEAR_PROPERTY,
    newConnections: newConnections
  };

  slog('ready: friends and journals are kept, a party comes through a restart,',
       'nearby list every', SOCIAL.nearEvery + 'ms within', SOCIAL.nearReach + ' units');
})();
// ==== end thornswood social ====

